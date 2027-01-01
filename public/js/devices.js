// Your devices: every machine T3 Code is linked to, this one first. In a corner of the map it is one small line that
// says how many are connected, and it grows up from there. Each device is drawn with its open chats on it, in the colours
// of their projects, so you see what runs where.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, COLORS, colorOf, Icon } from './bits.js';
import { act, attempt, chats, data, HERE, isActive, project, set, ui } from './data.js';
import { clockOf } from './machines.js';

const LOOK_MS = 10e3;
const SOON = 7 * 864e5;
const SYSTEM = { darwin: 'macOS', linux: 'Linux', windows: 'Windows' };
const day = (iso) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** This machine and all others, each with its chats. */
export function devices() {
  const { here = {}, list } = data.machines;
  const all = chats().filter((c) => c.state !== 'done');
  const own = { ...here, id: HERE, name: ['laptop', 'desktop', 'mac-mini', 'mac-studio'].includes(here.kind) ? 'This computer' : 'This server', label: here.name, on: data.status.state === 'online', via: [] };
  return [own, ...[...list].sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ ...m, on: m.state === 'here' }))].map((m) => ({ ...m, chats: all.filter((c) => (c.machine ?? HERE) === m.id) }));
}
export const deviceName = (id) => devices().find((d) => d.id === id)?.name ?? 'this device';

// ---- a device, drawn with its chats ----

// The body, and the faces on it where the chats go: [left, top, width, height].
const RACK = [5, 21, 37];
const SHAPES = {
  laptop: ['<rect x="12" y="4" width="60" height="37" rx="5"/><path d="M3.500 46h77c0 3.300-2.200 5-5 5h-67c-2.800 0-5-1.700-5-5z"/>', [[17, 8.5, 50, 28]]],
  desktop: ['<rect x="8" y="3.500" width="68" height="38" rx="5"/><path d="M42 41.500v8.500M30 51h24"/>', [[13, 8, 58, 29]]],
  mini: ['<rect x="13" y="14" width="58" height="29" rx="9"/><path d="M25 47.500h34"/>', [[20, 18.5, 44, 20]]],
  studio: ['<rect x="18" y="5" width="48" height="41" rx="8"/><path d="M27 50.500h30"/>', [[23, 10, 38, 31]]],
  rack: [RACK.map((y) => `<rect x="11" y="${y}" width="62" height="13.500" rx="4.500"/>`).join(''), RACK.map((y) => [16, y + 1.5, 52, 10.5])],
};
const SHAPE = { laptop: 'laptop', desktop: 'desktop', linux: 'desktop', 'mac-mini': 'mini', 'mac-studio': 'studio', server: 'rack', cloud: 'rack' };
const FIRST = { needs: 0, running: 1, ready: 2 };

// As many as there are, as large as they fit, in rows around the middle.
function places(n, faces) {
  const share = Math.ceil(n / faces.length);
  const [, , w, h] = faces[0];
  let step = 10.4;
  while (step > 3.2 && Math.floor(w / step) * Math.max(1, Math.floor(h / step)) < share) step -= 0.2;
  // Two short rows look better than a long one and a rest.
  const most = Math.max(1, Math.floor(w / step));
  const rows = Math.ceil(share / most);
  const cols = Math.ceil(share / rows);
  return Array.from({ length: n }, (_, i) => {
    const [x, y, wide, tall] = faces[Math.floor(i / share)];
    const k = i % share;
    return [x + wide / 2 + step * ((k % cols) - (cols - 1) / 2), y + tall / 2 + step * (Math.floor(k / cols) - (rows - 1) / 2), Math.min(3.1, step * 0.33)];
  });
}

const hue = (c) => { const p = project(c.project); return p ? COLORS[colorOf(p)] : 'var(--mu)'; };
function Drawing({ device }) {
  const [body, faces] = SHAPES[SHAPE[device.kind] ?? 'desktop'];
  const list = device.chats.filter(isActive).sort((a, b) => FIRST[a.state] - FIRST[b.state]);
  const at = places(list.length, faces);
  return html`<svg class="drawn" viewBox="0 0 84 56" width="75" height="50" aria-hidden="true">
    <g class="body" dangerouslySetInnerHTML=${{ __html: body }}></g>
    ${list.map((c, i) => html`<circle key=${c.id} class=${c.state} cx=${at[i][0]} cy=${at[i][1]} r=${at[i][2]} style=${{ '--c': hue(c) }} />`)}
  </svg>`;
}

// ---- what there is to say about one ----

function stateOf(d) {
  if (d.id === HERE) return d.on ? `Connected${d.label ? ` · ${d.label}` : ''}` : 'T3 Code does not answer';
  if (d.state === 'named') return data.settings.machines === false ? 'Linked, its chats are switched off' : 'Asking';
  if (d.on) return 'Connected';
  return d.seen ? `Not connected · seen ${ago(d.seen) === 'now' ? 'just now' : `${ago(d.seen)} ago`}` : 'Not connected';
}

