// ============================================================
// GUIDELINE-CONCORDANCE BACKEND (gas/gc/gc.gs)
// ============================================================
/**
 * 가이드라인 부합도 전문의 검증 (GC, 사이트 /gc/) — 계약: docs/GC_CONTRACT.md
 * 임상 수용성 평가(CA)와 별개의 Apps Script 프로젝트·스프레드시트 (진입점은 gas/gc/gc_main.gs)
 *
 * 수집 (doPost 가 잠금·JSON·UUID·study_id 검사 후 gcHandle_ 호출, 요청 원문은 GC_Raw)
 *   gc_start     세션 행 생성 + Part 안에서 균형 배정한 제시 순서 { ok, seq_index } (+ 감사가 둘이고 순서를 바꾸는 세트(v5~):
 *                감사 순서 패턴 audit_pattern 0/1 — 패턴을 먼저, 그 패턴 안에서 제시 순서를 균형 배정; 백엔드 v7~)
 *   gc_judgment  판정 1건 upsert (SessionId + ItemId), 수정 재전송 시 덮어씀
 *   gc_finish    판정 전체 + 마지막 문항(End_*) + 세션 시간, 재전송해도 결과가 같음
 *   gc_progress  이탈 지점 (완료 세션은 건드리지 않음)
 *   시트: GC_Sessions(세션 1행), GC_Judgments(세션 × 판정 1행), GC_Raw(요청 원문)
 *   트랙 세트(v6~, 백엔드 v8~): 판정마다 kind(서버가 읽은 세트 자료의 item.kind)로 나눠 기록한다 — 본평가(main) 판정은 전과 같이
 *     GC_Judgments, 사전 검증(rater_compare = AI Rater 비교 RC, audit_compare = AI Audit 비교 AC) 판정은 GC_Pilot(세션 × 판정 1행,
 *     같은 upsert 규칙; gas/gc/gc_pilot.gs). GC_Sessions.Kind = 그 세션 Part 의 kind (트랙 세트가 아니면 빈칸).
 *   AI 감사 확인(세트 v7~, kind audit_check, 백엔드 v9~; gas/gc/gc_check.gs): 판정은 GC_Judgments (Kind = audit_check; 사이트 v7.1~ ·
 *     백엔드 v9.3~ = 두 질문 문항 그대로 — 질문 1 RaterAgree … → 질문 2 AuditAgree …, PhysVerdict = 질문 1, VerdictSource q1; 사이트
 *     v7.0 의 한 질문 문항(AI 감사 의견에 동의?)은 표로 정한 판정 agree / reason / explicit), 요청마다 실려 오는
 *     조합 선택(p.choices)은 GC_Choices (세션 × 답변 1행), GC_Sessions.Choices · ChoicesN · ItemsTotal(고른 조합의 판정 수 합).
 *   모든 POST 응답에 backend(백엔드 버전)를 싣는다 (백엔드 v9~, gc_main.gs gcJson_).
 *
 * 요약 (buildGcSummary, 10분 트리거 refreshGcSummaryIfDirty 가 GC_SUMMARY_DIRTY='1' 일 때 실행)
 *   GC_Adjudication  검증 대상 판정(AI 감사가 △/✗ 표시)마다 전문의 판정 집계와 확정 상태
 *   GC_Concordance   TargetKey 별 부합도: AI Rater 원판정 → AI 감사 → 전문의 확정 반영 (ConcordanceScore)
 *   GC_Summary       논문용 표 (참여 흐름, 검증자 특성, 판정별 결과, 일치도, 점수표, 소요 시간, 마지막 문항)
 *   GC_PilotSummary  사전 검증 Part 의 요약 [P-0]… (GC_Pilot 행이 있을 때만, 백엔드 v8~). 위 세 시트에는 사전 검증 판정·세션이 들어가지 않음
 *   (GC_Summary [7-1]–[7-6]: AI 감사 확인 Part(세트 v7~)의 조합 선택 · AI 감사 이의의 타당성 · ✓ 확인 · 전문의 판정(질문 1) · 시간 ·
 *    질문 1 비동의 이유와 확인 알림, 백엔드 v9~; 이 판정은 [4] · [4-2]–[4-7] · [4-12] 에 넣지 않음)
 *   GC_Codebook      모든 GC 시트의 컬럼 설명
 *   CA 연결: GC_Concordance 의 TargetKey·ConcordanceScore 를 CA 스프레드시트의 Concordance 시트에 붙여 넣으면
 *   CA Summary [14] 에 나란히 표시된다 (두 프로젝트는 서로의 시트를 읽지 않음).
 *
 * 케이스 세트 (백엔드 v4): 판정 메타데이터와 Part 는 케이스 세트마다 사이트의 gc/data/sets/<세트>.json 에서 읽는다
 *   (gcSetData_: UrlFetchApp → CacheService 10분 → 형식 확인 → 실패하면 내장 사본 GC_ITEMS). GC_ITEMS 는
 *   tools/build_gas.py 가 빌드 때의 활성 세트를 GcCode.gs 끝에 붙인 것이다. 그래서 케이스·세트를 바꿔도 다시 붙여넣을 필요가 없다.
 *   요청마다 SetId(빈칸 = v1)와 화면 언어 UiLang(빈칸 = ko)을 기록하고, 요약은 세트별로 집계한다.
 * 시트 유틸리티(table_, tWrite_, cell_, sm_write_ …)는 같은 빌드가 CA 소스(gas/src)에서 이름으로 복사해 온다.
 */

var GC_STUDY_ID = 'T2D-GC-2026';
var GC_ACTIONS = ['gc_start', 'gc_judgment', 'gc_finish', 'gc_progress'];
var GC_SHEET = {
  VISITS: 'Visits', SESS: 'GC_Sessions', JUDG: 'GC_Judgments', RAW: 'GC_Raw',
  ADJ: 'GC_Adjudication', CONC: 'GC_Concordance', SUMMARY: 'GC_Summary', CODEBOOK: 'GC_Codebook',
  // 백엔드 v8~ (트랙 세트 v6~): 사전 검증 Part 의 판정 · 그 요약
  PILOT: 'GC_Pilot', PILOT_SUM: 'GC_PilotSummary',
  // 백엔드 v9~ (세트 v7~, kind audit_check): 답변(CDSS 모델)마다 전문의가 고른 처방 조합
  CHOICES: 'GC_Choices'
};
var GC_VERDICTS = ['met', 'deducted', 'not_applicable'];          // PhysVerdict_code = 순서 + 1
var GC_VERDICT_KO = { met: '충족', deducted: '감점', not_applicable: '채점 대상 아님' };
var GC_MARK_KO = { major: '✗ (판정 보정)', minor: '△ (미세한 오류)', ok: '✓ (문제 없음)' };   // 판정 화면(gc/gc.js MARK)과 같은 이름
var GC_MARKS = ['major', 'minor', 'ok'];                            // 요약 표의 감사 표시 순서
// 두 질문 문항(사이트 2026-12-01~, gc/gc-config.js RATER_REASONS / AUDIT_REASONS 와 같은 code · 한국어 label — 시트에는 이 label 로 기록)
//   질문 1 = AI 채점의 판정과 근거에 동의하는지, 질문 2 = AI 감사의 의견에 동의하는지. 비동의 이유는 여러 개, 'other' 는 내용을 함께 받음.
//   감사 이유 목록은 감사 표시의 종류(AuditKind)마다 다르다: ok = ✓, minor = △ (✗ 인데 판정을 바꾸지 않은 감사 포함), major = ✗ 판정 보정
var GC_REASONS = {
  rater: [['missed', '답변에 있는 내용을 놓침'], ['credited', '답변에 없는 내용을 인정함'], ['criterion', '감점 기준을 잘못 적용함'],
    ['patient', '환자 기록을 잘못 읽음'], ['clinical', '임상적으로 틀린 판단'], ['support', '근거가 판정을 뒷받침하지 않음'], ['other', '기타']],
  audit: {
    ok: [['missed_verdict', '감사가 AI 채점의 판정 오류를 놓침'], ['missed_basis', '감사가 AI 채점의 근거 문제를 놓침'], ['other', '기타']],
    minor: [['no_problem', '근거에 문제가 없음'], ['needs_change', '판정도 바꿔야 함'], ['wrong_reason', '문제는 있지만 이유가 다름'], ['other', '기타']],
    major: [['wrong_correction', 'AI 채점 판정이 맞음'], ['minor_enough', '판정을 바꿀 정도는 아님'], ['wrong_target', '보정한 판정도 틀림'],
      ['wrong_reason', '보정은 맞지만 이유가 다름'], ['misread', '감사가 기록·기준을 잘못 해석함'], ['other', '기타']]
  }
};
// 사전 검증 Part(트랙 세트 v6~)의 "어느 쪽이 더 낫습니까?" 이유 (gc/gc-config.js PREF_REASONS 와 같은 code · 한국어 label, 같은 순서)
//   A·B 를 고르면 그 kind 의 목록, 비슷함(same)이면 same 목록. 사이트는 'verdict' 를 두 AI 채점의 판정이 다를 때만,
//   'correction' 을 어느 감사든 판정을 보정했을 때만 보인다 (그 밖에 오면 저장하고 ClientMismatch 에 남김).
var GC_PREF_REASONS = {
  rater_compare: [['verdict', '판정이 맞음'], ['reason', '판정 사유가 더 정확함'], ['quotes', '답변 인용이 더 정확함'],
    ['refs', '근거(Reference)가 더 적절함'], ['patient', '환자 정보를 더 정확히 반영함'], ['concise', '더 간결하고 명확함'], ['other', '기타']],
  audit_compare: [['caught', '실제 오류를 바르게 짚음'], ['no_false', '문제없는 채점을 바르게 인정함'], ['correction', '보정한 판정이 맞음'],
    ['explanation', '감사 의견이 더 정확하고 구체적임'], ['refs', '근거(Reference)가 더 적절함'], ['concise', '더 간결하고 명확함'], ['other', '기타']],
  same: [['both_good', '둘 다 적절함'], ['both_flawed', '둘 다 비슷한 문제가 있음'], ['minor_diff', '차이가 사소함'], ['other', '기타']]
};
var GC_KIND_KO = { ok: '✓ 문제 없음', minor: '△ 미세한 오류 (판정 유지)', major: '✗ 판정 보정' };
// 케이스 세트 자료 (tools/build_cases.py 가 만든 사이트 파일). Part → 답변(unit) 묶음도 세트 자료의 parts 에서 읽는다.
var GC_SET_BASE = 'https://eval.asclep.org/gc/data/sets/';
var GC_SET_CACHE_SEC = 600;                 // CacheService 10분
var GC_SET_MEMO_ = {};                      // 요청(실행) 안의 메모 — doPost · buildGcSummary 시작 때 비운다
var GC_STATUS = {
  PENDING: '대기', UNANIMOUS: '확정(만장일치)', MAJORITY: '확정(다수결)', SINGLE: '잠정(1인)', REVIEW: '추가 검토 필요'
};
var GC_STATUS_ORDER = ['확정(만장일치)', '확정(다수결)', '잠정(1인)', '추가 검토 필요', '대기'];
// 검증자 특성 · 마지막 문항 (gc/gc-config.js PROFILE_FIELDS / END_ITEMS 와 같은 선택지 순서)
var GC_OPT = {
  board_years: ['5년 미만', '5–9년', '10–19년', '20년 이상'],
  setting: ['상급종합병원', '종합병원', '병원·의원', '기타'],
  // CA config.js COMMON_FIELDS 의 ai_freq 와 같은 선택지·코드(1–5)
  ai_freq: ['사용한 적 없음', '주 1회 미만', '주 1–2회', '주 3–6회', '거의 매일']
};
var GC_CB_ITEMS = {
  board_years: ['Eval_', '분과전문의 취득 후 경력', '5년 미만, 5–9년, 10–19년, 20년 이상', true],
  setting: ['Eval_', '주 근무 기관', '상급종합병원, 종합병원, 병원·의원, 기타', true],
  ai_freq: ['Eval_', '진료·학습·연구에 생성형 AI(대화형 AI 챗봇 등)나 AI 진료 보조 도구를 사용하는 빈도', '1 사용한 적 없음, 2 주 1회 미만, 3 주 1–2회, 4 주 3–6회, 5 거의 매일', true],
  info_sufficient: ['End_', 'CDSS 답변·AI 채점 판정·AI 감사 의견만으로 판정을 확정하기에 정보가 충분했다', '1 전혀 그렇지 않다 … 5 매우 그렇다', true],
  hitl_acceptable: ['End_', 'AI 감사가 표시한 판정만 전문의가 확정하고 나머지는 AI 판정을 쓰는 방식은 타당하다', '1 전혀 그렇지 않다 … 5 매우 그렇다', true]
};
var GC_ADJ_COLS = ['ItemId', 'UnitKey', 'Element', 'Title', 'Combo', 'Question', 'AuditMark', 'AuditCategory', 'RaterVerdict',
  'AIFinal', 'N', 'AgreeN', 'Met', 'Deducted', 'NotApplicable', 'Adjudicated', 'Status', 'Comments', 'SetId',
  'Model', 'RaterAgreeN', 'AuditAgreeN',
  // 백엔드 v6~ (감사가 둘인 세트·층화 표본; 빈칸 = 해당 없음)
  'Audit2Mark', 'Audit2Category', 'AIFinal2', 'Audit2AgreeN', 'Stratum', 'StratumN', 'StratumSampled', 'SampleWeight'];
var GC_CONC_COLS = ['TargetKey', 'N_AI', 'Met_Raw', 'Met_AI', 'Score_Raw', 'Score_AI', 'N_Adj', 'Met_Adj', 'ConcordanceScore',
  'FlaggedItems', 'Adjudicated', 'Pending', 'SetId',
  // 백엔드 v6~: AI 감사 2 의 보정을 반영한 충족 수·부합도 (감사가 둘인 세트만)
  'Met_AI2', 'Score_AI2'];

// ============================================================
// HEADERS
// ============================================================
function gcSessHeaders_() {
  return ['FirstSeenAt', 'ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part',
    'SequenceIndex', 'SeqSource', 'Order', 'Status', 'ItemsTotal', 'ItemsDone', 'AgreeN', 'DisagreeN', 'LinkedSessionId',
    'SessionOrdinal', 'DeviceId', 'VisitId', 'Src', 'Site', 'Wave', 'PartPreselected', 'ConsentVersion', 'ConsentAt',
    'ConsentInherited', 'InstrumentVersion', 'Incentive', 'StartedAt', 'FinishedAt', 'TotalActiveMin', 'TotalWallMin', 'Resumes',
    'SendFailures', 'FurthestUnit', 'FurthestItem', 'LastActivityAt', 'OverallComment', 'FormFactor', 'ViewportW', 'ViewportH',
    'UserAgent', 'AppVersion', 'DataVersion', 'BackendVersion', 'UiLang', 'UiLangStart', 'UiLangs', 'UiLangSwitches', 'SetId',
    'RaterAgreeN', 'RaterDisagreeN', 'AuditAgreeN', 'AuditDisagreeN',
    // 감사가 둘인 세트 (백엔드 v6~, 세트 v4~): 질문 3 · AI 감사 2
    'Audit2AgreeN', 'Audit2DisagreeN',
    // 감사 제시 순서 (백엔드 v7~, 세트 v5~): 세션의 감사 순서 패턴 0/1 과 그 출처 (server / seq / test)
    'AuditPattern', 'AuditPatternSource',
    // 트랙 세트 (백엔드 v8~, 세트 v6~): 세션 Part 의 kind (main / rater_compare / audit_compare / audit_check; 빈칸 = 트랙 세트가 아님).
    // 사전 검증 Part 세션의 ItemsDone · 동의 수는 GC_Pilot 에서 센다 (AuditPattern = 화면 자리 A·B 패턴)
    'Kind',
    // AI 감사 확인 (백엔드 v9~, 세트 v7~): 고른 조합 '<모델 순서>:<답변>=C<조합>' (' > ' 로 연결) · 고른 답변 수 (GC_Choices 에서),
    // 처음부터 다시 하기로 시작한 세션이면 그 앞 세션 ID (entry.restart_of, 모든 세트)
    'Choices', 'ChoicesN', 'RestartOf',
    // AI 감사 확인 (백엔드 v9.4~, 세트 v8~ 은 고른 조합을 바꿀 수 있음): 바꾸기 전 조합의 판정 수 (ItemsDone · 동의 수에서는 뺌).
    // 세트 v11~ (모듈형, 백엔드 v9.6~): 평가하지 않은 조합의 판정 수 (v11 은 조합을 더하므로 보통 0)
    'ItemsSwitched'];
}

function gcJudgHeaders_() {
  return ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part', 'SequenceIndex',
    'SessionOrdinal', 'UnitOrder', 'ItemOrder', 'UnitKey', 'PatientId', 'Model', 'Combo', 'Question', 'Element', 'ItemId',
    'TargetKey', 'AuditMark', 'AuditCategory', 'RaterVerdict', 'AuditCorrected', 'AIFinal', 'Agree', 'PhysVerdict',
    'PhysVerdict_code', 'AgreeWithRater', 'AgreeWithAIFinal', 'Comment', 'AnsweredAt', 'ItemSec', 'ActiveSec', 'TTFDSec',
    'Changes', 'OpenedCriterion', 'OpenedFullAnswer', 'OpenedBasis', 'OpenedPatient', 'ClientMismatch', 'AppVersion',
    'DataVersion', 'BackendVersion', 'UiLang', 'UiLangs', 'SetId',
    // 두 질문 문항 (백엔드 v5~; 빈칸 = 이전 문항 'AI 최종 판정에 동의?' 한 질문의 행)
    'RaterAgree', 'RaterReasons', 'RaterReasonCodes', 'RaterOther', 'AuditKind', 'AuditAgree', 'AuditReasons', 'AuditReasonCodes',
    'AuditOther', 'PreAuditRaterAgree', 'PreAuditPhysVerdict', 'ConsistencyNote', 'AuditRevealSec', 'AuditTTFDSec',
    // 감사가 둘인 세트 (백엔드 v6~, 세트 v4~; 빈칸 = 감사 1개 세트의 행). Audit* 위 열 = AI 감사 1
    'NAudits', 'Audit2Mark', 'Audit2Category', 'Audit2Corrected', 'AIFinal2', 'Audit2Kind', 'Audit2Agree', 'Audit2Reasons',
    'Audit2ReasonCodes', 'Audit2Other', 'AgreeWithAIFinal2', 'PreAudit2RaterAgree', 'PreAudit2PhysVerdict', 'PreAudit2AuditAgree',
    'ConsistencyNote2', 'Audit2RevealSec', 'Audit2TTFDSec', 'OpenedSource',
    // 층화 무작위 표본 (세트 v4~, cases/sets/<세트>.json gc.sampling): 층(v4 F/M/N, v5 F1/F2/M/N), 그 답변·층의 자격 판정 수 N, 고른 수 n, 가중치 N/n
    'Stratum', 'StratumN', 'StratumSampled', 'SampleWeight',
    // 감사 제시 순서 (백엔드 v7~, 세트 v5~): 1-2 = 감사 1 이 먼저 / 2-1 = 감사 2 가 먼저. Audit* = 감사 1, Audit2* = 감사 2 (보인 순서와 무관)
    'AuditOrder', 'PreAuditAudit2Agree',
    // 백엔드 v9~: 판정의 kind (트랙 세트: main / audit_check; 빈칸 = 트랙 세트가 아님) · 전문의 판정의 출처 (audit_check:
    // q1 = 질문 1(AI 채점)의 답 (사이트 v7.1~ · 백엔드 v9.3~); 사이트 v7.0 의 한 질문 문항(실제 응답 없음) = agree 감사 의견에 동의 /
    // reason 비동의 이유로 정해짐 / explicit 기타에서 직접 고름; 그 밖 = 빈칸)
    'Kind', 'VerdictSource'];
}

// ============================================================
// CASE SETS + ITEM METADATA (site gc/data/sets/<id>.json, fallback GC_ITEMS)
// ============================================================
/** 내장 사본: 빌드 때의 활성 세트 (GcCode.gs 끝의 GC_ITEMS, tools/build_gas.py) */
function gcItems_() {
  return (typeof GC_ITEMS !== 'undefined' && GC_ITEMS && GC_ITEMS.units) ? GC_ITEMS : { set_id: 'v1', data_version: '', units: {}, parts: [] };
}

/** 세트 ID (빈칸·형식 오류 = v1) */
function gcSetId_(v) { return setId_(v) || 'v1'; }

/** 세트 자료 형식 확인: {set_id, data_version, parts:[{id, sequences}], units:{key:{items:[{id, final, target_key}], concordance_base}}} */
function gcValidSet_(d, id) {
  if (!d || typeof d !== 'object' || d.set_id !== id || !d.units || typeof d.units !== 'object' || !Array.isArray(d.parts)) return false;
  var ok = Object.keys(d.units).every(function (k) {
    var u = d.units[k];
    return u && Array.isArray(u.items) && u.concordance_base && typeof u.concordance_base === 'object' &&
      u.items.every(function (m) { return m && m.id && m.final && m.target_key; });
  });
  return ok && d.parts.every(function (p) { return p && p.id && Array.isArray(p.sequences) && p.sequences.length && Array.isArray(p.sequences[0]); });
}

/** 사이트 JSON 하나 읽기: CacheService(10분) → UrlFetchApp. 실패하면 { data: null, note } */
function gcFetchJson_(name, check) {
  var key = 'gcset:' + name, cache = null, note = '';
  try { cache = (typeof CacheService !== 'undefined') ? CacheService.getScriptCache() : null; } catch (eC) { cache = null; }
  if (cache) {
    try {
      var hit = cache.get(key);
      if (hit) { var d0 = JSON.parse(hit); if (check(d0)) return { data: d0, source: 'cache', note: '' }; }
    } catch (eH) {}
  }
  if (typeof UrlFetchApp === 'undefined') return { data: null, note: 'UrlFetchApp 없음' };
  try {
    var res = UrlFetchApp.fetch(GC_SET_BASE + encodeURIComponent(name) + '.json', { muteHttpExceptions: true, followRedirects: true });
    var code = res.getResponseCode();
    if (code !== 200) return { data: null, note: 'HTTP ' + code };
    var txt = res.getContentText();
    var d = JSON.parse(txt);
    if (!check(d)) return { data: null, note: '형식이 맞지 않음' };
    if (cache && txt.length < 95000) { try { cache.put(key, txt, GC_SET_CACHE_SEC); } catch (eP) {} }
    return { data: d, source: 'site', note: '' };
  } catch (eF) {
    note = String(eF && eF.message || eF).slice(0, 120);
  }
  return { data: null, note: note };
}

/**
 * 케이스 세트 자료: 사이트 gc/data/sets/<id>.json (CacheService 10분, 형식 확인) → 실패하면 내장 GC_ITEMS.
 * 반환 { id, data, source: 'site'|'cache'|'embedded', note, exact } — exact = data 가 요청한 세트의 자료인가
 * (내장 사본이 다른 세트이면 false: 판정 메타데이터는 사이트가 보낸 값을 쓰고 ClientMismatch 에 남긴다).
 */
function gcSetData_(setId) {
  var id = gcSetId_(setId);
  if (Object.prototype.hasOwnProperty.call(GC_SET_MEMO_, id)) return GC_SET_MEMO_[id];
  var r = gcFetchJson_(id, function (d) { return gcValidSet_(d, id); });
  var out;
  if (r.data) out = { id: id, data: r.data, source: r.source, note: '', exact: true };
  else {
    var emb = gcItems_(), embId = gcSetId_(emb.set_id);
    out = { id: id, data: emb, source: 'embedded', note: r.note, exact: embId === id };
    if (embId !== id) out.note += ' — 내장 사본은 세트 ' + embId;
  }
  GC_SET_MEMO_[id] = out;
  return out;
}

/** 활성 세트·세트 목록: 사이트 gc/data/sets/index.json → 없으면 내장 사본의 세트 */
function gcSetIndex_() {
  if (Object.prototype.hasOwnProperty.call(GC_SET_MEMO_, ':index')) return GC_SET_MEMO_[':index'];
  var r = gcFetchJson_('index', function (d) { return d && typeof d === 'object' && setId_(d.active) && Array.isArray(d.sets); });
  var embId = gcSetId_(gcItems_().set_id);
  var out = r.data ? { active: setId_(r.data.active), sets: r.data.sets.map(gcSetId_), source: r.source }
    : { active: embId, sets: [embId], source: 'embedded' };
  GC_SET_MEMO_[':index'] = out;
  return out;
}

/** 세트 자료 안에서 판정 메타데이터 찾기 (색인은 자료 객체에 한 번 만든다) */
function gcItemOf_(data, id) {
  if (!data || !data.units) return null;
  if (!data._index) {
    var ix = {};
    Object.keys(data.units).forEach(function (k) { (data.units[k].items || []).forEach(function (m) { ix[m.id] = m; }); });
    try { Object.defineProperty(data, '_index', { value: ix, enumerable: false }); } catch (eD) { data._index = ix; }
  }
  return Object.prototype.hasOwnProperty.call(data._index, id) ? data._index[id] : null;
}

