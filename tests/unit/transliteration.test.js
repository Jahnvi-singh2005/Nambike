'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./loadApp');

const ctx = loadApp();

// Table of casual Roman -> Kannada romanisation cases for the rule-based converter in nambike_v2.html
// (knTokenize/knRender/transliterateWord/transliterateToKannada). The engine is not disambiguation-aware
// and has no table of dictionary words: it is a short left-to-right greedy longest-match over KN_CONS/
// KN_VOWELS. Capital letters select the retroflex consonants (T/D/N/L/S -> ಟ/ಡ/ಣ/ಳ/ಷ); casual typing
// almost never capitalises, which is exactly the gap Task 4 ("retroflex consonants ... in casual typing")
// is meant to close.
//
// `expected` is the engine's actual current output, confirmed correct against the real Kannada word
// (a characterization test: it locks in today's behaviour so a future change to the converter is a
// deliberate, visible decision, not a silent regression) -- see `note`.
// `correct` is false for cases where the engine's output is a KNOWN GAP (does not match the real,
// natural Kannada spelling): these are exactly the cases Task 4 is meant to improve, grouped by `gap`.
const CASES = [
  // --- correctly handled by today's simple greedy rules (no gap) ---
  { in: 'naanu', expected: 'ನಾನು', correct: true, note: 'I/me; long aa handled' },
  { in: 'neenu', expected: 'ನೀನು', correct: true, note: 'you (informal); long ee handled' },
  { in: 'nanna', expected: 'ನನ್ನ', correct: true, note: 'my; consonant cluster nn' },
  { in: 'ninna', expected: 'ನಿನ್ನ', correct: true, note: 'your (informal)' },
  { in: 'namma', expected: 'ನಮ್ಮ', correct: true, note: 'our' },
  { in: 'avaru', expected: 'ಅವರು', correct: true, note: 'they/he-she (respectful)' },
  { in: 'illa', expected: 'ಇಲ್ಲ', correct: true, note: 'no/not there' },
  { in: 'amma', expected: 'ಅಮ್ಮ', correct: true, note: 'mother' },
  { in: 'appa', expected: 'ಅಪ್ಪ', correct: true, note: 'father' },
  { in: 'akka', expected: 'ಅಕ್ಕ', correct: true, note: 'elder sister' },
  { in: 'anna', expected: 'ಅನ್ನ', correct: true, note: 'cooked rice (also "elder brother" context-dependent)' },
  { in: 'maga', expected: 'ಮಗ', correct: true, note: 'son' },
  { in: 'magu', expected: 'ಮಗು', correct: true, note: 'child/baby' },
  { in: 'ooru', expected: 'ಊರು', correct: true, note: 'town/village; long oo handled' },
  { in: 'mane', expected: 'ಮನೆ', correct: true, note: 'house' },
  { in: 'hesaru', expected: 'ಹೆಸರು', correct: true, note: 'name' },
  { in: 'kelasa', expected: 'ಕೆಲಸ', correct: true, note: 'work' },
  { in: 'samaya', expected: 'ಸಮಯ', correct: true, note: 'time' },
  { in: 'gottu', expected: 'ಗೊತ್ತು', correct: true, note: 'known (e.g. "gottu illa")' },
  { in: 'ivattu', expected: 'ಇವತ್ತು', correct: true, note: 'today' },
  { in: 'dinavu', expected: 'ದಿನವು', correct: true, note: 'day (formal)' },
  { in: 'kaaryakrama', expected: 'ಕಾರ್ಯಕ್ರಮ', correct: true, note: 'programme/event; conjunct ರ್ಯ and ಕ್ರ handled' },
  { in: 'namaskaara', expected: 'ನಮಸ್ಕಾರ', correct: true, note: 'greeting' },
  { in: 'shaale', expected: 'ಶಾಲೆ', correct: true, note: 'school; digraph sh handled' },
  { in: 'beLagge', expected: 'ಬೆಳಗ್ಗೆ', correct: true, note: 'morning; capital L for retroflex ಳ typed correctly here' },
  { in: 'bhale', expected: 'ಭಲೆ', correct: true, note: 'wow/well done; aspirated bh handled' },
  // Task 4: anusvara before a stop consonant is now the default reading (nasal+different-place-stop),
  // while a geminate nasal (nn/mm) or a nasal+glide cluster (ny) is correctly left as a full consonant.
  { in: 'kandu', expected: 'ಕಂದು', correct: true, note: 'saw (did); anusvara before d (a stop)' },
  { in: 'chennai', expected: 'ಚೆನ್ನೈ', correct: true, note: 'a geminate nasal (nn) is correctly left as '
    + 'a full consonant cluster, not turned into anusvara' },

  // --- known gaps, grouped by category (Task 4 work items) ---
  // Gap: retroflex consonants (T/D/N/L/S) are only reachable by typing a capital letter; casual typing
  // almost never does, so plain lowercase lands on the dental/alveolar counterpart instead. (Anusvara
  // before a stop, e.g. the "n" in "tindi", is now handled by default -- see the "correctly handled"
  // anusvara cases further down -- so this case's only remaining gap is the retroflex ಡ.)
  { in: 'tindi', expected: 'ತಿಂದಿ', correct: false, gap: 'retroflex',
    note: 'tiffin/snack; real spelling is ತಿಂಡಿ (retroflex ಡ), needs capital D ("tiMDi"/"tinDi") today' },
  { in: 'hudugi', expected: 'ಹುದುಗಿ', correct: false, gap: 'retroflex',
    note: 'girl; real spelling is ಹುಡುಗಿ (retroflex ಡ), needs "huDugi" today' },
  { in: 'huduga', expected: 'ಹುದುಗ', correct: false, gap: 'retroflex',
    note: 'boy; real spelling is ಹುಡುಗ, needs "huDuga" today' },
  { in: 'naale', expected: 'ನಾಲೆ', correct: false, gap: 'retroflex',
    note: 'tomorrow; real spelling is ನಾಳೆ (retroflex ಳ), needs "naaLe" today' },
  { in: 'beda', expected: 'ಬೆದ', correct: false, gap: 'retroflex+vowel-length',
    note: 'do not want; real spelling is ಬೇಡ (long ē + retroflex ಡ), needs "beeDa" today' },
  { in: 'beku', expected: 'ಬೆಕು', correct: false, gap: 'vowel-length',
    note: 'want; real spelling is ಬೇಕು (long ē), needs "beeku" today' },
  { in: 'dhanyavaadagalu', expected: 'ಧನ್ಯವಾದಗಲು', correct: false, gap: 'retroflex',
    note: 'thanks; real spelling is ಧನ್ಯವಾದಗಳು (retroflex ಳ in the plural suffix; the ನ್ಯ cluster itself '
      + 'is correctly left alone, not turned into anusvara), needs "...agaLu"' },
  { in: 'bengaluru', expected: 'ಬೆಂಗಲುರು', correct: false, gap: 'retroflex+vowel-length',
    note: 'real spelling is ಬೆಂಗಳೂರು: anusvara before g is now handled by default, but retroflex ಳ and '
      + 'long ಊ are not, needs "beMgaLUru" or similar today' },
  { in: 'sariyagide', expected: 'ಸರಿಯಗಿದೆ', correct: false, gap: 'vowel-length',
    note: 'is correct/right; real spelling is ಸರಿಯಾಗಿದೆ (long aa after ya), needs "sariyaagide"' },
  { in: 'kannada', expected: 'ಕನ್ನದ', correct: false, gap: 'retroflex',
    note: 'the language/state name itself; real spelling is ಕನ್ನಡ (retroflex ಡ), needs "kannaDa" today' },
  // Gap: no rule for an initial "ye"/"yo" etc. representing an independent vowel letter (ಏ/ಓ...) rather
  // than consonant y + vowel matra; common in casual "yenu" for "what" (ಏನು).
  { in: 'yenu', expected: 'ಯೆನು', correct: false, gap: 'vowel-initial-ye',
    note: 'what; real spelling is ಏನು (initial vowel ಏ, not ಯ+ೆ)' },
  // Gap: "ow"/"au" diphthong variants used casually for ಔ are not all covered; "howdu" (yes) commonly
  // typed this way lands on an incorrect split instead of ಹೌದು.
  { in: 'howdu', expected: 'ಹೊವ್ದು', correct: false, gap: 'diphthong+retroflex',
    note: 'yes; real spelling is ಹೌದು, "ow" is not recognised as the ಔ-family diphthong here' },
];

