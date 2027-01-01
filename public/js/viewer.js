// Shows one result at full size and lets you put a note on any spot of it.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { clock, Icon, kindName, pictureUrl, ratioOf } from './bits.js';
import { parseTable } from './csv.js';
import { isLight, set, ui } from './data.js';
import { render } from './md.js';
import { place } from './notes.js';
import { followLink } from './talk.js';

const pinClass = (n) => `pin big ${n.id ? '' : 'new'} ${n.status === 'fixed' ? 'done' : ''} ${n.id && ui.hot === n.id ? 'hot' : ''}`;
const Pin = ({ n, style }) =>
  html`<button type="button" class=${pinClass(n)} style=${style} data-pin=${n.id ?? 'new'} title=${n.text ?? ''} aria-label=${`Note ${n.n}`} onClick=${(e) => { e.stopPropagation(); if (n.id) set({ hot: n.id, sideTab: 'notes', low: false }); }}>${n.n}</button>`;

// The largest width that still looks right: phone screens stay phone sized, sheets of paper stay readable.
export function naturalWidth(r) {
  if (r.kind === 'image') {
    if (ratioOf(r) > 1.6 && r.w >= 640) return 430;
    return r.w >= 2000 ? r.w / 2 : r.w || 900;
  }
  if (r.kind === 'pdf') return r.w >= r.h || r.w > 1000 ? 2400 : 880;
  if (r.kind === 'page') return r.w;
  if (r.kind === 'doc') return 820;
  if (r.kind === 'video') return 1280;
  return r.kind === 'table' ? 2400 : 520;
}

// Turns a click into a place on the result. Works the same at every size.
const spotOf = (event) => {
  const box = event.currentTarget.getBoundingClientRect();
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
};

// The page may have grown since a note was placed, so its height counts from the old size.
const pinStyle = (n, w, h) => `left:${n.x * 100}%;top:${Math.min(100, (n.of ? (n.y * n.of[1]) / n.of[0] / (h / w) : n.y) * 100)}%`;

function Sheet({ chat, r, page, w, h, notes, chosen, url, soon }) {
  const mine = notes.filter((n) => n.x !== undefined && (n.page ?? 1) === page);
  return html`<div class="surface ${chosen ? 'chosen' : ''}" style="aspect-ratio:${w}/${h}">
    <div class="clip" style=${soon ? `background:var(--card2) url("${soon}") 0 0/100% auto no-repeat` : ''}><img key=${url} src=${url} alt=${r.title} loading="lazy" decoding="async" fetchpriority=${page === 1 ? 'high' : 'auto'} draggable="false" /></div>
    <div class="glass" onClick=${(e) => place(chat, { result: r.id, ...spotOf(e), of: [w, h], ...(r.kind === 'pdf' ? { page } : {}) })}></div>
    ${mine.map((n) => html`<${Pin} key=${n.id ?? 'new'} n=${n} style=${pinStyle(n, w, h)} />`)}
  </div>`;
}

function Still({ chat, r, notes, chosen, zoom }) {
  const [size, setSize] = useState(r.w ? [r.w, r.h] : null);
  // Very large or heavy pictures come smaller first. Zooming in fetches the real one.
  const tall = r.w && (r.h / r.w) * 1600 > 16000;
  const original = tall || /\.(svg|gif)$/i.test(r.name) || (zoom > 1 && r.w <= 8000) || (r.w <= 1700 && r.bytes < 1.5e6);
  const url = original ? `${r.src}/file?v=${r.v}` : pictureUrl(r, 1600);
  if (!size) return html`<img src=${url} alt="" style="width:100%" onLoad=${(e) => setSize([e.target.naturalWidth || 480, e.target.naturalHeight || 300])} />`;
  return html`<${Sheet} chat=${chat} r=${r} page=${1} w=${size[0]} h=${size[1]} notes=${notes} chosen=${chosen} url=${url} />`;
}

