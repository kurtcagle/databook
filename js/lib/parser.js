/**
 * lib/parser.js — read DataBooks from files.
 *
 * The reading itself is in lib/core/read.js, which has no Node dependencies
 * and documents every form that is accepted. This module adds what the CLI
 * needs around it: opening files, resolving fragment references, and saying
 * once per file when a document still uses an older form.
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import * as core from './core/read.js';

export {
  parseBlocks, blockPayload, parseAdjacentAnnotation, parseDirectiveLine,
  MODE_DISPLAY_ONLY_VALUES, PUSHABLE_LABELS, RDF_LABELS,
} from './core/read.js';

// ─── Notes about older forms ─────────────────────────────────────────────────

const LEGACY_FORMS = {
  'script-frontmatter':       'frontmatter inside a <script> element',
  'annotations-inside-fence': 'block ids inside the fence',
};

let legacyNotes = false;
const noted = new Set();

/**
 * Turn the note about older forms on or off. It is off for code that imports
 * this module and on in the CLI, except under --quiet.
 */
export function setLegacyNotes(on) { legacyNotes = on; }

/** Say once per file which older forms it uses. */
export function noteOlderForms(name, forms) {
  if (!legacyNotes || forms.length === 0 || noted.has(name)) return;
  noted.add(name);
  process.stderr.write(
    `warn: W_OLDER_FORM: ${name} has ${forms.map(f => LEGACY_FORMS[f]).join(' and ')}. ` +
    `It is read in full; other tools may miss these.\n`
  );
}

// ─── Reading ─────────────────────────────────────────────────────────────────

/**
 * Parse a DataBook from string content. See parseDataBook in lib/core/read.js.
 * @param {string} content
 * @param {string|null} filePath  Used for relative path resolution.
 */
export function parseDataBook(content, filePath = null) {
  const db = core.parseDataBook(content, filePath);
  if (db) noteOlderForms(db.filePath ?? 'input', db.legacy);
  return db;
}

/**
 * Parse a DataBook from file path.
 * @param {string} filePath
 */
export function loadDataBookFile(filePath) {
  let content;
  try {
    content = readFileSync(filePath, 'utf8');
  } catch (e) {
    throw new Error(`file not found: ${filePath}`);
  }
  const db = parseDataBook(content, filePath);
  if (!db) throw new Error(`no DataBook frontmatter found in: ${filePath}`);
  return db;
}

/**
 * Split a document into lines whose numbers match a parsed block's `lines`,
 * keeping its own line endings.
 */
export function documentLines(raw) {
  return (/\r(?!\n)/.test(raw) ? raw.replace(/\r\n?/g, '\n') : raw).split('\n');
}

/** Give edited text the line endings of the document it came from. */
export function matchLineEndings(text, raw) {
  const crlf = /\r\n/.test(raw) && !/(^|[^\r])\n/.test(raw);
  return crlf ? text.replace(/\r?\n/g, '\r\n') : text;
}

/**
 * Where each named block of a document starts and ends, annotations included.
 * @returns {{ id: string, startLine: number, endLine: number }[]}
 */
export function namedRanges(db) {
  return db.blocks
    .filter(b => b.id)
    .map(b => ({ id: b.id, startLine: b.lines.start, endLine: b.lines.close }));
}

/** The text of each `shacl` block that is not a sample: these can name header fields. */
export const liveShapes = blocks => blocks.filter(b => b.label === 'shacl' && !b.quoted && !b.display_only).map(core.blockPayload);

/**
 * Resolve a fragment reference to { filePath, blockId }.
 * @param {string} ref   - e.g. "queries.databook.md#block-id", "#block-id", or full IRI
 * @param {string|null} basePath - path of the referencing document for relative resolution
 */
export function resolveFragment(ref, basePath = null) {
  if (ref.startsWith('#')) {
    return { filePath: basePath, blockId: ref.slice(1) };
  }
  const hashIdx = ref.indexOf('#');
  if (hashIdx >= 0) {
    const fileRef = ref.slice(0, hashIdx);
    const blockId = ref.slice(hashIdx + 1);
    // Don't resolve IRIs as file paths
    if (fileRef.startsWith('https://') || fileRef.startsWith('http://')) {
      return { filePath: null, iri: fileRef, blockId };
    }
    const resolved = basePath
      ? resolve(dirname(basePath), fileRef)
      : resolve(fileRef);
    return { filePath: resolved, blockId };
  }
  // No fragment — just a file path
  if (ref.startsWith('https://') || ref.startsWith('http://')) {
    return { filePath: null, iri: ref, blockId: null };
  }
  const resolved = basePath
    ? resolve(dirname(basePath), ref)
    : resolve(ref);
  return { filePath: resolved, blockId: null };
}

/**
 * Fetch a block by id from a DataBook file or from an already-parsed DataBook.
 * @param {string} ref       - Fragment reference string
 * @param {object|null} db   - Already-parsed DataBook (for same-document references)
 * @returns {{ block: Block, db: object }}
 */
export function fetchFragmentBlock(ref, db = null) {
  const { filePath, blockId } = resolveFragment(ref, db?.filePath ?? null);

  let targetDb = db;
  if (filePath && filePath !== db?.filePath) {
    targetDb = loadDataBookFile(filePath);
  }
  if (!targetDb) throw new Error(`Cannot resolve fragment reference: ${ref}`);
  if (!blockId) throw new Error(`Fragment reference has no block id: ${ref}`);

  const block = targetDb.blocks.find(b => b.id === blockId);
  if (!block) throw new Error(`no block with id '${blockId}' in ${filePath ?? 'document'}`);
  return { block, db: targetDb };
}

// ─── Annotation lines ────────────────────────────────────────────────────────

/**
 * Serialise a metadata object to a single adjacent annotation line.
 * The id field is always primary; if no id, uses the first key present.
 * Returns a <!-- databook:id: value --> string, or null if meta is empty.
 * @param {Object} meta
 * @returns {string|null}
 */
export function serializeAdjacentAnnotation(meta) {
  if (!meta || Object.keys(meta).length === 0) return null;
  const key = 'id' in meta ? 'id' : Object.keys(meta)[0];
  const value = meta[key];
  if (value == null) return null;
  return `<!-- databook:${key}: ${value} -->`;
}

/**
 * Serialise a metadata object to an array of internal annotation comment lines,
 * one line per key. These are placed inside the fenced block, before the payload.
 * @param {Object} meta
 * @returns {string[]}
 */
export function serializeInternalAnnotations(meta) {
  if (!meta) return [];
  return Object.entries(meta)
    .filter(([, v]) => v != null)
    .map(([k, v]) => `<!-- databook:${k}: ${v} -->`);
}
