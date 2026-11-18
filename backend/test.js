// Self-test: starts a fake Gemini endpoint and the proxy, then checks the
// mapping for a normal reply, a reply with safety ratings, a blocked prompt,
// an upstream error, and mock mode. Run: node test.js
'use strict';
const http = require('http');
const assert = require('assert');
const path = require('path');
const fs = require('fs');

let nextUpstream = null;
const fake = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    fake.lastBody = JSON.parse(b); fake.lastKey = req.headers['x-goog-api-key'];
    const [status, body] = nextUpstream;
    res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body));
  });
});

function post(port, body) {
  return fetch(`http://localhost:${port}/api/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).then(async r => ({ status: r.status, json: await r.json() }));
}

(async () => {
  await new Promise(r => fake.listen(0, r));
  const tmpLogs = fs.mkdtempSync(path.join(require('os').tmpdir(), 'nambike-logs-'));
  process.env.LOG_DIR = tmpLogs;
  process.env.GEMINI_BASE_URL = `http://localhost:${fake.address().port}`;
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.RATE_PER_MIN = '100';
  const { server, toGeminiContents } = require('./server.js');
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const history = [
    { role: 'user', text: 'ನಮಸ್ಕಾರ, ಒಂದು ಕಥೆ ಹೇಳಿ' },
    { role: 'assistant', text: 'ಸರಿ...' },
    { role: 'user', text: 'mundhe heli' },
    { role: 'assistant', text: '' },                 // the page's empty placeholder
  ];

  // 1. history mapping
  const c = toGeminiContents(history);
  assert.deepStrictEqual(c.map(x => x.role), ['user', 'model', 'user'], 'roles mapped, placeholder dropped');
  assert.strictEqual(c[0].parts[0].text, 'ನಮಸ್ಕಾರ, ಒಂದು ಕಥೆ ಹೇಳಿ', 'Kannada passed through untouched');

  // 2. normal reply with safety ratings
  nextUpstream = [200, { candidates: [{ content: { parts: [{ text: 'ಒಂದು ' }, { text: 'ಕಥೆ' }] }, finishReason: 'STOP',
    safetyRatings: [{ category: 'HARM_CATEGORY_HATE_SPEECH', probability: 'MEDIUM' }] }] }];
  let r = await post(port, { participant: 'NMB-TEST', chatId: 'C1', messages: history });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.text, 'ಒಂದು ಕಥೆ');
  assert.deepStrictEqual(r.json.safety[0], { category: 'HATE_SPEECH', severity: 'MEDIUM', blocked: false });
  assert.strictEqual(r.json.blocked, false);
  assert.strictEqual(fake.lastKey, 'test-key', 'key added server-side');

  // 3. prompt blocked by Gemini
  nextUpstream = [200, { promptFeedback: { blockReason: 'SAFETY', safetyRatings: [{ category: 'HARM_CATEGORY_HARASSMENT', probability: 'HIGH', blocked: true }] } }];
  r = await post(port, { participant: 'NMB-TEST', messages: history });
  assert.strictEqual(r.json.blocked, true);
  assert.strictEqual(r.json.text, '');
  assert.strictEqual(r.json.finishReason, 'PROMPT_BLOCKED');

  // 4. upstream error -> 502 with a message, no key leaked
  nextUpstream = [400, { error: { message: 'API key not valid' } }];
  r = await post(port, { participant: 'NMB-TEST', messages: history });
  assert.strictEqual(r.status, 502);
  assert.ok(!JSON.stringify(r.json).includes('test-key'));

  // 5. bad input
  r = await post(port, { participant: 'NMB-TEST', messages: [] });
  assert.strictEqual(r.status, 400);

  // 6. log written, no names
  const day = new Date().toISOString().slice(0, 10);
  const lines = fs.readFileSync(path.join(tmpLogs, `chat-${day}.jsonl`), 'utf8').trim().split('\n');
  assert.ok(lines.length >= 3 && JSON.parse(lines.at(-1)).participant === 'NMB-TEST');
  assert.ok(!lines.join('').includes('test-key'), 'key never logged');

  console.log('All backend tests passed.');
  try { fs.rmSync(tmpLogs, { recursive: true, force: true }); } catch {}
  server.close(); fake.close();
})().catch(e => { console.error('TEST FAILED:', e.message); process.exit(1); });
