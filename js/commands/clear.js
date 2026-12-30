/**
 * commands/clear.js
 * DataBook CLI — clear command
 *
 * Removes named graphs from a SPARQL triplestore via GSP DELETE,
 * or drops all graphs in a dataset via SPARQL UPDATE DROP ALL.
 *
 * Without --graph, the graphs are those that push gives the file's blocks
 * (lib/pushed.js), and the #meta graph.
 *
 * Endpoint resolution:
 *   --endpoint > --server > --dataset > localhost:3030/ds (default)
 *
 * Usage:
 *   databook clear sensors.databook.md -d ds
 *   databook clear sensors.databook.md -d ds --block-id sensor-shapes
 *   databook clear -d ds --graph https://example.org/my-graph
 *   databook clear sensors.databook.md -d ds --all --force
 */

import readline                                         from 'readline';
import { loadDataBookFile }                             from '../lib/parser.js';
import { getDefaultEndpoint,
         inferGspEndpoint,
         inferUpdateEndpoint }                          from '../lib/config.js';
import { resolveAuth }                                  from '../lib/auth.js';
import { gspDelete, sparqlUpdate, checkResponse, exitCodeFor } from '../lib/gsp.js';
import { graphsOfFile, warnShared }                     from '../lib/pushed.js';
import { resolveServer,
         listServers,
         LOCALHOST_FUSEKI,
         datasetToEndpoints }                           from '../lib/serverConfig.js';

// ── Public entry point ─────────────────────────────────────────────────────

export async function runClear(file, opts) {
  const {
    server:      serverName,
    dataset:     datasetName,
    endpoint:    endpointOpt,
    gspEndpoint: gspOpt,
    graph:       graphOpt,
    blockId,
    meta = true,
    all  = false,
    force = false,
    auth: authOpt,
    dryRun  = false,
    verbose = false,
  } = opts;

  // ── Resolve named server ─────────────────────────────────────────────────
  let serverCfg = null;
  if (serverName) {
    if (serverName === 'list') {
      const servers = listServers();
      if (servers.length === 0) {
        process.stdout.write('No servers configured in processors.toml.\n');
      } else {
        for (const s of servers) {
          process.stdout.write(`  ${s.name.padEnd(16)} ${s.endpoint ?? '(no endpoint)'}${s.auth ? '  auth: (set)' : ''}\n`);
        }
      }
      process.exit(0);
    }
    try { serverCfg = resolveServer(serverName); }
    catch (e) { die(e.message, 2); }
  }

  // ── Resolve endpoints ────────────────────────────────────────────────────
  const datasetCfg     = datasetName ? datasetToEndpoints(datasetName) : null;
  const sparqlEndpoint = endpointOpt ?? serverCfg?.endpoint ?? datasetCfg?.endpoint ?? getDefaultEndpoint() ?? LOCALHOST_FUSEKI.endpoint;

  let gspEndpoint = gspOpt ?? serverCfg?.gsp ?? datasetCfg?.gsp;
  if (!gspEndpoint) {
    try       { gspEndpoint = inferGspEndpoint(sparqlEndpoint); }
    catch (e) { die(e.message, 2); }
  }

  const updateEndpoint = inferUpdateEndpoint(sparqlEndpoint);
  const auth           = resolveAuth(sparqlEndpoint, authOpt ?? serverCfg?.auth);

  if (verbose) {
    log(`[clear] SPARQL endpoint: ${sparqlEndpoint}`);
    log(`[clear] GSP endpoint:    ${gspEndpoint}`);
    log(`[clear] Update endpoint: ${updateEndpoint}`);
  }

  // ── DROP ALL ─────────────────────────────────────────────────────────────
  if (all) {
    if (!force && !dryRun) {
      const confirmed = await confirm(
        `This will DROP ALL graphs in the dataset at ${sparqlEndpoint}.\nType "yes" to confirm: `
      );
      if (!confirmed) {
        log('[clear] Aborted.');
        process.exit(0);
      }
    }

    if (verbose || dryRun) {
      log(`[clear] SPARQL UPDATE  ${updateEndpoint}`);
      log(`[clear]   DROP SILENT ALL`);
      if (dryRun) { log('[clear] [dry-run: not sent]'); process.exit(0); }
    }

    try {
      const result = await sparqlUpdate(updateEndpoint, 'DROP SILENT ALL', auth);
      checkResponse(result, 'DROP ALL');
      log(`[clear] All graphs dropped (${result.status}).`);
    } catch (e) {
      die(`DROP ALL failed: ${e.message}`, exitCodeFor(e) === 4 ? 4 : 3);
    }
    return;
  }

  // ── Resolve graph IRIs to clear ───────────────────────────────────────────
  const { graphs, earlier, shared } = resolveGraphIris(file, graphOpt, blockId, meta);
  const graphIris = [...graphs, ...earlier];
  warnShared(shared);

  if (graphIris.length === 0 && shared.length === 0) {
    die('No graph IRIs resolved — supply a DataBook file, --graph, or --block-id.', 2);
  }

  if (verbose || dryRun) {
    for (const iri of graphIris) {
      log(`[clear] DELETE ${gspEndpoint}?graph=${iri}`);
    }
    if (dryRun) { log('[clear] [dry-run: not sent]'); process.exit(0); }
  }

  // ── Execute GSP DELETE for each graph ─────────────────────────────────────
  let cleared = 0, failed = 0, failure = 0;

  for (const iri of graphIris) {
    try {
      const result = await gspDelete(gspEndpoint, iri, auth);
      if (result.status === 404) {
        if (!earlier.includes(iri)) process.stderr.write(`warn: graph not found (already empty?): ${iri}\n`);
      } else {
        checkResponse(result, `graph ${iri}`);
        if (verbose) log(`[clear] Cleared ${iri} (${result.status})`);
        cleared++;
      }
    } catch (e) {
      process.stderr.write(`error: ${e.message}\n`);
      failed++;
      failure = exitCodeFor(e);
    }
  }

  if (!verbose && cleared > 0) {
    log(`[clear] ${cleared} graph${cleared !== 1 ? 's' : ''} cleared.`);
  }
  if (failed > 0) process.exit(cleared === 0 ? failure : 1);
}

// ── Graph IRI resolution ───────────────────────────────────────────────────

function resolveGraphIris(file, graphOpt, blockId, includeMeta) {
  const none = { graphs: [], earlier: [], shared: [] };
  // Explicit IRI — no DataBook needed
  if (graphOpt) return { ...none, graphs: [graphOpt] };
  if (!file) return none;

  let db;
  try { db = loadDataBookFile(file); } catch (e) { die(e.message, 2); }

  if (blockId) {
    const block = db.blocks.find(b => b.id === blockId);
    if (!block) die(`Block '${blockId}' not found in ${file}`, 2);
    return graphsOfFile(db, block);
  }

  const found = graphsOfFile(db);
  if (found.graphs.length + found.shared.length === 0) die(`No pushable blocks found in ${file}`, 2);
  if (includeMeta && db.frontmatter.id) found.graphs.push(`${db.frontmatter.id}#meta`);
  return found;
}

// ── Confirmation prompt ────────────────────────────────────────────────────

function confirm(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({
      input:  process.stdin,
      output: process.stderr,
    });
    rl.question(question, answer => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'yes');
    });
  });
}

// ── Utilities ──────────────────────────────────────────────────────────────

function log(msg)           { process.stderr.write(msg + '\n'); }
function die(msg, code = 1) {
  const err    = new Error(msg);
  err.exitCode = code;
  throw err;
}
