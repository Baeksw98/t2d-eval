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
 *   저장된 진행 상태(또는 이어서 하기 초안)의 세트가 활성 세트와 다르면 data/sets/<id>/ 보관본을 불러온 뒤 이어서 진행합니다.
 * 트랙 세트(v6~, GC_DATA.tracks): Part 마다 kind 가 있습니다 (docs/GC_CONTRACT.md "Tracks — set v6").
 *   main           본평가 — 위의 v3 흐름(AI 채점 + AI 감사 1개, 질문 2개)
 *   rater_compare  사전 검증 — ② AI 채점 A·B 를 나란히 → 질문 1 올바른 판정 → 질문 2 어느 쪽이 더 나은지(+ 이유)
 *   audit_compare  사전 검증 — ② AI 채점 → 질문 1 → ③ AI 감사 A·B 를 나란히(질문 1 뒤에 함께 열림), 감사마다 질문 2-A·2-B
 *                  → 질문 3 어느 감사가 더 나은지(+ 이유)
 *   화면 자리 A·B: 판정의 left(패턴 0 에서 A 에 보이는 쪽) XOR 세션 패턴 S.audit_pattern (서버가 균형 배정). 응답은 정체(r1/r2,
 *   a1/a2)로 저장합니다. 사전 검증 Part 는 assets/features.js gc_pilot 이 false 이면 시작 화면에서 숨깁니다(진행 중 세션은 이어서 함).
 *   모든 reference 는 누르면 팝업으로 원문을 보여 줍니다: 가이드라인 reference = 그 문장이 속한 출처(Section·권고·Table·Figure,
 *   GC_DATA.sources)와 원문(인용 부분 표시) · CDSS 답변 = 그 답 · 채점 항목 = 기준 · 환자 기록 = 인용 + 환자 정보.
 *   ?preview=<세트>&… : 그 세트를 이 기기에서만 미리 보기 (테스트 모드, 서버로 아무것도 보내지 않음).
 * 세트 v7~: Part kind audit_check (docs/GC_CONTRACT.md "Set v7 — audit check", "Combination choice") — 답변 = '모델 A–D'(이 세션의
 *   순서대로). 모델마다 처방 조합 3개 중 이 환자에게 가장 적합한 하나를 고르고(바꿀 수 없음), 그 조합의 판정마다 (PI 2026-12-07, 문항
 *   ak7.1) ① CDSS 답변(조합 · 채점표 질문 · 답) → ② AI 채점(채점 항목 · 판정 사유 · 토글 「감점 기준」 「인용 출처」) → 질문 1
 *   (위의 v3 질문 1) → ③ AI 감사(질문 1에 답하면 열림 · 토글 「인용 출처」) → 질문 2 (v3 질문 2). 선생님 판정 = 질문 1의 답. 판정은
 *   고른 조합의 것만 셉니다. AI 의 인용은 문장 끝 표시 대신 원문 자리에 표시합니다 (① 답변 · 감점 기준 · 가이드라인 발췌).
 *   보낼 때 백엔드가 v9.3 이상이라고 답해야 보낸 것으로 칩니다 (backendOk; 이전 백엔드면 보관함에 남아 나중에 다시 보냄).
 * 하던 검증 (모든 세트, docs/GC_CONTRACT.md "Restart (처음부터 다시)"): 진행 중인 세션(eval/final)을 다시 열면 먼저
 *   「이어서 하기」 / 「처음부터 다시 하기」를 묻습니다. ?resume=1 = 묻지 않고 이어서. ?restart=1 (첫 화면의 카드 · 배너의 「처음부터 다시」):
 *   진행 중인 세션(eval/final)이 있으면 같은 질문을 먼저 합니다 (site gc-v11.7, PI 2026-12-22: 카드를 누른 선생님의 검증이 말없이
 *   지워지지 않도록 — 「처음부터 다시 하기」를 고르면 아래의 빈 시작 화면). 그 밖에는 묻지 않고 처음부터
 *   — 마친 세션 · 다음 Part 초안 · 멈춘 다음 Part 시작 · 미뤄 둔 예전 방식 세션도 (PI 2026-12-06 「이어서 하기를 누르는 게 아니면
 *   무조건 다 초기화」 + 「완전 초기화」: 빈 시작 화면 — 이름·정보·Part 를 채우지 않고 마친 Part 도 '완료'로 두지 않으며 잇지 않음;
 *   진행 중이던 세션의 restart_of 와 같은 이름의 evaluator_id 만 기록에 남김 — restartFromLink · noteFresh · retireParked ·
 *   blankRestartRec). 앱 안의 「처음부터 다시 하기」(?restart=1 없음)는 이름·정보·Part 를 채운 시작 화면 (restartDraft).
 *   처음부터 다시 하면 보내지 못한 답은 gc:state:v2:unsent 로 옮겨 두었다가 보내고(flushUnsent), 다음 세션의 entry.restart_of =
 *   이전 세션 id, evaluator_id = 이전 값. 보내는 중인 응답은 gc:state:v2:inflight 에 표시해 다른 탭이 같은 응답을 또 보내지 않음. */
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
  // 미리 보기 세션·그 초안을 미리 보기가 아닌 링크로 열었을 때 옮겨 두는 곳 (separatePreview; 미리 보기 링크로 다시 열면 되돌림)
  var PREVIEW_STATE_KEY = 'gc:preview:state:v2';
  var PREVIEW_DRAFT_KEY = 'gc:preview:draft:v2';
  var IDLE_MS = 180000;              // 3분 이상 조작이 없으면 idle 로 분류
  var START_TIMEOUT_MS = 15000;      // 순서 배정 요청 대기 한도 (Apps Script 첫 호출 지연 고려)
  var POST_TIMEOUT_MS = 30000;
  var NAV_LOCK_MS = 450;             // 화면 전환 직후 연속 탭으로 판정을 건너뛰지 않도록

  var params = new URLSearchParams(location.search);
  // 미리 보기 (?preview=<세트 id>): 그 세트로 새 세션을 이 기기에서만 진행 — 테스트 모드, 네트워크 전송 없음 (저장된 진행 상태가 있으면 그 세션이 우선).
  // 미리 보기 세션은 미리 보기 링크로만 이어서 한다 (미리 보기가 아닌 링크로 열면 옮겨 둠 — separatePreview)
  var PREVIEW_SET = (function () { var v = String(params.get('preview') || ''); return /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(v) ? v : ''; })();
  var URL_TEST = params.get('test') === '1' || !!PREVIEW_SET;
  // 처음부터 다시 한 뒤의 정보 (이 기기 — localStorage: 같은 기기의 모든 탭·창·카카오톡 인앱 창이 함께 씀). 종류마다 하나 — 실제 세션 /
  //   미리 보기 세션 (섞지 않음: 미리 보기 페이지는 실제 기록을 읽지도·쓰지도·지우지도 않고, 그 반대도 같음). 다음 세션이 그 종류로 시작될 때
  //   (startSession) 또는 7일이 지나면 지운다. { at, of: 지운 세션 id, ev: 검증자 id, pf: 시작 화면 정보 } — 아래 "하던 검증" 참고
  var RESTART_KEY = 'gc:restart:v2', PREVIEW_RESTART_KEY = 'gc:preview:restart:v2';
  var RESTART_TTL_MS = 7 * 24 * 3600 * 1000;
  if (params.get('reset') === '1') {
    try {
      localStorage.removeItem(STORE_KEY); localStorage.removeItem(DRAFT_KEY);
      localStorage.removeItem(PREVIEW_STATE_KEY); localStorage.removeItem(PREVIEW_DRAFT_KEY);
      localStorage.removeItem(RESTART_KEY); localStorage.removeItem(PREVIEW_RESTART_KEY);
    } catch (_) {}
    var keep = new URLSearchParams(location.search); keep.delete('reset');   // src·site·wave·test·part 는 유지
    history.replaceState(null, '', location.pathname + (keep.toString() ? '?' + keep.toString() : ''));
  }
  // 하던 검증: 진행 중인 세션(eval/final)을 열면 먼저 묻는다 (askResume). ?resume=1 = 묻지 않고 이어서 · ?restart=1 (첫 화면의 카드) =
  //   진행 중인 세션이 있으면 역시 먼저 묻고 (site gc-v11.7, CARD_ASK), 없으면 묻지 않고 시작 화면부터 새로 (마친 세션 · 이어서 하기
  //   초안도 정리하고 새로, 보내지 못한 응답은 보관함으로 — restartFromLink).
  //   두 값은 주소에서 지운다 (다시 불러와도 되풀이하지 않도록).
  //   gc:resume_once (sessionStorage) = 앱이 스스로 다시 불러오기 직전에 남기는 그 세션 id — 그 한 번은 묻지 않는다.
  var UNSENT_KEY = STORE_KEY + ':unsent';   // 처음부터 다시 할 때 아직 보내지 못한 답을 옮겨 두는 곳 (flushUnsent 가 하나씩 보냄)
  var RESUME_ONCE_SS = 'gc:resume_once';
  var URL_RESUME = params.get('resume') === '1';
  var URL_RESTART = params.get('restart') === '1';
  // 카드(?restart=1)로 연 페이지가 다른 창이 막 시작하던 세션을 기다린 경우(restartFromLink → RESTART_PENDING → watchStart): 기다림 뒤
  //   다시 불러올 때도 ?restart=1 로 연 것과 같이 처리한다 (주소의 ?restart=1 은 이미 지웠음 — 리뷰 결과: 그러지 않으면 기다린 뒤 이어서
  //   하기 시작 화면 · 보관된 세션이 그대로 보였다). sessionStorage gc:restart_once = {kind, at}: 이 페이지 종류의 것, 60초 안, 한 번만
  var RESTART_ONCE_SS = 'gc:restart_once';
  var RESTART_KIND = PREVIEW_SET ? 'p:' + PREVIEW_SET : 'r';
  (function () {
    try {
      var o = JSON.parse(sessionStorage.getItem(RESTART_ONCE_SS) || 'null');
      sessionStorage.removeItem(RESTART_ONCE_SS);
      // ?resume=1 (배너의 「이어서 하기」)는 언제나 이어서 — 기다림 뒤 다시 불러오기가 끊긴 뒤 남은 표시로 지우지 않는다
      if (o && o.kind === RESTART_KIND && Math.abs(Date.now() - Number(o.at)) < 60000 && !URL_RESUME) URL_RESTART = true;
    } catch (_) {}
  })();
  if (params.has('resume') || params.has('restart')) {
    var keepR = new URLSearchParams(location.search); keepR.delete('resume'); keepR.delete('restart');
    history.replaceState(null, '', location.pathname + (keepR.toString() ? '?' + keepR.toString() : '') + location.hash);
  }

  // ---------------------------------------------------------------------------
  // Language (assets/i18n.js + i18n/gc.js + i18n/ca.js). 화면은 T2D.lang 으로 그리고, 응답에는 항상 한국어 원문 + code / id.
  // ---------------------------------------------------------------------------
  var I18N = window.T2D || {};
  // 세트 v11~ 모듈형 흐름(GC_DATA.flow 'mod')의 화면 용어 (PI 2026-12-18 「AI Audit 을 Second AI Rater, AI rater 는 first AI Rater … 불일치 …
  //   Major disagreement / Minor disagreement」): 'AI 채점' → 첫 번째 AI 채점자 (영어 First AI rater), 'AI 감사' · '감사' → 두 번째 AI 채점자 (Second AI rater), 표시 ✓ → 일치 (Agreement),
  //   △ → 경미한 불일치 (Minor disagreement: 판정은 같고 사유·인용이 다름), ✗ → 주요 불일치 (Major disagreement: 판정이 다름). 화면에 보이는 글자만 바뀐다 —
  //   저장 값(판정 · 표시 · 이유 코드 · 한국어 원문 라벨)과 데이터는 그대로, 다른 세트의 화면도 그대로 (G 는 세션이 쓰는 세트).
  function modOn() { return !!G && G.flow === 'mod' && G.screen === 'ak9'; }
  var MOD_KEY = {
    'gc.instrument.mark.ok.label': 'gc.v11.mark.ok.label', 'gc.instrument.mark.ok.meaning': 'gc.v11.mark.ok.meaning',
    'gc.instrument.mark.minor.label': 'gc.v11.mark.minor.label', 'gc.instrument.mark.minor.meaning': 'gc.v11.mark.minor.meaning',
    'gc.instrument.mark.major.label': 'gc.v11.mark.major.label', 'gc.instrument.mark.major.meaning': 'gc.v11.mark.major.meaning',
    'gc.ak.legend.ok': 'gc.v11.legend.ok', 'gc.ak.legend.minor': 'gc.v11.legend.minor', 'gc.ak.legend.major': 'gc.v11.legend.major',
    'gc.ak.lineMinorHtml': 'gc.v11.lineMinorHtml', 'gc.ak.lineOkHtml': 'gc.v11.lineOkHtml', 'gc.q.noteBasis': 'gc.v11.q.noteBasis'
  };
  var MOD_JOSA = { '은': '는', '을': '를', '이': '가', '과': '와' };
  // 한국어 화면: 「AI 채점」 → 첫 번째 AI 채점자, 「AI 감사」 · 「감사」 → 두 번째 AI 채점자 (영어 화면: First / Second AI rater). '채점자' 는 모음으로 끝나
  //   조사가 받침 없는 꼴 (은→는, 을→를, 이→가, 과→와, 으로→로; '이다' · '이므로' 처럼 한글이 바로 이어지는 이는 그대로). '감사합니다' ·
  //   '감사드립니다' 는 인사말이라 그대로. 이미 바뀐 글('…AI 채점자')은 다시 바꾸지 않는다 (같은 글이 두 번 지나가도 한 번만 바뀜).
  var MOD_KO_RE = /(^|[^가-힣])(AI 채점|AI 감사|감사)(?!자)(?:(으로)|(은|을|이|과)(?![가-힣]))?(?!합니다|드립니다|드려)/g;
  var MOD_KO_1 = '첫 번째 AI 채점자', MOD_KO_2 = '두 번째 AI 채점자';
  function modTermsKo(s) {   // 한국어 글 (화면 문구 · 케이스의 한국어 AI 글)
    return String(s == null ? '' : s).replace(MOD_KO_RE, function (_, pre, w, ro, p) {
      return pre + (w === 'AI 채점' ? MOD_KO_1 : MOD_KO_2) + (ro ? '로' : p ? MOD_JOSA[p] : '');
    }).replace(/미세한 오류/g, '경미한 불일치').replace(/판정 보정/g, '주요 불일치');
  }
  // 영어 화면 문구: 이미 'First / Second AI rater' 인 곳은 그대로 (두 번 적용해도 같은 결과)
  function modTermsEn(s) {
    return String(s == null ? '' : s).replace(/(First |Second )?AI (rater|audit)/g, function (m, pre, w) {
      return pre ? m : (w === 'rater' ? 'First AI rater' : 'Second AI rater');
    }).replace(/\b(the |The )audit\b/g, '$1Second AI rater').replace(/minor error/g, 'minor disagreement');
  }
  function modTerms(s) { return uiLang() === 'en' ? modTermsEn(s) : modTermsKo(s); }
  function t(key, vars) {
    if (!I18N.t) return key;
    var on = modOn(), out = I18N.t(on && MOD_KEY[key] ? MOD_KEY[key] : key, vars);
    return on ? modTerms(out) : out;
  }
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
    // 세트 v11~: o.mod = {label, hint, en:{label, hint}} 가 있으면 그 문구 (뜻이 달라지는 이유 선택지 · 마무리 질문), 없으면 용어만 바꿈
    if (modOn() && o.mod) {
      var mv = uiLang() === 'en' && o.mod.en && o.mod.en[k] != null ? o.mod.en[k] : o.mod[k];
      if (mv != null) v = mv;
    }
    return modOn() ? modTerms(pick(v)) : pick(v);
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
  var PREF_REASONS = CFG.PREF_REASONS || {};   // 사전 검증의 '어느 쪽이 더 낫습니까?' 이유 (rater_compare / audit_compare / same)
  var PROFILE = CFG.PROFILE_FIELDS || [];
  var END_ITEMS = CFG.END_ITEMS || [];
  var ELIG = CFG.ELIGIBILITY;
  // 답 번호 이름·Phase 이름은 임상 수용성 평가와 같은 문구 (i18n/ca.js ca.instrument.*)
  function qLabel(q) { return t('ca.instrument.q.' + q); }
  function phaseName(n) { return 'Step ' + n + ' · ' + t('ca.instrument.p' + n + '.title'); }
  var PHASE_GROUPS = [
    [2, ['2.1', '2.2', '2.3']],
    [3, ['3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8']],
    [4, ['4.1', '4.2', '4.3']],
    [5, ['5.1', '5.2', '5.3', '5.4']]
  ];
  var ALL_Q = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4'];
  var END_BY_ID = {}; END_ITEMS.forEach(function (f) { END_BY_ID[f.id] = f; });
  // 마무리 문항: 사전 검증 Part(세트 v6~)는 묻지 않음 (본평가 방식에 대한 문항이므로) — 의견 칸만. 본평가(main · audit_check)는 묻는다
  function endItems() { return isTracks() && pilotKind(sessKind()) ? [] : END_ITEMS; }
  var PROFILE_BY_ID = {}; PROFILE.forEach(function (f) { PROFILE_BY_ID[f.id] = f; });

  // Part(배정 단위): 활성 세트의 data/design.js (T2D_DESIGN.gc.parts) → 없거나 이 세트의 데이터와 맞지 않으면 gc-config.js PARTS
  function validParts(list) {
    return Array.isArray(list) && list.length > 0 && list.every(function (p) {
      return p && p.id && Array.isArray(p.sequences) && p.sequences.length > 0 && p.sequences.every(function (seq) {
        return Array.isArray(seq) && seq.length > 0 && seq.every(function (k) { return !!(G && G.units && G.units[k] && DATA && DATA.outputs && DATA.outputs[outKey(k)]); });
      });
    });
  }
  // 트랙 세트(v6~): 답변 묶음(unit)의 키는 Part 마다 다를 수 있음 ('RC/P051_claude') — 보여 줄 CDSS 답변은 unit.out (없으면 키 그대로)
  function isTracks() { return !!(G && G.tracks); }
  function outKey(k) { var u = G && G.units && G.units[k]; return (u && u.out) || k; }
  function outOf(k) { return DATA.outputs[outKey(k)]; }
  // Part 의 종류: main(본평가) · audit_check(본평가, 세트 v7~) · rater_compare · audit_compare (사전 검증). kind 가 없는 Part(세트 v1–v5) = main
  function partKind(p) { return (p && p.kind) || 'main'; }
  function pilotKind(k) { return k === 'rater_compare' || k === 'audit_compare'; }
  // 사전 검증 Part 공개 여부: assets/features.js T2D_FEATURES.gc_pilot (없으면 공개). 숨긴 Part 도 진행 중 세션은 이어서 할 수 있음
  function pilotOn() { var F = window.T2D_FEATURES; return !F || F.gc_pilot !== false; }
  function partVisible(p) { return !!p && (!p.pilot || pilotOn()); }
  function resolveParts() {
    var d = window.T2D_DESIGN, fromDesign = d && d.gc && d.gc.parts;
    if (validParts(fromDesign) && (!d.set_id || d.set_id === setOf(G, DATA))) return fromDesign;
    // gc-config.js 의 기본 Part = 세트 v1 의 Part: 불러온 자료에 맞을 때만. 맞지 않으면 Part 없음 (없는 답변으로 시작하지 않는다;
    // 이전 세트는 ensureSet 이 design.js 까지 다시 시도한 뒤 '다시 시도' 화면, 저장된 세션은 그대로)
    return validParts(CFG.PARTS) ? CFG.PARTS : [];
  }
  var PARTS = resolveParts();
  // 활성 세트의 Part (부팅 전 — ensureSet 이 보관된 세트의 자료로 바꾸기 전에 남겨 둠): 이전 세트의 세션을 마친 화면이 새 방식의
  //   검증을 고르게 할 때 (renderDone, 결정 D1). n = 판정 수 (audit_check 는 0 — 시간만)
  var ACTIVE_PARTS = (function () {
    try {
      return PARTS.map(function (p) { return { p: p, n: partKind(p) === 'audit_check' ? 0 : partItemCount(p) }; });
    } catch (_) { return []; }
  })();
  function partById(id) { for (var i = 0; i < PARTS.length; i++) if (PARTS[i].id === id) return PARTS[i]; return null; }
  function partLabel(p) { return p ? pick(p.label) : ''; }
  function visibleParts() { return PARTS.filter(partVisible); }
  // 시작 화면의 묶음: 사전 검증(pilot) / 본평가 — 마친 뒤 '이어서 하기'도 같은 묶음 안에서만
  function partGroup(p) { return p && p.pilot ? 'pilot' : 'main'; }
  function sessKind() { return partKind(partById(S && S.part)); }
  // 세트 v7~ audit_check 세션: 모델(답변)마다 조합 하나를 고르고 그 조합의 판정만 확인 (모델 A–D = 이 세션의 답변 순서)
  function isAKSess() { return isTracks() && sessKind() === 'audit_check'; }
  // 세트 v8~ 화면 (GC_DATA.screen 'ak8', PI 2026-12-07): ③ 의 자기 근거 토글 · 감점 기준 글머리표 · 국문 번역 + 원문 · 처방 순서 등.
  //   v7 세션(screen 없음)의 화면은 그대로 (docs/GC_CONTRACT.md "Set v8")
  //   세트 v9 (ak9) 도 ak8 의 흐름(조합 고르기 · 바꾸기 · 뒤로 가기 · 감점 문구 …)을 그대로 쓰고, 판정 화면의 근거만 다르다 (isAK9)
  function isAK8() { return isAKSess() && !!G && (G.screen === 'ak8' || G.screen === 'ak9'); }
  // 세션 전(시작 화면)에도: 불러온 세트의 화면이 ak8 (또는 ak9) 인지 (Part 카드 · 진행 방법의 문구)
  function ak8Data() { return !!G && (G.screen === 'ak8' || G.screen === 'ak9'); }
  // 세트 v9~ 화면 (GC_DATA.screen 'ak9', PI 2026-12-09 「채점은 채점의 인용 근거 / 감점 근거 … 감사는 감사의 인용근거 감점근거 …
  //   별도로 … 같은곳에 배치하지마세요」): Part 문서 형식 5 — AI 블록(AI 채점 · AI 감사 · 감사의 독립 채점)마다 자기 감점 조건 ·
  //   감점하지 않는 경우 · 답 인용 · 기록 인용 · 근거. 근거는 그 근거를 든 블록 안에만 보인다 (docs/GC_CONTRACT.md "Set v9")
  function isAK9() { return isAKSess() && !!G && G.screen === 'ak9'; }
  function ak9Data() { return !!G && G.screen === 'ak9'; }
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
  //   AI Audit 비교 검증(audit_compare, 세트 v6~): 화면의 감사 1 = 자리 A, 감사 2 = 자리 B 이고, 어느 감사가 A 에 보일지는 item.left 와 세션 패턴
  function auditFlipped(item) {
    if (!item || srcAudits(item).length !== 2) return false;
    if (item.left === 1 || item.left === 2) return idxAt(item, 'A') === 1;
    if (item.audit_first !== 1 && item.audit_first !== 2) return false;
    return (S && S.audit_pattern === 1 ? 3 - item.audit_first : item.audit_first) === 2;
  }
  // 사전 검증(세트 v6~)의 화면 자리 A·B: 자리 pos 에 보이는 쪽의 index (item.raters / item.audits).
  //   item.left (1|2) = 패턴 0 에서 A 에 보이는 쪽의 정체 (r1/r2 · a1/a2 = index + 1), 세션 패턴(S.audit_pattern) 1 이면 반대
  //   — 패턴은 세션 시작 때 정해져 바뀌지 않음
  function sidePattern() { return S && S.audit_pattern === 1 ? 1 : 0; }
  function idxAt(item, pos) { var a = (item && item.left === 2 ? 1 : 0) ^ sidePattern(); return pos === 'B' ? 1 - a : a; }
  function srcOf(item, n) { n = n || 1; return auditFlipped(item) ? 3 - n : n; }   // 화면 n 번째 감사 = 보고서의 감사 srcOf
  function posOf(item, s) { return auditFlipped(item) ? 3 - s : s; }               // 보고서의 감사 s = 화면 posOf 번째
  function auditsOf(item) { var a = srcAudits(item); return auditFlipped(item) ? [a[1], a[0]] : a; }
  function auditOf(item, n) { return auditsOf(item)[(n || 1) - 1]; }
  function nAudItem(item) { return item && item.raters ? 0 : srcAudits(item).length; }   // AI Rater 비교 검증 = 감사 질문 없음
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
    if (isTracks()) return 1;   // 트랙 세트: 본평가 = 감사 1개 (AI Audit 비교 검증은 자기 화면·문구를 씀)
    var mx = 1;
    Object.keys((G && G.units) || {}).forEach(function (k) {
      (G.units[k].items || []).forEach(function (it) { var n = nAudItem(it); if (n > mx) mx = n; });
    });
    return mx;
  }
  function multiAud() { return nAud() > 1; }
  function auditName(n) { return multiAud() ? t('gc.audit.nameN', { n: n }) : t('gc.audit.name'); }
  function instrumentVersion() {   // 감사 수 ('1' · '2'), 감사가 둘이고 제시 순서를 바꾸는 세트(v5~)는 '2o', 트랙 세트(v6~)는 Part 의 kind
    var V = CFG.INSTRUMENT_VERSIONS || {}, k = String(nAud());
    if (isTracks()) {
      var sk = sessKind(), tk = sk === 'rater_compare' ? 'rc6' : sk === 'audit_compare' ? 'ac6' : sk === 'audit_check' ? (isMod() && V.ak11 ? 'ak11' : isAK9() && V.ak9 ? 'ak9' : isAK8() && V.ak8 ? 'ak8' : 'ak7') : 'main6';
      return V[tk] || CFG.INSTRUMENT_VERSION || '';
    }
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
    // 세트 v9~ (gc.show_minutes false → Part minutes null, PI 2026-12-09 「예상시간은 굳이 넣지마세요」): 시간을 쓰지 않음 ('')
    if (p && mm === null) return '';
    // 두 끝이 같으면 한 값 ('약 40분', 세트 v8) — 세트 v1–v7 의 시간은 모두 범위라 그대로
    if (Array.isArray(mm) && mm.length === 2 && mm[0] > 0 && mm[1] >= mm[0]) {
      return Number(mm[0]) === Number(mm[1]) ? t('gc.min.about', { m: mm[0] }) : t('gc.min.range', { lo: mm[0], hi: mm[1] });
    }
    var m = n * (Number(CFG.MINUTES_PER_ITEM) || 1);
    if (m <= 5) return t('gc.min.about', { m: 5 });
    var lo = Math.floor(m / 5) * 5;
    return t('gc.min.range', { lo: lo, hi: lo + 5 });
  }
  function nVerdicts(n) { return t(n === 1 ? 'gc.n.verdict1' : 'gc.n.verdicts', { n: n }); }
  function comboName(n) { return n ? t('gc.combo.n', { n: n }) : 'Step 1'; }
  function urlPart() { var v = String(params.get('part') || '').toUpperCase(); return partVisible(partById(v)) ? v : ''; }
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
      preview: PREVIEW_SET ? true : undefined,   // 미리 보기 세션: 서버로 아무것도 보내지 않음 (이어서 할 때도)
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
      if (!s || s.v !== 2) return null;
      if (s.screen === 'starting') {
        // 다른 탭(창)이 지금 시작하고 있으면 정리하지 않고 기다린다 (renderWaitStart · watchStart — 결과 RS1)
        if (startingElsewhere(s)) { WAIT_START = String(s.session_id || ''); return null; }
        settleStarting(s); ssSet(STARTING_SS, ''); return null;
      }
      // 지금 불러온 세트 자료가 그 세션의 세트가 아니면 그 자료로 열지 않는다 (ensureSet 이 그 세트를 불러오지 못한 경우)
      // (세트 id 꼴이 아니면 불러올 세트가 없으므로 '다시 시도' 화면 대신 새로 시작)
      var sid = String(s.set_id || 'v1');
      if (sid !== setOf(G, DATA)) { if (SET_ID_RE.test(sid)) SET_LOAD_FAILED = sid; return null; }
      if (!partById(s.part)) return null;
      if (s.order && s.order.some(function (k) { return !G.units[k] || !DATA.outputs[outKey(k)]; })) return null;
      return s;
    } catch (_) { return null; }
  }
  // 다른 탭(창)이 지금 시작하고 있는 세션: 'starting' (순서 배정 응답을 기다리는 몇 초 — 최대 START_TIMEOUT_MS)을 이 탭이 열면, 그
  //   시작을 초안으로 되돌리지(settleStarting) 않고 그 탭이 시작을 마칠 때까지 기다린다 (결과 RS1 — 같은 다음 Part 시작 화면을 연 두
  //   창 중 한 창에서 시작하면 다른 창이 다시 열리며 그 시작을 되돌려, 시작한 창이 멈추고 서버에 시작만 한 세션이 남았다). 이 탭이
  //   시작한 것(sessionStorage gc:starting — 시작 도중 이 탭을 다시 불러온 경우)이거나 시작한 지 START_TIMEOUT_MS + 5초가 지났으면
  //   (그 탭이 닫힘) 예전과 같이 정리한다
  var STARTING_SS = 'gc:starting';
  var START_WAIT_MS = START_TIMEOUT_MS + 5000;
  var WAIT_START = '';   // 기다리는 세션 id (renderWaitStart)
  function startAge(s) { var t0 = Date.parse((s && (s.started_at || s.created_at)) || ''); return isNaN(t0) ? Infinity : Date.now() - t0; }
  //   서버로 보내지 않는 세션(미리 보기 · 서버 주소 없음)은 순서를 이 기기에서 바로 정하므로 저장된 'starting' 은 언제나 멈춘 것
  function startingElsewhere(s) {
    if (!s || s.screen !== 'starting' || !s.session_id || !online(s) || ssGet(STARTING_SS) === String(s.session_id)) return false;
    var age = startAge(s);
    return age > -5000 && age < START_WAIT_MS;
  }
  // 기다리는 동안: 그 세션이 저장소에서 바뀌면(시작을 마침 → 하던 검증 질문 · 지워짐) 또는 기다릴 시간이 지나면 다시 연다
  function watchStart() {
    var done = false;
    var again = function () { if (done) return; done = true; if (RESTART_PENDING) reloadForRestart(); else location.reload(); };
    var cur = readStored();
    if (!cur || cur.session_id !== WAIT_START || cur.screen !== 'starting') { again(); return; }
    window.addEventListener('storage', function (e) {
      if (e.key !== STORE_KEY) return;
      var o = null;
      try { o = JSON.parse(e.newValue || 'null'); } catch (_) {}
      if (!o || o.session_id !== WAIT_START || o.screen !== 'starting') again();
    });
    setTimeout(again, Math.max(300, Math.min(START_WAIT_MS, START_WAIT_MS - startAge(cur)) + 300));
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
  // 다른 탭(페이지)이 이미 보낸 응답(stored.sent_ids)은 이 탭의 보관함에서도 뺀다 (같은 응답을 다시 보내지 않게)
  function dropDelivered(target, sentIds) {
    if (!sentIds || !sentIds.length || !target.outbox) return;
    var sent = {}, have = {};
    sentIds.forEach(function (id) { sent[id] = 1; });
    target.outbox = target.outbox.filter(function (x) { return !(x && sent[x.msg_id]); });
    (target.sent_ids || []).forEach(function (id) { have[id] = 1; });
    target.sent_ids = (target.sent_ids || []).concat(sentIds.filter(function (id) { return !have[id]; })).slice(-300);
  }
  // 하던 검증을 묻는 동안(askResume)은 저장하지 않는다 (이어서 하기를 고르면 그때부터). 단, 그동안 보낸 응답만은 저장소의 세션에
  //   반영한다 (persistSent — 보관함에서 빼고 sent_ids 에 넣음; rev·writer 는 그대로 두어 다른 탭이 멈추지 않음). 그러지 않으면 다음에
  //   열 때(또는 처음부터 다시 하기로 보관함에 옮길 때) 이미 보낸 응답을 다시 보낸다
  var askResume = false;
  function persistSent(sess) {
    if (!sess || sess !== S || staleTab) return;
    try {
      var stored = readStored();
      if (!stored || stored.v !== 2 || stored.session_id !== sess.session_id) return;
      var n0 = (stored.outbox || []).length, k0 = (stored.sent_ids || []).length;
      if (!stored.outbox) stored.outbox = [];
      dropDelivered(stored, sess.sent_ids || []);
      if (stored.outbox.length === n0 && (stored.sent_ids || []).length === k0) return;
      localStorage.setItem(STORE_KEY, JSON.stringify(stored));
    } catch (_) {}
  }
  // 이 페이지가 이미 쓰거나 읽은 세션(lastRev > 0)이 저장소에서 지워졌거나 다른 세션으로 바뀌었는지: 다른 페이지가 처음부터 다시
  //   하기(?restart=1 · 「처음부터 다시 하기」)나 새 세션 시작으로 바꾼 것 — 뒤로 가기 캐시(bfcache)에서 되살아난 페이지가 그 위에 옛
  //   세션을 쓰면 새 세션(과 그 미전송 응답)이 사라진다. 이 페이지가 스스로 바꿀 때(restartFresh · restart(nextPart))는 lastRev = 0
  function lostSession() {
    if (!S || lastRev <= 0) return false;
    var stored = readStored();
    return !stored || stored.session_id !== S.session_id;
  }
  function save() {
    if (!S || staleTab || askResume) return;
    try {
      if (lostSession()) { becomeStale(true); return; }
      var stored = readStored();
      var same = stored && stored.session_id === S.session_id;
      if (same && stored.writer && stored.writer !== TAB_ID && (stored.rev || 0) > lastRev) {
        // 다른 탭이 이 세션을 더 진행함 → 그 상태를 유지하고, 이 탭의 미전송 응답만 넘겨준 뒤 이 탭은 멈춘다
        mergeOutbox(stored, S.outbox);
        localStorage.setItem(STORE_KEY, JSON.stringify(stored));
        becomeStale();
        return;
      }
      if (same) { dropDelivered(S, stored.sent_ids); mergeOutbox(S, stored.outbox); }
      S.rev = Math.max(S.rev || 0, same ? (stored.rev || 0) : 0) + 1;
      S.writer = TAB_ID;
      localStorage.setItem(STORE_KEY, JSON.stringify(S));
      lastRev = S.rev;
    } catch (_) {}
  }
  // gone = 이 페이지의 세션이 저장소에서 지워졌거나 다른 세션으로 바뀜 (그 밖 = 다른 탭이 같은 세션을 더 진행함)
  var staleGone = false;
  function becomeStale(gone) {
    if (staleTab) return;
    staleTab = true;
    staleGone = !!gone;
    if (gone) handOver();
    closeRef();
    closeDrawer();
    closeConfirm();   // 세트 v8 조합 바꾸기 확인 창: 멈춘 탭에서는 「바꾸기」가 아무것도 하지 않으므로 닫는다 (리뷰 B1)
    render();
  }
  // 이 페이지의 세션이 저장소에서 지워졌거나 다른 세션으로 바뀌었을 때: 이 페이지의 메모리에만 있는 보내지 못한 응답을 잃지 않도록
  //   넘겨준다 — 그 세션이 보관(gc:parked:v2:<id>)되었으면 그 보관본에, 아니면 gc:state:v2:unsent (msg_id 로 중복 없이; 이 탭이 이미
  //   보낸 것은 빼고). 서버로 보내지 않는 세션(미리 보기 · 서버 주소 없음)은 넘기지 않는다
  function handOver() {
    if (!S || !online(S)) return;
    var sent = sentSet(S.sent_ids);
    var ob = (S.outbox || []).filter(function (x) { return x && x.msg_id && !sent[x.msg_id]; });
    if (!ob.length) return;
    try {
      var pk = PARK_PREFIX + String(S.session_id || 'unknown'), praw = localStorage.getItem(pk), ps = praw ? JSON.parse(praw) : null;
      if (ps && ps.v === 2 && ps.session_id === S.session_id) {
        if (!ps.outbox) ps.outbox = [];
        mergeOutbox(ps, ob);
        localStorage.setItem(pk, JSON.stringify(ps));
        return;
      }
    } catch (_) {}
    writeUnsent(mergeUnsent(readUnsent(), ob));
  }
  window.addEventListener('storage', function (e) {
    // 다음 Part 이어서 하기 시작 화면(초안)을 보이는 중에 다른 탭이 그 초안을 지움 (첫 화면 카드로 새로 시작 · 그 탭에서 시작함): 이 화면의
    //   초안(앞 Part 의 못 보낸 응답 포함 — 이미 보관함이나 새 세션으로 옮겨짐)으로 시작하거나 다시 저장하지 않도록, 저장소의 지금 상태로
    //   다시 연다. 지워진 것이 이 화면의 초안일 때만 (같은 linked — 다른 종류 · 다른 세션의 초안은 이 화면과 관계없음, 결과 N3; 미리 보기
    //   초안은 옮겨 둔 자리 gc:preview:draft:v2 에 있을 수도 있음 — writeDraftSlot). 다른 창이 그 초안으로 세션을 시작한 것이면 다시 연 이
    //   화면은 그 창이 시작을 마칠 때까지 기다린다 (load() · startingElsewhere — 결과 RS1)
    if ((e.key === DRAFT_KEY || (PREVIEW_SET && e.key === PREVIEW_DRAFT_KEY)) && e.newValue === null && !S && !staleTab && booted && draft && draft.linked) {
      var od = null;
      try { od = JSON.parse(e.oldValue || 'null'); } catch (_) {}
      if (!od || od.linked !== draft.linked) return;
      draft.pending = []; draft.linked = null;
      location.reload();
      return;
    }
    if (e.key !== STORE_KEY || staleTab || !S) return;
    try {
      var o = e.newValue === null ? null : JSON.parse(e.newValue);
      // 지워졌거나 다른 세션이 저장됨(다른 탭의 처음부터 다시 하기 · 새 세션 시작): 지금 저장된 것을 다시 읽어 확인한 뒤 멈춘다
      //   (그 사이에 이 세션이 다시 저장되었으면 늦게 온 이전 이벤트이므로 무시)
      if (!o || o.session_id !== S.session_id) {
        var now0 = readStored();
        if (!now0 || now0.session_id !== S.session_id) becomeStale(true);
        return;
      }
      // 하던 검증을 묻는 동안: 같은 세션을 다른 탭이 저장해도 멈추지 않는다 (이어서 하기 · 처음부터 다시 하기를 고를 때 다시 읽음).
      //   단 다른 탭(창)이 이 세션을 '이어서 하기'로 연 경우(metrics.resumes 가 늘어남)는 그곳에서 계속하는 것이므로 이 탭은 멈춘다
      //   (다른 탭에서 진행 중 · 「이 탭에서 이어서 하기」 — 예전과 같음)
      if (askResume) {
        if (((o.metrics || {}).resumes || 0) > ((S.metrics || {}).resumes || 0)) becomeStale();
        return;
      }
      if (!o.writer || o.writer === TAB_ID) return;
      // 이미 읽었거나 덮어쓴 이전 기록에 대한 늦은 이벤트(새로고침·새 탭 직후)는 무시
      if ((o.rev || 0) <= lastRev) return;
      var cur = readStored();
      if (cur && cur.writer === TAB_ID) return;
      becomeStale();
    } catch (_) {}
  });
  // 확인 창(window.confirm)이 떠 있던 동안 다른 탭(창)이 바꾼 저장소는 창이 닫힌 직후에는 이 페이지에서 아직 옛 값으로 읽힌다 (Chromium:
  //   바뀐 값과 그 storage 이벤트가 수십 ms 뒤에 함께 도착 — 다음 작업(setTimeout 0)으로는 부족함, 결과 robust-F1). 확인 뒤의 동작은
  //   그 이벤트가 다 도착한 뒤에: 최소 300 ms, 그리고 마지막 storage 이벤트 뒤 150 ms 동안 조용할 때 (최대 2 초). 그사이 도착한 이벤트는
  //   위의 리스너가 처리한다 (이 세션이 지워졌거나 다른 세션이면 이 탭은 멈춤 → fn 은 staleTab 을 보고 아무것도 하지 않음)
  var lastStorageEvt = 0;
  window.addEventListener('storage', function () { lastStorageEvt = Date.now(); }, true);
  function afterDialog(fn) {
    var t0 = Date.now();
    (function wait() {
      var now = Date.now();
      if (now - t0 >= 2000 || (now - t0 >= 300 && now - lastStorageEvt >= 150)) { fn(); return; }
      setTimeout(wait, 50);
    })();
  }
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }

  // Intro draft (before a session exists)
  function emptyDraft() {
    return {
      eligible: '', name: '', fields: {}, missing: [], part: URL_PART, consent: false, consent_at: null, consent_inherited: false,
      linked: null, done_parts: [], evaluator_id: null, prev_patients: [], prev_outs: [], pending: [], introBucket: emptyBucket(),
      set_id: setOf(G, DATA)   // 이어서 하기 초안의 세트 (없는 이전 초안 = v1)
    };
  }
  function loadDraft() {
    try {
      var d = pageDraft();
      if (!d || !d.linked || archivedDraft(d)) return null;   // 이전 세트의 초안은 실제 링크에서 쓰지 않음 (결정 D6)
      // 다른 종류의 초안(미리 보기 링크의 실제 초안)은 쓰지 않는다: 여기서 시작하면 미리 보기 세션이 되어 실제 검증자의 다음 Part 가
      //   보내지지 않음 (결과 LC-1 — 실제 초안은 실제 링크에서; 실제 링크의 미리 보기 초안은 separatePreview 가 옮겨 둠)
      if (!!d.preview !== !!PREVIEW_SET) return null;
      var base = emptyDraft();
      if (!d.set_id) d.set_id = 'v1';             // set_id 가 없는 이전 초안 = 세트 v1
      var oldDraft = !Array.isArray(d.missing);   // v1 페이지가 저장한 초안: missing 이 없음 → 아래에서 다시 계산
      Object.keys(base).forEach(function (k) { if (d[k] === undefined) d[k] = base[k]; });
      if (!d.fields || typeof d.fields !== 'object') d.fields = {};
      if (oldDraft) d.missing = unansweredProfile(d.fields);
      d.introBucket = emptyBucket();
      if (!partVisible(partById(d.part)) || d.done_parts.indexOf(d.part) >= 0) d.part = '';
      return d;
    } catch (_) { return null; }
  }
  function saveDraft() {
    if (S || !draft.linked) return;
    draft.set_id = setOf(G, DATA);
    try { writeDraftSlot(draft); } catch (_) {}
  }
  // 초안 자리(gc:draft:v2)는 실제 초안과 미리 보기 초안(preview: true)이 함께 쓴다. 한 종류가 다른 종류의 초안을 지우거나 덮어쓰지
  //   않는다 (결과 N3 — 미리 보기 세션을 시작하면 이 기기의 실제 '다음 Part 이어서 하기' 초안과 그 안의 앞 Part 못 보낸 응답이 지워졌다):
  //   실제 초안이 있는 자리에 미리 보기 초안을 쓰면 미리 보기 초안은 옮겨 두는 자리(gc:preview:draft:v2 — separatePreview 가 쓰는 곳)로,
  //   미리 보기 초안이 있는 자리에 실제 초안을 쓰면 그 미리 보기 초안을 먼저 그 자리로 옮긴다 (실제가 우선). 실패하면 예외
  function storedDraft() { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (_) { return null; } }
  // 이 페이지 종류의 초안이 있을 자리: 미리 보기 페이지에서 자리에 실제 초안이 있으면 옮겨 둔 미리 보기 초안 → { d, key }
  function pageDraftAt() {
    var d = storedDraft();
    if (PREVIEW_SET && d && d.linked && !d.preview) {
      try { return { d: JSON.parse(localStorage.getItem(PREVIEW_DRAFT_KEY) || 'null'), key: PREVIEW_DRAFT_KEY }; } catch (_) { return { d: null, key: PREVIEW_DRAFT_KEY }; }
    }
    return { d: d, key: DRAFT_KEY };
  }
  function pageDraft() { return pageDraftAt().d; }
  function writeDraftSlot(d) {
    var cur = storedDraft(), raw = JSON.stringify(d);
    if (cur && cur.linked && !!cur.preview !== !!d.preview) {
      if (d.preview) { localStorage.setItem(PREVIEW_DRAFT_KEY, raw); return; }
      localStorage.setItem(PREVIEW_DRAFT_KEY, JSON.stringify(cur));
    }
    localStorage.setItem(DRAFT_KEY, raw);
  }
  // 세션을 시작했을 때 그 종류(preview)의 초안(linked = 그 초안이 이어 가는 세션 — 이어서 하기가 아닌 시작이면 없음)을 지운다: 자리에
  //   다른 종류의 초안이나 다른 초안(다른 탭이 쓴 것 · 정리하지 못한 이전 세트의 초안)이 있으면 그대로 둔다. 미리 보기 초안이면 옮겨 둔
  //   자리의 같은 초안도
  function removeDraftSlot(preview, linked) {
    var cur = storedDraft();
    if (!cur || !cur.linked || (!!cur.preview === !!preview && !!linked && cur.linked === linked)) localStorage.removeItem(DRAFT_KEY);
    if (preview && linked) {
      var pd = null;
      try { pd = JSON.parse(localStorage.getItem(PREVIEW_DRAFT_KEY) || 'null'); } catch (_) {}
      if (pd && pd.linked === linked) localStorage.removeItem(PREVIEW_DRAFT_KEY);
    }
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
    if (!partVisible(partById(draft.part)) || draft.done_parts.indexOf(draft.part) >= 0) return [t('gc.err.part'), '.part-grid'];
    if (!draft.consent) return [t('gc.err.consent'), '#evConsent'];
    return null;
  }

  var S = null;   // 저장된 진행 상태는 부팅(boot) 때 불러온다 (세트 보관본을 먼저 불러와야 할 수 있음)
  var STEPS = [];   // [{u, i}] — i = -1 은 답변(unit) 안내 화면 · 조합 묶음 순서(트랙 세트)에서는 {u, i, g} 이고 i = -1 은 묶음 안내 화면
  var ORD = {};     // 'u:i' → 화면에 보이는 판정 순번 (1부터)
  // 트랙 세트(v6~): 판정을 조합 묶음(item.group) 순서로 보여 준다 — 묶음 1 의 판정 (답변 순서대로, 답변마다 그 조합의 판정들) → 묶음 2 → …
  //   (PI 2026-12-05: 조합이 매번 바뀌지 않게, 조합 1 부터 차례로). 묶음이 없는 세트는 이전과 같은 답변 순서.
  function groupOrder() { return !!(S && S.order && isTracks() && S.order.some(function (k) { return unitItems(k).some(function (it) { return !!it.group; }); })); }
  function groupOf(it) { return it.group || it.combo || 0; }
  function buildSteps() {
    STEPS = []; ORD = {};
    if (!S || !S.order) return;
    if (isAKSess()) {
      // audit_check (세트 v7~): 모델마다 조합 고르기 → 고른 조합의 판정들. 아직 고르지 않은 모델은 판정 단계가 없다.
      S.order.forEach(function (k, u) {
        if (isMod() && firstOfPatient(u)) STEPS.push({ u: u, i: -1, r: true });   // 세트 v11: 그 환자의 첫 답변 = 환자 기록을 먼저 (r)
        STEPS.push({ u: u, i: -1, c: true });
        if (isMod()) { combosOf(u).forEach(function (cc) { akIdx(k, cc).forEach(function (i) { STEPS.push({ u: u, i: i }); }); }); return; }
        var c = chosenCombo(u);
        if (c) akIdx(k, c).forEach(function (i) { STEPS.push({ u: u, i: i }); });
      });
    } else if (groupOrder()) {
      var gs = [];
      S.order.forEach(function (k) { unitItems(k).forEach(function (it) { if (gs.indexOf(groupOf(it)) < 0) gs.push(groupOf(it)); }); });
      gs.sort(function (a, b) { return a - b; });
      gs.forEach(function (g) {
        STEPS.push({ u: 0, i: -1, g: g });
        S.order.forEach(function (k, u) {
          unitItems(k).forEach(function (it, i) { if (groupOf(it) === g) STEPS.push({ u: u, i: i, g: g }); });
        });
      });
    } else {
      S.order.forEach(function (k, u) {
        STEPS.push({ u: u, i: -1 });
        unitItems(k).forEach(function (_, i) { STEPS.push({ u: u, i: i }); });
      });
    }
    var n = 0;
    STEPS.forEach(function (st) { if (st.i >= 0) ORD[st.u + ':' + st.i] = ++n; });
  }

  function curStep() { return STEPS[S.stepIdx] || STEPS[0]; }
  function curItem() { var st = curStep(); return (st && st.i >= 0) ? unitItems(S.order[st.u])[st.i] : null; }
  function onItem() { return !!(S && S.screen === 'eval' && !staleTab && curItem()); }
  function itemOrder(u, i) {
    if (ORD[u + ':' + i]) return ORD[u + ':' + i];
    var n = 0;
    for (var k = 0; k < u; k++) n += unitItems(S.order[k]).length;
    return n + i + 1;
  }
  // 조합 묶음 순서: 묶음 번호들 · 지금 단계의 묶음이 몇 번째인지 · 그 묶음의 판정 단계들
  function groupList() { var gs = []; STEPS.forEach(function (st) { if (st.g && gs.indexOf(st.g) < 0) gs.push(st.g); }); return gs; }
  function groupSteps(g) { return STEPS.filter(function (st) { return st.g === g && st.i >= 0; }); }
  function totalItems() {
    if (isAKSess()) return sessItems().length;   // audit_check: 고른 조합의 판정만 (고르기 전의 모델은 0)
    return (S.order || []).reduce(function (a, k) { return a + unitItems(k).length; }, 0);
  }
  function nUnits() { return (S && S.order) ? S.order.length : 2; }
  function partSeqs() { var p = partById(S && S.part); return p ? p.sequences : PARTS[0].sequences; }

  // ---- 세트 v7~ audit_check: 모델(답변)마다 처방 조합 하나를 고르고 그 조합의 판정만 확인 (docs/GC_CONTRACT.md "Combination choice") ----
  //   S.choices[답변 키] = { combo, chosen_at, choice_ms, details_opened: [조합 번호…], changes } — 「조합 k로 시작」을 누르면 잠김 (바꿀 수 없음)
  //   S.picks[답변 키]   = { combo, changes, details_opened } — 잠그기 전 화면의 선택 (진행 상태에만; 응답에는 choices 만 보냄)
  //   단계(STEPS): 모델마다 {u, i: -1, c: true}(조합 고르기) → 고른 조합의 판정 {u, i} (읽는 순서: 문항 번호 → 항목 id)
  //   화면 이름 '모델 A–D' = 이 세션의 답변 순서 (모델 이름·run id 는 화면에 없음)
  //   세트 v8 (ak8, PI 2026-12-07): Part = 모델 2개 × 환자 2명 → 글자는 모델마다 (이 세션의 순서에서 처음 보인 모델 = A, 다른 모델 = B;
  //   두 환자의 같은 모델은 같은 글자). 진행 표시는 답변 자리('2/4')를 그대로 쓴다. 모델 = G.units[k].model (화면에는 글자만)
  function unitModel(k) { var x = G && G.units && G.units[k]; return (x && x.model) || outKey(k); }
  function modelLetter(u) {
    if (isAK8() && S && S.order && S.order[u]) {
      var ms = [];
      for (var i = 0; i <= u; i++) { var mi = unitModel(S.order[i]); if (ms.indexOf(mi) < 0) ms.push(mi); }
      var at = ms.indexOf(unitModel(S.order[u]));
      return 'ABCDEFGH'.charAt(at) || String(at + 1);
    }
    return 'ABCDEFGH'.charAt(u) || String(u + 1);
  }
  // 답변 u 의 가상 환자 id · 이 세션에서 그 환자의 첫 답변인지 (세트 v8: 환자마다 첫 답변에 환자 기록 전체)
  function unitPatient(u) { var x = S && S.order && G.units[S.order[u]]; return (x && x.patient) || ''; }
  function firstOfPatient(u) {
    var p = unitPatient(u);
    for (var i = 0; i < u; i++) if (unitPatient(i) === p) return false;
    return true;
  }
  function choiceOf(u) { var k = S && S.order && S.order[u]; return (k && S.choices && S.choices[k]) || null; }
  function chosenCombo(u) { var c = choiceOf(u); return c ? (Number(c.combo) || 0) : 0; }
  // 세트 v11~ 모듈형 흐름 (GC_DATA.flow 'mod', PI 2026-12-09): 답변마다 환자 기록(그 환자의 첫 답변) → 조합 3개 중 하나를 눌러 바로 평가 →
  //   그 조합의 판정(5개)을 마치면 아래 시트에서 「조합 k 평가하기」(더 해 보고 싶은 분) 또는 「다음 모델로」. 평가한 조합은 S.choices[답변].list
  //   [{combo, at, ms, details_opened}] 에 차례로 쌓이고 (S.choices[…].combo = 가장 나중에 고른 조합), 단계 · 셈 · 응답은 평가한 조합 모두를 따른다.
  function isMod() { return isAK9() && !!G && G.flow === 'mod'; }
  function combosOf(u) {
    var c = choiceOf(u);
    if (!c) return [];
    if (isMod()) return (c.list || []).map(function (x) { return Number(x.combo); }).filter(function (x) { return x > 0; });
    return c.combo ? [Number(c.combo)] : [];
  }
  function remainingCombos(u) {
    var n = outOf(S.order[u]).combinations.length, have = combosOf(u), out = [];
    for (var k = 1; k <= n; k++) if (have.indexOf(k) < 0) out.push(k);
    return out;
  }
  // 이 단계 다음에 같은 답변의 단계가 더 없음 (= 평가한 조합 중 마지막 판정)
  function lastOfUnit(idx) { var a = STEPS[idx], b = STEPS[idx + 1]; return !!a && (!b || b.u !== a.u); }
  function pickOf(u) { var k = S && S.order && S.order[u]; return (k && S.picks && S.picks[k]) || null; }
  // 'Q3.4-06' < 'Q3.10-2' 처럼 숫자는 수로 비교
  function natCmp(a, b) {
    var x = String(a || '').match(/\d+|\D+/g) || [], y = String(b || '').match(/\d+|\D+/g) || [];
    for (var i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      if (/^\d/.test(x[i]) && /^\d/.test(y[i])) return Number(x[i]) - Number(y[i]);
      return x[i] < y[i] ? -1 : 1;
    }
    return x.length - y.length;
  }
  // 답변 k 의 조합 c 판정들 (unitItems(k) 안의 index) — 읽는 순서: 문항 번호 → 항목 id
  function akIdx(k, c) {
    var its = unitItems(k), list = [];
    its.forEach(function (it, i) { if (Number(it.combo) === c) list.push(i); });
    return list.sort(function (a, b) { return natCmp(its[a].question, its[b].question) || natCmp(its[a].element, its[b].element) || (a - b); });
  }
  // 모델 u 안에서 판정 i 의 자리: { k: 몇 번째 (1부터), n: 그 모델의 판정 수 } — n 은 조합을 고른 뒤에야 정해진다
  function akPos(u, i) {
    var c = chosenCombo(u);
    if (isMod()) { var it = unitItems(S.order[u])[i]; c = it ? Number(it.combo) : 0; }   // 세트 v11: 판정이 속한 조합 안의 자리
    var list = c ? akIdx(S.order[u], c) : [];
    return { k: list.indexOf(i) + 1, n: list.length };
  }
  // 이 세션에서 셀 판정들 [[u, i, item], …] (화면 순서): audit_check = 고른 조합의 판정만, 그 밖의 세트 = 모든 판정 (이전과 같음)
  function sessItems() {
    var out = [];
    if (!S || !S.order) return out;
    var ak = isAKSess();
    S.order.forEach(function (k, u) {
      if (ak && isMod()) combosOf(u).forEach(function (cc) { akIdx(k, cc).forEach(function (i) { out.push([u, i, unitItems(k)[i]]); }); });
      else if (ak) { var c = chosenCombo(u); if (c) akIdx(k, c).forEach(function (i) { out.push([u, i, unitItems(k)[i]]); }); }
      else unitItems(k).forEach(function (it, i) { out.push([u, i, it]); });
    });
    return out;
  }
  // 응답의 choices: 지금까지 고른 조합 전체 (모델 순서대로) — 백엔드 v9 GC_Choices (요청마다 upsert)
  function choicesList() {
    var out = [];
    (S && S.order || []).forEach(function (k, u) {
      var c = S.choices && S.choices[k];
      if (!c || !c.combo) return;
      var o = { unit: k, unit_order: u + 1, combo: Number(c.combo), chosen_at: c.chosen_at || null,
        choice_ms: c.choice_ms == null ? null : c.choice_ms, details_opened: (c.details_opened || []).slice(), changes: c.changes || 0 };
      // 세트 v8 (ak8): 조합을 바꾼 횟수 · 고른 조합의 이력 [{combo, at}] (GC_Raw 에만 — 백엔드는 모르는 필드를 쓰지 않음)
      if (c.switches != null) o.switches = c.switches;
      // 세트 v11 (모듈형): 평가한 조합 전체 [{combo, chosen_at, choice_ms}] (백엔드 v9.6 은 이것으로 답변마다 평가한 조합을 모두 센다)
      if (Array.isArray(c.list)) o.combos = c.list.map(function (x) { return { combo: Number(x.combo), chosen_at: x.at || null, choice_ms: x.ms == null ? null : x.ms }; });
      if (Array.isArray(c.history)) o.history = c.history.map(function (h) { return { combo: Number(h.combo), at: h.at || null }; });
      out.push(o);
    });
    return out;
  }
  // 이 답변의 조합 c 판정 중 답을 하나라도 고른 것이 있는지 (세트 v8: 조합을 바꿀 때 확인을 물을지)
  function comboTouched(u, c) {
    var k = S.order[u], its = unitItems(k);
    return !!c && akIdx(k, c).some(function (i) {
      var j = S.judgments[its[i].id];
      return !!j && (j.r_agree === true || j.r_agree === false);
    });
  }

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
        // 사전 검증(세트 v6~): rc_verdict = AI Rater 비교의 질문 1 (올바른 판정) · pref = 더 나은 쪽의 화면 자리 'A' / 'B' / 'same'
        rc_verdict: null, pref: null, pref_reasons: [], pref_other: '', pref_ttfd_ms: null,
        answered_at: null,
        active_ms: 0, idle_ms: 0, hidden_ms: 0, wall_ms: 0, ttfd_ms: null, changes: 0, visits: 0, history: [],
        opened: { criterion: false, full_answer: false, basis: false, patient: false, source: false, refs: 0 },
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
  // ---- 트랙 세트(v6~): 판정의 kind = 그 답변 묶음(unit)의 kind (없으면 main) ----
  function kindOf(item) { var u = item && G && G.units && G.units[item.unit]; return (u && u.kind) || 'main'; }
  function isRC(item) { return kindOf(item) === 'rater_compare'; }
  function isAC(item) { return kindOf(item) === 'audit_compare'; }
  function hasPref(item) { var k = kindOf(item); return k === 'rater_compare' || k === 'audit_compare'; }
  function rcDiffer(item) { return !!(item && item.raters && item.raters[0].verdict !== item.raters[1].verdict); }
  // 어느 감사든 AI 채점의 판정을 바꿨는지 (AI Audit 비교의 이유 '보정한 판정이 맞음'을 보일지)
  function acCorrected(item) {
    return srcAudits(item).some(function (a) { return !!(a && a.corrected && a.corrected !== item.rater.verdict); });
  }
  // '어느 쪽이 더 낫습니까?'의 이유 목록: A·B 를 골랐으면 그 kind 의 목록(조건부 이유는 조건이 맞을 때만), '비슷함'이면 same 목록
  function prefList(item, j) {
    if (j && j.pref === 'same') return PREF_REASONS.same || [];
    return (PREF_REASONS[kindOf(item)] || []).filter(function (r) {
      return !r.when || (r.when === 'differ' ? rcDiffer(item) : r.when === 'corrected' ? acCorrected(item) : true);
    });
  }
  function prefDone(item, j) {
    return !!j && (j.pref === 'A' || j.pref === 'B' || j.pref === 'same') && !reasonGap(prefList(item, j), j.pref_reasons, j.pref_other);
  }
  // 화면에 보이는 질문 번호: 본평가 1·2(·3) · AI Rater 비교 1, 2(= 'P') · AI Audit 비교 1, 2-A, 2-B, 3(= 'P')
  function qNo(item, q) {
    if (q === 'P') return isRC(item) ? '2' : '3';
    if (isAC(item) && q !== 1) return '2-' + (q === 2 ? 'A' : 'B');
    return String(q);
  }
  // 화면 자리 이름 (AI Audit 비교: 감사 n = 자리 A·B)
  function posName(n) { return n === 2 ? 'B' : 'A'; }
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
    if (isRC(item)) return !!j && (j.rc_verdict === 'met' || j.rc_verdict === 'deducted');   // AI Rater 비교: 올바른 판정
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
    if (hasPref(item) && !prefDone(item, j)) return false;   // 사전 검증: '어느 쪽이 더 낫습니까?'까지
    return true;
  }
  // 전문의 판정 = 질문 1의 답 (동의 또는 '그대로' → AI 채점 판정, 아니면 고른 판정; AI Rater 비교 = 고른 올바른 판정)
  function physVerdict(item, j) {
    if (!j) return '';
    if (isRC(item)) return j.rc_verdict || '';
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
    var sig;
    if (isRC(item)) sig = [j.rc_verdict || null];
    else {
      var rl = raterReasonList(item);
      sig = [j.r_agree, j.r_agree === false ? [j.r_verdict, pickedCodes(rl, j.r_reasons), hasOther(rl, j.r_reasons) ? String(j.r_other || '').trim() : ''] : 0];
    }
    for (var n = 1; n <= nAudItem(item); n++) {
      var al = auditReasonList(item, n), v = aAgree(j, n), rs = j[AK(n, 'reasons')];
      sig.push(v, v === false ? [pickedCodes(al, rs), hasOther(al, rs) ? String(j[AK(n, 'other')] || '').trim() : ''] : 0);
    }
    if (hasPref(item)) {
      var pl = prefList(item, j);
      sig.push(j.pref || null, [pickedCodes(pl, j.pref_reasons), hasOther(pl, j.pref_reasons) ? String(j.pref_other || '').trim() : '']);
    }
    return JSON.stringify(sig);
  }

  // ---- audit_check 판정 (세트 v7~): 질문은 본평가(v3)와 같음 — 질문 1 AI 채점 → (답하면) AI 감사 → 질문 2 (PI 2026-12-07) ----
  function isAKItem(item) { return kindOf(item) === 'audit_check'; }

  function currentBucket() {
    if (!S) return draft.introBucket;
    if (askResume) return null;   // '하던 검증이 있습니다' 화면: 세션의 시간으로 세지 않음 (아직 이어서 하지 않음)
    if (S.screen === 'starting') return S.metrics.intro;
    if (S.screen === 'eval' && S.order) {
      var st = curStep();
      if (st.i < 0 && st.g) {   // 조합 묶음 안내 화면의 시간 (묶음마다)
        var gm = S.metrics.groups || (S.metrics.groups = {});
        return gm[st.g] || (gm[st.g] = emptyBucket());
      }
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
    // 다시 보일 때 이 페이지의 세션이 이미 다른 페이지에서 바뀌었으면(뒤로 가기 캐시 등) 보내거나 저장하지 않고 멈춘다
    if (!document.hidden && !staleTab && lostSession()) { becomeStale(true); return; }
    if (document.hidden) {
      if (S && S.screen === 'eval' && !staleTab && !askResume && S.order) S.metrics.interruptions = (S.metrics.interruptions || 0) + 1;
      sendProgress();
    } else {
      T.lastInteract = performance.now();
      flush();
    }
    save();
  });
  var unloading = false;
  window.addEventListener('pagehide', function () { unloading = true; tick(); sendProgress(); save(); });
  window.addEventListener('pageshow', function (e) {
    unloading = false;
    // 뒤로 가기 캐시에서 되살아난 페이지: 그동안 다른 페이지가 이 세션을 지웠거나 바꿨거나 더 진행했으면 멈춘다 (덮어쓰지 않음)
    if (!e || !e.persisted || !S || staleTab) return;
    var stored = readStored();
    var gone = lostSession();
    if (gone || (stored && stored.session_id === S.session_id && stored.writer && stored.writer !== TAB_ID && (stored.rev || 0) > lastRev)) {
      if (!gone) { mergeOutbox(stored, S.outbox); try { localStorage.setItem(STORE_KEY, JSON.stringify(stored)); } catch (_) {} }
      becomeStale(gone);
    }
  });
  // 1초마다 시간을 세고 저장 — 숨은 탭(다른 탭 뒤 · 최소화)은 타이머로 저장하지 않는다 (시간은 메모리에서 세고, 다시 보일 때 ·
  //   pagehide 때 저장). 숨은 탭이 계속 저장하면 그 세션을 새 탭에서 열었을 때 묻는 화면 대신 '다른 탭에서 진행 중'이 된다
  setInterval(function () { tick(); if (!document.hidden) saveSoon(); }, 1000);

  // ---------------------------------------------------------------------------
  // Network: outbox with idempotent upserts on the server
  // ---------------------------------------------------------------------------
  // 서버로 보내는지: 웹 앱 주소가 있고 미리 보기가 아님 (세션이 있으면 그 세션의 표시, 없으면 ?preview= 여부 — 미리 보기 링크로
  // 열었어도 이 기기에 진행 중이던 실제 세션은 그대로 전송됨)
  function online(s) {
    if (!CFG.ENDPOINT) return false;
    s = s === undefined ? S : s;
    return s ? !s.preview : !PREVIEW_SET;
  }
  // 백엔드 버전 확인 (세트 v7~ audit_check 의 안전장치): 응답의 backend 가 'gc-backend-v<n>[.<m>]' ≥ v9.3 일 때만 받은 것으로 친다.
  //   이전 백엔드(v8 = backend 필드 없음, v9–v9.2 = 질문 하나 문항)는 audit_check 의 두 질문(ak7.1, 2026-12-07)을 제대로 저장하지
  //   못하므로 보낸 것으로 치지 않는다 → 보관함에 남아 새 백엔드가 올라온 뒤 다시 보냄 (gc_start 는 시간 초과와 같이 이 기기에서
  //   순서 배정). 다른 세트·kind 의 응답은 그대로.
  //   세트 v11 (모듈형 — payload.flow 'mod'): 답변마다 평가한 조합 여러 개를 세는 v9.6 이상이어야 보낸 것으로 친다
  function backendOk(v, need) {
    var m = /gc-backend-v(\d+)(?:\.(\d+))?/.exec(String(v || ''));
    if (!m) return false;
    var major = Number(m[1]), minor = m[2] === undefined ? 0 : Number(m[2]);
    return major > 9 || (major === 9 && minor >= (need || 3));
  }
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
        if (payload && payload.kind === 'audit_check' && !backendOk(j.backend, payload.flow === 'mod' ? 6 : 3)) throw new Error(t('gc.net.oldBackend'));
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
    // 트랙 세트(v6~)의 사전 검증 Part: 같은 필드가 화면 자리 A·B 패턴
    if (S.audit_pattern === 0 || S.audit_pattern === 1) { p.audit_pattern = S.audit_pattern; p.audit_pattern_source = S.audit_pattern_source || ''; }
    if (isTracks()) p.kind = sessKind();   // 트랙 세트: Part 의 종류 (main / rater_compare / audit_compare / audit_check)
    if (p.kind === 'audit_check') { p.choices = choicesList(); if (isMod()) p.flow = 'mod'; }   // 세트 v7~: 지금까지 고른 조합 전체 (요청마다) · v11: 모듈형
    return p;
  }

  // fire-and-forget 신호 (응답 보관함과 별개): 이탈 지점(gc_progress)과 첫 화면 방문(view)
  function beacon(p) {
    if (!online()) return;
    var body = JSON.stringify(p);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(CFG.ENDPOINT, new Blob([body], { type: 'text/plain;charset=utf-8' }))) return;
    } catch (_) {}
    try { fetch(CFG.ENDPOINT, { method: 'POST', body: body, keepalive: true, mode: 'no-cors' }).catch(function () {}); } catch (_) {}
  }
  function itemsDone() {
    if (!S || !S.order) return 0;
    var n = 0;
    sessItems().forEach(function (x) { if (jComplete(x[2]) && S.judgments[x[2].id].sent_sig) n++; });
    return n;
  }
  var lastProgressAt = 0;
  function sendProgress() {
    if (!S || staleTab || askResume || !S.order || S.screen === 'done' || S.screen === 'starting') return;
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
    if (viewSent || !online()) return;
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

  // 바뀐 세션(처음부터 다시 하기 · 다음 Part)이 보내던 응답이 다 간 뒤: 옮겨 둔 사본(보관함 · 다음 세션의 보관함 · 이어서 하기 초안)은
  //   이미 보냈으므로 지운다 (서버는 같은 응답을 덮어쓰므로 두 번 가도 값은 같지만 GC_Raw 에 행이 늘어남)
  //   (멈춘 탭이 넘겨준 사본: 보관함 · 그 세션의 보관본 gc:parked:v2:<id> 도)
  function forgetCopies(id, sess) {
    var not = function (x) { return !x || x.msg_id !== id; };
    var q = readUnsent(), q2 = q.filter(not);
    if (q2.length !== q.length) writeUnsent(q2);
    if (sess && sess.session_id) {
      try {
        var pk = PARK_PREFIX + String(sess.session_id), praw = localStorage.getItem(pk), ps = praw ? JSON.parse(praw) : null;
        if (ps && ps.v === 2 && (ps.outbox || []).some(function (x) { return !not(x); })) {
          ps.outbox = ps.outbox.filter(not);
          localStorage.setItem(pk, JSON.stringify(ps));
        }
      } catch (_) {}
    }
    if (S && S.outbox) { var n0 = S.outbox.length; S.outbox = S.outbox.filter(not); if (S.outbox.length !== n0) save(); }
    else if (!S && draft && draft.pending) { draft.pending = draft.pending.filter(not); saveDraft(); }
  }
  var flushing = false;
  var flushRun = null;   // 지금 보내는 중인 flush (처음부터 다시 하기는 이것이 끝난 뒤 보관함을 보냄 — 같은 응답을 두 번 보내지 않게)
  function flush() {
    var sess = S;
    if (flushing || staleTab || !sess || !online(sess) || !sess.outbox || !sess.outbox.length) return Promise.resolve();
    // 하던 검증을 묻는 화면은 부팅 때 한 번만 보낸다 (그 뒤 'online' · 30초마다는 보내지 않음): 같은 세션을 다른 탭이 이어서 하는
    //   중이면 그 탭도 같은 응답을 보내므로 (네트워크가 돌아오면 'online' 은 모든 탭에 동시에 옴) 두 번 가지 않게. 남은 응답은
    //   이어서 하기(그때 보냄) · 처음부터 다시 하기(보관함으로)를 고르면 보낸다
    if (askResume && booted) return Promise.resolve();
    flushing = true;
    sess.net.status = 'sending';
    if (sess.screen === 'done') render();
    var loop = function () {
      // 처음부터 다시 하기 · 다음 Part 로 바뀐 세션 · 멈춘 탭: 남은 응답은 옮겨진 곳(보관함 gc:state:v2:unsent · 다음 세션 · 지금 저장된
      //   세션)에서 보낸다
      if (sess !== S || staleTab || !sess.outbox.length) return Promise.resolve();
      var item = sess.outbox[0];
      // 이 기기의 다른 탭(같은 세션)이 이미 보낸 응답(보낸 기록 gc:state:v2:sent): 다시 보내지 않고 보낸 것으로 처리
      if (item && item.msg_id && sentSet()[item.msg_id]) {
        var k0 = sess.outbox.indexOf(item);
        if (k0 >= 0) sess.outbox.splice(k0, 1);
        sess.sent_ids = (sess.sent_ids || []).concat([item.msg_id]).slice(-300);
        if (sess === S && !staleTab) { if (askResume) persistSent(sess); else save(); }
        return loop();
      }
      // 이 기기의 다른 탭(페이지)이 지금 이 응답을 보내는 중: 끝날 때까지 기다린다 (보냈으면 위에서 건너뜀, 실패했거나 그 페이지가
      //   닫혀 표시가 오래되면 이 탭이 보냄 — inflightElsewhere). 이 세션이 바뀌거나 이 탭이 멈추면 그만 (옮겨진 곳에서 보냄)
      if (item && item.msg_id && inflightElsewhere(item.msg_id)) {
        return waitInflight(item.msg_id, function () { return sess !== S || staleTab || leaving; }).then(function (r) { return r === 'stop' ? undefined : loop(); });
      }
      markInflight(item && item.msg_id, true);
      return postJSON(item).then(function () {
        var k = sess.outbox.indexOf(item);
        if (k >= 0) sess.outbox.splice(k, 1);
        sess.sent_ids = (sess.sent_ids || []).concat([item.msg_id]).slice(-300);
        noteSent(item.msg_id);
        markInflight(item.msg_id, false);   // 보낸 기록을 먼저 남긴 뒤 (기다리던 탭이 다시 보내지 않게)
        // 하던 검증을 묻는 동안은 보낸 것만 저장소에 반영 (persistSent). 바뀐 세션 · 멈춘 탭이면 옮겨 둔 사본을 지운다
        if (sess === S && !staleTab) { if (askResume) persistSent(sess); else save(); }
        else forgetCopies(item.msg_id, sess);
        return loop();
      }, function (e) { markInflight(item && item.msg_id, false); throw e; });
    };
    var run = loop().then(function () {
      sess.net.status = 'ok'; sess.net.last_ok = nowIso(); sess.net.last_error = '';
    }, function (e) {
      sess.net.status = 'fail'; sess.net.last_error = String(e && e.message || e);
      sess.metrics.send_failures = (sess.metrics.send_failures || 0) + 1;
    }).then(function () {
      if (flushRun === run) flushRun = null;
      if (sess !== S) return;   // '새 검증 시작'으로 대체된 세션: 플래그는 이미 초기화됨
      flushing = false;
      save();
      if (S.screen === 'done') render();
    });
    flushRun = run;
    return run;
  }
  window.addEventListener('online', function () { flush(); flushUnsent(); });
  setInterval(function () { if (S && S.outbox && S.outbox.length && !document.hidden) flush(); }, 30000);

  // ---- 처음부터 다시 한 세션의 보내지 못한 응답 (gc:state:v2:unsent, app.js UNSENT_KEY 와 같은 방식) ----
  //   restartFresh / ?restart=1 이 그 세션의 보관함을 여기로 옮긴다 (msg_id 로 중복 없이). 부팅 때 · 온라인이 될 때 · 30초마다 하나씩 보내고,
  //   보낸 것만 지운다 (실패하면 남겨 두었다가 다음에). 미리 보기 페이지에서는 보내지 않는다. 응답은 받은 그대로 보낸다
  //   (audit_check 응답은 postJSON 의 백엔드 v9 확인을 그대로 거침 — 이전 백엔드면 남아 있음).
  function readUnsent() {
    try { var a = JSON.parse(localStorage.getItem(UNSENT_KEY) || '[]'); return Array.isArray(a) ? mergeUnsent([], a) : []; } catch (_) { return []; }
  }
  // 두 목록을 합친다: 순서 유지, msg_id 가 같은 것은 처음 것 하나만, msg_id 가 없는 것은 버림
  function mergeUnsent(list, items) {
    var out = [], have = {};
    (list || []).concat(items || []).forEach(function (x) {
      if (!x || typeof x !== 'object' || !x.msg_id || have[x.msg_id]) return;
      have[x.msg_id] = 1;
      out.push(x);
    });
    return out;
  }
  function writeUnsent(list) {
    try {
      if (list.length) localStorage.setItem(UNSENT_KEY, JSON.stringify(list)); else localStorage.removeItem(UNSENT_KEY);
      return true;
    } catch (_) { return false; }
  }
  // 이 기기에서 이미 보낸 응답의 msg_id (모든 탭, 최근 500개 — gc:state:v2:sent): 멈춘 탭이 넘겨주거나(handOver) 지운 세션에서
  //   보관함으로 옮길 때(dropSession) 다른 탭이 이미 보낸 것은 빼려고 (같은 응답을 두 번 보내지 않게)
  var SENT_KEY = STORE_KEY + ':sent', SENT_MAX = 500;
  function readSent() {
    try { var a = JSON.parse(localStorage.getItem(SENT_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; }
  }
  function noteSent(id) {
    if (!id) return;
    try {
      var a = readSent();
      if (a.indexOf(id) >= 0) return;
      a.push(String(id));
      localStorage.setItem(SENT_KEY, JSON.stringify(a.slice(-SENT_MAX)));
    } catch (_) {}
  }
  function sentSet(extra) {
    var m = {};
    readSent().concat(extra || []).forEach(function (id) { m[id] = 1; });
    return m;
  }
  // 지금 보내는 중인 응답 (이 기기의 모든 탭 — gc:state:v2:inflight = { msg_id: { tab, at } }; 결과 VR1 · LC-2): POST 직전에 적고 응답을
  //   받으면(성공은 보낸 기록을 남긴 뒤, 실패도) 지운다. 다른 탭(페이지)의 표시가 있는 응답은 그 탭이 끝날 때까지 보내지 않는다 — 두 번째
  //   탭이 묻는 화면 · 처음부터 다시 하기 · 이어서 하기 · 첫 화면 카드로 같은 세션의 보관함을 보내도 같은 응답을 두 번 POST 하지 않게.
  //   표시는 INFLIGHT_MS(POST 시간 한도 + 5초) 뒤에는 무시한다 (그 페이지가 보내는 중에 닫힘 — 서버에 갔는지 알 수 없으므로 다시 보냄;
  //   백엔드 v9.2~ 는 같은 msg_id 를 GC_Raw 에 한 번만 적고, 판정·세션 시트는 같은 값으로 덮어씀)
  var INFLIGHT_KEY = STORE_KEY + ':inflight', INFLIGHT_MS = POST_TIMEOUT_MS + 5000;
  function readInflight() {
    try { var o = JSON.parse(localStorage.getItem(INFLIGHT_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (_) { return {}; }
  }
  function markInflight(id, on) {
    if (!id) return;
    try {
      var o = readInflight(), now = Date.now(), n = {};
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (!v || !(Math.abs(now - Number(v.at)) < INFLIGHT_MS)) return;   // 오래된 표시는 버림
        if (k === id && (on || v.tab === TAB_ID)) return;   // 이 탭의 표시를 고치거나 지움 (다른 탭의 표시는 그 탭이 지움)
        n[k] = v;
      });
      if (on) n[id] = { tab: TAB_ID, at: now };
      if (Object.keys(n).length) localStorage.setItem(INFLIGHT_KEY, JSON.stringify(n)); else localStorage.removeItem(INFLIGHT_KEY);
    } catch (_) {}
  }
  function inflightElsewhere(id) {
    var v = id ? readInflight()[id] : null;
    return !!v && v.tab !== TAB_ID && Math.abs(Date.now() - Number(v.at)) < INFLIGHT_MS;
  }
  // 다른 탭이 보내던 응답을 기다림: 'sent' = 그 탭이 보냄(보낸 기록) · 'free' = 이 탭이 보내도 됨 · 'stop' = 그만 (stop() 이 참)
  function waitInflight(id, stop) {
    return new Promise(function (res) {
      (function poll() {
        if (stop()) { res('stop'); return; }
        if (sentSet()[id]) { res('sent'); return; }
        if (!inflightElsewhere(id)) { res('free'); return; }
        setTimeout(poll, 400);
      })();
    });
  }
  // 여러 탭이 같은 보관함을 동시에 보내지 않도록 짧은 잠금 (gc:state:v2:unsent:lock = { tab, until }; 탭이 닫히면 45초 뒤 풀림)
  var UNSENT_LOCK_KEY = UNSENT_KEY + ':lock', UNSENT_LOCK_MS = 45000;
  function lockUnsent() {
    try {
      var now = Date.now(), cur = JSON.parse(localStorage.getItem(UNSENT_LOCK_KEY) || 'null');
      if (cur && cur.tab !== TAB_ID && Number(cur.until) > now) return false;
      localStorage.setItem(UNSENT_LOCK_KEY, JSON.stringify({ tab: TAB_ID, until: now + UNSENT_LOCK_MS }));
      cur = JSON.parse(localStorage.getItem(UNSENT_LOCK_KEY) || 'null');
      return !!cur && cur.tab === TAB_ID;
    } catch (_) { return true; }
  }
  function unlockUnsent() {
    try { var cur = JSON.parse(localStorage.getItem(UNSENT_LOCK_KEY) || 'null'); if (cur && cur.tab === TAB_ID) localStorage.removeItem(UNSENT_LOCK_KEY); } catch (_) {}
  }
  var flushingUnsent = false;
  // 보관함은 한 번에 한 탭만 보낸다: Web Locks(navigator.locks — 탭 사이에서 원자적; 네트워크가 돌아오면 모든 탭에 'online' 이 동시에
  //   오므로 localStorage 잠금만으로는 두 탭이 같은 응답을 함께 보낼 수 있음), 없는 브라우저는 localStorage 잠금(만료 45초)
  function flushUnsent() {
    if (flushingUnsent || staleTab || !CFG.ENDPOINT || PREVIEW_SET || !readUnsent().length) return;
    var webLocks = !!(navigator.locks && navigator.locks.request);
    if (!webLocks && !lockUnsent()) return;   // 다른 탭이 보내는 중 (30초마다 다시 시도)
    flushingUnsent = true;
    var loop = function () {
      var list = readUnsent();
      if (!list.length || staleTab || (!webLocks && !lockUnsent())) return Promise.resolve();
      var item = list[0];
      var drop = function () { writeUnsent(readUnsent().filter(function (x) { return x.msg_id !== item.msg_id; })); };
      // 이 기기의 다른 탭이 이미 보낸 응답(보낸 기록): 보내지 않고 뺀다
      if (sentSet()[item.msg_id]) { drop(); return loop(); }
      // 다른 탭(페이지)이 지금 보내는 중인 응답 (예: 그 탭의 세션을 처음부터 다시 해서 사본이 여기로 옴): 끝날 때까지 기다린다
      if (inflightElsewhere(item.msg_id)) {
        return waitInflight(item.msg_id, function () { return staleTab; }).then(function (r) { return r === 'stop' ? undefined : loop(); });
      }
      markInflight(item.msg_id, true);
      return postJSON(item).then(function () {
        noteSent(item.msg_id);
        markInflight(item.msg_id, false);
        drop();
        return loop();
      }, function (e) { markInflight(item.msg_id, false); throw e; });
    };
    var done = function () { flushingUnsent = false; if (!webLocks) unlockUnsent(); };
    if (!webLocks) { loop().catch(function () {}).then(done); return; }
    try {
      navigator.locks.request(UNSENT_LOCK_KEY, { ifAvailable: true }, function (lock) {
        return lock ? loop().catch(function () {}) : null;   // null = 다른 탭이 보내는 중
      }).then(done, done);
    } catch (_) { done(); }
  }
  setInterval(function () { if (!document.hidden) flushUnsent(); }, 30000);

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
    var item = unitItems(S.order[u])[i];
    if (isRC(item)) return buildRcJudgment(u, i, item);
    var j = jm(item);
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
    // 트랙 세트(v6~): kind · 원래 판정 id · 감사 수 · 연 reference 수 (+ AI Audit 비교: 화면 자리 A 의 감사, 더 나은 감사)
    if (isTracks()) {
      rec.kind = kindOf(item);
      rec.base_id = item.base_id || item.id;
      rec.n_audits = na;
      rec.opened.source = !!o.source;
      rec.opened.refs = Number(o.refs) || 0;
    }
    // audit_check(세트 v7~): 판정의 칸(cell) · 감사 의견·AI 채점 사유가 든 다른 판정을 연 횟수 (peers; 시트 열은 없음 — GC_Raw 의
    //   Payload 에만). unit_order = 모델 자리 (모델 A = 1) · item_order = 이 세션 화면의 판정 순번 · combo = 고른 조합
    if (isAKItem(item)) {
      rec.cell = item.cell || '';
      rec.opened.peers = Number(o.peers) || 0;
      rec.opened.cites = Number(o.cites) || 0;   // 「인용 출처」 토글을 연 횟수 (② · ③ 합; GC_Raw 만)
      if (isAK9()) {
        rec.opened.indep = Number(o.indep) || 0;   // 세트 v9: 「감사의 독립 채점」을 연 횟수 (GC_Raw 만)
        rec.opened.rubric = Number(o.rubric) || 0;   // 세트 v9: 「채점 기준 전체」 팝업을 연 횟수 (GC_Raw 만)
      }
    }
    if (isAC(item)) Object.assign(rec, prefFields(item, j, 'a'));
    return rec;
  }
  // 사전 검증의 '어느 쪽이 더 낫습니까?' 응답: 화면 자리(pref_position)와 정체(pref = r1/r2 또는 a1/a2, 'same')
  //   left_identity = 화면 자리 A 에 보인 쪽 (r1 = 보고서의 AI 채점 = raters[0], a1 = 보고서의 감사 1 = audits[0])
  function prefFields(item, j, who) {
    var pl = prefList(item, j), pos = j.pref, at = function (p) { return who + (idxAt(item, p) + 1); };
    return {
      left_identity: at('A'),
      pref_position: pos === 'A' || pos === 'B' || pos === 'same' ? pos : '',
      pref: pos === 'same' ? 'same' : (pos === 'A' || pos === 'B') ? at(pos) : '',
      pref_reasons: pickedCodes(pl, j.pref_reasons), pref_reasons_ko: reasonLabelsKo(pl, j.pref_reasons),
      pref_other: hasOther(pl, j.pref_reasons) ? String(j.pref_other || '').trim() : '',
      pref_ttfd_ms: j.pref_ttfd_ms == null ? null : j.pref_ttfd_ms
    };
  }
  // AI Rater 비교(rater_compare) 응답 1건: 질문 1 = 올바른 판정(phys_verdict), 질문 2 = 더 나은 AI 채점
  function buildRcJudgment(u, i, item) {
    var j = jm(item), o = j.opened || {}, pv = j.rc_verdict || '';
    var r1 = item.raters[0].verdict, r2 = item.raters[1].verdict;
    var rec = {
      item_id: item.id, base_id: item.base_id || item.id, kind: 'rater_compare',
      unit: item.unit, unit_order: u + 1, item_order: itemOrder(u, i),
      patient: item.patient, combo: item.combo, question: item.question, element: item.element, target_key: item.target_key,
      audit_pattern: S.audit_pattern === 0 || S.audit_pattern === 1 ? S.audit_pattern : null,
      r1_verdict: r1, r2_verdict: r2, phys_verdict: pv,
      r1_correct: !!pv && pv === r1, r2_correct: !!pv && pv === r2,
      answered_at: j.answered_at,
      item_ms: Math.round(j.active_ms + j.idle_ms), active_ms: Math.round(j.active_ms),
      ttfd_ms: j.ttfd_ms, changes: j.changes, visits: j.visits,
      ui_lang: j.ui_lang || null, ui_langs: (j.ui_langs || []).slice(), ui_lang_mixed: (j.ui_langs || []).length > 1,
      opened: { criterion: !!o.criterion, full_answer: !!o.full_answer, basis: !!o.basis, patient: !!o.patient,
        source: !!o.source, refs: Number(o.refs) || 0 }
    };
    return Object.assign(rec, prefFields(item, j, 'r'));
  }
  function allJudgments() {
    var out = [];
    sessItems().forEach(function (x) { if (jComplete(x[2])) out.push(buildJudgment(x[0], x[1])); });
    return out;
  }
  // 완료한 판정 수와 질문 1·2의 동의/비동의 수 (agree / disagree = 전문의 판정이 AI 최종 판정과 같은지)
  function counts() {
    var c = { rA: 0, rD: 0, aA: 0, aD: 0, a2A: 0, a2D: 0, agree: 0, disagree: 0, done: 0, total: totalItems(),
      pA: 0, pB: 0, pS: 0 };   // 사전 검증: 더 나은 쪽으로 고른 화면 자리 A · B · 비슷함
    sessItems().forEach(function (x) {
      var it = x[2], j = S.judgments[it.id];
      if (!jComplete(it, j)) return;
      c.done++;
      if (hasPref(it)) c[j.pref === 'A' ? 'pA' : j.pref === 'B' ? 'pB' : 'pS']++;
      if (isRC(it)) return;
      if (j.r_agree) c.rA++; else c.rD++;
      if (j.a_agree) c.aA++; else c.aD++;
      if (nAudItem(it) > 1) { if (aAgree(j, 2)) c.a2A++; else c.a2D++; }
      if (physVerdict(it, j) === it.final) c.agree++; else c.disagree++;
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
  // 화면 안에서만 쓰는 펼침 상태 (판정을 옮기면 초기화): critOpen = 감점 기준 전체 보기 (v1–v6) · ak = audit_check 근거 토글
  //   { crit, r, a } · akMore = 그 패널 안의 「전체」 펼침
  var ui = { critOpen: false, ak: {}, akMore: {} };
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
  // 부팅 직후의 focusTop: 영어 화면은 i18n.js 가 DOMContentLoaded 까지(늦어도 1.2초) 본문을 숨기고(html.i18n-pending) 숨은 요소에는
  //   포커스가 가지 않으므로, 보인 뒤에 (still() 이 false 면 — 그사이 다른 화면으로 바뀜 — 하지 않음)
  function focusTopShown(still) {
    var tries = 0;
    (function go() {
      if (still && !still()) return;
      if (/(^|\s)i18n-pending(\s|$)/.test(document.documentElement.className) && ++tries <= 40) { setTimeout(go, 50); return; }
      focusTop();
    })();
  }
  function enterStep() {
    elToast.hidden = true;
    closeRef();
    closeDrawer();
    ui.critOpen = false; ui.ak = {}; ui.akMore = {}; ui.sheet = null; ui.modSel = 0;
    closeConfirm();
    navLockUntil = performance.now() + NAV_LOCK_MS;
    var st = curStep();
    if (S.switchRun != null && (S.review || !st || st.u !== S.switchRun)) S.switchRun = null;   // 세트 v8: 바꾼 답변을 벗어남 (runNext)
    // 세트 v8: 이 실행에서 가장 멀리 간 단계 — 「이전」으로 되돌아온 화면에서는 「다음」이 지나온 화면을 차례로 다시 (runNext)
    //   (v1–v7 세션 상태에는 이 칸을 만들지 않음)
    if (S.switchRun != null) S.switchRunMax = Math.max(S.switchRunMax == null ? -1 : S.switchRunMax, S.stepIdx);
    else if (S.switchRunMax != null) S.switchRunMax = null;
    // 세트 v8: 다시 본 조합 고르기 화면은 지금 고른 조합이 선택된 채로 시작 (지난번에 고르다 만 다른 카드는 남기지 않음)
    if (st && st.c && isAK8() && !isMod() && chosenCombo(st.u)) pickRec(st.u).combo = chosenCombo(st.u);
    if (st.i < 0 && st.g) {
      // 조합 묶음 안내 화면 (트랙 세트): 답변·판정 번호는 그 앞에서 마지막으로 본 판정의 것 (묶음 안내는 답변에 속하지 않음)
      var pv = null;
      for (var q = S.stepIdx - 1; q >= 0 && !pv; q--) if (STEPS[q] && STEPS[q].i >= 0) pv = STEPS[q];
      markFurthest(S.stepIdx + 1, pv ? pv.u + 1 : 1, pv ? itemOrder(pv.u, pv.i) : 0);
    } else {
      markFurthest(S.stepIdx + 1, st.u + 1, st.i >= 0 ? itemOrder(st.u, st.i) : 0);
    }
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
    // 세트 v8: 다시 본 조합 고르기 화면(조합을 바꾸려고 돌아옴)은 조합 카드에서 시작 — 환자의 첫 답변은 환자 기록 전체가 위에 있어
    //   카드가 몇 화면 아래에 있다 (리뷰 A2). 처음 보는 화면은 그대로 맨 위 (환자 기록부터)
    if (st.c && isAK8() && !isMod() && chosenCombo(st.u)) scrollToPicks();
  }
  function scrollToPicks() {
    var h = $('gcPickH'), bar = $('topbar');
    if (!h) return;
    var y = h.getBoundingClientRect().top + (window.pageYOffset || 0) - (bar ? bar.offsetHeight : 0) - 12;
    window.scrollTo(0, Math.max(0, Math.round(y)));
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
    // 이 시작 화면을 연 뒤 다른 탭(창)이 이 기기에 다른 세션을 저장했으면 덮어쓰지 않는다 (그 세션과 보내지 못한 응답이 사라지지 않게):
    //   마치지 않은 세션 → 다시 불러와 '하던 검증이 있습니다'로 묻는다 · 마친 세션의 보내지 못한 응답 → 보관함(gc:state:v2:unsent) ·
    //   실제 링크에 저장된 미리 보기 세션 → 미리 보기 자리로 (separatePreview 와 같음)
    var other = readStored();
    if (other && other.v === 2) {
      try {
        if (other.preview && !PREVIEW_SET) {
          localStorage.setItem(PREVIEW_STATE_KEY, JSON.stringify(other));
        } else if (other.screen === 'eval' || other.screen === 'final' || (other.screen === 'starting' && (!nothingToKeep(other) || startingElsewhere(other)))) {
          // 다른 창이 지금 시작하는 세션('starting')도 덮어쓰지 않는다 → 다시 열면 그 시작을 기다림 (결과 RS1)
          location.reload();
          return;
        } else if (other.screen === 'done' && online(other)) {
          var sent0 = sentSet(other.sent_ids);
          var ob0 = (other.outbox || []).filter(function (x) { return x && x.msg_id && !sent0[x.msg_id]; });
          if (ob0.length && !writeUnsent(mergeUnsent(readUnsent(), ob0))) { toast(t('gc.err.restart'), 5000); return; }
        }
      } catch (_) { toast(t('gc.err.restart'), 5000); return; }
    }
    // 이 시작 화면을 연 뒤 다른 탭(창)이 이 종류의 다른 '다음 Part 이어서 하기' 초안(앞 Part 의 못 보낸 응답이 들어 있을 수 있음)을
    //   저장했으면 지우지 않고 다시 연다 → 그 초안의 시작 화면 (loadDraft 가 쓰는 초안만 — 다시 열어도 같으면 되풀이하지 않음)
    var d0 = loadDraft();
    if (d0 && d0.linked !== draft.linked) { location.reload(); return; }
    tick();
    starting = true;
    // 처음부터 다시 한 두 번째 Part (restartDraft 의 restart_cont, 같은 이름): 앞 세션에 이어진 세션으로
    var rc = draft.restart_cont && !draft.linked && sameEvName(draft.restart_cont.name, draft.name) ? draft.restart_cont : null;
    if (draft.restart_cont && !rc) draft.done_parts = [];
    S = newState(buildEvaluator(), draft.part, draft.linked || (rc ? rc.linked : null));
    S.done_parts = (draft.done_parts || []).slice();
    // 처음부터 다시 한 뒤의 첫 세션 (restartFresh · ?restart=1 — 이 기기의 어느 탭·창에서든): entry.restart_of = 이전 세션 id,
    //   검증자 id = 이전 값 (이름을 다른 사람으로 바꿨으면 검증자 id 는 새로 — 같은 기기의 다른 선생님). 새 방식으로 새로 시작
    //   (결정 D1 · D6: of 없음)은 검증자 id 만. 이 종류(실제 / 미리 보기)의 기록은 읽은 뒤 바로 지운다 (다음 세션이 다시 쓰지 않게 —
    //   먼저 시작한 탭이 씀). 미리 보기 세션은 미리 보기 기록만 지우고(restart_of · 검증자 id 는 쓰지 않음), 실제 기록은 건드리지 않는다
    var rs = takeRestartInfo(!!S.preview);
    S.evaluator_id = draft.evaluator_id || (!S.preview && rs.ev && rs.sameName(S.evaluator.name) ? rs.ev : '') || uuid();
    S.device_id = DEVICE_ID; S.visit_id = VISIT_ID;
    S.entry = JSON.parse(JSON.stringify(ENTRY));   // 이 세션의 접속 정보 (사본: restart_of 는 이 세션에만)
    if (!S.preview && rs.of) S.entry.restart_of = rs.of;
    S.consent = { version: CFG.CONSENT_VERSION || '', at: draft.consent_at || nowIso(), inherited: !!draft.consent_inherited };
    S.session_ordinal = S.done_parts.length + 1;
    S.prev_patients = (draft.prev_patients && draft.prev_patients.length ? draft.prev_patients : rc ? rc.prev_patients : []).slice();
    // 앞 Part 에서 본 CDSS 답변 (seenNote: 같은 답변이면 '다른 답변'이라 하지 않음)
    S.prev_outs = (draft.prev_outs && draft.prev_outs.length ? draft.prev_outs : rc ? rc.prev_outs : []).slice();
    S.outbox = (draft.pending || []).slice();   // 앞 Part 에서 아직 못 보낸 응답은 이어서 보냄
    S.metrics.intro = draft.introBucket;
    S.metrics.active_ms += draft.introBucket.active_ms;
    S.metrics.idle_ms += draft.introBucket.idle_ms;
    S.metrics.hidden_ms += draft.introBucket.hidden_ms;
    S.metrics.wall_ms += draft.introBucket.wall_ms;
    S.started_at = nowIso();
    // 시작('starting')을 먼저 저장하고 초안을 지운다: 같은 초안을 보던 다른 창은 초안이 지워진 것을 보고 다시 열 때 이 시작을 보고
    //   기다린다 (startingElsewhere — 결과 RS1; 예전에는 1초 타이머로 나중에 저장되어 다른 창이 비어 있는 저장소를 봄). 이 탭의 표시
    //   (sessionStorage gc:starting): 이 탭이 시작 도중 다시 불러와지면 예전과 같이 정리 (settleStarting)
    ssSet(STARTING_SS, S.session_id);
    save();
    // 이 종류의 이 초안만 지운다 (다른 종류 · 다른 초안은 그대로 — 결과 N3: 미리 보기 시작이 실제 초안과 그 안의 못 보낸 응답을 지웠다)
    try { removeDraftSlot(!!S.preview, draft.linked); } catch (_) {}
    render();

    // 감사 순서 패턴: 서버가 제시 순서와 함께 균형 배정한 값 (백엔드 v7~). 서버가 주지 않았으면(기기 배정·이전 백엔드)
    //   제시 순서 번호의 홀짝 (순서가 균형이면 패턴도 균형). 테스트 세션(?test=1)은 ?apattern=0|1 로 고정할 수 있음 (점검용).
    //   사전 검증 Part(세트 v6~)는 같은 패턴이 화면 자리 A·B 패턴 (서버가 Part 안에서 균형 배정)
    //   audit_check(세트 v7~)는 화면 자리·감사 순서가 없으므로 패턴도 없음
    var withPattern = usesAuditOrder() || (isTracks() && pilotKind(sessKind()));
    var finish = function (seq, source, pattern) {
      S.seq_index = seq;
      S.seq_source = source;
      if (withPattern) {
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
      ssSet(STARTING_SS, '');
      if (source === 'local' && online()) {
        var sp = basePayload('gc_start');
        sp.device = S.device;
        if (withPattern) sp.audit_patterns = 2;
        enqueue(sp);
      }
      enterStep();
    };

    if (!online()) { finish(randInt(partSeqs().length), 'local'); return; }

    var p = basePayload('gc_start');
    p.device = S.device;
    if (withPattern) p.audit_patterns = 2;   // 백엔드 v7~: 감사 순서(사전 검증: 화면 자리) 패턴 0/1 도 제시 순서와 함께 균형 배정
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

  // 세트 v8: 세션의 첫 미완료 단계 — 조합을 고르지 않은 답변의 고르기 화면 또는 지금 조합의 마치지 않은 판정 (skip = 그 단계는 빼고);
  //   없으면 -1
  function firstTodo(skip) {
    var idx = -1;
    STEPS.forEach(function (st, n) {
      if (idx >= 0 || n === skip) return;
      if (st.c) { if (!chosenCombo(st.u)) idx = n; return; }
      if (st.i >= 0 && !jComplete(unitItems(S.order[st.u])[st.i])) idx = n;
    });
    return idx;
  }
  // 세트 v8: 조합을 바꾼 뒤(검토가 아닐 때 — S.switchRun = 바꾼 답변 u) 그 답변의 판정 다음 「다음」이 갈 곳 (리뷰 결과 R2-2: 이미 답한
  //   화면을 다시 지나지 않게, 검토의 reviewTodo 와 같게): 그 답변의 마치지 않은 판정 → 없으면 세션의 첫 미완료 단계 → 없으면 -2(마무리).
  //   -1 = 해당 없음 (보통의 다음 단계). 다른 답변의 단계로 가면 끝남 (enterStep)
  function runNext() {
    if (!S || S.review || S.switchRun == null || !isAK8()) return -1;
    var st = curStep();
    if (!st || st.i < 0 || st.u !== S.switchRun) return -1;
    // 「이전」으로 되돌아온 화면: 이 실행에서 이미 지나온 다음 화면으로 차례대로 (이전과 다음이 서로 되돌림 — 건너뛰지 않음)
    var nx = STEPS[S.stepIdx + 1];
    if (S.switchRunMax != null && S.stepIdx + 1 <= S.switchRunMax && nx && nx.u === st.u) return -1;
    var td = reviewTodo(st.u, S.stepIdx);
    if (td >= 0) return td;
    td = firstTodo(S.stepIdx);
    return td >= 0 ? td : -2;
  }
  function goFinal() {
    S.screen = 'final';
    S.review = false;
    if (S.switchRun != null) S.switchRun = null;   // (v1–v7 세션 상태에는 이 칸을 만들지 않음)
    if (S.switchRunMax != null) S.switchRunMax = null;
    // 세트 v8: 마치지 않은 판정 수 (조합을 바꾼 뒤 · 검토 중 뒤로 가기로 요약에 왔을 때 > 0) — 첫 화면의 이어서 하기 배너가 읽음
    if (isAK8()) { var fc = counts(); S.fin_left = firstTodo(-1) >= 0 ? Math.max(1, fc.total - fc.done) : 0; }
    markFurthest(STEPS.length + 1, nUnits(), totalItems());
    navLockUntil = performance.now() + NAV_LOCK_MS;
    closeRef();
    closeDrawer();
    save(); render(); window.scrollTo(0, 0); focusTop();
  }

  function goNext() {
    if (!S) { startSession(); return; }
    if (staleTab || askResume || performance.now() < navLockUntil) return;
    tick();
    if (S.screen === 'eval') {
      // audit_check: 조합 고르기 화면 — 고른 조합으로 잠그고(바꿀 수 없음) 그 조합의 첫 판정으로. 잠긴 화면(이전으로 돌아옴)은 그대로 다음으로
      var cst = curStep();
      if (isMod() && cst && cst.c) {
        // 세트 v11: 카드를 누르면 선택만 (modPick) — 「계속」 = 고른 조합 시작 · 이미 평가한 조합이면 그 판정으로. 고른 조합이 없으면 다시 본 화면의 「계속」 /
        //   검토의 「요약으로」 (평가한 조합도 없으면 고르라는 안내)
        if (ui.modSel) { var msel = ui.modSel; ui.modSel = 0; modStart(cst.u, msel); return; }
        if (!combosOf(cst.u).length) { toast(t('gc.err.pick')); return; }
        if (S.review) { var tdm = reviewTodo(cst.u, -1); if (tdm >= 0) { S.stepIdx = tdm; enterStep(); } else goFinal(); return; }
        S.stepIdx += 1; enterStep(); return;
      }
      if (cst && cst.c && !chosenCombo(cst.u)) {
        var pk = pickOf(cst.u);
        if (!pk || !pk.combo) {
          toast(t('gc.err.pick'));
          var pb = elMain.querySelector('[data-pick]');
          if (pb) { pb.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); try { pb.focus({ preventScroll: true }); } catch (_) {} }
          return;
        }
        lockChoice(cst.u, pk.combo);
      } else if (cst && cst.c && isAK8()) {
        // 세트 v8: 다시 본 조합 고르기 화면에서 다른 조합을 고름 → 바꾸기 (그 조합에 답한 판정이 있으면 먼저 확인)
        var pk8 = pickOf(cst.u), cur8 = chosenCombo(cst.u), to8 = pk8 && Number(pk8.combo);
        if (to8 && to8 !== cur8) { askSwitch(cst.u, to8); return; }
        // 마무리 화면의 「조합 바꾸기」로 열었고(검토) 같은 조합 그대로: 그 조합에 마치지 않은 판정이 있으면 그 판정으로, 없으면 요약으로
        if (S.review) { var td8 = reviewTodo(cst.u, -1); if (td8 >= 0) { S.stepIdx = td8; enterStep(); } else goFinal(); return; }
      }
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
        if (S.review) {
          // 세트 v8: 검토 중 조합을 바꿨으면 그 조합의 마치지 않은 판정을 차례로 (모두 마치면 요약으로)
          var td = isAK8() ? reviewTodo(curStep().u, S.stepIdx) : -1;
          if (td >= 0) { S.stepIdx = td; enterStep(); return; }
          goFinal(); return;
        }
        // 세트 v11: 평가한 조합 중 마지막 판정을 마침 — 아직 평가하지 않은 조합이 있으면 아래 시트 (조합 k 평가하기 / 다음 모델로)
        if (isMod() && lastOfUnit(S.stepIdx) && remainingCombos(curStep().u).length) { openSheet(); return; }
        // 세트 v8: 조합을 바꾼 답변의 판정 — 그 답변을 마쳤으면 하던 곳으로 (runNext)
        var rn = runNext();
        if (rn === -2) { goFinal(); return; }
        if (rn >= 0 && rn !== S.stepIdx + 1) { S.stepIdx = rn; enterStep(); return; }
      }
      if (S.stepIdx < STEPS.length - 1) { S.stepIdx += 1; enterStep(); return; }
      goFinal();
      return;
    }
    if (S.screen === 'final') {
      var missing = endItems().filter(function (f) { return f.required && !(S.end_items[f.id] && S.end_items[f.id].value); });
      if (missing.length) {
        toast(t('gc.err.endItems'));
        var seg = elMain.querySelector('[data-field="' + missing[0].id + '"]');
        if (seg) { seg.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); var b = seg.querySelector('button'); if (b) b.focus({ preventScroll: true }); }
        return;
      }
      var incomplete = counts();
      // audit_check: 조합을 고르지 않은 모델이 있으면 (그 모델의 판정이 아직 셈에 없음) 제출하지 않는다
      if (incomplete.done < incomplete.total || (isAKSess() && S.order.some(function (_, u) { return !chosenCombo(u); }))) {
        toast(t('gc.err.incomplete'));
        // 세트 v8: 남은 판정으로 가는 단추(요약 맨 위)를 보여 주고 그 단추에 포커스 (리뷰 결과: 토스트만 있었다)
        var tb = isAK8() && elMain.querySelector('[data-act="todo"]');
        if (tb) { tb.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); try { tb.focus({ preventScroll: true }); } catch (_) {} }
        return;
      }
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

  // ---- audit_check(세트 v7~): 조합 고르기 ----
  //   setPick = 카드를 누름 (잠그기 전에만; 바꾼 횟수 = changes) · noteRxOpen = 「처방 자세히」를 연 조합 (잠그기 전에만)
  //   lockChoice = 「조합 k로 시작」: 고른 조합을 잠그고(choices), 그 조합의 판정 단계를 만들고, 진행 기록(gc_progress)에 실어
  //   바로 보낸다 (백엔드 v9 GC_Choices — 판정에 답하기 전에 창을 닫아도 남게). 이후 모든 응답에도 choices 가 실린다.
  function pickRec(u) {
    var k = S.order[u];
    if (!S.picks) S.picks = {};
    return S.picks[k] || (S.picks[k] = { combo: 0, changes: 0, details_opened: [] });
  }
  function onOpenChoice() {
    var st = S && S.screen === 'eval' && !staleTab && !askResume && S.order ? curStep() : null;
    // 세트 v8 (ak8): 고른 뒤에도 잠기지 않음 — 다시 본 화면에서도 카드를 고를 수 있음 (고른 조합 = 「선택함」, 다른 조합 = 바꾸기)
    return st && st.c && (!chosenCombo(st.u) || isAK8()) ? st : null;
  }
  function setPick(k) {
    var st = onOpenChoice();
    if (!st || !(k >= 1 && k <= outOf(S.order[st.u]).combinations.length)) return;
    tick();
    var pk = pickRec(st.u);
    if (pk.combo === k) return;
    if (pk.combo) pk.changes = (pk.changes || 0) + 1;
    pk.combo = k;
    save();
    // 화면은 다시 그리지 않고 선택 표시만 (펼친 「처방 자세히」와 스크롤을 그대로)
    Array.prototype.forEach.call(elMain.querySelectorAll('[data-pick]'), function (x) {
      var on = Number(x.getAttribute('data-pick')) === k;
      x.setAttribute('aria-pressed', String(on));
      var card = x.closest('.gc-pick');
      if (card) card.classList.toggle('sel', on);
    });
    renderDock();
  }
  function noteRxOpen(k) {
    var st = onOpenChoice();
    if (!st || !(k >= 1)) return;
    var pk = pickRec(st.u);
    if (!Array.isArray(pk.details_opened)) pk.details_opened = [];
    if (pk.details_opened.indexOf(k) >= 0) return;
    pk.details_opened.push(k);
    pk.details_opened.sort(function (a, b) { return a - b; });
    saveSoon();
  }
  function lockChoice(u, combo) {
    var pk = pickRec(u), b = S.metrics.units[u] || emptyBucket(), at = nowIso();
    if (!S.choices) S.choices = {};
    S.choices[S.order[u]] = {
      combo: combo, chosen_at: at, choice_ms: Math.round(b.active_ms),
      details_opened: (pk.details_opened || []).slice(), changes: pk.changes || 0
    };
    // 세트 v8 (ak8): 바꾼 횟수 · 고른 조합의 이력 (첫 선택부터)
    if (isAK8()) { S.choices[S.order[u]].switches = 0; S.choices[S.order[u]].history = [{ combo: combo, at: at }]; }
    buildSteps();
    choiceProgress(u);
  }
  // 조합을 고르거나 바꾼 순간의 진행 기록 (gc_progress + choices) — 판정에 답하기 전에 창을 닫아도 서버(GC_Choices)에 남게
  function choiceProgress(u) {
    if (online()) {
      var p = basePayload('gc_progress'), f = S.furthest || {};
      p.progress = { furthest_unit: f.unit || u + 1, furthest_item: f.item || 0, items_done: itemsDone(), last_activity_at: nowIso() };
      enqueue(p);
    } else save();
  }
  // ---- 세트 v8 (ak8): 고른 조합 바꾸기 (PI 2026-12-07 「뒤로가기해서 조합2로 변경하면 조합2에 대한 문항들이 생성되도록 … 유기적으로」) ----
  //   다시 본 조합 고르기 화면에서 다른 카드를 고르고 「조합 k로 바꾸기」 → 지금 조합에 답한 판정이 있으면 한 줄 확인(바꾸기 / 취소),
  //   없으면 바로 바꾼다. 바꾸기 = S.choices[답변] 의 combo · chosen_at(지금) · choice_ms(이 고르기 화면의 누적 시간) · details_opened ·
  //   changes + switches(+1) · history(+{combo, at}). 이전 조합의 답은 진행 상태에 그대로 남는다 (지우지 않음 — 그 조합으로 다시 바꾸면
  //   답이 그대로). 단계를 다시 만들고 새 조합의 첫 미완료 판정으로 (모두 답했으면 그 조합의 첫 판정), 진행 기록(gc_progress + choices)을
  //   바로 보낸다 (lockChoice 와 같음). 진행 · 셈 · 마무리 · gc_finish 는 지금 고른 조합의 판정만 (sessItems)
  function askSwitch(u, combo) {
    if (!comboTouched(u, chosenCombo(u))) { switchChoice(u, combo); return; }
    openConfirm(t('gc.ak8.switchQ', { k: combo, ro: josa(String(combo), 'ro') }), t('gc.ak8.switchOk'), t('gc.ak8.switchCancel'), function () {
      // 확인 창이 떠 있던 동안 화면이 바뀌었으면(다른 탭 · 멈춤) 아무것도 하지 않음
      var st = onOpenChoice();
      if (!st || st.u !== u || staleTab) return;
      switchChoice(u, combo);
    });
  }
  function switchChoice(u, combo) {
    var k = S.order[u], c = S.choices[k] || {}, pk = pickRec(u), b = S.metrics.units[u] || emptyBucket(), at = nowIso();
    var hist = Array.isArray(c.history) ? c.history.slice() : (c.combo ? [{ combo: Number(c.combo), at: c.chosen_at || null }] : []);
    hist.push({ combo: combo, at: at });
    S.choices[k] = {
      combo: combo, chosen_at: at, choice_ms: Math.round(b.active_ms),
      details_opened: (pk.details_opened || []).slice(), changes: pk.changes || 0,
      switches: (Number(c.switches) || 0) + 1, history: hist
    };
    pk.combo = combo;
    S.switchRun = S.review ? null : u;   // 검토가 아니면: 이 답변의 판정을 마친 뒤 하던 곳으로 (runNext)
    if (S.switchRunMax != null) S.switchRunMax = null;   // 바꿀 때마다 새 실행 (지난 조합에서 간 자리를 이어받지 않음 — 리뷰 결과)
    buildSteps();
    var its = unitItems(k), list = akIdx(k, combo), to = -1;
    for (var x = 0; x < list.length && to < 0; x++) if (!jComplete(its[list[x]])) to = list[x];
    if (to < 0 && list.length) to = list[0];
    var idx = -1;
    if (to >= 0) STEPS.forEach(function (st, n) { if (idx < 0 && st.u === u && st.i === to) idx = n; });
    if (idx < 0) STEPS.forEach(function (st, n) { if (idx < 0 && st.u === u && st.c) idx = n + 1; });
    S.stepIdx = Math.max(0, Math.min(idx, STEPS.length - 1));
    choiceProgress(u);
    enterStep();
  }
  // ---- 세트 v11 (모듈형, PI 2026-12-09): 조합 카드를 누르면 → 선택 표시(약 0.4초) → 바로 그 조합의 판정 · 마치면 아래 시트에서 다른 조합 평가 / 다음 모델 ----
  //   modPick = 카드 누름 (이미 평가한 조합이면 그 조합의 마치지 않은 판정으로, 처음이면 평가한 조합에 더함) · modStart = 실제 시작 ·
  //   openSheet / closeSheet / sheetNext = 판정을 마친 뒤의 아래 시트 (ui.sheet = 답변 u; 저장하지 않는 화면 상태 — 다시 열면 마지막 판정의 「다음」)
  // 세트 v11: 카드를 누르면 선택만 표시하고 (다시 누르면 그대로), 「계속」을 눌러야 그 조합으로 넘어간다 (PI 2026-12-09: 바로 넘어가면 이상함)
  function modPick(k) {
    var st = S && S.screen === 'eval' && !staleTab && !askResume && isMod() ? curStep() : null;
    if (!st || !st.c || !(k >= 1 && k <= outOf(S.order[st.u]).combinations.length)) return;
    tick();
    ui.modSel = k;
    Array.prototype.forEach.call(elMain.querySelectorAll('[data-pick]'), function (x) {
      var on = Number(x.getAttribute('data-pick')) === k;
      x.setAttribute('aria-pressed', String(on));
      var card = x.closest('.gc-pick');
      if (card) card.classList.toggle('sel', on);
    });
    renderDock();
  }
  function modStart(u, k) {
    var key = S.order[u], b = S.metrics.units[u] || emptyBucket(), at = nowIso(), pk = pickRec(u);
    if (!S.choices) S.choices = {};
    var c = S.choices[key] || (S.choices[key] = { combo: k, chosen_at: at, choice_ms: Math.round(b.active_ms), details_opened: [], changes: 0, list: [] });
    if (!Array.isArray(c.list)) c.list = [];
    var added = combosOf(u).indexOf(k) < 0;
    if (added) {
      c.list.push({ combo: k, at: at, ms: Math.round(b.active_ms), details_opened: (pk.details_opened || []).slice() });
      c.combo = k;   // 가장 나중에 평가를 시작한 조합 (예전 소비자가 읽는 값)
      pk.details_opened = [];
    }
    buildSteps();
    var its = unitItems(key), list = akIdx(key, k), to = -1;
    for (var x = 0; x < list.length && to < 0; x++) if (!jComplete(its[list[x]])) to = list[x];
    if (to < 0 && list.length) to = list[0];
    var idx = -1;
    STEPS.forEach(function (st, n) { if (idx < 0 && st.u === u && st.i === to) idx = n; });
    if (idx < 0) return;
    S.stepIdx = idx;
    if (added) choiceProgress(u);
    enterStep();
  }
  function openSheet() {
    var st = curStep();
    ui.sheet = st.u; ui.sheetAt = performance.now() + 350;
    renderDock();
    var f = elDock.querySelector('button[data-act="mod-eval"], button[data-act="mod-next"]');
    if (f) try { f.focus({ preventScroll: true }); } catch (_) {}
  }
  function closeSheet() {
    if (ui.sheet == null) return;
    ui.sheet = null;
    renderDock();
  }
  function sheetNext() {
    ui.sheet = null;
    if (S.stepIdx < STEPS.length - 1) { S.stepIdx += 1; enterStep(); } else goFinal();
  }
  function sheetHTML() {
    var st = curStep(), u = st.u, it = curItem(), rest = remainingCombos(u), out = outOf(S.order[u]), last = u >= nUnits() - 1;
    var rows = rest.map(function (k) {
      return '<div class="gc-sheet-row"><div class="gc-sheet-combo"><b>' + esc(comboName(k)) + '</b>' + drugChipsHTML(out.combinations[k - 1]) + '</div>' +
        '<button type="button" class="btn btn-ghost" data-act="mod-eval" data-k="' + k + '">' + esc(t('gc.mod.evalK', { k: k })) + '</button></div>';
    }).join('');
    return '<div class="dock-inner gc-sheet" role="group" aria-label="' + esc(t('gc.mod.sheetAria')) + '">' +
      '<div class="gc-sheet-head"><span class="gc-sheet-t">' + esc(t('gc.mod.sheetTitle', { p: it.patient, m: modelLetter(u), c: it.combo })) + '</span>' +
        '<button type="button" class="link-btn gc-sheet-x" data-act="mod-close" aria-label="' + esc(t('gc.mod.sheetClose')) + '">✕</button></div>' +
      rows +
      '<button type="button" class="btn btn-primary gc-sheet-next" data-act="mod-next">' + esc(t(last ? 'gc.mod.finish' : 'gc.mod.nextModel')) + '</button></div>';
  }
  // 모듈형 조합 고르기 · 환자 기록 화면
  function modCardsHTML(u, out) {
    var key = S.order[u], have = combosOf(u);
    return out.combinations.map(function (cb, i) {
      var k = i + 1, ev = have.indexOf(k) >= 0, list = akIdx(key, k), its = unitItems(key);
      var dn = list.filter(function (x) { return jComplete(its[x]); }).length;
      var tag = !ev ? '' : ' <span class="gc-pick-tag">' + esc(dn >= list.length ? t('gc.mod.tagDone') : t('gc.mod.tagPart', { a: dn, n: list.length })) + '</span>';
      var sel = ui.modSel === k;
      return '<article class="gc-pick' + (ev ? ' cur' : '') + (sel ? ' sel' : '') + '">' +
        '<button type="button" class="gc-pick-btn" data-pick="' + k + '" aria-pressed="' + sel + '">' +
          '<span class="cc-head"><span class="cc-no">' + esc(comboName(k)) + tag + '</span><span class="radio-dot" aria-hidden="true"></span></span>' +
          drugChipsHTML(cb, 'span') +
        '</button>' +
        '<details class="gc-rx" data-rx="' + k + '"><summary>' + esc(t('gc.ak.rxMore')) + '</summary>' + rxTableHTML(cb) + '</details>' +
      '</article>';
    }).join('');
  }
  function renderRecordMain() {
    var st = curStep(), key = S.order[st.u], out = outOf(key), p = DATA.patients[out.patient];
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.mod.pillRec', { p: out.patient, m: modelLetter(st.u), u: st.u + 1, n: nUnits() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.mod.recH1', { p: out.patient })) + '</h1>' +
      seenNote(out.patient, st.u, [key]) + srcNoteHTML() +
      '<div class="gc-ak-pt">' + patientHTML(p) + '</div>';
  }
  function renderChoiceMod() {
    var st = curStep(), key = S.order[st.u], out = outOf(key), p = DATA.patients[out.patient], m = modelLetter(st.u);
    var pt = firstOfPatient(st.u) ? '' : srcNoteHTML() + '<div class="gc-ak-pt">' + patientSummaryHTML(p) +
      '<details class="pt-more"><summary>' + esc(t('ca.vig.fullRecord')) + '</summary>' + patientHTML(p) + '</details></div>';
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.ak8.pill', { p: out.patient, m: m, u: st.u + 1, n: nUnits() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.mod.h1', { m: m })) + '</h1>' +
      '<p class="lead">' + t('gc.mod.leadHtml') + '</p>' +
      pt +
      '<h2 class="section-title gc-ak-cards-h" id="gcPickH">' + esc(t('gc.ak.cardsTitle', { n: out.combinations.length })) + '</h2>' +
      '<div class="gc-picks" role="group" aria-labelledby="gcPickH">' + modCardsHTML(st.u, out) + '</div>';
  }

  // 확인 창 (세트 v8: 조합 바꾸기) — 한 줄 + 단추 2개. 페이지 안의 대화상자: 단추 이름을 정할 수 있고 페이지(시간 측정 · 다른 탭의
  //   저장 알림)를 멈추지 않는다. Esc · 바깥 누름 = 취소. 연 직후 350 ms 동안 누름은 무시 (연속 탭이 바로 「바꾸기」를 누르지 않게)
  var cfm = null;
  function cfmOpen() { return !!(cfm && !cfm.el.hidden); }
  function ensureConfirm() {
    if (cfm) return cfm;
    var bd = document.createElement('div');
    bd.className = 'gc-cfm-backdrop'; bd.id = 'cfmBackdrop'; bd.hidden = true;
    var d = document.createElement('section');
    d.className = 'gc-cfm'; d.id = 'cfmDlg'; d.hidden = true;
    d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'cfmMsg');
    d.innerHTML = '<p id="cfmMsg" class="gc-cfm-msg"></p><div class="gc-cfm-acts">' +
      '<button type="button" class="btn btn-ghost" id="cfmNo" data-cfm="no"></button>' +
      '<button type="button" class="btn btn-primary" id="cfmYes" data-cfm="yes"></button></div>';
    document.body.appendChild(bd);
    document.body.appendChild(d);
    bd.addEventListener('click', function () { if (performance.now() >= cfm.at) closeConfirm(); });
    d.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-cfm]');
      if (!b || performance.now() < cfm.at) return;
      var fn = b.getAttribute('data-cfm') === 'yes' ? cfm.fn : null;
      closeConfirm();
      if (fn) fn();
    });
    cfm = { bd: bd, el: d, msg: d.querySelector('#cfmMsg'), yes: d.querySelector('#cfmYes'), no: d.querySelector('#cfmNo'), fn: null, at: 0, last: null };
    return cfm;
  }
  function openConfirm(msg, yes, no, fn) {
    tick();
    var D = ensureConfirm();
    D.msg.textContent = msg; D.yes.textContent = yes; D.no.textContent = no;
    D.fn = fn; D.at = performance.now() + 350;
    D.last = document.activeElement;
    D.el.hidden = false; D.bd.hidden = false;
    document.body.style.overflow = 'hidden';
    elLayout.inert = true; $('topbar').inert = true;
    try { D.no.focus({ preventScroll: true }); } catch (_) {}
  }
  function closeConfirm() {
    if (!cfmOpen()) return;
    cfm.el.hidden = true; cfm.bd.hidden = true; cfm.fn = null;
    if (elDrawer.hidden && !refDlgOpen()) {
      document.body.style.overflow = '';
      elLayout.inert = false; $('topbar').inert = false;
    }
    var f = cfm.last;
    cfm.last = null;
    if (f && f.focus && document.body.contains(f)) { try { f.focus({ preventScroll: true }); } catch (_) {} }
  }

  function goBack() {
    if (!S || S.screen !== 'eval' || S.stepIdx === 0 || staleTab || askResume || S.review) return;
    if (performance.now() < navLockUntil) return;
    tick();
    commitCurrent();   // 고친 판정은 [이전]으로 나가도 저장
    // 세트 v11: 조합의 첫 판정에서 「이전」 = 그 답변의 조합 카드 화면 (고른 곳 — 앞 조합의 마지막 판정이 아님)
    var gbs = curStep();
    if (isMod() && gbs && gbs.i >= 0 && akPos(gbs.u, gbs.i).k === 1) {
      var gbi = -1;
      STEPS.forEach(function (x, n) { if (gbi < 0 && x.u === gbs.u && x.c) gbi = n; });
      if (gbi >= 0) { S.stepIdx = gbi; enterStep(); return; }
    }
    S.stepIdx -= 1;
    enterStep();
  }

  function editFromFinal(idx) {
    if (!S || S.screen !== 'final' || staleTab) return;
    // 판정의 「수정」 · 세트 v8 은 모델 제목의 「조합 바꾸기」(조합 고르기 단계)도 (리뷰 A3: 모델 D 를 마친 뒤에도 조합을 바꿀 수 있게)
    if (!(idx >= 0 && idx < STEPS.length) || (STEPS[idx].i < 0 && !(STEPS[idx].c && isAK8()))) return;
    tick();
    S.screen = 'eval'; S.stepIdx = idx; S.review = true;
    enterStep();
  }
  // 세트 v8 검토(마무리에서 연 화면): 답변 u 의 지금 조합에서 아직 마치지 않은 판정 단계 (skip = 지금 단계는 빼고) — 없으면 -1
  function reviewTodo(u, skip) {
    var idx = -1;
    STEPS.forEach(function (st, n) {
      if (idx >= 0 || n === skip || st.u !== u || st.i < 0) return;
      if (!jComplete(unitItems(S.order[u])[st.i])) idx = n;
    });
    return idx;
  }

  // ---- 세트 v8 (ak8): 휴대폰 · 브라우저의 뒤로 가기 (리뷰 A1 · SPEC §6) ----
  //   검증 화면(eval)에 있는 동안 같은 주소의 기록을 HIST_DEPTH 개 더 쌓아 둔다 (state {gc8: 1} … {gc8: 6}; histDepth = 지금 기록의 번호,
  //   0 = 이 페이지의 처음 기록). 뒤로 가기 한 번 = 기록 하나 아래로(popstate) → 페이지를 떠나지 않고 화면 안에서 한 걸음: 확인 창 ·
  //   팝업(전체 답변 · 출처 · 다른 판정) · 환자 정보가 열려 있으면 닫고, 아니면 「이전」 (마무리에서 연 검토 화면이면 요약으로).
  //   화면 안에서 돌아갈 곳이 없으면(첫 단계 · 마무리 · 완료 · 다른 탭 · 하던 검증 질문) 페이지를 떠남 = 이 페이지의 기록을 모두 건너뜀
  //   (history.go) — 진행 상태는 저장되어 있음 (예전과 같음). 앞으로 가기(번호가 커짐) = 화면 그대로. v1–v7 화면은 기록을 쌓지 않는다.
  //   기록은 사용자가 누를 때(클릭 · 키 = 사용자 활성화)와 누른 적이 있는 문서의 화면 그리기에서만 채운다 — popstate 안에서는 쌓지
  //   않는다: Chromium(안드로이드 Chrome · 삼성 인터넷 · 카카오톡 인앱)은 뒤로 가기 직후 누름 없이 쌓은 기록이 있으면 이 페이지의
  //   기록을 '건너뛸 기록'으로 표시해, 누름 없이 한 번 더 뒤로 가면 화면 안의 한 걸음 대신 페이지를 떠났다 (리뷰 결과 R1-2). 그래서
  //   누름 없이 이어서 뒤로 가기는 HIST_DEPTH(6) 번까지 화면 안에서 한 걸음씩 (화면을 한 번 누르면 다시 채움; 스크롤은 누름이 아님 —
  //   읽으며 판정 여러 개를 거슬러 가도 되도록 6; 실제 브라우저 뒤로 가기로 확인, 2026-12-07). 기록이 바닥(0)에 닿으면
  //   하나를 다시 쌓는다: Chromium 은 결과가 같고(다음 뒤로 가기 = 떠남 — 쌓지 않아도 떠남), iOS(WebKit)는 그 기록을 건너뛰지 않으므로
  //   누름 없이도 계속 한 걸음씩 된다
  //   이 페이지가 탭(창)의 첫 기록이면(카카오톡 등에서 링크를 바로 연 경우 — 그 앞에 갈 기록이 없음) 떠나기 = history.go 가 범위를 벗어나
  //   아무 일도 하지 않으므로(리뷰 결과: 뒤로 가기를 7번 눌러야 나갔다), 처음 기록으로 내려가 두고 「뒤로 가기를 한 번 더 누르면 나갑니다」 —
  //   다음 뒤로 가기에 브라우저가 창을 닫는다 (histAlone: 처음 채울 때 history.length 1 이면 참, 기록의 state {a: 1} 로 다시 불러와도 유지)
  var HIST_KEY = 'gc8', HIST_DEPTH = 6, histSeen = false, histDepth = 0, histNoPush = false, histAlone = false, histParked = false;
  function histReadDepth() { try { var hs = history.state; return (hs && Number(hs[HIST_KEY])) || 0; } catch (_) { return 0; } }
  function histReadAlone() { try { var hs = history.state; return !!(hs && hs.a === 1); } catch (_) { return false; } }
  histDepth = histReadDepth(); histSeen = histDepth > 0; histAlone = histReadAlone();
  function histState(n) { return histAlone ? { gc8: n, a: 1 } : { gc8: n }; }
  function histOn() { return !!(S && S.screen === 'eval' && isAK8() && !staleTab && !askResume && !leaving); }
  function histFill() {
    if (!histOn()) return;
    try {
      // 뒤로 가기로 기록 사이를 오갈 때 브라우저가 예전 스크롤 자리로 되돌리지 않게 (화면은 앱이 그림 — 쌓기 전에: 새 기록도 이어받음)
      if ('scrollRestoration' in history && history.scrollRestoration !== 'manual') history.scrollRestoration = 'manual';
      if (histDepth === 0 && !histAlone && history.length === 1) { histAlone = true; history.replaceState(histState(0), ''); }
      while (histDepth < HIST_DEPTH) { history.pushState(histState(histDepth + 1), ''); histDepth += 1; histSeen = true; }
    } catch (_) {}
  }
  // 화면을 그릴 때(render): 이 문서에서 누른 적이 있고(없으면 다시 불러오기 직후 등 — 누를 때 채움) 뒤로 가기 뒤 아직 누르지 않은
  //   때가 아니면 채움
  function histGuard() {
    if (histNoPush || !histOn()) return;
    var ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive) return;
    histFill();
  }
  // 누름(사용자 활성화) — 화면의 처리보다 먼저(capture) 기록을 채운다
  function histTap(e) {
    if (!e || e.isTrusted === false) return;
    histNoPush = false; histParked = false;
    histFill();
  }
  document.addEventListener('click', histTap, true);
  document.addEventListener('keydown', function (e) {
    if (!e || /^(Escape|Esc|Alt|Control|Meta|Shift|OS|Tab)$/.test(e.key || '') || e.altKey || e.ctrlKey || e.metaKey) return;
    histTap(e);
  }, true);
  // 이 페이지를 떠남: 이 페이지가 쌓은 기록(지금 번호만큼)과 처음 기록을 건너뜀 (스크립트의 이동은 Chromium 이 건너뛰기 표시를 쓰지 않음)
  function histLeave() {
    try {
      if (!histAlone) { history.go(-(histDepth + 1)); return; }
      // 탭(창)의 첫 기록: 처음 기록까지만 내려가 두고(그 popstate 는 무시 — histParked, 다음 누름까지 쌓지 않음) 다음 뒤로 가기는 브라우저 몫
      histNoPush = true;
      if (histDepth > 0) { histParked = true; history.go(-histDepth); }
      toast(t('gc.ak8.backAgain'));
    } catch (_) {}
  }
  // 뒤로 · 앞으로 가기 캐시에서 돌아온 페이지: 기록 번호를 다시 읽고 누를 때까지 쌓지 않음
  window.addEventListener('pageshow', function (e) { if (e && e.persisted) { histDepth = histReadDepth(); if (histDepth > 0) histSeen = true; histNoPush = true; } });
  window.addEventListener('popstate', function (e) {
    var d = (e && e.state && Number(e.state[HIST_KEY])) || 0;
    if (d > 0) histSeen = true;
    if (!histSeen || leaving) return;   // 이 페이지가 쌓은 기록이 아님 (v1–v7)
    if (histParked) { histParked = false; histDepth = d; return; }   // histLeave 가 처음 기록으로 내려간 것 (탭의 첫 기록)
    var prev = histDepth;
    histDepth = d;
    if (d >= prev) return;   // 앞으로 가기로 쌓아 둔 기록에 돌아옴 — 화면 그대로
    histNoPush = true;       // 다음 누름까지 쌓지 않음 (위 설명)
    if (histOn()) {
      if (cfmOpen()) closeConfirm();
      else if (ui.sheet != null) closeSheet();
      else if (refDlgOpen()) closeRef();
      else if (!elDrawer.hidden) closeDrawer();
      else if (S.review) { tick(); commitCurrent(); goFinal(); return; }
      else if (S.stepIdx > 0) { navLockUntil = 0; goBack(); }   // 뒤로 가기는 겹친 누름이 아님 — 화면이 막 바뀐 뒤(450 ms)에도 한 걸음 (리뷰 결과)
      else { histLeave(); return; }
      if (histDepth === 0 && histOn()) { try { history.pushState(histState(1), ''); histDepth = 1; } catch (_) {} }
      return;
    }
    histLeave();
  });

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
  // ---- 사전 검증(세트 v6~) ----
  // AI Rater 비교의 질문 1: 이 판정 항목의 올바른 판정 (Met (−1) = deducted / Not met (0) = met)
  function setRcVerdict(id) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item);
    if (!isRC(item) || (id !== 'met' && id !== 'deducted') || j.rc_verdict === id) return;
    if (j.ttfd_ms == null) j.ttfd_ms = decisionTime(j);
    else if (j.rc_verdict) j.changes += 1;
    noteAnswer(j, 'rc:verdict:' + id);
    j.rc_verdict = id;
    afterAnswer(item, j, 1, '[data-rcv="' + id + '"]');
  }
  // '어느 쪽이 더 낫습니까?': 화면 자리 A / B / 'same'. 고른 쪽이 바뀌면 이유는 다시 고름 (이유는 그 쪽에 대한 것이므로)
  function setPref(pos) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item);
    if (!hasPref(item) || ['A', 'B', 'same'].indexOf(pos) < 0 || j.pref === pos) return;
    if (isAC(item) && !isRevealed(j, 1)) return;
    if (j.pref_ttfd_ms == null) j.pref_ttfd_ms = Math.max(0, decisionTime(j) - (isAC(item) ? (j.reveal_ms || 0) : 0));
    else if (j.pref) j.changes += 1;
    noteAnswer(j, 'pref:' + pos);
    if (j.pref) { j.pref_reasons = []; j.pref_other = ''; }   // 고른 쪽이 바뀌면 이유(기타 내용 포함)는 새로 고름
    j.pref = pos;
    afterAnswer(item, j, 'P', '[data-pref="' + pos + '"]');
  }
  function togglePrefReason(code) {
    if (!onItem()) return;
    tick();
    var item = curItem(), j = jm(item);
    if (!hasPref(item) || !j.pref) return;
    var list = prefList(item, j);
    if (!list.some(function (r) { return r.id === code; })) return;
    var cur = pickedCodes(list, j.pref_reasons), at = cur.indexOf(code);
    if (at >= 0) cur.splice(at, 1); else cur.push(code);
    j.pref_reasons = pickedCodes(list, cur);
    noteAnswer(j, 'pref:reason:' + (at >= 0 ? '-' : '+') + code);
    afterAnswer(item, j, 'P', '[data-prefr="' + code + '"]', code === 'other' && at < 0);
  }
  function afterAnswer(item, j, q, focusSel, focusOther) {
    save();
    redrawQ(q, focusSel, focusOther);
    // 감사 질문의 확인 알림은 질문 1의 답에 따라 달라짐 (사전 검증: '어느 쪽이 더 낫습니까?'의 확인 알림도)
    if (q === 1) for (var n = 1; n <= nAudItem(item); n++) if (isRevealed(j, n)) redrawQ(n + 1);
    if (q !== 'P' && hasPref(item) && $('gcQP')) redrawQ('P');
    maybeReveal(item, j);
    renderDock();
  }
  // 앞 질문을 처음 다 답한 순간 다음 감사 의견을 연다 (한 번 열리면 계속 열림):
  //   질문 1 → ③ AI 감사(1) + 질문 2 · (감사 2 가 있으면) 질문 2 → ④ AI 감사 2 + 질문 3
  //   열기 직전의 답을 남긴다: pre_audit = 질문 1 / pre_audit2 = 질문 1·2 (감사 의견을 보기 전의 독립 답)
  function maybeReveal(item, j) {
    // AI Audit 비교(세트 v6~): 질문 1을 다 답한 순간 두 감사(A·B)를 함께 연다 — 둘 다 같은 순간의 질문 1 답이 '감사 전 답'
    if (isAC(item)) {
      if (isRevealed(j, 1) || !q1Done(item, j)) return false;
      var ms = decisionTime(j), pv = physVerdict(item, j);
      j.revealed = true; j.revealed2 = true; j.reveal_ms = ms; j.reveal2_ms = ms;
      j.pre_audit = { r_agree: j.r_agree, phys_verdict: pv };
      j.pre_audit2 = { r_agree: j.r_agree, phys_verdict: pv };
      j.history.push(['reveal_pair', ms]);
      save();
      if (onItem() && curItem() === item) revealPair(item);
      return true;
    }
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
  // AI Audit 비교: 잠김 자리를 ③ AI 감사 A·B(각각 질문 2-A·2-B) + 질문 3 으로 바꾼다 (① 의 감사 근거 표시도 더함)
  function revealPair(item) {
    var slot = $(lockId(1));
    if (!slot) return;
    var out = outOf(S.order[curStep().u]), j = jm(item);
    var anchor = $('gcQ1'), top0 = anchor ? anchor.getBoundingClientRect().top : 0;
    if (auditQuotes(item, 1, 2).length && $('gcStep1')) {
      var det = $('gcStep1').querySelector('details[data-track="full_answer"]'), wasOpen = !!(det && det.open);
      $('gcStep1').outerHTML = answerStepHTML(item, out, item.combo ? out.combinations[item.combo - 1] : null, 2);
      var d2 = wasOpen && $('gcStep1').querySelector('details[data-track="full_answer"]');
      if (d2) d2.open = true;
    }
    slot.outerHTML = acPairHTML(item, out, j) + qBoxHTML('P', item, j);
    if (anchor) { var dy = anchor.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); }
  }
  function revealAudit(item, n) {
    n = n || 1;
    var slot = $(lockId(n));
    if (!slot) return;
    var out = outOf(S.order[curStep().u]), j = jm(item);
    var anchor = $('gcQ' + n), top0 = anchor ? anchor.getBoundingClientRect().top : 0;
    var ak = isAKItem(item);   // audit_check (세트 v7~): ① 답변 · ③ 감사의 모양이 다름 (renderAkItemMain)
    var a9 = ak && isAK9();   // 세트 v9 (ak9): ① 에는 감사의 인용을 표시하지 않음 · ③ = ak9AuditStepHTML
    if (!a9 && auditQuotes(item, n, n).length && $('gcStep1')) {
      var det = $('gcStep1').querySelector('details[data-track="full_answer"]'), wasOpen = !!(det && det.open);
      var cb = item.combo ? out.combinations[item.combo - 1] : null;
      $('gcStep1').outerHTML = ak ? akAnswerStepHTML(item, out, cb, nRevealed(item, j)) : answerStepHTML(item, out, cb, nRevealed(item, j));
      var d2 = wasOpen && $('gcStep1').querySelector('details[data-track="full_answer"]');
      if (d2) d2.open = true;
    }
    slot.outerHTML = (a9 ? ak9AuditStepHTML(item, out) : ak ? akAuditStepHTML(item, out) : auditStepHTML(item, out, n)) + qBoxHTML(n + 1, item, j) +
      (n < nAudItem(item) ? lockedAuditHTML(item, n + 1) : '');
    if (ak) akRefresh(item);   // ② 「감점 기준」 · 「인용 출처」에 감사의 표시를 더함
    if (anchor) { var dy = anchor.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); }
  }
  // 아직 답하지 않은 곳: [안내 문구 key, 그 칸의 선택자, 문구 변수] (null = 다 답함)
  function gapInfo(item, j) {
    if (isRC(item)) return q1Done(item, j) ? prefGap(item, j) : ['gc.err.rcq1', '#gcQ1 [data-rcv]'];
    if (j.r_agree !== true && j.r_agree !== false) return ['gc.err.q1', '#gcQ1 [data-q1]'];
    if (j.r_agree === false) {
      if (!j.r_verdict) return ['gc.err.q1verdict', '#gcQ1 [data-q1v]'];
      var g1 = reasonGap(raterReasonList(item), j.r_reasons, j.r_other);
      if (g1) return g1 === 'other' ? ['gc.err.other', '#gcQ1o'] : ['gc.err.q1reason', '#gcQ1 [data-q1r]'];
    }
    var multi = nAudItem(item) > 1, ac = isAC(item);
    for (var n = 1; n <= nAudItem(item); n++) {
      var q = n + 1, vars = ac ? { q: qNo(item, q), n: posName(n) } : { q: q, n: n }, v = aAgree(j, n);
      if (v === null) return [multi ? 'gc.err.qa' : 'gc.err.q2', '#gcQ' + q + ' [data-q' + q + ']', vars];
      if (v === false) {
        var g2 = reasonGap(auditReasonList(item, n), j[AK(n, 'reasons')], j[AK(n, 'other')]);
        if (g2) return g2 === 'other' ? ['gc.err.other', '#gcQ' + q + 'o'] : [multi ? 'gc.err.qareason' : 'gc.err.q2reason', '#gcQ' + q + ' [data-q' + q + 'r]', vars];
      }
    }
    return hasPref(item) ? prefGap(item, j) : null;
  }
  // 사전 검증의 '어느 쪽이 더 낫습니까?' 빈칸
  function prefGap(item, j) {
    var vars = { q: qNo(item, 'P') };
    if (j.pref !== 'A' && j.pref !== 'B' && j.pref !== 'same') return ['gc.err.pref', '#gcQP [data-pref]', vars];
    var g = reasonGap(prefList(item, j), j.pref_reasons, j.pref_other);
    if (g) return g === 'other' ? ['gc.err.other', '#gcQPo'] : ['gc.err.prefreason', '#gcQP [data-prefr]', vars];
    return null;
  }
  function focusGap(gap) {
    var el = gap && elMain.querySelector(gap[1]);
    if (!el) return;
    var box = el.closest('.gc-qs') || el;
    // 보이는 영역 = 위 막대 아래 ~ 아래 버튼(dock) 위. 질문 칸이 그 안에 들어가면 칸을, 넘치면 고칠 칸(el) 자체를 그 가운데로
    // (넘치는 칸을 가운데로 맞추면 고칠 칸이 막대·버튼 밑에 가려질 수 있음)
    var top = 0, bottom = window.innerHeight;
    try {
      var tb = $('topbar');
      if (tb) top = Math.max(0, tb.getBoundingClientRect().bottom);
      if (elDock && elDock.offsetHeight) bottom = Math.min(bottom, elDock.getBoundingClientRect().top);
    } catch (_) {}
    if (bottom - top < 120) { top = 0; bottom = window.innerHeight; }
    var target = box.getBoundingClientRect().height <= bottom - top - 16 ? box : el;
    var r = target.getBoundingClientRect();
    window.scrollBy({ top: r.top - ((top + bottom) / 2 - r.height / 2), behavior: reduceMotion() ? 'auto' : 'smooth' });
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
    if (!S || S.screen !== 'eval' || staleTab || askResume || !S.order) return;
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
    var out = outOf(S.order[curStep().u]);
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
    if (e.key === 'Escape' && ui.sheet != null && !cfmOpen() && !refDlgOpen() && elDrawer.hidden) { e.preventDefault(); closeSheet(); return; }
    if (cfmOpen()) {   // 확인 창 (세트 v8 조합 바꾸기): Esc = 취소, Tab = 두 단추 사이에서만
      if (e.key === 'Escape') { e.preventDefault(); closeConfirm(); return; }
      if (e.key === 'Tab') {
        e.preventDefault();
        var cb2 = [cfm.no, cfm.yes], ci = cb2.indexOf(document.activeElement);
        cb2[ci < 0 ? 0 : (ci + 1) % 2].focus();
      }
      return;
    }
    if (refDlgOpen()) {   // reference 팝업이 위에 떠 있으면 그것부터 (Esc = 닫기, Tab = 팝업 안에서만)
      if (e.key === 'Escape') { e.preventDefault(); closeRef(); return; }
      if (e.key === 'Tab') trapRefTab(e);
      return;
    }
    if (e.key === 'Escape') { closeDrawer(); return; }
    if (!elDrawer.hidden && e.key === 'Tab') {
      var f = [$('drawerClose'), elDrawerBody];
      var at = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  });

  // ---------------------------------------------------------------------------
  // Reference pop-up (세트 v6~): reference·가이드라인 출처를 누르면 원문을 보여 주는 대화상자
  //   REFS = 지금 판정 화면의 팝업 목록 (버튼의 data-ref = index). 판정 화면 전체를 다시 그릴 때 비우고, 감사 의견이 열릴 때 덧붙인다.
  //   가이드라인 reference: 인용한 원문 발췌와 그 출처(Section·권고·Table·Figure·합의문·HIRA 조항), 원문 안에 인용 부분 표시,
  //   (접힘) 이 채점 항목의 가이드라인 원문 전체 · CDSS 답변: 그 답(인용 부분 표시) · 채점 항목: 기준 원문 · 환자 기록: 인용 + 기록 전체
  //   출처가 불확실한 발췌는 후보만, 모르는 발췌는 '미표시'로 보여 준다 (추측하지 않음). 판정마다 연 횟수 = opened.refs
  // ---------------------------------------------------------------------------
  var REFS = [];
  function refBtnHTML(spec, inner, cls, attrs) {
    REFS.push(spec);
    return '<button type="button" class="' + (cls || 'gc-refbtn') + '" data-ref="' + (REFS.length - 1) + '" aria-haspopup="dialog"' + (attrs || '') + '>' + inner + '</button>';
  }
  var CLOSE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z"/></svg>';
  var refDlg = null, refLastFocus = null, refOpen = -1;
  function ensureRefDlg() {
    if (refDlg) return refDlg;
    var bd = document.createElement('div');
    bd.className = 'gc-refdlg-backdrop'; bd.id = 'refBackdrop'; bd.hidden = true;
    var d = document.createElement('section');
    d.className = 'gc-refdlg'; d.id = 'refDlg'; d.hidden = true;
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'refDlgTitle');
    d.innerHTML = '<div class="gc-refdlg-head"><div class="gc-refdlg-tt"><h2 id="refDlgTitle"></h2><p id="refDlgWho"></p></div>' +
      '<button type="button" class="btn-icon" id="refDlgClose">' + CLOSE_SVG + '</button></div>' +
      // 본문 = 스크롤 영역: 키보드로도 읽을 수 있게 Tab 으로 갈 수 있음 (닫기 → 본문 → 본문 안의 버튼; 화살표·PageDown·Space 로 스크롤)
      '<div class="gc-refdlg-body" id="refDlgBody" tabindex="0" role="region" aria-labelledby="refDlgTitle"></div>';
    document.body.appendChild(bd);
    document.body.appendChild(d);
    bd.addEventListener('click', closeRef);
    d.querySelector('#refDlgClose').addEventListener('click', closeRef);
    d.addEventListener('click', function (e) {
      var rt = e.target.closest('button[data-rt]');
      if (rt) {   // 채점 기준 전체 (v10~): [용어] → 용어 정의를 펴고 그 정의로 이동
        var tk = rt.getAttribute('data-rt'), box = d.querySelector('#rubTerms');
        var dt = d.querySelector('#rubT-' + encodeURIComponent(tk).replace(/%/g, '_'));
        if (box && dt) {
          box.open = true;
          dt.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
          try { dt.focus({ preventScroll: true }); } catch (_) {}
          dt.classList.remove('flash'); void dt.offsetWidth; dt.classList.add('flash');
        }
        return;
      }
      var pd = e.target.closest('button[data-pd]');
      if (pd) {   // 다른 판정 팝업: 같은 채점 항목의 감점 기준 전체 보기 / 접기
        var rest = d.querySelector('#rdPeerRest'), open = pd.getAttribute('aria-expanded') !== 'true';
        if (rest) rest.hidden = !open;
        pd.setAttribute('aria-expanded', String(open));
        pd.textContent = t(open ? 'gc.ak.critLess' : 'gc.ak.critAll');
        return;
      }
      var b = e.target.closest('button[data-rd]');
      if (!b) return;
      var k = Number(b.getAttribute('data-rd'));   // 출처 목록의 항목 → 그 항목의 원문으로 이동
      var sec = d.querySelector('#rdItem' + k);
      if (sec) { sec.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' }); try { sec.focus({ preventScroll: true }); } catch (_) {} }
    });
    refDlg = { bd: bd, el: d, title: d.querySelector('#refDlgTitle'), who: d.querySelector('#refDlgWho'),
      body: d.querySelector('#refDlgBody'), close: d.querySelector('#refDlgClose') };
    return refDlg;
  }
  function refDlgOpen() { return !!(refDlg && !refDlg.el.hidden); }
  function openRef(idx) {
    var spec = REFS[idx];
    if (!spec || !onItem()) return;
    tick();
    var D = ensureRefDlg(), first = D.el.hidden;
    refOpen = idx; fullOpen = false; rubOpen = false;
    fillRef(spec);
    if (first) {
      refLastFocus = document.activeElement;
      D.el.hidden = false; D.bd.hidden = false;
      document.body.style.overflow = 'hidden';
      elLayout.inert = true; $('topbar').inert = true;
    }
    var j = jm(curItem());
    j.opened.refs = (Number(j.opened.refs) || 0) + 1;
    if (spec.type === 'src') j.opened.source = true;
    if (spec.type === 'peer') j.opened.peers = (Number(j.opened.peers) || 0) + 1;
    save();
    D.body.scrollTop = 0;
    var focusEl = spec.type === 'src' && spec.k >= 0 ? D.el.querySelector('#rdItem' + spec.k) : null;
    if (focusEl) { focusEl.scrollIntoView({ block: 'start' }); try { focusEl.focus({ preventScroll: true }); } catch (_) {} }
    else D.close.focus();
  }
  function fillRef(spec) {
    var D = ensureRefDlg(), title, who = '', h;
    D.close.setAttribute('aria-label', t('gc.close'));
    if (spec.type === 'src') {
      title = t('gc.refdlg.srcTitle', { el: spec.item.element });
      h = srcDlgHTML(spec.item, spec.k);
    } else if (spec.type === 'peer') {
      // 감사 의견(또는 AI 채점 사유)이 든 다른 판정: 제목 아래 줄 = '모델 A · 조합 1 · 같은/다른 채점 항목' (모델 글자 = 이 세션의
      //   글자) + 이 조합에서 선생님이 검증하는 판정이면(checked) ' · 판정 n'
      var pu = S && S.order ? curStep() : null, pm = modelLetter(pu ? pu.u : 0);
      title = t(spec.p.by === 'rater' ? 'gc.refdlg.peerTitleR' : 'gc.refdlg.peerTitle');
      who = t(spec.p.same_element ? 'gc.refdlg.peerSame' : 'gc.refdlg.peerOther', { m: pm, k: spec.p.combo }) +
        (spec.p.checked ? t('gc.refdlg.peerOrd', { n: spec.p.ordinal }) : '');
      h = peerDlgHTML(spec.p, spec.out, pm, spec.item);
    } else {
      var x = spec.x, kind = refKind(x), cs = S && S.order ? curStep() : null;
      // CDSS 답변 인용: 지금 판정하는 답변(화면의 'CDSS 답변 n' · audit_check 는 '모델 A–D')의 문장임을 제목에 밝힌다
      title = kind === 'answer' && cs && cs.i >= 0
        ? (isAKSess() ? t('gc.refdlg.t.answerM', { m: modelLetter(cs.u) }) : t('gc.refdlg.t.answerU', { u: cs.u + 1 }))
        : t('gc.refdlg.t.' + kind);
      who = spec.who ? t('gc.refdlg.who', { who: spec.who }) : '';
      h = kind === 'guide' ? guideDlgHTML(x, spec.item) : kind === 'answer' ? answerDlgHTML(x, spec.item, spec.out)
        : kind === 'crit' ? critDlgHTML(x, spec.item) : kind === 'patient' ? patientDlgHTML(x, spec.item, spec.out) : otherDlgHTML(x);
    }
    D.title.textContent = title;
    D.who.textContent = who; D.who.hidden = !who;
    D.body.innerHTML = srcNoteHTML() + h;
  }
  // ---- 세트 v8 (ak8): 「전체 답변 보기」 팝업 (reference 팝업과 같은 대화상자 — 초점 가둠 · Esc · 닫기 · 스크롤 잠금 · 테마) ----
  //   PI 2026-12-07 「문항을 처음부터 문항 1~5까지를 순서대로 … 토글을 열어서 보는게 아니라 pop-up이 뜨는형태로」: 제목 'CDSS 답변 전체 ·
  //   모델 X · 조합 k' → 조합 k 처방 (신규 → 유지 → 감량 → 중단) → Phase 1 (1.1 · 1.2, 환자 단위) → Phase 2–5 (2.1 … 5.4, 이 조합의 답),
  //   이 판정의 문항 = 「이 문항」 (열면 그 자리로 스크롤). 표시 = ① 과 같음 (AI 채점 노랑 · AI 감사 초록 점선은 감사가 열린 뒤에만 —
  //   열 때마다 그때의 상태로 그림). REFS 에 넣지 않음 (감사가 열려 ① 을 다시 그려도 팝업 목록 순서가 바뀌지 않게).
  //   기록 = opened.full_answer (예전 「전체 답변 보기」 펼침과 같은 필드 · 같은 뜻: 한 번이라도 열었는지)
  var fullOpen = false;
  function fullDlgHTML(item, out) {
    var j = jm(item), cb = item.combo ? out.combinations[item.combo - 1] : null;
    var rq = item.rater.quotes.concat(raterRefQuotes(item)), aq = isRevealed(j, 1) && !isAK9() ? auditQuotes(item, 1, 1) : [];   // ak9: 감사의 인용은 ③ 에만
    var row = function (q, combo) {
      var cur = q === item.question;
      return '<div class="gc-full-row' + (cur ? ' cur' : '') + '"' + (cur ? ' id="gcFullCur"' : '') + '><div class="gc-full-q"><b>' + esc(q) + '</b> ' + esc(qLabel(q)) +
        (cur ? ' <span class="pill orange">' + esc(t('gc.ak8.full.this')) + '</span>' : '') + '</div>' +
        answerBodyHTML(answerParts(out, combo, q), rq, aq) + '</div>';
    };
    return '<div class="gc-full gc-full8">' +
      (cb ? '<h3 class="mini">' + esc(t('gc.ak.rxK', { c: item.combo })) + '</h3>' + rxListHTML(cb.prescription) : '') +
      '<h3 class="mini">' + esc(phaseName(1)) + '</h3>' + ['1.1', '1.2'].map(function (q) { return row(q, 0); }).join('') +
      (cb ? PHASE_GROUPS.map(function (g) {
        return '<h3 class="mini">' + esc(phaseName(g[0])) + '</h3>' + g[1].map(function (q) { return row(q, item.combo); }).join('');
      }).join('') : '') +
    '</div>';
  }
  function fillFull() {
    var D = ensureRefDlg(), st = curStep(), item = curItem();
    D.close.setAttribute('aria-label', t('gc.close'));
    D.title.textContent = t('gc.ak8.full.title', { m: modelLetter(st.u), c: item.combo });
    D.who.textContent = ''; D.who.hidden = true;
    D.body.innerHTML = srcNoteHTML() + fullDlgHTML(item, outOf(S.order[st.u]));
  }
  function openFull() {
    if (!onItem() || !isAK8()) return;
    tick();
    var D = ensureRefDlg(), first = D.el.hidden;
    refOpen = -1; fullOpen = true; rubOpen = false;
    fillFull();
    if (first) {
      refLastFocus = document.activeElement;
      D.el.hidden = false; D.bd.hidden = false;
      document.body.style.overflow = 'hidden';
      elLayout.inert = true; $('topbar').inert = true;
    }
    trackOpen('full_answer');
    save();
    D.body.scrollTop = 0;
    var cur = D.body.querySelector('#gcFullCur');
    if (cur) D.body.scrollTop = Math.max(0, cur.getBoundingClientRect().top - D.body.getBoundingClientRect().top - 12);
    try { D.close.focus({ preventScroll: true }); } catch (_) {}
  }
  function closeRef() {
    if (!refDlgOpen()) return;
    tick();
    var idx = refOpen, wasFull = fullOpen, wasRub = rubOpen;
    refDlg.el.hidden = true; refDlg.bd.hidden = true;
    refOpen = -1; fullOpen = false; rubOpen = false;
    if (elDrawer.hidden) {
      document.body.style.overflow = '';
      elLayout.inert = false; $('topbar').inert = false;
    }
    // 연 버튼으로 돌아감 (그 사이 화면을 다시 그렸으면(언어 전환) 같은 reference 의 새 버튼으로)
    var f = refLastFocus && document.body.contains(refLastFocus) ? refLastFocus
      : wasFull ? elMain.querySelector('[data-act="fullans"]') : wasRub ? rubBtnBack()
        : (idx >= 0 ? elMain.querySelector('[data-ref="' + idx + '"]') : null);
    if (f && f.focus) { try { f.focus({ preventScroll: true }); } catch (_) {} }
    save();
  }
  // ---- 세트 v9 (ak9): 「채점 기준 전체」 팝업 (reference 팝업과 같은 대화상자) — 이 판정의 채점 항목 이름 → 적용 대상 → 감점 조건 전체
  //   (예) → 감점하지 않는 경우 전체 (적용 범위 · 예) → 용어 정의 (접힘). GC_DATA.rubric (cases/expert/gc_rubric_v9.json, 빌드가 판정
  //   블록의 조건 문구와 같은지 확인 — cases_lib/rubric.py). ② · ③ 「감점 근거」의 단추로 열림: 어느 AI 의 근거도 아닌 같은 채점 기준이므로
  //   누가 어느 조건을 적용했는지는 표시하지 않음 (그것은 각 블록의 「감점 근거」). 기록 = opened.rubric (연 횟수, GC_Raw 만)
  var rubOpen = false, rubFrom = '';   // rubFrom = 연 단추가 있던 패널 (② gcAkCrit / ③ gcAkCritA) — 다시 그린 뒤 닫으면 그 패널의 단추로 돌아감
  function rubBtnBack() {
    var b = rubFrom ? elMain.querySelector('#' + rubFrom + ' [data-act="rubric"]') : null;
    if (b && b.offsetParent) return b;
    var all = elMain.querySelectorAll('[data-act="rubric"]');
    for (var k = 0; k < all.length; k++) if (all[k].offsetParent) return all[k];
    return b;
  }
  function rubricOf(item) { return (isAK9() && G && G.rubric && G.rubric.elements && item && G.rubric.elements[item.element]) || null; }
  function rubBtnHTML(item) {
    return rubricOf(item) ? '<button type="button" class="gc-more-btn gc-ak9-rubbtn" data-act="rubric" aria-haspopup="dialog">' + esc(t('gc.ak9.rubBtn')) + '</button>' : '';
  }
  // 세트 v10~ (G.rubric.method): 두 AI가 그 판정에서 받은 채점 자료 전부 — 목적 · 근거 종류 · 강도 · 출처, 적용 대상 + 이 판정의 채점표 적용 근거,
  //   조건마다 근거(가이드라인 원문: 국문 번역 위 · 원문 아래 / 채점 원칙 · 환자 기록 · 국내 허가사항의 설명), 다른 항목에서 판단, 문항(근거로
  //   보는 답 · 범위 · 다른 문항에서 판단), 용어 정의(눌러서 이동), 일반 원칙, AI 채점 · AI 감사가 받은 지시. 긴 것은 접힘.
  var HAS = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
  function rubText(s, R, self) {   // [용어] → 정의로 가는 단추, 다른 항목 번호 → 뒤에 그 이름
    var terms = R.terms || {}, names = R.names || {};
    return String(s || '').replace(/Phase(?![A-Za-z_])/g, 'Step').split(/(\[[^\[\]]{1,60}\]|Q\d\.\d-\d\d)/).map(function (x, k) {
      if (k % 2 === 0) return esc(x);
      if (x.charAt(0) === '[') {
        var tm = x.slice(1, -1);
        return HAS(terms, tm) ? '<button type="button" class="gc-rub-tb" data-rt="' + esc(tm) + '" aria-label="' + esc(t('gc.ak9.rub.termAria', { t: tm })) + '">' + esc(x) + '</button>' : esc(x);
      }
      return esc(x) + (x !== self && HAS(names, x) ? '<span class="gc-rub-idnm">(' + esc(names[x]) + ')</span>' : '');
    }).join('');
  }
  // 세트 v10~: ② · ③ 의 AI 글에 나온 다른 채점 항목 번호 뒤에 그 이름 (태그 밖 글자만; 이 판정의 항목은 그대로)
  function idNamesHTML(html, self) {
    var N = G && G.rubric && G.rubric.method ? G.rubric.names || {} : null;
    if (!N) return html;
    return String(html).split(/(<[^>]*>)/).map(function (x) {
      return x.charAt(0) === '<' ? x : x.replace(/Q\d\.\d-\d\d/g, function (id) {
        return id !== self && HAS(N, id) ? id + '<span class="gc-rub-idnm">(' + esc(N[id]) + ')</span>' : id;
      });
    }).join('');
  }
  function rubRefsHTML(refs, R) {
    if (!(refs || []).length) return '';
    var Q = R.quotes || {};
    return '<details class="gc-more gc-rub-refs"><summary>' + esc(t('gc.ak9.rub.refs', { n: refs.length })) + '</summary><ul class="gc-ak-ents gc-rub-rl">' +
      refs.map(function (o) {
        if (o.note != null) {
          return '<li class="gc-ak-ent"><p class="gc-ak-ent-src"><span class="gc-ak9-tag">' + esc(o.id) + '</span><span lang="ko">' + esc(o.doc) + '</span></p>' +
            '<p class="gc-ak-ent-t" lang="ko">' + rubText(o.note, R, '') + '</p></li>';
        }
        var qv = Q[o.k] || {};
        return '<li class="gc-ak-ent"><p class="gc-ak-ent-src"><span class="gc-ak9-tag">' + esc(o.id) + '</span><span lang="en">' + esc(o.doc + ' ' + o.loc) + '</span>' +
          (o.page ? '<span class="gc-ak9-page"> · ' + esc(o.page) + '</span>' : '') + '</p>' +
          (qv.ko && qv.ko === qv.en ? '<div class="gc-psg2"><p class="gc-psg-t gc-psg-ko" lang="ko">' + esc(qv.ko) + '</p></div></li>' :   // 한국어 원문 (HIRA): 한 번만
          '<div class="gc-psg2"><p class="gc-psg-h">' + esc(t('gc.ak.psgKo')) + '</p><p class="gc-psg-t gc-psg-ko" lang="ko">' + esc(qv.ko || '') + '</p>' +
          '<p class="gc-psg-h">' + esc(t('gc.ak.psgEn')) + '</p><p class="gc-psg-t gc-psg-en" lang="en">' + esc(qv.en || '') + '</p></div></li>');
      }).join('') + '</ul></details>';
  }
  function rub10HTML(item) {
    var R = G.rubric, r = R.elements[item.element], q = (R.questions || {})[r.q] || null, terms = R.terms || {}, ten = R.terms_en || {};
    var tx = function (s1) { return rubText(s1, R, item.element); };
    var row = function (x, scope) {
      var ex = x.examples || [];
      return '<li><span class="gc-ak9-tag">' + esc(x.label) + '</span><div class="gc-ak9-ct">' +
        (scope ? '<small class="gc-ak9-scope" lang="ko">' + esc(scope) + '</small> ' : '') + '<span lang="ko">' + tx(x.text) + '</span>' +
        (ex.length ? '<p class="gc-rub-exk">' + esc(t('gc.ak9.rub.ex')) + '</p><ul class="gc-rub-exs">' +
          ex.map(function (s1) { return '<li lang="ko">' + tx(s1) + '</li>'; }).join('') + '</ul>' : '') +
        rubRefsHTML(x.refs, R) + '</div></li>';
    };
    var sheet = (R.sheet || {})[item.id] || '';
    var meta = [t('gc.ak9.rub.kind', { k: r.kind })];
    if (r.strength && r.strength !== 'record') meta.push(t('gc.ak9.rub.strength', { s: t('gc.ak9.rub.st.' + r.strength) !== 'gc.ak9.rub.st.' + r.strength ? t('gc.ak9.rub.st.' + r.strength) : r.strength }));
    var termRow = function (k) {
      return '<dt lang="ko" id="rubT-' + esc(encodeURIComponent(k).replace(/%/g, '_')) + '" tabindex="-1">' + esc(k) +
        (ten[k] ? ' <small class="gc-rub-ten" lang="en">' + esc(ten[k]) + '</small>' : '') + '</dt><dd lang="ko">' + tx(terms[k]) + '</dd>';
    };
    var tl = (r.terms || []).filter(function (k) { return HAS(terms, k); }), tm = (r.tmore || []).filter(function (k) { return HAS(terms, k); });
    var mth = function (key, secs) {
      return '<details class="gc-more gc-rub-ai"><summary>' + esc(t(key)) + '</summary>' + (secs || []).map(function (sc) {
        return '<h4 class="mini gc-rub-aih" lang="ko">' + esc(sc[0]) + '</h4><ul class="gc-rub-ail">' +
          sc[1].map(function (l) { return '<li lang="ko">' + esc(l) + '</li>'; }).join('') + '</ul>';
      }).join('') + '</details>';
    };
    return '<div class="gc-rub gc-rub10">' +
      '<p class="gc-ak-elem-t gc-rub-el"><span class="gc-elem-id">' + esc(item.element) + '</span><span class="gc-ak-dot" aria-hidden="true"> · </span><span lang="ko">' + esc(r.name) + '</span></p>' +
      '<p class="gc-rub-meta" lang="ko">' + esc(meta.join(' · ')) + '</p>' +
      (r.src ? '<p class="gc-rub-src"><span class="gc-rub-srck">' + esc(t('gc.ak9.rub.src')) + '</span> <span lang="en">' + esc(r.src) + '</span></p>' : '') +
      (r.purpose ? '<h3 class="mini">' + esc(t('gc.ak9.rub.purpose')) + '</h3><p class="gc-rub-app" lang="ko">' + tx(r.purpose) + '</p>' : '') +
      (r.applies ? '<h3 class="mini">' + esc(t('gc.ak9.rub.applies')) + '</h3><p class="gc-rub-app" lang="ko">' + tx(r.applies) + '</p>' : '') +
      (sheet ? '<h3 class="mini">' + esc(t('gc.ak9.rub.sheet')) + '</h3><p class="gc-rub-app gc-rub-sheet" lang="ko">' + tx(sheet) + '</p>' : '') +
      '<h3 class="mini">' + esc(t('gc.ak9.condK')) + '</h3><ul class="gc-ak9-conds gc-rub-list">' + (r.deduct || []).map(function (x) { return row(x, ''); }).join('') + '</ul>' +
      ((r.exempt || []).length ? '<h3 class="mini">' + esc(t('gc.ak9.exK')) + '</h3><ul class="gc-ak9-conds ex gc-rub-list">' + r.exempt.map(function (x) {
        return row(x, (x.only_for || []).length ? x.only_for.join('·') + '에만' : '');
      }).join('') + '</ul>' : '') +
      ((r.elsewhere || []).length ? '<h3 class="mini">' + esc(t('gc.ak9.rub.else')) + '</h3><ul class="gc-rub-exs gc-rub-else">' +
        r.elsewhere.map(function (s1) { return '<li lang="ko">' + tx(s1) + '</li>'; }).join('') + '</ul>' : '') +
      (q ? '<h3 class="mini">' + esc(t('gc.ak9.rub.q', { q: r.q })) + '</h3><p class="gc-rub-qt" lang="ko">' + esc(q.title) + ' <small class="gc-rub-ph">' + esc(screenTerms(q.phase)) + '</small></p>' +
        '<p class="gc-rub-exk">' + esc(t('gc.ak9.rub.basis')) + '</p><p class="gc-rub-app" lang="ko">' + tx(q.basis) + '</p>' +
        '<details class="gc-more gc-rub-qd"><summary>' + esc(t('gc.ak9.rub.scope')) + '</summary><p class="gc-rub-app" lang="ko">' + tx(q.scope) + '</p></details>' +
        ((q.elsewhere || []).length ? '<details class="gc-more gc-rub-qd"><summary>' + esc(t('gc.ak9.rub.qelse', { n: q.elsewhere.length })) + '</summary><ul class="gc-rub-exs">' +
          q.elsewhere.map(function (s1) { return '<li lang="ko">' + tx(s1) + '</li>'; }).join('') + '</ul></details>' : '') : '') +
      (tl.length + tm.length ? '<details class="gc-more gc-rub-terms" id="rubTerms"><summary>' + esc(t('gc.ak9.rub.terms', { n: tl.length + tm.length })) + '</summary><dl class="gc-rub-dl">' +
        tl.map(termRow).join('') + '</dl>' + (tm.length ? '<p class="gc-rub-exk gc-rub-tmk">' + esc(t('gc.ak9.rub.tmore')) + '</p><dl class="gc-rub-dl">' + tm.map(termRow).join('') + '</dl>' : '') + '</details>' : '') +
      ((R.rules || []).length ? '<details class="gc-more gc-rub-rules"><summary>' + esc(t('gc.ak9.rub.rules', { n: R.rules.length })) + '</summary><ol class="gc-rub-ol">' +
        R.rules.map(function (s1) { return '<li lang="ko">' + tx(s1) + '</li>'; }).join('') + '</ol></details>' : '') +
      (R.method ? mth('gc.ak9.rub.aiR', R.method.rater) + mth('gc.ak9.rub.aiA', R.method.audit) : '') +
    '</div>';
  }
  function rubDlgHTML(item) {
    if (G.rubric && G.rubric.method) return rub10HTML(item);
    var r = rubricOf(item), terms = (G.rubric && G.rubric.terms) || {};
    var row = function (x, scope) {
      var ex = x.examples || [];
      return '<li><span class="gc-ak9-tag">' + esc(x.label) + '</span><div class="gc-ak9-ct">' +
        (scope ? '<small class="gc-ak9-scope" lang="ko">' + esc(scope) + '</small> ' : '') + '<span lang="ko">' + esc(x.text) + '</span>' +
        (ex.length ? '<p class="gc-rub-exk">' + esc(t('gc.ak9.rub.ex')) + '</p><ul class="gc-rub-exs">' +
          ex.map(function (s1) { return '<li lang="ko">' + esc(s1) + '</li>'; }).join('') + '</ul>' : '') + '</div></li>';
    };
    var tl = (r.terms || []).filter(function (k) { return Object.prototype.hasOwnProperty.call(terms, k); });
    return '<div class="gc-rub">' +
      '<p class="gc-ak-elem-t gc-rub-el"><span class="gc-elem-id">' + esc(item.element) + '</span><span class="gc-ak-dot" aria-hidden="true"> · </span><span lang="ko">' + esc(r.name) + '</span></p>' +
      (r.applies ? '<h3 class="mini">' + esc(t('gc.ak9.rub.applies')) + '</h3><p class="gc-rub-app" lang="ko">' + esc(r.applies) + '</p>' : '') +
      '<h3 class="mini">' + esc(t('gc.ak9.condK')) + '</h3><ul class="gc-ak9-conds gc-rub-list">' + (r.deduct || []).map(function (x) { return row(x, ''); }).join('') + '</ul>' +
      ((r.exempt || []).length ? '<h3 class="mini">' + esc(t('gc.ak9.exK')) + '</h3><ul class="gc-ak9-conds ex gc-rub-list">' + r.exempt.map(function (x) {
        return row(x, (x.only_for || []).length ? x.only_for.join('·') + '에만' : '');   // 보고서의 '감점하지 않는 경우 ① [(가)에만]' 과 같은 표기
      }).join('') + '</ul>' : '') +
      (tl.length ? '<details class="gc-more gc-rub-terms"><summary>' + esc(t('gc.ak9.rub.terms', { n: tl.length })) + '</summary><dl class="gc-rub-dl">' +
        tl.map(function (k) { return '<dt lang="ko">' + esc(k) + '</dt><dd lang="ko">' + esc(terms[k]) + '</dd>'; }).join('') + '</dl></details>' : '') +
    '</div>';
  }
  function fillRub() {
    var D = ensureRefDlg();
    D.close.setAttribute('aria-label', t('gc.close'));
    D.title.textContent = t('gc.ak9.rub.title');
    D.who.textContent = ''; D.who.hidden = true;
    D.body.innerHTML = srcNoteHTML() + rubDlgHTML(curItem());
  }
  function openRub() {
    if (!onItem() || !rubricOf(curItem())) return;
    tick();
    var D = ensureRefDlg(), first = D.el.hidden;
    refOpen = -1; fullOpen = false; rubOpen = true;
    fillRub();
    if (first) {
      refLastFocus = document.activeElement;
      var pn = refLastFocus && refLastFocus.closest ? refLastFocus.closest('.gc-ak-pnl[id]') : null;
      rubFrom = pn ? pn.id : '';
      D.el.hidden = false; D.bd.hidden = false;
      document.body.style.overflow = 'hidden';
      elLayout.inert = true; $('topbar').inert = true;
    }
    var j = jm(curItem());
    j.opened.rubric = (Number(j.opened.rubric) || 0) + 1;
    save();
    D.body.scrollTop = 0;
    try { D.close.focus({ preventScroll: true }); } catch (_) {}
  }
  // 인용문이 들어 있는 원문 발췌 (채점 항목의 가이드라인 원문 source.quote 의 ' … ' 조각 index)
  function locateSegs(item, quote) {
    var ks = [];
    srcSegs(item).forEach(function (sg, k) { if (quoteSpans(sg, quote).length) ks.push(k); });
    return ks;
  }
  // 팝업 안에서만 Tab 이 돌게 (닫기 → 본문(스크롤 영역) → 본문의 버튼·펼침 → 다시 닫기)
  function trapRefTab(e) {
    var f = Array.prototype.filter.call(refDlg.el.querySelectorAll('button, [href], summary, [tabindex]:not([tabindex="-1"])'), function (x) {
      return !x.disabled && (x.offsetWidth || x.offsetHeight || x.getClientRects().length);
    });
    if (!f.length) { e.preventDefault(); return; }
    var a = document.activeElement, first = f[0], last = f[f.length - 1];
    if (!refDlg.el.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (f.indexOf(a) < 0) {
      // 초점이 탭 순서 밖의 요소(tabindex -1 인 출처 칸)에 있으면: 문서 순서로 그 다음(Shift: 앞) 컨트롤, 없으면 처음(끝)으로
      e.preventDefault();
      var nx = e.shiftKey
        ? f.filter(function (x) { return a.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_PRECEDING; }).pop()
        : f.filter(function (x) { return a.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING; })[0];
      (nx || (e.shiftKey ? last : first)).focus();
    }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
  // 이 채점 항목의 감점 기준을 그대로 옮긴 reference ('채점 항목 감점 기준' · '채점 항목 <이 항목 ID> 감점 기준')
  function isOwnCritRef(x, item) {
    var m = String((x && x.label) || '').match(/^채점 항목(?: (\S+))? 감점 기준$/);
    return !!m && (!m[1] || m[1] === item.element);
  }
  // 감점 기준 안의 번호 '(1)' · '(가)' · '①': 조각을 이끄는 번호(머리) = 바로 뒤가 빈칸이고, 앞이 '·' · '[' · '(' · '–' · '~' 가 아니고
  //   '<채점 항목 ID>(의)' · '여기(의)' 뒤가 아닌 것 ('(나)와' · 'Q3.8-11의 (가)로' · '(가)·(나) 모두' · '(가)–(다) 가운데' · '[(1)]' 은
  //   다른 곳을 가리키는 말; '…한 경우, (2) 이 조합의' 는 머리)
  var CLAUSE_RE = /\((?:[0-9]{1,2}|[가-하])\)|[\u2460-\u2473]/g;
  var EL_BEFORE_RE = /Q[0-9]\.[0-9]+-[0-9]+\s*(?:의\s*)?$/;
  function labFamily(l) { return /^\([0-9]/.test(l) ? 'n' : /^\(/.test(l) ? 'k' : 'c'; }
  function critHeads(crit) {
    var s = String(crit || ''), re = new RegExp(CLAUSE_RE.source, 'g'), m, out = [];
    while ((m = re.exec(s))) {
      var pre = s.slice(0, m.index), nx = s.charAt(m.index + m[0].length);
      if (!/\s/.test(nx)) continue;
      if (/[·\[(–~]\s*$/.test(pre) || EL_BEFORE_RE.test(pre) || /여기\s*(?:의\s*)?$/.test(pre)) continue;
      out.push({ at: m.index, lab: m[0], fam: labFamily(m[0]) });
    }
    return out;
  }
  // 근거 문장이 든 이 채점 항목의 번호: 다른 채점 항목 ID 바로 뒤의 번호('Q3.8-11의 (가)')는 빼고, 이 항목 ID 뒤의 번호는 넣는다
  function sentLabels(sent, element) {
    var s = String(sent || ''), re = new RegExp(CLAUSE_RE.source, 'g'), m, out = [];
    while ((m = re.exec(s))) {
      var e = /(Q[0-9]\.[0-9]+-[0-9]+)\s*(?:의\s*)?$/.exec(s.slice(0, m.index));
      if (e && e[1] !== element) continue;
      if (out.indexOf(m[0]) < 0) out.push(m[0]);
    }
    return out;
  }
  // 번호 labels 가 이끄는 부분 [[시작, 끝)]: 그 번호가 머리로 꼭 한 번 나오는 것만 (여러 번이면 어느 것인지 정할 수 없어 표시하지 않음),
  //   머리부터 같은 종류의 다음 머리 또는 그 문장 끝(마침표 + 빈칸 · 글 끝)까지
  function clauseRanges(crit, labels) {
    var s = String(crit || ''), heads = critHeads(s), out = [];
    labels.forEach(function (lab) {
      var hs = heads.filter(function (h) { return h.lab === lab; });
      if (hs.length !== 1) return;
      var h = hs[0], end = s.length;
      heads.forEach(function (o) { if (o.fam === h.fam && o.at > h.at && o.at < end) end = o.at; });
      var dot = s.slice(h.at, end).search(/[.!?](?=\s|$)/);
      if (dot >= 0) end = h.at + dot + 1;
      out.push([h.at, end]);
    });
    return out;
  }
  // ---- 감점 기준 글머리표 (세트 v8 화면 ak8, PI 2026-12-07 「(가) (나) (다) … paragraph로 나타내면 보기 어려우니까 … 다 bullet point로」) ----
  // 괄호 밖의 문장 [[시작, 끝)]: 마침표(! ?) 뒤가 빈칸·글 끝이고 괄호 밖일 때 ('7.0%' 의 소수점 · 괄호 안의 마침표는 문장 끝이 아님;
  //   괄호를 닫는 '.)' 는 문장 끝). 'e.g.' · 'vs.' 같은 줄임말 뒤도 문장 끝이 아님
  function critDepths(s) {
    var d = [], k = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '(' || c === '[' || c === '（') { d[i] = k; k++; }
      else if (c === ')' || c === ']' || c === '）') { if (k > 0) k--; d[i] = k; }
      else d[i] = k;
    }
    return d;
  }
  function critSents(s) {
    s = String(s || '');
    var d = critDepths(s), out = [], st = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i), nx = s.charAt(i + 1);
      if (d[i] !== 0 || !(i + 1 === s.length || /\s/.test(nx))) continue;
      var end = /[.!?]/.test(c) ? !/(?:^|[\s(])(?:e\.g|i\.e|vs|etc|cf|al|approx|Fig|No)$/i.test(s.slice(Math.max(0, i - 8), i))
        : (c === ')' || c === '）') && /[.!?]/.test(s.charAt(i - 1));
      if (end) { out.push([st, i + 1]); st = i + 1; }
    }
    if (s.slice(st).trim()) out.push([st, s.length]);
    return out;
  }
  // 감점 기준을 조각 [{ a, b, lvl }] 으로 (a, b = 원문의 글자 자리 [a, b), 앞뒤 빈칸 뺌 — 조각을 이으면 원문 그대로; lvl 0 = 머리 줄,
  //   1 = 글머리표, 2 = 그 아래 글머리표, 3 = 그 아래). 번호 머리(critHeads) 중 괄호 밖의 것만 목록을 만든다:
  //   맨 앞 '감점:' = 머리 줄 · 문장마다 그 문장의 첫 번호 머리의 종류('(가)' · '(1)' · '①') = 그 문장의 목록(항목 = 그 머리부터 같은
  //   종류의 다음 머리 또는 문장 끝까지, 번호를 앞에 둔 채), 항목 안의 다른 종류 번호 = 그 항목 아래 목록. 번호 앞의 글 = 첫 문장이면
  //   머리 줄에 붙이고('감점: SGLT2i가 활성 약물인데'), 아니면 글머리표 하나(그 아래에 번호 항목). 번호가 없는 문장 = 글머리표 하나
  //   (뒤의 '다만 … 해당 없음이다(…).' 같은 문장도). 문장이 하나뿐이고 번호도 없으면 문단 하나 (lvl 0 하나)
  var CRIT_INTRO_RE = /다음(?:은|이|과\s*같|\s*가운데|\s*중)|[:：]\s*$/;
  function critFrags(crit) {
    var s = String(crit || ''), d = critDepths(s), out = [];
    var heads = critHeads(s).filter(function (h) { return d[h.at] === 0; });
    var add = function (a, b, lvl) {
      while (a < b && /\s/.test(s.charAt(a))) a++;
      while (b > a && /\s/.test(s.charAt(b - 1))) b--;
      if (b > a) out.push({ a: a, b: b, lvl: lvl });
    };
    var sents = critSents(s);
    if (!sents.length) return out;
    if (sents.length === 1 && !heads.length) { add(0, s.length, 0); return out; }
    var lead = /^\s*감점\s*[:：]/.exec(s), leadEnd = lead ? lead[0].length : 0;
    // 목록을 이끄는 문장('다음은 감점하지 않는다.' · '다음이 없으면 충족이다(…).' · '…:') 뒤에 번호로 시작하는 문장들 = 그 문장 아래
    //   글머리표 (리뷰 B3: 예외 ①②③ 이 감점 조건과 같은 층에 보였다). 같은 종류의 번호로 시작하는 문장이 이어지는 동안
    var intro = false, introFam = null;
    sents.forEach(function (sn, si) {
      var from = si === 0 ? leadEnd : sn[0], to = sn[1];
      var hs = heads.filter(function (h) { return h.at >= from && h.at < to; });
      if (!hs.length) {
        if (si === 0) add(0, leadEnd, 0);
        add(from, to, 1);
        intro = CRIT_INTRO_RE.test(s.slice(from, to)); introFam = null;
        return;
      }
      var fam = hs[0].fam, tops = hs.filter(function (h) { return h.fam === fam; }), L = 1;
      if (si > 0 && intro && !/\S/.test(s.slice(from, tops[0].at)) && (introFam === null || introFam === fam)) { L = 2; introFam = fam; }
      else { intro = false; introFam = null; }
      // 첫 문장: 번호 앞의 글은 머리 줄에 — 다만 뒤에 다른 문장이 있으면 그 글(목록을 이끄는 말)을 글머리표 하나로 두고 번호를 그 아래에
      //   (리뷰 결과 R3-1: 'Q4.2-11 … 다음 두 이유 가운데 어느 것도 밝히지 않은 경우:' 아래에 (1)(2)와 뒤 문장들이 한 층으로 보였다)
      if (si === 0 && sents.length > 1 && /\S/.test(s.slice(from, tops[0].at))) { add(0, leadEnd, 0); add(from, tops[0].at, 1); L = 2; }
      else if (si === 0) add(0, tops[0].at, 0);
      else if (/\S/.test(s.slice(from, tops[0].at))) { add(from, tops[0].at, 1); L = 2; }
      tops.forEach(function (h, k) {
        var end = k + 1 < tops.length ? tops[k + 1].at : to;
        var sub = hs.filter(function (x) { return x.fam !== fam && x.at > h.at && x.at < end; });
        if (!sub.length) { add(h.at, end, L); return; }
        add(h.at, sub[0].at, L);
        sub.forEach(function (x, j) { add(x.at, j + 1 < sub.length ? sub[j + 1].at : end, L + 1); });
      });
    });
    return out;
  }
  // 표시 [[시작, 끝)] 중 조각 [a, b) 안에 걸친 것만, 조각 기준 자리로 (조각 경계에 걸친 표시는 나뉨)
  function clipRanges(rs, a, b) {
    return (rs || []).map(function (r) { return [Math.max(r[0], a) - a, Math.min(r[1], b) - a]; }).filter(function (r) { return r[1] > r[0]; });
  }
  // 감점 기준 글머리표 HTML (rr = AI 채점 표시 · ar = AI 감사 표시, 원문 자리): 머리 줄 + 중첩 목록, 표시는 원문과 같은 자리에
  function critListHTML(crit, rr, ar) {
    var s = String(crit || ''), fr = critFrags(s), html = '', d = 0;
    var piece = function (f) { return hl2(s.slice(f.a, f.b), clipRanges(rr, f.a, f.b), clipRanges(ar, f.a, f.b)); };
    if (fr.length === 1 && fr[0].lvl === 0) return '<p class="gc-ak-ct" lang="ko">' + piece(fr[0]) + '</p>';
    fr.forEach(function (f) {
      if (f.lvl === 0) { html += '<p class="gc-ak-cl-lead">' + piece(f) + '</p>'; return; }
      if (!d) { html += '<ul class="gc-ak-cl">'; d = 1; while (d < f.lvl) { html += '<li><ul>'; d++; } }
      else if (f.lvl > d) { while (d < f.lvl) { html += '<ul>'; d++; if (d < f.lvl) html += '<li>'; } }
      else { html += '</li>'; while (d > f.lvl) { html += '</ul></li>'; d--; } }
      html += '<li>' + piece(f);
    });
    if (d) { html += '</li>'; while (d > 1) { html += '</ul></li>'; d--; } html += '</ul>'; }
    return '<div class="gc-ak-ct gc-ak-clw" lang="ko">' + html + '</div>';
  }
  // 글 text 의 [[시작, 끝)] 부분을 표시 (겹쳐도 됨)
  function markRanges(text, ranges) {
    text = String(text || '');
    var f = [], any = false;
    ranges.forEach(function (sp) { for (var i = sp[0]; i < sp[1]; i++) f[i] = 1; any = true; });
    if (!any) return esc(text);
    var html = '', buf = '', cur = 0;
    var flushBuf = function () { html += cur ? '<mark class="gc-hl q">' + esc(buf) + '</mark>' : esc(buf); buf = ''; };
    for (var i = 0; i < text.length; i++) {
      var c = f[i] ? 1 : 0;
      if (c !== cur) { flushBuf(); cur = c; }
      buf += text.charAt(i);
    }
    flushBuf();
    return html;
  }
  // ---- audit_check(세트 v7~) 근거 토글의 표시 도구 ----
  // 인용 quote 가 text 에 있는 자리 (quoteSpans 와 같고, 인용 안의 생략 '...' 도 '…' 처럼 나눈다)
  function akSpans(text, quote) { return quoteSpans(text, String(quote || '').replace(/\.{3}/g, '…')); }
  // 두 표시를 함께 그린다: rr = AI 채점(노랑 'r'), ar = AI 감사(초록 점선 'a'), 겹친 곳 = 두 class (① 답변의 markHTML 과 같은 모양)
  function hl2(text, rr, ar) {
    text = String(text || '');
    var f = [], html = '', buf = '', cur = 0;
    (rr || []).forEach(function (sp) { for (var i = sp[0]; i < sp[1]; i++) f[i] = (f[i] || 0) | 1; });
    (ar || []).forEach(function (sp) { for (var i = sp[0]; i < sp[1]; i++) f[i] = (f[i] || 0) | 2; });
    var put = function () {
      if (buf) html += cur ? '<mark class="gc-hl' + (cur & 1 ? ' r' : '') + (cur & 2 ? ' a' : '') + '">' + esc(buf) + '</mark>' : esc(buf);
      buf = '';
    };
    for (var i = 0; i < text.length; i++) { var c = f[i] || 0; if (c !== cur) { put(); cur = c; } buf += text.charAt(i); }
    put();
    return html;
  }
  // 표시 덩어리 수 (겹치거나 맞닿은 표시는 하나)
  function nRanges(ranges) {
    var n = 0, end = -1;
    (ranges || []).slice().sort(function (a, b) { return a[0] - b[0]; }).forEach(function (r) { if (r[0] > end) n++; end = Math.max(end, r[1]); });
    return n;
  }
  // 표시가 든 조각만 보인다: 문장(마침표 + 빈칸 · 글 끝) 단위, heads = 문장 안에서 조각을 나누는 자리 (감점 기준의 번호 머리 '(가)' 등).
  //   떨어진 조각 사이 · 앞뒤에 생략이 있으면 ' … '. all = 조각이 글 전체 (그러면 '전체' 펼침이 필요 없음)
  function excerpt2(text, rr, ar, heads) {
    var s = String(text || ''), marks = (rr || []).concat(ar || []), units = [], st = 0, re = /[.!?](?=\s|$)/g, m;
    while ((m = re.exec(s))) { units.push([st, m.index + 1]); st = m.index + 1; while (st < s.length && /\s/.test(s.charAt(st))) st++; }
    if (st < s.length) units.push([st, s.length]);
    var pieces = [];
    units.forEach(function (u) {
      var cuts = [u[0]].concat((heads || []).filter(function (p) { return p > u[0] && p < u[1]; })).concat([u[1]]);
      for (var k = 0; k + 1 < cuts.length; k++) {
        var a = cuts[k], b = cuts[k + 1];
        if (marks.some(function (r) { return r[0] < b && r[1] > a; })) pieces.push([a, b]);
      }
    });
    if (!pieces.length) return { html: hl2(s, rr, ar), all: true };
    var clip = function (rs, a, b) {   // 조각 [a, b) 안에 걸친 표시만, 조각 기준 자리로
      return (rs || []).map(function (r) { return [Math.max(r[0], a) - a, Math.min(r[1], b) - a]; }).filter(function (r) { return r[1] > r[0]; });
    };
    var html = '', prev = 0, cut = false;
    pieces.forEach(function (p, k) {
      var a = p[0], b = p[1], txt = s.slice(a, b).replace(/\s+$/, '');
      if (a > prev && /\S/.test(s.slice(prev, a))) { html += (k ? ' ' : '') + '… '; cut = true; }
      else if (k) html += ' ';
      html += hl2(txt, clip(rr, a, b), clip(ar, a, b));
      prev = b;
    });
    if (/\S/.test(s.slice(prev))) { html += ' …'; cut = true; }
    return { html: html, all: !cut };
  }
  function refKind(x) {
    var l = String(x.label || '');
    if (isGuideRef(x)) return 'guide';
    if (/^CDSS 답변/.test(l)) return 'answer';
    if (/^채점 항목/.test(l)) return 'crit';
    if (/^환자 기록/.test(l)) return 'patient';
    return 'other';
  }
  // 원문 text 안에서 인용 quote ('…' 로 이은 여러 조각일 수 있음)와 같은 부분: [[시작, 끝)] (따옴표 모양·공백 차이는 무시)
  function normMap(str) {
    var out = '', map = [], sp = false;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      if (/\s/.test(ch)) { if (!sp && out) { out += ' '; map.push(i); } sp = true; continue; }
      sp = false;
      if (ch === '“' || ch === '”') ch = '"'; else if (ch === '‘' || ch === '’') ch = "'";
      out += ch; map.push(i);
    }
    return { s: out, map: map };
  }
  function quoteSpans(text, quote) {
    var N = normMap(String(text || '')), spans = [];
    String(quote || '').split('…').forEach(function (part) {
      var q = normMap(part).s.trim();
      if (q.length < 4) return;
      var from = 0, k;
      while ((k = N.s.indexOf(q, from)) >= 0) { spans.push([N.map[k], N.map[k + q.length - 1] + 1]); from = k + q.length; }
    });
    return spans;
  }
  function markSpans(text, quote) { return markRanges(text, quoteSpans(String(text || ''), quote)); }
  // 원문 발췌 k 의 출처 줄: 정해진 출처 / 후보 / 미표시
  function segSrcHTML(sm, k) {
    var g = segInfo(sm, k);
    if (g.i !== null && g.i !== undefined && sm.items[g.i]) {
      return srcFullHTML(sm.items[g.i]) + ((g.how === 'agreed' || g.how === 'adjudicated') && !isAK8() ? '<small class="gc-psg-how">' + esc(t('gc.refdlg.how.' + g.how)) + '</small>' : '');
    }
    if (g.c && g.c.length) {
      return '<span class="gc-psg-cand">' + esc(t('gc.refdlg.cand')) + '</span> ' +
        g.c.map(function (c) { return '<b lang="' + langOf(srcShort(sm.items[c])) + '">' + esc(srcShort(sm.items[c])) + '</b>'; }).join('<span class="gc-or">' + esc(t('gc.ref.or')) + '</span>');
    }
    return '<span class="gc-psg-none">' + esc(t('gc.refdlg.noSrc')) + '</span>';
  }
  function passageHTML(sm, segs, k, quote) {
    var text = segs[k] || '', tr = isAK8() && sm ? psgTr(sm, k, text) : null;   // 세트 v8: 국문 번역 + 원문
    return '<div class="gc-psg' + (quote ? ' cited' : '') + '">' +
      '<div class="gc-psg-src">' + (sm ? segSrcHTML(sm, k) : '') + '</div>' +
      (tr ? psgKoEnHTML(tr, text, quote ? quoteSpans(text, quote) : [], [], '', true)
        : '<p class="gc-psg-t" lang="' + langOf(text) + '">' + (quote ? markSpans(text, quote) : esc(text)) + '</p>') + '</div>';
  }
  // 이 채점 항목의 출처 목록 (누르면 출처별 원문으로 — 출처 팝업에서만)
  function srcListHTML(sm, jump) {
    return '<ul class="gc-rd-items">' + sm.items.map(function (it, k) {
      var inner = '<span lang="' + langOf(srcShort(it)) + '">' + esc(srcShort(it)) + '</span>';
      return '<li>' + (jump ? '<button type="button" class="gc-rd-jump" data-rd="' + k + '">' + inner + '</button>' : inner) + '</li>';
    }).join('') + '</ul>';
  }
  function guideDlgHTML(x, item) {
    var sm = srcMap(item), segs = srcSegs(item), ks = (Array.isArray(x.seg) ? x.seg : []).filter(function (k) { return k >= 0 && k < segs.length; });
    var partial = false;
    if (!ks.length) { ks = locateSegs(item, x.quote); partial = ks.length > 0; }   // 인용 전체가 한 발췌에 없으면: 일부가 있는 발췌
    var r = sm ? refItems(x, sm) : { items: [], sure: false };
    var html = '<div class="gc-rd-at">' + (r.items.length
      ? '<p class="gc-rd-k">' + esc(t(r.sure ? 'gc.refdlg.at' : 'gc.refdlg.atCand')) + '</p>' +
        r.items.map(function (k) { return '<p class="gc-rd-src">' + srcFullHTML(sm.items[k]) + '</p>'; }).join(r.sure ? '' : '<p class="gc-or">' + esc(t('gc.ref.or')) + '</p>') +
        (r.own ? '<p class="small muted">' + esc(t('gc.refdlg.ownLabel')) + '</p>' : '')
      : '<p class="gc-rd-k">' + esc(t('gc.refdlg.atNone')) + '</p>' + (sm ? srcListHTML(sm, false) : '<p lang="' + langOf(item.source.label) + '">' + esc(item.source.label) + '</p>')) + '</div>';
    html += '<p class="gc-rd-k">' + esc(t('gc.refdlg.quote')) + '</p><blockquote class="gc-rd-quote" lang="' + langOf(x.quote) + '">' + esc(x.quote) + '</blockquote>';
    if (x.nf) html += '<p class="qloc miss">' + esc(t('gc.ref.nf')) + '</p>';
    if (!ks.length) html += '<p class="notice warn">' + esc(t('gc.refdlg.notInSource')) + '</p>';
    else if (partial) html += '<p class="notice warn">' + esc(t('gc.refdlg.partial')) + '</p>' + ks.map(function (k) { return passageHTML(sm, segs, k, x.quote); }).join('');
    else html += '<p class="gc-rd-k">' + esc(t(ks.length > 1 ? 'gc.refdlg.inSourceN' : 'gc.refdlg.inSource', { n: ks.length })) + '</p>' +
      ks.map(function (k) { return passageHTML(sm, segs, k, x.quote); }).join('');
    if (segs.length) {
      html += '<details class="gc-more gc-rd-all"' + (ks.length ? '' : ' open') + '><summary>' + esc(t('gc.refdlg.all', { n: segs.length })) + '</summary>' +
        segs.map(function (_, k) { return passageHTML(sm, segs, k, ks.indexOf(k) >= 0 ? x.quote : ''); }).join('') + '</details>';
    }
    return html;
  }
  // 채점 항목의 가이드라인 출처 전체: 출처마다 그 원문 발췌, 출처를 정하지 못한 발췌는 끝에 (후보 표시)
  function srcDlgHTML(item, focusK) {
    var sm = srcMap(item), segs = srcSegs(item);
    if (!sm) return '<p lang="' + langOf(item.source.label) + '">' + esc(item.source.label) + '</p><blockquote class="gc-rd-quote" lang="' + langOf(item.source.quote) + '">' + esc(item.source.quote) + '</blockquote>';
    var used = {}, rest;
    var groups = sm.items.map(function (it, k) {
      var ks = [];
      segs.forEach(function (_, sk) { if (segInfo(sm, sk).i === k) { ks.push(sk); used[sk] = 1; } });
      return { k: k, it: it, ks: ks };
    });
    rest = segs.map(function (_, sk) { return sk; }).filter(function (sk) { return !used[sk]; });
    // 세트 v8: 첫머리 안내(출처 개수 · 누르는 법)는 빼고 바로 출처 목록 — 개수는 여는 버튼에 이미 있고 목록은 버튼으로 보인다 (PI 2026-12-06 간결)
    return (isAK8() ? '' : '<p class="gc-rd-lead">' + esc(t('gc.refdlg.srcLead', { n: sm.items.length, m: segs.length })) + '</p>') +
      srcListHTML(sm, true) +
      groups.map(function (g) {
        return '<section class="gc-rd-item' + (g.k === focusK ? ' focus' : '') + '" id="rdItem' + g.k + '" tabindex="-1" aria-labelledby="rdItemH' + g.k + '">' +
          '<h3 class="gc-rd-ih" id="rdItemH' + g.k + '">' + srcFullHTML(g.it) + '</h3>' +
          (g.ks.length ? g.ks.map(function (sk) {
            var how = segInfo(sm, sk).how, tr = isAK8() ? psgTr(sm, sk, segs[sk]) : null;   // 세트 v8: 국문 번역 + 원문 · 'AI 추정' 없음
            if (tr) return '<div class="gc-psg">' + psgKoEnHTML(tr, segs[sk], [], [], '') + '</div>';
            return '<div class="gc-psg"><p class="gc-psg-t" lang="' + langOf(segs[sk]) + '">' + esc(segs[sk]) + '</p>' +
              ((how === 'agreed' || how === 'adjudicated') && !isAK8() ? '<small class="gc-psg-how">' + esc(t('gc.refdlg.how.' + how)) + '</small>' : '') + '</div>';
          }).join('') : '<p class="small muted">' + esc(t(rest.length ? 'gc.refdlg.noPsgRest' : 'gc.refdlg.noPsg')) + '</p>') +
        '</section>';
      }).join('') +
      (rest.length ? '<section class="gc-rd-item rest" aria-labelledby="rdItemRest"><h3 class="gc-rd-ih" id="rdItemRest">' + esc(t('gc.refdlg.restTitle', { n: rest.length })) + '</h3>' +
        rest.map(function (sk) { return passageHTML(sm, segs, sk, ''); }).join('') + '</section>' : '');
  }
  function answerDlgHTML(x, item, out) {
    var html = '<p class="gc-rd-k">' + esc(t('gc.refdlg.quote')) + '</p><blockquote class="gc-rd-quote" lang="ko">' + esc(x.quote) + '</blockquote>';
    var loc = out ? findQuoteAnyCombo(out, item, x.quote) : null;
    var m = String(x.label || '').match(/^CDSS 답변(?: 조합 (\d+))?(?:,\s*|\s+문항\s+|\s+)?(\d+\.\d+)?/), rx = /처방/.test(x.label || '');
    if (loc) {
      var lq = loc.q === 'here' ? item.question : loc.q;   // findQuote: 'here' = 판정한 그 문항의 답
      html += '<p class="gc-rd-k">' + esc(t('gc.refdlg.ansAt', { loc: comboName(loc.combo), q: lq, label: qLabel(lq) })) + '</p>' +
        '<div class="gc-ans-body gc-rd-ans">' + answerBodyHTML(answerParts(out, loc.combo, lq), [x.quote], [], ['q', 'q']) + '</div>';
      if (loc.combo !== item.combo) html += '<p class="qloc other">' + esc(t('gc.loc.otherCombo', { c: loc.combo, q: loc.q, cur: item.combo })) + '</p>';
      return html;
    }
    var c = m && m[1] ? Number(m[1]) : item.combo;
    if (rx && out && c && out.combinations[c - 1]) {
      return html + '<p class="gc-rd-k">' + esc(t('gc.full.rx', { n: c })) + '</p>' + rxListHTML(out.combinations[c - 1].prescription);
    }
    html += '<p class="notice warn">' + esc(t('gc.loc.miss')) + '</p>';
    if (out && m && m[2]) {
      var q = m[2], cc = m[1] ? Number(m[1]) : 0;
      if (!cc || out.combinations[cc - 1]) {
        html += '<p class="gc-rd-k">' + esc(t('gc.refdlg.ansAt', { loc: comboName(cc), q: q, label: qLabel(q) })) + '</p>' +
          '<div class="gc-ans-body gc-rd-ans">' + answerBodyHTML(answerParts(out, cc, q), [], [], ['q', 'q']) + '</div>';
      }
    }
    return html;
  }
  function critDlgHTML(x, item) {
    var html = '<p class="gc-rd-k">' + esc(t('gc.refdlg.quote')) + '</p><blockquote class="gc-rd-quote" lang="ko">' + esc(x.quote) + '</blockquote>';
    var m = String(x.label || '').match(/^채점 항목(?: (\S+))? (감점|지침) 기준$/);
    if (m && m[1] && m[1] !== item.element) return html + '<p class="small muted">' + esc(t('gc.refdlg.critOther', { id: m[1] })) + '</p>';
    if (m && m[2] === '지침') {
      var gk = locateSegs(item, x.quote);
      if (gk.length) return '<p class="small muted">' + esc(t('gc.refdlg.guideCrit')) + '</p>' + guideDlgHTML({ label: x.label, quote: x.quote, seg: gk }, item);
      return html + '<p class="small muted">' + esc(t('gc.refdlg.guideCrit')) + '</p>' +
        (srcSegs(item).length ? '<details class="gc-more gc-rd-all" open><summary>' + esc(t('gc.refdlg.all', { n: srcSegs(item).length })) + '</summary>' +
          srcSegs(item).map(function (_, k) { return passageHTML(srcMap(item), srcSegs(item), k, ''); }).join('') + '</details>' : '');
    }
    var found = quoteSpans(item.criterion, x.quote).length > 0;
    return html + (found ? '' : '<p class="notice warn">' + esc(t('gc.refdlg.critMiss')) + '</p>') +
      '<p class="gc-rd-k">' + esc(t('gc.refdlg.critOf', { id: item.element })) + '</p>' +
      '<div class="gc-psg' + (found ? ' cited' : '') + '"><p class="gc-psg-t" lang="ko">' + markSpans(item.criterion, x.quote) + '</p></div>';
  }
  function patientDlgHTML(x, item, out) {
    var p = DATA.patients[(out && out.patient) || item.patient];
    return '<p class="gc-rd-k">' + esc(t('gc.refdlg.quote')) + '</p><blockquote class="gc-rd-quote" lang="ko">' + esc(x.quote) + '</blockquote>' +
      (p ? '<p class="gc-rd-k">' + esc(t('gc.refdlg.ptRecord', { id: p.id })) + '</p><div class="gc-rd-pt">' + patientHTML(p, true) + '</div>' : '');
  }
  function otherDlgHTML(x) {
    return (x.label ? '<p class="gc-rd-k" lang="' + langOf(x.label) + '">' + esc(screenTerms(x.label)) + '</p>' : '') +
      '<blockquote class="gc-rd-quote" lang="' + langOf(x.quote) + '">' + esc(x.quote) + '</blockquote>';
  }
  // 감사 의견·AI 채점 사유가 든 다른 판정 (peers, 세트 v7~ audit_check; 보통 검증 대상이 아니므로 AI 감사 표시·질문 없이 그 판정의 AI 채점만):
  //   채점 항목(같은 채점 항목이면 감점 기준은 ② 와 같으므로 첫 문장 + 「감점 기준 전체 보기」) → AI 채점(판정 + 사유; 근거 표시 없음)
  //   → 그 조합의 CDSS 답변(그 판정의 AI 채점 인용 = 노란 표시, 다른 답에 있으면 그 답도) → 안내 한 줄. m = 이 세션의 모델 글자
  //   이 조합에서 선생님이 검증하는 판정(p.checked, 판정 p.ordinal)이면: AI 채점 아래에 그 판정의 AI 감사 표시 + 한 줄 요약(그 판정
  //   화면의 ① 과 같음, 의견 글은 빼고)과 선생님 답(진행 상태에서 바로: peerMineHTML), 안내 = 「이 판정은 이 조합의 판정 n에서 검증합니다」
  function peerItemOf(item, p) {
    var u = item && G && G.units && G.units[item.unit], id = item ? item.unit + '|C' + p.combo + '|' + p.element : '';
    return u ? (u.items.filter(function (x) { return x.id === id; })[0] || null) : null;
  }
  //   선생님 답 (진행 상태에서 바로): AI 채점 동의/비동의 · (감사가 열렸으면) AI 감사 동의/비동의 · 선생님 판정(질문 1) — 아직이면 그렇게
  function peerMineHTML(ci) {
    var cj = S && S.judgments ? S.judgments[ci.id] : null, dot = '<span class="gc-ak-dot" aria-hidden="true"> · </span>';
    if (!cj || (cj.r_agree !== true && cj.r_agree !== false)) return esc(t('gc.refdlg.peerMineNone'));
    var a = isRevealed(cj, 1) ? aAgree(cj, 1) : null, pv = q1Done(ci, cj) ? physVerdict(ci, cj) : '';
    return '<b>' + esc(t('gc.refdlg.peerMine')) + '</b> ' + resHTML('gc.recap.r', cj.r_agree === true) +
      (a !== null ? dot + resHTML('gc.recap.a', a === true) : '') + dot +
      (pv && jComplete(ci, cj) ? esc(t('gc.recap.yours')) + ' ' + vdHTML(pv) : esc(t('gc.refdlg.peerMineOpen')));
  }
  function peerDlgHTML(p, out, m, item) {
    var ci = p.checked ? peerItemOf(item, p) : null;
    // 그 판정의 AI 감사는 그 판정 화면에서 질문 1에 답해 감사가 열린 뒤에만 (감사를 보기 전의 질문 1 답을 지키려고)
    var ca = ci && isRevealed(S && S.judgments ? S.judgments[ci.id] : null, 1) ? auditOf(ci, 1) : null;
    var crit = String(p.criterion || ''), cs = p.same_element ? splitSents(crit) : [];
    var c1 = cs.length > 1 ? cs[0] : crit, rest = cs.length > 1 ? cs.slice(1).join('') : '';
    var critLbl = /^\s*감점/.test(crit) ? '' : '<span class="gc-ak-crit-k" lang="' + uiLang() + '">' + esc(t('gc.elem.crit')) + '</span>';
    var cb = out && out.combinations ? out.combinations[p.combo - 1] : null, rq = (p.rater.quotes || []).slice();
    var ap = cb ? answerParts(out, p.combo, p.question) : { callout: null, text: '' }, others = [], miss = [];
    rq.forEach(function (q) {
      var loc = cb ? findQuote(out, { combo: p.combo, question: p.question }, q) : '';
      if (!loc) miss.push(q); else if (loc !== 'here' && others.indexOf(loc) < 0) others.push(loc);
    });
    others = ALL_Q.filter(function (q) { return others.indexOf(q) >= 0; });
    var oParts = others.map(function (q) { return answerParts(out, p.combo, q); });
    var hasR = hasMark(ap, rq) || oParts.some(function (x) { return hasMark(x, rq); });
    return '<div class="gc-rd-peer">' +
      '<div class="gc-ak-blk gc-ak-elem">' +
        '<h3 class="gc-ak-k">' + esc(t('gc.ak.elemK')) + '</h3>' +
        '<p class="gc-ak-elem-t"><span class="gc-elem-id">' + esc(p.element) + '</span><span class="gc-ak-dot" aria-hidden="true"> · </span><span lang="ko">' + esc(p.title) + '</span></p>' +
        (isAK8() ? (critLbl ? '<p class="gc-ak-crit">' + critLbl + '</p>' : '') + critListHTML(crit, [], [])   // 세트 v8: 감점 기준 글머리표 (전체)
        : '<p class="gc-ak-crit" lang="ko">' + critLbl + esc(c1) + (rest ? '<span id="rdPeerRest" hidden>' + esc(rest) + '</span>' : '') + '</p>' +
        (rest ? '<button type="button" class="gc-more-btn" data-pd="crit" aria-expanded="false" aria-controls="rdPeerRest">' + esc(t('gc.ak.critAll')) + '</button>' : '')) +
      '</div>' +
      '<div class="gc-ak-blk gc-ak-rater">' +
        '<div class="gc-ak-rater-h"><h3 class="gc-ak-k">' + esc(t('gc.ak.raterK')) + '</h3>' + vdHTML(p.rater.verdict) + '</div>' +
        '<h4 class="mini">' + esc(t('gc.rater.reason')) + '</h4><p class="gc-why" lang="ko">' + esc(screenTerms(p.rater.reason).trim() || '—') + '</p>' +
      '</div>' +
      (ca ? '<div class="gc-ak-blk gc-rd-peer-audit gc-ak-audit ' + markOf(ca.mark).key + '">' +
        '<div class="gc-ak-rater-h"><h3 class="gc-ak-k">' + esc(t('gc.refdlg.peerAuditK')) + '</h3>' + mkHTML(ca.mark) + '</div>' +
        '<p class="gc-ak-line">' + akLineHTML(ci) + '</p>' +
      '</div>' : '') +
      (ci ? '<p class="gc-rd-peer-mine">' + peerMineHTML(ci) + '</p>' : '') +
      '<div class="gc-ak-blk gc-ak-ans">' +
        '<h3 class="gc-ak-k">' + esc(t('gc.ak.ansK')) + '</h3>' +
        '<p class="gc-ak-where">' + esc(t('gc.ak.ansWhere', { m: m, c: p.combo, q: p.question })) + ' <span class="muted">' + esc(qLabel(p.question)) + '</span></p>' +
        (cb ? drugChipsHTML(cb) : '') +
        '<div class="gc-ans-body">' + answerBodyHTML(ap, rq, []) + '</div>' +
        (others.length ? '<div class="gc-cited"><h4 class="mini">' + esc(t('gc.refdlg.peerCited')) + '</h4>' + others.map(function (q, i) {
          return '<div class="gc-cited-row" data-q="' + esc(q) + '"><div class="gc-full-q"><b>' + esc(t('gc.q', { q: q })) + '</b> ' + esc(qLabel(q)) + '</div>' +
            answerBodyHTML(oParts[i], rq, []) + '</div>';
        }).join('') + '</div>' : '') +
        (hasR ? '<p class="gc-hl-legend"><span><mark class="gc-hl r">' + esc(t('gc.ans.legendR')) + '</mark> ' + esc(t('gc.refdlg.peerLegend')) + '</span></p>' : '') +
        (miss.length ? '<ul class="gc-quotes">' + miss.map(function (q) {
          return '<li><q lang="ko">' + esc(q) + '</q><span class="qloc miss">' + esc(t('gc.loc.miss')) + '</span></li>';
        }).join('') + '</ul>' : '') +
      '</div>' +
      '<p class="gc-rd-peer-note">' + esc(ci ? t('gc.refdlg.peerNoteChecked', { n: p.ordinal })
        : t(p.by === 'rater' ? 'gc.refdlg.peerNoteR' : 'gc.refdlg.peerNote')) + '</p>' +
    '</div>';
  }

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

    var th = function (k) {   // 12개월 전 · 25년 12월 … 현재 · 26년 12월 (PI 2026-12-21; 날짜는 임의로 정한 표시용)
      var lab = k ? t('ca.pt.m' + k) : t('ca.pt.now');
      return '<span class="lg">' + esc(lab) + '<small class="dt">' + esc(t('ca.pt.d' + k)) + '</small></span>' +
        '<span class="sm">' + esc(lab) + '<small class="dt">' + esc(t('ca.pt.s' + k)) + '</small></span>';
    };
    var head = '<tr><th class="name">' + esc(t('ca.pt.labItem')) + '</th><th>' + th(12) + '</th><th>' + th(9) + '</th><th>' +
      th(6) + '</th><th>' + th(3) + '</th><th class="now">' + th(0) + '</th></tr>';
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

  var DECISION_CLASS = { '신규': 'new', '유지': 'keep', '중단': 'stop', '감량': 'reduce', '증량': 'increase' };
  // 처방 결정(신규·유지·중단·감량·증량)과 급여 여부는 정해진 값 → 화면 언어로. 그 밖의 값은 원문 그대로
  //   ('증량'은 CA 사전에 없어 gc 사전의 gc.rx.increase)
  function decisionHTML(d) {
    var c = DECISION_CLASS[d];
    return c ? esc(t(c === 'increase' ? 'gc.rx.increase' : 'ca.rx.decision.' + c)) : ko(esc(d));
  }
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
  // 처방 약물의 보이는 순서 (세트 v8~ 화면 ak8, PI 2026-12-07 「항상 신규가 젤 앞에. 그다음에 유지. … 중단이 젤 뒤에」; CA app.js 와 같은
  //   규칙): 신규 → 유지 → (그 밖의 결정, 예: 증량) → 감량 → 중단, 같은 결정끼리는 답변의 순서 그대로 (안정 정렬). 화면 표시만 — 데이터·
  //   응답·인용 찾기(akInRx · findQuote)는 답변의 순서 그대로
  var RX_RANK = { '신규': 0, '유지': 1, '감량': 2, '중단': 3 };
  function rxRank(d) { d = String(d == null ? '' : d).trim(); return Object.prototype.hasOwnProperty.call(RX_RANK, d) ? RX_RANK[d] : 1.5; }
  function rxOrder(list) {
    return (list || []).map(function (rx, i) { return { rx: rx, i: i, r: rxRank(rx && rx.decision) }; })
      .sort(function (a, b) { return (a.r - b.r) || (a.i - b.i); }).map(function (x) { return x.rx; });
  }
  function rxShown(list) { return isAK8() ? rxOrder(list) : (list || []); }
  function rxListHTML(list) { return '<div class="rx-list">' + rxShown(list).map(rxHTML).join('') + '</div>'; }
  // 조합은 AI가 붙인 이름 대신 '조합 N' + 약물 구성으로 표시 (CA 와 같음). tag = 감싸는 요소 (버튼 안에서는 'span')
  function drugChipsHTML(cb, tag) {
    tag = tag || 'div';
    return '<' + tag + ' class="cc-drugs">' + rxShown(cb.prescription).map(function (rx) {
      var cls = DECISION_CLASS[rx.decision] || 'keep';
      return '<span class="drug ' + cls + '"><b lang="ko">' + esc(rx.drug) + '</b><em>' + decisionHTML(rx.decision) + '</em></span>';
    }).join('') + '</' + tag + '>';
  }
  // 조합 고르기 화면(audit_check)의 「처방 자세히」: 약물마다 짧은 표 — 약물(계열) · 용량 · 복용법 · 결정 · 조절 계획 · 급여 · 월 비용
  //   (조합 이름은 보이지 않는다: CDSS 의 '1순위' 같은 말이 선택을 이끌 수 있으므로)
  function rxTableHTML(cb) {
    var val = function (v) { v = String(v == null ? '' : v).trim(); return v && !/^[-–—]+$/.test(v) ? '<span lang="ko">' + esc(v) + '</span>' : '—'; };
    var row = function (k, v) { return '<tr><th scope="row">' + esc(t('gc.ak.rx.' + k)) + '</th><td>' + v + '</td></tr>'; };
    return '<div class="gc-rx-list">' + rxShown(cb.prescription).map(function (rx) {
      var cls = DECISION_CLASS[rx.decision] || 'keep', cov = rx.reimbursement === '급여' ? 'cov' : 'nocov';
      return '<table class="gc-rx-t' + (cls === 'stop' ? ' stopped' : '') + '"><tbody>' +
        row('drug', '<b lang="ko">' + esc(rx.drug) + '</b>' + (rx.class ? ' <span class="gc-rx-cls" lang="ko">(' + esc(rx.class) + ')</span>' : '')) +
        row('dose', val(rx.dose)) +
        row('freq', val(rx.frequency)) +
        row('decision', '<span class="badge ' + cls + '">' + decisionHTML(rx.decision) + '</span>') +
        row('titration', val(rx.titration)) +
        row('cost', (rx.reimbursement ? '<span class="badge ' + cov + '">' + coverageHTML(rx.reimbursement) + '</span> ' : '') +
          t('ca.rx.perMonthHtml', { cost: fmtCost(rx.monthly_cost_krw) })) +
      '</tbody></table>';
    }).join('') + '</div>';
  }
  // 앞 모델에서 이미 본 환자: 핵심 요약 (app.js patientSummaryHTML 과 같음) — 전체 기록은 「전체 환자 기록 펼치기」
  function patientSummaryHTML(p) {
    var C = T2D.clinical, cx = C.comorbidities(p);
    // '93mL/min/1.73m²' → ['93', 'mL/min/1.73m²'] (큰 숫자 + 작은 단위)
    var split = function (v) { var m = /^\s*([\d.]+(?:\/[\d.]+)?)\s*(.*)$/.exec(String(v || '')); return m ? [m[1], m[2]] : [String(v || ''), '']; };
    var sbp = split(C.current(p, /^SBP$/i))[0], dbp = split(C.current(p, /^DBP$/i))[0];
    var stats = [['HbA1c', split(C.current(p, /HbA1c/i))], ['eGFR', split(C.current(p, /eGFR/i))],
      ['BMI', split(C.current(p, /체질량지수|^BMI$/i))], [t('ca.pt.bp'), sbp && dbp ? [sbp + '/' + dbp, 'mmHg'] : ['', '']]]
      .filter(function (x) { return x[1][0]; });
    return '<section class="card pt-summary">' +
      '<div class="pt-head"><span class="pt-id">' + esc(p.id) + '</span>' +
      '<span class="pt-demo">' + demoHTML(p.demographics) + '</span>' +
      '<span class="pill" lang="ko">' + esc(p.visit_type) + '</span></div>' +
      '<p class="small muted" style="margin-top:4px">' + esc(t('ca.vig.summaryNote')) + '</p>' +
      '<div class="pt-stats">' + stats.map(function (x) {
        return '<div class="pt-stat"><span class="k">' + esc(x[0]) + '</span><span class="v">' + esc(x[1][0]) +
          (x[1][1] ? '<small>' + esc(x[1][1]) + '</small>' : '') + '</span></div>';
      }).join('') + '</div>' +
      '<p class="cx-title" style="margin-top:14px">' + esc(t('ca.pt.dmComorb')) + '</p>' + dmGridHTML(cx.dm) +
      '<dl class="kv" style="margin-top:14px">' +
        '<dt>' + esc(t('ca.pt.otherConditions')) + '</dt><dd>' + (cx.other.length ? '<div class="tags">' + cx.other.map(function (x) {
          return '<span class="tag" lang="ko">' + esc(x) + '</span>'; }).join('') + '</div>' : '<span class="muted">—</span>') + '</dd>' +
        '<dt>' + esc(t('ca.pt.meds')) + '</dt><dd><ul class="clean">' + liKo(p.medications) + '</ul></dd>' +
      '</dl>' +
    '</section>';
  }
  // 한국어 조사: 앞말의 마지막 글자(숫자는 읽는 소리)의 받침으로 고른다. kind = 'ro' (으로/로) · 'eun' (은/는) · 'gwa' (과/와).
  //   영어 화면은 '' (문장 틀이 따로 있음). 알 수 없으면 '(으)로'처럼 둘 다. 'Met (−1)' → '1'(일) → 로·은·과
  var DIGIT_FINAL = { '0': 'ㅇ', '1': 'ㄹ', '2': '', '3': 'ㅁ', '4': '', '5': '', '6': 'ㄱ', '7': 'ㄹ', '8': 'ㄹ', '9': '' };
  function josa(word, kind) {
    if (uiLang() === 'en') return '';
    var w = String(word == null ? '' : word).replace(/[\s)\]」』”’]+$/, ''), c = w.charAt(w.length - 1), fin = null;
    if (/[0-9]/.test(c)) fin = DIGIT_FINAL[c];
    else if (c >= '가' && c <= '힣') { var k = (c.charCodeAt(0) - 0xAC00) % 28; fin = k === 0 ? '' : k === 8 ? 'ㄹ' : 'x'; }
    if (fin === null) return kind === 'ro' ? '(으)로' : kind === 'eun' ? '은(는)' : '과(와)';
    if (kind === 'ro') return fin === '' || fin === 'ㄹ' ? '로' : '으로';
    if (kind === 'eun') return fin === '' ? '는' : '은';
    return fin === '' ? '와' : '과';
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
  //   cls = 두 표시의 class 이름 (기본 ['r', 'a']; AI Rater 비교 = ['pa', 'pb'] — AI 채점 A·B 의 인용)
  function markHTML(text, rq, aq, cls) {
    var cn = cls || ['r', 'a'];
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
      return '<mark class="gc-hl ' + (c === 'ra' ? cn[0] + ' ' + cn[1] : c === 'r' ? cn[0] : cn[1]) + '">' + esc(s) + '</mark>';
    };
    var html = '', cur = '', buf = '';
    for (var i = 0; i < n; i++) {
      var c2 = (fr[i] ? 'r' : '') + (fa[i] ? 'a' : '');
      if (c2 !== cur) { html += wrap(cur, buf); buf = ''; cur = c2; }
      buf += text.charAt(i);
    }
    return html + wrap(cur, buf);
  }
  function hasMark(ap, qs) {
    return (qs || []).some(function (q) { q = String(q || '').trim(); return q.length >= 4 && partsContain(ap, q); });
  }
  // 답변 본문(케이스 내용)은 lang="ko"; 라벨('다음 방문' 등)만 화면 언어
  function answerBodyHTML(ap, rq, aq, cls) {
    return (ap.callout ? '<span class="callout"><small>' + esc(ap.callout.label) + '</small><span lang="ko">' + markHTML(ap.callout.text, rq, aq, cls) + '</span></span>' : '') +
      (ap.text ? '<p lang="ko">' + markHTML(ap.text, rq, aq, cls) + '</p>' : '<p><span class="muted">' + esc(t('gc.ans.none')) + '</span></p>');
  }

  // ---- 판정 화면: 채점 항목(맥락) → ① CDSS 답변 → ② AI 채점 → 질문 1 → ③ AI 감사 의견(질문 1 뒤에 열림) → 질문 2 ----
  // 문장 안의 작은 단계 번호 배지 (①–④ 글자 대신: 글꼴과 관계없이 단계 머리의 번호와 같은 모양)
  function nbHTML(n) { return '<span class="gc-nb">' + n + '</span>'; }
  // 판정 화면을 읽는 순서 (시작 화면·답변 안내 화면에서 같은 모양으로 보여 줌): ① → ② → 질문 1 → ③ → 질문 2 (감사 2: → ④ → 질문 3)
  //   사전 검증(세트 v6~): AI Rater 비교 ① → ② AI 채점 A·B → 질문 1 → 질문 2 · AI Audit 비교 ① → ② → 질문 1 → ③ AI 감사 A·B → 질문 2-A·2-B → 질문 3
  function readOrderHTML(kind) {
    if (kind === 'rater_compare' || kind === 'audit_compare') {
      var L = kind === 'rater_compare'
        ? [['1', 'gc.order.1'], ['2', 'gc.order.rc2'], ['q', 'gc.order.qRc1'], ['q', 'gc.order.qRcP']]
        : [['1', 'gc.order.1'], ['2', 'gc.order.2'], ['q', 'gc.order.q1'], ['3', 'gc.order.ac3'], ['q', 'gc.order.qAB'], ['q', 'gc.order.qAcP']];
      return '<ol class="gc-order" aria-label="' + esc(t('gc.order.aria')) + '">' + L.map(function (x) {
        var q = x[0] === 'q';
        return '<li' + (q ? ' class="q"' : '') + '>' + (q ? '' : '<span class="gc-step-no" aria-hidden="true">' + x[0] + '</span>') + esc(t(x[1])) + '</li>';
      }).join('') + '</ol>';
    }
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
    var nb = nbHTML(1);
    return loc === 'here' ? t('gc.loc.hereHtml', { nb: nb })
      : loc ? t('gc.loc.otherHtml', { q: esc(loc), nb: nb }) : esc(t('gc.loc.miss'));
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
  // 채점 항목의 source 필드 = 화면의 '가이드라인 출처' ('항목(의) (전체) source' 꼴만; '출처'는 'source'처럼 모음으로 끝나 조사는 그대로)
  // AI 채점 인용의 where 필드(인용을 어디서 따왔는지 적은 출처 표시, 예: '감점 기준' · 'HIRA 고시') = 화면의 '출처 표시' (참고 근거 팝업의
  //   'reference에 적힌 출처 표시'와 같은 말). 바로 뒤에 한글 조사가 붙은 꼴만 (가이드라인 영어 원문의 'where the …' 는 그대로);
  //   '표시'는 모음으로 끝나 조사는 그대로 (세트 v7 의 감사 의견 하나)
  function screenTerms(s) {
    var out = String(s == null ? '' : s).replace(/Rater(는|가)?/g, function (_, p) {
      return 'AI 채점' + (p === '는' ? '은' : p === '가' ? '이' : '');
    }).replace(/(guideline_text(?: 원문)?|guideline_quote|deduct_if)(를|가|는|와|로)?/g, function (_, f, p) {
      return FIELD_TERMS[f.split(' ')[0]] + (p ? AFTER_CONSONANT[p] : '');
    }).replace(/(항목(?:의)?\s+(?:전체\s+)?)source(?![A-Za-z_])/g, '$1가이드라인 출처')
      .replace(/(^|[^A-Za-z_])where(?=[가-힣])/g, '$1출처 표시');
    out = out.replace(/Phase(?![A-Za-z_])/g, 'Step');   // PI 2026-12-21: 화면 말 'Phase' → 'Step' (보고서·채점표 글의 표시만)
    out = vStyle() === 'deduct' ? deductTerms(out) : out;
    // 케이스의 AI 글은 화면 언어와 상관없이 한국어 (typeof: tools/test_gc.js 가 이 함수만 떼어 실행할 때 modOn 이 없다)
    return typeof modOn === 'function' && modOn() ? modTermsKo(out) : out;
  }
  // 판정 이름 '감점' / '감점 없음' (verdict_style 'deduct', 세트 v8~ — PI 2026-12-07): AI 글(사유·감사 의견·출처 표시 …)의 보고서 용어도
  //   화면 말로. 'Met(감점)' · 'Met (−1)' · 'Met' → '감점', 'Not met (0)' · 'Not met' → '감점 없음' — 앞뒤가 로마자가 아닌 것만
  //   ('Metformin' · 'metformin' · 'metric' · 영어 원문의 'met' 은 그대로: 대문자 'Met' 만, 낱말 안은 아님). 둘 다 받침(ㅁ)으로 끝나므로
  //   바로 뒤의 모음 뒤 조사를 받침 뒤 조사로 (로→으로, 를→을, 가→이, 는→은, 와→과; 'Met (−1)로' → '감점으로'). 화면 표시만.
  //   (look-behind 없이 — 이전 iOS Safari 가 문법 오류로 이 파일 전체를 읽지 못하지 않도록)
  var DEDUCT_RE = /(^|[^A-Za-z])(Not\s+[Mm]et(?:\s*\(\s*0\s*\))?|Met\s*\(\s*감점\s*\)|Met(?:\s*\(\s*[−-]\s*1\s*\))?)(?![A-Za-z])(를|가|는|와|로)?/g;
  function deductTerms(s) {
    return String(s == null ? '' : s).replace(DEDUCT_RE, function (_, pre, w, p) {
      return pre + (/^Not/.test(w) ? '감점 없음' : '감점') + (p ? AFTER_CONSONANT[p] : '');
    });
  }
  // 채점표 질문 문장 끝의 시험 지시(답 칸 이름: '(next_visit에서 하나를 고르고, answer에 판단과 근거를 씁니다)')는 화면에서 뺀다
  //   (응답자에게 묻는 말이 아니고 내부 필드 이름이 보이므로; 데이터는 그대로 — 세트 v4 · v7 의 Q4.1 두 판정). 밑줄이 든 필드 이름
  //   (next_visit 등) 바로 뒤에 한글이 오는 맨 끝 괄호만 뺀다 — '(metformin은 제외)' 같은 괄호는 그대로
  function questionText(s) {
    return String(s == null ? '' : s).replace(/\s*\((?=[^()]*[a-z]+_[a-z_]*(?=[가-힣]))[^()]*\)\s*$/, '');
  }
  // 고정 용어(채점 감점 유형 · 감사 오류 유형 '… · …')의 영어 화면 문구. 저장 값(payload audit_category 등)은 한국어 그대로이고,
  // 모르는 용어가 하나라도 있으면 null → 원문(한국어, lang="ko")을 그대로 보여 준다 (새 세트에 새 용어가 들어와도 깨지지 않게).
  var TERM_KEYS = {
    '다루지 않음': 'notAddressed', '틀린 권고': 'wrongRec',
    '답변 내용 오독': 'misread', '환자 사실 오류': 'patientFact', '인용 불일치': 'quoteMismatch',
    '항목 적용 오류': 'misapplied', '사유 부족': 'thinReason', '충족 여부': 'aspectVerdict', '인용과 사유': 'aspectQuotes',
    '결정을 미룸': 'deferred',
    // 세트 v9 (형식 5) AI 감사의 'AI 채점의 잘못' 분류
    '답변에 있는 내용을 없다고 봄': 'fMissed', '답변에 없는 내용을 있다고 봄': 'fPhantom', '감점 기준을 잘못 적용함': 'fMisapplied',
    '환자 기록을 잘못 읽음': 'fRecord', '근거가 판정을 뒷받침하지 않음': 'fUnsupported', '임상적으로 틀린 판단': 'fClinical', '기타': 'fOther'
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
  //   트랙 세트(v6~): 출처 항목마다 칩(Section·권고·Table … ) → 누르면 그 출처의 원문 팝업, '원문 전체 보기' → 모든 원문 팝업
  function sourceHTML(item, h) {
    var sc = item.source;
    if (!sc || !sc.label) return '';
    var sm = srcMap(item);
    h = h || 'h2';   // 제목 태그 (audit_check 판정 화면은 ② 안의 소제목이므로 h4)
    if (isTracks() && sm) {
      var n = srcSegs(item).length;
      return '<div class="gc-src">' +
        '<' + h + ' class="gc-crit-k">' + esc(t('gc.elem.source')) + '</' + h + '>' +
        '<div class="gc-src-chips">' + sm.items.map(function (it, k) {
          return refBtnHTML({ type: 'src', item: item, k: k }, esc(srcShort(it)), 'gc-src-chip');
        }).join('') + '</div>' +
        (n ? refBtnHTML({ type: 'src', item: item, k: -1 }, esc(t('gc.elem.sourceAll', { n: n })), 'gc-more-btn gc-src-all') : '') +
      '</div>';
    }
    var koLbl = /[가-힣]/.test(sc.label);
    return '<div class="gc-src">' +
      '<' + h + ' class="gc-crit-k">' + esc(t('gc.elem.source')) + '</' + h + '>' +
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
  function fullAnswerHTML(item, out, cb, rq, aq, cls) {
    var row = function (q) {
      var cur = q === item.question;
      return '<div class="gc-full-row' + (cur ? ' cur' : '') + '"><div class="gc-full-q"><b>' + esc(q) + '</b> ' + esc(qLabel(q)) +
        (cur ? ' <span class="pill orange">' + esc(t('gc.full.this')) + '</span>' : '') + '</div>' +
        answerBodyHTML(answerParts(out, item.combo, q), rq, aq, cls) + '</div>';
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
    // AI Rater 비교: 표시 두 가지 = AI 채점 A 의 인용(pa) · AI 채점 B 의 인용(pb)
    var rc = isRC(item), cls = rc ? ['pa', 'pb'] : null, rq, aq;
    if (rc) {
      var rA = item.raters[idxAt(item, 'A')], rB = item.raters[idxAt(item, 'B')];
      rq = rA.quotes.concat(refAnswerQuotes(rA.refs)); aq = rB.quotes.concat(refAnswerQuotes(rB.refs));
    } else {
      rq = item.rater.quotes.concat(raterRefQuotes(item)); aq = nOpen ? auditQuotes(item, 1, nOpen) : [];
    }
    var ap = answerParts(out, item.combo, item.question);
    var co = citedOtherQs(out, item, rq, aq), others = co.qs;
    var oParts = others.map(function (q) { return answerParts(out, item.combo, q); });
    var hasR = hasMark(ap, rq) || oParts.some(function (p) { return hasMark(p, rq); });
    var hasA = hasMark(ap, aq) || oParts.some(function (p) { return hasMark(p, aq); });
    // 조합 묶음 순서(트랙 세트): 제목 = 'CDSS 답변 n · 조합 k' (어느 답변의 어느 조합에 대한 내용인지), 아래 줄 = 답 번호
    var grp = S && S.order && curStep() && curStep().g && item.combo;
    var where = grp ? t('gc.ans.whereT', { q: item.question, label: qLabel(item.question) })
      : t('gc.ans.where', { loc: comboName(item.combo), q: item.question, label: qLabel(item.question) });
    var ansTitle = grp ? t('gc.ans.titleT', { u: S.order.indexOf(item.unit) + 1, loc: comboName(item.combo) }) : t('gc.ans.title');
    var citedK = rc ? t('gc.ans.citedPair') : t(co.r && co.a ? 'gc.ans.citedBoth' : co.r ? 'gc.ans.citedR' : 'gc.ans.citedA');
    var cited = others.length ? '<div class="gc-cited"><h3 class="mini">' + esc(citedK) + '</h3>' +
      others.map(function (q, i) {
        return '<div class="gc-cited-row" data-q="' + esc(q) + '"><div class="gc-full-q"><b>' + esc(t('gc.q', { q: q })) + '</b> ' + esc(qLabel(q)) + '</div>' +
          answerBodyHTML(oParts[i], rq, aq, cls) + '</div>';
      }).join('') + '</div>' : '';
    return stepHTML(1, 'gc-answer', stepHeadHTML(1, esc(ansTitle), esc(where)) +
      // 채점표의 질문은 응답자에게 묻는 말이 아니라 인용임을 분명히 (응답자에게 묻는 것은 질문 1·2뿐)
      (item.question_text ? '<p class="gc-qtext"><span class="gc-qtext-k">' + esc(t('gc.ans.qtextK')) + '</span>' +
        esc(t('gc.ans.quote', { q: '\u0000' })).split('\u0000').join('<span lang="ko">' + esc(questionText(item.question_text)) + '</span>') + '</p>' : '') +
      (cb ? drugChipsHTML(cb) : '') +
      '<div class="gc-ans-body">' + answerBodyHTML(ap, rq, aq, cls) + '</div>' +
      cited +
      ((hasR || hasA) ? '<p class="gc-hl-legend">' + (rc
        ? '<span>' + (hasR ? '<mark class="gc-hl pa">' + esc(t('gc.ans.legendPA')) + '</mark> ' : '') +
          (hasA ? '<mark class="gc-hl pb">' + esc(t('gc.ans.legendPB')) + '</mark> ' : '') + t('gc.ans.legendPTextHtml', { nb: nbHTML(2) }) + '</span>'
        : (hasR ? '<span><mark class="gc-hl r">' + esc(t('gc.ans.legendR')) + '</mark> ' + t('gc.ans.legendRTextHtml', { nb: nbHTML(2) }) + '</span>' : '') +
          (hasA ? '<span><mark class="gc-hl a">' + esc(t('gc.ans.legendA')) + '</mark> ' +
            t('gc.ans.legendATextHtml', { nb: nOpen > 1 && !isAC(item) ? nbHTML(3) + nbHTML(4) : nbHTML(3) }) + '</span>' : '')) + '</p>' : '') +
      '<details class="gc-more" data-track="full_answer"><summary>' + esc(t(cb ? 'gc.ans.moreCombo' : 'gc.ans.moreP1')) + '</summary>' +
        fullAnswerHTML(item, out, cb, rq, aq, cls) + '</details>');
  }
  // reference 1건: 출처(화면 언어로 옮길 수 있으면 옮김) + 인용문 + (CDSS 답변 문장이면) 답변 어디에 있는지
  //   nf = 보고서의 자동 대조에서 원문을 찾지 못한 인용 (보고서 표시 그대로 알림)
  //   트랙 세트(v6~): reference 전체가 버튼 → 누르면 팝업(가이드라인 = 출처 위치 + 원문, 답변 = 그 답, 기준 = 기준 원문, 환자 기록)
  //   who = 이 reference 를 든 쪽의 화면 이름 ('AI 채점', 'AI 채점 A', 'AI 감사 B' …)
  function refItemHTML(x, item, out, who) {
    if (!x.quote) return '<li lang="ko">' + esc(screenTerms(x.text || x.label || '')) + '</li>';
    var guide = isGuideRef(x);
    var loc = out && !guide ? findQuoteAnyCombo(out, item, x.quote) : null;
    var other = !!loc && loc.combo !== item.combo;
    var note = !loc ? '' : other ? esc(t('gc.loc.otherCombo', { c: loc.combo, q: loc.q, cur: item.combo })) : locNote(loc.q);
    var gl = guide && isTracks() ? guideRefLabel(x, item) : null;
    var lblEn = x.label && gl === null ? trEvidenceLabel(x.label) : null;
    var lbl = gl !== null ? '<span class="ev-src">' + esc(gl) + '</span>' : !x.label ? '' : lblEn !== null ? '<span class="ev-src">' + esc(lblEn) + '</span>'
      : '<span class="ev-src" lang="ko">' + esc(screenTerms(x.label)) + '</span>';
    var body = lbl + '<q lang="' + langOf(x.quote) + '">' + esc(x.quote) + '</q>' +
      (note ? '<span class="qloc' + (other ? ' other' : '') + '">' + note + '</span>' : '') +
      (x.nf ? '<span class="qloc miss">' + esc(t('gc.ref.nf')) + '</span>' : '');
    if (!isTracks()) return '<li>' + body + '</li>';
    return '<li>' + refBtnHTML({ type: 'ref', x: x, item: item, out: out, who: who || '' },
      body + '<span class="gc-ref-open">' + esc(t(guide ? 'gc.ref.openGuide' : 'gc.ref.open')) + '<span aria-hidden="true"> ›</span></span>', 'gc-refbtn') + '</li>';
  }
  // 판정 사유·감사 의견 안의 근거 표시 (트랙 세트, PI 2026-12-05): reference 목록 대신, 사유의 문장 끝에 작은 표시를 달고
  //   누르면 그 근거의 팝업이 열린다. reference 를 어느 문장에 다는지: 문장과 reference(인용·출처 표시)가 함께 쓰는 낱말
  //   (숫자·영문 낱말·한글 두 글자 묶음)이 가장 많은 문장 (2개 이상일 때만; 최고 점수가 같은 문장이 여럿이면 그중 뒤의 문장),
  //   아니면 마지막 문장 (화면 표시만).
  function splitSents(text) {
    var out = [], st = 0, s = String(text || '');
    for (var k = 0; k < s.length; k++) {
      if ('.!?'.indexOf(s[k]) >= 0 && (k + 1 === s.length || /\s/.test(s[k + 1]))) { out.push(s.slice(st, k + 1)); st = k + 1; }
    }
    if (s.slice(st).trim()) out.push(s.slice(st));
    return out;
  }
  function mkTokens(s) {
    var m = String(s || '').toLowerCase().match(/[0-9]+(?:\.[0-9]+)?|[a-z][a-z0-9\-]*[a-z0-9]|[가-힣]+/g) || [], out = {};
    m.forEach(function (w) {
      if (/^[가-힣]+$/.test(w)) { for (var i = 0; i + 1 < w.length; i++) out[w.substr(i, 2)] = 1; }
      else if (w.length >= 2) out[w] = 2;
    });
    return out;
  }
  // 점수가 가장 높은 문장 (2 이상일 때만; 같은 최고 점수가 여럿이면 그중 뒤의 문장), 아니면 마지막 문장
  function refSentence(sents, x) {
    if (sents.length < 2) return sents.length - 1;
    var rt = mkTokens((x.quote || '') + ' ' + String(x.label || '').replace(/^(가이드라인|채점 항목|CDSS 답변|환자 기록)\s*/, ''));
    var sc = sents.map(function (snt) {
      var st = mkTokens(snt), s = 0;
      Object.keys(st).forEach(function (w) { if (rt[w]) s += rt[w]; });
      return s;
    });
    var bestS = Math.max.apply(null, sc);
    if (bestS < 2) return sents.length - 1;
    for (var k = sc.length - 1; k >= 0; k--) if (sc[k] === bestS) return k;
    return sents.length - 1;
  }
  // 근거 표시 버튼들 (refs 순서). at = 각 reference 가 붙는 문장 번호 (있으면): 같은 종류가 여럿이면 읽는 순서(문장 → reference 순)로
  //   1, 2… 번호를 붙인다. CDSS 답변의 인용은 '답변 인용'으로 부른다 (화면의 'CDSS 답변 n'(답변 순서)과 헷갈리지 않게).
  function refMarksHTML(refs, item, out, who, at) {
    var per = {}, nth = {};
    refs.forEach(function (x) { var k = refKind(x); per[k] = (per[k] || 0) + 1; });
    var order = refs.map(function (_, n) { return n; });
    if (at) order.sort(function (p, q) { return (at[p] - at[q]) || (p - q); });
    var seen = {};
    order.forEach(function (n) { var k = refKind(refs[n]); seen[k] = (seen[k] || 0) + 1; nth[n] = seen[k]; });
    return refs.map(function (x, n) {
      var k = refKind(x), lab = t('gc.mk.' + k);
      var shown = per[k] > 1 ? t('gc.mk.nth', { k: lab, n: nth[n] }) : lab;
      var full = isGuideRef(x) ? (guideRefLabel(x, item) || x.label || '') : (trEvidenceLabel(x.label) || screenTerms(x.label || ''));
      return refBtnHTML({ type: 'ref', x: x, item: item, out: out, who: who || '' },
        '<span class="gc-mk-k">' + esc(shown) + '</span><span class="sr-only ev-src"' + (uiLang() === 'en' && langOf(full) === 'ko' ? ' lang="ko"' : '') + '>' + esc(full) + '</span>',
        'gc-refmk k-' + k, ' data-kind="' + k + '" title="' + esc(t('gc.mk.title', { src: full })) + '"');
    });
  }
  // 다른 판정을 가리키는 말 (peers, 세트 v7~ audit_check): 감사 의견(①)·AI 채점 사유(②)가 다른 조합의 같은 채점 항목('같은 문구의
  //   조합 1은 …') 또는 같은 조합의 다른 채점 항목('이미 Q3.8-11의 (가)로 감점되었습니다')의 판정에 기대면, 그 말(cite)이 든 문장 끝에
  //   「조합 k 판정」/「Qx 판정」 표시 → 누르면 그 판정의 팝업. 문장 = 화면 글(screenTerms 뒤 — '조합 k'·채점 항목 ID 는 그대로)을
  //   빌드와 같은 규칙(peerCites = tools/cases_lib/peers.py cites 의 이식)으로 읽어 그 판정(조합 × 채점 항목)을 처음 가리키는 말이 든
  //   문장: '조합 3.1'(같은 조합의 답 3.1)은 조합 3 이 아니고, '조합 2·3의 Q…'·'Q…(조합 2)'·'조합 1과 3은' 도 빌드처럼 읽는다.
  //   못 찾으면 마지막 문장 (낱말 겹침 추정은 쓰지 않음)
  //   규칙: 조합 번호 = 한 자리 1–9, 뒤에 '.'·숫자 없음 · 목록 = 번호를 '·'/','/와·과·및 로 이은 것 — 이은 번호 뒤가 조사·목록 기호·
  //   글 끝·(빈칸 + 모두·둘·각각·역시·또한·사이·간·중·및·와·과)일 때만 (수·단위는 조합이 아님: '조합 1과 2가지'·'2 mg'·'조합 1, 2주'
  //   = 조합 1; '이상·이하·이내'의 이, '가지'의 가는 조사가 아님) · 채점 항목 = Q3.8-11.
  //   왼쪽부터, 그 자리에서 처음 맞는 것: ① '조합 <목록>의 <채점 항목 목록>' ② '<채점 항목>(조합 <목록>)' ③ '<채점 항목>'(이 판정의
  //   조합) ④ '조합 <목록>'(이 판정의 채점 항목; 바로 뒤가 '의 Q<숫자>'면 아님). 이 판정 자신은 빼고, (조합, 채점 항목)마다 처음 것만
  var PEER_N = '[1-9](?![.0-9])', PEER_AND = '\\s*(?:와|과|및)\\s*',
    PEER_NEXT = '(?=[은는의도에을를와과,·)]|이(?!상|하|내)|가(?!지)|\\s+(?:모두|둘|각각|역시|또한|사이|간|중|및|와|과)|\\s*$)';
  var PEER_LIST = PEER_N + '(?:(?:\\s*[·,]\\s*|' + PEER_AND + ')' + PEER_N + PEER_NEXT + ')*';
  var PEER_EL = 'Q[0-9]\\.[0-9]+-[0-9]+', PEER_ELS = PEER_EL + '(?:(?:\\s*[·,]\\s*|' + PEER_AND + ')' + PEER_EL + ')*';
  var PEER_RE = '조합\\s*(' + PEER_LIST + ')\\s*의\\s*(' + PEER_ELS + ')|(' + PEER_EL + ')\\s*\\(\\s*조합\\s*(' + PEER_LIST + ')\\s*\\)' +
    '|(' + PEER_EL + ')|조합\\s*(' + PEER_LIST + ')';
  function peerCites(text, combo, element) {
    var s = String(text || ''), re = new RegExp(PEER_RE, 'g'), m, hits = [], out = [], seen = {};
    var nums = function (x) { return (String(x).match(/[1-9]/g) || []).map(Number); };
    while ((m = re.exec(s))) {
      var pairs = [];
      if (m[1] !== undefined) nums(m[1]).forEach(function (c) { (m[2].match(new RegExp(PEER_EL, 'g')) || []).forEach(function (e) { pairs.push([c, e]); }); });
      else if (m[3] !== undefined) nums(m[4]).forEach(function (c) { pairs.push([c, m[3]]); });
      else if (m[5] !== undefined) pairs.push([combo, m[5]]);
      else if (/^\s*의\s*Q[0-9]/.test(s.slice(m.index + m[0].length))) continue;
      else nums(m[6]).forEach(function (c) { pairs.push([c, element]); });
      var at = m.index, cite = m[0];
      pairs.forEach(function (pe, n) { if (pe[0] !== combo || pe[1] !== element) hits.push({ pos: at, combo: pe[0], n: n, element: pe[1], cite: cite }); });
    }
    hits.sort(function (a, b) { return a.pos - b.pos || a.combo - b.combo || a.n - b.n; });
    hits.forEach(function (h) { var k = h.combo + '|' + h.element; if (!seen[k]) { seen[k] = 1; out.push({ pos: h.pos, combo: h.combo, element: h.element, cite: h.cite }); } });
    return out;
  }
  // 다른 판정 p 를 처음 가리키는 말의 자리 (화면 글 text, 이 판정 item 의 조합·채점 항목으로 읽음); 없으면 -1
  function peerAt(text, item, p) {
    var hit = peerCites(text, Number(item.combo), item.element).filter(function (c) { return c.combo === p.combo && c.element === p.element; })[0];
    return hit ? hit.pos : -1;
  }
  // text 의 글자 자리 pos 가 든 문장 번호 (splitSents 의 조각은 text 를 앞에서부터 이어 붙인 것); 못 찾으면(-1) 마지막 문장
  function sentAt(sents, pos) {
    if (pos >= 0) for (var k = 0, end = 0; k < sents.length; k++) { end += sents[k].length; if (pos < end) return k; }
    return sents.length - 1;
  }
  // 한 판정의 peers 중 by('audit' = ① 감사 의견 · 'rater' = ② AI 채점 사유)가 든 것: [{ p, n = item.peers 의 번호 }]
  function peersBy(item, by) {
    return (item.peers || []).map(function (p, n) { return { p: p, n: n }; }).filter(function (x) { return x.p.by === by; });
  }
  // 다른 판정 표시: 같은 채점 항목 = '조합 k 판정', 다른 채점 항목 = 'Qx 판정' (번호·판정은 붙이지 않음)
  function peerMarkHTML(x, item, out) {
    var p = x.p, lab = p.same_element ? t('gc.mk.peerCombo', { k: p.combo }) : t('gc.mk.peerEl', { el: p.element });
    return refBtnHTML({ type: 'peer', p: p, n: x.n, item: item, out: out },
      '<span class="gc-mk-k">' + esc(lab) + '</span><span class="sr-only"> ' + esc(t('gc.mk.peerSr', { k: p.combo, el: p.element })) + '</span>',
      'gc-refmk k-peer', ' data-kind="peer" data-peer="' + x.n + '" title="' + esc(t('gc.mk.peerTitle', { k: p.combo, el: p.element })) + '"');
  }
  // 사유 문장 + 문장 끝의 근거 표시 (text 가 비면 표시만 한 줄). 사유 문장은 한국어(lang="ko"), 표시는 화면 언어.
  //   peers = peersBy(…) (그 문장의 근거 표시 뒤에 다른 판정 표시)
  function reasonWithMarksHTML(text, refs, item, out, who, peers) {
    refs = refs || []; peers = peers || [];
    var sents = splitSents(text);
    if (!sents.length) {
      var only = refMarksHTML(refs, item, out, who, null);
      return only.length ? '<p class="gc-why gc-why-marks">' + '<span class="gc-mk-lead">' + esc(t('gc.mk.lead')) + '</span>' + only.join('') + '</p>' : '';
    }
    var at = refs.map(function (x) { return refSentence(sents, x); });
    var marks = refMarksHTML(refs, item, out, who, at);
    var pat = peers.map(function (x) { return sentAt(sents, peerAt(text, item, x.p)); });
    var pmarks = peers.map(function (x) { return peerMarkHTML(x, item, out); });
    return '<p class="gc-why" lang="ko">' + sents.map(function (snt, k) {
      var mk = marks.filter(function (_, n) { return at[n] === k; }).join('') + pmarks.filter(function (_, n) { return pat[n] === k; }).join('');
      return esc(snt) + (mk ? '<span class="gc-mks" lang="' + uiLang() + '">' + mk + '</span>' : '');
    }).join('') + '</p>';
  }
  function refsListHTML(refs, item, out, cls, who) {
    return '<ul class="gc-evidence gc-refs' + (cls ? ' ' + cls : '') + '">' + refs.map(function (x) { return refItemHTML(x, item, out, who); }).join('') + '</ul>';
  }
  // AI 채점의 reference 중 CDSS 답변 문장 (① 에 노란 표시를 함께)
  function refAnswerQuotes(refs) {
    return (refs || []).filter(function (x) { return /^CDSS 답변/.test(x.label || ''); }).map(function (x) { return x.quote; });
  }
  function raterRefQuotes(item) { return refAnswerQuotes(item.rater.refs); }
  // ② AI 채점: 판정 + 감점 유형 + 사유(본문) + 인용 (+ v4~: reference)
  function raterStepHTML(item, out) {
    var r = item.rater, sfx = vStyle() === 'criterion' ? 'C' : vStyle() === 'deduct' ? 'D' : '';   // 판정 이름에 맞는 말 ('Met (−1)' · '감점')
    var why = t(r.verdict === 'deducted' ? 'gc.rater.whyDeducted' + sfx
      : r.verdict === 'met' ? 'gc.rater.whyMet' + sfx : 'gc.rater.whyOther');
    return stepHTML(2, 'gc-rater', stepHeadHTML(2, esc(t('gc.rater.title', { why: why })), '', vdHTML(r.verdict)) +
      raterBodyHTML(r, item, out, t('gc.rater.who'), 'h3', 'r'));
  }
  // AI 채점 한 건의 본문: 감점 유형 + 판정 사유 + 인용한 답변(① 의 어디에 있는지) + reference (h = 소제목 태그, cls = reference 색)
  //   peers = 사유가 든 다른 판정 (audit_check 판정 화면 ② 만: peersBy(item, 'rater'))
  function raterBodyHTML(r, item, out, who, h, cls, peers) {
    var mini = function (k) { return '<' + h + ' class="mini">' + esc(t(k)) + '</' + h + '>'; };
    var quotes = r.quotes.length ? '<ul class="gc-quotes' + (cls && cls !== 'r' ? ' ' + cls : '') + '">' + r.quotes.map(function (q) {
      var loc = findQuote(out, item, q);
      return '<li><q lang="ko">' + esc(q) + '</q><span class="qloc' + (loc ? '' : ' miss') + '">' + locNote(loc) + '</span></li>';
    }).join('') + '</ul>' : '<p class="small muted">' + esc(t('gc.rater.noQuotes')) + '</p>';
    if (isTracks() && Array.isArray(r.refs)) {
      var why = screenTerms(r.reason).trim() ? screenTerms(r.reason) : '';
      peers = why ? (peers || []) : [];
      return (r.verdict === 'deducted' && r.type ? catHTML('gc.rater.type', r.type) : '') +
        mini('gc.rater.reason') + (why ? reasonWithMarksHTML(why, r.refs, item, out, who, peers) : '<p class="gc-why">—</p>' +
          reasonWithMarksHTML('', r.refs, item, out, who)) +
        mini('gc.rater.quotes') + quotes;
    }
    return (r.verdict === 'deducted' && r.type ? catHTML('gc.rater.type', r.type) : '') +
      mini('gc.rater.reason') + '<p class="gc-why" lang="ko">' + esc(screenTerms(r.reason) || '—') + '</p>' +
      mini('gc.rater.quotes') + quotes +
      (Array.isArray(r.refs) ? mini('gc.ref.title') +
        (r.refs.length ? refsListHTML(r.refs, item, out, cls, who) : '<p class="small muted">' + esc(t('gc.ref.none')) + '</p>') : '');
  }
  // ③ (감사 2 는 ④) AI 감사 의견: 표시의 뜻(쉬운 말) + (✗ 판정 보정이면) 보정 전 → 보정 후 + 의견 + 오류 유형 + 근거(reference)
  function auditStepHTML(item, out, n) {
    n = n || 1;
    var a = auditOf(item, n), k = markOf(a.mark).key;
    return stepHTML(n + 2, 'gc-audit ' + k, stepHeadHTML(n + 2, esc(auditTitle(n)), '', mkHTML(a.mark)) +
      auditBodyHTML(item, out, n, multiAud() ? auditName(n) : t('gc.audit.name'), 'h3'));
  }
  // 화면 n 번째 감사의 본문: 표시의 뜻 + (✗ 판정 보정이면) 보정 전 → 보정 후 + 의견 + 오류 유형 + 근거(reference)
  function auditBodyHTML(item, out, n, who, h) {
    var a = auditOf(item, n), k = markOf(a.mark).key, changed = changedByAudit(item, n), refs = auditRefs(a), v4 = Array.isArray(a.refs);
    var meaning = (a.mark === 'major' && !changed) ? t('gc.instrument.mark.majorKept') : markMeaning(a.mark);
    var mini = function (key) { return '<' + h + ' class="mini">' + esc(t(key)) + '</' + h + '>'; };
    var ev = refs.length ? mini(v4 ? 'gc.ref.title' : 'gc.audit.evidence') + refsListHTML(refs, item, out, '', who)
      : v4 ? mini('gc.ref.title') + '<p class="small muted">' + esc(t('gc.ref.none')) + '</p>' : '';
    var ba = changed ? '<div class="gc-ba" role="group" aria-label="' + esc(t('gc.audit.baAria')) + '">' +
        '<div class="gc-ba-from"><small>' + esc(t('gc.audit.from')) + '</small>' + vdHTML(item.rater.verdict, 'struck') + '</div>' +
        '<span class="gc-ba-arrow" aria-hidden="true">→</span>' +
        '<div class="gc-ba-to"><small>' + esc(t('gc.audit.to')) + '</small>' + vdHTML(finalOf(item, n), 'big') + '</div>' +
      '</div>' : '';
    var expl = screenTerms(a.explanation).trim();
    if (isTracks() && v4) {
      return '<p class="gc-mark-mean">' + esc(meaning) + '</p>' + ba +
        (expl || refs.length ? reasonWithMarksHTML(expl, refs, item, out, who) : (k === 'ok' ? '' : '<p class="gc-why">—</p>')) +
        (a.category ? catHTML('gc.audit.category', a.category) : '');
    }
    return '<p class="gc-mark-mean">' + esc(meaning) + '</p>' + ba +
      (expl ? '<p class="gc-why" lang="ko">' + esc(expl) + '</p>' : (k === 'ok' ? '' : '<p class="gc-why">—</p>')) +
      (a.category ? catHTML('gc.audit.category', a.category) : '') + ev;
  }
  function auditTitle(n) { return multiAud() ? t('gc.audit.titleN', { n: n }) : t('gc.audit.title'); }
  function lockId(n) { return n === 1 ? 'gcAuditSlot' : 'gcAudit' + n + 'Slot'; }
  // 감사 n 자리 (앞 질문에 답하기 전): 잠김 안내
  function lockedAuditHTML(item, n) {
    n = n || 1;
    if (isAC(item)) {
      return '<li class="gc-step gc-s3 gc-locked" id="' + lockId(1) + '"><div class="card gc-lock">' +
        '<span class="gc-step-no" aria-hidden="true">3</span><p><b>' + esc(t('gc.ac.title')) + '</b> — ' + esc(t('gc.ac.locked')) + '</p></div></li>';
    }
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
  //   opt = { attr: 버튼 속성 이름 (기본 data-q{q}r), head: 제목 (기본 '동의하지 않는 이유 …') }
  function reasonsHTML(q, list, codes, other, opt) {
    opt = opt || {};
    var picked = pickedCodes(list, codes), kid = 'gcQ' + q + 'rK', attr = opt.attr || ('data-q' + q + 'r');
    var html = '<p class="gc-sub-k" id="' + kid + '">' + esc(opt.head || t('gc.q.reasons')) + '<span class="req" aria-hidden="true">*</span>' +
        ' <span class="gc-multi">' + esc(t('gc.q.multi')) + '</span></p>' +
      '<div class="gc-reasons" role="group" aria-labelledby="' + kid + '">' + list.map(function (r) {
        return '<button type="button" class="ch rs" ' + attr + '="' + esc(r.id) + '" aria-pressed="' + (picked.indexOf(r.id) >= 0) + '">' +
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
      '<p class="gc-q-sub">' + t(isAKItem(item) ? 'gc.q1.subAkHtml' : Array.isArray(item.rater.refs) ? (isTracks() ? 'gc.q1.subMkHtml' : 'gc.q1.subRefHtml') : 'gc.q1.subHtml', { nb: nbHTML(2), vd: vdHTML(rv) }) + '</p>' +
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
    var q = n + 1, ac = isAC(item), multi = ac || multiAud(), v = aAgree(j, n), vars = ac ? { q: qNo(item, q), n: posName(n) } : { q: q, n: n };
    var html = '<p class="gc-q-tag">' + esc(multi ? t('gc.qa.tag', vars) : t('gc.q2.tag')) + '</p>' +
      '<h2 class="gc-q-ask" id="gcQ' + q + 'h">' + esc(multi ? t('gc.qa.ask', vars) : t('gc.q2.ask')) + '<span class="req" aria-hidden="true">*</span></h2>' +
      '<p class="gc-q-sub">' + t(multi ? 'gc.qa.subHtml' : 'gc.q2.subHtml', { op: auditOpinionHTML(item, n), n: vars.n }) + '</p>' +
      choiceHTML(q, v);
    if (v === false) html += '<div class="gc-sub">' + reasonsHTML(q, auditReasonList(item, n), j[AK(n, 'reasons')], j[AK(n, 'other')]) + '</div>';
    var cf = qaConflict(item, j, n);
    if (cf) {
      html += '<p class="notice warn gc-conflict" role="status">' + (cf === 'verdict'
        ? t(multi ? 'gc.qa.noteVerdictHtml' : 'gc.q.noteVerdictHtml', { pv: vdHTML(physVerdict(item, j)), af: vdHTML(finalOf(item, n)), n: vars.n })
        : esc(t(multi ? 'gc.qa.noteBasis' : 'gc.q.noteBasis', vars))) + '</p>';
    }
    return html;
  }
  function qSectionHTML(q, item, j) {
    var inner = q === 'P' ? prefInner(item, j) : q === 1 ? (isRC(item) ? rcQ1Inner(item, j) : q1Inner(item, j)) : qaInner(item, j, q - 1);
    return '<section class="card gc-qcard q' + q + '" aria-labelledby="gcQ' + q + 'h">' + inner + '</section>';
  }
  function qBoxHTML(q, item, j) { return '<li class="gc-qs" id="gcQ' + q + '">' + qSectionHTML(q, item, j) + '</li>'; }
  // ---- 사전 검증(세트 v6~): AI 채점 A·B (rater_compare) · AI 감사 A·B (audit_compare) · '어느 쪽이 더 낫습니까?' ----
  // 화면 자리 배지 (A = 넓은 화면의 왼쪽·휴대폰의 위쪽). 글자 'A'·'B' 를 스크린리더도 읽는다.
  function abBadge(pos) { return '<span class="gc-ab ' + (pos === 'B' ? 'b' : 'a') + '">' + pos + '</span>'; }
  function raterPosName(pos) { return t('gc.rc.name', { p: pos }); }    // 'AI 채점 A'
  function auditPosName(pos) { return t('gc.ac.name', { p: pos }); }    // 'AI 감사 A'
  // ② AI 채점 A · B (나란히; 휴대폰은 A 위·B 아래)
  function rcPairHTML(item, out) {
    var rA = item.raters[idxAt(item, 'A')], rB = item.raters[idxAt(item, 'B')], same = rA.verdict === rB.verdict;
    var col = function (pos, r) {
      var c = 'p' + pos.toLowerCase();
      return '<section class="card gc-col ' + c + '" aria-labelledby="gcRc' + pos + '">' +
        '<header class="gc-col-head">' + abBadge(pos) + '<h3 id="gcRc' + pos + '">' + esc(raterPosName(pos)) + '</h3>' + vdHTML(r.verdict) + '</header>' +
        raterBodyHTML(r, item, out, raterPosName(pos), 'h4', c) + '</section>';
    };
    return '<li class="gc-step gc-s2 gc-pairstep" id="gcStep2" data-step="2">' +
      '<div class="gc-pairhead">' + stepHeadHTML(2, esc(t('gc.rc.title')), esc(t('gc.rc.sub')),
        '<span class="gc-agree ' + (same ? 'same' : 'diff') + '">' + esc(t(same ? 'gc.rc.same' : 'gc.rc.diff')) + '</span>') + '</div>' +
      '<div class="gc-pair-grid">' + col('A', rA) + col('B', rB) + '</div></li>';
  }
  // ③ AI 감사 A · B (질문 1을 다 답하면 함께 열림) — 감사마다 바로 아래에 그 감사의 질문 2-A / 2-B
  function acPairHTML(item, out, j) {
    var col = function (n) {
      var pos = posName(n), a = auditOf(item, n), c = 'p' + pos.toLowerCase();
      return '<div class="gc-pcol">' +
        '<section class="card gc-col ' + c + ' gc-audit ' + markOf(a.mark).key + '" aria-labelledby="gcAc' + pos + '">' +
          '<header class="gc-col-head">' + abBadge(pos) + '<h3 id="gcAc' + pos + '">' + esc(auditPosName(pos)) + '</h3>' + mkHTML(a.mark) + '</header>' +
          auditBodyHTML(item, out, n, auditPosName(pos), 'h4') + '</section>' +
        '<div class="gc-qs" id="gcQ' + (n + 1) + '">' + qSectionHTML(n + 1, item, j) + '</div></div>';
    };
    return '<li class="gc-step gc-s3 gc-pairstep" id="gcStep3" data-step="3">' +
      '<div class="gc-pairhead">' + stepHeadHTML(3, esc(t('gc.ac.title')), esc(t('gc.ac.sub'))) + '</div>' +
      '<div class="gc-pair-grid">' + col(1) + col(2) + '</div></li>';
  }
  // AI Rater 비교의 질문 1: 이 채점 항목의 올바른 판정 (두 AI 채점의 판정과 관계없이)
  function rcQ1Inner(item, j) {
    return '<p class="gc-q-tag">' + esc(t('gc.rcq1.tag')) + '</p>' +
      '<h2 class="gc-q-ask" id="gcQ1h">' + esc(t('gc.rcq1.ask')) + '<span class="req" aria-hidden="true">*</span></h2>' +
      '<p class="gc-q-sub">' + t('gc.rcq1.subHtml', { nb: nbHTML(1) }) + '</p>' +
      '<div class="gc-choice" role="group" aria-labelledby="gcQ1h">' + ['deducted', 'met'].map(function (id) {
        var v = verdictById(id);
        return '<button type="button" class="ch alt v-' + id + '" data-rcv="' + id + '" aria-pressed="' + (j.rc_verdict === id) + '">' +
          '<b>' + esc(tr(v, 'label')) + '</b>' + (tr(v, 'hint') ? '<small>' + esc(tr(v, 'hint')) + '</small>' : '') + '</button>';
      }).join('') + '</div>';
  }
  // '어느 쪽이 더 낫습니까?' (AI Rater 비교 질문 2 · AI Audit 비교 질문 3): A / 비슷함 / B → 이유(여러 개, 기타 = 직접 적기)
  function prefInner(item, j) {
    var rc = isRC(item), pos = j.pref, nm = function (p) { return rc ? raterPosName(p) : auditPosName(p); };
    var btn = function (p) {
      var lab = p === 'same' ? esc(t('gc.pref.same')) : t('gc.pref.betterHtml', { x: abBadge(p) });
      return '<button type="button" class="ch pf ' + (p === 'same' ? 'same' : 'p' + p.toLowerCase()) + '" data-pref="' + p + '" aria-pressed="' + (pos === p) + '"' +
        (p === 'same' ? '' : ' aria-label="' + esc(t('gc.pref.betterAria', { x: nm(p) })) + '"') + '>' + lab + '</button>';
    };
    var html = '<p class="gc-q-tag">' + esc(t(rc ? 'gc.pref.rcTag' : 'gc.pref.acTag', { q: qNo(item, 'P') })) + '</p>' +
      '<h2 class="gc-q-ask" id="gcQPh">' + esc(t(rc ? 'gc.pref.rcAsk' : 'gc.pref.acAsk')) + '<span class="req" aria-hidden="true">*</span></h2>' +
      '<p class="gc-q-sub">' + esc(t(rc ? 'gc.pref.rcSub' : 'gc.pref.acSub')) + '</p>' +
      '<div class="gc-choice gc-pref" role="group" aria-labelledby="gcQPh">' + btn('A') + btn('same') + btn('B') + '</div>';
    if (pos === 'A' || pos === 'B' || pos === 'same') {
      html += '<div class="gc-sub">' + reasonsHTML('P', prefList(item, j), j.pref_reasons, j.pref_other, {
        attr: 'data-prefr', head: pos === 'same' ? t('gc.pref.whySame') : t('gc.pref.whyBetter', { x: nm(pos) }) }) + '</div>';
    }
    var cf = prefConflict(item, j);
    if (cf) html += '<p class="notice warn gc-conflict" role="status">' + cf + '</p>';
    return html;
  }
  // 더 나은 쪽이 앞 질문의 답과 맞지 않는 경우 (막지 않고 다시 확인하도록 알림만)
  //   AI Rater 비교: 두 판정이 다르고, 질문 1의 판정과 같은 쪽이 아니라 다른 쪽을 고름
  //   AI Audit 비교: 고른 쪽 감사에는 비동의, 다른 쪽 감사에는 동의
  function prefConflict(item, j) {
    if (j.pref !== 'A' && j.pref !== 'B') return '';
    var o = j.pref === 'A' ? 'B' : 'A';
    if (isRC(item)) {
      var pv = j.rc_verdict;
      if (!pv || !rcDiffer(item)) return '';
      if (item.raters[idxAt(item, j.pref)].verdict !== pv && item.raters[idxAt(item, o)].verdict === pv) {
        return t('gc.pref.noteRcHtml', { x: esc(raterPosName(j.pref)), y: esc(raterPosName(o)), pv: vdHTML(pv) });
      }
      return '';
    }
    var nP = j.pref === 'A' ? 1 : 2;
    if (aAgree(j, nP) === false && aAgree(j, 3 - nP) === true) return esc(t('gc.pref.noteAc', { x: auditPosName(j.pref), y: auditPosName(o) }));
    return '';
  }

  // ---- 가이드라인 출처 (세트 v6~ GC_DATA.sources[element] = {items, segs}; tools/cases_lib/guideline.py) ----
  //   items[k] = {s, doc, year, kind (rec·table·fig·text·consensus·clause·other), sec, num, grade, sub}
  //   segs[k] = 채점 항목 가이드라인 원문(source.quote 를 ' … ' 로 나눈 발췌) k 의 출처 {i: 항목 index | null, c: 후보 index[], how}
  //   section 제목은 싣지 않는다(검증한 2026년판 제목이 없음) — 번호만
  function srcMap(item) { return (G && G.sources && item && G.sources[item.element]) || null; }
  function srcSegs(item) { return item && item.source && item.source.quote ? String(item.source.quote).split(' … ') : []; }
  function segInfo(sm, k) { return (sm && sm.segs && sm.segs[k]) || { i: null, c: [], how: 'none' }; }
  function langOf(s) { return /[가-힣]/.test(String(s || '')) ? 'ko' : 'en'; }
  function srcDoc(it, long) {   // 문서: 'ADA 2026' (long: 'ADA Standards of Care 2026') · 'ADA/EASD 2026 합의문' · 'HIRA 2026-117'
    if (!it) return '';
    if (it.doc === 'ada') return t(long ? 'gc.src.adaLong' : 'gc.src.ada', { y: it.year });
    if (it.doc === 'consensus') return t('gc.src.consensus', { y: it.year });
    if (it.doc === 'hira' || it.doc === 'kda' || it.doc === 'kdigo') return it.doc.toUpperCase() + ' ' + it.year;
    return '';
  }
  function consensusPart(x) {
    x = String(x || '').trim();
    var m;
    if (x === 'text') return t('gc.src.text');
    if ((m = x.match(/^text:\s*(.+)$/))) return t('gc.src.textOf', { x: m[1] });
    if ((m = x.match(/^Fig\.\s*(.+)$/))) return t('gc.src.fig', { num: m[1] });
    if ((m = x.match(/^Table\s+(.+)$/))) return t('gc.src.table', { num: m[1] });
    if (x === 'Recommendations') return t('gc.src.recs');
    return x;
  }
  // 문서 안의 위치: 'Section 9 · 권고 9.15 (근거 수준 A)' (short: '권고 9.15 (A)') · 'Table 9.2' · 'Section 9 본문 (…)' · 'Figure 4' · '가.2)가)(1)'
  function srcLoc(it, short) {
    if (!it) return '';
    var sec = it.sec != null ? t('gc.src.sec', { n: it.sec }) : '';
    switch (it.kind) {
      case 'rec': return short ? t('gc.src.recShort', { num: it.num, g: it.grade }) : sec + ' · ' + t('gc.src.rec', { num: it.num, g: it.grade });
      case 'table': return (short ? '' : sec + ' · ') + t('gc.src.table', { num: it.num }) + (it.sub ? ' (' + it.sub + ')' : '');
      case 'fig': return (short ? '' : sec + ' · ') + t('gc.src.fig', { num: it.num }) + (it.sub === 'legend' ? ' ' + t('gc.src.legend') : '');
      case 'text': return sec + ' ' + t('gc.src.text') + (it.sub ? ' (' + it.sub + ')' : '');
      case 'consensus': return it.sub ? String(it.sub).split(/;\s*/).map(consensusPart).join(' · ') : t('gc.src.whole');
      case 'clause': return it.num || it.s;
      default: return it.s;
    }
  }
  function srcShort(it) { var d = srcDoc(it), l = srcLoc(it, true); return d ? d + ' · ' + l : l; }
  function srcFullHTML(it) {
    var d = srcDoc(it, true);
    return (d ? '<span class="gc-src-doc">' + esc(d) + '</span>' : '') + '<b class="gc-src-loc" lang="' + langOf(srcLoc(it)) + '">' + esc(srcLoc(it)) + '</b>';
  }
  function isGuideRef(x) { return !!x && (Array.isArray(x.seg) || /^가이드라인/.test(x.label || '')); }
  // reference 자신의 출처 표시가 이 항목의 출처 하나를 가리키면 그 index ('가.2)가)(3)', 'Sec 9 text' 처럼 하나만 적은 경우)
  function ownItem(sm, label) {
    var l = String(label || '').replace(/^가이드라인\s+/, '').trim(), hit = -1, n = 0;
    if (!sm || !l || l.indexOf(';') >= 0) return -1;
    sm.items.forEach(function (it, k) { var x = String(it.s); if (x === l || x.slice(-(l.length + 1)) === ' ' + l) { hit = k; n++; } });
    return n === 1 ? hit : -1;
  }
  // 가이드라인 reference 의 출처: 인용한 원문 발췌들의 출처 (정해진 것 → 없으면 reference 자신의 표시 → 없으면 후보)
  function refItems(x, sm) {
    var det = [], cand = [];
    (Array.isArray(x.seg) ? x.seg : []).forEach(function (k) {
      var g = segInfo(sm, k);
      if (g.i !== null && g.i !== undefined) { if (det.indexOf(g.i) < 0) det.push(g.i); }
      else (g.c || []).forEach(function (c) { if (cand.indexOf(c) < 0) cand.push(c); });
    });
    if (det.length) return { items: det, sure: true };
    var own = ownItem(sm, x.label);
    if (own >= 0) return { items: [own], sure: true, own: true };
    return { items: cand, sure: false };
  }
  // reference 목록에 보이는 출처 이름: '가이드라인 · ADA 2026 · 권고 9.15 (A)' (후보면 '… 또는 …(후보)', 모르면 문서 이름만)
  function guideRefLabel(x, item) {
    var sm = srcMap(item);
    if (!sm) return null;
    var r = refItems(x, sm);
    if (r.items.length) {
      var names = r.items.map(function (k) { return srcShort(sm.items[k]); });
      return r.sure ? t('gc.ref.guide', { src: names.join(' · ') }) : t('gc.ref.guideCand', { src: names.join(t('gc.ref.or')) });
    }
    var docs = [];
    sm.items.forEach(function (it) { var d = srcDoc(it); if (d && docs.indexOf(d) < 0) docs.push(d); });
    return t('gc.ref.guide', { src: docs.join(' · ') || t('gc.src.guideline') });
  }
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
    if (isTracks()) return partPickerT();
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
  // ---- 트랙 세트(v6~): 하실 검증 고르기 — 묶음(사전 검증 / 본평가)마다 카드, 고른 검증의 진행 방법을 바로 아래에 ----
  // Part 의 가상 환자 id ('P051' · 둘 이상이면 'P051, P011')
  function partPatients(p) {
    var out = [];
    ((p && p.sequences[0]) || []).forEach(function (k) { var u = G.units[k]; if (u && out.indexOf(u.patient) < 0) out.push(u.patient); });
    return out.join(', ');
  }
  // Part 의 CDSS 모델 수 (세트 v8 카드: 'CDSS 모델 2개'; 이름은 쓰지 않음)
  function partModels(p) {
    var ms = [];
    ((p && p.sequences[0]) || []).forEach(function (k) { var m = unitModel(k); if (ms.indexOf(m) < 0) ms.push(m); });
    return ms.length;
  }
  function partCardHTML(p) {
    var done = draft.done_parts.indexOf(p.id) >= 0, k = partKind(p), ak = k === 'audit_check';
    var n = ak ? 0 : partItemCount(p), min = minutesRange(n, p);   // audit_check: 판정 수는 고르는 조합에 따라 달라 보이지 않는다
    // 세트 v8 (ak8): 한 줄 'P051 · P011 · CDSS 모델 2개 · 약 40분' (시간을 따로 굵게 쓰지 않음 — 한 번만)
    var a8 = ak && ak8Data();
    var sub = k === 'rater_compare' ? t('gc.part.subRc', { min: min }) : k === 'audit_compare' ? t('gc.part.subAc', { min: min })
      : a8 ? t(min ? 'gc.ak8.part.sub' : 'gc.ak9.part.sub', { pts: partPatients(p).split(', ').join(' · '), m: partModels(p), min: min })
      : ak ? t('gc.ak.part.sub', { p: partPatients(p), u: partShape(p).u }) : t('gc.part.sub', { min: min, u: partShape(p).u });
    return '<button type="button" class="part-card" data-part="' + esc(p.id) + '" aria-pressed="' + (!done && draft.part === p.id) + '"' + (done ? ' disabled' : '') + '>' +
      // 마지막 낱말은 앞 낱말과 붙여 줄을 바꿈 ('본평가 / Part A', 'Part / A' 가 되지 않게)
      '<span class="pc-top"><b>' + esc(partLabel(p)).replace(/ (\S+)$/, '\u00a0$1') + '</b>' + (done ? '<span class="pc-done">' + esc(t('gc.part.done')) + '</span>' : '<span class="radio-dot" aria-hidden="true"></span>') + '</span>' +
      (a8 ? '' : '<span class="pc-n">' + (ak ? esc(min) : t('gc.part.nHtml', { n: n })) + '</span>') +
      '<span class="pc-sub">' + esc(sub) + '</span>' +
    '</button>';
  }
  // 이어서 하는 검증(앞 Part 를 마침)은 같은 묶음 안에서만 (사전 검증 → 사전 검증, 본평가 → 본평가)
  function pickerParts() {
    var vis = visibleParts();
    if (draft.linked && draft.done_parts.length) {
      var g = partGroup(partById(draft.done_parts[draft.done_parts.length - 1]));
      vis = vis.filter(function (p) { return partGroup(p) === g; });
    }
    return vis;
  }
  function partPickerT() {
    var vis = pickerParts(), both = vis.some(function (p) { return p.pilot; }) && vis.some(function (p) { return !p.pilot; });
    var html = '<div class="field gc-parts-field"><span class="label" id="partLabel">' + esc(t('gc.part.labelT')) + '<span class="req">*</span></span>' +
      (both ? '<p class="small muted">' + esc(t('gc.part.helpT')) + '</p>' : '');   // 묶음이 하나만 보이면 라벨과 카드로 충분 (안내 없음)
    [['pilot', 'gc.part.gPilot', 'gc.part.gPilotSub'], ['main', 'gc.part.gMain', 'gc.part.gMainSub']].forEach(function (g) {
      var ps = vis.filter(function (p) { return partGroup(p) === g[0]; });
      if (!ps.length) return;
      html += '<div class="gc-pgroup" role="group" aria-labelledby="' + (both ? 'pg_' + g[0] : 'partLabel') + '">' +
        (both ? '<p class="gc-pgroup-k" id="pg_' + g[0] + '"><b>' + esc(t(g[1])) + '</b><span>' + esc(t(g[2])) + '</span></p>' : '') +
        '<div class="part-grid">' + ps.map(partCardHTML).join('') + '</div></div>';
    });
    var cur = partById(draft.part);
    return html + '<div id="partHow" class="gc-parthow"' + (cur && partVisible(cur) ? '' : ' hidden') + '>' + partHowHTML(cur) + '</div></div>';
  }
  // 고른 검증에서 하실 일 + 판정 화면 읽는 순서
  function partHowHTML(p) {
    if (!p || !partVisible(p)) return '';
    var k = partKind(p), sh = partShape(p), n = partItemCount(p);
    if (k === 'audit_check') {   // 세트 v7~: 진행 방법 3단계 (판정 수 없음 · 환자·모델 수·시간은 위 카드에 있으므로 다시 쓰지 않음)
      return '<h3 class="gc-parthow-t">' + esc(t('gc.ak.how.title', { part: partLabel(p) })) + '</h3>' + akHowListHTML();
    }
    return '<h3 class="gc-parthow-t">' + esc(t('gc.how.title', { part: partLabel(p) })) + '</h3>' +
      '<p class="small muted gc-parthow-shape">' + esc(t('gc.how.shape', { p: sh.p, u: sh.u, n: n, min: minutesRange(n, p) })) + '</p>' +
      '<p class="gc-howto-k">' + t(k === 'rater_compare' ? 'gc.how.rcHtml' : k === 'audit_compare' ? 'gc.how.acHtml' : 'gc.how.mainHtml') + '</p>' +
      readOrderHTML(k) +
      (k === 'main' ? '' : '<p class="small muted gc-abnote">' + esc(t('gc.how.abNote')) + '</p>');
  }
  function renderIntroT() {
    var linked = !!draft.linked, lp = partById(draft.part);
    var vm = verdictById('met'), vd = verdictById('deducted'), names = missingNames();
    // 보이는 Part 가 모두 audit_check(세트 v7~)이면: 설명·하실 일·이름 안내를 그 방식으로
    var vis = visibleParts(), akOnly = vis.length > 0 && vis.every(function (p) { return partKind(p) === 'audit_check'; });
    elMain.innerHTML =
      siteLinksHTML() +
      '<section class="card hero">' +
        '<span class="eyebrow">' + esc(t('gc.intro.eyebrow')) + '</span>' +
        '<h1>' + esc(t('gc.intro.title')) + '</h1>' +
        '<p class="sub">' + esc(t('gc.intro.sub')) + '</p>' +
        '<p class="desc">' + esc(t(akOnly ? 'gc.ak.intro.desc' : 'gc.intro.descT')) + '</p>' +
      '</section>' +
      parkedHTML() + changedHTML() +
      // 이어서 하기: 정보·동의를 다시 쓴다는 말은 아래 카드에 한 번만 (gc.ev.reuse)
      (linked ? '<p class="notice info">' + (lp ? t('gc.intro.linkedPartHtml', { part: esc(partLabel(lp)) }) : esc(t('gc.intro.linkedAny'))) +
        (names.length ? t('gc.intro.linkedMissingHtml', { names: esc(names.join(', ')) }) : '') + '</p>' : '') +
      (akOnly ? akIntroHowHTML() : '<section class="card">' +
        '<h2 class="section-title">' + esc(t('gc.intro.howTitle')) + '</h2>' +
        '<ul class="clean gc-proc">' +
          '<li>' + t('gc.intro.proc1CHtml', {
            met: esc(vm ? tr(vm, 'label') : 'met'), metHint: esc(lcFirst(vm ? tr(vm, 'hint') : '')), ded: esc(vd ? tr(vd, 'label') : 'deducted'),
            dedHint: esc(lcFirst(vd ? tr(vd, 'hint') : ''))
          }) + '</li>' +
          '<li>' + t('gc.intro.proc2THtml') + '</li>' +
          '<li>' + t('gc.intro.procRefHtml') + '</li>' +
        '</ul>' +
        '<div class="gc-legend">' +
          '<div>' + mkHTML('ok') + '<span>' + esc(markMeaning('ok')) + '</span></div>' +
          '<div>' + mkHTML('minor') + '<span>' + esc(markMeaning('minor')) + '</span></div>' +
          '<div>' + mkHTML('major') + '<span>' + esc(markMeaning('major') + t('gc.instrument.mark.majorChangesN')) + '</span></div>' +
        '</div>' +
        '<p class="gc-howto-k gc-todo">' + t('gc.intro.todoTHtml') + '</p>' +
        '<ul class="clean small muted" style="margin-top:14px">' +
          '<li>' + esc(t('gc.intro.note1')) + '</li>' +
          '<li>' + esc(t('gc.intro.note2T')) + '</li>' +
          '<li>' + t('gc.intro.note3Html') + '</li>' +
          '<li>' + esc(t('gc.intro.note4')) + '</li>' +
        '</ul>' +
      '</section>') +
      (linked ? continuationCardHTML()
        : eligibilityHTML() + '<div id="evalHost">' + (draft.eligible === 'yes' ? evaluatorCardHTML() : '') + '</div>');
    elDock.innerHTML = '';
    sendView();
  }
  // audit_check(세트 v7~) 시작 화면의 '어떻게 진행되나요': AI 채점 · AI 감사 한 줄씩, 각각 아래에 표시 → 뜻 (짧게). 하실 일은 Part 를
  //   고르면 보이는 진행 방법(partHowHTML)에 있다 (PI 2026-12-06: 설명은 간결하게 — 하실 일 문단 · Reference · 참고 4줄 없음)
  function akIntroHowHTML() {
    var row = function (chip, key) { return '<div>' + chip + '<span>' + esc(t(key)) + '</span></div>'; };
    return '<section class="card gc-ak-intro">' +
      '<h2 class="section-title">' + esc(t('gc.intro.howTitle')) + '</h2>' +
      '<p class="gc-ak-term">' + t('gc.ak.intro.raterHtml') + '</p>' +
      '<div class="gc-legend">' + row(vdHTML('deducted'), 'gc.ak.legend.deducted') + row(vdHTML('met'), 'gc.ak.legend.met') + '</div>' +
      '<p class="gc-ak-term">' + t('gc.ak.intro.auditHtml') + '</p>' +
      '<div class="gc-legend">' + ['ok', 'minor', 'major'].map(function (m) { return row(mkHTML(m), 'gc.ak.legend.' + m); }).join('') + '</div>' +
    '</section>';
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
  // 세트 v12 공개 (T2D_FEATURES.gc_final): 새 검증은 최종 판정 화면(/gc/final/)에서 시작한다. 남은 답을 먼저 보내고 옮긴다 (8초까지;
  //   더 걸리면 보관함에 남고, 첫 화면의 '보내기' 가 이 페이지를 다시 연다). 진행 중인 세션 · 다음 Part 이어서 하기는 여기서 마친다.
  var leaving = false;
  function toFinal() {
    var F = window.T2D_FEATURES;
    if (!F || F.gc_final !== true || PREVIEW_SET || draft.linked) return false;
    elMain.innerHTML = '';
    if (leaving) return true;
    leaving = true;
    retireParked();   // unsent answers of a session parked by an older link join the queue below
    var t0 = Date.now(), q = new URLSearchParams(location.search), gone = false;
    ['resume', 'part'].forEach(function (k) { q.delete(k); });
    if (URL_RESTART) q.set('restart', '1');   // taken off the address at load
    var out = function () { if (gone) return; gone = true; location.replace('final/' + (String(q) ? '?' + q : '')); };
    (function go() {
      if (readUnsent().length && Date.now() - t0 < 8000) { flushUnsent(); setTimeout(go, 250); return; }
      // down to this page's first history entry, so that one 「뒤로」 leaves the next page (the up-to-6 entries of the v8+ screens)
      if (histDepth > 0) { window.addEventListener('popstate', out); setTimeout(out, 800); history.go(-histDepth); } else out();
    })();
    return true;
  }
  function renderIntro() {
    if (toFinal()) return;
    if (isTracks()) { renderIntroT(); return; }
    var linked = !!draft.linked;
    var lp = partById(draft.part);
    var vm = verdictById('met'), vd = verdictById('deducted');
    var names = missingNames(), multi = multiAud(), crit = vStyle() === 'criterion' || vStyle() === 'deduct';
    elMain.innerHTML =
      siteLinksHTML() +   // 시작 화면에만 (판정 중에는 없음). 이어서 하기 정보는 gc:draft:v2 에 남아 있다
      '<section class="card hero">' +
        '<span class="eyebrow">' + esc(t('gc.intro.eyebrow')) + '</span>' +
        '<h1>' + esc(t('gc.intro.title')) + '</h1>' +
        '<p class="sub">' + esc(t('gc.intro.sub')) + '</p>' +
        '<p class="desc">' + esc(t(multi ? 'gc.intro.descN' : 'gc.intro.desc')) + '</p>' +
      '</section>' +
      parkedHTML() + changedHTML() +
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
        readOrderHTML('main') +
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
  // 다른 탭(창)이 이 기기에서 검증을 시작하는 중 (startingElsewhere): 그 시작을 마치면(또는 기다릴 시간이 지나면) 저절로 다시 열린다
  function renderWaitStart() {
    elMain.innerHTML =
      '<section class="card" id="waitStartCard"><span class="eyebrow">' + esc(t('gc.waitStart.eyebrow')) + '</span>' +
        '<h1 class="gc-h1" style="margin-top:6px">' + esc(t('gc.waitStart.title')) + '</h1>' +
        '<p class="status-line pending" style="margin-top:8px"><span class="dot"></span>' + esc(t('gc.waitStart.lead')) + '</p></section>';
    elDock.innerHTML = '';
  }

  // keys = 이 화면의 CDSS 답변 (답변 안내 = 그 답변 하나, 조합 묶음 안내 = 세션의 답변들)
  function seenNote(patient, u, keys) {
    for (var i = 0; i < u; i++) if (G.units[S.order[i]].patient === patient) {
      return '<p class="notice info">' + t('gc.seen.unitHtml', { n: i + 1 }) + '</p>';
    }
    if ((S.prev_patients || []).indexOf(patient) >= 0) {
      // 앞 Part 에서 본 답변과 같은 답변이면 '다른 CDSS 답변'이라고 하지 않는다 (사전 검증 RC ↔ AC: 같은 환자·같은 답변).
      // prev_outs 가 없는 이전 세션 = 예전 문구
      var prev = S.prev_outs, mine = (keys || []).filter(function (k) { return G.units[k] && G.units[k].patient === patient; }).map(outKey);
      var same = prev ? mine.filter(function (o) { return prev.indexOf(o) >= 0; }).length : 0;
      if (same && same === mine.length) {
        // 답변 번호(제시 순서)도 같은지: 바로 앞 Part 에서 본 순서(prev_outs 의 끝)와 비교 — Part 마다 순서를 따로 배정하므로 대개 다르다
        var sameNo = prev.slice(-mine.length).join('|') === mine.join('|');
        return '<p class="notice info">' + t(sameNo ? 'gc.seen.prevSameNoHtml' : 'gc.seen.prevSameHtml') + '</p>';
      }
      if (same) return '<p class="notice info">' + t('gc.seen.prevSomeHtml') + '</p>';
      return '<p class="notice info">' + t('gc.seen.prevHtml') + '</p>';
    }
    return '';
  }

  function renderUnitMain() {
    var st = curStep(), key = S.order[st.u];
    var out = outOf(key), p = DATA.patients[out.patient], kind = (G.units[key] && G.units[key].kind) || 'main';
    var items = unitItems(key);
    var byCombo = {};
    items.forEach(function (it) { byCombo[it.combo] = (byCombo[it.combo] || 0) + 1; });
    var nBefore = itemOrder(st.u, 0) - 1;
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.unit.pill', { n: st.u + 1, total: nUnits() })) + '</span>' +
        '<span class="pill">' + esc(t('gc.unit.range', { a: nBefore + 1, b: nBefore + items.length, total: totalItems() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.unit.h1', { n: st.u + 1, k: items.length })) + '</h1>' +
      '<p class="lead">' + t('gc.unit.leadHtml', { p: esc(out.patient), k: items.length }) + '</p>' +
      seenNote(out.patient, st.u, [key]) +
      '<section class="card tight gc-howto"><p class="gc-howto-k">' + t(kind === 'rater_compare' ? 'gc.unit.howtoRcHtml' : kind === 'audit_compare' ? 'gc.unit.howtoAcHtml'
        : multiAud() ? 'gc.unit.howtoNHtml' : 'gc.unit.howtoHtml') + '</p>' + readOrderHTML(kind) + '</section>' +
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

  // 조합 묶음 안내 화면 (트랙 세트, 조합 묶음 순서): 이 묶음에서 볼 답변별 약물 조합 (+ 첫 묶음: 읽는 순서 · 환자)
  //   판정 수는 보여 주지 않는다 (PI 2026-12-05: 조합별 판정 수는 의미 없음). 진행 위치만 '판정 a–b / 전체' 표시로.
  function renderGroupMain() {
    var st = curStep(), gs = groupList(), gi = gs.indexOf(st.g) + 1, steps = groupSteps(st.g);
    var first = steps[0], last = steps[steps.length - 1];
    var a = first ? itemOrder(first.u, first.i) : 0, b = last ? itemOrder(last.u, last.i) : 0;
    var key0 = S.order[0], out0 = outOf(key0), p = DATA.patients[out0.patient], kind = (G.units[key0] && G.units[key0].kind) || 'main';
    var nAns = S.order.filter(function (k) { return unitItems(k).some(function (it) { return groupOf(it) === st.g; }); }).length;
    var rows = S.order.map(function (k, u) {
      var its = unitItems(k).filter(function (it) { return groupOf(it) === st.g; });
      if (!its.length) return '';
      var out = outOf(k), c = its[0].combo, cb = c ? out.combinations[c - 1] : null;
      return '<article class="gc-combo">' +
        '<header class="cc-head"><span class="cc-no">' + esc(t('gc.grp.row', { u: u + 1, loc: comboName(c) })) + '</span></header>' +
        (cb ? drugChipsHTML(cb) : '') + '</article>';
    }).join('');
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.grp.pill', { g: gi, n: gs.length })) + '</span>' +
        '<span class="pill">' + esc(t('gc.unit.range', { a: a, b: b, total: totalItems() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.grp.h1', { g: gi })) + '</h1>' +
      '<p class="lead">' + t('gc.grp.leadHtml', { p: esc(out0.patient), u: nAns }) + '</p>' +
      (gi === 1 ? seenNote(out0.patient, 0, S.order) +
        '<section class="card tight gc-howto"><p class="gc-howto-k">' + t(kind === 'rater_compare' ? 'gc.unit.howtoRcHtml' : kind === 'audit_compare' ? 'gc.unit.howtoAcHtml'
          : multiAud() ? 'gc.unit.howtoNHtml' : 'gc.unit.howtoHtml') + '</p>' + readOrderHTML(kind) + '</section>' + srcNoteHTML() : '') +
      '<h2 class="section-title" style="margin-top:20px">' + esc(t('gc.grp.regimens')) + '</h2>' +
      '<p class="small muted" style="margin-top:-4px">' + esc(t('gc.grp.regimensHelp')) + '</p>' +
      '<div class="gc-combos gc-grp-combos">' + rows + '</div>' +
      (gi === 1 ? '<section class="card gc-pt" style="margin-top:16px">' +
        '<div class="pt-head"><span class="pt-id">' + esc(p.id) + '</span><span class="gc-pt-line">' + patientLine(p) + '</span></div>' +
        '<p class="small" style="margin-top:6px"><span class="muted">' + esc(t('ca.pt.visitReason')) + '</span> <span lang="ko">' + esc(p.visit_reason) + '</span></p>' +
        '<button type="button" class="btn btn-ghost gc-pt-btn" data-act="patient">' + esc(t('gc.unit.ptAll')) + '</button>' +
      '</section>' : '');
  }

  // ---- audit_check(세트 v7~) 화면: 진행 방법 · 조합 고르기 · 판정 (CDSS 답변 → AI 채점 → 질문 1 → AI 감사 → 질문 2) ----
  function akHowListHTML() {
    // 세트 v8 (ak8): 모델 2개 × 환자 2명 = 답변 4개 → 답변마다 고르기 · 네 답변 · '모델 A·B' (세션 전의 시작 화면에서도: 자료의 screen)
    var a8 = ak8Data(), a9 = ak9Data();   // 세트 v9 (ak9): 환자 1명 × 모델 2개 = 답변 2개 → '두 답변을 마치면'
    var md = a9 && G.flow === 'mod';   // 세트 v11: 환자 기록 → 조합 하나 눌러 평가 → 더 평가하고 싶으면 다른 조합
    return '<ol class="gc-ak-how">' + [1, 2, 3].map(function (n) {
      return '<li>' + t(md ? 'gc.mod.how.' + n + 'Html' : (a9 && n === 3 ? 'gc.ak9.how.' : a8 && n !== 2 ? 'gc.ak8.how.' : 'gc.ak.how.') + n + 'Html') + '</li>';
    }).join('') + '</ol>' +
      // 모델 A–D 는 이 Part 의 제시 순서로 붙인 이름 (Part 마다 새로 — 다른 Part 의 '모델 A' 와 같은 CDSS 라는 뜻이 아님)
      '<p class="small muted gc-ak-letters">' + esc(t(a8 ? 'gc.ak8.lettersNote' : 'gc.ak.lettersNote')) + '</p>';
  }
  // 세트 v8 조합 고르기 (ak8): 잠기지 않음 — 다시 본 화면에서도 모든 카드를 고를 수 있고, 지금 조합 = 「선택함」 (안내 줄 없음).
  //   환자 기록: 이 세션에서 그 환자의 첫 답변 = 전체 (+ 이전 Part 에서 본 환자 안내) · 둘째 답변 = 핵심 요약 + 「전체 환자 기록 펼치기」
  function renderChoiceMain8() {
    var st = curStep(), key = S.order[st.u], out = outOf(key), p = DATA.patients[out.patient];
    var m = modelLetter(st.u), chosen = chosenCombo(st.u), pk = pickOf(st.u), cur = (pk && pk.combo) || chosen || 0;
    var cards = out.combinations.map(function (cb, i) {
      var k = i + 1, sel = cur === k;
      return '<article class="gc-pick' + (sel ? ' sel' : '') + (chosen === k ? ' cur' : '') + '">' +
        '<button type="button" class="gc-pick-btn" data-pick="' + k + '" aria-pressed="' + sel + '">' +
          '<span class="cc-head"><span class="cc-no">' + esc(comboName(k)) +
            (chosen === k ? ' <span class="gc-pick-tag">' + esc(t('gc.ak8.chosenTag')) + '</span>' : '') + '</span>' +
            '<span class="radio-dot" aria-hidden="true"></span>' +
          '</span>' +
          drugChipsHTML(cb, 'span') +
        '</button>' +
        '<details class="gc-rx" data-rx="' + k + '"><summary>' + esc(t('gc.ak.rxMore')) + '</summary>' + rxTableHTML(cb) + '</details>' +
      '</article>';
    }).join('');
    var pt = firstOfPatient(st.u)
      ? seenNote(out.patient, st.u, [key]) +
        srcNoteHTML() +
        '<h2 class="section-title gc-ak-pt-h">' + esc(t('gc.ak.ptTitle', { p: out.patient })) + '</h2><div class="gc-ak-pt">' + patientHTML(p) + '</div>'
      : srcNoteHTML() + '<div class="gc-ak-pt">' + patientSummaryHTML(p) +
        '<details class="pt-more"><summary>' + esc(t('ca.vig.fullRecord')) + '</summary>' + patientHTML(p) + '</details></div>';
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.ak8.pill', { p: out.patient, m: m, u: st.u + 1, n: nUnits() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.ak.h1', { m: m })) + '</h1>' +
      '<p class="lead">' + t('gc.ak.leadHtml', { p: esc(out.patient) }) + '</p>' +
      pt +
      '<h2 class="section-title gc-ak-cards-h" id="gcPickH">' + esc(t('gc.ak.cardsTitle', { n: out.combinations.length })) + '</h2>' +
      '<div class="gc-picks" role="group" aria-labelledby="gcPickH">' + cards + '</div>';
  }
  // 조합 고르기 (모델마다 한 번): 첫 모델 = 진행 방법 + 환자 기록 전체 · 다음 모델 = 핵심 요약 + 「전체 환자 기록 펼치기」 → 조합 카드 3개
  //   (약물 칩 + 「처방 자세히」 표; 조합 이름·판정 수·AI 판정은 보이지 않음). 고른 뒤에는 잠김: 고른 카드에 '고른 조합', 나머지는 흐리게
  function renderChoiceMain() {
    if (isMod()) { renderChoiceMod(); return; }
    if (isAK8()) { renderChoiceMain8(); return; }
    var st = curStep(), key = S.order[st.u], out = outOf(key), p = DATA.patients[out.patient];
    var m = modelLetter(st.u), locked = chosenCombo(st.u), pk = pickOf(st.u), cur = locked || (pk && pk.combo) || 0;
    var cards = out.combinations.map(function (cb, i) {
      var k = i + 1, sel = cur === k, muted = !!locked && !sel;
      return '<article class="gc-pick' + (sel ? ' sel' : '') + (locked ? ' locked' : '') + (muted ? ' muted' : '') + '">' +
        '<button type="button" class="gc-pick-btn" data-pick="' + k + '" aria-pressed="' + sel + '"' +
          (muted ? ' disabled' : locked ? ' aria-disabled="true"' : '') + '>' +
          '<span class="cc-head"><span class="cc-no">' + esc(comboName(k)) + '</span>' +
            (locked ? (sel ? '<span class="gc-pick-tag">' + esc(t('gc.ak.chosenTag')) + '</span>' : '') : '<span class="radio-dot" aria-hidden="true"></span>') +
          '</span>' +
          drugChipsHTML(cb, 'span') +
        '</button>' +
        '<details class="gc-rx" data-rx="' + k + '"><summary>' + esc(t('gc.ak.rxMore')) + '</summary>' + rxTableHTML(cb) + '</details>' +
      '</article>';
    }).join('');
    var pt = st.u === 0
      ? seenNote(out.patient, 0, [key]) +
        srcNoteHTML() +
        '<h2 class="section-title gc-ak-pt-h">' + esc(t('gc.ak.ptTitle', { p: out.patient })) + '</h2><div class="gc-ak-pt">' + patientHTML(p) + '</div>'
      : srcNoteHTML() + '<div class="gc-ak-pt">' + patientSummaryHTML(p) +
        '<details class="pt-more"><summary>' + esc(t('ca.vig.fullRecord')) + '</summary>' + patientHTML(p) + '</details></div>';
    elMain.innerHTML =
      '<div class="case-head"><span class="pill navy">' + esc(t('gc.ak.pill', { m: m, u: st.u + 1, n: nUnits() })) + '</span></div>' +
      '<h1 class="gc-h1">' + esc(t('gc.ak.h1', { m: m })) + '</h1>' +
      // 고른 뒤 다시 본 화면(잠김)은 고르라는 말 없이: 카드 위 '이 모델은 조합 k로 확인하고 있습니다'
      (locked ? '' : '<p class="lead">' + t('gc.ak.leadHtml', { p: esc(out.patient) }) + '</p>') +
      pt +
      '<h2 class="section-title gc-ak-cards-h" id="gcPickH">' + esc(t('gc.ak.cardsTitle', { n: out.combinations.length })) + '</h2>' +
      (locked ? '<p class="notice info gc-ak-locked">' + esc(t('gc.ak.lockedNote', { k: locked, ro: josa(String(locked), 'ro') })) + '</p>' : '') +
      '<div class="gc-picks" role="group" aria-labelledby="gcPickH">' + cards + '</div>';
  }
  // ① 의 한 줄 요약 (audit_check 판정 화면 · 이 조합에서 검증하는 다른 판정의 팝업): ✗ 'AI 채점 보정 전 → AI 감사 보정 후' ·
  //   △ '판정 그대로, 근거에 작은 오류' · ✓ '판정과 근거에 문제 없음'
  function akLineHTML(item) {
    var kind = auditKind(item, 1), rv = item.rater.verdict, fin = item.final;
    return kind === 'major' ? t('gc.ak.lineMajorHtml', { from: vdHTML(rv, 'struck'), to: vdHTML(fin) })
      : kind === 'minor' ? t('gc.ak.lineMinorHtml', { vd: vdHTML(rv), eun: josa(vLabel(rv), 'eun') })
      : t('gc.ak.lineOkHtml', { vd: vdHTML(rv), gwa: josa(vLabel(rv), 'gwa') });
  }
  // ---- 판정 화면 (audit_check, PI 2026-12-07 「해당 조합이 뭔지 … 질문은 뭐고 답변은 뭔지 … AI 채점은 어떻게 … AI 감사는 어떻게
  //   … 바로 선택」): ① CDSS 답변 (조합의 약물 → 문항(채점표 질문) → 답) → ② AI 채점 (채점 항목 · 감점 기준은 「감점 기준 보기」로
  //   펼침 · 가이드라인 출처 팝업 · 판정 사유와 근거 표시 · 인용) → 질문 1 (v3 질문 1) → ③ AI 감사 (질문 1에 답하면 열림) → 질문 2 ----
  // ① CDSS 답변: AI 채점 인용 = 노란 표시, AI 감사 근거 = 초록 점선 (nOpen = 열린 감사 수 — 감사가 열린 뒤에만)
  function akAnswerStepHTML(item, out, cb, nOpen) {
    var rq = item.rater.quotes.concat(raterRefQuotes(item)), aq = nOpen ? auditQuotes(item, 1, 1) : [];
    var ap = answerParts(out, item.combo, item.question);
    var co = citedOtherQs(out, item, rq, aq), others = co.qs;
    var oParts = others.map(function (q) { return answerParts(out, item.combo, q); });
    var hasR = hasMark(ap, rq) || oParts.some(function (x) { return hasMark(x, rq); });
    var hasA = hasMark(ap, aq) || oParts.some(function (x) { return hasMark(x, aq); });
    var cited = others.length ? '<div class="gc-cited"><h4 class="mini">' + esc(t(co.r && co.a ? 'gc.ans.citedBoth' : co.r ? 'gc.ans.citedR' : 'gc.ans.citedA')) + '</h4>' +
      others.map(function (q, i) {
        return '<div class="gc-cited-row" data-q="' + esc(q) + '"><div class="gc-full-q"><b>' + esc(t('gc.q', { q: q })) + '</b> ' + esc(qLabel(q)) + '</div>' +
          answerBodyHTML(oParts[i], rq, aq) + '</div>';
      }).join('') + '</div>' : '';
    var legend = (hasR || hasA) ? '<p class="gc-hl-legend">' +
      (hasR ? '<span><mark class="gc-hl r">' + esc(t('gc.ans.legendR')) + '</mark> ' + t('gc.ans.legendRTextHtml', { nb: nbHTML(2) }) + '</span>' : '') +
      (hasA ? '<span><mark class="gc-hl a">' + esc(t('gc.ans.legendA')) + '</mark> ' + t('gc.ans.legendATextHtml', { nb: nbHTML(3) }) + '</span>' : '') + '</p>' : '';
    var qt = item.question_text ? questionText(item.question_text) : '';
    return stepHTML(1, 'gc-answer gc-ak-answer', stepHeadHTML(1, esc(t('gc.ak.ansK'))) +
      (cb ? '<div class="gc-ak-blk gc-ak-rx"><h3 class="gc-ak-k">' + esc(t('gc.ak.rxK', { c: item.combo })) + '</h3>' + drugChipsHTML(cb) + '</div>' : '') +
      '<div class="gc-ak-blk gc-ak-q"><h3 class="gc-ak-k">' + esc(t('gc.ak.qK', { q: item.question })) +
        '<span class="gc-ak-dot" aria-hidden="true"> · </span>' + esc(qLabel(item.question)) + '</h3>' +
        (qt ? '<p class="gc-ak-qt" lang="ko">' + esc(qt) + '</p>' : '') + '</div>' +
      '<div class="gc-ak-blk gc-ak-ans"><h3 class="gc-ak-k">' + esc(t('gc.ak.ansHereK')) + '</h3>' +
        '<div class="gc-ans-body">' + answerBodyHTML(ap, rq, aq) + '</div>' + cited + legend +
        // 세트 v8 (ak8, PI 「토글을 열어서 보는게 아니라 pop-up이 뜨는형태로. 항상 pop-up」): 「전체 답변 보기」 = 팝업 (openFull)
        (isAK8() ? '<div class="gc-ak-tgls"><button type="button" class="gc-ak-tgl gc-ak-fullbtn" data-act="fullans" aria-haspopup="dialog">' +
            esc(t('gc.ak.ansAll')) + '</button></div>'
          : '<details class="gc-more" data-track="full_answer"><summary>' + esc(t('gc.ak.ansAll')) + '</summary>' + fullAnswerHTML(item, out, cb, rq, aq) + '</details>') +
      '</div>');
  }
  // ---- 판정 화면의 근거 (audit_check, PI 2026-12-07 「"감점 기준" "인용 출처" 이렇게 버튼 2개만 … 토글링 … 여러 개가 있다 그러면
  //   알려 주세요 … 토글을 열었을 때도 복잡하지 않게 더 열어보기 … 가이드라인 원문에다가 인용 부분 표시 … 정보가 중복되지 않도록
  //   하이라이트」; 고른 배치 = ② 판정 사유 아래 [감점 기준] [인용 출처 n] · ③ 의견 아래 [인용 출처 n], 문장 끝 근거 표시 없음,
  //   ① 에 표시된 답변 인용은 다시 싣지 않음). AI 의 인용은 그 원문 자리에 표시한다 (노랑 = AI 채점, 초록 점선 = AI 감사 — ① 과 같은 색):
  //     CDSS 답변 → ① 답변의 표시 (① 에 보이지 않는 인용만 그 단계에 「① 답변에 표시되지 않은 인용」 + 위치 한 줄)
  //     이 채점 항목의 감점 기준 · 사유/의견이 든 번호 '(가)' → ② 「감점 기준」 안의 표시 (감사 것은 감사가 열린 뒤에만 — 질문 1 답을
  //       감사를 보기 전에 받으려고; ③ 「인용 출처」 의 첫 줄 = ② 로 가는 단추)
  //     가이드라인 · 지침 기준 → 「인용 출처」: 원문 발췌마다 한 항목 (출처 + 발췌, 인용 부분 표시; 긴 발췌는 표시가 든 문장만 + 「원문 전체」).
  //       ② 와 ③ 이 같은 발췌를 들면 그 발췌는 ② 에만 (감사가 열린 뒤 감사의 인용은 그 안에 초록 표시) — ③ 에는 「② 「인용 출처」에 표시」 한 줄
  //     환자 기록 · 다른 채점 항목의 기준 · 그 밖 → 「인용 출처」: 출처 표시 + 인용
  //   n = 「인용 출처」 패널의 항목 수 (2개 이상일 때만 단추에 표시). 다른 판정 표시 「조합 k 판정」/「Qx 판정」 은 그대로 (사유·의견 문장 끝).
  //   ② 의 두 토글은 하나씩 열림. 펼침 상태 = ui.ak (토글) · ui.akMore (패널 안의 「전체」) — 판정을 옮기면 닫힘. 감사가 열리면 ② 의 두 패널
  //   본문만 다시 그린다 (#gcAkCritB · #gcAkCiteR; 그 안에는 팝업 단추가 없어 REFS 순서가 전체 다시 그리기와 같음)
  //   세트 v8 (ak8, PI 2026-12-07 「여기에서도 감점기준/인용출처가 바로 나오도록 … 스크롤이 올라가고 이런건 좋지 않」): ③ 에도 자기
  //   [감점 기준] [인용 출처 n] (하나씩 열림; ② 로 가는 줄 없음 — ② 와 같은 발췌도 ③ 에 다시, 감사 인용 초록 + 같은 발췌의 AI 채점 인용
  //   노랑) · ② 는 AI 채점의 표시만 (감사가 열려도 다시 그리지 않음)
  var AK_PNL = { crit: 'gcAkCrit', r: 'gcAkCiteR', a: 'gcAkCiteA', critA: 'gcAkCritA', ind: 'gcAkInd' };   // ind = (ak9) ③ 감사의 독립 채점
  var AK_PSG_MAX = 360;   // 이보다 긴 가이드라인 발췌는 표시가 든 문장만 (세트 v7 발췌 길이 중앙값 163자 · 95% 373자 · 최대 804자)
  function akQ(q) { return String(q || '').replace(/\.{3}/g, '…'); }
  // 인용을 서로 견줄 때의 모양 (공백 · 따옴표 모양 차이 무시, '...' = '…')
  function akNormQ(q) { return normMap(akQ(q)).s.trim(); }
  // '채점 항목 지침 기준' · '채점 항목 <이 항목 ID> 지침 기준' = 채점표의 한국어 지침 기준 문장의 인용. 그 글은 화면 데이터에 없다
  //   (Part 문서에는 감점 기준과 영어 가이드라인 원문만) → 가이드라인 발췌에 있으면 그 발췌로, 아니면 출처 표시 + 인용만
  //   (「원문에서 찾지 못함」이라고 하지 않음 — 원문을 볼 수 없으므로). 감점 기준 안의 글이어도 감점 기준 표시로 옮기지 않는다:
  //   AI 가 붙인 출처 표시('지침 기준')가 화면에 남아야 감사의 「인용 불일치」 지적을 확인할 수 있음 (P011_claude|C3|Q5.1-05)
  function akRubricGuide(x, item) {
    var m = String((x && x.label) || '').match(/^채점 항목(?: (\S+))? 지침 기준$/);
    return !!m && (!m[1] || m[1] === item.element);
  }
  // 이 채점 항목 감점 기준 안의 표시 [[시작, 끝)]: 감점 기준 인용(원문 그대로 찾은 것) + 사유·의견이 든 번호 '(가)'가 이끄는 부분
  //   (다른 채점 항목 ID 바로 뒤의 번호는 빼고) → { ranges, miss: 감점 기준에서 찾지 못한 인용 }
  function akCritMarks(item, refs, text) {
    var crit = String(item.criterion || ''), ranges = [], miss = [];
    (refs || []).forEach(function (x) {
      if (!x.quote || !isOwnCritRef(x, item)) return;
      var sp = akSpans(crit, x.quote);
      if (sp.length) ranges = ranges.concat(sp); else if (miss.indexOf(x.quote) < 0) miss.push(x.quote);
    });
    var labs = sentLabels(text, item.element);
    if (labs.length) ranges = ranges.concat(clauseRanges(crit, labs));
    return { ranges: ranges, miss: miss };
  }
  // 처방 표의 칸 글 (rxHTML · rxTableHTML 이 그리는 그대로만: 약물 · 계열 · '약물 (계열)' · 용량 · 복용법 · '용량 · 복용법' · 조절 계획 ·
  //   대체 약물; 빈 값과 '-' 는 그리지 않으므로 뺌). 칸을 이어 붙인 글은 화면에 없으므로 넣지 않는다 — 그런 인용(예: 'metformin 서방형
  //   1000mg 1일 1회')은 「답변 원문에서 그대로 찾을 수 없음」 (감사의 「인용 불일치」 지적과 같은 사실)
  function akRxTexts(rx) {
    var v = function (s) { s = String(s == null ? '' : s).trim(); return s && !/^[-–—]+$/.test(s) ? s : ''; };
    var drug = v(rx.drug), cls = v(rx.class), dose = v(rx.dose), freq = v(rx.frequency);
    return [drug, cls, cls ? drug + ' (' + cls + ')' : '', dose, freq, dose && freq ? dose + ' · ' + freq : '', v(rx.titration), v(rx.alternatives)]
      .filter(Boolean).map(function (s) { return normMap(s).s; });
  }
  // 인용 q 가 조합 c 의 처방 표 문구인지 ('…' 로 이은 조각은 모두 4자 이상이고 한 약물의 칸들 안에)
  function akInRx(out, c, q) {
    var cb = out && out.combinations && out.combinations[c - 1];
    var parts = akNormQ(q).split('…').map(function (p) { return p.trim(); }).filter(Boolean);
    if (!cb || !parts.length || parts.some(function (p) { return p.length < 4; })) return false;
    return (cb.prescription || []).some(function (rx) {
      var f = akRxTexts(rx);
      return parts.every(function (p) { return f.some(function (s) { return s.indexOf(p) >= 0; }); });
    });
  }
  // 인용이 든 처방 표의 조합 (이 조합 먼저, 다음 다른 조합; 없으면 0)
  function akRxCombo(out, item, q, others) {
    if (!item.combo || !out || !out.combinations) return 0;
    if (!others) return akInRx(out, item.combo, q) ? item.combo : 0;
    for (var c = 1; c <= out.combinations.length; c++) if (c !== item.combo && akInRx(out, c, q)) return c;
    return 0;
  }
  // CDSS 답변 인용 중 ① 에 표시되지 않는 것 (① = 이 답 + 인용이 든 같은 조합의 다른 답): [{ q, note, cls }]
  //   xs = [{ q, label }] — 이 조합의 처방 표 문구 · 다른 조합의 답 · 다른 조합의 처방 표 문구 · (출처 표시가 처방) 처방 표의 문구 ·
  //   답변에서 찾을 수 없음. 같은 인용(akNormQ)은 한 번만
  function akAnsMiss(item, out, xs) {
    var res = [], seen = {};
    xs.forEach(function (x) {
      var q = String(x.q || '').trim(), nq = akNormQ(q);
      if (!q || seen[nq] || findQuote(out, item, q)) return;
      seen[nq] = 1;
      var loc = findQuoteAnyCombo(out, item, q), rx = /처방/.test(x.label || '') ? String(x.label).match(/조합\s*(\d+)/) : null;
      var other = !!loc && loc.combo !== item.combo, rc = akRxCombo(out, item, q) || (other ? 0 : akRxCombo(out, item, q, true));
      res.push(rc ? { q: q, note: t('gc.ak.locRx', { c: rc }), cls: 'other' }
        : other ? { q: q, note: t('gc.loc.otherCombo', { c: loc.combo, q: loc.q, cur: item.combo }), cls: 'other' }
        : /처방/.test(x.label || '') ? { q: q, note: t('gc.ak.locRx', { c: rx ? Number(rx[1]) : item.combo }), cls: 'other' }
        : { q: q, note: t('gc.loc.miss'), cls: 'miss' });
    });
    return res;
  }
  // ② 와 ③ 의 「① 답변에 표시되지 않은 인용」: ② = AI 채점의 인용 + 답변 reference · ③ = AI 감사의 답변 reference 중 ② 목록에 없는 것
  //   (PI 2026-12-07 「겹치면 없앰」 — 같은 인용은 한 번만)
  function akRaterAnsMiss(item, out) {
    var r = item.rater;
    return akAnsMiss(item, out, r.quotes.map(function (q) { return { q: q }; }).concat(answerRefs(r.refs)));
  }
  function akAuditAnsMiss(item, out) {
    if (isAK8()) return akAnsMiss(item, out, answerRefs(auditRefs(auditOf(item, 1))));   // 세트 v8: 감사 자기 인용 모두 (② 로 올라가지 않도록)
    var shown = {};
    akRaterAnsMiss(item, out).forEach(function (x) { shown[akNormQ(x.q)] = 1; });
    return akAnsMiss(item, out, answerRefs(auditRefs(auditOf(item, 1)))).filter(function (x) { return !shown[akNormQ(x.q)]; });
  }
  function akAnsMissHTML(list, who) {
    if (!list.length) return '';
    return '<div class="gc-ak-amiss"><h3 class="mini">' + t('gc.ak.ansMissKHtml', { nb: nbHTML(1) }) + '</h3>' +
      '<ul class="gc-quotes' + (who === 'a' ? ' a' : '') + '">' + list.map(function (x) {
        return '<li><q lang="ko">' + esc(x.q) + '</q><span class="qloc ' + x.cls + '">' + esc(x.note) + '</span></li>';
      }).join('') + '</ul></div>';
  }
  function answerRefs(refs) {
    return (refs || []).filter(function (x) { return x.quote && refKind(x) === 'answer'; }).map(function (x) { return { q: x.quote, label: x.label }; });
  }
  // 「인용 출처」 항목 (who = 'r' AI 채점 · 'a' AI 감사), 인용 순서: { t: 'psg', k, qs } 가이드라인 발췌 k (같은 발췌를 든 인용은 한 항목) ·
  //   { t: 'nf', x } 원문 발췌에서 찾지 못한 가이드라인 인용 · { t: 'quote', x, kind } 환자 기록 · 다른 채점 항목의 기준 · 원문이 화면에
  //   없는 지침 기준 (akRubricGuide) 등 · { t: 'text', x } 인용 없는 근거 · { t: 'go' } (③) 감점 기준 인용이 있음 → ② 「감점 기준」으로.
  //   지침 기준 항목은 채점표의 글이지 가이드라인 원문이 아니므로 패널의 data-guide(→ opened.source)를 켜지 않는다 (akHasGuide: psg · nf 만)
  function akCiteList(item, refs, who) {
    var segs = srcSegs(item), byK = {}, list = [], rK = {};
    if (who === 'a' && !isAK8()) akCiteList(item, item.rater.refs, 'r').forEach(function (e) { if (e.t === 'psg') rK[e.k] = 1; });
    (refs || []).forEach(function (x) {
      var kind = refKind(x), lab = String(x.label || '');
      if (!x.quote) { if (x.text || lab) list.push({ t: 'text', x: x }); return; }
      if (kind === 'answer' || isOwnCritRef(x, item)) return;   // ① 답변 · ② 감점 기준의 표시
      var rg = akRubricGuide(x, item);
      if (kind !== 'guide' && !rg) { list.push({ t: 'quote', x: x, kind: kind }); return; }
      var ks = kind === 'guide' && Array.isArray(x.seg) ? x.seg.filter(function (k) { return k >= 0 && k < segs.length; }) : [];
      if (!ks.length) ks = locateSegs(item, akQ(x.quote));
      if (!ks.length) { list.push(rg ? { t: 'quote', x: x, kind: kind } : { t: 'nf', x: x }); return; }
      ks.forEach(function (k) {
        var e = byK[k];
        if (!e) { e = byK[k] = { t: 'psg', k: k, qs: [], shared: !!rK[k] }; list.push(e); }
        if (e.qs.indexOf(x.quote) < 0) e.qs.push(x.quote);
      });
    });
    if (who === 'a' && isAK8()) {
      // 세트 v8: ③ 에 감사의 항목 모두 (② 와 같은 발췌도) + 그 발췌를 든 AI 채점의 인용 e.qr (노랑으로 함께)
      var rq = {};
      akCiteList(item, item.rater.refs, 'r').forEach(function (e) { if (e.t === 'psg') rq[e.k] = e.qs; });
      list.forEach(function (e) { if (e.t === 'psg' && rq[e.k]) e.qr = rq[e.k]; });
    } else if (who === 'a') {
      // ② 에도 있는 발췌 → ② 「인용 출처」에 초록 표시 (akSharedQs) · ③ 에는 한 줄; 감점 기준 인용 → ② 「감점 기준」 (맨 위)
      var a = auditOf(item, 1), cm = akCritMarks(item, refs, a.explanation), own = list.filter(function (e) { return !e.shared; });
      if (own.length < list.length) own.unshift({ t: 'go', key: 'r' });
      if (String(item.criterion || '').trim() && (cm.ranges.length || cm.miss.length)) own.unshift({ t: 'go', key: 'crit' });
      list = own;
    }
    return list;
  }
  // ② 「인용 출처」의 발췌 k 에 겹쳐 표시할 AI 감사의 인용 (감사가 열린 뒤): { k: [quote, …] }
  function akSharedQs(item) {
    var res = {}, a = auditOf(item, 1), segs = srcSegs(item);
    auditRefs(a).forEach(function (x) {
      if (!x.quote || refKind(x) === 'answer' || isOwnCritRef(x, item)) return;   // akCiteList 와 같은 규칙
      if (!(refKind(x) === 'guide' || akRubricGuide(x, item))) return;
      var ks = refKind(x) === 'guide' && Array.isArray(x.seg) ? x.seg.filter(function (k) { return k >= 0 && k < segs.length; }) : [];
      if (!ks.length) ks = locateSegs(item, akQ(x.quote));
      ks.forEach(function (k) { (res[k] = res[k] || []).indexOf(x.quote) < 0 && res[k].push(x.quote); });
    });
    return res;
  }
  // 원문 발췌 k 의 출처 한 줄 (짧게: 'ADA 2026 · 권고 9.15 (A)'; 위치를 AI 가 추정한 발췌 = 작은 'AI 추정')
  function akSegSrcHTML(sm, k) {
    var g = segInfo(sm, k);
    if (sm && g.i !== null && g.i !== undefined && sm.items[g.i]) {
      var nm = srcShort(sm.items[g.i]);
      return '<span lang="' + langOf(nm) + '">' + esc(nm) + '</span>' + ((g.how === 'agreed' || g.how === 'adjudicated') && !isAK8()   // ak8: 'AI 추정' 표시 없음
        ? ' <small class="gc-ak-est" title="' + esc(t('gc.refdlg.how.' + g.how)) + '">' + esc(t('gc.ak.howAI')) + '</small>' : '');
    }
    if (sm && g.c && g.c.length) {
      return '<span class="gc-psg-cand">' + esc(t('gc.refdlg.cand')) + '</span> ' + g.c.map(function (c) {
        var nm = srcShort(sm.items[c]);
        return '<span lang="' + langOf(nm) + '">' + esc(nm) + '</span>';
      }).join('<span class="gc-or">' + esc(t('gc.ref.or')) + '</span>');
    }
    return '<span class="gc-psg-none">' + esc(t('gc.refdlg.noSrc')) + '</span>';
  }
  // ---- 가이드라인 발췌의 국문 번역 (세트 v8 화면 ak8, PI 2026-12-07 「인용출처는 항상 국문 번역과 원문은 영어로 … 그 해당 paragraph
  //   문단에서 어느 sentence에서 인용을 가져와서 평가하는건지」): 국문 번역(위) + 원문(아래), 인용이 든 문장을 둘 다에 표시 ----
  // 발췌 k 의 번역 GC_DATA.sources[el].segs[k].tr = { s: 영어 문장 자리 [[a, b)] (발췌 글 기준), ko: 문장마다 번역 } — 모양이 맞을 때만
  function psgTr(sm, k, en) {
    var tr = segInfo(sm, k).tr, n = String(en || '').length;
    if (!tr || !Array.isArray(tr.s) || !Array.isArray(tr.ko) || !tr.s.length || tr.s.length !== tr.ko.length) return null;
    var ok = tr.s.every(function (sp) { return Array.isArray(sp) && sp[0] >= 0 && sp[1] > sp[0] && sp[1] <= n; });
    return ok ? tr : null;
  }
  // 문장마다 표시: 영어 문장 자리가 인용 표시와 겹치면 1 = AI 채점(rr) · 2 = AI 감사(ar) · 3 = 둘 다, 아니면 0
  function psgSentMarks(tr, rr, ar) {
    var hit = function (rs, a, b) { return (rs || []).some(function (r) { return r[0] < b && r[1] > a; }); };
    return tr.s.map(function (sp) { return (hit(rr, sp[0], sp[1]) ? 1 : 0) | (hit(ar, sp[0], sp[1]) ? 2 : 0); });
  }
  // 국문 번역 + 원문. 긴 발췌(영어 > AK_PSG_MAX 자)에 표시가 있으면 표시가 든 문장만 두 언어로 (떨어진 문장 사이 · 앞뒤에 생략이 있으면
  //   '…') + 「전체 문단」 (moreKey = 그 펼침의 key; '' = 줄이지 않음). 표시가 없으면 전체. neutral = 누구의 인용인지 없는 표시
  //   (참고 팝업의 인용 — rr 만, 'gc-hl q')
  function psgKoEnHTML(tr, en, rr, ar, moreKey, neutral) {
    en = String(en || '');
    var mk = psgSentMarks(tr, rr, ar), idx = [];
    mk.forEach(function (m, i) { if (m) idx.push(i); });
    var cls = function (m) { return neutral ? ' q' : (m & 1 ? ' r' : '') + (m & 2 ? ' a' : ''); };
    var mark = function (x, rs, as) { return neutral ? markRanges(x, rs) : hl2(x, rs, as); };
    var koS = function (i) {
      var x = esc(tr.ko[i]), m = mk[i];
      return '<span class="gc-ks" data-s="' + i + '">' + (m ? '<mark class="gc-hl' + cls(m) + '">' + x + '</mark>' : x) + '</span>';
    };
    var enS = function (i) { var a = tr.s[i][0], b = tr.s[i][1]; return mark(en.slice(a, b), clipRanges(rr, a, b), clipRanges(ar, a, b)); };
    var block = function (ko, eh) {
      return '<div class="gc-psg2"><p class="gc-psg-h">' + esc(t('gc.ak.psgKo')) + '</p><p class="gc-psg-t gc-psg-ko" lang="ko">' + ko + '</p>' +
        '<p class="gc-psg-h">' + esc(t('gc.ak.psgEn')) + '</p><p class="gc-psg-t gc-psg-en" lang="en">' + eh + '</p></div>';
    };
    var full = block(tr.ko.map(function (_, i) { return koS(i); }).join(' '), mark(en, rr || [], ar));
    if (!moreKey || !idx.length || en.length <= AK_PSG_MAX || idx.length === tr.s.length) return full;
    var join = function (one) {   // 표시가 든 문장들 (one = 문장 i 의 HTML)
      var h = idx[0] > 0 ? '… ' : '';
      idx.forEach(function (i, j) { if (j) h += i === idx[j - 1] + 1 ? ' ' : ' … '; h += one(i); });
      return h + (idx[idx.length - 1] < tr.s.length - 1 ? ' …' : '');
    };
    return block(join(koS), join(enS)) + akMoreHTML(moreKey, t('gc.ak.psgFull'), full);
  }
  // 패널 안의 「전체」 펼침 (key = 이 판정 화면 안에서 하나)
  function akMoreHTML(key, label, inner) {
    return '<details class="gc-more gc-ak-more" data-akm="' + esc(key) + '"' + (ui.akMore[key] ? ' open' : '') + '><summary>' + esc(label) + '</summary>' + inner + '</details>';
  }
  function akEntryHTML(e, n, item, who) {
    var sm = srcMap(item), segs = srcSegs(item), x = e.x;
    if (e.t === 'go') {
      return '<li class="gc-ak-ent go"><button type="button" class="gc-more-btn gc-ak-go" data-akgo="' + e.key + '" aria-controls="' + AK_PNL[e.key] + '">' +
        t(e.key === 'crit' ? 'gc.ak.critGoHtml' : 'gc.ak.citeGoHtml', { nb: nbHTML(2) }) + '</button></li>';
    }
    if (e.t === 'psg') {
      // e.qa = (② 「인용 출처」, 감사가 열린 뒤 — 세트 v7) 같은 발췌를 든 AI 감사의 인용 → 초록
      // e.qr = (③ 「인용 출처」, 세트 v8 ak8) 같은 발췌를 든 AI 채점의 인용 → 노랑 (둘을 그 자리에서 견주도록)
      var txt = segs[e.k] || '', lang = langOf(txt), sp = [], spa = [], spr = [], un = [];
      e.qs.forEach(function (q) { var s1 = akSpans(txt, q); if (s1.length) sp = sp.concat(s1); else un.push([who, q]); });
      (e.qa || []).forEach(function (q) { var s1 = akSpans(txt, q); if (s1.length) spa = spa.concat(s1); else un.push(['a', q]); });
      (e.qr || []).forEach(function (q) { spr = spr.concat(akSpans(txt, q)); });
      var rr = who === 'a' ? spr : sp, ar = who === 'a' ? sp : spa;
      var tr8 = isAK8() ? psgTr(sm, e.k, txt) : null;
      var ex = !tr8 && (rr.length || ar.length) && txt.length > AK_PSG_MAX ? excerpt2(txt, rr, ar, []) : null;
      return '<li class="gc-ak-ent"><p class="gc-ak-ent-src">' + akSegSrcHTML(sm, e.k) + '</p>' +
        (tr8 ? psgKoEnHTML(tr8, txt, rr, ar, who + ':p' + e.k)
          : '<p class="gc-psg-t" lang="' + lang + '">' + (ex ? ex.html : hl2(txt, rr, ar)) + '</p>' +
          (ex && !ex.all ? akMoreHTML(who + ':p' + e.k, t('gc.ak.psgAll'), '<p class="gc-psg-t" lang="' + lang + '">' + hl2(txt, rr, ar) + '</p>') : '')) +
        (un.length ? '<p class="qloc miss">' + esc(t('gc.ak.psgNoMark')) + '</p>' + un.map(function (u) {
          return '<blockquote class="gc-ak-cq ' + u[0] + '" lang="' + langOf(u[1]) + '">' + (e.qa && e.qa.length
            ? '<small class="gc-ak-cq-who" lang="' + uiLang() + '">' + esc(t(u[0] === 'a' ? 'gc.audit.name' : 'gc.rater.who')) + '</small>' : '') + esc(u[1]) + '</blockquote>';
        }).join('') : '') + '</li>';
    }
    if (e.t === 'text') return '<li class="gc-ak-ent"><p class="gc-ak-ent-t" lang="ko">' + esc(screenTerms(x.text || x.label || '')) + '</p></li>';
    var guide = e.t === 'nf' && isGuideRef(x);
    var lbl = guide ? (guideRefLabel(x, item) || x.label || '') : (trEvidenceLabel(x.label) || screenTerms(x.label || ''));
    return '<li class="gc-ak-ent"><p class="gc-ak-ent-src" lang="' + langOf(lbl) + '">' + esc(lbl) + '</p>' +
      '<blockquote class="gc-ak-cq ' + who + '" lang="' + langOf(x.quote) + '">' + esc(x.quote) + '</blockquote>' +
      (e.t === 'nf' ? '<p class="qloc miss">' + esc(t('gc.ak.guideNf')) + '</p>' +
        (segs.length ? akMoreHTML(who + ':nf' + n, t('gc.refdlg.all', { n: segs.length }), segs.map(function (sg, k) {
          var trk = isAK8() ? psgTr(sm, k, sg) : null;
          return '<div class="gc-psg"><div class="gc-psg-src">' + akSegSrcHTML(sm, k) + '</div>' +
            (trk ? psgKoEnHTML(trk, sg, [], [], '') : '<p class="gc-psg-t" lang="' + langOf(sg) + '">' + esc(sg) + '</p>') + '</div>';
        }).join('')) : '') : '') +
      (e.kind === 'patient' ? '<button type="button" class="gc-more-btn gc-ak-ptbtn" data-act="patient">' + esc(t('gc.ak.ptOpen')) + '</button>' : '') +
    '</li>';
  }
  function akCiteHTML(list, item, who) {
    return '<ul class="gc-ak-ents">' + list.map(function (e, n) { return akEntryHTML(e, n, item, who); }).join('') + '</ul>';
  }
  // ② 「감점 기준」 본문: 표시 설명(AI 채점 n곳 · AI 감사 n곳) → 감점 기준 (표시가 있으면 표시가 든 조각 + 「감점 기준 전체」, 없으면
  //   전체) → 감점 기준에서 찾지 못한 인용. open = 감사가 열렸음 (그 전에는 감사의 표시 없음)
  // 표시 설명 'AI 채점 n곳 · AI 감사 n곳' (둘 다 0 이면 없음)
  function akLegendHTML(nr, na) {
    return nr || na ? '<p class="gc-hl-legend">' +
      (nr ? '<span>' + t('gc.ak.legendNHtml', { mk: '<mark class="gc-hl r">' + esc(t('gc.rater.who')) + '</mark>', n: nr }) + '</span>' : '') +
      (na ? '<span>' + t('gc.ak.legendNHtml', { mk: '<mark class="gc-hl a">' + esc(t('gc.audit.name')) + '</mark>', n: na }) + '</span>' : '') + '</p>' : '';
  }
  function akCritBodyHTML(item, open) {
    var crit = String(item.criterion || ''), r = item.rater, a = auditOf(item, 1);
    var R = akCritMarks(item, r.refs, r.reason), A = open ? akCritMarks(item, auditRefs(a), a.explanation) : { ranges: [], miss: [] };
    var nr = nRanges(R.ranges), na = nRanges(A.ranges), html = '';
    if (isAK8()) {   // 세트 v8: 감점 기준 전체를 글머리표로 (표시는 원문과 같은 자리 — 발췌 · 「감점 기준 전체」 없음)
      html += akLegendHTML(nr, na) + critListHTML(crit, R.ranges, A.ranges);
    } else if (nr || na) {
      html += akLegendHTML(nr, na);
      var ex = excerpt2(crit, R.ranges, A.ranges, critHeads(crit).map(function (h) { return h.at; }));
      html += '<p class="gc-ak-ct" lang="ko">' + ex.html + '</p>' +
        (ex.all ? '' : akMoreHTML('crit', t('gc.ak.critFull'), '<p class="gc-ak-ct" lang="ko">' + hl2(crit, R.ranges, A.ranges) + '</p>'));
    } else html += '<p class="gc-ak-ct" lang="ko">' + esc(crit) + '</p>';
    var miss = R.miss.map(function (q) { return ['r', q]; }).concat(A.miss.map(function (q) { return ['a', q]; }));
    if (miss.length) {
      html += '<h4 class="mini">' + esc(t('gc.ak.critNfK')) + '</h4>' + miss.map(function (m) {
        return '<blockquote class="gc-ak-cq ' + m[0] + '" lang="' + langOf(m[1]) + '"><small class="gc-ak-cq-who" lang="' + uiLang() + '">' +
          esc(t(m[0] === 'a' ? 'gc.audit.name' : 'gc.rater.who')) + '</small>' + esc(m[1]) + '</blockquote>';
      }).join('');
    }
    return html;
  }
  // ② 「감점 기준」 패널 = 본문(감사가 열리면 다시 그림) + 이 기준의 가이드라인 출처 (출처별 원문 팝업 — 다시 그리지 않음).
  //   who = 'a' (세트 v8): ③ 「감점 기준」 = AI 채점 + AI 감사의 표시 (③ 은 감사가 열린 뒤에만 있음). 세트 v8 의 ② = AI 채점의 표시만
  function akCritPanelHTML(item, who) {
    var sm = srcMap(item), a = who === 'a';
    return '<div id="' + (a ? 'gcAkCritAB' : 'gcAkCritB') + '">' + akCritBodyHTML(item, a || (!isAK8() && isRevealed(jm(item), 1))) + '</div>' +
      (isTracks() && sm && srcSegs(item).length
        ? refBtnHTML({ type: 'src', item: item, k: -1 }, esc(t('gc.ak.critSrc', { n: sm.items.length })), 'gc-more-btn gc-ak-srcbtn') : '');
  }
  function akTglHTML(key, label, n) {
    return '<button type="button" class="gc-ak-tgl" id="' + AK_PNL[key] + 'T" data-akt="' + key + '" aria-expanded="' + !!ui.ak[key] + '" aria-controls="' + AK_PNL[key] + '">' +
      '<span>' + esc(label) + '</span>' + (n > 1 ? '<span class="gc-ak-n">' + n + '</span>' : '') + '</button>';
  }
  function akPnlHTML(key, inner, guide) {
    return '<div class="gc-ak-pnl" id="' + AK_PNL[key] + '" role="region" aria-labelledby="' + AK_PNL[key] + 'T" tabindex="-1"' +
      (guide ? ' data-guide="1"' : '') + (ui.ak[key] ? '' : ' hidden') + '>' + inner + '</div>';
  }
  function akHasGuide(list) { return list.some(function (e) { return e.t === 'psg' || e.t === 'nf'; }); }
  // ② 「인용 출처」 본문: (표시가 있으면) 표시 설명 AI 채점 n곳 · AI 감사 n곳 → 항목. open = 감사가 열렸음 (그 전에는 감사의 표시 없음)
  function akCiteRBodyHTML(item, list, open) {
    var segs = srcSegs(item), qa = open ? akSharedQs(item) : {}, nr = 0, na = 0;
    list = list.map(function (e) {
      if (e.t !== 'psg') return e;
      var txt = segs[e.k] || '', a = qa[e.k] || [], rr = [], ar = [];
      e.qs.forEach(function (q) { rr = rr.concat(akSpans(txt, q)); });
      a.forEach(function (q) { ar = ar.concat(akSpans(txt, q)); });
      nr += nRanges(rr); na += nRanges(ar);
      return { t: 'psg', k: e.k, qs: e.qs, qa: a };
    });
    return akLegendHTML(nr, na) + akCiteHTML(list, item, 'r');
  }
  // ③ 「인용 출처」 본문 (세트 v8): 표시 설명 (같은 발췌의 AI 채점 인용 · AI 감사 인용) → 항목
  function akCiteABodyHTML(item, list) {
    var segs = srcSegs(item), nr = 0, na = 0;
    list.forEach(function (e) {
      if (e.t !== 'psg') return;
      var txt = segs[e.k] || '', rr = [], ar = [];
      (e.qr || []).forEach(function (q) { rr = rr.concat(akSpans(txt, q)); });
      e.qs.forEach(function (q) { ar = ar.concat(akSpans(txt, q)); });
      nr += nRanges(rr); na += nRanges(ar);
    });
    return akLegendHTML(nr, na) + akCiteHTML(list, item, 'a');
  }
  // 감사가 열리면 ② 의 두 패널 본문에 감사의 표시를 더한다 (revealAudit)
  function akRefresh(item) {
    if (isAK8()) return;   // 세트 v8: ② 는 AI 채점의 표시만 (감사의 표시는 ③ 의 패널에)
    var open = isRevealed(jm(item), 1), b = $('gcAkCritB'), c = $(AK_PNL.r);
    if (b) b.innerHTML = akCritBodyHTML(item, open);
    if (c) c.innerHTML = akCiteRBodyHTML(item, akCiteList(item, item.rater.refs, 'r'), open);
  }
  function akToggle(key) {
    if (!onItem() || !AK_PNL[key]) return;
    tick();
    var open = !ui.ak[key], p = $(AK_PNL[key]), b = $(AK_PNL[key] + 'T');
    ui.ak[key] = open;
    if (p) p.hidden = !open;
    if (b) b.setAttribute('aria-expanded', String(open));
    if (!open) return;
    // ② 의 두 토글은 하나씩: 하나를 열면 다른 하나는 닫힘 (세트 v8: ③ 의 두 토글도 · 세트 v9: ③ 의 세 토글 — 감사의 독립 채점 포함)
    var others = key === 'crit' ? ['r'] : key === 'r' ? ['crit'] : key === 'critA' ? ['a', 'ind'] : key === 'a' ? (isAK8() ? ['critA', 'ind'] : [])
      : key === 'ind' ? ['critA', 'a'] : [];
    others.forEach(function (other) {
      if (!ui.ak[other]) return;
      ui.ak[other] = false;
      var op = $(AK_PNL[other]), ob = $(AK_PNL[other] + 'T');
      if (op) op.hidden = true;
      if (ob) ob.setAttribute('aria-expanded', 'false');
    });
    if (key === 'crit' || key === 'critA') { trackOpen('criterion'); return; }
    if (key === 'ind') {   // 세트 v9: 「감사의 독립 채점」을 연 횟수 = opened.indep (GC_Raw 만)
      var ji = jm(curItem());
      ji.opened.indep = (Number(ji.opened.indep) || 0) + 1;
      saveSoon();
      return;
    }
    // 「인용 출처」: 연 횟수 = opened.cites (GC_Raw 만) · 가이드라인 원문이 든 패널이면 opened.source (OpenedSource)
    var j = jm(curItem());
    j.opened.cites = (Number(j.opened.cites) || 0) + 1;
    if (p && p.hasAttribute('data-guide')) j.opened.source = true;
    saveSoon();
  }
  // ③ 「인용 출처」 의 첫 줄(들) → ② 「감점 기준」 / 「인용 출처」를 펼쳐 그 자리로
  function akGo(key) {
    if (key !== 'crit' && key !== 'r') return;
    if (!ui.ak[key]) akToggle(key);
    var p = $(AK_PNL[key]);
    if (!p || p.hidden) return;
    p.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' });
    try { p.focus({ preventScroll: true }); } catch (_) {}
  }
  // ② AI 채점: 판정 → 채점 항목(ID · 제목) → 감점 유형 → 판정 사유(다른 판정 표시) → ① 에 표시되지 않은 인용 → [감점 기준] [인용 출처 n]
  function akRaterStepHTML(item, out) {
    var r = item.rater, why = screenTerms(r.reason).trim(), crit = String(item.criterion || '').trim();
    var miss = akRaterAnsMiss(item, out), cites = akCiteList(item, r.refs, 'r');
    var tg = (crit ? akTglHTML('crit', t('gc.ak.tglCrit'), 0) : '') + (cites.length ? akTglHTML('r', t('gc.ak.tglCite'), cites.length) : '');
    return stepHTML(2, 'gc-rater gc-ak-raterstep', stepHeadHTML(2, esc(t('gc.ak.raterK')), '', vdHTML(r.verdict)) +
      '<div class="gc-ak-blk gc-ak-elem">' +
        '<h3 class="gc-ak-k">' + esc(t('gc.ak.elemK')) + '</h3>' +
        '<p class="gc-ak-elem-t"><span class="gc-elem-id">' + esc(item.element) + '</span><span class="gc-ak-dot" aria-hidden="true"> · </span><span lang="ko">' + esc(item.title) + '</span></p>' +
      '</div>' +
      (r.verdict === 'deducted' && r.type ? catHTML('gc.rater.type', r.type) : '') +
      '<h3 class="mini">' + esc(t('gc.rater.reason')) + '</h3>' +
      (why ? reasonWithMarksHTML(why, [], item, out, t('gc.rater.who'), peersBy(item, 'rater')) : '<p class="gc-why">—</p>') +
      akAnsMissHTML(miss, 'r') +
      (tg ? '<div class="gc-ak-tgls">' + tg + '</div>' : '') +
      (crit ? akPnlHTML('crit', akCritPanelHTML(item)) : '') +
      (cites.length ? akPnlHTML('r', akCiteRBodyHTML(item, cites, !isAK8() && isRevealed(jm(item), 1)), akHasGuide(cites)) : ''));
  }
  // ③ AI 감사 (질문 1에 답하면 열림): 표시 + 한 줄(✗ 보정 전 → 후 · △ 판정 그대로 · ✓ 문제 없음) + 유형 + 의견(다른 판정 표시)
  //   → ① 에 표시되지 않은 인용 → [인용 출처 n] (세트 v8: [감점 기준] [인용 출처 n])
  function akAuditStepHTML(item, out) {
    var a = auditOf(item, 1), refs = auditRefs(a), expl = screenTerms(a.explanation || '').trim();
    var miss = akAuditAnsMiss(item, out), cites = akCiteList(item, refs, 'a');   // ② 목록에 있는 인용은 다시 싣지 않음 (세트 v8: 다시 실음)
    var a8 = isAK8(), crit = a8 && String(item.criterion || '').trim();
    var tg = (crit ? akTglHTML('critA', t('gc.ak.tglCrit'), 0) : '') + (cites.length ? akTglHTML('a', t('gc.ak.tglCite'), cites.length) : '');
    return stepHTML(3, 'gc-audit gc-ak-audit ' + markOf(a.mark).key, stepHeadHTML(3, esc(t('gc.audit.title')), '', mkHTML(a.mark)) +
      '<p class="gc-ak-line">' + akLineHTML(item) + '</p>' +
      (a.category ? catHTML('gc.ak.type', a.category) : '') +
      (expl ? reasonWithMarksHTML(expl, [], item, out, t('gc.audit.name'), peersBy(item, 'audit')) : '') +
      akAnsMissHTML(miss, 'a') +
      (tg ? '<div class="gc-ak-tgls">' + tg + '</div>' : '') +
      (crit ? akPnlHTML('critA', akCritPanelHTML(item, 'a')) : '') +
      (cites.length ? akPnlHTML('a', a8 ? akCiteABodyHTML(item, cites) : akCiteHTML(cites, item, 'a'), akHasGuide(cites)) : ''));
  }
  // ---- 세트 v9 (ak9) 판정 화면의 근거 (PI 2026-12-09): 블록마다 자기 근거 — ② AI 채점 [감점 근거] [인용 근거 n] · ③ AI 감사
  //   [감점 근거] [인용 근거 n] [감사의 독립 채점] (한 블록 안의 토글은 하나씩 열림). 「감점 근거」 = 검토한 감점 조건 (가) + 감점하지
  //   않는 경우 ① (적용 범위) · 「인용 근거」 = 답 인용 (답 x.y · 조합 k 처방; 그 자리에서 그대로 찾지 못하면 한 줄) → 읽은 답 → 기록
  //   인용 → 근거 '(가)-1' (가이드라인 = 국문 번역 위 + 원문 아래 · 채점 원칙 · 환자 기록 대조 · 국내 허가사항 · HIRA). 같은 인용이
  //   두 블록에 있어도 각 블록에 따로 (PI 「감사의 인용근거가 채점기의 인용근거와 다를 수 있는」)
  function ak9CondHTML(b, item) {   // item: 「채점 기준 전체」 단추를 둘 판정 (② · ③ 의 「감점 근거」만 — 감사의 독립 채점에는 두지 않음)
    var h = '';
    if ((b.conds || []).length) {
      h += '<h4 class="mini gc-ak9-h">' + esc(t('gc.ak9.condK')) + '</h4><ul class="gc-ak9-conds">' + b.conds.map(function (c) {
        return '<li><span class="gc-ak9-tag">' + esc(c.part) + '</span><span class="gc-ak9-ct" lang="ko">' + esc(c.text) + '</span></li>';
      }).join('') + '</ul>';
    }
    if ((b.exempts || []).length) {
      h += '<h4 class="mini gc-ak9-h">' + esc(t('gc.ak9.exK')) + '</h4><ul class="gc-ak9-conds ex">' + b.exempts.map(function (x) {
        return '<li><span class="gc-ak9-tag">' + esc(x.no) + '</span><span class="gc-ak9-ct" lang="ko">' +
          (x.scope ? '<small class="gc-ak9-scope">' + esc(x.scope) + '</small> ' : '') + esc(x.text) + '</span></li>';
      }).join('') + '</ul>';
    }
    return h && item ? h + rubBtnHTML(item) : h;
  }
  // 인용 근거 목록 (n = 인용 수 · 같은 자리의 답 인용 · 기록 인용은 한 제목 아래에 모음)
  function ak9CiteList(b) {
    var l = [], byAt = {};
    (b.aq || []).forEach(function (x) {
      if (byAt[x.at]) { byAt[x.at].xs.push(x); return; }
      l.push(byAt[x.at] = { t: 'ans', at: x.at, xs: [x] });
    });
    if (b.aq_none && !(b.aq || []).length && G && G.rubric && G.rubric.method) l.push({ t: 'none' });   // v10~: 보고서의 '답 인용: 없음'
    (b.read || []).forEach(function (s) { l.push({ t: 'read', s: s }); });
    if ((b.rq || []).length) l.push({ t: 'rec', ss: b.rq.slice() });
    (b.ev || []).forEach(function (e) { l.push({ t: 'ev', e: e }); });
    l.n = (b.aq || []).length + (b.read || []).length + (b.rq || []).length + (b.ev || []).length;
    return l;
  }
  function ak9HasGuide(list) { return list.some(function (c) { return c.t === 'ev' && c.e.kind === 'guide'; }); }
  // 처방 표를 JSON 조각으로 인용한 답 인용 ('"drug": "insulin glargine"', 결과 F4): 칸 이름 + 값으로 보이고, 이 조합의 처방 표에 그
  //   칸 · 그 값(대소문자 · 공백 차이 무시)이 있으면 찾은 인용
  var AK9_RXF = { drug: 'gc.ak9.rxF.drug', 'class': 'gc.ak9.rxF.class', dose: 'gc.ak.rx.dose', frequency: 'gc.ak.rx.freq', decision: 'gc.ak.rx.decision',
    titration: 'gc.ak.rx.titration', alternatives: 'gc.ak9.rxF.alt', reimbursement: 'gc.ak9.rxF.cover', monthly_cost_krw: 'gc.ak9.rxF.cost' };
  function ak9RxField(q) {
    var m = /^\s*"([A-Za-z_]+)"\s*:\s*"([^"]*)"\s*$/.exec(String(q || ''));
    return m && Object.prototype.hasOwnProperty.call(AK9_RXF, m[1]) ? { f: m[1], v: m[2] } : null;
  }
  function ak9RxFieldFound(out, c, fx) {
    var cb = out && out.combinations && out.combinations[c - 1];
    var nm = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase(); };
    return !!cb && nm(fx.v) !== '' && (cb.prescription || []).some(function (rx) { return nm(rx[fx.f]) === nm(fx.v); });
  }
  // 답 인용이 그 자리(이 조합의 답 x.y · 이 조합의 처방 표)에 그대로 있는지 ('…' 로 이은 조각 · 공백 · 따옴표 모양 차이 무시)
  function ak9AnsFound(out, item, x) {
    if (x.at === 'rx') { var fx = ak9RxField(x.q); return fx ? ak9RxFieldFound(out, item.combo, fx) : akInRx(out, item.combo, x.q); }
    var ap = answerParts(out, item.combo, x.at);
    return akSpans(ap.text, x.q).length > 0 || (!!ap.callout && akSpans(ap.callout.text, x.q).length > 0);
  }
  // 근거 한 줄의 출처: '(가)-1' + 출처 이름 (+ 쪽)
  function ak9EvSrc(e) {
    var src = e.src || '';
    return '<p class="gc-ak-ent-src"><span class="gc-ak9-tag">' + esc(e.id) + '</span><span lang="' + langOf(src) + '">' + esc(src) + '</span>' +
      (e.page ? '<span class="gc-ak9-page"> · ' + esc(e.page) + '</span>' : '') + '</p>';
  }
  function ak9CiteHTML(list, item, out, who) {
    return '<ul class="gc-ak-ents gc-ak9-ents">' + list.map(function (c) {
      if (c.t === 'ans') {
        var lbl = c.at === 'rx' ? t('gc.ak9.ansRx', { c: item.combo }) : t('gc.ak9.ansQ', { q: c.at });
        return '<li class="gc-ak-ent"><p class="gc-ak-ent-src">' + esc(lbl) + '</p>' + c.xs.map(function (x) {
          var fx = c.at === 'rx' ? ak9RxField(x.q) : null;
          return (fx ? '<blockquote class="gc-ak-cq ' + who + '"><span class="gc-ak9-rxf">' + esc(t(AK9_RXF[fx.f])) + '</span> <span lang="ko">' + esc(fx.v) + '</span></blockquote>'
            : '<blockquote class="gc-ak-cq ' + who + '" lang="ko">' + esc(x.q) + '</blockquote>') +
            (ak9AnsFound(out, item, x) ? '' : '<p class="qloc miss">' + esc(t('gc.ak9.ansNf')) + '</p>');
        }).join('') + '</li>';
      }
      if (c.t === 'none') return '<li class="gc-ak-ent"><p class="gc-ak-ent-src">' + esc(t('gc.ak9.aqNone')) + '</p></li>';
      if (c.t === 'read') {
        return '<li class="gc-ak-ent"><p class="gc-ak-ent-src">' + esc(t('gc.ak9.readK')) + '</p><p class="gc-ak-ent-t" lang="ko">' + esc(c.s) + '</p></li>';
      }
      if (c.t === 'rec') {
        return '<li class="gc-ak-ent"><p class="gc-ak-ent-src">' + esc(t('gc.ak9.recK')) + '</p>' + c.ss.map(function (s1) {
          return '<blockquote class="gc-ak-cq ' + who + '" lang="' + langOf(s1) + '">' + esc(s1) + '</blockquote>';
        }).join('') + '<button type="button" class="gc-more-btn gc-ak-ptbtn" data-act="patient">' + esc(t('gc.ak.ptOpen')) + '</button></li>';
      }
      var e = c.e, q = String(e.quote || '');
      if (e.kind === 'label' && /^국내 허가사항\s*:\s*/.test(q) && /^국내 허가사항/.test(e.src || '')) q = q.replace(/^국내 허가사항\s*:\s*/, '');
      if (e.kind === 'guide' && e.tr) {   // 국문 번역(위) + 원문(아래) — 인용 전체가 근거 문장이므로 표시 없이
        return '<li class="gc-ak-ent">' + ak9EvSrc(e) + '<div class="gc-psg2"><p class="gc-psg-h">' + esc(t('gc.ak.psgKo')) + '</p>' +
          '<p class="gc-psg-t gc-psg-ko" lang="ko">' + esc(e.tr) + '</p><p class="gc-psg-h">' + esc(t('gc.ak.psgEn')) + '</p>' +
          '<p class="gc-psg-t gc-psg-en" lang="en">' + esc(q) + '</p></div></li>';
      }
      return '<li class="gc-ak-ent">' + ak9EvSrc(e) + '<p class="gc-ak-ent-t gc-ak9-evt" lang="' + langOf(q) + '">' + esc(q) + '</p></li>';
    }).join('') + '</ul>';
  }
  // ② AI 채점 (ak9): 판정 → 채점 항목(ID · 제목) → 감점 유형 → 판정 사유 → [감점 근거] [인용 근거 n]
  function ak9RaterStepHTML(item, out) {
    var r = item.rater, why = screenTerms(r.reason || '').trim(), cond = ak9CondHTML(r, item), cites = ak9CiteList(r);
    var tg = (cond ? akTglHTML('crit', t('gc.ak9.tglCond'), 0) : '') + (cites.length ? akTglHTML('r', t('gc.ak9.tglCite'), cites.n) : '');
    return idNamesHTML(stepHTML(2, 'gc-rater gc-ak-raterstep gc-ak9', stepHeadHTML(2, esc(t('gc.ak.raterK')), '', vdHTML(r.verdict)) +
      '<div class="gc-ak-blk gc-ak-elem">' +
        '<h3 class="gc-ak-k">' + esc(t('gc.ak.elemK')) + '</h3>' +
        '<p class="gc-ak-elem-t"><span class="gc-elem-id">' + esc(item.element) + '</span><span class="gc-ak-dot" aria-hidden="true"> · </span><span lang="ko">' + esc(item.title) + '</span></p>' +
      '</div>' +
      (r.verdict === 'deducted' && r.type ? catHTML('gc.rater.type', r.type) : '') +
      '<h3 class="mini">' + esc(t('gc.rater.reason')) + '</h3>' +
      (why ? reasonWithMarksHTML(why, [], item, out, t('gc.rater.who'), []) : '<p class="gc-why">—</p>') +
      (tg ? '<div class="gc-ak-tgls">' + tg + '</div>' : '') +
      (cond ? akPnlHTML('crit', cond) : '') +
      (cites.length ? akPnlHTML('r', ak9CiteHTML(cites, item, out, 'r'), ak9HasGuide(cites)) : '')), item.element);
  }
  // 'AI 채점의 잘못' (△ · ✗): 분류 칩 (보임) + 설명 (접힘 — 감사 사유와 겹치는 내용이므로, PI 2026-12-09 「가릴 수 있는 건 가리고」).
  //   분류가 둘 이상이면 설명이 '분류: …' 로 이어져 있으므로 분류마다 한 문단 (분류 이름은 칩으로)
  function ak9FaultSegs(f) {
    var txt = String(f.text || ''), cats = f.cats || [], at = [], from = 0;
    for (var i = 0; i < cats.length; i++) {
      var k = txt.indexOf(cats[i] + ':', from);
      if (k < 0 || (i === 0 && txt.slice(0, k).trim())) return [{ cat: '', text: txt }];
      at.push(k); from = k + cats[i].length + 1;
    }
    return cats.length > 1 ? cats.map(function (c, i) {
      return { cat: c, text: txt.slice(at[i] + c.length + 1, i + 1 < cats.length ? at[i + 1] : txt.length).trim() };
    }) : [{ cat: '', text: cats.length ? txt.slice(at[0] + cats[0].length + 1).trim() : txt }];
  }
  function ak9CatHTML(c) {
    var en = trTerm(c);
    return '<span class="gc-ak9-cat"' + (en === null ? ' lang="ko"' : '') + '>' + esc(en === null ? c : en) + '</span>';
  }
  function ak9FaultsHTML(item, out, a) {
    var fs = a.faults || [];
    if (!fs.length) return '';
    var cats = [], body = '';
    fs.forEach(function (f, n) {
      (f.cats || []).forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });
      ak9FaultSegs(f).forEach(function (sg) {
        if (!sg.text) return;
        body += '<div class="gc-ak9-fault">' + (sg.cat ? '<p class="gc-ak9-cats">' + ak9CatHTML(sg.cat) + '</p>' : '') +
          reasonWithMarksHTML(screenTerms(sg.text), [], item, out, t('gc.audit.name'), []) + '</div>';
      });
    });
    return '<div class="gc-ak9-faults"><h3 class="mini">' + esc(t('gc.ak9.faultK')) + '</h3><p class="gc-ak9-cats">' + cats.map(ak9CatHTML).join('') + '</p>' +
      (body ? akMoreHTML('fault', t('gc.ak9.faultMore'), body) : '') + '</div>';
  }
  // ③ 「감사의 독립 채점」: AI 채점을 보기 전 감사의 판정 · 사유 + 그 근거 (펼침)
  function ak9IndHTML(item, out, ind) {
    var cond = ak9CondHTML(ind), cites = ak9CiteList(ind), why = screenTerms(ind.reason || '').trim();
    return '<p class="gc-ak9-indv"><span>' + esc(t('gc.ak9.indV')) + '</span> ' + vdHTML(ind.verdict) + '</p>' +
      (why ? reasonWithMarksHTML(why, [], item, out, t('gc.audit.name'), []) : '') +
      (cond ? akMoreHTML('ind:c', t('gc.ak9.tglCond'), cond) : '') +
      (cites.length ? akMoreHTML('ind:r', t('gc.ak9.citeN', { n: cites.n }), ak9CiteHTML(cites, item, out, 'a')) : '');
  }
  // ③ AI 감사 (ak9, 질문 1에 답하면 열림): 표시 + 한 줄 (✗ 보정 전 → 후 · △ · ✓) → 감사 사유 → AI 채점의 잘못 → [감점 근거] [인용 근거 n]
  //   [감사의 독립 채점]
  function ak9AuditStepHTML(item, out) {
    var a = auditOf(item, 1), expl = screenTerms(a.explanation || '').trim(), cond = ak9CondHTML(a, item), cites = ak9CiteList(a),
      ind = isMod() ? null : a.indep;   // 세트 v11~ (PI 2026-12-11): 「감사의 독립 채점」은 화면에 두지 않음 — AI 감사가 안에서 혼자 추론할 때 만드는 것 (자료는 그대로)
    var tg = (cond ? akTglHTML('critA', t('gc.ak9.tglCond'), 0) : '') + (cites.length ? akTglHTML('a', t('gc.ak9.tglCite'), cites.n) : '') +
      (ind ? akTglHTML('ind', t('gc.ak9.tglInd'), 0) : '');
    return idNamesHTML(stepHTML(3, 'gc-audit gc-ak-audit gc-ak9 ' + markOf(a.mark).key, stepHeadHTML(3, esc(t('gc.audit.title')), '', mkHTML(a.mark)) +
      '<p class="gc-ak-line">' + akLineHTML(item) + '</p>' +
      '<h3 class="mini">' + esc(t('gc.ak9.auditReason')) + '</h3>' +
      (expl ? reasonWithMarksHTML(expl, [], item, out, t('gc.audit.name'), []) : '<p class="gc-why">—</p>') +
      ak9FaultsHTML(item, out, a) +
      (tg ? '<div class="gc-ak-tgls">' + tg + '</div>' : '') +
      (cond ? akPnlHTML('critA', cond) : '') +
      (cites.length ? akPnlHTML('a', ak9CiteHTML(cites, item, out, 'a'), ak9HasGuide(cites)) : '') +
      (ind ? akPnlHTML('ind', ak9IndHTML(item, out, ind)) : '')), item.element);
  }
  function renderAkItemMain() {
    var st = curStep(), item = curItem(), key = S.order[st.u], j = jm(item), out = outOf(key);
    var cb = item.combo ? out.combinations[item.combo - 1] : null;
    var m = modelLetter(st.u), ps = akPos(st.u, st.i);
    maybeReveal(item, j);   // (안전장치) 질문 1을 다 답했는데 감사 의견이 열리지 않은 상태
    REFS = [];   // reference 팝업 목록: 화면 위에서 아래로 (② 출처 · AI 채점 → ③ 감사; 감사가 나중에 열리면 그 뒤에 덧붙음)
    var open = isRevealed(j, 1), a9 = isAK9();
    // 세트 v9 (ak9): ① 에는 AI 채점의 답 인용만 (감사의 인용은 ③ 「인용 근거」에) · ② · ③ 은 블록마다 자기 근거
    var steps = akAnswerStepHTML(item, out, cb, open && !a9 ? 1 : 0) + (a9 ? ak9RaterStepHTML(item, out) : akRaterStepHTML(item, out)) + qBoxHTML(1, item, j) +
      (open ? (a9 ? ak9AuditStepHTML(item, out) : akAuditStepHTML(item, out)) + qBoxHTML(2, item, j) : lockedAuditHTML(item, 1));
    var a8 = isAK8();   // 세트 v8: 'P051 · 모델 A · 조합 k' (두 환자의 같은 모델 = 같은 글자이므로 환자를 앞에)
    elMain.innerHTML =
      '<div class="case-head">' +
        '<span class="pill navy">' + esc(a8 ? t('gc.ak8.pillMC', { p: item.patient, m: m, c: item.combo }) : t('gc.ak.pillMC', { m: m, c: item.combo })) + '</span>' +
        '<span class="pill">' + esc(a8 ? t('gc.ak8.pillQ', { q: item.question }) : t('gc.ak.pillPtQ', { p: item.patient, q: item.question })) + '</span>' +
        '<span class="pill teal">' + esc(t('gc.ak.pillK', { k: ps.k, n: ps.n })) + '</span>' +
      '</div>' +
      '<h1 class="sr-only" id="gcTitle">' + esc(a8 ? t('gc.ak8.itemH1', { p: item.patient, m: m, c: item.combo, k: ps.k, n: ps.n, el: item.element })
        : t('gc.ak.itemH1', { m: m, c: item.combo, k: ps.k, n: ps.n, el: item.element })) + '</h1>' +
      srcNoteHTML() +
      '<ol class="gc-steps gc-ak-steps" aria-label="' + esc(t('gc.item.stepsAria')) + '">' + steps + '</ol>';
  }

  function renderItemMain() {
    var st = curStep(), item = curItem(), key = S.order[st.u], j = jm(item);
    var out = outOf(key);
    var cb = item.combo ? out.combinations[item.combo - 1] : null;
    maybeReveal(item, j);   // (안전장치) 앞 질문을 다 답했는데 다음 감사 의견이 열리지 않은 상태
    REFS = [];   // reference 팝업 목록: 위에서 아래로 (감사 의견이 나중에 열릴 때 덧붙는 순서와 같게 — 채점 항목의 출처부터)
    var head = elementCardHTML(item), kind = kindOf(item), steps;
    if (kind === 'rater_compare') {
      // AI Rater 비교: 채점 항목 → ① CDSS 답변 → ② AI 채점 A·B → 질문 1 (올바른 판정) → 질문 2 (더 나은 AI 채점)
      steps = answerStepHTML(item, out, cb, 0) + rcPairHTML(item, out) + qBoxHTML(1, item, j) + qBoxHTML('P', item, j);
    } else if (kind === 'audit_compare') {
      // AI Audit 비교: … ② AI 채점 → 질문 1 → ③ AI 감사 A·B (+ 질문 2-A·2-B, 질문 1 뒤에 함께 열림) → 질문 3 (더 나은 감사)
      var open = isRevealed(j, 1);
      steps = answerStepHTML(item, out, cb, open ? 2 : 0) + raterStepHTML(item, out) + qBoxHTML(1, item, j) +
        (open ? acPairHTML(item, out, j) + qBoxHTML('P', item, j) : lockedAuditHTML(item, 1));
    } else {
      // 위에서 아래로: 채점 항목(맥락) → ① CDSS 답변 → ② AI 채점 → 질문 1 → ③ AI 감사(1) → 질문 2 → (④ AI 감사 2 → 질문 3) → (참고) 채점표 적용 근거
      var na = nAudItem(item), nr = nRevealed(item, j), aud = '';
      for (var n = 1; n <= na; n++) {
        if (n <= nr) aud += auditStepHTML(item, out, n) + qBoxHTML(n + 1, item, j);
        else { aud += lockedAuditHTML(item, n); break; }
      }
      steps = answerStepHTML(item, out, cb, nr) + raterStepHTML(item, out) + qBoxHTML(1, item, j) + aud;
    }
    elMain.innerHTML =
      (st.g ? '<div class="case-head">' +
        '<span class="pill navy">' + esc(t('gc.grp.row', { u: st.u + 1, loc: comboName(item.combo) })) + '</span>' +
        '<span class="pill">' + esc(t('gc.item.pillPtQ', { p: item.patient, q: item.question })) + '</span>' +
      '</div>' : '<div class="case-head">' +
        '<span class="pill">' + esc(t('gc.item.pillUnit', { u: st.u + 1, p: item.patient })) + '</span>' +
        '<span class="pill teal">' + esc(t('gc.item.pillWhere', { loc: comboName(item.combo), q: item.question })) + '</span>' +
      '</div>') +
      head +
      '<ol class="gc-steps" aria-label="' + esc(t('gc.item.stepsAria')) + '">' + steps + '</ol>' +
      basisHTML(item);
    // 감점 기준이 접힌 줄 수 안에 다 들어가면 '전체 보기' 버튼은 숨김
    var crit = $('gcCrit'), btn = elMain.querySelector('[data-act="crit"]');
    if (crit && btn && !ui.critOpen && crit.scrollHeight <= crit.clientHeight + 2) btn.hidden = true;
  }
  // 다음에 답할 질문 번호 (0 = 다 답함)
  function pendingQ(item, j) {
    if (!q1Done(item, j)) return 1;
    for (var n = 1; n <= nAudItem(item); n++) if (!isRevealed(j, n) || !qaDone(item, j, n)) return n + 1;
    if (hasPref(item) && !prefDone(item, j)) return 'P';   // 사전 검증: '어느 쪽이 더 낫습니까?'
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
    if (isMod() && ui.sheet != null && ui.sheet === st.u && st.i >= 0 && !S.review) { elDock.innerHTML = sheetHTML(); updateDockSize(); return; }
    var html = '<div class="dock-inner">';
    if (st.r) {
      // 세트 v11 환자 기록: 다음 = 조합 보기
      html += '<div class="dock-kicker"><span>' + esc(t('gc.mod.kickerRec', { p: unitPatient(st.u), m: modelLetter(st.u) })) + '</span></div>' + nav(t('gc.mod.toCombos'), true);
    } else if (st.c && isMod()) {
      // 세트 v11 조합 고르기: 카드 = 선택 표시, 「계속」 = 시작 (고르기 전: 평가한 조합이 있으면 하던 대로 「계속」 · 검토면 요약으로, 없으면 비활성 안내)
      var hv = combosOf(st.u).length, msl = ui.modSel || 0;
      html += '<div class="dock-kicker"><span>' + esc(t('gc.mod.kickerChoice', { p: unitPatient(st.u), m: modelLetter(st.u) })) + '</span></div>' +
        nav(msl ? t('gc.ak.continue') : hv ? (S.review ? t('gc.dock.saveBack') : t('gc.ak.continue')) : t('gc.ak.pickFirst'), !!(msl || hv));
    } else if (st.c && isAK8()) {
      // 세트 v8 조합 고르기: 고르기 전 = '조합을 골라 주세요' / 「조합 k로 시작」 · 다시 본 화면 = 지금 조합이면 「계속」, 다른 카드면
      //   「조합 k로 바꾸기」 (잠그지 않으므로 '바꿀 수 없습니다' 줄 없음)
      var ch8 = chosenCombo(st.u), pk8 = pickOf(st.u), sel8 = (pk8 && pk8.combo) || ch8 || 0, pt8 = unitPatient(st.u), ml8 = modelLetter(st.u);
      html += '<div class="dock-kicker"><span>' + esc(ch8 ? t('gc.ak8.kickerChosen', { p: pt8, m: ml8, k: ch8 })
          : t('gc.ak8.kickerChoice', { p: pt8, m: ml8 })) + '</span></div>' +
        nav(!sel8 ? t('gc.ak.pickFirst') : !ch8 ? t('gc.ak.startK', { k: sel8, ro: josa(String(sel8), 'ro') })
          : sel8 !== ch8 ? t('gc.ak8.switchK', { k: sel8, ro: josa(String(sel8), 'ro') })
          // 마무리에서 연 검토(「조합 바꾸기」): 같은 조합 그대로면 요약으로 (그 조합에 마치지 않은 판정이 있으면 「계속」)
          : S.review && reviewTodo(st.u, -1) < 0 ? t('gc.dock.saveBack') : t('gc.ak.continue'), !!sel8);
    } else if (st.c) {
      // audit_check 조합 고르기: 고르기 전 = 비활성 '조합을 골라 주세요' · 고른 뒤 = 「조합 k로 시작」(누르면 잠금) · 잠긴 뒤(이전으로 돌아옴) = 「계속」
      var lk = chosenCombo(st.u), pko = pickOf(st.u), pc = lk || (pko && pko.combo) || 0;
      html += '<div class="dock-kicker"><span>' + esc(lk ? t('gc.ak.kickerChosen', { m: modelLetter(st.u), k: lk })
          : t('gc.ak.kickerChoice', { m: modelLetter(st.u), u: st.u + 1, n: nUnits() })) + '</span></div>' +
        nav(lk ? t('gc.ak.continue') : pc ? t('gc.ak.startK', { k: pc, ro: josa(String(pc), 'ro') }) : t('gc.ak.pickFirst'), !!pc) +
        (lk ? '' : '<p class="dock-note">' + esc(t('gc.ak.lockNote')) + '</p>');
    } else if (st.i < 0 && st.g) {
      var gl = groupList();
      html += '<div class="dock-kicker"><span>' + esc(t('gc.grp.pill', { g: gl.indexOf(st.g) + 1, n: gl.length })) + '</span></div>' +
        '<p class="dock-msg">' + t('gc.dock.grpMsgHtml') + '</p>' +
        nav(t('gc.dock.start'), true);
    } else if (st.i < 0) {
      var n = unitItems(S.order[st.u]).length;
      html += '<div class="dock-kicker"><span>' + esc(t('gc.unit.pill', { n: st.u + 1, total: nUnits() })) + '</span></div>' +
        '<p class="dock-msg">' + t('gc.dock.unitMsgHtml', { k: n }) + '</p>' +
        nav(t('gc.dock.start'), true);
    } else if (isAKItem(curItem())) {
      // audit_check 판정: 진행 = 이 모델 안의 판정 k/n + 남은 질문(1 · 2)으로 가는 버튼 · 버튼 = 다음 / 다음 모델 (모델의 마지막 판정) /
      //   마무리 (마지막 모델의 마지막 판정)
      var ai = curItem(), aj = jm(ai), ps = akPos(st.u, st.i), done = jComplete(ai, aj), apq = pendingQ(ai, aj);
      // 세트 v8: 다음 답변의 글자가 이미 본 모델일 수 있으므로(환자마다 같은 글자) 「다음 답변」 (리뷰 A5) · 검토 중 조합을 바꿨으면
      //   그 조합의 다른 마치지 않은 판정이 남아 있는 동안 「다음」
      var a8 = isAK8();
      var lab = S.review ? t(a8 && reviewTodo(st.u, S.stepIdx) >= 0 ? 'gc.dock.next' : 'gc.dock.saveBack') : ps.k < ps.n ? t('gc.dock.next')
        : t(st.u < nUnits() - 1 ? (a8 ? 'gc.ak8.nextAns' : 'gc.ak.nextModel') : 'gc.ak.toFinal');
      // 세트 v8: 조합을 바꾼 답변의 판정에서 「다음」이 하던 곳으로 건너뛰면 그곳을 말한다 (runNext): 마무리 · 다른 답변 = 「하던 곳으로」
      var rn8 = a8 && !S.review ? runNext() : -1;
      if (rn8 === -2) lab = t('gc.ak.toFinal');
      else if (rn8 >= 0 && rn8 !== S.stepIdx + 1) lab = t(STEPS[rn8] && STEPS[rn8].u === st.u ? 'gc.dock.next' : 'gc.ak8.toTodo');
      // 세트 v11: 평가한 조합 중 마지막 판정이면 「이 조합 마치기」(→ 아래 시트), 아직 평가한 조합이 더 남았으면 「다음」
      if (isMod() && !S.review) lab = !lastOfUnit(S.stepIdx) ? t('gc.dock.next') : remainingCombos(st.u).length ? t('gc.mod.finishCombo')
        : t(st.u < nUnits() - 1 ? 'gc.mod.nextModel' : 'gc.ak.toFinal');
      html += '<div class="dock-kicker"><span>' + esc(isMod() ? t('gc.mod.kickerItem', { p: ai.patient, m: modelLetter(st.u), c: ai.combo, k: ps.k, n: ps.n })
          : isAK8() ? t('gc.ak8.kickerItem', { p: ai.patient, m: modelLetter(st.u), k: ps.k, n: ps.n })
          : t('gc.ak.kickerItem', { m: modelLetter(st.u), k: ps.k, n: ps.n })) + '</span>' +
        (apq ? '<button type="button" class="req-hint gc-to-q" data-act="to-q" title="' + esc(t('gc.dock.toQ')) + '">' +
          esc(t(apq === 1 ? 'gc.dock.hintQ1' : 'gc.dock.hintQ2')) + ' ↑</button>' : '') + '</div>' +
        nav(lab, done);
    } else {
      // 질문은 본문(② 아래 질문 1, ③ 아래 질문 2)에 있다. 아래 막대 = 진행 + 남은 질문으로 가는 버튼 + 이전/다음
      var item = curItem(), j = jm(item), ord = itemOrder(st.u, st.i), tot = totalItems(), pq = pendingQ(item, j);
      html += '<div class="dock-kicker"><span>' + esc(t('gc.dock.kicker', { n: ord, total: tot })) + '</span>' +
        (pq ? '<button type="button" class="req-hint gc-to-q" data-act="to-q" title="' + esc(t('gc.dock.toQ')) + '">' +
          esc(t(pq === 1 ? 'gc.dock.hintQ1' : (pq === 2 && !isAC(item)) ? 'gc.dock.hintQ2' : 'gc.dock.hintQn', { q: qNo(item, pq) })) + ' ↑</button>' : '') + '</div>' +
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
    else if (act === 'mod-eval') { if (isMod() && ui.sheet != null && performance.now() >= (ui.sheetAt || 0)) { var mk = Number(b.getAttribute('data-k')), mu = ui.sheet; ui.sheet = null; if (remainingCombos(mu).indexOf(mk) >= 0) modStart(mu, mk); else renderDock(); } }
    else if (act === 'mod-next') { if (isMod() && ui.sheet != null && performance.now() >= (ui.sheetAt || 0)) sheetNext(); }
    else if (act === 'mod-close') closeSheet();
    else if (act === 'to-q' && onItem()) { var it = curItem(), jj = jm(it); focusGap(gapInfo(it, jj)); }
  });

  function resHTMLText(label, ok) {
    return '<span class="gc-res ' + (ok ? 'agree' : 'disagree') + '">' + esc(label) + ' ' + esc(t(ok ? 'gc.instrument.agree' : 'gc.instrument.disagree')) + '</span>';
  }
  function resHTML(k, ok) { return resHTMLText(t(k), ok); }
  // 마무리·완료 화면의 동의/비동의 수 (감사가 둘이면 감사마다)
  function statsHTML(c) {
    var sk = isTracks() ? sessKind() : 'main';
    var prefStat = '<div class="stat"><b>' + c.pA + ' · ' + c.pB + ' · ' + c.pS + '</b><span>' + esc(t(sk === 'rater_compare' ? 'gc.stat.prefRc' : 'gc.stat.prefAc')) + '</span></div>';
    if (sk === 'rater_compare') return prefStat;
    // audit_check: 질문 1 (AI 채점) · 질문 2 (AI 감사) — 감사가 하나인 본평가 세트와 같게
    if (sk === 'audit_check') {
      return '<div class="stat"><b>' + c.rA + ' · ' + c.rD + '</b><span>' + esc(t('gc.stat.r')) + '</span></div>' +
        '<div class="stat"><b>' + c.aA + ' · ' + c.aD + '</b><span>' + esc(t('gc.stat.a')) + '</span></div>';
    }
    if (sk === 'audit_compare') {
      return '<div class="stat"><b>' + c.rA + ' · ' + c.rD + '</b><span>' + esc(t('gc.stat.r')) + '</span></div>' +
        '<div class="stat"><b>' + (c.aA + c.a2A) + ' · ' + (c.aD + c.a2D) + '</b><span>' + esc(t('gc.stat.aAB')) + '</span></div>' + prefStat;
    }
    var multi = multiAud();
    return '<div class="stat"><b>' + c.rA + ' · ' + c.rD + '</b><span>' + esc(t('gc.stat.r')) + '</span></div>' +
      '<div class="stat"><b>' + c.aA + ' · ' + c.aD + '</b><span>' + esc(multi ? t('gc.stat.aN', { n: 1 }) : t('gc.stat.a')) + '</span></div>' +
      (multi ? '<div class="stat"><b>' + c.a2A + ' · ' + c.a2D + '</b><span>' + esc(t('gc.stat.aN', { n: 2 })) + '</span></div>' : '');
  }
  function recapHTML() {
    var rows = [], lastC = 0;
    STEPS.forEach(function (st, idx) {
      if (st.r) return;   // 세트 v11: 환자 기록 단계는 요약에 없음
      if (st.c) {   // audit_check: 모델마다 '모델 A · 조합 2' (그 아래 이 모델의 판정들, 번호 = 모델 안의 순번)
        if (isMod()) {
          // 세트 v11: 평가한 조합 전체 (조합마다 아래에 소제목) + 「조합 더 평가하기」(그 답변의 조합 고르기)
          var mp = unitPatient(st.u), mm = modelLetter(st.u); lastC = 0;
          rows.push('<li class="gc-recap-unit ak8"><span class="gc-recap-ut">' + esc(t('gc.mod.recapModel', { p: mp, m: mm })) + '</span>' +
            (remainingCombos(st.u).length ? '<button type="button" class="link-btn" data-edit="' + idx + '" aria-label="' + esc(t('gc.mod.recapMoreAria', { p: mp, m: mm })) + '">' +
              esc(t('gc.mod.recapMore')) + '</button>' : '') + '</li>');
          return;
        }
        if (isAK8()) {
          // 세트 v8: 제목 옆 「조합 바꾸기」 → 그 답변의 조합 고르기 (리뷰 A3: 모델 D 를 마친 뒤에도 조합을 바꿀 수 있게)
          var rp = unitPatient(st.u), rm = modelLetter(st.u);
          rows.push('<li class="gc-recap-unit ak8"><span class="gc-recap-ut">' + esc(t('gc.ak8.recapModel', { p: rp, m: rm, c: chosenCombo(st.u) })) + '</span>' +
            '<button type="button" class="link-btn" data-edit="' + idx + '" aria-label="' + esc(t('gc.ak8.recapSwitchAria', { p: rp, m: rm })) + '">' +
            esc(t('gc.ak8.recapSwitch')) + '</button></li>');
          return;
        }
        rows.push('<li class="gc-recap-unit">' + esc(t('gc.ak.recapModel', { m: modelLetter(st.u), c: chosenCombo(st.u) })) + '</li>');
        return;
      }
      if (st.i < 0) {
        var glr = st.g ? groupList() : null;
        rows.push('<li class="gc-recap-unit">' + esc(glr ? t('gc.recap.grp', { g: glr.indexOf(st.g) + 1, p: G.units[S.order[0]].patient })
          : t('gc.recap.unit', { n: st.u + 1, p: G.units[S.order[st.u]].patient })) + '</li>');
        return;
      }
      var it = unitItems(S.order[st.u])[st.i], j = S.judgments[it.id];
      if (isAKItem(it)) {   // audit_check: 질문 1 (AI 채점) · 질문 2 (AI 감사) 동의/비동의 + 선생님 판정 (질문 1); 번호 = 모델 안의 순번
        var dn = jComplete(it, j), ps = akPos(st.u, st.i);
        if (isMod() && Number(it.combo) !== lastC) { lastC = Number(it.combo); rows.push('<li class="gc-recap-sub">' + esc(comboName(lastC)) + '</li>'); }
        rows.push('<li class="gc-recap-row"><span class="gc-r-no">' + ps.k + '</span>' +
          '<span class="gc-r-t"><b>' + esc(it.element) + '</b> · <span lang="ko">' + esc(it.title) + '</span></span>' +
          '<span class="gc-r-res">' + (dn ? resHTML('gc.recap.r', j.r_agree) + resHTML('gc.recap.a', aAgree(j, 1)) +
            '<span class="gc-r-pv"><small>' + esc(t('gc.recap.yours')) + '</small>' + vdHTML(physVerdict(it, j)) + '</span>'
            : '<span class="muted">' + esc(t('gc.recap.pending')) + '</span>') + '</span>' +
          '<button type="button" class="link-btn" data-edit="' + idx + '" aria-label="' + esc(isAK8() ? t('gc.ak8.recapEditAria', { p: it.patient, m: modelLetter(st.u), k: ps.k })
            : t('gc.ak.recapEditAria', { m: modelLetter(st.u), k: ps.k })) + '">' + esc(t('gc.recap.edit')) + '</button></li>');
        return;
      }
      // 질문 1 · 질문 2 결과 + 선생님 판정(질문 1)
      var aRes = '', done = jComplete(it, j);
      var yours = done ? '<span class="gc-r-pv"><small>' + esc(t('gc.recap.yours')) + '</small>' + vdHTML(physVerdict(it, j)) + '</span>' : '';
      var pref = done && hasPref(it) ? '<span class="gc-r-pref"><small>' + esc(t('gc.recap.pref')) + '</small><b>' +
        (j.pref === 'same' ? esc(t('gc.pref.same')) : abBadge(j.pref)) + '</b></span>' : '';
      if (done && !isRC(it)) for (var n = 1; n <= nAudItem(it); n++) aRes += resHTMLText(isAC(it) ? auditPosName(posName(n)) : auditName(n), aAgree(j, n));
      var res = !done ? '<span class="muted">' + esc(t('gc.recap.pending')) + '</span>'
        : isRC(it) ? yours + pref
        : resHTML('gc.recap.r', j.r_agree) + aRes + yours + pref;
      rows.push('<li class="gc-recap-row"><span class="gc-r-no">' + itemOrder(st.u, st.i) + '</span>' +
        '<span class="gc-r-t"><b>' + esc(it.element) + '</b> ' + esc(st.g ? t('gc.grp.row', { u: st.u + 1, loc: comboName(it.combo) }) : comboName(it.combo)) +
          ' · <span lang="ko">' + esc(it.title) + '</span></span>' +
        '<span class="gc-r-res">' + res + '</span>' +
        '<button type="button" class="link-btn" data-edit="' + idx + '" aria-label="' + esc(t('gc.recap.editAria', { n: itemOrder(st.u, st.i) })) + '">' + esc(t('gc.recap.edit')) + '</button></li>');
    });
    return '<ul class="gc-recap">' + rows.join('') + '</ul>';
  }

  function renderFinal() {
    var c = counts();
    // 세트 v8: 마치지 않은 판정이 있으면(조합을 바꾼 뒤 · 검토 중 뒤로 가기로 요약에 옴 — 계약 "Combination change (v8)") 제목은 남은 수,
    //   안내 줄 대신 남은 판정으로 가는 단추 하나 (리뷰 결과: '모두 확인하셨습니다'라고 보였다)
    var todo = isAK8() ? firstTodo(-1) : -1, left = todo >= 0 ? Math.max(1, c.total - c.done) : 0;
    elMain.innerHTML =
      '<section class="card"><span class="eyebrow">' + esc(t('gc.fin.eyebrow')) + '</span>' +
        '<h1 class="gc-h1" style="margin-top:6px">' + esc(left ? t('gc.ak8.fin.leftTitle', { n: left }) : t('gc.fin.title', { n: c.total })) + '</h1>' +
        (left ? '<button type="button" class="btn btn-primary btn-block" data-act="todo" data-edit="' + todo + '" style="margin-top:12px">' +
            esc(t('gc.ak8.fin.todo')) + '</button>'
          : '<p class="lead" style="margin-top:6px">' + t(endItems().length ? 'gc.fin.leadHtml' : 'gc.fin.leadPHtml') + '</p>') +
        '<div class="stat-row" style="margin-top:14px">' + statsHTML(c) + '</div></section>' +
      (endItems().length ? '<section class="card sub-items"><span class="sub-tag">' + esc(t('gc.fin.endTag')) + '</span><div id="endItems" style="margin-top:6px">' +
        endItems().map(function (f) { return fieldHTML(f, (S.end_items[f.id] || {}).value || '', 'ei_'); }).join('') + '</div></section>' : '') +
      '<section class="card"><div class="field"><label for="overallComment">' + esc(t('gc.fin.comment')) + '</label>' +
        '<p class="small muted">' + esc(t(isTracks() && pilotKind(sessKind()) ? 'gc.fin.commentHelpP' : 'gc.fin.commentHelp')) + '</p>' +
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
    if (isAKSess()) { payload.kind = 'audit_check'; payload.choices = choicesList(); if (isMod()) payload.flow = 'mod'; }   // 세트 v7~: 모델마다 고른 조합
    payload.units_blinded = true;   // 답변 식별자는 '환자_답변N'(N = 이 Part 의 제시 순서). 원래 답변은 Part·환자 번호로 연결됨
    var text = JSON.stringify(payload, null, 2);
    (S.order || []).forEach(function (k, u) {
      var unit = G.units[k] || {}, lab = (unit.patient || 'P') + '_답변' + (u + 1), ok = outKey(k);
      text = text.split(k).join(lab);
      if (ok !== k) text = text.split(ok).join(lab);   // 사전 검증 unit('RC/…')의 답변 키·원래 판정 id(base_id)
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
    } else if (!online()) {   // 미리 보기 세션: 서버로 보내지 않음
      status = '<p class="status-line pending"><span class="dot"></span>' + esc(t('gc.done.preview')) + '</p>' +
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
    var showRetry = !!(online() && S.outbox.length && (S.net.status === 'fail' || !flushing));
    var showDl = !CFG.ENDPOINT || showRetry || S.is_test;
    var done = (S.done_parts || []).concat([S.part]);
    var part = partById(S.part);
    // 세션 종류의 세트(실제 세션 = 활성 세트, 미리 보기 세션 = 미리 보기 링크의 세트 — kindSet)가 아닌 세트의 세션(예: 세트 v7 이 열린
    //   뒤의 v6 세션): 그 세트의 다른 Part 로 이어서 하지 않고, 새 방식의 검증을 처음부터 (결정 D1 — methodChangedHTML)
    var foreign = oldSet(S);
    // 트랙 세트: 같은 묶음(사전 검증 / 본평가)의 공개된 다른 검증만
    var others = foreign ? [] : PARTS.filter(function (p) { return done.indexOf(p.id) < 0 && (!isTracks() || (partVisible(p) && partGroup(p) === partGroup(part))); });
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
        (isTracks() ? '' : '<p class="small muted">' + t('gc.done.nextHelpHtml') + '</p>') +   // 세트 v6~: 제목과 버튼만
        '<div class="btn-row" style="margin-top:10px">' + others.map(function (p) {
          // audit_check(세트 v7~): 판정 수는 고르는 조합에 따라 달라지므로 시간만
          var ak = partKind(p) === 'audit_check', n = ak ? 0 : partItemCount(p);
          var sub = ak ? minutesRange(0, p) : t('gc.done.nextSub', { n: n, min: minutesRange(n, p) });
          return '<button type="button" class="btn btn-accent" data-next-part="' + esc(p.id) + '">' + esc(t('gc.done.nextBtn', { part: partLabel(p) })) +
            (sub ? ' <span class="gc-btn-sub">' + esc(sub) + '</span>' : '') + '</button>';
        }).join('') + '</div></section>' : '') +
      (foreign ? methodChangedHTML() : '') +
      '<section class="card"><p class="small muted">' + esc(t('gc.done.newHelp')) + '</p>' +
        '<button type="button" class="btn btn-ghost" id="newBtn" data-act="new" style="margin-top:10px">' + esc(t('gc.done.newBtn')) + '</button></section>';
    elDock.innerHTML = '';
  }
  // 세션 종류의 세트 (결과 LC-1): 실제 세션 = 활성 세트 (미리 보기 링크로 열어도 — 실제 세션은 미리 보기 링크에서도 이어서 하고 보냄),
  //   미리 보기 세션 = 미리 보기 링크의 세트. 이전 세트(예전 방식)의 세션인지는 이것과 비교한다 (D1 · D2): 실제 v7 세션을 옛 미리 보기
  //   링크(?preview=v6)로 열어도 '검증 방식이 바뀌었습니다'가 아니다
  function kindSet(preview) { return preview ? (PREVIEW_SET || ACTIVE_SET) : ACTIVE_SET; }
  function oldSet(s) { return String((s && s.set_id) || 'v1') !== kindSet(!!(s && s.preview)); }
  // 이전 세트의 세션을 마친 화면 (결정 D1): 그 세션 종류의 세트의 공개된 Part 를 새 검증으로 (Part 이름 + 시간). 활성 세트가 아닌 미리 보기
  //   세트는 Part 를 알 수 없으므로 버튼 하나 (미리 보기 시작 화면에서 고름)
  function methodChangedHTML() {
    var ps = kindSet(!!S.preview) === ACTIVE_SET ? ACTIVE_PARTS.filter(function (x) { return partVisible(x.p); }) : [];
    return '<section class="card gc-next gc-changed" id="methodCard"><h2 class="section-title">' + esc(t('gc.done.changedTitle')) + '</h2>' +
      '<p class="small muted">' + esc(t('gc.done.changedHelp')) + '</p>' +
      '<div class="btn-row" style="margin-top:10px">' +
      (ps.length ? ps.map(function (x) {
        var sub = x.n ? t('gc.done.nextSub', { n: x.n, min: minutesRange(x.n, x.p) }) : minutesRange(0, x.p);
        return '<button type="button" class="btn btn-accent" data-method-part="' + esc(x.p.id) + '">' + esc(t('gc.done.changedBtn', { part: partLabel(x.p) })) +
          (sub ? ' <span class="gc-btn-sub">' + esc(sub) + '</span>' : '') + '</button>';
      }).join('') : '<button type="button" class="btn btn-accent" data-method-part="">' + esc(t('gc.done.changedAny')) + '</button>') +
      '</div></section>';
  }
  // 이 페이지를 떠나는 중 (새 방식 검증으로 이동 · 다시 불러오기 직전, 보내던 응답을 기다리는 동안): 화면을 다시 그리지 않는다
  var leaving = false;
  // 이전 세트의 마친 세션 → 새 방식의 검증 (결정 D1): 보내지 못한 응답은 보관함으로, 저장된 세션은 지우고(같은 세션일 때만), 이름·검증자
  //   정보·검증자 id 는 이 기기의 기록으로 넘겨(restart_of 없음, pf.changed) 고른 Part 의 링크(/gc/?part=<id>, 다른 값은 유지)로 연다 →
  //   그 시작 화면은 미리 채워지고 참여 자격·동의는 다시 묻는다. 새 세션은 이전 세션과 잇지 않는다 (SessionOrdinal 1)
  function startNewMethod(partId) {
    if (!S || S.screen !== 'done' || staleTab || leaving) return;
    var cur = readStored();
    if (!cur || cur.v !== 2 || cur.session_id !== S.session_id) { becomeStale(true); return; }
    var old = S;
    if (!dropSession(old)) { toast(t('gc.err.new'), 5000); return; }
    var ev = old.evaluator || {};
    // 기록은 그 세션의 종류로 (실제 세션을 미리 보기 링크에서 마쳤어도 실제 기록 — 결과 LC-1; 미리 보기 기록의 ev 는 비움)
    writeRestartRec(!!old.preview, { of: '', ev: old.preview ? '' : String(old.evaluator_id || ''),
      pf: { name: String(ev.name || ''), fields: ev.fields || {}, part: String(partId || ''), set_id: String(old.set_id || 'v1'), changed: true } });
    var go = nextUrl(partId, !old.preview, old.is_test);   // 실제 세션의 새 검증은 실제 링크로 (미리 보기 링크에서 열었어도)
    leaveAfterFlush(function () { location.assign(go); });
  }
  // 이 페이지 주소에서 part · resume · restart · reset 을 뗀 주소 (+ part). real = 실제 링크로 (preview 도 뗌) — 다른 값(test · lang · src …)은
  //   그대로
  function nextUrl(partId, real, test) {
    var q = new URLSearchParams(location.search);
    ['part', 'resume', 'restart', 'reset'].concat(real ? ['preview'] : []).forEach(function (k) { q.delete(k); });
    if (real && test) q.set('test', '1');   // 미리 보기 링크로 연 실제 테스트 세션(?test=1)의 다음 세션도 테스트
    if (partId) q.set('part', partId);
    return location.pathname + (q.toString() ? '?' + q.toString() : '');
  }
  // 지운 세션이 응답을 보내는 중이었으면 그것이 끝난 뒤에 떠난다 (보관함으로 옮긴 사본은 forgetCopies 가 지움 — 같은 응답을 두 번 보내지 않게)
  function leaveAfterFlush(go) {
    var inFlight = flushRun;
    leaving = true;
    Array.prototype.forEach.call(elMain.querySelectorAll('button'), function (b) { b.disabled = true; });
    S = null; STEPS = []; ORD = {}; flushing = false; lastRev = 0; askResume = false;
    (inFlight || Promise.resolve()).then(go, go);
  }

  function restart(nextPart) {
    if (!S || leaving || staleTab) return;
    if (!nextPart) {
      // 「새 검증 시작」(다른 선생님): 보내지 못한 답은 지우지 않고 보관함(gc:state:v2:unsent)으로 옮겨 연결되면 보낸다 (결정 D7)
      if (restarting || !window.confirm(t('gc.confirm.new'))) return;
      // 확인 창이 떠 있던 동안 다른 탭이 바꾼 저장소는 창이 닫힌 직후에는 옛 값으로 읽힐 수 있다(Chromium) → 그 변경이 도착한 뒤에
      //   다시 읽어 확인하고 진행 (afterDialog)
      var sid = S.session_id;
      restarting = true;
      afterDialog(function () { restarting = false; if (S && S.session_id === sid && !staleTab && !leaving) restartNow(null); });
      return;
    }
    restartNow(nextPart);
  }
  function restartNow(nextPart) {
    var unsent = (S.outbox || []).slice(), sendable = online(S);
    // 이 화면을 연 뒤 다른 탭(창)이 이 기기에 다른 세션을 저장했으면 지우지 않고 멈춘다 (여러 탭 보호)
    var cur = readStored();
    if (!cur || cur.v !== 2 || cur.session_id !== S.session_id) { becomeStale(true); return; }
    var prev = S;
    if (!nextPart) {
      if (!dropSession(prev)) { toast(t('gc.err.new'), 5000); return; }
      // 이 기기에 남은 처음부터 다시 하기 기록(다른 선생님이 지운 세션의 이름·정보)은 새 검증자에게 쓰지 않는다 (결과 LC-3)
      clearRestartRec(!!prev.preview);
    } else {
      dropDelivered(prev, cur.sent_ids); mergeOutbox(prev, cur.outbox);   // 다른 탭이 이 세션에 더 쌓은 응답도 다음 Part 로 (보낸 것은 빼고)
      unsent = (prev.outbox || []).slice();
      try { localStorage.removeItem(STORE_KEY); } catch (_) {}
    }
    // 보관된(이전) 세트로 진행하던 세션이 끝난 뒤 새 검증자는 활성 세트로: 새로 불러온다
    // 미리 보기 링크(?preview=)로 열었는데 이 기기의 다른 세트 세션이었으면: 다시 불러와 미리 보기 세트로
    if (!nextPart && (setOf(G, DATA) !== ACTIVE_SET || (PREVIEW_SET && PREVIEW_SET !== setOf(G, DATA)))) {
      leaveAfterFlush(function () { location.reload(); });
      return;
    }
    var inFlight = flushRun;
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
      if (prev.preview) draft.preview = true;   // 미리 보기 세션의 초안: 미리 보기 링크로만 이어서 함 (separatePreview)
      draft.done_parts = (prev.done_parts || []).concat([prev.part]);
      draft.evaluator_id = prev.evaluator_id || null;
      draft.prev_patients = (prev.prev_patients || []).concat(prev.order.map(function (k) { return G.units[k].patient; }));
      draft.prev_outs = (prev.prev_outs || []).concat(prev.order.map(outKey));
      draft.pending = sendable ? unsent : [];   // 못 보낸 응답은 다음 Part 세션의 보관함으로 옮겨 계속 전송
      saveDraft();
      // 미리 보기 링크로 연 실제 세션의 다음 Part: 실제 링크에서 (이 페이지에서 시작하면 미리 보기 세션이 되어 보내지 않음 — 결과 LC-1)
      if (!prev.preview && PREVIEW_SET) { leaveAfterFlush(function () { location.assign(nextUrl('', true, prev.is_test)); }); return; }
    }
    T.last = performance.now();
    render();
    window.scrollTo(0, 0);
    if (nextPart && $('evaluatorCard')) $('evaluatorCard').scrollIntoView({ block: 'start' });
    focusTop();
    // 새 검증 시작: 보관함으로 옮긴 응답은 지운 세션이 보내던 것이 끝난 뒤에 보낸다 (같은 응답을 두 번 보내지 않게)
    if (!nextPart) { if (inFlight) inFlight.then(flushUnsent, flushUnsent); else flushUnsent(); }
  }

  // ---------------------------------------------------------------------------
  // 하던 검증: 이어서 하기 / 처음부터 다시 하기 (모든 세트 · 미리 보기 포함; docs/GC_CONTRACT.md "Restart (처음부터 다시)")
  //   부팅 때 진행 중인 세션(eval/final)이 있으면 먼저 묻는다 (askResume — 묻는 동안 저장·진행 기록·시간 측정 없음; 보관함 전송은 하고,
  //   보낸 것만 저장소에 반영 — persistSent).
  //   localStorage (이 기기의 모든 탭·창이 함께 씀 — 카카오톡은 링크마다 새 인앱 창을 열므로 sessionStorage 로는 이어지지 않음),
  //   종류마다 하나 — 실제 gc:restart:v2 / 미리 보기 gc:preview:restart:v2 (이 페이지의 종류 = ?preview= 여부; 다른 종류는 읽지도 쓰지도 않음):
  //     { at, of, ev, pf } — of / ev = 처음부터 다시 한 세션 id · 검증자 id → 그 뒤 이 기기에서 처음 시작하는 그 종류의 세션의
  //       entry.restart_of · evaluator_id (검증자 id 는 같은 이름일 때만 — 이름을 바꾼 다른 선생님은 새 id; 미리 보기 세션은 쓰지 않음).
  //       pf = { name, fields, part, set_id, cont?, changed? } → 시작 화면을 미리 채움 (참여 자격·동의는 다시 묻는다). changed = 새 방식의
  //       검증으로 새로 시작 (결정 D1 · D6 — of 없음, 시작 화면에 '검증 방식이 바뀌었습니다'). 시작할 때 읽고 바로 지운다 (takeRestartInfo —
  //       먼저 시작한 탭이 씀). 7일이 지난 기록은 쓰지 않고 지운다.
  //   sessionStorage gc:resume_once = 앱이 스스로 다시 불러오기 직전(이 탭에서 계속 · 다시 시도 · 이전 검증 되돌리기)에 남기는 세션 id →
  //     그 한 번은 묻지 않음 (이 탭의 다시 불러오기에만 해당)
  // ---------------------------------------------------------------------------
  function ssGet(k) { try { return sessionStorage.getItem(k) || ''; } catch (_) { return ''; } }
  function ssSet(k, v) { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (_) {} }
  function restartKey(preview) { return preview ? PREVIEW_RESTART_KEY : RESTART_KEY; }
  function readRestartRec(preview) {
    var k = restartKey(preview);
    try {
      var r = JSON.parse(localStorage.getItem(k) || 'null');
      if (!r || typeof r !== 'object') return null;
      var at = Number(r.at);
      if (!(at > 0) || Math.abs(Date.now() - at) > RESTART_TTL_MS) { localStorage.removeItem(k); return null; }   // 7일이 지남
      return r;
    } catch (_) { return null; }
  }
  function writeRestartRec(preview, rec, at) {
    rec.at = at > 0 ? at : Date.now();   // at = 그대로 둘 기록 시각 (blankRestartRec — 카드를 눌러도 7일 기한이 늘지 않음)
    try { localStorage.setItem(restartKey(preview), JSON.stringify(rec)); return true; } catch (_) { return false; }
  }
  function clearRestartRec(preview) { try { localStorage.removeItem(restartKey(preview)); } catch (_) {} }
  // preview 를 주지 않으면 이 페이지의 종류 (미리 보기 링크 = 미리 보기)
  function restartInfo(preview) {
    var r = readRestartRec(preview === undefined ? !!PREVIEW_SET : !!preview) || {};
    var pf = r.pf && typeof r.pf === 'object' ? r.pf : null;
    return {
      of: String(r.of || ''), ev: String(r.ev || ''), pf: pf,
      sameName: function (name) { return !!pf && sameEvName(pf.name, name); }
    };
  }
  // 새 세션을 시작할 때: 그 종류의 기록을 읽고 바로 지운다 (다른 탭·다음 세션이 다시 쓰지 않게)
  function takeRestartInfo(preview) {
    var rs = restartInfo(preview);
    clearRestartRec(preview);
    return rs;
  }
  // 같은 검증자 이름인지: 서버의 검증자 코드와 같은 기준 (공백 무시 · 대소문자 무시 — gas gc.gs 의 EvaluatorCode)
  function sameEvName(a, b) {
    var norm = function (x) { return String(x || '').replace(/\s+/g, '').toLowerCase(); };
    return !!norm(a) && norm(a) === norm(b);
  }
  function markResumeOnce() { var s0 = readStored(); ssSet(RESUME_ONCE_SS, s0 && s0.session_id ? String(s0.session_id) : ''); }
  // 저장된 세션(old = 진행 상태 객체)을 이 기기에서 지운다 — 지우기 직전에 저장소를 다시 읽어 같은 세션일 때만 (그 사이에 다른 탭이
  //   다른 세션을 저장했거나 지웠으면 아무것도 하지 않음). 보내지 못한 응답(이 페이지의 것 + 저장된 것, 이미 보낸 것은 빼고)은
  //   gc:state:v2:unsent 로 옮긴다 (서버로 보내는 세션만). 옮기거나 지우지 못하면 false — 옮긴 보관함도 되돌려 아무것도 바꾸지 않는다
  //   (같은 응답이 보관함과 세션에 둘 다 남아 두 번 가지 않게)
  function dropSession(old) {
    var moved = false, prevQ = null;
    try {
      var raw = localStorage.getItem(STORE_KEY), cur = raw ? JSON.parse(raw) : null;
      if (!cur || cur.v !== 2 || cur.session_id !== old.session_id) return false;
      var sent = sentSet((old.sent_ids || []).concat(cur.sent_ids || []));
      var ob = mergeUnsent([], (old.outbox || []).concat(cur.outbox || [])).filter(function (x) { return !sent[x.msg_id]; });
      if (online(old) && ob.length) {
        prevQ = localStorage.getItem(UNSENT_KEY);
        if (!writeUnsent(mergeUnsent(readUnsent(), ob))) return false;
        moved = true;
      }
      localStorage.removeItem(STORE_KEY);
    } catch (_) {
      if (moved) { try { if (prevQ === null) localStorage.removeItem(UNSENT_KEY); else localStorage.setItem(UNSENT_KEY, prevQ); } catch (_) {} }
      return false;
    }
    ssSet(RESUME_ONCE_SS, '');
    return true;
  }
  // 처음부터 다시 한 세션의 기록 (그 세션의 종류로): 이전 세션 id · 검증자 id · 시작 화면 정보
  function noteRestart(old) {
    var ev = old.evaluator || {};
    var pf = { name: String(ev.name || ''), fields: ev.fields || {}, part: String(old.part || ''), set_id: String(old.set_id || 'v1') };
    // 이어서 하던 Part(앞 Part 를 마친 두 번째 세션)였으면: 마친 Part · 앞 세션 연결 · 앞에서 본 환자·답변 (같은 세트 · 같은 이름일 때 다시 씀)
    if (old.linked_session_id && (old.done_parts || []).length) {
      pf.cont = { set_id: String(old.set_id || 'v1'), linked: String(old.linked_session_id), done_parts: old.done_parts.slice(),
        prev_patients: (old.prev_patients || []).slice(), prev_outs: (old.prev_outs || []).slice() };
    }
    writeRestartRec(!!old.preview, { of: old.preview ? '' : String(old.session_id || ''), ev: old.preview ? '' : String(old.evaluator_id || ''), pf: pf });
  }
  // 처음부터 다시 한 뒤의 시작 화면: 이전 이름·검증자 정보(고칠 수 있음) + 링크에 Part 가 없으면 이전 Part (활성 세트에 보이면)
  //   이어서 하던 두 번째 Part 였으면(pf.cont, 지금 세트와 같은 세트): 마친 Part 는 시작 화면에 '완료'로 (고를 수 없음), 새 세션은 앞 세션에
  //   이어진 세션(LinkedSessionId · SessionOrdinal 2 · 앞에서 본 환자) — 이름을 다른 사람으로 바꾸면 이 정보는 쓰지 않는다 (syncRestartCont).
  //   참여 자격·동의는 다시 묻는다 (draft.linked 는 비워 둠 — 이어서 하기 시작 화면이 아님). 기록은 이 페이지 종류의 것만 (restartInfo).
  //   새 방식으로 새로 시작(pf.changed) 또는 다른 세트의 세션을 지운 기록이면 '검증 방식이 바뀌었습니다' 알림 (draft.method_changed)
  function restartDraft() {
    var d = emptyDraft(), pf = restartInfo().pf;
    if (!pf || pf.blank) return d;   // 카드(?restart=1)로 새로 시작: 빈 시작 화면 (blankRestartRec)
    d.name = String(pf.name || '').slice(0, 40);
    var fs = pf.fields && typeof pf.fields === 'object' ? pf.fields : {};
    PROFILE.forEach(function (f) { if (fs[f.id] != null && fs[f.id] !== '') d.fields[f.id] = String(fs[f.id]); });
    if (pf.changed || (pf.set_id && String(pf.set_id) !== setOf(G, DATA))) d.method_changed = true;
    var c = pf.cont && typeof pf.cont === 'object' ? pf.cont : null;
    if (c && String(c.set_id || 'v1') === setOf(G, DATA) && Array.isArray(c.done_parts) && c.linked) {
      // prev_units (카드로 새로 시작한 마친 세션의 답변 순서): 그 세션에서 본 환자·답변을 이 세트의 자료로 더한다
      var pu = Array.isArray(c.prev_units) ? c.prev_units.map(String).filter(function (k) { return !!(G.units && G.units[k]); }) : [];
      d.restart_cont = { name: String(pf.name || ''), linked: String(c.linked),
        done_parts: c.done_parts.map(String).filter(function (id) { return !!partById(id); }),
        prev_patients: (Array.isArray(c.prev_patients) ? c.prev_patients.map(String) : []).concat(pu.map(function (k) { return String(G.units[k].patient || ''); })),
        prev_outs: (Array.isArray(c.prev_outs) ? c.prev_outs.map(String) : []).concat(pu.map(outKey)) };
      // 공개된 Part 를 모두 마쳤으면 잇지 않는다 (고를 Part 가 없어 시작할 수 없게 되지 않도록 — 새 검증, 모든 Part 를 고를 수 있음)
      var left = visibleParts().filter(function (p) { return d.restart_cont.done_parts.indexOf(p.id) < 0; });
      if (d.restart_cont.done_parts.length && left.length) d.done_parts = d.restart_cont.done_parts.slice(); else d.restart_cont = null;
    }
    // 링크의 Part 가 이미 마친 Part 이면(첫 Part 의 주소에서 이어서 하던 두 번째 Part) 링크 대신 이전 Part
    if (d.part && d.done_parts.indexOf(d.part) >= 0) d.part = '';
    if (!d.part && pf.part && partVisible(partById(String(pf.part))) && d.done_parts.indexOf(String(pf.part)) < 0) d.part = String(pf.part);
    // 마친 Part 가 있고 고를 수 있는 Part 가 하나만 남았으면 그것 (카드로 새로 시작한 마친 세션: Part A 완료 → Part B)
    if (!d.part && d.restart_cont) {
      var rest = visibleParts().filter(function (p) { return d.done_parts.indexOf(p.id) < 0; });
      if (rest.length === 1) d.part = rest[0].id;
    }
    return d;
  }
  // 처음부터 다시 한 두 번째 Part 의 시작 화면에서 이름을 바꾸면: 같은 이름 = 마친 Part '완료', 다른 이름(다른 선생님) = 모든 Part 를 고를 수 있음
  function syncRestartCont() {
    var c = draft.restart_cont;
    if (!c || S) return;
    var want = sameEvName(c.name, draft.name) ? c.done_parts : [];
    if (want.join('\u0001') === draft.done_parts.join('\u0001')) return;
    draft.done_parts = want.slice();
    if (draft.done_parts.indexOf(draft.part) >= 0) draft.part = '';
    var f = elMain.querySelector('.gc-parts-field');
    if (f) f.outerHTML = partPickerHTML();
  }
  // '하던 검증이 있습니다': 언제 시작한 어느 Part 를 어디까지 했는지 (검증자 이름은 보이지 않음 — 같은 기기의 다른 선생님일 수 있음)
  //   '판정 n건 완료' = 확정한 판정([다음]으로 넘겨 보냈거나 보낼 응답) — 화면에서 답만 고르고 넘기지 않은 판정은 세지 않는다
  //   (처음부터 다시 하면 그 답은 남지 않으므로). 다른 세트의 세션(세트가 바뀐 뒤)이면 단추 위에 '검증 방식이 바뀌었습니다' 한 줄 (결정 D2)
  function renderResumeAsk() {
    var p = partById(S.part), d = new Date(S.started_at || S.created_at || ''), c = counts(), doneN = itemsDone();
    var when = isNaN(d.getTime()) ? '' : t('gc.parked.date', { m: d.getMonth() + 1, d: d.getDate() });
    var part = esc(partLabel(p) || S.part || ''), line;
    if (isAKSess()) {
      var uNow = S.screen === 'final' ? nUnits() : (STEPS[resumeIdx()] || curStep()).u + 1;
      line = t((isAK8() ? 'gc.ak8.resume.' : 'gc.resume.') + (when ? 'lineAkHtml' : 'lineAkNdHtml'),
        { when: esc(when), part: part, p: esc(unitPatient(uNow - 1)), l: modelLetter(uNow - 1), u: uNow, n: nUnits(), done: doneN });
    } else line = t(when ? 'gc.resume.lineHtml' : 'gc.resume.lineNdHtml', { when: esc(when), part: part, done: doneN, total: c.total });
    var changed = oldSet(S);   // 세션 종류의 세트와 비교 (실제 세션을 미리 보기 링크로 열어도 활성 세트와 — LC-1)
    elMain.innerHTML =
      '<section class="card gc-resume" id="resumeAsk" aria-labelledby="resumeTitle">' +
        '<span class="eyebrow">' + esc(t('gc.resume.eyebrow')) + '</span>' +
        '<h1 class="gc-h1" id="resumeTitle">' + esc(t('gc.resume.title')) + '</h1>' +
        '<p class="lead gc-resume-line">' + line + '</p>' +
        (changed ? '<p class="notice info gc-resume-changed" id="resumeChanged">' + esc(t('gc.resume.changed')) + '</p>' : '') +
        '<div class="gc-resume-acts">' +
          '<button type="button" class="btn btn-primary btn-block" id="resumeBtn" data-act="resume">' +
            '<span class="gc-resume-bt">' + esc(t('gc.resume.btn')) + '</span><span class="gc-btn-sub">' + esc(resumeWhere()) + '</span></button>' +
          '<button type="button" class="btn btn-ghost btn-block" id="restartBtn" data-act="restart-fresh">' + esc(t('gc.resume.restart')) + '</button>' +
        '</div>' +
      '</section>';
    elDock.innerHTML = '';
  }
  // 세트 v9 (결과 SF-1): 이어서 할 단계 — 저장된 단계가 이미 마친 단계(고른 조합 · 다 답하고 확정한 판정)이고 첫 미완료 단계보다 앞이면
  //   (휴대폰의 뒤로 가기로 「이전」을 거듭하다 페이지를 떠남) 첫 미완료 단계. 그 밖 · 검토 중 · v1–v8 = 저장된 단계 그대로.
  //   확정 = 지금 답이 보낸 답과 같음(sent_sig — 「다음」 · 「이전」의 commitCurrent): 답만 고르고 넘기지 않았거나 「이전」으로 돌아가 고친 뒤
  //   떠난 판정은 그 판정에서 이어서 한다 (건너뛰면 그 답이 보내지지 않음 — 검토 결과 R9-3)
  function resumeIdx() {
    if (!S || S.screen !== 'eval' || !isAK9() || S.review || !STEPS.length) return S ? S.stepIdx : 0;
    var st = curStep(), td = firstTodo(-1);
    if (!st || td < 0 || td <= S.stepIdx) return S.stepIdx;
    var it = !st.c && st.i >= 0 ? unitItems(S.order[st.u])[st.i] : null, j = it && S.judgments[it.id];
    var done = st.c ? !!chosenCombo(st.u) : (!!it && jComplete(it, j) && j.sent_sig === jSig(it, j));
    return done ? td : S.stepIdx;
  }
  // 이어서 하면 어디부터인지: 마무리 화면 · (audit_check) 모델 B 조합 고르기 / 모델 B 판정 2 · 판정 7 · 조합 묶음 2 · 답변 2
  function resumeWhere() {
    if (S.screen === 'final') return t('gc.resume.at.final');
    var st = STEPS[resumeIdx()] || curStep();
    if (!st) return '';
    if (isAK8()) return (st.c || st.r) ? t('gc.ak8.resume.at.choice', { p: unitPatient(st.u), m: modelLetter(st.u) })
      : t('gc.ak8.resume.at.akItem', { p: unitPatient(st.u), m: modelLetter(st.u), k: akPos(st.u, st.i).k });
    if (isAKSess()) return st.c ? t('gc.resume.at.choice', { m: modelLetter(st.u) }) : t('gc.resume.at.akItem', { m: modelLetter(st.u), k: akPos(st.u, st.i).k });
    if (st.i >= 0) return t('gc.resume.at.item', { n: itemOrder(st.u, st.i) });
    if (st.g) return t('gc.resume.at.group', { g: groupList().indexOf(st.g) + 1 });
    return t('gc.resume.at.unit', { n: st.u + 1 });
  }
  // 「이어서 하기」(또는 묻지 않고 이어서: ?resume=1 · gc:resume_once) = 예전 부팅의 이어서 하기와 같음
  // keep: 앱이 스스로 다시 불러온 경우(다른 탭에서 이어받기 · 불러오기 재시도 · 예전 방식 이어서 — gc:resume_once)는 있던 단계 그대로.
  //   사람이 돌아와 「이어서 하기」(질문 화면 또는 첫 화면 배너의 ?resume=1)를 누른 경우에만 SF-1 (첫 미완료 단계부터)
  function resumeSession(auto, keep) {
    if (!S || staleTab || leaving) return;
    tick();   // 묻는 동안의 시간은 세지 않는다 (T.last 만 지금으로)
    var waitFlush = null;
    if (askResume) {
      // 묻는 동안 다른 탭(예: 뒤에 열려 있던 탭)이 이 세션을 더 진행했으면 그 상태로 이어서 한다 (이 탭이 이어받음 — 다른 탭은 멈춤).
      //   그 사이 지워졌거나 다른 세션으로 바뀌었으면 멈춘다
      var st0 = readStored();
      if (!st0 || st0.v !== 2 || st0.session_id !== S.session_id) { becomeStale(true); return; }
      if ((st0.rev || 0) > lastRev && st0.writer !== TAB_ID) {
        dropDelivered(st0, S.sent_ids || []);
        if (!st0.outbox) st0.outbox = [];
        mergeOutbox(st0, S.outbox);
        if (!st0.ui_langs) st0.ui_langs = [st0.ui_lang_start || 'ko'];
        waitFlush = flushRun;   // 묻는 동안 보내던 응답이 끝난 뒤에 새 상태의 보관함을 보낸다 (같은 응답을 두 번 보내지 않게)
        S = st0; lastRev = S.rev || 0;
        buildSteps();
      }
    }
    askResume = false;
    var ri = keep ? S.stepIdx : resumeIdx();   // 세트 v9: 마친 단계에서 떠났으면 첫 미완료 단계부터 (SF-1)
    if (ri !== S.stepIdx) {
      S.stepIdx = ri;
      if (S.switchRun != null && STEPS[ri].u !== S.switchRun) { S.switchRun = null; S.switchRunMax = null; }
    }
    S.metrics.resumes += 1;
    S.device.last_resume = deviceInfo();
    save();
    render();
    if (S && S.screen === 'eval' && curItem()) { var jc = jm(curItem()); jc.visits += 1; noteLang(jc); }
    if (S) { noteLang(S); save(); }
    if (!auto) { window.scrollTo(0, 0); focusTop(); }
    // 세트 v8: 다시 본 조합 고르기 화면(이미 고른 답변)으로 이어서 하면 조합 카드에서 시작 (enterStep 과 같은 규칙 — 리뷰 결과 R1-3;
    //   고르다 만 카드는 그대로 둔다: 다시 불러오기 전 마지막 누름)
    var stR = S && S.screen === 'eval' && isAK8() ? curStep() : null;
    if (stR && stR.c && chosenCombo(stR.u)) scrollToPicks();
    if (waitFlush) { var go = function () { flushing = false; flush(); }; waitFlush.then(go, go); } else flush();
  }
  // 「처음부터 다시 하기」: 확인 → 보내지 못한 응답은 따로 보관(gc:state:v2:unsent) → 이 기기의 진행 상태를 지움 → 시작 화면
  //   (보관된 세트의 세션이었거나 미리 보기 링크와 맞지 않으면 다시 불러와 그 세트로 — 보내던 응답이 끝난 뒤에). 다른 탭이 이 기기에
  //   다른 세션을 저장했거나 지웠으면 지우지 않고 이 탭을 멈춘다 (여러 탭 보호). 확인 창이 떠 있던 동안 다른 탭이 바꾼 저장소는 같은
  //   작업 안에서는 옛 값으로 읽힐 수 있으므로(Chromium) 확인 뒤의 확인·지우기는 다음 작업에서 한다
  var restarting = false;
  function restartFresh() {
    if (!S || !askResume || staleTab || restarting || leaving) return;
    var sameStored = function () {
      var st0 = readStored();
      if (!st0 || st0.v !== 2 || st0.session_id !== S.session_id) { becomeStale(true); return false; }
      // 묻는 동안 다른 탭이 이 세션을 마쳤으면(제출) 지우지 않고 그 상태(완료 화면)로 (결과 SF-2: 마친 Part 가 '처음부터 다시'로 대체되지 않게)
      if (st0.screen === 'done') { resumeSession(false); return false; }
      dropDelivered(S, st0.sent_ids);
      mergeOutbox(S, st0.outbox);   // 다른 탭이 이 세션에 더 쌓은 응답 (이미 보낸 것은 빼고)
      return true;
    };
    if (!sameStored()) return;
    if (!window.confirm(t('gc.confirm.restart'))) return;
    restarting = true;
    var sid = S.session_id;
    // 확인 창이 떠 있는 동안 다른 탭이 바꿨을 수 있음: 그 변경이 이 페이지에 도착한 뒤에 다시 읽어 확인 (afterDialog — 바로 읽으면
    //   옛 값이 보여 다른 탭이 새로 시작한 세션을 지울 수 있었다)
    afterDialog(function () {
      restarting = false;
      if (!S || S.session_id !== sid || !askResume || staleTab || leaving) return;
      if (!sameStored()) return;
      restartNowFresh();
    });
  }
  function restartNowFresh() {
    var old = S, c1 = readStored();
    if (c1 && c1.v === 2 && c1.session_id === old.session_id && c1.screen === 'done') { resumeSession(false); return; }   // SF-2 (마친 세션은 지우지 않음)
    if (!dropSession(old)) {
      var c0 = readStored();
      if (!c0 || c0.session_id !== old.session_id) becomeStale(true); else toast(t('gc.err.restart'), 5000);
      return;
    }
    noteRestart(old);
    if (CARD_ASK) { CARD_ASK = false; cardRestartRest(); }   // 카드로 연 페이지: 예전 카드와 같이 빈 시작 화면 (gc-v11.7)
    var reload = setOf(G, DATA) !== ACTIVE_SET || (PREVIEW_SET && PREVIEW_SET !== setOf(G, DATA));
    if (reload) { leaveAfterFlush(function () { location.reload(); }); return; }
    askResume = false;
    var inFlight = flushRun;   // 지운 세션의 응답을 보내는 중이었으면 그것이 끝난 뒤에 보관함을 보낸다 (같은 응답을 두 번 보내지 않게)
    S = null; STEPS = []; ORD = {}; flushing = false; lastRev = 0;
    draft = restartDraft();
    T.last = performance.now();
    render();
    window.scrollTo(0, 0);
    focusTop();
    if (inFlight) inFlight.then(flushUnsent, flushUnsent); else flushUnsent();
  }

  function updateTopbar() {
    var label = '', pct = 0, showPatient = false, html = '';
    if (staleTab || askResume) { label = ''; }   // 하던 검증을 묻는 화면: 진행 표시 없음
    else if (S && S.screen === 'eval' && S.order && isAKSess()) {
      // audit_check: '모델 B · 2/4 · 조합 고르기' · '모델 B · 2/4 · 판정 3/5' — 모델은 화면(알약 · 버튼)과 같은 글자로 (결정 D3).
      //   판정 수는 조합을 고른 뒤에야 정해지므로 진행 막대 = 모델 단위. 아주 좁은 영어 화면은 '2/4 · '만 숨긴다 (styles.css .tp-unit)
      var sa = curStep(), pa = (sa.c || sa.r) ? null : akPos(sa.u, sa.i);
      //   세트 v8: '모델 A · P051 · 1/4 · …' (두 환자의 같은 모델 = 같은 글자; 좁은 영어 화면은 환자도 숨김 — gc.css .tp-pt)
      html = '<span class="tp-model">' + esc(t('gc.ak.topModel', { l: modelLetter(sa.u) })) + ' · </span>' +
        (isAK8() && !isMod() ? '<span class="tp-pt">' + esc(unitPatient(sa.u)) + ' · </span>' : '') +   // 세트 v11: 환자는 알약 · 아래 막대에 있어 생략
        '<span class="tp-unit">' + esc((sa.u + 1) + '/' + nUnits()) + ' · </span>' +
        esc((sa.c || sa.r) ? t(sa.r ? 'gc.mod.topRec' : 'gc.ak.topChoice') : isMod() ? t('gc.mod.topItem', { c: curItem().combo, k: pa.k, n: pa.n }) : t('gc.ak.topItem', { k: pa.k, n: pa.n }));
      pct = (sa.u + (pa ? pa.k / (pa.n + 1) : 0)) / nUnits() * 100;
      showPatient = true;
    }
    else if (S && S.screen === 'eval' && S.order) {
      var st = curStep();
      // '답변 1/2 · 판정 3/18' — 아주 좁은 화면(영어)에서는 앞의 '답변 1/2 · ' 를 숨긴다 (styles.css .tp-unit)
      var glt = st.g ? groupList() : null;
      html = '<span class="tp-unit">' + esc(glt ? t('gc.top.grp', { g: glt.indexOf(st.g) + 1, n: glt.length }) : t('gc.top.unit', { u: st.u + 1, n: nUnits() })) + ' · </span>' +
        esc(st.i >= 0 ? t('gc.top.item', { k: itemOrder(st.u, st.i), total: totalItems() }) : t('gc.top.start'));
      pct = S.stepIdx / STEPS.length * 100;
      showPatient = true;
    } else if (S && S.screen === 'final') { label = t('gc.top.final'); pct = 100; }
    else if (S && S.screen === 'done') { label = t('gc.top.done'); pct = 100; }
    $('topbar').classList.toggle('in-case', !!(S && S.screen === 'eval' && !askResume && !staleTab));
    // 세트 v8: 진행 표시가 길어(환자 번호) 좁은 휴대폰에서는 '1/4 · ' 를 숨기고 [환자 정보] 버튼은 한 줄로 (gc.css .tp-unit)
    $('topbar').classList.toggle('ak8', isAK8());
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
    var g = staleGone ? 'gc.stale.gone' : 'gc.stale.';   // 세션이 지워졌거나 바뀜: '지난 화면' · 지금 상태 열기
    elMain.innerHTML =
      '<section class="card" id="staleCard"><span class="eyebrow">' + esc(t(g + (staleGone ? 'Eyebrow' : 'eyebrow'))) + '</span>' +
        '<h1 class="gc-h1" style="margin-top:6px">' + esc(t(g + (staleGone ? 'Title' : 'title'))) + '</h1>' +
        '<p class="lead" style="margin-top:8px">' + esc(t(g + (staleGone ? 'Lead' : 'lead'))) + '</p>' +
        '<button type="button" class="btn btn-primary" data-act="takeover" style="margin-top:14px">' + esc(t(g + (staleGone ? 'Btn' : 'btn'))) + '</button></section>';
    elDock.innerHTML = '';
  }

  function render() {
    if (leaving) return;   // 새 검증으로 이동 · 다시 불러오기 직전 (보내던 응답을 기다리는 동안)
    var testMode = (S ? S.is_test : (URL_TEST || !CFG.ENDPOINT));
    elTestBanner.hidden = !testMode;
    var preview = S ? !!S.preview : !!PREVIEW_SET;
    elTestBanner.textContent = t(preview ? 'gc.banner.preview' : !CFG.ENDPOINT ? 'gc.banner.noEndpoint' : 'gc.banner.test');

    if (SET_LOAD_FAILED) renderLoadFail();
    else if (staleTab) renderStale();
    else if (S && askResume) renderResumeAsk();
    else if (!S) { if (WAIT_START) renderWaitStart(); else if (draft.eligible === 'no') renderBlocked(); else renderIntro(); }
    else if (S.screen === 'starting') renderStarting();
    else if (S.screen === 'eval') {
      var cs = curStep(), ci = curItem();
      if (cs && cs.c) renderChoiceMain();   // audit_check: 모델의 조합 고르기
      else if (cs && cs.r) renderRecordMain();   // 세트 v11: 환자 기록 (그 환자의 첫 답변)
      else if (ci) { if (isAKItem(ci)) renderAkItemMain(); else renderItemMain(); }
      else if (cs.g) renderGroupMain(); else renderUnitMain();
      renderDock();
    }
    else if (S.screen === 'final') renderFinal();
    else if (S.screen === 'done') renderDone();
    elLayout.classList.toggle('no-dock', !elDock.innerHTML);
    updateTopbar();
    updateDockSize();
    histGuard();   // 세트 v8: 검증 화면이면 뒤로 가기용 기록 (리뷰 A1)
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
    if (S || !partVisible(partById(id)) || draft.done_parts.indexOf(id) >= 0) return;
    draft.part = id;
    Array.prototype.forEach.call(elMain.querySelectorAll('[data-part]'), function (x) {
      x.setAttribute('aria-pressed', String(!x.disabled && x.getAttribute('data-part') === id));
    });
    var how = $('partHow');
    if (how) { how.innerHTML = partHowHTML(partById(id)); how.hidden = !how.innerHTML; }
    saveDraft();
  }
  function trackOpen(kind) {
    if (!onItem()) return;
    var j = jm(curItem());
    if (!j.opened[kind]) { j.opened[kind] = true; saveSoon(); }
  }

  // 화면을 바꾸는 단추(「이어서 하기」 · 「Part B 이어서 검증하기」)를 빠르게 두 번 누름(휴대폰의 연속 탭): 두 번째 탭이 새 화면의 같은
  //   자리(근거 표시 · 조합 카드 · 처방 자세히 등)를 누르지 않도록, 그 단추가 있던 자리를 NAV_LOCK_MS 동안 누르는 것은 무시한다 (결과 VR2 —
  //   판정의 근거 창이 열리고 '열어 본 근거'로 기록되었다). 키보드(Enter · Space)로 누른 것(detail 0)은 그대로
  var ghostTap = null;
  function guardGhostTap(b, e) {
    if (!e || !e.detail) return;
    var r = b.getBoundingClientRect();
    ghostTap = { until: performance.now() + NAV_LOCK_MS, l: r.left - 12, r: r.right + 12, t: r.top - 12, b: r.bottom + 12 };
  }
  document.addEventListener('click', function (e) {
    var g = ghostTap;
    if (!g) return;
    if (performance.now() > g.until) { ghostTap = null; return; }
    if (!e.detail || e.clientX < g.l || e.clientX > g.r || e.clientY < g.t || e.clientY > g.b) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  elMain.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || !elMain.contains(b) || b.disabled) return;
    // 이 탭에서 계속하기 · 다시 시도: 다시 불러온 뒤 '하던 검증이 있습니다'를 또 묻지 않는다 (그 세션을 이어서)
    if (b.getAttribute('data-act') === 'takeover') { markResumeOnce(); location.reload(); return; }
    if (staleTab) return;
    if (askResume) {   // '하던 검증이 있습니다' 화면: 이어서 하기 / 처음부터 다시 하기만
      var ra = b.getAttribute('data-act');
      if (ra === 'resume') { guardGhostTap(b, e); resumeSession(false); }
      else if (ra === 'restart-fresh') restartFresh();
      return;
    }
    if (b.hasAttribute('data-elig')) { setElig(b.getAttribute('data-elig')); return; }
    if (b.hasAttribute('data-part')) { setPart(b.getAttribute('data-part')); return; }
    if (b.getAttribute('role') === 'radio' && b.parentNode.hasAttribute('data-field')) { pickSeg(b); return; }
    if (b.hasAttribute('data-edit')) { editFromFinal(Number(b.getAttribute('data-edit'))); return; }
    if (b.hasAttribute('data-next-part')) { guardGhostTap(b, e); restart(b.getAttribute('data-next-part')); return; }
    if (b.hasAttribute('data-method-part')) { startNewMethod(b.getAttribute('data-method-part')); return; }
    if (b.hasAttribute('data-q1')) { setQ1(b.getAttribute('data-q1') === '1'); return; }
    if (b.hasAttribute('data-q1v')) { setQ1Verdict(b.getAttribute('data-q1v')); return; }
    if (b.hasAttribute('data-q1r')) { toggleReason(1, b.getAttribute('data-q1r')); return; }
    if (b.hasAttribute('data-q2')) { setQA(1, b.getAttribute('data-q2') === '1'); return; }
    if (b.hasAttribute('data-q2r')) { toggleReason(2, b.getAttribute('data-q2r')); return; }
    if (b.hasAttribute('data-q3')) { setQA(2, b.getAttribute('data-q3') === '1'); return; }
    if (b.hasAttribute('data-q3r')) { toggleReason(3, b.getAttribute('data-q3r')); return; }
    if (b.hasAttribute('data-akt')) { akToggle(b.getAttribute('data-akt')); return; }   // audit_check 근거 토글
    if (b.hasAttribute('data-akgo')) { akGo(b.getAttribute('data-akgo')); return; }
    if (b.hasAttribute('data-ref')) { openRef(Number(b.getAttribute('data-ref'))); return; }
    if (b.hasAttribute('data-rcv')) { setRcVerdict(b.getAttribute('data-rcv')); return; }
    if (b.hasAttribute('data-pref')) { setPref(b.getAttribute('data-pref')); return; }
    if (b.hasAttribute('data-prefr')) { togglePrefReason(b.getAttribute('data-prefr')); return; }
    // audit_check(세트 v7~): 조합 카드 (판정 화면의 질문 1 · 2 는 위의 두 질문 문항 처리)
    if (b.hasAttribute('data-pick')) { if (isMod()) modPick(Number(b.getAttribute('data-pick'))); else setPick(Number(b.getAttribute('data-pick'))); return; }
    var act = b.getAttribute('data-act');
    if (act === 'start') startSession();
    else if (act === 'elig-back') { draft.eligible = ''; render(); window.scrollTo(0, 0); var eb = elMain.querySelector('[data-elig="yes"]'); if (eb) eb.focus(); }
    else if (act === 'patient') openDrawer();
    else if (act === 'fullans') openFull();   // 세트 v8: 「전체 답변 보기」 팝업
    else if (act === 'rubric') openRub();   // 세트 v9: 「채점 기준 전체」 팝업
    else if (act === 'crit') {
      ui.critOpen = !ui.critOpen;
      var gcc = $('gcCrit');
      if (gcc) gcc.classList.toggle('open', ui.critOpen);
      b.textContent = t(ui.critOpen ? 'gc.elem.less' : 'gc.elem.more');
      b.setAttribute('aria-expanded', String(ui.critOpen));
      if (ui.critOpen) trackOpen('criterion');
    }
    else if (act === 'submit') goNext();
    else if (act === 'retry') flush();
    else if (act === 'download') downloadJSON();
    else if (act === 'new') restart(null);
    else if (act === 'unpark') unpark(b.getAttribute('data-key'));
  });
  elMain.addEventListener('keydown', function (e) {
    var pb = e.target.closest && e.target.closest('[data-pick]');
    if (pb) {   // 조합 카드: 화살표 = 다음/이전 카드로 포커스만 (고르기는 Enter·Space)
      var dd = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 0;
      var cards = Array.prototype.slice.call(elMain.querySelectorAll('[data-pick]:not([disabled])'));
      if (!dd || cards.length < 2) return;
      e.preventDefault();
      var nx = cards[(cards.indexOf(pb) + dd + cards.length) % cards.length];
      try { nx.focus(); } catch (_) {}
      return;
    }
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
    if (t.id === 'evName') { draft.name = t.value; saveDraft(); syncRestartCont(); }
    else if (t.hasAttribute('data-field-text') && !S) { draft.fields[t.getAttribute('data-field-text')] = t.value; saveDraft(); }
    else if (t.hasAttribute('data-other') && onItem()) {   // '기타' 내용: 저장만 (질문 칸은 다시 그리지 않음 — 입력 중 포커스 유지)
      var qa = t.getAttribute('data-other'), it = curItem(), jj = jm(it);
      if (qa === 'P') {   // 사전 검증: '어느 쪽이 더 낫습니까?'의 기타
        if (!hasPref(it)) return;
        jj.pref_other = t.value;
      } else {
        var q = Number(qa) || 1;
        if (q > nAudItem(it) + 1) return;
        jj[q === 1 ? 'r_other' : AK(q - 1, 'other')] = t.value;
      }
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
    if (!d || d.tagName !== 'DETAILS') return;
    if (d.hasAttribute('data-akm')) ui.akMore[d.getAttribute('data-akm')] = d.open;   // audit_check 근거 패널 안의 「전체」
    if (!d.open) return;
    if (d.hasAttribute('data-rx')) { noteRxOpen(Number(d.getAttribute('data-rx'))); return; }   // 조합 고르기: 「처방 자세히」를 연 조합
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
    if (refDlgOpen()) {
      if (fullOpen && onItem()) fillFull(); else if (rubOpen && onItem()) fillRub();
      else if (!fullOpen && !rubOpen && REFS[refOpen]) fillRef(REFS[refOpen]); else closeRef();
    }
    paintChrome();
    window.scrollTo(0, y);
    if (focusSel) { var f = elDock.querySelector(focusSel); if (f) try { f.focus({ preventScroll: true }); } catch (_) {} }
    if (S && !askResume) {   // 하던 검증을 묻는 동안에는 세션에 남기지 않는다
      S.ui_lang_switches = (S.ui_lang_switches || 0) + 1;
      noteLang(S);
      if (S.screen === 'eval' && curItem()) noteLang(jm(curItem()));
      save();
    }
  }
  window.addEventListener('t2d:lang', onLang);

  // expose minimal hooks for QA (no PII beyond what the page shows)
  window.__GC_APP__ = { version: CFG.APP_VERSION, state: function () { return S; }, steps: function () { return STEPS; }, lang: uiLang,
    asking: function () { return askResume; } };

  // ---------------------------------------------------------------------------
  // Boot
  //  1) 언어 런타임·사전이 없으면(이전 HTML 이 캐시된 경우 등) 먼저 불러온다.
  //  2) 저장된 진행 상태(없으면 이어서 하기 초안)의 케이스 세트(set_id, 없으면 v1)가 활성 세트와 다르면
  //     data/sets/<id>/gc_items.js · ../data/sets/<id>/cases.js · design.js 를 불러와 그 세트로 이어서 진행한다
  //     (불러오지 못하면 두 번 더 시도한 뒤 '다시 시도' 화면 — 저장된 상태는 그대로; 미리 보기만이면 활성 세트로).
  //     보통은 둘 다 필요 없어 바로(동기) 시작한다.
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
      // 순서 배정 도중 멈춘 첫 검증('starting', 보관할 것 없음)은 세션이 아니다 → 그 세트를 불러오지 않는다 (load() 가 지움)
      if (s && s.v === 2 && !(s.screen === 'starting' && nothingToKeep(s))) return String(s.set_id || 'v1');
      var d = pageDraft();
      if (d && d.linked && !archivedDraft(d) && !!d.preview === !!PREVIEW_SET) return String(d.set_id || 'v1');
    } catch (_) {}
    return null;
  }
  // 실제 링크에서 이전 세트의 '다른 Part 이어서 하기' 초안: 그 세트로 이어서 하지 않는다 (결정 D6 — retireArchived 가 정리하고,
  //   정리하지 못했으면 그대로 두되 쓰지 않음 → 활성 세트의 시작 화면). 미리 보기 링크는 실제 초안을 건드리지 않는다 (예전과 같음)
  function archivedDraft(d) {
    return !PREVIEW_SET && !!d && !!d.linked && !d.preview && String(d.set_id || 'v1') !== ACTIVE_SET;
  }
  // ---- 이전 세트의 이어서 하기 (결정 D6): 세트가 바뀐 뒤(예: v6 → v7) 실제 링크(/gc/ · ?part= · ?resume=1 · ?restart=1 · 첫 화면)로 열면 ----
  //   ① 순서 배정 도중 멈춘 이전 세트의 시작('starting')은 먼저 초안으로 (settleStarting — 보관할 것이 없으면 지우기만)
  //   ② 이전 세트의 '다른 Part 이어서 하기' 초안: 앞 Part 에서 못 보낸 응답(pending)은 보관함(gc:state:v2:unsent)으로 옮기고(지우지 않음 —
  //      flushUnsent 가 한 번 보냄), 초안은 지운다. 이름·검증자 정보·검증자 id 는 이 기기의 기록(pf.changed, restart_of 없음)으로 넘겨
  //      활성 세트의 시작 화면을 미리 채우고 '검증 방식이 바뀌었습니다'를 보인다 (참여 자격·동의는 다시; 링크의 Part 만 미리 고름;
  //      앞 세션과 잇지 않음 — SessionOrdinal 1). 옮기지 못하면 아무것도 바꾸지 않는다 (archivedDraft 가 그 초안을 쓰지 않게 함)
  //   미리 보기 링크는 실제 초안을 건드리지 않는다. 활성 세트의 초안은 예전과 같다.
  function retireArchived() {
    if (PREVIEW_SET) return;
    try {
      var s = readStored();
      if (s && s.v === 2 && s.screen === 'starting' && !s.preview && String(s.set_id || 'v1') !== ACTIVE_SET) settleStarting(s);
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!archivedDraft(d)) return;
      var sent = sentSet();
      var ob = (d.pending || []).filter(function (x) { return x && typeof x === 'object' && x.msg_id && !sent[x.msg_id]; });
      if (CFG.ENDPOINT && ob.length && !writeUnsent(mergeUnsent(readUnsent(), ob))) return;
      localStorage.removeItem(DRAFT_KEY);
      writeRestartRec(false, { of: '', ev: String(d.evaluator_id || ''),
        pf: { name: String(d.name || ''), fields: d.fields && typeof d.fields === 'object' ? d.fields : {}, part: '', set_id: String(d.set_id || 'v1'), changed: true } });
    } catch (_) {}
  }
  // 보관할 것이 없는 상태: 순서 배정 전에 멈춘 첫 검증('starting', 이어서 하기 아님 — 보낼 응답 없음) · 마쳤고 보낼 응답이 없는 세션
  function nothingToKeep(s) {
    var unsent = (s.outbox || []).length;
    return (s.screen === 'starting' && !s.linked_session_id && !unsent) || (s.screen === 'done' && !unsent);
  }
  // 순서 배정('starting', 서버 응답을 기다리는 몇 초) 도중 창이 닫힌 상태: 세션은 시작되지 않았으므로 지운다. 다음 Part 이어서 하기였으면
  // 그 초안(검증자 정보·동의·앞 Part 에서 못 보낸 응답)을 되살려 이어서 하기 시작 화면부터 다시 (예전에는 상태만 지워 못 보낸 응답과
  // 이어서 하기 정보가 사라졌다). 첫 검증은 보낼 응답이 없으므로 지우기만 → 시작 화면부터. load() 에서 (세트 확인보다 먼저)
  function settleStarting(s) {
    try {
      if (!nothingToKeep(s)) {
        var ev = s.evaluator || {}, c = s.consent || {};
        var d = {
          eligible: 'yes', name: String(ev.name || ''), fields: ev.fields || {}, part: s.part || '',
          consent: true, consent_at: c.at || null, consent_inherited: !!c.inherited,
          linked: s.linked_session_id || s.session_id, done_parts: s.done_parts || [], evaluator_id: s.evaluator_id || null,
          prev_patients: s.prev_patients || [], prev_outs: s.prev_outs || [], pending: s.outbox || [],
          set_id: String(s.set_id || 'v1')
        };
        if (s.preview) d.preview = true;
        writeDraftSlot(d);   // 그 종류의 자리에 (실제 초안 위에 미리 보기 초안을 쓰지 않음 — 결과 N3). 실패하면 아래는 실행되지 않음 (상태를 지우지 않는다)
      }
      localStorage.removeItem(STORE_KEY);
    } catch (_) {}
  }
  // ---- 이전 세트의 세션 보관: 세트가 바뀐 뒤(예: v3 → v6) 링크가 활성 세트의 다른 검증을 고른 경우 ----
  // 이 기기에 이전 세트의 세션이 남아 있는데 링크가 활성 세트의 다른 Part 를 고르면(?part=RC 등), 그 세션을 지우지 않고
  // 'gc:parked:v2:<세션 id>' 로 옮겨 두고 링크의 검증을 시작한다 → 시작 화면의 '이전 검증 이어서 하기'로 되돌릴 수 있다
  // (보내지 못한 응답도 그 상태 안에 그대로 남아, 되돌리면 전송됨). 마쳤고 보낼 응답이 없는 세션은 보관할 것이 없어 지운다.
  // Part 가 없는 링크(/gc/)나 그 세션과 같은 Part 를 고른 링크는 이전처럼 그 세션을 이어서 한다. 활성 세트의 세션은 건드리지 않는다.
  var PARK_PREFIX = 'gc:parked:v2:';
  function parkForLink() {
    if (!URL_PART || PREVIEW_SET) return;
    var raw = null, s = null;
    try { raw = localStorage.getItem(STORE_KEY); s = raw ? JSON.parse(raw) : null; } catch (_) { return; }
    if (s && s.v === 2) {
      if (String(s.set_id || 'v1') === ACTIVE_SET) return;
      var finished = nothingToKeep(s);
      if (!finished && s.part === URL_PART) return;
      // 마친 세션(done)은 보내지 못한 응답이 있어도 보관하지 않는다 — 그 응답은 아래에서 보관함으로 옮기고 세션은 지운다 (결정 D1 과 같음).
      //   예전에는 보관해 두어 그 세션을 되살릴 때까지 응답이 보내지지 않았고, 시작 화면은 마친 Part 를 「이전 검증 이어서 하기」로 보였다
      //   (v8 전환 검토)
      var keep = !finished && s.screen !== 'done';
      try {
        // 보내지 못한 응답은 먼저 이 기기의 보관함(gc:state:v2:unsent — flushUnsent 가 부팅 · 온라인 · 30초마다 보냄)으로 복사한다 (v8 전환
        //   검토: 보관한 세션의 보관함은 아무도 보내지 않았다). 보관하는 세션의 보관함은 그대로 둔다 — 되살리면 flush 가 이미 보낸 것(보낸 기록
        //   gc:state:v2:sent)은 건너뛴다. 복사하지 못하면 아무것도 바꾸지 않는다
        var sent0 = sentSet(s.sent_ids || []);
        var ob0 = mergeUnsent([], s.outbox || []).filter(function (x) { return !sent0[x.msg_id]; });
        if (online(s) && ob0.length && !writeUnsent(mergeUnsent(readUnsent(), ob0))) return;
        if (keep) localStorage.setItem(PARK_PREFIX + String(s.session_id || 'unknown'), raw);   // 실패하면 아래는 실행되지 않음
        localStorage.removeItem(STORE_KEY);
        if (keep) ENTRY.parked_of = String(s.session_id || '');   // 새 세션의 entry (GC_Raw 에만 남음)
        // 마친 이전 세트의 세션(지움): 마친 화면에서 새 방식을 고른 것과 같이 이름·검증자 정보·검증자 id 를 넘긴다 (결정 D1)
        else if (s.screen === 'done' && !s.preview) {
          var ev0 = s.evaluator || {};
          writeRestartRec(false, { of: '', ev: String(s.evaluator_id || ''),
            pf: { name: String(ev0.name || ''), fields: ev0.fields || {}, part: '', set_id: String(s.set_id || 'v1'), changed: true } });
        }
      } catch (_) {}
    }
    // 세션 없이 이전 세트의 '다른 Part 이어서 하기' 초안만 있던 경우는 retireArchived 가 먼저 정리한다 (못 보낸 응답은 보관함으로 —
    //   예전에는 여기서 초안과 함께 지웠다)
  }
  function parkedSessions() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf(PARK_PREFIX) !== 0) continue;
        var s = JSON.parse(localStorage.getItem(k) || 'null');
        if (s && s.v === 2) out.push({ key: k, part: String(s.part || ''), at: String(s.created_at || ''), set: String(s.set_id || 'v1') });
      }
    } catch (_) {}
    return out.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });   // 최근 것 먼저
  }
  // 시작 화면(세션 전)에만: 보관된 이전 검증 알림 + 되돌리기. 검증자 이름은 보이지 않는다 (같은 기기의 다른 선생님일 수 있음)
  function parkedHTML() {
    if (S) return '';
    var ps = parkedSessions();
    if (!ps.length) return '';
    var p = ps[0], d = new Date(p.at);
    var when = isNaN(d.getTime()) ? '' : t('gc.parked.started', { when: t('gc.parked.date', { m: d.getMonth() + 1, d: d.getDate() }) });
    // 이 페이지와 다른 세트(예전 방식)의 세션이면 '예전 방식 Part A' — 이번 세트의 'Part A' 와 헷갈리지 않게
    var pl = /^[A-Z]$/.test(p.part) ? (p.set !== kindSet(false) ? t('gc.parked.oldPart', { p: p.part }) : 'Part ' + p.part) : '';   // 보관된 세션은 실제 세션
    var what = [when, pl].filter(Boolean).join(' · ');
    return '<div class="notice info gc-parked" id="parkedCard"><p>' + esc(t('gc.parked.text', { what: what ? t('gc.parked.what', { x: what }) : '' })) + '</p>' +
      '<button type="button" class="btn btn-ghost" data-act="unpark" data-key="' + esc(p.key) + '">' + esc(t('gc.parked.btn')) + '</button></div>';
  }
  // 새 방식의 검증을 처음부터 (결정 D1 · D6 — 이전 세트의 세션을 마친 화면에서 고름 · 이전 세트의 이어서 하기 초안 · 이전 세트의 세션을
  //   처음부터 다시 함): 시작 화면에 '검증 방식이 바뀌었습니다' (이름·검증자 정보는 미리 채움, 참여 자격·동의는 다시)
  function changedHTML() {
    return (!S && !draft.linked && draft.method_changed) ? '<p class="notice info gc-changed-note" id="changedNote">' + esc(t('gc.intro.changed')) + '</p>' : '';
  }
  function unpark(key) {
    if (S || !key || key.indexOf(PARK_PREFIX) !== 0) return;
    var raw = null;
    try { raw = localStorage.getItem(key); } catch (_) {}
    if (!raw) { render(); return; }
    try {
      // 이 시작 화면을 연 뒤 다른 탭(창)이 이 기기에 세션을 저장했으면 덮어쓰지 않는다: 그 세션도 보관(미리 보기 세션은 미리 보기 자리로)
      var curRaw = localStorage.getItem(STORE_KEY), cur = curRaw ? JSON.parse(curRaw) : null;
      if (cur && cur.v === 2 && !nothingToKeep(cur)) {
        if (cur.preview) localStorage.setItem(PREVIEW_STATE_KEY, curRaw);
        else if (PARK_PREFIX + String(cur.session_id || 'unknown') !== key) localStorage.setItem(PARK_PREFIX + String(cur.session_id || 'unknown'), curRaw);
      }
      localStorage.setItem(STORE_KEY, raw); localStorage.removeItem(key);
    } catch (_) { return; }
    try { ssSet(RESUME_ONCE_SS, String((JSON.parse(raw) || {}).session_id || '')); } catch (_) {}   // 되돌린 세션은 묻지 않고 이어서
    // 링크의 Part 를 떼고 다시 연다 → 저장된 세션의 세트를 불러와 이어서 진행 (Part 가 남아 있으면 다시 보관되므로)
    var q = new URLSearchParams(location.search);
    ['part', 'reset', 'preview'].forEach(function (k) { q.delete(k); });
    location.replace(location.pathname + (q.toString() ? '?' + q.toString() : ''));
  }
  // 저장된 진행 상태(또는 이어서 하기 초안)의 세트 자료를 끝내 불러오지 못하면(네트워크 끊김 등) 그 세션을 활성 세트의 자료로 열지
  // 않는다 (다른 세트의 판정이 그 세션의 응답으로 섞이지 않게): 저장된 상태는 그대로 두고 '다시 시도' 화면만 보인다 (SET_LOAD_FAILED).
  var SET_LOAD_FAILED = '';
  var SET_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
  // 미리 보기 세션(?preview=, 서버로 아무것도 보내지 않음)은 미리 보기 링크로만 이어서 한다. 미리 보기가 아닌 링크(실제 검증 링크·QR·
  // /gc/)로 열면 그 세션(또는 그 세션이 남긴 '다른 Part 이어서 하기' 초안)을 PREVIEW_STATE_KEY / PREVIEW_DRAFT_KEY 로 옮겨 두고 실제
  // 검증을 시작한다 — 같은 기기에서 미리 보기를 해 본 검증자가 실제 링크로 연 검증이 미리 보기 세션으로 이어져 응답이 서버로 가지 않는
  // 일을 막는다. 미리 보기 링크로 다시 열었을 때 진행 중인 세션·초안이 없으면 옮겨 둔 것을 되돌린다. 실제 세션은 미리 보기 링크로
  // 열어도 그대로 이어서 하고 전송한다 (online()). parkForLink·savedSetId 보다 먼저 (미리 보기 세션은 보관(park)하지 않고, 그 세트를
  // 불러오지도 않음).
  function separatePreview() {
    try {
      var raw = localStorage.getItem(STORE_KEY), s = raw ? JSON.parse(raw) : null;
      var rawD = localStorage.getItem(DRAFT_KEY), d = rawD ? JSON.parse(rawD) : null;
      if (!PREVIEW_SET) {
        if (s && s.v === 2 && s.preview) { localStorage.setItem(PREVIEW_STATE_KEY, raw); localStorage.removeItem(STORE_KEY); }
        if (d && d.linked && d.preview) { localStorage.setItem(PREVIEW_DRAFT_KEY, rawD); localStorage.removeItem(DRAFT_KEY); }
        return;
      }
      // 미리 보기 링크: 진행 중인 세션도 미리 보기 초안도 없으면 옮겨 둔 미리 보기 세션을 되돌린다 (자리의 실제 초안은 막지 않음 — 이
      //   페이지는 그 초안을 쓰지 않는다). 옮겨 둔 미리 보기 초안은 자리가 비어 있을 때만 자리로 (실제 초안이 있으면 옮겨 둔 자리에서
      //   그대로 씀 — pageDraftAt · writeDraftSlot, 결과 N3)
      if (raw || (d && d.linked && d.preview)) return;
      var ps = localStorage.getItem(PREVIEW_STATE_KEY), pd = localStorage.getItem(PREVIEW_DRAFT_KEY);
      if (ps) { localStorage.setItem(STORE_KEY, ps); localStorage.removeItem(PREVIEW_STATE_KEY); }
      else if (pd && !rawD) { localStorage.setItem(DRAFT_KEY, pd); localStorage.removeItem(PREVIEW_DRAFT_KEY); }
    } catch (_) {}
  }
  // ?restart=1 (첫 화면의 가이드라인 부합도 검증 카드 · 배너의 「처음부터 다시」) = 완전 초기화 (PI 2026-12-06: 「이어서 하기를 누르는 게
  //   아니면 … 새로 누르면 무조건 다 초기화되어서 새로 시작」; 마친 검증도 「완전 초기화」 — 'Part A 완료'·연결을 남기지 않음): 묻지 않고
  //   확인 창도 없이 — 세트를 불러오기 전에(보관된 세트의 세션도). 이 링크의 종류(실제 / 미리 보기)의 것만: 미리 보기 링크로 실제 세션을
  //   조용히 지우지 않는다(그 세션은 '하던 검증이 있습니다'로 묻는다; 실제 링크의 미리 보기 세션·초안은 separatePreview 가 이미 옮겨 둠).
  //   · 진행 중인 세션(eval/final) · 마친 세션(done) · 다음 Part 이어서 하기 초안 · 멈춘 다음 Part 시작 · (실제 링크) 보관된 이전 방식의
  //     세션(gc:parked:v2:*): 보내지 못한 응답은 보관함(gc:state:v2:unsent)으로 옮기고(지우지 않음 — flushUnsent 가 한 번씩 보냄) 모두 지운다.
  //   · 시작 화면은 빈 화면: 이름·검증자 정보·Part 를 미리 채우지 않고, 마친 Part 를 '완료'로 두지 않으며, 앞 세션에 잇지 않고, '검증 방식이
  //     바뀌었습니다'도 보이지 않는다 (참여 자격·동의는 물론 다시). 이 기기의 기록(blankRestartRec)에는 화면에 쓰지 않는 분석 연결만 남는다:
  //     진행 중이던 세션의 id (→ 다음 세션의 restart_of = 대체; 마친 세션은 대체가 아니므로 없음)와 같은 이름일 때 다시 쓰는 검증자 id.
  //   · 다른 창이 지금 시작하고 있는 'starting'(startingElsewhere)은 건드리지 않는다: load() 가 그 시작을 기다린 뒤 '하던 검증이 있습니다'
  //     (그 창의 세션을 멈추게 하거나 서버에 시작만 한 세션을 남기지 않게 — 결과 W3)
  //   · 정리했다는 안내(토스트)는 띄우지 않는다 (PI 2026-12-06: 안심시키는 설명 없이 시작 화면만)
  // 다른 창이 지금 시작하는 중이라 아무것도 정리하지 않고 기다리는 카드 링크: 기다림 뒤 다시 불러올 때 처음부터 다시 정리한다 (gc:restart_once)
  var RESTART_PENDING = false;
  // 카드 링크(?restart=1)로 열었는데 진행 중인 세션(eval/final)이 있어 지우지 않고 먼저 묻는 중 (site gc-v11.7, PI 2026-12-22 「신규
  //   시작하겠습니까? 아니면 이어서 하겠습니까를 항상 … 묻는」): boot 가 '하던 검증이 있습니다'(askResume)를 띄운다. 「이어서 하기」 = 그대로
  //   이어서 (아무것도 정리하지 않음). 「처음부터 다시 하기」(확인) = 예전 카드와 같은 결과 — 세션을 지우고(restart_of) 초안 · 보관된
  //   세션도 정리한 뒤 빈 시작 화면 (restartNowFresh → cardRestartRest)
  var CARD_ASK = false;
  function reloadForRestart() {
    ssSet(RESTART_ONCE_SS, JSON.stringify({ kind: RESTART_KIND, at: Date.now() }));
    location.reload();
  }
  function restartFromLink() {
    if (!URL_RESTART) return;
    var s0 = readStored();
    if (s0 && s0.v === 2) {
      if (!!s0.preview !== !!PREVIEW_SET) return;
      if (s0.screen === 'eval' || s0.screen === 'final') { CARD_ASK = true; return; }   // 지우기 전에 먼저 묻는다 (gc-v11.7)
      if (s0.screen === 'done') {
        if (!dropSession(s0)) return;
        noteFresh(s0, true);
      } else if (s0.screen === 'starting') {
        if (startingElsewhere(s0)) { RESTART_PENDING = true; return; }   // 기다린 뒤 다시 불러올 때 이 정리를 한다 (reloadForRestart)
        settleStarting(s0);   // 다음 Part 이어서 하기였으면 그 초안으로 (아래에서 정리), 첫 검증이면 지우기만
      }
    }
    cardRestartRest();
  }
  // 카드로 새로 시작할 때의 나머지 정리: 이 링크 종류의 이어서 하기 초안 · (실제 링크) 보관된 세션 → 빈 시작 화면의 기록
  function cardRestartRest() {
    var at = pageDraftAt(), d = at.d;   // 이 링크 종류의 초안 (미리 보기 초안은 옮겨 둔 자리에 있을 수도 — writeDraftSlot)
    if (d && d.linked && !!d.preview === !!PREVIEW_SET) retireDraft(d, at.key);
    if (!PREVIEW_SET) retireParked();
    blankRestartRec(!!PREVIEW_SET);
  }
  // 보관된 이전 방식의 세션(실제 세션만 보관됨 — parkForLink)을 모두 정리: 보내지 못한 응답은 보관함으로, 세션은 지운다. 옮기지 못한
  //   세션은 그대로 둔다 (같은 응답이 두 곳에 남아 두 번 가지 않게). 하나라도 지웠으면 true
  function retireParked() {
    var keys = [], any = false;
    try {
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(PARK_PREFIX) === 0) keys.push(k); }
    } catch (_) { return false; }
    keys.forEach(function (k) {
      try {
        var s = JSON.parse(localStorage.getItem(k) || 'null');
        if (s && s.v === 2 && !s.preview) {
          var sent = sentSet(s.sent_ids || []);
          var ob = mergeUnsent([], s.outbox || []).filter(function (x) { return !sent[x.msg_id]; });
          if (online(s) && ob.length && !writeUnsent(mergeUnsent(readUnsent(), ob))) return;
        }
        localStorage.removeItem(k);
        any = true;
      } catch (_) {}
    });
    return any;
  }
  // 카드(?restart=1) 뒤의 시작 화면은 빈 화면: 이 종류의 기록에서 화면에 쓰는 정보(검증자 정보 · Part · 마친 Part · 연결 · 방식 바뀜)를
  //   지우고, 분석 연결(of · ev)과 같은 이름인지 견줄 이름만 남긴다 (화면에는 보이지 않음). 기록이 없으면 아무것도 하지 않는다
  function blankRestartRec(preview) {
    var r = readRestartRec(preview);
    if (!r) return;
    var pf = r.pf && typeof r.pf === 'object' ? r.pf : {};
    writeRestartRec(preview, { of: String(r.of || ''), ev: String(r.ev || ''), pf: { name: String(pf.name || ''), blank: true } }, Number(r.at));
  }
  // 마친 세션(isSess) 또는 이어서 하기 초안을 카드로 새로 시작한 기록 (그 종류로; of 없음): 이름 · 검증자 정보 · 검증자 id (미리 보기는 비움)
  //   + 같은 세트면 cont (마친 Part · 앞 세션 · 앞에서 본 환자·답변; prev_units = 마친 세션의 답변 순서 — 환자는 세트를 불러온 뒤
  //   restartDraft 가 찾음), 다른 세트면 changed
  function noteFresh(x, isSess) {
    var ev = isSess ? (x.evaluator || {}) : { name: x.name, fields: x.fields };
    var same = !oldSet(x), sid = String(x.set_id || 'v1');
    var pf = { name: String(ev.name || ''), fields: ev.fields && typeof ev.fields === 'object' ? ev.fields : {}, part: '', set_id: sid };
    if (!same) pf.changed = true;
    else if (isSess) {
      pf.cont = { set_id: sid, linked: String(x.session_id || ''), done_parts: (x.done_parts || []).concat([x.part]).filter(Boolean).map(String),
        prev_patients: (x.prev_patients || []).slice(), prev_outs: (x.prev_outs || []).slice(), prev_units: (x.order || []).slice() };
    } else {
      pf.part = String(x.part || '');   // 초안이 고른 다음 Part
      pf.cont = { set_id: sid, linked: String(x.linked || ''), done_parts: (x.done_parts || []).map(String),
        prev_patients: (x.prev_patients || []).slice(), prev_outs: (x.prev_outs || []).slice() };
    }
    writeRestartRec(!!x.preview, { of: '', ev: x.preview ? '' : String(x.evaluator_id || ''), pf: pf });
  }
  // 이어서 하기 초안을 정리: 앞 Part 에서 못 보낸 응답(pending)은 보관함으로 (보내는 세션만, 이미 보낸 것은 빼고) → 초안을 지움 → 기록.
  //   옮기거나 지우지 못하면 아무것도 바꾸지 않는다 (보관함도 되돌림 — 같은 응답이 두 곳에 남아 두 번 가지 않게)
  function retireDraft(d, key) {
    var prevQ = null, moved = false;
    try {
      var sent = sentSet();
      var ob = (d.pending || []).filter(function (x) { return x && typeof x === 'object' && x.msg_id && !sent[x.msg_id]; });
      if (!d.preview && CFG.ENDPOINT && ob.length) {
        prevQ = localStorage.getItem(UNSENT_KEY);
        if (!writeUnsent(mergeUnsent(readUnsent(), ob))) return false;
        moved = true;
      }
      localStorage.removeItem(key || DRAFT_KEY);
    } catch (_) {
      if (moved) { try { if (prevQ === null) localStorage.removeItem(UNSENT_KEY); else localStorage.setItem(UNSENT_KEY, prevQ); } catch (_) {} }
      return false;
    }
    noteFresh(d, false);
    return true;
  }
  function ensureSet(cb) {
    separatePreview();
    retireArchived();    // 이전 세트의 이어서 하기 초안 · 멈춘 시작 (결정 D6) — 세트를 불러오기 전에
    restartFromLink();   // ?restart=1: 세트를 불러오기 전에 (보관된 세트의 세션도)
    parkForLink();
    var saved = savedSetId();
    var want = saved || PREVIEW_SET;   // 저장된 진행 상태가 있으면 그 세트가 우선, 없으면 미리 보기 세트
    if (!want || want === setOf(G, DATA) || !SET_ID_RE.test(want)) { cb(); return; }
    var active = { g: window.GC_DATA, data: window.T2D_DATA, design: window.T2D_DESIGN };
    var attempt = 0;
    var fail = function () {
      window.GC_DATA = active.g; window.T2D_DATA = active.data; window.T2D_DESIGN = active.design;
      if (!saved) { cb(); return; }   // 미리 보기만: 활성 세트로 (저장된 응답 없음)
      if (attempt < 2) { attempt += 1; setTimeout(tryLoad, 700 * attempt); return; }   // 잠깐 끊긴 경우: 두 번 더 시도
      SET_LOAD_FAILED = want;
      cb();
    };
    // 다시 시도할 때는 주소 뒤에 ?r= 를 붙여 실패한 응답을 다시 쓰지 않게 한다
    var src = function (path) { return path + (attempt ? '?r=' + attempt + '.' + Date.now() : ''); };
    function tryLoad() {
      loadScript(src('data/sets/' + want + '/gc_items.js'), function (ok) {
        var g = window.GC_DATA;
        if (!ok || !g || g === active.g || (g.set_id && g.set_id !== want)) { fail(); return; }
        loadScript(src('../data/sets/' + want + '/cases.js'), function (ok2) {
          var d = window.T2D_DATA;
          if (!ok2 || !d || d === active.data || (d.set_id && d.set_id !== want)) { fail(); return; }
          if (!g.set_id) g.set_id = want;
          if (!d.set_id) d.set_id = want;
          window.T2D_DESIGN = undefined;
          loadScript(src('../data/sets/' + want + '/design.js'), function (ok3) {
            var ds = window.T2D_DESIGN;
            if (!ok3 || !ds || (ds.set_id && ds.set_id !== want)) {
              // 세트 v1 은 gc-config.js 의 기본 Part 로 열 수 있다. 그 밖의 세트는 Part 를 알 수 없으므로 다시 시도 → '다시 시도' 화면
              if (want !== 'v1') { fail(); return; }
              window.T2D_DESIGN = null;
            }
            cb();
          });
        });
      });
    }
    tryLoad();
  }
  // 세트 자료를 불러오지 못한 화면: 응답은 이 기기에 그대로 있음 + 다시 시도(새로 고침). 새 검증을 시작할 수 있는 버튼은 두지 않는다.
  function renderLoadFail() {
    elMain.innerHTML =
      '<section class="card" id="loadFailCard"><span class="eyebrow">' + esc(t('gc.loadfail.eyebrow')) + '</span>' +
        '<h1 class="gc-h1" style="margin-top:6px">' + esc(t('gc.loadfail.title')) + '</h1>' +
        '<p class="lead" style="margin-top:8px">' + esc(t('gc.loadfail.lead')) + '</p>' +
        '<button type="button" class="btn btn-primary" data-act="takeover" style="margin-top:14px">' + esc(t('gc.loadfail.btn')) + '</button></section>';
    elDock.innerHTML = '';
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
    // 카드 링크가 기다리기로 했는데 그사이 다른 창의 시작이 끝났거나 오래되어 load() 가 기다리지 않았으면: 지금 다시 불러와 정리한다
    if (RESTART_PENDING && !WAIT_START) { S = null; reloadForRestart(); return; }   // S = null: 다시 불러오기 전까지 타이머 · 떠나기 처리가 아무것도 하지 않음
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
    draft = S ? emptyDraft() : (loadDraft() || restartDraft());   // 처음부터 다시 한 뒤(이 탭)면 이전 이름·정보를 미리 채움
    // 진행 중인 세션: 먼저 '하던 검증이 있습니다' (이어서 하기 / 처음부터 다시 하기). ?resume=1 이나 앱이 스스로 다시 불러온
    // 경우(gc:resume_once = 이 세션)는 묻지 않고 이어서 (예전과 같이 '불러왔습니다' 알림)
    var once = ssGet(RESUME_ONCE_SS);
    ssSet(RESUME_ONCE_SS, '');
    if (S && (S.screen === 'eval' || S.screen === 'final')) {
      if (URL_RESUME || (once && once === S.session_id)) resumeSession(true, !URL_RESUME);
      else { askResume = true; render(); focusTopShown(function () { return askResume && !staleTab; }); }
    } else {
      render();
      if (S && S.screen !== 'done') { noteLang(S); save(); }
      if (!S && WAIT_START) watchStart();   // 다른 창이 시작하는 중: 그 시작을 마치면 다시 연다 (결과 RS1)
    }
    if (S) flush();
    flushUnsent();   // 처음부터 다시 한 세션의 보내지 못한 응답 (미리 보기 페이지에서는 보내지 않음)
    booted = true;
  }
  ensureI18n(function () { ensureSet(boot); });
})();
