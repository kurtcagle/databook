/**
 * lib/writer.js — how the CLI writes blocks.
 *
 * Wraps lib/core/write.js with the one setting that comes from the
 * environment. DATABOOK_BLOCK_STYLE=inline writes ids inside the fence, for
 * exchanging files with a copy of the CLI from before 19 May 2026, which
 * cannot read them above it. HolonBridge cannot read them inside it, so leave
 * this unset otherwise.
 */

import { pathToFileURL } from 'url';
import * as core from './core/write.js';

export { renderFrontmatter } from './core/write.js';

let warned = false;

function options() {
  const style = process.env.DATABOOK_BLOCK_STYLE || 'above';
  if (core.BLOCK_STYLES.includes(style)) return { style };
  if (!warned) {
    warned = true;
    process.stderr.write(
      `warn: W_BLOCK_STYLE: DATABOOK_BLOCK_STYLE is '${style}'; expected ` +
      `${core.BLOCK_STYLES.join(' or ')}. Writing ids above the fence.\n`
    );
  }
  return { style: 'above' };
}

/** See renderBlock in lib/core/write.js. */
export function renderBlock(block) {
  return core.renderBlock(block, options());
}

/** See replaceBlock in lib/core/write.js. */
export function replaceBlock(lines, block, changes) {
  return core.replaceBlock(lines, block, changes, options());
}

/** A file: IRI for a path, with spaces and other reserved characters encoded. */
export function fileIri(path) {
  return pathToFileURL(path).href;
}
