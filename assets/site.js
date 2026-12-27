/* Site pages (landing /, About /about/). Needs assets/i18n.js + i18n/site.js (T2D.t); data/design.js is optional.
 * 1) Carries the attribution params (src · site · wave) into links marked data-carry.
 * 2) Landing: shows an '이어서 하기' banner when this browser holds an unfinished evaluation.
 *    Reads (never writes) the evaluation apps' localStorage:
 *      CA  't2d-ca:T2D-CA-2026:v3'  (app.js: STORE_KEY = 't2d-ca:' + STUDY_ID + ':v3', screen intro → case → final → done)
 *      CA  't2d-ca:T2D-CA-2026:v3:unsent' (app.js UNSENT_KEY: answers of a session cleared by ?restart=1, not yet sent)
 *    CA in progress (case/final) gets two actions: 이어서 하기 → ca/ and 처음부터 다시 → ca/?restart=1. The CA card itself
 *    links to ca/?restart=1 (index.html). Since site ca-v4.7 (PI 2026-12-22) app.js asks 이어서 하기 / 처음부터 다시 하기
 *    before it clears an evaluation in progress (card and banner alike), so the card no longer shows #pcCaRestart
 *    ("누르면 처음부터 새로 시작합니다"). A finished session is kept.
 *    The banner is re-read on 'pageshow' (back/forward cache), so it never offers a session that was cleared meanwhile.
 *      GC  'gc:state:v2'            (gc/gc.js: screen starting → eval → final → done; v2 = two-question instrument, 2026-12-01)
 *      GC  'gc:draft:v2'            (gc/gc.js: next-Part continuation saved before its session starts; has .linked)
 *      GC  'gc:state:v2:unsent'     (gc/gc.js UNSENT_KEY: answers of a session cleared by 처음부터 다시 하기 / ?restart=1, not yet sent)
 *    GC in progress (eval/final) gets the same two actions (site gc-v7.0): 이어서 하기 → gc/?resume=1 (resumes without gc.js's
 *    '하던 검증이 있습니다' question) and 처음부터 다시 → gc/?restart=1 (since site gc-v11.7 gc.js asks 이어서 하기 / 처음부터 다시 하기 first, as for the card). Without a GC item, a non-empty GC unsent queue gets an item → gc/ (opening /gc/ sends it). The GC card itself links
 *    to gc/?restart=1 (index.html; PI 2026-12-06: 「이어서 하기를 누르는 게 아니면 … 무조건 다 초기화되어서 새로 시작」): a click on
 *    it starts anew — for a session in progress (eval/final) gc.js first asks 이어서 하기 / 처음부터 다시 하기 (site gc-v11.7,
 *    PI 2026-12-22); without asking it clears a finished session (done), a next-Part continuation
 *    (draft or its stopped start) and a parked old-method session (gc:parked:v2:*), unsent answers kept for sending, and opens a
 *    blank start screen (PI 「완전 초기화」: no prefill, no 'Part A 완료', no link) — and while this browser holds such a GC state
 *    (any set, not a preview; not for a session in progress) the card shows #pcGcRestart ("누르면 처음부터 새로 시작합니다").
 *    The active GC set = data/design.js gc_set_id (written when the GC set differs from the CA set), else its set_id; without
 *    design.js no set is compared (as before). A GC state of another (archived) set — e.g. a v6 session after the switch to v7:
 *      - eval/final: 이어서 하기 → plain gc/ (no ?resume=1), so /gc/ asks the question with the 'method changed' line (decision D8);
 *        처음부터 다시 stays gc/?restart=1.
 *      - a next-Part continuation draft (gc:draft:v2 with .linked) or a continuation start that stopped while its order was assigned
 *        ('starting' with linked_session_id): never 'Part B 준비됨' — one item 'the validation has changed · you can start the new
 *        evaluation' → gc/ (decision D6: gc.js moves its unsent answers to the queue, clears it and opens the active set's start screen).
 *    Preview sessions and drafts (?preview=, .preview — never sent to the server) are not listed: they continue only on preview links.
 * 3) About: highlights the current section in the sticky table of contents. On phones details[data-mobile-closed]
 *    (open in the HTML) start closed; a link into a closed block opens it.
 * 4) Entry referrer: keeps the external origin of this visit ('' = direct) in sessionStorage 't2d:entry_ref', because
 *    on /ca/ and /gc/ document.referrer is then this site; app.js / gc.js REF_ORIGIN fall back to it (no payload change).
 * 5) Language + theme: wires the header controls (T2D.controlsHTML(), inserted inline in the header) and re-renders the
 *    JS-made text (banner, times, case-set line) on 't2d:lang'.
 * 6) Active case set (window.T2D_DESIGN from data/design.js): landing card times (ca.minutes, gc.minutes or the Parts'
 *    range; the HTML keeps the v1 times as fallback; a GC set without a time — set v9, all minutes null — shows no GC time line,
 *    which the HTML keeps hidden until this runs) and the About 'current case set' line (#setNow, hidden without it).
 *    The pages load <script src="data/design.js"> (About: ../data/design.js) just before this file; tools/build_cases.py
 *    writes it and keeps its ?v= stamp. qr/qr.js reads the same object for its times and Types/Parts. */
