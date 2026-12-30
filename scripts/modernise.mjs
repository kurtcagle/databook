#!/usr/bin/env node
// Rewrite DataBooks in the current form: plain `---` frontmatter, and block
// ids above the fence. Optional: the CLI reads the older forms in full.
//
//   node scripts/modernise.mjs FILE...           rewrite in place
//   node scripts/modernise.mjs --check FILE...   list files in an older form
//
// The result is read back and compared with the original before it is saved.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { modernise } from '../lib/core/write.js';
import { parseDataBook, blockPayload } from '../lib/core/read.js';
import { documentLines, matchLineEndings } from '../lib/parser.js';

/** What a document says, whichever form it is written in. */
export function reading(text) {
  const db = parseDataBook(text);
  return db && {
    frontmatter: db.frontmatter,
    blocks: db.blocks.map(b => ({
      id: b.id, label: b.label, role: b.role, display_only: b.display_only,
      meta: Object.fromEntries(Object.entries(b.all_meta).sort()),
      directives: b.directives, payload: blockPayload(b),
    })),
  };
}

/** The document in the current form, or null if it is not a DataBook. */
export function modernised(raw) {
  const lines = modernise(documentLines(raw));
  return lines && matchLineEndings(lines.join('\n'), raw);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = process.argv.slice(2).filter(a => a !== '--check');
  const check = files.length < process.argv.length - 2;
  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const out = modernised(raw);
    if (out === null) { console.error(`skipped, not a DataBook: ${file}`); process.exitCode = 1; continue; }
    if (out === raw) continue;
    if (JSON.stringify(reading(raw)) !== JSON.stringify(reading(out))) {
      console.error(`left as it is, the result would read differently: ${file}`);
      process.exitCode = 1;
      continue;
    }
    if (!check) writeFileSync(file, out);
    console.log(`${check ? 'older form' : 'rewritten'}: ${file}`);
  }
}
