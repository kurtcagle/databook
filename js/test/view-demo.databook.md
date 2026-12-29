---
id: https://example.org/databooks/view-demo
title: Every kind of block
type: databook
version: 1.0.0
created: 2026-06-01
author:
  - name: A. Writer
tags: []
---

# People and places

This file has one of each block that `databook view` shows in its own way. The browser test opens it.

Some *prose* with a [link](https://example.org), a <script>alert(1)</script> tag, H<sub>2</sub>O <!-- secret --> and ![pic](https://example.org/p.png).

<!-- a comment -->

| a | b |
|---|---|
| 1 | 2 |

<!-- databook:id: people -->
<!-- databook:label: Who is who -->
```turtle
PREFIX ex: <https://example.org/ns#>
ex:ann a ex:Person ; ex:name "Ann"@en ; ex:age 30 ; ex:knows [ ex:name "Bo" ] .
<< ex:ann ex:age 30 >> ex:source ex:census .
```

## Shapes

<!-- databook:id: shapes -->
```shacl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix ex: <https://example.org/ns#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
ex:PersonShape a sh:NodeShape ; sh:targetClass ex:Person ; sh:closed true ;
  sh:property [ sh:path ex:name ; sh:minCount 1 ; sh:message "A person has a name" ] ,
    [ sh:path [ sh:inversePath ex:knows ] ; sh:or ( [ sh:datatype xsd:string ] [ sh:class ex:Person ] ) ; sh:in ( 1 2 3 ) ] .
```

<!-- databook:id: names -->
```sparql
PREFIX ex: <https://example.org/ns#>
SELECT ?p ?name WHERE { ?p ex:name ?name }
```

<!-- databook:id: sample -->
<!-- mode=printed -->
```sparql
SELECT * WHERE { ?s ?p ?o }
```

```sparql-update
INSERT DATA { <urn:a> <urn:b> <urn:c> }
```

## Drawings

```mermaid
flowchart LR
  A[DataBook] --> B{Reader} --> C[(Graph)]
```

```dot
digraph { rankdir=LR; a -> b -> c }
```

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="teal"/><script>alert(1)</script></svg>
```

```html
<h1>Hello</h1><script>document.body.textContent='script ran'</script>
```

## Data

```json
{"a": [1, {"b": null}], "c": "x"}
```

```yaml
key: [1, 2]
bad: {a: "2026-01-01"}
```

```csv
name,note
Ann,"likes ""tea"", and
cake"
Bo,
```

<!-- databook:id: ask -->
```prompt
Say hello to {{name}} in {{language}}.
```

<!-- databook:id: ref -->
<!-- mode=reference -->
```python
def f(x):  # comment
    return "a" + str(x)
```

```encrypted-turtle
AAAA
```

<!-- databook:id: broken -->
```json
{broken
```

<!-- databook:id: away -->
```sparql
SELECT * WHERE { SERVICE <http://127.0.0.1:9/sparql> { ?s ?p ?o } }
```

<!-- databook:id: graph -->
```sparql
PREFIX ex: <https://example.org/ns#>
CONSTRUCT { ?b ex:knownBy ?a } WHERE { ?a ex:knows ?b }
```

<!-- databook:id: secret -->
<!-- mode=hidden -->
```text
not for the page
```
