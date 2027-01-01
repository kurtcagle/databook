# DataBook Changelog

All notable changes to the DataBook format specification and reference CLI are documented here.

## [Unreleased]

- **Added:** `push` also writes the triples that a header's own `@context` gives its fields,
  beside the ones from the shapes. Nothing that it wrote before changes. Fields that the
  context covers are no longer in `W_HEADER_NO_SHAPE`, and `W_HEADER_CONTEXT` says when a
  context can't be used, such as one that is only an address.
  [Header fields as RDF](docs/header-fields.md#a-context-in-the-header) has the rules.
- **Added:** `push` says in one line what it sent and where, on stderr. `--quiet` leaves
  it out, and so do `--verbose` and `--dry-run`, which have a fuller account.
- **Fixed:** `pull`, `sparql` and `describe` gave the label `turtle` to Turtle that only an
  RDF 1.2 reader can read. It's `turtle12` now, and `graph.rdf_version` is `1.2`.
- **Fixed:** `validate` didn't find Jena through `JENA_HOME` on Windows, where the command
  is `bat\shacl.bat`. In Node.js it didn't find one on the `PATH` either.
- **Fixed:** in Node.js, `validate` said `CONFORMS` when the SHACL engine wrote an error
  and no report, but gave no error code. Now both CLIs end with 3 and show the error.
- **Fixed:** `process` put the error text of such a tool in its output as a Turtle block.
  Now it stops with `E_PROC_NO_RESULT` and writes nothing. `convert` to RDF/XML checks
  what Jena wrote in the same way.

## [2.1.0] — 2026-12-31

The [release notes](docs/releases/2.1.0.md) start with what changes for people on 2.0.1.

- **Added:** header fields of your own as RDF. A property shape ties a field to a
  predicate, with its name in `sh:codeIdentifier`. The shapes can come from a
  profile or from the DataBook's own `shacl` blocks, as well as the core ones.
  `push`, `validate --header` and `to-rdf --header` use them.
  In a shape that `sh:node` leads to, a plain name such as `status` is the field
  inside that mapping, as in the SHACL 1.2 draft. A whole path such as `review.status`
  works too.
  [Header fields as RDF](docs/header-fields.md) has the rules, and
  `examples/header-fields.databook.md` is an example.
- **Added:** `to-rdf --header` writes each header field as a triple. Without it, the
  output is as before. The libraries have a `header` option, and the MCP server's
  `write_databook_as_rdf` has one too.
- **Added:** `--fetch-profiles` for `push` and `to-rdf`, to read a profile that does not
  come with DataBook from its web address.
- **Added:** `push`, `validate --header` and `to-rdf --header` name in a warning each
  header field that no shape describes.
- **Added:** `databook:generated` and `databook:path`, for two header fields that had no
  predicate. The header shapes are now 2.0.0-alpha.4.
- **Added:** an `sh:description` on each of the 56 header shapes, which says what the
  value means. `sh:intent` has the rules that no constraint checks, and
  `sh:agentInstruction` says what an AI agent should do with a field.
- **Added:** the MCP server leaves `sh:agentInstruction` out of a validation report, and
  says that it did. Those texts are from whoever wrote the shapes.
- **Added:** `databook profile` shows the shapes that a header has to follow, each part
  with its origin: the core, a profile or the DataBook itself. `-f json` lists the fields,
  each by its whole path.
  The MCP server has the same in `show_header_fields`.
- **Added:** `databook profile --include` puts a copy of a profile's shapes in the
  DataBook, with its address, version and checksum, and `--update` brings it up to date.
  A copy is used in place of the profile, also without a network. Its two block
  annotations, `databook:profile` and `databook:sha256`, are open until the group has
  agreed on them. `push` in 2.0.1 and earlier sends a copy to the store as data.
- **Changed:** `validate --header` also checks the header against the DataBook's own
  shapes for it. `--no-profiles` leaves those out as well.
- **Fixed:** in the header's triples, a list where one value is expected gives a value
  for each item, and was one text with commas. A mapping under a plain field is left out
  with a warning, and was `[object Object]` in Node.js. `reification: no`, `off` or
  `"false"` is false, and was true.

## [2.0.1] — 2026-12-31

The [release notes](docs/releases/2.0.1.md) say who the first fix affects.

- **Added:** `examples/harbour-weather.databook.md`, which has a block for every
  display of `databook view`, and says what to look for in each.
- **Added:** how to install the Python version on Android, in the
  [installation guide](docs/installation.md#android).
- **Fixed:** `to-rdf --payloads` puts each block's data in the graph that its
  `databook:graph` names, or else in `<document>#<id>`, as the documentation says and as
  `push` and `query` do. It used `<document>#<id>/graph` for every block. The libraries
  still do, unless `graph_for` (Python) or `graphFor` (JavaScript) names another.
- **Fixed:** `view` cut off a Markdown table taller than 32 rem, on screen and in print,
  and a tall tree of JSON or YAML in print (#19).

## [2.0.0] — 2026-12-30

The first release on npm, as `databook-rdf`, and on PyPI, as `databook`. The
[release notes](docs/releases/2.0.0.md) are shorter than this list, and start with what
affects scripts and services.

### Specification and documentation

- **Changed:** `spec/SPEC.md` is now a draft of version 2.0. It follows the Holon
  Community Group's recommended specification of 19 December 2026, which is the
  normative text, and marks what the group has not settled. New in it: the
  document model (a whole DataBook as RDF and back), identity and sequence, storing
  and landing, the rules for recognising a fence, and how long the older forms
  stay readable. Its own changelog has the details.
- **Changed:** it takes in the amendments of 20 October: the header graph, the
  block header above the fence, directives and the closed set of modes.
- **Added:** `schema/databook-header.context.jsonld`, a JSON-LD context for the
  header. `js/scripts/generate-context.mjs` writes it from the shapes, and a test
  compares it with what the CLI gives for every DataBook here.
- **Changed:** the primer (1.4.0) has a section on what version 2 adds. The
  property reference (1.1.0) gives the vocabularies that the tools write.
- **Added:** guides to [moving to version 2](docs/migrating-to-2.md),
  [installation](docs/installation.md) of both CLIs,
  [configuration](docs/configuration.md), [web pages](docs/web-apps.md), with a
  working example in `examples/web/`, and [the MCP server](docs/mcp-server.md).
  `docs/README.md` leads to all of them.
- **Fixed:** the pages of the 23 commands from version 1 were checked against both
  CLIs, and 21 of them corrected.
- **Changed:** the DataBook skill is at version 2.0. It writes block ids above the
  fence, uses the tools where they are there, and is shorter. Install the new copy
  yourself.
- **Fixed:** examples: four had no input in their process stamp, and three had a
  query or an instruction that did not work.
- **Added:** a test that follows every link in the documentation and parses its
  examples.

### Faults found while checking the documentation

- **Fixed:** `index --repair` could remove the record of a DataBook that was still
  in the triplestore. It now removes a record only if neither the graph it names
  nor any graph of the DataBook's own is left. **Versions up to 1.5.0 have this
  fault**, so use `--dry-run` there first.
- **Fixed:** `push` recorded `graph.named_graph` in the index even if the data went
  elsewhere, and a description with a line break stopped the record being written.
- **Fixed:** `index --rebuild` found nothing that was pushed since August 2026. It
  reads the `#meta` graphs of every version, and keeps a record's path.
- **Changed:** `push` puts a block in the graph that its `databook:graph` names.
  It used to ignore that line. [What to check](docs/migrating-to-2.md#push-follows-databookgraph).
- **Fixed:** `clear` and `delete` look in the graphs that `push` writes, for blocks
  with no id and for a named graph with several blocks too. They leave a graph that
  other documents may share, and say so.
- **Fixed:** `push` refused two unnamed SPARQL Update blocks.
- **Fixed:** exit codes: 4 when a server or the API can't be reached and 3 when
  access is refused, in `list`, `index`, `delete`, `clear --all` and `prompt`; 2 for
  a command line that does not parse, which was 1.
- **Fixed:** `process` runs only the stages that `--pipeline` needs, and uses
  `--source-block`, `--config`, `--set` and `--force`.
- **Fixed:** `create` knows `x.manifest.ttl` and `x.sparql.rq`, refuses two blocks
  with one id, names the right file in a dry run, and keeps an absolute path out of
  the document.
- **Fixed:** `fetch` in the Node.js CLI uses `--server`, and `--format` converts the
  block. In Python, `--wrap` keeps every annotation and directive.
- **Fixed:** `validate` in the Node.js CLI put pySHACL's plain text in a Turtle block,
  and Turtle in a JSON-LD one.
- **Fixed:** `auth_env` works under `[servers]` in the Node.js CLI.
- **Fixed:** `shacl2sparql` gives the nodes that conform to a shape, as a SHACL
  processor would judge them, for logical constraints, several targets, `sh:closed`
  and the rest. It warns about each constraint that it leaves out.
- **Changed:** names from particular projects are gone from the help, the
  documentation and the test files.

### Repository

The repository now has room for more than one implementation. No command or
option changes.

- **Changed:** the CLI is in `js/`. `bin/databook.js` at the top still runs it,
  so a clone set up with `npm install` and `npm link` works as before. The
  copy that was in `implementations/js/` is gone, so a link made from there has
  to be made again from the top folder.
- **Changed:** the specification documents are in `spec/`, the Chrome viewer is
  in `viewer/`, and the skill is in `skill/`. The five documents that moved
  from the top folder leave a pointer behind. Chrome needs to be pointed at
  `viewer/` if it loads the viewer from a clone.
- **Added:** `LICENSE`, Apache 2.0, for the software, the shapes, the command
  list and the test set. `LICENSE-docs.md` covers the prose, CC BY 4.0.
- **Added:** `contract/commands.yaml`, the list of commands, options and exit
  codes that each CLI follows. The option tables in `docs/commands/` are
  written from it, and a test compares it with the CLI. `list`, `delete`
  and `index` now have pages.
- **Added:** `conformance/`, a test set for every implementation, with answers
  from HolonBridge's document reader and from version 1.5.0 of the CLI.
- **Added:** `schema/databook-document.shacl.ttl`, draft shapes for the RDF
  description of a whole DataBook.
- **Removed:** duplicate parser copies, old processor files, a patch folder
  and generated samples from the top folder.

### Node.js version 2

- **Added:** `format`, `migrate`, `to-rdf`, `from-rdf`, `query`, `view`,
  `store`, `render`, `sequence` and `land`, the same as in the Python CLI.
  Both CLIs run the same test cases for them.
- **Added:** `from-markdown`, the new name for `ingest`. The old name works too.
- **Added:** a JavaScript library for whole documents and their RDF, in
  `js/lib/core/`. `web/databook.mjs` is the same in one file for web pages.
- **Added:** the page of `databook view`, for both CLIs. It shows each kind of
  block in its own way, runs the document's queries on its own data, and
  loads nothing. The header is hidden at first.
- **Added:** `process --closed` and `transform --closed`, which refuse what
  could read other files or use the network. Without it, both commands now
  warn that they can (`W_NOT_CLOSED`; `--quiet` hides it).
- **Changed:** the Chrome viewer reads documents with the library, so it shows
  older forms, longer fences and full Markdown.
- **Changed:** no command names a person as author any more. `sparql`,
  `describe`, `pull` and `validate` keep the authors of the source document.
- **Changed:** N3.js 2 and Oxigraph 0.5.
- **Fixed:** `sparql --graph` had no effect, and `--format markdown` gave JSON.
- **Fixed:** `--output -` wrote a file called `-`. It is the terminal now. A
  file that is overwritten keeps its permissions, and a link stays a link.
- **Fixed:** `convert` lost named graphs without saying so and dropped
  declared prefixes. It now refuses the first and keeps the second.
- **Fixed:** `push` and `clear` ended with 2 when the server was away or
  refused access. They end with 4 and 3, as the exit codes say, in both CLIs.
- **Fixed:** `ingest` could give two blocks one id, replaced annotations that
  were there, and ignored `--version`.
- **Fixed:** `fetch --no-cache` and `create --no-infer` had no effect.
- **Fixed:** `pull` and `delete` ignored a server's `gsp` address.
- **Fixed:** `head --set` put prose that stands above an older header before
  the new one, where nothing reads it as a header.

### Python

- **Added:** `python/`, a Python library and CLI. It has every command that the
  contract gives to Python: 17 of today's 22, with the same options, output
  and exit codes, and ten that are new in version 2 (`format`, `migrate`,
  `to-rdf`, `from-rdf`, `query`, `view`, `store`, `render`, `sequence` and
  `land`). It reads the older forms in full.
- **Added:** `from-markdown`, the new name for `ingest`, in the Python CLI. The
  old name works too.
- **Added:** `databook-mcp`, an MCP server with ten tools for the DataBook files
  in one folder. It runs on your own computer, stores nothing in a dataset, and
  opens nothing outside the folder. See [its section](docs/mcp-server.md).

### Both

- **Fixed:** a text that ends in three quotes came back from Turtle with a
  backslash in it.
- **Fixed:** `validate --header`: a part of a part of the header, such as an entry
  in `process.inputs`, had an IRI with two `#`, so a report about one could not be
  read. It is now `<id>#process-inputs-0`. `push` sends the same IRIs.

### CLI

Every form that 1.5.0 reads is still read in full, and existing commands and
options still work. What changes is the form in which the CLI writes.

- **Changed:** every command writes block ids above the fence, under plain
  `---` frontmatter, the form HolonBridge's document reader needs. `create`,
  `describe`, `extract --fence`, `fetch --wrap`, `process`, `pull`, `sparql`
  and `validate` wrote them inside the fence, and `process` and `pull` still
  wrapped frontmatter in a `<script>` element. Every CLI since 19 May 2026
  reads ids above the fence. For an exchange with an older copy, set
  `DATABOOK_BLOCK_STYLE=inline`.
- **Added:** a note on stderr, once per file, when a DataBook uses an older
  form (`W_OLDER_FORM`). `--quiet` silences it.
- **Added:** `js/scripts/modernise.mjs` rewrites a DataBook in the current form,
  after checking that it reads the same. Optional. `examples/` and the
  samples in the repository root have been through it. The files in `test/`
  keep the older forms on purpose.
- **Added:** `js/lib/core/`, the reader and writer without Node dependencies, so
  that a web page can use the same code. `js/lib/parser.js` keeps its exports.
- **Added:** `create --id` and `--description`, and a clearer
  `W_ID_GENERATED` warning (#5).
- **Fixed:** `push` and `clear` fell back to `http://localhost:3030/ds` when
  they could not derive a graph store address from `--endpoint`. They now
  stop and say so. GraphDB and RDF4J repository addresses work, with or
  without `/statements`, in every command that takes `--endpoint` (#4).
- **Fixed:** `head` warned about missing block roles in documents that give
  no roles at all. The warning now names the blocks (#3).
- **Fixed:** `file:` IRIs are percent-encoded, so a path with a space gives a
  valid IRI (#6).
- **Fixed:** blocks in tilde fences, longer fences, unlabelled fences and
  fences with attributes were skipped. They are read when they have an id.
- **Changed:** `push` no longer loads sample blocks that a document shows
  inside a longer, unnamed fence. It says which it left out, and pushes one
  if it is named with `--block-id`. `head` and `extract` still list them.
- **Fixed:** `insert --force`, `drop` and `transform` missed blocks whose
  annotations include a directive or a profile prefix, or left those lines
  behind. `insert --force` keeps the block's other annotations.
- **Fixed:** `create` from an existing DataBook dropped directives and
  annotations above the fence, and `{{blocks}}` in a template became `null`.
- **Fixed:** `pull --id`, `--replace-block` and `--output` were accepted and
  ignored. `prompt --patch-block` failed on any existing block. `process -P`
  failed on any stage whose id is an IRI.
- **Fixed:** content that contains a code fence no longer ends its own block
  when written.

---

## [1.5.0] — 2026-09-07

Folds in everything below into one release: the v1.2 directive-parsing
fix, the `databook:` header namespace re-home, the `mode`/`display_only`
reconciliation, and the `profiles[]` / comment-key-prefix / `typeToken`
work -- see each section for full detail. `package.json`'s version and
`bin/databook.js`'s two independent version declarations (its header
comment and its `.version()` call) had drifted out of sync with each
other for several releases before this one (`package.json` sat at 1.2.0
while `bin/databook.js` reported 1.4.2); this release reconciles all
three to 1.5.0. `scripts/check-version-consistency.mjs` checks the three
declarations agree and enforces this 1.5.0 floor; `.github/workflows/
version-consistency.yml` now runs it automatically on every push, every
pull request, and on demand -- it checks and fails only, never
auto-commits a fix, so a disagreement is always a visible, human-reviewed
decision about which value is right.

### CLI

- **Fixed:** `lib/parser.js` now recognises v1.2 block directive lines
  (`<!-- mode=printed -->`, `<!-- mode=executed endpoint=<iri> cache=true -->`)
  in the pre-fence comment zone and collects them into a new `directives`
  map on each block (with `mode` as a convenience field). Previously the
  backward walk that gathers `databook:` annotations stopped at the first
  non-annotation line, so any block whose zone ended in a directive — the
  conventional ordering — lost its `databook:id` and all other pre-fence
  metadata. Run against the DataBook Specification Primer, the old parser
  returned 18 of 19 blocks as anonymous; the new one returns none.
  Directive lines *inside* a fence remain payload, as specified. No change
  to how any existing fixture parses. Added `parseDirectiveLine()`.
- **Added:** `test/directives.databook.md` fixture and
  `test/parser-directives.test.mjs`; `npm test` now runs `node --test`
  before the smoke check. Set `PRIMER=<path>` to also assert the primer
  parses cleanly.
- `implementations/js/lib/parser.js` synced with the root parser (it had
  been behind since the pre-fence annotation work in April).

### Header namespace re-homed (databook:)

- **Changed:** the `databook:` header-projection namespace moves from
  `https://w3id.org/holon/databook#` to `https://w3id.org/databook/header#`
  (module version 2.0.0-alpha.1 → 2.0.0-alpha.2). The header projection is
  what every DataBook does regardless of architecture, so it belongs to
  DataBook core rather than under `holon/`; see the DataBook Specification
  Primer §4 for the profile model this is part of, and §4.5 specifically
  for the re-home argument. `owl:priorVersion` on the shapes graph subject
  now carries both this and the original ontologist.io draft it superseded
  on 2026-08-24. No property shape, cardinality, `sh:codeIdentifier`, or
  constraint changed — only the namespace.
- **Fixed:** `lib/reify.js` no longer hard-codes the namespace. A new
  `getDatabookNamespace()` reads it from the bundled shapes file's own
  `sh:declare` table (parsed once, cached with the rest of the shapes
  index), so a future re-home is a one-file edit to
  `schema/holon-databook-header.shacl.ttl`, not a code change.
  `commands/list.js`'s legacy catalogue query is now built at call time
  (`buildLegacyListQuery()`) from the same source, replacing the
  module-level `LEGACY_LIST_QUERY` constant.
- **Added:** `migrations/2026-09-07-header-namespace-rehome.sparql` for
  anyone with data already pushed under the old namespace — rewrites all
  44 predicates and 9 classes this module defines, across both named
  graphs and the default graph, idempotently. Generated mechanically from
  the shapes index rather than hand-typed, and verified both against
  rdflib (in-memory, named + default graph) and against a real Apache
  Jena 6.2.0 TDB2 store via `tdb2.tdbupdate`: 11 triples in, 11 out, zero
  residual old-namespace triples in either check.
- `implementations/js/lib/reify.js` and
  `implementations/js/schema/holon-databook-header.shacl.ttl` synced with
  root.

### `mode` reconciled with `display_only`

- **Fixed:** the parser's pre-existing `display_only` field — which
  `commands/create.js` reads when folding an existing DataBook's blocks
  into a new one, and which `commands/head.js` reports — now also treats
  a block's `mode` (`printed`, `hidden`, or `reference`) as display-only,
  matching what those three mode values have always meant in the spec.
  `mode=executed` and `mode=rendered` do not force display-only; a
  rendered or executed block's payload status is governed by its fence
  label exactly as before. The pre-existing `databook:display-only: true`
  key is unchanged and still works standalone — this is additive, not a
  replacement. New exported `MODE_DISPLAY_ONLY_VALUES` set in
  `lib/parser.js`.
- **Correction to the note below:** on inspection, `push` and `process`
  turned out not to consult `display_only` at all — `push` filters
  purely by fence label (`PUSHABLE_LABELS`), and `process` runs an
  unrelated `processor-registry`/`build:` DAG pipeline with no `mode`
  awareness. The actual (and only) consumer of `display_only` from
  `lib/parser.js` is `commands/create.js`'s "merge an existing DataBook"
  path; `commands/ingest.js`'s similarly-named display-only concept is a
  self-contained classification over plain Markdown input, unrelated to
  this field, and is out of scope here.
- **Added:** `test/mode-display-only.databook.md` fixture (one block per
  `mode` value, plus the legacy-key and label-only cases) and
  `test/parser-display-only.test.mjs`; both copied to
  `implementations/js/test/`. No regressions across the 16 pre-existing
  fixtures.

### Profile model: `profiles[]`, prefixed comment keys, `typeToken` (S4, S16 items 3/4/6/14)

- **Added:** `lib/profiles.js` resolves a frontmatter `profiles[]` IRI to
  its registered comment-key prefixes and any additional SHACL shapes it
  declares. Bundled registry (`schema/profiles/index.json`) is tried
  first — fully offline, deterministic in CI — with a live HTTP fetch as
  fallback unless `offline` is set. An unresolvable profile is never a
  hard error: per SPEC §15.2's own contract, it is a warning and
  validation proceeds against core alone. Two bundled stub profiles ship
  as fixtures: `holon.profile.databook.md` (registers the `holon:`
  prefix; no shapes yet — an explicit placeholder for the real
  publication, primer §16 item 15) and `encryption.profile.databook.md`
  (no prefix, no shapes — the "profile with nothing to add but a
  documented convention" case, since SPEC §13's encryption profile is
  procedural, not SHACL-based).
- **Added:** `databook validate --header` — validates a DataBook's own
  frontmatter (projected via `frontmatterToTurtle()`) against the
  bundled header shapes plus any profiles declared in `profiles[]`,
  instead of a domain data block against `--shapes`. `--no-profiles`
  skips profile resolution; `--offline-profiles` restricts it to the
  bundled registry. Warns (does not fail) on an unresolvable profile or a
  comment-key prefix no declared profile registers. Verified end to end
  against a real Jena SHACL engine: a valid header conforms; a header
  with five deliberate faults (empty title, non-semver version, missing
  process, no inputs, invalid `transformer_type`) reports all five and
  exits 1 under `--fail-on-violation`; an unreachable profile domain
  warns and degrades to core-only validation without crashing.
- **Added:** `databook:profile` — an `sh:IRI` property shape for
  `profiles[]` (`sh:codeIdentifier "profiles[]"`), demonstrating that the
  shapes-driven design costs nothing: no code change to `lib/reify.js`
  was needed to project it. Module bumped to 2.0.0-alpha.3.
- **Fixed:** `lib/parser.js`'s `RE_META_COMMENT` now accepts any
  well-formed `prefix:key: value` comment, not only `databook:`. Core
  keys are stored bare (`id`, unchanged); other prefixes are stored under
  the full `prefix:key` string, so a declared profile's `holon:layer` or
  an undeclared `okf:something` are both captured (and distinguishable)
  rather than silently discarded as a prose comment — which, before this
  fix, also aborted the backward walk before it reached `databook:id` on
  the same block. `lib/profiles.js`'s `findUnregisteredPrefixes()` is the
  higher-level check for "declared by a profile" vs. merely well-formed.
- **Fixed:** `lib/reify.js`'s hand-maintained `TYPE_CLASS` table is gone.
  A new `databook:typeToken` class-level SHACL annotation
  (`databook:DataBookHeader databook:typeToken "databook"`, etc.) lets
  `type:` → class resolution be read from the bundled shapes file, the
  same way every other frontmatter field already was. A profile that
  defines its own document type as a class `rdfs:subClassOf
  databook:DataBookHeader` with its own `typeToken` needs no code change
  to be recognised by `frontmatterToTurtle()` — verified by injecting a
  synthetic class in an unrelated namespace and confirming the same
  scanning logic picks it up. Does **not** widen
  `DataBookHeaderShape-type`'s `sh:in` enumeration, which remains a
  separate, fixed list (primer §16 item 8) — the property shape's own
  `rdfs:comment` says so explicitly.
- **Added:** `getBundledShapesText()` in `lib/reify.js`, for callers (like
  `validate --header`) that need the raw shapes Turtle to union with
  profile shapes, alongside the existing parsed `sh:codeIdentifier` index.
- **Added:** `test/prefixed-keys.databook.md` +
  `test/parser-prefixed-keys.test.mjs` (item 4); `test/profiles.test.mjs`
  (items 3 and 6, fully offline). 29 tests total, 28 passing (1 skipped
  outside `PRIMER=` mode); zero regressions across all pre-existing
  fixtures.
- **Scope note:** `lib/profiles.js` and `schema/profiles/` are root-only.
  `implementations/js/commands/` never included `list.js` or
  `validate.js` — it is a smaller, older snapshot missing nine commands
  entirely — so there is nothing there to consume the new module, and
  mirroring it would be inert. `lib/parser.js`, `lib/reify.js`, and the
  shapes file remain synced as always.

---

## [1.1] — 2026-04-25

### Format specification

**Frontmatter form**
- Bare `---`-delimited YAML frontmatter is now canonical. This is the standard Markdown frontmatter convention and renders correctly in GitHub, Claude, and all common Markdown tooling.
- The `<script language="application/yaml">` form (canonical in v1.0) is demoted to an accepted alternative. Parsers must continue to support it for backwards compatibility.

**Restored from v0.9**
- §8 Parameterised Queries restored: `databook:param` comment key, `VALUES`-clause substitution pattern, required parameters, client substitution mechanics.
- `databook:param`, `databook:executable`, `databook:runtime` restored to the reserved comment key list.
- `process.output_format`, `process.output_media_type`, `process.output`, `process.output.graph`, `process.output.url`, `process.output.file`, and `process.outputs` restored to the process stamp property table.

**Other changes**
- Repository restructured: spec at root, implementation under `implementations/js/`, examples under `examples/`.
- §3.5 Reference Implementation added, noting the Node.js CLI.
- Naming examples genericised; project-specific filenames removed.
- Complete annotated example updated to use bare `---` frontmatter.
- Parser behaviour section restructured: `---` is the primary detection path; `<script>` is the fallback for v1.0 compatibility.
- Error handling table expanded with `databook:executable` guard and `databook:import` circular reference conditions.

### Repository

- **New:** `examples/` directory with 8 reference DataBooks covering all major format features.
- **New:** `implementations/js/` consolidates the former `databook-cli-js` repository.
- **Updated:** `implementations/js/test/` fixtures genericised (removed domain-specific content).
- **Updated:** `implementations/js/README.md` — full CLI command reference.

---

## [1.0] — 2026-04-19

### Format specification

**Breaking / canonical changes**
- YAML metadata block wrapped in `<script language="application/yaml">` (now demoted to accepted alternative in v1.1).
- Canonical namespace changed from `https://databook.org/ns/build#` to `https://w3id.org/databook/ns#`.

**New features**
- `type` field extended: `transformer-library` and `processor-registry` document types added.
- New fence labels: `transformer-library`, `processor-registry`.
- New transformer types: `library-transform`, `registry-processor`.
- `build:outputType` property added to build vocabulary.
- Extended build vocabulary: `build:NamedTransform`, `build:Processor`, and associated properties.
- Transformer Libraries and Processor Registries section added to spec.

### CLI (`databook-cli-js` — now `implementations/js/`)

- Initial release of all commands: `create`, `head`, `extract`, `convert`, `push`, `pull`, `clear`, `process`, `transform`, `prompt`.
- v1.1 CLI feature: SHACL-guided DESCRIBE — `pull --describe <iri> --shapes <ref>` compiles shapes to SPARQL CONSTRUCT (Tier 1: simple paths + `sh:inversePath`; Tier 2: `sh:node` recursion; Tier 3 deferred).

---

## [0.9] — 2026-04-12

Initial internal consistency reference. Bare `---` YAML frontmatter. Namespace `https://databook.org/ns/build#`. Pre-publication draft establishing the core structure, block label vocabulary, process stamp, and manifest pattern.
