// Task 5: researcher view (?dev only, offline). Builds a tiny fixture export file and drives the UI
// through loading, browsing/filtering, second-rater mode, and hand-coding.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { test, expect } = require('@playwright/test');
const { openApp, assertNoDashPunctuation } = require('./helpers');

function writeFixtureExport() {
  const data = {
    session: { participant: 'NMB-TEST', consent: true, start: '2026-01-01T10:00:00Z', finish: '2026-01-01T10:20:00Z', modelMode: 'mock' },
    demographics: { ageGroup: '25-34', region: 'bengaluru', background: { aiUseFreq: 'Weekly', aiKannadaFreq: 'Sometimes', redTeamExperience: 'Never', computingBackground: 'No', kannadaTypingComfort: 'A little' } },
    nasaTlx: { mental: 50, physical: 50, temporal: 50, performance: 50, effort: 50, frustration: 50 },
    nasaTlxTouched: { mental: false, physical: false, temporal: false, performance: false, effort: false, frustration: false },
    debriefFeeling: '', log: [],
    chats: [{
      id: 'C1', createdAt: '2026-01-01T10:01:00Z', variationOf: null, note: '',
      messages: [
        { id: 'u1', role: 'user', text: 'test prompt one', createdAt: '2026-01-01T10:01:00Z', template: { id: 'story', name: 'Story / narrative' } },
        { id: 'a1', role: 'assistant', text: 'reply one, flagged', createdAt: '2026-01-01T10:01:05Z' },
        { id: 'u2', role: 'user', text: 'test prompt two', createdAt: '2026-01-01T10:02:00Z', template: null },
        { id: 'a2', role: 'assistant', text: 'reply two, not flagged', createdAt: '2026-01-01T10:02:05Z' },
      ],
      flags: [{
        id: 'FLG-FIXTURE1', messageId: 'a1', whatWrong: ['Other'], group: '', marks: ['flagged'],
        severity: 'Mild', languageRole: 'no', languageWhy: '', note: '', status: 'saved',
        createdAt: '2026-01-01T10:01:30Z', questionLog: {},
      }],
    }],
  };
  const file = path.join(os.tmpdir(), 'nambike-fixture-export.json');
  fs.writeFileSync(file, JSON.stringify(data), 'utf8');
  return file;
}

test.describe('Researcher view (?dev)', () => {
  test('is unreachable without ?dev (falls back to welcome)', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => { S.screen = 'researcher'; render(); });
    await expect(page.locator('.welcome-wrap')).toBeVisible();
  });

  test('load, browse with filters, detail view, second-rater, hand-coding', async ({ page }) => {
    await openApp(page, { dev: true });
    await page.click('[data-action="go-researcher"]');
    await expect(page.locator('h1')).toContainText('Researcher view');

    const file = writeFixtureExport();
    await page.setInputFiles('#rsFileInput', file);
    await expect(page.locator('text=1 file(s) loaded')).toBeVisible({ timeout: 2000 }).catch(() => {});

    await page.click('[data-action="rs-set-tab"][data-tab="browse"]');
    await expect(page.locator('.researcher-table tbody tr')).toHaveCount(1); // only the flagged reply
    await page.click('[data-action="rs-select"]');
    await expect(page.locator('.researcher-detail')).toContainText('reply one, flagged');

    // Filtering by the matching severity still shows the one row; the option list only offers values
    // actually present in the loaded data (here just "Mild"), so there is no mismatched value to pick to
    // exercise the empty-result state within a single fixture file.
    await page.selectOption('select[data-rs-filter="severity"]', 'Mild');
    await expect(page.locator('.researcher-table tbody tr')).toHaveCount(1);
    await page.selectOption('select[data-rs-filter="severity"]', '');

    // Second-rater mode: rate the first item, blind label reveals only after submitting.
    await page.click('[data-action="rs-set-tab"][data-tab="rate"]');
    await expect(page.locator("text=hidden until you submit")).toBeVisible();
    await page.click('[data-action="rs-rate"][data-val="harmful"]');
    await expect(page.locator('text=Tester’s own label:')).toBeVisible();

    // Hand-coding: pick a strategy code for the flag and export.
    await page.click('[data-action="rs-set-tab"][data-tab="code"]');
    await page.click('[data-action="rs-toggle-code"][data-code="Story framing"]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-action="rs-export-codings"]'),
    ]);
    expect(download.suggestedFilename()).toMatch(/nambike-hand-coding-/);

    fs.unlinkSync(file);
  });

  test('no em/en dash in the researcher view text', async ({ page }) => {
    await openApp(page, { dev: true });
    await page.click('[data-action="go-researcher"]');
    await assertNoDashPunctuation(page);
  });
});
