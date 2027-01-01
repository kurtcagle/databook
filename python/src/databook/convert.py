"""Convert the content of a block from one format to another.

RDF (Turtle, TriG, SHACL, JSON-LD) goes to other RDF syntaxes, or to a table or
YAML map of its triples, which loses information. SPARQL results in JSON go to
CSV, TSV, Markdown and YAML.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

import pyoxigraph as ox

from . import yamlio
from .rdf import RDF, XSD, number_blank_nodes, parse_rdf

BASE = "https://example.org/"

ALIASES = {
    "ttl": "turtle", "turtle": "turtle", "ttl12": "turtle12", "turtle12": "turtle12",
    "nt": "ntriples", "ntriples": "ntriples", "n-triples": "ntriples", "trig": "trig",
    "jsonld": "json-ld", "json-ld": "json-ld",
    "jsonld-compact": "json-ld-compact", "json-ld-compact": "json-ld-compact",
    "yamlld": "yaml-ld", "yaml-ld": "yaml-ld",
    "rdfxml": "xml-rdf", "rdf/xml": "xml-rdf", "xml-rdf": "xml-rdf", "xml/rdf": "xml-rdf", "rdf": "xml-rdf",
    "csv": "csv", "tsv": "tsv", "md": "markdown", "markdown": "markdown", "markdown-table": "markdown",
    "yaml": "yaml", "json": "json",
}  # fmt: skip

RDF_INPUTS = {
    "turtle": ox.RdfFormat.TURTLE,
    "turtle12": ox.RdfFormat.TURTLE,
    "trig": ox.RdfFormat.TRIG,
    "shacl": ox.RdfFormat.TURTLE,
    "json-ld": ox.RdfFormat.JSON_LD,
    "manifest": ox.RdfFormat.TURTLE,
    "processor-registry": ox.RdfFormat.TURTLE,
    "transformer-library": ox.RdfFormat.TURTLE,
}
RDF_TARGETS = [
    "turtle", "turtle12", "ntriples", "trig", "json-ld", "json-ld-compact", "yaml-ld",
    "xml-rdf", "csv", "tsv", "markdown", "yaml",
]  # fmt: skip
RESULT_INPUTS = ("sparql-results", "json")
RESULT_TARGETS = ["csv", "tsv", "markdown", "yaml", "json"]

#: The fence language for each format, where it is not the format's own name.
LABELS = {"ntriples": "turtle", "json-ld-compact": "json-ld", "yaml-ld": "yaml", "xml-rdf": "xml", "tsv": "csv"}
LOSSY = ("csv", "tsv", "markdown", "yaml")


class ConversionError(ValueError):
    pass


@dataclass
class Converted:
    content: str
    label: str
    lossy: bool = False


def resolve_format(name: str) -> str:
    found = ALIASES.get(name.lower())
    if not found:
        raise ConversionError(f"unknown format '{name}'. Valid formats: {', '.join(ALIASES)}")
    return found


def label_for(format: str) -> str:
    return LABELS.get(format, format)


def targets_for(label: str) -> list[str]:
    return RDF_TARGETS if label in RDF_INPUTS else RESULT_TARGETS if label in RESULT_INPUTS else []


def convert(content: str, label: str, target: str) -> Converted:
    """Convert ``content``, a block in language ``label``, to a format from :data:`ALIASES`."""
    if target == label or (target == "turtle" and label == "shacl"):
        return Converted(content, label_for(target))
    if label in RDF_INPUTS and target in RDF_TARGETS:
        return Converted(_convert_rdf(content, label, target), label_for(target), target in LOSSY)
    if label in RESULT_INPUTS and target in RESULT_TARGETS:
        return Converted(_convert_results(content, target), label_for(target))
    raise ConversionError(f"cannot convert '{label}' to '{target}'")


# --- RDF ------------------------------------------------------------------------------


def read_rdf(content: str, label: str, base: str = BASE) -> tuple[list[ox.Quad], dict[str, str]]:
    try:
        quads, prefixes = parse_rdf(content, RDF_INPUTS[label], base)
    except SyntaxError as exc:
        raise ConversionError(f"RDF parse error: {exc}") from exc
    return quads, prefixes


def _convert_rdf(content: str, label: str, target: str) -> str:
    quads, prefixes = read_rdf(content, label)
    if target in ("json-ld-compact", "yaml-ld", "xml-rdf"):
        prefixes.pop("", None)  # these have no empty prefix
    ordered = sort_by_first_use(number_blank_nodes(quads))
    if target in ("json-ld", "json-ld-compact", "yaml-ld"):
        document = expanded_json_ld(ordered)
        if target != "json-ld":
            document = compact_json_ld(document, prefixes)
        if target == "yaml-ld":
            return yamlio.dump(document, width=100)
        return json.dumps(document, indent=2, ensure_ascii=False)
    if target in ("csv", "tsv"):
        separator = "," if target == "csv" else "\t"
        rows = [("subject", "predicate", "object")]
        rows += [tuple(_text(t, table=True) for t in (q.subject, q.predicate, q.object)) for q in ordered]
        return "\n".join(separator.join(_cell(c, separator) for c in row) for row in rows)
    if target == "markdown":
        rows = [[_md(_text(t)) for t in (q.subject, q.predicate, q.object)] for q in ordered]
        rows.sort(key=_grouping(rows))
        return "\n".join(["| Subject | Predicate | Object |", "|---|---|---|", *(f"| {' | '.join(r)} |" for r in rows)])
    if target == "yaml":
        nested: dict = {}
        for q in ordered:
            nested.setdefault(_text(q.subject), {}).setdefault(_text(q.predicate), []).append(_text(q.object))
        flat = {s: {p: o[0] if len(o) == 1 else o for p, o in found.items()} for s, found in nested.items()}
        return yamlio.dump(flat, width=120)

    format = {
        "ntriples": ox.RdfFormat.N_TRIPLES,
        "trig": ox.RdfFormat.TRIG,
        "xml-rdf": ox.RdfFormat.RDF_XML,
    }.get(target, ox.RdfFormat.TURTLE)
    data = ordered
    try:
        if format != ox.RdfFormat.TRIG:
            if any(not isinstance(q.graph_name, ox.DefaultGraph) for q in ordered):
                raise ConversionError(f"the block has named graphs, which {target} cannot hold; use trig or json-ld")
            data = [q.triple for q in data]
        return ox.serialize(data, format=format, prefixes=prefixes).decode()
    except (ValueError, OSError) as exc:
        raise ConversionError(f"cannot write this as {target}: {exc}") from exc


def _grouping(rows: list):
    first = {}
    for row in rows:
        first.setdefault(row[0], len(first))
    return lambda row: first[row[0]]


def sort_by_first_use(quads: list[ox.Quad]) -> list[ox.Quad]:
    """Distinct quads by graph, subject, predicate and object, in the order each term
    was first met. This is the order the Node.js CLI writes them in."""
    seen: dict = {ox.DefaultGraph(): 0}

    def number(term) -> int:
        return seen.setdefault(term, len(seen))

    keys = {q: tuple(map(number, (q.graph_name, q.subject, q.predicate, q.object))) for q in quads}
    return sorted(keys, key=keys.get)


def count(content: str, label: str, base: str = BASE) -> tuple[int, int]:
    """The number of distinct triples, and of IRIs that are the subject of one."""
    quads = set(read_rdf(content, label, base)[0])
    return len(quads), len({q.subject for q in quads if isinstance(q.subject, ox.NamedNode)})


def has_triple_terms(content: str, label: str) -> bool:
    return any(isinstance(q.object, ox.Triple) for q in read_rdf(content, label)[0])


#: Nothing in RDF 1.2 can be written without one of these, so most text needs no parsing.
_RDF_12 = re.compile(r"<<|\{\||~|--(?:ltr|rtl)\b|\bversion\b", re.I)
_VERSION_12 = re.compile(r"""^[ \t]*@?version[ \t]+["']1\.2""", re.I | re.M)


