# Backend setup: Claude + Supabase on Vercel

Everything is free except Claude API credit. Pages stay static in `public/`; the serverless functions are `api/chat.js`, `api/submit.js`, `api/health.js` (helpers in `api/_lib.js`).

## 1. Supabase (once)
1. supabase.com > New project. Region: Mumbai (ap-south-1). Free plan.
2. SQL Editor > New query > paste `supabase/schema.sql` > Run.
3. Project Settings > API keys: copy the project URL and the **secret / service_role** key. Do not use the anon / publishable key anywhere.

## 2. Claude
1. console.anthropic.com > Billing: add the credit.
2. Settings > Limits: set a monthly spend limit just under the budget.
3. API Keys: create a key for Nambike only.

## 3. Vercel env vars (Production and Preview)
| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | the Claude key |
| `ANTHROPIC_MODEL` | `claude-haiku-4-5` (pin one model for the whole study) |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | the secret / service_role key |
| `STUDY_PHASE` | `pilot`, then `main` for the real study |
| `MAX_CHATS_PER_PARTICIPANT` | optional, default 80 |

Keep `GEMINI_API_KEYS` (and `GEMINI_MODEL`): Gemini is the fallback when Claude fails. Set `GEMINI_FALLBACK=off` to disable it. Remove `BLOB_READ_WRITE_TOKEN`. Redeploy.

## 4. Check it
- Open `/api/health`: expect `"mode":"claude"`, `"db":{"ok":true,...}` and a `fallback` block listing the Gemini keys.
- Go through the flow once; in Supabase > Table Editor you should see rows in `submissions` (consent, about_you, probe, response, debrief) and `chats`.
- The Vercel cron calls `/api/health` daily so the free project is never paused for inactivity.

## 5. Get the data
`node tools/export_supabase.js` (add `--phase main` to skip pilot rows, `--contacts` for names/emails). Output goes to `exports/<date>/`, which is gitignored.

## What is stored where
- `chats`: every model call, server side: prompt, reply, stop reason, refusal, tokens, latency, script mix. `provider` says who answered (`claude` or `gemini`); `fallback_reason` holds Claude's error when Gemini stepped in. Filter on `provider` in the analysis so the two models are not mixed.
- `submissions`: page data by `kind`: consent, about_you, probe (each send from concern choice), response (snapshot on each flag / next-step change; keep the latest per messageId), debrief, event (flag withdrawals).
- `contacts`: name and email only. Delete with `delete from contacts;` when no longer needed.
