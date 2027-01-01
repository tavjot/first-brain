// The strings of the map are slim tubes with a clean edge. While a chat works, the colour of its project runs
// through them, from the name of the project to that chat, and from the conductor when the work came from there.
// A tube where nobody works is empty and still.
// Nothing here glows: the colour itself has to be enough.
// When one chat hands work to another, one fine line of light goes through them, once, from the one to the other.
// Two canvases under the bubbles: `glass` is painted when something moves, `flow` while colour runs.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const SPEED = 88; // how far the colour runs in a second
const WAVE = 130; // from one bright spot to the next
const SHADES = 64;
const REST = 22; // milliseconds between two pictures while only the colour runs

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c) => `rgb(${c.map(Math.round).join()})`;
const ease = (now, to, by) => (Math.abs(to - now) <= by ? to : now + Math.sign(to - now) * by);

// How the glass and the colour look, on a dark sea and on a light one.
function look(hex, sea, dark) {
  const c = rgb(hex);
  // Yellow turns olive when it gets dark. Its shadow is gold.
  const deep = dark && c[0] > 235 && c[1] > 200 && c[2] < 90 ? mix(c, [214, 128, 0], 0.36) : c;
  const low = mix(sea, deep, dark ? 0.3 : 0.28);
  const shades = Array.from({ length: SHADES }, (_, i) => mix(low, c, i / (SHADES - 1)));
  return { wall: mix(sea, deep, dark ? 0.42 : 0.5), lit: mix(sea, deep, dark ? 0.6 : 0.66), empty: mix(sea, deep, 0.06), full: mix(sea, deep, dark ? 0.2 : 0.18), shades };
}

// A string as many short pieces, in points of the window, with how far each point is from its start.
const STEPS = 16;
function pieces(p) {
  const at = [];
  let long = 0;
  for (const [a, b, c, d] of [p.slice(0, 4), p.slice(3)]) for (let i = at.length ? 1 : 0; i <= STEPS; i++) {
    const [t, u] = [i / STEPS, 1 - i / STEPS];
    const [e, f, g, h] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const [x, y] = [e * a[0] + f * b[0] + g * c[0] + h * d[0], e * a[1] + f * b[1] + g * c[1] + h * d[1]];
    if (at.length) long += Math.hypot(x - at.at(-1)[0], y - at.at(-1)[1]);
    at.push([x, y, long]);
  }
  return at;
}

