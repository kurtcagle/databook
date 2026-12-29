/**
 * lib/core/document.js — read a DataBook into its ordered parts, and write it
 * in canonical form.
 *
 * A DataBook is a frontmatter header followed by a sequence of segments, each
 * either prose (Markdown) or a fenced block in any language. This module keeps
 * the whole document, in order. It gives the same answers as HolonBridge's
 * holonbridge/databook_rdf.py and the Python library's document.py, which the
 * files in conformance/documents check. read.js serves the commands that work
 * on one block and leave every other line as it is.
 *
 * The canonical form is a normal form, and writing it again changes nothing:
 *   - line endings are LF and a leading byte order mark is dropped;
 *   - one blank line between segments, none at either end of a prose segment;
 *   - a block's header is databook:id, the other databook: keys in key order,
 *     other prefix:key comments in key order, then one directive line (mode
 *     first, then key order);
 *   - fences are backticks, long enough to hold the source. Tilde fences are
 *     kept only when the info string has a backtick in it;
 *   - comments above a fence that are neither prefix:key: value nor key=value
 *     stay in the prose before the block.
 *
 * Documents in an older form are read in full. `olderForms` says which was met.
 */

import yaml from 'js-yaml';
import { sha1 } from './sha1.js';
import { MODE_DISPLAY_ONLY_VALUES, normaliseText, parseDataBook } from './read.js';
import { modernise } from './write.js';

/** A document or graph that cannot be read. `code` names the reason. */
export class DataBookError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DataBookError';
    this.code = code;
  }
}

/** Order by Unicode code point, as Python does. JavaScript's own order differs above U+FFFF. */
export function byCodePoint(a, b) {
  const x = [...a], y = [...b];
  for (let i = 0; i < x.length && i < y.length; i++) {
    if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0);
  }
  return x.length - y.length;
}

export class Prose {
  constructor(text) { this.text = text; }
  render() { return this.text; }
}

export class Block {
  /** `meta` has databook: keys bare (`label`) and any other as `prefix:key`. */
  constructor({ info = '', source = '', id = null, meta = {}, directives = {} } = {}) {
    Object.assign(this, { info, source, id, meta, directives });
  }

  /** The first word of the info string: the language the block is in. */
  get lang() { return this.info.trim().split(/\s+/)[0]; }

  /** Whether the block is there to be read, and is not live data. */
  get isSample() {
    return MODE_DISPLAY_ONLY_VALUES.has(this.directives.mode) || this.meta['display-only'] === 'true';
  }

