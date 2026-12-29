"""Rewrite a DataBook in canonical form, from an older form to the current one, or from its RDF."""

from __future__ import annotations

from collections.abc import Callable

import pyoxigraph as ox

from .blocks import document_lines, match_line_endings, modernise, read_blocks
from .document import DataBookError, DataBookParseError, parse
from .rdf import DataBookRdfError, from_rdf, parse_rdf
from .support import CommandError, Stop, log, parse_document, read_file, write_output


def canonical(text: str, name: str) -> str:
    """The canonical form of a document, called ``name`` in messages."""
    book = parse_document(text, name)
    out = book.render()
    try:
        same = parse(out) == book
    except DataBookParseError:
        same = False
    if not same:  # prose that starts with "---" could be taken for a header
        raise CommandError(f"{name}: left as it is, because its canonical form would read differently", 1)
    return out


def current_form(text: str, name: str) -> str:
    """The document with its older forms rewritten and nothing else changed."""
    lines = modernise(document_lines(text.removeprefix("\ufeff")))
    if lines is None:
        raise CommandError(f"{name}: not a DataBook, because it has no frontmatter", 1)
    out = text[: text.startswith("\ufeff")] + match_line_endings("\n".join(lines), text)
    if out != text and reading(out) != reading(text):
        raise CommandError(f"{name}: left as it is, because the result would read differently", 1)
    return out


def reading(text: str) -> tuple:
    """What a document says, whichever form it is written in."""
    book = read_blocks(text)
    if book is None:
        return ()
    return book.frontmatter, [
        (b.id, b.label, b.role, b.display_only, b.all_meta, b.directives, b.payload) for b in book.blocks
    ]


INPUT_FORMATS = {
    "turtle": ox.RdfFormat.TURTLE, "ttl": ox.RdfFormat.TURTLE, "trig": ox.RdfFormat.TRIG,
    "n-triples": ox.RdfFormat.N_TRIPLES, "ntriples": ox.RdfFormat.N_TRIPLES, "nt": ox.RdfFormat.N_TRIPLES,
    "n-quads": ox.RdfFormat.N_QUADS, "nquads": ox.RdfFormat.N_QUADS, "nq": ox.RdfFormat.N_QUADS,
    "json-ld": ox.RdfFormat.JSON_LD, "jsonld": ox.RdfFormat.JSON_LD, "json": ox.RdfFormat.JSON_LD,
    "rdf": ox.RdfFormat.RDF_XML, "xml-rdf": ox.RdfFormat.RDF_XML,
}  # fmt: skip


def document_from_rdf(text: str, format: str, doc_iri: str | None, name: str) -> tuple[str, bool]:
    """The DataBook that a description stands for, and whether it reads back as described."""
    try:
        quads, _ = parse_rdf(text, INPUT_FORMATS[format], "https://example.org/")
    except SyntaxError as exc:
        raise CommandError(f"cannot parse {name} as {format}: {exc}", 1) from exc
    try:
        book = from_rdf([q.triple for q in quads if isinstance(q.graph_name, ox.DefaultGraph)], doc_iri)
        document = book.render()
    except DataBookRdfError as exc:
        raise CommandError(f"{exc.code}: {exc}", 1) from exc
    try:
        return document, parse(document) == book
    except DataBookError:
        return document, False


def rewrite(files: list[str], options, new_text: Callable[[str, str], str]) -> None:
    """Rewrite each file with ``new_text(text, name)``. One bad file does not stop the rest.

    With --check, print the name of each file that would change and exit with 1.
    """
    if options.output and len(files) > 1:
        raise CommandError("--output takes a single input file")
    code = 0
    for file in files:
        try:
            before = read_file(file)
            after = new_text(before, file)
        except CommandError as exc:
            log(f"error: {exc}")
            code = max(code, exc.code)
            continue
        if options.check:
            if after != before:
                print(file)
                code = max(code, 1)
        elif options.dry_run:
            write_output(None, after, options.encoding)
        elif after != before or options.output or options.encoding:
            write_output(options.output or file, after, options.encoding)
            if not options.quiet:
                log(f"info: rewritten: {options.output or file}")
    if code:
        raise Stop(code)
