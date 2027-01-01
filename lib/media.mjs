// Makes the pictures the board shows: small versions of images, the first frame of a video,
// PDF pages, and what a web page looks like. Each one is made once and kept in data/cache.
// ffmpeg makes them small. Without it, images show as they are and only videos have no picture.
import { fork, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTable } from '../public/js/csv.js';
import { sizeOf } from './pixels.mjs';
import { plainText } from './results.mjs';

export const WIDTHS = [480, 960, 1600, 3200];
const PEEK = 640; // letters of a document that travel with its chat
export const HTML_WIDTH = 1200;
export const HTML_HEIGHT = 800;
// Small pictures show at most this much height for their width, so a long page stays readable.
export const SMALL_RATIO = 2;
const AT_ONCE = 2;
const KEEP_BYTES = 200e6;
const TRY_AGAIN_MS = 10 * 60e3;
const PDF_IDLE_MS = 30e3;
const PAGE_SIZES = 60;

export class Media {
  #cfg;
  #log;
  #waiting = [];
  #active = 0;
  #making = new Map();
  #failed = new Map();
  #facts = new Map();
  #pdf = null;
  #written = 0;
  #tool = null;

  constructor(cfg, log) {
    this.#cfg = cfg;
    this.#log = log;
  }

  async start() {
    await fs.mkdir(this.#cfg.cache, { recursive: true, mode: 0o700 });
    await this.#tidy();
  }

  stop() {
    this.#pdf?.child.kill();
  }

  // ---- what a file is like: its size, its pages, its first lines ----

  // What a restart already knows, so nothing has to be measured twice.
  remember(id, facts) {
    this.#facts.set(id, facts);
  }

  // Null when the file is gone. `v` changes whenever the file does.
  async facts(result) {
    if (!result.path) return { v: '0' };
    const stat = await fs.stat(result.path).catch(() => null);
    if (!stat?.isFile()) return null;
    const v = `${Math.round(stat.mtimeMs).toString(36)}-${stat.size.toString(36)}`;
    const known = this.#facts.get(result.id);
    if (known?.v === v) return known;
    let more = {};
    try {
      more = await this.#look(result, v);
    } catch (error) {
      this.#log(`could not read ${path.basename(result.path)}: ${error.message}`);
      more = { broken: true };
    }
    const facts = { v, bytes: stat.size, ...more };
    this.#facts.set(result.id, facts);
    return facts;
  }

  async #look(result, v) {
    const file = result.path;
    if (result.kind === 'page') {
      return result.width ? { w: result.width, h: result.height } : { w: HTML_WIDTH, h: HTML_HEIGHT, grows: true };
    }
    if (result.kind === 'image' && /\.svg$/i.test(file)) return svgSize(await head(file, 4096));
    if (result.kind === 'image' || result.kind === 'video') return this.#job(`size ${result.id} ${v}`, async () => {
      const tool = await this.#ffmpeg();
      if (tool) return probe(tool.probe, file);
      return result.kind === 'image' ? sizeOf(file) : { w: 1280, h: 720 };
    });
    if (result.kind === 'pdf') {
      const { pages, sizes } = await this.#pdfJob('size', { file, version: v, limit: PAGE_SIZES });
      const same = sizes.every(([w, h]) => w === sizes[0][0] && h === sizes[0][1]);
      return { w: sizes[0][0], h: sizes[0][1], pages, ...(same ? {} : { sizes }) };
    }
    if (result.kind === 'doc') return { peek: docPeek(await head(file, 6000)) };
    if (result.kind === 'table') return { peek: tablePeek(await head(file, 6000)) };
    return {};
  }

  // ---- pictures ----

  // The path of a finished picture, or null when there is none to make.
  async picture(result, { width = 480, page = 1, light = false } = {}) {
    if (result.kind === 'image' && /\.svg$/i.test(result.path)) return result.path;
    const facts = await this.facts(result);
    if (!facts || facts.broken) return null;
    const tool = await this.#ffmpeg();
    if (result.kind === 'image' && !tool) return result.path;
    const make = this.#maker(result, facts, { width, page, light, tool });
    if (!make) return null;
    const name = crypto.createHash('sha256').update([result.path, facts.v, width, page, light && result.kind === 'page'].join('\n')).digest('hex').slice(0, 32);
    const out = path.join(this.#cfg.cache, `${name}.${tool?.webp ? 'webp' : 'png'}`);
    if (await exists(out)) return out;
    if (Date.now() - (this.#failed.get(name) ?? 0) < TRY_AGAIN_MS) return null;
    return this.#job(name, async () => {
      const temp = `${out}.${process.pid}.part`;
      try {
        await make(temp);
        await fs.rename(temp, out);
        if (++this.#written % 60 === 0) this.#tidy();
        return out;
      } catch (error) {
        await fs.rm(temp, { force: true });
        this.#failed.set(name, Date.now());
        this.#log(`no picture for ${path.basename(result.path)}: ${error.message}`);
        return null;
      }
    });
  }

  #maker(result, facts, { width, page, light, tool }) {
    const file = result.path;
    if (result.kind === 'image') return (out) => shrink(tool, file, out, width);
    if (result.kind === 'video') return tool && ((out) => shrink(tool, file, out, width, facts.seconds > 2 ? ['-ss', '1'] : []));
    if (result.kind === 'pdf') {
      if (!(page >= 1 && page <= facts.pages)) return null;
      return (out) => this.#pdfJob('draw', { file, version: facts.v, page, width, out, tool });
    }
    if (result.kind === 'page' && this.#cfg.chrome) return (out) => this.#photograph(file, facts, out, width, light, tool);
    return null;
  }

  // Opens the page in T3's own small browser, sandboxed and with the network switched off.
  async #photograph(file, facts, out, width, light, tool) {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'first-brain-'));
    const shot = path.join(temp, 'page.png');
    const height = Math.round(Math.max(120, Math.min(facts.h, facts.w * SMALL_RATIO)));
    try {
      await run(this.#cfg.chrome, [
        '--headless',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--mute-audio',
        `--user-data-dir=${path.join(temp, 'profile')}`,
        `--blink-settings=preferredColorScheme=${light ? 1 : 0}`,
        '--host-resolver-rules=MAP * ~NOTFOUND',
        `--window-size=${facts.w},${height}`,
        '--virtual-time-budget=3000',
        `--screenshot=${shot}`,
        `file://${file.split('/').map(encodeURIComponent).join('/')}`,
      ]);
      if (tool) await shrink(tool, shot, out, width);
      else await fs.copyFile(shot, out);
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  }

  // Which ffmpeg there is, and whether it can write WebP: not every one can. Looked up once.
  #ffmpeg() {
    const file = this.#cfg.ffmpeg;
    if (!file) return null;
    this.#tool ??= run(file, ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=16x16', '-frames:v', '1', '-c:v', 'libwebp', '-f', 'null', '-']).then(
      () => true,
      () => false,
    ).then((webp) => ({ file, webp, probe: path.join(path.dirname(file), 'ffprobe') }));
    return this.#tool;
  }

  // ---- one or two jobs at a time ----

  #job(key, work) {
    const running = this.#making.get(key);
    if (running) return running;
    const job = new Promise((resolve, reject) => this.#waiting.push({ work, resolve, reject })).finally(() => this.#making.delete(key));
    this.#making.set(key, job);
    this.#next();
    return job;
  }

  #next() {
    while (this.#active < AT_ONCE && this.#waiting.length) {
      const { work, resolve, reject } = this.#waiting.shift();
      this.#active++;
      work()
        .then(resolve, reject)
        .finally(() => {
          this.#active--;
          this.#next();
        });
    }
  }

  // ---- the PDF process: started when needed, stopped when idle ----

  #pdfJob(job, args) {
    const pdf = (this.#pdf ??= this.#startPdf());
    clearTimeout(pdf.idle);
    const id = pdf.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => pdf.child.kill('SIGKILL'), 60e3);
      pdf.calls.set(id, { resolve, reject, timer });
      pdf.ready.then(() => pdf.child.send({ id, job, ...args })).catch(reject);
    }).finally(() => {
      clearTimeout(pdf.idle);
      if (!pdf.calls.size) pdf.idle = setTimeout(() => pdf.child.kill(), PDF_IDLE_MS);
    });
  }

  #startPdf() {
    const child = fork(fileURLToPath(new URL('./pdf.mjs', import.meta.url)), [], { stdio: 'ignore', serialization: 'json' });
    const pdf = { child, calls: new Map(), nextId: 1, idle: null, ready: null };
    pdf.ready = new Promise((resolve, reject) => {
      child.on('message', (message) => {
        if (message.ready) return resolve();
        const call = pdf.calls.get(message.id);
        if (!call) return;
        pdf.calls.delete(message.id);
        clearTimeout(call.timer);
        if (message.error) call.reject(new Error(message.error));
        else call.resolve(message.value);
      });
      child.on('error', reject);
      child.on('exit', () => {
        clearTimeout(pdf.idle);
        if (this.#pdf === pdf) this.#pdf = null;
        const error = new Error('the PDF reader stopped');
        reject(error);
        for (const call of pdf.calls.values()) {
          clearTimeout(call.timer);
          call.reject(error);
        }
        pdf.calls.clear();
      });
    });
    pdf.ready.catch(() => {});
    try {
      os.setPriority(child.pid, 10);
    } catch {} // the board itself has a lower one already
    return pdf;
  }

  // ---- keeping the cache small ----

  async #tidy() {
    const files = [];
    for (const name of await fs.readdir(this.#cfg.cache).catch(() => [])) {
      const file = path.join(this.#cfg.cache, name);
      const stat = await fs.stat(file).catch(() => null);
      if (!stat) continue;
      if (name.endsWith('.part') && Date.now() - stat.mtimeMs > 10 * 60e3) await fs.rm(file, { force: true });
      else files.push({ file, size: stat.size, used: Math.max(stat.atimeMs, stat.mtimeMs) });
    }
    let total = files.reduce((n, f) => n + f.size, 0);
    if (total <= KEEP_BYTES) return;
    for (const f of files.sort((a, b) => a.used - b.used)) {
      if (total <= KEEP_BYTES * 0.7) break;
      await fs.rm(f.file, { force: true });
      total -= f.size;
    }
  }
}

