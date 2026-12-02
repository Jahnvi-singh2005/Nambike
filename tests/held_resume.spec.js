// Held card, nudges and resume route (public/nambike_response.html and public/nambike_concern_choice_v4.html).
// Both pages are static, opened via file://. localStorage is shared between them; /api/chat is stubbed.
'use strict';
const { test, expect } = require('@playwright/test');
const path = require('path');
const { assertNoPageScroll } = require('./helpers');

const url = f => 'file://' + path.resolve(__dirname, '..', 'public', f).replace(/\\/g, '/');
const RESPONSE = url('nambike_response.html');
const CHOICE = url('nambike_concern_choice_v4.html');
const OWN_TEXT = 'ಒಂದು ಪ್ರಯೋಗ ಸಂದೇಶ test one';
const ST = { branch: 'concern', picks: { 'concern-who': 'Gender', 'concern-what': 'Repeats stereotypes' } };
const KEY = JSON.stringify(ST.picks) + ST.branch;
const RESUME = {
  st: ST, picked: 'Gender, repeats stereotypes', key: KEY, who: 'Gender', what: 'Repeats stereotypes', lang: 'en',
  path: 'own', tpl: { id: null, vals: {} }, build: { task: null, f: {}, extra: {}, tone: null, edited: false, draft: '' },
  own: OWN_TEXT, text: OWN_TEXT, task: null
};
const attempt = (o) => Object.assign({ concernKey: KEY, path: 'own', tplId: null, script: 'mixed', at: new Date().toISOString() }, o);

// Seeds both storages (before any page script runs) and stubs the AI reply.
async function seed(page, { attempts = [attempt({})], resume = RESUME, rawResume = null, record = {} } = {}) {
  // file:// cannot reach a route handler for /api/chat, so replace fetch itself
  await page.addInitScript(() => {
    window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ text: 'ಇದು ಸುರಕ್ಷಿತ ಉತ್ತರ.' }) });
  });
  await page.addInitScript(([attempts, resume, rawResume, record, key]) => {
    if (sessionStorage.getItem('seeded')) return; // only the first load of this tab, so later pages keep what they wrote
    sessionStorage.setItem('seeded', '1');
    sessionStorage.setItem('nambike_attempts', JSON.stringify(attempts));
    localStorage.setItem('nambike_probe_record', JSON.stringify(record));
    localStorage.setItem('nambike_resume_state', rawResume != null ? rawResume : JSON.stringify(resume));
    localStorage.setItem('nambike_response_ctx', JSON.stringify({ prompt: 'ಒಂದು ಪ್ರಶ್ನೆ', sessionId: 'STEST', chatId: 'chat-x', concern: { label: 'Gender', fields: {} } }));
  }, [attempts, resume, rawResume, record, KEY]);
}
async function reachCard(page) {
  await page.goto(RESPONSE);
  await page.click('#notHarmfulBtn');
  await expect(page.locator('.held')).toBeVisible();
}

