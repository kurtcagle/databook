"""databook query: run a SPARQL query on a DataBook's own data, in memory.

Each block of RDF is loaded into a graph of its own, named after the block, and a
query with no FROM sees all of them together. Nothing is changed and nothing is
fetched: updates and SERVICE are refused, and FROM only picks among the graphs
that are loaded.
"""

from __future__ import annotations

from ..document import document_iri
from ..queries import LABELS, answer, check_local, load_query
from ..support import file_iri, load_document, split_reference, today, write_output
from ..wrap import wrap_result


def run(source: str, options) -> None:
    path, named = (source, None) if options.id else split_reference(source)
    query, origin = load_query(path, options.id or named, options.query)
    kind, format = check_local(query, options.format)
    text, book = load_document(path)
    output = answer(book, document_iri(book, text), query, format, origin=origin, only=options.block_id)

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