export function tubes(glass, flow) {
  const [under, over] = [glass.getContext('2d'), flow.getContext('2d')];
  const kept = new Map(); // key -> how much of everything a tube has right now
  let list = [];
  let [W, H, dpr] = [0, 0, 1];
  let theme = { key: '' };
  let last = performance.now();
  let frame = 0;
  let wet = null; // the part of `flow` that has something on it
  let sparks = []; // light that is on its way

  const colours = () => {
    const key = document.documentElement.dataset.theme;
    if (theme.key !== key) theme = { key, dark: key !== 'light', sea: rgb(getComputedStyle(glass).getPropertyValue('--sea').trim()), looks: new Map() };
    return theme;
  };
  const lookOf = (color) => {
    const t = colours();
    if (!t.looks.has(color)) t.looks.set(color, look(color, t.sea, t.dark));
    return t.looks.get(color);
  };
  const line = (ctx, p) => {
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    ctx.bezierCurveTo(...p[1], ...p[2], ...p[3]);
    ctx.bezierCurveTo(...p[4], ...p[5], ...p[6]);
    ctx.stroke();
  };

  /** Everything a tube has eases to what it should have. Returns whether something still changes. */
  function settle(dt) {
    let busy = false;
    for (const l of list) {
      const t = l.t;
      const to = { run: l.run ? 1 : 0, full: l.full ? 1 : 0, dim: l.pale ? 0.32 : 1 };
      for (const [k, by] of [['run', 1.6], ['full', 1.6], ['dim', 4]]) {
        if (t[k] === to[k]) continue;
        t[k] = calm.matches ? to[k] : ease(t[k], to[k], dt * by);
        busy = true;
      }
      // When somebody starts to work, the colour has to come all the way from the name of the project.
      if (!l.run) t.front = 0;
      else if (t.front < 1e5) t.front = t.first || calm.matches ? 1e5 : t.front + dt * 620;
      t.first = false;
    }
    return busy;
  }

  function paintGlass() {
    const { sea } = colours();
    under.setTransform(dpr, 0, 0, dpr, 0, 0);
    under.clearRect(0, 0, W, H);
    under.lineCap = 'round';
    const seen = list.filter((l) => l.p && l.o > 0.01);
    const v = (l, colour) => css(mix(sea, colour, l.o * l.t.dim));
    for (const l of seen) {
      under.lineWidth = l.wide;
      under.strokeStyle = v(l, mix(l.look.wall, l.look.lit, l.t.run));
      line(under, l.p);
    }
    for (const l of seen) {
      under.lineWidth = Math.max(1, l.wide - 2 * l.rim);
      under.strokeStyle = v(l, mix(l.look.empty, l.look.full, l.t.full));
      line(under, l.p);
    }
  }
  function paintFlow(now) {
    over.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (wet) over.clearRect(...wet);
    wet = null;
    const runs = list.filter((l) => l.p && l.t.run > 0 && l.o > 0.01 && l.box[2] > 0 && l.box[0] < W && l.box[3] > 0 && l.box[1] < H);
    const boxes = runs.map((l) => l.box);
    const { sea, dark } = colours();
    const time = calm.matches ? 0.35 * WAVE : (now / 1000) * SPEED;
    over.lineCap = 'butt';
    over.lineJoin = 'round';
    for (const l of runs) {
      const at = pieces(l.p);
      const long = at.at(-1)[2];
      const step = Math.max(2, 2.5 * l.k);
      over.lineWidth = Math.max(1, l.wide - 2 * l.rim);
      const strength = l.t.run * l.o * l.t.dim;
      const rest = mix(l.look.empty, l.look.full, l.t.full);
      let [i, x, y, drawn] = [1, at[0][0], at[0][1], -1];
      over.beginPath();
      over.moveTo(x, y);
      for (let s = 0; s < long; s += step) {
        const to = Math.min(long, s + step);
        while (i < at.length - 1 && at[i][2] < to) i++;
        const [a, b] = [at[i - 1], at[i]];
        const part = (to - a[2]) / (b[2] - a[2] || 1);
        const [nx, ny] = [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
        // A clear head in front, a long tail behind.
        const far = l.from + (s + step / 2) / l.k;
        const u = (((time - far) / WAVE) % 1 + 1) % 1;
        const wave = u < 0.06 ? u / 0.06 : u < 0.34 ? 1 : (1 - (u - 0.34) / 0.66) ** 1.4;
        const come = Math.min(1, Math.max(0, (l.t.front - far) / 60));
        const shade = Math.round(wave * (SHADES - 1)) + (come < 1 ? Math.round(come * 8) * 100 + 1000 : 0);
        if (shade !== drawn) {
          if (drawn >= 0) over.stroke();
          drawn = shade;
          over.strokeStyle = css(mix(sea, mix(rest, l.look.shades[Math.round(wave * (SHADES - 1))], strength * come), l.o * l.t.dim));
          over.beginPath();
          // Every piece starts a little early, so that no seam shows.
          over.moveTo(x - (nx - x) * 0.25, y - (ny - y) * 0.25);
        }
        over.lineTo(nx, ny);
        [x, y] = [nx, ny];
      }
      over.stroke();
    }
    for (const s of sparks) boxes.push(...paintSpark(s, now, dark));
    sparks = sparks.filter((s) => !s.over);
    if (!boxes.length) return;
    const box = [0, 1].map((n) => Math.floor(Math.min(...boxes.map((b) => b[n])))).concat([2, 3].map((n) => Math.ceil(Math.max(...boxes.map((b) => b[n])))));
    wet = [box[0], box[1], box[2] - box[0], box[3] - box[1]];
  }

  // One line of light: a bright point, and a tail in the colour of the project that gets thinner behind it.
  // It follows the tubes wherever they are right now. Behind a bubble it goes on unseen.
  function paintSpark(s, now, dark) {
    if (now < s.start) return [];
    const way = [];
    let long = 0;
    let k = 1;
    const boxes = [];
    for (const { key, back } of s.way) {
      const l = list.find((x) => x.key === key);
      if (!l?.p) continue;
      const at = pieces(l.p).map(([x, y]) => [x, y]);
      if (back) at.reverse();
      at.forEach(([x, y], i) => {
        const before = way.at(-1);
        if (before) long += Math.hypot(x - before[0], y - before[1]);
        way.push([x, y, long, i > 0]);
      });
      k = l.k;
      boxes.push(l.box);
    }
    if (way.length < 2) {
      s.over = true;
      s.then?.();
      return [];
    }
    const tail = Math.min(230 * k, long * 0.6);
    const t = Math.min(1, (now - s.start) / 1000 / (0.42 + Math.min(1.1, long / 1150)));
    // It leaves softly and arrives softly, but it is quick in between.
    const head = (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2) * (long + tail);
    if (head >= long && !s.there) {
      s.there = true;
      s.then?.();
    }
    if (t >= 1) s.over = true;
    const own = rgb(s.color);
    const bright = dark ? [255, 252, 244] : mix(own, [24, 24, 27], 0.62);
    const base = dark ? own : mix(own, [24, 24, 27], 0.22);
    const step = 3;
    let i = 1;
    const point = (d) => {
      while (i < way.length - 1 && way[i][2] < d) i++;
      const [a, b] = [way[i - 1], way[i]];
      const part = Math.min(1, Math.max(0, (d - a[2]) / (b[2] - a[2] || 1)));
      return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, b[3]];
    };
    over.lineCap = 'butt';
    let last = null;
    for (let d = Math.max(0, head - tail); d <= Math.min(long, head); d += step) {
      const p = point(d);
      if (last && p[2]) {
        const u = 1 - (head - d) / tail; // 0 at the end of the tail, 1 at the head
        over.strokeStyle = `rgba(${mix(base, bright, u ** 2.2).map(Math.round).join()},${(u ** 1.5).toFixed(3)})`;
        over.lineWidth = Math.max(0.8, (0.9 + 1.7 * u) * Math.max(0.8, k));
        over.beginPath();
        over.moveTo(last[0] - (p[0] - last[0]) * 0.12, last[1] - (p[1] - last[1]) * 0.12);
        over.lineTo(p[0], p[1]);
        over.stroke();
      }
      last = p;
    }
    if (last?.[2] && head < long) {
      over.fillStyle = css(bright);
      over.beginPath();
      over.arc(last[0], last[1], 1.45 * Math.max(0.8, k), 0, 7);
      over.fill();
    }
    return boxes;
  }

  let painted = 0;
  let began = false;
  function paint(moved) {
    const now = performance.now();
    began = true;
    for (const l of list) l.look = lookOf(l.color);
    const busy = settle(Math.min(0.05, (now - last) / 1000));
    last = now;
    if (moved || busy) paintGlass();
    paintFlow(now);
    painted = now;
    if ((busy || sparks.length || (!calm.matches && list.some((l) => l.t.run > 0))) && !frame) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    // While bubbles move they paint the tubes themselves, in the same frame. When only the colour runs, half of
    // the frames are enough: nobody sees the difference, and the board can stay open all day.
    if (now - painted < REST && !sparks.length) frame = requestAnimationFrame(tick);
    else paint(false);
  }
  const themes = new MutationObserver(() => paint(true));
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    size(w, h) {
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (W === w && H === h && dpr === d) return;
      [W, H, dpr] = [w, h, d];
      for (const el of [glass, flow]) Object.assign(el, { width: Math.round(w * d), height: Math.round(h * d) });
      wet = null;
    },
    /** strings: [{ key, a, b, color, thick, run, full, pale }], the ones from a project's name first. */
    set(strings) {
      for (const key of kept.keys()) if (!strings.some((l) => l.key === key)) kept.delete(key);
      list = strings.map((l) => {
        if (!kept.has(l.key)) kept.set(l.key, { run: 0, full: 0, dim: l.pale ? 0.32 : 1, front: 0, first: !began });
        return { ...l, t: kept.get(l.key) };
      });
      flow.dataset.running = list.filter((l) => l.run).length;
    },
    /** curve: gives the seven points of a string, or nothing. o: how much of it is there, from 0 to 1. */
    draw(cam, curve) {
      const ends = new Map(); // where the colour of a folder's tube goes on
      for (const l of list) {
        const got = curve(l);
        l.p = null;
        if (!got) continue;
        l.k = cam.k;
        l.o = got.o;
        l.wide = Math.max(2.5, l.thick * cam.k);
        l.rim = Math.max(0.75, 1.1 * cam.k);
        l.p = got.p.map(([x, y]) => [x * cam.k + cam.x, y * cam.k + cam.y]);
        const [xs, ys] = [0, 1].map((n) => l.p.map((q) => q[n]));
        const more = l.wide / 2 + 4;
        l.box = [Math.min(...xs) - more, Math.min(...ys) - more, Math.max(...xs) + more, Math.max(...ys) + more];
        const [first, end] = [got.p[0], got.p[6]];
        const before = ends.get(l.a)?.run ? ends.get(l.a) : null;
        l.from = before ? before.far + Math.hypot(first[0] - before.x, first[1] - before.y) : 0;
        let long = 0;
        for (let i = 1; i < 7; i++) long += Math.hypot(got.p[i][0] - got.p[i - 1][0], got.p[i][1] - got.p[i - 1][1]);
        ends.set(l.b, { run: l.run, far: l.from + long * 0.97, x: end[0], y: end[1] });
      }
      paint(true);
    },
    /** way: the keys of the strings from one chat to the other, back where it runs against the tube. then: when it is there. */
    send(way, { color, wait = 0, then }) {
      if (calm.matches) return void then?.();
      sparks.push({ way, color, then, start: performance.now() + wait });
      if (!frame) frame = requestAnimationFrame(tick);
    },
    stop() {
      sparks = [];
      cancelAnimationFrame(frame);
      themes.disconnect();
    },
  };
}
