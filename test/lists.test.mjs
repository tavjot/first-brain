// The lists of the topic chats: what a line means, what waits for you first, and that the board only ever reads them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { dayIn, readLine, readList } from '../lib/lists.mjs';
import { dueOf, forYou, parts, piecesOf, projectCalled } from '../public/js/lists.js';
import { LISTS, startBoard, until } from './sample.mjs';

let b;
before(async () => {
  b = await startBoard();
  await b.ready();
});
after(() => b.close());

const file = (name) => path.join(b.conductor, 'lists', `${name}.md`);
const list = async (name) => (await b.state()).lists.of[name];

test('a line of a list, in all its parts', () => {
  const link = 't3-thread://v2/env/abc-1';
  assert.deepEqual(readLine('- [open] Harbor Club | say yes | needs: owner | by: 27 Jan | 30 Dec 2026, from you'), { state: 'open', project: 'Harbor Club', what: 'say yes', needs: 'owner', by: '27 Jan', due: '2027-01-27', added: '2026-12-30', from: '30 Dec 2026, from you' });
  assert.deepEqual(readLine(`* [Doing](${link}) north | a | b | needs: nobody | by: - | 1 Jan 2027, x`), { state: 'doing', project: 'north', what: 'a | b', extra: `(${link})`, needs: 'nobody', added: '2027-01-01', from: '1 Jan 2027, x' });
  assert.equal(readLine('- [done 2 Jan] general | a | needs: nobody | by: - | 1 Jan 2027, x').extra, '2 Jan');
});

test('what does not fit stays as it is, as text', () => {
  for (const line of ['a thought', '- [open] only half | a line', '- [maybe] a | b | needs: owner | by: - | today', '<b>bold</b>', '- [open] a | b | owner | - | today', '- [open] | b | needs: owner | by: - | today']) assert.equal(readLine(line).text, line);
  const { items, about } = readList('﻿# Tech (also security)\r\n\r\n- [open] a | b | needs: nobody | by: - | 1 Jan 2027, x\r\nhello\r\n');
  assert.deepEqual([about, items.length, items[1]], ['also security', 2, { text: 'hello' }]);
  assert.deepEqual(readList(''), { items: [] });
  assert.deepEqual([readList('- x\n'.repeat(700)).items.length, readList('- x\n'.repeat(700)).more], [600, 100], 'a very long one says how much is left');
});

test('days the way people write them', () => {
  const day = (words, from = '2026-12-30') => dayIn(words, from);
  assert.deepEqual(['today', 'tomorrow', '27 January', 'Jan 3rd', '5 marketing posts', 'Friday', '2027-02-01', '31 Feb', 'soon'].map((w) => day(w)), ['2026-12-30', '2026-12-31', '2027-01-27', '2027-01-03', null, '2027-01-01', '2027-02-01', null, null]);
  // Nobody writes down when something was added with the year of next winter.
  const added = (words, today) => readLine(`- [open] a | b | needs: owner | by: 2 Jan | ${words}, x`, today);
  assert.deepEqual([added('30 Dec', '2027-01-01').added, added('30 Dec', '2027-01-01').due, added('1 Jan', '2027-01-01').added], ['2026-12-30', '2027-01-02', '2027-01-01']);
  const due = (iso, by = iso) => dueOf({ by, due: iso }, '2027-01-01');
  assert.deepEqual([due('2027-01-01'), due('2027-01-02').short, due('2026-12-31').short, due('2027-03-05').long, due('2027-03-05').now, dueOf({}), dueOf({ by: 'soon' }).short], [{ short: 'today', long: 'today', now: true }, 'tomorrow', 'was due 31 Dec 2026', 'by 5 Mar', false, null, 'soon']);
});

test('what waits for you: with a day first, then the newest, and nothing that is done or put off', () => {
  const line = (state, what, needs, by, added) => `- [${state}] general | ${what} | needs: ${needs} | by: ${by} | ${added} 2027, x\n`;
  const of = {
    money: readList(line('open', 'B', 'Owner, a look', '9 Jan', '1 Jan') + line('open', 'not you', 'nobody', '2 Jan', '1 Jan') + line('open', 'not you either', 'the owner of the shop', '-', '1 Jan')),
    tech: readList(line('doing', 'A', 'owner', '5 Jan', '1 Jan') + line('open', 'D', 'owner', '-', '1 Jan') + line('later', 'put off', 'owner', '-', '1 Jan') + line('done 2 Jan', 'done', 'owner', '-', '1 Jan')),
    decisions: readList(line('open', 'C', 'owner or Sam', '-', '3 Jan')),
    ideas: { lost: 'missing' },
  };
  assert.deepEqual(forYou({ of }).map((i) => i.what + i.topic), ['Atech', 'Bmoney', 'Cdecisions', 'Dtech']);
  assert.deepEqual(forYou(null), []);
  const all = readList(line('open', '1', 'owner', '-', '1 Jan') + line('open', '2', 'nobody', '-', '1 Jan') + line('doing', '3', 'nobody', '-', '1 Jan') + line('later', '4', 'owner', '-', '1 Jan') + line('done', '5', 'nobody', '-', '1 Jan') + 'six\n- [open] seven\n');
  const got = parts(all);
  assert.deepEqual(Object.entries(got).map(([k, v]) => `${k}${v.length}`).join(), 'you1,open1,doing1,odd2,later1,done1');
  assert.equal(Object.values(got).flat().length, all.items.length, 'every line is somewhere, once');
});

