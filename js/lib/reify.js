/**
 * Frontmatter → Turtle, in the databook: namespace (https://w3id.org/databook/header#).
 * Used by `databook push --meta` and `databook validate --header`.
 *
 * The mapping is in the shapes and not here: lib/core/header.js reads each property
 * shape's sh:codeIdentifier (the YAML path) and sh:path (the predicate). A new field
 * needs a new property shape, in schema/holon-databook-header.shacl.ttl for all
 * DataBooks, or in a profile or the DataBook itself for some. After a change to the
 * first, run js/scripts/generate-context.mjs.
 *
 * The `type` field's token -> class mapping comes from the core shapes too, by
 * `databook:typeToken` on each class.
 */

import fs from 'fs';
import path from 'path';
import { Parser as N3Parser } from 'n3';
import { HEADER_FIELDS, HeaderFields, readShapes, undescribedWarning } from './core/header.js';
import { SCHEMA_DIR } from './schema-dir.js';

const XSD = 'http://www.w3.org/2001/XMLSchema#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const SHAPES_PATH = path.join(SCHEMA_DIR, 'holon-databook-header.shacl.ttl');

/** What the core shapes file says, from the file itself and not from the copy built in to lib/core. */
export const loadShapes = () => readShapes(new N3Parser().parse(getBundledShapesText()));

/**
 * The bundled shapes file's raw Turtle content, for callers that need to
 * union it with other shapes graphs (e.g. `databook validate --header`,
 * which validates a frontmatter projection against core plus any declared
 * profiles' shapes) rather than only its parsed sh:codeIdentifier index.
 * @returns {string}
 */
export function getBundledShapesText() {
  return fs.readFileSync(SHAPES_PATH, 'utf8');
}

/**
 * The databook: namespace, as the shapes file's own sh:declare gives it.
 * @returns {string}
 */
export const getDatabookNamespace = () => HEADER_FIELDS.namespace;

/**
 * The header fields for one DataBook: the core ones, then those that its profiles name,
 * then those that its own `shacl` blocks name.
 *
 * @param {{ iri: string, ok: boolean, shapesText?: string }[]} profiles  From resolveProfiles()
 * @param {string[]} own  The text of the DataBook's own live `shacl` blocks
 * @returns {{ fields: HeaderFields, shapes: string[], warnings: string[] }}
 *          `shapes` has the text of what to validate the header with, besides the core shapes
 */
export function headerFieldsFor(profiles, own) {
  let fields = HEADER_FIELDS;
  const shapes = [], warnings = [];
  const extend = (text, source) => {
    let more;
    try { more = fields.with(new N3Parser().parse(text), source); } catch { return null; }
    fields = more.fields;
    warnings.push(...more.warnings);
    return more.added;
  };
  for (const p of profiles) {
    if (!p.ok || !p.shapesText) continue;
    shapes.push(p.shapesText);
    if (!extend(p.shapesText, `profile <${p.iri}>`)) warnings.push(`the shapes of profile <${p.iri}> are not valid Turtle`);
  }
  // A block that names no header field has shapes for the document's data, and is not for here.
  for (const text of own) if (extend(text, "the DataBook's own shapes")?.length) shapes.push(text);
  return { fields, shapes, warnings };
}

// ─── Turtle ──────────────────────────────────────────────────────────────────

function ttlLiteral(value) {
  const escaped = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return `"${escaped}"`;
}

function ttlValue({ iri, text, datatype }) {
  if (iri !== undefined) return `<${iri}>`;
  if (datatype === null) return ttlLiteral(text);
  if (datatype === `${XSD}integer` || datatype === `${XSD}boolean`) return text;
  return `${ttlLiteral(text)}^^${datatype.startsWith(XSD) ? `xsd:${datatype.slice(XSD.length)}` : `<${datatype}>`}`;
}

/**
 * Serialise DataBook frontmatter as a Turtle string.
 * Subject is the DataBook `id` IRI (or a file:// URI as fallback).
 * @param {object} frontmatter
 * @param {string|null} filePath    Fallback for id generation
 * @param {HeaderFields} [fields]   The core fields by default
 * @param {(warning: string) => void} [warn]  Told of the fields that no shape describes
 * @param {typeof import('./header-context.js').headerContext} [readContext]
 *        When given, the header's own `@context` adds triples too
 * @returns {string}
 */
export function frontmatterToTurtle(frontmatter, filePath = null, fields = HEADER_FIELDS, warn = () => {}, readContext = null) {
  const subject = frontmatter.id ?? `file://${encodeURI(filePath ?? 'unknown')}`;
  const { facts, undescribed } = fields.describe(frontmatter, subject);
  const more = readContext?.(frontmatter, subject, fields);
  more?.warnings.forEach(warn);
  undescribedWarning(more ? more.left(undescribed) : undescribed).forEach(warn);
  return [
    `@prefix databook: <${fields.namespace}> .`,
    `@prefix xsd:      <${XSD}> .`,
    ``,
    ...facts.map(f => `<${f.subject}> ${f.predicate === RDF_TYPE ? 'a' : `<${f.predicate}>`} ${ttlValue(f.value)} .`),
  ].join('\n') + '\n' + (more?.triples ?? '');
}
