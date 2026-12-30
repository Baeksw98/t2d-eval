/* 가이드라인 부합도 최종 판정 (세트 v13~, PI 2026-12-30): 환자 선택 → 환자 기록 + CDSS 답변 4개 → 두 AI의 판정이 갈린 문항마다 어느 쪽 의견을 따르는지(둘 다 아니면 맞는 판정) + 이유.
 * 자료: data/index.json, data/<환자>.json (tools/build_gc_final.py). 계약: docs/GC_CONTRACT.md "Final decision — set v13".
 * v11 까지의 /gc/ (gc.js) 와 저장 키·코드를 나누지 않는다.
 * Type A–D (PI 2026-12-30): 한 명이 한 Type = 환자 3명. 자료의 types 에 있고, 판정 순서(조합마다, 불일치가 적은 조합부터)는 자료의 items 순서다.
 *   ?type=A 는 시작 화면에서 그 Type 을 골라 둔다 (세션이 있으면 답은 그대로 두고 그 Type 의 환자를 보인다). 한 Type 을 마치면(또는 그 전에도) 다른 Type 으로 옮길 수 있다 — 같은 세션에 이어진다.
 *   주소: #            Type 의 환자 목록    #P004       환자 자료    #P004/3     세 번째 판정   (뒤로 가기 = 앞 화면)
 *   세션이 있는 채로 새 탭에서 열면 이어서 / 처음부터를 한 번 묻는다 (ask). ?resume=1 은 묻지 않고 이어서, ?restart=1 은 언제나 묻는다 (첫 화면의 이어서 하기 · 카드)
 *   ?preview=1 (전송 없음, 따로 저장) · ?test=1 (IsTest 로 저장) · 그 밖에는 T2D_FEATURES.gc_final 이 true 일 때만 열린다
 * 저장: 판정마다 답(따르는 AI · 이유 · 직접 적은 이유)을 고르는 즉시 기기에 저장하고 보낸다. 최종 판정(final) = 따르는 AI의 판정, 둘 다 따르지 않으면 직접 고른 판정. 보낸 것은 rev 로 구별한다 (서버는 낮은 rev 를 무시). */