  render() {
    const lines = this.id ? [`<!-- databook:id: ${this.id} -->`] : [];
    const outer = k => k.includes(':');
    for (const key of Object.keys(this.meta).sort((a, b) => outer(a) - outer(b) || byCodePoint(a, b))) {
      lines.push(`<!-- ${outer(key) ? key : `databook:${key}`}: ${this.meta[key]} -->`);
    }
    const keys = Object.keys(this.directives).sort((a, b) => (b === 'mode') - (a === 'mode') || byCodePoint(a, b));
    if (keys.length) lines.push(`<!-- ${keys.map(k => `${k}=${this.directives[k]}`).join(' ')} -->`);

    const char = this.info.includes('`') ? '~' : '`';
    const longest = Math.max(0, ...(this.source.match(char === '`' ? /`+/g : /~+/g) ?? []).map(run => run.length));
    const fence = char.repeat(Math.max(3, longest + 1));
    return [...lines, fence + this.info, ...(this.source ? [this.source] : []), fence].join('\n');
  }
}

export class DataBook {
  /**
   * @param {string|null} frontmatterRaw  The YAML between the `---` lines, verbatim. null when there is none.
   * @param {(Prose|Block)[]} segments
   * @param {string[]} olderForms         Which older forms the text was in: `script-frontmatter`, `annotations-inside-fence`.
   */
  constructor(frontmatterRaw = null, segments = [], olderForms = []) {
    Object.assign(this, { frontmatterRaw, segments, olderForms });
  }

  /** The header as an object. Dates and other scalars that JSON does not have stay strings. */
  get frontmatter() {
    if (!this.frontmatterRaw?.trim()) return {};
    let loaded;
    try {
      loaded = yaml.load(this.frontmatterRaw, { schema: yaml.JSON_SCHEMA });
    } catch (e) {
      throw new DataBookError('bad-frontmatter', `frontmatter is not valid YAML: ${e.message}`);
    }
    return loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? loaded : {};
  }

  get blocks() { return this.segments.filter(s => s instanceof Block); }

  /** The document in canonical form. */
  render() {
    const parts = this.segments.map(s => s.render());
    if (this.frontmatterRaw !== null) parts.unshift(`---\n${this.frontmatterRaw}${this.frontmatterRaw && '\n'}---`);
    return `${parts.join('\n\n')}\n`;
  }
}

// ─── Parsing ─────────────────────────────────────────────────────────────────

const RE_FRONTMATTER = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;
const RE_FENCE_OPEN  = /^(`{3,}|~{3,})(.*)$/;
const RE_META        = /^<!--\s*([\p{L}\p{N}_-]+):([\p{L}\p{N}_.-]+):\s*(.+?)\s*-->\s*$/u;
const RE_DIRECTIVE   = /^<!--\s*((?:[\p{L}\p{N}_-]+=\S+\s*)+)-->\s*$/u;

/** What a comment above a fence says, or null. */
function headerLine(line) {
  const text = line.trim();
  const meta = RE_META.exec(text);
  if (meta) return { meta: [[meta[1] === 'databook' ? meta[2] : `${meta[1]}:${meta[2]}`, meta[3]]], directives: [] };
  const directive = RE_DIRECTIVE.exec(text);
  if (!directive) return null;
  const pairs = directive[1].trim().split(/\s+/).filter(t => t.includes('='));
  return { meta: [], directives: pairs.map(t => [t.slice(0, t.indexOf('=')), t.slice(t.indexOf('=') + 1)]) };
}

function flushProse(lines, segments) {
  let start = 0, end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  if (start < end) segments.push(new Prose(lines.slice(start, end).join('\n')));
  lines.length = 0;
}

/** The text with any older form rewritten, and the forms that were met. */
function currentForm(text) {
  const book = parseDataBook(text);
  if (book && /^\s*\n---/.test(text)) text = text.trimStart();   // blank lines before the header
  if (!book?.legacy.length) return [text, []];
  const lines = modernise(text.split('\n'));
  return lines ? [lines.join('\n'), book.legacy] : [text, []];
}

/**
 * Read a DataBook. Only a fence that starts in the first column opens a block.
 *
 * @param {string} source
 * @returns {DataBook}
 * @throws {DataBookError} with code `unterminated-fence`, `duplicate-id` or
 *         `bad-frontmatter`.
 */
export function parse(source) {
  let [text, olderForms] = currentForm(normaliseText(source.replace(/^\uFEFF+/, '')));

  let frontmatterRaw = null;
  const header = RE_FRONTMATTER.exec(text);
  if (header) {
    frontmatterRaw = header[1] ?? '';
    text = text.slice(header[0].length);
  }

  const lines = text.split('\n');
  const segments = [];
  const prose = [];
  const seen = new Set();
  for (let i = 0; i < lines.length; i++) {
    const [, fence, info] = RE_FENCE_OPEN.exec(lines[i]) ?? [];
    if (!fence || (fence[0] === '`' && info.includes('`'))) { prose.push(lines[i]); continue; }

    // The comments directly above the fence that mean something. Walk up until
    // one does not. What is left stays prose.
    const zone = [];
    for (let entry; prose.length && (entry = headerLine(prose.at(-1))); prose.pop()) zone.unshift(entry);
    const { id = null, ...meta } = Object.fromEntries(zone.flatMap(e => e.meta));
    const directives = Object.fromEntries(zone.flatMap(e => e.directives));
    flushProse(prose, segments);

    const closing = new RegExp(`^${fence[0]}{${fence.length},}[ \\t]*$`);
    let end = i + 1;
    while (end < lines.length && !closing.test(lines[end])) end++;
    if (end === lines.length) {
      throw new DataBookError('unterminated-fence', `unterminated code fence: '${lines[i]}' is never closed`);
    }
    if (id !== null) {
      if (seen.has(id)) throw new DataBookError('duplicate-id', `duplicate databook:id '${id}'`);
      seen.add(id);
    }
    segments.push(new Block({ info: info.trim(), source: lines.slice(i + 1, end).join('\n'), id, meta, directives }));
    i = end;
  }
  flushProse(prose, segments);

  const book = new DataBook(frontmatterRaw, segments, olderForms);
  book.frontmatter;   // report bad YAML now, not at first use
  return book;
}

// ─── Identity ────────────────────────────────────────────────────────────────

const shortHash = (...parts) => sha1(parts.join('\0')).slice(0, 10);

/** Percent-encode a string for use after `#` in an IRI. */
export const fragment = value =>
  encodeURIComponent(value).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%3A/g, ':');

export const isAbsoluteIri = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/.test(value);

/** The frontmatter `id` when it is an absolute IRI, else a hash of the text. */
export function documentIri(book, text = null) {
  const { id } = book.frontmatter;
  return isAbsoluteIri(id) ? id.split('#')[0] : `urn:databook:${shortHash(text ?? book.render())}`;
}

/**
 * The IRI of every segment, in order. A block with an id is `<doc>#<id>`.
 * Anything else is named by its content, with -2, -3 for exact repeats, so
 * that inserting a paragraph does not rename the rest.
 */
export function segmentIris(book, docIri) {
  const base = docIri.split('#')[0];
  const seen = new Map();
  return book.segments.map(s => {
    const name = s instanceof Prose ? `p-${shortHash(s.text)}`
      : s.id ? fragment(s.id) : `b-${shortHash(s.info, s.source)}`;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return `${base}#${name}${count > 1 ? `-${count}` : ''}`;
  });
}
