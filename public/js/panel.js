// The side panel in Columns: the selected chat's result, its messages, and all notes.
import { html } from '../vendor/preact-htm.js';
import { AskActs, count, Icon, kindName, Mark, openMenu, Picture, Pins, ratioOf, Settle, Snooze, Star, Status, t3Link, Tile } from './bits.js';
import { closePanel, company, data, go, isActive, isVisual, notesOf, project, rounds, select, set, ui } from './data.js';
import { staysThere, Where } from './machines.js';
import { AllNotes, liveNotes, NoteBox, NoteList, SendNotes } from './notes.js';
import { Quick, Reply, Talk } from './talk.js';

const TABS = [['result', 'Result'], ['chat', 'Chat'], ['notes', 'Notes']];

export function Panel() {
  const chat = data.chats.get(ui.chat);
  const tab = ui.tab;
  const notes = liveNotes();
  return html`${ui.panel ? html`<div class="drawer-back" onClick=${closePanel}></div>` : null}
  <aside class="panel ${ui.panel ? '' : 'shut'}" aria-label="Result, chat and notes">
    <div class="tabs" role="tablist">
      ${TABS.map(([id, name]) => html`<button type="button" role="tab" aria-selected=${tab === id} onClick=${() => set({ tab: id, placing: null })}>${name}${id === 'notes' && notes ? ` ${notes}` : ''}</button>`)}
      <button type="button" class="ghost only-narrow" aria-label="Close" onClick=${closePanel}><${Icon} name="close" /></button>
    </div>
    ${tab === 'notes' ? html`<div class="scroll"><${AllNotes} /></div>` : !chat ? html`<div class="scroll"><div class="empty"><b>Nothing selected</b><span>Pick a chat to see what it made.</span></div></div>` : tab === 'chat' ? html`<${ChatTab} chat=${chat} />` : html`<${ResultTab} chat=${chat} />`}
  </aside>`;
}

export function Head({ chat, note = false }) {
  return html`<div class="titlebox">
    <h2>${chat.title}</h2>
    <div class="where"><span>${project(chat.project)?.title}</span><${Status} chat=${chat} note=${note} /><${Where} chat=${chat} /></div>
    <div class="tools">
      <${Star} chat=${chat} />
      <button type="button" class="ghost" title="Move to a folder" aria-label="Move to a folder" aria-expanded=${ui.menu?.kind === 'move'} onClick=${(e) => openMenu(e, 'move', chat.id)}><${Icon} name="folder" /></button>
      <${Snooze} chat=${chat} /><${Settle} chat=${chat} />
      <a class="ghost text" href=${t3Link(chat)} title="Open this chat in T3" style="text-decoration:none">Open in T3 <${Icon} name="out" size="13" /></a>
    </div>
  </div>`;
}

