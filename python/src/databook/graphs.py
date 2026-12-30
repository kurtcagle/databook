"""The graphs that a pushed DataBook has in a triplestore."""

from __future__ import annotations

import json

from . import web
from .support import CommandError


def select(target, query: str, context: str) -> list[dict[str, str]]:
    """Run a SELECT and return each row as plain values."""
    answer = web.check(web.sparql_query(target, query, "application/sparql-results+json"), context)
    try:
        rows = json.loads(answer.body)["results"]["bindings"]
        return [{name: cell["value"] for name, cell in row.items()} for row in rows]
    except (ValueError, KeyError, TypeError) as exc:
        raise CommandError(f"{context}: the server did not answer with SPARQL results in JSON", 1) from exc


def block_graphs(target, databook_id: str) -> list[str]:
    """The graphs named ``<id>#...``, without the one that holds the header."""
    query = f"""SELECT DISTINCT ?g WHERE {{
  GRAPH ?g {{ ?s ?p ?o }}
  FILTER(STRSTARTS(STR(?g), "{databook_id}#"))
  FILTER(STR(?g) != "{databook_id}#meta")
}}
ORDER BY STR(?g)"""
    return [row["g"] for row in select(target, query, f"graph enumeration for <{databook_id}>") if "g" in row]
