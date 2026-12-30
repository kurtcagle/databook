"""What the commands need to know about SPARQL text and results."""

from __future__ import annotations

import re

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
