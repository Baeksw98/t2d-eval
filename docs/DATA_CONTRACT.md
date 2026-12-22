# Data contract (v3) — client payloads → Google Sheets

This file is the single source of truth for what the site sends and what the backend stores.
The CA site is served at `https://eval.asclep.org/ca/` (`ca/index.html` + root `app.js`/`config.js`; moved from `/` in site v3.5,
`APP_VERSION 2026-11-20.ca-v3.5`; no payload field or storage-key change). `entry.src`/`site`/`wave` come from the `/ca/` URL; the
landing page `/` and the legacy short links `/a/`, `/b/` pass them on (`?src=qr` from the printed QR → landing → `/ca/?src=qr`).
What changed in meaning: (1) `entry.referrer_origin` (Visits/Sessions `ReferrerOrigin`): for a visit that comes through `/`, `/about/`,
`/a/` or `/b/`, `document.referrer` on `/ca/` is this site, so the entry page stores the external origin of the visit in
`sessionStorage['t2d:entry_ref']` (`''` = direct) and `app.js` uses that instead; a direct external link to `/ca/` still uses
`document.referrer` as before. (2) A scan of the printed CA QR (`/?src=qr`) now opens the landing page, which sends no beacon, so
**Visits no longer includes people who leave on the landing page**; a Visits row is written only once they open `/ca/` (or `/gc/`).
`gas/src/core.gs` writes these sheets; `gas/src/summary.gs` reads them. `tools/build_gas.py` concatenates
`gas/src/*.gs` into the single `gas/Code.gs` that is pasted into Apps Script.

**Backend v6 (`BACKEND_VERSION 2026-11-21.ca-backend-v6`)** — case sets, generic models, UI language:
- New columns, always appended at the right end of the sheet (existing column positions never move; `setup`/the first write adds them):
  `UiLang`, `SetId` on Visits / Sessions / Responses / PhaseLong; `UiLangStart`, `UiLangs`, `UiLangSwitches` on Sessions; `UiLangs` on
  Responses. **Blank in rows written before v6 = `ko` / `v1`.** A payload without `ui_lang`/`set_id` (an old cached page) also leaves them blank.
- Models are read from the data (`Model` = the `code` in `cases/models.json`, else the part of `CaseKey` after `_`); nothing in the
  backend names a model. New cases, models or sets therefore need **no Apps Script repaste** (`gas/Code.gs` does not embed case data).
- Sequence balancing (`nextBalancedSeq_`) counts sessions of the same `SetId` + `StudyType` only; the counter of set v1 keeps its old
  name (`SEQ_COUNTER_<Type>`), other sets use `SEQ_COUNTER_<Type>_<set>`.
- The old v5 backend accepts v6-site payloads unchanged (unknown fields are ignored and kept in RawJSON) — `tools/test_summary.js` §8 checks it.

Conventions
- Every non-empty string cell is written with a leading apostrophe (text marker). Real Sheets and the mock strip
  it on read, so readers compare plain strings.
- Booleans are real booleans (`TRUE`/`FALSE`). Numbers are numbers. Seconds have 1 decimal, minutes 1 decimal.
- Coded answers are stored twice: label column `X` (Korean text) and `X_code` (integer, 1-based option index).
- Dynamic columns: evaluator profile fields → `Eval_<id>` (+ `Eval_<id>_code`), per-case secondary items →
  `Case_<id>` (+ `_code`), end-of-session items → `End_<id>` (+ `_code`). The backend appends missing headers
  (so `Eval_ai_freq`/`_code` appear by themselves on the first v3.4 row, with no backend redeploy).
- Test sessions: `IsTest = TRUE` (URL `?test=1`, or site without ENDPOINT). Excluded from Summary/AnalysisLong.
  **Backend v6.2 (`2026-12-22.ca-backend-v6.2`):** a response whose evaluator name is a study-team name is stored as a test too
  (`IsTest = TRUE`, `T` code, random order, not counted in order balancing; the stored payload gets `test_by_name: true`). Names are
  compared without spaces and case; the backend holds only the first 16 hex digits of their SHA-256 (`TEST_NAME_HASHES`), more names
  come from the script property `TEST_NAMES` (comma / semicolon / line separated — no repaste). View beacons from the devices in the
  script property `TEST_DEVICES` (written by `removeTestResponses`) are stored with `IsTest = TRUE`.

