// Everything the page knows. The server sends the whole board once and then only changes.
import { useEffect, useState } from '../vendor/preact-htm.js';

export const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(`board-${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
};
export const keep = (key, value) => {
  try {
    localStorage.setItem(`board-${key}`, JSON.stringify(value));
  } catch {}
};

export const data = {
  ready: false,
  link: 'connecting', // the line to the board's own server: connecting, on, off, locked
  projects: [],
  chats: new Map(),
  folders: [],
  notes: [],
  stickies: [], // your ideas
  wall: { order: [], slots: {} }, // which place each chat has in its project
  picks: {},
  studio: { seats: {} }, // who leads: see studio.js
  settings: { theme: 'dark', hidden: [], order: [] },
  limits: [], // how much of each plan is used
  lists: null, // what the topic chats keep: { folder, of: { ideas, money, … } }, see lists.js
  machines: { list: [], trouble: '' }, // the other machines T3 is linked to: see machines.js
  status: { state: 'connecting', reason: '' },
};

export const ui = {
  view: 'studio',
  filter: 'all',
  device: null, // only the chats of one device: see devices.js
  chat: null, // the selected chat
  result: null, // the result shown first in Review
  picked: false, // you chose it yourself, so leaving it counts as seen
  panel: false, // on narrow screens the side panel only shows when asked for
  tab: 'result',
  sideTab: 'notes',
  low: true, // on phones, the notes sheet in Review is folded
  queue: false,
  layout: 'auto', // Review: auto, side, one
  open: read('open', {}),
  risen: new Map(),
  placing: null, // a pin that waits for its words
  drafts: {},
  hot: null, // the note that is highlighted
  drag: null,
  layer: null, // search, settings, notes
  menu: null,
  toasts: [],
  sending: new Set(),
  // the studio
  naughty: read('naughty', false),
  music: null, // what plays: { from: beat, song or room, name }. It never plays by itself.
  seat: null, // the seat you are giving to somebody
  handed: [], // work that just went from one chat to another: { from, to, at }
  sheet: null, // the project, folder or list that is open on the map: { project, folder } or { topic }
  round: null, // answering what waits for you: { list, did }
  big: false, // one result is blown up
  idea: null, // the idea you are working on: clicks tie things to it
  writing: null, // the idea that is still in the box on top
};

export const talks = new Map();
export const page = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

// ---- telling the page to draw again ----

const listeners = new Set();
let queued = false;
export function changed() {
  if (queued) return;
  queued = true;
  const draw = () => {
    queued = false;
    for (const f of listeners) f();
  };
  if (document.hidden) setTimeout(draw, 50);
  else requestAnimationFrame(draw);
}
export function useBoard() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f);
    f(); // the board may have arrived before this ran
    return () => listeners.delete(f);
  }, []);
}
export function set(patch) {
  Object.assign(ui, patch);
  changed();
}

// ---- live updates ----

const PARTS = ['folders', 'notes', 'stickies', 'wall', 'picks', 'studio', 'settings', 'limits', 'lists', 'machines', 'status'];
export let edition = 0; // goes up with every change, for things that are slow to work out

function take(change, whole) {
  if (whole) {
    data.projects = change.projects;
    data.chats = new Map(change.chats.map((c) => [c.id, c]));
  } else {
    for (const p of change.projects ?? []) data.projects = [...data.projects.filter((x) => x.id !== p.id), p];
    if (change.projectsGone) data.projects = data.projects.filter((p) => !change.projectsGone.includes(p.id));
    for (const c of change.chats ?? []) {
      const before = data.chats.get(c.id);
      // A chat that just needs you, finished or started comes up from below.
      if (c.state !== 'idle' && c.state !== 'done' && before?.state !== c.state && !(before?.state === 'ready' && c.state === 'needs')) {
        ui.risen.set(c.id, Date.now());
        setTimeout(() => ui.risen.delete(c.id), 900);
      }
      // Another chat wrote to it just now. The map shows it once.
      if (c.gave && c.gave.at !== before?.gave?.at && Date.now() - Date.parse(c.gave.at) < 3 * 60e3) ui.handed = [...ui.handed.slice(-20), { from: c.gave.by, to: c.id, at: c.gave.at }];
      data.chats.set(c.id, c);
    }
    for (const id of change.chatsGone ?? []) data.chats.delete(id);
  }
  for (const part of PARTS) if (change[part]) data[part] = change[part];
  if (change.stickies) data.stickies = withUnsaved(data.stickies);
  edition++;
  data.ready = data.status.loaded || data.chats.size > 0;
  if (change.settings) applyTheme();
  // The device you picked was unlinked.
  if (ui.device && ui.device !== HERE && !data.machines.list.some((m) => m.id === ui.device)) ui.device = null;
  settle();
  document.title = `${needsYou() ? `(${needsYou()}) ` : ''}First Brain`;
  changed();
}

const needsYou = () => [...data.chats.values()].filter((c) => c.state === 'needs' && !data.settings.hidden.includes(c.project)).length;

// The server says something at least every 20 seconds. A line can also die without a word: the computer slept, or the
// way to the server hangs. The browser never notices that, so the page listens for the silence itself.
const SILENT_MS = 50e3;
let source = null;
let heard = 0;
let open = false; // the server has answered on this line
let tries = 0;
export function connect() {
  source?.close();
  heard = Date.now();
  open = false;
  const mine = (source = new EventSource(`/api/events?page=${page}`));
  const on = (name, does) => source.addEventListener(name, (event) => {
    heard = Date.now();
    does?.(event);
  });
  on('open', () => {
    open = true;
    tries = 0;
  });
  on('state', (event) => {
    data.link = 'on';
    take(JSON.parse(event.data), true);
    watch();
  });
  on('change', (event) => take(JSON.parse(event.data)));
  on('beat');
  source.onerror = async () => {
    if (source !== mine) return;
    data.link = 'off';
    changed();
    if (source.readyState !== EventSource.CLOSED) return;
    const status = await fetch('/api/state', { method: 'GET' }).then((r) => r.status, () => 0);
    if (source !== mine) return;
    if (status === 401) {
      data.link = 'locked';
      return changed();
    }
    setTimeout(connect, 3000);
  };
}

// The browser first tries the other lines it still has, and those are dead too. So the first tries are short.
function listen() {
  if (!source || data.link === 'locked' || Date.now() - heard < (open ? SILENT_MS : tries < 8 ? 5e3 : 20e3)) return;
  tries++;
  data.link = 'off';
  changed();
  connect();
}
setInterval(listen, 2500);
// Back at the computer, or back online: look right away instead of at the next turn.
document.addEventListener('visibilitychange', () => document.hidden || listen());
window.addEventListener('pageshow', listen);
window.addEventListener('online', listen);

// ---- asking the server to do something ----

export async function act(op, input = {}) {
  let response;
  try {
    response = await fetch('/api/do', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-board': '1' }, body: JSON.stringify({ op, ...input }) });
  } catch {
    throw Object.assign(new Error('The board is not reachable. Nothing was changed.'), { away: true });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'That did not work.');
  return body;
}

export const attempt = (op, input) =>
  act(op, input).then(
    (value) => value,
    (error) => {
      toast(error.message, { bad: true });
      return null;
    },
  );

let toastId = 0;
export function toast(text, { bad = false, label, action, stay = 5000 } = {}) {
  const item = { id: ++toastId, text, bad, label, action };
  ui.toasts = [...ui.toasts.slice(-2), item];
  changed();
  setTimeout(() => dismiss(item.id), bad ? 8000 : stay);
}
export function dismiss(id) {
  ui.toasts = ui.toasts.filter((t) => t.id !== id);
  changed();
}

// ---- ideas: they change at once on the page and are saved behind it ----

const unsaved = new Map(); // idea -> what the server does not have yet
const saving = new Map();
const timers = new Map();

// What you typed a moment ago wins over what the server says.
function withUnsaved(list) {
  const known = list.filter((s) => !unsaved.get(s.id)?.gone).map((s) => ({ ...s, ...unsaved.get(s.id) }));
  const fresh = [...unsaved].filter(([id, patch]) => patch.fresh && !patch.gone && !list.some((s) => s.id === id)).map(([id, { fresh: _, ...patch }]) => ({ id, ...patch }));
  return [...known, ...fresh];
}

function put(id, patch, wait = 0) {
  unsaved.set(id, { ...unsaved.get(id), ...patch });
  data.stickies = withUnsaved(data.stickies);
  edition++;
  changed();
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => saveIdea(id), wait));
}

function saveIdea(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  const next = (saving.get(id) ?? Promise.resolve()).then(async () => {
    const patch = unsaved.get(id);
    if (!patch) return;
    const { fresh, gone, at, ...rest } = patch;
    try {
      if (gone) await (fresh ? null : act('sticky.remove', { sticky: id }));
      else if (fresh || Object.keys(rest).length) await act(fresh ? 'sticky.add' : 'sticky.set', { sticky: id, ...rest });
    } catch (error) {
      // Nothing you wrote is lost while the board is away.
      if (error.away) return void timers.set(id, setTimeout(() => saveIdea(id), 4000));
      toast(error.message, { bad: true });
      return void unsaved.delete(id);
    }
    // Only forget what has not changed again since.
    const left = Object.fromEntries(Object.entries(unsaved.get(id)).filter(([key, value]) => patch[key] !== value));
    if (Object.keys(left).length) unsaved.set(id, left);
    else unsaved.delete(id);
  });
  saving.set(id, next);
  return next;
}
export const ideaSaved = (id) => (timers.has(id) ? saveIdea(id) : (saving.get(id) ?? Promise.resolve()));
window.addEventListener('pagehide', () => [...timers.keys()].forEach(saveIdea));

export const ideaOf = (id) => data.stickies.find((s) => s.id === id) ?? null;
export function newIdea(text = '', links = []) {
  const id = crypto.randomUUID?.() ?? `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  put(id, { fresh: true, text, links, at: new Date().toISOString() }, 400);
  return id;
}
export const changeIdea = (id, patch) => put(id, patch, patch.text === undefined ? 0 : 400);
export function dropIdea(id) {
  const { text, links, at } = ideaOf(id);
  put(id, { gone: true });
  if (ui.idea === id) ui.idea = null;
  if (ui.writing === id) ui.writing = null;
  return () => put(id, { gone: false, fresh: true, text, links, at });
}

