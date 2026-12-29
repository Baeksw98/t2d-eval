/**
 * 최종 판정 (사이트 /gc/final/, 백엔드 v10~): 두 AI 채점자의 판정이 갈린 문항을 전문의가 확정한다.
 * 세트 v13 (백엔드 v10.5~, PI 2026-12-30): 주요 불일치 101건만. 전문의는 판정과 근거를 함께 보고 어느 쪽 의견을 따르는지(PreferredRater: 첫 번째 ·
 *   두 번째 · 둘 다 아님)와 그 이유(Reasons · 직접 적은 이유 = Comment)를 고른다. FinalVerdict = 따른 AI의 판정, 둘 다 아니면 전문의가 고른 판정.
 *   AgreesWith = 최종 판정이 같은 쪽 (둘 다 아님이면 그쪽은 판정만 맞고 근거는 틀렸다는 뜻). (세트 v12 = 154건, 감점 여부를 직접 고름 — 실제 응답 없이 끝남)
 *   GC_Final          세션 × 판정 1행 (upsert: SessionId + ItemId; Rev 가 낮은 늦은 요청은 무시)
 *   GC_FinalPatients  세션 × 환자 1행 (자료를 본 시간 · 진행 · 마친 시각)
 *   GC_FinalSummary   buildGcSummary 가 함께 만듦 (테스트 응답 제외)
 * CDSS 이름은 사이트에도 시트에도 없다: Letter(모델 A–D)는 환자마다 다르며, 연구진은 ItemId(예: P004-Major-1)로 원자료와 잇는다.
 * 한 평가자가 한 Type(환자 3명)을 맡는다 → 요약 [0] 이 Type 마다 어느 문항까지 전문의가 확정했는지 센다.
 * 연구진 이름(CA 와 같은 목록 · 스크립트 속성 TEST_NAMES)으로 보낸 답은 테스트로 저장한다.
 * 다른 GC 시트(GC_Sessions · GC_Judgments …)는 건드리지 않는다.
 */
var GC_FINAL_SHEET = { ITEMS: 'GC_Final', PTS: 'GC_FinalPatients', SUM: 'GC_FinalSummary' };
var GC_FINAL_V = { deducted: '감점', met: '감점 없음' };
var GC_FINAL_B = { first: '첫 번째', second: '두 번째', both: '둘 다', neither: '둘 다 아님' };

// 따르는 이유 · 둘 다 따르지 않을 때 근거의 문제점(no_…) (사이트 gc/final/fin.js 의 WHY 와 같음: tools/test_gc.js 가 확인). 코드와 말은 바꾸지 않는다
var GC_FINAL_WHY = {
  answer: '답변·처방을 정확히 읽음', criterion: '감점 기준을 정확히 적용함', record: '환자 기록을 정확히 반영함',
  guideline: '가이드라인 권고에 맞음', clinical: '실제 진료에 맞는 판단임',
  no_answer: '답변·처방을 잘못 읽음', no_criterion: '감점 기준을 잘못 적용함', no_record: '환자 기록을 잘못 반영함',
  no_guideline: '가이드라인 권고에 맞지 않음', no_clinical: '실제 진료에 맞지 않는 판단임'
};
var GC_FINAL_NEITHER = '둘 다 따르지 않음';   // 사이트가 note 앞에 적는 말 (fin.js NEITHER)

// 지금 세트: Type → 환자 → 문항 수 (사이트 gc/final/data/index.json 과 같음: tools/test_gc.js 가 확인). 요약은 이 세트의 답만 센다
var GC_FINAL_SET = 'v13';
var GC_FINAL_PLAN = {
  A: { P029: 5, P004: 10, P010: 10 },
  B: { P006: 3, P194: 7, P051: 15 },
  C: { P196: 3, P020: 9, P027: 13 },
  D: { P014: 2, P054: 8, P011: 16 }
};
function gcFinalType_(pid) { return Object.keys(GC_FINAL_PLAN).filter(function (t) { return GC_FINAL_PLAN[t][pid]; })[0] || ''; }

