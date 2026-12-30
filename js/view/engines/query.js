import init from 'oxigraph/web.js';
import wasm from 'oxigraph/web_bg.wasm';
import { parse } from '../../lib/core/index.js';
import { checkQuery, loadDataset, runQueryOn } from '../../lib/dataset.js';

let ready, data;
/** Run a query on the document's own data, which is loaded once. */
export async function run(query, text, docIri) {
  const kind = checkQuery(query);
  await (ready ??= init({ module_or_path: wasm }));
  data ??= loadDataset(parse(text), docIri);
  const isTable = kind === 'SELECT' || kind === 'ASK';
  return { isTable, prefixes: data.prefixes, text: runQueryOn(data, query, docIri, isTable ? 'json' : 'turtle') };
}
