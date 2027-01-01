// Notes: writing them, listing them, and sending them to the chat in one go.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { clock, count, Icon, short, Tile } from './bits.js';
import { attempt, data, draftsOf, go, notesOf, openResult, pickOf, project, reacted, rounds, select, set, toast, ui } from './data.js';

const WORD = { draft: 'Not sent', sent: 'Sent', answered: 'Answered', fixed: 'Fixed' };

// Makes a text box as tall as its text, in browsers that cannot do it themselves.
const auto = CSS.supports('field-sizing', 'content');
export const fit = (box) => {
  if (auto || !box) return;
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight}px`;
};

export function placeText(n, chat) {
  const r = chat?.results.find((x) => x.id === n.result);
  const parts = [];
  if (r) parts.push(short(r.title, 44));
  if (n.page && r?.pages !== 1) parts.push(`page ${n.page}`);
  if (n.line) parts.push(`line ${n.line}`);
  if (n.cell) parts.push(n.cell);
  if (n.seconds !== undefined) parts.push(`at ${clock(n.seconds)}`);
  if (n.quote) parts.push(`“${short(n.quote, 60)}”`);
  return parts.join(', ');
}

// Goes to the place a note points at.
export function goToNote(n) {
  ui.hot = n.id;
  if (n.result) {
    ui.layer = null;
    if ((ui.view === 'review' || ui.big) && ui.chat === n.chat) return set({ result: n.result, scrollTo: n.id });
    ui.scrollTo = n.id;
    openResult(n.chat, n.result);
    ui.hot = n.id;
    return;
  }
  if (ui.view !== 'review' || ui.chat !== n.chat) select(n.chat, { tab: 'result', layer: null });
  set({});
}

function Note({ n, where = true }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(n.text);
  const box = useRef();
  const chat = data.chats.get(n.chat);
  const hot = ui.hot === n.id;
  useEffect(() => {
    if (!editing) return;
    box.current?.focus();
    fit(box.current);
  }, [editing]);
  const save = async () => {
    if (text.trim() && text.trim() !== n.text && !(await attempt('note.edit', { note: n.id, text }))) return;
    setEditing(false);
  };
  return html`<div class="note ${hot ? 'hot' : ''}">
    <span class="num">${n.n}</span>
    <div class="words">
      ${editing
        ? html`<div class="write"><label class="sr" for="edit-note">Change the note</label><textarea id="edit-note" ref=${box} rows="1" value=${text} onInput=${(e) => { setText(e.target.value); fit(e.target); }} onKeyDown=${(e) => {
            if (e.key === 'Escape') { setText(n.text); setEditing(false); }
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); }
          }}></textarea><button type="button" aria-label="Save the note" onClick=${save}><${Icon} name="tick" /></button></div>`
        : html`<button type="button" onClick=${() => goToNote(n)}><span class="what">${n.text}</span>${where && placeText(n, chat) ? html`<span class="at">${placeText(n, chat)}</span>` : null}</button>`}
      ${hot && !editing
        ? html`<div class="acts">
            ${n.status === 'draft' ? html`<button type="button" onClick=${() => setEditing(true)}>Edit</button>` : null}
            ${n.status !== 'draft' ? html`<button type="button" onClick=${() => attempt('note.fixed', { note: n.id, on: n.status !== 'fixed' })}>${n.status === 'fixed' ? 'Not fixed yet' : 'Mark as fixed'}</button>` : null}
            <button type="button" onClick=${() => attempt('note.remove', { note: n.id })}>Delete</button>
          </div>`
        : null}
    </div>
    <span class="state ${n.status}">${WORD[n.status]}</span>
  </div>`;
}

export function NoteList({ chat, where = true }) {
  const notes = notesOf(chat.id);
  const [old, setOld] = useState(false);
  const fixed = notes.filter((n) => n.status === 'fixed');
  const live = notes.filter((n) => n.status !== 'fixed');
  return html`<div class="notes">
    ${live.map((n) => html`<${Note} key=${n.id} n=${n} where=${where} />`)}
    ${old ? fixed.map((n) => html`<${Note} key=${n.id} n=${n} where=${where} />`) : null}
    ${fixed.length ? html`<button type="button" class="more" style="padding-left:0" onClick=${() => setOld(!old)}>${old ? 'Hide fixed notes' : `Show ${count(fixed.length, 'fixed note')}`}</button>` : null}
  </div>`;
}

const FIELDS = ['result', 'x', 'y', 'of', 'page', 'line', 'cell', 'seconds', 'quote'];

// The one box where notes are written. A click on a result aims it at that spot.
export function NoteBox({ chat, placeholder = 'Write a note' }) {
  const placing = ui.placing?.chat === chat.id ? ui.placing : null;
  const text = ui.drafts[chat.id] ?? '';
  const busy = useRef(false);
  const box = useRef();
  useEffect(() => {
    if (placing) box.current?.focus({ preventScroll: true });
  }, [placing?.key]);
  useEffect(() => fit(box.current), [text, chat.id]);
  const write = (words) => {
    ui.drafts = { ...ui.drafts, [chat.id]: words };
    set({});
  };
  const add = async () => {
    // Read what is typed right now: Enter can come before the last letters were drawn.
    const words = (ui.drafts[chat.id] ?? '').trim();
    if (!words || busy.current) return;
    busy.current = true;
    const { last } = rounds(chat);
    const spot = ui.placing?.chat === chat.id ? ui.placing : null;
    const at = spot ? Object.fromEntries(FIELDS.filter((f) => spot[f] !== undefined).map((f) => [f, spot[f]])) : last.length === 1 ? { result: last[0].id } : {};
    const made = await attempt('note.add', { chat: chat.id, text: words, ...at });
    busy.current = false;
    if (!made) return;
    write('');
    set({ placing: null, sent: null });
  };
  if (chat.machine) return null; // a note goes out as a message, and the board can not write there
  return html`<div>
    ${placing
      ? html`<div class="placing-at" style="margin-bottom:6px"><span class="num" style="background:var(--prim);color:#fff">${placing.n}</span><span class="grow cut">${placeText(placing, chat) || 'Here'}</span><button type="button" class="ghost" style="width:22px;height:22px" aria-label="Cancel this note" onClick=${() => set({ placing: null })}><${Icon} name="close" size="13" /></button></div>`
      : null}
    <div class="write ${placing ? 'placing' : ''}">
      <label class="sr" for="note-box">${placing ? 'What should change here?' : placeholder}</label>
      <textarea id="note-box" ref=${box} rows="1" value=${text} placeholder=${placing ? 'What should change here?' : placeholder} onInput=${(e) => write(e.target.value)} onKeyDown=${(e) => {
        if (e.key === 'Escape' && placing) set({ placing: null });
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          add();
        }
      }}></textarea>
      <button type="button" aria-label="Add note" disabled=${!text.trim()} onClick=${add}><${Icon} name="send" /></button>
    </div>
  </div>`;
}

// Points the note box at a spot on a result.
export function place(chat, spot) {
  if (chat.machine) return;
  const n = Math.max(0, ...notesOf(chat.id).map((x) => x.n)) + 1;
  set({ placing: { ...spot, chat: chat.id, n, key: `${Date.now()}` }, sideTab: 'notes', low: false, hot: null });
}

export function SendNotes({ chat, big = false }) {
  const drafts = draftsOf(chat.id).length;
  const pick = pickOf(chat.id);
  const choice = Boolean(pick && !pick.sent);
  const busy = ui.sending.has(chat.id);
  if (!drafts && !choice) return null;
  const send = async () => {
    if (ui.sending.has(chat.id)) return;
    ui.sending.add(chat.id);
    set({});
    const done = await attempt('notes.send', { chat: chat.id });
    ui.sending.delete(chat.id);
    set({ hot: null, ...(done ? { sent: chat.id } : {}) });
    if (done) reacted(chat.id);
    if (done && ui.view !== 'review') toast(chat.state === 'running' ? 'Sent. The chat reads it when it finishes what it is doing.' : 'Sent. The chat is working on it.');
  };
  const words = choice && drafts ? `Send choice and ${count(drafts, 'note')}` : choice ? 'Send choice to the chat' : `Send ${count(drafts, 'note')} to the chat`;
  return html`<div style="display:flex;flex-direction:column;gap:6px">
    <button type="button" class="btn blue wide ${big ? 'big' : ''}" disabled=${busy} onClick=${send}>${busy ? 'Sending' : words}</button>
    ${chat.waits ? html`<p class="hint">It waits for an answer in T3 first, then reads this.</p>` : chat.state === 'running' ? html`<p class="hint">It is working. It reads this as its next message.</p>` : null}
  </div>`;
}

// Every note, chat by chat. What is not sent yet comes first.
export function AllNotes({ hint = 'Open a result in Review and click where something should change.' }) {
  const byChat = new Map();
  for (const n of data.notes) byChat.set(n.chat, [...(byChat.get(n.chat) ?? []), n]);
  const rank = (list) => (list.some((n) => n.status === 'draft') ? 0 : list.some((n) => n.status !== 'fixed') ? 1 : 2);
  const last = (list) => list.reduce((a, n) => (n.at > a ? n.at : a), '');
  const groups = [...byChat].filter(([id]) => data.chats.has(id)).sort(([, a], [, b]) => rank(a) - rank(b) || (last(a) < last(b) ? 1 : -1));
  if (!groups.length) return html`<div class="empty"><b>No notes yet</b><span>${hint}</span></div>`;
  return groups.map(([id]) => {
    const chat = data.chats.get(id);
    return html`<section class="notes-of" key=${id}>
      <header><${Tile} project=${project(chat.project)} size="20" /><button type="button" class="grow cut" onClick=${() => (ui.view === 'review' ? go('review', id) : select(id, { tab: 'result', layer: null }))}>${chat.title}</button></header>
      <${NoteList} chat=${chat} />
      <${SendNotes} chat=${chat} />
    </section>`;
  });
}
export const liveNotes = () => data.notes.filter((n) => n.status !== 'fixed' && data.chats.has(n.chat)).length;
export const unsentNotes = () => data.notes.filter((n) => n.status === 'draft' && data.chats.has(n.chat)).length;
