// Small pieces used everywhere: icons, times, status lines, pictures and pins.
import { html, useState } from '../vendor/preact-htm.js';
import { attempt, data, isLight, isVisual, projects, reacted, set, toast, ui } from './data.js';
import { appLink } from './machines.js';
import { render } from './md.js';
import { untilWhen } from './snooze.js';

const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  pushpin: '<path d="M12 17v5M9 10.760a2 2 0 0 1-1.110 1.790l-1.780.900A2 2 0 0 0 5 15.240V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.760a2 2 0 0 0-1.110-1.790l-1.780-.900A2 2 0 0 1 15 10.760V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.300 1.700"/>',
  folder: '<path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  board: '<rect x="3.500" y="4" width="5" height="16" rx="1.2"/><rect x="10" y="4" width="5" height="11" rx="1.2"/><rect x="16.500" y="4" width="4" height="7" rx="1.2"/>',
  chat: '<path d="M4 6.500A1.500 1.500 0 0 1 5.500 5h13A1.500 1.500 0 0 1 20 6.500v8a1.500 1.500 0 0 1-1.500 1.500H10l-4.500 3.500V16A1.500 1.500 0 0 1 4 14.500z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.500v2.500M12 18v2.500M3.500 12H6M18 12h2.500M6 6l1.800 1.800M16.200 16.200 18 18M18 6l-1.800 1.800M7.800 16.200 6 18"/>',
  loader: '<path d="M12 3.500a8.500 8.500 0 1 1-8.500 8.500"/>',
  check: '<circle cx="12" cy="12" r="8.500"/><path d="m8.300 12.300 2.500 2.500 5-5.300"/>',
  idea: '<path d="M9 17.500h6M10 20.500h4M8.600 14.500a6 6 0 1 1 6.800 0c-.5.400-.7.900-.7 1.500v1.500H9.300V16c0-.6-.2-1.100-.7-1.500z"/>',
  tie: '<circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="6" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="m8.300 10.900 7.400-3.700M8.300 13.100l7.400 3.700"/>',
  next: '<path d="M5 12h13M13 7l5 5-5 5"/>',
  tick: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  ask: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500v5.200M12 16.200v.1"/>',
  question: '<circle cx="12" cy="12" r="8.500"/><path d="M9.700 9.700a2.400 2.400 0 1 1 3.500 2.100c-.8.400-1.200.9-1.200 1.700M12 16.500v.1"/>',
  out: '<path d="M8 16 17 7M9.500 7H17v7.500"/>',
  pin: '<path d="M12 21s-6.500-5.600-6.500-11a6.500 6.500 0 0 1 13 0c0 5.400-6.500 11-6.500 11z"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  cursor: '<path d="M5 4l5.500 15 2.300-6.200L19 10.500z"/>',
  note: '<path d="M5 5h14v9l-5 5H5zM14 19v-5h5"/>',
  play: '<path d="M8 5.500v13l10.500-6.500z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  more: '<circle cx="5.500" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="18.500" cy="12" r=".8"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  edit: '<path d="M5 19h3.500L19 8.500 15.500 5 5 15.500z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1"/>',
  table: '<rect x="3.500" y="4.500" width="17" height="15" rx="1.200"/><path d="M3.500 10h17M3.500 14.800h17M10 4.500v15"/>',
  file: '<path d="M7 3.500h6.500L18 8v12.500H7zM13 3.500V8.500h5"/>',
  sound: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
  undo: '<path d="M8 6 4 10l4 4M4 10h10a5.500 5.500 0 0 1 0 11h-3"/>',
  arrange: '<rect x="4" y="4" width="7" height="7" rx="1.2"/><rect x="13" y="4" width="7" height="7" rx="1.2"/><rect x="4" y="13" width="7" height="7" rx="1.2"/><path d="M16.500 13.500v6M13.500 16.500h6"/>',
  both: '<path d="M4 9h16l-4-4M20 15H4l4 4"/>',
  into: '<path d="M4 12h16l-5-5M20 12l-5 5"/>',
  from: '<path d="M20 12H4l5-5M4 12l5 5"/>',
  baton: '<path d="M10.500 13.500 20.500 3.500"/><path d="M8.800 15.200a2.600 2.600 0 1 0-3.600 3.600c1.400 1.400 4.600-.2 5.300-5.300-1.300.2-1.400.6-1.700 1.700z"/>',
  save: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1.500"/><path d="M2.500 19h19"/>',
  screen: '<rect x="3" y="4" width="18" height="12" rx="1.800"/><path d="M12 16v4M8 20h8"/>',
  box: '<rect x="4" y="8" width="16" height="9" rx="3"/><path d="M8 20h8"/>',
  rack: '<rect x="4" y="4" width="16" height="6.500" rx="2"/><rect x="4" y="13.500" width="16" height="6.500" rx="2"/><path d="M8 7.250h.01M8 16.750h.01"/>',
};
export const Icon = ({ name, size = 16, fill = false }) =>
  html`<svg class="icon" viewBox="0 0 24 24" width=${size} height=${size} fill=${fill ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: P[name] }}></svg>`;

