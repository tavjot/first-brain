// The lists of the topic chats on the map: the number on a seat, what waits for you above the conductor, and a whole
// list in its window or next to its chat. The lists are files on the server and the board only shows them.
// What stands in them is text and nothing else: it never becomes part of the page.
import { html, useState } from '../vendor/preact-htm.js';
import { COLORS, colorOf, count, Icon } from './bits.js';
import { data, projects, select, set } from './data.js';
import { dueOf, forYou, isOpen, isYours, lostOf, parts, piecesOf, projectCalled } from './lists.js';
import { seated, SEATS } from './studio.js';

const SHOWN = 5;
const nameOf = (topic) => SEATS.find((s) => s.id === topic)?.name ?? 'Decisions';
const listOf = (topic) => data.lists?.of?.[topic];
const fileOf = (topic) => `${data.lists.folder}/lists/${topic}.md`;
const colorFor = (name) => { const p = projectCalled(name, projects()); return p ? COLORS[colorOf(p)] : ''; };
const LOST = { missing: 'is missing', closed: 'can not be read', large: 'is too large to show here' };

const Project = ({ name }) => { const color = colorFor(name); return html`<b class="of-project ${color ? '' : 'none'}" style=${color ? `--c:${color}` : ''}>${name.replace(/^general$/, 'General')}</b>`; };
const wordsOf = (item) => piecesOf(item.what).map((p) => (typeof p === 'string' ? p : p.name || data.chats.get(p.chat)?.title || 'a chat')).join('');

// ---- on the map ----

/** How many things are open on a list, and whether one of them waits for you. */
export function Mark({ topic }) {
  const list = listOf(topic);
  if (!list) return null;
  if (list.lost) return html`<span class="mark lost" title=${`The list ${LOST[list.lost]}`}>?</span>`;
  const open = list.items.filter(isOpen).length;
  const mine = list.items.filter(isYours).length;
  return open || mine ? html`<span class="mark" title=${sumOf(topic)}>${open || ''}${mine ? html`<i></i>` : null}</span>` : null;
}
export function sumOf(topic) {
  const list = listOf(topic);
  if (!list) return '';
  if (list.lost) return `the list ${LOST[list.lost]}`;
  const [open, mine] = [list.items.filter(isOpen).length, list.items.filter(isYours).length];
  return [open ? `${open} open` : 'nothing open', mine ? `${mine} for you` : ''].filter(Boolean).join(', ');
}

/** What waits for you, above the conductor. Nothing is there when nothing waits. */
export const waiting = () => forYou(data.lists).length > 0 || lostOf(data.lists).length > 0;
export function ForYou() {
  const all = forYou(data.lists);
  const lost = lostOf(data.lists);
  const rest = all.length - SHOWN;
  return html`<button type="button" class="tap" aria-label=${`${count(all.length, 'thing')} for you, from all lists`} onClick=${() => set({ sheet: { topic: 'you' } })}></button>
    <h3>${all.length ? html`<i class="sg needs"></i>For you<small>${all.length}</small>` : 'For you'}</h3>
    ${all.slice(0, SHOWN).map((item, i) => { const due = dueOf(item); return html`<p key=${i}><${Project} name=${item.project} /><span class="cut">${wordsOf(item)}</span>${due ? html`<small class=${due.now ? 'now' : ''}>${due.short}</small>` : null}</p>`; })}
    ${rest > 0 || lost.length ? html`<footer>${[rest > 0 ? `${rest} more` : '', lost.length ? `${count(lost.length, 'list')} can not be read` : ''].filter(Boolean).join(', ')}</footer>` : null}`;
}

// ---- a whole list ----

function Words({ text }) {
  return piecesOf(text).map((p, i) => {
    if (typeof p === 'string') return p;
    const chat = data.chats.get(p.chat) ?? data.chats.get(`${p.environment}~${p.chat}`);
    if (chat) return html`<button type="button" class="to-chat" key=${i} title="Open this chat" onClick=${() => select(chat.id)}>${p.name || chat.title}<${Icon} name="chevron" size="12" /></button>`;
    // Settled long ago, or on another computer: T3 may still know it.
    const here = p.environment === data.status.environment;
    return here ? html`<a class="to-chat" key=${i} href=${`#/t3/${encodeURIComponent(p.chat)}`} title="Open this chat in T3">${p.name || 'a chat in T3'}<${Icon} name="out" size="12" /></a>` : html`<span key=${i}>${p.name ? `${p.name} ` : ''}(a chat on another computer)</span>`;
  });
}
function Entry({ item, topic }) {
  const due = item.state === 'done' ? null : dueOf(item);
  const needs = /^(nobody|-)?$/i.test(item.needs) || /^owner$/i.test(item.needs) ? '' : `needs ${item.needs.replace(/^owner\s*[,;:]\s*/i, 'you: ').replace(/^owner\b/i, 'you')}`;
  const link = /t3-thread:/.test(item.extra ?? '');
  const more = [item.state === 'done' ? `done ${item.extra ?? ''}`.trim() : item.extra && !link ? item.extra : '', isYours(item) && item.state === 'doing' ? 'being done' : '', needs, topic ? nameOf(topic) : '', item.from].filter(Boolean);
  return html`<article class="entry ${item.state}"><p><${Project} name=${item.project} /> <${Words} text=${item.what} />${link ? html` <${Words} text=${item.extra.replace(/^\((.*)\)$/, '$1')} />` : null}</p><small>${due ? html`<b class=${due.now ? 'now' : ''}>${due.long}</b>${more.length ? ' · ' : ''}` : null}<${Words} text=${more.join(' · ')} /></small></article>`;
}