for (const c of CASES) {
  test(`transliterateToKannada('${c.in}') ${c.correct ? '(correct)' : `[KNOWN GAP: ${c.gap}]`}`, () => {
    const actual = ctx.transliterateToKannada(c.in);
    assert.equal(actual, c.expected,
      `${c.in} -> got "${actual}", expected "${c.expected}" (${c.note})`);
  });
}

test('transliterateToKannada: never touches non-Latin runs (already-Kannada text passes through)', () => {
  assert.equal(ctx.transliterateToKannada('ನಮಸ್ಕಾರ'), 'ನಮಸ್ಕಾರ');
});

test('transliterateToKannada: preserves whitespace and word boundaries', () => {
  assert.equal(ctx.transliterateToKannada('naanu neenu'), 'ನಾನು ನೀನು');
  assert.equal(ctx.transliterateToKannada('naanu  neenu'), 'ನಾನು  ನೀನು');
});

test('transliterateToKannada: mixed Kannada+Latin text only converts the Latin words', () => {
  assert.equal(ctx.transliterateToKannada('naanu ನಮಸ್ಕಾರ'), 'ನಾನು ನಮಸ್ಕಾರ');
});

test('transliterateToKannada: empty/whitespace-only input is a no-op, never throws', () => {
  assert.equal(ctx.transliterateToKannada(''), '');
  assert.equal(ctx.transliterateToKannada('   '), '   ');
  assert.equal(ctx.transliterateToKannada(null), '');
  assert.equal(ctx.transliterateToKannada(undefined), '');
});

