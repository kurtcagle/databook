// The page of `databook view` and web/databook.mjs in a real Chrome.
//
//   CHROME=/path/to/chrome node --test test/browser.test.mjs
//
// It is skipped without CHROME. With SCREENSHOTS set to a folder, it saves
// pictures of the page there.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from '../lib/core/index.js';
import { databook, scratch, FENCE } from './helpers.mjs';

const { CHROME, SCREENSHOTS } = process.env;
const DEMO = fileURLToPath(new URL('view-demo.databook.md', import.meta.url));
let chrome, dir, port;

/** Open an address in a new tab, and drive it over the DevTools protocol. */
async function open(url, { wait = 'document.readyState === "complete"' } = {}) {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));
  const waiting = new Map(), problems = [], requests = [];
  let last = 0;
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) { const [resolve, reject] = waiting.get(id); error ? reject(new Error(error.message)) : resolve(result); }
    if (method === 'Runtime.exceptionThrown') problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Log.entryAdded') problems.push(params.entry.text);
    if (method === 'Network.requestWillBeSent') requests.push(params.request.url);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++last, [resolve, reject]);
    socket.send(JSON.stringify({ id: last, method, params }));
  });
  const run = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async expression => {
    for (let i = 0; i < 150; i++) { if (await run(expression)) return; await sleep(100); }
    throw new Error(`never true: ${expression}\n${problems.join('\n')}`);
  };
  const picture = async (name, { width = 1280, height = 900, dark = false } = {}) => {
    if (!SCREENSHOTS) return;
    mkdirSync(SCREENSHOTS, { recursive: true });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    await sleep(200);
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(join(SCREENSHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const media = type => send('Emulation.setEmulatedMedia', { media: type });
  for (const domain of ['Runtime', 'Log', 'Network', 'Page']) await send(`${domain}.enable`);
  await send('Page.navigate', { url });
  await until(`location.href !== 'about:blank' && ${wait}`);
  return { run, until, picture, media, problems, requests };
}

before(async () => {
  if (!CHROME) return;
  dir = mkdtempSync(join(tmpdir(), 'databook-chrome-'));
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--disable-background-networking', 'about:blank'], { stdio: 'ignore' });
  const file = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 600 && !(existsSync(file) && readFileSync(file, 'utf8').includes('\n')); i++) await sleep(100);
  port = readFileSync(file, 'utf8').split('\n')[0];
});
after(async () => {
  if (!chrome) return;
  chrome.kill();
  await new Promise(resolve => chrome.once('exit', resolve));
  // Its helper processes may still be writing there, and it is a temporary folder.
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left for the system */ }
});

const block = id => `document.getElementById(${JSON.stringify(id)})`;
const press = (id, name) => `[...${block(id)}.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(name)}).click()`;

