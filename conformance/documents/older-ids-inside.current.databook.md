---
id: https://example.org/databooks/older-ids-inside
title: older-ids-inside
type: databook
version: 1.0.0
---

# Ids inside

<!-- databook:id: data -->
<!-- databook:graph: https://example.org/g -->
```turtle
@prefix ex: <https://example.org/ns#> .
ex:a ex:b "c" .
```

<!-- databook:id: find -->
```sparql
SELECT * WHERE { ?s ?p ?o }
```
