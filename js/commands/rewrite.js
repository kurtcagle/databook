/**
 * commands/rewrite.js — databook format and databook migrate
 *
 *   databook format file.databook.md            canonical form
 *   databook migrate old.databook.md            current form, nothing else changed
 *   databook format --check *.databook.md       list what would change, exit 1
 */

import { parse } from '../lib/core/document.js';
import { parseDataBook as readBlocks, blockPayload } from '../lib/core/read.js';
import { modernise } from '../lib/core/write.js';
import { atomicWriteEncoded, resolveEncoding, writeOutput } from '../lib/encoding.js';
import { documentLines, matchLineEndings } from '../lib/parser.js';
import { failure, parseDocument, readInput } from '../lib/documents.js';

export const runFormat  = (files, opts) => rewrite(files, opts, canonical);
export const runMigrate = (files, opts) => rewrite(files, opts, currentForm);

/** Rewrite each file. One bad file does not stop the rest. */
function rewrite(files, opts, newText) {
  if (opts.output && files.length > 1) throw failure('--output takes a single input file');
  const enc = resolveEncoding(opts.encoding);
  let code = 0;
  for (const file of files) {
    let before, after;
    try {
      before = readInput(file);
      after  = newText(before, file);
    } catch (e) {
      if (!e.exitCode) throw e;
      process.stderr.write(`error: ${e.message}\n`);
      code = Math.max(code, e.exitCode);
      continue;
    }
    if (opts.check) {
      if (after !== before) { process.stdout.write(`${file}\n`); code = Math.max(code, 1); }
    } else if (opts.dryRun) {
      writeOutput(null, after, enc);
    } else if (after !== before || opts.output || opts.encoding) {
      atomicWriteEncoded(opts.output ?? file, after, enc);
      if (!opts.quiet) process.stderr.write(`info: rewritten: ${opts.output ?? file}\n`);
    }
  }
  process.exitCode = code;
}

function canonical(text, name) {
  const book = parseDocument(text, name);
  const out  = book.render();
  let same = false;
  try { same = content(parse(out)) === content(book); } catch { /* reads as something else */ }
  // Prose that starts with "---" could be taken for a header.
  if (!same) throw failure(`${name}: left as it is, because its canonical form would read differently`, 1);
  return out;
}

const pairs = object => Object.entries(object).sort();

/** What a document holds, whatever order its annotations are in. */
const content = book => JSON.stringify([book.frontmatterRaw, book.segments.map(s =>
  s.text ?? [s.info, s.id, s.source, pairs(s.meta), pairs(s.directives)])]);

function currentForm(text, name) {
  const lines = modernise(documentLines(text.replace(/^\uFEFF/, '')));
  if (!lines) throw failure(`${name}: not a DataBook, because it has no frontmatter`, 1);
  const out = (text.startsWith('\uFEFF') ? '\uFEFF' : '') + matchLineEndings(lines.join('\n'), text);
  if (out !== text && reading(out) !== reading(text)) {
    throw failure(`${name}: left as it is, because the result would read differently`, 1);
  }
  return out;
}

/** What a document says, whichever form it is written in. */
function reading(text) {
  const book = readBlocks(text);
  return book && JSON.stringify([book.frontmatter, book.blocks.map(b =>
    [b.id, b.label, b.role, b.display_only, pairs(b.all_meta), pairs(b.directives), blockPayload(b)])]);
}
