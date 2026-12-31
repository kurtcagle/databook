"""What the commands need to know about SPARQL text and results."""

from __future__ import annotations

import re

import pyoxigraph as ox

from .convert import ConversionError, convert
from .document import BlockSegment, DataBook, is_absolute_iri, segment_iris
from .rdf import RDF_LANGUAGES, in_graph, parse_rdf
from .support import CommandError, find_block, load_blocks, read_file

QUERY_ACCEPT = {
    "turtle": "text/turtle",
    "trig": "application/trig",
    "json": "application/sparql-results+json",
    "csv": "text/csv",
    "tsv": "text/tab-separated-values",
    "markdown": "application/sparql-results+json",  # the table is made here
}
LABELS = {"json": "sparql-results"}
UPDATES = ("INSERT", "DELETE", "LOAD", "CLEAR", "CREATE", "DROP", "COPY", "MOVE", "ADD", "WITH")

_ESCAPE = r"\\(?:[tbnrf\"'\\]|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})"
_TOKEN = re.compile(
    rf"""
      (?P<string>\"\"\"(?:(?:\"|\"\")?(?:[^\"\\]|{_ESCAPE}))*\"\"\"
               |'''(?:(?:'|'')?(?:[^'\\]|{_ESCAPE}))*'''
               |\"(?:[^\"\\\n\r]|{_ESCAPE})*\"
               |'(?:[^'\\\n\r]|{_ESCAPE})*')
    | (?P<iri><(?:[^<>"{{}}|^`\\\x00-\x20]|\\u[0-9A-Fa-f]{{4}}|\\U[0-9A-Fa-f]{{8}})*>)
    | (?P<comment>\#[^\n\r]*)
    | (?P<name>[?$]\w+|@[A-Za-z][\w-]*|(?:[^\W\d_](?:[\w.-]*[\w-])?)?:(?:[\w:%.-]|\\.)*)
    | (?P<word>[A-Za-z_][\w]*)
    | (?P<other>.)
    """,
    re.VERBOSE | re.DOTALL,
)


def keywords(text: str) -> list[str]:
    """The bare words of a query in upper case. Strings, IRIs, comments, variables and
    prefixed names are passed over."""
    return [m["word"].upper() for m in _TOKEN.finditer(text) if m["word"]]


def query_type(text: str) -> str:
    """SELECT, CONSTRUCT, ASK or DESCRIBE, UPDATE for an update, or UNKNOWN."""
    for word in keywords(text):
        if word in ("SELECT", "CONSTRUCT", "ASK", "DESCRIBE"):
            return word
        if word in UPDATES:
            return "UPDATE"
    return "UNKNOWN"


def calls_a_service(text: str) -> bool:
    """Whether a query would call another server. ``\\uXXXX`` escapes are looked at both
    as they are written and as the character they stand for."""
    decoded = re.sub(
        r"\\u([0-9A-Fa-f]{4})|\\U([0-9A-Fa-f]{8})",
        lambda m: chr(min(int(m[1] or m[2], 16), 0x10FFFF)),
        text,
    )
    return any("SERVICE" in keywords(t) for t in (text, decoded))


def load_query(path: str | None, block_id: str | None, file: str | None, label: str = "sparql") -> tuple[str, str]:
    """The text of a query and where it came from: a block of a DataBook, or a file."""
    if block_id and file:
        raise CommandError("--id and --query are mutually exclusive")
    if file:
        return read_file(file, "query file not found: {}"), file
    if not block_id:
        raise CommandError("one of --id, --query, or source#id fragment syntax is required")
    if not path:
        raise CommandError("--id requires a source DataBook file")
    block = find_block(load_blocks(path), block_id, f" in {path}")
    if block.label != label:
        raise CommandError(f"block '{block_id}' has label '{block.label}', expected '{label}'")
    return block.payload, f"{path}#{block_id}"


def result_format(asked: str | None, kind: str, formats=QUERY_ACCEPT) -> str:
    """The format to use, checked, or the usual one for the type of query."""
    if asked is None:
        return "json" if kind in ("SELECT", "ASK") else "turtle"
    if asked not in formats:
        raise CommandError(f"unknown format '{asked}'. Valid formats: {', '.join(formats)}")
    return asked


# --- Queries on a DataBook's own data -----------------------------------------------------

