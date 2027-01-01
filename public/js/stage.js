// The stage the conductor stands on, in the middle of the studio. It tells the sand (sand.js) what happens, gives it the way
// to every chat, and runs its time. The sand draws around 0, 0. One point is one point of the map, whatever the zoom is, and
// it never uses timers of its own.
import { pulse } from './music.js';
import { sand } from './sand.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const R = 86; // the plain disc
const FAR = 1400; // a longer way than this is run faster, so that nobody waits
const NEAR = 300; // but not at its beginning, where you look
const SLEEP = 60e3; // so long after the last thing that happened it stands still

const LOOK = {
  dark: { SEA: '#08080a', INK: '#f5f5f5', ASK: '#ff9f33', DISC: '#1b1b1d', LINE: '#8d8d92', PAPER: '#f1f0ec', ON: '#131315', SOFT: '#5a5a5f' },
  light: { SEA: '#f7f7f8', INK: '#18181b', ASK: '#e07a12', DISC: '#ffffff', LINE: '#9a9aa2', PAPER: '#1d1d21', ON: '#f7f7f8', SOFT: '#b4b4bc' },
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = {
  line: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  both: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  soft: (t) => t * t * (3 - 2 * t),
  back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
};
const rgb = (c) => (Array.isArray(c) ? c : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
/** Between two colours, as text for a canvas. */
const mix = (a, b, t, alpha = 1) => { const [x, y] = [rgb(a), rgb(b)]; return `rgba(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join()},${alpha})`; };
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs ?? {})) e.setAttribute(k, v); parent?.append(e); return e; };
const KIT = { clamp, lerp, ease, mix, svg };

/**
 * canvas: between the tubes and the bubbles. map: what the stage asks the map for:
 * way(id) -> { lines: [points, ...], color, root }, seen from the conductor, or nothing. arrive(id): work is there.
 * nudge(id, { x, s }): pushes a bubble. says(what): what the conductor does right now, null when it is over.
 */
