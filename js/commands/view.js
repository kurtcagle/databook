/**
 * commands/view.js — databook view: open a DataBook in the web browser.
 *
 * The page is one file made from web/page.html, with the document in it. It is
 * built from js/view/ by scripts/build-web.mjs, and the Python CLI uses it too.
 */

import { spawn } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { DataBook, documentIri } from '../lib/core/index.js';
import { writeOutput } from '../lib/encoding.js';
import { failure, loadDocument } from '../lib/documents.js';

/** In the published package the files are next to this folder; in the repository they are at the top. */
const FILES = ['../web/', '../../web/'].map(d => fileURLToPath(new URL(d, import.meta.url))).find(d => existsSync(join(d, 'page.html')));

/** What the page needs for blocks in these languages, which it gets only if it has one. */
const ENGINES = { sparql: 'query', mermaid: 'mermaid', dot: 'graphviz', graphviz: 'graphviz' };

export async function runView(file, opts) {
  const { text, book } = loadDocument(file);
  const page = renderPage(basename(file), text, book, { header: opts.header === true });
  if (opts.output) { writeOutput(opts.output, page); return; }

  const path = join(mkdtempSync(join(tmpdir(), 'databook-')), 'page.html');
  writeFileSync(path, page, { mode: 0o600 });
  if (!opts.open) { process.stdout.write(`${path}\n`); return; }
  if (!await openInBrowser(pathToFileURL(path).href)) throw failure(`no web browser could be opened. The page is at ${path}`, 1);
  if (!opts.quiet) process.stderr.write(`info: opened ${path}\n`);
}

/** The page as one HTML file that holds the whole DataBook, apart from its hidden blocks. */
export function renderPage(name, text, book, { header = false } = {}) {
  const shown  = book.segments.filter(s => s.directives?.mode !== 'hidden');
  const hidden = book.segments.length - shown.length;
  const needs  = new Set(shown.filter(s => s.lang && !(s.isSample && s.lang === 'sparql')).map(s => ENGINES[s.lang.toLowerCase()]).filter(Boolean));
  const data   = {
    name, header, hidden,
    text:    hidden ? new DataBook(book.frontmatterRaw, shown).render() : text,
    docIri:  documentIri(book, text),
    engines: Object.fromEntries([...needs].sort().map(n => [n, readFileSync(join(FILES, `${n}.js.gz`)).toString('base64')])),
  };
  // "<" is written as \u003c so that nothing in the document can end the script element.
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  return readFileSync(join(FILES, 'page.html'), 'utf8').replace('id="databook-data">{}<', () => `id="databook-data">${json}<`);
}

function openInBrowser(url) {
  const [command, ...args] = {
    darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'],
  }[process.platform] ?? ['xdg-open'];
  return new Promise(resolve => {
    const child = spawn(command, [...args, url], { stdio: 'ignore', detached: true });
    child.on('error', () => resolve(false));
    // An opener that stays open is the browser itself.
    const timer = setTimeout(() => resolve(true), 2000);
    child.on('exit', code => { clearTimeout(timer); resolve(code === 0); });
    child.unref();
  });
}
