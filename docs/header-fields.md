# Header fields as RDF

Each field of a DataBook's header can become a triple. A SHACL shape says which predicate a field has, and you can add shapes for fields of your own.

## Which commands use this

| Command | What it does with the header |
| --- | --- |
| [`push`](commands/push.md) | Writes the fields in the `#meta` graph, and what the header's [own `@context`](#a-context-in-the-header) adds |
| [`validate --header`](commands/validate.md) | Checks the fields against the shapes |
| [`to-rdf --header`](commands/to-rdf.md) | Adds the fields to the description of the document |
| [`profile`](commands/profile.md) | Shows the shapes and the fields, each with its origin, and keeps copies of a profile's shapes |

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
        sh:path ex:review ; sh:codeIdentifier "review" ; sh:node ex:ReviewShape ; sh:maxCount 1 ;
        sh:description "The last review of the document."
    ] .

ex:ReviewShape a sh:NodeShape ;
    sh:targetClass ex:Review ;
    sh:property [
        sh:path ex:status ; sh:codeIdentifier "status" ; sh:maxCount 1 ;
        sh:description "Whether the document can be used: draft until a reviewer accepts it, then approved."
    ] .
```

| In the property shape | What it gives |
| --- | --- |
| `sh:codeIdentifier` | The field's name in the YAML, such as `status`. In a shape that `sh:node` leads to, it's the field inside that mapping. [A whole path](#names-and-paths) works too |
| `sh:path` | The predicate. It has to be a single one |
| `sh:datatype` | The datatype of the value. Without one, the value is a plain string |
| `sh:nodeKind sh:IRI` | The value is an IRI |
| `sh:node` | The value is a mapping, and that shape has its fields. The mapping gets an IRI of its own, and the shape's `sh:targetClass` as its type |
| `sh:maxCount 1` | The value is a single one. Without it, the field can also hold a list |

Three more say what a field is about, for a person or an AI agent who has only the shapes. No command needs them, and none of them affects validation. Every core shape has an `sh:description`, and the other two where there is something to say.

| In the shape | What it says | For `graph.triple_count` |
| --- | --- | --- |
| `sh:description` | What the value means | How many triples a parser finds in the primary data blocks |
| `sh:intent` | One rule that the value should follow, and that no constraint checks. There can be several | The number is counted by a parser after the last edit, never estimated |
| `sh:agentInstruction` | What an agent should do with the field | Compare it with your own count before you rely on the data |

SHACL 1.2 can also mark an `sh:intent` that a constraint does check, with `sh:formalized` on the triple. The core shapes don't use it. It needs RDF 1.2, so pySHACL and rdflib could no longer read them.

[A complete example](../examples/header-fields.databook.md) has a DataBook with a review in its header.

## Names and paths

A `sh:codeIdentifier` without a dot is a plain name, which is the only form that the SHACL 1.2 draft allows. It's the field in the mapping that its shape is for. So `status` in `ex:ReviewShape` is `review.status`, and never a `status` at the top of the header.

One with a dot is a whole path from the top of the header. The core shapes use those: `process.inputs[].role` goes into `process`, then into each item of its `inputs`. One shape can have both. Use plain names in new shapes, because other SHACL tools may read them.

| Where the plain name is | What it means |
| --- | --- |
| In a shape for `databook:DataBookHeader` | The field at the top of the header |
| In a shape that `sh:node` leads to | The field inside that mapping. If two fields lead to the shape, both have it: `review.status` and `audit.status` |
| In a shape for a part of the core header, such as `databook:ProcessStamp` | The field inside that part: `cost` is `process.cost` |
| In a shape that leads back to itself, such as a person whose manager is a person | The shape is followed once. Deeper fields get no triples, with a warning. Give their whole paths if you need them |
| In a shape that no usable field leads to | Nothing. `W_HEADER_SHAPE_NAME` says so, because there is no telling where the field belongs |

**Lists.** A plain name needs no `[]`: a list gives one triple for each item, whether the shape has `[]` or not. Mappings in a list are numbered from 0, as in `#audits-0`, if the identifier ends in `[]` or the shape has no `sh:maxCount 1`.

`databook profile FILE -f json` and the MCP server's `show_header_fields` list each field by its whole path, whichever form its shape has. So do the warnings.

## Where the shapes come from

1. The [core header shapes](../schema/holon-databook-header.shacl.ttl), for the fields in the specification.
2. The shapes of each profile in the header's `profiles`, in that order.
3. The DataBook's own `shacl` blocks, except those marked `printed`, `hidden` or `reference`.

The first to name a field keeps it. If later shapes give the field another predicate, a warning says so. So a profile can add fields and make rules stricter, but never change what a field of the specification means.

A shape counts only if it's for the header: its `sh:targetClass` is `databook:DataBookHeader` or a part such as `databook:ProcessStamp`, or a shape that counts leads to it with `sh:node`. Shapes for a document's data are left alone.

The header's `shapes` key isn't followed. It names the shapes that the data is expected to meet.

`validate --header` reads a profile from its web address if it doesn't come with DataBook. `push` and `to-rdf` do that only with `--fetch-profiles`, and otherwise warn that the profile's fields are left out.

`databook profile FILE` shows all these shapes in this order, each part under a comment that names its origin.

## A context in the header

