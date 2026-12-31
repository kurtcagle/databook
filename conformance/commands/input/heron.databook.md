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
