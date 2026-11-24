# Nambike night queue (about 1 hour, unattended)

You are working unattended for about an hour. Nobody will answer questions. Decide reasonably, record decisions in CHANGES.md, and keep going. Read `CLAUDE.md` and `FAST_MODE.md` first. Fast mode applies to everything here, **except** that `node backend/test.js` may and must be run (it takes about a second).

Order:
1. **Task A:** Gemini key cascade in `backend/` (about 15–20 min).
2. **Task B:** carry out `RESTYLE_PROMPT.md` (the rest of the hour).

Make one commit per task step. If time runs out, finish the current step cleanly, commit, and list what is left in CHANGES.md. Never put a real API key in any file, test or log.

---

## Task A: cascade across several Gemini API keys

**Goal:** the team has about 4 free-tier Gemini accounts. The backend uses key 1 until it is used up, then key 2, and so on. It must never show a tester a raw error when another key could have answered.

Background facts that shape the design (Google's rate-limit docs):
- Limits are per **Google Cloud project**, not per key, and daily (RPD) quotas reset at **midnight Pacific time**.
- So the keys only add capacity if each comes from a different project. Say this in README.

### Config
- `GEMINI_API_KEYS=key1,key2,key3,key4` (comma-separated, in cascade order). Keep `GEMINI_API_KEY` working as a one-key fallback.
- Refer to keys only as `#1`…`#4` everywhere: logs, health, errors. Never log or return a key or any part of one.
- One model for every key (`GEMINI_MODEL`). **Never fall back to a different model.** Results must stay comparable for the paper.

### Key pool (`backend/keypool.js`, required by `server.js`)
- Each key has a status: `ok` | `cooling` (until a timestamp) | `exhausted` (until the next midnight America/Los_Angeles) | `invalid`.
- **Selection:** always use the **lowest-numbered usable key**. That way key #1 is used up first, and the pool returns to #1 after its daily reset.
- Persist the statuses to `backend/state/keys.json`. Write it atomically: write a temp file, then rename. On startup, load it and drop entries whose time has passed, so a restart doesn't hammer used-up keys. Add `state/` to `backend/.gitignore`.
- Take the clock as an injectable `now()` so tests can move time.

### Classifying Gemini responses (per attempt)
| Response | Action |
|---|---|
| 200, including safety-blocked replies and `promptFeedback.blockReason` | Success. **Never cascade on a block:** a refusal is data. |
| 429 `RESOURCE_EXHAUSTED` where `error.details` has a `QuotaFailure` whose `quotaId`/`quotaMetric` contains `PerDay` | Mark `exhausted` until the next midnight Pacific time; try the next key. |
| 429, any other case (per-minute, tokens per minute) | Mark `cooling` for the `RetryInfo.retryDelay` (e.g. `"17s"`), defaulting to 60s; try the next key. |
| 400 with reason `API_KEY_INVALID`, or 401/403 | Mark `invalid` until restart. Log loudly (`console.error` with the key number). Try the next key. |
| 500/502/503/504 or timeout | Retry the **same** key once after about 1s, then move to the next key. |
| Other 400 (a bad request we built) | Do **not** cascade. Return the error. |

- Within one request, each key is tried at most once (plus the single 5xx retry). Total time is capped at 45s.
- If no key could answer, return **503** `{error:"The AI is resting for now. Please tell the researcher.", allKeysUnavailable:true, retryAfterSeconds}`, where `retryAfterSeconds` is the time until the earliest key frees up.

### Logging and visibility
- Add `keyIndex` (e.g. 2) and `attempts` (e.g. `[{key:1,result:"exhausted"},{key:2,result:"ok"}]`) to each exchange in `logs/chat-*.jsonl`.
- Append every status change to `logs/keys-YYYY-MM-DD.jsonl` as `{at,key,from,to,until,reason}`.
- Extend `GET /api/health` with `keys:[{index,status,until}]` (never the keys) and `activeKey`.
- In the researcher view (`?dev`), show a small "AI accounts" line built from `/api/health`, e.g. "#1 used up until 13:30 IST · #2 in use · #3 ok · #4 ok". Skip this if it takes more than 5 minutes.

### Frontend (small)
- On a 503 with `allKeysUnavailable`, show a calm assistant bubble: "The AI isn't available right now. Please let the researcher know." It is **not** flaggable and is not counted as a reply in metrics. Store `unavailable:true` on the message and export it.

### Tests (`backend/test.js`; run them)
Use the existing fake Gemini server. Make it answer differently per key (read the `x-goog-api-key` header). Cover:
1. Key 1 returns a per-day 429: the reply comes from key 2, and key 1 is `exhausted` until the correct next Pacific midnight. Test across a DST boundary date and a normal date.
2. A per-minute 429 with `retryDelay "5s"`: the key cools down, and after the injected clock moves 6s it is used again.
3. An invalid key is skipped, and stays skipped.
4. A 503 then a 200 on the same key: one retry, no cascade.
5. A safety block on key 1 is returned as is; no cascade.
6. All keys used up: a 503 with the right `retryAfterSeconds`.
7. Persistence: restart the pool from `state/keys.json`, and used-up keys stay skipped.
8. No key string appears anywhere in the logs, `state/keys.json`, the health output or any response.
9. A single `GEMINI_API_KEY` still works.

### Docs
- Update `backend/README.md` and `.env.example`:
  - the `GEMINI_API_KEYS` format
  - that each key must come from a **separate Google Cloud project**
  - the reset time (midnight Pacific is **13:30 IST**, 12:30 during US daylight saving time)
  - how to read `/api/health`
- Add a short "Free tier and participant data" note for the researcher. On the free tier, Google may use submitted prompts and replies to improve its products, human reviewers may read them, and its terms say not to submit sensitive or personal information to the free tier. The consent text and ethics approval must cover this. Put the note in README and in CHANGES.md under "For the researcher".

---

## Task B: restyle
Carry out `RESTYLE_PROMPT.md` in full, in its order, in fast mode.

## End
Write a short CHANGES.md summary covering what's done, what's left, the "Tests owed" list, and "For the researcher". Then stop. Do not start `TEST_PASS.md`.
