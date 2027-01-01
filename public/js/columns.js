// The home view: every project is a column. Active chats on top, then pinned chats, folders and the rest.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, coverShape, Icon, Mark, openMenu, Star, Status, Strip, Tile } from './bits.js';
import { Where } from './machines.js';
import { attempt, chats, cover, data, go, inFilter, isActive, keep, onDevice, select, set, shownProjects, sortActive, sortNewest, ui } from './data.js';

const READY_SHOWN = 5;
const REST_SHOWN = 8;

export function Columns() {
  const list = shownProjects();
  const box = useRef();
  // Bring the selected chat into view when it was chosen somewhere else.
  useEffect(() => {
    if (ui.picked) box.current?.querySelector('.card.sel, .row.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [ui.chat]);
  return html`<main class="columns" ref=${box}>${list.map((p) => html`<${Column} key=${p.id} project=${p} />`)}</main>`;
}

// Lets a chat be dropped here. Only chats of the same project fit.
function dropOn(project, onDrop) {
  const fits = () => data.chats.get(ui.drag)?.project === project;
  const over = (on) => (event) => {
    if (!fits()) return;
    if (on) event.preventDefault();
    if (on || !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.toggle('over', on);
  };
  return {
    onDragOver: over(true),
    onDragLeave: over(false),
    onDrop: (event) => {
      event.currentTarget.classList.remove('over');
      if (!fits()) return;
      event.preventDefault();
      onDrop(data.chats.get(ui.drag));
    },
  };
}
const dragging = (chat) => ({
  draggable: true,
  onDragStart: (event) => {
    ui.drag = chat.id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', chat.title);
  },
  onDragEnd: () => (ui.drag = null),
});

const file = (chat, folder) => (chat.folder ?? null) !== folder && attempt('chat.file', { chat: chat.id, folder });

function toggle(key) {
  ui.open = { ...ui.open, [key]: !ui.open[key] };
  keep('open', ui.open);
  set({});
}

function Column({ project }) {
  const [starting, setStarting] = useState(false);
  const [naming, setNaming] = useState(false);
  const mine = chats().filter((c) => c.project === project.id && onDevice(c));
  const active = sortActive(mine.filter((c) => isActive(c) && inFilter(c)));
  const ready = active.filter((c) => c.state === 'ready');
  const allReady = ui.open[`ready/${project.id}`];
  const hidden = allReady ? [] : ready.slice(READY_SHOWN).filter((c) => c.id !== ui.chat);
  const cards = active.filter((c) => !hidden.includes(c));

  const quiet = ui.filter === 'all' ? sortNewest(mine.filter((c) => c.state === 'idle')) : [];
  const top = quiet.filter((c) => c.star !== null).sort((a, b) => (a.star < b.star ? -1 : 1));
  const folders = ui.filter === 'all' ? data.folders.filter((f) => f.project === project.id).sort((a, b) => a.name.localeCompare(b.name)) : [];
  // A folder keeps all its open chats, also the ones that are active or pinned above.
  const inFolder = (f) => {
    const items = mine.filter((c) => c.folder === f.id && c.state !== 'done');
    return [...sortActive(items.filter(isActive)), ...sortNewest(items.filter((c) => !isActive(c)))];
  };
  const known = new Set(folders.map((f) => f.id));
  const rest = quiet.filter((c) => c.star === null && !known.has(c.folder));
  const done = ui.filter === 'all' ? sortNewest(mine.filter((c) => c.state === 'done')) : [];
  const allRest = ui.open[`rest/${project.id}`];

  return html`<section class="col" aria-label=${project.title}>
    <header>
      <${Tile} project=${project} />
      <h2 class="grow cut">${project.title}</h2>
      ${project.machine ? null : html`<button type="button" class="ghost" aria-label=${`New chat in ${project.title}`} title="New chat" aria-expanded=${starting} onClick=${() => setStarting(!starting)}><${Icon} name="plus" /></button>`}
    </header>
    <div class="body">
      ${starting ? html`<${NewChat} project=${project} close=${() => setStarting(false)} />` : null}
      <div class="group">
        <h3 class="label">${active.length ? 'Active now' : ui.filter === 'all' ? 'Nothing active' : 'None here'}</h3>
        ${cards.map((c) => html`<${Card} key=${c.id} chat=${c} />`)}
        ${hidden.length ? html`<button type="button" class="more" onClick=${() => toggle(`ready/${project.id}`)}>Show ${hidden.length} more that are ready</button>` : null}
        ${allReady && ready.length > READY_SHOWN ? html`<button type="button" class="more" onClick=${() => toggle(`ready/${project.id}`)}>Show fewer</button>` : null}
      </div>
      ${top.length || (ui.filter === 'all' && quiet.length)
        ? html`<div class="group tight" ...${dropOn(project.id, (c) => c.star === null && !c.machine && attempt('chat.star', { chat: c.id, on: true }))}>
            <h3 class="label">Pinned</h3>
            ${top.map((c) => html`<${Row} key=${c.id} chat=${c} />`)}
            ${top.length ? null : html`<p class="more">Pin a chat to keep it here.</p>`}
          </div>`
        : null}
      ${ui.filter === 'all'
        ? html`<div class="group tight">
            <div class="head"><h3 class="label">Folders</h3><button type="button" class="ghost" aria-label=${`New folder in ${project.title}`} title="New folder" onClick=${() => setNaming(true)}><${Icon} name="plus" size="14" /></button></div>
            ${naming ? html`<${NameFolder} project=${project} close=${() => setNaming(false)} />` : null}
            ${folders.map((f) => html`<${Folder} key=${f.id} folder=${f} items=${inFolder(f)} />`)}
            ${!folders.length && !naming ? html`<button type="button" class="more" onClick=${() => setNaming(true)}>Make a folder for a type of task</button>` : null}
          </div>`
        : null}
      ${rest.length
        ? html`<div class="group tight" ...${dropOn(project.id, (c) => file(c, null))}>
            <h3 class="label">Other chats</h3>
            ${(allRest ? rest : rest.slice(0, REST_SHOWN)).map((c) => html`<${Row} key=${c.id} chat=${c} />`)}
            ${rest.length > REST_SHOWN ? html`<button type="button" class="more" onClick=${() => toggle(`rest/${project.id}`)}>${allRest ? 'Show fewer' : `Show ${rest.length - REST_SHOWN} more`}</button>` : null}
          </div>`
        : null}
      ${done.length ? html`<${Done} project=${project} items=${done} />` : null}
    </div>
  </section>`;
}

function Card({ chat }) {
  const { shown, more } = cover(chat);
  const selected = ui.chat === chat.id;
  return html`<article class="card ${shown.length ? 'has' : ''} ${selected ? 'sel' : ''} ${ui.risen.has(chat.id) ? 'rise' : ''} ${chat.away ? 'away' : ''}" style=${coverShape(shown)} ...${dragging(chat)} onContextMenu=${(e) => openMenu(e, 'chat', chat.id)}>
    <button type="button" class="open" aria-pressed=${selected} onClick=${() => select(chat.id, { tab: ui.tab === 'notes' ? 'result' : ui.tab })} onDblClick=${() => go('review', chat.id)}>
      ${shown.length ? html`<span class="art"><${Strip} shown=${shown} more=${more} /></span>` : null}
      <span class="text"><span class="title">${chat.title}</span><${Status} chat=${chat} lines=${2} /><${Where} chat=${chat} /></span>
    </button>
    <${Star} chat=${chat} size="15" extra="top" />
  </article>`;
}

export function Row({ chat, inside = false }) {
  const selected = ui.chat === chat.id;
  return html`<div class="row ${selected ? 'sel' : ''} ${inside ? 'in' : ''} ${chat.away ? 'away' : ''}" ...${dragging(chat)} onContextMenu=${(e) => openMenu(e, 'chat', chat.id)}>
    <button type="button" class="open" aria-pressed=${selected} onClick=${() => select(chat.id, { tab: ui.tab === 'notes' ? 'result' : ui.tab })} onDblClick=${() => chat.results.length && go('review', chat.id)} title=${chat.title}>
      <span class="grow cut">${chat.title}</span><${Where} chat=${chat} />
      ${isActive(chat) ? html`<${Mark} chat=${chat} />` : chat.failed ? html`<span class="mark bad" title="It stopped with a problem"><${Icon} name="ask" size="14" /></span>` : chat.ask && chat.state === 'idle' ? html`<span class="mark" title=${chat.ask}><${Icon} name="question" size="14" /></span>` : null}
      <span class="time">${ago(chat.at)}</span>
    </button>
    <${Star} chat=${chat} />
  </div>`;
}

function Folder({ folder, items }) {
  const [renaming, setRenaming] = useState(false);
  const open = Boolean(ui.open[folder.id]);
  if (renaming || ui.renaming === folder.id) {
    const close = () => {
      ui.renaming = null;
      setRenaming(false);
      set({});
    };
    return html`<${NameFolder} folder=${folder} close=${close} />`;
  }
  return html`<div ...${dropOn(folder.project, (c) => file(c, folder.id))}>
    <div class="folder" onContextMenu=${(e) => openMenu(e, 'folder', folder.id)}>
      <button type="button" class="open" aria-expanded=${open} onClick=${() => toggle(folder.id)}>
        <span class="turn"><${Icon} name="chevron" size="13" /></span><span class="mu"><${Icon} name="folder" size="15" /></span>
        <span class="grow cut">${folder.name}</span><span class="n">${items.length}</span>
      </button>
      <button type="button" class="ghost" aria-label=${`Options for ${folder.name}`} aria-expanded=${ui.menu?.value === folder.id} onClick=${(e) => openMenu(e, 'folder', folder.id)}><${Icon} name="more" /></button>
    </div>
    ${open ? items.map((c) => html`<${Row} key=${c.id} chat=${c} inside=${true} />`) : null}
    ${open && !items.length ? html`<p class="more" style="padding-left:42px">Drag a chat here.</p>` : null}
  </div>`;
}

function Done({ project, items }) {
  const key = `done/${project.id}`;
  const open = Boolean(ui.open[key]);
  const [all, setAll] = useState(false);
  return html`<div class="group tight">
    <div class="folder"><button type="button" class="open" aria-expanded=${open} onClick=${() => toggle(key)}>
      <span class="turn"><${Icon} name="chevron" size="13" /></span><span class="mu"><${Icon} name="check" size="15" /></span><span class="grow cut">Done</span><span class="n">${items.length}</span>
    </button></div>
    ${open ? (all ? items : items.slice(0, 15)).map((c) => html`<${Row} key=${c.id} chat=${c} inside=${true} />`) : null}
    ${open && !all && items.length > 15 ? html`<button type="button" class="more" style="padding-left:42px" onClick=${() => setAll(true)}>Show ${items.length - 15} more</button>` : null}
  </div>`;
}

export function NameFolder({ project, folder, close, then }) {
  const [name, setName] = useState(folder?.name ?? '');
  const input = useRef();
  useEffect(() => input.current?.select(), []);
  const saving = useRef(false);
  const save = async () => {
    const clean = input.current.value.trim();
    if (!clean) return close();
    if (saving.current) return;
    saving.current = true;
    const saved = await attempt(folder ? 'folder.rename' : 'folder.add', folder ? { folder: folder.id, name: clean } : { project: project.id, name: clean });
    saving.current = false;
    if (!saved) return;
    if (saved.folder) {
      ui.open = { ...ui.open, [saved.folder]: true };
      keep('open', ui.open);
      await then?.(saved.folder);
    }
    close();
  };
  return html`<form class="inline" onSubmit=${(e) => { e.preventDefault(); save(); }}>
    <label class="sr" for="folder-name">Folder name</label>
    <input id="folder-name" ref=${input} value=${name} maxlength="60" placeholder="Reviews, Fixes, Research" autocomplete="off" onInput=${(e) => setName(e.target.value)} onKeyDown=${(e) => e.key === 'Escape' && close()} />
    <button type="submit" class="ghost" aria-label="Save folder"><${Icon} name="tick" /></button>
    <button type="button" class="ghost" aria-label="Cancel" onClick=${close}><${Icon} name="close" size="14" /></button>
  </form>`;
}

const MODEL = (id) => id.replace(/^claude-/, 'Claude ').replace(/-(\d+)-(\d+)(-\d+)?$/, ' $1.$2').replace(/-(\d+)$/, ' $1').replace(/\b(opus|sonnet|haiku|fable|gemini|gpt)\b/g, (w) => (w === 'gpt' ? 'GPT' : w[0].toUpperCase() + w.slice(1)));

export function NewChat({ project, close }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const box = useRef();
  useEffect(() => box.current?.focus(), []);
  const start = async () => {
    const words = box.current.value.trim();
    if (!words || started.current) return;
    started.current = true;
    setBusy(true);
    const made = await attempt('chat.new', { project: project.id, text: words });
    started.current = false;
    setBusy(false);
    if (!made) return;
    close();
    // The new chat arrives over the live line a moment later.
    const wait = setInterval(() => {
      if (!data.chats.has(made.chat)) return;
      clearInterval(wait);
      select(made.chat, { tab: 'chat' });
    }, 100);
    setTimeout(() => clearInterval(wait), 10e3);
  };
  return html`<form class="newchat" onSubmit=${(e) => { e.preventDefault(); start(); }}>
    <label class="sr" for="new-chat">What should the new chat do?</label>
    <textarea id="new-chat" ref=${box} value=${text} placeholder="What should it do?" onInput=${(e) => setText(e.target.value)} onKeyDown=${(e) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        start();
      }
    }}></textarea>
    <div class="foot"><span class="hint grow cut" title="The same model and settings as your last chat here">${project.model ? MODEL(project.model) : ''}</span><button type="button" class="btn line" onClick=${close}>Cancel</button><button type="submit" class="btn blue" disabled=${busy || !text.trim()}>${busy ? 'Starting' : 'Start'}</button></div>
  </form>`;
}
