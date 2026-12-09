// ============================================================
// AUDIT CHECK PARTS (gas/gc/gc_check.gs) — 세트 v7~ 의 본평가 Part (kind audit_check), 백엔드 v9~
// ============================================================
/**
 * AI 감사 확인 (docs/GC_CONTRACT.md "Set v7 — audit check", "Combination choice", "Backend v9"):
 *   전문의는 CDSS 모델(답변)마다 처방 조합 3개 중 이 환자에게 가장 적합한 하나를 고르고(→ GC_Choices), 그 조합에서 AI 감사가
 *   AI 채점에 이의를 낸 판정(✗ 판정 보정 · △ 미세한 오류)과 문제 없다고 본 판정(✓) 몇 건을 본다.
 *   사이트 v7.1~ (백엔드 v9.3~, PI 2026-12-07): 판정마다 두 질문 문항 그대로 — ① CDSS 답변 → ② AI 채점 → 질문 1 "AI 채점의 판정과 근거에
 *   동의하십니까?"(비동의 → 올바른 판정 + 이유, GC_REASONS.rater) → ③ AI 감사 의견(질문 1 에 답하면 열림) → 질문 2 "AI 감사의 의견에
 *   동의하십니까?"(비동의 → 이유, 여럿 가능, GC_REASONS.audit[감사 종류]). 전문의 판정(PhysVerdict) = 질문 1 의 답 (VerdictSource q1),
 *   열은 다른 두 질문 문항과 같음 (RaterAgree … · AuditAgree … · PreAudit* · AuditRevealSec; gcWriteJudgment_).
 *   사이트 v7.0 의 한 질문 문항("AI 감사의 의견에 동의하십니까?"만; 실제 응답 없음): 질문 1 칸은 빈칸이고, 전문의 판정은 사이트가 아래
 *   표로 정해 보내고(phys_verdict · verdict_source) 서버가 같은 표로 다시 계산해 확인한다
 *   (다르면 사이트 값을 쓰고 ClientMismatch 에 남김; 사이트 값이 없거나 판정 값이 아니면 표의 값).
 *     감사 종류   동의                비동의 이유 → 전문의 판정
 *     ✗ major     V_a (감사 보정 판정)  wrong_correction · minor_enough · misread → V_r | wrong_target → not_applicable | wrong_reason → V_a
 *     △ minor     V_r                 no_problem · wrong_reason → V_r | needs_change → ¬V_r
 *     ✓ ok        V_r                 missed_verdict → ¬V_r | missed_basis → V_r
 *     기타(other) → 전문의가 직접 고른 판정 (explicit). V_r = AI 채점 판정, V_a = AI 최종(✗ 의 보정 판정), ¬ = met ↔ deducted
 *     (V_r 가 not_applicable 이면 needs_change · missed_verdict 도 직접 고름 — 이 세트의 자료에는 없음)
 * 기록: GC_Judgments (Kind = audit_check, VerdictSource q1 (한 질문 문항: agree / reason / explicit), RaterAgree … · AuditKind · AuditAgree ·
 *   AuditReason*; 한 질문 문항의 행은 질문 1 칸이 빈칸),
 *   GC_Choices (세션 × 답변 1행, upsert SessionId + UnitKey), GC_Sessions.Choices · ChoicesN · ItemsTotal (고른 조합의 판정 수 합).
 * 요약: GC_Summary [7-1]–[7-6] (gc_v7_). 가중치 = 그 답변 · 고른 조합 · 칸(cell)의 자격 판정 수 N ÷ 고른 수 n.
 *   [4] · [4-2]–[4-7] · [4-12] (AI 채점 · 감사 분석)에는 audit_check 판정을 넣지 않음 (표본이 다름) — 질문 1 의 결과는 [7-3] · [7-4],
 *   질문 1 비동의 이유와 확인 알림(ConsistencyNote)은 [7-6].
 */

var GC_AC_KIND = 'audit_check';
var GC_VERDICT_SOURCES = ['agree', 'reason', 'explicit'];   // 한 질문 문항(사이트 v7.0)의 출처; 두 질문 문항(v7.1~) = 'q1'
// 판정의 칸 (세트 자료 item.cell, tools/cases_lib/select_audit_check.py): 이의 3칸 + 문제 없음(✓) 2칸 (AI 채점 판정별)
//   세트 v9 (백엔드 v9.5~): △ 를 AI 채점 판정별로 나눈 두 칸 (met-minor · notmet-minor; △ 의 분류로 나누지 않음 —
//   tools/cases_lib/select_audit_check.py AK9_CELLS). 표는 그 세트의 자료 · 판정에 있는 칸만 보임 (gc_v7_ sgCells)
var GC_AC_CELLS = [
  ['major', '✗ 판정 보정'],
  ['minor-content', '△ 내용 오류 (사유 부족 · 답변 내용 오독 · 환자 사실 오류)'],
  ['minor-quote', '△ 인용 불일치'],
  ['met-minor', '△ 미세한 오류 · AI 채점 감점'],
  ['notmet-minor', '△ 미세한 오류 · AI 채점 감점 없음'],
  ['met-ok', '✓ 문제 없음 · AI 채점 Met (−1) = 감점'],
  ['notmet-ok', '✓ 문제 없음 · AI 채점 Not met (0) = 충족']
];
var GC_AC_OBJ = ['major', 'minor-content', 'minor-quote', 'met-minor', 'notmet-minor'];   // AI 감사의 이의 (✗ · △)
var GC_AC_OK = ['met-ok', 'notmet-ok'];                       // AI 감사가 문제 없다고 본 판정 (✓)
// 세트별 표본 설계 ([7-3] · [7-5] 주석; cases/sets/<세트>.json gc.sampling — 숫자는 tools/test_gc_v9.js 가 그 파일에서 다시 세어 맞춰 봄).
//   zeroOk / zeroObj = N > 0 인데 한 건도 뽑히지 않은(n = 0) ✓ · 이의 층의 [층 수, 판정 수] — 어떤 가중 추정(N/n)에도 들어가지 않음
var GC_AC_DESIGN_ = {
  v7: { ok: '✓ 는 조합마다 두 칸(AI 채점 감점 · 충족)에서 1건씩', obj: '✗ 는 조합마다 모두(최대 6건, 가중치 1), △ 는 이의 6건을 채울 만큼',
    zeroOk: [0, 0], zeroObj: [1, 3] },
  v8: { ok: '✓ 는 조합마다 4건에서 이의 수를 뺀 만큼(최소 1건; 첫 ✓ 의 칸 = 환자 × 모델 × 조합의 체커보드, 그다음은 감점 · 감점 없음 칸을 번갈아) — ' +
    '✓ 가 1건인 조합은 ✓ 두 칸 중 한 칸만 뽑힘', obj: '조합마다 이의 3건까지(✗ → △ 내용 → △ 인용 순; ✗ 는 P051_deepseek · P051_glm 의 조합 3 에서 5건 중 3건 → 가중치 5/3, ' +
    '그 밖에는 모두)', zeroOk: [12, 216], zeroObj: [5, 10] },
  v9: { ok: '✓ 는 조합마다 8건에서 ✗ · △ 수를 뺀 만큼 — 판정이 같은 자리(△ · ✓)를 AI 채점 감점 · 감점 없음에 반씩 나누고(홀수 자리는 ✗ 까지 넣어 ' +
    '두 판정 수가 가까워지는 쪽), 각 판정에서 △ 를 먼저 1건', obj: '✗(판정이 갈린 곳)는 조합마다 모두(가중치 1), △ 는 판정(감점 · 감점 없음)마다 1건까지',
    zeroOk: [0, 0], zeroObj: [0, 0] },
  // 세트 v10 = v9 와 같은 판정 (화면의 채점 기준 전체만 늘림)
  v10: { ok: '✓ 는 조합마다 8건에서 ✗ · △ 수를 뺀 만큼 — 판정이 같은 자리(△ · ✓)를 AI 채점 감점 · 감점 없음에 반씩 나누고(홀수 자리는 ✗ 까지 넣어 ' +
    '두 판정 수가 가까워지는 쪽), 각 판정에서 △ 를 먼저 1건', obj: '✗(판정이 갈린 곳)는 조합마다 모두(가중치 1), △ 는 판정(감점 · 감점 없음)마다 1건까지',
    zeroOk: [0, 0], zeroObj: [0, 0] },
  // 세트 v11 (모듈형, 백엔드 v9.6~): 조합마다 5건 = ✗ 모두 → △(감점 먼저) → ✓ 감점 → ✓ 감점 없음 1건 (총 5건, ✓ 감점 없음은 조합마다 정확히 1건)
  v11: { ok: '✓ 는 조합마다 5건에서 ✗ · △ 수를 뺀 만큼 — 감점 ✓ 를 먼저 채우고, ✓ 감점 없음은 조합마다 정확히 1건(✗ · △ 가 4건 이상이면 ✓ 감점 없음 1건만)',
    obj: '✗(판정이 갈린 곳)는 조합마다 모두(가중치 1), △ 는 감점 칸을 먼저 남는 자리만큼',
    zeroOk: [9, 132], zeroObj: [1, 4] }
};
/** [7-3] · [7-5] 주석의 세트별 설계 문장 (sids = 표에 나온 세트; 없으면 최신 세트). what = 'ok' | 'all' */
function gc_acDesignNote_(sids, what) {
  return sids.map(function (sid) {
    var d = GC_AC_DESIGN_[sid], pre = sids.length > 1 ? sid + ': ' : '';
    if (!d) return pre + '표본 설계는 cases/sets/' + sid + '.json gc.sampling 을 보세요.';
    var z = what === 'ok' ? d.zeroOk : [d.zeroOk[0] + d.zeroObj[0], d.zeroOk[1] + d.zeroObj[1]];
    return pre + (what === 'ok' ? d.ok : d.obj + ', ' + d.ok) + '. ' + (z[0] ? '한 건도 뽑히지 않은 ' + (what === 'ok' ? '✓ ' : '') + '층 ' + z[0] +
      '개(판정 ' + z[1] + '건)는 어떤 가중 추정에도 들어가지 않으므로 가중 비율은 뽑힌 층의 판정에 대한 추정입니다.' :
      '한 건도 뽑히지 않은 ' + (what === 'ok' ? '✓ ' : '') + '층은 없습니다.');
  }).join(' ');
}

