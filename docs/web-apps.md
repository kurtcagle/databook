# DataBooks in a web page

The JavaScript library reads and writes DataBooks in a web page, with no server. It is one file, [`web/databook.mjs`](../web/databook.mjs), about 60 KB, and it loads nothing else.

[`examples/web/index.html`](../examples/web/index.html) is a working page: paste a DataBook, and it lists the blocks and shows the document as RDF. To try it:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

from the top of the repository, then open `http://127.0.0.1:8000/examples/web/index.html`. (A page opened straight from disk may not load a module.)

## Read a document

```html
<script type="module">
  import { parse } from './databook.mjs';

  const response = await fetch('notes.databook.md');
  const book = parse(await response.text());

  book.frontmatter.title;
  for (const block of book.blocks) {
    console.log(block.id, block.lang, block.source);
  }
</script>
```

With a bundler, install the npm package and import the same functions from `databook-rdf`.

| On a `DataBook` | |
| --- | --- |
| `frontmatter` | The header as an object |
| `frontmatterRaw` | The header's text as written |
| `segments` | Prose and blocks, in order. Prose has `text` |
| `blocks` | The blocks only |
| `olderForms` | Which older forms the text was in, if any |
| `render()` | The document in canonical form |

| On a `Block` | |
| --- | --- |
| `id`, `lang`, `source` | Its id, its language, and its content |
| `info` | The whole line after the fence, such as `turtle title=x` |
| `meta` | Its annotations, such as `meta.label` or `meta['holon:layer']` |
| `directives` | Its directives, such as `directives.mode` |
| `isSample` | `true` when it is marked `printed`, `hidden` or `reference`, so it is not live data |

## Handle a bad document

`parse` throws a `DataBookError`. Its `code` is `unterminated-fence`, `duplicate-id` or `bad-frontmatter`.

```js
try {
  show(parse(text));
} catch (error) {
  if (!error.code) throw error;
  tell(`This DataBook can't be read: ${error.message}`);
}
```

## Change a document and save it

```js
import { Block, parse } from './databook.mjs';

const book = parse(text);
book.blocks.find(block => block.id === 'people').source = newTurtle;
book.segments.push(new Block({ id: 'shapes', info: 'shacl', source: shapes }));
const result = book.render();
```

`render` keeps every block and every passage. It settles the layout, as `databook format` does.

## Get the RDF

`toRdf` describes the whole document, and `fromRdf` rebuilds it:

```js
import { fromRdf, toRdf, toTurtle } from './databook.mjs';

const { quads } = toRdf(book);
toTurtle(quads);
fromRdf(quads).render() === book.render();   // true
```

`toRdf(book, { header: true })` also writes each field of the header as a triple. [Header fields as RDF](header-fields.md#in-a-library) shows how to add fields of your own.

The quads are plain [RDF/JS](https://rdf.js.org) terms, so N3.js, Comunica and other libraries take them as they are.

For the data inside the blocks, bring a parser. This uses [N3.js](https://github.com/rdfjs/N3.js):

```js
import { Parser, Store } from 'n3';

const { payloads, warnings } = toRdf(book, {
  parseRdf: (source, format, baseIRI) => new Parser({ format, baseIRI }).parse(source),
});
const data = new Store([...payloads.values()].flat());
```

Each RDF block goes in a graph of its own. Samples are left out, and a block that does not parse gives a warning. To run SPARQL on the data in a page, load the same quads in [Oxigraph](https://www.npmjs.com/package/oxigraph), which works in a browser too. The page of [`databook view`](commands/view.md) does that.

## Keep the page safe

A DataBook can come from anyone.

- Put its text in a page with `textContent`, never `innerHTML`. If you turn its Markdown into HTML, turn raw HTML off in the Markdown library.
- Show HTML and SVG blocks only in a sandboxed `iframe`.
- Don't run a block's code, or send a query to the `endpoint` it names, unless the person using the page has seen it and said yes.
- `fetch` can only read a DataBook from another site when that site allows it (CORS).
- Never put a HolonBridge token in a page that others open. Ask your own server for the data.