const endsSoon = (d) => d.ends && Date.parse(d.ends) - Date.now() < SOON;
const WAYS = { connect: 'T3 Connect', tailscale: 'Tailscale', network: 'your own network', web: 'its own web address', tunnel: 'a tunnel' };
function wayWords(d) {
  if (d.id === HERE) return d.connect === null || d.connect === undefined ? '' : d.connect ? 'T3 Connect is on, so your other devices reach it from anywhere.' : 'T3 Connect is off.';
  const ways = (d.via ?? []).map((w) => WAYS[w]);
  const over = d.ends && Date.parse(d.ends) < Date.now();
  return [ways.length ? `Comes in through ${ways.join(', then ')}.` : '', over ? 'The link has ended. Link it again in T3.' : d.ends ? `The link lasts until ${day(d.ends)}.${endsSoon(d) ? ' Link it again in T3 before then.' : ''}` : ''].filter(Boolean).join(' ');
}

function Meter({ name, used, words, tight }) {
  return html`<div class="meter ${tight ? 'tight' : ''}"><span>${name}</span><b>${words}</b>${used === null ? null : html`<i class="used ${tight ? 'full' : ''}"><i style=${{ width: `${Math.max(used, 3)}%` }}></i></i>`}</div>`;
}

const Steps = ({ list }) => html`<ol>${list.map((x) => html`<li key=${x}>${x}</li>`)}</ol>`;

// Why it is not there and the one thing that brings it back.
function Back({ d }) {
  if (d.ends && Date.parse(d.ends) < Date.now()) return html`<p>${wayWords(d)}</p>`;
  const only = d.via?.length && d.via.every((w) => w === 'tunnel');
  return html`${only
      ? html`<p>It comes in through a tunnel that somebody has to open. So that it connects by itself:</p>
        <${Steps} list=${[`On ${d.name}: T3 Code, Settings, Sharing & access, T3 Connect on.`, 'In T3 Code on this server, same place: forget its old link and link it again.']} />`
      : html`<p>Asleep, switched off or offline. It connects by itself when it is back.</p>`}
    <p>${[d.seen ? `Last seen ${clockOf(d.seen)}.` : '', d.read === false ? 'Its chats come once it answers, and then stay, also while it sleeps.' : d.chats.length ? `You see its ${many(d.chats.length, 'chat')} as they were then.` : ''].filter(Boolean).join(' ')}</p>`;
}

function Device({ d, open, toggle }) {
  const waits = d.chats.filter((c) => c.state === 'needs').length;
  const works = d.chats.filter((c) => c.state === 'running').length;
  const ready = d.chats.filter((c) => c.state === 'ready').length;
  const only = ui.device === d.id;
  const { load } = d;
  const words = [waits && `${waits} waiting for you`, works && `${works} working`, ready && `${ready} ready`, d.chats.length - waits - works - ready && `${d.chats.length - waits - works - ready} quiet`].filter(Boolean).map((w) => w.replaceAll(' ', '\u00a0'));
  return html`<li class="device ${d.on ? '' : 'off'} ${open ? 'open' : ''}">
    <button type="button" class="top" aria-expanded=${open} onClick=${toggle}>
      <${Drawing} device=${d} />
      <span class="tx"><b class="cut">${d.name}</b><small><i class="plug"></i><span class="cut">${stateOf(d)}</span></small></span>
      ${waits && d.on ? html`<span class="waits" title=${`${waits} wait for you`}><i class="sg needs"></i>${waits}</span>` : null}
    </button>
    <div class="unfold" inert=${!open}><div><div class="inside">
      ${d.on ? html`
        ${words.length ? html`<p>${words.join(', ')}.</p>` : html`<p>No open chats.</p>`}
        ${load ? html`<div class="meters">
          <${Meter} name="Processor" used=${load.cpu} words=${load.cpu === null ? '–' : `${load.cpu}%`} tight=${load.tight.includes('cpu')} />
          <${Meter} name="Memory" used=${load.memory} words=${load.memory === null ? '–' : `${load.memory}%`} tight=${load.tight.includes('memory')} />
          <${Meter} name="Disk" used=${null} words=${load.disk === null ? '–' : `${load.disk} GB free`} tight=${load.tight.includes('disk')} />
        </div>` : null}
        ${wayWords(d) || d.os ? html`<p class="${endsSoon(d) ? 'soon' : ''}">${[SYSTEM[d.os] ? `${SYSTEM[d.os]}.` : '', wayWords(d)].filter(Boolean).join(' ')}</p>` : null}` : d.id === HERE ? html`<p>${data.status.reason || 'The board tries again by itself.'}</p>` : d.state === 'named' ? null : html`<${Back} d=${d} />`}
      ${d.chats.length && data.machines.list.length ? html`<button type="button" class="btn line" aria-pressed=${only} onClick=${() => set({ device: only ? null : d.id })}>${only ? 'Show all devices again' : 'Show only its chats'}</button>` : null}
    </div></div></div>
  </li>`;
}

