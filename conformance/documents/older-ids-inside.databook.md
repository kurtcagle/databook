---
id: https://example.org/databooks/older-ids-inside
title: older-ids-inside
type: databook
version: 1.0.0
---

# Ids inside

```turtle
<!-- databook:id: data -->
<!-- databook:graph: https://example.org/g -->
@prefix ex: <https://example.org/ns#> .
ex:a ex:b "c" .
```

```sparql
<!-- databook:id: find -->
SELECT * WHERE { ?s ?p ?o }
```
