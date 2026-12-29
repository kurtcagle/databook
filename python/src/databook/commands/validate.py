"""databook validate: check RDF blocks, or the header, against SHACL shapes."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import pyoxigraph as ox

from .. import header
from ..blocks import PUSHABLE_LABELS, Block
from ..convert import RDF_INPUTS, ConversionError, convert, read_rdf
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
    warn,
    write_output,
)
from ..wrap import header_text, wrap_result

FORMATS = ("turtle", "json-ld")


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
        shapes, against = _header_shapes(book, options), header.namespace()
        what = f"the frontmatter of {source}"
    else:
        blocks = _data_blocks(book, options.block_id)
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
        data = _as_one_graph(blocks)
    report, violated = _validate(data, shapes, options)
    if not options.quiet:
        log(f"validate: {'VIOLATION' if violated else 'CONFORMS'} — {source}")
    if options.wrap:
        report = _wrapped(source, book.frontmatter, against, report, violated, options.format)
    if write_output(options.output, report, options.encoding) and options.verbose:
        log(f"[validate] Written to {options.output}")
    if violated and options.fail_on_violation:
        raise Stop(1)


# --- What to check, and against what ------------------------------------------------------


def _data_blocks(book, block_id: str | None) -> list[Block]:
    if block_id:
        block = find_block(book, block_id)
        if block.label not in RDF_INPUTS:
            raise CommandError(f"block '{block_id}' has label '{block.label}', which is not RDF")
        return [block]
    found = [b for b in book.blocks if b.label in PUSHABLE_LABELS and b.label != "sparql-update" and not b.quoted]
    if not found:
        raise CommandError("no RDF data blocks found in source DataBook")
    return found


def _shapes(reference: str) -> str:
    path, block_id = split_reference(reference)
    if block_id:
        return find_block(load_blocks(path), block_id, f" in {path}").payload
    return read_file(reference, "shapes file not found: {}")


def _header_shapes(book, options) -> str:
    parts = [header.shapes_text()]
    declared = book.frontmatter.get("profiles")
    if isinstance(declared, list) and declared and options.profiles:
        profiles = [header.resolve_profile(iri, bool(options.offline_profiles)) for iri in declared]
        for p in profiles:
            if p.problem:
                warn(f"profile <{p.iri}> could not be resolved ({p.problem}) -- continuing as core")
                continue
            if p.shapes:
                parts.append(p.shapes)
            if options.verbose:
                more = "additional shapes included" if p.shapes else "no additional shapes"
                log(f'[validate] profile {p.iri} resolved ({p.source}): "{p.title}", {more}')
        for message in header.unregistered_prefixes(book.blocks, profiles):
            warn(message)
    return "\n\n".join(parts)


def _as_one_graph(blocks: list[Block]) -> str:
    """All the blocks' triples together. Turtle blocks are read as one text, so that a
    later one can use the prefixes of an earlier one."""
    turtle = [b.payload for b in blocks if RDF_INPUTS[b.label] == ox.RdfFormat.TURTLE]
    try:
        if len(turtle) == len(blocks):
            return "\n".join(turtle)
        quads = read_rdf("\n".join(turtle), "turtle")[0]
        for block in blocks:
            if RDF_INPUTS[block.label] != ox.RdfFormat.TURTLE:
                quads += read_rdf(block.payload, block.label)[0]
    except ConversionError as exc:
        raise CommandError(str(exc), 1) from exc
    return ox.serialize({q.triple for q in quads}, format=ox.RdfFormat.N_TRIPLES).decode()


# --- Engines ----------------------------------------------------------------------------------


def _validate(data: str, shapes: str, options) -> tuple[str, bool]:
    """The report in the format asked for, and whether it holds a violation."""
    jena = Path(os.environ["JENA_HOME"], "bin", "shacl") if os.environ.get("JENA_HOME") else None
    engine = shutil.which(jena) if jena else None
    engine = engine or shutil.which("shacl")
    if options.verbose:
        log(f"[validate] Engine: {engine or 'pyshacl'}")
    report = _with_jena(engine, data, shapes) if engine else _with_pyshacl(data, shapes)
    try:
        quads, _ = read_rdf(report, "turtle")
        violated = any(q.object == ox.NamedNode(f"{header.SH}Violation") for q in quads)
        if options.format == "json-ld":
            report = convert(report, "turtle", "json-ld").content + "\n"
    except ConversionError as exc:
        raise CommandError(f"the SHACL engine did not write a report: {report.strip()[:300]}", 3) from exc
    return report, violated


def _with_jena(engine: str, data: str, shapes: str) -> str:
    with tempfile.TemporaryDirectory(prefix="databook-") as folder:
        paths = {name: Path(folder, f"{name}.ttl") for name in ("data", "shapes")}
        paths["data"].write_text(data, "utf-8")
        paths["shapes"].write_text(shapes, "utf-8")
        done = subprocess.run(
            [engine, "validate", "--shapes", str(paths["shapes"]), "--data", str(paths["data"])],
            capture_output=True,
            encoding="utf-8",
            errors="replace",
        )
    if not done.stdout:
        raise CommandError(f"SHACL engine ({engine}) failed: {done.stderr.strip()[:500]}", 3)
    return done.stdout


def _with_pyshacl(data: str, shapes: str) -> str:
    try:
        import pyshacl
        import rdflib
    except ImportError as exc:
        raise CommandError(
            "no SHACL engine available: install Jena (set JENA_HOME or put `shacl` on PATH), "
            "or pySHACL with: pip install 'databook[validate]'",
            3,
        ) from exc
    graphs = []
    for name, text in (("data", data), ("shapes", shapes)):
        try:
            graphs.append(rdflib.Graph().parse(data=text, format="turtle"))
        except Exception as exc:  # rdflib raises a range of parser errors
            raise CommandError(
                f"pySHACL cannot read the {name}: {exc}\n  It reads RDF 1.1 only. For RDF 1.2, install Jena.", 3
            ) from exc
    try:
        _, report, text = pyshacl.validate(graphs[0], shacl_graph=graphs[1])
    except Exception as exc:  # so does pySHACL, for shapes it cannot run
        raise CommandError(f"SHACL engine (pyshacl) failed: {exc}", 3) from exc
    if not isinstance(report, rdflib.Graph):
        raise CommandError(f"SHACL engine (pyshacl) failed: {text}", 3)
    return report.serialize(format="turtle")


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
