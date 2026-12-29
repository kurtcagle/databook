"""databook view: open a DataBook in the web browser as a formatted page."""

from __future__ import annotations

import json
import os
import re
import tempfile
import webbrowser

from .. import data
from ..support import CommandError, load_document, log, write_output

SLOT = re.compile(r'(<script type="application/json" id="databook-data">).*?(</script>)', re.DOTALL)


def run(file: str, options) -> None:
    text, _ = load_document(file)
    page = render_page(os.path.basename(file), text, bool(options.header))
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


def render_page(name: str, text: str, header: bool = False) -> str:
    """The page as one HTML file that holds the whole DataBook."""
    # "<" is written as \\u003c so that nothing in the document can end the script element.
    content = json.dumps({"name": name, "text": text, "header": header}, ensure_ascii=False).replace("<", "\\u003c")
    template = data.path("view.html").read_text("utf-8")
    page, count = SLOT.subn(lambda m: m[1] + content + m[2], template, count=1)
    if not count:
        raise CommandError("the page template has no place for the document", 1)
    return page
