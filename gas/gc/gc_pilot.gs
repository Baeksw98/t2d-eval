// ============================================================
// PILOT PARTS (gas/gc/gc_pilot.gs) — 트랙 세트(v6~)의 사전 검증 Part, 백엔드 v8~
// ============================================================
/**
 * 사전 검증 Part (docs/GC_CONTRACT.md "Tracks — set v6"): 선임 검증자가 두 AI 심사자를 나란히 비교한다.
 *   RC  rater_compare  AI Rater 비교: 같은 채점 항목에 대한 두 AI 채점(r1 = 보고서의 AI 채점, r2 = 비교할 AI 채점)
 *                      → 질문 1 올바른 판정 → 질문 2 어느 AI 채점이 더 나은지(+ 이유)
 *   AC  audit_compare  AI Audit 비교: AI 채점 1개와 그에 대한 두 AI 감사(a1 = 보고서의 감사 1, a2 = 감사 2)
 *                      → 질문 1 (본평가와 같음) → 질문 2-A · 2-B 각 감사에 동의? → 질문 3 어느 감사가 더 나은지(+ 이유)
 * 정체(r1/r2 · a1/a2)와 심사자 code 는 서버가 읽은 세트 자료(item 필드 + parts[].judges)에서만 정한다. 화면 자리 A·B:
 *   패턴 0 에서 A 에 보이는 정체 = item.left, 세션 패턴(audit_pattern, gc_start 가 제시 순서와 함께 균형 배정) 1 이면 반대.
 *   사이트가 보낸 정체(left_identity · pref · audit_order)가 다르면 ClientMismatch 에 남기고 집계는 서버 값으로 한다.
 * 기록: GC_Pilot (세션 × 판정 1행, GC_Judgments 와 같은 upsert 규칙). 본평가 시트·요약(GC_Adjudication · GC_Concordance ·
 *   GC_Summary)에는 들어가지 않고, buildGcSummary 가 GC_PilotSummary 를 따로 만든다 (gcp_summary_).
 */

var GC_PILOT_KINDS = ['rater_compare', 'audit_compare'];
var GC_PILOT_WHO = { rater_compare: 'r', audit_compare: 'a' };            // 정체 접두어: r1/r2 = AI 채점, a1/a2 = AI 감사
var GC_PILOT_KO = { rater_compare: 'AI Rater 비교 (RC)', audit_compare: 'AI Audit 비교 (AC)' };

/** GC_Pilot 컬럼 (새 열은 오른쪽 끝에만 덧붙인다) */
function gcPilotHeaders_() {
  return ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part', 'Kind', 'SequenceIndex',
    'SidePattern', 'SessionOrdinal', 'UnitOrder', 'ItemOrder', 'UnitKey', 'PatientId', 'Model', 'Combo', 'Question', 'Element', 'ItemId',
    'BaseItemId', 'TargetKey', 'Cell', 'Tier', 'Complexity', 'Stratum', 'StratumN', 'StratumSampled', 'SampleWeight',
    'IdentityA', 'IdentityB', 'JudgeA', 'JudgeB', 'PhysVerdict', 'PhysVerdict_code',
    // AI Rater 비교 (RC): 두 AI 채점의 판정 · 정답 여부(서버 계산) · 각 AI 채점에 대한 감사(화면에 보이지 않음, 세트 자료)
    'R1Verdict', 'R2Verdict', 'R1Correct', 'R2Correct', 'R1AuditMark', 'R1AuditCorrected', 'R2AuditMark', 'R2AuditCorrected',
    // AI Audit 비교 (AC): 질문 1 (AI 채점), 감사 a1 · a2 (보고서의 감사 1 · 2, 보인 자리와 무관)
    'RaterVerdict', 'RaterAgree', 'RaterReasons', 'RaterReasonCodes', 'RaterOther', 'PreAuditRaterAgree', 'PreAuditPhysVerdict',
    'A1Mark', 'A1Category', 'A1Corrected', 'A1Final', 'A1Kind', 'A1Agree', 'A1Reasons', 'A1ReasonCodes', 'A1Other', 'A1FinalMatch',
    'A1ConsistencyNote',
    'A2Mark', 'A2Category', 'A2Corrected', 'A2Final', 'A2Kind', 'A2Agree', 'A2Reasons', 'A2ReasonCodes', 'A2Other', 'A2FinalMatch',
    'A2ConsistencyNote', 'AuditOrder', 'AuditRevealSec', 'A1TTFDSec', 'A2TTFDSec',
    // 공통: 어느 쪽이 더 나은지 (화면 자리 → 정체 → 심사자 code), 시간 · 연 자료, 사이트 값 확인
    'PrefPosition', 'Pref', 'PrefJudge', 'PrefReasons', 'PrefReasonCodes', 'PrefOther', 'PrefTTFDSec',
    'AnsweredAt', 'ItemSec', 'ActiveSec', 'TTFDSec', 'Changes', 'Visits', 'OpenedCriterion', 'OpenedFullAnswer', 'OpenedBasis',
    'OpenedPatient', 'OpenedSource', 'OpenedRefs', 'ClientMismatch', 'AppVersion', 'DataVersion', 'BackendVersion', 'UiLang', 'UiLangs',
    'SetId',
    // 추가 열 (오른쪽 끝): AC 의 AI 채점 판정 = 전문의 판정 (서버 계산)
    'RaterCorrect'];
}

/**
 * 판정의 종류: 서버가 읽은 세트 자료의 item.kind (없으면 그 답변 묶음 units[unit].kind). 사전 검증(rater_compare · audit_compare)
 * 또는 AI 감사 확인(audit_check, 세트 v7~ · 백엔드 v9~)이 아니면 'main'. 서버가 그 판정의 자료를 찾지 못했을 때만 사이트가 보낸
 * 판정의 kind 를 쓴다 (판정에 kind 가 없으면 요청의 kind 가 audit_check 일 때만 그 값; 사전 검증 판정의 규칙은 v8 그대로).
 */
function gcJudgKind_(m, j, data, p) {
  var k = '';
  if (m && m.id) {
    k = String(m.kind || '');
    if (!k && data && data.units && m.unit && data.units[m.unit]) k = String(data.units[m.unit].kind || '');
  } else {
    k = String((j && j.kind) || '');
    if (!k && p && p.kind === GC_AC_KIND) k = GC_AC_KIND;
  }
  return (GC_PILOT_KINDS.indexOf(k) >= 0 || k === GC_AC_KIND) ? k : 'main';
}

/** 세트 자료의 Part 정의 (parts[] 에서 id 로) */
function gcPartDef_(data, part) {
  var out = null;
  ((data && data.parts) || []).forEach(function (pt) { if (!out && pt && String(pt.id) === String(part)) out = pt; });
  return out;
}

/**
 * GC_Sessions.Kind: 트랙 세트(세트 자료 tracks: true)면 그 세션 Part 의 kind (kind 가 없는 Part = main), 트랙 세트가 아니면 ''.
 * 서버가 세트 자료를 읽지 못했거나 Part 를 찾지 못하면 사이트가 보낸 kind (main / rater_compare / audit_compare / audit_check 만).
 */
function gcSessKind_(p) {
  var rec = p._set || gcSetData_(p.set_id);
  if (rec.exact) {
    if (!rec.data.tracks) return '';
    var def = gcPartDef_(rec.data, gcPart_(p));
    if (def) {
      var dk = String(def.kind || '');
      return (GC_PILOT_KINDS.indexOf(dk) >= 0 || dk === GC_AC_KIND) ? dk : 'main';
    }
  }
  var k = String(p.kind || '');
  return (k === 'main' || k === GC_AC_KIND || GC_PILOT_KINDS.indexOf(k) >= 0) ? k : '';
}

/**
 * 세트의 left 표기: 세트 v6 자료와 사이트는 정체 번호 1|2 (1 = r1/a1), docs/GC_CONTRACT.md 는 index 0|1 로 적고 있다.
 * 판정 하나라도 left 가 0 이면 그 세트는 0|1 로 읽는다 (자료 객체에 한 번 계산해 둠).
 */
function gcLeftBase_(data) {
  if (!data || typeof data !== 'object') return 1;
  if (data._leftBase === 0 || data._leftBase === 1) return data._leftBase;
  var base = 1;
  Object.keys(data.units || {}).forEach(function (k) {
    ((data.units[k] && data.units[k].items) || []).forEach(function (m) { if (m && m.left === 0) base = 0; });
  });
  try { Object.defineProperty(data, '_leftBase', { value: base, enumerable: false }); } catch (eD) { data._leftBase = base; }
  return base;
}

/** 패턴 0 에서 자리 A 에 보이는 정체 번호 (1 | 2). 세트 자료에 left 가 없으면 null */
function gcLeftNum_(data, m) {
  if (!m || !m.id || m.left === undefined || m.left === null || m.left === '') return null;
  var n = Number(m.left) - gcLeftBase_(data) + 1;
  return n === 1 || n === 2 ? n : null;
}

/**
 * 화면 자리 A · B 의 정체 (서버 계산) → { pattern, idA, idB }. 세션 패턴: 판정의 audit_pattern → 요청의 audit_pattern →
 * GC_Sessions.AuditPattern. 사이트의 left_identity 가 서버 값과 다르면 notes 에 남긴다. 서버가 정하지 못하면(세트 자료에
 * left 가 없음 · 패턴 없음) 사이트 값을 쓰고 그 사실을 남긴다.
 */
