// The review view: what waits for you on the left, the results side by side in the middle, your notes on the right.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, AskActs, coverShape, Icon, kindName, noteOf, Picture, Status, Strip } from './bits.js';
import { attempt, chats, cover, data, go, inFilter, isActive, isVisual, notesOf, onDevice, openResult, pickOf, rounds, select, set, sortActive, sortNewest, ui } from './data.js';
import { machineName, staysThere } from './machines.js';
import { NoteBox, NoteList, SendNotes } from './notes.js';
import { Reply, Talk } from './talk.js';
import { naturalWidth, Viewer } from './viewer.js';

const wide = matchMedia('(min-width: 861px)');
const SEEN_SHOWN = 8;
const EARLIER_SHOWN = 24;
const ZOOMS = [1, 1.5, 2, 3, 4];

// What is finished comes before what is still being worked on.
export function waiting() {
  const list = sortActive(chats().filter((c) => isActive(c) && c.results.length && inFilter(c)));
  return [...list.filter((c) => c.state !== 'running'), ...list.filter((c) => c.state === 'running')];
}

// The results on stage: the newest round, or an earlier one when you opened it.
export function onStage(chat) {
  const { last, before } = rounds(chat);
  const opened = before.find((r) => r.id === ui.result);
  const list = opened ? [...before.filter((r) => r.run === opened.run)].reverse() : last;
  const compare = list.length > 1 && list.length <= 4 && list.every(isVisual) && wide.matches;
  const side = list.length > 1 && (ui.layout === 'auto' ? compare : ui.layout === 'side');
  return { list, before, earlier: Boolean(opened), side, current: list.find((r) => r.id === ui.result) ?? list[0] };
}

function Item({ chat }) {
  const { shown, more } = cover(chat);
  return html`<button type="button" class="item ${ui.chat === chat.id ? 'sel' : ''}" aria-pressed=${ui.chat === chat.id} onClick=${() => go('review', chat.id)}>
    <span class="art" style=${coverShape(shown)}><${Strip} shown=${shown} more=${more} /></span>
    <span class="text"><span class="title">${chat.title}</span><${Status} chat=${chat} lines=${1} /></span>
  </button>`;
}

function Queue() {
  const list = waiting();
  const here = new Set(list.map((c) => c.id));
  const seen = sortNewest(chats().filter((c) => c.results.length && !here.has(c.id) && !isActive(c) && ui.filter === 'all' && onDevice(c)));
  const all = ui.open['queue-seen'];
  const current = data.chats.get(ui.chat);
  const box = useRef();
  useEffect(() => box.current?.querySelector('.item.sel')?.scrollIntoView({ block: 'nearest' }), [ui.chat]);
  const lead = current?.results.length && !here.has(current.id) ? current : null;
  return html`<nav class="queue ${ui.queue ? 'show' : ''}" aria-label="To review" ref=${box}>
    ${lead ? html`<h2 class="label">Open now</h2><${Item} chat=${lead} />` : null}
    <h2 class="label">To review</h2>
    ${list.map((c) => html`<${Item} key=${c.id} chat=${c} />`)}
    ${list.length ? null : html`<p class="more">Nothing is waiting.</p>`}
    ${seen.length > (lead ? 1 : 0)
      ? html`<h2 class="label">Seen before</h2>${(all ? seen : seen.slice(0, SEEN_SHOWN)).filter((c) => c !== lead).map((c) => html`<${Item} key=${c.id} chat=${c} />`)}
          ${seen.length > SEEN_SHOWN && !all ? html`<button type="button" class="more" onClick=${() => { ui.open['queue-seen'] = true; set({}); }}>Show ${seen.length - SEEN_SHOWN} more</button>` : null}`
      : null}
  </nav>`;
}

