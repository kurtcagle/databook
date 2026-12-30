/**
 * lib/endpoints.js — work out the query, update and graph store addresses of a
 * triplestore from the one address the user gives. No Node dependencies.
 */

// A GraphDB or RDF4J repository: /repositories/X, with /statements when the
// address given is the one that takes writes.
const RE_REPOSITORY = /^(.*\/repositories\/[^/]+)(?:\/statements)?\/?$/;

function withPath(url, path) {
  url.pathname = path;
  return url.toString();
}

/**
 * The address to send SPARQL queries to, given the address the user named.
 * Only a GraphDB or RDF4J /statements address differs: it takes updates only.
 */
export function inferQueryEndpoint(sparqlUrl) {
  let url;
  try { url = new URL(sparqlUrl); } catch { return sparqlUrl; }
  const repo = RE_REPOSITORY.exec(url.pathname);
  return repo && url.pathname !== repo[1] ? withPath(url, repo[1]) : sparqlUrl;
}

/**
 * Infer the GSP (Graph Store Protocol data) endpoint from a SPARQL endpoint.
 *
 *   Fuseki           /ds/sparql, /ds/query, /ds/update, /ds   → /ds/data
 *   GraphDB, RDF4J   /repositories/X, /repositories/X/statements
 *                                          → /repositories/X/rdf-graphs/service
 *
 * Throws for any other address. A caller must pass that on, never fall back
 * to another server: the user named this one.
 *
 * @param {string} sparqlUrl
 * @returns {string}
 */
export function inferGspEndpoint(sparqlUrl) {
  let url;
  try { url = new URL(sparqlUrl); }
  catch { throw new Error(`endpoint is not a valid URL: '${sparqlUrl}'`); }
  const path = url.pathname;

  const repo = RE_REPOSITORY.exec(path);
  if (repo) return withPath(url, `${repo[1]}/rdf-graphs/service`);

  if (/\/(sparql|query|update)$/.test(path)) return withPath(url, path.replace(/[^/]+$/, 'data'));
  if (/\/data$/.test(path)) return sparqlUrl;
  // A bare Fuseki dataset, http://host:3030/ds
  if (/^\/[^/]+\/?$/.test(path)) return withPath(url, `${path.replace(/\/$/, '')}/data`);

  throw new Error(
    `cannot infer GSP endpoint from '${sparqlUrl}'; use --gsp-endpoint`
  );
}

/**
 * Infer the SPARQL Update endpoint from a query endpoint.
 */
export function inferUpdateEndpoint(sparqlUrl) {
  const url  = new URL(sparqlUrl);
  const path = url.pathname;
  const repo = RE_REPOSITORY.exec(path);
  if (repo) return withPath(url, `${repo[1]}/statements`);
  if (/\/(sparql|query|data|update)$/.test(path)) return withPath(url, path.replace(/[^/]+$/, 'update'));
  // Append /update as fallback
  return withPath(url, `${path.replace(/\/$/, '')}/update`);
}

/**
 * The index graph for the dataset an endpoint belongs to.
 *   http://localhost:3030/ds/sparql          → urn:ds:databook:index#graph
 *   http://localhost:7200/repositories/Test  → urn:Test:databook:index#graph
 */
export function inferIndexGraph(sparqlUrl) {
  try {
    const { pathname } = new URL(sparqlUrl);
    const repo    = RE_REPOSITORY.exec(pathname);
    const parts   = pathname.split('/').filter(Boolean);
    const dataset = repo ? repo[1].split('/').pop() : parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    if (dataset) return `urn:${dataset}:databook:index#graph`;
  } catch { /* not a URL */ }
  return null;
}
