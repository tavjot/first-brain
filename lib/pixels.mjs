// What can be done with pictures without ffmpeg: read how large one is from its first bytes, and write a PNG.
import fs from 'node:fs/promises';
import zlib from 'node:zlib';

/** Width and height of a PNG, GIF, WebP, JPEG or AVIF, as a browser shows it. Throws when it is none of them. */
export async function sizeOf(file) {
  const handle = await fs.open(file);
  try {
    const read = async (at, bytes) => {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(bytes), 0, bytes, at);
      return buffer.subarray(0, bytesRead);
    };
    const b = await read(0, 4096);
    const text = (at, n) => b.toString('latin1', at, at + n);
    let size = null;
    if (text(1, 3) === 'PNG' && b.length >= 24) size = [b.readUInt32BE(16), b.readUInt32BE(20)];
    else if (text(0, 3) === 'GIF' && b.length >= 10) size = [b.readUInt16LE(6), b.readUInt16LE(8)];
    else if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP' && b.length >= 30) size = webp(b, text(12, 4));
    else if (b[0] === 0xff && b[1] === 0xd8) size = await jpeg(read);
    else if (text(4, 4) === 'ftyp') {
      const at = b.indexOf('ispe', 0, 'latin1');
      if (at > 0 && at + 16 <= b.length) size = [b.readUInt32BE(at + 8), b.readUInt32BE(at + 12)];
    }
    if (!size?.[0] || !size[1]) throw new Error('it has no picture');
    return { w: size[0], h: size[1] };
  } finally {
    await handle.close();
  }
}

function webp(b, kind) {
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

// A JPEG is a row of parts, each with its length. One of them says how large it is, another one how a phone was held.
async function jpeg(read) {
  let turned = false;
  for (let at = 2, n = 0; n < 200; n++) {
    const b = await read(at, 10);
    if (b.length < 10 || b[0] !== 0xff) return null;
    const kind = b[1];
    if (kind === 0xff) {
      at += 1;
      continue;
    }
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
      const [h, w] = [b.readUInt16BE(5), b.readUInt16BE(7)];
      return turned ? [h, w] : [w, h];
    }
    const long = b.readUInt16BE(2);
    if (kind === 0xe1) turned ||= orientation(await read(at + 4, Math.min(long, 4096))) >= 5;
    at += 2 + long;
  }
  return null;
}

function orientation(b) {
  if (b.toString('latin1', 0, 4) !== 'Exif' || b.length < 16) return 1;
  const t = b.subarray(6);
  const little = t[0] === 0x49;
  const u16 = (at) => (at + 2 > t.length ? 0 : little ? t.readUInt16LE(at) : t.readUInt16BE(at));
  const u32 = (at) => (at + 4 > t.length ? 0 : little ? t.readUInt32LE(at) : t.readUInt32BE(at));
  const start = u32(4);
  for (let i = 0; i < u16(start); i++) if (u16(start + 2 + i * 12) === 0x0112) return u16(start + 10 + i * 12);
  return 1;
}

/** A PNG from red, green, blue and alpha, four bytes for every point. */
export function png({ data, width, height }) {
  const row = width * 4;
  const raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * row, row).copy(raw, y * (row + 1) + 1);
  const part = (name, body) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const all = Buffer.concat([Buffer.from(name, 'latin1'), body]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(zlib.crc32(all));
    return Buffer.concat([head, all, sum]);
  };
  const about = Buffer.alloc(13);
  about.writeUInt32BE(width, 0);
  about.writeUInt32BE(height, 4);
  about.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', about), part('IDAT', zlib.deflateSync(raw, { level: 6 })), part('IEND', Buffer.alloc(0))]);
}