function gcFinalHeaders_() {
  return ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorCode', 'EvaluatorName', 'ItemId', 'Type', 'Patient', 'Disagreement', 'Letter', 'Combination',
    'Element', 'Question', 'FirstVerdict', 'SecondVerdict', 'FinalVerdict', 'FinalVerdict_code', 'AgreesWith', 'BasisRight', 'BasisRight_code',
    'Comment', 'ActiveSec', 'Changes', 'DecidedAt', 'OpenedRecord', 'OpenedAnswers', 'OpenedRx', 'OpenedCriterion', 'OpenedEvidence1', 'OpenedEvidence2',
    'Rev', 'SetId', 'DataVersion', 'UiLang', 'AppVersion', 'BackendVersion', 'Status',
    'PreferredRater', 'Reasons', 'ReasonCodes'];   // 백엔드 v10.5~ (오른쪽 끝에 덧붙임)
}
function gcFinalPtHeaders_() {
  return ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorCode', 'EvaluatorName', 'EvaluatorId', 'Type', 'Patient', 'ItemsTotal', 'ItemsDone', 'MaterialSec',
    'OpenedAt', 'FinishedAt', 'SetId', 'StartedAt', 'ConsentVersion', 'ConsentAt', 'DeviceId', 'FormFactor', 'Src', 'Site', 'Wave', 'UiLang', 'AppVersion', 'BackendVersion'];
}
function gcFinalNum_(v) { var n = Number(v); return v === '' || v === null || v === undefined || !isFinite(n) ? '' : n; }

/** 이유 코드 → 시트의 세 칸 */
function gcFinalWhy_(prefer, codes) {
  var l = Object.keys(GC_FINAL_WHY).filter(function (k) { return codes.indexOf(k) >= 0; });
  return { PreferredRater: prefer !== 'both' && GC_FINAL_B[prefer] || '', Reasons: l.map(function (k) { return GC_FINAL_WHY[k]; }).join('; '), ReasonCodes: l.join(';') };
}

/** 요청 1건 (action gc_final): 판정 여러 개 + 환자별 진행. 저장한 판정 수를 돌려준다. */
function gcFinalHandle_(ss, db, p) {
  if (isTestName_((p.evaluator || {}).name)) p.is_test = true;
  var ev = p.evaluator || {}, en = p.entry || {}, cs = p.consent || {}, code = gcEvaluatorCode_(p), at = new Date(), n = 0;
  var evc = gcEvalCols_(p), prof = {};
  Object.keys(evc).forEach(function (k) { if (k.indexOf('Eval_') === 0) prof[k] = evc[k]; });
  var items = Array.isArray(p.items) ? p.items.slice(0, 100) : [];
  if (items.length) {
    var t = table_(ss, db, GC_FINAL_SHEET.ITEMS, gcFinalHeaders_());
    items.forEach(function (x) {
      if (!x || !/^P\d{3}-(Major|Minor)-\d{1,3}$/.test(String(x.item_id)) || !(GC_FINAL_V[x.final] || GC_FINAL_B[x.basis] || x.pick || x.note || x.rev > 1)) return;   // 답하다 만 문항도 답한 만큼 저장한다
      n++;
      var idx = tFind_(t, { SessionId: p.session_id, ItemId: x.item_id });
      if (idx >= 0 && Number(tGet_(t, idx, 'Rev')) > Number(x.rev)) return;   // 늦게 온 이전 답
      var o = x.opened || {}, f = GC_FINAL_V[x.final] ? x.final : '', pk = x.pick !== undefined ? x.pick : x.prefer, nw = pk !== undefined;   // nw: 세트 v13~ 의 답
      var w = gcFinalWhy_(pk, Array.isArray(x.reasons) ? x.reasons : []), note = short_(nw ? x.text : x.note, 1000);
      tWrite_(t, idx, Object.assign({
        ServerUpdatedAt: at, SessionId: p.session_id, IsTest: !!p.is_test, EvaluatorCode: code, EvaluatorName: short_(ev.name, 80), ItemId: x.item_id,
        Type: gcFinalType_(String(x.item_id).slice(0, 4)), Patient: String(x.item_id).slice(0, 4), Disagreement: x.sev === 'major' ? 'Major' : 'Minor', Letter: short_(x.model, 2), Combination: gcFinalNum_(x.combo),
        Element: short_(x.element, 20), Question: short_(x.question, 8), FirstVerdict: GC_FINAL_V[x.v1] || '', SecondVerdict: GC_FINAL_V[x.v2] || '',
        FinalVerdict: GC_FINAL_V[f] || '', FinalVerdict_code: f, AgreesWith: !f ? '' : f === x.v1 ? (f === x.v2 ? 'both' : 'first') : f === x.v2 ? 'second' : 'neither',
        BasisRight: GC_FINAL_B[x.basis] || '', BasisRight_code: GC_FINAL_B[x.basis] ? x.basis : '', Comment: note,
        ActiveSec: sec_(x.active_ms), Changes: gcFinalNum_(x.changes), DecidedAt: short_(x.decided_at, 40),
        OpenedRecord: Number(o.record) || 0, OpenedAnswers: Number(o.whole) || 0, OpenedRx: Number(o.rx) || 0, OpenedCriterion: Number(o.criterion) || 0,
        OpenedEvidence1: Number(o.ev1) || 0, OpenedEvidence2: Number(o.ev2) || 0, Rev: gcFinalNum_(x.rev), SetId: setId_(p.set_id),
        DataVersion: short_(x.data_version, 40), UiLang: uiLang_(p.ui_lang), AppVersion: short_(p.app_version, 80), BackendVersion: GC_BACKEND_VERSION, Status: f && (nw ? w.ReasonCodes || note.trim() : x.sev === 'major' || GC_FINAL_B[x.basis]) ? '완료' : '일부'
      }, w));
    });
    tFlush_(t);
  }
  // 시작만 한 세션도 1행 (Patient 빈칸) → 첫 환자를 열면 그 행을 쓴다
  var pts = Array.isArray(p.patients) ? p.patients.slice(0, 40) : [], u = table_(ss, db, GC_FINAL_SHEET.PTS, gcFinalPtHeaders_());
  (pts.length ? pts : [{ id: '' }]).forEach(function (x) {
    var id = /^P\d{3}$/.test(String(x.id)) ? x.id : '';
    var i = tFind_(u, { SessionId: p.session_id, Patient: id });
    if (i < 0 && id) i = tFind_(u, { SessionId: p.session_id, Patient: '' });
    if (!id && tFind_(u, { SessionId: p.session_id }) >= 0) return;
    if (i >= 0 && Number(tGet_(u, i, 'ItemsDone')) > Number(x.done)) return;
    var fin = short_(x.finished_at, 40) || (i >= 0 ? tGet_(u, i, 'FinishedAt') : '');   // 늦게 온 이전 요청이 마친 시각을 지우지 않게
    tWrite_(u, i, Object.assign({
      ServerUpdatedAt: at, SessionId: p.session_id, IsTest: !!p.is_test, EvaluatorCode: code, EvaluatorName: short_(ev.name, 80), EvaluatorId: short_(p.evaluator_id, 40),
      Type: id ? gcFinalType_(id) : /^[A-Z]$/.test(String(p.type)) ? p.type : '', Patient: id, ItemsTotal: gcFinalNum_(x.total), ItemsDone: gcFinalNum_(x.done), MaterialSec: sec_(x.material_ms), OpenedAt: short_(x.opened_at, 40), FinishedAt: fin,
      SetId: setId_(p.set_id), StartedAt: short_(p.started_at, 40), ConsentVersion: short_(cs.version), ConsentAt: short_(cs.at, 40), DeviceId: short_(p.device_id, 40),
      FormFactor: short_((p.device || {}).form_factor, 20), Src: short_(en.src), Site: short_(en.site), Wave: short_(en.wave), UiLang: uiLang_(p.ui_lang),
      AppVersion: short_(p.app_version, 80), BackendVersion: GC_BACKEND_VERSION
    }, prof));
  });
  tFlush_(u);
  return n;
}

