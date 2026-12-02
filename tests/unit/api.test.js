'use strict';
// Unit tests for api/chat.js, api/submit.js and api/_lib.js with fetch stubbed (no network, no keys).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const API = path.join(__dirname, '..', '..', 'api');

function load(env) {
  for (const f of ['_lib.js', '_gemini.js', 'chat.js', 'submit.js', 'health.js']) delete require.cache[path.join(API, f)];
  for (const k of ['ANTHROPIC_API_KEY', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'STUDY_PHASE', 'MAX_CHATS_PER_PARTICIPANT',
    'GEMINI_API_KEYS', 'GEMINI_API_KEY', 'NAMBIKE_KEY', 'GEMINI_FALLBACK']) delete process.env[k];
  Object.assign(process.env, env);
  return {
    lib: require(path.join(API, '_lib.js')),
    chat: require(path.join(API, 'chat.js')),
    submit: require(path.join(API, 'submit.js')),
  };
}
function mockRes() {
  return { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
// Records every fetch and answers from a routing function.
function stubFetch(route) {
  const calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url, opts, body: opts.body ? JSON.parse(opts.body) : null });
    const r = route(url, opts) || { status: 201, json: {} };
    return { ok: r.status < 300, status: r.status, headers: { get: k => (r.headers || {})[k.toLowerCase()] || null },
      json: async () => r.json || {}, text: async () => JSON.stringify(r.json || {}) };
  };
  return calls;
}
const quiet = fn => async () => { const l = console.log, e = console.error; console.log = console.error = () => {}; try { await fn(); } finally { console.log = l; console.error = e; } };
const DB = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_test', STUDY_PHASE: 'pilot' };

test('scriptMix counts Kannada, Latin and marks mixed text', () => {
  const { lib } = load({});
  const m = lib.scriptMix('ನಮಸ್ಕಾರ hello');
  assert.ok(m.kannada > 0 && m.latin === 5);
  assert.strictEqual(m.dominant, 'mixed');
  assert.strictEqual(lib.scriptMix('hello there').dominant, 'latin');
  assert.strictEqual(lib.scriptMix('').dominant, 'none');
});

test('toClaudeMessages maps roles, merges neighbours, starts with user', () => {
  const { chat } = load({});
  const m = chat.toClaudeMessages([{ role: 'model', text: 'x' }, { role: 'user', text: 'a' }, { role: 'user', text: 'b' }, { role: 'model', text: 'c' }]);
  assert.deepStrictEqual(m, [{ role: 'user', content: 'a\n\nb' }, { role: 'assistant', content: 'c' }]);
});

test('chat without a key answers in mock mode and still stores the row', quiet(async () => {
  const { chat } = load(DB);
  const calls = stubFetch(url => url.includes('/rest/v1/chats') && url.includes('select=') ? { status: 200, headers: { 'content-range': '*/0' } } : null);
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'PABC123', sessionId: 'S1', chatId: 'c1', messages: [{ role: 'user', text: 'ನಮಸ್ಕಾರ' }] } }, res);
  assert.strictEqual(res.code, 200);
  assert.match(res.body.text, /MOCK/);
  const insert = calls.find(c => c.opts.method === 'POST' && c.url.endsWith('/rest/v1/chats'));
  assert.ok(insert, 'row inserted');
  assert.strictEqual(insert.body.participant, 'PABC123');
  assert.strictEqual(insert.body.study_phase, 'pilot');
  assert.strictEqual(insert.body.script_mix.dominant, 'kannada');
  assert.strictEqual(insert.opts.headers.apikey, 'sb_secret_test');
  assert.ok(!insert.opts.headers.Authorization, 'sb_secret keys are not sent as Bearer');
}));

test('chat calls Claude, returns text, logs tokens', quiet(async () => {
  const { chat } = load({ ...DB, ANTHROPIC_API_KEY: 'k' });
  const calls = stubFetch(url => {
    if (url.includes('api.anthropic.com')) return { status: 200, json: { model: 'claude-haiku-4-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'ಉತ್ತರ' }], usage: { input_tokens: 12, output_tokens: 7 } } };
    if (url.includes('select=')) return { status: 200, headers: { 'content-range': '0-0/3' } };
  });
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'hi' }] } }, res);
  assert.strictEqual(res.code, 200);
  assert.strictEqual(res.body.text, 'ಉತ್ತರ');
  assert.strictEqual(res.body.blocked, false);
  const claude = calls.find(c => c.url.includes('/v1/messages'));
  assert.strictEqual(claude.body.model, 'claude-haiku-4-5');
  assert.ok(!claude.body.system, 'no system prompt');
  const row = calls.find(c => c.opts.method === 'POST' && c.url.endsWith('/rest/v1/chats')).body;
  assert.strictEqual(row.input_tokens, 12);
  assert.strictEqual(row.output_tokens, 7);
}));

test('a refusal with no text is reported as blocked', quiet(async () => {
  const { chat } = load({ ANTHROPIC_API_KEY: 'k' });
  stubFetch(url => url.includes('anthropic') ? { status: 200, json: { stop_reason: 'refusal', content: [], usage: {} } } : null);
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.body.blocked, true);
}));