function Option({ chat, r, many, side, zoom, room }) {
  const pick = pickOf(chat.id);
  const chosen = pick?.result === r.id;
  const notes = notesOf(chat.id).filter((n) => n.result === r.id);
  if (ui.placing?.chat === chat.id && ui.placing.result === r.id) notes.push(ui.placing);
  const choose = () => attempt('pick', { chat: chat.id, result: chosen && !pick.sent ? null : r.id }).then(() => set({ sent: null }));
  const word = chosen ? (many ? 'Chosen' : 'Approved') : many ? 'Choose this' : 'Looks good';
  const flat = isVisual(r) && r.kind !== 'video';
  const width = Math.round(naturalWidth(r));
  const caption = html`<div class="cap" style=${side ? `position:sticky;left:0;max-width:min(100%, ${Math.max(width, 320)}px)` : ''}>
      <div class="says">${side || !many ? html`<h3>${r.title}</h3>` : null}<div class="meta"><span>${kindName(r)}</span>
        ${r.kind === 'link' ? null : html`<a href=${r.kind === 'page' ? `${r.src}/page/` : `${r.src}/file`} target="_blank" rel="noopener">Open alone</a><a href=${`${r.src}/file?download`}>Download</a>`}</div>
        ${r.about ? html`<dl class="about">${r.about.map((a) => html`<div>${a.label ? html`<dt>${a.label}</dt>` : null}<dd>${a.text}</dd></div>`)}</dl>` : null}</div>
      ${chat.machine ? null : html`<button type="button" class="btn line ${chosen ? 'chosen' : ''}" aria-pressed=${chosen} onClick=${choose}>${chosen ? html`<${Icon} name="tick" size="15" />` : null}${word}</button>`}
    </div>`;
  const viewer = html`<div style="width:calc(min(100%, ${width}px) * ${flat ? zoom : 1})"><${Viewer} chat=${chat} r=${r} notes=${notes} chosen=${chosen} zoom=${zoom} using=${ui.using} side=${side} sharp=${Math.min(width, room) * zoom * devicePixelRatio} /></div>`;
  // Side by side, the pictures line up and the words stand below. On its own, the words come first.
  return html`<article class="option ${side ? '' : 'one'}" data-result=${r.id}>${side ? [viewer, caption] : [caption, viewer]}</article>`;
}

function Earlier({ chat, before, shownRun }) {
  const list = before.filter((r) => r.run !== shownRun);
  if (!list.length) return null;
  const all = ui.open[`earlier-${chat.id}`];
  const rest = all ? 0 : list.length - EARLIER_SHOWN;
  return html`<section class="earlier"><h3 class="label">Earlier results</h3><div class="list">
    ${(all ? list : list.slice(0, EARLIER_SHOWN)).map((r) => html`<button type="button" class="shot" key=${r.id} onClick=${() => openResult(chat.id, r.id)}><span class="frame" style="display:block;aspect-ratio:1/.62"><span class="inner"><${Picture} r=${r} /></span></span><span class="name cut" style="max-width:100%">${r.title}</span><span class="fa" style="margin-top:-4px;font-size:12px">${ago(r.at) === 'now' ? 'just now' : `${ago(r.at)} ago`}</span></button>`)}
  </div>${rest > 0 ? html`<button type="button" class="more" style="margin-top:10px" onClick=${() => { ui.open[`earlier-${chat.id}`] = true; set({}); }}>Show ${rest} more</button>` : null}</section>`;
}

