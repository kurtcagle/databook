/**
 * lib/shacl.js — run a SHACL engine that is installed here, for `validate` and `profile`.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { failure } from './failure.js';
import { expectOutput, runProgram } from './programs.js';

/** Where Jena's `shacl` can be: in JENA_HOME, whose Windows scripts are in a folder of their own, and on the PATH. */
export function jenaCommands(platform = process.platform, home = process.env.JENA_HOME) {
  const own = platform === 'win32' ? [`${home}/bat/shacl.bat`] : [`${home}/bin/shacl`];
  return [...(home ? own : []), 'shacl'];
}

/** Jena's `shacl` or else `pyshacl`, whichever is installed, or null. */
export function shaclEngine() {
  return [...jenaCommands(), 'pyshacl'].find(cmd => runProgram(cmd, ['--version'], { stdio: 'ignore' }).status === 0) ?? null;
}

/** The report of an engine that shaclEngine() found, in Turtle. */
export function runShacl(dataText, shapesText, engine) {
  const dir = mkdtempSync(join(tmpdir(), 'databook-shacl-'));
  const data = join(dir, 'data.ttl'), shapes = join(dir, 'shapes.ttl');
  try {
    writeFileSync(data,   dataText,   'utf8');
    writeFileSync(shapes, shapesText, 'utf8');
    const done = runProgram(engine, engine === 'pyshacl'
      ? ['-s', shapes, '-f', 'turtle', data]
      : ['validate', '--shapes', shapes, '--data', data]);
    // Some engines end with an error code when they find a violation, so a report
    // counts whatever the code is, and text that is no report never does.
    if (!done.stdout) throw failure(`SHACL engine (${engine}) failed: ${done.error?.message ?? done.stderr?.trim().slice(0, 500)}`, 3);
    try { return expectOutput('a SHACL report', done.stdout, engine, done.stderr); }
    catch { throw failure(`the SHACL engine (${engine}) did not write a report: ${done.stdout.trim().slice(0, 300)}`, 3); }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
