/**
 * The page that `databook view` opens.
 *
 * It reads the document from the element #databook-data and shows it. It loads
 * nothing: the policy in page.html allows no request at all, and no script but
 * this one and the engines that come with the document (#databook-data has them
 * too, gzipped, when the document has a query or a drawing).
 */
import { Block, parse } from '../lib/core/index.js';
import { queryType } from '../lib/sparql-text.js';
import { csv, parseYaml, results, shapes, tree, triples } from './displays.js';
import { h, note } from './dom.js';
import { source } from './highlight.js';
import { markdown } from './markdown.js';

const { name = 'DataBook', text = '', docIri = '', header = false, hidden = 0, engines = {} } =
  JSON.parse(document.getElementById('databook-data').textContent);

// ─── Engines ─────────────────────────────────────────────────────────────────

const loaded = {};
/** Unpack one of the scripts that came with the document. */
const engine = name => loaded[name] ??= (async () => {
  if (!engines[name]) throw new Error(`this page was made without what a ${name} block needs`);
  const packed = Uint8Array.from(atob(engines[name]), c => c.charCodeAt(0));
  const script = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    document.head.append(h('script', { src: url, onload: resolve, onerror: () => reject(new Error(`the ${name} engine could not start`)) }));
  });
  return globalThis[`databook_${name}`];
})();

// ─── Blocks ──────────────────────────────────────────────────────────────────

const picture = (svg, alt) => h('img', { class: 'drawing', alt, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
const drawn   = name => async block => picture(await (await engine(name)).draw(block.source), `${name} drawing${block.id ? `: ${block.id}` : ''}`);
const inFrame = block => h('iframe', { sandbox: '', srcdoc: block.source, title: block.id ?? 'HTML', referrerpolicy: 'no-referrer' });
const asTree  = read => block => tree(read(block.source));
const asRdf   = format => ['Table', block => triples(block.source, format)];

/** For each language: the name of its display, how to make it, and whether it opens first. */
const DISPLAYS = {
  turtle: asRdf('text/turtle'), turtle12: asRdf('text/turtle'), ttl: asRdf('text/turtle'), trig: asRdf('application/trig'),
  'n-triples': asRdf('application/n-triples'), 'n-quads': asRdf('application/n-quads'),
  shacl: ['Shapes', block => shapes(block.source)],
  json: ['Tree', asTree(JSON.parse), true], 'json-ld': ['Tree', asTree(JSON.parse), true], jsonld: ['Tree', asTree(JSON.parse), true],
  yaml: ['Tree', asTree(parseYaml), true], yml: ['Tree', asTree(parseYaml), true],
  'sparql-results': ['Table', block => results(block.source), true],
  csv: ['Table', block => csv(block.source), true], tsv: ['Table', block => csv(block.source, '\t'), true],
  mermaid: ['Drawing', drawn('mermaid'), true], dot: ['Drawing', drawn('graphviz'), true], graphviz: ['Drawing', drawn('graphviz'), true],
  html: ['Page', inFrame, true], svg: ['Drawing', block => picture(block.source, block.id ?? 'SVG'), true],
};

const problem = e => h('p', { class: 'problem', role: 'alert' }, e.message);
const attempt = async make => { try { return await make(); } catch (e) { return problem(e); } };

function copyButton(what) {
  return h('button', { type: 'button', onclick: async ({ target }) => {
    try { await navigator.clipboard.writeText(what()); target.textContent = 'Copied'; }
    catch { target.textContent = 'Could not copy'; }
    setTimeout(() => { target.textContent = 'Copy'; }, 1500);
  } }, 'Copy');
}

function runButton(block, output) {
  return h('button', { type: 'button', class: 'run', onclick: async ({ target }) => {
    target.disabled = true;
    output.replaceChildren(note('Running.'));
    output.replaceChildren(await attempt(async () => {
      const answer = await (await engine('query')).run(block.source, text, docIri);
      return answer.isTable ? results(answer.text, answer.prefixes)
        : answer.text.trim() ? source(answer.text.trim(), 'turtle') : note('No triples.');
    }));
    target.disabled = false;
  } }, 'Run');
}

/** The text of a prompt with a field for each {{variable}}. */
function prompt(block) {
  const names = [...new Set(Array.from(block.source.matchAll(/\{\{([^{}\s]+)\}\}/g), m => m[1]))];
  const values = {};
  const filled = () => block.source.replace(/\{\{([^{}\s]+)\}\}/g, (all, name) => values[name] || all);
  const shown  = h('pre', { class: 'wrap', tabindex: '0' }, block.source);
  const fields = names.map(name => h('label', {}, name,
    h('input', { type: 'text', oninput: e => { values[name] = e.target.value; shown.textContent = filled(); } })));
  return { copy: filled, body: [fields.length > 0 && h('div', { class: 'fields' }, fields), shown] };
}

function renderBlock(block, iri) {
  const lang   = block.lang.toLowerCase();
  const output = h('div', { class: 'output', 'aria-live': 'polite' });
  const canRun = lang === 'sparql' && !block.isSample && !['UPDATE', 'UNKNOWN'].includes(queryType(block.source));
  const about  = [
    ...Object.entries(block.directives).map(([k, v]) => (k === 'mode' ? v : `${k}=${v}`)),
    ...Object.entries(block.meta).filter(([k]) => k !== 'content').map(([k, v]) => `${k}: ${v}`),
  ];
  const [label, make, first] = DISPLAYS[lang] ?? [];
  const form = lang === 'prompt' ? prompt(block) : null;
  const body = h('div', { class: 'body' }, ...(form ? form.body : [source(block.source, lang)]));
  const tabs = [];
  if (make) {
    const views = {};
    const show  = async name => {
      for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.textContent === name));
      views[name] ??= name === 'Source' ? source(block.source, lang) : attempt(() => make(block));
      body.replaceChildren(await views[name]);
    };
    for (const name of first ? [label, 'Source'] : ['Source', label]) {
      tabs.push(h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => show(name) }, name));
    }
    pending.push(show(tabs[0].textContent));
  }

  const section = h('section', { class: 'block', 'aria-label': block.id ?? lang },
    h('div', { class: 'bar' },
      h('span', { class: 'lang' }, lang || 'text'),
      block.id && h('a', { class: 'id', href: `#${block.id}`, title: iri }, block.id),
      h('span', { class: 'actions' }, tabs, canRun && runButton(block, output), copyButton(form?.copy ?? (() => block.source)))),
    about.length > 0 && h('p', { class: 'about' }, about.join('  ·  ')),
    canRun && block.directives.endpoint && note(`This query is for ${block.directives.endpoint}. Here it runs on this document’s own data, and nothing is sent.`),
    /^encrypted\b/.test(lang) && note('This block is encrypted. Its content is shown as it is in the file.'),
    body, canRun && output);
  const outer = block.directives.mode === 'reference'
    ? h('details', { class: 'reference' }, h('summary', {}, `Reference: ${block.id ?? lang}`), section) : section;
  if (block.id) outer.id = block.id;
  return outer;
}

