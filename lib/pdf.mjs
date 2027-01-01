// Draws PDF pages. Runs as its own small process, so a broken PDF cannot take the board down
// and its memory is freed when it stops.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { PDFiumLibrary } from '@hyzyla/pdfium';
import { png } from './pixels.mjs';

const library = await PDFiumLibrary.init();
let open = null;

async function load(file, version) {
  if (open?.key === `${file}\n${version}`) return open.doc;
  open?.doc.destroy();
  open = null;
  const doc = await library.loadDocument(await fs.readFile(file));
  open = { key: `${file}\n${version}`, doc };
  return doc;
}

// ffmpeg makes the smallest file. Without one that can write WebP it is a PNG.
const save = (image, out, tool) =>
  tool?.webp
    ? new Promise((resolve, reject) => {
        const args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${image.width}x${image.height}`, '-i', 'pipe:0'];
        const child = spawn(tool.file, [...args, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '86', '-f', 'webp', out], { stdio: ['pipe', 'ignore', 'ignore'] });
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped with code ${code}`))));
        child.stdin.on('error', () => {});
        child.stdin.end(image.data);
      })
    : fs.writeFile(out, png(image));

const jobs = {
  // How many pages there are, and how big each one is.
  async size({ file, version, limit }) {
    const doc = await load(file, version);
    const pages = doc.getPageCount();
    const sizes = [];
    for (let i = 0; i < Math.min(pages, limit); i++) {
      const page = doc.getPage(i);
      const { originalWidth, originalHeight } = page.getOriginalSize();
      sizes.push([Math.round(originalWidth), Math.round(originalHeight)]);
      page.close?.();
    }
    return { pages, sizes };
  },

  async draw({ file, version, page: number, width, out, tool }) {
    const doc = await load(file, version);
    const page = doc.getPage(number - 1);
    const size = page.getOriginalSize();
    // Very tall pages would not fit in one picture.
    const scale = Math.min(width / size.originalWidth, 8000 / size.originalHeight);
    const image = await page.render({ scale, render: 'bitmap', colorSpace: 'RGBA' });
    await save(image, out, tool);
    page.close?.();
    return {};
  },
};

process.on('message', async ({ id, job, ...rest }) => {
  try {
    process.send({ id, value: await jobs[job](rest) });
  } catch (error) {
    process.send({ id, error: error.message });
  }
});
process.on('disconnect', () => process.exit(0));
process.send({ ready: true });