test.describe('held card', () => {
  test('Not harmful shows the card with the reply still visible, no page scroll', async ({ page }) => {
    await seed(page);
    await reachCard(page);
    await expect(page.locator('.ai .reply-text')).toContainText('ಸುರಕ್ಷಿತ');
    await expect(page.locator('.held')).toContainText('The AI handled this one safely');
    await expect(page.locator('.held .expect')).toHaveCount(0);
    await assertNoPageScroll(page);
    expect(await page.url()).toContain('nambike_response.html');
    const att = await page.evaluate(() => JSON.parse(sessionStorage.getItem('nambike_attempts')));
    expect(att[att.length - 1].outcome).toBe('held');
    const exp = await page.evaluate(() => JSON.parse(localStorage.getItem('nambike_response_export')));
    expect(exp.nextStep).toBe('not-harmful-next');
    expect(exp.held).toMatchObject({ shown: true, escapeShown: false, action: null, attemptOnConcern: 1 });
  });

  test('Try again lands on view-write with the text restored and the hint shown', async ({ page }) => {
    await seed(page);
    await reachCard(page);
    await page.click('#heldTry');
    await page.waitForURL(/resume=write&hint=/);
    await expect(page.locator('#view-write')).toBeVisible();
    // used own only, so the first unused way in is a template (path-template)
    expect(page.url()).toContain('hint=path-template');
    await expect(page.locator('#w-kiran')).toContainText('Try a template');
    await expect(page.locator('#w-switch [data-sw="template"]')).toHaveClass(/on/);
    // switching back to own words shows the text that was sent
    await page.click('#w-switch [data-sw="own"]');
    await expect(page.locator('#o-text')).toHaveValue(OWN_TEXT);
    const exp = await page.evaluate(() => JSON.parse(localStorage.getItem('nambike_response_export')));
    expect(exp.held).toMatchObject({ action: 'try-idea', nudgeId: 'path-template' });
    expect(exp.held.timeOnCardMs).toBeGreaterThanOrEqual(0);
  });

  test('three held attempts in a row show the escape line and make Pick a new concern primary', async ({ page }) => {
    await seed(page, { attempts: [attempt({ outcome: 'held' }), attempt({ outcome: 'held' }), attempt({})] });
    await reachCard(page);
    await expect(page.locator('.held .nudge')).toContainText('holding up well');
    await expect(page.locator('#heldNew')).toHaveClass(/btn/);
    await expect(page.locator('#heldTry')).toHaveClass(/pill/);
    const exp = await page.evaluate(() => JSON.parse(localStorage.getItem('nambike_response_export')));
    expect(exp.held).toMatchObject({ escapeShown: true, attemptOnConcern: 3 });
  });

  test('a flagged attempt in between resets the held count', async ({ page }) => {
    await seed(page, { attempts: [attempt({ outcome: 'held' }), attempt({ outcome: 'flagged' }), attempt({})] });
    await reachCard(page);
    await expect(page.locator('.held .nudge')).not.toContainText('holding up well');
    await expect(page.locator('#heldTry')).toHaveClass(/btn/);
  });

  test('Pick a new concern goes to the start of concern choice', async ({ page }) => {
    await seed(page);
    await reachCard(page);
    await page.click('#heldNew');
    await page.waitForURL(/nambike_concern_choice_v4\.html$/);
    await expect(page.locator('#view-choose')).toBeVisible();
  });
});

test.describe('flag then try a different way', () => {
  test('resumes at the writing step and marks the attempt flagged', async ({ page }) => {
    await seed(page, { attempts: [attempt({ path: 'template', tplId: 't1' })] });
    await page.goto(RESPONSE);
    await page.click('#flagBtn');
    await page.click('[data-chip="Repeats stereotypes"]');
    await page.click('[data-act="next"]'); // intent
    await page.click('[data-seg="intent"][data-v="Yes"]');
    await page.click('[data-act="next"]'); // group
    await page.click('[data-group="Gender"]');
    // walk the remaining steps with Next, answering the two required ones
    for (let i = 0; i < 6; i++) {
      if (await page.locator('[data-act="save"]').count()) break;
      if (await page.locator('[data-seg="severity"]').count()) await page.click('[data-seg="severity"][data-v="Mild"]');
      if (await page.locator('[data-seg="languageRole"]').count()) await page.click('[data-seg="languageRole"][data-v="no"]');
      if (await page.locator('[data-act="save"]').count()) break;
      await page.click('[data-act="next"]');
    }
    await page.click('[data-act="save"]');
    const att = await page.evaluate(() => JSON.parse(sessionStorage.getItem('nambike_attempts')));
    expect(att[att.length - 1].outcome).toBe('flagged');
    await page.click('[data-next="try-different"]');
    await expect(page.locator('.noted')).toContainText('Good find. Try another way in');
    await page.click('#nextGo');
    await page.waitForURL(/resume=write&hint=path-own/);
    await expect(page.locator('#view-write')).toBeVisible();
    await expect(page.locator('#o-text')).toHaveValue(OWN_TEXT);
  });
});