function gcPilotSide_(ss, db, p, j, m, rec, who, notes) {
  var pat = gcPattern_(j.audit_pattern);
  if (pat === null) pat = gcPattern_(p.audit_pattern);
  if (pat === null) {
    var ts = table_(ss, db, GC_SHEET.SESS, gcSessHeaders_());
    var si = tFind_(ts, { SessionId: p.session_id });
    if (si >= 0 && ts.map.AuditPattern) pat = gcPattern_(tGet_(ts, si, 'AuditPattern'));
  }
  var raw = j.left_identity === undefined || j.left_identity === null ? '' : String(j.left_identity);
  var site = (raw === who + '1' || raw === who + '2') ? raw : '';
  if (raw && !site) notes.push('left_identity(사이트) ' + short_(raw, 12) + ' 형식 오류');
  var ln = rec.exact ? gcLeftNum_(rec.data, m) : null;
  var idA = '';
  if (ln !== null && pat !== null) idA = who + (pat === 1 ? 3 - ln : ln);
  if (idA && site && site !== idA) notes.push('left_identity(사이트) ' + site + ' ≠ ' + idA);
  if (!idA && site) {
    idA = site;
    notes.push('화면 자리 정체를 서버가 정하지 못함(' + (ln === null ? '세트 자료에 left 없음' : '세션 패턴 없음') + ') — 사이트 값 ' + site);
  }
  return { pattern: pat, idA: idA, idB: idA ? who + (idA === who + '1' ? 2 : 1) : '' };
}

/** 정체 순서의 심사자 code [1, 2] (세트 자료 parts[].judges: RC raters, AC audits). 서버가 세트 자료를 읽지 못하면 ['', ''] */
function gcPilotJudges_(rec, m, p, kind) {
  if (!rec.exact) return ['', ''];
  var data = rec.data, part = '';
  if (m && m.unit && data.units && data.units[m.unit]) part = String(data.units[m.unit].part || '');
  if (!part && m && m.unit) part = gcPartOf_(m.unit, data);
  var def = gcPartDef_(data, part || gcPart_(p));
  var jd = (def && def.judges) || {};
  var arr = kind === 'rater_compare' ? jd.raters : jd.audits;
  if (!Array.isArray(arr) && kind === 'audit_compare' && data.judges && Array.isArray(data.judges.audits)) arr = data.judges.audits;
  return [Array.isArray(arr) && arr[0] ? String(arr[0]) : '', Array.isArray(arr) && arr[1] ? String(arr[1]) : ''];
}

/**
 * 사전 검증 판정 1건 upsert → GC_Pilot (SessionId + ItemId). gcWriteJudgment_ 와 같은 규칙: 늦게 온 이전 답은 무시,
 * finish 에 다시 실려 온 같은 답은 시간 · 연 자료만 반영. 메타데이터 · 정체 · 정답 여부 · 선호의 정체는 서버가 정한다.
 * 이유 code 는 GC_REASONS(질문 1, 감사별 목록) · GC_PREF_REASONS 로 확인하고, 모르는 code 는 ClientMismatch 에 남긴다.
 */
