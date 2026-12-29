/**
 * lib/holonbridge.js — requests to HolonBridge's REST interface.
 *
 * The address comes from --endpoint, a [bridges.NAME] entry in processors.toml
 * (--server), or DATABOOK_BRIDGE_ENDPOINT. The access token comes from --auth,
 * that entry (auth, or auth_env for the name of a variable), or
 * DATABOOK_BRIDGE_AUTH. It is never printed, and no redirect is followed, so
 * it goes to no other server.
 */

import { failure } from './documents.js';
import { checkResponse } from './gsp.js';
import { loadProcessorsToml } from './serverConfig.js';

function bridge(opts) {
  const bridges = loadProcessorsToml().bridges ?? {};
  if (opts.server && !Object.hasOwn(bridges, opts.server)) {
    const known = Object.keys(bridges);
    throw failure(`E_SERVER_NOT_FOUND: '${opts.server}' is not in [bridges.*] of processors.toml. ` +
      (known.length ? `Available: ${known.join(', ')}` : 'No [bridges.*] entries found.'));
  }
  const entry    = opts.server ? bridges[opts.server] : {};
  const endpoint = opts.endpoint ?? entry.endpoint ?? process.env.DATABOOK_BRIDGE_ENDPOINT;
  if (!endpoint) {
    throw failure('no HolonBridge address: use --endpoint, --server with a [bridges.NAME] entry in ' +
      'processors.toml, or DATABOOK_BRIDGE_ENDPOINT');
  }
  if (!/^https?:$/.test(URL.canParse(endpoint) ? new URL(endpoint).protocol : '')) {
    throw failure(`endpoint is not a valid URL: '${endpoint}'`);
  }
  const token = (opts.auth ?? entry.auth ?? process.env[entry.auth_env ?? ''] ?? process.env.DATABOOK_BRIDGE_AUTH)?.trim();
  return {
    endpoint: endpoint.replace(/\/+$/, ''),
    auth:     token ? (/^(Basic|Bearer) /.test(token) ? token : `Bearer ${token}`) : null,
    dataset:  opts.dataset ?? entry.dataset ?? null,
  };
}

const given = object => Object.fromEntries(Object.entries(object ?? {}).filter(([, v]) => v != null));

/** Send one request and return the JSON answer, or null with --dry-run. */
export async function callBridge(opts, command, method, path, { query, body } = {}) {
  const { endpoint, auth, dataset } = bridge(opts);
  const search = new URLSearchParams(given(query)).toString();
  const url    = `${endpoint}${path}${search && `?${search}`}`;

  if (opts.dryRun) {
    const log = line => process.stderr.write(`[${command}] ${line}\n`);
    log(`${method} ${url}`);
    log(`      Authorization: ${auth ? '(set)' : '(none)'}`);
    if (dataset) log(`      Dataset: ${dataset}`);
    for (const [key, value] of Object.entries(given(body))) {
      log(`      ${key}: ${key === 'databook' ? `${value.trimEnd().split('\n').length} lines` : value}`);
    }
    log('      [not sent]');
    return null;
  }

  let response, text;
  try {
    response = await fetch(url, {
      method,
      redirect: 'manual',
      headers: {
        Accept: 'application/json',
        ...(body && { 'Content-Type': 'application/json' }),
        ...(dataset && { 'x-dataset-override': dataset }),
        ...(auth && { Authorization: auth }),
      },
      body: body && JSON.stringify(given(body)),
    });
    text = await response.text();
  } catch {
    throw Object.assign(new Error(`cannot reach endpoint: ${url}`), { code: 'E_UNREACHABLE' });
  }
  if (response.status >= 300 && response.status < 400) {
    throw failure(`the server redirects this request (HTTP ${response.status}), which is not followed — ${command} [${url}]`, 1);
  }
  if (!response.ok) {
    const hint = [401, 403].includes(response.status) && !auth ? '\n  No access token was given. Set DATABOOK_BRIDGE_AUTH.' : '';
    checkResponse({ ok: false, status: response.status, url, errorBody: problem(text) + hint }, command);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw failure(`${url} did not answer with JSON. Is it a HolonBridge?`, 1);
  }
}

/** The message in an error answer, which FastAPI puts under `detail`. */
function problem(text) {
  try {
    const { detail } = JSON.parse(text);
    return typeof detail === 'string' ? detail : detail?.message ?? JSON.stringify(detail) ?? text;
  } catch {
    return text;
  }
}
