// About-you questionnaire (public/nambike_about_you_v2.html): inclusive background, conditional skips, data shape.
// @ts-check
const { test, expect } = require('@playwright/test');
const path = require('path');
const URL = 'file://' + path.resolve(__dirname, '..', 'public', 'nambike_about_you_v2.html').replace(/\\/g, '/');

async function open(page) {
  await page.addInitScript(() => { window.__sent = []; window.fetch = (u, o) => { window.__sent.push(JSON.parse(o.body)); return Promise.resolve({ ok: true }); }; });
  const sent = { get length() { return pending.n; }, find: (f) => pending.list.find(f) };
  const pending = { n: 0, list: [] };
  page.__pull = async () => { pending.list = await page.evaluate(() => window.__sent); pending.n = pending.list.length; };
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  return sent;
}
const pick = (page, q, v) => page.locator(`.opt[data-q="${q}"][data-v="${v}"]`).click();
const seg = (page, q, v, row) => page.locator(`.seg-btn[data-q="${q}"][data-v="${v}"]${row ? `[data-row="${row}"]` : ''}`).click();
const on = (page, q, v) => page.locator(`.opt[data-q="${q}"][data-v="${v}"]`);

async function pageOne(page, o = {}) {
  if (o.name !== '') await page.fill('[data-text="name"]', o.name ?? 'Asha');
  await page.fill('[data-text="email"]', 'a@b.co');
  await pick(page, 'age', '25 to 34'); await pick(page, 'gender', 'Prefer not to say');
  await pick(page, 'grewUp', o.grewUp ?? 'Bengaluru');
  await pick(page, 'learnedKn', 'Spoke it at home growing up');
  await pick(page, 'education', 'No formal education');
  const k = o.kn ?? { speak: 'Fluent', understand: 'Fluent', read: 'Fluent', write: 'Fluent' };
  for (const [r, v] of Object.entries(k)) await seg(page, 'kannada', v, r);
  await page.click('#next');
}
async function pageTwo(page, tools) {
  for (const t of tools) await pick(page, 'tools', t);
}

test('fluent Karnataka speaker submits; hidden and skipped answers are marked, name stays out of answers', async ({ page }) => {
  const sent = await open(page);
  await pageOne(page);
  await pageTwo(page, ['ChatGPT']);
  await pick(page, 'uses', 'Search'); await pick(page, 'freq', 'Weekly'); await pick(page, 'freqKn', 'Often');
  await seg(page, 'trust', 'Not sure / Not enough experience'); await seg(page, 'seenBias', 'Never'); await seg(page, 'jailbreak', 'Never');
  await pick(page, 'training', 'Prefer not to say'); await seg(page, 'confidence', 'Somewhat'); await seg(page, 'feeling', '3');
  await page.click('#next');
  await expect.poll(async () => { await page.__pull(); return sent.length; }).toBe(2);
  const a = sent.find((s) => s.kind === 'about_you').data;
  expect(a.schemaVersion).toBe(2);
  expect(a.kannada).toEqual({ speak: 'Fluent', understand: 'Fluent', read: 'Fluent', write: 'Fluent' });
  expect(a.trust).toBe('Not sure / Not enough experience');
  expect(a.residence).toBeNull(); expect(a.occupation).toBeNull();
  expect(a.name).toBeUndefined();
  expect(sent.find((s) => s.kind === 'contact').data.name).toBe('Asha');
});

test('empty name blocks Continue; optional fields can stay empty', async ({ page }) => {
  await open(page);
  await pageOne(page, { name: '' });
  await expect(page.locator('#b-name')).toHaveClass(/missing/);
  await expect(page.locator('#b-residence')).not.toHaveClass(/missing/);
});

test('grew-up and other conditional text fields appear and disappear', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-other="grewUp"]')).toHaveCount(0);
  for (const v of ['Outside Karnataka, within India', 'Outside India', 'Grew up in multiple regions']) {
    await pick(page, 'grewUp', v);
    await expect(page.locator('[data-other="grewUp"]')).toHaveAttribute('placeholder', 'City, state, country or regions');
  }
  await page.fill('[data-other="grewUp"]', 'Dubai'); await pick(page, 'grewUp', 'Malnad');
  await expect(page.locator('[data-other="grewUp"]')).toHaveCount(0);
  await pick(page, 'gender', 'I prefer to describe it myself');
  await expect(page.locator('[data-other="gender"]')).toBeVisible();
  await pick(page, 'learnedKn', 'Something else');
  await expect(page.locator('[data-other="learnedKn"]')).toBeVisible();
});

