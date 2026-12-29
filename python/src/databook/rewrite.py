"""What ``format`` and ``migrate`` share: rewrite files in place, or only check them."""

from __future__ import annotations

from collections.abc import Callable

from .support import CommandError, Stop, log, read_file, write_output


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
