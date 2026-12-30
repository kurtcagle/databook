"""databook head: print the header and a list of the blocks, or change the header."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

from .. import yamlio
from ..blocks import Block, BlockDocument, document_lines, match_line_endings, replace_frontmatter
from ..support import (
    CommandError,
    encode_uri,
    find_block,
    load_blocks,
    log,
    now,
    read_file,
    read_input,
    today,
    warn,
    write_output,
)
from ..yamlio import js_str

NS = "https://w3id.org/databook/ns#"
FORMATS = ("json", "yaml", "xml", "turtle")


def run(source: str | None, options) -> None:
    if options.set or any(o is not None for o in (options.json, options.yaml, options.file)):
        _update(source, options)
    else:
        _read(source, options)


# --- Reading -----------------------------------------------------------------------


def _read(source: str | None, options) -> None:
    if options.format not in FORMATS:
        raise CommandError(f"E_HEAD_FORMAT_UNKNOWN: --format must be one of: {', '.join(FORMATS)}")
    piped = not source or source == "-"
    book = load_blocks("stdin" if piped else source, read_input(source))
    fm = book.frontmatter

    if options.block_id:
        result: dict = _block(find_block(book, options.block_id), full=True)
    else:
        inputs = (fm.get("process") or {}).get("inputs") if isinstance(fm.get("process"), dict) else None
        gives_roles = any(isinstance(i, dict) and i.get("block_id") for i in inputs or [])
        without = [b.id for b in book.named if not b.role]
        if gives_roles and without and not options.quiet:
            warn(f"W_HEAD_ROLE_UNRESOLVED: process.inputs gives no role for: {', '.join(without)}")
        if not fm.get("id") and options.format == "turtle" and not options.quiet:
            warn("W_HEAD_TURTLE_NO_ID: DataBook has no id field; Turtle output uses file:// URI as subject")
        result = {"frontmatter": fm, "blocks": [_block(b) for b in book.blocks]}

    write_output(options.output, _serialise(result, options.format, book), options.encoding)


def _block(block: Block, full: bool = False) -> dict:
    return {
        "id": block.id,
        "label": block.label,
        "role": block.role,
        "line_count": block.line_count,
        **({"comment_count": block.comment_count} if full else {}),
        "display_only": block.display_only,
        **({"all_meta": block.all_meta} if full else {}),
    }


def _serialise(result: dict, format: str, book: BlockDocument) -> str:
    if format == "yaml":
        return yamlio.dump(result, width=100)
    if format == "xml":
        return _xml(result)
    if format == "turtle":
        return _turtle(result, book)
    return json.dumps(result, indent=2, ensure_ascii=False) + "\n"


def _xml(result: dict) -> str:
    lines = ['<?xml version="1.0" encoding="UTF-8"?>']
    if "all_meta" in result:
        meta = result.pop("all_meta")
        lines.append(f'<db:block xmlns:db="{NS}" {_attributes(result)}>')
        lines += [f'  <db:meta key="{_escape(k)}">{_escape(v)}</db:meta>' for k, v in meta.items()]
        return "\n".join([*lines, "</db:block>"]) + "\n"
    lines += [f'<db:databook xmlns:db="{NS}">', "", "  <db:frontmatter>"]
    _xml_object(result["frontmatter"], lines, "    ")
    lines += ["  </db:frontmatter>", "", "  <db:blocks>"]
    lines += [f"    <db:block {_attributes(b)}/>" for b in result["blocks"]]
    return "\n".join([*lines, "  </db:blocks>", "", "</db:databook>"]) + "\n"


def _xml_object(holder: dict, lines: list[str], indent: str) -> None:
    for key, value in holder.items():
        tag = "db:" + re.sub(r"[^a-zA-Z0-9_]", "_", js_str(key))
        for item in value if isinstance(value, list) else [value]:
            if isinstance(item, dict):
                lines.append(f"{indent}<{tag}>")
                _xml_object(item, lines, indent + "  ")
                lines.append(f"{indent}</{tag}>")
            elif item is not None:
                lines.append(f"{indent}<{tag}>{_escape(item)}</{tag}>")


def _attributes(values: dict) -> str:
    return " ".join(f'{k}="{_escape(v)}"' for k, v in values.items() if v is not None)


def _escape(value) -> str:
    return js_str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def _turtle(result: dict, book: BlockDocument) -> str:
    doc_id = book.frontmatter.get("id")
    subject = doc_id or f"file://{encode_uri(book.path or 'unknown')}"
    out = [
        f"@prefix build: <{NS}> .",
        "@prefix dct:   <http://purl.org/dc/terms/> .",
        "@prefix prov:  <http://www.w3.org/ns/prov#> .",
        "@prefix xsd:   <http://www.w3.org/2001/XMLSchema#> .",
        "@prefix foaf:  <http://xmlns.com/foaf/0.1/> .",
    ]
    if "all_meta" in result:
        role = [f"    build:blockRole    {_string(result['role'])} ;"] if result["role"] else []
        return "\n".join(
            [
                *out,
                f"<{subject}#{result['id']}>",
                "    a build:Block ;",
                f"    build:blockId      {_string(result['id'])} ;",
                f"    build:blockLabel   {_string(result['label'])} ;",
                *role,
                f"    build:lineCount    {result['line_count']} ;",
                f"    build:commentCount {result['comment_count']} ;",
                f"    build:displayOnly  {js_str(result['display_only'])} .",
                "",
            ]
        )

    fm = result["frontmatter"]
    named = [b for b in result["blocks"] if b["id"]]
    nodes = [f"<{doc_id}#{b['id']}>" if doc_id else f"_:block{i}" for i, b in enumerate(named)]
    lines = [
        "    a build:DataBook ;",
        *([f"    dct:title       {_string(fm['title'])}@en ;"] if fm.get("title") else []),
        *([f'    dct:created     "{js_str(fm["created"])}"^^xsd:date ;'] if fm.get("created") else []),
        *([f"    build:version   {_string(fm['version'])} ;"] if fm.get("version") else []),
        *([f"    dct:type        build:{fm['type']} ;"] if fm.get("type") else []),
        *([f"    build:hasBlock   {f' ,{chr(10)}{chr(32) * 20}'.join(nodes)} ;"] if nodes else []),
    ]
    lines[-1] = lines[-1].removesuffix(" ;") + " ."
    out += [f"<{subject}>", *lines]
    for node, b in zip(nodes, named):
        out += [
            node,
            "    a build:Block ;",
            f"    build:blockId    {_string(b['id'])} ;",
            f"    build:blockLabel {_string(b['label'])} ;",
            *([f"    build:blockRole  {_string(b['role'])} ;"] if b["role"] else []),
            f"    build:lineCount  {b['line_count']} ;",
            f"    build:displayOnly {js_str(b['display_only'])} .",
        ]
    return "\n".join(out) + "\n"


def _string(value) -> str:
    return '"' + js_str(value).replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") + '"'


# --- Changing ---------------------------------------------------------------------------


def _update(source: str | None, options) -> None:
    if not source or source == "-":
        raise CommandError("E_HEAD_UPDATE_STDIN: --set / --json / --yaml / --file require a file path")
    raw = read_file(source)
    book = load_blocks(source, raw)

    patch: dict = {}
    if options.file is not None:
        kind = "YAML" if Path(options.file).suffix.lower() in (".yaml", ".yml") else "JSON"
        patch = _parse(read_file(options.file, "patch file not found: {}"), kind, f"E_HEAD_PATCH_PARSE: {options.file}")
    if options.json is not None:
        patch = _merge(patch, _parse(options.json, "JSON", "E_HEAD_JSON_PARSE"))
    if options.yaml is not None:
        patch = _merge(patch, _parse(options.yaml, "YAML", "E_HEAD_YAML_PARSE"))
    for pair in options.set:
        key, equals, value = pair.partition("=")
        if not equals:
            raise CommandError(f"E_HEAD_SET_FORMAT: --set value '{pair}' must be in key=value form")
        if not key.strip():
            raise CommandError(f"E_HEAD_SET_EMPTY_KEY: --set key cannot be empty in '{pair}'")
        _set_path(patch, key.strip(), _value(value))

    header = patch if options.replace else _merge(book.frontmatter, patch)
    lines = replace_frontmatter(document_lines(raw), yamlio.dump(header, width=100, quote='"'))
    text = match_line_endings("\n".join(lines), raw)
    if options.dry_run:
        write_output(None, text, options.encoding)
        return
    target = options.output or source
    write_output(target, text, options.encoding)
    if not options.quiet:
        log(f"info: frontmatter updated in {target} (keys: {', '.join(map(js_str, patch)) or '(none)'})")


def _parse(text: str, kind: str, code: str) -> dict:
    try:
        if kind == "YAML":
            value = yamlio.load_json_schema(text)
        else:
            value = json.loads(text, parse_float=lambda s: yamlio.number(float(s)))
    except (ValueError, yamlio.YamlError) as exc:
        raise CommandError(f"{code}: {exc}") from exc
    if not isinstance(value, dict):
        raise CommandError(f"{code}: expected a {kind} object with header keys")
    return value


def _merge(base: dict, patch: dict) -> dict:
    out = dict(base)
    for key, value in patch.items():
        out[key] = _merge(out[key], value) if isinstance(value, dict) and isinstance(out.get(key), dict) else value
    return out


def _set_path(holder: dict, path: str, value) -> None:
    *parents, last = path.split(".")
    for part in parents:
        if not isinstance(holder.get(part), dict):
            holder[part] = {}
        holder = holder[part]
    holder[last] = value


def _value(text: str):
    """What ``--set`` means: the tokens @now and @today, true, false, null, a number or text."""
    named = {"@now": now, "@today": today, "true": lambda: True, "false": lambda: False, "null": lambda: None}
    if text in named:
        return named[text]()
    if re.fullmatch(r"0[xX][0-9a-fA-F]+|0[oO][0-7]+|0[bB][01]+", text):
        return int(text, 0)
    if re.fullmatch(r"\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*", text):
        value = float(text)
        return yamlio.number(value) if math.isfinite(value) else text
    return text