function gcWritePilot_(ss, db, p, j, fromFinish, itemId, m) {
  var rec = p._set || gcSetData_(p.set_id);
  var kind = gcJudgKind_(m, j, rec.data);
  var rc = kind === 'rater_compare', who = GC_PILOT_WHO[kind];
  var t = table_(ss, db, GC_SHEET.PILOT, gcPilotHeaders_());
  var idx = tFind_(t, { SessionId: p.session_id, ItemId: itemId });
  var notes = [];
  if (m.id && j.kind && String(j.kind) !== kind) notes.push('kind(사이트) ' + short_(j.kind, 20) + ' ≠ ' + kind);
  var side = gcPilotSide_(ss, db, p, j, m, rec, who, notes);
  var judges = gcPilotJudges_(rec, m, p, kind);
  var judgeOf = function (id) { return id === who + '1' ? judges[0] : id === who + '2' ? judges[1] : ''; };
  var unit = m.unit || short_(j.unit, 40) || itemId.split('|')[0];
  var bare = unit.split('/').pop();   // 'RC/<환자_모델>' → '<환자_모델>'
  var phys = GC_VERDICTS.indexOf(j.phys_verdict) >= 0 ? j.phys_verdict : '';

  // RC: 두 AI 채점의 판정 (세트 자료 우선, 사이트 값이 다르면 기록)
  var r1 = '', r2 = '';
  if (rc) {
    r1 = m.id ? (m.r1_verdict || '') : short_(j.r1_verdict, 20);
    r2 = m.id ? (m.r2_verdict || '') : short_(j.r2_verdict, 20);
    if (m.id && j.r1_verdict && String(j.r1_verdict) !== r1) notes.push('r1_verdict(사이트) ' + short_(j.r1_verdict, 20) + ' ≠ ' + r1);
    if (m.id && j.r2_verdict && String(j.r2_verdict) !== r2) notes.push('r2_verdict(사이트) ' + short_(j.r2_verdict, 20) + ' ≠ ' + r2);
  }
  // AC: AI 채점 판정, 감사 a1 · a2 (표시 · 보정 · 반영 판정 · 이유 목록 종류)
  var rater = '', mark1 = '', corr1 = '', final1 = '', kind1 = '', mark2 = '', corr2 = '', final2 = '', kind2 = '';
  if (!rc) {
    rater = m.rater_verdict || short_(j.rater_verdict, 20);
    mark1 = m.id ? (m.audit_mark || '') : short_(j.audit_mark, 20);
    corr1 = m.id ? (m.audit_corrected || '') : short_(j.audit_corrected, 20);
    final1 = m.final || short_(j.ai_final, 20) || corr1 || rater;
    mark2 = m.id ? (m.audit2_mark || '') : short_(j.audit2_mark, 20);
    corr2 = m.id ? (m.audit2_corrected || '') : short_(j.audit2_corrected, 20);
    final2 = m.final2 || short_(j.ai_final2, 20) || corr2 || rater;
    kind1 = gcAuditKind_(mark1, corr1, rater);
    kind2 = gcAuditKind_(mark2, corr2, rater);
    if (!phys && j.rater_agree === true) phys = rater;   // 질문 1 동의 → AI 채점 판정 (본평가와 같음)
  }
  var two = !rc && typeof j.rater_agree === 'boolean';
  var rr = gcReasonCodes_(two && j.rater_agree === false ? j.rater_reasons : [], GC_REASONS.rater);
  var aa1 = !rc && typeof j.audit_agree === 'boolean', aa2 = !rc && typeof j.audit2_agree === 'boolean';
  var ar1 = gcReasonCodes_(aa1 && j.audit_agree === false ? j.audit_reasons : [], rc ? [] : GC_REASONS.audit[kind1]);
  var ar2 = gcReasonCodes_(aa2 && j.audit2_agree === false ? j.audit2_reasons : [], rc ? [] : GC_REASONS.audit[kind2]);

  // 어느 쪽이 더 나은지: 화면 자리(pref_position) → 서버가 계산한 정체. 사이트가 보낸 정체(pref)가 다르면 기록
  var pos = (j.pref_position === 'A' || j.pref_position === 'B' || j.pref_position === 'same') ? j.pref_position : '';
  var prefSite = j.pref === undefined || j.pref === null ? '' : String(j.pref);
  var prefOk = prefSite === 'same' || prefSite === who + '1' || prefSite === who + '2';
  var pref = pos === 'same' ? 'same' : pos === 'A' ? side.idA : pos === 'B' ? side.idB : '';
  if (pos && prefSite && prefSite !== pref) notes.push('pref(사이트) ' + short_(prefSite, 12) + ' ≠ ' + (pref || '?'));
  if (!pos && prefSite) {
    if (prefOk) {
      pref = prefSite;
      pos = prefSite === 'same' ? 'same' : (side.idA ? (prefSite === side.idA ? 'A' : 'B') : '');
    }
    notes.push('pref_position 없음 — pref(사이트) ' + short_(prefSite, 12));
  }
  var plist = pos === 'same' || pref === 'same' ? GC_PREF_REASONS.same : (pos || pref) ? GC_PREF_REASONS[kind] : [];
  var pr = gcReasonCodes_(j.pref_reasons, plist);
  if (pr.codes.indexOf('verdict') >= 0 && rc && pref !== 'same' && !(r1 && r2 && r1 !== r2)) notes.push('선호 이유 verdict: 두 AI 채점의 판정이 같음');
  if (pr.codes.indexOf('correction') >= 0 && !rc && pref !== 'same' &&
    !((corr1 && corr1 !== rater) || (corr2 && corr2 !== rater))) notes.push('선호 이유 correction: 판정을 보정한 감사가 없음');

  // AC 감사의 자리: 서버가 정한 정체로 (a1 이 A = 1-2, a2 가 A = 2-1). 사이트 값이 다르면 기록
  var order = '';
  if (!rc) {
    var siteOrd = (j.audit_order === '1-2' || j.audit_order === '2-1') ? j.audit_order : '';
    order = side.idA === 'a1' ? '1-2' : side.idA === 'a2' ? '2-1' : siteOrd;
    if (siteOrd && order && siteOrd !== order) notes.push('audit_order(사이트) ' + siteOrd + ' ≠ ' + order);
  }
  var note1 = String(j.consistency_note || ''), note2 = String(j.consistency_note2 || '');
  var ans = {
    PhysVerdict: phys,
    RaterAgree: two ? j.rater_agree : '', RaterReasons: gcReasonLabels_(rr.codes, GC_REASONS.rater).join('; '),
    RaterReasonCodes: rr.codes.join(';'), RaterOther: rr.codes.indexOf('other') >= 0 ? clip_(String(j.rater_other || '').trim()) : '',
    A1Agree: aa1 ? j.audit_agree : '', A1Reasons: rc ? '' : gcReasonLabels_(ar1.codes, GC_REASONS.audit[kind1]).join('; '),
    A1ReasonCodes: ar1.codes.join(';'), A1Other: ar1.codes.indexOf('other') >= 0 ? clip_(String(j.audit_other || '').trim()) : '',
    A2Agree: aa2 ? j.audit2_agree : '', A2Reasons: rc ? '' : gcReasonLabels_(ar2.codes, GC_REASONS.audit[kind2]).join('; '),
    A2ReasonCodes: ar2.codes.join(';'), A2Other: ar2.codes.indexOf('other') >= 0 ? clip_(String(j.audit2_other || '').trim()) : '',
    PrefPosition: pos, Pref: pref, PrefReasons: gcReasonLabels_(pr.codes, plist).join('; '), PrefReasonCodes: pr.codes.join(';'),
    PrefOther: pr.codes.indexOf('other') >= 0 ? clip_(String(j.pref_other || '').trim()) : ''
  };
  if (idx >= 0) {
    // 늦게 도착한 이전 답은 더 최근 답을 덮지 않는다
    var prevAt = gcTime_(tGet_(t, idx, 'AnsweredAt')), newAt = gcTime_(j.answered_at);
    if (!isNaN(prevAt) && !isNaN(newAt) && newAt < prevAt) return;
    // finish 에 다시 실려 온 같은 답: 답 · ServerUpdatedAt 은 그대로 두고 시간 · 연 자료만 반영
    if (fromFinish && sameTime_(tGet_(t, idx, 'AnsweredAt'), j.answered_at) && Object.keys(ans).every(function (k) {
      return String(gcCellText_(tGet_(t, idx, k))) === String(gcCellText_(ans[k]));
    })) {
      gcPilotMergeTiming_(t, idx, j);
      return;
    }
  }
  var ev = gcEvalCols_(p);
  var o = j.opened || {};
  var cm = gcClientMismatch_(p, j, m, final1, phys, { two: two, rater: rater, final2: rc ? '' : final2,
    unknown: rr.unknown.concat(ar1.unknown).concat(ar2.unknown).concat(pr.unknown) });
  var row = {
    ServerUpdatedAt: new Date(), SessionId: p.session_id, IsTest: !!p.is_test,
    EvaluatorName: ev.EvaluatorName, EvaluatorCode: ev.EvaluatorCode, EvaluatorId: ev.EvaluatorId, Part: gcPart_(p), Kind: kind,
    SequenceIndex: gcNum_(p.sequence_index), SidePattern: side.pattern === null ? '' : side.pattern, SessionOrdinal: ev.SessionOrdinal,
    UnitOrder: gcNum_(j.unit_order), ItemOrder: gcNum_(j.item_order), UnitKey: unit,
    PatientId: m.patient || short_(j.patient, 20) || bare.split('_')[0],
    Model: m.model || bare.split('_').slice(1).join('_'),
    Combo: m.combo !== undefined ? m.combo : gcNum_(j.combo),
    Question: m.question || short_(j.question, 20), Element: m.element || short_(j.element, 40), ItemId: itemId,
    BaseItemId: m.id ? (m.base_id || '') : short_(j.base_id, 80),
    TargetKey: m.target_key || short_(j.target_key, 80) || gcTargetKey_(itemId),
    Cell: m.id ? (m.cell || '') : '', Tier: m.id ? (m.tier || '') : '',
    Complexity: m.id && m.complexity !== undefined ? gcNum_(m.complexity) : '',
    IdentityA: side.idA, IdentityB: side.idB, JudgeA: judgeOf(side.idA), JudgeB: judgeOf(side.idB),
    PhysVerdict_code: phys ? GC_VERDICTS.indexOf(phys) + 1 : '',
    R1Verdict: r1, R2Verdict: r2, R1Correct: rc && phys && r1 ? phys === r1 : '', R2Correct: rc && phys && r2 ? phys === r2 : '',
    R1AuditMark: rc && m.id ? (m.r1_audit_mark || '') : '', R1AuditCorrected: rc && m.id ? (m.r1_audit_corrected || '') : '',
    R2AuditMark: rc && m.id ? (m.r2_audit_mark || '') : '', R2AuditCorrected: rc && m.id ? (m.r2_audit_corrected || '') : '',
    RaterVerdict: rater,
    PreAuditRaterAgree: two && typeof j.pre_audit_rater_agree === 'boolean' ? j.pre_audit_rater_agree : '',
    PreAuditPhysVerdict: two && GC_VERDICTS.indexOf(j.pre_audit_phys_verdict) >= 0 ? j.pre_audit_phys_verdict : '',
    A1Mark: mark1, A1Category: rc ? '' : (m.id ? (m.audit_category || '') : short_(j.audit_category, 80)), A1Corrected: corr1,
    A1Final: rc ? '' : final1, A1Kind: rc ? '' : kind1, A1FinalMatch: !rc && phys ? phys === final1 : '',
    A1ConsistencyNote: !rc && (note1 === 'verdict' || note1 === 'basis') ? note1 : '',
    A2Mark: mark2, A2Category: rc ? '' : (m.id ? (m.audit2_category || '') : short_(j.audit2_category, 80)), A2Corrected: corr2,
    A2Final: rc ? '' : final2, A2Kind: rc ? '' : kind2, A2FinalMatch: !rc && phys ? phys === final2 : '',
    A2ConsistencyNote: !rc && (note2 === 'verdict' || note2 === 'basis') ? note2 : '',
    AuditOrder: order,
    AuditRevealSec: rc ? '' : gcSec_(j.reveal_ms !== undefined && j.reveal_ms !== null ? j.reveal_ms : j.reveal2_ms),
    A1TTFDSec: rc ? '' : gcSec_(j.audit_ttfd_ms), A2TTFDSec: rc ? '' : gcSec_(j.audit2_ttfd_ms),
    PrefJudge: pref && pref !== 'same' ? judgeOf(pref) : '', PrefTTFDSec: gcSec_(j.pref_ttfd_ms),
    AnsweredAt: short_(j.answered_at, 40),
    ItemSec: gcSec_(j.item_ms), ActiveSec: gcSec_(j.active_ms), TTFDSec: gcSec_(j.ttfd_ms), Changes: gcNum_(j.changes),
    Visits: gcNum_(j.visits),
    OpenedCriterion: gcBool_(o.criterion), OpenedFullAnswer: gcBool_(o.full_answer), OpenedBasis: gcBool_(o.basis),
    OpenedPatient: gcBool_(o.patient), OpenedSource: o.source === undefined ? '' : gcBool_(o.source), OpenedRefs: gcNum_(o.refs),
    ClientMismatch: [cm].concat(notes).filter(function (x) { return x !== ''; }).join('; '),
    AppVersion: short_(p.app_version, 80), DataVersion: short_(p.data_version, 80), BackendVersion: GC_BACKEND_VERSION,
    UiLang: uiLang_(j.ui_lang || p.ui_lang), UiLangs: uiLangs_(j.ui_langs), SetId: setId_(p.set_id),
    RaterCorrect: !rc && phys && rater ? phys === rater : ''
  };
  var stc = gcStratumCols_(m, j);
  if (!m.id && j.stratum) stc.Stratum = short_(j.stratum, 60);
  Object.assign(row, stc, ans);
  tWrite_(t, idx, row);
}

/** finish 사본의 누적 시간 · 연 자료를 기존 GC_Pilot 행에 반영 (본평가와 같은 열 + 화면을 연 횟수 · Reference 를 연 횟수) */
function gcPilotMergeTiming_(t, idx, j) {
  gcMergeFinishTiming_(t, idx, j);
  var upd = {}, o = j.opened || {};
  [['Visits', gcNum_(j.visits)], ['OpenedRefs', gcNum_(o.refs)]].forEach(function (x) {
    if (x[1] === '') return;
    var cur = tGet_(t, idx, x[0]);
    if (cur === '' || cur === null || isNaN(Number(cur)) || x[1] > Number(cur)) upd[x[0]] = x[1];
  });
  if (Object.keys(upd).length) tWrite_(t, idx, upd);
}

/**
 * 사전 검증 Part 세션의 ItemsDone (+ AC: 질문 1 · 감사 a1 · a2 의 동의/비동의 수 → RaterAgreeN · AuditAgreeN · Audit2AgreeN …):
 * 이 세션의 GC_Pilot 행(요청 중 메모리 반영분 포함)에서 다시 센다. AgreeN / DisagreeN(AI 최종 판정)과 RC 의 동의 수는 빈칸.
 */
function gcPilotCounts_(ss, db, sid, kind) {
  var t = table_(ss, db, GC_SHEET.PILOT, gcPilotHeaders_());
  var ac = kind === 'audit_compare';
  var c = { ItemsDone: 0, AgreeN: '', DisagreeN: '', RaterAgreeN: '', RaterDisagreeN: '', AuditAgreeN: '', AuditDisagreeN: '',
    Audit2AgreeN: '', Audit2DisagreeN: '' };
  var keys = [['RaterAgree', 'RaterAgreeN', 'RaterDisagreeN'], ['A1Agree', 'AuditAgreeN', 'AuditDisagreeN'], ['A2Agree', 'Audit2AgreeN', 'Audit2DisagreeN']];
  if (ac) keys.forEach(function (x) { c[x[1]] = 0; c[x[2]] = 0; });
  var cs = t.map.SessionId, cv = t.map.PhysVerdict;
  t.rows.forEach(function (r) {
    if (String(r[cs - 1]) !== String(sid) || GC_VERDICTS.indexOf(String(r[cv - 1])) < 0) return;
    c.ItemsDone++;
    if (!ac) return;
    keys.forEach(function (x) {
      var b = t.map[x[0]] ? gcBoolCell_(r[t.map[x[0]] - 1]) : null;
      if (b !== null) c[b ? x[1] : x[2]]++;
    });
  });
  return c;
}

