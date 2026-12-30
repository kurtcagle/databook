---
id: https://example.org/databooks/prose-and-blocks
title: prose-and-blocks
type: databook
version: 1.0.0
---

# Prose and blocks

Some prose with a [link](https://example.org) and a table:

| a | b |
|---|---|
| 1 | 2 |

<!-- databook:id: core-data -->
<!-- databook:label: The data -->
<!-- holon:layer: scene -->
<!-- mode=printed authority=urn:org:x -->
```turtle
@prefix ex: <https://example.org/ns#> .
ex:a ex:b '''two
lines''' .
```

## Query

<!-- databook:id: find-all -->
<!-- mode=executed endpoint=urn:jena:local -->
```sparql
SELECT * WHERE { ?s ?p ?o }
```

```python
print("no id")
```

Closing words.
