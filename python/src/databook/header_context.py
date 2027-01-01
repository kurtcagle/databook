"""What a header says by its own JSON-LD ``@context``, for ``databook push``.

The shapes come first and are not affected: a context only adds triples, for fields that
no shape describes and for other predicates. The JavaScript version is
``js/lib/header-context.js``.
"""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from dataclasses import dataclass, field

import pyoxigraph as ox

from .header import HeaderFields, core_fields
from .yamlio import js_str

#: Stands for the document while the header is read, since its id may be no absolute IRI.
_HERE = ox.NamedNode("urn:databook:this-document")


@dataclass
class HeaderContext:
    """What the context adds to the triples that shapes give."""

    #: N-Triples.
    triples: str = ""
    warnings: list[str] = field(default_factory=list)
    #: Takes the fields that no shape describes, and gives those that the context says
    #: nothing about either.
    left: Callable[[list[str]], list[str]] = lambda undescribed: undescribed


def header_context(frontmatter: dict, subject: str, fields: HeaderFields | None = None) -> HeaderContext:
    """What the header's own ``@context`` adds, with ``subject`` as the IRI of the document."""

    def nothing(why: str) -> HeaderContext:
        return HeaderContext(warnings=[f"W_HEADER_CONTEXT: the header's @context is not used, because {why}"])

    if "@context" not in frontmatter:
        return HeaderContext()
    frontmatter = _json(frontmatter)
    remote = _remote_contexts(frontmatter)
    if remote:
        return nothing(
            f"it names another one, {remote[0]}, and DataBook does not fetch it. Write the context out in the header"
        )
    header = _about_this_document(frontmatter)
    try:
        # A field with one predicate by both a shape and the context is the shape's: it knows the datatype.
        for item in (fields or core_fields()).fields:
            name = item.key.replace("[]", "")
            if name == "type" or "." in name or name not in header:
                continue
            alone = _read({"@context": header["@context"], "@id": _HERE.value, name: header[name]})
            if any(q.subject == _HERE and q.predicate.value == item.path for q in alone):
                header = _without(header, [name])
        store = _read(header)
    except SyntaxError as exc:
        return nothing(f"it can't be read: {exc}")
    if any(not isinstance(q.graph_name, ox.DefaultGraph) for q in store):
        return nothing("it puts triples in a graph of their own")

    def left(path: str) -> list[str]:
        names = path.replace("[]", "").split(".")
        if len(_read(_without(header, names))) == len(store):
            return [path]
        values = [v for v in _values_at(header, names) if isinstance(v, dict)]
        inside = dict.fromkeys(name for v in values for name in v if not name.startswith("@"))
        return [found for name in inside for found in left(f"{path}.{name}")]

    text = store.dump(format=ox.RdfFormat.N_TRIPLES, from_graph=ox.DefaultGraph()).decode()
    return HeaderContext(
        text.replace(str(_HERE), f"<{subject}>"), [], lambda undescribed: [f for path in undescribed for f in left(path)]
    )


def _json(value):
    """The value as JSON has it."""
    if isinstance(value, dict):
        return {js_str(key): _json(inner) for key, inner in value.items()}
    if isinstance(value, list):
        return [_json(item) for item in value]
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value if value is None or isinstance(value, (str, int, float)) else js_str(value)


def _remote_contexts(value) -> list[str]:
    """Every context in ``value`` that is only an address, or that imports another."""
    if isinstance(value, list):
        return [found for item in value for found in _remote_contexts(item)]
    found = []
    for key, inner in value.items() if isinstance(value, dict) else ():
        if key == "@context":
            found += [c for c in (inner if isinstance(inner, list) else [inner]) if isinstance(c, str)]
        if key == "@import":
            found.append(js_str(inner))
        found += _remote_contexts(inner)
    return found


def _read(header: dict) -> ox.Store:
    store = ox.Store()
    store.load(json.dumps(header, ensure_ascii=False), format=ox.RdfFormat.JSON_LD)
    return store


def _about_this_document(header: dict) -> dict:
    """The header with the document as its subject, unless it names another subject itself."""
    contexts = header["@context"] if isinstance(header["@context"], list) else [header["@context"]]
    terms = {name: term for c in contexts if isinstance(c, dict) for name, term in c.items()}

    def is_id(key: str) -> bool:
        term = terms.get(key)
        return key == "@id" or term == "@id" or (isinstance(term, dict) and term.get("@id") == "@id")

    rest = {key: value for key, value in header.items() if key != "id" or not is_id("id")}
    if any(is_id(key) for key in rest):
        return header
    return {**rest, "@id": _HERE.value}


def _without(holder, names: list[str]):
    """The same header without the field at this path, in every item of a list on the way."""
    if isinstance(holder, list):
        return [_without(item, names) for item in holder]
    name, *rest = names
    if not isinstance(holder, dict) or name not in holder:
        return holder
    others = {key: value for key, value in holder.items() if key != name}
    return {**others, name: _without(holder[name], rest)} if rest else others


def _values_at(holder, names: list[str]) -> list:
    name, *rest = names
    found = []
    for item in holder if isinstance(holder, list) else [holder]:
        value = item.get(name) if isinstance(item, dict) else None
        found += _values_at(value, rest) if rest else value if isinstance(value, list) else [value]
    return found