def uses_rdf_12(content: str, label: str = "turtle") -> bool:
    """Whether Turtle or TriG says something that an RDF 1.1 reader can't read: a triple
    term, a text direction or a version. False if it is no RDF at all."""
    if not _RDF_12.search(content):
        return False
    if _VERSION_12.search(content):
        return True
    try:
        quads = ox.parse(content, format=RDF_INPUTS[label], base_iri=BASE, lenient=True)
        return any(isinstance(o, ox.Triple) or getattr(o, "direction", None) for o in (q.object for q in quads))
    except SyntaxError:
        return False


def block_label(label: str, content: str) -> str:
    """The label for a block: ``turtle12`` for Turtle that an RDF 1.1 reader can't read."""
    return "turtle12" if label == "turtle" and uses_rdf_12(content) else label


def rdf_version(label: str, content: str) -> str:
    """What to put in ``graph.rdf_version`` for it."""
    return "1.2" if label in ("turtle", "turtle12", "trig") and uses_rdf_12(content, label) else "1.1"


def _text(term, table: bool = False) -> str:
    if isinstance(term, ox.NamedNode):
        return term.value
    if isinstance(term, ox.Literal):
        note = f"@{term.language}" if term.language else ""
        if not note and term.datatype.value != XSD + "string":
            datatype = term.datatype.value.replace(XSD, "xsd:")
            note = f" ({datatype})" if table else f"^^{datatype}"
        return f"{term.value}{note}" if table or not note else f'"{term.value}"{note}'
    return str(term)


