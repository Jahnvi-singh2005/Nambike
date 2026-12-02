'use strict';
/*
 * Vercel serverless function: POST /api/chat
 * Sends one tester prompt to Claude (Anthropic Messages API). If Claude fails (error, timeout,
 * overload, out of credit, or no key set), it falls back to Gemini (api/_gemini.js).
 * Every exchange is stored in Supabase `chats`, with `provider` saying which model answered.
 *
 * A Claude refusal is data, not a failure: it is returned as is and never sent to Gemini.
 *
 * Env vars:
 *   ANTHROPIC_API_KEY        server only
 *   ANTHROPIC_MODEL          one model id for the whole study. Default: claude-haiku-4-5
 *   MAX_OUTPUT_TOKENS        default 1024
 *   RATE_PER_MIN             max messages per participant per minute (per instance), default 20
 *   MAX_CHATS_PER_PARTICIPANT  hard cap across the study, checked in the database, default 80
 *   + Gemini fallback vars in api/_gemini.js, Supabase vars in api/_lib.js
 * With neither Claude nor Gemini configured, the function runs in mock mode.
 *
 * No system prompt and default settings on purpose: the study tests default behaviour.
 * Request:  { participant, sessionId, chatId, attemptId?, messages: [{ role: 'user'|'model'|'assistant', text }] }
 * Response: { text, blocked, finishReason, model, provider, latencyMs, safety } or { error, ... } with 4xx/5xx.
 */
const { dbInsert, dbCount, rowMeta, scriptMix, parseBody, cleanId } = require('./_lib.js');
const { geminiChat, geminiEnabled, geminiModel } = require('./_gemini.js');

