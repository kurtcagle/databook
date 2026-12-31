---
id: https://w3id.org/databook/header#
title: "Holon DataBook Header Shapes (SHACL 1.2) — DataBook v2.0 Draft Module"
type: databook
version: 2.0.0-alpha.4
created: 2026-08-24
description: >
  SHACL 1.2 shapes mapping the DataBook YAML frontmatter (spec:
  github.com/kurtcagle/databook) onto RDF properties in a dedicated
  namespace, https://w3id.org/databook/header# (databook:) — not the core
  Holon Graph Architecture ontology namespace, and, as of 2026-09-07, no
  longer under holon/ at all. The header-projection namespace isolates
  DataBook-spec churn from any single architecture's term-space while the
  frontmatter — HGA context layer L3, for a DataBook produced under the
  holon profile — is lifted into an RDF 1.2 databook:DataBookHeader node.
  Every property shape carries an IRI, sh:name, and sh:codeIdentifier (the
  literal YAML key path), and the shapes graph declares its namespace
  prefixes via sh:declare. Re-homed 2026-09-07 (v2.0.0-alpha.2) from
  https://w3id.org/holon/databook# to this DataBook-owned namespace, per
  the profile model proposed in the DataBook Specification Primer (S4):
  the header projection is what every DataBook does regardless of
  architecture, so it belongs to DataBook core, not to any one profile.
  The vacated holon/ namespace is available to become the Holon Graph
  Architecture's own profile IRI (primer S4.6); not yet published as one.
  Proposed as a candidate building block for DataBook v2.0, offered for
  review by the HCG DataBook WG; supersedes an earlier same-day draft
  published directly under the core holon: namespace (see process.inputs
  and process.note below).
domain: https://w3id.org/databook/header#
subject:
  - SHACL 1.2
  - RDF 1.2
  - HGA context layer
  - DataBook v2.0
tags:
  - shacl
  - holon-bridge
  - databook
  - rdf12
  - v2-draft
shapes:
  - https://w3id.org/databook/header#DataBookHeaderShape
  - https://w3id.org/databook/header#ProcessStampShape
  - https://w3id.org/databook/header#GraphMetadataShape
graph:
  namespace: https://w3id.org/databook/header#
  named_graph: https://w3id.org/databook/header#graph
  triple_count: 916
  subjects: 118
  rdf_version: "1.1"
  turtle_version: "1.1"
  reification: false
  validator_note: >
    Shapes conform to the SHACL 1.2 Core vocabulary (sh:codeIdentifier,
    sh:declare) but the Turtle serialisation itself uses no RDF 1.2
    reification syntax, so any RDF 1.1- or 1.2-compliant parser (rdflib,
    N3.js, Apache Jena) can load it without a workaround. Parsed and
    triple-counted with rdflib 7.x prior to publication.