/** 내장 사본에서 찾기 (이전 호출부 호환) */
function gcItem_(id) { return gcItemOf_(gcItems_(), id); }

function gcUnitItemCount_(key, data) {
  var u = (data || gcItems_()).units[key];
  return u && u.items ? u.items.length : 0;
}

/** 세트 자료의 Part → 답변 묶음 { A: [unit, …] } (첫 순서 기준) */
function gcParts_(data) {
  var o = {};
  ((data && data.parts) || []).forEach(function (p) { if (p && p.id && p.sequences && p.sequences[0]) o[String(p.id)] = p.sequences[0].slice(); });
  return o;
}

function gcPartOf_(unitKey, data) {
  var P = gcParts_(data || gcItems_()), found = '';
  Object.keys(P).forEach(function (p) { if (P[p].indexOf(unitKey) >= 0) found = p; });
  return found;
}

/** ItemId "P051_gpt|C3|Q2.1-02" → "P051_gpt|C3|P2", "P051_gpt|P1|Q1.1-04" → "P051_gpt|P1" (GC_ITEMS 에 없을 때) */
function gcTargetKey_(itemId) {
  var a = String(itemId || '').split('|');
  if (a.length < 3) return '';
  if (a[1] === 'P1') return a[0] + '|P1';
  var ph = /^Q(\d)/.exec(a[2]);
  return /^C\d$/.test(a[1]) && ph ? a[0] + '|' + a[1] + '|P' + ph[1] : '';
}

// ============================================================
// REQUEST HANDLING (doPost → gcHandle_)
// ============================================================
/** doPost(gc_main.gs)가 잠금을 잡고 검사를 마친 뒤 호출. result 에 응답 필드를 채운다. */
function gcHandle_(ss, db, p, result) {
  gcHide_(p, '_set', gcSetData_(p.set_id));   // 이 세션의 케이스 세트 자료 (doPost 가 잠금 전에 읽어 둔 메모 → 캐시 → 사이트 → 내장 사본)
  // 조합 선택 (세트 v7~: 요청마다 그때까지의 선택 전체) → GC_Choices, 세션 행보다 먼저 (Choices · ItemsTotal).
  // 새로 쓰거나 바꾼 행 수(_choicesN)는 gcProgress_ 가 판정 수를 다시 셀지 정하는 데 씀 (백엔드 v9.4~)
  gcHide_(p, '_choicesN', gcWriteChoices_(ss, db, p));
  if (p.action === 'gc_start') {
    var st = gcStart_(ss, db, p);
    result.seq_index = st.seq;
    if (st.pattern !== null) result.audit_pattern = st.pattern;
    // 선택을 실어 온 gc_start (기기에 남아 있다가 나중에 보낸 시작 등): 방금 정한 제시 순서를 GC_Choices 행에도 적는다
    if (Array.isArray(p.choices) && p.choices.length) gcWriteChoices_(ss, db, p);
  } else if (p.action === 'gc_judgment') {
    gcWriteJudgment_(ss, db, p, p.judgment, false);
    gcUpsertSession_(ss, db, p, 'in_progress');
  } else if (p.action === 'gc_finish') {
    (p.judgments || []).forEach(function (j) { gcWriteJudgment_(ss, db, p, j, true); });
    gcUpsertSession_(ss, db, p, 'completed');
  } else if (p.action === 'gc_progress') {
    gcProgress_(ss, db, p);
  }
  // 판정 시트를 마지막에 기록 (CA 의 Responses 와 같은 이유: 재전송 판단 기준이 다른 시트보다 먼저 생기지 않도록)
  [GC_SHEET.SESS, GC_SHEET.CHOICES, GC_SHEET.JUDG, GC_SHEET.PILOT].forEach(function (k) { if (db[k]) tFlush_(db[k]); });
}

/**
 * 서버가 요청 객체에 붙여 두는 계산값(_set 세트 자료, _gcev 전문의 컬럼)은 열거되지 않는 속성으로 둔다.
 * GC_Raw 의 Payload 는 JSON.stringify(p) 이므로, 이렇게 해야 받은 요청 원문만 남는다 (세트 자료 전체가 행마다 복사되지 않음).
 */
function gcHide_(p, key, val) {
  try { Object.defineProperty(p, key, { value: val, enumerable: false, writable: true, configurable: true }); }
  catch (eD) { p[key] = val; }
  return val;
}

function gcPart_(p) { return String(p.part || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 8); }

/** 숫자면 숫자, 아니면 빈칸 (NaN 이 시트에 들어가지 않도록) */
function gcNum_(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return '';
  var n = Number(v);
  return isFinite(n) ? n : '';
}
function gcSec_(ms) { var n = gcNum_(ms); return n === '' ? '' : Math.round(n / 100) / 10; }
function gcMin_(ms) { var n = gcNum_(ms); return n === '' ? '' : Math.round(n / 6000) / 10; }
function gcVal_(v, len) { return (typeof v === 'number' && isFinite(v)) ? v : short_(v, len || 40); }
function gcBool_(v) { return (v === undefined || v === null || v === '') ? '' : !!v; }
function gcTime_(v) {
  if (v instanceof Date) return v.getTime();
  var t = Date.parse(String(v == null ? '' : v));
  return isNaN(t) ? NaN : t;
}

/** 가명 코드: 같은 사람(정규화한 성명)은 기기가 달라도 같은 코드 G001… (테스트 GT001…). CA 의 E/T 코드와 별도 네임스페이스. */
function gcEvaluatorCode_(p) {
  var ev = p.evaluator || {};
  var name = String(ev.name || '').replace(/\s+/g, '').toLowerCase();
  if (!name) return '';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, name + '|endo', Utilities.Charset.UTF_8);
  var hex = bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('').slice(0, 24);
  var props = PropertiesService.getScriptProperties();
  var key = (p.is_test ? 'GCT_' : 'GCC_') + hex;
  var code = props.getProperty(key);
  if (!code) {
    var ck = p.is_test ? 'GCT_COUNTER' : 'GCC_COUNTER';
    var n = Number(props.getProperty(ck) || '0') + 1;
    props.setProperty(ck, String(n));
    code = (p.is_test ? 'GT' : 'G') + ('00' + n).slice(-3);
    props.setProperty(key, code);
  }
  return code;
}

/** 전문의 정보 컬럼 (GC_Sessions): 프로필 항목은 Eval_<id> (+ _code) 로 자동 추가 */
function gcEvalCols_(p) {
  if (p._gcev) return p._gcev;
  var ev = p.evaluator || {};
  var o = {
    EvaluatorName: short_(ev.name, 100), EvaluatorCode: gcEvaluatorCode_(p), EvaluatorId: short_(p.evaluator_id, 40),
    SessionOrdinal: gcNum_(p.session_ordinal)
  };
  var f = ev.fields || {}, cd = ev.codes || {};
  Object.keys(f).forEach(function (k) { if (/^[A-Za-z0-9_]{1,40}$/.test(k)) o['Eval_' + k] = short_(f[k], 120); });
  Object.keys(cd).forEach(function (k) { if (/^[A-Za-z0-9_]{1,40}$/.test(k)) o['Eval_' + k + '_code'] = Number(cd[k]) || ''; });
  return gcHide_(p, '_gcev', o);
}

/** 이 세션에서 검증할 판정 수: 제시 순서(없으면 Part 의 첫 순서)의 답변 묶음 판정 수 합 (사전 검증 Part 의 'RC/<환자_모델>' 같은 접두어 키도 세트 자료 units 의 키 그대로) */
function gcItemsTotal_(p) {
  var rec = p._set || gcSetData_(p.set_id);
  var units = (p.order && p.order.length) ? p.order : (gcParts_(rec.data)[gcPart_(p)] || []);
  var n = 0;
  if (rec.exact) units.forEach(function (k) { n += gcUnitItemCount_(String(k), rec.data); });
  return n || '';
}

/** 모든 GC 행 공통: 보낼 때의 화면 언어 · 케이스 세트 */
function gcLangSetCols_(p) { return { UiLang: uiLang_(p.ui_lang), SetId: setId_(p.set_id) }; }

/**
 * 제시 순서 배정 (Part 안에서 균형). 이미 배정된 세션은 같은 값을 돌려준다. → { seq, pattern }
 * 감사 순서 패턴 (p.audit_patterns === 2, 세트 v5~): 패턴 0/1 도 함께 배정 (gcBalancedSeqPattern_). 그 밖 = pattern null.
 */
function gcStart_(ss, db, p) {
  var t = table_(ss, db, GC_SHEET.SESS, gcSessHeaders_());
  var idx = tFind_(t, { SessionId: p.session_id });
  var n = Math.min(Math.max(Math.floor(Number(p.n_sequences)) || 2, 1), 24);
  var part = gcPart_(p);
  var withPat = Number(p.audit_patterns) === 2;
  var hasClientSeq = p.seq_source === 'local' && p.sequence_index !== null && p.sequence_index !== undefined;
  var seq, pat = null;
  if (hasClientSeq) {
    seq = Number(p.sequence_index);        // 기기에서 이미 배정해 진행 중 → 그 값을 기록
    if (withPat) pat = gcPattern_(p.audit_pattern);
  } else if (idx >= 0) {
    var cur = tGet_(t, idx, 'SequenceIndex');
    if (cur !== '' && cur !== null) seq = Number(cur);
    if (withPat && t.map.AuditPattern) pat = gcPattern_(tGet_(t, idx, 'AuditPattern'));
  }
  if (seq === undefined || isNaN(seq)) {
    if (p.is_test) {
      seq = Math.floor(Math.random() * n);
      if (withPat) pat = Math.random() < 0.5 ? 0 : 1;
    } else if (withPat) {
      var sp = gcBalancedSeqPattern_(t, n, part, p.set_id);
      seq = sp.seq; pat = sp.pattern;
    } else {
      seq = gcBalancedSeq_(t, n, part, p.set_id);
    }
  }
  if (withPat && pat === null) pat = seq % 2;   // 순서는 이미 있는데 패턴이 없던 세션 (v7 이전 행): 사이트의 대체 규칙과 같음
  p.sequence_index = seq;
  if (withPat) { p.audit_pattern = pat; if (!p.audit_pattern_source) p.audit_pattern_source = hasClientSeq ? 'seq' : 'server'; }
  gcUpsertSession_(ss, db, p, 'started');
  return { seq: seq, pattern: withPat ? pat : null };
}

/** 감사 순서 패턴 값 (0 / 1, 그 밖 = null) */
function gcPattern_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var x = Number(v);
  return x === 0 || x === 1 ? x : null;
}

/**
 * 제시 순서 × 감사 순서 패턴의 균형 배정 (세트 v5~). 세는 세션은 gcBalancedSeq_ 와 같다 (같은 Part·세트의 실제 세션 중
 * in_progress/completed 와 최근 2시간 안에 시작한 started). 1) 패턴: 세션이 더 적은 패턴 (동률 = 순환 카운터의 홀짝)
 * 2) 그 패턴 안에서 세션이 가장 적은 제시 순서 3) 동률이면 전체에서 가장 적게 쓰인 순서 4) 그래도 동률이면 순환 카운터 순서.
 * → 2명마다 두 패턴이 한 번씩, 8명(순서 4개 × 패턴 2개)이면 모든 조합이 한 번씩 (중도 이탈 세션은 빠져 다시 채워짐).
 */
function gcBalancedSeqPattern_(t, n, part, setId) {
  var props = PropertiesService.getScriptProperties();
  var sid = gcSetId_(setId);
  var key = 'GC_SEQ_COUNTER' + (part ? '_' + part : '') + (sid !== 'v1' ? '_' + sid : '');
  var counter = Number(props.getProperty(key) || '0');
  props.setProperty(key, String(counter + 1));
  var cell = [[], []], seqN = [], patN = [0, 0];
  for (var i = 0; i < n; i++) { cell[0].push(0); cell[1].push(0); seqN.push(0); }
  var now = Date.now();
  t.rows.forEach(function (r) {
    if (isTrue_(r[t.map.IsTest - 1])) return;
    if (t.map.Part && String(r[t.map.Part - 1]) !== String(part)) return;
    if (t.map.SetId && gcSetId_(r[t.map.SetId - 1]) !== sid) return;
    var raw = r[t.map.SequenceIndex - 1];
    var seq = Number(raw);
    if (raw === '' || isNaN(seq) || seq < 0 || seq >= n) return;
    var status = String(r[t.map.Status - 1]);
    var first = r[t.map.FirstSeenAt - 1];
    var recent = first instanceof Date ? (now - first.getTime() < 2 * 3600 * 1000) : false;
    if (!(status === 'in_progress' || status === 'completed' || (status === 'started' && recent))) return;
    seqN[seq] += 1;
    var pat = t.map.AuditPattern ? gcPattern_(r[t.map.AuditPattern - 1]) : null;
    if (pat !== null) { patN[pat] += 1; cell[pat][seq] += 1; }
  });
  var pattern = patN[0] < patN[1] ? 0 : patN[1] < patN[0] ? 1 : counter % 2;
  var best = null;
  for (var k = 0; k < n; k++) {
    var s = (counter + k) % n, score = [cell[pattern][s], seqN[s]];
    if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && score[1] < best.score[1])) best = { seq: s, score: score };
  }
  return { seq: best.seq, pattern: pattern };
}

/**
 * 균형 배정 (CA core.gs nextBalancedSeq_ 와 같은 규칙, 같은 Part 안에서만): 실제(비테스트) 세션 중 판정이 1건 이상
 * 들어온 세션(in_progress/completed)과 최근 2시간 이내 시작한 세션(started)을 순서별로 세어 가장 적은 순서를 배정.
 * 동률이면 순환 카운터(스크립트 속성 GC_SEQ_COUNTER_<Part>, 세트 v1 이 아니면 _<세트>) 순서. → 중도 이탈자가 균형을 깨지 않음.
 * 같은 케이스 세트(SetId, 빈칸 = v1) 안에서만 센다 (세트마다 Part 구성이 다름).
 */
function gcBalancedSeq_(t, n, part, setId) {
  var props = PropertiesService.getScriptProperties();
  var sid = gcSetId_(setId);
  var key = 'GC_SEQ_COUNTER' + (part ? '_' + part : '') + (sid !== 'v1' ? '_' + sid : '');
  var counter = Number(props.getProperty(key) || '0');
  props.setProperty(key, String(counter + 1));
  var counts = [];
  for (var i = 0; i < n; i++) counts.push(0);
  var now = Date.now();
  t.rows.forEach(function (r) {
    if (isTrue_(r[t.map.IsTest - 1])) return;
    if (t.map.Part && String(r[t.map.Part - 1]) !== String(part)) return;   // 같은 Part 안에서만 균형
    if (t.map.SetId && gcSetId_(r[t.map.SetId - 1]) !== sid) return;           // 같은 케이스 세트 안에서만
    var raw = r[t.map.SequenceIndex - 1];
    var seq = Number(raw);
    if (raw === '' || isNaN(seq) || seq < 0 || seq >= n) return;
    var status = String(r[t.map.Status - 1]);
    var first = r[t.map.FirstSeenAt - 1];
    var recent = first instanceof Date ? (now - first.getTime() < 2 * 3600 * 1000) : false;
    if (status === 'in_progress' || status === 'completed' || (status === 'started' && recent)) counts[seq] += 1;
  });
  var min = Math.min.apply(null, counts);
  for (var k = 0; k < n; k++) {
    var cand = (counter + k) % n;
    if (counts[cand] === min) return cand;
  }
  return counter % n;
}

/**
 * ItemsDone / AgreeN / DisagreeN (+ 두 질문 문항: 질문 1·2 동의/비동의 수): 이 세션의 GC_Judgments 행(요청 중 메모리 반영분 포함)에서 다시 센다.
 * AI 감사 확인 세션 (백엔드 v9.4~; 세트 v8~ 은 고른 조합을 바꿀 수 있음): GC_Choices 에 이 세션의 선택이 있는 답변은 지금 고른 조합의
 * 판정만 센다 (= ItemsTotal 과 같은 기준). 바꾸기 전 조합의 판정은 GC_Judgments 에 그대로 남고 ItemsSwitched 로만 센다 (선택이 없는 세션 = 빈칸).
 */
function gcCounts_(ss, db, sid) {
  var t = table_(ss, db, GC_SHEET.JUDG, gcJudgHeaders_());
  var cs = t.map.SessionId, cv = t.map.PhysVerdict, ca = t.map.Agree, cr = t.map.RaterAgree, cq = t.map.AuditAgree, cq2 = t.map.Audit2Agree;
  var ci = t.map.ItemId;
  var c = { ItemsDone: 0, AgreeN: 0, DisagreeN: 0, RaterAgreeN: 0, RaterDisagreeN: 0, AuditAgreeN: 0, AuditDisagreeN: 0 };
  var any2 = false, c2 = { Audit2AgreeN: 0, Audit2DisagreeN: 0 };
  var cur = gcSessChoices_(ss, db, sid), hasCur = Object.keys(cur).length > 0, switched = 0;   // cur[unit] = 평가한 조합 [번호…]
  t.rows.forEach(function (r) {
    if (String(r[cs - 1]) !== String(sid) || GC_VERDICTS.indexOf(String(r[cv - 1])) < 0) return;
    if (hasCur && ci) {
      var uc = gcItemUnitCombo_(r[ci - 1]);
      if (uc && Object.prototype.hasOwnProperty.call(cur, uc.unit) && cur[uc.unit].indexOf(uc.combo) < 0) { switched++; return; }
    }
    c.ItemsDone++;
    if (isTrue_(r[ca - 1])) c.AgreeN++; else c.DisagreeN++;
    var ra = cr ? gcBoolCell_(r[cr - 1]) : null, aa = cq ? gcBoolCell_(r[cq - 1]) : null;
    if (ra !== null) c[ra ? 'RaterAgreeN' : 'RaterDisagreeN']++;
    if (aa !== null) c[aa ? 'AuditAgreeN' : 'AuditDisagreeN']++;
    var a2 = cq2 ? gcBoolCell_(r[cq2 - 1]) : null;
    if (a2 !== null) { any2 = true; c2[a2 ? 'Audit2AgreeN' : 'Audit2DisagreeN']++; }
  });
  if (any2) { c.Audit2AgreeN = c2.Audit2AgreeN; c.Audit2DisagreeN = c2.Audit2DisagreeN; }
  c.ItemsSwitched = hasCur ? switched : '';
  return c;
}

/**
 * 이 세션의 조합 선택 (GC_Choices) → { UnitKey: [평가한 조합 번호…] }. v7–v10 행(Flow 빈칸)은 답변마다 최신 1행 (gcWriteChoices_ 가 늦게 온
 * 이전 선택을 무시함) → 조합 1개. 세트 v11 의 모듈형 행(Flow = mod, 백엔드 v9.6~)은 조합마다 1행 → 평가한 조합 모두 (고른 순서)
 */
function gcSessChoices_(ss, db, sid) {
  var t = table_(ss, db, GC_SHEET.CHOICES, gcChoiceHeaders_());
  var cs = t.map.SessionId, cu = t.map.UnitKey, cc = t.map.ChosenCombo, cf = t.map.Flow, out = {};
  if (!cs || !cu || !cc) return out;
  t.rows.forEach(function (r) {
    if (String(r[cs - 1]) !== String(sid)) return;
    var unit = String(r[cu - 1] || ''), combo = gcNum_(r[cc - 1]);
    if (!unit || combo === '') return;
    if (cf && String(r[cf - 1]) === 'mod') { (out[unit] = out[unit] || []); if (out[unit].indexOf(combo) < 0) out[unit].push(combo); }
    else out[unit] = [combo];
  });
  return out;
}

/** ItemId "P051_claude|C2|Q3.6-06" → { unit: 'P051_claude', combo: 2 }; 조합이 없는 id (Phase 1 'P051_claude|P1|…' 등) → null */
function gcItemUnitCombo_(itemId) {
  var m = /^([^|]+)\|C(\d+)\|/.exec(String(itemId || ''));
  return m ? { unit: m[1], combo: Number(m[2]) } : null;
}

/** 시트 칸의 TRUE/FALSE → true / false, 빈칸·그 밖 → null */
function gcBoolCell_(v) {
  if (v === true || v === false) return v;
  var s = String(v == null ? '' : v).trim().toUpperCase();
  return s === 'TRUE' ? true : s === 'FALSE' ? false : null;
}

/** 감사 표시의 종류 (사이트 gc.js auditKind 와 같은 규칙): ok · minor · major(판정을 바꾼 ✗). ✗ 인데 판정을 바꾸지 않았으면 minor */
function gcAuditKind_(mark, corrected, rater) {
  mark = String(mark || '');
  if (mark === 'ok') return 'ok';
  return (mark === 'major' && corrected && corrected !== rater) ? 'major' : 'minor';
}

/** 이유 code 목록 → 알려진 code 만 (목록 순서, 중복 없음) + 모르는 code */
function gcReasonCodes_(codes, list) {
  var arr = Array.isArray(codes) ? codes.map(function (c) { return String(c); }) : [];
  var known = list.filter(function (x) { return arr.indexOf(x[0]) >= 0; }).map(function (x) { return x[0]; });
  var unknown = arr.filter(function (c) { return !list.some(function (x) { return x[0] === c; }); });
  return { codes: known, unknown: unknown };
}
function gcReasonLabels_(codes, list) {
  return codes.map(function (c) { for (var i = 0; i < list.length; i++) if (list[i][0] === c) return list[i][1]; return c; });
}

function gcUpsertSession_(ss, db, p, status) {
  var t = table_(ss, db, GC_SHEET.SESS, gcSessHeaders_());
  var s = p.session || {}, d = p.device || {};
  var idx = tFind_(t, { SessionId: p.session_id });
  var prevStatus = idx >= 0 ? String(tGet_(t, idx, 'Status')) : '';
  var rank = { started: 1, in_progress: 2, completed: 3 };
  if (prevStatus && rank[prevStatus] > rank[status]) status = prevStatus;   // 상태는 후퇴하지 않음
  var stale = prevStatus === 'completed' && p.action !== 'gc_finish';      // 완료 후 늦게 온 메시지는 시간 요약을 되돌리지 않음

  var row = {
    ServerUpdatedAt: new Date(), SessionId: p.session_id, IsTest: !!p.is_test, Status: status,
    AppVersion: short_(p.app_version, 80), DataVersion: short_(p.data_version, 80), BackendVersion: GC_BACKEND_VERSION
  };
  var part = gcPart_(p);
  if (part) row.Part = part;
  var kind = gcSessKind_(p);   // 트랙 세트(v6~)만: main / rater_compare / audit_compare / audit_check
  if (kind) row.Kind = kind;
  if (p.sequence_index !== null && p.sequence_index !== undefined) row.SequenceIndex = gcNum_(p.sequence_index);
  if (p.seq_source) row.SeqSource = short_(p.seq_source, 16);
  if (gcPattern_(p.audit_pattern) !== null) {
    row.AuditPattern = gcPattern_(p.audit_pattern);
    if (p.audit_pattern_source) row.AuditPatternSource = short_(p.audit_pattern_source, 16);
  }
  if (p.order && p.order.length) row.Order = p.order.map(function (k) { return short_(k, 40); }).join(' > ');
  if (kind === GC_AC_KIND) {
    // AI 감사 확인 (세트 v7~): 판정 수 = 고른 조합의 판정 수 합 (조합을 고르기 전에는 빈칸), 고른 조합 (GC_Choices)
    Object.assign(row, gcAcSessCols_(ss, db, p));
  } else {
    var tot = gcItemsTotal_(p);
    if (tot !== '') row.ItemsTotal = tot;
  }
  if (p.linked_session_id) row.LinkedSessionId = short_(p.linked_session_id, 40);
  if (p.device_id) row.DeviceId = short_(p.device_id, 40);
  if (p.visit_id) row.VisitId = short_(p.visit_id, 40);
  var en = p.entry || {}, cs = p.consent || {};
  if (p.entry) {
    row.Src = short_(en.src); row.Site = short_(en.site); row.Wave = short_(en.wave || p.wave);
    row.PartPreselected = !!en.part_preselected;
    if (en.restart_of) row.RestartOf = short_(en.restart_of, 40);   // 처음부터 다시 하기 (백엔드 v9~): 앞 세션 ID
  }
  if (p.consent) { row.ConsentVersion = short_(cs.version); row.ConsentAt = short_(cs.at, 40); row.ConsentInherited = !!cs.inherited; }
  if (p.instrument_version) row.InstrumentVersion = short_(p.instrument_version, 300);   // 백엔드 v9~: 300자 (v7 문항 설명은 120자를 넘음; 이전 문항은 모두 120자 미만)
  if (p.incentive !== undefined) row.Incentive = short_(p.incentive, 120);
  if (idx < 0) row.FirstSeenAt = new Date();
  if (p.session && !stale) {
    if (s.started_at) row.StartedAt = short_(s.started_at, 40);
    if (s.finished_at) row.FinishedAt = short_(s.finished_at, 40);
    row.TotalActiveMin = gcMin_(s.total_active_ms);
    row.TotalWallMin = gcMin_(s.total_wall_ms);
    row.Resumes = gcNum_(s.resumes);
    row.SendFailures = gcNum_(s.send_failures);
    if (s.ui_lang_start !== undefined) row.UiLangStart = uiLang_(s.ui_lang_start);
    if (s.ui_langs) row.UiLangs = uiLangs_(s.ui_langs);
    if (s.ui_lang_switches !== undefined) row.UiLangSwitches = gcNum_(s.ui_lang_switches);
  }
  if (p.action === 'gc_finish') {
    row.OverallComment = clip_(String(p.overall_comment || ''));
    Object.assign(row, itemCols_(p.end_items, 'End_'));
  }
  if (p.device) {
    row.FormFactor = short_(d.form_factor, 20); row.ViewportW = gcNum_(d.vw); row.ViewportH = gcNum_(d.vh);
    row.UserAgent = short_(d.ua, 400);
  }
  // 사전 검증 Part 세션(백엔드 v8~)은 GC_Pilot 에서 센다
  Object.assign(row, GC_PILOT_KINDS.indexOf(kind) >= 0 ? gcPilotCounts_(ss, db, p.session_id, kind) : gcCounts_(ss, db, p.session_id));
  Object.assign(row, gcEvalCols_(p), gcLangSetCols_(p));
  tWrite_(t, idx, row);
}

