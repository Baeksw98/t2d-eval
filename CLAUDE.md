# t2d-eval — working notes for Claude

## What this repo is
- Static site on GitHub Pages (`eval.asclep.org`, branch `main`) + Google Apps Script backends. It is a **living benchmark**:
  new cases and models plug into fixed instruments through versioned case sets (see "Case pipeline").
- `/` = landing page: what the benchmark is + choose an evaluation (GC or CA), with an '이어서 하기' banner when this browser has an
  unfinished evaluation (CA case/final: two actions, 이어서 하기 → `ca/` and 처음부터 다시 → `ca/?restart=1`; GC eval/final likewise:
  `gc/?resume=1` / `gc/?restart=1` — a session of an archived GC set: 이어서 하기 → plain `gc/`, which asks; an archived next-Part draft:
  「가이드라인 부합도 검증 방식이 바뀌었습니다」 → `gc/`; preview sessions are not listed —, site `gc-v7.0`, see "GC restart"). Both cards
  start over: the GC card links to `gc/?restart=1` (PI request 2026-12-06 「이어서 하기를 누르는 게 아니면 … 무조건 다 초기화되어서
  새로 시작」 + 「완전 초기화」 for a finished session too). **Since site `gc-v11.7` (PI 2026-12-22) a GC session in progress (`eval` /
  `final`) is asked about first** — the card (and the banner's 처음부터 다시) shows 「하던 검증이 있습니다」 → 「이어서 하기」 / 「처음부터 다시
  하기」 (+ confirm) = the result below, and the card shows no hint then (`gc.js` `CARD_ASK`; `e2e_gc_v11.js --run=card-ask|be-card-ask`).
  Otherwise whatever GC state of any set is stored — finished (`done`), a
  next-Part draft, a stopped start, a parked old-method session — is cleared without a question, unsent answers kept and sent, and
  the start screen is BLANK (nothing prefilled, no Part marked done, no link — the same physician may take Part A again; only
  `restart_of` from an unfinished session and the evaluator id for the same name are kept, never shown); hint 「누르면 처음부터 새로
  시작합니다」 `#pcGcRestart` while one is stored; plain `/gc/` still asks; contract "Restart" → Landing / Links).
  The CA card links to
  `ca/?restart=1` (PI request 2026-11-24: start over). **Since site `ca-v4.7` (PI 2026-12-22 — residents who re-scanned the QR and
  tapped the card lost their evaluation in progress) `app.js` first asks** 「하던 평가가 있습니다」 'Type A · 케이스 1/2' →
  「이어서 하기」 (resumes, as plain `/ca/`) / 「처음부터 다시 하기」 when the stored session is at `case` / `final` (`askRestart`, a
  blocking dialog `#askRestart` shown before the app boots; the banner's 처음부터 다시 asks too; no question for a new visitor, an
  `intro` state or a finished session; `?restart=1` stays in the URL until a button is tapped). 처음부터 다시 하기 = the former
  behaviour: `app.js` clears the unfinished CA session, moves its
  unsent outbox to `t2d-ca:T2D-CA-2026:v3:unsent` (sent on the next `/ca/` visit), keeps a finished (`done`) session (other-Type
  continuation), and the next session's `entry.restart_of` = the cleared session id (RawJSON only). Plain `/ca/` and reloads still resume
  without a question. The CA card no longer shows the hint `#pcCaRestart` (`assets/site.js?v=2026-12-22.r13`). `tools/e2e_restart.js`.
  Source: root `index.html`. Root URLs that target CA (`?type=`, `?reset=1`, `?test=1` with no track param,
  `?track=ca`) go straight to `/ca/` keeping query+hash; `?track=gc` → `/gc/`. The printed CA QR (`/?src=qr`) opens the landing.
- `/ca/` = clinical acceptability (CA) evaluation. Treat it as LIVE with real physicians: any push to `main` reaches respondents immediately.
  Source: `ca/index.html`, which loads the root `app.js`, `config.js`, `styles.css`, `data/cases.js`, `data/design.js` via `../`.
  Backend source: `gas/src/*.gs`. It moved from `/` in v3.5 with the same localStorage keys (`t2d-ca:T2D-CA-2026:v3`, `t2d-ca:device`)
  and payloads, so sessions started at `/` resume at `/ca/`. `/a/`, `/b/` → `/ca/?type=A|B`.
- `/gc/` = guideline-concordance (GC) physician validation. It runs as its own evaluation procedure, with its own Apps Script project
  and its own spreadsheet. Source: `gc/*`. Backend source: `gas/gc/*.gs`. It shares the root `styles.css`, `data/cases.js`, `data/design.js`.
- `/about/` = About the benchmark (`about/*`), a standalone page (no participation content, no paper title). Landing + About share
  `site.css` and `assets/*` (not `styles.css`).