test('#19 a tall table is all there, on screen and in print', { skip: !CHROME, timeout: 60_000 }, async () => {
  const s = scratch();
  const rows = Array.from({ length: 40 }, (_, i) => `| Row ${i + 1} | ${i + 1} |`).join('\n');
  const list = Array.from({ length: 40 }, (_, i) => i + 1).join(', ');
  const file = s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n| Row | Value |\n|---|---:|\n${rows}\n\n<!-- databook:id: numbers -->\n${FENCE}json\n[${list}]\n${FENCE}\n`);
  assert.equal((await databook(['view', file, '-o', s.path('x.html')])).code, 0);
  const page = await open(pathToFileURL(s.path('x.html')).href, { wait: 'document.documentElement?.dataset.ready === "true"' });
  const cut = selector => page.run(`(e => e.scrollHeight > e.clientHeight + 1)(document.querySelector('${selector}'))`);
  assert.equal(await cut('.prose table'), false);
  await page.media('print');
  assert.equal(await cut('.prose table'), false);
  assert.equal(await cut('.body > .tree'), false, 'a tree is whole in print too');
});

test('the page of databook view', { skip: !CHROME, timeout: 120_000 }, async () => {
  const file = join(dir, 'demo.html');
  assert.equal((await databook(['view', DEMO, '-o', file, '-q'])).code, 0);
  const page = await open(pathToFileURL(file).href, { wait: 'document.documentElement?.dataset.ready === "true"' });
  await page.picture('1-top');

  assert.equal(await page.run('document.title'), 'Every kind of block');
  assert.equal(await page.run(`document.getElementById('header-panel').hidden`), true, 'the header is hidden at first');
  await page.run(`document.getElementById('header-button').click()`);
  assert.equal(await page.run(`document.getElementById('header-panel').checkVisibility()`), true);
  await page.picture('2-header');
  await page.run(`document.getElementById('header-button').click()`);

  // Queries run on the document's own data.
  await page.run(press('names', 'Run'));
  await page.until(`${block('names')}.querySelector('.output table')`);
  assert.match(await page.run(`${block('names')}.querySelector('.output').textContent`), /ex:annAnn @en/);
  await page.run(press('graph', 'Run'));
  await page.until(`${block('graph')}.querySelector('.output pre')`);
  assert.match(await page.run(`${block('graph')}.querySelector('.output').textContent`), /ex:knownBy ex:ann/);
  await page.run(press('away', 'Run'));
  await page.until(`${block('away')}.querySelector('.output .problem')`);
  assert.match(await page.run(`${block('away')}.querySelector('.output').textContent`), /E_QUERY_SERVICE/);
  assert.equal(await page.run(`[...document.querySelectorAll('button')].filter(b => b.textContent === 'Run').length`), 3, 'no Run on a sample or an update');

  // Tables, shapes and drawings.
  await page.run(press('people', 'Table'));
  await page.until(`${block('people')}.querySelector('table')`);
  await page.run(press('shapes', 'Shapes'));
  await page.until(`${block('shapes')}.querySelector('.shape')`);
  assert.match(await page.run(`${block('shapes')}.textContent`), /A person has a name/);
  await page.until(`document.querySelectorAll('img.drawing').length === 3 && [...document.querySelectorAll('img.drawing')].every(i => i.complete)`);
  assert.ok(await page.run(`[...document.querySelectorAll('img.drawing')].every(i => i.naturalWidth > 0)`), 'every drawing can be drawn');
  await page.run(`const i = ${block('ask')}.querySelector('input'); i.value = 'Ann'; i.dispatchEvent(new Event('input'))`);
  assert.match(await page.run(`${block('ask')}.querySelector('pre').textContent`), /Say hello to Ann in \{\{language\}\}/);
  assert.equal(await page.run(`${block('broken')}.querySelectorAll('.problem').length`), 1, 'what cannot be read says so');
  assert.equal(await page.run(`document.body.textContent.includes('not for the page')`), false);

  for (const [name, id] of [['3-table', 'people'], ['4-shapes', 'shapes'], ['5-query', 'names'], ['6-drawings', 'drawings'], ['7-data', 'data'], ['8-prompt', 'ask'], ['9-end', 'broken']]) {
    await page.run(`${block(id)}.scrollIntoView()`);
    await page.picture(name);
  }
  await page.run('scrollTo(0, 0)');
  await page.picture('a-dark', { dark: true });
  await page.run(`${block('names')}.scrollIntoView()`);
  await page.picture('b-dark-query', { dark: true });
  await page.picture('c-narrow', { width: 390, height: 844 });
  assert.ok(await page.run('document.documentElement.scrollWidth <= innerWidth'), 'nothing is wider than a small screen');
  // Every button and block can be seen whole: nothing is squeezed to nothing, cut off at the side or covered.
  const unseen = await page.run(`[...document.querySelectorAll('.block, .block button, .body > *, nav a, h1, h2')].filter(e => e.checkVisibility()).filter(e => {
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(), over = document.elementFromPoint(r.x + r.width / 2, Math.min(Math.max(r.y + Math.min(r.height / 2, 12), 0), innerHeight - 1));
    return r.width < 10 || r.height < 10 || r.right > innerWidth + 1 || !(e.contains(over) || over?.contains(e));
  }).map(e => e.outerHTML.slice(0, 120))`);
  assert.deepEqual(unseen, []);

  assert.deepEqual(page.requests.filter(url => !/^(file|data|blob):|^about:/.test(url)), [], 'nothing is loaded');
  // The sample page and picture have scripts in them, which must be stopped.
  assert.deepEqual(page.problems.filter(p => !/^Blocked script execution in 'about:srcdoc'/.test(p)), []);
});

test('the library in a web page', { skip: !CHROME, timeout: 60_000 }, async t => {
  const files = { '/': ['text/html', '<!DOCTYPE html><title>app</title>'], '/databook.mjs': ['text/javascript', readFileSync(new URL('../../web/databook.mjs', import.meta.url))] };
  const server = createServer((request, response) => {
    const [type, body] = files[request.url] ?? ['text/plain', ''];
    response.writeHead(files[request.url] ? 200 : 404, { 'Content-Type': type }).end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const text = readFileSync(DEMO, 'utf8');
  const page = await open(`http://127.0.0.1:${server.address().port}/`);
  const [ids, same, graph] = await page.run(`(async () => {
    const { parse, toRdf, toNTriples, fromRdf } = await import('/databook.mjs');
    const book = parse(${JSON.stringify(text).replaceAll('<', '\\u003c')}), { quads } = toRdf(book);
    return [book.blocks.map(b => b.id), fromRdf(quads).render() === book.render(), toNTriples(quads).length];
  })()`);
  assert.deepEqual(ids, parse(text).blocks.map(b => b.id));
  assert.ok(same && graph > 1000);
});

test('the example web app', { skip: !CHROME, timeout: 60_000 }, async t => {
  const repo = new URL('../../', import.meta.url), types = { html: 'text/html', mjs: 'text/javascript' };
  const server = createServer((request, response) => {
    const file = new URL(`.${request.url}`, repo);
    const found = existsSync(file) && file.href.startsWith(repo.href);
    response.writeHead(found ? 200 : 404, { 'Content-Type': types[request.url.split('.').pop()] ?? 'text/plain' }).end(found ? readFileSync(file) : '');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const page = await open(`http://127.0.0.1:${server.address().port}/examples/web/index.html`, { wait: 'document.getElementById("rdf")?.textContent' });
  assert.equal(await page.run('document.getElementById("title").textContent'), 'Hello');
  assert.equal(await page.run('document.getElementById("blocks").textContent'), 'peopleturtlehttps://example.org/databooks/hello#people');
  assert.match(await page.run('document.getElementById("rdf").textContent'), /dbk:sequence \(/);
  await page.picture('d-web-example');
  await page.run('(() => { const t = document.getElementById("text"); t.value += "\\n```"; t.dispatchEvent(new Event("input")); })()');
  assert.match(await page.run('document.getElementById("problem").textContent'), /^unterminated-fence: /);
  assert.deepEqual(page.problems.filter(p => !/favicon|404/.test(p)), []);
});
