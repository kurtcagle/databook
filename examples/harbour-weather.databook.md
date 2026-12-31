---
id: https://example.org/databooks/harbour-weather-v1
title: "Harbour Weather: a DataBook for Testing View"
type: databook
version: 1.0.0
created: 2026-12-30
author:
  - name: Kurt Cagle
    iri: https://holongraph.com/people/kurt-cagle
    role: orchestrator
license: CC-BY-4.0
domain: https://example.org/harbour#
subject:
  - databook view
  - weather stations
  - SHACL validation
description: >
  Three invented weather stations, with one block for every display that
  databook view has. Each section says what you should see.
graph:
  namespace: https://example.org/harbour#
  named_graph: https://example.org/databooks/harbour-weather-v1#graph
  rdf_version: "1.2"
  turtle_version: "1.2"
  reification: true
process:
  transformer: "Claude"
  transformer_type: llm
  inputs:
    - iri: urn:input:view-test-request
      role: primary
      description: "A request for a DataBook to test the view command on"
  timestamp: 2026-12-31T01:00:00Z
  agent:
    name: Kurt Cagle
    iri: https://holongraph.com/people/kurt-cagle
    role: orchestrator
---

# Harbour Weather

Three weather stations watch a small harbour. The stations, places and readings are all invented.

> **Note:** Every section starts with a **Look for** line that says what the page should do. If it does something else, that is worth an issue.

**Look for:** the header is hidden when the page opens, and the **Show header** button brings it up as a tree that folds. A list of contents links to each heading and each named block.

| Station | Where it stands | Working since |
|---|---|---|
| North Pier | End of the pier | 2019 |
| Lighthouse | Above the *gallery* | 2021 |
| Old Quay | Beside the `tide gauge` | 2024 |

## The graph

**Look for:** coloured source, and a **Table** button that lists the triples.

<!-- databook:id: stations -->
<!-- databook:label: The three stations -->
```turtle
@prefix hbr:  <https://example.org/harbour#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd:  <http://www.w3.org/2001/XMLSchema#> .

hbr:NorthPier a hbr:Station ;
    rdfs:label "North Pier"@en, "Jetée nord"@fr ;
    hbr:height 12.5 ;
    hbr:since "2019"^^xsd:gYear ;
    hbr:feeds hbr:HarbourOffice .

hbr:Lighthouse a hbr:Station ;
    rdfs:label "Lighthouse"@en, "Phare"@fr ;
    hbr:height 41.0 ;
    hbr:since "2021"^^xsd:gYear ;
    hbr:feeds hbr:HarbourOffice, hbr:Coastguard .

hbr:OldQuay a hbr:Station ;
    rdfs:label "Old Quay"@en, "Vieux quai"@fr ;
    hbr:height 3.2 ;
    hbr:since "2024"^^xsd:gYear ;
    hbr:feeds hbr:Coastguard .
```

### Readings with their sources

**Look for:** the same two views. This block uses RDF 1.2, so each wind speed also says which instrument reported it.

<!-- databook:id: readings -->
```turtle12
@prefix hbr: <https://example.org/harbour#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

hbr:NorthPier  hbr:windSpeed 18.4 ~ hbr:reading1 {| hbr:reportedBy hbr:Cup7 ;   hbr:at "2026-12-30T09:00:00Z"^^xsd:dateTime |} .
hbr:Lighthouse hbr:windSpeed 27.9 ~ hbr:reading2 {| hbr:reportedBy hbr:Sonic2 ; hbr:at "2026-12-30T09:00:00Z"^^xsd:dateTime |} .
hbr:OldQuay    hbr:windSpeed 9.6  ~ hbr:reading3 {| hbr:reportedBy hbr:Cup3 ;   hbr:at "2026-12-30T09:05:00Z"^^xsd:dateTime |} .
```

### Named graphs

**Look for:** the table has a column for the graph.

<!-- databook:id: forecasts -->
```trig
@prefix hbr: <https://example.org/harbour#> .

hbr:morning { hbr:Lighthouse hbr:expects hbr:Gale . }
hbr:evening { hbr:Lighthouse hbr:expects hbr:Breeze . hbr:OldQuay hbr:expects hbr:Fog . }
```

