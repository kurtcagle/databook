/**
 * lib/shacl.js — run a SHACL engine that is installed here, for `validate` and `profile`.
 */

import { unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { execFileSync } from 'child_process';
import { failure } from './failure.js';

/** Jena's `shacl` or else `pyshacl`, whichever is installed, or null. */
export function shaclEngine() {
  const candidates = [];
  if (process.env.JENA_HOME) candidates.push(`${process.env.JENA_HOME}/bin/shacl`);
  candidates.push('shacl');  // on PATH

  for (const cmd of candidates) {
    try {
      execFileSync(cmd, ['--version'], { stdio: 'ignore' });
      return cmd;
    } catch { /* not available */ }
  }

  // Try pyshacl
  try {
    execFileSync('pyshacl', ['--version'], { stdio: 'ignore' });
    return 'pyshacl';
  } catch { /* not available */ }

  return null;
}

/** The report of an engine that shaclEngine() found, in Turtle. */
export function runShacl(dataText, shapesText, engine) {
  const tmpData   = join(tmpdir(), `db-data-${process.pid}.ttl`);
  const tmpShapes = join(tmpdir(), `db-shapes-${process.pid}.ttl`);

  try {
    writeFileSync(tmpData,   dataText,   'utf8');
    writeFileSync(tmpShapes, shapesText, 'utf8');

    let result;
    if (engine === 'pyshacl') {
      result = execFileSync('pyshacl', ['-s', tmpShapes, '-f', 'turtle', tmpData], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    } else {
      result = execFileSync(engine, ['validate', '--shapes', tmpShapes, '--data', tmpData], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    }
    return result;
  } catch (e) {
    // execFileSync throws on non-zero exit; SHACL violations exit non-zero in
    // some engines, so a captured stdout is treated as the report. If there's
    // no stdout at all, this was a real execution failure (bad args, engine
    // crashed, etc.) — surface it as an error rather than masquerading as a
    // SHACL report.
    if (e.stdout) return e.stdout;
    throw failure(`SHACL engine (${engine}) failed: ${e.message}`, 3);
  } finally {
    try { unlinkSync(tmpData); } catch {}
    try { unlinkSync(tmpShapes); } catch {}
  }
}
