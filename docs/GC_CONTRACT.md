# GC track (guideline-concordance physician validation) — data contract v4

Second track next to clinical acceptability (CA, `https://eval.asclep.org/ca/`). Entry: `https://eval.asclep.org/gc/` (own QR
`qr/gc.png`, `?src=qr`), or from the landing page `https://eval.asclep.org/` (integrated QR `qr/main.png`), which passes `src`/`site`/`wave` on.
Endocrinology board-certified specialists (내분비대사내과 분과전문의, self-reported) check **AI Rater judgments and the AI audit's opinion
on them**. Which judgments: the case set decides (`cases/sets/<id>.json` `gc.items`). Set v1: every judgment the AI audit flagged (△/✗).
Set v3 (open since 2026-12-02): P051 × Claude Fable 5.2 / GPT-6.1 Sol, 7-sentence answers (exam `exam_ko_v8_s7`), 10 judgments per answer —
every ✗, every △ a physician can check on screen, and risk-based ✓ (the manifest's `_comment` and `why` fields give the rules per item).
Set v4 (built 2026-12-03, frozen; goes live when `cases/active.json` `gc_set` = `v4`, after backend v6 is pasted): the main run
`20261202_ko_profile12_s7`, P011 + P051 × 4 CDSS, the PI's two Part documents (format 3), **two AI audits** and references, Parts A/B of
4 blocks × 5 judgments each, chosen by seeded stratified random selection (below).
Set v5 (built 2026-12-04, GC only, never live, not frozen; superseded by v6, whose main Parts use the same Part documents): v4's CDSS
answers, Parts, blocks and seed;
the PI's re-scored Part documents of 2026-12-04 (`cases/sources/gc/2026-12-04_Part{A,B}_s7_report.md`: the Rater and **both audits cite a
guideline reference on every judgment**); Phases 3–5 only, strata by which audit flagged (below). Instrument v4 with the **two audits'
display order counterbalanced per judgment** (instrument v4.1, below); backend v7 (v6 was never pasted).
Set v6 (built 2026-12-04, **live since 2026-12-05**, frozen; replaces v5): four evaluations ("tracks") on the same CDSS answers — a
senior pilot that compares two AI Raters and two AI audits, then the main evaluation with the AI Rater and one AI audit (next section).

## Tracks — set v6 (site `gc-v6.0`–`gc-v6.1`, backend `2026-12-04.gc-backend-v8`)
**Live since 2026-12-05** (`cases/active.json` `gc_set` = `v6`, set frozen). Backend v8 runs as a new Apps Script deployment of the
same project (same spreadsheet); `gc/gc-config.js` ENDPOINT points at it. Site `gc-v6.0.1` adds the hand-off below and fixes three
screen defects found by `tools/e2e_gc_tracks.js` (answer pop-up of a quote in the judged answer itself, a preference '기타' text that
survived a change of the preferred side, focus scrolling on phones; keyboard focus inside the source pop-up). Site `gc-v6.1`
(PI 2026-12-05, before go-live) = **3 judgments per CDSS answer × combination (36 per Part)**, the screen **by combination group**
and **evidence markers inside the reasoning text** (below); no backend change.

**Sessions of an archived set and a link to another Part (site `gc-v6.0.1`).** `gc.js` `parkForLink()` runs before the set is chosen:

| stored `gc:state:v2` | link | result |
|---|---|---|
| preview session (`preview: true`, started from a `?preview=` link; nothing is ever sent for it) | any link without `?preview=` | moved byte-for-byte to `gc:preview:state:v2` before anything else; the link opens the real start screen (site `gc-v6.1`, see below) |
| a start that never finished (`screen: 'starting'`: [시작] pressed, the page closed while the order was assigned) — first session | any | removed (nothing in it to send) and its set is not loaded: the active set's start screen opens (before `gc-v6.1` an archived set's stopped start opened that set's start screen, so a new session started on the superseded set) |
| a start that never finished — continuation (`linked_session_id`) | any (`?part=` = another Part of the active set: parked first, as below) | back to its continuation draft (`gc:draft:v2`: evaluator, consent, `done_parts`, the previous Part's unsent answers as `pending`) on its own set; [시작] sends them with the new session (before `gc-v6.1` the state was removed with those answers) |
| session of the active set | any | resumes (the link's `?part=` is ignored) |
| session of an archived set (e.g. v3) | `/gc/` (no part) or `?part=` = its own Part | resumes on its own set (unchanged) |
| unfinished session of an archived set, or finished with unsent answers | `?part=` = another visible Part of the active set | moved byte-for-byte to `gc:parked:v2:<session_id>`; the link's Part starts; the start screen shows 「이전 검증 이어서 하기」 |
| finished session of an archived set, nothing unsent | `?part=` = another visible Part of the active set | dropped (all answers are on the server); the link's Part starts |
| no session, only an archived set's continuation draft (`gc:draft:v2`, `linked`) for another Part | `?part=` = another visible Part of the active set | draft removed (no answers in it) |

「이전 검증 이어서 하기」 (start screen only, no session in progress; the evaluator's name is not shown) writes the parked state back to
`gc:state:v2` and reopens `/gc/` without `part`, so the archived session resumes on its own set and sends anything still unsent.
The session started from the link carries `entry.parked_of` = the parked session id (GC_Raw payload only; no sheet column).
If another tab stored a session on this browser after the start screen was drawn, 「이전 검증 이어서 하기」 parks that session first (a
preview session goes to `gc:preview:state:v2`) instead of overwriting it (site `gc-v6.1`). `tools/e2e_gc_tracks.js` run `starting`
checks the two stopped-start rows, parking a stopped continuation and this swap.
`?preview=` links never park. Checked end to end with states written by the 12-02 site (`gc-v3.0.1`) and by origin/main.

**Preview sessions continue only on preview links (site `gc-v6.1`).** Before, a session started from `/gc/?preview=<set>` (stored in
`gc:state:v2` with `preview: true`, never sent) was resumed by any later link on that browser, so an evaluator who had looked at a
preview and then opened the real link would have answered inside the preview session and nothing would have reached the server.
Now `separatePreview()` runs first in `ensureSet` (before `parkForLink` and `savedSetId`): on a link without `?preview=` it moves a
stored preview session to `gc:preview:state:v2` and a preview continuation draft (`gc:draft:v2` with `linked` and `preview: true`,
written by `restart(nextPart)` of a preview session) to `gc:preview:draft:v2`, byte-for-byte; the real start screen opens and nothing
of the preview is parked, loaded or sent. A `?preview=` link with no stored session or draft moves them back (the session first) and
continues where it was. A real session still resumes, and sends, on a preview link (unchanged). `?reset=1` also clears the two
`gc:preview:*` keys. `tools/e2e_gc_tracks.js` run `previewsep` checks both directions, the draft and the reset.

**An archived set's files cannot be loaded (site `gc-v6.1`).** A stored session (or continuation draft) of another set needs that
set's files (`gc/data/sets/<id>/gc_items.js`, `data/sets/<id>/cases.js`, `design.js` — `design.js` included: before `gc-v6.1` a
failed `design.js` fell back silently to `GC_CONFIG.PARTS`, set v1's Parts, which offered a v3 respondent a nonexistent Part B; that
fallback is kept only for set v1, and the active set uses it only when those Parts fit the loaded data). If they fail to load (network), `ensureSet`
tries twice more (after 0.7 s and 1.4 s, with a fresh `?r=` address) and then shows 「진행하던 검증의 자료를 불러오지 못했습니다」 with
「다시 시도」 (= reload) and nothing else (no start screen, no dock). The stored state is left byte-for-byte as it was and is never
opened with the active set's data: `load()` refuses a state whose `set_id` differs from the loaded set (a malformed `set_id` →
a fresh start instead). A preview link (`?preview=`) without a stored session falls back to the active set as before.
`tools/e2e_gc_tracks.js` run `loadfail` checks all four cases (down: 3 tries, the screen, state unchanged; back: resumes on its set
and item; a one-request blip: resumes without the screen; only `design.js` down: the same 3 tries and screen).

`/gc/` offers four evaluations (Parts); the evaluator picks one on the start screen (cards grouped 사전 검증 / 본평가):

| Part | kind | label | who | content | judgments |
|---|---|---|---|---|---|
| RC | `rater_compare` | AI Rater 비교 검증 | senior pilot | P051 × 4 CDSS: two AI Raters' judgments of the same element, side by side | 36 (about 55–60 min) |
| AC | `audit_compare` | AI Audit 비교 검증 | senior pilot | P051 × 4 CDSS: the AI Rater's judgment and two AI audits of it, side by side | 36 (about 75–80 min) |
| A | `main` | 본평가 Part A | endocrinologists | P051 × 4 CDSS: AI Rater + one AI audit (instrument v3 flow with references) | 36 (about 60–65 min) |
| B | `main` | 본평가 Part B | endocrinologists | P011 × 4 CDSS, same | 36 (about 60–65 min) |

Every Part = 4 CDSS answers × 3 drug combinations × **3 judgments** (PI 2026-12-05: the same number for every combination).

- **Pilot gate**: parts with `pilot: true` (design.js `gc.parts[]`, every non-main kind) are offered only while
  `window.T2D_FEATURES.gc_pilot !== false` (`assets/features.js`). With the flag off they disappear from the start screen, from the
  done screen's "이어서" buttons and from `?part=`; a pilot session already in progress still resumes and finishes (its Part stays known).
  The done screen offers only Parts of the same group (pilot → the other pilot Part, main → the other main Part).
- **Identities** (cases/models.json `ai_models` codes) are in the manifest (`gc.judges`, `gc.parts[].judges`) and in the backend copy
  `gc/data/sets/v6.json` only — never on screen, never in the screen data: Rater `haiku`, audits [`opus`, `terra`]; RC Raters
  [`haiku` = r1 (the report Rater), `kimi` = r2] with each Rater's audit `opus` (backend copy only, not shown); AC audits a1 = `opus`
  (report audit 1), a2 = `terra` (report audit 2). Main Parts show audit a1 (`opus`).
- **Positions A / B** (A = left on a wide screen, top on a phone). `item.left` (1|2) = the identity (r1/r2 for `raters`, report audit
  1/2 for `audits`) shown at A in pattern 0; the session pattern `audit_pattern` (0|1) flips it: index (0-based, into `raters` /
  `audits`) at A = (`left` − 1) XOR `audit_pattern`, and B shows the other one (`gc.js idxAt`). Pilot sessions get the
  pattern from the backend together with the presentation order (gc_start `audit_patterns: 2` — the v7 mechanism; balanced per Part),
  fallback `seq_index % 2` (`audit_pattern_source` = server | seq | test; test links `?apattern=0|1`). `left` is balanced 50:50 per
  selection cell (and per unit, Part and, in RC, the direction of a verdict disagreement), so with any pattern every cell shows each
  identity at A half of the time.
- Screen data `GC_DATA` (`tracks: true`): `units[key]` = `{key, out, part, kind, patient, model, run, items, concordance_base}` where
  `out` = the `T2D_DATA.outputs` key of the answer shown (main unit keys = the answer key `P051_claude`; pilot keys are prefixed
  `RC/P051_claude`, item ids `RC/P051_claude|C1|Q3.3-01`, `base_id` = the source judgment id). Items: common `{id, base_id, unit, patient,
  combo, question, question_text, element, title, criterion, source {label, quote}, target_key, basis, nf}`; main `+ rater, audits [1],
  final, finals`; audit_compare `+ rater, audits [2], final, finals, left`; rater_compare `+ raters [2], rater_nf, left`.
  **Guideline references**: every guideline reference has `seg` = the indices of the element's source passages (`source.quote` split on
  `' … '`) its quote is taken from (`[]` = not found verbatim). `GC_DATA.sources[element]` = `{items: [{s, doc, year, kind, sec, num, grade,
  sub}], segs: [{i, c, how}]}` (`tools/cases_lib/guideline.py`): the element's source items and, per passage, its item `i` (or candidate
  items `c` when uncertain), `how` = single | rec | consensus | agreed | adjudicated | uncertain | none.
