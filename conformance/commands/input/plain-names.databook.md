---
id: https://example.org/databooks/plain-names
title: A header whose shapes use plain names
type: databook
version: 1.0.0
created: 2026-12-31
review:
  status: approved
  reviewer:
    name: Ann
audits:
  - status: open
    reviewer:
      name: Bo
      role: auditor
  - status: closed
status: draft
process:
  transformer: A. Writer
  transformer_type: human
  cost: 0.25
  timestamp: 2026-12-31T09:00:00Z
---

# Shapes with plain names

A plain name is the field inside the mapping that its shape is for. Nothing describes the `status` of the whole header, or the `role` in the first audit.

<!-- databook:id: header-shapes -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix xsd:      <http://www.w3.org/2001/XMLSchema#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix ex:       <https://example.org/ns#> .

ex:HeaderShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property
        [ sh:path ex:review ; sh:codeIdentifier "review" ; sh:node ex:ReviewShape ; sh:maxCount 1 ;
          sh:description "The last review." ] ,
        [ sh:path ex:audit ; sh:codeIdentifier "audits" ; sh:node ex:ReviewShape ;
          sh:description "Each audit so far." ] .

ex:ReviewShape a sh:NodeShape ;
    sh:targetClass ex:Review ;
    sh:property
        [ sh:path ex:status ; sh:codeIdentifier "status" ; sh:datatype xsd:string ; sh:maxCount 1 ;
          sh:description "Where it stands." ; sh:intent "One word." ] ,
        [ sh:path ex:reviewer ; sh:codeIdentifier "reviewer" ; sh:node ex:PersonShape ; sh:maxCount 1 ;
          sh:description "Who did it." ] .

ex:PersonShape a sh:NodeShape ;
    sh:property
        [ sh:path ex:name ; sh:codeIdentifier "name" ; sh:datatype xsd:string ; sh:maxCount 1 ;
          sh:description "The person's full name." ] .

ex:CostShape a sh:NodeShape ;
    sh:targetClass databook:ProcessStamp ;
    sh:property
        [ sh:path ex:cost ; sh:codeIdentifier "cost" ; sh:datatype xsd:decimal ; sh:maxCount 1 ;
          sh:description "What it cost, in euros." ] .
```
