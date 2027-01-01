// The board's own small web server. It only answers this machine (T3 tunnels it to your Mac and
// phone), and only to someone who opened it with the secret link.
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { openDoor } from './door.mjs';
import { WIDTHS } from './media.mjs';
import { BadRequest } from './store.mjs';
import { T3Error } from './t3.mjs';

const COOKIE = 't3board';
const YEAR = 365 * 24 * 3600;
const MAX_BODY = 300e3;
const MAX_TEXT = 2e6;

const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json', map: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4',
  pdf: 'application/pdf', md: 'text/plain; charset=utf-8', markdown: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', tsv: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json',
};
// What a page may load from its own folder.
const PARTS = new Set(['html', 'htm', 'css', 'js', 'mjs', 'json', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'ico', 'woff', 'woff2', 'ttf', 'otf', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'm4a']);
const extOf = (file) => path.extname(file).slice(1).toLowerCase();

const LOCAL = "'self' http://localhost:* http://127.0.0.1:*";
const APP_POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", "frame-src 'self'",
  "media-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'", `frame-ancestors ${LOCAL}`,
].join('; ');
// Pages made by agents run in a sealed frame: they cannot see the board, its cookie or its data.
const PAGE_POLICY = `sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads; frame-ancestors ${LOCAL}`;
const PICTURE_POLICY = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

class NotFound extends Error {}

const same = (a, b) => {
  const [x, y] = [a, b].map((s) => crypto.createHash('sha256').update(String(s)).digest());
  return crypto.timingSafeEqual(x, y);
};

// Links to results carry their own signature, because sealed frames send no cookie.
export const signer = (key) => {
  const sign = (id) => crypto.createHmac('sha256', key).update(`file ${id}`).digest('base64url').slice(0, 24);
  return { link: (id) => `/f/${id}.${sign(id)}`, check: (id, signature) => same(sign(id), signature) };
};

// What the board answers itself below /api. Everything else there is T3's.
const OWN = new Set(['events', 'state', 'chat', 'text', 'mine', 'prompt', 'do', 'watch', 'invite']);

