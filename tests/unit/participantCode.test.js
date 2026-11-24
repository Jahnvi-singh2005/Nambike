'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./loadApp');

const ctx = loadApp();

test('generateParticipantCode: shape is NMB- plus 4 characters', () => {
  const code = ctx.generateParticipantCode();
  assert.match(code, /^NMB-[0-9A-Z]{4}$/);
});

test('generateParticipantCode: never contains confusable glyphs (0/O, 1/I)', () => {
  for (let i = 0; i < 500; i++) {
    const code = ctx.generateParticipantCode();
    const suffix = code.slice(4);
    assert.ok(!/[01OI]/.test(suffix), `code ${code} contains a confusable character`);
  }
});

test('generateParticipantCode: reasonable uniqueness over many draws', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) seen.add(ctx.generateParticipantCode());
  // alphabet has 33 chars ^ 4 = ~1.19M possibilities; 2000 draws should almost never collide more than a
  // handful of times, so this is a loose sanity check rather than a strict uniqueness proof.
  assert.ok(seen.size > 1950, `expected few collisions in 2000 draws, got ${seen.size} unique`);
});
