"""What every command shares: messages, files, encodings and the options object."""

from __future__ import annotations

import codecs
import os
import re
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

from . import blocks
from .blocks import BLOCK_STYLES, BlockDocument, older_form_warning, read_blocks
from .document import DataBook, DataBookParseError, parse


class CommandError(Exception):
    """Stops a command with a message and an exit code."""

    def __init__(self, message: str, code: int = 2):
        super().__init__(message)
        self.code = code


class Stop(Exception):
    """Ends a command early, with an exit code and nothing to say."""

    def __init__(self, code: int = 0):
        super().__init__(code)
        self.code = code


class Options:
    """The options of one command. One that was not given reads as None."""

    def __init__(self, values: dict):
        self.__dict__.update(values)

    def __getattr__(self, name: str):
        return None


# --- Messages --------------------------------------------------------------------


_collected: list[str] | None = None


def log(message: str) -> None:
    if _collected is None:
        sys.stderr.write(message + "\n")
    else:
        _collected.append(message)


@contextmanager
def collect_messages():
    """Put what would go to stderr into a list instead. For one caller at a time."""
    global _collected
    start_messages(quiet=False)
    _collected = messages = []
    try:
        yield messages
    finally:
        _collected = None


def warn(message: str) -> None:
    log(f"warn: {message}")


_noticed: set[str] = set()
_quiet = False


def start_messages(quiet: bool) -> None:
    """Set how a command run reports older forms: once per file, or not at all."""
    global _quiet
    _quiet = quiet
    _noticed.clear()


def notice_older_forms(name: str, forms: list[str]) -> None:
    if forms and not _quiet and name not in _noticed:
        _noticed.add(name)
        warn(older_form_warning(name, forms))


# --- Reading -----------------------------------------------------------------------


def read_stdin() -> str:
    return sys.stdin.buffer.read().decode("utf-8", "replace")


def read_file(path: str | Path, missing: str = "file not found: {}") -> str:
    """The text of a file, with the line endings it has."""
    try:
        return Path(path).read_bytes().decode("utf-8", "replace")
    except OSError as exc:
        raise CommandError(missing.format(path)) from exc


def read_input(path: str | None) -> str:
    """The text of a file, or of standard input when there is no path or it is ``-``."""
    if path and path != "-":
        return read_file(path)
    if not path and sys.stdin.isatty():
        raise CommandError("no input file, and nothing is piped in")
    return read_stdin()


def load_blocks(path: str, text: str | None = None) -> BlockDocument:
    """Read a file's header and blocks as 1.5.0 did (see ``databook.blocks``)."""
    book = read_blocks(read_file(path) if text is None else text, path)
    if book is None:
        raise CommandError(f"no DataBook frontmatter found in: {path}")
    notice_older_forms(path, book.older_forms)
    return book


def load_document(path: str | None) -> tuple[str, DataBook]:
    """Read a whole document in order. What the model refuses ends the command with 1."""
    text = read_input(path)
    name = path if path and path != "-" else "stdin"
    book = parse_document(text, name)
    return text, book


def parse_document(text: str, name: str) -> DataBook:
    try:
        book = parse(text)
    except DataBookParseError as exc:
        raise CommandError(f"{name}: {exc.code}: {exc}", 1) from exc
    notice_older_forms(name, book.older_forms)
    return book


def split_reference(source: str | None) -> tuple[str | None, str | None]:
    """``file.md#block`` as its two parts. The address of a web page is left whole."""
    if source and source != "-":
        path, mark, block_id = source.rpartition("#")
        if mark and path and not re.match(r"https?:|urn:", path):
            return path, block_id or None
    return source, None


def find_block(book: BlockDocument, block_id: str, where: str = "") -> blocks.Block:
    block = book.find(block_id)
    if block is None:
        ids = ", ".join(b.id for b in book.named) or "(none)"
        raise CommandError(f"no block with id '{block_id}'{where}\n  Available block ids: {ids}")
    return block


