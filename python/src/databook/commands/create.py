"""databook create: put data files into a new DataBook."""

from __future__ import annotations

import math
import os
import re
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .. import yamlio
from ..blocks import render_frontmatter
from ..support import (
    CommandError,
    file_iri,
    load_blocks,
    log,
    now_seconds,
    read_file,
    render_block,
    today,
    warn,
    write_output,
)
from ..yamlio import js_str

SUFFIXES = {
    ".shacl.ttl": "shacl", ".shapes.ttl": "shacl", ".manifest.ttl": "manifest", ".databook.md": "databook",
    ".ttl": "turtle", ".turtle": "turtle", ".ttl12": "turtle12", ".trig": "trig", ".jsonld": "json-ld",
    ".json-ld": "json-ld", ".shacl": "shacl", ".sparql": "sparql", ".rq": "sparql", ".ru": "sparql-update",
    ".su": "sparql-update", ".json": "json", ".yaml": "yaml", ".yml": "yaml", ".xml": "xml", ".csv": "csv",
    ".tsv": "csv", ".xsl": "xslt", ".xslt": "xslt", ".xq": "xquery", ".xquery": "xquery", ".txt": "text",
    ".prompt": "prompt", ".md": "databook",
}  # fmt: skip
ROLES = {
    "turtle": "primary", "turtle12": "primary", "trig": "primary", "json-ld": "primary",
    "shacl": "constraint", "sparql": "context", "sparql-update": "context", "xslt": "context",
    "xquery": "context", "prompt": "context",
}  # fmt: skip
COUNTED = ("turtle", "turtle12", "shacl", "trig")
KEY_ORDER = (
    "id title type version created path status author license domain subject description "
    "graph shapes encryption process"
).split()


@dataclass
class Input:
    path: str
    label: str
    role: str | None
    block_id: str


@dataclass
class NewBlock:
    id: str
    label: str
    role: str | None
    content: str
    meta: dict = field(default_factory=dict)
    directives: dict = field(default_factory=dict)
    counts: tuple[int, int] | None = None

    def render(self) -> str:
        return render_block(
            id=self.id, label=self.label, content=self.content, meta=self.meta, directives=self.directives
        )


def run(files: list[str], options) -> None:
    body = read_file(options.body_file, "cannot read body file: {}") if options.body_file else options.body
    config = _config(options.config)
    inputs = _inputs(files, config, options)
    if not inputs and not body:
        raise CommandError(
            "E_NO_INPUT: no inputs resolved from CLI args or config inputs. Provide at least one data file, "
            "or use --body / --body-file to create a scaffold DataBook."
        )
    output = _output_name(options, inputs)
    if options.dry_run:
        log("\n[create] Resolved inputs:")
        for i in inputs:
            log(f"  {i.path}\n    label={i.label}  role={i.role}  block_id={i.block_id}")
        log(f"\n[create] Output: {output or 'stdout'}")
        return

    blocks = _load(inputs, options)
    header = _header(blocks, inputs, config, options)
    template = options.template or config.get("template")
    text = read_file(template, "cannot read template: {}") if template else _default_template(blocks, header, body)
    document = _assemble(header, blocks, text, body, options.quiet)
    if output and os.path.exists(output) and not options.force:
        raise CommandError(f"E_OUTPUT_EXISTS: output file already exists: {output}\n  Use --force to overwrite.")
    if write_output(output, document, options.encoding) and not options.quiet:
        log(f"[create] Written: {output}")


# --- Inputs ---------------------------------------------------------------------------


def _config(path: str | None) -> dict:
    if not path:
        return {}
    try:
        config = yamlio.load_json_schema(read_file(path, "cannot read config: {}"))
    except yamlio.YamlError as exc:
        raise CommandError(f"E_CONFIG_PARSE: {exc}") from exc
    if config is not None and not isinstance(config, dict):
        raise CommandError("E_CONFIG_PARSE: the config must be a YAML mapping")
    return config or {}


def _inputs(files: list[str], config: dict, options) -> list[Input]:
    folder = os.path.dirname(os.path.abspath(options.config)) if options.config else os.getcwd()
    declared = [i for i in config.get("inputs") or [] if isinstance(i, dict)]
    wanted = [(os.path.join(folder, i.get("path") or _path_from(i.get("iri") or "")), i) for i in declared]
    wanted += [(os.path.abspath(f), {}) for f in files]

    found: dict[str, Input] = {}
    for path, entry in wanted:
        path = os.path.normpath(path)
        if path in found:
            continue
        if not os.path.isfile(path):
            raise CommandError(f"E_UNRESOLVED_INPUT: input file not found: {path}")
        name = os.path.basename(path).lower()
        known = next((SUFFIXES[s] for s in sorted(SUFFIXES, key=len, reverse=True) if name.endswith(s)), None)
        label = entry.get("format") or known or options.format
        if not label:
            raise CommandError(
                f"E_UNRESOLVED_INPUT: cannot detect format for {path}; use --format or specify in config"
            )
        role = entry.get("role") or (ROLES.get(label, "reference") if options.infer else None)
        block_id = entry.get("block_id") or _unused_id(path, {i.block_id for i in found.values()})
        found[path] = Input(path, label, role, block_id)

    inputs = list(found.values())
    for number, i in enumerate([i for i in inputs if i.role == "primary"][1:], 2):
        i.role = f"primary-{number}"
    return inputs


