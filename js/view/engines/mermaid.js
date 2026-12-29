import mermaid from 'mermaid';

let count = 0;
export async function draw(text) {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'default' });
  return (await mermaid.render(`drawing-${count++}`, text)).svg;
}
