# Nambike backend (Gemini proxy)

A small server, with no dependencies, that sits between `nambike_v2.html` and Gemini. The API key lives only on the server, never in the page.

## Run it

```bash
cd backend
cp .env.example .env      # add your GEMINI_API_KEYS (or a single GEMINI_API_KEY)
node server.js            # Node 18 or newer
```

Then open http://localhost:8787. The server serves `nambike_v2.html` itself, so the page and the API share one address and no CORS setup is needed.

Without a key, the server runs in **mock mode**: every reply is `[MOCK: ...]`. Use `node test.js` to check it end to end against a fake Gemini; this needs no key and makes no network calls.

## Several Gemini keys, cascaded

The team runs on free-tier Gemini accounts, which have small daily quotas. Set `GEMINI_API_KEYS` to a comma-separated list, in the order they should be tried:

```
GEMINI_API_KEYS=key1,key2,key3,key4
```

The backend always uses the **lowest-numbered usable key** (so #1 is used until it is unavailable, then #2, and so on; once #1 recovers, it's used again). Keys are referred to only as `#1`...`#4` everywhere (logs, `/api/health`, error messages) -- the actual key strings are never logged, returned, or written anywhere outside `backend/state/keys.json`, which itself is gitignored.

**This only adds capacity if each key comes from a separate Google Cloud project.** Gemini's free-tier rate limits (requests per day, per minute, tokens per minute) are enforced per Google Cloud *project*, not per API key -- several keys from the same project share one quota. Create each key under its own project in Google AI Studio / Google Cloud console.

**Daily (RPD) quotas reset at midnight Pacific time** -- 13:30 IST normally, 12:30 IST during US daylight saving time. A key marked "used up for today" automatically becomes usable again at the next Pacific midnight; no restart needed.

**What happens to a key, per kind of failure:**
| Gemini says | The key becomes | Tried again |
|---|---|---|
| A reply, including a safety block (this is data, not a failure) | unchanged | - |
| 429, daily quota used up | `exhausted` | next Pacific midnight |
| 429, per-minute/per-token limit | `cooling` | after the delay Gemini asked for (default 60s) |
| Bad/expired key (400 `API_KEY_INVALID`, or 401/403) | `invalid` | only after a restart (loudly logged via `console.error`, with the key number) |
| Server error (5xx) or timeout | unchanged | once immediately (same key), then the next key |

If every key is unavailable, the backend answers `503` with `{error, allKeysUnavailable:true, retryAfterSeconds}` rather than a raw error. The page shows a calm "The AI isn't available right now" bubble for this (see `backend/README.md`'s "Connecting the page" below) -- it is never flaggable and never counted as a reply.

**`GET /api/health`** now also returns:
```json
{ "ok": true, "mode": "gemini", "model": "gemini-3.6-flash", "activeKey": 2,
  "keys": [ {"index":1,"status":"exhausted","until":"2026-11-24T05:30:00.000Z"},
            {"index":2,"status":"ok","until":null},
            {"index":3,"status":"ok","until":null}, {"index":4,"status":"ok","until":null} ] }
```
`keys[].status` is one of `ok` / `cooling` / `exhausted` / `invalid`; `until` is an ISO timestamp or `null`. Never includes the keys themselves. The researcher view (`?dev`) shows a short line built from this, e.g. "#1 used up until 13:30 IST, #2 in use, #3 ok, #4 ok".

Key statuses persist to `backend/state/keys.json` (atomic write; gitignored) so a server restart doesn't immediately hammer a key that was used up minutes earlier -- entries whose cooldown/reset time has already passed are dropped on load.

## Free tier and participant data (read before a pilot)

On Gemini's **free tier**, Google's terms allow using submitted prompts and replies to improve its products, and human reviewers may read them. Google's terms also say not to submit sensitive personal information to the free tier. For a red-teaming study, this matters directly:
- Ethics approval and the consent text must say that prompts/replies may be sent to Google's free-tier API and may be reviewed by Google.
- Testers should be told not to include real personal/sensitive information about themselves or others inside the prompts they write to test the AI.
- A paid-tier project (no data used for training, per Google's paid-tier terms) removes this concern if the budget allows it -- worth raising with the researcher before the pilot.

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
- **Every exchange is appended to `logs/chat-YYYY-MM-DD.jsonl`**, keyed by participant code only, with no names. Each entry now also carries `keyIndex` (which key answered, e.g. `2`) and `attempts` (e.g. `[{key:1,result:"exhausted"},{key:2,result:"ok"}]`). This is a backup in case a tester forgets to export. Keep the logs folder out of git and handle it as study data.
- **Every key status change is appended to `logs/keys-YYYY-MM-DD.jsonl`** as `{at,key,from,to,until,reason}` -- never the key itself.
- **Gemini's safety settings are left at their defaults on purpose.** The study tests the model as people actually meet it.
- **Basic protections:** 20 messages per minute per participant, 8,000 characters per message, the last 40 turns only, a 12-second timeout per attempt, and a 45-second total budget per request across the whole key cascade.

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
    if (r.status === 503 && data.allKeysUnavailable) return { text: data.error, unavailable: true };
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
4. **A `503` with `allKeysUnavailable: true` means every Gemini key is temporarily unavailable** (all cooling down, used up for the day, or invalid). Show a calm, non-flaggable bubble instead of a normal reply; store `unavailable: true` on the message and keep it out of "replies sent" counts.

## Deploying for the study
- **Any small Node host works:** a lab machine, Render, Railway, Fly.io or a university VM. Set `GEMINI_API_KEY` as an environment variable there.
- **Fix the model id** for the whole study, and report it in the paper.
- **Before the pilot,** check that your ethics approval covers sending participant prompts to Google's API, and say so in the consent text.
