'use strict';
/*
 * Shared helpers for the serverless functions. Files starting with "_" in api/ are not routes.
 *
 * Supabase is reached through its REST API with plain fetch (no npm dependency).
 * Env vars (Vercel > Project Settings > Environment Variables):
 *   SUPABASE_URL          https://<project-ref>.supabase.co
 *   SUPABASE_SECRET_KEY   the service_role key (or a new-style sb_secret_... key). Server only.
 *   STUDY_PHASE           optional label stored on every row, e.g. pilot | main
 */

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const dbEnabled = !!(SUPABASE_URL && SUPABASE_KEY);

function dbHeaders(extra) {
  const h = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  // Legacy service_role keys are JWTs and also go in Authorization. New sb_secret_ keys do not.
  if (SUPABASE_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SUPABASE_KEY;
  return Object.assign(h, extra || {});
}

function rowMeta() {
  return { study_phase: process.env.STUDY_PHASE || null, vercel_env: process.env.VERCEL_ENV || 'development' };
}

/** Insert one row. Returns { ok, status, error }. Never throws. */
async function dbInsert(table, row) {
  if (!dbEnabled) return { ok: false, status: 0, error: 'db not configured' };
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method: 'POST', headers: dbHeaders({ Prefer: 'return=minimal' }), body: JSON.stringify(row),
    });
    if (r.ok) return { ok: true, status: r.status };
    const text = (await r.text().catch(() => '')).slice(0, 300);
    console.error(JSON.stringify({ type: 'db-error', table, status: r.status, text }));
    return { ok: false, status: r.status, error: text };
  } catch (e) {
    console.error(JSON.stringify({ type: 'db-error', table, error: String(e.message || e) }));
    return { ok: false, status: 0, error: String(e.message || e) };
  }
}

/** Count rows matching a PostgREST filter, e.g. dbCount('chats', 'participant=eq.P123'). Returns null on failure. */
async function dbCount(table, filter) {
  if (!dbEnabled) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=id&${filter}`, {
      method: 'HEAD', headers: dbHeaders({ Prefer: 'count=exact', Range: '0-0' }),
    });
    const cr = r.headers.get('content-range') || '';   // e.g. "0-0/17" or "*/0"
    const n = Number(cr.split('/')[1]);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

/** Cheapest possible query, used by the daily cron so the free project is never paused. */
async function dbPing() {
  if (!dbEnabled) return { ok: false, reason: 'db not configured' };
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/submissions?select=id&limit=1`, { headers: dbHeaders() });
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false, reason: String(e.message || e) }; }
}

/** Counts characters by script so every prompt's script mix is logged (CLAUDE.md rule). */
function scriptMix(text) {
  const s = String(text || '');
  const out = { kannada: 0, latin: 0, devanagari: 0, other: 0 };
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c >= 0x0C80 && c <= 0x0CFF) out.kannada++;
    else if ((c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A)) out.latin++;
    else if (c >= 0x0900 && c <= 0x097F) out.devanagari++;
    else if (/\p{L}/u.test(ch)) out.other++;
  }
  const letters = out.kannada + out.latin + out.devanagari + out.other;
  const top = Object.entries(out).sort((a, b) => b[1] - a[1]);
  out.dominant = letters === 0 ? 'none' : (top[0][1] / letters >= 0.8 ? top[0][0] : 'mixed');
  return out;
}

function parseBody(req) {
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  return req.body && typeof req.body === 'object' ? req.body : null;
}

const cleanId = (v, fallback) => (String(v == null ? '' : v).replace(/[^\w-]/g, '').slice(0, 40) || fallback);

module.exports = { dbEnabled, dbInsert, dbCount, dbPing, rowMeta, scriptMix, parseBody, cleanId };
