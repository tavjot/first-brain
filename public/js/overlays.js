// What opens on top: search, settings, menus and short messages.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, COLORS, colorOf, Icon, markDone, markSeen, Picture, pin, snooze, Status, t3Link, Tile } from './bits.js';
import { attempt, chats, data, dismiss, go, isActive, openResult, project, projects, select, set, toast, ui } from './data.js';
import { NameFolder, NewChat } from './columns.js';
import { PlanList } from './glance.js';
import { SendIdea } from './ideas.js';
import { DeviceSettings } from './devices.js';
import { appLink, Where } from './machines.js';
import { AllNotes } from './notes.js';
import { normal, sizes } from './sizes.js';
import { snoozeTimes } from './snooze.js';
import { SeatDialog, seatItems } from './studio.js';

const close = () => set({ layer: null });

export function Layer({ title, children, label }) {
  const box = useRef();
  useEffect(() => {
    const before = document.activeElement;
    return () => before?.focus?.();
  }, []);
  return html`<div class="layer" onClick=${(e) => e.target === e.currentTarget && close()} onKeyDown=${(e) => e.key === 'Escape' && close()}>
    <div class="dialog" role="dialog" aria-modal="true" aria-label=${label ?? title} ref=${box}>
      ${title ? html`<header><h2 class="grow">${title}</h2><button type="button" class="ghost" aria-label="Close" onClick=${close}><${Icon} name="close" /></button></header>` : null}
      ${children}
    </div>
  </div>`;
}

function Search() {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef();
  const list = useRef();
  useEffect(() => input.current?.focus(), []);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = [];
  const score = (title, more) => {
    const [t, m] = [title.toLowerCase(), more.toLowerCase()];
    if (!words.every((w) => t.includes(w) || m.includes(w))) return 0;
    return words.reduce((n, w) => n + (t.startsWith(w) ? 4 : t.includes(w) ? 3 : 1), 1);
  };
  const live = { needs: 3, running: 2, ready: 2, idle: 1, done: 0 };
  for (const c of data.chats.values()) {
    const p = project(c.project)?.title ?? '';
    const s = score(c.title, `${p} ${c.line}`);
    if (s) hits.push({ key: c.id, chat: c, s: s + live[c.state] / 10 });
    if (words.length) for (const r of c.results) {
      const found = score(r.title, `${r.name ?? ''}`);
      if (found) hits.push({ key: r.id, chat: c, r, s: found - 0.5 + live[c.state] / 10 });
    }
  }
  hits.sort((a, b) => b.s - a.s || (a.chat.at < b.chat.at ? 1 : -1));
  const shown = hits.slice(0, 40);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const open = (hit) => {
    if (!hit) return;
    set({ layer: null });
    if (hit.r) return openResult(hit.chat.id, hit.r.id);
    if (ui.view === 'review' && hit.chat.results.length) return go('review', hit.chat.id);
    select(hit.chat.id, { tab: 'result', filter: 'all' });
    if (ui.view === 'review') go('columns');
  };
  return html`<${Layer} label="Search">
    <header><${Icon} name="search" size="17" /><label class="sr" for="find">Search chats and results</label>
      <input id="find" class="find" ref=${input} value=${text} placeholder="Search chats and results" autocomplete="off" spellcheck="false" onInput=${(e) => { setText(e.target.value); setAt(0); }} onKeyDown=${(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          setAt(Math.max(0, Math.min(shown.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))));
        }
        if (e.key === 'Enter') open(shown[at]);
      }} /><button type="button" class="ghost" aria-label="Close" onClick=${close}><${Icon} name="close" /></button></header>
    <div class="list" role="listbox" ref=${list}>
      ${shown.map((hit, i) => html`<button type="button" role="option" class="hit" key=${hit.key} aria-selected=${i === at} onClick=${() => open(hit)}>
        ${hit.r ? html`<span class="thumb"><${Picture} r=${hit.r} /></span>` : html`<${Tile} project=${project(hit.chat.project)} />`}
        <span class="grow"><span class="cut" style="display:block;font-weight:500">${hit.r ? hit.r.title : hit.chat.title}</span><span class="cut fa" style="display:block;font-size:12px">${hit.r ? hit.chat.title : project(hit.chat.project)?.title}</span></span>${hit.r ? null : html`<${Where} chat=${hit.chat} />`}
        ${hit.r ? html`<span class="fa" style="font-size:12px">${ago(hit.r.at)}</span>` : html`<${Status} chat=${hit.chat} note=${false} />`}
      </button>`)}
      ${shown.length ? null : html`<p class="more">Nothing found.</p>`}
    </div>
  <//>`;
}

