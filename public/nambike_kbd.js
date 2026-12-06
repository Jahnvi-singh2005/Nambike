/* Nambike on-screen Kannada keyboard (shared).
   Same keys and insert logic as the keyboard in nambike_concern_choice_v4.html, without its floating button:
   the page opens it from its own control (the header "Kannada keyboard" button on the question page).

   NambikeKbd.init({ labels:{space,enter,del,close}, onToggle(open), onNoField() })
   NambikeKbd.toggle() / open() / close() / isOpen() / relabel(labels)

   It types into the text box the participant used last (textarea or text input), keeps focus there,
   and fires an `input` event so the page sees the change. While it is open, the page gets bottom padding
   equal to the keyboard's height and the box being edited is scrolled above it, so it never covers the text. */
(function () {
  'use strict';
  const ROWS = [
    'ಅ ಆ ಇ ಈ ಉ ಊ ಋ ಎ ಏ ಐ ಒ ಓ ಔ',
    'ಾ ಿ ೀ ು ೂ ೃ ೆ ೇ ೈ ೊ ೋ ೌ ಂ ಃ ್',
    'ಕ ಖ ಗ ಘ ಙ ಚ ಛ ಜ ಝ ಞ ಟ ಠ ಡ ಢ ಣ',
    'ತ ಥ ದ ಧ ನ ಪ ಫ ಬ ಭ ಮ ಯ ರ ಲ ವ ಶ ಷ ಸ ಹ ಳ'
  ];
  const FIELD = 'textarea, input[type=text]';
  let kb = null, tgt = null, opts = {}, labels = { space: 'space', enter: 'enter', del: 'delete', close: '✕' };

  const usable = el => el && document.contains(el) && el.matches(FIELD) && !el.disabled && el.offsetParent !== null;

  function build() {
    kb = document.createElement('div');
    kb.id = 'knkb';
    kb.setAttribute('role', 'group');
    kb.setAttribute('aria-label', 'Kannada keyboard');
    kb.hidden = true;
    document.body.appendChild(kb);
    render();
    kb.addEventListener('mousedown', e => e.preventDefault()); // keep focus in the text box
    kb.addEventListener('click', onKey);
    document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches(FIELD) && !kb.contains(e.target)) { tgt = e.target; if (isOpen()) keepVisible(); } });
    window.addEventListener('resize', () => { if (isOpen()) pad(); });
  }
  function render() {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    kb.innerHTML = '<div class="kb-top"><button type="button" class="kb-x" data-close="1">' + esc(labels.close) + '</button></div>' +
      ROWS.map(r => '<div class="row">' + r.split(' ').map(c => '<button type="button" data-c="' + c + '">' + (/[ಾ-್]/.test(c) ? '◌' + c : c) + '</button>').join('') + '</div>').join('') +
      '<div class="row"><button type="button" class="w" data-c=" ">' + esc(labels.space) + '</button><button type="button" class="w" data-c="\n">' + esc(labels.enter) +
      '</button><button type="button" class="w" data-bs="1">' + esc(labels.del) + '</button></div>';
  }
  function target() {
    if (usable(tgt)) return tgt;
    // the page re-rendered: fall back to the focused box, then the first visible one (sheets first)
    const a = document.activeElement;
    if (usable(a)) return (tgt = a);
    const cand = [...document.querySelectorAll('.sheet ' + FIELD.split(', ').join(', .sheet ')), ...document.querySelectorAll(FIELD)].find(usable);
    return (tgt = cand || null);
  }
  function onKey(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close) { close(); return; }
    const t = target();
    if (!t) { opts.onNoField && opts.onNoField(); return; }
    const s = t.selectionStart, en = t.selectionEnd, v = t.value;
    if (b.dataset.bs) { const a = s === en ? Math.max(0, s - 1) : s; t.value = v.slice(0, a) + v.slice(en); t.setSelectionRange(a, a); }
    else {
      const c = b.dataset.c; if (c === '\n' && t.tagName !== 'TEXTAREA') return;
      t.value = v.slice(0, s) + c + v.slice(en); t.setSelectionRange(s + c.length, s + c.length);
    }
    t.focus(); t.dispatchEvent(new Event('input', { bubbles: true }));
    keepVisible();
  }
  function pad() {
    const h = isOpen() ? kb.offsetHeight + 16 : 0;
    document.documentElement.style.setProperty('--kbd-h', h + 'px');
    document.body.classList.toggle('kbd-open', isOpen());
  }
  // scroll the box being edited (or its caret area) above the keyboard
  function keepVisible() {
    const t = target(); if (!t || !isOpen()) return;
    const top = kb.getBoundingClientRect().top - 12;
    const r = t.getBoundingClientRect();
    const scroller = t.closest('.sheet');
    const bottom = Math.min(r.bottom, r.top + 140); // the first lines of a tall box are enough
    if (bottom > top) {
      if (scroller && scroller.scrollHeight > scroller.clientHeight) scroller.scrollTop += bottom - top;
      else window.scrollBy(0, bottom - top);
    } else if (r.top < 0) window.scrollBy(0, r.top - 12);
  }
  const isOpen = () => !!(kb && !kb.hidden);
  function open() { if (!kb) build(); kb.hidden = false; pad(); keepVisible(); opts.onToggle && opts.onToggle(true); }
  function close() { if (!kb) return; kb.hidden = true; pad(); opts.onToggle && opts.onToggle(false); }
  function toggle() { isOpen() ? close() : open(); }
  function init(o) { opts = o || {}; if (o && o.labels) labels = Object.assign(labels, o.labels); if (!kb) build(); }
  function relabel(l) { labels = Object.assign(labels, l); if (kb) render(); }

  window.NambikeKbd = { init, open, close, toggle, isOpen, relabel };
})();
