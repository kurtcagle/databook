/**
 * commands/validate.js
 * DataBook CLI — validate command
 *
 * Run SHACL validation against RDF blocks in a DataBook.
 * Output defaults to a wrapped DataBook containing the validation report.
 * Use --no-wrap for a raw SHACL report (Turtle/JSON-LD).
 *
 * Engine resolution:
 *   1. --endpoint  → remote SHACL endpoint
 *   2. JENA_HOME / jena on PATH → local Jena shacl CLI
 *   3. pyshacl subprocess → Python fallback
 */

import { readFileSync, writeFileSync, unlinkSync }              from 'fs';
import { resolve, basename, join }                              from 'path';
import { tmpdir }                                                from 'os';
import { execFileSync }                                          from 'child_process';
import crypto                                                    from 'crypto';
import { writeOutput, atomicWriteEncoded, resolveEncoding }      from '../lib/encoding.js';
import { loadDataBookFile, blockPayload, PUSHABLE_LABELS }       from '../lib/parser.js';
import { renderBlock, fileIri } from '../lib/writer.js';
import { resolveAuth }                                           from '../lib/auth.js';
import { resolveServer, LOCALHOST_FUSEKI, datasetToEndpoints }   from '../lib/serverConfig.js';
import { sparqlQuery, checkResponse }                             from '../lib/gsp.js';
import { frontmatterToTurtle, getBundledShapesText, getDatabookNamespace } from '../lib/reify.js';
import { resolveProfiles, findUnregisteredPrefixes }              from '../lib/profiles.js';

