"""The shapes that a DataBook's header has to follow, and whose they are, for ``databook
profile`` and the MCP server. The Node.js CLI has the same in ``js/commands/profile.js``."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import pyoxigraph as ox

from .convert import ConversionError, read_rdf
from .header import SH, HeaderField, Profile, _Graph, annotations, core_fields, shapes_text

READ_FROM = {"bundled": "package", "network": "address", "file": "file", "copy": "copy"}


@dataclass
class Source:
    """One part of the shapes. Its origin is ``core``, a profile's IRI, or ``#`` and the id
    of the DataBook's own block."""

    origin: str
    iri: str | None
    title: str | None
    version: str | None
    read_from: str | None
    block: str | None = None
    copy: str | None = None
    problem: str | None = None
    text: str = ""

    def about(self) -> dict:
        return {k: v for k, v in vars(self).items() if k != "text"}

    def as_turtle(self) -> str:
        """The shapes under a comment that says whose they are."""
        block = f"block '{self.block or '(unnamed)'}'"
        if self.read_from == "databook":
            heading = f"The DataBook's own shapes, from {block}"
        else:
            where = {
                "package": "from this package",
                "address": "from its address",
                "file": "from a file given here",
                "copy": f"from the copy in {block}" + (", which is behind" if self.copy == "behind" else ""),
            }[self.read_from]
            what = "Core shapes of the DataBook header" if self.origin == "core" else f'Profile "{self.title}"'
            heading = f"{what}, {version_of(self)}, {where}: {self.iri}"
        body = self.text.rstrip() if self.text.strip() else "# It has no shapes."
        heading = re.sub(r"\s+", " ", heading)
        return f"# ==== {heading} ====\n\n{body}\n"


@dataclass
class Contract:
    sources: list[Source] = field(default_factory=list)
    fields: list[dict] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def as_json(self, id: str | None, core: bool = True) -> dict:
        return {
            "id": id,
            "sources": [s.about() for s in self.sources if core or s.origin != "core"],
            "fields": [f for f in self.fields if core or f["origin"] != "core"],
        }


def version_of(thing) -> str:
    return f"version {thing.version}" if thing.version else "no version"


def contract_of(profiles: list[Profile], own: list[tuple[str | None, str | None, str]]) -> Contract:
    """All the shapes for one header and the fields they name. ``own`` has the id, title and
    text of the DataBook's own live ``shacl`` blocks."""
    core, fields = shapes_text(), core_fields()
    version = next(o.value for _, o in _Graph(core).pairs("http://www.w3.org/2002/07/owl#versionInfo"))
    found = Contract([Source("core", fields.namespace, "DataBook header", version, "package", text=core)])
    found.fields = _describe(fields.fields, "core", core)

    def extend(text: str, origin: str, name: str) -> list[str] | None:
        nonlocal fields
        try:
            fields, added, more = fields.extend(text, name)
        except SyntaxError:
            return None
        found.warnings += more
        found.fields += _describe([f for f in fields.fields if f.key in added], origin, text)
        return added

    for p in profiles:
        if p.problem:
            found.sources.append(
                Source(p.iri, p.iri, None, None, None, block=p.block, copy=p.copy, problem=p.problem)
            )
            continue
        found.sources.append(
            Source(p.iri, p.iri, p.title, p.version, READ_FROM[p.source], block=p.block, copy=p.copy, text=p.shapes)
        )
        if p.shapes and extend(p.shapes, p.iri, f"profile <{p.iri}>") is None:
            found.warnings.append(f"the shapes of profile <{p.iri}> are not valid Turtle")
    for id, title, text in own:
        origin = f"#{id or ''}"
        # A block that names no header field has shapes for the document's data, and is not for here.
        if extend(text, origin, "the DataBook's own shapes"):
            found.sources.append(Source(origin, None, title, None, "databook", block=id, text=text))
    return found


def _describe(fields: list[HeaderField], origin: str, shapes: str) -> list[dict]:
    about = annotations(shapes)
    return [
        {
            "key": f.key,
            "predicate": f.path,
            "kind": "mapping" if f.node is not None else "iri" if f.iri else "iri or text" if f.either else "text",
            "datatype": f.datatype,
            "origin": origin,
            **vars(about[f.key]),
        }
        for f in fields
    ]


def violations_in(report: str) -> list[str]:
    """The messages of a SHACL report's violations, each with the header field it is about."""
    try:
        quads = read_rdf(report, "turtle")[0]
    except ConversionError:
        return []
    said: dict = {}
    for q in quads:
        said.setdefault(q.subject, {}).setdefault(q.predicate.value, q.object)

    def one(result: dict, *terms: str) -> str:
        return next((result[SH + t].value for t in terms if SH + t in result), "")

    return sorted(
        {
            f"{one(r, 'resultPath', 'focusNode')}: {one(r, 'resultMessage', 'sourceConstraintComponent')}"
            for r in said.values()
            if r.get(SH + "resultSeverity") == ox.NamedNode(SH + "Violation")
        }
    )


def changed_lines(before: str, after: str) -> list[str]:
    """The lines that differ, with ``- `` for one that goes and ``+ `` for one that comes."""
    a, b = (re.split(r"\r\n?|\n", text) for text in (before, after))
    while a and b and a[0] == b[0]:
        a, b = a[1:], b[1:]
    while a and b and a[-1] == b[-1]:
        a, b = a[:-1], b[:-1]
    # common[i][j] is how many lines a from i and b from j have in common, in order.
    common = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in reversed(range(len(a))):
        for j in reversed(range(len(b))):
            common[i][j] = common[i + 1][j + 1] + 1 if a[i] == b[j] else max(common[i + 1][j], common[i][j + 1])
    out, i, j = [], 0, 0
    while i < len(a) or j < len(b):
        if i < len(a) and j < len(b) and a[i] == b[j]:
            i, j = i + 1, j + 1
        elif j == len(b) or (i < len(a) and common[i + 1][j] >= common[i][j + 1]):
            out.append(f"- {a[i]}")
            i += 1
        else:
            out.append(f"+ {b[j]}")
            j += 1
    return out
