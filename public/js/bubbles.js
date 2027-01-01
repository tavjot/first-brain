// The studio: every project a small tree of bubbles on glass tubes. You can move all of them, they give way to
// each other, and whatever you click blows up right where it is. In the middle
// stands who leads: see studio.js.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, COLORS, colorOf, count, helperWords, Icon, iconOf, modelWords, openMenu, Picture, ratioOf, saysOf, sharedStarts, skinOf } from './bits.js';
import { answerAll, chats, company, data, ideaOf, ideaSaved, inFilter, isActive, isRecent, isVisual, keep, newIdea, openResult, questions, read, rounds, select, set, ui, wall, changeIdea, closePanel, closeResult, dropIdea, move, toast } from './data.js';
import { Devices } from './devices.js';
import { above, Naughty } from './naughty.js';
import { between, cursorOf, edgeAt, formOf } from './forms.js';
import { across, along, around, bounds, down, downward, fan, nook, path, relax, sideways, SPACE, spoke, thread, unfold } from './flow.js';
import { canRest } from './glance.js';
import { linksOf, putAway, reach, tie } from './ideas.js';
import { Where } from './machines.js';
import { Actions, Shelf } from './marks.js';
import { motion } from './motion.js';
import { fit as grow } from './notes.js';
import { opened, Pop } from './pop.js';
import { keepSizes, LEAST, MOST, normal, sizes } from './sizes.js';
import { stage } from './stage.js';
import { EmptySeat, Lead, onWorkOf, seated, studioColor } from './studio.js';
import { ForYou, Mark, sumOf, waiting } from './topics.js';
import { tubes } from './tubes.js';

const PHONE = 700;
const SMALL = 0.5; // smaller than this you rather move the map

// ---- what is on the map ----

// stay: chats that were active since you came here. One you have read becomes small, it does not vanish. Neither does
// one where something happened within a day.
// held: chats that are blown up, or on their way back. They keep their bubble until that is over.
// led: the chats that lead. They have a place of their own.
function plan(stay, held, led) {
  const blocks = wall().map((m) => {
    for (const c of m.active) stay.add(c.id);
    const calm = [...m.slots, ...m.quiet].filter((c) => c && c.state === 'idle');
    // What you put to sleep goes away right then.
    for (const c of calm) if (c.snoozed) stay.delete(c.id);
    const list = [...new Set([...m.slots.filter((c) => c && (isActive(c) || stay.has(c.id) || isRecent(c))), ...calm.filter((c) => c.star !== null || stay.has(c.id) || isRecent(c))])].filter((c) => c.state !== 'done' && !led.has(c.id));
    for (const id of held) if (data.chats.get(id)?.project === m.id && !led.has(id) && !list.some((c) => c.id === id)) list.push(data.chats.get(id));
    const quiet = chats().filter((c) => c.project === m.id && c.state === 'idle' && !list.includes(c) && !led.has(c.id));
    const folders = data.folders.filter((f) => f.project === m.id);
    const groups = folders.map((f) => ({ id: `folder:${f.id}`, folder: f, kids: list.filter((c) => c.folder === f.id) })).filter((g) => g.kids.length);
    const rest = list.filter((c) => !folders.some((f) => f.id === c.folder));
    if (rest.length) groups.push({ id: `bare:${m.id}`, bare: true, kids: rest });
    return { id: `project:${m.id}`, project: m.project, color: COLORS[colorOf(m.project)], skin: skinOf(m.project), groups, quiet, live: list.length > 0 };
  });
  return blocks;
}

// ---- faces ----

const Sign = ({ chat }) => (chat.state === 'needs' ? html`<i class="sg needs" title="Needs you"></i>` : chat.state === 'running' ? html`<i class="sg running spin" title="Running"></i>` : chat.state === 'ready' ? html`<${Icon} name="tick" size="13" />` : chat.snoozed ? html`<${Icon} name="clock" size="13" />` : null);
const shape = (words) => (words.length > 104 ? 300 : words.length > 64 ? 272 : 240);

function Thumb({ chat, r, more, width, box }) {
  return html`<button type="button" style=${box ?? ''} class="th ${isVisual(r) ? '' : 'words'}" aria-label=${`Open ${r.title}`} onClick=${() => openResult(chat.id, r.id)}>${isVisual(r) && r.v ? html`<${Picture} r=${r} width=${width} />` : html`<${Icon} name=${iconOf(r)} size="14" /><span>${r.title}</span>`}${more ? html`<b>+${more}</b>` : null}</button>`;
}

const picturesOf = (chat) => rounds(chat).last.filter((r) => isVisual(r) && r.v);
// form: how it is laid out in the size you gave it. Without one it is as large as what it has to say.
// seat: its topic, if it has one. small: one line is enough. brief: no files.
function Chat({ chat, starts, form, seat, small, brief }) {
  const { last } = rounds(chat);
  const start = /^[a-z0-9]+_/i.exec(chat.title)?.[0];
  const title = seat?.name ?? (starts.has(start) ? chat.title.slice(start.length) : chat.title);
  const asks = chat.state === 'needs';
  const words = saysOf(chat) || chat.line;
  const crew = chats().filter((c) => c.by === chat.id && isActive(c)).length;
  const when = ago(chat.state === 'running' && chat.since ? chat.since : chat.at);
  const pics = picturesOf(chat);
  const pic = pics[0];
  const r = pic ?? last[0];
  return html`<button type="button" class="tap" aria-label=${seat ? `${chat.title}, ${seat.name}: ${sumOf(seat.id)}` : chat.title} onClick=${() => select(chat.id)}></button>
    <div class="tx" style=${form ? `--lines:${form.lines}` : asks ? `width:${seat ? 216 : shape(words) - (pic ? 24 : 0)}px` : ''}>
      <h3><span class="nm"><${Sign} chat=${chat} /><span class="cut">${title}</span>${seat ? html`<${Mark} topic=${seat.id} />` : null}${seat && !['needs', 'running'].includes(chat.state) ? null : html`<small>${when}</small>`}${chat.helpers ? html`<small class="crew" title="Agents that work for this chat right now">${helperWords(chat)}</small>` : crew > 1 ? html`<small class="crew" title=${`It started ${crew} of these chats`}>leads ${crew}</small>` : null}</span>${chat.model && !small && isActive(chat) ? html`<small class="by" title=${modelWords(chat)}>${chat.model.name}</small>` : null}</h3>
      ${small || (form && !form.lines) ? null : asks ? html`<p class="qq">${words}</p>` : (form || isActive(chat)) && (pic || !r || form?.lines > 1) ? html`<p class="li">${words}</p>` : null}
      ${r && !pic && !brief && (!form || form.lines > 1) ? html`<${Thumb} chat=${chat} r=${r} more=${last.length - 1} />` : null}
      <${Where} chat=${chat} />
    </div>
    ${!form ? (pic ? html`<${Thumb} chat=${chat} r=${pic} more=${last.length - 1} />` : null) : form.boxes.length ? html`<div class="pics ${form.across ? '' : 'stack'}">${form.boxes.map(([w, h], i) => html`<${Thumb} key=${pics[i].id} chat=${chat} r=${pics[i]} more=${i === form.boxes.length - 1 ? last.length - i - 1 : 0} width=${w > 330 ? 960 : 480} box=${{ width: `${w}px`, height: `${h}px` }} />`)}</div>` : null}`;
}

function Root({ block }) {
  const asleep = block.quiet.filter((c) => c.snoozed).length;
  const quiet = block.quiet.length - asleep;
  const asked = block.quiet.filter((c) => c.ask && !c.snoozed).length;
  const rest = [quiet ? `${quiet} quiet${asked ? `, ${asked} asked` : ''}` : '', asleep ? `${asleep} snoozed` : ''].filter(Boolean).join(', ');
  const icon = block.project.icon;
  return html`<button type="button" class="tap" aria-label=${block.project.title} onClick=${() => set({ sheet: { project: block.project.id } })}></button>
    <h2>${icon?.emoji ? html`<em>${icon.emoji}</em>` : icon?.svg ? html`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: icon.svg }}></svg>` : null}${block.project.title}</h2>
    ${rest ? html`<p>${rest}</p>` : null}`;
}

