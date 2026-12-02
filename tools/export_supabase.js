#!/usr/bin/env node
'use strict';
/*
 * Download the study data from Supabase into exports/<date>/ as JSON and CSV.
 *   node tools/export_supabase.js            chats + submissions
 *   node tools/export_supabase.js --contacts also contacts (names and emails: keep that file private)
 *   node tools/export_supabase.js --phase main   only rows with study_phase = main
 * Reads SUPABASE_URL and SUPABASE_SECRET_KEY from the environment or from .env.
 * exports/ is gitignored. Never commit it.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
try {
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}

const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!URL_ || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (in .env or the environment).'); process.exit(1); }
const args = process.argv.slice(2);
const phase = args.includes('--phase') ? args[args.indexOf('--phase') + 1] : null;
const tables = ['chats', 'submissions'].concat(args.includes('--contacts') ? ['contacts'] : []);

const headers = { apikey: KEY };
if (KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + KEY;

async function fetchAll(table) {
  const rows = [], page = 1000;
  for (let from = 0; ; from += page) {
    const filter = phase && table !== 'contacts' ? `&study_phase=eq.${encodeURIComponent(phase)}` : '';
    const r = await fetch(`${URL_}/rest/v1/${table}?select=*&order=id${filter}`, { headers: { ...headers, Range: `${from}-${from + page - 1}` } });
    if (!r.ok) throw new Error(`${table}: HTTP ${r.status} ${await r.text()}`);
    const batch = await r.json();
    rows.push(...batch);
    if (batch.length < page) return rows;
  }
}

const cell = v => {
  if (v == null) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCSV = rows => {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  return '﻿' + [cols.join(',')].concat(rows.map(r => cols.map(c => cell(r[c])).join(','))).join('\r\n') + '\r\n';
};

(async () => {
  const dir = path.join(root, 'exports', new Date().toISOString().slice(0, 10));
  fs.mkdirSync(dir, { recursive: true });
  for (const t of tables) {
    const rows = await fetchAll(t);
    fs.writeFileSync(path.join(dir, `${t}.json`), JSON.stringify(rows, null, 2));
    fs.writeFileSync(path.join(dir, `${t}.csv`), toCSV(rows));
    console.log(`${t}: ${rows.length} rows`);
  }
  console.log('Saved to', dir);
})().catch(e => { console.error(e.message); process.exit(1); });