export async function runValidate(source, opts) {
  const {
    blockId,
    shapes:   shapesRef,
    header  = false,      // validate the frontmatter header projection, not a data block
    profiles: useProfiles = true,  // --no-profiles disables profiles[] resolution in --header mode
    offlineProfiles = false,       // --offline-profiles: skip network fetch, bundled registry only
    server:   serverName,
    endpoint: endpointOpt,
    wrap    = true,
    format: formatOpt = 'turtle',
    failOnViolation = false,
    output: outPath,
    auth:   authOpt,
    dryRun  = false,
    verbose = false,
    quiet   = false,
    encoding: encOpt,
  } = opts;

  let enc;
  try { enc = resolveEncoding(encOpt); } catch (e) { die(e.message); }

  if (!source) die('a source DataBook file is required', 2);
  if (!header && !shapesRef) die('--shapes <ref> is required (or use --header to validate the frontmatter projection)', 2);
  if (header && shapesRef) die('--header validates against the bundled header shapes plus any declared profiles; --shapes is not used with it', 2);
  if (header && blockId) die('--header validates the frontmatter, not a data block; --block-id is not used with it', 2);

  // ── Load source DataBook ──────────────────────────────────────────────────
  let db;
  try { db = loadDataBookFile(source); } catch (e) { die(e.message, 2); }
  const fm = db.frontmatter;

  let dataText, shapesText, effectiveShapesRef, profileWarnings = [];

  if (header) {
    // ── --header mode: validate the frontmatter projection ──────────────────
    // (DataBook Specification Primer S4/S13; S16 items 3 and 14.)
    dataText = frontmatterToTurtle(fm, source);
    const shapesParts = [getBundledShapesText()];

    const declaredProfiles = Array.isArray(fm.profiles) ? fm.profiles : [];
    let resolvedProfiles = [];
    if (declaredProfiles.length > 0 && useProfiles) {
      resolvedProfiles = await resolveProfiles(declaredProfiles, { offline: offlineProfiles });
      for (const p of resolvedProfiles) {
        if (p.ok) {
          if (p.shapesText) shapesParts.push(p.shapesText);
          if (verbose) log(`[validate] profile ${p.iri} resolved (${p.source}): "${p.title}"${p.shapesText ? ', additional shapes included' : ', no additional shapes'}`);
        } else {
          // Per S15.2: an unrecognised profile is a warning, not an error --
          // conformance to any profile implies conformance to core, so
          // validating against core alone is always a valid fallback.
          process.stderr.write(`warn: profile <${p.iri}> could not be resolved (${p.reason}) -- continuing as core\n`);
        }
      }
      profileWarnings = findUnregisteredPrefixes(db.blocks, resolvedProfiles);
      for (const w of profileWarnings) process.stderr.write(`warn: ${w}\n`);
    } else if (declaredProfiles.length > 0 && !useProfiles) {
      if (verbose) log(`[validate] --no-profiles: skipping ${declaredProfiles.length} declared profile(s), validating against core only`);
    }

    shapesText = shapesParts.join('\n\n');
    effectiveShapesRef = getDatabookNamespace();

    if (verbose) {
      log(`[validate] Header projection: ${dataText.split('\n').length} lines`);
      log(`[validate] Shapes: core${resolvedProfiles.filter(p => p.ok).length ? ' + ' + resolvedProfiles.filter(p => p.ok).length + ' profile(s)' : ''}`);
    }

    if (dryRun) {
      log(`[validate] Would validate the frontmatter of ${source} against ${effectiveShapesRef}`);
      log(`[validate] Data: ${dataText.split('\n').length} lines`);
      log(`[validate] Shapes: ${shapesText.split('\n').length} lines`);
      process.exit(0);
    }
  } else {
    // ── Original mode: validate a domain data block against --shapes ────────
    let dataBlocks;
    if (blockId) {
      const block = db.blocks.find(b => b.id === blockId);
      if (!block) die(`no block with id '${blockId}'`, 2);
      dataBlocks = [block];
    } else {
      dataBlocks = db.blocks.filter(b => PUSHABLE_LABELS.has(b.label) && b.label !== 'sparql-update');
    }

    if (dataBlocks.length === 0) die('no RDF data blocks found in source DataBook', 2);

    if (shapesRef.includes('#')) {
      // Fragment reference: file#block-id
      const idx       = shapesRef.lastIndexOf('#');
      const shapesFile = shapesRef.slice(0, idx);
      const shapesId  = shapesRef.slice(idx + 1);
      let shapesDb;
      try { shapesDb = loadDataBookFile(shapesFile); } catch (e) { die(`shapes file: ${e.message}`, 2); }
      const block = shapesDb.blocks.find(b => b.id === shapesId);
      if (!block) die(`no block with id '${shapesId}' in ${shapesFile}`, 2);
      shapesText = blockPayload(block);
    } else {
      // Plain Turtle file
      try { shapesText = readFileSync(shapesRef, 'utf8'); } catch (e) { die(`shapes file not found: ${shapesRef}`, 2); }
    }

    effectiveShapesRef = shapesRef;

    if (verbose) {
      log(`[validate] Data blocks: ${dataBlocks.map(b => b.id ?? b.label).join(', ')}`);
      log(`[validate] Shapes: ${shapesRef}`);
    }

    dataText = dataBlocks.map(b => blockPayload(b)).join('\n');

    if (dryRun) {
      log(`[validate] Would validate ${dataBlocks.length} block(s) against ${shapesRef}`);
      log(`[validate] Data: ${dataText.split('\n').length} lines`);
      log(`[validate] Shapes: ${shapesText.split('\n').length} lines`);
      process.exit(0);
    }
  }

  // ── Execute validation ────────────────────────────────────────────────────
  const reportText = await executeValidation(dataText, shapesText, endpointOpt, formatOpt, authOpt, verbose);

  // ── Check for violations ──────────────────────────────────────────────────
  const hasViolation = reportText.includes('sh:Violation') || reportText.includes('sh:violation');

  if (!quiet) {
    const status = hasViolation ? 'VIOLATION' : 'CONFORMS';
    process.stderr.write(`validate: ${status} — ${source}\n`);
  }

  // ── Emit output ───────────────────────────────────────────────────────────
  if (wrap) {
    const wrapped = buildWrappedDataBook({
      source, fm, shapesRef: effectiveShapesRef, reportText, formatOpt, hasViolation,
    });
    if (outPath && outPath !== '-') {
      atomicWriteEncoded(outPath, wrapped, enc);
      if (verbose) log(`[validate] Written to ${outPath}`);
    } else {
      writeOutput(null, wrapped, enc);
    }
  } else {
    if (outPath && outPath !== '-') {
      writeOutput(outPath, reportText, enc);
    } else {
      writeOutput(null, reportText, enc);
    }
  }

  if (failOnViolation && hasViolation) process.exit(1);
}

// ─── Validation engine ────────────────────────────────────────────────────────