def _cell(value: str, separator: str) -> str:
    return '"' + value.replace('"', '""') + '"' if re.search(rf'[{separator}"\n]', value) else value


def _md(value: str) -> str:
    return value.replace("|", "\\|").replace("\n", " ")


# --- JSON-LD -----------------------------------------------------------------------------


def expanded_json_ld(quads: list[ox.Quad]) -> list[dict]:
    """The JSON-LD 1.1 "serialise RDF as JSON-LD" algorithm, with no native types."""
    graphs: dict[str, dict] = {"": {}}
    for q in quads:
        if isinstance(q.object, ox.Triple):
            raise ConversionError("the block has triple terms (RDF 1.2), which JSON-LD cannot hold")
        name = "" if isinstance(q.graph_name, ox.DefaultGraph) else _id(q.graph_name)
        nodes = graphs.setdefault(name, {})
        if name:
            graphs[""].setdefault(name, {"@id": name})
        node = nodes.setdefault(_id(q.subject), {"@id": _id(q.subject)})
        if isinstance(q.object, ox.Literal):
            value: dict = {"@value": q.object.value}
            if q.object.language:
                value["@language"] = q.object.language
            elif q.object.datatype.value != XSD + "string":
                value["@type"] = q.object.datatype.value
        else:
            nodes.setdefault(_id(q.object), {"@id": _id(q.object)})
            if q.predicate.value == RDF + "type":
                node.setdefault("@type", []).append(_id(q.object))
                continue
            value = {"@id": _id(q.object)}
        node.setdefault(q.predicate.value, []).append(value)
    for nodes in graphs.values():
        _fold_lists(nodes)

    out = []
    for name in sorted(graphs[""]):
        node = graphs[""][name]
        if name in graphs and name:
            node["@graph"] = [n for _, n in sorted(graphs[name].items()) if len(n) > 1]
        if len(node) > 1:
            out.append(node)
    return out


def _id(term) -> str:
    return term.value if isinstance(term, ox.NamedNode) else f"_:{term.value}"