LOCAL_FORMATS = ("json", "csv", "tsv", "markdown", "turtle")
_TABLES = {
    "json": ox.QueryResultsFormat.JSON,
    "csv": ox.QueryResultsFormat.CSV,
    "tsv": ox.QueryResultsFormat.TSV,
}


def check_local(query: str, asked: str | None) -> tuple[str, str]:
    """The type of a query that ``answer`` can run, and the format for its result.

    Updates and SERVICE are refused, so that nothing is changed and nothing is fetched.
    """
    kind = query_type(query)
    if kind == "UPDATE":
        raise CommandError("E_QUERY_UPDATE: query changes nothing; it runs SELECT, ASK, CONSTRUCT and DESCRIBE")
    if calls_a_service(query):
        raise CommandError("E_QUERY_SERVICE: the query calls another server with SERVICE, which query does not do")
    format = result_format(asked, kind, LOCAL_FORMATS)
    if (format == "turtle") != (kind in ("CONSTRUCT", "DESCRIBE")) and kind != "UNKNOWN":
        fits = "turtle" if kind in ("CONSTRUCT", "DESCRIBE") else "json, csv, tsv or markdown"
        raise CommandError(f"a {kind} query gives {fits}, not {format}")
    return kind, format


def answer(book: DataBook, doc_iri: str, query: str, format: str, *, origin: str, only: list[str] = ()) -> str:
    """Run a query that ``check_local`` has passed on the document's own RDF blocks."""
    store, prefixes = load_graphs(book, doc_iri, only)
    try:
        results = store.query(query, base_iri=doc_iri)
        if isinstance(results, ox.QueryTriples):
            return ox.serialize(dict.fromkeys(results), format=ox.RdfFormat.TURTLE, prefixes=prefixes).decode()
        if format == "markdown":
            return as_markdown(results.serialize(format=ox.QueryResultsFormat.JSON).decode())
        output = results.serialize(format=_TABLES[format]).decode()
        return output if output.endswith("\n") else output + "\n"
    except (SyntaxError, ValueError, OSError) as exc:
        raise CommandError(f"E_QUERY_FAILED: {origin}: {exc}", 1) from exc


def block_graph(block: BlockSegment, iri: str) -> str:
    """The graph a block's data goes in: the one its databook:graph names, or else ``<doc>#<id>``."""
    graph = block.meta.get("graph")
    return graph if is_absolute_iri(graph) else iri


def load_graphs(book: DataBook, doc_iri: str, only: list[str] = ()) -> tuple[ox.Store, dict[str, str]]:
    """A store with each RDF block in the graph its ``databook:graph`` names, or else ``<doc>#<id>``.

    The default graph holds all of them merged. Oxigraph can make that union itself,
    but it then counts a triple once for each graph that has it.

    Samples are left out unless ``only`` names them. A block that does not parse is
    an error, because a query on part of the data could give a wrong answer.
    """
    blocks = {i: s for i, s in zip(segment_iris(book, doc_iri), book.segments) if isinstance(s, BlockSegment)}
    if only:
        ids = {s.id for s in blocks.values()}
        for block_id in only:
            if block_id not in ids:
                raise CommandError(f"no block with id '{block_id}'")
        chosen = {i: s for i, s in blocks.items() if s.id in only}
        other = [s for s in chosen.values() if s.lang.lower() not in RDF_LANGUAGES]
        if other:
            raise CommandError(f"block '{other[0].id}' has label '{other[0].lang}', which is not RDF")
    else:
        chosen = {i: s for i, s in blocks.items() if s.lang.lower() in RDF_LANGUAGES and not s.is_sample}

    store, prefixes = ox.Store(), {}
    for iri, block in chosen.items():
        try:
            quads, declared = parse_rdf(block.source, RDF_LANGUAGES[block.lang.lower()], doc_iri)
        except SyntaxError as exc:
            raise CommandError(f"E_BLOCK_PARSE: block '{block.id or iri}' is not valid {block.lang}: {exc}", 1) from exc
        named = in_graph(quads, ox.NamedNode(block_graph(block, iri)))
        store.extend([*named, *(ox.Quad(q.subject, q.predicate, q.object) for q in quads)])
        prefixes = {**declared, **prefixes}
    return store, prefixes


def as_markdown(results: str) -> str:
    try:
        return convert(results, "sparql-results", "markdown").content + "\n"
    except ConversionError as exc:
        raise CommandError(f"cannot make a table: {exc}", 1) from exc
