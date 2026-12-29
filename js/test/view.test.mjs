// databook view: what is in the page. test/browser.test.mjs looks at it in Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { databook, scratch, FENCE } from './helpers.mjs';

const BOOK = `---\nid: https://example.org/x\ntitle: X\n---\n\n# </script><script>alert(1)</script>\n\n<!-- databook:id: q -->\n${FENCE}sparql\nASK {}\n${FENCE}\n\n<!-- databook:id: secret -->\n<!-- mode=hidden -->\n${FENCE}text\nnot for the page\n${FENCE}\n`;
const dataOf = page => JSON.parse(/id="databook-data">(.*?)<\/script>/s.exec(page)[1]);

async function view(text, ...args) {
  const s = scratch();
  s.write('x.md', text);
  const r = await databook(['view', 'x.md', '-o', 'x.html', ...args], { cwd: s.dir });
  assert.equal(r.code, 0, r.stderr);
  return s.read('x.html');
}

test('the web files are up to date', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build-web.mjs', import.meta.url)), '--check'], { stdio: 'pipe' });
});

test('the page has the document, without what is hidden and with only the engines it needs', async () => {
  const page = await view(BOOK, '--header');
  const { name, text, docIri, header, hidden, engines } = dataOf(page);
  assert.deepEqual([name, docIri, header, hidden, Object.keys(engines)], ['x.md', 'https://example.org/x', true, 1, ['query']]);
  assert.match(text, /# <\/script><script>alert\(1\)/);
  assert.doesNotMatch(page, /not for the page/);
  const plain = dataOf(await view(BOOK.replaceAll('sparql', 'turtle').replace('ASK {}', '').replace('mode=hidden', 'x=y')));
  assert.deepEqual([plain.header, plain.hidden, plain.engines], [false, 0, {}]);
});

test('the page may load nothing and run no script but its own', async () => {
  const page    = await view(BOOK);
  const policy  = /Content-Security-Policy" content="([^"]*)"/.exec(page)[1];
  const scripts = [...page.matchAll(/<script(?![^>]*json)[^>]*>(.*?)<\/script>/gs)];
  assert.equal(scripts.length, 1);
  assert.equal(policy, `default-src 'none'; script-src 'sha256-${createHash('sha256').update(scripts[0][1]).digest('base64')}' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'`);
});

test('--no-open gives the path of a page only its owner can read', { skip: process.platform === 'win32' }, async () => {
  const s = scratch();
  s.write('x.md', BOOK);
  const r = await databook(['view', 'x.md', '--no-open'], { cwd: s.dir, env: { TMPDIR: s.dir } });
  assert.match(r.stdout, /page\.html\n$/);
  assert.equal(statSync(r.stdout.trim()).mode & 0o777, 0o600);
});

test('view opens the page, and says so when it cannot', { skip: process.platform !== 'linux' }, async () => {
  const s = scratch();
  s.write('x.md', BOOK);
  const run = () => databook(['view', 'x.md'], { cwd: s.dir, env: { TMPDIR: s.dir, PATH: s.dir } });
  chmodSync(s.write('xdg-open', `#!/bin/sh\necho "$1" > '${s.path('opened')}'\n`), 0o755);
  assert.equal((await run()).code, 0);
  assert.match(s.read('opened'), /^file:\/\/\/.*databook%20test.*page\.html\n$/);
  chmodSync(s.write('xdg-open', '#!/bin/sh\nexit 3\n'), 0o755);
  const failed = await run();
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /The page is at /);
  assert.equal(readdirSync(s.dir).filter(f => f.startsWith('databook-')).length, 2);
  assert.ok(readFileSync(s.path('x.md'), 'utf8') === BOOK);
});
