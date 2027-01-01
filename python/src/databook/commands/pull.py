"""databook pull: fetch graphs or query results from a triplestore into a DataBook."""

from __future__ import annotations

import os
import re

from .. import web, yamlio
from ..blocks import BlockDocument, document_lines, match_line_endings, render_frontmatter, replace_block
from ..config import default_named_graph, triplestore
from ..convert import ConversionError, block_label, count, rdf_version
from ..graphs import annotated_graph, graphs_in_store, select
from ..queries import LABELS, QUERY_ACCEPT, load_query, query_type, result_format
from ..support import (
    CommandError,
    block_style,
    check_iri,
    file_iri,
    find_block,
    load_blocks,
    log,
    now,
    now_seconds,
    plural,
    read_file,
    render_block,
    today,
    warn,
    write_output,
)
from ..wrap import header_text, namespace_of, wrap_result

FORMATS = ("turtle", "trig", "json", "csv", "tsv")
RDF = ("turtle", "trig")


def run(file: str | None, options) -> None:
    if options.format and options.format not in FORMATS:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: {', '.join(FORMATS)}")
    target = triplestore(options)
    if options.databook_id:
        _recover(check_iri(options.databook_id, "--databook-id"), target, options)
        return
    if not file:
        raise CommandError("pull requires a source DataBook file, or --databook-id <iri> to recover one without it")
    if options.id and options.query:
        raise CommandError("--query and --id are mutually exclusive")
    if options.replace_block and not options.output:
        raise CommandError("--replace-block requires --output")
    book = load_blocks(file)
    block = find_block(book, options.replace_block) if options.replace_block else None

    if options.id or options.query:
        text, kind = _run_query(file, target, options)
        graphs = []
    else:
        graphs = _graphs(book, options)
        text, kind = _get_graphs(graphs, target, options)
    if options.dry_run:
        return
    if not text.strip():
        raise CommandError("endpoint returned empty result", 5)

    stats = None
    if options.stats and kind in RDF:
        try:
            stats = count(text, kind)
            if options.verbose:
                log(f"[pull] Stats: triple_count={stats[0]} subjects={stats[1]}")
        except ConversionError as exc:
            warn(f"stats recomputation failed ({exc}); pull result retained")

    if block:
        text = _replaced(file, block, text, kind, stats)
    elif options.wrap:
        text = _wrapped(file, book, text, kind, stats, graphs, target, options)
    if write_output(options.output, text, options.encoding) and options.verbose:
        log(f"[pull] Written to {options.output}")


def _run_query(file: str, target, options) -> tuple[str, str]:
    query, origin = load_query(file, options.id, options.query)
    kind = result_format(options.format, query_type(query))
    if options.verbose or options.dry_run:
        if options.id:
            log(f"[pull] Fragment '{options.id}' extracted ({query_type(query)}, {len(query.splitlines())} lines)")
        log(f"[pull] POST {target.endpoint}")
        log("[pull]       Content-Type: application/sparql-query")
        log(f"[pull]       Accept: {QUERY_ACCEPT[kind]}")
        if options.dry_run:
            log(f"[pull]       [not sent]\n\nExtracted SPARQL:\n{query}")
            return "", kind
    answer = web.check(web.sparql_query(target, query, QUERY_ACCEPT[kind]), f"query {origin}")
    if options.verbose:
        log(f"[pull]       Status: {answer.status}")
    return answer.body, kind


def _graphs(book: BlockDocument, options) -> list[str]:
    if options.graph:
        return options.graph
    graph = book.frontmatter.get("graph")
    found = (graph.get("named_graph") if isinstance(graph, dict) else None) or default_named_graph()
    if not found and book.frontmatter.get("id") and book.named:
        found = annotated_graph(book.named[0]) or f"{book.frontmatter['id']}#{book.named[0].id}"
    if not found:
        raise CommandError("no graph IRI — supply --graph or add graph.named_graph to frontmatter")
    return [found]


def _get_graphs(graphs: list[str], target, options) -> tuple[str, str]:
    kind = options.format or "turtle"
    if kind not in RDF:
        raise CommandError(f"--format {kind} is for query results; a graph is fetched as {' or '.join(RDF)}")
    parts = []
    for graph in graphs:
        if options.verbose or options.dry_run:
            log(f"[pull] GET  {target.gsp}")
            log(f"[pull]       ?graph={graph}")
            log(f"[pull]       Accept: {QUERY_ACCEPT[kind]}")
        if options.dry_run:
            log("[pull]       [not sent]")
            continue
        answer = web.check(web.graph_store(target, "GET", graph, type=QUERY_ACCEPT[kind]), f"graph {graph}")
        if options.verbose:
            log(f"[pull]       Status: {answer.status}")
        parts.append(answer.body)
    return "\n".join(parts), kind


def _replaced(file: str, block, text: str, kind: str, stats) -> str:
    raw = read_file(file)
    label = block_label(LABELS.get(kind, kind), text)
    lines = replace_block(document_lines(raw), block, style=block_style(), label=label, content=text.rstrip())
    start = next(i for i, line in enumerate(lines) if line.strip() == "---")
    end = next(i for i in range(start + 1, len(lines)) if lines[i].strip() == "---")
    header = "\n".join(lines[start:end])  # only the header is searched, never a block
    if stats:
        header = re.sub(r"triple_count:\s*\d+", f"triple_count: {stats[0]}", header, count=1)
        header = re.sub(r"subjects:\s*\d+", f"subjects: {stats[1]}", header, count=1)
    header = re.sub(r"(timestamp:\s*)[\d\-T:.Z]+", rf"\g<1>{now()}", header, count=1)
    header = re.sub(r"(transformer_type:\s*)[\w\"']+", r"\g<1>service", header, count=1)
    return match_line_endings("\n".join([*lines[:start], header, *lines[end:]]), raw)