def _path_from(iri: str) -> str:
    parts = urlsplit(iri)
    if parts.scheme != "file":
        return iri
    path = unquote(parts.path)
    return path[1:] if re.match(r"/[A-Za-z]:", path) else path


def _unused_id(path: str, taken: set[str]) -> str:
    base = f"{_slug(Path(path).stem)}-block"
    number, name = 1, base
    while name in taken:
        number += 1
        name = f"{base}-{number}"
    return name


def _load(inputs: list[Input], options) -> list[NewBlock]:
    blocks: list[NewBlock] = []
    for i in inputs:
        if options.verbose:
            log(f"[create] Loading: {i.path} ({i.label})")
        if i.label == "databook":
            for b in load_blocks(i.path).named:
                blocks.append(NewBlock(b.id, b.label, b.role or i.role, b.split()[1], b.all_meta, b.directives))
        else:
            blocks.append(NewBlock(i.block_id, i.label, i.role, read_file(i.path).rstrip()))
    ids = [b.id for b in blocks]
    twice = sorted({i for i in ids if ids.count(i) > 1})
    if twice:
        raise CommandError(f"E_DUPLICATE_ID: more than one input gives a block the id {', '.join(twice)}")
    return blocks


# --- The header -------------------------------------------------------------------------


def _header(blocks: list[NewBlock], inputs: list[Input], config: dict, options) -> dict:
    created = now_seconds()
    header: dict = {
        "id": None,
        "title": None,
        "type": "databook",
        "version": "1.0.0",
        "created": today(),
        "process": {
            "transformer": "databook create",
            "transformer_type": "script",
            "timestamp": created,
            "agent": {"name": "databook-cli", "iri": "https://w3id.org/databook/cli", "role": "orchestrator"},
            "inputs": [
                {
                    "iri": file_iri(i.path),
                    "role": i.role,
                    "block_id": i.block_id,
                    "description": f"Input file: {os.path.basename(i.path)}",
                }
                for i in inputs
                if i.label != "databook"
            ],
        },
        **_graph(blocks, options),
    }
    header = _merge(header, {k: v for k, v in config.items() if k not in ("inputs", "template", "plugins")})
    for pair in options.set:
        _set(header, pair)

    if options.id is not None:
        if not re.fullmatch(r'[^\s<>"{}|\\^`]+', options.id):
            raise CommandError(
                f"E_ID_INVALID: --id '{options.id}' cannot be used as an IRI; it is empty or has a space "
                'or one of <>"{}|\\^`'
            )
        if not re.match(r"[A-Za-z][A-Za-z0-9+.-]*:", options.id) and not options.quiet:
            warn(
                f"W_ID_NOT_IRI: --id '{options.id}' is not an absolute IRI, "
                f"e.g. https://example.org/databooks/{options.id}"
            )
        header["id"] = options.id
    if options.description is not None:
        header["description"] = options.description

    output = None if options.output in (None, "-") else options.output
    stem = re.sub(r"(\.databook)?\.md$", "", os.path.basename(output or ""), flags=re.IGNORECASE)
    if options.filepath:
        last = options.filepath.split("/")[-1]
        header["path"] = options.filepath
        if output and stem != last:
            warn(f"W_PATH_FILENAME_MISMATCH: output filename stem '{stem}' does not match path terminal '{last}'")
    elif output:
        # A path on this computer says nothing to anyone else, so only a relative one is kept.
        folder = "" if os.path.isabs(output) or ".." in Path(output).parts else os.path.dirname(output)
        header["path"] = "/".join([*Path(folder).parts, stem])

    title = options.title or header.get("title")
    if not header.get("id"):
        named = _slug(js_str(header.get("title") or "")) or _slug(js_str(header.get("path") or "").split("/")[-1])
        header["id"] = (
            f"https://w3id.org/databook/{named or 'untitled'}-{uuid.uuid4().hex[:8]}-v{js_str(header['version'])}"
        )
        if not options.quiet:
            warn(f"W_ID_GENERATED: no --id option provided; using generated ID (as an IRI): {header['id']}")
    if not title and inputs:
        stems = [Path(i.path).stem for i in inputs]
        title = stems[0][:1].upper() + stems[0][1:] if len(stems) == 1 else f"DataBook: {', '.join(stems)}"
    header["title"] = title or _capitals(re.sub(r"[-_]+", " ", js_str(header.get("path") or "").split("/")[-1])) or None

    clean = _without_nulls(header)
    return {k: clean[k] for k in [*(k for k in KEY_ORDER if k in clean), *(k for k in clean if k not in KEY_ORDER)]}


