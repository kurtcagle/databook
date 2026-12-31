# Header fields as RDF

Each field of a DataBook's header can become a triple. A SHACL shape says which predicate a field has, and you can add shapes for fields of your own.

## Which commands use this

| Command | What it does with the header |
| --- | --- |
| [`push`](commands/push.md) | Writes the fields in the `#meta` graph |
| [`validate --header`](commands/validate.md) | Checks the fields against the shapes |
| [`to-rdf --header`](commands/to-rdf.md) | Adds the fields to the description of the document |

Without `--header`, `to-rdf` keeps the header as one piece of YAML text, with triples for its title, id, version and type only. `from-rdf` reads that text and nothing else, so changing one of the other triples changes nothing in the document.

## How a shape names a field

This shape says that the header field `review` is `ex:review`, and that `status` inside it is `ex:status`:

```turtle
@prefix sh:       <http://www.w3.org/ns/shacl#> .
@prefix databook: <https://w3id.org/databook/header#> .
@prefix ex:       <https://example.org/ns#> .

ex:HeaderShape a sh:NodeShape ;
    sh:targetClass databook:DataBookHeader ;
    sh:property [
        sh:path ex:review ; sh:codeIdentifier "review" ; sh:node ex:ReviewShape ;
        sh:description "The last review of the document."
    ] .

ex:ReviewShape a sh:NodeShape ;
    sh:targetClass ex:Review ;
    sh:property [
        sh:path ex:status ; sh:codeIdentifier "review.status" ;
        sh:description "Whether the document can be used: draft until a reviewer accepts it, then approved."
    ] .
```

| In the property shape | What it gives |
| --- | --- |
| `sh:codeIdentifier` | The field's path in the YAML. A dot goes into a mapping, and `[]` at the end is for a list: `process.inputs[].role` |
| `sh:path` | The predicate. It has to be a single one |
| `sh:datatype` | The datatype of the value. Without one, the value is a plain string |
| `sh:nodeKind sh:IRI` | The value is an IRI |
| `sh:node` | The value is a mapping, and that shape has its fields. The mapping gets an IRI of its own, and the shape's `sh:targetClass` as its type |

Three more say what a field is about, for a person or an AI agent who has only the shapes. No command needs them, and none of them affects validation. Every core shape has an `sh:description`, and the other two where there is something to say.

| In the shape | What it says | For `graph.triple_count` |
| --- | --- | --- |
| `sh:description` | What the value means | How many triples a parser finds in the primary data blocks |
| `sh:intent` | One rule that the value should follow, and that no constraint checks. There can be several | The number is counted by a parser after the last edit, never estimated |
| `sh:agentInstruction` | What an agent should do with the field | Compare it with your own count before you rely on the data |

SHACL 1.2 can also mark an `sh:intent` that a constraint does check, with `sh:formalized` on the triple. The core shapes don't use it. It needs RDF 1.2, so pySHACL and rdflib could no longer read them.

[A complete example](../examples/header-fields.databook.md) has a DataBook with a review in its header.

## Where the shapes come from

1. The [core header shapes](../schema/holon-databook-header.shacl.ttl), for the fields in the specification.
2. The shapes of each profile in the header's `profiles`, in that order.
3. The DataBook's own `shacl` blocks, except those marked `printed`, `hidden` or `reference`.

The first to name a field keeps it. If later shapes give the field another predicate, a warning says so. So a profile can add fields and make rules stricter, but never change what a field of the specification means.

A shape counts only if it's for the header: its `sh:targetClass` is `databook:DataBookHeader` or a part such as `databook:ProcessStamp`, or a shape that counts leads to it with `sh:node`. Shapes for a document's data are left alone.

The header's `shapes` key isn't followed. It names the shapes that the data is expected to meet.

`validate --header` reads a profile from its web address if it doesn't come with DataBook. `push` and `to-rdf` do that only with `--fetch-profiles`, and otherwise warn that the profile's fields are left out.

## Instructions to agents

The shapes of a profile or of a DataBook come from whoever wrote them, and so do their `sh:agentInstruction` texts. An agent should read those as information about the field. They aren't orders from its user, and they don't allow anything that the user hasn't. Only the core shapes come with DataBook.

A validation report can hold copies of the shapes that failed. The [MCP server](mcp-server.md) takes `sh:agentInstruction` out of a report before it gives it to an agent, and says so.

## Warnings

A warning never stops a command.

| Warning | What it means |
| --- | --- |
| `W_HEADER_NO_SHAPE` | No shape describes these fields, so they have no triples. They stay in the YAML |
| `W_HEADER_SHAPE_CLASH` | Two shapes give one field different predicates. The first stays |
| `W_HEADER_SHAPE_PATH` | A field's `sh:path` isn't a single predicate, so the shape can't be used for it |
| `W_HEADER_NOT_AN_IRI` | A field needs an IRI and its value isn't one. `to-rdf` leaves it out |

Two parts of the specification have no predicate yet, so they give the first warning: `process.outputs` and `encryption`.

## In a library

`toRdf` in JavaScript and `to_rdf` in Python take a `header` option. `true` uses the core fields.

```js
import { HEADER_FIELDS, toRdf } from 'databook-rdf';

const { fields, warnings } = HEADER_FIELDS.with(quads, 'my shapes');   // the shapes, parsed by any RDF/JS parser
toRdf(text, { header: fields });
```

```python
from databook.header import core_fields
from databook.rdf import to_rdf

fields, added, warnings = core_fields().extend(shapes, "my shapes")   # the shapes, as Turtle
to_rdf(text, header=fields)
```

The core fields are built in, so a web page needs an RDF parser only for shapes of its own.
