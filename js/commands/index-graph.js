/**
 * databook index — manage the dataset index named graph.
 *
 * v1.5.0: New command.
 *
 * Subcommands:
 *   databook index --repair   Reconcile stale index records against live graphs.
 *   databook index --show     Print the index graph as a table (alias for list --index-graph).
 *   databook index --rebuild  Rebuild the index from #meta graphs (migration from pre-v1.5).
 */

import { sparqlQuery, sparqlUpdate, checkResponse, exitCodeFor }             from '../lib/gsp.js';
import { RESULTS_JSON, select, sparqlIri }                                   from '../lib/pushed.js';
import { removeRecord, upsertRecord }                                        from '../lib/index-record.js';
import { getDatabookNamespace }                                              from '../lib/reify.js';
import { getDefaultEndpoint, inferUpdateEndpoint, inferIndexGraph }                           from '../lib/config.js';
import { resolveAuth }                                                       from '../lib/auth.js';
import { resolveServer, LOCALHOST_FUSEKI, datasetToEndpoints }               from '../lib/serverConfig.js';

export async function runIndex(opts) {
  const {
    server:     serverName,
    endpoint:   endpointOpt,
    indexGraph: indexGraphOpt,
    repair      = false,
    rebuild     = false,
    show        = false,
    auth:       authOpt,
    dryRun      = false,
    verbose     = false,
    quiet       = false,
  } = opts;

  if (!repair && !rebuild && !show) {
    die('specify --repair, --rebuild, or --show', 2);
  }

  // ── Resolve endpoints ──────────────────────────────────────────────────────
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

  const updateEndpoint = inferUpdateEndpoint(sparqlEndpoint);
  const auth           = resolveAuth(sparqlEndpoint, authOpt ?? serverCfg?.auth);
  const indexGraphIri  = indexGraphOpt ?? deriveIndexGraphIri(opts.dataset, sparqlEndpoint);

  if (!indexGraphIri) die('cannot derive index graph IRI — supply --index-graph or --dataset', 2);

  if (verbose) log(`[index] index graph: ${indexGraphIri}`);

  // ── --repair: remove stale records ────────────────────────────────────────
  if (repair) {
    await runRepair({ indexGraphIri, sparqlEndpoint, updateEndpoint, auth, dryRun, verbose, quiet });
    return;
  }

  // ── --rebuild: reconstruct index from #meta graphs ────────────────────────
  if (rebuild) {
    await runRebuild({ indexGraphIri, sparqlEndpoint, updateEndpoint, auth, dryRun, verbose, quiet });
    return;
  }

  // ── --show: print index (delegates to list logic) ─────────────────────────
  if (show) {
    const { runList } = await import('./list.js');
    await runList({ ...opts, indexGraph: indexGraphIri });
    return;
  }
}

// ─── --repair ─────────────────────────────────────────────────────────────────

/**
 * Remove a record only if nothing of the DataBook is left: neither the graph
 * the record names, nor any graph of its own, <id>#..., the #meta graph
 * included. Versions before 2 recorded graph.named_graph without checking that
 * the data went there, so the named graph being absent proves nothing by itself.
 */
async function runRepair({ indexGraphIri, sparqlEndpoint, updateEndpoint, auth, dryRun, verbose, quiet }) {
  const ask = async pattern => {
    const answer = await sparqlQuery(sparqlEndpoint, `ASK { ${pattern} }`, RESULTS_JSON, auth);
    checkResponse(answer, 'index check');
    const found = JSON.parse(answer.body)?.boolean;
    if (typeof found !== 'boolean') throw new Error('the server did not answer with true or false');
    return found;
  };

  if (verbose) log('[index] --repair: fetching index records');
  const rows = await select(sparqlEndpoint, `PREFIX db: <https://w3id.org/databook/ns#>
SELECT ?id ?namedGraph WHERE {
    GRAPH ${sparqlIri(indexGraphIri)} {
        ?id a db:DataBook .
        OPTIONAL { ?id db:namedGraph ?namedGraph }
    }
}`, auth, 'index enumeration');

  const records = new Map();
  for (const { id, namedGraph } of rows) {
    if (!id) continue;
    if (!records.has(id)) records.set(id, new Set());
    if (namedGraph) records.get(id).add(namedGraph);
  }
  if (records.size === 0) {
    if (!quiet) process.stderr.write('Index graph is empty — nothing to repair.\n');
    return;
  }
  if (verbose) log(`[index] --repair: ${records.size} record(s) to check`);

  const stale = [];
  let unchecked = 0;
  for (const [id, graphs] of records) {
    if (graphs.size === 0) {
      // Its data may be in a graph that the record does not name.
      if (verbose) log(`[index] --repair: SKIP ${id} (no namedGraph recorded)`);
      continue;
    }
    try {
      sparqlIri(id);
      let there = false;
      for (const graph of graphs) there ||= await ask(`GRAPH ${sparqlIri(graph)} { ?s ?p ?o }`);
      there ||= await ask(`GRAPH ?g { ?s ?p ?o } FILTER(STRSTARTS(STR(?g), "${id}#"))`);
      if (!there) stale.push(id);
      if (verbose) log(`[index] --repair: ${there ? 'OK   ' : 'STALE'} ${id}`);
    } catch (e) {
      if (e.code === 'E_UNREACHABLE' || e.exitCode === 3) throw e;
      process.stderr.write(`warn: could not check ${id}, so its record stays: ${e.message}\n`);
      unchecked++;
    }
  }

  if (stale.length === 0) {
    if (!quiet) {
      process.stderr.write(unchecked
        ? `No stale records found. ${unchecked} could not be checked.\n`
        : 'Index is clean — no stale records found.\n');
    }
    if (unchecked) process.exit(1);
    return;
  }
  if (!quiet) process.stderr.write(`Found ${stale.length} stale record(s).\n`);

  const removed = await updateAll(stale, id => removeRecord(indexGraphIri, id), {
    updateEndpoint, auth, dryRun, note: verbose || dryRun ? id => `--repair: ${dryRun ? '[dry-run] ' : ''}DELETE ${id}` : null,
  });
  if (!quiet) {
    process.stderr.write(dryRun
      ? `[dry-run] ${plural(removed, 'stale record')} would be removed.\n`
      : `${plural(removed, 'stale record')} removed.\n`);
  }
  if (removed < stale.length || unchecked) process.exit(1);
}

