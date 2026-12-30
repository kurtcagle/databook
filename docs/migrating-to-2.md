# Moving to version 2

**Your files need no change.** Version 2 reads every DataBook that version 1 reads, and every command and option still works. This page lists what does behave differently, with the changes most likely to affect a script or a service first.

## Check these first

### `push` and `clear` end with other codes

| What happened | Version 1.5 | Version 2 |
| --- | --- | --- |
| The server can't be reached | 2 | 4 |
| The server refuses access (401 or 403) | 2 | 3 |

These are the codes that the documentation always gave. Look for scripts that test for `2`.

### `push` and `clear` stop when they don't know the address

Version 1.5 went to `http://localhost:3030/ds` when it could not work out where to load graphs from `--endpoint`. Version 2 stops and says so. Fuseki, GraphDB and RDF4J addresses are recognised. For any other store, give `--gsp-endpoint`.

### HolonBridge leaves marked blocks alone

This comes with the HolonBridge release that uses version 2 of the library. A block marked `mode=printed`, `mode=hidden` or `mode=reference` no longer lands as data through `create_holon`, `create_message`, `/ingest` or `databook land`. If nothing is left to land, the answer is a 400 that says why.

To find your marked RDF blocks:

```bash
grep -rnE --include='*.md' -A1 'mode=(printed|hidden|reference)' . | grep -E '```(turtle|json-ld)'
```

If a block in that list is real data, take the marking off. `push` still sends marked blocks, as before.

The same release refuses a named block that is empty. With `mode=replace`, it would have emptied the graph.

### Commands write block ids above the fence

Version 1.5 wrote them inside the fence in some commands. Version 2 always writes this:

````markdown
<!-- databook:id: my-block -->
```turtle
…
```
````

Every CLI since 19 May 2026 reads it, and so does every version of HolonBridge's document reader. A copy of the CLI from between 25 April and 18 May 2026 does not. Update it, or set `DATABOOK_BLOCK_STYLE=inline` on the newer side while both are in use.

## Older documents

| Older form | Still read | Still written |
| --- | --- | --- |
| Header in `<script language="application/yaml">` | yes, in full | no |
| Block ids and other annotations inside the fence | yes, in full | no, except with `DATABOOK_BLOCK_STYLE=inline` |

You will see `W_OLDER_FORM` once for each such file, on stderr. `--quiet` hides it.

**How long they stay readable:** for all of version 2. A later version can drop one only after at least a year's notice, in the change log and in the warning itself.

Converting is up to you. It is worth doing for files that others read, because their tools may not know the older forms:

```bash
databook migrate docs/*.databook.md --check     # which files are in an older form
databook migrate docs/*.databook.md --dry-run   # what would change
databook migrate docs/*.databook.md
```

`migrate` changes the form and nothing else. Each result is read back and compared before it is saved.

> **One thing it does not fix.** If there is a blank line between a block's annotations and its fence, `head`, `extract` and `push` find the block's id, but `to-rdf`, `store`, `format` and HolonBridge see a block without one. Remove the blank line.

## New and renamed commands

| Version 1 | Version 2 | |
| --- | --- | --- |
| `ingest` | `from-markdown` | The old name works too. "Ingest" means something else in HolonBridge |

Ten commands are new: `format`, `migrate`, `to-rdf`, `from-rdf`, `query`, `view`, `store`, `render`, `sequence` and `land`. [The list](commands/README.md) says what each does.

## Smaller differences

- **Samples.** `push` leaves out blocks that a document shows inside a longer fence, and says which. Name one with `--block-id` to send it.
- **More blocks are found.** Blocks with an id in tilde fences, longer fences, or fences with attributes such as `turtle title=x` used to be skipped.
- **Warnings.** `process` and `transform` warn with `W_NOT_CLOSED` that a query or stylesheet can read other files or use the network. `--closed` refuses that, and `--quiet` hides the warning.
- **`--output -`** is the terminal. It used to write a file called `-`.
- **`convert`** refuses to turn named graphs into a format that can't hold them. It used to lose them.
- **Authors.** No command writes a person's name as author any more, unless the source document has one.
- **Header IRIs.** Entries inside `process`, such as an input, are now `<id>#process-inputs-0`. They had two `#` and could not be read back. If you query the `#meta` graphs that `push` wrote, push those documents again.
- **HolonBridge duplicates.** A document in an older form, or with Windows line endings, gets a new payload hash. The next copy sent counts as new once.
- **HolonBridge storage.** A document that was stored without its ids, because they were inside the fence, needs storing again to get them.

## If you use a copy of the repository

- The Node.js CLI is in `js/`. `bin/databook.js` at the top still runs it. `implementations/js/` is gone, so a link made from there has to be made again: run `npm link` in the top folder.
- The specification is in `spec/`, the skill in `skill/`, and the Chrome viewer in `viewer/`. Point Chrome at `viewer/` if you load the viewer from your copy.
- Code that imports `js/lib/parser.js` still works. New code should use the library: `import { parse } from 'databook-cli'`.

## If you use the DataBook skill

Install the new copy yourself. See [`skill/README.md`](../skill/README.md).