- **Screen order by combination group (site `gc-v6.1`, PI 2026-12-05: '조합 1 기준부터 순차적으로', so the regimen does not change
  from one judgment to the next):** group 1 → 2 → 3, 12 judgments each (the 4 answers × 3); inside a group the answers in the
  session's presentation order (Latin square, unchanged), 3 judgments each in reading order. `gc.combo_groups` (manifest, written by
  `tools/select_gc_items.py`; `{answer: [group of combination 1, 2, 3]}`, carried as `group` on every item of the screen data and the
  backend copy) puts combination 1 of every answer in group 1 and permutes the others so that a group holds the same drug classes in
  as many answers as possible (v6: only P011 DeepSeek's combinations 2 and 3 swap → every P011 group has one regimen class set; P051's
  answers differ in their regimens, combination 1 = each CDSS's first choice). Each group starts with an intro screen (pills "조합
  묶음 g / 3" and "판정 a–b / 36"; title "조합 묶음 g"; the regimen of each answer in this group in answer order: "답변 n · 조합 k" + its
  drug chips; the how-to and the patient card only before group 1; on group 1 of a continuation, a patient seen in the previous Part
  gets a note: 「이 환자와 CDSS 답변은 이전 Part와 같습니다. 다만 답변 번호(순서)는 이전 Part와 다릅니다」 when the previous Part showed
  the same CDSS answers — RC ↔ AC, P051 × the same 4 answers; each Part assigns its own order — (「… (답변 번호도 같습니다)」 when the
  order is the same too), 「… 일부는 이전 Part와 같습니다」 when some were, else 「… 이번에는 다른 CDSS 답변입니다」 as before
  (`prev_outs` = the answers shown in order, carried by the continuation draft and the state). **No count of judgments anywhere** (PI 2026-12-05: not per group,
  not per combination); the only numbers are the progress: "판정 a–b / 36", the top bar "묶음 g/3 · 판정 k/36" and the dock "판정
  k / 36". Every item head shows the pill "답변 n · 조합 k", ① is titled "CDSS 답변 n · 조합 k" and shows the regimen's drug chips. The
  recap on the final screen has one heading per group ("조합 묶음 g · 환자 P051") and numbers the rows 1–36 in screen order. `item_order`
  in the payload = the screen ordinal (1–36), `unit_order` = the answer's position in the session order (1–4), so the analysis keys are
  unchanged. The progress beacon (`GC_Sessions.FurthestUnit` / `FurthestItem`) at a group intro = the last judgment before it (an intro
  belongs to no answer). Sets that are not tracks sets (v1–v5) keep their answer-by-answer order.
- **Evidence markers (site `gc-v6.1`, tracks sets):** the references of a Rater judgment or an audit are no longer listed below it;
  each becomes a small marker inside the reasoning text (판정 사유 / 감사 의견), at the end of the sentence it supports — the sentence
  that shares the most words (numbers, English words, Korean syllable pairs) with the reference's quote and label (score ≥ 2; equal
  best scores → the later of those sentences); otherwise the last sentence. Marker text = the kind of source: 가이드라인 / 답변 인용 /
  채점 기준 / 환자 기록 / 근거; when one kind repeats in a reasoning they are numbered 1, 2, … in reading order (sentence, then reference
  order). A quote of the CDSS answer is called 「답변 인용」, never 'CDSS 답변 …' (that is the screen's name of an answer); its pop-up is
  titled 「CDSS 답변 n의 인용」 (n = the answer being judged). The reasoning text keeps `lang="ko"`, the markers the screen language.
  A marker opens the same reference pop-up as before; an empty reasoning text with references shows the markers after "근거:".
  Display only: the payload's `opened.refs` counts these pop-ups as before. **Limitation:** the placement is a word-overlap heuristic,
  so a marker can sit at a sentence other than the one the reference supports. Most reasoning texts are one sentence (no choice); in
  the AC Part the last-sentence fallback places 16 of audit 2's 94 markers vs 6 of audit 1's 79 (the review before go-live judged
  4 vs 2 AC markers to sit at another sentence than the one they support) — an asymmetry to keep in mind for the audit comparison.
  The reference itself is always the right one; only its position in the text can be off. Rubric field names in reasons and opinions are shown as screen
  words (`guideline_text` → 가이드라인 원문, `guideline_quote` → 가이드라인 인용, `deduct_if` → 감점 기준, '항목(의) (전체) source' → 항목(의)
  (전체) 가이드라인 출처; v3 has none of the last form).
- **Flows** (reading order top → bottom; questions are in the page under what they ask about):
  - `main`: 채점 항목 → ① CDSS 답변 → ② AI 채점 → 질문 1 (AI 채점에 동의?) → ③ AI 감사 (locked until 질문 1 is complete) →
    질문 2 (AI 감사에 동의?). Questions, reasons and payload = instrument v3 (one audit) plus references and pop-ups.
  - `rater_compare`: 채점 항목 → ① CDSS 답변 → ② **AI 채점 A · B** side by side (verdict, 감점 유형, 판정 사유, 인용, references) →
    **질문 1 "이 판정 항목의 올바른 판정은 무엇입니까?"** (Met (−1) / Not met (0)) → **질문 2 "어느 AI 채점이 더 낫습니까?"**
    (A가 더 나음 / 비슷함 / B가 더 나음) + reasons (≥ 1; `GC_CONFIG.PREF_REASONS.rater_compare` for A/B, `PREF_REASONS.same` for 비슷함;
    'verdict' is offered only when the two verdicts differ; 기타 needs text).
  - `audit_compare`: 채점 항목 → ① → ② AI 채점 → 질문 1 (= main 질문 1) → ③ **AI 감사 A · B** side by side (both open together when
    질문 1 is complete), each followed by its own question **질문 2-A / 2-B "AI 감사 A(B)의 의견에 동의하십니까?"** (main 질문 2
    reasons of that audit's kind) → **질문 3 "어느 AI 감사가 더 낫습니까?"** (A / 비슷함 / B) + reasons (`PREF_REASONS.audit_compare`
    / `PREF_REASONS.same`; 'correction' only when an audit changed the verdict).
  - **Reference pop-ups** (every kind): each reference (Rater, audit, the element's guideline source) opens a dialog — a guideline
    reference shows the source item(s) it comes from (e.g. "ADA 2026 · Section 9 · 권고 9.10 (근거 수준 A)", "Table 9.2", "Section 9
    본문", "ADA/EASD 2026 합의문 · Fig. 4", "HIRA 고시 2026-117 · 가.2)가)(1)"), the passage with the quoted words highlighted and
    (folded) every passage of the element; a CDSS-answer reference shows that answer with the quote highlighted; a criterion reference
    the criterion; a patient-record reference the quote and a button to the record. Uncertain items are shown as candidates, never guessed.
    5 of the 322 guideline references of v6 quote words not found verbatim in the element's passages (`seg` = []): their pop-up says
    so and opens every passage of the element instead of marking one.
  - End items: main Parts ask `GC_CONFIG.END_ITEMS`; pilot Parts ask none (optional comment only).
- **Payloads** (every payload of a tracks set carries `kind`; other sets unchanged):
  - `gc_start`: pilot Parts send `audit_patterns: 2` (response `audit_pattern` = the session's side pattern); main Parts of v6 send none.
  - `judgment`, kind `main`: the instrument v3 record + `kind`, `base_id`, `n_audits` (1), `opened.source`, `opened.refs`.
  - `judgment`, kind `rater_compare`:
    ```
    item_id, base_id, kind, unit, unit_order, item_order, patient, combo, question, element, target_key,
    audit_pattern (0|1), left_identity ('r1'|'r2' = the Rater shown at A), r1_verdict, r2_verdict (as shown),
    phys_verdict ('met'|'deducted' = 질문 1), r1_correct, r2_correct (bool: Rater verdict = phys_verdict),
    pref_position ('A'|'B'|'same'), pref ('r1'|'r2'|'same'), pref_reasons [codes], pref_reasons_ko [labels], pref_other,
    answered_at, item_ms, active_ms, ttfd_ms, pref_ttfd_ms, changes, visits, ui_lang, ui_langs, ui_lang_mixed,
    opened {criterion, full_answer, basis, patient, source, refs (number of reference pop-ups opened)}
    ```
  - `judgment`, kind `audit_compare`: the instrument v4.1 record (`rater_*`, `audit_*` = a1 = report audit 1, `audit2_*` = a2, `agree`,
    `agree2`, `phys_verdict`, `n_audits` 2, `audit_order` '1-2' = a1 at A / '2-1' = a2 at A, `audit_pattern`; `pre_audit_*` /
    `pre_audit2_*` = 질문 1 at the moment both audits opened, `pre_audit2_audit_agree` = `pre_audit_audit2_agree` = null) + `kind`,
    `base_id`, `left_identity` ('a1'|'a2'), `pref_position`, `pref` ('a1'|'a2'|'same'), `pref_reasons`, `pref_reasons_ko`,
    `pref_other`, `pref_ttfd_ms`, `opened.refs`.
  - `instrument_version` = `GC_CONFIG.INSTRUMENT_VERSIONS` `main6` / `rc6` / `ac6`.
- **Backend v8** (`GC_BACKEND_VERSION 2026-12-04.gc-backend-v8`; contains v7): main rows → `GC_Judgments` as before (one audit); pilot
  rows (rater_compare, audit_compare) → new sheet **`GC_Pilot`** (one row per session × item, same upsert rules), never in the main
  adjudication/concordance; `GC_Sessions` + `Kind` (appended; ItemsDone of a pilot session counted from GC_Pilot); new sheet
  **`GC_PilotSummary`** (judge names from the set JSON): RC — each Rater's accuracy vs the physician verdict (Wilson 95% CI, paired
  McNemar), preference r1 / same / r2 (exact sign test on non-ties) overall and by cell, position effect, reason counts, each Rater's
  hidden audit vs the physician; AC — each audit's agreement and verdict match with the physician, detection of Rater errors
  (sensitivity / false alarm, paired McNemar), preference a1 / same / a2, position effect, reason counts. Details: `gas/gc/gc_pilot.gs`.

**Selection of set v6** (`tools/select_gc_items.py` → `tools/cases_lib/select_tracks.py`; rule in `cases/sets/v6.json` `gc.sampling`;
`tools/test_cases.py` re-derives every property below independently):
- **Frame**: Phases 3–5 (`"phases": [3, 4, 5]`), every judgment of those Phases (`"eligible": "all"`; a quote the report marks as not
  found stays in and is flagged on screen). RC: the judgments of the rater-comparison document (one pair per element × combination).
- **Blocks**: one CDSS answer × one of its drug combinations (`P051_claude|C2`); every block gets exactly `per_block` = 3 judgments
  (12 blocks → 36 per Part).
- **Cells** (the coverage the PI asked for: Met / Not met × ✓ / △ / ✗ for every Rater and audit; census = as many as the blocks allow,
  n = exactly, rest = the remaining places; "a + b" = Met + Not met). RC: `disc-r1x` · `disc-r2x` · `disc-bothx` · `disc-nox` (the two
  Raters' verdicts differ; which judgment the hidden audit marked ✗) and `conc-bothf` census, `conc-r1f` 2, `conc-r2f` 2, `conc-ok` rest
  split by verdict → selected: disc-r1x 12 of 17, disc-r2x 3 of 3, disc-nox 9 of 11, conc-bothf 3 of 3, conc-r1f 2, conc-r2f 2,
  conc-ok 2 + 3 = 36 (24 disagreements, 12 agreements). AC: `a1x`, `a2x`, `a1minor` census, `a12x` 4, `a12minor` 4, `a2minor` 6,
  `a12ok` rest split → a1x 4 of 4, a2x 9 of 11, a1minor 2 of 2, a12x 4, a12minor 4, a2minor 6, a12ok 3 + 4 = 36. Main A and B: Rater
  verdict × the shown audit's mark — Met ✓ 7, Met △ census, Met ✗ 7, Not met △ 7, Not met ✗ census, Not met ✓ rest → A: Met ✓ 7 ·
  Met △ 4 of 8 · Met ✗ 7 · Not met ✓ 8 · Not met △ 7 · Not met ✗ 3 of 3; B: 7 · 4 of 4 · 7 · 9 · 7 · 2 of 2. A census cell stops short
  only where its blocks are full (the tool reports it; `tools/test_cases.py` checks that every census judgment left out has its block
  full of census or n-cell judgments).
- **Complexity first** (`cases/expert/gc_complexity.json`): every patient × rubric element of Phases 3–5 (144) is rated 1–5 for how
  demanding it is for a diabetes specialist to judge for this patient (sub-scores reasoning, nuance, stakes, patient fit). Two
  independent passes, each **blind to every CDSS answer, AI Rater verdict and AI audit** (only the element's title, criterion, Phase and
  the patient record), instructed as senior diabetes specialists (ADA Standards of Care 2026, ADA/EASD 2026 consensus, HIRA 2026-117);
  a third pass adjudicates |Δ| ≥ 2 or patient fit 1 vs 3 (none needed); otherwise `overall_final` = mean of the two. Agreement:
  108 / 144 exact, 36 differ by 1, 0 by ≥ 2, quadratic weighted κ 0.907. **These are AI-proxy expert ratings** (`method.status`): the PI
  spot-checks them; they only rank judgments inside a cell. Tiers: high ≥ 3.5, mid ≥ 2.5, low below.
- **The exact rule** (`select_tracks.py` docstring): priority = 10 × tier (high 2 · mid 1 · low 0) + `overall_final` + a seeded
  tie-break below 0.001 (the same rubric element wins in every answer of a combination group when tier and complexity tie); per Part
  the selection maximises Σ priority + 100 per census judgment − 2 × m(m − 1)/2 per census cell (where blocks cannot hold every census
  judgment, the rarer cell keeps its judgment) − 0.4 × m(m − 1)/2 per cell × block and per verdict half of a split rest cell (spread)
  − 50 per judgment over the **element cap of 4 judgments of one rubric element per Part** (soft; in v6 exceeded once: RC Q3.8-15,
  5 judgments, all disagreements) subject to exactly 3 per block and every n cell at its count. Solved exactly by branch-and-bound
  (Lagrangian bound over the min-cost flow without the block counts; feasible choices from a min-cost flow with the block counts and
  the cap priced by multipliers); the result equals an independent MILP solution (HiGHS, outside the repository) on all four Parts.
  The optimum of Parts A and B is not unique: each has a second choice of the same value (two judgments of the same cell, equal in
  priority, exchanged between two answers of one combination group); the flow's deterministic order picks one and the frozen archive
  keeps it. RC and AC have a unique optimum.
  Tested (`tools/test_cases.py`, objective recomputed there): no exchange inside a block and no move of an n-cell place to another block
  improves it; inside a cell × block no left-out judgment outranks a selected one unless its rubric element is already at the cap.
  Phases chosen: RC 3: 22 · 4: 3 · 5: 11; AC 25 · 0 · 11; A 30 · 0 · 6; B 22 · 6 · 8 (P051 has few Phase-4 elements of high tier; a
  Phase floor is an open PI option). The tie-break rarely decides, so the 4 answers of a group are mostly judged on different rubric
  elements (they fall in different cells); a stronger element overlap would trade off complexity or cell coverage (PI option).
- **Weights**: `gc.sampling.strata[Part][cell][tier]` = {N eligible, n selected} — the selection is a disproportionate
  stratified sample, so Part-level rates are reported per cell × tier or re-weighted by N/n (backend: `stratum`, `stratum_N`,
  `stratum_n` on every judgment). The complexity-first choice inside a cell means the sample represents the **clinically demanding**
  judgments of each cell, not a random sample of the cell: say so when generalising.
- **Left / right**: comparison Parts get `left` (1|2) halved (±1) per cell, per CDSS answer, per Part and (RC) per direction of the
  verdict disagreement (seeded attempts, `assign_left`); the session's `audit_pattern` flips it, so each identity is at A equally often.

**Preference reasons of the pilot Parts (`GC_CONFIG.PREF_REASONS`; draft wording awaiting PI approval, codes fixed — the backend
stores the codes and the Korean labels):**

| list | code · label (hint) |
|---|---|
| `rater_compare` (A / B preferred) | `verdict` 판정이 맞음 (다른 쪽의 판정은 틀림; only when the two verdicts differ) · `reason` 판정 사유가 더 정확함 · `quotes` 답변 인용이 더 정확함 · `refs` 근거(Reference)가 더 적절함 · `patient` 환자 정보를 더 정확히 반영함 · `concise` 더 간결하고 명확함 · `other` 기타 (text) |
| `audit_compare` (A / B preferred) | `caught` 실제 오류를 바르게 짚음 · `no_false` 문제없는 채점을 바르게 인정함 · `correction` 보정한 판정이 맞음 (only when an audit changed the verdict) · `explanation` 감사 의견이 더 정확하고 구체적임 · `refs` 근거(Reference)가 더 적절함 · `concise` 더 간결하고 명확함 · `other` 기타 (text) |
| `same` (비슷함) | `both_good` 둘 다 적절함 · `both_flawed` 둘 다 비슷한 문제가 있음 · `minor_diff` 차이가 사소함 · `other` 기타 (text) |

## Instrument v4 — three questions per judgment (site `gc-v4.0`/`gc-v4.0.1`, backend `2026-12-04.gc-backend-v6`; sets with two AI audits; v4.1 = site `gc-v4.1`, backend v7, counterbalanced audit order, below)
Used whenever an item has `audits` with two entries (set v4); a set with one audit (v1, v3) keeps instrument v3 below, unchanged.
`session.instrument_version` = `GC_CONFIG.INSTRUMENT_VERSIONS['2']` (`'2o'` when the items carry `audit_first`, set v5~).
In v4 the numbers below are report audits in a fixed order; from v4.1 ③/④ are positions (see "Audit display order").
Reading order: 채점 항목 (+ **가이드라인 출처**: name always shown, 원문 folded, `opened.source`) → **① CDSS 답변** → **② AI 채점**
(verdict, 판정 사유, **Reference (판정 근거)**: `〔label〕 “quote”` list) → **질문 1** → **③ AI 감사 1의 의견** (mark, opinion, its
references) → **질문 2** → **④ AI 감사 2의 의견** → **질문 3**. ③ opens when 질문 1 is complete; ④ opens when 질문 1 and 2 are complete
(locked placeholder "질문 {p}에 답하시면 AI 감사 {n}의 의견이 열립니다"; nothing of a locked audit is in the page). Once open, stays open.
- Verdict wording (`verdict_style: "criterion"`, `GC_CONFIG.VERDICT_STYLES`): **Met (−1)** = 감점 기준에 해당함 · 1점 감점 (code
  `deducted`), **Not met (0)** = 감점 기준에 해당하지 않음 · 감점 없음 (code `met`). Codes never change; only labels follow the set.
- 질문 1 = instrument v3 질문 1 (same reasons). 질문 2 / 질문 3 = instrument v3 질문 2 asked once per audit ("AI 감사 {n}의 의견에
  동의하십니까?"), each with the reason list of that audit's own kind (ok / minor / major, same codes). Consistency notes per audit.
- A quote the report's own check could not find in its source is shown with "보고서의 자동 대조에서 원문을 찾지 못한 인용"
  (set v4 selects only judgments without such quotes; see eligibility).
- The physician verdict (질문 1) and `agree` / `ai_final` / `ConcordanceScore` refer to **audit 1**, as in v3; audit 2 is recorded
  next to it. `ai_final2` = audit 2's corrected verdict when it marks ✗, else the Rater verdict. Like `ai_final` for audit 1, it is a
  hypothetical "if the ✗ correction were accepted": the reports keep the Rater's score (audits are opinions).

`judgment` payload (v4) — the v3 fields plus (only when the item has two audits; one-audit sets send exactly the v3 payload):
```
n_audits (2), opened.source (bool), stratum ('F'|'M'|'N'), stratum_N, stratum_n,
audit2_mark, audit2_category, audit2_corrected, ai_final2, audit2_agree (bool), audit2_kind, audit2_reasons [codes],
audit2_reasons_ko, audit2_other, agree2 (physician verdict = ai_final2), consistency_note2,
pre_audit2_rater_agree, pre_audit2_phys_verdict, pre_audit2_audit_agree (질문 1·2 at the moment ④ opened),
reveal2_ms (item time when ④ opened), audit2_ttfd_ms (from ④ opening to the first 질문 3 choice)
```
Columns appended at the right (backend v6; blank = a row of a one-audit set; the `Audit*` columns before them = audit 1):
GC_Judgments `NAudits, Audit2Mark, Audit2Category, Audit2Corrected, AIFinal2, Audit2Kind, Audit2Agree, Audit2Reasons, Audit2ReasonCodes,
Audit2Other, AgreeWithAIFinal2, PreAudit2RaterAgree, PreAudit2PhysVerdict, PreAudit2AuditAgree, ConsistencyNote2, Audit2RevealSec,
Audit2TTFDSec, OpenedSource, Stratum, StratumN, StratumSampled, SampleWeight` (weight = N/n); GC_Sessions `Audit2AgreeN, Audit2DisagreeN`;
GC_Adjudication `Audit2Mark, Audit2Category, AIFinal2, Audit2AgreeN, Stratum, StratumN, StratumSampled, SampleWeight`; GC_Concordance
`Met_AI2, Score_AI2` (concordance if audit 2's corrections were applied). The server takes marks, finals and strata from its copy of the
set (`gc/data/sets/v4.json`) and notes a differing client value in `ClientMismatch`. GC_Summary adds (only when a set has two audits):
[4-8] agreement with 질문 2 and 질문 3 per model and audit-2 mark (Wilson CI) and how often the two audits gave the same mark; [4-9] did
the two audits catch the Rater's errors (reference = physician verdict: caught by audit 1 / 2 / both, missed by both ✓); [4-10] 질문 3
reasons; [4-11] 질문 1·2 changed after ④ opened, consistency notes of audit 2; [4-12] **weighted estimates** for the eligible population
(weight N/n per physician × judgment): Rater correct, audit-1 final correct, audit-2 final correct, agreement with 질문 1–3.
[4-8]–[4-11] count only rows whose 질문 3 answer is in the sheet (a v4 row stored by backend v5 keeps it only in `GC_Raw.Payload`;
the summary says how many such rows it left out).
- **Backend v5 with the v4 site:** accepted, rows written with the v5 columns; 질문 3 and the audit-2 fields stay only in `GC_Raw`
  (`tools/test_gc.js` checks it). So paste the new backend **before** switching `gc_set` to v4 or v5.
**Redeploy (deployed v5 → v7; v6 was never pasted, v7 contains it):** paste the new `gas/GcCode.gs`, save, run `setup()` once (appends
the columns), then 배포 → 배포 관리 → ✏️ → 버전 「새 버전」 → 배포. The web-app URL stays the same. Check: a GET of the web app answers
`2026-12-04.gc-backend-v7`. With an older backend the v5 site still works (pattern = `seq_index % 2`, source `seq`), but the order
columns are missing, so paste v7 first.

**Selection of set v4 (`tools/select_gc_items.py`, rule in `cases/sets/v4.json` `gc.sampling`):** per block (patient × model) 5 judgments,
quota F 2 · M 1 · N 2 in that fill order — F = at least one audit △/✗; M = both audits ✓ and the Rater deducted (Met); N = both ✓ and no
deduction (Not met). Eligible (`"eligible": "full_refs"`): the Rater and both audits each gave ≥ 1 reference and no quote of the row is
marked as not found in its source. A stratum short of its quota passes the rest to the next stratum (F → M → N). Inside a stratum:
rank by sha256(`"<seed>|<judgment id>"`), take the first. `gc.sampling.strata` keeps N (eligible) and n (selected) per block × stratum.
Consequences of `full_refs` (PI to confirm): judgments without references never enter (no Phase 1 judgment, few Phase 2/4); the weighted
estimates describe the eligible population, not every scored judgment. `"eligible": "all"` would sample every judgment.

**Selection of set v5 (PI decisions 2026-12-04; rule in `cases/sets/v5.json` `gc.sampling`):** `"phases": [3, 4, 5]` (Phases 1–2 are not
validated), `"eligible": "full_refs"`, `"scheme": "by_audit"`, quotas **F1 1 · F2 1 · M 1 · N 2** per block, the seed of v4 (fixed before any
sample was drawn).
- Sources: the Part documents of 2026-12-04 (run `20261204_gc_P051_P011`): the same answers and patient rubrics re-scored by the same AI
  Rater with a guideline reference on every judgment (Met and Not met), and both AI audits citing on every judgment (audit 2 = a newer
  model of the other developer). All 1,638 judgments have Rater, audit 1 and audit 2 references. Rater verdicts differ from the
  2026-12-03 documents in 41 judgments (Not met → Met 23, Met → Not met 18). The CDSS answers, records and prescriptions are identical to
  the CA sources of v4: `tools/report_to_ca.py` reproduces both CA sources from the new documents apart from the provenance lines
  (`tools/test_cases.py` checks it), so the GC screen shows v4's answers and the live CA is unaffected.
- Eligible `full_refs` = the Rater and both audits each gave ≥ 1 reference and no quote of the row is marked as not found: 1,352 of the
  1,426 Phase 3–5 judgments (74 have a quote not found).
- Strata (`by_audit`): **F1** = audit 1 △/✗; **F2** = audit 1 ✓ and audit 2 △/✗; **M** = both ✓ and the Rater deducted (Met (−1));
  **N** = both ✓ and no deduction (Not met (0)). A stratum short of its quota would pass the rest to the next one, cyclically
  (F1 → F2 → M → N → F1); with these documents no stratum is short.
- Eligible pool (8 blocks): F1 66, F2 186, M 145, N 955 (Phase 3 508 · 4 405 · 5 439). Sample: F1 8, F2 8, M 8, N 16 = 40 (Phase 3 17 ·
  4 9 · 5 14; Part A 8/4/8, Part B 9/5/6; Rater Met 15 · Not met 25; audit 1 ✗ 4 · △ 4, audit 2 ✗ 4 · △ 11, both audits flagged 7).
  `gc.sampling.strata` keeps N and n per block × stratum; the backend writes them into `Stratum` · `StratumN` · `StratumSampled` ·
  `SampleWeight` (N/n) unchanged (the stratum code is free text, ≤ 4 chars), so [4-12] works for v5 without a change.
- A first v5 (commit `bbdaff2`, never live) used the 2026-12-03 documents, where audit 1 gave a bare ✓ without a reference on almost
  every Phase 4–5 Not-met judgment, with the relaxed rule `"eligible": "cited"` (Rater cites, every flagging audit cites, ≥ 1 audit
  cites). The tool keeps `cited` for such sources.
- `tools/select_gc_items.py` keeps the v4 rule (`scheme` default `flag`, no `phases`) byte-identical; `tools/test_cases.py` checks both.

**Audit display order — instrument v4.1 (site `gc-v4.1`, backend `2026-12-04.gc-backend-v7`; sets whose items carry `audit_first`, v5~):**
with a fixed order (report audit 1 always ③, audit 2 always ④) a position effect — physicians following, or anchoring on, the opinion
they read first — is confounded with the audit's identity, so a difference between the two audits (for example the self-enhancement
question: an audit by a model of the Rater's own developer vs. an audit by another developer's model, physicians as the reference) could
not be told apart from the order. Set v5 therefore counterbalances the order per judgment and stores every answer by audit identity.
- Data: `gc.sampling.audit_order: "balanced"` → after the selection (unchanged) `tools/select_gc_items.py` gives each selected item
  `audit_first` (1 | 2 = the report audit shown first in pattern 0). Exactly balanced: half of every model × stratum group gets 2, and the
  split is also even (or off by one where the group is odd) per model, block, Part, Part × stratum, Part × patient, Part × patient ×
  stratum, patient × stratum and Part × Rater verdict. Deterministic: within each group the ids are ordered by
  sha256(`"<seed>|audit-order|<t>|<group>"`), the first attempt t that meets every check is kept. v5: Part 10/10 each, block 3/2 or 2/3,
  model 5/5, F1 4/4, F2 4/4, M 4/4, N 8/8. `validate.py` `[bad-audit-first]`: with `audit_order` every item has 1 | 2, without it none.
  The backend copy of the set (`gc/data/sets/v5.json`) carries `audit_first` too.
- Session pattern `S.audit_pattern` 0 | 1: pattern 0 shows report audit `audit_first` first, pattern 1 the other one. So inside one session
  half the judgments of every Part (stratum, block, model …) show report audit 2 first, and over sessions of both patterns every judgment
  is seen in both orders equally often.
- Assignment: the site sends `audit_patterns: 2` with `gc_start`; backend v7 returns `audit_pattern` with `seq_index`, chosen together
  per Part × set over the counted real sessions (same counting as the presentation order: in_progress, completed, or started < 2 h ago;
  test sessions excluded): first the pattern used by fewer sessions (tie: rotation counter % 2), then the presentation order with the
  fewest sessions in that pattern (tie: fewest overall, then the rotation). 8 sessions of a Part = 4 orders × 2 patterns. Test sessions:
  random. A resumed or locally started session keeps its recorded pattern. Fallbacks on the site: no pattern from the server (older
  backend, timeout, local start) → `seq_index % 2` (source `seq`); a test link (`?test=1`) may force `?apattern=0|1` (source `test`).
- Screen: 'AI 감사 1·2', ③/④ and 질문 2/3 are **positions** (the audit shown first / second); the intro says so in one sentence
  (`gc.intro.orderNote`). The in-progress state stays positional (`a_*`, `pre_audit`, `reveal_ms` = the audit shown first; `a2_*`,
  `pre_audit2`, `reveal2_ms` = the one shown second), so a session resumes exactly as it was. The final screen's counts are positional.
- Payload and sheets are **by identity**: `audit_*` / `Audit*` = report audit 1, `audit2_*` / `Audit2*` = report audit 2, whatever the
  position; `agree` / `ai_final` keep referring to report audit 1. Added: `audit_order` ('1-2' = report audit 1 shown first, '2-1') and
  `audit_pattern` in each judgment, `audit_pattern` + `audit_pattern_source` in every payload of the session, and
  `pre_audit_audit2_agree` (the answer to audit 2 at the moment audit 1 opened; only when audit 2 came first). `pre_audit_*` = the answers
  when report audit 1 opened, `pre_audit2_*` = when report audit 2 opened; `pre_audit2_audit_agree` only when audit 1 came first.
  `reveal_ms` / `audit_ttfd_ms` and `reveal2_ms` / `audit2_ttfd_ms` follow the identity as well. `session.instrument_version` =
  `GC_CONFIG.INSTRUMENT_VERSIONS['2o']` (≤ 120 characters, the backend's limit).
- Columns appended at the right (backend v7): GC_Judgments `AuditOrder, PreAuditAudit2Agree`; GC_Sessions `AuditPattern,
  AuditPatternSource`. The backend recomputes the order from its copy of `audit_first` × the session pattern and writes a differing site
  value into `ClientMismatch` (`audit_order(사이트) …`); two-audit rows of a set without `audit_first` (v4) get `AuditOrder` '1-2',
  one-audit rows stay blank.
- GC_Summary: [4-7] (did 질문 1 change after the audit) uses the answers before the first audit shown (order '2-1' → `PreAudit2*`); [4-11]
  uses the answers before the second audit shown; **[4-13] order effect** (only when some row has '2-1'): agreement with report audit 1
  when shown first vs. later, the same for audit 2, and both together by position only (Wilson CI, not adjusted for clustering by
  physician). For model / stratum comparisons put the order in the model as a covariate (e.g. a logistic model with a physician random
  effect). With 40 judgments and a handful of physicians, order and self-enhancement analyses are exploratory.

**Screen words for rubric field names (site `gc-v4.0.1`, display only):** a Rater reason or audit opinion that names a rubric field shows
it in screen words, as 'Rater' already shows as 'AI 채점': `guideline_text` (also `guideline_text 원문`) → 가이드라인 원문, `guideline_quote` →
가이드라인 인용, `deduct_if` → 감점 기준, with the particle after it fixed (를→을, 가→이, 는→은, 와→과, 로→으로). Data and payloads are
unchanged. `tools/e2e_gc.js` fails when such a name is visible on an item screen (v5: 2 judgments; v3: 1).

## Instrument v3 — two questions per judgment (site `gc-v3.0`, backend `2026-12-01.gc-backend-v5`)
Reading order on every judgment screen: 채점 항목 → **① CDSS 답변** → **② AI 채점** (verdict, 판정 사유, quoted answer text)
→ **질문 1** → **③ AI 감사 의견** → **질문 2** → (참고) 채점표 적용 근거. ③ is a locked placeholder (`#gcAuditSlot`, "질문 1에 답하시면 AI 감사
의견이 열립니다") until 질문 1 is answered completely; nothing of the audit (text, mark, ① highlights of its evidence) is in the page before.
Once opened it stays open for that judgment (also after changing 질문 1 or reloading).
- **질문 1 · AI 채점** — "AI 채점의 판정과 근거에 동의하십니까?" (근거 = 판정 사유 + 인용한 답변) → 동의 / 비동의. 비동의 → "올바른 판정은
  무엇입니까?" (one of: `<AI 채점 판정> 그대로` = verdict right, only the support wrong; the two other verdicts of met / deducted /
  not_applicable) + "동의하지 않는 이유를 모두 골라 주세요" (≥ 1, `GC_CONFIG.RATER_REASONS`): 답변에 있는 내용을 놓침 (`missed`), 답변에 없는
  내용을 인정함 (`credited`), 감점 기준을 잘못 적용함 (`criterion`), 환자 기록을 잘못 읽음 (`patient`), 임상적으로 틀린 판단 (`clinical`),
  근거가 판정을 뒷받침하지 않음 (`support`), 기타 (`other`, text required, ≤ 1000 chars).
- **질문 2 · AI 감사** — "AI 감사의 의견에 동의하십니까?" with the opinion restated (`✓ 문제 없음 판정 X 유지` / `△ 미세한 오류 판정 X 유지` /
  `✗ 판정 보정 판정 X → Y`) → 동의 / 비동의. 비동의 → reasons (≥ 1) from the list of the audit kind (`GC_CONFIG.AUDIT_REASONS`):
  ok (✓): 감사가 AI 채점의 판정 오류를 놓침 (`missed_verdict`), 감사가 AI 채점의 근거 문제를 놓침 (`missed_basis`), 기타;
  minor (△, and ✗ that kept the verdict): 근거에 문제가 없음 (`no_problem`), 판정도 바꿔야 함 (`needs_change`), 문제는 있지만 이유가 다름
  (`wrong_reason`), 기타; major (✗ that changed the verdict): AI 채점 판정이 맞음 (`wrong_correction`), 판정을 바꿀 정도는 아님 (`minor_enough`),
  보정한 판정도 틀림 (`wrong_target`), 보정은 맞지만 이유가 다름 (`wrong_reason`), 감사가 기록·기준을 잘못 해석함 (`misread`), 기타.
- Mark wording (as in the s7 reports): ✓ 문제 없음; △ 미세한 오류 = 판정은 맞지만 AI 채점의 사유나 인용에 작은 오류가 있다는 의견;
  ✗ 판정 보정 = 판정이 틀렸다고 보고(중대한 오류) 바로잡음.
- **Consistency note** (does not block): under 질문 2 when 질문 2 = 동의 and the physician's verdict (질문 1) ≠ the final verdict after the
  audit (`verdict`), or the mark is ✓ and 질문 1 = 비동의 (`basis`). Stored as `consistency_note`.
- [다음] is enabled when both questions are complete; otherwise it shows the first gap (질문 1, its verdict, its reasons, the 기타 text,
  질문 2, its reasons) and focuses it. The dock shows "질문 1/2에 답해 주세요 ↑" (jumps there). No per-item free comment (기타 only).
- Physician verdict = 질문 1 (동의 or 그대로 → AI 채점 verdict, else the chosen verdict). `agree` = that verdict = `ai_final` (same meaning
  as the one-question instrument). The answer of 질문 1 at the moment ③ opened is kept (`pre_audit_*`: independent judgement before the audit).
- State key `gc:state:v2` / `gc:draft:v2` (state `v: 2`). Sessions of the one-question instrument (`gc:state:v1`, `gc:draft:v1`) are not
  resumed into the new questions and are left untouched in the browser; the landing banner reads only the v2 keys.

`judgment` payload (v3) — the v2 fields plus:
```
rater_agree (bool), rater_verdict_agree (bool: verdict only), rater_reasons [codes], rater_reasons_ko [Korean labels], rater_other,
audit_agree (bool), audit_kind ('ok'|'minor'|'major'), audit_reasons [codes], audit_reasons_ko [Korean labels], audit_other,
pre_audit_rater_agree (bool), pre_audit_phys_verdict, consistency_note (''|'verdict'|'basis'),
reveal_ms (item time when ③ opened), audit_ttfd_ms (from ③ opening to the first 질문 2 choice); comment = ''
```
Columns appended at the right (backend v5; blank = a row of the one-question instrument): GC_Judgments `RaterAgree, RaterReasons,
RaterReasonCodes, RaterOther, AuditKind, AuditAgree, AuditReasons, AuditReasonCodes, AuditOther, PreAuditRaterAgree, PreAuditPhysVerdict,
ConsistencyNote, AuditRevealSec, AuditTTFDSec`; GC_Sessions `RaterAgreeN, RaterDisagreeN, AuditAgreeN, AuditDisagreeN`; GC_Adjudication
`Model, RaterAgreeN, AuditAgreeN` (Comments also carry the 기타 texts as [채점 기타] / [감사 기타]). Reason labels are written by the
server from its own copy `GC_REASONS` (= gc-config.js, checked by `tools/test_gc.js`); unknown codes are dropped and noted in
`ClientMismatch`, as is `rater_agree = TRUE` with another verdict. GC_Summary adds, per model and audit mark: [4-4] agreement with
질문 1 (verdict + support), the verdict alone, 질문 2 and the final verdict (Wilson CI); [4-5] did the audit catch the rater's errors
(reference = physician verdict; ✓ miss rate with CI, ✗ correction accuracy); [4-6] reason frequencies; [4-7] 질문 1 changed after the
audit opened and consistency notes. Rates describe the selected judgments (not a random sample).
**Redeploy:** paste the new `gas/GcCode.gs` into the GC Apps Script project, run `setup()` once, deploy a new version of the same web app.

**Separate evaluation procedure with its own backend (decided 2026-11-19):** GC has its own Apps Script project, its own
web-app URL and its own Google Sheet. The CA project/spreadsheet is not touched (CA needs no redeploy).
- `gas/Code.gs` = CA script (unchanged behaviour; rejects gc_* actions as before).
- `gas/GcCode.gs` = GC script, pasted into a NEW Apps Script project. `setup()` creates the GC spreadsheet automatically
  when no ID is set (`GC_SPREADSHEET_ID` constant or script property), creates the GC sheets, installs the 10-minute
  GC summary trigger and logs the spreadsheet URL (last log line `✅ …` or, if the trigger could not be created, `⚠️ …`).
  Both files are generated by `tools/build_gas.py`.
- GC never writes into the CA response spreadsheet: `gcSs_()` refuses a spreadsheet that has any CA sheet
  (`Responses`, `PhaseLong`, `Sessions`, `RawJSON`) — by ID or as the bound sheet — with a Korean error, and records the
  checked ID in the script property `GC_SS_CHECKED` (checked once per ID). Both projects have a sheet named `Visits`.
- Every lock is released after `SpreadsheetApp.flush()` (doPost, view beacon, summary trigger).
- `gc/gc-config.js` `ENDPOINT` = the GC web-app URL (empty until deployed → test mode).
- The CA Summary's Concordance link stays manual (copy `TargetKey` + `ConcordanceScore` — and, since v4, optionally `SetId` — from
  `GC_Concordance` into the CA `Concordance` sheet when needed).

**Case sets (GC backend v4, `GC_BACKEND_VERSION 2026-11-21.gc-backend-v4`) — no repaste for content changes:**
- The judgment metadata and the Parts of every case set are read **from the site at run time**: `gcSetData_(setId)` fetches
  `https://eval.asclep.org/gc/data/sets/<id>.json` with `UrlFetchApp` (`muteHttpExceptions`), keeps it 10 minutes in `CacheService`
  (`gcset:<id>`), checks its shape (`set_id` matches, `parts[]`, `units{}` with items that have `id`, `final`, `target_key`) and otherwise
  falls back to the embedded `GC_ITEMS` (= the active set when `gas/GcCode.gs` was built). `doPost` reads it **before** taking the script
  lock. `gc/data/sets/index.json` (`{active, sets}`) tells the summary which set is active now.
- One extra permission at the (one-time) v4 redeploy: **「외부 서비스에 연결」 (외부 서비스 연결, `script.external_request`)**.
  `setup()` logs `✅ 사이트 케이스 세트 자료 읽기 확인 …` or a `⚠️` line (then it runs on the embedded copy).
- If the requested set cannot be read and the embedded copy is another set, the judgment is stored with the site's values and
  `ClientMismatch` says so (`세트 v9 자료를 읽지 못함 …`); the summary counts such rows under "세트 자료에 없는 ItemId 판정 행".
- Every row gets `UiLang` and `SetId` (blank in older rows = ko / v1). Sequence balancing counts the same `SetId` + Part only
  (`GC_SEQ_COUNTER_<Part>` for v1, `GC_SEQ_COUNTER_<Part>_<set>` for other sets).
- The v3 backend accepts v4-site payloads (extra fields ignored) — `tools/test_gc.js` §4-4 checks it.

## Files
| file | role |
|---|---|
| `gc/index.html`, `gc/gc.js`, `gc/gc.css` | GC site (vanilla JS, reuses `../styles.css` tokens/components) |
| `gc/gc-config.js` | `window.GC_CONFIG` (ENDPOINT, STUDY_ID `T2D-GC-2026`, APP_VERSION `2026-12-04.gc-v4.1`, INSTRUMENT_VERSIONS (by number of audits; `2o` = two audits in counterbalanced order), PARTS, PROFILE_FIELDS, VERDICTS, VERDICT_STYLES, RATER_REASONS, AUDIT_REASONS, END_ITEMS …) |
| `gc/data/gc_items.js` | `window.GC_DATA` of the active case set, generated by `tools/build_cases.py` from `cases/sources/gc/*.md` (archives `gc/data/sets/<id>/gc_items.js`) |
| `gc/data/sets/<id>.json` | the backend copy of a set (compact items + `concordance_base` + `parts`), fetched by the GC Apps Script; `gc/data/sets/index.json` = `{active, sets}` |
| `../data/design.js` | `window.T2D_DESIGN` — `gc.parts[{id, label, sequences, items, minutes}]` of the active set (fallback: `GC_CONFIG.PARTS`) |
| `../data/cases.js` | `window.T2D_DATA` (patients + CDSS outputs, shared with CA) — answers/prescriptions shown for context |
| `gas/gc/*.gs` | GC backend (actions, `GC_*` sheets, `buildGcSummary`, entry points) → `gas/GcCode.gs` via `tools/build_gas.py` |
| `tools/select_gc_items.py` | seeded stratified selection of the judgments (set v4~; `--write` fills `gc.items` + `gc.sampling.strata` of the manifest) |

## GC_DATA (gc/data/gc_items.js)
```
{ data_version, set_id, scope,
  units: { "<P051_gpt|P051_deepseek|P011_gpt|P011_deepseek>": {
      key, patient, model, run,
      concordance_base: { "<TargetKey>": { n, met_raw, met_ai } },   // every scored judgment of this output
      items: [ {
        id: "P051_gpt|C3|Q2.1-02"  (Phase 1: "P051_gpt|P1|Q1.1-04"),
        unit, patient, combo (0 = Phase 1, 1–3), question ("2.1" … "5.4", "1.1"/"1.2"), question_text,
        element ("Q2.1-02"), title, criterion (full 감점 기준 text),
        rater: { verdict: "met"|"deducted", type ("다루지 않음"|"틀린 권고"|""), quotes: [..], quotes_raw, reason },
        audit: { mark: "minor"(△)|"major"(✗), corrected: "met"|"deducted"|null, category, explanation, evidence: [..] },
        final: audit.corrected || rater.verdict,          // the AI pipeline's current verdict
        target_key: "P051_gpt|C3|P2" (Phase 1: "P051_gpt|P1"),
        basis (채점표 적용 근거 text, may contain 〔…〕 audit notes) } ] } } }
```
`TargetKey` = the same key CA's PhaseLong uses (`<CaseKey>|P1` or `<CaseKey>|C<n>|P<2-5>`).
`concordance_base[key]`: `n` scored judgments, `met_raw` met by the AI Rater, `met_ai` met after the AI audit.
Item counts (set v1): P051_gpt 4, P051_deepseek 8, P011_gpt 10, P011_deepseek 7 → Part A 18, Part B 11.
Parts come from the set (`cases/sets/<id>.json` explicit, or generated: units with flagged judgments, `per_session` per Part,
estimated minutes = items × `minutes_per_item` (1.2) rounded down to 5 → `[lo, lo+5]`). Backend copy (`gc/data/sets/<id>.json`,
same shape as the embedded `GC_ITEMS`): `{set_id, data_version, scope, parts[{id, sequences, items, minutes}], units{key: {key, patient,
model, concordance_base, items[{id, unit, patient, model, combo, question, element, title, target_key, audit_mark, audit_category,
audit_corrected, rater_verdict, final}]}}}`.

Blinding: never show model names, run ids, or which LLM is the Rater/auditor. Units are shown as "답변 1 / 답변 2".

## Profile (`GC_CONFIG.PROFILE_FIELDS`, Table 1; v2 from 2026-11-19)
| id | question | options → `codes` (1-based, in this order) |
|---|---|---|
| `board_years` | 분과전문의 취득 후 경력 | 5년 미만 · 5–9년 · 10–19년 · 20년 이상 |
| `setting` | 주 근무 기관 | 상급종합병원 · 종합병원 · 병원·의원 · 기타 |
| `ai_freq` | 진료·학습·연구에 생성형 AI(대화형 AI 챗봇 등)나 AI 진료 보조 도구를 얼마나 자주 사용하십니까? | 1 사용한 적 없음 · 2 주 1회 미만 · 3 주 1–2회 · 4 주 3–6회 · 5 거의 매일 |

Versions (v2): `APP_VERSION 2026-11-19.gc-v2`, `INSTRUMENT_VERSION 'GC physician validation v2 (audit-flagged judgments)'`,
`CONSENT_VERSION gc-2026-11-19-v2` (consent text lists AI 사용 빈도 instead of 진료 환자 수), `GC_BACKEND_VERSION
2026-11-19.gc-backend-v2`. END_ITEMS `info_sufficient` wording uses the screen's terms (CDSS 답변, AI 채점 판정, AI 감사 의견).

`ai_freq` has the same id, wording, options and codes as the CA site (`config.js` COMMON_FIELDS), so the two tracks can be
compared. `t2d_volume` (v1) was removed before GC went live; the backend has no `t2d_volume` option list or codebook entry.
Each field also has `short` (label used on the continuation summary). Sent as `evaluator.fields` / `evaluator.codes` →
`Eval_<id>` / `Eval_<id>_code`. Continuation into the other Part does not re-ask the profile; a required field that the
earlier session did not have (e.g. a session from an older site version) is asked on the continuation screen
(`draft.missing`; the notice names it). A continuation draft saved by the v1 page has no `missing` key: `loadDraft()`
recomputes it from the stored fields, and `draftError()` adds any unanswered required field it would point at.

## Flow (client) — one-question instrument (v2, set v1 rows); v3 replaces step 3 by the two questions above
1. Intro: purpose; how it works as two unnumbered lines (AI 채점; AI 감사 marks △/✗), then "선생님께서 하실 일" with the
   ①→④ reading order of the item screen (the only numbered sequence on the page, so ①–④ always mean the item steps),
   △/✗ in plain words (△ 근거 보완 = 판정은 유지하되 근거(인용·사유)에 보완이 필요하다는 의견; ✗ 판정 보정 = 판정이
   틀렸다고 보고 바로잡음, 최종 판정이 바뀜). Eligibility question (`GC_CONFIG.ELIGIBILITY`; "아니요" → blocked screen with a
   link to the CA evaluation `../ca/` and to the landing page `../`, both carrying `src`/`site`/`wave`). The intro (only) starts with
   the small site links 「처음 화면 · 벤치마크 소개」 (`../`, `../about/`, same params; never `test`/`part`/`reset`). Name (pseudonymised server-side), profile fields, consent checkbox, Part choice (A/B cards with
   item count and estimated minutes). `?test=1` → test session. `?part=A` preselects.
2. Per unit (2 per session): unit intro (patient summary, one line + the ①→④ reading order, the 3 combinations as drug
   chips; patient record in the drawer).
3. Per item — the screen reads top to bottom as a story (no outcome strip above it; the conclusion is step ④):
   - Case head pills: 답변 n · 환자, 조합 n · 답 x.y (판정 N / M is in the topbar and the dock, not repeated here).
   - **채점 항목** (context card): element id + title (`h1`), 감점 기준 clamped to 3 lines with 전체 보기
     (`opened.criterion`). The meaning of 충족/감점 is given in ④ and on the 비동의 buttons, not repeated here.
   - `<ol class="gc-steps">` with four numbered cards (`li#gcStep1…4`, badge 1–4, `h2#gcS<n>h`, joined by a connector):
     - **① CDSS 답변** — the rubric's question as quoted context ("채점표 질문 (이 답을 보는 관점)" 「question_text」, so
       it is not read as a second question to the physician), that combination's answer to the question (Phase 1: 1.1
       referral + answer / 1.2), the combination's drugs, AI 채점 quotes highlighted (yellow) and AI 감사 evidence underlined
       (green dotted). When a ②/③ quote is in another answer of the same combination (or Phase 1), that answer is shown
       right below, highlighted (`.gc-cited-row`, "AI 채점이 인용한 다른 답" / "AI 감사가 근거로 든 다른 답"), so the
       physician never has to dig for it. Expander "이 조합 전체 답변·처방 보기" / "Phase 1 전체 답변 보기"
       (`opened.full_answer`).
     - **② AI 채점 · 왜 감점했나 / 왜 충족으로 봤나** — verdict chip, 감점 유형, **판정 사유** (label kept because ③
       texts refer to AI 채점의 「판정 사유」) with the reason as the main text, then 근거로 인용한 답변: the quoted
       sentences with location notes (① 답변에 표시 / 답 x.y에 있음 · ①에 함께 표시 / 찾을 수 없음).
     - **③ AI 감사 의견** — △/✗ chip, its meaning in plain words, the explanation, 오류 유형, evidence with location notes
       (incl. "조합 n의 답 x.y에 있는 문장 · 이 화면의 답변에는 없음"). The data's word "Rater" is shown as "AI 채점"
       (Rater는 → AI 채점은, Rater가 → AI 채점이); the screen uses one vocabulary.
     - **④ 그래서 최종 판정은** — `AI 채점 판정 → 감사 반영 후 최종 판정` (= `final`); badge **감사에서 바뀜** (AI 채점 verdict
       struck) iff `audit.corrected` is set and differs from `rater.verdict`, otherwise **변경 없음**; the meaning of the
       final verdict. This is what the physician agrees or disagrees with.
   - 채점표 적용 근거 (collapsed, 참고; `opened.basis`).
   Decision dock: "**④ 최종 판정** [verdict]에 동의하십니까?" ("④ 최종 판정" scrolls to step ④) → **동의 / 비동의**.
   비동의 → choose the correct verdict among the other two of `met | deducted | not_applicable` (required), optional
   comment (encouraged). Next is enabled once complete. Small screens compact the dock as in v1.
4. Final: END_ITEMS (required), optional overall comment → submit. Done screen: send status, "다른 Part 이어서 검증"
   (continuation: same evaluator, `linked_session_id`, `session_ordinal` 2, profile + consent carried over).
   The optional JSON backup download replaces unit keys by `<patient>_답변<N>` (N = position in `order`) everywhere
   (`order`, `unit`, `item_id`, `target_key`) and sets `units_blinded: true`; Part + patient identify the unit.
Verdict wording on screen: 충족 = 감점 기준에 해당하지 않음 (no deduction), 감점 = 감점 기준에 해당함 (`VERDICTS[].hint`).
Autosave in `localStorage` (`gc:state:v1`), resume after reload, outbox with retry (same pattern as CA `app.js`).

## Payloads (client → doPost, body JSON as text/plain)
Common to `gc_start | gc_judgment | gc_finish | gc_progress`:
```
action, msg_id, client_time, study_id ("T2D-GC-2026"), app_version, data_version, instrument_version,
session_id (UUID), is_test, evaluator { name, role: "endo", eligible: true, fields {id: label}, codes {id: int} },
evaluator_id (UUID), device_id, visit_id, session_ordinal, linked_session_id, part ("A"|"B"),
sequence_index, seq_source ("server"|"local"), order [unitKey, unitKey], n_sequences,
entry { src, site, wave, part_preselected, in_app, referrer_origin }, consent { version, at, inherited }, incentive
```
`entry.referrer_origin` is the external origin of the visit. When the visit comes through the landing page `/` or `/about/`,
`document.referrer` on `/gc/` is this site, so `gc.js` uses the origin those pages stored on entry in `sessionStorage['t2d:entry_ref']`
(`''` = direct). Visitors who leave on the landing page send no beacon.
- `gc_start`: + `device{…}` (same shape as CA). Response `{ ok, seq_index }` (balanced within the Part).
- `gc_judgment`: + `judgment` (below). Sent when the evaluator presses 다음 on an item (re-sent on edit; upsert).
- `gc_finish`: + `judgments[]` (all), `end_items {id: {value, code}}`, `overall_comment`, `session {started_at,
  finished_at, total_active_ms, total_wall_ms, resumes, send_failures}`, `device{…}`.
- `gc_progress`: + `progress { furthest_unit, furthest_item, items_done, last_activity_at }`. Fire-and-forget (sendBeacon).
- `view` beacon for the intro page (`study_id` GC, `entry.src`) → `Visits` sheet of the GC spreadsheet.

`judgment`:
```
item_id, unit, unit_order (1|2), item_order (1-based within session), patient, combo, question, element,
audit_mark, audit_category, rater_verdict, audit_corrected, ai_final,
agree (bool), phys_verdict ("met"|"deducted"|"not_applicable"; = ai_final when agree), comment,
answered_at, item_ms (visible), active_ms, ttfd_ms (time to first decision), changes,
opened { criterion, full_answer, basis, patient } (bools),
ui_lang ('ko'|'en': UI language when agree/verdict was last chosen), ui_langs [languages the item screen was shown in],
ui_lang_mixed (bool: seen in both languages)
```
UI language and case set (same rules as CA, `docs/DATA_CONTRACT.md` → "UI language and case set"): every payload carries top-level
`ui_lang` (UI language at send time) and `set_id` (case set, `'v1'` = current study); `session` adds `ui_lang_start`,
`ui_lang_switches`, `ui_langs[]`. Answer values stay canonical (Korean label + code, verdict ids) in either language. Audit
categories, rater deduction types and audit-evidence source labels are translated on screen only; `audit_category` stays Korean.

## Sheets (backend `gas/gc/*.gs` → `gas/GcCode.gs`, GC spreadsheet)
Conventions as CA (`docs/DATA_CONTRACT.md`): text cells with leading apostrophe, real booleans/numbers, label + `_code`.
The lists below are the base columns; columns appended by later instruments are listed in their sections (Instrument v3, Instrument v4,
Audit display order). The GC_Codebook sheet describes every column.
- **Visits**: GC intro views (same columns as the CA `Visits`; `TypeParam` = the link's `?part=`).
- **GC_Sessions** (one row per session = one Part):
  `FirstSeenAt, ServerUpdatedAt, SessionId, IsTest, EvaluatorName, EvaluatorCode, EvaluatorId, Part, SequenceIndex,
  SeqSource, Order, Status (started→in_progress→completed), ItemsTotal, ItemsDone, AgreeN, DisagreeN, LinkedSessionId,
  SessionOrdinal, DeviceId, VisitId, Src, Site, Wave, PartPreselected, ConsentVersion, ConsentAt, ConsentInherited,
  InstrumentVersion, Incentive, StartedAt, FinishedAt, TotalActiveMin, TotalWallMin, Resumes, SendFailures,
  FurthestUnit, FurthestItem, LastActivityAt, OverallComment, FormFactor, ViewportW, ViewportH, UserAgent,
  AppVersion, DataVersion, BackendVersion, UiLang, UiLangStart, UiLangs, UiLangSwitches, SetId` + `Eval_*`, `End_*`.
  `EvaluatorCode` = `G001…` (test `GT001…`), one per SHA-256(normalised name + "endo"), own property namespace.
- **GC_Judgments** (one row per session × item, upsert):
  `ServerUpdatedAt, SessionId, IsTest, EvaluatorName, EvaluatorCode, EvaluatorId, Part, SequenceIndex, SessionOrdinal,
  UnitOrder, ItemOrder, UnitKey, PatientId, Model, Combo, Question, Element, ItemId, TargetKey, AuditMark,
  AuditCategory, RaterVerdict, AuditCorrected, AIFinal, Agree, PhysVerdict, PhysVerdict_code (1 met, 2 deducted,
  3 not_applicable), AgreeWithRater, AgreeWithAIFinal, Comment, AnsweredAt, ItemSec, ActiveSec, TTFDSec, Changes,
  OpenedCriterion, OpenedFullAnswer, OpenedBasis, OpenedPatient, ClientMismatch, AppVersion, DataVersion, BackendVersion,
  UiLang, UiLangs, SetId`
  (`Model` is stored for analysis only; it is derived from `UnitKey`. `UiLang` = language when the verdict was last chosen.)
  `AIFinal`/`RaterVerdict`/`AuditMark`… come from the server's copy of that session's set (site → cache → embedded); `Agree` is
  computed by the server (`PhysVerdict = AIFinal`). `ClientMismatch` (blank = consistent) records a payload whose `data_version`,
  `ai_final` or `agree` differs from the server's set data, or that the server could not read the set; counted in GC_Summary [0].
  `ItemSec`, `ActiveSec`, `Changes`, `Opened*` are the session's cumulative values for the item: at submission for
  completed sessions (the `gc_finish` copy updates them even when the verdict is unchanged, never lowering a value),
  otherwise at the item's last 다음. `TTFDSec` = time to the first decision.
- **GC_Raw**: `ReceivedAt, Action, SessionId, MsgId, IsTest, Payload, ElapsedMs, Error`. `Payload` = the request as received
  (JSON, clipped only past the cell limit). Values the backend derives while handling it (the case-set record `_set`, the evaluator
  columns `_gcev`) are non-enumerable and never logged (v4).

## Adjudication + summary (`buildGcSummary`, run by the GC project's 10-minute trigger `refreshGcSummaryIfDirty` when real GC data changed)
Per flagged item, physician verdicts from non-test, non-pilot GC_Judgments (one per physician, latest wins):
- Pilot sessions (`Wave` starting with `pilot`, link `?wave=pilot`) count in the participation flow [1] only, as in CA.
- Physician = `EvaluatorCode` (normalised name) → else `EvaluatorId` → else `SessionId`. If one code has ≥ 2
  `EvaluatorId`s whose `Eval_*` profiles differ, each `EvaluatorId` is a separate physician (`G001-1`, `G001-2`, in order
  of first appearance). Same profile + the same item on two devices → one physician (latest wins) but listed under
  "동명이인 의심" in GC_Summary [0]; same profile, different items (e.g. Part A on phone, Part B on PC) → normal.
- n = 0 → `대기` (AI final kept). A verdict with a strict majority (> n/2) → adjudicated = that verdict;
  `확정(만장일치)` if n ≥ 2 and unanimous, `확정(다수결)` if n ≥ 3 and majority, `잠정(1인)` if n = 1.
  No verdict with a strict majority → `추가 검토 필요` (AI final kept): ties, an n = 2 split, and a three-way split where
  the most frequent verdict is not > n/2 (e.g. 2·1·1 of 4).
- Adjusted counts per TargetKey: start from `concordance_base` (`met_ai`, `n`); for each item whose adjudicated verdict
  ≠ AI final: met↔deducted moves one between met/deducted; `not_applicable` removes it from n (and from met if AI final
  was met).
Sheets written:
- **Sets in the summary (v4):** the active set (`index.json`, else the embedded set) + every set that has GC sessions or
  judgments; each set's data is read with `gcSetData_`. Items, adjudication and concordance are per set (the same ItemId in two
  sets = two items). With more than one set, Part and unit labels get the set id (`v2 · Part A`); [0] lists each set's
  data_version and where it was read from; [1] has rows per set and per UI language; [4] adds UI-language rows when English
  judgments exist.
- **GC_Adjudication**: one row per flagged item: ItemId, UnitKey, Element, Title, Combo, Question, AuditMark,
  AuditCategory, RaterVerdict, AIFinal, N, AgreeN, Met, Deducted, NotApplicable, Adjudicated, Status, Comments
  (`G001: …` joined), SetId.
- **GC_Concordance**: TargetKey, N_AI, Met_Raw, Met_AI, Score_Raw, Score_AI, N_Adj, Met_Adj, ConcordanceScore
  (= Met_Adj / N_Adj, 4 decimals), FlaggedItems, Adjudicated, Pending, SetId. Same `TargetKey` as CA PhaseLong, so it can be
  pasted into the CA `Concordance` sheet (with `SetId`, the CA summary uses only the rows of the set it analyses).
- **GC_Summary**: participation flow (visits, eligible/ineligible not tracked server-side, sessions by status and Part,
  physicians n), [2] validator characteristics (board_years, setting, ai_freq, Parts, Src, FormFactor), per-item table,
  [4] agreement of physicians with AI audit final vs raw AI Rater (overall, by ✗/△ — named as on the item screen,
  "✗ (판정 보정)" / "△ (근거 보완)" — by audit category; Wilson 95% CI),
  [4-2] item-level agreement, **[4-3] AI 사용 빈도별 AI 최종 판정 동의율** (automation-bias check: one row per `ai_freq`
  level in code order 1–5, then `(미응답·기타)` if any, then 전체; columns `AI 사용 빈도 (ai_freq), 코드, 전문의 n, 판정 n,
  AI 최종 동의 n, AI 최종 동의율, 95% CI 하한, 95% CI 상한`; same judgments as [4] — non-test, non-pilot, one per physician
  × item (latest); a physician's level = `Eval_ai_freq` of their first session that has it; Wilson CI per level, with a
  note that judgments cluster within physicians), inter-physician agreement (percent agreement; Fleiss κ when every item in
  a Part has the same n ≥ 2), score table per output (Phase 1, Phase 2–5, per combination: raw Rater → AI audit →
  physician-adjudicated), time per item (median, IQR), END_ITEMS distribution.
- **GC_Codebook**: Sheet, Column, Description, Type / values, InSheet for every GC sheet (incl. dynamic `Eval_*` / `End_*`).
The GC data needed server-side (item metadata, concordance_base, parts) is read from the site per set (above); a fallback copy of
the active set is embedded in `gas/GcCode.gs` as `GC_ITEMS` by `tools/build_gas.py` from `gc/data/sets/<active>.json` (written by
`tools/build_cases.py`; no copy-paste). The same build copies the sheet/summary helpers GC uses from `gas/src/*.gs` by name (never
CA entry points or triggers); tests: `node tools/test_gc.js` (UrlFetchApp/CacheService mocked: the repository file is served for
the site URL; 404, bad shape, wrong set, thrown fetch and missing permission all fall back to the embedded copy).

## Timestamps and reset (GC backend v3, 2026-11-20)
Same rule as CA: columns ending in `At` (incl. `AnsweredAt`) hold date-time values shown as `yyyy-mm-dd hh:mm:ss`, time zone
`Asia/Seoul`. `resetAllGcResponses()` backs up the spreadsheet, clears Visits / GC_Sessions / GC_Judgments / GC_Raw to their
headers, resets G-codes and Part sequence counters, and rebuilds the GC summary sheets.
