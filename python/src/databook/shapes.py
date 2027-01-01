"""Validate RDF blocks, or a header, against SHACL shapes."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Callable

import pyoxigraph as ox

from . import header
from .blocks import PUSHABLE_LABELS, Block, BlockDocument, is_profile_copy, live_shapes
from .convert import RDF_INPUTS, ConversionError, convert, read_rdf
from .support import CommandError, find_block, log, warn

FORMATS = ("turtle", "json-ld")


# --- What to check, and against what ------------------------------------------------------


def data_blocks(book: BlockDocument, block_id: str | None = None) -> list[Block]:
    """The RDF blocks to validate: the one named, or all that are not samples."""
    if block_id:
        block = find_block(book, block_id)
        if block.label not in RDF_INPUTS:
            raise CommandError(f"block '{block_id}' has label '{block.label}', which is not RDF")
        return [block]
    rdf = PUSHABLE_LABELS - {"sparql-update"}
    found = [b for b in book.blocks if b.label in rdf and not b.quoted and not is_profile_copy(b)]
    if not found:
        raise CommandError("no RDF data blocks found in source DataBook")
    return found


def header_to_check(book: BlockDocument, name: str, *, profiles=True, offline=False, verbose=False) -> tuple[str, str]:
    """A header as Turtle, and the shapes for it: the core ones, those of the profiles it
    declares, and its own. The fields that those shapes name are in the Turtle too, so that
    the shapes have something to check."""
    resolved = []
    declared = book.frontmatter.get("profiles")
    if isinstance(declared, list) and declared and profiles:
        resolved, about_copies = header.resolve_with_copies(declared, header.profile_copies(book.blocks), offline)
        for message in about_copies:
            warn(message)
        for p in resolved:
            if p.problem:
                warn(f"profile <{p.iri}> could not be resolved ({p.problem}) -- continuing as core")
                continue
            if verbose:
                more = "additional shapes included" if p.shapes else "no additional shapes"
                log(f'[validate] profile {p.iri} resolved ({p.source}): "{p.title}", {more}')
        for message in header.unregistered_prefixes(book.blocks, resolved):
            warn(message)
    return with_shapes(book, name, resolved, live_shapes(book.blocks) if profiles else [], warn)


def with_shapes(
    book: BlockDocument,
    name: str,
    profiles: list[header.Profile],
    own: list[str],
    warn: Callable[[str], None] = lambda message: None,
) -> tuple[str, str]:
    """A header as Turtle, and all the shapes for it, with these profiles and shapes of its own."""
    fields, more, warnings = header.fields_for(profiles, own)
    for message in warnings:
        warn(message)
    return header.header_turtle(book.frontmatter, name, fields, warn), "\n\n".join([header.shapes_text(), *more])


def as_one_graph(blocks: list[Block]) -> str:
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


def jena_shacl(windows: bool = os.name == "nt") -> str | None:
    """Jena's ``shacl`` command, from ``$JENA_HOME`` or the ``PATH``. Jena has its scripts
    for Windows in a folder of their own."""
    home = os.environ.get("JENA_HOME")
    script = Path(home or "", *(("bat", "shacl.bat") if windows else ("bin", "shacl")))
    return (shutil.which(str(script)) if home else None) or shutil.which("shacl")


def _jena_environment(engine: str) -> dict[str, str]:
    """The environment for Jena. Its ``.bat`` files need ``JENA_HOME``; the other scripts work it out."""
    folder = Path(engine).parent
    known = os.environ.get("JENA_HOME") or os.environ.get("JENAROOT")
    if not known and folder.name.lower() == "bat" and (folder.parent / "lib").is_dir():
        return {**os.environ, "JENA_HOME": str(folder.parent)}
    return dict(os.environ)


def check(data: str, shapes: str, format: str = "turtle", engine: str | None = None) -> tuple[str, bool]:
    """Validate with Jena's ``shacl`` when ``engine`` names it, and else with pySHACL.

    Returns the report, as ``turtle`` or ``json-ld``, and whether it holds a violation."""
    report = _with_jena(engine, data, shapes) if engine else _with_pyshacl(data, shapes)
    try:
        quads, _ = read_rdf(report, "turtle")
        if not any(q.object == ox.NamedNode(f"{header.SH}ValidationReport") for q in quads):
            raise ConversionError("it has no sh:ValidationReport")
        violated = any(q.object == ox.NamedNode(f"{header.SH}Violation") for q in quads)
        if format == "json-ld":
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
            env=_jena_environment(engine),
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