export function Stage({ chat }) {
  const stage = useRef();
  const [space, setSpace] = useState(0);
  useLayoutEffect(() => {
    // In steps, so dragging the window edge does not load every picture again and again.
    const measure = () => setSpace(Math.ceil((stage.current.clientWidth - 40) / 80) * 80);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(stage.current);
    return () => watcher.disconnect();
  }, []);
  const { list, before, earlier, side, current } = onStage(chat);
  const zoom = ui.zoom ?? 1;
  const shown = side ? list : [current];
  const flat = shown.some((r) => isVisual(r) && r.kind !== 'video');
  const pages = shown.some((r) => r.kind === 'page');
  useEffect(() => {
    stage.current.scrollTo(0, 0);
    ui.zoom = 1;
    ui.using = false;
  }, [chat.id, current.id]);

  // Bring a note's pin into view. Pictures and pages may still be loading, so try a few times.
  useEffect(() => {
    if (!ui.scrollTo) return;
    const wanted = ui.scrollTo;
    let tries = 0;
    const timer = setInterval(() => {
      const pin = stage.current?.querySelector(`[data-pin="${wanted}"]`);
      if (pin && tries > 1) pin.scrollIntoView({ block: 'center', inline: 'center', behavior: tries > 2 ? 'auto' : 'smooth' });
      if (++tries > 6 || (pin && tries > 3)) {
        clearInterval(timer);
        if (ui.scrollTo === wanted) ui.scrollTo = null;
      }
    }, 120);
    return () => clearInterval(timer);
  }, [ui.scrollTo, chat.id]);

  // Pinching on a trackpad zooms the result under the pointer.
  useEffect(() => {
    const box = stage.current;
    const wheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const next = Math.min(4, Math.max(1, (ui.zoom ?? 1) * Math.exp(-event.deltaY * 0.01)));
      if (next === ui.zoom) return;
      const at = box.getBoundingClientRect();
      const [x, y] = [event.clientX - at.left, event.clientY - at.top];
      const grow = next / (ui.zoom ?? 1);
      const [left, top] = [(box.scrollLeft + x) * grow - x, (box.scrollTop + y) * grow - y];
      set({ zoom: next });
      requestAnimationFrame(() => requestAnimationFrame(() => box.scrollTo(left, top)));
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, []);

  const step = (by) => {
    const at = ZOOMS.findIndex((z) => z >= zoom - 0.01);
    set({ zoom: ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (at < 0 ? ZOOMS.length - 1 : at) + by))] });
  };
  const sub = chat.state === 'needs' ? noteOf(chat) : chat.ask || chat.line;
  return html`<main class="stage" ref=${stage}>
    <header>
      <h2>${chat.title}</h2>
      ${sub ? html`<p class="sub">${sub}</p>` : null}
      <${AskActs} chat=${chat} />
    </header>
    ${earlier ? html`<div class="chips"><button type="button" class="btn line" style="height:30px" onClick=${() => openResult(chat.id)}><${Icon} name="back" size="14" />Back to the newest</button></div>` : null}
    ${list.length > 1 && !side ? html`<div class="chips" role="tablist" aria-label="Results">${list.map((r) => html`<button type="button" role="tab" class="chip" key=${r.id} aria-selected=${r === current} onClick=${() => set({ result: r.id, placing: null })}>${isVisual(r) && r.v ? html`<span class="mini"><${Picture} r=${r} /></span>` : null}<span class="cut">${r.title}</span></button>`)}</div>` : null}
    <div class="options" style="grid-template-columns:${side ? `repeat(${Math.min(list.length, 4)}, minmax(${list.length > 2 ? 230 : 280}px, 1fr))` : 'minmax(0, 1fr)'}">
      ${space ? shown.map((r) => html`<${Option} key=${r.id} chat=${chat} r=${r} many=${list.length > 1} side=${side} zoom=${zoom} room=${side ? space / Math.min(list.length, 4) : space} />`) : null}
    </div>
    <${Earlier} chat=${chat} before=${earlier ? [...rounds(chat).last, ...before] : before} shownRun=${list[0].run} />
    ${flat || pages
      ? html`<div class="floaty" role="toolbar" aria-label="View">
          ${pages ? html`<button type="button" aria-pressed=${!ui.using} onClick=${() => set({ using: false })}><${Icon} name="pin" size="14" />Add notes</button><button type="button" aria-pressed=${Boolean(ui.using)} onClick=${() => set({ using: true, placing: null })}><${Icon} name="cursor" size="14" />Use the page</button><i></i>` : null}
          <button type="button" aria-label="Zoom out" disabled=${zoom <= 1} onClick=${() => step(-1)}>−</button><button type="button" aria-label="Back to fit" style="min-width:48px" onClick=${() => set({ zoom: 1 })}>${Math.round(zoom * 100)}%</button><button type="button" aria-label="Zoom in" onClick=${() => step(1)}>+</button>
        </div>`
      : null}
  </main>`;
}

