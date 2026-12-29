"""databook query: run a SPARQL query on a DataBook's own data, in memory.

Each block of RDF is loaded into a graph of its own, named after the block, and a
query with no FROM sees all of them together. Nothing is changed and nothing is
fetched: updates and SERVICE are refused, and FROM only picks among the graphs
that are loaded.
"""

from __future__ import annotations

import pyoxigraph as ox

from ..document import BlockSegment, DataBook, document_iri, is_absolute_iri, segment_iris
from ..queries import LABELS, calls_a_service, load_query, query_type, result_format
from ..rdf import RDF_LANGUAGES, in_graph, parse_rdf
from ..support import CommandError, file_iri, load_document, split_reference, today, write_output
from ..wrap import wrap_result

FORMATS = ("json", "csv", "tsv", "markdown", "turtle")
TABLES = {
    "json": ox.QueryResultsFormat.JSON,
    "csv": ox.QueryResultsFormat.CSV,
    "tsv": ox.QueryResultsFormat.TSV,
}


def run(source: str, options) -> None:
    path, named = (source, None) if options.id else split_reference(source)
    query, origin = load_query(path, options.id or named, options.query)
    kind = query_type(query)
    if kind == "UPDATE":
        raise CommandError("E_QUERY_UPDATE: query changes nothing; it runs SELECT, ASK, CONSTRUCT and DESCRIBE")
    if calls_a_service(query):
        raise CommandError("E_QUERY_SERVICE: the query calls another server with SERVICE, which query does not do")
    format = result_format(options.format, kind, FORMATS)
    if (format == "turtle") != (kind in ("CONSTRUCT", "DESCRIBE")) and kind != "UNKNOWN":
        fits = "turtle" if kind in ("CONSTRUCT", "DESCRIBE") else "json, csv, tsv or markdown"
        raise CommandError(f"a {kind} query gives {fits}, not {format}")

    text, book = load_document(path)
    store, prefixes = load(book, document_iri(book, text), options.block_id)
    try:
        results = store.query(query, base_iri=document_iri(book, text))
        if isinstance(results, ox.QueryTriples):
            output = ox.serialize(dict.fromkeys(results), format=ox.RdfFormat.TURTLE, prefixes=prefixes).decode()
        elif format == "markdown":
            from .sparql import as_markdown

            output = as_markdown(results.serialize(format=ox.QueryResultsFormat.JSON).decode())
        else:
            output = results.serialize(format=TABLES[format]).decode()
            output += "" if output.endswith("\n") else "\n"
    except (SyntaxError, ValueError, OSError) as exc:
        raise CommandError(f"E_QUERY_FAILED: {origin}: {exc}", 1) from exc

    if options.wrap:
        output = wrap_result(
            kind="query-result",
            title=f"Query Result — {origin}",
            command="query",
            source_header=book.frontmatter,
            inputs=[{"iri": file_iri(path), "role": "primary", "description": f"SPARQL {kind} from {origin}"}],
            heading=f"SPARQL {kind} Result",
            text=[f"Query: `{origin}` on `{path}`, {today()}."],
            block_id="query-result",
            label=LABELS.get(format, format),
            content=output.replace("\r\n", "\n"),
        )
    write_output(options.output, output, options.encoding)


def load(book: DataBook, doc_iri: str, only: list[str] = ()) -> tuple[ox.Store, dict[str, str]]:
    """A store with each RDF block in the graph its ``databook:graph`` names, or else ``<doc>#<id>``.

    The default graph holds all of them merged. Oxigraph can make that union itself,
    but it then counts a triple once for each graph that has it.

    Samples are left out unless ``only`` names them. A block that does not parse is
    an error, because a query on part of the data could give a wrong answer.
    """
    blocks = {i: s for i, s in zip(segment_iris(book, doc_iri), book.segments) if isinstance(s, BlockSegment)}
    if only:
        ids = {s.id for s in blocks.values()}
        for block_id in only:
            if block_id not in ids:
                raise CommandError(f"no block with id '{block_id}'")
        chosen = {i: s for i, s in blocks.items() if s.id in only}
        other = [s for s in chosen.values() if s.lang.lower() not in RDF_LANGUAGES]
        if other:
            raise CommandError(f"block '{other[0].id}' has label '{other[0].lang}', which is not RDF")
    else:
        chosen = {i: s for i, s in blocks.items() if s.lang.lower() in RDF_LANGUAGES and not s.is_sample}

    store, prefixes = ox.Store(), {}
    for iri, block in chosen.items():
        graph = block.meta.get("graph")
        try:
            quads, declared = parse_rdf(block.source, RDF_LANGUAGES[block.lang.lower()], doc_iri)
        except SyntaxError as exc:
            raise CommandError(f"E_BLOCK_PARSE: block '{block.id or iri}' is not valid {block.lang}: {exc}", 1) from exc
        named = in_graph(quads, ox.NamedNode(graph if is_absolute_iri(graph) else iri))
        store.extend([*named, *(ox.Quad(q.subject, q.predicate, q.object) for q in quads)])
        prefixes = {**declared, **prefixes}
    return store, prefixes