function Settings() {
  const { theme, hidden } = data.settings;
  const [coloring, setColoring] = useState(null);
  const list = projects();
  const move = (id, by) => {
    const order = list.map((p) => p.id);
    const from = order.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    attempt('settings', { order });
  };
  const state = { online: 'Connected to T3', connecting: 'Connecting to T3', offline: 'T3 is not answering', incompatible: 'T3 is newer than this board' }[data.status.state];
  return html`<${Layer} title="Settings"><div class="settings">
    <section><h3 class="label">Look</h3>
      <div class="seg" style="align-self:flex-start">${[['dark', 'Dark'], ['light', 'Light'], ['auto', 'Same as the device']].map(([id, name]) => html`<button type="button" aria-pressed=${theme === id} onClick=${() => attempt('settings', { theme: id })}>${name}</button>`)}</div>
    </section>
    <section><h3 class="label">Projects, in the order of the columns</h3><p class="mu">Click an icon to change its colour.</p>
      ${list.map((p, i) => {
        const on = !hidden.includes(p.id);
        return html`<div class="line" key=${p.id}><button type="button" title="Change its colour" aria-label=${`Change the colour of ${p.title}`} aria-expanded=${coloring === p.id} onClick=${() => setColoring(coloring === p.id ? null : p.id)}><${Tile} project=${p} /></button><span class="grow cut">${p.title}</span>
          <button type="button" class="ghost" aria-label=${`Move ${p.title} left`} disabled=${i === 0} style=${i === 0 ? 'opacity:.3' : ''} onClick=${() => move(p.id, -1)}><${Icon} name="up" /></button>
          <button type="button" class="ghost" aria-label=${`Move ${p.title} right`} disabled=${i === list.length - 1} style=${i === list.length - 1 ? 'opacity:.3' : ''} onClick=${() => move(p.id, 1)}><${Icon} name="down" /></button>
          <button type="button" class="switch" role="switch" aria-checked=${on} aria-label=${`Show ${p.title}`} onClick=${() => attempt('settings', { hidden: on ? [...hidden, p.id] : hidden.filter((id) => id !== p.id) })}></button></div>
          ${coloring === p.id ? html`<div class="colors" role="group" aria-label=${`Colour of ${p.title}`}>${Object.entries(COLORS).map(([name, color]) => html`<button type="button" key=${name} class=${name === 'cream' ? 'grit' : ''} style="--c:${color}" title=${name} aria-label=${name} aria-pressed=${colorOf(p) === name} onClick=${() => attempt('settings', { color: { project: p.id, name } })}></button>`)}</div>` : null}`;
      })}
    </section>
    <${DeviceSettings} />
    ${data.limits.length ? html`<section><h3 class="label">Your plans</h3><${PlanList} /></section>` : null}
    <section><h3 class="label">Connection</h3><p>${state}${data.status.version ? `, version ${data.status.version}` : ''}.</p>${data.status.reason ? html`<p class="mu">${data.status.reason}</p>` : null}
      <p class="mu">What you pin, snooze, settle or have seen is the same as in T3. Folders, notes, ideas and colours live only on this board.</p></section>
  </div><//>`;
}

