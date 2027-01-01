// The studio as numbers. A project is a small tree: its name, its folders, its chats. It flows across, away from the
// middle. On a phone everything hangs on one line. Nothing in here touches the page.
// Every place is the middle of a thing: { x, y, w, h }.

const NEAR = 14; // between chats of one folder
const APART = 30; // between folders
export const SPACE = 50; // between projects
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const stackOf = (kids, gap = NEAR) => sum(kids, (k) => k.h) + gap * Math.max(0, kids.length - 1);
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export function bounds(list) {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const n of list) {
    l = Math.min(l, n.x - n.w / 2);
    t = Math.min(t, n.y - n.h / 2);
    r = Math.max(r, n.x + n.w / 2);
    b = Math.max(b, n.y + n.h / 2);
  }
  return { x: l, y: t, w: r - l, h: b - t };
}

/**
 * One project flowing to the right of its name. root: { id, w, h }, groups: [{ id, w, h, bare, kids: [{ id, w, h }] }].
 * A bare group has no name of its own.
 */
export function across(root, groups) {
  const at = new Map([[root.id, { ...root, x: 0, y: 0 }]]);
  const parts = groups.flatMap((g) => (g.bare ? g.kids.map((k) => ({ g, kids: [k], h: k.h, bare: true })) : [{ g, kids: g.kids, h: Math.max(g.h, stackOf(g.kids)) }]));
  const names = parts.filter((p) => !p.bare);
  let high = 0;
  for (const [j, p] of parts.entries()) high += p.h + (j ? (p.bare && parts[j - 1].bare ? NEAR : APART) : 0);
  // The taller it is, the longer its strings, so that none of them runs behind a neighbour.
  const long = clamp(high / 11, 46, 76);
  const reach = root.w / 2 + 48; // where a folder's name begins
  const line = names.length ? reach + Math.max(...names.map((p) => p.g.w)) + long : root.w / 2 + 40 + long / 2;
  let y = -high / 2;
  // The middle reaches further out than the ends, so the strings open like a hand.
  const bow = (v) => Math.min(34, high / 16) * (1 - (v / (high / 2 || 1)) ** 2);
  for (const [j, p] of parts.entries()) {
    if (j) y += p.bare && parts[j - 1].bare ? NEAR : APART;
    let top = y + (p.h - stackOf(p.kids)) / 2;
    const mid = y + p.h / 2;
    if (!p.bare) at.set(p.g.id, { ...p.g, kids: undefined, x: reach + p.g.w / 2 + bow(mid) * 0.5, y: mid });
    for (const k of p.kids) {
      const v = top + k.h / 2;
      at.set(k.id, { ...k, x: line + bow(v) + k.w / 2, y: v });
      top += k.h + NEAR;
    }
    y += p.h;
  }
  // A nameless group is where the name of the project is.
  for (const g of groups) if (g.bare) at.set(g.id, { ...root, id: g.id, bare: true, x: 0, y: 0 });
  return at;
}

const SPOKE = 60; // from the conductor to the topic chats
const ARC = 22; // where three stand next to each other, the one in the middle is that much further out
const CROWN = 30; // from the topic chats to what stands above them
/**
 * The studio: whoever leads is in the middle, every project stands to one side and flows away from it. The names
 * of the projects stand on an arc around the middle, like the desks of an orchestra.
 * parts: [{ id, map }], each flowing to the right with its name at 0, 0. hub: { id, w, h }. rows: the topic chats, one
 * row above and one below, two or three in each. was: on which side a project stood before (-1 or 1). crown: what
 * stands above all of them, if there is something. Everything is around 0, 0.
 */
