// Why-you page: routing from the intro, Continue/Back, no page scroll, no em/en dashes in STRINGS.
'use strict';
const { test, expect } = require('@playwright/test');
const path = require('path');
const url = (f) => 'file://' + path.resolve(__dirname, '..', 'public', f).replace(/\\/g, '/');

test('intro Finish lands on why-you', async ({ page }) => {
  await page.goto(url('nambike_intro_v6.html'));
  for (let i = 0; i < 6; i++) {
    if (i === 1) { await page.click('#showreply'); await page.click('#notice'); }
    if (i === 5) await page.click('#showleak');
    await page.click('#next');
  }
  await expect(page.locator('#next')).toHaveText('Finish →');
  await page.click('#next');
  await expect(page).toHaveURL(/nambike_why_you\.html$/);
});

test('intro skip links land on why-you', async ({ page }) => {
  await page.goto(url('nambike_intro_v6.html'));
  await page.click('#skiphero a');
  await expect(page).toHaveURL(/nambike_why_you\.html$/);
  await page.goto(url('nambike_intro_v6.html'));
  await page.click('#next');
  await page.click('#skipintro');
  await expect(page).toHaveURL(/nambike_why_you\.html$/);
});

test('Continue logs and goes to concern choice; Back returns to intro', async ({ page }) => {
  await page.goto(url('nambike_why_you.html'));
  await page.click('#next');
  await expect(page).toHaveURL(/nambike_concern_choice_v4\.html$/);
  const seen = JSON.parse(await page.evaluate(() => sessionStorage.getItem('nambike_why_you_seen')));
  expect(typeof seen.timeOnPageMs).toBe('number');
  expect(Date.parse(seen.seenAt)).not.toBeNaN();
  await page.goto(url('nambike_why_you.html'));
  await page.click('#back');
  await expect(page).toHaveURL(/nambike_intro_v6\.html$/);
});

test('no page scroll, no dashes in STRINGS', async ({ page }) => {
  await page.goto(url('nambike_why_you.html'));
  await page.waitForTimeout(900);
  const o = await page.evaluate(() => { const d = document.documentElement; return [d.scrollHeight - d.clientHeight, d.scrollWidth - d.clientWidth]; });
  expect(o[0]).toBeLessThanOrEqual(1);
  expect(o[1]).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => { const m = document.getElementById('main'); return m.scrollHeight - m.clientHeight; })).toBeLessThanOrEqual(1);
  const s = await page.evaluate(() => JSON.stringify(window.NAMBIKE_STRINGS));
  expect(s).not.toMatch(/[–—]/);
});
