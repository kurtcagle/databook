<script language="application/yaml">
---
id: https://example.org/databooks/older
title: An older document
type: databook
version: 1.0.0
created: 2026-04-30
---
</script>

# An older document

```turtle
<!-- databook:id: people -->
<!-- databook:graph: https://example.org/graphs/people -->
@prefix ex: <https://example.org/ns#> .
ex:ann ex:name "Ann" .
```

```sparql
<!-- databook:id: names -->
SELECT ?s WHERE { ?s ?p ?o }
```
