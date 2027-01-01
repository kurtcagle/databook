# The shared test set

Every implementation in this repository reads these files and must give the
same answers. HolonBridge's document reader (`holonbridge/databook_rdf.py`) is
the reference for reading a document and describing it in RDF. CLI version
1.5.0 is the reference for what today's commands print.

## `documents/`

For each `NAME.databook.md`:

| File | Holds |
|---|---|
| `NAME.json` | the frontmatter as written, and each piece of prose and each block in order, or `{"error": CODE}` for a document that must be refused |
| `NAME.canonical.md` | the canonical form, which must read the same and must not change when it is written again |
| `NAME.nt` | the RDF description, as sorted N-Triples. The list cells are `_:c0`, `_:c1` and so on, in list order |

A block's `meta` drops the `databook:` prefix from a key and keeps any other.
Compare keys without regard to order. The canonical form fixes the order.

The codes are `bad-frontmatter`, `duplicate-id` and `unterminated-fence`.

The three `older-*` documents use the older forms, with a `<script>` element
around the frontmatter or annotations inside the fence. Those forms stay
readable for all of version 2. The HolonBridge that gave the answers didn't read
them in full, so `NAME.current.databook.md` holds the same document written by hand in the current form,
and the answers come from that.

To build the answers again, with `rdflib` and `PyYAML` installed:

```sh
python3 conformance/build_expected.py ../holon-bridge-python
python3 conformance/build_expected.py ../holon-bridge-python --check   # writes nothing
```

The answers here come from HolonBridge at commit `fb31f4d`, the last one with a reader
of its own. Later versions use this repository's Python library, so check out that commit
to build them: a newer one would compare the library with itself.

## `graphs/`

`invalid/` holds descriptions that break the model in one way each, such as a
sequence that loops. A reader must refuse all of them, and
`schema/databook-document.shacl.ttl` must report all of them. `valid/base.nt` is
the graph they were made from.

## `commands/`

`labels.json` has Turtle and TriG with the label and the `graph.rdf_version` that a
result in it gets. `pushed.json` has the line that `push` ends with.
`contexts.json` has headers with a `@context` of their own: the triples it adds to those
that shapes give, as N-Triples whose blank nodes can have other names, the warnings, and
the fields that neither a shape nor the context says anything about.

`cases.json` is a list of commands to run in a copy of `commands/input/`, with the
exit code, the output and any file each one writes. A dry run also has what it
says on stderr, without `W_OLDER_FORM` notes. A case with no
`since` was recorded from 1.5.0. Where its output has changed since on purpose,
`changed` has the 1.5.0 output and the reason. A case with `since` is for a command
or option that came later. With `"compare": "graph"`, compare the output as RDF and
not as text. Nothing here needs a network or a server.

## `header-fields.json`

Shapes for header fields, and what they give for a header. Each case has one or more
shapes graphs as lines of Turtle, added to the core shapes in that order, and then:

| Key | Holds |
|---|---|
| `added` | the full path of each field that each graph adds |
| `warnings` | what the graphs give to warn about |
| `triples` | the triples of `header` for the subject `urn:d`, without the document's type. A value is its text or its IRI |
| `undescribed` | what in `header` has no shape |

## `older-forms/` and `read-by-1.5.0.json`

DataBooks written before the current form, and what 1.5.0 read from each. An
implementation must read at least as much. Leave the files in their old form.