## The shapes

**Look for:** a **Shapes** button that turns the source into a table of rules.

<!-- databook:id: station-shape -->
```shacl
@prefix sh:   <http://www.w3.org/ns/shacl#> .
@prefix hbr:  <https://example.org/harbour#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd:  <http://www.w3.org/2001/XMLSchema#> .

hbr:StationShape a sh:NodeShape ;
    sh:targetClass hbr:Station ;
    sh:property [
        sh:path rdfs:label ;
        sh:minCount 1 ;
        sh:uniqueLang true ;
        sh:message "A station has a name, and only one in each language"
    ] , [
        sh:path hbr:height ;
        sh:datatype xsd:decimal ;
        sh:minInclusive 0 ;
        sh:minCount 1 ;
        sh:maxCount 1 ;
        sh:message "A station stands at one height, at or above sea level"
    ] , [
        sh:path hbr:feeds ;
        sh:nodeKind sh:IRI ;
        sh:minCount 1
    ] .
```

## Queries you can run

**Look for:** a **Run** button on each. The answers come from the blocks above, with no server.

<!-- databook:id: select-windiest -->
<!-- databook:label: Stations from windiest to calmest -->
```sparql
PREFIX hbr:  <https://example.org/harbour#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

SELECT ?name ?wind ?height WHERE {
    ?station a hbr:Station ;
             rdfs:label ?name ;
             hbr:height ?height ;
             hbr:windSpeed ?wind .
    FILTER (lang(?name) = "en")
}
ORDER BY DESC(?wind)
```

This one reads the RDF 1.2 annotations:

<!-- databook:id: select-instruments -->
```sparql
PREFIX hbr: <https://example.org/harbour#>

SELECT ?station ?wind ?instrument ?at WHERE {
    ?station hbr:windSpeed ?wind {| hbr:reportedBy ?instrument ; hbr:at ?at |} .
}
ORDER BY ?station
```

This one gives a yes or no:

<!-- databook:id: ask-gale -->
```sparql
PREFIX hbr: <https://example.org/harbour#>

ASK { ?station hbr:windSpeed ?wind . FILTER (?wind > 25) }
```

This one makes new triples:

<!-- databook:id: construct-watchers -->
```sparql
PREFIX hbr: <https://example.org/harbour#>

CONSTRUCT { ?office hbr:watches ?station } WHERE { ?station hbr:feeds ?office }
```

### Queries that should hold back

**Look for:** a line that says the next query is meant for another server and runs here instead.

<!-- databook:id: select-from-endpoint -->
<!-- mode=executed endpoint=https://example.org/sparql -->
```sparql
PREFIX hbr: <https://example.org/harbour#>

SELECT (COUNT(?station) AS ?stations) WHERE { ?station a hbr:Station }
```

**Look for:** this one refuses to run, because it calls another server.

<!-- databook:id: select-service -->
```sparql
SELECT * WHERE { SERVICE <https://example.org/sparql> { ?s ?p ?o } }
```

**Look for:** no **Run** button on either of these. The first is marked as a printed sample, and the second would change data.

<!-- databook:id: printed-sample -->
<!-- mode=printed -->
```sparql
SELECT * WHERE { ?s ?p ?o } LIMIT 10
```

<!-- databook:id: update-height -->
```sparql-update
PREFIX hbr: <https://example.org/harbour#>

DELETE { hbr:OldQuay hbr:height ?old }
INSERT { hbr:OldQuay hbr:height 3.4 }
WHERE  { hbr:OldQuay hbr:height ?old }
```

## Drawings

**Look for:** three pictures, each with a **Source** button.

<!-- databook:id: data-flow -->
```mermaid
flowchart LR
  N[North Pier] --> H{{Harbour Office}}
  L[Lighthouse] --> H
  L --> C{{Coastguard}}
  Q[Old Quay] --> C
```

<!-- databook:id: station-tree -->
```graphviz
digraph harbour {
  rankdir=LR;
  node [shape=box, style=rounded, fontname="Helvetica"];
  Harbour -> "North Pier";
  Harbour -> Lighthouse;
  Harbour -> "Old Quay";
}
```