const PAGES_FIRST = 12;
function Paper({ chat, r, notes, chosen, sharp, side }) {
  const [all, setAll] = useState(false);
  // Next to other results the first page is enough to compare them.
  const needed = Math.max(side ? (r.w > r.h ? 2 : 1) : PAGES_FIRST, ...notes.map((n) => n.page ?? 1));
  const width = [960, 1600].find((x) => x >= sharp * 0.9) ?? 3200;
  const pages = Array.from({ length: all ? r.pages : Math.min(r.pages, needed) }, (_, i) => i + 1);
  return html`<div class="sheets">
    ${pages.map((page) => {
      const [w, h] = r.sizes?.[page - 1] ?? [r.w, r.h];
      return html`<div key=${page}>${r.pages > 1 ? html`<div class="sheet-n">Page ${page} of ${r.pages}</div>` : null}<${Sheet} chat=${chat} r=${r} page=${page} w=${w} h=${h} notes=${notes} chosen=${chosen} url=${pictureUrl(r, width, page)} soon=${page === 1 ? pictureUrl(r, 480) : ''} /></div>`;
    })}
    ${pages.length < r.pages ? html`<button type="button" class="btn line" onClick=${() => setAll(true)}>Show all ${r.pages} pages</button>` : null}
  </div>`;
}

let askId = 0;
function Page({ chat, r, notes, chosen, using }) {
  const box = useRef();
  const frame = useRef();
  const steps = useRef(0);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(r.h);
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current?.clientWidth ?? 0);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    const hear = (event) => {
      if (event.source !== frame.current?.contentWindow || !event.data) return;
      if (event.data.board === 'size' && Number.isFinite(event.data.height)) {
        const next = Math.max(80, Math.min(20000, Math.round(event.data.height)));
        // A page as tall as its window grows with every resize. Stop after a few steps.
        setHeight((now) => (next === now || (next > now && ++steps.current > 6) ? now : next));
      } else if (event.data.method === 'ui/open-link' && /^https?:\/\//.test(event.data.params?.url ?? '')) window.open(event.data.params.url, '_blank', 'noopener');
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, []);
  const scale = width / r.w || 0.01;

  const aim = async (event) => {
    const spot = spotOf(event);
    const at = { result: r.id, ...spot, of: [r.w, height] };
    // Ask the page what is there, so the note can name it.
    const id = ++askId;
    const quote = await new Promise((resolve) => {
      const hear = (e) => {
        if (e.source !== frame.current?.contentWindow || e.data?.board !== 'at' || e.data.id !== id) return;
        done(String(e.data.text ?? '').slice(0, 200));
      };
      const done = (text) => {
        window.removeEventListener('message', hear);
        clearTimeout(timer);
        resolve(text);
      };
      const timer = setTimeout(() => done(''), 250);
      window.addEventListener('message', hear);
      frame.current?.contentWindow?.postMessage({ board: 'at', id, x: spot.x * r.w, y: spot.y * height }, '*');
    });
    place(chat, { ...at, ...(quote ? { quote } : {}) });
  };

  return html`<div class="surface ${chosen ? 'chosen' : ''} ${using ? 'using' : ''}" ref=${box} style="height:${Math.round(height * scale)}px">
    <div class="clip"><iframe ref=${frame} class=${r.shown ? 'themed' : ''} title=${r.title} src=${`${r.src}/page/?t=${isLight() ? 'light' : 'dark'}&v=${r.v}`} sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads" referrerpolicy="no-referrer" loading="lazy" width=${r.w} height=${height} style="transform:scale(${scale})"></iframe></div>
    <div class="glass" onClick=${aim}></div>
    ${notes.filter((n) => n.x !== undefined).map((n) => html`<${Pin} key=${n.id ?? 'new'} n=${n} style=${pinStyle(n, r.w, height)} />`)}
  </div>`;
}

// ---- text ----