def _wrapped(file: str, book: BlockDocument, text: str, kind: str, stats, graphs: list[str], target, options) -> str:
    fm = book.frontmatter
    source = header_text(fm, "id") or file_iri(file)
    title = header_text(fm, "title") or os.path.basename(file)
    if options.id:
        what, about = f"fragment:{options.id}", f"SPARQL block '{options.id}' from {title}"
    elif options.query:
        what = f"query:{os.path.basename(options.query)}"
        about = f"External query {os.path.basename(options.query)}"
    else:
        what, about = f"graph:{graphs[0]}", f"Named graph pull from {source}"
    counts = {"triple_count": stats[0], "subjects": stats[1]} if stats else {}
    graph = {
        "namespace": namespace_of(fm, f"{source}#"),
        "named_graph": f"{source}#pull-result",
        **counts,
        "rdf_version": rdf_version(kind, text),
    }
    return wrap_result(
        kind="pull-result",
        title=f"Pull Result — {title} ({what})",
        command="pull",
        source_header=fm,
        service=target.endpoint,
        extra={"graph": graph} if kind in RDF else None,
        inputs=[{"iri": f"{source}#{options.id}" if options.id else source, "role": "primary", "description": about}],
        heading="Pull Result",
        text=[f"Retrieved via `{what}` from `{target.endpoint}` on {today()}."],
        block_id="pull-result",
        label=LABELS.get(kind, kind),
        content=text,
    )


# --- Recovering a whole DataBook ----------------------------------------------------------


def _recover(databook_id: str, target, options) -> None:
    kind = options.format or "turtle"
    if kind not in RDF:
        raise CommandError(f"--databook-id fetches graphs, as {' or '.join(RDF)}")
    meta_graph = f"{databook_id}#meta"
    if options.dry_run:
        log(f"[pull] [dry-run] Would query meta graph: {meta_graph}")
        log(f"[pull] [dry-run] Would enumerate graphs with prefix {databook_id}#, and those its meta graph names")
        log("[pull] [dry-run] Would pull each block and assemble DataBook")
        log(f"[pull] [dry-run] Output: {options.output or 'stdout'}")
        return

    facts = _header_facts(databook_id, target)
    graphs = graphs_in_store(target, databook_id)
    if not graphs:
        raise CommandError(
            f"no block graphs found for <{databook_id}>.\n"
            "  Verify the DataBook was pushed to this endpoint and has not been cleared.\n"
            f"  Use: databook list -e {target.endpoint}",
            5,
        )
    if options.verbose:
        log(f"[pull] Found {plural(len(graphs), 'block graph')}")
    blocks = []
    for graph, block_id in graphs.items():
        answer = web.graph_store(target, "GET", graph, type=QUERY_ACCEPT[kind])
        if options.verbose:
            log(f"[pull] GET  {target.gsp}  ?graph={graph}\n[pull]   Status: {answer.status}")
        if answer.status == 404:
            warn(f"block graph not found: {graph} (skipped)")
            continue
        body = web.check(answer, f"block graph {graph}").body
        name = block_id or re.sub(r"[^A-Za-z0-9_-]", "-", graph)
        meta = {} if graph.startswith(f"{databook_id}#") else {"graph": graph}
        blocks.append((graph, render_block(id=name, label=block_label(kind, body), content=body.rstrip(), meta=meta)))
    if not blocks:
        raise CommandError("all block graphs returned 404 — DataBook may have been cleared", 5)

    header = {
        "id": databook_id,
        "title": facts.get("title", "Recovered DataBook"),
        "type": "databook",
        "version": facts.get("version", "1.0.0"),
        "created": facts.get("created", today()),
        "process": {
            "transformer": "databook pull --databook-id",
            "transformer_type": "service",
            "transformer_iri": target.endpoint,
            "timestamp": now_seconds(),
            "inputs": [{"iri": graph} for graph, _ in blocks],
        },
    }
    text = render_frontmatter(yamlio.dump(header, width=1000, quote='"')) + "\n\n"
    text += "\n\n".join(block for _, block in blocks) + "\n"
    output = options.output
    if not output:
        output = re.sub(r"-+", "-", re.sub(r"[^a-zA-Z0-9_-]", "-", databook_id))[-60:].strip("-") + ".databook.md"
        if os.path.exists(output):
            raise CommandError(f"{output} is already here; name the file with --output")
    if write_output(output, text, options.encoding):
        log(f"[pull] Recovered {plural(len(blocks), 'block')} → {output}")


def _header_facts(databook_id: str, target) -> dict[str, str]:
    """Title, version and date from the header graph, in either vocabulary that push has used."""
    query = f"""PREFIX h:   <https://w3id.org/databook/header#>
PREFIX dct: <http://purl.org/dc/terms/>
PREFIX owl: <http://www.w3.org/2002/07/owl#>
SELECT ?title ?version ?created WHERE {{
  GRAPH <{databook_id}#meta> {{
    OPTIONAL {{ <{databook_id}> dct:title|h:title ?title }}
    OPTIONAL {{ <{databook_id}> owl:versionInfo|h:version ?version }}
    OPTIONAL {{ <{databook_id}> dct:created|h:created ?created }}
  }}
}}
LIMIT 1"""
    try:
        rows = select(target, query, "header graph")
    except CommandError as exc:
        if exc.code != 1:
            raise
        rows = []
    if not rows or not rows[0]:
        warn("no header graph found — proceeding with a made-up header")
        return {}
    return rows[0]
