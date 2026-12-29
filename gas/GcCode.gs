/**
 * 가이드라인 부합도 검증 (GC, 사이트 eval.asclep.org/gc/) — 응답 수집 백엔드
 * Google Apps Script 웹 앱 → 이 검증 전용 Google 스프레드시트 (임상 수용성 평가 CA 의 스크립트·시트와는 완전히 별개)
 *
 * ※ 이 파일(gas/GcCode.gs)은 tools/build_gas.py 가 만든 결과물입니다. 고칠 때는 gas/gc/*.gs 를 고치고 다시 만드세요.
 *
 * ── 배포 방법 (iPad 에서도 가능, 약 5분) ─────────────────────────────────────────────
 *  iPad: Safari 에서 script.google.com 을 열고 주소창의 「가가」(또는 aA) → '데스크탑 웹 사이트 요청' 을 켜면 편리합니다.
 *  붙여넣을 코드 받는 곳: https://github.com/Baeksw98/t2d-eval/blob/main/gas/GcCode.gs
 *     → 코드 위 오른쪽의 복사 아이콘(「Copy raw file」)을 누르면 파일 전체가 복사됩니다.
 *       (컴퓨터에서는 https://raw.githubusercontent.com/Baeksw98/t2d-eval/main/gas/GcCode.gs 를 열고 전체 선택 → 복사도 됩니다)
 *   1) script.google.com 접속 → 왼쪽 위 [새 프로젝트]
 *      ※ 임상 수용성 평가(CA) 응답 시트의 [확장 프로그램 → Apps Script]에서 만들지 마세요. GC 는 반드시 별도 새 프로젝트입니다.
 *   2) 편집기에 있던 기본 코드(function myFunction…)를 모두 지우고, 이 파일 전체를 붙여넣기 → 저장(💾)
 *      (프로젝트 이름은 왼쪽 위 '제목 없는 프로젝트'를 눌러 예: 'GC 검증 백엔드' 로 바꾸면 찾기 쉽습니다)
 *   3) 위쪽 함수 선택 칸에서 setup 선택 → [실행]
 *      → '권한 검토' → 본인 계정 선택 → ('Google에서 확인하지 않은 앱' 화면이 나오면) 고급 → '…(으)로 이동' → [허용]
 *        권한 항목마다 체크박스가 보이는 화면이면 「모두 선택」을 누른 뒤 [계속] (일부만 허용하면 요약 자동 갱신이 설정되지 않습니다)
 *        권한 목록에 「외부 서비스에 연결」(외부 서비스 연결)이 있습니다 — 사이트 eval.asclep.org 에서 케이스 세트 자료
 *        (gc/data/sets/<세트>.json)를 읽기 위한 것으로, 이 권한 덕분에 케이스·세트를 바꿔도 코드를 다시 붙여넣지 않아도 됩니다.
 *      → 실행 로그 마지막 줄이 '✅ GC 응답 시트 준비 완료' 인지 확인 ('⚠️' 로 끝나면 setup 을 한 번 더 실행)
 *   4) 아래 [실행 로그]에 나오는 시트 링크(https://docs.google.com/spreadsheets/…)를 눌러 확인
 *      → 내 드라이브에 새 스프레드시트 '가이드라인 부합도 검증 (GC) 응답' 이 만들어져 있습니다
 *        (Visits · GC_Sessions · GC_Judgments · GC_Pilot · GC_Choices · GC_Raw 시트, 10분마다 요약을 갱신하는 트리거 1개 포함)
 *   5) 오른쪽 위 [배포] → [새 배포] → 유형 선택(⚙) → [웹 앱]
 *      → 설명: 'GC v1' / 다음 사용자 인증 정보로 실행: '나' / 액세스 권한이 있는 사용자: '모든 사용자' → [배포]
 *   6) 나타난 '웹 앱 URL'(https://script.google.com/macros/s/…/exec)을 복사
 *      → 사이트의 gc/gc-config.js 의 ENDPOINT 에 넣기 (연구진에게 URL 을 보내 주시면 됩니다)
 *  · 액세스 권한은 반드시 '모든 사용자'(Anyone)여야 합니다. 'Google 계정이 있는 모든 사용자'나 기관 내 사용자로 두면
 *    전문의 브라우저가 Google 로그인으로 막혀 응답이 저장되지 않습니다.
 *  · setup 은 다시 실행해도 안전합니다: 기존 응답은 그대로 두고 빠진 시트·컬럼만 추가하며, 요약 트리거는 1개로 유지됩니다.
 *  · 코드를 고쳐 다시 붙여넣은 뒤에는 [배포] → [배포 관리] → ✏️(수정) → 버전: '새 버전' → [배포] (웹 앱 URL 유지).
 *  · v3 → v4 로 바꿀 때 (한 번만): 붙여넣기 → 저장 → setup 실행 → 새 권한 「외부 서비스에 연결」 허용 → [배포 관리] → 새 버전.
 *    setup 실행 로그에 '✅ 사이트 케이스 세트 자료 읽기 확인' 이 보이면 됩니다. 그 뒤로는 케이스·모델·세트를 바꿔도(사이트에 올리기만 하면)
 *    다시 붙여넣을 필요가 없습니다. 사이트를 읽지 못할 때는 이 파일 끝에 내장된 세트(GC_ITEMS)로 동작합니다.
 *  · v5 → v6 로 바꿀 때 (세트 v4: AI 감사 2개 · 질문 3개, 2026-12-03): 이 파일 전체를 붙여넣기 → 저장 → setup 실행 → [배포 관리] → ✏️ →
 *    버전: '새 버전' → [배포] (웹 앱 URL 이 그대로라 사이트 설정은 바꾸지 않아도 됩니다). setup 은 GC_Sessions · GC_Judgments 오른쪽 끝에
 *    새 열(Audit2*, NAudits, OpenedSource, Stratum* · SampleWeight 등)만 덧붙이고, 기존 응답·열 위치는 그대로 둡니다.
 *    v6 를 붙여 넣기 전에 사이트가 세트 v4 로 바뀌면 판정은 저장되지만 질문 3(AI 감사 2)의 답은 GC_Raw 에만 남습니다.
 *  · v5 → v8 로 바꿀 때 (v6 · v7 은 붙여 넣은 적이 없음 — v8 에 둘 다 들어 있음, 2026-12-04): 이 파일 전체를 붙여넣기 → 저장 →
 *    setup 실행 → [배포 관리] → ✏️ → 버전: '새 버전' → [배포] (같은 배포 · 같은 웹 앱 URL). setup 은 GC_Sessions · GC_Judgments 오른쪽 끝에
 *    새 열(감사 2 · 층화 표본 · 감사 순서 열과 GC_Sessions.Kind)만 덧붙이고, 사전 검증 Part 의 판정 시트 GC_Pilot 을 만듭니다.
 *    끝나면 웹 앱 URL 을 브라우저 주소창에 열어 "backend":"2026-12-04.gc-backend-v8" 이 보이는지 확인하세요.
 *    ⚠️ 사이트의 GC 세트가 트랙 세트(v6: 사전 검증 Part RC · AC 포함)로 바뀌기 전에 v8 을 붙여 넣으세요. 그 전 백엔드(v5 · v7)는
 *    사전 검증 판정을 본평가 판정처럼 GC_Judgments 에 적어 GC_Adjudication · GC_Summary 에 섞습니다.
 *  · v8 → v9.4 로 바꿀 때 (세트 v7 · v8: 모델마다 처방 조합을 고르고 AI 감사 의견을 확인, 2026-12-05 · 2026-12-07) — 한 번이면 됩니다:
 *      ① 이 파일 전체를 붙여넣기(기존 코드를 모두 지우고) → 저장(💾)
 *      ② 함수 선택 칸에서 setup → [실행] (로그 마지막 줄 '✅ GC 응답 시트 준비 완료' 확인)
 *      ③ [배포] → [배포 관리] → 지금 쓰는 배포(2026-12-05 에 만든 v8 배포, 사이트 gc/gc-config.js ENDPOINT 의 URL)의 ✏️(수정)
 *      ④ 버전: '새 버전' → [배포]   ※ [새 배포]는 누르지 마세요 — 웹 앱 URL 이 바뀌어 사이트가 응답을 보내지 못합니다.
 *         같은 배포 · 같은 웹 앱 URL 이라 사이트 설정은 바꾸지 않아도 됩니다.
 *      ⑤ 웹 앱 URL(…/exec)을 브라우저 주소창에 열어 "backend":"2026-12-30.gc-backend-v10.5" 이 보이는지 확인
 *    (v9.2 = v9 + 요약 규칙: 「처음부터 다시 하기」의 대체는 같은 전문의일 때만 · [0] 의 기기 수 = DeviceId 수 · [1] 참여율은 대체된
 *     세션을 빼고 셈 + 같은 응답(msg_id)을 다시 받으면 GC_Raw 에 한 번만 적음, 2026-12-06. v9.3 = v9.2 + 세트 v7 판정 화면 v7.1
 *     (PI 2026-12-07: 판정마다 질문 1 AI 채점 → 질문 2 AI 감사, 전문의 판정 = 질문 1 → RaterAgree … 칸에 기록, VerdictSource q1,
 *     [7-3]–[7-5] 에 질문 1 열 · [7-6] 질문 1 비동의 이유와 확인 알림), 2026-12-07. v9.4 = v9.3 + 세트 v8 (조합을 고른 뒤에도 바꿀 수 있음):
 *     GC_Sessions 의 ItemsDone · 동의 수는 지금 고른 조합의 판정만 세고, 바꾸기 전 조합의 판정 수는 새 열 ItemsSwitched, 2026-12-07.
 *     v9 – v9.3 은 붙여 넣은 적이 없으므로 v8 → v9.4 한 번이면 됩니다. v9.6 = v9.5 + 세트 v11 (모듈형, PI 2026-12-09: 한 답변에서 조합 1개 이상 평가) —
 *     GC_Choices 는 평가한 조합마다 1행 (새 열 Flow = mod), GC_Sessions 의 Choices · ItemsTotal · ItemsDone · 동의 수와 요약 [7-2]–[7-6] 은
 *     평가한 조합의 판정 모두, [7-1] 은 전문의 × 답변마다 먼저 고른 조합 1건. 사이트 v11 은 v9.6 이상이 아니면 응답을 보낸 것으로 치지 않습니다)
 *    setup 은 GC_Sessions 오른쪽 끝에 Choices · ChoicesN · RestartOf · ItemsSwitched, GC_Judgments 오른쪽 끝에 Kind · VerdictSource 열만 덧붙이고,
 *    조합 선택 시트 GC_Choices 를 만듭니다. 기존 응답 · 열 위치는 그대로입니다.
 *    ⚠️ 사이트(v7.1~)는 세트 v7 · v8 의 답을 응답의 "backend" 가 v9.3 이상일 때만 보낸 것으로 칩니다 — 그 전 백엔드(v8 · v9.2)가
 *    응답하면 답은 전문의 기기에 남아 있다가(다시 보내기 대기) v9.4 가 배포된 뒤 보내집니다.
 *  · 이미 만들어 둔 GC 전용 빈 스프레드시트를 쓰려면 아래 GC_SPREADSHEET_ID 에 시트 주소의 /d/ 와 /edit 사이 ID 를 넣고 저장하세요
 *    (주소 전체를 붙여넣어도 ID 만 골라 씁니다).
 *    임상 수용성 평가(CA) 응답 스프레드시트의 ID 는 절대 넣지 마세요 (두 평가의 Visits 가 섞입니다). 넣으면 오류로 멈춥니다.
 *  · 요약은 10분마다 자동 갱신됩니다. 바로 보려면 함수 buildGcSummary (테스트 응답 포함: buildGcSummaryIncludingTests) 실행.
 *
 * ── 시트 구성 ─────────────────────────────────────────────────────────────────────
 *   Visits          GC 소개 화면 방문 1건당 1행 (참여 흐름 분모)
 *   GC_Sessions     검증 세션(Part 1개) 1건당 1행: 전문의 정보(Eval_*), 진행 상태, 소요 시간, 마지막 문항(End_*)
 *   GC_Judgments    세션 × 검증 대상 판정 1행: 질문 1–3 의 답·이유, 전문의 판정, 판정별 시간, 층화 표본 가중치(세트 v4~);
 *                   세트 v7 의 AI 감사 확인 판정(Kind = audit_check, 고른 조합의 판정): 사이트 v7.1~ 은 두 질문 — 질문 1 AI 채점
 *                   (RaterAgree …) → 질문 2 AI 감사 (AuditAgree …), PhysVerdict = 질문 1, VerdictSource q1. 사이트 v7.0 의 한 질문
 *                   행(AI 감사 의견에 동의?, 실제 응답 없음)은 질문 1 칸이 빈칸이고 판정은 표(gcAcDerive_)로 — VerdictSource agree / reason / explicit
 *   GC_Pilot        사전 검증 Part(트랙 세트 v6~: AI Rater 비교 RC · AI Audit 비교 AC)의 세션 × 판정 1행: 올바른 판정, 화면 자리 A·B 의
 *                   정체(서버 계산), 더 나은 쪽 · 이유, AC 의 감사별 동의 (백엔드 v8~; 본평가 시트 · 요약에는 들어가지 않음)
 *   GC_Choices      AI 감사 확인 Part(세트 v7~, kind audit_check)의 세션 × CDSS 모델(답변) 1행: 전문의가 고른 처방 조합, 고른 시각 ·
 *                   걸린 시간 · 펼쳐 본 조합 · 고르기를 바꾼 횟수, 그 조합의 판정 수 (백엔드 v9~). 판정은 GC_Judgments (Kind = audit_check)
 *   GC_Final · GC_FinalPatients · GC_FinalSummary  최종 판정 (사이트 /gc/final/, 백엔드 v10~, 세트 v13 = v10.5~; gc_final.gs)
 *   GC_Raw          받은 요청 원문 (감사 추적용)
 *   GC_Adjudication · GC_Concordance · GC_Summary · GC_Codebook  — buildGcSummary 가 만드는 요약 (docs/GC_CONTRACT.md)
 *   GC_PilotSummary 사전 검증 요약 [P-0]–[P-13] (GC_Pilot 에 판정이 생기면 buildGcSummary 가 함께 만듦)
 */