<!-- databook:id: wind-bars -->
```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 150" width="420" height="150" font-family="sans-serif" font-size="16">
  <rect width="420" height="150" fill="#ffffff"/>
  <text x="10" y="38" fill="#222222">North Pier</text>
  <rect x="110" y="20" width="184" height="26" fill="#2a7f9e"/>
  <text x="302" y="38" fill="#222222">18.4</text>
  <text x="10" y="83" fill="#222222">Lighthouse</text>
  <rect x="110" y="65" width="250" height="26" fill="#b5542b"/>
  <text x="368" y="83" fill="#222222">27.9</text>
  <text x="10" y="128" fill="#222222">Old Quay</text>
  <rect x="110" y="110" width="96" height="26" fill="#2a7f9e"/>
  <text x="214" y="128" fill="#222222">9.6</text>
</svg>
```

## Data in other forms

**Look for:** trees that fold for JSON, JSON-LD and YAML.

<!-- databook:id: settings-json -->
```json
{
  "station": "Lighthouse",
  "every": { "seconds": 60 },
  "channels": ["wind", "pressure", "visibility"],
  "backup": null,
  "active": true
}
```

<!-- databook:id: office-jsonld -->
```json-ld
{
  "@context": { "name": "http://www.w3.org/2000/01/rdf-schema#label" },
  "@id": "https://example.org/harbour#HarbourOffice",
  "name": "Harbour Office"
}
```

<!-- databook:id: rota-yaml -->
```yaml
rota:
  monday: [Ines, Tom]
  tuesday: [Ravi]
notes: "Gale drill on 2026-12-31"
```

**Look for:** tables for CSV and TSV. The second row of the first one has a comma and quotation marks inside a cell.

<!-- databook:id: readings-csv -->
```csv
station,time,wind,remark
North Pier,09:00,18.4,Steady
Lighthouse,09:00,27.9,"Gusting, ""very loud"" on the gallery"
Old Quay,09:05,9.6,
```

<!-- databook:id: tides-tsv -->
```tsv
tide	time	metres
High	04:12	4.6
Low	10:31	0.9
```

**Look for:** a small notice in its own frame. It holds a script that would replace the notice with the words "script ran", so you should never see those words.

<!-- databook:id: notice-html -->
```html
<h2 style="font-family: sans-serif">Gale warning</h2>
<p id="n" style="font-family: sans-serif">Small boats should stay in the harbour today.</p>
<script>document.getElementById('n').textContent = 'script ran'</script>
```

## A prompt

**Look for:** a box for each of the two variables. The text changes as you type, and **Copy** takes the filled-in version.

<!-- databook:id: bulletin-prompt -->
```prompt
Write a two-sentence weather bulletin for {{audience}} about the {{station}} station.
Use only the readings in this DataBook.
```

## Blocks that stay back

**Look for:** a closed line marked **Reference** that opens when you press it.

<!-- databook:id: older-shape -->
<!-- mode=reference -->
```shacl
@prefix sh:  <http://www.w3.org/ns/shacl#> .
@prefix hbr: <https://example.org/harbour#> .

hbr:StationShapeOld a sh:NodeShape ;
    sh:targetClass hbr:Station ;
    sh:property [ sh:path hbr:height ; sh:minCount 1 ] .
```

**Look for:** nothing between this line and the next heading. A hidden block sits here, and the end of the page says that one was left out.

<!-- databook:id: hidden-note -->
<!-- mode=hidden -->
```text
If you can read this in the page, hiding is broken.
```

## Odds and ends

**Look for:** plain coloured source for a language that has no display of its own.

<!-- databook:id: convert-python -->
```python
def knots(metres_per_second: float) -> float:
    """Turn metres per second into knots."""
    return metres_per_second * 1.943844
```

**Look for:** a clear message in place of the tree, because this JSON is broken on purpose. The rest of the page still works.

<!-- databook:id: broken-json -->
```json
{ "station": "Old Quay", "wind":
```

**Look for:** this block named `older-form`, even though its name is written inside the fence, the way older DataBooks did it.

```turtle
<!-- databook:id: older-form -->
@prefix hbr: <https://example.org/harbour#> .

hbr:Coastguard hbr:callsign "HARBOUR ONE" .
```
