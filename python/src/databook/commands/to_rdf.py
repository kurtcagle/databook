"""databook to-rdf: describe a whole DataBook as RDF."""

from __future__ import annotations

from .. import rdf
from ..header import document_copies, fields_of
from ..queries import block_graph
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
    iri = iri or rdf.document_iri(book, text)
    say = (lambda message: None) if options.quiet else warn
    fields = None
    if options.header:
        fields = fields_of(
            book.header,
            book.live_shapes,
            copies=document_copies(book.blocks),
            fetch=bool(options.fetch_profiles),
            warn=say,
        )
    described = rdf.to_rdf(book, doc_iri=iri, payloads=bool(options.payloads), graph_for=block_graph, header=fields)
    for message in described.warnings:
        say(message)
    write_output(options.output, described.serialize(format), options.encoding)