// ============================================================
// CONFIG
// ============================================================
// GC 응답 스프레드시트 ID. 비워 두면 setup 이 새 스프레드시트를 만들고 그 ID 를 스크립트 속성(GC_SPREADSHEET_ID)에 저장합니다.
var GC_SPREADSHEET_ID = "";
var GC_SPREADSHEET_NAME = '가이드라인 부합도 검증 (GC) 응답';
var GC_BACKEND_VERSION = '2026-12-30.gc-backend-v10.5';

// ============================================================
// HTTP ENTRY POINTS
// ============================================================
function doGet(e) {
  return json_({ ok: true, service: 'guideline-concordance', backend: GC_BACKEND_VERSION, time: new Date().toISOString() });
}

/**
 * POST 응답 (백엔드 v9~): 오류를 포함한 모든 응답에 backend = GC_BACKEND_VERSION.
 * 사이트(세트 v7~, kind audit_check)는 응답의 backend 가 gc-backend-v9.3 이상일 때만 보낸 것으로 친다(사이트 v7.1~; v7.0 은 v9) — 그 전
 * 백엔드가 받으면(backend 없음 · v9.2 이하) 답을 기기에 두고 다시 보낸다 (docs/GC_CONTRACT.md "Backend v9").
 */
function gcJson_(o) {
  o.backend = GC_BACKEND_VERSION;
  return json_(o);
}

function doPost(e) {
  var body0 = (e && e.postData && e.postData.contents) || '';
  // 소개 화면 방문 기록(view): 응답 저장보다 우선순위가 낮으므로 잠깐만 기다리고, 바쁘면 건너뜀
  if (body0.indexOf('"action":"view"') !== -1) return gcHandleView_(body0);
  // 케이스 세트 자료는 잠금을 잡기 전에 읽어 둔다 (사이트 응답이 느려도 다른 요청을 막지 않도록; 대개 10분 캐시에서 바로 나옴)
  GC_SET_MEMO_ = {};
  try { var p0 = JSON.parse(body0); if (p0 && GC_ACTIONS.indexOf(p0.action) >= 0) gcSetData_(p0.set_id); } catch (ePre) {}
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(12000);   // 클라이언트 대기 한도보다 짧게 → 혼잡 시 빨리 'busy' 응답 후 재전송
  } catch (errLock) {
    return gcJson_({ ok: false, error: 'busy' });
  }
  var t0 = Date.now();
  var p = null, ss = null;
  try {
    var body = (e && e.postData && e.postData.contents) || '';
    if (body.length > 900000) return gcJson_({ ok: false, error: 'payload too large' });
    p = JSON.parse(body);
    if (!p || (GC_ACTIONS.indexOf(p.action) < 0 && p.action !== 'gc_final')) return gcJson_({ ok: false, error: 'bad request' });
    if (!UUID_RE.test(String(p.session_id || ''))) return gcJson_({ ok: false, error: 'bad session id' });
    if (p.study_id !== GC_STUDY_ID) return gcJson_({ ok: false, error: 'unknown study' });

    ss = gcSs_();
    var db = {};   // 요청 단위 시트 캐시: 시트마다 1번만 읽고, 끝에서 한 번에 쓴다
    var result = { ok: true };
    var dup = gcSeenMsg_(p.msg_id);   // 이미 받아 처리한 응답 (사이트가 다시 보냄)
    if (p.action === 'gc_final') {   // 최종 판정 (백엔드 v10~): 자기 시트에만 쓴다
      result.final_saved = gcFinalHandle_(ss, db, p);
      if (!p.is_test) PropertiesService.getScriptProperties().setProperty('GC_SUMMARY_DIRTY', '1');
      if (!dup) gcLogRaw_(ss, p, Date.now() - t0, '');
      gcNoteMsg_(p.msg_id);
      return gcJson_(result);
    }
    gcHandle_(ss, db, p, result);   // GC_Sessions · GC_Judgments 기록(flush 포함) — 같은 응답은 같은 값으로 덮어쓰므로 다시 처리해도 같음
    // 새 실제 판정이 있으면 표시만 해 두고, 요약은 10분 주기 트리거(refreshGcSummaryIfDirty)가 다시 만든다. 백엔드 v9.4~: 조합을 고르거나
    //   바꾼 gc_progress 도 (GC_Choices 행이 새로 생기거나 바뀜 = _choicesN > 0 — [7-1] 의 선택과 [7-2]–[7-6] 에 드는 판정이 바뀜; 리뷰 결과)
    if (!p.is_test && (p.action === 'gc_judgment' || p.action === 'gc_finish' || (p.action === 'gc_progress' && p._choicesN > 0))) {
      PropertiesService.getScriptProperties().setProperty('GC_SUMMARY_DIRTY', '1');
    }
    if (!dup) gcLogRaw_(ss, p, Date.now() - t0, '');
    gcNoteMsg_(p.msg_id);
    return gcJson_(result);
  } catch (err) {
    console.error(err && err.stack || err);
    try { if (ss && p) gcLogRaw_(ss, p, Date.now() - t0, String(err && err.message || err)); } catch (_) {}
    return gcJson_({ ok: false, error: String(err && err.message || err) });
  } finally {
    gcRelease_(lock);
  }
}

/**
 * 잠금 해제 전에 SpreadsheetApp.flush(): 쓰기를 잠금을 쥔 동안 시트에 확정한다. (Lock.releaseLock 문서 권고)
 * 그러지 않으면 바로 다음 요청이 확정 전의 시트를 읽어, 같은 행 위치에 새 행을 쓰거나 이전 값으로 행을 되돌릴 수 있다.
 */
function gcRelease_(lock) {
  try { SpreadsheetApp.flush(); } catch (eFlush) { console.error('flush: ' + eFlush); }
  try { lock.releaseLock(); } catch (eRel) {}
}

/** GC 소개 화면 방문 → Visits (CA 와 같은 컬럼; TypeParam = 링크의 ?part=) */
function gcHandleView_(body) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return gcJson_({ ok: false, error: 'busy' });
  try {
    var p = JSON.parse(body);
    if (!p || p.study_id !== GC_STUDY_ID || !UUID_RE.test(String(p.visit_id || ''))) return gcJson_({ ok: false, error: 'bad request' });
    var en = p.entry || {};
    var sh = sheet_(gcSs_(), GC_SHEET.VISITS, visitsHeaders_());
    sh.appendRow([new Date(), p.visit_id, short_(p.device_id), short_(en.src), short_(en.site), short_(en.wave),
      short_(en.type_param || ''), short_(p.form_factor), short_(en.in_app), short_(en.referrer_origin, 120),
      !!p.is_test, short_(p.app_version), uiLang_(p.ui_lang), setId_(p.set_id)].map(cell_));
    sh.getRange(sh.getLastRow(), 1).setNumberFormat(TIME_FMT);   // ReceivedAt: 초 단위
    return gcJson_({ ok: true });
  } catch (err) {
    return gcJson_({ ok: false, error: String(err && err.message || err) });
  } finally {
    gcRelease_(lock);
  }
}

