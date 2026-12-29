/**
 * lib/core/read.js — read a DataBook from text.
 *
 * Takes a string and returns plain objects. Nothing in lib/core touches the
 * file system, the process or any other Node API, so the same code can run
 * in a web page. lib/parser.js adds the file handling the CLI needs.
 *
 * ── What is read ─────────────────────────────────────────────────────────────
 *
 * Frontmatter, in priority order:
 *   1. Current: plain `---` YAML at the start of the document.
 *   2. Older (v1.0): the same YAML inside
 *      <script language="application/yaml"> ... </script>.
 *
 * Block annotations:
 *   1. Current: <!-- databook:id: x --> lines above the opening fence. The
 *      zone may mix annotations and directive lines in any order, and one
 *      blank line between the zone and the fence is tolerated.
 *   2. Older (v1.1): the same lines inside the fence, before the payload.
 *   Where both set the same key, the line above the fence wins.
 *
 * Block directives (v1.2+): un-namespaced key=value pairs above the fence,
 *   <!-- mode=executed endpoint=<urn:jena:local> cache=true -->
 *
 * Every older form is read in full. `legacy` on the result says which of them
 * the document uses, so that a caller can mention it.
 *
 * ── Fences ───────────────────────────────────────────────────────────────────
 *
 * Releases up to 1.5.0 recognised exactly one opener: three backticks and a
 * bare label. Longer fences, tilde fences, info strings with attributes and
 * fences with no label were skipped, line by line. A block in one of those
 * forms is now returned if it carries an id. An anonymous one is still left
 * out, so `push` and `head` see no unnamed blocks that 1.5.0 did not see.
 *
 * Skipping a longer fence line by line also meant that sample blocks quoted
 * inside it were read as blocks of the document. Files in use may depend on
 * that, so they are still returned, marked `quoted: true`. Inside a fence that
 * has an id of its own they are part of that block's source and nothing else.
 */

import yaml from 'js-yaml';

// ─── Line patterns ───────────────────────────────────────────────────────────

const RE_SCRIPT_OPEN  = /^<script\s+language=["']application\/yaml["']\s*>\s*$/;
const RE_SCRIPT_CLOSE = /^<\/script>\s*$/;
const RE_YAML_DELIM   = /^---\s*$/;

// The one opener that releases up to 1.5.0 recognise.
const RE_PLAIN_OPEN   = /^```([\w][\w.\-+]*)\s*$/;
// Any column-0 fence: a run of three or more backticks or tildes, then the
// info string.
const RE_ANY_FENCE    = /^(`{3,}|~{3,})(.*)$/;
const RE_LABEL        = /^[\w][\w.\-+]*/;

// Matches <!-- prefix:key: value --> for ANY prefix, not only `databook:`.
// A profile declared in frontmatter `profiles[]` may register a prefix of
// its own (S4.3 of the DataBook Specification Primer, e.g. `holon:` or
// `okf:`) via the sh:declare table on its PROF descriptor -- see
// lib/profiles.js. Storage convention: the core `databook:` prefix is stored
// under the bare key (`id`, not `databook:id`), matching every consumer's
// existing expectations; any other prefix is stored under the full
// `prefix:key` string, so `all_meta['holon:layer']` is distinguishable from
// a same-named core key and from another profile's `okf:layer`. A caller
// that wants to know whether a prefix is one a declared profile registers
// resolves frontmatter.profiles via lib/profiles.js and checks with its
// findUnregisteredPrefixes(); this pattern only decides whether a line is a
// prefix:key annotation at all.
const RE_META_COMMENT = /^<!--\s*([\w-]+):([\w-]+):\s*(.*?)\s*-->\s*$/;
// Block directive line: one or more un-namespaced key=value tokens.
// Values may not contain whitespace; IRIs are conventionally angle-bracketed.
const RE_DIRECTIVE    = /^<!--\s*((?:[\w-]+=\S+\s*)+)-->\s*$/;

// ─── Label and mode tables ───────────────────────────────────────────────────

// Block labels that are display-only by default (not RDF/SPARQL payloads)
const DISPLAY_ONLY_LABELS = new Set([
  'javascript', 'js', 'typescript', 'ts', 'python', 'py',
  'bash', 'sh', 'shell', 'zsh', 'fish',
  'html', 'css', 'sql', 'java', 'rust', 'go', 'ruby', 'php', 'c', 'cpp',
]);

