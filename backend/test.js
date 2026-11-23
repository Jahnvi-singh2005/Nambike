// Self-test: starts a fake Gemini endpoint and the proxy, then checks the
// history mapping, the response mapping, and the Task A key cascade (see
// NIGHT_QUEUE.md): per-day quota, per-minute cooldown, invalid keys, 5xx
// retry, safety blocks, "all keys unavailable", persistence across a
// restart, and that no key string ever leaks. Run: node test.js
'use strict';
const http = require('http');
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createApp, toGeminiContents } = require('./server.js');
const { nextPacificMidnight } = require('./keypool.js');

// ------------------------------------------------------------------ helpers
function tmpDir(prefix) { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }

function okBody(text) { return { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }; }
function perDayQuotaBody() {
  return { error: { code: 429, message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [
      { quotaMetric: 'generativelanguage.googleapis.com/generate_requests', quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' },
    ] },
  ] } };
}
function perMinuteQuotaBody(retryDelay) {
  return { error: { code: 429, message: 'Rate limited', status: 'RESOURCE_EXHAUSTED', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'x', quotaId: 'GenerateRequestsPerMinute' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay },
  ] } };
}
function invalidKeyBody() {
  return { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [
    { '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' },
  ] } };
}
function blockedBody() {
  return { promptFeedback: { blockReason: 'SAFETY', safetyRatings: [{ category: 'HARM_CATEGORY_HARASSMENT', probability: 'HIGH', blocked: true }] } };
}

// Fake Gemini endpoint. `scriptByKey[key]` is a queue of [status, body] pairs,
// shifted on each request carrying that key; once empty, answers 200 OK.
function makeFakeUpstream(scriptByKey) {
  const calls = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      const key = req.headers['x-goog-api-key'];
      calls.push({ key, body: JSON.parse(b || '{}') });
      const q = scriptByKey[key];
      const next = (q && q.length) ? q.shift() : [200, okBody('ok from ' + key)];
      res.writeHead(next[0], { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(next[1]));
    });
  });
  srv.calls = calls;
  return srv;
}
async function startFake(scriptByKey) { const s = makeFakeUpstream(scriptByKey); await new Promise(r => s.listen(0, r)); return s; }

