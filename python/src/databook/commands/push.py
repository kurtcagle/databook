"""databook push: send the RDF blocks of a DataBook to a triplestore, one graph for each."""

from __future__ import annotations

import json
import os
import re

from .. import web
from ..blocks import PUSHABLE_LABELS, Block, BlockDocument
from ..config import default_named_graph, index_graph, triplestore
from ..header import header_turtle
from ..support import CommandError, Stop, check_iri, find_block, load_blocks, log, now_seconds, plural, warn
from ..yamlio import js_str

TYPES = {"trig": "application/trig", "json-ld": "application/ld+json"}


def run(file: str, options) -> None:
    if options.graph is not None and not options.graph.strip():
        raise CommandError("--graph requires a non-empty IRI; pass no flag to use the default graph")
    target = triplestore(options)
    book = load_blocks(file)
    fm = book.frontmatter
    doc_id = check_iri(js_str(fm["id"]), "the document's id") if fm.get("id") else None
    verbose = options.verbose or options.dry_run
    _check_file_name(fm, file)

    chosen = _choose(book, options.block_id)
    if options.graph and len(chosen) > 1:
        raise CommandError(
            f"--graph applies to a single block but {len(chosen)} blocks are selected ({_names(chosen)}).\n"
            "  Use --block-id <id> to target a specific block."
        )
    blocks = [b for b in chosen if b.label in PUSHABLE_LABELS]
    skipped = [b for b in chosen if b.label not in PUSHABLE_LABELS]
    for b in skipped if verbose else []:
        log(f"[push] SKIP  block '{b.id or '(unlabelled)'}' ({b.label}) — not a pushable type")

    default = default_named_graph()
    graphs = [_graph_for(b, options.graph, fm, doc_id, default, len(blocks)) for b in blocks]
    method = "POST" if options.merge else "PUT"
    if method == "PUT":
        _check_no_overwrites(blocks, graphs)
    target.gsp  # stop now if it cannot be worked out

    pushed = failed = 0
    for block, graph in zip(blocks, graphs):
        is_update = block.label == "sparql-update"
        type_ = TYPES.get(block.label, "text/turtle")
        if verbose and is_update:
            log(f"[push] SPARQL-UPDATE  {target.update}")
            if options.dry_run:
                log("[push]       [not sent]")
        elif verbose:
            _log_request(method, target.gsp, graph, type_, block.payload, options.dry_run)
        try:
            if not options.dry_run:
                if is_update:
                    answer = web.sparql_update(target, block.payload)
                else:
                    answer = web.graph_store(target, method, graph, body=block.payload, type=type_)
                web.check(answer, f"block '{block.id}'")
                if verbose:
                    log(f"[push]       Status: {answer.status}")
            pushed += 1
        except CommandError as exc:
            if exc.code == 4:
                raise
            log(f"error: {exc}")
            failed += 1
            reason = exc.code

    if options.meta and doc_id:
        text, graph = header_turtle(fm, file), f"{doc_id}#meta"
        if verbose:
            _log_request(method, target.gsp, graph, "text/turtle", text, options.dry_run)
        if not options.dry_run:
            try:
                answer = web.check(web.graph_store(target, method, graph, body=text), "meta graph")
                if verbose:
                    log(f"[push]       Status: {answer.status}")
            except CommandError as exc:
                warn(f"meta graph push failed: {exc}")

    index = index_graph(target.endpoint)
    if options.dry_run:
        if index:
            log(f"[push] dry-run: would upsert index record → {index}")
    elif pushed and not failed and index and doc_id:
        _update_index(target, index, fm, doc_id, verbose)

    if verbose:
        meta = "  (1 meta graph)" if options.meta and doc_id else ""
        log(f"[push] {plural(pushed, 'block')} pushed, {len(skipped)} skipped, {failed} failed{meta}")
    if failed:
        raise Stop(1 if pushed else reason)


def _names(blocks: list[Block]) -> str:
    return ", ".join(b.id or "(unnamed)" for b in blocks)


