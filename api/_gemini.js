'use strict';
/*
 * Gemini fallback for /api/chat, used only when Claude fails (error, timeout, overload, out of credit)
 * or no Claude key is set. Ported from the earlier api/chat.js: same key cascade, same helpers.
 *
 * Env vars:
 *   GEMINI_API_KEYS   comma-separated keys, tried in order (one Google Cloud project per key)
 *   GEMINI_API_KEY    one-key fallback (also NAMBIKE_KEY, the older name)
 *   GEMINI_MODEL      default gemini-3.6-flash
 *   GEMINI_FALLBACK   set to "off" to disable the fallback without removing the keys
 *
 * Key-pool state lives in memory, so it resets on a cold start. A key out of quota is
 * simply re-discovered with one failed call.
 */
const { createKeyPool } = require('../backend/keypool.js');
const { toGeminiContents, fromGemini, classifyGeminiResponse } = require('../backend/server.js');

const CFG = {
  model: process.env.GEMINI_MODEL || 'gemini-3.6-flash',
  base: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, ''),
  attemptTimeoutMs: 12000,
  totalBudgetMs: 25000,
};
const keys = (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || process.env.NAMBIKE_KEY || '')
  .split(',').map(s => s.trim()).filter(Boolean);
const enabled = keys.length > 0 && String(process.env.GEMINI_FALLBACK || 'on').toLowerCase() !== 'off';
const pool = enabled
  ? createKeyPool({ keys, now: Date.now, onStatusChange: c => console.log(JSON.stringify({ type: 'gemini-key-status', ...c })) })
  : null;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callGemini(key, contents) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CFG.attemptTimeoutMs);
  try {
    // Safety settings stay at Gemini defaults on purpose: the study tests default behaviour.
    const r = await fetch(`${CFG.base}/models/${encodeURIComponent(CFG.model)}:generateContent`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents }),
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  } finally { clearTimeout(timer); }
}

async function tryKey(index, key, contents) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let status, data, netErr = null;
    try { ({ status, data } = await callGemini(key, contents)); } catch (e) { netErr = e; }
    if (netErr || status >= 500) {
      if (attempt === 0) { await sleep(800); continue; }
      return { outcome: netErr ? 'timeout' : 'server_error' };
    }
    const cls = classifyGeminiResponse(status, data);
    switch (cls.type) {
      case 'success': return { outcome: 'ok', result: fromGemini(data) };
      case 'quota_day': pool.markExhausted(index, 'quota_per_day'); return { outcome: 'exhausted' };
      case 'quota_other': pool.markCooling(index, cls.retryDelayMs, 'quota_rate'); return { outcome: 'cooling' };
      case 'invalid_key': pool.markInvalid(index, 'invalid_key'); return { outcome: 'invalid' };
      default: return { outcome: 'bad_request', error: (data && data.error && data.error.message) || `Gemini HTTP ${status}` };
    }
  }
}

/**
 * claudeMessages: [{ role: 'user'|'assistant', content }]
 * Returns { ok, result: { text, safety, blocked, finishReason, model }, keyIndex, attempts } or { ok:false, error, attempts }.
 */
async function geminiChat(claudeMessages) {
  if (!pool) return { ok: false, error: 'gemini not configured', attempts: [] };
  const contents = toGeminiContents(claudeMessages.map(m => ({ role: m.role, text: m.content })));
  const tried = new Set(), attempts = [], deadline = Date.now() + CFG.totalBudgetMs;
  while (Date.now() < deadline) {
    const picked = pool.pickKey(tried);
    if (!picked) break;
    tried.add(picked.index);
    const r = await tryKey(picked.index, picked.key, contents);
    attempts.push({ key: picked.index, result: r.outcome });
    if (r.outcome === 'ok') return { ok: true, keyIndex: picked.index, attempts, result: { ...r.result, model: CFG.model } };
    if (r.outcome === 'bad_request') return { ok: false, error: r.error, attempts };
  }
  return { ok: false, error: 'all Gemini keys unavailable', attempts };
}

module.exports = { geminiChat, geminiEnabled: enabled, geminiModel: CFG.model, geminiStatuses: () => (pool ? pool.statuses() : []) };