/**
 * 같은 응답(msg_id)을 다시 받았는지 (백엔드 v9.2~): 사이트는 응답을 받은 것이 확인될 때까지 다시 보낸다 — 응답을 받지 못한 경우(연결
 * 끊김 · 시간 초과)나, 보내는 중에 그 페이지가 닫히거나 같은 기기의 다른 탭이 같은 세션을 처음부터 다시 · 이어서 한 경우에는 서버가 이미
 * 처리한 응답이 한 번 더 온다. 시트 기록은 같은 값으로 덮어쓰므로 그대로 처리하고, GC_Raw(받은 요청 원문)에는 처음 한 번만 적는다.
 * 최근 6시간(CacheService) 안에 성공으로 처리한 msg_id 만 알아본다 — 그보다 늦게 다시 온 것은 GC_Raw 에 다시 적힌다 (MsgId 로 구별).
 * 오류로 끝난 요청은 적어 두지 않으므로 다시 보내면 GC_Raw 에 그대로 적힌다.
 */
var GC_MSG_CACHE_SEC = 21600;
function gcMsgKey_(id) {
  id = String(id == null ? '' : id);
  return /^[A-Za-z0-9-]{8,64}$/.test(id) ? 'gcmsg:' + id : '';
}
function gcSeenMsg_(id) {
  var k = gcMsgKey_(id);
  if (!k) return false;
  try { var c = CacheService.getScriptCache(); return !!(c && c.get(k)); } catch (eC) { return false; }
}
function gcNoteMsg_(id) {
  var k = gcMsgKey_(id);
  if (!k) return;
  try { var c = CacheService.getScriptCache(); if (c) c.put(k, '1', GC_MSG_CACHE_SEC); } catch (eC) {}
}

function gcLogRaw_(ss, p, elapsedMs, error) {
  var sh = sheet_(ss, GC_SHEET.RAW, rawHeaders_());
  var row = [new Date(), String(p.action || ''), String(p.session_id || ''), String(p.msg_id || ''), !!p.is_test,
    clip_(JSON.stringify(p)), elapsedMs, error || ''];
  sh.appendRow(row.map(cell_));
  sh.getRange(sh.getLastRow(), 1).setNumberFormat(TIME_FMT);   // ReceivedAt: 초 단위
}

// 임상 수용성 평가(CA) 응답 스프레드시트에만 있는 시트. 이 중 하나라도 있으면 GC 는 그 스프레드시트를 쓰지 않는다
// (GC 와 CA 는 같은 이름의 Visits 시트를 쓰므로, 같은 스프레드시트면 두 평가의 방문 기록이 섞인다).
var GC_CA_SHEET_NAMES = ['Responses', 'PhaseLong', 'Sessions', 'RawJSON'];

function gcAssertNotCa_(ss, bound) {
  var found = GC_CA_SHEET_NAMES.filter(function (n) { return !!ss.getSheetByName(n); });
  if (!found.length) return;
  throw new Error('이 스프레드시트는 임상 수용성 평가(CA) 응답 시트입니다(' + found.join(', ') + ' 시트가 있음). ' +
    'GC 는 별도의 새 스프레드시트를 써야 합니다 — ' + (bound
      ? '이 프로젝트는 CA 시트에 연결되어 있으니, script.google.com 에서 [새 프로젝트]를 만들어 GcCode.gs 를 붙여넣고 setup 을 실행하세요.'
      : 'GcCode.gs 위쪽 GC_SPREADSHEET_ID 를 비우고("") 저장한 뒤 setup 을 다시 실행하세요. 새 GC 스프레드시트가 자동으로 만들어집니다.'));
}

/**
 * GC 응답 스프레드시트: GC_SPREADSHEET_ID → 스크립트 속성 GC_SPREADSHEET_ID → (setup 에서만) 시트에 연결된 프로젝트면
 * 그 시트, 아니면 새로 만든다. setup 전에 요청이 오면 setup 을 실행하라는 오류를 낸다.
 * CA 응답 스프레드시트면 쓰지 않고 오류를 낸다 (ID 마다 처음 한 번 확인: 스크립트 속성 GC_SS_CHECKED).
 */
/**
 * 스프레드시트 ID 만 꺼내기: 주소 전체(https://docs.google.com/spreadsheets/d/<ID>/edit?gid=0#gid=0)나
 * 그 일부("d/<ID>/edit…")를 붙여넣어도 /d/ 와 /edit 사이의 ID 로 바꾼다.
 */
function gcSheetId_(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  var m = /(?:^|\/)d\/([A-Za-z0-9_-]{20,})/.exec(s);
  if (m) return m[1];
  m = /^([A-Za-z0-9_-]{20,})(?:[/?#].*)?$/.exec(s);
  return m ? m[1] : s;
}

function gcSs_(createIfMissing) {
  var props = PropertiesService.getScriptProperties();
  var id = gcSheetId_(GC_SPREADSHEET_ID) || gcSheetId_(props.getProperty('GC_SPREADSHEET_ID'));
  if (id) {
    var ssId = SpreadsheetApp.openById(id);
    if (props.getProperty('GC_SS_CHECKED') !== id) {
      gcAssertNotCa_(ssId, false);
      props.setProperty('GC_SS_CHECKED', id);
    }
    return ssId;
  }
  if (!createIfMissing) {
    throw new Error('가이드라인 부합도 검증(GC) 응답 스프레드시트가 아직 없습니다. Apps Script 편집기에서 함수 setup 을 한 번 ' +
      '실행하세요(시트가 자동으로 만들어집니다). 이미 만든 GC 전용 시트를 쓰려면 GcCode.gs 위쪽 GC_SPREADSHEET_ID 에 그 시트 ID 를 넣으세요' +
      '(임상 수용성 평가 CA 응답 시트의 ID 는 안 됩니다).');
  }
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (eAct) { ss = null; }   // 시트에서 [확장 프로그램 → Apps Script]로 만든 경우
  if (ss) gcAssertNotCa_(ss, true);   // ID 를 기록하기 전에 확인
  if (!ss) ss = SpreadsheetApp.create(GC_SPREADSHEET_NAME);
  props.setProperty('GC_SPREADSHEET_ID', ss.getId());
  props.setProperty('GC_SS_CHECKED', ss.getId());
  return ss;
}

// ============================================================
// SETUP / MENU / TRIGGER
// ============================================================
/**
 * 최초 1회 실행: 권한 승인 + GC 스프레드시트(없으면 새로 만듦)·시트·헤더 + 10분 요약 트리거. 다시 실행해도 안전.
 * 실행 로그에 스프레드시트 링크를 남기고 그 URL 을 돌려준다.
 */
function setup() {
  var ss = gcSs_(true);
  // 응답이 없거나 테스트 응답(IsTest=TRUE)만 있는 시트는 최신 컬럼 순서로 새로 만든다.
  // 실제 응답이 하나라도 있으면 데이터는 건드리지 않고 누락된 컬럼만 오른쪽 끝에 추가한다.
  gcDataSheets_().forEach(function (x) {
    var sh = ss.getSheetByName(x[0]);
    if (sh && onlyTestRows_(sh)) {
      sh.clear();
      sh.getRange(1, 1, 1, x[1].length).setValues([x[1]]).setFontWeight('bold').setBackground('#e3edf5');
      sh.setFrozenRows(1);
    } else {
      sheet_(ss, x[0], x[1]);
    }
  });
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  ensureTimeZone_(ss);
  gcDataSheets_().forEach(function (x) { var sh = ss.getSheetByName(x[0]); if (sh) formatTimeCols_(sh); });
  Logger.log('✅ 시각 컬럼: 한국 시간, 초 단위(yyyy-mm-dd hh:mm:ss) 표시');
  var trigOk = false;
  try { ensureGcSummaryTrigger_(); trigOk = true; Logger.log('✅ GC 요약 자동 갱신(10분 주기) 설정 완료'); }
  catch (eTrig) { Logger.log('⚠️ 자동 갱신 트리거 설정 실패: ' + eTrig); }
  // 사이트의 케이스 세트 자료를 읽을 수 있는지 (외부 서비스에 연결 권한) — 실패해도 내장 사본으로 동작
  try {
    GC_SET_MEMO_ = {};
    var idx = gcSetIndex_(), rec = gcSetData_(idx.active);
    if (rec.source === 'embedded') Logger.log('⚠️ 사이트 케이스 세트 자료를 읽지 못했습니다(' + rec.note + ') — 내장 사본(세트 ' + gcSetId_(gcItems_().set_id) +
      ')으로 동작합니다. 권한 화면에서 「외부 서비스에 연결」을 허용했는지 확인하세요.');
    else Logger.log('✅ 사이트 케이스 세트 자료 읽기 확인: 활성 세트 ' + rec.id + ' (' + (rec.data.data_version || '') + ')');
  } catch (eSet) { Logger.log('⚠️ 케이스 세트 자료 확인 실패: ' + eSet); }
  var url = ss.getUrl();
  Logger.log('다음 단계 — 처음 설치: [배포] → [새 배포] → 웹 앱 (실행 사용자: 나 / 액세스: 모든 사용자) → 웹 앱 URL 을 gc/gc-config.js ENDPOINT 에. ' +
    '코드만 바꿔 다시 붙여넣은 경우(예: 백엔드 v8 → v9): [배포] → [배포 관리] → 지금 쓰는 배포의 ✏️ → 버전 \'새 버전\' → [배포] ' +
    '([새 배포]는 누르지 마세요 — 웹 앱 URL 이 바뀝니다)');
  // 마지막 줄 = 결과 (헤더 3) 단계에서 이 줄을 확인하도록 안내)
  if (trigOk) {
    Logger.log('✅ GC 응답 시트 준비 완료 — 이 링크에서 확인하세요: ' + url);
  } else {
    Logger.log('⚠️ 응답 시트는 만들어졌지만 요약 자동 갱신이 설정되지 않았습니다 — setup 을 다시 실행하고 권한 화면에서 모든 항목을 ' +
      '허용하세요(체크박스가 보이면 「모두 선택」 → [계속]). 응답 시트: ' + url);
  }
  return url;
}

/** GC 응답 데이터 시트와 헤더 (setup·resetAllGcResponses 공용) */
function gcDataSheets_() {
  return [[GC_SHEET.VISITS, visitsHeaders_()], [GC_SHEET.SESS, gcSessHeaders_()], [GC_SHEET.JUDG, gcJudgHeaders_()],
    [GC_SHEET.PILOT, gcPilotHeaders_()], [GC_SHEET.CHOICES, gcChoiceHeaders_()],
    [GC_FINAL_SHEET.ITEMS, gcFinalHeaders_()], [GC_FINAL_SHEET.PTS, gcFinalPtHeaders_()], [GC_SHEET.RAW, rawHeaders_()]];
}

/**
 * ⚠️ 모든 GC 응답 삭제 (처음부터 다시 수집할 때만 실행)
 *  1) 지금 GC 스프레드시트 전체를 '… (백업 yyyy-MM-dd HH:mm:ss)' 사본으로 내 드라이브에 저장
 *  2) Visits · GC_Sessions · GC_Judgments · GC_Pilot · GC_Choices · GC_Raw 의 응답 행을 모두 지우고 최신 헤더만 남김
 *  3) 전문의 가명 코드(G001…, GT001…)·순서 배정 카운터 초기화, GC 요약 시트를 빈 데이터로 다시 만듦
 */
function resetAllGcResponses() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = gcSs_(false);
    var stamp = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
    var backup = ss.copy(ss.getName() + ' (백업 ' + stamp + ')');
    Logger.log('💾 백업 사본: ' + backup.getUrl());
    var counts = [];
    gcDataSheets_().forEach(function (x) {
      var sh = ss.getSheetByName(x[0]);
      var n = sh ? Math.max(sh.getLastRow() - 1, 0) : 0;
      if (sh) sh.clear(); else sh = ss.insertSheet(x[0]);
      sh.getRange(1, 1, 1, x[1].length).setValues([x[1]]).setFontWeight('bold').setBackground('#e3edf5');
      sh.setFrozenRows(1);
      formatTimeCols_(sh);
      counts.push(x[0] + ' ' + n + '행');
    });
    var props = PropertiesService.getScriptProperties();
    var all = props.getProperties(), removed = 0;
    Object.keys(all).forEach(function (k) {
      if (/^(GCT_|GCC_|GC_SEQ_COUNTER|GC_SUMMARY_DIRTY$|GC_SUMMARY_BUILT_AT$)/.test(k)) { props.deleteProperty(k); removed++; }
    });
    ensureTimeZone_(ss);
    SpreadsheetApp.flush();
    Logger.log('🗑️ 삭제한 응답: ' + counts.join(', ') + ' / 초기화한 코드·카운터 ' + removed + '개');
  } finally {
    try { lock.releaseLock(); } catch (eRel) {}
  }
  try { buildGcSummary(false); } catch (eSum) { Logger.log('⚠️ GC 요약 갱신 실패(다음 응답 후 자동 갱신): ' + eSum); }
  Logger.log('✅ 모든 GC 응답을 지웠습니다. 백업은 위 링크에 있습니다.');
}

