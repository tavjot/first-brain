// One chat, large: the conversation with the box to write at the bottom, as in T3, and next to it what the
// chat made, your notes and who it works with. The studio opens this in the place of its bubble.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, count, hasText, Icon, kindName, openMenu, Picture, Pins, ratioOf, Settle, Sheet, Snooze, Star, t3Link, Tile } from './bits.js';
import { changeIdea, closePanel, company, data, isVisual, move, newIdea, notesOf, openResult, project, rounds, set, ui } from './data.js';
import { ideasOn } from './ideas.js';
import { fit, NoteList, SendNotes } from './notes.js';
import { Company } from './panel.js';
import { untilWhen } from './snooze.js';
import { Quick, Reply, Talk } from './talk.js';
import { besideChat } from './topics.js';

const touch = matchMedia('(pointer: coarse)');

const standing = (chat) => {
  if (chat.state === 'done') return 'settled';
  if (chat.snoozed) return `snoozed ${untilWhen(chat.snoozed)}`;
  const word = { needs: 'waits for you', running: 'is working', ready: 'is ready' }[chat.state] ?? 'is quiet';
  return `${word}, ${ago(chat.at) === 'now' ? 'just now' : `${ago(chat.at)} ago`}`;
};

export function RoomHead({ chat, idea, hint }) {
  const list = ui.round?.list ?? [];
  const at = list.indexOf(chat.id);
  const p = project(chat.project);
  return html`<header class="room-head">
    <${Tile} project=${p} size="22" /><span class="of cut">${p?.title}</span><i class="slash">/</i><h2 class="cut">${chat.title}</h2><span class="mu when cut">${standing(chat)}</span>
    <span class="grow"></span>
    ${list.length > 1 && at >= 0 ? html`<span class="mu place">${at + 1} of ${list.length}</span><button type="button" class="ghost" aria-label="Previous question (K)" title="Previous (K)" disabled=${at === 0} onClick=${() => move(-1)}><${Icon} name="back" /></button><button type="button" class="ghost" aria-label="Next question (J)" title="Next (J)" disabled=${at === list.length - 1} onClick=${() => move(1)}><${Icon} name="chevron" /></button><i class="bar-line"></i>` : null}
    <button type="button" class="ghost all-of" aria-label="More" title="More" onClick=${(e) => openMenu(e, 'chat', chat.id)}><${Icon} name="more" size="18" /></button>
    <div class="more-of"><${Icon} name="more" size="18" /><div>
      <button type="button" class="ghost" title="Write an idea about this chat" aria-label="Write an idea about this chat" onClick=${idea}><${Icon} name="idea" /></button>
      <button type="button" class="ghost" title="Move to a folder" aria-label="Move to a folder" onClick=${(e) => openMenu(e, 'move', chat.id)}><${Icon} name="folder" /></button>
      <${Star} chat=${chat} size="16" />
      <${Snooze} chat=${chat} /><${Settle} chat=${chat} />
      <a class="ghost" href=${t3Link(chat)} title="Open this chat in T3" aria-label="Open this chat in T3"><${Icon} name="out" /></a>
    </div></div>
    <button type="button" class="ghost" aria-label="Close" title=${hint} onClick=${closePanel}><${Icon} name="close" size="18" /></button>
  </header>`;
}

// The results of the newest answer, in up to two columns. A click opens one as large as it gets.
const SHOWN = 6;
function Made({ chat }) {
  const { last, before } = rounds(chat);
  const notes = notesOf(chat.id);
  if (!last.length && !before.length) return chat.read ? null : html`<p class="mu">Reading the chat</p>`;
  const shown = last.slice(0, SHOWN);
  const more = [last.length > SHOWN ? `${last.length - SHOWN} more` : '', before.length ? count(before.length, 'earlier result') : ''].filter(Boolean).join(' and ');
  return html`<div class="made ${shown.length > 1 ? 'pair' : ''}">${shown.map((r) => {
    const ratio = Math.min(0.72, Math.max(0.3, ratioOf(r)));
    return html`<figure key=${r.id}><button type="button" class="frame ${hasText(r) ? 'text' : ''}" aria-label=${`Open ${r.title}`} style=${hasText(r) ? '' : `aspect-ratio:1/${isVisual(r) ? ratio : 0.3}`} onClick=${() => openResult(chat.id, r.id)}>${hasText(r) ? html`<${Sheet} r=${r} />` : html`<${Picture} r=${r} width=${960} />`}<${Pins} notes=${notes.filter((n) => n.result === r.id && isVisual(r))} r=${r} ratio=${ratio} size="small" /></button><figcaption><span class="cut">${r.title}</span><span class="fa">${kindName(r)}</span></figcaption></figure>`;
  })}</div>${more ? html`<button type="button" class="more" style="align-self:flex-start;margin-left:-7px" onClick=${() => openResult(chat.id)}>Show ${more}</button>` : null}`;
}