/** GC_Choices 컬럼 (새 열은 오른쪽 끝에만 덧붙인다) */
function gcChoiceHeaders_() {
  return ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part', 'SequenceIndex',
    'SessionOrdinal', 'UnitOrder', 'UnitKey', 'PatientId', 'Model', 'ChosenCombo', 'CdssFirst', 'ChosenAt', 'ChoiceSec',
    'DetailsOpened', 'PickChanges', 'ItemsInCombo', 'AppVersion', 'DataVersion', 'BackendVersion', 'UiLang', 'SetId',
    'Flow'];   // Flow (백엔드 v9.6~): mod = 세트 v11 의 모듈형 — 평가한 조합마다 1행 (SessionId + UnitKey + ChosenCombo); 빈칸 = 답변마다 1행
}

/** 세트 자료의 답변이 가진 조합 번호 (판정의 combo 와 concordance_base 의 |C<n>|), 오름차순 */
function gcUnitCombos_(u) {
  var out = [];
  ((u && u.items) || []).forEach(function (m) { var c = Number(m.combo); if (c >= 1 && out.indexOf(c) < 0) out.push(c); });
  Object.keys((u && u.concordance_base) || {}).forEach(function (k) {
    var mm = /\|C(\d+)\|/.exec(k);
    if (mm && out.indexOf(Number(mm[1])) < 0) out.push(Number(mm[1]));
  });
  return out.sort(function (a, b) { return a - b; });
}

/** 그 답변 · 조합의 판정 수 (세트 자료) */
function gcComboCount_(u, combo) {
  return ((u && u.items) || []).filter(function (m) { return Number(m.combo) === Number(combo); }).length;
}

/**
 * 조합 선택 → GC_Choices (세션 × 답변 1행, upsert SessionId + UnitKey). 사이트는 요청마다 그때까지의 선택 전체를 싣는다
 * (p.choices = [{ unit, unit_order, combo, chosen_at, choice_ms, details_opened, changes }]).
 * 서버가 그 세트의 자료를 읽었으면 세션 Part 의 답변 · 그 답변에 있는 조합만 기록한다 (그 밖의 선택은 요청 원문 GC_Raw 에만).
 * 같은 선택이 다시 오면 쓰지 않고, 늦게 온 이전 선택(ChosenAt 이 더 이름)은 무시한다. → 새로 쓰거나 바꾼 행 수
 */
function gcWriteChoices_(ss, db, p) {
  var list = Array.isArray(p.choices) ? p.choices : [];
  if (!list.length) return 0;
  if (p.flow === 'mod') return gcWriteChoicesMod_(ss, db, p, list);
  var rec = p._set || gcSetData_(p.set_id);
  var partUnits = rec.exact ? (gcParts_(rec.data)[gcPart_(p)] || null) : null;
  var t = table_(ss, db, GC_SHEET.CHOICES, gcChoiceHeaders_());
  var ev = gcEvalCols_(p), seen = {}, n = 0;
  list.slice(0, 16).forEach(function (c) {
    if (!c || typeof c !== 'object') return;
    var unit = short_(c.unit, 40), combo = gcNum_(c.combo);
    if (!unit || Object.prototype.hasOwnProperty.call(seen, unit)) return;
    if (combo === '' || combo < 1 || combo !== Math.floor(combo)) return;
    var u = rec.exact && rec.data.units ? (rec.data.units[unit] || null) : null;
    if (rec.exact && (!u || (partUnits && partUnits.indexOf(unit) < 0) || gcUnitCombos_(u).indexOf(combo) < 0)) return;
    seen[unit] = 1;
    var order = gcNum_(c.unit_order);
    if (order === '' && p.order && p.order.length && p.order.indexOf(unit) >= 0) order = p.order.indexOf(unit) + 1;
    var opened = [];
    (Array.isArray(c.details_opened) ? c.details_opened : []).forEach(function (x) {
      var k = gcNum_(x);
      if (k !== '' && k >= 1 && k <= 9 && k === Math.floor(k) && opened.indexOf(k) < 0) opened.push(k);
    });
    opened.sort(function (a, b) { return a - b; });
    var row = {
      ServerUpdatedAt: new Date(), SessionId: p.session_id, IsTest: !!p.is_test,
      EvaluatorName: ev.EvaluatorName, EvaluatorCode: ev.EvaluatorCode, EvaluatorId: ev.EvaluatorId, Part: gcPart_(p),
      SequenceIndex: gcNum_(p.sequence_index), SessionOrdinal: ev.SessionOrdinal, UnitOrder: order, UnitKey: unit,
      PatientId: (u && u.patient) || unit.split('_')[0], Model: (u && u.model) || unit.split('_').slice(1).join('_'),
      ChosenCombo: combo, CdssFirst: combo === 1, ChosenAt: short_(c.chosen_at, 40), ChoiceSec: gcSec_(c.choice_ms),
      DetailsOpened: opened.join(';'), PickChanges: gcNum_(c.changes), ItemsInCombo: u ? gcComboCount_(u, combo) : '',
      AppVersion: short_(p.app_version, 80), DataVersion: short_(p.data_version, 80), BackendVersion: GC_BACKEND_VERSION,
      UiLang: uiLang_(p.ui_lang), SetId: setId_(p.set_id)
    };
    var idx = tFind_(t, { SessionId: p.session_id, UnitKey: unit });
    if (idx >= 0) {
      var prevAt = gcTime_(tGet_(t, idx, 'ChosenAt')), newAt = gcTime_(c.chosen_at);
      // 늦게 도착한 이전 선택은 쓰지 않는다. 순서 = PickChanges(사이트의 changes: 카드를 바꿔 고를 때마다 늘고, 조합을 바꾸려면 다른 카드를
      // 골라야 하므로 바꿀 때마다 커짐) → 같으면 ChosenAt (백엔드 v9.4~: 기기 시계가 뒤로 간 뒤 바꾼 조합도 받음; 둘 중 하나가 비면 ChosenAt 만)
      var prevCh = gcNum_(tGet_(t, idx, 'PickChanges')), newCh = gcNum_(c.changes);
      if (prevCh !== '' && newCh !== '' && newCh !== prevCh) { if (newCh < prevCh) return; }
      else if (!isNaN(prevAt) && !isNaN(newAt) && newAt < prevAt) return;
      // 이 요청에 없는 값(빈칸)으로 이미 있는 값을 지우지 않는다 (예: 순서 배정 전의 gc_start)
      ['SequenceIndex', 'SessionOrdinal', 'UnitOrder', 'ItemsInCombo'].forEach(function (k) {
        if (row[k] === '' && tGet_(t, idx, k) !== '') delete row[k];
      });
      var same = (isNaN(prevAt) ? isNaN(newAt) : prevAt === newAt) &&
        ['ChosenCombo', 'ChoiceSec', 'DetailsOpened', 'PickChanges', 'UnitOrder', 'SequenceIndex', 'ItemsInCombo'].every(function (k) {
          return !(k in row) || String(gcCellText_(tGet_(t, idx, k))) === String(gcCellText_(row[k]));
        });
      if (same) return;
    }
    tWrite_(t, idx, row);
    n++;
  });
  return n;
}

/**
 * 세트 v11 (모듈형, 백엔드 v9.6~): 사이트가 요청마다 싣는 답변별 평가한 조합 전체 (choices[].combos = [{combo, chosen_at, choice_ms}])를
 * 조합마다 1행으로 (upsert SessionId + UnitKey + ChosenCombo; Flow = mod). 평가한 조합은 되돌리지 않으므로 같은 행이 다시 오면 값이 다를 때만 덮어쓴다.
 * UnitOrder · ChosenAt 은 사이트 값, PickChanges 는 쓰지 않음 (빈칸). → 새로 쓰거나 바꾼 행 수
 */
function gcWriteChoicesMod_(ss, db, p, list) {
  var rec = p._set || gcSetData_(p.set_id);
  var partUnits = rec.exact ? (gcParts_(rec.data)[gcPart_(p)] || null) : null;
  var t = table_(ss, db, GC_SHEET.CHOICES, gcChoiceHeaders_());
  var ev = gcEvalCols_(p), n = 0, seen = {};
  list.slice(0, 16).forEach(function (c) {
    if (!c || typeof c !== 'object') return;
    var unit = short_(c.unit, 40);
    if (!unit) return;
    var u = rec.exact && rec.data.units ? (rec.data.units[unit] || null) : null;
    if (rec.exact && (!u || (partUnits && partUnits.indexOf(unit) < 0))) return;
    var order = gcNum_(c.unit_order);
    if (order === '' && p.order && p.order.length && p.order.indexOf(unit) >= 0) order = p.order.indexOf(unit) + 1;
    (Array.isArray(c.combos) ? c.combos : []).slice(0, 9).forEach(function (x) {
      var combo = gcNum_(x && x.combo);
      if (combo === '' || combo < 1 || combo !== Math.floor(combo)) return;
      if (rec.exact && gcUnitCombos_(u).indexOf(combo) < 0) return;
      var key = unit + '\u0001' + combo;
      if (Object.prototype.hasOwnProperty.call(seen, key)) return;
      seen[key] = 1;
      var opened = [];
      (Array.isArray(x.details_opened) ? x.details_opened : []).forEach(function (d) {
        var k = gcNum_(d);
        if (k !== '' && k >= 1 && k <= 9 && k === Math.floor(k) && opened.indexOf(k) < 0) opened.push(k);
      });
      opened.sort(function (a, b) { return a - b; });
      var row = {
        ServerUpdatedAt: new Date(), SessionId: p.session_id, IsTest: !!p.is_test,
        EvaluatorName: ev.EvaluatorName, EvaluatorCode: ev.EvaluatorCode, EvaluatorId: ev.EvaluatorId, Part: gcPart_(p),
        SequenceIndex: gcNum_(p.sequence_index), SessionOrdinal: ev.SessionOrdinal, UnitOrder: order, UnitKey: unit,
        PatientId: (u && u.patient) || unit.split('_')[0], Model: (u && u.model) || unit.split('_').slice(1).join('_'),
        ChosenCombo: combo, CdssFirst: combo === 1, ChosenAt: short_(x.chosen_at, 40), ChoiceSec: gcSec_(x.choice_ms),
        DetailsOpened: opened.join(';'), PickChanges: 0, ItemsInCombo: u ? gcComboCount_(u, combo) : '',
        AppVersion: short_(p.app_version, 80), DataVersion: short_(p.data_version, 80), BackendVersion: GC_BACKEND_VERSION,
        UiLang: uiLang_(p.ui_lang), SetId: setId_(p.set_id), Flow: 'mod'
      };
      var idx = tFind_(t, { SessionId: p.session_id, UnitKey: unit, ChosenCombo: combo });
      if (idx >= 0) {
        ['SequenceIndex', 'SessionOrdinal', 'UnitOrder', 'ItemsInCombo'].forEach(function (k) {
          if (row[k] === '' && tGet_(t, idx, k) !== '') delete row[k];
        });
        var same = ['ChosenAt', 'ChoiceSec', 'DetailsOpened', 'UnitOrder', 'SequenceIndex', 'ItemsInCombo', 'Flow'].every(function (k) {
          return !(k in row) || String(gcCellText_(tGet_(t, idx, k))) === String(gcCellText_(row[k]));
        });
        if (same) return;
      }
      tWrite_(t, idx, row);
      n++;
    });
  });
  return n;
}

