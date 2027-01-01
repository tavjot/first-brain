// T3's own screen, handed through at the board's address. T3 does not let other pages show it, so
// a frame that points straight at it stays empty. Through here it comes from the board itself, and
// only the board may show it. T3 still asks every new browser to sign in, and it keeps that sign-in
// in its own cookie. The board never sees more of it than what passes by.
import http from 'node:http';

// Headers that belong to one connection and are not handed on.
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade']);

export function openDoor({ t3, cookie, log }) {
  const sockets = new Set();

  // Another page on this machine could try to use your sign-in. Only the board's own address may.
  const fromHere = (req) => {
    const { origin, host } = req.headers;
    return origin === undefined || origin === `http://${host}` || origin === `https://${host}`;
  };

  const asked = (req, more = {}) => {
    const to = new URL(t3.origin);
    const headers = {};
    for (const [name, value] of Object.entries(req.headers)) if (!HOP.has(name)) headers[name] = value;
    headers.host = to.host;
    if (headers.origin) headers.origin = to.origin;
    delete headers.referer;
    // The board's secret is none of T3's business.
    const kept = (headers.cookie ?? '').split(/;\s*/).filter((c) => c && !c.startsWith(`${cookie}=`));
    if (kept.length) headers.cookie = kept.join('; ');
    else delete headers.cookie;
    return { host: to.hostname, port: to.port || 80, method: req.method, path: req.url, headers: { ...headers, ...more } };
  };

  const answered = (from) => {
    const headers = {};
    for (const [name, value] of Object.entries(from.headers)) if (!HOP.has(name)) headers[name] = value;
    const policy = headers['content-security-policy'];
    if (policy && /frame-ancestors 'none'/.test(policy)) {
      headers['content-security-policy'] = policy.replace("frame-ancestors 'none'", "frame-ancestors 'self'");
      if (headers['x-frame-options']) headers['x-frame-options'] = 'SAMEORIGIN';
    }
    if (headers.location?.startsWith(t3.origin)) headers.location = headers.location.slice(t3.origin.length) || '/';
    return headers;
  };

  /** Hands one request on to T3 and its answer back. */
  const pass = (req, res) =>
    new Promise((resolve) => {
      const say = (status, words) => {
        if (!res.headersSent) res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
        res.end(words);
        resolve();
      };
      if (!fromHere(req)) return say(403, 'Not allowed.');
      if (!t3.origin) return say(502, 'T3 Code is not answering.');
      for (const name of ['x-content-type-options', 'referrer-policy']) res.removeHeader(name); // T3 says these itself
      const up = http.request(asked(req), (from) => {
        res.writeHead(from.statusCode, answered(from));
        from.pipe(res);
        from.on('error', () => res.destroy());
        from.on('end', resolve);
      });
      up.on('error', () => (res.headersSent ? (res.destroy(), resolve()) : say(502, 'T3 Code is not answering.')));
      res.on('close', () => {
        up.destroy();
        resolve();
      });
      req.pipe(up);
    });

  /** The same for T3's live channel. */
  const join = (req, socket, head) => {
    const shut = (words) => socket.end(`HTTP/1.1 ${words}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
    socket.on('error', () => {});
    if (!req.headers.origin || !fromHere(req)) return shut('403 Forbidden');
    if (!t3.origin) return shut('502 Bad Gateway');
    const up = http.request(asked(req, { connection: 'Upgrade', upgrade: req.headers.upgrade }));
    up.on('upgrade', (from, other, first) => {
      const lines = [`HTTP/1.1 101 Switching Protocols`];
      for (let i = 0; i < from.rawHeaders.length; i += 2) lines.push(`${from.rawHeaders[i]}: ${from.rawHeaders[i + 1]}`);
      socket.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (first.length) socket.write(first);
      if (head.length) other.write(head);
      sockets.add(socket);
      for (const [a, b] of [[socket, other], [other, socket]]) {
        a.setNoDelay(true);
        a.setTimeout(0);
        a.on('error', () => {});
        a.on('close', () => {
          b.destroy();
          sockets.delete(socket);
        });
      }
      other.pipe(socket);
      socket.pipe(other);
    });
    up.on('response', (from) => shut(`${from.statusCode} ${from.statusMessage}`));
    up.on('error', (error) => {
      log(`T3's screen could not reach T3: ${error.message}`);
      shut('502 Bad Gateway');
    });
    up.end();
  };

  return { pass, join, close: () => sockets.forEach((s) => s.destroy()) };
}