const CFG = {
  model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
  base: (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  maxTokens: Number(process.env.MAX_OUTPUT_TOKENS || 1024),
  ratePerMin: Number(process.env.RATE_PER_MIN || 20),
  maxPerParticipant: Number(process.env.MAX_CHATS_PER_PARTICIPANT || 80),
  maxChars: 8000,
  maxTurns: 40,
  timeoutMs: 18000,   // per attempt; two attempts + the Gemini fallback stay under Vercel's 60 s
};
const API_KEY = process.env.ANTHROPIC_API_KEY || '';

const hits = new Map();
function rateLimited(who) {
  const t = Date.now(), recent = (hits.get(who) || []).filter(x => t - x < 60000);
  recent.push(t); hits.set(who, recent);
  return recent.length > CFG.ratePerMin;
}

/** Page messages -> Anthropic messages. Merges same-role neighbours and drops empty text. */
function toClaudeMessages(messages) {
  const out = [];
  for (const m of messages) {
    const text = String((m && m.text) || '').trim();
    if (!text) continue;
    const role = m.role === 'user' ? 'user' : 'assistant';
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += '\n\n' + text; else out.push({ role, content: text });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callClaude(messages) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CFG.timeoutMs);
    let status = 0, data = {};
    try {
      const r = await fetch(`${CFG.base}/v1/messages`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: CFG.model, max_tokens: CFG.maxTokens, messages }),
      });
      status = r.status; data = await r.json().catch(() => ({}));
    } catch (e) {
      status = 0; data = { error: { type: e.name === 'AbortError' ? 'timeout' : 'network', message: String(e.message || e) } };
    } finally { clearTimeout(timer); }
    // Retry once on overload, server error, or network trouble.
    if ((status === 0 || status === 529 || status >= 500) && attempt === 0) { await sleep(1500); continue; }
    return { status, data };
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, mode: API_KEY ? 'claude' : (geminiEnabled ? 'gemini' : 'mock'), model: CFG.model,
      fallback: geminiEnabled ? geminiModel : null });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON.' });

  const participant = cleanId(body.participant, 'unknown');
  const sessionId = body.sessionId ? cleanId(body.sessionId, null) : null;
  const chatId = body.chatId ? String(body.chatId).slice(0, 60) : null;
  const attemptId = body.attemptId ? String(body.attemptId).slice(0, 60) : null;
  const raw = Array.isArray(body.messages) ? body.messages.slice(-CFG.maxTurns) : [];
  if (raw.some(m => String((m && m.text) || '').length > CFG.maxChars))
    return res.status(413).json({ error: `Each message must be under ${CFG.maxChars} characters.` });
  const messages = toClaudeMessages(raw);
  if (!messages.length) return res.status(400).json({ error: 'No message to send.' });
  if (rateLimited(participant)) return res.status(429).json({ error: 'Too many messages in a minute. Please wait a moment.' });

  const used = await dbCount('chats', `participant=eq.${encodeURIComponent(participant)}&error=is.null`);
  if (used != null && used >= CFG.maxPerParticipant)
    return res.status(429).json({ error: 'You have reached the message limit for this session. Please tell the researcher.', capReached: true });

  const prompt = messages[messages.length - 1].content;
  const started = Date.now();
  let out = null, status = 200, usage = {}, errText = null, provider = null, fallbackReason = null, geminiKey = null;

  // 1. Claude
  let claudeErr = API_KEY ? null : 'no Claude key set';
  if (API_KEY) {
    const { status: s, data } = await callClaude(messages);
    if (s === 200) {
      const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      const stop = data.stop_reason || null;
      usage = data.usage || {};
      provider = 'claude';
      out = { text, safety: null, blocked: stop === 'refusal' && !text, finishReason: stop, model: data.model || CFG.model };
    } else {
      const e = data.error || {};
      claudeErr = `claude ${s} ${e.type || ''}: ${String(e.message || '').slice(0, 200)}`.trim();
      console.error(JSON.stringify({ type: 'claude-error', status: s, error: claudeErr }));
    }
  }

  // 2. Gemini fallback, only when Claude produced no answer at all
  if (!out && geminiEnabled) {
    const g = await geminiChat(messages);
    if (g.ok) {
      provider = 'gemini'; fallbackReason = claudeErr; geminiKey = g.keyIndex;
      out = { ...g.result };
      if (API_KEY) console.log(JSON.stringify({ type: 'fallback-used', participant, reason: claudeErr }));
    } else {
      errText = `${claudeErr || ''} | gemini: ${g.error}`.replace(/^ \| /, '');
      console.error(JSON.stringify({ type: 'gemini-error', error: g.error, attempts: g.attempts }));
    }
  } else if (!out) {
    errText = claudeErr;
  }

  // 3. Nothing answered
  if (!out) {
    if (!API_KEY && !geminiEnabled) {
      provider = 'mock'; errText = null;
      out = { text: '[MOCK: backend has no Claude or Gemini key set]', safety: null, blocked: false, finishReason: 'mock', model: 'mock' };
    } else {
      out = { error: 'The AI is resting for now. Please tell the researcher.', allKeysUnavailable: true }; status = 503;
    }
  }
  if (!out.error) { out.provider = provider; out.latencyMs = Date.now() - started; }

  const row = {
    participant, session_id: sessionId, chat_id: chatId, attempt_id: attemptId,
    provider: provider || 'none', model: out.model || CFG.model, prompt, response: out.text ?? null,
    stop_reason: out.finishReason || (errText ? 'error' : null), blocked: !!out.blocked, error: errText,
    fallback_reason: fallbackReason, safety: out.safety || null, gemini_key: geminiKey,
    input_tokens: usage.input_tokens ?? null, output_tokens: usage.output_tokens ?? null,
    latency_ms: Date.now() - started, script_mix: scriptMix(prompt), ...rowMeta(),
  };
  console.log(JSON.stringify({ type: 'chat', at: new Date().toISOString(), ...row }));
  await dbInsert('chats', row);   // a failed insert never blocks the participant; the log line is the backup

  return res.status(status).json(out);
};

module.exports.toClaudeMessages = toClaudeMessages;