const texts = new Map();
function useText(r) {
  const key = `${r.id} ${r.v}`;
  const [, tick] = useState(0);
  useEffect(() => {
    if (texts.has(key)) return;
    texts.set(key, null);
    fetch(`/api/text/${r.id}`)
      .then(async (response) => {
        if (!response.ok) throw new Error();
        texts.set(key, await response.json());
      })
      .catch(() => {
        texts.set(key, { text: '', failed: true });
        setTimeout(() => texts.delete(key), 5000);
      })
      .finally(() => tick((n) => n + 1));
    if (texts.size > 60) texts.delete(texts.keys().next().value);
  }, [key]);
  return texts.get(key);
}

const oneSpace = (text) => text.replace(/\s+/g, ' ').trim();

function Doc({ chat, r, notes, chosen }) {
  const got = useText(r);
  const paper = useRef();
  const [spots, setSpots] = useState([]);
  const plain = /\.txt$/i.test(r.name);
  const placed = notes.filter((n) => n.line);
  const key = placed.map((n) => `${n.id ?? 'new'}${n.line}${n.status}`).join();

  // Pins stand in the margin, next to the line they belong to.
  useLayoutEffect(() => {
    if (!paper.current || !got) return;
    const measure = () => {
      const blocks = [...paper.current.querySelectorAll('[data-line]')];
      const used = [];
      blocks.forEach((b) => b.classList.remove('marked'));
      setSpots(
        placed.map((n) => {
          const block = blocks.findLast((b) => Number(b.dataset.line) <= n.line) ?? blocks[0];
          if (n.status !== 'fixed') block?.classList.add('marked');
          let top = block ? block.getBoundingClientRect().top - paper.current.getBoundingClientRect().top + 12 : 20;
          while (used.some((y) => Math.abs(y - top) < 24)) top += 24;
          used.push(top);
          return { n, top };
        }),
      );
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(paper.current);
    return () => watcher.disconnect();
  }, [got, key, ui.hot]);

  const click = (event) => {
    if (event.target.closest('.pin')) return;
    const link = event.target.closest('a[href]');
    if (link) {
      if (!/^https?:|^mailto:/.test(link.getAttribute('href'))) event.preventDefault();
      return followLink(event);
    }
    const block = event.target.closest('[data-line]');
    if (!block) return;
    const picked = oneSpace(String(getSelection() ?? ''));
    place(chat, { result: r.id, line: Number(block.dataset.line), quote: (picked.length > 2 ? picked : oneSpace(block.textContent)).slice(0, 280) });
  };

  if (!got) return html`<div class="paper mu">Opening the document</div>`;
  if (got.failed) return html`<div class="paper mu">This document could not be opened.</div>`;
  return html`<div class="paper ${chosen ? 'chosen' : ''}" ref=${paper} onClick=${click}>
    ${plain
      ? html`<pre class="plain">${got.text.split('\n').map((line, i) => html`<div data-line=${i + 1}>${line || ' '}</div>`)}</pre>`
      : html`<div class="md" dangerouslySetInnerHTML=${{ __html: render(got.text, { lines: true, beside: r.src }) }}></div>`}
    ${got.cut ? html`<p class="fa" style="margin-top:16px">The rest is too long to show here.</p>` : null}
    ${spots.map(({ n, top }) => html`<${Pin} key=${n.id ?? 'new'} n=${n} style="left:18px;top:${top}px" />`)}
  </div>`;
}

const ROWS_FIRST = 300;
function Table({ chat, r, notes, chosen }) {
  const got = useText(r);
  const [all, setAll] = useState(false);
  if (!got) return html`<div class="paper mu">Opening the table</div>`;
  if (got.failed) return html`<div class="paper mu">This table could not be opened.</div>`;
  const rows = parseTable(got.text);
  const [head = [], ...body] = rows;
  const name = (row, column) => `${row ? `row ${row}, ` : ''}column “${head[column]?.trim() || column + 1}”`;
  const cell = (Tag, text, row, column) => {
    const where = name(row, column);
    const here = notes.filter((n) => n.cell === where);
    return html`<${Tag} class=${here.length ? 'marked' : ''} onClick=${() => place(chat, { result: r.id, cell: where, quote: oneSpace(text) })}>${text}${here.map((n) => html`<${Pin} n=${n} />`)}<//>`;
  };
  return html`<div>
    <div class="grid ${chosen ? 'chosen' : ''}"><table>
      <thead><tr>${head.map((text, c) => cell('th', text, 0, c))}</tr></thead>
      <tbody>${(all ? body : body.slice(0, ROWS_FIRST)).map((row, i) => html`<tr key=${i}>${row.map((text, c) => cell('td', text, i + 1, c))}</tr>`)}</tbody>
    </table></div>
    ${!all && body.length > ROWS_FIRST ? html`<button type="button" class="btn line" style="margin-top:10px" onClick=${() => setAll(true)}>Show all ${body.length} rows</button>` : null}
  </div>`;
}

// ---- video and sound ----

function Film({ chat, r, notes, chosen }) {
  const player = useRef();
  const [now, setNow] = useState(0);
  const sound = r.kind === 'audio';
  const timed = notes.filter((n) => n.seconds !== undefined);
  const jump = (n) => {
    player.current.currentTime = n.seconds;
    if (n.id) set({ hot: n.id, sideTab: 'notes', low: false });
  };
  const url = `${r.src}/file?v=${r.v}`;
  const shared = { ref: player, src: url, controls: true, preload: 'metadata', playsinline: true, onTimeUpdate: (e) => setNow(e.target.currentTime), onSeeked: (e) => setNow(e.target.currentTime) };
  return html`<div style="display:flex;flex-direction:column;gap:10px">
    ${sound ? html`<audio ...${shared} style="width:100%"></audio>` : html`<div class="film" style=${chosen ? 'box-shadow:0 0 0 3px var(--blue)' : ''}><video ...${shared} poster=${pictureUrl(r, 960)}></video></div>`}
    <div class="chips" style="align-items:center">
      <button type="button" class="btn line" style="height:30px" onClick=${() => { player.current.pause(); place(chat, { result: r.id, seconds: Math.round(player.current.currentTime * 10) / 10 }); }}><${Icon} name="pin" size="14" />Note at ${clock(now)}</button>
      ${timed.map((n) => html`<button type="button" class="chip" style="display:flex;align-items:center;gap:7px;padding:0 11px 0 5px" data-pin=${n.id ?? 'new'} onClick=${() => jump(n)}><span class="num">${n.n}</span>${clock(n.seconds)}</button>`)}
    </div>
  </div>`;
}

function Other({ r }) {
  const link = r.kind === 'link';
  return html`<div class="linkbox"><${Icon} name=${link ? 'link' : 'file'} size="22" /><div><p style="color:var(--fg);font-weight:600">${r.title}</p><p>${link ? 'A Claude artifact. It needs your Claude login, so it opens on claude.ai.' : `${kindName(r)} file. The board cannot show this kind.`}</p></div>
    <a class="btn white" href=${link ? r.url : `${r.src}/file?download`} target=${link ? '_blank' : undefined} rel="noopener"><${Icon} name=${link ? 'out' : 'save'} size="14" />${link ? 'Open on claude.ai' : 'Download'}</a>
  </div>`;
}

export function Viewer(props) {
  const { r } = props;
  if (r.broken) return html`<${Other} r=${{ ...r, kind: 'file' }} />`;
  if (r.kind === 'link' || r.kind === 'file') return html`<${Other} r=${r} />`;
  if (!r.v) return html`<div class="paper mu">Getting this ready</div>`;
  const View = { image: Still, pdf: Paper, page: Page, doc: Doc, table: Table, video: Film, audio: Film }[r.kind];
  return html`<${View} key=${`${r.id} ${r.v}`} ...${props} />`;
}
