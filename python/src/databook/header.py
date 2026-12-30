"""Describe a DataBook's header as RDF, using the shapes that say what it can hold,
and resolve the ``profiles`` it declares.

``schema/holon-databook-header.shacl.ttl`` names the header key for each property
in ``sh:codeIdentifier`` (``graph.named_graph``, ``process.inputs[]``), so the
mapping is read from the shapes and not repeated here.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache

import pyoxigraph as ox

from . import data, web
from .blocks import Block, read_blocks
from .rdf import XSD
from .support import CommandError, encode_uri
from .yamlio import js_str

SH = "http://www.w3.org/ns/shacl#"


class _Graph:
    """Enough of a graph to look things up by subject and predicate."""

    def __init__(self, turtle: str = ""):
        self.objects: dict = {}
        self.add(turtle)

    def add(self, turtle: str) -> None:
        for q in ox.parse(turtle, format=ox.RdfFormat.TURTLE, rename_blank_nodes=True):
            self.objects.setdefault(q.predicate.value, {}).setdefault(q.subject, []).append(q.object)

    def pairs(self, predicate: str) -> list[tuple]:
        return [(s, o) for s, found in self.objects.get(predicate, {}).items() for o in found]

    def value(self, subject, predicate: str) -> str | None:
        node = self.node(subject, predicate)
        return node.value if node is not None else None

    def node(self, subject, predicate: str):
        return next(iter(self.objects.get(predicate, {}).get(subject, [])), None)

    def prefixes(self) -> dict[str, str]:
        found = {}
        for _, declaration in self.pairs(SH + "declare"):
            prefix, namespace = (self.value(declaration, SH + k) for k in ("prefix", "namespace"))
            if prefix is not None and namespace is not None:
                found[prefix] = namespace
        return found


@dataclass
class _Property:
    key: str
    path: str
    node: object
    datatype: str | None
    iri: bool
    either: bool


@dataclass
class _Shapes:
    namespace: str
    properties: list[_Property]
    classes: dict
    types: dict[str, str]


def shapes_text() -> str:
    return data.path("schema/holon-databook-header.shacl.ttl").read_text("utf-8")


@lru_cache
def _shapes() -> _Shapes:
    graph = _Graph(shapes_text())
    namespace = graph.prefixes()["databook"]
    classes: dict = {}
    for shape, target in graph.pairs(SH + "targetClass"):
        classes.setdefault(shape, []).append(target.value)
    return _Shapes(
        namespace,
        [
            _Property(
                key.value,
                graph.value(shape, SH + "path") or "",
                graph.node(shape, SH + "node"),
                graph.value(shape, SH + "datatype"),
                graph.value(shape, SH + "nodeKind") == SH + "IRI",
                graph.node(shape, SH + "or") is not None,
            )
            for shape, key in graph.pairs(SH + "codeIdentifier")
        ],
        classes,
        {token.value: cls.value for cls, token in graph.pairs(namespace + "typeToken")},
    )


def namespace() -> str:
    return _shapes().namespace


def header_turtle(frontmatter: dict, path: str | None = None) -> str:
    """The header as Turtle, with the document's id or else its file as the subject."""
    shapes = _shapes()
    subject = frontmatter.get("id") or f"file://{encode_uri(path or 'unknown')}"
    cls = shapes.types.get(str(frontmatter.get("type")), f"{shapes.namespace}DataBookHeader")
    triples = [f"<{subject}> a <{cls}> ."]
    _walk(str(subject), frontmatter, "", triples)
    prefixes = [f"@prefix databook: <{shapes.namespace}> .", f"@prefix xsd:      <{XSD}> .", ""]
    return "\n".join([*prefixes, *triples]) + "\n"


