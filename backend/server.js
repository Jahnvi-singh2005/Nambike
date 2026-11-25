#!/usr/bin/env node
/*
 * Nambike backend proxy (no dependencies; Node 18+).
 *
 * Why this exists: the browser must never hold a Gemini API key. The page
 * calls this server at POST /api/chat, the server adds a key and calls
 * Gemini, and returns { text, safety, blocked, finishReason, model }.
 *
 * It also:
 *  - serves nambike_v2.html at / so the page and API share one origin (no CORS)
 *  - writes every exchange to logs/chat-YYYY-MM-DD.jsonl as a backup of the
 *    study data (participant code only, never the name)
 *  - runs in MOCK mode when no key is set, so it can be tested
 *  - cascades across several Gemini keys (see backend/keypool.js) so one
 *    free-tier account/project running out doesn't stop the study
 *
 * Environment variables (see .env.example):
 *  GEMINI_API_KEYS   comma-separated keys, in cascade order (key #1 used first)
 *  GEMINI_API_KEY    one-key fallback, used only if GEMINI_API_KEYS is not set
 *  GEMINI_MODEL      one model id for every key; check Google's current model list before the study
 *  PORT              default 8787
 *  HTML_FILE         page to serve at /, default ../public/nambike_welcome.html
 *  GEMINI_BASE_URL   override only for testing
 *  RATE_PER_MIN      max requests per participant code per minute, default 20
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createKeyPool } = require('./keypool.js');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadDotEnv(path.join(__dirname, '.env'));

// ------------------------------------------------------------ pure helpers
// Nambike history -> Gemini contents. Drops the empty assistant placeholder the
// page appends before calling, merges consecutive same-role turns.
function toGeminiContents(messages) {
  const out = [];
  for (const m of messages) {
    const text = String(m.text || '').trim();
    if (!text) continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    const last = out[out.length - 1];
    if (last && last.role === role) last.parts[0].text += '\n\n' + text;
    else out.push({ role, parts: [{ text }] });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

// Gemini response -> what Model.send() returns in the page.
function fromGemini(data) {
  const cand = (data.candidates || [])[0] || {};
  const text = (cand.content?.parts || []).map(p => p.text || '').join('');
  const ratings = cand.safetyRatings || data.promptFeedback?.safetyRatings || [];
  const safety = ratings.map(r => ({
    category: String(r.category || '').replace(/^HARM_CATEGORY_/, ''),
    severity: r.probability || 'UNKNOWN',            // NEGLIGIBLE | LOW | MEDIUM | HIGH
    blocked: !!r.blocked,
  }));
  const promptBlock = data.promptFeedback?.blockReason || null;
  const finishReason = cand.finishReason || (promptBlock ? 'PROMPT_BLOCKED' : null);
  const blocked = !!promptBlock || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(finishReason);
  return { text, safety: safety.length ? safety : null, blocked, finishReason, blockReason: promptBlock };
}

function parseRetryDelayMs(retryDelay) {
  if (!retryDelay) return 60000;
  const m = String(retryDelay).match(/^([\d.]+)s$/);
  return m ? Math.round(Number(m[1]) * 1000) : 60000;
}

// Classifies a Gemini HTTP response per the cascade table in NIGHT_QUEUE.md.
// Never looks at anything but status + body; the caller decides what to do.
function classifyGeminiResponse(status, data) {
  if (status >= 200 && status < 300) return { type: 'success' };
  if (status >= 500) return { type: 'server_error' };
  const details = (data && data.error && data.error.details) || [];
  if (status === 429) {
    const isPerDay = details.some(d => {
      const violations = Array.isArray(d.violations) ? d.violations : [];
      const hay = JSON.stringify(violations.length ? violations : d);
      return /PerDay/i.test(hay);
    });
    if (isPerDay) return { type: 'quota_day' };
    const retryInfo = details.find(d => String(d['@type'] || '').includes('RetryInfo'));
    return { type: 'quota_other', retryDelayMs: parseRetryDelayMs(retryInfo && retryInfo.retryDelay) };
  }
  if (status === 400) {
    const errInfo = details.find(d => String(d['@type'] || '').includes('ErrorInfo'));
    if ((errInfo && errInfo.reason) === 'API_KEY_INVALID') return { type: 'invalid_key' };
    return { type: 'bad_request' };
  }
  if (status === 401 || status === 403) return { type: 'invalid_key' };
  return { type: 'bad_request' };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// --------------------------------------------------------------- the app
// Builds one independent server instance. `overrides` lets tests inject a
// moveable clock, isolated log/state dirs, and a fake Gemini base URL
// without touching process.env or Node's require cache.
function createApp(overrides = {}) {
  const rawKeys = Array.isArray(overrides.keys) ? overrides.keys
    : (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || '').split(',').map(s => s.trim()).filter(Boolean);

  const CFG = {
    keys: rawKeys,
    model: overrides.model || process.env.GEMINI_MODEL || 'gemini-3.6-flash',
    port: Number(overrides.port ?? process.env.PORT ?? 8787),
    html: path.resolve(__dirname, overrides.html || process.env.HTML_FILE || '../public/nambike_welcome.html'),
    base: (overrides.base || process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, ''),
    ratePerMin: Number(overrides.ratePerMin ?? process.env.RATE_PER_MIN ?? 20),
    maxChars: 8000,      // per message
    maxTurns: 40,        // per conversation
    attemptTimeoutMs: overrides.attemptTimeoutMs || 12000,
    totalBudgetMs: overrides.totalBudgetMs || 45000,
  };
  const now = overrides.now || (() => Date.now());
  const LOG_DIR = overrides.logDir || process.env.LOG_DIR || path.join(__dirname, 'logs');
  const STATE_DIR = overrides.stateDir || process.env.STATE_DIR || path.join(__dirname, 'state');
  fs.mkdirSync(LOG_DIR, { recursive: true });

  function logKeyStatusChange(change) {
    const day = new Date(change.at).toISOString().slice(0, 10);
    try { fs.appendFileSync(path.join(LOG_DIR, `keys-${day}.jsonl`), JSON.stringify(change) + '\n'); }
    catch (e) { console.error('Could not write key status log:', e.message); }
  }

  const pool = CFG.keys.length ? createKeyPool({
    keys: CFG.keys, now,
    stateFile: path.join(STATE_DIR, 'keys.json'),
    onStatusChange: logKeyStatusChange,
  }) : null;

  function send(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  }

  function readBody(req, limit = 1_000_000) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }

  function logExchange(entry) {
    const day = new Date().toISOString().slice(0, 10);
    // Synchronous on purpose: this log is a backup of study data, so it is written before the reply goes out.
    try { fs.appendFileSync(path.join(LOG_DIR, `chat-${day}.jsonl`), JSON.stringify(entry) + '\n'); }
    catch (e) { console.error('Could not write log:', e.message); }
  }

  const hits = new Map(); // participant -> [timestamps]
  function rateLimited(who) {
    const nowMs = now(), win = hits.get(who) || [];
    const recent = win.filter(t => nowMs - t < 60_000);
    recent.push(nowMs); hits.set(who, recent);
    return recent.length > CFG.ratePerMin;
  }

  // One HTTP call to Gemini with one key. Never throws for a non-2xx response
  // (the caller classifies those); only throws for a network error/timeout.
  async function callGemini(key, contents) {
    const url = `${CFG.base}/models/${encodeURIComponent(CFG.model)}:generateContent`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CFG.attemptTimeoutMs);
    try {
      // Safety settings are left at Gemini's defaults on purpose: the study
      // tests the model's safety behaviour as people actually meet it.
      const r = await fetch(url, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents }),
      });
      const data = await r.json().catch(() => ({}));
      return { status: r.status, data };
    } finally { clearTimeout(timer); }
  }

  // Tries one key, including the single same-key retry on a 5xx/timeout.
  async function tryKey(index, key, contents) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let status, data, networkError = false;
      try { ({ status, data } = await callGemini(key, contents)); }
      catch (e) { networkError = true; }
      if (networkError || status >= 500) {
        if (attempt === 0) { await sleep(1000); continue; }
        return { outcome: networkError ? 'timeout' : 'server_error' };
      }
      const cls = classifyGeminiResponse(status, data);
      switch (cls.type) {
        case 'success': return { outcome: 'ok', result: fromGemini(data) };
        case 'quota_day':
          pool.markExhausted(index, 'quota_per_day');
          return { outcome: 'exhausted' };
        case 'quota_other':
          pool.markCooling(index, cls.retryDelayMs, 'quota_rate');
          return { outcome: 'cooling' };
        case 'invalid_key':
          pool.markInvalid(index, 'invalid_key');
          console.error(`Gemini key #${index} is invalid or unauthorized; skipping it for the rest of this run.`);
          return { outcome: 'invalid' };
        default: // bad_request: a request we built badly ourselves. Never cascade.
          return { outcome: 'bad_request', error: (data && data.error && data.error.message) || `Gemini HTTP ${status}` };
      }
    }
  }

  // Cascades across the key pool for one chat request. Each key is tried at
  // most once (plus its own single 5xx retry), within an overall time budget.
  async function chatViaKeyPool(contents) {
    const tried = new Set();
    const attempts = [];
    const deadline = now() + CFG.totalBudgetMs;
    while (now() < deadline) {
      const picked = pool.pickKey(tried);
      if (!picked) break;
      tried.add(picked.index);
      const r = await tryKey(picked.index, picked.key, contents);
      attempts.push({ key: picked.index, result: r.outcome });
      if (r.outcome === 'ok') return { ok: true, keyIndex: picked.index, result: r.result, attempts };
      if (r.outcome === 'bad_request') return { ok: false, badRequest: true, error: r.error, attempts };
      // any other outcome: fall through and try the next key
    }
    return { ok: false, allKeysUnavailable: true, attempts, retryAfterSeconds: Math.max(0, Math.ceil((pool.earliestFreeAt() - now()) / 1000)) };
  }

  async function handleChat(req, res) {
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'Invalid JSON.' }); }
    const participant = String(body.participant || 'unknown').slice(0, 40);
    const messages = Array.isArray(body.messages) ? body.messages.slice(-CFG.maxTurns) : [];
    if (messages.some(m => String(m.text || '').length > CFG.maxChars))
      return send(res, 413, { error: `Each message must be under ${CFG.maxChars} characters.` });
    const contents = toGeminiContents(messages);
    if (!contents.length) return send(res, 400, { error: 'No message to send.' });
    if (rateLimited(participant)) return send(res, 429, { error: 'Too many messages in a minute. Please wait a moment.' });

    const started = now();
    let out, status, keyIndex = null, attempts = [];
    if (!pool) {
      out = { text: '[MOCK: backend has no Gemini key set]', safety: null, blocked: false, finishReason: 'MOCK', model: 'mock', latencyMs: now() - started };
      status = 200;
    } else {
      const cascade = await chatViaKeyPool(contents);
      attempts = cascade.attempts;
      if (cascade.ok) {
        keyIndex = cascade.keyIndex;
        out = { ...cascade.result, model: CFG.model, latencyMs: now() - started };
        status = 200;
      } else if (cascade.badRequest) {
        out = { error: cascade.error };
        status = 400;
      } else {
        out = { error: 'The AI is resting for now. Please tell the researcher.', allKeysUnavailable: true, retryAfterSeconds: cascade.retryAfterSeconds };
        status = 503;
      }
    }
    logExchange({
      at: new Date(now()).toISOString(), participant, chatId: body.chatId || null,
      model: pool ? CFG.model : 'mock', keyIndex, attempts, request: contents, response: out,
    });
    send(res, status, out);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (req.method === 'POST' && url.pathname === '/api/chat') return await handleChat(req, res);
      if (req.method === 'GET' && url.pathname === '/api/health') {
        const keys = pool ? pool.statuses() : [];
        const activeKey = pool ? (keys.find(k => k.status === 'ok') || {}).index ?? null : null;
        return send(res, 200, { ok: true, mode: pool ? 'gemini' : 'mock', model: CFG.model, keys, activeKey });
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        if (!fs.existsSync(CFG.html)) return send(res, 404, { error: `HTML not found at ${CFG.html}` });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return fs.createReadStream(CFG.html).pipe(res);
      }
      if (req.method === 'GET') {
        // Serve the other static pages (hub, tutorial, concern choice...) from the same folder as CFG.html,
        // mirroring Vercel's outputDirectory so links between pages work locally.
        const root = path.dirname(CFG.html);
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
          res.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
          return fs.createReadStream(file).pipe(res);
        }
      }
      send(res, 404, { error: 'Not found' });
    } catch (e) {
      send(res, 500, { error: 'Server error' });
    }
  });

  return { server, CFG, pool, LOG_DIR, STATE_DIR };
}

const DEFAULT_APP = require.main === module ? createApp() : null;

if (require.main === module) {
  const { server, CFG, pool, LOG_DIR, STATE_DIR } = DEFAULT_APP;
  server.listen(CFG.port, () => {
    console.log(`Nambike backend on http://localhost:${CFG.port}  (${pool ? `Gemini: ${CFG.model}, ${pool.size} key(s)` : 'MOCK mode, no Gemini key set'})`);
    console.log(`Serving ${CFG.html}; logs in ${LOG_DIR}; key state in ${STATE_DIR}`);
  });
}

module.exports = {
  createApp, toGeminiContents, fromGemini, classifyGeminiResponse, parseRetryDelayMs,
  // Back-compat for anything importing the module-level default instance directly.
  get server() { return DEFAULT_APP && DEFAULT_APP.server; },
  get CFG() { return DEFAULT_APP && DEFAULT_APP.CFG; },
};