const exists = (file) => fs.access(file).then(() => true, () => false);

async function head(file, bytes) {
  const handle = await fs.open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(bytes), 0, bytes, 0);
    return new TextDecoder('utf-8').decode(buffer.subarray(0, bytesRead)).replace(/�+$/, '');
  } finally {
    await handle.close();
  }
}

// Runs a program at low priority, so making pictures never slows down T3 or its agents.
function run(command, args, { timeout = 30e3, output = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('nice', ['-n', '10', command, ...args], { stdio: ['ignore', output ? 'pipe' : 'ignore', 'pipe'], detached: true });
    let out = '';
    let err = '';
    child.stdout?.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {}
      reject(new Error(`${path.basename(command)} took too long`));
    }, timeout);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(err.trim().split('\n').pop() || `${path.basename(command)} stopped with code ${code}`));
    });
  });
}

function shrink(tool, from, to, width, before = []) {
  // Only the largest size keeps the whole height. Small ones are cut at the bottom.
  const cut = width >= 1600 ? '' : `crop=iw:'min(ih,iw*${SMALL_RATIO})':0:0,`;
  const scale = `scale='min(${width},iw)':-2:flags=lanczos`;
  return run(tool.file, ['-v', 'error', '-y', ...before, '-i', from, '-vf', cut + scale, '-frames:v', '1', ...written(tool.webp, 84), to]);
}

