"""The DataBook that a command puts its result in."""

from __future__ import annotations

import secrets

from . import yamlio
from .blocks import render_frontmatter
from .convert import block_label
from .support import now_seconds, render_block, today

AGENT = {"name": "databook-cli", "iri": "https://w3id.org/databook/cli", "role": "transformer"}


def wrap_result(
    *,
    kind: str,
    title: str,
    command: str,
    source_header: dict | None,
    inputs: list[dict],
    heading: str,
    text: list[str],
    block_id: str,
    label: str,
    content: str,
    service: str | None = None,
    extra: dict | None = None,
    meta: dict | None = None,
    directives: dict | None = None,
) -> str:
    """A DataBook with one block, and a header that says where it came from.

    The author is the source document's first author, when it has one. ``extra``
    goes into the header as it is, with ``{id}`` replaced by the document's id.
    """
    iri = f"urn:databook:{kind}:{secrets.token_hex(4)}"
    authors = (source_header or {}).get("author")
    first = authors[0] if isinstance(authors, list) and authors else authors
    if isinstance(first, dict) and first.get("name"):
        author = {k: first[k] for k in ("name", "iri") if first.get(k)}
    else:
        author = {"name": first} if isinstance(first, str) else {}
    header = {
        "id": iri,
        "title": title,
        "type": "databook",
        "version": "1.0.0",
        "created": today(),
        **({"author": [{**author, "role": "orchestrator"}]} if author else {}),
        **_fill(extra or {}, iri),
        "process": {
            "transformer": f"databook {command}",
            "transformer_type": "service",
            **({"transformer_iri": service} if service else {}),
            "inputs": inputs,
            "timestamp": now_seconds(),
            "agent": AGENT,
        },
    }
    block = render_block(
        id=block_id, label=block_label(label, content), content=content.rstrip(), meta=meta, directives=directives
    )
    body = [f"## {heading}", "", *text, "", block, ""]
    return "\n".join([render_frontmatter(yamlio.dump(header, width=1000, quote='"')), "", *body])


def _fill(value, iri: str):
    if isinstance(value, dict):
        return {k: _fill(v, iri) for k, v in value.items()}
    return value.replace("{id}", iri) if isinstance(value, str) else value


def header_text(header: dict, key: str) -> str | None:
    """A value from a header if it is text there."""
    value = header.get(key)
    return value if isinstance(value, str) and value else None


def namespace_of(header: dict, fallback: str) -> str:
    graph = header.get("graph")
    declared = graph.get("namespace") if isinstance(graph, dict) else None
    return declared or header_text(header, "domain") or fallback
