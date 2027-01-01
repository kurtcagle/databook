/**
 * lib/wrap.js — the DataBook that a command puts its result in.
 */

import crypto from 'crypto';
import yaml from 'js-yaml';
import { usesRdf12 } from './rdf12.js';
import { renderBlock, renderFrontmatter } from './writer.js';

export const AGENT = { name: 'databook-cli', iri: 'https://w3id.org/databook/cli', role: 'transformer' };

/** The label for a block with this content: `turtle12` for Turtle that an RDF 1.1 reader can't read. */
export const labelFor = (label, content) => (label === 'turtle' && usesRdf12(content) ? 'turtle12' : label);

/** What to put in `graph.rdf_version` for it. */
export const rdfVersion = (label, content) => {
  const type = { turtle: 'text/turtle', turtle12: 'text/turtle', trig: 'application/trig' }[label];
  return type && usesRdf12(content, type) ? '1.2' : '1.1';
};

/**
 * A DataBook with one block, and a header that says where it came from. The
 * author is the source document's first author, when it has one.
 *
 * @param {object} r
 * @param {string}   r.kind      - goes into the id: urn:databook:KIND:xxxxxxxx
 * @param {string}   r.title
 * @param {string}   r.command   - the command that made it
 * @param {object}   [r.sourceFm]  - frontmatter of the source document
 * @param {object[]} r.inputs    - for process.inputs
 * @param {string}   r.heading
 * @param {string[]} r.text      - lines of prose above the block
 * @param {{id: string, label: string, content: string}} r.block
 * @param {string}   [r.service] - address of the service that was called
 * @param {(id: string) => object} [r.extra] - more header fields
 */
export function wrapResult({ kind, title, command, sourceFm, inputs, heading, text, block, service, extra }) {
  const id   = `urn:databook:${kind}:${crypto.randomBytes(4).toString('hex')}`;
  const now  = new Date().toISOString();
  const first = [sourceFm?.author ?? []].flat()[0];
  const author = typeof first === 'string' ? { name: first }
    : first?.name ? { name: first.name, ...(first.iri && { iri: first.iri }) } : null;
  const header = {
    id, title,
    type: 'databook',
    version: '1.0.0',
    created: now.slice(0, 10),
    ...(author && { author: [{ ...author, role: 'orchestrator' }] }),
    ...extra?.(id),
    process: {
      transformer: `databook ${command}`,
      transformer_type: 'service',
      ...(service && { transformer_iri: service }),
      inputs,
      timestamp: now.replace(/\.\d+Z$/, 'Z'),
      agent: AGENT,
    },
  };
  return [
    renderFrontmatter(yaml.dump(header, { lineWidth: -1, quotingType: '"', noRefs: true })),
    '', `## ${heading}`, '', ...text, '',
    renderBlock({ ...block, label: labelFor(block.label, block.content), content: block.content.trimEnd() }), '',
  ].join('\n');
}