## Item ids used by the Summary (config.js)
Evaluator profile since site v3.4 (`APP_VERSION 2026-11-19.ca-v3.4`):
인턴 → no role item · 레지던트 → `year` only · 전문의 → `specialty`, `board_years`; plus ONE common item for every role, `ai_freq`.
Consent text v3.4 lists "성명, 직군·연차/경력, AI 사용 빈도, …" → `CONSENT_VERSION 2026-11-19-v3` (stored as `ConsentVersion`;
sessions started before the deploy keep the version they stored).

| id | where | options (code = index+1) |
|---|---|---|
| `year` | resident field | R1, R2, R3 |
| `specialty` | specialist field | list + 기타 (직접 입력) (no code semantics) |
| `board_years` | specialist field | 5년 미만, 5–9년, 10–19년, 20년 이상 |
| `ai_freq` | common profile, every role (v3.4+), first session only (carried into linked sessions; asked in the continuation when the earlier session has none) | 사용한 적 없음(1), 주 1회 미만(2), 주 1–2회(3), 주 3–6회(4), 거의 매일(5) — same id/label/options/codes as GC |
| `harm` | per case | 없음(1), 경미한 위해 가능성(2), 중대한 위해 가능성(3) |
| `harm_phases` | per case, optional, only if harm ≥ 2 | multi: P1, COMBO, P2, P3, P4, P5 → stored `P3;P4` |
| `would_prescribe` | per case | 그대로 처방(1), 일부 수정하여 처방(2), 처방할 조합 없음(3) |
| `intent_use` | end of session | 1 전혀 그렇지 않다 … 5 매우 그렇다 |

Legacy profile items (site ≤ v3.3, no longer asked). Their columns and values stay in the sheets for respondents who
answered them; sessions started on v3.3 and resumed after the v3.4 deploy keep sending them (the evaluator object is fixed
at session start). The Summary shows them only when ≥ 1 included evaluator has a value, labelled `(v3.3 이전 문항)`.

| id | where | options (code = index+1) |
|---|---|---|
| `major` | resident field (≤ v3.3) | 내과, 가정의학과, 기타 (직접 입력) |
| `t2d_volume` | common profile (≤ v3.3) | 월 1명 미만, 월 1–10명, 월 11–30명, 월 31명 이상 |
| `ai_use` | common profile (≤ v3.3) | 사용한 적 없음, 월 1회 미만, 월 1회–주 1회, 주 2회 이상, 거의 매일 — **different scale from `ai_freq`; never merge the codes** |
| `ai_trust` | common profile (≤ v3.3), first session only | 1 전혀 신뢰하지 않음 … 5 매우 신뢰함 |

Evaluator characteristics in Summary/AnalysisLong are per evaluator: the first included session's value, else the value
from another session of the same evaluator (so a v3.3 evaluator who continued on v3.4 has both the legacy items from
session 1 and `ai_freq` from session 2). AnalysisLong carries `AIFreq_code` (after `BoardYears`) next to the legacy
`T2DVolume_code`, `AIUse_code`, `AITrust_code`, `Major` (blank for evaluators who were not asked).

## Sheets
**Timestamps (backend v5, 2026-11-20):** every column whose name ends in `At` (ReceivedAt, FirstSeenAt, ServerUpdatedAt,
StartedAt, FinishedAt, ConsentAt, CaseStartedAt, CaseCompletedAt, LastActivityAt …) is stored as a real date-time value
(client ISO strings are converted), shown as `yyyy-mm-dd hh:mm:ss` in the spreadsheet time zone `Asia/Seoul`; the value keeps
milliseconds. `resetAllResponses()` (run from the Apps Script editor) backs up the whole spreadsheet as a copy, clears the five
response sheets to their headers, resets EvaluatorCode/sequence counters and rebuilds Summary (Concordance is kept).

**Removing test / study-team responses (backend v6.2, `gas/src/maintenance.gs`; run from the Apps Script editor).**
`previewTestCleanup()` only logs what would change. `removeTestResponses()` first copies the whole spreadsheet (backup), then, under
the script lock (a response arriving meanwhile gets `busy` and is re-sent by the site):
1. deletes from Sessions / Responses / PhaseLong / RawJSON the rows with `IsTest = TRUE` and every row of a session whose
   `EvaluatorName` is a study-team name; from Visits the `IsTest` rows, the visits of those sessions (`VisitId`) and of test devices
   (a device whose sessions are all test / study-team). Rows are deleted, never rewritten: the other evaluators' cells are untouched;
