"""databook validate: check RDF blocks, or the header, against SHACL shapes."""

from __future__ import annotations

import os

from .. import header
from ..shapes import FORMATS, as_one_graph, check, data_blocks, header_shapes, jena_shacl
from ..support import (
    CommandError,
    Stop,
    file_iri,
    find_block,
    load_blocks,
    log,
    read_file,
    split_reference,
    today,
    write_output,
)
from ..wrap import header_text, wrap_result


def run(source: str, options) -> None:
    if options.format not in FORMATS:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: {', '.join(FORMATS)}")
    if options.header and (options.shapes or options.block_id):
        extra = "--shapes" if options.shapes else "--block-id"
        raise CommandError(
            f"{extra} is not used with --header, which checks the frontmatter against its own shapes and profiles"
        )
    if not options.header and not options.shapes:
        raise CommandError("--shapes <ref> is required (or use --header to validate the frontmatter)")
    book = load_blocks(source)
    if options.header:
        data = header.header_turtle(book.frontmatter, source)
        shapes = header_shapes(
            book, profiles=options.profiles, offline=bool(options.offline_profiles), verbose=options.verbose
        )
        against = header.namespace()
        what = f"the frontmatter of {source}"
    else:
        blocks = data_blocks(book, options.block_id)
        data = "\n".join(b.payload for b in blocks)
        shapes, against = _shapes(options.shapes), options.shapes
        what = f"{len(blocks)} block(s)"
        if options.verbose:
            log(f"[validate] Data blocks: {', '.join(b.id or b.label for b in blocks)}")
    if options.dry_run:
        log(f"[validate] Would validate {what} against {against}")
        log(f"[validate] Data: {data.count(chr(10)) + 1} lines")
        log(f"[validate] Shapes: {shapes.count(chr(10)) + 1} lines")
        return

    if not options.header:
        data = as_one_graph(blocks)
    engine = jena_shacl()
    if options.verbose:
        log(f"[validate] Engine: {engine or 'pyshacl'}")
    report, violated = check(data, shapes, options.format, engine)
    if not options.quiet:
        log(f"validate: {'VIOLATION' if violated else 'CONFORMS'} — {source}")
    if options.wrap:
        report = _wrapped(source, book.frontmatter, against, report, violated, options.format)
    if write_output(options.output, report, options.encoding) and options.verbose:
        log(f"[validate] Written to {options.output}")
    if violated and options.fail_on_violation:
        raise Stop(1)


def _shapes(reference: str) -> str:
    path, block_id = split_reference(reference)
    if block_id:
        return find_block(load_blocks(path), block_id, f" in {path}").payload
    return read_file(reference, "shapes file not found: {}")


def _wrapped(source: str, fm: dict, against: str, report: str, violated: bool, format: str) -> str:
    title = header_text(fm, "title") or os.path.basename(source)
    status = "VIOLATION" if violated else "CONFORMS"
    return wrap_result(
        kind="shacl-report",
        title=f"SHACL Report — {title} ({status})",
        command="validate",
        source_header=fm,
        service="urn:shacl:local",
        inputs=[
            {"iri": file_iri(source), "role": "primary", "description": f"Source DataBook: {title}"},
            {
                "iri": against if "://" in against else file_iri(split_reference(against)[0]),
                "role": "constraint",
                "description": f"SHACL shapes: {against}",
            },
        ],
        heading="SHACL Validation Report",
        text=[f"Status: **{status}**", f"Validated: `{source}` against `{against}` on {today()}."],
        block_id="shacl-report",
        label=format,
        content=report,
    )
