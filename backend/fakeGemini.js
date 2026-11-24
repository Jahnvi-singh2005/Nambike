// A fake Gemini endpoint, shared by backend/test.js's key-cascade unit tests and
// tests/e2e_backend.spec.js's end-to-end test. `scriptByKey[key]` is a queue of [status, body] pairs,
// shifted on each request carrying that key; once empty, answers 200 OK with a plain reply naming the
// key, so a test can assert which key actually served a given request.
'use strict';
const http = require('http');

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

module.exports = {
  okBody, perDayQuotaBody, perMinuteQuotaBody, invalidKeyBody, blockedBody,
  makeFakeUpstream, startFake,
};
