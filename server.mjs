// Starts the board. Settings are in lib/config.mjs.
import path from 'node:path';
import { Board } from './lib/board.mjs';
import { loadConfig } from './lib/config.mjs';
import { createServer, signer } from './lib/http.mjs';
import { Lists } from './lib/lists.mjs';
import { Machines } from './lib/machines.mjs';
import { Media } from './lib/media.mjs';
import { Reader } from './lib/reader.mjs';
import { Store } from './lib/store.mjs';
import { T3 } from './lib/t3.mjs';

const log = (line) => console.log(line);
const cfg = loadConfig();
cfg.sign = signer(cfg.key).link;

const store = new Store(cfg.data, log);
await store.load();
const media = new Media(cfg, log);
await media.start();
const t3 = new T3(cfg, log);
t3.on('status', (status, reason) => log(`T3 Code: ${status}${reason ? ` (${reason})` : ''}`));
const lists = new Lists(cfg.conductor, log);
await lists.start();
const machines = new Machines({ t3, reader: new Reader(t3), file: path.join(cfg.data, 'machines.json'), log, pace: cfg.pace });
await machines.start(store.data.settings.machines !== false);
const board = new Board({ cfg, t3, store, media, lists, machines, log });
await board.start();

const server = createServer({ cfg, board, media, lists, t3, log });
server.on('error', (error) => {
  log(error.code === 'EADDRINUSE' ? `Port ${cfg.port} is already in use. Is the board running twice?` : error.message);
  process.exit(1);
});
server.listen(cfg.port, '127.0.0.1', () => log(`Board: http://localhost:${cfg.port}`));

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections();
  media.stop();
  lists.stop();
  await Promise.allSettled([store.flush(), board.save(), machines.stop()]);
  await t3.stop();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

await t3.start();
