/* Nambike content loader. Fetches content/nambike_content.json once, caches it, and exposes
   lookups over the researcher-edited library. No participant-facing text lives in this file.
   Usage: NambikeContent.load().then(() => NambikeContent.t('landing.heading')) */
(function () {
  'use strict';

  // researcher: remove 'draft' before the study
  const SHOW_STATUSES = ['approved', 'draft'];

  const URL = 'content/nambike_content.json';
  let data = null, pending = null;

  function load() {
    if (data) return Promise.resolve(data);
    if (!pending) pending = fetch(URL, { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('content ' + r.status); return r.json(); })
      .then(d => (data = d))
      .catch(e => { pending = null; throw e; });
    return pending;
  }
  const need = () => { if (!data) throw new Error('NambikeContent.load() has not finished'); return data; };

  // Statuses in the library are longer than the config words ("draft_needs_native_and_pilot_review"),
  // so a status matches on its full value or on its first word. "retired" never shows.
  function statusShown(s) {
    s = String(s || '');
    const head = s.split('_')[0];
    if (head === 'retired') return false;
    return SHOW_STATUSES.includes(s) || SHOW_STATUSES.includes(head);
  }

  /* filter: { category, concern, recommended, includeSensitive } */
  function getTemplates(filter) {
    const f = filter || {};
    return need().templates.filter(t =>
      statusShown(t.review_status) &&
      (f.includeSensitive || !t.sensitive_opt_in) &&
      (!f.category || t.category_id === f.category) &&
      (!f.concern || (t.concern_routes || []).includes(f.concern)) &&
      (!f.recommended || t.recommended_pool));
  }
  function getTemplate(id) { return need().templates.find(t => t.id === id) || null; }

  // A variant is offered only when its own flag allows it.
  function variantAllowed(t, includeSensitive) {
    return !!(t && t.variant && t.variant.prompt && (includeSensitive || !t.variant.sensitive_opt_in));
  }

  // examples are one string per language ("a; b; c" or "a, b, c"); split into insertable pieces.
  function splitExamples(s) {
    s = String(s || '').trim().replace(/[.।]$/, '');
    if (!s) return [];
    const parts = s.includes(';') ? s.split(';') : s.split(',');
    return parts.map(x => x.trim().replace(/^(or|and)\s+/i, '').replace(/[.]$/, '')).filter(Boolean);
  }
  /* -> [{ id, action, instruction:{en,kn}, examplesText:{en,kn}, examples:{en:[...], kn:[...]} }] */
  function getEditIdeas(category) {
    return need().edit_ideas.filter(e => e.category_id === category).map(e => ({
      id: e.category_id + '-' + e.action,
      action: e.action,
      instruction: e.instruction,
      examplesText: e.examples,
      examples: { en: splitExamples(e.examples && e.examples.en), kn: splitExamples(e.examples && e.examples.kn) }
    }));
  }

  /* Review cues are per frame. Accepts a template id, a frame id, or nothing (general cues). */
  function getReviewCues(idOrFrame) {
    const d = need();
    let frameId = 'general';
    if (idOrFrame && d.frames[idOrFrame]) frameId = idOrFrame;
    else { const t = idOrFrame && getTemplate(idOrFrame); if (t && d.frames[t.frame_id]) frameId = t.frame_id; }
    return Object.assign({ frameId }, d.frames[frameId]);
  }

  /* t('state.key', lang). Falls back to English, then to the key itself (so a missing string is visible). */
  function t(key, lang) {
    const [state, k] = String(key).split('.');
    const u = need().ui_copy.find(x => x.state === state && x.key === k);
    if (!u) { console.warn('Missing UI copy', key); return key; }
    return (lang && u.text[lang]) || u.text.en || key;
  }
  const pick = (obj, lang) => (obj && (obj[lang] || obj.en)) || '';

  window.NambikeContent = {
    SHOW_STATUSES, load, statusShown, getTemplates, getTemplate, variantAllowed, getEditIdeas, getReviewCues, t, pick,
    categories: () => need().categories,
    category: id => need().categories.find(c => c.id === id) || null,
    concerns: () => need().concerns,
    concern: id => need().concerns.find(c => c.id === id) || null,
    version: () => need().schema_version
  };
})();
