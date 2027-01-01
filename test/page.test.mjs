// Opens the page itself in T3's small browser: it must always start, and all three views must draw.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { findChrome } from '../lib/config.mjs';
import { ago, farChat, LISTS, startBoard, until } from './sample.mjs';

const chrome = process.env.FIRST_BRAIN_CHROME || findChrome(path.join(os.homedir(), '.t3'));
const skip = chrome ? false : 'T3’s browser is not installed here';

// Just enough of Chrome's own control channel to open a page, look at it and click.
async function startBrowser() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-brain-test-'));
  const child = spawn(chrome, ['--headless', '--force-prefers-no-reduced-motion', '--disable-gpu', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4', '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  child.stderr.on('data', (d) => (said += d));
  const address = await until(() => /DevTools listening on (ws:\S+)/.exec(said)?.[1], 'the browser');
  const ws = new WebSocket(address);
  await new Promise((resolve) => (ws.onopen = resolve));
  const calls = new Map();
  const problems = [];
  let next = 1;
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') problems.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    const call = calls.get(message.id);
    calls.delete(message.id);
    if (message.error) call?.reject(new Error(message.error.message));
    else call?.resolve(message.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      calls.set(next, { resolve, reject });
      ws.send(JSON.stringify({ id: next++, method, params, sessionId }));
    });
  return {
    problems,
    // Every page gets its own empty profile, like a browser that was never here.
    open: async (url, [width, height] = [1400, 900]) => {
      const { browserContextId } = await send('Target.createBrowserContext');
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, width, height });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Runtime.enable', {}, sessionId);
      // A window of the browser can not be as narrow as a phone.
      if (width < 500) await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
      await send('Page.navigate', { url }, sessionId);
      const look = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, sessionId)).result.value;
      return { look, close: () => send('Target.disposeBrowserContext', { browserContextId }) };
    },
    close: async () => {
      ws.close();
      const gone = new Promise((resolve) => child.on('exit', resolve));
      child.kill();
      await gone;
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

let b;
let browser;
before(async () => {
  if (skip) return;
  b = await startBoard({ FIRST_BRAIN_PACE: '{"look":300,"rest":300,"again":100,"slow":500}' });
  await b.ready();
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await b?.close();
});

test('the page shows the board every time it opens', { skip }, async () => {
  for (let i = 0; i < 15; i++) {
    const page = await browser.open(`${b.base}/?key=${b.key}#/columns`);
    await until(() => page.look('document.querySelectorAll(".card").length === 4'), `the cards, opening ${i + 1}`, 3000);
    await page.close();
  }
});

test('Columns, Studio and Review all draw, and results open', { skip }, async () => {
  const page = await browser.open(`${b.base}/?key=${b.key}#/columns`);
  const count = (selector, n) => until(() => page.look(`document.querySelectorAll(${JSON.stringify(selector)}).length === ${n}`), `${n} × ${selector}`, 4000);
  const click = (selector) => page.look(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await count('.col', 2);
  // The pictures on a card fill the top of it. Styles of the other views must not reach them.
  assert.equal(await page.look('[...document.querySelectorAll(".card .strip")].every((s) => getComputedStyle(s).position === "static" && s.offsetHeight >= s.parentElement.clientHeight - 1)'), true);
  assert.equal(await page.look('[...document.querySelectorAll(".pill .n")].map((n) => n.textContent).join()'), '4,2,1,1');
  await click('.bar .seg button:nth-child(1)');
  // Every active chat has one bubble, in its project. Nobody leads yet, so the middle and the five seats are free.
  await count('.studio .bub.root', 2);
  await count('.studio .bub.chat:not(.idle)', 4);
  await count('.studio .bub.chat.needs', 2);
  await count('.studio .bub.seat', 6);
  await count('.look, .mat', 0);
  // A result blows up and closes back into its bubble.
  await click('[data-bubble="banners"] .th');
  await count('.pop.result .stage', 1);
  await page.look('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  await count('.pop', 0);
  // Its older name still opens it.
  await page.look('location.hash = "#/canvas"');
  await count('.studio .bub.root', 2);
  await page.look('location.hash = "#/review/banners"');
  await count('.option', 2);
  await click('.bar .seg button:nth-child(2)');
  await count('.col', 2);
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('a chat you have read stays in the Studio for a day after something happened in it', { skip }, async () => {
  const there = (page, yes) => until(() => page.look(`Boolean(document.querySelector('.studio [data-bubble="long"].idle')) === ${yes}`), yes ? 'the chat' : 'it to be gone', 4000);
  const show = async (yes) => {
    const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
    await until(() => page.look('document.querySelectorAll(".studio .bub.root").length === 2'), 'the projects', 4000);
    await there(page, yes);
    await page.close();
  };
  const ended = async (at) => {
    b.t3.update('long', { latestRunCompletedAt: at });
    await until(async () => (await b.chat('long')).at === at, 'the board to know');
  };
  const old = (await b.chat('long')).at;
  await show(false);
  await ended(ago(23 * 60));
  await show(true);
  await ended(old);
  await show(false);
});

test('a line that died without a word is noticed and replaced', { skip }, async () => {
  const lines = new Set();
  const between = net.createServer((near) => {
    const far = net.connect(b.port, '127.0.0.1');
    const line = { dead: false, near, far };
    lines.add(line);
    for (const [from, to] of [[near, far], [far, near]]) {
      from.on('data', (d) => line.dead || to.write(d));
      from.on('error', () => {});
      from.on('close', () => line.dead || to.destroy());
    }
  });
  await new Promise((resolve) => between.listen(0, 'localhost', resolve));
  const page = await browser.open(`http://localhost:${between.address().port}/?key=${b.key}#/columns`);
  const says = (words, ms) => until(() => page.look(`document.body.innerText.includes(${JSON.stringify(words)})`), words, ms);
  await says('Make a price list', 4000);
  for (const line of lines) line.dead = true;
  b.t3.update('prices', { title: 'Renamed while the line was dead' });
  // Instead of waiting for the silence, a minute goes by at once.
  await page.look('(() => { const now = Date.now; Date.now = () => now() + 60e3; })()');
  await says('The board lost its connection', 6000);
  await says('Renamed while the line was dead', 60e3);
  assert.equal(await page.look('document.querySelector(".notice")'), null);
  b.t3.update('prices', { title: 'Make a price list' });
  await says('Make a price list', 4000);
  await page.close();
  for (const { near, far } of lines) near.destroy(), far.destroy();
  between.close();
});

test('a folder lists its chats, also the ones that are active above', { skip }, async () => {
  const { folder } = await b.act('folder.add', { project: 'app', name: 'Clients' });
  await b.act('chat.file', { chat: 'stuck', folder });
  await b.act('chat.file', { chat: 'read', folder });
  await b.act('chat.file', { chat: 'long', folder });
  const page = await browser.open(`${b.base}/?key=${b.key}#/columns`);
  await until(() => page.look('document.querySelector(".folder .n")?.textContent === "3"'), 'the folder with its number', 4000);
  await page.look('document.querySelector(".folder .open").click()');
  await until(() => page.look('document.querySelectorAll(".row.in").length === 3'), 'its chats', 4000);
  assert.equal(await page.look('document.querySelector(".row.in .mark").getAttribute("aria-label")'), 'Needs you');
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('the questions are answered one after the other, and everybody goes back to their place', { skip }, async () => {
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const title = () => page.look('document.querySelector(".pop.chat .room-head h2")?.textContent');
  const type = (text) => page.look(`(() => { const box = document.querySelector('#reply-box'); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const enter = () => page.look('document.querySelector("#reply-box").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))');
  const still = () => until(() => page.look('!document.querySelector(".world-of.moving")'), 'nothing moves any more', 6000);
  // Who stands on which side, from top to bottom. A chat that got its answer needs less room, so a few pixels do not count.
  const places = () => page.look('JSON.stringify([-1, 1].map((side) => [...document.querySelectorAll(".bub:not(.seat, .lead, .foryou)")].map((e) => [e.dataset.bubble, e.getBoundingClientRect()]).filter(([, r]) => Math.sign(r.x + r.width / 2 - innerWidth / 2) === side).sort((a, b) => a[1].y - b[1].y).map((x) => x[0])))');
  await until(() => page.look('document.querySelector(".tools-of .pri")?.textContent.replace(/\\s+/g, " ") === "Answer 2 questions"'), 'the number that waits', 4000);
  await still();
  const before = await places();
  await page.look('document.querySelector(".tools-of .pri").click()');
  const first = await until(title, 'the first question', 4000);
  assert.equal(await page.look('document.querySelector(".pop .place").textContent'), '1 of 2', 'only chats that ask, not the ones that are ready');
  // An empty box only goes on. After the last one it starts over with what you skipped.
  await enter();
  const second = await until(async () => { const now = await title(); return now && now !== first && now; }, 'the second question', 4000);
  assert.deepEqual([first, second].sort(), ['Compare two banners', 'Import the clients']);
  const n = b.t3.commands.length;
  await type('The calm one');
  await until(() => page.look('!document.querySelector(".pop.chat .sendit").disabled'), 'the send button', 2000);
  await enter();
  await until(() => b.t3.commands.slice(n).some((c) => c.type === 'message.dispatch'), 'the answer');
  const id = { 'Compare two banners': 'banners', 'Import the clients': 'stuck' }[second];
  assert.deepEqual(b.t3.commands.slice(n).filter((c) => c.type === 'message.dispatch').map((c) => [c.threadId, c.text]), [[id, 'The calm one']]);
  await until(async () => (await title()) === first, 'the one that was skipped', 4000);
  await page.look('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  await until(() => page.look('!document.querySelector(".pop")'), 'the studio again', 4000);
  await still();
  assert.equal(await places(), before);
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('a quick answer can be taken back', { skip }, async () => {
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  await until(() => page.look('Boolean(document.querySelector(".bub.chat.needs .tap"))'), 'a question', 4000);
  const n = b.t3.commands.length;
  await page.look('document.querySelector(".bub.chat.needs .tap").click()');
  await until(() => page.look('Boolean(document.querySelector(".quick button"))'), 'the quick answers', 3000);
  await page.look('document.querySelector(".quick button").click()');
  await until(() => page.look('document.querySelector(".toast button")?.textContent === "Undo"'), 'the way back', 2000);
  await page.look('document.querySelector(".toast button").click()');
  await until(() => page.look('Boolean(document.querySelector(".quick button"))'), 'the question again', 2000);
  await new Promise((r) => setTimeout(r, 5300));
  assert.equal(b.t3.commands.slice(n).filter((c) => c.type === 'message.dispatch').length, 0);
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('an idea is tied with clicks and is still there after a reload', { skip }, async () => {
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const click = (selector) => page.look(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await until(() => page.look('Boolean(document.querySelector(\'[data-bubble="slots"]\'))'), 'the chats', 4000);
  await page.look('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }))');
  await until(() => page.look('Boolean(document.querySelector(".bub.mine.on textarea"))'), 'a new idea', 3000);
  await page.look('(() => { const box = document.querySelector(".bub.mine textarea"); box.focus(); box.value = "What belongs together?"; box.dispatchEvent(new Event("input", { bubbles: true })); })()');
  await click('[data-bubble="slots"] .tap');
  await click('[data-bubble="project:site"] .tap');
  await until(() => page.look('document.querySelectorAll(".threads path").length === 2'), 'two lines', 3000);
  assert.equal(await page.look('Boolean(document.querySelector(".pop, .menu"))'), false, 'clicks tie and open nothing');
  const saved = await until(async () => (await b.state()).stickies.find((s) => s.text === 'What belongs together?' && s.links.length === 2), 'the saved idea');
  assert.deepEqual(saved.links, ['chat:slots', 'project:site']);
  // Nothing covers the window where it is sent.
  await click('.bub.mine .pri');
  await until(() => page.look('document.querySelectorAll(".dialog .choice").length === 2'), 'the send window', 2000);
  assert.equal(await page.look('[...document.querySelectorAll(".dialog .choice, .dialog #idea-text")].every((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })'), true);
  await page.look('location.reload()');
  await until(() => page.look('document.querySelector(".bub.mine p")?.textContent === "What belongs together?"'), 'the idea after a reload', 5000);
  assert.equal(await page.look('document.querySelectorAll(".threads path").length'), 0);
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('what you click blows up in its place, the others make room and come back', { skip }, async () => {
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const click = (selector) => page.look(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const is = (expression, what, ms = 4000) => until(() => page.look(expression), what, ms);
  const key = (name) => page.look(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(name)}, bubbles: true }))`);
  const still = () => is('!document.querySelector(".world-of.moving")', 'nothing moves any more', 6000);
  const at = (id) => page.look(`(() => { const r = document.querySelector('[data-bubble="${id}"]').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
  const clash = () => page.look('(() => { const r = [...document.querySelectorAll(".bub")].map((e) => e.getBoundingClientRect()); return r.some((a, i) => r.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); })()');
  await is('document.querySelectorAll(".bub.chat").length === 5 && document.querySelectorAll(".bub.root").length === 2', 'the chats');
  await still();
  assert.equal(await clash(), false, 'no bubble lies on another one');
  assert.equal(await page.look('Number(document.querySelector("canvas[data-running]").dataset.running) > 0'), true, 'colour flows to the chat that works');
  // Where everybody is, without the one that is blown up.
  const places = () => page.look('JSON.stringify([...document.querySelectorAll(".bub")].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.bubble, Math.round(r.x), Math.round(r.y)]; }))');
  const covered = (id) => page.look(`(() => { const p = document.querySelector('.pop').getBoundingClientRect(); return [...document.querySelectorAll('.bub')].filter((e) => { const r = e.getBoundingClientRect(); return e.dataset.bubble !== '${id}' && r.left < p.right - 1 && p.left < r.right - 1 && r.top < p.bottom - 1 && p.top < r.bottom - 1; }).map((e) => e.dataset.bubble).join(); })()`);
  // Looking at a finished chat marks it as seen, so the picture at rest is taken with a chat that asks.
  const rest = await places();
  await click('[data-bubble="banners"] .tap');
  await is('document.querySelector(".pop.chat h2")?.textContent.length > 0', 'the chat blown up');
  await still();
  assert.equal(await page.look('location.hash.startsWith("#/studio")'), true, 'still in the studio');
  assert.equal(await covered('banners'), '', 'the others made room');
  assert.notEqual(await places(), rest);
  await key('Escape');
  await is('!document.querySelector(".pop")', 'the map as before');
  await still();
  assert.equal(await places(), rest, 'everybody is back');
  // So does a result, and a project.
  await click('.bub .th');
  await is('Boolean(document.querySelector(".pop.result .stage"))', 'the result blown up');
  await key('Escape');
  await is('!document.querySelector(".pop")', 'the map again');
  await click('[data-bubble="project:site"] .tap');
  await is('document.querySelectorAll(".pop.sheet .one-chat").length > 0', 'everybody in the project');
  await key('Escape');
  await is('!document.querySelector(".pop")', 'the map again');
  await still();
  // Moving a bubble moves it for good, and does not open it.
  const [x, y] = await at('banners');
  await page.look(`(() => { const el = document.querySelector('[data-bubble="banners"] .tap'); const go = (type, dx, dy) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: ${x} + dx, clientY: ${y} + dy })); Element.prototype.setPointerCapture = () => {}; go('pointerdown', 0, 0); for (let i = 1; i <= 8; i++) go('pointermove', i * 5, i * 20); go('pointerup', 40, 160); el.click(); })()`);
  await still();
  const moved = await at('banners');
  assert.ok(moved[1] - y > 100, `it moved down: ${y} to ${moved[1]}`);
  assert.equal(await page.look('Boolean(document.querySelector(".pop"))'), false, 'letting go is not a click');
  await page.look('location.reload()');
  await is('document.querySelectorAll(".bub.chat").length === 5', 'the map after a reload', 6000);
  await still();
  assert.equal(await page.look('Boolean(JSON.parse(localStorage.getItem("board-pins")).studio.banners)'), true, 'it is still where you put it');
  await page.look('[...document.querySelectorAll(".tools-of button")].find((e) => e.textContent === "Tidy").click()');
  await is('!JSON.parse(localStorage.getItem("board-pins")).studio.banners', 'its own place again');
  await still();
  // Resting on a chat shows what you can do with it. A corner makes it larger.
  await page.look(`window.mouse = (sel, type, x, y) => document.querySelector(sel).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' || window.down ? 1 : 0, clientX: x, clientY: y })); 1`);
  const inside = await page.look(`(() => { const r = document.querySelector('[data-bubble="prices"] .skin').getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2, r.width, r.height]; })()`);
  await page.look(`mouse('[data-bubble="prices"] .tap', 'pointermove', ${inside[0]}, ${inside[1]})`);
  assert.equal(await page.look('Boolean(document.querySelector(".acts-on"))'), false, 'not right away');
  await is('Boolean(document.querySelector(\'[data-bubble="prices"] .acts-on\'))', 'the actions');
  const press = (name) => page.look(`[...document.querySelectorAll(".acts-on button")].find((e) => e.textContent === ${JSON.stringify(name)}).click()`);
  assert.match(await page.look('document.querySelector(".acts-on").textContent'), /^Sample Model, High/, 'which model it is');
  await press('Pin');
  await is('document.querySelector(\'[data-bubble="prices"]\').classList.contains("pinned")', 'the pinned chat');
  await press('Unpin');
  await is('!document.querySelector(\'[data-bubble="prices"]\').classList.contains("pinned")', 'it without its pin');
  await press('Snooze');
  await is('document.querySelectorAll(".menu button").length >= 5', 'the times to snooze');
  await key('Escape');
  await page.look('document.querySelector(".veil")?.click()');
  await still();
  const corner = await page.look(`(() => { const e = document.querySelector('[data-bubble="prices"] .corner'); const r = document.querySelector('[data-bubble="prices"] .skin').getBoundingClientRect(); const left = e.classList.contains('left'); return [left ? r.x + 3 : r.right - 3, r.bottom - 3, left ? -1 : 1]; })()`);
  await page.look(`(() => { const el = '[data-bubble="prices"] .tap'; mouse(el, 'pointerdown', ${corner[0]}, ${corner[1]}); window.down = true; for (let i = 1; i <= 8; i++) mouse(el, 'pointermove', ${corner[0]} + ${corner[2]} * i * 20, ${corner[1]} + i * 20); window.down = false; mouse(el, 'pointerup', ${corner[0] + corner[2] * 160}, ${corner[1] + 160}); document.querySelector(el).click(); })()`);
  await still();
  const [w, h] = await page.look('JSON.parse(localStorage.getItem("board-sizes")).prices');
  assert.ok(w > inside[2] + 60 && h > inside[3] + 60, `it is larger: ${inside[2]}x${inside[3]} to ${w}x${h}`);
  assert.equal(await page.look(`document.querySelector('[data-bubble="prices"] .skin').offsetWidth`), w);
  assert.equal(await page.look('Boolean(document.querySelector(".pop"))'), false, 'pulling is not a click');
  await page.look('document.querySelector(\'[data-bubble="prices"] .tap\').click()');
  await is('Boolean(document.querySelector(".pop"))', 'it blown up');
  await still();
  assert.equal(await covered('prices'), '', 'the others made room');
  await key('Escape');
  await is('!document.querySelector(".pop")', 'the map again');
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('the studio: the conductor in the middle, a light for work that goes out, and a chat for a topic only when you say so', { skip }, async () => {
  await b.act('studio.seat', { seat: 'conductor', chat: 'banners' });
  const n = b.t3.commands.filter((c) => c.tag === 'orchestration.launchThread' || c.type === 'message.dispatch').length;
  const sent = () => b.t3.commands.filter((c) => c.tag === 'orchestration.launchThread' || c.type === 'message.dispatch').slice(n);
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const click = (selector) => page.look(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const is = (expression, what, ms = 5000) => until(() => page.look(expression), what, ms);
  const key = (name) => page.look(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(name)}, bubbles: true }))`);
  const still = () => is('!document.querySelector(".world-of.moving")', 'nothing moves any more', 6000);
  const middle = () => page.look('(() => { const a = document.querySelector(".bub.lead").getBoundingClientRect(), s = document.querySelector(".sea").getBoundingClientRect(); return Math.round(a.x + a.width / 2 - s.x - s.width / 2); })()');
  await is('document.querySelector(".bub.lead .cast .disc") && document.querySelectorAll(".bub.seat").length === 5', 'the conductor and five free seats');
  await still();
  assert.ok(Math.abs(await middle()) <= 1, 'in the middle of the window');
  assert.equal(await page.look('document.querySelectorAll(\'[data-bubble="banners"]\').length'), 1, 'it is not in its project as well');
  assert.equal(await page.look('(() => { const r = [...document.querySelectorAll(".bub")].map((e) => e.getBoundingClientRect()); return r.some((a, i) => r.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); })()'), false, 'no bubble lies on another one');

  // Work goes from the conductor to a chat: the figure in the middle hands it out, and then it arrives.
  const doing = (text) => `document.querySelector(".bub.lead .who").textContent.includes(${JSON.stringify(text)})`;
  const at = new Date().toISOString();
  const talk = b.talks.prices.projection;
  talk.messages.push({ id: 'prices-9', role: 'user', text: 'Add the winter prices', createdBy: 'agent', senderThreadId: 'banners', attachments: [] });
  talk.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'prices-9', runId: 'prices-9', completedAt: at } });
  b.t3.update('prices', { itemCount: 9, latestUserMessageAt: at, status: 'running', activityRunStatus: 'running', latestRunId: 'prices-9', latestRunStartedAt: at, latestRunCompletedAt: null });
  await is(doing('hands out 1'), 'it hands out one thing', 8000);
  await is('Boolean(document.querySelector(\'[data-bubble="prices"] .arrived\'))', 'the work arriving', 8000);
  await is('!document.querySelector(".arrived")', 'the end of it');
  await is(`!${doing('hands out')}`, 'the conductor at rest again');
  // For as long as they work on it, it keeps running there, all the way from the middle.
  const flows = (id) => page.look(`import('/js/studio.js').then(async (m) => { const { data } = await import('/js/data.js'); return m.onWorkOf(m.seated().lead, data.chats.get(${JSON.stringify(id)})); })`);
  const grains = '(() => { const c = document.querySelector(".tubes.air"); const r = document.querySelector(".bub.lead").getBoundingClientRect(), s = c.getBoundingClientRect(); const k = c.width / s.width; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; const [x, y, far] = [(r.x + r.width / 2 - s.x) * k, (r.y + r.height / 2 - s.y) * k, r.width * 0.72 * k]; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { const p = (i - 3) / 4; if (Math.hypot((p % c.width) - x, Math.floor(p / c.width) - y) > far) n++; } return n; })()';
  assert.equal(await flows('prices'), true, 'it knows whose work it is');
  await is(`${grains} > 10`, 'sand on its way', 6000);

  // While you read a chat nothing runs behind it. It waits until that is closed.
  await page.look('document.querySelector(".bub.lead .tap").click()');
  await is('Boolean(document.querySelector(".pop.chat"))', 'the chat of the conductor');
  const then = new Date().toISOString();
  const other = b.talks.read.projection;
  other.messages.push({ id: 'read-9', role: 'user', text: 'Check the footer once more', createdBy: 'agent', senderThreadId: 'prices', attachments: [] });
  other.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'read-9', runId: 'read-9', completedAt: then } });
  talk.messages.push({ id: 'prices-10', role: 'user', text: 'And the spring prices', createdBy: 'agent', senderThreadId: 'banners', attachments: [] });
  talk.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'prices-10', runId: 'prices-9', completedAt: then } });
  b.t3.update('read', { itemCount: 9, latestUserMessageAt: then, status: 'running', activityRunStatus: 'running', latestRunId: 'read-9', latestRunStartedAt: then, latestRunCompletedAt: null });
  b.t3.update('prices', { itemCount: 10, latestUserMessageAt: then });
  await until(() => flows('read'), 'work that came through another chat', 8000);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(await page.look(doing('hands out')), false, 'not behind what you read');
  await key('Escape');
  await is(doing('hands out 1'), 'now it hands it out', 6000);
  await is(`!${doing('hands out')}`, 'the end of that', 8000);
  const { status, activityRunStatus, latestRunCompletedAt } = b.t3.thread('slots'); // the third one on its work, since before all this
  for (const id of ['read', 'prices', 'slots']) b.t3.update(id, { itemCount: 11, status: 'completed', activityRunStatus: null, latestRunCompletedAt: new Date().toISOString() });
  await is(`${grains} === 0`, 'nothing on its way when nobody works', 20000);
  b.t3.update('slots', { itemCount: 12, status, activityRunStatus, latestRunCompletedAt });

  // Sand, and nothing to choose.
  const paints = '(() => { const c = document.querySelector(".tubes.air"); return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v) => v); })()';
  assert.equal(await page.look(paints), true, 'the sand is there');

  // The naughty mode: the sand turns into somebody in a suit, and back. Music only plays when you ask for it.
  const shown = 'getComputedStyle(document.querySelector(".cast .top > svg")).visibility === "visible"';
  const large = 'Boolean(document.querySelector(".bub.lead.dancing"))';
  const wild = () => click('.wild');
  const music = (name) => page.look(`[...document.querySelectorAll(".sounds button")].find((e) => e.textContent === ${JSON.stringify(name)}).click()`);
  assert.equal(await page.look(shown), false, 'nobody is there yet');
  assert.equal(await page.look('Boolean(document.querySelector(".sounds"))'), false, 'no music without him');
  for (const round of ['once', 'twice']) {
    await wild();
    await is(shown, `the sand turns into him ${round}`);
    assert.equal(await page.look('document.querySelector(".sounds [aria-pressed=true]").textContent'), 'Off', 'it is quiet');
    await music('Beat');
    await is(large, 'all of him, with music', 15000);
    await is('import("/js/music.js").then((m) => m.pulse().on)', 'a beat', 8000);
    await music('Off');
    await is(`!(${large})`, 'half of him without', 8000);
    await wild();
    await is(`!(${shown})`, 'sand as it was', 8000);
    assert.equal(await page.look('Boolean(document.querySelector(".sounds"))'), false, 'no music without him');
  }
  await is(`!${doing('When I need you')} && !${doing('gets')} && !${doing('hands')} && !${doing('thinking')}`, 'the end of all of it', 20000);
  assert.deepEqual(sent(), [], 'nobody was told anything');

  // A topic gets a chat you already have.
  await click('[data-bubble="seat:tech"] .plus');
  await is('document.querySelector(".seat-of textarea")?.value.startsWith("You are the tech chat.")', 'its first message, to read and change');
  await page.look('document.querySelectorAll(".seat-of .seg button")[1].click()');
  await is('document.querySelectorAll(".seat-of .hit").length > 2', 'the chats you have');
  await page.look('[...document.querySelectorAll(".seat-of .hit")].find((e) => e.textContent.includes("Check the footer")).click()');
  await is('document.querySelectorAll(".bub.seat").length === 4 && document.querySelector(\'[data-bubble="read"].seated\')', 'the chat in its seat');
  assert.deepEqual(sent(), [], 'nobody was started or told anything');
  assert.equal(await page.look('document.body.textContent.includes("Tell the conductor")'), false);
  // A new one. Nothing starts before you say so.
  await click('[data-bubble="seat:money"] .plus');
  await is('Boolean(document.querySelector(".seat-of textarea")?.value)', 'the dialog');
  await page.look('(() => { const box = document.querySelector(".seat-of textarea"); box.value += "\\nAnd be brief."; box.dispatchEvent(new Event("input", { bubbles: true })); })()');
  assert.deepEqual(sent(), []);
  await page.look('document.querySelector(".seat-of footer .btn").click()');
  await until(() => sent().length === 1, 'the new chat');
  await is('document.querySelectorAll(".bub.seat").length === 3', 'the second chat in a seat', 8000);
  assert.equal(sent()[0].initialMessage.text, 'You are the money chat. Keep your list.\nAnd be brief.');

  for (const seat of ['conductor', 'tech', 'money']) await b.act('studio.seat', { seat, chat: null });
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('five topics with their lists: how much is open, who waits, and a new line without a reload', { skip }, async () => {
  const file = (name) => path.join(b.conductor, 'lists', `${name}.md`);
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const click = (selector) => page.look(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const is = (expression, what, ms = 6000) => until(() => page.look(expression), what, ms);
  const text = (selector) => page.look(`document.querySelector(${JSON.stringify(selector)})?.textContent.replace(/\\s+/g, ' ').trim()`);
  const seat = (topic) => `[data-bubble="seat:${topic}"]`;
  const still = () => is('!document.querySelector(".world-of.moving")', 'nothing moves any more');
  await is(`document.querySelector('${seat('tech')} .mark')`.concat(' !== null'), 'the numbers');
  const marks = () => page.look(`JSON.stringify(['tech', 'design', 'money', 'marketing', 'ideas'].map((t) => { const m = document.querySelector('[data-bubble="seat:' + t + '"] .mark'); return m ? m.textContent + (m.querySelector('i') ? '!' : '') : ''; }))`);
  assert.deepEqual(JSON.parse(await marks()), ['1!', '1', '2!', '', ''], 'what is open, and whether one waits for you');
  // All five are equal, and they stand around the middle without touching anybody.
  await still();
  assert.equal(await page.look('(() => { const r = [...document.querySelectorAll(".bub")].map((e) => e.getBoundingClientRect()); return r.some((a, i) => r.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); })()'), false, 'no bubble lies on another one');
  assert.equal(await page.look('new Set([...document.querySelectorAll(".bub.seat:not(.lead) .skin")].map((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.fontSize, s.boxShadow].join(); })).size'), 1, 'they look the same');

  // Above the conductor: what waits for you, from all lists, the earliest day first.
  const yours = () => page.look('JSON.stringify([...document.querySelectorAll(".bub.foryou p .cut")].map((e) => e.textContent))');
  assert.deepEqual(JSON.parse(await yours()), ['renew the certificate', 'say yes to the yearly plan', 'one day without meetings']);
  fs.writeFileSync(file('ideas'), `${LISTS.ideas}${[1, 2, 3].map((n) => `- [open] general | idea ${n} | needs: owner | by: ${n === 3 ? '2 Jan 2099' : '-'} | 1 Jan 2099, x`).join('\n')}\n`);
  await is('document.querySelectorAll(".bub.foryou p").length === 5', 'five at most');
  assert.equal(JSON.parse(await yours())[0], 'idea 3', 'the earliest one is on top, and no reload was needed');
  assert.match(await text('.bub.foryou'), /For you ?6.*1 more$/);
  await click('.bub.foryou .tap');
  await is('document.querySelectorAll(".pop .entry").length === 6', 'all of them');
  assert.match(await text('.pop .entry:nth-of-type(2)'), /^Studio site renew the certificate ?10 Jan 2099|^Studio site renew the certificate ?by 10 Jan 2099 · needs you: one click · Tech · 1 Jan 2099, Price list/);
  await click('.pop header .ghost');
  await is('!document.querySelector(".pop")', 'the map again');

  // A whole list, without any chat: yours first, done folded away, and nothing in it is more than text.
  fs.writeFileSync(file('tech'), `${LISTS.tech}<img src=x onerror="window.hurt = 1"> a line of its own\n- [open] general | <b>bold</b> words | needs: nobody | by: - | 1 Jan 2099, x\n`);
  await is(`document.querySelector('${seat('tech')} .mark').textContent === '2'`, 'the new number');
  await click(`${seat('tech')} .tap`);
  await is('document.querySelectorAll(".pop .entries").length === 5', 'its parts');
  assert.equal(await page.look('[...document.querySelectorAll(".pop .entries > .label")].map((e) => e.textContent).join()'), 'For you,Open,Being done,Written in another way,Done1');
  assert.equal(await page.look('document.querySelector(".pop details").open'), false);
  assert.match(await text('.pop .odd'), /^<img src=x onerror="window\.hurt = 1"> a line of its own$/);
  assert.equal(await page.look('window.hurt === undefined && !document.querySelector(".pop .lists img, .pop .lists p b:not(.of-project)")'), true, 'it is not part of the page');
  const colored = await page.look('(() => { const name = document.querySelector(".pop .of-project"); return [name.textContent, name.style.getPropertyValue("--c") === document.querySelector(\'[data-bubble="project:site"]\').style.getPropertyValue("--c")].join(); })()');
  assert.equal(colored, 'Studio site,true', 'a project has its own colour');
  // A link to a chat opens that chat, here.
  await page.look('[...document.querySelectorAll(".pop .to-chat")].find((e) => e.textContent === "Free slots").click()');
  await is('document.querySelector(".pop.chat .room-head h2")?.textContent === "Show free slots" && document.querySelectorAll(".pop").length === 1', 'the chat');
  await click('.pop .ghost[aria-label="Close"]');
  await is('!document.querySelector(".pop")', 'the map again');

  // With a chat in the seat you get both.
  await b.act('studio.seat', { seat: 'tech', chat: 'read' });
  await is('document.querySelector(\'[data-bubble="read"].seated .mark\')?.textContent === "2"', 'the number stays');
  await click('[data-bubble="read"] .tap');
  await is('document.querySelectorAll(".pop.chat .beside .entries").length === 5 && Boolean(document.querySelector(".pop.chat #reply-box"))', 'the chat with its list');
  await click('.pop .ghost[aria-label="Close"]');
  await b.act('studio.seat', { seat: 'tech', chat: null });

  // A list and a first message that are gone say so, and nothing older takes their place.
  const prompt = path.join(b.conductor, 'prompts', 'tech.md');
  fs.renameSync(file('tech'), `${file('tech')}.away`);
  fs.renameSync(prompt, `${prompt}.away`);
  await is(`document.querySelector('${seat('tech')} .mark.lost')`.concat(' !== null'), 'the sign');
  await is('/list can not be read/.test(document.querySelector(".bub.foryou footer")?.textContent)', 'the words above the conductor');
  await click(`${seat('tech')} .tap`);
  await is(`document.querySelector(".pop .lost-list")?.textContent.includes(${JSON.stringify(file('tech'))})`, 'which file it is');
  await page.look('[...document.querySelectorAll(".pop button")].find((e) => e.textContent === "Start a chat").click()');
  await is(`document.querySelector(".seat-of .problem")?.textContent === ${JSON.stringify(`The first message is missing: ${prompt}`)}`, 'what is wrong');
  assert.deepEqual(JSON.parse(await page.look('JSON.stringify([document.querySelector(".seat-of textarea").value, document.querySelector(".seat-of footer .btn").disabled])')), ['', true]);
  fs.renameSync(`${prompt}.away`, prompt);
  fs.writeFileSync(file('tech'), LISTS.tech);
  fs.rmSync(`${file('tech')}.away`);
  fs.writeFileSync(file('ideas'), LISTS.ideas);
  await is(`document.querySelector('${seat('tech')} .mark').textContent === '1'`, 'everything as it was');
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('the five topics on a phone', { skip }, async () => {
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`, [390, 844]);
  const is = (expression, what, ms = 6000) => until(() => page.look(expression), what, ms);
  await is('document.querySelectorAll(".bub.seat:not(.lead) .mark").length === 3 && document.querySelectorAll(".bub.foryou p").length === 3', 'the topics and what waits');
  await is('!document.querySelector(".world-of.moving")', 'nothing moves any more');
  const at = JSON.parse(await page.look('JSON.stringify(["conductor", "you", "tech", "design", "money", "marketing", "ideas"].map((t) => { const r = document.querySelector(`[data-bubble="seat:${t}"]`).getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom].map(Math.round); }))'));
  assert.ok(at.every(([l, r]) => l >= 0 && r <= 390), `inside the window: ${JSON.stringify(at)}`);
  assert.ok(at[0][3] <= at[1][2] && at.slice(2).every((s) => s[2] >= at[1][3]), 'the conductor, then what waits for you, then the topics');
  assert.equal(at.some((a, i) => at.slice(i + 1).some((c) => a[0] < c[1] - 1 && c[0] < a[1] - 1 && a[2] < c[3] - 1 && c[2] < a[3] - 1)), false, 'nobody lies on anybody');
  assert.equal(await page.look('[...document.querySelectorAll(".bub.seat .plus")].every((e) => { const r = e.getBoundingClientRect(); return r.width >= 39.5 && r.height >= 39.5; })'), true, '"+" is large enough for a thumb');
  await page.look('document.querySelector(\'[data-bubble="seat:money"] .tap\').click()');
  await is('document.querySelector(".pop")?.getBoundingClientRect().width === 390 && document.querySelectorAll(".pop .entry").length === 2', 'the whole list, as wide as the phone');
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('at a glance: who waits, who is ready, how much of the plans is used, and seen with one click', { skip }, async () => {
  const at = new Date().toISOString();
  b.t3.update('long', { status: 'completed', activityRunStatus: null, latestRunStartedAt: at, latestRunCompletedAt: new Date(Date.now() + 1000).toISOString(), lastVisitedAt: null });
  b.t3.providers([{ driver: 'claudeAgent', instanceId: 'c', displayName: 'Claude', enabled: true, usageLimits: { checkedAt: at, windows: [{ kind: 'weekly', label: 'Weekly', usedPercent: 93, resetsAt: new Date(Date.now() + 36e5).toISOString() }, { kind: 'session', label: 'Session', windowDurationMins: 300, usedPercent: 12 }] } }]);
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const is = (expression, what, ms = 5000) => until(() => page.look(expression), what, ms);
  await is('Boolean(document.querySelector(\'[data-bubble="long"].ready\'))', 'a ready chat', 8000);
  const ready = () => page.look('Number(document.querySelector(".glance .ready b")?.textContent ?? 0)');
  const n = await ready();
  assert.ok(n >= 1);
  await page.look('document.querySelector(".glance .ready").click()');
  await is('[...document.querySelectorAll(".bub.chat")].every((e) => e.classList.contains("pale") !== e.classList.contains("ready"))', 'only the ready ones');
  await page.look('document.querySelector(".glance .ready").click()');
  await is('!document.querySelector(".bub.chat.pale")', 'everybody again');
  assert.match(await page.look('document.querySelector(".plans > button").getAttribute("aria-label")'), /Claude 93%/);
  assert.equal(await page.look('Boolean(document.querySelector(".plans > button .used.full"))'), true, 'nearly used up');
  assert.match(await page.look('document.querySelector(".plan-list").textContent'), /Week93%resets .*5 hours12%/);
  await is('!document.querySelector(".world-of.moving")', 'nothing moves any more', 6000);
  await page.look('(() => { const e = document.querySelector(\'[data-bubble="long"] .tap\'); const r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 1, pointerType: "mouse", button: -1, buttons: 0, clientX: r.x + 30, clientY: r.y + r.height / 2 })); })()');
  await is('Boolean(document.querySelector(\'[data-bubble="long"] .acts-on\'))', 'the actions');
  await page.look('[...document.querySelectorAll(".acts-on button")].find((e) => e.textContent === "Seen").click()');
  await is('document.querySelector(\'[data-bubble="long"]\').classList.contains("idle")', 'it is seen, and still there');
  assert.equal(await ready(), n - 1);
  assert.equal(b.t3.commands.at(-1).type, 'thread.visit');
  assert.deepEqual(browser.problems, []);
  await page.close();
});

test('the chats of another machine: there by themselves, marked, read only, and grey while it sleeps', { skip }, async () => {
  const mac = {
    id: 'mac-environment', label: "Anna's MacBook Air", up: true, urls: ['https://a1.t3coderelay.com'], platform: { os: 'darwin', arch: 'arm64', machine: 'laptop' }, machine: { pressure: {}, cpuUsedPercent: 12, memoryAvailableGb: 4, memoryTotalGb: 16, diskFreeGb: 200 }, projects: [{ id: 'p1', title: 'Studio site', workspaceRoot: '/w', archivedAt: null }, { id: 'p2', title: 'Garden plan', workspaceRoot: '/g', archivedAt: null }],
    chats: { fonts: farChat('p1', 'Choose the fonts', { id: 'fonts', answer: 'Two pairs fit.\n\nWhich one do you want?' }), beds: farChat('p2', 'Plan the beds', { id: 'beds', running: true, answer: 'Measuring.' }) },
  };
  const page = await browser.open(`${b.base}/?key=${b.key}#/studio`);
  const phone = await browser.open(`${b.base}/?key=${b.key}#/studio`, [390, 844]);
  const is = (expression, what, on = page, ms = 6000) => until(() => on.look(expression), what, ms);
  const far = (id) => `[data-bubble="mac-environment~${id}"]`;
  await is('document.querySelectorAll(".studio .bub.root").length === 2', 'the projects');
  assert.equal(await page.look('document.querySelectorAll(".where-of").length'), 0, 'one machine: no marks');
  for (const on of [page, phone]) assert.equal(await on.look('document.querySelector(".devices").textContent.trim()'), '1 device');
  const waiting = await page.look('Number(document.querySelector(".glance .needs b")?.textContent ?? 0)');

  // Linked while the board is open.
  b.t3.state.peers.push(mac);
  await is(`document.querySelector('${far('fonts')}')?.classList.contains('needs') && document.querySelector('${far('beds')}')?.classList.contains('running')`, 'the chats');
  for (const on of [page, phone]) await is('document.querySelector(".devices").textContent.trim() === "2 devices"', 'it to be counted', on);
  assert.equal(await page.look('document.querySelectorAll(".studio .bub.root").length'), 3, 'one bubble for the project that is on both, one for the other');
  assert.deepEqual(JSON.parse(await page.look('JSON.stringify([...document.querySelectorAll(".bub .where-of")].map((e) => e.textContent))')), ['MacBook Air', 'MacBook Air']);
  await is(`Number(document.querySelector(".glance .needs b").textContent) === ${waiting + 1}`, 'it is counted');

  // The corner grows up into the list, and everything in it can be reached.
  for (const on of [page, phone]) {
    await on.look('document.querySelector(".devices .line-of").click()');
    await is('document.querySelectorAll(".devices .device").length === 2 && !document.querySelector(".devices").getAnimations().length', 'the list', on);
    assert.deepEqual(JSON.parse(await on.look('JSON.stringify([...document.querySelectorAll(".devices .device .tx")].map((e) => e.textContent.trim()))')), ['This serverConnected · test-server', 'MacBook AirConnected']);
    assert.equal(await on.look('document.querySelectorAll(".devices .device:last-child .drawn circle").length'), 2, 'its chats are drawn on it');
    await on.look('document.querySelector(".devices .device:last-child .top").click()');
    await is('document.querySelector(".devices .device.open .meters") && !document.querySelector(".devices").getAnimations({ subtree: true }).some((a) => a instanceof CSSTransition)', 'how busy it is', on);
    assert.match(await on.look('document.querySelector(".devices .device.open .inside").textContent'), /1.waiting.for.you, 1.working.*Processor12%.*Memory75%.*Disk200 GB free.*Comes in through T3 Connect/s);
    assert.equal(await on.look('(() => { const r = document.querySelector(".devices").getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...document.querySelectorAll(".devices .device .top, .devices .foot-of button, .devices .device.open .btn")].every((e) => { const q = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); }); })()'), true, 'nothing lies on it');
  }
  await page.look('document.querySelector(".devices .device.open .btn").click()');
  await is(`document.querySelector('[data-bubble="banners"]').classList.contains('pale') && !document.querySelector('${far('fonts')}').classList.contains('pale')`, 'only its chats');
  for (const on of [page, phone]) {
    await on.look('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))');
    await is('!document.querySelector(".devices .device")', 'the list to fold away', on);
  }
  assert.match(await page.look('document.querySelector(".devices").textContent'), /Only MacBook Air/);
  await page.look('document.querySelector(".devices .line-of").click()');
  await is('!document.querySelector(".bub.chat.pale") && /2 devices/.test(document.querySelector(".devices").textContent)', 'everybody again');

  // It can be read, and the way to answer leads to the right chat on the right machine.
  for (const on of [page, phone]) {
    await is(`Boolean(document.querySelector('${far('fonts')} .tap'))`, 'the chat', on);
    await on.look(`document.querySelector('${far('fonts')} .tap').click()`);
    await is('/Two pairs fit/.test(document.querySelector(".pop")?.textContent)', 'the chat itself', on);
    assert.equal(await on.look('document.querySelectorAll(".pop textarea").length'), 0, 'nowhere to write');
    assert.match(await on.look('document.querySelector(".pop .far").textContent'), /This chat runs on MacBook Air.*answer it in the T3 app/);
    assert.equal(await on.look('document.querySelector(".pop .far a").getAttribute("href")'), 't3code://threads/mac-environment/fonts');
  }
  await page.look('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  await is('!document.querySelector(".pop")', 'the map');

  mac.up = false;
  await is(`document.querySelector('${far('beds')}')?.classList.contains('away') && !document.querySelector('${far('beds')}').classList.contains('running')`, 'it to be grey');
  assert.match(await page.look(`document.querySelector('${far('fonts')} .where-of').textContent`), /^MacBook Air\s*last seen .*\d/);
  await is('/does not answer right now/.test(document.querySelector(".pop .far")?.textContent)', 'the open chat to say so', phone);
  await is('/1 of 2 connected/.test(document.querySelector(".devices").textContent)', 'the corner to say so');
  await page.look('document.querySelector(".devices .line-of").click()');
  await is('/Not connected · seen just now.*Asleep, switched off or offline.*You see its 2 chats as they were then/s.test(document.querySelector(".devices .device.open")?.textContent)', 'what brings it back');
  assert.equal(await phone.look('document.documentElement.scrollWidth <= innerWidth'), true);
  await page.look('location.hash = "#/columns"');
  await is('[...document.querySelectorAll(".card.away")].some((e) => /Choose the fonts/.test(e.textContent))', 'it grey in the columns too');
  await page.look('location.hash = "#/review/mac-environment~fonts"');
  await is('/Files it makes stay on MacBook Air/.test(document.querySelector(".stage")?.textContent)', 'why there is nothing to review');
  await b.act('settings', { machines: false });
  await is('!/Choose the fonts/.test(document.body.textContent)', 'them to be gone');
  assert.deepEqual(browser.problems, []);
  b.t3.state.peers.length = 0;
  await page.close();
  await phone.close();
});