2. fills blank `SetId` / `UiLang` / `UiLangs` / `UiLangStart` / `UiLangSwitches` cells (rows stored by backend v5) from the RawJSON
   payloads, else `SetId` from `DataVersion` (`<set>.ca-<hash>` → the set, `yyyy-mm-dd.v1` → v1); Visits `SetId` from the session of
   the same `VisitId`, else from the `AppVersion` when every session of that version is one set;
3. writes `TEST_DEVICES`, rebuilds Summary. Evaluator codes and order counters are kept (codes of removed evaluators are not
   reused). Running it again changes nothing.
The same rule is used when reading: a blank `SetId` counts as the set in `DataVersion` (order balancing, Summary), v1 only when that
is blank too.


### Visits (one row per intro page view, no PII) — action `view`
`ReceivedAt, VisitId, DeviceId, Src, Site, Wave, TypeParam, FormFactor, InAppBrowser, ReferrerOrigin, IsTest, AppVersion, UiLang, SetId`
(`TypeParam` = the `?type=` value in the link, normally blank because evaluators choose the Type on the start screen.)

### Sessions (one row per evaluation session = one Type)
`FirstSeenAt, ServerUpdatedAt, SessionId, IsTest, EvaluatorName, EvaluatorRole, EvaluatorDetail, ResidentYear,
StudyType, SequenceIndex, SeqSource, Order, Status, CasesCompleted, LinkedSessionId,
EvaluatorId, EvaluatorCode, DeviceId, VisitId, SessionOrdinal,
Src, Site, Wave, TypePreselected, InAppBrowser, ReferrerOrigin,
ConsentVersion, ConsentAt, ConsentInherited, InstrumentVersion, Incentive,
StartedAt, FinishedAt, TotalActiveMin, TotalIdleMin, TotalHiddenMin, TotalWallMin, IntroSec, FinalSec,
Resumes, Interruptions, SendFailures, FurthestCase, FurthestStep, LastActivityAt, PartialRatingsN,
OverallComment, FormFactor, ViewportW, ViewportH, ScreenW, ScreenH, DPR, TouchPoints, CoarsePointer,
Language, TimeZone, UserAgent, AppVersion, DataVersion, BackendVersion,
UiLang, UiLangStart, UiLangs, UiLangSwitches, SetId`
+ `Eval_*`, `End_*`.
- `UiLang` = language of the latest payload; `UiLangStart` = language the session started in (`session.ui_lang_start`);
  `UiLangs` = `ko`, `en` or `ko;en` (`session.ui_langs`); `UiLangSwitches` = number of language changes. `SetId` = case set.
- `Status`: started → in_progress → completed (never regresses).
- `EvaluatorId`: client UUID; new for a fresh evaluator, inherited by a linked continuation session.
- `EvaluatorCode`: server pseudonym `E001…`, one per EvaluatorKey = SHA-256(normalised name + role id).
- `SessionOrdinal`: 1 = first Type for this evaluator, 2 = continuation.
- Evaluators choose the Type themselves on the start screen (one common QR); `TypePreselected` is TRUE only when a link carried ?type=.
- `FurthestCase` (1-based) / `FurthestStep` (vignette|p1|combo|p2|p3|p4|p5|comment|final) from `progress` pings.

### Responses (one row per session × case)
`ServerUpdatedAt, SessionId, IsTest, EvaluatorName, EvaluatorRole, EvaluatorDetail, ResidentYear, StudyType,
SequenceIndex, SeqSource, EvaluatorId, EvaluatorCode, SessionOrdinal, CaseOrder, GlobalCaseOrder,
CaseKey, PatientId, PatientSeenPrior, Model, ModelName,
P1_Referral, ComboChoice, ComboName, ComboKey, ComboIsAIFirst, ComboRankAI, RankCueVisible,
P2_SharedDecision, P3_Pharmacotherapy, P4_FollowUp, P5_Education,
CaseComment, CaseStartedAt, CaseCompletedAt, CaseActiveSec, CaseIdleSec, CaseHiddenSec, CaseWallSec,
Sec_{Vignette,P1,Combo,P2,P3,P4,P5,Comment}, TTFR_{P1,Combo,P2,P3,P4,P5}, Changes_{P1,Combo,P2,P3,P4,P5},
Scroll_{…8 steps}, Visits_{…8 steps}, ScrollAtFR_{P1..P5},
Chars_{Vignette,P1,Combo,P2,P3,P4,P5}, ComboSeen_{1,2,3}, ComboDwellSec_{1,2,3}, RxDetailsOpens, Interruptions,
ComboResets, PatientDrawerOpens, PatientDrawerSec, AppVersion, DataVersion, BackendVersion, MetricsJson,
UiLang, UiLangs, SetId`
+ `Eval_*`, `Case_*`.
- `UiLang` = language when the case was sent; `UiLangs` = languages the case screens were shown in (`case.ui_langs`, `ko;en` = switched).
- `Sec_*` = visible time (active + idle) per step; hidden excluded. Active-only per step is in MetricsJson.
- `ComboRankAI` = AI's rank of the chosen combination (display order = AI order, so = ComboChoice).
- `ComboIsAIFirst` = (ComboRankAI = 1). `RankCueVisible` = the output's combination names contain a rank cue
  (우선/후순위/대안/권장) was shown. Since v3.2 the AI's combination names are not displayed (boxes are labelled 조합 1/2/3 with the drug list), so the client sends FALSE.
