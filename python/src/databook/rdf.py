"""A DataBook as RDF, and back.

::

    <doc> a dbk:DataBook ;
        dbk:frontmatter "..."^^lang:yaml ;
        dbk:sequence ( <doc#p-3f9a...> <doc#intro-query> <doc#p-77c1...> ) .

    <doc#p-3f9a...> a dbk:Prose ; dbk:inDocument <doc> ;
        dbk:text "## Overview\\n..."^^lang:markdown .

    <doc#intro-query> a dbk:Block ; dbk:inDocument <doc> ;
        dbk:blockId "intro-query" ; dbk:info "sparql" ;
        dbk:directive <doc#intro-query/directive/mode> ;
        dbk:source "SELECT ..."^^lang:sparql .

The sequence is the document, so it is an ``rdf:List`` and positions are not
stored. A block's ``dbk:source`` literal is the truth. With ``payloads=True`` each
RDF block is also parsed into a graph of its own, linked by ``dbk:graph``. Those
graphs are derived, and :func:`from_rdf` ignores them.

The namespaces are HolonBridge's, which calls them provisional.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Callable, Iterable

import pyoxigraph as ox

from .document import (
    BlockSegment,
    DataBook,
    DataBookError,
    ProseSegment,
    Segment,
    document_iri,
    fragment,
    parse,
    segment_iris,
)

if TYPE_CHECKING:
    from .header import HeaderFields

DBK = "https://w3id.org/databook/doc#"
LANG = "https://w3id.org/databook/lang#"
RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
DCTERMS = "http://purl.org/dc/terms/"
OWL = "http://www.w3.org/2002/07/owl#"
XSD = "http://www.w3.org/2001/XMLSchema#"
DATABOOK = "https://w3id.org/databook/header#"
PREFIXES = {"dbk": DBK, "lang": LANG, "dcterms": DCTERMS, "owl": OWL}

_TYPE = ox.NamedNode(RDF + "type")
_FIRST = ox.NamedNode(RDF + "first")
_REST = ox.NamedNode(RDF + "rest")
_NIL = ox.NamedNode(RDF + "nil")

#: The block languages that hold RDF, by fence language.
RDF_LANGUAGES = {
    "turtle": ox.RdfFormat.TURTLE,
    "turtle12": ox.RdfFormat.TURTLE,
    "ttl": ox.RdfFormat.TURTLE,
    "shacl": ox.RdfFormat.TURTLE,
    "trig": ox.RdfFormat.TRIG,
    "json-ld": ox.RdfFormat.JSON_LD,
    "n-triples": ox.RdfFormat.N_TRIPLES,
}


class DataBookRdfError(DataBookError):
    """The RDF does not describe a well-formed DataBook."""

    def __init__(self, message: str):
        super().__init__("bad-description", message)


def _dbk(name: str) -> ox.NamedNode:
    return ox.NamedNode(DBK + name)


def _language_datatype(lang: str) -> ox.NamedNode:
    return ox.NamedNode(LANG + (fragment(lang.lower()) if lang else "text"))


def parse_rdf(text: str, format: ox.RdfFormat, base: str) -> tuple[list[ox.Quad], dict[str, str]]:
    """The quads in a text, with its blank nodes renamed, and the prefixes it uses.

    Raises SyntaxError if the text cannot be parsed. Nothing is ever fetched.
    """
    parser = ox.parse(text, format=format, base_iri=base, rename_blank_nodes=True)
    quads = list(parser)
    return quads, dict(sorted(parser.prefixes.items()))


def number_blank_nodes(quads: Iterable[ox.Quad], names: dict | None = None) -> list[ox.Quad]:
    """The same quads with blank nodes called b0, b1 and so on, so that output repeats."""
    names = {} if names is None else names

    def rename(term):
        if isinstance(term, ox.BlankNode):
            return names.setdefault(term, ox.BlankNode(f"b{len(names)}"))
        if isinstance(term, ox.Triple):
            return ox.Triple(rename(term.subject), term.predicate, rename(term.object))
        return term

    return [ox.Quad(rename(q.subject), q.predicate, rename(q.object), rename(q.graph_name)) for q in quads]


# --- To RDF ------------------------------------------------------------------------


@dataclass
class DataBookRdf:
    doc_iri: str
    triples: list[ox.Triple]
    #: Graph IRI -> the quads parsed from a block's source (only with ``payloads``).
    payloads: dict[str, list[ox.Quad]] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    _payload_prefixes: dict[str, str] = field(default_factory=dict)

    def serialize(self, format: str = "turtle") -> str:
        """``turtle``, ``trig``, ``n-triples`` or ``json-ld``. Payload graphs need
        ``trig`` or ``json-ld``."""
        payloads = [q for quads in self.payloads.values() for q in quads]
        if payloads and format not in ("trig", "json-ld"):
            raise ValueError(f"{format} cannot hold the payload graphs; use trig or json-ld")
        if format in ("turtle", "trig"):
            text = _turtle(self.triples)
            if payloads:
                prefixes = {k: v for k, v in self._payload_prefixes.items() if k not in PREFIXES}
                text += "\n" + ox.serialize(payloads, format=ox.RdfFormat.TRIG, prefixes=prefixes).decode()
            return text
        if format == "n-triples":
            return ox.serialize(self.triples, format=ox.RdfFormat.N_TRIPLES).decode()
        if format == "json-ld":
            quads = [ox.Quad(t.subject, t.predicate, t.object) for t in self.triples]
            return ox.serialize([*quads, *payloads], format=ox.RdfFormat.JSON_LD).decode()
        raise ValueError(f"unknown format {format!r}")


def to_rdf(
    source: str | DataBook,
    *,
    doc_iri: str | None = None,
    payloads: bool = False,
    graph_for: Callable[[BlockSegment, str], str] | None = None,
    header: bool | HeaderFields | None = None,
) -> DataBookRdf:
    """Describe a DataBook as RDF. ``source`` is its text, or one already parsed.

    With ``payloads``, each RDF block is also parsed into the graph ``<block>/graph``.
    ``graph_for`` picks another: it is given the block and its IRI.

    With ``header``, the header's fields become triples too: the core ones for ``True``,
    or those of a :class:`databook.header.HeaderFields`. :func:`from_rdf` ignores them.
    """
    text = source if isinstance(source, str) else None
    book = parse(source) if isinstance(source, str) else source
    iri = doc_iri or document_iri(book, text)
    doc = ox.NamedNode(iri)
    triples: list[ox.Triple] = []

    def add(s, p, o) -> None:
        triples.append(ox.Triple(s, p, ox.Literal(o) if isinstance(o, str) else o))

    add(doc, _TYPE, _dbk("DataBook"))
    if book.frontmatter_raw is not None:
        add(doc, _dbk("frontmatter"), ox.Literal(book.frontmatter_raw, datatype=_language_datatype("yaml")))
        # Read off the frontmatter for convenience. from_rdf ignores them.
        fm = book.frontmatter
        for key, predicate in (("title", DCTERMS + "title"), ("id", DCTERMS + "identifier")):
            if isinstance(fm.get(key), str):
                add(doc, ox.NamedNode(predicate), fm[key])
        if isinstance(fm.get("version"), (str, int, float)):
            add(doc, ox.NamedNode(OWL + "versionInfo"), str(fm["version"]))
        if isinstance(fm.get("type"), str):
            add(doc, _dbk("type"), fm["type"])

    result = DataBookRdf(iri, triples)
    names: dict = {}
    nodes = [ox.NamedNode(i) for i in segment_iris(book, iri)]
    if header and (book.frontmatter_raw or "").strip():
        # A block can have the id `process`, which is what a part of the header is called.
        _add_header(book, result, header, {n.value for n in nodes})
    for segment, node in zip(book.segments, nodes):
        add(node, _TYPE, _dbk("Prose" if isinstance(segment, ProseSegment) else "Block"))
        add(node, _dbk("inDocument"), doc)
        if isinstance(segment, ProseSegment):
            add(node, _dbk("text"), ox.Literal(segment.text, datatype=_language_datatype("markdown")))
            continue
        if segment.id:
            add(node, _dbk("blockId"), segment.id)
        add(node, _dbk("info"), segment.info)
        for predicate, kind, items in (
            ("meta", "Meta", segment.meta),
            ("directive", "Directive", segment.directives),
        ):
            for key, value in items.items():
                slot = ox.NamedNode(f"{node.value}/{predicate}/{fragment(key)}")
                add(node, _dbk(predicate), slot)
                add(slot, _TYPE, _dbk(kind))
                add(slot, _dbk("key"), key)
                add(slot, _dbk("value"), value)
        add(node, _dbk("source"), ox.Literal(segment.source, datatype=_language_datatype(segment.lang)))
        if payloads and segment.lang.lower() in RDF_LANGUAGES and not segment.is_sample:
            graph = ox.NamedNode(graph_for(segment, node.value) if graph_for else f"{node.value}/graph")
            try:
                quads, prefixes = parse_rdf(segment.source, RDF_LANGUAGES[segment.lang.lower()], iri)
            except SyntaxError as exc:
                result.warnings.append(f"W_PAYLOAD_NOT_PARSED: {node.value} is kept as text only ({exc})")
                continue
            add(node, _dbk("graph"), graph)
            result._payload_prefixes.update({k: v for k, v in prefixes.items() if k not in result._payload_prefixes})
            result.payloads.setdefault(graph.value, []).extend(in_graph(number_blank_nodes(quads, names), graph))

    cells = [ox.BlankNode(f"c{i}") for i in range(len(nodes))]
    add(doc, _dbk("sequence"), cells[0] if cells else _NIL)
    for i, (cell, node) in enumerate(zip(cells, nodes)):
        add(cell, _FIRST, node)
        add(cell, _REST, cells[i + 1] if i + 1 < len(cells) else _NIL)
    return result


#: An absolute IRI that can be written as it is.
_IRI = re.compile(r'[A-Za-z][A-Za-z0-9+.-]*:(?:[^\x00-\x20<>"{}|\\^`%]|%[0-9A-Fa-f]{2})*')


def _add_header(book: DataBook, result: DataBookRdf, fields: bool | HeaderFields, taken: set[str]) -> None:
    from .header import core_fields, undescribed_warning

    if fields is True or fields is False:
        fields = core_fields()
    facts, undescribed = fields.describe(book.header, result.doc_iri, taken)
    for f in facts:
        value: ox.NamedNode | ox.Literal
        if not f.iri:
            value = ox.Literal(f.value, datatype=ox.NamedNode(f.datatype) if f.datatype else None)
        elif _IRI.fullmatch(f.value):
            value = ox.NamedNode(f.value)
        else:
            result.warnings.append(
                f"W_HEADER_NOT_AN_IRI: the header field {f.key} takes an IRI, and '{f.value}' is not one, "
                "so it is not in the header's triples"
            )
            continue
        result.triples.append(ox.Triple(ox.NamedNode(f.subject), ox.NamedNode(f.predicate), value))
    result.warnings += undescribed_warning(undescribed)


def in_graph(quads: Iterable[ox.Quad], graph: ox.NamedNode) -> list[ox.Quad]:
    """Quads of the default graph moved to ``graph``. Named graphs keep their names."""
    return [
        ox.Quad(q.subject, q.predicate, q.object, graph if isinstance(q.graph_name, ox.DefaultGraph) else q.graph_name)
        for q in quads
    ]


# --- Turtle for people ----------------------------------------------------------------

_LOCAL = re.compile(r"[A-Za-z_][A-Za-z0-9_-]*\Z")


def _turtle(triples: list[ox.Triple]) -> str:
    """The description as Turtle, in document order and with the list as ``( … )``."""
    subjects: dict = {}
    for t in triples:
        subjects.setdefault(t.subject, []).append((t.predicate, t.object))

    def items(cell) -> list:
        out = []
        while cell != _NIL:
            pairs = dict(subjects[cell])
            out.append(pairs[_FIRST])
            cell = pairs[_REST]
        return out

    prefixes = dict(PREFIXES)
    if any(t.predicate.value.startswith(DATABOOK) for t in triples):
        prefixes.update(databook=DATABOOK, xsd=XSD)

    def term(node) -> str:
        if isinstance(node, ox.NamedNode):
            for prefix, namespace in prefixes.items():
                if node.value.startswith(namespace) and _LOCAL.match(node.value[len(namespace) :]):
                    return f"{prefix}:{node.value[len(namespace) :]}"
            return str(node)
        if isinstance(node, ox.BlankNode):
            return "(" + "".join(f"\n        {term(i)}" for i in items(node)) + " )"
        text = _string(node.value)
        return text if node.datatype.value == XSD + "string" else f"{text}^^{term(node.datatype)}"

    out = [f"@prefix {p}: <{ns}> .\n" for p, ns in prefixes.items()]
    for subject, pairs in subjects.items():
        if isinstance(subject, ox.BlankNode):
            continue
        grouped: dict = {}
        for p, o in pairs:
            grouped.setdefault(p, []).append("()" if p == _dbk("sequence") and o == _NIL else term(o))
        lines = [f"{'a' if p == _TYPE else term(p)} {', '.join(objects)}" for p, objects in grouped.items()]
        out.append(f"\n{term(subject)} " + " ;\n    ".join(lines) + " .\n")
    return "".join(out)


def _string(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("\r", "\\r")
    if "\n" in escaped:
        # The last quote first, or the escape of a final """ is escaped again.
        if escaped.endswith('"'):
            escaped = escaped.removesuffix('"') + '\\"'
        escaped = escaped.replace('"""', '\\"\\"\\"')
        return f'"""{escaped}"""'
    return '"' + escaped.replace('"', '\\"') + '"'