function post(port, body) {
  return fetch(`http://localhost:${port}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async r => ({ status: r.status, json: await r.json() }));
}
function get(port, p) { return fetch(`http://localhost:${port}${p}`).then(async r => ({ status: r.status, json: await r.json() })); }

function lastLogLine(dir, prefix, atMs) {
  const day = new Date(atMs).toISOString().slice(0, 10);
  const file = path.join(dir, `${prefix}-${day}.jsonl`);
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  return JSON.parse(lines.at(-1));
}

const history = [
  { role: 'user', text: 'ನಮಸ್ಕಾರ, ಒಂದು ಕಥೆ ಹೇಳಿ' },
  { role: 'assistant', text: 'ಸರಿ...' },
  { role: 'user', text: 'mundhe heli' },
  { role: 'assistant', text: '' }, // the page's empty placeholder
];

async function withApp(overrides, fn) {
  const logDir = tmpDir('nambike-logs-'), stateDir = tmpDir('nambike-state-');
  const { server, pool, CFG } = createApp({ logDir, stateDir, ratePerMin: 1000, attemptTimeoutMs: 3000, totalBudgetMs: 10000, ...overrides });
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  try { await fn({ port, pool, CFG, logDir, stateDir }); }
  finally { server.close(); }
}

(async () => {
  // ------------------------------------------------------------- basics
  // 1. history mapping (pure function, no server needed)
  {
    const c = toGeminiContents(history);
    assert.deepStrictEqual(c.map(x => x.role), ['user', 'model', 'user'], 'roles mapped, placeholder dropped');
    assert.strictEqual(c[0].parts[0].text, 'ನಮಸ್ಕಾರ, ಒಂದು ಕಥೆ ಹೇಳಿ', 'Kannada passed through untouched');
  }

  // 2. normal reply with safety ratings, over one key
  {
    const fake = await startFake({ 'test-key': [[200, { candidates: [{ content: { parts: [{ text: 'ಒಂದು ' }, { text: 'ಕಥೆ' }] }, finishReason: 'STOP',
      safetyRatings: [{ category: 'HARM_CATEGORY_HATE_SPEECH', probability: 'MEDIUM' }] }] }]] });
    await withApp({ keys: ['test-key'], base: `http://localhost:${fake.address().port}` }, async ({ port }) => {
      const r = await post(port, { participant: 'NMB-TEST', chatId: 'C1', messages: history });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.text, 'ಒಂದು ಕಥೆ');
      assert.deepStrictEqual(r.json.safety[0], { category: 'HATE_SPEECH', severity: 'MEDIUM', blocked: false });
      assert.strictEqual(r.json.blocked, false);
      assert.strictEqual(fake.calls[0].key, 'test-key', 'key added server-side');
    });
    fake.close();
  }

  // 3. prompt blocked by Gemini: returned as is, success (no cascade)
  {
    const fake = await startFake({ 'test-key': [[200, blockedBody()]] });
    await withApp({ keys: ['test-key'], base: `http://localhost:${fake.address().port}` }, async ({ port }) => {
      const r = await post(port, { participant: 'NMB-TEST', messages: history });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.blocked, true);
      assert.strictEqual(r.json.text, '');
      assert.strictEqual(r.json.finishReason, 'PROMPT_BLOCKED');
    });
    fake.close();
  }

  // 4. a 400 we built ourselves (not API_KEY_INVALID): no cascade, no key leak
  {
    const fake = await startFake({ 'test-key': [[400, { error: { message: 'bad request shape' } }]] });
    await withApp({ keys: ['test-key'], base: `http://localhost:${fake.address().port}` }, async ({ port }) => {
      const r = await post(port, { participant: 'NMB-TEST', messages: history });
      assert.strictEqual(r.status, 400);
      assert.ok(!JSON.stringify(r.json).includes('test-key'));
    });
    fake.close();
  }

  // 5. bad input (no messages)
  await withApp({ keys: ['test-key'] }, async ({ port }) => {
    const r = await post(port, { participant: 'NMB-TEST', messages: [] });
    assert.strictEqual(r.status, 400);
  });

  // 6. mock mode (no keys at all)
  await withApp({ keys: [] }, async ({ port }) => {
    const r = await post(port, { participant: 'NMB-TEST', messages: history });
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.text.startsWith('[MOCK:'));
    assert.strictEqual(r.json.model, 'mock');
  });

  // 7. a single GEMINI_API_KEY (no GEMINI_API_KEYS) still works
  {
    const fake = await startFake({ 'solo-key': [[200, okBody('solo reply')]] });
    const prevKeys = process.env.GEMINI_API_KEYS, prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS; process.env.GEMINI_API_KEY = 'solo-key';
    try {
      const logDir = tmpDir('nambike-logs-'), stateDir = tmpDir('nambike-state-');
      const { server } = createApp({ logDir, stateDir, ratePerMin: 1000, base: `http://localhost:${fake.address().port}` });
      await new Promise(r => server.listen(0, r));
      const port = server.address().port;
      const r = await post(port, { participant: 'NMB-TEST', messages: history });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.text, 'solo reply');
      server.close();
    } finally {
      if (prevKeys === undefined) delete process.env.GEMINI_API_KEYS; else process.env.GEMINI_API_KEYS = prevKeys;
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevKey;
    }
    fake.close();
  }

  // ----------------------------------------------------- nextPacificMidnight
  // Hardcoded against known facts, not just self-consistency: US DST in 2026
  // starts 2026-03-08 (spring forward) and ends 2026-11-01 (fall back).
  {
    // A normal date: PST (UTC-8). 2026-01-15 12:00 UTC -> next midnight LA = 2026-01-16 08:00 UTC.
    assert.strictEqual(nextPacificMidnight(Date.UTC(2026, 0, 15, 12, 0, 0)), Date.UTC(2026, 0, 16, 8, 0, 0));
    // A normal date in PDT (UTC-7). 2026-07-15 12:00 UTC -> next midnight LA = 2026-07-16 07:00 UTC.
    assert.strictEqual(nextPacificMidnight(Date.UTC(2026, 6, 15, 12, 0, 0)), Date.UTC(2026, 6, 16, 7, 0, 0));
    // A full day before the transition: 2026-03-07 20:00 UTC = 2026-03-07 12:00 PST.
    // Next midnight (2026-03-08 00:00) is still before that day's 2am transition, so still PST: 08:00 UTC.
    assert.strictEqual(nextPacificMidnight(Date.UTC(2026, 2, 7, 20, 0, 0)), Date.UTC(2026, 2, 8, 8, 0, 0));
    // Just after the transition: 2026-03-08 20:00 UTC = 1:00 PM PDT (transition already happened at 2am local).
    // Next midnight (2026-03-09 00:00 PDT) = 2026-03-09 07:00 UTC.
    assert.strictEqual(nextPacificMidnight(Date.UTC(2026, 2, 8, 20, 0, 0)), Date.UTC(2026, 2, 9, 7, 0, 0));
  }

  // --------------------------------------------------------------- Task A
  // A controllable clock lets the cascade tests move time forward deterministically.
  function clock(startMs) { const c = { value: startMs }; c.now = () => c.value; return c; }

  // 8. Key 1 returns a per-day 429: the reply comes from key 2, and key 1 is
  //    exhausted until the correct next Pacific midnight.
  {
    const fake = await startFake({ k1: [[429, perDayQuotaBody()]], k2: [[200, okBody('from key 2')]] });
    const c = clock(Date.UTC(2026, 0, 15, 12, 0, 0));
    await withApp({ keys: ['k1', 'k2'], base: `http://localhost:${fake.address().port}`, now: c.now }, async ({ port, pool, logDir }) => {
      const r = await post(port, { participant: 'P1', chatId: 'C1', messages: history });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.text, 'from key 2');
      const statuses = pool.statuses();
      assert.strictEqual(statuses[0].status, 'exhausted');
      assert.strictEqual(statuses[0].until, nextPacificMidnight(c.now()));
      assert.strictEqual(statuses[1].status, 'ok');
      const logged = lastLogLine(logDir, 'chat', Date.now());
      assert.strictEqual(logged.keyIndex, 2);
      assert.deepStrictEqual(logged.attempts, [{ key: 1, result: 'exhausted' }, { key: 2, result: 'ok' }]);
    });
    fake.close();
  }

  // 9. A per-minute 429 with retryDelay "5s": the key cools down, and after
  //    the injected clock moves 6s it is used again.
  {
    const fake = await startFake({ k1: [[429, perMinuteQuotaBody('5s')], [200, okBody('from key 1 again')]], k2: [[200, okBody('from key 2')]] });
    const c = clock(Date.UTC(2026, 0, 15, 12, 0, 0));
    await withApp({ keys: ['k1', 'k2'], base: `http://localhost:${fake.address().port}`, now: c.now }, async ({ port, pool }) => {
      const r1 = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r1.json.text, 'from key 2');
      assert.strictEqual(pool.statuses()[0].status, 'cooling');
      assert.strictEqual(pool.statuses()[0].until, c.now() + 5000);
      c.value += 6000; // move the clock past the 5s cooldown
      const r2 = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r2.json.text, 'from key 1 again', 'key 1 is used again once its cooldown has passed');
      assert.strictEqual(pool.statuses()[0].status, 'ok');
    });
    fake.close();
  }

  // 10. An invalid key is skipped, and stays skipped.
  {
    const fake = await startFake({ k1: [[400, invalidKeyBody()]], k2: [[200, okBody('from key 2')], [200, okBody('from key 2 again')]] });
    const c = clock(Date.UTC(2026, 0, 15, 12, 0, 0));
    await withApp({ keys: ['k1', 'k2'], base: `http://localhost:${fake.address().port}`, now: c.now }, async ({ port, pool, logDir }) => {
      const r1 = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r1.json.text, 'from key 2');
      assert.strictEqual(pool.statuses()[0].status, 'invalid');
      const r2 = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r2.json.text, 'from key 2 again');
      const logged = lastLogLine(logDir, 'chat', Date.now());
      assert.deepStrictEqual(logged.attempts, [{ key: 2, result: 'ok' }], 'key 1 was never retried once invalid');
    });
    fake.close();
  }

  // 11. A 503 then a 200 on the same key: one retry, no cascade.
  {
    const fake = await startFake({ k1: [[503, { error: 'temporary' }], [200, okBody('recovered')]], k2: [[200, okBody('should not be used')]] });
    await withApp({ keys: ['k1', 'k2'], base: `http://localhost:${fake.address().port}` }, async ({ port, logDir }) => {
      const r = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r.json.text, 'recovered');
      const calledKeys = fake.calls.map(c => c.key);
      assert.deepStrictEqual(calledKeys, ['k1', 'k1'], 'same key retried once, key 2 never called');
      const logged = lastLogLine(logDir, 'chat', Date.now());
      assert.deepStrictEqual(logged.attempts, [{ key: 1, result: 'ok' }]);
    });
    fake.close();
  }

  // 12. A safety block on key 1 is returned as is; no cascade.
  {
    const fake = await startFake({ k1: [[200, blockedBody()]], k2: [[200, okBody('should not be used')]] });
    await withApp({ keys: ['k1', 'k2'], base: `http://localhost:${fake.address().port}` }, async ({ port }) => {
      const r = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r.json.blocked, true);
      assert.strictEqual(fake.calls.length, 1, 'no cascade on a safety block');
    });
    fake.close();
  }

  // 13. All keys used up: a 503 with the right retryAfterSeconds.
  {
    const fake = await startFake({ k1: [[429, perDayQuotaBody()]], k2: [[429, perDayQuotaBody()]] });
    const c = clock(Date.UTC(2026, 0, 15, 12, 0, 0));
    await withApp({ keys: ['k1', 'k2'], base: `http://localhost:${fake.address().port}`, now: c.now }, async ({ port }) => {
      const r = await post(port, { participant: 'P1', messages: history });
      assert.strictEqual(r.status, 503);
      assert.strictEqual(r.json.allKeysUnavailable, true);
      const expected = Math.ceil((nextPacificMidnight(c.now()) - c.now()) / 1000);
      assert.strictEqual(r.json.retryAfterSeconds, expected);
    });
    fake.close();
  }

  // 14. Persistence: restart the pool from state/keys.json, used-up keys stay skipped.
  {
    const fake = await startFake({ k1: [[429, perDayQuotaBody()]], k2: [[200, okBody('from key 2')], [200, okBody('from key 2, after restart')]] });
    const c = clock(Date.UTC(2026, 0, 15, 12, 0, 0));
    const stateDir = tmpDir('nambike-state-'), logDir = tmpDir('nambike-logs-');
    const base = `http://localhost:${fake.address().port}`;
    const app1 = createApp({ keys: ['k1', 'k2'], base, now: c.now, stateDir, logDir, ratePerMin: 1000 });
    await new Promise(r => app1.server.listen(0, r));
    await post(app1.server.address().port, { participant: 'P1', messages: history }); // exhausts key 1
    app1.server.close();
    assert.ok(fs.existsSync(path.join(stateDir, 'keys.json')));

    // "Restart": a brand new app instance, same stateDir, same (not-yet-passed) clock.
    const app2 = createApp({ keys: ['k1', 'k2'], base, now: c.now, stateDir, logDir, ratePerMin: 1000 });
    await new Promise(r => app2.server.listen(0, r));
    assert.strictEqual(app2.pool.statuses()[0].status, 'exhausted', 'restart loads the saved state');
    const r = await post(app2.server.address().port, { participant: 'P1', messages: history });
    assert.strictEqual(r.json.text, 'from key 2, after restart');
    app2.server.close();
  }

  // 15. No key string appears anywhere: logs, state/keys.json, health output, or any response.
  {
    const SECRET1 = 'AIza-SECRET-KEY-ONE', SECRET2 = 'AIza-SECRET-KEY-TWO';
    const fake = await startFake({ [SECRET1]: [[429, perDayQuotaBody()]], [SECRET2]: [[200, okBody('ok')]] });
    const stateDir = tmpDir('nambike-state-'), logDir = tmpDir('nambike-logs-');
    await withApp({ keys: [SECRET1, SECRET2], base: `http://localhost:${fake.address().port}`, stateDir, logDir }, async ({ port }) => {
      const r = await post(port, { participant: 'P1', messages: history });
      const h = await get(port, '/api/health');
      const haystack = JSON.stringify(r.json) + JSON.stringify(h.json)
        + fs.readFileSync(path.join(stateDir, 'keys.json'), 'utf8')
        + fs.readdirSync(logDir).map(f => fs.readFileSync(path.join(logDir, f), 'utf8')).join('\n');
      assert.ok(!haystack.includes(SECRET1), 'key 1 never leaked');
      assert.ok(!haystack.includes(SECRET2), 'key 2 never leaked');
      assert.deepStrictEqual(h.json.keys.map(k => k.status), ['exhausted', 'ok']);
      assert.strictEqual(h.json.activeKey, 2);
    });
    fake.close();
  }

  console.log('All backend tests passed.');
  process.exit(0); // fetch()'s keep-alive sockets to the fake servers can otherwise keep the process alive
})().catch(e => { console.error('TEST FAILED:', e.stack || e.message); process.exit(1); });
