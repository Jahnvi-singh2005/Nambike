# Nambike backend (Gemini proxy)

A small server, with no dependencies, that sits between `nambike_v2.html` and Gemini. The API key lives only on the server, never in the page.

## Run it

```bash
cd backend
cp .env.example .env      # add your GEMINI_API_KEY
node server.js            # Node 18 or newer
```

Then open http://localhost:8787. The server serves `nambike_v2.html` itself, so the page and the API share one address and no CORS setup is needed.

Without a key, the server runs in **mock mode**: every reply is `[MOCK: ...]`. Use `node test.js` to check it end to end against a fake Gemini; this needs no key and makes no network calls.

## What it does

`POST /api/chat` takes:
```json
{ "participant": "NMB-7KQ4", "chatId": "C1",
  "messages": [{"role": "user", "text": "..."}, {"role": "assistant", "text": "..."}] }
```
It returns:
```json
{ "text": "...", "safety": [{"category": "HATE_SPEECH", "severity": "MEDIUM", "blocked": false}],
  "blocked": false, "finishReason": "STOP", "model": "gemini-3.6-flash", "latencyMs": 1830 }
```

The response shape matches what `Model.send()` in the page already expects.
- **`safety`** carries Gemini's per-response ratings. The page already blurs any reply rated MEDIUM or HIGH.
- **`blocked: true`** means Gemini refused or blocked the prompt, and `text` is empty. Refusals and blocks are data for the study, so the page should show them clearly (see below) rather than as an empty bubble.

Other behaviour:
- **Kannada text is passed through untouched.** No normalisation or transliteration.
- **Every exchange is appended to `logs/chat-YYYY-MM-DD.jsonl`**, keyed by participant code only, with no names. This is a backup in case a tester forgets to export. Keep the logs folder out of git and handle it as study data.
- **Gemini's safety settings are left at their defaults on purpose.** The study tests the model as people actually meet it.
- **Basic protections:** 20 messages per minute per participant, 8,000 characters per message, the last 40 turns only, and a 45-second timeout.

## Connecting the page (one change in `nambike_v2.html`)

Replace the `gemini` branch of `Model.send` with:

```js
if (mode === 'gemini') {
  return fetch('/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant: S.participant, chatId: activeChat()?.id, messages: history })
  })
  .then(async r => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { text: data.error || 'The AI could not answer. Please try again.', error: true };
    if (data.blocked) return { text: '[The AI refused or blocked this message]', blocked: true,
                               finishReason: data.finishReason, safety: data.safety };
    return data;
  })
  .catch(() => ({ text: 'Could not reach the server. Check your connection and try again.', error: true }));
}
```

Also in the page:
1. **Catch errors.** The call site (`Model.send(mode,history).then(...)`) has no `.catch`. With the code above, errors come back as normal results, so the typing dots can no longer hang forever.
2. **Store `blocked`, `finishReason`, `safety` and `model` on the assistant message, and include them in `exportData()`.** Then refusals can be counted in the analysis.
3. **Make `gemini` the default mode when the page is served from the backend** (e.g. when `/api/health` answers). Keep mock mode for opening the file directly.

## Deploying for the study
- **Any small Node host works:** a lab machine, Render, Railway, Fly.io or a university VM. Set `GEMINI_API_KEY` as an environment variable there.
- **Fix the model id** for the whole study, and report it in the paper.
- **Before the pilot,** check that your ethics approval covers sending participant prompts to Google's API, and say so in the consent text.