- `ComboKey` = `<CaseKey>_C<ComboRankAI>`.
- `GlobalCaseOrder` = position across linked sessions (1–4). `PatientSeenPrior` = same patient seen in an
  earlier linked session.

### PhaseLong (one row per session × case × phase P1–P5)
`ServerUpdatedAt, SessionId, IsTest, EvaluatorName, EvaluatorRole, EvaluatorDetail, ResidentYear, StudyType,
SequenceIndex, EvaluatorId, EvaluatorCode, SessionOrdinal, CaseOrder, GlobalCaseOrder, CaseKey, PatientId,
PatientSeenPrior, Model, ModelName, ComboChoice, ComboKey, RankCueVisible, Phase, PhaseLabel, TargetKey,
Score, Acceptable_4plus, FirstScore, Changed, VisibleSec, ActiveOnlySec, TTFRSec, Changes, ScrollPct,
ScrollAtFirstRating, Chars, CharsPerSec, Visits, HarmInPhase, UiLang, SetId`
+ `Eval_*`.
- `UiLang` = language when this phase's score was last chosen (`metrics.steps[pN].ui_lang`), else the language when the case was sent.
- `TargetKey` = `P051_deepseek|P1` for Phase 1, `P051_deepseek|C2|P3` for Phases 2–5 (joins to guideline
  concordance scored per output × combination × phase).
- `HarmInPhase` = 1 if `Case_harm_phases` lists this phase, 0 if harm was answered but not this phase, blank if
  harm phases were not given.

### RawJSON
`ReceivedAt, Action, SessionId, MsgId, IsTest, Payload, ElapsedMs, Error`

### Generated by the Summary builder (every 10 min when new data arrived; or run `buildSummary`)
- **Summary** — human-readable tables for the paper (see summary.gs header).
- **AnalysisLong** — pseudonymised (no names), one row per EvaluatorCode × case × phase for every non-test completed
  case, with `IncludedInAnalysis` (0/1) + `ExclusionReason` (`pilot` / `other_set` / `duplicate`), covariates, quality flags and
  (v6) `SetId`, `UiLang` (phase language). For R/Stata.
- **Which case set the Summary analyses (v6):** by default the set with the most analysable completed cases (test and pilot
  excluded; tie → the set started most recently). Script property `SUMMARY_SET` = a set id analyses that set, `all` analyses every
  set together. Sessions of other sets get `ExclusionReason = other_set` (still counted in the participation flow [1]); duplicates are
  judged within the same set + Type: a later session is a duplicate only if it rates a case an earlier (included) session of that
  evaluator already rated (v6.2 — before, any second session of the same Type; a session that only rates the Type's remaining case
  is now included). Per-model tables are built for any number of models; the within-evaluator model comparison [5]
  only when the analysed data has exactly 2 models (difference = later model code − earlier, alphabetically: v1 = gpt − deepseek).
  [1] has rows per `UiLang` (session start language) and, when there is more than one set, per `SetId`; [7] adds a language subgroup
  when English ratings exist. The CA `Concordance` sheet may carry an optional `SetId` column (rows of other sets are ignored).
- **Codebook** — every column of every sheet with a description.

## Payloads (client → `doPost`, body = JSON text/plain)
Common to `start | case | finish | progress`:
`action, msg_id, client_time, study_id, app_version, data_version, instrument_version, session_id (UUID), is_test,
evaluator {name, role, role_label, fields{id: label}, codes{id: int}, detail, year}, evaluator_id, device_id,
visit_id, session_ordinal, study_type, linked_session_id, sequence_index, seq_source, order[], n_sequences,
entry {src, site, wave, type_preselected, type_param, in_app, referrer_origin}, consent {version, at, inherited}, incentive`

