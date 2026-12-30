import { instance } from '@viz-js/viz';

let viz;
export async function draw(text) {
  return (await (viz ??= instance())).renderString(text, { format: 'svg' });
}
