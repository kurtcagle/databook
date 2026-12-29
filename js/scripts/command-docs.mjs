#!/usr/bin/env node
// Write the generated parts of docs/commands/ from contract/commands.yaml.
//
//   node js/scripts/command-docs.mjs            rewrite the pages
//   node js/scripts/command-docs.mjs --check    fail if a page is out of date
//
// In each page, what lies between a <!-- contract:NAME --> line and the next
// <!-- /contract --> line is generated. The rest is written by hand.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import yaml from 'js-yaml';

const ROOT = new URL('../../', import.meta.url);
const DOCS = new URL('docs/commands/', ROOT);

export const loadContract = () => yaml.load(readFileSync(new URL('contract/commands.yaml', ROOT), 'utf8'));

const cell = text => text.replace(/\|/g, '\\|');
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n');
const synopsis = (name, c) => ['databook', name, ...(c.arguments ?? []), '[options]'].join(' ');

const options = c => table(['Option', 'Description'], c.options.map(o => [
  `\`${cell(o.flags)}\``,
  cell(o.description) + (o.required && !/required/i.test(o.description) ? ' (required)' : ''),
]));

function exitCodes(c, contract) {
  if (!c.exit_codes) return 'The [usual exit codes](README.md#exit-codes).';
  const rows = Object.entries({ ...contract.exit_codes, ...c.exit_codes }).map(([code, meaning]) => [`\`${code}\``, cell(meaning)]);
  return table(['Code', 'Meaning'], rows);
}

const LANGUAGES = { js: 'Node.js', python: 'Python' };

function index(contract) {
  const byGroup = (commands, link) => Object.entries(contract.groups).flatMap(([group, title]) => {
    const rows = Object.entries(commands).filter(([, c]) => c.group === group).map(([name, c]) => [
      link ? `[\`${name}\`](${name}.md)` : `\`${cell(synopsis(name, c))}\``, cell(c.summary), c.clis.map(l => LANGUAGES[l]).join(', '),
    ]);
    return rows.length ? [`### ${title}`, table(['Command', 'What it does', 'CLIs'], rows)] : [];
  });
  const renamed = Object.entries(contract.renamed).map(([from, r]) =>
    `- \`${from}\` becomes \`${r.to}\`. The old name keeps working. ${r.why}`);
  return [
    '# Commands',
    'Generated from [`contract/commands.yaml`](../../contract/commands.yaml), which every DataBook CLI follows. The Node.js CLI has all the commands under "Today". The Python CLI has all but five of them, and those under "Planned" too.',
    '## Today', ...byGroup(contract.commands, true),
    '## Planned for version 2',
    'A draft. Names and options can still change.',
    ...byGroup(contract.planned, false),
    renamed.join('\n'),
    '## Exit codes',
    table(['Code', 'Meaning'], Object.entries(contract.exit_codes).map(([code, meaning]) => [`\`${code}\``, cell(meaning)])),
    'A few commands give a code another meaning. Their own pages say so.',
  ].join('\n\n') + '\n';
}

/** { file name: contents } for every page. A command without a page is an error. */
export function pages(contract = loadContract()) {
  const out = { 'README.md': index(contract) };
  for (const [name, c] of Object.entries(contract.commands)) {
    const url = new URL(`${name}.md`, DOCS);
    if (!existsSync(url)) throw new Error(`docs/commands/${name}.md is missing`);
    const generated = { synopsis: `\`\`\`\n${synopsis(name, c)}\n\`\`\``, options: options(c), 'exit-codes': exitCodes(c, contract) };
    let text = readFileSync(url, 'utf8');
    for (const [part, content] of Object.entries(generated)) {
      const open = `<!-- contract:${part} -->`, close = '<!-- /contract -->';
      const start = text.indexOf(open), end = text.indexOf(close, start);
      if (start < 0 || end < 0) throw new Error(`docs/commands/${name}.md has no ${open} … ${close}`);
      text = `${text.slice(0, start + open.length)}\n${content}\n${text.slice(end)}`;
    }
    out[`${name}.md`] = text;
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [name, text] of Object.entries(pages())) {
    const url = new URL(name, DOCS);
    if (existsSync(url) && readFileSync(url, 'utf8') === text) continue;
    stale++;
    if (!check) writeFileSync(url, text);
    console.log(`${check ? 'out of date' : 'wrote'}: docs/commands/${name}`);
  }
  if (check && stale) { console.error('Run: node js/scripts/command-docs.mjs'); process.exitCode = 1; }
}