// ─── --rebuild: reconstruct index from #meta graphs ───────────────────────────

/**
 * The header in a #meta graph has had three sets of terms: Dublin Core with
 * db:DataBook until August 2026, then the header shapes' own under a first
 * namespace, and under the present one since September 2026.
 */
async function runRebuild({ indexGraphIri, sparqlEndpoint, updateEndpoint, auth, dryRun, verbose, quiet }) {
  const header = term => [getDatabookNamespace(), 'https://w3id.org/holon/databook#']
    .map(ns => `<${ns}${term}>`).join('|');

  if (verbose) log('[index] --rebuild: querying #meta graphs');
  const rows = await select(sparqlEndpoint, `PREFIX db:      <https://w3id.org/databook/ns#>
PREFIX dcterms: <http://purl.org/dc/terms/>
PREFIX owl:     <http://www.w3.org/2002/07/owl#>
SELECT ?id ?title ?class ?type ?version ?created ?description ?path ?namedGraph WHERE {
  GRAPH ?metaGraph {
    { ?id a db:DataBook } UNION { ?id ${header('title')} ?anyTitle }
    OPTIONAL { ?id a ?class }
    OPTIONAL { ?id dcterms:title|${header('title')}             ?title }
    OPTIONAL { ?id dcterms:type                                 ?type }
    OPTIONAL { ?id owl:versionInfo|${header('version')}         ?version }
    OPTIONAL { ?id dcterms:created|${header('created')}         ?created }
    OPTIONAL { ?id dcterms:description|${header('description')} ?description }
    OPTIONAL { ?id db:namedGraph|((${header('graph')})/(${header('namedGraph')})) ?namedGraph }
  }
  FILTER(STR(?metaGraph) = CONCAT(STR(?id), "#meta"))
  OPTIONAL { GRAPH ${sparqlIri(indexGraphIri)} { ?id db:path ?path } }   # the header has no path
}`, auth, 'meta graph enumeration');

  const records = new Map();
  for (const row of rows) if (!records.has(row.id)) records.set(row.id, row);
  if (records.size === 0) {
    if (!quiet) process.stderr.write('No #meta graphs found — nothing to rebuild from.\n');
    return;
  }
  if (!quiet) process.stderr.write(`Rebuilding index from ${records.size} #meta graph(s)...\n`);

  const TYPES = { TransformerLibraryHeader: 'transformer-library', ProcessorRegistryHeader: 'processor-registry' };
  for (const record of records.values()) {
    record.type ??= TYPES[record.class?.split('#').pop()] ?? 'databook';
    record.title ??= '(untitled)';
    // The header says where the data is meant to be. Record it only if it is there.
    if (record.namedGraph) {
      const answer = await sparqlQuery(sparqlEndpoint, `ASK { GRAPH ${sparqlIri(record.namedGraph)} { ?s ?p ?o } }`, RESULTS_JSON, auth);
      checkResponse(answer, `graph ${record.namedGraph}`);
      if (JSON.parse(answer.body)?.boolean !== true) delete record.namedGraph;
    }
  }

  const rebuilt = await updateAll([...records.keys()], id => upsertRecord(indexGraphIri, records.get(id)), {
    updateEndpoint, auth, dryRun, note: verbose || dryRun ? id => `--rebuild: ${dryRun ? '[dry-run] ' : ''}upsert ${id}` : null,
  });
  if (!quiet) {
    process.stderr.write(
      `${dryRun ? '[dry-run] ' : ''}Index ${dryRun ? 'would have ' : ''}rebuilt: ${plural(rebuilt, 'record')}.\n`
    );
  }
  if (rebuilt < records.size) process.exit(1);
}

/** Send one update for each id and count those that worked. */
async function updateAll(ids, updateFor, { updateEndpoint, auth, dryRun, note }) {
  let done = 0;
  for (const id of ids) {
    if (note) log(`[index] ${note(id)}`);
    if (dryRun) { done++; continue; }
    try {
      const update = updateFor(id);
      checkResponse(await sparqlUpdate(updateEndpoint, update, auth), id);
      done++;
    } catch (e) {
      if (done === 0 && exitCodeFor(e) > 2) throw e;
      process.stderr.write(`warn: index not updated for ${id}: ${e.message}\n`);
    }
  }
  return done;
}

// ─── Utilities ─────────────────────────────────────────────────────────────────

function deriveIndexGraphIri(datasetName, sparqlEndpoint) {
  if (datasetName) return `urn:${datasetName}:databook:index#graph`;
  return inferIndexGraph(sparqlEndpoint);
}

const plural = (count, noun) => `${count} ${noun}${count !== 1 ? 's' : ''}`;

function log(msg)         { process.stderr.write(msg + '\n'); }
function die(msg, code=2) { process.stderr.write(`error: ${msg}\n`); process.exit(code); }
