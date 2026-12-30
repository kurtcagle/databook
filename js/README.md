# DataBook for Node.js and web pages

A command line and a library for DataBooks: Markdown documents with a YAML
header and fenced blocks of RDF, SPARQL, SHACL and other data.

## Install

With Node.js 18 or later:

```sh
npm install -g databook-rdf
databook --version
```

The npm packages called `databook` and `databook-cli` are other people's.
[Installation](https://github.com/kurtcagle/databook/blob/main/docs/installation.md) has the details, and the optional tools.
There is a Python version too, with the same commands: `pip install databook`.

## The command line

```sh
databook head people.databook.md          # what is in it
databook view people.databook.md          # read it in a browser
databook to-rdf people.databook.md        # the whole document as RDF
databook create people.ttl --title People # make one from a data file
databook push people.databook.md --dataset notes
```

[All the commands](https://github.com/kurtcagle/databook/tree/main/docs/commands)
have a page each. If you used version 1.5, read
[what changes](https://github.com/kurtcagle/databook/blob/main/docs/migrating-to-2.md) first.

## The library

```js
import { readFile } from 'node:fs/promises';
import { parse, toRdf } from 'databook-rdf';

const book = parse(await readFile('notes.databook.md', 'utf8'));
book.frontmatter.title;
book.blocks.map(block => [block.id, block.lang]);
book.render();                    // canonical form
toRdf(book);                      // header, prose and blocks, in order
```

It needs nothing from Node.js, so a bundler can put it in a web page. For a page
with no bundler, `web/databook.mjs` in this package is the same library in one
file. [DataBooks in a web page](https://github.com/kurtcagle/databook/blob/main/docs/web-apps.md) shows both.

Licensed under the Apache License 2.0.
