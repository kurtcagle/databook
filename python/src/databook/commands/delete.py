"""databook delete: remove a DataBook's graphs and its record in the index."""

from __future__ import annotations

from .. import web
from ..config import index_graph, triplestore
from ..graphs import graphs_in_store, graphs_of_file, named_graph, warn_shared
from ..support import CommandError, Stop, check_iri, load_blocks, log, plural, warn


def run(file: str | None, options) -> None:
    target = triplestore(options)
    target.gsp  # stop now if it cannot be worked out
    verbose = options.verbose or options.dry_run
    if options.databook_id:
        doc_id = check_iri(options.databook_id, "--databook-id")
        graphs = list(graphs_in_store(target, doc_id))
    elif not file:
        raise CommandError("delete requires a source DataBook file or --databook-id <iri>")
    else:
        book = load_blocks(file)
        if not book.frontmatter.get("id"):
            raise CommandError("DataBook has no id — cannot determine graphs to delete")
        doc_id = check_iri(book.frontmatter["id"], "the document's id")
        named, found = named_graph(book.frontmatter), graphs_of_file(book)
        warn_shared(found.shared)
        graphs = list(dict.fromkeys([*([named] if named else []), *found.own, *found.earlier]))
        graphs = graphs or list(graphs_in_store(target, doc_id))
    if not graphs and not options.meta:
        if not options.quiet:
            log("No named graphs found to delete.")
        return

    deleted = failed = 0
    for graph in graphs:
        if verbose:
            log(f"[delete] DELETE {target.gsp}  ?graph={graph}")
        if options.dry_run:
            deleted += 1
            continue
        try:
            answer = web.graph_store(target, "DELETE", graph)
            missing = answer.status == 404
            if not missing:
                web.check(answer, f"graph {graph}")
                deleted += 1
            if verbose:
                log(f"[delete]        {'not found (skipped)' if missing else f'Status: {answer.status}'}")
        except CommandError as exc:
            if exc.code == 4:
                raise
            log(f"error: {exc}")
            failed += 1
            refused = exc.code == 3

    if options.meta:
        graph = f"{doc_id}#meta"
        if verbose:
            log(f"[delete] DELETE {target.gsp}  ?graph={graph}  (meta)")
        if not options.dry_run:
            answer = web.graph_store(target, "DELETE", graph)
            if not answer.ok and answer.status != 404:
                warn(f"meta graph delete failed (HTTP {answer.status})")

    index = None if options.index_graph == "none" else options.index_graph or index_graph(target.endpoint)
    if index and options.dry_run:
        log(f"[delete] dry-run: would remove index record from {index}")
    elif index:
        _forget(target, check_iri(index, "--index-graph"), doc_id, verbose)

    if not options.quiet:
        ending = f", {failed} failed" if failed else ""
        log(f"{'[dry-run] ' if options.dry_run else ''}{plural(deleted, 'graph')} deleted{ending}")
    if failed:
        raise Stop(3 if refused and not deleted else 1)


def _forget(target, index: str, doc_id: str, verbose) -> None:
    update = f"WITH <{index}>\nDELETE {{ <{doc_id}> ?p ?o }}\nWHERE  {{ <{doc_id}> ?p ?o }}"
    if verbose:
        log(f"[delete] index record remove → {index}")
    try:
        answer = web.sparql_update(target, update)
        if not answer.ok:
            warn(f"index record removal failed (HTTP {answer.status})")
    except CommandError as exc:
        warn(f"index record removal error: {exc}")
