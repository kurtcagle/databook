"""Read, write and convert DataBooks.

A DataBook is a Markdown document with a YAML header and fenced blocks of data::

    from databook import parse, to_rdf

    book = parse(open("notes.databook.md", encoding="utf-8", newline="").read())
    book.frontmatter["title"]
    [block.id for block in book.blocks]
    book.render()                       # canonical form
    to_rdf(book).serialize("turtle")    # needs pyoxigraph
"""

from .document import (
    BlockSegment,
    DataBook,
    DataBookError,
    DataBookParseError,
    ProseSegment,
    document_iri,
    parse,
    segment_iris,
)

__version__ = "2.0.0.dev0"

__all__ = [
    "BlockSegment", "DataBook", "DataBookError", "DataBookParseError", "ProseSegment",
    "document_iri", "from_rdf", "parse", "segment_iris", "to_rdf",
]  # fmt: skip


def __getattr__(name: str):
    # The RDF half needs pyoxigraph. Reading and rendering need only PyYAML.
    if name in ("to_rdf", "from_rdf"):
        from . import rdf

        return getattr(rdf, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