export function around(parts, hub, rows, view, was = new Map(), crown = null) {
  const list = parts.map((p) => ({ ...p, root: p.map.get(p.id), box: bounds([...p.map.values()].filter((n) => n.w && !n.bare)) }));
  const tall = (side, gap = 40) => sum(side, (p) => p.box.h) + gap * Math.max(0, side.length - 1);
  const wide = (side) => Math.max(0, ...side.map((p) => p.box.w));
  // Both sides as equal as they get. Nobody changes sides for a few pixels.
  const cost = (sideOf) => {
    const [l, r] = [-1, 1].map((s) => list.filter((p, i) => sideOf(p, i) === s));
    return Math.max(tall(l), tall(r)) + Math.abs(tall(l) - tall(r)) * 0.2 + Math.abs(wide(l) - wide(r)) * 0.15 + (list.length && sideOf(list[0], 0) === 1 ? 1 : 0);
  };
  let best = null;
  for (let bits = 0; bits < 2 ** Math.min(list.length, 11); bits++) {
    const sideOf = (_, i) => (i > 10 ? (i % 2 ? 1 : -1) : (bits >> i) & 1 ? 1 : -1);
    const c = cost(sideOf);
    if (!best || c < best.c) best = { c, sideOf };
  }
  const known = (p) => was.get(p.id);
  const sideOf = list.length && list.every(known) && cost(known) <= best.c * 1.2 ? known : best?.sideOf;
  const sides = [-1, 1].map((s) => list.filter((p, i) => sideOf(p, i) === s));

  const at = new Map([[hub.id, { ...hub, x: 0, y: 0 }]]);
  let [halfRow, highRow] = [0, 0];
  // What a tube has to stay clear of, above and below: [how far out it begins, how far it reaches to each side].
  const clear = { up: [], down: [] };
  let free = true; // the way straight up
  rows.forEach((row, i) => {
    // The gap, or the one in the middle, is in the middle. Only when one side is wide, all move over, so that the
    // projects need not.
    const mid = row.length > 2 ? row[1] : null;
    const gap = mid ? mid.w / 2 + 16 : 20;
    const [l, r] = [row[0], row.at(-1)].map((n) => n.w + gap);
    const over = -Math.sign(r - l) * clamp(Math.max(l, r) - 250, 0, Math.abs(r - l) / 2);
    if (!i && Math.abs(over) > 6) free = false;
    let half = 0;
    for (const n of row) {
      const x = n === mid ? over : (n === row[0] ? -1 : 1) * (n.w / 2 + gap) + over;
      const y = (i ? 1 : -1) * (hub.h / 2 + SPOKE + (n === mid ? ARC : 0) + n.h / 2);
      at.set(n.id, { ...n, x, y });
      half = Math.max(half, Math.abs(x) + n.w / 2);
      highRow = Math.max(highRow, Math.abs(y) + n.h / 2);
    }
    clear[i ? 'down' : 'up'].push([SPOKE - 10, half]);
    halfRow = Math.max(halfRow, half);
  });
  if (crown) {
    const top = Math.max(...rows[0].map((n) => n.h)) + SPOKE + CROWN;
    at.set(crown.id, { ...crown, x: 0, y: -(hub.h / 2 + top + crown.h / 2) });
    highRow = Math.max(highRow, hub.h / 2 + top + crown.h);
    clear.up.push([top - 14, crown.w / 2]);
  }
  const inner = Math.max(halfRow + 62, hub.w / 2 + 130, crown ? crown.w / 2 + 40 : 0);
  const put = (gap, more) => {
    const high = Math.max(...sides.map((side) => tall(side, gap)), 1);
    const bow = clamp(high * 0.13, 24, 110);
    return sides.map((side, i) => {
      let y = -tall(side, gap) / 2;
      let far = 0;
      const spots = side.map((p) => {
        const root = y - p.box.y;
        y += p.box.h + gap;
        const x = inner + more[i] + p.root.w / 2 + bow * (1 - Math.min(1, Math.abs(root) / (high / 2)) ** 2);
        far = Math.max(far, x + p.box.x + p.box.w);
        return { p, x, y: root };
      });
      return { s: i ? 1 : -1, spots, far, high: tall(side, gap) / 2 };
    });
  };
  const reach = (both) => [Math.max(inner, ...both.map((b) => b.far)), Math.max(highRow, ...both.map((b) => b.high))];
  // The middle stays the middle, so the narrower side moves out a little. What the window has left goes into air.
  let gap = 40;
  let more = [0, 0];
  let both = put(gap, more);
  let [X, Y] = reach(both);
  more = both.map((b) => (b.spots.length ? clamp((X - b.far) * 0.6, 0, 150) : 0));
  const k = Math.min(view[0] / (2 * X), view[1] / (2 * Y), 1.1);
  const [freeX, freeY] = [view[0] / k - 2 * X, view[1] / k - 2 * Y];
  if (freeY > 60) gap += clamp(freeY / Math.max(1, ...sides.map((x) => x.length)), 0, 60);
  if (freeX > 60) more = more.map((n) => n + clamp(freeX * 0.32, 0, 130));
  both = put(gap, more);
  [X, Y] = reach(both);
  for (const { s, spots } of both) for (const { p, x, y } of spots) for (const n of p.map.values()) at.set(n.id, { ...n, x: s * (x + n.x), y: y + n.y });
  return { at, X, Y, clear, free, sides: new Map(both.flatMap((b) => b.spots.map(({ p }) => [p.id, b.s]))) };
}