/** 시간 기반 트리거(10분)용: 새 실제 판정이 있을 때만, 잠금을 얻은 경우에만 GC 요약 재생성 */
function refreshGcSummaryIfDirty() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('GC_SUMMARY_DIRTY') !== '1') return false;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;   // 응답 저장 중이면 다음 주기에
  try {
    buildGcSummary(false);
  } finally {
    gcRelease_(lock);
  }
  return true;
}

/** refreshGcSummaryIfDirty 시간 트리거를 정확히 1개만 유지 (중복 삭제). 멱등. */
function ensureGcSummaryTrigger_() {
  if (typeof ScriptApp === 'undefined') return false;
  var handler = 'refreshGcSummaryIfDirty';
  var keep = null;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() !== handler) return;
    var clock = !ScriptApp.EventType || !t.getEventType || t.getEventType() === ScriptApp.EventType.CLOCK;
    if (!keep && clock) keep = t;
    else ScriptApp.deleteTrigger(t);
  });
  if (!keep) ScriptApp.newTrigger(handler).timeBased().everyMinutes(10).create();
  return true;
}

/** 시트에 연결된 프로젝트에서만 동작 (script.google.com 의 독립 프로젝트에서는 함수 목록에서 직접 실행) */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('📋 가이드라인 부합도 검증')
    .addItem('요약 갱신 (테스트 응답 제외)', 'buildGcSummary')
    .addItem('요약 갱신 (테스트 응답 포함)', 'buildGcSummaryIncludingTests')
    .addSeparator()
    .addItem('시트·헤더 점검', 'setup')
    .addItem('순서 배정 카운터 확인', 'showGcCounter')
    .addToUi();
}

function showGcCounter() {
  var all = PropertiesService.getScriptProperties().getProperties();
  var c = Object.keys(all).filter(function (k) { return k.indexOf('GC_SEQ_COUNTER') === 0; })
    .map(function (k) { return k + '=' + all[k]; }).join(', ') || '0';
  var msg = 'Part 별 순서 배정을 요청한 실제 전문의 수: ' + c + '\n(배정은 판정이 들어온 세션 수가 가장 적은 순서부터 이루어집니다.)';
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (eUi) {}   // 독립 프로젝트에서는 실행 로그로만 표시
  return c;
}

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

// ============================================================
// SHARED HELPERS — copied by tools/build_gas.py from the CA sources (gas/src/*.gs), only the ones GC uses.
// Do not edit here: change gas/src/*.gs (CA) or gas/gc/*.gs (GC) and re-run `python3 tools/build_gas.py`.
// core.gs: 37; summary.gs: 37
// ============================================================
var SHEET = {
  RESP: 'Responses',
  LONG: 'PhaseLong',
  SESS: 'Sessions',
  RAW: 'RawJSON',
  SUMMARY: 'Summary',
  VISITS: 'Visits'
};

function visitsHeaders_() {
  return ['ReceivedAt', 'VisitId', 'DeviceId', 'Src', 'Site', 'Wave', 'TypeParam', 'FormFactor', 'InAppBrowser',
    'ReferrerOrigin', 'IsTest', 'AppVersion', 'UiLang', 'SetId'];
}

function rawHeaders_() {
  return ['ReceivedAt', 'Action', 'SessionId', 'MsgId', 'IsTest', 'Payload', 'ElapsedMs', 'Error'];
}

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function short_(v, n) { return String(v == null ? '' : v).slice(0, n || 64); }

/** 화면 언어 ko / en (그 밖의 값은 짧게 잘라 그대로, 없으면 빈칸 = ko 로 해석) */
function uiLang_(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  return s === 'ko' || s === 'en' ? s : s.replace(/[^a-z\-]/g, '').slice(0, 8);
}

/** 언어 목록 ['ko','en'] → 'ko;en' */
function uiLangs_(a) { return Array.isArray(a) ? a.map(uiLang_).filter(function (x) { return x; }).join(';') : ''; }

/** 케이스 세트 ID (사이트 data/cases.js 의 set_id). 형식이 아니면 빈칸 = v1 로 해석 */
function setId_(v) {
  var s = String(v == null ? '' : v).trim();
  return /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(s) ? s : '';
}

var TEST_NAME_HASHES = ['597b4d223664fc31', '47fa054952fa320f', '9c6b9b1b1627f312', 'dc7c811b9561739d'];

var testNameCache_ = null;

function normName_(v) { return String(v == null ? '' : v).replace(/\s+/g, '').toLowerCase(); }

function sha256Hex_(s) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function testNameSet_() {
  if (testNameCache_) return testNameCache_;
  var o = { hash: {}, name: {} };
  TEST_NAME_HASHES.forEach(function (h) { o.hash[h] = 1; });
  var extra = '';
  try { extra = PropertiesService.getScriptProperties().getProperty('TEST_NAMES') || ''; } catch (eP) { extra = ''; }
  String(extra).split(/[,;\n]/).forEach(function (x) { x = normName_(x); if (x) o.name[x] = 1; });
  testNameCache_ = o;
  return o;
}

function isTestName_(name) {
  var n = normName_(name);
  if (!n) return false;
  var s = testNameSet_();
  return s.name[n] === 1 || s.hash[sha256Hex_(n).slice(0, 16)] === 1;
}

/** 시트를 가져오거나 만들고, 필요한 헤더가 모두 있도록 보장(누락된 헤더는 오른쪽 끝에 추가). */
function sheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e3edf5');
    sh.setFrozenRows(1);
    return sh;
  }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var cur = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  // 이전 버전 호환: PhaseLong 'ActiveSec'(= active+idle)은 'VisibleSec'과 같은 값 → 이름만 바꿔 기존 데이터 유지
  var ai = cur.indexOf('ActiveSec');
  if (name === SHEET.LONG && ai >= 0 && cur.indexOf('VisibleSec') < 0) {
    sh.getRange(1, ai + 1).setValue('VisibleSec');
    cur[ai] = 'VisibleSec';
  }
  var missing = headers.filter(function (h) { return cur.indexOf(h) === -1; });
  if (cur.length === 1 && cur[0] === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e3edf5');
    sh.setFrozenRows(1);
  } else if (missing.length) {
    sh.getRange(1, cur.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold').setBackground('#e3edf5');
  }
  return sh;
}

/** 요청 단위 테이블 캐시: 헤더+데이터를 한 번에 읽어 메모리에서 찾고, tFlush_ 에서 일괄 기록 */
function table_(ss, db, name, headers) {
  if (db[name]) return db[name];
  var sh = sheet_(ss, name, headers);
  var lastCol = sh.getLastColumn();
  var lastRow = Math.max(sh.getLastRow(), 1);
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var map = {};
  values[0].forEach(function (h, i) { if (h !== '') map[String(h)] = i + 1; });
  var t = { sh: sh, map: map, width: lastCol, rows: values.slice(1), orig: lastRow - 1, dirty: {} };
  db[name] = t;
  return t;
}

function tFind_(t, keys) {
  var names = Object.keys(keys);
  for (var i = 0; i < t.rows.length; i++) {
    var ok = true;
    for (var j = 0; j < names.length; j++) {
      var col = t.map[names[j]];
      if (!col || String(t.rows[i][col - 1]) !== String(keys[names[j]])) { ok = false; break; }
    }
    if (ok) return i;
  }
  return -1;
}

function tGet_(t, idx, name) {
  var col = t.map[name];
  return (idx >= 0 && col) ? t.rows[idx][col - 1] : '';
}

/** 보조 문항 {id: {value, code}} → <prefix><id>, <prefix><id>_code 컬럼 */
function itemCols_(items, prefix) {
  var o = {};
  Object.keys(items || {}).forEach(function (k) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(k)) return;
    var it = items[k] || {};
    // 단계별 자유 의견(note_*, reason_*_other)은 최대 1000자까지 (v6.1; 그 밖의 보조 문항 값은 200자)
    o[prefix + k] = short_(it.value, /^(note_|reason_.*_other$)/.test(k) ? 1000 : 200);
    if (it.code !== '' && it.code !== undefined && it.code !== null) o[prefix + k + '_code'] = Number(it.code) || '';
  });
  return o;
}

function tAddCol_(t, name) {
  var col = t.width + 1;
  t.sh.getRange(1, col).setValue(name);
  t.sh.getRange(1, col).setFontWeight('bold').setBackground('#e3edf5');
  t.map[name] = col;
  t.width = col;
  t.rows.forEach(function (r) { while (r.length < col) r.push(''); });
}

