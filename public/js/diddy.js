// The naughty mode: a flat cartoon of P. Diddy comes out of whatever the conductor is made of, and the suit is made
// of the same. White with a black shirt on a dark board, black with a white shirt on a light one.
// Drawn from plain shapes. Arms and legs are two bones each, so every move is only a place for a hand or a foot to go.
export const [SMALL, LARGE] = [86, 112]; // the disc he stands in: half of him, or all of him
const [DESK, FLOOR] = [16, 56]; // where it cuts him off, and where he stands when you see all of him
const ALL = 0.69; // how large he is then
const FEET = 166;

export function diddy(stage, { svg, mix, clamp, lerp, ease, theme, PAPER, INK, ASK }) {
  const dark = theme === 'dark';
  const [SUIT, FOLD, SHIRT, SEAM] = dark ? [PAPER, '#a5a399', '#111114', '#303036'] : [PAPER, '#6a6a75', '#f7f7f8', '#c9c9d0'];
  const [SKIN, SHADE, LIGHT, HAIR, GOLD] = ['#8d5b3b', '#734528', '#a06b47', '#15100d', '#e9c25c'];
  const s = svg('svg', { viewBox: '-150 -190 300 300' }, stage.top);
  Object.assign(s.style, { left: '-150px', top: '-190px', width: '300px', height: '300px', overflow: 'visible', visibility: 'hidden' });
  const id = `d${Math.floor(Math.random() * 1e9)}`;
  const defs = svg('defs', {}, s);
  const glassy = svg('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  for (const [at, c] of [[0, '#050506'], [0.55, '#15151a'], [1, '#3a3a46']]) svg('stop', { offset: at, 'stop-color': c }, glassy);
  // What he stands in hides the rest of him.
  const edge = svg('path', {}, svg('clipPath', { id: `${id}k` }, defs));
  const inside = svg('g', { 'clip-path': `url(#${id}k)` }, s);
  const cam = svg('g', {}, inside);
  const p = (d, fill, host, more = {}) => svg('path', { d, fill, ...more }, host);
  const stroke = (d, color, wide, host, more = {}) => p(d, 'none', host, { stroke: color, 'stroke-width': wide, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...more });
  const line = { stroke: FOLD, 'stroke-width': 1.3, 'stroke-linejoin': 'round' };
  const limb = (host, wide) => { const g = svg('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, host); return { edge: svg('path', { stroke: FOLD, 'stroke-width': wide + 2.6 }, g), cloth: svg('path', { stroke: SUIT, 'stroke-width': wide }, g) }; };

  // Legs, seen only when he dances
  const legs = svg('g', {}, cam);
  const leg = (side) => { const foot = svg('g', {}, legs); p('M-11 -12H9C12 -6 25 -5.500 29 1V5H-12z', SUIT, foot, line); p('M-12 4H29.500V6.800H-12z', FOLD, foot); return { ...limb(legs, 27), foot, side }; };
  const [LL, RL] = [leg(-1), leg(1)];

  // Body: a dinner jacket with one button, over a shirt that is open at the neck
  const him = svg('g', {}, cam);
  const body = svg('g', {}, him);
  p('M-55 -12C-54 -29 -38 -36 -15 -42H15C38 -36 54 -29 55 -12L49 30L54 74C38 81 14 82 5 80L0 58L-5 80C-14 82 -38 81 -54 74L-49 30z', SUIT, body, line);
  p('M-15 -43C-8 -36 8 -36 15 -43L20 -33L3.500 40H-3.500L-20 -33z', SHIRT, body);
  stroke('M0 -14V36', SEAM, 1, body);
  for (const x of [-1, 1]) p(`M${15 * x} -43.500L${27.500 * x} -38L${24 * x} -24.500L${31.500 * x} -26C${29.500 * x} -7 ${18 * x} 20 ${1.500 * x} 43L${3 * x} 30C${12 * x} 10 ${18 * x} -12 ${16.500 * x} -30z`, SUIT, body, line);
  p('M29.500 -3L31.500 -11L34.500 -7.500L38 -12.500L40.500 -4.500z', SHIRT, body, { stroke: SHIRT, 'stroke-width': 1.4, 'stroke-linejoin': 'round' });
  stroke('M28 -1.500L42 -3.500', FOLD, 1.3, body);
  svg('circle', { cx: 0, cy: 47, r: 2.3, fill: FOLD }, body);
  // The chain swings a little later than he does
  const chain = svg('g', {}, him);
  stroke('M-13 -40C-11 -24 -6 -16 0 -13C6 -16 11 -24 13 -40', GOLD, 3.4, chain, { 'stroke-dasharray': '0.1 3.7' });
  svg('circle', { cx: 0, cy: -4, r: 9.4, fill: GOLD, stroke: '#a97f26', 'stroke-width': 1 }, chain);
  svg('circle', { cx: 0, cy: -4, r: 6.9, fill: 'none', stroke: '#fff3cc', 'stroke-width': 0.9, 'stroke-dasharray': '0.1 2.05', 'stroke-linecap': 'round' }, chain);
  stroke('M-2 .4V-8.200H.8A2.600 2.600 0 0 1 .8 -3H-2', '#3a2806', 2.1, chain);

  // Head
  const head = svg('g', {}, him);
  p('M-13 -58H13V-41C7 -33 -7 -33 -13 -41z', SHADE, head);
  const face = svg('g', {}, head);
  for (const x of [-1, 1]) p(`M${27 * x} -91C${33 * x} -94 ${34.500 * x} -86 ${32 * x} -80C${30.500 * x} -76 ${27 * x} -75 ${25.500 * x} -78z`, SHADE, face);
  p('M-28 -96C-28 -117 -16 -126 0 -126C16 -126 28 -117 28 -96C28 -84 26.500 -72 21.500 -63C16 -53.500 8 -49.500 0 -49.500C-8 -49.500 -16 -53.500 -21.500 -63C-26.500 -72 -28 -84 -28 -96z', SKIN, face);
  p('M-7 -112C-3 -115 9 -115 13 -110C8 -111.500 -2 -111.500 -7 -112z', LIGHT, face, { opacity: 0.75 });
  // Hair: a sharp line at the front, square at the temples, short at the sides
  p('M-29 -89C-31 -119 -18 -131.500 0 -131.500C18 -131.500 31 -119 29 -89L26 -91L24.500 -104L20.500 -106L19.500 -114.500C9 -117 -9 -117 -19.500 -114.500L-20.500 -106L-24.500 -104L-26 -91z', HAIR, face, { stroke: '#4d423a', 'stroke-width': 0.9, 'stroke-linejoin': 'round' });
  // Beard: thin along the jaw, a thin moustache, a small patch under the lip
  p('M-27.800 -88C-27 -74 -23 -63 -17 -57C-11 -51 -5 -48.300 0 -48.300C5 -48.300 11 -51 17 -57C23 -63 27 -74 27.800 -88L25.600 -86C24.500 -75 20.500 -66.500 14.500 -61C11 -57.800 7.500 -58.500 4.500 -58.500C2 -58.500 -2 -58.500 -4.500 -58.500C-7.500 -58.500 -11 -57.800 -14.500 -61C-20.500 -66.500 -24.500 -75 -25.600 -86z', HAIR, face);
  p('M0 -75.200C-3 -77 -8 -76.600 -11.500 -73.600C-13.500 -71.600 -14.500 -67.500 -14.300 -62C-12.700 -62.500 -12.300 -63.500 -12.200 -65C-11.900 -69 -10.500 -71.300 -7.500 -72.300C-5 -73.100 -2 -72.700 0 -72.300C2 -72.700 5 -73.100 7.500 -72.300C10.500 -71.300 11.900 -69 12.200 -65C12.300 -63.500 12.700 -62.500 14.300 -62C14.500 -67.500 13.500 -71.600 11.500 -73.600C8 -76.600 3 -77 0 -75.200z', HAIR, face);
  p('M-2.800 -61.800H2.800L1.700 -57H-1.700z', HAIR, face);
  p('M-6.500 -80.500C-7 -83.500 -4 -84 -3.200 -86.500L3.200 -86.500C4 -84 7 -83.500 6.500 -80.500C4.500 -78 2 -79 0 -78.600C-2 -79 -4.500 -78 -6.500 -80.500z', SHADE, face);
  const lips = p('', '#6b3a2c', face);
  const teeth = p('', '#ffffff', face);
  const eyes = svg('g', { opacity: 0 }, face);
  for (const x of [-11, 11]) { svg('ellipse', { cx: x, cy: -92.500, rx: 6, ry: 4.2, fill: '#ffffff' }, eyes); svg('circle', { cx: x, cy: -92, r: 2.9, fill: '#1b120c' }, eyes); svg('circle', { cx: x + 1, cy: -93, r: 0.8, fill: '#ffffff' }, eyes); p(`M${x - 6.300} -92.800C${x - 5} -97.500 ${x + 5} -97.500 ${x + 6.300} -92.800C${x + 3} -95 ${x - 3} -95 ${x - 6.300} -92.800z`, SHADE, eyes); }
  const brows = stroke('M-18 -101.500C-14 -104.500 -9 -104.200 -5.500 -101.800M5.500 -101.800C9 -104.200 14 -104.500 18 -101.500', HAIR, 2.7, face);
  // One dark shield from ear to ear
  const shades = svg('g', {}, face);
  p('M-29.500 -99.500L-24 -101.500C-14 -103.500 14 -103.500 24 -101.500L29.500 -99.500V-94.500L26.500 -95.500C26 -86.500 21.500 -81.500 13.500 -81.500C7 -81.500 3.500 -84.500 1.800 -89C1 -90.700 -1 -90.700 -1.800 -89C-3.500 -84.500 -7 -81.500 -13.500 -81.500C-21.500 -81.500 -26 -86.500 -26.500 -95.500L-29.500 -94.500z', `url(#${id}g)`, shades, { stroke: '#000000', 'stroke-width': 0.8 });
  for (const x of [-1, 1]) p(`M${29.6 * x} -99.6L${25 * x} -101.2V-95.600L${29.6 * x} -94.400z`, GOLD, shades);
  const glare = p('M-21 -97L-15.500 -98L-19 -86.500C-21 -88.500 -21.800 -92 -21 -97zM-13 -98.300L-10.500 -98.500L-14.500 -84.200L-16.500 -84.700zM8.500 -98.500L14 -98L10 -84C7.500 -85 6 -87.500 5.800 -89.500z', '#ffffff', shades, { opacity: 0.32 });
  for (const x of [-29.500, 29.500]) p(`M${x - 2.800} -75l2.800 -3 2.800 3 -2.800 3.200z`, '#ffffff', face, dark ? {} : { stroke: '#b9c4d2', 'stroke-width': 0.8 });

  // Arms in front of all of it. While he comes and goes, the same edge hides them.
  const front = svg('g', {}, s);
  const near = svg('g', {}, front);
  const L = { ...limb(near, 23), hand: svg('g', {}, near), sx: -44, side: -1 };
  const R = { ...limb(near, 23), hand: svg('g', {}, near), sx: 44, side: 1 };
  const cuff = (h) => svg('rect', { x: -14, y: -9.500, width: 6.500, height: 19, rx: 2.5, fill: SHIRT, stroke: SEAM, 'stroke-width': 0.9 }, h);
  cuff(L.hand);
  const flat = svg('g', {}, L.hand);
  p('M-8 -8C-1 -9.500 6 -8.500 9.500 -6.300L18 -5.900A2.900 2.900 0 0 1 18 -.2L12.500 0L19 .9A2.800 2.800 0 0 1 18.500 6.300L10.500 5.800C6 9 -1 9.200 -8 8z', SKIN, flat); p('M0 -7.500L5.300 -14.300A2.800 2.800 0 0 1 10 -11.300L6.800 -4.900z', SKIN, flat);
  const FIST = 'M-8 -8C-2 -9.800 5 -9.500 8.500 -7C10.500 -5.300 10 -3 8 -2.500C10.500 -1.700 10.500 1 8.200 1.700C10 2.500 9.600 5 7.300 5.500C3 9 -2 9 -8 8z';
  const shut = svg('g', { opacity: 0 }, L.hand);
  p(FIST, SKIN, shut); stroke('M8 -2.500H2.600M8.200 1.700H2.600', SHADE, 1.1, shut);
  svg('rect', { x: -6.500, y: -7.500, width: 3.2, height: 15, rx: 1.6, fill: GOLD }, L.hand);
  cuff(R.hand);
  const stick = svg('g', {}, R.hand);
  p('M4 -1.900L72 -.6A.6 .6 0 0 1 72 .6L4 1.900z', dark ? '#ffffff' : '#2b2b30', stick, { stroke: '#8f8a80', 'stroke-width': 0.6 }); p('M9 -2C5 -2.900 1 -4.800 -4 -4.800C-8 -4.800 -10 -2.900 -10 0C-10 2.900 -8 4.800 -4 4.800C1 4.800 5 2.900 9 2z', '#b98d5f', stick);
  p(FIST, SKIN, R.hand); stroke('M8 -2.500H2.600M8.200 1.700H2.600', SHADE, 1.1, R.hand);
  p('M1.500 -10.300L5 -13.300L8.500 -10.300L5 -7.600z', '#ffffff', R.hand, { stroke: GOLD, 'stroke-width': 1.2 });

  // Where the light hits: small stars that open and close
  const stars = [[chain, 6, -11, 0], [face, 29.500, -76, 2.3], [face, -17, -96, 4.1]].map(([host, x, y, late]) => ({ late, x, y, e: p('M0 -8C.6 -1.800 1.800 -.6 8 0C1.800 .6 .6 1.800 0 8C-.6 1.800 -1.800 .6 -8 0C-1.800 -.6 -.6 -1.800 0 -8z', '#ffffff', host, { transform: 'scale(0)', ...(dark ? {} : { stroke: '#8fa3bd', 'stroke-width': 0.7 }) }) }));

  // What he says stands on the side the baton does not need. The newest is the lowest and pushes the others up.
  const calls = [];
  const call = (text, wait, color, side, high = 74) => stage.after(wait, () => {
    if (!here) return;
    const e = document.createElement('div');
    e.style.cssText = `position:absolute;left:${side * 104}px;color:${color};font:italic 800 16px/19px Inter,system-ui,sans-serif;letter-spacing:-.01em;white-space:nowrap;opacity:0`;
    e.textContent = text;
    stage.top.append(e);
    for (const c of calls) c.row += 1;
    calls.push({ e, side, high, row: 0, y: 0, from: stage.t });
  });

  // Everything that moves runs on springs, so any move can be broken off by the next.
  const S = (x, k = 150, c = 17) => stage.spring(x, k, c);
  const m = { lx: S(-78), ly: S(14), la: S(-150), rx: S(78), ry: S(-34), ra: S(-62), nod: S(0, 240, 15), lean: S(0, 90, 13), glass: S(0, 130, 17), up: S(0, 110, 13), grin: S(0.25, 120, 15), near: S(0, 120, 13), shimmy: S(0, 60, 14), lift: S(0, 90, 17), swing: S(0, 70, 5), full: S(0, 60, 14), dance: S(0, 70, 15) };
  const go = (o) => { for (const [k, v] of Object.entries(o)) m[k].to = v; };
  const IDLE = { lx: -76, ly: 10, la: -166, rx: 80, ry: -26, ra: -58, lean: 0, glass: 0, up: 0, grin: 0.45, near: 0, shimmy: 0, lift: 0 };
  const TUCKED = { lx: -34, ly: 30, la: -20, rx: 30, ry: 26, ra: -98 };
  let tucked = 0; // until then
  let here = false;
  let [mode, groove, turnOf, said] = ['rest', 0, 0, 0];
  let [beat, heard, hit] = [0, null, 0];
  let tip = [80, -80];
  const set = (x) => { mode = x; turnOf += 1; return turnOf; };
  const calm = () => { mode = 'rest'; go(IDLE); };
  const tint = (chat) => mix(stage.way(chat).color, INK, 0.12);
  const music = () => stage.music.on;
  const all = () => here && music() && mode !== 'ask';

  // The words are on whatever he stands in.
  let where = '';
  const words = () => {
    if (!here) return void (where = '');
    const now = mode === 'ask' ? 'ask' : all() ? 'all' : 'half';
    if (now === where) return;
    where = now;
    const [y, w] = { ask: [6, 172], all: [59, 122], half: [29, 126] }[now];
    Object.assign(stage.words.style, { top: `${y}px`, left: `${-w / 2}px`, width: `${w}px`, transform: 'none', opacity: 1 });
    stage.words.querySelector('p').style.webkitLineClamp = now === 'ask' ? 3 : '';
  };

  // From where he is drawn to where that is on the stage
  let [k, tx, ty] = [1, 0, 0];
  const turned = (x, y, deg) => { const r = (deg * Math.PI) / 180; return [x * Math.cos(r) - (y - 80) * Math.sin(r), 80 + x * Math.sin(r) + (y - 80) * Math.cos(r)]; };
  /** Two bones between two places. bend: which of the two ways the joint points. */
  function joint(ax, ay, bx, by, l1, l2, bend) {
    const [dx, dy] = [bx - ax, by - ay];
    const far = Math.hypot(dx, dy) || 1;
    const d = Math.min(far, l1 + l2 - 0.5);
    const [ux, uy] = [dx / far, dy / far];
    const mid = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - mid * mid));
    const [one, two] = [1, -1].map((x) => [ax + ux * mid - uy * h * x, ay + uy * mid + ux * h * x]);
    return [bend(one, two), [ax + ux * d, ay + uy * d]];
  }
  const f1 = (x) => x.toFixed(1);
  const lower = (a, b) => (a[1] > b[1] ? a : b);
  function arm(a, sx, sy, x, y, deg, out) {
    // The wrist is a little behind the hand.
    const r = (deg * Math.PI) / 180;
    const outer = (p1, p2) => (p1[0] * a.side > p2[0] * a.side ? p1 : p2);
    const [e, w] = joint(sx, sy, x - Math.cos(r) * 12, y - Math.sin(r) * 12, 40, 39, (p1, p2) => { const [q, o] = [lower(p1, p2), outer(p1, p2)]; return [lerp(q[0], o[0], out), lerp(q[1], o[1], out)]; });
    const d = `M${f1(sx)} ${f1(sy)}L${f1(e[0])} ${f1(e[1])}L${f1(w[0])} ${f1(w[1])}`;
    a.edge.setAttribute('d', d); a.cloth.setAttribute('d', d);
    const [hx, hy] = [w[0] + Math.cos(r) * 12, w[1] + Math.sin(r) * 12];
    a.hand.setAttribute('transform', `translate(${f1(hx)} ${f1(hy)}) rotate(${f1(deg)})${a.side < 0 ? ' scale(1 -1)' : ''}`);
    return [hx, hy, r];
  }
  function walk(a, hx, hy, fx, fy, toe) {
    const [knee, ankle] = joint(hx, hy, fx, fy, 50, 50, (p1, p2) => (p1[0] * a.side > p2[0] * a.side ? p1 : p2));
    const d = `M${f1(hx)} ${f1(hy)}L${f1(knee[0])} ${f1(knee[1])}L${f1(ankle[0])} ${f1(ankle[1] - 6)}`;
    a.edge.setAttribute('d', d); a.cloth.setAttribute('d', d);
    a.foot.setAttribute('transform', `translate(${f1(ankle[0])} ${f1(ankle[1] + 0.5)}) scale(${a.side} 1) rotate(${f1(toe)})`);
  }

  // The dance: feet wide, one hand on the hip, and the other forearm goes in front of him and down again, once a beat.
  // After four beats the other side. Every second round the fist goes higher and across.
  function steps(b) {
    const four = b / 4;
    const turn = ease.both(clamp(((four % 1) - 0.86) / 0.14)); // the change begins half a beat early
    const right = Math.floor(four) % 2 === 0 ? 1 - turn : turn; // 1: his arm on the right of the picture
    const round = Math.floor((b + 0.5) / 8) % 2;
    const pump = (0.5 + 0.5 * Math.cos(2 * Math.PI * b)) ** 0.8;
    const work = round ? [lerp(38, -14, pump), lerp(38, -4, pump), lerp(120, 186, pump)] : [lerp(42, 0, pump), lerp(56, 20, pump), lerp(112, 176, pump)];
    const hip = [49 + 2 * pump, 44 - 3 * pump, 128];
    const of = (much, side) => { const [x, y, a] = [0, 1, 2].map((i) => lerp(hip[i], work[i], much)); return side > 0 ? [x, y, a] : [-x, y, 180 - a]; };
    const sway = Math.sin(Math.PI * b);
    return { r: of(right, 1), l: of(1 - right, -1), sway, down: pump };
  }

  const SPOTS = 30;
  return {
    get here() { return here; },
    get beat() { return beat; },
    /** 1 on the beat and then less: his own when it is quiet, that of the music when there is some. */
    get hit() { return hit; },
    get tip() { return tip; },
    get large() { return mode === 'ask' || all(); },
    /** How high what he stands in reaches. */
    get level() { return lerp(DESK - m.lift.x, FLOOR, m.full.x); },
    svg: s,
    /** He comes with his arms close to him, and opens them when there is room. */
    come(now) {
      here = true; where = ''; words();
      if (now) return;
      for (const [q, v] of Object.entries(TUCKED)) Object.assign(m[q], { x: v, v: 0 });
      const mine = turnOf;
      tucked = stage.t + 0.78;
      stage.after(0.78, () => { if (here && turnOf === mine) { m.grin.v += 5; m.nod.v += 120; } });
    },
    go() { here = false; tucked = Infinity; where = ''; for (const c of calls) c.e.remove(); calls.length = 0; stage.words.querySelector('p').style.webkitLineClamp = ''; },
    rest() { set('rest'); go(IDLE); },
    // Hand on the chin, the baton taps along.
    think() { set('think'); go({ ...IDLE, lx: -12, ly: -46, la: -62, rx: 80, ry: -16, ra: -40, lean: -3, grin: 0 }); },
    /** let(id, wait): the moment something leaves the tip of the baton. */
    send(ids, let_) {
      const mine = set('send');
      // The arm goes up, and then one jab for each of them.
      go({ ...IDLE, lx: -78, ly: -22, la: -120, rx: 62, ry: -76, ra: -84, up: -5, grin: 0.7 });
      const step = Math.min(0.32, 1.6 / ids.length);
      ids.forEach((id_, i) => {
        const at = 0.32 + i * step;
        const [x, y] = stage.way(id_).at(60);
        const right = x > 0;
        const down = clamp(y / 60, -1, 1);
        stage.after(at, () => {
          if (turnOf !== mine) return;
          if (right) go({ rx: 101, ry: -28 + down * 26, ra: -4 + down * 24, lx: -74, ly: 0, la: -160, lean: 4 });
          else go({ rx: -36, ry: -14 + down * 8, ra: -180 - down * 14, lx: -94, ly: -36, la: -170, lean: -5 });
          m.nod.v += 200; m.up.to = 0; m.up.v += 60; m.swing.v += right ? 90 : -90;
        });
        if (i + 1 < ids.length) stage.after(at + step * 0.56, () => { if (turnOf === mine) go({ rx: 76, ry: -60, ra: -58, up: -3 }); });
        let_(id_, at + 0.13);
        call('take that', at + 0.05, tint(id_), right ? -1 : 1);
      });
      // And a shimmy, because that was good.
      const end = 0.32 + ids.length * step;
      stage.after(end + 0.45, () => { if (turnOf === mine) go({ ...IDLE, shimmy: 1, grin: 0.8, lx: -80, ly: -6, la: -130 }); });
      stage.after(end + 1.7, () => { if (turnOf === mine) calm(); });
    },
    /** long: so many seconds until it is there. */
    back(id_, long) {
      const mine = set('back');
      const right = stage.way(id_).at(60)[0] > 0;
      // A hand behind the ear until it is there. Then he comes close to the camera.
      go({ ...IDLE, ...(right ? { rx: 46, ry: -72, ra: -112 } : { lx: -38, ly: -76, la: -72 }), lean: right ? 5 : -5, grin: 0.1 });
      stage.after(long * 0.9, () => { if (turnOf !== mine) return; go({ lx: -94, ly: -64, la: -112, rx: 94, ry: -64, ra: -66, lean: 0, up: -2, grin: 1, near: 1 }); m.up.v -= 90; m.swing.v += 120; call(['let’s go!', 'uh-huh, yeah'][said++ % 2], 0.04, tint(id_), -1, 104); });
      stage.after(long + 1.5, () => { if (turnOf === mine) calm(); });
    },
    // Shades down, he looks at you over them, and the hand asks. For that he stops dancing.
    ask() { set('ask'); go({ ...IDLE, lx: -92, ly: -4, la: -146, rx: 82, ry: -30, ra: -76, lean: 2, glass: 1, grin: 0, near: 0.55, lift: 26 }); },
    /** Places on his suit, his head and his hair, for whatever he is made of. */
    spots(n) {
      const out = [];
      const lines = [[body.children[0], 0.3], [body.children[3], 0.09], [body.children[4], 0.09], [face.children[4], 0.2], [face.children[2], 0.12]];
      for (const [e, share] of lines) {
        const long = e.getTotalLength();
        const many = Math.round(n * share) + 1;
        for (let i = 0; i < many; i++) { const q = e.getPointAtLength((i / many) * long); if (q.y < DESK) out.push([q.x, q.y]); }
      }
      return out;
    },
    /** From him to the stage. */
    place: ([x, y]) => [tx + x * k, ty + y * k],
    /** level(x): the edge that hides him. sink: how far he is below it. loose: his arms may lie in front of it. */
    frame(t, dt, { R: size, level, sink = 0, loose = true, seen = 1 }) {
      const now = stage.music;
      const own = beat + dt * 1.5; // ninety beats a minute, he can not help it
      if (now.on) {
        // Into the beat of the music, without a jump.
        const next = heard === null ? own : beat + Math.max(0, now.beat - heard);
        let off = (now.beat % 1) - (next % 1);
        off -= Math.round(off);
        beat = Math.max(beat, next + off * (1 - Math.exp(-dt * 7)));
        heard = now.beat;
      } else [beat, heard] = [own, null];
      const quiet = mode === 'ask' ? 0.15 : mode === 'think' ? 0.6 : 1;
      hit = now.on ? now.hit : Math.exp(-(beat % 1) * 5);
      m.full.to = all() ? 1 : 0;
      m.dance.to = all() && (mode === 'rest' || mode === 'think') ? 1 : 0;
      words();
      for (const x in m) {
        const aim = m[x].to;
        if (t < tucked && x in TUCKED) m[x].to = TUCKED[x];
        m[x].step(dt);
        m[x].to = aim;
      }
      const [full, D] = [clamp(m.full.x, 0, 1.1), clamp(m.dance.x)];
      const lift = m.lift.x;
      const four = steps(beat);
      groove += ((mode === 'rest' ? 1 : 0.25) - groove) * (1 - Math.exp(-dt * 4));
      const shim = m.shimmy.x * Math.sin(t * 27);
      const sway = lerp(Math.sin(beat * Math.PI) * 2.6 * groove, four.sway * 5, D);
      const up = m.up.x + lerp(hit * quiet * 2, four.down * 7, D);
      const tap = mode === 'think' ? Math.exp(-((beat * 2) % 1) * 6) * 9 * (1 - D) : 0;
      const round = mode === 'rest' ? 1 - D : 0;
      const lean = m.lean.x + sway * lerp(0.5, 0.95, D) + shim * 2.6;
      k = lerp(1, ALL, full);
      [tx, ty] = [0, lerp(-lift, FLOOR - (FEET + 7) * ALL, full) + sink];
      const frame = `translate(${f1(tx)} ${f1(ty)}) scale(${k.toFixed(4)})`;
      cam.setAttribute('transform', frame); near.setAttribute('transform', frame);
      const x0 = sway * 0.7 + shim * 2.4;
      him.setAttribute('transform', `translate(${x0.toFixed(2)} ${up.toFixed(2)}) rotate(${lean.toFixed(2)} 0 80)`);
      m.swing.to = -lean * 1.6;
      chain.setAttribute('transform', `rotate(${clamp(m.swing.x, -24, 24).toFixed(2)} 0 -40)`);
      const nod = clamp(m.nod.x + hit * quiet * 3.4, -8, 14);
      const tilt = m.lean.x * 1.3 - sway * 0.9 - shim * 3 + (mode === 'think' ? -4 : 0);
      const close = 1 + 0.2 * m.near.x + 0.06 * full;
      head.setAttribute('transform', `translate(0 ${(nod * 0.45 + 8 * m.near.x).toFixed(2)}) rotate(${tilt.toFixed(2)} 0 -48) translate(0 -48) scale(${close.toFixed(3)}) translate(0 48)`);
      const down = clamp(m.glass.x, -0.1, 1.1);
      shades.setAttribute('transform', `translate(0 ${(down * 14).toFixed(2)}) rotate(${(down * 2).toFixed(2)} 0 -90)`);
      eyes.setAttribute('opacity', clamp(down * 3 - 0.6).toFixed(2));
      brows.setAttribute('transform', `translate(0 ${(-3 * clamp(down) - 1.2 * clamp(down) * Math.sin(t * 2.4)).toFixed(2)})`);
      glare.setAttribute('transform', `translate(${(clamp(tilt * 0.5 + sway * 0.6, -3, 3)).toFixed(2)} 0)`);
      glare.setAttribute('opacity', (0.32 + 0.3 * D * hit).toFixed(2));
      // A grin that goes up on one side
      const g = clamp(Math.max(m.grin.x, 0.7 * D), 0, 1);
      const w = 6 + g * 3.4;
      const y = -67.6;
      lips.setAttribute('d', `M${-w - 0.6} ${y}Q0 ${y - 1.6 + g} ${w + 0.8} ${y - 1.6 - g}Q1 ${y + 3.6 + g * 6.4} ${-w - 0.6} ${y}z`);
      teeth.setAttribute('d', `M${-w + 1} ${y + 0.3}Q0 ${y - 0.2 + g} ${w - 0.8} ${y - 0.8 - g * 0.8}Q1 ${y + 1 + g * 6} ${-w + 1} ${y + 0.3}z`);
      teeth.setAttribute('opacity', clamp(g * 4 - 0.4).toFixed(2));
      for (const x of stars) { const u = ((t + x.late) % (now.on ? 2.8 : 5.6)) / 0.7; const v = u < 1 ? Math.sin(u * Math.PI) : 0; x.e.setAttribute('transform', `translate(${x.x} ${x.y}) rotate(${(u * 40).toFixed(1)}) scale(${(v * 0.95).toFixed(3)})`); }

      // Arms: from the shoulders, which lean with him
      const shift = m.lean.x * 1.7 + sway + shim * 3;
      const shoulder = (sx, more) => { const [x, yy] = turned(sx, -20, lerp(0, lean, D)); return [x + x0 * D, yy + up + more]; };
      const four4 = beat * (Math.PI / 2);
      const hand = (a, b) => a.map((v, i) => lerp(v, b[i], D));
      const danced = ([x, yy, a]) => { const q = turned(x, yy, lean); return [q[0] + x0, q[1] + up, a + lean]; };
      const l = hand([m.lx.x + shift, m.ly.x + up + Math.sin(beat * 2 * Math.PI) * 2 * round, m.la.x], danced(four.l).map((v, i) => (i === 2 ? v - 360 * (v > 60) : v)));
      const r = hand([m.rx.x + shift + Math.sin(four4) * 9 * round, m.ry.x + up - Math.abs(Math.sin(four4 * 2)) * 8 * round + tap * 0.4, m.ra.x + Math.sin(four4) * 14 * round + tap], danced(four.r).map((v, i) => (i === 2 && m.ra.x < -90 ? v - 360 : v)));
      arm(L, ...shoulder(L.sx, -shim * 5), ...l, D);
      const [hx, hy, turn] = arm(R, ...shoulder(R.sx, shim * 5), ...r, D);
      // The baton waits in the sleeve while he dances.
      const long = clamp(1 - D * 1.6);
      stick.setAttribute('transform', `scale(${long.toFixed(3)})`);
      stick.style.visibility = long < 0.03 ? 'hidden' : '';
      flat.setAttribute('opacity', D > 0.5 ? 0 : 1); shut.setAttribute('opacity', D > 0.5 ? 1 : 0);
      tip = [tx + (hx + Math.cos(turn) * 70 * long) * k, ty + (hy + Math.sin(turn) * 70 * long) * k];
      if (full > 0.02) {
        legs.style.visibility = '';
        const step = (side) => Math.max(0, Math.sin(beat * Math.PI + (side > 0 ? 0 : Math.PI)) - 0.55) * 9 * D;
        for (const [a, side] of [[LL, -1], [RL, 1]]) { const [qx, qy] = turned(17 * side, 70, lean * 0.5); walk(a, qx + x0 * 1.4, qy + up, 37 * side, FEET - step(side), -step(side) * 2.5); }
      } else legs.style.visibility = 'hidden';

      // The edge that hides him: at the sides it is open, so that a hand can reach out.
      let d = 'M-190 -260';
      for (let i = 0; i <= SPOTS; i++) { const x = -size + (2 * size * i) / SPOTS; d += `L${f1(x)} ${f1(level(x))}`; }
      edge.setAttribute('d', `${d}L190 ${f1(level(size))}V-260z`.replace('M-190 -260L', `M-190 -260L-190 ${f1(level(-size))}L`));
      if (loose === Boolean(front.getAttribute('clip-path'))) loose ? front.removeAttribute('clip-path') : front.setAttribute('clip-path', `url(#${id}k)`);
      s.style.opacity = seen > 0.995 ? '' : seen.toFixed(3);
      s.style.visibility = seen < 0.005 ? 'hidden' : '';
      for (let i = calls.length; i--; ) {
        const c = calls[i];
        const a = (t - c.from) / 1.3;
        if (a >= 1 || c.row > 2) { c.e.remove(); calls.splice(i, 1); continue; }
        const pop = ease.back(clamp(a * 5));
        c.y += (c.row - c.y) * (1 - Math.exp(-dt * 16));
        Object.assign(c.e.style, { top: `${-c.high - c.y * 20}px`, opacity: clamp(a * 9) * clamp((1 - a) * 3.4), transform: `translate(-50%,-50%) rotate(${c.side * 5}deg) scale(${lerp(0.6, 1, pop)})` });
      }
    },
    hide() { if (s.style.visibility !== 'hidden') s.style.visibility = 'hidden'; },
    leave() { for (const c of calls) c.e.remove(); s.remove(); },
  };
}

/** Lights behind him, in the colours of the projects. They wander slowly. With music two of them flash on every beat. */
export function lights(stage, { mix, clamp, theme }) {
  const LAMPS = [[-0.30, 0], [0.30, 0], [-0.78, 1], [0.78, 1], [-1.26, 2], [1.26, 2]]; // away from straight up, and which pair it is
  const REACH = 340;
  const dark = theme === 'dark';
  // Light needs a clearer colour than a surface: pale ones would only look grey.
  const clear = (c) => { const low = 0.62 * Math.min(...c); const top = Math.max(...c) - low; return c.map((v) => ((v - low) / top) * 255); };
  // The three strongest colours of your projects. Not the ones close to orange: that means somebody waits for you.
  const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const strength = (c) => (Math.max(...c) - Math.min(...c)) * (far(clear(c), [255, 140, 60]) < 95 ? 0.2 : 1);
  let [from, three] = [null, []];
  const colors = () => { if (from !== stage.palette) { from = stage.palette; three = [...from].sort((a, b) => strength(b) - strength(a)).slice(0, 3).map(clear); } return three; };
  let much = 0;
  return (t, dt, { beat, r, y = 0, on }) => {
    const { music } = stage;
    much += ((on ? 1 : 0) - much) * (1 - Math.exp(-dt * 4));
    if (much < 0.01) return;
    const { ctx } = stage;
    const n = Math.floor(beat);
    ctx.save();
    if (dark) ctx.globalCompositeOperation = 'lighter';
    LAMPS.forEach(([lean, pair]) => {
      const color = colors()[pair % Math.max(1, colors().length)] ?? [240, 240, 240];
      const swing = Math.sin(t * 0.45 + pair * 2.1) * 0.09 + (music.on ? Math.sin(beat * Math.PI * 0.5 + pair) * 0.1 : 0);
      const a = -Math.PI / 2 + lean + Math.sign(lean) * swing;
      const flash = music.on && n % 3 === pair ? music.hit : 0;
      const glow = much * (dark ? 0.13 + 0.5 * flash : 0.17 + 0.45 * flash);
      const g = ctx.createRadialGradient(0, y, r * 0.9, 0, y, REACH);
      const paint = (q) => mix(color, color, 0, clamp(glow * q));
      g.addColorStop(0, paint(1)); g.addColorStop(0.45, paint(0.42)); g.addColorStop(1, paint(0));
      ctx.fillStyle = g;
      const wide = 0.085;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - wide * 0.5) * r * 0.6, y + Math.sin(a - wide * 0.5) * r * 0.6);
      ctx.lineTo(Math.cos(a - wide) * REACH, y + Math.sin(a - wide) * REACH);
      ctx.lineTo(Math.cos(a + wide) * REACH, y + Math.sin(a + wide) * REACH);
      ctx.lineTo(Math.cos(a + wide * 0.5) * r * 0.6, y + Math.sin(a + wide * 0.5) * r * 0.6);
      ctx.fill();
    });
    ctx.restore();
  };
}
