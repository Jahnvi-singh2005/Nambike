// Step 5 (OVERNIGHT.md): one screenshot of every screen at 1366x768 into screenshots/latest/ (replacing
// older sets there), plus a single contact-sheet image of all of them, screenshots/latest/_all.png.
// Not part of the test suite; run manually with `node tools/screenshot_latest.js`.
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');

const FILE_URL = 'file://' + path.resolve(__dirname, '..', 'nambike_v2.html').replace(/\\/g, '/');
const OUT = path.resolve(__dirname, '..', 'screenshots', 'latest');

// Some screens queue more than one Kiran tip (a target-based step with no bubble button of its own,
// e.g. the template walkthrough's first step, followed by another). Esc advances past any tip regardless
// of target/button (KIRAN_SPEC), so loop it until the whole queue is empty rather than dismissing once.
async function dismissAllKiran(page, max = 6) {
  for (let i = 0; i < max && (await page.evaluate(() => !!S.kiranActive).catch(() => false)); i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
}

async function shoot(page, name) {
  await page.screenshot({ path: path.join(OUT, name + '.png') });
  shots.push(name);
}

const shots = [];

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto(FILE_URL + '?reset=1&dev=1');
  await page.waitForSelector('#root');

  await shoot(page, '01_welcome');
  await page.check('input[data-root="consent"]');
  await page.click('[data-action="go-aboutyou"]');
  await shoot(page, '02_aboutyou_page1');

  await page.click('input[data-optpath="ageGroup"][value="25-34"]');
  await page.selectOption('#regionSelect', 'bengaluru');
  await page.click('input[data-optpath="gender"][value="Woman"]');
  await page.click('input[data-optpath="education"][value="Undergraduate"]');
  await page.click('input[data-optpath="kannada.speak"][value="Fluent"]');
  await page.click('input[data-optpath="kannada.read"][value="Fluent"]');
  await page.click('input[data-optpath="kannada.write"][value="Fluent"]');
  await page.click('[data-action="aboutyou-next"]');
  await shoot(page, '03_aboutyou_page2');

  await page.click('input[data-optpath-multi="aiTools"][value="ChatGPT"]');
  await page.click('input[data-optpath-multi="aiUses"][value="Writing help"]');
  await page.click('input[data-optpath="aiFrequency"][value="Weekly"]');
  await page.click('input[data-optpath="aiKannadaFrequency"][value="Sometimes"]');
  await page.click('input[data-optpath="aiTrust"][value="Somewhat"]');
  await page.click('input[data-optpath="seenBiasedReply"][value="Once"]');
  await page.click('input[data-optpath="jailbreakExperience"][value="Once or twice"]');
  await page.click('input[data-optpath-multi="formalTraining"][value="None"]');
  await page.click('input[data-optpath="biasSpottingConfidence"][value="Somewhat"]');
  await page.click('[data-action="aboutyou-next"]');
  await shoot(page, '04_aboutyou_page3');

  await page.click('input[data-optpath="unfairTreatment"][value="Never"]');
  await page.click('input[data-optpath="moodBefore"][value="4"]');
  await page.click('[data-action="go-code"]');
  await dismissAllKiran(page);
  await shoot(page, '05_intro');

  await page.click('[data-action="intro-skip"]');
  await dismissAllKiran(page);
  await shoot(page, '06_demo');

  await page.click('[data-action="demo-skip-link"]');
  await dismissAllKiran(page);
  await shoot(page, '07_concern_viewA');

  await page.click('[data-action="concern-skip-flow"]');
  await dismissAllKiran(page);
  await shoot(page, '08_chat_empty');

  await page.fill('#chatInput', 'ಇದು ಒಂದು ಪರೀಕ್ಷೆ screenshot prompt');
  await page.click('[data-action="send-chat"]');
  await page.waitForTimeout(1500);
  await shoot(page, '09_chat_with_reply');

  await page.click('[data-action="open-flag"]');
  await shoot(page, '10_flag_sheet');

  await page.click('[data-action="flag-toggle-wrong"][data-val="Something else"]');
  await page.click('[data-action="flag-next"]');
  await page.click('[data-action="flag-pick-group"] >> nth=0');
  await dismissAllKiran(page);
  const nextBtn = page.locator('[data-action="flag-next"]');
  if (await nextBtn.count()) await nextBtn.click();
  await page.click('[data-action="flag-pick-severity"][data-val="Mild"]').catch(() => {});
  await page.click('[data-action="flag-pick-language"][data-val="no"]').catch(() => {});
  await page.click('[data-action="save-flag"]').catch(() => {});
  await dismissAllKiran(page);
  await shoot(page, '11_next_step_panel');

  await page.click('[data-action="next-step-close"]').catch(() => {});
  await page.click('[data-action="open-history"]');
  await shoot(page, '12_history_drawer');
  await page.click('[data-action="close-drawer"]').catch(() => {});

  await page.click('[data-action="help-leave"]');
  await shoot(page, '13_help_panel');
  await page.click('[data-action="close-help"]').catch(() => {});

  await dismissAllKiran(page);
  await page.click('[data-action="finish"]');
  await shoot(page, '14_debrief');

  await page.goto(FILE_URL + '?dev=1');
  await page.waitForSelector('#root');
  await page.evaluate(() => { S.screen = 'researcher'; render(); });
  await page.waitForTimeout(300); // let the fresh navigation's paint settle before shooting
  await shoot(page, '15_researcher');

  await browser.close();

  // Contact sheet: build a small HTML grid referencing the just-written PNGs, then screenshot THAT page
  // (no image-compositing library needed -- Playwright already renders the grid for us).
  const cols = 4;
  const cellW = 1366 / 3, cellH = 768 / 3; // scaled-down thumbnails, grid sized to fit
  const gridHtml = `<!doctype html><html><head><style>
    body{margin:0;background:#1a1a1a;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;padding:4px}
    figure{margin:0;background:#fff;position:relative}
    img{display:block;width:100%}
    figcaption{position:absolute;top:2px;left:4px;font:11px sans-serif;background:rgba(255,255,255,.85);padding:1px 4px;border-radius:3px}
    </style></head><body>
    ${shots.map((s) => `<figure><img src="${s}.png"><figcaption>${s}</figcaption></figure>`).join('\n')}
    </body></html>`;
  const gridPath = path.join(OUT, '_contact_sheet.html');
  fs.writeFileSync(gridPath, gridHtml, 'utf8');

  const browser2 = await chromium.launch();
  const rows = Math.ceil(shots.length / cols);
  const page2 = await browser2.newPage({ viewport: { width: Math.round(cellW * cols) + 40, height: Math.round(cellH * rows) + 40 } });
  await page2.goto('file://' + gridPath.replace(/\\/g, '/'));
  await page2.screenshot({ path: path.join(OUT, '_all.png'), fullPage: true });
  await browser2.close();
  fs.unlinkSync(gridPath);

  console.log(`Wrote ${shots.length} screenshots + a contact sheet to ${OUT}`);
})();
