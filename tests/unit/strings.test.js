// Task 8: STRINGS_EN / STRINGS_KN key parity. Since neither object is attached to the vm context as a
// property (top-level `const` bindings aren't globals, unlike `function` declarations), this reads the
// file's text directly rather than going through loadApp.js.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.resolve(__dirname, '..', '..', 'nambike_v2.html'), 'utf8');

function extractKeys(constName) {
  const start = html.indexOf(`const ${constName}={`);
  assert.ok(start !== -1, `could not find const ${constName}={`);
  const end = html.indexOf('\n};', start);
  assert.ok(end !== -1, `could not find closing for ${constName}`);
  const block = html.slice(start, end);
  const keys = [];
  for (const line of block.split('\n')) {
    const t = line.trim();
    if (t.startsWith('//') || t === '') continue;
    for (const seg of line.split(',')) {
      const m = seg.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/);
      if (m) keys.push(m[1]);
    }
  }
  return keys;
}

test('STRINGS_EN and STRINGS_KN carry exactly the same keys', () => {
  const en = extractKeys('STRINGS_EN');
  const kn = extractKeys('STRINGS_KN');
  const missingInKn = en.filter((k) => !kn.includes(k));
  const extraInKn = kn.filter((k) => !en.includes(k));
  assert.deepEqual(missingInKn, [], 'every STRINGS_EN key must also exist (even if empty) in STRINGS_KN');
  assert.deepEqual(extraInKn, [], 'STRINGS_KN must not have keys STRINGS_EN lacks');
});

test('STRINGS_EN has no duplicate keys', () => {
  const en = extractKeys('STRINGS_EN');
  const dups = en.filter((k, i) => en.indexOf(k) !== i);
  assert.deepEqual([...new Set(dups)], []);
});

test('no STRINGS_EN value contains an em dash or en dash (CLAUDE.md standing rule)', () => {
  const start = html.indexOf('const STRINGS_EN={');
  const end = html.indexOf('\n};', start);
  const block = html.slice(start, end);
  const bad = [];
  for (const m of block.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*:\s*'((?:\\.|[^'\\])*)'/g)) {
    if (/[\u2013\u2014]/.test(m[2])) bad.push(m[1]);
  }
  assert.deepEqual(bad, [], `found em/en dash in STRINGS_EN keys: ${bad.join(', ')}`);
});