/** 판정 1건 upsert (SessionId + ItemId). 메타데이터는 서버가 읽은 그 세트의 자료를 우선(없으면 클라이언트 값). */
function gcWriteJudgment_(ss, db, p, j, fromFinish) {
  if (!j || !j.item_id) return;
  var itemId = short_(j.item_id, 80);
  var rec = p._set || gcSetData_(p.set_id);
  var m = (rec.exact && gcItemOf_(rec.data, itemId)) || {};
  // 사전 검증 Part 의 판정(트랙 세트 v6~: rater_compare · audit_compare) → GC_Pilot (gc_pilot.gs). 본평가 판정은 아래 그대로 GC_Judgments
  var jk = gcJudgKind_(m, j, rec.data, p);
  if (GC_PILOT_KINDS.indexOf(jk) >= 0) { gcWritePilot_(ss, db, p, j, fromFinish, itemId, m); return; }
  // AI 감사 확인 (세트 v7~; gc_check.gs): 사이트 v7.1~ (백엔드 v9.3~) = 두 질문 문항 그대로(질문 1 AI 채점 → 질문 2 AI 감사, 전문의 판정 =
  //   질문 1). 질문 1 이 없는 행(사이트 v7.0 의 한 질문 문항, 실제 응답 없음) = 이전 규칙(gcAcVerdict_), 질문 1 칸은 빈칸
  var ac = jk === GC_AC_KIND;
  var t = table_(ss, db, GC_SHEET.JUDG, gcJudgHeaders_());
  var idx = tFind_(t, { SessionId: p.session_id, ItemId: itemId });

  var unit = m.unit || short_(j.unit, 40) || itemId.split('|')[0];
  var final = m.final || short_(j.ai_final, 20);
  var rater = m.rater_verdict || short_(j.rater_verdict, 20);
  var mark = m.audit_mark || short_(j.audit_mark, 20);
  var corrected = m.id ? (m.audit_corrected || '') : short_(j.audit_corrected, 20);
  // 두 질문 문항(사이트 v3~, audit_check 는 사이트 v7.1~): rater_agree 가 있음. 전문의 판정 = 질문 1의 답 (동의 → AI 채점 판정)
  var two = typeof j.rater_agree === 'boolean';
  var acOne = ac && !two;   // audit_check 의 한 질문 문항 (사이트 v7.0)
  var kind = gcAuditKind_(mark, corrected, rater);
  var rr = gcReasonCodes_(two && j.rater_agree === false ? j.rater_reasons : [], GC_REASONS.rater);
  var aa = (two || ac) && typeof j.audit_agree === 'boolean';
  var ar = gcReasonCodes_(aa && j.audit_agree === false ? j.audit_reasons : [], GC_REASONS.audit[kind]);
  // AI 감사 확인: 두 질문 문항 → VerdictSource q1 (+ 사이트 값 확인), 한 질문 문항 → 사이트가 표로 정한 값 (없으면 서버가 같은 표로)
  var acv = acOne ? gcAcVerdict_(j, m, kind, rater, final, ar) : ac ? gcAcQ1_(j, m, kind) : null;
  var phys = acOne ? acv.phys : GC_VERDICTS.indexOf(j.phys_verdict) >= 0 ? j.phys_verdict
    : two ? (j.rater_agree === true ? rater : '') : (j.agree === true ? final : '');
  // Agree 는 서버가 계산: 전문의 판정 = 서버의 AI 최종 판정(AIFinal). 사이트의 판정 자료가 서버와 어긋나도 Agree·AgreeN 이 모순되지 않게.
  var agree = phys ? phys === final : '';
  var note = String(j.consistency_note || '');
  // AI 감사 2 (세트 v4~): 메타데이터는 서버가 읽은 세트 자료(audit2_*, final2) 우선. 감사가 하나인 세트의 행은 이 칸이 빈칸
  var nAud = Number(m.n_audits) || (j.n_audits ? gcNum_(j.n_audits) : '') || '';
  var two2 = nAud !== '' && nAud >= 2;
  var mark2 = two2 ? (m.id ? (m.audit2_mark || '') : short_(j.audit2_mark, 20)) : '';
  var corr2 = two2 ? (m.id ? (m.audit2_corrected || '') : short_(j.audit2_corrected, 20)) : '';
  var final2 = two2 ? (m.final2 || short_(j.ai_final2, 20) || corr2 || rater) : '';
  var kind2 = two2 ? gcAuditKind_(mark2, corr2, rater) : '';
  var aa2 = two2 && typeof j.audit2_agree === 'boolean';
  var ar2 = gcReasonCodes_(aa2 && j.audit2_agree === false ? j.audit2_reasons : [], two2 ? GC_REASONS.audit[kind2] : []);
  var note2 = String(j.consistency_note2 || '');
  var ord = two2 ? gcAuditOrder_(p, j, m) : { order: '', mismatch: '' };
  var ans = {
    PhysVerdict: phys, Comment: clip_(String(j.comment || '')),
    RaterAgree: two ? j.rater_agree : '', RaterReasons: gcReasonLabels_(rr.codes, GC_REASONS.rater).join('; '),
    RaterReasonCodes: rr.codes.join(';'), RaterOther: rr.codes.indexOf('other') >= 0 ? clip_(String(j.rater_other || '').trim()) : '',
    AuditKind: (two || ac) ? kind : '', AuditAgree: aa ? j.audit_agree : '',
    AuditReasons: gcReasonLabels_(ar.codes, GC_REASONS.audit[kind]).join('; '), AuditReasonCodes: ar.codes.join(';'),
    AuditOther: ar.codes.indexOf('other') >= 0 ? clip_(String(j.audit_other || '').trim()) : '',
    Audit2Agree: aa2 ? j.audit2_agree : '',
    Audit2Reasons: two2 ? gcReasonLabels_(ar2.codes, GC_REASONS.audit[kind2]).join('; ') : '', Audit2ReasonCodes: ar2.codes.join(';'),
    Audit2Other: ar2.codes.indexOf('other') >= 0 ? clip_(String(j.audit2_other || '').trim()) : ''
  };
  if (ac) ans.VerdictSource = acOne ? acv.source : (phys ? 'q1' : '');
  if (idx >= 0) {
    // 늦게 도착한 이전 판정은 더 최근 판정을 덮지 않는다
    var prevAt = gcTime_(tGet_(t, idx, 'AnsweredAt')), newAt = gcTime_(j.answered_at);
    if (!isNaN(prevAt) && !isNaN(newAt) && newAt < prevAt) return;
    // finish 에 다시 실려 온 같은 판정: 판정·ServerUpdatedAt 은 그대로 두고, 그 뒤 다시 본 시간과 연 자료만 반영
    // (ItemSec·ActiveSec·Changes 는 기기의 누적값 → 큰 값, Opened* 는 한 번이라도 열었으면 TRUE)
    if (fromFinish && sameTime_(tGet_(t, idx, 'AnsweredAt'), j.answered_at) && Object.keys(ans).every(function (k) {
      return String(gcCellText_(tGet_(t, idx, k))) === String(gcCellText_(ans[k]));
    })) {
      gcMergeFinishTiming_(t, idx, j);
      return;
    }
  }
  var ev = gcEvalCols_(p);
  var o = j.opened || {};
  var row = {
    ServerUpdatedAt: new Date(), SessionId: p.session_id, IsTest: !!p.is_test,
    EvaluatorName: ev.EvaluatorName, EvaluatorCode: ev.EvaluatorCode, EvaluatorId: ev.EvaluatorId, Part: gcPart_(p),
    SequenceIndex: gcNum_(p.sequence_index), SessionOrdinal: ev.SessionOrdinal,
    UnitOrder: gcNum_(j.unit_order), ItemOrder: gcNum_(j.item_order), UnitKey: unit,
    PatientId: m.patient || short_(j.patient, 20) || unit.split('_')[0],
    Model: m.model || unit.split('_').slice(1).join('_'),
    Combo: m.combo !== undefined ? m.combo : gcNum_(j.combo),
    Question: m.question || short_(j.question, 20), Element: m.element || short_(j.element, 40), ItemId: itemId,
    TargetKey: m.target_key || gcTargetKey_(itemId),
    AuditMark: mark, AuditCategory: m.audit_category || short_(j.audit_category, 80),
    RaterVerdict: rater, AuditCorrected: corrected, AIFinal: final,
    Agree: agree, PhysVerdict_code: phys ? GC_VERDICTS.indexOf(phys) + 1 : '',
    AgreeWithRater: phys ? phys === rater : '', AgreeWithAIFinal: phys ? phys === final : '',
    AnsweredAt: short_(j.answered_at, 40),
    ItemSec: gcSec_(j.item_ms), ActiveSec: gcSec_(j.active_ms), TTFDSec: gcSec_(j.ttfd_ms), Changes: gcNum_(j.changes),
    OpenedCriterion: gcBool_(o.criterion), OpenedFullAnswer: gcBool_(o.full_answer), OpenedBasis: gcBool_(o.basis),
    OpenedPatient: gcBool_(o.patient),
    ClientMismatch: gcClientMismatch_(p, j, m, final, phys, { two: two, rater: rater, unknown: rr.unknown.concat(ar.unknown).concat(ar2.unknown),
      final2: two2 ? final2 : '', order: ord.mismatch, extra: ac ? acv.notes : null }),   // ac: gcAcVerdict_ · gcAcQ1_ 의 확인
    AppVersion: short_(p.app_version, 80), DataVersion: short_(p.data_version, 80), BackendVersion: GC_BACKEND_VERSION,
    UiLang: uiLang_(j.ui_lang || p.ui_lang), UiLangs: uiLangs_(j.ui_langs), SetId: setId_(p.set_id),
    PreAuditRaterAgree: two && typeof j.pre_audit_rater_agree === 'boolean' ? j.pre_audit_rater_agree : '',
    PreAuditPhysVerdict: two && GC_VERDICTS.indexOf(j.pre_audit_phys_verdict) >= 0 ? j.pre_audit_phys_verdict : '',
    ConsistencyNote: two && (note === 'verdict' || note === 'basis') ? note : '',
    AuditRevealSec: two ? gcSec_(j.reveal_ms) : '', AuditTTFDSec: two ? gcSec_(j.audit_ttfd_ms) : '',
    NAudits: nAud, Audit2Mark: mark2, Audit2Category: two2 ? (m.id ? (m.audit2_category || '') : short_(j.audit2_category, 80)) : '',
    Audit2Corrected: corr2, AIFinal2: final2, Audit2Kind: kind2,
    AgreeWithAIFinal2: two2 && phys ? phys === final2 : '',
    PreAudit2RaterAgree: two2 && typeof j.pre_audit2_rater_agree === 'boolean' ? j.pre_audit2_rater_agree : '',
    PreAudit2PhysVerdict: two2 && GC_VERDICTS.indexOf(j.pre_audit2_phys_verdict) >= 0 ? j.pre_audit2_phys_verdict : '',
    PreAudit2AuditAgree: two2 && typeof j.pre_audit2_audit_agree === 'boolean' ? j.pre_audit2_audit_agree : '',
    ConsistencyNote2: two2 && (note2 === 'verdict' || note2 === 'basis') ? note2 : '',
    Audit2RevealSec: two2 ? gcSec_(j.reveal2_ms) : '', Audit2TTFDSec: two2 ? gcSec_(j.audit2_ttfd_ms) : '',
    OpenedSource: o.source === undefined ? '' : gcBool_(o.source),
    AuditOrder: ord.order,
    PreAuditAudit2Agree: two2 && typeof j.pre_audit_audit2_agree === 'boolean' ? j.pre_audit_audit2_agree : '',
    // 백엔드 v9~: 판정의 kind (트랙 세트만; 서버가 세트 자료를 읽지 못하면 사이트가 보낸 main / audit_check)
    Kind: ac ? GC_AC_KIND : rec.exact ? (rec.data.tracks ? 'main' : '') : (String(j.kind || '') === 'main' ? 'main' : '')
  };
  Object.assign(row, gcStratumCols_(m, j, ac ? 40 : 4));
  Object.assign(row, ans);
  tWrite_(t, idx, row);
}

/** 층화 표본 열: 층, 그 답변·층의 자격 판정 수 N, 고른 수 n, 가중치 N/n (세트 자료 우선; 층이 없는 세트 = 빈칸). len = 사이트 값의 층 이름 길이 */
function gcStratumCols_(m, j, len) {
  var st = m.id ? (m.stratum || '') : short_(j.stratum, len || 4);
  if (!st) return { Stratum: '', StratumN: '', StratumSampled: '', SampleWeight: '' };
  var N = gcNum_(m.id ? m.stratum_N : j.stratum_N), n = gcNum_(m.id ? m.stratum_n : j.stratum_n);
  return { Stratum: st, StratumN: N, StratumSampled: n, SampleWeight: (N !== '' && n !== '' && n > 0) ? Math.round(N / n * 10000) / 10000 : '' };
}

/** 시트 값 비교용 문자열 (TRUE/FALSE 칸은 대소문자 무시) */
function gcCellText_(v) {
  var b = gcBoolCell_(v);
  return b === null ? String(v == null ? '' : v) : (b ? 'TRUE' : 'FALSE');
}

/**
 * 사이트가 보낸 값이 서버가 읽은 세트 자료와 다른 점 (빈칸 = 일치). 사이트 화면의 자료와 서버의 자료가 어긋난 경우를
 * 찾기 위한 기록이며, 집계는 언제나 서버의 AIFinal 기준이다. 서버가 그 세트의 자료를 읽지 못했으면 그 사실도 남긴다.
 */
function gcClientMismatch_(p, j, m, final, phys, q) {
  var out = [];
  var rec = p._set || gcSetData_(p.set_id);
  if (!rec.exact) out.push('세트 ' + rec.id + ' 자료를 읽지 못함 (' + rec.note + ') — 사이트 값으로 기록');
  var dv = rec.exact ? String(rec.data.data_version || '') : '';
  if (dv && p.data_version && String(p.data_version) !== dv) out.push('data_version ' + short_(p.data_version, 40) + ' ≠ ' + dv);
  if (m && m.id && j.ai_final && String(j.ai_final) !== String(final)) out.push('ai_final ' + short_(j.ai_final, 20) + ' ≠ ' + final);
  if (typeof j.agree === 'boolean' && phys && j.agree !== (phys === final)) out.push('agree(사이트) ' + j.agree);
  if (q && q.two && j.rater_agree === true && phys && phys !== q.rater) out.push('rater_agree TRUE 인데 phys_verdict ' + phys + ' ≠ ' + q.rater);
  if (q && q.unknown && q.unknown.length) out.push('모르는 이유 code ' + q.unknown.map(function (c) { return short_(c, 24); }).join(','));
  if (q && q.final2 && j.ai_final2 && String(j.ai_final2) !== String(q.final2)) out.push('ai_final2 ' + short_(j.ai_final2, 20) + ' ≠ ' + q.final2);
  if (q && q.order) out.push(q.order);
  if (q && q.extra && q.extra.length) out = out.concat(q.extra);   // AI 감사 확인 (gcAcVerdict_)
  return out.join('; ');
}

/**
 * 감사가 둘인 판정의 제시 순서 (AuditOrder): '1-2' = 감사 1 이 먼저, '2-1' = 감사 2 가 먼저 보임. → { order, mismatch }
 * 사이트가 보낸 audit_order 를 쓰고, 세트 자료의 audit_first(패턴 0 에서 먼저 보이는 감사) + 세션 패턴으로 계산한 값과 다르면 mismatch 에 남긴다.
 * audit_first 가 없는 세트(v4)는 순서가 늘 1-2 (사이트 값이 없어도 1-2). audit_first 는 있는데 사이트 값·패턴이 모두 없으면 빈칸.
 */
function gcAuditOrder_(p, j, m) {
  var site = (j.audit_order === '1-2' || j.audit_order === '2-1') ? j.audit_order : '';
  var af = m && m.id ? Number(m.audit_first) : NaN, pat = gcPattern_(j.audit_pattern !== undefined && j.audit_pattern !== null ? j.audit_pattern : p.audit_pattern);
  var calc = '';
  if (af === 1 || af === 2) { if (pat !== null) calc = ((pat === 1 ? 3 - af : af) === 1) ? '1-2' : '2-1'; }
  else if (m && m.id) calc = '1-2';
  var order = site || calc;
  return { order: order, mismatch: site && calc && site !== calc ? 'audit_order(사이트) ' + site + ' ≠ ' + calc : '' };
}

/** finish 사본의 누적 시간·연 자료를 기존 행에 반영 (판정이 같아 행을 다시 쓰지 않을 때) */
function gcMergeFinishTiming_(t, idx, j) {
  var upd = {}, o = j.opened || {};
  [['ItemSec', gcSec_(j.item_ms)], ['ActiveSec', gcSec_(j.active_ms)], ['Changes', gcNum_(j.changes)]].forEach(function (x) {
    if (x[1] === '') return;
    var cur = tGet_(t, idx, x[0]);
    if (cur === '' || cur === null || isNaN(Number(cur)) || x[1] > Number(cur)) upd[x[0]] = x[1];
  });
  [['OpenedCriterion', o.criterion], ['OpenedFullAnswer', o.full_answer], ['OpenedBasis', o.basis], ['OpenedPatient', o.patient],
    ['OpenedSource', o.source]]
    .forEach(function (x) { if (x[1] === true && !isTrue_(tGet_(t, idx, x[0]))) upd[x[0]] = true; });
  if (Object.keys(upd).length) tWrite_(t, idx, upd);
}

/** 이탈 지점 기록: 완료된 세션은 건드리지 않음 */
function gcProgress_(ss, db, p) {
  var t = table_(ss, db, GC_SHEET.SESS, gcSessHeaders_());
  var idx = tFind_(t, { SessionId: p.session_id });
  if (idx >= 0 && String(tGet_(t, idx, 'Status')) === 'completed') return;
  var g = p.progress || {};
  var row = {
    ServerUpdatedAt: new Date(), SessionId: p.session_id, IsTest: !!p.is_test,
    FurthestUnit: gcVal_(g.furthest_unit, 40), FurthestItem: gcVal_(g.furthest_item, 80), LastActivityAt: short_(g.last_activity_at, 40)
  };
  var kind = gcSessKind_(p);
  if (idx < 0) {
    row.FirstSeenAt = new Date(); row.Status = 'started'; row.BackendVersion = GC_BACKEND_VERSION;
    var part = gcPart_(p);
    if (part) row.Part = part;
    if (kind) row.Kind = kind;
    if (p.sequence_index !== null && p.sequence_index !== undefined) row.SequenceIndex = gcNum_(p.sequence_index);
    if (p.order && p.order.length) row.Order = p.order.map(function (k) { return short_(k, 40); }).join(' > ');
    if (kind !== GC_AC_KIND) {
      var tot = gcItemsTotal_(p);
      if (tot !== '') row.ItemsTotal = tot;
    }
  }
  // AI 감사 확인 (세트 v7~): 진행 중에 고른 조합 · 판정 수도 갱신 (이 요청의 선택은 gcHandle_ 가 먼저 GC_Choices 에 기록).
  //   백엔드 v9.4~: 조합을 바꾸면(세트 v8~) ItemsDone · 동의 수도 바로 지금 고른 조합 기준으로 다시 센다 — 이 요청이 GC_Choices 행을 새로 쓰거나
  //   바꾼 때(_choicesN > 0), 새 세션 행, 또는 선택이 있는데 ItemsSwitched 가 아직 빈 행(v9.4 전에 만든 행)만. gc_progress(화면을 떠날 때의
  //   신호 포함)는 판정을 쓰지 않으므로 그 밖에는 마지막 gc_judgment 때 센 값이 그대로 맞다 (요청마다 GC_Judgments 전체를 읽지 않게)
  if (kind === GC_AC_KIND) {
    var acc = gcAcSessCols_(ss, db, p);
    Object.assign(row, acc);
    if (idx < 0 || p._choicesN > 0 || (acc.ChoicesN > 0 && gcCellText_(tGet_(t, idx, 'ItemsSwitched')) === '')) {
      Object.assign(row, gcCounts_(ss, db, p.session_id));
    }
  }
  Object.assign(row, gcEvalCols_(p), gcLangSetCols_(p));
  tWrite_(t, idx, row);
}

// ============================================================
// SUMMARY: buildGcSummary
// ============================================================
function buildGcSummaryIncludingTests() { return buildGcSummary(true); }

function buildGcSummary(includeTests) {
  includeTests = includeTests === true;   // 메뉴·트리거가 넘기는 이벤트 객체는 false 로 취급
  var props = PropertiesService.getScriptProperties();
  var wasDirty = props.getProperty('GC_SUMMARY_DIRTY') === '1';
  if (typeof props.deleteProperty === 'function') props.deleteProperty('GC_SUMMARY_DIRTY');
  else props.setProperty('GC_SUMMARY_DIRTY', '0');
  try {
    var ss = gcSs_();
    gcFinalSummary_(ss, includeTests);   // 최종 판정 (백엔드 v10~; 시트가 있을 때만)
    var G = gc_load_(ss, includeTests);
    gc_adjudicate_(G);
    // 사전 검증 요약 (백엔드 v8~): GC_Pilot 행이 있을 때 (이미 있던 GC_PilotSummary 는 빈 자료로 다시 씀). 없으면 null
    var pil = gcp_summary_(G, !!ss.getSheetByName(GC_SHEET.PILOT_SUM));
    G.pilotSummary = !!pil;
    var adj = gc_adjRows_(G), conc = gc_concRows_(G), sum = gc_summary_(G), cb = gc_codebook_(G);
    var width = SM_WIDTH;
    sum.rows.forEach(function (r) { if (r.length > width) width = r.length; });
    sm_write_(ss, GC_SHEET.ADJ, adj, GC_ADJ_COLS.length, [0], true);
    sm_write_(ss, GC_SHEET.CONC, conc, GC_CONC_COLS.length, [0], true);
    sm_write_(ss, GC_SHEET.SUMMARY, sum.rows, width, sum.bold, false);
    sm_write_(ss, GC_SHEET.CODEBOOK, cb, cb[0].length, [0], true);
    if (pil) {
      var pw = SM_WIDTH;
      pil.rows.forEach(function (r) { if (r.length > pw) pw = r.length; });
      sm_write_(ss, GC_SHEET.PILOT_SUM, pil.rows, pw, pil.bold, false);
    }
    var at = new Date().toISOString();
    props.setProperty('GC_SUMMARY_BUILT_AT', at);
    var res = {
      builtAt: at, includeTests: includeTests, physicians: G.phys.length, sessions: G.pool.length,
      judgments: G.counted.length, items: G.items.length,
      adjudicated: G.items.filter(function (it) { return it.decided; }).length,
      pilotJudgments: pil ? pil.counted : 0
    };
    Logger.log('✅ GC_Summary 갱신: ' + JSON.stringify(res));
    return res;
  } catch (err) {
    if (wasDirty) { try { props.setProperty('GC_SUMMARY_DIRTY', '1'); } catch (e2) {} }
    throw err;
  }
}