// The newest results, large enough to recognise. A click opens them in Review.
function Shots({ chat }) {
  const { last, before } = rounds(chat);
  if (!last.length) {
    if (!chat.read) return html`<div class="empty"><b>${chat.state === 'done' ? 'Not read yet' : 'Reading the chat'}</b><span>${chat.state === 'done' ? 'Open the chat tab to load this one.' : 'Its results show up here.'}</span></div>`;
    if (chat.machine) return html`<div class="empty"><b>Nothing to look at in this chat</b><span>${staysThere(chat)}</span></div>`;
    return html`<div class="empty"><b>${chat.state === 'running' ? 'No result yet' : 'Nothing to look at in this chat'}</b><span>${chat.state === 'running' ? 'It appears here as soon as the agent makes something.' : 'Pages, pictures, PDFs and documents it makes show up here.'}</span></div>`;
  }
  const visual = last.filter(isVisual);
  const row = visual.length === last.length && last.length > 1 && last.length <= 3;
  const columns = last.length === 1 ? 1 : row ? last.length : 2;
  const tall = row ? Math.min(1.9, Math.max(...last.map(ratioOf))) : 0;
  const shown = last.slice(0, 8);
  const notes = notesOf(chat.id);
  return html`<div class="shots" style="grid-template-columns:repeat(${columns}, minmax(0, 1fr))">
    ${shown.map((r) => {
      const ratio = columns === 1 ? Math.min(1.35, Math.max(0.42, ratioOf(r))) : row ? tall : isVisual(r) ? Math.min(1, Math.max(0.42, ratioOf(r))) : 0.68;
      return html`<button type="button" class="shot" key=${r.id} aria-label=${`Review ${r.title}`} onClick=${() => go('review', chat.id, r.id)}>
        <span class="frame" style="display:block;aspect-ratio:1/${ratio}"><span class="inner"><${Picture} r=${r} width=${columns === 1 ? 960 : 480} /></span><${Pins} notes=${notes.filter((n) => n.result === r.id)} r=${r} ratio=${ratio} size=${columns > 1 ? 'small' : ''} /></span>
        <span class="name cut" style="max-width:100%">${r.title}${columns === 1 ? html`<span class="fa">${` · ${kindName(r)}`}</span>` : null}</span>
      </button>`;
    })}
  </div>
  ${last.length > shown.length || before.length ? html`<button type="button" class="more" style="margin:-8px 0 0 -7px" onClick=${() => go('review', chat.id)}>${[last.length > shown.length ? `${last.length - shown.length} more` : '', before.length ? `${count(before.length, 'earlier result')}` : ''].filter(Boolean).join(' and ')} in Review</button>` : null}`;
}

// The chats that sent something to this one or got something from it.
export function Company({ chat }) {
  const list = company(chat).sort((a, b) => b.start - a.start || (a.chat.at < b.chat.at ? 1 : -1));
  if (!list.length) return null;
  const how = (c, start) => (!start ? '' : chat.by === c.id ? 'started this one' : 'started by this one');
  return html`<div><h3 class="label" style="margin-bottom:4px">Works with</h3><div class="company">${list.slice(0, 6).map(({ chat: c, start }) => html`<button type="button" key=${c.id} title=${c.title} onClick=${() => select(c.id, { tab: 'result' })}><${Tile} project=${project(c.project)} size="18" /><span class="grow cut">${c.title}</span>${isActive(c) ? html`<${Mark} chat=${c} />` : null}${start ? html`<span class="fa">${how(c, start)}</span>` : null}</button>`)}</div></div>`;
}

function ResultTab({ chat }) {
  const mine = notesOf(chat.id);
  const says = chat.state === 'needs' ? chat.note : chat.state === 'idle' && chat.ask ? chat.ask : chat.state === 'ready' || chat.state === 'running' ? chat.note : chat.line;
  return html`<div class="scroll">
    <${Head} chat=${chat} />
    ${says ? html`<div class="asks"><p>${says}</p><${AskActs} chat=${chat} /></div>` : null}
    <${Shots} chat=${chat} />
    <div class="two">
      ${chat.results.length ? html`<button type="button" class="btn white" onClick=${() => go('review', chat.id)}>Open review</button>` : null}
      <button type="button" class="btn line" onClick=${() => set({ tab: 'chat' })}>Open chat</button>
    </div>
    ${mine.length ? html`<div><h3 class="label">Your notes on this</h3><${NoteList} chat=${chat} /></div>` : null}
  </div>
  <div class="foot"><${SendNotes} chat=${chat} /><${NoteBox} chat=${chat} placeholder=${chat.results.length ? 'Add a note on this result' : 'Add a note'} /></div>`;
}

function ChatTab({ chat }) {
  return html`<div class="above"><${Head} chat=${chat} /></div><div class="scroll"><${Talk} key=${chat.id} chat=${chat} /></div>
  <div class="foot"><${Quick} key=${chat.id} chat=${chat} /><${Reply} chat=${chat} /></div>`;
}
