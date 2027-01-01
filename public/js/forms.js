// What fits into a bubble of a given size, and where you can pull at it. Only numbers, so it can be tested alone.

export const between = (v, low, high) => Math.min(Math.max(low, high), Math.max(low, v));
const GAP = 8;
/** The largest way to show pictures whole in a box: next to each other or under each other. ratios: height for width. */
export function tile(ratios, w, h) {
  let best = { area: 0, across: true, boxes: [] };
  for (let n = 1; n <= Math.min(3, ratios.length); n++) {
    const list = ratios.slice(0, n).map((r) => between(r, 0.3, 1.25)); // of a very long page the beginning is enough
    const room = GAP * (n - 1);
    const high = Math.min(h, (w - room) / list.reduce((sum, r) => sum + 1 / r, 0));
    const wide = Math.min(w, (h - room) / list.reduce((sum, r) => sum + r, 0));
    for (const [across, boxes] of [[true, list.map((r) => [high / r, high])], [false, list.map((r) => [wide, wide * r])]]) {
      if (boxes.some(([a, b]) => a < 44 || b < 24)) continue;
      // Two pictures to compare are worth more than one that is a little larger.
      const area = boxes.reduce((sum, [a, b]) => sum + a * b, 0) * (1 + 0.25 * (n - 1));
      if (area > best.area) best = { area, across, boxes: boxes.map((b) => b.map(Math.floor)) };
    }
  }
  return best;
}

/** How a bubble of this size is laid out: the pictures under the words or next to them, and how many lines fit. */
export function formOf([w, h], ratios) {
  const under = h >= 120 ? tile(ratios, w - 20, h - 74) : { area: 0 };
  const beside = tile(ratios, Math.min(w * 0.6, w - 160), h - 20);
  const tall = under.area > beside.area;
  const { across, boxes } = tall ? under : beside;
  const high = boxes.length ? (across ? boxes[0][1] : boxes.reduce((sum, b) => sum + b[1] + GAP, -GAP)) : 0;
  return { tall, across, boxes, lines: Math.max(0, Math.floor((tall ? h - 50 - high : h - 40) / 20)) };
}

/** The edge or corner under a point, seen from the middle of a box: [-1..1, -1..1], or null inside it. */
export function edgeAt(dx, dy, w, h, near, corner) {
  if (Math.abs(dx) > w / 2 + 1 || Math.abs(dy) > h / 2 + 1) return null;
  const by = [w / 2 - Math.abs(dx), h / 2 - Math.abs(dy)];
  const reach = Math.min(corner, h / 2.4);
  if (by[0] < corner && by[1] < reach && by[0] + by[1] < corner + reach * 0.4) return [Math.sign(dx) || 1, Math.sign(dy) || 1];
  if (by[0] < near) return [Math.sign(dx) || 1, 0];
  if (by[1] < Math.min(near, h / 6)) return [0, Math.sign(dy) || 1];
  return null;
}
export const cursorOf = ([x, y]) => (!y ? 'ew' : !x ? 'ns' : x === y ? 'nwse' : 'nesw');