/** 세트 v13 의 답을 백엔드 v10.2 – v10.4 가 받은 행: 「[이유 · 이유] 직접 적은 이유」 한 칸(Comment) → 새 열로 나눈다. 이미 나눈 행은 건드리지 않는다 */
function gcFinalSplit_(ss) {
  var t = table_(ss, {}, GC_FINAL_SHEET.ITEMS, gcFinalHeaders_()), code = {};
  Object.keys(GC_FINAL_WHY).forEach(function (k) { code[GC_FINAL_WHY[k]] = k; });
  t.rows.forEach(function (_, i) {
    if (tGet_(t, i, 'SetId') !== 'v13' || !/v10\.[2-4]$/.test(tGet_(t, i, 'BackendVersion')) || tGet_(t, i, 'PreferredRater')) return;
    var c = String(tGet_(t, i, 'Comment')), m = /^\[([^\]]*)\] ?([\s\S]*)$/.exec(c), l = m ? m[1].split(' · ') : [], a = tGet_(t, i, 'AgreesWith');
    if (l[0] === GC_FINAL_NEITHER) { a = 'neither'; l.shift(); c = (l.length ? '[' + l.join(' · ') + '] ' : '') + m[2]; }
    else if (!/^(first|second)$/.test(a)) return;
    if (!m || !l.every(function (x) { return code[x]; })) { l = []; m = [0, 0, c]; }   // 직접 적은 글이 [ 로 시작하거나 목록에 없는 말: 버리지 않고 글로 남긴다
    tWrite_(t, i, Object.assign({ Comment: m[2], Status: tGet_(t, i, 'FinalVerdict_code') && (l.length || m[2].trim()) ? '완료' : '일부' }, gcFinalWhy_(a, l.map(function (x) { return code[x]; }))));
  });
  tFlush_(t);
}

