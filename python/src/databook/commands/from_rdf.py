"""databook from-rdf: write the DataBook that an RDF description stands for."""

from __future__ import annotations

from pathlib import Path

import pyoxigraph as ox

from ..document import DataBookError, parse
from ..rdf import DataBookRdfError, from_rdf, parse_rdf
from ..support import CommandError, read_input, warn, write_output

FORMATS = {
    "turtle": ox.RdfFormat.TURTLE, "ttl": ox.RdfFormat.TURTLE, "trig": ox.RdfFormat.TRIG,
    "n-triples": ox.RdfFormat.N_TRIPLES, "ntriples": ox.RdfFormat.N_TRIPLES, "nt": ox.RdfFormat.N_TRIPLES,
    "n-quads": ox.RdfFormat.N_QUADS, "nquads": ox.RdfFormat.N_QUADS, "nq": ox.RdfFormat.N_QUADS,
    "json-ld": ox.RdfFormat.JSON_LD, "jsonld": ox.RdfFormat.JSON_LD, "json": ox.RdfFormat.JSON_LD,
    "rdf": ox.RdfFormat.RDF_XML, "xml-rdf": ox.RdfFormat.RDF_XML,
}  # fmt: skip


def run(source: str | None, options) -> None:
    # TriG takes in Turtle and N-Triples too, so it is what piped text is read as.
    piped = not source or source == "-"
    name = options.from_ or ("trig" if piped else Path(source).suffix.lstrip(".").lower())
    if name not in FORMATS:
        raise CommandError(
            f"unknown format '{name}'. Name one with --from: turtle, trig, n-triples, n-quads, json-ld, xml-rdf"
        )
    text = read_input(source)
    try:
        quads, _ = parse_rdf(text, FORMATS[name], "https://example.org/")
    except SyntaxError as exc:
        raise CommandError(f"cannot parse {'stdin' if piped else source} as {name}: {exc}", 1) from exc
    try:
        book = from_rdf([q.triple for q in quads if isinstance(q.graph_name, ox.DefaultGraph)], options.doc_iri)
        document = book.render()
    except DataBookRdfError as exc:
        raise CommandError(f"{exc.code}: {exc}", 1) from exc
    try:
        same = parse(document) == book
    except DataBookError:
        same = False
    if not same and not options.quiet:
        warn("W_READS_DIFFERENTLY: the DataBook written does not read back as the graph describes it")
    write_output(options.output, document, options.encoding)
