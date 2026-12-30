"""databook format: rewrite DataBooks in canonical form."""

from __future__ import annotations

from ..rewrite import canonical, rewrite


def run(files: list[str], options) -> None:
    rewrite(files, options, canonical)
