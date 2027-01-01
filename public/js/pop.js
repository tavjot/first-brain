// What you click on the map blows up right where it is: a chat, a result, or a project with everybody in it.
// The map moves it and makes the room; in here is what stands in it.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, COLORS, colorOf, count, Icon, kindName, noteOf, openMenu, skinOf, Tile } from './bits.js';
import { chats, closeResult, data, project, select, set, ui } from './data.js';
import { between as within } from './forms.js';
import { Where } from './machines.js';
import { onStage, Side, Stage } from './review.js';
import { besideOf, Room } from './room.js';
import { setWindow, windowOf } from './sizes.js';
import { untilWhen } from './snooze.js';
import { studioColor } from './studio.js';
import { isTopic, topicName, TopicSheet } from './topics.js';

const between = (n, from, to) => Math.min(1, Math.max(0, (n - from) / (to - from)));

// ---- a bubble that is blown up ----

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const SMALL = { chat: [400, 300], result: [620, 420], sheet: [320, 220] };

// pop: { id: the bubble it is, color, skin, name, layers }. The last layer is the one you see. link: the map.
export function Pop({ pop, W, H, link }) {
  const box = useRef();
  const kept = useRef([]);
  const [, again] = useState(0);
  const phone = W < 700;
  const own = (l) => (phone ? null : windowOf(l.kind));
  const most = (l) => (phone ? H : own(l) ? Math.min(own(l)[1], H - 44) : l.kind === 'chat' ? Math.min(H - 44, Math.max(560, H * 0.82)) : H - 44);
  const wide = (l) => (phone ? W : Math.min(own(l)?.[0] ?? l.wide(W), W - 72));
  const fixed = (l) => phone || l.full || l.kind === 'chat' || Boolean(own(l));
  const top = pop.layers.at(-1);
  // What lay on top fades away over what comes back.
  kept.current = [...pop.layers, ...kept.current.filter((l) => !pop.layers.some((x) => x.key === l.key)).map((l) => ({ ...l, off: true }))];
  const layerOf = (key) => box.current?.querySelector(`[data-layer="${CSS.escape(key)}"]`);
  const live = useRef();
  live.current = {
    measure() {
      const el = layerOf(top.key);
      if (el) link.size(pop.id, [wide(top), fixed(top) ? most(top) : Math.min(most(top), el.offsetHeight)], top.key);
    },
    // Follows the bubble on the map. { x, y, w, h } in the window, g: from 0, a bubble, to 1, blown up.
    paint({ x, y, w, h, g, o, k, busy }) {
      const el = box.current;
      if (!el) return;
      const at = (n) => (busy ? n.toFixed(1) : Math.round(n));
      Object.assign(el.style, { transform: `translate(${at(x)}px, ${at(y)}px)`, width: `${Math.max(1, w).toFixed(1)}px`, height: `${Math.max(1, h).toFixed(1)}px`, borderRadius: `${(phone ? 20 * (1 - g) : 20 * k + (26 - 20 * k) * between(g, 0, 1)).toFixed(1)}px`, opacity: (between(g, 0, 0.18) * between(o, 0, 1)).toFixed(3) });
      for (const l of kept.current) {
        const inner = layerOf(l.key);
        if (!inner) continue;
        const scale = w / wide(l);
        inner.style.transform = Math.abs(scale - 1) < 0.002 ? '' : `scale(${scale.toFixed(4)})`;
        inner.style.willChange = busy ? 'transform, opacity' : '';
        inner.style.setProperty('--seen', between(g, 0.2, 0.7).toFixed(3));
      }
    },
  };
  useLayoutEffect(() => link.join(pop.id, (o) => live.current.paint(o)), []);
  useLayoutEffect(() => {
    live.current.measure();
    // It follows what is in it: an answer that has just been read makes it taller.
    const watcher = new ResizeObserver(() => live.current.measure());
    watcher.observe(layerOf(top.key));
    return () => watcher.disconnect();
  }, [top.key, W, H]);
  useEffect(() => {
    if (!kept.current.some((l) => l.off)) return;
    const timer = setTimeout(() => {
      kept.current = kept.current.filter((l) => !l.off);
      again((n) => n + 1);
    }, 260);
    return () => clearTimeout(timer);
  }, [pop.layers.map((l) => l.key).join()]);
  // Pulling at an edge. The next one of its kind opens in the same size.
  const pull = (event, x, y) => {
    if (event.button) return;
    event.preventDefault();
    const el = event.currentTarget;
    const r = box.current.getBoundingClientRect();
    const zero = box.current.parentElement.getBoundingClientRect();
    const [left, up] = [r.left - zero.left, r.top - zero.top];
    const [w, h] = [Math.round(r.width), Math.round(r.height)];
    let size = null;
    const go = (e) => {
      const [dx, dy] = [e.clientX - event.clientX, e.clientY - event.clientY];
      if (!size && Math.hypot(dx, dy) < 4) return;
      const [least, low] = SMALL[top.kind];
      size = [Math.round(within(w + x * dx, least, x > 0 ? W - 14 - left : left + w - 14)), Math.round(within(h + y * dy, low, y > 0 ? H - 14 - up : up + h - 14))];
      setWindow(top.kind, size, false);
      link.pull(pop.id, size, { x: (x < 0 ? left + w - size[0] : left) + size[0] / 2, y: (y < 0 ? up + h - size[1] : up) + size[1] / 2 }, top.key);
      again((n) => n + 1);
    };
    const end = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      if (size) setWindow(top.kind, size);
    };
    el.setPointerCapture(event.pointerId);
    Object.assign(el, { onpointermove: go, onpointerup: end, onpointercancel: end });
  };
  const usual = () => {
    setWindow(top.kind, null);
    link.pull(pop.id, null);
    again((n) => n + 1);
  };
  return html`<section class="pop ${top.kind} ${pop.skin} ${pop.leaving ? 'leaving' : ''}" ref=${box} role="dialog" aria-label=${pop.name} style=${{ '--c': pop.color, opacity: 0 }}>
    ${kept.current.map((l) => {
      const chat = data.chats.get(l.chat);
      if (l.chat && !chat) return null;
      return html`<div key=${l.key} class="pop-in ${l.key === top.key ? '' : 'off'}" data-layer=${l.key} style=${{ width: `${wide(l)}px`, [fixed(l) ? 'height' : 'maxHeight']: `${most(l)}px` }}>${l.kind === 'sheet' ? (l.sheet.topic ? html`<${TopicSheet} topic=${l.sheet.topic} />` : html`<${SheetPop} sheet=${l.sheet} />`) : l.kind === 'chat' ? html`<${Room} key=${chat.id} chat=${chat} hint="Back to the map (Esc)" />` : html`<${ResultPop} chat=${chat} />`}</div>`;
    })}
    ${phone || pop.leaving ? null : html`${SIDES.map(([x, y]) => html`<i key=${`${x}${y}`} class="pull" data-x=${x} data-y=${y} onPointerDown=${(e) => pull(e, x, y)} onDblClick=${usual}></i>`)}<svg class="corner" viewBox="0 0 26 26" aria-hidden="true"><path d="M24 5A19 19 0 0 1 5 24" /></svg>`}
  </section>`;
}

