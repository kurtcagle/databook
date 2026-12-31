---
id: https://example.org/databooks/heron
title: Herons at the weir
type: databook
version: 1.0.0
created: 2026-12-31
profiles:
  - https://w3id.org/holon/databook#
  - https://example.org/profiles/field-notes
weather: Mist, then sun
site: https://example.org/places/weir
mood: calm
process:
  transformer: A. Writer
  transformer_type: human
  inputs:
    - iri: https://example.org/notebooks/12
      role: primary
  timestamp: 2026-12-31T09:00:00Z
---

# Herons at the weir

<!-- databook:id: herons -->
<!-- field:page: 12 -->
```turtle
@prefix ex: <https://example.org/ns#> .
ex:heron ex:seenAt ex:weir .
```

<!-- databook:id: header-shapes -->
<!-- databook:label: Fields of this notebook -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix ex:       <https://example.org/ns#> .

[] a sh:NodeShape ; sh:targetClass databook:DataBookHeader ;
    sh:property [ sh:path ex:mood ; sh:codeIdentifier "mood" ; sh:description "How the writer felt." ] .
```

Two of them, in the shallows.

<!-- databook:id: profile-field-notes -->
<!-- databook:label: Field notes -->
<!-- databook:profile: https://example.org/profiles/field-notes -->
<!-- databook:sha256: ce585bc421455d7d7b6fd2ced801b9896eb1e6649b7669bd26e9ca862f9da518 -->
<!-- mode=reference version=1.0.0 -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix xsd:      <http://www.w3.org/2001/XMLSchema#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix field:    <https://example.org/field#> .

field:NotesShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property field:NotesShape-weather , field:NotesShape-site .

field:NotesShape-weather a sh:PropertyShape ;
    sh:codeIdentifier "weather" ;
    sh:path field:weather ;
    sh:datatype xsd:string ;
    sh:maxCount 1 ;
    sh:description "The weather while the notes were taken."@en ;
    sh:intent "What was seen, and not a forecast."@en ;
    sh:agentInstruction "Leave it out when the notes don't say."@en .

field:NotesShape-site a sh:PropertyShape ;
    sh:codeIdentifier "site" ;
    sh:path field:site ;
    sh:nodeKind sh:IRI ;
    sh:description "The place that the notes are about."@en .
```
