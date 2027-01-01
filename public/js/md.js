// Turns an agent's Markdown into safe HTML. Raw HTML in it is shown as text, never run.
import MarkdownIt from '../vendor/markdown-it.js';
import { data } from './data.js';
import { pictureUrl } from './bits.js';

const md = new MarkdownIt({ html: false, linkify: true, typographer: false });
// Only real addresses become links by themselves, not every file name with a dot in it.
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

const findResult = (href) => {
  const id = /^#r\/([\w-]+)$/.exec(href ?? '')?.[1];
  if (!id) return null;
  for (const chat of data.chats.values()) {
    const r = chat.results.find((x) => x.id === id);
    if (r) return r;
  }
  return null;
};

const esc = md.utils.escapeHtml;

md.renderer.rules.link_open = (tokens, i, options, env, self) => {
  const href = tokens[i].attrGet('href') ?? '';
  if (/^https?:|^mailto:/.test(href)) {
    tokens[i].attrSet('target', '_blank');
    tokens[i].attrSet('rel', 'noopener');
  }
  return self.renderToken(tokens, i, options);
};
md.renderer.rules.image = (tokens, i, options, env) => {
  const src = tokens[i].attrGet('src') ?? '';
  const label = tokens[i].content || 'Picture';
  const r = findResult(src);
  if (r) return `<a href="#r/${r.id}" class="pic-link">${r.v ? `<img src="${esc(pictureUrl(r, 960))}" alt="${esc(label)}" loading="lazy">` : esc(label)}</a>`;
  if (env.beside && src && !/^[a-z]+:|^\//i.test(src)) return `<img src="${esc(`${env.beside}/beside/${src}`)}" alt="${esc(label)}" loading="lazy">`;
  return /^https?:/.test(src) ? `<a href="${esc(src)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label);
};

// Documents carry their line numbers, so a note can say exactly which line it means.
const BLOCKS = new Set(['paragraph_open', 'heading_open', 'list_item_open', 'tr_open', 'fence', 'code_block']);
md.core.ruler.push('lines', (state) => {
  if (!state.env.lines) return;
  for (const token of state.tokens) if (token.map && BLOCKS.has(token.type)) token.attrSet('data-line', String(token.map[0] + 1 + (state.env.offset ?? 0)));
});
for (const name of ['fence', 'code_block']) {
  md.renderer.rules[name] = (tokens, i) => `<pre${tokens[i].attrGet('data-line') ? ` data-line="${tokens[i].attrGet('data-line')}"` : ''}><code>${esc(tokens[i].content)}</code></pre>\n`;
}

const kept = new Map();
export function render(text, env = {}) {
  const key = `${env.lines ? 1 : 0}${env.beside ?? ''}\n${text}`;
  let out = kept.get(key);
  if (out === undefined) {
    let body = text;
    let offset = 0;
    if (env.lines) {
      // The settings block some documents start with is not part of the text.
      const front = /^---\n[\s\S]*?\n---\n/.exec(text)?.[0];
      if (front) {
        body = text.slice(front.length);
        offset = front.split('\n').length - 1;
      }
    }
    out = md.render(body, { ...env, offset });
    kept.set(key, out);
    if (kept.size > 300) kept.delete(kept.keys().next().value);
  }
  return out;
}
