'use strict';
/*
 * Vercel serverless function: POST /api/submit
 * Body: { participant: "P......", sessionId?: "S.....", kind: <KIND>, data: {...} }
 *
 * Storage:
 *  - "contact" (name, email only) goes to the contacts table, kept apart so it can be deleted on its own.
 *  - every other kind goes to the submissions table as JSONB.
 *  - one JSON line is always written to stdout (Vercel Logs) as a short-lived backup.
 * Answers identify people by participant code only, never by name.
 * (Vercel Blob is no longer used: it stored submissions at public URLs.)
 */
const { dbInsert, dbEnabled, rowMeta, parseBody, cleanId } = require('./_lib.js');

const KINDS = new Set(['consent', 'about_you', 'contact', 'probe', 'response', 'report', 'prompt_session', 'debrief', 'event']);
const MAX_BYTES = 200000;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const body = parseBody(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON.' });

  const kind = String(body.kind || '');
  if (!KINDS.has(kind)) return res.status(400).json({ error: 'Unknown kind.' });
  const participant = cleanId(body.participant, 'unknown');
  const sessionId = body.sessionId ? cleanId(body.sessionId, null) : null;
  const data = body.data ?? null;
  const size = JSON.stringify(data).length;
  if (size > MAX_BYTES) return res.status(413).json({ error: 'Too large.' });

  // Log line never carries name or email.
  console.log(JSON.stringify({ type: 'submit', kind, participant, sessionId, at: new Date().toISOString(), data: kind === 'contact' ? '[contact]' : data }));

  if (!dbEnabled) return res.status(200).json({ ok: true, stored: 'log' });

  let r;
  if (kind === 'contact') {
    r = await dbInsert('contacts', {
      participant,
      name: String((data && data.name) || '').slice(0, 200) || null,
      email: String((data && data.email) || '').slice(0, 200) || null,
    });
  } else {
    r = await dbInsert('submissions', { participant, session_id: sessionId, kind, data, ...rowMeta() });
  }
  if (!r.ok) return res.status(502).json({ ok: false, stored: 'log', error: 'Could not save. The log copy was kept.' });
  return res.status(200).json({ ok: true, stored: 'db' });
};
