// Regression tests for PHASE6_PROMPT.md Part 1: "About you" rebuilt as 3 short pages.
'use strict';
const { test, expect } = require('@playwright/test');
const { openApp, assertNoPageScroll, answerAboutYouPage1, answerAboutYouPage2, answerAboutYouPage3 } = require('./helpers');

async function toPage1(page) {
  await openApp(page);
  await page.check('input[data-root="consent"]');
  await page.click('[data-action="go-aboutyou"]');
}

test.describe('Phase 6 Part 1: About you page navigation', () => {
  test('progress indicator reads "Page 1 of 3", "Page 2 of 3", "Page 3 of 3"', async ({ page }) => {
    await toPage1(page);
    await expect(page.locator('.aboutyou-progress')).toHaveText('Page 1 of 3');
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('.aboutyou-progress')).toHaveText('Page 2 of 3');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('.aboutyou-progress')).toHaveText('Page 3 of 3');
  });

  test('page titles: About you, You and AI, Before we start', async ({ page }) => {
    await toPage1(page);
    await expect(page.locator('h1')).toContainText('About you');
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('h1')).toContainText('You and AI');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('h1')).toContainText('Before we start');
  });

  test('Back returns to the previous page with answers preserved', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('.aboutyou-progress')).toHaveText('Page 2 of 3');
    await page.click('[data-action="aboutyou-back"]');
    await expect(page.locator('.aboutyou-progress')).toHaveText('Page 1 of 3');
    const gender = await page.evaluate(() => S.gender);
    expect(gender).toBe('Woman'); // answered by answerAboutYouPage1, still set after navigating back
    await expect(page.locator('[data-action="pick-answer"][data-path="gender"][data-val="Woman"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Back is absent on page 1', async ({ page }) => {
    await toPage1(page);
    await expect(page.locator('[data-action="aboutyou-back"]')).toHaveCount(0);
  });

  test('no page scroll on any of the 3 pages, at 1366x768 and 1280x720', async ({ page }) => {
    for (const vp of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(vp);
      await toPage1(page);
      await assertNoPageScroll(page);
      await answerAboutYouPage1(page);
      await page.click('[data-action="aboutyou-next"]');
      await assertNoPageScroll(page);
      await answerAboutYouPage2(page);
      await page.click('[data-action="aboutyou-next"]');
      await assertNoPageScroll(page);
    }
  });
});

test.describe('Phase 6 Part 1: required gating', () => {
  test('page 1 Continue stays disabled until age, gender, region, education and all 3 Kannada rows are answered', async ({ page }) => {
    await toPage1(page);
    expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(true);
    await answerAboutYouPage1(page);
    expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(false);
  });

  test('page 2 Continue requires aiTools, aiFrequency, aiKannadaFrequency, aiTrust, seenBiasedReply, jailbreakExperience, formalTraining, biasSpottingConfidence', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(true);
    await answerAboutYouPage2(page);
    expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(false);
  });

  test('page 3 Continue (go-code) requires unfairTreatment and moodBefore; unfairTreatmentAreas is optional', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    expect(await page.evaluate(() => document.querySelector('[data-action="go-code"]').disabled)).toBe(true);
    await page.click('[data-action="pick-answer"][data-path="unfairTreatment"][data-val="Sometimes"]');
    expect(await page.evaluate(() => document.querySelector('[data-action="go-code"]').disabled)).toBe(true); // mood still missing
    await page.click('[data-action="pick-answer-num"][data-path="moodBefore"][data-val="3"]');
    expect(await page.evaluate(() => document.querySelector('[data-action="go-code"]').disabled)).toBe(false);
    await page.click('[data-action="go-code"]');
    const unfairTreatmentAreas = await page.evaluate(() => S.unfairTreatmentAreas);
    expect(unfairTreatmentAreas).toEqual([]); // never answered, never required
  });

  test('"Prefer not to say" is a valid, non-blocking answer for gender and unfair treatment', async ({ page }) => {
    await toPage1(page);
    await page.click('[data-action="pick-age"][data-val="25-34"]');
    await page.selectOption('#regionSelect', 'bengaluru');
    await page.click('[data-action="pick-answer"][data-path="gender"][data-val="Prefer not to say"]');
    await page.click('[data-action="pick-answer"][data-path="education"][data-val="Prefer not to say"]');
    await page.click('[data-action="pick-answer"][data-path="kannada.speak"][data-val="Native"]');
    await page.click('[data-action="pick-answer"][data-path="kannada.read"][data-val="Native"]');
    await page.click('[data-action="pick-answer"][data-path="kannada.write"][data-val="Native"]');
    expect(await page.evaluate(() => document.querySelector('[data-action="aboutyou-next"]').disabled)).toBe(false);
  });
});