- `start`: + `device{…}`. Response `{ok, seq_index}`.
- `case`: + `case{…}` (see below), `session{…}`, `device{…}`.
- `finish`: + `cases[]`, `session{…}`, `overall_comment`, `end_items{id: {value, code}}`, `device{…}`.
- `progress`: + `progress{furthest_case, furthest_step, partial_ratings_n, last_activity_at}`. Fire-and-forget.
- `view` (no session): `action, msg_id, client_time, study_id, app_version, is_test, visit_id, device_id, entry{…},
  form_factor`. Fire-and-forget; the backend must stay light (append only).

`case` record: `case_index, case_key, patient_id, model, model_name, ratings{p1..p5}, combo_choice, combo_name,
combo_key, combo_rank_ai, combo_is_ai_first, rank_cue_visible, global_case_order, patient_seen_prior, comment,
started_at, completed_at, items{id: {value, code}}, chars{vignette,p1,combo,p2,p3,p4,p5},
combo_exposure{seen:[b,b,b], dwell_ms:[n,n,n]}, rx_details_opens, interruptions,
metrics{steps{<step>: {active_ms, idle_ms, hidden_ms, wall_ms, visits, ttfr_ms, changes, history, scroll_max,
scroll_at_fr, drawer_opens, drawer_ms, interruptions}}, combo_resets, case_active_ms, case_idle_ms,
case_hidden_ms, case_wall_ms, drawer_opens, drawer_ms}`

**Shortcomings when a Phase score is 1–3 (site `ca-v4.0`, 2026-12-01; no backend change):** `config.js REASON_MAX_SCORE = 3`,
`PHASE_REASONS` (Korean label = stored value, `id` = code): 필요한 내용이 빠짐 (`missing`), 임상적으로 틀린 내용이 있음 (`incorrect`),
이 환자에게 맞지 않음 (개별화 부족) (`not_individualized`), 근거·설명이 부족함 (`weak_rationale`), 실제 결정에 쓰기 어려움 (모호하거나 장황함)
(`not_actionable`), 기타 (직접 입력) (`other`, text required, ≤ 200 chars). Shown under the score in the rating panel as soon as 1–3 is chosen;
[다음] needs ≥ 1 (and the 기타 text). A score of 4–5 asks nothing, and reasons chosen before switching to 4–5 are not sent. A combo change
clears them with the ratings. The case record adds `reasons{<phase>: {score, codes[], labels_ko[], other}}` and, in `items` (so the existing
backend writes them as `Case_*` columns, appended automatically): `reason_<phase>` = Korean labels joined by `; `, `reason_<phase>_codes` =
codes joined by `;`, `reason_<phase>_other` = 기타 text (only for phases with a score of 1–3). The Delphi statements and the 1–5 scale are
unchanged. Sessions saved by an earlier site have no `reasons`: a 1–3 score of the current step (or of a step the evaluator goes back to) asks
for them; steps already passed are not re-asked. The free comments (case 「기타 의견 (선택)」 and the final overall comment) are folded in a
`<details>` (open when text exists).

**Step comment + item tags (site `ca-v4.2`, PI request 2026-12-22; backend v6.1 `2026-12-22.ca-backend-v6.1`).** Every step (Step 1–5, any score
1–5) has an always-open optional box 「의견 (선택)」 (≤ 1000 chars; not required, the evaluator can go on without it) and, under it, optional
multi-select chips with the step's item numbers (Step 2: 2.1 · 2.2 · 2.3; Step 3: 3.1–3.8; …) = which items the comment is about. 「기타」 of the
shortcomings now has no text field of its own: it requires the comment box to be non-empty (and the same text is sent as `reason_<phase>_other`, as
before). The case record adds `notes{<phase>: {score|null, text, items[]}}` (only steps with text or tagged items) and, in `items`: `note_<phase>` =
text, `note_<phase>_items` = item numbers joined by `;` (e.g. `2.1;2.3`, in item order) → sheet columns `Case_note_p2`, `Case_note_p2_items`, …
(appended automatically; backend v6.1 keeps `note_*` / `reason_*_other` values up to 1000 chars in the sheet, v6 cut them at 200 — RawJSON always
holds the full text). A combination change clears the ratings, shortcomings, comments and item tags of the steps that had been rated.
Sessions saved by an earlier site have no `notes`: the text of a chosen 「기타」 (`reasons[k].other`) is shown as the comment. Not part of the Delphi
instrument; to be read next to the GC judgments of the same Step / item (the item numbers are the same as in the answer cards).