def _fold_lists(nodes: dict) -> None:
    """Replace each well-formed chain of list cells with an ``@list``."""
    uses: dict[str, list] = {}
    for node in nodes.values():
        for key, values in node.items():
            for value in values if isinstance(values, list) else []:
                target = value if isinstance(value, str) else value.get("@id")
                if target is not None:
                    uses.setdefault(target, []).append((node, key, value))
    for node, key, holder in uses.get(RDF + "nil", []):
        items, cells = [], []
        while (
            key == RDF + "rest"
            and node["@id"].startswith("_:")
            and len(uses.get(node["@id"], [])) == 1
            and set(node) - {"@type"} == {"@id", RDF + "first", RDF + "rest"}
            and node.get("@type", [RDF + "List"]) == [RDF + "List"]
            and len(node[RDF + "first"]) == len(node[RDF + "rest"]) == 1
        ):
            items.append(node[RDF + "first"][0])
            cells.append(node["@id"])
            node, key, holder = uses[node["@id"]][0]
        if key == "@type":
            continue
        holder.pop("@id")
        holder["@list"] = items[::-1]
        for cell in cells:
            del nodes[cell]


def compact_json_ld(document: list[dict], prefixes: dict[str, str]) -> dict:
    """Shorten an expanded document with the prefixes the source declares."""
    usable = {p: ns for p, ns in prefixes.items() if ns[-1:] in tuple(":/?#[]@")}

    def iri(value: str, term: bool) -> str:
        if term:
            exact = [p for p, ns in prefixes.items() if ns == value]
            if exact:
                return min(exact, key=lambda p: (len(p), p))
        short = [f"{p}:{value[len(ns) :]}" for p, ns in usable.items() if value.startswith(ns) and value != ns]
        return min(short, key=lambda s: (len(s), s)) if short else value

    def one(values: list):
        return values[0] if len(values) == 1 else values

    def compact(value):
        if "@value" in value:
            if len(value) == 1:
                return value["@value"]
            return {k: iri(v, True) if k == "@type" else v for k, v in sorted(value.items())}
        if "@list" in value:
            return {"@list": [compact(v) for v in value["@list"]]}
        out = {}
        for key in sorted(value):
            if key == "@id":
                out["@id"] = iri(value["@id"], False)
            elif key == "@type":
                out["@type"] = one([iri(t, True) for t in value["@type"]])
            elif key == "@graph":
                out["@graph"] = [compact(v) for v in value["@graph"]]
            else:
                out[iri(key, True)] = one([compact(v) for v in value[key]])
        return out

    nodes = [compact(node) for node in document]
    context = {"@context": prefixes} if prefixes else {}
    return {**context, **(nodes[0] if len(nodes) == 1 else {"@graph": nodes})}


# --- SPARQL results ---------------------------------------------------------------------------


def _convert_results(content: str, target: str) -> str:
    try:
        results = json.loads(content)
    except ValueError as exc:
        raise ConversionError(f"cannot parse input as SPARQL results JSON: {exc}") from exc
    if not isinstance(results, dict):
        results = {}
    if target == "json":
        return json.dumps(results, indent=2, ensure_ascii=False)
    if isinstance(results.get("boolean"), bool):
        answer = "true" if results["boolean"] else "false"
        return {
            "csv": f"result\n{answer}",
            "tsv": f"result\n{answer}",
            "markdown": f"| result |\n|---|\n| {answer} |",
            "yaml": f"result: {answer}\n",
        }[target]
    names = (results.get("head") or {}).get("vars") or []
    rows = (results.get("results") or {}).get("bindings") or []
    if not names:
        raise ConversionError("SPARQL results JSON has no head.vars, so the columns are not known")
    if target == "yaml":
        return yamlio.dump([{n: row[n]["value"] if n in row else None for n in names} for row in rows], width=100)

    def cell(row: dict, name: str, iri: str, escape) -> str:
        if name not in row:
            return ""
        value = row[name]["value"]
        return iri.format(value) if row[name]["type"] == "uri" else escape(value)

    if target == "markdown":
        lines = [f"| {' | '.join(names)} |", f"| {' | '.join('---' for _ in names)} |"]
        return "\n".join(lines + [f"| {' | '.join(cell(row, n, '`{}`', _md) for n in names)} |" for row in rows])
    separator = "," if target == "csv" else "\t"
    lines = [separator.join(_cell(n, separator) for n in names)]
    lines += [separator.join(_cell(cell(row, n, "<{}>", str), separator) for n in names) for row in rows]
    return "\n".join(lines)
