"""Read a DataBook into its ordered parts, and write it in canonical form.

A DataBook is a frontmatter header followed by a sequence of segments, each
either prose (Markdown) or a fenced block in any language. This module keeps
the whole document, in order. It comes from HolonBridge's
``holonbridge/databook_rdf.py`` and gives the same answers, which the tests in
``conformance/documents`` check.

**Canonical, not byte-exact.** ``parse(x).render()`` is a normal form, and
rendering it again changes nothing:

- line endings are LF and a leading byte order mark is dropped;
- there is one blank line between segments, and none at either end of a prose
  segment;
- a block's header comments are ``databook:id`` first, then the other
  ``databook:`` keys in key order, then other ``prefix:key`` comments in key
  order, then one directive line (``mode`` first, then key order);
- fences are backticks, long enough to hold the source. Tilde fences are kept
  only when the info string itself has a backtick in it;
- comments above a fence that are neither ``prefix:key: value`` nor
  ``key=value`` stay in the prose before the block.

Every block's source, id, info string, annotations and directives, and every
prose paragraph, come back unchanged.

Documents in an older form (frontmatter in a ``<script>`` element, block ids
inside the fence) are read in full. ``older_forms`` on the result says which
form was met.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from urllib.parse import quote

import yaml

from . import blocks as _blocks


class DataBookError(ValueError):
    """A document or graph that cannot be read. ``code`` names the reason."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


class DataBookParseError(DataBookError):
    """The text is not a DataBook. The code is ``unterminated-fence``,
    ``duplicate-id`` or ``bad-frontmatter``."""


@dataclass
class ProseSegment:
    text: str

    def render(self) -> str:
        return self.text


@dataclass
class BlockSegment:
    info: str
    source: str
    id: str | None = None
    #: ``databook:`` keys are bare (``label``); any other prefix keeps ``prefix:key``.
    meta: dict[str, str] = field(default_factory=dict)
    directives: dict[str, str] = field(default_factory=dict)

    @property
    def lang(self) -> str:
        """The first word of the info string: the language the block is in."""
        return self.info.split(None, 1)[0] if self.info.strip() else ""

    @property
    def is_sample(self) -> bool:
        """Whether the block is there to be read, and is not live data."""
        return self.directives.get("mode") in _blocks.DISPLAY_ONLY_MODES or self.meta.get("display-only") == "true"

    def header_lines(self) -> list[str]:
        lines = [f"<!-- databook:id: {self.id} -->"] if self.id else []
        for key in sorted(self.meta, key=lambda k: (":" in k, k)):
            lines.append(f"<!-- {key if ':' in key else f'databook:{key}'}: {self.meta[key]} -->")
        if self.directives:
            keys = sorted(self.directives, key=lambda k: (k != "mode", k))
            lines.append("<!-- " + " ".join(f"{k}={self.directives[k]}" for k in keys) + " -->")
        return lines

    def render(self) -> str:
        char = "~" if "`" in self.info else "`"
        longest = max(map(len, re.findall(re.escape(char) + "+", self.source)), default=0)
        fence = char * max(3, longest + 1)
        body = [self.source] if self.source else []
        return "\n".join([*self.header_lines(), f"{fence}{self.info}", *body, fence])


Segment = ProseSegment | BlockSegment


@dataclass
class DataBook:
    #: The YAML between the ``---`` lines, verbatim. ``None`` when there is none.
    frontmatter_raw: str | None = None
    segments: list[Segment] = field(default_factory=list)
    #: Which older forms the text was in, as keys of ``databook.blocks.OLDER_FORMS``.
    older_forms: list[str] = field(default_factory=list, compare=False)

    @property
    def frontmatter(self) -> dict:
        if not self.frontmatter_raw or not self.frontmatter_raw.strip():
            return {}
        try:
            loaded = yaml.safe_load(self.frontmatter_raw)
        except yaml.YAMLError as exc:
            raise DataBookParseError("bad-frontmatter", f"frontmatter is not valid YAML: {exc}") from exc
        return loaded if isinstance(loaded, dict) else {}

    @property
    def header(self) -> dict:
        """The frontmatter as YAML 1.2, in which a date is the text that was written."""
        loaded = _blocks.load_json_schema(self.frontmatter_raw or "")
        return loaded if isinstance(loaded, dict) else {}

    @property
    def blocks(self) -> list[BlockSegment]:
        return [s for s in self.segments if isinstance(s, BlockSegment)]

    @property
    def live_shapes(self) -> list[str]:
        """The text of each ``shacl`` block that is not a sample: these can name header fields."""
        return [b.source for b in self.blocks if b.lang.lower() == "shacl" and not b.is_sample]

    def render(self) -> str:
        parts: list[str] = []
        if self.frontmatter_raw is not None:
            raw = self.frontmatter_raw
            parts.append(f"---\n{raw}\n---" if raw != "" else "---\n---")
        parts.extend(segment.render() for segment in self.segments)
        return "\n\n".join(parts) + "\n"


# --- Parsing ---------------------------------------------------------------------

_FRONTMATTER = re.compile(r"\A---[ \t]*\n(?:(.*?)\n)?---[ \t]*(?:\n|\Z)", re.DOTALL)
_FENCE_OPEN = re.compile(r"^(?P<fence>`{3,}|~{3,})(?P<info>.*)$")
_META = re.compile(r"^<!--\s*(?P<prefix>[\w-]+):(?P<key>[\w.-]+):\s*(?P<value>.+?)\s*-->\s*$")
_DIRECTIVE = re.compile(r"^<!--\s*(?P<pairs>(?:[\w-]+=\S+\s*)+)-->\s*$")


