"""databook sparql-update: run an update on a triplestore."""

from __future__ import annotations

from .. import web
from ..config import triplestore
from ..queries import load_query
from ..support import log, split_reference


def run(source: str | None, options) -> None:
    path, named = (source, None) if options.id else split_reference(source)
    target = triplestore(options)
    update, origin = load_query(path, options.id or named, options.query, "sparql-update")
    if options.verbose or options.dry_run:
        log(f"[sparql-update] POST {target.update}")
        log(f"[sparql-update]       Source: {origin}")
        if options.dry_run:
            log(f"[sparql-update]       [not sent]\n\nUpdate:\n{update}")
            return
    answer = web.check(web.sparql_update(target, update), f"sparql-update {origin}")
    if not options.quiet:
        log(f"sparql-update: 1 operation completed against {target.update}")
    if options.verbose:
        log(f"[sparql-update]       Status: {answer.status}")
