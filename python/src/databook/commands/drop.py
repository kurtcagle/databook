"""databook drop: remove named blocks from a DataBook."""

from __future__ import annotations

from ..blocks import document_lines, match_line_endings
from ..support import CommandError, load_blocks, log, read_file, warn, write_output


def run(source: str, options) -> None:
    raw = read_file(source)
    book = load_blocks(source, raw)
    chosen = []
    for block_id in dict.fromkeys(options.id):
        block = book.find(block_id)
        if block:
            chosen.append(block)
        elif not options.ignore_missing:
            raise CommandError(
                f"E_DROP_NOT_FOUND: no block with id '{block_id}' in {source}.\n"
                "  Use --ignore-missing to skip absent ids silently."
            )
        elif not options.quiet:
            warn(f"W_DROP_NOT_FOUND: no block with id '{block_id}' — skipped")
    if not chosen:
        if not options.quiet:
            log("info: nothing to drop")
        return

    lines = document_lines(raw)
    for block in sorted(chosen, key=lambda b: -b.start):
        start = block.start
        if options.remove_prose:
            start = max([book.body_start, *(b.close + 1 for b in book.named if b.close < block.start)])
        del lines[start : block.close + 1]
    text = match_line_endings("\n".join(_collapse(lines)), raw)

    if options.dry_run:
        write_output(None, text, options.encoding)
        return
    target = options.output or source
    write_output(target, text, options.encoding)
    if not options.quiet:
        prose = " (with prose)" if options.remove_prose else ""
        log(f"info: dropped {', '.join(repr(b.id) for b in chosen)}{prose} from {target}")


def _collapse(lines: list[str]) -> list[str]:
    """At most two blank lines in a row, and one line break at the end."""
    out: list[str] = []
    for line in lines:
        if line.strip() or any(kept.strip() for kept in out[-2:]) or len(out) < 2:
            out.append(line)
    while out and not out[-1].strip():
        out.pop()
    return [*out, ""]