// ─── The document ────────────────────────────────────────────────────────────

const pending = [];
const main    = document.querySelector('main');
const button  = document.getElementById('header-button');
const panel   = document.getElementById('header-panel');

function showHeader(open) {
  panel.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? 'Hide header' : 'Show header';
}

function render() {
  const book  = parse(text);
  const front = book.frontmatter;
  const title = String(front.title ?? name);
  document.title = title;
  document.getElementById('file-name').textContent = name;

  if (book.frontmatterRaw?.trim()) {
    panel.append(h('h2', {}, 'Header'), tree(front), h('details', {}, h('summary', {}, 'Source'), source(book.frontmatterRaw, 'yaml')));
    button.hidden = false;
    button.addEventListener('click', () => showHeader(panel.hidden));
    showHeader(header);
  }

  const taken = new Set(book.blocks.map(b => b.id).filter(Boolean));
  const slug  = heading => {
    const base = heading.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
    let id = base;
    for (let n = 2; taken.has(id) || document.getElementById(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
  const contents = [];
  for (const segment of book.segments) {
    if (segment instanceof Block) {
      main.append(renderBlock(segment, segment.id ? `${docIri}#${segment.id}` : ''));
      if (segment.id) contents.push([segment.id, segment.id, 'block-link']);
      continue;
    }
    const prose = h('div', { class: 'prose' });
    // The only place where text becomes markup. markdown.js escapes any tags in it.
    prose.innerHTML = markdown(segment.text, slug);
    main.append(prose);
    for (const e of prose.querySelectorAll('h1, h2, h3')) contents.push([e.id, e.textContent, `level-${e.tagName[1]}`]);
  }
  if (!main.querySelector('h1')) main.prepend(h('h1', {}, title));
  if (hidden) main.append(note(hidden === 1 ? '1 hidden block is not in this page, so a query here does not see it.'
    : `${hidden} hidden blocks are not in this page, so a query here does not see them.`));
  if (contents.length > 3) {
    document.querySelector('nav').append(h('ol', {}, contents.map(([id, words, kind]) => h('li', { class: kind }, h('a', { href: `#${id}` }, words)))));
    document.body.classList.add('has-contents');
  }
}

try {
  render();
  await Promise.all(pending);
  // The parts were not there when the browser looked for the address's #fragment.
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
} catch (e) {
  main.append(problem(e), source(text, 'markdown'));
}
document.documentElement.dataset.ready = 'true';
