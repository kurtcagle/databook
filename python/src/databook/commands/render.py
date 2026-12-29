"""databook render: write out a DataBook that is stored in HolonBridge."""

from __future__ import annotations

from ..holonbridge import call
from ..support import CommandError, log, write_output


def run(options) -> None:
    answer = call(options, "render", "GET", "/databook/render", query={"graph": options.graph, "doc": options.doc_iri})
    if not isinstance(answer.get("databook"), str):
        raise CommandError("the answer holds no DataBook", 1)
    if write_output(options.output, answer["databook"], options.encoding) and not options.quiet:
        log(f"rendered: {answer.get('doc_iri')} → {options.output}")
