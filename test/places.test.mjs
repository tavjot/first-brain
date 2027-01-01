// Where chats stand: a chat keeps its place, whatever happens to it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settle } from '../lib/places.mjs';

const chat = (id, project, state = 'ready', more = {}) => ({ id, project, state, folder: null, made: `2026-01-${id.padStart(2, '0')}`, at: '2026-02-01', ...more });
const none = { order: [], slots: {} };
const projects = ['a', 'b'];

test('the busiest project comes first, folder by folder, then by age', () => {
  const chats = [chat('4', 'a'), chat('9', 'b'), chat('3', 'b', 'needs', { folder: 'f2' }), chat('2', 'b', 'running'), chat('8', 'b', 'ready', { folder: 'f1' }), chat('1', 'b', 'idle'), chat('5', 'b', 'done')];
  const wall = settle(none, { projects, chats, folders: [{ id: 'f1' }, { id: 'f2' }] });
  assert.deepEqual(wall, { order: ['b', 'a'], slots: { b: ['8', '3', '2', '9'], a: ['4'] } });
});

test('a chat keeps its place through every state, and done leaves it free', () => {
  const at = (states) => ({ projects: ['a'], folders: [], chats: ['1', '2', '3'].map((id, i) => chat(id, 'a', states[i])) });
  const first = settle(none, at(['ready', 'needs', 'running']));
  for (const states of [['needs', 'running', 'ready'], ['idle', 'ready', 'idle']]) assert.deepEqual(settle(first, at(states)), first);
  const done = settle(first, at(['ready', 'done', 'running']));
  assert.deepEqual(done.slots.a, ['1', null, '3']);
  // The next new chat takes the free place.
  const next = at(['ready', 'done', 'running']);
  next.chats.push(chat('7', 'a', 'running'));
  assert.deepEqual(settle(done, next).slots.a, ['1', '7', '3']);
});

test('without a free place the chat that was quiet the longest makes room', () => {
  const wall = { order: ['a'], slots: { a: ['1', '2', '3'] } };
  const chats = [chat('1', 'a', 'idle', { at: '2026-01-20' }), chat('2', 'a', 'idle', { at: '2026-01-10' }), chat('3', 'a', 'needs'), chat('4', 'a', 'running')];
  assert.deepEqual(settle(wall, { projects: ['a'], chats, folders: [] }).slots.a, ['1', '4', '3']);
  // Only when all are busy does the project grow.
  const busy = chats.map((c) => ({ ...c, state: 'ready' }));
  assert.deepEqual(settle(wall, { projects: ['a'], chats: busy, folders: [] }).slots.a, ['1', '2', '3', '4']);
});

test('a project that is gone leaves, a new one comes last', () => {
  const wall = { order: ['x', 'b'], slots: { x: ['1'], b: ['5'] } };
  assert.deepEqual(settle(wall, { projects, folders: [], chats: [chat('5', 'b'), chat('6', 'a')] }), { order: ['b', 'a'], slots: { b: ['5'], a: ['6'] } });
});