// The server reads the chats someone looks at more often.
let watching = '';
export function watch() {
  const chats = ui.chat ? [ui.chat] : [];
  const key = JSON.stringify(chats);
  if (data.link !== 'on') watching = '';
  else if (key !== watching) {
    watching = key;
    fetch('/api/watch', { method: 'POST', headers: { 'content-type': 'application/json', 'x-board': '1' }, body: JSON.stringify({ page, chats }) }).catch(() => (watching = ''));
  }
}

export async function loadTalk(id) {
  const chat = data.chats.get(id);
  const known = talks.get(id);
  if (!chat || known?.loading || (known?.rev === chat.rev && known.messages && !known.error)) return;
  talks.set(id, { ...known, loading: true });
  try {
    const response = await fetch(`/api/chat/${encodeURIComponent(id)}`);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    talks.set(id, { rev: body.rev, more: body.more, messages: body.messages });
  } catch (error) {
    talks.set(id, { ...known, loading: false, rev: chat.rev, error: error.message || 'The chat could not be read.' });
  }
  changed();
}

// ---- finding things ----

const newest = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
const RANK = { needs: 0, running: 1, ready: 2 };

export function projects() {
  const place = (p) => {
    const i = data.settings.order.indexOf(p.id);
    return i < 0 ? 1e6 : i;
  };
  return [...data.projects].sort((a, b) => place(a) - place(b));
}
export const shownProjects = () => projects().filter((p) => !data.settings.hidden.includes(p.id));