/** How ffmpeg is to write a picture. */
const written = (webp, quality) => (webp ? ['-c:v', 'libwebp', '-quality', String(quality), '-f', 'webp'] : ['-c:v', 'png', '-f', 'image2pipe']);

async function probe(ffprobe, file) {
  const out = await run(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration:stream_side_data=rotation:format=duration', '-of', 'json', file], { output: true });
  const { streams = [], format = {} } = JSON.parse(out);
  const stream = streams[0];
  if (!stream?.width) throw new Error('it has no picture');
  const turned = Math.abs(stream.side_data_list?.find((s) => s.rotation)?.rotation ?? 0) % 180 === 90;
  const seconds = Number(stream.duration ?? format.duration) || 0;
  return {
    w: turned ? stream.height : stream.width,
    h: turned ? stream.width : stream.height,
    ...(seconds > 0.1 ? { seconds: Math.round(seconds * 10) / 10 } : {}),
  };
}

function svgSize(text) {
  const tag = text.match(/<svg[^>]*>/i)?.[0] ?? '';
  const number = (name) => Number(tag.match(new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`))?.[1]);
  const box = tag.match(/viewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/i);
  const w = number('width') || Number(box?.[1]) || 480;
  const h = number('height') || Number(box?.[2]) || 300;
  return { w: Math.round(w), h: Math.round(h) };
}

const cutTo = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// How a document begins: its title and the first lines, still as Markdown, so the board can show them as they are meant.
function docPeek(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^\s*<!--[\s\S]*?-->/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  const heading = /^\s{0,3}#{1,3}\s+(.+)$/m.exec(body);
  const title = heading ? plainText(heading[1]).trim() : '';
  const lines = [];
  let room = PEEK;
  for (const line of (heading ? body.replace(heading[0], '') : body).split('\n')) {
    const clean = cutTo(line.trimEnd(), 400);
    if (!clean && !lines.at(-1)) continue;
    room -= clean.length + 1;
    if (room < 0 && lines.length) break;
    lines.push(clean);
  }
  return { title: cutTo(title, 90), text: lines.join('\n').trimEnd() };
}

function tablePeek(text) {
  return { rows: parseTable(text, { limit: 7 }).map((row) => row.slice(0, 5).map((cell) => cutTo(cell.trim(), 28))) };
}
