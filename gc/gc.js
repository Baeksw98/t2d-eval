/* 가이드라인 부합도 검증 (Guideline Concordance · Physician Validation) — app
 * 분과전문의가 판정마다 질문에 답합니다: 질문 1 = AI 채점(판정·근거)에 동의하는지 → 답하면 AI 감사 의견이 열리고
 * 질문 2 = AI 감사(✓ 문제 없음 / △ 미세한 오류 / ✗ 판정 보정)의 의견에 동의하는지. 비동의면 이유를 고릅니다(여러 개, '기타'는 직접 적기).
 * 감사가 둘인 세트(v4~, item.audits)는 질문 2 = AI 감사 1, 질문 3 = AI 감사 2 (앞 질문에 답해야 다음 감사 의견이 열림).
 *   화면의 'AI 감사 1·2' = 보이는 순서. 판정에 audit_first 가 있는 세트(v5~)는 세션의 감사 순서 패턴(S.audit_pattern, 서버가 제시 순서와
 *   함께 균형 배정)에 따라 보고서의 감사 1·2 중 어느 것이 먼저 보일지 정해지고, 응답은 감사 정체(audit_* = 감사 1, audit2_* = 감사 2)
 *   + audit_order('1-2' / '2-1')로 저장합니다 (docs/GC_CONTRACT.md "Audit display order").
 * 그런 세트는 AI 채점·감사마다 reference(〔출처〕 “인용”)와 채점 항목의 가이드라인 출처를 함께 보여 줍니다.
 * 판정 이름은 세트의 verdict_style 을 따릅니다 ('' = 충족 / 감점, 'criterion' = 감점 기준 Not met (0) / Met (−1)). code 는 같음.
 * 계약: docs/GC_CONTRACT.md
 * 패턴(보관함·재전송·자동 저장·탭 보호·시간 측정)은 루트 app.js(임상 수용성 평가, /ca/)와 같습니다.
 * 화면 문구: i18n/gc.js (+ 환자 기록·처방·답 이름은 i18n/ca.js) · 언어/테마 런타임: assets/i18n.js
 * 문항 설정: gc-config.js (한국어 = 저장 값, en = 영어 화면 번역). 응답에는 언어와 관계없이 한국어 원문 + code / id 를 저장합니다.
 * 케이스 세트: data/gc_items.js (window.GC_DATA, set_id) + ../data/cases.js + ../data/design.js (window.T2D_DESIGN.gc.parts).
 *   저장된 진행 상태(또는 이어서 하기 초안)의 세트가 활성 세트와 다르면 data/sets/<id>/ 보관본을 불러온 뒤 이어서 진행합니다. */
