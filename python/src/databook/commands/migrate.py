"""databook migrate: rewrite DataBooks from an older form, changing nothing else."""

from __future__ import annotations

from ..rewrite import current_form, rewrite


def run(files: list[str], options) -> None:
    rewrite(files, options, current_form)
