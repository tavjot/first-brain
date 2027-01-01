// T3's own screen at the board's address: what goes through, and what must not.
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { openDoor } from '../lib/door.mjs';

let t3, board, door, seen;
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

before(async () => {
  t3 = http.createServer((req, res) => {
    seen = req.headers;
    if (req.url === '/away') return res.writeHead(302, { location: `http://127.0.0.1:${t3.address().port}/pair` }).end();
    res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" });
    req.pipe(res);
  });
  t3.on('upgrade', (req, socket) => {
    seen = req.headers;
    socket.write('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\n\r\nhello ');
    socket.pipe(socket);
    socket.on('error', () => {});
  });
  const port = await listen(t3);
  door = openDoor({ t3: { origin: `http://127.0.0.1:${port}` }, cookie: 'board', log: () => {} });
  board = http.createServer((req, res) => door.pass(req, res));
  board.on('upgrade', door.join);
  await listen(board);
});
after(() => {
  door.close();
  for (const server of [board, t3]) {
    server.closeAllConnections();
    server.close();
  }
});

const ask = (path, headers = {}, body) =>
  new Promise((resolve, reject) => {
    const req = http.request({ port: board.address().port, host: '127.0.0.1', path, method: body ? 'POST' : 'GET', headers }, async (res) => {
      let text = '';
      for await (const part of res) text += part;
      resolve({ status: res.statusCode, headers: res.headers, text });
    });
    req.on('error', reject);
    req.end(body);
  });
const home = () => `127.0.0.1:${board.address().port}`;
const dial = (origin) =>
  new Promise((resolve) => {
    const socket = net.connect(board.address().port, '127.0.0.1');
    let text = '';
    socket.on('data', (d) => {
      text += d;
      if (/hello $/.test(text)) socket.write('and back');
      if (/and back$/.test(text)) socket.end();
    });
    socket.on('close', () => resolve(text));
    socket.write(`GET /ws HTTP/1.1\r\nhost: ${home()}\r\nconnection: Upgrade\r\nupgrade: websocket\r\n${origin ? `origin: ${origin}\r\n` : ''}\r\n`);
  });

test('T3’s screen comes through, and only the board may show it in a frame', async () => {
  const { status, headers, text } = await ask('/x', { origin: `http://${home()}` }, 'said');
  assert.equal(status, 200);
  assert.equal(text, 'said');
  assert.equal(headers['x-frame-options'], 'SAMEORIGIN');
  assert.match(headers['content-security-policy'], /default-src 'self'; frame-ancestors 'self'/);
  assert.equal(seen.host, `127.0.0.1:${t3.address().port}`);
  assert.equal(seen.origin, `http://127.0.0.1:${t3.address().port}`);
  assert.equal((await ask('/away')).headers.location, '/pair');
});

test('T3 gets its own sign-in, but never the board’s secret', async () => {
  await ask('/x', { cookie: 'board=secret; t3_session=mine' });
  assert.equal(seen.cookie, 't3_session=mine');
  await ask('/x', { cookie: 'board=secret' });
  assert.equal(seen.cookie, undefined);
});

test('another page cannot use your sign-in', async () => {
  seen = null;
  assert.equal((await ask('/x', { origin: 'http://127.0.0.1:9' }, 'x')).status, 403);
  assert.match(await dial('http://127.0.0.1:9'), /^HTTP\/1\.1 403/);
  assert.match(await dial(''), /^HTTP\/1\.1 403/);
  assert.equal(seen, null, 'T3 never heard of it');
});

test('the live channel goes both ways', async () => {
  assert.match(await dial(`http://${home()}`), /^HTTP\/1\.1 101[\s\S]+hello and back$/);
});