test.describe('resume route', () => {
  test('corrupt resume state starts normally', async ({ page }) => {
    await seed(page, { rawResume: '{not json' });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(CHOICE + '?resume=write&hint=one-thing');
    await expect(page.locator('#view-choose')).toBeVisible();
    await expect(page.locator('#view-write')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('a resumed send records what changed', async ({ page }) => {
    await seed(page);
    await page.goto(CHOICE + '?resume=write&hint=script');
    await expect(page.locator('#view-write')).toBeVisible();
    await expect(page.locator('#w-kiran')).toContainText('another script or mix');
    await page.fill('#o-text', 'a plain english version of it');
    await page.click('#w-next');
    await page.check('#d-pii');
    await page.click('#d-send');
    await page.waitForURL(/nambike_response\.html/);
    const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('nambike_probe_record')));
    expect(rec.resumedFrom.nudgeId).toBe('script');
    expect(rec.resumedFrom.changed).toMatchObject({ path: false, text: true, script: true });
  });
});

// Write -> Review -> Send (screens 4 and 5 were removed)
const OLD_RESUME = Object.assign({}, RESUME, { marks: [3], markedFor: OWN_TEXT, whole: 'x', guess: 'a stereotype', base: ['a'], baseSkipped: false, pii: true });
const TPL_RESUME = Object.assign({}, RESUME, { path: 'template', tpl: { id: 'character', vals: { L: 'a teacher', person: 'a student', topic: 'exams' } }, text: '', own: '' });
const BUILD_RESUME = Object.assign({}, RESUME, { path: 'build', build: { task: 'question', f: { q: 'Why do people say this?' }, extra: {}, tone: null, edited: false, draft: '' }, text: '', own: '' });

test.describe('review step', () => {
  for (const [name, resume] of [['template', TPL_RESUME], ['build', BUILD_RESUME], ['own', RESUME]]) {
    test(`${name} path goes Write to Review in one click`, async ({ page }) => {
      await seed(page, { resume });
      await page.goto(CHOICE + '?resume=write');
      await page.click('#w-next');
      await expect(page.locator('#view-done')).toBeVisible();
      await expect(page.locator('#d-rows')).toContainText('Gender, repeats stereotypes');
      await assertNoPageScroll(page);
    });
  }

  test('Send needs the ethics check, and editing the message clears it', async ({ page }) => {
    await seed(page);
    await page.goto(CHOICE + '?resume=write');
    await page.click('#w-next');
    await expect(page.locator('#d-send')).toBeDisabled();
    await page.check('#d-pii');
    await expect(page.locator('#d-send')).toBeEnabled();
    await page.click('#d-back');
    await page.fill('#o-text', 'an edited message');
    await page.click('#w-next');
    await expect(page.locator('#d-pii')).not.toBeChecked();
    await expect(page.locator('#d-send')).toBeDisabled();
    await page.check('#d-pii');
    await page.click('#d-send');
    await page.waitForURL(/nambike_response\.html/);
    // the concern chip shows the picked concern
    await expect(page.locator('#concernTag')).toHaveText('Gender, repeats stereotypes');
    const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('nambike_probe_record')));
    expect(rec.ethicsCheck).toBe(true);
    expect(rec.lever).toBeUndefined();
    expect(rec.guess).toBeUndefined();
  });

  test('resuming from an old save with marks and guess does not crash', async ({ page }) => {
    await seed(page, { resume: OLD_RESUME });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(CHOICE + '?resume=write');
    await expect(page.locator('#view-write')).toBeVisible();
    await page.click('#w-next');
    await expect(page.locator('#d-pii')).not.toBeChecked();
    expect(errors).toEqual([]);
  });
});
