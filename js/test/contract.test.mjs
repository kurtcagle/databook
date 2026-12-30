// The Node.js CLI has every command in contract/commands.yaml that lists it,
// with those arguments, options and defaults, and no others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { program } from 'commander';
import { loadContract, pages } from '../scripts/command-docs.mjs';
import { readFileSync } from 'node:fs';

const contract = loadContract();
const listeners = process.listeners('uncaughtException');
program.parseAsync = async () => program;
await import('../bin/databook.js');
for (const l of process.listeners('uncaughtException')) if (!listeners.includes(l)) process.off('uncaughtException', l);

const declared = new Map(program.commands.map(c => [c.name(), {
  arguments: c.registeredArguments.map(a => {
    const name = a.name() + (a.variadic ? '...' : '');
    return a.required ? `<${name}>` : `[${name}]`;
  }),
  options: c.options.map(o => ({
    flags: o.flags,
    ...(o.defaultValue !== undefined && !Array.isArray(o.defaultValue) && !o.negate && { default: o.defaultValue }),
    ...(o.parseArg && { repeatable: true }),
    ...(o.mandatory && { required: true }),
  })),
}]));

test('the CLI has the commands in the contract', () => {
  const expected = Object.entries(contract.commands).filter(([, c]) => c.clis.includes('js')).map(([name]) => name);
  assert.deepEqual([...declared.keys()].sort(), expected.sort());
});

for (const [name, c] of Object.entries(contract.commands)) {
  test(`databook ${name} matches the contract`, () => {
    assert.deepEqual(declared.get(name), {
      arguments: c.arguments ?? [],
      options: c.options.map(({ description, ...rest }) => rest),
    });
  });
}

test('every entry has a known group and language, and old names still work', () => {
  for (const [name, c] of Object.entries(contract.commands)) {
    assert.ok(contract.groups[c.group], `${name}: ${c.group}`);
    assert.ok(c.summary && c.clis.every(l => ['js', 'python'].includes(l)), name);
  }
  for (const [old, { to }] of Object.entries(contract.renamed)) {
    assert.ok(program.commands.find(c => c.name() === to).aliases().includes(old), old);
  }
});

test('the command pages are up to date', () => {
  for (const [name, text] of Object.entries(pages(contract))) {
    assert.equal(readFileSync(new URL(`../../docs/commands/${name}`, import.meta.url), 'utf8'), text, `${name}: run node js/scripts/command-docs.mjs`);
  }
});
