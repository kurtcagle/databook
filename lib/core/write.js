/**
 * lib/core/write.js — write DataBook text.
 *
 * Like lib/core/read.js this has no Node dependencies. Every command that
 * writes a block goes through renderBlock(), so the written form is decided
 * in one place:
 *
 *   <!-- databook:id: my-block -->            id first
 *   <!-- databook:source: data.ttl -->        other databook: keys, sorted
 *   <!-- holon:layer: scene -->               other prefixes, sorted
 *   <!-- mode=executed endpoint=<urn:x> -->   directives on one line, mode first
 *   ```turtle
 *   ...
 *   ```
 *
 * This is the form HolonBridge writes. Ids above the fence are read by every
 * CLI since 19 May 2026. For someone on an older copy, style 'inline' writes
 * the annotations inside the fence instead.
 */

import { splitBlock, extractFrontmatter, parseBlocks } from './read.js';

export const BLOCK_STYLES = ['above', 'inline'];

/** Plain `---` frontmatter around already-serialised YAML. */
export function renderFrontmatter(yamlText) {
  return `---\n${yamlText.replace(/^(?:[ \t]*\n)+|\s+$/g, '')}\n---`;
}

/**
 * Render one fenced block with its annotations.
 *
 * @param {object}  block
 * @param {string}  [block.id]
 * @param {string}  block.label        - fence label or whole info string
 * @param {string}  block.content      - the source, without annotations
 * @param {object}  [block.meta]       - other annotations, keyed as in all_meta
 * @param {object}  [block.directives]
 * @param {object}  [options]
 * @param {string}  [options.style]    - 'above' (default) or 'inline'
 * @returns {string}
 */
export function renderBlock({ id = null, label = '', content = '', meta = {}, directives = {} },
                            { style = 'above' } = {}) {
  const annotations = annotationLines({ ...meta, ...(id != null ? { id } : {}) });
  const directive   = directiveLine(directives);
  const fence       = fenceFor(content, label);
  const open        = `${fence}${label}`;

  return (style === 'inline'
    ? [...directive, open, ...annotations, content, fence]
    : [...annotations, ...directive, open, content, fence]
  ).join('\n');
}

/** One annotation line per key: id, then databook: keys, then other prefixes. */
export function annotationLines(meta) {
  const rank = k => (k === 'id' ? 0 : k.includes(':') ? 2 : 1);
  return Object.keys(meta ?? {})
    .filter(k => meta[k] != null)
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
    .map(k => `<!-- ${k.includes(':') ? k : `databook:${k}`}: ${oneLine(meta[k])} -->`);
}

/** The directive line as a list of zero or one lines. `mode` comes first. */
export function directiveLine(directives) {
  const keys = Object.keys(directives ?? {}).filter(k => directives[k] != null);
  if (keys.length === 0) return [];
  keys.sort((a, b) => (b === 'mode') - (a === 'mode'));
  return [`<!-- ${keys.map(k => `${k}=${directives[k]}`).join(' ')} -->`];
}

function oneLine(value) {
  return String(value).replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

/**
 * The shortest fence that no line of the content can close. Three backticks
 * wherever that is enough, because CLIs up to 1.5.0 read nothing longer.
 */
function fenceFor(content, label) {
  const char = label.includes('`') ? '~' : '`';
  const closers = content.match(char === '`' ? /^ {0,3}`{3,}[ \t]*$/gm : /^ {0,3}~{3,}[ \t]*$/gm) ?? [];
  return char.repeat(Math.max(3, ...closers.map(l => l.trim().length + 1)));
}

/**
 * Replace one parsed block in the lines of its document, annotations and all.
 *
 * @param {string[]} lines   - the document, one entry per line
 * @param {object}   block   - from parseDataBook() on the same document
 * @param {object}   changes - any of renderBlock()'s fields; the rest is kept
 * @param {object}   [options] - as for renderBlock()
 * @returns {string[]}
 */
export function replaceBlock(lines, block, changes, options) {
  const { leading, source } = splitBlock(block);
  const text = renderBlock({
    label:      block.info,
    content:    source,
    // Only annotations found above the fence or leading inside it. One found
    // deeper down is still in the source.
    meta:       { ...leading, ...metaAbove(lines, block) },
    directives: block.directives,
    ...changes,
  }, options);
  return [
    ...lines.slice(0, block.lines.start),
    ...text.split('\n'),
    ...lines.slice(block.lines.close + 1),
  ];
}

function metaAbove(lines, block) {
  const zone = lines.slice(block.lines.start, block.lines.open);
  return parseBlocks([...zone, '```x', '```'])[0].all_meta;
}

/**
 * Rewrite a document in the current form: plain `---` frontmatter, and
 * annotations above their fences. The YAML text, the prose and every block's
 * source are carried over as they stand, and quoted samples are left alone.
 *
 * @param {string[]} lines
 * @returns {string[]|null} null when the text is not a DataBook. Text that only
 *          shows a <script> header inside a sample is not one.
 */
export function modernise(lines) {
  const fm = extractFrontmatter(lines);
  if (!fm.frontmatter) return null;
  if (lines.slice(0, fm.start).some(l => /^(`{3,}|~{3,})/.test(l))) return null;

  let out = lines;
  const blocks = parseBlocks(lines.slice(fm.bodyStart), fm.frontmatter, fm.bodyStart);
  for (const block of blocks.reverse()) {
    if (block.annotated_inside && !block.quoted) out = replaceBlock(out, block, {});
  }
  if (fm.form === 'legacy-script') {
    // Anything above the wrapper is prose, and must not come before `---`.
    const above = out.slice(0, fm.start).join('\n').trim();
    out = [
      ...renderFrontmatter(fm.yamlText).split('\n'),
      ...(above ? ['', ...above.split('\n')] : []),
      ...out.slice(fm.bodyStart),
    ];
  }
  return out;
}