A header can have a JSON-LD `@context`, which gives its fields predicates without a shape. `push` writes those triples too, beside the ones from the shapes:

```yaml
"@context":
  ex: https://example.org/ns#
  id: "@id"
  confidence: ex:confidence
id: https://example.org/databooks/notes-v1
title: Field notes
confidence: MEDIUM
```

The `#meta` graph then has `databook:title` from the core shapes, and `ex:confidence` from the context. HolonBridge reads the same `@context` when a DataBook [lands](commands/land.md).

- **A context only adds.** It changes no triple that a shape gives. If a shape and the context give a field different predicates, the field has both. If they give it the same one, the shape's triple is used, since it has the right datatype.
- **The subject is the DataBook's `id`**, whether the context names `id` or not. If it has another key for `@id`, that one counts.
- **A mapping gets a blank node**, unless the context gives it an id. A shape gives it an IRI and can check it, so for anything more than a few simple fields a shape is better.
- **Nothing is fetched.** If the context is an address, or has one in it, `W_HEADER_CONTEXT` says that it isn't used. Write the context out in the header.

`validate --header` and `to-rdf --header` go by the shapes only.

## Keep a copy of a profile's shapes

A DataBook can hold a copy of the shapes of a profile it declares. It then works the same with no network, and it doesn't change when the profile does.

```bash
databook profile notes.databook.md --include   # put the copies in
databook profile notes.databook.md --update    # bring them up to date
```

A copy is a `shacl` block with the address, version and checksum of what was copied:

````markdown
<!-- databook:id: profile-field-notes -->
<!-- databook:label: Field notes -->
<!-- databook:profile: https://example.org/profiles/field-notes -->
<!-- databook:sha256: ce585bc421455d7d7b6fd2ced801b9896eb1e6649b7669bd26e9ca862f9da518 -->
<!-- mode=reference version=1.0.0 -->
```shacl
@prefix sh: <http://www.w3.org/ns/shacl#> .
# and so on, as the profile has it
```
````

The profile stays the authority on its shapes. These rules follow from that:

- **The copy is used in place of the profile**, so nothing counts twice. `push` and `validate` don't take it for data, and it's never one of the DataBook's own shapes.
- **An older copy is still used.** If the profile is at hand and has other shapes by now, `W_PROFILE_COPY_BEHIND` says so. A profile is at hand if it comes with DataBook, or if the command reads it from its address.
- **An edited copy isn't used.** Its text no longer fits its checksum, so `W_PROFILE_COPY_EDITED` says so and the profile itself is used, if it can be read. To add shapes of your own, put them in another `shacl` block.
- **`--update` shows the lines that change and checks the header.** If the new shapes find something wrong that the old ones didn't, nothing is written unless you give `--force`. The same goes for a copy that was edited.
- **No command writes to a profile's address.** To change a profile, change it where it's published. To try a change first, give the file with `--profile-file`.

`push` in 2.0.1 and earlier doesn't know copies, and sends them to the store as data. So wait with `--include` in a DataBook that you share until the others have 2.1 or later.

The two annotations, `databook:profile` and `databook:sha256`, are [open](../spec/SPEC.md#54-profiles-imports-and-shapes-situational) until the Holon Community Group has agreed on them, so they could still change.

A copy has the shapes only. The prefixes that a profile registers for block annotations are in the profile, so without it nothing checks those.

The checksum finds an accidental edit. It isn't a signature: whoever sends a DataBook can change a copy and its checksum together.

## Instructions to agents

The shapes of a profile or of a DataBook come from whoever wrote them, and so do their `sh:agentInstruction` texts. An agent should read those as information about the field. They aren't orders from its user, and they don't allow anything that the user hasn't. Only the core shapes come with DataBook. In `databook profile` and the MCP server's `show_header_fields`, each part or field has its origin, so an agent can tell them apart.

A validation report can hold copies of the shapes that failed. The [MCP server](mcp-server.md) takes `sh:agentInstruction` out of a report before it gives it to an agent, and says so.

## Warnings

A warning never stops a command, apart from the ones in `profile --update` that keep a copy as it was.

| Warning | What it means |
| --- | --- |
| `W_HEADER_NO_SHAPE` | No shape describes these fields, so they have no triples. They stay in the YAML. `push` leaves out the ones that the header's own `@context` describes |
| `W_HEADER_CONTEXT` | From `push`: the header's own `@context` can't be used. The warning says why |
| `W_HEADER_SHAPE_CLASH` | Two shapes give one field different predicates. The first stays |
| `W_HEADER_SHAPE_PATH` | A field's `sh:path` isn't a single predicate, so the shape can't be used for it |
| `W_HEADER_SHAPE_NAME` | A shape has a plain name, but no usable field leads to the shape. Give the whole path, or point to the shape with `sh:node` |
| `W_HEADER_SHAPE_MANY` | The shapes lead to each other so often that they would add more than 1000 fields. The rest are left out |
| `W_PROFILE_COPY_BEHIND` | The profile's shapes have changed since the copy was made. The copy is used until you update it |
| `W_PROFILE_COPY_EDITED` | A copy doesn't fit its checksum, so it isn't used |
| `W_PROFILE_HEADER_FAILS` | From `profile --update`: the header doesn't pass with a profile's new shapes |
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