// Soft colours for projects. Orange, strong green and strong blue are missing on purpose: they already say how a
// chat is doing. On a light page the pale ones are deeper, so that an outline still shows.
const DARK = { yellow: '#fedd16', cream: '#f3e8d0', clay: '#d9866a', mint: '#b2e2b4', sky: '#a6cbf5', cyan: '#4fcfe6', teal: '#4fd1b8', lime: '#a5d977', pink: '#f58fc0', rose: '#f7939d', fuchsia: '#e18cf0', violet: '#a994f7', indigo: '#8b9cf9', gray: '#a3a8b8' };
const LIGHT = { yellow: '#f0cb00', cream: '#dccfb2', clay: '#d07a5c', mint: '#8fd096', sky: '#86b6ee' };
export const COLORS = Object.defineProperties({}, Object.fromEntries(Object.keys(DARK).map((name) => [name, { enumerable: true, get: () => (isLight() && LIGHT[name]) || DARK[name] }])));
const SPARE = ['pink', 'lime', 'violet', 'cyan', 'fuchsia', 'teal', 'rose', 'indigo'];
let colorsFor = '';
let colors = new Map();
// Your own choice first, then the colour the project has in T3, then one nobody else uses.
export function colorOf(project) {
  const list = projects();
  const own = data.settings.colors ?? {};
  const key = JSON.stringify([list.map((p) => [p.id, p.icon?.color]), own]);
  if (key !== colorsFor) {
    colorsFor = key;
    colors = new Map(list.filter((p) => COLORS[own[p.id]]).map((p) => [p.id, own[p.id]]));
    const taken = (name) => name !== 'gray' && [...colors.values()].includes(name);
    for (const p of list) if (!colors.has(p.id) && COLORS[p.icon?.color] && !taken(p.icon.color)) colors.set(p.id, p.icon.color);
    for (const p of list) if (!colors.has(p.id)) colors.set(p.id, SPARE.find((name) => !taken(name)) ?? SPARE[colors.size % SPARE.length]);
  }
  return colors.get(project?.id) ?? 'gray';
}
/** Two colours need more than a tint. Cream is a little gritty. Yellow turns olive when it gets dark, so what is
    dark there stays plain charcoal, and only names, outlines and tubes are yellow. */
export const skinOf = (project) => ({ cream: 'grit', yellow: 'volt' })[colorOf(project)] ?? '';
const initials = (title) => {
  const words = title.split(/[\s_-]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : title.slice(0, 2)).toUpperCase();
};
export function Tile({ project, size = 24 }) {
  const icon = project?.icon;
  const style = `width:${size}px;height:${size}px;--c:${COLORS[colorOf(project)]}`;
  if (icon?.emoji) return html`<span class="tile emoji" style=${style} aria-hidden="true">${icon.emoji}</span>`;
  if (icon?.svg)
    return html`<span class="tile ${skinOf(project)}" style=${style} aria-hidden="true"><svg viewBox="0 0 24 24" width=${size * 0.62} height=${size * 0.62} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" dangerouslySetInnerHTML=${{ __html: icon.svg }}></svg></span>`;
  return html`<span class="tile ${skinOf(project)}" style=${style} aria-hidden="true">${icon?.mono ?? initials(project?.title ?? '?')}</span>`;
}

// ---- times ----