# --- From RDF ---------------------------------------------------------------------------


class _Index:
    def __init__(self, triples: Iterable):
        self.objects: dict = {}
        for t in triples:
            values = self.objects.setdefault((t.subject, t.predicate), [])
            if t.object not in values:
                values.append(t.object)

    def all(self, subject, predicate) -> list:
        return self.objects.get((subject, predicate), [])

    def one(self, subject, predicate, name: str):
        values = self.all(subject, predicate)
        if len(values) != 1:
            raise DataBookRdfError(f"{_name(subject)} has {len(values)} {name} values; expected exactly one")
        return values[0]


def _name(node) -> str:
    return node.value if isinstance(node, ox.NamedNode) else str(node)


def from_rdf(triples: Iterable, doc_iri: str | None = None) -> DataBook:
    """Rebuild a DataBook from its description.

    Reads only the triples that hold the truth: the frontmatter literal, the
    sequence, and each segment's text or source, info, id, annotations and
    directives. Refuses a sequence that loops, forks or breaks off.
    """
    index = _Index(triples)
    if doc_iri is None:
        found = sorted(
            s.value for (s, p), o in index.objects.items()
            if p == _TYPE and _dbk("DataBook") in o and isinstance(s, ox.NamedNode)
        )  # fmt: skip
        if len(found) != 1:
            raise DataBookRdfError(
                f"expected exactly one dbk:DataBook in the default graph, found {len(found)}"
                + ("; name one with doc_iri: " + ", ".join(found) if found else "")
            )
        doc_iri = found[0]
    doc = ox.NamedNode(doc_iri)
    if _dbk("DataBook") not in index.all(doc, _TYPE):
        raise DataBookRdfError(f"{doc_iri} is not a dbk:DataBook in this graph")

    segments: list[Segment] = []
    for node in _walk(index, doc):
        types = index.all(node, _TYPE)
        if doc not in index.all(node, _dbk("inDocument")):
            raise DataBookRdfError(f"{_name(node)} is in the sequence of {doc_iri} but not dbk:inDocument it")
        if _dbk("Prose") in types:
            segments.append(ProseSegment(index.one(node, _dbk("text"), "dbk:text").value))
        elif _dbk("Block") in types:
            ids = index.all(node, _dbk("blockId"))
            segments.append(
                BlockSegment(
                    info=index.one(node, _dbk("info"), "dbk:info").value,
                    source=index.one(node, _dbk("source"), "dbk:source").value,
                    id=ids[0].value if ids else None,
                    meta=_pairs(index, node, "meta"),
                    directives=_pairs(index, node, "directive"),
                )
            )
        else:
            raise DataBookRdfError(f"{_name(node)} is neither a dbk:Prose nor a dbk:Block")
    frontmatter = index.all(doc, _dbk("frontmatter"))
    return DataBook(frontmatter[0].value if frontmatter else None, segments)


def _walk(index: _Index, doc: ox.NamedNode) -> list:
    cell = index.one(doc, _dbk("sequence"), "dbk:sequence")
    out, seen = [], set()
    while cell != _NIL:
        if cell in seen:
            raise DataBookRdfError(f"dbk:sequence of {doc.value} loops back on itself")
        seen.add(cell)
        out.append(index.one(cell, _FIRST, "rdf:first"))
        cell = index.one(cell, _REST, "rdf:rest")
    return out


def _pairs(index: _Index, node, name: str) -> dict[str, str]:
    return {
        index.one(slot, _dbk("key"), "dbk:key").value: index.one(slot, _dbk("value"), "dbk:value").value
        for slot in index.all(node, _dbk(name))
    }