export const isActive = (c) => c.state in RANK;
// Something happened in it within a day. Reading it in T3 does not make it old.
const DAY = 24 * 3600e3;
export const isRecent = (c) => !c.snoozed && Date.now() - Date.parse(c.at) < DAY;
export const sortActive = (list) =>
  [...list].sort((a, b) => RANK[a.state] - RANK[b.state] || (a.state === 'running' ? ((a.since ?? '') < (b.since ?? '') ? 1 : -1) : newest(a, b)));
export const sortNewest = (list) => [...list].sort(newest);

// All chats that count for the pills and the lists: hidden projects do not.
export const chats = () => [...data.chats.values()].filter((c) => !data.settings.hidden.includes(c.project));
// The device you picked in the list of devices. This one has no id on its chats.
export const HERE = 'here';
export const onDevice = (c) => !ui.device || (c.machine ?? HERE) === ui.device;
export const inFilter = (c) => (ui.filter === 'all' || c.state === ui.filter) && onDevice(c);

const VISUAL = new Set(['image', 'page', 'pdf', 'video']);
export const isVisual = (r) => VISUAL.has(r.kind);

// The results of the newest round, and everything before it.
export function rounds(chat) {
  const run = chat.results.at(-1)?.run;
  const last = chat.results.filter((r) => r.run === run);
  return { last: [...last.filter(isVisual), ...last.filter((r) => !isVisual(r))], before: chat.results.filter((r) => r.run !== run).reverse() };
}