/** Everything on one list: what waits for you first, what is done folded away. */
export function List({ topic }) {
  const list = listOf(topic);
  if (data.lists?.none) return html`<p class="mu">No list yet. Your chats can keep one for every topic in <code>${data.lists.folder}</code>, and what needs you then stands above the conductor. The folder <code>examples/conductor</code> of First Brain is a set to begin with.</p>`;
  if (!list) return html`<p class="mu">Reading the list</p>`;
  if (list.lost) return html`<p class="mu lost-list">This list ${LOST[list.lost]}: <code>${fileOf(topic)}</code></p>`;
  const of = parts(list);
  const entries = (items) => items.map((item, i) => html`<${Entry} key=${i} item=${item} />`);
  const SECTIONS = [['you', 'For you'], ['open', 'Open'], ['doing', 'Being done'], ['odd', 'Written in another way'], ['later', 'Later']];
  return html`${list.items.length ? null : html`<p class="mu">Nothing on this list yet.</p>`}
    ${SECTIONS.map(([id, name]) => (of[id].length ? html`<section key=${id} class="entries"><h3 class="label">${id === 'you' ? html`<i class="sg needs"></i>` : null}${name}</h3>${id === 'odd' ? of.odd.map((item, i) => html`<p class="odd" key=${i}>${item.text}</p>`) : entries(of[id])}</section>` : null))}
    ${of.done.length ? html`<details class="entries" key="done"><summary class="label">Done<span>${of.done.length}</span></summary>${entries(of.done)}</details>` : null}
    ${list.more ? html`<p class="mu">${count(list.more, 'more line')} in <code>${fileOf(topic)}</code></p>` : null}`;
}

/** Everything that waits for you. few: only the first ones, until you want the rest. */
export function Yours({ few = false }) {
  const [whole, setWhole] = useState(!few);
  const all = forYou(data.lists);
  const shown = whole ? all : all.slice(0, SHOWN);
  return html`<section class="entries">${few ? html`<h3 class="label"><i class="sg needs"></i>For you</h3>` : null}
    ${all.length ? shown.map((item, i) => html`<${Entry} key=${i} item=${item} topic=${item.topic} />`) : html`<p class="mu">Nothing waits for you on the lists.</p>`}
    ${shown.length < all.length ? html`<button type="button" class="more" onClick=${() => setWhole(true)}>Show all ${all.length}</button>` : null}
    ${lostOf(data.lists).map((topic) => html`<p class="mu lost-list" key=${topic}>The list ${nameOf(topic)} ${LOST[listOf(topic).lost]}: <code>${fileOf(topic)}</code></p>`)}
  </section>`;
}

/** What a list shows when you click its seat, or the words above the conductor. */
export function TopicSheet({ topic }) {
  const yours = topic === 'you';
  const chat = yours ? null : seated().seats.find((s) => s.id === topic)?.chat;
  return html`<header><span class="ink cut">${yours ? 'For you, from all lists' : nameOf(topic)}</span>${!yours && listOf(topic)?.about ? html`<span class="mu when cut">${listOf(topic).about}</span>` : null}<span class="grow"></span>
      ${yours ? null : chat ? html`<button type="button" class="btn line" onClick=${() => select(chat.id)}>Open the chat</button>` : html`<button type="button" class="btn line" onClick=${() => set({ sheet: null, layer: 'seat', seat: topic })}><${Icon} name="plus" size="14" />Start a chat</button>`}
      <button type="button" class="ghost" aria-label="Close" title="Back to the studio (Esc)" onClick=${() => set({ sheet: null })}><${Icon} name="close" size="18" /></button></header>
    <div class="pop-body lists">${yours ? html`<${Yours} />` : html`<${List} topic=${topic} />`}</div>`;
}

/** What belongs next to the chat of somebody who leads. */
export function besideChat(chat) {
  const seat = seated().of.get(chat.id);
  if (!seat) return null;
  if (seat !== 'conductor') return { name: 'List', view: html`<div class="lists"><${List} topic=${seat} /></div>` };
  return waiting() ? { name: 'For you', view: html`<div class="lists"><${Yours} few /></div>` } : null;
}
export const topicName = nameOf;
export const isTopic = (topic) => topic === 'you' || SEATS.some((s) => s.id === topic);
