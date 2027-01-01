// What makes the map feel alive: every bubble hangs on a spring, and so does the camera.
// One loop moves everything and stops when nothing moves any more.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Moves v = [place, speed] towards a target. stiff: how fast, damp: 1 is without any swing. */
function pull(o, at, speed, target, stiff, damp, dt) {
  const force = -stiff * (o[at] - target) - 2 * Math.sqrt(stiff) * damp * o[speed];
  o[speed] += force * dt;
  o[at] += o[speed] * dt;
}
const still = { vx: 0, vy: 0, vs: 0, vo: 0, vcw: 0, vch: 0, vg: 0 };
const arrive = (t) => Object.assign(t, still, { x: t.tx, y: t.ty, s: t.ts, o: t.to, cw: t.tw, ch: t.th, g: t.tg });

export function motion({ world, draw }) {
  // id -> { el, w, h: the bubble itself, x, y, s, o, cw, ch: how large it is now, g: 0 is a bubble, 1 is blown up, t...: where all that goes }
  const things = new Map();
  const cam = { x: 0, y: 0, k: 1, vx: 0, vy: 0, vk: 0, tx: 0, ty: 0, tk: 1, ready: false };
  let frame = 0;
  let before = 0;

  function place(t) {
    t.el.style.transform = `translate(${(t.x - t.w / 2).toFixed(2)}px, ${(t.y - t.h / 2).toFixed(2)}px) scale(${t.s.toFixed(4)})`;
    if (t.shown !== t.o) {
      t.shown = t.o;
      t.el.style.opacity = t.o >= 0.995 ? '' : Math.max(0, t.o).toFixed(3);
    }
  }
  function show(busy = false) {
    for (const t of things.values()) if (t.el) place(t);
    world.style.transform = `translate(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px) scale(${cam.k.toFixed(4)})`;
    draw(things, cam, busy);
  }
  function step(dt) {
    let busy = false;
    for (const t of things.values()) {
      if (t.wait > 0) {
        t.wait -= dt;
        busy = true;
        continue;
      }
      pull(t, 'x', 'vx', t.tx, t.stiff, t.damp, dt);
      pull(t, 'y', 'vy', t.ty, t.stiff, t.damp, dt);
      pull(t, 's', 'vs', t.ts, 420, 0.72, dt);
      pull(t, 'o', 'vo', t.to, 260, 1, dt);
      const grows = t.cw !== t.tw || t.ch !== t.th || t.g !== t.tg;
      if (grows) {
        pull(t, 'cw', 'vcw', t.tw, t.stiff, t.damp, dt);
        pull(t, 'ch', 'vch', t.th, t.stiff, t.damp, dt);
        pull(t, 'g', 'vg', t.tg, t.stiff, 1, dt);
      }
      if (Math.abs(t.x - t.tx) + Math.abs(t.y - t.ty) > 0.08 || Math.abs(t.vx) + Math.abs(t.vy) > 2 || Math.abs(t.s - t.ts) > 0.0008 || Math.abs(t.vs) > 0.01 || Math.abs(t.o - t.to) > 0.004
        || (grows && (Math.abs(t.cw - t.tw) + Math.abs(t.ch - t.th) > 0.2 || Math.abs(t.vcw) + Math.abs(t.vch) > 3 || Math.abs(t.g - t.tg) > 0.002))) busy = true;
      else arrive(t);
    }
    pull(cam, 'x', 'vx', cam.tx, cam.stiff ?? 190, 1, dt);
    pull(cam, 'y', 'vy', cam.ty, cam.stiff ?? 190, 1, dt);
    pull(cam, 'k', 'vk', cam.tk, cam.stiff ?? 190, 1, dt);
    if (Math.abs(cam.x - cam.tx) + Math.abs(cam.y - cam.ty) > 0.05 || Math.abs(cam.k - cam.tk) > 0.0002 || Math.abs(cam.vx) + Math.abs(cam.vy) > 1) busy = true;
    else Object.assign(cam, { x: cam.tx, y: cam.ty, k: cam.tk, vx: 0, vy: 0, vk: 0 });
    return busy;
  }
  function tick(now) {
    // The first frame may carry a time from before the start. Then nothing has moved yet, and it goes on.
    let left = Math.min(0.05, Math.max(0, (now - before) / 1000));
    before = Math.max(before, now);
    let busy = true;
    while (left > 0.0001) {
      const dt = Math.min(left, 1 / 120);
      busy = step(dt);
      left -= dt;
    }
    frame = busy ? requestAnimationFrame(tick) : 0;
    if (!busy) world.classList.remove('moving');
    show(busy);
  }
  function wake() {
    if (calm.matches) {
      for (const t of things.values()) arrive(Object.assign(t, { wait: 0 }));
      Object.assign(cam, { x: cam.tx, y: cam.ty, k: cam.tk });
      show();
      return;
    }
    if (frame) return;
    before = performance.now() - 8;
    world.classList.add('moving');
    frame = requestAnimationFrame(tick);
  }
  return {
    things,
    cam,
    wake,
    show: () => show(Boolean(frame)),
    /** Something new starts where `from` is, small and unseen, and grows to its place. */
    add(id, el, { w, h }, from, wait = 0) {
      const t = { id, el, w, h, x: from.x, y: from.y, s: 0.5, o: 0, cw: w, ch: h, g: 0, ...still, tx: from.x, ty: from.y, ts: 1, to: 1, tw: w, th: h, tg: 0, hx: from.x, hy: from.y, stiff: 130, damp: 0.86, wait };
      things.set(id, t);
      return t;
    },
    stop: () => cancelAnimationFrame(frame),
  };
}
