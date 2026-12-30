"""databook from-markdown (once ``ingest``): turn a plain Markdown document into a DataBook.

A fenced block becomes a named block of the DataBook if it is annotated or its
language is RDF, SPARQL or a prompt. Every other line stays as it is.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass

from .. import yamlio
from ..blocks import Block, normalise_text, render_frontmatter, scan
from ..support import file_iri, log, now_seconds, read_input, today, write_output
from ..yamlio import js_str

RDF = ("turtle", "turtle12", "trig", "json-ld", "shacl", "manifest")
DATA = (*RDF, "sparql", "sparql-update", "prompt")
#: Header keys that have a place of their own. The rest go under source-metadata.
MAPPED = (
    "title version description license date created updated tags keywords subject author authors abstract namespace"
).split()


@dataclass
class Found:
    block: Block
    label: str
    #: The id to write above the block, or None if it has one or stays as it is.
    new_id: str | None
    named: bool


def run(source: str | None, options) -> None:
    text = normalise_text(read_input(source))
    piped = not source or source == "-"
    name = "stdin" if piped else os.path.basename(source)
    header, body = _split(text)
    lines = body.split("\n")
    found = _classify(lines)

    if options.dry_run or options.verbose:
        kept = [f for f in found if f.named]
        log(f"[ingest] Source: {name}")
        log(f"[ingest] Front matter keys: {', '.join(map(js_str, header)) or '(none)'}")
        log(f"[ingest] Blocks scanned:  {len(found)}")
        log(f"[ingest] Uplifted blocks:  {len(kept)}")
        log(f"[ingest] Literal blocks:   {len(found) - len(kept)}")
        for f in found:
            how = "[display-only]" if not f.named else "[label-inferred]" if f.new_id else "[adjacent]"
            log(f"  {'↑' if f.named else '·'} {f.block.label:<12} {how}  id={f.new_id or f.block.id or '(none)'}")
    if options.dry_run:
        return

    for f in reversed(found):
        if f.named:
            lines[f.block.open] = f"```{f.label}" if f.block.plain else lines[f.block.open]
        if f.new_id:
            lines.insert(f.block.open, f"<!-- databook:id: {f.new_id} -->")
    built = _header(header, found, name, "urn:input:stdin" if piped else file_iri(source), options)
    text = render_frontmatter(yamlio.dump(built, width=120, quote='"')) + "\n" + "\n".join(lines)
    if write_output(options.output, text, options.encoding) and not options.quiet:
        log(f"[ingest] Written to {options.output}")


def _split(text: str) -> tuple[dict, str]:
    """The document's own front matter, if it has any, and the rest."""
    match = re.match(r"\s*---[ \t]*\n(.*?\n)?---[ \t]*(?:\n|\Z)", text, re.DOTALL)
    if match:
        try:
            header = yamlio.load_json_schema(match[1] or "")
        except yamlio.YamlError:
            header = "malformed"
        if header is None or isinstance(header, dict):
            return header or {}, text[match.end() :]
    return {}, text


def _classify(lines: list[str]) -> list[Found]:
    blocks = [b for b in scan(lines) if not b.quoted]
    inside = {n for b in blocks for n in range(b.start, b.close + 1)}
    headings = [
        (n, m[1].strip())
        for n, line in enumerate(lines)
        if n not in inside and (m := re.match(r"#{1,3}\s+(.+)$", line))
    ]
    taken = {b.id for b in blocks if b.id}
    counters: dict[str, int] = {}
    out = []
    for b in blocks:
        label = b.label
        if label == "json" and re.search(r"""["']@context["']""", b.payload):
            label = "json-ld"
        annotated = any(":" not in key for key in b.all_meta)
        is_rdf_xml = label == "xml" and re.search(r"<rdf:RDF", b.payload, re.IGNORECASE)
        named = annotated or label in DATA or bool(is_rdf_xml)
        new_id = None
        if named and not b.id:
            count = counters[label] = counters.get(label, 0) + 1
            slug = _slug(next((text for n, text in reversed(headings) if n < b.start), ""))
            base = new_id = slug + (f"-{count}" if count > 1 else "") if slug else f"{label}-block-{count}"
            number = 1
            while new_id in taken:
                number += 1
                new_id = f"{base}-{number}"
            taken.add(new_id)
        out.append(Found(b, label, new_id, named))
    return out


def _header(source: dict, found: list[Found], name: str, iri: str, options) -> dict:
    def first(*keys: str):
        return next((source[k] for k in keys if source.get(k)), None)

    version = options.version or source.get("version") or "1.0.0"
    title = js_str(source["title"]) if source.get("title") else None
    slug = _slug(title) if title else os.path.splitext(name)[0]
    doc_id = options.id or f"urn:databook:{slug}-v{js_str(version)}"
    dated = first("date", "created", "updated")
    authors, tags = first("author", "authors"), first("tags", "keywords", "subject")
    if isinstance(authors, str):
        authors = [{"name": authors, "role": "orchestrator"}]
    elif isinstance(authors, list):
        authors = [{"name": a, "role": "contributor"} if isinstance(a, str) else a for a in authors]
    else:
        authors = None
    rest = {k: v for k, v in source.items() if k not in MAPPED}
    header = {
        "id": doc_id,
        "title": title or slug,
        "type": "databook",
        "version": version,
        "created": js_str(dated)[:10] if dated else today(),
        "status": source.get("status"),
        "author": authors,
        "description": first("description", "abstract"),
        "subject": tags if tags is None or isinstance(tags, list) else [tags],
        "license": source.get("license"),
        "domain": options.domain or source.get("domain"),
        "graph": _graph(found, doc_id, options, source),
        "source-metadata": rest or None,
        "process": {
            "transformer": "databook ingest",
            "transformer_type": "script",
            "transformer_iri": "https://w3id.org/databook/cli#ingest",
            "timestamp": now_seconds(),
            "inputs": [
                {
                    "iri": options.source_iri or iri,
                    "role": "primary",
                    "description": f"Source Markdown file: {name}",
                }
            ],
            "agent": {"name": "databook-cli", "iri": "https://w3id.org/databook/cli", "role": "orchestrator"},
        },
    }
    return _without_nulls(header)


def _graph(found: list[Found], doc_id: str, options, source: dict) -> dict | None:
    rdf = [f for f in found if f.named and f.label in RDF]
    if not rdf:
        return None
    from ..convert import ConversionError, count

    triples = subjects = 0
    for f in rdf:
        try:
            counted = count(f.block.payload, f.label, options.base_iri)
        except ConversionError:
            continue  # the block is kept as it is; validate is there to say what is wrong
        triples, subjects = triples + counted[0], subjects + counted[1]
    return {
        "namespace": options.namespace or source.get("namespace"),
        "named_graph": f"{doc_id}#graph",
        "triple_count": triples,
        "subjects": subjects,
        "rdf_version": "1.1",
    }


def _without_nulls(value):
    if isinstance(value, dict):
        return {k: _without_nulls(v) for k, v in value.items() if v is not None}
    return [_without_nulls(v) for v in value] if isinstance(value, list) else value


def _slug(text: str) -> str:
    text = re.sub(r"[^a-z0-9\s-]", "", text.lower())
    return re.sub(r"-+", "-", re.sub(r"\s+", "-", text)).strip("-")[:60]