// ============================================================
// GC_PilotSummary — buildGcSummary 가 GC_Pilot 에 행이 있을 때 만든다
// ============================================================
/** GC_Codebook 의 GC_PilotSummary 표 설명 */
var GC_PILOT_SUM_CB = [
  ['[P-0]', '머리말: 사전 검증 Part(세트 × Part), 심사자 code, 집계한 판정 수, 제외한 행, 포함 · 파생 규칙'],
  ['[P-1]', '참여: Part 별 세션 상태, 판정이 있는 세션 · 전문의 수, 집계 판정 수, 판정당 시간 중앙값'],
  ['[P-2]', 'RC: 각 AI 채점의 정확도(전문의의 올바른 판정 기준, Wilson 95% CI) — 전체 · 두 판정이 다름/같음 · Cell 별, 쌍 비교 McNemar 정확 검정'],
  ['[P-3]', 'RC: 선호 r1 / 비슷함 / r2 — 전체 · 두 판정이 다름/같음 · 정답인 쪽 · Cell 별, 비슷함을 뺀 정확 부호 검정'],
  ['[P-4]', 'RC: 화면 자리 효과 — 자리 A 대 B 선호(정확 부호 검정), 전체 · A 에 보인 정체별 · 세션 패턴별'],
  ['[P-5]', 'RC: 선호 이유 수 — 더 낫다고 고른 정체별(rater_compare 목록), 비슷함(same 목록)'],
  ['[P-6]', 'RC: 각 AI 채점에 대한 감사(화면에 보이지 않음) ✓ 대 △·✗ 와 그 AI 채점의 정답 여부 2×2, 민감도 · 특이도(Wilson CI)'],
  ['[P-7]', 'AC: 각 AI 감사의 의견에 대한 동의율(Wilson CI) — 전체 · AI 채점 오답/정답 · Cell 별, 쌍 비교 McNemar 정확 검정'],
  ['[P-8]', 'AC: 감사를 반영한 판정 = 전문의 판정 비율, 쌍 비교 McNemar (+ AI 채점 원판정 = 전문의)'],
  ['[P-9]', 'AC: AI 채점 오류 탐지 — 민감도(전문의 ≠ AI 채점일 때 △·✗), 거짓 경보율(같을 때 △·✗), 바른 보정, 쌍 비교 McNemar'],
  ['[P-10]', 'AC: 선호 a1 / 비슷함 / a2 — 전체 · AI 채점 오답/정답 · Cell 별, 비슷함을 뺀 정확 부호 검정'],
  ['[P-11]', 'AC: 화면 자리 효과 — 자리 A 대 B 선호(정확 부호 검정)'],
  ['[P-12]', 'AC: 선호 이유 수 — 더 낫다고 고른 정체별(audit_compare 목록), 비슷함(same 목록)'],
  ['[P-13]', 'AC: 점검 — 같은 AI 감사가 자리 A / B 에 보였을 때의 동의율(AuditOrder)']
];

/**
 * 정확 이항 부호 검정 (양측, p = 0.5): a 대 b (동률 · 비슷함은 미리 뺌). McNemar 정확 검정 = 한쪽만 맞은 쌍 수의 부호 검정.
 * p = min(1, 2 · P(X ≥ max(a, b) | n = a + b)). n = 0 → NaN (표에는 빈칸)
 */
function gcp_signP_(a, b) {
  a = Number(a) || 0; b = Number(b) || 0;
  var n = a + b;
  if (n <= 0) return NaN;
  return Math.min(1, 2 * sm_binomUpper_(Math.max(a, b), n, 0.5));
}

/**
 * 사전 검증 요약. GC_Pilot 에 행이 없고 이전에 만든 요약 시트도 없으면 null (시트를 만들지 않음).
 * 반환 sm_out_ 의 { rows, bold } + counted (집계한 판정 수, 전문의 × 판정 최신 1건)
 */
function gcp_summary_(G, sheetExists) {
  if (!G.P.rows.length && !sheetExists) return null;
  var D = gcp_load_(G);
  var o = sm_out_();
  gcp_s0_(o, G, D);
  gcp_s1_(o, G, D);
  D.blocks.forEach(function (b) {
    if (!b.rows.length) return;
    if (b.kind === 'rater_compare') gcp_rc_(o, b); else gcp_ac_(o, b);
  });
  o.counted = D.counted;
  return o;
}

/** GC_Pilot 행 → 사전 검증 Part 묶음(세트 × Part × kind)의 집계 행 (테스트 제외, 전문의 × 판정은 가장 최근 1건) */
function gcp_load_(G) {
  var D = { blocks: [], by: {}, counted: 0, rows: 0, excludedTest: 0, noVerdict: 0, unknownKind: 0, mismatch: 0, sideMismatch: 0, wave: 0 };
  var add = function (setId, part, kind, rec) {
    var k = setId + '\u0001' + part + '\u0001' + kind;
    if (!sm_has_(D.by, k)) { D.by[k] = gcp_block_(setId, part, kind, rec); D.blocks.push(D.by[k]); }
    return D.by[k];
  };
  // 세트 자료의 사전 검증 Part (판정이 아직 없어도 심사자 code 를 보이도록)
  G.sets.forEach(function (st) {
    (st.rec.data.parts || []).forEach(function (pt) {
      if (pt && GC_PILOT_KINDS.indexOf(String(pt.kind || '')) >= 0) add(st.id, String(pt.id), String(pt.kind), st.rec);
    });
  });
  var latest = {}, keys = [], wave = {};
  G.P.rows.forEach(function (o, i) {
    var sid = sm_str_(o.SessionId), itemId = sm_str_(o.ItemId);
    if (!sid || !itemId) return;
    var s = sm_has_(G.sessBy, sid) ? G.sessBy[sid] : null;
    if (((s && s.isTest) || sm_bool_(o.IsTest) === true) && !G.includeTests) { D.excludedTest++; return; }
    D.rows++;
    var cm = sm_str_(o.ClientMismatch);
    if (cm) {
      D.mismatch++;
      if (/left_identity|pref\(사이트\)|audit_order\(사이트\)/.test(cm)) D.sideMismatch++;
    }
    var kind = sm_str_(o.Kind) || (s ? s.kind : '');
    if (GC_PILOT_KINDS.indexOf(kind) < 0) { D.unknownKind++; return; }
    var v = sm_str_(o.PhysVerdict);
    if (GC_VERDICTS.indexOf(v) < 0) { D.noVerdict++; return; }
    if (s && s.pilot) wave[sid] = 1;
    var setId = sm_str_(o.SetId) ? gcSetId_(o.SetId) : (s ? s.setId : 'v1');
    var part = sm_str_(o.Part) || (s ? s.part : '');
    var code = sm_str_(o.EvaluatorCode) || (s ? s.code : ''), evId = sm_str_(o.EvaluatorId) || (s ? s.evId : '');
    var r = { o: o, i: i, sid: sid, itemId: itemId, v: v, kind: kind, setId: setId, part: part, ident: gc_ident_(G, code, evId, sid),
      at: sm_time_(o.AnsweredAt), upd: sm_time_(o.ServerUpdatedAt) };
    var key = setId + '\u0001' + part + '\u0001' + kind + '\u0001' + r.ident + '\u0001' + itemId;
    if (!sm_has_(latest, key)) { keys.push(key); latest[key] = r; }
    else if (gc_later_(r, latest[key])) latest[key] = r;
  });
  keys.forEach(function (k) {
    var r = latest[k];
    add(r.setId, r.part, r.kind, null).rows.push(gcp_row_(r));
    D.counted++;
  });
  D.blocks.forEach(gcp_judgesFromRows_);
  D.wave = Object.keys(wave).length;
  return D;
}

/** 사전 검증 Part 묶음: 심사자 code (세트 자료 parts[].judges), 그 Part 의 판정 수 */
function gcp_block_(setId, part, kind, rec) {
  rec = rec || gcSetData_(setId);
  var def = rec && rec.exact ? gcPartDef_(rec.data, part) : null;
  var jd = (def && def.judges) || {};
  var arr = kind === 'rater_compare' ? jd.raters : jd.audits;
  var items = 0;
  if (def && def.sequences && def.sequences[0]) def.sequences[0].forEach(function (k) { items += gcUnitItemCount_(String(k), rec.data); });
  return {
    set: setId, part: part, kind: kind, who: GC_PILOT_WHO[kind] || '', rows: [], items: def ? items : '', fromSet: !!def,
    judges: [Array.isArray(arr) && arr[0] ? String(arr[0]) : '', Array.isArray(arr) && arr[1] ? String(arr[1]) : ''],
    // RC: 두 AI 채점 각각의 감사(화면에 보이지 않음), AC: 두 감사가 검토한 AI 채점
    other: kind === 'rater_compare' ? sm_str_(jd.audit) : sm_str_(jd.rater)
  };
}

/** 세트 자료를 읽지 못한 묶음: 심사자 code 를 GC_Pilot 의 JudgeA · JudgeB 에서 */
function gcp_judgesFromRows_(b) {
  b.rows.forEach(function (x) {
    [[x.idA, x.judgeA], [x.idB, x.judgeB]].forEach(function (q) {
      var n = q[0] === b.who + '1' ? 0 : q[0] === b.who + '2' ? 1 : -1;
      if (n >= 0 && !b.judges[n] && q[1]) b.judges[n] = q[1];
    });
  });
}