/** The same project on a phone: everything on one line, from top to bottom. */
export function down(root, groups) {
  const at = new Map([[root.id, { ...root, x: 0, y: 0 }]]);
  let y = root.h / 2;
  for (const g of groups) {
    if (g.bare) at.set(g.id, { ...g, kids: undefined, w: 0, h: 0, x: 0, y: y + 8 });
    else {
      at.set(g.id, { ...g, kids: undefined, x: 0, y: y + 26 + g.h / 2 });
      y += 26 + g.h;
    }
    for (const [i, k] of g.kids.entries()) {
      at.set(k.id, { ...k, x: 0, y: y + (i ? NEAR + 4 : 22) + k.h / 2 });
      y += (i ? NEAR + 4 : 22) + k.h;
    }
  }
  return at;
}

/** Things that would lie on each other make room. fixed: the ones that stay where they are. */
export function relax(list, fixed = new Set(), gap = 10, rounds = 40) {
  const at = list.filter((n) => n.w && !n.bare).map((n) => ({ ...n }));
  for (let round = 0; round < rounds; round++) {
    let quiet = true;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const [a, b] = [at[i], at[j]];
      const dx = b.x - a.x;
      const px = (a.w + b.w) / 2 + gap - Math.abs(dx);
      if (px <= 0.01) continue;
      const dy = b.y - a.y;
      const py = (a.h + b.h) / 2 + gap - Math.abs(dy);
      if (py <= 0.01) continue;
      const [fa, fb] = [fixed.has(a.id), fixed.has(b.id)];
      if (fa && fb) continue;
      quiet = false;
      const [ma, mb] = fa ? [0, 1] : fb ? [1, 0] : [0.5, 0.5];
      // They part where the way is shortest.
      if (py <= px) {
        const s = dy < 0 || (dy === 0 && i % 2) ? -1 : 1;
        a.y -= s * py * ma;
        b.y += s * py * mb;
      } else {
        const s = dx < 0 ? -1 : 1;
        a.x -= s * px * ma;
        b.x += s * px * mb;
      }
    }
    if (quiet) break;
  }
  return at;
}

/**
 * A free place for something that hangs on nothing: as close to `goal` as it gets, off all bubbles and off
 * all strings (points), and inside the picture. full: up to here a larger picture does not make anything
 * smaller. below: only under everything else, for a phone.
 */
