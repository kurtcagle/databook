/**
 * databook delete — remove a DataBook's named graphs from a SPARQL triplestore.
 *
 * v1.5.0: New command.
 *
 * Deletes:
 *   1. The DataBook's graphs: where push puts its blocks, and graph.named_graph
 *   2. The DataBook's #meta graph (unless --no-meta)
 *   3. The DataBook's index catalog record (unless --index-graph none)
 *
 * Usage:
 *   databook delete <file>                        # delete by source DataBook
 *   databook delete --databook-id <iri>           # delete by IRI (no file needed)
 */

import { loadDataBookFile }                                                  from '../lib/parser.js';
import { getDefaultEndpoint, inferGspEndpoint, inferUpdateEndpoint, inferIndexGraph } from '../lib/config.js';
import { resolveAuth }                                                       from '../lib/auth.js';
import { resolveServer, LOCALHOST_FUSEKI, datasetToEndpoints }               from '../lib/serverConfig.js';
import { gspDelete, sparqlUpdate, checkResponse, exitCodeFor }               from '../lib/gsp.js';
import { graphsInStore, graphsOfFile, warnShared }                           from '../lib/pushed.js';
import { removeRecord }                                                      from '../lib/index-record.js';

export async function runDelete(filePath, opts) {
  const {
    server:     serverName,
    endpoint:   endpointOpt,
    databookId: databookIdOpt,
    meta:       deleteMeta = true,
    indexGraph: indexGraphOpt,
    auth:       authOpt,
    dryRun      = false,
    verbose     = false,
    quiet       = false,
  } = opts;

  // ── Resolve named server config ────────────────────────────────────────────
  let serverCfg = null;
  if (serverName) {
    try { serverCfg = resolveServer(serverName); }
    catch (e) { die(e.message, 2); }
  }

  const datasetCfg     = opts.dataset ? datasetToEndpoints(opts.dataset) : null;
  const sparqlEndpoint = endpointOpt
    ?? serverCfg?.endpoint
    ?? datasetCfg?.endpoint
    ?? getDefaultEndpoint()
    ?? LOCALHOST_FUSEKI.endpoint;

  let gspEndpoint;
  try       { gspEndpoint = (endpointOpt ? null : serverCfg?.gsp) ?? inferGspEndpoint(sparqlEndpoint); }
  catch (e) { die(e.message, 2); }

  const updateEndpoint = inferUpdateEndpoint(sparqlEndpoint);
  const auth = resolveAuth(sparqlEndpoint, authOpt ?? serverCfg?.auth);

  const inStore = async id => {
    if (verbose) log(`[delete] enumerating graphs for <${id}>`);
    return (await graphsInStore(sparqlEndpoint, id, auth)).map(g => g.graph);
  };

  // ── Resolve DataBook IRI and graph list ────────────────────────────────────
  let databookId, namedGraphs;

  if (databookIdOpt) {
    // Direct IRI mode — ask the triplestore
    databookId = databookIdOpt;
    namedGraphs = await inStore(databookId);
  } else {
    if (!filePath) die('delete requires a source DataBook file or --databook-id <iri>', 2);
    let db;
    try { db = loadDataBookFile(filePath); }
    catch (e) { die(e.message, 2); }

    const fm = db.frontmatter;
    databookId = fm.id;
    if (!databookId) die('DataBook has no id — cannot determine graphs to delete', 2);

    const { graphs, earlier, shared } = graphsOfFile(db);
    warnShared(shared);
    namedGraphs = [...new Set([
      ...(fm.graph?.named_graph ? [fm.graph.named_graph] : []), ...graphs, ...earlier,
    ])];

    if (namedGraphs.length === 0) {
      // Fall back to enumeration
      namedGraphs = await inStore(databookId);
    }
  }

  if (namedGraphs.length === 0 && !deleteMeta) {
    if (!quiet) process.stderr.write('No named graphs found to delete.\n');
    return;
  }

  // ── Delete data graphs ─────────────────────────────────────────────────────
  let deleted = 0, failed = 0, failure = 0;

  for (const graphIri of namedGraphs) {
    if (verbose || dryRun) log(`[delete] DELETE ${gspEndpoint}  ?graph=${graphIri}`);
    if (!dryRun) {
      try {
        const result = await gspDelete(gspEndpoint, graphIri, auth);
        if (result.status === 404) {
          if (verbose) log(`[delete]        not found (skipped)`);
        } else {
          checkResponse(result, `graph ${graphIri}`);
          if (verbose) log(`[delete]        Status: ${result.status}`);
          deleted++;
        }
      } catch (e) {
        if (e.code === 'E_UNREACHABLE') throw e;
        process.stderr.write(`error: ${e.message}\n`);
        failed++;
        failure = exitCodeFor(e);
      }
    } else {
      deleted++;
    }
  }

  // ── Delete #meta graph ─────────────────────────────────────────────────────
  if (deleteMeta && databookId) {
    const metaIri = `${databookId}#meta`;
    if (verbose || dryRun) log(`[delete] DELETE ${gspEndpoint}  ?graph=${metaIri}  (meta)`);
    if (!dryRun) {
      try {
        const result = await gspDelete(gspEndpoint, metaIri, auth);
        if (result.status !== 404) checkResponse(result, 'meta graph');
        if (verbose) log(`[delete]        Status: ${result.status}`);
      } catch (e) {
        if (e.code === 'E_UNREACHABLE') throw e;
        process.stderr.write(`warn: meta graph delete failed: ${e.message}\n`);
      }
    }
  }

  // ── Remove index record (v1.5.0) ──────────────────────────────────────────
  if (databookId && indexGraphOpt !== 'none' && !dryRun) {
    const indexGraphIri = indexGraphOpt ?? inferIndexGraph(sparqlEndpoint);
    if (indexGraphIri) {
      await deleteIndexRecord(databookId, indexGraphIri, updateEndpoint, auth, verbose);
    }
  } else if (dryRun && indexGraphOpt !== 'none' && databookId) {
    const indexGraphIri = indexGraphOpt ?? inferIndexGraph(sparqlEndpoint);
    if (indexGraphIri) log(`[delete] dry-run: would remove index record from ${indexGraphIri}`);
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  if (!quiet) {
    process.stderr.write(
      `${dryRun ? '[dry-run] ' : ''}${deleted} graph${deleted !== 1 ? 's' : ''} deleted` +
      (failed > 0 ? `, ${failed} failed` : '') + '\n'
    );
  }

  if (failed > 0) process.exit(deleted === 0 && failure === 3 ? 3 : 1);
}

// ─── Index record removal ──────────────────────────────────────────────────────

async function deleteIndexRecord(databookId, indexGraphIri, updateEndpoint, auth, verbose) {
  if (verbose) log(`[delete] index record remove → ${indexGraphIri}`);

  try {
    const result = await sparqlUpdate(updateEndpoint, removeRecord(indexGraphIri, databookId), auth);
    if (!result.ok) {
      process.stderr.write(`warn: index record removal failed (HTTP ${result.status})\n`);
    } else if (verbose) {
      log(`[delete] index record removed (${result.status})`);
    }
  } catch (e) {
    process.stderr.write(`warn: index record removal error: ${e.message}\n`);
  }
}

// ─── Utilities ─────────────────────────────────────────────────────────────────

function log(msg)         { process.stderr.write(msg + '\n'); }
function die(msg, code=2) { process.stderr.write(`error: ${msg}\n`); process.exit(code); }
