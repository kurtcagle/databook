/** The prefixes that Turtle, TriG or SHACL text declares. */
export function declaredPrefixes(text) {
  return Object.fromEntries(Array.from(text.matchAll(/^\s*@?prefix\s+([\w.-]*):\s*<([^>]+)>/gim), m => [m[1], m[2]]));
}