export function nook(me, solid, points, goal, view, { full = 0, below = false } = {}) {
  const box = bounds(solid);
  const [DX, DY] = [14, 12];
  const [x0, y0] = [box.x - me.w / 2 - 40, below ? box.y + box.h + me.h / 2 + 30 : box.y - me.h / 2 - 30];
  const [nx, ny] = [Math.floor((box.x + box.w + me.w / 2 + 40 - x0) / DX) + 1, Math.floor((box.y + box.h + me.h / 2 + 30 - y0) / DY) + 1];
  const taken = new Uint8Array(nx * ny);
  const mark = (x, y, w, h) => {
    const [l, r] = [Math.max(0, Math.ceil((x - w - x0) / DX)), Math.min(nx - 1, Math.floor((x + w - x0) / DX))];
    const [t, b] = [Math.max(0, Math.ceil((y - h - y0) / DY)), Math.min(ny - 1, Math.floor((y + h - y0) / DY))];
    if (r >= l) for (let j = t; j <= b; j++) taken.fill(1, j * nx + l, j * nx + r + 1);
  };
  for (const n of solid) mark(n.x, n.y, (n.w + me.w) / 2 + 24, (n.h + me.h) / 2 + 20);
  for (const [x, y] of points) mark(x, y, me.w / 2 + 16, me.h / 2 + 16);
  let best = null;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (taken[j * nx + i]) continue;
    const [x, y] = [x0 + i * DX, y0 + j * DY];
    const w = Math.max(box.x + box.w, x + me.w / 2) - Math.min(box.x, x - me.w / 2);
    const h = Math.max(box.y + box.h, y + me.h / 2) - Math.min(box.y, y - me.h / 2);
    const cost = Math.max(w / view[0], h / view[1], full) * 60000 + Math.hypot(x - goal[0], y - goal[1]);
    if (!best || cost < best.cost) best = { cost, x, y };
  }
  return best ?? { x: goal[0], y: goal[1] };
}

/**
 * One thing blows up where it is, and all the others move aside just as far as they have to.
 * list: [{ id, x, y, w, h, up, block }], everybody at home; block is the name of the project something hangs on.
 * size: how large it gets. see: { l, t, r, b }, the part of the map that is in the window.
 * hub: what all projects hang on, if there is something in the middle. Then nobody jumps over it: what is beyond
 * the project slides aside in one piece.
 * Returns where everybody goes. Without this, everybody is at home again.
 */