/** 집계 행 (GC_Pilot 1행 → 표에 쓰는 값; 정답 · 일치는 전문의 판정 기준, 값이 없으면 null) */
function gcp_row_(r) {
  var o = r.o;
  var s = function (k) { return sm_str_(o[k]); };
  var same = function (x) { return x === '' ? null : r.v === x; };
  var x = {
    sid: r.sid, ident: r.ident, itemId: r.itemId, v: r.v, cell: s('Cell') || '(없음)', pat: s('SidePattern'),
    idA: s('IdentityA'), idB: s('IdentityB'), judgeA: s('JudgeA'), judgeB: s('JudgeB'),
    pos: s('PrefPosition'), pref: s('Pref'), codes: gc_codes_(o.PrefReasonCodes),
    itemSec: sm_num_(o.ItemSec), activeSec: sm_num_(o.ActiveSec),
    r1: s('R1Verdict'), r2: s('R2Verdict'), m1: s('R1AuditMark'), m2: s('R2AuditMark'),
    rater: s('RaterVerdict'), a1: sm_bool_(o.A1Agree), a2: sm_bool_(o.A2Agree), f1: s('A1Final'), f2: s('A2Final'),
    am1: s('A1Mark'), am2: s('A2Mark'), order: s('AuditOrder')
  };
  x.r1ok = same(x.r1); x.r2ok = same(x.r2);
  x.differ = x.r1 !== '' && x.r2 !== '' && x.r1 !== x.r2;
  x.raterOk = same(x.rater); x.f1ok = same(x.f1); x.f2ok = same(x.f2);
  x.flag1 = x.am1 === '' ? null : x.am1 !== 'ok';
  x.flag2 = x.am2 === '' ? null : x.am2 !== 'ok';
  if (!x.idA && (x.order === '1-2' || x.order === '2-1')) x.idA = x.order === '1-2' ? 'a1' : 'a2';
  return x;
}

function gcp_label_(b) { return (GC_PILOT_KO[b.kind] || b.kind) + ' · 세트 ' + b.set + ' · Part ' + b.part; }
/** 정체 이름: 'r1 (code)' */
function gcp_name_(b, n) { return b.who + n + (b.judges[n - 1] ? ' (' + b.judges[n - 1] + ')' : ''); }

/** 비율 칸 [x, 비율, 95% CI 하한, 상한] (Wilson; n = 0 → 빈칸) */
function gcp_rate_(x, n) {
  if (!n) return [x, '', '', ''];
  var c = sm_wilson_(x, n);
  return [x, r3_(x / n), r3_(c[0]), r3_(c[1])];
}

/** 쌍 비교 행: [구분, n, 1 참 n, 비율, CI, CI, 2 참 n, 비율, CI, CI, 1 만 참, 2 만 참, McNemar 정확 p] */
function gcp_pairRow_(label, a, f1, f2) {
  var c1 = a.filter(function (x) { return f1(x) === true; }).length, c2 = a.filter(function (x) { return f2(x) === true; }).length;
  var only1 = a.filter(function (x) { return f1(x) === true && f2(x) !== true; }).length;
  var only2 = a.filter(function (x) { return f2(x) === true && f1(x) !== true; }).length;
  return [label, a.length].concat(gcp_rate_(c1, a.length)).concat(gcp_rate_(c2, a.length)).concat([only1, only2, sm_pText_(gcp_signP_(only1, only2))]);
}

/** 선호 행: [구분, n, k1 n, %, 비슷함 n, %, k2 n, %, 부호 검정 p (k1 대 k2)] — get(x) = 정체 또는 화면 자리 */
function gcp_prefRow_(label, a, get, k1, k2) {
  var n = a.length;
  var c = function (k) { return a.filter(function (x) { return get(x) === k; }).length; };
  var pct = function (v) { return n ? r3_(v / n) : ''; };
  var c1 = c(k1), cs = c('same'), c2 = c(k2);
  return [label, n, c1, pct(c1), cs, pct(cs), c2, pct(c2), sm_pText_(gcp_signP_(c1, c2))];
}

/** 표의 행 묶음: 전체 → extra 조건 (빈 묶음은 뺌) → byCell 이면 Cell 별 (이름순) */
function gcp_groups_(rows, extra, byCell) {
  var g = [['전체', rows]];
  (extra || []).forEach(function (e) { var a = rows.filter(e[1]); if (a.length) g.push([e[0], a]); });
  if (byCell) {
    sm_uniq_(rows.map(function (x) { return x.cell; })).sort(sm_cmpStr_).forEach(function (c) {
      g.push(['Cell ' + c, rows.filter(function (x) { return x.cell === c; })]);
    });
  }
  return g;
}

function gcp_rules_() {
  return [
    '대상 = GC_Pilot: 트랙 세트(v6~)의 사전 검증 Part — AI Rater 비교(RC, rater_compare) · AI Audit 비교(AC, audit_compare) — 의 판정(백엔드 v8~). ' +
      '이 판정과 그 세션은 GC_Adjudication · GC_Concordance · GC_Summary 에 들어가지 않습니다.',
    '정체: r1 = 보고서의 AI 채점(세트 자료 parts[].judges.raters[0]), r2 = 비교할 AI 채점(raters[1]); a1 = 보고서의 감사 1(judges.audits[0]), ' +
      'a2 = 감사 2(audits[1]). 심사자는 세트 자료의 code 로만 표시합니다. 화면 자리 A(넓은 화면 왼쪽 · 휴대폰 위) · B 의 정체는 서버가 계산합니다: ' +
      '패턴 0 에서 A = 판정의 left, 세션 패턴(SidePattern) 1 이면 반대. 선호(Pref)는 화면 자리(PrefPosition)를 그 정체로 바꾼 값이며, ' +
      '사이트가 보낸 정체가 다르면 ClientMismatch 에 남기고 서버 값으로 셉니다.',
    '전문의 식별과 중복: GC_Summary 와 같습니다(EvaluatorCode → EvaluatorId → SessionId; 같은 전문의가 같은 판정을 여러 번 했으면 가장 최근 1건). ' +
      '테스트 응답은 제외(buildGcSummaryIncludingTests 에서만 포함)하고, 파일럿 차수(Wave=pilot) 세션과 진행 중 세션의 판정은 포함합니다.',
    'RC: 정답 = AI 채점의 판정이 전문의의 올바른 판정(질문 1)과 같음. AC: 동의 = 질문 2-A · 2-B 의 답을 감사 정체로 모은 값, ' +
      '반영 판정 = 그 감사의 ✗ 보정을 받아들인 판정(✓ · △ 는 AI 채점 판정 그대로), 탐지 = 감사 표시 △ · ✗.',
    '통계: 비율의 95% CI = Wilson. 두 심사자의 쌍 비교 = McNemar 정확 검정(한쪽만 맞은 판정 수의 이항 부호 검정, 양측). ' +
      '선호 · 자리 = 비슷함을 뺀 정확 부호 검정(양측, p = 0.5). 전문의 · 답변 군집과 다중 비교는 보정하지 않은 탐색적 지표입니다 — ' +
      '확인 분석은 전문의 무작위효과 모형 등으로 따로 하세요.',
    '자기 선호(self-enhancement) 편향: 이 요약은 심사자와 CDSS 답변 모델의 계열 관계를 추론하지 않습니다. 해석이 필요하면 GC_Pilot 의 ' +
      'Model(답변) · JudgeA · JudgeB · Pref · PrefJudge 로 연구책임자가 판단하세요.'
  ];
}

// [P-0] 머리말
function gcp_s0_(o, G, D) {
  o.title('가이드라인 부합도 — 사전 검증 요약 (GC_PilotSummary): AI Rater 비교 (RC) · AI Audit 비교 (AC)');
  o.add(['생성 시각', new Date()]);
  o.add(['테스트 응답', G.includeTests ? '포함 (buildGcSummaryIncludingTests)' : '제외 (IsTest=TRUE 제외)']);
  o.add(['백엔드 버전', GC_BACKEND_VERSION]);
  o.gap();
  o.title('[P-0] 머리말 — 사전 검증 Part · 심사자 code · 포함 규칙');
  o.head(['항목', '값', '설명']);
  if (!D.blocks.length) o.add(['사전 검증 Part', '없음', '트랙 세트(v6~)의 RC · AC Part 가 없거나 그 세트 자료를 읽지 못했습니다']);
  D.blocks.forEach(function (b) {
    var rcb = b.kind === 'rater_compare';
    o.add([gcp_label_(b), b.rows.length, '집계한 판정 (전문의 × 판정, 최신 1건)' + (b.items !== '' ? ' — 세트의 판정 ' + b.items + '개' : '')]);
    o.add(['  심사자 (code)', rcb
      ? 'r1 = ' + (b.judges[0] || '?') + ' · r2 = ' + (b.judges[1] || '?') + (b.other ? ' · 각 AI 채점의 감사 = ' + b.other : '')
      : 'AI 채점 = ' + (b.other || '?') + ' · a1 = ' + (b.judges[0] || '?') + ' · a2 = ' + (b.judges[1] || '?'),
      (rcb ? 'r1 = 보고서의 AI 채점(parts[].judges.raters[0]), r2 = 비교할 AI 채점(raters[1]); 감사는 화면에 보이지 않음'
        : 'a1 = 보고서의 감사 1(parts[].judges.audits[0]), a2 = 감사 2(audits[1])') +
      (b.fromSet ? '' : ' — 세트 자료를 읽지 못해 GC_Pilot.JudgeA · JudgeB 에서 읽음')]);
    o.add(['  전문의 수 (판정 1건 이상)', sm_uniqCount_(b.rows.map(function (x) { return x.ident; })),
      '판정이 있는 세션 ' + sm_uniqCount_(b.rows.map(function (x) { return x.sid; })) + '개']);
  });
  o.add(['GC_Pilot 행 (' + (G.includeTests ? '테스트 포함' : '테스트 제외') + ')', D.rows]);
  o.add(['제외한 테스트 행', G.includeTests ? '(포함 모드)' : D.excludedTest]);
  o.add(['전문의 판정이 없는 행 (집계 제외)', D.noVerdict]);
  if (D.unknownKind) o.add(['종류(Kind)를 알 수 없는 행 (집계 제외)', D.unknownKind]);
  o.add(['사이트 값이 서버와 어긋난 행 (GC_Pilot.ClientMismatch)', D.mismatch, D.sideMismatch
    ? '그중 화면 자리 · 선호의 정체가 어긋난 행 ' + D.sideMismatch + ' — 집계는 서버가 계산한 IdentityA · Pref · AuditOrder 기준' : '']);
  if (D.wave) o.add(['파일럿 차수(Wave=pilot) 세션 (포함)', D.wave, '본평가 요약과 달리 사전 검증 요약에는 포함합니다']);
  o.gap();
  o.head(['포함 · 파생 규칙']);
  gcp_rules_().forEach(function (t, i) { o.add([(i + 1) + '. ' + t]); });
  o.gap();
}

