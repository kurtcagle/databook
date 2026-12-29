"""databook sequence: list the parts of a DataBook stored in HolonBridge, in order."""

from __future__ import annotations

import json

from ..holonbridge import call
from ..support import CommandError, write_output

FORMATS = ("table", "json")


def run(options) -> None:
    if options.format not in FORMATS:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: {', '.join(FORMATS)}")
    query = {"graph": options.graph, "doc": options.doc_iri}
    answer = call(options, "sequence", "GET", "/databook/sequence", query=query)
    if options.format == "json":
        text = json.dumps(answer, indent=2, ensure_ascii=False) + "\n"
    else:
        rows = [("#", "Type", "Segment")]
        rows += [(str(s["index"]), s["type"], s["segment"]) for s in answer.get("segments", [])]
        text = "".join(f"{number:>4}  {kind:<6} {iri}\n" for number, kind, iri in rows)
    write_output(options.output, text)