/**
 * GC_Sessions 의 조합 선택 열 (audit_check 세션): GC_Choices 에 있는 이 세션의 선택(모델 순서대로) →
 * { Choices: '1:P051_claude=C2 > 2:P051_gpt=C1', ChoicesN, ItemsTotal = 고른 조합의 판정 수 합 }.
 * 선택이 없으면 ItemsTotal 빈칸 (판정 수는 조합을 골라야 정해짐). 판정 수는 서버가 읽은 세트 자료로 (못 읽었으면 ItemsInCombo).
 */
function gcAcSessCols_(ss, db, p) {
  var rec = p._set || gcSetData_(p.set_id);
  var t = table_(ss, db, GC_SHEET.CHOICES, gcChoiceHeaders_());
  var cs = t.map.SessionId, list = [], byUnit = {};
  t.rows.forEach(function (r, i) {
    if (!cs || String(r[cs - 1]) !== String(p.session_id)) return;
    var unit = String(tGet_(t, i, 'UnitKey')), combo = gcNum_(tGet_(t, i, 'ChosenCombo'));
    if (!unit || combo === '') return;
    var u = rec.exact && rec.data.units ? rec.data.units[unit] : null;
    var n = u ? gcComboCount_(u, combo) : gcNum_(tGet_(t, i, 'ItemsInCombo'));
    // 세트 v11 (Flow = mod, 백엔드 v9.6~): 한 답변에 조합마다 1행 → 한 항목으로 묶어 조합 목록 · 판정 수 합
    if (String(tGet_(t, i, 'Flow')) === 'mod') {
      if (Object.prototype.hasOwnProperty.call(byUnit, unit)) {
        var e = byUnit[unit];
        if (e.combos.indexOf(combo) < 0) { e.combos.push(combo); e.n = (e.n === '' || n === '') ? '' : e.n + n; }
        return;
      }
      byUnit[unit] = { order: gcNum_(tGet_(t, i, 'UnitOrder')), unit: unit, combos: [combo], n: n };
      list.push(byUnit[unit]);
      return;
    }
    list.push({ order: gcNum_(tGet_(t, i, 'UnitOrder')), unit: unit, combos: [combo], n: n });
  });
  list.sort(function (a, b) {
    var x = a.order === '' ? 99 : a.order, y = b.order === '' ? 99 : b.order;
    return (x - y) || (a.unit < b.unit ? -1 : a.unit > b.unit ? 1 : 0);
  });
  var total = list.length && list.every(function (x) { return x.n !== ''; }) ? list.reduce(function (s, x) { return s + x.n; }, 0) : '';
  return {
    Choices: list.map(function (x) { return (x.order === '' ? '?' : x.order) + ':' + x.unit + '=C' + x.combos.join('+C'); }).join(' > '),
    ChoicesN: list.length, ItemsTotal: total
  };
}

/**
 * 표(위 머리말)로 정한 전문의 판정 → { v: 판정 | '', source: 'agree' | 'reason' | 'explicit' | '' }.
 * kind = 서버의 감사 종류(gcAuditKind_), agree = 감사 의견에 동의(true/false/null), code = 비동의 이유 code 하나.
 */
function gcAcDerive_(kind, agree, code, rater, final) {
  if (agree === true) return { v: (kind === 'major' ? final : rater) || '', source: 'agree' };
  if (agree !== false || !code) return { v: '', source: '' };
  if (code === 'other') return { v: '', source: 'explicit' };
  var neg = rater === 'met' ? 'deducted' : rater === 'deducted' ? 'met' : '';
  var T = {
    major: { wrong_correction: rater, minor_enough: rater, wrong_target: 'not_applicable', wrong_reason: final, misread: rater },
    minor: { no_problem: rater, needs_change: neg, wrong_reason: rater },
    ok: { missed_verdict: neg, missed_basis: rater }
  };
  var row = T[kind] || {};
  if (!Object.prototype.hasOwnProperty.call(row, code)) return { v: '', source: '' };
  if (row[code] && GC_VERDICTS.indexOf(row[code]) >= 0) return { v: row[code], source: 'reason' };
  // V_r 가 not_applicable → '판정도 바꿔야 함' · '판정 오류를 놓침' 은 전문의가 판정을 직접 고른다
  return { v: '', source: (code === 'needs_change' || code === 'missed_verdict') && rater === 'not_applicable' ? 'explicit' : '' };
}

/**
 * audit_check 판정의 전문의 판정 · 그 출처 · 사이트 값 확인. ar = 서버의 감사 종류 목록으로 확인한 이유 (gcReasonCodes_).
 * → { phys, source, notes[] } (notes 는 ClientMismatch 에 덧붙임)
 */
function gcAcVerdict_(j, m, kind, rater, final, ar) {
  var notes = [];
  var agree = typeof j.audit_agree === 'boolean' ? j.audit_agree : null;
  if (agree === null) notes.push('audit_agree 없음');
  var code = '';
  if (agree === false) {
    if (ar.codes.length === 1) code = ar.codes[0];
    else if (ar.codes.length > 1) notes.push('이유 code ' + ar.codes.length + '개 (하나만 고르는 문항): ' + ar.codes.join(','));
    else if (!ar.unknown.length) notes.push('비동의인데 이유 없음');
  }
  var der = gcAcDerive_(kind, agree, code, rater, final);
  var site = GC_VERDICTS.indexOf(j.phys_verdict) >= 0 ? j.phys_verdict : '';
  var phys = site || der.v;
  if (!site && der.v) notes.push('phys_verdict 없음 — 서버가 표로 정함 ' + der.v);
  if (site && der.v && site !== der.v) notes.push('phys_verdict(사이트) ' + site + ' ≠ 표 ' + der.v);
  if (!phys && der.source === 'explicit') notes.push('직접 고르는 판정(기타)인데 phys_verdict 없음');
  var rawSrc = j.verdict_source;
  var siteSrc = GC_VERDICT_SOURCES.indexOf(rawSrc) >= 0 ? rawSrc : '';
  if (!siteSrc && rawSrc !== undefined && rawSrc !== null && rawSrc !== '') notes.push('모르는 verdict_source ' + short_(rawSrc, 20));
  if (siteSrc && der.source && siteSrc !== der.source) notes.push('verdict_source(사이트) ' + siteSrc + ' ≠ ' + der.source);
  if (j.audit_kind && String(j.audit_kind) !== kind) notes.push('audit_kind(사이트) ' + short_(j.audit_kind, 12) + ' ≠ ' + kind);
  if (m && m.id && j.kind && String(j.kind) !== GC_AC_KIND) notes.push('kind(사이트) ' + short_(j.kind, 20) + ' ≠ ' + GC_AC_KIND);
  return { phys: phys, source: phys ? (siteSrc || der.source) : '', notes: notes };
}

/**
 * audit_check 판정, 두 질문 문항 (사이트 v7.1~, 백엔드 v9.3~): 전문의 판정은 질문 1 의 답(gcWriteJudgment_ 가 다른 두 질문 문항과 같이 정함,
 * VerdictSource q1). 여기서는 사이트 값만 확인 → { notes[] } (ClientMismatch 에 덧붙임)
 */
function gcAcQ1_(j, m, kind) {
  var notes = [];
  if (typeof j.audit_agree !== 'boolean') notes.push('audit_agree 없음');
  if (j.audit_kind && String(j.audit_kind) !== kind) notes.push('audit_kind(사이트) ' + short_(j.audit_kind, 12) + ' ≠ ' + kind);
  if (m && m.id && j.kind && String(j.kind) !== GC_AC_KIND) notes.push('kind(사이트) ' + short_(j.kind, 20) + ' ≠ ' + GC_AC_KIND);
  return { notes: notes };
}

/** 판정의 칸: 세트 자료 item.cell → 없으면 감사 종류 · 분류 · AI 채점 판정으로 (select_audit_check.py 와 같은 규칙) */
function gcAcCell_(m, kind) {
  var c = String((m && m.cell) || '');
  if (c) return c;
  if (kind === 'major') return 'major';
  if (kind === 'minor') return String((m && m.audit_category) || '') === '인용 불일치' ? 'minor-quote' : 'minor-content';
  return (m && m.rater_verdict) === 'deducted' ? 'met-ok' : 'notmet-ok';
}

function gcAcCellKo_(c) {
  for (var i = 0; i < GC_AC_CELLS.length; i++) if (GC_AC_CELLS[i][0] === c) return GC_AC_CELLS[i][1];
  return c;
}