function gc_load_(ss, includeTests) {
  GC_SET_MEMO_ = {};
  var G = {
    includeTests: includeTests,
    S: sm_read_(ss, GC_SHEET.SESS), J: sm_read_(ss, GC_SHEET.JUDG), V: sm_read_(ss, GC_SHEET.VISITS),
    raw: sm_readHeader_(ss, GC_SHEET.RAW),
    P: sm_read_(ss, GC_SHEET.PILOT),   // 사전 검증 판정 (백엔드 v8~) — GC_PilotSummary 와 Codebook 만 읽음
    C: sm_read_(ss, GC_SHEET.CHOICES),   // 조합 선택 (백엔드 v9~, 세트 v7~) — [7-1] · [7-5] 와 Codebook
    units: [], items: [], itemBy: {}, sessions: [], sessBy: {}, pool: [], rows: [], counted: [], phys: [], physBy: {},
    unknownItems: 0, excludedTestSessions: 0, excludedPilotSessions: 0, pilotPartSessions: 0, mismatchRows: 0, visits: [],
    sets: [], setNotes: [], partKeys: [], multi: false
  };

  G.S.rows.forEach(function (o) {
    var id = sm_str_(o.SessionId);
    if (!id) return;
    if (sm_has_(G.sessBy, id)) G.sessBy[id].row = o;
    else gc_addSess_(G, id, o, null);
  });
  G.J.rows.forEach(function (o, i) {
    var sid = sm_str_(o.SessionId), itemId = sm_str_(o.ItemId);
    if (!sid || !itemId) return;
    var s = sm_has_(G.sessBy, sid) ? G.sessBy[sid] : gc_addSess_(G, sid, null, o);
    var v = sm_str_(o.PhysVerdict);
    if (GC_VERDICTS.indexOf(v) < 0) return;
    s.rows.push({ o: o, s: s, i: i, itemId: itemId, v: v, test: s.isTest || sm_bool_(o.IsTest) === true,
      setId: sm_str_(o.SetId) ? gcSetId_(o.SetId) : s.setId });
  });
  gc_loadSets_(G);

  // 「처음부터 다시 하기」로 대체된 세션 (다른 세션의 RestartOf, 백엔드 v9~): [1] 의 진행 중 · 완료율에서 빼고, [2] 의 전문의 특성은
  // 대체한 세션의 답을 먼저 씀 (시작 화면에서 고칠 수 있음). 대체 = 두 세션이 같은 전문의일 때만 (백엔드 v9.1~, 결정 D5): 같은
  // EvaluatorId (어느 한쪽에 없으면 같은 EvaluatorCode). 같은 기기에서 다른 전문의가 이어받은 경우(이름을 바꿔 시작 — 새 검증자 id)는
  // 대체가 아니다 → 원래 세션은 원래 상태(시작만 · 진행 중 = 중도 이탈, 완료율 분모)로 세고 [1] 에 그 수를 노트로 (G.crossRestarts)
  var replaced = {}, crossOld = {};
  G.sessions.forEach(function (s) {
    var r = sm_str_(s.row && s.row.RestartOf);
    if (!r || r === s.id) return;
    var old = sm_has_(G.sessBy, r) ? G.sessBy[r] : null;
    if (old && !gc_samePhys_(old, s)) crossOld[r] = 1; else replaced[r] = 1;
  });
  G.crossRestarts = Object.keys(crossOld).filter(function (id) { return !sm_has_(replaced, id); });
  G.sessions.forEach(function (s) {
    s.replaced = sm_has_(replaced, s.id);
    s.pilot = /^pilot/i.test(sm_str_(s.row && s.row.Wave));
    // 트랙 세트(v6~)의 Part 종류: GC_Sessions.Kind → 세트 자료 parts[].kind. 사전 검증 Part 의 세션은 이 요약에서 빼고 GC_PilotSummary 에서 센다
    s.kind = gc_sessKind_(G, s);
    s.pilotPart = GC_PILOT_KINDS.indexOf(s.kind) >= 0;
  });
  G.same = gc_sameName_(G, includeTests);
  var pseudo = 0;
  G.sessions.forEach(function (s) {
    if (s.isTest && !includeTests) { G.excludedTestSessions++; return; }
    if (s.pilotPart) { G.pilotPartSessions++; return; }   // 사전 검증 Part (AI Rater · AI Audit 비교) → GC_PilotSummary
    G.pool.push(s);   // 참여 흐름 [1] 의 모집단 (파일럿 포함, CA 와 같음)
    if (s.pilot) { G.excludedPilotSessions++; return; }   // 파일럿(Wave=pilot) 판정은 집계에서 제외
    s.rows.forEach(function (j) {
      if (j.test && !includeTests) return;
      var code = sm_str_(j.o.EvaluatorCode) || s.code, evId = sm_str_(j.o.EvaluatorId) || s.evId;
      j.ident = gc_ident_(G, code, evId, s.id);
      j.at = sm_time_(j.o.AnsweredAt);
      j.upd = sm_time_(j.o.ServerUpdatedAt);
      j.comment = sm_str_(j.o.Comment);
      // 두 질문 문항 (빈칸 = 이전 문항의 행)
      j.rAgree = sm_bool_(j.o.RaterAgree); j.aAgree = sm_bool_(j.o.AuditAgree); j.two = j.rAgree !== null;
      j.rCodes = gc_codes_(j.o.RaterReasonCodes); j.aCodes = gc_codes_(j.o.AuditReasonCodes);
      j.rOther = sm_str_(j.o.RaterOther); j.aOther = sm_str_(j.o.AuditOther);
      j.preAgree = sm_bool_(j.o.PreAuditRaterAgree); j.preV = sm_str_(j.o.PreAuditPhysVerdict); j.note = sm_str_(j.o.ConsistencyNote);
      // 질문 3 · AI 감사 2 (세트 v4~; 빈칸 = 감사 1개 세트의 행)
      j.a2Agree = sm_bool_(j.o.Audit2Agree); j.a2Codes = gc_codes_(j.o.Audit2ReasonCodes); j.a2Other = sm_str_(j.o.Audit2Other);
      j.pre2Agree = sm_bool_(j.o.PreAudit2RaterAgree); j.pre2V = sm_str_(j.o.PreAudit2PhysVerdict); j.pre2A = sm_bool_(j.o.PreAudit2AuditAgree);
      j.note2 = sm_str_(j.o.ConsistencyNote2);
      // 감사 제시 순서 (세트 v5~; 빈칸 = 감사 1개 또는 순서 고정 = 1-2) · 감사 1 이 열리던 순간의 감사 2 답 (감사 2 가 먼저 보인 판정)
      j.order = sm_str_(j.o.AuditOrder); j.preA2 = sm_bool_(j.o.PreAuditAudit2Agree);
      j.vsrc = sm_str_(j.o.VerdictSource);   // AI 감사 확인 (세트 v7~): 전문의 판정의 출처 q1 (v7.1~) / agree / reason / explicit (v7.0)
      // 어떤 감사도 보기 전의 질문 1 답 = 먼저 보인 감사가 열리던 순간의 답 (2-1 이면 PreAudit2*, 그 밖 = PreAudit*)
      j.indepAgree = j.order === '2-1' ? j.pre2Agree : j.preAgree; j.indepV = j.order === '2-1' ? j.pre2V : j.preV;
      // GC_Adjudication.Comments: 판정 의견(이전 문항) + 질문 1·2(·3) '기타' 내용
      j.notes = [j.comment, j.rOther ? '[채점 기타] ' + j.rOther : '', j.aOther ? (j.a2Agree !== null ? '[감사 1 기타] ' : '[감사 기타] ') + j.aOther : '',
        j.a2Other ? '[감사 2 기타] ' + j.a2Other : '']
        .filter(function (x) { return x !== ''; }).join(' ');
      j.item = sm_has_(G.itemBy, j.setId + '\u0001' + j.itemId) ? G.itemBy[j.setId + '\u0001' + j.itemId] : null;
      j.lang = uiLang_(j.o.UiLang) || s.uiLang || 'ko';
      if (sm_str_(j.o.ClientMismatch) !== '') G.mismatchRows++;
      if (!sm_has_(G.physBy, j.ident)) {
        var e = { ident: j.ident, code: j.ident.indexOf('C:') === 0 ? j.ident.slice(2) : ('X' + ('00' + (++pseudo)).slice(-3)), sessions: [], first: null };
        G.physBy[j.ident] = e;
        G.phys.push(e);
      }
      j.ev = G.physBy[j.ident];
      if (j.ev.sessions.indexOf(s) < 0) j.ev.sessions.push(s);
      G.rows.push(j);
      if (!j.item) { G.unknownItems++; return; }
      var prev = j.item.byIdent[j.ident];
      // 같은 전문의는 가장 최근 판정만 (백엔드 v9.4~: 「처음부터 다시 하기」로 대체한 세션의 답이 시계와 무관하게 우선 — gc_newerRow_)
      if (!prev || gc_newerRow_(G, j, s.id, prev, sm_str_(prev.o.SessionId))) j.item.byIdent[j.ident] = j;
    });
  });
  G.items.forEach(function (it) {
    it.votes = Object.keys(it.byIdent).map(function (k) { return it.byIdent[k]; })
      .sort(function (a, b) { return sm_cmpStr_(a.ev.code, b.ev.code); });
    G.counted = G.counted.concat(it.votes);
  });
  G.phys.forEach(function (e) {
    e.sessions.sort(function (a, b) { return sm_cmpNum_(a.firstSeen, b.firstSeen) || a.ord - b.ord; });
    e.first = e.sessions[0];
  });
  G.phys.sort(function (a, b) { return sm_cmpStr_(a.code, b.code); });
  G.visits = G.V.rows.filter(function (v) { return includeTests || sm_bool_(v.IsTest) !== true; });   // 이 시트의 Visits = GC 소개 화면 방문만
  return G;
}

/** 전문의 식별 키: EvaluatorCode → EvaluatorId → SessionId. 동명이인으로 나눈 코드는 'G001-1' 처럼 EvaluatorId 별로. */
function gc_ident_(G, code, evId, sid) {
  var k = code + '\u0001' + evId;
  if (code && evId && G.same && sm_has_(G.same.sub, k)) return 'C:' + G.same.sub[k];
  return code ? 'C:' + code : evId ? 'I:' + evId : 'S:' + sid;
}

/** 전문의 정보(Eval_*, 코드 열 제외) 서명. 값이 모두 비면 '' */
function gc_profileSig_(row) {
  if (!row) return '';
  var keys = Object.keys(row).filter(function (k) { return /^Eval_/.test(k) && !/_code$/.test(k); }).sort();
  var vals = keys.map(function (k) { return sm_str_(row[k]); });
  return vals.join('') === '' ? '' : keys.map(function (k, i) { return k + '=' + vals[i]; }).join('|');
}

/**
 * 동명이인 의심: 가명 코드는 정규화한 성명만으로 정해지므로(같은 사람의 Part A·B 를 기기가 달라도 잇기 위해),
 * 한 코드에 EvaluatorId(기기에서 만든 전문의 ID)가 둘 이상이면 확인한다.
 *  - 전문의 정보(Eval_*)가 서로 다름 → 다른 사람으로 보고 EvaluatorId 별로 따로 센다 (G001-1, G001-2 …, 처음 나온 순서)
 *  - 정보는 같고 같은 판정을 다시 함 → 같은 사람으로 보고(최신 판정만) 표시만 한다
 *  - 정보가 같고 판정이 겹치지 않음(예: Part A 는 휴대폰, Part B 는 PC) → 정상, 표시하지 않음
 * 기기 수 = 그 코드의 세션들의 서로 다른 DeviceId 수 (GC_Sessions.DeviceId; 백엔드 v9.1~ — 전에는 EvaluatorId 수를 '기기'로 적었음).
 * '다른 기기에서' 는 DeviceId 가 둘 이상일 때만 (한 기기에서 검증자 id 가 둘이면 '같은 기기에서').
 * 결과 { sub: {code\u0001evId: 'G001-1'}, flagged: [{code, n, ids, devs, split, why}] } → GC_Summary [0]
 */
function gc_sameName_(G, includeTests) {
  var by = {}, order = [];
  G.sessions.forEach(function (s) {
    if ((s.isTest && !includeTests) || s.pilot || s.pilotPart) return;
    var pairs = {};
    if (s.code && s.evId) pairs[s.evId] = s.code;
    s.rows.forEach(function (j) {
      var c = sm_str_(j.o.EvaluatorCode) || s.code, e = sm_str_(j.o.EvaluatorId) || s.evId;
      if (c && e && !(j.test && !includeTests)) pairs[e] = c;
    });
    Object.keys(pairs).forEach(function (e) {
      var c = pairs[e];
      if (!sm_has_(by, c)) { by[c] = { ids: {}, list: [], devs: {} }; order.push(c); }
      var g = by[c];
      var dv = sm_str_(s.row && s.row.DeviceId);
      if (dv) g.devs[dv] = 1;
      if (!sm_has_(g.ids, e)) { g.ids[e] = { evId: e, prof: '', items: {} }; g.list.push(g.ids[e]); }
      var x = g.ids[e];
      if (!x.prof) x.prof = gc_profileSig_(s.row);
      s.rows.forEach(function (j) { if ((sm_str_(j.o.EvaluatorId) || s.evId) === e) x.items[j.itemId] = 1; });
    });
  });
  var out = { sub: {}, flagged: [] };
  order.forEach(function (c) {
    var g = by[c];
    if (g.list.length < 2) return;
    var profs = sm_uniq_(g.list.map(function (x) { return x.prof; }).filter(function (p) { return p !== ''; }));
    var seen = {}, overlap = false;
    g.list.forEach(function (x) { Object.keys(x.items).forEach(function (it) { if (seen[it]) overlap = true; seen[it] = 1; }); });
    var devs = Object.keys(g.devs).length;
    if (profs.length >= 2) {
      g.list.forEach(function (x, i) { out.sub[c + '\u0001' + x.evId] = c + '-' + (i + 1); });
      out.flagged.push({ code: c, n: g.list.length, ids: g.list.length, devs: devs, split: true, why: '전문의 정보(Eval_*)가 서로 다름' });
    } else if (overlap) {
      out.flagged.push({ code: c, n: g.list.length, ids: g.list.length, devs: devs, split: false,
        why: '전문의 정보는 같고 같은 판정을 ' + (devs >= 2 ? '다른 기기에서 ' : devs === 1 ? '같은 기기에서 ' : '') + '다시 함' });
    }
  });
  return out;
}

/**
 * 집계할 케이스 세트: 사이트 index.json 의 활성 세트(없으면 내장 사본의 세트) + 응답이 있는 세트. 세트마다 사이트 자료를 읽고
 * (gcSetData_), 그 세트의 자료를 읽지 못하면 그 세트의 판정은 '세트 자료에 없는 판정' 으로 따로 센다.
 */
function gc_loadSets_(G) {
  var idx = gcSetIndex_();
  var ids = [idx.active];
  var seen = {};
  G.sessions.forEach(function (s) { seen[s.setId] = 1; s.rows.forEach(function (j) { seen[j.setId] = 1; }); });
  Object.keys(seen).sort().forEach(function (k) { if (ids.indexOf(k) < 0) ids.push(k); });
  var ok = [];
  ids.forEach(function (id) {
    var rec = gcSetData_(id);
    if (!rec.exact) { G.setNotes.push({ id: id, note: rec.note }); return; }
    ok.push({ id: id, rec: rec, active: id === idx.active });
  });
  if (!ok.length) {   // 어느 세트도 읽지 못함 → 내장 사본의 세트라도 (AI 점수표는 보이도록)
    var embId = gcSetId_(gcItems_().set_id), recE = gcSetData_(embId);
    if (recE.exact) ok.push({ id: embId, rec: recE, active: false });
  }
  G.multi = ok.length > 1;
  G.setIndexSource = idx.source;
  ok.forEach(function (st) {
    var data = st.rec.data, P = gcParts_(data);
    // 트랙 세트(v6~)의 사전 검증 Part · 그 답변 묶음은 본평가 집계에서 뺀다 (GC_PilotSummary 에서 집계)
    (data.parts || []).forEach(function (pt) { if (pt && GC_PILOT_KINDS.indexOf(String(pt.kind || '')) >= 0) delete P[String(pt.id)]; });
    st.parts = P;
    G.sets.push(st);
    Object.keys(P).forEach(function (p) {
      G.partKeys.push({ set: st.id, part: p, key: st.id + '\u0001' + p, label: (G.multi ? st.id + ' · ' : '') + 'Part ' + p, units: P[p] });
    });
    Object.keys(data.units).forEach(function (k) {
      var u = data.units[k];
      if (GC_PILOT_KINDS.indexOf(String(u.kind || '')) >= 0) return;
      var part = gcPartOf_(k, data);
      var unit = { key: k, set: st.id, patient: u.patient || k.split('_')[0], model: u.model || '', base: u.concordance_base || {}, items: [],
        part: part, partKey: st.id + '\u0001' + part, partLabel: (G.multi ? st.id + ' · ' : '') + part,
        ac: String(u.kind || '') === GC_AC_KIND };   // AI 감사 확인 (세트 v7~): 답변마다 고른 조합의 판정만 검증
      (u.items || []).forEach(function (m) {
        var it = { m: m, id: m.id, unit: unit, set: st.id, part: part, partKey: unit.partKey, partLabel: unit.partLabel, final: m.final,
          rater: m.rater_verdict, model: unit.model || m.model || '', kind: gcAuditKind_(m.audit_mark, m.audit_corrected, m.rater_verdict),
          byIdent: {}, votes: [] };
        // AI 감사 2 (세트 v4~): 표시·보정·반영 판정
        it.two2 = (Number(m.n_audits) || 1) >= 2;
        it.mark2 = it.two2 ? (m.audit2_mark || '') : '';
        it.final2 = it.two2 ? (m.final2 || m.audit2_corrected || m.rater_verdict) : '';
        it.kind2 = it.two2 ? gcAuditKind_(m.audit2_mark, m.audit2_corrected, m.rater_verdict) : '';
        it.weight = (m.stratum && Number(m.stratum_n) > 0) ? Number(m.stratum_N) / Number(m.stratum_n) : '';
        // AI 감사 확인 (세트 v7~): 판정의 칸 major / minor-content / minor-quote / met-ok / notmet-ok ([7-2]–[7-6]); 세트 v9: major / met-minor /
        //   notmet-minor / met-ok / notmet-ok
        it.ac = unit.ac || String(m.kind || '') === GC_AC_KIND;
        it.cell = it.ac ? gcAcCell_(m, it.kind) : '';
        unit.items.push(it);
        G.items.push(it);
        G.itemBy[st.id + '\u0001' + m.id] = it;
      });
      G.units.push(unit);
    });
  });
  G.dataVersion = G.sets.length ? (G.sets[0].rec.data.data_version || '') : '';
}

function gc_addSess_(G, id, row, jrow) {
  var src = row || {};
  var s = {
    id: id, row: row, ord: G.sessions.length, rows: [],
    isTest: sm_bool_(row ? row.IsTest : (jrow ? jrow.IsTest : '')) === true,
    setId: gcSetId_(src.SetId || (jrow && jrow.SetId)),
    uiLang: uiLang_(src.UiLangStart) || uiLang_(src.UiLang) || uiLang_(jrow && jrow.UiLang) || 'ko',
    part: sm_str_(src.Part || (jrow && jrow.Part)), status: sm_str_(src.Status).toLowerCase(),
    code: sm_str_(src.EvaluatorCode || (jrow && jrow.EvaluatorCode)), evId: sm_str_(src.EvaluatorId || (jrow && jrow.EvaluatorId)),
    firstSeen: sm_time_(src.FirstSeenAt), ordinal: sm_num_(src.SessionOrdinal), linked: sm_str_(src.LinkedSessionId)
  };
  s.partKey = s.setId + '\u0001' + s.part;
  G.sessBy[id] = s;
  G.sessions.push(s);
  return s;
}

/** 두 세션이 같은 전문의인가 (「처음부터 다시 하기」의 대체 판단, 백엔드 v9.1~): 둘 다 EvaluatorId 가 있으면 그것으로,
 *  어느 한쪽에 없으면 EvaluatorCode 로 (둘 다 비면 같다고 보지 않음) */
function gc_samePhys_(a, b) {
  if (a.evId && b.evId) return a.evId === b.evId;
  return !!a.code && a.code === b.code;
}

/** 세션 Part 의 종류 (트랙 세트 v6~): GC_Sessions.Kind → 그 세트 자료의 parts[].kind (없으면 main) → '' (트랙 세트가 아님) */
function gc_sessKind_(G, s) {
  var k = sm_str_(s.row && s.row.Kind);
  if (k) return k;
  var st = null;
  G.sets.forEach(function (x) { if (x.id === s.setId) st = x; });
  if (!st || !st.rec.data.tracks) return '';
  var def = gcPartDef_(st.rec.data, s.part);
  return def ? String(def.kind || 'main') : '';
}

/** 같은 전문의·같은 판정의 두 행 중 a 가 더 최근인가: AnsweredAt → ServerUpdatedAt → 시트 행 순서 */
function gc_later_(a, b) {
  var c = gc_cmpTime_(a.at, b.at) || gc_cmpTime_(a.upd, b.upd) || (a.i - b.i);
  return c > 0;
}
function gc_cmpTime_(x, y) {
  var fx = sm_fin_(x), fy = sm_fin_(y);
  if (fx && fy) return x - y;
  if (fx !== fy) return fx ? 1 : -1;
  return 0;
}

/** 판정 확정 규칙 (docs/GC_CONTRACT.md) */
function gc_adjudicate_(G) {
  G.items.forEach(function (it) {
    var cnt = { met: 0, deducted: 0, not_applicable: 0 };
    it.votes.forEach(function (v) { cnt[v.v]++; });
    var n = it.votes.length, best = 'met';
    GC_VERDICTS.forEach(function (k) { if (cnt[k] > cnt[best]) best = k; });
    it.cnt = cnt;
    it.n = n;
    it.agreeN = cnt[it.final] || 0;
    if (!n) { it.adj = it.final; it.status = GC_STATUS.PENDING; }
    else if (cnt[best] * 2 > n) {
      it.adj = best;
      it.status = n === 1 ? GC_STATUS.SINGLE : (cnt[best] === n ? GC_STATUS.UNANIMOUS : GC_STATUS.MAJORITY);
    } else { it.adj = it.final; it.status = GC_STATUS.REVIEW; }
    it.decided = it.status === GC_STATUS.UNANIMOUS || it.status === GC_STATUS.MAJORITY || it.status === GC_STATUS.SINGLE;
    it.changed = it.adj !== it.final;
  });
  // TargetKey 별 부합도: concordance_base(AI 감사 후) 에서 출발해 확정 판정이 AI 최종과 다른 만큼 조정
  G.targets = [];
  G.units.forEach(function (u) {
    var keys = Object.keys(u.base).sort(gc_targetCmp_);
    keys.forEach(function (k) {
      var b = u.base[k] || {};
      var t = {
        key: k, unit: u, n: Number(b.n) || 0, metRaw: Number(b.met_raw) || 0, metAi: Number(b.met_ai) || 0,
        metAi2: b.met_ai2 === undefined || b.met_ai2 === null ? '' : Number(b.met_ai2) || 0,
        items: u.items.filter(function (it) { return it.m.target_key === k; })
      };
      t.nAdj = t.n;
      t.metAdj = t.metAi;
      t.items.forEach(function (it) {
        if (!it.changed) return;
        if (it.adj === 'not_applicable') { t.nAdj--; if (it.final === 'met') t.metAdj--; }
        else if (it.adj === 'met') t.metAdj++;
        else if (it.adj === 'deducted') t.metAdj--;
      });
      t.decided = t.items.filter(function (it) { return it.decided; }).length;
      t.pending = t.items.length - t.decided;
      G.targets.push(t);
    });
  });
}

/** TargetKey 정렬: Phase 1 → Phase 2…5, 같은 Phase 안에서는 조합 순 */
function gc_targetCmp_(a, b) {
  var f = function (k) {
    var m = /\|C(\d+)\|P(\d)$/.exec(k);
    return m ? [Number(m[2]), Number(m[1])] : (/\|P1$/.test(k) ? [1, 0] : [9, 9]);
  };
  var x = f(a), y = f(b);
  return (x[0] - y[0]) || (x[1] - y[1]) || sm_cmpStr_(a, b);
}

function gc_score_(met, n) { return n > 0 ? sm_round_(met / n, 4) : ''; }
function gc_codes_(v) { return sm_str_(v).split(';').map(function (x) { return x.trim(); }).filter(function (x) { return x !== ''; }); }

function gc_adjRows_(G) {
  var rows = [GC_ADJ_COLS.slice()];
  G.items.forEach(function (it) {
    var m = it.m;
    var comments = it.votes.filter(function (v) { return v.notes !== ''; })
      .map(function (v) { return v.ev.code + ': ' + v.notes; }).join(' / ');
    var two = it.votes.filter(function (v) { return v.two; });
    // AI 감사 확인 판정(세트 v7~): RaterAgreeN = 질문 1(AI 채점)에 동의한 전문의 수 (사이트 v7.1~; 한 질문 문항(v7.0) 의 판정만이면 빈칸),
    //   AuditAgreeN = AI 감사 의견에 대한 질문에 동의한 전문의 수
    var aq = it.ac ? it.votes.filter(function (v) { return v.aAgree !== null; }) : two;
    rows.push([it.id, it.unit.key, m.element, m.title, m.combo, m.question, m.audit_mark, m.audit_category, it.rater, it.final,
      it.n, it.agreeN, it.cnt.met, it.cnt.deducted, it.cnt.not_applicable, it.adj, it.status, comments, it.set,
      it.model, two.length ? two.filter(function (v) { return v.rAgree === true; }).length : '',
      aq.length ? aq.filter(function (v) { return v.aAgree === true; }).length : '',
      it.mark2, it.two2 ? (m.audit2_category || '') : '', it.final2,
      it.two2 ? it.votes.filter(function (v) { return v.a2Agree === true; }).length : '',
      m.stratum || '', m.stratum ? m.stratum_N : '', m.stratum ? m.stratum_n : '', it.weight === '' ? '' : sm_round_(it.weight, 4)]);
  });
  return rows;
}

