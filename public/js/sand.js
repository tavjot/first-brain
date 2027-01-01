// The conductor is fine sand on a plate that sounds. Every thought is a tone, and every tone draws another figure: a braid
// of m waves, each with n turns around the words. A grain keeps its angle, only its way in and out changes, so the lines stay
// even, whatever tone came before. Work leaves as a stream of grains, results come back as coloured ones, and when it needs
// you all of them lie in one orange circle.
// In the naughty mode the grains fly together to a suit with somebody in it, and what is left of them lies at his feet.
import { diddy, LARGE, lights, SMALL } from './diddy.js';

const [COUNT, REST, HOLE] = [1800, 97, 57]; // how many grains, how far they reach, and the room for the words
const FIGURES = [[7, 2], [5, 3], [11, 2], [4, 3], [9, 2], [7, 3], [6, 2], [8, 3]];
/** From one angle to another, the short way. */
const near = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** What the stage asks for: see stage.js. */
export function sand(stage, kit) {
  const { mix, clamp, lerp, ease, INK, ASK, SEA } = kit;
  const [PACE, EACH] = [150, 20]; // the line of sand: how far it runs in a second, and how many grains
  stage.disc.style.display = 'none';
  stage.tubesFrom(REST - 6);
  stage.words.querySelector('i').style.display = 'none';
  const words = stage.words.style;
  const place = (w = 104) => Object.assign(words, { top: 0, left: `${-w / 2}px`, width: `${w}px`, transform: 'translateY(-50%)' });
  place();
  let seed = 7;
  const some = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const [H, A, P, E, S, V, C] = Array.from({ length: 7 }, () => new Float32Array(COUNT)); // own angle, angle now, place between hole and edge, own offset, size, speed, colour left
  const tint = new Array(COUNT).fill(INK);
  for (let i = 0; i < COUNT; i++) { H[i] = A[i] = some() * 6.2832; E[i] = (some() + some() + some() - 1.5) * 0.045; S[i] = 0.8 + some() * 0.7; V[i] = 3.2 + some() * 6; }
  let shake = 1.4; // how hard the plate sounds
  let turn = 0;
  let goal = 0;
  let next = 0;
  let settle = 0;
  let busy = -9;
  const size = stage.spring(REST, 60, 13);
  const ring = stage.spring(0, 55, 14); // 1: all of it lies in one circle and waits
  const grains = []; // what is on its way
  // While somebody is on its work, a thin line of sand keeps running to them.
  const line = []; // { way, d, v, off, s, shade, from }
  const due = new Map(); // id of a chat -> how much of the next grain is there
  const him = diddy(stage, kit);
  const lamps = lights(stage, kit);
  // Every grain is on its plate, on his suit or on the ground, or somewhere between two of them.
  const [G, F, W, U, J] = Array.from({ length: 5 }, () => new Float32Array(COUNT)); // how far to the suit, how far to the ground, when it sets off, where on the ground, how high it jumps
  for (let i = 0; i < COUNT; i++) { W[i] = some(); U[i] = some() * 2 - 1; J[i] = some() ** 2; }
  let spots = [];
  let [since, seen, plain] = [-9, 0, true]; // since when it changes, how much of him is there, all grains are on their plate
  const tone = (hard = 1) => { figure = (figure + 1) % FIGURES.length; shake = Math.max(shake, hard); settle = stage.t; };
  const calm = () => { if (ring.to) tone(1.2); ring.to = 0; size.to = REST; words.opacity = 1; place(); };
  const exit = (way) => { const [x, y] = way.at(6); return Math.atan2(y, x); };
  const spot = (i, R) => { const r = lerp(HOLE * (R / REST), R - 2, P[i]); return [Math.cos(A[i] + turn) * r, Math.sin(A[i] + turn) * r]; };

  let figure = 0;
  const want = (i) => { const [n, m] = FIGURES[figure]; return 0.5 + 0.46 * Math.cos(A[i] * n + ((i % m) * 6.2832) / m) + E[i]; };
  for (let i = 0; i < COUNT; i++) P[i] = want(i);
  shake = 0;
  /** Every grain goes to its line, as fast as the plate shakes it. */
  function move(dt) {
    const h = Math.min(1, shake * 1.8);
    for (let i = 0; i < COUNT; i++) {
      const k = 1 - Math.exp(-dt * V[i] * h);
      const off = want(i) - P[i];
      const round = near(H[i], A[i]);
      A[i] += round * k * 0.6 + (some() - 0.5) * Math.min(0.5, Math.abs(off)) * 0.1 * h;
      P[i] = clamp(P[i] + off * k + (some() - 0.5) * Math.min(0.4, Math.abs(off)) * 0.22 * h, -0.05, 1.05);
    }
  }

  /** From the tip of the baton, for as long as he points there. */
  function flick(id, wait, each) {
    const way = stage.way(id);
    const long = 0.6 + way.L / 900;
    for (let j = 0; j < each; j++) {
      const i = Math.floor(some() * COUNT);
      const g = { way, from: [0, 0], u: 0, off: (some() - 0.5) * 5.2, s: S[i], i, shade: some() * 0.55, near: 0.12 };
      stage.tween({ long: long * (0.94 + some() * 0.14), wait: wait + (j / each) ** 1.2 * 0.34, ease: (t) => t * (0.45 + 0.55 * t), on: (u) => {
        if (!g.on) { g.on = true; const [x, y] = him.tip; g.from = [x + (some() - 0.5) * 5, y + (some() - 0.5) * 5]; grains.push(g); }
        g.u = u;
      }, done: () => { grains.splice(grains.indexOf(g), 1); if (!j) stage.arrive(id); } });
    }
  }

  function pour(dt) {
    for (const id of due.keys()) if (!stage.crew.has(id)) due.delete(id);
    const each = Math.min(EACH, 90 / stage.crew.size);
    for (const id of stage.crew.keys()) {
      const way = stage.way(id);
      if (!way) continue;
      let n = (due.get(id) ?? 0) + dt * each;
      for (; n >= 1; n--) {
        const i = Math.floor(some() * COUNT);
        const a = exit(way) + (some() - 0.5) * 0.5;
        line.push({ way, d: 0, v: PACE * (0.86 + some() * 0.3), off: (some() - 0.5) * 4.4, s: S[i], shade: some() * 0.6, from: [Math.cos(a) * (size.x - 2), Math.sin(a) * (size.x - 2)] });
      }
      due.set(id, n);
    }
    for (const g of line) g.d += g.v * dt;
    for (let i = line.length - 1; i >= 0; i--) if (line[i].d >= line[i].way.L) line.splice(i, 1);
  }

  return {
    streams: true,
    naughty(on, now) {
      since = now ? -9 : stage.t;
      if (on) {
        goal = 0;
        him.come(now);
        plain = false;
        if (now) { G.fill(1); F.fill(1); seen = 1; return; }
        words.opacity = 0;
        stage.tween({ long: 0.3, wait: 0.9, on: (u) => { if (him.here) words.opacity = u; } });
        shake = Math.max(shake, 1.2);
      } else {
        him.go();
        words.transform = 'translateY(-50%)';
        place();
        if (now) { G.fill(0); F.fill(0); seen = 0; plain = true; return; }
        words.opacity = 0;
        stage.tween({ long: 0.3, wait: 0.7, on: (u) => (words.opacity = u) });
        stage.after(0.75, () => { if (!him.here) tone(1.9); });
      }
    },
    rest() { goal = 0; if (him.here) { ring.to = 0; return him.rest(); } calm(); },
    think() { if (him.here) { ring.to = 0; return him.think(); } goal = 1; next = 0; calm(); },
    send(ids) {
      goal = 0;
      const each = Math.min(190, Math.floor(1100 / ids.length));
      if (him.here) { ring.to = 0; return him.send(ids, (id, wait) => flick(id, wait, each)); }
      calm();
      tone(1.8);
      ids.forEach((id, k) => {
        const way = stage.way(id);
        const a = exit(way) - turn;
        // The grains closest to the door go.
        const chosen = [...Array(COUNT).keys()].map((i) => [Math.abs(near(A[i], a)) + some() * 0.5, i]).sort((x, y) => x[0] - y[0]).slice(0, each);
        const long = 0.62 + way.L / 900;
        let first = true;
        chosen.forEach(([, i], j) => {
          const wait = 0.1 + k * 0.13 + (j / each) ** 1.25 * 0.52;
          const g = { way, from: spot(i, size.x), u: 0, off: (some() - 0.5) * 5.2, s: S[i], i, shade: some() * 0.55 };
          const mine = first; first = false;
          stage.tween({ long: long * (0.94 + some() * 0.14), wait, ease: (t) => t * t * (2.3 - 1.3 * t), on: (u) => {
            if (!g.on) { g.on = true; g.from = spot(i, size.x); grains.push(g); P[i] = some(); A[i] = some() * 6.2832; C[i] = -1; }
            g.u = u;
          }, done: () => { grains.splice(grains.indexOf(g), 1); if (mine) stage.arrive(id); } });
        });
      });
    },
    back(id) {
      goal = 0;
      if (him.here) ring.to = 0;
      else calm();
      const way = stage.way(id);
      const long = 0.6 + way.L / 900;
      if (him.here) him.back(id, long + 0.25);
      for (let j = 0; j < 200; j++) {
        const i = (j * 9 + 3) % COUNT;
        const g = { way, home: true, u: 0, off: (some() - 0.5) * 5.2, s: S[i], shade: some() * 0.45 };
        stage.tween({ long: long * (0.95 + some() * 0.12), wait: (j / 200) * 0.5, ease: (t) => t * (0.65 + 0.35 * t), on: (u) => {
          if (!g.on) { g.on = true; grains.push(g); }
          g.u = u;
        }, done: () => {
          grains.splice(grains.indexOf(g), 1);
          tint[i] = way.color; C[i] = 3.4 + some();
          if (him.here) return;
          A[i] = exit(way) - turn + (some() - 0.5) * 0.16; P[i] = 1 - some() * 0.12;
          if (j === 0) tone(1.5);
          shake = Math.max(shake, 1.1);
        } });
      }
    },
    ask() { goal = 0; ring.to = 1; if (him.here) return him.ask(); size.to = 114; shake = 0; place(150); words.opacity = 0; stage.tween({ long: 0.3, wait: 0.16, on: (u) => { if (ring.to) words.opacity = u; } }); },
    frame(t, dt) {
      const ctx = stage.ctx;
      if (him.here) size.to = (him.large ? LARGE : SMALL) - 2;
      size.step(dt); ring.step(dt);
      const q = clamp(ring.x);
      if (goal) { next -= dt; if (next <= 0) { tone(1.25); next = 1.05; } }
      // It sounds, and dies away. When it is silent, nothing moves.
      shake *= Math.exp(-dt * (t - settle > 0.55 ? 2.6 : 0.5));
      if (grains.length) busy = t;
      if (t - busy < 0.8) shake = Math.max(shake, 0.6);
      if (shake < 0.03) shake = 0;
      turn += dt * 0.05 * (goal ? 2 : 1);
      if (shake && q < 0.5 && (plain || !him.here)) move(dt);
      const R = size.x;
      const age = t - since;
      if (!plain) {
        // To the suit, and from there to the ground, the highest first. Back the same way.
        let left = 0;
        for (let i = 0; i < COUNT; i++) {
          if (him.here) {
            G[i] = Math.min(1, G[i] + (age > W[i] * 0.3 ? dt / 0.55 : 0));
            F[i] = Math.min(1, F[i] + (age > 1 + W[i] * 0.35 && G[i] === 1 ? dt / 0.42 : 0));
          } else {
            F[i] = Math.max(0, F[i] - dt / (0.22 + 0.16 * W[i]));
            if (age > 0.5 + W[i] * 0.2) G[i] = Math.max(0, G[i] - dt / 0.5);
            left += G[i] + F[i];
          }
        }
        seen = him.here ? Math.min(1, seen + (age > 0.78 ? dt / 0.3 : 0)) : Math.max(0, seen - (age > 0.3 ? dt / 0.22 : 0));
        if (!him.here && !left && !seen) plain = true;
        lamps(t, dt, { beat: him.beat, r: R + 4, on: him.here && age > 0.8 });
      }
      const [sounds, floor] = [stage.music.on, him.level];
      const bounce = (late) => { const u = (him.beat + late) % 1; return 4 * u * (1 - u); };
      const half = Math.sqrt(Math.max(0, R * R - floor * floor));
      // The ground: a thin layer where he stands, and the rest along the edge below. With music it jumps.
      const ground = (i) => {
        if (i % 5 < 2) {
          const high = sounds ? 15 * J[(i * 7 + Math.floor(him.beat) * 131) % COUNT] * bounce(0.96 + W[i] * 0.06) : 0;
          return [U[i] * (half - 2), floor + 1 + 3.4 * W[i] * W[i] - high];
        }
        const from = Math.asin(clamp(floor / R, -1, 1));
        const a = from + ((U[i] + 1) / 2) * (Math.PI - 2 * from);
        const wide = Math.abs(Math.cos(a)) ** 2.5; // thin below, where the words are
        const r = R - 2 - (3.5 + 11 * wide) * J[i] - (sounds ? 6 * wide * stage.music.hit * J[(i * 3) % COUNT] : 0);
        return [Math.cos(a) * r, Math.sin(a) * r];
      };
      ctx.fillStyle = SEA; ctx.beginPath(); ctx.arc(0, 0, R + 4, 0, 7); ctx.fill();
      ctx.fillStyle = mix(INK, INK, 0, 0.035); ctx.beginPath(); ctx.arc(0, 0, R + 4, 0, 7); ctx.fill();
      ctx.strokeStyle = mix(INK, INK, 0, 0.2 + 0.25 * clamp(shake)); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, R + 4, 0, 7); ctx.stroke();
      const color = mix(INK, ASK, q);
      const buzz = shake > 0.25 ? Math.min(1.1, shake * 0.7) : 0;
      ctx.fillStyle = color;
      const hole = HOLE * (R / REST);
      for (let i = 0; i < COUNT; i++) {
        let alpha = 0.92;
        if (C[i] < 0) { C[i] = Math.min(0, C[i] + dt * 1.5); alpha *= 1 + C[i]; }
        const breath = 1.3 * Math.sin(t * 2.4 + A[i] * 3);
        const r = lerp(lerp(hole, R - 2, P[i]), R - 7 + E[i] * 13 + breath, q);
        const a = A[i] + turn;
        let x = Math.cos(a) * r + (buzz ? (some() - 0.5) * buzz : 0);
        let y = Math.sin(a) * r + (buzz ? (some() - 0.5) * buzz : 0);
        if (!plain && q < 1) {
          const [g, f] = [ease.both(G[i]), F[i] * F[i]];
          const to = ground(i);
          const on = spots.length ? him.place(spots[i % spots.length]) : to;
          const [mx, my] = [lerp(lerp(x, on[0], g), to[0], f), lerp(lerp(y, on[1], g), to[1], f)];
          x = lerp(mx, x, q); y = lerp(my, y, q);
        }
        const s = S[i] * 1.2;
        if (C[i] > 0) { C[i] -= dt; ctx.fillStyle = mix(color, tint[i], clamp(C[i]) * (1 - q)); ctx.fillRect(x - s * 0.65, y - s * 0.65, s * 1.3, s * 1.3); ctx.fillStyle = color; continue; }
        if (alpha < 0.9) { ctx.globalAlpha = alpha; ctx.fillRect(x - s / 2, y - s / 2, s, s); ctx.globalAlpha = 1; continue; }
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
      pour(dt);
      for (const g of [...line, ...grains]) {
        const { way } = g;
        const d = g.d ?? (g.home ? 1 - g.u : g.u) * way.L;
        const [x, y, a] = way.at(d);
        const lane = g.off * clamp(Math.min(d, way.L - d) / 30, 0.25, 1);
        let [px, py] = [x - Math.sin(a) * lane, y + Math.cos(a) * lane];
        if (!g.home) { const k = clamp(g.v ? d / 46 : g.u / (g.near ?? 0.16)); const s = k * k * (3 - 2 * k); px = lerp(g.from[0], px, s); py = lerp(g.from[1], py, s); }
        ctx.fillStyle = mix(way.color, INK, g.shade);
        const s = g.s * 1.75;
        ctx.fillRect(px - s / 2, py - s / 2, s, s);
      }
      if (!plain) {
        him.frame(t, dt, { R: R + 4, level: () => (him.here || seen ? floor : 0), loose: seen > 0.99, seen });
        // Where the grains go is measured once, when he stands there for the first time.
        if (!spots.length) spots = him.spots(COUNT * 0.6);
      } else him.hide();
    },
    leave() { him.leave(); },
  };
}
