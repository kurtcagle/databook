/**
 * commands/profile.js — databook profile
 *
 *   databook profile notes.databook.md            the shapes its header has to follow, and whose they are
 *   databook profile https://example.org/p        the shapes of one profile
 *   databook profile notes.databook.md --include  put a copy of its profiles' shapes in it
 *   databook profile notes.databook.md --update   bring those copies up to date
 *
 * A profile is the authority on its own shapes. A copy is a pinned one, which works
 * without the network: lib/profiles.js says when it is used. Nothing here writes to a
 * profile's own address.
 */

import { readFileSync } from 'fs';
import { Parser as N3Parser, Store } from 'n3';
import { HEADER_FIELDS, readAnnotations } from '../lib/core/header.js';
import { atomicWriteEncoded, resolveEncoding, writeOutput } from '../lib/encoding.js';
import { failure } from '../lib/failure.js';
import { blockPayload, documentLines, liveShapes, matchLineEndings, parseDataBook } from '../lib/parser.js';
import { isProfileCopy, profileCopies, profileFrom, resolveProfile, shapesChecksum, withCopy } from '../lib/profiles.js';
import { frontmatterToTurtle, getBundledShapesText, headerFieldsFor } from '../lib/reify.js';
import { runShacl, shaclEngine } from '../lib/shacl.js';
import { renderBlock, replaceBlock } from '../lib/writer.js';

const SH = 'http://www.w3.org/ns/shacl#';
const FORMATS = ['turtle', 'json'];
const READ_FROM = { bundled: 'package', network: 'address', file: 'file', copy: 'copy' };