// Directive `mode` values (S8.3 of the DataBook Specification Primer) that
// mean "not a live payload" in the same sense display-only always has here:
// printed (for reading, not execution), hidden (present but suppressed from
// rendered views), reference (surfaceable on demand, not shown by default).
// mode=executed and mode=rendered do NOT imply display-only -- an executed
// block IS the payload, and a rendered block's payload status is governed
// by its fence label exactly as before. This is additive to, not a
// replacement for, the ad hoc `databook:display-only: true` key, which
// predates the spec's mode directive and remains accepted for backward
// compatibility; mode is the spec-aligned way to say the same thing going
// forward.
export const MODE_DISPLAY_ONLY_VALUES = new Set(['printed', 'hidden', 'reference']);

// RDF-pushable block labels (for push command)
export const PUSHABLE_LABELS = new Set([
  'turtle', 'turtle12', 'trig', 'json-ld', 'shacl', 'sparql-update',
]);

// RDF-loadable labels (for process command)
export const RDF_LABELS = new Set([
  'turtle', 'turtle12', 'trig', 'json-ld', 'shacl',
]);

// ─── Documents ───────────────────────────────────────────────────────────────

/** Strip a UTF-8 BOM and normalise CRLF and bare CR to LF. */
export function normaliseText(content) {
  return content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Parse a DataBook from string content.
 *
 * @param {string} content
 * @param {string|null} filePath  Carried through to the result unchanged.
 * @returns {{ frontmatter: object, blocks: Block[], rawBody: string,
 *             filePath: string|null, form: string, bodyStart: number,
 *             legacy: string[] }|null}
 *          null when the text has no DataBook frontmatter. `bodyStart` and
 *          each block's `lines` are 0-based line numbers in `content`.
 */
export function parseDataBook(content, filePath = null) {
  const lines = normaliseText(content).split('\n');

  const { frontmatter, bodyStart, form } = extractFrontmatter(lines);
  if (!frontmatter) return null;

  const bodyLines = lines.slice(bodyStart);
  const blocks = parseBlocks(bodyLines, frontmatter, bodyStart);

  const legacy = [];
  if (form === 'legacy-script') legacy.push('script-frontmatter');
  if (blocks.some(b => b.annotated_inside && !b.quoted)) legacy.push('annotations-inside-fence');

  return {
    frontmatter,
    blocks,
    rawBody: bodyLines.join('\n'),
    filePath,
    form,  // 'canonical' | 'legacy-script'
    bodyStart,
    legacy,
  };
}

/**
 * Extract YAML frontmatter from the lines of a document.
 *
 * Returns { frontmatter, bodyStart, form, yamlText, start } where `start` is
 * the first line of the frontmatter wrapper, or { frontmatter: null }.
 */
export function extractFrontmatter(lines) {
  // ── 1. Plain --- on the first non-empty line ───────────────────────────────
  let firstContent = 0;
  while (firstContent < lines.length && lines[firstContent].trim() === '') firstContent++;

  if (firstContent < lines.length && RE_YAML_DELIM.test(lines[firstContent])) {
    let fmEnd = -1;
    for (let i = firstContent + 1; i < lines.length; i++) {
      if (RE_YAML_DELIM.test(lines[i])) { fmEnd = i; break; }
    }
    if (fmEnd > firstContent) {
      const yamlText = lines.slice(firstContent + 1, fmEnd).join('\n');
      try {
        const frontmatter = yaml.load(yamlText, { schema: yaml.JSON_SCHEMA });
        return { frontmatter, bodyStart: fmEnd + 1, form: 'canonical', yamlText, start: firstContent };
      } catch { /* malformed YAML — fall through to the older form */ }
    }
  }

  // ── 2. <script language="application/yaml"> wrapper (v1.0) ─────────────────
  for (let i = 0; i < lines.length; i++) {
    if (!RE_SCRIPT_OPEN.test(lines[i].trim())) continue;
    for (let j = i + 1; j < lines.length; j++) {
      if (!RE_SCRIPT_CLOSE.test(lines[j].trim())) continue;
      const yamlText = extractYamlFromBlock(lines.slice(i + 1, j));
      try {
        const frontmatter = yaml.load(yamlText, { schema: yaml.JSON_SCHEMA });
        return { frontmatter, bodyStart: j + 1, form: 'legacy-script', yamlText, start: i };
      } catch { /* malformed YAML — keep looking */ }
      break;
    }
  }

  return { frontmatter: null, bodyStart: 0, form: null, yamlText: null, start: -1 };
}

/** YAML text from inside a <script> wrapper, with or without inner --- lines. */
function extractYamlFromBlock(lines) {
  let start = -1, end = -1;
  for (let i = 0; i < lines.length; i++) {
    if (RE_YAML_DELIM.test(lines[i])) {
      if (start < 0) start = i;
      else { end = i; break; }
    }
  }
  if (start >= 0 && end > start) return lines.slice(start + 1, end).join('\n');
  if (start >= 0) return lines.slice(start + 1).join('\n');
  return lines.join('\n');
}

// ─── Fences ──────────────────────────────────────────────────────────────────

/**
 * Read the fence that opens on line `i`, if there is one.
 *
 * @returns {{ label: string, info: string, plain: boolean, open: number,
 *             close: number }|null}
 *          `plain` marks the one form releases up to 1.5.0 recognise.
 *          `close` is the closing fence line, or lines.length when a plain
 *          fence is never closed.
 */
function readFence(lines, i) {
  const plain = RE_PLAIN_OPEN.exec(lines[i]);
  if (plain) {
    let close = i + 1;
    while (close < lines.length && !/^```\s*$/.test(lines[close])) close++;
    return { label: plain[1], info: plain[1], plain: true, open: i, close };
  }

  const any = RE_ANY_FENCE.exec(lines[i]);
  if (!any) return null;
  const [, run, rest] = any;
  const info = rest.trim();
  if (run[0] === '`' && info.includes('`')) return null;   // inline code, not a fence

  // A close is the same character, at least as long, and nothing after it.
  const reClose = new RegExp(`^\\${run[0]}{${run.length},}\\s*$`);
  for (let close = i + 1; close < lines.length; close++) {
    if (reClose.test(lines[close])) {
      return { label: RE_LABEL.exec(info)?.[0] ?? '', info, plain: false, open: i, close };
    }
    // A block inside that 1.5.0 reads past our own close means this was not
    // an opener after all, but a stray fence line.
    const inner = RE_PLAIN_OPEN.test(lines[close]) ? readFence(lines, close) : null;
    if (inner) {
      if (inner.close >= lines.length || endsWithin(lines, close, inner.close, reClose)) return null;
      close = inner.close;
    }
  }
  return null;   // never closed: skip the line, as before
}

/** Whether a line between two others would close the surrounding fence. */
function endsWithin(lines, from, to, reClose) {
  for (let i = from + 1; i <= to; i++) if (reClose.test(lines[i])) return true;
  return false;
}

/**
 * Collect the annotation zone above an opening fence.
 *
 * @returns {{ meta: object, directives: object, start: number }} `start` is
 *          the first line that belongs to the block: the top of the zone, or
 *          the fence itself when there is no zone.
 */
function readZone(lines, fenceLine) {
  const meta = {};
  const directiveLines = [];
  let start = fenceLine;
  let i = fenceLine - 1;

  // Tolerate a single blank line between the zone and the fence. Nothing else
  // could plausibly own an annotation immediately preceding a fence, and an
  // annotation orphaned by a stray blank line makes the block anonymous,
  // which can cause it to collide with other blocks on push.
  if (i >= 0 && lines[i].trim() === '') i--;

  // Walking backward, the first occurrence in reading order is met last and
  // wins on duplicate annotation keys.
  for (; i >= 0; i--) {
    const m = RE_META_COMMENT.exec(lines[i]);
    if (m) { meta[storeKey(m[1], m[2])] = m[3].trim(); start = i; continue; }
    const d = RE_DIRECTIVE.exec(lines[i]);
    if (d) { directiveLines.unshift(d[1]); start = i; continue; }
    break;
  }

  const directives = {};
  for (const spec of directiveLines) Object.assign(directives, parseTokens(spec));
  return { meta, directives, start };
}

function storeKey(prefix, key) {
  return prefix === 'databook' ? key : `${prefix}:${key}`;
}

function parseTokens(spec) {
  const out = {};
  for (const token of spec.trim().split(/\s+/)) {
    const eq = token.indexOf('=');
    if (eq > 0) out[token.slice(0, eq)] = token.slice(eq + 1);
  }
  return out;
}

// ─── Blocks ──────────────────────────────────────────────────────────────────

/**
 * Parse fenced blocks from the lines of a document body.
 *
 * @param {string[]} bodyLines
 * @param {object|null} frontmatter  Supplies block roles via process.inputs.
 * @param {number} offset            Added to every line number returned.
 * @returns {Block[]}
 *
 * @typedef {Object} Block
 * @property {string|null} id           - databook:id annotation value
 * @property {string} label             - fence language label
 * @property {string} info              - the whole info string
 * @property {string|null} role         - from frontmatter process.inputs
 * @property {string} content           - full block content (all lines joined)
 * @property {string[]} contentLines    - content lines
 * @property {number} line_count        - non-comment content lines
 * @property {number} comment_count     - annotation lines inside the fence
 * @property {boolean} display_only     - true if display-only (label, `display-only` key, or `mode` -- see MODE_DISPLAY_ONLY_VALUES)
 * @property {Object} all_meta          - all annotation values
 * @property {Object} directives        - key=value directives (mode, endpoint, ...)
 * @property {string|null} mode         - shorthand for directives.mode
 * @property {boolean} plain            - true for the fence form 1.5.0 reads: ``` and a bare label
 * @property {boolean} quoted           - true for a sample block inside a longer, unnamed fence
 * @property {boolean} annotated_inside - true if it uses the older in-fence annotations
 * @property {{start: number, open: number, close: number}} lines
 *           - start of the annotation zone, opening fence, closing fence
 */
export function parseBlocks(bodyLines, frontmatter = null, offset = 0) {
  const roleMap = {};
  for (const inp of frontmatter?.process?.inputs ?? []) {
    if (inp.block_id) roleMap[inp.block_id] = inp.role ?? null;
  }

  const blocks = [];
  let i = 0;

  while (i < bodyLines.length) {
    const fence = readFence(bodyLines, i);
    if (!fence) { i++; continue; }

    const zone = readZone(bodyLines, fence.open);
    const contentLines = bodyLines.slice(fence.open + 1, fence.close);
    i = fence.close + 1;

    const allMeta = { ...zone.meta };
    let commentCount = 0;
    if (fence.plain) {
      // Older in-fence annotations. Only plain fences ever carried them.
      for (const line of contentLines) {
        const m = RE_META_COMMENT.exec(line);
        if (!m) continue;
        const key = storeKey(m[1], m[2]);
        if (!(key in zone.meta)) allMeta[key] = m[3].trim();
        commentCount++;
      }
    }

    const id = allMeta['id'] ?? null;
    if (!fence.plain && !id) {
      for (const inner of parseBlocks(contentLines, frontmatter, offset + fence.open + 1)) {
        // Newer forms were never read here, so only what 1.5.0 saw is kept.
        if (inner.plain) blocks.push({ ...inner, quoted: true });
      }
      continue;
    }

    const { directives } = zone;
    blocks.push({
      id,
      label:            fence.label,
      info:             fence.info,
      role:             id ? (roleMap[id] ?? null) : null,
      content:          contentLines.join('\n'),
      contentLines,
      line_count:       contentLines.length - commentCount,
      comment_count:    commentCount,
      display_only:     allMeta['display-only'] === 'true'
                        || DISPLAY_ONLY_LABELS.has(fence.label)
                        || MODE_DISPLAY_ONLY_VALUES.has(directives.mode),
      all_meta:         allMeta,
      directives,
      mode:             directives.mode ?? null,
      plain:            fence.plain,
      quoted:           false,
      annotated_inside: leadingAnnotationCount(contentLines, fence.plain) > 0,
      lines: {
        start: zone.start + offset,
        open:  fence.open + offset,
        close: fence.close + offset,
      },
    });
  }

  return blocks;
}

/** How many of the first content lines are older in-fence annotations. */
function leadingAnnotationCount(contentLines, plain = true) {
  if (!plain) return 0;
  let n = 0;
  while (n < contentLines.length && RE_META_COMMENT.test(contentLines[n])) n++;
  return n;
}

/**
 * The payload of a block: its content without older in-fence annotations.
 *
 * Annotation-shaped lines are dropped wherever they stand in the block, as
 * every release so far has done.
 */
export function blockPayload(block) {
  if (block.comment_count === 0) return block.contentLines.join('\n');
  return block.contentLines.filter(l => !RE_META_COMMENT.test(l)).join('\n');
}

/**
 * Split a block into the annotations that can move above the fence and the
 * source that stays inside it. Only the leading run of annotation lines
 * moves: the same shape further down may be part of the source.
 */
export function splitBlock(block) {
  const n = leadingAnnotationCount(block.contentLines, block.comment_count > 0);
  const leading = {};
  for (const line of block.contentLines.slice(0, n)) Object.assign(leading, parseAdjacentAnnotation(line));
  return { leading, source: block.contentLines.slice(n).join('\n') };
}

// ─── Single lines ────────────────────────────────────────────────────────────

/**
 * Parse one <!-- databook:key: value --> line into { key: value }, or null if
 * the line is not an annotation.
 */
export function parseAdjacentAnnotation(line) {
  const m = RE_META_COMMENT.exec(line.trim());
  return m ? { [storeKey(m[1], m[2])]: m[3].trim() } : null;
}

/**
 * Parse one directive line (<!-- key=value ... -->) into a map, or null if
 * the line is not a directive.
 */
export function parseDirectiveLine(line) {
  const d = RE_DIRECTIVE.exec(line.trim());
  return d ? parseTokens(d[1]) : null;
}
