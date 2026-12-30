"""databook clear: remove a DataBook's graphs, one graph, or everything in a dataset."""

from __future__ import annotations

import sys

from .. import web
from ..config import triplestore
from ..support import CommandError, Stop, find_block, load_blocks, log, plural, warn

RDF = ("turtle", "turtle12", "trig", "shacl", "json-ld")


def run(file: str | None, options) -> None:
    target = triplestore(options)
    if options.verbose:
        log(f"[clear] SPARQL endpoint: {target.endpoint}")
        log(f"[clear] GSP endpoint:    {target.gsp}")
        log(f"[clear] Update endpoint: {target.update}")
    if options.all:
        _drop_all(target, options)
        return

    graphs = _graphs(file, options)
    if options.verbose or options.dry_run:
        for graph in graphs:
            log(f"[clear] DELETE {target.gsp}?graph={graph}")
        if options.dry_run:
            log("[clear] [dry-run: not sent]")
            return
    cleared = failed = 0
    for graph in graphs:
        try:
            answer = web.graph_store(target, "DELETE", graph)
            if answer.status == 404:
                warn(f"graph not found (already empty?): {graph}")
                continue
            web.check(answer, f"graph {graph}")
            if options.verbose:
                log(f"[clear] Cleared {graph} ({answer.status})")
            cleared += 1
        except CommandError as exc:
            if exc.code == 4:
                raise
            log(f"error: {exc}")
            failed += 1
            refused = exc.code == 3
    if cleared and not options.verbose:
        log(f"[clear] {plural(cleared, 'graph')} cleared.")
    if failed:
        raise Stop(1 if cleared else 3 if refused else 2)


def _drop_all(target, options) -> None:
    if not options.force and not options.dry_run:
        sys.stderr.write(
            f'This will DROP ALL graphs in the dataset at {target.endpoint}.\nType "yes" to confirm: '
        )
        sys.stderr.flush()
        if sys.stdin.readline().strip().lower() != "yes":
            log("[clear] Aborted.")
            return
    if options.verbose or options.dry_run:
        log(f"[clear] SPARQL UPDATE  {target.update}\n[clear]   DROP SILENT ALL")
        if options.dry_run:
            log("[clear] [dry-run: not sent]")
            return
    try:
        answer = web.check(web.sparql_update(target, "DROP SILENT ALL"), "DROP ALL")
    except CommandError as exc:
        raise CommandError(f"DROP ALL failed: {exc}", exc.code if exc.code == 4 else 3) from exc
    log(f"[clear] All graphs dropped ({answer.status}).")


def _graphs(file: str | None, options) -> list[str]:
    if options.graph:
        return [options.graph]
    if not file:
        raise CommandError("no graph IRIs resolved — supply a DataBook file, --graph, or --block-id.")
    book = load_blocks(file)
    fm = book.frontmatter
    doc_id = fm.get("id") or f"file://{file}"
    if options.block_id:
        return [f"{doc_id}#{find_block(book, options.block_id).id}"]
    blocks = [b for b in book.blocks if b.label in RDF and not b.quoted]
    if not blocks:
        raise CommandError(f"no pushable blocks found in {file}")
    graph = fm.get("graph")
    named = graph.get("named_graph") if isinstance(graph, dict) else None
    graphs = [named] if named and len(blocks) == 1 else [f"{doc_id}#{b.id or b.label}" for b in blocks]
    return [*dict.fromkeys(graphs), *([f"{doc_id}#meta"] if options.meta else [])]