// What stands for a chat on its card.
export function cover(chat) {
  const { last } = rounds(chat);
  const pictures = last.filter(isVisual);
  const shown = pictures.length ? pictures.slice(0, 3) : last.slice(0, 1);
  return { shown, more: last.length - shown.length };
}

export const notesOf = (id) => data.notes.filter((n) => n.chat === id).sort((a, b) => a.n - b.n);
export const draftsOf = (id) => data.notes.filter((n) => n.chat === id && n.status === 'draft');
export const pickOf = (id) => data.picks[id] ?? null;
export const project = (id) => data.projects.find((p) => p.id === id);

// ---- moving around ----

function settle() {
  if (ui.chat && !data.chats.has(ui.chat)) Object.assign(ui, { chat: null, picked: false });
  if (!ui.chat && data.ready) {
    const first = sortActive(chats().filter(isActive)).find((c) => c.results.length) ?? sortActive(chats().filter(isActive))[0];
    if (first) Object.assign(ui, { chat: first.id, picked: false });
  }
  watch();
}

// Leaving a finished chat you opened yourself marks it as seen, as T3 does.
// One that still needs you stays, until you answer it or put it away.
function leave() {
  const chat = data.chats.get(ui.chat);
  if (ui.picked && chat?.unseen && chat.state === 'ready') act('chat.seen', { chat: chat.id }).catch(() => {});
}

export function select(id, patch = {}) {
  if (ui.chat !== id) {
    leave();
    Object.assign(ui, { placing: null, hot: null, result: null });
  }
  // Who waits is fixed when you open the first chat, so the list does not move under your hands.
  if (ui.view === 'studio' && !ui.round && patch.panel !== false) ui.round = { list: questions().map((c) => c.id), did: {} };
  Object.assign(ui, { chat: id, picked: true, panel: true, big: false, sheet: null }, patch);
  watch();
  changed();
}

export function closePanel() {
  leave();
  set({ panel: false, picked: false, placing: null, big: false, round: null });
}

// One result as large as it gets, ready for your notes.
export function openResult(chat, result = null) {
  if (ui.view !== 'studio') return go('review', chat, result);
  select(chat, { panel: ui.panel, big: true, result, placing: null, layout: result ? 'one' : 'auto', layoutFor: chat, sideTab: 'notes', low: true });
}
export function closeResult() {
  if (!ui.panel) leave();
  set({ big: false, result: null, placing: null, layoutFor: null, ...(ui.panel ? {} : { picked: false }) });
}

// ---- project by project: the places with their chats, and the quiet ones without a place ----

export function wall() {
  const live = chats().filter((c) => c.state !== 'done');
  return data.wall.order.filter((id) => project(id) && !data.settings.hidden.includes(id)).map((id) => {
    const mine = live.filter((c) => c.project === id);
    const slots = (data.wall.slots[id] ?? []).map((chat) => mine.find((c) => c.id === chat) ?? null);
    slots.push(...mine.filter((c) => isActive(c) && !slots.includes(c))); // came in this very moment
    const kept = slots.some(Boolean) ? slots : [];
    return { id, project: project(id), slots: kept, active: kept.filter((c) => c && isActive(c)), quiet: sortNewest(mine.filter((c) => !isActive(c) && !kept.includes(c))) };
  }).filter((m) => m.slots.length || m.quiet.length);
}

// ---- answering what waits for you, one after the other ----

