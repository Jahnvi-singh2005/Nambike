'use strict';
/*
 * Cascades across several Gemini API keys so the backend can keep answering
 * once one free-tier key/project runs out, instead of showing a raw error.
 *
 * Keys are referred to only by their 1-based index (#1, #2, ...) everywhere
 * outside this file. The actual key string never leaves createKeyPool.
 */
const fs = require('fs');
const path = require('path');

// --- America/Los_Angeles midnight, as a UTC timestamp (handles DST) --------
function laOffsetMinutes(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset',
  }).formatToParts(date);
  const raw = (parts.find(p => p.type === 'timeZoneName') || {}).value || 'GMT-08:00';
  const m = raw.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  if (!m) return -480;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] || 0));
}
function laDateParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = t => Number(parts.find(p => p.type === t).value);
  return { y: get('year'), m: get('month'), d: get('day') };
}
// Next midnight in America/Los_Angeles, as a UTC ms timestamp.
function nextPacificMidnight(nowMs) {
  const { y, m, d } = laDateParts(new Date(nowMs));
  const base = Date.UTC(y, m - 1, d + 1, 0, 0, 0);
  let candidate = base;
  for (let i = 0; i < 2; i++) {
    const offsetMin = laOffsetMinutes(new Date(candidate));
    candidate = base - offsetMin * 60000;
  }
  return candidate;
}

function refresh(entry, nowMs) {
  if ((entry.status === 'cooling' || entry.status === 'exhausted') && entry.until !== null && nowMs >= entry.until) {
    entry.status = 'ok';
    entry.until = null;
  }
}

function atomicWrite(file, text) {
  const tmp = `${file}.tmp${process.pid}-${Math.random().toString(36).slice(2)}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// keys: array of raw key strings, in cascade order (index 1 = keys[0]).
function createKeyPool({ keys, stateFile = null, now = () => Date.now(), onStatusChange = () => {} }) {
  const entries = keys.map((key, i) => ({ index: i + 1, key, status: 'ok', until: null }));

  function load() {
    if (!stateFile || !fs.existsSync(stateFile)) return;
    let saved;
    try { saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')); }
    catch { return; } // corrupt/partial state file: start clean rather than crash
    const nowMs = now();
    for (const s of (saved && saved.keys) || []) {
      const e = entries.find(x => x.index === s.index);
      if (!e) continue;
      e.status = s.status;
      e.until = s.until ?? null;
      refresh(e, nowMs);
    }
  }

  function save() {
    if (!stateFile) return;
    try {
      fs.mkdirSync(path.dirname(stateFile), { recursive: true });
      atomicWrite(stateFile, JSON.stringify({
        keys: entries.map(e => ({ index: e.index, status: e.status, until: e.until })),
      }, null, 2));
    } catch (err) { console.error('Could not write backend/state/keys.json:', err.message); }
  }

  load();

  function setStatus(index, status, until, reason) {
    const e = entries.find(x => x.index === index);
    if (!e) return;
    const from = e.status;
    e.status = status;
    e.until = until == null ? null : until;
    save();
    if (from !== status) {
      onStatusChange({ at: new Date(now()).toISOString(), key: index, from, to: status, until: e.until, reason });
    }
  }

  // Lowest-numbered usable ('ok') key not in `excluded`. Statuses are refreshed
  // against the current clock first, so an expired cooldown/exhaustion clears
  // itself (and a restart drops entries whose time has already passed).
  function pickKey(excluded = new Set()) {
    const nowMs = now();
    for (const e of entries) refresh(e, nowMs);
    const usable = entries.find(e => e.status === 'ok' && !excluded.has(e.index));
    return usable ? { index: usable.index, key: usable.key } : null;
  }

  function markExhausted(index, reason) { setStatus(index, 'exhausted', nextPacificMidnight(now()), reason); }
  function markCooling(index, delayMs, reason) { setStatus(index, 'cooling', now() + Math.max(0, delayMs), reason); }
  function markInvalid(index, reason) { setStatus(index, 'invalid', null, reason); }

  function statuses() {
    const nowMs = now();
    for (const e of entries) refresh(e, nowMs);
    return entries.map(e => ({ index: e.index, status: e.status, until: e.until }));
  }

  // Earliest time (ms) any non-invalid key frees up; used for the 503's retryAfterSeconds.
  function earliestFreeAt() {
    const nowMs = now();
    const times = entries.filter(e => e.status !== 'invalid' && e.until != null).map(e => e.until);
    return times.length ? Math.min(...times) : nowMs;
  }

  return { pickKey, markExhausted, markCooling, markInvalid, statuses, earliestFreeAt, size: entries.length };
}

module.exports = { createKeyPool, nextPacificMidnight };
