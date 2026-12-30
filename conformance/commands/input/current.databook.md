---
id: https://example.org/databooks/current
title: People and places
type: databook
version: 1.2.0
created: 2026-06-01
author:
  - name: A. Writer
    role: orchestrator
subject: [people, places]
graph:
  named_graph: https://example.org/graphs/people
---

# People and places

<!-- databook:id: people -->
<!-- databook:label: Who is who -->
```turtle
@prefix ex: <https://example.org/ns#> .
ex:ann a ex:Person ; ex:name "Ann" ; ex:lives ex:leeds .
ex:leeds a ex:Place .
```

## Query

<!-- databook:id: names -->
```sparql
PREFIX ex: <https://example.org/ns#>
SELECT ?name WHERE { ?who ex:name ?name }
```

<!-- databook:id: person-shape -->
```shacl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix ex: <https://example.org/ns#> .
ex:PersonShape a sh:NodeShape ; sh:targetClass ex:Person ;
  sh:property [ sh:path ex:name ; sh:minCount 1 ] .
```