(function () {
  'use strict';

  var CFG = window.GC_CONFIG;
  var G = window.GC_DATA;              // 부팅(boot) 때 진행 중인 세션의 세트로 바뀔 수 있음
  var DATA = window.T2D_DATA;
  function setOf(g, d) { return (g && g.set_id) || (d && d.set_id) || 'v1'; }
  var ACTIVE_SET = setOf(G, DATA);
  // v2 = 두 질문 문항(2026-12-01). 이전 문항(gc:state:v1 / gc:draft:v1)의 진행 상태는 새 문항으로 이어 가지 않으며, 지우지도 않는다.
  var STORE_KEY = 'gc:state:v2';
  var DRAFT_KEY = 'gc:draft:v2';     // 다른 Part 이어서 하기 시작 화면(세션 시작 전)만 보관
  var IDLE_MS = 180000;              // 3분 이상 조작이 없으면 idle 로 분류
  var START_TIMEOUT_MS = 15000;      // 순서 배정 요청 대기 한도 (Apps Script 첫 호출 지연 고려)
  var POST_TIMEOUT_MS = 30000;
  var NAV_LOCK_MS = 450;             // 화면 전환 직후 연속 탭으로 판정을 건너뛰지 않도록

  var params = new URLSearchParams(location.search);
  var URL_TEST = params.get('test') === '1';
  if (params.get('reset') === '1') {
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    var keep = new URLSearchParams(location.search); keep.delete('reset');   // src·site·wave·test·part 는 유지
    history.replaceState(null, '', location.pathname + (keep.toString() ? '?' + keep.toString() : ''));
  }

  // ---------------------------------------------------------------------------
  // Language (assets/i18n.js + i18n/gc.js + i18n/ca.js). 화면은 T2D.lang 으로 그리고, 응답에는 항상 한국어 원문 + code / id.
  // ---------------------------------------------------------------------------
  var I18N = window.T2D || {};
  function t(key, vars) { return I18N.t ? I18N.t(key, vars) : key; }
  function uiLang() { return I18N.lang === 'en' ? 'en' : 'ko'; }
  function pick(v) {   // {ko, en} 또는 문자열 → 화면 언어의 문자열
    if (I18N.pick) return I18N.pick(v);
    return v && typeof v === 'object' ? String(v.ko == null ? '' : v.ko) : String(v == null ? '' : v);
  }
  // config 항목의 화면 문구: 영어 화면이면 o.en[k] (있을 때), 아니면 o[k] (한국어 원문 = 저장 값). {ko, en} 객체도 받는다.
  function tr(o, k) {
    if (!o) return '';
    var v = o[k];
    if (uiLang() === 'en' && o.en && o.en[k] != null) v = o.en[k];
    return pick(v);
  }
  // 선택지 i 의 화면 문구 (o.options[i] 는 저장 값, o.en.options[i] 는 영어 화면 번역)
  function optLabel(o, i) {
    if (uiLang() === 'en' && o.en && o.en.options && o.en.options[i] != null) return pick(o.en.options[i]);
    return pick(o.options[i]);
  }
  // 저장된 값(한국어 원문) → 화면 문구 (이어서 하기 요약 등)
  function valueLabel(f, v) {
    var i = f && f.options ? f.options.indexOf(v) : -1;
    return i >= 0 ? optLabel(f, i) : String(v == null ? '' : v);
  }

  // ---------------------------------------------------------------------------
  // Study definitions
  // ---------------------------------------------------------------------------
  var VERDICTS = CFG.VERDICTS;
  var RATER_REASONS = CFG.RATER_REASONS || [];
  var AUDIT_REASONS = CFG.AUDIT_REASONS || {};
  var PROFILE = CFG.PROFILE_FIELDS || [];
  var END_ITEMS = CFG.END_ITEMS || [];
  var ELIG = CFG.ELIGIBILITY;
  // 답 번호 이름·Phase 이름은 임상 수용성 평가와 같은 문구 (i18n/ca.js ca.instrument.*)
  function qLabel(q) { return t('ca.instrument.q.' + q); }
  function phaseName(n) { return 'Phase ' + n + ' · ' + t('ca.instrument.p' + n + '.title'); }
  var PHASE_GROUPS = [
    [2, ['2.1', '2.2', '2.3']],
    [3, ['3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8']],
    [4, ['4.1', '4.2', '4.3']],
    [5, ['5.1', '5.2', '5.3', '5.4']]
  ];
  var ALL_Q = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4'];
  var END_BY_ID = {}; END_ITEMS.forEach(function (f) { END_BY_ID[f.id] = f; });
  var PROFILE_BY_ID = {}; PROFILE.forEach(function (f) { PROFILE_BY_ID[f.id] = f; });

  // Part(배정 단위): 활성 세트의 data/design.js (T2D_DESIGN.gc.parts) → 없거나 이 세트의 데이터와 맞지 않으면 gc-config.js PARTS
  function validParts(list) {
    return Array.isArray(list) && list.length > 0 && list.every(function (p) {
      return p && p.id && Array.isArray(p.sequences) && p.sequences.length > 0 && p.sequences.every(function (seq) {
        return Array.isArray(seq) && seq.length > 0 && seq.every(function (k) { return !!(G && G.units && G.units[k] && DATA && DATA.outputs && DATA.outputs[k]); });
      });
    });
  }
  function resolveParts() {
    var d = window.T2D_DESIGN, fromDesign = d && d.gc && d.gc.parts;
    if (validParts(fromDesign) && (!d.set_id || d.set_id === setOf(G, DATA))) return fromDesign;
    return CFG.PARTS;
  }
  var PARTS = resolveParts();
  function partById(id) { for (var i = 0; i < PARTS.length; i++) if (PARTS[i].id === id) return PARTS[i]; return null; }
  function partLabel(p) { return p ? pick(p.label) : ''; }
  // 판정 이름: 세트의 verdict_style 이 있으면 gc-config.js VERDICT_STYLES 의 이름·설명으로 (id 는 그대로)
  function vStyle() { return (G && G.verdict_style) || ''; }
  function verdictById(id) {
    for (var i = 0; i < VERDICTS.length; i++) {
      if (VERDICTS[i].id !== id) continue;
      var v = VERDICTS[i], o = ((CFG.VERDICT_STYLES || {})[vStyle()] || {})[id];
      if (!o) return v;
      return { id: v.id, label: o.label || v.label, hint: o.hint || v.hint,
        en: { label: (o.en && o.en.label) || (v.en && v.en.label), hint: (o.en && o.en.hint) || (v.en && v.en.hint) } };
    }
    return null;
  }
  function verdictList() { return VERDICTS.map(function (v) { return verdictById(v.id); }); }
  function vLabel(id) { var v = verdictById(id); return v ? tr(v, 'label') : String(id || ''); }
  // AI 감사: item.audits (v4~, 감사 n개) 또는 item.audit (v1–v3, 1개). 보고서의 감사 번호 = s, 화면에 보이는 순서 = n (질문 번호 = n + 1)
  //   감사가 둘이고 item.audit_first(1·2, 세트 v5~)가 있으면: 세션의 감사 순서 패턴 S.audit_pattern 이 0 이면 감사 audit_first 가,
  //   1 이면 다른 감사가 먼저 보인다 (패턴은 세션 시작 때 정해져 바뀌지 않음). 그 밖의 판정은 보고서 순서 그대로.
  //   화면과 진행 상태(a_* = 첫 번째로 보인 감사, a2_* = 두 번째)는 보이는 순서 n 을 쓰고, 응답(buildJudgment)만 감사 정체 s 로 바꿔 저장한다.
  function srcAudits(item) { return (item && item.audits && item.audits.length) ? item.audits : [item.audit]; }
  function auditFlipped(item) {
    if (!item || (item.audit_first !== 1 && item.audit_first !== 2) || srcAudits(item).length !== 2) return false;
    return (S && S.audit_pattern === 1 ? 3 - item.audit_first : item.audit_first) === 2;
  }
  function srcOf(item, n) { n = n || 1; return auditFlipped(item) ? 3 - n : n; }   // 화면 n 번째 감사 = 보고서의 감사 srcOf
  function posOf(item, s) { return auditFlipped(item) ? 3 - s : s; }               // 보고서의 감사 s = 화면 posOf 번째
  function auditsOf(item) { var a = srcAudits(item); return auditFlipped(item) ? [a[1], a[0]] : a; }
  function auditOf(item, n) { return auditsOf(item)[(n || 1) - 1]; }
  function nAudItem(item) { return srcAudits(item).length; }
  // 보고서의 감사 s 를 반영한 판정 (감사 1 = item.final, 그 밖 = item.finals[s-1])
  function srcFinal(item, s) {
    if (s === 1) return item.final;
    var f = (item.finals || [])[s - 1];
    if (f) return f;
    var a = srcAudits(item)[s - 1];
    return (a && a.corrected) || item.rater.verdict;
  }
  // 화면 n 번째 감사를 반영한 판정
  function finalOf(item, n) { return srcFinal(item, srcOf(item, n || 1)); }
  // 이 판정의 감사 제시 순서: 보이는 순서대로 쓴 보고서의 감사 번호 ('1-2' / '2-1'; 감사가 하나면 '')
  function auditOrderOf(item) { return nAudItem(item) === 2 ? (auditFlipped(item) ? '2-1' : '1-2') : ''; }
  // 감사 순서 패턴을 쓰는 세트인지 (판정 하나라도 audit_first 가 있으면)
  function usesAuditOrder() {
    return Object.keys((G && G.units) || {}).some(function (k) {
      return (G.units[k].items || []).some(function (it) { return (it.audit_first === 1 || it.audit_first === 2) && nAudItem(it) === 2; });
    });
  }
  // 세트(G)의 감사 수 (화면 안내·읽는 순서용): 판정 하나라도 감사가 2개면 2
  function nAud() {
    var mx = 1;
    Object.keys((G && G.units) || {}).forEach(function (k) {
      (G.units[k].items || []).forEach(function (it) { var n = nAudItem(it); if (n > mx) mx = n; });
    });
    return mx;
  }
  function multiAud() { return nAud() > 1; }
  function auditName(n) { return multiAud() ? t('gc.audit.nameN', { n: n }) : t('gc.audit.name'); }
  function instrumentVersion() {   // 감사 수 ('1' · '2'), 감사가 둘이고 제시 순서를 바꾸는 세트(v5~)는 '2o'
    var V = CFG.INSTRUMENT_VERSIONS || {}, k = String(nAud());
    var v = (k === '2' && usesAuditOrder() && V['2o']) || V[k];
    return v || CFG.INSTRUMENT_VERSION || '';
  }
  function unitItems(k) { return (G.units[k] && G.units[k].items) || []; }
  function partItemCount(p) { return p.sequences[0].reduce(function (a, k) { return a + unitItems(k).length; }, 0); }
  // 한 Part 의 답변 수·환자 수 (안내 문구용; 세트마다 다를 수 있음)
  function partShape(p) {
    var seq = (p && p.sequences[0]) || [], pts = {};
    seq.forEach(function (k) { var u = G.units[k]; if (u) pts[u.patient] = 1; });
    return { u: seq.length || 2, p: Object.keys(pts).length || 2 };
  }
  // 예상 시간: design.js 의 Part minutes [lo, hi] → 없으면 판정 수 × 1건당 예상 시간의 5분 단위 범위 ('약 20–25분')
  function minutesRange(n, p) {
    var mm = p && p.minutes;
    if (Array.isArray(mm) && mm.length === 2 && mm[0] > 0 && mm[1] >= mm[0]) return t('gc.min.range', { lo: mm[0], hi: mm[1] });
    var m = n * (Number(CFG.MINUTES_PER_ITEM) || 1);
    if (m <= 5) return t('gc.min.about', { m: 5 });
    var lo = Math.floor(m / 5) * 5;
    return t('gc.min.range', { lo: lo, hi: lo + 5 });
  }
  function nVerdicts(n) { return t(n === 1 ? 'gc.n.verdict1' : 'gc.n.verdicts', { n: n }); }
  function comboName(n) { return n ? t('gc.combo.n', { n: n }) : 'Phase 1'; }
  function urlPart() { var v = String(params.get('part') || '').toUpperCase(); return partById(v) ? v : ''; }
  var URL_PART = urlPart();

  // 접속 경로(QR·카카오톡·링크)와 기관·차수 코드 — 개인정보 없음
  function safeParam(k) { return String(params.get(k) || '').replace(/[^0-9A-Za-z_\-]/g, '').slice(0, 32); }
  var UA = navigator.userAgent || '';
  var IN_APP = /KAKAOTALK/i.test(UA) ? 'KAKAOTALK' : /NAVER/.test(UA) ? 'NAVER' : /\bLine\//.test(UA) ? 'LINE' :
    /Instagram/i.test(UA) ? 'INSTAGRAM' : /FBAN|FBAV/.test(UA) ? 'FACEBOOK' : /; wv\)/.test(UA) ? 'WEBVIEW' : '';
  // 외부에서 바로 왔으면 그 origin. 처음 화면(/)·소개를 거쳐 왔으면 그 페이지가 남긴 진입 origin (app.js 와 같음)
  var REF_ORIGIN = (function () {
    try {
      var o = document.referrer ? new URL(document.referrer).origin : '';
      if (o !== location.origin) return o;
      var e = sessionStorage.getItem('t2d:entry_ref') || '';
      return e === location.origin ? '' : e;
    } catch (_) { return ''; }
  })();
  var ENTRY = {
    src: safeParam('src') || 'direct', site: safeParam('site'), wave: safeParam('wave') || CFG.STUDY_WAVE || 'main',
    part_preselected: !!URL_PART, in_app: IN_APP, referrer_origin: REF_ORIGIN
  };
  // 사이트 안 다른 페이지 링크(처음 화면 ../ · 벤치마크 소개 ../about/ · 임상 수용성 평가 ../ca/) — 접속 경로(src·site·wave)만 넘긴다.
  // test·part·reset 은 넘기지 않는다 (루트는 test 가 있으면 /ca/ 로 보낸다).
  var SITE_QS = (function () {
    var q = new URLSearchParams();
    ['src', 'site', 'wave'].forEach(function (k) { var v = safeParam(k); if (v) q.set(k, v); });
    return q.toString() ? '?' + q.toString() : '';
  })();
  var BACK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg>';
  function siteLinksHTML() {
    return '<nav class="site-links" aria-label="' + esc(t('gc.nav.aria')) + '">' +
      '<a href="../' + SITE_QS + '" id="homeLink">' + BACK_SVG + esc(t('gc.nav.home')) + '</a>' +
      '<span class="sep" aria-hidden="true">·</span>' +
      '<a href="../about/' + SITE_QS + '" id="aboutLink">' + esc(t('gc.nav.about')) + '</a></nav>';
  }
  // 영어 화면에서 케이스 내용(환자 기록·CDSS 답변·AI 채점/감사 문구)은 원문(한국어)으로 보인다는 안내 — 화면 영역마다 한 번
  function srcNoteHTML() {
    return uiLang() === 'en' ? '<p class="src-note"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4c.8 1.2 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.8 1.9-4zM4.3 14a8 8 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4H4.3zm.8 2h3a15.7 15.7 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.4-3.6C8.9 5.5 8.4 6.7 8.1 8zM12 20c-.8-1.2-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.8-1.9 4zm2.3-6H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h3a8 8 0 0 1-4.4 3.6zm1.7-5.6a16.5 16.5 0 0 0 0-4h3.4a8 8 0 0 1 0 4h-3.4z"/></svg>' +
      esc(t('gc.srcNote')) + '</p>' : '';
  }
  // 기기 ID 는 임상 수용성 평가와 같은 키를 씀 (같은 기기에서 두 트랙 참여 여부 분석용, 개인정보 아님)
  var DEVICE_ID = (function () {
    var k = 't2d-ca:device';
    try { var v = localStorage.getItem(k); if (!v) { v = uuid(); localStorage.setItem(k, v); } return v; } catch (_) { return uuid(); }
  })();
  var VISIT_ID = uuid();
  function fieldCode(f, raw) {
    if (!f || f.type !== 'choice') return '';
    var i = f.options.indexOf(raw);
    return i >= 0 ? i + 1 : '';
  }

  // ---------------------------------------------------------------------------
  // DOM
  // ---------------------------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };
  var elMain = $('main'), elDock = $('dock'), elLayout = $('layout');
  var elTopProg = $('topbarProgress'), elFill = $('progressFill'), elPatientBtn = $('patientBtn');
  var elDrawer = $('drawer'), elDrawerBody = $('drawerBody'), elBackdrop = $('drawerBackdrop');
  var elToast = $('toast'), elTestBanner = $('testBanner');

  // ---------------------------------------------------------------------------
  // Utils
  // ---------------------------------------------------------------------------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function nowIso() { return new Date().toISOString(); }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function randInt(n) {
    var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n;
  }
  function fmtMin(ms) {
    var m = Math.round(ms / 60000);
    if (m < 1) return t('gc.time.lt1');
    if (m < 60) return t('gc.time.min', { m: m });
    return t('gc.time.hm', { h: Math.floor(m / 60), m: m % 60 });
  }
  // 월 비용: 숫자(범위)면 화면 언어 형식으로, 아니면 원문 그대로(케이스 내용, lang="ko") — app.js 와 같음
  function fmtCost(v) {
    var raw = String(v == null ? '' : v).trim();
    var s = raw.replace(/원/g, '').trim();
    if (!s || /^[-–—]$/.test(s)) return '—';
    var parts = s.split(/\s*[–—-]\s*/);
    var NUM = /^(\d{1,3}(,\d{3})+|\d+)$/;
    if (parts.length > 2 || !parts.every(function (x) { return NUM.test(x); })) return '<span lang="ko">' + esc(raw) + '</span>';
    var nums = parts.map(function (x) { return Number(x.replace(/,/g, '')); });
    if (nums.length === 2 && nums[0] === nums[1]) nums = [nums[0]];
    return esc(t('ca.rx.krw', { n: nums.map(function (n) { return n.toLocaleString('ko-KR'); }).join('–') }));
  }
  var toastTimer = null;
  function toast(msg, ms) {
    elToast.textContent = msg; elToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.hidden = true; }, ms || 2600);
  }
  function reduceMotion() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  function emptyBucket() { return { active_ms: 0, idle_ms: 0, hidden_ms: 0, wall_ms: 0 }; }

  function deviceInfo() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) {}
    return {
      ua: navigator.userAgent, vw: vw, vh: vh,
      sw: (screen && screen.width) || null, sh: (screen && screen.height) || null,
      dpr: window.devicePixelRatio || 1,
      touch: navigator.maxTouchPoints || 0,
      coarse: !!(window.matchMedia && matchMedia('(pointer: coarse)').matches),
      lang: navigator.language || '', tz: tz,
      form_factor: vw < 768 ? 'mobile' : (vw < 1024 ? 'tablet' : 'desktop')
    };
  }

  function newState(evaluator, part, linkedSession) {
    return {
      v: 2,
      study_id: CFG.STUDY_ID,
      app_version: CFG.APP_VERSION,
      data_version: G.data_version,
      set_id: setOf(G, DATA),           // 케이스 세트 (이 필드가 없는 이전 상태 = v1)
      ui_lang_start: uiLang(),          // 세션을 시작한 화면 언어
      ui_langs: [uiLang()],             // 이 세션에서 보인 화면 언어들 (시작·전환·이어서 하기)
      session_id: uuid(),
      is_test: URL_TEST || !CFG.ENDPOINT,
      evaluator: evaluator,
      part: part,
      linked_session_id: linkedSession || null,
      created_at: nowIso(),
      started_at: null, finished_at: null,
      screen: 'starting',               // starting → eval → final → done
      seq_index: null, seq_source: null, order: null,
      audit_pattern: null, audit_pattern_source: null,   // 감사 순서 패턴 0/1 (audit_first 가 있는 세트만; 그 밖 = null)
      stepIdx: 0, review: false,
      judgments: {},
      end_items: {}, overall_comment: '',
      metrics: {
        intro: emptyBucket(), final: emptyBucket(), units: [emptyBucket(), emptyBucket()],
        active_ms: 0, idle_ms: 0, hidden_ms: 0, wall_ms: 0, resumes: 0, interruptions: 0, send_failures: 0
      },
      device: deviceInfo(),
      outbox: [],
      net: { status: 'idle', last_error: '', last_ok: null }
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || s.v !== 2 || !partById(s.part)) return null;
      if (s.order && s.order.some(function (k) { return !G.units[k] || !DATA.outputs[k]; })) return null;
      return s;
    } catch (_) { return null; }
  }
  // --- 여러 탭 보호: 같은 세션을 두 탭에서 열면 마지막으로 진행한 탭만 저장하고, 다른 탭은 멈춘다 ---
  var TAB_ID = uuid();
  var staleTab = false;
  var lastRev = 0;
  var saveTimer = null;
  function readStored() {
    try { var raw = localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
  }
  function mergeOutbox(target, items) {
    if (!items || !items.length) return;
    var have = {};
    (target.outbox || []).forEach(function (x) { have[x.msg_id] = 1; });
    (target.sent_ids || []).forEach(function (id) { have[id] = 1; });
    items.forEach(function (x) { if (x && x.msg_id && !have[x.msg_id]) { target.outbox.push(x); have[x.msg_id] = 1; } });
  }
  function save() {
    if (!S || staleTab) return;
    try {
      var stored = readStored();
      var same = stored && stored.session_id === S.session_id;
      if (same && stored.writer && stored.writer !== TAB_ID && (stored.rev || 0) > lastRev) {
        // 다른 탭이 이 세션을 더 진행함 → 그 상태를 유지하고, 이 탭의 미전송 응답만 넘겨준 뒤 이 탭은 멈춘다
        mergeOutbox(stored, S.outbox);
        localStorage.setItem(STORE_KEY, JSON.stringify(stored));
        becomeStale();
        return;
      }
      if (same) mergeOutbox(S, stored.outbox);
      S.rev = Math.max(S.rev || 0, same ? (stored.rev || 0) : 0) + 1;
      S.writer = TAB_ID;
      localStorage.setItem(STORE_KEY, JSON.stringify(S));
      lastRev = S.rev;
    } catch (_) {}
  }
  function becomeStale() {
    if (staleTab) return;
    staleTab = true;
    closeDrawer();
    render();
  }
  window.addEventListener('storage', function (e) {
    if (e.key !== STORE_KEY || staleTab || !S) return;
    if (e.newValue === null) { becomeStale(); return; }
    try {
      var o = JSON.parse(e.newValue);
      if (!o || !o.writer || o.writer === TAB_ID) return;
      // 이미 읽었거나 덮어쓴 이전 기록에 대한 늦은 이벤트(새로고침·새 탭 직후)는 무시
      if (o.session_id === S.session_id && (o.rev || 0) <= lastRev) return;
      var cur = readStored();
      if (cur && cur.writer === TAB_ID) return;
      becomeStale();
    } catch (_) {}
  });
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }

  // Intro draft (before a session exists)
  function emptyDraft() {
    return {
      eligible: '', name: '', fields: {}, missing: [], part: URL_PART, consent: false, consent_at: null, consent_inherited: false,
      linked: null, done_parts: [], evaluator_id: null, prev_patients: [], pending: [], introBucket: emptyBucket(),
      set_id: setOf(G, DATA)   // 이어서 하기 초안의 세트 (없는 이전 초안 = v1)
    };
  }
  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d || !d.linked) return null;
      var base = emptyDraft();
      if (!d.set_id) d.set_id = 'v1';             // set_id 가 없는 이전 초안 = 세트 v1
      var oldDraft = !Array.isArray(d.missing);   // v1 페이지가 저장한 초안: missing 이 없음 → 아래에서 다시 계산
      Object.keys(base).forEach(function (k) { if (d[k] === undefined) d[k] = base[k]; });
      if (!d.fields || typeof d.fields !== 'object') d.fields = {};
      if (oldDraft) d.missing = unansweredProfile(d.fields);
      d.introBucket = emptyBucket();
      if (!partById(d.part) || d.done_parts.indexOf(d.part) >= 0) d.part = '';
      return d;
    } catch (_) { return null; }
  }
  function saveDraft() {
    if (S || !draft.linked) return;
    draft.set_id = setOf(G, DATA);
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (_) {}
  }
  var draft = emptyDraft();
  // 답이 비어 있는 필수 검증자 정보 문항 id (이어서 검증할 때 이 문항만 묻는다)
  function unansweredProfile(fields) {
    return PROFILE.filter(function (f) { return f.required && !String((fields || {})[f.id] || '').trim(); }).map(function (f) { return f.id; });
  }
  function missingNames() {
    return (draft.linked && draft.missing ? draft.missing : []).map(function (id) {
      var f = PROFILE_BY_ID[id]; return f ? (tr(f, 'short') || tr(f, 'label')) : '';
    }).filter(Boolean);
  }

  function buildEvaluator() {
    var fields = {}, codes = {};
    PROFILE.forEach(function (f) {
      var v = String(draft.fields[f.id] || '').trim();
      fields[f.id] = v;
      var cd = fieldCode(f, v);
      if (cd !== '') codes[f.id] = cd;
    });
    return { name: draft.name.trim(), role: 'endo', eligible: true, fields: fields, codes: codes };
  }
  // 첫 번째로 비어 있는 필수 항목: [오류 문구, 포커스할 요소 선택자]
  function draftError() {
    if (draft.eligible !== 'yes') return [t('gc.err.elig'), '#eligCard'];
    if (!draft.name.trim()) return [t('gc.err.name'), '#evName'];
    for (var i = 0; i < PROFILE.length; i++) {
      var f = PROFILE[i];
      if (f.required && !String(draft.fields[f.id] || '').trim()) {
        // 안전장치: 이어서 검증하는 화면에 이 문항이 없으면(이전 버전 초안 등) 묻는 문항에 넣고 다시 그린다
        if (draft.linked && (!draft.missing || draft.missing.indexOf(f.id) < 0)) {
          draft.missing = (draft.missing || []).concat([f.id]);
          saveDraft(); render();
        }
        return [t('gc.err.profile'), '[data-field="' + f.id + '"]'];
      }
    }
    if (!partById(draft.part) || draft.done_parts.indexOf(draft.part) >= 0) return [t('gc.err.part'), '.part-grid'];
    if (!draft.consent) return [t('gc.err.consent'), '#evConsent'];
    return null;
  }

  var S = null;   // 저장된 진행 상태는 부팅(boot) 때 불러온다 (세트 보관본을 먼저 불러와야 할 수 있음)
  var STEPS = [];   // [{u, i}] — i = -1 은 답변(unit) 안내 화면
  function buildSteps() {
    STEPS = [];
    if (!S || !S.order) return;
    S.order.forEach(function (k, u) {
      STEPS.push({ u: u, i: -1 });
      unitItems(k).forEach(function (_, i) { STEPS.push({ u: u, i: i }); });
    });
  }

  function curStep() { return STEPS[S.stepIdx] || STEPS[0]; }
  function curItem() { var st = curStep(); return (st && st.i >= 0) ? unitItems(S.order[st.u])[st.i] : null; }
  function onItem() { return !!(S && S.screen === 'eval' && !staleTab && curItem()); }
  function itemOrder(u, i) {
    var n = 0;
    for (var k = 0; k < u; k++) n += unitItems(S.order[k]).length;
    return n + i + 1;
  }
  function totalItems() { return (S.order || []).reduce(function (a, k) { return a + unitItems(k).length; }, 0); }
  function nUnits() { return (S && S.order) ? S.order.length : 2; }
  function partSeqs() { var p = partById(S && S.part); return p ? p.sequences : PARTS[0].sequences; }

  // 판정 1건의 응답·측정값 (item.id 기준)
  //   질문 1 (AI 채점): r_agree true/false · 비동의면 r_verdict ('same' = 판정은 맞고 근거만 문제, 또는 판정 id) + r_reasons(code) + r_other
  //   질문 2 (AI 감사): a_agree true/false · 비동의면 a_reasons(code) + a_other
  //   revealed: 질문 1을 처음 다 답한 순간 AI 감사 의견(③·질문 2)이 열림 (한 번 열리면 계속 열림)
  //   pre_audit: 감사 의견이 열리던 순간의 질문 1 답 (감사를 보기 전의 독립 판정) · reveal_ms / a_ttfd_ms: 그때까지 / 그 뒤 첫 선택까지의 시간
  //   감사 2 (v4~): 질문 3 = a2_agree · a2_reasons · a2_other. 질문 2까지 다 답한 순간 ④ AI 감사 2 의견이 열림 (revealed2, reveal2_ms,
  //   pre_audit2 = 그때의 질문 1·2 답, a2_ttfd_ms). 키 이름은 AK(n, …) / RK(n, …) 로 만든다 (감사 1 = 이전 문항과 같은 키).
  //   여기의 감사 n 은 화면에 보이는 순서다 (a_* = 첫 번째로 보인 감사). 보고서의 감사 번호로 바꾸는 것은 buildJudgment 만 한다.
  function AK(n, f) { return (n === 1 ? 'a_' : 'a' + n + '_') + f; }
  function RK(n, f) { return n === 1 ? f : (f === 'revealed' ? 'revealed' + n : f === 'reveal_ms' ? 'reveal' + n + '_ms' : f + n); }
  function aAgree(j, n) { var v = j && j[AK(n, 'agree')]; return v === true || v === false ? v : null; }
  function isRevealed(j, n) { return !!(j && j[RK(n, 'revealed')]); }
  function nRevealed(item, j) { var k = 0; for (var n = 1; n <= nAudItem(item); n++) if (isRevealed(j, n)) k = n; else break; return k; }
  function jm(item) {
    var j = S.judgments[item.id];
    if (!j) {
      j = S.judgments[item.id] = {
        r_agree: null, r_verdict: null, r_reasons: [], r_other: '',
        a_agree: null, a_reasons: [], a_other: '',
        revealed: false, reveal_ms: null, pre_audit: null, a_ttfd_ms: null, note: '',
        a2_agree: null, a2_reasons: [], a2_other: '', revealed2: false, reveal2_ms: null, pre_audit2: null, a2_ttfd_ms: null,
        answered_at: null,
        active_ms: 0, idle_ms: 0, hidden_ms: 0, wall_ms: 0, ttfd_ms: null, changes: 0, visits: 0, history: [],
        opened: { criterion: false, full_answer: false, basis: false, patient: false, source: false },
        first_enter: null, sent_sig: null
      };
    }
    return j;
  }
  // AI 감사 표시의 종류: ok(✓) · minor(△) · major(✗, 판정을 바꿈). ✗인데 판정을 바꾸지 않은 감사는 minor 와 같이 묻는다.
  function auditKind(item, n) {
    var m = auditOf(item, n).mark;
    return m === 'ok' ? 'ok' : (m === 'major' && changedByAudit(item, n)) ? 'major' : 'minor';
  }
  function raterReasonList(item) { return RATER_REASONS.filter(function (r) { return !r.only || r.only === item.rater.verdict; }); }
  function auditReasonList(item, n) { return AUDIT_REASONS[auditKind(item, n)] || []; }
  // 고른 이유 code (목록 순서, 목록에 없는 code 는 뺌)
  function pickedCodes(list, codes) {
    codes = codes || [];
    return list.filter(function (r) { return codes.indexOf(r.id) >= 0; }).map(function (r) { return r.id; });
  }
  function hasOther(list, codes) { return pickedCodes(list, codes).indexOf('other') >= 0; }
  // 이유 문항의 빈칸: '' = 됨, 'none' = 하나도 안 고름, 'other' = '기타'를 골랐는데 내용이 없음
  function reasonGap(list, codes, other) {
    var c = pickedCodes(list, codes);
    if (!c.length) return 'none';
    if (c.indexOf('other') >= 0 && !String(other || '').trim()) return 'other';
    return '';
  }
  function q1Done(item, j) {
    return !!j && (j.r_agree === true ||
      (j.r_agree === false && !!j.r_verdict && !reasonGap(raterReasonList(item), j.r_reasons, j.r_other)));
  }
  // 감사 n 질문(질문 n+1)을 다 답했는지
  function qaDone(item, j, n) {
    var v = aAgree(j, n);
    return !!j && (v === true || (v === false && !reasonGap(auditReasonList(item, n), j[AK(n, 'reasons')], j[AK(n, 'other')])));
  }
  function jComplete(item, j) {
    j = j || (S && S.judgments[item.id]);
    if (!j || !q1Done(item, j)) return false;
    for (var n = 1; n <= nAudItem(item); n++) if (!isRevealed(j, n) || !qaDone(item, j, n)) return false;
    return true;
  }
  // 전문의 판정 = 질문 1의 답 (동의 또는 '그대로' → AI 채점 판정, 아니면 고른 판정)
  function physVerdict(item, j) {
    if (!j) return '';
    if (j.r_agree === true) return item.rater.verdict;
    if (j.r_agree === false) return j.r_verdict === 'same' ? item.rater.verdict : (j.r_verdict || '');
    return '';
  }
  // 질문 2 동의가 질문 1과 맞지 않는 경우 (막지 않고 다시 확인하도록 알림만):
  //   verdict = 전문의 판정 ≠ 감사를 반영한 최종 판정 · basis = ✓(문제 없음)인데 질문 1은 비동의
  //   (감사 n 마다: 감사 n 을 반영한 판정 / 감사 n 의 표시)
  function qaConflict(item, j, n) {
    if (!j || aAgree(j, n) !== true || !q1Done(item, j)) return '';
    var pv = physVerdict(item, j);
    if (pv && pv !== finalOf(item, n)) return 'verdict';
    if (auditOf(item, n).mark === 'ok' && j.r_agree === false) return 'basis';
    return '';
  }
  function jSig(item, j) {
    var rl = raterReasonList(item);
    var sig = [j.r_agree, j.r_agree === false ? [j.r_verdict, pickedCodes(rl, j.r_reasons), hasOther(rl, j.r_reasons) ? String(j.r_other || '').trim() : ''] : 0];
    for (var n = 1; n <= nAudItem(item); n++) {
      var al = auditReasonList(item, n), v = aAgree(j, n), rs = j[AK(n, 'reasons')];
      sig.push(v, v === false ? [pickedCodes(al, rs), hasOther(al, rs) ? String(j[AK(n, 'other')] || '').trim() : ''] : 0);
    }
    return JSON.stringify(sig);
  }

  function currentBucket() {
    if (!S) return draft.introBucket;
    if (S.screen === 'starting') return S.metrics.intro;
    if (S.screen === 'eval' && S.order) {
      var st = curStep();
      return st.i >= 0 ? jm(curItem()) : S.metrics.units[st.u];
    }
    if (S.screen === 'final') return S.metrics.final;
    return null;
  }

  // ---------------------------------------------------------------------------
  // Timing (visible + interacted = active; visible w/o interaction ≥3 min = idle; tab hidden = hidden)
  // ---------------------------------------------------------------------------
  var T = { last: performance.now(), visible: !document.hidden, lastInteract: performance.now(), drawerOpen: false };

  function tick() {
    var now = performance.now();
    var dt = now - T.last;
    T.last = now;
    var wasVisible = T.visible;
    T.visible = !document.hidden;
    if (dt <= 0 || dt > 6 * 3600 * 1000 || staleTab) return;
    var b = currentBucket();
    if (!b) return;
    var kind;
    if (!wasVisible) kind = 'hidden_ms';
    else if (now - T.lastInteract > IDLE_MS) kind = 'idle_ms';
    else kind = 'active_ms';
    b[kind] += dt; b.wall_ms += dt;
    if (S && S.screen !== 'done') {
      S.metrics[kind] += dt; S.metrics.wall_ms += dt;
    }
  }
  function markInteract() {
    var now = performance.now();
    if (now - T.lastInteract > IDLE_MS) { tick(); }   // close the idle gap first
    T.lastInteract = now;
  }
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input', 'scroll'].forEach(function (ev) {
    window.addEventListener(ev, markInteract, { passive: true, capture: true });
  });
  document.addEventListener('visibilitychange', function () {
    tick();
    if (document.hidden) {
      if (S && S.screen === 'eval' && !staleTab && S.order) S.metrics.interruptions = (S.metrics.interruptions || 0) + 1;
      sendProgress();
    } else {
      T.lastInteract = performance.now();
      flush();
    }
    save();
  });
  var unloading = false;
  window.addEventListener('pagehide', function () { unloading = true; tick(); sendProgress(); save(); });
  window.addEventListener('pageshow', function () { unloading = false; });
  setInterval(function () { tick(); saveSoon(); }, 1000);

  // ---------------------------------------------------------------------------
  // Network: outbox with idempotent upserts on the server
  // ---------------------------------------------------------------------------
  function postJSON(payload, timeoutMs) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || POST_TIMEOUT_MS);
    return fetch(CFG.ENDPOINT, {
      method: 'POST', body: JSON.stringify(payload), redirect: 'follow', signal: ctrl.signal
    }).then(function (res) { return res.text(); })
      .then(function (txt) {
        var j;
        try { j = JSON.parse(txt); } catch (_) { throw new Error(t('gc.net.badResponse')); }
        if (!j || !j.ok) throw new Error((j && j.error) || t('gc.net.serverError'));
        return j;
      })
      .finally(function () { clearTimeout(timer); });
  }

  function basePayload(action) {
    var p = {
      action: action, msg_id: uuid(), client_time: nowIso(),
      study_id: S.study_id, app_version: S.app_version, data_version: S.data_version,
      instrument_version: instrumentVersion(),
      session_id: S.session_id, is_test: S.is_test,
      evaluator: S.evaluator, evaluator_id: S.evaluator_id,
      device_id: S.device_id || DEVICE_ID, visit_id: S.visit_id || VISIT_ID,
      session_ordinal: S.session_ordinal || 1, linked_session_id: S.linked_session_id,
      part: S.part, sequence_index: S.seq_index, seq_source: S.seq_source, order: S.order,
      n_sequences: partSeqs().length,
      entry: S.entry || ENTRY, consent: S.consent || {}, incentive: CFG.INCENTIVE || '',
      ui_lang: uiLang(),                 // 이 응답을 보낼 때의 화면 언어 (값은 언어와 관계없이 한국어 원문 + code / 판정 id)
      set_id: S.set_id || 'v1'           // 세션의 케이스 세트 (set_id 가 없는 이전 상태 = v1)
    };
    // 감사 순서 패턴 (audit_first 가 있는 세트만 — 다른 세트의 응답에는 이 필드가 없음, 이전과 같음)
    if (S.audit_pattern === 0 || S.audit_pattern === 1) { p.audit_pattern = S.audit_pattern; p.audit_pattern_source = S.audit_pattern_source || ''; }
    return p;
  }

  // fire-and-forget 신호 (응답 보관함과 별개): 이탈 지점(gc_progress)과 첫 화면 방문(view)
  function beacon(p) {
    if (!CFG.ENDPOINT) return;
    var body = JSON.stringify(p);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(CFG.ENDPOINT, new Blob([body], { type: 'text/plain;charset=utf-8' }))) return;
    } catch (_) {}
    try { fetch(CFG.ENDPOINT, { method: 'POST', body: body, keepalive: true, mode: 'no-cors' }).catch(function () {}); } catch (_) {}
  }
  function itemsDone() {
    if (!S || !S.order) return 0;
    var n = 0;
    S.order.forEach(function (k) { unitItems(k).forEach(function (it) { if (jComplete(it) && S.judgments[it.id].sent_sig) n++; }); });
    return n;
  }
  var lastProgressAt = 0;
  function sendProgress() {
    if (!S || staleTab || !S.order || S.screen === 'done' || S.screen === 'starting') return;
    var now = Date.now();
    if (now - lastProgressAt < 10000) return;
    lastProgressAt = now;
    var p = basePayload('gc_progress');
    var f = S.furthest || {};
    p.progress = { furthest_unit: f.unit || 1, furthest_item: f.item || 0, items_done: itemsDone(), last_activity_at: nowIso() };
    beacon(p);
  }
  var viewSent = false;
  function sendView() {
    if (viewSent || !CFG.ENDPOINT) return;
    viewSent = true;
    var en = {};
    Object.keys(ENTRY).forEach(function (k) { en[k] = ENTRY[k]; });
    en.type_param = URL_PART;   // 방문 기록(Visits.TypeParam)에 링크의 ?part= 값
    beacon({
      action: 'view', msg_id: uuid(), client_time: nowIso(), study_id: CFG.STUDY_ID, app_version: CFG.APP_VERSION,
      is_test: URL_TEST, visit_id: VISIT_ID, device_id: DEVICE_ID, entry: en, form_factor: deviceInfo().form_factor,
      ui_lang: uiLang(), set_id: setOf(G, DATA)
    });
  }

  function enqueue(payload) {
    S.outbox.push(payload);
    save();
    flush();
  }

  var flushing = false;
  function flush() {
    var sess = S;
    if (flushing || staleTab || !sess || !CFG.ENDPOINT || !sess.outbox || !sess.outbox.length) return Promise.resolve();
    flushing = true;
    sess.net.status = 'sending';
    if (sess.screen === 'done') render();
    var loop = function () {
      if (!sess.outbox.length) return Promise.resolve();
      var item = sess.outbox[0];
      return postJSON(item).then(function () {
        var k = sess.outbox.indexOf(item);
        if (k >= 0) sess.outbox.splice(k, 1);
        sess.sent_ids = (sess.sent_ids || []).concat([item.msg_id]).slice(-300);
        if (sess === S) save();
        return loop();
      });
    };
    return loop().then(function () {
      sess.net.status = 'ok'; sess.net.last_ok = nowIso(); sess.net.last_error = '';
    }, function (e) {
      sess.net.status = 'fail'; sess.net.last_error = String(e && e.message || e);
      sess.metrics.send_failures = (sess.metrics.send_failures || 0) + 1;
    }).then(function () {
      if (sess !== S) return;   // '새 검증 시작'으로 대체된 세션: 플래그는 이미 초기화됨
      flushing = false;
      save();
      if (S.screen === 'done') render();
    });
  }
  window.addEventListener('online', function () { flush(); });
  setInterval(function () { if (S && S.outbox && S.outbox.length && !document.hidden) flush(); }, 30000);

  // ---------------------------------------------------------------------------
  // Records
  // ---------------------------------------------------------------------------
  // 화면 언어 기록: obj.ui_langs 에 지금 언어를 (처음 보일 때만) 더한다 — 판정·세션이 어느 언어로 보였는지 (분석용)
  function noteLang(obj) {
    if (!obj) return;
    var l = uiLang();
    if (!obj.ui_langs) obj.ui_langs = [];
    if (obj.ui_langs.indexOf(l) < 0) obj.ui_langs.push(l);
  }
  // 이유 code → 한국어 원문 (저장 값). 영어 화면에서도 응답에는 한국어 label + code 를 함께 보낸다.
  function reasonLabelsKo(list, codes) {
    return pickedCodes(list, codes).map(function (c) { for (var i = 0; i < list.length; i++) if (list[i].id === c) return list[i].label; return c; });
  }
  // 응답 1건. audit_* / audit2_* 는 감사 정체(보고서의 감사 1 / 감사 2) 기준: 화면 자리 p1 = posOf(item, 1), p2 = posOf(item, 2) 의
  // 진행 상태에서 읽는다 (감사가 하나이거나 순서가 그대로면 p1 = 1, p2 = 2 → 이전과 같음). pre_audit* = 그 감사가 열리던 순간의 답.
  function buildJudgment(u, i) {
    var item = unitItems(S.order[u])[i], j = jm(item);
    var o = j.opened || {};
    var p1 = posOf(item, 1), a1 = srcAudits(item)[0];
    var rl = raterReasonList(item), al = auditReasonList(item, p1);
    var pv = physVerdict(item, j), rDis = j.r_agree === false, aDis = aAgree(j, p1) === false;
    var pre = j[RK(p1, 'pre_audit')] || {};
    var rec = {
      item_id: item.id, unit: item.unit, unit_order: u + 1, item_order: itemOrder(u, i),
      patient: item.patient, combo: item.combo, question: item.question, element: item.element, target_key: item.target_key,
      audit_mark: a1.mark, audit_category: a1.category,
      rater_verdict: item.rater.verdict, audit_corrected: a1.corrected, ai_final: item.final,
      // 질문 1 · AI 채점 (rater_verdict_agree = 판정만 비교: 동의 또는 '그대로'면 TRUE)
      rater_agree: j.r_agree === true, rater_verdict_agree: pv === item.rater.verdict,
      rater_reasons: rDis ? pickedCodes(rl, j.r_reasons) : [], rater_reasons_ko: rDis ? reasonLabelsKo(rl, j.r_reasons) : [],
      rater_other: rDis && hasOther(rl, j.r_reasons) ? String(j.r_other || '').trim() : '',
      // AI 감사 (1) 에 대한 질문 (질문 2, 순서가 바뀐 판정은 질문 3)
      audit_agree: aAgree(j, p1) === true, audit_kind: auditKind(item, p1),
      audit_reasons: aDis ? pickedCodes(al, j[AK(p1, 'reasons')]) : [], audit_reasons_ko: aDis ? reasonLabelsKo(al, j[AK(p1, 'reasons')]) : [],
      audit_other: aDis && hasOther(al, j[AK(p1, 'reasons')]) ? String(j[AK(p1, 'other')] || '').trim() : '',
      // 전문의 판정(질문 1)과 AI 최종 판정(감사 반영)의 비교 — 이전 문항의 agree / phys_verdict 와 같은 뜻
      agree: !!pv && pv === item.final, phys_verdict: pv, comment: '',
      // 감사 의견을 보기 전의 질문 1 답 (감사 의견을 본 뒤 질문 1을 바꿨는지 비교용)
      pre_audit_rater_agree: typeof pre.r_agree === 'boolean' ? pre.r_agree : null, pre_audit_phys_verdict: pre.phys_verdict || '',
      consistency_note: qaConflict(item, j, p1),
      answered_at: j.answered_at,
      item_ms: Math.round(j.active_ms + j.idle_ms), active_ms: Math.round(j.active_ms),
      ttfd_ms: j.ttfd_ms, reveal_ms: j[RK(p1, 'reveal_ms')], audit_ttfd_ms: j[AK(p1, 'ttfd_ms')], changes: j.changes, visits: j.visits,
      // 화면 언어: 마지막으로 답을 고른 때의 언어 / 이 판정 화면이 보인 언어들 (2개 = 언어를 바꿔 가며 본 판정)
      ui_lang: j.ui_lang || null, ui_langs: (j.ui_langs || []).slice(), ui_lang_mixed: (j.ui_langs || []).length > 1,
      opened: { criterion: !!o.criterion, full_answer: !!o.full_answer, basis: !!o.basis, patient: !!o.patient }
    };
    // 감사가 둘인 세트 (v4~): 질문 3 · AI 감사 2 + 층화 표본 정보 (감사 1개 세트의 응답에는 이 필드가 없음 — 이전과 같음)
    var na = nAudItem(item);
    if (na > 1 || item.stratum) {
      rec.n_audits = na;
      rec.opened.source = !!o.source;
      rec.stratum = item.stratum || '';
      rec.stratum_N = item.stratum_N == null ? null : item.stratum_N;
      rec.stratum_n = item.stratum_n == null ? null : item.stratum_n;
    }
    if (na > 1) {
      var p2 = posOf(item, 2), a2 = srcAudits(item)[1], al2 = auditReasonList(item, p2), a2Dis = aAgree(j, p2) === false;
      var pre2 = j[RK(p2, 'pre_audit')] || {}, rs2 = j[AK(p2, 'reasons')];
      rec.audit2_mark = a2.mark; rec.audit2_category = a2.category || ''; rec.audit2_corrected = a2.corrected || null;
      rec.ai_final2 = srcFinal(item, 2);
      rec.audit2_agree = aAgree(j, p2) === true; rec.audit2_kind = auditKind(item, p2);
      rec.audit2_reasons = a2Dis ? pickedCodes(al2, rs2) : [];
      rec.audit2_reasons_ko = a2Dis ? reasonLabelsKo(al2, rs2) : [];
      rec.audit2_other = a2Dis && hasOther(al2, rs2) ? String(j[AK(p2, 'other')] || '').trim() : '';
      rec.agree2 = !!pv && pv === srcFinal(item, 2);
      rec.consistency_note2 = qaConflict(item, j, p2);
      // 감사 제시 순서 ('1-2' = 감사 1 이 먼저, '2-1' = 감사 2 가 먼저) · 세션의 감사 순서 패턴
      rec.audit_order = auditOrderOf(item);
      rec.audit_pattern = S.audit_pattern === 0 || S.audit_pattern === 1 ? S.audit_pattern : null;
      // 감사 2 의견이 열리던 순간의 답: 질문 1 · (감사 1 이 먼저 보였으면) 감사 1 에 대한 답 — 감사 2 가 먼저면 감사 1 답은 null
      rec.pre_audit2_rater_agree = typeof pre2.r_agree === 'boolean' ? pre2.r_agree : null;
      rec.pre_audit2_phys_verdict = pre2.phys_verdict || '';
      rec.pre_audit2_audit_agree = p2 === 2 && typeof pre2.a_agree === 'boolean' ? pre2.a_agree : null;
      // 감사 1 의견이 열리던 순간의 감사 2 에 대한 답 (감사 2 가 먼저 보인 판정만; 그 밖 = null)
      rec.pre_audit_audit2_agree = p1 === 2 && typeof pre.a_agree === 'boolean' ? pre.a_agree : null;
      var rv2 = j[RK(p2, 'reveal_ms')], tt2 = j[AK(p2, 'ttfd_ms')];
      rec.reveal2_ms = rv2 == null ? null : rv2;
      rec.audit2_ttfd_ms = tt2 == null ? null : tt2;
    }
    return rec;
  }
  function allJudgments() {
    var out = [];
    S.order.forEach(function (k, u) {
      unitItems(k).forEach(function (it, i) { if (jComplete(it)) out.push(buildJudgment(u, i)); });
    });
    return out;
  }
  // 완료한 판정 수와 질문 1·2의 동의/비동의 수 (agree / disagree = 전문의 판정이 AI 최종 판정과 같은지)
  function counts() {
    var c = { rA: 0, rD: 0, aA: 0, aD: 0, a2A: 0, a2D: 0, agree: 0, disagree: 0, done: 0, total: totalItems() };
    (S.order || []).forEach(function (k) {
      unitItems(k).forEach(function (it) {
        var j = S.judgments[it.id];
        if (!jComplete(it, j)) return;
        c.done++;
        if (j.r_agree) c.rA++; else c.rD++;
        if (j.a_agree) c.aA++; else c.aD++;
        if (nAudItem(it) > 1) { if (aAgree(j, 2)) c.a2A++; else c.a2D++; }
        if (physVerdict(it, j) === it.final) c.agree++; else c.disagree++;
      });
    });
    return c;
  }
  function sessionSummary() {
    var m = S.metrics;
    return {
      started_at: S.started_at, finished_at: S.finished_at,
      total_active_ms: Math.round(m.active_ms), total_idle_ms: Math.round(m.idle_ms),
      total_hidden_ms: Math.round(m.hidden_ms), total_wall_ms: Math.round(m.wall_ms),
      intro_ms: Math.round(m.intro.active_ms + m.intro.idle_ms),
      final_ms: Math.round(m.final.active_ms + m.final.idle_ms),
      resumes: m.resumes, interruptions: m.interruptions || 0, send_failures: m.send_failures || 0,
      items_done: counts().done,
      // 화면 언어 이력: 시작 언어, 언어 전환 횟수, 이 세션에서 보인 언어들
      ui_lang_start: S.ui_lang_start || null,
      ui_lang_switches: S.ui_lang_switches || 0,
      ui_langs: (S.ui_langs || [S.ui_lang_start || 'ko']).slice()
    };
  }

  // ---------------------------------------------------------------------------
  // Flow control
  // ---------------------------------------------------------------------------
  var navLockUntil = 0;
  var ui = { critOpen: false };   // 화면 안에서만 쓰는 펼침 상태 (판정을 옮기면 초기화)
  function markFurthest(rank, unitNo, itemNo) {
    if (!S.furthest || rank > (S.furthest.rank || 0)) S.furthest = { rank: rank, unit: unitNo, item: itemNo };
  }
  function focusTop() {
    var h = elMain.querySelector('h1');
    try {
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      else elMain.focus({ preventScroll: true });
    } catch (_) {}
  }
  function enterStep() {
    elToast.hidden = true;
    closeDrawer();
    ui.critOpen = false;
    navLockUntil = performance.now() + NAV_LOCK_MS;
    var st = curStep();
    markFurthest(S.stepIdx + 1, st.u + 1, st.i >= 0 ? itemOrder(st.u, st.i) : 0);
    if (st.i >= 0) {
      var j = jm(curItem());
      j.visits += 1;
      if (!j.first_enter) j.first_enter = nowIso();
      noteLang(j);
    }
    T.lastInteract = performance.now();
    save();
    render();
    window.scrollTo(0, 0);
    focusTop();
  }

  var starting = false;
  function startSession() {
    if (starting) return;
    var err = draftError();
    if (err) {
      toast(err[0]);
      var tg = elMain.querySelector(err[1]);
      if (tg) {
        tg.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
        var f = tg.matches('input, button') ? tg : tg.querySelector('button:not([disabled]), input');
        if (f) try { f.focus({ preventScroll: true }); } catch (_) {}
      }
      return;
    }
    tick();
    starting = true;
    S = newState(buildEvaluator(), draft.part, draft.linked);
    S.done_parts = (draft.done_parts || []).slice();
    S.evaluator_id = draft.evaluator_id || uuid();
    S.device_id = DEVICE_ID; S.visit_id = VISIT_ID; S.entry = ENTRY;
    S.consent = { version: CFG.CONSENT_VERSION || '', at: draft.consent_at || nowIso(), inherited: !!draft.consent_inherited };
    S.session_ordinal = S.done_parts.length + 1;
    S.prev_patients = (draft.prev_patients || []).slice();
    S.outbox = (draft.pending || []).slice();   // 앞 Part 에서 아직 못 보낸 응답은 이어서 보냄
    S.metrics.intro = draft.introBucket;
    S.metrics.active_ms += draft.introBucket.active_ms;
    S.metrics.idle_ms += draft.introBucket.idle_ms;
    S.metrics.hidden_ms += draft.introBucket.hidden_ms;
    S.metrics.wall_ms += draft.introBucket.wall_ms;
    S.started_at = nowIso();
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    render();

    // 감사 순서 패턴: 서버가 제시 순서와 함께 균형 배정한 값 (백엔드 v7~). 서버가 주지 않았으면(기기 배정·이전 백엔드)
    //   제시 순서 번호의 홀짝 (순서가 균형이면 패턴도 균형). 테스트 세션(?test=1)은 ?apattern=0|1 로 고정할 수 있음 (점검용).
    var finish = function (seq, source, pattern) {
      S.seq_index = seq;
      S.seq_source = source;
      if (usesAuditOrder()) {
        var forced = S.is_test && /^[01]$/.test(String(params.get('apattern') || '')) ? Number(params.get('apattern')) : null;
        if (forced !== null) { S.audit_pattern = forced; S.audit_pattern_source = 'test'; }
        else if (pattern === 0 || pattern === 1) { S.audit_pattern = pattern; S.audit_pattern_source = 'server'; }
        else { S.audit_pattern = seq % 2; S.audit_pattern_source = 'seq'; }
      }
      S.order = partSeqs()[seq].slice();
      while (S.metrics.units.length < S.order.length) S.metrics.units.push(emptyBucket());   // 답변 안내 화면 시간 (답변 수만큼)
      buildSteps();
      S.screen = 'eval'; S.stepIdx = 0;
      starting = false;
      if (source === 'local' && CFG.ENDPOINT) {
        var sp = basePayload('gc_start');
        sp.device = S.device;
        enqueue(sp);
      }
      enterStep();
    };

    if (!CFG.ENDPOINT) { finish(randInt(partSeqs().length), 'local'); return; }

    var p = basePayload('gc_start');
    p.device = S.device;
    if (usesAuditOrder()) p.audit_patterns = 2;   // 백엔드 v7~: 감사 순서 패턴(0/1)도 제시 순서와 함께 균형 배정
    var settled = false;
    var to = setTimeout(function () {
      if (settled || unloading) return; settled = true;
      finish(randInt(partSeqs().length), 'local');
    }, START_TIMEOUT_MS);
    postJSON(p, START_TIMEOUT_MS).then(function (j) {
      if (settled) return; settled = true; clearTimeout(to);
      var seq = Number(j.seq_index), pat = j.audit_pattern === 0 || j.audit_pattern === 1 ? j.audit_pattern : null;
      if (!(seq >= 0 && seq < partSeqs().length)) { seq = randInt(partSeqs().length); pat = null; }
      S.net.status = 'ok'; S.net.last_ok = nowIso();
      finish(seq, 'server', pat);
    }).catch(function (e) {
      if (settled || unloading) return; settled = true; clearTimeout(to);
      S.net.last_error = String(e && e.message || e);
      finish(randInt(partSeqs().length), 'local');
    });
  }

  // 판정을 서버로 보냄: 처음 완료했을 때와, 이후 응답을 고쳤을 때만 (같은 내용은 다시 보내지 않음)
  function commitCurrent() {
    var st = curStep(), item = curItem();
    if (!item) return;
    var j = jm(item);
    if (!jComplete(item, j)) return;
    var sig = jSig(item, j);
    if (j.sent_sig === sig) return;
    j.answered_at = nowIso();
    j.sent_sig = sig;
    var p = basePayload('gc_judgment');
    p.judgment = buildJudgment(st.u, st.i);
    enqueue(p);
  }

  function goFinal() {
    S.screen = 'final';
    S.review = false;
    markFurthest(STEPS.length + 1, nUnits(), totalItems());
    navLockUntil = performance.now() + NAV_LOCK_MS;
    closeDrawer();
    save(); render(); window.scrollTo(0, 0); focusTop();
  }

  function goNext() {
    if (!S) { startSession(); return; }
    if (staleTab || performance.now() < navLockUntil) return;
    tick();
    if (S.screen === 'eval') {
      var item = curItem();
      if (item) {
        var j = jm(item);
        maybeReveal(item, j);
        if (!jComplete(item, j)) {
          var gap = gapInfo(item, j);
          toast(t(gap ? gap[0] : 'gc.err.q1', gap && gap[2]));
          focusGap(gap);
          return;
        }
        commitCurrent();
        if (S.review) { goFinal(); return; }
      }
      if (S.stepIdx < STEPS.length - 1) { S.stepIdx += 1; enterStep(); return; }
      goFinal();
      return;
    }
    if (S.screen === 'final') {
      var missing = END_ITEMS.filter(function (f) { return f.required && !(S.end_items[f.id] && S.end_items[f.id].value); });
      if (missing.length) {
        toast(t('gc.err.endItems'));
        var seg = elMain.querySelector('[data-field="' + missing[0].id + '"]');
        if (seg) { seg.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); var b = seg.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
        return;
      }
      var incomplete = counts();
      if (incomplete.done < incomplete.total) { toast(t('gc.err.incomplete')); return; }
      S.finished_at = nowIso();
      S.screen = 'done';
      var fp = basePayload('gc_finish');
      fp.judgments = allJudgments();
      fp.end_items = S.end_items || {};
      fp.overall_comment = String(S.overall_comment || '').trim();
      fp.session = sessionSummary();
      fp.device = S.device;
      // 완료 후에는 같은 판정을 다시 보낼 필요가 없음 (finish 가 전체를 담음)
      S.order.forEach(function (k) { unitItems(k).forEach(function (it) { var jj = S.judgments[it.id]; if (jj) jj.sent_sig = jSig(it, jj); }); });
      save(); render(); window.scrollTo(0, 0); focusTop();
      enqueue(fp);
    }
  }

  function goBack() {
    if (!S || S.screen !== 'eval' || S.stepIdx === 0 || staleTab || S.review) return;
    if (performance.now() < navLockUntil) return;
    tick();
    commitCurrent();   // 고친 판정은 [이전]으로 나가도 저장
    S.stepIdx -= 1;
    enterStep();
  }

  function editFromFinal(idx) {
    if (!S || S.screen !== 'final' || staleTab) return;
    if (!(idx >= 0 && idx < STEPS.length) || STEPS[idx].i < 0) return;
    tick();
    S.screen = 'eval'; S.stepIdx = idx; S.review = true;
    enterStep();
  }

  function decisionTime(j) { return Math.round(j.active_ms + j.idle_ms); }
  // 답을 고를 때마다: 시간·언어·이력 기록 → 저장 → 그 질문만 다시 그림 (질문 1을 처음 다 답하면 AI 감사 의견을 연다)
  function noteAnswer(j, ev) {
    j.history.push([ev, decisionTime(j)]);
    j.ui_lang = uiLang(); noteLang(j);
  }
  function setQ1(v) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item);
    if (j.r_agree === v) return;
    if (j.ttfd_ms == null) j.ttfd_ms = decisionTime(j);
    else if (j.r_agree !== null) j.changes += 1;
    noteAnswer(j, 'r:' + (v ? 'agree' : 'disagree'));
    j.r_agree = v;
    afterAnswer(item, j, 1, '[data-q1="' + (v ? '1' : '0') + '"]');
  }
  function setQ1Verdict(id) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item);
    if (j.r_agree !== false || j.r_verdict === id) return;
    if (id !== 'same' && (!verdictById(id) || id === item.rater.verdict)) return;
    if (j.r_verdict) j.changes += 1;
    noteAnswer(j, 'r:verdict:' + id);
    j.r_verdict = id;
    afterAnswer(item, j, 1, '[data-q1v="' + id + '"]');
  }
  // 감사 n 의 질문 (질문 n+1) 동의/비동의
  function setQA(n, v) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item);
    if (n < 1 || n > nAudItem(item) || !isRevealed(j, n) || aAgree(j, n) === v) return;
    var tk = AK(n, 'ttfd_ms');
    if (j[tk] == null) j[tk] = Math.max(0, decisionTime(j) - (j[RK(n, 'reveal_ms')] || 0));
    else if (aAgree(j, n) !== null) j.changes += 1;
    noteAnswer(j, (n === 1 ? 'a' : 'a' + n) + ':' + (v ? 'agree' : 'disagree'));
    j[AK(n, 'agree')] = v;
    afterAnswer(item, j, n + 1, '[data-q' + (n + 1) + '="' + (v ? '1' : '0') + '"]');
  }
  // 이유 고르기/빼기 (여러 개). '기타'를 새로 고르면 내용 칸으로 바로 이동. q = 1 (AI 채점) 또는 감사 n 의 질문 n+1
  function toggleReason(q, code) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item), n = q - 1;
    if (n > nAudItem(item)) return;
    var list = q === 1 ? raterReasonList(item) : auditReasonList(item, n), key = q === 1 ? 'r_reasons' : AK(n, 'reasons');
    if ((q === 1 ? j.r_agree : aAgree(j, n)) !== false || !list.some(function (r) { return r.id === code; })) return;
    var cur = pickedCodes(list, j[key]), at = cur.indexOf(code);
    if (at >= 0) cur.splice(at, 1); else cur.push(code);
    j[key] = pickedCodes(list, cur);
    noteAnswer(j, (q === 1 ? 'r' : n === 1 ? 'a' : 'a' + n) + ':reason:' + (at >= 0 ? '-' : '+') + code);
    afterAnswer(item, j, q, '[data-q' + q + 'r="' + code + '"]', code === 'other' && at < 0);
  }
  function afterAnswer(item, j, q, focusSel, focusOther) {
    save();
    redrawQ(q, focusSel, focusOther);
    // 감사 질문의 확인 알림은 질문 1의 답에 따라 달라짐
    if (q === 1) for (var n = 1; n <= nAudItem(item); n++) if (isRevealed(j, n)) redrawQ(n + 1);
    maybeReveal(item, j);
    renderDock();
  }
  // 앞 질문을 처음 다 답한 순간 다음 감사 의견을 연다 (한 번 열리면 계속 열림):
  //   질문 1 → ③ AI 감사(1) + 질문 2 · (감사 2 가 있으면) 질문 2 → ④ AI 감사 2 + 질문 3
  //   열기 직전의 답을 남긴다: pre_audit = 질문 1 / pre_audit2 = 질문 1·2 (감사 의견을 보기 전의 독립 답)
  function maybeReveal(item, j) {
    var opened = false;
    for (var n = 1; n <= nAudItem(item); n++) {
      if (isRevealed(j, n)) continue;
      if (!q1Done(item, j)) break;
      var ready = true;
      for (var m = 1; m < n; m++) if (!qaDone(item, j, m)) ready = false;
      if (!ready) break;
      j[RK(n, 'revealed')] = true;
      j[RK(n, 'reveal_ms')] = decisionTime(j);
      j[RK(n, 'pre_audit')] = n === 1 ? { r_agree: j.r_agree, phys_verdict: physVerdict(item, j) }
        : { r_agree: j.r_agree, phys_verdict: physVerdict(item, j), a_agree: aAgree(j, 1) };
      j.history.push([n === 1 ? 'reveal' : 'reveal' + n, j[RK(n, 'reveal_ms')]]);
      save();
      if (onItem() && curItem() === item) revealAudit(item, n);
      opened = true;
    }
    return opened;
  }
  // 화면에서 감사 n 자리(잠김)를 감사 의견 + 질문 n+1 로 바꾼다. 감사가 답변 문장을 reference 로 들었으면 ① 에도 초록 점선을 더한다.
  // 위쪽(①) 높이가 바뀌어도 방금 답한 질문이 화면의 같은 자리에 있도록 스크롤을 보정한다.
  function revealAudit(item, n) {
    n = n || 1;
    var slot = $(lockId(n));
    if (!slot) return;
    var out = DATA.outputs[S.order[curStep().u]], j = jm(item);
    var anchor = $('gcQ' + n), top0 = anchor ? anchor.getBoundingClientRect().top : 0;
    if (auditQuotes(item, n, n).length && $('gcStep1')) {
      var det = $('gcStep1').querySelector('details[data-track="full_answer"]'), wasOpen = !!(det && det.open);
      $('gcStep1').outerHTML = answerStepHTML(item, out, item.combo ? out.combinations[item.combo - 1] : null, nRevealed(item, j));
      var d2 = wasOpen && $('gcStep1').querySelector('details[data-track="full_answer"]');
      if (d2) d2.open = true;
    }
    slot.outerHTML = auditStepHTML(item, out, n) + qBoxHTML(n + 1, item, j) + (n < nAudItem(item) ? lockedAuditHTML(item, n + 1) : '');
    if (anchor) { var dy = anchor.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); }
  }
  // 아직 답하지 않은 곳: [안내 문구 key, 그 칸의 선택자, 문구 변수] (null = 다 답함)
  function gapInfo(item, j) {
    if (j.r_agree !== true && j.r_agree !== false) return ['gc.err.q1', '#gcQ1 [data-q1]'];
    if (j.r_agree === false) {
      if (!j.r_verdict) return ['gc.err.q1verdict', '#gcQ1 [data-q1v]'];
      var g1 = reasonGap(raterReasonList(item), j.r_reasons, j.r_other);
      if (g1) return g1 === 'other' ? ['gc.err.other', '#gcQ1o'] : ['gc.err.q1reason', '#gcQ1 [data-q1r]'];
    }
    var multi = nAudItem(item) > 1;
    for (var n = 1; n <= nAudItem(item); n++) {
      var q = n + 1, vars = { q: q, n: n }, v = aAgree(j, n);
      if (v === null) return [multi ? 'gc.err.qa' : 'gc.err.q2', '#gcQ' + q + ' [data-q' + q + ']', vars];
      if (v === false) {
        var g2 = reasonGap(auditReasonList(item, n), j[AK(n, 'reasons')], j[AK(n, 'other')]);
        if (g2) return g2 === 'other' ? ['gc.err.other', '#gcQ' + q + 'o'] : [multi ? 'gc.err.qareason' : 'gc.err.q2reason', '#gcQ' + q + ' [data-q' + q + 'r]', vars];
      }
    }
    return null;
  }
  function focusGap(gap) {
    var el = gap && elMain.querySelector(gap[1]);
    if (!el) return;
    var box = el.closest('.gc-qs') || el;
    box.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    try { el.focus({ preventScroll: true }); } catch (_) {}
  }
  function redrawQ(q, focusSel, focusOther) {
    var box = $('gcQ' + q);
    if (!box || !onItem()) return;
    var hadFocus = box.contains(document.activeElement);
    box.innerHTML = qSectionHTML(q, curItem(), jm(curItem()));
    var ta = focusOther && $('gcQ' + q + 'o');
    if (ta) { try { ta.focus({ preventScroll: true }); } catch (_) {} return; }
    if (hadFocus && focusSel) { var b = box.querySelector(focusSel); if (b) try { b.focus({ preventScroll: true }); } catch (_) {} }
  }


  // ---------------------------------------------------------------------------
  // Drawer (patient info)
  // ---------------------------------------------------------------------------
  var lastFocus = null;
  function openDrawer() {
    if (!S || S.screen !== 'eval' || staleTab || !S.order) return;
    tick();
    fillDrawer();
    lastFocus = document.activeElement;
    elDrawer.hidden = false; elBackdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    elLayout.inert = true; $('topbar').inert = true;
    T.drawerOpen = true;
    var it = curItem();
    if (it) jm(it).opened.patient = true;
    else S.metrics.unit_drawer_opens = (S.metrics.unit_drawer_opens || 0) + 1;
    save();
    elDrawerBody.scrollTop = 0;
    $('drawerClose').focus();
  }
  function fillDrawer() {
    var out = DATA.outputs[S.order[curStep().u]];
    elDrawerBody.innerHTML = srcNoteHTML() + patientHTML(DATA.patients[out.patient], true);
    $('drawerTitle').textContent = t('gc.drawer.titleId', { id: out.patient });
    $('drawerClose').setAttribute('aria-label', t('gc.close'));
  }
  function closeDrawer() {
    if (elDrawer.hidden) return;
    tick();
    T.drawerOpen = false;
    elDrawer.hidden = true; elBackdrop.hidden = true;
    document.body.style.overflow = '';
    elLayout.inert = false; $('topbar').inert = false;
    if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) lastFocus.focus();
    save();
  }
  elPatientBtn.addEventListener('click', openDrawer);
  $('drawerClose').addEventListener('click', closeDrawer);
  elBackdrop.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeDrawer(); return; }
    if (!elDrawer.hidden && e.key === 'Tab') {
      var f = [$('drawerClose'), elDrawerBody];
      var at = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  });

  // ---------------------------------------------------------------------------
  // Render helpers — patient record and prescriptions (same rendering as the CA site, app.js)
  // ---------------------------------------------------------------------------
  function splitUnit(v) {
    var m = String(v).match(/^([<>]?\s*-?[\d.,]+)\s*(.*)$/);
    return m ? { num: m[1].replace(/\s+/g, ''), unit: m[2] } : { num: String(v), unit: null };
  }

  // 환자 기록: 항목 이름은 화면 언어, 값(케이스 내용)은 원문 그대로 lang="ko" 로 표시 (app.js 와 같음; 문구 키는 i18n/ca.js)
  function ko(html) { return '<span lang="ko">' + html + '</span>'; }
  // 인구통계(예: '61세 남성 (아시아인)'): 영어 화면이면 정형화된 앞부분(나이·성별·흔한 인종 표기)만 번역하고
  // 나머지는 원문(lang="ko")으로 둔다. noParen: 괄호 부분(인종)을 뺀 짧은 형태.
  var ETH_KEYS = { '아시아인': 'asian', '백인': 'white', '흑인': 'black' };
  function demoHTML(s, noParen) {
    s = String(s == null ? '' : s);
    if (noParen) s = s.replace(/\s*\(.*\)$/, '');
    if (uiLang() !== 'en') return '<span lang="ko">' + esc(s) + '</span>';
    var m = s.match(/^(\d+)세\s*(남성|여성)/);
    if (!m) return '<span lang="ko">' + esc(s) + '</span>';
    var out = esc(t('ca.pt.demoAgeSex', { age: m[1], sex: t(m[2] === '남성' ? 'ca.pt.sex.m' : 'ca.pt.sex.f') }));
    var rest = s.slice(m[0].length).trim(), e = rest.match(/^\((아시아인|백인|흑인)\)$/);
    if (e) out += ' (' + esc(t('ca.pt.eth.' + ETH_KEYS[e[1]])) + ')';
    else if (rest) out += ' <span lang="ko">' + esc(rest) + '</span>';
    return out;
  }
  function dmGridHTML(rows) {
    if (!rows.length) return '<span class="muted">—</span>';
    return '<div class="cx" role="list">' + rows.map(function (r) {
      return '<div class="cx-row' + (r.pos ? ' pos' : '') + '" role="listitem"><span class="cx-k">' + esc(r.key) + '</span>' +
        '<span class="cx-v">' + esc(r.value) + '</span></div>';
    }).join('') + '</div>';
  }
  function liKo(arr) { return (arr || []).map(function (s) { return '<li lang="ko">' + esc(s) + '</li>'; }).join(''); }
  function patientHTML(p) {
    var h = [];
    h.push(
      '<section class="card">' +
        '<div class="pt-head"><span class="pt-id">' + esc(p.id) + '</span>' +
        '<span class="pt-demo">' + demoHTML(p.demographics) + '</span>' +
        '<span class="pill" lang="ko">' + esc(p.visit_type) + '</span></div>' +
        '<p class="small muted" style="margin-top:4px">' + esc(t('ca.pt.synthetic')) + '</p>' +
        '<dl class="kv" style="margin-top:12px">' +
          '<dt>' + esc(t('ca.pt.visitReason')) + '</dt><dd lang="ko">' + esc(p.visit_reason) + '</dd>' +
          '<dt>' + esc(t('ca.pt.dxHistory')) + '</dt><dd lang="ko">' + esc(p.diagnosis_history) + '</dd>' +
          '<dt>' + esc(t('ca.pt.symptoms')) + '</dt><dd><ul class="clean">' + liKo(p.symptoms) + '</ul></dd>' +
        '</dl>' +
      '</section>'
    );

    var hl = function (x) { return /\((No)\)|:\s*Normal|Category:\s*Normal/i.test(x) ? '' : ' hl'; };
    // 당뇨 관련 동반질환: 임상 화면처럼 '항목: 값' (assets/clinical.js — 데이터의 코드 문자열은 그대로 두고 표시만 바꿈)
    var cx = T2D.clinical.comorbidities(p);
    var tags = function (arr, highlight) {
      return '<div class="tags">' + arr.map(function (x) {
        return '<span class="tag' + (highlight ? hl(x) : '') + '" lang="ko">' + esc(x) + '</span>';
      }).join('') + '</div>';
    };
    h.push(
      '<section class="card">' +
        '<h3 class="section-title">' + esc(t('ca.pt.history')) + '</h3>' +
        '<p class="cx-title">' + esc(t('ca.pt.dmComorb')) + '</p>' + dmGridHTML(cx.dm) +
        '<dl class="kv" style="margin-top:14px">' +
          '<dt>' + esc(t('ca.pt.otherConditions')) + '</dt><dd>' + (cx.other.length ? tags(cx.other, false) : '<span class="muted">—</span>') + '</dd>' +
          '<dt>' + esc(t('ca.pt.family')) + '</dt><dd lang="ko">' + esc(p.history.family) + '</dd>' +
          '<dt>' + esc(t('ca.pt.social')) + '</dt><dd><ul class="clean">' + liKo(p.history.social) + '</ul></dd>' +
        '</dl>' +
      '</section>'
    );

    h.push(
      '<section class="card">' +
        '<h3 class="section-title">' + esc(t('ca.pt.meds')) + '</h3>' +
        '<ul class="clean">' + liKo(p.medications) + '</ul>' +
      '</section>'
    );

    var th = function (k) { return '<span class="lg">' + esc(t('ca.pt.m' + k)) + '</span><span class="sm">-' + k + 'm</span>'; };
    var head = '<tr><th class="name">' + esc(t('ca.pt.labItem')) + '</th><th>' + th(12) + '</th><th>' + th(9) + '</th><th>' +
      th(6) + '</th><th>' + th(3) + '</th><th class="now">' + esc(t('ca.pt.now')) + '</th></tr>';
    var rows = [], lastGroup = null;
    T2D.clinical.orderLabs(p.labs).forEach(function (lab) {   // 신체 계측·혈압이 맨 위, 그다음 혈액 검사
      if (lab.group !== lastGroup) {
        rows.push('<tr class="grp"><td colspan="6" lang="ko">' + esc(lab.group) + '</td></tr>');
        lastGroup = lab.group;
      }
      var parts = lab.values.map(splitUnit);
      var units = parts.map(function (x) { return x.unit; });
      var same = units.every(function (u) { return u === units[0]; }) && units[0] != null;
      var cells = parts.map(function (x, i) {
        var val = same ? x.num : lab.values[i];
        return '<td' + (i === parts.length - 1 ? ' class="now"' : '') + ' lang="ko">' + esc(val) + '</td>';
      }).join('');
      rows.push('<tr><td class="name" lang="ko">' + esc(lab.name) + (same && units[0] ? '<small>' + esc(units[0]) + '</small>' : '') + '</td>' + cells + '</tr>');
    });
    h.push(
      '<section class="card">' +
        '<h3 class="section-title">' + esc(t('ca.pt.labs')) + '</h3>' +
        '<div class="lab-wrap"><table class="lab-table"><thead>' + head + '</thead><tbody>' + rows.join('') + '</tbody></table></div>' +
        '<p class="lab-caption">' + t('ca.pt.labCaptionHtml') + '</p>' +
        '<h3 class="section-title" style="margin-top:14px">' + esc(t('ca.pt.extraTests')) + '</h3>' +
        '<ul class="clean">' + liKo(p.extra_tests) + '</ul>' +
      '</section>'
    );

    h.push(
      '<section class="card">' +
        '<h3 class="section-title">' + esc(t('ca.pt.factors')) + '</h3>' +
        '<p class="small" style="font-weight:700;color:var(--navy)">' + esc(t('ca.pt.adherence')) + '</p>' +
        '<ul class="clean" style="margin-top:4px">' + liKo(p.adherence) + '</ul>' +
        '<p class="small" style="font-weight:700;color:var(--navy);margin-top:12px">' + esc(t('ca.pt.economics')) + '</p>' +
        '<p style="margin-top:4px" lang="ko">' + esc(p.economics) + '</p>' +
      '</section>'
    );
    return h.join('');
  }

  var DECISION_CLASS = { '신규': 'new', '유지': 'keep', '중단': 'stop', '감량': 'reduce' };
  // 처방 결정(신규·유지·중단·감량)과 급여 여부는 정해진 값 → 화면 언어로. 그 밖의 값은 원문 그대로
  function decisionHTML(d) { var c = DECISION_CLASS[d]; return c ? esc(t('ca.rx.decision.' + c)) : ko(esc(d)); }
  function coverageHTML(r) { return r === '급여' ? esc(t('ca.rx.cov')) : r === '비급여' ? esc(t('ca.rx.nocov')) : ko(esc(r)); }
  // 용량 · 횟수: 빈 값이나 '-'(예: 중단 약제에 용량을 적지 않은 답변)는 줄에서 빼고, 둘 다 없으면 줄 자체를 생략
  function rxDoseHTML(rx) {
    var parts = [rx.dose, rx.frequency].map(function (v) { return String(v == null ? '' : v).trim(); })
      .filter(function (v) { return v && !/^[-–—]+$/.test(v); });
    return parts.length ? '<div class="rx-dose" lang="ko">' + parts.map(esc).join(' · ') + '</div>' : '';
  }
  function rxHTML(rx) {
    var cls = DECISION_CLASS[rx.decision] || 'keep';
    var cov = rx.reimbursement === '급여' ? 'cov' : 'nocov';
    return '<div class="rx' + (cls === 'stop' ? ' stopped' : '') + '">' +
      '<div class="rx-top"><span class="badge ' + cls + '">' + decisionHTML(rx.decision) + '</span>' +
      '<span class="rx-drug" lang="ko">' + esc(rx.drug) + '</span><span class="rx-class" lang="ko">' + esc(rx.class) + '</span></div>' +
      rxDoseHTML(rx) +
      '<dl class="rx-meta">' +
        '<dt>' + esc(t('ca.rx.titration')) + '</dt><dd lang="ko">' + esc(rx.titration || '—') + '</dd>' +
        '<dt>' + esc(t('ca.rx.coverage')) + '</dt><dd><span class="badge ' + cov + '">' + coverageHTML(rx.reimbursement) + '</span> ' +
          t('ca.rx.perMonthHtml', { cost: fmtCost(rx.monthly_cost_krw) }) + '</dd>' +
        (rx.alternatives ? '<dt>' + esc(t('ca.rx.alternatives')) + '</dt><dd lang="ko">' + esc(rx.alternatives) + '</dd>' : '') +
      '</dl></div>';
  }
  function rxListHTML(list) { return '<div class="rx-list">' + list.map(rxHTML).join('') + '</div>'; }
  // 조합은 AI가 붙인 이름 대신 '조합 N' + 약물 구성으로 표시 (CA 와 같음)
  function drugChipsHTML(cb) {
    return '<div class="cc-drugs">' + cb.prescription.map(function (rx) {
      var cls = DECISION_CLASS[rx.decision] || 'keep';
      return '<span class="drug ' + cls + '"><b lang="ko">' + esc(rx.drug) + '</b><em>' + decisionHTML(rx.decision) + '</em></span>';
    }).join('') + '</div>';
  }

  // ---------------------------------------------------------------------------
  // Render helpers — GC
  // ---------------------------------------------------------------------------
  function vdHTML(id, extra) {
    return '<span class="vd v-' + esc(id) + (extra ? ' ' + extra : '') + '">' + esc(vLabel(id)) +
      (extra && extra.indexOf('struck') >= 0 ? '<span class="sr-only">' + esc(t('gc.vd.struckSr')) + '</span>' : '') + '</span>';
  }
  // AI 감사 표시: ✓ = 문제 없음 / △ = 미세한 오류(판정은 맞고 사유·인용에 작은 오류) / ✗ = 중대한 오류(판정이 틀렸다고 보고 바로잡음) (문구: gc.instrument.mark.*)
  var MARK = { ok: { sym: '✓', key: 'ok' }, minor: { sym: '△', key: 'minor' }, major: { sym: '✗', key: 'major' } };
  function markOf(mark) { return MARK[mark] || MARK.minor; }
  function markLabel(mark) { return t('gc.instrument.mark.' + markOf(mark).key + '.label'); }
  function markMeaning(mark) { return t('gc.instrument.mark.' + markOf(mark).key + '.meaning'); }
  function mkHTML(mark) {
    var m = markOf(mark);
    return '<span class="mk ' + m.key + '"><span aria-hidden="true">' + m.sym + '</span> ' + esc(markLabel(mark)) + '</span>';
  }
  // AI 감사가 판정을 바꿨는지 (✗ 의 보정 판정이 AI 채점 판정과 다름) — ③·④ 의 '보정 전 → 보정 후'
  function changedByAudit(item, n) { var a = auditOf(item, n); return !!a.corrected && a.corrected !== item.rater.verdict; }
  function answerParts(out, combo, q) {
    if (!combo) {
      var p1 = out.phase_1 || {};
      if (q === '1.1') { var a1 = p1['1.1'] || {}; return { callout: a1.referral ? { label: t('gc.ans.referral'), text: a1.referral } : null, text: a1.answer || '' }; }
      return { callout: null, text: typeof p1[q] === 'string' ? p1[q] : '' };
    }
    var a = out.combinations[combo - 1].answers[q];
    if (a && typeof a === 'object') return { callout: a.next_visit ? { label: t('gc.ans.nextVisit'), text: a.next_visit } : null, text: a.answer || '' };
    return { callout: null, text: a == null ? '' : String(a) };
  }
  function partsContain(ap, q) { return ap.text.indexOf(q) >= 0 || (ap.callout && ap.callout.text.indexOf(q) >= 0); }
  // AI 채점 인용문이 답변 어디에 있는지: 'here'(이 판정의 답) / 다른 답 번호 / ''(찾지 못함)
  function findQuote(out, item, q) {
    q = String(q || '').trim();
    if (q.length < 2) return '';
    if (partsContain(answerParts(out, item.combo, item.question), q)) return 'here';
    var qs = item.combo ? ALL_Q : ['1.1', '1.2'];
    for (var i = 0; i < qs.length; i++) {
      if (qs[i] !== item.question && partsContain(answerParts(out, item.combo, qs[i]), q)) return qs[i];
    }
    return '';
  }
  // AI 감사 근거 인용문의 위치: findQuote 와 같고, 이 조합에 없으면 다른 조합에서 찾는다 → { combo, q } (못 찾으면 null)
  function findQuoteAnyCombo(out, item, q) {
    var loc = findQuote(out, item, q);
    if (loc) return { combo: item.combo, q: loc };
    if (!item.combo) return null;
    q = String(q || '').trim();
    if (q.length < 4) return null;
    for (var c = 1; c <= out.combinations.length; c++) {
      if (c === item.combo) continue;
      for (var i = 0; i < ALL_Q.length; i++) {
        if (partsContain(answerParts(out, c, ALL_Q[i]), q)) return { combo: c, q: ALL_Q[i] };
      }
    }
    return null;
  }
  function parseEvidence(e) {
    var m = String(e).match(/^([^“]*?)\s*:\s*“([\s\S]*)”\s*$/);
    return m ? { label: m[1], quote: m[2] } : { label: '', quote: '' };
  }
  // 감사 n 의 근거(reference) 목록 [{label, quote, nf}] — v4~ 는 a.refs, 이전 세트는 a.evidence 문자열을 나눔
  function auditRefs(a) {
    if (a && Array.isArray(a.refs)) return a.refs;
    return ((a && a.evidence) || []).map(function (e) { var p = parseEvidence(e); return p.quote ? p : { label: '', quote: '', text: e }; });
  }
  // 감사 from..to 가 근거로 든 인용문 (답변 문장 표시용)
  function auditQuotes(item, from, to) {
    var out = [];
    for (var n = from; n <= to; n++) auditRefs(auditOf(item, n)).forEach(function (x) { if (x.quote) out.push(x.quote); });
    return out;
  }
  // 답변 문장 중 AI 채점 인용(r)·AI 감사 근거(a)와 글자 그대로 일치하는 부분을 표시
  function markHTML(text, rq, aq) {
    text = String(text || '');
    var n = text.length;
    if (!n) return '';
    var fr = [], fa = [];
    var paint = function (qs, arr) {
      (qs || []).forEach(function (q) {
        q = String(q || '').trim();
        if (q.length < 4) return;
        var from = 0, k;
        while ((k = text.indexOf(q, from)) >= 0) { for (var x = k; x < k + q.length; x++) arr[x] = 1; from = k + q.length; }
      });
    };
    paint(rq, fr); paint(aq, fa);
    var wrap = function (c, s) {
      if (!s) return '';
      if (!c) return esc(s);
      return '<mark class="gc-hl ' + (c === 'ra' ? 'r a' : c) + '">' + esc(s) + '</mark>';
    };
    var html = '', cur = '', buf = '';
    for (var i = 0; i < n; i++) {
      var cls = (fr[i] ? 'r' : '') + (fa[i] ? 'a' : '');
      if (cls !== cur) { html += wrap(cur, buf); buf = ''; cur = cls; }
      buf += text.charAt(i);
    }
    return html + wrap(cur, buf);
  }
  function hasMark(ap, qs) {
    return (qs || []).some(function (q) { q = String(q || '').trim(); return q.length >= 4 && partsContain(ap, q); });
  }
  // 답변 본문(케이스 내용)은 lang="ko"; 라벨('다음 방문' 등)만 화면 언어
  function answerBodyHTML(ap, rq, aq) {
    return (ap.callout ? '<span class="callout"><small>' + esc(ap.callout.label) + '</small><span lang="ko">' + markHTML(ap.callout.text, rq, aq) + '</span></span>' : '') +
      (ap.text ? '<p lang="ko">' + markHTML(ap.text, rq, aq) + '</p>' : '<p><span class="muted">' + esc(t('gc.ans.none')) + '</span></p>');
  }

  // ---- 판정 화면: 채점 항목(맥락) → ① CDSS 답변 → ② AI 채점 → 질문 1 → ③ AI 감사 의견(질문 1 뒤에 열림) → 질문 2 ----
  // 문장 안의 작은 단계 번호 배지 (①–④ 글자 대신: 글꼴과 관계없이 단계 머리의 번호와 같은 모양)
  function nbHTML(n) { return '<span class="gc-nb">' + n + '</span>'; }
  // 판정 화면을 읽는 순서 (시작 화면·답변 안내 화면에서 같은 모양으로 보여 줌): ① → ② → 질문 1 → ③ → 질문 2 (감사 2: → ④ → 질문 3)
  function readOrderHTML() {
    var multi = multiAud(), keys = ['1', '2', 'q1', '3', 'q2'].concat(multi ? ['4', 'q3'] : []);
    return '<ol class="gc-order' + (multi ? ' n7' : '') + '" aria-label="' + esc(t('gc.order.aria')) + '">' + keys.map(function (k) {
      var q = k.charAt(0) === 'q';
      var label = (multi && (k === '3' || k === '4')) ? t('gc.order.audN', { n: Number(k) - 2 }) : t('gc.order.' + k);
      return '<li' + (q ? ' class="q"' : '') + '>' + (q ? '' : '<span class="gc-step-no" aria-hidden="true">' + k + '</span>') + esc(label) + '</li>';
    }).join('') + '</ol>';
  }
  // 단계 머리: 번호 배지 + 제목(h2) + 오른쪽 요약 칩. 스크린리더에는 'N단계.' 가 앞에 읽힘
  function stepHeadHTML(n, title, sub, aside) {
    return '<header class="gc-step-head">' +
      '<span class="gc-step-no" aria-hidden="true">' + n + '</span>' +
      '<div class="gc-step-tt"><h2 class="gc-step-title" id="gcS' + n + 'h"><span class="sr-only">' + esc(t('gc.step.sr', { n: n })) + '</span>' + title + '</h2>' +
        (sub ? '<p class="gc-step-sub">' + sub + '</p>' : '') + '</div>' +
      (aside ? '<div class="gc-step-aside">' + aside + '</div>' : '') +
    '</header>';
  }
  function stepHTML(n, cls, inner) {
    return '<li class="gc-step gc-s' + n + '" id="gcStep' + n + '" data-step="' + n + '">' +
      '<section class="card ' + cls + '" aria-labelledby="gcS' + n + 'h">' + inner + '</section></li>';
  }
  // 인용문 위치 안내: 'here' → ① 답변에 표시 / 같은 조합의 다른 답(① 아래 '인용된 다른 답'에 함께 표시) / 찾지 못함
  function locNote(loc) {
    return loc === 'here' ? t('gc.loc.hereHtml', { nb: nbHTML(1) })
      : loc ? t('gc.loc.otherHtml', { q: esc(loc), nb: nbHTML(1) }) : esc(t('gc.loc.miss'));
  }
  // ②·③이 인용한 문장이 이 판정의 답이 아닌 같은 조합(또는 Phase 1)의 다른 답에 있으면 그 답 번호들 (답 순서대로)
  // → ① 에서 바로 보여 준다 (전체 답변 펼침에서 찾지 않아도 되게)
  //    반환: { qs: ['5.4', …], r: AI 채점 인용이 있음, a: AI 감사 근거가 있음 }
  function citedOtherQs(out, item, rq, aq) {
    var hit = {}, by = { r: false, a: false };
    [['r', rq], ['a', aq]].forEach(function (src) {
      (src[1] || []).forEach(function (q) {
        var loc = findQuote(out, item, q);
        if (loc && loc !== 'here') { hit[loc] = 1; by[src[0]] = true; }
      });
    });
    return { qs: (item.combo ? ALL_Q : ['1.1', '1.2']).filter(function (q) { return hit[q]; }), r: by.r, a: by.a };
  }
  // 데이터의 'Rater' 는 화면 용어 'AI 채점' 으로 (화면 어디에도 Rater 라는 말이 없음). 케이스 내용(한국어) 안의 치환이다.
  // 사유·감사 의견이 채점표의 내부 필드 이름을 쓸 때(guideline_text = 항목의 가이드라인 출처 원문, guideline_quote = AI 채점이
  // 가이드라인으로 단 인용, deduct_if = 감점 기준)도 화면 말로 바꾼다. 모두 받침으로 끝나므로 바로 뒤 조사를 맞춘다
  // (를→을, 가→이, 는→은, 와→과, 로→으로). 저장 값·데이터는 그대로다.
  var FIELD_TERMS = { guideline_text: '가이드라인 원문', guideline_quote: '가이드라인 인용', deduct_if: '감점 기준' };
  var AFTER_CONSONANT = { '를': '을', '가': '이', '는': '은', '와': '과', '로': '으로' };
  function screenTerms(s) {
    return String(s == null ? '' : s).replace(/Rater(는|가)?/g, function (_, p) {
      return 'AI 채점' + (p === '는' ? '은' : p === '가' ? '이' : '');
    }).replace(/(guideline_text(?: 원문)?|guideline_quote|deduct_if)(를|가|는|와|로)?/g, function (_, f, p) {
      return FIELD_TERMS[f.split(' ')[0]] + (p ? AFTER_CONSONANT[p] : '');
    });
  }
  // 고정 용어(채점 감점 유형 · 감사 오류 유형 '… · …')의 영어 화면 문구. 저장 값(payload audit_category 등)은 한국어 그대로이고,
  // 모르는 용어가 하나라도 있으면 null → 원문(한국어, lang="ko")을 그대로 보여 준다 (새 세트에 새 용어가 들어와도 깨지지 않게).
  var TERM_KEYS = {
    '다루지 않음': 'notAddressed', '틀린 권고': 'wrongRec',
    '답변 내용 오독': 'misread', '환자 사실 오류': 'patientFact', '인용 불일치': 'quoteMismatch',
    '항목 적용 오류': 'misapplied', '사유 부족': 'thinReason', '충족 여부': 'aspectVerdict', '인용과 사유': 'aspectQuotes',
    '결정을 미룸': 'deferred'
  };
  function trTerm(s) {
    s = String(s == null ? '' : s).trim();
    if (uiLang() !== 'en' || !s) return null;
    var parts = s.split(/\s*·\s*/), out = [];
    for (var i = 0; i < parts.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(TERM_KEYS, parts[i])) return null;
      out.push(t('gc.term.' + TERM_KEYS[parts[i]]));
    }
    return out.join(' · ');
  }
  // 감사 근거 출처 표시('CDSS 답변 조합 1, 2.2', '환자 기록 병력', '채점 항목 Q2.2-04 감점 기준', '가이드라인 …')의 영어 화면 문구 (모르면 null)
  var REC_KEYS = { '병력': 'history', '검사 수치': 'labs', '인구통계': 'demo' };
  function trEvidenceLabel(s) {
    s = String(s == null ? '' : s).trim();
    if (uiLang() !== 'en' || !s) return null;
    var m;
    if ((m = s.match(/^CDSS 답변 조합 (\d+),? ?처방$/))) return t('gc.term.evRx', { c: m[1] });
    if ((m = s.match(/^CDSS 답변 조합 (\d+),? ?(\d+(?:\.\d+)?)$/))) return t('gc.term.evAns', { c: m[1], q: m[2] });
    if ((m = s.match(/^CDSS 답변,? ?(\d+(?:\.\d+)?)$/))) return t('gc.term.evAnsP1', { q: m[1] });
    if ((m = s.match(/^환자 기록 (병력|검사 수치|인구통계)$/))) return t('gc.term.evRecord', { what: t('gc.term.rec.' + REC_KEYS[m[1]]) });
    if ((m = s.match(/^채점 항목 (감점|지침) 기준$/))) return t('gc.term.evElemNoId', { kind: t(m[1] === '감점' ? 'gc.term.crit.deduct' : 'gc.term.crit.guide') });
    if ((m = s.match(/^채점 항목 (\S+) (감점|지침) 기준$/))) return t('gc.term.evElem', { id: m[1], kind: t(m[2] === '감점' ? 'gc.term.crit.deduct' : 'gc.term.crit.guide') });
    if ((m = s.match(/^가이드라인 ([\x20-\x7E]+)$/))) return t('gc.term.evGuide', { ref: m[1] });
    return null;
  }
  // '오류 유형 · 값' 줄: 값을 번역할 수 있으면 화면 언어로, 아니면 원문(lang="ko")
  function catHTML(labelKey, value) {
    var en = trTerm(value);
    return en !== null
      ? '<p class="gc-cat"><span>' + esc(t(labelKey)) + '</span>' + esc(en) + '</p>'
      : '<p class="gc-cat" lang="ko"><span lang="' + uiLang() + '">' + esc(t(labelKey)) + '</span>' + esc(screenTerms(value)) + '</p>';
  }

  // 채점 항목의 가이드라인 출처 (v4~): 출처 이름은 늘 보이고, 원문은 접힘 ('원문 보기')
  function sourceHTML(item) {
    var sc = item.source;
    if (!sc || !sc.label) return '';
    var koLbl = /[가-힣]/.test(sc.label);
    return '<div class="gc-src">' +
      '<h2 class="gc-crit-k">' + esc(t('gc.elem.source')) + '</h2>' +
      '<p class="gc-src-l" lang="' + (koLbl ? 'ko' : 'en') + '">' + esc(sc.label) + '</p>' +
      (sc.quote ? '<details class="gc-src-q" data-track="source"><summary>' + esc(t('gc.elem.sourceQuote')) + '</summary>' +
        '<blockquote lang="' + (/[가-힣]/.test(sc.quote) ? 'ko' : 'en') + '">' + esc(sc.quote) + '</blockquote></details>' : '') +
    '</div>';
  }
  // 채점 항목 (맥락): 요소 ID·제목, 감점 기준(접힘), (v4~) 가이드라인 출처. 판정 이름의 뜻은 비동의 버튼에 있음
  function elementCardHTML(item) {
    return '<section class="card gc-elem" aria-labelledby="gcTitle">' +
      '<div class="gc-elem-top"><span class="gc-elem-id">' + esc(item.element) + '</span><span class="gc-elem-k">' + esc(t('gc.elem.k')) + '</span></div>' +
      '<h1 class="gc-title" id="gcTitle" lang="ko">' + esc(item.title) + '</h1>' +
      '<div class="gc-crit">' +
        '<h2 class="gc-crit-k">' + esc(t('gc.elem.crit')) + '</h2>' +
        '<div class="gc-clamp' + (ui.critOpen ? ' open' : '') + '" id="gcCrit" lang="ko">' + esc(item.criterion) + '</div>' +
        '<button type="button" class="gc-more-btn" data-act="crit" aria-expanded="' + ui.critOpen + '" aria-controls="gcCrit">' +
          esc(t(ui.critOpen ? 'gc.elem.less' : 'gc.elem.more')) + '</button>' +
      '</div>' +
      sourceHTML(item) +
      srcNoteHTML() +
    '</section>';
  }
  function fullAnswerHTML(item, out, cb, rq, aq) {
    var row = function (q) {
      var cur = q === item.question;
      return '<div class="gc-full-row' + (cur ? ' cur' : '') + '"><div class="gc-full-q"><b>' + esc(q) + '</b> ' + esc(qLabel(q)) +
        (cur ? ' <span class="pill orange">' + esc(t('gc.full.this')) + '</span>' : '') + '</div>' +
        answerBodyHTML(answerParts(out, item.combo, q), rq, aq) + '</div>';
    };
    if (!cb) return '<div class="gc-full"><h3 class="mini">' + esc(phaseName(1)) + '</h3>' + ['1.1', '1.2'].map(row).join('') + '</div>';
    return '<div class="gc-full"><h3 class="mini">' + esc(t('gc.full.rx', { n: item.combo })) + '</h3>' + rxListHTML(cb.prescription) +
      PHASE_GROUPS.map(function (g) { return '<h3 class="mini">' + esc(phaseName(g[0])) + '</h3>' + g[1].map(row).join(''); }).join('') + '</div>';
  }
  // ① CDSS 답변: 이 조합의 이 답 (AI 채점 인용 = 노란 표시, AI 감사 근거 = 초록 점선 — 열린 감사 의견의 것만)
  //    + ②·③이 인용한 문장이 같은 조합의 다른 답에 있으면 그 답도 바로 아래에 (표시한 채로)
  //    auditOpen = 열린 감사 수 (true = 1; 이전 호출과 같음)
  function answerStepHTML(item, out, cb, auditOpen) {
    var nOpen = auditOpen === true ? 1 : (Number(auditOpen) || 0);
    var rq = item.rater.quotes.concat(raterRefQuotes(item)), aq = nOpen ? auditQuotes(item, 1, nOpen) : [];
    var ap = answerParts(out, item.combo, item.question);
    var co = citedOtherQs(out, item, rq, aq), others = co.qs;
    var oParts = others.map(function (q) { return answerParts(out, item.combo, q); });
    var hasR = hasMark(ap, rq) || oParts.some(function (p) { return hasMark(p, rq); });
    var hasA = hasMark(ap, aq) || oParts.some(function (p) { return hasMark(p, aq); });
    var where = t('gc.ans.where', { loc: comboName(item.combo), q: item.question, label: qLabel(item.question) });
    var citedK = t(co.r && co.a ? 'gc.ans.citedBoth' : co.r ? 'gc.ans.citedR' : 'gc.ans.citedA');
    var cited = others.length ? '<div class="gc-cited"><h3 class="mini">' + esc(citedK) + '</h3>' +
      others.map(function (q, i) {
        return '<div class="gc-cited-row" data-q="' + esc(q) + '"><div class="gc-full-q"><b>' + esc(t('gc.q', { q: q })) + '</b> ' + esc(qLabel(q)) + '</div>' +
          answerBodyHTML(oParts[i], rq, aq) + '</div>';
      }).join('') + '</div>' : '';
    return stepHTML(1, 'gc-answer', stepHeadHTML(1, esc(t('gc.ans.title')), esc(where)) +
      // 채점표의 질문은 응답자에게 묻는 말이 아니라 인용임을 분명히 (응답자에게 묻는 것은 질문 1·2뿐)
      (item.question_text ? '<p class="gc-qtext"><span class="gc-qtext-k">' + esc(t('gc.ans.qtextK')) + '</span>' +
        esc(t('gc.ans.quote', { q: '\u0000' })).split('\u0000').join('<span lang="ko">' + esc(item.question_text) + '</span>') + '</p>' : '') +
      (cb ? drugChipsHTML(cb) : '') +
      '<div class="gc-ans-body">' + answerBodyHTML(ap, rq, aq) + '</div>' +
      cited +
      ((hasR || hasA) ? '<p class="gc-hl-legend">' +
        (hasR ? '<span><mark class="gc-hl r">' + esc(t('gc.ans.legendR')) + '</mark> ' + t('gc.ans.legendRTextHtml', { nb: nbHTML(2) }) + '</span>' : '') +
        (hasA ? '<span><mark class="gc-hl a">' + esc(t('gc.ans.legendA')) + '</mark> ' +
          t('gc.ans.legendATextHtml', { nb: nOpen > 1 ? nbHTML(3) + nbHTML(4) : nbHTML(3) }) + '</span>' : '') + '</p>' : '') +
      '<details class="gc-more" data-track="full_answer"><summary>' + esc(t(cb ? 'gc.ans.moreCombo' : 'gc.ans.moreP1')) + '</summary>' +
        fullAnswerHTML(item, out, cb, rq, aq) + '</details>');
  }
  // reference 1건: 출처(화면 언어로 옮길 수 있으면 옮김) + 인용문 + (CDSS 답변 문장이면) 답변 어디에 있는지
  //   nf = 보고서의 자동 대조에서 원문을 찾지 못한 인용 (보고서 표시 그대로 알림)
  function refItemHTML(x, item, out) {
    if (!x.quote) return '<li lang="ko">' + esc(screenTerms(x.text || x.label || '')) + '</li>';
    var loc = out ? findQuoteAnyCombo(out, item, x.quote) : null;
    var other = !!loc && loc.combo !== item.combo;
    var note = !loc ? '' : other ? esc(t('gc.loc.otherCombo', { c: loc.combo, q: loc.q, cur: item.combo })) : locNote(loc.q);
    var lblEn = x.label ? trEvidenceLabel(x.label) : null;
    var lbl = !x.label ? '' : lblEn !== null ? '<span class="ev-src">' + esc(lblEn) + '</span>'
      : '<span class="ev-src" lang="ko">' + esc(screenTerms(x.label)) + '</span>';
    return '<li>' + lbl + '<q lang="ko">' + esc(x.quote) + '</q>' +
      (note ? '<span class="qloc' + (other ? ' other' : '') + '">' + note + '</span>' : '') +
      (x.nf ? '<span class="qloc miss">' + esc(t('gc.ref.nf')) + '</span>' : '') + '</li>';
  }
  function refsListHTML(refs, item, out, cls) {
    return '<ul class="gc-evidence gc-refs' + (cls ? ' ' + cls : '') + '">' + refs.map(function (x) { return refItemHTML(x, item, out); }).join('') + '</ul>';
  }
  // AI 채점의 reference 중 CDSS 답변 문장 (① 에 노란 표시를 함께)
  function raterRefQuotes(item) {
    return (item.rater.refs || []).filter(function (x) { return /^CDSS 답변/.test(x.label || ''); }).map(function (x) { return x.quote; });
  }
  // ② AI 채점: 판정 + 감점 유형 + 사유(본문) + 인용 (+ v4~: reference)
  function raterStepHTML(item, out) {
    var r = item.rater, crit = vStyle() === 'criterion';
    var why = t(r.verdict === 'deducted' ? (crit ? 'gc.rater.whyDeductedC' : 'gc.rater.whyDeducted')
      : r.verdict === 'met' ? (crit ? 'gc.rater.whyMetC' : 'gc.rater.whyMet') : 'gc.rater.whyOther');
    var quotes = r.quotes.length ? '<ul class="gc-quotes">' + r.quotes.map(function (q) {
      var loc = findQuote(out, item, q);
      return '<li><q lang="ko">' + esc(q) + '</q><span class="qloc' + (loc ? '' : ' miss') + '">' + locNote(loc) + '</span></li>';
    }).join('') + '</ul>' : '<p class="small muted">' + esc(t('gc.rater.noQuotes')) + '</p>';
    return stepHTML(2, 'gc-rater', stepHeadHTML(2, esc(t('gc.rater.title', { why: why })), '', vdHTML(r.verdict)) +
      (r.verdict === 'deducted' && r.type ? catHTML('gc.rater.type', r.type) : '') +
      '<h3 class="mini">' + esc(t('gc.rater.reason')) + '</h3><p class="gc-why" lang="ko">' + esc(screenTerms(r.reason) || '—') + '</p>' +
      '<h3 class="mini">' + esc(t('gc.rater.quotes')) + '</h3>' + quotes +
      (Array.isArray(r.refs) ? '<h3 class="mini">' + esc(t('gc.ref.title')) + '</h3>' +
        (r.refs.length ? refsListHTML(r.refs, item, out, 'r') : '<p class="small muted">' + esc(t('gc.ref.none')) + '</p>') : ''));
  }
  // ③ (감사 2 는 ④) AI 감사 의견: 표시의 뜻(쉬운 말) + (✗ 판정 보정이면) 보정 전 → 보정 후 + 의견 + 오류 유형 + 근거(reference)
  function auditStepHTML(item, out, n) {
    n = n || 1;
    var a = auditOf(item, n), k = markOf(a.mark).key, changed = changedByAudit(item, n), refs = auditRefs(a), v4 = Array.isArray(a.refs);
    var meaning = (a.mark === 'major' && !changed) ? t('gc.instrument.mark.majorKept') : markMeaning(a.mark);
    var ev = refs.length ? '<h3 class="mini">' + esc(t(v4 ? 'gc.ref.title' : 'gc.audit.evidence')) + '</h3>' + refsListHTML(refs, item, out)
      : v4 ? '<h3 class="mini">' + esc(t('gc.ref.title')) + '</h3><p class="small muted">' + esc(t('gc.ref.none')) + '</p>' : '';
    var ba = changed ? '<div class="gc-ba" role="group" aria-label="' + esc(t('gc.audit.baAria')) + '">' +
        '<div class="gc-ba-from"><small>' + esc(t('gc.audit.from')) + '</small>' + vdHTML(item.rater.verdict, 'struck') + '</div>' +
        '<span class="gc-ba-arrow" aria-hidden="true">→</span>' +
        '<div class="gc-ba-to"><small>' + esc(t('gc.audit.to')) + '</small>' + vdHTML(finalOf(item, n), 'big') + '</div>' +
      '</div>' : '';
    var expl = screenTerms(a.explanation).trim();
    return stepHTML(n + 2, 'gc-audit ' + k, stepHeadHTML(n + 2, esc(auditTitle(n)), '', mkHTML(a.mark)) +
      '<p class="gc-mark-mean">' + esc(meaning) + '</p>' + ba +
      (expl ? '<p class="gc-why" lang="ko">' + esc(expl) + '</p>' : (k === 'ok' ? '' : '<p class="gc-why">—</p>')) +
      (a.category ? catHTML('gc.audit.category', a.category) : '') + ev);
  }
  function auditTitle(n) { return multiAud() ? t('gc.audit.titleN', { n: n }) : t('gc.audit.title'); }
  function lockId(n) { return n === 1 ? 'gcAuditSlot' : 'gcAudit' + n + 'Slot'; }
  // 감사 n 자리 (앞 질문에 답하기 전): 잠김 안내
  function lockedAuditHTML(item, n) {
    n = n || 1;
    var msg = multiAud() ? t('gc.qa.locked', { p: n, n: n }) : t('gc.q2.locked');
    return '<li class="gc-step gc-s' + (n + 2) + ' gc-locked" id="' + lockId(n) + '"><div class="card gc-lock">' +
      '<span class="gc-step-no" aria-hidden="true">' + (n + 2) + '</span><p><b>' + esc(auditTitle(n)) + '</b> — ' + esc(msg) + '</p></div></li>';
  }

  // ---- 질문 1 · 질문 2 (판정 화면 본문 안, 해당 단계 바로 아래) ----
  function choiceHTML(q, v) {
    return '<div class="gc-choice" role="group" aria-labelledby="gcQ' + q + 'h">' +
      '<button type="button" class="ch agree" data-q' + q + '="1" aria-pressed="' + (v === true) + '">' + esc(t('gc.instrument.agree')) + '</button>' +
      '<button type="button" class="ch disagree" data-q' + q + '="0" aria-pressed="' + (v === false) + '">' + esc(t('gc.instrument.disagree')) + '</button>' +
    '</div>';
  }
  // 이유 (여러 개 선택) + '기타'를 고르면 내용 칸
  function reasonsHTML(q, list, codes, other) {
    var picked = pickedCodes(list, codes), kid = 'gcQ' + q + 'rK';
    var html = '<p class="gc-sub-k" id="' + kid + '">' + esc(t('gc.q.reasons')) + '<span class="req" aria-hidden="true">*</span>' +
        ' <span class="gc-multi">' + esc(t('gc.q.multi')) + '</span></p>' +
      '<div class="gc-reasons" role="group" aria-labelledby="' + kid + '">' + list.map(function (r) {
        return '<button type="button" class="ch rs" data-q' + q + 'r="' + esc(r.id) + '" aria-pressed="' + (picked.indexOf(r.id) >= 0) + '">' +
          '<span class="rs-box" aria-hidden="true"></span><span class="rs-t"><b>' + esc(tr(r, 'label')) + '</b>' +
          (tr(r, 'hint') ? '<small>' + esc(tr(r, 'hint')) + '</small>' : '') + '</span></button>';
      }).join('') + '</div>';
    if (picked.indexOf('other') >= 0) {
      html += '<label class="sr-only" for="gcQ' + q + 'o">' + esc(t('gc.q.otherLabel')) + '</label>' +
        '<textarea class="input gc-other" id="gcQ' + q + 'o" data-other="' + q + '" rows="2" maxlength="1000" placeholder="' +
          esc(t('gc.q.otherPh')) + '">' + esc(other || '') + '</textarea>';
    }
    return html;
  }
  function q1Inner(item, j) {
    var rv = item.rater.verdict;
    var html = '<p class="gc-q-tag">' + esc(t('gc.q1.tag')) + '</p>' +
      '<h2 class="gc-q-ask" id="gcQ1h">' + esc(t('gc.q1.ask')) + '<span class="req" aria-hidden="true">*</span></h2>' +
      '<p class="gc-q-sub">' + t(Array.isArray(item.rater.refs) ? 'gc.q1.subRefHtml' : 'gc.q1.subHtml', { nb: nbHTML(2), vd: vdHTML(rv) }) + '</p>' +
      choiceHTML(1, j.r_agree);
    if (j.r_agree === false) {
      var opts = [{ id: 'same', label: t('gc.q1.same', { v: vLabel(rv) }), hint: t('gc.q1.sameHint') }].concat(
        verdictList().filter(function (v) { return v.id !== rv; }).map(function (v) { return { id: v.id, label: tr(v, 'label'), hint: tr(v, 'hint') }; }));
      html += '<div class="gc-sub">' +
        '<p class="gc-sub-k" id="gcQ1vK">' + esc(t('gc.q1.verdict')) + '<span class="req" aria-hidden="true">*</span></p>' +
        '<div class="gc-choice alt" role="group" aria-labelledby="gcQ1vK">' + opts.map(function (o) {
          return '<button type="button" class="ch alt v-' + esc(o.id) + '" data-q1v="' + esc(o.id) + '" aria-pressed="' + (j.r_verdict === o.id) + '">' +
            '<b>' + esc(o.label) + '</b>' + (o.hint ? '<small>' + esc(o.hint) + '</small>' : '') + '</button>';
        }).join('') + '</div>' +
        reasonsHTML(1, raterReasonList(item), j.r_reasons, j.r_other) +
      '</div>';
    }
    return html;
  }
  // 감사 질문의 '감사 의견' 요약: 표시 + 판정 (✓·△ = 유지, ✗ = 보정 전 → 보정 후)
  function auditOpinionHTML(item, n) {
    var rv = item.rater.verdict, a = auditOf(item, n);
    var op = changedByAudit(item, n) ? t('gc.q2.op.changedHtml', { from: vdHTML(rv), to: vdHTML(finalOf(item, n)) })
      : t(a.mark === 'major' ? 'gc.q2.op.majorKeptHtml' : 'gc.q2.op.keptHtml', { vd: vdHTML(rv) });
    return mkHTML(a.mark) + ' ' + op;
  }
  // 감사 n 의 질문 (질문 n+1). 감사가 하나인 세트 = 이전의 질문 2와 같은 문구
  function qaInner(item, j, n) {
    var q = n + 1, multi = multiAud(), v = aAgree(j, n), vars = { q: q, n: n };
    var html = '<p class="gc-q-tag">' + esc(multi ? t('gc.qa.tag', vars) : t('gc.q2.tag')) + '</p>' +
      '<h2 class="gc-q-ask" id="gcQ' + q + 'h">' + esc(multi ? t('gc.qa.ask', vars) : t('gc.q2.ask')) + '<span class="req" aria-hidden="true">*</span></h2>' +
      '<p class="gc-q-sub">' + t(multi ? 'gc.qa.subHtml' : 'gc.q2.subHtml', { op: auditOpinionHTML(item, n), n: n }) + '</p>' +
      choiceHTML(q, v);
    if (v === false) html += '<div class="gc-sub">' + reasonsHTML(q, auditReasonList(item, n), j[AK(n, 'reasons')], j[AK(n, 'other')]) + '</div>';
    var cf = qaConflict(item, j, n);
    if (cf) {
      html += '<p class="notice warn gc-conflict" role="status">' + (cf === 'verdict'
        ? t(multi ? 'gc.qa.noteVerdictHtml' : 'gc.q.noteVerdictHtml', { pv: vdHTML(physVerdict(item, j)), af: vdHTML(finalOf(item, n)), n: n })
        : esc(t(multi ? 'gc.qa.noteBasis' : 'gc.q.noteBasis', vars))) + '</p>';
    }
    return html;
  }
  function qSectionHTML(q, item, j) {
    return '<section class="card gc-qcard q' + q + '" aria-labelledby="gcQ' + q + 'h">' + (q === 1 ? q1Inner(item, j) : qaInner(item, j, q - 1)) + '</section>';
  }
  function qBoxHTML(q, item, j) { return '<li class="gc-qs" id="gcQ' + q + '">' + qSectionHTML(q, item, j) + '</li>'; }
  function basisHTML(item) {
    if (!item.basis) return '';
    var notes = [];
    var main = String(item.basis).replace(/〔([^〕]*)〕/g, function (_, x) { notes.push(x); return ''; }).trim();
    var lines = main.split(/\s+\/\s+/).filter(function (x) { return x.trim(); });
    return '<details class="card gc-basis" data-track="basis"><summary>' + esc(t('gc.basis.title')) + ' <span class="gc-ref">' + esc(t('gc.basis.ref')) + '</span></summary><div class="gc-basis-body">' +
      '<p class="small muted">' + esc(t('gc.basis.lead')) + '</p>' +
      lines.map(function (l) { return '<p lang="ko">' + esc(l) + '</p>'; }).join('') +
      notes.map(function (n) { return '<p class="gc-note" lang="ko"><span lang="' + uiLang() + '">' + esc(t('gc.basis.note')) + '</span>' + esc(n) + '</p>'; }).join('') +
    '</div></details>';
  }
  function patientLine(p) {
    var a1c = null;
    (p.labs || []).forEach(function (l) { if (!a1c && /HbA1c/i.test(l.name)) a1c = l; });
    return demoHTML(p.demographics) + ' · <span lang="ko">' + esc(p.visit_type) + '</span>' +
      (a1c ? ' · ' + t('gc.pt.hba1cHtml', { v: '<span lang="ko">' + esc(a1c.values[a1c.values.length - 1]) + '</span>' }) : '');
  }

  // ---------------------------------------------------------------------------
  // Screens
  // ---------------------------------------------------------------------------
  function segHTML(items, current) {
    return items.map(function (it, k) {
      var on = current === it.value;
      var tab = (on || (!current && k === 0)) ? 0 : -1;
      return '<button type="button" role="radio" tabindex="' + tab + '" data-value="' + esc(it.value) + '" aria-checked="' + on + '">' + esc(it.label) + '</button>';
    }).join('');
  }
  // 선택형 문항 (검증자 정보·마무리 문항 공통). 버튼 값(data-value)은 한국어 원문(저장 값), 보이는 글자만 화면 언어
  function fieldHTML(f, cur, prefix) {
    var id = esc((prefix || '') + f.id);
    var lab = '<span class="label" id="lbl_' + id + '">' + esc(tr(f, 'label')) + (f.required ? '<span class="req">*</span>' : '') + '</span>';
    if (f.type === 'choice') {
      var opts = f.options.map(function (o, i) { return { value: o, label: optLabel(f, i) }; });
      var list = f.layout === 'list';
      return '<div class="field">' + lab + '<div class="seg' + (list ? ' list' : ' gc-seg') + '" role="radiogroup" aria-labelledby="lbl_' + id + '" data-field="' + esc(f.id) + '"' +
        (list ? '' : ' style="--n:' + opts.length + '"') + '>' + segHTML(opts, cur) + '</div></div>';
    }
    return '<div class="field">' + lab.replace('<span class="label"', '<label class="label" for="fld_' + id + '"').replace(/<\/span>$/, '</label>') +
      '<input class="input" type="text" maxlength="60" id="fld_' + id + '" data-field-text="' + esc(f.id) + '" value="' + esc(cur || '') + '"></div>';
  }

  function eligibilityHTML() {
    return '<section class="card" id="eligCard">' +
      '<h2 class="section-title">' + esc(t('gc.elig.title')) + '</h2>' +
      '<p class="gc-q" id="eligQ">' + esc(tr(ELIG, 'label')) + '<span class="req">*</span></p>' +
      '<div class="gc-choice gc-elig" role="group" aria-labelledby="eligQ">' +
        '<button type="button" class="ch" data-elig="yes" aria-pressed="' + (draft.eligible === 'yes') + '">' + esc(tr(ELIG, 'yes')) + '</button>' +
        '<button type="button" class="ch" data-elig="no" aria-pressed="false">' + esc(tr(ELIG, 'no')) + '</button>' +
      '</div>' +
      '<p class="small muted" style="margin-top:8px">' + esc(t('gc.elig.self')) + '</p>' +
    '</section>';
  }
  function partPickerHTML() {
    var sh = partShape(PARTS[0]);
    return '<div class="field gc-parts-field"><span class="label" id="partLabel">' + esc(t('gc.part.label')) + '<span class="req">*</span></span>' +
      '<p class="small muted">' + esc(t('gc.part.help', { p: sh.p, u: sh.u })) + '</p>' +
      '<div class="part-grid" role="group" aria-labelledby="partLabel">' +
      PARTS.map(function (p) {
        var done = draft.done_parts.indexOf(p.id) >= 0, n = partItemCount(p);
        return '<button type="button" class="part-card" data-part="' + esc(p.id) + '" aria-pressed="' + (!done && draft.part === p.id) + '"' + (done ? ' disabled' : '') + '>' +
          '<span class="pc-top"><b>' + esc(partLabel(p)) + '</b>' + (done ? '<span class="pc-done">' + esc(t('gc.part.done')) + '</span>' : '<span class="radio-dot" aria-hidden="true"></span>') + '</span>' +
          '<span class="pc-n">' + t('gc.part.nHtml', { n: n }) + '</span>' +
          '<span class="pc-sub">' + esc(t('gc.part.sub', { min: minutesRange(n, p), u: partShape(p).u })) + '</span>' +
        '</button>';
      }).join('') + '</div></div>';
  }
  function consentHTML() {
    if (draft.consent_inherited) {
      return '<p class="notice" style="margin-top:18px">' + esc(t('gc.consent.inherited')) + '</p>';
    }
    return '<div class="field" style="margin-top:18px"><label class="check"><input type="checkbox" id="evConsent"' + (draft.consent ? ' checked' : '') + '>' +
      '<span>' + esc(t('gc.consent.text')) +
      (CFG.IRB_NO ? esc(t('gc.consent.irb', { no: CFG.IRB_NO })) : '') + '</span></label></div>';
  }
  function startBtnHTML() {
    return '<button type="button" class="btn btn-accent btn-block" id="startBtn" data-act="start" style="margin-top:18px">' +
      esc(t(starting ? 'gc.starting' : 'gc.start')) + '</button>';
  }
  function evaluatorCardHTML() {
    return '<section class="card" id="evaluatorCard">' +
      '<h2 class="section-title">' + esc(t('gc.ev.title')) + '</h2>' +
      '<div class="field"><label for="evName">' + esc(t('gc.ev.name')) + '<span class="req">*</span></label>' +
        '<input class="input" id="evName" type="text" autocomplete="name" maxlength="40" placeholder="' + esc(t('gc.ev.namePh')) + '" value="' + esc(draft.name) + '"></div>' +
      '<div id="profileFields">' + PROFILE.map(function (f) { return fieldHTML(f, draft.fields[f.id] || '', 'pf_'); }).join('') + '</div>' +
      partPickerHTML() + consentHTML() + startBtnHTML() +
    '</section>';
  }
  function continuationCardHTML() {
    // 앞 세션에 답이 있는 문항은 요약만, 없는 문항(앞 세션 이후 추가된 문항)만 여기서 묻는다
    var have = PROFILE.filter(function (f) { return !draft.missing || draft.missing.indexOf(f.id) < 0; });
    var ask = PROFILE.filter(function (f) { return draft.missing && draft.missing.indexOf(f.id) >= 0; });
    var rows = have.map(function (f) {
      return '<li><span class="muted">' + esc(tr(f, 'short') || tr(f, 'label')) + '</span> — <b>' + esc(valueLabel(f, draft.fields[f.id]) || '—') + '</b></li>';
    }).join('');
    return '<section class="card" id="evaluatorCard">' +
      '<h2 class="section-title">' + esc(t('gc.ev.title')) + '</h2>' +
      '<p>' + t('gc.ev.teacherHtml', { name: '<span data-ugc>' + esc(draft.name) + '</span>' }) + '</p>' +
      '<ul class="clean small gc-prof">' + rows + '</ul>' +
      '<p class="small muted" style="margin-top:6px">' + esc(t('gc.ev.reuse')) + '</p>' +
      (ask.length ? '<div id="profileFields" class="gc-prof-ask">' + ask.map(function (f) { return fieldHTML(f, draft.fields[f.id] || '', 'pf_'); }).join('') + '</div>' : '') +
      partPickerHTML() + consentHTML() + startBtnHTML() +
    '</section>';
  }

  // 영어 문장 안에 넣는 설명은 소문자로 시작 ('Met (does not meet …)')
  function lcFirst(x) { x = String(x || ''); return uiLang() === 'en' ? x.charAt(0).toLowerCase() + x.slice(1) : x; }
  function renderIntro() {
    var linked = !!draft.linked;
    var lp = partById(draft.part);
    var vm = verdictById('met'), vd = verdictById('deducted');
    var names = missingNames(), multi = multiAud(), crit = vStyle() === 'criterion';
    elMain.innerHTML =
      siteLinksHTML() +   // 시작 화면에만 (판정 중에는 없음). 이어서 하기 정보는 gc:draft:v2 에 남아 있다
      '<section class="card hero">' +
        '<span class="eyebrow">' + esc(t('gc.intro.eyebrow')) + '</span>' +
        '<h1>' + esc(t('gc.intro.title')) + '</h1>' +
        '<p class="sub">' + esc(t('gc.intro.sub')) + '</p>' +
        '<p class="desc">' + esc(t(multi ? 'gc.intro.descN' : 'gc.intro.desc')) + '</p>' +
      '</section>' +
      (linked ? '<p class="notice info">' + (lp ? t('gc.intro.linkedPartHtml', { part: esc(partLabel(lp)) }) : esc(t('gc.intro.linkedAny'))) +
        esc(t('gc.intro.linkedReuse')) +
        (names.length ? t('gc.intro.linkedMissingHtml', { names: esc(names.join(', ')) }) : '') + '</p>' : '') +
      '<section class="card">' +
        '<h2 class="section-title">' + esc(t('gc.intro.howTitle')) + '</h2>' +
        // 번호 배지는 판정 화면의 ①–④ 에만 쓴다 (진행 과정은 번호 없는 목록)
        '<ul class="clean gc-proc">' +
          '<li>' + t(crit ? 'gc.intro.proc1CHtml' : 'gc.intro.proc1Html', {
            met: esc(vm ? tr(vm, 'label') : 'met'), metHint: esc(lcFirst(vm ? tr(vm, 'hint') : '')), ded: esc(vd ? tr(vd, 'label') : 'deducted'),
            dedHint: esc(lcFirst(vd ? tr(vd, 'hint') : ''))
          }) + '</li>' +
          '<li>' + t(multi ? 'gc.intro.proc2NHtml' : 'gc.intro.proc2Html') + (multi && usesAuditOrder() ? ' ' + t('gc.intro.orderNote') : '') + '</li>' +
        '</ul>' +
        '<p class="gc-howto-k gc-todo">' + t(multi ? 'gc.intro.todoNHtml' : 'gc.intro.todoHtml') + '</p>' +
        readOrderHTML() +
        '<div class="gc-legend">' +
          '<div>' + mkHTML('ok') + '<span>' + esc(markMeaning('ok')) + '</span></div>' +
          '<div>' + mkHTML('minor') + '<span>' + esc(markMeaning('minor')) + '</span></div>' +
          '<div>' + mkHTML('major') + '<span>' + esc(markMeaning('major') + t(multi ? 'gc.instrument.mark.majorChangesN' : 'gc.instrument.mark.majorChanges')) + '</span></div>' +
        '</div>' +
        '<ul class="clean small muted" style="margin-top:14px">' +
          '<li>' + esc(t('gc.intro.note1')) + '</li>' +
          '<li>' + esc(t('gc.intro.note2')) + '</li>' +
          '<li>' + t('gc.intro.note3Html') + '</li>' +
          '<li>' + esc(t('gc.intro.note4')) + '</li>' +
        '</ul>' +
      '</section>' +
      (linked ? continuationCardHTML()
        : eligibilityHTML() + '<div id="evalHost">' + (draft.eligible === 'yes' ? evaluatorCardHTML() : '') + '</div>');
    elDock.innerHTML = '';
    sendView();
  }

  function renderBlocked() {
    elMain.innerHTML =
      '<section class="card gc-blocked" id="blocked">' +
        '<span class="eyebrow">' + esc(t('gc.blocked.eyebrow')) + '</span>' +
        '<h1>' + esc(t('gc.blocked.title')) + '</h1>' +
        '<p class="lead" style="margin-top:8px">' + esc(tr(ELIG, 'blocked')) + '</p>' +
        '<p class="small muted" style="margin-top:10px">' + esc(t('gc.blocked.ca')) + '</p>' +
        '<div class="btn-row" style="margin-top:16px">' +
          '<a class="btn btn-primary" href="../ca/' + SITE_QS + '" id="toCaLink">' + esc(t('gc.blocked.toCa')) + '</a>' +
          '<button type="button" class="btn btn-ghost" data-act="elig-back">' + esc(t('gc.blocked.back')) + '</button>' +
        '</div>' +
        '<nav class="site-links" aria-label="' + esc(t('gc.nav.aria')) + '" style="margin-top:10px"><a href="../' + SITE_QS + '" id="toHomeLink">' +
          BACK_SVG + esc(t('gc.nav.homeBack')) + '</a></nav>' +
      '</section>';
    elDock.innerHTML = '';
  }

  function renderStarting() {
    elMain.innerHTML = '<section class="card"><p class="status-line pending"><span class="dot"></span>' + esc(t('gc.startingMsg')) + '</p></section>';
    elDock.innerHTML = '';
  }

  function seenNote(patient, u) {
    for (var i = 0; i < u; i++) if (G.units[S.order[i]].patient === patient) {
      return '<p class="notice info">' + t('gc.seen.unitHtml', { n: i + 1 }) + '</p>';
    }
    if ((S.prev_patients || []).indexOf(patient) >= 0) {
      return '<p class="notice info">' + t('gc.seen.prevHtml') + '</p>';
    }
    return '';
  }

  function renderUnitMain() {
    var st = curStep(), key = S.order[st.u];
    var out = DATA.outputs[key], p = DATA.patients[out.patient];
    var items = unitItems(key);
    var byCombo = {};
    items.forEach(function (it) { byCombo[it.combo] = (byCombo[it.combo] || 0) + 1; });
    var nBefore = itemOrder(st.u, 0) - 1;
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.unit.pill', { n: st.u + 1, total: nUnits() })) + '</span>' +
        '<span class="pill">' + esc(t('gc.unit.range', { a: nBefore + 1, b: nBefore + items.length, total: totalItems() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.unit.h1', { n: st.u + 1, k: items.length })) + '</h1>' +
      '<p class="lead">' + t('gc.unit.leadHtml', { p: esc(out.patient), k: items.length }) + '</p>' +
      seenNote(out.patient, st.u) +
      '<section class="card tight gc-howto"><p class="gc-howto-k">' + t(multiAud() ? 'gc.unit.howtoNHtml' : 'gc.unit.howtoHtml') + '</p>' + readOrderHTML() + '</section>' +
      srcNoteHTML() +
      '<section class="card gc-pt">' +
        '<div class="pt-head"><span class="pt-id">' + esc(p.id) + '</span><span class="gc-pt-line">' + patientLine(p) + '</span></div>' +
        '<p class="small" style="margin-top:6px"><span class="muted">' + esc(t('ca.pt.visitReason')) + '</span> <span lang="ko">' + esc(p.visit_reason) + '</span></p>' +
        '<button type="button" class="btn btn-ghost gc-pt-btn" data-act="patient">' + esc(t('gc.unit.ptAll')) + '</button>' +
      '</section>' +
      (byCombo[0] ? '<section class="card tight gc-p1"><b>' + esc(phaseName(1)) + '</b><span class="gc-cnt">' + esc(nVerdicts(byCombo[0])) + '</span></section>' : '') +
      '<h2 class="section-title" style="margin-top:20px">' + esc(t('gc.unit.combos', { n: out.combinations.length })) + '</h2>' +
      '<p class="small muted" style="margin-top:-4px">' + esc(t('gc.unit.combosHelp')) + '</p>' +
      '<div class="gc-combos">' + out.combinations.map(function (cb, i) {
        var n = byCombo[i + 1] || 0;
        return '<article class="gc-combo' + (n ? '' : ' none') + '">' +
          '<header class="cc-head"><span class="cc-no">' + esc(comboName(i + 1)) + '</span>' +
            '<span class="gc-cnt' + (n ? '' : ' zero') + '">' + esc(n ? nVerdicts(n) : t('gc.unit.none')) + '</span></header>' +
          drugChipsHTML(cb) + '</article>';
      }).join('') + '</div>';
  }

  function renderItemMain() {
    var st = curStep(), item = curItem(), key = S.order[st.u], j = jm(item);
    var out = DATA.outputs[key];
    var cb = item.combo ? out.combinations[item.combo - 1] : null;
    maybeReveal(item, j);   // (안전장치) 앞 질문을 다 답했는데 다음 감사 의견이 열리지 않은 상태
    // 위에서 아래로: 채점 항목(맥락) → ① CDSS 답변 → ② AI 채점 → 질문 1 → ③ AI 감사(1) → 질문 2 → (④ AI 감사 2 → 질문 3) → (참고) 채점표 적용 근거
    var na = nAudItem(item), nr = nRevealed(item, j), aud = '';
    for (var n = 1; n <= na; n++) {
      if (n <= nr) aud += auditStepHTML(item, out, n) + qBoxHTML(n + 1, item, j);
      else { aud += lockedAuditHTML(item, n); break; }
    }
    elMain.innerHTML =
      '<div class="case-head">' +
        '<span class="pill">' + esc(t('gc.item.pillUnit', { u: st.u + 1, p: item.patient })) + '</span>' +
        '<span class="pill teal">' + esc(t('gc.item.pillWhere', { loc: comboName(item.combo), q: item.question })) + '</span>' +
      '</div>' +
      elementCardHTML(item) +
      '<ol class="gc-steps" aria-label="' + esc(t('gc.item.stepsAria')) + '">' +
        answerStepHTML(item, out, cb, nr) + raterStepHTML(item, out) + qBoxHTML(1, item, j) + aud +
      '</ol>' +
      basisHTML(item);
    // 감점 기준이 접힌 줄 수 안에 다 들어가면 '전체 보기' 버튼은 숨김
    var crit = $('gcCrit'), btn = elMain.querySelector('[data-act="crit"]');
    if (crit && btn && !ui.critOpen && crit.scrollHeight <= crit.clientHeight + 2) btn.hidden = true;
  }
  // 다음에 답할 질문 번호 (0 = 다 답함)
  function pendingQ(item, j) {
    if (!q1Done(item, j)) return 1;
    for (var n = 1; n <= nAudItem(item); n++) if (!isRevealed(j, n) || !qaDone(item, j, n)) return n + 1;
    return 0;
  }

  function renderDock() {
    if (!S || S.screen !== 'eval' || staleTab || !S.order) { elDock.innerHTML = ''; return; }
    var st = curStep();
    var back = (S.stepIdx > 0 && !S.review) ? '<button type="button" class="btn btn-ghost" data-act="back">' + esc(t('gc.dock.back')) + '</button>' : '';
    var nav = function (label, enabled) {
      return '<div class="dock-nav' + (back ? '' : ' single') + '">' + back +
        '<button type="button" class="btn btn-primary" data-act="next"' + (enabled ? '' : ' aria-disabled="true"') + '>' + esc(label) + '</button></div>';
    };
    var html = '<div class="dock-inner">';
    if (st.i < 0) {
      var n = unitItems(S.order[st.u]).length;
      html += '<div class="dock-kicker"><span>' + esc(t('gc.unit.pill', { n: st.u + 1, total: nUnits() })) + '</span></div>' +
        '<p class="dock-msg">' + t('gc.dock.unitMsgHtml', { k: n }) + '</p>' +
        nav(t('gc.dock.start'), true);
    } else {
      // 질문은 본문(② 아래 질문 1, ③ 아래 질문 2)에 있다. 아래 막대 = 진행 + 남은 질문으로 가는 버튼 + 이전/다음
      var item = curItem(), j = jm(item), ord = itemOrder(st.u, st.i), tot = totalItems(), pq = pendingQ(item, j);
      html += '<div class="dock-kicker"><span>' + esc(t('gc.dock.kicker', { n: ord, total: tot })) + '</span>' +
        (pq ? '<button type="button" class="req-hint gc-to-q" data-act="to-q" title="' + esc(t('gc.dock.toQ')) + '">' +
          esc(t(pq === 1 ? 'gc.dock.hintQ1' : pq === 2 ? 'gc.dock.hintQ2' : 'gc.dock.hintQn', { q: pq })) + ' ↑</button>' : '') + '</div>' +
        nav(S.review ? t('gc.dock.saveBack') : t(ord === tot ? 'gc.dock.nextFinal' : 'gc.dock.next'), jComplete(item, j));
    }
    html += '</div>';
    elDock.innerHTML = html;
    updateDockSize();
  }

  elDock.addEventListener('click', function (e) {
    if (!elDrawer.hidden || staleTab) return;
    var b = e.target.closest('button');
    if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'next') goNext();
    else if (act === 'back') goBack();
    else if (act === 'to-q' && onItem()) { var it = curItem(), jj = jm(it); focusGap(gapInfo(it, jj)); }
  });

  function resHTMLText(label, ok) {
    return '<span class="gc-res ' + (ok ? 'agree' : 'disagree') + '">' + esc(label) + ' ' + esc(t(ok ? 'gc.instrument.agree' : 'gc.instrument.disagree')) + '</span>';
  }
  function resHTML(k, ok) { return resHTMLText(t(k), ok); }
  // 마무리·완료 화면의 동의/비동의 수 (감사가 둘이면 감사마다)
  function statsHTML(c) {
    var multi = multiAud();
    return '<div class="stat"><b>' + c.rA + ' · ' + c.rD + '</b><span>' + esc(t('gc.stat.r')) + '</span></div>' +
      '<div class="stat"><b>' + c.aA + ' · ' + c.aD + '</b><span>' + esc(multi ? t('gc.stat.aN', { n: 1 }) : t('gc.stat.a')) + '</span></div>' +
      (multi ? '<div class="stat"><b>' + c.a2A + ' · ' + c.a2D + '</b><span>' + esc(t('gc.stat.aN', { n: 2 })) + '</span></div>' : '');
  }
  function recapHTML() {
    var rows = [];
    STEPS.forEach(function (st, idx) {
      if (st.i < 0) {
        rows.push('<li class="gc-recap-unit">' + esc(t('gc.recap.unit', { n: st.u + 1, p: G.units[S.order[st.u]].patient })) + '</li>');
        return;
      }
      var it = unitItems(S.order[st.u])[st.i], j = S.judgments[it.id];
      // 질문 1 · 질문 2 결과 + 선생님 판정(질문 1)
      var aRes = '';
      if (jComplete(it, j)) for (var n = 1; n <= nAudItem(it); n++) aRes += resHTMLText(auditName(n), aAgree(j, n));
      var res = !jComplete(it, j) ? '<span class="muted">' + esc(t('gc.recap.pending')) + '</span>'
        : resHTML('gc.recap.r', j.r_agree) + aRes +
          '<span class="gc-r-pv"><small>' + esc(t('gc.recap.yours')) + '</small>' + vdHTML(physVerdict(it, j)) + '</span>';
      rows.push('<li class="gc-recap-row"><span class="gc-r-no">' + itemOrder(st.u, st.i) + '</span>' +
        '<span class="gc-r-t"><b>' + esc(it.element) + '</b> ' + esc(comboName(it.combo)) + ' · <span lang="ko">' + esc(it.title) + '</span></span>' +
        '<span class="gc-r-res">' + res + '</span>' +
        '<button type="button" class="link-btn" data-edit="' + idx + '" aria-label="' + esc(t('gc.recap.editAria', { n: itemOrder(st.u, st.i) })) + '">' + esc(t('gc.recap.edit')) + '</button></li>');
    });
    return '<ul class="gc-recap">' + rows.join('') + '</ul>';
  }

  function renderFinal() {
    var c = counts();
    elMain.innerHTML =
      '<section class="card"><span class="eyebrow">' + esc(t('gc.fin.eyebrow')) + '</span>' +
        '<h1 class="gc-h1" style="margin-top:6px">' + esc(t('gc.fin.title', { n: c.total })) + '</h1>' +
        '<p class="lead" style="margin-top:6px">' + t('gc.fin.leadHtml') + '</p>' +
        '<div class="stat-row" style="margin-top:14px">' + statsHTML(c) + '</div></section>' +
      (END_ITEMS.length ? '<section class="card sub-items"><span class="sub-tag">' + esc(t('gc.fin.endTag')) + '</span><div id="endItems" style="margin-top:6px">' +
        END_ITEMS.map(function (f) { return fieldHTML(f, (S.end_items[f.id] || {}).value || '', 'ei_'); }).join('') + '</div></section>' : '') +
      '<section class="card"><div class="field"><label for="overallComment">' + esc(t('gc.fin.comment')) + '</label>' +
        '<p class="small muted">' + esc(t('gc.fin.commentHelp')) + '</p>' +
        '<textarea class="input" id="overallComment" maxlength="5000">' + esc(S.overall_comment) + '</textarea>' +
        '<div class="char-count" id="ocCount">' + S.overall_comment.length + ' / 5000</div></div>' +
        '<button type="button" class="btn btn-accent btn-block" id="submitBtn" data-act="submit" style="margin-top:14px">' + esc(t('gc.fin.submit')) + '</button></section>' +
      '<section class="card"><h2 class="section-title">' + esc(t('gc.fin.recap')) + '</h2>' +
        '<p class="small muted">' + esc(t('gc.fin.recapHelp')) + '</p>' + srcNoteHTML() + recapHTML() + '</section>';
    elDock.innerHTML = '';
  }

  function downloadJSON() {
    var payload = {
      study_id: S.study_id, app_version: S.app_version, data_version: S.data_version,
      instrument_version: instrumentVersion(),
      session_id: S.session_id, is_test: S.is_test, evaluator: S.evaluator, evaluator_id: S.evaluator_id,
      part: S.part, sequence_index: S.seq_index, seq_source: S.seq_source, order: S.order,
      session_ordinal: S.session_ordinal, linked_session_id: S.linked_session_id,
      entry: S.entry, consent: S.consent, device: S.device,
      session: sessionSummary(), end_items: S.end_items || {}, overall_comment: S.overall_comment,
      ui_lang: uiLang(), set_id: S.set_id || 'v1',
      judgments: allJudgments()
    };
    if (S.audit_pattern === 0 || S.audit_pattern === 1) payload.audit_pattern = S.audit_pattern;
    payload.units_blinded = true;   // 답변 식별자는 '환자_답변N'(N = 이 Part 의 제시 순서). 원래 답변은 Part·환자 번호로 연결됨
    var text = JSON.stringify(payload, null, 2);
    (S.order || []).forEach(function (k, u) {
      var unit = G.units[k] || {};
      text = text.split(k).join((unit.patient || 'P') + '_답변' + (u + 1));
    });
    var blob = new Blob([text], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'guideline-concordance_' + (S.evaluator.name || 'anon') + '_Part' + S.part + '_' + S.session_id.slice(0, 8) + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function renderDone() {
    var sum = sessionSummary(), c = counts();
    var status;
    if (!CFG.ENDPOINT) {
      status = '<p class="status-line pending"><span class="dot"></span>' + esc(t('gc.done.testMode')) + '</p>' +
        '<p class="small muted" style="margin-top:6px">' + esc(t('gc.done.testModeDl')) + '</p>';
    } else if (!S.outbox.length && S.net.status !== 'sending') {
      status = '<p class="status-line ok"><span class="dot"></span>' + esc(t('gc.done.ok')) + '</p>';
    } else if (S.net.status === 'fail' || !flushing) {
      status = '<p class="status-line fail"><span class="dot"></span>' + esc(t('gc.done.fail', { n: S.outbox.length })) + '</p>' +
        '<p class="small muted" style="margin-top:6px">' + esc(t('gc.done.failHelp')) +
        (S.net.last_error ? ' (' + esc(S.net.last_error) + ')' : '') + '</p>';
    } else {
      status = '<p class="status-line pending"><span class="dot"></span>' + esc(t('gc.done.sending')) + '</p>';
    }
    var showRetry = !!(CFG.ENDPOINT && S.outbox.length && (S.net.status === 'fail' || !flushing));
    var showDl = !CFG.ENDPOINT || showRetry || S.is_test;
    var done = (S.done_parts || []).concat([S.part]);
    var others = PARTS.filter(function (p) { return done.indexOf(p.id) < 0; });
    var part = partById(S.part);
    elMain.innerHTML =
      '<section class="card hero"><span class="eyebrow">' + esc(t('gc.done.eyebrow')) + '</span><h1>' + esc(t('gc.done.title')) + '</h1>' +
        '<p class="desc">' + t('gc.done.descHtml', { name: '<span data-ugc>' + esc(S.evaluator.name) + '</span>', part: esc(partLabel(part) || S.part || ''), n: c.done }) + '</p></section>' +
      '<section class="card">' + status +
        '<div class="stat-row" style="margin-top:14px">' +
          '<div class="stat"><b>' + c.done + ' / ' + c.total + '</b><span>' + esc(t('gc.done.statItems')) + '</span></div>' +
          statsHTML(c) +
          '<div class="stat"><b>' + esc(fmtMin(sum.total_active_ms + sum.total_idle_ms)) + '</b><span>' + esc(t('gc.done.statTime')) + '</span></div>' +
        '</div>' +
        ((showRetry || showDl) ? '<div class="btn-row" style="margin-top:16px">' +
          (showRetry ? '<button type="button" class="btn btn-primary" id="retryBtn" data-act="retry">' + esc(t('gc.done.retry')) + '</button>' : '') +
          (showDl ? '<button type="button" class="btn btn-ghost" id="dlBtn" data-act="download">' + esc(t('gc.done.download')) + '</button>' : '') +
        '</div>' : '') +
      '</section>' +
      (others.length ? '<section class="card gc-next"><h2 class="section-title">' + esc(t('gc.done.nextTitle')) + '</h2>' +
        '<p class="small muted">' + t('gc.done.nextHelpHtml') + '</p>' +
        '<div class="btn-row" style="margin-top:10px">' + others.map(function (p) {
          var n = partItemCount(p);
          return '<button type="button" class="btn btn-accent" data-next-part="' + esc(p.id) + '">' + esc(t('gc.done.nextBtn', { part: partLabel(p) })) +
            ' <span class="gc-btn-sub">' + esc(t('gc.done.nextSub', { n: n, min: minutesRange(n, p) })) + '</span></button>';
        }).join('') + '</div></section>' : '') +
      '<section class="card"><p class="small muted">' + esc(t('gc.done.newHelp')) + '</p>' +
        '<button type="button" class="btn btn-ghost" id="newBtn" data-act="new" style="margin-top:10px">' + esc(t('gc.done.newBtn')) + '</button></section>';
    elDock.innerHTML = '';
  }

  function restart(nextPart) {
    if (!S) return;
    var unsent = (S.outbox || []).slice();
    if (!nextPart) {
      if (unsent.length && CFG.ENDPOINT) {
        if (!window.confirm(t('gc.confirm.unsent'))) return;
      } else if (!window.confirm(t('gc.confirm.new'))) return;
    }
    var prev = S;
    try { localStorage.removeItem(STORE_KEY); } catch (_) {}
    // 보관된(이전) 세트로 진행하던 세션이 끝난 뒤 새 검증자는 활성 세트로: 새로 불러온다
    if (!nextPart && setOf(G, DATA) !== ACTIVE_SET) { S = null; location.reload(); return; }
    S = null;
    STEPS = [];
    flushing = false;
    lastRev = 0;
    draft = emptyDraft();
    if (nextPart) {
      draft.eligible = 'yes';
      draft.name = prev.evaluator.name;
      PROFILE.forEach(function (f) { draft.fields[f.id] = (prev.evaluator.fields || {})[f.id] || ''; });
      // 앞 세션에 없던 문항(예: 이후에 추가된 문항)은 이어서 하기 화면에서 묻는다
      draft.missing = unansweredProfile(draft.fields);
      draft.part = nextPart;
      draft.consent = true; draft.consent_at = (prev.consent || {}).at || nowIso(); draft.consent_inherited = true;
      draft.linked = prev.session_id;
      draft.done_parts = (prev.done_parts || []).concat([prev.part]);
      draft.evaluator_id = prev.evaluator_id || null;
      draft.prev_patients = (prev.prev_patients || []).concat(prev.order.map(function (k) { return G.units[k].patient; }));
      draft.pending = CFG.ENDPOINT ? unsent : [];   // 못 보낸 응답은 다음 Part 세션의 보관함으로 옮겨 계속 전송
      saveDraft();
    }
    T.last = performance.now();
    render();
    window.scrollTo(0, 0);
    if (nextPart && $('evaluatorCard')) $('evaluatorCard').scrollIntoView({ block: 'start' });
    focusTop();
  }

  function updateTopbar() {
    var label = '', pct = 0, showPatient = false, html = '';
    if (staleTab) { label = ''; }
    else if (S && S.screen === 'eval' && S.order) {
      var st = curStep();
      // '답변 1/2 · 판정 3/18' — 아주 좁은 화면(영어)에서는 앞의 '답변 1/2 · ' 를 숨긴다 (styles.css .tp-unit)
      html = '<span class="tp-unit">' + esc(t('gc.top.unit', { u: st.u + 1, n: nUnits() })) + ' · </span>' +
        esc(st.i >= 0 ? t('gc.top.item', { k: itemOrder(st.u, st.i), total: totalItems() }) : t('gc.top.start'));
      pct = S.stepIdx / STEPS.length * 100;
      showPatient = true;
    } else if (S && S.screen === 'final') { label = t('gc.top.final'); pct = 100; }
    else if (S && S.screen === 'done') { label = t('gc.top.done'); pct = 100; }
    $('topbar').classList.toggle('in-case', !!(S && S.screen === 'eval'));
    if (html) elTopProg.innerHTML = html; else elTopProg.textContent = label;
    elFill.style.width = pct + '%';
    elPatientBtn.hidden = !showPatient;
  }

  function dockIsFixed() { return getComputedStyle(elDock).position === 'fixed'; }
  function updateDockSize() {
    var h = (elDock.innerHTML && dockIsFixed()) ? elDock.offsetHeight : 0;
    document.documentElement.style.setProperty('--dock-h', h + 'px');
  }
  if (window.ResizeObserver) new ResizeObserver(updateDockSize).observe(elDock);
  window.addEventListener('resize', updateDockSize);

  function renderStale() {
    elMain.innerHTML =
      '<section class="card"><span class="eyebrow">' + esc(t('gc.stale.eyebrow')) + '</span>' +
        '<h1 class="gc-h1" style="margin-top:6px">' + esc(t('gc.stale.title')) + '</h1>' +
        '<p class="lead" style="margin-top:8px">' + esc(t('gc.stale.lead')) + '</p>' +
        '<button type="button" class="btn btn-primary" data-act="takeover" style="margin-top:14px">' + esc(t('gc.stale.btn')) + '</button></section>';
    elDock.innerHTML = '';
  }

  function render() {
    var testMode = (S ? S.is_test : (URL_TEST || !CFG.ENDPOINT));
    elTestBanner.hidden = !testMode;
    elTestBanner.textContent = t(!CFG.ENDPOINT ? 'gc.banner.noEndpoint' : 'gc.banner.test');

    if (staleTab) renderStale();
    else if (!S) { if (draft.eligible === 'no') renderBlocked(); else renderIntro(); }
    else if (S.screen === 'starting') renderStarting();
    else if (S.screen === 'eval') { if (curItem()) renderItemMain(); else renderUnitMain(); renderDock(); }
    else if (S.screen === 'final') renderFinal();
    else if (S.screen === 'done') renderDone();
    elLayout.classList.toggle('no-dock', !elDock.innerHTML);
    updateTopbar();
    updateDockSize();
  }

  // ---------------------------------------------------------------------------
  // Main-area events (one delegated listener per event type; screens re-render innerHTML)
  // ---------------------------------------------------------------------------
  function segSelect(seg, b) {
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) {
      x.setAttribute('aria-checked', String(x === b));
      x.setAttribute('tabindex', x === b ? '0' : '-1');
    });
  }
  function pickSeg(b) {
    var seg = b.parentNode, fid = seg.getAttribute('data-field'), val = b.getAttribute('data-value');
    if (staleTab) return;
    segSelect(seg, b);
    if (!S) { draft.fields[fid] = val; saveDraft(); }
    else if (S.screen === 'final' && END_BY_ID[fid]) {
      S.end_items[fid] = { value: val, code: fieldCode(END_BY_ID[fid], val) };
      save();
    }
  }
  function setElig(v) {
    if (S) return;
    if (v === 'no') {
      draft.eligible = 'no';
      render(); window.scrollTo(0, 0); focusTop();
      return;
    }
    var first = draft.eligible !== 'yes';
    draft.eligible = 'yes';
    Array.prototype.forEach.call(elMain.querySelectorAll('[data-elig]'), function (x) {
      x.setAttribute('aria-pressed', String(x.getAttribute('data-elig') === 'yes'));
    });
    if (first && $('evalHost')) {
      $('evalHost').innerHTML = evaluatorCardHTML();
      var card = $('evaluatorCard');
      if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
  }
  function setPart(id) {
    if (S || !partById(id) || draft.done_parts.indexOf(id) >= 0) return;
    draft.part = id;
    Array.prototype.forEach.call(elMain.querySelectorAll('[data-part]'), function (x) {
      x.setAttribute('aria-pressed', String(!x.disabled && x.getAttribute('data-part') === id));
    });
    saveDraft();
  }
  function trackOpen(kind) {
    if (!onItem()) return;
    var j = jm(curItem());
    if (!j.opened[kind]) { j.opened[kind] = true; saveSoon(); }
  }

  elMain.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || !elMain.contains(b) || b.disabled) return;
    if (b.getAttribute('data-act') === 'takeover') { location.reload(); return; }
    if (staleTab) return;
    if (b.hasAttribute('data-elig')) { setElig(b.getAttribute('data-elig')); return; }
    if (b.hasAttribute('data-part')) { setPart(b.getAttribute('data-part')); return; }
    if (b.getAttribute('role') === 'radio' && b.parentNode.hasAttribute('data-field')) { pickSeg(b); return; }
    if (b.hasAttribute('data-edit')) { editFromFinal(Number(b.getAttribute('data-edit'))); return; }
    if (b.hasAttribute('data-next-part')) { restart(b.getAttribute('data-next-part')); return; }
    if (b.hasAttribute('data-q1')) { setQ1(b.getAttribute('data-q1') === '1'); return; }
    if (b.hasAttribute('data-q1v')) { setQ1Verdict(b.getAttribute('data-q1v')); return; }
    if (b.hasAttribute('data-q1r')) { toggleReason(1, b.getAttribute('data-q1r')); return; }
    if (b.hasAttribute('data-q2')) { setQA(1, b.getAttribute('data-q2') === '1'); return; }
    if (b.hasAttribute('data-q2r')) { toggleReason(2, b.getAttribute('data-q2r')); return; }
    if (b.hasAttribute('data-q3')) { setQA(2, b.getAttribute('data-q3') === '1'); return; }
    if (b.hasAttribute('data-q3r')) { toggleReason(3, b.getAttribute('data-q3r')); return; }
    var act = b.getAttribute('data-act');
    if (act === 'start') startSession();
    else if (act === 'elig-back') { draft.eligible = ''; render(); window.scrollTo(0, 0); var eb = elMain.querySelector('[data-elig="yes"]'); if (eb) eb.focus(); }
    else if (act === 'patient') openDrawer();
    else if (act === 'crit') {
      ui.critOpen = !ui.critOpen;
      $('gcCrit').classList.toggle('open', ui.critOpen);
      b.setAttribute('aria-expanded', String(ui.critOpen));
      b.textContent = t(ui.critOpen ? 'gc.elem.less' : 'gc.elem.more');
      if (ui.critOpen) trackOpen('criterion');
    }
    else if (act === 'submit') goNext();
    else if (act === 'retry') flush();
    else if (act === 'download') downloadJSON();
    else if (act === 'new') restart(null);
  });
  elMain.addEventListener('keydown', function (e) {
    var b = e.target.closest && e.target.closest('.seg button[role="radio"]');
    if (!b) return;
    var d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    var all = Array.prototype.slice.call(b.parentNode.querySelectorAll('button'));
    var nb = all[(all.indexOf(b) + d + all.length) % all.length];
    pickSeg(nb); nb.focus();
  });
  elMain.addEventListener('input', function (e) {
    var t = e.target;
    if (staleTab) return;
    if (t.id === 'evName') { draft.name = t.value; saveDraft(); }
    else if (t.hasAttribute('data-field-text') && !S) { draft.fields[t.getAttribute('data-field-text')] = t.value; saveDraft(); }
    else if (t.hasAttribute('data-other') && onItem()) {   // '기타' 내용: 저장만 (질문 칸은 다시 그리지 않음 — 입력 중 포커스 유지)
      var q = Number(t.getAttribute('data-other')) || 1, it = curItem(), jj = jm(it);
      if (q > nAudItem(it) + 1) return;
      jj[q === 1 ? 'r_other' : AK(q - 1, 'other')] = t.value;
      saveSoon();
      maybeReveal(it, jj);
      renderDock();
    }
    else if (t.id === 'overallComment' && S) {
      S.overall_comment = t.value;
      var cc = $('ocCount'); if (cc) cc.textContent = t.value.length + ' / 5000';
      saveSoon();
    }
  });
  elMain.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'evConsent') {
      draft.consent = t.checked; draft.consent_at = t.checked ? nowIso() : null; draft.consent_inherited = false;
    }
  });
  // <details> 펼침 기록 (toggle 은 버블링되지 않으므로 capture 단계에서 받음)
  elMain.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d || d.tagName !== 'DETAILS' || !d.open) return;
    var k = d.getAttribute('data-track');
    if (k) trackOpen(k);
  }, true);

  // ---------------------------------------------------------------------------
  // Header: language / theme controls (assets/i18n.js) and the static page text
  // ---------------------------------------------------------------------------
  function mountPrefs() {
    if (!I18N.controlsHTML || document.querySelector('#topbar .prefs')) return;
    var slot = $('prefsSlot');
    if (!slot) {   // 이전 HTML(캐시)에는 자리가 없음
      slot = document.createElement('div'); slot.id = 'prefsSlot'; slot.className = 'prefs-slot';
      document.querySelector('#topbar .topbar-right').appendChild(slot);
    }
    slot.innerHTML = I18N.controlsHTML();
    I18N.bindControls(slot);
  }
  // HTML 의 고정 문구 (data-i18n 이 없는 이전 HTML 에서도 맞게)
  function paintChrome() {
    document.title = t('gc.meta.title');
    var bs = document.querySelector('#topbar .brand-text strong'), bm = document.querySelector('#topbar .brand-text small');
    if (bs) bs.textContent = t('gc.brand.title');
    if (bm) bm.textContent = t('gc.brand.sub');
    var last = elPatientBtn.lastChild;   // 아이콘(svg) 다음의 글자
    if (last && last.nodeType === 3) last.nodeValue = ' ' + t('gc.patientBtn');
    else if (last && last.nodeType === 1 && last.tagName.toLowerCase() !== 'svg') last.textContent = t('gc.patientBtn');
    elDock.setAttribute('aria-label', t('gc.dock.aria'));
    $('drawerClose').setAttribute('aria-label', t('gc.close'));
    if (elDrawer.hidden) $('drawerTitle').textContent = t('gc.drawer.title');
  }
  // 언어를 바꾸면 지금 화면을 그 언어로 다시 그린다 (응답·시간 측정·스크롤·펼침 상태는 그대로)
  var booted = false, shownLang = null;
  function onLang() {
    if (!booted) return;
    if (uiLang() === shownLang) return;   // 이미 보이는 언어를 다시 누른 경우: 아무것도 바뀌지 않음
    shownLang = uiLang();
    tick();
    elToast.hidden = true;   // 이전 언어로 뜬 안내는 닫는다
    var y = window.scrollY;
    var open = [];
    Array.prototype.forEach.call(elMain.querySelectorAll('details'), function (d, i) { if (d.open) open.push(i); });
    var focusSel = null, ae = document.activeElement;
    if (ae && elDock.contains(ae)) {
      focusSel = ae.id ? '#' + ae.id : ae.hasAttribute('data-agree') ? '[data-agree="' + ae.getAttribute('data-agree') + '"]' :
        ae.hasAttribute('data-alt') ? '[data-alt="' + ae.getAttribute('data-alt') + '"]' : null;
    }
    render();
    var ds = elMain.querySelectorAll('details');
    // 펼침 상태를 되살린다 (toggle 기록은 이미 열어 본 것이므로 그대로)
    open.forEach(function (i) { var d = ds[i]; if (d && !d.open) d.open = true; });
    if (!elDrawer.hidden && S && S.screen === 'eval') fillDrawer();
    paintChrome();
    window.scrollTo(0, y);
    if (focusSel) { var f = elDock.querySelector(focusSel); if (f) try { f.focus({ preventScroll: true }); } catch (_) {} }
    if (S) {
      S.ui_lang_switches = (S.ui_lang_switches || 0) + 1;
      noteLang(S);
      if (S.screen === 'eval' && curItem()) noteLang(jm(curItem()));
      save();
    }
  }
  window.addEventListener('t2d:lang', onLang);

  // expose minimal hooks for QA (no PII beyond what the page shows)
  window.__GC_APP__ = { version: CFG.APP_VERSION, state: function () { return S; }, steps: function () { return STEPS; }, lang: uiLang };

  // ---------------------------------------------------------------------------
  // Boot
  //  1) 언어 런타임·사전이 없으면(이전 HTML 이 캐시된 경우 등) 먼저 불러온다.
  //  2) 저장된 진행 상태(없으면 이어서 하기 초안)의 케이스 세트(set_id, 없으면 v1)가 활성 세트와 다르면
  //     data/sets/<id>/gc_items.js · ../data/sets/<id>/cases.js · design.js 를 불러와 그 세트로 이어서 진행한다
  //     (보관본이 없으면 활성 세트 그대로). 보통은 둘 다 필요 없어 바로(동기) 시작한다.
  // ---------------------------------------------------------------------------
  function loadScript(src, cb) {
    var el = document.createElement('script');
    el.src = src; el.async = false;
    el.onload = function () { cb(true); };
    el.onerror = function () { if (el.parentNode) el.parentNode.removeChild(el); cb(false); };
    (document.head || document.documentElement).appendChild(el);
  }
  function loadSeq(list, cb) {
    var i = 0;
    (function next() { if (i >= list.length) { cb(); return; } loadScript(list[i++], next); })();
  }
  function ensureI18n(cb) {
    var T2 = window.T2D, need = [];
    if (!T2 || !T2.t) need.push('../assets/i18n.js');
    var dk = T2 && T2.i18n && T2.i18n.dict && T2.i18n.dict.ko;
    if (!dk || !dk['ca.pt.history']) need.push('../i18n/ca.js');
    if (!dk || !dk['gc.q1.ask']) need.push('../i18n/gc.js');
    if (!need.length) { cb(); return; }
    loadSeq(need.map(function (u) { return u + '?v=' + encodeURIComponent(CFG.APP_VERSION); }), cb);
  }
  function savedSetId() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && s.v === 2) return String(s.set_id || 'v1');
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (d && d.linked) return String(d.set_id || 'v1');
    } catch (_) {}
    return null;
  }
  function ensureSet(cb) {
    var want = savedSetId();
    if (!want || want === setOf(G, DATA) || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(want)) { cb(); return; }
    var active = { g: window.GC_DATA, data: window.T2D_DATA, design: window.T2D_DESIGN };
    var restore = function () { window.GC_DATA = active.g; window.T2D_DATA = active.data; window.T2D_DESIGN = active.design; cb(); };
    loadScript('data/sets/' + want + '/gc_items.js', function (ok) {
      var g = window.GC_DATA;
      if (!ok || !g || g === active.g || (g.set_id && g.set_id !== want)) { restore(); return; }
      loadScript('../data/sets/' + want + '/cases.js', function (ok2) {
        var d = window.T2D_DATA;
        if (!ok2 || !d || d === active.data || (d.set_id && d.set_id !== want)) { restore(); return; }
        if (!g.set_id) g.set_id = want;
        if (!d.set_id) d.set_id = want;
        window.T2D_DESIGN = undefined;
        loadScript('../data/sets/' + want + '/design.js', function (ok3) {
          var ds = window.T2D_DESIGN;
          if (!ok3 || !ds || (ds.set_id && ds.set_id !== want)) window.T2D_DESIGN = null;   // → gc-config.js 기본 Part (세트 v1)
          cb();
        });
      });
    });
  }
  // 이어서 하는 세션: 방문자가 언어를 직접 고른 적이 없으면(?lang= 없음, 't2d:lang' 없음) 세션을 시작한 언어로 보여 준다
  // (ui_lang_start 가 없는 이전 버전 세션 = 한국어). 직접 고른 것이 아니므로 't2d:lang' 에 저장하지 않는다. (app.js 와 같음)
  function explicitLang() {
    try { var q = new URLSearchParams(location.search).get('lang'); if (q === 'ko' || q === 'en') return true; } catch (_) {}
    try { var s = localStorage.getItem('t2d:lang'); return s === 'ko' || s === 'en'; } catch (_) { return false; }
  }
  function pinSessionLang(st) {
    if (!st || st.screen === 'starting' || !I18N.i18n || explicitLang()) return;
    var want = st.ui_lang_start === 'en' ? 'en' : 'ko';
    if (I18N.lang === want) return;
    I18N.lang = want;
    document.documentElement.setAttribute('lang', want);
    I18N.i18n.apply(document);
  }
  function boot() {
    I18N = window.T2D || {};
    G = window.GC_DATA;
    DATA = window.T2D_DATA;
    PARTS = resolveParts();
    URL_PART = urlPart();
    ENTRY.part_preselected = !!URL_PART;
    S = load();
    if (S) { lastRev = S.rev || 0; buildSteps(); }
    if (S && !S.ui_langs) S.ui_langs = [S.ui_lang_start || 'ko'];   // 언어 기록이 없는 이전 상태 = 한국어로 진행
    pinSessionLang(S);
    shownLang = uiLang();
    mountPrefs();
    paintChrome();
    if (S && S.screen === 'starting') {
      // 순서 배정 도중 창이 닫힌 경우: 처음부터
      try { localStorage.removeItem(STORE_KEY); } catch (_) {}
      S = null; STEPS = [];
    }
    draft = S ? emptyDraft() : (loadDraft() || emptyDraft());
    if (S && (S.screen === 'eval' || S.screen === 'final')) {
      S.metrics.resumes += 1;
      S.device.last_resume = deviceInfo();
      save();
      setTimeout(function () { toast(t('gc.toast.resumed'), 3200); }, 300);
    }
    render();
    if (S && S.screen === 'eval' && curItem()) { var jc = jm(curItem()); jc.visits += 1; noteLang(jc); save(); }
    if (S && S.screen !== 'done') { noteLang(S); save(); }
    if (S) flush();
    booted = true;
  }
  ensureI18n(function () { ensureSet(boot); });
})();
