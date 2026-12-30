"""databook fetch: get a DataBook, or one block of it, from the web."""

from __future__ import annotations

import base64
import os
import re
import time
from pathlib import Path

from .. import web
from ..blocks import read_blocks
from ..config import entry_credential, named_entry, processors
from ..support import CommandError, log, notice_older_forms, today, warn, write_output
from ..wrap import wrap_result

ACCEPT = "application/x.databook+markdown, text/markdown;q=0.9"
SETTINGS = ("cache_dir", "cache_ttl_hours", "fetch_timeout_ms")
EXTENSIONS = {
    "turtle": "ttl", "turtle12": "ttl", "trig": "trig", "json-ld": "jsonld", "sparql": "rq", "sparql-update": "ru",
    "shacl": "ttl", "prompt": "txt", "xquery": "xq",
}  # fmt: skip


def run(source: str, options) -> None:
    registry = processors().get("databook_registry") or {}
    url, named = _resolve(source, {k: v for k, v in registry.items() if k not in SETTINGS})
    block_id = options.block_id or named
    if options.wrap and not block_id:
        raise CommandError("--wrap requires a block target (fragment IRI or --block-id)")
    text = _get(url, registry, options)

    book = read_blocks(text)
    if book is None:
        raise CommandError(f"returned content is not a valid DataBook: {url}", 6)
    notice_older_forms(url, book.older_forms)
    found = book.frontmatter.get("id")
    if found and found != url:
        message = f"document id mismatch — requested: {url} — returned id: {found}"
        if options.verify_id:
            raise CommandError(message, 3)
        warn(message)

    if not block_id:
        last = url.rstrip("/").split("/")[-1].split("?")[0] or "fetched"
        name = re.sub(r"(\.databook)?(\.md)?$", "", last) + ".databook.md"
        _write(options, text, name, url)
        return
    block = book.find(block_id)
    if block is None:
        ids = ", ".join(b.id for b in book.named) or "(none)"
        raise CommandError(f"block '{block_id}' not found in {url}\n  Available block ids: {ids}", 4)
    address = f"{url}#{block_id}"
    if options.wrap:
        wrapped = wrap_result(
            kind="fetched",
            title=f"Fetched block: {block_id} from {url}",
            command="fetch",
            source_header=book.frontmatter,
            service="https://w3id.org/databook/ns/cli#fetch",
            inputs=[{"iri": url, "role": "primary", "description": "Source DataBook"}],
            heading=f"Fetched block: `{block_id}`",
            text=[f"Source: <{address}>, on {today()}."],
            block_id=block_id,
            label=block.info,
            content=block.payload,
            meta={k: v for k, v in block.all_meta.items() if k != "id"},
            directives=block.directives,
        )
        _write(options, wrapped, f"{block_id}.databook.md", address)
        return
    content, label = block.payload, block.label
    if options.format and options.format != label:
        content, label = _convert(content, label, options.format)
    _write(options, content, f"{block_id}.{EXTENSIONS.get(label, label or 'txt')}", address)


def _resolve(source: str, aliases: dict) -> tuple[str, str | None]:
    address, _, block_id = source.partition("#")
    if address.startswith("@"):
        if address[1:] not in aliases:
            known = f"Available aliases: {', '.join(aliases)}" if aliases else "There is no [databook_registry]."
            raise CommandError(f"registry alias '{address}' not found in processors.toml. {known}")
        address = aliases[address[1:]]
    if not address.startswith(("http://", "https://")):
        raise CommandError(f"source must be an HTTP IRI or @alias: {source}")
    return address, block_id or None


def _get(url: str, registry: dict, options) -> str:
    folder = registry.get("cache_dir")
    cached = Path(folder).expanduser() / (_file_name(url) + ".databook.md") if folder else None
    if cached and options.cache and cached.exists():
        hours = registry.get("cache_ttl_hours")
        if hours is None or time.time() - cached.stat().st_mtime <= hours * 3600:
            if options.verbose:
                log(f"[fetch] from the cache: {url}")
            return cached.read_bytes().decode("utf-8", "replace")

    try:
        timeout = float(options.timeout or registry.get("fetch_timeout_ms") or 30000) / 1000
    except ValueError as exc:
        raise CommandError(f"--timeout is not a number: '{options.timeout}'") from exc
    if options.verbose:
        log(f"[fetch] GET {url}")
    try:
        answer = web.request("GET", url, headers={"Accept": ACCEPT}, auth=_auth(options), timeout=timeout)
    except web.Timeout as exc:
        raise CommandError(str(exc), 5) from exc
    if answer.status in (401, 403):
        raise CommandError(f"access denied ({answer.status}): {url}")
    if not answer.ok:
        raise CommandError(f"HTTP {answer.status} fetching {url}", 1)
    if cached:
        try:
            cached.parent.mkdir(parents=True, exist_ok=True)
            write_output(str(cached), answer.body)
        except (OSError, CommandError) as exc:
            warn(f"could not write DataBook cache: {exc}")
    return answer.body


def _auth(options) -> str | None:
    """--auth, then the named server's, then ``DATABOOK_AUTH``. ``user:password`` becomes Basic."""
    server = named_entry("servers", options.server) if options.server else {}
    credential = options.auth or entry_credential(server) or os.environ.get("DATABOOK_AUTH")
    if not credential or credential.startswith(("Basic ", "Bearer ")):
        return credential
    if ":" in credential:
        return "Basic " + base64.b64encode(credential.encode()).decode()
    return f"Bearer {credential}"


def _file_name(url: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_.-]", "_", url.split("://", 1)[1])[:120]


def _convert(content: str, label: str, format: str) -> tuple[str, str]:
    """The content in another format, or as it is under that name if there is no conversion."""
    from ..convert import ALIASES, ConversionError, convert, targets_for

    if ALIASES.get(format) not in targets_for(label):
        return content, format
    try:
        result = convert(content, label, ALIASES[format])
    except ConversionError as exc:
        raise CommandError(str(exc), 1) from exc
    return result.content, result.label


def _write(options, text: str, name: str, address: str) -> None:
    target = options.out or name
    if options.verbose:
        log(f"[fetch] writing to: {'stdout' if target == '-' else target}")
    if write_output(target, text, options.encoding):
        log(f"fetched: {address} → {target}")