export function ago(iso) {
  const minutes = (Date.now() - Date.parse(iso)) / 60e3;
  if (!(minutes >= 1)) return 'now';
  if (minutes < 60) return `${Math.floor(minutes)}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 60 * 24 * 14) return `${Math.floor(minutes / 60 / 24)}d`;
  return `${Math.floor(minutes / 60 / 24 / 7)}w`;
}
const lasting = (iso) => {
  const minutes = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60e3));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- where a chat stands ----

const WORD = { needs: 'Needs you', running: 'Running', ready: 'Ready' };
const ICON = { needs: 'ask', running: 'loader', ready: 'check' };
export const noteOf = (chat) => {
  if (chat.state === 'running' && !chat.note && chat.since) return `for ${lasting(chat.since)}`;
  if (!chat.resetAt) return chat.note;
  const at = new Date(chat.resetAt);
  if (at < Date.now()) return `${chat.note} You can go on now.`;
  return `${chat.note} It resets at ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
};
// What a bubble says. A chat that has just started again shows what you told it.
export function saysOf(chat) {
  if (chat.state !== 'running' || chat.note) return noteOf(chat);
  const said = ui.said?.[chat.id]?.at(-1)?.text;
  return said ? `You: ${said}` : chat.line;
}

// Titles in one project often begin the same way. That part steps back.
export function sharedStarts(chats) {
  const seen = {};
  for (const c of chats) {
    const start = /^[a-z0-9]+_/i.exec(c.title)?.[0];
    if (start) seen[start] = (seen[start] ?? 0) + 1;
  }
  return new Set(Object.keys(seen).filter((s) => seen[s] >= 3));
}

export function Status({ chat, lines = 1, note = true }) {
  const word = WORD[chat.state];
  if (!word) return html`<span class="status"><p>${chat.state === 'done' ? 'Settled' : chat.snoozed ? `Snoozed ${untilWhen(chat.snoozed)}` : chat.failed ? noteOf(chat) : `Last active ${ago(chat.at) === 'now' ? 'just now' : `${ago(chat.at)} ago`}`}</p></span>`;
  return html`<span class="status ${chat.state}"><span class=${chat.state === 'running' ? 'spin' : ''} style="display:flex"><${Icon} name=${ICON[chat.state]} size="14" /></span><p style="--lines:${lines}"><span class="word ${chat.state}">${word}</span>${note ? ` ${noteOf(chat)}` : ''}</p></span>`;
}

// The same in one small sign.
export const Mark = ({ chat }) => html`<span class="mark ${chat.state} ${chat.state === 'running' ? 'spin' : ''}" role="img" aria-label=${WORD[chat.state]} title=${WORD[chat.state]}><${Icon} name=${ICON[chat.state]} size="14" /></span>`;

export function Star({ chat, size = 14, extra = '', style = '' }) {
  if (chat.machine) return null; // only its own machine can
  const on = chat.star !== null;
  return html`<button type="button" class="star ${on ? 'on' : ''} ${extra}" style=${style} aria-pressed=${on} aria-label=${`${on ? 'Unpin' : 'Pin'} ${chat.title}`} title=${on ? 'Unpin' : 'Pin'} onClick=${() => pin(chat)}><${Icon} name="pushpin" size=${size} fill=${on} /></button>`;
}

export const pin = (chat) => attempt('chat.star', { chat: chat.id, on: chat.star === null });

/** until: a time from snoozeTimes, or null to wake it. */
export async function snooze(chat, until) {
  if (!(await attempt('chat.snooze', { chat: chat.id, until }))) return;
  if (until) reacted(chat.id);
  toast(until ? `“${short(chat.title)}” sleeps ${untilWhen(until)}.` : `“${short(chat.title)}” is awake.`, until ? { label: 'Undo', action: () => attempt('chat.snooze', { chat: chat.id, until: null }) } : {});
}
export const Snooze = ({ chat, size = 16 }) => chat.machine ? null : html`<button type="button" class="ghost" title=${chat.snoozed ? 'Wake' : 'Snooze'} aria-label=${chat.snoozed ? 'Wake' : 'Snooze'} onClick=${(e) => (chat.snoozed ? snooze(chat, null) : openMenu(e, 'snooze', chat.id))}><${Icon} name="clock" size=${size} /></button>`;
export const Settle = ({ chat }) => chat.machine ? null : html`<button type="button" class="ghost" title=${chat.state === 'done' ? 'Bring back' : 'Settle'} aria-label=${chat.state === 'done' ? 'Bring back' : 'Settle'} onClick=${() => markDone(chat, chat.state !== 'done')}><${Icon} name=${chat.state === 'done' ? 'undo' : 'tick'} /></button>`;

