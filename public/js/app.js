// The frame around the three views: rail, header, live line.
import { html, render, useEffect, useState } from '../vendor/preact-htm.js';
import { Icon } from './bits.js';
import { Studio } from './bubbles.js';
import { Columns } from './columns.js';
import { chats, connect, data, follow, go, isActive, onDevice, set, ui, useBoard } from './data.js';
import { deviceName } from './devices.js';
import { canRest, Glance, Plans } from './glance.js';
import { unsentNotes } from './notes.js';
import { Overlays } from './overlays.js';
import { Panel } from './panel.js';
import { onStage, Review, ReviewSide, waiting } from './review.js';
import { AppLink, T3Screen } from './t3.js';

const VIEWS = [['studio', 'Studio'], ['columns', 'Columns'], ['review', 'Review'], ['t3', 'T3']];
const FILTERS = [['all', 'All'], ['needs', 'Needs you'], ['ready', 'Ready'], ['running', 'Running']];

function Rail() {
  const unsent = unsentNotes();
  const showNotes = () => (ui.view === 'columns' ? set({ tab: 'notes', panel: true }) : set({ layer: 'notes' }));
  const item = (icon, name, on, does, extra) => html`<button type="button" aria-label=${name} title=${name} aria-pressed=${on} onClick=${does}><${Icon} name=${icon} size="18" />${extra}<span class="name">${name}</span></button>`;
  return html`<nav class="rail" aria-label="App">
    ${item('board', 'Board', !ui.layer && !(ui.panel && ui.tab === 'notes'), () => { set({ layer: null, panel: false, ...(ui.tab === 'notes' ? { tab: 'result' } : {}) }); go('studio'); })}
    ${item('note', 'Notes', ui.layer === 'notes' || (ui.view === 'columns' && ui.tab === 'notes' && ui.panel), showNotes, unsent ? html`<span class="dot" aria-label=${`${unsent} not sent`}>${unsent}</span>` : null)}
    ${item('search', 'Search', ui.layer === 'search', () => set({ layer: 'search' }))}
    ${item('gear', 'Settings', ui.layer === 'settings', () => set({ layer: 'settings' }))}
  </nav>`;
}

function Bar() {
  const active = chats().filter((c) => isActive(c) && onDevice(c));
  const many = (id) => (id === 'all' ? active.length : active.filter((c) => c.state === id).length);
  const chat = data.chats.get(ui.chat);
  const stage = ui.view === 'review' && chat?.results.length ? onStage(chat) : null;
  const toggle = stage && stage.list.length > 1;
  return html`<header class="bar" data-view=${ui.view}>
    <h1>First Brain</h1>
    <div class="seg" role="group" aria-label="View">${VIEWS.map(([id, name]) => html`<button type="button" key=${id} aria-pressed=${ui.view === id} onClick=${() => go(id, (id === 'review' && chat?.results.length) || (id === 't3' && ui.panel && ui.view === 'studio') ? chat.id : null)}>${name}</button>`)}</div>
    <div class="pills" role="group" aria-label="Show">${FILTERS.map(([id, name]) => html`<button type="button" class="pill" key=${id} aria-pressed=${ui.filter === id} onClick=${() => set({ filter: ui.filter === id ? 'all' : id })}><span>${name}</span><span class="n ${id}">${many(id)}</span></button>`)}${ui.device ? html`<button type="button" class="pill" aria-pressed="true" title="Show the chats of all devices again" onClick=${() => set({ device: null })}><span>Only ${deviceName(ui.device)}</span><${Icon} name="close" size="13" /></button>` : null}</div>
    ${ui.view === 'columns' ? html`<${Plans} flat=${true} />` : null}
    ${ui.view === 'review'
      ? html`<div class="end">
          <button type="button" class="btn line only-narrow" style="height:30px" onClick=${() => set({ queue: !ui.queue })}>To review ${waiting().length}</button>
          ${toggle ? html`<div class="seg" role="group" aria-label="Layout"><button type="button" aria-pressed=${stage.side} onClick=${() => set({ layout: 'side', placing: null })}>Side by side</button><button type="button" aria-pressed=${!stage.side} onClick=${() => set({ layout: 'one', placing: null })}>One at a time</button></div>` : null}
        </div>`
      : ui.view === 't3' ? html`<div class="end"><${AppLink} /></div>` : null}
  </header>`;
}

function Notice() {
  const words = data.link === 'locked' ? 'This link no longer works. Ask in a T3 chat for the board link.' : data.link === 'off' ? 'The board lost its connection. Trying again.' : data.status.state === 'online' || (data.status.state === 'connecting' && !data.chats.size) ? '' : data.status.state === 'connecting' ? 'Connecting to T3.' : `${data.status.reason || 'T3 is not answering.'} What you see may be old.`;
  return words ? html`<p class="notice" role="status">${words}</p>` : null;
}

// In the studio the buttons fold into one, so that nothing but your chats is in view. They come back when the
// pointer goes there, or with the keyboard. A finger cannot rest on anything, so there they always stay.
canRest.addEventListener('change', () => set({}));
function Nub() {
  const unsent = unsentNotes();
  return html`<button type="button" class="nub" aria-label="Views, notes, search and settings"><${Icon} name="board" size="19" />${unsent ? html`<b title=${`${unsent} notes not sent`}></b>` : null}</button><i class="edge up"></i><i class="edge left"></i><${Glance} /><${Plans} />`;
}

function App() {
  useBoard();
  const folds = data.ready && ui.view === 'studio' && canRest.matches;
  // It shows for a moment where they went.
  const [hello, setHello] = useState(true);
  useEffect(() => {
    if (!folds) return setHello(true);
    const timer = setTimeout(() => setHello(false), 1500);
    return () => clearTimeout(timer);
  }, [folds]);
  useEffect(() => {
    const key = (event) => {
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !event.target.closest('input, textarea'))) {
        event.preventDefault();
        return set({ layer: 'search', menu: null });
      }
      if (event.target.closest('input, textarea')) return;
      if (event.key === 'Escape' && (ui.view !== 'studio' || ui.menu || ui.layer)) {
        event.preventDefault(); // the studio has its own use for it
        return set({ placing: null, menu: null, layer: null });
      }
      const chat = data.chats.get(ui.chat);
      if ((ui.view === 'review' || ui.big) && !ui.layer && !ui.menu && chat && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        const { list, side, current } = onStage(chat);
        const next = list[list.indexOf(current) + (event.key === 'ArrowRight' ? 1 : -1)];
        if (!side && next) set({ result: next.id, placing: null });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!data.ready) {
    const words = data.link === 'locked' ? 'Open the board with its full link.' : data.link === 'off' ? 'The board is not answering. Trying again.' : data.status.state === 'offline' || data.status.state === 'incompatible' ? data.status.reason : 'Opening the board';
    return html`<p class="starting">${words}</p>`;
  }
  const View = { columns: Columns, studio: Studio, review: Review }[ui.view];
  return html`<div class="app ${folds ? 'fold' : ''} ${folds && hello ? 'hello' : ''}" data-view=${ui.view}>
    ${folds ? html`<${Nub} />` : null}
    <${Rail} />
    <div class="main"><${Bar} /><${Notice} />${View ? html`<${View} key=${ui.view} />` : null}${ui.t3Open ? html`<${T3Screen} />` : null}</div>
    ${ui.view === 'review' ? html`<${ReviewSide} />` : ui.view === 'columns' ? html`<${Panel} />` : null}
    <${Overlays} />
  </div>`;
}

const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);
window.addEventListener('hashchange', follow);
follow();
connect();
