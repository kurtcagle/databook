/**
 * lib/programs.js — start a program that is installed here, such as Jena's `shacl`.
 *
 * On Windows, Jena's commands are .bat files. Node can't start one of those itself, and
 * finds no program on the PATH but an .exe, so both are done here.
 */

import { spawnSync } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import { readLeniently } from './rdf12.js';

/**
 * How to start `command` with these arguments.
 *
 * @param {string} command   A name on the PATH, or a path, which on Windows can leave out the extension
 * @param {string[]} args
 * @param {{ platform?: string, env?: Record<string, string|undefined>, exists?: (path: string) => boolean }} [on]
 *          The system it is for: this one, unless a test says another
 * @returns {{ file: string, args: string[], options: { env?: object, windowsVerbatimArguments?: true } }}
 */
export function startOf(command, args, { platform = process.platform, env = process.env, exists = existsSync } = {}) {
  if (platform !== 'win32') return { file: command, args, options: {} };
  const win = path.win32;
  const found = onWindows(command, env, exists);
  if (!/\.(?:bat|cmd)$/i.test(found)) return { file: found, args, options: {} };

  // cmd.exe takes the quotes off the whole line and leaves those around each part.
  const quoted = [found, ...args].map(part => {
    if (part.includes('"')) throw new Error(`E_INVALID_CMD: a quotation mark in an argument for ${command}: ${part}`);
    return `"${part}"`;
  });
  // Jena's .bat files need JENA_HOME. The ones for other systems work it out themselves.
  const home = win.dirname(win.dirname(found));
  const jena = !env.JENA_HOME && !env.JENAROOT && win.basename(win.dirname(found)).toLowerCase() === 'bat'
    && exists(win.join(home, 'lib')) ? home : null;
  return {
    file: 'cmd.exe',
    args: ['/d', '/s', '/c', `"${quoted.join(' ')}"`],
    options: { windowsVerbatimArguments: true, ...(jena && { env: { ...env, JENA_HOME: jena } }) },
  };
}

function onWindows(command, env, exists) {
  if (/\.(?:bat|cmd|exe|com)$/i.test(command) && /[\\/]/.test(command)) return command;
  const names = /\.(?:bat|cmd|exe|com)$/i.test(command) ? [command] : ['.bat', '.cmd', '.exe'].map(ext => command + ext);
  const folders = /[\\/]/.test(command) ? [null] : (env.PATH ?? env.Path ?? '').split(';').filter(Boolean);
  for (const folder of folders) {
    for (const name of names) {
      const at = folder === null ? name : path.win32.join(folder.replace(/^"|"$/g, ''), name);
      if (exists(at)) return at;
    }
  }
  return command;
}

/** Run a program to its end. As spawnSync(), with its output as text. */
export function runProgram(command, args, { env = process.env, ...options } = {}) {
  const start = startOf(command, args, { env });
  return spawnSync(start.file, start.args, { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env, ...options, ...start.options });
}

const KINDS = {
  'SPARQL results in JSON': text => { const r = JSON.parse(text); return r.head !== undefined || typeof r.boolean === 'boolean'; },
  'RDF in Turtle': text => text.trim() !== '' && KINDS.Turtle(text),
  Turtle: text => { readLeniently(text); return true; },
  'a SHACL report': text => /Validation ?Report/.test(text),
  'RDF/XML': text => /<(?:\w+:)?RDF[\s>]/.test(text),
};

/**
 * What a program printed, if it is what was asked for. Some end without an error code
 * when they fail, as Jena's .bat files do without JENA_HOME, so the text is looked at.
 *
 * @param {keyof typeof KINDS} kind
 */
export function expectOutput(kind, text, command, errors = '') {
  let fits = false;
  try { fits = KINDS[kind](text); } catch { /* not that */ }
  if (fits) return text;
  const said = [text, errors].map(t => t.trim()).filter(Boolean).join('\n');
  throw new Error(`E_PROC_NO_RESULT: ${command} ended without an error code, but did not write ${kind}`
    + (said ? `. It said:\n${said.slice(0, 500)}` : ' or anything else'));
}