function gc_concRows_(G) {
  var rows = [GC_CONC_COLS.slice()];
  G.targets.forEach(function (t) {
    rows.push([t.key, t.n, t.metRaw, t.metAi, gc_score_(t.metRaw, t.n), gc_score_(t.metAi, t.n), t.nAdj, t.metAdj,
      gc_score_(t.metAdj, t.nAdj), t.items.length, t.decided, t.pending, t.unit.set,
      t.metAi2 === '' ? '' : t.metAi2, t.metAi2 === '' ? '' : gc_score_(t.metAi2, t.n)]);
  });
  return rows;
}

// ---------------- GC_Summary ----------------
function gc_summary_(G) {
  var o = sm_out_();
  [gc_s0_, gc_s1_, gc_s2_, gc_s3_, gc_s4_, gc_s9_, gc_s9b_, gc_s5_, gc_s6_, gc_s7_, gc_v7_, gc_s8_].forEach(function (f) { f(o, G); });
  return o;
}

function gc_rules_() {
  return [
    '검증 대상 = 케이스 세트가 고른 AI Rater 판정. 세트 v1: AI 감사가 △(미세한 오류) 또는 ✗(판정 보정)로 표시한 판정 전체. 세트 v3~: 감사 표시별로 골라 낸 판정(✓ 문제 없음 포함, cases/sets/<세트>.json gc.items) — 무작위 표본이 아니므로 비율은 이 판정 집합에 대한 값입니다(전체 판정의 오류율 추정치가 아님).',
    '문항: 이전 문항(세트 v1, 백엔드 v4 까지) = "AI 최종 판정에 동의하십니까?" 한 질문. 두 질문 문항(2026-12-01~) = 질문 1 "AI 채점의 판정과 근거에 동의하십니까?"(비동의 → 올바른 판정 + 이유) → 답하면 AI 감사 의견이 열리고 질문 2 "AI 감사의 의견에 동의하십니까?"(비동의 → 이유). 두 질문 문항에서 PhysVerdict = 질문 1의 답(동의 또는 "그대로" → AI Rater 판정)이며, Agree = PhysVerdict 가 AI 최종과 같은지로 두 문항이 같은 뜻입니다. RaterAgree 가 빈칸인 행 = 이전 문항.',
    '테스트 응답(IsTest=TRUE)은 모든 표에서 제외합니다(buildGcSummaryIncludingTests 실행 시에만 포함).',
    '파일럿 세션(Wave 가 pilot 으로 시작, 링크의 ?wave=pilot)은 참여 흐름 [1] 에만 세고, 판정 집계·확정·부합도·[2]–[8] 에서는 제외합니다(CA 와 같은 규칙).',
    '전문의 식별: EvaluatorCode(G001…, 정규화한 성명 기준) → 없으면 EvaluatorId → 없으면 SessionId. 같은 전문의가 같은 판정을 여러 번 했으면 가장 최근 판정(AnsweredAt, 같으면 ServerUpdatedAt)만 셉니다.',
    '동명이인: 한 EvaluatorCode 에 EvaluatorId(기기)가 둘 이상이고 전문의 정보(Eval_*)가 서로 다르면 다른 사람으로 보고 EvaluatorId 별로 따로 셉니다(G001-1, G001-2). 정보가 같으면 한 사람으로 보되, 같은 판정을 다른 기기에서 다시 했으면 [0] "동명이인 의심" 에 표시합니다(연구책임자 확인).',
    'Agree 는 서버가 계산합니다(PhysVerdict = AIFinal, AIFinal 은 서버의 GC_ITEMS). 사이트가 보낸 판정 자료 버전·AI 최종 판정·동의 여부가 서버와 다르면 GC_Judgments.ClientMismatch 에 기록하고 [0] 에 행 수를 표시합니다.',
    'ItemSec·ActiveSec·Changes·Opened* 는 판정 화면의 세션 누적값입니다: 제출(gc_finish)한 세션은 제출 시점, 진행 중 세션은 그 판정에서 마지막으로 [다음]을 누른 시점. TTFDSec 은 처음 결정까지의 시간입니다.',
    '진행 중 세션의 판정도 셉니다(전문의가 [다음]을 눌러 확정한 판정). 판정 n = 그 판정을 검증한 전문의 수.',
    '확정 규칙: n = 0 → 대기(AI 최종 유지). 한 판정이 엄격한 과반(> n/2)이면 그 판정으로 확정: n ≥ 2 이고 모두 같으면 확정(만장일치), n ≥ 3 이고 과반이면 확정(다수결), n = 1 이면 잠정(1인). 과반인 판정이 없으면 추가 검토 필요(AI 최종 유지) — 동수, n = 2 에서 갈림, 세 판정으로 나뉘어 가장 많은 판정도 과반이 아닌 경우(예: n = 4 에서 2·1·1)를 모두 포함합니다.',
    '부합도 조정: TargetKey 마다 AI 감사 후 충족 수(Met_AI)와 채점 판정 수(N_AI)에서 출발해, 확정 판정이 AI 최종과 다르면 충족↔감점은 충족 수를 1 옮기고, 채점 대상 아님은 채점 판정 수에서 빼며(AI 최종이 충족이면 충족 수에서도 뺌). ConcordanceScore = Met_Adj ÷ N_Adj (소수 넷째 자리).',
    '점수표 [6] 의 범위별 점수는 대상 TargetKey 들의 충족 수 합 ÷ 채점 판정 수 합(pooled)입니다.',
    '일치율의 95% CI 는 Wilson. 전문의 간 쌍 일치율 = 문항마다 같은 판정을 한 전문의 쌍의 비율(검증자 n ≥ 2)의 평균. Fleiss κ 는 한 Part 의 모든 문항을 같은 수(≥ 2)의 전문의가 검증했을 때만 계산합니다.',
    '참여 자격(분과전문의 여부)은 기기에서 확인하며 서버에는 자격이 있는 경우만 기록됩니다(자격 없음 응답 수는 집계 불가).',
    '케이스 세트(SetId, 빈칸 = v1): 판정 메타데이터와 Part 는 세트마다 사이트 gc/data/sets/<세트>.json 에서 읽고(10분 캐시), 읽지 못하면 GcCode.gs 에 내장된 빌드 때의 활성 세트를 씁니다. ' +
      '집계 대상 세트 = 사이트 index.json 의 활성 세트 + 응답이 있는 세트. 판정·확정·부합도는 세트별로 따로 셉니다(같은 ItemId 라도 세트가 다르면 다른 판정). ' +
      '세트가 둘 이상이면 Part·답변 이름 앞에 세트 ID 를 붙입니다. 순서 배정 균형도 같은 세트 안에서만 셉니다.',
    '화면 언어(UiLang, 빈칸 = ko): 판정 값은 언어와 관계없이 met / deducted / not_applicable 로 저장됩니다. 영어 판정이 있으면 [4] 에 언어별 행을 두며, 영어 문구는 연구책임자 확인 전입니다.',
    '세트 v4~ (AI 감사 2개, 세 질문 문항): 질문 1 = AI 채점 → 질문 2 = AI 감사 1 의 의견 → 질문 3 = AI 감사 2 의 의견(앞 질문에 답해야 다음 감사 의견이 열림, 감사 순서는 고정). ' +
      '화면은 보고서처럼 "감점 기준 Met (−1) / Not met (0)" 으로 표시하지만 저장 값은 그대로입니다: met = 감점 기준 Not met (0, 감점 없음), deducted = 감점 기준 Met (−1). ' +
      'AIFinal · Agree · ConcordanceScore 는 감사 1 기준(이전 세트와 같은 뜻)이고, 감사 2 기준은 AIFinal2 · AgreeWithAIFinal2 · Met_AI2 · Score_AI2 입니다. 감사는 의견이며 AI 채점 점수를 바꾸지 않는다는 보고서의 원칙과 별개로, 이 값들은 "감사의 ✗ 보정을 받아들였다면" 의 가상 점수입니다.',
    '세트 v4~ 의 검증 대상 = 층화 무작위 표본(seed 고정, tools/select_gc_items.py): 답변마다 자격 판정(cases/sets/<세트>.json gc.sampling 의 phases · eligible)을 층으로 나눠 정해진 수를 뽑습니다. ' +
      '층: v4 = F(감사 중 하나라도 △·✗) · M(감사 모두 ✓, Rater 감점) · N(감사 모두 ✓, Rater 감점 없음); v5 = F1(감사 1 △·✗) · F2(감사 1 ✓ · 감사 2 △·✗) · M · N (Phase 3–5). ' +
      'Stratum · StratumN(층의 자격 판정 수) · StratumSampled(뽑은 수) · SampleWeight(= N/n) 로 가중 추정을 할 수 있으며([4-12]), 가중하지 않은 비율은 고른 판정 집합에 대한 값입니다.'
  ];
}

// [0] 머리말
function gc_s0_(o, G) {
  o.title('가이드라인 부합도 전문의 검증 — 요약 통계 (GC_Summary)');
  o.add(['생성 시각', new Date()]);
  o.add(['테스트 응답', G.includeTests ? '포함 (buildGcSummaryIncludingTests)' : '제외 (IsTest=TRUE 제외)']);
  o.add(['백엔드 버전', GC_BACKEND_VERSION]);
  o.add(['판정 자료 버전 (GC_ITEMS)', G.dataVersion]);
  o.gap();
  o.title('[0] 머리말 — 검증 대상과 포함 규칙');
  o.head(['항목', '값', '', '']);
  G.sets.forEach(function (st) {
    o.add(['케이스 세트 ' + st.id + (st.active ? ' (활성)' : ''), st.rec.data.data_version || '',
      { site: '사이트에서 읽음', cache: '사이트 자료 (캐시)', embedded: '내장 사본 (사이트를 읽지 못함: ' + st.rec.note + ')' }[st.rec.source] || st.rec.source]);
  });
  G.setNotes.forEach(function (x) { o.add(['케이스 세트 ' + x.id + ' — 자료를 읽지 못함', x.note, '이 세트의 판정은 집계하지 못했습니다(아래 "세트 자료에 없는 판정 행")']); });
  o.add(['검증 대상 판정 수', G.items.length]);
  G.partKeys.forEach(function (pk) {
    o.add(['  ' + pk.label, G.items.filter(function (it) { return it.partKey === pk.key; }).length, pk.units.join(' + ')]);
  });
  o.add(['  ' + GC_MARKS.map(function (k) { return GC_MARK_KO[k]; }).join(' / ')].concat(GC_MARKS.map(function (k) {
    return G.items.filter(function (it) { return it.m.audit_mark === k; }).length;
  })));
  sm_uniq_(G.items.map(function (it) { return it.model; })).forEach(function (md) {
    o.add(['  모델 ' + (md || '(없음)') + ' — ' + GC_MARKS.map(function (k) { return GC_MARK_KO[k]; }).join(' / '),
      G.items.filter(function (it) { return it.model === md; }).length].concat(GC_MARKS.map(function (k) {
      return G.items.filter(function (it) { return it.model === md && it.m.audit_mark === k; }).length;
    })));
  });
  o.add(['참여 전문의 수 (판정 1건 이상)', G.phys.length]);
  o.add(['집계한 전문의 판정 수 (전문의 × 판정, 최신 1건)', G.counted.length]);
  o.add(['확정·잠정 판정 수', G.items.filter(function (it) { return it.decided; }).length]);
  o.add(['제외한 테스트 세션 수', G.includeTests ? '(포함 모드)' : G.excludedTestSessions]);
  o.add(['제외한 파일럿 세션 수 (Wave=pilot, 참여 흐름에만 포함)', G.excludedPilotSessions]);
  if (G.pilotPartSessions) {
    o.add(['사전 검증 Part 세션 수 (AI Rater · AI Audit 비교, 이 요약에서 제외)', G.pilotPartSessions,
      '판정은 GC_Pilot, 요약은 GC_PilotSummary (백엔드 v8~)']);
  }
  if (G.items.some(function (it) { return it.ac; })) {
    o.add(['AI 감사 확인 Part (세트 v7~) 검증 대상 판정 수 — 세 조합 전체', G.items.filter(function (it) { return it.ac; }).length,
      '전문의는 답변마다 고른 조합의 판정만 봅니다. 조합 선택 · 감사 이의의 타당성 · ✓ 확인 · 전문의 판정 · 시간 · 질문 1 비동의 이유는 [7-1]–[7-6]']);
  }
  o.add(['동명이인 의심 (같은 EvaluatorCode 에 EvaluatorId 2개 이상)', G.same.flagged.length,
    G.same.flagged.map(function (f) {
      // 기기 = 서로 다른 DeviceId 수 (백엔드 v9.1~), 검증자 ID = EvaluatorId 수
      return f.code + ': 검증자 ID ' + f.ids + '개' + (f.devs ? ' · 기기 ' + f.devs + '개' : '') + ', ' + f.why +
        (f.split ? ' → 따로 집계 (' + f.code + '-1 …)' : ' → 1명으로 집계 (최신 판정)');
    }).join(' / ') || '없음']);
  o.add(['사이트 자료가 서버와 어긋난 판정 행 (GC_Judgments.ClientMismatch)', G.mismatchRows,
    G.mismatchRows ? '사이트 화면 자료와 서버가 읽은 세트 자료(gc/data/sets/<세트>.json)가 다릅니다 — python3 tools/build_cases.py 로 다시 만들어 올리세요 (집계는 서버 AIFinal 기준)' : '']);
  if (G.unknownItems) o.add(['세트 자료에 없는 ItemId 판정 행 (집계 제외)', G.unknownItems]);
  o.gap();
  o.head(['포함 · 파생 규칙']);
  gc_rules_().forEach(function (t, i) { o.add([(i + 1) + '. ' + t]); });
  o.gap();
}

// [1] 참여 흐름
function gc_s1_(o, G) {
  o.title('[1] 참여 흐름 — 테스트 제외');
  // 「처음부터 다시 하기」로 대체된 세션(백엔드 v9~)이 있으면: 시작만 · 진행 중에서 빼고(중도 포기가 아님) 완료율의 분모에서도 빼며, 오른쪽 끝 열에 따로 셈
  var anyRep = G.pool.some(function (s) { return s.replaced; });
  o.head(['구분', '방문 수 (GC 소개 화면)', '방문 고유 기기', '세션 시작', '시작만 (started)', '진행 중 (in_progress)', '완료 (completed)',
    '판정 1건 이상 세션', '완료율 (완료 ÷ 시작)', '참여율 (대체 제외 시작 ÷ 방문 기기)'].concat(anyRep ? ['처음부터 다시 하기로 대체된 세션'] : []));
  var row = function (label, sess, visits) {
    var live = sess.filter(function (s) { return !s.replaced; });
    var by = function (st) { return live.filter(function (s) { return s.status === st; }).length; };
    var dev = visits ? sm_uniqCount_(visits.map(function (v) { return sm_str_(v.DeviceId); })) : '';
    var done = by('completed');
    o.add([label, visits ? visits.length : '', dev, sess.length, by('started'), by('in_progress'), done,
      sess.filter(function (s) { return s.rows.length > 0; }).length, live.length ? r3_(done / live.length) : '',
      (visits && dev) ? r3_(live.length / dev) : ''].concat(anyRep ? [sess.length - live.length] : []));   // 참여율: 대체된 세션 제외 (v9.2~)
  };
  row('전체', G.pool, G.V.exists ? G.visits : null);
  if (G.multi || G.sets.some(function (st) { return st.id !== 'v1'; })) {
    sm_uniq_(G.sets.map(function (st) { return st.id; }).concat(G.pool.map(function (s) { return s.setId; }))).forEach(function (id) {
      row('세트 ' + id, G.pool.filter(function (s) { return s.setId === id; }), null);
    });
  }
  G.partKeys.forEach(function (pk) { row(pk.label, G.pool.filter(function (s) { return s.partKey === pk.key; }), null); });
  sm_orderKeys_(sm_uniq_(['ko'].concat(G.pool.map(function (s) { return s.uiLang; }))), ['ko', 'en']).forEach(function (l) {
    row('화면 언어 ' + l, G.pool.filter(function (s) { return s.uiLang === l; }), null);
  });
  o.note('방문 = Visits 시트(GC 사이트 소개 화면 조회). Part 는 소개 화면 이후에 고르므로 Part 별 방문 수는 없습니다(링크로 미리 지정한 Part 는 Visits.TypeParam).');
  o.note('참여 자격 질문에서 "아니요"를 고른 방문자는 서버에 기록되지 않습니다(자격/비자격 수는 집계 불가).');
  o.note('화면 언어 = 세션을 시작한 언어(UiLangStart, 없으면 UiLang, 둘 다 없으면 ko).');
  if (anyRep) o.note('처음부터 다시 하기로 대체된 세션 = 다른 세션의 RestartOf 인 세션(전문의가 지우고 다시 시작함; 두 세션이 같은 전문의 — ' +
    '같은 EvaluatorId, 어느 한쪽에 없으면 같은 EvaluatorCode — 일 때만). 중도 포기가 아니므로 시작만 · 진행 중에서 빼고 ' +
    '완료율의 분모(시작) · 참여율(대체 제외 시작 ÷ 방문 기기, 백엔드 v9.2~)과 아래 「이어서 검증한 세션」에서도 뺍니다(「세션 시작」 열에는 들어 있음). ' +
    '그 세션에서 보낸 판정은 그대로 남고, 같은 판정은 나중 답을 씁니다(전문의 × 판정 최신 1건).');
  var nCross = (G.crossRestarts || []).filter(function (id) { return G.pool.some(function (s) { return s.id === id; }); }).length;
  if (nCross) o.note('다른 전문의가 처음부터 다시 하기로 이어받은 세션 ' + nCross + '개는 대체로 보지 않고 원래 상태로 셉니다 ' +
    '(같은 기기에서 다른 이름으로 시작 — 그 세션의 RestartOf 는 GC_Sessions 에 그대로 남음; 백엔드 v9.1~).');
  if (G.excludedPilotSessions) o.note('이 표의 세션에는 파일럿 세션(Wave=pilot) ' + G.excludedPilotSessions + '개가 포함됩니다. 판정 집계([2]–[8])에서는 제외합니다.');
  if (G.pilotPartSessions) o.note('사전 검증 Part(AI Rater · AI Audit 비교) 세션 ' + G.pilotPartSessions + '개는 이 표에 없습니다 — GC_PilotSummary [P-1].');
  o.gap();
  var parts = {}, nParts = {};
  G.sets.forEach(function (st) { nParts[st.id] = Object.keys(st.parts).length; });
  G.pool.forEach(function (s) {
    if (s.status !== 'completed') return;
    var id = gc_ident_(G, s.code, s.evId, s.id) + '\u0001' + s.setId;
    (parts[id] = parts[id] || {})[s.part] = 1;
  });
  var allTwo = G.sets.every(function (st) { return nParts[st.id] === 2; });
  o.head(['지표', '값']);
  o.add(['참여 전문의 (판정 1건 이상)', G.phys.length]);
  o.add([allTwo ? '두 Part 를 모두 완료한 전문의' : '한 세트의 모든 Part 를 완료한 전문의', sm_uniq_(Object.keys(parts).filter(function (k) {
    var sid = k.split('\u0001')[1];
    return Object.keys(parts[k]).length >= Math.max(nParts[sid] || 2, 2);
  }).map(function (k) { return k.split('\u0001')[0]; })).length]);
  // 처음부터 다시 하기로 대체된 세션은 빼고 (다시 시작한 두 번째 Part 가 두 번 세지지 않게; 대체가 없으면 백엔드 v8 과 같음)
  o.add(['이어서 검증한 세션 (SessionOrdinal = 2 또는 LinkedSessionId)', G.pool.filter(function (s) { return !s.replaced && (s.ordinal === 2 || s.linked !== ''); }).length]);
  o.add(['서버 대신 기기에서 순서 배정한 세션 (SeqSource = local)', G.pool.filter(function (s) { return sm_str_(s.row && s.row.SeqSource).toLowerCase() === 'local'; }).length]);
  o.gap();
}

// [2] 검증자 특성
/** 전문의의 세션 행에서 처음으로 값이 있는 컬럼 값 (세션은 처음 본 순서). 「처음부터 다시 하기」로 대체된 세션은 맨 뒤에서만 봄
 *  (다시 시작할 때 고친 전문의 정보가 쓰이도록 — 대체한 세션에 값이 없을 때만 대체된 세션의 값) */
function gc_pick_(e, k) {
  for (var pass = 0; pass < 2; pass++) {
    for (var i = 0; i < e.sessions.length; i++) {
      var s = e.sessions[i], r = s.row;
      if (!!s.replaced !== (pass === 1)) continue;
      if (r && !sm_blank_(r[k])) return r[k];
    }
  }
  return '';
}

/** 전문의의 AI 사용 빈도 (ai_freq) 라벨 — 없으면 '' */
function gc_aiFreq_(e) {
  return sm_item_(gc_pick_(e, 'Eval_ai_freq'), gc_pick_(e, 'Eval_ai_freq_code'), GC_OPT.ai_freq).label;
}

function gc_s2_(o, G) {
  var E = G.phys;
  var pick = gc_pick_;
  o.title('[2] 검증자 특성 — 판정 1건 이상 전문의 N = ' + E.length + ' (첫 세션 기준)');
  o.head(['변수', '수준', 'n', '%', '분모']);
  sm_cat_(o, '분과전문의 취득 후 경력 (board_years)', E, function (e) { return sm_item_(pick(e, 'Eval_board_years'), pick(e, 'Eval_board_years_code'), GC_OPT.board_years).label; }, GC_OPT.board_years);
  sm_cat_(o, '주 근무 기관 (setting)', E, function (e) { return sm_item_(pick(e, 'Eval_setting'), pick(e, 'Eval_setting_code'), GC_OPT.setting).label; }, GC_OPT.setting);
  sm_cat_(o, 'AI 사용 빈도 (ai_freq)', E, gc_aiFreq_, GC_OPT.ai_freq);
  sm_cat_(o, '검증한 Part 수', E, function (e) { return String(sm_uniq_(e.sessions.filter(function (s) { return s.part; }).map(function (s) { return s.partKey; })).length); }, ['1', '2']);
  sm_cat_(o, '유입 경로 (Src)', E, function (e) { return sm_str_(pick(e, 'Src')); }, null, '(없음)');
  sm_cat_(o, '기기 (FormFactor)', E, function (e) { return sm_str_(pick(e, 'FormFactor')); }, ['mobile', 'tablet', 'desktop'], '(미기록)');
  o.gap();
}

// [3] 판정별 결과
function gc_s3_(o, G) {
  o.title('[3] 판정별 결과 — 검증 대상 판정 ' + G.items.length + '건');
  o.head(['ItemId', 'Part', '조합', '문항', '요소', '감사 표시', '감사 분류', 'AI Rater', 'AI 최종', '검증 n', 'AI 최종 동의 n',
    '충족', '감점', '채점 대상 아님', '확정 판정', '상태', '부합도 반영', '모델', '질문 1 (AI 채점) 동의 n', '질문 2 (AI 감사) 동의 n']);
  G.items.forEach(function (it) {
    var m = it.m, two = it.votes.filter(function (v) { return v.two; });
    var aq = it.ac ? it.votes.filter(function (v) { return v.aAgree !== null; }) : two;   // AI 감사 확인: 확인 질문 = AI 감사 의견
    o.add([it.id, it.partLabel, m.combo ? '조합 ' + m.combo : 'Phase 1', m.question, m.element, GC_MARK_KO[m.audit_mark] || m.audit_mark,
      m.audit_category, GC_VERDICT_KO[it.rater] || it.rater, GC_VERDICT_KO[it.final] || it.final, it.n, it.agreeN,
      it.cnt.met, it.cnt.deducted, it.cnt.not_applicable, GC_VERDICT_KO[it.adj] || it.adj, it.status, it.changed ? '변경' : '', it.model,
      two.length ? two.filter(function (v) { return v.rAgree === true; }).length : '', aq.length ? aq.filter(function (v) { return v.aAgree === true; }).length : '']);
  });
  o.gap();
  o.head(['상태', '전체'].concat(G.partKeys.map(function (pk) { return pk.label; })).concat(['✗', '△', '✓', '그중 AI 최종과 다른 확정']));
  var statusRow = function (label, arr) {
    var c = function (f) { return arr.filter(f).length; };
    o.add([label, arr.length].concat(G.partKeys.map(function (pk) { return c(function (it) { return it.partKey === pk.key; }); }))
      .concat(GC_MARKS.map(function (k) { return c(function (it) { return it.m.audit_mark === k; }); }))
      .concat([c(function (it) { return it.changed; })]));
  };
  GC_STATUS_ORDER.forEach(function (st) { statusRow(st, G.items.filter(function (it) { return it.status === st; })); });
  statusRow('합계', G.items);
  o.note('자세한 집계와 전문의 의견은 GC_Adjudication 시트에 있습니다.');
  o.gap();
}

