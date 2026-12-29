"""databook extract: print the content of one block, or list the blocks."""

from __future__ import annotations

from pathlib import Path

from ..blocks import Block, annotation_lines
from ..support import (
    CommandError,
    ending_newline,
    find_block,
    load_blocks,
    log,
    read_input,
    render_block,
    split_reference,
    warn,
    write_output,
)

EXTENSIONS = {
    "turtle": ".ttl", "turtle12": ".ttl", "ntriples": ".nt", "trig": ".trig", "json-ld": ".jsonld",
    "shacl": ".shacl.ttl", "sparql": ".sparql", "sparql-update": ".ru", "sparql-results": ".srj",
    "manifest": ".ttl", "processor-registry": ".ttl", "transformer-library": ".ttl", "json": ".json",
    "yaml": ".yaml", "xml": ".xml", "csv": ".csv", "xslt": ".xsl", "xquery": ".xq", "prompt": ".txt",
    "markdown": ".md",
}  # fmt: skip
TYPES = {
    "turtle": "text/turtle", "turtle12": "text/turtle", "trig": "application/trig",
    "json-ld": "application/ld+json", "shacl": "text/turtle", "sparql": "application/sparql-query",
    "sparql-update": "application/sparql-update", "sparql-results": "application/sparql-results+json",
    "json": "application/json", "yaml": "application/yaml", "xml": "application/xml", "csv": "text/csv",
}  # fmt: skip


def run(source: str | None, options) -> None:
    path, named = split_reference(source)
    block_id = named or options.block_id
    piped = not path or path == "-"
    book = load_blocks("stdin" if piped else path, read_input(path))

    if options.list:
        if not book.named:
            warn("no named blocks found (no <!-- databook:id: --> comments)")
        for b in book.named:
            print(f"{b.id}\t{b.label}  →  {EXTENSIONS.get(b.label, '(no ext)')}{f'  [{b.role}]' if b.role else ''}")
        return

    if not block_id:
        if len(book.named) != 1:
            raise CommandError(
                "--block-id is required when document has multiple named blocks.\n"
                f"  Available: {', '.join(b.id for b in book.named) or '(none)'}\n"
                f"  Or use fragment syntax: databook extract {path or 'FILE'}#<block-id>"
            )
        block_id = book.named[0].id
        if not options.quiet:
            log(f"info: single named block — extracting '{block_id}'")
    block = find_block(book, block_id)

    # With --fence the annotations go above the fence, not into the content.
    content = _annotated(block) if options.with_metadata and not options.fence else block.payload
    if not options.quiet:
        type_ = TYPES.get(block.label, block.label)
        log(f"[extract] '{block_id}'  label={block.label}  mime={type_}  lines={block.line_count}")
    if options.type and block.label in TYPES:
        log(f"Content-Type: {TYPES[block.label]}")

    label = block.label
    if options.to:
        content, label = _convert(content, label, options)
    if options.fence:
        kept = {"meta": block.all_meta, "directives": block.directives} if options.with_metadata else {}
        text = render_block(id=block_id, label=label, content=content.rstrip(), **kept) + "\n"
    else:
        text = ending_newline(content)
    target = output_name(options.output, block_id, EXTENSIONS.get(label, ""))
    if write_output(target, text, options.encoding) and not options.quiet:
        log(f"[extract] written to: {target}")


def _convert(content: str, label: str, options) -> tuple[str, str]:
    from ..convert import ConversionError, convert, resolve_format

    try:
        target = resolve_format(options.to)
        result = convert(content, label, target)
    except ConversionError as exc:
        raise CommandError(str(exc)) from exc
    if not options.quiet:
        if result.lossy:
            warn(f"conversion to '{target}' is lossy")
        log(f"[extract] converted: {label} → {target}")
    return result.content, result.label


def _annotated(block: Block) -> str:
    """The block's annotation lines and source, wherever the annotations stand."""
    if block.start == block.open:
        return block.content
    return "\n".join([*annotation_lines(block.all_meta), block.split()[1]])


def output_name(output: str | None, stem: str, extension: str) -> str | None:
    """``.`` names the file after the block; a name without an extension is given one."""
    if not output or output == "-":
        return None
    if output == ".":
        return stem + (extension or ".txt")
    return output if Path(output).suffix else output + extension