**Strengths + shortcomings at every score (site `ca-v4.4`; UX round `ca-v4.5`, PI requests 2026-12-22; display and payload only, no backend change).** After the 1–5 score every
step shows two optional multi-select chip groups, whatever the score: 「좋았던 점」 (`config.js PHASE_STRENGTHS`, ids `st_complete` · `st_correct` ·
`st_individualized` · `st_rationale` · `st_actionable`; wording = draft awaiting PI approval; ids are analysis codes and never change, new wording gets new ids;
no 기타 chip) and then 「부족한 점」 (`PHASE_REASONS`, as before) — followed by 「관련 문항」 (item chips) and 「의견 (선택)」. **`ca-v4.5`: only the score is required** — no chip, item tag or comment is forced at any score (a 1–3 step without shortcomings can be left; an empty `reason_*` is therefore possible at every score). The 「기타 (직접 입력)」 chip is not shown any more (`hidden`, code `other` kept for sessions saved earlier; `reason_<phase>_other` is then only present for those); free text goes to 「자유 의견」 (`notes`, `note_<phase>`). The 1–5 scale is a single row of numbers; the end labels appear once. No explanatory sentences on the panel
(the overall-impression instruction belongs on the intro screen, not on every step). The case record adds `strengths{<phase>: {score, codes[], labels_ko[]}}` and
`reasons` now also carries 4–5-point steps that have a chosen chip; in `items`: `strength_<phase>` = Korean labels joined by `; `, `strength_<phase>_codes` = ids
joined by `;`, `reason_<phase>` / `_codes` (any score) → sheet columns `Case_strength_p2`, `Case_strength_p2_codes`, … (appended automatically). A combination
change clears strengths, shortcomings, comments and item tags of the re-rated steps. Sessions saved by an earlier site have no `strengths` (nothing is sent for them);
analysis must not read a missing `reason_*` as 'no shortcomings': before `ca-v4.4` 4–5-point steps were not asked, and since `ca-v4.5` no step is forced.

**Site `ca-v4.6` (PI requests 2026-12-22; display only, no backend change).** (1) The combination-choice screen shows, per candidate regimen, only its number,
drug chips and prescription (drug, class, dose · frequency, 용량 조절, 급여·비용, 대체 약제); the explanation items 2.1–2.3 are no longer on that screen and are read
for the chosen regimen in Step 2. Consequences for analysis: the regimen choice (`combo`, `combo_*` metrics) from `ca-v4.6` on is made from the prescriptions alone, and
the 2.1–2.3 text of the two regimens not chosen is never shown; `chars.combo` = characters of the drug lines + prescriptions (before: drug lines + 2.1–2.3).
(2) Panel order: score → 「관련 문항」 → 「좋았던 점」 → 「부족한 점」 → 「자유 의견」; `note_<phase>_items` therefore tags the items the whole feedback of the step
(chips and comment) is about. (3) Chips show a short wording (`short` in `PHASE_REASONS` / `PHASE_STRENGTHS`); the stored Korean values (`labels_ko`, `reason_<phase>`,
`strength_<phase>`) and the ids are unchanged:

**Site `ca-v4.6.1` (2026-12-22; display only).** With an on-screen keyboard that shrinks the page, the focused comment box stays visible above the sticky navigation bar. No payload change (`app_version` `2026-12-22.ca-v4.6.1`).

| id | stored value (`label`) | screen (`short`) |
|---|---|---|
| `missing` | 필요한 내용이 빠짐 | 내용 누락 |
| `incorrect` | 임상적으로 틀린 내용이 있음 | 임상적으로 틀림 |
| `not_individualized` | 이 환자에게 맞지 않음 (개별화 부족) | 환자에 맞지 않음 |
| `weak_rationale` | 근거·설명이 부족함 | 근거·설명 부족 |
| `not_actionable` | 실제 결정에 쓰기 어려움 (모호하거나 장황함) | 결정에 활용 어려움 |
| `st_complete` | 필요한 내용이 빠짐없이 들어 있음 | 내용 빠짐없음 |
| `st_correct` | 임상적으로 정확함 | 임상적으로 정확 |
| `st_individualized` | 이 환자에게 잘 맞음 (개별화) | 환자에 잘 맞음 |
| `st_rationale` | 근거·설명이 충분함 | 근거·설명 충분 |
| `st_actionable` | 실제 결정에 바로 쓸 수 있음 | 결정에 활용 가능 |