process:
  transformer: "Claude Sonnet 5"
  transformer_type: llm
  transformer_iri: https://api.anthropic.com/v1/models/claude-sonnet-5
  inputs:
    - iri: https://www.w3.org/TR/2026/WD-shacl12-core-20260803/
      role: constraint
      description: "SHACL 1.2 Core Working Draft — normative vocabulary for sh:codeIdentifier, sh:declare, and property-shape IRI conventions."
    - iri: https://github.com/kurtcagle/databook/blob/main/spec/databook-property-reference.databook.md
      role: reference
      description: "Canonical db: namespace YAML frontmatter to RDF mapping — source field inventory for this databook: reprojection."
    - iri: https://ontologist.io/ns/holon/shapes/databook-header-v1
      role: reference
      description: "Prior same-day draft of this shapes module, published directly under the core holon: (ontologist.io/ns/holon#) namespace; superseded after a namespace-design discussion (see process.note)."
    - iri: https://w3id.org/holon/databook/primer
      role: template
      description: "The DataBook Specification Primer, S4 -- proposed the profile model this re-home implements: the header projection is core, not any one architecture's profile, so it belongs under a DataBook-owned namespace."
  timestamp: 2026-09-07T20:00:00Z
  agent:
    name: Kurt Cagle
    role: orchestrator
  note: >
    2026-12-31 (v2.0.0-alpha.4): added databook:generated and databook:path,
    two frontmatter keys that had no predicate. Every property shape and node
    shape has an sh:description of what the value means. sh:intent states the
    rules that no constraint checks, and sh:agentInstruction says what an agent
    should do with the field. They are for a person or an agent that has only
    the shapes.

    2026-09-07 (v2.0.0-alpha.3): added databook:profile (an sh:IRI property
    shape for profiles[], per the DataBook Specification Primer S16 item
    14) and databook:typeToken (a class-level annotation replacing the
    hand-maintained YAML-type-token-to-class table in lib/reify.js with a
    shapes-derived one, per S16 item 8/item 6 of the CLI-impact review --
    a profile-defined document type is now recognised the moment its class
    declares a typeToken, no code change required). Neither widens
    DataBookHeaderShape-type's sh:in enumeration, which remains a
    separate, fixed list; see that property shape's own comment.

    2026-09-07 (v2.0.0-alpha.2): re-homed from https://w3id.org/holon/databook#
    to this namespace. The 2026-08-24 note below explains why the header
    projection was already kept out of the core HGA ontology namespace; the
    same reasoning extends one step further under the profile model the
    primer proposes -- the header projection is what every DataBook does,
    regardless of which architecture (if any) it is produced under, so it
    is DataBook core rather than a holon-specific bridge. owl:priorVersion
    on the shapes graph subject now carries both prior IRIs. No property
    shape, cardinality, or sh:codeIdentifier changed; only the namespace.

    2026-08-24 (v2.0.0-alpha.1): reworked onto a dedicated bridge namespace
    following a design discussion: the core HGA ontology should stay free of
    DataBook-spec churn and generic term collisions (title, version, role,
    timestamp, etc.), and DataBook's own build: vocabulary
    (w3id.org/databook/ns#) is architecture-agnostic pipeline vocabulary, not
    HGA-context-layer semantics. Framed as the start of a DataBook v2.0 line,
    offered as a candidate module for the HCG DataBook WG (lead: Mark Hebert)
    alongside the Harmonization WG's cross-ontology consistency remit. Also
    fixed the version property shape's regex, which previously rejected
    semver pre-release tags like the one this very document now uses.
  output_format: shacl
  output_media_type: text/turtle
---

## Vocabulary Index

Classes and properties defined by the shapes below, sorted alphabetically
first by class, then by property. `Code Identifier` reproduces the
`sh:codeIdentifier` literal on the corresponding property shape verbatim.

| Class | Property | Code Identifier | Description |
|---|---|---|---|
| databook:AgentStamp | databook:agentIri | `process.agent.iri` | Stable IRI identifying the orchestrating agent, when distinct from the transformer itself. |
| databook:AgentStamp | databook:agentName | `process.agent.name` | Display name of the orchestrating agent, when distinct from the transformer itself. |
| databook:AgentStamp | databook:agentRole | `process.agent.role` | Role of the orchestrating agent: orchestrator, contributor, reviewer, or validator. |
| databook:AuthorStamp | databook:authorIri | `author[].iri` | Stable IRI identifying this contributor. |
| databook:AuthorStamp | databook:authorName | `author[].name` | Full name of this contributor. |
| databook:AuthorStamp | databook:authorRole | `author[].role` | Role of this contributor: orchestrator, transformer, reviewer, editor, or contributor. |
| databook:DataBookHeader | databook:author | `author[]` | List of contributors to the DataBook; each entry conforms to AuthorStamp. |
| databook:DataBookHeader | databook:created | `created` | Calendar date the DataBook was authored or generated (YYYY-MM-DD). |
| databook:DataBookHeader | databook:description | `description` | One-paragraph abstract for catalogue and discovery use. |
| databook:DataBookHeader | databook:domain | `domain` | IRI of the primary ontology namespace the data blocks instantiate. |
| databook:DataBookHeader | databook:generated | `generated` | When a machine-made DataBook was written. |
| databook:DataBookHeader | databook:graph | `graph` | Metadata about the primary RDF graph payload; conforms to GraphMetadata. |
| databook:DataBookHeader | databook:imports | `imports[]` | IRIs of other DataBooks whose prefix declarations and namespace context this document inherits. |
| databook:DataBookHeader | databook:license | `license` | SPDX identifier or IRI of the licence governing the DataBook's content. |
| databook:DataBookHeader | databook:path | `path` | Logical path of the DataBook in a collection. |
| databook:DataBookHeader | databook:process | `process` | Provenance stamp of the transformer that produced the DataBook; conforms to ProcessStamp. |
| databook:DataBookHeader | databook:publisher | `publisher` | Organisation or person responsible for publishing or distributing the DataBook. |
| databook:DataBookHeader | databook:shapes | `shapes[]` | IRIs of SHACL shapes this DataBook's data is expected to conform to (informational). |
| databook:DataBookHeader | databook:subject | `subject[]` | Free-text subject terms for catalogue indexing. |
| databook:DataBookHeader | databook:tag | `tags[]` | Short categorical labels for faceted filtering. |
| databook:DataBookHeader | databook:title | `title` | Human-readable name of the DataBook. |
| databook:DataBookHeader | rdf:type | `type` | Structural role of the document: databook, transformer-library, or processor-registry. |
| databook:DataBookHeader | databook:version | `version` | Semantic version string (MAJOR.MINOR.PATCH) of the DataBook. |
| databook:GraphMetadata | databook:namedGraph | `graph.named_graph` | Named graph IRI under which this DataBook's content should be loaded. |
| databook:GraphMetadata | databook:namespace | `graph.namespace` | Primary ontology namespace IRI for the graph content. |
| databook:GraphMetadata | databook:rdfVersion | `graph.rdf_version` | RDF version of the graph payload: "1.1" or "1.2". |
| databook:GraphMetadata | databook:subjectCount | `graph.subjects` | Number of distinct subject IRIs in the primary data block. |
| databook:GraphMetadata | databook:tripleCount | `graph.triple_count` | Total number of triples in the primary data block. |
| databook:GraphMetadata | databook:turtleVersion | `graph.turtle_version` | Turtle serialisation version used: "1.1" or "1.2". |
| databook:GraphMetadata | databook:usesReification | `graph.reification` | True if the graph uses RDF 1.2 reification syntax. |
| databook:GraphMetadata | databook:validatorNote | `graph.validator_note` | Free-text note on validation prerequisites or parser quirks. |
| databook:OutputSpec | databook:outputFile | `process.output.file` | Local filesystem path for the output file. |
| databook:OutputSpec | databook:outputGraph | `process.output.graph` | Named graph IRI to load the output into. |
| databook:OutputSpec | databook:outputUrl | `process.output.url` | Upload endpoint URL for GSP or a similar push target. |
| databook:ProcessInput | databook:blockId | `process.inputs[].block_id` | Fragment ID of a specific block within the input DataBook. |
| databook:ProcessInput | databook:description | `process.inputs[].description` | Human-readable note on what this input contributed to the transformation. |
| databook:ProcessInput | databook:role | `process.inputs[].role` | Role of this input: primary, constraint, context, evidence, reference, or template. |
| databook:ProcessInput | databook:sourceIri | `process.inputs[].iri` | Stable IRI of the input resource. |
| databook:ProcessorRegistryHeader | — | `—` | Subclass of DataBookHeader for type: processor-registry; inherits all DataBookHeader properties, no properties of its own. |
| databook:ProcessStamp | databook:agent | `process.agent` | Person or system that orchestrated the transformation, when distinct from the transformer; conforms to AgentStamp. |
| databook:ProcessStamp | databook:input | `process.inputs[]` | Source DataBooks or resources consumed by this transformation; conforms to ProcessInput. |
| databook:ProcessStamp | databook:note | `process.note` | Free-text note on non-determinism, limitations, or manual post-processing. |
| databook:ProcessStamp | databook:output | `process.output` | Output routing specification; conforms to OutputSpec. |
| databook:ProcessStamp | databook:outputFormat | `process.output_format` | Fence label of the primary output block type, e.g. turtle, shacl, sparql. |
| databook:ProcessStamp | databook:outputMediaType | `process.output_media_type` | MIME type of the primary output, e.g. text/turtle. |
| databook:ProcessStamp | databook:timestamp | `process.timestamp` | ISO 8601 dateTime of the transformation. |
| databook:ProcessStamp | databook:transformer | `process.transformer` | Display name of the transformer that produced the DataBook's content. |
| databook:ProcessStamp | databook:transformerIri | `process.transformer_iri` | Stable IRI identifying the specific transformer instance. |
| databook:ProcessStamp | databook:transformerType | `process.transformer_type` | Category of transformer: llm, human, script, xslt, sparql, shacl, service, composite, library-transform, or registry-processor. |
| databook:TransformerLibraryHeader | — | `—` | Subclass of DataBookHeader for type: transformer-library; inherits all DataBookHeader properties, no properties of its own. |

## Overview

This DataBook carries the SHACL 1.2 shapes graph that projects a DataBook's
YAML frontmatter onto a **dedicated bridge namespace**,
`https://w3id.org/databook/header#` (prefix `databook:`) — deliberately *not* the
core Holon Graph Architecture ontology namespace
(`https://ontologist.io/ns/holon#`, prefix `holon:`). The frontmatter
describes DataBook document and provenance metadata, which is a different
kind of thing from the domain content the core ontology describes (scene,
event, and boundary graphs; containment and connection relations). Keeping
it in its own namespace means DataBook-spec churn — and generic names like
`title`, `version`, `role`, `timestamp` — never collide with core HGA terms,
while `databook:DataBookHeader` and friends still chain into PROV-O
(`rdfs:subClassOf prov:Entity`/`prov:Activity`/`prov:Agent`) as the
vocabulary-agnostic interop point. Once lifted, the header still serves the
same role as before: the HGA context/boundary layer (L3) of a
DataBook-backed holon.

This module is offered as a **candidate building block for DataBook v2.0**,
for review by the HCG DataBook WG. It supersedes an earlier same-day draft
published directly under the core `holon:` namespace — a design correction
made before anything consumed it, not a second coexisting version (see
`process.inputs` and `process.note` for the full account, and
`owl:priorVersion` in the shapes graph itself for the machine-readable
link).

The shapes graph itself is the primary data block below; its own
frontmatter here follows the same DataBook spec it describes.

Every `sh:PropertyShape` in the block is a named IRI (never a blank node)
and carries `sh:name` (human label), `sh:description` (what the value
means), `sh:intent` and `sh:agentInstruction` where they add something, and `sh:codeIdentifier` (the literal
YAML key path — dot-notation for nested keys, a trailing `[]` for
sequences). A generic YAML→RDF mapper walks the shapes graph and resolves
each `sh:codeIdentifier` against the parsed frontmatter with a plain
path-get.

The one frontmatter key with no corresponding property shape is `id`
itself — it supplies the header node's own subject IRI rather than a
predicate value.

## SHACL Shapes

<!-- databook:id: holon-databook-header-shapes -->
<!-- databook:label: Holon DataBook Header Shapes (SHACL 1.2) -->
<!-- databook:graph: https://w3id.org/databook/header# -->
<!-- mode=printed -->
```shacl
# =============================================================================
# Holon DataBook Header Shapes  (SHACL 1.2) — DataBook v2.0 draft module
# -----------------------------------------------------------------------------
# Maps the YAML frontmatter of a DataBook (spec: github.com/kurtcagle/databook,
# canonical build vocabulary https://w3id.org/databook/ns# prefix db:) onto RDF
# properties in a DEDICATED bridge namespace, https://w3id.org/databook/header#
# (prefix databook:) — NOT the core Holon Graph Architecture ontology namespace
# (https://ontologist.io/ns/holon#, prefix holon:) directly.
#
# Why a separate namespace: this vocabulary describes DataBook document/
# provenance metadata (title, version, author, transformer stamp) so it can be
# lifted into the HGA context layer (L3); it does not describe holon domain
# content (scene/event/boundary graphs, containment/connection). Living in its
# own namespace keeps churn in the fast-moving DataBook spec (currently
# targeting v2.0) out of the core ontology's term-space, and keeps generic
# names like `title`/`version`/`role`/`timestamp` from ever colliding with
# core HGA terms. `databook:DataBookHeader` etc. still chain into PROV-O
# (rdfs:subClassOf prov:Entity/Activity/Agent) as the vocabulary-agnostic
# interop point; a formal join to a future `holon:ContextLayer` class, if the
# core ontology defines one, belongs here as a single deliberate
# rdfs:subClassOf assertion, not 44 properties sharing a term-space.
#
# Re-homed 2026-09-07 (v2.0.0-alpha.2) from https://w3id.org/holon/databook#
# to this namespace: the header projection is what every DataBook does
# regardless of architecture, so it belongs under the DataBook namespace
# proper, owned by the DataBook WG -- not under holon/, which is now free
# to become the Holon Graph Architecture's own *profile* of DataBook (see
# the DataBook Specification Primer, S4, for the profile model this move
# is part of). owl:priorVersion below records the move machine-readably;
# nothing else in this file changed -- same 46 property shapes, same
# sh:codeIdentifier values, same cardinalities and constraints, only the
# @prefix databook: target IRI differs.
#
# Note the prefix `databook:` (this module, https://w3id.org/databook/header#)
# is distinct from `db:` (DataBook's existing build/pipeline vocabulary,
# https://w3id.org/databook/ns# — build:Target, build:Stage, etc.). Both
# names derive from "DataBook" but address different concerns: `db:` is
# architecture-agnostic pipeline structure; `databook:` is this
# frontmatter-to-HGA-context-layer bridge.
#
# Status: proposed as a candidate building block for DataBook v2.0, offered
# for review by the HCG DataBook WG. Supersedes an earlier same-day draft
# published directly under the core holon: namespace (see owl:priorVersion
# below) — this reflects a design correction, not two coexisting versions.
#
# Every sh:PropertyShape below carries an IRI (never a blank node) and both
# sh:name (human-readable label) and sh:codeIdentifier — the literal YAML
# frontmatter key path exactly as it appears in the parsed header object.
# Dot-notation addresses nested mappings (`process.timestamp`); a trailing
# `[]` marks a YAML sequence whose members each become one value of sh:path,
# or one instance of the sh:node target shape for object-valued sequences
# (`author[]`, `process.inputs[]`). A generic YAML->RDF mapper walks this
# shapes graph, resolves each sh:codeIdentifier against the parsed
# frontmatter with a path-get (lodash.get / operator.attrgetter-style), and
# asserts sh:path with the converted value(s) on the header node (or on a
# fresh blank/IRI node for sh:node-typed properties, itself validated by the
# referenced shape).
#
# Three annotations are for people and AI agents who work from the shapes. None
# of them affects validation.
#   sh:description       what the value means
#   sh:intent            one rule that a value should follow, and that no
#                        constraint here checks. A rule that is checked is in
#                        sh:message instead.
#   sh:agentInstruction  what an agent should do with the field
# SHACL 1.2 can mark an sh:intent as checked, with sh:formalized on the triple.
# That needs RDF 1.2, and tools for RDF 1.1 could then not read this file.
#
# The YAML `id` field is the one frontmatter key with NO corresponding
# property shape below: it supplies the subject IRI of the header node
# itself (`@id` in JSON-LD terms), not a predicate value. `type` maps to
# rdf:type via the DataBookHeaderShape-type property shape, whose sh:in
# enumerates the three permitted target classes.
#
# Conformance: W3C SHACL 1.2 Core, Working Draft 03 August 2026
#   https://www.w3.org/TR/2026/WD-shacl12-core-20260803/
# Every sh:PropertyShape is its own dereferenceable IRI, following the
# ex:PersonShape-ssn convention shown in SHACL 1.2 Core §2.3. Inline
# blank-node shapes are used only as members of sh:or lists — standard SHACL
# practice, not itself a property shape.
# =============================================================================

@prefix databook:     <https://w3id.org/databook/header#> .
@prefix db:      <https://w3id.org/databook/ns#> .
@prefix sh:      <http://www.w3.org/ns/shacl#> .
@prefix xsd:     <http://www.w3.org/2001/XMLSchema#> .
@prefix rdf:     <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs:    <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl:     <http://www.w3.org/2002/07/owl#> .
@prefix prov:    <http://www.w3.org/ns/prov#> .
@prefix dcterms: <http://purl.org/dc/terms/> .


# =============================================================================
# 0. Shapes graph identity + sh:declare prefix table
# -----------------------------------------------------------------------------
# sh:declare is defined by SHACL 1.2 SPARQL Extensions: a resource with
# values for sh:prefix (xsd:string) and sh:namespace (xsd:anyURI) is a
# prefix declaration; sh:declare on the shapes graph / owl:Ontology subject
# collects them. This lets any embedded SPARQL constraint in this graph
# auto-resolve prefixes, and gives non-SPARQL tooling a machine-readable
# prefix table without depending on the surrounding Turtle @prefix lines.
# =============================================================================

<https://w3id.org/databook/header#>
    a owl:Ontology , sh:ShapesGraph ;
    rdfs:label "Holon DataBook Header Shapes"@en ;
    rdfs:comment "SHACL 1.2 shapes mapping DataBook YAML frontmatter onto a dedicated databook: bridge namespace, for RDF 1.2 conversion into the HGA context layer (L3). Distinct from the core Holon Graph Architecture ontology namespace."@en ;
    owl:versionInfo "2.0.0-alpha.4" ;
    owl:priorVersion <https://ontologist.io/ns/holon/shapes/databook-header-v1> ,
                      <https://w3id.org/holon/databook#> ;
    owl:imports <http://www.w3.org/ns/shacl#> ;
    sh:declare
        [ a sh:PrefixDeclaration ; sh:prefix "databook" ; sh:namespace "https://w3id.org/databook/header#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "db"      ; sh:namespace "https://w3id.org/databook/ns#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "xsd"     ; sh:namespace "http://www.w3.org/2001/XMLSchema#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "rdf"     ; sh:namespace "http://www.w3.org/1999/02/22-rdf-syntax-ns#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "rdfs"    ; sh:namespace "http://www.w3.org/2000/01/rdf-schema#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "owl"     ; sh:namespace "http://www.w3.org/2002/07/owl#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "sh"      ; sh:namespace "http://www.w3.org/ns/shacl#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "prov"    ; sh:namespace "http://www.w3.org/ns/prov#"^^xsd:anyURI ] ,
        [ a sh:PrefixDeclaration ; sh:prefix "dcterms" ; sh:namespace "http://purl.org/dc/terms/"^^xsd:anyURI ] .


# =============================================================================
# 1. Classes
# =============================================================================

databook:DataBookHeader a owl:Class ;
    rdfs:label "DataBook Header"@en ;
    rdfs:comment "RDF projection of a DataBook's YAML frontmatter, addressed by the DataBook's own `id` IRI."@en ;
    rdfs:subClassOf prov:Entity ;
    databook:typeToken "databook" .

databook:TransformerLibraryHeader a owl:Class ;
    rdfs:label "Transformer Library Header"@en ;
    rdfs:comment "Header of a DataBook whose YAML `type` is transformer-library."@en ;
    rdfs:subClassOf databook:DataBookHeader ;
    databook:typeToken "transformer-library" .

databook:ProcessorRegistryHeader a owl:Class ;
    rdfs:label "Processor Registry Header"@en ;
    rdfs:comment "Header of a DataBook whose YAML `type` is processor-registry."@en ;
    rdfs:subClassOf databook:DataBookHeader ;
    databook:typeToken "processor-registry" .

databook:AuthorStamp a owl:Class ;
    rdfs:label "Author Stamp"@en ;
    rdfs:comment "One entry of the YAML `author` sequence."@en ;
    rdfs:subClassOf prov:Agent .

databook:ProcessStamp a owl:Class ;
    rdfs:label "Process Stamp"@en ;
    rdfs:comment "RDF projection of the YAML `process` block — provenance of the transformer that produced the DataBook."@en ;
    rdfs:subClassOf prov:Activity .

databook:ProcessInput a owl:Class ;
    rdfs:label "Process Input"@en ;
    rdfs:comment "One entry of the YAML `process.inputs` sequence."@en ;
    rdfs:subClassOf prov:Entity .

databook:AgentStamp a owl:Class ;
    rdfs:label "Agent Stamp"@en ;
    rdfs:comment "RDF projection of the YAML `process.agent` block."@en ;
    rdfs:subClassOf prov:Agent .

databook:GraphMetadata a owl:Class ;
    rdfs:label "Graph Metadata"@en ;
    rdfs:comment "RDF projection of the YAML `graph` block."@en .

databook:OutputSpec a owl:Class ;
    rdfs:label "Output Spec"@en ;
    rdfs:comment "RDF projection of the YAML `process.output` block."@en .


# =============================================================================
# 2. Property vocabulary (owl:DatatypeProperty / owl:ObjectProperty)
# -----------------------------------------------------------------------------
# One RDF predicate per YAML key (camelCase, per HGA convention). Declared
# once here, with rdfs:comment as a general vocabulary-level description;
# the shapes in §4-§7 attach sh:name / sh:codeIdentifier /
# constraints to a distinct sh:PropertyShape IRI that has this predicate as
# its sh:path.
# =============================================================================

databook:title a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:string ;
    rdfs:comment "Human-readable name of the DataBook."@en .

databook:version a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:string ;
    rdfs:comment "Semantic version string (MAJOR.MINOR.PATCH) of the DataBook."@en .

databook:created a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:date ;
    rdfs:comment "Calendar date the DataBook was authored or generated (YYYY-MM-DD)."@en .

databook:generated a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:dateTime ;
    rdfs:comment "When a machine-made DataBook was written, in ISO 8601 combined date-time format."@en .

databook:path a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:string ;
    rdfs:comment "Logical path of the DataBook in a collection, such as reports/2026/kenya. Its last segment is the file's name without the extension."@en .

databook:description a owl:DatatypeProperty ;
    rdfs:range xsd:string ;
    rdfs:comment "A textual description. On DataBookHeader: a one-paragraph catalogue abstract. On ProcessInput: a note on what the input contributed to the transformation."@en .

databook:author a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range databook:AuthorStamp ;
    rdfs:comment "A contributor to the DataBook, distinct from the transformation agent."@en .

databook:license a owl:AnnotationProperty ;
    rdfs:domain databook:DataBookHeader ;
    rdfs:comment "SPDX identifier or IRI of the licence governing the DataBook's content."@en .

databook:domain a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ;
    rdfs:comment "IRI of the primary ontology namespace the data blocks instantiate."@en .

databook:subject a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:string ;
    rdfs:comment "A free-text subject term for catalogue indexing."@en .

databook:tag a owl:DatatypeProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range xsd:string ;
    rdfs:comment "A short categorical label for faceted filtering, distinct from subject (full-text search)."@en .

databook:publisher a owl:AnnotationProperty ;
    rdfs:domain databook:DataBookHeader ;
    rdfs:comment "Organisation or person responsible for publishing or distributing the DataBook."@en .

databook:imports a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ;
    rdfs:comment "IRI of another DataBook whose prefix declarations and namespace context this document inherits."@en .

databook:shapes a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ;
    rdfs:comment "IRI of a SHACL shape this DataBook's data is expected to conform to. Informational only; not enforced at the DataBook level."@en .

databook:profile a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ;
    rdfs:comment "IRI of a DataBook profile (S4 of the DataBook Specification Primer) this document claims conformance to. A profile's own PROF descriptor (prof:isProfileOf this namespace) resolves the frontmatter keys, block labels, directive keys, comment-key prefixes, document types, and additional SHACL shapes it registers. Conformance to a profile implies conformance to core; a profile may tighten or extend, never relax or reinterpret."@en .

databook:typeToken a owl:AnnotationProperty ;
    rdfs:domain owl:Class ;
    rdfs:range xsd:string ;
    rdfs:comment "The YAML `type` string that selects this class as rdf:type of a DataBookHeader. Class-level, not a per-instance property: `databook:DataBookHeader databook:typeToken \"databook\" .` is what lets a generic mapper resolve `type:` without a hand-maintained token-to-class table -- a profile that defines its own document type does so by declaring a new class, `rdfs:subClassOf databook:DataBookHeader`, with its own `databook:typeToken`, and needs no code change to be recognised. Does not, by itself, widen DataBookHeaderShape-type's sh:in constraint (S16 item 8 of the primer) -- that enumeration is a separate, still-fixed list; a profile-defined type is legal RDF but is not yet accepted by core's own validation of the `type` property without a further shape-composition mechanism this module does not yet define."@en .

databook:graph a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range databook:GraphMetadata ;
    rdfs:comment "Metadata about the primary RDF graph payload of the DataBook."@en .

databook:process a owl:ObjectProperty ;
    rdfs:domain databook:DataBookHeader ; rdfs:range databook:ProcessStamp ;
    rdfs:comment "Provenance stamp of the transformer that produced the DataBook."@en .

databook:authorName a owl:DatatypeProperty ;
    rdfs:domain databook:AuthorStamp ; rdfs:range xsd:string ;
    rdfs:comment "Full name of this contributor."@en .

databook:authorIri a owl:ObjectProperty ;
    rdfs:domain databook:AuthorStamp ;
    rdfs:comment "Stable IRI identifying this contributor."@en .

databook:authorRole a owl:DatatypeProperty ;
    rdfs:domain databook:AuthorStamp ; rdfs:range xsd:string ;
    rdfs:comment "Role of this contributor: orchestrator, transformer, reviewer, editor, or contributor."@en .

databook:namespace a owl:ObjectProperty ;
    rdfs:domain databook:GraphMetadata ;
    rdfs:comment "Primary ontology namespace IRI for the graph content."@en .

databook:namedGraph a owl:ObjectProperty ;
    rdfs:domain databook:GraphMetadata ;
    rdfs:comment "Named graph IRI under which this DataBook's content should be loaded in a quad-aware triplestore."@en .

databook:tripleCount a owl:DatatypeProperty ;
    rdfs:domain databook:GraphMetadata ; rdfs:range xsd:integer ;
    rdfs:comment "Total number of triples in the DataBook's primary data block(s)."@en .

databook:subjectCount a owl:DatatypeProperty ;
    rdfs:domain databook:GraphMetadata ; rdfs:range xsd:integer ;
    rdfs:comment "Number of distinct subject IRIs across the DataBook's primary data block(s)."@en .

databook:rdfVersion a owl:DatatypeProperty ;
    rdfs:domain databook:GraphMetadata ; rdfs:range xsd:string ;
    rdfs:comment "RDF version of the graph payload: \"1.1\" or \"1.2\"."@en .

databook:turtleVersion a owl:DatatypeProperty ;
    rdfs:domain databook:GraphMetadata ; rdfs:range xsd:string ;
    rdfs:comment "Turtle serialisation version used: \"1.1\" or \"1.2\"."@en .

databook:usesReification a owl:DatatypeProperty ;
    rdfs:domain databook:GraphMetadata ; rdfs:range xsd:boolean ;
    rdfs:comment "True when the graph uses RDF 1.2 reification (~) syntax."@en .

databook:validatorNote a owl:DatatypeProperty ;
    rdfs:domain databook:GraphMetadata ; rdfs:range xsd:string ;
    rdfs:comment "Free-text note on validation prerequisites or known parser quirks. Not machine-readable; for human inspection only."@en .

databook:transformer a owl:DatatypeProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range xsd:string ;
    rdfs:comment "Display name of the transformer that produced the DataBook's content."@en .

databook:transformerType a owl:DatatypeProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range xsd:string ;
    rdfs:comment "Category of transformer: llm, human, script, xslt, sparql, shacl, service, composite, library-transform, or registry-processor."@en .

databook:transformerIri a owl:ObjectProperty ;
    rdfs:domain databook:ProcessStamp ;
    rdfs:comment "Stable IRI identifying the specific transformer instance."@en .

databook:timestamp a owl:DatatypeProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range xsd:dateTime ;
    rdfs:comment "The moment of transformation, in ISO 8601 combined date-time format."@en .

databook:input a owl:ObjectProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range databook:ProcessInput ;
    rdfs:comment "A source DataBook or resource consumed by this transformation."@en .

databook:agent a owl:ObjectProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range databook:AgentStamp ;
    rdfs:comment "The person or system that orchestrated the transformation, when distinct from the transformer itself."@en .

databook:note a owl:DatatypeProperty ;
    rdfs:range xsd:string ;
    rdfs:comment "Free-text note about a transformation: non-determinism warnings, known limitations, or manual post-processing steps."@en .

databook:outputFormat a owl:DatatypeProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range xsd:string ;
    rdfs:comment "The fence label of the primary output block type, e.g. turtle, shacl, sparql, json-ld."@en .

databook:outputMediaType a owl:DatatypeProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range xsd:string ;
    rdfs:comment "MIME type of the primary output, e.g. text/turtle. More precise than outputFormat for service-oriented consumers."@en .

databook:output a owl:ObjectProperty ;
    rdfs:domain databook:ProcessStamp ; rdfs:range databook:OutputSpec ;
    rdfs:comment "Output routing specification for the transformation result."@en .

databook:sourceIri a owl:ObjectProperty ;
    rdfs:domain databook:ProcessInput ;
    rdfs:comment "Stable IRI of the input resource."@en .

databook:role a owl:DatatypeProperty ;
    rdfs:range xsd:string ;
    rdfs:comment "Role of an input within a transformation: primary, constraint, context, evidence, reference, or template."@en .

databook:blockId a owl:DatatypeProperty ;
    rdfs:domain databook:ProcessInput ; rdfs:range xsd:string ;
    rdfs:comment "Fragment ID of a specific block within the input DataBook."@en .

databook:agentName a owl:DatatypeProperty ;
    rdfs:domain databook:AgentStamp ; rdfs:range xsd:string ;
    rdfs:comment "Display name of the orchestrating agent, when distinct from the transformer itself."@en .

databook:agentIri a owl:ObjectProperty ;
    rdfs:domain databook:AgentStamp ;
    rdfs:comment "Stable IRI identifying the orchestrating agent, when distinct from the transformer itself."@en .

databook:agentRole a owl:DatatypeProperty ;
    rdfs:domain databook:AgentStamp ; rdfs:range xsd:string ;
    rdfs:comment "Role of the orchestrating agent: orchestrator, contributor, reviewer, or validator."@en .

databook:outputGraph a owl:ObjectProperty ;
    rdfs:domain databook:OutputSpec ;
    rdfs:comment "Named graph IRI to load the transformation output into."@en .

databook:outputUrl a owl:ObjectProperty ;
    rdfs:domain databook:OutputSpec ;
    rdfs:comment "Upload endpoint URL for GSP or a similar push target."@en .

databook:outputFile a owl:DatatypeProperty ;
    rdfs:domain databook:OutputSpec ; rdfs:range xsd:string ;
    rdfs:comment "Local filesystem path for the output file."@en .

# =============================================================================
# 3. Property groups  (SHACL 1.2 Core §8.7 sh:group)
# =============================================================================

databook:IdentityPropertyGroup a sh:PropertyGroup ;
    sh:name "Identity"@en ; sh:order 1 .

databook:DescriptivePropertyGroup a sh:PropertyGroup ;
    sh:name "Descriptive"@en ; sh:order 2 .

databook:GraphPropertyGroup a sh:PropertyGroup ;
    sh:name "Graph Metadata"@en ; sh:order 3 .

databook:ProcessPropertyGroup a sh:PropertyGroup ;
    sh:name "Process Provenance"@en ; sh:order 4 .


# =============================================================================
# 4. databook:DataBookHeaderShape — top-level frontmatter shape
# -----------------------------------------------------------------------------
# Targets all three DataBook header classes. `id` has no property shape
# here (see file header note); `type` is mapped via rdf:type below.
# =============================================================================

databook:DataBookHeaderShape
    a sh:NodeShape ;
    rdfs:label "DataBook Header Shape"@en ;
    sh:description "The header of a DataBook: what the document is, who made it, how it was produced and what its data blocks hold."@en ;
    sh:agentInstruction "Read the header first, to decide whether this is the right document and how to handle its data, before opening any block."@en ;
    sh:targetClass databook:DataBookHeader , databook:TransformerLibraryHeader , databook:ProcessorRegistryHeader ;
    sh:property
        databook:DataBookHeaderShape-type ,
        databook:DataBookHeaderShape-title ,
        databook:DataBookHeaderShape-version ,
        databook:DataBookHeaderShape-created ,
        databook:DataBookHeaderShape-generated ,
        databook:DataBookHeaderShape-path ,
        databook:DataBookHeaderShape-description ,
        databook:DataBookHeaderShape-author ,
        databook:DataBookHeaderShape-license ,
        databook:DataBookHeaderShape-domain ,
        databook:DataBookHeaderShape-subject ,
        databook:DataBookHeaderShape-tag ,
        databook:DataBookHeaderShape-publisher ,
        databook:DataBookHeaderShape-imports ,
        databook:DataBookHeaderShape-shapes ,
        databook:DataBookHeaderShape-profile ,
        databook:DataBookHeaderShape-graph ,
        databook:DataBookHeaderShape-process .

databook:DataBookHeaderShape-type
    a sh:PropertyShape ;
    sh:path rdf:type ;
    sh:name "document type"@en ;
    sh:description "The kind of document. databook carries its own data or prose, transformer-library is a catalogue of transforms that other DataBooks call by IRI, and processor-registry is a catalogue of services that run them."@en ;
    sh:agentInstruction "Use databook unless the document is one of the two catalogues."@en ;
    sh:codeIdentifier "type" ;
    sh:in ( databook:DataBookHeader databook:TransformerLibraryHeader databook:ProcessorRegistryHeader ) ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:group databook:IdentityPropertyGroup ;
    sh:order 10 ;
    sh:message "type must be one of databook, transformer-library, processor-registry (mapped to rdf:type)."@en .

databook:DataBookHeaderShape-title
    a sh:PropertyShape ;
    sh:path databook:title ;
    sh:name "title"@en ;
    sh:description "What to call the DataBook when showing it to a person, in a list, a search result or a page heading."@en ;
    sh:intent "A title can change from one version to the next, so nothing refers to a DataBook by its title."@en ;
    sh:agentInstruction "To refer to a DataBook, use its id."@en ;
    sh:codeIdentifier "title" ;
    sh:datatype xsd:string ;
    sh:minLength 1 ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:group databook:IdentityPropertyGroup ;
    sh:order 20 ;
    sh:message "Every DataBook must have exactly one non-empty title."@en .

databook:DataBookHeaderShape-version
    a sh:PropertyShape ;
    sh:path databook:version ;
    sh:name "version"@en ;
    sh:description "Which edition of the document this is. It is the version of the document, not of the DataBook format."@en ;
    sh:intent "The first number goes up for a change that breaks existing uses, the second for an addition and the third for a correction."@en ;
    sh:agentInstruction "When you change a DataBook, raise its version by the size of the change."@en ;
    sh:codeIdentifier "version" ;
    sh:datatype xsd:string ;
    sh:pattern "^\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z-]+(\\.[0-9A-Za-z-]+)*)?(\\+[0-9A-Za-z-]+(\\.[0-9A-Za-z-]+)*)?$" ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:group databook:IdentityPropertyGroup ;
    sh:order 30 ;
    sh:message "version must be a semantic version string (MAJOR.MINOR.PATCH)."@en .

databook:DataBookHeaderShape-created
    a sh:PropertyShape ;
    sh:path databook:created ;
    sh:name "created"@en ;
    sh:description "The day on which the document first came into being. The time of a particular run is in process.timestamp."@en ;
    sh:intent "The date stays the same when the content is revised."@en ;
    sh:codeIdentifier "created" ;
    sh:datatype xsd:date ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:group databook:IdentityPropertyGroup ;
    sh:order 40 ;
    sh:message "Every DataBook must have a creation date (YYYY-MM-DD)."@en .

databook:DataBookHeaderShape-generated
    a sh:PropertyShape ;
    sh:path databook:generated ;
    sh:name "generated"@en ;
    sh:description "The moment at which software wrote this copy, for a DataBook that a system makes on request, such as an export or a view of a store."@en ;
    sh:intent "A document written by hand has no generated time."@en ;
    sh:agentInstruction "Compare it with the last change to the source, to tell whether this copy is out of date."@en ;
    sh:codeIdentifier "generated" ;
    sh:datatype xsd:dateTime ;
    sh:maxCount 1 ;
    sh:group databook:IdentityPropertyGroup ;
    sh:order 44 .

databook:DataBookHeaderShape-path
    a sh:PropertyShape ;
    sh:path databook:path ;
    sh:name "path"@en ;
    sh:description "Where the document belongs in a collection that is arranged in folders. It is used for browsing and for naming the file."@en ;
    sh:intent "The path is not an identity: the document can move, and its id stays the same."@en ;
    sh:codeIdentifier "path" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 ;
    sh:group databook:IdentityPropertyGroup ;
    sh:order 47 .

databook:DataBookHeaderShape-description
    a sh:PropertyShape ;
    sh:path databook:description ;
    sh:name "description"@en ;
    sh:description "What the DataBook covers and who it is for, as a catalogue would show it."@en ;
    sh:intent "The text can be understood without the rest of the document."@en ;
    sh:intent "It names the scope and any limits."@en ;
    sh:agentInstruction "Use it to decide whether to open the document."@en ;
    sh:codeIdentifier "description" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 50 .

databook:DataBookHeaderShape-author
    a sh:PropertyShape ;
    sh:path databook:author ;
    sh:name "author"@en ;
    sh:description "The people and agents to credit for the document, with the part each one played."@en ;
    sh:intent "What ran to produce the data is in process, even when the same agent did both."@en ;
    sh:codeIdentifier "author[]" ;
    sh:node databook:AuthorStampShape ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 60 .

databook:DataBookHeaderShape-license
    a sh:PropertyShape ;
    sh:path databook:license ;
    sh:name "license"@en ;
    sh:description "The terms on which the content can be used, as an SPDX identifier such as CC-BY-4.0 or as the IRI of a licence."@en ;
    sh:intent "An SPDX identifier is used when the licence has one, since tools recognise it."@en ;
    sh:intent "When there is no licence, no permission has been stated."@en ;
    sh:agentInstruction "Check the licence before you copy, change or republish the content. When it is missing, ask."@en ;
    sh:codeIdentifier "license" ;
    sh:or ( [ sh:datatype xsd:string ] [ sh:nodeKind sh:IRI ] ) ;
    sh:maxCount 1 ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 70 ;
    sh:message "license must be an SPDX identifier string or an IRI."@en .

databook:DataBookHeaderShape-domain
    a sh:PropertyShape ;
    sh:path databook:domain ;
    sh:name "domain namespace"@en ;
    sh:description "The namespace of the vocabulary that the data is mainly written in. The namespace of the things that the data describes is in graph.namespace."@en ;
    sh:agentInstruction "Use it to find the ontology that explains the terms in the data."@en ;
    sh:codeIdentifier "domain" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 80 .

databook:DataBookHeaderShape-subject
    a sh:PropertyShape ;
    sh:path databook:subject ;
    sh:name "subject"@en ;
    sh:description "What the document is about, in the words that a person would search for. The short labels that a collection is filtered by are in tags."@en ;
    sh:codeIdentifier "subject[]" ;
    sh:datatype xsd:string ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 90 .

databook:DataBookHeaderShape-tag
    a sh:PropertyShape ;
    sh:path databook:tag ;
    sh:name "tags"@en ;
    sh:description "Labels for filtering and grouping a collection of DataBooks."@en ;
    sh:intent "The same label has the same spelling throughout a collection, since a filter matches it exactly."@en ;
    sh:agentInstruction "Before you add a label, look for one that the collection uses already."@en ;
    sh:codeIdentifier "tags[]" ;
    sh:datatype xsd:string ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 100 .

databook:DataBookHeaderShape-publisher
    a sh:PropertyShape ;
    sh:path databook:publisher ;
    sh:name "publisher"@en ;
    sh:description "Who stands behind this release and makes it available, such as a company, a standards group or a data portal."@en ;
    sh:intent "A publisher is given when it is not simply the author."@en ;
    sh:codeIdentifier "publisher" ;
    sh:or ( [ sh:datatype xsd:string ] [ sh:nodeKind sh:IRI ] ) ;
    sh:maxCount 1 ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 110 .

databook:DataBookHeaderShape-imports
    a sh:PropertyShape ;
    sh:path databook:imports ;
    sh:name "imports"@en ;
    sh:description "Other DataBooks whose prefixes and namespaces this one relies on."@en ;
    sh:intent "An import gives context only. Unlike owl:imports, it does not make the triples of the other document part of this one."@en ;
    sh:agentInstruction "Read these first when the data uses a prefix that this document does not explain."@en ;
    sh:codeIdentifier "imports[]" ;
    sh:nodeKind sh:IRI ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 120 .

databook:DataBookHeaderShape-shapes
    a sh:PropertyShape ;
    sh:path databook:shapes ;
    sh:name "governing shapes"@en ;
    sh:description "The SHACL shapes that the data blocks were written to satisfy."@en ;
    sh:intent "These shapes are for the data, never for the header."@en ;
    sh:intent "They are what the sender claims, so a store still applies shapes of its own."@en ;
    sh:agentInstruction "Use them to check the data, or to make more data of the same kind."@en ;
    sh:codeIdentifier "shapes[]" ;
    sh:nodeKind sh:IRI ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 130 ;
    sh:message "shapes is informational: IRIs of SHACL shapes this DataBook's data is expected to conform to."@en .

databook:DataBookHeaderShape-profile
    a sh:PropertyShape ;
    sh:path databook:profile ;
    sh:name "profiles"@en ;
    sh:description "The extra conventions that the document follows beyond the core format, such as added header fields, block labels and annotation prefixes."@en ;
    sh:intent "A profile can add to the core format or make it stricter. It never relaxes a rule or changes what a term means."@en ;
    sh:agentInstruction "Look up each profile to learn what its additions mean. When you cannot, read the document as a plain DataBook."@en ;
    sh:codeIdentifier "profiles[]" ;
    sh:nodeKind sh:IRI ;
    sh:group databook:DescriptivePropertyGroup ;
    sh:order 135 ;
    sh:message "profiles is informational at the shape level: IRIs of DataBook profiles this document claims conformance to. A generic mapper needs no code change to project it -- lib/reify.js resolves this property shape by sh:codeIdentifier exactly like every other frontmatter key."@en .

databook:DataBookHeaderShape-graph
    a sh:PropertyShape ;
    sh:path databook:graph ;
    sh:name "graph metadata"@en ;
    sh:description "What there is to know about the RDF in the document before it is loaded: where it goes, how large it is and which parser it needs."@en ;
    sh:intent "A DataBook that carries no RDF has no graph entry."@en ;
    sh:codeIdentifier "graph" ;
    sh:node databook:GraphMetadataShape ;
    sh:maxCount 1 ;
    sh:group databook:GraphPropertyGroup ;
    sh:order 140 .

databook:DataBookHeaderShape-process
    a sh:PropertyShape ;
    sh:path databook:process ;
    sh:name "process stamp"@en ;
    sh:description "How the content came to be, from which sources and by what means."@en ;
    sh:intent "Content written by hand has a process too, with a transformer_type of human."@en ;
    sh:agentInstruction "Use it to judge how far to rely on the content, and to trace it to its sources."@en ;
    sh:codeIdentifier "process" ;
    sh:node databook:ProcessStampShape ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:group databook:ProcessPropertyGroup ;
    sh:order 150 ;
    sh:message "Every DataBook must carry a process provenance stamp."@en .


# =============================================================================
# 5. databook:AuthorStampShape
# =============================================================================

databook:AuthorStampShape
    a sh:NodeShape ;
    rdfs:label "Author Stamp Shape"@en ;
    sh:description "One person or agent credited for the document as a whole."@en ;
    sh:targetClass databook:AuthorStamp ;
    sh:property
        databook:AuthorStampShape-name ,
        databook:AuthorStampShape-iri ,
        databook:AuthorStampShape-role .

databook:AuthorStampShape-name
    a sh:PropertyShape ;
    sh:path databook:authorName ;
    sh:name "name"@en ;
    sh:description "The name to show as a credit."@en ;
    sh:intent "Names are not unique, so two entries are the same contributor only when their IRIs are the same."@en ;
    sh:codeIdentifier "author[].name" ;
    sh:datatype xsd:string ;
    sh:minLength 1 ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "Every author entry must carry a name."@en .

databook:AuthorStampShape-iri
    a sh:PropertyShape ;
    sh:path databook:authorIri ;
    sh:name "IRI"@en ;
    sh:description "Identifies the contributor across documents, by a page or profile that they control or an ORCID."@en ;
    sh:agentInstruction "Never make up an IRI for a person. Leave it out when you do not know it."@en ;
    sh:codeIdentifier "author[].iri" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:AuthorStampShape-role
    a sh:PropertyShape ;
    sh:path databook:authorRole ;
    sh:name "role"@en ;
    sh:description "What this contributor did. orchestrator directed the work, transformer produced the main content, reviewer checked it, editor changed the wording but not the data, and contributor is for anything else."@en ;
    sh:codeIdentifier "author[].role" ;
    sh:datatype xsd:string ;
    sh:in ( "orchestrator" "transformer" "reviewer" "editor" "contributor" ) ;
    sh:maxCount 1 .


# =============================================================================
# 6. databook:GraphMetadataShape
# =============================================================================

databook:GraphMetadataShape
    a sh:NodeShape ;
    rdfs:label "Graph Metadata Shape"@en ;
    sh:description "A summary of the RDF in the data blocks, for a tool that is about to load, check or query it."@en ;
    sh:targetClass databook:GraphMetadata ;
    sh:property
        databook:GraphMetadataShape-namespace ,
        databook:GraphMetadataShape-namedGraph ,
        databook:GraphMetadataShape-tripleCount ,
        databook:GraphMetadataShape-subjectCount ,
        databook:GraphMetadataShape-rdfVersion ,
        databook:GraphMetadataShape-turtleVersion ,
        databook:GraphMetadataShape-usesReification ,
        databook:GraphMetadataShape-validatorNote .

databook:GraphMetadataShape-namespace
    a sh:PropertyShape ;
    sh:path databook:namespace ;
    sh:name "namespace"@en ;
    sh:description "The namespace that the IRIs of the described things fall under. The vocabulary that describes them is in domain."@en ;
    sh:agentInstruction "When you add something new to the data, mint its IRI in this namespace."@en ;
    sh:codeIdentifier "graph.namespace" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:GraphMetadataShape-namedGraph
    a sh:PropertyShape ;
    sh:path databook:namedGraph ;
    sh:name "named graph"@en ;
    sh:description "The graph in a store that the author expects the data to be loaded into."@en ;
    sh:intent "It applies when one block is loaded. A databook:graph annotation on a block goes ahead of it."@en ;
    sh:agentInstruction "When a document has several blocks to load, give each one its own databook:graph annotation."@en ;
    sh:codeIdentifier "graph.named_graph" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:GraphMetadataShape-tripleCount
    a sh:PropertyShape ;
    sh:path databook:tripleCount ;
    sh:name "triple count"@en ;
    sh:description "How many triples a parser finds in the primary data blocks. It shows whether the data arrived whole, and how large it is."@en ;
    sh:intent "The number is counted by a parser after the last edit, never estimated."@en ;
    sh:agentInstruction "Compare it with your own count before you rely on the data. After an edit, count again with a tool."@en ;
    sh:codeIdentifier "graph.triple_count" ;
    sh:datatype xsd:integer ;
    sh:minInclusive 0 ;
    sh:maxCount 1 ;
    sh:message "triple_count must be a non-negative integer."@en .

databook:GraphMetadataShape-subjectCount
    a sh:PropertyShape ;
    sh:path databook:subjectCount ;
    sh:name "subject count"@en ;
    sh:description "How many different things the data describes. With triple_count, it shows how much is said about each one."@en ;
    sh:intent "The number is counted by a parser after the last edit, never estimated."@en ;
    sh:agentInstruction "After an edit, count again with a tool."@en ;
    sh:codeIdentifier "graph.subjects" ;
    sh:datatype xsd:integer ;
    sh:minInclusive 0 ;
    sh:maxCount 1 .

databook:GraphMetadataShape-rdfVersion
    a sh:PropertyShape ;
    sh:path databook:rdfVersion ;
    sh:name "RDF version"@en ;
    sh:description "Which generation of RDF tools can read the data."@en ;
    sh:intent "It is 1.2 only when the data uses triple terms or reifiers, since tools limited to RDF 1.1 cannot read those."@en ;
    sh:codeIdentifier "graph.rdf_version" ;
    sh:datatype xsd:string ;
    sh:in ( "1.1" "1.2" ) ;
    sh:maxCount 1 ;
    sh:message "rdf_version must be '1.1' or '1.2'."@en .

databook:GraphMetadataShape-turtleVersion
    a sh:PropertyShape ;
    sh:path databook:turtleVersion ;
    sh:name "Turtle version"@en ;
    sh:description "Which version of Turtle the blocks are written in."@en ;
    sh:intent "It is 1.2 when a block uses 1.2 syntax, such as the ~ sign for a reifier, and 1.1 otherwise."@en ;
    sh:agentInstruction "Use it to choose the parser."@en ;
    sh:codeIdentifier "graph.turtle_version" ;
    sh:datatype xsd:string ;
    sh:in ( "1.1" "1.2" ) ;
    sh:maxCount 1 ;
    sh:message "turtle_version must be '1.1' or '1.2'."@en .

databook:GraphMetadataShape-usesReification
    a sh:PropertyShape ;
    sh:path databook:usesReification ;
    sh:name "uses RDF 1.2 reification"@en ;
    sh:description "Whether some triples have statements about them, such as a source or a confidence."@en ;
    sh:intent "When it is true, rdf_version is 1.2."@en ;
    sh:agentInstruction "When it is true, choose a parser and a query engine that keep these statements, or they will be lost or refused."@en ;
    sh:codeIdentifier "graph.reification" ;
    sh:datatype xsd:boolean ;
    sh:maxCount 1 .

databook:GraphMetadataShape-validatorNote
    a sh:PropertyShape ;
    sh:path databook:validatorNote ;
    sh:name "validator note"@en ;
    sh:description "What a person running a validator should know in advance, such as a parser that is needed or a warning that can be ignored."@en ;
    sh:intent "The note is for people, so no tool changes its behaviour because of it."@en ;
    sh:agentInstruction "Pass the note on to the user. Do not leave out a check because of it."@en ;
    sh:codeIdentifier "graph.validator_note" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .


# =============================================================================
# 7. databook:ProcessStampShape, databook:ProcessInputShape, databook:AgentStampShape,
#    databook:OutputSpecShape
# =============================================================================

databook:ProcessStampShape
    a sh:NodeShape ;
    rdfs:label "Process Stamp Shape"@en ;
    sh:description "The run or the piece of work that produced the content: what did it, from what, when and for whom. It is a prov:Activity, so a chain of DataBooks can be traced back through their inputs."@en ;
    sh:agentInstruction "Record what really ran. When you wrote the content, you are the transformer."@en ;
    sh:targetClass databook:ProcessStamp ;
    sh:property
        databook:ProcessStampShape-transformer ,
        databook:ProcessStampShape-transformerType ,
        databook:ProcessStampShape-transformerIri ,
        databook:ProcessStampShape-timestamp ,
        databook:ProcessStampShape-input ,
        databook:ProcessStampShape-agent ,
        databook:ProcessStampShape-note ,
        databook:ProcessStampShape-outputFormat ,
        databook:ProcessStampShape-outputMediaType ,
        databook:ProcessStampShape-output .

databook:ProcessStampShape-transformer
    a sh:PropertyShape ;
    sh:path databook:transformer ;
    sh:name "transformer"@en ;
    sh:description "The name of what produced the content: a model, script, query or tool, or a person for content written by hand."@en ;
    sh:agentInstruction "Give the name that you know yourself by, and do not guess at a more exact one."@en ;
    sh:codeIdentifier "process.transformer" ;
    sh:datatype xsd:string ;
    sh:minLength 1 ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "Process stamp must name the transformer."@en .

databook:ProcessStampShape-transformerType
    a sh:PropertyShape ;
    sh:path databook:transformerType ;
    sh:name "transformer type"@en ;
    sh:description "The kind of thing that produced the content, which shows whether another run would give the same result. xslt, sparql and shacl repeat exactly, llm and human do not, and for the others it depends on what was run."@en ;
    sh:intent "Content that a language model wrote is marked llm."@en ;
    sh:agentInstruction "Check content of type llm or human before you rely on it."@en ;
    sh:codeIdentifier "process.transformer_type" ;
    sh:datatype xsd:string ;
    sh:in ( "llm" "human" "script" "xslt" "sparql" "shacl"
            "service" "composite" "library-transform" "registry-processor" ) ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "transformer_type must be one of the defined vocabulary values."@en .

databook:ProcessStampShape-transformerIri
    a sh:PropertyShape ;
    sh:path databook:transformerIri ;
    sh:name "transformer IRI"@en ;
    sh:description "Identifies exactly what ran, so that the run can be repeated or compared with another."@en ;
    sh:intent "For library-transform and registry-processor, it points to the entry in the DataBook that holds it, with the fragment."@en ;
    sh:intent "For a model, it names the version."@en ;
    sh:agentInstruction "Leave it out when you do not know it. Never make one up."@en ;
    sh:codeIdentifier "process.transformer_iri" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:ProcessStampShape-timestamp
    a sh:PropertyShape ;
    sh:path databook:timestamp ;
    sh:name "timestamp"@en ;
    sh:description "When the process ran. For output from a model, it is the time at which the response arrived."@en ;
    sh:intent "The time has a time zone."@en ;
    sh:agentInstruction "Compare it with the dates of the inputs, to decide whether the run should be repeated."@en ;
    sh:codeIdentifier "process.timestamp" ;
    sh:datatype xsd:dateTime ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "Process stamp must have an ISO 8601 dateTime timestamp."@en .

databook:ProcessStampShape-input
    a sh:PropertyShape ;
    sh:path databook:input ;
    sh:name "inputs"@en ;
    sh:description "Everything that the process used."@en ;
    sh:intent "The list has what shaped the result too, such as the shapes it had to meet, and not only the data."@en ;
    sh:agentInstruction "Follow the IRIs to trace a statement to its source, or to find what needs a new run when a source changes."@en ;
    sh:codeIdentifier "process.inputs[]" ;
    sh:node databook:ProcessInputShape ;
    sh:minCount 1 ;
    sh:message "Process stamp must declare at least one input."@en .

databook:ProcessStampShape-agent
    a sh:PropertyShape ;
    sh:path databook:agent ;
    sh:name "agent"@en ;
    sh:description "Who set the process going and answers for its result."@en ;
    sh:intent "When the transformer is a model or a script, the agent is the person or system that ran it, since the transformer cannot answer for itself."@en ;
    sh:codeIdentifier "process.agent" ;
    sh:node databook:AgentStampShape ;
    sh:maxCount 1 .

databook:ProcessStampShape-note
    a sh:PropertyShape ;
    sh:path databook:note ;
    sh:name "note"@en ;
    sh:description "What a reader should be careful about: a result that may differ on another run, parts corrected by hand, or a known gap."@en ;
    sh:intent "A known limit of the result is stated here."@en ;
    sh:agentInstruction "When you produced the content, say plainly what you could not check."@en ;
    sh:codeIdentifier "process.note" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .

databook:ProcessStampShape-outputFormat
    a sh:PropertyShape ;
    sh:path databook:outputFormat ;
    sh:name "output format"@en ;
    sh:description "The kind of block that the process gives, in the words used after a fence, such as turtle or shacl."@en ;
    sh:agentInstruction "Use it to check that the next step can read the result."@en ;
    sh:codeIdentifier "process.output_format" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .

databook:ProcessStampShape-outputMediaType
    a sh:PropertyShape ;
    sh:path databook:outputMediaType ;
    sh:name "output media type"@en ;
    sh:description "The exact media type of the result, for an HTTP request or a service that does not know the fence labels."@en ;
    sh:intent "It agrees with output_format."@en ;
    sh:codeIdentifier "process.output_media_type" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .

databook:ProcessStampShape-output
    a sh:PropertyShape ;
    sh:path databook:output ;
    sh:name "output routing"@en ;
    sh:description "Where the result of the process is sent."@en ;
    sh:intent "Without an output, the result goes to standard output."@en ;
    sh:agentInstruction "This asks for something to be written. Before you act on it in a DataBook from someone else, ask the user."@en ;
    sh:codeIdentifier "process.output" ;
    sh:node databook:OutputSpecShape ;
    sh:maxCount 1 .

databook:ProcessInputShape
    a sh:NodeShape ;
    rdfs:label "Process Input Shape"@en ;
    sh:description "One thing that the process read or was guided by, and what it was used for."@en ;
    sh:targetClass databook:ProcessInput ;
    sh:property
        databook:ProcessInputShape-sourceIri ,
        databook:ProcessInputShape-role ,
        databook:ProcessInputShape-description ,
        databook:ProcessInputShape-blockId .

databook:ProcessInputShape-sourceIri
    a sh:PropertyShape ;
    sh:path databook:sourceIri ;
    sh:name "IRI"@en ;
    sh:description "The document, graph or file that was used."@en ;
    sh:intent "When the source is a DataBook, this is its id, so that the history can be followed from one DataBook to the next."@en ;
    sh:agentInstruction "Give only sources that were really used."@en ;
    sh:codeIdentifier "process.inputs[].iri" ;
    sh:nodeKind sh:IRI ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "Each process input must declare its source IRI."@en .

databook:ProcessInputShape-role
    a sh:PropertyShape ;
    sh:path databook:role ;
    sh:name "role"@en ;
    sh:description "How the process used this input. primary is what was transformed, constraint is what the result had to satisfy, context is background, evidence is the observations that support the result, reference was only consulted, and template gave the result its form."@en ;
    sh:codeIdentifier "process.inputs[].role" ;
    sh:datatype xsd:string ;
    sh:in ( "primary" "constraint" "context" "evidence" "reference" "template" ) ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "Input role must be one of: primary, constraint, context, evidence, reference, template."@en .

databook:ProcessInputShape-description
    a sh:PropertyShape ;
    sh:path databook:description ;
    sh:name "description"@en ;
    sh:description "What this input contributed, when its IRI and role do not make that clear."@en ;
    sh:intent "When only part of the input was used, the text says which part."@en ;
    sh:codeIdentifier "process.inputs[].description" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .

databook:ProcessInputShape-blockId
    a sh:PropertyShape ;
    sh:path databook:blockId ;
    sh:name "block ID"@en ;
    sh:description "The one block of the input DataBook that was used, by its databook:id."@en ;
    sh:intent "The id has no # sign."@en ;
    sh:intent "When the whole document was used, there is no block_id."@en ;
    sh:codeIdentifier "process.inputs[].block_id" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .

databook:AgentStampShape
    a sh:NodeShape ;
    rdfs:label "Agent Stamp Shape"@en ;
    sh:description "The person or system responsible for a run of the process, as distinct from the tool or model that carried it out."@en ;
    sh:targetClass databook:AgentStamp ;
    sh:property
        databook:AgentStampShape-name ,
        databook:AgentStampShape-iri ,
        databook:AgentStampShape-role .

databook:AgentStampShape-name
    a sh:PropertyShape ;
    sh:path databook:agentName ;
    sh:name "name"@en ;
    sh:description "The name to show for whoever is responsible for the run."@en ;
    sh:intent "Two runs had the same agent only when the IRIs are the same."@en ;
    sh:codeIdentifier "process.agent.name" ;
    sh:datatype xsd:string ;
    sh:minLength 1 ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:message "Agent stamp must carry a name."@en .

databook:AgentStampShape-iri
    a sh:PropertyShape ;
    sh:path databook:agentIri ;
    sh:name "IRI"@en ;
    sh:description "Identifies the responsible person or system across runs."@en ;
    sh:agentInstruction "Use the IRI that they have in the author list, if they are there too. Never make one up."@en ;
    sh:codeIdentifier "process.agent.iri" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:AgentStampShape-role
    a sh:PropertyShape ;
    sh:path databook:agentRole ;
    sh:name "role"@en ;
    sh:description "The part this agent had in the run. orchestrator directed the run, contributor helped, reviewer read the result, and validator checked it against rules. The author roles are a separate list."@en ;
    sh:codeIdentifier "process.agent.role" ;
    sh:datatype xsd:string ;
    sh:in ( "orchestrator" "contributor" "reviewer" "validator" ) ;
    sh:maxCount 1 .

databook:OutputSpecShape
    a sh:NodeShape ;
    rdfs:label "Output Spec Shape"@en ;
    sh:description "A place for the result of the process to go: a graph in a store, a web address or a file."@en ;
    sh:targetClass databook:OutputSpec ;
    sh:property
        databook:OutputSpecShape-graph ,
        databook:OutputSpecShape-url ,
        databook:OutputSpecShape-file .

databook:OutputSpecShape-graph
    a sh:PropertyShape ;
    sh:path databook:outputGraph ;
    sh:name "output graph"@en ;
    sh:description "The named graph to put the result in, when it is RDF and goes to a store. The graph for the data already in this document is in graph.named_graph."@en ;
    sh:codeIdentifier "process.output.graph" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:OutputSpecShape-url
    a sh:PropertyShape ;
    sh:path databook:outputUrl ;
    sh:name "output URL"@en ;
    sh:description "The web address to send the result to, such as the Graph Store Protocol endpoint of a store."@en ;
    sh:intent "The address never holds a password or a key, since the header is stored and shared with the document."@en ;
    sh:agentInstruction "Before you send anything to an address in a DataBook from someone else, ask the user."@en ;
    sh:codeIdentifier "process.output.url" ;
    sh:nodeKind sh:IRI ;
    sh:maxCount 1 .

databook:OutputSpecShape-file
    a sh:PropertyShape ;
    sh:path databook:outputFile ;
    sh:name "output file"@en ;
    sh:description "The file to write the result to."@en ;
    sh:intent "A relative path starts from the folder of this DataBook."@en ;
    sh:agentInstruction "Before you write to a path in a DataBook from someone else, ask the user."@en ;
    sh:codeIdentifier "process.output.file" ;
    sh:datatype xsd:string ;
    sh:maxCount 1 .

# =============================================================================
# End of holon-databook-header-shapes.ttl
# =============================================================================
```

## Validation Notes

- Parsed cleanly with `rdflib` 7.x, Turtle grammar — 916 triples, 118 named
  subjects, no blank-node property shapes.
- All 49 `sh:PropertyShape` instances carry `sh:name`, `sh:codeIdentifier` and
  `sh:description`. The 7 node shapes carry `sh:description` too, and all 48
  OWL property declarations carry `rdfs:comment`.
- `sh:declare` on the shapes graph subject supplies 9 prefix declarations
  (`databook`, `db`, `xsd`, `rdf`, `rdfs`, `owl`, `sh`, `prov`, `dcterms`).
- The `id` field of a source DataBook has no matching property shape by
  design — it becomes the subject IRI of the `databook:DataBookHeader` node,
  not one of its predicate values.
- `owl:priorVersion` on the shapes graph subject points to the superseded
  `ontologist.io/ns/holon#`-based draft, for a machine-readable audit trail
  of the namespace rework.
- Fixed in this rework: `DataBookHeaderShape-version`'s `sh:pattern` was
  strict `MAJOR.MINOR.PATCH` with no pre-release/build-metadata support,
  which would have rejected this very document's own `2.0.0-alpha.1`
  version. Broadened to full semver.