// In the order in which you read the studio.
export function questions() {
  const list = wall().flatMap((m) => m.active.filter((c) => c.state === 'needs'));
  if (!ui.order) return list;
  const at = (c) => (ui.order.includes(c.id) ? ui.order.indexOf(c.id) : 1e6);
  return list.sort((a, b) => at(a) - at(b));
}
const isOpen = (id) => data.chats.get(id)?.state === 'needs' && ui.round.did[id] !== 'said';

export function answerAll() {
  const [first] = questions();
  if (!first) return toast('Nobody is waiting for an answer.');
  ui.round = null;
  select(first.id, { idea: null, writing: null });
}

// J and K: one up or down in the list, whatever its state.
export function move(by) {
  const { list } = ui.round;
  const at = list.indexOf(ui.chat);
  const next = at < 0 ? list[0] : list[at + by];
  if (next && data.chats.has(next)) select(next);
}

// Goes to the next open question. What you skipped comes back once, at the end.
export function goOn(did) {
  const { list } = ui.round;
  const now = ui.chat;
  ui.round.did[now] = did === 'skipped' && ui.round.did[now] === 'skipped' ? 'passed' : did;
  const at = list.indexOf(now);
  const around = [...list.slice(at + 1), ...list.slice(0, at)].filter(isOpen);
  const next = around.find((id) => !ui.round.did[id]) ?? around.find((id) => ui.round.did[id] === 'skipped');
  if (next) return select(next);
  const left = list.filter(isOpen).length;
  const fresh = questions().filter((c) => !list.includes(c.id)).length;
  closePanel();
  const words = left ? `${left} ${left === 1 ? 'question is' : 'questions are'} still open.` : 'All answered.';
  toast(fresh ? `${words} ${fresh} new since you started.` : words, left || fresh ? { label: 'Go on', action: answerAll } : {});
}

// You answered this one, so the next one can come.
export function reacted(chat) {
  if (ui.view !== 'studio' || !ui.round || ui.big || ui.chat !== chat || !ui.round.list.includes(chat)) return;
  goOn('said');
}

// ---- who works with whom ----

// The chats that wrote to this one or got something from it.
export function company(chat) {
  const near = new Set(chat.from ?? []);
  for (const c of data.chats.values()) if (c.from?.includes(chat.id)) near.add(c.id);
  return [...near].map((id) => data.chats.get(id)).filter((c) => c && c.state !== 'done').map((c) => ({ chat: c, start: c.by === chat.id || chat.by === c.id }));
}

export function go(view, chat = null, result = null) {
  const hash = (view === 'review' || view === 't3') && chat ? `#/${view}/${encodeURIComponent(chat)}${result ? `/${result}` : ''}` : `#/${view}`;
  if (location.hash === hash) follow();
  else location.hash = hash;
}

const VIEWS = ['studio', 'columns', 'review', 't3'];
export function follow() {
  const [, asked, chat, result] = location.hash.split('/');
  const view = asked === 'canvas' ? 'studio' : asked; // its name in older links
  // Without a place in the link the board opens where you were last.
  const last = read('view', 'studio');
  const next = VIEWS.includes(view) ? view : ['columns', 't3'].includes(last) ? last : 'studio';
  if (next !== 'review') keep('view', next);
  const moved = next !== ui.view;
  Object.assign(ui, { view: next, menu: null, queue: false, ...(moved ? { placing: null, panel: false, layer: null, round: null, big: false, idea: null, writing: null, sheet: null } : {}) });
  if (next === 'review' && chat) {
    const id = decodeURIComponent(chat);
    if (ui.chat !== id) select(id);
    Object.assign(ui, { picked: true, result: result || null, layout: ui.chat === ui.layoutFor ? ui.layout : 'auto', layoutFor: id });
  }
  if (next === 't3') Object.assign(ui, { t3Open: true, t3At: chat ? { chat: decodeURIComponent(chat) } : null });
  watch();
  changed();
}

// ---- theme ----

const wantsLight = matchMedia('(prefers-color-scheme: light)');
export const isLight = () => (data.settings.theme === 'auto' ? wantsLight.matches : data.settings.theme === 'light');
function applyTheme() {
  const name = isLight() ? 'light' : 'dark';
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]').content = name === 'light' ? '#f4f4f5' : '#000000';
  try {
    localStorage.setItem('board-theme', name);
  } catch {}
}
wantsLight.addEventListener('change', () => {
  applyTheme();
  changed();
});

setInterval(changed, 30e3);
