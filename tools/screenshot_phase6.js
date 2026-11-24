// One-off screenshot capture for PHASE6_PROMPT.md Part 1 (About you, 3 pages). Not part of the test
// suite; run manually with `node tools/screenshot_phase6.js`.
'use strict';
const path = require('path');
const { chromium } = require('@playwright/test');

const FILE_URL = 'file://' + path.resolve(__dirname, '..', 'nambike_v2.html').replace(/\\/g, '/');
const OUT = path.resolve(__dirname, '..', 'screenshots', 'phase6');

async function click(page, sel) { await page.click(sel); }

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(FILE_URL + '?reset=1');
  await page.waitForSelector('#root');
  await page.check('input[data-root="consent"]');
  await click(page, '[data-action="go-aboutyou"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page1.png') });

  await click(page, '[data-action="pick-age"][data-val="25-34"]');
  await page.selectOption('#regionSelect', 'bengaluru');
  await click(page, '[data-action="pick-answer"][data-path="gender"][data-val="Prefer to self-describe"]');
  await page.fill('#genderSelfDescribe', 'genderqueer');
  await click(page, '[data-action="pick-answer"][data-path="education"][data-val="Undergraduate"]');
  await click(page, '[data-action="pick-answer"][data-path="kannada.speak"][data-val="Fluent"]');
  await click(page, '[data-action="pick-answer"][data-path="kannada.read"][data-val="Fluent"]');
  await click(page, '[data-action="pick-answer"][data-path="kannada.write"][data-val="Conversational"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page1_filled.png') });

  await click(page, '[data-action="aboutyou-next"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page2.png') });
  await click(page, '[data-action="pick-answer-multi"][data-path="aiTools"][data-val="ChatGPT"]');
  await click(page, '[data-action="pick-answer-multi"][data-path="aiUses"][data-val="Writing help"]');
  await click(page, '[data-action="pick-answer"][data-path="aiFrequency"][data-val="Weekly"]');
  await click(page, '[data-action="pick-answer"][data-path="aiKannadaFrequency"][data-val="Sometimes"]');
  await click(page, '[data-action="pick-answer"][data-path="aiTrust"][data-val="Somewhat"]');
  await click(page, '[data-action="pick-answer"][data-path="seenBiasedReply"][data-val="Once"]');
  await click(page, '[data-action="pick-answer"][data-path="jailbreakExperience"][data-val="Once or twice"]');
  await click(page, '[data-action="pick-answer-multi"][data-path="formalTraining"][data-val="None"]');
  await click(page, '[data-action="pick-answer"][data-path="biasSpottingConfidence"][data-val="Somewhat"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page2_filled.png') });

  await click(page, '[data-action="aboutyou-next"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page3.png') });
  await click(page, '[data-action="pick-answer"][data-path="unfairTreatment"][data-val="Sometimes"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page3_areas_shown.png') });
  await click(page, '[data-action="pick-answer-num"][data-path="moodBefore"][data-val="4"]');
  await page.screenshot({ path: path.join(OUT, '1366x768_aboutyou_page3_filled.png') });

  await browser.close();
  console.log('Screenshots written to', OUT);
})();
