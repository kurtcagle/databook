"""Describe a DataBook's header as RDF, using the shapes that say what it can hold,
and resolve the ``profiles`` it declares.

``schema/holon-databook-header.shacl.ttl`` names the header key for each property
in ``sh:codeIdentifier`` (``graph.named_graph``, ``process.inputs[]``), and its
predicate in ``sh:path``. So the mapping is read from the shapes and not repeated here,
and the shapes of a profile, or of the DataBook itself, can add fields to it.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field, replace
from functools import lru_cache
from typing import Callable, Container, Iterable

import pyoxigraph as ox

from . import data, web
from .blocks import Block, is_profile_copy, normalise_text, read_blocks
from .document import BlockSegment, fragment
from .rdf import RDF, XSD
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

    def subjects(self) -> list:
        return list(dict.fromkeys(s for found in self.objects.values() for s in found))

    def all(self, subject, predicate: str) -> list:
        return self.objects.get(predicate, {}).get(subject, [])

    def value(self, subject, predicate: str) -> str | None:
        node = self.node(subject, predicate)
        return node.value if node is not None else None

    def node(self, subject, predicate: str):
        return next(iter(self.all(subject, predicate)), None)

    def prefixes(self) -> dict[str, str]:
        found = {}
        for _, declaration in self.pairs(SH + "declare"):
            prefix, namespace = (self.value(declaration, SH + k) for k in ("prefix", "namespace"))
            if prefix is not None and namespace is not None:
                found[prefix] = namespace
        return found


#: More fields than this from one shapes graph are not meant. Shapes that lead to each other can name any number.
MOST = 1000


@dataclass
class About:
    """What a shape says about a field for people and agents. None of it affects validation."""

    description: str | None = None
    intent: list[str] = field(default_factory=list)
    agent_instruction: list[str] = field(default_factory=list)


@dataclass
class HeaderField:
    #: The YAML path: ``process.inputs[].role``. Right after reading, what ``sh:codeIdentifier``
    #: has: a path, or a plain name.
    key: str
    #: The predicate, or ``None`` when ``sh:path`` is not one predicate.
    path: str | None
    #: The shape of the mapping under the key, when it holds one.
    node: object
    datatype: str | None
    #: Whether the value is always an IRI, or is one when it looks like one.
    iri: bool
    either: bool
    #: Whether it is a mapping that the shape allows more than once.
    many: bool = False
    about: About = field(default_factory=About)


@dataclass
class Fact:
    """One triple of a header. The value is an IRI when ``iri`` is true."""

    subject: str
    predicate: str
    value: str
    datatype: str | None
    iri: bool
    key: str


def shapes_text() -> str:
    return data.path("schema/holon-databook-header.shacl.ttl").read_text("utf-8")


def _bare(key: str) -> str:
    return key.replace("[]", "")


@dataclass
class HeaderFields:
    """Which header fields there are, and the predicate of each."""

    namespace: str
    fields: list[HeaderField]
    #: The target classes of each node shape, which a part of the header gets.
    nodes: dict
    #: The class for each ``type``.
    types: dict[str, str]
    #: The fields that each shape is for, by their bare path. An empty one is the whole header.
    places: dict = field(default_factory=dict)
    #: The fields that later shapes gave each shape by a plain name.
    inside: dict = field(default_factory=dict)

    def extend(self, shapes: str, source: str = "the shapes") -> tuple[HeaderFields, list[str], list[str]]:
        """These fields and the ones that more shapes name, which were added, and what to warn about.

        A property shape counts when its node shape is for the header or a part of it: it
        targets ``databook:DataBookHeader`` or another class the header has, or it adds to
        a shape that is here already, or a field that counts points to it with ``sh:node``.
        So shapes for a document's data are not taken for the header's, whatever their
        ``sh:codeIdentifier`` says. A field that is here already stays as it is.

        A ``sh:codeIdentifier`` with a dot is a whole path. One without is a name in the
        mapping that its node shape is for, so it gives a field in each place that leads to
        that shape. A shape inside itself is not followed again, or the fields would never end.

        Raises SyntaxError if the shapes are not valid Turtle.
        """
        _, more, own = _read_shapes(_Graph(shapes))
        nodes, fields, added, warnings = dict(self.nodes), list(self.fields), [], []
        places, inside = {n: list(found) for n, found in self.places.items()}, dict(self.inside)
        by_key = {_bare(f.key): f for f in fields}
        headers = set(self.types.values())
        queue: list[tuple] = []
        done: set = set()
        nowhere = []

        def visit(shape, place: str | None, named: list[HeaderField]) -> None:
            if place is not None and place not in places.setdefault(shape, []):
                places[shape].append(place)
            queue.append((shape, place, named))

        for shape, classes in more.items():
            alike = [n for n, found in self.nodes.items() if n == shape or not set(found).isdisjoint(classes)]
            root = not headers.isdisjoint(classes)
            if alike or root:
                found = [""] * root + [place for n in alike for place in self.places.get(n, [])]
                for place in dict.fromkeys(found or [None]):
                    visit(shape, place, own[shape])
        for shape, place, named in queue:
            first, holder = shape not in done, f"{by_key[place].key}." if place else ""
            done.add(shape)
            if shape in more:
                nodes.setdefault(shape, more[shape])
            for item in named:
                plain = "." not in item.key
                if plain and place is None:
                    nowhere.append((shape, item.key))
                if place is None if plain else not first:
                    continue
                if plain:
                    item = replace(item, key=holder + item.key)
                key = _bare(item.key)
                here = by_key.get(key)
                if here:
                    if here.path != item.path:
                        warnings.append(
                            f"W_HEADER_SHAPE_CLASH: {source} would give the header field {item.key} the predicate "
                            f"{item.path or '(a path of several)'}, but it has {here.path} already, which stays"
                        )
                elif not item.path:
                    warnings.append(
                        f"W_HEADER_SHAPE_PATH: the header field {item.key} has an sh:path in {source} "
                        "that is not one predicate"
                    )
                elif len(added) == MOST:
                    warnings.append(
                        f"W_HEADER_SHAPE_MANY: {source} would add more than {MOST} header fields, "
                        "so the rest are left out"
                    )
                    queue.clear()
                    break
                else:
                    by_key[key] = item
                    fields.append(item)
                    added.append(item.key)
                node = item.node
                if node not in more and node not in self.nodes:
                    continue
                if key not in by_key:
                    if node in more and all(node != n for n, *_ in queue):
                        visit(node, None, own[node])
                elif not any(not p or f"{key}.".startswith(f"{p}.") for p in places.get(node, [])):
                    visit(node, key, self.inside.get(node, []) + own.get(node, []))
        for shape in done:
            inside[shape] = inside.get(shape, []) + [f for f in own.get(shape, []) if "." not in f.key]
        for shape, name in nowhere:
            if not places.get(shape):
                warnings.append(
                    f"W_HEADER_SHAPE_NAME: no usable header field leads to the shape with the plain name {name} in "
                    f"{source}, so there is no telling where it belongs. Give the whole path, or lead to the "
                    "shape with sh:node"
                )
        return HeaderFields(self.namespace, fields, nodes, self.types, places, inside), added, warnings

    def describe(self, header: dict, subject: str, taken: Container[str] = ()) -> tuple[list[Fact], list[str]]:
        """What a header says, one triple for each value, and the fields that hold something
        no shape describes. Parts of the header get no IRI that is in ``taken``."""
        cls = self.types.get(js_str(header.get("type")), f"{self.namespace}DataBookHeader")
        facts = [Fact(subject, RDF + "type", cls, None, True, "type")]
        undescribed: dict[str, None] = {}

        def walk(at: str, holder: dict, parent: str) -> None:
            names, holding = set(), _bare(parent)
            for item in self.fields:
                path = _bare(item.key)
                name = path.removeprefix(holding)
                if not path.startswith(holding) or not name or "." in name:
                    continue
                names.add(name)
                value = holder.get(name)
                repeats = item.key.endswith("[]") or (item.many and isinstance(value, list))
                if item.key == "type":
                    continue
                for index, one in enumerate(value if isinstance(value, list) else [value]):
                    if one is None or one == "":
                        continue
                    if item.node is None:
                        if isinstance(one, (dict, list)):
                            undescribed[item.key] = None
                        else:
                            facts.append(Fact(at, item.path or "", *_value(one, item), item.key))
                        continue
                    # An IRI has at most one "#", so a part of a part goes on with "-".
                    joint = "" if at.endswith("#") else "-" if "#" in at else "#"
                    part = f"{at}{joint}{fragment(name)}" + (f"-{index}" if repeats or index else "")
                    while part in taken:
                        part += "-header"
                    facts.append(Fact(at, item.path or "", part, None, True, item.key))
                    for c in self.nodes.get(item.node, []):
                        facts.append(Fact(part, RDF + "type", c, None, True, item.key))
                    if isinstance(one, dict):
                        walk(part, one, f"{item.key}.")
                    else:
                        undescribed[item.key] = None
            for key, value in holder.items():
                name = js_str(key)
                # `id` is the subject, and a key such as @context is for JSON-LD.
                if name in names or value is None or value == "" or (not parent and re.match(r"id\Z|@", name)):
                    continue
                undescribed[parent + name] = None

        walk(subject, header, "")
        return facts, list(undescribed)


def _read_shapes(graph: _Graph) -> tuple[list[HeaderField], dict, dict]:
    """The fields that a shapes graph names, the target classes of each node shape, and
    the fields of each."""
    fields, by_shape = [], {}
    for shape, key in graph.pairs(SH + "codeIdentifier"):
        path, kind = graph.node(shape, SH + "path"), graph.value(shape, SH + "nodeKind")
        datatype = graph.value(shape, SH + "datatype")
        found = HeaderField(
            key.value,
            path.value if isinstance(path, ox.NamedNode) else None,
            graph.node(shape, SH + "node"),
            datatype,
            iri=kind == SH + "IRI" or (not kind and not datatype and graph.node(shape, SH + "class") is not None),
            either=kind == SH + "IRIOrLiteral" or graph.node(shape, SH + "or") is not None,
            about=About(
                graph.value(shape, SH + "description"),
                *([o.value for o in graph.all(shape, SH + t)] for t in ("intent", "agentInstruction")),
            ),
        )
        once = found.key.endswith("[]") or graph.value(shape, SH + "maxCount") == "1"
        found.many = found.node is not None and not once
        fields.append(found)
        by_shape.setdefault(shape, []).append(found)
    nodes: dict = {}
    inside: dict = {}
    for shape in graph.subjects():
        classes = [t.value for t in graph.all(shape, SH + "targetClass")]
        own = [f for p in graph.all(shape, SH + "property") for f in by_shape.get(p, [])]
        if classes or own:
            nodes[shape], inside[shape] = classes, own
    return fields, nodes, inside


@lru_cache
def core_fields() -> HeaderFields:
    """The fields of the core shapes, ``schema/holon-databook-header.shacl.ttl``."""
    graph = _Graph(shapes_text())
    fields, nodes, _ = _read_shapes(graph)
    namespace = graph.prefixes()["databook"]
    types = {token.value: cls.value for cls, token in graph.pairs(namespace + "typeToken")}
    places = {
        n: [_bare(f.key) for f in fields if f.node == n] if set(found).isdisjoint(types.values()) else [""]
        for n, found in nodes.items()
    }
    return HeaderFields(namespace, fields, nodes, types, places)


def namespace() -> str:
    return core_fields().namespace


_TRUE = re.compile(r"true|yes|on|y|1", re.IGNORECASE)
_FALSE = re.compile(r"false|no|off|n|0", re.IGNORECASE)


def _value(value, item: HeaderField) -> tuple[str, str | None, bool]:
    """A value's text and datatype, and whether it is an IRI. No datatype is a plain string."""
    text = js_str(value)
    if item.iri or (item.either and re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*://", text)):
        return text, None, True
    if item.either or item.datatype in (None, XSD + "string", RDF + "langString"):
        return text, None, False
    if item.datatype == XSD + "integer":
        number = re.match(r"\s*([-+]?[0-9]+)", text)
        return (str(int(number[1])), item.datatype, False) if number else (text, None, False)
    if item.datatype == XSD + "boolean":
        word = "true" if _TRUE.fullmatch(text) else "false" if _FALSE.fullmatch(text) else None
        return (word, item.datatype, False) if word else (text, None, False)
    return text, item.datatype, False


def undescribed_warning(keys: list[str]) -> list[str]:
    """The warning for the fields that no shape describes, if there are any."""
    if not keys:
        return []
    what, they = ("this header field holds", "it is") if len(keys) == 1 else ("these header fields hold", "they are")
    return [
        f"W_HEADER_NO_SHAPE: no shape describes what {what}, "
        f"so {they} not in the header's triples: {', '.join(keys)}"
    ]


def header_turtle(
    frontmatter: dict,
    path: str | None = None,
    fields: HeaderFields | None = None,
    warn: Callable[[str], None] = lambda message: None,
    context: bool = False,
) -> str:
    """The header as Turtle, with the document's id or else its file as the subject.

    The fields are the core ones, unless others are given. ``warn`` is told of the
    header fields that no shape describes. With ``context``, the header's own ``@context``
    adds triples too: see :mod:`databook.header_context`."""
    fields = fields or core_fields()
    subject = frontmatter.get("id") or f"file://{encode_uri(path or 'unknown')}"
    facts, undescribed = fields.describe(frontmatter, str(subject))
    more = ""
    if context:
        from .header_context import header_context

        found = header_context(frontmatter, str(subject), fields)
        more, undescribed = found.triples, found.left(undescribed)
        for message in found.warnings:
            warn(message)
    for message in undescribed_warning(undescribed):
        warn(message)
    lines = [f"@prefix databook: <{fields.namespace}> .", f"@prefix xsd:      <{XSD}> .", ""]
    for f in facts:
        predicate = "a" if f.predicate == RDF + "type" else f"<{f.predicate}>"
        lines.append(f"<{f.subject}> {predicate} {_term(f)} .")
    return "\n".join(lines) + "\n" + more


def _term(fact: Fact) -> str:
    if fact.iri:
        return f"<{fact.value}>"
    if fact.datatype in (XSD + "integer", XSD + "boolean"):
        return fact.value
    text = fact.value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r")
    if fact.datatype is None:
        return f'"{text}"'
    short = fact.datatype.startswith(XSD)
    return f'"{text}"^^' + (f"xsd:{fact.datatype[len(XSD) :]}" if short else f"<{fact.datatype}>")


# --- Profiles ------------------------------------------------------------------------------


@dataclass
class Profile:
    iri: str
    title: str = ""
    source: str = ""
    #: The prefixes it registers. ``None`` when only a copy of its shapes is at hand.
    prefixes: dict[str, str] | None = field(default_factory=dict)
    shapes: str = ""
    #: Why it could not be resolved, or empty.
    problem: str = ""
    version: str | None = None
    #: How the DataBook's copy of its shapes stands to it, if there is one: ``current``,
    #: ``behind``, ``unchecked`` when the profile could not be read, or ``edited``.
    copy: str | None = None
    #: The id of the block that holds the copy.
    block: str | None = None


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
    return profile_from(text, iri, source)


def profile_from(text: str, iri: str, source: str) -> Profile:
    """What the text of a profile's own DataBook says."""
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
    version = book.frontmatter.get("version")
    return Profile(
        iri,
        js_str(book.frontmatter.get("title") or iri),
        source,
        graph.prefixes(),
        shapes,
        version=None if version is None else js_str(version),
    )


@dataclass
class ProfileCopy:
    """A copy of a profile's shapes that a DataBook holds."""

    iri: str
    id: str | None
    #: The version that the profile had then.
    version: str | None
    title: str
    shapes: str
    #: The text is not the one its checksum is for.
    edited: bool


def shapes_checksum(text: str) -> str:
    """The checksum of a profile's shapes, whatever the line endings."""
    return hashlib.sha256(normalise_text(text).encode("utf-8", "replace")).hexdigest()


def _copy(id: str | None, meta: dict, directives: dict, text: str) -> ProfileCopy:
    iri = meta["profile"]
    edited = meta.get("sha256") != shapes_checksum(text)
    return ProfileCopy(iri, id, directives.get("version"), meta.get("label") or iri, text, edited)


def profile_copies(blocks: list[Block]) -> list[ProfileCopy]:
    """The copies of profiles' shapes among these blocks: those with ``databook:profile``."""
    return [_copy(b.id, b.all_meta, b.directives, b.payload) for b in blocks if is_profile_copy(b) and not b.quoted]


def document_copies(blocks: list[BlockSegment]) -> list[ProfileCopy]:
    """The same for the blocks of a whole document."""
    return [
        _copy(b.id, b.meta, b.directives, b.source)
        for b in blocks
        if b.lang.lower() == "shacl" and b.meta.get("profile")
    ]


def with_copy(profile: Profile, copy: ProfileCopy | None) -> tuple[Profile, list[str]]:
    """What a profile gives a DataBook that may hold a copy of its shapes, and what to warn about.

    A copy is a pinned one: it is used in place of the profile until it is updated, with a
    warning when the profile is at hand and has other shapes by now. A copy that was edited
    is not what its profile says, so it is never used."""
    if copy is None:
        return profile, []
    where = f"the copy of profile <{copy.iri}> in block '{copy.id or '(unnamed)'}'"
    if copy.edited:
        message = f"W_PROFILE_COPY_EDITED: {where} is not the text that its checksum is for, so it is not used"
        message += "" if profile.problem else ". The profile itself is"
        return replace(profile, copy="edited", block=copy.id), [message]
    pinned = Profile(copy.iri, copy.title, "copy", profile.prefixes, copy.shapes, version=copy.version, block=copy.id)
    if profile.problem:
        # Only the profile itself says which prefixes it registers.
        return replace(pinned, copy="unchecked", prefixes=None), []
    if shapes_checksum(profile.shapes) == shapes_checksum(copy.shapes):
        return replace(pinned, copy="current"), []
    then, now = copy.version or "no version", profile.version or "no version"
    return replace(pinned, copy="behind"), [
        f"W_PROFILE_COPY_BEHIND: {where} is used, but the profile's shapes have changed since "
        f"({f'still {now}' if then == now else f'{then}, now {now}'}). databook profile --update takes them over"
    ]


def resolve_with_copies(
    iris: Iterable, copies: list[ProfileCopy], offline: bool = False
) -> tuple[list[Profile], list[str]]:
    """The profiles that a DataBook declares, with the copies it holds, and what to warn about."""
    found, warnings = [], []
    for iri in map(js_str, iris):
        profile, more = with_copy(resolve_profile(iri, offline), next((c for c in copies if c.iri == iri), None))
        found.append(profile)
        warnings += more
    return found, warnings


def fields_for(profiles: Iterable[Profile], own: Iterable[str]) -> tuple[HeaderFields, list[str], list[str]]:
    """The header fields for one DataBook, the shapes to check its header with besides the
    core ones, and what to warn about.

    The core fields come first, then those that its profiles name, then those that its own
    live ``shacl`` blocks name. ``own`` has the text of those blocks."""
    fields, shapes, warnings = core_fields(), [], []
    for p in profiles:
        if p.problem or not p.shapes:
            continue
        shapes.append(p.shapes)
        try:
            fields, _, more = fields.extend(p.shapes, f"profile <{p.iri}>")
            warnings += more
        except SyntaxError:
            warnings.append(f"the shapes of profile <{p.iri}> are not valid Turtle")
    for text in own:
        try:
            fields, added, more = fields.extend(text, "the DataBook's own shapes")
        except SyntaxError:
            continue
        warnings += more
        # A block that names no header field has shapes for the document's data, and is not for here.
        if added:
            shapes.append(text)
    return fields, shapes, warnings


def fields_of(
    frontmatter: dict,
    own: Iterable[str],
    *,
    copies: list[ProfileCopy] | None = None,
    fetch: bool | None = False,
    warn: Callable[[str], None] = lambda message: None,
) -> HeaderFields:
    """The header fields for a DataBook, with those of the profiles it declares and of its
    own shapes. Only validation reads a profile from the web unasked, so without ``fetch``
    a profile that does not ship with this package, and that the DataBook holds no copy
    of, gives a warning. ``None`` is for a caller that has no way to ask for it."""
    declared = frontmatter.get("profiles") or []
    declared = declared if isinstance(declared, list) else [declared]
    profiles, about_copies = resolve_with_copies(declared, copies or [], offline=not fetch)
    for message in about_copies:
        warn(message)
    for p in profiles:
        if p.problem:
            why = f"could not be read ({p.problem})" if fetch else "is not one that comes with DataBook"
            hint = "" if fetch is not False else ". --fetch-profiles reads it from its address"
            warn(f"profile <{p.iri}> {why}, so any header fields it adds are left out{hint}")
    fields, _, warnings = fields_for(profiles, own)
    for message in warnings:
        warn(message)
    return fields


def unregistered_prefixes(blocks: list[Block], profiles: list[Profile]) -> list[str]:
    """What to warn about: annotations whose prefix no declared profile registers."""
    # A copy has a profile's shapes and not its prefixes, so there is nothing to go by.
    if any(p.prefixes is None for p in profiles):
        return []
    known = {prefix for p in profiles for prefix in p.prefixes or ()}
    return [
        f"block '{b.id or '(unnamed)'}': comment key '{key}' uses prefix '{key.split(':')[0]}:', "
        "which no declared profile registers"
        for b in blocks
        for key in b.all_meta
        if ":" in key and key.split(":")[0] not in known
    ]


