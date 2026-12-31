---
id: https://example.org/profiles/field-notes
title: Field notes
type: databook
version: 1.1.0
created: 2026-12-31
---

# Field notes

A profile for notes that are taken outdoors.

<!-- databook:id: about -->
```turtle
@prefix sh:   <http://www.w3.org/ns/shacl#> .
@prefix prof: <http://www.w3.org/ns/dx/prof/> .
@prefix xsd:  <http://www.w3.org/2001/XMLSchema#> .

<https://example.org/profiles/field-notes> a prof:Profile ;
    sh:declare [ sh:prefix "field" ; sh:namespace "https://example.org/field#"^^xsd:anyURI ] .
```

<!-- databook:id: shapes -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix xsd:      <http://www.w3.org/2001/XMLSchema#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix field:    <https://example.org/field#> .

field:NotesShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property field:NotesShape-weather , field:NotesShape-site , field:NotesShape-observer .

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
    sh:description "The place that the notes are about, or the nearest one with an address."@en .

field:NotesShape-observer a sh:PropertyShape ;
    sh:codeIdentifier "observer" ;
    sh:path field:observer ;
    sh:minCount 1 ;
    sh:description "Who took the notes."@en .
```
