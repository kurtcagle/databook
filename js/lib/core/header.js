/**
 * lib/core/header.js — the header's fields as RDF, by the shapes that name them.
 *
 * A property shape says which YAML key it is for with sh:codeIdentifier, as a path
 * (`graph.named_graph`, `process.inputs[].role`), and which predicate the value gets
 * with sh:path. So the mapping is read from shapes: the core ones, and any that a
 * profile or the DataBook itself adds.
 *
 * Shapes come in as RDF/JS quads, so this module needs no parser. The core ones are
 * built in, from schema/holon-databook-header.shacl.ttl.
 */

import { fragment } from './document.js';
import CORE from './header-core.js';

const SH   = 'http://www.w3.org/ns/shacl#';
const RDF  = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const XSD  = 'http://www.w3.org/2001/XMLSchema#';

/**
 * @typedef {object} HeaderField
 * @property {string} key             The YAML path. Right after reading, what sh:codeIdentifier has: a path, or a plain name
 * @property {string} [path]          The predicate. Left out when sh:path is not one predicate
 * @property {string} [node]          The shape of the mapping under the key, when it holds one
 * @property {string} [datatype]
 * @property {true} [iri]             The value is always an IRI
 * @property {true} [either]          The value is an IRI when it looks like one, and else text
 * @property {true} [many]            A mapping that the shape allows more than once
 * @property {{ description: string|null, intent: string[], agentInstruction: string[] }} [about]
 *           What the shape says for people and agents. None of it affects validation
 */

/**
 * What a shapes graph says about header fields.
 *
 * @param {Iterable} quads  RDF/JS quads
 * @returns {{ fields: HeaderField[], nodes: Record<string, string[]>, inside: Record<string, HeaderField[]>,
 *             prefixes: Record<string, string>, types: Record<string, string> }}
 *          `nodes` has the target classes of each node shape, and `inside` its fields
 */
export function readShapes(quads) {
  const subjects = new Map();
  const name = t => (t.termType === 'BlankNode' ? `_:${t.value}` : t.value);
  for (const q of quads) {
    const at = name(q.subject);
    if (!subjects.has(at)) subjects.set(at, new Map());
    const found = subjects.get(at);
    if (!found.has(q.predicate.value)) found.set(q.predicate.value, []);
    found.get(q.predicate.value).push(q.object);
  }
  const all = (at, predicate) => subjects.get(at)?.get(predicate) ?? [];
  const one = (at, predicate) => all(at, predicate)[0];

  const fields = [], byShape = new Map(), prefixes = {}, nodes = {}, inside = {}, types = {};
  for (const [at, found] of subjects) {
    for (const declared of found.get(`${SH}declare`) ?? []) {
      const [prefix, namespace] = ['prefix', 'namespace'].map(k => one(name(declared), SH + k)?.value);
      if (prefix != null && namespace != null) prefixes[prefix] = namespace;
    }
    for (const key of found.get(`${SH}codeIdentifier`) ?? []) {
      const path = one(at, `${SH}path`), node = one(at, `${SH}node`);
      const datatype = one(at, `${SH}datatype`)?.value, kind = one(at, `${SH}nodeKind`)?.value;
      const field = { key: key.value };
      if (path?.termType === 'NamedNode') field.path = path.value;
      if (node) field.node = name(node);
      if (datatype) field.datatype = datatype;
      if (kind === `${SH}IRI` || (!kind && !datatype && one(at, `${SH}class`))) field.iri = true;
      if (kind === `${SH}IRIOrLiteral` || one(at, `${SH}or`)) field.either = true;
      if (node && !key.value.endsWith('[]') && one(at, `${SH}maxCount`)?.value !== '1') field.many = true;
      const [description, intent, agentInstruction] = ['description', 'intent', 'agentInstruction'].map(k => all(at, SH + k).map(o => o.value));
      field.about = { description: description[0] ?? null, intent, agentInstruction };
      fields.push(field);
      byShape.set(at, [...(byShape.get(at) ?? []), field]);
    }
  }
  for (const at of subjects.keys()) {
    const classes = all(at, `${SH}targetClass`).map(t => t.value);
    const own = all(at, `${SH}property`).flatMap(p => byShape.get(name(p)) ?? []);
    if (classes.length || own.length) [nodes[at], inside[at]] = [classes, own];
    for (const token of all(at, `${prefixes.databook}typeToken`)) types[token.value] = at;
  }
  return { fields, nodes, inside, prefixes, types };
}

const TRUE = /^(?:true|yes|on|y|1)$/i, FALSE = /^(?:false|no|off|n|0)$/i;
const isMapping = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
const bare = key => key.replaceAll('[]', '');
/** More fields than this from one shapes graph are not meant. Shapes that lead to each other can name any number. */
const MOST = 1000;

