// How the board reads a chat: which files count as results, what is said about them, and what it asks you.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { message, where } from '../lib/compose.mjs';
import { findInText, question, withResultLinks, resultId } from '../lib/results.mjs';
import { isYesNo } from '../public/js/asks.js';
import { parseTable } from '../public/js/csv.js';
import { writeFiles } from './sample.mjs';

let base;
const home = '/home/nobody';
before(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'first-brain-test-'));
  writeFiles(base);
  fs.writeFileSync(path.join(base, 'CLAUDE.md'), '# Rules');
});
after(() => fs.rmSync(base, { recursive: true, force: true }));
const find = (text) => findInText(text, { base, home });

test('links, full paths and Claude artifacts are results', () => {
  assert.deepEqual(find('See [the plan](out/plan.md:12) and [Home](<out/home.html>).').map((r) => [r.kind, r.title]), [['doc', 'The plan'], ['page', 'Home']]);
  assert.deepEqual(find(`Saved at ${base}/out/bold.png.`).map((r) => [r.kind, r.title]), [['image', 'Bold']]);
  assert.deepEqual(find('Open https://claude.ai/artifact/abc123 now').map((r) => r.url), ['https://claude.ai/artifact/abc123']);
});

test('missing files, code, rules and plain mentions of documents are not', () => {
  assert.deepEqual(find('[Gone](out/gone.png) [Rules](CLAUDE.md) [Code](app.js)'), []);
  assert.deepEqual(find(`\`\`\`\n[Bold](out/bold.png)\n\`\`\`\nRead ${base}/out/plan.md`), []);
});

test('what stands next to a link is kept: a line, brackets or table cells', () => {
  assert.deepEqual(find('- **[Bold](out/bold.png)**: big type. One button.')[0].about, [{ text: 'Big type. One button.' }]);
  assert.deepEqual(find('[Bold](out/bold.png) (the loud one)')[0].about, [{ text: 'The loud one' }]);
  const table = '| # | Option | Good | Catch |\n|---|---|---|---|\n| 1 | [Bold](out/bold.png) | Easy to see | ~400 KB |';
  assert.deepEqual(find(table)[0].about, [{ label: 'Good', text: 'Easy to see' }, { label: 'Catch', text: '~400 KB' }]);
});

test('the question at the end counts, not one that was answered above', () => {
  assert.equal(question('I made two.\n\nWhich one do you want?'), 'Which one do you want?');
  assert.equal(question(`Why was it slow? The cache was off.\n\n${'It is fast now.\n'.repeat(40)}`), '');
});

test('links in a message open the result on the board', () => {
  const id = resultId('chat', path.join(base, 'out/bold.png'));
  const text = withResultLinks('[Bold](out/bold.png), [code](out/home.css), [site](https://example.com)', 'chat', { base, home }, new Set([id]));
  assert.equal(text, `[Bold](#r/${id}), **code**, [site](https://example.com)`);
});

test('a note says where it points in words', () => {
  assert.equal(where({ page: 3, x: 0.5, y: 0.5 }, { kind: 'pdf', pages: 8 }), 'page 3, in the middle, 50% from the left and 50% from the top');
  assert.equal(where({ line: 12, quote: 'First the banner' }, { kind: 'doc' }), 'line 12, at “First the banner”');
  assert.equal(where({ cell: 'row 2, size', x: 0.1, y: 0.1 }, { kind: 'table' }), 'row 2, size');
  assert.equal(where({ seconds: 75.2, x: 0.1, y: 0.9 }, { kind: 'video' }), 'at 1:15, bottom left, 10% from the left and 90% from the top');
});

test('a choice alone is a clear message too', () => {
  const results = [{ id: 'a', title: 'Bold', path: '/x/bold.png', run: 1 }, { id: 'b', title: 'Calm', path: '/x/calm.png', run: 1 }];
  assert.equal(message({ notes: [], pick: { result: 'b' }, results }), 'I choose **Calm** (`/x/calm.png`).');
  assert.equal(message({ notes: [], pick: { result: 'a' }, results: results.slice(0, 1) }), '**Bold** (`/x/bold.png`) looks good to me.');
});

test('tables keep commas and line breaks inside quotes', () => {
  assert.deepEqual(parseTable('a;b\n"1;2";"x ""y"""\n'), [['a', 'b'], ['1;2', 'x "y"']]);
  assert.deepEqual(parseTable('a,b\n"line\nbreak",2'), [['a', 'b'], ['line\nbreak', '2']]);
});

test('yes and no are offered only where they are clear', () => {
  const yes = ['May I make the photos smaller on the server? Groups 1 and 3 need your yes.', 'Your call: shall I switch it on? It takes a minute.', 'Shall I push the commit, and change the rule so it stays?', 'Ready to send?', 'May the price start with the person who reads the report? I would say yes.'];
  const not = ['Do we start with Lisbon, or wait until Porto answers too?', 'Which of the six do you want to keep?', 'One question: may testers see all 60, or only the 48 that are safe?', 'What should the second one say?', 'Done. Nothing is open.', 'Shall I send it? And which address?', 'Do you remember when you bought the desk?'];
  assert.deepEqual(yes.filter((t) => !isYesNo(t)), []);
  assert.deepEqual(not.filter(isYesNo), []);
});

test('a long question stays whole', () => {
  const long = `May I go on? ${'It changes one more thing that you should know about. '.repeat(14)}`.trim();
  assert.equal(question(long), long);
});
