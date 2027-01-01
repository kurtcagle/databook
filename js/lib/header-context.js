/**
 * lib/header-context.js — what a header says by its own JSON-LD `@context`, for `push`.
 *
 * The shapes come first and are not affected: a context only adds triples, for fields that
 * no shape describes and for other predicates. The Python version is databook/header_context.py.
 */

import oxigraph from 'oxigraph';
import { HEADER_FIELDS } from './core/header.js';

/** Stands for the document while the header is read, since its id may be no absolute IRI. */
const HERE = 'urn:databook:this-document';
const isMapping = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Every context in `value` that is only an address, and whether one imports another. */
function remoteContexts(value, found = []) {
  if (Array.isArray(value)) value.forEach(v => remoteContexts(v, found));
  else if (isMapping(value)) {
    for (const [key, inner] of Object.entries(value)) {
      if (key === '@context') found.push(...[inner].flat().filter(c => typeof c === 'string'));
      if (key === '@import') found.push(String(inner));
      remoteContexts(inner, found);
    }
  }
  return found;
}

function read(header) {
  const store = new oxigraph.Store();
  store.load(JSON.stringify(header), { format: 'application/ld+json' });
  return store;
}

/** The header with the document as its subject, unless it names another subject itself. */
function aboutThisDocument(header) {
  const terms = Object.assign({}, ...[header['@context']].flat().filter(isMapping));
  const isId = key => key === '@id' || terms[key] === '@id' || terms[key]?.['@id'] === '@id';
  const { id, ...rest } = header;
  if (Object.keys(rest).some(isId)) return header;
  return { ...(isId('id') || id === undefined ? {} : { id }), ...rest, '@id': HERE };
}

/** The same header without the field at `path`, in every item of a list on the way. */
function without(holder, [name, ...rest]) {
  if (Array.isArray(holder)) return holder.map(item => without(item, [name, ...rest]));
  if (!isMapping(holder) || !Object.hasOwn(holder, name)) return holder;
  const { [name]: value, ...others } = holder;
  return rest.length ? { ...others, [name]: without(value, rest) } : others;
}

const valuesAt = (holder, [name, ...rest]) => [holder].flat().filter(isMapping)
  .flatMap(h => (rest.length ? valuesAt(h[name], rest) : [h[name]].flat()));

/**
 * What the header's own `@context` adds to the triples that shapes give.
 *
 * @param {object} frontmatter
 * @param {string} subject      The IRI of the document
 * @param {import('./core/header.js').HeaderFields} [fields]
 * @returns {{ triples: string, warnings: string[], left: (undescribed: string[]) => string[] }}
 *          `triples` is N-Triples. `left` takes the fields that no shape describes, and
 *          gives those that the context says nothing about either
 */
export function headerContext(frontmatter, subject, fields = HEADER_FIELDS) {
  const nothing = why => ({
    triples: '', left: undescribed => undescribed,
    warnings: why ? [`W_HEADER_CONTEXT: the header's @context is not used, because ${why}`] : [],
  });
  if (!isMapping(frontmatter) || !Object.hasOwn(frontmatter, '@context')) return nothing();
  const [remote] = remoteContexts(frontmatter);
  if (remote !== undefined) return nothing(`it names another one, ${remote}, and DataBook does not fetch it. Write the context out in the header`);

  let header = aboutThisDocument(frontmatter), store;
  try {
    // A field with one predicate by both a shape and the context is the shape's: it knows the datatype.
    for (const { key, path } of fields.fields) {
      const name = key.replace('[]', '');
      if (name === 'type' || name.includes('.') || !Object.hasOwn(header, name)) continue;
      const alone = read({ '@context': header['@context'], '@id': HERE, [name]: header[name] });
      if (alone.match(oxigraph.namedNode(HERE), oxigraph.namedNode(path)).length) header = without(header, [name]);
    }
    store = read(header);
  } catch (e) {
    return nothing(`it can't be read: ${e.message ?? e}`);
  }
  if (store.match().some(q => q.graph.termType !== 'DefaultGraph')) return nothing('it puts triples in a graph of their own');

  const size = store.size;
  const left = path => {
    const names = path.replaceAll('[]', '').split('.');
    if (read(without(header, names)).size === size) return [path];
    const inside = new Set(valuesAt(header, names).filter(isMapping).flatMap(v => Object.keys(v))
      .filter(name => !name.startsWith('@')));
    return [...inside].flatMap(name => left(`${path}.${name}`));
  };
  return {
    triples: store.dump({ format: 'application/n-triples', from_graph_name: oxigraph.defaultGraph() })
      .replaceAll(`<${HERE}>`, () => `<${subject}>`),
    warnings: [],
    left: undescribed => undescribed.flatMap(left),
  };
}