// [4] AI 판정과 전문의의 일치
function gc_s4_(o, G) {
  o.title('[4] AI 판정과 전문의 판정의 일치 — 단위: 전문의 × 판정 (최신 1건)');
  o.head(['구분', '수준', '판정 n', 'AI 최종 동의 n', 'AI 최종 동의율', '95% CI 하한', '95% CI 상한',
    'AI Rater 원판정 동의 n', 'AI Rater 동의율', '95% CI 하한', '95% CI 상한']);
  var row = function (label, level, arr) {
    var n = arr.length;
    var a = arr.filter(function (v) { return v.v === v.item.final; }).length;
    var r = arr.filter(function (v) { return v.v === v.item.rater; }).length;
    var ca = sm_wilson_(a, n), cr = sm_wilson_(r, n);
    o.add([label, level, n, a, n ? r3_(a / n) : '', r3_(ca[0]), r3_(ca[1]), r, n ? r3_(r / n) : '', r3_(cr[0]), r3_(cr[1])]);
  };
  // AI 감사 확인 Part(세트 v7~)의 판정은 표본(고른 조합의 이의 · ✓)이 달라 [7-2]–[7-6] 에서 따로 본다 ([4-3] · [4-4]–[4-7] · [4-12] 도 뺌)
  var V = G.counted.filter(function (v) { return !v.item.ac; }), I = G.items.filter(function (it) { return !it.ac; });
  row('전체', '', V);
  GC_MARKS.forEach(function (k) { row('감사 표시', GC_MARK_KO[k], V.filter(function (v) { return v.item.m.audit_mark === k; })); });
  sm_uniq_(I.map(function (it) { return it.model; })).forEach(function (md) {
    row('모델 (CDSS)', md || '(없음)', V.filter(function (v) { return v.item.model === md; }));
  });
  sm_uniq_(I.map(function (it) { return it.m.audit_category || '(없음)'; })).sort().forEach(function (c) {
    row('감사 분류', c, V.filter(function (v) { return (v.item.m.audit_category || '(없음)') === c; }));
  });
  G.partKeys.filter(function (pk) { return I.some(function (it) { return it.partKey === pk.key; }); }).forEach(function (pk) {
    row('Part', G.multi ? pk.set + ' · ' + pk.part : pk.part, V.filter(function (v) { return v.item.partKey === pk.key; }));
  });
  if (V.some(function (v) { return v.lang !== 'ko'; })) {
    sm_orderKeys_(sm_uniq_(V.map(function (v) { return v.lang; })), ['ko', 'en']).forEach(function (l) {
      row('화면 언어 (UiLang)', l, V.filter(function (v) { return v.lang === l; }));
    });
  }
  o.note('△·✓ 판정은 AI 감사가 판정을 바꾸지 않았으므로 AI 최종 = AI Rater 원판정입니다. ✗ 판정에서 두 동의율의 차이가 AI 감사의 수정이 전문의 판단과 맞는 정도를 보여 줍니다. 질문별(AI 채점 · AI 감사) 동의율은 [4-4].');
  if (I.length < G.items.length) o.note('AI 감사 확인 Part(세트 v7~)의 판정은 [4] · [4-2]–[4-7] · [4-12] 에 넣지 않습니다 — 표본(고른 조합의 이의 · ✓ 판정)이 달라 [7-2]–[7-6] 에서 따로 봅니다.');
  o.gap();
  o.sub('[4-2] 판정(문항) 단위 — 확정·잠정 판정 중 AI 최종 / AI Rater 원판정과 같은 비율');
  o.head(['구분', '확정·잠정 판정 수', 'AI 최종과 같음', '비율', '95% CI 하한', '95% CI 상한', 'AI Rater 원판정과 같음', '비율']);
  var irow = function (label, arr) {
    var d = arr.filter(function (it) { return it.decided; });
    var a = d.filter(function (it) { return it.adj === it.final; }).length, r = d.filter(function (it) { return it.adj === it.rater; }).length;
    var ci = sm_wilson_(a, d.length);
    o.add([label, d.length, a, d.length ? r3_(a / d.length) : '', r3_(ci[0]), r3_(ci[1]), r, d.length ? r3_(r / d.length) : '']);
  };
  irow('전체', I);
  GC_MARKS.forEach(function (k) { irow(GC_MARK_KO[k], I.filter(function (it) { return it.m.audit_mark === k; })); });
  o.gap();
  gc_s4AiFreq_(o, G);
}

// [4-3] AI 사용 빈도별 AI 최종 판정 동의율 (자동화 편향 탐색) — [4] 와 같은 판정 집합 (테스트·파일럿 제외, 전문의 × 판정 최신 1건)
function gc_s4AiFreq_(o, G) {
  o.sub('[4-3] AI 사용 빈도별 AI 최종 판정 동의율 — 단위: 전문의 × 판정 (최신 1건), 사용 빈도는 전문의의 첫 응답');
  o.head(['AI 사용 빈도 (ai_freq)', '코드', '전문의 n', '판정 n', 'AI 최종 동의 n', 'AI 최종 동의율', '95% CI 하한', '95% CI 상한']);
  var V = G.counted.filter(function (v) { return !v.item.ac; });   // AI 감사 확인 Part(세트 v7~)는 [7-x]
  var row = function (label, code, arr) {
    var n = arr.length, a = arr.filter(function (v) { return v.v === v.item.final; }).length;
    var ph = sm_uniq_(arr.map(function (v) { return v.ev.ident; })).length;
    var ci = sm_wilson_(a, n);
    o.add([label, code, ph, n, a, n ? r3_(a / n) : '', r3_(ci[0]), r3_(ci[1])]);
  };
  var freqOf = function (v) { return gc_aiFreq_(v.ev); };
  GC_OPT.ai_freq.forEach(function (lab, i) { row(lab, i + 1, V.filter(function (v) { return freqOf(v) === lab; })); });
  var other = V.filter(function (v) { return GC_OPT.ai_freq.indexOf(freqOf(v)) < 0; });
  if (other.length) row('(미응답·기타)', '', other);
  row('전체', '', V);
  o.note('전문의 n = 그 수준에서 판정을 1건 이상 한 전문의 수(판정 0건이면 0). 판정은 전문의 안에서 묶여 있어(군집) Wilson CI 는 실제보다 좁을 수 있으므로, 전문의 수가 적을 때는 경향만 봅니다.');
  o.gap();
}

// [4-4]–[4-7] AI 채점 · AI 감사 성능 (두 질문 문항) — 모델(CDSS 답변)별. 단위: 전문의 × 판정 (최신 1건)
function gc_s9_(o, G) {
  // AI 감사 확인 Part(세트 v7~)의 판정은 [4-4]–[4-7] 에서 뺀다 (사이트 v7.1~ 의 행은 두 질문 문항이지만 표본이 다름) → [7-2]–[7-6]
  var V = G.counted.filter(function (v) { return !v.item.ac; }), V2 = V.filter(function (v) { return v.two; });
  var models = sm_uniq_(G.items.filter(function (it) { return !it.ac; }).map(function (it) { return it.model; }));
  var groups = models.map(function (md) { return [md || '(없음)', function (v) { return v.item.model === md; }]; });
  if (models.length > 1) groups.push(['전체', function () { return true; }]);
  var pct = function (x, n) { return n ? r3_(x / n) : ''; };
  var ci = function (x, n) { var c = sm_wilson_(x, n); return [r3_(c[0]), r3_(c[1])]; };

  o.title('[4-4] AI 채점 · AI 감사에 대한 전문의 동의 — 질문 1 · 질문 2 (두 질문 문항), 모델별 · 감사 표시별');
  o.head(['모델', '감사 표시', '판정 n', '질문 1 동의 n (AI 채점 판정·근거)', '동의율', '95% CI 하한', '95% CI 상한',
    'AI 채점 판정 동의 n (판정만)', '비율', '질문 2 동의 n (AI 감사 의견)', '동의율', '95% CI 하한', '95% CI 상한', 'AI 최종 판정 동의 n', '비율']);
  var row = function (g, label, arr) {
    var n = arr.length, r = arr.filter(function (v) { return v.rAgree === true; }).length;
    var rv = arr.filter(function (v) { return v.v === v.item.rater; }).length;
    var a = arr.filter(function (v) { return v.aAgree === true; }).length, f = arr.filter(function (v) { return v.v === v.item.final; }).length;
    o.add([g, label, n, r, pct(r, n)].concat(ci(r, n)).concat([rv, pct(rv, n), a, pct(a, n)]).concat(ci(a, n)).concat([f, pct(f, n)]));
  };
  groups.forEach(function (g) {
    var arr = V2.filter(g[1]);
    row(g[0], '전체', arr);
    GC_MARKS.forEach(function (k) { row(g[0], GC_MARK_KO[k], arr.filter(function (v) { return v.item.m.audit_mark === k; })); });
  });
  o.note('질문 1 동의 = AI 채점의 판정과 근거(판정 사유·인용) 모두에 동의. "AI 채점 판정 동의" = 판정만 비교(동의 또는 "판정은 맞고 근거만 문제") = AgreeWithRater. ' +
    '질문 2 동의 = AI 감사의 의견(✓ 문제 없음 / △ 미세한 오류 / ✗ 판정 보정)에 동의. AI 최종 판정 동의 = 전문의 판정(질문 1)이 감사 반영 후 판정과 같음 = Agree.');
  o.note('판정 집합은 세트가 감사 표시별로 골라 낸 판정(✓ 는 위험 요인 중심)이므로 비율은 이 판정 집합에 대한 값이며 전체 판정의 성능 추정치가 아닙니다. ' +
    '전문의가 여러 명이면 판정은 전문의 안에서 묶여 있어(군집) Wilson CI 가 실제보다 좁을 수 있습니다.');
  o.gap();

  o.sub('[4-5] AI 감사가 AI 채점의 판정 오류를 잡았는가 — 기준 = 전문의 판정 (PhysVerdict; 모든 문항의 행)');
  o.head(['모델', '판정 n', 'AI 채점 판정 ≠ 전문의 n', '그중 ✗ 로 바로잡음 (보정 = 전문의)', '그중 ✗ 였지만 보정 판정도 다름', '그중 △ (판정 유지)',
    '그중 ✓ (놓침)', '✓ 판정 n', '✓ 중 AI 채점 판정 ≠ 전문의 n', '비율 (✓ 놓침률)', '95% CI 하한', '95% CI 상한',
    '✗ 판정 n', '✗ 중 보정 = 전문의 n', '비율 (보정 정확도)', '95% CI 하한', '95% CI 상한']);
  groups.forEach(function (g) {
    var arr = V.filter(g[1]);
    var wrong = arr.filter(function (v) { return v.v !== v.item.rater; });
    var fixed = wrong.filter(function (v) { return v.item.kind === 'major' && v.item.final === v.v; }).length;
    var other = wrong.filter(function (v) { return v.item.kind === 'major' && v.item.final !== v.v; }).length;
    var kept = wrong.filter(function (v) { return v.item.kind === 'minor'; }).length;
    var missed = wrong.filter(function (v) { return v.item.kind === 'ok'; }).length;
    var okA = arr.filter(function (v) { return v.item.kind === 'ok'; }), okW = okA.filter(function (v) { return v.v !== v.item.rater; }).length;
    var mjA = arr.filter(function (v) { return v.item.kind === 'major'; }), mjR = mjA.filter(function (v) { return v.v === v.item.final; }).length;
    o.add([g[0], arr.length, wrong.length, fixed, other, kept, missed, okA.length, okW, pct(okW, okA.length)].concat(ci(okW, okA.length))
      .concat([mjA.length, mjR, pct(mjR, mjA.length)]).concat(ci(mjR, mjA.length)));
  });
  o.note('✓ 놓침률 = AI 감사가 "문제 없음"으로 본 판정 중 전문의 판정이 AI 채점 판정과 다른 비율. 0건이어도 95% CI 상한(Wilson; n 이 작으면 약 3/n 보다 큼)을 함께 보고합니다. ' +
    '✗ 는 감사가 판정을 바꾼 판정만(AuditKind = major), △ 는 판정을 유지한 감사(✗ 인데 판정을 바꾸지 않은 경우 포함).');
  o.gap();

  o.sub('[4-6] 동의하지 않은 이유 — 두 질문 문항 (여러 개 선택; 비율의 분모 = 그 구분의 비동의 판정 수)');
  o.head(['질문', '구분', '이유', 'code', 'n', '비율', '분모']);
  groups.forEach(function (g) {
    var dis = V2.filter(g[1]).filter(function (v) { return v.rAgree === false; });
    GC_REASONS.rater.forEach(function (x) {
      var n = dis.filter(function (v) { return v.rCodes.indexOf(x[0]) >= 0; }).length;
      o.add(['질문 1 · AI 채점', '모델 ' + g[0], x[1], x[0], n, pct(n, dis.length), dis.length]);
    });
  });
  ['ok', 'minor', 'major'].forEach(function (k) {
    groups.forEach(function (g) {
      var dis = V2.filter(g[1]).filter(function (v) { return v.item.kind === k && v.aAgree === false; });
      GC_REASONS.audit[k].forEach(function (x) {
        var n = dis.filter(function (v) { return v.aCodes.indexOf(x[0]) >= 0; }).length;
        o.add(['질문 2 · AI 감사', GC_KIND_KO[k] + ' · 모델 ' + g[0], x[1], x[0], n, pct(n, dis.length), dis.length]);
      });
    });
  });
  o.note('"기타" 내용 원문은 GC_Judgments.RaterOther · AuditOther 와 GC_Adjudication.Comments.');
  o.gap();

  o.sub('[4-7] AI 감사 의견을 본 뒤 질문 1을 바꾼 판정 · 질문 1과 2가 맞지 않는다는 알림');
  o.head(['모델', '두 질문 판정 n', '감사 전 답이 기록된 n', '감사 의견을 본 뒤 질문 1을 바꿈 n', '비율', '그중 판정을 AI 최종 쪽으로 바꿈 n',
    '확인 알림이 뜬 채 제출 n (ConsistencyNote)', '  판정 다름 (verdict)', '  ✓ 인데 질문 1 비동의 (basis)']);
  groups.forEach(function (g) {
    var arr = V2.filter(g[1]), pre = arr.filter(function (v) { return v.indepAgree !== null; });
    var ch = pre.filter(function (v) { return v.indepAgree !== v.rAgree || (v.indepV !== '' && v.indepV !== v.v); });
    var toward = ch.filter(function (v) { return v.indepV !== v.item.final && v.v === v.item.final; }).length;
    var nv = arr.filter(function (v) { return v.note === 'verdict'; }).length, nb = arr.filter(function (v) { return v.note === 'basis'; }).length;
    o.add([g[0], arr.length, pre.length, ch.length, pct(ch.length, pre.length), toward, nv + nb, nv, nb]);
  });
  o.note('감사 전 답 = 첫 번째 AI 감사 의견이 열리던 순간의 질문 1 답(감사가 하나이거나 AuditOrder 1-2 → PreAuditRaterAgree · PreAuditPhysVerdict, ' +
    'AuditOrder 2-1 → PreAudit2RaterAgree · PreAudit2PhysVerdict). 바꾼 비율이 높으면 감사 의견이 전문의 판단에 영향을 준 것입니다(앵커링 확인용). AI 최종 = 감사 1 반영 판정. ' +
    '확인 알림 = 질문 2 에 동의했지만 질문 1 의 판정이 감사 반영 판정과 다르거나(verdict), ✓ 인데 질문 1 에 비동의한 경우(basis) — 화면은 막지 않고 다시 확인하도록 알립니다.');
  o.gap();
}

// [4-8]–[4-11] AI 감사 2 (세트 v4~: 감사가 둘인 판정만) · [4-12] 층화 표본 가중 추정
function gc_s9b_(o, G) {
  if (!G.items.some(function (it) { return it.two2; })) {   // 감사 2 가 있는 세트가 없음
    // 감사가 하나인 층화 표본 세트(v6 본평가 Part A · B, 백엔드 v8~)도 [4-12] 가중 추정은 낸다 (감사 2 열은 빈칸)
    var W1 = G.counted.filter(function (v) { return v.item.weight !== '' && !v.item.ac; });   // AI 감사 확인 판정의 가중 추정은 [7-2]–[7-4]
    if (W1.length) gc_s9w_(o, W1);
    return;
  }
  // 질문 3 의 답이 기록된 행만 (백엔드 v6 이전에 저장된 세트 v4 행은 질문 3 이 GC_Raw 에만 있음 → 이 표에서 빼고 수를 알림)
  var V = G.counted.filter(function (v) { return v.item.two2 && v.two && v.a2Agree !== null; });
  var noQ3 = G.counted.filter(function (v) { return v.item.two2 && v.two && v.a2Agree === null; }).length;
  var models = sm_uniq_(G.items.filter(function (it) { return it.two2; }).map(function (it) { return it.model; }));
  var groups = models.map(function (md) { return [md || '(없음)', function (v) { return v.item.model === md; }]; });
  if (models.length > 1) groups.push(['전체', function () { return true; }]);
  var pct = function (x, n) { return n ? r3_(x / n) : ''; };
  var ci = function (x, n) { var c = sm_wilson_(x, n); return [r3_(c[0]), r3_(c[1])]; };

  o.title('[4-8] AI 감사 1 · AI 감사 2 에 대한 전문의 동의 (감사가 둘인 판정; 감사 번호 = 보고서의 감사, 화면 순서와 무관), 모델별 · 감사 2 표시별');
  o.head(['모델', '감사 2 표시', '판정 n', 'AI 감사 1 동의 n', '동의율', '95% CI 하한', '95% CI 상한',
    'AI 감사 2 동의 n', '동의율', '95% CI 하한', '95% CI 상한', '감사 2 반영 판정 = 전문의 n', '비율', '두 감사의 표시가 같음 n']);
  var row = function (g, label, arr) {
    var n = arr.length, a1 = arr.filter(function (v) { return v.aAgree === true; }).length;
    var a2 = arr.filter(function (v) { return v.a2Agree === true; }).length, f2 = arr.filter(function (v) { return v.v === v.item.final2; }).length;
    var same = arr.filter(function (v) { return v.item.m.audit_mark === v.item.mark2; }).length;
    o.add([g, label, n, a1, pct(a1, n)].concat(ci(a1, n)).concat([a2, pct(a2, n)]).concat(ci(a2, n)).concat([f2, pct(f2, n), same]));
  };
  groups.forEach(function (g) {
    var arr = V.filter(g[1]);
    row(g[0], '전체', arr);
    GC_MARKS.forEach(function (k) { row(g[0], GC_MARK_KO[k], arr.filter(function (v) { return v.item.mark2 === k; })); });
  });
  o.note('감사가 둘인 세트: AI 감사 1·2 = 보고서의 감사 1·2 (Audit* · Audit2* 열). 세트 v4 는 늘 감사 1 이 먼저(질문 2) 보였고, 세트 v5~ 는 판정마다 ' +
    '어느 감사가 먼저 보일지 균형 있게 바뀝니다(AuditOrder; 순서 효과는 [4-13]). 감사 2 반영 판정 = AIFinal2 (✗ 면 감사 2 의 보정 판정, 아니면 AI 채점 판정). ' +
    'Agree·AIFinal·ConcordanceScore 는 감사 1 기준입니다(이전 세트와 같은 뜻); 감사 2 기준 값은 AgreeWithAIFinal2 · GC_Concordance.Met_AI2 · Score_AI2.');
  if (noQ3) o.note('AI 감사 2 에 대한 답이 시트에 없는 판정 ' + noQ3 + '건은 [4-8]–[4-11], [4-13] 에서 뺐습니다(백엔드 v6 를 붙여 넣기 전에 저장된 행 — 답 원문은 GC_Raw.Payload 의 audit2_agree · audit2_reasons). 판정(PhysVerdict)은 다른 표에 그대로 셉니다.');
  o.gap();

  o.sub('[4-9] 두 AI 감사가 AI 채점의 판정 오류를 잡았는가 — 기준 = 전문의 판정 (PhysVerdict)');
  o.head(['모델', '판정 n', 'AI 채점 판정 ≠ 전문의 n', '감사 1 ✗ 로 바로잡음', '감사 2 ✗ 로 바로잡음', '둘 다 바로잡음', '둘 다 ✓ (놓침)',
    '감사 1 ✓ 판정 n', '그중 오류 n', '감사 2 ✓ 판정 n', '그중 오류 n', '둘 다 ✓ 판정 n', '그중 오류 n', '비율', '95% CI 하한', '95% CI 상한']);
  groups.forEach(function (g) {
    var arr = V.filter(g[1]), wrong = arr.filter(function (v) { return v.v !== v.item.rater; });
    var f1 = function (v) { return v.item.kind === 'major' && v.item.final === v.v; }, f2 = function (v) { return v.item.kind2 === 'major' && v.item.final2 === v.v; };
    var ok1 = arr.filter(function (v) { return v.item.kind === 'ok'; }), ok2 = arr.filter(function (v) { return v.item.kind2 === 'ok'; });
    var okB = arr.filter(function (v) { return v.item.kind === 'ok' && v.item.kind2 === 'ok'; });
    var err = function (list) { return list.filter(function (v) { return v.v !== v.item.rater; }).length; };
    var eB = err(okB);
    o.add([g[0], arr.length, wrong.length, wrong.filter(f1).length, wrong.filter(f2).length, wrong.filter(function (v) { return f1(v) && f2(v); }).length,
      wrong.filter(function (v) { return v.item.kind === 'ok' && v.item.kind2 === 'ok'; }).length,
      ok1.length, err(ok1), ok2.length, err(ok2), okB.length, eB, pct(eB, okB.length)].concat(ci(eB, okB.length)));
  });
  o.note('"둘 다 ✓ 중 오류" = 두 감사가 모두 문제 없다고 본 판정에서 전문의 판정이 AI 채점 판정과 다른 비율 — AI 감사가 표시하지 않은 판정을 AI 판정 그대로 쓰는 방식(END hitl_acceptable)의 위험 추정에 씁니다. ' +
    '아래 [4-12] 의 가중 추정이 세트 전체(자격 판정) 기준이고, 이 표는 고른 판정 기준입니다.');
  o.gap();

  o.sub('[4-10] AI 감사 2 에 동의하지 않은 이유 (여러 개 선택; 비율의 분모 = 그 구분의 비동의 판정 수)');
  o.head(['질문', '구분', '이유', 'code', 'n', '비율', '분모']);
  ['ok', 'minor', 'major'].forEach(function (k) {
    groups.forEach(function (g) {
      var dis = V.filter(g[1]).filter(function (v) { return v.item.kind2 === k && v.a2Agree === false; });
      GC_REASONS.audit[k].forEach(function (x) {
        var n = dis.filter(function (v) { return v.a2Codes.indexOf(x[0]) >= 0; }).length;
        o.add(['AI 감사 2', GC_KIND_KO[k] + ' · 모델 ' + g[0], x[1], x[0], n, pct(n, dis.length), dis.length]);
      });
    });
  });
  o.note('"기타" 내용 원문은 GC_Judgments.Audit2Other 와 GC_Adjudication.Comments ([감사 2 기타]).');
  o.gap();

  o.sub('[4-11] 두 번째로 보인 AI 감사 의견을 본 뒤 질문 1 · 먼저 본 감사에 대한 답을 바꾼 판정 · AI 감사 2 의 확인 알림');
  o.head(['모델', '판정 n', '두 번째 감사 전 답이 기록된 n', '질문 1 을 바꿈 n', '비율', '먼저 본 감사에 대한 답을 바꿈 n', '비율', '감사 2 확인 알림이 뜬 채 제출 n (ConsistencyNote2)',
    '  판정 다름 (verdict)', '  ✓ 인데 질문 1 비동의 (basis)']);
  // 두 번째로 보인 감사가 열리던 순간의 답: 1-2 → 감사 2 가 열릴 때(PreAudit2*), 2-1 → 감사 1 이 열릴 때(PreAudit* · PreAuditAudit2Agree)
  var second = function (v) {
    return v.order === '2-1' ? { r: v.preAgree, pv: v.preV, a: v.preA2, af: v.a2Agree } : { r: v.pre2Agree, pv: v.pre2V, a: v.pre2A, af: v.aAgree };
  };
  groups.forEach(function (g) {
    var arr = V.filter(g[1]), pre = arr.filter(function (v) { return second(v).r !== null; });
    var c1 = pre.filter(function (v) { var x = second(v); return x.r !== v.rAgree || (x.pv !== '' && x.pv !== v.v); }).length;
    var c2 = pre.filter(function (v) { var x = second(v); return x.a !== null && x.a !== x.af; }).length;
    var nv = arr.filter(function (v) { return v.note2 === 'verdict'; }).length, nb = arr.filter(function (v) { return v.note2 === 'basis'; }).length;
    o.add([g[0], arr.length, pre.length, c1, pct(c1, pre.length), c2, pct(c2, pre.length), nv + nb, nv, nb]);
  });
  o.note('두 번째 감사 전 답 = 두 번째로 보인 AI 감사 의견이 열리던 순간의 질문 1 답과 먼저 본 감사에 대한 답 (AuditOrder 1-2 → PreAudit2RaterAgree · ' +
    'PreAudit2PhysVerdict · PreAudit2AuditAgree, 2-1 → PreAuditRaterAgree · PreAuditPhysVerdict · PreAuditAudit2Agree). 뒤에 본 감사 의견이 앞의 판단을 바꿨는지(앵커링) 확인용입니다.');
  o.gap();

  // [4-12] 층화 표본 가중 추정 (판정마다 가중치 N/n = 그 답변·층의 자격 판정 수 ÷ 고른 수)
  var W = G.counted.filter(function (v) { return v.item.weight !== '' && !v.item.ac; });
  if (W.length) gc_s9w_(o, W);
  // [4-13] 감사 제시 순서 효과: 같은 감사가 먼저 / 나중에 보였을 때의 동의율 (세트 v5~: AuditOrder 가 1-2 와 2-1 로 섞인 판정)
  var VO = V.filter(function (v) { return v.order === '1-2' || v.order === '2-1'; });
  if (VO.some(function (v) { return v.order === '2-1'; })) {
    o.sub('[4-13] 감사 제시 순서 효과 — 같은 AI 감사가 먼저 / 나중에 보였을 때 전문의 동의율 (AuditOrder 가 있는 판정, 전문의 × 판정)');
    o.head(['감사', '먼저 보임 n', '동의 n', '동의율', '95% CI 하한', '95% CI 상한', '나중에 보임 n', '동의 n', '동의율', '95% CI 하한', '95% CI 상한',
      '차이 (먼저 − 나중)']);
    var ordRow = function (label, firstArr, laterArr, key) {
      var a = firstArr.filter(function (v) { return v[key] === true; }).length, b = laterArr.filter(function (v) { return v[key] === true; }).length;
      var pa = pct(a, firstArr.length), pb = pct(b, laterArr.length);
      o.add([label, firstArr.length, a, pa].concat(ci(a, firstArr.length)).concat([laterArr.length, b, pb]).concat(ci(b, laterArr.length))
        .concat([pa !== '' && pb !== '' ? r3_(pa - pb) : '']));
    };
    var o12 = VO.filter(function (v) { return v.order === '1-2'; }), o21 = VO.filter(function (v) { return v.order === '2-1'; });
    ordRow('AI 감사 1', o12, o21, 'aAgree');
    ordRow('AI 감사 2', o21, o12, 'a2Agree');
    // 두 감사를 합친 위치 효과: 먼저 보인 감사 / 나중에 보인 감사에 대한 동의 (판정마다 둘 다 있음)
    var firstAgree = VO.filter(function (v) { return (v.order === '1-2' ? v.aAgree : v.a2Agree) === true; }).length;
    var laterAgree = VO.filter(function (v) { return (v.order === '1-2' ? v.a2Agree : v.aAgree) === true; }).length;
    var pf = pct(firstAgree, VO.length), pl = pct(laterAgree, VO.length);
    o.add(['두 감사 합침 (위치만)', VO.length, firstAgree, pf].concat(ci(firstAgree, VO.length)).concat([VO.length, laterAgree, pl]).concat(ci(laterAgree, VO.length))
      .concat([pf !== '' && pl !== '' ? r3_(pf - pl) : '']));
    o.note('세트 v5~ 는 판정마다 어느 감사가 먼저 보일지(AuditOrder)를 세션의 감사 순서 패턴(GC_Sessions.AuditPattern)으로 정합니다: 한 세션 안에서 층·답변·Part 마다 ' +
      '두 감사가 반씩 먼저 보이고, 패턴 0/1 의 세션을 같은 수로 배정해 판정마다 두 순서가 같은 횟수로 보입니다. 감사 간 비교(감사 1 대 감사 2)는 순서와 독립이지만, ' +
      '먼저 본 의견을 더 따르는 경향(위치 효과)이 있으면 위 차이로 나타납니다. 모델별·층별 분석에는 순서를 공변량으로 넣으세요(예: 전문의 무작위효과 로지스틱 회귀). CI = Wilson, 전문의 군집 미보정.');
    o.gap();
  }
}

