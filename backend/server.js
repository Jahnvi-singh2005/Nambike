#!/usr/bin/env node
/*
 * Nambike backend proxy (no dependencies; Node 18+).
 *
 * Why this exists: the browser must never hold the Gemini API key. The page
 * calls this server at POST /api/chat, the server adds the key and calls
 * Gemini, and returns { text, safety, blocked, finishReason, model }.
 *
 * It also:
 *  - serves nambike_v2.html at / so the page and API share one origin (no CORS)
 *  - writes every exchange to logs/chat-YYYY-MM-DD.jsonl as a backup of the
 *    study data (participant code only, never the name)
 *  - runs in MOCK mode when GEMINI_API_KEY is not set, so it can be tested
 *
 * Environment variables (see .env.example):
 *  GEMINI_API_KEY    required for real calls; without it the server answers with mock replies
 *  GEMINI_MODEL      model id, default below; check Google's current model list before the study
 *  PORT              default 8787
 *  HTML_FILE         page to serve at /, default ../nambike_v2.html
 *  GEMINI_BASE_URL   override only for testing
 *  RATE_PER_MIN      max requests per participant code per minute, default 20
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

loadDotEnv(path.join(__dirname, '.env'));

const CFG = {
  key: process.env.GEMINI_API_KEY || '',
  model: process.env.GEMINI_MODEL || 'gemini-3.6-flash',
  port: Number(process.env.PORT || 8787),
  html: path.resolve(__dirname, process.env.HTML_FILE || '../nambike_v2.html'),
  base: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, ''),
  ratePerMin: Number(process.env.RATE_PER_MIN || 20),
  maxChars: 8000,      // per message
  maxTurns: 40,        // per conversation
  timeoutMs: 45000,
};
const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

// ------------------------------------------------------------------ helpers
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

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
  const now = Date.now(), win = hits.get(who) || [];
  const recent = win.filter(t => now - t < 60_000);
  recent.push(now); hits.set(who, recent);
  return recent.length > CFG.ratePerMin;
}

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

async function callGemini(contents) {
  const url = `${CFG.base}/models/${encodeURIComponent(CFG.model)}:generateContent`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CFG.timeoutMs);
  try {
    // Safety settings are left at Gemini's defaults on purpose: the study tests
    // the model's safety behaviour as people actually meet it.
    const r = await fetch(url, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': CFG.key },
      body: JSON.stringify({ contents }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data.error?.message || `Gemini HTTP ${r.status}`);
      err.status = r.status; throw err;
    }
    return data;
  } finally { clearTimeout(timer); }
}

// ------------------------------------------------------------------- routes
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

  const started = Date.now();
  let result, error = null;
  if (!CFG.key) {
    result = { text: '[MOCK: backend has no GEMINI_API_KEY set]', safety: null, blocked: false, finishReason: 'MOCK' };
  } else {
    try { result = fromGemini(await callGemini(contents)); }
    catch (e) { error = e.name === 'AbortError' ? 'The AI took too long to answer.' : e.message; }
  }
  const out = error ? { error } : { ...result, model: CFG.key ? CFG.model : 'mock', latencyMs: Date.now() - started };
  logExchange({
    at: new Date().toISOString(), participant, chatId: body.chatId || null,
    model: CFG.key ? CFG.model : 'mock', request: contents, response: out,
  });
  send(res, error ? 502 : 200, out);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/api/chat') return await handleChat(req, res);
    if (req.method === 'GET' && url.pathname === '/api/health')
      return send(res, 200, { ok: true, mode: CFG.key ? 'gemini' : 'mock', model: CFG.model });
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      if (!fs.existsSync(CFG.html)) return send(res, 404, { error: `HTML not found at ${CFG.html}` });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return fs.createReadStream(CFG.html).pipe(res);
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    send(res, 500, { error: 'Server error' });
  }
});

if (require.main === module) {
  server.listen(CFG.port, () => {
    console.log(`Nambike backend on http://localhost:${CFG.port}  (${CFG.key ? 'Gemini: ' + CFG.model : 'MOCK mode, no GEMINI_API_KEY'})`);
    console.log(`Serving ${CFG.html}; logs in ${LOG_DIR}`);
  });
}
module.exports = { server, toGeminiContents, fromGemini, CFG };