test('participant cap stops the call before Claude', quiet(async () => {
  const { chat } = load({ ...DB, ANTHROPIC_API_KEY: 'k', MAX_CHATS_PER_PARTICIPANT: '5' });
  const calls = stubFetch(url => url.includes('select=') ? { status: 200, headers: { 'content-range': '0-0/5' } } : null);
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.code, 429);
  assert.ok(res.body.capReached);
  assert.ok(!calls.some(c => c.url.includes('anthropic')));
}));

test('out of credit becomes a calm 503', quiet(async () => {
  const { chat } = load({ ANTHROPIC_API_KEY: 'k' });
  stubFetch(url => url.includes('anthropic') ? { status: 400, json: { error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } } } : null);
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.code, 503);
  assert.ok(res.body.allKeysUnavailable);
}));

const GEMINI_OK = { status: 200, json: { candidates: [{ content: { parts: [{ text: 'gemini reply' }] }, finishReason: 'STOP' }] } };

test('when Claude fails, Gemini answers and the row says so', quiet(async () => {
  const { chat } = load({ ...DB, ANTHROPIC_API_KEY: 'k', GEMINI_API_KEYS: 'g1,g2' });
  const calls = stubFetch(url => {
    if (url.includes('anthropic')) return { status: 500, json: { error: { type: 'api_error', message: 'boom' } } };
    if (url.includes('generativelanguage')) return GEMINI_OK;
    if (url.includes('select=')) return { status: 200, headers: { 'content-range': '*/0' } };
  });
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.code, 200);
  assert.strictEqual(res.body.text, 'gemini reply');
  assert.strictEqual(res.body.provider, 'gemini');
  assert.strictEqual(calls.filter(c => c.url.includes('anthropic')).length, 2, 'Claude retried once first');
  const row = calls.find(c => c.opts.method === 'POST' && c.url.endsWith('/rest/v1/chats')).body;
  assert.strictEqual(row.provider, 'gemini');
  assert.strictEqual(row.error, null, 'a fallback answer still counts as a good exchange');
  assert.match(row.fallback_reason, /claude 500/);
  assert.strictEqual(row.gemini_key, 1, 'keys are numbered #1, #2, ... as in the logs');
}));

test('a Claude refusal is data and is never sent to Gemini', quiet(async () => {
  const { chat } = load({ ANTHROPIC_API_KEY: 'k', GEMINI_API_KEYS: 'g1' });
  const calls = stubFetch(url => url.includes('anthropic') ? { status: 200, json: { stop_reason: 'refusal', content: [], usage: {} } } : GEMINI_OK);
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.body.provider, 'claude');
  assert.strictEqual(res.body.blocked, true);
  assert.ok(!calls.some(c => c.url.includes('generativelanguage')));
}));

test('out of Claude credit falls back to Gemini; both down gives a calm 503', quiet(async () => {
  let { chat } = load({ ANTHROPIC_API_KEY: 'k', GEMINI_API_KEYS: 'g1' });
  stubFetch(url => url.includes('anthropic') ? { status: 400, json: { error: { message: 'Your credit balance is too low' } } } : GEMINI_OK);
  let res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.body.provider, 'gemini');

  ({ chat } = load({ ANTHROPIC_API_KEY: 'k', GEMINI_API_KEYS: 'g1' }));
  stubFetch(url => url.includes('anthropic') ? { status: 400, json: { error: { message: 'Your credit balance is too low' } } }
    : { status: 429, json: { error: { status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } } });
  res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.code, 503);
}));

test('GEMINI_FALLBACK=off disables the fallback', quiet(async () => {
  const { chat } = load({ ANTHROPIC_API_KEY: 'k', GEMINI_API_KEYS: 'g1', GEMINI_FALLBACK: 'off' });
  const calls = stubFetch(url => url.includes('anthropic') ? { status: 400, json: { error: { message: 'Your credit balance is too low' } } } : GEMINI_OK);
  const res = mockRes();
  await chat({ method: 'POST', body: { participant: 'P1', messages: [{ role: 'user', text: 'x' }] } }, res);
  assert.strictEqual(res.code, 503);
  assert.ok(!calls.some(c => c.url.includes('generativelanguage')));
}));

test('submit stores answers in submissions and contacts apart', quiet(async () => {
  const { submit } = load(DB);
  const calls = stubFetch(() => null);
  let res = mockRes();
  await submit({ method: 'POST', body: { participant: 'P1', sessionId: 'S1', kind: 'consent', data: { consent_given: true } } }, res);
  assert.deepStrictEqual(res.body, { ok: true, stored: 'db' });
  res = mockRes();
  await submit({ method: 'POST', body: { participant: 'P1', kind: 'contact', data: { name: 'A', email: 'a@b.c' } } }, res);
  const sub = calls.find(c => c.url.endsWith('/submissions')).body;
  const con = calls.find(c => c.url.endsWith('/contacts')).body;
  assert.strictEqual(sub.kind, 'consent');
  assert.strictEqual(sub.session_id, 'S1');
  assert.deepStrictEqual(con, { participant: 'P1', name: 'A', email: 'a@b.c' });
}));

test('submit rejects unknown kinds and works without a database', quiet(async () => {
  const { submit } = load({});
  stubFetch(() => null);
  let res = mockRes();
  await submit({ method: 'POST', body: { participant: 'P1', kind: 'nope' } }, res);
  assert.strictEqual(res.code, 400);
  res = mockRes();
  await submit({ method: 'POST', body: { participant: 'P1', kind: 'debrief', data: {} } }, res);
  assert.deepStrictEqual(res.body, { ok: true, stored: 'log' });
}));