async function executeValidation(dataText, shapesText, endpointOpt, formatOpt, authOpt, verbose) {
  // Try local Jena shacl CLI (or pyshacl) first
  const jenaShacl = resolveJenaShaclCli();

  if (jenaShacl) {
    return executeLocalValidation(dataText, shapesText, jenaShacl, verbose);
  }

  if (endpointOpt) {
    return executeRemoteValidation(dataText, shapesText, endpointOpt, formatOpt, authOpt, verbose);
  }

  // No local engine and no remote endpoint: fail clearly instead of silently
  // calling executeLocalValidation with a null engine.
  die(
    'no SHACL engine available: install Jena (set JENA_HOME or put `shacl` on PATH) ' +
    'or pyshacl, or pass --endpoint <url> for remote validation.',
    3,
  );
}

function resolveJenaShaclCli() {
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

function executeLocalValidation(dataText, shapesText, engine, verbose) {
  const tmpData   = join(tmpdir(), `db-data-${process.pid}.ttl`);
  const tmpShapes = join(tmpdir(), `db-shapes-${process.pid}.ttl`);

  try {
    writeFileSync(tmpData,   dataText,   'utf8');
    writeFileSync(tmpShapes, shapesText, 'utf8');

    let result;
    if (engine === 'pyshacl') {
      result = execFileSync('pyshacl', ['-s', tmpShapes, '-o', '-', tmpData], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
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
    die(`SHACL engine (${engine}) failed: ${e.message}`, 3);
  } finally {
    try { unlinkSync(tmpData); } catch {}
    try { unlinkSync(tmpShapes); } catch {}
  }
}

async function executeRemoteValidation(dataText, shapesText, endpoint, formatOpt, authOpt, verbose) {
  die('Remote SHACL endpoint validation not yet implemented. Use a local Jena or pyshacl installation.', 3);
}

// ─── Wrapped DataBook generation ──────────────────────────────────────────────

function buildWrappedDataBook({ source, fm, shapesRef, reportText, formatOpt, hasViolation }) {
  const now      = new Date();
  const isoDate  = now.toISOString().slice(0, 10);
  const isoTs    = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const slug     = crypto.randomBytes(4).toString('hex');
  const id       = `urn:databook:shacl-report:${slug}`;
  const status   = hasViolation ? 'VIOLATION' : 'CONFORMS';
  const title    = `SHACL Report — ${fm.title ?? basename(source)} (${status})`;
  const blockLabel = formatOpt === 'json-ld' ? 'json-ld' : 'turtle';

  const frontmatter = [
    '---',
    `id: ${id}`,
    `title: "${title.replace(/"/g, '\\"')}"`,
    'type: databook',
    'version: 1.0.0',
    `created: ${isoDate}`,
    '',
    'author:',
    `  - name: ${fm.author?.[0]?.name ?? 'Kurt Cagle'}`,
    `    iri: ${fm.author?.[0]?.iri ?? 'https://holongraph.com/people/kurt-cagle'}`,
    '    role: orchestrator',
    '  - name: Chloe Shannon',
    '    iri: https://holongraph.com/people/chloe-shannon',
    '    role: transformer',
    '',
    'process:',
    '  transformer: "databook validate"',
    '  transformer_type: service',
    '  transformer_iri: urn:shacl:local',
    '  inputs:',
    `    - iri: ${fileIri(resolve(source))}`,
    '      role: primary',
    `      description: "Source DataBook: ${fm.title ?? basename(source)}"`,
    `    - iri: ${shapesRef.includes('://') ? shapesRef : fileIri(resolve(shapesRef.split('#')[0]))}`,
    '      role: constraint',
    `      description: "SHACL shapes: ${shapesRef}"`,
    `  timestamp: ${isoTs}`,
    '  agent:',
    '    name: Chloe Shannon',
    '    iri: https://holongraph.com/people/chloe-shannon',
    '    role: transformer',
    '---',
  ].join('\n');

  const body = [
    '',
    `## SHACL Validation Report`,
    '',
    `Status: **${status}**`,
    `Validated: \`${source}\` against \`${shapesRef}\` on ${isoDate}.`,
    '',
    renderBlock({ id: 'shacl-report', label: blockLabel, content: reportText.trimEnd() }),
    '',
  ].join('\n');

  return frontmatter + '\n' + body;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function log(msg)  { process.stderr.write(msg + '\n'); }
function die(msg, code = 2) {
  process.stderr.write(`error: ${msg}\n`);
  process.exit(code);
}