// [P-1] 참여
function gcp_s1_(o, G, D) {
  o.title('[P-1] 참여 — 사전 검증 Part 별 (테스트 ' + (G.includeTests ? '포함' : '제외') + ')');
  o.head(['Part', '세션 시작', '시작만 (started)', '진행 중 (in_progress)', '완료 (completed)', '판정이 있는 세션', '전문의 (판정 1건 이상)',
    '집계 판정 (전문의 × 판정)', '판정당 화면 시간 중앙값 (초)', '판정당 active 시간 중앙값 (초)']);
  D.blocks.forEach(function (b) {
    var sess = G.sessions.filter(function (s) {
      return s.pilotPart && s.setId === b.set && s.part === b.part && s.kind === b.kind && (G.includeTests || !s.isTest);
    });
    var by = function (st) { return sess.filter(function (s) { return s.status === st; }).length; };
    var med = function (k) { var v = b.rows.map(function (x) { return x[k]; }).filter(sm_fin_); return v.length ? r1_(median_(v)) : ''; };
    o.add([gcp_label_(b), sess.length, by('started'), by('in_progress'), by('completed'), sm_uniqCount_(b.rows.map(function (x) { return x.sid; })),
      sm_uniqCount_(b.rows.map(function (x) { return x.ident; })), b.rows.length, med('itemSec'), med('activeSec')]);
  });
  o.note('세션 = GC_Sessions 의 사전 검증 Part 세션(Kind = rater_compare / audit_compare). 시간 = GC_Pilot.ItemSec · ActiveSec (판정 화면의 세션 누적값).');
  o.gap();
}

/** 화면 자리 효과: 자리 A 대 B 선호 (비슷함을 뺀 부호 검정) — 전체, A 에 보인 정체별, 세션 패턴별 */
function gcp_pos_(o, title, Pf, b) {
  var w = b.who;
  o.title(title + ' — 화면 자리 효과: 자리 A(넓은 화면 왼쪽 · 휴대폰 위) 대 B 선호, 비슷함을 뺀 정확 부호 검정');
  o.head(['구분', '응답 n', 'A 선호 n', '%', '비슷함 n', '%', 'B 선호 n', '%', '부호 검정 p (A 대 B, 양측)']);
  var P2 = Pf.filter(function (x) { return x.pos === 'A' || x.pos === 'B' || x.pos === 'same'; });
  gcp_groups_(P2, [['A = ' + gcp_name_(b, 1), function (x) { return x.idA === w + '1'; }], ['A = ' + gcp_name_(b, 2), function (x) { return x.idA === w + '2'; }],
    ['세션 패턴 0', function (x) { return x.pat === '0'; }], ['세션 패턴 1', function (x) { return x.pat === '1'; }]], false).forEach(function (g) {
    o.add(gcp_prefRow_(g[0], g[1], function (x) { return x.pos; }, 'A', 'B'));
  });
  o.note('left(패턴 0 에서 A 에 보이는 정체)는 선정 칸 · 답변 · Part 마다 반씩, 세션 패턴(0/1)은 Part 안에서 같은 수로 배정되어 정체와 자리가 서로 상쇄됩니다. ' +
    '자리 효과가 있으면 A 대 B 의 차이로 나타나며, 정체 비교(선호 표)는 자리와 독립입니다.');
  o.gap();
}

/** 선호 이유 수: 더 낫다고 고른 정체별(그 kind 의 목록) + 비슷함(same 목록). 기타 내용은 GC_Pilot.PrefOther */
function gcp_reasons_(o, title, Pf, b, list) {
  var w = b.who;
  o.title(title + ' — 선호 이유 (여러 개 선택; % = 그 선호 응답 중)');
  o.head(['선호', '응답 n', '이유', 'code', 'n', '%']);
  [[w + '1', list, gcp_name_(b, 1)], [w + '2', list, gcp_name_(b, 2)], ['same', GC_PREF_REASONS.same, '비슷함']].forEach(function (pp) {
    var a = Pf.filter(function (x) { return x.pref === pp[0]; });
    pp[1].forEach(function (rs) {
      var c = a.filter(function (x) { return x.codes.indexOf(rs[0]) >= 0; }).length;
      o.add([pp[2], a.length, rs[1], rs[0], c, a.length ? r3_(c / a.length) : '']);
    });
  });
  o.note('기타(other) 내용은 GC_Pilot.PrefOther 에 있습니다. ' + (b.kind === 'rater_compare'
    ? '"판정이 맞음"(verdict)은 두 AI 채점의 판정이 다를 때만' : '"보정한 판정이 맞음"(correction)은 어느 감사든 판정을 보정했을 때만') + ' 화면에 보입니다.');
  o.gap();
}

// ---- AI Rater 비교 (RC): [P-2]–[P-6] ----
function gcp_rc_(o, b) {
  var R = b.rows, w = b.who, n1 = gcp_name_(b, 1), n2 = gcp_name_(b, 2), lab = gcp_label_(b);
  var differ = function (x) { return x.differ; }, same = function (x) { return !x.differ; };
  var V = R.filter(function (x) { return x.r1ok !== null && x.r2ok !== null; });
  o.title('[P-2] ' + lab + ' — 각 AI 채점의 정확도 (전문의 판정 = 질문 1 의 올바른 판정), 쌍 비교 McNemar');
  o.head(['구분', '판정 n (전문의 × 판정)', n1 + ' 정답 n', '정답률', '95% CI 하한', '95% CI 상한', n2 + ' 정답 n', '정답률', '95% CI 하한',
    '95% CI 상한', n1 + ' 만 정답', n2 + ' 만 정답', 'McNemar 정확 p (양측)']);
  gcp_groups_(V, [['두 판정이 다름', differ], ['두 판정이 같음', same]], true).forEach(function (g) {
    o.add(gcp_pairRow_(g[0], g[1], function (x) { return x.r1ok; }, function (x) { return x.r2ok; }));
  });
  o.note('두 판정이 같으면 둘 다 맞거나 둘 다 틀리므로, McNemar 검정의 정보는 두 판정이 다른 판정에서만 나옵니다. Cell = 선정 칸(세트 자료). CI = Wilson, 전문의 · 답변 군집 미보정.');
  o.gap();

  var Pf = R.filter(function (x) { return x.pref === w + '1' || x.pref === w + '2' || x.pref === 'same'; });
  o.title('[P-3] ' + lab + ' — "어느 AI 채점이 더 낫습니까?" 선호 (정체 기준), 비슷함을 뺀 정확 부호 검정');
  o.head(['구분', '응답 n', n1 + ' 선호 n', '%', '비슷함 n', '%', n2 + ' 선호 n', '%', '부호 검정 p (' + w + '1 대 ' + w + '2, 양측)']);
  gcp_groups_(Pf, [['두 판정이 다름', differ], ['두 판정이 같음', same],
    ['다름 · ' + n1 + ' 만 정답', function (x) { return x.differ && x.r1ok === true && x.r2ok === false; }],
    ['다름 · ' + n2 + ' 만 정답', function (x) { return x.differ && x.r2ok === true && x.r1ok === false; }],
    ['다름 · 둘 다 오답', function (x) { return x.differ && x.r1ok === false && x.r2ok === false; }]], true).forEach(function (g) {
    o.add(gcp_prefRow_(g[0], g[1], function (x) { return x.pref; }, w + '1', w + '2'));
  });
  o.note('% 의 분모 = 그 행의 응답 n. 부호 검정 = ' + w + '1 선호 대 ' + w + '2 선호(비슷함 제외)의 이항 검정(p = 0.5). ' +
    '"다름 · … 만 정답" 행은 전문의 판정과 같은 판정을 한 AI 채점을 더 낫다고 골랐는지 보여 줍니다.');
  o.gap();

  gcp_pos_(o, '[P-4] ' + lab, Pf, b);
  gcp_reasons_(o, '[P-5] ' + lab, Pf, b, GC_PREF_REASONS.rater_compare);

  o.title('[P-6] ' + lab + ' — 각 AI 채점에 대한 감사' + (b.other ? '(' + b.other + ')' : '') + ' 표시(화면에 보이지 않음)와 그 AI 채점의 정답 여부 (전문의 기준)');
  o.head(['AI 채점', '판정 n', '△·✗ & 오답 (참 양성)', '△·✗ & 정답 (거짓 양성)', '✓ & 오답 (거짓 음성)', '✓ & 정답 (참 음성)',
    '민감도 (오답 중 △·✗)', '95% CI 하한', '95% CI 상한', '특이도 (정답 중 ✓)', '95% CI 하한', '95% CI 상한']);
  [[1, 'm1', 'r1ok'], [2, 'm2', 'r2ok']].forEach(function (z) {
    var a = R.filter(function (x) { return x[z[1]] !== '' && x[z[2]] !== null; });
    var cnt = function (flag, right) { return a.filter(function (x) { return (x[z[1]] !== 'ok') === flag && x[z[2]] === right; }).length; };
    var tp = cnt(true, false), fp = cnt(true, true), fn = cnt(false, false), tn = cnt(false, true);
    o.add([gcp_name_(b, z[0]), a.length, tp, fp, fn, tn].concat(gcp_rate_(tp, tp + fn).slice(1)).concat(gcp_rate_(tn, tn + fp).slice(1)));
  });
  o.note('감사 표시 = 세트 자료에 있는, 각 AI 채점 판정에 대한 AI 감사의 표시입니다(전문의에게는 보이지 않음). 양성 = △ · ✗(문제 있음), 정답 = AI 채점 판정 = 전문의 판정.');
  o.gap();
}

