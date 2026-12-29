/**
 * processors.toml configuration loader.
 * Merges the three-layer discovery chain:
 *   {package}/processors.default.toml  (template, read-only)
 *   ~/.config/databook/processors.toml (user-level)
 *   {cwd}/.databook/processors.toml    (project-level)
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, join, dirname }   from 'path';
import { fileURLToPath }            from 'url';
import TOML                         from '@iarna/toml';
import { homedir }                  from 'os';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = resolve(__dirname, '..');

const DISCOVERY_CHAIN = [
  join(PACKAGE_ROOT, 'processors.default.toml'),
  join(homedir(), '.config', 'databook', 'processors.toml'),
  join(process.cwd(), '.databook', 'processors.toml'),
];

let _cachedConfig = null;

/**
 * Load and merge the processors.toml chain.
 * Later layers overwrite earlier layers per-processor-IRI.
 * @returns {ProcessorsConfig}
 */
export function loadProcessorsConfig() {
  if (_cachedConfig) return _cachedConfig;

  let merged = { processor: {}, endpoints: {}, default_endpoint: {} };

  for (const path of DISCOVERY_CHAIN) {
    if (!existsSync(path)) continue;
    try {
      const raw    = readFileSync(path, 'utf8');
      const parsed = TOML.parse(raw);
      // Deep merge by section
      if (parsed.processor) {
        Object.assign(merged.processor, parsed.processor);
      }
      if (parsed.endpoints) {
        // Merge per-endpoint (replace entire entry)
        for (const [url, entry] of Object.entries(parsed.endpoints)) {
          merged.endpoints[url] = entry;
        }
      }
      if (parsed.default_endpoint) {
        Object.assign(merged.default_endpoint, parsed.default_endpoint);
      }
    } catch (e) {
      // Non-fatal: skip malformed or missing files
    }
  }

  _cachedConfig = merged;
  return merged;
}

/**
 * Get the configured processor entry by IRI.
 * @param {string} processorIri
 * @returns {object|null}
 */
export function getProcessor(processorIri) {
  const config = loadProcessorsConfig();
  return config.processor?.[processorIri] ?? null;
}

/**
 * Get the default SPARQL endpoint URL.
 * @returns {string|null}
 */
export function getDefaultEndpoint() {
  const config = loadProcessorsConfig();
  return config.default_endpoint?.sparql ?? null;
}

/**
 * Get per-endpoint config (auth, inference endpoint, etc.)
 * @param {string} endpointUrl
 * @returns {object}
 */
export function getEndpointConfig(endpointUrl) {
  const config = loadProcessorsConfig();
  // Try exact match first, then prefix match
  if (config.endpoints?.[endpointUrl]) return config.endpoints[endpointUrl];
  // Match by base URL (strip path)
  for (const [key, val] of Object.entries(config.endpoints ?? {})) {
    if (endpointUrl.startsWith(key)) return val;
  }
  return {};
}

/**
 * Get the default named graph IRI for push/pull operations.
 *
 * Set via [default_endpoint] named_graph in processors.toml.
 * Useful for setting a well-known IRI such as Jena's
 * <urn:x-arq:DefaultGraph> as the default push/pull target,
 * without requiring graph.named_graph in every DataBook frontmatter.
 *
 * Priority (in push/pull):
 *   1. --graph flag                   per-invocation override
 *   2. graph.named_graph frontmatter  per-document declaration
 *   3. default_endpoint.named_graph   per-environment (this function)
 *   4. {id}#{block.id}                fragment-addressing fallback
 *   5. null → GSP ?default            bare fallback
 *
 * @returns {string|null}
 */
export function getDefaultNamedGraph() {
  const config = loadProcessorsConfig();
  return config.default_endpoint?.named_graph ?? null;
}

export {
  inferQueryEndpoint, inferGspEndpoint, inferUpdateEndpoint, inferIndexGraph,
} from './endpoints.js';

/** Invalidate cache (useful for testing). */
export function resetConfig() {
  _cachedConfig = null;
}