export function createServer({ cfg, board, media, lists, t3, log }) {
  const door = openDoor({ t3, cookie: COOKIE, log });
  const pass = crypto.createHmac('sha256', cfg.key).update('cookie').digest('base64url');
  const frameScript = `<script>${fs.readFileSync(path.join(cfg.root, 'lib', 'frame.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}</script>`;
  const signed = signer(cfg.key);

  const signedIn = (req) =>
    (req.headers.cookie ?? '')
      .split(/;\s*/)
      .filter((c) => c.startsWith(`${COOKIE}=`))
      .some((c) => same(c.slice(COOKIE.length + 1), pass));

  const send = (req, res, status, type, body, headers = {}) => {
    let data = Buffer.isBuffer(body) ? body : Buffer.from(body);
    if (data.length > 1400 && /^(text|application\/(json|javascript|manifest))|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      data = zlib.gzipSync(data);
      headers = { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' };
    }
    res.writeHead(status, { 'content-type': type, 'content-length': data.length, ...headers });
    res.end(req.method === 'HEAD' ? undefined : data);
  };
  const json = (req, res, value, status = 200) => send(req, res, status, 'application/json', JSON.stringify(value ?? {}), { 'cache-control': 'no-store' });

  // Sends a file, with ranges so videos can be skipped through.
  const sendFile = async (req, res, file, { type, headers = {} }) => {
    const stat = await fsp.stat(file).catch(() => null);
    if (!stat?.isFile()) throw new NotFound();
    const base = { 'content-type': type, 'accept-ranges': 'bytes', ...headers };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
      end = range[1] && range[2] ? Math.min(Number(range[2]), end) : end;
      if (start > end) {
        res.writeHead(416, { 'content-range': `bytes */${stat.size}` });
        return res.end();
      }
      status = 206;
      base['content-range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    res.writeHead(status, { ...base, 'content-length': stat.size ? end - start + 1 : 0 });
    if (req.method === 'HEAD' || !stat.size) return res.end();
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  };

  const readBody = async (req) => {
    let size = 0;
    const parts = [];
    for await (const part of req) {
      size += part.length;
      if (size > MAX_BODY) throw new BadRequest('This is too long.');
      parts.push(part);
    }
    try {
      const value = JSON.parse(Buffer.concat(parts).toString('utf8'));
      if (value && typeof value === 'object') return value;
    } catch {}
    throw new BadRequest('The board could not read this.');
  };

  // ---- results: /f/<id>.<signature>/… ----

  const result = async (req, res, url) => {
    const [, , token, what, ...rest] = url.pathname.split('/');
    const dot = token.lastIndexOf('.');
    const id = token.slice(0, dot);
    if (dot < 1 || !signed.check(id, token.slice(dot + 1))) throw new NotFound();
    const found = board.result(id);
    if (!found?.path) throw new NotFound();
    // The link has the file's version in it, so the browser can keep what it got.
    const keep = { 'cache-control': url.searchParams.has('v') ? `private, max-age=${YEAR}, immutable` : 'no-cache' };

    if (what === 'picture') {
      const width = Number(url.searchParams.get('w') ?? 480);
      const page = Number(url.searchParams.get('p') ?? 1);
      if (!WIDTHS.includes(width) || !Number.isInteger(page)) throw new NotFound();
      const file = await media.picture(found, { width, page, light: url.searchParams.get('t') === 'light' });
      if (!file) throw new NotFound();
      const ext = extOf(file);
      const svg = ext === 'svg';
      return sendFile(req, res, file, { type: TYPES[ext] ?? TYPES.webp, headers: { ...keep, ...(svg ? { 'content-security-policy': PICTURE_POLICY } : {}) } });
    }
    if (what === 'file') {
      const ext = extOf(found.path);
      const download = url.searchParams.has('download') || !TYPES[ext];
      const name = encodeURIComponent(path.basename(found.source ?? found.path));
      return sendFile(req, res, found.path, {
        type: ext === 'html' || ext === 'htm' ? TYPES.txt : (TYPES[ext] ?? 'application/octet-stream'),
        headers: { ...keep, ...(ext === 'pdf' ? {} : { 'content-security-policy': PICTURE_POLICY }), ...(download ? { 'content-disposition': `attachment; filename*=UTF-8''${name}` } : {}) },
      });
    }
    if (what === 'page' && found.kind === 'page') {
      const folder = path.dirname(found.path);
      const wanted = decodeURIComponent(rest.join('/'));
      if (!wanted || wanted === path.basename(found.path)) return sendPage(req, res, found.path, url);
      return sendPart(req, res, folder, wanted, url);
    }
    // Pictures next to a document.
    if (what === 'beside' && found.kind === 'doc') return sendPart(req, res, path.dirname(found.path), decodeURIComponent(rest.join('/')), url, /^image\//);
    throw new NotFound();
  };

  const sendPage = async (req, res, file, url) => {
    let html = await fsp.readFile(file, 'utf8').catch(() => {
      throw new NotFound();
    });
    const theme = url.searchParams.get('t');
    if (theme) {
      // Pages shown by T3 bring both themes. Pin them to the board's.
      html = html.replace(/(<style id="t3-theme">[^<]*?)@media \(prefers-color-scheme: light\)/, `$1@media ${theme === 'light' ? 'all' : 'not all'}`);
    }
    const at = html.search(/<\/body>(?![\s\S]*<\/body>)/i);
    html = at < 0 ? html + frameScript : html.slice(0, at) + frameScript + html.slice(at);
    send(req, res, 200, TYPES.html, html, { 'cache-control': 'no-cache', 'content-security-policy': PAGE_POLICY });
  };

  // A file from the page's own folder, never from outside it and never a hidden one.
  const sendPart = async (req, res, folder, wanted, url, only) => {
    const ext = extOf(wanted);
    if (!PARTS.has(ext) || wanted.split('/').some((part) => part.startsWith('.')) || (only && !only.test(TYPES[ext]))) throw new NotFound();
    const [file, root] = await Promise.all([path.resolve(folder, wanted), folder].map((f) => fsp.realpath(f).catch(() => null)));
    if (!file || !root || !file.startsWith(root + path.sep)) throw new NotFound();
    if (ext === 'html' || ext === 'htm') return sendPage(req, res, file, url);
    return sendFile(req, res, file, { type: TYPES[ext], headers: { 'cache-control': 'no-cache', 'access-control-allow-origin': '*', 'content-security-policy': PICTURE_POLICY } });
  };

  // ---- the app's own files ----

  const statics = async (req, res, url) => {
    const wanted = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const fine = /^[\w./-]+$/.test(wanted) && !wanted.split('/').some((p) => p.startsWith('.'));
    const file = path.join(cfg.publicDir, wanted);
    const stat = fine ? await fsp.stat(file).catch(() => null) : null;
    // What the board does not have is part of T3's screen.
    if (!stat?.isFile() || !TYPES[extOf(file)]) return door.pass(req, res);
    const tag = `"${stat.mtimeMs.toString(36)}-${stat.size.toString(36)}"`;
    const headers = { 'cache-control': 'no-cache', etag: tag, ...(extOf(file) === 'html' ? { 'content-security-policy': APP_POLICY } : {}) };
    if (req.headers['if-none-match'] === tag) {
      res.writeHead(304, headers);
      return res.end();
    }
    send(req, res, 200, TYPES[extOf(file)], await fsp.readFile(file), headers);
  };

  // ---- live updates ----

  const events = (req, res, url) => {
    const page = String(url.searchParams.get('page') ?? '').slice(0, 60) || crypto.randomUUID();
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    const say = (event, value) => res.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
    say('state', board.state());
    const onChange = (change) => say('change', change);
    board.on('change', onChange);
    board.watch(page, []);
    const beat = setInterval(() => say('beat', 0), 20e3); // the page notices when it stops
    res.on('close', () => {
      clearInterval(beat);
      board.off('change', onChange);
      board.watch(page, null);
    });
  };

  const api = async (req, res, url) => {
    const [, , name, id, extra, n] = url.pathname.split('/').map(decodeURIComponent);
    if (req.method === 'GET') {
      if (name === 'events') return events(req, res, url);
      if (name === 'state') return json(req, res, board.state());
      if (name === 'chat') return json(req, res, await board.chat(id));
      if (name === 'prompt') {
        const found = await lists.prompt(id);
        if (!found) throw new NotFound();
        return json(req, res, found);
      }
      if (name === 'text') {
        const found = board.result(id);
        if (!found?.path || !['doc', 'table'].includes(found.kind)) throw new NotFound();
        const handle = await fsp.open(found.path).catch(() => {
          throw new NotFound();
        });
        try {
          const { size } = await handle.stat();
          const { buffer, bytesRead } = await handle.read(Buffer.alloc(Math.min(size, MAX_TEXT)), 0, Math.min(size, MAX_TEXT), 0);
          return json(req, res, { text: buffer.subarray(0, bytesRead).toString('utf8'), cut: size > MAX_TEXT });
        } finally {
          await handle.close();
        }
      }
      if (name === 'mine') {
        const file = board.picture(id, extra, Number(n));
        if (!file) throw new NotFound();
        return sendFile(req, res, file, { type: TYPES[extOf(file)], headers: { 'cache-control': 'private, max-age=86400', 'content-security-policy': PICTURE_POLICY } });
      }
    }
    if (req.method === 'POST') {
      // Only the board's own page can do things: other pages cannot set this header.
      const { origin, host } = req.headers;
      if (req.headers['x-board'] !== '1' || (origin && !/^https?:\/\//.test(origin)) || (origin && origin.replace(/^https?:\/\//, '') !== host)) return json(req, res, { error: 'Not allowed.' }, 403);
      const body = await readBody(req);
      if (name === 'do') return json(req, res, await board.act(body));
      if (name === 'invite') return json(req, res, { token: await t3.invite() });
      if (name === 'watch') {
        board.watch(String(body.page ?? '').slice(0, 60), Array.isArray(body.chats) ? body.chats.filter((c) => typeof c === 'string').slice(0, 5) : []);
        return json(req, res, {});
      }
    }
    throw new NotFound();
  };

  const lockedPage = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>First Brain</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#f5f5f5;font:15px/22px -apple-system,sans-serif}main{max-width:420px;padding:24px}p{color:#a8a8a8}code{color:#f5f5f5}</style><main><h1 style="font-size:18px">Open the board with its full link</h1><p>This address needs the secret part of the link once. After that this browser remembers it.</p><p>To see the link again, run <code>npm run link</code> in its folder on the server, or ask in a T3 chat for the board link.</p></main>`;

  // A website could point its own name at this machine. Answer only to the local names.
  const local = (req) => ['localhost', '127.0.0.1', '[::1]'].includes((req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase());
  // "/" is the board, except inside the board's own frame, where it is T3.
  const framed = (req, url) => url.pathname === '/' && (url.searchParams.has('t3') || (req.headers['sec-fetch-dest'] === 'iframe' && req.headers['sec-fetch-site'] === 'same-origin'));

  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    try {
      if (!local(req)) return send(req, res, 403, 'text/plain; charset=utf-8', 'Open the board at localhost.');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/f/')) return await result(req, res, url);
      const key = url.searchParams.get('key');
      if (url.pathname === '/' && key !== null && same(key, cfg.key)) {
        res.writeHead(303, { location: '/', 'cache-control': 'no-store', 'set-cookie': `${COOKIE}=${pass}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${YEAR}` });
        return res.end();
      }
      if (!signedIn(req)) {
        if (url.pathname.startsWith('/api/')) return json(req, res, { error: 'Open the board with its full link.' }, 401);
        return send(req, res, 401, TYPES.html, lockedPage, { 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
      }
      const own = url.pathname.startsWith('/api/') ? OWN.has(url.pathname.split('/')[2]) : ['GET', 'HEAD'].includes(req.method);
      if (!own || framed(req, url)) return await door.pass(req, res);
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      return await statics(req, res, url);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof NotFound || error instanceof URIError) return send(req, res, 404, 'text/plain; charset=utf-8', 'Not found.');
      if (error instanceof BadRequest) return json(req, res, { error: error.message }, 400);
      if (error instanceof T3Error) return json(req, res, { error: error.message, code: error.code }, error.code === 'gone' ? 404 : 502);
      log(`${req.method} ${req.url?.split('?')[0]}: ${error.stack ?? error}`);
      json(req, res, { error: 'Something went wrong on the board’s side.' }, 500);
    }
  });
  server.on('upgrade', (req, socket, head) => {
    if (local(req) && signedIn(req)) return door.join(req, socket, head);
    socket.end('HTTP/1.1 401 Unauthorized\r\nconnection: close\r\ncontent-length: 0\r\n\r\n');
  });
  server.on('close', door.close);
  return server;
}