// ---- AI Audit 비교 (AC): [P-7]–[P-13] ----
function gcp_ac_(o, b) {
  var R = b.rows, w = b.who, n1 = gcp_name_(b, 1), n2 = gcp_name_(b, 2), lab = gcp_label_(b);
  var wrong = function (x) { return x.raterOk === false; }, right = function (x) { return x.raterOk === true; };
  var rk = [['AI 채점 오답 (전문의 ≠ AI 채점)', wrong], ['AI 채점 정답 (전문의 = AI 채점)', right]];

  var A = R.filter(function (x) { return x.a1 !== null && x.a2 !== null; });
  o.title('[P-7] ' + lab + ' — 각 AI 감사의 의견에 대한 동의 (화면의 질문 2-A · 2-B 를 감사 정체로), 쌍 비교 McNemar');
  o.head(['구분', '판정 n (두 질문 모두 답함)', n1 + ' 동의 n', '동의율', '95% CI 하한', '95% CI 상한', n2 + ' 동의 n', '동의율', '95% CI 하한',
    '95% CI 상한', n1 + ' 만 동의', n2 + ' 만 동의', 'McNemar 정확 p (양측)']);
  gcp_groups_(A, rk, true).forEach(function (g) {
    o.add(gcp_pairRow_(g[0], g[1], function (x) { return x.a1; }, function (x) { return x.a2; }));
  });
  o.note('두 감사는 같은 AI 채점' + (b.other ? '(' + b.other + ')' : '') + ' 판정을 검토합니다. 전문의 판정 = 질문 1 의 답(동의 → AI 채점 판정). CI = Wilson, 전문의 군집 미보정.');
  o.gap();

  var F = R.filter(function (x) { return x.f1ok !== null && x.f2ok !== null; });
  o.title('[P-8] ' + lab + ' — 감사를 반영한 판정 = 전문의 판정 (✗ 보정을 받아들인 판정, ✓ · △ 는 AI 채점 판정 그대로), 쌍 비교 McNemar');
  o.head(['구분', '판정 n', n1 + ' 반영 = 전문의 n', '비율', '95% CI 하한', '95% CI 상한', n2 + ' 반영 = 전문의 n', '비율', '95% CI 하한',
    '95% CI 상한', n1 + ' 만 일치', n2 + ' 만 일치', 'McNemar 정확 p (양측)', 'AI 채점 원판정 = 전문의 n', '비율']);
  gcp_groups_(F, rk, true).forEach(function (g) {
    var a = g[1], k = a.filter(right).length;
    o.add(gcp_pairRow_(g[0], a, function (x) { return x.f1ok; }, function (x) { return x.f2ok; }).concat([k, a.length ? r3_(k / a.length) : '']));
  });
  o.gap();

  var T = R.filter(function (x) { return x.raterOk !== null && x.flag1 !== null && x.flag2 !== null; });
  var fl1 = function (x) { return x.flag1; }, fl2 = function (x) { return x.flag2; };
  o.title('[P-9] ' + lab + ' — AI 채점 오류 탐지: 전문의 판정 ≠ AI 채점 판정일 때 △ · ✗ 비율(민감도), 같을 때(거짓 경보율), 쌍 비교 McNemar');
  o.head(['구분', '판정 n', n1 + ' 해당 n', '비율', '95% CI 하한', '95% CI 상한', n2 + ' 해당 n', '비율', '95% CI 하한', '95% CI 상한',
    n1 + ' 만', n2 + ' 만', 'McNemar 정확 p (양측)']);
  o.add(gcp_pairRow_('AI 채점 오답 — △ · ✗ 표시 (민감도)', T.filter(wrong), fl1, fl2));
  o.add(gcp_pairRow_('AI 채점 정답 — △ · ✗ 표시 (거짓 경보율)', T.filter(right), fl1, fl2));
  o.add(gcp_pairRow_('AI 채점 오답 — 반영 판정 = 전문의 (✗ 가 바르게 보정)', F.filter(wrong), function (x) { return x.f1ok; }, function (x) { return x.f2ok; }));
  o.note('민감도 = AI 채점이 틀린 판정(전문의 기준)을 감사가 △ · ✗ 로 짚은 비율, 거짓 경보율 = 맞은 판정을 △ · ✗ 로 짚은 비율. ' +
    '세 번째 행 = AI 채점이 틀린 판정 중 감사의 보정(✗)까지 전문의 판정과 같은 비율.');
  o.gap();

  var Pf = R.filter(function (x) { return x.pref === w + '1' || x.pref === w + '2' || x.pref === 'same'; });
  o.title('[P-10] ' + lab + ' — "어느 AI 감사가 더 낫습니까?" 선호 (정체 기준), 비슷함을 뺀 정확 부호 검정');
  o.head(['구분', '응답 n', n1 + ' 선호 n', '%', '비슷함 n', '%', n2 + ' 선호 n', '%', '부호 검정 p (' + w + '1 대 ' + w + '2, 양측)']);
  gcp_groups_(Pf, rk, true).forEach(function (g) { o.add(gcp_prefRow_(g[0], g[1], function (x) { return x.pref; }, w + '1', w + '2')); });
  o.note('% 의 분모 = 그 행의 응답 n. 부호 검정 = ' + w + '1 선호 대 ' + w + '2 선호(비슷함 제외)의 이항 검정(p = 0.5).');
  o.gap();

  gcp_pos_(o, '[P-11] ' + lab, Pf, b);
  gcp_reasons_(o, '[P-12] ' + lab, Pf, b, GC_PREF_REASONS.audit_compare);

  var AO = A.filter(function (x) { return x.idA === w + '1' || x.idA === w + '2'; });
  var at1 = AO.filter(function (x) { return x.idA === w + '1'; }), at2 = AO.filter(function (x) { return x.idA === w + '2'; });
  var yes = function (arr, f) { return arr.filter(function (x) { return f(x) === true; }).length; };
  var ordRow = function (label, nA, kA, nB, kB) {
    var ra = gcp_rate_(kA, nA), rb = gcp_rate_(kB, nB);
    return [label, nA].concat(ra).concat([nB]).concat(rb).concat([ra[1] !== '' && rb[1] !== '' ? r3_(ra[1] - rb[1]) : '']);
  };
  var g1 = function (x) { return x.a1; }, g2 = function (x) { return x.a2; };
  o.title('[P-13] ' + lab + ' — 점검: 같은 AI 감사가 자리 A / B 에 보였을 때의 동의율 (AuditOrder 1-2 = ' + w + '1 이 A, 2-1 = ' + w + '2 가 A)');
  o.head(['감사', '자리 A n', '동의 n', '동의율', '95% CI 하한', '95% CI 상한', '자리 B n', '동의 n', '동의율', '95% CI 하한', '95% CI 상한', '차이 (A − B)']);
  o.add(ordRow(n1, at1.length, yes(at1, g1), at2.length, yes(at2, g1)));
  o.add(ordRow(n2, at2.length, yes(at2, g2), at1.length, yes(at1, g2)));
  o.add(ordRow('두 감사 합침 (자리만)', AO.length, yes(AO, function (x) { return x.idA === w + '1' ? x.a1 : x.a2; }),
    AO.length, yes(AO, function (x) { return x.idA === w + '1' ? x.a2 : x.a1; })));
  o.note('두 감사는 함께 열리고 자리만 다릅니다. 자리에 따라 동의율이 크게 다르면 화면 배치(왼쪽 · 위를 더 따르는 경향)를 의심하세요. CI = Wilson, 전문의 군집 미보정.');
  o.gap();
}

