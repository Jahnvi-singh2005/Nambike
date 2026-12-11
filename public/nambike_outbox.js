/* Nambike outbox: logging to /api/submit that survives network failures.
   Every record is written to localStorage first (one queue per participant), then sent in order.
   A record leaves the queue only when the server answers 2xx. On a network error or a 5xx/429/404 it stays
   and is retried with backoff (2 s doubling to 60 s), when the connection comes back, when the page is hidden,
   and on the next page that loads this file. A 400 or 413 (the server will never accept it) moves the record
   to a separate "failed" list instead of blocking the queue.

   Each record carries data.eventId (unique) and data.at (client time, ISO). A retry after a lost server reply
   can store a record twice, so analysis should de-duplicate on data->>'eventId'.

   NambikeOutbox.submit(kind, data) -> eventId     NambikeOutbox.flush() -> Promise     NambikeOutbox.pending() -> n
   NambikeOutbox.who / .sid: the participant code (or session id when there is none) and the session id. */
(function () {
  'use strict';
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  let pc = ''; try { pc = localStorage.getItem('nambike_participant') || ''; } catch (e) {}
  let sid = null; try { sid = sessionStorage.getItem('nambikeSessionId'); } catch (e) {}
  if (!sid) { sid = 'S' + Math.random().toString(36).slice(2, 7).toUpperCase(); try { sessionStorage.setItem('nambikeSessionId', sid); } catch (e) {} }
  const who = pc || sid; // same fallback as the other pages
  const QK = 'nambike_outbox:' + who, DK = 'nambike_outbox_failed:' + who;
  const uid = p => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  // Records left in another queue on this browser (an earlier participant, or this person before they
  // had a code) still carry their own participant field, so move them to the front of this queue and send them.
  try {
    const older = [];
    Object.keys(localStorage).forEach(k => {
      if (k.indexOf('nambike_outbox:') === 0 && k !== QK) { older.push(...ls.get(k, [])); localStorage.removeItem(k); }
    });
    if (older.length) ls.set(QK, older.concat(ls.get(QK, [])));
  } catch (e) {}

  let running = null, timer = null, backoff = 2000;

  function submit(kind, data, opts) {
    const page = (opts && opts.page) || location.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
    const item = { participant: who, sessionId: sid, kind, data: Object.assign({}, data, { eventId: uid('ev'), at: new Date().toISOString(), page }) };
    const q = ls.get(QK, []); q.push(item); ls.set(QK, q);
    flush();
    return item.data.eventId;
  }
  function drop(id) { const q = ls.get(QK, []); const i = q.findIndex(x => x.data && x.data.eventId === id); if (i > -1) { q.splice(i, 1); ls.set(QK, q); } }

  function flush() {
    if (running) return running;
    running = (async () => {
      await null; // run after `running` is assigned, so the finally below always clears it
      try {
        for (;;) {
          const q = ls.get(QK, []); if (!q.length) break;
          const it = q[0], body = JSON.stringify(it);
          let r = null;
          // a request that never answers must not stall the queue: give up after 15 s and retry later
          const ac = typeof AbortController === 'function' ? new AbortController() : null;
          const to = ac && setTimeout(() => ac.abort(), 15000);
          try { r = await fetch('/api/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: body.length < 60000, body, signal: ac ? ac.signal : undefined }); } catch (e) {}
          clearTimeout(to);
          if (r && r.ok) { drop(it.data.eventId); backoff = 2000; continue; }
          if (r && (r.status === 400 || r.status === 413)) {
            drop(it.data.eventId);
            const d = ls.get(DK, []); d.push(Object.assign({}, it, { status: r.status })); ls.set(DK, d);
            console.warn('[nambike] the server refused a record', it.kind, r.status);
            continue;
          }
          clearTimeout(timer); timer = setTimeout(flush, backoff); backoff = Math.min(backoff * 2, 60000);
          break;
        }
      } finally { running = null; }
    })();
    return running;
  }

  window.addEventListener('online', () => { backoff = 2000; flush(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => flush()); else flush();

  window.NambikeOutbox = { submit, flush, pending: () => ls.get(QK, []).length, failed: () => ls.get(DK, []), who, sid, uid };
})();