(function () {
  'use strict';
  var W = window, D = document, T2D = W.T2D, CFG = W.GC_CONFIG, t = T2D.t;
  var APP = '2026-12-30.gc-final-v2.3', INSTRUMENT = 'GC final decision v13.2 (one Type = 3 patients; record + 4 CDSS answers; per major disagreement of the two AI raters: whose opinion, verdict and reasoning together, the physician follows = the final verdict, or neither + the right verdict; and why: reason chips + free text; medication combinations from the fewest disagreements to the most)';
  // why this rater · what is wrong in the reasoning when neither is followed (no_…): [code, stored label, EN label]. Codes and stored labels never change (GC_FINAL_WHY in gas/gc/gc_final.gs, tools/test_gc.js)
  // The same five parts of a rating in both lists, in the order of the screen: answer and regimen → criterion (with its exemptions) → record → guideline → practice
  var WHY = [['answer', '답변·처방을 정확히 읽음', 'Reads the answer and regimen correctly'], ['criterion', '감점 기준을 정확히 적용함', 'Applies the criterion correctly'],
    ['record', '환자 기록을 정확히 반영함', 'Uses the patient record correctly'], ['guideline', '가이드라인 권고에 맞음', 'Fits the guideline recommendation'], ['clinical', '실제 진료에 맞는 판단임', 'A sound judgment in practice'],
    ['no_answer', '답변·처방을 잘못 읽음', 'Misreads the answer or regimen'], ['no_criterion', '감점 기준을 잘못 적용함', 'Misapplies the criterion'],
    ['no_record', '환자 기록을 잘못 반영함', 'Misuses the patient record'], ['no_guideline', '가이드라인 권고에 맞지 않음', 'Does not fit the recommendation'], ['no_clinical', '실제 진료에 맞지 않는 판단임', 'Not a sound judgment in practice']];
  var NEITHER = '둘 다 따르지 않음';   // stored in the note for a backend before v10.5 (gcFinalSplit_)
  var Q = new URLSearchParams(location.search);
  var PREVIEW = Q.has('preview'), TEST = Q.get('test') === '1';
  var KEY = PREVIEW ? 'gc:final:preview:v1' : 'gc:final:v1', QKEY = 'gc:final:unsent:v1';
  var elMain = D.getElementById('main'), elBar = D.getElementById('bar'), elTop = D.getElementById('topProgress'), elFill = D.getElementById('progressFill');
  var INDEX = null, DATA = {}, S = null, notice = '', askMore = false, SKEY = 'gc:final:open', draft = blank(), sendFailed = false, tick = null;

  // ---------- helpers ----------
  function blank() { return { name: '', fields: {}, elig: '', consent: false, type: (/^[a-f]$/i.exec(Q.get('type') || '') || [''])[0].toUpperCase() }; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uuid() {
    if (W.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function now() { return new Date().toISOString(); }
  function get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function en() { return T2D.lang === 'en'; }
  function tr(o, k) { return (en() && o.en && o.en[k]) || o[k]; }
  function btn(act, label, cls, attr) { return '<button type="button" class="btn ' + (cls || '') + '" data-act="' + act + '"' + (attr || '') + '>' + label + '</button>'; }
  function ptOf(id) { return INDEX.patients.filter(function (p) { return p.id === id; })[0]; }
  function tyOf(id) { return INDEX.types.filter(function (x) { return x.id === id; })[0]; }
  function deviceId() {
    var id = get('gc:final:device'); if (!id) { id = uuid(); put('gc:final:device', id); } return id;
  }

  // ---------- state ----------
  // S = { v, session_id, set_id, evaluator_id, evaluator, consent, entry, created_at, is_test, ui, pt: { P004: { opened_at, ms, finished_at, u, rv, rs, j: { id: { pick, final, why: [], note, … } } } } }  rv/rs = time of the last opening or finish · of the one the server has
  var MEM = !put('gc:final:probe', 1); if (!MEM) localStorage.removeItem('gc:final:probe');  // the browser keeps nothing (storage blocked): the session lives in this page only and is still sent
  function newer(m, n) {   // the same judgment in two tabs: the later answer wins; n keeps being the same object (the screen writes to it)
    var a = m.at || '', b = n.at || '', rev = Math.max(m.rev || 0, n.rev || 0), ms = Math.max(m.ms || 0, n.ms || 0), sent = Math.max(m.sent || 0, n.sent || 0), typed = n.dirty ? n.note : null;
    if (a !== b && rev === (a > b ? n : m).rev) rev++;   // else the server and the other tab would take the older answer for the current one
    if (a > b) { Object.keys(n).forEach(function (k) { delete n[k]; }); Object.assign(n, m); if (typed !== null) { n.note = typed; n.dirty = 1; } }
    n.rev = rev; n.ms = ms; n.sent = sent;
  }
  function merge(a, b) {   // 같은 세션을 연 두 탭: 환자·판정마다 나중 것
    Object.keys(a.pt).forEach(function (p) {
      var x = a.pt[p], y = b.pt[p];
      if (!y) { b.pt[p] = x; return; }
      Object.keys(x.j).forEach(function (i) { if (y.j[i]) newer(x.j[i], y.j[i]); else y.j[i] = x.j[i]; });
      if (x.finished_at && !y.finished_at) y.finished_at = x.finished_at;
      if ((x.ms || 0) > (y.ms || 0)) y.ms = x.ms;
      y.rv = Math.max(x.rv || 0, y.rv || 0); y.rs = Math.max(x.rs || 0, y.rs || 0);
    });
    if (a.hi) b.hi = 1;
    return b;
  }
  function save() {
    if (!S) return;
    var st = MEM ? S : get(KEY);
    if (!st || st.session_id !== S.session_id) { if (S.stored) { S = null; route(); return; } }   // 다른 탭에서 새로 시작함
    else if (!MEM) { merge(st, S); redraw(); }
    var ty = tyOf(S.type); S.open = !ty || !tyDone(ty); S.stored = 1; put(KEY, S);   // open: the landing page offers to continue
  }
  function pull() {   // what another tab stored
    var st = get(KEY);
    if (!S && !st) return;
    if (!S || !st || st.session_id !== S.session_id) { S = st && INDEX && st.set_id === INDEX.set_id ? st : null; closeAll(); route(); return; }
    merge(st, S); redraw();
  }
  function redraw() {   // the open judgment shows the answer that counts
    if (!cur || !cur.j || !D.getElementById('final')) return;
    marks();
    var n = D.getElementById('note'), nb = elBar.querySelector('[data-act=next]');
    if (!cur.j.dirty && n.value !== (cur.j.note || '')) n.value = cur.j.note || '';
    if (nb) nb.classList.toggle('off', !complete(cur.j));
  }
  function marks() {   // the followed rater and the reasons as they are in the answer
    var j = cur.j, all = function (k, a, f) { Array.prototype.forEach.call(elMain.querySelectorAll('[data-act="' + k + '"]'), function (b) { b.setAttribute(a, String(f(b.dataset.v))); }); };
    all('pick', 'aria-checked', function (v) { return v === j.pick; }); all('why', 'aria-pressed', function (v) { return (j.why || []).indexOf(v) >= 0; }); all('final', 'aria-checked', function (v) { return v === j.final; });
    var no = j.pick === 'neither', el = function (id) { return D.getElementById(id); };
    el('whyBox').hidden = !j.pick; el('verBox').hidden = el('whyNo').hidden = !no; el('whyYes').hidden = no;
    el('whyL').textContent = no ? t('gf.f.whyNo') : t('gf.f.why', { r: t('gf.r.' + (j.pick === 'second' ? 2 : 1)) });
    el('noteL').textContent = t(no ? 'gf.f.noteNo' : 'gf.f.note'); el('note').placeholder = t(no ? 'gf.f.noteNoHint' : 'gf.f.noteHint');
  }
  function pt(id) { return S.pt[id] || (S.pt[id] = { opened_at: now(), ms: 0, rv: Date.now(), j: {} }); }
  function whyOf(j) { return WHY.filter(function (w) { return (j.why || []).indexOf(w[0]) >= 0; }); }
  function complete(j) { return !!(j && j.pick && j.final && (whyOf(j).length || (j.note || '').trim())); }
  function nDone(id) {
    var p = S && S.pt[id]; if (!p) return 0;
    return ptOf(id).items.filter(function (i) { return p.j[i] && p.j[i].ok; }).length;
  }
  function tyN(ty) { return ty.patients.reduce(function (a, p) { return a + nDone(p); }, 0); }
  function tyDone(ty) { return ty.patients.every(isDone); }
  function tyBegun(ty) { return ty.patients.some(function (p) { return S.pt[p]; }); }
  function isDone(id) { return !!(S.pt[id] && S.pt[id].finished_at) && nDone(id) === ptOf(id).items.length; }

  // ---------- sending ----------
  function unsent() {
    var out = [];
    if (S) Object.keys(S.pt).forEach(function (p) { Object.keys(S.pt[p].j).forEach(function (i) { var j = S.pt[p].j[i]; if (j.rev > (j.sent || 0)) out.push([p, i]); }); });   // also one that is only partly answered
    return out;
  }
  function news() { return !S.hi || Object.keys(S.pt).some(function (p) { return (S.pt[p].rv || 0) > (S.pt[p].rs || 0); }); }   // started · opened or finished a patient
  function payload(list) {
    return {
      action: 'gc_final', msg_id: uuid(), client_time: now(), study_id: CFG.STUDY_ID, app_version: APP, instrument_version: INSTRUMENT,
      set_id: S.set_id, data_version: S.data_version, session_id: S.session_id, is_test: S.is_test, type: S.type, evaluator: S.evaluator, evaluator_id: S.evaluator_id,
      device_id: S.device_id, entry: S.entry, consent: S.consent, ui_lang: T2D.lang, started_at: S.created_at,
      device: { form_factor: Math.min(screen.width, screen.height) < 600 ? 'phone' : Math.min(screen.width, screen.height) < 1100 && 'ontouchstart' in W ? 'tablet' : 'desktop', vw: innerWidth, vh: innerHeight, ua: navigator.userAgent },
      patients: Object.keys(S.pt).map(function (p) { var x = S.pt[p]; return { id: p, type: ptOf(p) ? ptOf(p).type : '', opened_at: x.opened_at, material_ms: x.ms || 0, finished_at: x.finished_at || '', total: ptOf(p) ? ptOf(p).items.length : 0, done: nDone(p) }; }),
      items: list.map(function (k) {
        var j = S.pt[k[0]].j[k[1]], v13 = S.set_id === INDEX.set_id, why = whyOf(j), no = j.pick === 'neither';
        var tag = (no ? [NEITHER] : []).concat(why.map(function (w) { return w[1]; })).join(' · ');
        // note = reasons and text in one line for a backend before v10.5, which reads pick + reasons + text and splits such rows. v10.2 has only the
        // Comment column; v10.3 reads prefer + reasons + text but does not know 'neither', so then it gets no prefer and stores the note
        return Object.assign({ item_id: k[1], patient: k[0], type: ptOf(k[0]) ? ptOf(k[0]).type : '' }, j.meta, v13 ? Object.assign({ pick: j.pick || '' }, no ? {} : { prefer: j.pick || '' }, { reasons: why.map(function (w) { return w[0]; }), text: j.note || '' }) : { basis: j.basis || '' },
          { complete: !!j.ok, final: j.final || '', note: (tag && v13 ? '[' + tag + '] ' : '') + (j.note || ''), active_ms: j.ms || 0, decided_at: j.at, changes: j.changes || 0, opened: j.opened || {}, rev: j.rev });
      })
    };
  }
  function post(p) {
    var c = new AbortController(), to = setTimeout(function () { c.abort(); }, 25000);
    return fetch(CFG.ENDPOINT, { method: 'POST', body: JSON.stringify(p), redirect: 'follow', signal: c.signal }).then(function (r) { return r.json(); })
      .then(function (r) { if (!r || !r.ok || r.final_saved === undefined) throw new Error((r && r.error) || 'not saved'); return r; })
      .finally(function () { clearTimeout(to); });
  }
  var sending = false, again = false, timer = null;
  function flush() {
    if (PREVIEW || !CFG.ENDPOINT) return;
    if (sending) { again = true; return; }
    var q = get(QKEY) || [];
    if (q.length) {   // 새로 시작하기 전 세션의 답
      sending = true;
      post(q[0]).then(function () { put(QKEY, (get(QKEY) || []).filter(function (x) { return x.msg_id !== q[0].msg_id; })); sendFailed = false; again = true; },
        function () { sendFailed = true; }).then(next);
      return;
    }
    var list = unsent().slice(0, 40);
    if (!S || (!list.length && !news())) return;
    var sid = S.session_id, revs = list.map(function (k) { return S.pt[k[0]].j[k[1]].rev; }), rv = {};
    Object.keys(S.pt).forEach(function (p) { rv[p] = S.pt[p].rv || 0; });
    sending = true;
    post(payload(list)).then(function () {
      sendFailed = false;
      if (S && S.session_id === sid) {
        list.forEach(function (k, i) { var j = S.pt[k[0]].j[k[1]]; j.sent = Math.max(j.sent || 0, revs[i]); });
        S.hi = 1; Object.keys(rv).forEach(function (p) { S.pt[p].rs = Math.max(S.pt[p].rs || 0, rv[p]); }); save();
        if (S && (unsent().length || news())) again = true;
      }
    }, function () { sendFailed = true; }).then(next);
  }
  function next() { sending = false; if (again) { again = false; flush(); } var el = D.getElementById('unsent'); if (el) el.innerHTML = unsentHTML(); }
  function later() { clearTimeout(timer); timer = setTimeout(flush, 1200); }
  function park() {   // what this session has not sent yet waits in the queue; false: the device could not keep it
    var l = unsent(), q = get(QKEY) || [];
    if (l.length || news()) do q.push(payload(l.splice(0, 40))); while (l.length);
    return !q.length || put(QKEY, q);
  }
  function settle() { if (cur && cur.j && cur.j.dirty) touch(); }   // a comment typed without leaving the box
  function leave() {
    settle(); clock(false);
    if (PREVIEW || !S) return;
    save(); var l = S ? unsent().slice(0, 40) : [], ok = !S || !(l.length || news()) || !navigator.sendBeacon;
    while (!ok) {   // a browser takes about 64 KB: fewer answers then, the rest stays on the device for the next visit
      try { ok = navigator.sendBeacon(CFG.ENDPOINT, new Blob([JSON.stringify(payload(l))], { type: 'text/plain;charset=utf-8' })) || !l.length; } catch (_) { ok = true; }
      if (!ok) l = l.slice(0, l.length >> 1);
    }
  }

  // ---------- active time ----------
  var clk = null;   // { add(ms), t }
  function clock(add) {
    if (clk && clk.t) { clk.add(Math.min(Date.now() - clk.t, 600000)); clk.t = 0; }
    if (add === false) return;
    if (add === true) { if (clk && !D.hidden) clk.t = Date.now(); return; }   // count up to now, go on
    clk = add ? { add: add, t: D.hidden ? 0 : Date.now() } : null;
  }

  // ---------- patient record · prescriptions (the same layout as /ca/ and /gc/) ----------
  function li(a) { return (a || []).map(function (s) { return '<li lang="ko">' + esc(s) + '</li>'; }).join(''); }
  function demo(s) {
    var m = /^(\d+)세\s*(남성|여성)(?:\s*\((.+)\))?/.exec(s || ''); if (!m) return esc(s);
    return esc(t('ca.pt.demoAgeSex', { age: m[1], sex: t(m[2] === '남성' ? 'ca.pt.sex.m' : 'ca.pt.sex.f') }));
  }
  function unit(v) { var m = /^\s*([\d.]+)\s*(.*)$/.exec(v || ''); return m ? [m[1], m[2]] : [v, null]; }
  function patientHTML(p) {
    var C = T2D.clinical, cx = C.comorbidities(p), last = null;
    var th = function (k) { return '<th' + (k ? '' : ' class="now"') + '><span class="lg">' + esc(t(k ? 'ca.pt.m' + k : 'ca.pt.now')) + '</span><span class="sm">' + esc(t(k ? 'ca.pt.m' + k : 'ca.pt.now')) + '</span></th>'; };
    var rows = C.orderLabs(p.labs).map(function (l) {
      var u = l.values.map(unit), same = u.every(function (x) { return x[1] != null && x[1] === u[0][1]; }), g = '';
      if (l.group !== last) { g = '<tr class="grp"><td colspan="6" lang="ko">' + esc(l.group) + '</td></tr>'; last = l.group; }
      return g + '<tr><td class="name" lang="ko">' + esc(l.name) + (same && u[0][1] ? '<small>' + esc(u[0][1]) + '</small>' : '') + '</td>' +
        l.values.map(function (v, i) { return '<td' + (i === 4 ? ' class="now"' : '') + '>' + esc(same ? u[i][0] : v) + '</td>'; }).join('') + '</tr>';
    }).join('');
    var h3 = function (k) { return '<h3 class="section-title">' + esc(t(k)) + '</h3>'; };
    return '<section class="card"><div class="pt-head"><span class="pt-id">' + esc(p.id) + '</span><span class="pt-demo">' + demo(p.demographics) + '</span><span class="pill" lang="ko">' + esc(p.visit_type) + '</span></div>' +
      '<p class="small muted" style="margin-top:4px">' + esc(t('ca.pt.synthetic')) + '</p>' +
      '<dl class="kv" style="margin-top:12px"><dt>' + esc(t('ca.pt.visitReason')) + '</dt><dd lang="ko">' + esc(p.visit_reason) + '</dd><dt>' + esc(t('ca.pt.dxHistory')) + '</dt><dd lang="ko">' + esc(p.diagnosis_history || '—') +
      '</dd><dt>' + esc(t('ca.pt.symptoms')) + '</dt><dd><ul class="clean">' + li(p.symptoms) + '</ul></dd></dl></section>' +
      '<section class="card">' + h3('ca.pt.history') + '<p class="cx-title">' + esc(t('ca.pt.dmComorb')) + '</p><div class="cx">' +
      cx.dm.map(function (r) { return '<div class="cx-row' + (r.pos ? ' pos' : '') + '"><span class="cx-k">' + esc(r.key) + '</span><span class="cx-v">' + esc(r.value) + '</span></div>'; }).join('') + '</div>' +
      '<dl class="kv" style="margin-top:14px"><dt>' + esc(t('ca.pt.otherConditions')) + '</dt><dd>' + (cx.other.length ? '<div class="tags">' + cx.other.map(function (x) { return '<span class="tag" lang="ko">' + esc(x) + '</span>'; }).join('') + '</div>' : '—') +
      '</dd><dt>' + esc(t('ca.pt.family')) + '</dt><dd lang="ko">' + esc(p.history.family) + '</dd><dt>' + esc(t('ca.pt.social')) + '</dt><dd><ul class="clean">' + li(p.history.social) + '</ul></dd></dl></section>' +
      '<section class="card">' + h3('ca.pt.meds') + '<ul class="clean">' + li(p.medications) + '</ul></section>' +
      '<section class="card">' + h3('ca.pt.labs') + '<div class="lab-wrap"><table class="lab-table"><thead><tr><th class="name">' + esc(t('ca.pt.labItem')) + '</th>' + [12, 9, 6, 3, 0].map(th).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<h3 class="section-title" style="margin-top:14px">' + esc(t('ca.pt.extraTests')) + '</h3><ul class="clean">' + li(p.extra_tests) + '</ul></section>' +
      '<section class="card">' + h3('ca.pt.factors') + '<p class="gf-sub">' + esc(t('ca.pt.adherence')) + '</p><ul class="clean">' + li(p.adherence) + '</ul><p class="gf-sub">' + esc(t('ca.pt.economics')) + '</p><p lang="ko">' + esc(p.economics) + '</p></section>';
  }
  var DEC = { '신규': 'new', '유지': 'keep', '중단': 'stop', '감량': 'reduce', '증량': 'increase' }, RANK = { '신규': 0, '유지': 1, '감량': 2, '중단': 3 };
  function decHTML(d) { var c = DEC[d]; return c ? esc(t(c === 'increase' ? 'gc.rx.increase' : 'ca.rx.decision.' + c)) : esc(d); }
  function rxSort(l) { var r = function (x) { return RANK[x.decision] === undefined ? 1.5 : RANK[x.decision]; }; return l.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return r(a[0]) - r(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; }); }
  function chips(rx) { return '<span class="cc-drugs">' + rxSort(rx).map(function (x) { return '<span class="drug ' + (DEC[x.decision] || 'keep') + '"><b lang="ko">' + esc(x.drug) + '</b><em>' + decHTML(x.decision) + '</em></span>'; }).join('') + '</span>'; }
  function rxHTML(rx) {
    return '<div class="rx-list">' + rxSort(rx).map(function (x) {
      var cls = DEC[x.decision] || 'keep', cov = x.reimbursement === '급여';
      var dose = [x.dose, x.frequency].filter(function (v) { return v && !/^[-–—]+$/.test(v); });
      return '<div class="rx' + (cls === 'stop' ? ' stopped' : '') + '"><div class="rx-top"><span class="badge ' + cls + '">' + decHTML(x.decision) + '</span><span class="rx-drug" lang="ko">' + esc(x.drug) + '</span><span class="rx-class" lang="ko">' + esc(x['class']) + '</span></div>' +
        (dose.length ? '<div class="rx-dose" lang="ko">' + dose.map(esc).join(' · ') + '</div>' : '') +
        '<dl class="rx-meta"><dt>' + esc(t('ca.rx.titration')) + '</dt><dd lang="ko">' + esc(x.titration || '—') + '</dd><dt>' + esc(t('ca.rx.coverage')) + '</dt><dd><span class="badge ' + (cov ? 'cov' : 'nocov') + '">' +
        esc(cov ? t('ca.rx.cov') : x.reimbursement === '비급여' ? t('ca.rx.nocov') : x.reimbursement) + '</span> ' + t('ca.rx.perMonthHtml', { cost: esc(t('ca.rx.krw', { n: x.cost })) }) + '</dd>' +
        (x.alternatives ? '<dt>' + esc(t('ca.rx.alternatives')) + '</dt><dd lang="ko">' + esc(x.alternatives) + '</dd>' : '') + '</dl></div>';
    }).join('') + '</div>';
  }

  // ---------- answers ----------
  function para(s) { return esc(s).replace(/\n+/g, '<br>'); }
  function qa(d, u, q) { return '<div class="gf-qa" id="qa-' + q.replace('.', '-') + '"><h5><b>' + q + '</b> <span lang="ko">' + esc(d.questions[q]) + '</span></h5><p lang="ko">' + para(u.ans[q]) + '</p></div>'; }
  function unitHTML(d, u, n) {
    if (!n) return ['1.1', '1.2'].map(function (q) { return qa(d, u, q); }).join('');
    return rxHTML(u.rx) + [2, 3, 4, 5].map(function (s) {
      return '<h4 class="gf-step">' + esc(t('gf.step.' + s)) + '</h4>' + Object.keys(u.ans).filter(function (q) { return q[0] === String(s); }).map(function (q) { return qa(d, u, q); }).join('');
    }).join('');
  }
  function modelHTML(d, k, open) {
    var m = d.models.filter(function (x) { return x.k === k; })[0];
    return m.units.map(function (u, n) {
      return '<details class="card gf-unit" data-unit="' + n + '"' + (n === open ? ' open' : '') + '><summary><strong>' + esc(n ? t('gf.combo', { n: n }) : t('gf.step1')) + '</strong>' + (n ? chips(u.rx) : '') + '</summary><div>' + unitHTML(d, u, n) + '</div></details>';
    }).join('');
  }
  function tabs(k) { return '<div class="gf-tabs" role="tablist">' + ['A', 'B', 'C', 'D'].map(function (x) { return '<button type="button" role="tab" aria-selected="' + (x === k) + '" data-act="tab" data-k="' + x + '">' + esc(t('gf.model', { k: x })) + '</button>'; }).join('') + '</div>'; }

  // ---------- dialogs ----------
  function dialog(title, html, cls, quiet) {
    var d = D.createElement('dialog'); d.className = 'gf-dlg ' + (cls || '');
    d.innerHTML = '<div class="gf-dlg-h"><h2>' + title + '</h2><button type="button" class="btn-icon" data-act="close" aria-label="' + esc(t('gf.close')) + '">✕</button></div><div class="gf-dlg-b" tabindex="0">' + html + '</div>';
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    d.setAttribute('aria-label', d.querySelector('h2').textContent);
    D.body.appendChild(d); d.showModal(); d.querySelector('.gf-dlg-b').scrollTop = 0;
    if (!quiet && level() < D.querySelectorAll(OPEN).length) history.pushState({ dlg: level() + 1 }, '');
    depth = level();
    return d;
  }
  // 「뒤로」 closes the pop-up on top and stays on the screen: opening one adds a history entry of the same address. Closed with ✕, the entry
  // is left for the next pop-up; going back over it then goes one step further by itself.
  var OPEN = 'dialog.gf-dlg[open]', depth = 0, shown = '';
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';   // else the browser jumps to where the older entry was left
  function level() { return (history.state && history.state.dlg) || 0; }
  W.addEventListener('popstate', function () {
    var was = depth, l = D.querySelectorAll(OPEN); depth = level();
    if (location.hash !== shown || depth >= was) return;   // another screen (hashchange → route) · forward
    if (l.length) l[l.length - 1].close(); else history.back();
  });
  function closeAll() { Array.prototype.forEach.call(D.querySelectorAll('dialog.gf-dlg'), function (d) { d.close(); }); }

  // ---------- criterion ----------
  function termed(d, s) {   // [용어] → 누르면 뜻
    return esc(s).replace(/\[([^\[\]]+)\]/g, function (m, k) { return Object.prototype.hasOwnProperty.call(d.terms, k.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')) ? '<button type="button" class="gf-term" data-act="term" data-t="' + k + '">' + k + '</button>' : m; });
  }
  function mark(k) { var m = /[①-⑳]|\([가-하]\)/.exec(k); return m ? m[0] : k; }
  function clause(d, k, txt) { return '<li><b>' + esc(k) + '</b><span lang="ko">' + termed(d, txt) + '</span></li>'; }
  function find(e, k) { return e.conds.concat(e.exempts).filter(function (c) { return mark(c.k) === k; })[0]; }
  function cited(d, x, s) {   // (가) · ① in an AI's reason → tap = that clause; '(가)-1' is the number of a piece of evidence
    var e = d.elements[x.el];
    return termed(d, s).replace(/<button.*?<\/button>|\([가-하]\)(?!-\d)|[①-⑳](?!-\d)/g, function (m) { return m[0] !== '<' && find(e, m) ? '<button type="button" class="gf-term" data-act="cl" data-k="' + m + '">' + m + '</button>' : m; });
  }
  function scope(d, e) { return '<p class="gf-sub">' + esc(t('gf.c.applies')) + '</p><p lang="ko">' + termed(d, e.applies) + '</p>'; }
  function critShort(d, x) {
    var e = d.elements[x.el], seen = {}, D0 = [], X0 = [], ded = '', ex = '';
    x.r.forEach(function (r) { r.conds.forEach(function (c) {
      var k = mark(c.k), isEx = /^감점하지/.test(c.k); if (seen[k]) return; seen[k] = 1;
      var l = isEx ? e.exempts : e.conds, i = l.map(function (y) { return mark(y.k); }).indexOf(k);
      (isEx ? X0 : D0).push([i < 0 ? 99 : i, clause(d, k, (l[i] && l[i].t) || c.t)]);
    }); });
    // an exemption a reason argues about without applying it: shown too, the physician has to weigh it
    x.r.forEach(function (r) { (r.why.match(/[①-⑳](?!-\d)/g) || []).forEach(function (k) {
      var i = e.exempts.map(function (y) { return mark(y.k); }).indexOf(k); if (i < 0 || seen[k]) return; seen[k] = 1; X0.push([i, clause(d, k, e.exempts[i].t)]);
    }); });
    var put2 = function (l) { return l.sort(function (p, q) { return p[0] - q[0]; }).map(function (z) { return z[1]; }).join(''); };   // the criterion's own order
    ded = put2(D0); ex = put2(X0);
    var num = /대상 \d\)|\(?적용 \d/, say = x.r.map(function (r) { return r.why; }).join(' ') + ded + ex;   // the clauses or reasons speak of the groups by number
    return '<h3 class="gf-el" lang="ko">' + esc(e.title) + '</h3>' + (num.test(say) ? scope(d, e) : '') + (ded ? '<p class="gf-sub">' + esc(t('gf.it.deductIf')) + '</p><ul class="gf-cl">' + ded + '</ul>' : '') + (ex ? '<p class="gf-sub">' + esc(t('gf.it.exempt')) + '</p><ul class="gf-cl">' + ex + '</ul>' : '');
  }
  function cite(d, c) {
    return '<div class="gf-cite">' + (c.src ? '<p class="gf-src" lang="ko">' + (c.k ? '<b>' + esc(c.k) + '</b> ' : '') + esc(c.src) + '</p>' : '') +
      (c.ko ? '<p lang="ko">' + esc(c.ko) + '</p><p class="gf-orig" lang="en">' + esc(c.q) + '</p>' : '<p lang="ko">' + termed(d, c.q) + '</p>') + '</div>';
  }
  function critFull(d, id) {
    var e = d.elements[id], sec = function (k, h) { return h ? '<p class="gf-sub">' + esc(t(k)) + '</p>' + h : ''; };
    var cl = function (a) { return a.length ? '<ul class="gf-cl">' + a.map(function (c) { return clause(d, c.k, c.t); }).join('') + '</ul>' : ''; };
    return sec('gf.c.why', '<p lang="ko">' + termed(d, e.why) + '</p>') + scope(d, e) + sec('gf.it.deductIf', cl(e.conds)) + sec('gf.it.exempt', cl(e.exempts)) +
      sec('gf.c.notes', e.notes.length ? '<ul class="clean">' + e.notes.map(function (n) { return '<li lang="ko">' + termed(d, n) + '</li>'; }).join('') + '</ul>' : '') + sec('gf.c.refs', e.refs.map(function (c) { return cite(d, c); }).join(''));
  }

  // ---------- quotes in the answer ----------
  function marked(txt, x, at) {   // at: only the quotes said to come from that question
    var bits = new Uint8Array(txt.length), map = [], flat = '';
    for (var i = 0; i < txt.length; i++) if (!/\s/.test(txt[i])) { flat += txt[i]; map.push(i); }
    x.r.forEach(function (r, n) { r.aq.forEach(function (a) {
      var q = a.q.replace(/\s+/g, ''), i0 = q && (!at || a.at.indexOf(at) >= 0) ? flat.indexOf(q) : -1; if (i0 < 0) return;
      for (var k = map[i0]; k <= map[i0 + q.length - 1]; k++) bits[k] |= n + 1;
    }); });
    var out = '', cur = 0, buf = '';
    var fl = function () { if (buf) out += cur ? '<mark class="q' + cur + '">' + para(buf) + '</mark>' : para(buf); buf = ''; };
    for (i = 0; i < txt.length; i++) { if (bits[i] !== cur) { fl(); cur = bits[i]; } buf += txt[i]; } fl();
    return out;
  }

  // the whole answer opened from a judgment: the AIs' quotes are marked in every question of this combination, the judged question carries its name
  function wholeMarks(box) {
    var x = cur.x, u = box.querySelector('[aria-selected="true"]').dataset.k === x.m && box.querySelector('.gf-unit[data-unit="' + x.c + '"]'); if (!u) return null;
    var ans = cur.d.models.filter(function (m) { return m.k === x.m; })[0].units[x.c].ans, here = null;
    Array.prototype.forEach.call(u.querySelectorAll('.gf-qa'), function (el) {
      var q = el.id.slice(3).replace('-', '.'); el.querySelector('p').innerHTML = marked(ans[q], x, q);
      if (q === x.q) { here = el; el.classList.add('here'); el.insertAdjacentHTML('afterbegin', '<p class="gf-hk">' + esc(t('gf.model', { k: x.m }) + ' · ' + (x.c ? t('gf.combo', { n: x.c }) : 'Step 1')) + '</p>'); }
    });
    return here;
  }

  // ---------- one AI rating ----------
  function vBadge(v) { return '<span class="gf-v ' + v + '">' + esc(t('gf.v.' + v)) + '</span>'; }
  function raterHTML(d, x, n) {
    var r = x.r[n], away = r.aq.filter(function (a) { return a.at.indexOf(x.q) < 0; });
    var nEv = away.length + r.rq.length + r.ev.length + (r.read ? 1 : 0);
    var li2 = function (a) { return '<ul class="clean">' + a.map(function (q) { return '<li lang="ko">' + esc(q) + '</li>'; }).join('') + '</ul>'; };
    var row = function (k, h) { return '<p class="gf-kv"><span>' + esc(t(k)) + '</span> ' + h + '</p>'; };
    return '<article class="gf-r r' + (n + 1) + '"><header><h3>' + esc(t('gf.r.' + (n + 1))) + '</h3>' + vBadge(r.v) + '</header>' +
      (r.diff ? '<p class="gf-kv"><span>' + esc(t('gf.r.diff')) + '</span></p><p class="gf-diff" lang="ko">' + r.diff.map(function (z) { return '<em>' + esc(z) + '</em>'; }).join('') + '</p>' : '') +
      '<p class="gf-why" lang="ko">' + cited(d, x, r.why) + '</p>' +
      row('gf.r.basis', r.conds.map(function (c) { return '<b lang="ko">' + esc((/^감점하지/.test(c.k) ? t('gf.it.exempt') + ' ' : '') + mark(c.k)) + '</b>'; }).join(' · ')) + (r.type ? row('gf.r.type', '<b lang="ko">' + esc(r.type) + '</b>') : '') +
      (nEv ? '<details class="gf-ev" data-ev="' + (n + 1) + '"><summary>' + esc(t('gf.r.ev', { n: nEv })) + '</summary><div>' +
        (r.read ? '<p class="gf-sub">' + esc(t('gf.r.read')) + '</p><p lang="ko">' + termed(d, r.read) + '</p>' : '') +
        (away.length ? '<p class="gf-sub">' + esc(t(away[0].at === '처방' ? 'gf.r.fromRx' : 'gf.r.fromAns')) + '</p>' + li2(away.map(function (a) { return a.q; })) : '') +
        (r.rq.length ? '<p class="gf-sub">' + esc(t('gf.r.fromRec')) + '</p>' + li2(r.rq) : '') +
        (r.ev.length ? '<p class="gf-sub">' + esc(t('gf.r.guide')) + '</p>' + r.ev.map(function (c) { return cite(d, c); }).join('') : '') + '</div></details>' : '') + '</article>';
  }

  // ---------- screens ----------
  function top(txt, frac) { elTop.textContent = txt || ''; D.getElementById('topbar').classList.toggle('in-case', !!txt); elFill.style.width = Math.round((frac || 0) * 100) + '%'; }
  function bar(h) { elBar.innerHTML = h || ''; elBar.hidden = !h; }
  function show(h) { elMain.innerHTML = h; W.scrollTo(0, 0); }

  function typeBtn(x, act, role, on, sub) {
    return '<button type="button"' + (role ? ' role="radio" aria-checked="' + on + '"' : on ? ' aria-current="true"' : '') + ' data-act="' + act + '" data-type="' + x.id + '"><b>Type ' + x.id + '</b><small>' + esc(sub) + '</small></button>';
  }
  function introHTML() {
    var E = CFG.ELIGIBILITY, opt = function (name, v, lab, on) { return '<label class="gf-opt"><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (on ? ' checked' : '') + '><span>' + esc(lab) + '</span></label>'; };
    return '<section class="card hero"><h1>' + esc(t('gf.title')) + '</h1><p class="desc">' + esc(t('gf.intro.desc')) + '</p></section>' +
      '<section class="card"><ol class="gf-how"><li>' + [1, 2, 3].map(function (i) { return esc(t('gf.intro.how' + i)); }).join('</li><li>') + '</li></ol></section>' +
      '<section class="card"><h2 class="section-title">' + esc(t('gf.elig.title')) + '</h2><fieldset><legend>' + esc(tr(E, 'label')) + '</legend>' + opt('elig', 'yes', tr(E, 'yes'), draft.elig === 'yes') + opt('elig', 'no', tr(E, 'no'), draft.elig === 'no') + '</fieldset>' +
      '<p class="notice" id="blocked"' + (draft.elig === 'no' ? '' : ' hidden') + '>' + esc(tr(E, 'blocked')) + '</p></section>' +
      '<section class="card" id="evCard"' + (draft.elig === 'yes' ? '' : ' hidden') + '><h2 class="section-title">' + esc(t('gf.ev.title')) + '</h2><div class="field"><label for="evName">' + esc(t('gf.ev.name')) + '</label><input class="input" id="evName" maxlength="40" autocomplete="name" value="' + esc(draft.name) + '"></div>' +
      CFG.PROFILE_FIELDS.map(function (f) { return '<fieldset><legend>' + esc(tr(f, 'label')) + '</legend>' + f.options.map(function (o, i) { return opt('pf_' + f.id, o, tr(f, 'options')[i], draft.fields[f.id] === o); }).join('') + '</fieldset>'; }).join('') +
      '<fieldset><legend>' + esc(t('gf.type.pick')) + '</legend><div class="gf-types" role="radiogroup" aria-label="' + esc(t('gf.type.pick')) + '">' + INDEX.types.map(function (x) { return typeBtn(x, 'pickType', 'radio', draft.type === x.id, t('gf.type.n', { n: x.items })); }).join('') + '</div></fieldset>' +
      '<label class="check gf-consent"><input type="checkbox" id="evConsent"' + (draft.consent ? ' checked' : '') + '><span>' + esc(t('gc.consent.text')) + (CFG.IRB_NO ? esc(t('gc.consent.irb', { no: CFG.IRB_NO })) : '') + '</span></label>' +
      '<p class="gf-err" id="err" role="alert"></p>' + btn('start', esc(t('gf.start')), 'btn-accent btn-block') + '</section>';
  }
  function start() {
    var miss = [];
    if (draft.elig !== 'yes') miss.push(t('gf.need.elig'));
    if (!draft.name.trim()) miss.push(t('gf.ev.name'));
    CFG.PROFILE_FIELDS.forEach(function (f) { if (!draft.fields[f.id]) miss.push(tr(f, 'short')); });
    if (!tyOf(draft.type)) miss.push('Type');
    if (!draft.consent) miss.push(t('gf.need.consent'));
    if (miss.length) { D.getElementById('err').textContent = t('gf.need', { list: miss.join(', ') }); return; }
    var st = get(KEY); if (st && st.set_id === INDEX.set_id && Object.keys(st.pt || {}).length) { S = st; route(); ask(); return; }   // begun in another tab: nothing of it is overwritten
    var codes = {}; CFG.PROFILE_FIELDS.forEach(function (f) { codes[f.id] = f.options.indexOf(draft.fields[f.id]) + 1; });
    S = { v: 1, session_id: uuid(), set_id: INDEX.set_id, data_version: INDEX.data_version, type: draft.type, evaluator_id: uuid(), device_id: deviceId(), is_test: TEST, created_at: now(),
      evaluator: { name: draft.name.trim(), role: 'endo_board', fields: draft.fields, codes: codes, eligible: true }, consent: { version: CFG.CONSENT_VERSION, at: now() },
      entry: { src: Q.get('src') || '', site: Q.get('site') || '', wave: CFG.STUDY_WAVE || '', type_param: (Q.get('type') || '').slice(0, 4) }, pt: {} };
    S.stored = 0; put(KEY, S); S.stored = 1; seen(); save(); flush(); go('');
  }

  function unsentHTML() { var n = unsent().length + (get(QKEY) || []).length; return sendFailed && n && !PREVIEW ? '<p class="notice">' + esc(t('gf.list.unsent', { n: n })) + '</p>' : ''; }
  // 고른 Type 의 환자만 보인다. 다른 Type 은 이 Type 을 마친 뒤 물어보고 보여 준다 (PI 2026-12-30). 이미 하던 다른 Type 이 있으면 그것만 보여 준다: 잃어버리지 않게
  function typesHTML(l) {
    return '<div class="gf-types">' + l.map(function (x) { var n = tyN(x); return typeBtn(x, 'toType', '', false, tyDone(x) ? '✓ ' + t('gf.list.st.done') : n ? n + '/' + x.items : t('gf.type.n', { n: x.items })); }).join('') + '</div>';
  }
  function others(ty) { return INDEX.types.filter(function (x) { return x !== ty; }); }
  function othersHTML(ty) {
    var o = others(ty), all = o.every(tyDone) && tyDone(ty), l = all ? o : o.filter(function (x) { return tyBegun(x) && !tyDone(x); });
    return (l.length ? '<section class="gf-others"><h2>' + esc(t(all ? 'gf.type.other' : 'gf.type.begun')) + '</h2>' + typesHTML(l) + '</section>' : '') +
      (tyDone(ty) && !all ? '<div class="gf-btns gf-more">' + btn('more', esc(t('gf.more.y')), 'btn-ghost') + '</div>' : '');
  }
  function listHTML() {
    var ty = tyOf(S.type), ps = ty.patients.map(ptOf);
    var stat = function (p) {
      var n = nDone(p.id), c = isDone(p.id) ? 'done' : S.pt[p.id] ? 'prog' : 'new';
      return '<span class="gf-st ' + c + '">' + (c === 'done' ? '✓ ' : '') + esc(t('gf.list.st.' + c, { n: n, t: p.items.length })) + '</span>';
    };
    return (notice ? '<p class="notice info" role="status">' + esc(notice) + '</p>' : '') + '<div id="unsent">' + unsentHTML() + '</div>' +
      '<div class="gf-lh"><h1>Type ' + ty.id + '</h1><p class="muted">' + esc(t(tyDone(ty) ? 'gf.list.st.done' : 'gf.list.st.prog', { n: tyN(ty), t: ty.items })) + '</p></div><div class="gf-grid">' +
      ps.map(function (p) {
        var cx = T2D.clinical.comorbidities({ history: { dm_comorbidities: p.history }, labs: [] }).dm.filter(function (x) { return x.pos; }).map(function (x) { return x.key; });
        return '<a class="gf-pc" href="#' + p.id + '"><span class="gf-pc-h"><b>' + p.id + '</b><span>' + demo(p.demographics) + '</span>' + stat(p) + '</span>' +
          '<span class="gf-pc-m">HbA1c ' + esc(p.hba1c) + (cx.length ? ' · ' + esc(cx.join(' · ')) : '') + '</span>' +
          '<span class="gf-pc-m">' + esc(t('gf.type.n', { n: p.items.length })) + '</span>' +
          (S.pt[p.id] ? '<span class="gf-pb"><i style="width:' + Math.round(100 * nDone(p.id) / p.items.length) + '%"></i></span>' : '') + '</a>';
      }).join('') + '</div>' + othersHTML(ty) + '<p class="gf-who small muted">' + esc(t('gf.list.who')) + ' · ' + esc(S.evaluator.name) + ' <button type="button" class="gf-link" data-act="restart">' + esc(t('gf.list.new')) + '</button></p>';
  }

  function materialHTML(d, k) {
    return '<h1 class="gf-h">' + esc(t('gf.mat.record')) + '</h1>' + patientHTML(d.patient) + '<h1 class="gf-h" id="answers">' + esc(t('gf.mat.answers')) + '</h1><p class="small muted gf-note">' + esc(t('gf.mat.note')) + '</p>' +
      '<div id="answersBox">' + tabs(k) + '<div class="gf-model">' + modelHTML(d, k, -1) + '</div></div>';
  }
  function firstOpen(id) { var l = ptOf(id).items, p = pt(id); for (var i = 0; i < l.length; i++) if (!(p.j[l[i]] && p.j[l[i]].ok)) return i; return l.length; }

  function itemHTML(d, x, j) {
    var u = d.models.filter(function (m) { return m.k === x.m; })[0].units[x.c], same = d.items.filter(function (y) { return y.m === x.m && y.c === x.c; });
    var h = function (n, k, extra) { return '<h2 class="gf-n"><i>' + n + '</i>' + esc(t(k)) + (extra || '') + '</h2>'; };
    var p = d.patient, C = T2D.clinical, key = [d.id, null, 'HbA1c ' + C.current(p, /HbA1c/i), 'eGFR ' + (unit(C.current(p, /eGFR/i))[0]), 'BMI ' + unit(C.current(p, /체질량지수/))[0]];
    return '<div class="gf-strip"><span>' + key.map(function (v) { return v === null ? demo(p.demographics) : esc(v); }).join(' · ') + '</span><button type="button" class="btn-s" data-act="record">' + esc(t('gf.it.record')) + '</button></div>' +
      '<section class="card">' + h(1, 'gf.it.answer', '<small>' + esc(t('gf.model', { k: x.m }) + ' · ' + (x.c ? t('gf.combo', { n: x.c }) : 'Step 1')) + (same.length > 1 ? ' <span>' + esc(t('gf.it.pos', { i: same.indexOf(x) + 1, n: same.length })) + '</span>' : '') + '</small>') + (x.c ? chips(u.rx) : '') +
      '<div class="gf-btns">' + (x.c ? '<button type="button" class="btn-s" data-act="rx">' + esc(t('gf.it.rxBtn')) + '</button>' : '') + '<button type="button" class="btn-s" data-act="whole">' + esc(t('gf.it.whole')) + '</button></div>' +
      '<p class="gf-q" lang="ko"><b>' + x.q + '</b> ' + esc(d.questions[x.q]) + '</p><p class="gf-ans" lang="ko">' + marked(u.ans[x.q], x) + '</p>' +
      '<p class="gf-lg"><mark class="q1">' + esc(t('gf.it.lg1')) + '</mark><mark class="q2">' + esc(t('gf.it.lg2')) + '</mark></p></section>' +
      '<section class="card">' + h(2, 'gf.it.crit') + critShort(d, x) + '<div class="gf-btns"><button type="button" class="btn-s" data-act="crit">' + esc(t('gf.it.critAll')) + '</button></div></section>' +
      '<section class="card">' + h(3, 'gf.it.ai') + '<div class="gf-two">' + raterHTML(d, x, 0) + raterHTML(d, x, 1) + '</div></section>' +
      '<section class="card gf-final" id="final">' + h(4, 'gf.it.final') + '<p class="gf-err" id="err" role="alert"></p><p class="gf-ask" id="pickL">' + esc(t('gf.f.q')) + '</p><div class="gf-pick" role="radiogroup" aria-labelledby="pickL">' +
      x.r.map(function (r, i) { return '<button type="button" role="radio" class="gf-b" data-act="pick" data-v="' + ['first', 'second'][i] + '"><span>' + esc(t('gf.r.' + (i + 1))) + '</span>' + vBadge(r.v) + '</button>'; }).join('') +
      '<button type="button" role="radio" class="gf-b wide" data-act="pick" data-v="neither"><span>' + esc(t('gf.f.neither')) + '</span><small>' + esc(t('gf.f.neitherHint')) + '</small></button></div>' +
      '<div id="whyBox" hidden><div id="verBox"><p class="gf-ask" id="verL">' + esc(t('gf.f.ver')) + '</p><p class="gf-err" id="err3" role="alert"></p><div class="gf-pick" role="radiogroup" aria-labelledby="verL">' +
      ['deducted', 'met'].map(function (v) { return '<button type="button" role="radio" class="gf-b low" data-act="final" data-v="' + v + '">' + vBadge(v) + '</button>'; }).join('') + '</div></div>' +
      '<p class="gf-ask" id="whyAsk"><span id="whyL"></span> <small>' + esc(t('gf.f.multi')) + '</small></p><p class="gf-err" id="err2" role="alert"></p>' +
      ['Yes', 'No'].map(function (k) { return '<div class="gf-whys" id="why' + k + '" role="group" aria-labelledby="whyL">' + WHY.filter(function (w) { return /^no_/.test(w[0]) === (k === 'No'); }).map(function (w) {
        return '<button type="button" class="gf-chip" data-act="why" data-v="' + w[0] + '">' + esc(en() ? w[2] : w[1]) + '</button>'; }).join('') + '</div>'; }).join('') +
      '<label class="gf-ask" for="note" id="noteL"></label><textarea class="input" id="note" rows="2" maxlength="800">' + esc(j.note || '') + '</textarea></div></section>';
  }

  // ---------- routing ----------
  var cur = null;   // { d, id, i, x }
  function go(h) { if (location.hash.replace(/^#/, '') === h) route(); else location.hash = h; }
  function load(id) {
    if (DATA[id]) return Promise.resolve(DATA[id]);
    return fetch('data/' + id + '.json?v=' + ptOf(id).v).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { return (DATA[id] = d); });
  }
  function failed() { show('<section class="card"><p>' + esc(t('gf.fail')) + '</p>' + btn('retry', esc(t('gf.retry')), 'btn-primary') + '</section>'); bar(''); }
  function route() {
    settle(); clock(null); closeAll(); cur = null; shown = location.hash; depth = level();
    if (!INDEX) return;
    if (!S) { top(''); bar(''); show(introHTML()); return; }
    var m = /^#(P\d{3})(?:\/(\d+))?$/.exec(location.hash), id = m && ptOf(m[1]) ? m[1] : null;
    if (!id) {
      top(''); bar(''); show(listHTML()); notice = ''; flush();
      if (askMore) { askMore = false; dialog(esc(t('gf.more.t', { t: S.type })), '<p>' + esc(t('gf.more.q')) + '</p><div class="gf-btns">' + btn('more', esc(t('gf.more.y')), 'btn-ghost') + btn('close', esc(t('gf.more.n')), 'btn-accent', ' autofocus') + '</div>', 'small'); }
      return;
    }
    notice = ''; askMore = false; if (S.type !== ptOf(id).type) { S.type = ptOf(id).type; save(); if (!S) return; }
    var want = location.hash;
    if (!DATA[id]) { show('<p class="muted" style="padding:24px">' + esc(t('gf.loading')) + '</p>'); bar(''); }
    load(id).then(function (d) {
      if (location.hash !== want || !S) return;
      var p = pt(id), n = ptOf(id).items.length, f = firstOpen(id);
      if (m[2] === undefined) {
        cur = { d: d, id: id, k: 'A' }; save(); flush();
        top(id, 0); show(materialHTML(d, 'A'));
        bar(btn('list', esc(t('gf.mat.toList')), 'btn-ghost') + btn('judge', esc(f === 0 ? t('gf.mat.start', { n: n }) : f < n ? t('gf.mat.resume', { n: nDone(id), t: n }) : t('gf.mat.review')), 'btn-accent'));
        clock(function (ms) { p.ms = (p.ms || 0) + ms; save(); });
        return;
      }
      var i = Math.max(0, Math.min(Number(m[2]) - 1, f, n - 1));
      if (i !== Number(m[2]) - 1) { history.replaceState(null, '', '#' + id + '/' + (i + 1)); shown = location.hash; }
      var x = d.items.filter(function (y) { return y.id === ptOf(id).items[i]; })[0], j = p.j[x.id] || (p.j[x.id] = { rev: 0, sent: 0, ms: 0 });
      cur = { d: d, id: id, i: i, x: x, j: j };
      top(id + ' · ' + (i + 1) + '/' + n, (i + 1) / n); show(itemHTML(d, x, j)); marks(); itemBar();
      clock(function (ms) { j.ms = (j.ms || 0) + ms; });
    }, function () { if (location.hash === want) failed(); });
  }
  function itemBar() {
    var last = cur.i === ptOf(cur.id).items.length - 1;
    bar(btn('prev', esc(t('gf.prev')), 'btn-ghost') + btn('next', esc(t(last ? 'gf.finish' : 'gf.next')), 'btn-accent' + (complete(cur.j) ? '' : ' off')));
  }
  function touch() {   // 답이 바뀜 → 바로 보낸다 (다 답하지 않았어도 답한 만큼; complete)
    var j = cur.j, x = cur.x;
    clearTimeout(tick); clock(true); j.dirty = 0;   // active time = up to the last change of the answer
    j.ok = complete(j);   // at: always later than the answer it replaces, even if the device's clock is set back (newer)
    var last = Date.parse(j.at) || 0; j.rev = (j.rev || 0) + 1; j.at = new Date(Math.max(Date.now(), last + 1)).toISOString(); j.meta = { sev: x.sev, model: x.m, combo: x.c, element: x.el, question: x.q, v1: x.r[0].v, v2: x.r[1].v, data_version: cur.d.data_version };
    save(); later();
    var nb = elBar.querySelector('[data-act=next]'); if (nb) nb.classList.toggle('off', !j.ok);   // the bar is not redrawn: a tap that started on it must land
  }
  function err(id, msg) { ['err', 'err2', 'err3'].forEach(function (k) { D.getElementById(k).textContent = k === id ? msg : ''; }); }
  function follow(v) {
    var j = cur.j; if (j.pick === v) return;
    if (j.pick) j.changes = (j.changes || 0) + 1;
    j.pick = v; j.final = v === 'neither' ? '' : cur.x.r[v === 'first' ? 0 : 1].v; j.why = [];   // the reasons were about the other choice; a typed text stays
    marks(); err(''); touch();
    if (cur) D.getElementById('whyBox').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function verdict(v) {   // follows neither: the right verdict
    var j = cur.j; if (j.final === v) return;
    if (j.final) j.changes = (j.changes || 0) + 1;
    j.final = v; marks(); err(''); touch();
  }
  function reason(v) {
    var j = cur.j, l = j.why || []; j.why = l.indexOf(v) < 0 ? l.concat(v) : l.filter(function (x) { return x !== v; });
    marks(); err(''); touch();
  }
  function opened(k) { if (cur && cur.j) { cur.j.opened = cur.j.opened || {}; cur.j.opened[k] = (cur.j.opened[k] || 0) + 1; } }

  var ACT = {
    start: start, retry: function () { INDEX ? route() : boot(); }, close: function (b) { b.closest('dialog').close(); }, list: function () { go(''); },
    judge: function () { var f = firstOpen(cur.id), n = ptOf(cur.id).items.length; go(cur.id + '/' + (f < n ? f + 1 : 1)); },
    tab: function (b) {
      var box = b.closest('.gf-dlg-b') || D.getElementById('answersBox'), k = b.dataset.k;
      if (box.id === 'answersBox') { box.innerHTML = tabs(k) + '<div class="gf-model">' + modelHTML(cur.d, k, -1) + '</div>'; cur.k = k; }
      else { box.innerHTML = tabs(k) + '<div class="gf-model">' + modelHTML(cur.d, k, cur.x.c) + '</div>'; wholeMarks(box); }
      box.querySelector('[data-k="' + k + '"]').focus({ preventScroll: true });
    },
    record: function () { opened('record'); dialog(esc(t('gf.mat.record')), patientHTML(cur.d.patient), 'wide'); },
    rx: function () { opened('rx'); var x = cur.x; dialog(esc(t('gf.model', { k: x.m }) + ' · ' + t('gf.combo', { n: x.c })), rxHTML(cur.d.models.filter(function (m) { return m.k === x.m; })[0].units[x.c].rx)); },
    whole: function () {
      opened('whole'); var x = cur.x, d = dialog(esc(t('gf.mat.answers')), tabs(x.m) + '<div class="gf-model">' + modelHTML(cur.d, x.m, x.c) + '</div>', 'wide');
      var q = wholeMarks(d.querySelector('.gf-dlg-b')); if (q) q.scrollIntoView({ block: 'start' });
    },
    crit: function () { opened('criterion'); dialog('<span lang="ko">' + esc(cur.d.elements[cur.x.el].title) + '</span>', critFull(cur.d, cur.x.el), 'wide'); },
    cl: function (b) { var c = find(cur.d.elements[cur.x.el], b.dataset.k); dialog(esc(t(/^\(/.test(b.dataset.k) ? 'gf.it.deductIf' : 'gf.it.exempt')) + ' ' + b.dataset.k, '<p lang="ko">' + termed(cur.d, c.t) + '</p>'); },
    term: function (b) { dialog('<span lang="ko">' + esc(b.dataset.t) + '</span>', '<p lang="ko">' + termed(cur.d, cur.d.terms[b.dataset.t]) + '</p>'); },
    pick: function (b) { follow(b.dataset.v); }, final: function (b) { verdict(b.dataset.v); }, why: function (b) { reason(b.dataset.v); },
    prev: function () { go(cur.i ? cur.id + '/' + cur.i : cur.id); },
    next: function () {
      if (!complete(cur.j)) {
        var j = cur.j, k = !j.pick ? ['err', 'gf.f.missing', 'final'] : !j.final ? ['err3', 'gf.f.missing3', 'whyBox'] : ['err2', 'gf.f.missing2', 'whyAsk'];
        err(k[0], t(k[1])); D.getElementById(k[2]).scrollIntoView({ block: 'start', behavior: 'smooth' }); return;
      }
      clock(false); save(); if (!S) return;
      if (cur.i < ptOf(cur.id).items.length - 1) { flush(); go(cur.id + '/' + (cur.i + 2)); return; }
      var p = pt(cur.id), first = !p.finished_at; p.finished_at = p.finished_at || now(); p.rv = Date.now(); save(); flush(); if (!S) return;
      var ty = tyOf(S.type); askMore = first && tyDone(ty) && !INDEX.types.every(tyDone);   // asked once: after a later look back only the notice
      notice = askMore ? '' : INDEX.types.every(tyDone) ? t('gf.list.allDone') : tyDone(ty) ? t('gf.list.typeDone', { t: ty.id }) : t('gf.list.done', { p: cur.id });
      go('');
    },
    pickType: function (b) {
      draft.type = b.dataset.type; Array.prototype.forEach.call(b.parentNode.children, function (x) { x.setAttribute('aria-checked', String(x === b)); });
    },
    more: function (b) {   // the question, or the button on the list of a finished Type → the other Types
      var h = typesHTML(others(tyOf(S.type))), d = b.closest('dialog');
      if (!d) { dialog(esc(t('gf.more.pick')), h, 'small'); return; }
      d.querySelector('h2').textContent = t('gf.more.pick'); d.setAttribute('aria-label', t('gf.more.pick')); d.querySelector('.gf-dlg-b').innerHTML = h; d.querySelector('[data-act=toType]').focus();
    },
    toType: function (b) { S.type = b.dataset.type; save(); if (S) route(); },
    resume: function () { closeAll(); },
    restart: function () { closeAll(); dialog(esc(t('gf.restart.q')), '<p>' + esc(t('gf.restart.d')) + '</p><div class="gf-btns">' + btn('close', esc(t('gf.cancel')), 'btn-ghost') + btn('restartYes', esc(t('gf.restart.y')), 'btn-primary') + '</div>', 'small'); },
    restartYes: function () {
      if (!PREVIEW && !park()) return;
      try { localStorage.removeItem(KEY); } catch (_) {}
      S = null; draft = blank(); closeAll(); flush(); go('');
    }
  };
  D.addEventListener('click', function (e) { var b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b); });
  D.addEventListener('toggle', function (e) { if (e.target.dataset && e.target.dataset.ev && e.target.open) opened('ev' + e.target.dataset.ev); }, true);
  D.addEventListener('change', function (e) {
    var n = e.target.name || '';
    if (n === 'elig') { draft.elig = e.target.value; D.getElementById('evCard').hidden = draft.elig !== 'yes'; D.getElementById('blocked').hidden = draft.elig !== 'no'; }
    else if (n.indexOf('pf_') === 0) draft.fields[n.slice(3)] = e.target.value;
    else if (e.target.id === 'evConsent') draft.consent = e.target.checked;
    else if (e.target.id === 'note') settle();
  });
  D.addEventListener('input', function (e) {
    if (e.target.id === 'evName') draft.name = e.target.value;
    else if (e.target.id === 'note' && cur && cur.j) { cur.j.note = e.target.value; cur.j.dirty = 1; clearTimeout(tick); tick = setTimeout(settle, 1000); }
  });
  // the on-screen keyboard shrinks the page: keep the box being typed in above the bottom bar
  W.addEventListener('resize', function () { var a = D.activeElement; if (a && a.id === 'note') a.scrollIntoView({ block: 'center' }); });
  W.addEventListener('hashchange', route);
  W.addEventListener('t2d:lang', route);
  W.addEventListener('pagehide', leave);
  W.addEventListener('online', function () { flush(); });
  W.addEventListener('storage', function (e) { if (INDEX && (e.key === KEY || e.key === null)) pull(); });
  W.addEventListener('pageshow', function (e) { if (e.persisted && INDEX) { pull(); if (clk && !D.hidden) clk.t = Date.now(); flush(); } });   // back to a page the browser kept
  D.addEventListener('visibilitychange', function () { if (D.hidden) leave(); else { if (clk) clk.t = Date.now(); flush(); } });
  setInterval(function () { flush(); }, 30000);

  // 하던 판정이 있으면 새로 열 때 한 번 묻는다 (같은 탭에서 다시 불러온 화면은 묻지 않는다)
  function seen() { try { sessionStorage.setItem(SKEY, S.session_id); } catch (_) {} }
  function ask() {
    var old = null; try { old = sessionStorage.getItem(SKEY); } catch (_) {}
    var go = Q.get('resume') === '1', again = Q.get('restart') === '1';   // 첫 화면의 이어서 하기 · 카드 (다시 불러올 때는 묻지 않도록 주소에서 뺀다)
    if (go || again) { Q.delete('resume'); Q.delete('restart'); history.replaceState(null, '', location.pathname + (String(Q) ? '?' + Q : '') + location.hash); }
    if (!S || (old === S.session_id && !again)) return;
    seen();
    var link = blank().type, had = INDEX.types.filter(tyBegun);
    if (link && link !== S.type && !location.hash.slice(1) && (tyDone(tyOf(S.type)) || !tyBegun(tyOf(S.type)))) { S.type = link; save(); if (!S) return; route(); }   // 다른 Type 링크로 다시 옴: 하던 Type 을 마쳤거나 시작 전이면 그 Type 으로 (답은 그대로)
    if (go || !had.length) return;
    dialog(esc(t('gf.ask.q')), '<p>' + had.map(function (ty) { return esc('Type ' + ty.id + ' · ' + t(tyDone(ty) ? 'gf.list.st.done' : 'gf.list.st.prog', { n: tyN(ty), t: ty.items })); }).join('<br>') + '</p><div class="gf-btns">' + btn('restart', esc(t('gf.ask.new')), 'btn-ghost') + btn('resume', esc(t('gf.ask.go')), 'btn-accent', ' autofocus') + '</div>', 'small', true);
  }

  function boot() {
    var slot = D.getElementById('prefsSlot'); if (!slot.firstChild) { slot.innerHTML = T2D.controlsHTML(); T2D.bindControls(slot); }
    if (!PREVIEW && !TEST && !(W.T2D_FEATURES && W.T2D_FEATURES.gc_final)) {
      show('<section class="card"><p>' + esc(t('gf.closed')) + '</p><p style="margin-top:14px"><a class="btn btn-primary" href="../../">' + esc(t('gf.home')) + '</a></p></section>'); return;
    }
    if (PREVIEW || TEST) { var b = D.getElementById('banner'); b.hidden = false; b.textContent = t(PREVIEW ? 'gf.preview' : 'gf.test'); }
    fetch('data/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (x) {
      INDEX = x; S = get(KEY);
      if (S && S.set_id !== x.set_id) {   // begun on an earlier set (other items and questions): its unsent answers are sent, the page starts anew
        if (PREVIEW || park()) try { localStorage.removeItem(KEY); } catch (_) {}
        S = null;
      }
      if (S) Object.keys(S.pt).forEach(function (p) { Object.keys(S.pt[p].j).forEach(function (i) { var j = S.pt[p].j[i]; if (j.dirty && j.meta) { j.dirty = 0; j.rev++; } }); });   // a comment cut off by a crash
      route(); ask(); if (!S) flush();   // the queue of an earlier session
    }).catch(failed);
  }
  boot();
})();