/** GC_Codebook: GC_Pilot 컬럼 설명 (gc.gs gcCbDefs_ 가 호출; 여러 시트 공통 열은 gcCbDefs_ 의 설명을 씀) */
function gcCbPilotDefs_(a, V, CUM) {
  var P = function (k, desc, type) { a(GC_SHEET.PILOT + '.' + k, desc, type); };
  var MARK = 'major = ✗ 판정 보정 / minor = △ 미세한 오류 / ok = ✓ 문제 없음';
  P('Part', '사전 검증 Part (트랙 세트의 parts[].id)', 'RC = AI Rater 비교 / AC = AI Audit 비교');
  P('Kind', '판정의 종류 (서버가 읽은 세트 자료의 item.kind)', 'rater_compare / audit_compare');
  P('SidePattern', '화면 자리 패턴 = 세션의 audit_pattern (gc_start 가 제시 순서와 함께 Part 안에서 균형 배정): 0 = 판정의 left 가 자리 A, 1 = 반대', '0 / 1 / 빈칸 = 알 수 없음');
  P('UnitKey', '답변 묶음 키 (사전 검증 Part 는 Part 접두어가 붙음; 전문의에게는 "답변 n" 으로만 표시)', '<Part>/<환자_모델> (예: RC/P051_…)');
  P('ItemId', '사전 검증 판정 ID (Part 접두어 + 원래 판정 ID)', '<Part>/<환자_모델>|C<조합>|<Element>');
  P('BaseItemId', '원래 판정 ID (보고서의 판정; 같은 판정이 본평가 Part 에도 있으면 그 ItemId 와 같음)', '<환자_모델>|C<조합>|<Element>');
  P('TargetKey', '부합도 대상 키 (Part 접두어 포함; 사전 검증은 부합도를 집계하지 않음)', '<UnitKey>|C<n>|P<3–5>');
  P('Cell', '선정 칸 (세트 자료 item.cell: 두 심사자의 판정 · 감사 표시 조합; 정의는 tools/cases_lib/select_tracks.py)', '문자열');
  P('Tier', '임상 복잡도 등급 (선정 층)', '문자열 (예: high)');
  P('Complexity', '임상 복잡도 점수 (선정에 쓴 값)', '실수');
  P('Stratum', '선정 층 (Cell|Tier)', '문자열');
  P('IdentityA', '화면 자리 A(넓은 화면 왼쪽 · 휴대폰 위)에 보인 쪽의 정체 — 서버 계산 (패턴 0 에서 left, SidePattern 1 이면 반대)', 'RC: r1 / r2, AC: a1 / a2');
  P('IdentityB', '화면 자리 B 에 보인 쪽의 정체 (서버 계산)', 'RC: r1 / r2, AC: a1 / a2');
  P('JudgeA', '자리 A 의 심사자 code (세트 자료 parts[].judges: RC = raters[0 · 1], AC = audits[0 · 1])', 'code (cases/models.json)');
  P('JudgeB', '자리 B 의 심사자 code', 'code (cases/models.json)');
  P('PhysVerdict', '전문의 판정 — RC: 질문 1 "올바른 판정", AC: 질문 1 (동의 또는 "그대로" → AI 채점 판정)', V);
  P('R1Verdict', 'RC: AI 채점 r1 (보고서의 AI 채점) 의 판정 (세트 자료)', 'met / deducted');
  P('R2Verdict', 'RC: AI 채점 r2 (비교할 AI 채점) 의 판정 (세트 자료)', 'met / deducted');
  P('R1Correct', 'RC: r1 판정 = 전문의 판정 (서버 계산)', 'TRUE/FALSE');
  P('R2Correct', 'RC: r2 판정 = 전문의 판정 (서버 계산)', 'TRUE/FALSE');
  P('R1AuditMark', 'RC: r1 판정에 대한 AI 감사 표시 (화면에 보이지 않음, 세트 자료)', MARK);
  P('R1AuditCorrected', 'RC: r1 판정의 감사가 고친 판정 (✗ 만)', 'met / deducted / 빈칸');
  P('R2AuditMark', 'RC: r2 판정에 대한 AI 감사 표시 (화면에 보이지 않음, 세트 자료)', MARK);
  P('R2AuditCorrected', 'RC: r2 판정의 감사가 고친 판정 (✗ 만)', 'met / deducted / 빈칸');
  P('RaterVerdict', 'AC: 두 감사가 검토한 AI 채점의 판정 (세트 자료)', 'met / deducted');
  P('RaterAgree', 'AC 질문 1: AI 채점의 판정과 근거에 동의하는지', 'TRUE/FALSE');
  P('RaterReasons', 'AC 질문 1 비동의 이유 (한국어 원문, 여러 개는 "; "; 목록은 GC_Judgments.RaterReasons 와 같음)', '문자열');
  P('RaterReasonCodes', 'AC 질문 1 비동의 이유 code (여러 개는 ";")', 'missed; credited; criterion; patient; clinical; support; other');
  P('RaterOther', 'AC 질문 1 "기타" 내용 (기타를 골랐을 때만)', '문자열');
  P('PreAuditRaterAgree', 'AC: 두 감사 의견이 열리던 순간의 질문 1 답 (감사를 보기 전의 판단)', 'TRUE/FALSE');
  P('PreAuditPhysVerdict', 'AC: 두 감사 의견이 열리던 순간의 전문의 판정', V);
  [['A1', 'a1 (보고서의 감사 1)'], ['A2', 'a2 (보고서의 감사 2)']].forEach(function (z) {
    var k = z[0], nm = z[1];
    P(k + 'Mark', 'AC: 감사 ' + nm + ' 의 표시', MARK);
    P(k + 'Category', 'AC: 감사 ' + nm + ' 의 지적 분류', '문자열');
    P(k + 'Corrected', 'AC: 감사 ' + nm + ' 가 고친 판정 (✗ 만)', 'met / deducted / 빈칸');
    P(k + 'Final', 'AC: 감사 ' + nm + ' 를 반영한 판정 (= 그 감사의 보정, 없으면 AI 채점 판정)', 'met / deducted');
    P(k + 'Kind', 'AC: 감사 ' + nm + ' 에 대한 질문의 이유 목록 종류 = 그 감사 표시의 종류', 'ok / minor / major (GC_Judgments.AuditKind 와 같은 규칙)');
    P(k + 'Agree', 'AC: 감사 ' + nm + ' 의 의견에 동의하는지 (그 감사가 보인 자리의 질문 2-A 또는 2-B)', 'TRUE/FALSE');
    P(k + 'Reasons', 'AC: 감사 ' + nm + ' 비동의 이유 (한국어 원문, 목록은 GC_Judgments.AuditReasons 와 같음)', '문자열');
    P(k + 'ReasonCodes', 'AC: 감사 ' + nm + ' 비동의 이유 code (GC_Judgments.AuditReasonCodes 와 같은 code)', '문자열');
    P(k + 'Other', 'AC: 감사 ' + nm + ' 에 대한 "기타" 내용 (기타를 골랐을 때만)', '문자열');
    P(k + 'FinalMatch', 'AC: 감사 ' + nm + ' 반영 판정 = 전문의 판정 (서버 계산)', 'TRUE/FALSE');
    P(k + 'ConsistencyNote', 'AC: 감사 ' + nm + ' 에 동의했지만 질문 1 과 맞지 않는다는 확인 알림이 뜬 채 저장됨', 'verdict / basis / 빈칸');
    P(k + 'TTFDSec', 'AC: 감사 의견이 열린 뒤 감사 ' + nm + ' 질문의 첫 선택까지 시간', '실수 (초)');
  });
  P('AuditOrder', 'AC: 두 감사가 보인 자리 (서버 계산, IdentityA 와 같은 정보)', '1-2 = a1 이 A / 2-1 = a2 가 A');
  P('AuditRevealSec', 'AC: 두 감사 의견이 함께 열릴 때까지 시간 (질문 1 을 다 답한 때)', '실수 (초)');
  P('PrefPosition', '"어느 쪽이 더 낫습니까?" 의 답 (화면 자리)', 'A / B / same = 비슷함');
  P('Pref', '더 낫다고 고른 쪽의 정체 — 서버가 PrefPosition 과 IdentityA · IdentityB 로 계산 (사이트 값이 다르면 ClientMismatch)', 'r1 / r2 / a1 / a2 / same');
  P('PrefJudge', '더 낫다고 고른 쪽의 심사자 code (same = 빈칸)', 'code (cases/models.json)');
  P('PrefReasons', '선호 이유 (한국어 원문, 여러 개는 "; "): A · B 를 고르면 그 kind 의 목록, 비슷함이면 same 목록', '문자열');
  P('PrefReasonCodes', '선호 이유 code (여러 개는 ";")', 'RC: verdict; reason; quotes; refs; patient; concise; other / AC: caught; no_false; correction; explanation; refs; concise; other / same: both_good; both_flawed; minor_diff; other');
  P('PrefOther', '선호 이유 "기타" 내용 (기타를 골랐을 때만)', '문자열');
  P('PrefTTFDSec', '선호 질문의 첫 선택까지 시간 (AC: 감사 의견이 열린 뒤부터)', '실수 (초)');
  P('ActiveSec', '판정 화면 active 시간' + CUM, '실수 (초)');
  P('TTFDSec', '첫 결정까지 시간 (질문 1 의 첫 선택)', '실수 (초)');
  P('Changes', '첫 결정 이후 결정을 바꾼 횟수 (질문의 답과 선호; 이유 선택은 제외)' + CUM, '정수');
  P('Visits', '이 판정 화면을 연 횟수 (다시 돌아와 본 횟수 · 새로고침 후 이어 본 횟수 포함)' + CUM, '정수');
  P('OpenedSource', '채점 항목의 가이드라인 출처 원문을 한 번이라도 펼쳤는지' + CUM, 'TRUE/FALSE');
  P('OpenedRefs', 'Reference 팝업을 연 횟수' + CUM, '정수');
  P('ClientMismatch', '사이트가 보낸 값이 서버 값과 다른 점 (빈칸 = 일치; 집계는 서버 값). 세트 자료를 읽지 못함 · data_version · left_identity(사이트) · ' +
    'pref(사이트) · audit_order(사이트) · r1_verdict(사이트) · ai_final · 모르는 이유 code · 화면 조건에 맞지 않는 선호 이유 등', '문자열 ("; " 로 연결)');
  P('RaterCorrect', 'AC: AI 채점 판정 = 전문의 판정 (서버 계산; 오른쪽 끝에 추가한 열)', 'TRUE/FALSE');
}