def _walk(subject: str, holder, parent: str, out: list[str]) -> None:
    if not isinstance(holder, dict):
        return
    prefix = f"{parent}." if parent else ""
    for prop in _shapes().properties:
        rest = prop.key[len(prefix) :]
        if not prop.key.startswith(prefix) or not rest or "." in rest or prop.key == "type":
            continue
        name = rest.removesuffix("[]")
        repeats = rest.endswith("[]")
        value = holder.get(name)
        if value is None or value == "":
            continue
        for index, item in enumerate(value if repeats and isinstance(value, list) else [value]):
            if item is None:
                continue
            if prop.node is None:
                if item != "":
                    out.append(f"<{subject}> <{prop.path}> {_term(item, prop)} .")
                continue
            # An IRI has at most one "#", so a part of a part goes on with "-".
            joint = "" if subject.endswith("#") else "-" if "#" in subject else "#"
            child = f"{subject}{joint}{name}" + (f"-{index}" if repeats else "")
            out.append(f"<{subject}> <{prop.path}> <{child}> .")
            out += [f"<{child}> a <{cls}> ." for cls in _shapes().classes.get(prop.node, [])]
            _walk(child, item, prop.key, out)


def _term(value, prop: _Property) -> str:
    text = js_str(value)
    literal = '"' + text.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") + '"'
    if prop.iri or (prop.either and re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*://", text)):
        return f"<{text}>"
    if prop.either:
        return literal
    if prop.datatype in (XSD + "date", XSD + "dateTime"):
        return f"{literal}^^xsd:{prop.datatype[len(XSD) :]}"
    if prop.datatype == XSD + "integer":
        number = re.match(r"\s*([-+]?\d+)", text)
        return str(int(number[1])) if number else literal
    if prop.datatype == XSD + "boolean":
        return "true" if value else "false"
    return literal


# --- Profiles ------------------------------------------------------------------------------


@dataclass
class Profile:
    iri: str
    title: str = ""
    source: str = ""
    prefixes: dict[str, str] = field(default_factory=dict)
    shapes: str = ""
    #: Why it could not be resolved, or empty.
    problem: str = ""


def resolve_profile(iri: str, offline: bool = False) -> Profile:
    """Find a profile among those that ship with the package, then at its own address."""
    bundled = json.loads(data.path("schema/profiles/index.json").read_text("utf-8")).get(iri)
    if bundled:
        text, source = data.path(f"schema/profiles/{bundled}").read_text("utf-8"), "bundled"
    elif offline:
        return Profile(iri, problem="not in bundled registry (offline mode -- network fetch skipped)")
    elif not str(iri).startswith(("http://", "https://")):
        return Profile(iri, problem="not in bundled registry and not an HTTP(S) IRI to fetch")
    else:
        try:
            answer = web.request("GET", iri, headers={"Accept": "text/markdown, text/plain, */*"}, timeout=30)
        except CommandError as exc:
            return Profile(iri, problem=f"fetch failed: {exc}")
        if not answer.ok:
            return Profile(iri, problem=f"fetch failed: HTTP {answer.status}")
        text, source = answer.body, "network"

    book = read_blocks(text)
    if book is None:
        return Profile(iri, problem="no DataBook frontmatter found in resolved content")
    graph = _Graph()
    for block in book.blocks:
        if block.label in ("turtle", "shacl"):
            try:
                graph.add(block.payload)
            except SyntaxError:
                pass  # a profile can hold examples that are not meant to parse
    shapes = "\n\n".join(b.payload for b in book.blocks if b.label == "shacl")
    return Profile(iri, js_str(book.frontmatter.get("title") or iri), source, graph.prefixes(), shapes)


def unregistered_prefixes(blocks: list[Block], profiles: list[Profile]) -> list[str]:
    """What to warn about: annotations whose prefix no declared profile registers."""
    known = {prefix for p in profiles for prefix in p.prefixes}
    return [
        f"block '{b.id or '(unnamed)'}': comment key '{key}' uses prefix '{key.split(':')[0]}:', "
        "which no declared profile registers"
        for b in blocks
        for key in b.all_meta
        if ":" in key and key.split(":")[0] not in known
    ]