// ============================================================
// SUMMARY [7-1]–[7-6] (GC_Summary, buildGcSummary → gc_summary_)
// ============================================================
/** 조합 선택 (GC_Choices): 테스트 · 파일럿(Wave=pilot) 세션 제외, 전문의 × 세트 × 답변마다 가장 최근 선택 1건. all = 제외 후 모든 행 */
function gc_acChoices_(G) {
  var rows = (G.C && G.C.rows) || [], by = {}, all = [];
  rows.forEach(function (o, i) {
    var sid = sm_str_(o.SessionId), unit = sm_str_(o.UnitKey), combo = sm_num_(o.ChosenCombo);
    if (!sid || !unit || !sm_fin_(combo)) return;
    var s = sm_has_(G.sessBy, sid) ? G.sessBy[sid] : null;
    if (((s && s.isTest) || sm_bool_(o.IsTest) === true) && !G.includeTests) return;
    if (s && (s.pilot || s.pilotPart)) return;
    var code = sm_str_(o.EvaluatorCode) || (s ? s.code : ''), evId = sm_str_(o.EvaluatorId) || (s ? s.evId : '');
    var c = {
      o: o, i: i, sid: sid, unit: unit, combo: combo, setId: gcSetId_(sm_str_(o.SetId) || (s ? s.setId : '')),
      part: sm_str_(o.Part) || (s ? s.part : ''), model: sm_str_(o.Model), ident: gc_ident_(G, code, evId, sid),
      at: sm_time_(o.ChosenAt), upd: sm_time_(o.ServerUpdatedAt), sec: sm_num_(o.ChoiceSec)
    };
    c.mod = sm_str_(o.Flow) === 'mod';
    all.push(c);
    var k = c.ident + '\u0001' + c.setId + '\u0001' + unit;
    if (!sm_has_(by, k)) { by[k] = c; return; }
    // 세트 v11 (모듈형 — 평가한 조합마다 1행): 같은 세션 안에서는 먼저 고른 조합이 [7-1] 의 '고른 조합' (전문의 자신의 선택; 더 평가한
    // 조합은 추가 평가), 다른 세션끼리는 이전과 같이 가장 최근 세션
    if (c.mod && by[k].mod && c.sid === by[k].sid) { if (gc_later_(by[k], c)) by[k] = c; return; }
    if (gc_newerRow_(G, c, c.sid, by[k], by[k].sid)) by[k] = c;
  });
  // evaluated[전문의 × 세트 × 답변] = [평가한 조합] (세트 v11): [7-1] 에 든 선택의 세션이 평가한 조합 모두 (v7–v10 = 없음 → latest 의 조합 1개)
  var evaluated = {};
  all.forEach(function (c) {
    var k = c.ident + '\u0001' + c.setId + '\u0001' + c.unit;
    if (c.mod && sm_has_(by, k) && by[k].sid === c.sid) { (evaluated[k] = evaluated[k] || []); if (evaluated[k].indexOf(c.combo) < 0) evaluated[k].push(c.combo); }
  });
  return { latest: Object.keys(by).map(function (k) { return by[k]; }), all: all, evaluated: evaluated };
}
/**
 * 같은 전문의의 두 행(조합 선택 · 판정) 중 a 가 더 최근인가 (백엔드 v9.4~): 「처음부터 다시 하기」로 이어진 두 세션(RestartOf 사슬)이면 기기
 * 시계와 무관하게 다시 시작한 세션의 행 (리뷰 결과: 시계가 뒤로 간 기기에서 버린 세션의 선택 · 답이 남았다). 그 밖에는 이전과 같이
 * 기기 시각(ChosenAt · AnsweredAt) → 서버 시각 → 행 순서 (gc_later_). 시계가 정상이면 다시 시작한 세션의 행이 늘 나중이므로 결과는 같다
 */
function gc_newerRow_(G, a, sa, b, sb) {
  if (sa && sb && sa !== sb) {
    if (gc_restartOf_(G, sa, sb)) return true;
    if (gc_restartOf_(G, sb, sa)) return false;
  }
  return gc_later_(a, b);
}
/** 세션 a 가 「처음부터 다시 하기」로 세션 b 를 (사슬을 거쳐서라도) 대체했는가 — GC_Sessions.RestartOf 를 따라감 */
function gc_restartOf_(G, a, b) {
  var seen = {}, x = a;
  for (var n = 0; n < 100 && x && !sm_has_(seen, x); n++) {
    seen[x] = 1;
    var s = sm_has_(G.sessBy, x) ? G.sessBy[x] : null;
    var r = s ? sm_str_(s.row && s.row.RestartOf) : '';
    if (!r) return false;
    if (r === b) return true;
    x = r;
  }
  return false;
}

/** AI 감사 확인 Part 의 묶음 [{ key, label, units: [UnitKey] }]: 세트 자료의 Part (첫 순서의 답변 순) + 선택에만 있는 Part */
function gc_acParts_(G, CH) {
  var out = [];
  G.partKeys.forEach(function (pk) {
    var ac = pk.units.some(function (k) { return G.units.some(function (u) { return u.set === pk.set && u.key === k && u.ac; }); });
    if (ac) out.push({ key: pk.key, label: pk.label, units: pk.units.slice() });
  });
  CH.forEach(function (c) {
    var key = c.setId + '\u0001' + c.part, P = null;
    out.forEach(function (x) { if (x.key === key) P = x; });
    if (!P) { P = { key: key, label: (G.multi ? c.setId + ' · ' : '') + 'Part ' + c.part, units: [] }; out.push(P); }
    if (P.units.indexOf(c.unit) < 0) P.units.push(c.unit);
  });
  return out;
}

/** 가중 비율: Σ w·[f] / Σ w (w = 판정의 N/n; 가중치가 없는 판정은 1) */
function gc_wRate_(arr, f) {
  var sw = 0, sx = 0;
  arr.forEach(function (v) { var w = v.item.weight === '' ? 1 : v.item.weight; sw += w; if (f(v)) sx += w; });
  return sw ? r3_(sx / sw) : '';
}
function gc_wSum_(arr) { return sm_round_(arr.reduce(function (a, v) { return a + (v.item.weight === '' ? 1 : v.item.weight); }, 0), 2); }

/**
 * AI 감사 확인 판정 중 [7-2]–[7-6] 에 넣을 것: 전문의 × 판정 최신 1건(G.counted) 가운데, 그 전문의가 그 답변에서 가장 최근에 고른 조합
 * ([7-1] 과 같은 기준, CH = gc_acChoices_().latest)의 판정. 「처음부터 다시 하기」로 같은 답변의 다른 조합을 고른 전문의의 이전 조합 판정은
 * 빼고 그 수를 돌려준다 (GC_Judgments · GC_Adjudication · [3] 에는 남음). 조합 선택 행이 없는 판정은 넣는다.
 */
function gc_acCurrent_(G, CH, evaluated) {
  var cur = {}, superseded = [];
  evaluated = evaluated || {};
  CH.forEach(function (c) {
    var k = c.ident + '\u0001' + c.setId + '\u0001' + c.unit;
    cur[k] = sm_has_(evaluated, k) ? evaluated[k] : [c.combo];   // 세트 v11: 평가한 조합 모두
  });
  var A = G.counted.filter(function (v) {
    if (!v.item.ac) return false;
    var k = v.ident + '\u0001' + v.item.set + '\u0001' + v.item.unit.key, cb = sm_num_(v.item.m.combo);
    if (sm_has_(cur, k) && sm_fin_(cb) && cur[k].indexOf(cb) < 0) { superseded.push(v); return false; }
    return true;
  });
  return { A: A, superseded: superseded };
}

/**
 * [7-1]–[7-6] AI 감사 확인 (세트 v7~, kind audit_check). 대상 = 테스트 · 파일럿 외 세션의 audit_check 판정, 전문의 × 판정 최신 1건
 * (G.counted) 중 그 전문의가 그 답변에서 가장 최근에 고른 조합의 판정 (gc_acCurrent_). AI 감사 확인 세트를 읽었거나 조합 선택이 있을
 * 때만 만든다 (그 밖의 요약은 이전과 같음).
 */
