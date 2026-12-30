import MarkdownIt from 'markdown-it';

/**
 * Prose as HTML. Markup in the prose is shown as text, apart from a few plain
 * tags, and comments are left out. Pictures from other places are links, since
 * the page loads nothing.
 */
const md = new MarkdownIt({ html: true, linkify: false, typographer: false });
const { escapeHtml } = md.utils;

const PLAIN = /^<\/?(?:br|sub|sup|kbd|mark|small|details|summary)\s*\/?>$/i;
const markup = html => html.replace(/<!--[^]*?-->/g, '').split(/(<[^<>]*>)/)
  .map(part => (PLAIN.test(part) ? part : escapeHtml(part))).join('');
md.renderer.rules.html_block  = (tokens, i) => markup(tokens[i].content);
md.renderer.rules.html_inline = (tokens, i) => markup(tokens[i].content);

md.renderer.rules.image = (tokens, i, options, env, self) => {
  const token = tokens[i], src = token.attrGet('src') ?? '';
  const alt   = self.renderInlineAsText(token.children, options, env);
  if (/^data:image\//i.test(src)) return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`;
  return `<a class="picture" href="${escapeHtml(src)}">Picture: ${escapeHtml(alt || src)}</a>`;
};

/** `slug` gives each heading its id. */
export function markdown(text, slug) {
  const tokens = md.parse(text, {});
  tokens.forEach((token, i) => {
    if (token.type === 'heading_open') token.attrSet('id', slug(tokens[i + 1].content));
    for (const child of token.children ?? []) {
      if (child.type !== 'link_open' || child.attrGet('href').startsWith('#')) continue;
      child.attrSet('target', '_blank');
      child.attrSet('rel', 'noopener noreferrer');
    }
  });
  return md.renderer.render(tokens, md.options, {});
}
