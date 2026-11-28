'use strict';
/*
 * Vercel serverless function: POST /api/submit
 * Receives participant data from the pages:
 *   { participant: "code", kind: "about_you" | "prompt_session" | "contact", data: {...} }
 * "contact" holds only { name, email }, kept apart from the answers so it can be stored and deleted separately.
 * Storage, kept simple:
 *  - always logs one JSON line to stdout (Vercel Logs): the JSONL backup
 *  - if BLOB_READ_WRITE_TOKEN is set, also saves it to Vercel Blob at
 *    submissions/<kind>/<participant>-<timestamp>-<random>.json
 * Answers identify people by participant code, never by name; only "contact" records carry name and email.
 */
const KINDS = new Set(['about_you', 'prompt_session', 'contact']);
const MAX_BYTES = 200000;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'Invalid JSON.' });

  const kind = String(body.kind || '');
  if (!KINDS.has(kind)) return res.status(400).json({ error: 'Unknown kind.' });
  const participant = String(body.participant || 'unknown').replace(/[^\w-]/g, '').slice(0, 40) || 'unknown';
  const line = JSON.stringify({ type: 'submit', kind, participant, at: new Date().toISOString(), data: body.data ?? null });
  if (line.length > MAX_BYTES) return res.status(413).json({ error: 'Too large.' });

  console.log(line);
  let stored = 'log';
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { put } = require('@vercel/blob');
      await put(`submissions/${kind}/${participant}-${Date.now()}.json`, line, { access: 'public', contentType: 'application/json', addRandomSuffix: true });
      stored = 'blob';
    } catch (e) { console.error('Blob write failed:', e.message); }
  }
  return res.status(200).json({ ok: true, stored });
};