export function unfold(list, id, size, see, gap = 26, at = null, hub = null) {
  const by = new Map(list.map((n) => [n.id, n]));
  const me = by.get(id);
  const root = by.get(me.block);
  const s = root && root !== me ? Math.sign(me.x - root.x) || 1 : 0;
  const inside = (v, long, low, high) => (high - low <= long ? (low + high) / 2 : clamp(v, low + long / 2, high - long / 2));
  // It grows away from the name of its project, and it stays in the window.
  const big = { ...me, ...size, x: inside(me.x + (s * (size.w - me.w)) / 2, size.w, see.l, see.r), y: inside(me.y, size.h, see.t, see.b), ...at };
  const out = new Map([[id, big]]);
  const go = (n, dx, dy) => out.set(n.id, { ...n, x: n.x + dx, y: n.y + dy });
  const whole = Boolean(s && by.has(hub) && me.block !== hub);
  const own = root ? list.filter((n) => (whole ? n.block : n.block === me.block) && n !== me) : [];
  let slide = 0;
  if (s) {
    const hangs = (n) => {
      for (let u = by.get(n.up); u; u = by.get(u.up)) if (u === me) return true;
      return false;
    };
    const edge = (n, side) => n.x + (side * n.w) / 2;
    const dx = s * Math.min(0, (edge(big, -s) - edge(me, -s)) * s); // where the window is too small, the project gives way
    const further = edge(big, s) - edge(me, s);
    if (whole) slide = dx;
    // Another project on the same side goes up or down as one piece.
    const high = (n) => (n.block === me.block ? n.y : by.get(n.block)?.y ?? n.y);
    const beside = own.filter((n) => (n.block === me.block ? n.id !== me.up && !hangs(n) && Math.sign(n.x - root.x) === s && n !== root : by.has(n.block) && n.block !== hub && Math.sign(by.get(n.block).x - by.get(hub).x) === s));
    // What stands above it goes up, what stands below goes down, all of it together.
    const push = [-1, 1].map((d) => Math.max(0, ...beside.filter((n) => (high(n) < me.y ? -1 : 1) === d && Math.abs(n.x + dx - big.x) < (n.w + big.w) / 2 + gap).map((n) => d * (big.y - n.y) + (big.h + n.h) / 2 + gap)));
    for (const n of own) {
      if (hangs(n)) go(n, further, 0);
      else if (beside.includes(n)) go(n, dx, high(n) < me.y ? -push[0] : push[1]);
      else go(n, dx, 0);
    }
  } else if (root) for (const n of own) go(n, n.x > me.x ? big.x + big.w / 2 - me.x - me.w / 2 : big.x - big.w / 2 - me.x + me.w / 2, 0);

  // Every other project moves as one piece, the closest first, so that it can push the ones behind it.
  const solid = [...out.values()].filter((n) => n.w);
  const groups = new Map();
  for (const n of list) if (!out.has(n.id)) groups.set(n.block ?? n.id, [...(groups.get(n.block ?? n.id) ?? []), slide ? { ...n, x: n.x + slide } : n]);
  const far = (box) => Math.hypot(Math.max(0, Math.abs(box.x + box.w / 2 - big.x) - (box.w + big.w) / 2), Math.max(0, Math.abs(box.y + box.h / 2 - big.y) - (box.h + big.h) / 2));
  const rest = [...groups.values()].map((group) => ({ group, box: bounds(group.filter((n) => n.w)) })).sort((a, b) => far(a.box) - far(b.box));
  for (const { group, box } of rest) {
    let best = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let way = 0;
      for (let round = 0; round < 40; round++) {
        let need = 0;
        for (const n of group) if (n.w) for (const o of solid) {
          const [x, y] = [n.x + dx * way, n.y + dy * way];
          const [px, py] = [(n.w + o.w) / 2 + gap - Math.abs(x - o.x), (n.h + o.h) / 2 + gap - Math.abs(y - o.y)];
          if (px > 0.01 && py > 0.01) need = Math.max(need, dx ? (n.w + o.w) / 2 + gap - dx * (x - o.x) : (n.h + o.h) / 2 + gap - dy * (y - o.y));
        }
        if (!need) break;
        way += need;
      }
      // Rather a bit further than out of the window.
      const lost = dx ? clamp(dx > 0 ? box.x + box.w + way - see.r : see.l - box.x + way, 0, box.w) : clamp(dy > 0 ? box.y + box.h + way - see.b : see.t - box.y + way, 0, box.h);
      const cost = way + (way ? lost * 0.7 : 0);
      if (!best || cost < best.cost) best = { cost, dx: dx * way, dy: dy * way };
    }
    for (const n of group) {
      go(n, best.dx, best.dy);
      if (n.w) solid.push(out.get(n.id));
    }
  }
  return out;
}

// ---- strings ----

const half = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
// A curve as two halves, so that every string has the same number of points and can turn into another one.
function split([a, b, c, d]) {
  const [ab, bc, cd] = [half(a, b), half(b, c), half(c, d)];
  const [l, r] = [half(ab, bc), half(bc, cd)];
  return [a, ab, l, half(l, r), r, cd, d];
}
/** From the side of a to the side of b that faces it. Nothing jumps when one is moved past the other. */
export function sideways(a, b) {
  const dx = b.x - a.x;
  const s = Math.sign(dx) || 1;
  const from = a.x + s * Math.min(a.w / 2, Math.abs(dx) / 2);
  const to = b.x - s * Math.min(b.w / 2, Math.abs(dx) / 2);
  const k = (to - from) * 0.52;
  return split([[from, a.y], [from + k, a.y], [to - k, b.y], [to, b.y]]);
}
export function downward(a, b) {
  const dy = b.y - a.y;
  const s = Math.sign(dy) || 1;
  const from = a.y + s * Math.min(a.h / 2, Math.abs(dy) / 2);
  const to = b.y - s * Math.min(b.h / 2, Math.abs(dy) / 2);
  const k = (to - from) * 0.55;
  return split([[a.x, from], [a.x, from + k], [b.x, to - k], [b.x, to]]);
}
/**
 * From the edge of a circle to the side of b that faces it. Several of them open like a fan.
 * clear: what stands above and below the circle, see around. A string only gets that high or that low once it is past it.
 */