export const markSeen = async (chat) => (await attempt('chat.seen', { chat: chat.id })) && reacted(chat.id);
export const markDone = async (chat, on = true) => {
  if (!(await attempt('chat.done', { chat: chat.id, on }))) return;
  if (on) reacted(chat.id);
  toast(on ? `“${short(chat.title)}” is settled.` : `“${short(chat.title)}” is back.`, on ? { label: 'Undo', action: () => attempt('chat.done', { chat: chat.id, on: false }) } : {});
};
export const short = (text, max = 40) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export const t3Link = (chat) => `#/t3/${encodeURIComponent(chat.id)}`;

// ---- pictures ----

export const iconOf = (r) => ({ link: 'link', audio: 'sound', video: 'play', table: 'table' })[r.kind] ?? 'file';

export const pictureUrl = (r, width, page = 1) => `${r.src}/picture?w=${width}${page > 1 ? `&p=${page}` : ''}${r.kind === 'page' && isLight() ? '&t=light' : ''}&v=${r.v ?? ''}`;

const KIND = { image: 'Picture', page: 'Page', pdf: 'PDF', doc: 'Document', table: 'Table', video: 'Video', audio: 'Sound', file: 'File', link: 'Claude artifact' };
export const kindName = (r) => (r.kind === 'pdf' && r.pages ? `PDF, ${count(r.pages, 'page')}` : r.kind === 'video' && r.seconds ? `Video, ${clock(r.seconds)}` : r.kind === 'file' ? (r.name.split('.').pop() ?? 'File').toUpperCase() : KIND[r.kind]);

function IconTile({ r }) {
  return html`<span class="icon-tile"><${Icon} name=${iconOf(r)} size="20" /><span class="cut">${r.title}</span></span>`;
}

// The beginning of a document or a table as real text, not as a picture of it.
export const hasText = (r) => Boolean(r.kind === 'doc' ? r.peek?.title || r.peek?.text : r.kind === 'table' && r.peek?.rows.length);
// Short columns, mostly numbers, take the width of their words. The first column gets the rest.
function columnsOf(rows) {
  const n = Math.max(0, ...rows.map((row) => row.length));
  const long = Array.from({ length: n }, (_, i) => Math.max(...rows.map((row) => (row[i] ?? '').length)));
  const short = long.map((l, i) => (i && l <= 14 ? Math.ceil(l * 0.88 + 1.5) : 0));
  return n < 2 || short.reduce((a, b) => a + b, 0) > 24 ? [] : short;
}
const width = (chars) => (chars ? `width:${chars}ch` : '');
const fitted = new Map();
function textOf(r) {
  const key = `${r.id} ${r.peek.text}`;
  if (!fitted.has(key)) {
    const box = document.createElement('template');
    box.innerHTML = render(r.peek.text);
    for (const table of box.content.querySelectorAll('table')) {
      const cols = columnsOf([...table.rows].map((row) => [...row.cells].map((c) => c.textContent)));
      cols.forEach((chars, i) => chars && table.rows[0].cells[i]?.style.setProperty('width', `${chars}ch`));
    }
    if (fitted.size > 400) fitted.clear();
    fitted.set(key, box.innerHTML);
  }
  return fitted.get(key);
}

export function Sheet({ r }) {
  if (r.kind === 'table') {
    const cols = columnsOf(r.peek.rows);
    return html`<span class="sheet of-table"><b>${r.title}</b><table>${r.peek.rows.map((row, i) => html`<tr>${row.map((cell, j) => (i ? html`<td>${cell}</td>` : html`<th style=${width(cols[j])}>${cell}</th>`))}</tr>`)}</table></span>`;
  }
  return html`<span class="sheet"><b>${r.peek.title || r.title}</b><span class="md" dangerouslySetInnerHTML=${{ __html: textOf(r) }}></span></span>`;
}