function Idea({ idea }) {
  const on = ui.idea === idea.id;
  const box = useRef();
  useEffect(() => {
    grow(box.current, 200);
    if (!on || ui.focusIdea !== idea.id) return;
    ui.focusIdea = null;
    box.current?.focus({ preventScroll: true });
    box.current?.setSelectionRange(idea.text.length, idea.text.length);
  });
  const ties = linksOf(idea).length;
  if (!on) return html`<button type="button" class="tap" aria-label=${idea.text || 'An idea'} onClick=${() => { putAway(); set({ idea: idea.id }); }}></button><p>${idea.text}</p>${idea.sent ? html`<small>Sent ${ago(idea.sent) === 'now' ? 'just now' : `${ago(idea.sent)} ago`}</small>` : null}`;
  const send = async () => {
    await ideaSaved(idea.id);
    set({ layer: 'idea', idea: idea.id });
  };
  const remove = () => toast('The idea is deleted.', { label: 'Undo', action: dropIdea(idea.id) });
  return html`<label class="sr" for=${`idea-${idea.id}`}>Your idea</label><textarea id=${`idea-${idea.id}`} ref=${box} rows="1" value=${idea.text} placeholder="What are you thinking?" onInput=${(e) => changeIdea(idea.id, { text: e.target.value })} onKeyDown=${(e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      putAway();
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      e.target.blur();
    }
  }}></textarea>
    <div class="does"><button type="button" class="pri" disabled=${!idea.text.trim() || !ties} title=${ties ? '' : 'Click what it is about first'} onClick=${send}>${idea.sent ? 'Send again' : 'Send'}</button><button type="button" onClick=${putAway}>Done</button><span></span><button type="button" aria-label="Delete this idea" onClick=${remove}><${Icon} name="trash" size="14" /></button></div>`;
}

// ---- the bar ----

function Tools({ zoom, at, tidy, idea }) {
  const n = questions().length;
  if (ui.idea) return html`<div class="tools-of"><span class="say">Click the chats and projects this idea is about.</span><button type="button" class="pri" onClick=${putAway}>Done</button></div>`;
  return html`<div class="tools-of folds">
    <button type="button" class="pri" disabled=${!n} onClick=${answerAll}>${n ? html`Answer <span>${count(n, 'question')}</span>` : 'No open questions'}</button>
    <div class="fold-in"><div>
      <button type="button" onClick=${() => idea()}><${Icon} name="idea" size="15" /><span>Idea</span></button>
      <i></i>
      <div class="zoom" role="group" aria-label="Zoom"><button type="button" aria-label="Smaller" onClick=${() => zoom(1 / 1.2)}>−</button><button type="button" class="pc" aria-label="Show everything" title="Show everything" onClick=${() => zoom(0)}>${Math.round(at * 100)}%</button><button type="button" aria-label="Larger" onClick=${() => zoom(1.2)}>+</button></div>
      ${tidy ? html`<button type="button" title="Put everything back in its place" onClick=${tidy}>Tidy</button>` : null}
    </div></div>
  </div>`;
}

// ---- the map ----

const readPins = () => ({ studio: {}, down: {}, ...read('pins', {}) });

// The line that closes around a chat when work arrives there. It starts where the tube comes in and goes both ways.
function Arrived({ w, h, side, color }) {
  const r = Math.min(20, h / 2, w / 2);
  const half = (up) => `M0 ${h / 2}${up ? `V${r}Q0 0 ${r} 0H${w - r}Q${w} 0 ${w} ${r}V${h / 2}` : `V${h - r}Q0 ${h} ${r} ${h}H${w - r}Q${w} ${h} ${w} ${h - r}V${h / 2}`}`;
  return html`<svg class="arrived" width=${w} height=${h} viewBox=${`0 0 ${w} ${h}`} style=${{ '--c': color, scale: side < 0 ? '-1 1' : '' }} aria-hidden="true">${[half(true), half(false)].map((d) => html`<path key=${d} d=${d} pathLength="1" />`)}</svg>`;
}