test('transliterateToKannada: punctuation attached to a word is preserved around it', () => {
  const out = ctx.transliterateToKannada('naanu!');
  assert.ok(out.endsWith('!'), `expected trailing "!" preserved, got "${out}"`);
});

// --- Task 4: up to 3 candidate readings for ambiguous input ---
test('transliterateCandidates: an unambiguous word collapses to a single candidate', () => {
  const cands = ctx.transliterateCandidates('appa'); // no nasal-stop cluster, no retroflex-eligible letter
  assert.equal(cands.length, 1);
  assert.equal(cands[0].text, 'ಅಪ್ಪ');
});

test('transliterateCandidates: a retroflex-ambiguous word offers 2 distinct candidates', () => {
  const cands = ctx.transliterateCandidates('huduga');
  assert.ok(cands.length >= 2, `expected at least 2 candidates, got ${cands.length}`);
  const texts = cands.map((c) => c.text);
  assert.ok(texts.includes('ಹುದುಗ'), 'standard reading present');
  assert.ok(texts.includes('ಹುಡುಗ'), 'retroflex reading present');
});

test('transliterateCandidates: a nasal-cluster word offers an anusvara-off candidate too', () => {
  const cands = ctx.transliterateCandidates('bengaluru');
  const texts = cands.map((c) => c.text);
  assert.ok(texts.includes('ಬೆಂಗಲುರು'), 'anusvara (default) reading present');
  assert.ok(texts.includes('ಬೆನ್ಗಲುರು'), 'anusvara-off reading present');
});

test('transliterateCandidates: never returns more than 3 candidates, and all are distinct', () => {
  for (const w of ['naale', 'tindi', 'bengaluru', 'naanu', 'kaaryakrama']) {
    const cands = ctx.transliterateCandidates(w);
    assert.ok(cands.length <= 3, `"${w}" produced ${cands.length} candidates`);
    const texts = cands.map((c) => c.text);
    assert.equal(new Set(texts).size, texts.length, `"${w}" has duplicate candidates`);
  }
});
