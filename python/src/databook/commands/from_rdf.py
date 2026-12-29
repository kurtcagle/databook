"""databook from-rdf: write the DataBook that an RDF description stands for."""

from __future__ import annotations

from pathlib import Path

from ..rewrite import INPUT_FORMATS, document_from_rdf
from ..support import CommandError, read_input, warn, write_output


def run(source: str | None, options) -> None:
    # TriG takes in Turtle and N-Triples too, so it is what piped text is read as.
    piped = not source or source == "-"
    name = options.from_ or ("trig" if piped else Path(source).suffix.lstrip(".").lower())
    if name not in INPUT_FORMATS:
        raise CommandError(
            f"unknown format '{name}'. Name one with --from: turtle, trig, n-triples, n-quads, json-ld, xml-rdf"
        )
    text = read_input(source)
    document, same = document_from_rdf(text, name, options.doc_iri, "stdin" if piped else source)
    if not same and not options.quiet:
        warn("W_READS_DIFFERENTLY: the DataBook written does not read back as the graph describes it")
    write_output(options.output, document, options.encoding)