export function stage(canvas, map) {
  const ctx = canvas.getContext('2d');
  let act = null; // the sand, as long as there is a conductor
  let on = {}; // what it is on: { cast, theme }
  let state = 'rest'; // what the chat does: rest, think, ask
  let turn = 0; // only the newest scene goes on
  let playing = false;
  let naughty = false; // it turns into P. Diddy
  let fresh = true; // the first look at the page is no show
  let jobs = [];
  let ways = new Map();
  let edition = 0; // goes up when a bubble moves
  let place = { x: 0, y: 0, k: 1, o: 1, away: false };
  let [W, H, dpr] = [0, 0, 1];
  let [frame, last, painted, awake, quick, speed, moving] = [0, 0, 0, 0, 0, 1, false];

  // What the sand may use.
  const me = {
    ctx,

    R,
    r: R,
    t: 0,
    inner: R, // where the tubes begin
    pointer: null,
    crew: new Map(), // the chats that are on work it gave out: id -> { id, color }
    palette: [], // the colours of the projects
    music: pulse(), // what plays: { on, beat, hit }
    /** Runs on(u) with u from 0 to 1 for `long` seconds, after `wait` seconds. Returns a function that stops it. */
    tween({ long = 0.4, wait = 0, ease: by = 'soft', on: run, done }) {
      const job = { from: me.t + wait, long, by: typeof by === 'function' ? by : ease[by], run, done };
      jobs.push(job);
      return () => (job.over = true);
    },
    /** Does something once after s seconds. */
    after: (s, fn) => me.tween({ long: 0, wait: s, done: fn }),
    /** A number that follows `.to` like a spring. k: how strong, c: how damped. */
    spring: (x = 0, k = 120, c = 14) => ({ x, v: 0, to: x, k, c, step(dt) { const n = Math.max(1, Math.ceil(dt / 0.008)); for (let i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * (dt / n); this.x += this.v * (dt / n); } return this.x; } }),
    /** The way from the conductor to a chat: L (its length), color, at(d) -> [x, y, angle], gate and exit: the bubble of the project is between them. */
    way(id) {
      if (!ways.has(id)) ways.set(id, wayTo(id));
      return ways.get(id);
    },
    colorOf: (id) => me.crew.get(id)?.color ?? me.way(id)?.color,
    arrive: (id) => map.arrive(id),
    nudge: (id, by) => map.nudge(id, by),
    /** Where the tubes begin, seen from the middle. */
    tubesFrom(r) { me.inner = r; },
    /** How large the plain disc is. It eases there. */
    grow(r, long = 0.5) {
      const from = me.r;
      me.stopGrow?.();
      me.stopGrow = me.tween({ long, ease: 'both', on: (u) => { me.r = lerp(from, r, u); disc(); } });
    },
  };
  const disc = () => Object.assign(me.disc.style, { width: `${me.r * 2}px`, height: `${me.r * 2}px`, left: `${-me.r}px`, top: `${-me.r}px` });

  // A way keeps its length for as long as something runs along it, also when the bubbles move meanwhile.
  function wayTo(id) {
    let [seen, points, at, long, first, second] = [-1, [], [], 0, 0, 0];
    const refresh = () => {
      if (seen === edition) return;
      seen = edition;
      const got = map.way(id);
      if (!got) return; // the chat is gone, the way stays where it was
      points = got.lines.flat();
      at = [0];
      for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
      long = at.at(-1);
      first = at[got.lines[0].length - 1];
      second = at[got.lines[0].length] ?? long;
      return got;
    };
    const got = refresh();
    if (!got || !long) return null;
    const L = Math.min(long, FAR);
    const plain = () => L <= 2 * NEAR || long <= 2 * NEAR;
    const real = (d) => (plain() ? (d * long) / L : d < NEAR ? d : NEAR + ((d - NEAR) * (long - NEAR)) / (L - NEAR));
    const back = (d) => (plain() ? (d * L) / long : d < NEAR ? d : NEAR + ((d - NEAR) * (L - NEAR)) / (long - NEAR));
    return {
      L,
      root: got.root,
      gate: back(first),
      exit: back(second),
      // Pale colours need a darker shade on a light sea.
      color: on.theme === 'light' ? rgb(got.color).map((v, i) => lerp(v, rgb(LOOK.light.INK)[i], 0.2)) : rgb(got.color),
      at(d) {
        refresh();
        const x = clamp(real(clamp(d, 0, L)), 0, long);
        let [a, b] = [0, at.length - 1];
        while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= x) a = m; else b = m; }
        const f = (x - at[a]) / (at[b] - at[a] || 1);
        return [lerp(points[a][0], points[b][0], f), lerp(points[a][1], points[b][1], f), Math.atan2(points[b][1] - points[a][1], points[b][0] - points[a][0])];
      },
    };
  }

  // ---- time ----
  function step(dt) {
    me.t += dt;
    for (const j of [...jobs]) {
      if (j.over || me.t < j.from) continue;
      const u = j.long ? clamp((me.t - j.from) / j.long) : 1;
      j.run?.(j.by(u), u);
      if (u >= 1 && !j.over) { j.over = true; j.done?.(); }
    }
    jobs = jobs.filter((j) => !j.over);
  }
  function paint(dt) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!act) return;
    const k = place.k * dpr;
    ctx.setTransform(k, 0, 0, k, place.x * dpr, place.y * dpr);
    Object.assign(ctx, { globalAlpha: 1, lineCap: 'round', lineJoin: 'round' });
    act.frame(me.t, dt);
  }
  function advance(now) {
    me.music = calm.matches ? { ...pulse(), on: false } : pulse();
    const sounds = naughty && (me.music.on || me.music.wait);
    const flows = act.streams && me.crew.size > 0;
    const sleepy = state !== 'think' && !playing && !sounds && !flows && !jobs.length && now > awake;
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = painted = now;
    speed += ((sleepy ? 0 : 1) - speed) * (1 - Math.exp(-dt * 4));
    if (sleepy && speed < 0.02) {
      cancelAnimationFrame(frame);
      frame = 0;
      return paint(0);
    }
    step(dt * speed);
    paint(dt * speed);
  }
  function tick() {
    frame = requestAnimationFrame(tick);
    const now = performance.now();
    // While bubbles move, the map paints it together with them. When nothing special happens, half of the frames are enough.
    if (now - painted < (moving ? 60 : now < quick || jobs.length || (naughty && (me.music.on || me.music.wait)) ? 4 : 28)) return;
    advance(now);
  }
  /** Something happens, or you are there. */
  function rouse(long = 4000) {
    const now = performance.now();
    awake = now + SLEEP;
    quick = Math.max(quick, now + long);
    if (!act || calm.matches || frame) return;
    last = now;
    frame = requestAnimationFrame(tick);
  }
  // Without motion it is simply there, the way it looks when it has come to rest.
  function hurry() {
    for (let i = 0; i < 60; i++) { step(0.05); act.frame(me.t, 0.05); }
    paint(0);
  }

  // ---- what happens ----
  const base = () => {
    if (!act) return;
    act[state]();
    if (calm.matches) hurry();
    rouse();
  };
  /** beats: [[after so many seconds, what, who], ...]. Without a what it is over. */
  function scene(beats) {
    const mine = ++turn;
    playing = true;
    speed = 1;
    for (const [at, what, who] of beats) me.after(at, () => {
      if (mine !== turn) return;
      if (what) {
        ways = new Map();
        map.says({ what, who });
        return void act[what](who);
      }
      playing = false;
      map.says(null);
      base();
    });
    rouse();
  }
  const cut = () => { turn++; if (playing) map.says(null); playing = false; };
  const known = (ids) => ids.filter((id) => me.way(id));
  const outFor = (n) => 2.9 + 0.32 * n;

  function leave() {
    cut();
    act?.leave?.();
    act = null;
    jobs = [];
    cancelAnimationFrame(frame);
    frame = 0;
    if (!on.cast) return;
    me.top.replaceChildren();
    for (const e of [me.disc, me.words, ...me.words.querySelectorAll('*')]) e.style.cssText = '';
  }
  function enter(now) {
    const { cast, theme } = on;
    const look = LOOK[theme];
    ways = new Map();
    Object.assign(me, { t: 0, r: R, pointer: null, stopGrow: null, disc: cast.querySelector('.disc'), top: cast.querySelector('.top'), words: cast.querySelector('.who') });
    Object.assign(me.disc.style, { background: look.DISC, boxShadow: `inset 0 0 0 1.5px ${look.LINE}` });
    disc();
    act = sand(me, { ...KIT, ...look, theme });
    if (naughty) act.naughty(true, now || fresh || calm.matches);
    fresh = false;
    base();
    paint(0);
  }
  const themeNow = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  const themes = new MutationObserver(() => {
    if (!on.cast || on.theme === themeNow()) return;
    leave();
    on.theme = themeNow();
    enter(true);
  });
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    get inner() { return me.inner; },
    size(w, h) {
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (W === w && H === h && dpr === d) return;
      [W, H, dpr] = [w, h, d];
      Object.assign(canvas, { width: Math.round(w * d), height: Math.round(h * d) });
      paint(0);
    },
    /** cast: the element in the middle, or nothing. crew: the chats that are on work it gave out. */
    set({ cast, state: next, crew, pale, colors = [], fun = false }) {
      canvas.classList.toggle('pale', Boolean(pale));
      const more = crew.some((c) => !me.crew.has(c.id));
      me.crew = new Map(crew.map((c) => [c.id, c]));
      const theme = themeNow();
      me.palette = colors.map((c) => (theme === 'light' ? rgb(c).map((v, i) => lerp(v, rgb(LOOK.light.INK)[i], 0.12)) : rgb(c)));
      const other = fun !== naughty;
      naughty = fun;
      const another = cast !== on.cast;
      if (another) {
        leave();
        state = next;
        on = { cast, theme };
        if (cast) enter();
        else paint(0);
      } else if (cast && next !== state) {
        state = next;
        // A question does not wait. Everything else may come after what is going on.
        if (state === 'ask') cut();
        if (!playing) base();
      }
      if (act && other && !another) {
        act.naughty(naughty, calm.matches);
        if (!playing) base();
      }
      if (more || (naughty && (other || pulse().on || pulse().wait))) rouse(0);
    },
    /** Where the conductor is in the window right now. busy: there is another picture coming. */
    draw({ x, y, k, o, away }, busy) {
      edition++;
      moving = busy;
      place = { x, y, k };
      canvas.style.opacity = o >= 0.995 ? '' : Math.max(0, o).toFixed(3);
      canvas.style.visibility = away ? 'hidden' : '';
      if (!act) return;
      if (calm.matches || !frame) return paint(0);
      advance(performance.now());
    },
    /** It hands out work. */
    send(ids) {
      if (!act) return;
      ways = new Map();
      const list = known(ids);
      if (!list.length || calm.matches) return ids.forEach(map.arrive);
      scene([[0, 'send', list], [outFor(list.length)]]);
    },
    /** A result comes back to it. */
    back(id) {
      if (!act || calm.matches) return;
      ways = new Map();
      if (known([id]).length) scene([[0, 'back', id], [3.4]]);
    },
    /** You are there. at: where the mouse is, in points of the map seen from the conductor. */
    point(at) {
      me.pointer = at;
      rouse(at ? 3000 : 0);
    },
    stop() {
      leave();
      on = {};
      themes.disconnect();
    },
  };
}