// ---- a result ----

function ResultPop({ chat }) {
  const { list, side, current } = onStage(chat);
  const at = list.indexOf(current);
  const step = (by) => set({ result: list[at + by].id, placing: null, layout: 'one' });
  return html`<header>
      <${Tile} project=${project(chat.project)} size="22" /><span class="ink cut">${side ? chat.title : current?.title}</span>${side ? null : html`<span class="mu when">${kindName(current)}</span>`}
      <span class="grow"></span>
      ${list.length > 1 && !side ? html`<span class="mu place">${at + 1} of ${list.length}</span><button type="button" class="ghost" aria-label="Previous result" disabled=${at === 0} onClick=${() => step(-1)}><${Icon} name="back" /></button><button type="button" class="ghost" aria-label="Next result" disabled=${at === list.length - 1} onClick=${() => step(1)}><${Icon} name="chevron" /></button>` : null}
      ${list.length > 1 ? html`<div class="seg" role="group" aria-label="Layout"><button type="button" aria-pressed=${!side} onClick=${() => set({ layout: 'one', result: current.id, placing: null })}>One</button><button type="button" aria-pressed=${side} onClick=${() => set({ layout: 'side', placing: null })}>Side by side</button></div>` : null}
      ${ui.panel ? null : html`<button type="button" class="btn line" onClick=${() => select(chat.id)}>Open the chat</button>`}
      <button type="button" class="ghost" aria-label="Close" title="Close (Esc)" onClick=${closeResult}><${Icon} name="close" size="18" /></button>
    </header>
    <div class="fill-in"><${Stage} key=${chat.id} chat=${chat} /><${Side} chat=${chat} /></div>`;
}