/** One value for a field, as `{ iri }` or `{ text, datatype }`. A null datatype is a plain string. */
function valueOf(value, field) {
  const text = value instanceof Date ? value.toISOString().slice(0, field.datatype === `${XSD}date` ? 10 : undefined) : String(value);
  if (field.iri || (field.either && /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text))) return { iri: text };
  const plain = { text, datatype: null };
  switch (field.either ? undefined : field.datatype) {
    case undefined: case `${XSD}string`: case `${RDF}langString`: return plain;
    case `${XSD}integer`: {
      const number = /^\s*([-+]?\d+)/.exec(text);
      return number ? { text: String(BigInt(number[1].replace(/^\+/, ''))), datatype: field.datatype } : plain;
    }
    case `${XSD}boolean`:
      return TRUE.test(text) ? { text: 'true', datatype: field.datatype }
        : FALSE.test(text) ? { text: 'false', datatype: field.datatype } : plain;
    default: return { text, datatype: field.datatype };
  }
}

/** Which header fields there are, and the predicate of each. */
export class HeaderFields {
  /**
   * @param {ReturnType<typeof readShapes>} [shapes]  The core shapes by default. For `with`
   *        there can also be `places`: the fields that each shape is for, '' for the whole header
   */
  constructor({ fields, nodes, prefixes, types, inside = {}, places } = CORE) {
    Object.assign(this, { fields, nodes, types, inside, namespace: prefixes.databook });
    this.places = places ?? {};
    if (places) return;
    const headers = new Set(Object.values(types));
    for (const at of Object.keys(nodes)) {
      this.places[at] = nodes[at].some(c => headers.has(c)) ? [''] : fields.filter(f => f.node === at).map(f => bare(f.key));
    }
  }

  /**
   * These fields and the ones that more shapes name.
   *
   * A property shape counts when its node shape is for the header or a part of it: it
   * targets databook:DataBookHeader or another class the header has, or it adds to a
   * shape that is here already, or a field that counts points to it with sh:node. So
   * shapes for a document's data are not taken for the header's, whatever their
   * sh:codeIdentifier says. A field that is here already stays as it is.
   *
   * A sh:codeIdentifier with a dot is a whole path. One without is a name in the mapping
   * that its node shape is for, so it gives a field in each place that leads to that shape.
   * A shape inside itself is not followed again, or the fields would never end.
   *
   * @param {Iterable} quads    RDF/JS quads
   * @param {string} [source]   What to call these shapes in a warning
   * @returns {{ fields: HeaderFields, added: string[], warnings: string[] }}
   */
  with(quads, source = 'the shapes') {
    const more = readShapes(quads);
    const nodes = { ...this.nodes }, fields = [...this.fields], added = [], warnings = [];
    const inside = { ...this.inside }, places = { ...this.places }, nowhere = [], done = new Set(), queue = [];
    const byKey = new Map(fields.map(f => [bare(f.key), f]));
    const visit = (at, place, list) => {
      if (place !== null) places[at] = [...(places[at] ?? []), ...(places[at]?.includes(place) ? [] : [place])];
      queue.push({ at, place, list });
    };
    const headers = new Set(Object.values(this.types));
    for (const at of Object.keys(more.nodes)) {
      const alike = Object.keys(this.nodes).filter(n => n === at || this.nodes[n].some(c => more.nodes[at].includes(c)));
      const root = more.nodes[at].some(c => headers.has(c));
      if (!alike.length && !root) continue;
      const found = [...new Set([...(root ? [''] : []), ...alike.flatMap(n => this.places[n] ?? [])])];
      for (const place of found.length ? found : [null]) visit(at, place, more.inside[at]);
    }
    for (const { at, place, list } of queue) {
      const first = !done.has(at), holder = place ? `${byKey.get(place).key}.` : '';
      done.add(at);
      if (at in more.nodes) nodes[at] ??= more.nodes[at];
      for (const named of list) {
        const plain = !named.key.includes('.');
        if (plain && place === null) nowhere.push([at, named.key]);
        if (plain ? place === null : !first) continue;
        const field = plain ? { ...named, key: holder + named.key } : named, here = byKey.get(bare(field.key));
        if (here) {
          if (here.path !== field.path) {
            warnings.push(`W_HEADER_SHAPE_CLASH: ${source} would give the header field ${field.key} the predicate `
              + `${field.path ?? '(a path of several)'}, but it has ${here.path} already, which stays`);
          }
        } else if (!field.path) {
          warnings.push(`W_HEADER_SHAPE_PATH: the header field ${field.key} has an sh:path in ${source} that is not one predicate`);
        } else if (added.length === MOST) {
          warnings.push(`W_HEADER_SHAPE_MANY: ${source} would add more than ${MOST} header fields, so the rest are left out`);
          queue.length = 0;
          break;
        } else {
          byKey.set(bare(field.key), field);
          fields.push(field);
          added.push(field.key);
        }
        const { node } = field, key = bare(field.key);
        if (!node || !(node in more.nodes || node in this.nodes)) continue;
        if (!byKey.has(key)) {
          if (node in more.nodes && !queue.some(q => q.at === node)) visit(node, null, more.inside[node]);
          continue;
        }
        if (places[node]?.some(p => !p || `${key}.`.startsWith(`${p}.`))) continue;
        visit(node, key, [...(this.inside[node] ?? []), ...(more.inside[node] ?? [])]);
      }
    }
    for (const at of done) inside[at] = [...(inside[at] ?? []), ...(more.inside[at] ?? []).filter(f => !f.key.includes('.'))];
    for (const [at, name] of nowhere) {
      if (places[at]?.length) continue;
      warnings.push(`W_HEADER_SHAPE_NAME: no usable header field leads to the shape with the plain name ${name} in ${source}, `
        + 'so there is no telling where it belongs. Give the whole path, or lead to the shape with sh:node');
    }
    return {
      fields: new HeaderFields({ fields, nodes, inside, places, types: this.types, prefixes: { databook: this.namespace } }), added, warnings,
    };
  }

