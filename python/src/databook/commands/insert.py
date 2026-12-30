"""databook insert: add a file as a named block, or edit the prose between blocks."""

from __future__ import annotations

from pathlib import Path

from ..blocks import BlockDocument, document_lines, match_line_endings
from ..support import CommandError, load_blocks, log, read_file, render_block, warn, write_output

LANGUAGES = {
    ".ttl": "turtle", ".turtle": "turtle", ".rq": "sparql", ".sparql": "sparql", ".shacl": "shacl",
    ".json": "json", ".jsonld": "json-ld", ".yaml": "yaml", ".yml": "yaml", ".md": "markdown",
    ".trig": "trig", ".n3": "turtle", ".nt": "ntriples", ".xml": "xml", ".csv": "csv", ".tsv": "tsv",
    ".txt": "text", ".prompt": "prompt",
}  # fmt: skip
MODES = ("append", "prepend", "replace")


def run(source: str, file: str | None, options) -> None:
    if options.id:
        verb = f"block '{options.id}'"
        text, done = _insert_block(source, file, options)
    else:
        verb = "prose"
        text, done = _insert_prose(source, options)
    if options.dry_run:
        write_output(None, text, options.encoding)
        return
    target = options.output or source
    write_output(target, text, options.encoding)
    if not options.quiet:
        log(f"info: {verb} {done} in {target}")


def _prose(options) -> str | None:
    if not options.markdown:
        return None
    if options.markdown.startswith("@"):
        return read_file(options.markdown[1:], "markdown file not found: {}").rstrip()
    return options.markdown.rstrip()


def _insert_block(source: str, file: str | None, options) -> tuple[str, str]:
    if not file:
        raise CommandError("E_INSERT_NO_DATA: a data file to insert is required (--id given but no [file] argument)")
    if options.before and options.after:
        raise CommandError("E_INSERT_ANCHOR_CONFLICT: --before and --after are mutually exclusive")
    raw = read_file(source)
    book = load_blocks(source, raw)
    existing = book.find(options.id)
    if existing and not options.force:
        raise CommandError(
            f"E_INSERT_ID_EXISTS: block id '{options.id}' already exists in {source}.\n"
            "  Use --force to overwrite the existing block."
        )
    content = read_file(file, "data file not found: {}")

    # Overwriting keeps the annotations and directives that the block already had.
    block = render_block(
        id=options.id,
        label=options.lang or LANGUAGES.get(Path(file).suffix.lower(), "text"),
        content=content.rstrip(),
        meta={**(existing.all_meta if existing else {}), "source": file},
        directives=existing.directives if existing else None,
    ).split("\n")
    prose = _prose(options)
    above = ["", prose, ""] if prose else []

    lines = document_lines(raw)
    if existing:
        if above and not options.quiet:
            warn(
                f"W_INSERT_FORCE_PROSE: --markdown content prepended before '{options.id}'; "
                "existing prose above the block is preserved."
            )
        lines[existing.start : existing.close + 1] = [*above, *block]
    elif options.before:
        at = _anchor(book, options.before, "--before").start
        lines[at:at] = [*above, *block, ""]
    elif options.after:
        at = _anchor(book, options.after, "--after").close + 1
        lines[at:at] = ["", *above, *block, ""]
    else:
        lines = ["\n".join(lines).rstrip(), "", *above, *block, ""]
    return match_line_endings("\n".join(lines), raw), "replaced" if existing else "inserted"


def _anchor(book: BlockDocument, block_id: str, flag: str):
    block = book.find(block_id)
    if block is None:
        raise CommandError(f"E_INSERT_ANCHOR_NOT_FOUND: no block with id '{block_id}' ({flag})")
    return block


def _insert_prose(source: str, options) -> tuple[str, str]:
    prose = _prose(options)
    if not prose:
        raise CommandError(
            "E_INSERT_PROSE_NO_MARKDOWN: --id is absent (prose mode) but --markdown was not supplied.\n"
            '  Provide --markdown "text" | @path, or supply --id to insert a block.'
        )
    mode = options.markdown_mode.lower()
    if mode not in MODES:
        raise CommandError(
            f"E_INSERT_MARKDOWN_MODE: unknown --markdown-mode '{options.markdown_mode}'.\n"
            f"  Valid values: {', '.join(MODES)}."
        )
    raw = read_file(source)
    book = load_blocks(source, raw)
    lines = document_lines(raw)
    header, body = lines[: book.body_start], lines[book.body_start :]
    if mode == "append":
        text = "\n".join(lines).rstrip() + "\n\n" + prose + "\n"
    elif mode == "prepend":
        text = "\n".join([*header, "", prose, "", "\n".join(body).lstrip()]).rstrip() + "\n"
    else:
        blocks = ["\n".join(lines[b.start : b.close + 1]) for b in book.named]
        text = "\n".join([*header, "", "\n\n".join([prose, *blocks]), ""])
    return match_line_endings(text, raw), {"append": "appended", "prepend": "prepended", "replace": "replaced"}[mode]