export async function runProfile(source, opts) {
  const enc = resolveEncoding(opts.encoding);
  if (!FORMATS.includes(opts.format)) throw failure(`unknown format '${opts.format}'. Valid formats: ${FORMATS.join(', ')}`);
  if (opts.include && opts.update) throw failure('--include and --update are mutually exclusive');
  const changes = opts.include || opts.update;
  const say = opts.quiet ? () => {} : message => process.stderr.write(`${message}\n`);
  const warn = message => say(`warn: ${message}`);

  const files = opts.profileFile.map(name => {
    const text = readText(name, 'profile file'), id = parseDataBook(text, null)?.frontmatter.id;
    if (!id) throw failure(`${name} is not a DataBook with an id, so it can't be a profile`);
    return [String(id), profileFrom(text, String(id), 'file')];
  });
  const known = new Map(files);
  const find = async iri => {
    if (!known.has(iri)) known.set(iri, await resolveProfile(iri, { offline: opts.offlineProfiles }));
    return known.get(iri);
  };

  if (/^https?:\/\//.test(source)) {
    if (changes) throw failure(`${opts.include ? '--include' : '--update'} needs a DataBook file. A profile is never written to its address`);
    const profile = await find(source);
    if (!profile.ok) throw failure(`profile <${source}> could not be read (${profile.reason})`, 1);
    return show(null, [profile], [], { core: false });
  }

  const raw = readText(source, 'file');
  const book = parseDataBook(raw, source);
  if (!book) throw failure(`no DataBook frontmatter found in: ${source}`);
  const declared = [book.frontmatter.profiles ?? []].flat().map(String);
  for (const iri of opts.profile) {
    if (!declared.includes(iri)) throw failure(`profile <${iri}> is not among the profiles that ${source} declares. Add it to \`profiles\` in the header first`);
  }
  const chosen = declared.filter((iri, i) => declared.indexOf(iri) === i && (!opts.profile.length || opts.profile.includes(iri)));
  const copies = profileCopies(book.blocks);
  const copyOf = iri => copies.find(c => c.iri === iri);

  if (!changes) {
    const profiles = [];
    for (const iri of chosen) {
      const { profile, warnings } = withCopy(await find(iri), copyOf(iri));
      warnings.forEach(warn);
      profiles.push(profile);
    }
    const own = opts.profile.length ? [] : book.blocks.filter(b => liveShapes([b]).length)
      .map(b => ({ id: b.id, title: b.all_meta.label ?? null, text: blockPayload(b) }));
    return show(book.frontmatter.id, profiles, own, { core: opts.core && !opts.profile.length });
  }

  let failed = false;
  const problem = message => { warn(message); failed = true; };
  const text = await (opts.include ? include() : update());
  if (opts.dryRun) writeOutput(null, text, enc);
  else if (text !== raw || opts.output) {
    const target = opts.output ?? source;
    atomicWriteEncoded(target, text, enc);
    if (target !== '-') say(`info: wrote ${target}`);
  }
  if (failed) process.exitCode = 1;

  // ─── Show ──────────────────────────────────────────────────────────────────

  function show(id, profiles, own, { core }) {
    const { sources, fields, warnings } = contractOf(profiles, own);
    warnings.forEach(warn);
    for (const p of profiles.filter(p => !p.ok)) warn(`profile <${p.iri}> could not be read (${p.reason})`);
    const kept = sources.filter(s => core || s.origin !== 'core');
    const output = opts.format === 'json'
      ? `${JSON.stringify({ id: id ?? null, sources: kept.map(({ text, ...rest }) => rest), fields: fields.filter(f => core || f.origin !== 'core') }, null, 2)}\n`
      : kept.filter(s => !s.problem).map(asTurtle).join('\n');
    writeOutput(opts.output, output, enc);
    if (profiles.some(p => !p.ok)) process.exitCode = 1;
  }

  // ─── Include and update ────────────────────────────────────────────────────

  async function include() {
    let lines = raw;
    const taken = new Set(book.blocks.map(b => b.id));
    if (!chosen.length) say(`info: ${source} declares no profiles`);
    for (const iri of chosen) {
      const copy = copyOf(iri);
      if (copy) { say(`info: profile <${iri}> has a copy already, in block '${copy.id ?? '(unnamed)'}'. --update brings it up to date`); continue; }
      const profile = await find(iri);
      if (!profile.ok) { problem(`profile <${iri}> could not be read (${profile.reason}), so it was not copied`); continue; }
      if (!profile.shapesText.trim()) { say(`info: profile <${iri}> has no shapes, so there is nothing to copy`); continue; }
      const blockId = freeId(iri, taken);
      taken.add(blockId);
      const block = renderBlock({
        id: blockId, label: 'shacl', content: profile.shapesText,
        meta: { label: profile.title.replaceAll('-->', '->'), profile: iri, sha256: shapesChecksum(profile.shapesText) },
        directives: { mode: 'reference', version: oneWord(profile.version) },
      });
      lines = matchLineEndings(`${documentLines(lines).join('\n').trimEnd()}\n\n${block}\n`, raw);
      say(`info: block '${blockId}' has a copy of the shapes of profile <${iri}>, ${versionOf(profile)}`);
    }
    return lines;
  }

  async function update() {
    const replaced = [];
    if (!copies.length) say(`info: ${source} has no copies of profiles' shapes. --include puts them in`);
    for (const copy of copies.filter(c => !opts.profile.length || opts.profile.includes(c.iri))) {
      const where = `the copy of profile <${copy.iri}> in block '${copy.id ?? '(unnamed)'}'`;
      if (!declared.includes(copy.iri)) { problem(`${where} is left alone, because the header doesn't declare that profile`); continue; }
      const profile = await find(copy.iri);
      if (!profile.ok) { problem(`${where} is left alone, because the profile could not be read (${profile.reason})`); continue; }
      if (!profile.shapesText.trim()) { problem(`${where} is left alone, because the profile has no shapes now. \`databook drop\` removes the block`); continue; }
      const same = shapesChecksum(copy.shapesText) === shapesChecksum(profile.shapesText);
      if (same && !copy.edited && copy.version === oneWord(profile.version)) { say(`info: ${where} is up to date, ${versionOf(profile)}`); continue; }
      if (copy.edited && !same && !opts.force) {
        problem(`W_PROFILE_COPY_EDITED: ${where} is not the text that its checksum is for, so it is left alone. --force puts the profile's own text in its place`);
        continue;
      }
      say(`info: ${where} changes, from ${versionOf(copy)} to ${versionOf(profile)}`);
      changedLines(copy.shapesText, profile.shapesText).forEach(line => say(line));
      replaced.push({ copy, profile });
    }
    if (!replaced.length) return raw;

    if (opts.check) {
      const engine = shaclEngine();
      if (!engine) warn('there is no SHACL engine here, so the header was not checked against the new shapes');
      else {
        const wrong = await violations(new Map(replaced.map(r => [r.copy.iri, r.profile])), engine);
        const before = wrong.length ? await violations(new Map(), engine) : [];
        const more = wrong.filter(line => !before.includes(line));
        if (!wrong.length) say('info: the header passes with the new shapes');
        else if (!more.length) say('info: the header does not pass, but the new shapes find nothing that the old ones did not');
        else {
          warn(`W_PROFILE_HEADER_FAILS: the header does not pass with the new shapes${
            opts.force ? '' : ', so nothing was changed. --force takes them over all the same'}`);
          more.forEach(line => say(`  ${line}`));
          if (!opts.force) { failed = true; return raw; }
        }
      }
    }

    let lines = documentLines(raw);
    const held = book.blocks.filter(b => isProfileCopy(b) && !b.quoted);
    // From the last to the first, so that the line numbers stay right.
    for (const { copy, profile } of replaced.reverse()) {
      const block = held[copies.indexOf(copy)];
      lines = replaceBlock(lines, block, {
        content: profile.shapesText,
        meta: { ...block.all_meta, sha256: shapesChecksum(profile.shapesText) },
        directives: { ...block.directives, version: oneWord(profile.version) },
      });
    }
    return matchLineEndings(lines.join('\n'), raw);

    /** What is wrong with the header, with these profiles' shapes in place of their copies. */
    async function violations(newer, engine) {
      const profiles = [];
      for (const iri of declared) {
        profiles.push(newer.get(iri) ?? withCopy(await find(iri), copyOf(iri)).profile);
      }
      const { fields, shapes } = headerFieldsFor(profiles, liveShapes(book.blocks));
      const report = runShacl(frontmatterToTurtle(book.frontmatter, source, fields), [getBundledShapesText(), ...shapes].join('\n\n'), engine);
      return violationsIn(report);
    }
  }
}

