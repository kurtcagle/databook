"""databook to-rdf: describe a whole DataBook as RDF."""

from __future__ import annotations

from .. import rdf
from ..support import CommandError, check_iri, load_document, warn, write_output

FORMATS = {"turtle": "turtle", "ttl": "turtle", "trig": "trig", "n-triples": "n-triples", "ntriples": "n-triples",
           "nt": "n-triples", "json-ld": "json-ld", "jsonld": "json-ld"}  # fmt: skip


def run(source: str | None, options) -> None:
    format = FORMATS.get(options.format)
    if not format:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: turtle, trig, n-triples, json-ld")
    if options.payloads and format == "turtle":
        format = "trig"
    if options.payloads and format == "n-triples":
        raise CommandError("n-triples cannot hold the payload graphs; use trig or json-ld")
    iri = check_iri(options.doc_iri, "--doc-iri") if options.doc_iri else None
    text, book = load_document(source)
    described = rdf.to_rdf(book, doc_iri=iri or rdf.document_iri(book, text), payloads=bool(options.payloads))
    if not options.quiet:
        for message in described.warnings:
            warn(message)
    write_output(options.output, described.serialize(format), options.encoding)
