/**
 * lib/index-record.js — the record that a dataset's index graph has for one
 * DataBook. push writes it, delete removes it, and `index` checks it.
 */

import { sparqlIri } from './pushed.js';

const PREFIXES = `PREFIX db:      <https://w3id.org/databook/ns#>
PREFIX dcterms: <http://purl.org/dc/terms/>
PREFIX xsd:     <http://www.w3.org/2001/XMLSchema#>
`;

const text = value => JSON.stringify(String(value)).replace(/\u007f/g, '\\u007F');
const day  = value => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** The update that writes a record in place of the one there is. */
export function upsertRecord(indexGraph, { id, title, type, version, created, description, path, namedGraph }) {
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const facts = [
    'a db:DataBook',
    `dcterms:title       ${text(title ?? '')}`,
    `dcterms:type        ${text(type ?? 'databook')}`,
    `dcterms:created     ${text(day(created ?? now))}^^xsd:date`,
    description && `dcterms:description ${text(description)}`,
    path        && `db:path             ${text(path)}`,
    namedGraph  && `db:namedGraph       ${sparqlIri(namedGraph)}`,
    `db:version          ${text(version ?? '1.0.0')}`,
    `db:indexedAt        "${now}"^^xsd:dateTime`,
  ].filter(Boolean);
  const subject = sparqlIri(id);
  return `${PREFIXES}
WITH ${sparqlIri(indexGraph)}
DELETE { ${subject} ?p ?o }
INSERT {
    ${subject}
        ${facts.join(' ;\n        ')} .
}
WHERE { OPTIONAL { ${subject} ?p ?o } }`;
}

/** The update that removes a record. */
export function removeRecord(indexGraph, id) {
  return `WITH ${sparqlIri(indexGraph)}
DELETE { ${sparqlIri(id)} ?p ?o }
WHERE  { ${sparqlIri(id)} ?p ?o }`;
}
