"""databook store: put a whole DataBook into HolonBridge."""

from __future__ import annotations

from ..document import document_iri
from ..holonbridge import call
from ..support import check_iri, load_document, log


def run(file: str, options) -> None:
    text, book = load_document(file)
    # HolonBridge reads only the current form, so an older document is sent as that.
    # It works out an id from the text it is given, so that is settled here first.
    doc_iri = options.doc_iri or (document_iri(book, text) if book.older_forms else None)
    body = {
        "databook": book.render() if book.older_forms else text,
        "graph_iri": check_iri(options.graph, "--graph"),
        "doc_iri": check_iri(doc_iri, "--doc-iri") if doc_iri else None,
    }
    answer = call(options, "store", "POST", "/databook/store", body=body)
    if answer is None:
        return
    verb = "replaced" if answer.get("replaced") else "stored"
    if not options.quiet:
        log(f"{verb}: {answer.get('doc_iri')} in {answer.get('graph')} ({answer.get('segments')} segments)")
