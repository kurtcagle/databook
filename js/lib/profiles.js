/**
 * lib/profiles.js
 * Resolves DataBook profile IRIs (frontmatter `profiles[]`) to their
 * registered comment-key prefixes and any additional SHACL shapes they
 * declare, per the profile model proposed in the DataBook Specification
 * Primer, S4 (https://w3id.org/holon/databook/primer).
 *
 * A profile is itself a DataBook whose primary content is a W3C Profiles
 * Vocabulary (PROF, https://www.w3.org/ns/dx/prof/) descriptor: a
 * `prof:Profile` that `prof:isProfileOf` core and lists its resources by
 * role. This module treats any `turtle` or `shacl` block in that DataBook
 * as fair game to parse for two things:
 *
 *   1. `sh:declare` entries (the same SHACL 1.2 mechanism core's own
 *      shapes file uses for its `databook:` prefix) -- these register the
 *      profile's comment-key prefix, e.g. `holon:` for the holon profile.
 *   2. `sh:NodeShape` content -- additional constraints to union with core
 *      when validating a header projection under `databook validate --header`.
 *
 * Resolution order per profile IRI:
 *   1. Bundled registry (schema/profiles/index.json) -- always tried first,
 *      works fully offline, and is what keeps `--no-profiles`-free usage
 *      deterministic in CI and in this package's own test suite.
 *   2. A live HTTP fetch of the IRI itself, unless `offline` is set.
 *
 * A profile that resolves neither way is not an error: per the spec's own
 * parser contract (S15.2), an unrecognised profile means "warn and
 * continue as core" -- this module returns `{ ok: false, reason }` for the
 * caller to warn with, never throws for an unresolvable profile.
 */

import { createHash } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { Parser as N3Parser, Store } from 'n3';
import { parseDataBook, blockPayload } from './parser.js';
import { headerFieldsFor } from './reify.js';
import { SCHEMA_DIR } from './schema-dir.js';

const REGISTRY_PATH = path.join(SCHEMA_DIR, 'profiles', 'index.json');
const PROFILES_DIR  = path.join(SCHEMA_DIR, 'profiles');

const SH = 'http://www.w3.org/ns/shacl#';
const sh = p => `${SH}${p}`;

/**
 * The bundled profile registry: profile IRI -> filename under
 * schema/profiles/. Missing or unreadable registry degrades to "nothing
 * bundled" rather than throwing -- a fresh checkout with no profiles
 * directory yet is a valid state, not an error.
 * @returns {Record<string,string>}
 */