function gc_v7_(o, G) {
  var chs = gc_acChoices_(G), CH = chs.latest;
  if (!G.items.some(function (it) { return it.ac; }) && !CH.length) return;
  G.acBlock = true;
  var cur = gc_acCurrent_(G, CH, chs.evaluated), A = cur.A;
  var Aq = A.filter(function (v) { return v.aAgree !== null; });   // 확인 질문의 답이 있는 판정
  var pct = function (x, n) { return n ? r3_(x / n) : ''; };
  var ci = function (x, n) { var c = sm_wilson_(x, n); return [r3_(c[0]), r3_(c[1])]; };
  var nEv = function (arr) { return sm_uniq_(arr.map(function (v) { return v.ev.ident; })).length; };
  var models = sm_uniq_(G.items.filter(function (it) { return it.ac; }).map(function (it) { return it.model; })
    .concat(A.map(function (v) { return v.item.model; })));
  var mgroups = models.map(function (md) { return [md || '(없음)', function (v) { return v.item.model === md; }]; });
  if (models.length > 1) mgroups.push(['전체', function () { return true; }]);
  var cellIn = function (cells) { return function (v) { return cells.indexOf(v.item.cell) >= 0; }; };
  // 백엔드 v9.4~: [7-2]–[7-6] 의 판정이 둘 이상의 세트에서 오면 (예: v7 에서 시작한 세션의 답 + v8) 세트별로 나눈다 — 표본 설계 · 가중치(N/n)가
  // 세트마다 다르고, 같은 전문의가 두 세트에서 같은 판정 id 에 답하면 한 표 안에서 두 번 세게 되므로. 줄 이름 앞에 'v8 · ' ([7-1] 의 Part 와 같음).
  // 세트가 하나면 이전과 같은 표 (줄 이름 그대로, 모델 묶음 = mgroups)
  var setOrd = G.sets.map(function (st) { return st.id; });
  var setIds = sm_uniq_(A.map(function (v) { return v.item.set; })).sort(function (a, b) {
    var ia = setOrd.indexOf(a), ib = setOrd.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (a < b ? -1 : a > b ? 1 : 0);
  });
  var SG = setIds.length > 1 ? setIds.map(function (sid) {
    var ms = sm_uniq_(G.items.filter(function (it) { return it.ac && it.set === sid; }).map(function (it) { return it.model; })
      .concat(A.filter(function (v) { return v.item.set === sid; }).map(function (v) { return v.item.model; })));
    var mg = ms.map(function (md) { return [md || '(없음)', function (v) { return v.item.model === md; }]; });
    if (ms.length > 1) mg.push(['전체', function () { return true; }]);
    return { pre: sid + ' · ', sid: sid, models: ms, mg: mg, f: function (v) { return v.item.set === sid; } };
  }) : [{ pre: '', sid: null, models: models, mg: mgroups, f: function () { return true; } }];
  var dSets = setIds.length ? setIds : setOrd.filter(function (sid) {   // 설계 주석의 세트: 표에 나온 세트, 판정이 없으면 AI 감사 확인 세트 중 첫(최신) 세트
    return G.items.some(function (it) { return it.ac && it.set === sid; });
  }).slice(0, 1);
  // 묶음(sg)의 칸 (백엔드 v9.5~): 그 세트의 자료(세트가 하나면 설계 주석의 세트)와 판정에 있는 칸, GC_AC_CELLS 순서. only = 이 칸들 중에서만.
  //   자료도 판정도 없으면 v7 · v8 의 다섯 칸
  var sgCells = function (sg, only) {
    var ss = sg.sid === null ? dSets : [sg.sid], seen = {};
    G.items.forEach(function (it) { if (it.ac && ss.indexOf(it.set) >= 0 && it.cell) seen[it.cell] = 1; });
    A.filter(sg.f).forEach(function (v) { if (v.item.cell) seen[v.item.cell] = 1; });
    var out = GC_AC_CELLS.map(function (c) { return c[0]; }).filter(function (c) { return sm_has_(seen, c); });
    if (!out.length) out = ['major', 'minor-content', 'minor-quote', 'met-ok', 'notmet-ok'];
    return only ? out.filter(function (c) { return only.indexOf(c) >= 0; }) : out;
  };

  // [7-1] 조합 선택
  var parts = gc_acParts_(G, CH);
  var combos = [1, 2, 3];
  CH.forEach(function (c) { if (combos.indexOf(c.combo) < 0) combos.push(c.combo); });
  combos.sort(function (a, b) { return a - b; });
  o.title('[7-1] 조합 선택 — AI 감사 확인 Part (세트 v7~): CDSS 모델(답변)마다 전문의가 고른 처방 조합 (전문의 × 답변, 가장 최근 선택; 세트 v11 은 먼저 고른 조합 — 더 평가한 조합의 판정은 [7-2]–[7-6] 에 들어감)');
  // n = 선택 수 (전문의 × 답변, 가장 최근 선택 1건): 답변 줄은 그 답변을 고른 전문의 수, (Part 전체) · 전체 줄은 전문의 × 답변 수 —
  //   그래서 머리글은 'n (선택)', 전문의 수는 맨 오른쪽 열 (백엔드 v9.4~, 리뷰 결과: 'n (전문의)' 가 합계 줄에서 맞지 않았다)
  var head = ['Part', '답변 (UnitKey)', '모델', 'n (선택)'];
  combos.forEach(function (k) { head.push('조합 ' + k + ' n', '조합 ' + k + ' %'); });
  o.head(head.concat(['조합 1 (CDSS 첫 제시) 비율', '95% CI 하한', '95% CI 상한', '선택 행 n (세션 모두)', '선택 시간 중앙값 (초)', '전문의 n']));
  var chRow = function (label, unitLabel, model, arr, allArr) {
    var n = arr.length, r = [label, unitLabel, model, n];
    combos.forEach(function (k) { var x = arr.filter(function (c) { return c.combo === k; }).length; r.push(x, pct(x, n)); });
    var one = arr.filter(function (c) { return c.combo === 1; }).length;
    var secs = arr.map(function (c) { return c.sec; }).filter(sm_fin_);
    o.add(r.concat([pct(one, n)]).concat(ci(one, n)).concat([allArr.length, secs.length ? sm_round_(median_(secs), 1) : '',
      sm_uniq_(arr.map(function (c) { return c.ident; })).length]));
  };
  var modelOf = function (setId, unit) {
    var md = '';
    G.units.forEach(function (u) { if (u.set === setId && u.key === unit) md = u.model; });
    if (!md) CH.forEach(function (c) { if (c.setId === setId && c.unit === unit && c.model) md = c.model; });
    return md;
  };
  parts.forEach(function (P) {
    var inP = function (c) { return c.setId + '\u0001' + c.part === P.key; };
    P.units.forEach(function (k) {
      var setId = P.key.split('\u0001')[0];
      chRow(P.label, k, modelOf(setId, k), CH.filter(function (c) { return inP(c) && c.unit === k; }),
        chs.all.filter(function (c) { return inP(c) && c.unit === k; }));
    });
    chRow(P.label, '(Part 전체)', '', CH.filter(inP), chs.all.filter(inP));
  });
  // 전체 줄: 세트가 둘 이상이면 세트마다 ('v8 · 전체' — 세트마다 답변 · 환자 구성이 달라 한데 모으지 않음; 백엔드 v9.4~, 리뷰 결과)
  var chSets = sm_uniq_(CH.map(function (c) { return c.setId; })).sort(function (a, b) {
    var so = G.sets.map(function (st) { return st.id; }), ia = so.indexOf(a), ib = so.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (a < b ? -1 : a > b ? 1 : 0);
  });
  var totGroups = chSets.length > 1 ? chSets.map(function (sid) { return [sid + ' · 전체', function (c) { return c.setId === sid; }]; })
    : (parts.length > 1 ? [['전체', function () { return true; }]] : []);
  totGroups.forEach(function (tg) {
    var inS = tg[1], CHs = CH.filter(inS), alls = chs.all.filter(inS);
    var ms = sm_uniq_(CHs.map(function (c) { return modelOf(c.setId, c.unit); }));
    models.forEach(function (md) {
      if (chSets.length > 1 && ms.indexOf(md) < 0) return;   // 세트별 전체: 그 세트의 모델만
      var f = function (c) { return modelOf(c.setId, c.unit) === md; };
      chRow(tg[0], '(모델별)', md || '(없음)', CHs.filter(f), alls.filter(f));
    });
    chRow(tg[0], '', '', CHs, alls);
  });
  o.note('조합 1 = CDSS 가 처음 제시한 조합(답변의 첫 조합). 화면은 조합 이름(1순위 등)을 보이지 않고 "조합 1 · 2 · 3" 과 약물 · 처방만 보입니다. ' +
    'n = 선택 수: 전문의 × 답변마다 가장 최근 선택 1건(같은 전문의가 처음부터 다시 해서 다시 고르면 다시 시작한 세션의 선택, 그 밖에는 ChosenAt) — ' +
    '답변 줄은 그 답변을 고른 전문의 수, (Part 전체) · 전체 줄은 전문의 × 답변 수(전문의 수는 맨 오른쪽 열). 선택 행 n = 모든 세션의 선택(GC_Choices 행). ' +
    'CI = Wilson (조합 1 비율의 기댓값은 무작위 선택이면 1/3; 합계 줄은 한 전문의의 여러 선택을 독립으로 본 근사).');
  o.gap();

  // [7-2] AI 감사 이의(✗ · △)의 타당성
  // 칸 줄: 그 세트(묶음)의 자료 · 판정에 있는 칸만 (v7 · v8 = major · minor-content · minor-quote, v9 = major · met-minor · notmet-minor)
  var objCats = function (sg) {
    return sgCells(sg, GC_AC_OBJ).map(function (c) { return [c, gcAcCellKo_(c), cellIn([c])]; })
      .concat([['obj', '이의 전체 (✗ + △)', cellIn(GC_AC_OBJ)]]);
  };
  o.title('[7-2] AI 감사 이의(✗ · △)의 타당성 — 전문의가 AI 감사 의견에 동의한 비율, 감사 칸 × 모델 (전문의 × 판정 최신 1건)');
  o.head(['감사 칸', '모델', '판정 n', '전문의 n', '동의 n', '동의율', '95% CI 하한', '95% CI 상한', '가중 동의율 (N/n)', '가중치 합']);
  SG.forEach(function (sg) {
    objCats(sg).forEach(function (cat) {
      sg.mg.forEach(function (g) {
        var arr = Aq.filter(sg.f).filter(cat[2]).filter(g[1]), a = arr.filter(function (v) { return v.aAgree === true; }).length;
        o.add([sg.pre + cat[1], g[0], arr.length, nEv(arr), a, pct(a, arr.length)].concat(ci(a, arr.length))
          .concat([gc_wRate_(arr, function (v) { return v.aAgree === true; }), arr.length ? gc_wSum_(arr) : '']));
      });
    });
  });
  o.sub('[7-2] (이어서) AI 감사 이의에 동의하지 않은 이유 — 질문 2 의 이유 (사이트 v7.1~ 은 여럿 고를 수 있어 합이 1 을 넘을 수 있음; ' +
    '비율의 분모 = 그 칸의 비동의 판정 수)');
  o.head(['감사 칸', '이유', 'code', 'n', '비율', '분모 (비동의 n)'].concat(models.map(function (md) { return '모델 ' + (md || '(없음)') + ' n'; })));
  SG.forEach(function (sg) {
    objCats(sg).slice(0, -1).forEach(function (cat) {
      var dis = Aq.filter(sg.f).filter(cat[2]).filter(function (v) { return v.aAgree === false; });
      GC_REASONS.audit[cat[0] === 'major' ? 'major' : 'minor'].forEach(function (x) {
        var hit = dis.filter(function (v) { return v.aCodes.indexOf(x[0]) >= 0; });
        o.add([sg.pre + cat[1], x[1], x[0], hit.length, pct(hit.length, dis.length), dis.length]
          .concat(models.map(function (md) { return hit.filter(function (v) { return v.item.model === md; }).length; })));
      });
    });
  });
  o.note('동의 = 질문 2 "AI 감사의 의견에 동의하십니까?" 에 동의 — AI 감사의 이의가 맞다고 본 판정(✗: 감사의 보정 판정, △: 근거의 오류 지적). ' +
    '이의 전체 = ✗ + △ (세트 v7 · v8: △ 내용 + △ 인용; 세트 v9: △ 를 AI 채점 판정 감점 · 감점 없음으로 나눔). "기타" 내용 원문은 ' +
    'GC_Judgments.AuditOther 와 GC_Adjudication.Comments ([감사 기타]).');
  o.note('[7-2]–[7-6] 의 판정 = 전문의 × 판정 최신 1건 중 그 전문의가 그 답변(모델)에서 가장 최근에 고른 조합의 판정 ([7-1] 과 같은 선택). ' +
    '조합을 바꾸면(세트 v8~: 고른 뒤에도 바꿀 수 있음) 또는 「처음부터 다시 하기」 뒤 같은 답변에서 다른 조합을 고르면 이전 조합의 판정은 뺍니다' +
    (cur.superseded.length ? ' — 이번 집계에서 뺀 판정 ' + cur.superseded.length + '건 (전문의 ' + nEv(cur.superseded) + '명; GC_Judgments · GC_Adjudication · [3] 에는 남음).' : '.'));
  if (SG.length > 1) {
    o.note('[7-2]–[7-6] 은 세트별로 나눕니다 (' + setIds.join(' · ') + '; 줄 이름 앞의 세트) — 세트마다 뽑은 판정 · 가중치(N/n)가 다르고, ' +
      '같은 전문의가 두 세트에서 같은 판정에 답했을 수 있어 합치지 않습니다. 이전 세트의 판정 = 그 세트로 시작한 세션이 그 세트로 마친(또는 보낸) 답.');
  }
  o.gap();

  // [7-3] ✓ 확인
  var okCats = [['ok', '✓ 전체', cellIn(GC_AC_OK)], ['met-ok', gcAcCellKo_('met-ok'), cellIn(['met-ok'])], ['notmet-ok', gcAcCellKo_('notmet-ok'), cellIn(['notmet-ok'])]];
  var has = function (code) { return function (v) { return v.aAgree === false && v.aCodes.indexOf(code) >= 0; }; };
  o.title('[7-3] AI 감사가 문제 없다고 본 판정(✓) 확인 — 동의 = 문제 없음, 판정 오류를 놓침 = missed_verdict, 근거 문제를 놓침 = missed_basis');
  o.head(['감사 칸', '모델', '판정 n', '전문의 n', '동의 n', '동의율', '95% CI 하한', '95% CI 상한',
    '판정 오류를 놓침 n', '비율', '95% CI 하한', '95% CI 상한', '근거 문제를 놓침 n', '비율', '기타 n', '비율',
    '가중 동의율', '가중 판정 오류를 놓침 비율', '가중 근거 문제를 놓침 비율',
    '질문 1 판정 n', '전문의 판정 ≠ AI 채점 판정 n', '비율', '95% CI 하한', '95% CI 상한', '가중 비율']);
  var diffR = function (v) { return v.v !== '' && v.v !== v.item.rater; };
  SG.forEach(function (sg) { okCats.forEach(function (cat) {
    sg.mg.forEach(function (g) {
      var arr = Aq.filter(sg.f).filter(cat[2]).filter(g[1]), n = arr.length;
      var a = arr.filter(function (v) { return v.aAgree === true; }).length;
      var mv = arr.filter(has('missed_verdict')).length, mb = arr.filter(has('missed_basis')).length, ot = arr.filter(has('other')).length;
      // 질문 1 (사이트 v7.1~): 전문의 판정이 AI 채점 판정과 다른 ✓ 판정 = AI 감사가 놓친 판정 오류 (전문의 판정 기준)
      var q1 = A.filter(sg.f).filter(cat[2]).filter(g[1]).filter(function (v) { return v.two && v.v !== ''; }), dr = q1.filter(diffR).length;
      o.add([sg.pre + cat[1], g[0], n, nEv(arr), a, pct(a, n)].concat(ci(a, n)).concat([mv, pct(mv, n)]).concat(ci(mv, n))
        .concat([mb, pct(mb, n), ot, pct(ot, n), gc_wRate_(arr, function (v) { return v.aAgree === true; }),
          gc_wRate_(arr, has('missed_verdict')), gc_wRate_(arr, has('missed_basis'))])
        .concat([q1.length, q1.length ? dr : '', pct(dr, q1.length)]).concat(q1.length ? ci(dr, q1.length) : ['', ''])
        .concat([q1.length ? gc_wRate_(q1, diffR) : '']));
    });
  }); });
  o.note('판정 오류를 놓침 비율 = AI 감사가 문제 없다고 본 판정 중 전문의가 AI 채점의 판정이 틀렸다고 본 비율 — 감사가 표시하지 않은 판정을 ' +
    'AI 판정 그대로 쓰는 방식의 위험 추정에 씁니다(0건이어도 95% CI 상한을 함께 보고). ✓ 는 조금만 뽑으므로 가중치(N/n)가 큽니다 — ' +
    gc_acDesignNote_(dSets, 'ok') + ' 오른쪽 끝 "전문의 판정 ≠ AI 채점 판정" = 질문 1(AI 채점)의 답으로 정한 ' +
    '전문의 판정이 AI 채점과 다른 ✓ 판정(사이트 v7.1~ 의 두 질문 문항; 감사 의견을 보기 전의 판단은 [7-4] 의 "감사 후 질문 1 변경") — 감사가 놓친 판정 오류의 ' +
    '직접 추정이며, 질문 2 의 "판정 오류를 놓침" 이유와 함께 봅니다.');
  o.gap();

  // [7-4] 전문의 판정 vs AI 최종 판정
  o.title('[7-4] 전문의 판정과 AI 최종 판정 — Agree = 전문의 판정(질문 1)이 AI 감사 반영 판정(AIFinal)과 같음, 감사 칸별 (+ 질문 1 · AI 채점 동의)');
  o.head(['구분', '판정 n', '전문의 n', 'AI 최종과 같음 n (Agree)', '비율', '95% CI 하한', '95% CI 상한', '가중 비율',
    'AI 채점 판정과 같음 n', '비율', '가중 비율', '전문의 판정: 충족', '감점', '채점 대상 아님',
    '판정 출처: 동의 (agree)', '이유 (reason)', '직접 고름 (explicit)',
    '판정 출처: 질문 1 (q1)', '질문 1 (AI 채점) 동의 n', '동의율', '95% CI 하한', '95% CI 상한', '가중 동의율',
    '감사 전 답 있음 n', '감사 후 질문 1 변경 n', '비율']);
  var vRow = function (label, arr) {
    var n = arr.length, f = arr.filter(function (v) { return v.v === v.item.final; }).length;
    var r = arr.filter(function (v) { return v.v === v.item.rater; }).length;
    var cnt = function (k) { return arr.filter(function (v) { return v.v === k; }).length; };
    var src = function (k) { return arr.filter(function (v) { return v.vsrc === k; }).length; };
    // 질문 1 (사이트 v7.1~): AI 채점 동의 · 감사 의견을 보기 전의 답(PreAudit*)과 마지막 답이 다른 판정 (앵커링 확인용)
    var q1 = arr.filter(function (v) { return v.two; }), ra = q1.filter(function (v) { return v.rAgree === true; }).length;
    var pre = q1.filter(function (v) { return v.preAgree !== null; });
    var chg = pre.filter(function (v) { return v.preAgree !== v.rAgree || (v.preV !== '' && v.preV !== v.v); }).length;
    o.add([label, n, nEv(arr), f, pct(f, n)].concat(ci(f, n)).concat([gc_wRate_(arr, function (v) { return v.v === v.item.final; }),
      r, pct(r, n), gc_wRate_(arr, function (v) { return v.v === v.item.rater; }), cnt('met'), cnt('deducted'), cnt('not_applicable'),
      src('agree'), src('reason'), src('explicit'), src('q1'), q1.length ? ra : '', pct(ra, q1.length)])
      .concat(q1.length ? ci(ra, q1.length) : ['', ''])
      .concat([q1.length ? gc_wRate_(q1, function (v) { return v.rAgree === true; }) : '', pre.length, pre.length ? chg : '', pct(chg, pre.length)]));
  };
  SG.forEach(function (sg) {
    var As = A.filter(sg.f);
    sgCells(sg).forEach(function (c) { vRow(sg.pre + gcAcCellKo_(c), As.filter(cellIn([c]))); });
    vRow(sg.pre + '이의 전체 (✗ + △)', As.filter(cellIn(GC_AC_OBJ)));
    vRow(sg.pre + '✓ 전체', As.filter(cellIn(GC_AC_OK)));
    vRow(sg.pre + '전체', As);
    if (sg.models.length > 1) sg.models.forEach(function (md) { vRow(sg.pre + '모델 ' + (md || '(없음)'), As.filter(function (v) { return v.item.model === md; })); });
  });
  o.note('전문의 판정 = 질문 1 "AI 채점의 판정과 근거에 동의하십니까?" 의 답(VerdictSource q1: 동의 또는 "그대로" → AI 채점 판정, 비동의 → 고른 ' +
    '올바른 판정; 사이트 v7.1~ · 백엔드 v9.3~). 사이트 v7.0 의 한 질문 문항(실제 응답 없음)은 감사 의견에 대한 답에서 표로 정함(agree = 동의 → ✗ 면 ' +
    '감사 보정 판정, △ · ✓ 면 AI 채점 판정; reason = 비동의 이유로 정해짐; explicit = "기타"에서 직접 고름). AI 최종 = ✗ 면 감사 보정 판정, 그 밖 = AI 채점 ' +
    '판정. ✗ 에서 Agree 와 "AI 채점 판정과 같음" 의 차이가 AI 감사의 보정이 전문의 판단과 맞는 정도입니다. 감사 후 질문 1 변경 = AI 감사 의견이 열리던 ' +
    '순간의 질문 1 답(PreAuditRaterAgree · PreAuditPhysVerdict)과 마지막 답이 다른 판정 — 감사 의견이 전문의 판단을 바꾼 정도(앵커링 확인용). ' +
    '확정 판정(여러 전문의)은 GC_Adjudication · [3].');
  o.gap();

  // [7-5] 시간
  o.title('[7-5] 소요 시간 — AI 감사 확인 Part (판정: 전문의 × 판정 최신 1건, 조합 선택: 전문의 × 답변 최신 1건)');
  o.head(['지표', '대상', 'n', '중앙값', 'Q1', 'Q3', '최소', '최대']);
  var col = function (arr, k) { return arr.map(function (v) { return sm_num_(v.o[k]); }).filter(sm_fin_); };
  var tgroups = [];
  SG.forEach(function (sg) {
    var As = A.filter(sg.f);
    tgroups = tgroups.concat(sgCells(sg).map(function (c) { return [sg.pre + gcAcCellKo_(c), As.filter(cellIn([c]))]; })
      .concat([[sg.pre + '이의 전체 (✗ + △)', As.filter(cellIn(GC_AC_OBJ))], [sg.pre + '✓ 전체', As.filter(cellIn(GC_AC_OK))], [sg.pre + '전체', As]]));
  });
  [['AI 감사 확인 판정 화면 표시 시간 (초, ItemSec)', 'ItemSec'], ['AI 감사 확인 판정 화면 active 시간 (초, ActiveSec)', 'ActiveSec'],
    ['AI 감사 확인 첫 결정까지 시간 (초, TTFDSec)', 'TTFDSec'],
    ['AI 감사 의견이 열릴 때까지 시간 (초, AuditRevealSec = 질문 1 에 답하기까지; 사이트 v7.1~)', 'AuditRevealSec']].forEach(function (m) {
    tgroups.forEach(function (g) { o.add(sm_descRow_(m[0], g[0], col(g[1], m[1]), 1)); });
  });
  SG.forEach(function (sg) {
    var secs = CH.filter(function (c) { return sg.sid === null || c.setId === sg.sid; }).map(function (c) { return c.sec; }).filter(sm_fin_);
    o.add(sm_descRow_('조합 선택 화면 시간 (초, GC_Choices.ChoiceSec)', sg.pre + '전체', secs, 1));
  });
  parts.forEach(function (P) {
    o.add(sm_descRow_('조합 선택 화면 시간 (초, GC_Choices.ChoiceSec)', P.label,
      CH.filter(function (c) { return c.setId + '\u0001' + c.part === P.key; }).map(function (c) { return c.sec; }).filter(sm_fin_), 1));
  });
  var done = G.pool.filter(function (s) { return s.kind === GC_AC_KIND && s.status === 'completed' && s.row && !s.pilot; });
  SG.forEach(function (sg) {
    var dn = done.filter(function (s) { return sg.sid === null || s.setId === sg.sid; }), lab = sg.pre + '완료 세션';
    o.add(sm_descRow_('AI 감사 확인 세션 총 active 시간 (분)', lab, dn.map(function (s) { return sm_num_(s.row.TotalActiveMin); }).filter(sm_fin_), 1));
    o.add(sm_descRow_('AI 감사 확인 세션 시작~제출 경과 시간 (분)', lab, dn.map(function (s) { return sm_num_(s.row.TotalWallMin); }).filter(sm_fin_), 1));
    o.add(sm_descRow_('AI 감사 확인 세션의 판정 수 (ItemsTotal = 고른 조합의 판정 수 합)', lab, dn.map(function (s) { return sm_num_(s.row.ItemsTotal); }).filter(sm_fin_), 1));
  });
  o.note('가중 추정(N/n)의 모집단: 답변마다 전문의가 고른 조합의 Phase 3–5 판정 중 같은 감사 칸의 판정 전체(cases/sets/<세트>.json gc.sampling.strata). ' +
    '전문의가 고르지 않은 조합에는 일반화되지 않으며, 조합 선택이 무작위가 아니므로(이 환자에게 가장 적합하다고 본 조합) 모든 추정은 "전문의가 고른 조합" 조건부입니다. ' +
    gc_acDesignNote_(dSets, 'all') + ' CI 는 Wilson(전문의 군집 · 층 미보정) — 보고용 CI 는 부트스트랩 등으로 따로 계산하세요.');
  o.gap();

  // [7-6] 질문 1 (AI 채점) 비동의 이유 · 확인 알림 (ConsistencyNote): [7-2]–[7-5] 와 같은 판정 중 두 질문 문항(사이트 v7.1~)의 행만
  var A2 = A.filter(function (v) { return v.two; });
  var q1Cats = function (sg) {
    return sgCells(sg).map(function (c) { return [gcAcCellKo_(c), cellIn([c])]; })
      .concat([['이의 전체 (✗ + △)', cellIn(GC_AC_OBJ)], ['✓ 전체', cellIn(GC_AC_OK)], ['전체', function () { return true; }]]);
  };
  o.title('[7-6] 질문 1 (AI 채점) 비동의 이유 · 확인 알림 — 고른 조합의 판정, 감사 칸 × 모델 (사이트 v7.1~ 의 두 질문 문항; ' +
    '이유는 여럿 고를 수 있어 이유 비율의 합이 1 을 넘을 수 있음; 이유 비율의 분모 = 질문 1 비동의 n)');
  var head76 = ['감사 칸', '모델', '판정 n', '전문의 n', '질문 1 비동의 n', '비율'];
  GC_REASONS.rater.forEach(function (x) { head76.push(x[1] + ' (' + x[0] + ') n', '비율'); });
  o.head(head76.concat(['확인 알림: 판정 다름 (verdict) n', '비율', '✓ 인데 질문 1 비동의 (basis) n', '비율']));
  SG.forEach(function (sg) { q1Cats(sg).forEach(function (cat) {
    sg.mg.forEach(function (g) {
      var arr = A2.filter(sg.f).filter(cat[1]).filter(g[1]), n = arr.length;
      var dis = arr.filter(function (v) { return v.rAgree === false; });
      var r = [sg.pre + cat[0], g[0], n, nEv(arr), dis.length, pct(dis.length, n)];
      GC_REASONS.rater.forEach(function (x) {
        var k = dis.filter(function (v) { return v.rCodes.indexOf(x[0]) >= 0; }).length;
        r.push(k, pct(k, dis.length));
      });
      var nv = arr.filter(function (v) { return v.note === 'verdict'; }).length, nb = arr.filter(function (v) { return v.note === 'basis'; }).length;
      o.add(r.concat([nv, pct(nv, n), nb, pct(nb, n)]));
    });
  }); });
  o.note('질문 1 비동의 = "AI 채점의 판정과 근거에 동의하십니까?" 에 비동의 (판정은 "그대로" 두고 근거만 문제 삼은 답 포함). 원 비율(가중치 없음). ' +
    '사이트 v7.0 의 한 질문 행(질문 1 없음)은 뺍니다. 확인 알림(ConsistencyNote; 비율의 분모 = 판정 n) = 질문 2 에 동의했지만 질문 1 의 판정이 ' +
    'AI 최종 판정과 다름(verdict), 또는 ✓ 인데 질문 1 에 비동의(basis) — 화면은 막지 않습니다. "기타" 내용 원문은 GC_Judgments.RaterOther 와 ' +
    'GC_Adjudication.Comments ([채점 기타]).');
  o.gap();
}