/** The list, in the corner of the map and in the settings. */
export function DeviceList({ live = true, adding }) {
  const list = devices();
  // The one that is missing is why you came.
  const missing = list.filter((d) => !d.on);
  const [open, setOpen] = useState(missing.length === 1 ? missing[0].id : null);
  useEffect(() => {
    if (!live) return;
    const look = () => { if (!document.hidden && data.link === 'on') act('devices.look').catch(() => {}); };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [live]);
  return html`<div class="device-list">
    <ul>${list.map((d) => html`<${Device} key=${d.id} d=${d} open=${open === d.id} toggle=${() => setOpen(open === d.id ? null : d.id)} />`)}</ul>
    ${data.machines.trouble ? html`<p class="mu hint">${data.machines.trouble}</p>` : null}
    <div class="add ${adding ? 'open' : ''}"><div class="unfold" inert=${!adding}><div><div class="inside">
      <${Steps} list=${['On the new device: T3 Code, Settings, Sharing & access, T3 Connect on. A Tailscale address works too.', 'Here: tell any chat in T3 Code “link my Mac mini”. T3 asks you in a card.']} />
      <p>Then it is here by itself, with its chats.</p>
    </div></div></div></div>
  </div>`;
}

const Add = ({ adding, set: to }) => html`<button type="button" class="add-one" aria-expanded=${adding} onClick=${() => to(!adding)}><${Icon} name=${adding ? 'close' : 'plus'} size="14" />${adding ? 'Close' : 'Add a device'}</button>`;

// ---- the corner of the map ----

const still = matchMedia('(prefers-reduced-motion: reduce)');

/** One small line. It grows up into the list, and the line stays at the bottom to close it again. */
export function Devices() {
  const [open, to] = useState(false);
  // The list stays until it has folded away.
  const [there, setThere] = useState(false);
  const [adding, setAdding] = useState(false);
  const box = useRef();
  const size = useRef({});
  const setOpen = (yes) => {
    const { width, height } = box.current.getBoundingClientRect();
    size.current = { from: [width, height], small: yes ? [width, height] : size.current.small };
    if (yes) setThere(true);
    to(yes);
  };
  // The box grows from the small line to what is in it, and back.
  useLayoutEffect(() => {
    const { from, small } = size.current;
    if (!from) return;
    const full = box.current.getBoundingClientRect();
    const shape = ([w, h]) => ({ width: `${w}px`, height: `${h}px` });
    const done = () => { if (!open) { setThere(false); setAdding(false); } };
    if (still.matches) return done();
    const grow = box.current.animate([shape(from), shape(open ? [full.width, full.height] : small)], { duration: open ? 420 : 300, easing: 'cubic-bezier(.25, .9, .25, 1)', fill: open ? 'none' : 'forwards' });
    grow.onfinish = done;
    return () => grow.cancel();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (event) => { if (!box.current?.contains(event.target)) setOpen(false); };
    const key = (event) => {
      if (event.key !== 'Escape' || ui.layer || ui.menu) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen(false);
      box.current?.querySelector('.line-of')?.focus();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const list = devices();
  const on = list.filter((d) => d.on).length;
  const words = on === list.length ? many(list.length, 'device') : html`${on} of ${list.length}<span class="long"> connected</span>`;
  const only = ui.device && !open;
  return html`<section class="devices ${open ? 'open' : ''} ${there ? 'there' : ''} ${only && !there ? 'only' : ''}" aria-label="Your devices" ref=${box}>
    ${there ? html`<div class="all" inert=${!open}><${DeviceList} live=${open} adding=${adding} /></div>` : null}
    ${only && !there
      ? html`<button type="button" class="line-of" title="Show the chats of all devices again" onClick=${() => set({ device: null })}><span class="cut">Only ${deviceName(ui.device)}</span><${Icon} name="close" size="14" /></button>`
      : html`<div class="foot-of"><button type="button" class="line-of" aria-expanded=${open} title=${open ? 'Close' : 'Your devices'} onClick=${() => setOpen(!open)}><span class="plugs">${list.map((d) => html`<i key=${d.id} class="plug ${d.on ? '' : 'no'}"></i>`)}</span><span>${words}</span>${open ? html`<${Icon} name="down" size="15" />` : null}</button>${open ? html`<${Add} adding=${adding} set=${setAdding} />` : null}</div>`}
  </section>`;
}

/** Part of the settings. */
export function DeviceSettings() {
  const on = data.settings.machines !== false;
  const some = data.machines.list.length > 0 || !on;
  const [adding, setAdding] = useState(false);
  return html`<section><h3 class="label">Your devices</h3>
    <${DeviceList} adding=${adding} />
    <div class="foot-of"><${Add} adding=${adding} set=${setAdding} /></div>
    ${some ? html`<div class="line"><span class="grow">Show the chats of your other devices</span><button type="button" class="switch" role="switch" aria-checked=${on} aria-label="Show the chats of your other devices" onClick=${() => attempt('settings', { machines: !on })}></button></div>
    <p class="mu">The board reads there and changes nothing. In T3 you find its sign-in under Settings, Sharing & access, as “First Brain: other machines”.</p>` : null}
  </section>`;
}
