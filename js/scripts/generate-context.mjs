#!/usr/bin/env node
/**
 * Write what is made from the header shapes, schema/holon-databook-header.shacl.ttl:
 *
 *   schema/databook-header.context.jsonld   a JSON-LD context
 *   js/lib/core/header-core.js              the core fields, for lib/core/header.js
 *
 * The shapes file pairs every property with the YAML key that carries it
 * (sh:codeIdentifier). The JSON-LD 1.1 context says the same, so that frontmatter read
 * as YAML-LD yields the same header graph as `frontmatterToTurtle`. The second file
 * gives lib/core that pairing without a Turtle parser.
 *
 * The context is a name table: term -> property IRI, with datatype/IRI
 * coercion, @set containers for `[]` keys, and scoped contexts for nested
 * objects. It carries no other semantics. Types of nested nodes come from
 * rdfs:range in the vocabulary, not from the context.
 *
 * All term IRIs are written in full. The `type` tokens (`databook`,
 * `transformer-library`, `processor-registry`) are defined as terms for the
 * header classes, which would clash with a `databook:` prefix.
 *
 * Usage: node js/scripts/generate-context.mjs [--check]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadShapes } from '../lib/reify.js';

const XSD = 'http://www.w3.org/2001/XMLSchema#';
const COERCED = new Set(['date', 'dateTime', 'integer', 'boolean'].map(n => XSD + n));

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_OUT = path.join(here, '..', '..', 'schema', 'databook-header.context.jsonld');
export const FIELDS_OUT  = path.join(here, '..', 'lib', 'core', 'header-core.js');

function termFor(field, parent, fields) {
  const def = { '@id': field.path };

  if (field.node) {
    // nested container: scoped context holding the children's terms
    def['@context'] = scopeFor(`${field.key}.`, fields);
  } else if (field.iri) {
    def['@type'] = '@id';
  } else if (field.datatype && COERCED.has(field.datatype)) {
    def['@type'] = field.datatype;
  }
  // string-or-IRI properties (license, publisher) stay plain literals: a
  // context cannot choose by the lexical form of a value.

  if (field.key.endsWith('[]')) def['@container'] = '@set';
  return [field.key.slice(parent.length).replace(/\[\]$/, ''), def];
}

function scopeFor(parent, fields) {
  const out = {};
  const inside = fields
    .filter(f => f.key.startsWith(parent) && !f.key.slice(parent.length).includes('.') && f.key !== 'type')
    .sort((a, b) => a.key.localeCompare(b.key));
  for (const field of inside) {
    const [term, def] = termFor(field, parent, fields);
    out[term] = Object.keys(def).length === 1 ? def['@id'] : def;
  }
  return out;
}

export function buildContext() {
  const { fields, types } = loadShapes();
  const ctx = { '@version': 1.1, '@protected': true, id: '@id', type: '@type' };
  const tokens = Object.entries(types).sort(([a], [b]) => a.localeCompare(b));
  for (const [token, cls] of tokens) ctx[token] = cls;
  Object.assign(ctx, scopeFor('', fields));
  return { '@context': ctx };
}

export function serialise(ctx) {
  return JSON.stringify(ctx, null, 2) + '\n';
}

/** The core shapes as readShapes() gives them, one field on each line. */
export function fieldsModule() {
  const { fields, nodes, prefixes, types } = loadShapes();
  const lines = values => values.map(v => `    ${v},\n`).join('');
  const entries = object => lines(Object.entries(object).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`));
  return '// Made from schema/holon-databook-header.shacl.ttl by js/scripts/generate-context.mjs. Do not edit.\n'
    + `export default {\n  fields: [\n${lines(fields.map(({ about, ...f }) => JSON.stringify(f)))}  ],\n  nodes: {\n${entries(nodes)}  },\n`
    + `  prefixes: {\n${entries({ databook: prefixes.databook })}  },\n  types: {\n${entries(types)}  },\n};\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [out, text] of [[DEFAULT_OUT, serialise(buildContext())], [FIELDS_OUT, fieldsModule()]]) {
    const name = path.relative(process.cwd(), out);
    const current = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (!process.argv.includes('--check')) {
      fs.writeFileSync(out, text);
      console.log(`wrote ${name}`);
    } else if (current !== text) {
      console.error(`${name} is out of date; run: node js/scripts/generate-context.mjs`);
      process.exitCode = 1;
    } else console.log(`${name} is up to date`);
  }
}
