"""databook convert: write a block in another format."""

from __future__ import annotations

from ..blocks import BlockDocument, read_blocks
from ..convert import (
    RDF_INPUTS,
    ConversionError,
    convert,
    label_for,
    resolve_format,
    targets_for,
)
from ..support import (
    CommandError,
    ending_newline,
    find_block,
    load_blocks,
    log,
    notice_older_forms,
    read_input,
    split_reference,
    warn,
    write_output,
)
from .extract import EXTENSIONS, output_name


def run(source: str | None, options) -> None:
    if not options.to and not options.list:
        raise CommandError("--to <format> is required")
    path, named = split_reference(source)
    block_id = named or options.block_id
    book: BlockDocument | None = None

    if path and path != "-":
        book = load_blocks(path)
    else:
        content, label = read_input("-"), options.from_
        if not label:
            book = read_blocks(content)
            if book is None or not book.named:
                raise CommandError(
                    "--from <format> is required when reading raw content from stdin (e.g. --from turtle)\n"
                    "  If piping a DataBook, omit --from and the block will be auto-detected"
                )
            notice_older_forms("stdin", book.older_forms)

    if book:
        if options.list:
            if not book.named:
                warn("no named blocks found")
            for b in book.named:
                print(f"{b.id}\t{b.label} → {', '.join(targets_for(b.label)) or '(not convertible)'}")
            return
        if not block_id:
            if len(book.named) != 1:
                raise CommandError(
                    f"--block-id required (available: {', '.join(b.id for b in book.named) or 'none'})\n"
                    f"  Or use fragment syntax: databook convert {path or 'FILE'}#<block-id>"
                )
            block_id = book.named[0].id
            if not options.quiet:
                log(f"info: single named block — converting '{block_id}'")
        block = find_block(book, block_id)
        content, label = block.payload, options.from_ or block.label
    elif options.list:
        raise CommandError("--list needs a DataBook, and --from says that this is not one")

    try:
        target = resolve_format(options.to)
        targets = targets_for(label)
        if not targets:
            known = ", ".join([*RDF_INPUTS, "sparql-results"])
            raise ConversionError(f"input format '{label}' is not convertible.\n  Convertible formats: {known}")
        if target not in targets:
            raise ConversionError(
                f"cannot convert '{label}' to '{target}'.\n  Valid targets for '{label}': {', '.join(targets)}"
            )
        if not options.quiet:
            log(f"[convert] '{block_id or 'stdin'}': {label} → {target}")
        result = convert(content, label, target)
    except ConversionError as exc:
        raise CommandError(str(exc)) from exc
    if result.lossy and not options.quiet:
        warn(f"conversion to '{target}' is lossy — not all RDF information is preserved")

    extension = {"ntriples": ".nt", "xml-rdf": ".rdf", "tsv": ".tsv"}.get(target) or EXTENSIONS.get(
        label_for(target), ""
    )
    output = output_name(options.output, block_id or "output", extension)
    if write_output(output, ending_newline(result.content), options.encoding) and not options.quiet:
        log(f"[convert] written to: {output}")