def _graph(blocks: list[NewBlock], options) -> dict:
    """The ``graph`` entry, with the triples counted, if there is any RDF."""
    if not any(b.label in COUNTED for b in blocks):
        return {}
    from ..convert import ConversionError, count, uses_rdf_12

    newer = any(b.label == "turtle12" for b in blocks)
    for b in blocks:
        if b.label not in COUNTED:
            continue
        try:
            b.counts = count(b.content, b.label)
            newer = newer or uses_rdf_12(b.content, b.label)
            if options.verbose:
                log(f"[create]   {b.id}: {b.counts[0]} triples, {b.counts[1]} subjects")
        except ConversionError as exc:
            if not options.quiet:
                warn(f"W_TRIPLE_COUNT_FAILED: could not count triples in '{b.id}': {exc}")
    counted = [b.counts for b in blocks if b.counts]
    graph = {
        "triple_count": sum(c[0] for c in counted),
        "subjects": sum(c[1] for c in counted),
        "rdf_version": "1.2" if newer else "1.1",
    }
    return {"graph": {**graph, "reification": True} if newer else graph}


def _merge(base: dict, over: dict) -> dict:
    out = dict(base)
    for key, value in over.items():
        if value is None:
            continue
        out[key] = _merge(out.get(key) or {}, value) if isinstance(value, dict) and _mergeable(out, key) else value
    return out


def _mergeable(holder: dict, key: str) -> bool:
    return key in holder and (holder[key] is None or isinstance(holder[key], dict))


def _set(header: dict, pair: str) -> None:
    path, equals, text = pair.partition("=")
    path, text = path.strip(), text.strip()
    if not equals:
        raise CommandError(f"E_SET_NEW_KEY: invalid --set value (no '='): {pair}")
    *parents, last = [int(p) if p.isdigit() else p for p in path.split(".")]
    holder: object = header
    try:
        for part in parents:
            holder = holder[part]  # type: ignore[index]
        current = holder[last]  # type: ignore[index]
    except (KeyError, IndexError, TypeError) as exc:
        raise CommandError(f"E_SET_NEW_KEY: --set path '{path}' creates a new key") from exc
    if isinstance(current, (dict, list)):
        raise CommandError(f"E_SET_PROTECTED: --set cannot replace object at '{path}'")
    holder[last] = _value(text)  # type: ignore[index]


def _value(text: str):
    if text in ("true", "false", "null"):
        return {"true": True, "false": False, "null": None}[text]
    if re.fullmatch(r"\d+(\.\d+)?", text):
        value = float(text)
        return int(text) if "." not in text else yamlio.number(value) if math.isfinite(value) else text
    return text


def _without_nulls(value):
    if isinstance(value, dict):
        return {k: _without_nulls(v) for k, v in value.items() if v is not None}
    if isinstance(value, list):
        return [_without_nulls(v) for v in value if v is not None]
    return value


# --- The document --------------------------------------------------------------------------


def _output_name(options, inputs: list[Input]) -> str | None:
    if options.output:
        return None if options.output == "-" else options.output
    if options.filepath:
        return f"{options.filepath.split('/')[-1]}.databook.md"
    if not inputs:
        return None
    return re.sub(r"(\.databook\.md|\.[^.]*)$", "", os.path.basename(inputs[0].path)) + ".databook.md"


def _default_template(blocks: list[NewBlock], header: dict, body: str | None) -> str:
    intro = (body or js_str(header.get("description") or "")).strip()
    lines = [f"# {js_str(header.get('title', 'DataBook'))}", "", *([intro, ""] if intro else [])]
    for b in blocks:
        name = _capitals(re.sub(r"-block$", "", b.id).replace("-", " "))
        lines += [f"## {name}{f' *({b.role})*' if b.role else ''}", ""]
        if b.counts:
            lines += [f"{b.counts[0]} triples, {b.counts[1]} distinct subjects.", ""]
        lines += [f"{{{{block:{b.id}}}}}", ""]
    return "\n".join(lines)


def _assemble(header: dict, blocks: list[NewBlock], template: str, body: str | None, quiet) -> str:
    everything = "\n\n".join(b.render() for b in blocks)
    by_id = {b.id: b for b in blocks}
    placed = False

    def fill(match: re.Match) -> str:
        nonlocal placed
        name = match[1]
        if name == "blocks":
            placed = True
            return everything
        if name.startswith("block:"):
            block = by_id.get(name[6:])
            placed = placed or block is not None
            return block.render() if block else f"<!-- block '{name[6:]}' not found -->"
        if name == "body":
            return body or ""
        value: object = header
        for part in name.split("."):
            value = value.get(part) if isinstance(value, dict) else None
        if value is None:
            if not quiet:
                warn(f"W_TEMPLATE_UNRESOLVED: {match[0]}")
            return match[0]
        return js_str(value)

    text = re.sub(r"\{\{(block:[^}]+|\w[\w.]*)\}\}", fill, template)
    if blocks and not placed:
        text = f"{text.rstrip()}\n\n{everything}"
    return f"{render_frontmatter(yamlio.dump(header, width=100, quote=chr(34)))}\n\n{text.rstrip()}\n"


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _capitals(text: str) -> str:
    return re.sub(r"\b\w", lambda m: m[0].upper(), text)