# --- Writing --------------------------------------------------------------------------

_ENCODINGS = {
    "utf8": "utf8", "utf8bom": "utf8bom", "utf8withbom": "utf8bom",
    "utf16": "utf16", "utf16le": "utf16", "utf16lebom": "utf16",
}  # fmt: skip


def encode(text: str, encoding: str | None) -> bytes:
    kind = _ENCODINGS.get(re.sub(r"[-_+]", "", (encoding or "utf8").lower()))
    if kind is None:
        raise CommandError(f"unknown encoding '{encoding}'. Valid values: utf8 (default), utf8bom, utf16")
    if kind == "utf16":
        return codecs.BOM_UTF16_LE + text.encode("utf-16-le", "surrogatepass")
    return (codecs.BOM_UTF8 if kind == "utf8bom" else b"") + text.encode("utf-8", "replace")


def write_output(path: str | None, text: str, encoding: str | None = None) -> bool:
    """Write to a file, or to standard output when there is no path or it is ``-``.

    A file is written beside itself first and then moved into place, so an error
    never leaves half of one. True if a file was written.
    """
    data = encode(text, encoding)
    if not path or path == "-":
        sys.stdout.flush()
        sys.stdout.buffer.write(data)
        sys.stdout.buffer.flush()
        return False
    target = os.path.realpath(path)
    try:
        if os.path.exists(target) and not os.path.isfile(target):  # a pipe or device
            with open(target, "wb") as out:
                out.write(data)
            return True
        handle, temporary = tempfile.mkstemp(dir=os.path.dirname(target), prefix=".databook-")
        try:
            with os.fdopen(handle, "wb") as out:
                out.write(data)
            os.chmod(temporary, os.stat(target).st_mode & 0o7777 if os.path.exists(target) else 0o666 & ~_umask())
            os.replace(temporary, target)
        except BaseException:
            os.unlink(temporary)
            raise
    except OSError as exc:
        raise CommandError(f"cannot write {path}: {exc.strerror or exc}", 1) from exc
    return True


def _umask() -> int:
    mask = os.umask(0)
    os.umask(mask)
    return mask


def ending_newline(text: str) -> str:
    return text if text.endswith("\n") else text + "\n"


# --- Blocks, as this environment wants them written ---------------------------------------

_style_warned = False


def block_style() -> str:
    """``DATABOOK_BLOCK_STYLE=inline`` writes ids inside the fence, for a copy of the
    Node.js CLI from before 19 May 2026. HolonBridge cannot read them there."""
    global _style_warned
    style = os.environ.get("DATABOOK_BLOCK_STYLE") or "above"
    if style in BLOCK_STYLES:
        return style
    if not _style_warned:
        _style_warned = True
        warn(
            f"W_BLOCK_STYLE: DATABOOK_BLOCK_STYLE is '{style}'; expected {' or '.join(BLOCK_STYLES)}. "
            "Writing ids above the fence."
        )
    return "above"


def render_block(**fields) -> str:
    return blocks.render_block(style=block_style(), **fields)


# --- Small things -----------------------------------------------------------------------


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def now_seconds() -> str:
    return re.sub(r"\.\d+Z$", "Z", now())


def today() -> str:
    return now()[:10]


def file_iri(path: str) -> str:
    """A ``file:`` IRI, with spaces and other reserved characters encoded."""
    return Path(os.path.abspath(path)).as_uri()


def encode_uri(text: str) -> str:
    return quote(text, safe=";,/?:@&=+$-_.!~*'()#")


def plural(count: int, noun: str) -> str:
    return f"{count} {noun}{'' if count == 1 else 's'}"


def check_iri(value, what: str) -> str:
    """The value as text, if it can stand between ``<`` and ``>`` in RDF and SPARQL."""
    text = str(value)
    if not text or re.search(r'[\x00-\x20<>"{}|\\^`]', text):
        raise CommandError(f"{what} '{text}' cannot be used as an IRI")
    return text
