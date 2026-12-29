"""databook list: show the DataBooks in a triplestore."""

from __future__ import annotations

import json

from ..config import index_graph, triplestore
from ..graphs import select
from ..header import namespace
from ..support import CommandError, check_iri, log, plural

FORMATS = ("table", "json", "turtle", "sparql")


def _header_query() -> str:
    """For a store with no index: read the header graph of every DataBook."""
    return f"""PREFIX databook: <{namespace()}>
SELECT ?id ?title ?version ?created ?pushedAt ?triples WHERE {{
  GRAPH ?metaGraph {{
    ?id  databook:title    ?title ;
         databook:created  ?created .
    OPTIONAL {{ ?id databook:version ?version }}
    OPTIONAL {{ ?id databook:process ?proc . ?proc databook:timestamp    ?pushedAt }}
    OPTIONAL {{ ?id databook:graph   ?g    . ?g    databook:tripleCount  ?triples  }}
  }}
  FILTER(STRENDS(STR(?metaGraph), "#meta"))
}}
ORDER BY DESC(?pushedAt)"""


def _index_query(index: str, path: str | None) -> str:
    where = "OPTIONAL { ?id db:path ?path }"
    if path:
        text = json.dumps(path.rstrip("/"), ensure_ascii=False)
        within = json.dumps(path.rstrip("/") + "/", ensure_ascii=False)
        where = f"?id db:path ?path .\n        FILTER(STRSTARTS(?path, {within}) || ?path = {text})"
    return f"""PREFIX db:      <https://w3id.org/databook/ns#>
PREFIX dcterms: <http://purl.org/dc/terms/>
SELECT ?id ?title ?type ?version ?created ?path ?namedGraph ?indexedAt WHERE {{
    GRAPH <{index}> {{
        ?id a db:DataBook ;
            dcterms:title   ?title ;
            dcterms:type    ?type ;
            db:version      ?version ;
            dcterms:created ?created .
        {where}
        OPTIONAL {{ ?id db:namedGraph ?namedGraph }}
        OPTIONAL {{ ?id db:indexedAt  ?indexedAt  }}
    }}
}}
ORDER BY ?path ?title"""


def run(options) -> None:
    if options.format not in FORMATS:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: {', '.join(FORMATS)}")
    target = triplestore(options)
    index = None if options.index_graph == "none" else options.index_graph or index_graph(target.endpoint)
    query = _index_query(check_iri(index, "--index-graph"), options.path) if index else _header_query()
    if options.format == "sparql":
        print(query)
        return
    if options.verbose:
        log(f"[list] index graph: {index}" if index else "[list] no index graph — falling back to #meta scan")
        log(f"[list] POST {target.endpoint}")

    found = select(target, query, "list query")
    if not found:
        if not options.quiet:
            log("No DataBooks found.")
        return
    rows = [
        {
            "id": r.get("id", "(unknown)"),
            "title": r.get("title", "(untitled)"),
            "type": r.get("type", "—"),
            "version": r.get("version", "—"),
            "created": r.get("created", "—"),
            "path": r.get("path"),
            "namedGraph": r.get("namedGraph"),
            "indexedAt": (r.get("indexedAt") or r.get("pushedAt") or "—").replace("T", " "),
        }
        for r in found
    ]
    if options.format == "json":
        print(json.dumps(rows, indent=2, ensure_ascii=False))
    elif options.format == "turtle":
        _turtle(rows)
    else:
        if options.tree:
            _tree(rows, options.verbose)
        else:
            _table(rows, bool(index), options)
        if not options.quiet:
            log(f"\n{plural(len(rows), 'DataBook')} found.")


def _turtle(rows: list[dict]) -> None:
    print("@prefix db:      <https://w3id.org/databook/ns#> .")
    print("@prefix dcterms: <http://purl.org/dc/terms/> .")
    print("@prefix xsd:     <http://www.w3.org/2001/XMLSchema#> .")
    for r in rows:
        text = {k: json.dumps(v, ensure_ascii=False) for k, v in r.items() if v is not None}
        print(f"\n<{r['id']}>\n    a db:DataBook ;\n    dcterms:title {text['title']} ;")
        if r["path"]:
            print(f"    db:path {text['path']} ;")
        print(f"    db:version {text['version']} ;\n    dcterms:created {text['created']}^^xsd:date .")


def _table(rows: list[dict], indexed: bool, options) -> None:
    width = min(max([4, *(len(r["id"]) for r in rows)]), 60)
    columns = [("id", "ID", width), ("title", "Title", 28), ("version", "Ver", 8)]
    columns += [("path", "Path", 40), ("indexedAt", "Indexed", 22)] if indexed else [("indexedAt", "Pushed", 22)]
    print("  ".join(label.ljust(w) for _, label, w in columns))
    print("  ".join("─" * w for _, _, w in columns))
    for row in rows:
        cells = [(row[key] or "", w) for key, _, w in columns]
        print("  ".join((c[: w - 1] + "…" if len(c) > w else c).ljust(w) for c, w in cells))
        if options.verbose and len(row["id"]) > width:
            print(f"  ID (full): {row['id']}")
    if not options.quiet and not options.verbose and any(len(r["id"]) > width for r in rows):
        log("Some IDs truncated — use --verbose or --format json for full IRIs.")


def _tree(rows: list[dict], verbose) -> None:
    def line(row: dict) -> str:
        return f"{row['id'] if verbose else row['title']} (v{row['version']}, {row['created']})"

    root: dict = {"rows": [], "folders": {}}
    for row in rows:
        node = root
        for part in row["path"].split("/") if row["path"] else []:
            node = node["folders"].setdefault(part, {"rows": [], "folders": {}})
        node["rows"].append(row)

    def show(node: dict, indent: str) -> None:
        for row in node["rows"]:
            print(indent + line(row))
        for name, child in node["folders"].items():
            print(f"{indent}{name}/")
            show(child, indent + "  ")

    show(root, "")
