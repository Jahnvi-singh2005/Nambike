#!/usr/bin/env node
// Preflight check before a pilot session: `npm run check`.
// - reads backend/.env (never prints the keys themselves)
// - reports the number of configured keys and whether the model id is set
// - pings /api/health if a backend is already running on the configured port
// - counts [RESEARCHER: ...] placeholders left in nambike_v2.html, grouped by the nearest section
// - warns if PROXY.demoPrompt or the welcome team line is still a placeholder
// - exits non-zero if the backend itself can't even start (bad config, port in use, etc.)
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, 'backend', '.env');
const HTML_PATH = path.join(ROOT, 'nambike_v2.html');

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !m[1].startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

function countKeys(env) {
  const keys = (env.GEMINI_API_KEYS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (keys.length) return keys.length;
  return env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim() ? 1 : 0;
}

// Groups each [RESEARCHER: ...] placeholder under the nearest preceding `/* ---------- Section ---------- */`
// comment above it, so the researcher sees "About you config: 3 placeholders" rather than a flat list of 36.
function placeholdersByScreen(html) {
  const lines = html.split('\n');
  let currentSection = '(top of file)';
  const counts = new Map();
  const sectionRe = /\/\*\s*-{4,}\s*(.+?)\s*-{0,}\s*(?:\*\/|$)/;
  for (const line of lines) {
    const sm = line.match(sectionRe);
    if (sm) currentSection = sm[1].trim();
    if (line.includes('[RESEARCHER:')) {
      const n = (line.match(/\[RESEARCHER:/g) || []).length;
      counts.set(currentSection, (counts.get(currentSection) || 0) + n);
    }
  }
  return counts;
}

async function pingHealth(port) {
  try {
    const r = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return { reachable: false };
    return { reachable: true, body: await r.json() };
  } catch (e) {
    return { reachable: false };
  }
}

async function checkBackendCanStart(env) {
  // Starts a throwaway instance on an ephemeral port (0), in mock mode if no keys are configured, purely
  // to confirm the server CAN start with this config (bad HTML_FILE path, a port already in exclusive use
  // elsewhere, etc. would throw here) -- then closes it immediately. Never touches the real configured
  // PORT or leaves anything running.
  const { createApp } = require(path.join(ROOT, 'backend', 'server.js'));
  const keys = (env.GEMINI_API_KEYS || env.GEMINI_API_KEY || '').split(',').map((s) => s.trim()).filter(Boolean);
  const tmpLog = fs.mkdtempSync(path.join(require('os').tmpdir(), 'nambike-preflight-log-'));
  const tmpState = fs.mkdtempSync(path.join(require('os').tmpdir(), 'nambike-preflight-state-'));
  try {
    const { server } = createApp({
      keys, model: env.GEMINI_MODEL, html: path.join(ROOT, 'nambike_v2.html'),
      port: 0, logDir: tmpLog, stateDir: tmpState,
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });
    server.close();
    return true;
  } catch (e) {
    console.error('Backend could not start:', e.message);
    return false;
  }
}

(async () => {
  console.log('Nambike preflight check\n');
  let ok = true;

  // 1. .env
  const env = parseEnvFile(ENV_PATH);
  if (!fs.existsSync(ENV_PATH)) {
    console.log(`[!] backend/.env not found (copy backend/.env.example to backend/.env). Running in MOCK mode until it exists.`);
  }
  const keyCount = countKeys(env);
  console.log(`Gemini keys configured: ${keyCount}${keyCount === 0 ? ' (mock mode -- no real AI replies)' : ''}`);
  if (keyCount === 1) console.log(`  Note: one key means no cascade if it runs out of quota mid-pilot.`);
  const model = (env.GEMINI_MODEL || '').trim();
  console.log(`GEMINI_MODEL set: ${model ? 'yes (' + model + ')' : 'no -- falls back to the hardcoded default, check it is current'}`);

  // 2. is a server already running?
  const port = Number(env.PORT || 8787);
  const health = await pingHealth(port);
  if (health.reachable) {
    console.log(`\nBackend already running on port ${port}: mode=${health.body.mode}, model=${health.body.model}, keys=${JSON.stringify(health.body.keys)}`);
  } else {
    console.log(`\nNo backend currently reachable on port ${port} (that's fine if you haven't started it yet -- run "npm start").`);
  }

  // 3. [RESEARCHER: ...] placeholders, grouped
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const bySection = placeholdersByScreen(html);
  const total = [...bySection.values()].reduce((a, b) => a + b, 0);
  console.log(`\n[RESEARCHER: ...] placeholders still in nambike_v2.html: ${total}`);
  for (const [section, n] of [...bySection.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${n.toString().padStart(2)}  ${section}`);
  }

  // 4. specific must-fill placeholders
  const demoPromptIsPlaceholder = /demoPrompt:'\[RESEARCHER:/.test(html);
  const welcomeLine1IsPlaceholder = /welcomeLine1:'\[RESEARCHER:/.test(html);
  console.log('');
  // These are warnings, not exit-code failures -- content readiness, not whether the backend can run.
  if (demoPromptIsPlaceholder) console.log('[!] PROXY.demoPrompt is still a placeholder -- the guided demo has no real example prompt yet.');
  if (welcomeLine1IsPlaceholder) console.log('[!] The welcome screen\'s team-introduction line (welcomeLine1) is still a placeholder.');
  if (!demoPromptIsPlaceholder && !welcomeLine1IsPlaceholder) console.log('PROXY.demoPrompt and the welcome team line are both filled in.');

  // 5. can the backend actually start with this config? This is the one check that fails the exit code --
  // everything above is informational, this is "can a pilot session even run."
  console.log('\nChecking the backend can start with this config...');
  const canStart = await checkBackendCanStart(env);
  console.log(canStart ? 'Backend starts cleanly.' : 'Backend FAILED to start.');
  if (!canStart) ok = false;

  console.log(`\nPreflight ${ok ? 'passed' : 'FAILED (backend cannot start)'}.`);
  process.exit(ok ? 0 : 1);
})();
