"""databook migrate: rewrite DataBooks from an older form, changing nothing else."""

from __future__ import annotations

from ..blocks import document_lines, match_line_endings, modernise, read_blocks
from ..rewrite import rewrite
from ..support import CommandError


def run(files: list[str], options) -> None:
    rewrite(files, options, current_form)


def current_form(text: str, name: str) -> str:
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
