# DataBook Format Reference

**Version:** 2.0.0-draft  
**Status:** Draft. It follows the [recommended specification](https://github.com/W3C-Holon-Community-Group/working-groups/blob/main/Messaging%20and%20Serialization/databooks-recommended-specification.md) of the W3C Holon Community Group (see below)  
**Authors:** Kurt Cagle, Chloe Shannon  
**Last revised:** 2026-12-29  
**Repository:** `https://github.com/kurtcagle/databook`  
**Licence:** [CC BY 4.0](../LICENSE-docs.md)

### Status of this document

The Holon Community Group's *DataBooks: Recommended Specification* (19 December 2026) is the normative text for the document format, its RDF description, identity, and storage. This reference follows it. Where the two differ, the group's document is right and this one has a fault to fix.

This reference also covers what the group's document leaves out: the header properties, the process stamp, parameterised queries, manifests, transformer libraries, processor registries and the encryption profile. It says what the software in this repository does where that goes further than the group's text.

The group has yet to decide some points. They are marked **[open]** here, with the behaviour of the current software, and listed in [§22](#22-open-questions).

MUST, MUST NOT, SHOULD, SHOULD NOT and MAY, in capitals, have the meaning given in BCP 14 (RFC 2119 and RFC 8174).

---

## Contents

1. [What a DataBook Is](#1-what-a-databook-is)
2. [When to Use a DataBook](#2-when-to-use-a-databook)
3. [File Conventions](#3-file-conventions)
4. [Document Structure](#4-document-structure)
5. [YAML Frontmatter — Full Property Reference](#5-yaml-frontmatter--full-property-reference)
6. [Fenced Data Blocks](#6-fenced-data-blocks)
7. [Block Identifiers and Addressability](#7-block-identifiers-and-addressability)
8. [Parameterised Queries](#8-parameterised-queries)
9. [Inline Markup](#9-inline-markup)
10. [The Process Stamp](#10-the-process-stamp)
11. [The Manifest and Dependency Graph Pattern](#11-the-manifest-and-dependency-graph-pattern)
12. [Transformer Libraries and Processor Registries](#12-transformer-libraries-and-processor-registries)
13. [Encryption Profile](#13-encryption-profile)
14. [PROV-O Alignment](#14-prov-o-alignment)
15. [Parser Behaviour and Graceful Degradation](#15-parser-behaviour-and-graceful-degradation)
16. [The Holonic Connection](#16-the-holonic-connection)
17. [Complete Annotated Example](#17-complete-annotated-example)
18. [Quick Reference](#18-quick-reference)
19. [The Document Model: a DataBook as RDF](#19-the-document-model-a-databook-as-rdf)
20. [Storing and Landing a DataBook](#20-storing-and-landing-a-databook)
21. [Older Forms](#21-older-forms)
22. [Open Questions](#22-open-questions)
23. [Changelog](#23-changelog)

---

## 1. What a DataBook Is

A DataBook is a Markdown document structured to serve simultaneously as a human-readable document, a typed data container, and a self-describing semantic artifact. It is defined by three layers working in concert:

1. A **YAML frontmatter block** carrying document identity, processing instructions, and provenance metadata.
2. Any number of **typed fenced blocks** carrying data payloads — graph data (Turtle, JSON-LD), queries (SPARQL), prompts, manifests, or other typed content.
3. **Prose sections** providing human-readable context, documentation, and explanation.

The order of the prose and the blocks is part of the document. The whole of it, header, prose and blocks, can be described in RDF and rebuilt from that description without loss (see §19).

The YAML frontmatter is one encoding of an underlying **header graph**, an RDF graph that describes the DataBook. The semantics of a DataBook belong to that graph, not to the encoding that carries it. This reference specifies the Markdown encoding. Other encodings, such as an HTML document with `<meta>` elements, a PDF with embedded metadata, or an RDF serialisation (JSON-LD, Turtle, TriG), can carry the same header graph under their own bindings, which this version does not define (see §4.3).

The combination is greater than the sum of its parts. A raw Turtle file is portable but not self-describing. A JSON-LD document is more structured but still mute about intent, authorship, and processing history. A SPARQL endpoint is powerful but heavyweight. The DataBook fills the gap: it travels with its own metadata, declares what it is for, carries its own provenance, and remains readable to both humans and machines without consulting an external registry.

The most useful frame for DataBooks is the **microdatabase** — a data container appropriate for content that is too small and too task-specific to warrant indexed triple-store infrastructure, but too structured and too important to be treated as a plain file.

DataBooks are not a replacement for triple stores, databases, or API endpoints. They are a design pattern for the large class of knowledge work that falls below the indexing threshold: pipeline intermediates, configuration graphs, validation shapes, taxonomy fragments, session records, and archival snapshots.

---

## 2. When to Use a DataBook

Use a DataBook when the data is:

- Small enough that loading it into a persistent triple store adds overhead that outweighs the query benefit
- Structured enough that a plain file loses important metadata or typing
- Intended to travel — to be passed between processes, stored, versioned, shared, or archived
- Valuable as a human-readable document as well as a machine-processable artifact

A rough scale heuristic:

| Data Scale | Appropriate Store | DataBook? |
| --- | --- | --- |
| < 10K triples, task-specific | DataBook | Yes |
| < 10K triples, persistent reference | DataBook or named graph | Probably |
| 10K–1M triples, frequently queried | Triple store | No |
| > 1M triples | Indexed triple store | No |
| Pipeline intermediate, any size | DataBook for stage output | Yes |
| Archival snapshot, infrequently queried | DataBook or graph archive | Yes |

The boundary is a design judgement about indexing overhead, not a hard rule. The key insight is that "not worth indexing" does not mean "not worth structuring." DataBooks provide structure without infrastructure.

Do not use a DataBook for: large-scale production graph data, real-time query endpoints, data requiring frequent partial updates, or content that will be consumed exclusively by systems that have no DataBook parser.

---

## 3. File Conventions

### 3.1 Extension

DataBooks use the `.databook.md` double extension. The `.md` suffix ensures compatibility with Markdown renderers (GitHub, Obsidian, VS Code). The `.databook` infix signals DataBook-aware tooling. Either component alone is acceptable in contexts where one interpretation is obvious, but the double extension is canonical.

```
my-ontology-fragment.databook.md   # canonical
my-ontology-fragment.md            # acceptable in markdown-first contexts
```

### 3.2 Naming

DataBook filenames should be kebab-case and should reflect the content identity, not the creation date. Versioning belongs in the frontmatter `version` field and, if needed, in the IRI; it should not be primary in the filename.

```
colour-taxonomy-v2.databook.md     # good
2026-04-25-notes.md                # avoid — date-as-name ages poorly
```

### 3.3 IRI identity

Every DataBook should carry a stable, dereferenceable IRI in the `id` frontmatter field. The file system path and the IRI are separate concerns. The IRI is the persistent identity; the filename is a local convenience.

### 3.4 Versioning semantics

The `version` field follows semantic versioning (`MAJOR.MINOR.PATCH`):

- **PATCH** — prose corrections, metadata updates, formatting changes. Block content and structure unchanged.
- **MINOR** — new blocks added; existing block IDs and content preserved. Downstream consumers referencing specific block fragment IRIs remain valid.
- **MAJOR** — breaking change. Existing `databook:id` values may be removed or renamed. Consumers pinning a specific version IRI should not silently upgrade across a major boundary.

When a DataBook is cited in another DataBook's `process.inputs`, the citing IRI should include the version if pinning is required:

```yaml
inputs:
  - iri: https://example.org/databooks/taxonomy-v2.1.0
    role: primary
```

### 3.5 Reference implementations

The `https://github.com/kurtcagle/databook` repository holds two, one in JavaScript (`js/`) and one in Python (`python/`). Each is a library with a command-line tool on top. Both follow one list of commands, [`contract/commands.yaml`](../contract/commands.yaml), and are tested against one set of documents, [`conformance/`](../conformance/README.md). A third implementation can use the same set to check itself. HolonBridge reads and writes DataBooks with the Python library.

---

## 4. Document Structure

A DataBook has two zones, in this order:

```
[YAML frontmatter block]
[Prose and fenced blocks, interleaved]
```

The frontmatter comes first and is what makes a Markdown document a DataBook. The body is a sequence of **segments**, each either a prose segment (Markdown) or a fenced block. A processor that writes a DataBook back out MUST keep their order.

A DataBook with frontmatter and only prose is still a DataBook. (Version 1.1 required at least one data block.)

The text MUST be UTF-8. A parser MUST drop a leading byte order mark and MUST read CRLF and lone CR line endings as LF.

### 4.1 The YAML frontmatter block

The frontmatter is a `---`-delimited YAML block at the start of the document. This is the standard Markdown frontmatter convention, supported by GitHub, Obsidian, Jekyll, and most Markdown-aware tooling:

```markdown
---
id: https://example.org/databooks/my-databook-v1
title: "My DataBook Title"
type: databook
version: 1.0.0
created: 2026-04-25
---

## Overview

...
```

- The first line of the document MUST be `---`, with nothing before it. The frontmatter closes at the next line that is `---`. Trailing spaces or tabs on either line are allowed.
- The text between them MUST be valid YAML, and SHOULD be a mapping. A parser MUST report malformed YAML when it reads the document, not at first use.
- An empty frontmatter, `---` directly followed by `---`, is allowed. It is kept as empty, which is not the same as having none.
- A parser MAY accept a document without frontmatter and treat it as anonymous. Its IRI is then a content hash (§19.3).
- A processor that rewrites a DataBook without changing its header MUST write the frontmatter text as it was, including comments, key order and quoting.

A writer MUST NOT wrap the frontmatter in a `<script>` element. That was the form of version 1.0, and §21 says how it is still read.

### 4.2 Ordering conventions within the body

There are no mandatory ordering rules for prose and fenced blocks in the body zone. The following ordering is conventional and recommended:

1. **Overview prose** — what this DataBook contains, for whom, and why.
2. **Primary data block(s)** — the main payload (Turtle, JSON-LD, etc.).
3. **Query blocks** — SPARQL or other query language blocks for common operations on the primary data.
4. **Usage prose** — how to load, validate, query, or extend the data.
5. **Validation notes** — shape compliance, known constraints, edge cases.
6. **Manifest block** (if present) — dependency graph for pipeline use.

### 4.3 The header graph

The frontmatter describes the DataBook as an RDF graph, the **header graph**, whose subject node is the DataBook's `id` IRI. The header graph must be well-formed RDF as defined by RDF 1.1 Concepts, or by RDF 1.2 where it uses RDF 1.2 features.

In the Markdown encoding the frontmatter is normally YAML-LD: reading it as [YAML-LD 1.0](https://www.w3.org/TR/2026/WD-yaml-ld-10-20260521/) with the [DataBook JSON-LD context](../schema/databook-header.context.jsonld) yields the header graph. A processor may implement the same mapping directly, without a YAML-LD processor, provided it yields an isomorphic graph.

The semantics of a DataBook are fixed by the header graph, not by its encoding. Two documents whose header graphs are isomorphic have the same header. A processor must not give meaning to a feature of the encoding that contributes no triples to the graph, such as key order, comments or quoting style. A validator checks the header graph, never the YAML text.

The header graph uses the `databook:` vocabulary, `https://w3id.org/databook/header#`. Its shapes are in [`schema/holon-databook-header.shacl.ttl`](../schema/holon-databook-header.shacl.ttl), and `databook validate --header` checks a document against them. The [primer](databook-specification-primer.databook.md) §5 gives each term.

A property shape ties a frontmatter key to its predicate: `sh:codeIdentifier` holds the key and `sh:path` the predicate. An identifier without a dot is the key's own name. Its place is the top of the header in a shape that targets a class of the whole header, and otherwise inside each field that leads to the shape, with `sh:node` or as the class of that part of the header. An identifier with a dot, such as `process.inputs[].role` in the core shapes, is the whole path. New shapes SHOULD use plain names, the only form that the SHACL 1.2 draft allows. A processor MUST NOT guess the place of a plain name in a shape that no field leads to. It SHOULD warn. Profiles can add fields the same way (§5.4), and so can the DataBook's own live `shacl` blocks, with shapes that target a class of the header. A processor that maps such fields MUST take the core shapes first, then the profiles in the order given, then the document's own. The first to name a key fixes its predicate. It SHOULD name in a warning each key that no shape describes, and it MUST NOT refuse the document for one. [Header fields as RDF](../docs/header-fields.md) describes what the tools here do.

**[open]** The group's document has the core mapping only. The rules for fields that a profile or a document adds are this repository's.

The context and the command-line tools give the same graph, apart from four known differences:

- An unrecognised `type` becomes `databook:DataBookHeader` in the tools. The context keeps what the document says.
- A `license` or `publisher` that looks like an IRI becomes one in the tools. A context cannot choose by the form of a value, so it gives a literal.
- An unquoted number, such as `version: 1.1`, becomes a string in the tools and a number through the context. Write `version` as three numbers (`1.1.0`), or in quotes.
- A field that a profile or the document itself adds is in the tools' graph only.

> **Note:** YAML-LD 1.0 is a W3C Working Draft of the JSON-LD Working Group at the time of writing. The two efforts are developed in parallel: YAML-LD supplies the processing model, and DataBook supplies a use case, YAML in Markdown front matter, that YAML-LD 1.0 does not address.

---

## 5. YAML Frontmatter — Full Property Reference

The frontmatter block is delimited by `---` on its own line at the start and end. All content between the delimiters must be well-formed YAML.

All properties are organised into three groups: **identity**, **descriptive** (recommended), and **operational** (situational).

### 5.1 Identity properties

```yaml
id: https://example.org/databooks/my-databook-v1
title: "Human-readable title for the DataBook"
type: databook
version: 1.0.0
created: 2026-04-25
```

| Property | Type | Description |
| --- | --- | --- |
| `id` | IRI | REQUIRED. The stable identity of this DataBook, an absolute IRI. Should be dereferenceable. |
| `type` | string | REQUIRED. The document type. `databook` is the standard value. See §12 for `transformer-library` and `processor-registry`. |
| `title` | string | RECOMMENDED. Human-readable title. Quote it if it contains a colon. |
| `version` | semver string | RECOMMENDED. Semantic version of this DataBook. Use `1.0.0` for initial publication. |
| `created` | ISO date | RECOMMENDED. Creation date in `YYYY-MM-DD` format. |

**[open]** The group's document requires `id` and `type` only, because a machine-made DataBook such as a projection of a holon needs no more. Version 1.1 required all five. The header shapes still do, along with `process`, so a DataBook meant for publication should have all of them, and `databook validate --header` reports what is missing. Commands that read a DataBook do not refuse it for that.

The set of `type` values is open to profiles. A processor MUST warn, and carry on, when it meets one it does not know. The command-line tools read such a document as an ordinary DataBook without a warning.

### 5.2 Descriptive properties (recommended)

```yaml
author:
  - name: Kurt Cagle
    iri: https://holongraph.com/people/kurt-cagle
    role: orchestrator
  - name: Chloe Shannon
    iri: https://holongraph.com/people/chloe-shannon
    role: transformer

license: CC-BY-4.0

domain: https://example.org/ontology/
subject:
  - knowledge graph engineering
  - SHACL validation

description: >
  One or more sentences describing the scope, purpose, and
  intended audience of this DataBook.
```

| Property | Type | Description |
| --- | --- | --- |
| `author` | sequence | One or more author objects. Each should carry `name` (string), `iri` (IRI), and `role` (string). |
| `license` | string or IRI | SPDX identifier (e.g., `CC-BY-4.0`, `MIT`) or a full IRI pointing to the license document. |
| `domain` | IRI | The primary ontology or vocabulary namespace this DataBook extends or operates within. |
| `subject` | sequence of strings | Free-text subject tags for discovery. |
| `description` | string | Short abstract suitable for catalogue display. Distinct from body prose. |

#### Author role vocabulary

| Role | Meaning |
| --- | --- |
| `orchestrator` | The human or agent directing the overall production of the DataBook. |
| `transformer` | The process or agent that performed the primary data transformation. |
| `reviewer` | A human reviewer who validated the content after production. |
| `editor` | A human editor who revised prose or structure without changing the data. |
| `contributor` | Any other contributing role not covered above. |

### 5.3 Graph metadata (recommended when the DataBook contains graph data)

```yaml
graph:
  namespace: https://example.org/my-namespace/
  named_graph: https://example.org/databooks/my-databook-v1#graph
  triple_count: 127
  subjects: 18
  rdf_version: "1.2"
  turtle_version: "1.2"
  reification: true
  validator_note: >
    Optional human-readable note about parser requirements or
    known validation behaviour.
```

| Property | Type | Description |
| --- | --- | --- |
| `namespace` | IRI | The primary namespace of entities defined in the data block. |
| `named_graph` | IRI | The IRI of the named graph this block should be loaded into. By convention, `{document-id}#graph`. |
| `triple_count` | integer | Number of triples in the primary data block. Used for quick integrity verification. |
| `subjects` | integer | Number of distinct subject IRIs. |
| `rdf_version` | string | The RDF version of the data. `"1.1"` or `"1.2"`. |
| `turtle_version` | string | The Turtle serialisation version. `"1.1"` or `"1.2"`. RDF 1.2 introduces the `~ reifier {| ... |}` annotation syntax. |
| `reification` | boolean | `true` if the data block uses RDF 1.2 reification annotations. Signals that a 1.2-capable parser is required for full fidelity. |
| `validator_note` | string | Free-text note about validation requirements or known parser limitations. |

### 5.4 Profiles, imports and shapes (situational)

```yaml
profiles:
  - https://w3id.org/databook/profiles/encryption
imports:
  - https://example.org/databooks/base-prefixes-v1
```

`profiles` lists the IRIs of the profiles this document claims to follow. A profile may tighten or extend this specification. It MUST NOT relax it or give a term another meaning. A processor that meets a profile it does not know MUST warn and carry on as if it were not there. See the primer, §4.

A DataBook MAY hold a copy of a declared profile's shapes `[open]`. The copy is a `shacl` block with `mode=reference`, the profile's IRI in `databook:profile`, the SHA-256 of its text (UTF-8, lines ending in LF) in `databook:sha256`, and the profile's version in the `version` directive. The profile stays the authority. A processor that maps or validates the header:

- uses the copy in place of the profile's shapes, never as well as them, and SHOULD warn when it has the profile and its shapes differ;
- MUST NOT use a copy whose text does not match its checksum;
- MUST NOT treat a copy as data, or as the document's own shapes.

`imports` lists DataBooks whose prefixes and namespaces this one builds on. It is not `owl:imports`: it does not make their triples part of this document.


```yaml
shapes:
  - https://example.org/shapes/PersonShape
  - https://example.org/shapes/OrganisationShape
```

`shapes` is a sequence of IRI strings identifying the SHACL shapes that the data in this DataBook is expected to satisfy. It is informational. It helps a validator find the right shapes without inspecting the data. A store MAY add them to its own validation but MUST NOT let them replace its own shapes, since a sender that could choose its validator could switch validation off.

### 5.5 Process stamp (required when data was produced by any transformer)

See Section 10 for full documentation. Summary form:

```yaml
process:
  transformer: "Claude Sonnet 4.6"
  transformer_type: llm
  transformer_iri: https://api.anthropic.com/v1/models/claude-sonnet-4-6
  inputs:
    - iri: https://example.org/databooks/source-v1
      role: primary
  timestamp: 2026-04-25T14:32:00Z
  agent:
    name: Chloe Shannon
    iri: https://holongraph.com/people/chloe-shannon
    role: orchestrator
  note: Optional human-readable note about the transformation.
```

### 5.6 Encryption manifest (situational — encryption profile)

See Section 13 for full documentation. The `encryption` key is reserved. Parsers that do not support the encryption profile must treat encrypted blocks as opaque and must not attempt to parse them.

### 5.7 Full frontmatter property table

| Property | Required | Type | Notes |
| --- | --- | --- | --- |
| `id` | Required | IRI | Stable document identity |
| `type` | Required | string | `databook`, `transformer-library`, `processor-registry`, or a type that a profile adds |
| `title` | Recommended | string | Human-readable title |
| `version` | Recommended | semver | e.g., `1.0.0` |
| `created` | Recommended | ISO date | `YYYY-MM-DD` |
| `author` | Recommended | sequence | `name`, `iri`, `role` per entry |
| `license` | Recommended | string/IRI | SPDX or license IRI |
| `domain` | Recommended | IRI | Primary ontology namespace |
| `subject` | Recommended | string sequence | Free-text tags |
| `description` | Recommended | string | Short abstract |
| `tags` | Optional | string sequence | Short labels for filtering |
| `publisher` | Optional | string/IRI | Who publishes the DataBook |
| `profiles` | Optional | IRI sequence | Profiles the document follows; see §5.4 |
| `imports` | Optional | IRI sequence | DataBooks whose prefixes are in scope |
| `generated` | Optional | ISO datetime | When a machine-made DataBook was written |
| `path` | Optional | string | The DataBook's place in a collection, such as `reports/2026/kenya` |
| `@context` | Optional | JSON-LD context | Makes the frontmatter RDF in its own terms. A processor MUST NOT fetch a remote one |
| `graph` | Recommended | object | See §5.3; RDF DataBooks only |
| `graph.namespace` | Situational | IRI | Primary entity namespace |
| `graph.named_graph` | Situational | IRI | Target named graph IRI |
| `graph.triple_count` | Situational | integer | Integrity check |
| `graph.subjects` | Situational | integer | Entity count |
| `graph.rdf_version` | Situational | string | `"1.1"` or `"1.2"` |
| `graph.turtle_version` | Situational | string | `"1.1"` or `"1.2"` |
| `graph.reification` | Situational | boolean | `true` if RDF 1.2 reification used |
| `graph.validator_note` | Situational | string | Parser/validation notes |
| `shapes` | Situational | IRI sequence | SHACL shapes the data is expected to satisfy |
| `process` | Required if transformed | object | See §10 |
| `process.transformer` | Required in process | string | Human-readable name/label |
| `process.transformer_type` | Required in process | string | Vocabulary: see §10.3 |
| `process.transformer_iri` | Recommended in process | IRI | Specific model/tool IRI |
| `process.inputs` | Required in process | sequence | `iri` and `role` per entry |
| `process.output_format` | Optional | string | Fence-label vocabulary value for output format |
| `process.output_media_type` | Optional | string | MIME type when fence label is ambiguous |
| `process.output` | Optional | object | Output destination(s); absent means stdout |
| `process.output.graph` | Optional | IRI | Target named graph IRI |
| `process.output.url` | Optional | URL | HTTP upload endpoint |
| `process.output.file` | Optional | path | Filesystem path; relative to DataBook location |
| `process.outputs` | Optional | sequence | Multiple simultaneous destinations; overrides `output` |
| `process.timestamp` | Recommended in process | ISO datetime | Production time |
| `process.agent` | Recommended in process | object | `name`, `iri`, `role` |
| `process.note` | Optional | string | Free-text note |
| `encryption` | Situational | object | See §13; key reserved in core |
| `encryption.profile` | Required if encrypted | string | Encryption profile identifier |
| `encryption.key_id` | Required if encrypted | IRI | Key reference IRI |
| `encryption.scope` | Required if encrypted | string | `full`, `selective`, or `none` |
| `encryption.blocks` | Required if selective | sequence | Per-block encryption manifests |

Properties not listed here may be used freely. Parser implementations should ignore unrecognised frontmatter keys and should not raise errors on encountering them.

---

## 6. Fenced Data Blocks

Fenced data blocks carry typed content payloads. They use the standard Markdown triple-backtick fence syntax, extended with a type label after the opening fence:

````
```turtle
@prefix ex: <https://example.org/> .
ex:Thing a ex:Class .
```
````

The first word after the fence is the block's **label**, also called its language. It tells parsers and renderers how to read the block. It is a short word from the vocabulary below, not a MIME type.

#### Recognising a fence

1. A fence opens on a line that starts in column 0 with three or more backticks, or three or more tildes. An indented fence is prose.
2. The rest of that line, trimmed, is the **info string**, and is kept whole. In `python title=x`, the label is `python` and the info string is `python title=x`. An empty info string is allowed.
3. A backtick line whose info string contains a backtick is not a fence.
4. The fence closes at the next line made only of the same character, at least as many of them, and optional trailing spaces or tabs. So a longer fence can hold a shorter one. That is how a DataBook shows another DataBook's blocks: put them inside a fence of four backticks.
5. A fence that never closes is an error.
6. Everything between the two lines is the block's **source**, and belongs to the payload.

### 6.1 Recognised block type labels

#### Graph data

| Label | Interpretation | MIME type |
| --- | --- | --- |
| `turtle`, `ttl` | RDF Turtle 1.1 | `text/turtle` |
| `turtle12` | RDF Turtle 1.2 (with reification annotation syntax) | `text/turtle; version=1.2` |
| `json-ld` | JSON-LD 1.1 | `application/ld+json` |
| `trig` | TriG (named graphs) | `application/trig` |
| `n-triples` | N-Triples | `application/n-triples` |
| `n-quads` | N-Quads | `application/n-quads` |

When a block uses RDF 1.2 reification annotations (`~ reifier {| ... |}`), use the `turtle12` label or set `graph.reification: true` in frontmatter, or both.

#### Query and constraint

| Label | Interpretation |
| --- | --- |
| `sparql` | SPARQL 1.1 / 1.2 query (SELECT, CONSTRUCT, ASK, DESCRIBE) |
| `sparql-update` | SPARQL 1.1 Update |
| `shacl` | SHACL shapes (typically Turtle serialisation) |

#### Transformation and configuration

| Label | Interpretation |
| --- | --- |
| `xslt` | XSLT 3.0 transformation |
| `xquery` | XQuery 3.1 |
| `jq` | jq transformation expression |

#### Prose and prompt

| Label | Interpretation |
| --- | --- |
| `prompt` | A prompt template intended for LLM consumption. May include `{{variable}}` interpolation markers. |
| `prompt-system` | A system prompt template. |
| `prompt-user` | A user turn template. |

#### Manifest and build

| Label | Interpretation |
| --- | --- |
| `manifest` | A build manifest — an RDF graph describing DataBook pipeline dependencies. See Section 11. |
| `transformer-library` | A catalogue of named, reusable transformer definitions as RDF. See Section 12.1. |
| `processor-registry` | A registry of named processors with IRI and capability declarations as RDF. See Section 12.2. |

#### Encrypted content (encryption profile)

| Label | Interpretation |
| --- | --- |
| `encrypted` | Opaque base64-encoded ciphertext. Media type given in `encryption.blocks[n].encrypted_media_type`. |
| `encrypted-turtle` | Encrypted Turtle block. |
| `encrypted-jsonld` | Encrypted JSON-LD block. |

Parsers not supporting the encryption profile must treat encrypted blocks as opaque and skip them without error.

#### Drawings

`mermaid`, `graphviz` (or `dot`), `plantuml`, `d2`, `svg`, `geojson` and `vega-lite` are display blocks, unless a processor renders them (see `mode=rendered` in §6.4).

#### Imperative code (display by default)

Standard code fence labels (`python`, `javascript`, `typescript`, `bash`, `r`, `sql`, etc.) are permitted and carry their normal Markdown meaning. They are **display blocks** by default — rendered for human reading but not treated as DataBook data payloads. To opt a code block into executable mode, set `mode=executed` (see §6.4). The v1.1 key `databook:executable: true` is deprecated (see §6.2). Nothing in this repository runs such a block.

> **Warning:** Executable imperative code is a meaningfully different security surface from declarative queries. DataBook runners must require explicit user confirmation before executing any imperative block and must sandbox execution where possible.

#### General / fallback

Any fence label not listed in this vocabulary is treated by a DataBook-aware parser as a **display block** — shown to human readers but not processed as a data payload. This ensures forward compatibility: future labels and extension labels render gracefully in existing parsers.

### 6.2 Block headers: the pre-fence comment zone

Block-level metadata and processing directives are attached to a block in its **header zone**: the run of HTML comment lines directly above the block's opening fence.

````
<!-- databook:id: capabilities-block -->
<!-- databook:graph: https://example.org/my-databook#capabilities -->
<!-- databook:label: Capabilities taxonomy fragment -->
<!-- mode=printed -->
```turtle
@prefix ex: <https://example.org/> .
ex:Thing a ex:Class .
```
````

The fence contents are pure payload. A block can be handed to the parser for its label byte for byte, an extracted block is identical to its payload, and no processing instruction can leak into the data.

A parser walks up from the fence and stops at the first line that is not a metadata key or a directive. A blank line ends the zone too, so a writer MUST NOT leave one between a header and its fence. Whatever is above that point is prose.

> **Note:** Version 1.1 tools allowed one blank line there. The commands that read single blocks, such as `head`, `extract` and `push`, still do. The ones that treat the document as a whole, such as `to-rdf`, `store` and `format`, and HolonBridge do not, and see a block without an id. Remove the blank line.

In version 1.1 the header lines were written inside the fence. §21 says how that form is read. A writer MUST NOT use it.

Each comment line in the zone is one of three kinds:

1. A **metadata key**, `<!-- prefix:key: value -->` (this section). Core keys have the prefix `databook:`. A profile can bring a prefix of its own, such as `<!-- holon:layer: scene -->`.
2. A **directive**, `<!-- key=value -->` (§6.3).
3. A **prose comment**, any other comment. It ends the zone, and stays in the prose above the block.

A line is tested as a metadata key first. `<!-- databook:param: siteId type=IRI default=ex:site-01 -->` is a metadata key whose value contains `=`, not a directive.

The `databook:` prefix on metadata keys is the reserved namespace for DataBook block metadata. A processor MUST accept a key it does not recognise, under any prefix, without an error, and MUST keep it when it writes the document out again. Keys under `databook:` are stored without the prefix (`label`). Any other prefix is kept (`holon:layer`), so a profile's keys cannot clash with core ones. A metadata line is never passed to the block's parser.

Recognised block-level metadata keys:

| Key | Description |
| --- | --- |
| `databook:id` | Block identifier (see Section 7). Unique in the document; a duplicate is an error. A writer puts it first in the zone. |
| `databook:graph` | Named graph IRI for this block; overrides `graph.named_graph` in frontmatter. `push`, `query` and `to-rdf --payloads` use it; landing does not (§19.7, §20.1) |
| `databook:label` | Human-readable label for this specific block |
| `databook:base` | Base IRI for relative IRI resolution within this block |
| `databook:import` | IRI of another DataBook or graph whose namespace prefixes should be in scope |
| `databook:encoding` | Character encoding if not UTF-8 |
| `databook:runtime` | Declares the execution environment required (e.g., `python>=3.11`, `node>=20`) |
| `databook:param` | Declares a substitutable parameter for query blocks (see §8) |
| `databook:profile` | `[open]` The profile whose shapes this block is a copy of (see §5.4) |
| `databook:sha256` | `[open]` SHA-256 of the block's text, in hexadecimal, for a copy (see §5.4) |
| `databook:executable` | **Deprecated.** `true` opts an imperative code block into execution. Kept as a plain key. Use `mode=executed` (§6.4). |

For encrypted blocks, additional keys are defined in the encryption profile (see Section 13):

| Key | Description |
| --- | --- |
| `databook:encrypted-media-type` | The MIME type of the plaintext content |
| `databook:key-ref` | IRI of the encryption key or key manifest entry |

### 6.3 Directives

A directive is a processing instruction. It has the form `<!-- key=value key=value -->`: no namespace, `=` as the separator, one or more pairs per comment line, no nesting, no YAML.

If a comment line in the zone is not a metadata key and matches `^<!--\s*((?:[\w-]+=\S+\s*)+)-->$`, each `key=value` token in it is a directive. A value holds no spaces.

A writer puts the zone in this order: `databook:id` first, then the other `databook:` keys in alphabetical order, then keys under other prefixes in alphabetical order, then one directive line with `mode` first and the rest in alphabetical order. A reader accepts any order.

Directives may share one comment line or be split across several; a parser accumulates the pairs from every directive line in the zone. A directive-shaped line inside a fence is payload, not a directive.

| Directive | Applies to | Description |
| --- | --- | --- |
| `mode=<value>` | any block | The primary directive; see §6.4. |
| `endpoint=<IRI>` | `mode=executed` | Endpoint or service to submit the block to. Overrides `process.output.url` for this block. |
| `cache=true\|false` | `mode=executed` | Whether to store the result back into the DataBook. Default `false`. |
| `authority=<IRI>` | any block | The named authority asserting the block's content. |
| `version=<semver>` | any block | Block-level version, so a DataBook can carry two versions of a shape or query side by side. |
| `result-iri=<IRI>` | `mode=executed` | IRI of the output produced by execution. Set by a processor after the fact; absent beforehand. |
| `expires=<dateTime>` | `mode=executed` | `xsd:dateTime` after which a cached result is stale. |

A processor MUST accept a directive key it does not recognise without an error, and MUST keep it when it writes the document out again.

### 6.4 Modes

The values of `mode` are a closed set: a profile may add directive keys, but not modes.

| Value | Meaning |
| --- | --- |
| `executed` | Runnable. Submit to the declared `endpoint` or execution environment. |
| `rendered` | A rendering specification. Hand the payload to the renderer the fence label names (diagram, map, chart). |
| `printed` | Show as syntax-highlighted code. The block is for reading, not execution. The default for display code blocks. |
| `hidden` | Present and available to processors, but suppressed from every rendered view. For grounding data, provenance trails and intermediate results. |
| `reference` | Not displayed by default but available on explicit request, as a footnote is. |

A block with a data-payload label (§6.1) and no `mode` is a live payload and is loaded as such. A processor MUST NOT load a block marked `printed`, `hidden` or `reference` as data. **[open]**

- `mode=executed` with neither `endpoint` nor `databook:runtime` is treated as `mode=printed`.
- `mode=rendered` with a label the processor cannot render falls back to `mode=printed`.

What the software in this repository does with each mode:

| Mode | `query`, `to-rdf --payloads`, `land` and HolonBridge | `push` | `view` |
| --- | --- | --- | --- |
| none, `executed`, `rendered` | loads it if it is RDF | sends it | shows it. Mermaid and Graphviz are drawn, and a query gets a **Run** button that uses the document's own data |
| `printed` | leaves it out | sends it | shows the source |
| `reference` | leaves it out | sends it | behind a link |
| `hidden` | leaves it out | sends it | not in the page |

A block that is named, with `--block-id` for example, is used whatever its mode, except that HolonBridge refuses to land it. No command here runs a block's code or submits a block to its `endpoint`.

> **Warning:** A processor must require explicit user confirmation before executing any block with `mode=executed`, and must sandbox imperative code where possible (see §6.1).

### 6.5 Processing a block

For each fenced block a processor:

1. Collects the comment lines directly above the opening fence (§6.2), and classifies each as a metadata key, a directive or a prose comment (§6.3).
2. Routes the payload by its fence label (§6.1).
3. Applies `mode` (§6.4) to decide whether to execute, render, print, hide or hold the block.

---

## 7. Block Identifiers and Addressability

A DataBook is a single file. Individual blocks within it can be addressed independently using block identifiers.

### 7.1 Setting a block identifier

Set the identifier via the `databook:id` comment key in the block header:

````
<!-- databook:id: taxonomy-block -->
```turtle
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
...
```
````

Block identifiers are document-scoped strings. They MUST be unique within a DataBook. Use kebab-case. Avoid ids that look like a generated one, `p-` or `b-` followed by ten hexadecimal digits (§19.3). **[open]** The group's document proposes that a parser refuses them. The current software accepts them.

### 7.2 Fragment addressing

A specific block within a DataBook is addressed by appending a fragment identifier to the DataBook's IRI:

```
https://example.org/databooks/my-databook-v1#taxonomy-block
```

This aligns with standard URL fragment semantics, and is the block's IRI in the document model (§19). A DataBook-aware client resolving this IRI should fetch the document and locate the block with the matching `databook:id`.

Fragment addressing enables DataBooks to function as **named query catalogs**: each `sparql` block with a `databook:id` is a stable, addressable query endpoint. A client resolves the document IRI, extracts the block matching the fragment, and executes it against a nominated data source.

### 7.3 Referencing blocks from frontmatter

The `process.inputs` sequence and the `encryption.blocks` sequence both reference blocks by their `databook:id` value. This is how the frontmatter coordinates with specific blocks when a DataBook contains more than one data payload.

### 7.4 Cross-document block references

The `databook:import` comment key allows a block to declare that it depends on content from another DataBook, identified by IRI. A parser may use this to pre-load prefix declarations or graph context:

````
<!-- databook:id: instances-block -->
<!-- databook:import: https://example.org/databooks/base-shapes-v1 -->
```turtle
ex:MyInstance a ex:MyClass .
```
````

---

## 8. Parameterised Queries

SPARQL blocks (and other query blocks that support variable binding) may declare substitutable parameters using the `databook:param` comment key. This enables DataBooks to function as **named query APIs**: clients resolve a block by fragment IRI, substitute parameter values, and execute — without modifying the DataBook itself.

### 8.1 The VALUES clause as parameter slot

The SPARQL `VALUES` clause is the natural parameter mechanism. A `VALUES` clause with a single binding serves as both the default value (valid SPARQL if unsubstituted) and the substitution target:

````
<!-- databook:id: select-by-type -->
<!-- databook:param: entityType type=IRI default=ex:Person -->
```sparql
PREFIX ex: <https://example.org/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

SELECT ?entity ?label WHERE {
    VALUES ?entityType { ex:Person }
    ?entity a ?entityType ;
            rdfs:label ?label .
}
ORDER BY ?label
```
````

### 8.2 `databook:param` syntax

```
<!-- databook:param: VARNAME [type=TYPE] [default=DEFAULT] [required] -->
```

| Field | Description |
| --- | --- |
| `VARNAME` | The SPARQL variable name (without `?`). Must match a `VALUES` clause in the query body. |
| `type` | Expected node kind: `IRI`, `xsd:string`, `xsd:integer`, `xsd:decimal`, `xsd:date`, `xsd:boolean`, or any XSD datatype. Optional; aids client-side validation. |
| `default` | The default value used when no substitution is provided. May be a prefixed name, a full IRI in angle brackets, or a quoted literal. |
| `required` | Flag indicating the parameter has no default and must be supplied by the caller. |

Multiple `databook:param` declarations are permitted, one per variable.

### 8.3 Required parameters

A parameter with no default is declared with the `required` flag and an empty VALUES binding set:

````
<!-- databook:id: select-by-id -->
<!-- databook:param: resourceId type=IRI required -->
```sparql
PREFIX ex: <https://example.org/>

SELECT ?p ?o WHERE {
    VALUES ?resourceId { }
    ?resourceId ?p ?o .
}
```
````

An empty `VALUES` binding produces no results when unsubstituted, signalling clearly that a value must be provided.

### 8.4 Client substitution

Parameter substitution is **text-level**: a client locates the `VALUES ?varname { ... }` clause and replaces the binding set with the caller-supplied value(s). The substituted query is then executed against the target endpoint. Clients must escape IRI and literal values appropriately before substitution.

Multi-valued parameters use the natural multi-binding VALUES syntax:

```sparql
VALUES ?entityType { ex:Person ex:Organisation }
```

### 8.5 Naming conventions for query blocks

By convention, SPARQL block `databook:id` values use a prefix that reflects the query role:

| Prefix | Role |
| --- | --- |
| `select-` | Documentation query (SELECT) |
| `describe-` | Documentation query (DESCRIBE) |
| `construct-` | Transformation specification (CONSTRUCT) |
| `validate-` | Integrity validator (ASK or SELECT) |
| `update-` | Lifecycle operation (sparql-update) |

These conventions are not normative but are relied upon by tools that auto-discover query blocks.

---

## 9. Inline Markup

DataBook prose supports standard Markdown inline markup. Three additional conventions apply within DataBook prose.

### 9.1 IRI references

Any IRI in prose that refers to an entity defined in an attached data block should be rendered as a code span for clarity and machine parseability:

```markdown
The concept `skos:ConceptScheme` is defined in the primary data block below.
```

### 9.2 Block cross-references

Reference a specific block within the same document using the fragment convention in a Markdown link:

```markdown
See the [taxonomy block](#taxonomy-block) for the full hierarchy.
```

Reference a block in another DataBook:

```markdown
This DataBook extends the [base shapes](https://example.org/databooks/base-shapes-v1#shapes-block).
```

### 9.3 Admonition blocks

DataBooks may use admonition-style blockquotes to flag important information for readers. The convention uses a bold keyword as the first word of the blockquote:

```markdown
> **Note:** RDF 1.2 reification syntax requires Jena 6.0 or equivalent.

> **Warning:** The `encryption.blocks` sequence must be complete before
> any encrypted block appears in the document body.

> **Deprecated:** The `holon:blockId` comment key was used in earlier
> drafts. Use `databook:id` in all new DataBooks.
```

Recognised admonition keywords: `Note`, `Warning`, `Deprecated`, `Example`, `See also`, `Important`.

---

## 10. The Process Stamp

The process stamp is the DataBook's provenance record. It documents what kind of process produced the data, what inputs it operated on, and who or what was responsible. It does not guarantee reproducibility — it provides the forensic trail needed to assess, audit, and if necessary re-run a pipeline stage.

The process stamp belongs in the `process` key of the YAML frontmatter. It is required whenever the DataBook was produced by any transformer (including human authoring). A DataBook without a process stamp is implicitly asserting that its provenance is unknown, which is worse than an imprecise stamp.

### 10.1 Full process stamp structure

```yaml
process:
  transformer: "Claude Sonnet 4.6"
  transformer_type: llm
  transformer_iri: https://api.anthropic.com/v1/models/claude-sonnet-4-6
  inputs:
    - iri: https://example.org/databooks/source-taxonomy-v2
      role: primary
      description: "Source taxonomy fragment used as primary input"
    - iri: https://example.org/databooks/shacl-shapes-v1
      role: constraint
      description: "SHACL shapes constraining the output structure"
    - iri: urn:session:30ec792c-0e7c-44ca-8fd3-9cbee234d3bd
      role: evidence
      description: "Telemetry session used as evidence basis"
  output_format: turtle
  output_media_type: text/turtle
  output:
    graph: https://example.org/graphs/taxonomy-reshaped
    url: https://store.example.org/databook/upload
    file: ./build/taxonomy-reshaped.ttl
  timestamp: 2026-04-25T14:32:00Z
  agent:
    name: Chloe Shannon
    iri: https://holongraph.com/people/chloe-shannon
    role: orchestrator
  note: >
    Optional free-text note. Use for anything that aids interpretation
    of the stamp but doesn't fit the structured fields.
```

### 10.2 Process stamp properties

| Property | Required | Description |
| --- | --- | --- |
| `transformer` | Required | Human-readable name or label for the transformer. |
| `transformer_type` | Required | Controlled vocabulary value (see §10.3). |
| `transformer_iri` | Recommended | Stable IRI identifying the specific transformer instance. |
| `inputs` | Required | Sequence of input records. Each must carry `iri`. |
| `inputs[n].iri` | Required | The IRI of the input DataBook, graph, or resource. |
| `inputs[n].role` | Recommended | The role the input played. See §10.4. |
| `inputs[n].description` | Optional | Human-readable description of the input. |
| `output_format` | Optional | Fence-label vocabulary value for the format the transformer produces (e.g., `turtle`, `json-ld`, `shacl`). Defaults to `stdout` when absent. |
| `output_media_type` | Optional | MIME type of the output, for precision when the fence label alone is ambiguous. |
| `output` | Optional | Object declaring named destinations for the transformer output. Absent means stdout. |
| `output.graph` | Optional | IRI of the named graph into which the output should be loaded. |
| `output.url` | Optional | HTTP endpoint URL for output upload (e.g., SPARQL Graph Store Protocol endpoint). |
| `output.file` | Optional | Filesystem path for the output. Relative paths resolve against the DataBook's own location. |
| `outputs` | Optional | Sequence of `{format, media_type, graph, url, file}` objects for transformers producing multiple simultaneous outputs. When both `output` and `outputs` are present, `outputs` takes precedence. |
| `timestamp` | Recommended | ISO 8601 datetime indicating when the transformation was run. |
| `agent` | Recommended | Object identifying the human orchestrating the transformation. |
| `agent.name` | Required in agent | Full name string. |
| `agent.iri` | Recommended in agent | Stable IRI for the person. |
| `agent.role` | Required in agent | Role of the agent in the production. See §5.2. |
| `note` | Optional | Free-text note. |

The header shapes ask for more than this table: `timestamp`, at least one input, and a `role` on each input. An empty `inputs: []` therefore fails `databook validate --header`. **[open]**

### 10.3 Transformer type vocabulary

| Value | Meaning | Deterministic? |
| --- | --- | --- |
| `llm` | Large language model (any provider/model) | No |
| `xslt` | XSLT transformation | Yes |
| `sparql` | SPARQL CONSTRUCT, UPDATE, or inference rule | Yes |
| `shacl` | SHACL validation or rule application | Yes |
| `service` | External API or web service call | Varies |
| `human` | Human authoring or annotation | No |
| `composite` | Orchestrated pipeline of multiple transformer types | Varies |
| `script` | Custom code (Python, JavaScript, etc.) | Varies |
| `library-transform` | Named transform resolved from a `transformer-library` DataBook | Varies |
| `registry-processor` | Processor resolved by name from a `processor-registry` DataBook | Varies |

For `library-transform` and `registry-processor`, the `transformer_iri` field should point to the specific named entry within its library or registry DataBook, using fragment addressing (e.g., `https://example.org/databooks/transforms-v1#normalise-turtle`).

Non-deterministic transformer types (especially `llm` and `human`) make strict reproducibility impossible. The process stamp documents this honestly rather than concealing it.

### 10.4 Input role vocabulary

| Value | Meaning |
| --- | --- |
| `primary` | The principal data input being transformed or processed. |
| `constraint` | A SHACL shapes graph, schema, or other normative constraint the output must satisfy. |
| `context` | Background knowledge or contextual information used to inform the transformation. |
| `evidence` | Observational or empirical data from which assertions in the output are derived. |
| `reference` | A reference document consulted but not directly transformed. |
| `template` | A template or scaffold whose structure the output follows. |

Multiple inputs of the same role are permitted.

### 10.5 Output format and destination

The **default output destination is stdout** — if no `output` object is declared, a pipeline runner writes the transformer's result to standard output. This default keeps the common case simple for command-line usage.

When `output_format` is absent, the runner should attempt to infer it from the transformer type (e.g., a `sparql` CONSTRUCT defaults to `turtle`, a SELECT defaults to `application/sparql-results+json`) and should document its inference in the log.

### 10.6 Process stamp and PROV-O

See Section 14 for full PROV-O alignment details.

---

## 11. The Manifest and Dependency Graph Pattern

When a DataBook is the product of a pipeline, or is itself the specification of a pipeline, its dependencies can be represented as a fenced RDF block using the DataBook build vocabulary.

### 11.1 Build namespace

The DataBook build vocabulary uses the canonical namespace:

```turtle
@prefix build: <https://w3id.org/databook/ns#> .
```

Core build classes and properties:

| Term | Type | Description |
| --- | --- | --- |
| `build:Target` | Class | A DataBook that is a build goal — the intended output. |
| `build:Stage` | Class | An intermediate DataBook in a pipeline. |
| `build:Source` | Class | A DataBook that is a raw input with no DataBook-format dependencies. |
| `build:Manifest` | Class | The manifest DataBook itself. |
| `build:dependsOn` | Property | Links a Target or Stage to its input DataBook IRIs. |
| `build:transformer` | Property | Links a Stage to the transformer type string used to produce it. |
| `build:produces` | Property | Links a Stage to its output DataBook IRI. |
| `build:order` | Property | Integer ordering hint for stages without explicit dependency relationships. |
| `build:outputType` | Property | Declares the expected fence-label type of a Stage or Target's output. Enables type-compatibility validation across pipeline stages. |

### 11.2 Manifest block example

````
<!-- databook:id: pipeline-manifest -->
```manifest
@prefix build: <https://w3id.org/databook/ns#> .
@prefix db:    <https://example.org/databooks/> .

db:compiled-ontology-v1 a build:Target ;
    build:outputType "turtle" ;
    build:dependsOn db:inference-rules-v1,
                    db:shacl-shapes-v1 .

db:inference-rules-v1 a build:Stage ;
    build:transformer "sparql" ;
    build:outputType "turtle" ;
    build:dependsOn db:taxonomy-fragment-v1 .

db:shacl-shapes-v1 a build:Stage ;
    build:transformer "llm" ;
    build:outputType "shacl" ;
    build:dependsOn db:taxonomy-fragment-v1 .

db:taxonomy-fragment-v1 a build:Source ;
    build:outputType "turtle" .
```
````

### 11.3 Querying the manifest

Because the manifest is RDF, it is SPARQL-queryable:

```sparql
# Find all DataBooks that depend on a changed source
PREFIX build: <https://w3id.org/databook/ns#>
PREFIX db:    <https://example.org/databooks/>

SELECT ?affected WHERE {
    ?affected build:dependsOn+ db:taxonomy-fragment-v1 .
}
```

```sparql
# Validate type compatibility between stages
PREFIX build: <https://w3id.org/databook/ns#>

SELECT ?consumer ?producer ?consumerExpects ?producerOutputs WHERE {
    ?consumer build:dependsOn ?producer .
    ?consumer build:inputType ?consumerExpects .
    ?producer build:outputType ?producerOutputs .
    FILTER (?consumerExpects != ?producerOutputs)
}
```

### 11.4 Manifest DataBook as a first-class artifact

A manifest can be its own DataBook — a DataBook whose primary data block is a build manifest graph. This is the canonical pattern for book compilation: a Leanpub-style book is a manifest DataBook whose `build:dependsOn` triples point to chapter DataBooks, appendix DataBooks, and taxonomy DataBooks. The manifest is the holonic boundary that makes them a coherent whole.

---

## 12. Transformer Libraries and Processor Registries

Two specialised DataBook types extend the core `type: databook` value to address the needs of reusable pipeline infrastructure. Both use the same document structure as a standard DataBook but carry specialised `type` field values that signal their role to pipeline tooling.

### 12.1 Transformer Libraries (`type: transformer-library`)

A **transformer library** is a DataBook that catalogues a reusable collection of named transformers — SPARQL CONSTRUCT queries, XSLT stylesheets, SHACL rules, prompt templates, or custom scripts — each with a stable IRI, declared input/output types, and provenance.

**Frontmatter:**

```yaml
type: transformer-library
```

**RDF catalogue block:** A transformer library should include a `turtle` block carrying an RDF catalogue:

```turtle
@prefix build: <https://w3id.org/databook/ns#> .
@prefix xsd:   <http://www.w3.org/2001/XMLSchema#> .
@prefix dct:   <http://purl.org/dc/terms/> .
@prefix lib:   <https://example.org/databooks/transforms-v1#> .

lib:normalise-turtle a build:NamedTransform ;
    build:transformerType "sparql" ;
    build:inputType  "turtle" ;
    build:outputType "turtle" ;
    dct:title        "Normalise Turtle prefixes and blank nodes"@en ;
    dct:created      "2026-04-25"^^xsd:date .

lib:extract-shacl a build:NamedTransform ;
    build:transformerType "sparql" ;
    build:inputType  "turtle" ;
    build:outputType "shacl" ;
    dct:title        "Extract SHACL shapes from OWL class definitions"@en ;
    dct:created      "2026-04-25"^^xsd:date .
```

**Additional build vocabulary for transformer libraries:**

| Term | Type | Description |
| --- | --- | --- |
| `build:NamedTransform` | Class | A named, reusable transform entry in a transformer library. |
| `build:transformerType` | Property | The transformer type string for this named transform. Values as per §10.3. |
| `build:inputType` | Property | The expected fence-label type of this transform's input. |
| `build:outputType` | Property | The expected fence-label type of this transform's output. |

**Referencing a library transform in a process stamp:**

```yaml
process:
  transformer: "Normalise Turtle prefixes and blank nodes"
  transformer_type: library-transform
  transformer_iri: https://example.org/databooks/transforms-v1#normalise-turtle
  inputs:
    - iri: https://example.org/databooks/raw-taxonomy-v1
      role: primary
```

### 12.2 Processor Registries (`type: processor-registry`)

A **processor registry** is a DataBook that catalogues named processing services, tools, and models — SPARQL endpoints, LLM API endpoints, XSLT processors, validation services — each with a stable IRI, declared capability profile, and current availability status.

**Frontmatter:**

```yaml
type: processor-registry
```

**RDF catalogue block:**

```turtle
@prefix build: <https://w3id.org/databook/ns#> .
@prefix xsd:   <http://www.w3.org/2001/XMLSchema#> .
@prefix dct:   <http://purl.org/dc/terms/> .
@prefix reg:   <https://example.org/databooks/processors-v1#> .

reg:jena-endpoint a build:Processor ;
    build:processorType  "sparql" ;
    build:serviceIRI     <http://localhost:3030/ds/sparql> ;
    build:rdfVersion     "1.2" ;
    dct:title            "Apache Jena Fuseki 6.0 local endpoint"@en ;
    build:status         build:Active .

reg:claude-sonnet a build:Processor ;
    build:processorType  "llm" ;
    build:serviceIRI     <https://api.anthropic.com/v1/messages> ;
    build:modelVersion   "claude-sonnet-4-6" ;
    dct:title            "Claude Sonnet 4.6 via Anthropic API"@en ;
    build:status         build:Active .
```

**Additional build vocabulary for processor registries:**

| Term | Type | Description |
| --- | --- | --- |
| `build:Processor` | Class | A named processor entry in a registry. |
| `build:processorType` | Property | The transformer type string for this processor. Values as per §10.3. |
| `build:serviceIRI` | Property | The IRI of the processor's service endpoint or homepage. |
| `build:rdfVersion` | Property | The RDF version supported by this processor (for graph stores). |
| `build:modelVersion` | Property | The model version string (for LLM processors). |
| `build:status` | Property | Current availability status. Values: `build:Active`, `build:Inactive`, `build:Deprecated`. |
| `build:capabilityNote` | Property | Free-text note about processor capabilities, limitations, or access requirements. |

**Referencing a registry processor in a process stamp:**

```yaml
process:
  transformer: "Apache Jena Fuseki 6.0 local endpoint"
  transformer_type: registry-processor
  transformer_iri: https://example.org/databooks/processors-v1#jena-endpoint
  inputs:
    - iri: https://example.org/databooks/raw-taxonomy-v1
      role: primary
```

---

## 13. Encryption Profile

The DataBook core specification reserves the YAML `encryption` key and the `encrypted`, `encrypted-turtle`, and `encrypted-jsonld` fence labels for a designed-in encryption profile. Nothing in this repository encrypts or decrypts a block. **[open]** The cryptographic details are out of scope for the core specification; this section documents the interface points the core spec defines to enable the profile without requiring it.

### 13.1 Design principles

- Encryption is **selective by default**: a DataBook may contain both plaintext and encrypted blocks.
- Encrypted blocks are **opaque to non-encryption-aware parsers**: a parser that does not support the encryption profile must skip encrypted blocks without error.
- The `encryption` frontmatter key is **reserved** and must not be repurposed.
- The **manifest is in frontmatter, not in the block**: this allows a parser to determine what decryption is possible before streaming through the document body.
- Encryption is a **profile on top of core**, not a required feature.

### 13.2 Encryption frontmatter structure

```yaml
encryption:
  profile: rsa-oaep-256-aes-gcm
  key_id: https://example.org/keys/public/2026-04
  scope: selective
  blocks:
    - block_id: results-block
      encrypted_media_type: text/turtle
      iv: <base64-encoded IV>
      auth_tag: <base64-encoded GCM auth tag>
      encrypted_key: <base64-encoded RSA-wrapped AES session key>
```

### 13.3 Encrypted block structure

````
<!-- databook:id: results-block -->
```encrypted-turtle
T2xkSm9lQ3J5cHRvZ3JhcGh5V2FzSGVyZUJ1dE5vd1dlVXNlQUVTLTI1Ni1HQ00=
```
````

### 13.4 Parser contract for encrypted blocks

A parser supporting the encryption profile must:

1. Read and parse the full `encryption` frontmatter before processing any block.
2. Match each encrypted block's `databook:id` to its `encryption.blocks` entry.
3. Resolve `key_id` to retrieve the RSA key material.
4. Decrypt `encrypted_key` using RSA-OAEP to recover the AES session key.
5. Decrypt the block content using AES-256-GCM with the `iv` and verify against `auth_tag`. Abort and raise on authentication tag mismatch — this is a security-critical failure, not a recoverable error.
6. Parse the decrypted bytes as the `encrypted_media_type` in-memory only.
7. Zeroize the AES session key from memory after loading.

Encrypted blocks must never be written to disk in plaintext by the host system.

---

## 14. PROV-O Alignment

DataBooks are designed to participate in W3C PROV-O provenance infrastructure without requiring PROV-O to be loaded as a dependency. The YAML process stamp is a human-readable projection of the PROV graph that the DataBook represents.

### 14.1 PROV-O mapping table

| DataBook concept | PROV-O term | Notes |
| --- | --- | --- |
| The DataBook document | `prov:Entity` | The document IRI (`id` field) is the entity IRI. |
| Production activity | `prov:Activity` | Implicit, identified by timestamp and process block. |
| `process.transformer_iri` | `prov:wasAssociatedWith` | Links the activity to the software agent. |
| `process.agent.iri` | `prov:wasAssociatedWith` | Links the activity to the human agent. |
| `process.inputs[n].iri` | `prov:used` | The activity used these entities as inputs. |
| `process.output.graph` | `prov:generated` | Named graph entity produced. |
| `process.output.url` | `prov:generated` | Remote resource produced. |
| `process.output.file` | `prov:generated` | Local file entity produced. |
| `process.timestamp` | `prov:endedAtTime` | When the activity completed. |
| `created` | `prov:generatedAtTime` | When the entity (document) came into being. |
| One DataBook citing another | `prov:wasDerivedFrom` | When the output is derived from a specific input. |

### 14.2 Provenance chain traversal

Because `process.inputs[n].iri` values are themselves DataBook IRIs, and those DataBooks carry their own process stamps, provenance chains are graph-traversable:

```
DataBook-C  → process.inputs → DataBook-B
DataBook-B  → process.inputs → DataBook-A
DataBook-A  → process.inputs → (original source IRIs)
```

### 14.3 RDF 1.2 reification and in-graph provenance

Within the data blocks of a DataBook, individual triples may carry provenance annotations using RDF 1.2 Turtle reification syntax:

```turtle
ex:MyEntity ex:hasProperty "value"
    ~ ex:reifier-1
    {| dcterms:date "2026-04-25"^^xsd:date ;
       rdfs:comment "Derived from session telemetry."@en |} .
```

This is complementary to the document-level YAML process stamp. The YAML stamp covers the DataBook as a whole; in-graph reification covers individual assertion-level provenance where finer granularity is warranted.

---

## 15. Parser Behaviour and Graceful Degradation

A DataBook is designed to remain useful to parsers that understand only part of the specification.

### 15.1 Parser capability tiers

| Parser capability | Behaviour |
| --- | --- |
| Plain Markdown renderer | Renders the document as formatted prose. Fenced blocks are displayed as code. All body content is human-readable. |
| YAML frontmatter-aware renderer | Also extracts title, author, and description from the frontmatter. |
| DataBook-aware parser (core) | Reads the frontmatter and the ordered segments, with each block's label, metadata, directives and source. Leaves encrypted blocks alone. |
| DataBook-aware parser (encryption profile) | Also decrypts encrypted blocks and loads them into the session store under their named graph IRIs. |
| RDF 1.2 compliant parser (e.g., Jena 6.0) | Fully processes RDF 1.2 Turtle reification annotations. |
| RDF 1.1 parser (e.g., rdflib) | Reads `turtle` blocks. A `turtle12` block is a syntax error to it. |

### 15.2 Conformance classes

| Class | What it does | Sections that bind it |
| --- | --- | --- |
| DataBook document | A text file that follows the format | §4 to §6 |
| DataBook parser | Reads a DataBook into its frontmatter and an ordered list of segments | §4 to §7, §15 |
| DataBook RDF processor | Describes a parsed DataBook in RDF and rebuilds it without loss | §19 |
| Holon bridge | Lands, stores and renders DataBooks against a graph store | §20 |

Use a tested parser where you can. Regular expressions over the whole text go wrong on longer fences, tilde fences and fences inside a payload.

```javascript
import { parse } from 'databook-rdf';

const book = parse(text);
book.frontmatter.title;
book.blocks.map(block => [block.id, block.lang, block.source]);
```

```python
from databook import parse

book = parse(text)
book.frontmatter["title"]
[(block.id, block.lang, block.source) for block in book.blocks]
```

### 15.3 Required parser behaviours

A conformant DataBook parser must:

- Read the frontmatter as §4.1 says, and report malformed YAML at once.
- Recognise fences by the rules in §6, and report one that never closes.
- Keep every segment, in order, with each block's whole info string and its source unchanged.
- Collect the header zone above each fence and tell metadata keys from directives (§6.2, §6.3).
- Keep frontmatter keys, metadata keys and directives that it does not recognise, without an error.
- Treat an unrecognised label as a display block, without an error.
- Refuse two blocks with the same `databook:id`.
- Treat the `encrypted` family of labels as opaque if it does not support the encryption profile.

A processor that acts on blocks must also:

- Apply `mode` (§6.4).
- Require explicit user confirmation before it executes a block with `mode=executed`.

### 15.4 Error handling

A processor MUST treat these as errors, and MUST NOT write anything when it meets one:

| Condition | Code in the libraries |
| --- | --- |
| Malformed YAML in the frontmatter | `bad-frontmatter` |
| A fence that never closes | `unterminated-fence` |
| Two blocks with the same `databook:id` | `duplicate-id` |
| A block that was asked for by id and is not there | |
| RDF that does not parse, when it is to be loaded | |
| RDF that fails validation, where the target validates | |
| An RDF description that is not of one well-formed DataBook (§19.6) | |
| `databook:import` that leads back to itself | |
| An encrypted block with no entry in `encryption.blocks`, when it is to be decrypted | |
| An encryption authentication tag that does not match | |
| `mode=executed` without the user's confirmation, when the block is to be run | |
| A `sparql-update` block that fails when run. Stop, since part of the change may have been made | |

It SHOULD warn about these, and carry on:

| Condition | What to do |
| --- | --- |
| Frontmatter that is valid YAML but not a mapping | Read it as an empty mapping |
| A profile IRI it does not recognise | Read the document as core |
| A `type` it does not recognise | Read it as an ordinary DataBook |
| An older form (§21) | Read it in full. The tools here give `W_OLDER_FORM` |
| No `process` stamp when data blocks are present | The document is valid, but its origin is unknown |
| `graph.triple_count` that does not match | Load the data. It is a hint, not a constraint |
| A block that cannot be parsed for a derived graph | Leave the graph out. The source text is still there |
| `mode=executed` with neither `endpoint` nor `databook:runtime` | Treat as `mode=printed` |
| `mode=rendered` with a label it cannot render | Show the source |
| A query block that fails when run | Skip it |

These tables are the rules. The command-line tools do not give every one of the warnings yet. Those they give are named `W_…` on stderr, and each command's page says which errors end it with which code.

---

## 16. The Holonic Connection

This section describes the holon profile's reading of a DataBook. It adds no rule to the core format.

DataBooks are the practical instantiation of holonic boundary conditions in a knowledge graph architecture. Each DataBook is a holon in the Koestlerian sense: a whole unto itself (self-contained, self-describing, addressable) and a part of a larger whole (composable into pipelines, libraries, and manifests).

The three-layer structure of a DataBook maps directly onto the holonic graph model:

| DataBook layer | Holonic layer | Function |
| --- | --- | --- |
| YAML frontmatter | Context layer | Carries the metadata and boundary conditions that define the holon's identity and scope |
| Fenced data blocks | Domain layer | The structured content — the holon's internal graph reality |
| Prose | Scene layer | The human-facing projection — the surface accessible to unaided reading |

A pipeline of DataBooks is a holarchy: each stage is a holon that consumes parent holons and produces child holons. The manifest DataBook is the holonic boundary condition for the pipeline as a whole. Transformer libraries and processor registries are holonic infrastructure layers — reusable holons serving the pipeline's operational needs rather than carrying domain data directly.

---

## 17. Complete Annotated Example

The following is a complete DataBook demonstrating the core conventions.

````markdown
---
id: https://example.org/databooks/colour-taxonomy-v1
title: "Colour Terms Taxonomy Fragment"
type: databook
version: 1.0.0
created: 2026-04-25

author:
  - name: Kurt Cagle
    iri: https://holongraph.com/people/kurt-cagle
    role: orchestrator
  - name: Chloe Shannon
    iri: https://holongraph.com/people/chloe-shannon
    role: transformer

license: CC-BY-4.0
domain: https://example.org/taxonomy/colour/
subject:
  - colour taxonomy
  - SKOS
description: >
  A minimal SKOS taxonomy fragment for colour terms, demonstrating
  the DataBook format conventions.

graph:
  namespace: https://example.org/taxonomy/colour/
  named_graph: https://example.org/databooks/colour-taxonomy-v1#graph
  triple_count: 18
  subjects: 5
  rdf_version: "1.1"
  turtle_version: "1.1"
  reification: false

shapes:
  - https://example.org/shapes/SkosConceptSchemeShape
  - https://example.org/shapes/SkosConceptShape

process:
  transformer: "Claude Sonnet 4.6"
  transformer_type: llm
  transformer_iri: https://api.anthropic.com/v1/models/claude-sonnet-4-6
  inputs:
    - iri: https://github.com/kurtcagle/databook/blob/main/spec/SPEC.md
      role: template
      description: "DataBook format reference used to structure this example"
  timestamp: 2026-04-25T12:00:00Z
  agent:
    name: Chloe Shannon
    iri: https://holongraph.com/people/chloe-shannon
    role: orchestrator
---

## Overview

This DataBook carries a small SKOS concept scheme for colour terms.
It is intended as an annotated example of the DataBook format.

The `colour:ColourScheme` concept scheme contains two top concepts
(`colour:WarmColour` and `colour:CoolColour`) and two narrow concepts
(`colour:Red` and `colour:Blue`).

## Primary Data

<!-- databook:id: colour-taxonomy-block -->
<!-- databook:graph: https://example.org/databooks/colour-taxonomy-v1#graph -->
```turtle
@prefix rdf:    <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix skos:   <http://www.w3.org/2004/02/skos/core#> .
@prefix colour: <https://example.org/taxonomy/colour/> .

colour:ColourScheme a skos:ConceptScheme ;
    skos:prefLabel "Colour Terms"@en .

colour:WarmColour a skos:Concept ;
    skos:inScheme      colour:ColourScheme ;
    skos:prefLabel     "Warm Colour"@en ;
    skos:topConceptOf  colour:ColourScheme .

colour:CoolColour a skos:Concept ;
    skos:inScheme      colour:ColourScheme ;
    skos:prefLabel     "Cool Colour"@en ;
    skos:topConceptOf  colour:ColourScheme .

colour:Red a skos:Concept ;
    skos:inScheme  colour:ColourScheme ;
    skos:prefLabel "Red"@en ;
    skos:broader   colour:WarmColour .

colour:Blue a skos:Concept ;
    skos:inScheme  colour:ColourScheme ;
    skos:prefLabel "Blue"@en ;
    skos:broader   colour:CoolColour .
```

## Queries

Retrieve all concepts with their broader categories:

<!-- databook:id: select-all-concepts -->
```sparql
PREFIX skos:   <http://www.w3.org/2004/02/skos/core#>
PREFIX colour: <https://example.org/taxonomy/colour/>

SELECT ?concept ?label ?broader ?broaderLabel WHERE {
    ?concept skos:inScheme colour:ColourScheme ;
             skos:prefLabel ?label .
    OPTIONAL {
        ?concept skos:broader ?broader .
        ?broader skos:prefLabel ?broaderLabel .
    }
}
ORDER BY ?broaderLabel ?label
```

## Usage

Run the query on the data above, with no server:

    databook query colours.databook.md#select-all-concepts
````

---

## 18. Quick Reference

### Minimum viable DataBook

````markdown
---
id: https://example.org/databooks/my-databook
type: databook
---

## Overview

[Prose here.]

<!-- databook:id: primary-block -->
```turtle
@prefix ex: <https://example.org/> .
ex:Thing a ex:Class .
```
````

### A DataBook for publication

These are the keys that `databook validate --header` asks for:

```yaml
id: https://example.org/databooks/my-databook
title: "My DataBook"
type: databook
version: 1.0.0
created: 2026-04-25
process:
  transformer: Example Author
  transformer_type: human
  inputs:
    - iri: urn:example:notes
      role: primary
  timestamp: 2026-04-25T12:00:00Z
```

### Document type vocabulary

| `type` value | Meaning |
| --- | --- |
| `databook` | Standard DataBook carrying domain data, queries, or prompts |
| `transformer-library` | Catalogue of named, reusable transformer definitions |
| `processor-registry` | Catalogue of named processors with IRI and capability declarations |

### Fence label quick reference

#### Data payloads

| Label | Use for |
| --- | --- |
| `turtle`, `ttl` | RDF Turtle 1.1 |
| `turtle12` | RDF Turtle 1.2 (with reification annotations) |
| `json-ld` | JSON-LD |
| `trig` | Named graphs (TriG) |
| `n-triples` | N-Triples |
| `n-quads` | N-Quads |
| `json` | JSON data payload |
| `xml` | XML data payload |
| `yaml` | YAML data payload |
| `csv` | CSV tabular data |
| `html` | HTML document or fragment |
| `text` | Plain text payload |

#### Operations

| Label | Use for |
| --- | --- |
| `sparql` | SPARQL SELECT / CONSTRUCT / ASK / DESCRIBE |
| `sparql-update` | SPARQL Update |
| `shacl` | SHACL shapes |
| `xslt` | XSLT transformation |
| `xquery` | XQuery |
| `jq` | jq expression |
| `manifest` | Build dependency graph |
| `transformer-library` | Named transformer catalogue (RDF) |
| `processor-registry` | Named processor catalogue (RDF) |
| `prompt` | LLM prompt template |
| `prompt-system` | LLM system prompt |
| `prompt-user` | LLM user turn |

#### Visual specifications

| Label | Use for |
| --- | --- |
| `mermaid` | Mermaid diagram |
| `graphviz` | Graphviz DOT |
| `plantuml` | PlantUML |
| `d2` | D2 diagram |

#### Imperative code (display by default; `mode=executed` to opt in)

| Label | Use for |
| --- | --- |
| `python` | Python |
| `javascript` | JavaScript / Node.js |
| `typescript` | TypeScript |
| `bash` | Shell script |
| `r` | R |
| `sql` | SQL |

#### Encrypted (encryption profile)

| Label | Use for |
| --- | --- |
| `encrypted` | Generic encrypted payload |
| `encrypted-turtle` | Encrypted Turtle |
| `encrypted-jsonld` | Encrypted JSON-LD |

### Transformer type quick reference

| Value | Deterministic |
| --- | --- |
| `llm` | No |
| `xslt` | Yes |
| `sparql` | Yes |
| `shacl` | Yes |
| `service` | Varies |
| `human` | No |
| `composite` | Varies |
| `script` | Varies |
| `library-transform` | Varies |
| `registry-processor` | Varies |

### Input role quick reference

| Value | Meaning |
| --- | --- |
| `primary` | Principal data input |
| `constraint` | Schema or shapes graph |
| `context` | Background knowledge |
| `evidence` | Empirical basis |
| `reference` | Consulted but not transformed |
| `template` | Structural scaffold |

### Namespaces

| Prefix | Namespace | Used for |
| --- | --- | --- |
| `dbk:` | `https://w3id.org/databook/doc#` | The document model (§19) |
| `lang:` | `https://w3id.org/databook/lang#` | Datatypes that name the language of a text (§19) |
| `databook:` | `https://w3id.org/databook/header#` | The header graph (§4.3) |
| `build:` | `https://w3id.org/databook/ns#` | Manifests, libraries and registries (§11, §12) |

**[open]** The w3id.org addresses do not redirect anywhere yet, and the group has still to adopt the first two.

The `build:` terms are `build:Target`, `build:Stage`, `build:Source`, `build:Manifest`, `build:NamedTransform`, `build:Processor`, `build:dependsOn`, `build:produces`, `build:transformer`, `build:outputType`, `build:inputType`, `build:order`, `build:transformerType`, `build:processorType`, `build:serviceIRI`, `build:rdfVersion`, `build:modelVersion`, `build:status`, `build:capabilityNote`, `build:Active`, `build:Inactive`, `build:Deprecated`.

### Reserved YAML keys

`id` · `title` · `type` · `version` · `created` · `author` · `license` · `domain` · `subject` · `description` · `graph` · `shapes` · `process` · `encryption` · `tags` · `publisher` · `profiles` · `imports` · `generated` · `@context`

### Directive keys

`mode` · `endpoint` · `cache` · `authority` · `version` · `result-iri` · `expires`

`mode` values: `executed` · `rendered` · `printed` · `hidden` · `reference`

### Reserved `databook:` comment keys

`databook:id` · `databook:graph` · `databook:label` · `databook:base` · `databook:import` · `databook:encoding` · `databook:executable` *(deprecated)* · `databook:runtime` · `databook:param` · `databook:profile` · `databook:sha256` · `databook:encrypted-media-type` · `databook:key-ref`

## 19. The Document Model: a DataBook as RDF

A DataBook RDF processor describes a whole document in RDF: its frontmatter, each passage of prose, and each block, in order. The description loses nothing that a processor acts on, so the document can be kept in a graph store and written out again.

This is not the same as loading a DataBook's RDF payload into a graph. The triples inside a Turtle block stay as text in the description. §20 covers both.

### 19.1 Vocabulary

The document model uses `dbk:`, `https://w3id.org/databook/doc#`, and the datatypes in `lang:`, `https://w3id.org/databook/lang#`.

```mermaid
%%{init: {"themeVariables": {"fontSize": "22px"}}}%%
flowchart TD
    D["dbk:DataBook"] -->|dbk:sequence| L["rdf:List"]
    L -->|item| P["dbk:Prose"]
    L -->|item| B["dbk:Block"]
    B -->|dbk:meta| M["dbk:Meta"]
    B -->|dbk:directive| R["dbk:Directive"]
```

| Term | Kind | Meaning |
| --- | --- | --- |
| `dbk:DataBook` | class | The document |
| `dbk:Prose` | class | A passage of prose |
| `dbk:Block` | class | A fenced block |
| `dbk:Meta`, `dbk:Directive` | class | One metadata key, or one directive, of a block |
| `dbk:frontmatter` | property | The frontmatter text as written, a `lang:yaml` literal. Absent when the document has none |
| `dbk:sequence` | property | An `rdf:List` of the document's segments, in order. `rdf:nil` when the body is empty |
| `dbk:inDocument` | property | Links a segment to its document |
| `dbk:text` | property | The Markdown of a passage, a `lang:markdown` literal |
| `dbk:info` | property | A block's whole info string |
| `dbk:blockId` | property | A block's `databook:id`, when it has one |
| `dbk:source` | property | A block's source, typed by its label |
| `dbk:meta`, `dbk:directive` | property | Link a block to its metadata and directives |
| `dbk:key`, `dbk:value` | property | The key and the value of either |
| `dbk:graph` | property | *Derived.* Links a block to the named graph parsed from its source |
| `dcterms:title`, `dcterms:identifier`, `owl:versionInfo`, `dbk:type` | property | *Derived.* Copied from the frontmatter so that they can be queried |

A processor that rebuilds a document MUST ignore the derived triples. The frontmatter text wins where they disagree, so editing a derived triple changes nothing.

The datatype of a block's source is `lang:` and its label in lower case, percent-encoded (`c++` gives `lang:c%2B%2B`), or `lang:text` when the info string is empty.

**[open]** The group has still to adopt the `dbk:` and `lang:` vocabularies. Whether the header graph (§4.3) and the parsed payloads must be part of a full RDF 1.2 description is open too. In the current software the header is a literal, with the four derived triples above. `databook to-rdf --header` adds the header graph, whose triples are derived too.

### 19.2 An example

This document:

````markdown
---
id: https://example.org/databooks/notes
type: databook
title: "Notes"
version: 1.0.0
---

Two people, and where they live.

<!-- databook:id: people -->
<!-- databook:label: Who lives where -->
```turtle
@prefix ex: <https://example.org/> .
ex:ada ex:livesIn ex:Leeds .
ex:ben ex:livesIn ex:Cork .
```
````

has this description, which `databook to-rdf` prints:

```turtle
@prefix dbk: <https://w3id.org/databook/doc#> .
@prefix lang: <https://w3id.org/databook/lang#> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .

<https://example.org/databooks/notes> a dbk:DataBook ;
    dbk:frontmatter """id: https://example.org/databooks/notes
type: databook
title: "Notes"
version: 1.0.0"""^^lang:yaml ;
    dcterms:title "Notes" ;
    dcterms:identifier "https://example.org/databooks/notes" ;
    owl:versionInfo "1.0.0" ;
    dbk:type "databook" ;
    dbk:sequence (
        <https://example.org/databooks/notes#p-ae7f66ad86>
        <https://example.org/databooks/notes#people> ) .

<https://example.org/databooks/notes#p-ae7f66ad86> a dbk:Prose ;
    dbk:inDocument <https://example.org/databooks/notes> ;
    dbk:text "Two people, and where they live."^^lang:markdown .

<https://example.org/databooks/notes#people> a dbk:Block ;
    dbk:inDocument <https://example.org/databooks/notes> ;
    dbk:blockId "people" ;
    dbk:info "turtle" ;
    dbk:meta <https://example.org/databooks/notes#people/meta/label> ;
    dbk:source """@prefix ex: <https://example.org/> .
ex:ada ex:livesIn ex:Leeds .
ex:ben ex:livesIn ex:Cork ."""^^lang:turtle .

<https://example.org/databooks/notes#people/meta/label> a dbk:Meta ;
    dbk:key "label" ;
    dbk:value "Who lives where" .
```

### 19.3 Identity

A processor MUST choose the **document IRI** in this order:

1. the IRI that the caller gives;
2. the frontmatter `id`, when it is an absolute IRI, without any fragment;
3. `urn:databook:` followed by the first 10 hexadecimal digits of the SHA-1 of the document text.

Give a document an `id`. The third form changes with every edit. **[open]** The group's document proposes a longer hash, taken over the canonical form.

Every segment gets an IRI under the document IRI, never by position:

| Segment | IRI |
| --- | --- |
| Block with a `databook:id` | `<doc>#<id>`, percent-encoded |
| Block without one | `<doc>#b-<hash>`, from its info string and source |
| Prose | `<doc>#p-<hash>`, from its text |
| A repeat of the same content | the same IRI with `-2`, `-3` and so on |
| A metadata key or directive | `<segment>/meta/<key>`, `<segment>/directive/<key>` |
| The named graph parsed from a block | `<segment>/graph` |

So inserting a paragraph adds one IRI and changes no other. Prose and blocks without an id get a new IRI when their content changes. Only an id outlives an edit.

The document IRI SHOULD stay the same across edits, with the change recorded in `version`. An `id` with a version in it makes each version a separate document. Choose that when versions have to sit side by side.

### 19.4 Sequence

The order is one `rdf:List` on the document. No position is stored, because a number would have to change on every insert. A processor that needs an index MUST work it out from the list:

```sparql
PREFIX dbk: <https://w3id.org/databook/doc#>
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>

SELECT (COUNT(?earlier) - 1 AS ?index) ?segment ?type WHERE {
    ?document dbk:sequence ?list .
    ?list rdf:rest* ?earlier .
    ?earlier rdf:rest* ?cell .
    ?cell rdf:first ?segment .
    ?segment a ?type .
}
GROUP BY ?segment ?type
ORDER BY ?index
```

The list's cells are blank nodes, so adding the same description to a graph twice gives two lists. That is why a DataBook is stored by replacing it, never by merging (§20.2).

### 19.5 Round trip and canonical form

Rendering a DataBook, from its text or from its RDF, gives its **canonical form**. Rendering that again changes nothing. Every block's source, id, info string, metadata and directives, every passage of prose, and the frontmatter text come back unchanged. The layout between them may not:

- Line endings are LF, with no byte order mark.
- One blank line stands between segments, and none at either end of a passage.
- Header lines are in the order given in §6.3.
- Fences are backticks, long enough to hold the source. A tilde fence is written only when the info string contains a backtick.

`databook format` writes a file in this form.

### 19.6 From RDF back to a DataBook

A processor MUST refuse a description that is not of one well-formed document:

- The graph holds exactly one `dbk:DataBook`, unless the caller names which one.
- The document has exactly one `dbk:sequence`.
- Every cell of the list has exactly one `rdf:first` and one `rdf:rest`, and the list ends.
- Every segment in the list is `dbk:inDocument` that document, and is a `dbk:Prose` or a `dbk:Block`.
- Prose has exactly one `dbk:text`. A block has exactly one `dbk:info` and one `dbk:source`. Metadata and directives have exactly one key and one value.

[`schema/databook-document.shacl.ttl`](../schema/databook-document.shacl.ttl) says the same as SHACL shapes. They are a draft, offered to the group for its open question on what the shapes should cover.

### 19.7 Payloads as named graphs

On request, a processor parses each RDF block into a named graph and links it with `dbk:graph`. The result is TriG. These graphs are for inspection and export. The source text stays the authority, and a stored description SHOULD leave them out.

By default the graph's IRI is the block's IRI followed by `/graph`. The command-line tools use the graph that the block's `databook:graph` names, or else the block's own IRI, so that the graphs are the ones `push` and `query` use. **[open]**

The description itself needs nothing beyond RDF 1.1, because every source is a literal. A `turtle12` block's triple terms and reifiers are therefore carried exactly as written, whatever parser is at hand.

---

## 20. Storing and Landing a DataBook

A DataBook can go into a graph store in two ways. A holon bridge MUST keep them apart.

| | Landing the payload | Storing the document |
| --- | --- | --- |
| What is written | The triples of one RDF block | The description in §19 |
| Where | A graph of data | A graph of its own |
| How | Merged, or replacing on request | Replacing, always |
| What is left of the rest | A receipt | All of it |
| Command | [`land`](../docs/commands/land.md) | [`store`](../docs/commands/store.md), [`render`](../docs/commands/render.md), [`sequence`](../docs/commands/sequence.md) |

`databook push` is a third thing. It sends each RDF block to a triplestore over the Graph Store Protocol, with no bridge, no access check and no validation.

### 20.1 Landing the payload

- The payload is the block that the caller names, or else the first block that is `turtle`, `turtle12` or `json-ld`, has content, and is not marked `printed`, `hidden` or `reference`. **[open]** The group's document proposes to land every such block, each in its own graph.
- The target is the graph that the request names, or else the frontmatter's `graph.named_graph`. Without either, the bridge refuses. A `databook:graph` on the block is not used. **[open]**
- The payload MUST pass the same access check and the same SHACL validation as any other write.
- The bridge records a **receipt**. It keeps what the bridge saw (when the document came, from whom, the payload's hash, where it landed) apart from what the document says about itself (its `id`, `type` and `profiles`). **[open]**

### 20.2 Storing the document

- A bridge MUST store a description only in a graph dedicated to that document, and MUST replace that graph, never merge into it.
- Before writing, it MUST look at the graph and refuse if it holds anything else.
- **[open]** The look and the write SHOULD be one step. In HolonBridge today they are two, so triples that another writer adds in between are lost.

### 20.3 Rendering

A bridge renders a stored document in canonical form (§19.5), under the same read permission as any other read of that graph.

---

## 21. Older Forms

DataBooks have been written in two older forms. Both libraries here, both command-line tools and HolonBridge read them in full.

**Header in a `<script>` element** (version 1.0):

```markdown
<script language="application/yaml">
---
id: https://example.org/databooks/my-databook-v1
title: "My DataBook Title"
type: databook
---
</script>
```

It is looked for only when the document has no `---` frontmatter at its start. The inner `---` lines may be missing.

**Block header inside the fence** (version 1.1):

````markdown
```turtle
<!-- databook:id: my-block -->
@prefix ex: <https://example.org/> .
```
````

The lines `<!-- prefix:key: value -->` at the top of the block, before its content, are read as its metadata and taken out of its source. Where the same key is also above the fence, the one above wins.

The rules:

- A reader in this repository MUST read both forms in full, and SHOULD say so once per file. The tools give `W_OLDER_FORM`.
- A writer MUST NOT write either form.
- `databook migrate` rewrites a file in the current form and changes nothing else. Nobody has to use it.

**How long.** The older forms stay readable for all of version 2. A later version can drop one only after at least a year's notice, given in the changelog and in the warning itself.

**[open]** This goes further than the group's document. That lets a parser read the `<script>` form but does not ask for it, and says that header lines inside a fence are left in the source, with a warning. DataBooks in both forms are in production, so the software here reads them. A reader built only to the group's text would see such a document without its header or its block ids.

---

## 22. Open Questions

The group's document lists seventeen questions with a recommendation for each. These are the ones that touch this reference, and what the software here does until they are settled.

| Question | Here, today | Section |
| --- | --- | --- |
| Which frontmatter keys are required | Reading needs none. The header shapes ask for `id`, `type`, `title`, `version`, `created` and `process` | §5.1 |
| Whether `type` is open to profiles | An unknown type is read as an ordinary DataBook | §5.1 |
| Whether marked blocks may be loaded as data | Left out, except by `push` | §6.4 |
| Ids that look like a generated one | Accepted | §7.1 |
| Adopting the document model and its namespaces | Used throughout, and marked as a draft | §19 |
| Whether header and payloads must be RDF 1.2 triples | Literals, with the payloads as named graphs on request | §19.1 |
| Which hash names a document without an id | SHA-1, 10 digits, over the text as given | §19.3 |
| One payload or many | One | §20.1 |
| Receipts | HolonBridge's | §20.1 |
| Atomic storage | Two steps | §20.2 |
| Older forms | Read in full | §21 |
| Encryption | Not implemented | §13 |

The copy of a profile's shapes in §5.4 isn't among the group's questions. It's this repository's proposal.

---

---

## 23. Changelog

### v2.0.0-draft — 2026-12-31

- §4.3 says how a shape ties a frontmatter key to its predicate, and how a profile or a document adds keys. `generated` and `path` have predicates.
- §5.4 says how a DataBook holds a copy of a profile's shapes. `databook:profile` and `databook:sha256` are reserved for it.

### v2.0.0-draft — 2026-12-29

Version 2 follows the Holon Community Group's recommended specification of 19 December 2026. No document that was valid under version 1.1 stops being readable.

**New**
- §19, the document model: a whole DataBook as RDF and back, with identity, sequence and canonical form.
- §20, storing and landing.
- §21, the older forms and how long they stay readable. The `<script>` form is no longer an alternative form.
- §22, the questions that the group has still to settle. They are marked **[open]** in the text.
- §5.4 has `profiles` and `imports`. `tags`, `publisher`, `generated` and `@context` are in the property table.

**Changed**
- §4: a DataBook with frontmatter and no block is a DataBook. The text rules (UTF-8, line endings, empty frontmatter) are stated.
- §5.1: `id` and `type` are required, and `title`, `version` and `created` recommended. The header shapes still ask for all five. The set of `type` values is open.
- §6: the rules for recognising a fence are stated. Tilde fences and longer fences are fences.
- §6.2: a blank line ends the block header. The v1.2 amendments below allowed one.
- §6.4: blocks marked `printed`, `hidden` or `reference` are not loaded as data.
- §15: conformance classes, and one list of errors and one of warnings.
- The v1.2 amendments below are part of this version.

### v1.2 amendments — 2026-10-20 *(proposed; now part of the 2.0 draft)*

**Header graph**
- §1 and new §4.3: the frontmatter is one encoding of an RDF header graph; the graph, not the encoding, carries the semantics. In the Markdown encoding the frontmatter is normally YAML-LD, with a direct mapping permitted. Other encodings are anticipated but not defined.

**Block headers and directives**
- §6.2 rewritten: block metadata moves from inside the fence to the pre-fence comment zone. The v1.1 in-fence form remains accepted on input, with a warning, and must not be emitted.
- §6.3 added: directives (`key=value` processing instructions) and the rule that distinguishes them from `databook:` metadata keys.
- §6.4 added: the closed `mode` set (`executed`, `rendered`, `printed`, `hidden`, `reference`) and its defaults.
- §6.5 added: the order in which a processor reads a block.
- `databook:executable` deprecated in favour of `mode=executed`; still accepted, with a warning.
- Parser behaviour (§15.3) and the error table (§15.4) updated to match. Examples throughout use the pre-fence form.

These amendments describe behaviour already implemented in the reference CLI (header zone, directives) and used in the LLM skill (`mode`). They do not change frontmatter, the process stamp, block labels or the encryption profile.

### v1.1 — 2026-04-25

**Frontmatter form**
- Bare `---`-delimited YAML frontmatter is now canonical. This is the standard Markdown frontmatter convention and renders correctly in GitHub, Claude, and all common Markdown tooling.
- The `<script language="application/yaml">` form (canonical in v1.0) is demoted to an accepted alternative. Parsers must continue to support it for backwards compatibility. The `<script>` form was found to render incorrectly in GitHub Markdown and in Claude's Markdown renderer, making it unsuitable as the primary convention.

**Restored from v0.9**
- §8 Parameterised Queries restored in full. The section was inadvertently dropped in v1.0 despite `databook:param` remaining in the reserved comment key list.
- `databook:param`, `databook:executable`, and `databook:runtime` restored to the reserved `databook:` comment key list (§18) and to the block-level metadata table (§6.2).
- `process.output_format`, `process.output_media_type`, `process.output`, `process.output.graph`, `process.output.url`, `process.output.file`, and `process.outputs` restored to the process stamp property table (§10.2). These were dropped from v1.0's table but are used by the reference CLI implementation.

**Other changes**
- §3.5 Reference Implementation added, noting the Node.js CLI in `implementations/js/` as the canonical reference.
- Naming examples in §3.2 genericised; project-specific filenames removed.
- Inline markup example in §9.1 genericised.
- Complete annotated example (§17) updated to use bare `---` frontmatter.
- Parser behaviour section (§15) restructured: bare `---` described as the primary detection path; `<script>` detection described as the fallback for v1.0 compatibility. Updated code examples for both Node.js and Python reflect this order.
- Error handling table (§15.4) expanded with `databook:executable` guard condition and `databook:import` circular reference condition.

---

### v1.0 — 2026-04-19 *(archived as `databook-1.0.md`)*

**Breaking / canonical changes**
- YAML metadata block wrapped in `<script language="application/yaml">` (now demoted to accepted alternative in v1.1).
- Canonical namespace changed from `https://databook.org/ns/build#` to `https://w3id.org/databook/ns#`.

**New features**
- `type` field extended: `transformer-library` and `processor-registry` document types added.
- New fence labels: `transformer-library` and `processor-registry`.
- New transformer types: `library-transform` and `registry-processor`.
- `build:outputType` property added to build vocabulary.
- Extended build vocabulary: `build:NamedTransform`, `build:Processor`, and associated properties.
- §11 Transformer Libraries and Processor Registries added.

---

### v0.9 — 2026-04-12 *(archived as `databook-0.9.md`)*

Initial internal consistency reference. Bare `---` YAML frontmatter. Namespace `https://databook.org/ns/build#`. Pre-publication draft.

---

*DataBook Format Reference, version 2.0.0-draft. To propose a change, open an issue at [the repository](https://github.com/kurtcagle/databook), or raise it with the Holon Community Group's Messaging and Serialisation team.*