function readText(path, what) {
  try { return readFileSync(path, 'utf8'); } catch { throw failure(`${what} not found: ${path}`); }
}

const oneWord = version => (version && /^\S+$/.test(version) ? version : null);
const versionOf = ({ version }) => (version ? `version ${version}` : 'no version');

/** An id for a copy, from the end of the profile's IRI. */
function freeId(iri, taken) {
  const name = iri.replace(/[#/?]+$/, '').split(/[/#:]/).pop().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const id = name ? `profile-${name}` : 'profile';
  let free = id;
  for (let n = 2; taken.has(free); n++) free = `${id}-${n}`;
  return free;
}

/** The messages of a SHACL report's violations, each with the header field it is about. */
function violationsIn(report) {
  const store = new Store(new N3Parser().parse(report));
  const one = (at, term) => store.getObjects(at, SH + term, null)[0]?.value;
  const lines = store.getSubjects(`${SH}resultSeverity`, `${SH}Violation`, null)
    .map(at => `${one(at, 'resultPath') ?? one(at, 'focusNode')}: ${one(at, 'resultMessage') ?? one(at, 'sourceConstraintComponent')}`);
  return [...new Set(lines)].sort();
}

/** The lines that differ, with `- ` for one that goes and `+ ` for one that comes. */
export function changedLines(before, after) {
  const a = before.split(/\r\n?|\n/), b = after.split(/\r\n?|\n/);
  while (a.length && b.length && a[0] === b[0]) { a.shift(); b.shift(); }
  while (a.length && b.length && a.at(-1) === b.at(-1)) { a.pop(); b.pop(); }
  // common[i][j] is how many lines a from i and b from j have in common, in order.
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const out = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; }
    else if (j === b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) out.push(`- ${a[i++]}`);
    else out.push(`+ ${b[j++]}`);
  }
  return out;
}

