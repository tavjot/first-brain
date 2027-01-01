// Turns your notes and your choice into one message the chat can act on: what, where, and in which file.

const percent = (value) => `${Math.round(value * 100)}%`;

const across = (x) => (x < 0.34 ? 'left' : x > 0.66 ? 'right' : 'middle');
const down = (y) => (y < 0.34 ? 'top' : y > 0.66 ? 'bottom' : 'middle');
const area = (x, y) => {
  const [a, d] = [across(x), down(y)];
  if (a === 'middle' && d === 'middle') return 'in the middle';
  if (a === 'middle') return `at the ${d}`;
  if (d === 'middle') return `on the ${a}`;
  return `${d} ${a}`;
};

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// Says where a note points, in words an agent can find again in the file.
export function where(note, result) {
  const parts = [];
  if (note.page && result?.pages !== 1) parts.push(`page ${note.page}`);
  if (note.line) parts.push(`line ${note.line}`);
  if (note.cell) parts.push(note.cell);
  if (note.seconds !== undefined) parts.push(`at ${clock(note.seconds)}`);
  if (note.quote) parts.push(`at “${note.quote.length > 160 ? `${note.quote.slice(0, 158).trimEnd()}…` : note.quote}”`);
  if (note.x !== undefined && !note.line && !note.cell) {
    const pixels = result?.kind === 'image' && note.of ? `, pixel ${Math.round(note.x * note.of[0])}, ${Math.round(note.y * note.of[1])} of ${note.of[0]}×${note.of[1]}` : '';
    parts.push(`${area(note.x, note.y)}, ${percent(note.x)} from the left and ${percent(note.y)} from the top${pixels}`);
  }
  return parts.join(', ');
}

const place = (result) => (result.source || result.path ? ` (\`${result.source || result.path}\`)` : result.url ? ` (${result.url})` : '');

export function message({ notes, pick, results }) {
  const byId = new Map(results.map((r) => [r.id, r]));
  const parts = [];
  const chosen = pick && byId.get(pick.result);
  if (chosen) {
    const others = results.filter((r) => r.run === chosen.run).length > 1;
    parts.push(others ? `I choose **${chosen.title}**${place(chosen)}.` : `**${chosen.title}**${place(chosen)} looks good to me.`);
  }
  const line = (note, result) => {
    const at = where(note, result);
    return `${note.n}. ${at ? `(${at}) ` : ''}${note.text.replace(/\n+/g, '\n   ')}`;
  };
  const groups = new Map();
  for (const note of notes) {
    const key = byId.has(note.result) ? note.result : '';
    groups.set(key, [...(groups.get(key) ?? []), note]);
  }
  const loose = groups.get('') ?? [];
  if (loose.length) parts.push(loose.map((n) => line(n)).join('\n'));
  for (const [key, list] of groups) {
    if (!key) continue;
    const result = byId.get(key);
    parts.push(`Notes on **${result.title}**${place(result)}:\n${list.map((n) => line(n, result)).join('\n')}`);
  }
  return parts.join('\n\n');
}

const STATE = { needs: 'waiting for me', ready: 'finished, I have not looked yet', running: 'working', idle: 'quiet', done: 'done' };

// One message for a new chat that looks at several others at once: the idea, and where each of them stands.
export function together({ text, about, environment }) {
  const chat = (c) => {
    // One on another machine has that machine's name in front of its own.
    const [machine, id] = c.machine ? [c.machine, c.id.slice(c.machine.length + 1)] : [environment, c.id];
    const link = machine ? `[${c.title.replace(/[[\]]/g, '')}](t3-thread://v2/${encodeURIComponent(machine)}/${encodeURIComponent(id)})` : `**${c.title}**`;
    const lines = [`- ${link} (${STATE[c.state] ?? c.state})`];
    const said = c.ask || c.note || c.line;
    if (said) lines.push(`  Last: ${said.replace(/\s+/g, ' ')}`);
    const files = c.results.slice(-4).map((r) => `${r.title}${place(r)}`);
    if (files.length) lines.push(`  Made: ${files.join('; ')}`);
    return lines.join('\n');
  };
  const parts = about.map((a) => (a.chats.length ? `**${a.project}**${a.whole ? ', everything that is going on' : a.folder ? `, folder “${a.folder}”` : ''}\n${a.chats.map(chat).join('\n')}` : a.whole ? `**${a.project}**\n- Nothing is going on there right now.` : '')).filter(Boolean);
  return `${text}\n\nThis is about several things at once. Look at them together, not one by one. You can read each chat through its link. Do not write to those chats and do not change their files unless I ask.\n\n${parts.join('\n\n')}`;
}