function Menu() {
  const { kind, value, left, right, top } = ui.menu;
  const box = useRef();
  const [adding, setAdding] = useState(false);
  const shut = () => set({ menu: null });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    el.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8, right > innerWidth - 60 ? right - w : Infinity))}px`;
    el.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
  });
  useEffect(() => box.current?.querySelector('button, a')?.focus({ preventScroll: true }), [kind]);
  const key = (event) => {
    if (event.key === 'Escape') shut();
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...box.current.querySelectorAll('button, a')];
    items[(items.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  const item = (icon, name, does, extra = '') => html`<button type="button" class=${extra} onClick=${() => { shut(); does(); }}><${Icon} name=${icon} /><span class="grow">${name}</span></button>`;

  let inside = null;
  if (kind === 'mat') {
    const p = project(value);
    if (!p || p.machine) return null;
    inside = html`${item('plus', 'New chat', () => set({ layer: 'new', into: p.id }))}`;
  } else if (kind === 'folder') {
    const folder = data.folders.find((f) => f.id === value);
    if (!folder) return null;
    inside = html`${item('edit', 'Rename', () => set({ renaming: folder.id }))}${item('trash', 'Delete folder', () => attempt('folder.remove', { folder: folder.id }), 'bad')}<p class="label">Its chats stay. They move to Other chats.</p>`;
  } else if (kind === 'snooze') {
    const chat = data.chats.get(value);
    if (!chat) return null;
    inside = html`<p class="label">Snooze</p>${snoozeTimes().map(({ name, until, when }) => html`<button type="button" key=${name} onClick=${() => { shut(); snooze(chat, until); }}><span class="grow">${name}</span><small>${when}</small></button>`)}`;
  } else {
    const chat = data.chats.get(value);
    if (!chat) return null;
    const from = ui.menu;
    const folders = data.folders.filter((f) => f.project === chat.project).sort((a, b) => a.name.localeCompare(b.name));
    const file = async (folder) => {
      if (!(await attempt('chat.file', { chat: chat.id, folder }))) return;
      const name = data.folders.find((f) => f.id === folder)?.name;
      // An active chat stays on top, so say where it went.
      if (isActive(chat)) toast(name ? `Also in the folder “${name}” now.` : 'Out of the folder.');
    };
    const move = html`<p class="label">Move to a folder</p>
      ${folders.map((f) => html`<button type="button" key=${f.id} onClick=${() => { shut(); file(chat.folder === f.id ? null : f.id); }}><${Icon} name="folder" /><span class="grow cut">${f.name}</span>${chat.folder === f.id ? html`<${Icon} name="tick" size="14" />` : null}</button>`)}
      ${chat.folder ? item('undo', 'Take out of the folder', () => file(null)) : null}
      ${adding ? html`<${NameFolder} project=${{ id: chat.project }} close=${shut} then=${(id) => file(id)} />` : html`<button type="button" onClick=${() => setAdding(true)}><${Icon} name="plus" /><span class="grow">New folder</span></button>`}`;
    inside = kind === 'move' ? move : html`
      ${chat.results.length ? item('board', ui.view === 'studio' ? 'Open the results' : 'Open review', () => openResult(chat.id)) : null}
      ${item('chat', 'Open chat', () => { select(chat.id, { tab: 'chat' }); if (ui.view === 'review') set({ sideTab: 'chat', low: false }); })}
      <a href=${t3Link(chat)} onClick=${shut}><${Icon} name="out" /><span class="grow">Open in T3</span></a>${chat.machine ? html`<a href=${appLink(chat.id)} onClick=${shut}><${Icon} name="laptop" /><span class="grow">Open in the T3 app</span></a>` : null}<hr />
      ${chat.machine ? null : item('pushpin', chat.star === null ? 'Pin' : 'Unpin', () => pin(chat))}
      ${chat.machine ? null : chat.snoozed ? item('clock', 'Wake', () => snooze(chat, null)) : item('clock', 'Snooze', () => set({ menu: { ...from, kind: 'snooze' } }))}
      ${chat.unseen && chat.state !== 'running' && !chat.waits ? item('check', 'Mark as seen', () => markSeen(chat)) : null}
      ${chat.machine ? null : item(chat.state === 'done' ? 'undo' : 'tick', chat.state === 'done' ? 'Bring back' : 'Settle', () => markDone(chat, chat.state !== 'done'))}
      ${value in sizes() && ui.view === 'studio' ? item('arrange', 'Normal size', () => normal(value)) : null}<hr />${ui.view === 'studio' && !chat.machine ? html`${seatItems(chat, item)}<hr />` : null}${move}`;
  }
  return html`<div class="veil" onClick=${shut} onContextMenu=${(e) => { e.preventDefault(); shut(); }}></div><div class="menu" role="menu" ref=${box} onKeyDown=${key}>${inside}</div>`;
}

export function Overlays() {
  return html`
    ${ui.layer === 'search' ? html`<${Search} />` : null}
    ${ui.layer === 'settings' ? html`<${Settings} />` : null}
    ${ui.layer === 'notes' ? html`<${Layer} title="Notes"><div class="scroll"><${AllNotes} /></div><//>` : null}
    ${ui.layer === 'new' && project(ui.into) ? html`<${Layer} title=${`New chat in ${project(ui.into).title}`}><div class="settings" style="padding-top:16px"><${NewChat} project=${project(ui.into)} close=${close} /></div><//>` : null}
    ${ui.layer === 'seat' ? html`<${SeatDialog} key=${ui.seat} />` : null}
    ${ui.layer === 'idea' ? html`<${SendIdea} key=${ui.idea} />` : null}
    ${ui.menu ? html`<${Menu} key=${`${ui.menu.kind}${ui.menu.value}`} />` : null}
    <div class="toasts" role="status" aria-live="polite">${ui.toasts.map((t) => html`<div class="toast ${t.bad ? 'bad' : ''}" key=${t.id}><span>${t.text}</span>${t.label ? html`<button type="button" onClick=${() => { dismiss(t.id); t.action(); }}>${t.label}</button>` : null}</div>`)}</div>`;
}