// [4-12] 층화 표본 가중 추정 — gc_s9b_ 에서 호출 (W = 가중치가 있는 전문의 × 판정)
function gc_s9w_(o, W) {
  o.sub('[4-12] 층화 무작위 표본의 가중 추정 — 자격 판정 모집단 기준 (가중치 = N/n, 전문의 × 판정 단위)');
  o.head(['모델', '판정 n (전문의 × 판정)', '가중치 합', '전문의 판정 = AI 채점 판정 (가중 비율)', '= 감사 1 반영 판정 (가중)', '= 감사 2 반영 판정 (가중)',
    '질문 1 동의 (가중)', 'AI 감사 1 동의 (가중)', 'AI 감사 2 동의 (가중)']);
  var wgroups = sm_uniq_(W.map(function (v) { return v.item.model; })).map(function (md) { return [md || '(없음)', function (v) { return v.item.model === md; }]; });
  if (wgroups.length > 1) wgroups.push(['전체', function () { return true; }]);
  wgroups.forEach(function (g) {
    var arr = W.filter(g[1]), sw = arr.reduce(function (a, v) { return a + v.item.weight; }, 0);
    var wr = function (f) { var x = arr.filter(f).reduce(function (a, v) { return a + v.item.weight; }, 0); return sw ? r3_(x / sw) : ''; };
    var w2 = arr.filter(function (v) { return v.item.two2; });
    var sw2 = w2.reduce(function (a, v) { return a + v.item.weight; }, 0);
    var wr2 = function (f) { var x = w2.filter(f).reduce(function (a, v) { return a + v.item.weight; }, 0); return sw2 ? r3_(x / sw2) : ''; };
    // 질문 1 · 감사 1 · 감사 2 동의: 그 질문의 답이 기록된 행만 분모로 (이전 문항 행·v6 이전 행 제외)
    var wq = function (key) {
      var d = arr.filter(function (v) { return v[key] !== null; });
      var den = d.reduce(function (a, v) { return a + v.item.weight; }, 0);
      var num = d.filter(function (v) { return v[key] === true; }).reduce(function (a, v) { return a + v.item.weight; }, 0);
      return den ? r3_(num / den) : '';
    };
    o.add([g[0], arr.length, sm_round_(sw, 2), wr(function (v) { return v.v === v.item.rater; }), wr(function (v) { return v.v === v.item.final; }),
      wr2(function (v) { return v.v === v.item.final2; }), wq('rAgree'), wq('aAgree'), wq('a2Agree')]);
  });
  o.note('모집단 = 세트의 선정 규칙(cases/sets/<세트>.json gc.sampling.eligible)을 만족한 판정 전체이며, 그 밖의 판정(예: reference 가 없는 판정)에는 일반화되지 않습니다. ' +
    '같은 답변·층의 판정을 여러 전문의가 보면 가중치가 전문의 수만큼 반복됩니다(비율에는 영향 없음). CI 는 층화·군집(전문의)을 고려한 방법(예: 부트스트랩)으로 따로 계산하세요.');
  o.gap();
}

/** 문항 하나의 쌍 일치율 P_i = Σ n_j(n_j − 1) / (n(n − 1)) */
function gc_pairAgree_(it) {
  if (it.n < 2) return NaN;
  var s = 0;
  GC_VERDICTS.forEach(function (k) { s += it.cnt[k] * (it.cnt[k] - 1); });
  return s / (it.n * (it.n - 1));
}

/** Fleiss κ: 모든 문항의 검증자 수가 같고 2 이상일 때만 */
function gc_fleiss_(items) {
  if (!items.length) return { k: NaN, why: '문항 없음' };
  var n = items[0].n;
  if (n < 2 || items.some(function (it) { return it.n !== n; })) return { k: NaN, why: '문항마다 검증자 수가 달라 계산하지 않음' };
  var P = mean_(items.map(gc_pairAgree_));
  var tot = items.length * n, pe = 0;
  GC_VERDICTS.forEach(function (k) {
    var pj = items.reduce(function (a, it) { return a + it.cnt[k]; }, 0) / tot;
    pe += pj * pj;
  });
  if (pe >= 1) return { k: NaN, why: '모든 판정이 한 범주 — κ 정의되지 않음', P: P, pe: pe };
  return { k: (P - pe) / (1 - pe), why: '모든 문항 검증자 ' + n + '명', P: P, pe: pe };
}

// [5] 전문의 간 일치도
function gc_s5_(o, G) {
  o.title('[5] 전문의 간 일치도');
  o.head(['범위', '판정(문항) 수', '검증자 ≥ 2 문항 수', '문항별 검증자 수', '쌍 일치율 (평균)', '만장일치 문항 비율', 'Fleiss κ', 'κ 계산 조건']);
  var row = function (label, items) {
    var m = items.filter(function (it) { return it.n >= 2; });
    var pa = m.map(gc_pairAgree_);
    var ns = items.map(function (it) { return it.n; });
    var lo = ns.length ? Math.min.apply(null, ns) : 0, hi = ns.length ? Math.max.apply(null, ns) : 0;
    var fk = gc_fleiss_(items);
    o.add([label, items.length, m.length, lo === hi ? String(lo) : lo + '–' + hi, pa.length ? r3_(mean_(pa)) : '',
      m.length ? r3_(m.filter(function (it) { return gc_pairAgree_(it) === 1; }).length / m.length) : '', r3_(fk.k), fk.why]);
  };
  G.partKeys.forEach(function (pk) { row(pk.label, G.items.filter(function (it) { return it.partKey === pk.key; })); });
  row('전체', G.items);
  o.note('범주 = 충족 / 감점 / 채점 대상 아님. 쌍 일치율 = 같은 판정을 한 전문의 쌍의 비율(문항 평균, 검증자 ≥ 2 문항만).');
  o.gap();
}

// [6] 부합도 점수표
function gc_s6_(o, G) {
  o.title('[6] 가이드라인 부합도 점수 — AI Rater 원판정 → AI 감사 → 전문의 확정 반영');
  o.head(['답변 (UnitKey)', 'Part', '범위', '채점 판정 수 (AI)', '충족 (원판정)', '점수 (원판정)', '충족 (AI 감사 후)', '점수 (AI 감사 후)',
    '채점 판정 수 (확정 반영)', '충족 (확정 반영)', '점수 (확정 반영)', '변화 (확정 − AI 감사)', '검증 대상 판정', '확정·잠정', '대기·검토']);
  G.units.forEach(function (u) {
    var T = G.targets.filter(function (t) { return t.unit === u; });
    var scopes = [['Phase 1', function (t) { return /\|P1$/.test(t.key); }],
      ['Phase 2–5', function (t) { return /\|C\d+\|/.test(t.key); }]];
    sm_uniq_(T.map(function (t) { var m = /\|C(\d+)\|/.exec(t.key); return m ? m[1] : ''; }).filter(function (x) { return x; }))
      .sort().forEach(function (c) { scopes.push(['조합 ' + c + ' (Phase 2–5)', function (t) { return t.key.indexOf('|C' + c + '|') >= 0; }]); });
    scopes.forEach(function (sc) {
      var arr = T.filter(sc[1]);
      var sum = function (f) { return arr.reduce(function (a, t) { return a + t[f]; }, 0); };
      var n = sum('n'), nAdj = sum('nAdj'), sAi = gc_score_(sum('metAi'), n), sAdj = gc_score_(sum('metAdj'), nAdj);
      var fl = arr.reduce(function (a, t) { return a + t.items.length; }, 0), dec = sum('decided');
      o.add([G.multi ? u.set + ' · ' + u.key : u.key, u.partLabel, sc[0], n, sum('metRaw'), gc_score_(sum('metRaw'), n), sum('metAi'), sAi, nAdj, sum('metAdj'), sAdj,
        (sAi !== '' && sAdj !== '') ? sm_round_(sAdj - sAi, 4) : '', fl, dec, fl - dec]);
    });
  });
  o.note('TargetKey 별 값은 GC_Concordance 시트에 있습니다. TargetKey 와 ConcordanceScore 두 열을 CA 스프레드시트의 Concordance 시트에 붙여 넣으면 CA Summary [14] 에 의사 평정과 나란히 표시됩니다.');
  o.gap();
}

// [7] 소요 시간
function gc_s7_(o, G) {
  o.title('[7] 소요 시간 — 판정 1건 (테스트 외 세션의 모든 판정 행)');
  o.head(['지표', '대상', 'n', '중앙값', 'Q1', 'Q3', '최소', '최대']);
  var R = G.rows.filter(function (j) { return !!j.item; });
  var col = function (arr, k) { return arr.map(function (j) { return sm_num_(j.o[k]); }).filter(sm_fin_); };
  var groups = [['전체', R],
    [GC_MARK_KO.major, R.filter(function (j) { return j.item.m.audit_mark === 'major'; })],
    [GC_MARK_KO.minor, R.filter(function (j) { return j.item.m.audit_mark === 'minor'; })],
    [GC_MARK_KO.ok, R.filter(function (j) { return j.item.m.audit_mark === 'ok'; })],
    ['AI 최종에 동의', R.filter(function (j) { return j.v === j.item.final; })],
    ['AI 최종에 비동의', R.filter(function (j) { return j.v !== j.item.final; })]];
  [['판정 화면 표시 시간 (초, ItemSec)', 'ItemSec'], ['판정 화면 active 시간 (초, ActiveSec)', 'ActiveSec'],
    ['첫 결정까지 시간 (초, TTFDSec)', 'TTFDSec'], ['AI 감사 의견이 열릴 때까지 (초, AuditRevealSec — 두 질문 문항)', 'AuditRevealSec'],
    ['감사 의견이 열린 뒤 질문 2 첫 선택까지 (초, AuditTTFDSec)', 'AuditTTFDSec']].forEach(function (m) {
    groups.forEach(function (g) { o.add(sm_descRow_(m[0], g[0], col(g[1], m[1]), 1)); });
  });
  var done = G.pool.filter(function (s) { return s.status === 'completed' && s.row && !s.pilot; });
  o.add(sm_descRow_('세션 총 active 시간 (분)', '완료 세션', done.map(function (s) { return sm_num_(s.row.TotalActiveMin); }).filter(sm_fin_), 1));
  o.add(sm_descRow_('세션 시작~제출 경과 시간 (분)', '완료 세션', done.map(function (s) { return sm_num_(s.row.TotalWallMin); }).filter(sm_fin_), 1));
  var op = function (k) { var v = R.map(function (j) { return sm_bool_(j.o[k]); }).filter(function (b) { return b !== null; }); return v; };
  o.gap();
  o.head(['참고 자료를 연 비율', '판정 행 n', '연 n', '비율']);
  [['감점 기준 전문 (OpenedCriterion)', 'OpenedCriterion'], ['이 조합 전체 답변·처방 (OpenedFullAnswer)', 'OpenedFullAnswer'],
    ['채점표 적용 근거 (OpenedBasis)', 'OpenedBasis'], ['환자 정보 (OpenedPatient)', 'OpenedPatient']].forEach(function (x) {
    var v = op(x[1]), h = v.filter(function (b) { return b; }).length;
    o.add([x[0], v.length, h, v.length ? r3_(h / v.length) : '']);
  });
  o.gap();
}

// [8] 마지막 문항 · 의견
function gc_s8_(o, G) {
  o.title('[8] 마지막 문항 (END_ITEMS, 1 전혀 그렇지 않다 … 5 매우 그렇다) — 완료 세션 단위');
  o.head(['문항', '설명', '응답 세션 n', '1', '2', '3', '4', '5', '4점 이상 비율', '중앙값']);
  var S = G.pool.filter(function (s) { return s.status === 'completed' && s.row && !s.pilot; });
  var ids = [];
  G.S.cols.forEach(function (c) {
    var m = /^End_(.+?)(_code)?$/.exec(c);
    if (m && ids.indexOf(m[1]) < 0) ids.push(m[1]);
  });
  Object.keys(GC_CB_ITEMS).forEach(function (k) { if (GC_CB_ITEMS[k][0] === 'End_' && ids.indexOf(k) < 0) ids.push(k); });
  ids.forEach(function (id) {
    var v = S.map(function (s) { return sm_item_(s.row['End_' + id], s.row['End_' + id + '_code'], null).code; })
      .filter(function (c) { return c >= 1 && c <= 5; }).map(Math.round);
    var d = [1, 2, 3, 4, 5].map(function (x) { return v.filter(function (y) { return y === x; }).length; });
    o.add([id, sm_has_(GC_CB_ITEMS, id) ? GC_CB_ITEMS[id][1] : '', v.length].concat(d)
      .concat([v.length ? r3_((d[3] + d[4]) / v.length) : '', v.length ? r2_(median_(v)) : '']));
  });
  o.gap();
  o.head(['의견', '값', '해당 n', '분모']);
  var V1 = G.counted.filter(function (v) { return !v.two && !v.item.ac; }), V2 = G.counted.filter(function (v) { return v.two && !v.item.ac; });
  var dis = V1.filter(function (v) { return v.v !== v.item.final; });
  var cm = function (arr) { return arr.filter(function (v) { return v.comment !== ''; }).length; };
  if (V1.length) {
    o.add(['판정 의견을 남긴 비율 (이전 문항, 전체)', r3_(cm(V1) / V1.length), cm(V1), V1.length]);
    o.add(['판정 의견을 남긴 비율 (이전 문항, AI 최종에 비동의한 판정)', dis.length ? r3_(cm(dis) / dis.length) : '', cm(dis), dis.length]);
  }
  if (V2.length) {
    var rd = V2.filter(function (v) { return v.rAgree === false; }), ad = V2.filter(function (v) { return v.aAgree === false; });
    var oth = function (arr, k) { return arr.filter(function (v) { return v[k] !== ''; }).length; };
    o.add(['질문 1 비동의 중 "기타" 내용을 적은 비율', rd.length ? r3_(oth(rd, 'rOther') / rd.length) : '', oth(rd, 'rOther'), rd.length]);
    o.add(['질문 2 비동의 중 "기타" 내용을 적은 비율', ad.length ? r3_(oth(ad, 'aOther') / ad.length) : '', oth(ad, 'aOther'), ad.length]);
  }
  var oc = S.filter(function (s) { return sm_str_(s.row.OverallComment) !== ''; }).length;
  o.add(['전체 의견을 남긴 완료 세션 비율', S.length ? r3_(oc / S.length) : '', oc, S.length]);
  o.note('의견 원문: 판정 의견·"기타" 내용은 GC_Adjudication.Comments(가명 코드와 함께)와 GC_Judgments.Comment · RaterOther · AuditOther, 전체 의견은 GC_Sessions.OverallComment.');
  o.gap();
}

// ============================================================
// CODEBOOK (GC_Codebook: 시트 · 컬럼 · 설명 · 값/단위 · 시트에 있음)
// ============================================================
function gc_codebook_(G) {
  var rows = [['Sheet', 'Column', 'Description', 'Type / values', 'InSheet']];
  var defs = {};
  gcCbDefs_(function (k, desc, type) { defs[k] = [desc, type]; });
  var lists = gcCbLists_();
  var present = {};
  present[GC_SHEET.VISITS] = G.V; present[GC_SHEET.SESS] = G.S; present[GC_SHEET.JUDG] = G.J; present[GC_SHEET.RAW] = G.raw;
  present[GC_SHEET.PILOT] = G.P;
  present[GC_SHEET.CHOICES] = G.C;
  Object.keys(lists).forEach(function (sheet) {
    var t = present[sheet], actual = t ? t.cols : [];
    var seen = {};
    var emit = function (col, inSheet) {
      if (sm_has_(seen, col)) return;
      seen[col] = 1;
      var d = (sm_has_(defs, sheet + '.' + col) && defs[sheet + '.' + col]) || gcCbItem_(col) || (sm_has_(defs, col) && defs[col]) ||
        ['(설명 없음 — 이전 버전 또는 추가 컬럼)', ''];
      var where = t ? (inSheet ? 'Y' : (t.exists ? 'N' : '(시트 없음)')) : '(요약 실행 시 생성)';
      rows.push([sheet, col, d[0], d[1], where]);
    };
    lists[sheet].forEach(function (c) { emit(c, actual.indexOf(c) >= 0); });
    actual.forEach(function (c) { emit(c, true); });   // Eval_* · End_* 등 동적 컬럼
  });
  Object.keys(GC_CB_ITEMS).forEach(function (id) {
    var it = GC_CB_ITEMS[id];
    rows.push(['(문항 정의)', it[0] + id, it[1], it[2], '']);
    if (it[3]) rows.push(['(문항 정의)', it[0] + id + '_code', it[1] + ' — 코드', '정수 (선택지 순서, 1부터)', '']);
  });
  // GC_PilotSummary 의 표 (백엔드 v8~: GC_Pilot 에 행이 있을 때 buildGcSummary 가 만듦)
  GC_PILOT_SUM_CB.forEach(function (x) {
    rows.push([GC_SHEET.PILOT_SUM, x[0], x[1], '표 (요약)', G.pilotSummary ? 'Y' : '(GC_Pilot 에 판정이 생기면 요약 실행 시 생성)']);
  });
  // GC_Summary 의 [7-1]–[7-6] (백엔드 v9~: AI 감사 확인 세트를 읽었거나 조합 선택이 있을 때 buildGcSummary 가 만듦)
  GC_AC_SUM_CB.forEach(function (x) {
    rows.push([GC_SHEET.SUMMARY, x[0], x[1], '표 (요약)', G.acBlock ? 'Y' : '(AI 감사 확인 세트(v7~)가 활성이거나 조합 선택이 생기면 요약 실행 시 생성)']);
  });
  return rows;
}

function gcCbLists_() {
  var o = {};
  o[GC_SHEET.VISITS] = visitsHeaders_();
  o[GC_SHEET.SESS] = gcSessHeaders_();
  o[GC_SHEET.JUDG] = gcJudgHeaders_();
  o[GC_SHEET.PILOT] = gcPilotHeaders_();
  o[GC_SHEET.CHOICES] = gcChoiceHeaders_();
  o[GC_SHEET.RAW] = rawHeaders_();
  o[GC_SHEET.ADJ] = GC_ADJ_COLS.slice();
  o[GC_SHEET.CONC] = GC_CONC_COLS.slice();
  return o;
}

/** GC 시트의 Eval_/End_ 동적 컬럼 설명 */
function gcCbItem_(col) {
  var m = /^(Eval|End)_(.+?)(_code)?$/.exec(col);
  if (!m) return null;
  var it = sm_has_(GC_CB_ITEMS, m[2]) ? GC_CB_ITEMS[m[2]] : null;
  var label = it ? it[1] : (m[1] === 'Eval' ? '전문의 정보 항목 ' : '세션 종료 문항 ') + m[2];
  return m[3] ? [label + ' — 코드', '정수 (선택지 순서, 1부터)'] : [label, it ? it[2] : '문자열 (선택지 라벨)'];
}

