---
id: https://example.org/databooks/header
title: A header with fields of its own
type: databook
version: 1.0.0
created: 2026-12-31
generated: 2026-12-31T09:30:00Z
path: examples/header
profiles:
  - https://w3id.org/holon/databook#
  - https://example.org/profiles/elsewhere
review:
  status: approved
  by: https://example.org/people/ann
  score: 4.5
  final: yes
  due: 2027-01-15
  notes:
    - text: Say "why".
      line: 12
    - text: Check the shapes
  mood: calm
colours: [red, green]
places:
  city: Leeds
hue: teal
tasted: 3
process:
  transformer: A. Writer
  transformer_type: human
  timestamp: 2026-12-31T09:00:00Z
---

# Shapes for this header

<!-- databook:id: header-shapes -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix xsd:      <http://www.w3.org/2001/XMLSchema#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix ex:       <https://example.org/ns#> .

ex:HeaderShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property ex:review, ex:colour, ex:places, ex:hue, ex:title .

ex:review sh:path ex:review ; sh:codeIdentifier "review" ; sh:node ex:ReviewShape ; sh:maxCount 1 .
ex:colour sh:path ex:colour ; sh:codeIdentifier "colours[]" ; sh:datatype xsd:string .
ex:places sh:path ex:place ; sh:codeIdentifier "places" ; sh:datatype xsd:string .
ex:hue sh:path ( ex:look ex:hue ) ; sh:codeIdentifier "hue" .
ex:title sh:path ex:heading ; sh:codeIdentifier "title" .

ex:ReviewShape a sh:NodeShape ;
    sh:targetClass ex:Review ;
    sh:property
        [ sh:path ex:status ; sh:codeIdentifier "review.status" ; sh:in ( "draft" "approved" ) ; sh:minCount 1 ] ,
        [ sh:path ex:reviewer ; sh:codeIdentifier "review.by" ; sh:nodeKind sh:IRI ] ,
        [ sh:path ex:score ; sh:codeIdentifier "review.score" ; sh:datatype xsd:decimal ] ,
        [ sh:path ex:final ; sh:codeIdentifier "review.final" ; sh:datatype xsd:boolean ] ,
        [ sh:path ex:due ; sh:codeIdentifier "review.due" ; sh:datatype xsd:date ] ,
        [ sh:path ex:note ; sh:codeIdentifier "review.notes[]" ; sh:node ex:NoteShape ] .

ex:NoteShape a sh:NodeShape ;
    sh:targetClass ex:Note ;
    sh:property
        [ sh:path ex:text ; sh:codeIdentifier "review.notes[].text" ; sh:datatype xsd:string ] ,
        [ sh:path ex:line ; sh:codeIdentifier "review.notes[].line" ; sh:datatype xsd:integer ] .
```

These are for the data below, so they say nothing about the header.

<!-- databook:id: data-shapes -->
```shacl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix ex: <https://example.org/ns#> .

ex:WineShape a sh:NodeShape ;
    sh:targetClass ex:Wine ;
    sh:property [ sh:path ex:tasted ; sh:codeIdentifier "tasted" ] .
```

A sample is not read either.

<!-- databook:id: sample -->
<!-- mode=printed -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix ex:       <https://example.org/ns#> .

ex:SampleShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property [ sh:path ex:mood ; sh:codeIdentifier "tasted" ] .
```

This block has the name that a part of the header would get.

<!-- databook:id: process -->
```turtle
@prefix ex: <https://example.org/ns#> .
ex:barolo a ex:Wine .
```