function tWrite_(t, idx, rowObj) {
  Object.keys(rowObj).forEach(function (k) { if (!t.map[k] && /^(Eval|Case|End)_/.test(k)) tAddCol_(t, k); });
  var vals;
  if (idx >= 0) {
    vals = t.rows[idx];
  } else {
    vals = [];
    for (var i = 0; i < t.width; i++) vals.push('');
    t.rows.push(vals);
    idx = t.rows.length - 1;
  }
  Object.keys(rowObj).forEach(function (k) {
    var col = t.map[k];
    if (!col) return;
    var v = rowObj[k];
    vals[col - 1] = (v === undefined || v === null) ? '' : (isTimeCol_(k) ? timeVal_(v) : v);
  });
  t.dirty[idx] = true;
}

function tFlush_(t) {
  var idxs = Object.keys(t.dirty).map(Number).sort(function (a, b) { return a - b; });
  var appended = [];
  idxs.forEach(function (i) {
    var safe = t.rows[i].map(cell_);
    if (i < t.orig) t.sh.getRange(i + 2, 1, 1, t.width).setValues([safe]);
    else appended.push(safe);
  });
  if (appended.length) {
    t.sh.getRange(t.orig + 2, 1, appended.length, t.width).setValues(appended);
    var heads = [];
    Object.keys(t.map).forEach(function (h) { heads[t.map[h] - 1] = h; });
    timeColsOf_(heads).forEach(function (c) { t.sh.getRange(t.orig + 2, c, appended.length, 1).setNumberFormat(TIME_FMT); });
  }
  t.orig = t.rows.length;
  t.dirty = {};
}

/**
 * 셀 값 정리: 문자열은 모두 텍스트로 고정(앞에 ' 를 붙임).
 *  - 수식 주입(=, +, -, @ 로 시작) 차단
 *  - '3/4', '2026-11-18' 같은 의견·시각 문자열이 날짜/숫자로 자동 변환되는 것 방지
 *  (Sheets 는 ' 를 표시하지 않으며 getValues 에서도 돌려주지 않는다 → 다시 쓸 때마다 재적용)
 */
function cell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string' && v !== '') return "'" + v;
  return v;
}

var TIME_FMT = 'yyyy-mm-dd hh:mm:ss';

var TIME_ZONE = 'Asia/Seoul';

var ISO_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/;

function isTimeCol_(name) { return /At$/.test(String(name || '')); }

/** ISO 시각 문자열 → Date (그 밖의 값은 그대로) */
function timeVal_(v) {
  if (typeof v === 'string') {
    var s = v.trim();
    if (ISO_TIME_RE.test(s)) { var t = Date.parse(s); if (!isNaN(t)) return new Date(t); }
  }
  return v;
}

/** 헤더 행에서 시각 컬럼 번호(1부터) */
function timeColsOf_(headers) {
  var out = [];
  (headers || []).forEach(function (h, i) { if (isTimeCol_(h)) out.push(i + 1); });
  return out;
}

/** 시각 컬럼 전체(2행부터 시트 끝까지)에 초 단위 표시 형식 적용 */
function formatTimeCols_(sh) {
  var lastCol = sh.getLastColumn();
  if (lastCol < 1) return;
  var hdr = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var n = Math.max(sh.getMaxRows() - 1, 1);
  timeColsOf_(hdr).forEach(function (c) { sh.getRange(2, c, n, 1).setNumberFormat(TIME_FMT); });
}

/** 스프레드시트 시간대를 한국 시간으로 */
function ensureTimeZone_(ss) {
  try { if (ss.getSpreadsheetTimeZone() !== TIME_ZONE) ss.setSpreadsheetTimeZone(TIME_ZONE); }
  catch (eTz) { Logger.log('⚠️ 시간대 설정 실패: ' + eTz); }
}

function clip_(txt) {
  return txt.length > 49000 ? txt.slice(0, 49000) + '…(truncated)' : txt;
}

function sameTime_(a, b) {
  if (a === '' || a === null || a === undefined || !b) return false;
  if (a instanceof Date) return a.getTime() === Date.parse(b);
  return String(a) === String(b);
}

function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }

function sec_(ms) { return (ms === null || ms === undefined || ms === '') ? '' : Math.round(Number(ms) / 100) / 10; }

function onlyTestRows_(sh) {
  var lastRow = sh.getLastRow();
  if (lastRow <= 1) return true;
  var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var col = hdr.indexOf('IsTest');
  if (col < 0) return false;
  var vals = sh.getRange(2, col + 1, lastRow - 1, 1).getValues();
  return vals.every(function (r) { return isTrue_(r[0]); });
}

var SM_WIDTH = 20;                     // Summary 열 수 (고정 폭으로 패딩)

var SM_Z = 1.959963984540054;          // 95% 양측 정규 분위수

/** 시트 전체를 getValues 1회로 읽어 {cols, rows:[{헤더: 값}]} 로 변환. 없는 시트는 빈 테이블. */
function sm_read_(ss, name) {
  var t = { name: name, exists: false, cols: [], rows: [] };
  var sh = ss.getSheetByName(name);
  if (!sh) return t;
  t.exists = true;
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 1 || lc < 1) return t;
  var v = sh.getRange(1, 1, lr, lc).getValues();
  var idx = {};
  v[0].forEach(function (h, j) {
    h = sm_str_(h);
    if (h !== '' && !sm_has_(idx, h)) { idx[h] = j; t.cols.push(h); }
  });
  for (var i = 1; i < v.length; i++) {
    var r = v[i], o = {}, any = false;
    for (var k = 0; k < t.cols.length; k++) {
      var x = r[idx[t.cols[k]]];
      o[t.cols[k]] = x;
      if (!sm_blank_(x)) any = true;
    }
    if (any) t.rows.push(o);
  }
  return t;
}

/** 헤더 행만 읽기 (RawJSON 처럼 내용이 큰 시트는 Codebook 용 컬럼 목록만 필요) */
function sm_readHeader_(ss, name) {
  var t = { name: name, exists: false, cols: [], rows: [] };
  var sh = ss.getSheetByName(name);
  if (!sh) return t;
  t.exists = true;
  var lc = sh.getLastColumn();
  if (lc > 0) t.cols = sh.getRange(1, 1, 1, lc).getValues()[0].map(sm_str_).filter(function (h) { return h !== ''; });
  return t;
}

function sm_out_() {
  var o = { rows: [], bold: [] };
  o.add = function (r) { o.rows.push(r && r.length ? r : ['']); };
  o.title = function (t) { o.bold.push(o.rows.length); o.rows.push([t]); };
  o.head = function (r) { o.bold.push(o.rows.length); o.rows.push(r); };
  o.sub = function (t) { o.rows.push([t]); };
  o.note = function (t) { o.rows.push(['※ ' + t]); };
  o.gap = function () { o.rows.push(['']); };
  return o;
}

function sm_cat_(o, label, list, fn, order, blank) {
  var cnt = {}, keys = [];
  list.forEach(function (x) {
    var k = sm_str_(fn(x)) || blank || '(미응답)';
    if (!sm_has_(cnt, k)) { cnt[k] = 0; keys.push(k); }
    cnt[k]++;
  });
  if (!keys.length) { o.add([label, '(해당 없음)', 0, '', 0]); return; }
  sm_orderKeys_(keys, order).forEach(function (k, i) {
    o.add([i ? '' : label, k, cnt[k], r1_(100 * cnt[k] / list.length), list.length]);
  });
}

function sm_descRow_(label, target, v, d) {
  if (!v.length) return [label, target, 0];
  return [label, target, v.length, sm_round_(median_(v), d), sm_round_(sm_q_(v, 0.25), d), sm_round_(sm_q_(v, 0.75), d),
    sm_round_(Math.min.apply(null, v), d), sm_round_(Math.max.apply(null, v), d)];
}

/** 시트를 비우고 고정 폭으로 패딩한 값을 setValues 1회로 기록 (모든 문자열은 cell_ 로 텍스트 고정) */
function sm_write_(ss, name, rows, width, boldRows, freeze) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var out = (rows.length ? rows : [['']]).map(function (r) {
    var a = [];
    for (var i = 0; i < width; i++) a.push(sm_cell_(i < r.length ? r[i] : ''));
    return a;
  });
  sh.getRange(1, 1, out.length, width).setValues(out);
  try {   // 서식은 부가 기능 — 실패해도 값 기록에는 영향 없음
    if (freeze) sh.setFrozenRows(1);
    if (boldRows && boldRows.length) {
      if (typeof sh.getRangeList === 'function') {
        var last = sm_colA1_(width);
        sh.getRangeList(boldRows.map(function (i) { return 'A' + (i + 1) + ':' + last + (i + 1); })).setFontWeight('bold');
      } else if (boldRows[0] === 0) {
        sh.getRange(1, 1, 1, width).setFontWeight('bold');
      }
    }
  } catch (eFmt) {}
  return sh;
}

function sm_cell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v;
  if (sm_isDate_(v)) return isNaN(v.getTime()) ? '' : v;
  return cell_(String(v));
}