function gcCbDefs_(a) {
  var S = function (k, desc, type) { a(GC_SHEET.SESS + '.' + k, desc, type); };
  var J = function (k, desc, type) { a(GC_SHEET.JUDG + '.' + k, desc, type); };
  var A = function (k, desc, type) { a(GC_SHEET.ADJ + '.' + k, desc, type); };
  var C = function (k, desc, type) { a(GC_SHEET.CONC + '.' + k, desc, type); };
  var V = '충족 met / 감점 deducted / 채점 대상 아님 not_applicable (세트 v4~ 화면: met = 감점 기준 Not met (0), deducted = 감점 기준 Met (−1))';
  // 여러 시트 공통
  a('ServerUpdatedAt', '서버가 행을 마지막으로 갱신한 시각', '날짜시간');
  a('IsTest', '시험 응답 여부 (TRUE 면 요약에서 제외)', 'TRUE/FALSE');
  a('SeqSource', '제시 순서 배정 출처', 'server / local (서버 미응답 시 기기 임의 배정)');
  a('LinkedSessionId', '이어서 검증한 경우 앞선 Part 의 세션 ID', 'UUID');
  a('DeviceId', '기기 ID (브라우저에 저장된 무작위 ID, 개인 식별 불가; CA 사이트와 같은 키)', '문자열');
  a('VisitId', '소개 화면 방문 ID (Visits 와 연결)', 'UUID');
  a('Src', '유입 경로 (링크의 src 파라미터)', '예: qr, link, kakao');
  a('Site', '기관 (링크의 site 파라미터)', '문자열');
  a('Wave', '수집 차수 (링크의 wave 파라미터)', 'main / pilot (pilot 은 판정 집계에서 제외, 참여 흐름에만 포함)');
  a('FormFactor', '기기 형태', 'mobile / tablet / desktop');
  a('InAppBrowser', '인앱 브라우저(카카오톡 등) 감지 결과', '문자열 (빈칸 = 일반 브라우저)');
  a('ReferrerOrigin', '유입 페이지 출처 (origin 만)', '문자열');
  a('BackendVersion', '백엔드(GC Apps Script) 버전', '문자열');
  a('PatientId', '가상 환자 ID', '예: P051');
  a('Model', '모델 코드 (전문의에게 비공개, 분석용; cases/models.json 의 code)', '예: gpt, deepseek');
  a('UiLang', '보낼 때의 화면 언어 (GC_Judgments: 그 판정을 정한 때의 언어; 빈칸 = ko: 백엔드 v4 이전 행). 판정 값은 언어와 관계없음', 'ko / en');
  a('UiLangs', '화면이 보인 언어들 (GC_Judgments: 그 판정, GC_Sessions: 그 세션)', 'ko · en · ko;en');
  a('UiLangStart', '세션을 시작한 화면 언어', 'ko / en (빈칸 = ko)');
  a('UiLangSwitches', '세션 중 화면 언어를 바꾼 횟수', '정수');
  a('SetId', '케이스 세트 (cases/sets/<id>.json; 빈칸 = v1: 백엔드 v4 이전 행)', '예: v1');
  a(GC_SHEET.VISITS + '.UiLang', '소개 화면을 열었을 때의 화면 언어', 'ko / en');
  // Visits (GC 소개 화면 방문)
  a(GC_SHEET.VISITS + '.ReceivedAt', '서버가 방문 기록을 받은 시각', '날짜시간');
  a(GC_SHEET.VISITS + '.VisitId', '방문 ID (소개 화면 1회 조회; GC_Sessions.VisitId 와 연결)', 'UUID');
  a(GC_SHEET.VISITS + '.TypeParam', '링크로 미리 지정된 Part (?part=)', 'A / B / 빈칸');
  a(GC_SHEET.VISITS + '.AppVersion', 'GC 사이트 버전', '문자열');
  // GC_Sessions
  S('FirstSeenAt', '서버가 세션을 처음 받은 시각', '날짜시간');
  S('ConsentVersion', '연구 동의서 버전', '문자열');
  S('ConsentAt', '동의 시각 (기기 기준)', 'ISO 시각');
  S('Incentive', '사례 관련 안내 (설정값)', '문자열');
  S('StartedAt', '검증 시작 시각 (기기 기준)', 'ISO 시각');
  S('FinishedAt', '제출 시각 (기기 기준)', 'ISO 시각');
  S('Resumes', '새로고침·재방문 후 이어서 진행한 횟수', '정수');
  S('SendFailures', '전송 실패(재시도) 횟수', '정수');
  S('LastActivityAt', '마지막 활동 시각 (progress)', 'ISO 시각');
  S('ViewportW', '화면 너비', '정수 (CSS px)');
  S('ViewportH', '화면 높이', '정수 (CSS px)');
  S('UserAgent', '브라우저 정보', '문자열');
  // GC_Raw
  a(GC_SHEET.RAW + '.ReceivedAt', '서버가 요청을 받은 시각', '날짜시간');
  a(GC_SHEET.RAW + '.MsgId', '클라이언트 메시지 ID (재전송 식별). 백엔드 v9.2~: 최근 6시간 안에 처리한 같은 MsgId 를 다시 받으면 시트 기록은 같은 값으로 ' +
    '덮어쓰고 GC_Raw 에는 다시 적지 않음 (그보다 늦게 다시 온 것은 행이 하나 더 생김 — 분석은 MsgId 로 중복 제거)', '문자열');
  a(GC_SHEET.RAW + '.IsTest', '시험 응답 여부', 'TRUE/FALSE');
  a(GC_SHEET.RAW + '.Payload', '요청 원문', 'JSON (49,000자에서 절단)');
  a(GC_SHEET.RAW + '.ElapsedMs', '서버 처리 시간', '정수 (ms)');
  a(GC_SHEET.RAW + '.Error', '처리 오류 메시지 (빈칸 = 정상)', '문자열');
  [GC_SHEET.SESS, GC_SHEET.JUDG, GC_SHEET.PILOT, GC_SHEET.CHOICES].forEach(function (sh) {
    a(sh + '.SessionId', 'GC 검증 세션 ID (Part 1개 = 세션 1개)', 'UUID');
    a(sh + '.EvaluatorName', '전문의 성명 — 개인정보, 요약·확정 시트에는 없음', '문자열');
    a(sh + '.EvaluatorCode', '서버 가명 코드 (정규화 성명 기준, 같은 사람 = 같은 코드; CA 의 E 코드와 별도). 동명이인으로 판단되면 요약에서 G001-1·G001-2 로 나눔', 'G001… (테스트 GT001…)');
    a(sh + '.EvaluatorId', '전문의 ID (기기에서 생성, 이어서 검증 시 승계)', 'UUID');
    a(sh + '.SequenceIndex', 'Part 안의 제시 순서 번호 (Part 안에서 균형 배정)', '정수 (0부터)');
    a(sh + '.SessionOrdinal', '전문의의 몇 번째 Part 인지', '1 = 첫 Part, 2 = 이어서 검증');
    a(sh + '.DataVersion', '판정 자료 버전 (사이트 gc/data/gc_items.js 의 data_version — 세트마다 다름)', '문자열');
    a(sh + '.AppVersion', 'GC 사이트 버전', '문자열');
  });
  a('Part', '검증 Part (한 세션에 보는 답변 묶음, 세트의 data/design.js)', 'A, B … (케이스 세트마다 구성이 다름)');
  S('Order', '제시된 답변(unit) 순서', 'UnitKey > UnitKey');
  S('Status', '진행 상태 (후퇴하지 않음)', 'started → in_progress → completed');
  a('ItemsTotal', '이 세션에서 검증할 판정 수', '정수');
  a('ItemsDone', '저장된 판정 수 (GC_Judgments 에서 다시 셈; 사전 검증 Part 세션은 GC_Pilot 에서; AI 감사 확인 세션(세트 v7~): 답변마다 지금 고른 조합의 판정만 (백엔드 v9.4~; 바꾸기 전 조합의 판정은 ItemsSwitched))', '정수');
  a('AgreeN', 'AI 최종 판정에 동의한 수 (ItemsDone 과 같은 판정)', '정수');
  a('DisagreeN', 'AI 최종 판정에 비동의한 수 (ItemsDone 과 같은 판정)', '정수');
  S('RaterAgreeN', '질문 1(AI 채점)에 동의한 판정 수 (두 질문 문항; ItemsDone 과 같은 판정 — AI 감사 확인 세션은 지금 고른 조합의 판정만)', '정수');
  S('RaterDisagreeN', '질문 1(AI 채점)에 비동의한 판정 수 (ItemsDone 과 같은 판정)', '정수');
  S('AuditAgreeN', '질문 2(AI 감사)에 동의한 판정 수 (ItemsDone 과 같은 판정)', '정수');
  S('AuditDisagreeN', '질문 2(AI 감사)에 비동의한 판정 수 (ItemsDone 과 같은 판정)', '정수');
  a('PartPreselected', '링크(?part=)로 Part 가 미리 선택되었는지', 'TRUE/FALSE');
  S('ConsentInherited', '앞선 Part 의 동의를 승계했는지', 'TRUE/FALSE');
  S('InstrumentVersion', '검증 도구 버전', '문자열');
  S('TotalActiveMin', '총 active 시간', '실수 (분)');
  S('TotalWallMin', '시작부터 제출까지 경과 시간', '실수 (분)');
  a('FurthestUnit', '도달한 마지막 답변 번호 (progress)', '정수 (1부터)');
  a('FurthestItem', '도달한 마지막 판정 번호 (progress)', '정수 (1부터)');
  S('OverallComment', '전체 의견 (자유 서술)', '문자열');
  a('UnitOrder', '세션 안의 답변 순서', '정수 (1부터)');
  a('ItemOrder', '세션 안의 판정 순서', '정수 (1부터)');
  a('UnitKey', '답변 식별자 (환자_모델, 전문의에게는 "답변 1/2" 로만 표시)', '예: P051_gpt');
  a('Combo', '치료 조합 번호 (0 = Phase 1)', '0–3');
  a('Question', '답변 문항 번호', '1.1 … 5.4');
  a('Element', '채점 요소 (감점 기준) ID', '예: Q2.1-02');
  a('ItemId', '검증 대상 판정 ID', '<UnitKey>|C<조합>|<Element> (Phase 1: <UnitKey>|P1|<Element>)');
  J('TargetKey', '부합도 집계 대상 (CA PhaseLong.TargetKey 와 같은 형식)', '<UnitKey>|P1 또는 <UnitKey>|C<n>|P<2–5>');
  a('AuditMark', 'AI 감사 표시', 'major = ✗ 판정 보정 / minor = △ 미세한 오류 / ok = ✓ 문제 없음 (세트 v3~)');
  a('AuditCategory', 'AI 감사 지적 분류', '문자열');
  a('RaterVerdict', 'AI Rater 원판정', '충족 met / 감점 deducted');
  a('AuditCorrected', 'AI 감사가 고친 판정 (✗ 만)', 'met / deducted / 빈칸');
  a('AIFinal', 'AI 파이프라인 최종 판정 (= 감사 수정 판정, 없으면 Rater 판정)', 'met / deducted');
  a('Agree', '전문의 판정이 AI 최종 판정(서버 AIFinal)과 같은지 — 서버가 계산', 'TRUE/FALSE');
  a('PhysVerdict', '전문의 판정', V);
  a('PhysVerdict_code', '전문의 판정 코드', '1 met / 2 deducted / 3 not_applicable');
  a('AgreeWithRater', '전문의 판정 = AI Rater 원판정', 'TRUE/FALSE');
  a('AgreeWithAIFinal', '전문의 판정 = AI 최종 판정', 'TRUE/FALSE');
  J('Comment', '판정 의견 (이전 문항: 선택, 비동의 시 권장). 두 질문 문항에서는 빈칸 — 자유 서술은 RaterOther · AuditOther', '문자열');
  J('RaterAgree', '질문 1: AI 채점의 판정과 근거에 동의하는지 (빈칸 = 이전 문항의 행). 판정만의 비교는 AgreeWithRater', 'TRUE/FALSE');
  J('RaterReasons', '질문 1 비동의 이유 (한국어 원문, 여러 개는 "; ")', '답변에 있는 내용을 놓침; 답변에 없는 내용을 인정함; 감점 기준을 잘못 적용함; 환자 기록을 잘못 읽음; 임상적으로 틀린 판단; 근거가 판정을 뒷받침하지 않음; 기타');
  J('RaterReasonCodes', '질문 1 비동의 이유 code (여러 개는 ";")', 'missed; credited; criterion; patient; clinical; support; other');
  J('RaterOther', '질문 1 "기타" 내용 (기타를 고르면 필수)', '문자열');
  J('AuditKind', '질문 2 의 이유 목록 종류 = 감사 표시 종류', 'ok = ✓ / minor = △ (✗ 인데 판정을 바꾸지 않은 감사 포함) / major = ✗ 판정 보정');
  J('AuditAgree', '질문 2: AI 감사의 의견에 동의하는지 (질문 1에 답한 뒤 감사 의견이 열림)', 'TRUE/FALSE');
  J('AuditReasons', '질문 2 비동의 이유 (한국어 원문, 여러 개는 "; ")', 'ok: 감사가 AI 채점의 판정 오류를 놓침; 감사가 AI 채점의 근거 문제를 놓침; 기타 / minor: 근거에 문제가 없음; 판정도 바꿔야 함; 문제는 있지만 이유가 다름; 기타 / major: AI 채점 판정이 맞음; 판정을 바꿀 정도는 아님; 보정한 판정도 틀림; 보정은 맞지만 이유가 다름; 감사가 기록·기준을 잘못 해석함; 기타');
  J('AuditReasonCodes', '질문 2 비동의 이유 code (여러 개는 ";")', 'ok: missed_verdict; missed_basis; other / minor: no_problem; needs_change; wrong_reason; other / major: wrong_correction; minor_enough; wrong_target; wrong_reason; misread; other');
  J('AuditOther', '질문 2 "기타" 내용 (기타를 고르면 필수)', '문자열');
  J('PreAuditRaterAgree', 'AI 감사(1) 의견이 열리던 순간의 질문 1 답 — 감사가 하나이거나 AuditOrder 1-2 면 감사를 보기 전의 독립 판단, 2-1 이면 감사 2 를 본 뒤', 'TRUE/FALSE');
  J('PreAuditPhysVerdict', 'AI 감사(1) 의견이 열리던 순간의 전문의 판정 (PreAuditRaterAgree 와 같은 시점)', V);
  J('ConsistencyNote', '질문 2 에 동의했지만 질문 1 과 맞지 않는다는 확인 알림이 뜬 채 저장됨 (화면은 막지 않음)', 'verdict = 전문의 판정 ≠ 감사 반영 판정 / basis = ✓ 인데 질문 1 비동의 / 빈칸');
  J('AuditRevealSec', '판정 화면에서 AI 감사(1) 의견이 열릴 때까지 시간 (감사 1 이 먼저 보이면 질문 1 을 다 답한 때, 나중이면 앞 감사의 질문까지 답한 때)', '실수 (초)');
  J('AuditTTFDSec', 'AI 감사(1) 의견이 열린 뒤 그 질문의 첫 선택까지 시간', '실수 (초)');
  // 세트 v4~: AI 감사 2 · 질문 3 · 층화 표본 (감사가 하나인 세트의 행은 빈칸)
  J('NAudits', '이 판정의 AI 감사 수 (빈칸 = 감사 1개 세트의 행)', '1 / 2');
  a('Audit2Mark', 'AI 감사 2 표시', 'major = ✗ 판정 보정 / minor = △ 미세한 오류 / ok = ✓ 문제 없음 / 빈칸 = 감사 1개');
  a('Audit2Category', 'AI 감사 2 지적 분류', '문자열');
  J('Audit2Corrected', 'AI 감사 2 가 고친 판정 (✗ 만)', 'met / deducted / 빈칸');
  a('AIFinal2', 'AI 감사 2 반영 판정 (= 감사 2 수정 판정, 없으면 Rater 판정)', 'met / deducted');
  J('Audit2Kind', 'AI 감사 2 에 대한 질문의 이유 목록 종류 = 감사 2 표시 종류', 'ok / minor / major (AuditKind 와 같은 규칙)');
  J('Audit2Agree', 'AI 감사 2 의 의견에 동의하는지 (세트 v4: 질문 3, 질문 2 에 답한 뒤 열림; 세트 v5~ 는 판정마다 감사 1·2 중 어느 것이 먼저 보일지 바뀜 — AuditOrder)', 'TRUE/FALSE');
  J('Audit2Reasons', 'AI 감사 2 비동의 이유 (한국어 원문, 여러 개는 "; "; 목록은 AuditReasons 와 같음)', '문자열');
  J('Audit2ReasonCodes', 'AI 감사 2 비동의 이유 code (여러 개는 ";"; AuditReasonCodes 와 같은 code)', '문자열');
  J('Audit2Other', 'AI 감사 2 에 대한 질문의 "기타" 내용 (기타를 고르면 필수)', '문자열');
  J('AgreeWithAIFinal2', '전문의 판정 = AI 감사 2 반영 판정 (AIFinal2)', 'TRUE/FALSE');
  J('PreAudit2RaterAgree', 'AI 감사 2 의견이 열리던 순간의 질문 1 답 (AuditOrder 2-1 이면 감사를 보기 전의 독립 판단)', 'TRUE/FALSE');
  J('PreAudit2PhysVerdict', 'AI 감사 2 의견이 열리던 순간의 전문의 판정', V);
  J('PreAudit2AuditAgree', 'AI 감사 2 의견이 열리던 순간의 AI 감사 1 에 대한 답 (감사 1 이 먼저 보인 판정만; 2-1 이면 빈칸)', 'TRUE/FALSE');
  J('ConsistencyNote2', 'AI 감사 2 에 동의했지만 질문 1 과 맞지 않는다는 확인 알림이 뜬 채 저장됨', 'verdict / basis / 빈칸 (ConsistencyNote 와 같은 뜻)');
  J('Audit2RevealSec', '판정 화면에서 AI 감사 2 의견이 열릴 때까지 시간', '실수 (초)');
  J('Audit2TTFDSec', 'AI 감사 2 의견이 열린 뒤 그 질문의 첫 선택까지 시간', '실수 (초)');
  J('OpenedSource', '채점 항목의 가이드라인 출처 원문을 한 번이라도 펼쳤는지 (AI 감사 확인 v7.1~: 가이드라인 원문이 든 「인용 출처」 패널 또는 ' +
    '「이 기준의 가이드라인 출처」 팝업을 연 적이 있는지)' + ' (세션 누적: 제출한 세션은 제출 시점, 진행 중 세션은 마지막 [다음] 시점)', 'TRUE/FALSE');
  a('Stratum', '층화 표본의 층 (세트 v4~; 빈칸 = 층화 표본이 아닌 세트). 정의는 세트의 gc.sampling (cases/sets/<세트>.json)', 'v4: F = 감사 중 하나라도 △·✗ / v5: F1 = 감사 1 △·✗, F2 = 감사 1 ✓ · 감사 2 △·✗ / 공통: M = 감사 모두 ✓ · Rater 감점, N = 감사 모두 ✓ · Rater 감점 없음');
  a('StratumN', '그 답변·층의 자격 판정 수 (N)', '정수');
  a('StratumSampled', '그 답변·층에서 뽑은 판정 수 (n)', '정수');
  a('SampleWeight', '표본 가중치 N/n (판정 하나가 대표하는 자격 판정 수)', '실수 (소수 넷째 자리)');
  S('Audit2AgreeN', 'AI 감사 2 에 동의한 판정 수', '정수');
  S('Audit2DisagreeN', 'AI 감사 2 에 비동의한 판정 수', '정수');
  A('Audit2AgreeN', 'AI 감사 2 에 동의한 전문의 수 (빈칸 = 감사 1개)', '정수');
  // 백엔드 v7~ · 세트 v5~: 감사 제시 순서 (화면의 'AI 감사 1·2' = 보이는 순서, 시트의 Audit* / Audit2* = 보고서의 감사 1 / 2)
  J('AuditOrder', '이 판정에서 두 AI 감사가 보인 순서 (보고서의 감사 번호를 보인 순서대로). 세트 v4 = 늘 1-2. 화면에서는 먼저 보인 감사가 "AI 감사 1"', '1-2 / 2-1 / 빈칸 = 감사 1개');
  J('PreAuditAudit2Agree', 'AI 감사 1 의견이 열리던 순간의 AI 감사 2 에 대한 답 (감사 2 가 먼저 보인 판정만; 1-2 이면 빈칸)', 'TRUE/FALSE');
  S('AuditPattern', '감사 순서 패턴 (세트 v5~): 0 = 판정마다 세트 자료의 audit_first 감사가 먼저, 1 = 반대. 제시 순서와 함께 균형 배정. ' +
    '사전 검증 Part(세트 v6~)에서는 화면 자리 A·B 패턴: 0 = 판정의 left 가 A, 1 = 반대 (GC_Pilot.SidePattern)', '0 / 1 / 빈칸 = 해당 없음');
  // 백엔드 v8~ · 트랙 세트 v6~
  S('Kind', '세션 Part 의 종류 (세트 자료 parts[].kind). 사전 검증 Part 의 판정은 GC_Pilot 에 있고 ItemsDone · 동의 수도 GC_Pilot 에서 셈 ' +
    '(AC 세션: RaterAgreeN = 질문 1, AuditAgreeN = 감사 a1, Audit2AgreeN = 감사 a2; RC 세션과 AgreeN · DisagreeN 은 빈칸)',
    'main = 본평가 / rater_compare = AI Rater 비교 (RC) / audit_compare = AI Audit 비교 (AC) / audit_check = AI 감사 확인 (세트 v7~, 백엔드 v9~) / 빈칸 = 트랙 세트가 아님 (v1–v5)');
  S('AuditPatternSource', '감사 순서 패턴의 출처', 'server = 서버 균형 배정 / seq = 제시 순서 번호의 홀짝(서버 값 없음) / test = 테스트 링크의 apattern');
  C('Met_AI2', '충족 수 — AI 감사 2 반영 (세트 v4~; 빈칸 = 감사 1개)', '정수');
  C('Score_AI2', '부합도 — AI 감사 2 반영 (Met_AI2 ÷ N_AI)', '0–1 (소수 넷째 자리)');
  a('AnsweredAt', '판정 시각 (기기 기준, 수정하면 갱신)', 'ISO 시각');
  var CUM = ' (세션 누적: 제출한 세션은 제출 시점, 진행 중 세션은 마지막 [다음] 시점)';
  a('ItemSec', '판정 화면 표시 시간' + CUM, '실수 (초)');
  J('ActiveSec', '판정 화면 active 시간' + CUM, '실수 (초)');
  a('TTFDSec', '첫 결정까지 시간 (이전 문항: 동의/비동의, 두 질문 문항: 질문 1의 첫 선택)', '실수 (초)');
  J('Changes', '첫 결정 이후 결정을 바꾼 횟수 (두 질문 문항: 질문 1·2 의 동의/비동의와 올바른 판정; 이유 선택은 제외)' + CUM, '정수');
  a('OpenedCriterion', '감점 기준 전문을 한 번이라도 펼쳤는지' + CUM, 'TRUE/FALSE');
  J('OpenedCriterion', '감점 기준 전문을 한 번이라도 펼쳤는지 (AI 감사 확인 v7.1~: ② 「감점 기준」 토글을 연 적이 있는지)' + CUM, 'TRUE/FALSE');
  a('OpenedFullAnswer', '이 조합 전체 답변·처방을 한 번이라도 펼쳤는지' + CUM, 'TRUE/FALSE');
  a('OpenedBasis', '채점표 적용 근거를 한 번이라도 펼쳤는지' + CUM, 'TRUE/FALSE');
  a('OpenedPatient', '환자 정보를 한 번이라도 열었는지' + CUM, 'TRUE/FALSE');
  J('ClientMismatch', '사이트가 보낸 값이 서버가 읽은 세트 자료와 다른 점 (빈칸 = 일치; 집계는 서버 AIFinal 기준). 서버가 그 세트 자료를 읽지 못했으면 그 사실도 기록', '세트 … 자료를 읽지 못함 ; data_version … ≠ … ; ai_final … ≠ … ; agree(사이트) …');
  a(GC_SHEET.RAW + '.Action', '요청 종류', 'gc_start | gc_judgment | gc_finish | gc_progress');
  a(GC_SHEET.RAW + '.SessionId', 'GC 검증 세션 ID', 'UUID');
  A('Title', '채점 요소 제목', '문자열');
  A('Combo', '치료 조합 번호 (0 = Phase 1)', '0–3');
  A('N', '판정을 검증한 전문의 수 (테스트 제외, 전문의마다 최신 1건)', '정수');
  A('AgreeN', 'AI 최종 판정과 같은 판정을 한 전문의 수', '정수');
  A('Met', '충족으로 판정한 전문의 수', '정수');
  A('Deducted', '감점으로 판정한 전문의 수', '정수');
  A('NotApplicable', '채점 대상 아님으로 판정한 전문의 수', '정수');
  A('Adjudicated', '확정 판정 (대기·추가 검토 필요면 AI 최종 유지)', V);
  A('Status', '확정 상태', '대기 / 확정(만장일치) / 확정(다수결) / 잠정(1인) / 추가 검토 필요');
  A('Comments', '전문의 의견 (가명 코드: 의견, " / " 로 연결; 동명이인으로 나눈 코드는 G001-1 형식). 두 질문 문항의 "기타" 내용은 [채점 기타] · [감사 기타] 로 표시', '문자열');
  A('Model', '모델 코드 (CDSS 답변; 전문의에게 비공개)', '예: claude, gpt');
  A('RaterAgreeN', '질문 1(AI 채점)에 동의한 전문의 수 (두 질문 문항의 판정만; 빈칸 = 없음)', '정수');
  A('AuditAgreeN', '질문 2(AI 감사)에 동의한 전문의 수 (두 질문 문항의 판정만; 빈칸 = 없음)', '정수');
  A('SetId', '케이스 세트 (같은 ItemId 라도 세트가 다르면 다른 판정)', '예: v1');
  C('TargetKey', '부합도 집계 대상 (CA PhaseLong.TargetKey 와 같은 형식)', '<UnitKey>|P1 또는 <UnitKey>|C<n>|P<2–5>');
  C('N_AI', '채점 판정 수 (AI)', '정수');
  C('Met_Raw', '충족 수 — AI Rater 원판정', '정수');
  C('Met_AI', '충족 수 — AI 감사 후', '정수');
  C('Score_Raw', '부합도 — AI Rater 원판정 (Met_Raw ÷ N_AI)', '0–1 (소수 넷째 자리)');
  C('Score_AI', '부합도 — AI 감사 후 (Met_AI ÷ N_AI)', '0–1 (소수 넷째 자리)');
  C('N_Adj', '채점 판정 수 — 전문의 확정 반영 (채점 대상 아님 제외)', '정수');
  C('Met_Adj', '충족 수 — 전문의 확정 반영', '정수');
  C('ConcordanceScore', '부합도 — 전문의 확정 반영 (Met_Adj ÷ N_Adj). CA 스프레드시트 Concordance 시트에 붙여 넣는 값', '0–1 (소수 넷째 자리)');
  C('FlaggedItems', '이 대상의 검증 대상 판정 수 (세트가 고른 판정; v1 = AI 감사 △/✗ 전체)', '정수');
  C('Adjudicated', '그중 확정·잠정된 판정 수', '정수');
  C('Pending', '그중 대기·추가 검토 필요 판정 수', '정수');
  C('SetId', '케이스 세트 (CA Concordance 시트에 이 열도 붙여 넣으면 CA 요약이 분석 세트의 행만 씀)', '예: v1');
  // GC_Pilot (백엔드 v8~, 사전 검증 Part 의 판정): gas/gc/gc_pilot.gs
  gcCbPilotDefs_(a, V, CUM);
  // GC_Choices · Kind · VerdictSource · Choices · RestartOf (백엔드 v9~, AI 감사 확인 세트 v7~): gas/gc/gc_check.gs
  gcCbCheckDefs_(a, V);
}
