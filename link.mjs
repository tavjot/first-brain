// Prints the board's link. The part after ?key= is secret: whoever has it and can reach this
// machine's port can read and message your chats.
import { loadConfig } from './lib/config.mjs';

const { port, key } = loadConfig();
console.log(`http://localhost:${port}/?key=${key}`);
