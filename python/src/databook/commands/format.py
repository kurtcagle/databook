"""databook format: rewrite DataBooks in canonical form."""

from __future__ import annotations

from ..document import DataBookParseError, parse
from ..rewrite import rewrite
from ..support import CommandError, parse_document


def run(files: list[str], options) -> None:
    rewrite(files, options, canonical)


def canonical(text: str, name: str) -> str:
    book = parse_document(text, name)
    out = book.render()
    try:
        same = parse(out) == book
    except DataBookParseError:
        same = False
    if not same:  # prose that starts with "---" could be taken for a header
        raise CommandError(f"{name}: left as it is, because its canonical form would read differently", 1)
    return out
