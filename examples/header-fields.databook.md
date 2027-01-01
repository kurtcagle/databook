---
id: https://w3id.org/databook/examples/header-fields-v1
title: "A header with fields of its own"
type: databook
version: 1.0.0
created: 2026-12-31
license: CC-BY-4.0
description: >
  Adds a review to the header. The shapes in this document give each field of the
  review its predicate and its datatype.
review:
  status: approved
  reviewer: https://example.org/people/ann
  score: 4.5
  due: 2027-06-30
process:
  transformer: "The DataBook project"
  transformer_type: human
  inputs:
    - iri: https://github.com/kurtcagle/databook/blob/main/spec/SPEC.md
      role: reference
  timestamp: 2026-12-31T12:00:00Z
---

# A header with fields of its own

The specification has no `review`. The shapes below add it: `sh:codeIdentifier` has the name of a field in the YAML, `sh:path` has its predicate, and `sh:description` says what it means. `sh:intent` adds a rule that the shapes can't check, and `sh:agentInstruction` says what an AI agent should do with the field.

<!-- databook:id: header-shapes -->
<!-- databook:label: Shapes for this header -->
```shacl
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix xsd:      <http://www.w3.org/2001/XMLSchema#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix ex:       <https://example.org/ns#> .

ex:HeaderShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property [
        sh:path ex:review ; sh:codeIdentifier "review" ;
        sh:node ex:ReviewShape ; sh:maxCount 1 ;
        sh:description "The last review of the document." ;
        sh:intent "The review is of this version, and not of an earlier one." ;
        sh:agentInstruction "Check the review before you rely on the data."
    ] .

ex:ReviewShape a sh:NodeShape ;
    sh:targetClass ex:Review ;
    sh:description "One person's judgement of one version of the document." ;
    sh:property
        [ sh:path ex:status ; sh:codeIdentifier "status" ;
          sh:in ( "draft" "approved" ) ; sh:minCount 1 ; sh:maxCount 1 ;
          sh:description "Whether the document can be used: draft until a reviewer accepts it, then approved." ] ,
        [ sh:path ex:reviewer ; sh:codeIdentifier "reviewer" ; sh:nodeKind sh:IRI ;
          sh:description "The person who made the review." ] ,
        [ sh:path ex:score ; sh:codeIdentifier "score" ; sh:datatype xsd:decimal ;
          sh:description "The reviewer's judgement of the quality, from 0 to 5." ] ,
        [ sh:path ex:due ; sh:codeIdentifier "due" ; sh:datatype xsd:date ;
          sh:description "The day by which the document needs a new review." ;
          sh:intent "After this day, the status is out of date." ] .
```

`ex:ReviewShape` is the shape of `review`, because `sh:node` leads there. So `status` in it is the field inside the review, and a `status` at the top of the header would be another field. The whole path, `review.status`, works as well.

`databook to-rdf examples/header-fields.databook.md --header` writes the review as this:

<!-- databook:id: result -->
<!-- mode=printed -->
```turtle
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ex:  <https://example.org/ns#> .

<https://w3id.org/databook/examples/header-fields-v1>
    ex:review <https://w3id.org/databook/examples/header-fields-v1#review> .

<https://w3id.org/databook/examples/header-fields-v1#review> a ex:Review ;
    ex:status "approved" ;
    ex:reviewer <https://example.org/people/ann> ;
    ex:score "4.5"^^xsd:decimal ;
    ex:due "2027-06-30"^^xsd:date .
```

`databook validate examples/header-fields.databook.md --header` checks the header against the same shapes. With `status: maybe` it reports a violation. [Header fields as RDF](../docs/header-fields.md) has the rules.
