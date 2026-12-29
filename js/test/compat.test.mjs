// Backwards compatibility: people use DataBooks in production, so nothing
// that 1.5.0 reads may read differently, whatever form it is written in.
//
// conformance/read-by-1.5.0.json records what release 1.5.0 read from each
// DataBook in conformance/older-forms/ and examples/. The older forms are kept in the forms they were
// written in, older ones included, so do not modernise them. If a file is
// edited on purpose, update its entry by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseDataBook, blockPayload } from '../lib/parser.js';
import { modernised, reading } from '../scripts/modernise.mjs';
import { databook, scratch, FENCE } from './helpers.mjs';

const root = new URL('../../', import.meta.url);
const recorded = JSON.parse(readFileSync(new URL('conformance/read-by-1.5.0.json', root), 'utf8'));

function summary(text) {
  const db = parseDataBook(text);
  return {
    id: db.frontmatter.id ?? null,
    frontmatter_keys: Object.keys(db.frontmatter).length,
    blocks: db.blocks.map(b => {
      const { id, ...meta } = b.all_meta;
      return {
        id: b.id, label: b.label, role: b.role, display_only: b.display_only,
        meta: Object.fromEntries(Object.entries(meta).sort()), directives: b.directives,
        lines: b.line_count,
        sha256: createHash('sha256').update(blockPayload(b)).digest('hex').slice(0, 16),
      };
    }),
  };
}

for (const [file, expected] of Object.entries(recorded)) {
  test(`reads as 1.5.0 did: ${file}`, () => {
    const raw = readFileSync(new URL(file, root), 'utf8');
    assert.deepEqual(summary(raw), expected);
    assert.deepEqual(reading(modernised(raw)), reading(raw), 'and the same once modernised');
  });
}

test('the older forms are still among the test files', () => {
  const forms = new Set(Object.keys(recorded).flatMap(f => parseDataBook(readFileSync(new URL(f, root), 'utf8')).legacy));
  assert.deepEqual([...forms].sort(), ['annotations-inside-fence', 'script-frontmatter']);
});

test('an older file is mentioned once on stderr, and not under --quiet', async () => {
  const s = scratch();
  const file = s.write('old.databook.md', `<script language="application/yaml">\n---\nid: x\n---\n</script>\n\n${FENCE}turtle\n<!-- databook:id: a -->\n${FENCE}\n`);
  const r = await databook(['extract', file, '--list']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^a\t/);
  assert.equal(r.stderr.match(/W_OLDER_FORM/g).length, 1);
  assert.equal((await databook(['head', file, '-q'])).stderr, '');
});
