// How much of each plan is used, from what T3 knows about its providers. T3 also sends accounts and settings
// along: nothing of that may leave this file.

const NAMES = { codex: 'Codex', claudeAgent: 'Claude', claude: 'Claude', antigravity: 'Antigravity', cursor: 'Cursor', opencode: 'OpenCode' };
const PERIODS = [[/^(session|5[- ]?hours?)$/i, '5 hours'], [/^(weekly|week)$/i, 'Week'], [/^(monthly|month)$/i, 'Month'], [/^(daily|day)$/i, 'Day']];

const nameOf = (p) => {
  const own = String(p.displayName ?? '').trim();
  if (own && !own.includes('@')) return own.slice(0, 40);
  return NAMES[p.driver] ?? String(p.driver ?? 'Plan').replace(/^./, (c) => c.toUpperCase());
};

// T3 says "Weekly · Fable" and "Gemini Models · Weekly". Here the time always comes first: "Week, Fable".
export function windowName({ label, kind, windowDurationMins: minutes }) {
  const parts = String(label ?? '').split(/\s*[·•]\s*/).filter(Boolean);
  let period = '';
  const rest = parts.filter((part) => {
    const known = !period && PERIODS.find(([re]) => re.test(part));
    if (known) period = known[1];
    return !known;
  });
  if (kind === 'session' && minutes) period = minutes % 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'}`;
  period ||= { session: 'Session', weekly: 'Week', monthly: 'Month' }[kind] ?? '';
  return [period, ...rest.map((r) => r.replace(/ models$/i, ''))].filter(Boolean).join(', ') || 'Limit';
}

export function limitsOf(providers) {
  if (!Array.isArray(providers)) return [];
  return providers.flatMap((p) => {
    const windows = (p?.enabled === false ? [] : (p?.usageLimits?.windows ?? [])).filter((w) => Number.isFinite(w?.usedPercent)).map((w) => ({
      name: windowName(w),
      used: Math.min(100, Math.max(0, Math.round(w.usedPercent))),
      ...(Date.parse(w.resetsAt) ? { resetAt: w.resetsAt } : {}),
    }));
    return windows.length ? [{ id: String(p.instanceId ?? p.driver), name: nameOf(p), at: p.usageLimits.checkedAt ?? null, windows }] : [];
  });
}