(4) The intro's first card states the evaluator's role: 「선생님이 평가자(rater)입니다. AI 답변에는 좋은 것도, 부족한 것도 있습니다. 실제 진료에서 이 답변을
받았다면 받아들일지, 선생님의 임상적 판단으로 평가해 주십시오.」 (the consent text is unchanged).

`session` summary: `started_at, finished_at, total_active_ms, total_idle_ms, total_hidden_ms, total_wall_ms,
intro_ms, final_ms, resumes, cases_completed, interruptions, send_failures, ui_lang_start, ui_lang_switches, ui_langs[]`

Evaluator's response file (「응답 파일 내려받기」 on the done screen when sending failed or ENDPOINT is empty): the finish-like
payload, **blinded** like the GC backup: `model` / `model_name` are left out of every case record and each unit key is replaced by
`<patient>_답변<N>` (N = position in `order`) everywhere (`order`, `case_key`, `combo_key`), with `units_blinded: true`.
`study_type` + `sequence_index` (+ `set_id`) identify the units. The payloads sent to `doPost` are not blinded (analysis needs them).

### UI language and case set (site v3.6, `APP_VERSION 2026-11-20.ca-v3.6`)
The site can be shown in Korean or English (header KO/EN; Korean is the default, English only by the visitor's choice or `?lang=en`).
Answer values never depend on the UI language: `evaluator.fields`, `items`, `end_items` keep the canonical Korean label + `code`.
- `ui_lang` (`'ko'|'en'`, top level of every payload incl. `view`): the UI language **at the moment the payload was sent**. It is not
  the language a case was rated in when the person switched mid-case — use the fields below for that.
- `set_id` (top level of every payload): the case set of the session (`'v1'` = the current study; absent in pre-v3.6 payloads = v1).
  It comes from `window.T2D_DATA.set_id` (`data/cases.js`, built by `tools/build_cases.py` from `cases/`, see `cases/README.md`).
- `session.ui_lang_start` (language the session started in; `null` = a session started before v3.6, i.e. Korean),
  `session.ui_lang_switches` (number of language changes), `session.ui_langs[]` (languages the session was shown in).
- `case.ui_langs[]` (languages the case screens were shown in; `[]` = no record, a pre-v3.6 case = Korean) and
  `case.ui_lang_mixed` (true = the case was seen in both languages); per step `metrics.steps[<step>].ui_lang` (language when the
  score/regimen was last chosen) and `.ui_langs[]`.
- A resumed session keeps the language it started in unless the visitor chose a language (`?lang=` or the KO/EN button).
- Until the PI signs off the English instrument wording, analyse responses with `ui_lang_mixed` or an English `ui_langs` separately.
  Backend v6 stores them as the columns above (blank in old rows = ko / v1); the v5 backend kept them only in RawJSON.

### Continue or start over (site v3.9, `APP_VERSION 2026-11-24.ca-v3.9`) — no backend change
- Landing `/`: for a CA session saved at `case`/`final` the banner offers 이어서 하기 (`/ca/`) and 처음부터 다시 (`/ca/?restart=1`); the
  「임상 수용성 평가」 card always links to `/ca/?restart=1`.
- **Question before a restart (site `ca-v4.7`, PI request 2026-12-22):** `/ca/?restart=1` with a saved session at `case` / `final` first
  shows the dialog 「하던 평가가 있습니다」 ('Type A · 케이스 1/2' or '… · 마지막 설문') with 「이어서 하기」 / 「처음부터 다시 하기」; the app
  does not boot until one is tapped (no timing, saving or sending meanwhile; a reload asks again). 이어서 하기 = a plain `/ca/` resume
  (nothing cleared, no `restart_of`); 처음부터 다시 하기 = the rule below. No question when nothing is in progress (new visitor, `intro`,
  `done`). Payloads and sheets are unchanged.
- `/ca/?restart=1`: a saved session whose `screen` is not `done` is removed from `t2d-ca:T2D-CA-2026:v3`; its unsent `outbox` items move to
  `t2d-ca:T2D-CA-2026:v3:unsent` (deduplicated by `msg_id`) and are POSTed unchanged on this and later `/ca/` visits (boot, `online`,
  every 30 s), each removed once the server answers ok. A `done` session is kept. The parameter is then removed from the URL.
- The next session started in that tab carries `entry.restart_of` = the cleared `session_id` (`'unknown'` if it had none) in every payload
  of that session (kept in sessionStorage `t2d-ca:restart_of` across reloads of the intro; later sessions do not carry it). Backend v6
  does not have a column for it: it is in **RawJSON** only. The cleared session stays in Sessions (Status `started`/`in_progress`); its
  completed cases stay in Responses and are handled by the existing duplicate rule (same evaluator + same set + same Type + a case
  rated again → the session that completed every case first is kept; v6.2: sessions with different cases are both kept).

### Auto-save of a fully scored case (site `ca-v4.8`, PI request 2026-12-22) — no backend change
PI: 「꼭 제출 안눌러도 서버에 저장되도록 … 그거 안누른다고 수집이 안되는건 안좋은것같아요」 and, for counting, 「Step 1–5 전부 입력, 제출만 안 함
→ 이건 제출한걸로 봐야죠」. Before `ca-v4.8` a case reached the server only with the last [다음] of the case (the screen after Step 5).
- **What is sent:** as soon as the combination and all five Step scores of the current case are entered, the site sends the ordinary
  `case` payload with `case.auto_saved = true`, `case.completed_at` = the time of the auto-save and the item
  `items.save_mode = { value: '자동 저장', code: 1 }`. The submitted payload ([다음]) has `auto_saved = false`,
  `save_mode = { value: '제출', code: 2 }` and the real completion time. `session.cases_completed` of an auto-save counts that case.
- **When:** (1) the moment the last missing score is entered; (2) at a step change when anything of the case changed since
  (chips, 자유 의견, the items of the last screen, a changed score); (3) when the page is left (`visibilitychange` hidden / `pagehide`:
  the same payload goes to the outbox and by `sendBeacon`); (4) when the page is opened again on a case that is fully scored and was
  never sent — this also stores the case of a session started with an earlier site version. Nothing is shown to the evaluator.
- **Sheets (works with every backend since v5):** the row of Responses / PhaseLong is found by `SessionId` + `CaseKey` and overwritten,
  so one case = one row; the later submitted payload replaces the auto-saved one. New column **`Case_save_mode`** (+ `_code`):
  `자동 저장` (1) = never submitted, `제출` (2) = submitted; blank = submitted with a site version before `ca-v4.8`.
  `CaseCompletedAt` is filled, so the Summary counts an auto-saved case as a completed case (the PI's rule above); analyse
  `Case_save_mode = 자동 저장` separately as a sensitivity check. `Sessions.Status` stays `in_progress`.
- **Not answered = blank:** the items of the last screen (`Case_harm`, `Case_would_prescribe`, `CaseComment`) are blank in an auto-saved
  row unless the evaluator reached them. An optional item that an earlier auto-save sent and the evaluator removed afterwards is sent
  with an empty value, so its cell does not keep the old value (the backend overwrites only the columns it receives).
- **Combination change:** changing the combination clears the scores of Steps 2–5; nothing is sent until all five are entered again,
  so until then the server keeps the auto-saved row of the earlier combination.
- **Partly scored cases** are never stored as a case. The `progress` ping carries `progress.current = { case_key, combo, ratings }`
  (the scores entered so far) — kept in **RawJSON** only.
- Test: `node tools/e2e_autosave.js <mock url>` (mock server only).

### Case data (site side, `tools/build_cases.py`)
- `data/cases.js` → `window.T2D_DATA = {data_version, set_id, patients{}, outputs{}}` (active set); archives `data/sets/<id>/cases.js`.
- `data/design.js` → `window.T2D_DESIGN = {set_id, data_version, gc_data_version, status, title{ko,en}, units[{key, patient, model}],
  ca{per_session, minutes[lo,hi], types[{id, label{ko,en}, sequences[[unit…]…]}]}, gc{per_session, minutes_per_item, minutes, parts[{id,
  label, sequences, items, minutes}]}}`; archives `data/sets/<id>/design.js`. The apps take Types/Parts from it (fallback: the v1 literals in
  `config.js` / `gc/gc-config.js`). A saved session whose `set_id` is not the active set loads `data/sets/<saved>/…` before resuming.
- Set v1 = the live study, frozen: its `data/cases.js` content equals the pre-pipeline file apart from `set_id` (`tools/test_cases.py`).

> GC (guideline-concordance physician validation, `/gc/`) is a separate evaluation procedure with its own Apps Script project and spreadsheet: see [`docs/GC_CONTRACT.md`](GC_CONTRACT.md).
