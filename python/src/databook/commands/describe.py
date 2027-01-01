"""databook describe: ask a triplestore to describe one or more IRIs."""

from __future__ import annotations

import re

from .. import web
from ..config import triplestore
from ..convert import rdf_version
from ..support import CommandError, check_iri, file_iri, load_blocks, log, today, write_output
from ..wrap import header_text, namespace_of, wrap_result

ACCEPT = {"turtle": "text/turtle", "trig": "application/trig", "json-ld": "application/ld+json"}


def run(file: str | None, options) -> None:
    iris = options.iri
    for iri in [*iris, *([options.graph] if options.graph else [])]:
        check_iri(iri, "the value")
    if options.format not in ACCEPT:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: {', '.join(ACCEPT)}")
    target = triplestore(options)
    header = load_blocks(file).frontmatter if file else {}
    query = "DESCRIBE " + "\n  ".join(f"<{i}>" for i in iris) + (f"\nFROM <{options.graph}>" if options.graph else "")
    accept = ACCEPT[options.format]
    if options.verbose or options.dry_run:
        log(f"[describe] POST {target.endpoint}")
        log(f"[describe]       IRIs: {', '.join(iris)}")
        log(f"[describe]       Accept: {accept}")
        log(f"[describe]       Query:\n{query}")
        if options.dry_run:
            log("[describe]       [not sent]")
            return

    answer = web.check(web.sparql_query(target, query, accept), f"describe {iris[0]}")
    if options.verbose:
        log(f"[describe]       Status: {answer.status}, {len(answer.body.encode())} bytes")
    text = answer.body
    if options.wrap:
        names = [re.split(r"[#/]", i)[-1] or i for i in iris]
        about = f"Resource: `{iris[0]}`" if len(iris) == 1 else f"Resources: {', '.join(f'`{n}`' for n in names)}"
        described = {"iris": iris, **({"graph": options.graph} if options.graph else {})}
        source = f"Source DataBook: {header_text(header, 'title') or file}" if file else "No source DataBook"
        text = wrap_result(
            kind="describe-result",
            title=f"Describe — {names[0] if len(iris) == 1 else f'{len(iris)} resources'}",
            command="describe",
            source_header=header,
            service=target.endpoint,
            extra={
                "graph": {
                    "namespace": namespace_of(header, "{id}#"),
                    "named_graph": "{id}#describe-result",
                    "rdf_version": rdf_version(options.format, text),
                },
                "describe": described,
            },
            inputs=[{"iri": file_iri(file) if file else "urn:input:none", "role": "context", "description": source}],
            heading="Describe Result",
            text=[
                f"{about} from `{target.endpoint}` on {today()}.",
                *([f"Graph scope: `{options.graph}`"] if options.graph else []),
            ],
            block_id="describe-result",
            label=options.format,
            content=text,
        )
    if write_output(options.output, text, options.encoding) and options.verbose:
        log(f"[describe] Written to {options.output}")