export function loadBundledRegistry() {
  try {
    return JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Resolve one profile IRI to its registered prefixes and shapes text.
 * @param {string} iri
 * @param {{ offline?: boolean }} [opts]
 * @returns {Promise<{iri:string, ok:boolean, source?:'bundled'|'network', title?:string, prefixes?:Record<string,string>, shapesText?:string, reason?:string}>}
 */
export async function resolveProfile(iri, opts = {}) {
  const { offline = false } = opts;
  iri = String(iri);
  const registry = loadBundledRegistry();

  let dbText = null;
  let source = null;

  if (registry[iri]) {
    const localPath = path.join(PROFILES_DIR, registry[iri]);
    if (existsSync(localPath)) {
      dbText = readFileSync(localPath, 'utf8');
      source = 'bundled';
    }
  }

  if (!dbText && !offline) {
    if (!(iri.startsWith('http://') || iri.startsWith('https://'))) {
      return { iri, ok: false, reason: 'not in bundled registry and not an HTTP(S) IRI to fetch' };
    }
    try {
      const res = await fetch(iri, { headers: { Accept: 'text/markdown, text/plain, */*' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      dbText = await res.text();
      source = 'network';
    } catch (e) {
      return { iri, ok: false, reason: `fetch failed: ${e.message}` };
    }
  }

  if (!dbText) {
    return {
      iri,
      ok: false,
      reason: offline
        ? 'not in bundled registry (offline mode -- network fetch skipped)'
        : 'not in bundled registry and no network fetch succeeded',
    };
  }

  return profileFrom(dbText, iri, source);
}

/**
 * What the text of a profile's own DataBook says.
 * @param {string} dbText
 * @param {string} iri
 * @param {string} source  Where the text is from: 'bundled', 'network' or 'file'
 */
export function profileFrom(dbText, iri, source) {
  let parsed;
  try {
    parsed = parseDataBook(dbText, null);
  } catch (e) {
    return { iri, ok: false, reason: `not a parseable DataBook: ${e.message}` };
  }
  if (!parsed || !parsed.frontmatter) {
    return { iri, ok: false, reason: 'no DataBook frontmatter found in resolved content' };
  }

  const { frontmatter, blocks } = parsed;

  // Merge every turtle/shacl block into one store -- a profile descriptor
  // and its shapes may live in the same block or separate ones.
  const store = new Store();
  for (const b of blocks.filter(b => b.label === 'turtle' || b.label === 'shacl')) {
    try {
      store.addQuads(new N3Parser().parse(blockPayload(b)));
    } catch {
      // A block that doesn't parse as Turtle is skipped, not fatal --
      // mirrors the core parser contract for unrecognised content.
    }
  }

  const prefixes = {};
  for (const q of store.getQuads(null, sh('declare'), null, null)) {
    const declNode = q.object;
    const prefixTerm = store.getObjects(declNode, sh('prefix'), null)[0];
    const nsTerm     = store.getObjects(declNode, sh('namespace'), null)[0];
    if (prefixTerm && nsTerm) prefixes[prefixTerm.value] = nsTerm.value;
  }

  // Shapes to union for validation: only blocks labelled `shacl`. A profile
  // descriptor's own PROF metadata (labelled `turtle`) is not a constraint
  // and must not be handed to a SHACL engine as one.
  const shapesText = blocks
    .filter(b => b.label === 'shacl')
    .map(b => blockPayload(b))
    .join('\n\n');

  return {
    iri,
    ok: true,
    source,
    title: String(frontmatter.title ?? iri),
    version: frontmatter.version == null ? null : String(frontmatter.version),
    prefixes,
    shapesText,
  };
}

/**
 * Resolve every profile IRI in `iris`, in order. Never throws for an
 * individual unresolvable profile -- see module doc.
 * @param {string[]} iris
 * @param {{ offline?: boolean }} [opts]
 * @returns {Promise<Array<Awaited<ReturnType<typeof resolveProfile>>>>}
 */
export async function resolveProfiles(iris, opts = {}) {
  const results = [];
  for (const iri of iris ?? []) {
    results.push(await resolveProfile(iri, opts));
  }
  return results;
}

// ─── Copies ──────────────────────────────────────────────────────────────────

/** The checksum of a profile's shapes, whatever the line endings. */
export const shapesChecksum = text => createHash('sha256').update(text.replace(/\r\n?/g, '\n')).digest('hex');

/** Whether a block holds a copy of a profile's shapes, which is not data and not the DataBook's own. */
export const isProfileCopy = block => block.label === 'shacl' && !!block.all_meta?.profile;

/**
 * @typedef {object} ProfileCopy
 * @property {string} iri            The profile it was taken from
 * @property {string|null} id        The id of its block
 * @property {string|null} version   The version the profile had then
 * @property {string} title
 * @property {string} shapesText
 * @property {boolean} edited        The text is not the one its checksum is for
 */

/**
 * The copies of profiles' shapes that a DataBook holds: its `shacl` blocks with a
 * `databook:profile` annotation.
 * @param {{ label: string, id: string|null, quoted?: boolean, meta: object, directives: object, text: string }[]} blocks
 * @returns {ProfileCopy[]}
 */
const copiesIn = blocks => blocks.filter(b => b.label === 'shacl' && b.meta.profile && !b.quoted).map(b => ({
  iri: b.meta.profile,
  id: b.id ?? null,
  version: b.directives.version ?? null,
  title: b.meta.label ?? b.meta.profile,
  shapesText: b.text,
  edited: b.meta.sha256 !== shapesChecksum(b.text),
}));

/** The copies among the blocks that lib/parser.js reads. */
export const profileCopies = blocks => copiesIn(blocks.map(b => ({
  label: b.label, id: b.id, quoted: b.quoted, meta: b.all_meta, directives: b.directives, text: blockPayload(b),
})));

/** The copies among the blocks of a document that lib/core/document.js reads. */
export const documentCopies = blocks => copiesIn(blocks.map(b => ({
  label: b.lang.toLowerCase(), id: b.id, meta: b.meta, directives: b.directives, text: b.source,
})));

/**
 * What a profile gives a DataBook that may hold a copy of its shapes.
 *
 * A copy is a pinned one: it is used in place of the profile until it is updated, with
 * a warning when the profile is at hand and has other shapes by now. A copy that was
 * edited is not what its profile says, so it is never used.
 *
 * @param {Awaited<ReturnType<typeof resolveProfile>>} profile  As it is now, or why it can't be read
 * @param {ProfileCopy} [copy]
 * @returns {{ profile: object, warnings: string[] }}  `profile.copy` is 'current', 'behind',
 *          'unchecked' or 'edited' when there is a copy
 */
export function withCopy(profile, copy) {
  if (!copy) return { profile, warnings: [] };
  const where = `the copy of profile <${copy.iri}> in block '${copy.id ?? '(unnamed)'}'`;
  if (copy.edited) {
    return {
      profile: { ...profile, copy: 'edited', block: copy.id },
      warnings: [`W_PROFILE_COPY_EDITED: ${where} is not the text that its checksum is for, so it is not used`
        + (profile.ok ? '. The profile itself is' : '')],
    };
  }
  const pinned = {
    iri: copy.iri, ok: true, source: 'copy', title: copy.title, version: copy.version, shapesText: copy.shapesText,
    // Only the profile itself says which prefixes it registers.
    prefixes: profile.ok ? profile.prefixes : null, block: copy.id,
  };
  if (!profile.ok) return { profile: { ...pinned, copy: 'unchecked' }, warnings: [] };
  if (shapesChecksum(profile.shapesText) === shapesChecksum(copy.shapesText)) {
    return { profile: { ...pinned, copy: 'current' }, warnings: [] };
  }
  const then = copy.version ?? 'no version', now = profile.version ?? 'no version';
  return {
    profile: { ...pinned, copy: 'behind' },
    warnings: [`W_PROFILE_COPY_BEHIND: ${where} is used, but the profile's shapes have changed since `
      + `(${then === now ? `still ${now}` : `${then}, now ${now}`}). databook profile --update takes them over`],
  };
}

/**
 * Resolve the profiles that a DataBook declares, with the copies it holds.
 * @param {string[]} iris
 * @param {ProfileCopy[]} copies
 * @param {{ offline?: boolean }} [opts]
 * @returns {Promise<{ profiles: object[], warnings: string[] }>}
 */
export async function resolveWithCopies(iris, copies, opts = {}) {
  const found = (await resolveProfiles(iris, opts)).map(p => withCopy(p, copies.find(c => c.iri === p.iri)));
  return { profiles: found.map(f => f.profile), warnings: found.flatMap(f => f.warnings) };
}

/**
 * The header fields for a DataBook, with those of the profiles it declares and of its
 * own shapes. Only validation reads a profile from the web unasked, so without `fetch`
 * a profile that does not ship with this package, and that the DataBook holds no copy
 * of, gives a warning.
 * @param {object} frontmatter
 * @param {string[]} own  The text of its live `shacl` blocks
 * @param {{ fetch?: boolean, copies?: ProfileCopy[], warn?: (message: string) => void }} [opts]
 * @returns {Promise<import('./core/header.js').HeaderFields>}
 */
export async function headerFieldsOf(frontmatter, own, { fetch = false, copies = [], warn = () => {} } = {}) {
  const declared = [frontmatter.profiles ?? []].flat().map(String);
  const { profiles, warnings: aboutCopies } = await resolveWithCopies(declared, copies, { offline: !fetch });
  aboutCopies.forEach(warn);
  for (const p of profiles.filter(p => !p.ok)) {
    warn(`profile <${p.iri}> ${fetch ? `could not be read (${p.reason})` : 'is not one that comes with DataBook'}, `
      + `so any header fields it adds are left out${fetch ? '' : '. --fetch-profiles reads it from its address'}`);
  }
  const { fields, warnings } = headerFieldsFor(profiles, own);
  warnings.forEach(warn);
  return fields;
}

/**
 * Given a DataBook's parsed blocks and a set of resolved (ok) profiles,
 * find every profile-prefixed comment-key (a `block.all_meta` key of the
 * form `prefix:key`, as produced by the generalised parser -- see
 * lib/parser.js's PREFIXED_META_RE) whose prefix is not registered by any
 * resolved profile. Returns one warning string per offending key, not
 * fatal -- the spec's own contract for an unrecognised prefix is to
 * ignore it, not reject the document.
 * @param {import('./parser.js').Block[]} blocks
 * @param {Array<{ok:boolean, prefixes?:Record<string,string>}>} resolvedProfiles
 * @returns {string[]}
 */
export function findUnregisteredPrefixes(blocks, resolvedProfiles) {
  // A copy has a profile's shapes and not its prefixes, so there is nothing to go by.
  if (resolvedProfiles.some(p => p.ok && p.prefixes === null)) return [];
  const known = new Set();
  for (const p of resolvedProfiles) {
    if (p.ok) for (const prefix of Object.keys(p.prefixes ?? {})) known.add(prefix);
  }

  const warnings = [];
  for (const b of blocks) {
    for (const key of Object.keys(b.all_meta ?? {})) {
      const colon = key.indexOf(':');
      if (colon <= 0) continue;  // core (databook:) keys are stored bare, no colon
      const prefix = key.slice(0, colon);
      if (!known.has(prefix)) {
        warnings.push(
          `block '${b.id ?? '(unnamed)'}': comment key '${key}' uses prefix '${prefix}:', ` +
          `which no declared profile registers`
        );
      }
    }
  }
  return warnings;
}