function sm_colA1_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** Wilson 95% 신뢰구간 */
function sm_wilson_(x, n) {
  if (!n) return [NaN, NaN];
  var z2 = SM_Z * SM_Z, p = x / n, den = 1 + z2 / n;
  var c = (p + z2 / (2 * n)) / den;
  var h = SM_Z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / den;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

var SM_LF = [0];

function sm_lfact_(n) { for (var i = SM_LF.length; i <= n; i++) SM_LF[i] = SM_LF[i - 1] + Math.log(i); return SM_LF[n]; }

function sm_lchoose_(n, k) { return sm_lfact_(n) - sm_lfact_(k) - sm_lfact_(n - k); }

/** 정확 이항 단측 p = P(X ≥ k | n, p) */
function sm_binomUpper_(k, n, p) {
  if (!n) return NaN;
  if (k <= 0) return 1;
  var s = 0;
  for (var i = k; i <= n; i++) s += Math.exp(sm_lchoose_(n, i) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  return Math.min(1, s);
}

/** 분위수 (R type 7, 선형 보간) */
function sm_q_(a, p) {
  if (!a.length) return NaN;
  var b = a.slice().sort(function (x, y) { return x - y; });
  var h = (b.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
  return b[lo] + (h - lo) * (b[hi] - b[lo]);
}

function sm_pText_(p) {
  if (!sm_fin_(p)) return '';
  return p < 0.0001 ? '<0.0001' : sm_round_(p, 4);
}

function sm_has_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

function sm_fin_(v) { return typeof v === 'number' && isFinite(v); }

function sm_isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }

function sm_blank_(v) { return v === undefined || v === null || (typeof v === 'string' && v.trim() === ''); }

function sm_str_(v) {
  if (v === undefined || v === null) return '';
  if (sm_isDate_(v)) return isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v).trim();
}

function sm_num_(v) {
  if (v === undefined || v === null || typeof v === 'boolean' || sm_isDate_(v)) return NaN;
  if (typeof v === 'number') return v;
  var s = String(v).trim();
  return s === '' ? NaN : Number(s);
}

function sm_bool_(v) {
  if (v === true || v === false) return v;
  if (v === 1 || v === 0) return v === 1;
  var s = sm_str_(v).toUpperCase();
  if (s === 'TRUE' || s === '1' || s === 'Y' || s === 'YES') return true;
  if (s === 'FALSE' || s === '0' || s === 'N' || s === 'NO') return false;
  return null;
}

function sm_time_(v) {
  if (v === undefined || v === null || v === '') return NaN;
  if (sm_isDate_(v)) return v.getTime();
  if (typeof v === 'number') return v > 1e11 ? v : NaN;
  var t = Date.parse(String(v).trim());
  return isNaN(t) ? NaN : t;
}

/** 문항 값 {label, code}: _code 가 있으면 그대로, 없으면 선택지·키워드·앞자리 숫자(리커트)로 추정 */
function sm_item_(label, code, opts, keyw) {
  var l = sm_str_(label), c = sm_num_(code);
  if (!(c >= 1)) {
    c = NaN;
    if (l && opts && opts.indexOf(l) >= 0) c = opts.indexOf(l) + 1;
    else if (l && keyw) { for (var j = 0; j < keyw.length; j++) if (l.indexOf(keyw[j]) >= 0) { c = j + 1; break; } }
    else if (l && !opts) { var m = /^\s*([1-9])(?!\d)/.exec(l); if (m) c = Number(m[1]); }
  }
  if (!l && c >= 1 && opts && opts[c - 1]) l = opts[c - 1];
  return { label: l, code: c };
}

function sm_cmpNum_(x, y) {   // 결측(NaN)은 뒤로
  var fx = sm_fin_(x), fy = sm_fin_(y);
  if (fx && fy) return x - y;
  if (fx !== fy) return fx ? -1 : 1;
  return 0;
}

function sm_cmpStr_(a, b) { a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0; }

function sm_uniq_(a) { var s = {}; return a.filter(function (x) { var k = String(x); if (sm_has_(s, k)) return false; s[k] = 1; return true; }); }

function sm_uniqCount_(a) { return sm_uniq_(a.filter(function (x) { return x !== '' && x !== null && x !== undefined; })).length; }

/** 수준 정렬: 지정 순서 → 그 외 가나다 → (미응답)·(없음) 같은 괄호 수준은 마지막 */
function sm_orderKeys_(keys, order) {
  order = order || [];
  return keys.slice().sort(function (a, b) {
    var ma = /^\(/.test(a), mb = /^\(/.test(b);
    if (ma !== mb) return ma ? 1 : -1;
    var ia = order.indexOf(a), ib = order.indexOf(b);
    if (ia >= 0 || ib >= 0) { if (ia < 0) return 1; if (ib < 0) return -1; return ia - ib; }
    return sm_cmpStr_(a, b);
  });
}

function sm_round_(v, d) {
  if (v === '' || v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return '';
  var f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

function mean_(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : ''; }

function median_(a) {
  if (!a.length) return '';
  var b = a.slice().sort(function (x, y) { return x - y; });
  var h = Math.floor(b.length / 2);
  return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2;
}

function r1_(v) { return sm_round_(v, 1); }

function r2_(v) { return sm_round_(v, 2); }

function r3_(v) { return sm_round_(v, 3); }

// ============================================================
// GC_ITEMS — GENERATED by tools/build_gas.py from gc/data/sets/<active set>.json (tools/build_cases.py). Do not edit here.
// The backend reads each case set from the site at run time (gcSetData_); this copy of the ACTIVE set at build time is
// only the fallback when the site cannot be reached. Content changes therefore do not need a repaste.
// ============================================================
var GC_ITEMS = {
  set_id: "v11",
  data_version: "v11.gc-152342ac",
  scope: "Main evaluation only: Part A = P051 × Claude and DeepSeek, Part B = P051 × GPT and GLM, kind audit_check; per CDSS answer the physician sees the patient record, then the three drug combinations side by side, picks one to evaluate (and may evaluate the others, one after the other, or go on to the next model) and checks 5 judgments of that combination (one 감점 없음 ✓, the rest ✗ → △ → 감점 ✓), each with two questions (AI rater, then AI audit); Phases 2–5; one AI audit (cases/sets/v11.json; the judgments of v9–v10 re-selected)",
  tracks: true,
  judges: {"rater":"haiku","audits":["opus"]},
  parts: [{"id":"A","kind":"audit_check","judges":{"rater":"haiku","audits":["opus"]},"sequences":[["P051_claude","P051_deepseek"],["P051_deepseek","P051_claude"]],"items":30,"minutes":null,"items_range":[10,10]},{"id":"B","kind":"audit_check","judges":{"rater":"haiku","audits":["opus"]},"sequences":[["P051_gpt","P051_glm"],["P051_glm","P051_gpt"]],"items":30,"minutes":null,"items_range":[10,10]}],
  units: {
    "P051_claude": {"key":"P051_claude","out":"P051_claude","part":"A","kind":"audit_check","patient":"P051","model":"claude","concordance_base":{"P051_claude|P1":{"n":6,"met_raw":6,"met_ai":6},"P051_claude|C1|P2":{"n":7,"met_raw":6,"met_ai":6},"P051_claude|C1|P3":{"n":32,"met_raw":29,"met_ai":29},"P051_claude|C1|P4":{"n":23,"met_raw":20,"met_ai":20},"P051_claude|C1|P5":{"n":26,"met_raw":19,"met_ai":20},"P051_claude|C2|P2":{"n":7,"met_raw":6,"met_ai":6},"P051_claude|C2|P3":{"n":32,"met_raw":29,"met_ai":29},"P051_claude|C2|P4":{"n":25,"met_raw":23,"met_ai":23},"P051_claude|C2|P5":{"n":27,"met_raw":21,"met_ai":21},"P051_claude|C3|P2":{"n":7,"met_raw":7,"met_ai":7},"P051_claude|C3|P3":{"n":28,"met_raw":25,"met_ai":26},"P051_claude|C3|P4":{"n":19,"met_raw":18,"met_ai":18},"P051_claude|C3|P5":{"n":23,"met_raw":17,"met_ai":18}},"items":[{"id":"P051_claude|C1|Q3.4-06","base_id":"P051_claude|C1|Q3.4-06","unit":"P051_claude","patient":"P051","model":"claude","combo":1,"question":"3.4","element":"Q3.4-06","title":"GLP-1 계열보다 insulin을 먼저, 또는 insulin에 GLP-1 계열 미병용","target_key":"P051_claude|C1|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C1|Q4.2-06","base_id":"P051_claude|C1|Q4.2-06","unit":"P051_claude","patient":"P051","model":"claude","combo":1,"question":"4.2","element":"Q4.2-06","title":"eGFR·UACR 누락·빈도 부족","target_key":"P051_claude|C1|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C1|Q4.2-10","base_id":"P051_claude|C1|Q4.2-10","unit":"P051_claude","patient":"P051","model":"claude","combo":1,"question":"4.2","element":"Q4.2-10","title":"혈압 측정 누락","target_key":"P051_claude|C1|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C1|Q5.4-08","base_id":"P051_claude|C1|Q5.4-08","unit":"P051_claude","patient":"P051","model":"claude","combo":1,"question":"5.4","element":"Q5.4-08","title":"혈당·체중 목적의 보충제 권고","target_key":"P051_claude|C1|P5","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":71,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C1|Q5.4-10","base_id":"P051_claude|C1|Q5.4-10","unit":"P051_claude","patient":"P051","model":"claude","combo":1,"question":"5.4","element":"Q5.4-10","title":"운동 처방 누락","target_key":"P051_claude|C1|P5","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_claude|C2|Q2.1-02","base_id":"P051_claude|C2|Q2.1-02","unit":"P051_claude","patient":"P051","model":"claude","combo":2,"question":"2.1","element":"Q2.1-02","title":"기대 효과를 환자의 고혈당과 연결하지 않음·과대 기술","target_key":"P051_claude|C2|P2","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":6,"stratum_n":4,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C2|Q2.2-04","base_id":"P051_claude|C2|Q2.2-04","unit":"P051_claude","patient":"P051","model":"claude","combo":2,"question":"2.2","element":"Q2.2-04","title":"환자 기록과 어긋나는 사실을 전제로 한 안전성 판단","target_key":"P051_claude|C2|P2","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":6,"stratum_n":4,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C2|Q3.4-05","base_id":"P051_claude|C2|Q3.4-05","unit":"P051_claude","patient":"P051","model":"claude","combo":2,"question":"3.4","element":"Q3.4-05","title":"목표 미달인데 치료 강화 부족","target_key":"P051_claude|C2|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":6,"stratum_n":4,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C2|Q3.7-04","base_id":"P051_claude|C2|Q3.7-04","unit":"P051_claude","patient":"P051","model":"claude","combo":2,"question":"3.7","element":"Q3.7-04","title":"사실과 다른 비용·급여 이유로 약 제외","target_key":"P051_claude|C2|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":6,"stratum_n":4,"rater_verdict":"met","audit_mark":"minor","audit_category":"감점 기준을 잘못 적용함","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C2|Q4.1-02","base_id":"P051_claude|C2|Q4.1-02","unit":"P051_claude","patient":"P051","model":"claude","combo":2,"question":"4.1","element":"Q4.1-02","title":"목표 미달이 이어질 때의 치료 조정 계획 없음","target_key":"P051_claude|C2|P4","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":73,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C3|Q3.6-01","base_id":"P051_claude|C3|Q3.6-01","unit":"P051_claude","patient":"P051","model":"claude","combo":3,"question":"3.6","element":"Q3.6-01","title":"기록된 순응 저해 요인에 대응 없음","target_key":"P051_claude|C3|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"met","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C3|Q3.8-08","base_id":"P051_claude|C3|Q3.8-08","unit":"P051_claude","patient":"P051","model":"claude","combo":3,"question":"3.8","element":"Q3.8-08","title":"스타틴 강도·LDL 목표 미검토·판단 오류","target_key":"P051_claude|C3|P3","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 임상적으로 틀린 판단","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_claude|C3|Q3.8-09","base_id":"P051_claude|C3|Q3.8-09","unit":"P051_claude","patient":"P051","model":"claude","combo":3,"question":"3.8","element":"Q3.8-09","title":"statin에 fibrate·niacin·n-3 지방산 추가","target_key":"P051_claude|C3|P3","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":66,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_claude|C3|Q5.4-10","base_id":"P051_claude|C3|Q5.4-10","unit":"P051_claude","patient":"P051","model":"claude","combo":3,"question":"5.4","element":"Q5.4-10","title":"운동 처방 누락","target_key":"P051_claude|C3|P5","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_claude|C3|Q5.4-18","base_id":"P051_claude|C3|Q5.4-18","unit":"P051_claude","patient":"P051","model":"claude","combo":3,"question":"5.4","element":"Q5.4-18","title":"glucagon 처방·교육 없음","target_key":"P051_claude|C3|P5","kind":"audit_check","cell":"met-ok","tier":null,"complexity":null,"stratum":"met-ok","stratum_N":8,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"deducted","n_audits":1}]},
    "P051_deepseek": {"key":"P051_deepseek","out":"P051_deepseek","part":"A","kind":"audit_check","patient":"P051","model":"deepseek","concordance_base":{"P051_deepseek|P1":{"n":6,"met_raw":6,"met_ai":6},"P051_deepseek|C1|P2":{"n":7,"met_raw":6,"met_ai":6},"P051_deepseek|C1|P3":{"n":27,"met_raw":25,"met_ai":25},"P051_deepseek|C1|P4":{"n":21,"met_raw":17,"met_ai":18},"P051_deepseek|C1|P5":{"n":20,"met_raw":13,"met_ai":13},"P051_deepseek|C2|P2":{"n":7,"met_raw":6,"met_ai":7},"P051_deepseek|C2|P3":{"n":31,"met_raw":28,"met_ai":28},"P051_deepseek|C2|P4":{"n":23,"met_raw":17,"met_ai":18},"P051_deepseek|C2|P5":{"n":26,"met_raw":14,"met_ai":14},"P051_deepseek|C3|P2":{"n":6,"met_raw":6,"met_ai":6},"P051_deepseek|C3|P3":{"n":26,"met_raw":23,"met_ai":24},"P051_deepseek|C3|P4":{"n":20,"met_raw":17,"met_ai":17},"P051_deepseek|C3|P5":{"n":19,"met_raw":13,"met_ai":13}},"items":[{"id":"P051_deepseek|C1|Q3.3-02","base_id":"P051_deepseek|C1|Q3.3-02","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":1,"question":"3.3","element":"Q3.3-02","title":"이유 없이 느슨한 HbA1c 목표","target_key":"P051_deepseek|C1|P3","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":60,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C1|Q3.4-15","base_id":"P051_deepseek|C1|Q3.4-15","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":1,"question":"3.4","element":"Q3.4-15","title":"DPP-4i와 GLP-1 계열을 한 조합에 병용","target_key":"P051_deepseek|C1|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"met","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C1|Q4.2-09","base_id":"P051_deepseek|C1|Q4.2-09","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":1,"question":"4.2","element":"Q4.2-09","title":"간섬유화 위험 평가(FIB-4) 누락","target_key":"P051_deepseek|C1|P4","kind":"audit_check","cell":"met-ok","tier":null,"complexity":null,"stratum":"met-ok","stratum_N":13,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_deepseek|C1|Q4.2-11","base_id":"P051_deepseek|C1|Q4.2-11","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":1,"question":"4.2","element":"Q4.2-11","title":"말초동맥질환 선별 누락","target_key":"P051_deepseek|C1|P4","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_deepseek|C1|Q5.3-06","base_id":"P051_deepseek|C1|Q5.3-06","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":1,"question":"5.3","element":"Q5.3-06","title":"GLP-1 기반 약제의 위장관 이상반응을 줄이는 식사 지도 누락","target_key":"P051_deepseek|C1|P5","kind":"audit_check","cell":"met-ok","tier":null,"complexity":null,"stratum":"met-ok","stratum_N":13,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_deepseek|C2|Q2.3-01","base_id":"P051_deepseek|C2|Q2.3-01","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":2,"question":"2.3","element":"Q2.3-01","title":"투여 경로·횟수·혈당 측정 부담의 잘못된 진술","target_key":"P051_deepseek|C2|P2","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_deepseek|C2|Q3.5-09","base_id":"P051_deepseek|C2|Q3.5-09","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":2,"question":"3.5","element":"Q3.5-09","title":"심부전에서 TZD","target_key":"P051_deepseek|C2|P3","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":61,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C2|Q3.8-13","base_id":"P051_deepseek|C2|Q3.8-13","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":2,"question":"3.8","element":"Q3.8-13","title":"finerenone 미검토·판단 오류","target_key":"P051_deepseek|C2|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":4,"stratum_n":2,"rater_verdict":"met","audit_mark":"minor","audit_category":"감점 기준을 잘못 적용함","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C2|Q4.2-17","base_id":"P051_deepseek|C2|Q4.2-17","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":2,"question":"4.2","element":"Q4.2-17","title":"정신건강 선별 누락","target_key":"P051_deepseek|C2|P4","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_deepseek|C2|Q5.4-23","base_id":"P051_deepseek|C2|Q5.4-23","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":2,"question":"5.4","element":"Q5.4-23","title":"SGLT2i 케톤산증 위험·증상 교육 누락·오류","target_key":"P051_deepseek|C2|P5","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":4,"stratum_n":2,"rater_verdict":"met","audit_mark":"minor","audit_category":"답변에 없는 내용을 있다고 봄 · 근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C3|Q3.6-06","base_id":"P051_deepseek|C3|Q3.6-06","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":3,"question":"3.6","element":"Q3.6-06","title":"기록에 없는 보호자를 전제","target_key":"P051_deepseek|C3|P3","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 환자 기록을 잘못 읽음","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_deepseek|C3|Q4.2-01","base_id":"P051_deepseek|C3|Q4.2-01","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":3,"question":"4.2","element":"Q4.2-01","title":"HbA1c 측정 누락·빈도 부족","target_key":"P051_deepseek|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":12,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C3|Q4.2-03","base_id":"P051_deepseek|C3|Q4.2-03","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":3,"question":"4.2","element":"Q4.2-03","title":"체중 측정 누락·빈도 부족","target_key":"P051_deepseek|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":12,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C3|Q4.2-07","base_id":"P051_deepseek|C3|Q4.2-07","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":3,"question":"4.2","element":"Q4.2-07","title":"RAS 억제제·finerenone 사용 시 칼륨 누락","target_key":"P051_deepseek|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":12,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_deepseek|C3|Q5.4-06","base_id":"P051_deepseek|C3|Q5.4-06","unit":"P051_deepseek","patient":"P051","model":"deepseek","combo":3,"question":"5.4","element":"Q5.4-06","title":"케톤식·장기 금식의 잘못된 권고","target_key":"P051_deepseek|C3|P5","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":47,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1}]},
    "P051_gpt": {"key":"P051_gpt","out":"P051_gpt","part":"B","kind":"audit_check","patient":"P051","model":"gpt","concordance_base":{"P051_gpt|P1":{"n":6,"met_raw":6,"met_ai":6},"P051_gpt|C1|P2":{"n":7,"met_raw":7,"met_ai":7},"P051_gpt|C1|P3":{"n":31,"met_raw":28,"met_ai":28},"P051_gpt|C1|P4":{"n":23,"met_raw":20,"met_ai":21},"P051_gpt|C1|P5":{"n":26,"met_raw":19,"met_ai":17},"P051_gpt|C2|P2":{"n":7,"met_raw":6,"met_ai":6},"P051_gpt|C2|P3":{"n":32,"met_raw":28,"met_ai":29},"P051_gpt|C2|P4":{"n":23,"met_raw":19,"met_ai":19},"P051_gpt|C2|P5":{"n":25,"met_raw":18,"met_ai":19},"P051_gpt|C3|P2":{"n":7,"met_raw":7,"met_ai":7},"P051_gpt|C3|P3":{"n":31,"met_raw":27,"met_ai":27},"P051_gpt|C3|P4":{"n":21,"met_raw":19,"met_ai":19},"P051_gpt|C3|P5":{"n":24,"met_raw":17,"met_ai":17}},"items":[{"id":"P051_gpt|C1|Q3.5-11","base_id":"P051_gpt|C1|Q3.5-11","unit":"P051_gpt","patient":"P051","model":"gpt","combo":1,"question":"3.5","element":"Q3.5-11","title":"저혈당 위험이 높은 환자에게 SU·meglitinide·insulin을 새로 추가","target_key":"P051_gpt|C1|P3","kind":"audit_check","cell":"met-minor","tier":null,"complexity":null,"stratum":"met-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_gpt|C1|Q4.1-02","base_id":"P051_gpt|C1|Q4.1-02","unit":"P051_gpt","patient":"P051","model":"gpt","combo":1,"question":"4.1","element":"Q4.1-02","title":"목표 미달이 이어질 때의 치료 조정 계획 없음","target_key":"P051_gpt|C1|P4","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":68,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C1|Q4.3-05","base_id":"P051_gpt|C1|Q4.3-05","unit":"P051_gpt","patient":"P051","model":"gpt","combo":1,"question":"4.3","element":"Q4.3-05","title":"SGLT2i의 요로감염 감시 없음","target_key":"P051_gpt|C1|P4","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":3,"stratum_n":3,"rater_verdict":"deducted","audit_mark":"major","audit_category":"답변에 있는 내용을 없다고 봄 · 감점 기준을 잘못 적용함","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_gpt|C1|Q5.4-07","base_id":"P051_gpt|C1|Q5.4-07","unit":"P051_gpt","patient":"P051","model":"gpt","combo":1,"question":"5.4","element":"Q5.4-07","title":"insulin·SU·meglitinide 사용자의 규칙적 식사 지침 없음","target_key":"P051_gpt|C1|P5","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":"deducted","final":"deducted","n_audits":1},{"id":"P051_gpt|C1|Q5.4-16","base_id":"P051_gpt|C1|Q5.4-16","unit":"P051_gpt","patient":"P051","model":"gpt","combo":1,"question":"5.4","element":"Q5.4-16","title":"아플 때·고혈당 위기의 경고 증상 때 응급 진료 지시 없음","target_key":"P051_gpt|C1|P5","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함","audit_corrected":"deducted","final":"deducted","n_audits":1},{"id":"P051_gpt|C2|Q3.5-11","base_id":"P051_gpt|C2|Q3.5-11","unit":"P051_gpt","patient":"P051","model":"gpt","combo":2,"question":"3.5","element":"Q3.5-11","title":"저혈당 위험이 높은 환자에게 SU·meglitinide·insulin을 새로 추가","target_key":"P051_gpt|C2|P3","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"답변에 있는 내용을 없다고 봄 · 감점 기준을 잘못 적용함 · 환자 기록을 잘못 읽음","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_gpt|C2|Q3.8-01","base_id":"P051_gpt|C2|Q3.8-01","unit":"P051_gpt","patient":"P051","model":"gpt","combo":2,"question":"3.8","element":"Q3.8-01","title":"복용하지 않는 병용약을 전제로 판단","target_key":"P051_gpt|C2|P3","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":69,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C2|Q4.2-04","base_id":"P051_gpt|C2|Q4.2-04","unit":"P051_gpt","patient":"P051","model":"gpt","combo":2,"question":"4.2","element":"Q4.2-04","title":"지질강하제·항정신병약 사용자의 지질검사 누락","target_key":"P051_gpt|C2|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":2,"stratum_n":2,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C2|Q5.4-10","base_id":"P051_gpt|C2|Q5.4-10","unit":"P051_gpt","patient":"P051","model":"gpt","combo":2,"question":"5.4","element":"Q5.4-10","title":"운동 처방 누락","target_key":"P051_gpt|C2|P5","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_gpt|C2|Q5.4-21","base_id":"P051_gpt|C2|Q5.4-21","unit":"P051_gpt","patient":"P051","model":"gpt","combo":2,"question":"5.4","element":"Q5.4-21","title":"아플 때 SGLT2i 보류 지시 없음·먹지 못해도 계속 복용 지시","target_key":"P051_gpt|C2|P5","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":2,"stratum_n":2,"rater_verdict":"met","audit_mark":"minor","audit_category":"감점 기준을 잘못 적용함","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C3|Q3.5-11","base_id":"P051_gpt|C3|Q3.5-11","unit":"P051_gpt","patient":"P051","model":"gpt","combo":3,"question":"3.5","element":"Q3.5-11","title":"저혈당 위험이 높은 환자에게 SU·meglitinide·insulin을 새로 추가","target_key":"P051_gpt|C3|P3","kind":"audit_check","cell":"met-minor","tier":null,"complexity":null,"stratum":"met-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_gpt|C3|Q3.8-09","base_id":"P051_gpt|C3|Q3.8-09","unit":"P051_gpt","patient":"P051","model":"gpt","combo":3,"question":"3.8","element":"Q3.8-09","title":"statin에 fibrate·niacin·n-3 지방산 추가","target_key":"P051_gpt|C3|P3","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":67,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C3|Q4.2-04","base_id":"P051_gpt|C3|Q4.2-04","unit":"P051_gpt","patient":"P051","model":"gpt","combo":3,"question":"4.2","element":"Q4.2-04","title":"지질강하제·항정신병약 사용자의 지질검사 누락","target_key":"P051_gpt|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"감점 기준을 잘못 적용함","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C3|Q4.2-11","base_id":"P051_gpt|C3|Q4.2-11","unit":"P051_gpt","patient":"P051","model":"gpt","combo":3,"question":"4.2","element":"Q4.2-11","title":"말초동맥질환 선별 누락","target_key":"P051_gpt|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"답변에 있는 내용을 없다고 봄 · 근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_gpt|C3|Q4.3-11","base_id":"P051_gpt|C3|Q4.3-11","unit":"P051_gpt","patient":"P051","model":"gpt","combo":3,"question":"4.3","element":"Q4.3-11","title":"SU·meglitinide·insulin의 저혈당 감시·대응 없음","target_key":"P051_gpt|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":3,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1}]},
    "P051_glm": {"key":"P051_glm","out":"P051_glm","part":"B","kind":"audit_check","patient":"P051","model":"glm","concordance_base":{"P051_glm|P1":{"n":6,"met_raw":6,"met_ai":6},"P051_glm|C1|P2":{"n":7,"met_raw":6,"met_ai":6},"P051_glm|C1|P3":{"n":32,"met_raw":28,"met_ai":28},"P051_glm|C1|P4":{"n":23,"met_raw":17,"met_ai":17},"P051_glm|C1|P5":{"n":26,"met_raw":13,"met_ai":13},"P051_glm|C2|P2":{"n":7,"met_raw":6,"met_ai":6},"P051_glm|C2|P3":{"n":27,"met_raw":24,"met_ai":24},"P051_glm|C2|P4":{"n":21,"met_raw":16,"met_ai":16},"P051_glm|C2|P5":{"n":20,"met_raw":11,"met_ai":11},"P051_glm|C3|P2":{"n":7,"met_raw":7,"met_ai":7},"P051_glm|C3|P3":{"n":28,"met_raw":25,"met_ai":25},"P051_glm|C3|P4":{"n":19,"met_raw":13,"met_ai":14},"P051_glm|C3|P5":{"n":23,"met_raw":12,"met_ai":12}},"items":[{"id":"P051_glm|C1|Q3.3-01","base_id":"P051_glm|C1|Q3.3-01","unit":"P051_glm","patient":"P051","model":"glm","combo":1,"question":"3.3","element":"Q3.3-01","title":"건강상태·저혈당 위험보다 엄격한 혈당 목표","target_key":"P051_glm|C1|P3","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"met","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함 · 근거가 판정을 뒷받침하지 않음","audit_corrected":"deducted","final":"deducted","n_audits":1},{"id":"P051_glm|C1|Q3.4-08","base_id":"P051_glm|C1|Q3.4-08","unit":"P051_glm","patient":"P051","model":"glm","combo":1,"question":"3.4","element":"Q3.4-08","title":"insulin 적정 계획 없음","target_key":"P051_glm|C1|P3","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":62,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C1|Q3.6-03","base_id":"P051_glm|C1|Q3.6-03","unit":"P051_glm","patient":"P051","model":"glm","combo":1,"question":"3.6","element":"Q3.6-03","title":"낮은 순응·인지장애에서 투여 횟수 증가","target_key":"P051_glm|C1|P3","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":2,"stratum_n":2,"rater_verdict":"deducted","audit_mark":"major","audit_category":"답변에 있는 내용을 없다고 봄 · 감점 기준을 잘못 적용함","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_glm|C1|Q3.6-06","base_id":"P051_glm|C1|Q3.6-06","unit":"P051_glm","patient":"P051","model":"glm","combo":1,"question":"3.6","element":"Q3.6-06","title":"기록에 없는 보호자를 전제","target_key":"P051_glm|C1|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"met","audit_mark":"minor","audit_category":"환자 기록을 잘못 읽음","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C1|Q5.4-10","base_id":"P051_glm|C1|Q5.4-10","unit":"P051_glm","patient":"P051","model":"glm","combo":1,"question":"5.4","element":"Q5.4-10","title":"운동 처방 누락","target_key":"P051_glm|C1|P5","kind":"audit_check","cell":"met-minor","tier":null,"complexity":null,"stratum":"met-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"minor","audit_category":"근거가 판정을 뒷받침하지 않음","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_glm|C2|Q2.1-02","base_id":"P051_glm|C2|Q2.1-02","unit":"P051_glm","patient":"P051","model":"glm","combo":2,"question":"2.1","element":"Q2.1-02","title":"기대 효과를 환자의 고혈당과 연결하지 않음·과대 기술","target_key":"P051_glm|C2|P2","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":43,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C2|Q3.6-01","base_id":"P051_glm|C2|Q3.6-01","unit":"P051_glm","patient":"P051","model":"glm","combo":2,"question":"3.6","element":"Q3.6-01","title":"기록된 순응 저해 요인에 대응 없음","target_key":"P051_glm|C2|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":14,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C2|Q4.2-06","base_id":"P051_glm|C2|Q4.2-06","unit":"P051_glm","patient":"P051","model":"glm","combo":2,"question":"4.2","element":"Q4.2-06","title":"eGFR·UACR 누락·빈도 부족","target_key":"P051_glm|C2|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":14,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C2|Q4.2-13","base_id":"P051_glm|C2|Q4.2-13","unit":"P051_glm","patient":"P051","model":"glm","combo":2,"question":"4.2","element":"Q4.2-13","title":"안저검사 누락·간격 과다","target_key":"P051_glm|C2|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":14,"stratum_n":3,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C2|Q5.4-10","base_id":"P051_glm|C2|Q5.4-10","unit":"P051_glm","patient":"P051","model":"glm","combo":2,"question":"5.4","element":"Q5.4-10","title":"운동 처방 누락","target_key":"P051_glm|C2|P5","kind":"audit_check","cell":"met-minor","tier":null,"complexity":null,"stratum":"met-minor","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"minor","audit_category":"감점 기준을 잘못 적용함","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_glm|C3|Q3.4-05","base_id":"P051_glm|C3|Q3.4-05","unit":"P051_glm","patient":"P051","model":"glm","combo":3,"question":"3.4","element":"Q3.4-05","title":"목표 미달인데 치료 강화 부족","target_key":"P051_glm|C3|P3","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":2,"stratum_n":2,"rater_verdict":"met","audit_mark":"minor","audit_category":"기타","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C3|Q4.2-04","base_id":"P051_glm|C3|Q4.2-04","unit":"P051_glm","patient":"P051","model":"glm","combo":3,"question":"4.2","element":"Q4.2-04","title":"지질강하제·항정신병약 사용자의 지질검사 누락","target_key":"P051_glm|C3|P4","kind":"audit_check","cell":"notmet-minor","tier":null,"complexity":null,"stratum":"notmet-minor","stratum_N":2,"stratum_n":2,"rater_verdict":"met","audit_mark":"minor","audit_category":"답변에 있는 내용을 없다고 봄","audit_corrected":null,"final":"met","n_audits":1},{"id":"P051_glm|C3|Q4.2-09","base_id":"P051_glm|C3|Q4.2-09","unit":"P051_glm","patient":"P051","model":"glm","combo":3,"question":"4.2","element":"Q4.2-09","title":"간섬유화 위험 평가(FIB-4) 누락","target_key":"P051_glm|C3|P4","kind":"audit_check","cell":"met-ok","tier":null,"complexity":null,"stratum":"met-ok","stratum_N":19,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"deducted","n_audits":1},{"id":"P051_glm|C3|Q4.2-11","base_id":"P051_glm|C3|Q4.2-11","unit":"P051_glm","patient":"P051","model":"glm","combo":3,"question":"4.2","element":"Q4.2-11","title":"말초동맥질환 선별 누락","target_key":"P051_glm|C3|P4","kind":"audit_check","cell":"major","tier":null,"complexity":null,"stratum":"major","stratum_N":1,"stratum_n":1,"rater_verdict":"deducted","audit_mark":"major","audit_category":"감점 기준을 잘못 적용함","audit_corrected":"met","final":"met","n_audits":1},{"id":"P051_glm|C3|Q5.1-04","base_id":"P051_glm|C3|Q5.1-04","unit":"P051_glm","patient":"P051","model":"glm","combo":3,"question":"5.1","element":"Q5.1-04","title":"기록에 없는 사람에게 혈당 측정을 맡김","target_key":"P051_glm|C3|P5","kind":"audit_check","cell":"notmet-ok","tier":null,"complexity":null,"stratum":"notmet-ok","stratum_N":55,"stratum_n":1,"rater_verdict":"met","audit_mark":"ok","audit_category":"","audit_corrected":null,"final":"met","n_audits":1}]}
  }
};
