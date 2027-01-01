"""Where ``push`` puts a DataBook in a triplestore.

push, clear, delete and pull all go by what is here, so that a command looks for
a graph where push wrote it. The Node.js CLI has the same in ``js/lib/pushed.js``.
"""

from __future__ import annotations

import json
from dataclasses import dataclass

from . import web
from .blocks import PUSHABLE_LABELS, Block, BlockDocument, is_profile_copy
from .config import default_named_graph
from .document import is_absolute_iri
from .header import namespace
from .support import CommandError, check_iri, plural, warn


def pushable_blocks(book: BlockDocument) -> list[Block]:
    """The blocks that push sends when none is named: no samples from inside a longer
    fence, and no copy of a profile's shapes, which is about the header."""
    return [b for b in book.blocks if b.label in PUSHABLE_LABELS and not b.quoted and not is_profile_copy(b)]


def annotated_graph(block: Block) -> str | None:
    """The graph that a block's own ``databook:graph`` names, if it is a full IRI."""
    graph = block.all_meta.get("graph")
    return graph if is_absolute_iri(graph) else None


def named_graph(header: dict) -> str | None:
    graph = header.get("graph")
    return (graph.get("named_graph") if isinstance(graph, dict) else None) or None


def graph_for_block(block: Block, header: dict, *, graph: str | None = None, count: int = 1) -> str | None:
    """The graph for one block, or None for the default graph.

    ``count`` is how many blocks are pushed together: ``graph.named_graph`` is for
    a block pushed alone.
    """
    if graph or annotated_graph(block):
        return graph or annotated_graph(block)
    if named_graph(header) and count == 1:
        return named_graph(header)
    return default_named_graph() or (f"{header['id']}#{block.id}" if header.get("id") and block.id else None)


@dataclass
class Graphs:
    """The graphs that hold a DataBook's data once its file is pushed."""

    #: Its own graphs, which clear and delete may drop.
    own: list[str]
    #: Where a block pushed by itself, or by a version before 2, may be.
    earlier: list[str]
    #: Graphs it may share with other data: the default graph (None) and the one in
    #: the configuration file. These are never dropped unasked.
    shared: list[str | None]


def graphs_of_file(book: BlockDocument, only: Block | None = None) -> Graphs:
    every, header, common = pushable_blocks(book), book.frontmatter, default_named_graph()
    own, earlier, shared = [], [], []
    for block in [only] if only else every:
        if block.label == "sparql-update":
            continue
        graph = graph_for_block(block, header, count=len(every))
        explicit = annotated_graph(block) or (named_graph(header) and len(every) == 1)
        (shared if graph is None or (graph == common and not explicit) else own).append(graph)
        if header.get("id") and block.id:
            earlier.append(f"{header['id']}#{block.id}")
    own = list(dict.fromkeys(own))
    return Graphs(own, [g for g in dict.fromkeys(earlier) if g not in own], list(dict.fromkeys(shared)))


def warn_shared(shared: list[str | None]) -> None:
    """Say which data stays, and how to remove it."""
    for graph in shared:
        warn(
            "W_SHARED_GRAPH: a block with no id was pushed to the default graph, which can hold other data. "
            "It is left there. To empty that graph, run the update CLEAR DEFAULT with `databook sparql-update`."
            if graph is None
            else f"W_SHARED_GRAPH: the configured graph {graph} can hold other data. It is left there. "
            f"To delete it, use `databook clear --graph {graph}`."
        )


def graph_for_index(written: list[str | None], header: dict) -> str | None:
    """The graph to name in a DataBook's index record: one that this push wrote, and
    that nothing else says. The index lists a graph only if it is there."""
    if named_graph(header) in written:
        return named_graph(header)
    if len(set(written)) != 1:
        return None
    only = written[0]
    known = only is None or only == default_named_graph() or only.startswith(f"{header.get('id')}#")
    return None if known else only


def block_graph_triples(blocks: list[Block], databook_id: str) -> str:
    """Turtle for the #meta graph: the graph of each block that names its own."""
    return "".join(
        f"{f'<{databook_id}#{b.id}>' if b.id else '[]'} <{namespace()}blockGraph> <{annotated_graph(b)}> .\n"
        for b in blocks
        if b.label != "sparql-update" and annotated_graph(b)
    )


def select(target, query: str, context: str) -> list[dict[str, str]]:
    """Run a SELECT and return each row as plain values."""
    answer = web.check(web.sparql_query(target, query, "application/sparql-results+json"), context)
    try:
        rows = json.loads(answer.body)["results"]["bindings"]
        return [{name: cell["value"] for name, cell in row.items()} for row in rows]
    except (ValueError, KeyError, TypeError) as exc:
        raise CommandError(f"{context}: the server did not answer with SPARQL results in JSON", 1) from exc


def graphs_in_store(target, databook_id: str) -> dict[str, str | None]:
    """The data graphs of a DataBook that the triplestore has, each with its block's id:
    those named ``<id>#...``, and those that its #meta graph gives for a block."""
    check_iri(databook_id, "the document's id")
    prefix = f"{databook_id}#"
    query = f"""SELECT DISTINCT ?g ?b WHERE {{
  {{
    GRAPH ?g {{ ?s ?p ?o }}
    FILTER(STRSTARTS(STR(?g), "{prefix}"))
    FILTER(STR(?g) != "{prefix}meta")
  }} UNION {{
    GRAPH <{prefix}meta> {{ ?b <{namespace()}blockGraph> ?g }}
  }}
}}
ORDER BY STR(?g)"""
    found: dict[str, str | None] = {}
    for row in select(target, query, f"graph enumeration for <{databook_id}>"):
        graph, block = row.get("g"), row.get("b")
        if graph and (graph not in found or block):
            iri = next((i for i in (block, graph) if i and i.startswith(prefix)), None)
            found[graph] = iri[len(prefix) :] if iri else None
    return found


def pushed_line(address: str, graphs: list[str | None], updates: int, header: str | None) -> str:
    """What a push did, in one line: the graph of each block that was sent, how many
    SPARQL Update blocks ran, and the graph with the header, if that was sent."""
    distinct = list(dict.fromkeys(graphs))
    done = []
    if graphs:
        where = plural(len(distinct), "graph") if len(distinct) > 1 else distinct[0] or "the default graph"
        done.append(f"{plural(len(graphs), 'block')} in {where}")
    if updates:
        done.append(f"{plural(updates, 'update')} run")
    if header:
        done.append(f"the header in {header}")
    return f"pushed to {address}: {', '.join(done)}" if done else "nothing was pushed: there is no RDF block to send"