// [7-x] 표 설명 (GC_Codebook)
var GC_AC_SUM_CB = [
  ['[7-1]', '조합 선택: AI 감사 확인 Part × 답변(모델)마다 전문의가 고른 조합의 분포 · 조합 1(CDSS 첫 제시) 비율(Wilson CI) · 선택 시간 (GC_Choices, 전문의 × 답변 최신 선택)'],
  ['[7-2]', 'AI 감사 이의(✗ · △ 내용 · △ 인용 · 이의 전체)의 타당성: 모델별 동의율(Wilson CI) · 가중 동의율(N/n) · 비동의 이유 분포. ' +
    '가중 추정은 전문의가 고른 조합의 판정 모집단에 대한 값 (고르지 않은 조합에는 일반화되지 않음, 조합 선택 조건부). [7-2]–[7-6] 의 판정 = ' +
    '전문의 × 판정 최신 1건 중 그 전문의가 그 답변에서 가장 최근에 고른 조합([7-1])의 판정 — 처음부터 다시 해서 바꾼 이전 조합의 판정은 뺌'],
  ['[7-3]', 'AI 감사가 문제 없다고 본 판정(✓): 동의율 · 판정 오류를 놓침(missed_verdict) · 근거 문제를 놓침(missed_basis) 비율 (원 비율 · 가중; ' +
    '가중 = 고른 조합의 ✓ 판정 전체에 대한 추정) + 질문 1 로 정한 전문의 판정이 AI 채점과 다른 비율 (사이트 v7.1~)'],
  ['[7-4]', '전문의 판정(질문 1) vs AI 최종 판정(Agree) · AI 채점 판정, 감사 칸별 · 모델별 (원 비율 · 가중), 전문의 판정 분포와 판정 출처(VerdictSource), ' +
    '질문 1 (AI 채점) 동의율 · 감사 의견을 본 뒤 질문 1 을 바꾼 판정'],
  ['[7-5]', '소요 시간: 감사 칸별 판정 화면 시간(ItemSec · ActiveSec · TTFDSec · AuditRevealSec), 조합 선택 화면 시간(ChoiceSec), 완료 세션의 총 시간 · 판정 수'],
  ['[7-6]', '질문 1 (AI 채점) 비동의 n · 비율과 이유(RaterReasonCodes, 여럿 고를 수 있어 비율 합이 1 을 넘을 수 있음) · 확인 알림(ConsistencyNote verdict · basis), ' +
    '감사 칸 × 모델, 원 비율 — [7-2]–[7-5] 와 같은 판정 중 두 질문 문항(사이트 v7.1~)의 행만']
];

