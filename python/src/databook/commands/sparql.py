"""databook sparql: run a query on a triplestore."""

from __future__ import annotations

from .. import web
from ..config import triplestore
from ..convert import ConversionError, convert
from ..queries import LABELS, QUERY_ACCEPT, load_query, query_type, result_format
from ..support import CommandError, file_iri, load_blocks, log, split_reference, today, write_output
from ..wrap import wrap_result


def run(source: str | None, options) -> None:
    path, named = (source, None) if options.id else split_reference(source)
    target = triplestore(options)
    query, origin = load_query(path, options.id or named, options.query)
    kind = query_type(query)
    format = result_format(options.format, kind)
    accept = QUERY_ACCEPT[format]
    if options.verbose or options.dry_run:
        log(f"[sparql] POST {target.endpoint}")
        log(f"[sparql]       Source: {origin}")
        log(f"[sparql]       Type: {kind}")
        log(f"[sparql]       Accept: {accept}")
        for graph in options.graph:
            log(f"[sparql]       Graph: {graph}")
        if options.dry_run:
            log(f"[sparql]       [not sent]\n\nQuery:\n{query}")
            return

    answer = web.check(web.sparql_query(target, query, accept, options.graph), f"sparql query {origin}")
    if options.verbose:
        log(f"[sparql]       Status: {answer.status}, {len(answer.body.encode())} bytes")
    text = as_markdown(answer.body) if format == "markdown" else answer.body
    if options.wrap:
        text = wrap_result(
            kind="sparql-result",
            title=f"SPARQL Result — {origin}",
            command="sparql",
            source_header=load_blocks(path).frontmatter if path else None,
            service=target.endpoint,
            inputs=[
                {
                    "iri": file_iri(path or options.query),
                    "role": "primary",
                    "description": f"SPARQL {kind} from {origin}",
                }
            ],
            heading=f"SPARQL {kind} Result",
            text=[f"Query: `{origin}` against `{target.endpoint}` on {today()}."],
            block_id="sparql-result",
            label=LABELS.get(format, format),
            content=text,
        )
    if write_output(options.output, text, options.encoding) and options.verbose:
        log(f"[sparql] Written to {options.output}")


def as_markdown(results: str) -> str:
    try:
        return convert(results, "sparql-results", "markdown").content + "\n"
    except ConversionError as exc:
        raise CommandError(f"cannot make a table: {exc}", 1) from exc