// A thought that comes up while you read. It is tied to this chat and waits in Thinking.
function NewIdea({ chat, close }) {
  const [id, setId] = useState(null);
  const [text, setText] = useState('');
  const box = useRef();
  useEffect(() => box.current?.focus(), []);
  useEffect(() => fit(box.current), [text]);
  const write = (words) => {
    setText(words);
    if (id) changeIdea(id, { text: words });
    else setId(newIdea(words, [`chat:${chat.id}`]));
  };
  return html`<div class="write idea-here"><${Icon} name="idea" size="17" /><label class="sr" for="idea-here">Your idea about this chat</label><textarea id="idea-here" ref=${box} rows="1" value=${text} placeholder="What are you thinking? It is tied to this chat." onInput=${(e) => write(e.target.value)} onKeyDown=${(e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.isComposing)) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }}></textarea><button type="button" class="go" onClick=${close}>Done</button></div>`;
}

/** What stands next to the conversation: 'with' results, a 'few' words, or nothing. */
export const besideOf = (chat) => (chat.results.length ? 'with' : besideChat(chat) || notesOf(chat.id).length || ideasOn(`chat:${chat.id}`).some((s) => s.text.trim()) || company(chat).length ? 'few' : '');

export function Room({ chat, hint }) {
  const list = ui.round?.list ?? [];
  const queued = list.includes(chat.id) && chat.state === 'needs' && ui.round.did[chat.id] !== 'said';
  const others = list.some((id) => id !== chat.id && data.chats.get(id)?.state === 'needs' && ui.round.did[id] !== 'said');
  const [idea, setIdea] = useState(false);
  const [side, setSide] = useState(false); // in a narrow window only one of the two has room
  useEffect(() => {
    // Ready to type, except where that would open a keyboard over everything.
    if (!touch.matches) set({ focusReply: chat.id });
  }, [chat.id]);
  const beside = besideOf(chat);
  const keeps = besideChat(chat); // whoever leads has a list
  const ideas = ideasOn(`chat:${chat.id}`).filter((s) => s.text.trim());
  const notes = notesOf(chat.id);
  return html`<${RoomHead} chat=${chat} hint=${hint} idea=${() => setIdea(true)} />
    <div class="room"><div class="room-in ${beside} ${keeps ? 'keeps' : ''} ${side ? 'turned' : ''}">
      ${beside ? html`<div class="seg which" role="group" aria-label="Show"><button type="button" aria-pressed=${!side} onClick=${() => setSide(false)}>Chat</button><button type="button" aria-pressed=${side} onClick=${() => setSide(true)}>${keeps?.name ?? (chat.results.length ? count(chat.results.length, 'result') : 'More')}</button></div>` : null}
      <div class="talking">
        <div class="scroll"><${Talk} key=${chat.id} chat=${chat} /></div>
        <footer>
          ${idea ? html`<${NewIdea} chat=${chat} close=${() => { setIdea(false); set({ focusReply: chat.id }); }} />` : null}
          <${Quick} key=${chat.id} chat=${chat} />
          <${Reply} chat=${chat} next=${queued ? (others ? 'Send, next question' : 'Send') : ''} />
        </footer>
      </div>
      ${beside ? html`<div class="beside">
        ${keeps?.view}
        ${chat.results.length ? html`<${Made} chat=${chat} />` : null}
        ${notes.length ? html`<section><h3 class="label">Your notes on this</h3><${NoteList} chat=${chat} /><${SendNotes} chat=${chat} /></section>` : null}
        ${ideas.length ? html`<section><h3 class="label">Your ideas about this</h3>${ideas.map((s) => html`<button type="button" class="more thought" key=${s.id} onClick=${() => { closePanel(); set({ idea: s.id }); }}><${Icon} name="idea" size="15" />${s.text}</button>`)}</section>` : null}
        <${Company} chat=${chat} />
      </div>` : null}
    </div></div>`;
}