export function Studio() {
  const sea = useRef();
  const world = useRef();
  const lines = useRef();
  const gone = useRef();
  const glass = useRef();
  const liquid = useRef();
  const air = useRef(); // the conductor, and what it sends
  const m = useRef(null);
  const link = useRef({}); // how a window that is open talks to the map
  const now = useRef({ threads: [], sides: undefined, pins: readPins(), wish: new Map(), drag: null, sign: '', stay: new Set(), pops: new Map(), paints: new Map(), rings: new Map(), scene: null });
  const [size, setSize] = useState(null);
  const [near, setNear] = useState(null);
  const [acts, setActs] = useState(null); // the chat you rest on, with what you can do with it
  const [, again] = useState(0);
  const phone = size && size[0] < PHONE;
  const s = now.current;
  s.phone = phone;
  const curve = (l) => (s.phone ? downward : l.way === 'fan' ? (a, b) => fan(a, b, s.clear) : l.way === 'spoke' ? spoke : sideways);
  // Between two bubbles. What leads away from the conductor begins where the figure in the middle ends.
  const stringOf = (l, a, b) => {
    const p = curve(l)(a, b);
    if (!l.key.startsWith('lead>') || !m.current.stage) return p;
    const [x, y] = [p[0][0] - a.x, p[0][1] - a.y];
    const by = m.current.stage.inner / Math.hypot(x, y);
    return [[a.x + x * by, a.y + y * by], ...p.slice(1)];
  };

  // Every frame: the tubes, the dotted lines, and whatever is blown up, all from the same places.
  const draw = (things, cam, busy) => {
    const at = (id) => { const t = things.get(id); return t && { x: t.x, y: t.y, w: t.cw, h: t.ch }; };
    m.current.tubes.draw(cam, (l) => {
      const [a, b] = [at(l.a), at(l.b)];
      if (l.b === 'seat:you' && !s.way) return null; // somebody stands in between
      return a && b && { p: stringOf(l, a, b), o: Math.min(1, Math.max(0, Math.min(things.get(l.a).o, things.get(l.b).o))) };
    });
    const hub = things.get(s.boss);
    if (hub) m.current.stage.draw({ x: hub.x * cam.k + cam.x, y: hub.y * cam.k + cam.y, k: cam.k * hub.s, o: hub.o, away: hub.g > 0.18 }, busy);
    for (const l of s.threads) if (l.el && things.has(l.a) && things.has(l.b)) l.el.setAttribute('d', path(thread(at(l.a), at(l.b), things.get(l.stem))));
    for (const [id, pop] of s.pops) {
      const t = things.get(id);
      if (!t) continue;
      const [w, h] = [t.cw * cam.k, t.ch * cam.k];
      s.paints.get(id)?.({ x: t.x * cam.k + cam.x - w / 2, y: t.y * cam.k + cam.y - h / 2, w, h, g: t.g, o: t.o, k: cam.k, busy });
      const away = t.g > 0.18;
      if (t.el && t.away !== away) t.el.style.visibility = (t.away = away) ? 'hidden' : '';
      // It is a bubble again.
      if (pop.leaving && t.g < 0.004 && t.tg === 0) {
        s.pops.delete(id);
        queueMicrotask(() => again((n) => n + 1));
      }
    }
  };

  useLayoutEffect(() => {
    const measure = () => setSize([sea.current.clientWidth, sea.current.clientHeight]);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(sea.current);
    m.current = Object.assign(motion({ world: world.current, draw }), { tubes: tubes(glass.current, liquid.current) });
    m.current.stage = stage(air.current, {
      way: (id) => link.current.lines(id),
      arrive: (id) => link.current.arrive(id),
      nudge: (id, { x = 0, y = 0, s: by = 0 }) => {
        const t = m.current.things.get(id);
        if (!t || s.drag || t.g) return;
        Object.assign(t, { vx: t.vx + x, vy: t.vy + y, vs: t.vs + by });
        m.current.wake();
      },
      says: (what) => { s.scene = what; again((n) => n + 1); },
    });
    document.fonts.ready.then(() => { s.sign = ''; again((n) => n + 1); });
    return () => {
      watcher.disconnect();
      m.current.stop();
      m.current.tubes.stop();
      m.current.stage.stop();
    };
  }, []);

  const { lead, seats, of: seatOf } = seated();
  const blocks = plan(s.stay, s.pops.keys(), seatOf);
  const idea = ideaOf(ui.idea);
  const starts = sharedStarts(chats());
  const nodes = blocks.flatMap((b) => [
    { id: b.id, kind: 'root', block: b, up: null },
    ...b.groups.flatMap((g) => [{ id: g.id, kind: g.bare ? 'bare' : 'hub', group: g, block: b, up: b.id }, ...g.kids.map((c) => ({ id: c.id, kind: 'chat', chat: c, block: b, up: g.id }))]),
  ]);
  // Whoever leads belongs to no project here.
  const free = (id) => ({ id, project: { id: null }, color: studioColor(), skin: '', live: true });
  const boss = { id: lead?.id ?? 'seat:conductor', kind: lead ? 'chat' : 'seat', lead: true, chat: lead ?? undefined, block: free('seat:conductor'), up: null };
  nodes.push(boss);
  for (const seat of seats) nodes.push({ id: seat.chat?.id ?? `seat:${seat.id}`, kind: seat.chat ? 'chat' : 'seat', seat, chat: seat.chat, block: free(`seat:${seat.id}`), up: null });
  // What waits for you on the lists stands above all of them.
  const crown = waiting() ? 'seat:you' : null;
  if (crown) nodes.push({ id: crown, kind: 'foryou', seat: { id: 'you', name: 'For you' }, block: free(crown), up: null });
  const ideas = data.stickies.filter((x) => x.text.trim() || x.id === ui.idea).map((x) => ({ id: `idea:${x.id}`, kind: 'mine', idea: x, up: null }));
  const all = [...nodes, ...ideas];
  const has = new Map(all.map((n) => [n.id, n]));

  // What belongs together lights up: the chats one works with, or what an idea is about.
  const lit = near ?? (ui.idea ? `idea:${ui.idea}` : null);
  const partners = [];
  const on = has.get(lit);
  if (on?.kind === 'chat') for (const { chat } of company(on.chat)) if (has.has(chat.id)) partners.push(chat.id);
  if (on?.kind === 'mine') for (const l of linksOf(on.idea)) { const id = l.startsWith('chat:') ? l.slice(5) : l; if (has.has(id)) partners.push(id); }
  const bright = lit && partners.length ? new Set([lit, ...partners]) : null;

  // Colour runs through every tube that leads to somebody who is working.
  const works = (n) => (n.kind === 'chat' ? n.chat.state === 'running' : n.group.kids.some((c) => c.state === 'running'));
  const awake = (n) => (n.kind === 'chat' ? isActive(n.chat) && !n.chat.away : n.group.kids.some((c) => isActive(c) && !c.away));
  // The chats that are on work the conductor gave out. It runs to them all the way from the middle, for as long as they work.
  const crew = lead ? nodes.filter((n) => n.kind === 'chat' && n !== boss && n.chat.state === 'running' && onWorkOf(lead, n.chat)) : [];
  const led = new Set(crew.map((n) => n.block.id));
  // From the conductor to every project and every topic. Slimmer than the others. Work you gave out yourself begins at the project.
  const reins = !phone ? nodes.filter((n) => n.kind === 'root' || n.seat).map((n) => ({ key: `lead>${n.id}`, a: boss.id, b: n.id, color: n.block.color, thick: n.kind === 'seat' || n.kind === 'foryou' ? 2.5 : 4, way: n.seat ? 'spoke' : 'fan', run: n.seat ? n.chat?.state === 'running' : led.has(n.id), full: n.kind === 'root' ? n.block.live : Boolean(n.chat), pale: Boolean(bright) })) : [];
  const strings = reins.concat(nodes.filter((n) => n.up && n.kind !== 'bare').map((n) => {
    const a = has.get(n.up).kind === 'bare' ? n.block.id : n.up;
    return { key: `${a}>${n.id}`, a, b: n.id, color: n.block.color, thick: n.kind === 'hub' ? 7 : 5.5, run: works(n), full: awake(n), pale: Boolean(bright) };
  }));
  const threads = bright ? partners.map((p) => ({ key: `t:${lit}>${p}`, a: lit, b: p, stem: on.block?.id })) : [];

  // What is blown up. It stays in this list until it is back in its bubble.
  const open = opened((id) => has.has(id));
  const leads = has.get(open?.id);
  if (leads?.lead || leads?.seat) Object.assign(open, { color: leads.block.color, skin: '' });
  for (const [id, pop] of s.pops) if (id !== open?.id) pop.leaving = true;
  if (open) s.pops.set(open.id, Object.assign(s.pops.get(open.id) ?? {}, open, { leaving: false }));

  // ---- where everything goes ----
  const pins = s.pins[phone ? 'down' : 'studio'];
  const kept = chats().filter((c) => c.star !== null && c.state !== 'done' && !seatOf.has(c.id)).sort((a, b) => (a.star < b.star ? -1 : 1));
  const shelf = kept.length > 0;
  const view = size && { w: size[0], h: size[1], top: shelf || canRest.matches ? 68 : phone ? 20 : 26, bottom: 84 };
  const sizeOf = (n) => (n.kind === 'chat' && !n.lead && !phone && sizes()[n.id]) || null;
  const solid = () => [...m.current.things.values()].filter((t) => t.w && !t.bare && has.has(t.id));
  const homes = () => bounds(solid().map((t) => ({ x: t.hx, y: t.hy, w: t.w, h: t.h })));
  const camera = (soft = true, whole = false) => {
    const { cam } = m.current;
    const box = homes();
    const to = { k: Math.min(1, (view.w - 24) / box.w) };
    if (phone) Object.assign(to, { x: view.w / 2 - (box.x + box.w / 2) * to.k, y: view.top + above() * to.k - box.y * to.k });
    // The conductor is always in the middle of the window.
    else {
      const { hx, hy } = m.current.things.get(boss.id);
      const [X, Y] = [Math.max(hx - box.x, box.x + box.w - hx) + 28, Math.max(hy - box.y, box.y + box.h - hy)];
      const high = view.h - view.top - view.bottom;
      to.k = Math.min(1.1, Math.max(whole ? 0.3 : SMALL, Math.min(view.w / (2 * X), high / (2 * Y))));
      Object.assign(to, { x: view.w / 2 - hx * to.k, y: view.top + high / 2 - hy * to.k });
    }
    Object.assign(cam, { tx: to.x, ty: to.y, tk: to.k, stiff: 130 });
    if (!soft || !cam.ready) Object.assign(cam, { x: to.x, y: to.y, k: to.k, ready: true });
  };
  const allSeen = () => {
    const { cam } = m.current;
    const box = homes();
    const [l, t] = [box.x * cam.tk + cam.tx, box.y * cam.tk + cam.ty];
    return l > 6 && t > 6 && l + box.w * cam.tk < view.w - 6 && t + box.h * cam.tk < view.h - 70;
  };
  const settle = () => {
    const { things } = m.current;
    let sizes = new Map();
    const measured = () => (sizes = new Map([...things.values()].map((t) => [t.id, { id: t.id, w: t.w, h: t.h, bare: t.bare }])));
    measured();
    const groupsOf = (b) => b.groups.map((g) => ({ ...sizes.get(g.id), bare: Boolean(g.bare), kids: g.kids.map((c) => sizes.get(c.id)) }));
    const rowsOf = () => [seats.slice(0, 2), seats.slice(2)].map((row) => row.map((seat) => sizes.get(seat.chat?.id ?? `seat:${seat.id}`)));
    const room = [size[0] - 56, phone ? 1e6 : size[1] - view.top - view.bottom];
    const auto = new Map();
    let rim = []; // how far the picture may go without getting smaller
    if (phone) {
      // One below the other. A project without anybody active is only a name: it takes a free place, like the ideas do.
      let y = 0;
      for (const b of blocks.filter((x) => x.live)) {
        const map = down(sizes.get(b.id), groupsOf(b));
        const box = bounds([...map.values()].filter((n) => n.w && !n.bare));
        for (const n of map.values()) auto.set(n.id, { ...n, y: n.y + y - box.y });
        y += box.h + SPACE;
      }
    } else {
      const place = (top) => around(blocks.map((b) => ({ id: b.id, map: across(sizes.get(b.id), groupsOf(b)) })), sizes.get(boss.id), rowsOf(), room, s.sides, top);
      // On a full map everything is small. What you have to read in the middle, where there is room, then gets larger.
      const { X, Y } = place(null);
      const z = Math.round(Math.min(1.7, Math.max(1, 0.86 / Math.max(SMALL, Math.min(room[0] / (2 * X), room[1] / (2 * Y))))) * 10) / 10;
      if (Math.abs(z - (s.z ?? 1)) > 0.11) {
        s.z = z;
        world.current.style.setProperty('--z', z);
        for (const n of nodes) if (n.seat) {
          const t = things.get(n.id);
          if (!t.el) continue;
          const is = { w: t.el.offsetWidth, h: t.el.offsetHeight };
          Object.assign(t, is, t.g ? {} : { cw: is.w, ch: is.h, tw: is.w, th: is.h });
        }
        measured();
      }
      const got = place(crown && sizes.get(crown));
      Object.assign(s, { sides: got.sides, clear: got.clear, way: got.free });
      rim = [[-got.X, 0], [got.X, 0], [0, -got.Y], [0, got.Y]].map(([x, y]) => ({ x, y, w: 1, h: 1 }));
      for (const n of got.at.values()) auto.set(n.id, n);
    }
    // What you moved stays moved, together with everything that hangs on it.
    const off = (id) => { let [x, y] = [0, 0]; for (let n = has.get(id); n; n = has.get(n.up)) if (pins[n.id]) { x += pins[n.id][0]; y += pins[n.id][1]; } return [x, y]; };
    let list = [...auto.values()].map((n) => { const [x, y] = off(n.id); return { ...n, x: n.x + x, y: n.y + y }; });
    // Ideas take the free places in between, close to what they are about. So do the quiet projects.
    const all_ = bounds([...rim, ...list.filter((n) => n.w && !n.bare)]);
    const full = Math.max(all_.w / room[0], all_.h / room[1]); // up to here nothing gets smaller
    const where = new Map(list.map((n) => [n.id, n]));
    const points = strings.flatMap((l) => { const [a, b] = [where.get(l.a), where.get(l.b)]; return a && b ? along(curve(l)(a, b)) : []; });
    const fixed = new Set(Object.keys(pins).filter((id) => list.some((n) => n.id === id)));
    // On a phone whoever leads stands above everything.
    if (phone) {
      const top = list.length ? bounds(list.filter((n) => n.w && !n.bare)) : { x: 0, y: 0, w: 0 };
      const cx = top.x + top.w / 2;
      let y = top.y - 40;
      // As many topics next to each other as fit. Where a chat is wider than the phone, everything is a little smaller.
      const wide = Math.max(size[0] - 24, top.w);
      const lines = [];
      const long = (row) => row.reduce((w, n) => w + n.w + 8, -8);
      for (const n of rowsOf().flat()) if (lines.length && long([...lines.at(-1), n]) <= wide) lines.at(-1).push(n); else lines.push([n]);
      for (const row of lines.reverse()) {
        const h = Math.max(...row.map((n) => n.h));
        let x = cx - long(row) / 2;
        for (const n of row) { list.push({ ...n, x: x + n.w / 2, y: y - h / 2 }); x += n.w + 8; }
        y -= h + 12;
      }
      for (const id of [crown, boss.id]) {
        const n = sizes.get(id);
        if (!n) continue;
        y -= id === crown ? 16 : 14;
        list.push({ ...n, x: cx, y: y - n.h / 2 });
        y -= n.h;
      }
    }
    for (const { id, idea } of [...ideas, ...(phone ? blocks.filter((b) => !b.live) : [])]) {
      const me = sizes.get(id);
      const wish = s.wish.get(id);
      s.wish.delete(id);
      if (wish?.stay) {
        pins[id] = beside(wish, list);
        keep('pins', s.pins);
      }
      const by = pins[id] && list.find((n) => n.id === pins[id][2]);
      const free = (goal) => nook(me, [...rim, ...list.filter((n) => n.w && !n.bare)], points, goal, room, { full, below: phone });
      const spot = by ? { x: by.x + pins[id][0], y: by.y + pins[id][1] } : wish?.near ? free([wish.x, wish.y]) : wish ?? free(goalOf(idea, list));
      if (by || (wish && !wish.near)) fixed.add(id);
      list.push({ ...me, x: spot.x, y: spot.y });
    }
    // Nobody pushes the conductor out of the middle. Who would lie on it gives way.
    if (fixed.size && !phone) {
      const hub = list.find((n) => n.id === boss.id);
      for (const n of list) if (Math.abs(n.x - hub.x) < (n.w + hub.w) / 2 + 10 && Math.abs(n.y - hub.y) < (n.h + hub.h) / 2 + 10) fixed.delete(n.id);
      fixed.add(boss.id);
    }
    if (fixed.size) {
      const free = new Map(relax(list, fixed).map((n) => [n.id, n]));
      list = list.map((n) => free.get(n.id) ?? n);
    }
    for (const n of list) Object.assign(things.get(n.id), { hx: n.x, hy: n.y });
    // Questions come in the order in which you read the map.
    ui.order = [...seatOf.keys(), ...blocks.flatMap((b) => b.groups.flatMap((g) => g.kids)).map((c) => c.id)];
  };
  // What hangs on nothing keeps its distance to the bubble you put it next to, wherever that one goes.
  const loose = (id) => id.startsWith('idea:') || (phone && has.get(id)?.block?.live === false);
  const beside = (at, list) => {
    const off = (n) => Math.hypot(Math.max(0, Math.abs(n.x - at.x) - n.w / 2), Math.max(0, Math.abs(n.y - at.y) - n.h / 2));
    const by = list.filter((n) => n.w && !n.bare && !loose(n.id)).sort((a, b) => off(a) - off(b))[0];
    return by && [Math.round(at.x - by.x), Math.round(at.y - by.y), by.id];
  };
  // Close to what an idea is about, or in the corner at the end.
  const goalOf = (about, list) => {
    const solid = list.filter((n) => n.w && !n.bare);
    const at = new Map(list.map((n) => [n.id, n]));
    const mine = (about ? linksOf(about) : []).map((l) => at.get(l.startsWith('chat:') ? l.slice(5) : l)).filter(Boolean);
    if (mine.length) return [mine.reduce((n, x) => n + x.x, 0) / mine.length, mine.reduce((n, x) => n + x.y, 0) / mine.length];
    const box = bounds(solid);
    return [box.x + box.w, box.y + box.h];
  };

  // Everybody at home, or making room for the one that is blown up.
  const spread = () => {
    const { things, cam } = m.current;
    for (const t of things.values()) Object.assign(t, { tx: t.hx, ty: t.hy, tw: t.w, th: t.h, tg: 0 });
    const pop = open && s.pops.get(open.id);
    const me = pop && things.get(pop.id);
    if (!me || !pop.size) return;
    // What is in it is as large as in a window. The map around it may be smaller or larger than that.
    if (pop.top !== pop.sized) Object.assign(pop, { sized: pop.top, k: cam.tk, see: null, at: null });
    pop.see ??= { l: (24 - cam.tx) / pop.k, t: (22 - cam.ty) / pop.k, r: (view.w - 24 - cam.tx) / pop.k, b: (view.h - 22 - cam.ty) / pop.k };
    const [w, h] = pop.size.map((n) => n / pop.k);
    // Whoever leads stays together when a chat of a project opens.
    const lone = has.get(me.id)?.lead || has.get(me.id)?.seat;
    const blockOf = (n) => (!lone && (n.lead || n.seat) ? boss.id : n.block?.id);
    const list = phone ? [] : solid().map((t) => ({ id: t.id, x: t.hx, y: t.hy, w: t.w, h: t.h, up: has.get(t.id).up, block: blockOf(has.get(t.id)) }));
    if (!phone && !list.some((n) => n.id === me.id)) list.push({ id: me.id, x: me.hx, y: me.hy, w: me.w, h: me.h });
    for (const n of phone ? [{ id: me.id, x: (view.w / 2 - cam.tx) / pop.k, y: (view.h / 2 - cam.ty) / pop.k }] : unfold(list, me.id, { w, h }, pop.see, 26, pop.at, lone ? null : boss.id).values()) Object.assign(things.get(n.id), { tx: n.x, ty: n.y });
    Object.assign(me, { tw: w, th: h, tg: 1 });
  };
  Object.assign(link.current, {
    join: (id, paint) => {
      s.paints.set(id, paint);
      return () => s.paints.delete(id);
    },
    size: (id, size, top) => {
      const pop = s.pops.get(id);
      if (!pop || pop.leaving || (pop.top === top && pop.size?.join() === size.join())) return;
      Object.assign(pop, { size, top });
      if (s.open !== id) return; // it opens in this very moment, and the map takes care of it below
      spread();
      m.current.wake();
    },
    // You pull at its edge: it follows the pointer, and the others follow it. Without a size it goes back to the usual one.
    pull: (id, size, at, top) => {
      const [pop, t, { cam }] = [s.pops.get(id), m.current.things.get(id), m.current];
      if (!pop || !t) return;
      if (!size) return void Object.assign(pop, { at: null, size: null });
      Object.assign(pop, { size, top, at: { x: (at.x - cam.x) / cam.k, y: (at.y - cam.y) / cam.k } });
      spread();
      Object.assign(t, { x: t.tx, y: t.ty, cw: t.tw, ch: t.th, g: 1, vx: 0, vy: 0, vcw: 0, vch: 0 });
      m.current.wake();
    },
  });

  useLayoutEffect(() => {
    if (!size || !m.current) return;
    const { things, cam } = m.current;
    m.current.tubes.size(...size);
    m.current.stage.size(...size);
    const els = new Map([...world.current.querySelectorAll('[data-bubble]')].map((el) => [el.dataset.bubble, el]));
    let fresh = 0;
    let changed = false;
    let stir = false;
    const first = !things.size;
    for (const n of all) {
      const el = els.get(n.id) ?? null;
      const is = el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: 0, h: 0 };
      const t = things.get(n.id);
      if (!t) {
        // It grows out of whatever it hangs on.
        const from = s.wish.get(n.id) ?? things.get(n.up) ?? { x: 0, y: 0 };
        things.set(n.id, Object.assign(m.current.add(n.id, el, is, from, first ? Math.min(0.5, 0.02 * fresh) : 0), { bare: n.kind === 'bare', stiff: n.kind === 'root' ? 170 : n.kind === 'chat' ? 120 : 145 }));
        fresh++;
        changed = true;
        continue;
      }
      t.el = el;
      t.to = n.chat?.state === 'done' && s.pops.get(n.id)?.leaving ? 0 : 1;
      if (Math.abs(t.w - is.w) > 0.5 || Math.abs(t.h - is.h) > 0.5) {
        Object.assign(t, is, t.g ? {} : { cw: is.w, ch: is.h, tw: is.w, th: is.h });
        changed = true;
      }
    }
    // A chat that is nowhere on the map grows out of the middle.
    if (open?.id === 'nowhere' && !things.has('nowhere')) m.current.add('nowhere', null, { w: 160, h: 50 }, { x: (view.w / 2 - cam.x) / cam.k, y: (view.h / 2 - cam.y) / cam.k });
    for (const [id, t] of things) if (!has.has(id) && !s.pops.has(id)) {
      fade(t);
      things.delete(id);
      changed = true;
    }
    // The dotted lines are in the page, the tubes are painted.
    const paths = new Map([...lines.current.children].map((el) => [el.dataset.s, el]));
    s.threads = threads.map((l) => ({ ...l, el: paths.get(l.key) }));
    m.current.tubes.set(strings);
    const sign = `${phone ? above() : ''} ${size.join()} ${view.top} ${all.map((n) => `${n.id}<${n.up}`).join()}`;
    const other = s.size !== size.join();
    const turned = (s.open ?? null) !== (open?.id ?? null);
    const me = open && !turned && things.get(open.id);
    const stood = me && [me.tx, me.ty];
    if (other) for (const pop of s.pops.values()) pop.sized = null;
    if ((changed || sign !== s.sign || s.fresh) && !s.drag && !(ui.idea && !fresh && !other)) {
      Object.assign(s, { sign, size: size.join(), fresh: false });
      settle();
      // What you made larger stays under your hand, and the map moves around it.
      const held = s.stood && things.get(s.stood.id);
      if (held) {
        const { x, y, side } = s.stood;
        const [dx, dy] = [held.hx - (side[0] * held.w) / 2 - x, held.hy - (side[1] * held.h) / 2 - y];
        for (const t of things.values()) Object.assign(t, { x: t.x + dx, y: t.y + dy });
        Object.assign(cam, { x: cam.x - dx * cam.k, y: cam.y - dy * cam.k, tx: cam.tx - dx * cam.tk, ty: cam.ty - dy * cam.tk });
      }
      s.stood = null;
      if (first) for (const t of things.values()) { let up = has.get(t.id); while (up?.up) up = has.get(up.up); const from = things.get(up.id); Object.assign(t, { x: from.hx, y: from.hy }); }
      // After you moved something the view stays, unless that pushed somebody out of it.
      if (!open && !s.free && !(s.dropped && allSeen())) camera(!first);
      s.dropped = false;
      stir = true;
    } else if (changed && ui.idea) s.fresh = true;
    if (turned) {
      const [t, before] = [open && things.get(open.id), s.open && things.get(s.open)];
      if (before) Object.assign(before, { stiff: 150, damp: 1 }, s.open === 'nowhere' ? { to: 0 } : {});
      if (t) {
        Object.assign(t, { stiff: 165, damp: 0.84, to: 1 });
        s.back ??= { x: cam.tx, y: cam.ty, k: cam.tk };
        // What is out of the window comes into it first.
        const [x, y] = [t.hx * cam.tk + cam.tx, t.hy * cam.tk + cam.ty];
        const [mx, my] = [Math.min(view.w / 2, (t.w / 2) * cam.tk + 24), Math.min(view.h / 2, (t.h / 2) * cam.tk + 24)];
        if (!phone) Object.assign(cam, { tx: cam.tx + Math.max(0, mx - x) - Math.max(0, x - view.w + mx), ty: cam.ty + Math.max(0, my - y) - Math.max(0, y - view.h + my), stiff: 130 });
      } else {
        // Everything as it was before, unless you moved the map yourself in the meantime.
        if (!s.free) camera();
        else if (s.back) Object.assign(cam, { tx: s.back.x, ty: s.back.y, tk: s.back.k, stiff: 130 });
        s.back = null;
      }
      s.open = open?.id ?? null;
      stir = true;
    }
    if (stir || open) spread();
    // When the map changes behind something you are reading, the map moves and not what you read.
    if (stood && (me.tx !== stood[0] || me.ty !== stood[1])) {
      const [dx, dy] = [me.tx - stood[0], me.ty - stood[1]];
      for (const t of things.values()) Object.assign(t, { x: t.x + dx, y: t.y + dy });
      Object.assign(cam, { x: cam.x - dx * cam.k, y: cam.y - dy * cam.k, tx: cam.tx - dx * cam.tk, ty: cam.ty - dy * cam.tk });
      const pop = s.pops.get(open.id);
      pop.see = { l: pop.see.l + dx, r: pop.see.r + dx, t: pop.see.t + dy, b: pop.see.b + dy };
      if (s.back) Object.assign(s.back, { x: s.back.x - dx * s.back.k, y: s.back.y - dy * s.back.k });
      stir = true;
    }
    s.boss = boss.id;
    m.current.stage.set({
      cast: els.get(boss.id)?.querySelector('.cast') ?? null,
      state: { needs: 'ask', running: 'think' }[lead?.state] ?? 'rest',
      crew: crew.map((n) => ({ id: n.id, color: n.block.color })),
      pale: pale(boss),
      colors: blocks.filter((b) => b.project.id).map((b) => b.color),
      fun: ui.naughty,
    });
    if (Math.round(cam.tk * 100) !== s.zoom) { s.zoom = Math.round(cam.tk * 100); again((n) => n + 1); }
    if (stir || fresh) m.current.wake();
    else m.current.show();
  });

  // ---- zoom and move ----
  // You moved the map yourself, so it stays where you put it.
  const freed = () => Object.assign(s, { free: true, back: null });
  const zoomTo = (k, x = view.w / 2, y = view.h / 2, stiff = 260) => {
    const { cam } = m.current;
    const next = Math.min(2, Math.max(0.3, k));
    Object.assign(cam, { tx: x - ((x - cam.tx) * next) / cam.tk, ty: y - ((y - cam.ty) * next) / cam.tk, tk: next, stiff });
    freed();
    m.current.wake();
    again((n) => n + 1);
  };
  const zoom = (by) => {
    if (by) return zoomTo(m.current.cam.tk * by);
    // Where not everything fits, a second click shows all of it, small.
    s.whole = !s.free && !s.whole;
    s.free = false;
    camera(true, s.whole);
    m.current.wake();
    again((n) => n + 1);
  };
  // The map never gets lost: a part of it always stays in view.
  const hold = () => {
    const { cam } = m.current;
    const box = homes();
    const see = 160;
    cam.tx = Math.min(view.w - see - box.x * cam.tk, Math.max(see - (box.x + box.w) * cam.tk, cam.tx));
    cam.ty = Math.min(view.h - see - box.y * cam.tk, Math.max(see - (box.y + box.h) * cam.tk, cam.ty));
  };
  useEffect(() => {
    const el = sea.current;
    const wheel = (event) => {
      if (event.target.closest('textarea') && !event.ctrlKey) return;
      event.preventDefault();
      if (!m.current || !view) return;
      resting(null);
      const zero = el.getBoundingClientRect();
      const { cam } = m.current;
      const unit = event.deltaMode === 1 ? 18 : 1;
      if (event.ctrlKey || event.metaKey) return zoomTo(cam.tk * Math.exp(-event.deltaY * unit * (Math.abs(event.deltaY) > 40 ? 0.0022 : 0.01)), event.clientX - zero.left, event.clientY - zero.top, 700);
      freed();
      Object.assign(cam, { tx: cam.tx - event.deltaX * unit, ty: cam.ty - event.deltaY * unit, stiff: 900 });
      hold();
      m.current.wake();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  const world_ = (event) => {
    const zero = sea.current.getBoundingClientRect();
    const { cam } = m.current;
    return { x: (event.clientX - zero.left - cam.x) / cam.k, y: (event.clientY - zero.top - cam.y) / cam.k };
  };

  // ---- hands: moving a bubble, moving the map, pinching ----
  const hand = useRef({ at: new Map(), g: null, moved: false, timer: 0 });
  const belongs = (id) => { const list = [id]; for (const n of nodes) if (list.includes(n.up)) list.push(n.id); return new Set(list); };
  // What leaves the map shrinks away where it was.
  const fade = (t) => {
    if (!t.el || t.o < 0.5 || t.g > 0.1) return;
    const el = t.el.cloneNode(true);
    delete el.dataset.bubble;
    el.inert = true;
    el.querySelector('.acts-on')?.remove();
    gone.current.append(el);
    el.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.8 }], { duration: 260, easing: 'cubic-bezier(.4, 0, 1, 1)' }).finished.finally(() => el.remove());
  };
  // Pulling at an edge: the other side stays where it is, and the neighbours give way.
  const grab = (id, side) => {
    const { things } = m.current;
    s.drag = { id, side, own: new Set([id]), base: new Map([...things.values()].map((t) => [t.id, { id: t.id, x: t.tx, y: t.ty, w: t.w, h: t.h, bare: t.bare }])) };
    for (const t of things.values()) Object.assign(t, { stiff: 190, damp: 0.8 });
    resting(null);
  };
  const stretch = (dx, dy) => {
    const { things, cam } = m.current;
    const { id, side, base } = s.drag;
    const [t, from] = [things.get(id), base.get(id)];
    const w = Math.round(between(from.w + side[0] * dx, LEAST[0], Math.min(MOST[0], (view.w - 60) / cam.k)));
    const h = Math.round(between(from.h + side[1] * dy, LEAST[1], Math.min(MOST[1], (view.h - 60) / cam.k)));
    const [x, y] = [from.x + (side[0] * (w - from.w)) / 2, from.y + (side[1] * (h - from.h)) / 2];
    sizes()[id] = [w, h];
    Object.assign(t, { w, h, cw: w, ch: h, tw: w, th: h, x, y, tx: x, ty: y, vx: 0, vy: 0, s: 1, vs: 0 });
    Object.assign(t.el.querySelector('.skin').style, { width: `${w}px`, height: `${h}px` });
    // It grows in small steps, so that everybody is pushed away and nobody lands on the other side.
    let list = [...base.values()].filter((n) => n.w && !n.bare);
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(w - from.w), Math.abs(h - from.h)) / 28));
    for (let i = 1; i <= steps; i++) {
      const by = (a, b) => a + ((b - a) * i) / steps;
      list = relax(list.map((n) => (n.id === id ? { ...n, x: by(from.x, x), y: by(from.y, y), w: by(from.w, w), h: by(from.h, h) } : n)), s.drag.own, 12, i === steps ? 24 : 6);
    }
    for (const n of list) if (n.id !== id && things.has(n.id)) Object.assign(things.get(n.id), { tx: n.x, ty: n.y });
    m.current.wake();
    again((n) => n + 1);
  };
  const settled = () => {
    const { things } = m.current;
    const { id, side } = s.drag;
    const t = things.get(id);
    for (const one of things.values()) Object.assign(one, { stiff: 130, damp: 0.86 });
    if (sizes()[id]) {
      s.stood = { id, side, x: t.x - (side[0] * t.w) / 2, y: t.y - (side[1] * t.h) / 2 };
      keepSizes();
      Object.assign(s, { fresh: true, dropped: true });
    }
    s.drag = null;
    again((n) => n + 1);
  };
  // The side that points away from the name of its project. That is where it can grow.
  const outer = (n) => { const [t, root] = [m.current?.things.get(n.id), m.current?.things.get(n.block.id)]; return t && root && t.hx < root.hx ? -1 : 1; };
  // The edge of a chat under the pointer.
  const edge = (event, id) => {
    const t = m.current?.things.get(id);
    if (!t || phone || open || ui.idea || event.pointerType === 'touch' || has.get(id)?.kind !== 'chat' || has.get(id).lead || event.target.closest('.acts-on')) return null;
    if (event.target.closest('.corner')) return [outer(has.get(id)), 1];
    const { cam } = m.current;
    const p = world_(event);
    return edgeAt(p.x - t.x, p.y - t.y, t.w, t.h, 7 / cam.k, 17 / cam.k);
  };
  const pickUp = (id) => {
    const { things } = m.current;
    const own = belongs(id);
    s.drag = { id, own, base: new Map([...things.values()].map((t) => [t.id, { id: t.id, x: t.tx, y: t.ty, w: t.w, h: t.h, bare: t.bare }])), off: [0, 0] };
    for (const one of own) { const t = things.get(one); Object.assign(t, one === id ? { stiff: 1100, damp: 1, ts: 1.05 } : { stiff: 190, damp: 0.7 }); }
    things.get(id).el?.classList.add('held');
    sea.current.classList.add('holding');
    resting(id);
  };
  const carry = (dx, dy) => {
    const { things } = m.current;
    const { own, base } = s.drag;
    s.drag.off = [dx, dy];
    const list = [...base.values()].map((n) => (own.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n));
    const free = new Map(relax(list, own, 12, 14).map((n) => [n.id, n]));
    for (const n of list) { const to = free.get(n.id) ?? n; Object.assign(things.get(n.id), { tx: to.x, ty: to.y }); }
    m.current.wake();
  };
  const letGo = (speed) => {
    const { things } = m.current;
    const { id, own, off, base } = s.drag;
    const t = things.get(id);
    for (const one of own) Object.assign(things.get(one), { stiff: 130, damp: 0.82, ts: 1 });
    t.el?.classList.remove('held');
    sea.current.classList.remove('holding');
    // It glides on a little, the way you let it go.
    const [x, y] = [off[0] + speed[0] * 0.07, off[1] + speed[1] * 0.07];
    const next = [(pins[id]?.[0] ?? 0) + x, (pins[id]?.[1] ?? 0) + y];
    if (loose(id)) pins[id] = beside({ x: base.get(id).x + x, y: base.get(id).y + y }, [...base.values()]) ?? [0, 0];
    else if (Math.hypot(...next) < 16) delete pins[id];
    else pins[id] = next.map(Math.round);
    keep('pins', s.pins);
    s.drag = null;
    s.fresh = true;
    s.dropped = true;
    again((n) => n + 1);
  };
  const press = (event) => {
    const h = hand.current;
    h.moved = false;
    h.corner = false;
    if (event.button || event.target.closest('.tools-of, .acts-on, .shelf, textarea, .does')) return;
    h.at.set(event.pointerId, [event.clientX, event.clientY]);
    clearTimeout(h.timer);
    if (h.at.size === 2) {
      const [a, b] = [...h.at.values()];
      h.g = { mode: 'pinch', far: Math.hypot(a[0] - b[0], a[1] - b[1]), k: m.current.cam.tk };
      return;
    }
    // While something is blown up, the others only make room. You can still move the map.
    const id = open ? null : event.target.closest('[data-bubble]')?.dataset.bubble ?? null;
    const { cam } = m.current;
    const at = id && edge(event, id);
    h.corner = Boolean(at?.[0] && at[1]);
    h.g = { id, edge: at, mode: null, x: event.clientX, y: event.clientY, cam: [cam.tx, cam.ty], pointer: event.pointerId, touch: event.pointerType === 'touch', trail: [] };
    // With a finger you hold a bubble for a moment to pick it up. Without that you move the map.
    if (h.g.touch && id && !has.get(id)?.lead) h.timer = setTimeout(() => { if (h.g?.id === id && !h.g.mode) { h.g.mode = 'carry'; h.moved = true; navigator.vibrate?.(8); pickUp(id); sea.current.setPointerCapture(event.pointerId); } }, 320);
  };
  const drag = (event) => {
    const h = hand.current;
    // The conductor sees where the mouse is, and that you are there.
    const hub = m.current.things.get(s.boss);
    const p = hub && event.pointerType === 'mouse' ? world_(event) : null;
    m.current.stage.point(p && [p.x - hub.x, p.y - hub.y]);
    if (!h.at.has(event.pointerId) || !h.g) return hover(event);
    h.at.set(event.pointerId, [event.clientX, event.clientY]);
    const g = h.g;
    if (g.mode === 'pinch') {
      const [a, b] = [...h.at.values()];
      if (!b) return;
      h.moved = true;
      const zero = sea.current.getBoundingClientRect();
      return zoomTo((g.k * Math.hypot(a[0] - b[0], a[1] - b[1])) / g.far, (a[0] + b[0]) / 2 - zero.left, (a[1] + b[1]) / 2 - zero.top, 900);
    }
    const [dx, dy] = [event.clientX - g.x, event.clientY - g.y];
    if (!g.mode) {
      if (Math.hypot(dx, dy) < (g.touch ? 9 : 5)) return;
      clearTimeout(h.timer);
      h.moved = true;
      // Whoever conducts stays in the middle: pulling there moves the whole map.
      g.mode = g.edge ? 'size' : g.id && !g.touch && !has.get(g.id)?.lead ? 'carry' : 'pan';
      sea.current.setPointerCapture(event.pointerId);
      if (g.edge) grab(g.id, g.edge);
      else if (g.mode === 'carry') pickUp(g.id);
      else sea.current.classList.add('holding');
    }
    g.trail = [...g.trail.filter((p) => event.timeStamp - p[2] < 90), [event.clientX, event.clientY, event.timeStamp]];
    const { cam } = m.current;
    if (g.mode === 'carry') return carry(dx / cam.k, dy / cam.k);
    if (g.mode === 'size') return stretch(dx / cam.k, dy / cam.k);
    freed();
    Object.assign(cam, { tx: g.cam[0] + dx, ty: g.cam[1] + dy, stiff: 1500 });
    hold();
    m.current.wake();
  };
  const lift = (event) => {
    const h = hand.current;
    h.at.delete(event.pointerId);
    clearTimeout(h.timer);
    const g = h.g;
    h.g = null;
    if (!g?.mode) return;
    sea.current.classList.remove('holding');
    const [a, b] = [g.trail?.[0], g.trail?.at(-1)];
    const long = a && b ? Math.max(16, event.timeStamp - a[2]) / 1000 : 1;
    const speed = a && b && event.timeStamp - b[2] < 60 ? [(b[0] - a[0]) / long, (b[1] - a[1]) / long] : [0, 0];
    const { cam } = m.current;
    if (g.mode === 'size') return settled();
    if (g.mode === 'carry') return letGo(speed.map((v) => v / cam.k));
    if (g.mode === 'pan') {
      Object.assign(cam, { tx: cam.tx + speed[0] * 0.24, ty: cam.ty + speed[1] * 0.24, stiff: 42 });
      hold();
      m.current.wake();
    }
  };

  // Resting on a chat for a moment shows who it works with. When the pointer stands still, it shows what you can do.
  const rest = useRef({ id: null, timer: 0, still: 0, at: [0, 0] });
  const resting = (id) => {
    const r = rest.current;
    clearTimeout(r.timer);
    clearTimeout(r.still);
    r.id = id;
    setNear(null);
    setActs(null);
  };
  const hover = (event) => {
    if (event.pointerType !== 'mouse' || event.buttons) return;
    const id = event.target.closest?.('[data-bubble]')?.dataset.bubble ?? null;
    const r = rest.current;
    const at = id && edge(event, id);
    if (at) sea.current.dataset.edge = cursorOf(at);
    else delete sea.current.dataset.edge;
    if (r.id !== id || Math.hypot(event.clientX - r.at[0], event.clientY - r.at[1]) > 4) {
      r.at = [event.clientX, event.clientY];
      clearTimeout(r.still);
      const show = id && !ui.idea && !open && has.get(id)?.kind === 'chat' && (() => setActs(id));
      // From the chat to its buttons and back there is a little time.
      if (acts && acts !== id) r.still = setTimeout(() => { setActs(null); if (show) r.still = setTimeout(show, 500); }, 240);
      else if (show && !acts) r.still = setTimeout(show, 800);
    }
    if (r.id === id) return;
    clearTimeout(r.timer);
    r.id = id;
    if (near && near !== id) r.timer = setTimeout(() => setNear(null), 120);
    if (id && !ui.idea && !open) r.timer = setTimeout(() => setNear(id), near ? 120 : 420);
  };
  const leave = () => {
    m.current.stage.point(null);
    if (ui.menu) return; // it belongs to what you rest on
    resting(null);
  };

  const startIdea = (at) => {
    putAway();
    resting(null);
    const { cam } = m.current;
    const id = newIdea('');
    // In the middle of the window, next to whoever is there.
    s.wish.set(`idea:${id}`, at ? { ...at, stay: true } : { x: (view.w / 2 - cam.x) / cam.k, y: (view.h / 2 - cam.y) / cam.k, near: !phone });
    set({ idea: id, focusIdea: id });
  };
  const shut = () => {
    if (ui.panel) closePanel();
    else if (ui.big) closeResult();
    else if (ui.sheet) set({ sheet: null });
  };
  // A click after moving something is not a click. One on the empty map closes what is open. While you work on an idea, a click ties.
  const click = (event) => {
    // A corner is only for pulling, and twice on it brings the normal size back.
    if (hand.current.moved || (hand.current.corner && event.detail)) {
      hand.current.moved = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.target.closest('.tools-of, .acts-on, .shelf')) return;
    const id = event.target.closest('[data-bubble]')?.dataset.bubble;
    if (!ui.idea) return id ? undefined : shut();
    if (id === `idea:${ui.idea}`) return;
    event.preventDefault();
    event.stopPropagation();
    if (!id || id.startsWith('seat:')) return putAway();
    if (id.startsWith('idea:')) { putAway(); return set({ idea: id.slice(5) }); }
    tie(ui.idea, [id.includes(':') ? id : `chat:${id}`]);
  };

  useEffect(() => {
    const key = (event) => {
      if (ui.layer || ui.menu || event.defaultPrevented) return;
      const inText = event.target.closest?.('input, textarea');
      if (event.key === 'Escape') {
        if (ui.placing) return set({ placing: null });
        if (ui.big) return closeResult();
        if (ui.panel) return closePanel();
        if (ui.sheet) return set({ sheet: null });
        if (ui.idea) return putAway();
        return ui.filter !== 'all' ? set({ filter: 'all' }) : ui.device ? set({ device: null }) : undefined;
      }
      if (inText || event.metaKey || event.ctrlKey || event.altKey) return;
      if (ui.big) return;
      if (ui.panel) {
        if (event.key === 'j' || event.key === 'k') move(event.key === 'j' ? 1 : -1);
        else if (event.key === 'r') set({ focusReply: ui.chat });
        else return;
        return event.preventDefault();
      }
      const does = { '+': () => zoom(1.2), '=': () => zoom(1.2), '-': () => zoom(1 / 1.2), 0: () => zoom(0), a: answerAll, n: () => startIdea() }[event.key];
      if (!does) return;
      event.preventDefault();
      does();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const reached = idea ? reach(idea) : null;
  const pale = (n) => (bright && !bright.has(n.id) && n.kind !== 'bare') || (n.kind === 'chat' && !inFilter(n.chat));
  const read_ = nodes.some((n) => n.kind === 'chat' && !isActive(n.chat) && n.chat.star === null);
  const tidy = Object.keys(pins).length || read_ ? () => { s.stay.clear(); for (const id of Object.keys(pins)) delete pins[id]; keep('pins', s.pins); s.fresh = true; s.free = false; again((n) => n + 1); } : null;
  const seen = (id) => {
    const el = document.activeElement;
    if (!el?.matches('.sea .tap:focus-visible') || !m.current) return;
    const t = m.current.things.get(id);
    const { cam } = m.current;
    const [x, y] = [t.tx * cam.tk + cam.tx, t.ty * cam.tk + cam.ty];
    if (x > 80 && x < view.w - 80 && y > 40 && y < view.h - 110) return;
    Object.assign(cam, { tx: cam.tx + view.w / 2 - x, ty: cam.ty + view.h / 2 - y, stiff: 130 });
    s.free = true;
    m.current.wake();
  };
  // ---- work that goes from one chat to another ----
  // The strings from one chat up to where both hang together, and down again to the other.
  const wayFrom = (from, to) => {
    const chain = (id) => {
      const out = [];
      for (let n = has.get(id); n; ) {
        if (n === boss) break;
        const up = n.up ? (has.get(n.up).kind === 'bare' ? n.block.id : n.up) : boss.id;
        if (!up || (!n.up && n.kind !== 'root' && !n.seat)) break;
        out.push({ key: up === boss.id ? `lead>${n.id}` : `${up}>${n.id}`, up });
        n = has.get(up);
      }
      return out;
    };
    const [a, b] = [chain(from), chain(to)];
    while (a.length && b.length && a.at(-1).key === b.at(-1).key) { a.pop(); b.pop(); }
    return [...a.map((x) => ({ key: x.key, back: true })), ...b.reverse()];
  };
  const arrive = (id) => {
    if (!has.has(id)) return;
    s.rings.set(id, (s.rings.get(id) ?? 0) + 1);
    again((n) => n + 1);
    setTimeout(() => { s.rings.delete(id); again((n) => n + 1); }, 1500);
  };
  // The same way as lines of points, seen from the conductor. On a phone nothing hangs on it, so the first piece is made up.
  const pointsTo = (id) => {
    const { things } = m.current;
    const at = (x) => { const t = things.get(x); return t && { x: t.x, y: t.y, w: t.cw, h: t.ch }; };
    const hub = at(boss.id);
    const keys = has.has(id) && hub ? wayFrom(boss.id, id).map((x) => x.key) : [];
    const list = keys.map((key) => strings.find((l) => l.key === key) ?? { key, a: boss.id, b: key.slice(5) }).map((l) => [l, at(l.a), at(l.b)]);
    if (!list.length || list.some(([, a, b]) => !a || !b)) return null;
    return { lines: list.map(([l, a, b]) => along(stringOf(l, a, b), 20).map(([x, y]) => [x - hub.x, y - hub.y])), color: has.get(id).block.color, root: has.get(id).block.id };
  };
  // Work that leaves the conductor or comes back to it belongs to the figure in the middle. Between all others one light runs.
  const show = (list) => {
    const goals = list.filter((x) => has.has(x.to));
    if (!goals.length) return;
    const [out, home] = [goals.filter((x) => x.from === boss.id), goals.filter((x) => x.to === boss.id)];
    if (out.length) m.current.stage.send([...new Set(out.map((x) => x.to))]);
    home.forEach((x, i) => setTimeout(() => m.current?.stage.back(x.from), (out.length ? 3200 : 0) + i * 900));
    goals.filter((x) => !out.includes(x) && !home.includes(x)).forEach((x, i) => m.current.tubes.send(wayFrom(x.from, x.to), { color: has.get(x.to).block.color, wait: i * 110, then: () => link.current.arrive(x.to) }));
  };
  Object.assign(link.current, { arrive, show, lines: pointsTo });
  useEffect(() => {
    if (!ui.handed.length || !m.current) return;
    // The new chat takes its place first. In a window you do not look at, it waits for you.
    clearTimeout(s.soon);
    const go = () => {
      if (document.hidden) return document.addEventListener('visibilitychange', () => setTimeout(go, 500), { once: true });
      // While you read a chat it would run behind it. It comes when that is closed.
      if (s.open) return;
      // What is older than that you no longer wonder about.
      const list = ui.handed.splice(0).filter((x) => Date.now() - Date.parse(x.at) < 10 * 60e3).slice(-12);
      if (list.length) link.current.show(list);
    };
    s.soon = setTimeout(go, 750);
  });
  const pops = size ? [...s.pops.values()] : [];
  const titleOf = (chat) => { const start = /^[a-z0-9]+_/i.exec(chat.title)?.[0]; return starts.has(start) ? chat.title.slice(start.length) : chat.title; };
  // Above the chat, or below it where the window ends. Always as large as everything else in the window.
  const actions = (n) => {
    const t = m.current?.things.get(n.id);
    if (!t || acts !== n.id || open || ui.idea || s.drag) return null;
    const { cam } = m.current;
    const x = t.tx * cam.tk + cam.tx;
    const reach_ = Math.min(view.w / 2, 245); // half of how wide they get
    return html`<${Actions} chat=${n.chat} k=${cam.tk} below=${(t.ty - t.h / 2) * cam.tk + cam.ty < (shelf ? 92 : 50)} off=${Math.min(view.w - reach_, Math.max(reach_, x)) - x} />`;
  };
  // With the keyboard they are there at once.
  const enter = (n) => {
    seen(n.id);
    if (n.kind === 'chat' && document.activeElement?.matches('.sea .tap:focus-visible')) setActs(n.id);
  };
  const exit = (event) => {
    if (acts && !ui.menu && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setActs(null);
  };
  const natural = (event) => {
    const id = event.target.closest('[data-bubble]')?.dataset.bubble;
    if (id && hand.current.corner) { if (sizes()[id]) normal(id); }
    else if (!open && !event.target.closest('[data-bubble], .tools-of, .shelf')) startIdea(world_(event));
  };
  return html`<main class="studio ${phone ? 'phone' : ''} ${idea ? 'tying' : ''} ${bright ? 'lit' : ''} ${open ? 'opened' : ''}">
    <div class="sea" ref=${sea} inert=${Boolean(open && phone)} onPointerDown=${press} onPointerMove=${drag} onPointerUp=${lift} onPointerCancel=${lift} onPointerLeave=${leave} onClickCapture=${click} onDblClick=${natural}>
      <canvas class="tubes" ref=${glass}></canvas><canvas class="tubes" ref=${liquid}></canvas><canvas class="tubes air" ref=${air}></canvas>
      <div class="world-of" ref=${world}>
        <svg class="threads" width="1" height="1" aria-hidden="true" ref=${lines}>${threads.map((l) => html`<path key=${l.key} data-s=${l.key} />`)}</svg>
        ${all.map((n) => {
          if (n.kind === 'bare') return null;
          const own = sizeOf(n);
          const form = own && formOf(own, picturesOf(n.chat).map(ratioOf));
          const pinned = n.kind === 'chat' && n.chat.star !== null && !n.lead;
          // Who is only ready does not need much room here: there is nothing to decide. A topic only needs it to ask.
          const small = !form && !n.lead && n.kind !== 'foryou' && (n.seat ? n.chat?.state !== 'needs' : n.chat?.state === 'ready');
          const ring = s.rings.get(n.id) && m.current?.things.get(n.id);
          const cls = `bub ${n.kind} ${n.lead ? `lead ${ui.naughty && ui.music ? 'dancing' : ''}` : ''} ${n.seat && n.kind !== 'foryou' ? 'seated' : ''} ${small ? 'small' : ''} ${pinned ? 'pinned' : ''} ${form ? `sized ${form.tall ? 'tall' : ''}` : ''} ${s.drag?.side && s.drag.id === n.id ? 'sizing' : ''} ${n.block?.skin ?? ''} ${n.kind === 'chat' ? `${n.chat.state} ${n.chat.machine ? 'far' : ''} ${n.chat.away ? 'away' : ''}` : ''} ${n.kind === 'root' && !n.block.live ? 'still' : ''} ${pale(n) ? 'pale' : ''} ${n.kind === 'mine' && ui.idea === n.idea.id ? 'on' : ''} ${ui.risen.has(n.id) && n.chat?.state !== 'running' ? 'new' : ''} ${idea && partners.includes(n.id) ? 'tied' : ''} ${n.kind === 'chat' && reached?.(n.chat) ? 'tied' : ''}`;
          const menu = n.kind === 'chat' ? (e) => openMenu(e, 'chat', n.id) : n.kind === 'root' ? (e) => openMenu(e, 'mat', n.block.project.id) : n.kind === 'hub' ? (e) => openMenu(e, 'folder', n.group.folder.id) : null;
          return html`<div key=${n.id} class=${cls} data-bubble=${n.id} style=${{ '--c': n.block?.color ?? '' }} onContextMenu=${menu} onfocusin=${() => enter(n)} onfocusout=${exit}><div class="skin" style=${own ? { width: `${own[0]}px`, height: `${own[1]}px` } : { width: '', height: '' }}>${n.kind === 'root' ? html`<${Root} block=${n.block} />` : n.kind === 'hub' ? html`<button type="button" class="tap" aria-label=${`Folder ${n.group.folder.name}`} onClick=${() => set({ sheet: { project: n.block.project.id, folder: n.group.folder.id } })}></button><span>${n.group.folder.name}</span>` : n.kind === 'mine' ? html`<${Idea} idea=${n.idea} />` : n.lead ? html`<${Lead} chat=${n.chat} scene=${s.scene} />` : n.kind === 'seat' ? html`<${EmptySeat} seat=${n.seat} />` : n.kind === 'foryou' ? html`<${ForYou} />` : html`<${Chat} chat=${n.chat} starts=${starts} form=${form} seat=${n.seat} small=${small} brief=${!form} />`}</div>${ring ? html`<${Arrived} key=${`ring${s.rings.get(n.id)}`} w=${ring.w} h=${ring.h} color=${n.block.color} side=${outer(n)} />` : null}${n.kind === 'chat' ? html`${phone || n.lead ? null : html`<svg class="corner ${outer(n) < 0 ? 'left' : ''}" viewBox="0 0 26 26" aria-hidden="true"><path d="M24 5A19 19 0 0 1 5 24" /></svg>`}${actions(n)}` : null}</div>`;
        })}
        <div class="fading" ref=${gone}></div>
      </div>
      ${shelf ? html`<${Shelf} list=${kept} title=${titleOf} />` : null}
      <${Tools} zoom=${zoom} at=${m.current?.cam.tk ?? 1} tidy=${tidy} idea=${startIdea} />
    </div>
    ${size ? html`<${Naughty} />` : null}
    <${Devices} />
    <div class="pops">${pops.map((pop) => html`<${Pop} key=${pop.id} pop=${pop} W=${size[0]} H=${size[1]} link=${link.current} />`)}</div>
  </main>`;
}
