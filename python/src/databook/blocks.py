"""Read and edit the fenced blocks of a DataBook, line by line.

``databook.document`` reads a whole document into an ordered model. This module
serves the commands that work on one block and leave every other line as it is.
It accepts all that release 1.5.0 of the Node.js CLI accepted:

Frontmatter
    Plain ``---`` YAML at the start, or the same YAML inside an older
    ``<script language="application/yaml">`` element.
Annotations
    ``<!-- databook:id: x -->`` lines above the opening fence, with one blank
    line allowed between, or the older form, the same lines inside the fence.
    Where both set a key, the line above the fence wins.
Directives
    ``<!-- mode=executed cache=true -->`` lines above the fence.

A block in a tilde fence, a longer fence, or a fence with more than a language
is returned only if it has an id, because 1.5.0 passed over all of those. A
sample inside a longer, unnamed fence is returned with ``quoted`` set, because
1.5.0 took it for a block of the document.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from .yamlio import YamlError, load_json_schema

_W = "[A-Za-z0-9_]"
_SCRIPT_OPEN = re.compile(r"""^<script\s+language=["']application/yaml["']\s*>\s*$""")
_SCRIPT_CLOSE = re.compile(r"^</script>\s*$")
_YAML_DELIM = re.compile(r"^---\s*$")
_PLAIN_OPEN = re.compile(rf"^```({_W}[A-Za-z0-9_.\-+]*)\s*$")
_PLAIN_CLOSE = re.compile(r"^```\s*$")
_ANY_FENCE = re.compile(r"^(`{3,}|~{3,})(.*)$")
_LABEL = re.compile(rf"^{_W}[A-Za-z0-9_.\-+]*")
_META = re.compile(r"^<!--\s*([A-Za-z0-9_-]+):([A-Za-z0-9_-]+):\s*(.*?)\s*-->\s*$")
_DIRECTIVE = re.compile(r"^<!--\s*((?:[A-Za-z0-9_-]+=\S+\s*)+)-->\s*$")

#: Languages that are for reading and not data, unless the block says otherwise.
DISPLAY_ONLY_LABELS = frozenset(
    "javascript js typescript ts python py bash sh shell zsh fish html css sql "
    "java rust go ruby php c cpp".split()
)
#: ``mode`` values that mark a block as something to read, not a live payload.
DISPLAY_ONLY_MODES = frozenset({"printed", "hidden", "reference"})
#: Languages that ``push`` sends to a triplestore.
PUSHABLE_LABELS = frozenset({"turtle", "turtle12", "trig", "json-ld", "shacl", "sparql-update"})

OLDER_FORMS = {
    "script-frontmatter": "frontmatter inside a <script> element",
    "annotations-inside-fence": "block ids inside the fence",
}


def older_form_warning(name: str, forms: list[str]) -> str:
    return (
        f"W_OLDER_FORM: {name} has {' and '.join(OLDER_FORMS[f] for f in forms)}. "
        "It is read in full; other tools may miss these."
    )


@dataclass
class Block:
    """One fenced block. Line numbers count from 0 in the whole document."""

    id: str | None
    label: str
    info: str
    role: str | None
    content_lines: list[str]
    comment_count: int
    display_only: bool
    #: Every annotation, ``id`` included. ``databook:`` keys are bare.
    all_meta: dict[str, str]
    directives: dict[str, str]
    #: True for the one fence form 1.5.0 knew: three backticks and a language.
    plain: bool
    quoted: bool
    annotated_inside: bool
    start: int
    open: int
    close: int

    @property
    def content(self) -> str:
        return "\n".join(self.content_lines)

    @property
    def mode(self) -> str | None:
        return self.directives.get("mode")

    @property
    def line_count(self) -> int:
        return len(self.content_lines) - self.comment_count

    @property
    def payload(self) -> str:
        """The content without older in-fence annotations, wherever they stand."""
        if not self.comment_count:
            return self.content
        return "\n".join(line for line in self.content_lines if not _META.match(line))

    def split(self) -> tuple[dict[str, str], str]:
        """The annotations leading the content, which can move out, and the rest."""
        n = _leading_annotations(self.content_lines) if self.comment_count else 0
        leading: dict[str, str] = {}
        for line in self.content_lines[:n]:
            leading.update(parse_annotation(line) or {})
        return leading, "\n".join(self.content_lines[n:])


@dataclass
class BlockDocument:
    frontmatter: dict
    blocks: list[Block]
    raw_body: str
    body_start: int
    path: str | None = None
    #: Keys of :data:`OLDER_FORMS` that the document uses.
    older_forms: list[str] = field(default_factory=list)

    def find(self, block_id: str) -> Block | None:
        return next((b for b in self.blocks if b.id == block_id), None)

    @property
    def named(self) -> list[Block]:
        return [b for b in self.blocks if b.id]


@dataclass
class _Frontmatter:
    data: dict
    body_start: int
    script: bool
    yaml_text: str
    start: int


def live_shapes(blocks: list[Block]) -> list[str]:
    """The text of each ``shacl`` block that is not a sample: these can name header fields."""
    return [b.payload for b in blocks if b.label == "shacl" and not b.quoted and not b.display_only]


def is_profile_copy(block: Block) -> bool:
    """Whether a block holds a copy of a profile's shapes, which is not data and not the DataBook's own."""
    return block.label == "shacl" and bool(block.all_meta.get("profile"))


# --- Reading -------------------------------------------------------------------


def normalise_text(text: str) -> str:
    """Drop a byte order mark and turn CRLF and bare CR into LF."""
    return text.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n")


def read_blocks(text: str, path: str | None = None) -> BlockDocument | None:
    """The document's header and blocks, or None if it has no frontmatter."""
    lines = normalise_text(text).split("\n")
    fm = _frontmatter(lines)
    if fm is None:
        return None
    body = lines[fm.body_start :]
    blocks = _blocks(body, fm.data, fm.body_start)
    older = ["script-frontmatter"] if fm.script else []
    if any(b.annotated_inside and not b.quoted for b in blocks):
        older.append("annotations-inside-fence")
    return BlockDocument(fm.data, blocks, "\n".join(body), fm.body_start, path, older)


def scan(lines: list[str]) -> list[Block]:
    """The blocks in Markdown that has no DataBook header."""
    return _blocks(lines, None, 0)


def parse_annotation(line: str) -> dict[str, str] | None:
    """``<!-- prefix:key: value -->`` as ``{key: value}``, or None."""
    m = _META.match(line.strip())
    return {_key(m[1], m[2]): m[3].strip()} if m else None


def _key(prefix: str, key: str) -> str:
    return key if prefix == "databook" else f"{prefix}:{key}"


def _tokens(spec: str) -> dict[str, str]:
    return dict(t.split("=", 1) for t in spec.split() if t.find("=") > 0)


def _load_header(yaml_text: str) -> dict | None:
    try:
        data = load_json_schema(yaml_text)
    except YamlError:
        return None
    return data if isinstance(data, dict) else None


def _frontmatter(lines: list[str]) -> _Frontmatter | None:
    first = next((i for i, line in enumerate(lines) if line.strip()), len(lines))
    if first < len(lines) and _YAML_DELIM.match(lines[first]):
        end = next((i for i in range(first + 1, len(lines)) if _YAML_DELIM.match(lines[i])), None)
        if end is not None:
            text = "\n".join(lines[first + 1 : end])
            data = _load_header(text)
            if data is not None:
                return _Frontmatter(data, end + 1, False, text, first)

    for i, line in enumerate(lines):
        if not _SCRIPT_OPEN.match(line.strip()):
            continue
        end = next((j for j in range(i + 1, len(lines)) if _SCRIPT_CLOSE.match(lines[j].strip())), None)
        if end is None:
            continue
        text = _script_yaml(lines[i + 1 : end])
        data = _load_header(text)
        if data is not None:
            return _Frontmatter(data, end + 1, True, text, i)
    return None


def _script_yaml(lines: list[str]) -> str:
    """The YAML inside a script element, with or without its own ``---`` lines."""
    marks = [i for i, line in enumerate(lines) if _YAML_DELIM.match(line)]
    if not marks:
        return "\n".join(lines)
    return "\n".join(lines[marks[0] + 1 : marks[1] if len(marks) > 1 else None])


@dataclass
class _Fence:
    label: str
    info: str
    plain: bool
    open: int
    close: int


def _fence_at(lines: list[str], i: int) -> _Fence | None:
    plain = _PLAIN_OPEN.match(lines[i])
    if plain:
        close = i + 1
        while close < len(lines) and not _PLAIN_CLOSE.match(lines[close]):
            close += 1
        return _Fence(plain[1], plain[1], True, i, close)

    fence = _ANY_FENCE.match(lines[i])
    if not fence:
        return None
    run, info = fence[1], fence[2].strip()
    if run[0] == "`" and "`" in info:
        return None  # inline code
    closes = re.compile(rf"^{re.escape(run[0])}{{{len(run)},}}\s*$").match
    close = i + 1
    while close < len(lines):
        if closes(lines[close]):
            label = _LABEL.match(info)
            return _Fence(label[0] if label else "", info, False, i, close)
        # A block that 1.5.0 reads past our own close means that this line was
        # not an opener after all, but a stray fence line.
        inner = _fence_at(lines, close) if _PLAIN_OPEN.match(lines[close]) else None
        if inner:
            if inner.close >= len(lines) or any(closes(line) for line in lines[close + 1 : inner.close + 1]):
                return None
            close = inner.close
        close += 1
    return None  # never closed: pass over the line, as 1.5.0 did


def _zone_above(lines: list[str], fence: int) -> tuple[dict[str, str], dict[str, str], int]:
    """Annotations and directives above a fence, and the line where they begin."""
    meta: dict[str, str] = {}
    specs: list[str] = []
    start = fence
    i = fence - 1
    if i >= 0 and not lines[i].strip():
        i -= 1  # one blank line is allowed here
    while i >= 0:
        m = _META.match(lines[i])
        d = None if m else _DIRECTIVE.match(lines[i])
        if m:
            meta[_key(m[1], m[2])] = m[3].strip()  # going up, so the first line wins
        elif d:
            specs.insert(0, d[1])
        else:
            break
        start = i
        i -= 1
    directives: dict[str, str] = {}
    for spec in specs:
        directives.update(_tokens(spec))
    return meta, directives, start


def _leading_annotations(lines: list[str]) -> int:
    n = 0
    while n < len(lines) and _META.match(lines[n]):
        n += 1
    return n


def _blocks(lines: list[str], frontmatter: dict | None, offset: int) -> list[Block]:
    process = (frontmatter or {}).get("process")
    inputs = process.get("inputs") if isinstance(process, dict) else None
    roles = {
        i["block_id"]: i.get("role")
        for i in (inputs if isinstance(inputs, list) else [])
        if isinstance(i, dict) and i.get("block_id")
    }

    found: list[Block] = []
    i = 0
    while i < len(lines):
        fence = _fence_at(lines, i)
        if not fence:
            i += 1
            continue
        meta, directives, start = _zone_above(lines, fence.open)
        content = lines[fence.open + 1 : fence.close]
        i = fence.close + 1

        comments = 0
        if fence.plain:  # only a plain fence ever had annotations inside
            above = set(meta)
            for line in content:
                m = _META.match(line)
                if m:
                    comments += 1
                    if _key(m[1], m[2]) not in above:
                        meta[_key(m[1], m[2])] = m[3].strip()

        block_id = meta.get("id")
        if not fence.plain and not block_id:
            for inner in _blocks(content, frontmatter, offset + fence.open + 1):
                if inner.plain:
                    inner.quoted = True
                    found.append(inner)
            continue

        found.append(
            Block(
                id=block_id,
                label=fence.label,
                info=fence.info,
                role=roles.get(block_id) if block_id else None,
                content_lines=content,
                comment_count=comments,
                display_only=meta.get("display-only") == "true"
                or fence.label in DISPLAY_ONLY_LABELS
                or directives.get("mode") in DISPLAY_ONLY_MODES,
                all_meta=meta,
                directives=directives,
                plain=fence.plain,
                quoted=False,
                annotated_inside=fence.plain and _leading_annotations(content) > 0,
                start=start + offset,
                open=fence.open + offset,
                close=fence.close + offset,
            )
        )
    return found


# --- Writing -------------------------------------------------------------------

BLOCK_STYLES = ("above", "inline")


def render_frontmatter(yaml_text: str) -> str:
    text = re.sub(r"\A(?:[ \t]*\n)+", "", yaml_text).rstrip()
    return f"---\n{text}\n---"


def render_block(
    *,
    id: str | None = None,
    label: str = "",
    content: str = "",
    meta: dict | None = None,
    directives: dict | None = None,
    style: str = "above",
) -> str:
    """One fenced block with its annotations: id first, then the directives last.

    ``style="inline"`` puts the annotations inside the fence, for a copy of the
    Node.js CLI from before 19 May 2026.
    """
    annotations = annotation_lines({**(meta or {}), **({"id": id} if id is not None else {})})
    directive = _directive_lines(directives or {})
    fence = _fence_for(content, label)
    if style == "inline":
        lines = [*directive, f"{fence}{label}", *annotations, content, fence]
    else:
        lines = [*annotations, *directive, f"{fence}{label}", content, fence]
    return "\n".join(lines)


def annotation_lines(meta: dict) -> list[str]:
    def rank(key: str) -> tuple[int, str]:
        return (0 if key == "id" else 2 if ":" in key else 1, key)

    return [
        f"<!-- {k if ':' in k else f'databook:{k}'}: {_one_line(meta[k])} -->"
        for k in sorted((k for k in meta if meta[k] is not None), key=rank)
    ]


def _directive_lines(directives: dict) -> list[str]:
    keys = sorted((k for k in directives if directives[k] is not None), key=lambda k: k != "mode")
    return ["<!-- " + " ".join(f"{k}={directives[k]}" for k in keys) + " -->"] if keys else []


def _one_line(value: object) -> str:
    return re.sub(r"\s*[\r\n]+\s*", " ", str(value)).strip()


def _fence_for(content: str, label: str) -> str:
    """The shortest fence that no line of the content can close."""
    char = "~" if "`" in label else "`"
    closers = re.findall(rf"^ {{0,3}}({re.escape(char)}{{3,}})[ \t]*$", content, re.MULTILINE)
    return char * max([3, *(len(c) + 1 for c in closers)])


def replace_block(lines: list[str], block: Block, *, style: str = "above", **changes) -> list[str]:
    """The document's lines with one block written anew. ``changes`` are
    :func:`render_block` arguments; whatever they leave out is kept."""
    leading, source = block.split()
    above, _, _ = _zone_above(lines, block.open)
    fields = {
        "label": block.info,
        "content": source,
        "meta": {**leading, **above},
        "directives": block.directives,
        **changes,
    }
    text = render_block(style=style, **fields)
    return [*lines[: block.start], *text.split("\n"), *lines[block.close + 1 :]]


def modernise(lines: list[str]) -> list[str] | None:
    """The document in the current form, or None if it is not a DataBook.

    The YAML text, the prose and every block's source are carried over as they
    stand, and samples inside a longer fence are left alone. Text that only shows
    a script header inside a sample is not a DataBook.
    """
    fm = _frontmatter(lines)
    if fm is None or any(_ANY_FENCE.match(line) for line in lines[: fm.start]):
        return None
    out = lines
    for block in reversed(_blocks(lines[fm.body_start :], fm.data, fm.body_start)):
        if block.annotated_inside and not block.quoted:
            out = replace_block(out, block)
    return _with_header(out, fm, fm.yaml_text) if fm.script else out


def replace_frontmatter(lines: list[str], yaml_text: str) -> list[str]:
    """The document's lines with a new header, always between plain ``---`` lines."""
    fm = _frontmatter(lines)
    return _with_header(lines, fm, yaml_text) if fm else [*render_frontmatter(yaml_text).split("\n"), *lines]


def _with_header(lines: list[str], fm: _Frontmatter, yaml_text: str) -> list[str]:
    above = "\n".join(lines[: fm.start]).strip()  # prose must not come before ---
    return [
        *render_frontmatter(yaml_text).split("\n"),
        *(["", *above.split("\n")] if above else []),
        *lines[fm.body_start :],
    ]


# --- Lines and line endings ------------------------------------------------------


def document_lines(raw: str) -> list[str]:
    """Lines whose numbers match a block's, with their own endings kept."""
    if re.search(r"\r(?!\n)", raw):
        raw = re.sub(r"\r\n?", "\n", raw)
    return raw.split("\n")


def match_line_endings(text: str, raw: str) -> str:
    """Give edited text the line endings of the document it came from."""
    crlf = "\r\n" in raw and not re.search(r"(^|[^\r])\n", raw)
    return re.sub(r"\r?\n", "\r\n", text) if crlf else text
