// Where things live. Everything can be overridden with an environment variable, which the tests use.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const env = process.env;

export function loadConfig() {
  const home = os.homedir();
  const t3Home = env.FIRST_BRAIN_T3_HOME || path.join(home, '.t3');
  const data = env.FIRST_BRAIN_DATA || path.join(root, 'data');
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  return {
    root,
    home,
    data,
    publicDir: path.join(root, 'public'),
    cache: path.join(data, 'cache'),
    port: Number(env.FIRST_BRAIN_PORT || 4747),
    t3Home,
    t3Bin: env.FIRST_BRAIN_T3_BIN || findT3(home),
    attachments: path.join(t3Home, 'userdata', 'attachments'),
    conductor: env.FIRST_BRAIN_CONDUCTOR || path.join(home, 'conductor'), // the lists and first messages of the topic chats
    chrome: env.FIRST_BRAIN_CHROME || findChrome(t3Home),
    ffmpeg: env.FIRST_BRAIN_FFMPEG ?? findFfmpeg(home), // makes pictures small; empty: do without
    pace: env.FIRST_BRAIN_PACE ? JSON.parse(env.FIRST_BRAIN_PACE) : {}, // how often to look at the other machines, in milliseconds
    key: readOrCreateKey(path.join(data, 'key')),
  };
}

// The secret in the board's link. Only its owner can read the file.
function readOrCreateKey(file) {
  try {
    const key = fs.readFileSync(file, 'utf8').trim();
    if (key.length >= 32) return key;
  } catch {}
  const key = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(file, key + '\n', { mode: 0o600 });
  return key;
}

// A service often does not know the PATH of your terminal, so the usual places are looked at as well.
// T3's installer puts its command into ~/.local/bin, also on a Mac.
const find = (name, home) => [path.join(home, '.local', 'bin'), ...(env.PATH ?? '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin']
  .filter(Boolean).map((dir) => path.join(dir, name)).find((file) => fs.existsSync(file));
export const findT3 = (home) => find('t3', home) ?? 't3';
export const findFfmpeg = (home) => find('ffmpeg', home) ?? null;

// The small browser T3 Code installs for its own previews, in a folder for each kind of computer. It runs in Chrome's
// sandbox. Without it, pages show live instead of as a picture.
export function findChrome(t3Home) {
  const base = path.join(t3Home, 'tools', 'chrome-headless-shell');
  const number = (v) => v.split('.').reduce((n, part) => n * 1e5 + Number(part), 0);
  const inside = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
  return inside(base)
    .flatMap((kind) => inside(path.join(base, kind)).filter((v) => /^\d+(\.\d+)*$/.test(v)).map((v) => ({ v, file: path.join(base, kind, v, 'chrome-headless-shell') })))
    .filter((one) => fs.existsSync(one.file))
    .sort((a, b) => number(b.v) - number(a.v))[0]?.file ?? null;
}