test('projects and chats in a text', () => {
  const projects = ['HarborClub', 'north_site', 'Tern OS', 'No project'].map((title) => ({ title }));
  assert.deepEqual(['Harbor Club', 'north', 'Tern OS', 'general', 'Server', ''].map((n) => projectCalled(n, projects)?.title ?? null), ['HarborClub', 'north_site', 'Tern OS', null, null, null]);
  assert.equal(projectCalled('data', [{ title: 'Data one' }, { title: 'Data two' }]), null, 'rather none than the wrong one');
  assert.deepEqual(piecesOf('see chat "Free slots" t3-thread://v2/env/a%201 now'), ['see ', { environment: 'env', chat: 'a 1', name: 'Free slots' }, ' now']);
  assert.deepEqual(piecesOf('[Prices](t3-thread://v2/env/p).'), [{ environment: 'env', chat: 'p', name: 'Prices' }, '.']);
  assert.deepEqual(piecesOf('http://example.com <b>x</b>'), ['http://example.com <b>x</b>']);
});

test('without the folder there are no lists, and that is no fault', async () => {
  const bare = await startBoard({ FIRST_BRAIN_CONDUCTOR: path.join(b.dir, 'nowhere') });
  try {
    await bare.ready();
    const { lists } = await bare.state();
    assert.deepEqual([lists.none, lists.of], [true, {}]);
    assert.equal((await bare.get('/api/prompt/tech').then((r) => r.json())).lost, 'none');
  } finally {
    await bare.close();
  }
});

test('the lists reach the page, a new line within seconds, and one that is gone says so', async () => {
  const { lists } = await b.state();
  assert.equal(lists.folder, b.conductor);
  assert.deepEqual(Object.keys(lists.of).sort(), ['decisions', 'design', 'ideas', 'marketing', 'money', 'tech']);
  assert.deepEqual([lists.of.ideas.items.length, lists.of.money.items.length, lists.of.tech.about], [0, 2, 'also security']);
  fs.appendFileSync(file('ideas'), '- [open] general | a new one | needs: owner | by: - | 1 Jan 2099, x\n');
  await until(async () => (await list('ideas')).items[0]?.what === 'a new one', 'the new line', 5000);
  fs.renameSync(file('money'), `${file('money')}.away`);
  await until(async () => (await list('money')).lost === 'missing', 'the missing list', 5000);
  assert.equal((await list('tech')).items.length, 3, 'the others stay');
  fs.renameSync(`${file('money')}.away`, file('money'));
  await until(async () => (await list('money')).items?.length === 2, 'it is back', 5000);
  fs.writeFileSync(file('ideas'), 'x'.repeat(300e3));
  await until(async () => (await list('ideas')).lost === 'large', 'a file that is far too large', 5000);
  fs.writeFileSync(file('ideas'), LISTS.ideas);
  await until(async () => (await list('ideas')).items?.length === 0, 'an empty list', 5000);
});

test('the first message is read when you want it', async () => {
  const at = path.join(b.conductor, 'prompts', 'design.md');
  const prompt = (topic) => b.get(`/api/prompt/${topic}`);
  assert.equal((await (await prompt('design')).json()).text, 'You are the design chat. Keep your list.');
  fs.writeFileSync(at, 'You are new.\n');
  assert.equal((await (await prompt('design')).json()).text, 'You are new.');
  fs.writeFileSync(at, ' \n');
  assert.deepEqual(await (await prompt('design')).json(), { file: at, lost: 'empty' });
  fs.rmSync(at);
  assert.deepEqual(await (await prompt('design')).json(), { file: at, lost: 'missing' });
  for (const odd of ['conductor', 'king', '..%2F..%2Fdata%2Fkey', '%2e%2e%2flists%2ftech']) assert.equal((await prompt(odd)).status, 404, odd);
  assert.equal((await fetch(`${b.base}/api/prompt/tech`)).status, 401, 'only for you');
});

test('the board writes nothing into that folder', async () => {
  const look = () => fs.readdirSync(b.conductor, { recursive: true }).sort().map((f) => { const s = fs.statSync(path.join(b.conductor, f)); return s.isFile() ? `${f} ${s.size} ${s.mtimeMs}` : f; });
  const was = look();
  await b.act('studio.seat', { seat: 'marketing', chat: 'prices' });
  await b.act('studio.start', { seat: 'ideas', project: 'site', text: 'Hello' });
  await b.act('sticky.add', { text: 'a thought', links: [] });
  await b.stop();
  await b.start();
  await b.ready();
  assert.deepEqual(look(), was);
  assert.doesNotMatch(b.log(), /error/i);
});