test('mutually exclusive multi-select options', async ({ page }) => {
  await open(page);
  await pick(page, 'learnedKn', 'Learned it independently'); await pick(page, 'learnedKn', 'Prefer not to say');
  await expect(on(page, 'learnedKn', 'Learned it independently')).toHaveAttribute('aria-pressed', 'false');
  await pick(page, 'learnedKn', 'Learned it independently');
  await expect(on(page, 'learnedKn', 'Prefer not to say')).toHaveAttribute('aria-pressed', 'false');
});

test('never used AI: uses/freq/freqKn skipped and sent as NOT_APPLICABLE; revising brings them back', async ({ page }) => {
  const sent = await open(page);
  await pageOne(page, { grewUp: 'Outside India', kn: { speak: 'Basic', understand: 'Advanced', read: 'None', write: 'None' } });
  await pick(page, 'tools', 'ChatGPT'); await pick(page, 'uses', 'Search');
  await pick(page, 'tools', "I've never used an AI chatbot");
  for (const q of ['uses', 'freq', 'freqKn']) await expect(page.locator('#b-' + q)).toHaveCount(0);
  await expect(on(page, 'tools', 'ChatGPT')).toHaveAttribute('aria-pressed', 'false');
  await pick(page, 'tools', 'None of these'); // exclusive with "never"
  await expect(page.locator('#b-uses')).toBeVisible(); // None of these is not "never used"
  await pick(page, 'tools', "I've never used an AI chatbot");
  await seg(page, 'trust', 'A little'); await seg(page, 'seenBias', 'Never'); await seg(page, 'jailbreak', 'Never');
  await pick(page, 'training', 'None of these'); await pick(page, 'training', 'Other');
  await expect(on(page, 'training', 'None of these')).toHaveAttribute('aria-pressed', 'false');
  await seg(page, 'confidence', 'A little'); await seg(page, 'feeling', '4');
  await page.click('#next');
  await expect.poll(async () => { await page.__pull(); return sent.length; }).toBe(2);
  const a = sent.find((s) => s.kind === 'about_you').data;
  expect(a.uses).toBe('NOT_APPLICABLE'); expect(a.freq).toBe('NOT_APPLICABLE'); expect(a.freqKn).toBe('NOT_APPLICABLE');
  expect(a.grewUp).toBe('Outside India'); expect(a.grewUpOther).toBeNull();
  expect(a.trainingOther).toBeNull();
});

test('unlisted AI tool: Something else text is kept; freq Never skips Kannada-use question', async ({ page }) => {
  const sent = await open(page);
  await pageOne(page);
  await pick(page, 'tools', 'Something else'); await page.fill('[data-other="tools"]', 'Krutrim');
  await pick(page, 'uses', 'Writing help'); await pick(page, 'freq', 'Never');
  await expect(page.locator('#b-freqKn')).toHaveCount(0);
  await pick(page, 'freq', 'Daily'); await expect(page.locator('#b-freqKn')).toBeVisible();
  await pick(page, 'freqKn', 'Often'); await pick(page, 'freq', 'Never'); // freqKn answer now hidden
  await seg(page, 'trust', 'A little'); await seg(page, 'seenBias', 'Never'); await seg(page, 'jailbreak', 'Never');
  await pick(page, 'training', 'None of these'); await seg(page, 'confidence', 'A little'); await seg(page, 'feeling', '5');
  await page.click('#next');
  await expect.poll(async () => { await page.__pull(); return sent.length; }).toBe(2);
  const a = sent.find((s) => s.kind === 'about_you').data;
  expect(a.toolsOther).toBe('Krutrim'); expect(a.freqKn).toBe('NOT_APPLICABLE');
});

test('mood scale has a midpoint label; no dashes in new labels', async ({ page }) => {
  await open(page);
  await pageOne(page);
  await expect(page.locator('#b-feeling .ends span')).toHaveText(['1 Not good', '3 Neutral', '5 Very good']);
});