(function () {
  'use strict';

  var CARRY = ['src', 'site', 'wave'];
  var I = window.T2D && window.T2D.t ? window.T2D : null;
  var t = function (k, v) { return I ? I.t(k, v) : ''; };
  var hasKey = function (k) { var d = I && I.i18n && I.i18n.dict; return !!(d && d.ko && d.ko[k] !== undefined); };

  // ---- 4) entry referrer (landing also does this in its <head>, before a legacy redirect) ----
  try {
    var refOrigin = document.referrer ? new URL(document.referrer).origin : '';
    if (refOrigin !== location.origin) sessionStorage.setItem('t2d:entry_ref', refOrigin);
  } catch (_) {}
  var CA_KEY = 't2d-ca:T2D-CA-2026:v3';
  var CA_UNSENT_KEY = CA_KEY + ':unsent';
  var GC_KEY = 'gc:state:v2';
  var GC_DRAFT_KEY = 'gc:draft:v2';
  var GC_UNSENT_KEY = GC_KEY + ':unsent';

  // ---- 5) header controls ----
  if (I && I.bindControls) I.bindControls(document);

  // ---- 1) attribution params ----
  var carried = [];
  try {
    var q = new URLSearchParams(location.search);
    CARRY.forEach(function (k) { var v = q.get(k); if (v) carried.push([k, v]); });
  } catch (_) {}
  function withCarry(href) {
    if (!carried.length) return href;
    try {
      var u = new URL(href, location.href);
      carried.forEach(function (kv) { if (!u.searchParams.has(kv[0])) u.searchParams.set(kv[0], kv[1]); });
      return u.pathname + u.search + u.hash;
    } catch (_) { return href; }
  }
  function carryLinks(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('a[data-carry]'), function (a) {
      a.setAttribute('href', withCarry(a.getAttribute('href')));
    });
  }
  carryLinks(document);

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- 6) active case set ----
  var DESIGN = window.T2D_DESIGN && typeof window.T2D_DESIGN === 'object' ? window.T2D_DESIGN : null;
  function range(m) {
    return m && m.length === 2 && isFinite(m[0]) && isFinite(m[1]) && m[0] > 0 && m[1] >= m[0] ? [Number(m[0]), Number(m[1])] : null;
  }
  function designMinutes(track) {
    var d = DESIGN && DESIGN[track];
    if (!d) return null;
    var r = range(d.minutes);
    if (r || track !== 'gc' || !d.parts || !d.parts.length) return r;
    var lo = Infinity, hi = 0;
    d.parts.forEach(function (p) {   // 사전 검증 Part(pilot, 세트 v6~)는 랜딩의 시간에 넣지 않음
      var pr = p && !p.pilot ? range(p.minutes) : null;
      if (pr) { lo = Math.min(lo, pr[0]); hi = Math.max(hi, pr[1]); }
    });
    return hi ? [lo, hi] : null;
  }
  // GC set v9~ (gc.show_minutes false → gc.minutes and every Part's minutes null; PI 2026-12-09 「예상시간은 굳이 넣지마세요」): no GC time
  function noTime(track) {
    var d = DESIGN && DESIGN[track];
    if (!d || track !== 'gc') return false;
    var ps = (d.parts || []).filter(function (p) { return p && !p.pilot; });
    return d.show_minutes === false || (d.minutes === null && ps.length > 0 && ps.every(function (p) { return p.minutes === null; }));
  }
  function renderMinutes() {
    if (!I) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-minutes]'), function (el) {
      // the time line (.pc-meta) is hidden in the HTML until here, so a set without a time never shows one
      var meta = el.closest ? el.closest('.pc-meta') : null, track = el.getAttribute('data-minutes');
      if (meta) meta.hidden = noTime(track);
      if (noTime(track)) return;
      var r = designMinutes(track) || [el.getAttribute('data-lo'), el.getAttribute('data-hi')];
      // both ends equal (GC set v8: [40, 40]) → one value '약 40분' (site.pick.minutes1; a cached dictionary without it keeps the range)
      var one = Number(r[0]) === Number(r[1]) && hasKey('site.pick.minutes1');
      el.textContent = one ? t('site.pick.minutes1', { m: r[0] }) : t('site.pick.minutes', { lo: r[0], hi: r[1] });
    });
  }
  function renderSet() {
    var el = document.getElementById('setNow');
    if (!el || !I || !DESIGN || !DESIGN.set_id) return;
    // patients × models of the set (a unit = one patient × one model)
    var pts = {}, mds = {};
    (DESIGN.units || []).forEach(function (u) { if (u && u.patient) pts[u.patient] = 1; if (u && u.model) mds[u.model] = 1; });
    var np = Object.keys(pts).length, nm = Object.keys(mds).length;
    var count = function (k, n) { return t(n === 1 ? k + '1' : k, { n: n }); };
    el.innerHTML = '<svg class="ic" aria-hidden="true"><use href="../assets/icons.svg#i-layers"/></svg><span>' +
      t(np && nm ? 'about.set.now' : 'about.set.now0', { id: esc(DESIGN.set_id), pt: count('about.set.pt', np), md: count('about.set.md', nm) }) + '</span>';
    el.hidden = false;
  }

  // ---- 2) resume banner ----
  // the active GC set ('' without data/design.js → no set comparison)
  var GC_SET = DESIGN ? String(DESIGN.gc_set_id || DESIGN.set_id || '') : '';
  function oldGcSet(x) { return !!GC_SET && String((x && x.set_id) || 'v1') !== GC_SET; }
  function read(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
  }
  // set v12 open: the GC card is the final decision (/gc/ goes there by itself)
  var FINAL = !!(window.T2D_FEATURES && window.T2D_FEATURES.gc_final === true), gcDesc = document.getElementById('pcGc');
  if (FINAL && gcDesc && I) { gcDesc.setAttribute('data-i18n', 'site.pick.gc.desc.fin'); gcDesc.textContent = t('site.pick.gc.desc.fin'); }
  function letter(x) { x = String(x || '').toUpperCase(); return /^[A-Z]$/.test(x) ? x : ''; }

  function findResumes() {
    var out = [];
    var ca = read(CA_KEY);
    if (ca && ca.v === 1) {
      var ty = letter(ca.study_type) ? 'Type ' + letter(ca.study_type) : '';
      var n = (ca.order && ca.order.length) || 0;
      var unsent = (ca.outbox && ca.outbox.length) || 0;
      if (ca.screen === 'case') {
        var ci = (typeof ca.caseIdx === 'number' ? ca.caseIdx : 0) + 1;
        out.push({ track: 'ca', href: 'ca/', title: t('site.resume.ca.case.t'),
          sub: [ty, n ? t('site.resume.case', { i: Math.min(ci, n), n: n }) : t('site.resume.inprog')], btn: t('site.resume.btn'), icon: 'i-resume', test: ca.is_test,
          restart: 'ca/?restart=1' });
      } else if (ca.screen === 'final') {
        out.push({ track: 'ca', href: 'ca/', title: t('site.resume.ca.final.t'),
          sub: [ty, t('site.resume.ca.final.s')], btn: t('site.resume.btn'), icon: 'i-resume', test: ca.is_test,
          restart: 'ca/?restart=1' });
      } else if (ca.screen === 'done' && unsent) {
        out.push({ track: 'ca', href: 'ca/', title: t('site.resume.ca.unsent.t'),
          sub: [ty, t('site.resume.ca.unsent.s')], btn: t('site.resume.btn.send'), icon: 'i-send', test: ca.is_test });
      }
    }
    if (!out.length) {   // answers of a session cleared by 처음부터 다시 that could not be sent yet (opening /ca/ sends them)
      var orphans = read(CA_UNSENT_KEY);
      if (orphans && orphans.length) {
        out.push({ track: 'ca', href: 'ca/', title: t('site.resume.ca.unsent.t'),
          sub: [t('site.resume.ca.unsent.s')], btn: t('site.resume.btn.send'), icon: 'i-send' });
      }
    }
    var gs = read(GC_KEY);
    if (gs && gs.preview) gs = null;   // a preview session continues only on a preview link (gc.js moves it aside on a real one)
    var gcActive = false;
    // the validation has changed (decision D6): a next-Part continuation of an archived set is not continued → the new evaluation
    var changedItem = function () {
      return { track: 'gc', href: 'gc/', title: t('site.resume.gc.changed.t'), sub: [t('site.resume.gc.changed.s')],
        btn: t('site.resume.btn.new'), icon: 'i-resume', bare: true };
    };
    if (gs && gs.v === 2) {
      var p = letter(gs.part) ? 'Part ' + letter(gs.part) : '';
      var gUnsent = (gs.outbox && gs.outbox.length) || 0;
      // a session of an archived set: 이어서 하기 opens /gc/'s question with the 'method changed' line (decision D8)
      var resumeHref = oldGcSet(gs) ? 'gc/' : 'gc/?resume=1';
      // GC set v8: a summary reached with unfinished judgments (fin_left > 0, after a combination change) is still in progress
      if (gs.screen === 'eval' || (gs.screen === 'final' && Number(gs.fin_left) > 0)) {
        gcActive = true;
        out.push({ track: 'gc', href: resumeHref, title: t('site.resume.gc.eval.t'),
          sub: [p, t('site.resume.inprog')], btn: t('site.resume.btn'), icon: 'i-resume', test: gs.is_test,
          restart: 'gc/?restart=1' });
      } else if (gs.screen === 'final') {
        gcActive = true;
        out.push({ track: 'gc', href: resumeHref, title: t('site.resume.gc.final.t'),
          sub: [p, t('site.resume.gc.final.s')], btn: t('site.resume.btn'), icon: 'i-resume', test: gs.is_test,
          restart: 'gc/?restart=1' });
      } else if (gs.screen === 'done' && gUnsent) {
        gcActive = true;
        out.push({ track: 'gc', href: 'gc/', title: t('site.resume.gc.unsent.t'),
          sub: [p, t('site.resume.gc.unsent.s')], btn: t('site.resume.btn.send'), icon: 'i-send', test: gs.is_test });
      } else if (gs.screen === 'starting' && gs.linked_session_id && oldGcSet(gs)) {
        gcActive = true;   // a continuation start of an archived set that stopped while its order was assigned
        out.push(changedItem());
      }
    }
    if (!gcActive) {
      var d = read(GC_DRAFT_KEY);
      if (d && d.linked && !d.preview) {
        gcActive = true;
        var dp = letter(d.part);
        out.push(oldGcSet(d) ? changedItem() : { track: 'gc', href: 'gc/', title: t('site.resume.gc.draft.t'),
          sub: [dp ? t('site.resume.gc.draft.part', { p: dp }) : t('site.resume.gc.draft.next'), t('site.resume.gc.draft.s')],
          btn: t('site.resume.btn'), icon: 'i-resume' });
      }
    }
    var fs = FINAL ? read('gc:final:v1') : null;   // set v12: the final decision (/gc/final/, gc/final/fin.js)
    var fLeft = FINAL && ((read('gc:final:unsent:v1') || []).length || (fs && Object.keys(fs.pt || {}).some(function (p) {
      var j = fs.pt[p].j || {}; return Object.keys(j).some(function (i) { return j[i].rev > (j[i].sent || 0); });
    })));   // answers not sent yet: opening the page sends them
    if (fLeft && !(fs && fs.open)) {
      out.push({ track: 'gc', href: 'gc/final/?resume=1' + (fs && fs.is_test ? '&test=1' : ''), title: t('site.resume.gc.unsent.t'),
        sub: [t('site.resume.gc.unsent.s')], btn: t('site.resume.btn.send'), icon: 'i-send', bare: true });
    }
    if (fs && fs.open && Object.keys(fs.pt || {}).length) {
      var fq = fs.is_test ? '&test=1' : '';
      out.push({ track: 'gc', href: 'gc/final/?resume=1' + fq, title: t('site.resume.gc.eval.t'),
        sub: [letter(fs.type) ? 'Type ' + letter(fs.type) : '', t('site.resume.inprog')], btn: t('site.resume.btn'), icon: 'i-resume', test: fs.is_test,
        restart: 'gc/final/?restart=1' + fq });
    }
    if (!gcActive) {   // answers of a GC session cleared by 처음부터 다시 that could not be sent yet (opening /gc/ sends them)
      var gOrphans = read(GC_UNSENT_KEY);
      if (gOrphans && gOrphans.length) {
        out.push({ track: 'gc', href: 'gc/', title: t('site.resume.gc.unsent.t'),
          sub: [t('site.resume.gc.unsent.s')], btn: t('site.resume.btn.send'), icon: 'i-send' });
      }
    }
    return out;
  }

  // the GC card (gc/?restart=1) starts anew without a question whenever this browser holds a GC validation it would clear: a
  // finished one (done), a next-Part continuation (draft, or its start that stopped) or a parked old-method session
  // (gc:parked:v2:*) — not a preview (PI 2026-12-06 「완전 초기화」). A session in progress (eval/final) is asked about first
  // (이어서 하기 / 처음부터 다시 하기, site gc-v11.7, PI 2026-12-22), so it shows no hint — also when a parked session exists beside it
  function gcCardRestarts() {
    if (FINAL) return false;   // the card leads to /gc/final/, which asks by itself
    var gs = read(GC_KEY);
    if (gs && gs.v === 2 && !gs.preview) {
      if (gs.screen === 'eval' || gs.screen === 'final') return false;   // gc.js asks first (site gc-v11.7) — no hint
      if (gs.screen === 'done') return true;
      if (gs.screen === 'starting' && gs.linked_session_id) return true;
    }
    var d = read(GC_DRAFT_KEY);
    if (d && d.linked && !d.preview) return true;
    // a session of an old method parked by a link to another Part (gc.js parkForLink: gc:parked:v2:<id>) — the card clears it too
    try {
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('gc:parked:v2:') === 0) return true; }
    } catch (_) {}
    return false;
  }
  var zone = document.getElementById('resume');
  var caRestartHint = document.getElementById('pcCaRestart'), gcRestartHint = document.getElementById('pcGcRestart');
  function renderResume() {
    if (!zone || !I) return;
    var items = findResumes();
    if (caRestartHint) caRestartHint.hidden = true;   // site ca-v4.7: /ca/?restart=1 asks before clearing an evaluation in progress
    if (gcRestartHint) gcRestartHint.hidden = !gcCardRestarts();
    if (!items.length) { zone.hidden = true; zone.innerHTML = ''; return; }
    zone.innerHTML = '<h2 class="sr-only">' + esc(t('site.resume.h')) + '</h2>' + items.map(function (r) {
      var sub = r.sub.filter(Boolean).join(' · ') + (r.test ? ' · ' + t('site.resume.test') : '') + (r.bare ? '' : ' — ' + t('site.resume.saved'));
      return '<div class="resume ' + r.track + '">' +
        '<span class="r-icon" aria-hidden="true"><svg class="ic"><use href="assets/icons.svg#' + r.icon + '"/></svg></span>' +
        '<div><h3 class="r-title">' + esc(r.title) + '</h3><p>' + esc(sub) + '</p></div>' +
        (r.restart ? '<div class="r-act">' : '') +
        '<a class="btn ' + (r.track === 'gc' ? 'btn-gc' : 'btn-ca') + '" data-carry href="' + esc(r.href) + '">' + esc(r.btn) +
        '<svg class="ic" aria-hidden="true"><use href="assets/icons.svg#i-arrow"/></svg></a>' +
        (r.restart ? '<a class="btn btn-line" data-carry data-restart href="' + esc(r.restart) + '">' + esc(t('site.resume.btn.restart')) + '</a></div>' : '') +
      '</div>';
    }).join('');
    carryLinks(zone);
    zone.hidden = false;
  }

  function renderAll() { renderMinutes(); renderSet(); renderResume(); }
  renderAll();
  window.addEventListener('t2d:lang', renderAll);
  // back/forward cache: the saved state may have changed on /ca/ (e.g. cleared by 처음부터 다시) since this page was shown
  window.addEventListener('pageshow', function (e) { if (e.persisted) renderResume(); });

  // ---- 3a) collapsible blocks ----
  //  · details[data-mobile-closed]: closed on phones, open elsewhere (and without JS)
  //  · About '더 알아보기' items (details.more-item) start closed everywhere
  //  · a link (or a URL hash) into a closed block opens it and every closed ancestor
  var target = function (hash) { try { return hash && hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null; } catch (_) { return null; } };
  var openFor = function (el) {
    for (var d = el; d; d = d.parentElement) { if (d.tagName === 'DETAILS') d.open = true; }
  };
  var folds = Array.prototype.slice.call(document.querySelectorAll('details[data-mobile-closed]'));
  try {
    if (folds.length && window.matchMedia('(max-width: 759px)').matches) {
      var t0 = target(location.hash);
      folds.forEach(function (d) { if (!(t0 && (d === t0 || d.contains(t0)))) d.open = false; });
    }
  } catch (_) {}
  openFor(target(location.hash));
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a) openFor(target(a.getAttribute('href')));
  });
  window.addEventListener('hashchange', function () { openFor(target(location.hash)); });

  // ---- 3) TOC highlight: the last section whose top has passed the header line ----
  var toc = document.querySelector('.toc');
  if (toc) {
    var links = Array.prototype.slice.call(toc.querySelectorAll('a[href^="#"]'));
    var pairs = links.map(function (a) { return [a, document.getElementById(a.getAttribute('href').slice(1))]; })
      .filter(function (p) { return p[1]; });
    var ticking = false;
    var update = function () {
      ticking = false;
      var line = 140, cur = pairs.length ? pairs[0][0] : null;
      for (var i = 0; i < pairs.length; i++) { if (pairs[i][1].getBoundingClientRect().top <= line) cur = pairs[i][0]; }
      if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 4 && pairs.length) cur = pairs[pairs.length - 1][0];
      links.forEach(function (a) {
        var on = a === cur;
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
    };
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }
})();