/** GC_FinalSummary (세트 GC_FINAL_SET 만): [0] Type 마다 확정한 문항 · [1] 평가자 × 진행 · [2] 따른 의견 · [3] 따른 이유 · [3-2] 근거의 문제점(둘 다 따르지 않음) · [4] 둘 이상 판정한 문항의 일치 · [5] 환자별 */
function gcFinalSummary_(ss, includeTests) {
  if (!ss.getSheetByName(GC_FINAL_SHEET.ITEMS)) return null;
  gcFinalSplit_(ss);
  var other = 0, keep = function (r) { return includeTests || !isTrue_(r.IsTest); };
  // 같은 평가자가 같은 문항을 두 번 했으면(다른 기기 · 새로 시작) 나중 것만
  var by = {};
  sm_read_(ss, GC_FINAL_SHEET.ITEMS).rows.filter(function (r) { return keep(r) && r.FinalVerdict_code; }).forEach(function (r) {
    if (r.SetId !== GC_FINAL_SET) { other++; return; }
    var k = (r.EvaluatorCode || r.SessionId) + '|' + r.ItemId, o = by[k];
    if (!o || new Date(r.DecidedAt) >= new Date(o.DecidedAt)) by[k] = r;
  });
  var R = Object.keys(by).map(function (k) { return by[k]; });
  var P = sm_read_(ss, GC_FINAL_SHEET.PTS).rows.filter(function (r) { return keep(r) && r.SetId === GC_FINAL_SET; });
  var rows = [], bold = [], pct = function (a, b) { return b ? Math.round(1000 * a / b) / 10 + '%' : '—'; };
  var cnt = function (l, f) { return l.filter(f).length; }, head = function (a) { bold.push(rows.length); rows.push(a); };
  var uniq = function (l, k) { var s = {}; l.forEach(function (r) { s[r[k]] = 1; }); return Object.keys(s).filter(function (x) { return x; }).sort(); };
  head(['가이드라인 부합도 최종 판정 — 요약 (주요 불일치, 세트 ' + GC_FINAL_SET + ')', includeTests ? '(테스트 포함)' : '', new Date().toISOString()]);
  if (other) rows.push(['다른 세트의 답 ' + other + '건은 세지 않았습니다.']);
  rows.push(['']);
  head(['[0] Type', '환자', '문항', '전문의가 확정한 문항', '%', '시작한 평가자', '환자를 모두 마친 평가자']);
  var tot = 0, got = 0;
  Object.keys(GC_FINAL_PLAN).forEach(function (t) {
    var ps = Object.keys(GC_FINAL_PLAN[t]), n = ps.reduce(function (a, p) { return a + GC_FINAL_PLAN[t][p]; }, 0), l = R.filter(function (r) { return ps.indexOf(r.Patient) >= 0; });
    var k = uniq(l, 'ItemId').length, fin = {};
    P.forEach(function (r) { if (ps.indexOf(r.Patient) >= 0 && r.FinishedAt) (fin[r.EvaluatorCode] = fin[r.EvaluatorCode] || {})[r.Patient] = 1; });
    tot += n; got += k;
    rows.push([t, ps.join(' · '), n, k, pct(k, n), uniq(P.filter(function (r) { return r.Type === t; }), 'EvaluatorCode').length, Object.keys(fin).filter(function (c) { return Object.keys(fin[c]).length === ps.length; }).length]);
  });
  rows.push(['합계', '', tot, got, pct(got, tot)]);
  rows.push(['']);
  var is = function (v) { return function (r) { return r.PreferredRater === GC_FINAL_B[v]; }; }, ver = function (v) { return function (r) { return r.AgreesWith === v; }; };
  head(['[1] 평가자', '판정 수', '첫 번째 AI를 따름', '두 번째 AI를 따름', '둘 다 아님', '이유까지 답함', '마친 환자', '판정 1건 중앙값(초)']);
  uniq(P.concat(R), 'EvaluatorCode').forEach(function (c) {
    var l = R.filter(function (r) { return r.EvaluatorCode === c; }), done = {};
    P.forEach(function (r) { if (r.EvaluatorCode === c && r.FinishedAt) done[r.Patient] = 1; });
    var s = l.map(function (r) { return Number(r.ActiveSec) || 0; }).sort(function (a, b) { return a - b; });
    rows.push([c, l.length, cnt(l, is('first')), cnt(l, is('second')), cnt(l, is('neither')), cnt(l, function (r) { return r.Status === '완료'; }), Object.keys(done).length, s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : '']);
  });
  rows.push(['']);
  // 판정만 보면 두 AI 중 한쪽이 늘 맞으므로 '최종 판정이 같은 쪽' = 따른 쪽 + 둘 다 아님(판정만 맞음)
  head(['[2] 따른 의견', '판정 수', '첫 번째 AI를 따름', '%', '두 번째 AI를 따름', '%', '둘 다 아님', '%', '최종 판정이 첫 번째와 같음', '%', '최종 판정이 두 번째와 같음', '%', '최종 감점', '%']);
  [['전체', ''], ['첫 번째 감점 · 두 번째 감점 없음', '감점'], ['첫 번째 감점 없음 · 두 번째 감점', '감점 없음']].forEach(function (x) {
    var l = R.filter(function (r) { return !x[1] || r.FirstVerdict === x[1]; }), row = [x[0], l.length];
    [is('first'), is('second'), is('neither'), ver('first'), ver('second'), function (r) { return r.FinalVerdict_code === 'deducted'; }].forEach(function (f) { var n = cnt(l, f); row.push(n, pct(n, l.length)); });
    rows.push(row);
  });
  rows.push(['주의: 두 AI의 판정이 갈린 문항만 모았으므로 이 비율은 AI 채점 전체의 정확도가 아닙니다. 두 AI 가 일치한 판정이 함께 틀린 비율도 알 수 없습니다.']);
  rows.push(['']);
  // 이유는 여러 개 고를 수 있으므로 % 의 합이 100% 를 넘을 수 있다. 분모 = 이유까지 답한 판정
  var W = R.filter(function (r) { return r.Status === '완료'; });
  var why = function (title, no, cols) {
    head([title].concat([].concat.apply([], cols.map(function (c) { return [c[0] + ' ' + c[1].length, '%']; }))));
    Object.keys(GC_FINAL_WHY).filter(function (k) { return /^no_/.test(k) === no; }).concat('').forEach(function (k) {
      var row = [k ? GC_FINAL_WHY[k] : '직접 적음 (GC_Final 의 Comment)'];
      cols.forEach(function (c) { var n = cnt(c[1], function (r) { return k ? String(r.ReasonCodes).split(';').indexOf(k) >= 0 : String(r.Comment || '').trim() !== ''; }); row.push(n, pct(n, c[1].length)); });
      rows.push(row);
    });
    rows.push(['']);
  };
  var F1 = W.filter(is('first')), F2 = W.filter(is('second')), N = W.filter(is('neither'));
  why('[3] 따른 이유 (여러 개 가능)', false, [['전체', F1.concat(F2)], ['첫 번째 AI를 따름', F1], ['두 번째 AI를 따름', F2]]);
  why('[3-2] 둘 다 따르지 않음: 근거의 문제점 (여러 개 가능)', true, [['전체', N], ['최종 판정이 첫 번째와 같음', N.filter(ver('first'))], ['최종 판정이 두 번째와 같음', N.filter(ver('second'))]]);
  var g = {};
  R.forEach(function (r) { (g[r.ItemId] = g[r.ItemId] || []).push(r); });
  var multi = Object.keys(g).filter(function (k) { return g[k].length > 1; }), pairs = 0, same = 0, all = 0;
  multi.forEach(function (k) {
    var l = g[k], s = 0, c = 0;
    for (var i = 0; i < l.length; i++) for (var j = i + 1; j < l.length; j++) { c++; if (l[i].FinalVerdict_code === l[j].FinalVerdict_code) s++; }
    pairs += c; same += s; if (s === c) all++;
  });
  head(['[4] 평가자 사이 일치 (최종 판정)', '2명 이상 판정한 문항', '모두 같음', '%', '쌍별 일치율']);
  rows.push(['', multi.length, all, pct(all, multi.length), pct(same, pairs)]);
  rows.push(['']);
  head(['[5] 환자', '판정한 문항', '판정 수', '첫 번째 AI를 따름', '두 번째 AI를 따름', '둘 다 아님', '마친 평가자']);
  uniq(R, 'Patient').forEach(function (p) {
    var l = R.filter(function (r) { return r.Patient === p; }), f = {};
    P.forEach(function (r) { if (r.Patient === p && r.FinishedAt) f[r.EvaluatorCode] = 1; });
    rows.push([p, uniq(l, 'ItemId').length, l.length, cnt(l, is('first')), cnt(l, is('second')), cnt(l, is('neither')), Object.keys(f).length]);
  });
  sm_write_(ss, GC_FINAL_SHEET.SUM, rows, 14, bold, false);
  return { judgments: R.length };
}