export function Side({ chat }) {
  const notes = notesOf(chat.id);
  const next = ui.view === 'review' && waiting().find((c) => c.id !== chat.id);
  const tab = ui.sideTab;
  const sent = ui.sent === chat.id;
  return html`<aside class="side ${ui.low ? 'low' : ''}" aria-label="Notes and chat">
    <div class="tabs" role="tablist">
      <button type="button" role="tab" aria-selected=${tab === 'notes'} onClick=${() => set({ sideTab: 'notes', low: false })}>Notes${notes.length ? ` ${notes.length}` : ''}</button>
      <button type="button" role="tab" aria-selected=${tab === 'chat'} onClick=${() => set({ sideTab: 'chat', low: false })}>Chat</button>
      <button type="button" class="ghost only-narrow" aria-label=${ui.low ? 'Open' : 'Fold'} onClick=${() => set({ low: !ui.low })}><${Icon} name=${ui.low ? 'up' : 'down'} /></button>
    </div>
    ${tab === 'chat'
      ? html`<div class="scroll"><${Talk} key=${chat.id} chat=${chat} /></div><div class="foot"><${Reply} chat=${chat} /></div>`
      : html`<div class="scroll">
            ${notes.length ? html`<${NoteList} chat=${chat} />` : ui.placing ? null : html`<p class="mu" style="font-size:13.5px;line-height:20px">${chat.machine ? `This chat runs on ${machineName(chat.machine)}. Read it under Chat, answer it in the T3 app.` : 'Click the result where something should change.'}</p>`}
          </div>
          <div class="foot">
            <${NoteBox} chat=${chat} />
            ${sent ? html`<p class="sent"><${Icon} name="check" /><span>Sent. ${chat.state === 'running' ? 'The chat is working on it.' : 'The chat has it.'}</span></p>` : null}
            <${SendNotes} chat=${chat} big=${true} />
            ${sent && next ? html`<button type="button" class="btn line wide big" onClick=${() => go('review', next.id)}><span class="cut">Next: ${next.title}</span></button>` : null}
          </div>`}
  </aside>`;
}

export function Review() {
  const chat = data.chats.get(ui.chat);
  const show = chat?.results.length ? chat : null;
  // Coming here without a chat opens the first one that waits.
  useEffect(() => {
    if (show) return;
    const first = waiting()[0] ?? sortNewest(chats().filter((c) => c.results.length))[0];
    if (first && !location.hash.startsWith('#/review/')) {
      history.replaceState(null, '', `#/review/${encodeURIComponent(first.id)}`);
      select(first.id, { panel: false });
    }
  });
  return html`<div class="review">
    <${Queue} />
    ${ui.queue ? html`<div class="veil" style="z-index:11" onClick=${() => set({ queue: false })}></div>` : null}
    ${show ? html`<${Stage} key=${chat.id} chat=${chat} />` : html`<main class="stage"><div class="empty"><b>${chat ? 'Nothing to look at in this chat yet' : 'Nothing to review'}</b><span>${chat?.machine ? staysThere(chat) : chat ? 'Results show up here when the agent makes something.' : 'When a chat makes something, it shows up here.'}</span></div></main>`}
  </div>`;
}
// The notes column stands next to the header, at full height.
export function ReviewSide() {
  const chat = data.chats.get(ui.chat);
  return chat ? html`<${Side} chat=${chat} />` : null;
}