export function fan(a, b, clear = null) {
  const s = Math.sign(b.x - a.x) || 1;
  const t = clamp((b.y - a.y) / 700, -0.7, 0.7);
  const from = [a.x + (s * a.w * Math.cos(t)) / 2, a.y + (a.h * Math.sin(t)) / 2];
  const to = [b.x - (s * b.w) / 2, b.y];
  const long = to[0] - from[0];
  const lift = long * 0.52 * s * Math.tan(t) * 0.35;
  let late = 0.52;
  for (const [out, half] of (b.y < a.y ? clear?.up : clear?.down) ?? []) {
    const edge = a.h / 2 + out;
    if (Math.abs(b.y - a.y) <= edge) continue;
    const high = (q) => Math.abs(3 * (1 - q) ** 2 * q * lift + (3 * (1 - q) * q * q + q ** 3) * (to[1] - from[1]) + from[1] - a.y);
    let [low, up] = [0, 1];
    for (let i = 0; i < 12; i++) high((low + up) / 2) < edge ? (low = (low + up) / 2) : (up = (low + up) / 2);
    const [q, u] = [low, 1 - low];
    const need = (half + 11 - Math.abs(from[0] - a.x)) / Math.max(1, Math.abs(long));
    late = Math.max(late, clamp((need - q ** 3 - 0.66 * u * q * q) / (3 * u * u * q + 1.5 * u * q * q), 0.52, 1.75));
  }
  return split([from, [from[0] + long * late, from[1] + lift], [from[0] + long * (0.22 + late / 2), to[1]], to]);
}
/** From the edge of a circle to something above or below it. */
export function spoke(a, b) {
  const s = Math.sign(b.y - a.y) || 1;
  const t = clamp((b.x - a.x) / Math.max(1, Math.abs(b.y - a.y)), -1, 1) * 0.72;
  const from = [a.x + (a.w * Math.sin(t)) / 2, a.y + (s * a.h * Math.cos(t)) / 2];
  const to = [b.x, b.y - (s * b.h) / 2];
  const k = Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.42;
  return split([from, [from[0] + Math.sin(t) * k, from[1] + s * Math.cos(t) * k], [to[0], to[1] - s * k], to]);
}
/** Between two chats that work together. When one stands above the other it goes around the outside, away from `stem`. */
export function thread(a, b, stem) {
  if (Math.abs(a.x - b.x) > (a.w + b.w) / 2 - 20) return sideways(a, b);
  const s = Math.sign((a.x + b.x) / 2 - (stem?.x ?? -Infinity)) || 1;
  const [from, to] = [a.x + (s * a.w) / 2, b.x + (s * b.w) / 2];
  const out = (s > 0 ? Math.max(from, to) : Math.min(from, to)) + s * (34 + Math.min(70, Math.abs(a.y - b.y) * 0.16));
  return split([[from, a.y], [out, a.y], [out, b.y], [to, b.y]]);
}
/** Points along a string, to keep things off it. */
export function along(p, n = 14) {
  const out = [];
  for (const [a, b, c, d] of [p.slice(0, 4), p.slice(3)]) for (let i = 0; i <= n; i++) {
    const [t, u] = [i / n, 1 - i / n];
    out.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]));
  }
  return out;
}
const n1 = (n) => Math.round(n * 10) / 10;
export const path = (p) => `M${n1(p[0][0])} ${n1(p[0][1])}C${p.slice(1, 4).map((x) => `${n1(x[0])} ${n1(x[1])}`).join(' ')} ${p.slice(4).map((x) => `${n1(x[0])} ${n1(x[1])}`).join(' ')}`;
