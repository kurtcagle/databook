"""databook view: open a DataBook in the web browser as a formatted page."""

from __future__ import annotations

import base64
import json
import os
import tempfile
import webbrowser

from .. import data
from ..document import DataBook, document_iri
from ..support import CommandError, load_document, log, write_output

# What the page needs for blocks in these languages, which it gets only if it has one.
ENGINES = {"sparql": "query", "mermaid": "mermaid", "dot": "graphviz", "graphviz": "graphviz"}
SLOT = 'id="databook-data">{}<'


def run(file: str, options) -> None:
    text, book = load_document(file)
    page = render_page(os.path.basename(file), text, book, bool(options.header))
    if options.output:
        write_output(options.output, page)
        return
    handle, path = tempfile.mkstemp(prefix="databook-", suffix=".html")
    os.close(handle)
    write_output(path, page)
    if options.open:
        if not webbrowser.open(f"file://{path}"):
            raise CommandError(f"no web browser could be opened. The page is at {path}", 1)
        if not options.quiet:
            log(f"info: opened {path}")
    else:
        print(path)


def render_page(name: str, text: str, book: DataBook, header: bool = False) -> str:
    """The page as one HTML file that holds the whole DataBook, apart from its hidden blocks."""
    shown = [s for s in book.segments if getattr(s, "directives", {}).get("mode") != "hidden"]
    hidden = len(book.segments) - len(shown)
    needs = {
        ENGINES[s.lang.lower()]
        for s in shown
        if getattr(s, "lang", "").lower() in ENGINES and not (s.is_sample and s.lang.lower() == "sparql")
    }
    content = {
        "name": name,
        "header": header,
        "hidden": hidden,
        "text": DataBook(book.frontmatter_raw, shown).render() if hidden else text,
        "docIri": document_iri(book, text),
        "engines": {
            n: base64.b64encode(data.path(f"web/{n}.js.gz").read_bytes()).decode() for n in sorted(needs)
        },
    }  # fmt: skip
    # "<" is written as \\u003c so that nothing in the document can end the script element.
    payload = json.dumps(content, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    page = data.path("web/page.html").read_text("utf-8")
    if SLOT not in page:
        raise CommandError("the page template has no place for the document", 1)
    return page.replace(SLOT, SLOT.replace("{}", payload), 1)
