// The sizes you gave to bubbles on the map and to what blows up. They stay in this browser.
import { data, keep, read, set } from './data.js';

const bubbles = read('sizes', {});
const windows = read('windows', {}); // chat, result or sheet: what blows up next has the same size

export const LEAST = [132, 38];
export const MOST = [1000, 760];

export const sizes = () => bubbles;
export function keepSizes() {
  for (const id of Object.keys(bubbles)) if (data.ready && !data.chats.has(id)) delete bubbles[id];
  keep('sizes', bubbles);
}
/** Back to the size that fits what is in it. */
export function normal(id) {
  delete bubbles[id];
  keepSizes();
  set({});
}

export const windowOf = (kind) => windows[kind];
export function setWindow(kind, size, whole = true) {
  if (size) windows[kind] = size;
  else delete windows[kind];
  if (whole) keep('windows', windows);
}