def _check_file_name(fm: dict, file: str) -> None:
    if fm.get("path"):
        stem = re.sub(r"(\.databook)?\.md$", "", os.path.basename(file), flags=re.IGNORECASE)
        last = js_str(fm["path"]).split("/")[-1]
        if stem != last:
            warn(
                f"filename stem '{stem}' does not match path terminal '{last}'\n"
                f"  Consider renaming the file to '{last}.databook.md'"
            )


def _choose(book: BlockDocument, ids: list[str]) -> list[Block]:
    if ids:
        return [find_block(book, i) for i in ids]
    found = [b for b in book.blocks if b.label in PUSHABLE_LABELS]
    samples = [b for b in found if b.quoted]
    if samples:
        warn(
            f"W_SAMPLE_SKIPPED: {len(samples)} block(s) shown as samples inside a longer fence were not pushed "
            f"({', '.join(b.id or 'unnamed' for b in samples)}). Use --block-id to push one."
        )
    return [b for b in found if not b.quoted]


def _graph_for(block: Block, given: str | None, fm: dict, doc_id: str | None, default: str | None, count: int):
    graph = fm.get("graph")
    named = graph.get("named_graph") if isinstance(graph, dict) else None
    if given:
        return given
    if named and count == 1:
        return named
    return default or (f"{doc_id}#{block.id}" if doc_id and block.id else None)


def _check_no_overwrites(blocks: list[Block], graphs: list) -> None:
    for graph in dict.fromkeys(graphs):
        same = [b for b, g in zip(blocks, graphs) if g == graph and b.label != "sparql-update"]
        if len(same) > 1:
            raise CommandError(
                f"{len(same)} pushable blocks resolve to the same graph {graph or '(default graph)'} ({_names(same)}). "
                "This push uses PUT, which replaces the graph on each write — later blocks would silently "
                "overwrite earlier ones.\n"
                "  Fix by giving each block a unique <!-- databook:id: ... --> annotation (so it gets its own "
                "#fragment graph), or pass --merge to use POST instead, or push the blocks individually with "
                "--block-id and --graph."
            )


def _log_request(method: str, url: str, graph: str | None, type_: str, payload: str, dry_run) -> None:
    log(f"[push] {method:<4} {url}")
    log(f"[push]       ?graph={graph or '(default graph)'}")
    log(f"[push]       Content-Type: {type_}")
    log(f"[push]       Lines: ~{sum(bool(line.strip()) for line in payload.splitlines())}")
    if dry_run:
        log("[push]       Status: [not sent]")


def _update_index(target, index: str, fm: dict, doc_id: str, verbose) -> None:
    def text(key: str, default: str = "") -> str:
        return json.dumps(js_str(fm.get(key) if fm.get(key) is not None else default), ensure_ascii=False)

    graph = fm.get("graph")
    named = graph.get("named_graph") if isinstance(graph, dict) else None
    now = now_seconds()
    facts = [
        "a db:DataBook",
        f"dcterms:title       {text('title')}",
        f"dcterms:type        {text('type', 'databook')}",
        f"dcterms:created     {text('created', now[:10])}^^xsd:date",
        *([f"dcterms:description {text('description')}"] if fm.get("description") else []),
        *([f"db:path             {text('path')}"] if fm.get("path") else []),
        *([f"db:namedGraph       <{named}>"] if named else []),
        f"db:version          {text('version', '1.0.0')}",
        f'db:indexedAt        "{now}"^^xsd:dateTime',
    ]
    joined = " ;\n        ".join(facts)
    update = f"""PREFIX db:      <https://w3id.org/databook/ns#>
PREFIX dcterms: <http://purl.org/dc/terms/>
PREFIX xsd:     <http://www.w3.org/2001/XMLSchema#>
WITH <{index}>
DELETE {{ <{doc_id}> ?p ?o }}
INSERT {{
    <{doc_id}>
        {joined} .
}}
WHERE {{ OPTIONAL {{ <{doc_id}> ?p ?o }} }}"""
    if verbose:
        log(f"[push] index upsert → {index}")
    try:
        answer = web.sparql_update(target, update)
        if not answer.ok:
            warn(f"index upsert failed (HTTP {answer.status}) — push succeeded")
        elif verbose:
            log(f"[push] index upsert OK ({answer.status})")
    except CommandError as exc:
        warn(f"index upsert error: {exc} — push succeeded")
