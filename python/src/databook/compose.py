"""Put data and prose together as a new DataBook."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from . import yamlio
from .blocks import render_frontmatter
from .convert import ConversionError, count, has_triple_terms
from .support import log, render_block, warn
from .yamlio import js_str

COUNTED = ("turtle", "turtle12", "shacl", "trig")
#: What a block is for, if nobody says, by language.
ROLES = {
    "turtle": "primary", "turtle12": "primary", "trig": "primary", "json-ld": "primary",
    "shacl": "constraint", "sparql": "context", "sparql-update": "context", "xslt": "context",
    "xquery": "context", "prompt": "context",
}  # fmt: skip
KEY_ORDER = (
    "id title type version created path status author license domain subject description "
    "graph shapes encryption process"
).split()


@dataclass
class NewBlock:
    id: str
    label: str
    role: str | None
    content: str
    meta: dict = field(default_factory=dict)
    directives: dict = field(default_factory=dict)
    counts: tuple[int, int] | None = None

    def render(self) -> str:
        return render_block(
            id=self.id, label=self.label, content=self.content, meta=self.meta, directives=self.directives
        )


def graph_summary(blocks: list[NewBlock], *, quiet=False, verbose=False) -> dict:
    """The ``graph`` entry, with the triples counted, if there is any RDF."""
    if not any(b.label in COUNTED for b in blocks):
        return {}
    newer = any(b.label == "turtle12" for b in blocks)
    for b in blocks:
        if b.label not in COUNTED:
            continue
        try:
            b.counts = count(b.content, b.label)
            newer = newer or has_triple_terms(b.content, b.label)
            if verbose:
                log(f"[create]   {b.id}: {b.counts[0]} triples, {b.counts[1]} subjects")
        except ConversionError as exc:
            if not quiet:
                warn(f"W_TRIPLE_COUNT_FAILED: could not count triples in '{b.id}': {exc}")
    counted = [b.counts for b in blocks if b.counts]
    graph = {
        "triple_count": sum(c[0] for c in counted),
        "subjects": sum(c[1] for c in counted),
        "rdf_version": "1.2" if newer else "1.1",
    }
    return {"graph": {**graph, "reification": True} if newer else graph}


def merge(base: dict, over: dict) -> dict:
    out = dict(base)
    for key, value in over.items():
        if value is None:
            continue
        out[key] = merge(out.get(key) or {}, value) if isinstance(value, dict) and _mergeable(out, key) else value
    return out


def _mergeable(holder: dict, key: str) -> bool:
    return key in holder and (holder[key] is None or isinstance(holder[key], dict))


def without_nulls(value):
    if isinstance(value, dict):
        return {k: without_nulls(v) for k, v in value.items() if v is not None}
    if isinstance(value, list):
        return [without_nulls(v) for v in value if v is not None]
    return value


def in_order(header: dict) -> dict:
    return {k: header[k] for k in [*(k for k in KEY_ORDER if k in header), *(k for k in header if k not in KEY_ORDER)]}


def default_template(blocks: list[NewBlock], header: dict, body: str | None) -> str:
    intro = (body or js_str(header.get("description") or "")).strip()
    lines = [f"# {js_str(header.get('title', 'DataBook'))}", "", *([intro, ""] if intro else [])]
    for b in blocks:
        name = capitals(re.sub(r"-block$", "", b.id).replace("-", " "))
        lines += [f"## {name}{f' *({b.role})*' if b.role else ''}", ""]
        if b.counts:
            lines += [f"{b.counts[0]} triples, {b.counts[1]} distinct subjects.", ""]
        lines += [f"{{{{block:{b.id}}}}}", ""]
    return "\n".join(lines)


def assemble(header: dict, blocks: list[NewBlock], template: str, body: str | None, quiet) -> str:
    everything = "\n\n".join(b.render() for b in blocks)
    by_id = {b.id: b for b in blocks}
    placed = False

    def fill(match: re.Match) -> str:
        nonlocal placed
        name = match[1]
        if name == "blocks":
            placed = True
            return everything
        if name.startswith("block:"):
            block = by_id.get(name[6:])
            placed = placed or block is not None
            return block.render() if block else f"<!-- block '{name[6:]}' not found -->"
        if name == "body":
            return body or ""
        value: object = header
        for part in name.split("."):
            value = value.get(part) if isinstance(value, dict) else None
        if value is None:
            if not quiet:
                warn(f"W_TEMPLATE_UNRESOLVED: {match[0]}")
            return match[0]
        return js_str(value)

    text = re.sub(r"\{\{(block:[^}]+|\w[\w.]*)\}\}", fill, template)
    if blocks and not placed:
        text = f"{text.rstrip()}\n\n{everything}"
    return f"{render_frontmatter(yamlio.dump(header, width=100, quote=chr(34)))}\n\n{text.rstrip()}\n"


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def capitals(text: str) -> str:
    return re.sub(r"\b\w", lambda m: m[0].upper(), text)