/** GC_Codebook 설명 (백엔드 v9~): GC_Choices · GC_Judgments.Kind · VerdictSource · GC_Sessions.Choices · ChoicesN · RestartOf · ItemsSwitched (v9.4~) */
function gcCbCheckDefs_(a, V) {
  var S = function (k, desc, type) { a(GC_SHEET.SESS + '.' + k, desc, type); };
  var J = function (k, desc, type) { a(GC_SHEET.JUDG + '.' + k, desc, type); };
  var H = function (k, desc, type) { a(GC_SHEET.CHOICES + '.' + k, desc, type); };
  var W = ' 세트 v7(AI 감사 확인): 가중 추정은 전문의가 고른 조합의 판정 모집단에 대한 값이며, 고르지 않은 조합에는 일반화되지 않음 ' +
    '(조합 선택이 무작위가 아니므로 "전문의가 고른 조합" 조건부; GC_Summary [7-2]–[7-4]).';
  S('ItemsTotal', '이 세션에서 검증할 판정 수. AI 감사 확인 Part(세트 v7~): 고른 조합의 판정 수 합 (조합을 고르기 전에는 빈칸, 고를 때마다 늘어남)', '정수');
  S('Choices', 'AI 감사 확인 Part(세트 v7~)에서 고른 처방 조합 (GC_Choices 의 이 세션 행, 모델 순서대로). 그 밖의 세션 = 빈칸',
    '<모델 순서>:<UnitKey>=C<조합> (" > " 로 연결; 세트 v11 은 평가한 조합 모두 "+C" 로), 예: 1:P051_claude=C2 > 2:P051_gpt=C1 · 세트 v11: 1:P051_claude=C2+C1');
  S('ChoicesN', '조합을 고른 답변(모델) 수 (AI 감사 확인 Part; 그 밖의 세션 = 빈칸)', '정수 (0–4)');
  S('ItemsSwitched', 'AI 감사 확인 Part 에서 전문의가 조합을 바꾸기 전에 답한 판정 수 (백엔드 v9.4~; 세트 v8~ 은 고른 조합을 바꿀 수 있음). ' +
    '이 판정들은 GC_Judgments 에 그대로 남지만 ItemsDone · AgreeN · RaterAgreeN · AuditAgreeN … 에서는 빠짐 (= ItemsTotal 과 같이 지금 고른 ' +
    '조합 기준). 다시 그 조합으로 돌아가면 다시 셈. 선택이 없는 세션 = 빈칸', '정수 / 빈칸');
  S('RestartOf', '「처음부터 다시 하기」로 시작한 세션이면 그 앞(지운) 세션의 ID (entry.restart_of; 모든 세트, 백엔드 v9~; 이름과 관계없이 기기의 ' +
    '기록 그대로 — 원자료). 같은 전문의의 두 세션은 요약에서 전문의 × 판정 최신 1건으로 셈. 앞 세션이 같은 전문의(같은 EvaluatorId, 어느 한쪽에 ' +
    '없으면 같은 EvaluatorCode)의 것일 때만 대체로 봄(백엔드 v9.1~): 대체된 세션은 [1] 의 시작만 · 진행 중 · 완료율 분모 · 참여율(v9.2~)에서 빠지고(오른쪽 끝 열에 ' +
    '따로), [2] 의 전문의 특성은 대체한 세션의 값을 먼저 씀. 다른 전문의가 같은 기기에서 이어받은 경우는 대체가 아님 — 앞 세션은 원래 상태(중도 ' +
    '이탈)로 셈 ([1] 노트). AI 감사 확인(세트 v7~): [7-2]–[7-6] 은 가장 최근에 고른 조합의 판정만', 'UUID / 빈칸');
  J('Kind', '판정의 종류 (백엔드 v9~): audit_check = AI 감사 확인 (세트 v7~: 고른 조합의 판정; 사이트 v7.1~ · 백엔드 v9.3~ 은 두 질문 문항 — ' +
    '질문 1 RaterAgree … · 질문 2 AuditAgree …, 전문의 판정 = 질문 1; 사이트 v7.0 의 한 질문 문항은 질문 1 칸이 빈칸), main = 트랙 세트(v6)의 본평가. ' +
    '사전 검증 판정은 GC_Pilot', 'audit_check / main / 빈칸 = 트랙 세트가 아님 (v1–v5)');
  J('VerdictSource', 'AI 감사 확인 판정의 전문의 판정(PhysVerdict)이 정해진 방법. q1 = 질문 1(AI 채점)의 답 (사이트 v7.1~ · 백엔드 v9.3~: 동의 또는 ' +
    '"그대로" → AI 채점 판정, 비동의 → 고른 올바른 판정 — 다른 두 질문 문항의 PhysVerdict 와 같은 뜻). 아래는 사이트 v7.0 의 한 질문 문항(실제 응답 없음): ' +
    '사이트가 표로 정해 보내고 서버가 같은 표로 다시 계산해 확인 ' +
    '(다르면 사이트 값을 쓰고 ClientMismatch 에 남김): ✗ 동의 → 감사 보정 판정, △ · ✓ 동의 → AI 채점 판정; 비동의 이유 — ✗: AI 채점 판정이 맞음 · ' +
    '판정을 바꿀 정도는 아님 · 감사가 잘못 해석함 → AI 채점 판정, 보정한 판정도 틀림 → 채점 대상 아님, 보정은 맞지만 이유가 다름 → 감사 보정 판정; ' +
    '△: 근거에 문제가 없음 · 이유가 다름 → AI 채점 판정, 판정도 바꿔야 함 → 반대 판정; ✓: 판정 오류를 놓침 → 반대 판정, 근거 문제를 놓침 → AI 채점 판정; ' +
    '기타 → 전문의가 직접 고른 판정', 'q1 = 질문 1 / agree = 동의 / reason = 비동의 이유로 정해짐 / explicit = 기타에서 직접 고름 / ' +
    '빈칸 = AI 감사 확인 판정이 아님 (또는 판정 없음)');
  J('Stratum', '층화 표본의 층 (세트 v4~; 빈칸 = 층화 표본이 아닌 세트). 정의는 세트의 gc.sampling (cases/sets/<세트>.json). ' +
    '세트 v7: 층 = 답변 × 조합 × 칸(cell)', 'v4: F = 감사 중 하나라도 △·✗ / v5: F1 = 감사 1 △·✗, F2 = 감사 1 ✓ · 감사 2 △·✗ / 공통: M = 감사 모두 ✓ · Rater 감점, ' +
    'N = 감사 모두 ✓ · Rater 감점 없음 / v6: 칸(Met · Not met × ✓ · △ · ✗) / v7 · v8: major · minor-content · minor-quote · met-ok · notmet-ok / ' +
    'v9: major · met-minor · notmet-minor · met-ok · notmet-ok (△ 를 AI 채점 판정별로)');
  J('SampleWeight', '표본 가중치 N/n (판정 하나가 대표하는 자격 판정 수).' + W, '실수 (소수 넷째 자리)');
  a(GC_SHEET.CHOICES + '.SessionId', 'GC 검증 세션 ID (GC_Sessions.SessionId)', 'UUID');
  H('UnitOrder', '세션 안의 답변 순서 (세트 v7: 화면의 모델 A · B · C · D; 세트 v8: 환자 2명 × 모델 2개 — 화면의 모델 A · B 는 모델마다 붙인 이름)', '정수 (1–4)');
  H('UnitKey', '답변 식별자 (환자_모델; 전문의에게는 "모델 A" 처럼 순서로만 표시)', '예: P051_claude');
  H('ChosenCombo', '전문의가 이 환자에게 가장 적합하다고 고른 처방 조합 (CDSS 가 제시한 순서의 번호; 화면에는 조합 이름 없이 "조합 1 · 2 · 3"). ' +
    '세트 v8~: 고른 뒤에도 바꿀 수 있음 — 이 행은 가장 최근의 선택 (바꾼 횟수 · 순서는 요청 원문 GC_Raw 의 choices[].switches · history)', '1 / 2 / 3');
  H('CdssFirst', '고른 조합이 CDSS 가 처음 제시한 조합(조합 1)인지', 'TRUE/FALSE');
  H('ChosenAt', '조합을 고른(「조합 k로 시작」을 누른) 시각 (기기 기준). 세트 v7: 고른 뒤에는 바꿀 수 없음; 세트 v8~: 마지막으로 고르거나 바꾼 시각 ' +
    '(늦게 도착한 이전 선택은 무시: PickChanges 가 작으면, 같으면 ChosenAt 이 이르면)', '날짜시간');
  H('ChoiceSec', '조합 선택 화면의 active 시간 (세트 v7: 고를 때까지; 세트 v8~: 마지막 선택까지 그 화면에 머문 시간의 합)', '실수 (초)');
  H('DetailsOpened', '「처방 자세히」를 펼쳐 본 조합 번호', '예: 1;3 (빈칸 = 펼치지 않음)');
  H('PickChanges', '조합 선택 화면에서 선택한 카드를 다른 카드로 바꾼 횟수 (세트 v7: 고르기 전까지; 세트 v8~: 마지막으로 고르거나 바꿀 때까지, 다시 본 화면 포함 — 조합을 바꿀 때마다 커지므로 백엔드 v9.4~ 는 늦게 도착한 이전 선택을 이 값 → ChosenAt 순으로 가림)', '정수');
  H('ItemsInCombo', '고른 조합에서 확인할 판정 수 (세트 자료; v7: 이의 ≤ 6 + ✓ 2, v8: 4, v9: 8, v11: 5)', '정수');
  H('Flow', '조합 선택의 흐름 (백엔드 v9.6~). mod = 세트 v11 의 모듈형: 전문의가 평가한 조합마다 1행 (SessionId + UnitKey + ChosenCombo 로 upsert) — 한 답변에서 ' +
    '조합 1개만 평가해도 되고 더 평가해도 됨. ChosenCombo = 그 행의 조합, ChosenAt = 그 조합의 평가를 시작한 시각, ChoiceSec = 그때까지 그 답변에서 머문 시간. ' +
    '[7-1] 은 전문의 × 답변마다 먼저 고른 조합 1건 (전문의 자신의 선택), [7-2]–[7-6] 은 평가한 조합의 판정 모두. 빈칸 = 세트 v7–v10 (답변마다 1행, 가장 최근 선택)', 'mod / 빈칸');
  H('UiLang', '보낼 때의 화면 언어', 'ko / en');
  H('IsTest', '시험 응답 여부 (TRUE 면 요약에서 제외)', 'TRUE/FALSE');
}