export function Picture({ r, width = 480, page = 1 }) {
  const [broken, setBroken] = useState('');
  const url = r.v && isVisual(r) && !r.broken ? pictureUrl(r, width, page) : '';
  if (hasText(r)) return html`<${Sheet} r=${r} />`;
  if (!url || broken === url) return html`<${IconTile} r=${r} />`;
  // A large picture starts as the small one that is already here, so nothing shows up empty.
  const first = width > 480 ? `background-image:url("${pictureUrl(r, 480, page)}")` : '';
  return html`<span class="pic" style=${first}><img src=${url} alt="" loading=${ui.view === 'studio' ? 'eager' : 'lazy'} decoding="async" draggable="false" onError=${() => setBroken(url)} />${r.kind === 'video' ? html`<span class="play"><${Icon} name="play" size="18" fill=${true} /></span>` : null}</span>`;
}

// The shape of a single picture, so its card shows all of it when it is wide.
export const coverShape = (shown) => (shown.length === 1 && isVisual(shown[0]) ? `--r:${ratioOf(shown[0]).toFixed(3)}` : '');

export function Strip({ shown, more = 0, width = 480 }) {
  return html`<span class="strip ${shown.length > 1 ? 'many' : ''}">${shown.map((r) => html`<span key=${r.id}><${Picture} r=${r} width=${width} /></span>`)}</span>${more > 0 ? html`<span class="badge">+${more}</span>` : null}`;
}

// How tall a picture is for its width.
export const ratioOf = (r) => (r.w && r.h ? r.h / r.w : r.kind === 'doc' ? 0.8 : r.kind === 'table' ? 0.55 : 0.5);

// Where a note's pin belongs on a picture that fills its box from the top. Null when it is cut off.
export function pinPlace(note, r, boxRatio) {
  if (note.x === undefined || (note.page ?? 1) !== 1) return null;
  const full = note.of ? note.of[1] / note.of[0] : ratioOf(r);
  const shown = Math.min(ratioOf(r), 2);
  const zoom = Math.max(1, boxRatio / shown);
  const x = 0.5 + (note.x - 0.5) * zoom;
  const y = (note.y * full * zoom) / boxRatio;
  return x < 0 || x > 1 || y > 1 ? null : { x, y };
}

export function Pins({ notes, r, ratio, size = '' }) {
  return notes.map((n) => {
    const at = pinPlace(n, r, ratio);
    if (!at) return null;
    return html`<span key=${n.id ?? 'new'} class="pin ${size} ${n.id ? '' : 'new'} ${n.status === 'fixed' ? 'done' : ''} ${ui.hot === n.id && n.id ? 'hot' : ''}" style="left:${at.x * 100}%;top:${at.y * 100}%">${n.n}</span>`;
  });
}

// What you can do about a chat that needs you.
export function AskActs({ chat }) {
  if (chat.state !== 'needs') return null;
  if (chat.machine) return html`<span class="acts">${chat.away ? null : html`<a href=${appLink(chat.id)}>Answer in the T3 app</a>`}${chat.waits ? null : html`<button type="button" onClick=${() => markSeen(chat)}>Mark as seen</button>`}</span>`;
  if (chat.waits) return html`<span class="acts"><a href=${t3Link(chat)}>Answer in T3</a></span>`;
  const reply = () => {
    ui.focusReply = chat.id;
    set(ui.view === 'review' || ui.big ? { sideTab: 'chat', low: false } : { tab: 'chat', panel: true });
  };
  const here = ui.view === 'studio' && !ui.big; // the reply box is already in front of you
  return html`<span class="acts">${here ? null : html`<button type="button" onClick=${reply}>Reply</button>`}<button type="button" onClick=${() => markSeen(chat)}>Mark as seen</button></span>`;
}

export const openMenu = (event, kind, value) => {
  event.preventDefault();
  event.stopPropagation();
  const box = event.type === 'contextmenu' ? { left: event.clientX, bottom: event.clientY, right: event.clientX } : event.currentTarget.getBoundingClientRect();
  set({ menu: { kind, value, left: box.left, right: box.right, top: box.bottom + 4 } });
};

/** "Opus 5.6, High" */
export const modelWords = (chat) => [chat.model?.name, chat.model?.effort].filter(Boolean).join(', ');
export const helperWords = (chat) => (chat.helpers ? `${chat.helpers} ${chat.helpers === 1 ? 'helper' : 'helpers'}` : '');
