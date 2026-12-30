"""databook land: put a DataBook's data into a graph through HolonBridge, which checks it."""

from __future__ import annotations

import json

from ..holonbridge import call
from ..support import check_iri, load_document


def run(file: str, options) -> None:
    text, book = load_document(file)
    body = {
        "databook": book.render() if book.older_forms else text,
        "graph_iri": check_iri(options.graph, "--graph") if options.graph else None,
        "mode": "replace" if options.replace else "merge",
        "shapes_graph": check_iri(options.shapes_graph, "--shapes-graph") if options.shapes_graph else None,
        "pipeline": options.pipeline,
    }
    receipt = call(options, "land", "POST", "/ingest", body=body)
    if receipt is not None:
        print(json.dumps(receipt, indent=2, ensure_ascii=False))
