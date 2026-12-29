import { h } from './dom.js';

const STRING = String.raw`(?<string>"""[^]*?"""|'''[^]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')`;
const NUMBER = String.raw`(?<number>\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)`;
const HASH   = String.raw`(?<comment>#.*)`;
const words  = list => `(?<keyword>\\b(?:${list.replaceAll(' ', '|')})\\b)`;
const rule   = (...parts) => new RegExp(parts.join('|'), 'gimu');

const RDF = rule(STRING, String.raw`(?<iri><[^<>"{}|^\x60\\\s]*>)`, HASH, String.raw`(?<variable>[?$][\p{L}\p{N}_]+)`,
  String.raw`(?<keyword>@[a-z][\w-]*|\b(?:prefix|base|version|graph|true|false|select|construct|describe|ask|where|from|named|optional|union|minus|filter|bind|values|service|distinct|reduced|order|group|having|limit|offset|by|asc|desc|as|in|not|exists|undef|insert|delete|data|load|clear|drop|create|with|using|into|count|sum|min|max|avg|sample|group_concat|a)\b(?![:.-]\w|:))`,
  String.raw`(?<name>(?:[\p{L}_][\p{L}\p{N}_.-]*)?:[\p{L}\p{N}_.%-]*)`, NUMBER);
const HASHED = rule(STRING, HASH, String.raw`(?<name>^\s*(?:- )?[\w.-]+(?=\s*[:=]))`,
  words('true false null None True False def class return if elif else for while in not and or import from with as try except lambda then fi do done function export echo'), NUMBER);
const C_LIKE = rule(STRING, String.raw`(?<comment>//.*|/\*[^]*?\*/)`,
  words('true false null undefined const let var function return if else for while of in new class extends import export from default async await try catch throw typeof this public private static void int struct type interface select where'), NUMBER);
const MARKUP = rule(String.raw`(?<comment><!--[^]*?-->)`, String.raw`(?<keyword></?[\w:-]+|/?>)`, STRING);

const FAMILIES = [
  [/^(turtle|turtle12|ttl|trig|n-triples|n-quads|shacl|shex|sparql|sparql-update|manifest)$/, RDF],
  [/^(yaml|yml|toml|python|py|bash|sh|shell|console|ruby|r|transformer-library|processor-registry)$/, HASHED],
  [/^(json|json-ld|jsonld|sparql-results|js|javascript|mjs|ts|typescript|java|c|cpp|csharp|go|rust|css|graphql|cypher|d2|dot|graphviz|mermaid)$/, C_LIKE],
  [/^(html|xml|svg|xslt|xsd|rdf-xml)$/, MARKUP],
];

/** Source text in a <pre>, coloured when the language is one of the above. */
export function source(text, lang) {
  const code = h('code'), pattern = FAMILIES.find(([names]) => names.test(lang))?.[1];
  let at = 0;
  // Colouring a very large block costs more than it helps.
  for (const m of pattern && text.length < 200_000 ? text.matchAll(pattern) : []) {
    if (!m[0]) continue;
    const kind = Object.keys(m.groups).find(name => m.groups[name] !== undefined);
    code.append(text.slice(at, m.index), h('span', { class: kind }, m[0]));
    at = m.index + m[0].length;
  }
  code.append(text.slice(at));
  return h('pre', { tabindex: '0' }, code);
}
