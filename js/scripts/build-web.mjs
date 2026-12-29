#!/usr/bin/env node
// Bundle what runs in a web browser, for both CLIs, the extension and web apps.
//
//   node js/scripts/build-web.mjs            write the files
//   node js/scripts/build-web.mjs --check    fail if one is out of date
//
//   web/databook.mjs     the library (js/lib/core), with nothing to install
//   web/page.html        the page of `databook view`, with an empty document
//   web/*.js.gz          what some blocks need. `databook view` adds one only to
//                        a page that has such a block
//   viewer/content.js    the script of the DataBook Viewer extension
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const FROM = new URL('../view/', import.meta.url);
const TO   = new URL('../../web/', import.meta.url);
const path = (name, base = FROM) => fileURLToPath(new URL(name, base));

async function bundle(entry, options) {
  const { outputFiles, metafile } = await build({
    entryPoints: [path(entry)], bundle: true, minify: true, write: false, metafile: true, legalComments: 'none',
    platform: 'browser', target: 'es2022', charset: 'utf8', loader: { '.wasm': 'binary' }, logLevel: 'warning',
    plugins: [{ name: 'oxigraph', setup(b) { b.onResolve({ filter: /^oxigraph$/ }, () => ({ path: path('engines/oxigraph.js') })); } }],
    ...options,
  });
  for (const [file, { bytesInOutput }] of Object.values(metafile.outputs).flatMap(o => Object.entries(o.inputs))) {
    const [folder, name] = /^.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(file) ?? [];
    if (name && bytesInOutput) packages.set(name, resolve(folder));
  }
  return outputFiles[0].text.trimEnd();
}

const packages = new Map();
// What the packages' own licence files leave out.
const ALSO = {
  '@viz-js/viz': `Copyright Michael Daines. Contains Graphviz, under the Eclipse Public License 2.0
(https://graphviz.org/license/), with its source code at https://gitlab.com/graphviz/graphviz,
and Expat, under the MIT licence (https://github.com/libexpat/libexpat).`,
  oxigraph: 'Copyright the Oxigraph developers. Source code and licences: https://github.com/oxigraph/oxigraph',
};
const files = {};

files['databook.mjs'] = `${await bundle('../lib/core/index.js', { format: 'esm' })}\n`;
const script = await bundle('page.js', { format: 'esm' });
const style  = readFileSync(path('page.css'), 'utf8').trimEnd();
files['page.html'] = readFileSync(path('page.html'), 'utf8')
  .replace('SCRIPT_HASH', createHash('sha256').update(script).digest('base64'))
  .replace('>STYLE<', () => `>\n${style}\n<`)
  .replace('>SCRIPT<', () => `>${script}<`);
for (const name of ['query', 'mermaid', 'graphviz']) {
  files[`${name}.js.gz`] = await bundle(`engines/${name}.js`, { format: 'iife', globalName: `databook_${name}` });
}

files['../viewer/content.js'] = `${await bundle('../../viewer/src/content.js', { format: 'iife', minify: false, nodePaths: [path('../node_modules')] })}\n`;

files['LICENSES.txt'] = `The files in this folder, and viewer/content.js, are made by js/scripts/build-web.mjs\nand contain these packages.\n${
  [...packages].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, dir]) => {
    const { version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const file = readdirSync(dir).find(f => /^licen[cs]e/i.test(f));
    return `\n${'─'.repeat(78)}\n${name} ${version} (${license})\n${
      [ALSO[name], file && readFileSync(join(dir, file), 'utf8').trim()].filter(Boolean).map(t => `\n${t}\n`).join('')}`;
  }).join('')}`;

const check = process.argv.includes('--check');
let stale = 0;
mkdirSync(TO, { recursive: true });
for (const [name, text] of Object.entries(files)) {
  const file = path(name, TO), zipped = name.endsWith('.gz');
  const now  = existsSync(file) ? readFileSync(file) : null;
  if (now && (zipped ? gunzipSync(now) : now).equals(Buffer.from(text))) continue;
  stale++;
  if (!check) writeFileSync(file, zipped ? gzipSync(text, { level: 9 }) : text);
  console.log(`${check ? 'out of date' : 'wrote'}: web/${name}`);
}
if (check && stale) { console.error('Run: node js/scripts/build-web.mjs'); process.exitCode = 1; }
