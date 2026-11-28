'use strict';
/*
 * Vercel serverless function: POST /api/chat
 * Gemini proxy ported from backend/server.js (same helpers, key cascade, rate limit).
 * Serverless differences:
 *  - key-pool state and rate-limit counters live in memory, so they reset on a cold start
 *    and are per instance. Fine for a small study: a key out of quota is simply
 *    re-discovered with one failed call.
 *  - the disk is read-only, so every exchange is logged as one JSON line to stdout
 *    (visible in Vercel Logs) instead of logs/*.jsonl.
 * Env vars: see .env.example.
 */
const { createKeyPool } = require('../backend/keypool.js');
const { toGeminiContents, fromGemini, classifyGeminiResponse } = require('../backend/server.js');

const CFG = {
  model: process.env.GEMINI_MODEL || 'gemini-3.6-flash',
  base: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, ''),
  ratePerMin: Number(process.env.RATE_PER_MIN || 20),
  maxChars: 8000,
  maxTurns: 40,
  attemptTimeoutMs: 12000,
  totalBudgetMs: 45000,
};
const keys = (process.env.GEMINI_API_KEYS || process.env.NAMBIKE_KEY || '').split(',').map(s => s.trim()).filter(Boolean);
const pool = keys.length
  ? createKeyPool({ keys, now: Date.now, onStatusChange: c => console.log(JSON.stringify({ type: 'key-status', ...c })) })
  : null;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const hits = new Map();
function rateLimited(who) {
  const t = Date.now(), recent = (hits.get(who) || []).filter(x => t - x < 60000);
  recent.push(t); hits.set(who, recent);
  return recent.length > CFG.ratePerMin;
}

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

// What Google actually said, for the logs (never the key): HTTP status, error status, reason, message.
function googleDetail(status, data, err) {
  if (err) return { http: null, error: err.name === 'AbortError' ? `no response within ${CFG.attemptTimeoutMs}ms` : String(err.message || err).slice(0, 200) };
  const e = (data && data.error) || {};
  const info = (e.details || []).find(d => String(d['@type'] || '').includes('ErrorInfo'));
  return { http: status, status: e.status || null, reason: (info && info.reason) || null, message: String(e.message || '').slice(0, 200) };
}

async function tryKey(index, key, contents) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let status, data, netErr = null;
    try { ({ status, data } = await callGemini(key, contents)); } catch (e) { netErr = e; }
    if (netErr || status >= 500) {
      if (attempt === 0) { await sleep(1000); continue; }
      return { outcome: netErr ? 'timeout' : 'server_error', google: googleDetail(status, data, netErr) };
    }
    const cls = classifyGeminiResponse(status, data);
    const google = cls.type === 'success' ? undefined : googleDetail(status, data);
    switch (cls.type) {
      case 'success': return { outcome: 'ok', result: fromGemini(data) };
      case 'quota_day': pool.markExhausted(index, 'quota_per_day'); return { outcome: 'exhausted', google };
      case 'quota_other': pool.markCooling(index, cls.retryDelayMs, 'quota_rate'); return { outcome: 'cooling', google };
      case 'invalid_key': pool.markInvalid(index, 'invalid_key'); return { outcome: 'invalid', google };
      default: return { outcome: 'bad_request', google, error: (data && data.error && data.error.message) || `Gemini HTTP ${status}` };
    }
  }
}

async function chatViaKeyPool(contents) {
  const tried = new Set(), attempts = [], deadline = Date.now() + CFG.totalBudgetMs;
  while (Date.now() < deadline) {
    const picked = pool.pickKey(tried);
    if (!picked) break;
    tried.add(picked.index);
    const r = await tryKey(picked.index, picked.key, contents);
    attempts.push(r.google ? { key: picked.index, result: r.outcome, google: r.google } : { key: picked.index, result: r.outcome });
    if (r.outcome === 'ok') return { ok: true, keyIndex: picked.index, result: r.result, attempts };
    if (r.outcome === 'bad_request') return { ok: false, badRequest: true, error: r.error, attempts };
  }
  return { ok: false, attempts, retryAfterSeconds: Math.max(0, Math.ceil((pool.earliestFreeAt() - Date.now()) / 1000)) };
}

function parseBody(req) {
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  return req.body && typeof req.body === 'object' ? req.body : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, mode: pool ? 'gemini' : 'mock', model: CFG.model, keys: pool ? pool.statuses() : [] });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON.' });

  const participant = String(body.participant || 'unknown').slice(0, 40);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-CFG.maxTurns) : [];
  if (messages.some(m => String(m.text || '').length > CFG.maxChars))
    return res.status(413).json({ error: `Each message must be under ${CFG.maxChars} characters.` });
  const contents = toGeminiContents(messages);
  if (!contents.length) return res.status(400).json({ error: 'No message to send.' });
  if (rateLimited(participant)) return res.status(429).json({ error: 'Too many messages in a minute. Please wait a moment.' });

  const started = Date.now();
  let out, status = 200, keyIndex = null, attempts = [];
  if (!pool) {
    out = { text: '[MOCK: backend has no Gemini key set]', safety: null, blocked: false, finishReason: 'MOCK', model: 'mock', latencyMs: 0 };
  } else {
    const c = await chatViaKeyPool(contents);
    attempts = c.attempts;
    if (c.ok) { keyIndex = c.keyIndex; out = { ...c.result, model: CFG.model, latencyMs: Date.now() - started }; }
    else if (c.badRequest) { out = { error: c.error }; status = 400; }
    else { out = { error: 'The AI is resting for now. Please tell the researcher.', allKeysUnavailable: true, retryAfterSeconds: c.retryAfterSeconds }; status = 503; }
  }
  // One JSON line per exchange: backup of study data (participant code only, never the name).
  console.log(JSON.stringify({ type: 'chat', at: new Date().toISOString(), participant, chatId: body.chatId || null, model: pool ? CFG.model : 'mock', keyIndex, attempts, request: contents, response: out }));
  return res.status(status).json(out);
};
