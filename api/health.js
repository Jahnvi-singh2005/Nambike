'use strict';
/*
 * GET /api/health
 * Reports whether the database and model are configured, and runs one tiny query.
 * A Vercel cron (vercel.json) calls this once a day so the free Supabase project
 * always has activity and is never paused for inactivity.
 */
const { dbPing } = require('./_lib.js');
const { geminiEnabled, geminiModel, geminiStatuses } = require('./_gemini.js');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const db = await dbPing();
  return res.status(200).json({
    ok: true,
    db,
    model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
    mode: process.env.ANTHROPIC_API_KEY ? 'claude' : (geminiEnabled ? 'gemini' : 'mock'),
    fallback: geminiEnabled ? { model: geminiModel, keys: geminiStatuses() } : null,
    studyPhase: process.env.STUDY_PHASE || null,
  });
};
