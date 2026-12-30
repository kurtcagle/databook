# DataBook

A **DataBook** is a Markdown document that carries data. It has a YAML header that says what it is, prose to read, and fenced blocks of RDF, SPARQL, SHACL and other data that a program can use.

````markdown
---
id: https://example.org/databooks/people
type: databook
title: "People"
---

Two people, and where they live.

<!-- databook:id: homes -->
```turtle
@prefix ex: <https://example.org/> .
ex:ada ex:livesIn ex:Leeds .
ex:ben ex:livesIn ex:Cork .
```

<!-- databook:id: who-lives-where -->
```sparql
PREFIX ex: <https://example.org/>
SELECT ?who ?place WHERE { ?who ex:livesIn ?place }
```
````

This repository holds the specification, a command-line tool for Node.js and one for Python, a library for each, a library for web pages, and an MCP server for Claude and other assistants.

## Start

Install one of these. They take the same commands.

```bash
npm install -g databook-rdf      # Node.js 18 or later
```

```bash
python -m venv .venv && . .venv/bin/activate
pip install 'databook[validate]'         # Python 3.10 or later
```

The npm packages called `databook` and `databook-cli` are other people's.

[Installation](docs/installation.md) has the details, and the optional tools.

## Use

```bash
databook head people.databook.md                      # what is in it
databook view people.databook.md                      # read it in a browser
databook query people.databook.md#who-lives-where --format markdown   # run its query, with no server
databook to-rdf people.databook.md                    # the whole document as RDF
databook create people.ttl --title "People"           # make one from a data file
databook validate people.databook.md --shapes shapes.ttl
databook push people.databook.md --dataset notes      # send its data to a triplestore
databook store people.databook.md --server home --graph urn:example:people   # keep it in HolonBridge
```

[All the commands](docs/commands/README.md) have a page each.

## Read more

| | |
| --- | --- |
| [Documentation](docs/README.md) | Starts from what you want to do |
| [Moving to version 2](docs/migrating-to-2.md) | What changes for scripts and services. Your files need no change |
| [DataBooks in a web page](docs/web-apps.md) | The library for web pages, with a working example |
| [The MCP server](docs/mcp-server.md) | Let Claude work with the DataBooks in a folder |
| [The Python library](python/README.md) | Reading, writing and converting from Python |
| [The primer](spec/databook-specification-primer.databook.md), [the format reference](spec/SPEC.md) and [the property reference](spec/databook-property-reference.databook.md) | The format itself |

Version 2 changes some things for scripts and services that use version 1.5. The [release notes](docs/releases/2.0.0.md) say which.

## What is here

| Folder | Contents |
|---|---|
| [`spec/`](spec/) | The specification, the primer and the property reference |
| [`schema/`](schema/) | SHACL shapes for the header and for the document model, a JSON-LD context for the header, profiles, the build vocabulary |
| [`contract/`](contract/) | The list of commands and options that every DataBook CLI follows |
| [`conformance/`](conformance/) | The shared test set: DataBooks, and what a reader has to make of each |
| [`js/`](js/) | The JavaScript library and the Node.js CLI |
| [`python/`](python/) | The Python library, CLI and MCP server |
| [`web/`](web/) | The JavaScript library as one file for web pages, and the page of `databook view` |
| [`docs/`](docs/) | Guides, and a page for each command |
| [`examples/`](examples/) | DataBooks to start from, and a small web app |
| [`viewer/`](viewer/) | A browser extension that shows a DataBook as a formatted page |
| [`skill/`](skill/) | The DataBook skill for LLMs |

## Older DataBooks

Every form that a DataBook has been written in is read in full: block ids inside the fence (version 1.1), and a header in a `<script>` element (version 1.0). They stay readable for all of version 2, and a later version can drop one only after at least a year's notice. [`databook migrate`](docs/commands/migrate.md) rewrites a file in the current form, if you want that.

## Licence

Code, schemas and the test set are under the [Apache License 2.0](LICENSE). The specification, documentation, examples and skill are under [CC BY 4.0](LICENSE-docs.md).