  /**
   * What a header says, one triple for each value.
   *
   * @param {object} header     The parsed YAML
   * @param {string} subject    The IRI of the document
   * @param {(iri: string) => boolean} [taken]  IRIs that parts of the header must not use
   * @returns {{ facts: {subject: string, predicate: string, value: {iri: string}|{text: string, datatype: string|null}, key: string}[],
   *             undescribed: string[] }}  `undescribed` has the fields that hold something no shape describes
   */
  describe(header, subject, taken = () => false) {
    const facts = [], undescribed = new Set();
    const add = (s, predicate, value, key) => facts.push({ subject: s, predicate, value, key });
    const known = Object.hasOwn(this.types, String(header.type));
    add(subject, `${RDF}type`, { iri: known ? this.types[header.type] : `${this.namespace}DataBookHeader` }, 'type');

    const walk = (at, holder, parent) => {
      const names = new Set(), holding = bare(parent);
      for (const field of this.fields) {
        const path = bare(field.key);
        if (!path.startsWith(holding)) continue;
        const name = path.slice(holding.length);
        if (!name || name.includes('.')) continue;
        names.add(name);
        if (field.key === 'type' || !Object.hasOwn(holder, name)) continue;
        const value = holder[name];
        const repeats = field.key.endsWith('[]') || (field.many && Array.isArray(value));
        (Array.isArray(value) ? value : [value]).forEach((item, i) => {
          if (item === null || item === undefined || item === '') return;
          if (!field.node) {
            if (typeof item === 'object' && !(item instanceof Date)) undescribed.add(field.key);
            else add(at, field.path, valueOf(item, field), field.key);
            return;
          }
          // An IRI has at most one "#", so a part of a part goes on with "-".
          const joint = at.endsWith('#') ? '' : at.includes('#') ? '-' : '#';
          let part = `${at}${joint}${fragment(name)}${repeats || i ? `-${i}` : ''}`;
          while (taken(part)) part += '-header';
          add(at, field.path, { iri: part }, field.key);
          for (const c of this.nodes[field.node] ?? []) add(part, `${RDF}type`, { iri: c }, field.key);
          if (isMapping(item)) walk(part, item, `${field.key}.`);
          else undescribed.add(field.key);
        });
      }
      for (const [name, value] of Object.entries(holder)) {
        // `id` is the subject, and a key such as @context is for JSON-LD.
        if (names.has(name) || value === null || value === '' || (!parent && (name === 'id' || name.startsWith('@')))) continue;
        undescribed.add(parent + name);
      }
    };
    if (isMapping(header)) walk(subject, header, '');
    return { facts, undescribed: [...undescribed] };
  }
}

/** The core fields. */
export const HEADER_FIELDS = new HeaderFields();

/** The warning for `describe().undescribed`, in a list that is empty when there is nothing to say. */
export const undescribedWarning = keys => (keys.length
  ? [`W_HEADER_NO_SHAPE: no shape describes what ${keys.length === 1 ? 'this header field holds' : 'these header fields hold'}, `
    + `so ${keys.length === 1 ? 'it is' : 'they are'} not in the header's triples: ${keys.join(', ')}`]
  : []);