def _header_line(line: str) -> tuple[dict[str, str], dict[str, str]] | None:
    """What a comment above a fence says, as (annotations, directives)."""
    meta = _META.match(line.strip())
    if meta:
        prefix, key = meta["prefix"], meta["key"]
        return {key if prefix == "databook" else f"{prefix}:{key}": meta["value"]}, {}
    directive = _DIRECTIVE.match(line.strip())
    if directive:
        return {}, dict(t.split("=", 1) for t in directive["pairs"].split() if "=" in t)
    return None


def _flush_prose(lines: list[str], out: list[Segment]) -> None:
    start, end = 0, len(lines)
    while start < end and not lines[start].strip():
        start += 1
    while end > start and not lines[end - 1].strip():
        end -= 1
    if start < end:
        out.append(ProseSegment("\n".join(lines[start:end])))
    lines.clear()


def _current_form(text: str) -> tuple[str, list[str]]:
    """The text with any older form rewritten, and the forms that were met."""
    book = _blocks.read_blocks(text)
    if book and re.match(r"\s*\n---", text):  # blank lines before the header
        text = text.lstrip()
    if book is None or not book.older_forms:
        return text, []
    lines = _blocks.modernise(text.split("\n"))
    return ("\n".join(lines), book.older_forms) if lines else (text, [])


def parse(text: str) -> DataBook:
    """Read a DataBook into frontmatter plus an ordered list of segments.

    Only a fence that starts in column 0 opens a block; an indented one is
    prose. A fence that is never closed is an error, because swallowing the rest
    of the document into one block would hide the mistake.
    """
    text = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    text, older = _current_form(text)

    frontmatter: str | None = None
    match = _FRONTMATTER.match(text)
    if match:
        frontmatter = match.group(1) or ""
        text = text[match.end() :]

    lines = text.split("\n")
    segments: list[Segment] = []
    prose: list[str] = []
    seen_ids: set[str] = set()
    i = 0
    while i < len(lines):
        opening = _FENCE_OPEN.match(lines[i])
        if not opening or (opening["fence"][0] == "`" and "`" in opening["info"]):
            prose.append(lines[i])
            i += 1
            continue

        # The header zone: comment lines directly above the fence that mean
        # something. Walk up until one does not; what is left stays prose.
        header = []
        while prose and (entry := _header_line(prose[-1])) is not None:
            header.append(entry)
            prose.pop()
        meta: dict[str, str] = {}
        directives: dict[str, str] = {}
        for annotations, pairs in reversed(header):
            meta.update(annotations)
            directives.update(pairs)
        block_id = meta.pop("id", None)
        _flush_prose(prose, segments)

        fence = opening["fence"]
        closing = re.compile(rf"^{re.escape(fence[0])}{{{len(fence)},}}[ \t]*$")
        start = i + 1
        end = next((n for n in range(start, len(lines)) if closing.match(lines[n])), None)
        if end is None:
            raise DataBookParseError("unterminated-fence", f"unterminated code fence: {lines[i]!r} is never closed")
        if block_id is not None:
            if block_id in seen_ids:
                raise DataBookParseError("duplicate-id", f"duplicate databook:id {block_id!r}")
            seen_ids.add(block_id)
        segments.append(
            BlockSegment(
                info=opening["info"].strip(),
                source="\n".join(lines[start:end]),
                id=block_id,
                meta=meta,
                directives=directives,
            )
        )
        i = end + 1

    _flush_prose(prose, segments)
    book = DataBook(frontmatter, segments, older)
    book.frontmatter  # surface bad YAML now, not at first use
    return book


# --- Identity ---------------------------------------------------------------------


def _short_hash(*parts: str) -> str:
    return hashlib.sha1("\x00".join(parts).encode("utf-8")).hexdigest()[:10]


def fragment(value: str) -> str:
    return quote(value, safe="-._~:")


_ABSOLUTE_IRI = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:\S+$")


def is_absolute_iri(value: object) -> bool:
    return isinstance(value, str) and bool(_ABSOLUTE_IRI.match(value))


def document_iri(book: DataBook, text: str | None = None) -> str:
    """The frontmatter ``id`` when it is an absolute IRI, else a hash of the text."""
    value = book.frontmatter.get("id")
    if is_absolute_iri(value):
        return value.split("#", 1)[0]
    return f"urn:databook:{_short_hash(text if text is not None else book.render())}"


def segment_iris(book: DataBook, doc_iri: str) -> list[str]:
    """The IRI of every segment, in order.

    A block with an id is ``<doc>#<id>`` and keeps that across edits. Anything
    else is named by its content, with ``-2``, ``-3`` for exact repeats. Never by
    position, so inserting a paragraph does not rename the rest.
    """
    base = doc_iri.split("#", 1)[0]
    seen: dict[str, int] = {}
    iris: list[str] = []
    for segment in book.segments:
        if isinstance(segment, ProseSegment):
            name = f"p-{_short_hash(segment.text)}"
        elif segment.id:
            name = fragment(segment.id)
        else:
            name = f"b-{_short_hash(segment.info, segment.source)}"
        count = seen[name] = seen.get(name, 0) + 1
        iris.append(f"{base}#{name}" if count == 1 else f"{base}#{name}-{count}")
    return iris
