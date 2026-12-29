/**
 * lib/sparql-text.js — what a query does, found from its words and not from
 * text inside strings, IRIs or comments.
 */

const ESCAPE = String.raw`\\(?:[tbnrf"'\\]|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})`;
const TOKEN = new RegExp([
  String.raw`"""(?:(?:"|"")?(?:[^"\\]|${ESCAPE}))*"""`, String.raw`'''(?:(?:'|'')?(?:[^'\\]|${ESCAPE}))*'''`,
  String.raw`"(?:[^"\\\n\r]|${ESCAPE})*"`, String.raw`'(?:[^'\\\n\r]|${ESCAPE})*'`,
  String.raw`<(?:[^<>"{}|^\x60\\\x00-\x20]|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*>`,
  String.raw`#[^\n\r]*`,
  String.raw`[?$][\p{L}\p{N}_]+|@[A-Za-z][\w-]*|(?:\p{L}(?:[\p{L}\p{N}_.-]*[\p{L}\p{N}_-])?)?:(?:[\p{L}\p{N}_:%.-]|\\.)*`,
  String.raw`(?<word>[A-Za-z_]\w*)`, String.raw`[^]`,
].join('|'), 'gu');

/** The bare words of a query in upper case. */
export const keywords = text => Array.from(text.matchAll(TOKEN), m => m.groups.word?.toUpperCase()).filter(Boolean);

const QUERIES = ['SELECT', 'CONSTRUCT', 'ASK', 'DESCRIBE'];
const UPDATES = ['INSERT', 'DELETE', 'LOAD', 'CLEAR', 'CREATE', 'DROP', 'COPY', 'MOVE', 'ADD', 'WITH'];

/** SELECT, CONSTRUCT, ASK or DESCRIBE, UPDATE for an update, or UNKNOWN. */
export function queryType(text) {
  const word = keywords(text).find(w => QUERIES.includes(w) || UPDATES.includes(w));
  return !word ? 'UNKNOWN' : QUERIES.includes(word) ? word : 'UPDATE';
}

/** Whether a query would call another server, also when the word is written with \uXXXX escapes. */
export function callsAService(text) {
  const decoded = text.replace(/\\u([0-9A-Fa-f]{4})|\\U([0-9A-Fa-f]{8})/g, (_, a, b) =>
    String.fromCodePoint(Math.min(parseInt(a ?? b, 16), 0x10ffff)));
  return [text, decoded].some(t => keywords(t).includes('SERVICE'));
}