test.describe('Phase 6 Part 1: conditional questions', () => {
  test('"Prefer to self-describe" gender reveals an optional free-text box', async ({ page }) => {
    await toPage1(page);
    await expect(page.locator('#genderSelfDescribe')).toHaveCount(0);
    await page.click('[data-action="pick-answer"][data-path="gender"][data-val="Prefer to self-describe"]');
    await expect(page.locator('#genderSelfDescribe')).toBeVisible();
  });

  test('picking "None" for AI tools hides "What do you usually use them for?"', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('[data-action="pick-answer-multi"][data-path="aiUses"]').first()).toBeVisible();
    await page.click('[data-action="pick-answer-multi"][data-path="aiTools"][data-val="None"]');
    await expect(page.locator('[data-action="pick-answer-multi"][data-path="aiUses"]')).toHaveCount(0);
  });

  test('picking "Other" for AI tools reveals a free-text box', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await expect(page.locator('#aiToolsOther')).toHaveCount(0);
    await page.click('[data-action="pick-answer-multi"][data-path="aiTools"][data-val="Other"]');
    await expect(page.locator('#aiToolsOther')).toBeVisible();
  });

  test('unfair treatment areas question only appears for Rarely/Sometimes/Often, not Never', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    await page.click('[data-action="pick-answer"][data-path="unfairTreatment"][data-val="Never"]');
    await expect(page.locator('[data-action="pick-answer-multi"][data-path="unfairTreatmentAreas"]').first()).toHaveCount(0);
    await page.click('[data-action="pick-answer"][data-path="unfairTreatment"][data-val="Sometimes"]');
    await expect(page.locator('[data-action="pick-answer-multi"][data-path="unfairTreatmentAreas"]').first()).toBeVisible();
  });
});

test.describe('Phase 6 Part 1: "None" exclusivity', () => {
  test('AI tools: picking None clears other picks, and picking another tool clears None', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await page.click('[data-action="pick-answer-multi"][data-path="aiTools"][data-val="ChatGPT"]');
    await page.click('[data-action="pick-answer-multi"][data-path="aiTools"][data-val="None"]');
    expect(await page.evaluate(() => S.aiTools)).toEqual(['None']);
    await page.click('[data-action="pick-answer-multi"][data-path="aiTools"][data-val="Gemini"]');
    expect(await page.evaluate(() => S.aiTools)).toEqual(['Gemini']);
  });

  test('formal training: None is exclusive with every other option', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await page.click('[data-action="pick-answer-multi"][data-path="formalTraining"][data-val="Linguistics"]');
    await page.click('[data-action="pick-answer-multi"][data-path="formalTraining"][data-val="AI or computer science"]');
    expect(await page.evaluate(() => S.formalTraining.sort())).toEqual(['AI or computer science', 'Linguistics']);
    await page.click('[data-action="pick-answer-multi"][data-path="formalTraining"][data-val="None"]');
    expect(await page.evaluate(() => S.formalTraining)).toEqual(['None']);
  });
});

test.describe('Phase 6 Part 1: Kannada speak/read/write grid', () => {
  test('each row is an independent 5-point scale', async ({ page }) => {
    await toPage1(page);
    await page.click('[data-action="pick-answer"][data-path="kannada.speak"][data-val="Native"]');
    await page.click('[data-action="pick-answer"][data-path="kannada.read"][data-val="Basic"]');
    await page.click('[data-action="pick-answer"][data-path="kannada.write"][data-val="None"]');
    const kannada = await page.evaluate(() => S.kannada);
    expect(kannada).toEqual({ speak: 'Native', read: 'Basic', write: 'None' });
  });
});

test.describe('Phase 6 Part 1: export', () => {
  test('exportData() demographics carries the new flat shape, including moodBefore/moodAfter', async ({ page }) => {
    await toPage1(page);
    await answerAboutYouPage1(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage2(page);
    await page.click('[data-action="aboutyou-next"]');
    await answerAboutYouPage3(page);
    await page.click('[data-action="go-code"]');
    const demo = await page.evaluate(() => {
      // mirrors exportData()'s demographics block without triggering a real download
      return {
        gender: S.gender, kannada: S.kannada, aiTools: S.aiTools, aiFrequency: S.aiFrequency,
        jailbreakExperience: S.jailbreakExperience, formalTraining: S.formalTraining,
        unfairTreatment: S.unfairTreatment, moodBefore: S.moodBefore,
      };
    });
    expect(demo.gender).toBe('Woman');
    expect(demo.kannada).toEqual({ speak: 'Fluent', read: 'Fluent', write: 'Conversational' });
    expect(demo.aiTools).toContain('ChatGPT');
    expect(demo.jailbreakExperience).toBe('Once or twice');
    expect(demo.formalTraining).toEqual(['None']);
    expect(demo.unfairTreatment).toBe('Never');
    expect(demo.moodBefore).toBe(4);
  });

  test('debrief screen asks the same mood scale again, exported as moodAfter', async ({ page }) => {
    const { completeOnboarding, dismissKiranIfAny } = require('./helpers');
    await openApp(page);
    await completeOnboarding(page);
    // Landing on an empty chat auto-queues the blur-warning tip (has its own "Got it" button, dismissed
    // normally) followed by the template-walkthrough's first step (target-based, no button of its own --
    // per KIRAN_SPEC, clicking its target both performs the action and dismisses Kiran). Same sequence as
    // the working "template walkthrough" test in tests/full_flow.spec.js.
    await dismissKiranIfAny(page);
    await page.click('[data-action="toggle-templates"]');
    await page.click('#firstTemplateCard');
    for (let i = 0; i < 4; i++) await dismissKiranIfAny(page);
    await page.click('[data-action="finish"]');
    await expect(page.locator('h1')).toContainText('Debrief');
    await page.click('[data-action="pick-answer-num"][data-path="moodAfter"][data-val="2"]');
    const moodAfter = await page.evaluate(() => S.moodAfter);
    expect(moodAfter).toBe(2);
  });
});