// ---- a project, or one folder of it ----

const GROUPS = [['needs', 'Waits for you'], ['running', 'Working'], ['ready', 'Ready'], ['idle', 'Quiet'], ['asleep', 'Snoozed']];
function SheetPop({ sheet }) {
  const p = project(sheet.project);
  const folder = data.folders.find((f) => f.id === sheet.folder);
  const mine = chats().filter((c) => c.project === sheet.project && c.state !== 'done' && (!folder || c.folder === folder.id)).sort((a, b) => (a.at < b.at ? 1 : -1));
  return html`<header><${Tile} project=${p} size="22" /><span class="ink cut">${p?.title}${folder ? `, ${folder.name}` : ''}</span><span class="mu when">${count(mine.length, 'chat')}</span><span class="grow"></span>
      ${p?.machine ? null : html`<button type="button" class="btn line" onClick=${() => set({ sheet: null, layer: 'new', into: p.id })}><${Icon} name="plus" size="14" />New chat</button>`}
      <button type="button" class="ghost" aria-label="Close" title="Back to the studio (Esc)" onClick=${() => set({ sheet: null })}><${Icon} name="close" size="18" /></button></header>
    <div class="pop-body rows-of">${GROUPS.map(([state, name]) => {
      const list = mine.filter((c) => (c.snoozed ? 'asleep' : c.state) === state);
      return list.length ? html`<section key=${state}><h3 class="label">${name}</h3>${list.map((c) => html`<button type="button" class="one-chat ${state} ${c.away ? 'away' : ''}" key=${c.id} onClick=${() => select(c.id)} onContextMenu=${(e) => openMenu(e, 'chat', c.id)}><b class="cut">${c.title}</b>${c.star !== null ? html`<${Icon} name="pushpin" size="12" fill=${true} />` : null}<${Where} chat=${c} /><small>${c.snoozed ? untilWhen(c.snoozed) : ago(c.at)}</small>${(state === 'needs' ? noteOf(c) : c.ask) ? html`<span class="cut">${state === 'needs' ? noteOf(c) : c.ask}</span>` : null}</button>`)}</section>` : null;
    })}</div>`;
}

// ---- what is open ----

/** The window that is open, and the bubble it grows out of. has: what is on the map. */
export function opened(has) {
  const chat = data.chats.get(ui.chat);
  const at = (...ids) => ids.find((id) => has(id));
  if (ui.sheet?.topic && isTopic(ui.sheet.topic)) {
    const { topic } = ui.sheet;
    const seat = topic === 'you' ? null : data.studio.seats[topic];
    return { id: at(`seat:${topic}`, seat) ?? 'nowhere', color: studioColor(), skin: '', name: topic === 'you' ? 'For you, from all lists' : topicName(topic), layers: [{ key: `sheet:topic:${topic}`, kind: 'sheet', sheet: ui.sheet, wide: () => 560 }] };
  }
  if (ui.sheet && project(ui.sheet.project)) {
    const { sheet } = ui;
    const p = project(sheet.project);
    return { id: at(`folder:${sheet.folder}`, `project:${p.id}`) ?? 'nowhere', color: COLORS[colorOf(p)], skin: skinOf(p), name: p.title, layers: [{ key: `sheet:${sheet.folder ?? p.id}`, kind: 'sheet', sheet, wide: () => 520 }] };
  }
  if (!chat || (!ui.panel && !ui.big)) return null;
  const layers = [];
  if (ui.panel) layers.push({ key: `chat:${chat.id}`, kind: 'chat', chat: chat.id, wide: (W) => ({ with: Math.min(1180, Math.max(840, W * 0.68)), few: 940 }[besideOf(chat)] ?? 700) });
  if (ui.big && chat.results.length) layers.push({ key: `result:${chat.id}`, kind: 'result', chat: chat.id, full: true, wide: () => 1560 });
  // A quiet chat is not on the map. It comes out of its folder, or out of its project.
  return layers.length ? { id: at(chat.id, `folder:${chat.folder}`, `project:${chat.project}`) ?? 'nowhere', chat: chat.id, color: COLORS[colorOf(project(chat.project))], skin: skinOf(project(chat.project)), name: chat.title, layers } : null;
}