/**
 * The shapes a header has to follow and the fields they name, each with its origin:
 * `core`, a profile's IRI, or `#` and the id of the DataBook's own block.
 */
function contractOf(profiles, own) {
  const core = getBundledShapesText(), quads = new N3Parser().parse(core);
  const version = quads.find(q => q.predicate.value === 'http://www.w3.org/2002/07/owl#versionInfo').object.value;
  const sources = [{
    origin: 'core', iri: HEADER_FIELDS.namespace, title: 'DataBook header', version, read_from: 'package', block: null, copy: null, problem: null, text: core,
  }];
  const described = (keys, origin, quads) => {
    const about = readAnnotations(quads);
    return keys.map(f => {
      const { description = null, intent = [], agentInstruction = [] } = about.get(f.key) ?? {};
      return {
        key: f.key, predicate: f.path, kind: f.node ? 'mapping' : f.iri ? 'iri' : f.either ? 'iri or text' : 'text',
        datatype: f.datatype ?? null, origin, description, intent, agent_instruction: agentInstruction,
      };
    });
  };
  const warnings = [], fields = described(HEADER_FIELDS.fields, 'core', quads);
  let all = HEADER_FIELDS;
  const extend = (text, origin, name) => {
    let quads;
    try { quads = new N3Parser().parse(text); } catch { return null; }
    const more = all.with(quads, name);
    all = more.fields;
    warnings.push(...more.warnings);
    fields.push(...described(all.fields.filter(f => more.added.includes(f.key)), origin, quads));
    return more.added;
  };
  for (const p of profiles) {
    sources.push({
      origin: p.iri, iri: p.iri, title: p.title ?? null, version: p.version ?? null, read_from: p.ok ? READ_FROM[p.source] : null,
      block: p.block ?? null, copy: p.copy ?? null, problem: p.ok ? null : p.reason, text: p.shapesText ?? '',
    });
    if (p.ok && p.shapesText && !extend(p.shapesText, p.iri, `profile <${p.iri}>`)) warnings.push(`the shapes of profile <${p.iri}> are not valid Turtle`);
  }
  for (const { id, title, text } of own) {
    const origin = `#${id ?? ''}`;
    // A block that names no header field has shapes for the document's data, and is not for here.
    if (!extend(text, origin, "the DataBook's own shapes")?.length) continue;
    sources.push({ origin, iri: null, title, version: null, read_from: 'databook', block: id, copy: null, problem: null, text });
  }
  return { sources, fields, warnings };
}

/** One part of the shapes, under a comment that says whose it is. */
function asTurtle({ origin, iri, title, version, read_from: from, block, copy, text }) {
  const where = {
    package: 'from this package', address: 'from its address', file: 'from a file given here',
    copy: `from the copy in block '${block ?? '(unnamed)'}'${copy === 'behind' ? ', which is behind' : ''}`,
  }[from];
  const what = origin === 'core' ? 'Core shapes of the DataBook header' : `Profile "${title}"`;
  const heading = from === 'databook'
    ? `The DataBook's own shapes, from block '${block ?? '(unnamed)'}'`
    : `${what}, ${versionOf({ version })}, ${where}: ${iri}`;
  return `# ==== ${heading.replace(/\s+/g, ' ')} ====\n\n${text.trim() ? text.trimEnd() : '# It has no shapes.'}\n`;
}