- `/qr/` = QR hub (`qr/index.html`, shared code `qr/qr.js` + `qr/qr.css`, same header as the landing page;
  per-track pages `qr/main/`, `qr/ca/`, `qr/gc/`; images from `tools/make_qr.py` + `tools/render_qr_assets.js`).
  While `T2D_FEATURES.gc` is false the hub shows only the main + CA QR codes and the main card/poster/message use the `qr.main1.*`
  texts (CA only). GC opened 2026-12-02: `qr/main-*` and `qr/gc-*` re-rendered (both evaluations; GC = one Part → the `.one` texts).
  Re-rendered for GC set v7 (2026-12-05: times; `qr/main-card.png` shows no time — and, when the active GC Parts are `audit_check`,
  the `qr.gc.*.ak` step 3 / message texts; `qr.js` `gcInfo().ak`; only `qr/gc-poster-a4.pdf` shows the steps) and again for site v7.1
  (2026-12-07: Part A 약 30–60분 · B 약 30–55분; texts: choose a regimen per model, then two questions per judgment — agree with the
  AI rater, then with the AI audit; `i18n/qr.js?v=2026-12-07.q6`) and for set v8 (2026-12-07: Part A · B 약 40분 each — one value
  when both ends are equal, `qr.time.gc.part1` / `qr.time.main1`; 「CDSS 답변마다」 a regimen (2 models × 2 patients = 4 choices);
  `i18n/qr.js` and `qr/qr.js` `?v=2026-12-07.q7`) and for set v9 (2026-12-09: **no GC time anywhere** — every Part's minutes null →
  `qr.js` `noTime()` drops {gc_time} with the words around it in the GC / main invitations, steps, card, poster and present hint, and the
  main poster's GC box; a line '• 소요 시간: … (이번 안내: Part A)' keeps only the Part note; `?v=2026-12-09.q8`). While `T2D_FEATURES.about` is false the main poster / message never point to the
  About page (`qr.js` `aboutOpen()`: keys `qr.main.step3.na`, `qr.main.msg.na`); the gated About dialog says 「아직 열리지 않았습니다.」
  with no 「임상 수용성 평가 시작」 button off the CA page (`assets/features.js?v=2026-12-07.f6`).
  `qr/select.*` is the printed CA QR — never change it (same URL as `qr/main.*`).
- `/review/` = review handouts for the clinical reviewers (not linked from any page; `robots.txt` disallows everything), no model names:
  `review/gc-v5/` (full GC v5 review page + screenshots), `review/gc-v5/onepage.html` → `review/gc-v5.pdf` (A4, one page:
  `node tools/render_review_pdf.js`, fails if it does not fit or a font is missing), `review/gc-v5-pdf-qr.png` (QR of the PDF).
- Home/About links inside an evaluation appear only on its intro screen (never during a case/item, never where leaving loses state).
- Contracts: `docs/DATA_CONTRACT.md` (CA) and `docs/GC_CONTRACT.md` (GC).

## Case pipeline (cases/ → generated data) — `cases/README.md`
- Source of truth: `cases/models.json` (model `code` + `aliases`; names never shown to evaluators), `cases/sources/ca/*.md` (CDSS output
  documents, upload format), `cases/sources/gc/*.md` (채점·감사 검증 reports), `cases/sets/<id>.json` (patients × models, sources,
  per_session, Types/Parts `auto` or explicit), `cases/active.json` (`{"set": …, "gc_set": …}`: `set` = the CA set assigned to new
  evaluators, also used by the landing/QR pages; `gc_set` (default = `set`) = the GC set, so a CA-only set can be active while `/gc/` keeps
  loading the archives of a set that has GC data).
- CA sources come in two formats (`tools/cases_lib/ca_parse.py`): A = patient record + per-model output JSON (v1); B = one exam md with
  `## 환자 기록` and `## 모델 N. <alias>` sections of Korean prose + prescription tables (v2). Format B is detected automatically.
- `python3 tools/build_cases.py [--set id] [--check]` validates everything first (readable errors, nothing written on error), then writes
  per set `data/sets/<id>/{cases,design}.js`, `gc/data/sets/<id>/gc_items.js`, `gc/data/sets/<id>.json`, plus `gc/data/sets/index.json`
  and, for the active sets, `data/cases.js`, `data/design.js` (from `set`), `gc/data/gc_items.js` (from `gc_set`), and stamps
  `gc/index.html` to load `data/sets/<gc_set>/…` directly; then runs `tools/build_gas.py`.
  Library: `tools/cases_lib/` (ca_parse, gc_parse, design, validate, blinding, build). `tools/parse_md.py`, `build_data.py`, `build_gc_data.py` are
  legacy wrappers. Tests: `python3 tools/test_cases.py` (v1 reproduction, synthetic 3×3 fixture in `tools/fixtures/cases/`, validation).
  The build refuses (file:line, nothing written): a GC report that deviates from the format anywhere, a model name/alias/code or run id
  in any evaluator-visible text (`blinding.py`; e2e twin `tools/blinding_regex.js`), and any change to a `"status": "frozen"` set's archive.
  All tests follow `cases/active.json` (GC protocol tests keep running on the v1 archive). After a set switch that changes times or
  Types/Parts, re-render `qr/*-card.png` / `qr/*-poster-a4.pdf` with `tools/render_qr_assets.js` (`cases/README.md` step 6).
- Set **v1** = the Nov 2026 study (P051/P011 × deepseek/gpt), frozen: never edit `cases/sets/v1.json`, its sources or its archives. Its data
  equals the pre-pipeline files apart from `set_id`; `auto` on v1 reproduces Type/Part A/B exactly.
- Never hand-edit generated files: `data/cases.js`, `data/design.js`, `data/sets/**`, `gc/data/**`, `gas/Code.gs`, `gas/GcCode.gs`.
- Apps read Types/Parts from `window.T2D_DESIGN` (fallback: the v1 literals in `config.js` / `gc/gc-config.js`). A saved session whose
  `set_id` differs from the active set loads `data/sets/<saved>/…` before resuming, so archives must never be deleted.
- Payload values stay canonical (Korean label + code) in any UI language; every payload carries `ui_lang` and `set_id`.

## Backends and redeploys
- `gas/Code.gs` (CA, `BACKEND_VERSION 2026-12-22.ca-backend-v6.2`; **deployed: v6.2 since 2026-12-22 20:30 KST** — Apps Script version 8 on the existing deployment (`config.js` ENDPOINT `…AKfycbxPxzjM…/exec`, checked on `/exec`); v5 served the site until then: rows written before 20:30 carry `BackendVersion` v5, their blank `SetId` / `UiLang` cells were filled by `removeTestResponses`, and their `Case_note_*` text is cut at 200 chars (complete in RawJSON). In 배포 관리 every deployment is titled 「제목 없음」 — the live one is the ID starting `AKfycbxPxzjM`; a second active deployment `…AKfycbwaYBTx…` (version 7, made as 새 배포 by mistake on 2026-12-22) also answers v6.2 and is not used — see "CA test / study-team responses") and `gas/GcCode.gs` (GC, `GC_BACKEND_VERSION 2026-12-30.gc-backend-v10.5`; **deployed: v10.5 since 2026-12-30 about 22:30 KST; v10.2 from 05:40 KST that day (Apps Script version 8); v9.6 since 2026-12-13 as a new deployment** (`gc/gc-config.js` ENDPOINT `…AKfycbwoIVunoy…/exec`, same project and sheet; the old `…AKfycbwP_zsz4…/exec` still answers v8 and is no longer used) (contains v9–v9.5; until a
  v9.3+ is deployed the site keeps every v7/v8/v9/v10 answer in the evaluator's outbox, and a v11 (`flow: "mod"`) answer until v9.6 is), see GC set v11) are generated with
  `python3 tools/build_gas.py` (run by build_cases). The PI pastes a generated file into Apps Script and redeploys it by hand, so always
  say whether a change needs a redeploy:
  - **Content changes (cases, models, sets, switching the active set) need no repaste.** CA reads models from the data; GC fetches each
    set from `https://eval.asclep.org/gc/data/sets/<id>.json` (UrlFetchApp, 10-min CacheService, embedded `GC_ITEMS` = active set at build
    time as fallback). The GC v4 deployment needs the extra permission 「외부 서비스에 연결」.
  - Backend code changes (`gas/src/*.gs`, `gas/gc/*.gs`) do need a repaste + new deployment version.
- New sheet columns are appended at the right end (existing positions never move). `UiLang`/`SetId` blank in old rows = ko / v1.
- CA Summary analyses one set (most completed cases, or script property `SUMMARY_SET` = id | `all`); per-model tables for any number of
  models, paired model comparison only with exactly 2. GC summary groups adjudication/concordance by set.

## CA test / study-team responses (backend v6.2, PI request 2026-12-22)
- Real data collection started 2026-12-22 (residents via QR). **Never run `resetAllResponses` on the CA sheet again**; the sheet is
  read-only for Claude (the PI runs Apps Script functions).
- `gas/src/maintenance.gs`: `previewTestCleanup()` (log only) / `removeTestResponses()` (backup copy → deletes `IsTest` rows and every
  row of study-team sessions from Sessions / Responses / PhaseLong / RawJSON / Visits → fills blank `SetId` / `UiLang*` cells left by
  backend v5 → `TEST_DEVICES` → Summary). Idempotent; safe during collection (script lock; a response arriving meanwhile is re-sent).
- From v6.2 a response under a study-team name is stored as a test by itself (`isTestName_`: SHA-256 prefixes in `TEST_NAME_HASHES`,
  more names in script property `TEST_NAMES`). **No study-team name may appear in the repo** (hashes only; tests use made-up names).
- A blank `SetId` = the set in `DataVersion` (`rowSet_`), v1 only when that is blank too. Summary duplicate rule: a later session of
  the same evaluator + set + Type is a duplicate only if it rates a case already rated in an included session.
- The senior endocrinologist's earlier sessions (sets v1 / v4, site v3.6–v4.0.4) stay in the sheet: v1 rows are `other_set`.
- **Done 2026-12-22 20:31 KST:** the PI ran `removeTestResponses` on the live sheet (removed Sessions 22 · Responses 15 · PhaseLong 75 ·
  RawJSON 110 · Visits 31, as the dry run below). Checked against the dry run on a fresh download: every expected row is there, in the
  same order, with identical cells (only 3 Sessions rows differ — later real activity); no test / study-team row is left in the five
  sheets; no blank `SetId` / `UiLang` in Sessions / Responses / PhaseLong (4 old Visits whose set cannot be told stay blank); Summary
  rebuilt by v6.2. The backup copy ('… (백업 2026-12-22 20:31:19)', the PI's Drive) still holds the removed rows. The function is
  idempotent: run it again whenever test rows pile up (live checks with `?test=1`).
- **Dry run on a copy of the real sheet (2026-12-22, downloaded 19:50 KST; local, in memory — the sheet itself only read):** v6.2's
  `removeTestResponses` removes Sessions 22 · Responses 15 · PhaseLong 75 · RawJSON 110 · Visits 31 (8 test devices) and keeps
  Sessions 69 · Responses 59 · PhaseLong 295 · RawJSON 285 · Visits 100 = 35 evaluators (the senior endocrinologist + 29 residents +
  5 specialists); no kept cell changes except the filled blanks (`SetId` v4 67 / v1 2 sessions), no device holds both removed and kept
  sessions, 30 `deleteRows` calls, a second run removes nothing. Summary afterwards: 19 evaluators · 30 sessions · 54 cases (48 since
  the start + the senior endocrinologist's 6 earlier v4 cases; 2 duplicate, 3 `other_set`). The 285 kept payloads replayed through
  v6.2 give the same Sessions / Responses / PhaseLong cells as the deployed v5 wrote (only `SequenceIndex` of 17 start-only sessions
  differs — a new balanced draw); `evaluatorCode_` is unchanged, so codes continue (next E042). The stored RawJSON payloads carry the
  server's `_evc` cache — delete it before replaying one. New real rows only add to the kept counts.
- Order for the PI (collection keeps running): paste + 저장 → run `previewTestCleanup` (log = the numbers above; also proves the paste
  runs before it serves anyone) → ✏️ 새 버전 → `/exec` shows v6.2 → run `removeTestResponses`. During the run responses get `busy`
  and the device re-sends them (`app.js` `flush`); a first-screen visit in that window is not logged.
- Paste: `gas/Code.gs` 전체 바꾸기 → 저장 → 배포 관리 → ✏️ on the existing deployment → 새 버전 (same `/exec`; never 새 배포) → `/exec`
  shows `"backend":"2026-12-22.ca-backend-v6.2"` → run `removeTestResponses`. Unit tests: `tools/test_summary.js` section 10.
- **Live test of v6.2 (2026-12-22 22:03 KST, PI approved):** two `?test=1` sessions (name 테스트점검, R2) on the live site — a full
  Type A (auto-save, then [다음]; chips, an item tag, a 300-char comment stored whole in `Case_note_p3`, end item, submit) and a
  Type B stopped after the fifth score (stored as 자동 저장). 8 POSTs answered `{"ok":true}`, all IsTest: Sessions 2 · Responses 3 ·
  PhaseLong 15 · RawJSON 8 · Visits 2 — out of the Summary, removed by the next `removeTestResponses`. Real rows unchanged.
- Interim analyses that carry model names or evaluator codes (e.g. the group report of 2026-12-22: R1 / R2 / R3 / specialists) are
  research-team files: never in the repo or on the site.
- **Main analysis = the main collection only (PI decision 2026-12-23, 'for now'):** the senior endocrinologist's pre-start v4
  responses (6 completed cases in 10 sessions first seen before 2026-12-22 12:30 KST) are left out and shown only as a sensitivity
  analysis. The backend Summary still counts them (55 cases on 2026-12-22 = 49 of the main collection + 6) — it has no start-date
  option. Without a backend change: `Wave` = `pilot` in those Sessions rows, then `buildSummary` (checked locally on a copy of the
  sheet: 18 evaluators · 26 sessions · 49 cases · 245 ratings, the analysis's numbers; reason `pilot`, still in the participation
  flow). The PI edits the sheet, never Claude; a later payload of such a session writes `Wave` back (`core.gs`).
- Status check 2026-12-23 09:25 KST: no response since the live test (22:03); Sessions / Responses / PhaseLong / RawJSON identical
  to the 22:04 download, one new visit; `/exec` v6.2, site `ca-v4.8` / `gc-v11.7`, GC `/exec` v9.6.

## Language and theme (all pages)
- `assets/i18n.js` (header comment = API contract) loads synchronously in `<head>` before stylesheets; dictionaries `i18n/{site,qr,ca,gc}.js`
  call `T2D.i18n.add({ko, en})` with flat keys (`site.*`, `about.*`, `qr.*`, `ca.*`, `gc.*`). Static HTML: `data-i18n`, `data-i18n-html`,
  `data-i18n-attr`; JS UI: `T2D.t(key, vars)`, `T2D.pick(obj)`, re-render on the `t2d:lang` event; header controls `T2D.controlsHTML()` +
  `T2D.bindControls()`. **Korean is always the default** (`?lang=en` or the EN button only). Case content stays in its source language.
- Theme: `<html data-theme="light|dark">` is always set by i18n.js; dark tokens under `:root[data-theme="dark"]` and under
  `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } }`. Check every page in both themes.

## Current study state (2026-12-09, GC v11)
- **CA and GC are open; About is not.** `assets/features.js` (`window.T2D_FEATURES = { gc: true, gc_pilot: false, about: false }`;
  `gc_pilot` = the pilot Parts of a tracks set, see GC set v6; `false` since 2026-12-05 — sets v7–v9 have none) gates every link into
  `/about/` (a "currently disabled" dialog instead of navigating; a gated GC card would show greyed with a "비활성화" badge). To open an
  area, set its flag to `true`. Loaded on the landing, About, QR pages, `/ca/` and `/gc/`.
- **GC set v3 (frozen, live 2026-12-02 – 2026-12-05, superseded by v6; sessions started on v3 finish on v3): P051 × Claude Fable 5.2 / GPT-6.1 Sol, 7-sentence answers** (exam `exam_ko_v8_s7`, runs
  `20261202_len_s7_*`, criteria `scoring_elements_20261202`; PI decision after the 3/5/7/9-sentence sensitivity analysis). These answers are
  NOT the CA v2 answers: `cases/sources/ca/2026-12-02_E11_P051_s7_2models.md` is made from the two final reports by `tools/report_to_ca.py`
  (checked word for word against the 채점 결과 files). 10 judgments per answer (all ✗, checkable △, risk-based ✓; `why` per item in
  `cases/sets/v3.json`), one Part A, both orders, about 30–35 min. Evaluators: several board-certified endocrinologists (one first, then more).
- **GC set v4 (built + frozen 2026-12-03, NOT live yet):** main run `20261202_ko_profile12_s7`, the PI's Part A/B documents (GC format 3:
  `# Part X` + `## 블록 n/N`, two AI audits, references, verdicts Met (−1) / Not met (0) = codes `deducted` / `met`). Part A = P011 Claude,
  P011 DeepSeek, P051 GPT, P051 GLM; Part B = the other four blocks; 5 judgments per block by `tools/select_gc_items.py` (seeded
  stratified: F 2 · M 1 · N 2, `eligible: full_refs`; N/n per stratum in `gc.sampling.strata`); 4 orders per Part (Latin square,
  patients kept together); about 40–45 min per Part. **Instrument v4:** 질문 1 Rater → ③ AI 감사 1 → 질문 2 → ④ AI 감사 2 → 질문 3, each
  audit locked until the previous question is answered (`docs/GC_CONTRACT.md` "Instrument v4"). With backend v5, v4/v5 rows keep
  질문 3 only in `GC_Raw`. v4 stays frozen (CA uses it) but is superseded for GC by v5.
- **GC set v5 (built 2026-12-04, never live, not frozen; superseded by v6 — its Part documents are v6's sources):** v4's CDSS answers, CA data, Parts,
  blocks, seed and instrument v4, with the PI's **re-scored Part documents of 2026-12-04** (`cases/sources/gc/2026-12-04_Part{A,B}_s7_report.md`,
  run `20261204_gc_P051_P011`: the Rater and both audits cite a guideline reference on every one of the 1,638 judgments; 41 Rater verdicts
  differ from the 2026-12-03 documents; answers identical to the CA v4 sources, checked by `tools/test_cases.py`). Rule (PI: Phases 1–2
  not needed, 3–5 matter, Phase 3 may dominate): `phases [3,4,5]`, `eligible: full_refs`, `scheme: by_audit`, quotas F1 1 · F2 1 · M 1 ·
  N 2 (F1 = audit 1 △/✗, F2 = audit 1 ✓ + audit 2 △/✗). Pool 1,352; sample 40 = Phase 3 17 · 4 9 · 5 14, F1 8 · F2 8 · M 8 · N 16, no
  shortfall. A first v5 on the 2026-12-03 documents (`eligible: cited`, commit `bbdaff2`) was never live. Details: `docs/GC_CONTRACT.md`
  "Selection of set v5". **Audit display order (instrument v4.1, site `gc-v4.1`, PI request 2026-12-04 — needed to test self-enhancement
  bias):** each v5 item has `audit_first` (1|2, `gc.sampling.audit_order: "balanced"`, exact halves per model × stratum, also per Part,
  block, patient, Rater verdict); the session's `audit_pattern` 0|1 (backend v7 assigns it with the presentation order, balanced per
  Part; fallback `seq_index % 2`; test links `?apattern=0|1`) mirrors it, so each judgment is seen in both orders equally often. Screen
  'AI 감사 1·2' and the in-progress state = positions; payload/sheets = identity (`audit_*` = report audit 1, `audit2_*` = report audit 2)
  + `audit_order` / `AuditOrder`, `AuditPattern`; summary [4-13] = order effect. `docs/GC_CONTRACT.md` "Audit display order".
  Backend v7 (`2026-12-04.gc-backend-v7`) was never pasted; v8 contains it.
- **GC set v6 (frozen, live 2026-12-05, superseded by v7 — sessions started on v6 finish on v6 with their own flow; PI decision 2026-12-04):** a *tracks* set
  (`gc.parts[].kind`; `docs/GC_CONTRACT.md` "Tracks — set v6", site `gc-v6.1`, backend v8). Sources = v5's Part documents + the second-Rater
  document `cases/sources/gc/2026-12-04_E11_P051_rater_compare.md`. The `/gc/` start screen offers four Parts in two groups:
  - 사전 검증 (`pilot: true`; senior evaluators first — human on the loop; they do not take the main evaluation, so pilot and main judgments
    may overlap): **RC AI Rater 비교 검증** (P051 × 4 CDSS; Raters `haiku` = the Part documents' Rater vs `kimi`, side by side → 질문 1 correct
    verdict → 질문 2 which is better + reasons; 36 = 24 judgments where the two verdicts differ + 12 where they agree; about 55–60 min) and
    **AC AI Audit 비교 검증** (P051; Rater `haiku`, audits `opus` vs `terra` side by side, agreement per audit + preference — the
    self-enhancement test; 36; about 75–80 min).
  - 본평가 (endocrinologists): **Part A** = P051 × 4 CDSS, **Part B** = P011 × 4 CDSS; 36 judgments each, Rater `haiku` +
    one audit `opus` (instrument v3 flow + reference pop-ups); about 60–65 min.
  - **Every Part = 4 answers × 3 combinations × 3 judgments (PI 2026-12-05, site `gc-v6.1`)**, shown by combination group 1 → 2 → 3 (12
    each; `gc.combo_groups`: combination 1 = group 1, the others aligned by drug classes — v6: only P011 DeepSeek's 2/3 swapped; item field
    `group`), a group intro ('조합 묶음 g / 3', each answer's regimen as '답변 n · 조합 k' + drug chips), pill '답변 n · 조합 k' and ① 'CDSS
    답변 n · 조합 k' + drug chips on every item; **no count of judgments anywhere** (only the progress '판정 a–b / 36', top bar '묶음 g/3 ·
    판정 k/36'); payload `item_order` = screen ordinal, `unit_order` = answer position. Evidence markers inside the 판정 사유 / 감사 의견
    text replace the reference lists and open the same pop-ups: labels 가이드라인 / 답변 인용 / 채점 기준 / 환자 기록 / 근거, numbered in
    reading order when a kind repeats; placed at the sentence sharing the most words with the reference, else the last — a heuristic
    (AC: fallback for 16 of audit 2's 94 markers vs 6 of audit 1's 79; contract "Evidence markers"). Open PI options: 2 per combination
    (24 per Part) if 36 is too long; a stronger same-element overlap inside a group (now only a tie-break, rarely decisive). On group 1
    of a continuation the note on a patient seen in the previous Part says the CDSS answers are the same when they are (RC ↔ AC:
    P051 × the same 4 answers; `prev_outs`) and whether the answer numbers differ (each Part has its own order), never
    「다른 CDSS 답변」 then.
  - Selection (`tools/cases_lib/select_tracks.py` via `select_gc_items.py --set v6 --write`; contract "Selection of set v6"): Phases 3–5,
    blocks = answer × combination (exactly 3 each), cells Met / Not met × ✓ / △ / ✗ (comparison Parts: the combinations of the two Raters /
    audits; small cells = census, as many as the blocks allow: RC disc-r1x 12/17, disc-nox 9/11, AC a2x 9/11, A Met △ 4/8),
    complexity first (`cases/expert/gc_complexity.json`: patient × element 1–5, two independent AI-proxy expert passes blind to all AI
    outputs + adjudication, quadratic weighted κ 0.907; the PI should spot-check), soft cap 4 judgments per rubric element per Part (v6:
    exceeded once, RC Q3.8-15 = 5, all disagreements) — the exact optimum (Lagrangian branch-and-bound + min-cost-flow primal heuristic,
    checked against a MILP; `tools/test_cases.py` recomputes the objective and checks exchange optimality). `gc.sampling.strata` = N/n per
    cell × complexity tier = analysis weights. Phase 4 judgments: RC 3, AC 0, A 0, B 6 (a Phase floor is an open PI option). Comparison
    Parts: `left` (1|2) halved per cell / answer / Part /
    (RC) direction of disagreement; the session `audit_pattern` flips the positions A/B.
  - References: every guideline reference opens a dialog with its source at Section / Rec / Table level and the cited passage marked
    (`GC_DATA.sources`, `tools/cases_lib/guideline.py`; 5 of the 322 guideline references quote words not found verbatim → the dialog
    says so and opens every passage). Passages the deterministic rules cannot place come from
    `cases/expert/gc_sources.json` (two AI-proxy passes + adjudication, each entry tied to the sha1 of its passage → `[stale-source-map]`
    when a source text changes; uncertain → candidate items shown, labelled AI-estimated). The PI should spot-check it.
  - `T2D_FEATURES.gc_pilot` = `true` shows the pilot Parts; `false` since 2026-12-05 (PI: humans do only the main evaluation; pilot
    sessions in progress still finish). The landing, About and QR pages never show pilot Parts or their times. Preview on any device without sending anything:
    `/gc/?preview=v6`; a preview session continues only on preview links (a link without `?preview=` moves it to `gc:preview:state:v2`
    and opens the real start screen — site `gc-v6.1`, contract "Preview sessions"). `gc/gc-config.js` `PREF_REASONS` wording is a draft awaiting PI approval (codes fixed).
  - Backend v8 (`2026-12-04.gc-backend-v8`, contains v6 + v7): pilot answers → new sheets `GC_Pilot` / `GC_PilotSummary` (never
    `GC_Judgments`), `GC_Sessions.Kind` appended at the right end (place 60 of the header list; on the live sheet further right, after
    the dynamic `Eval_*` / `End_*` columns — look columns up by name). **Deployed 2026-12-05 as a new deployment** (its own `/exec` URL, now
    `gc/gc-config.js` ENDPOINT; same project, same sheet). The old deployment's URL still answers with backend v5 on the same sheet but
    the site no longer uses it. The deployed v8 was built while `gc_set` was v3, so its embedded fallback `GC_ITEMS` is v3 (used only if
    the site JSON cannot be fetched; then the site's values are kept with a `ClientMismatch` note); backend v9.3 (set v7, below) goes
    in as a new version of this deployment. Live switch done in this order: frozen →
    `gc_set` = `v6` → build → og:description time (static in `gc/index.html`) → `qr/gc-*`, `qr/main-*` re-rendered → tests → deploy.
  - **Sessions of an archived set and links to another Part (site `gc-v6.0.1`):** a browser that holds a session of an older set (e.g. an
    unfinished v3 session) resumes it on a plain `/gc/` link or a link to the same Part (sessions started on v3 finish on v3). A link that
    names a *different* Part of the active set (`/gc/?part=RC`) moves that session intact to `gc:parked:v2:<session id>` (a finished
    session is dropped instead — D1 —; since site `gc-v8.0` the unsent answers of either go to `gc:state:v2:unsent` first and are sent at
    boot, v8 go-live review T1) and opens the link's Part; the start screen then shows 「이전 검증 이어서 하기」, which
    restores it. The new session's `entry.parked_of` = the parked session id (GC_Raw only).
    Sessions of the active set are never parked. Checked against the 12-02 site code (`gc-v3.0.1`) and origin/main state formats.
    If an archived set's files (`design.js` included) cannot be loaded (network), the page retries twice and then shows only 「다시 시도」
    (site `gc-v6.1`): the stored state is untouched and never opened with the active set's data (`load()` refuses a `set_id` that
    differs from the loaded set; `GC_CONFIG.PARTS` = v1's Parts only for v1 or when they fit). A start that never finished (`screen:
    'starting'`, page closed while the order was assigned): a first session is dropped without loading its set (→ the active set's start
    screen), a continuation goes back to its draft with the previous Part's unsent answers (`settleStarting`); 「이전 검증 이어서 하기」
    parks a session another tab stored meanwhile instead of overwriting it (contract "Sessions of an archived set").
- **GC = set v11 (built, frozen and live 2026-12-09; PI request 2026-12-09: 5 judgments per answer × combination, modular flow;
  `docs/GC_CONTRACT.md` "Set v11", site `gc-v11.5` (= v11.2 + the v9.6 endpoint + the 첫 번째/두 번째 AI 채점자 wording), instrument `ak11`, backend v9.6 — deployed 2026-12-13):** v9/v10's report and Parts (P051; Part A
  = Claude + DeepSeek, Part B = GPT + GLM), **5 judgments per answer × combination** = ✗ all → △ all → 감점 ✓ → exactly one 감점 없음 ✓
  (`sampling.audit_check` scheme `{disagree: all, minor: all, agree: deducted_first, notmet_ok: 1, total: 5}`; 60 judgments: ✗ 15 · △ 29 · 감점 ✓ 4 ·
  감점 없음 ✓ 12 — most are △ with the Rater on 감점 없음, only 4 are 감점 ✓). **Modular flow** (`gc.flow: "mod"`, `isMod()`; ak9 judgment
  screens shared): patient record page (first answer of each patient only; later answers show the key summary) → combination page (three
  regimen cards always visible, a tap only **marks** the card, 「계속」 starts it (PI 2026-12-09; v11.0 started at the tap); 「이전」 from a combination's first judgment returns to it) →
  5 judgments → **bottom sheet that stays** (remaining regimens with 「조합 k 평가하기」 + 「다음 모델로」 / last model 「평가 마치기」; no sheet
  when all 3 are done) → summary (combination sub-headings, 「조합 더 평가하기」). No 조합 바꾸기 / confirm in this flow; evaluating more
  is optional. `S.choices[key].list` = every evaluated combination in order; payload `flow: "mod"`, `choices[].combos[]`; safety net needs
  `backend` ≥ v9.6 for `flow: "mod"` (`backendOk(v, 6)`). **Backend v9.6** (`2026-12-09.gc-backend-v9.6`): `GC_Choices` + right-end `Flow`
  (one row per session × answer × evaluated combination), `GC_Sessions` counts all evaluated combinations (the rest = `ItemsSwitched`),
  [7-1] = first-chosen combination per physician × set × answer for mod rows, [7-2]–[7-6] keep every evaluated combination's judgments,
  design note v11. **Paste:** `gas/GcCode.gs` 전체 바꾸기 → 저장 → `setup()` → 배포 관리 → ✏️ → 새 버전 (same `/exec`) → shows
  `"backend":"2026-12-09.gc-backend-v9.6"`. No time anywhere (as v9). **No 「감사의 독립 채점」 on the v11 screen** (PI 2026-12-11; site `gc-v11.2`, `isMod()`; data untouched, v9/v10 screens unchanged; the audit's instructions dialog still describes its two steps).
  **Screen words (PI 2026-12-18, site `gc-v11.5`, display only, no repaste, v11 modular flow only via `modOn()`):** 「AI 채점」 = **첫 번째 AI 채점자**
  (EN First AI rater), 「AI 감사」 = **두 번째 AI 채점자** (EN Second AI rater; Korean particles fixed 는/를/가/와/로); ✓ = **일치** / Agreement, △ = **경미한 불일치** /
  Minor disagreement (same verdict, reasoning/quotes differ), ✗ = **주요 불일치** / Major disagreement (verdict differs) — `modTermsKo` / `modTermsEn`, `MOD_KEY` + `gc.v11.*` keys, `mod: {…}` on a few chips / the end item `hitl_acceptable`; stored
  payload values stay the old canonical ones (contract "Screen words"); `e2e_gc_v11.js --run=terms|terms-en` scans ~140 screens for old words. A v10 session in progress finishes on v10 or restarts on v11.
  Preview `/gc/?preview=v11`. Tests: `tools/e2e_gc_v11.js` (preview: `iphone`, `se-dark`, `ipad-dark`, `en`, `resume`, `partb` (Part A → 「Part B 이어서 검증하기」 → Part B: linked session, ordinal 2); `be-mod` / `be-partb` on a mock whose
  `gc_set` is v11: a real session through backend v9.6 → GC_Choices / GC_Judgments / GC_Sessions; with `--live` on `https://eval.asclep.org`: the same full session (incl. the end items + submit) against the real backend as an IsTest session — read the sheet afterwards; the check waits for `S.outbox` to be empty), `tools/test_gc_v9.js` section 11.
- **GC set v10 (built, frozen and live 2026-12-09, superseded by v11 the same day; PI request 2026-12-09 「누락된 부분들 … 다 넣고 … 판정에 관련된 부분들은 넣지맙시다」;
  `docs/GC_CONTRACT.md` "Set v10", site `gc-v10.1`, backend v9.5 unchanged; v10.1: another element id in a ② / ③ AI text gets its name, `idNamesHTML`):** v9's 96 judgments exactly (AI verdicts, texts, selection,
  translations untouched) + 「채점 기준 전체」 shows everything both AIs received for the element: 근거 종류 · 강도 · 출처, 목적, 적용 대상, the
  judgment's 채점표 적용 근거 (`cases/expert/gc_sheet_v10.json`), every condition's examples and folded 근거 (guideline KO above EN —
  `cases/expert/gc_translations_v10.json`; 채점 원칙 / 환자 기록 / 국내 허가사항 notes), 다른 항목에서 판단, the question (근거로 보는 답,
  범위, 다른 문항에서 판단), definitions (tappable [terms]), the 8 general rules, and 「AI 채점 / AI 감사가 받은 지시」 (prompt rules in screen
  words, `cases/expert/gc_rubric_v10.json` `method`, checked against the prompt source by the generator); element ids get their name;
  a Rater's '답 인용: 없음' → 「답 인용 없음」. `tools/cases_lib/rubric.py` "Set v10~". A v9 session finishes on v9 or restarts on v10.
  Preview `/gc/?preview=v10`. (`tools/e2e_gc_v9.js` stays pinned to v9: preview runs work on any mock; its `--backend` runs need a mock
  on a copy with `gc_set` v9.)
- **GC set v9 (frozen, live 2026-12-09, superseded by v10 the same day; `docs/GC_CONTRACT.md` "Set v9", site `gc-v9.0`,
  backend v9.5):** P051 only, the PI's format-5 all-model report (`cases/sources/gc/2026-12-09_E11_P051_all4_report.md`,
  `tools/cases_lib/gc_parse5.py`: per rubric element the AI Rater, the AI audit's stage-1 independent scoring and its stage-2 check);
  Part A = Claude + DeepSeek, Part B = GPT + GLM (2 orders each; 모델 A / B on screen); per answer one of 3 combinations (changeable, as
  v8) with **8 judgments** = every ✗ (audit's final verdict ≠ Rater's) + agreements half 감점 / half 감점 없음, △ first in each
  (`sampling.audit_check` `{disagree: all, agree: verdict_half, minor_first: 1, total: 8}`; 16 per session, 96 in all; cells `major`,
  `met-minor`, `notmet-minor`, `met-ok`, `notmet-ok`); **no time anywhere** (`gc.show_minutes` false; landing, QR, start screen, og);
  screen **`ak9`** (`isAK9()`; `isAK8()` true too, so v8's flows are shared): ① answer with only the Rater's quotes marked → ② AI 채점
  with its own [감점 근거] [인용 근거 n] → 질문 1 → ③ AI 감사 의견 (mark, line, 감사 사유, 「AI 채점의 잘못」 chips + folded 「잘못 설명」)
  with its own [감점 근거] [인용 근거 n] [감사의 독립 채점] → 질문 2 — the Rater's and the audit's evidence never in the same place (PI:
  「같은곳에 배치하지마세요」); guideline quotes Korean above English (`cases/expert/gc_translations_v9.json`), rule texts reviewed
  (`cases/expert/gc_rules.json`); no peer pop-ups. Review fixes (2026-12-09): 「채점 기준 전체」 dialog from ② / ③ 「감점 근거」 (the
  element's whole rubric: 적용 대상, every condition / exemption with examples, definitions folded; `GC_DATA.rubric` from
  `cases/expert/gc_rubric_v9.json` = `gc.expert.rubric`, `tools/cases_lib/rubric.py`, build `[rubric-mismatch]` / `[stale-term]` /
  `[missing-rubric]` / `[missing-term]` / `[bad-rubric]`; deleting the manifest line removed it only before the freeze), bare lab values in record quotes get
  their series name, JSON prescription quotes shown as column + value, 「이어서 하기」 after 「이전」 continues at the first unfinished
  step (SF-1, ak9; only from a chosen combination or a confirmed judgment — an unconfirmed or edited one resumes on itself; the app's
  own reloads keep the step), 「처음부터 다시 하기」 never clears a session another tab has just finished
  (SF-2, all sets). Payload `opened.indep`, `opened.rubric`. Backend **v9.5** (v9's cells in [7-2]–[7-6], design note);
  paste `gas/GcCode.gs` → `setup()` → ✏️ 새 버전 → `/exec` shows `"backend":"2026-12-09.gc-backend-v9.5"`. A v8 session in progress
  finishes on v8 (「이어서 하기」) or starts v9 (「처음부터 다시 하기」); the landing GC card always starts over. Preview `/gc/?preview=v9`.
- **GC set v8 (frozen, live 2026-12-07 – 2026-12-09, superseded by v9 — sessions started on v8 finish on v8 with the v8 screens; PI
  request 2026-12-07, no preview approval step — the service was not in real use yet):** `audit_check` as v7 (same Part documents, CDSS answers, Rater `haiku` + one audit `opus`, choice of one combination per
  answer, two questions per judgment), `docs/GC_CONTRACT.md` "Set v8", site `gc-v8.0`, backend v9.4. Changes (PI's words in the contract):
  - **Parts by model pair:** Part A = P051 + P011 × Claude + DeepSeek, Part B = P051 + P011 × GPT + GLM (one closed + one open, as CA);
    4 Latin-square orders per Part, a patient's two answers adjacent. Screen names per model: 모델 A·B (same letter for both patients,
    `modelLetter`), position only in the progress ('1/4'); patient record in full on each patient's first answer.
  - **Exactly 4 judgments per answer × combination** (`sampling.audit_check` = `{objections 3, ok 1, total 4}`: ≤ 3 objections in v7's
    severity order, filled with ✓; the first ✓ cell a checkerboard over patient × model × combination), the same for every physician →
    16 per session, 48 per Part, `minutes` [40, 40] → 「약 40분」 (one value when both ends are equal). ✗ is no longer a census (2
    combinations: 3 of 5). Build `[wrong-count]`. `tools/test_cases.py` re-derives the selection.
  - **Screen `ak8`** (`gc.screen`; everything gated on `isAK8()` / `vStyle() === 'deduct'`, v1–v7 screens unchanged): 감점 / 감점 없음
    (`gc.verdict_style` `deduct`; `deductTerms` rewrites Met / Not met in AI texts for display, never inside a word; the Korean 「충족」
    in AI texts is left as it is); ③ AI 감사 has its own toggles 「감점 기준」 (both marks) / 「인용 출처 n」 (all of the audit's entries),
    no pointers back to ②; criterion clauses as bullets; each cited passage = 「국문 번역」 above 「원문」, the quoted sentence marked
    in both (`cases/expert/gc_translations.json`: 507 passages split into sentences, two independent AI translators + an adjudicator,
    keyed by the passage's sha1 → `GC_DATA.sources[el].segs[k].tr`; Korean (HIRA) or names/doses-only passages have no `tr` and show the
    original only; build `[missing-translation]` / `[bad-translation]`; the study team should spot-check it); no 'AI 추정' tag;
    「전체 답변 보기」 = a dialog in question order (1.1 … 5.4, 「이 문항」); prescriptions ordered 신규 → 유지 → 감량 → 중단; the
    guideline-sources dialog opens with the source list (no lead line). **Back button** (contract "Screen v8"): up to 6 history entries
    `{gc8: 1…6}`, added only on a user tap / key or a render after one (never in popstate — Chromium skips entries pushed without user
    activation); a back closes the open dialog / drawer / confirm, else 「이전」; with nothing to go back to (first step, summary, done)
    it leaves the page. Checked with real browser-UI backs: 6 untouched backs stay, the 7th leaves. A page that is the first entry of
    its tab (link opened straight from KakaoTalk): 'leave' goes down to entry 0 + toast 「뒤로 가기를 한 번 더 누르면 나갑니다」, the
    next back is the browser's (entries carry `{a: 1}`); a back is never held by the 450-ms tap lock.
  - **Combination change:** a revisited choice screen is not locked (「선택함」 tag; 「조합 k로 바꾸기 →」); if the current combination has
    an answered judgment, an in-page confirm 「조합 k로 바꾸시겠습니까?」 (취소 focused / 바꾸기). `S.choices[unit]` gets `switches` and
    `history`; the old combination's answers stay on the device (restored on switching back, never re-sent); counts, progress, END
    recap and `gc_finish` follow the current choices; a `gc_progress` with `choices[]` is queued at once. After a switch (`S.switchRun`)
    「다음」 goes to that combination's unfinished judgments, then to the session's first unfinished step (「하던 곳으로 →」) or the summary;
    a summary with judgments left says 「확인하지 않은 판정이 n건 있습니다」 + 「남은 판정 확인 →」 (submit refused, focus there;
    `S.fin_left` → the landing banner shows it in progress); 「이어서 하기」 on a revisited choice screen opens at 「처방 조합 3개」.
  - **Backend v9.4** (`2026-12-07.gc-backend-v9.4` = v9.3 + this): `GC_Sessions` ItemsDone / agree counts of an audit_check session count
    only the current choice per answer (GC_Choices: the most `PickChanges`, then the latest ChosenAt — a clock moved back cannot hide a
    switch); a left-behind combination's judgments → new right-end column `ItemsSwitched` (after `RestartOf`); a `gc_progress` recounts
    only when a GC_Choices row changed / is new or `ItemsSwitched` is still blank (beacons of an unchanged session read no more than
    v9.3). [7-2]–[7-6] use the latest choice (as v9.3) and are split by set when more than one audit_check set has judgments ('v8 · ' /
    'v7 · ' rows, active set first, note); `GC_Judgments` / `GC_Adjudication` / [3] keep every answered judgment; embedded `GC_ITEMS` =
    v8. Safety net unchanged (`backendOk` ≥ v9.3). `python3 tools/build_gas.py --check` fails (exit 1) on a stale `gas/*.gs` (run by
    `tools/test_summary.js`). Tests: `tools/test_gc_v9.js` "8)" and "9)".
    **Paste:** `gas/GcCode.gs` 전체 바꾸기 → 저장 → `setup()` → 배포 관리 → ✏️ on the current deployment → 새 버전 (same `/exec` URL)
    → `/exec` shows `"backend":"2026-12-07.gc-backend-v9.4"`.
  - Preview: `/gc/?preview=v8`. A v7 session in progress finishes on v7 (「이어서 하기」) or starts v8 (「처음부터 다시 하기」).
- **GC set v7 (frozen, live 2026-12-07, superseded by v8 the same day — sessions started on v7 finish on v7 with the v7 screens; built
  2026-12-05; PI 2026-12-05: humans check only where the AI audit
  objected — sensitivity analyses run with AI, not humans; humans do only the main evaluation):** Part kind **`audit_check`**
  (`docs/GC_CONTRACT.md` "Set v7 — audit check", site `gc-v7.1` (APP_VERSION `2026-12-07.gc-v7.1`), instrument `ak7` (v7.1 string),
  backend v9.3). Part A = P051, Part B = P011 × the 4
  CDSS, v6's Latin-square orders; Rater `haiku` + one audit `opus` (the v6 Part documents' audit 1); CA sources = v6's; no pilot Parts.
  - Flow per CDSS answer, shown as **모델 A–D** (position in the session order, never a name): choice screen (patient record — full for
    모델 A, key summary after —, cards '조합 1–3' with drug chips + 「처방 자세히」; no combination name, count or AI verdict) → the
    combination most appropriate for this patient → 「조합 k로 시작」 locks it for good (`S.choices[unit]` = combo, chosen_at, choice_ms,
    details_opened, changes; a `gc_progress` is queued at once) → that combination's judgments, **site v7.1 (PI 2026-12-07; v7.0's
    audit-first one-question screen was never live): ① CDSS 답변** (조합 k 처방 chips → 문항 + question text → the answer with the AI
    Rater's quotes yellow, the audit's green dotted once open) → **② AI 채점** (verdict, 채점 항목, 감점 유형, 판정 사유 with peer
    markers, 「① 답변에 표시되지 않은 인용」, toggles) → **질문 1** = v3's 'AI 채점의 판정과 근거에 동의하십니까?' (올바른 판정 +
    `RATER_REASONS`) → **③ AI 감사** (locked until 질문 1 is answered; mark, one line ✗ before → after / △ / ✓, 유형, opinion with peer
    markers, toggle) → **질문 2** = v3's 'AI 감사의 의견에 동의하십니까?' (`AUDIT_REASONS[kind]`, several). Physician verdict = 질문 1
    (no verdict table on the site). **Evidence toggles** (PI 2026-12-07, contract "Evidence toggles"): ② [감점 기준] [인용 출처 n]
    (exclusive), ③ [인용 출처 n]; n only when ≥ 2; no evidence chips at sentence ends; AI quotes marked where they are (answer → ①,
    own criterion + clause numbers (가)/(1) → 「감점 기준」, guideline → passage entries in 「인용 출처」, long passages excerpted +
    「원문 전체」; a 지침 기준 quote = passage entry or a plain entry with its label, never 「찾지 못한」 and never moved into
    「감점 기준」); a passage both cite is shown only in ② (audit marks green after the reveal) and ③ points to it (「② 「인용 출처」에
    표시」 / 「② 「감점 기준」에 표시」); 「① 답변에 표시되지 않은 인용」: 「조합 c 처방 표의 문구」 only for text the table renders, ③
    leaves out ②'s quotes; the audit's marks never show before 질문 1; tracking `opened.criterion`, `opened.cites`
    (GC_Raw only), `opened.source`. After 모델 D: END_ITEMS (recap, no audit mark: AI 채점 / AI 감사 동의 + 선생님 판정; stats AI 채점
    동의 · 비동의 then AI 감사). Only the chosen combinations count; top bar
    '모델 B · 2/4 · 조합 고르기' / '모델 B · 2/4 · 판정 3/5' (letter + position; English below 460 px hides the position); no count
    per combination anywhere. The element's sources = the button 「이 기준의 가이드라인 출처 n곳」 inside 「감점 기준」; the question
    text drops exam field-name suffixes (`questionText`, e.g. 「(next_visit 답변에 포함)」);
    a revisited locked choice asks nothing (heading 「처방 조합 3개」, kicker 「모델 A · 조합 k」; unchosen cards muted by background
    only); the how-to notes that 모델 A–D are named anew in each Part (`gc.ak.lettersNote`). Peer markers 「조합 k 판정」 /
    「Qx 판정」 (outlined, after the sentence that cites it; audit → ③, Rater → ②) open the other judgment an audit opinion or AI Rater reason cites (its AI
    Rater + that combination's answer; display only, item field `peers`, `opened.peers`; 27 judgments, 32 cites, golden list
    `tools/fixtures/gc_v7_peers.json`; cite rules + cases `tools/fixtures/gc_peer_cites.json` shared by build, screen and e2e; a cite
    the Part documents lack → build `[missing-peer]`; contract "Judgments a text cites"). A cited judgment the physician checks in
    the same combination (3: Q3.8-15 → Q3.8-11, `checked` + `ordinal`) shows '· 판정 n', its AI audit's mark + line (only once that
    judgment's audit is open) and the physician's own answers (live), note 「이 판정은 이 조합의 판정 n에서 검증합니다.」. Reference dialog bodies are keyboard-focusable.
  - Selection (`select_gc_items.py --set v7 --write` → `tools/cases_lib/select_audit_check.py`; contract "Selection of set v7"): every
    answer × combination (all three; the choice is made at run time), Phases 3–5: ≤ 6 objections in severity order (✗ that changes the
    verdict = `major`, census → △ other than 인용 불일치 = `minor-content` → △ 인용 불일치 = `minor-quote`) + 1 ✓ with Rater Met (−1)
    (`met-ok`) + 1 ✓ with Not met (0) (`notmet-ok`); inside a cell by sha256(seed|id). Part A 62 (12–28 per session), B 56 (12–25);
    frame 1,426, all 32 ✗ in. Strata = answer × combination × cell (`gc.sampling.strata`), weight N/n; complexity = item metadata only.
    Minutes = round5(4 × 2.5 + n × 1.8) over all choices → Part A 약 30–60분, B 약 30–55분 (`minutes_per_choice` 2.5,
    `minutes_per_item` 1.8 since v7.1; v7.0: 1.5 → 30–50).
    The build refuses an audit_check item outside the frame (`[bad-phase]`, `[not-eligible]`) or a stratum N that differs from the
    frame (`[stratum-N-mismatch]`; `tools/cases_lib/tracks.py`).
  - Payloads: `kind: "audit_check"` + `choices[]` on every payload; judgment = v3's (`rater_agree`, `rater_reasons`, `audit_agree`,
    `audit_reasons` [several], `phys_verdict` = 질문 1, `pre_audit_*`, `reveal_ms`) + `kind`, `base_id`, `cell`, `stratum*`,
    `n_audits`, `opened.{source, refs, peers, cites}`; no `verdict_source`. **Safety net:** an audit_check POST counts as delivered
    only if the answer carries `backend` ≥ `gc-backend-v9.3` (`backendOk`); the deployed v8 (no `backend`) or a v9–v9.2 → the payload
    stays in the outbox (retried later).
  - **Backend v9.3** (`2026-12-07.gc-backend-v9.3` = v9 of 2026-12-05 + the v9.1 summary rules + v9.2 + v9.3; v9–v9.2 were never
    pasted; new `gas/gc/gc_check.gs`): `backend` in every doPost/view answer; audit_check rows →
    `GC_Judgments` (+ `Kind` col 85, `VerdictSource` 86; **v9.3:** a row with `rater_agree` = the two-question columns — RaterAgree …
    = 질문 1, AuditAgree … = 질문 2, PhysVerdict = 질문 1, VerdictSource `q1`, PreAudit*, AuditRevealSec; a v7.0 row without it keeps
    v9's table `gcAcDerive_` and blank Rater columns); `GC_Sessions` + `Choices`, `ChoicesN`, `RestartOf` (appended after `Kind`;
    ItemsTotal = the chosen combinations' judgments); new sheet `GC_Choices` (session × answer, upsert); GC_Summary [7-1]–[7-6]
    (choices, validity of the audit's objections raw + weighted, ✓ checks (v9.3: + physician verdict ≠ AI Rater from 질문 1),
    physician vs AI final (v9.3: + 질문 1 agreement and 「감사 후 질문 1 변경」), time (v9.3: + AuditRevealSec), [7-6] (v9.3) 질문 1
    비동의 reasons + ConsistencyNote per cell × model). Weighted estimates hold only
    for the combinations the physicians chose (a non-random choice). [7-2]–[7-6] keep only the judgments of each physician's latest
    choice per answer, as [7-1] (a restart with another combination drops the first one there; note with the count). [4] ·
    [4-2]–[4-7] · [4-12] and the comment ratios of [8] leave audit_check judgments out (note). [1]: a session replaced by 「처음부터 다시 하기」 (another session's
    `RestartOf`, **v9.1: only when both are the same physician** — same `EvaluatorId`, else same `EvaluatorCode`; another physician
    who took over on the device leaves the old session counted as it was, with a note) is not a drop-out (out of started / in progress
    / the completion denominator / 「이어서 검증한 세션」; right-end column + note when present); [2] and the per-physician columns read
    the replacing session first. [0] (v9.1): 「기기」 = distinct `DeviceId`s (v9 counted evaluator ids). **v9.2:** GC_Raw logs a
    re-sent response (same `msg_id`, handled without error in the last 6 h, CacheService) only once — the sheets upsert as before;
    [1] 참여율 = sessions not replaced ÷ devices (as 완료율). Tests: `tools/test_gc_v9.js` (run by `tools/test_summary.js`).
    **Repaste BEFORE the site switch:** paste `gas/GcCode.gs` → `setup()` → 배포 관리 → ✏️ on the current (v8) deployment → 새 버전
    (same `/exec` URL; never 새 배포) → `/exec` shows `"backend":"2026-12-07.gc-backend-v9.3"`.
  - Go-live order: v9.3 pasted + checked → v7 frozen, rebuild, tests → push after PI approval → whoever has a v6 session in progress
    reloads `/gc/` and picks 「처음부터 다시 하기」 (「이어서 하기」 finishes it on v6). Preview: `/gc/?preview=v7` (sends nothing).
- **GC restart (every set — archived v3/v6 and preview sessions too; site `gc-v7.0`, contract "Restart (처음부터 다시)"; PI: always
  resuming is a problem too):** a stored session at `eval`/`final` first shows 「하던 검증이 있습니다」 (Part, start date, progress —
  audit_check '… · 모델 B · 2/4 · 판정 7건 완료', confirmed judgments only — and where it resumes; never the name; a session of another
  set than the page's adds 「검증 방식이 바뀌었습니다. 처음부터 다시 하시면 새 방식으로 시작하고, 이어서 하시면 예전 방식으로
  마칩니다.」). While it shows, another tab's saves of the same session do not end it (a hidden tab does not save on the timer; only a
  resume elsewhere stops it), the outbox is sent once at boot (not on `online` / the 30-s timer) and what it delivers is recorded
  (`persistSent` + the device's sent ring `gc:state:v2:sent`; `flush` never POSTs a payload in the ring). 「이어서 하기」 = the former
  resume, from the latest stored state (another tab then stops). 「처음부터 다시 하기」 = confirm → its outbox moves to
  `gc:state:v2:unsent` (sent one by one by `flushUnsent` at boot, on `online` and every 30 s; never from a preview page), `gc:state:v2`
  is removed, the start screen is prefilled (name, profile, old Part; eligibility + consent asked again); the next session gets
  `entry.restart_of` (→ `GC_Sessions.RestartOf`) and the old `evaluator_id` if the name is the same. **Restart info = the device's
  restart record** (localStorage, one per kind: `gc:restart:v2` real / `gc:preview:restart:v2` preview; `{at, of, ev, pf}`; 7-day
  TTL; read and removed when the next session of that kind starts, in any tab or window — KakaoTalk opens each link in a new window).
  `?resume=1` resumes and `?restart=1` starts over without asking (both are stripped from the URL; only sessions/drafts of the link's
  kind): eval/final as 「처음부터 다시 하기」; **since the PI request of 2026-12-06 also a `done` session, a next-Part draft, a stopped
  continuation start and (real links) every parked session** (`noteFresh` / `retireParked`: unsent answers to the queue, no
  `restart_of`; no toast — PI 2026-12-06); then `blankRestartRec` reduces the record to
  `{of, ev, pf: {name, blank}}` → a BLANK start screen (PI 「완전 초기화」: no prefill, no Part done, no link, no 「검증 방식이
  바뀌었습니다」); a 'starting' another window is making right now is left alone (finding W3) and the page waits for it, then
  clears as the card (`gc:restart_once` carries the intent across the wait's reload: a finished start → restart_of, a stopped one →
  retired; blank start screen). The in-app 「처음부터 다시 하기」 (plain
  `/gc/`) still prefills and keeps a continuation's link (`pf.cont`); the app's own reloads (takeover, load-fail retry, unpark) set `gc:resume_once` = that session id, so
  the reload does not ask. Landing banner: GC eval/final → `gc/?resume=1` + 「처음부터 다시」 `gc/?restart=1` (an archived set's
  session: 이어서 하기 → plain `gc/`); only unsent GC answers → `gc/`; the GC card → `gc/?restart=1` (always starts over; its hint
  shows for a real eval/final/done session, a stopped continuation start, a real next-Part draft or a parked session). **Set switch (decisions D1/D6/D7):** a finished session of
  another set (= another set than the one of the session's kind: the active set for a real session on any link — a real v7 session
  on an old `?preview=v6` link keeps its continuation, which goes on on the real link —, the preview link's set for a preview
  session; review LC-1) offers the page set's Parts as a new evaluation (「검증 방식이 바뀌었습니다」, 「Part A 시작하기」 + time → unsent answers
  to the queue, the session removed, record with `pf.changed` and no `restart_of`, `/gc/?part=A`; prefilled, unlinked, eligibility +
  consent again); an archived next-Part draft or stopped continuation start is never continued on real links (its unsent answers
  go to the queue, the active set's start screen with 「검증 방식이 바뀌어 처음부터 시작합니다.」; landing item → `gc/`);
  「새 검증 시작」 keeps unsent answers (confirm 「새 검증을 시작하시겠습니까?」) and removes the
  device's restart record of its kind (LC-3: never prefills/links another physician); a parked
  session of another set is shown as 「예전 방식 Part A」.
  Rules added by the v7 review (all in the contract): a restarted continuation keeps its link (the record's `pf.cont`: finished Part
  shown done, next session linked, ordinal 2; another name → unlinked); name match ignores spaces and case (= `EvaluatorCode`);
  preview and real never mix (`?preview=…&restart=1` never drops a real session; each kind's restart info prefills only its own start
  screen; a preview session never uses or clears a real one's); the confirm counts unsent answers only; the unsent queue is sent by
  one tab at a time (Web Locks, else a 45-s localStorage lock) and a restart during a send POSTs nothing twice; a page whose stored
  session another page removed or replaced (another tab, a back/forward-cache page) stops with 「이 기기에 저장된 검증이 바뀌었습니다」
  instead of writing over it (its unsent answers go to the queue); after a confirm the page acts only once other tabs' changes made
  while it was open have arrived (`afterDialog`; Chromium returns old values right after a dialog), and a start screen drawn before
  another tab stored a session never overwrites it. Another name on the restart start screen gets a new evaluator id
  (`restart_of` is still sent; backend v9.1+ does not count it as a replacement); [0] shows a split if the profile changed.
  Fix round 2 (review VR1/VR2/LC-1–LC-4): a payload being POSTed is marked in `gc:state:v2:inflight` and another tab holding a copy
  waits for it instead of POSTing it again (a page closed mid-POST → backend v9.2 logs the copy in GC_Raw once); for 450 ms after
  「이어서 하기」 / 「Part B 이어서 검증하기」 a tap where that button was is ignored (ghost tap of a double tap: no pop-up, answer or
  start); a real session's D1 new evaluation / next-Part continuation on a preview page goes on on the real link (`test=1` kept for a
  test session), and preview pages ignore real next-Part drafts.
  Fix round 3: real and preview next-Part drafts never remove or overwrite each other (N3: a preview draft waits in
  `gc:preview:draft:v2` while a real one holds `gc:draft:v2`; a start removes only its own kind's draft with the same `linked`); a real
  start another window began < 20 s ago (`START_TIMEOUT_MS` + 5 s) is waited for — 「다른 탭(창)에서 검증을 시작하고 있습니다」
  `#waitStartCard`, reload when it finishes (→ the question) or after 20 s (→ settled) — instead of being settled (RS1; the tab's own
  start is marked in sessionStorage `gc:starting`).
- **GC screen words (site `gc-v4.0.1`):** `screenTerms` in `gc/gc.js` shows 'Rater' as 'AI 채점' and rubric field names in reasons/opinions
  as screen words (`guideline_text` → 가이드라인 원문, `guideline_quote` → 가이드라인 인용, `deduct_if` → 감점 기준, particle fixed;
  since `gc-v6.1` also '항목(의) (전체) source' → '… 가이드라인 출처' — none in v3; since `gc-v7.0` also the quote field `where` +
  Korean particle → '출처 표시', the word of the reference pop-up); display only. `tools/e2e_gc.js`, `tools/e2e_gc_tracks.js` and
  `tools/e2e_gc_v7.js` mirror it (and `questionText`) and fail if such a name (incl. `where`, `next_visit`) is visible (e2e_gc.js only
  while a set v1–v5 is active; `tools/test_gc.js` applies screenTerms to the texts of every archived set).
- **GC instrument v3 (two questions):** ① CDSS 답변 → ② AI 채점 → 질문 1 "AI 채점의 판정과 근거에 동의하십니까?" (비동의 → 올바른 판정 incl.
  '그대로' + reasons) → ③ AI 감사 의견 (locked until 질문 1 is answered) → 질문 2 "AI 감사의 의견에 동의하십니까?" (비동의 → reasons per mark).
  Reasons are chips (`GC_CONFIG.RATER_REASONS` / `AUDIT_REASONS`, PI-approved wording; codes never change), free text only via 기타.
  △ = 미세한 오류 (as in the s7 reports). Contract: `docs/GC_CONTRACT.md` "Instrument v3". GC state keys `gc:state:v2` / `gc:draft:v2`.
  Backend v5 (pasted 2026-12-02) stores it; v6 (2026-12-03, never pasted) keeps every v5 column and appends the audit-2 / stratum columns
  and summary [4-8]–[4-12] (weighted N/n estimates), used only by sets with two audits; v7 (2026-12-04) adds the audit order columns
  (`AuditOrder`, `PreAuditAudit2Agree`, `AuditPattern`, `AuditPatternSource`) and [4-13].
- **CA auto-save (site `ca-v4.8`, PI 2026-12-22 「꼭 제출 안눌러도 서버에 저장되도록」; no repaste — works on the deployed backend v5):** a case
  whose combination and Step 1–5 scores are all entered is sent as an ordinary `case` payload without the last [다음]
  (`case.auto_saved`, `completed_at` = the auto-save time, item `save_mode` → sheet column `Case_save_mode` 자동 저장 / 제출; blank =
  submitted before v4.8) — at the fifth score, at a step change or when the page is left if anything changed, and when a stopped
  session is opened again (also sessions of earlier versions). The backend overwrites the row by SessionId + CaseKey, so the real
  [다음] replaces it; the Summary counts it as a completed case (PI: 「이건 제출한걸로 봐야죠」); items an earlier auto-save sent and the
  evaluator removed are sent blank. `progress.current` (scores so far) → RawJSON only. `app.js` `autoSaveCase` / `buildCaseRecord(i, auto)`;
  `docs/DATA_CONTRACT.md` "Auto-save"; `node tools/e2e_autosave.js <mock url>` (mock only).
- **CA toasts (site `ca-v4.0.2`, PI 2026-12-06):** no toast after an auto-resume or after the landing card cleared a session
  (`ca.toast.resumed` / `ca.toast.restarted` kept only as legacy keys for a cached old `app.js`). GC likewise (site `gc-v7.0`): no
  resume/restart toasts, no resume-card note, concise start/choice screens (contract "Combination choice"); the top bar hides the brand
  mark below 460 px during an evaluation so the progress label never runs under it.
- **Screen word 'Step' (PI 2026-12-21, CA site `ca-v4.0.4`, GC site `gc-v11.6`, QR texts `q9`, display only, no repaste):** every evaluator-visible 'Phase' is 'Step' —
  `i18n/{ca,gc,qr,site}.js`, `config.js` / `app.js` labels, the About page, the QR posters (`qr/main|ca-poster-a4.pdf` re-rendered) and, for the AI / rubric texts of any
  GC set, `screenTerms` + `rubText` (`Phase(?![A-Za-z_])` → `Step`; data, payload codes `P1…P5` / `reason_p*`, sheet columns and the backend's own labels
  ('Phase 2–5' in GC_Summary) are unchanged). CA step titles: Step 2 = 약물 조합 요약 · Medication Combination Summary, Step 3 = 약물 선택 시 고려사항 ·
  Pharmacotherapy Considerations (the Delphi statements are untouched); the answer dock reads 'Step 5 · 환자 교육' (`ca.dock.phaseKicker` = '{num} · {title}').
  Lab table headers: '12개월 전 / 9개월 전 / 6개월 전 / 3개월 전 / 현재' + fixed display dates 25년 12월 … 26년 12월 (`ca.pt.m*` / `d*` / `s*`; `thead th` may wrap, `word-break: keep-all`
  — a 320 px phone must not scroll sideways). `e2e_gc_v11.js --run=terms|terms-en` also fails on any visible 'phase'.
- **CA step comment + item tags (site `ca-v4.2`, PI 2026-12-22; backend `ca-backend-v6.1`):** every step 1–5 has an always-open optional 「의견 (선택)」 box (≤ 1000)
  and multi-select item chips (2.1 · 2.2 …: which item the comment is about, for comparison with the GC judgments); shortcomings (1–3) unchanged, 「기타」 uses the
  same box (required then; also sent as `reason_<phase>_other`). Payload `notes{}`, items `note_<phase>` / `note_<phase>_items` → `Case_note_*`; combo change clears
  them; `docs/DATA_CONTRACT.md`. Backend v6.1 (sheet cell 1000 chars instead of 200) needs a repaste of `gas/Code.gs` (CA) — optional: without it the text is cut at 200
  chars in `Case_note_*` but complete in RawJSON. `tools/e2e.js` checks all of it (also the textarea is a fixed height: a focus-grow made the item chips below shift and a tap right after typing miss).
- **CA strengths + shortcomings at every score (site `ca-v4.4`, UX round `ca-v4.5`, PI 2026-12-22; display/payload only, no repaste):** after the 1–5 score every step shows 「좋았던 점」
  (`config.js PHASE_STRENGTHS`, ids `st_*` fixed, wording = draft awaiting PI approval) then 「부족한 점」 chips, then 「관련 문항」 chips, then 「자유 의견」 (placeholder 「남기고 싶은 피드백을 자유롭게 적어 주세요」) — no helper sentences on the
  panel (PI: fatigue; instructions belong on the intro screen). **Only the score is required (`ca-v4.5`: nothing is forced — no shortcoming needed at 1–3 either);** the 「기타 (직접 입력)」 chip is gone (`PHASE_REASONS.other.hidden`, code kept so old sessions resume; free text = 「자유 의견」). The 1–5 scale is one row of bare numbers with a single anchors line (`.likert button small` hidden), chips are compact and wrap (phones ≤ 700 px high: dock cap 62 %). Payload `strengths{}`, items `strength_<phase>` / `_codes`
  → `Case_strength_*`; `reasons` / `reason_*` now also at 4–5 points; cleared on a combo change; `tools/e2e.js` checks it. Contract: `docs/DATA_CONTRACT.md`.
- **CA combination boxes, panel order, short chips, rater note (site `ca-v4.6`, PI 2026-12-22; display only, no repaste):** the combination-choice boxes show only
  조합 n + drug chips + the prescription (dose, 용량 조절, 급여·비용, 대체 약제; nothing folded) — the 2.1–2.3 prose (효과·안전성·실행 가능성) appears only for the chosen
  regimen in Step 2 (PI: 「설명이 너무 길어요 … 그냥 이것만 나오면」; the CDSS text is never summarised by us). Panel order: score → 「관련 문항」 (7+ items in two even rows:
  3.1–3.4 / 3.5–3.8, `--cols`) → 「좋았던 점」 → 「부족한 점」 → 「자유 의견」. Chips show the `short` wording (`config.js`: 내용 누락 · 임상적으로 틀림 · 환자에 맞지 않음 ·
  근거·설명 부족 · 결정에 활용 어려움; 내용 빠짐없음 · 임상적으로 정확 · 환자에 잘 맞음 · 근거·설명 충분 · 결정에 활용 가능), two per row (five on a tablet's bottom panel);
  **stored values (`label`, ids) are unchanged**. Intro hero: 「선생님이 평가자(rater)입니다.」 + one sentence (answers vary in quality; rate by your own clinical
  judgment whether you would accept it in practice) and the bullet 「점수(1–5)만 필수입니다 …」. `chars.combo` in the case record = drug line + prescription from this version on.
- **CA comment box under the on-screen keyboard (site `ca-v4.6.1`, 2026-12-22, found by the live walk-through; display only, no repaste):** in browsers where the
  keyboard shrinks the page (Android in-app browsers) the panel shrinks too and the focused 「자유 의견」 box ended up behind the sticky 「이전/다음」 bar. `app.js`
  `revealFocused` (window / visualViewport `resize`) brings the focused text box back above the bar; `.dock.has-rs` has `scroll-padding-bottom`. `tools/e2e.js`
  (mobile, p5) shrinks the viewport with the box focused and fails if it is hidden. A keyboard that only overlays the page (iOS Safari) cannot be emulated in
  headless Chromium — there the page layout does not change, so nothing moves. Never run `tools/e2e.js` against the live site (it writes non-test responses);
  live checks only with `?test=1`. **A Playwright `route` abort of the Apps Script URL does not stop the page-leave `sendBeacon`:** the
  live checks of 2026-12-22 left three IsTest `Sessions` rows (name 테스트점검, 17:50 / 18:46 / 18:47 KST; no Responses rows). In a live
  check also stub `navigator.sendBeacon` with `addInitScript` (return true), or check on the mock only.
- **CA prescription order (site `ca-v4.0.3`, PI 2026-12-07):** every prescription list/table shows 신규 → 유지 → 감량 → 중단 (stable
  sort, other actions between 유지 and 감량; `app.js` `rxOrder`; display only — data, payloads, in-progress sessions unchanged), as GC v8.
- **CA shortcomings (site `ca-v4.0`, no CA backend change):** a Phase score of 1–3 asks 「부족한 점」 chips (`config.js PHASE_REASONS`,
  ≥ 1, 기타 needs text) under the score; stored as case items `reason_<phase>`, `_codes`, `_other` → `Case_reason_*` columns. The case and
  overall free comments are folded as 「기타 의견 (선택)」. In-progress sessions keep working (only the current/revisited 1–3 step asks).
- **Patient record = clinical layout** (`assets/clinical.js`, used by `app.js` and `gc/gc.js`; display only, data unchanged):
  diabetes-related comorbidities first as a 'item | value' grid — `CKD: Stage n` (no eGFR range), `Heart failure` / `ASCVD` / `MASLD`:
  `Yes (detail)` or `No`, `Obesity: Yes` when the current BMI ≥ 25 kg/m² else `No` (the BMI value itself is only in the body-measurement rows), diabetic retinopathy/neuropathy moved here from the other list — then
  the other (non-diabetes) comorbidities without the BMI line; the separate "현재 신체검사" chips are gone and the lab table starts
  with the body-measurement/BP rows, then blood tests. A patient already seen in the session (or in the previous Type) gets a key
  summary (HbA1c, eGFR, BMI, BP, comorbidities, current medications) with the full record behind 「전체 환자 기록 펼치기」.
- **Active CA set = v4 (live 2026-12-03, frozen):** P011 + P051 × 4 models, 7-sentence answers of the main run, sources
  `cases/sources/ca/2026-12-03_E11_{P011,P051}_s7_4models.md` (format B, made from the Part documents by `tools/report_to_ca.py --patient`).
  Types A–D (the PI's "Part A–D", labelled Type), each = one closed + one open model, one per patient, crossed: A = P011 Claude + P051 GLM,
  B = P011 DeepSeek + P051 Claude, C = P011 GLM + P051 GPT, D = P011 GPT + P051 DeepSeek; both orders; 2 answers, about 20–30 min.
  `cases/active.json` = `{ "set": "v4", "gc_set": "v11" }`. Set v2 (P051 × 4 models, Types A/B, live 2026-11-24) is archived: sessions
  started on v2 finish on v2 and continue into v2's other Type (`node tools/e2e_set_switch.js` checks this against `origin/main`).
  Model names for analysis: Claude Fable 5.2, GPT-6.1 Sol (closed), DeepSeek-V4.1-Flash, GLM-5.3 Flash (open).
  The CA Summary analyses the set with the most completed cases: set the script property `SUMMARY_SET=v4` to analyse v4 only.
  `data/design.js` = the CA set's archive + the GC set's Parts (`gc`, `gc_set_id`, `gc_data_version`) whenever `gc_set` ≠ `set`, so the
  landing/QR/About show the live GC times.

- **GC set v13 = patient-wise final decision (OPEN since 2026-12-30 KST; `docs/GC_CONTRACT.md` "Final decision — set v13"):** own page
  `/gc/final/` (`fin.js`, `fin.css`, `i18n.js`, `data/`, app `gc-final-v2.3`). The landing GC card and `/gc/` lead there; `/gc/` (set v11) only finishes sessions
  already in progress. Three patients per Type → record + 4 CDSS answers → per item **the 101 major disagreements of the two AI raters only** (PI 2026-12-30; no
  minors — v12, 154 items, was open for some hours and got no real answer): **whose opinion, verdict and reasoning together, the physician follows** (첫 번째 / 두 번째 AI 채점자: final verdict =
  that rater's; or 「둘 다 따르지 않음 — 판정은 맞아도 근거가 틀린 경우」: the physician picks the right verdict, PI 2026-12-30) and **why** (five chips — 답변·처방 / 감점 기준 / 환자 기록 / 가이드라인 권고 / 실제 진료 —, the same five as 「근거의 문제점」 for neither, several, + free text; at least one of them needed; codes and labels in `WHY` = `GC_FINAL_WHY` never change once
  answers exist; final wording of 2026-12-30, tried on all 101 items: contract "How the list was fixed"). **Types A–D: one evaluator = one Type = 3 patients, 25–26 items** (PI 2026-12-30; A P029+P004+P010 25 ·
  B P006+P194+P051 25 · C P196+P020+P027 25 · D P014+P054+P011 26; a most even grouping); inside a patient the medication combinations come from the fewest disagreements to
  the most. Link `?type=A`. The list shows only the chosen Type;
  after its last patient the page asks 「다른 Type도 평가하시겠습니까?」 (PI 2026-12-30, contract "Other Types"). `T2D_FEATURES.gc_final: true`; preview `/gc/final/?preview=1`, test `?test=1`. The flag switches the whole site (landing card,
  `/gc/` → `/gc/final/`, QR texts).
  **Once a real answer is stored, items, ids and Types are fixed — never rebuild the data with other items.** **Every tap and text is collected without a submit, half
  answers too** (`complete`, sheet column `Status` 완료 / 일부). Backend: **v10.5 is deployed** (2026-12-30 about 22:30 KST;
  `2026-12-30.gc-backend-v10.5`; v10.3 and v10.4 were never deployed; `gas/gc/gc_final.gs`: right-end columns `PreferredRater`, `Reasons`, `ReasonCodes`, summary by
  reason). Sheets `GC_Final`, `GC_FinalPatients`, `GC_FinalSummary`. **Live storage test 2026-12-30 22:34 KST (PI approved):** 5 requests, 4 answers (follow + reasons,
  neither + verdict + text, text only, half answer) stored as sent, all `IsTest`; answers from a second device in the same minute were stored too.
  To look around use `?preview=1` (sends nothing) or `?test=1`: an answer under any name that is not on the study-team list counts as real.
  Never commit the source documents or the letter → model table (they name the models). Data: `tools/build_gc_final.py`; tests:
  `tools/e2e_gc_final.js`, `tools/e2e_gc_open.js` (the switch; mock only; site `gc-v11.8` = v11.7 + the switch).
  Suites that start a v11 session or check its landing / QR texts set the flag to `false` in the browser themselves.
  `tools/e2e_gc_v11.js` takes one run per call (`--run=a,b` runs nothing) and its `be-mod` needs a fresh mock.

## Survey UX principle (standing request from the PI)
Every evaluation screen must let the respondent take in the information quickly and do the required evaluation right away:
- Show information in the order it is reasoned about. GC example (v3): ① CDSS answer → ② why the AI rater scored it → 질문 1 (the rater) → ③ the AI audit's opinion (incl. ✗ before → after) → 질문 2 (the audit).
  GC v7.1: ① CDSS answer (regimen, question, answer) → ② AI rater (+ toggles 「감점 기준」 「인용 출처」) → 질문 1 → ③ AI audit → 질문 2.
  GC v8: the same, ③ with its own 「감점 기준」 「인용 출처」 (no scrolling back to ②), passages in Korean above the English original.
  GC v9: the same order; ② and ③ each show only their own 감점 근거 / 인용 근거 behind toggles (closed by default), the audit's stage-1
  scoring behind its own toggle, fault explanations folded.
- Prefer tappable reasons over free text: structured options + 「기타」 with a text field (GC questions 1–2, v7's one reason, CA scores 1–3).
- Ask only what the analysis needs. Remove questions that do not fit the respondent group, for example practice-volume questions for trainees.
- Use short Korean text, a clear hierarchy and one obvious next action. Check every screen on a phone (390px and 320px) and on an iPad.
- **Concise, minimal fatigue (PI 2026-12-06, 「설명이 너무 길면 안 됩니다. 항상 간결명료하게 … 평가자들의 피로도가 최소화」):** no
  reassuring or system-explaining messages (no toast after a resume or a restart, no 「보낸 답은 저장되어 있습니다」 notes, no unsent
  counts in confirms); say a thing once (start screen) and not again on later screens; one line per notice; no hint lines for
  controls that explain themselves (markers, cards). Only errors and what the evaluator must do are shown. Before adding a
  sentence, ask whether the evaluator would act differently without it.

## Invariants
- GC screens never show model names or run ids (blinding).
- Changing the CA site must not break a respondent's in-progress session (`localStorage` state) or a continuation into the other Type.
- Tests: `python3 tools/test_cases.py`, `node tools/test_summary.js` (runs `tools/test_gc_v9.js`, backend v9.6), `node tools/test_gc.js`
  (runs test_summary too), mock backend `node tools/mock_gas_server.js <port>` (serves the site; UrlFetchApp serves repository files;
  `/__gcbackend?v=8` makes `/gc-exec` answer like the deployed v8 for the v7 safety net, `?v=9` restores), and the e2e suites `tools/e2e.js`
  (site root → `/ca/`) and `tools/e2e_gc.js` (sets v1–v5; prints SKIPPED for a tracks set) / `tools/e2e_gc_tracks.js` (tracks sets: preview
  mode on any mock, default `--set=v6` through `?preview=v6` with the pilot gate opened by page.route; `--backend` on a mock whose
  `gc_set` is the tracks set) / `tools/e2e_gc_v7.js` (set v7 + the GC restart: preview mode on any mock — incl. runs `restart`,
  `tabs`, `bfcache` (own full-Chromium browser with the back/forward cache on), `cont-restart`, `card-new` (?restart=1 on a finished
  Part / a next-Part draft / a parked session → a blank start screen; a start in another window left alone), `ghost-tap` (double tap on 「이어서 하기」 / 'Part B 이어서 검증하기'), `preview-guard`, `live-v6`, `unpark`,
  `live-done` (D1/D7), `live-draft` (D6, states written by the live revision's code), `restart-info` (the restart record),
  `tabs-race` (a late confirm / a stale start screen in a second tab never deletes or overwrites another tab's session),
  `draft-guard` (a preview session leaves the real next-Part draft and its unsent answers alone; another window's young start is
  waited for), `lc1`,
  `peer-rules` (static: the cite rules on the shared cases), `peers` / `peers-se` / `peers-desk` (together every cited judgment's
  pop-up, all 32; `peers-desk` also the dialog by keyboard) / `peers-en` —; `lc1`, `card-new`, `preview-guard`, `live-done`,
  `live-draft`, `restart-info`, `draft-guard`, `tabs-race` also open real links of the active set and print SKIPPED unless the server's `gc_set` is
  v7 (since v8: run them on a copy with `gc_set` v7 and its own mock),
  `--backend` on a mock whose `gc_set` is v7: `be-a-b`, `be-restart`, `be-card` (the landing GC card starts over, also after a finished Part with unsent answers; 「이어서 하기」 continues), `be-inflight`, `be-askflush`, `be-live-v6`, `be-live-inflight`, `be-start-race` (two windows on one next-Part start screen: one
  start, one server row), `be-safety`) / `tools/e2e_gc_v8.js` (set v8: preview mode on any mock — `tr-data` (static: every English
  passage translated), `a0-iphone`, `a1-se-dark`, `a2-ipad-dark`, `a3-desk` (Part A then 「Part B 이어서 검증하기」; the four chains take
  all 8 orders and all 96 judgments, checked by `coverage`; order forced by an init-script hook on `crypto.getRandomValues`), `en`,
  `switch` (combination change), `nav` (back button, choice-screen scroll, the summary with judgments left, combination change from the
  summary), `switchrun` (「다음」 after a switch, 「하던 곳으로 →」, EN kicker at 320 px), `live-v7` (a v7 session made by the live code
  resumes on the v8 page); `--backend` on a mock whose `gc_set` is v8: `be-switch` (counts + [7-x] deltas), `be-b`, `be-live-v7`, and
  the go-live transitions from states the live v7 code leaves — `be-go-restart` (unfinished v7 → 「처음부터 다시 하기」 → v8 with
  RestartOf), `be-go-done` (finished v7 Part → D1 'Part A/B 시작하기 약 40분'), `be-go-draft` (v7 next-Part draft → D6), `be-go-card`
  (landing GC card → blank v8 start, restart_of); since v9 its `--backend` runs need a mock on a copy with `gc_set` v8) /
  `tools/e2e_gc_v9.js` (set v9, same structure: preview — `data`, `a0-iphone`, `a1-se-dark`, `a2-ipad-dark`, `a3-desk` (all 96 judgments,
  all 4 orders, `coverage` incl. every judgment's 「채점 기준 전체」), `en`, `switch`, `nav`, `switchrun`, `alone`, `race-done` (SF-2), `resume` (SF-1: unconfirmed / edited judgments, takeover, `?resume=1`), `live-v8` (a v8 session made by the live code of `dfe0f1b`
  resumes on the v9 page); `--backend` on a mock whose `gc_set` is v9: `be-switch`, `be-b`, `be-live-v8`, `be-go-restart`, `be-go-done`
  (D1 'Part A/B 시작하기', no time), `be-go-draft`, `be-go-card`, `be-go-park`, `be-go-park-done`); real browser-UI back checks need an extension (`chrome.tabs.goBack`), not CDP `goBack`; landing redirects/resume banner: `node tools/test_site.js <mock url>`; CA resume/restart
  flow: `node tools/e2e_restart.js <mock url>`; CA set switch (a session started on the live set resumes on it):
  `node tools/e2e_set_switch.js <mock url> [live rev = origin/main]` — run it before deploying any change of `cases/active.json` `set`.
- The landing banner (`assets/site.js`) hardcodes the CA key `t2d-ca:T2D-CA-2026:v3`: change it there too if `STUDY_ID` or the key suffix changes.
