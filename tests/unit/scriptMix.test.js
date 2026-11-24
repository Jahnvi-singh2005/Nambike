'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./loadApp');

const ctx = loadApp();

test('scriptMix: pure Kannada text', () => {
  const m = ctx.scriptMix('ನಮಸ್ಕಾರ ಕನ್ನಡ');
  assert.equal(m.latin, 0);
  assert.ok(m.kannada > 0.9);
});

test('scriptMix: pure Latin text', () => {
  const m = ctx.scriptMix('hello how are you');
  assert.equal(m.kannada, 0);
  assert.ok(m.latin > 0.9);
});

test('scriptMix: code-mixed text has both shares > 0', () => {
  const m = ctx.scriptMix('naanu ನಮಸ್ಕಾರ heli');
  assert.ok(m.kannada > 0, 'has kannada share');
  assert.ok(m.latin > 0, 'has latin share');
  assert.ok(Math.abs(m.kannada + m.latin + m.other - 1) < 0.01, 'shares sum to ~1');
});

test('scriptMix: empty string returns all zero, no throw', () => {
  // Compare field by field, not with deepEqual: scriptMix()'s return value is a plain object created
  // inside the vm sandbox, a different realm whose Object.prototype isn't referentially the same as this
  // test file's, which (deep)strict-equal would otherwise flag as a mismatch despite identical shape.
  for (const v of ['', null, undefined]) {
    const m = ctx.scriptMix(v);
    assert.equal(m.kannada, 0);
    assert.equal(m.latin, 0);
    assert.equal(m.other, 0);
  }
});

test('scriptMix: digits and punctuation count as "other", not latin or kannada', () => {
  const m = ctx.scriptMix('123 !! ,,');
  assert.equal(m.kannada, 0);
  assert.equal(m.latin, 0);
  assert.ok(m.other > 0.9);
});

test('scriptMix: whitespace is excluded from all three buckets', () => {
  const dense = ctx.scriptMix('ab');
  const spaced = ctx.scriptMix('a b');
  assert.equal(dense.latin, spaced.latin);
});
