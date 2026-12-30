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
Set v6 (built 2026-12-04, live 2026-12-05, frozen; replaces v5; superseded by v7): four evaluations ("tracks") on the same CDSS
answers — a senior pilot that compares two AI Raters and two AI audits, then the main evaluation with the AI Rater and one AI audit
("Tracks — set v6").
Set v7 (built 2026-12-05, live 2026-12-07, frozen; replaces v6; superseded by v8): the main evaluation only, Part kind
`audit_check` — for every CDSS answer the physician picks the most appropriate of its three drug combinations, then checks in that
combination where the AI audit objected to the AI Rater and two judgments it found unproblematic (next section); per judgment the
two questions of instrument v3 — the AI Rater, then the AI audit (site v7.1; v7.0, never live, showed the audit first).
Set v8 (built 2026-12-07, live the same day, frozen; replaces v7): the audit check of v7 with Parts by model pair — Part A = Claude
Fable 5.2 + DeepSeek-V4.1-Flash, Part B = GPT-6.1 Sol + GLM-5.3 Flash, each × P051 and P011 — exactly 4 judgments per combination (3
objections + 1 ✓, the same for every physician), the words 감점 / 감점 없음, Korean translations of the cited passages and a combination that
can be changed after it was chosen (next section).
Set v9 (built 2026-12-09, live 2026-12-09, frozen; replaces v8): P051 only, every CDSS model's answer scored again with a new rubric
(format-5 report), Part A = Claude Fable 5.2 + DeepSeek-V4.1-Flash, Part B = GPT-6.1 Sol + GLM-5.3 Flash, 8 judgments per combination
(every judgment where the AI audit changed the AI Rater's verdict + agreements, half 감점 / half 감점 없음), the AI Rater's and the AI
audit's own evidence in separate blocks, the audit's stage-1 independent scoring behind a toggle, no time estimate anywhere (next section).
Set v11 (built 2026-12-09, live 2026-12-09, frozen; replaces v10): modular flow — patient record, then the three regimens on one page with
choose a card + 「계속」 to start, 5 judgments per combination, further combinations optional via a bottom sheet (backend v9.6; next section).
Every set (v11 and sessions of the archived sets): an unfinished session first asks 「이어서 하기」 / 「처음부터 다시 하기」 ("Restart
(처음부터 다시)").

## Set v11 — modular flow, 5 judgments per combination (site `gc-v11.5`, backend `2026-12-09.gc-backend-v9.6`, **repaste needed**)

**Status:** built 2026-12-09 at the PI's request of that day (5 judgments per answer × combination; the physician evaluates as many
combinations as they like; patient record first; regimens always visible; choose a combination, then 「계속」 starts it), frozen and made the
active GC set the same day (`cases/active.json` = `{ "set": "v4", "gc_set": "v11" }`). Sessions started on v10 finish on v10
(「이어서 하기」) or start v11 with 「처음부터 다시 하기」; the landing GC card always starts over.
- **Data = v9/v10's report** (P051; Part A = Claude + DeepSeek, Part B = GPT + GLM; 2 orders each; AI verdicts, texts, translations and
  the 「채점 기준 전체」 material as v10: `gc.expert` files `*_v11.json`); only the selection and the flow differ.
- **Selection** (`gc.sampling.audit_check` scheme `v11` = `{disagree: all, minor: all, agree: deducted_first, notmet_ok: 1, total: 5}`;
  `tools/cases_lib/select_audit_check.py`; re-derived by `tools/test_cases.py`): per answer × combination exactly 5 judgments in the
  order ✗ (the audit's final verdict ≠ the Rater's; all taken) → △ (미세한 오류; all taken) → 감점 ✓ (agreement on 감점; first) →
  one 감점 없음 ✓ (`notmet-ok`, exactly one per combination). Inside a cell by sha256(seed|id). 60 judgments in all (2 Parts × 2 answers
  × 3 combinations × 5): cells `major` 15, `met-minor` 4, `notmet-minor` 25, `met-ok` 4, `notmet-ok` 12; 12 + 4 ✓ cells hold every
  ✓ of the set. **Observation:** most selected judgments are △ whose AI Rater verdict is 감점 없음 (Not met); only 4 are 감점 ✓ — the
  rule fills with the ✗/△ the physician should see first. Build `[wrong-count]` checks 5 per combination; strata = answer × combination
  × cell with N/n (weights as v9).
- **Flow** (`gc.flow: "mod"` → `GC_DATA.flow`, screen `ak9`, instrument `ak11`; `isMod()`; all of v9's judgment screens are shared):
  1. **Patient record page** (only on the first answer of each patient — an assumption the PI should confirm; the second answer of the
     same patient goes straight to its combination page, which shows the key summary + 「전체 환자 기록 펼치기」): the whole record, no
     regimen; 「조합 보기 →」.
  2. **Combination page**: three cards side by side/stacked, each with its drug chips (regimen always visible; 「처방 자세히」 folded);
     **a tap only marks the card** (radio, `ui.modSel`; the page does not move; another card moves the mark); **「계속」 then starts** that
     combination's 5 judgments (PI 2026-12-09, site `gc-v11.1`: going on at the tap itself felt wrong — v11.0 started at once). 「계속」 is
     disabled (「조합을 골라 주세요」) until a card is marked; once a combination was evaluated, 「계속」 without a mark goes on where the
     session was (review: 「저장하고 요약으로」). 「이전」 from the first judgment returns here. An evaluated card carries a tag (「평가함」 / 「평가 중 a/5」); marking it
     and 「계속」 opens its judgments without adding anything. No 조합 바꾸기 / confirm dialog exists in this flow.
  3. **After a combination's 5th judgment** (button 「이 조합 마치기 →」): a bottom sheet
     that stays (closes only by ✕ / Esc / back) lists the combinations not yet evaluated with their drug chips + 「조합 k 평가하기」, and
     「다음 모델로」 (last unit: 「평가 마치기」). No sheet when all three combinations are done (the button then reads 「다음 모델로 →」
     and goes on; on the last model 「평가 마치기 →」). The header and 「다음 모델로」 stay pinned while the list scrolls (320 px).
  4. **Summary**: the recap lists each answer's combinations as sub-headings (evaluation order); an answer with a combination left has
     「조합 더 평가하기」 (→ its combination page; afterwards back to the summary).
  Steps per unit = `[record?] choice item…` in evaluation order (`buildSteps`); `S.choices[key] = {combo (latest), chosen_at, choice_ms,
  details_opened, changes, list: [{combo, at, ms, details_opened}]}`. Top bar: 「모델 A · 조합 2 · 판정 3/5」 (EN 「Model A · Regimen 2 · 3/5」),
  「환자 기록」, 「조합 고르기」. Back button, resume, restart, parking and the safety net follow v8/v9 (resume continues at the first
  unfinished step; an unconfirmed judgment resumes on itself).
- **Payloads:** `flow: "mod"`, `choices[].combos[{combo, chosen_at, choice_ms}]` (every evaluated combination), `kind: "audit_check"`,
  the judgments as v9. **Safety net:** a `flow: "mod"` POST counts as delivered only if the answer's `backend` ≥ `gc-backend-v9.6`
  (`backendOk(v, 6)`); an older backend leaves it in the outbox.
- **Backend v9.6** (`2026-12-09.gc-backend-v9.6` = v9.5 + this; paste `gas/GcCode.gs` → `setup()` → 배포 관리 → ✏️ on the current
  deployment → 새 버전, same `/exec` URL; the answer to `/exec` must show the version): `GC_Choices` gets the right-end column `Flow`
  (`mod`); mod rows are one per (SessionId, UnitKey, ChosenCombo) (`gcWriteChoicesMod_`); `GC_Sessions`' `ItemsDone` / agree counts count
  the judgments of **every evaluated combination** (a combination not in the list counts as `ItemsSwitched`), `Choices` text
  `1:P051_claude=C2+C1`, `ItemsTotal` = sum over the evaluated combinations. Summary: [7-1] counts the **first-chosen** combination per
  physician × set × answer for mod sessions (other sessions: the latest session wins as before), [7-2]–[7-6] keep the judgments of all
  evaluated combinations (`gc_acCurrent_(G, CH, evaluated)`); design note `GC_AC_DESIGN_` v11 (`zeroOk [9,132]`, `zeroObj [1,4]`); v10 is
  an alias of v9. Codebook `Flow` row. A physician who evaluates more combinations adds judgments; weights are N/n per cell as before, so
  the estimates hold only for combinations the physicians chose (non-random, as v7–v10). Tests: `tools/test_gc_v9.js` section 11.
- **No 「감사의 독립 채점」 on the screen** (PI 2026-12-11, site `gc-v11.2`: it can confuse — it stays what the AI audit produces by itself while reasoning):
  ③ shows only 「감점 근거」 and 「인용 근거 n」 (`ak9AuditStepHTML`: `ind = isMod() ? null : a.indep`; v9/v10 screens unchanged). The data (`indep` in
  `gc_items.js`, 60 entries) is untouched — v11 is frozen — and `opened.indep` is always 0. The audit's instructions in 「채점 기준 전체」 →
  「AI 감사가 받은 지시」 still describe its steps (1단계 독립 채점 → 2단계 감사) because they are what the AI received; an open PI option is to
  hide that part in a later set. No repaste (site only).
- **Time:** none anywhere (as v9). QR / landing texts need no change.
- **Screen words — 첫 번째 / 두 번째 AI 채점자 (EN: First / Second AI rater), 일치 / 경미한 불일치 / 주요 불일치 (EN: Agreement / Minor / Major disagreement)**
  (PI 2026-12-18 「AI Audit을 Second AI Rater / AI rater는 first AI Rater … 불일치 … Major / Minor disagreement … 표현만 쫌 수정」, then 「First AI Rater가
  한국어로 첫번째 AI 채점자, 두번째 AI 채점자로 나오면 되죠 … translation 제대로 호환」; site `gc-v11.5`, **display only, no repaste**; modular
  flow only — `modOn()` = `GC_DATA.flow === 'mod'` on the `ak9` screen, so v9/v10 sessions and every other set look exactly as before):
  - 「AI 채점」 → **첫 번째 AI 채점자**, 「AI 감사」 (and a bare 「감사」, but never 「감사합니다 / 감사드립니다」) → **두 번째 AI 채점자** in every Korean
    screen text; the Korean particle that follows is fixed to the new final sound (은→는, 을→를, 이→가, 과→와, 으로→로; `modTermsKo`, `MOD_JOSA`;
    a word already followed by 자 is never replaced again, so the replacement is idempotent). English UI: **First / Second AI rater**
    (`modTermsEn`, idempotent). Applied in `t()` (all dictionary texts), `screenTerms` (the AI's Korean texts in ② / ③ / the 「채점 기준 전체」 dialog —
    Korean whatever the UI language) and `tr()` (chips, end items). The consent text is not touched (it contains none of these words).
  - The second rater's mark (the PI's definition, confirmed: the wording follows the verdict): ✓ → **일치** / Agreement (same verdict and basis);
    △ → **경미한 불일치** / Minor disagreement (same verdict, reasoning / quotes differ); ✗ → **주요 불일치** / Major disagreement (the second
    rater's final verdict differs; the line shows 「첫 번째 AI 채점자 ~~감점~~ → 두 번째 AI 채점자 감점 없음」). Overlay keys `gc.v11.*` (`MOD_KEY` in
    `gc/gc.js`; ko + en in `i18n/gc.js`): mark labels / meanings, legend, the ✓ / △ one-liners, the Q2 note. Four reason chips and one end item
    whose meaning changes carry an explicit `mod: {label, hint, en}` in `gc/gc-config.js` (`needs_change`, `wrong_correction`, `minor_enough`,
    `wrong_target`, `wrong_reason`; end item `hitl_acceptable` → 「두 AI 채점자의 판정이 불일치한 경우(주요 · 경미한 불일치)만 전문의가 확정 …」).
    The Korean labels carry no English in parentheses (open PI option: 「주요 불일치 (Major disagreement)」).
  - **Stored values are unchanged:** payload / sheets keep the canonical Korean labels and codes (`rater_*`, `audit_*`, marks `ok|minor|major`,
    reason codes, `audit_reasons_ko`, end-item values), so the data of earlier sessions and the backend summaries stay comparable. In the
    analysis: Rater = first AI rater, audit = second AI rater, mark `major` = Major disagreement, `minor` = Minor disagreement, `ok` = Agreement.
  - Checked by `e2e_gc_v11.js --run=terms` (Korean) / `terms-en`: walks Part A (intro, start, record, combination pages, every toggle, the 「감점 근거」
    dialog, both questions with their reasons, sheets, summary + end items; ~140 screens) and fails if an old word (AI 채점 not followed by 자, AI 감사,
    미세한 오류, 판정 보정, 문제 없음, AI rater / audit, a doubled 첫 번째 / 두 번째, 채점자자, or an English new word in the Korean UI) is visible; also
    that the stored payload contains none of the new words.
- **Tests:** `tools/e2e_gc_v11.js` (preview mode on any mock: `iphone` · `se-dark` · `ipad-dark` · `en` · `resume` · `partb` · `terms` ·
  `terms-en`; `be-mod` / `be-partb` on a fresh mock whose `gc_set` is v11 (`--live` against the real site = IsTest rows); run it with
  `--run=<name> --shots=<dir>`). Preview `/gc/?preview=v11`.

## Set v10 — set v9 + the full scoring material in 「채점 기준 전체」 (site `gc-v10.1`, backend `2026-12-09.gc-backend-v9.5`, no repaste; superseded by v11 the same day)

Site `gc-v10.1` (2026-12-09): in ② AI 채점 and ③ AI 감사 (reason, 감사 사유, 「AI 채점의 잘못」, 감사의 독립 채점, evidence panels) an element id other than the judgment's own is followed by its name from `GC_DATA.rubric.names` (`gc/gc.js` `idNamesHTML`, text outside tags only; display only, payloads unchanged; v9 and older sets unchanged). In v10 this touches 4 judgments (claude C1 Q3.4-06 → Q3.5-11, deepseek C1 Q4.2-11 → Q4.2-14, glm C1 Q3.3-01 → Q3.3-03, glm C3 Q4.2-11 → Q4.2-14).
**Status:** built 2026-12-09 at the PI's request of that day (「누락된 부분들 그런것들은 다 넣고 … 판정에 관련된 부분들은 넣지맙시다 … 그냥
그것대로 넣는게 필요합니다」), frozen and made the active GC set the same day (`cases/active.json` = `{ "set": "v4", "gc_set": "v10" }`).
**The judgments are v9's, unchanged:** the same report, Parts, orders, combinations, 96 judgments (ids, cells, strata, weights), AI Rater /
audit verdicts and texts, translations of the evidence quotes and seed — only `set_id`, `data_version`, `scope` and `GC_DATA.rubric` differ.
Nothing an AI generated was edited or replaced; physicians judge it as it is. Sessions started on v9 finish on v9 (「이어서 하기」) or start
v10 with 「처음부터 다시 하기」; the landing GC card always starts over.
- **What the dialog adds** (`gc.expert.rubric` = `cases/expert/gc_rubric_v10.json`, `tools/cases_lib/rubric.py` "Set v10~"): everything the
  AI Rater and the AI audit received for the element in their calls (the research repository's `scoring/rating.py` `frame_parts` =
  `frame.question_md` + `element_md(applies_refs=False, sheet=…)` + `glossary_md(refs=False)`): 근거 종류 · 강도 · 출처, 목적, 적용 대상,
  **이 판정의 채점표 적용 근거** (per judgment, `gc.expert.sheet` = `cases/expert/gc_sheet_v10.json`, from the rating files'
  `applies_because`), every 감점 조건 / 감점하지 않는 경우 with its examples and its **근거** (folded per condition: guideline passages Korean
  above English — `gc.expert.translations` = `cases/expert/gc_translations_v10.json` = v9's quotes + 201 new, two AI translations +
  adjudication —; notes of the 채점 원칙 / 환자 기록 / 국내 허가사항), 다른 항목에서 판단, the question (title, Phase, 근거로 보는 답, 범위,
  다른 문항에서 판단), every definition the dialog's texts use (closed list, English term; tapping a [term] opens it), the rubric's 8 general
  rules, and the two AIs' instructions (**AI 채점이 받은 지시** / **AI 감사가 받은 지시**: the system-prompt rules of rating scheme
  `exam_20261209s` and audit scheme `exam_20261209i` in screen words; `method_source` names the commit and constants; the generator checks
  every original fragment against the prompt source). Element ids in the texts get their name. Not shown (the AIs did not receive it):
  the applies references, the definitions' references, the change notes. Working notes with no meaning for an evaluator (PI dates, SPEC
  section numbers, calibration ids L1/H3 …, 480-record counts, exam field names) are removed from the screen text only (`orig` kept,
  `edited`; `[stale-term]` checks the original's sha1).
- **Rater block:** a report's '답 인용: 없음' is shown in 「인용 근거」 as 「답 인용 없음」 (v10 only).
- **Note for the analysis:** in three △ judgments the AI audit objects that the AI Rater listed a reference id of another condition
  (claude C2 Q2.1-02, claude C3 Q3.6-01, gpt C2 Q4.2-04). The Rater's instruction forbids it (now visible in 「AI 채점이 받은 지시」); the
  scoring code (`frame.judgment_problems`) accepts it for a 감점 없음 judgment, so these Rater outputs passed the code check.
- Build checks added: `[missing-sheet]`, `[missing-translation]` (dialog references), `[stale-term]` on purposes, notes, question texts and
  sheet reasons, `[bad-rubric]` on the new shape. Payloads unchanged (`opened.rubric` as v9). Backend: v9.5 (no backend change — the
  set's cells are v9's; [7-3]/[7-5] point to `cases/sets/v10.json` for the design). Preview `/gc/?preview=v10`.

## Set v9 — P051 × 2 models per Part, 8 judgments per combination (site `gc-v9.0`, backend `2026-12-09.gc-backend-v9.5`)
**Status:** built 2026-12-09 at the PI's request of that day, reviewed (automated e2e of all 96 judgments + an adversarial UI review) and
made the active GC set the same day (`cases/sets/v9.json` `"status": "frozen"`; `cases/active.json` was `{ "set": "v4", "gc_set": "v9" }`
until set v10 replaced it later that day).
Sessions started on v8 finish on v8 (archive, v8 screens) or start v9 with 「처음부터 다시 하기」; the landing GC card always starts over.
Backend: **v9.5** (= v9.4 + set v9's cells, below). The site's safety net is unchanged (`backendOk` ≥ `gc-backend-v9.3`), so v9.4 would
store v9 answers too, but only v9.5 shows v9's cells in [7-2]–[7-6]; paste v9.5.

PI's request (2026-12-09, verbatim): 「P051로 각 Part A는 Claude / Deepseek  Part B 는 GPT / GLM5.3 이렇게해서 그냥 2모델씩 … 예상시간은
굳이 넣지마세요 … 각 조합별로 문항을 한 8개씩 … 판정이 갈리는곳은 다 들어가야하고요. 판정이 일치하는것도 일부 들어가야합니다 … 중간에
평가를 멈추고 다시 가이드라인부합도 평가를 누르면 처음부터 새로시작 … 판정표현도 항상 감점 없음, 감점 … toggle / pop-up toast로 가릴수있는건
가리고 … 채점은 채점의 인용 근거 / 감점 근거 … 감사는 감사의 인용근거 감점근거 나오도록 별도로 … 같은곳에 배치하지마세요」. PI's answers to the
open questions: agreements 「감점·감점 없음 반반」; 「조합 1개 선택 → 16문항」 (the combination stays changeable as in v8); the audit's stage-1
scoring 「토글로 숨김」; 「실제 사이트에 반영」.

- **Source (format 5):** `cases/sources/gc/2026-12-09_E11_P051_all4_report.md` — one final report of P051 for the four CDSS models
  (`tools/cases_lib/gc_parse5.py`; layout in its docstring; every deviation is an error with file:line). Per rubric element three AI blocks:
  the AI Rater (verdict, 적용한 감점 조건, 감점하지 않는 경우, 감점 유형, 사유, 답 인용, 읽은 답, 기록 인용, 근거), the AI audit's stage 1
  (independent scoring before seeing the Rater, same fields) and stage 2 (✓ / △ / ✗ + final verdict, 감사 사유, Rater의 잘못 [categories],
  its own quotes and evidence). Rubric `scoring_elements_20261209b`, exam `exam_ko_v9_s7`. The CA source
  `cases/sources/ca/2026-12-09_E11_P051_s7_4models.md` is made from the same report by `tools/report_to_ca.py` (its Types only mirror the
  GC Parts; the CA set stays v4). Rule texts the report shows in working words are replaced by the reviewed screen wording
  (`cases/expert/gc_rules.json`, keyed by the sha1 of the report's text).
- **Parts:** Part A = P051 × Claude Fable 5.2 and DeepSeek-V4.1-Flash, Part B = P051 × GPT-6.1 Sol and GLM-5.3 Flash (one closed + one
  open model per Part); 2 orders per Part (both orders of the two answers), assigned by the backend as before. Screen names 모델 A / 모델 B
  (`modelLetter`), never a model name.
- **Selection** (`tools/select_gc_items.py --set v9 --write` → `select_audit_check.py`, scheme v9: `sampling.audit_check` =
  `{"disagree": "all", "agree": "verdict_half", "minor_first": 1, "total": 8}`, Phases 2–5, every judgment eligible): per answer ×
  combination exactly 8 — every ✗ (the audit's final verdict ≠ the Rater's; cell `major`), then agreements split between the Rater's
  verdict 감점 (`met-*`) and 감점 없음 (`notmet-*`) so that the 8 are as close to half and half as the ✗ allow (an odd place goes to the
  verdict that balances best, ties by a checkerboard over answer × combination), inside each verdict one △ first (`met-minor` /
  `notmet-minor`), then ✓ (`met-ok` / `notmet-ok`); inside a cell by sha256(seed|id). A verdict with too few agreements gives its places
  to the other (note in the build log). The same judgments for every physician → 16 per session whatever the choices, 48 per Part, 96 in
  all (cells: ✗ 15 · △ 감점 4 · △ 감점 없음 12 · ✓ 감점 35 · ✓ 감점 없음 30). Strata = answer × combination × cell
  (`gc.sampling.strata`, weight N/n). Build refuses a count other than 8 (`[wrong-count]`); `tools/test_cases.py` re-derives the selection.
- **No time** (`gc.show_minutes` false → `gc.minutes` and every Part's `minutes` null): the start screen, the done / D1 buttons
  (`minutesRange` returns ''), the landing card (`assets/site.js` keeps the GC time line hidden), the QR pages (`qr/qr.js` `noTime`: the
  GC / main invitations, steps, card, poster and present hint drop the time with the words around it; a message line
  '• 소요 시간: … (이번 안내: Part A)' keeps only the Part note) and `gc/index.html` og:description.
- **Screen `ak9`** (`gc.screen`; `isAK9()`, `isAK8()` is true too, so the v8 flows — choice screen, combination change, back button,
  recap, summary — are shared; v1–v8 screens unchanged): ① CDSS 답변 — 조합 k 처방 chips, 문항 + question, the answer with **only the AI
  Rater's quotes** marked (yellow), 「전체 답변 보기」. ② AI 채점 — verdict 감점 / 감점 없음, 채점 항목, 감점 유형 (감점 only), 판정 사유,
  toggles **[감점 근거]** (감점 조건 (가) + 감점하지 않는 경우 ①… with their scope) and **[인용 근거 n]** (the Rater's own entries: answer
  quotes grouped per answer 「답 x.y」 / 「조합 k 처방 표」 with 「이 자리에서 그대로 찾지 못한 인용」 when a quote is not in that answer,
  읽은 답, 환자 기록 quotes + 「환자 기록 보기」, evidence entries — guideline (국문 번역 above 원문), HIRA / 허가사항 (Korean only),
  환자 기록 note, 채점 원칙); the two toggles are exclusive. 질문 1 (unchanged). ③ AI 감사 의견 (locked until 질문 1) — mark, line
  (✗: AI 채점 before → AI 감사 after), 감사 사유, **「AI 채점의 잘못」** (category chips; the explanation per category folded behind
  「잘못 설명」), toggles **[감점 근거] [인용 근거 n] [감사의 독립 채점]** (exclusive): the audit's own condition / exemptions and its own
  quotes and evidence (green) — never the Rater's —, and its stage-1 scoring (「AI 채점을 보기 전 판정」 + reason + its own 감점 근거 /
  인용 근거 n folded). 질문 2 (unchanged). No peer pop-ups in v9 (3 judgments / 4 texts name another rubric item only as plain text).
  Verdict words: `deductTerms` / `screenTerms` as v8, plus the format-5 working words (`gc_parse5` screen_text). Labels
  `gc.ak9.*` (i18n/gc.js); English UI as v8.
- **Payloads:** instrument `ak9` (`INSTRUMENT_VERSIONS.ak9`, 291 characters); fields = v8's + `opened.indep` (how often the stage-1
  toggle was opened; GC_Raw only) + `opened.rubric` (how often 「채점 기준 전체」 was opened, ② + ③; GC_Raw only; always present, 0 when never); `opened.criterion` = a 「감점 근거」 toggle opened (② or ③), `opened.cites` = how often a
  「인용 근거」 toggle was opened (② + ③; GC_Raw only), `opened.source` = an 「인용 근거」 with a guideline passage opened.
- **Backend v9.5** (`2026-12-09.gc-backend-v9.5` = v9.4 + this; `gas/gc/gc_check.gs`): v9's cells `met-minor` ('△ 미세한 오류 · AI 채점
  감점') and `notmet-minor` ('△ 미세한 오류 · AI 채점 감점 없음') join `GC_AC_CELLS` / `GC_AC_OBJ`; [7-2]–[7-6] list only the cells present
  in a set's items or judgments (`sgCells`: v7 · v8 = major · minor-content · minor-quote, v9 = major · met-minor · notmet-minor), split by
  set as v9.4 ('v9 · ' rows first); the design note of [7-3] / [7-5] (`GC_AC_DESIGN_.v9`: zero-✓ / zero-objection combinations, checked by
  `tools/test_gc_v9.js` against `cases/sets/v9.json`); the codebook's Stratum entry; embedded `GC_ITEMS` = v9.
  **Paste:** `gas/GcCode.gs` 전체 바꾸기 → 저장 → `setup()` → 배포 관리 → ✏️ on the current deployment → 새 버전 (same `/exec` URL)
  → `/exec` shows `"backend":"2026-12-09.gc-backend-v9.5"`. CA `gas/Code.gs` unchanged (no repaste).
- **Review fixes (2026-12-09, before the clinical review; site `gc-v9.0`, no backend change):**
  - **「채점 기준 전체」** (dialog; button 「채점 기준 전체」 at the end of the 「감점 근거」 panel of ② and of ③ — the same rubric for both, it
    is neither AI's evidence; not in 「감사의 독립 채점」): element id · name, 적용 대상, every 감점 조건 with its examples, every 감점하지
    않는 경우 with its scope ('(가)에만') and examples, the element's definitions (folded 「용어 정의 n」). Data `GC_DATA.rubric` =
    `{elements: {el: {name, applies, deduct [{label, text, examples}], exempt [{label, only_for, text, examples}], terms}}, terms: {term:
    text}}` for the shown elements only (57 elements, 66 definitions), from `cases/expert/gc_rubric_v9.json` (`gc.expert.rubric`;
    `tools/cases_lib/rubric.py`): made from the confirmed rubric (`source` = file, commit, blob — the research repository is not named);
    8 definitions reworded for the screen keep the original as `orig` (`edited`). Every text goes through `gc_parse5.screen_text` and
    is blinding-checked. The build compares with the AI blocks what they show: the element name (= item title) and every 감점 조건 /
    감점하지 않는 경우 (text, scope) a shown Rater / audit / stage-1 block cites (`[rubric-mismatch]`); a definition must match its
    original's sha1 (`[stale-term]`); 적용 대상, examples and the conditions no shown block cites are checked for shape only
    (`[bad-rubric]`: examples / scopes are lists of texts) — they were compared with the confirmed rubric by script when the file was
    made (all 104 elements identical, re-checked in the 2026-12-09 review) and, once v9 is frozen, the archive guard keeps every shown
    text from changing. Also `[missing-rubric]`, `[missing-term]`. The data version covers the rubric only for sets that have one
    (other sets' data versions unchanged). Removing the manifest's `"rubric"` line removes the button — only before the set is frozen
    (a frozen set's archive cannot change). The dialog reuses the reference dialog (focus trap, Esc, back button closes it, focus back
    on the button — after a re-draw on the button of the panel it was opened from —, re-filled on a language switch). Examples are
    small, muted bullets under 「예」.
  - **Record quotes:** a bare value of a lab series ('현재 96mg/dL') shows its series name ('LDL · 현재 96mg/dL', from the report's
    patient record; `gc_parse5.record_series` / `record_quote`, `[bad-record-quote]` when no series or several hold it).
  - **Prescription-table quotes written as JSON** ('"drug": "insulin glargine"', 3 quotes in P051 GPT C1): shown as column name + value
    ('약물 insulin glargine'; `gc.ak9.rxF.*`, `gc.ak.rx.*`), found when this combination's table has that column with that value (case and
    spaces ignored).
  - **Screen words** (`screen_text`): the verdict noun 충족 → 감점 없음 also before 으로 본다 / 봅니다 / 보되 …; 'answer_quotes' → 답 인용,
    'exception' → 예외 (particles fixed); 기준 충족 and the verb 충족하다 / 충족되다 stay. 16 Korean translations revised after a clinical
    read (`ko_was` + `rev` in `gc_translations_v9.json`; Table 9.2 cells labelled 효능 / 저혈당 / 체중 / ASCVD / 심부전 / 신장, Rec 5.37,
    Fig 9.5 doses, 과기저화).
  - **SF-1 (resume after 「이전」):** a v9 session left on an already finished step (a chosen combination, or a judgment answered **and
    confirmed** — its answers equal the ones sent, `sent_sig`; e.g. after going back to judgment 1) resumes with 「이어서 하기」 (the
    question, or the landing banner's `?resume=1`) at the first unfinished step, and the question names that step (`resumeIdx`). A
    judgment answered but never confirmed with 「다음」 (page left before it), or changed after 「이전」 and left, is not finished: the
    session resumes on it, so 「다음」 sends it (review R9-3). The app's own reloads (another tab's takeover, load retry, unpark —
    `gc:resume_once`) keep the exact step.
  - **SF-2 (all sets):** 「처음부터 다시 하기」 on a page whose session another tab of the device has meanwhile finished (stored `done`)
    does not clear it — no confirm (or, if it finished while the confirm was open, nothing cleared after it) and the page shows the done
    screen (next Part / new evaluation as usual).
  - Part cards at 320 px: the 「완료」 badge never breaks inside a word; ③ ✗ category chips in light theme with 7:1 contrast
    (`--red-soft-ink`); English labels of 「AI 채점의 잘못」 = the English labels of 질문 1's reasons (`gc.term.f*`).
- **Tests:** `tools/e2e_gc_v9.js` (preview: `data`, four device chains covering all 96 judgments and all 4 orders — every judgment's
  「채점 기준 전체」 opened from ② (closed by its button) and from ③ (closed by Esc), compared with `GC_DATA.rubric`, `opened.rubric` in the payload —, `en`,
  `switch`, `nav` (SF-1: the question and 「이어서 하기」 after 「이전」), `switchrun`, `alone` (SF-1), `resume` (SF-1: an unconfirmed and an
  edited judgment resume on themselves, a takeover keeps a finished stored step, `?resume=1` goes to the first unfinished step, the
  question names model B; the old resume rule, an ignored `keep` and a `?resume=1` that keeps all fail it), `race-done` (SF-2: the other tab finishes before the button / while the confirm is
  open), `live-v8` — a v8 session made by the live code of `dfe0f1b` resumes on the v9 page; `--backend` on a mock with
  `gc_set` v9: `be-switch`, `be-b`, `be-live-v8` and the go-live transitions `be-go-restart` / `be-go-done` / `be-go-draft` / `be-go-card`
  / `be-go-park` / `be-go-park-done`); `tools/test_gc_v9.js` section v9.5; `tools/test_site.js` (no GC time on the landing and QR pages);
  `tools/test_cases.py` (v9: screen words, record quotes, the selection re-derived from the report independently of
  `select_audit_check`, strata, the screen data free of 충족 as a verdict noun / Met / Rater / field names, the rubric = `rubric.attach` and
  each build check refusing its kind of drift).

## Set v8 — two models × both patients, 4 judgments per combination (site `gc-v8.0`, backend `2026-12-07.gc-backend-v9.4`)
**Status:** built 2026-12-07 at the PI's request of that day and made the active GC set the same day (`cases/sets/v8.json`
`"status": "frozen"`; `cases/active.json` = `{ "set": "v4", "gc_set": "v8" }`; PI 2026-12-07: no preview approval step — the service was
not in real use yet). Sessions started on v7 finish on v7 (archive, v7 screens). Backend: **v9.4** (= v9.3 + the session counts of a
changed combination, "Backend v9.4" below); the site's safety net is unchanged (`backendOk`: an audit_check answer counts as delivered
only from `gc-backend-v9.3` on), so v9.4 must be pasted before the answers reach the sheet.

What changed from v7 (PI 2026-12-07, verbatim requests in quotes):
- **Parts** 「Part A에는 모델 2개 P051 P011 Claude Deepseek / Part B에도 모델 2개 P051 P011 GPT GLM … 섞어서」: Part A = P051 + P011
  × Claude Fable 5.2 and DeepSeek-V4.1-Flash, Part B = P051 + P011 × GPT-6.1 Sol and GLM-5.3 Flash (one closed + one open model per
  Part, as CA's Types). Four orders per Part (`sequences`): a Latin square over the four answers (each once in every position) with the
  two answers of a patient adjacent, first patient 2 / 2 and the first model inside a patient 4 / 4 —
  A: [P051_claude, P051_deepseek, P011_claude, P011_deepseek], [P011_deepseek, P011_claude, P051_deepseek, P051_claude],
  [P051_deepseek, P051_claude, P011_deepseek, P011_claude], [P011_claude, P011_deepseek, P051_claude, P051_deepseek]; B likewise with
  gpt / glm. The backend assigns the order as before (balanced per Part).
- **4 judgments per combination** 「각 조합별로 문항을 총 4개씩 해서 총 16개」 (PI's choice of 2026-12-07: 3 objections + 1 ✓; the same
  judgments for every physician) → 16 per session whatever the choices, 48 per Part in the data; time = 4 × 2.5 + 16 × 1.8 = 38.8 →
  **약 40분** per Part (`minutes` [40, 40]; one value shown when both ends are equal — `gc.js minutesRange`, `assets/site.js`,
  `qr/qr.js`).
- **Verdict words 감점 / 감점 없음** (`gc.verdict_style` = `deduct`) and **screen `ak8`** (`gc.screen`): "Screen v8" below. Instrument
  string `INSTRUMENT_VERSIONS.ak8` ('GC physician validation v8 (per CDSS answer, 2 models x 2 patients: pick one of three regimens,
  changeable; …)', 295 characters) in every payload of a v8 session (`instrumentVersion()`: `isAK8()`); a v7 session keeps `ak7`.
  Payload fields = instrument `ak7`'s ("Payloads (instrument `ak7`)") + the combination-change fields below.
- **Korean translations** of every cited guideline passage, shown above the English original ("Korean translations" below).
- **The combination can be changed** after it was chosen ("Combination change (v8)" below).

### Selection of set v8
`python3 tools/select_gc_items.py --set v8 --write` → `tools/cases_lib/select_audit_check.py`, fixed-number form of the rule
(`tools/test_cases.py` re-derives every judgment, the strata and the balance independently):
- `gc.sampling` = {`seed` 't2d-eval v8 GC 2026-12-07', `phases` [3, 4, 5], `eligible` `all`, `audit_check` {`objections` 3, `ok` 1,
  `total` 4}, `complexity` (metadata only), `tiers`, `strata`}. Frame, audit kind and the five cells = v7's.
- **Per frame (answer × combination), exactly `total` = 4:** up to 3 objections in severity order (`major` — a census unless more
  than 3 —, then `minor-content`, then `minor-quote`), then ✓ up to 4. The first ✓ cell is a checkerboard over patient × model ×
  combination: parity p = (index of the patient + index of the model, both in order of first appearance in the Part's first sequence)
  mod 2; combination c starts with `met-ok` when (c − 1 + p) is even, else `notmet-ok`; further ✓ places alternate. So the first ✓
  is met-ok / notmet-ok 6 / 6 per Part, 3 / 3 per model and per patient, 2 / 2 per combination number. A ✓ cell that runs out gives
  its place to the other, then further objections are taken (never needed in v8). Inside a cell: `sha256("<seed>|<id>")` ascending.
- **Result** — objections + ✓ per answer × combination:

  | Part A | C1 | C2 | C3 | | Part B | C1 | C2 | C3 |
  |---|---|---|---|---|---|---|---|---|
  | P051_claude | 3 + 1 | 1 + 3 | 2 + 2 | | P051_gpt | 2 + 2 | 3 + 1 | 0 + 4 |
  | P051_deepseek | 0 + 4 | 3 + 1 | 3 + 1 | | P051_glm | 3 + 1 | 3 + 1 | 3 + 1 |
  | P011_claude | 3 + 1 | 1 + 3 | 3 + 1 | | P011_gpt | 3 + 1 | 2 + 2 | 3 + 1 |
  | P011_deepseek | 0 + 4 | 2 + 2 | 1 + 3 | | P011_glm | 1 + 3 | 3 + 1 | 1 + 3 |

  Selected n of eligible N per cell (weight N/n per stratum = answer × combination × cell, as v7):

  | cell | Part A | Part B |
  |---|---|---|
  | `major` | 15 of 17 | 13 of 15 |
  | `minor-content` | 2 of 3 | 5 of 8 |
  | `minor-quote` | 5 of 11 | 9 of 37 |
  | `met-ok` | 13 of 88 | 9 of 86 |
  | `notmet-ok` | 13 of 598 | 12 of 563 |
  | all | 48 of 717 | 48 of 709 |

  ✗ is no longer a full census: P051_deepseek C3 (Part A) and P051_glm C3 (Part B) have 5 ✗ each and 3 are taken (weight 5/3).
  12 combinations have fewer than 3 objections and are filled with ✓. The tool reports both.
  **Strata with no judgment:** 17 strata with N > 0 have n = 0 (226 judgments): ✓ 12 strata / 216 judgments (`met-ok` 9 / 59,
  `notmet-ok` 3 / 157 — mostly the 12 combinations with a single ✓, whose other ✓ cell is not taken) and objections 5 / 10
  (`minor-quote` 4 / 8, `minor-content` 1 / 2). They enter no weighted N/n estimate, so a weighted rate estimates the rate among the
  sampled strata only (v7 had one such stratum: Part A `minor-quote`, 3 judgments). GC_Summary [7-3] / [7-5] say so per set (backend
  v9.4 `GC_AC_DESIGN_`; `tools/test_gc_v9.js` "10)" recounts the numbers from `cases/sets/<id>.json`).
- **Checks** (in addition to v7's): `[bad-audit-check-rule]` for a malformed fixed-number rule (`ok` not an integer, `total` < objections
  + ok, unknown key) · `[wrong-count]` an answer × combination without exactly `total` judgments (fewer only when its frame is
  smaller) · `[too-many-objections]` / `[too-many-ok]` against the fixed-number limits.

### Korean translations of the guideline passages (set v8~)
PI: 「인용출처는 항상 국문 번역과 원문은 영어로 … 그 해당 paragraph 문단에서 어느 sentence에서 인용을 가져와서 평가하는건지가 나오도록」.
- File `cases/expert/gc_translations.json` (`gc.expert.translations`): {`passages`: {sha1 of the exact passage text: {`elements`,
  `en` [sentences], `spans` [[start, end)] character offsets into the passage, `ko` [Korean sentences]}}}. Scope: every passage of every
  element in the frame of the audit_check Parts (Phases 3–5, all 8 answers × 3 combinations) = 507 passages, 556 sentences, so any
  combination a physician chooses is covered.
- Method: the passages were split into sentences (abbreviations such as e.g. / i.e. / et al. / Fig. / Rec. kept inside); every sentence
  was translated by two independent AI translators (faithful, Korean guideline register; drug names, abbreviations, recommendation
  numbers, grades, numbers and units unchanged), then an AI adjudicator compared both with the English and wrote the final Korean,
  logging every meaning-level difference (8 batches: 38 meaning-level differences between the two translators decided, 12 places where both were
  corrected, terminology unified across batches). Automated checks of the final file: every number of the English is in the Korean; every
  English negation has a Korean one. The study team should spot-check it (as `gc_sources.json`).
- **Evidence grades** (ADA A / B / C / E, printed in the guideline text after the statement they grade; review finding A6: a bare
  letter in Korean reads as part of a drug or patient group, e.g. 「제2형 당뇨병 B가」): the Korean shows them as 「[근거 X]」 at the
  same place, the KDA guideline convention — 24 inside a sentence ('SGLT 억제제[근거 A] 또는', particle after the noun:
  '제2형 당뇨병[근거 B]이 있는'), 92 after a sentence ('… 권고된다. [근거 A]'): a grade at the start of the next English sentence
  (10) or a grade-only 'sentence' (82) belongs to the sentence before it, so that sentence's span was extended over the letter. The
  English text is unchanged (it shows the letters as printed); 'stage C', 'Child-Pugh class A or B', 'vitamin B12' are not grades.
- Passages written in Korean (HIRA notices, 21) or made only of drug names / doses / units (5, e.g. 'Rosuvastatin 5–10 mg',
  '<140/90 mmHg') have `ko` = `en` and **no** `tr` on screen (the original only); abbreviation-only passages ('nsMRA', 'HFrEF GDMT')
  are spelled out in Korean.
- Build (`cases_lib/guideline.py` `attach_translations`): sets with `gc.expert.translations` get `GC_DATA.sources[el].segs[k].tr` =
  {`s`: spans, `ko`} on every English passage of every shown element; `[missing-translation]` (no entry for a passage),
  `[bad-translation]` (spans out of order / not covering the passage / `en` ≠ the passage text / an empty Korean sentence), warning
  `[provisional-translation]` ('[임시]'). Display only; the backend copy carries no translations.

### Screen v8 (`gc.screen` = `ak8`; site `gc-v8.0`)
Everything below applies only when the session's data has `screen` = `ak8` (`isAK8()`; `ak8Data()` on the start screen) or, for the
verdict words, `verdict_style` = `deduct`. v1–v7 screens are unchanged (`tools/e2e_gc_v7.js` runs unchanged).
- **감점 / 감점 없음** (PI 「Met → 감점, Not met → 감점 없음」): `VERDICT_STYLES.deduct` (deducted → 감점 · 「감점 기준에 해당함 · 1점 감점」,
  met → 감점 없음 · 「감점 기준에 해당하지 않음」; codes unchanged): the ② badge next to 「AI 채점」 and every screen that shows a
  verdict (✗ line, 질문 1 options incl. 그대로, recap, stats, peers). The ② reason keeps the heading 「판정 사유」 (as ak7; the 질문 1
  reason chip 「판정 사유나 …」 points to it); the keys `gc.rater.whyDeductedD` / `whyMetD` are read only by the non-ak ② and never show
  in v8. AI texts (Rater reason, audit opinion, ref labels/texts,
  peer pop-ups — everything through `screenTerms`) are rewritten for display by `deductTerms`: 'Met(감점)' / 'Met (−1)' / 'Met' → 감점,
  'Not met (0)' / 'Not met' → 감점 없음, never inside a Latin word ('Metformin'), particles fixed (감점 없음은, 감점과 …). The Korean word
  「충족」 in AI texts (26 times in 23 of the 96 v8 judgments: 14 in AI Rater reasons, 12 in audit opinions — 「…충족입니다」 = the answer
  meets the element = 감점 없음, mixed with plain uses such as 「조건을 충족하므로」, 「이미 충족되어 있어 감점 기준 (나)에 해당」) is not
  rewritten: a rule would invert plain uses; a reviewed per-occurrence list would be data for the PI to approve. The rubric criteria use
  it too (23 times in 19 of 45 elements; rubric text, never rewritten).
- **③ AI 감사 has its own evidence** (PI 「여기에서도 감점기준/인용출처가 바로 나오도록 … 스크롤이 올라가고 이런건 좋지 않」): toggles
  [감점 기준] [인용 출처 n] (one open at a time; n only when ≥ 2). ③ 「감점 기준」 = the criterion with both marks (AI 채점 yellow,
  AI 감사 green dotted) + 「이 기준의 가이드라인 출처 n곳」; ③ 「인용 출처」 = all of the audit's own entries, a passage the AI Rater
  also cited included (the Rater's quotes yellow beside the audit's green), legend 'AI 채점 n곳 · AI 감사 n곳'. No 「② 「…」에 표시」
  pointers. ② keeps the AI Rater's marks only, before and after the audit opens; the audit's marks never show before 질문 1. Tracking:
  ③ 「감점 기준」 = `opened.criterion`, ③ 「인용 출처」 = `opened.cites` / `opened.source` (no new payload field).
- **감점 기준 as bullets** (PI 「(가) (나) (다) … 다 bullet point로」): the lead ('감점: …' up to the first clause label), one bullet per
  clause of the first label family ('(가)', '(나)' …, label kept), nested bullets for the next family ('(1)', '①'), remaining sentences
  as their own bullets; a one-sentence criterion without labels stays one paragraph. Numbered sentences that follow a sentence
  introducing them ('다음은 감점하지 않는다.' · '다음이 없으면 충족이다(…).' — `CRIT_INTRO_RE`) are bullets under that sentence (review
  B3: the exceptions ①②③ of Q3.4-05 looked like more deduction rules; v8: Q3.4-05, Q4.2-19). A first sentence with text before its
  first clause label that is followed by other sentences: that text is a bullet with the clauses nested under it (review R3-1: Q4.2-11
  'Met: … 다음 두 이유 가운데 어느 것도 밝히지 않은 경우:' showed its (1)(2) and the later sentences as one level). Marks are cut per
  fragment, so every mark stays on the same characters; the whole criterion is shown (no excerpt). Known limit (open PI point): a
  clause runs to the next label of its family or the sentence end, so wording after the last clause that applies to the whole list
  stays in the last bullet — Q5.4-15, Q3.4-05 ⑤ 「… 가운데 하나가 있으면 … 하나도 없으면 건강(7.5%)이다」, Q3.8-15 (2) 「… 둘 다 아니면
  해당 없음으로 판정한다」 (plus the ordinary 'A거나, B인 경우 감점한다' endings of Q3.4-05 (나), Q4.1-02 (나)); nothing is dropped, and in
  v8 none of them can change a judgment (both patients are under 65; every Q3.8-15 judgment falls under rule (1)).
- **Passages: 국문 번역 above 원문** (PI's choice: Korean on top, English below, the quoted sentence marked in both, no AI label):
  「국문 번역」 = the Korean sentences, a sentence marked when its English sentence holds a quote (yellow = AI 채점, green dotted = AI
  감사, both); 「원문」 = the English with the exact quote marks. A passage longer than 360 characters with marks shows only its
  marked sentences ('…' between non-adjacent ones) + 「전체 문단」. The 'AI 추정' tag is gone (source line, element-sources dialog).
  The element's guideline-sources dialog opens with the list of source buttons (no lead line: the count is on 「이 기준의 가이드라인
  출처 n곳」, which opens it — PI 2026-12-06 concise rule; v1–v7 keep `gc.refdlg.srcLead`).
  `lang="ko"` / `lang="en"`. Passages without `tr` show the original only.
- **「전체 답변 보기」 = a dialog** (PI 「문항 1~5까지를 순서대로 … pop-up이 뜨는형태로. 항상 pop-up」): the button in ① opens the
  reference dialog (focus trap, Esc / ✕, scroll lock, 320 px): title 'CDSS 답변 전체 · 모델 X · 조합 k', 「조합 k 처방」 first, then
  1.1, 1.2 (Phase 1) and 2.1 – 5.4 under their phase headings, the current question tagged 「이 문항」 and scrolled to; AI Rater quotes
  yellow, the audit's green only after the reveal. `opened.full_answer` as before.
- **The phone's / browser's back button** (review A1; SPEC 「back-button behaviour」): while an evaluation screen is open the page
  keeps up to `HIST_DEPTH` = 6 extra history entries of the same URL (`history.state` {gc8: 1} … {gc8: 6}, `history.scrollRestoration`
  'manual'). One back = one entry down (popstate) → the page stays and does one step: closes the open confirm / dialog (full answer,
  sources, other judgment) / patient drawer, else 「이전」 (a judgment reopened from the summary → back to the summary); with nothing to
  go back to (the first step, the final / done screen, a stopped tab, the restart question) it leaves the page — `history.go` past all
  of its entries (the state is stored; the next visit asks 「이어서 하기」). Forward = the screen stays. The summary has no 「이전」 in
  any set, so back there leaves (review R4-pi.1: intended; the landing banner's 「이어서 하기」 reopens it). **Entries are added only on a
  user tap / key** (capture listener; scrolling is no tap) **or when a screen is drawn in a document that has been tapped, never inside
  popstate:** Chromium (Android Chrome, Samsung Internet, KakaoTalk's in-app browser) marks entries pushed without user activation as
  skippable, so one more untouched back left the page instead of one step (review R1-2). So up to 6 untouched backs in a row step
  inside the page (enough to go back over several judgments while reading); a tap refills; at depth 0 one entry is pushed again (iOS
  WebKit does not skip it, so it keeps stepping; Chromium leaves on the next back either way). A page restored from the back/forward
  cache re-reads its depth and waits for a tap. Checked with real browser-UI backs (`chrome.tabs.goBack`, which respects the skippable
  flag — CDP / Playwright `goBack` does not), 2026-12-07: 6 untouched backs stay on the page, the 7th leaves. v1–v7 add no entry.
  **A page that is the first entry of its tab / window** (a link opened straight from KakaoTalk or another app: `history.length` 1
  when the entries are first added; final review 2026-12-07 — `history.go` past the first entry is out of range and does nothing, so
  it took 7 presses to leave): the entries carry `{a: 1}` (entry 0 is marked by replaceState, so a reload keeps it); 'leave' goes down
  to entry 0 only (that popstate is ignored, nothing is pushed until the next tap) and shows the toast 「뒤로 가기를 한 번 더 누르면
  나갑니다」 (`gc.ak8.backAgain`); the next back is the browser's own (it closes the in-app window / tab). A back is never held by the
  450-ms tap lock of 「이전」 / 「다음」 (that lock is for double taps only; a back right after a screen change still steps back).
- **The last judgment of an answer:** 「다음 답변 →」 (review A5: the next answer can carry a letter already seen — letters per model).
- **Prescription order 신규 → 유지 → 감량 → 중단** (PI 「항상 신규가 젤 앞에. 그다음에 유지. 그다음에 중단이 젤 뒤에」, CA as well):
  one stable sort {신규 0, 유지 1, other 1.5, 감량 2, 중단 3} wherever a combination's drugs are listed (chips, rx lists and tables,
  choice cards, the dialog) — GC under ak8, CA (`app.js`, site `ca-v4.0.3`) always. Display only (data, payloads, quote matching
  unchanged).
- **Model letters per model:** a Part has 2 models × 2 patients; 모델 A = the first model in the session order, 모델 B = the other,
  the same letter for both patients (`modelLetter`); the position stays in the progress ('1/4'). Pills 'P051 · 모델 A · 1/4' (choice)
  and 'P051 · 모델 A · 조합 k' (judgment), top bar '모델 A · P051 · 1/4 · 조합 고르기' / '… · 판정 3/4' (≤ 410 px without '1/4 · ';
  English ≤ 460 px without position and patient), dock kicker 'P051 · 모델 A · 판정 n / 4' (English 'P051 · Model A · verdict n/4',
  no spaces round '/', so it fits one line at 320 px — review R4-pi.8), recap and resume lines with the patient.
  How-to: 「모델 A·B는 Part마다 새로 붙인 이름입니다.」.
- **Patient record:** full on the first answer of each patient in the session order, key summary + 「전체 환자 기록 펼치기」 on the
  second; a continuation's note says the patient was seen in the previous Part and that the CDSS answers are different.
- **Start screen:** Part cards 'P051 · P011 · CDSS 모델 2개 · 약 40분' (the time said once).

### Combination change (v8)
PI 「조합1을 골라서 … 뒤로가기해서 조합2로 변경하면 조합2에 대한 문항들이 생성되도록 … 유기적으로」.
- A revisited choice screen is not locked: every card selectable, the current one tagged 「선택함」. The dock: 「계속 →」 (current
  selected) / 「조합 k로 바꾸기 →」 (another selected). It opens scrolled to 「처방 조합 3개」 (review A2: on a patient's first answer
  the full record above put the cards several screens down), also when 「이어서 하기」 resumes on it (review R1-3); a first visit starts
  at the top.
- **After model D** (review A3): each model heading of the summary has 「조합 바꾸기」 → that answer's choice screen in review mode
  (no 「이전」). The current card → 「저장하고 요약으로 →」 (or 「계속 →」 to its first unfinished judgment); another card → the switch
  (confirm as below) → the new combination's unfinished judgments one after another (「다음 →」, the last one 「저장하고 요약으로 →」),
  then the summary. Back in review = the summary; submitting is refused while a judgment of the current choices is unfinished.
- If the current combination has an answered judgment (질문 1 answered), an in-page confirm 「조합 k로 바꾸시겠습니까?」 with 「취소」
  (focused) / 「바꾸기」 (Esc = 취소; taps ignored for 350 ms after it opens); otherwise the switch is immediate.
- Switch: `S.choices[unit]` = {combo, chosen_at = now, choice_ms = cumulative active time on that choice screen, details_opened,
  changes, `switches` (+1), `history` [{combo, at}] incl. the first choice}; the old combination's answers stay in the state (never
  deleted, never re-sent); the page goes to the first incomplete judgment of the new combination; a `gc_progress` with `choices[]` is
  queued at once (as `lockChoice`). Switching back restores the earlier answers.
- **The run after a switch** (not in review; `S.switchRun` = that answer, review R2-2): 「다음」 on the new combination's judgments goes
  to its unfinished judgments, then to the session's first unfinished step (another answer's choice screen or judgment), then to the
  summary — never through screens already answered. The dock names the jump: 「하던 곳으로 →」 (`gc.ak8.toTodo`) to another answer,
  「마무리 →」 (`gc.ak.toFinal`) to the summary. The run ends when the page leaves that answer. A screen reached with 「이전」 inside
  the run: 「다음」 goes back through the screens of that answer already passed in this run, one by one (이전 and 다음 undo each
  other; `S.switchRunMax` = the furthest step of the run, reset by every switch), and skips only from there on.
- **A summary with judgments left** (after a switch from the summary, or back from a review judgment; review R4-pi.0): the title is
  「확인하지 않은 판정이 n건 있습니다」 (`gc.ak8.fin.leftTitle`, n = unfinished judgments of the current choices) and one button 「남은
  판정 확인 →」 (`gc.ak8.fin.todo`, `[data-act="todo"]`) opens the first one, in place of the lead line; 제출 is refused (toast) and the
  focus goes to that button. `S.fin_left` (stored) = that n, so the landing banner shows the session as in progress (「이어서 하기」).
- Counts, progress, the top bar, the flow, the END recap and `gc_finish` use the current choices only (16 judgments). Judgments of a
  combination left behind that were already sent stay in `GC_Judgments`.

### Backend v9.4
`2026-12-07.gc-backend-v9.4` = v9.3 + (for the combination change of v8; never pasted before the v8 go-live, so its later fixes
carry no new version string):
- GC_Sessions `ItemsDone`, `AgreeN` / `DisagreeN`, `RaterAgreeN` …, `AuditAgreeN` … of an audit_check session count only the
  judgments of the session's current choice per answer (GC_Choices) — the same basis as `ItemsTotal`; the judgments of a combination
  left behind are counted in the new right-end column **`ItemsSwitched`** (after `RestartOf`; blank for sessions without a choice).
  Column positions: a column added by a later backend is appended after whatever is at the sheet's right end, including the dynamic
  `Eval_*` / `End_*` columns the first sessions created, so on the live sheet these columns are further right than their place in the
  header list — look them up by header name (review R5-3; no code reads a column by number).
- **Recount only on a choice change** (review R5-1): a `gc_progress` recomputes those counts (`gcCounts_`, which reads GC_Judgments)
  only when it changed or added a GC_Choices row, when the session row is new, or when `ItemsSwitched` is still blank while the session
  has choices (a session written by v9.3) — the hide / pagehide beacons of an unchanged session read nothing more than in v9.3. A
  `gc_judgment` / `gc_finish` recounts as before.
- **The latest choice = the most `PickChanges`** (`changes`, which only grows on the device), then the later `ChosenAt` (review R5-5:
  a switch whose `chosen_at` is earlier because the device clock moved back is no longer ignored for good).
- **[7-2]–[7-6] by set** (review R5-0): when judgments of more than one audit_check set are in the sheet (v7 + v8: different
  sampling designs and weights, and a judgment id can repeat), every table is computed per set — row labels prefixed 'v8 · ' / 'v7 · ',
  the active set first — with the note 「[7-2]–[7-6] 은 세트별로 나눕니다 (v8 · v7; …」; with one set the layout is v9.3's.
- GC_Choices keeps the latest choice per answer (as v9.3; `switches` / `history` stay in GC_Raw). [7-2]–[7-6] keep only each
  physician's latest choice per answer (note: 「조합을 바꾸면(세트 v8~) … 이번 집계에서 뺀 판정 n건」); GC_Adjudication and [3] keep
  every answered judgment (as v9.3). The codebook (GC_Codebook) states the current-choice rule for the count columns.
- `gas/GcCode.gs` embeds `GC_ITEMS` = v8 (the fallback when the set JSON cannot be fetched). `python3 tools/build_gas.py --check`
  exits 1 when `gas/Code.gs` or `gas/GcCode.gs` differs from what the sources generate (run by `tools/test_summary.js`; review R5-6).
- **Final review (2026-12-07):** a `gc_progress` that changed or added a GC_Choices row (a switch) marks the summary for the next
  `refreshGcSummaryIfDirty` (before: only `gc_judgment` / `gc_finish`, so a switch with no judgment after it left [7-1]–[7-6] stale;
  an unchanged beacon still marks nothing, test sessions never); for one physician × answer, a choice of a session that replaced
  another through 「처음부터 다시 하기」 (`RestartOf` chain, up to 100 links) wins over the replaced session's whatever the `ChosenAt`
  (`gc_restartOf_`) — the same rule (`gc_newerRow_`) picks a physician's latest answer to a judgment (G.counted: [3], GC_Adjudication,
  [4]–[7-6]; with normal clocks the result is unchanged); [7-1]: column 4 「n (선택)」, a right-end column 「전문의 n」 (distinct physicians), and the totals per set
  ('v8 · 전체', 'v7 · 전체', each over that set's models only) when choices of more than one set are present — no pooled 「전체」 row
  then; [7-3] / [7-5] notes describe each set's sampling design and its strata with no judgment ("Selection of set v8").
- Tests: `tools/test_gc_v9.js` "8) backend v9.4", "9) v9.4 review fixes" (counts across switch / late judgment / switch back,
  clock moved back, recount spy, by-set split) and "10) final review" (dirty flag, restart with an earlier clock for a choice and
  for re-answered judgments, [7-1] header and per-set totals, design-note numbers recounted from `cases/sets/<id>.json`, instrument
  strings ≤ 300 characters).

## Set v7 — audit check (site `gc-v7.1`, backend `2026-12-07.gc-backend-v9.3`)
**Status:** built 2026-12-05, live 2026-12-07 (site v7.1), frozen; **superseded by v8 the same day** (sessions started on v7 finish on v7 with the screens below). Before that: `"status": "draft"` until it went live (data_version `v7.gc-a37f4b2a`
at build time; `v7.gc-66875bf7` before the checked peers, `v7.gc-a468574f` before the peers below); `cases/active.json` = `{ "set": "v4", "gc_set": "v7" }`. Go-live order: backend v9.3 pasted and checked ("Backend v9")
→ v7 frozen, rebuilt, tests → push after the PI's approval → whoever has a v6 session in progress reloads `/gc/` and picks
「처음부터 다시 하기」 (「이어서 하기」 finishes it on v6). PI 2026-12-05: per CDSS answer the physician picks one of its three drug
combinations, then checks, in that combination, where the AI audit objected to the AI Rater (the conflict points) and two judgments
it found unproblematic (v7.0: audit first; v7.1: the two questions, below); sensitivity analyses run with AI, not with physicians; humans do only the main evaluation (no
pilot Parts in v7, `assets/features.js` `gc_pilot: false`; a v6 pilot session in progress still finishes). Sessions started on v6 or
v3 finish on their own set with their own flow. Preview: `/gc/?preview=v7` (this device only, nothing sent).
**Site v7.1 (PI 2026-12-07, before go-live; v7.0 was never live):** the judgment screen reads answer first and asks the two questions
of instrument v3 — ① CDSS 답변 → ② AI 채점 → 질문 1 「AI 채점의 판정과 근거에 동의하십니까?」 → ③ AI 감사 (opens when question 1
is answered) → 질문 2 「AI 감사의 의견에 동의하십니까?」; the physician verdict is the question-1 answer, as in every main set (no
verdict table on the site). The evidence sits under two toggles 「감점 기준」 / 「인용 출처 n」 ("Evidence toggles"). Backend v9.3 stores
these rows in the usual question columns. The combination choice, selection, sample and peers are those of v7.0.

| Part | kind | label | content | judgments per session | time |
|---|---|---|---|---|---|
| A | `audit_check` | Part A | P051 × 4 CDSS (claude, gpt, glm, deepseek), v6 Part A's four Latin-square orders | 12–28 (depends on the choices) | 약 30–60분 |
| B | `audit_check` | Part B | P011 × the same 4 CDSS, v6 Part B's four orders | 12–25 | 약 30–55분 |

- **Manifest** (`cases/sets/v7.json`): patients P011, P051; models claude, deepseek, gpt, glm; `sources.ca` = v6's two CA sources
  (`ca/2026-12-03_E11_{P011,P051}_s7_4models.md` — the screen needs the combinations' prescriptions and answers; the CA set stays v4),
  `sources.gc` = v6's Part documents (`gc/2026-12-04_Part{A,B}_s7_report.md`; no rater-comparison document); `ca` = v6's. `gc`:
  `per_session` 4, `minutes_per_item` 1.8 (v7.0: 1.5 — two questions per judgment since v7.1), `minutes_per_choice` 2.5, `scope`, `verdict_style` `criterion`, `judges` {rater `haiku`,
  audits [`opus`, `terra`]} (the documents' two audit columns), `expert` (`sources` → guideline pop-ups; `complexity` → item metadata
  `complexity` / `tier` only, not used for the selection), `parts[]` {id, kind `audit_check`, label, judges {rater `haiku`, audits
  [`opus`]} = the documents' audit 1 (the audit of v6 Parts A/B), sequences}, `sampling` and `items` ("Selection of set v7").
- **Blinding:** the four answers of a Part are **모델 A, 모델 B, 모델 C, 모델 D** = their position in this session's order
  (`gc.js modelLetter`), never a model name, run id or item id; identities only in the manifest and the backend copy.
- **Time** (`tools/cases_lib/design.py` `audit_check_minutes`): [round5(answers × `minutes_per_choice` + n_min × `minutes_per_item`),
  round5(answers × `minutes_per_choice` + n_max × `minutes_per_item`)]; n_min / n_max = the fewest / most judgments a session can get
  over all choices (`items_range`); round5 = the nearest multiple of 5, half up, at least 5. A: 4 × 2.5 + 12 × 1.8 = 31.6 → 30,
  4 × 2.5 + 28 × 1.8 = 60.4 → 60; B: 31.6 → 30, 4 × 2.5 + 25 × 1.8 = 55 → 55 (v7.0 with 1.5: 30–50 both). The landing, the QR
  pages and `gc/index.html` og:description show 약 30–60분 (Part A) / 약 30–55분 (Part B) (both rates are estimates; the PI may
  change them).
- **`data/design.js`** (gc_set ≠ set): `gc` = {per_session, minutes_per_item, minutes_per_choice, tracks: true, minutes [30, 60],
  parts[{id, kind, pilot: false, label, minutes, items_range, sequences, items}]}, plus `gc_set_id` `v7` and `gc_data_version`.
- **Screen data** (`gc/data/sets/v7/gc_items.js`, `tracks: true`): 8 units keyed by answer (`P051_claude` …), each `{key, out, part,
  kind: "audit_check", patient, model, run, items, concordance_base}`; the items of all three combinations of an answer (118: A 62,
  B 56), each with `combo` and the fields of a v6 main item (`question_text, element, title, criterion, source, target_key, rater {verdict,
  type, quotes, reason, refs}, audits` [one: `{mark, corrected, category, explanation, refs}`], `final, finals, basis, nf`) + `kind`,
  `cell`, `stratum`, `stratum_N`, `stratum_n`, and `peers` on the 27 judgments whose texts cite another judgment ("Judgments a text
  cites (peers)"). No `group`, no `left`, no count per combination. 5 of the 233 guideline references of
  the selected judgments quote words not found verbatim in the element's passages (pop-up as in v6).
- **Backend copy** (`gc/data/sets/v7.json`): `{set_id, data_version, scope, tracks, judges, parts[{id, kind, judges, sequences, minutes,
  items_range, items}], units{key: {key, out, part, kind, patient, model, concordance_base, items[{id, base_id, unit, patient, model,
  combo, question, element, title, target_key, kind, cell, tier, complexity, stratum, stratum_N, stratum_n, rater_verdict,
  audit_mark, audit_category, audit_corrected, final, n_audits}]}}}` — 64,125 characters, below the 95,000 that `gcFetchJson_` keeps in
  CacheService (larger files are fetched on every request).

### Combination choice
Flow: `Part 시작 → [모델 A: 조합 고르기 → 모델 A의 판정들] → [모델 B …] → [모델 C …] → [모델 D …] → 마무리 (END_ITEMS) → 완료`.
The steps are built from the choices (`buildSteps`): every answer has a choice step; its judgment steps exist only once its
combination is chosen (rebuilt after a choice and on resume). Forward navigation never skips an unanswered step.
- **Start screen** (concise since site `gc-v7.0`, PI 2026-12-06: 「설명이 너무 길면 안 됩니다 … 평가자들의 피로도가 최소화」 — no
  reassuring or repeated explanation anywhere): one line 「AI 채점과 AI 감사의 판정이 맞는지 확인해 주세요.」 (`gc.ak.intro.desc`, v7.1;
  v7.0: 「AI 채점에 대한 AI 감사의 의견이 맞는지 확인해 주세요.」);
  card 「어떻게 진행되나요」 (`akIntroHowHTML`) = the two terms with their marks, as legends: 「AI 채점 — 채점 항목마다 판정」 + Met (−1)
  「감점 기준에 해당 (1점 감점)」 / Not met (0) 「감점 기준에 해당하지 않음」; 「AI 감사 — 다른 AI가 그 판정을 다시 확인」 + ✓ 「판정과 근거에
  문제 없음」 / △ 「판정은 맞고 근거에 작은 오류」 / ✗ 「판정이 틀림 — 바로잡은 판정을 제시」 (`gc.ak.intro.*Html`, `gc.ak.legend.*`); no
  to-do line and no notes list (removed 2026-12-06: element titles, blinding, the [환자 정보] button, resume/restart — each is
  self-evident on its screen). Only Parts A and B (no pilot group header, no help line when only one group is visible); card = label,
  약 30–60분 (A) / 약 30–55분 (B), 「가상 환자 P051 · CDSS 모델 4개」 — no number of judgments anywhere (it depends on the choices); under the chosen Part
  「Part A 진행 방법」 = three short steps (`gc.ak.how.1–3Html`): 「모델마다 처방 조합 3개 중 **가장 적합한 하나**를 고릅니다.」 → 「고른
  조합의 판정마다 **AI 채점**과 **AI 감사**에 동의하는지 차례로 답합니다.」 (v7.1; v7.0: 「… ① AI 감사 의견과 ② 충돌 지점을 보고,
  **AI 감사 의견에 동의하는지** 답합니다.」) → 「네 모델을 마치면 마지막 질문 2개로 끝납니다.」, then 「모델 A–D는 Part마다 새로 붙인 이름입니다.」 (`gc.ak.lettersNote`). Step 2 no longer says that most judgments are
  objections (neutral wording: the physician should not expect a share of objections).
- **Choice screen** (one per answer): pill 「모델 A · 1/4」, title 「모델 A의 처방 조합」, lead 「가상 환자 **P051**에게 가장 적합한 조합
  **하나**를 골라 주세요.」 (`gc.ak.leadHtml`; not on a locked choice). First answer: the full patient record (no how-to box — the start
  screen has it) (`assets/clinical.js` layout; a patient seen in the previous Part gets the v6 note); later
  answers: the key summary with 「전체 환자 기록 펼치기」. Three cards 「조합 1」–「조합 3」 in the CDSS's order, each with drug chips
  (drug + 신규 / 유지 / 중단 / 증량 / 감량) and 「처방 자세히」 (per drug: 약물(계열), 용량, 복용법, 결정, 조절 계획, 급여 · 월 비용, from the
  CA output's prescription). **No combination name** (it holds the CDSS's own rank words such as "1순위", which would anchor the
  choice), no number of judgments, no AI verdict.
- **Choosing:** tapping a card selects it (`aria-pressed`, radio semantics, keyboard); the primary button stays disabled until one is
  picked, then reads 「조합 k로 시작 →」 over the note 「시작하면 조합을 바꿀 수 없습니다.」. Heading over the cards 「처방 조합 3개」
  (`gc.ak.cardsTitle`, the same before and after the lock; no help line under it). Pressing it **locks** the choice
  (no dialog): `S.choices[<answer key>] = {combo, chosen_at (ISO), choice_ms (active ms on the choice screen until the lock),
  details_opened [combinations whose 「처방 자세히」 was opened], changes (pick changes before the lock)}`; the steps are rebuilt and a
  `gc_progress` carrying the choices is queued in the outbox at once (sessions that send). Back on a locked choice screen (이전 from
  the answer's first judgment): no request to choose — no lead, the same heading 「처방 조합 3개」, dock kicker 「모델 A · 조합
  k」 (`gc.ak.kickerChosen`) —; the chosen card tagged 「고른 조합」, the others muted (grey background and dashed border only; the text
  keeps its contrast and 「처방 자세히」 still opens) and not selectable, note 「이 모델은 조합 k로 확인하고 있습니다.」, button 「계속 →」.
  The top bar keeps 「모델 B · 2/4 · 조합 고르기」 there.
- **Counts** (`sessItems`, `counts`, `totalItems`, `itemsDone`): only the chosen combination's items of each answer; an answer
  without a choice contributes nothing. Top bar 「모델 B · 2/4 · 조합 고르기」 / 「모델 B · 2/4 · 판정 3/5」 (decision D3: the model's
  letter, as on the screen, then its position u/4; k of n inside this answer; n is known only after the choice; `gc.ak.topModel` +
  `.tp-unit`). Below 460 px the top bar hides the brand mark during an evaluation (`.topbar.in-case .brand`) and the progress label
  takes the free width, so it never runs under the mark (it did at 360–390 px on the choice screen before 2026-12-06; e2e checks the
  boxes on every screen); an English page below 460 px hides the position as before (`Model B · Verdict 3/5`; en choice label
  「Pick a regimen」). No
  count per combination anywhere. `itemsDone` (the restart question's 「판정 n건 완료」, `gc_progress.items_done`) counts confirmed
  judgments only — complete and committed with [다음] / [이전] (`sent_sig`); an answer picked on the screen but not confirmed is not
  counted (a restart would not keep it).
- **Final screen:** END_ITEMS; recap grouped by answer (「모델 A · 조합 2」), one row per judgment (number, element, title — no audit
  mark (v7.1) —, 「AI 채점」 동의 / 비동의 (질문 1) and 「AI 감사」 동의 / 비동의 (질문 2) (v7.0: one 동의 / 비동의), 「선생님 판정」 =
  the question-1 verdict, 수정) linking back to it. Stats on the final and done screens (v7.1): 「AI 채점 동의 · 비동의」 (질문 1), then
  「AI 감사 동의 · 비동의」 (질문 2) — the 2×2 layout of a single-audit main set. Done screen and the continuation into the other Part as
  before (the other Part has the other patient).
- **Analysis:** the choice is itself a physician judgment (the regimen most appropriate for this patient): sheet `GC_Choices`,
  GC_Summary [7-1]; `CdssFirst` = the CDSS's first-listed combination was chosen (1/3 expected if the choice were random).

### Judgment screen (site v7.1: answer first, two questions)
PI 2026-12-07 (「해당 조합이 뭔지 … 질문은 뭐고 답변은 뭔지 … AI 채점은 어떻게 … AI 감사는 어떻게 … 바로 선택」 + 「AI Rater의 평가에
동의하는지, AI 감사의 평가에 동의하는지」; answers 「두 질문」, 「AI 채점에 답하면 감사 열림」). v7.0's audit-first screen (① AI 감사 의견
→ ② 충돌 지점 → one question) was never live and is gone; its verdict rule is kept below only for the backend. Pills 「모델 A · 조합 2」,
「P051 · Q3.4」, 「판정 3/5」 (screen-reader h1 「모델 A · 조합 2 · 판정 3/5 · Q3.4-06」). Reading order = instrument v3 of the main sets
(`renderAkItemMain`):
1. **① CDSS 답변** (`akAnswerStepHTML`): 「조합 2 처방」 + the regimen's drug chips → 「문항 3.4 · <question label>」 + the question text
   (an exam field-name suffix such as 「(next_visit 답변에 포함)」 is dropped, `questionText`) → 「답변」 = that combination's answer to
   that question with the AI Rater's quotes (its quotes + the quotes of its answer references) marked yellow and, once the audit is
   open, the audit's answer quotes green dotted; other questions of the same combination that hold one of these quotes below it
   (「AI 채점이 인용한 다른 답」 / 「AI 채점·감사가 인용한 다른 답」); legend; 「전체 답변 보기」.
2. **② AI 채점** (`akRaterStepHTML`): verdict badge → 「채점 항목」 「Q3.4-06 · title」 → 감점 유형 (Met (−1) only) → 판정 사유
   (screenTerms; the peer markers of `by: 'rater'`; no evidence chip) → 「① 답변에 표시되지 않은 인용」 when an answer quote cannot be
   marked in ① (in order: a phrase of this combination's prescription table 「조합 {c} 처방 표의 문구」; another combination's answer
   「조합 {c}의 답 {q}에 있는 문장 · …」; another combination's prescription table; a reference labelled 처방; else 「답변 원문에서 그대로
   찾을 수 없음」. A table phrase = a run of text the table renders (drug, class, 'drug (class)', dose, frequency, 'dose · frequency',
   titration, alternatives; each '…' piece ≥ 4 characters inside one drug's cells) — never cells stitched together: 「metformin 서방형
   1000mg 1일 1회」 (P011_gpt|C1|Q3.6-03, Q4.3-03) stays 「찾을 수 없음」, the fact the audit's 인용 불일치 objection states) → toggles
   「감점 기준」 「인용 출처 n」 ("Evidence toggles").
3. **질문 1 · AI 채점의 판정과 근거에 동의하십니까?** = question 1 of instrument v3 (동의 / 비동의 → 올바른 판정 incl. 「그대로」 +
   `RATER_REASONS` chips, 기타 → text); sub-line 「② 의 판정 {vd}과 근거를 함께 봐 주세요.」 (`gc.q1.subAkHtml`).
4. **③ AI 감사** (`akAuditStepHTML`), locked 「질문 1에 답하시면 AI 감사 의견이 열립니다.」 until question 1 is complete; opening it
   is v3's `revealAudit` (`pre_audit_*` snapshot, `reveal_ms`) and redraws ② 's two panels with the audit's marks (`akRefresh`): mark
   chip → one line (✗ 「AI 채점 ~~Met (−1)~~ → AI 감사 **Not met (0)**」; △ 「판정 **Met (−1)**은 그대로 두고, AI 채점의 근거(사유·인용)에
   작은 오류가 있다고 봅니다.」; ✓ 「AI 채점의 판정 **Not met (0)**과 근거에 문제가 없다고 봅니다.」) → 「유형: <category>」 → the opinion
   (screenTerms; the peer markers of `by: 'audit'`) → 「① 답변에 표시되지 않은 인용」 without the quotes ② 's list already shows (same
   quote after whitespace / quote-mark normalisation; PI 「겹치면 없앰」) → toggle 「인용 출처 n」.
5. **질문 2 · AI 감사의 의견에 동의하십니까?** = question 2 of v3: 동의 / 비동의 → the reasons of `GC_CONFIG.AUDIT_REASONS[kind]`
   (PI-approved labels and codes, several allowed; 기타 → text). Complete = questions 1 and 2 complete (as v3); 다음 is enabled only then.
   v3's consistency note applies. Buttons 이전 / 다음 (「다음 모델 →」 at an answer's last judgment, 「마무리 →」 at the last answer's
   last judgment). No restart or leave control on these screens.

screenTerms apply to every reason and opinion: besides the v4/v6 field names, the quote field `where` (followed by a Korean particle)
shows as 「출처 표시」; the e2e/test `FIELD_RE` fail on `where` + particle and `next_visit`.

**Physician verdict** = the question-1 answer (`physVerdict`, as in every main set: 동의 or 「그대로」 → the AI Rater's verdict, 비동의 →
the chosen verdict); `agree` = physician verdict = `ai_final`. The site has no verdict table (`akDerive` removed; `tools/test_gc.js`).

### Evidence toggles (v7.1)
PI 2026-12-07: 「"감점 기준" "인용 출처" 이렇게 버튼 2개만 … 토글링 … 여러 개가 있다 그러면 알려 주세요 … 토글을 열었을 때도 …
더 열어보기 … 가이드라인 원문에다가 인용 부분 표시 … 정보가 중복되지 않도록 하이라이트」; the PI's choices: ② [감점 기준] [인용 출처 n],
③ [인용 출처 n]; no evidence chip at the end of a sentence (the peer markers stay); an answer quote marked in ① is not repeated. Code:
the "판정 화면의 근거" block of `gc/gc.js` (`akCiteList`, `akSharedQs`, `akCritBodyHTML`, `akCiteRBodyHTML`, `akEntryHTML`, `akToggle`,
`akGo`, `akRefresh`); CSS `.gc-ak-tgl`, `.gc-ak-pnl`, `.gc-ak-ent`.
- **Where each reference goes** (AI Rater = `rater.quotes` + `rater.refs`, AI audit = the audit's `refs`; yellow = AI 채점, green
  dotted = AI 감사, as in ①):
  - a CDSS-answer quote → its place in ① (the ones ① cannot show: 「① 답변에 표시되지 않은 인용」 in that step);
  - this element's 감점 기준 (reference label 「채점 항목 감점 기준」 / 「채점 항목 <this id> 감점 기준」) and the clause numbers
    「(가)」 「(1)」 「①」 a reason or opinion names → marks inside ② 「감점 기준」 (a number right after another element's id belongs to
    that element; a number that heads more than one clause of the criterion is not marked);
  - a guideline reference or 「채점 항목 [this id] 지침 기준」 → 「인용 출처」: one entry per guideline passage k of the element (`seg`, else the
    passage that holds the quote, `locateSegs`; several quotes of one passage = one entry): source line (short name, 「AI 추정」 when
    the place comes from the AI-proxy map `gc_sources.json`) + the passage with the quotes marked — a passage over 360 characters
    shows the sentences with marks + 「원문 전체」; quotes not found in the passage under 「이 발췌에서 그대로 찾지 못한 인용」; a
    guideline quote found in no passage → its own entry 「가이드라인 원문에서 그대로 찾지 못한 인용」 + 「이 채점 항목의 가이드라인 원문
    전체 (발췌 n개)」. A 지침 기준 quote (the rubric's Korean guideline criterion, a text the screen data does not hold) found in no
    passage → a plain entry: its label (「채점 항목 지침 기준」) + the quote, no 「찾지 못한」 line, no 「원문 전체」, no `data-guide`
    (→ no `opened.source`); 5 in v7, all plain. Never moved into 「감점 기준」, even when its words stand in the criterion: the AI's
    label must stay visible, the audit may object to it (P011_claude|C3|Q5.1-05: the audit says the quote is 감점 기준, not 지침 기준);
  - a patient-record quote, another element's criterion, anything else → an entry with its label and quote (patient: a button
    「환자 기록 보기」 opens the patient drawer); a reference without a quote → its text.
- **No duplicates:** a passage that both ② and ③ cite is shown only in ② 「인용 출처」 (once the audit is open, the audit's quotes are
  marked green in it, legend 「AI 채점 n곳 · AI 감사 n곳」); ③ 「인용 출처」 then starts with the pointer 「② 「인용 출처」에 표시」
  (`data-akgo="r"`), and with 「② 「감점 기준」에 표시」 (`data-akgo="crit"`) when the audit marks the criterion (a quote or a clause
  number, found or not). A pointer opens that ② panel, scrolls to it and focuses it. All 118 judgments checked in a browser sweep: no
  passage in both ② and ③, no evidence chip, no pop-up button inside a panel except 「이 기준의 가이드라인 출처 n곳」.
- **「감점 기준」 panel:** legend (AI 채점 n곳 / AI 감사 n곳 — the audit's only once it is open) → the criterion (with marks: the clauses
  that hold them + 「감점 기준 전체」; without: in full) → 「감점 기준에서 그대로 찾지 못한 인용」 (who + quote) → button 「이 기준의 가이드라인
  출처 n곳」 = the element's sources pop-up (the v6.1 dialog).
- **Toggles:** buttons with `aria-expanded` / `aria-controls`; a panel is a focusable region; n is shown only when ≥ 2 (= the entries of
  the panel, pointers included); ② 's two toggles are exclusive; open state per judgment screen (`ui.ak`, `ui.akMore`; closed on
  another judgment). **The audit's marks never show before question 1 is answered** (① and ② 's panels), so question 1 is answered
  without the audit, as in v3.
- **Tracking:** 「감점 기준」 opened → `opened.criterion`; 「인용 출처」 opened → `opened.cites` + 1 (GC_Raw only) and `opened.source` when the
  panel holds guideline text; 「이 기준의 가이드라인 출처」 → `opened.source` + `opened.refs` (as v6.1); 「환자 기록 보기」 →
  `opened.patient`; peer pop-ups → `opened.refs` + `opened.peers`.

**v7.0 verdict table (never live; backend v9.3 applies it only to a v7.0 payload — one without `rater_agree`):** `gcAcDerive_`; V_r =
the AI Rater's verdict, V_a = the audit-corrected verdict = the AI final of a ✗, ¬V = met ↔ deducted:

| audit kind | 동의 | 비동의 reason → physician verdict |
|---|---|---|
| major (✗ that changes the verdict) | V_a | `wrong_correction` → V_r · `minor_enough` → V_r · `wrong_target` → not_applicable · `wrong_reason` → V_a · `misread` → V_r · `other` → chosen |
| minor (△; a ✗ that keeps the verdict — none in v7) | V_r | `no_problem` → V_r · `needs_change` → ¬V_r · `wrong_reason` → V_r · `other` → chosen |
| ok (✓) | V_r | `missed_verdict` → ¬V_r · `missed_basis` → V_r · `other` → chosen |

`verdict_source` = `agree` (동의) | `reason` (from the reason) | `explicit` (기타; also `needs_change` / `missed_verdict` when V_r is
`not_applicable` — never in this data — then the verdict is asked). `agree` = physician verdict = `ai_final`, as in every set.

### Judgments a text cites (peers)
The physician sees only the chosen combination, but 27 of the 118 judgments have a text that rests on ANOTHER judgment of the same
CDSS answer: 26 audit opinions (25 of them ✗ = `major`, i.e. 25 of the 32 ✗) and one AI Rater reason (P051_deepseek|C1|Q3.8-15, a
✓ judgment). Consistency arguments cite the same rubric element in another combination (「같은 문구의 조합 1은 Rater도 Not met으로
판정했습니다」); double-deduction arguments cite another element of the same combination (「이미 Q3.8-11의 (가)로 감점되었습니다 …」:
Q3.8-15 → Q3.8-11, Q4.2-11 → Q4.2-14, Q3.4-05 → Q3.2-03). The screen opens the cited judgment from a marker, so the claim can be
checked. Display only (orchestrator decision D4, 2026-12-05; the PI may veto it).
- **Cites** (`tools/cases_lib/peers.py` `cites`; the shown audit's `explanation` and the AI Rater's `reason`; rules extended by
  orchestrator decision D4b after the data review, the v7 output unchanged). A combination number k = one digit 1–9 not followed by
  `.` or a digit (「같은 조합 3.1이」 = answer 3.1 of the same combination, not combination 3; 「조합 12」 = none); a combination list =
  k + continuations `·` / `,` / 과 / 와 / 및 + k' (「조합 2·3」, 「조합 1, 3」, 「조합 1과 3은」, 「조합 1, 2 및 3」, 「조합 1과 2와 3」),
  each only when k' is followed by a particle (은 는 의 도 에 을 를 와 과; 이 but not 이상 / 이하 / 이내; 가 but not 가지), a list mark
  (`,` `·` `)`), the end of the text, or a space and a list word (모두 둘 각각 역시 또한 사이 간 중 및 와 과) — a count or a unit after
  k' is not a combination (「조합 1과 2개」, 「조합 1과 2가지」, 「조합 1과 2 mg」, 「조합 1, 2주 뒤」 = 1; data review N1 — on all 5,383
  texts of the Part documents and the v1–v6 archives the cites are the same as before). Element ids `Q3.8-11`. Read left to right,
  at each place the first that fits:
  1. 「조합 <list>의 <elements>」 (spaces optional; elements joined by `·` / `,` / 과 / 와 / 및) → every (combination of the list,
     element): 「조합 2의 Q3.8-11」, 「조합 2·3의 Q3.8-11」, 「조합 1과 3의 Q3.8-11」, 「조합 2의 Q3.8-11·Q3.8-13」;
  2. 「<element>(조합 <list>)」 → (each combination of the list, that element) — no separate cite of the own element there;
  3. 「<element>」 → (the judgment's own combination, that element) — also 「Q3.8-11의 감점 기준」 (the pop-up shows that criterion);
  4. 「조합 <list>」 → (each combination of the list, the judgment's own element) — 「조합 1('…')·조합 3('…')」 = two cites — except
     right before 「의 Q<digit>」 (no element id after all: no cite).
  The judgment itself is never a cite (its own element; its own combination: 「조합 3의 4.1」 in a combination-3 judgment = its own
  answer; in another judgment 「조합 3의 4.1 답에는」 cites combination 3's judgment of the same element — kept, debatable). Order =
  the position in the text (inside one cite: by combination, then the elements' order), de-duplicated by (combination, element)
  keeping the first cite; the audit's cites first, then the Rater's. Cases: `tools/fixtures/gc_peer_cites.json` (53: every
  wording of the review + the count/unit cases 「조합 1과 2개 / 2가지 / 2 mg」, 「조합 1, 2주 뒤」), run against the build (`tools/test_cases.py`), the screen's copy (`gc.js` `peerCites`, `tools/test_gc.js`)
  and the e2e oracle (`tools/e2e_gc_v7.js` `citesOf`, run 'peer-rules'); the screen: runs 'peers' / 'peers-se' / 'peers-desk'
  (together every cited judgment's pop-up, all 32; 'peers-desk' also the dialog by keyboard), 'peers-en', and `be-a-b` checks
  `opened.peers` in the payloads.
- **Field** (screen data only; not in the backend copy → no backend change, no repaste): `peers`, only when non-empty, = `[{by:
  'audit'|'rater', cite (the matched text), combo, element, same_element, question, title, criterion, rater: {verdict, reason,
  quotes}, checked?, ordinal?}]` — the cited judgment from the Part documents (every judgment, selected or not), its AI Rater only
  (never its audits: the physician checks the shown audit, not the cited judgment). v7: 27 judgments, 32 cites (31 in audit opinions,
  1 in a Rater reason; 17 cite the same element in another combination, 15 another element of the same combination); golden list
  `tools/fixtures/gc_v7_peers.json` (`tools/test_cases.py`). Other sets and kinds never get `peers` (under these rules 33 judgments of
  v4–v6 would cite — 37 texts: v4 1, v5 3, v6 29 judgments with 33 texts, counting the AI Rater reasons incl. v6 RC's two Raters and
  every audit opinion; their archives are unchanged).
- **Checked peers** (orchestrator decision D4a, settling review finding D1; `peers.mark_checked`, called by `tracks.py` after the
  items are sorted): a cited judgment that is itself a screen item of the same Part, answer and combination is one the physician
  checks in the same session (one combination per answer is checked, so a peer in another combination never is): `checked: true`
  and `ordinal` = its place among that combination's judgments in display order (`gc.js` `akIdx`: question → element → data order;
  the n of 「판정 n」). v7: 3 — P051_gpt C1, P051_glm C2, P051_deepseek C3: Q3.8-15 → Q3.8-11 = 판정 2, 3, 3 (checked one screen
  earlier). No other peer has `checked` / `ordinal`.
- **Build:** a cite of a judgment the Part documents lack → `[missing-peer]` at the file:line of the citing judgment's row; nothing
  is written. Blinding (`blinding.py`): every string of a peer is scanned like the other item texts and reported at the cited
  judgment's own line (title / criterion → its element line, question → its question line, Rater → its row).
- **Screen** (`gc.js` `peerCites` / `peerAt`, `peerMarkHTML`, `peerDlgHTML`): one marker per peer, class `gc-refmk k-peer`
  (outlined, quieter than the evidence markers, after them in the same row), at the end of the sentence that contains its cite —
  the page reads the displayed text with the build's rules (`peerCites`, a port of `peers.py` `cites`; screenTerms never change
  「조합 k」 or element ids, so every v7 cite is found: `tools/test_gc.js`), else the last sentence; never the word-overlap heuristic.
  In ③ (the AI audit's opinion; ① in v7.0) for `by: 'audit'`, in ② (AI 채점 사유) for `by: 'rater'`. Label: same element 「조합 {k} 판정」, other element 「{element} 판정」 (en 'Regimen {k} verdict' — the English screen calls 조합 'regimen' — / '{element} verdict'); no
  number, no verdict. No hint line under the text (removed 2026-12-06 with the evidence-marker hint: a marker is a button).
  A tap opens the reference dialog (focus, Escape, Tab trap, focus back to the marker): title 「감사 의견이 든 다른 판정」 (rater:
  「AI 채점 사유가 든 다른 판정」), line 「모델 {m} · 조합 {k} · 같은 채점 항목」 / 「… · 다른 채점 항목」 (m = this session's letter of
  the answer) → **채점 항목** 「{element} · {title}」 + 감점 기준 (same element: its first sentence + 「감점 기준 전체 보기」; another
  element: in full) → **AI 채점**: verdict badge + 판정 사유 (screenTerms, plain text, no markers) → **CDSS 답변** 「모델 {m} · 조합 {k} ·
  문항 {q}」 + that combination's drug chips + its answer to that question, the cited judgment's Rater quotes highlighted (quotes
  found in other answers below them, with their question; quotes not found listed as 「답변 원문에서 그대로 찾을 수 없음」) → note
  「이 판정은 검증 대상이 아닙니다. 감사 의견을 확인할 때 참고하세요.」 (rater: 「… AI 채점 사유를 확인할 때 참고하세요.」).
  A **checked** peer: line 「모델 {m} · 조합 {k} · 다른 채점 항목 · 판정 {n}」 (en '… · verdict {n}'); after AI 채점 a block **AI 감사**
  = that judgment's audit mark chip + its one-line summary exactly as its own ③ shows them (✗ 'AI 채점 ~~Not met (0)~~ → AI 감사
  Met (−1)', △, ✓), without the opinion text — v7.1: only once that judgment's audit is open (its question 1 answered), so the
  dialog never shows an audit before the physician has answered question 1 there — and the physician's own answers to it, read live
  from the session (`peerMineHTML`, so a changed answer shows at once): 「선생님 답: AI 채점 동의 · AI 감사 비동의 · 선생님 판정 Met
  (−1)」 (the AI 감사 part only once that audit is open; 「아직 다 답하지 않으셨습니다」 in place of the verdict while that judgment is
  not complete) / 「아직 답하지 않으셨습니다」 (no question-1 answer yet); note 「이 판정은 이 조합의 판정 {n}에서 검증합니다.」 (en 'You check this judgment as verdict {n} of this
  regimen.'). Every reference dialog's body (`#refDlgBody`) is in the Tab order (tabindex 0, role region, labelled by the title;
  focus ring): Tab from the close button reaches it and the arrow keys / PageDown / End scroll it (review finding S2).
- **Payload:** opening one counts as a reference pop-up (`opened.refs` + 1) and in `opened.peers` (pop-ups of cited judgments
  opened; 0 on every audit_check judgment without one). `GC_Raw.Payload` only: backend v9 keeps it without a column (unchanged).

### Payloads (instrument `ak7`)
- Every payload of an audit_check session carries `kind: "audit_check"` and `choices: [{unit, unit_order, combo, chosen_at,
  choice_ms, details_opened, changes}]` (every choice so far, in model order). `instrument_version` =
  `GC_CONFIG.INSTRUMENT_VERSIONS.ak7` = 'GC physician validation v7.1 (per CDSS model: physician picks one of three regimens; per
  judgment of that regimen: CDSS answer, Q1 AI rater, then the AI audit opens, Q2 AI audit; structured reasons; physician verdict =
  Q1)' (backend v9 keeps 300 characters, v8 cut at 120); APP_VERSION `2026-12-07.gc-v7.1` (v7.0: `2026-12-05.gc-v7.0`, instrument
  '… one question — agree with the AI audit?; single structured reason, derived verdict'). **No new action** (backend v8 answers an
  unknown action with 'bad request', which would jam the outbox): a choice travels on the `gc_progress` queued at the lock and on
  every later payload.
- `judgment` (`gc_judgment`, and `judgments[]` of `gc_finish`) = the judgment of instrument v3 (`buildJudgment`) + the tracks fields
  + the audit_check fields:
  ```
  item_id, unit, unit_order (model position 1–4), item_order (screen ordinal in the session), patient, combo, question, element,
  target_key, audit_mark, audit_category, rater_verdict, audit_corrected, ai_final,
  rater_agree, rater_verdict_agree, rater_reasons, rater_reasons_ko, rater_other,                      (question 1)
  audit_agree, audit_kind ('major'|'minor'|'ok'), audit_reasons [codes], audit_reasons_ko, audit_other,  (question 2)
  agree (phys_verdict = ai_final), phys_verdict (= question 1), comment '', pre_audit_rater_agree, pre_audit_phys_verdict,
  consistency_note, answered_at, item_ms, active_ms, ttfd_ms, reveal_ms, audit_ttfd_ms, changes, visits, ui_lang, ui_langs,
  ui_lang_mixed, n_audits 1, stratum (= the cell id), stratum_N, stratum_n, kind 'audit_check', base_id, cell,
  opened {criterion, full_answer, basis, patient, source, refs, peers, cites}
  ```
  `opened.cites` = how often a 「인용 출처」 panel was opened (② and ③ together; `GC_Raw.Payload` only, no column). No
  `verdict_source` (v7.0 sent it with its derived verdict and one reason in `audit_reasons`).
- **Safety net (old backend):** for a payload with `kind: "audit_check"` a POST counts as delivered only if the answer is `ok` **and**
  its `backend` is **v9.3 or later** (`gc.js backendOk`: `/gc-backend-v(\d+)(?:\.(\d+))?/`, major > 9 or 9.≥3; v7.0 accepted any v9).
  The deployed v8 answers without `backend`; v9–v9.2 would drop question 1 and derive the verdict from the audit answer: the payload stays in the outbox (message
  「서버가 아직 이전 버전입니다. 응답은 이 기기에 보관했다가 다시 보냅니다.」) and is re-sent like after any send failure until a v9.3+
  answers (rows an older backend may have written meanwhile are upserted by the same keys); `gc_start` falls back as after a timeout
  (local presentation order, `seq_source: 'local'`, the `gc_start` queued). The same rule covers the restart queue. Other sets and
  kinds are unaffected. Mock: `tools/mock_gas_server.js` `/__gcbackend?v=8` makes `/gc-exec` answer like v8 (no `backend`; audit_check
  payloads answered `{ok: true}` without being stored and listed under `dropped`), `?v=9` restores.

### Selection of set v7
`python3 tools/select_gc_items.py --set v7 --write` → `tools/cases_lib/select_audit_check.py` (rule in its docstring and in
`gc.sampling`; `tools/test_cases.py` re-derives the selection and its properties). Deterministic; every combination of every answer
is selected in advance, because the physician chooses at run time.
- `gc.sampling` = {`seed` 't2d-eval v7 GC 2026-12-05', `phases` [3, 4, 5], `eligible` `all`, `audit_check` {`objections` 6, `ok`
  {`met-ok` 1, `notmet-ok` 1}} (the PI's numbers; absent = these), `complexity` (metadata only), `tiers` {high 3.5, mid 2.5}, `strata`}.
- **Frame** = one answer × one combination: its judgments in Phases 3–5 of the Part document. The AI audit = the Part's one audit
  (`parts[].judges.audits[0]` = the documents' audit 1).
- **Audit kind** (as `gc.js auditKind`, gas `gcAuditKind_`): major = ✗ that changes the Rater's verdict; minor = △ (and a ✗ that keeps
  the verdict — none in v7); ok = ✓.
- **Cells** (every judgment of a frame in exactly one; met = the report term "Met (−1)" = code `deducted`, as in v6): `major`;
  `minor-content` (△ with an error type other than 인용 불일치 — 사유 부족, 답변 내용 오독, 환자 사실 오류); `minor-quote` (△ 인용
  불일치); `met-ok` (✓, Rater Met (−1)); `notmet-ok` (✓, Rater Not met (0)).
- **Per frame:** up to 6 objections filled in severity order — every `major` (census; if more than 6, the best-ranked), then
  `minor-content`, then `minor-quote` — plus 1 `met-ok` + 1 `notmet-ok` (a ✓ cell with fewer judgments gives its place to the other,
  reported; both empty → none, reported; in v7 every frame has both). Inside a cell the judgments are ranked by
  `sha256("<seed>|<judgment id>")` (hex ascending, the `rank()` of `select_tracks.py`) and taken from the top.
- **Order** of `gc.items[Part]`: answer (the Part's first sequence), combination, then reading order (question numerically, element
  id) = the display order inside a chosen combination. Item = {id `P051_claude|C1|Q3.2-02`, cell, tier, complexity, why}.
- **Result** — judgments per answer × combination (objections + ✓):

  | Part A | C1 | C2 | C3 | | Part B | C1 | C2 | C3 |
  |---|---|---|---|---|---|---|---|---|
  | P051_claude | 7 (5 + 2) | 3 (1 + 2) | 4 (2 + 2) | | P011_claude | 6 (4 + 2) | 3 (1 + 2) | 5 (3 + 2) |
  | P051_gpt | 4 (2 + 2) | 5 (3 + 2) | 2 (0 + 2) | | P011_gpt | 8 (6 + 2) | 4 (2 + 2) | 8 (6 + 2) |
  | P051_glm | 5 (3 + 2) | 8 (6 + 2) | 8 (6 + 2) | | P011_glm | 3 (1 + 2) | 7 (5 + 2) | 3 (1 + 2) |
  | P051_deepseek | 2 (0 + 2) | 6 (4 + 2) | 8 (6 + 2) | | P011_deepseek | 2 (0 + 2) | 4 (2 + 2) | 3 (1 + 2) |

  Part A 62 judgments (a session sees 12–28), Part B 56 (12–25), 118 in all. Selected n of eligible N per cell:

  | cell | Part A | Part B | all | weight N/n |
  |---|---|---|---|---|
  | `major` | 21 of 21 | 11 of 11 | 32 of 32 | 1 |
  | `minor-content` | 3 of 4 | 7 of 7 | 10 of 11 | 1–2 |
  | `minor-quote` | 14 of 31 | 14 of 17 | 28 of 48 | 1–4 |
  | `met-ok` | 12 of 92 | 12 of 82 | 24 of 174 | 1–14 |
  | `notmet-ok` | 12 of 646 | 12 of 515 | 24 of 1,161 | 33–64 |
  | all | 62 of 794 | 56 of 632 | 118 of 1,426 | |

  Frame (Phases 3–5): Rater Met (−1) 213 · Not met (0) 1,213; audit ✓ 1,335 · △ 59 · ✗ 32, every ✗ changes the verdict (Met (−1) →
  Not met (0) 27, Not met (0) → Met (−1) 5) and all 32 are selected. Objections left out because a frame's 6 places were full: Part A
  P051_glm C2 `minor-quote` 4 of 16, P051_glm C3 `minor-content` 1 of 2 and `minor-quote` 0 of 3, P051_deepseek C3 `minor-quote` 1 of 3;
  Part B P011_gpt C1 `minor-quote` 5 of 8. A stratum with n = 0 (P051_glm C3 `minor-quote`, 3 judgments) is represented by no checked
  judgment.
- **Strata and weights:** stratum = answer × combination × cell; `gc.sampling.strata[Part][answer]["C<k>"][cell]` = {N eligible,
  n selected} for all five cells (N = 0 included); every item carries `stratum` (= the cell id), `stratum_N`, `stratum_n`, and the
  backend writes `SampleWeight` = N/n. **What a weighted estimate generalises to:** the Phase 3–5 judgments of the same answer and
  the same audit cell **in the combinations the physicians chose** — not to combinations no physician chose; the choice is not random
  (the combination the physician found most appropriate), so every estimate is conditional on it. ✗ are a census (weight 1); △ fill
  the remaining objection places; ✓ is one judgment per cell, hence the large weights (a missed-verdict rate on ✓ estimates the error
  rate where the audit raised nothing). Wilson CIs in GC_Summary ignore clustering within physicians and the strata — compute reporting
  CIs separately (e.g. a bootstrap over physicians).
- **Checks** (`validate.py`, `tracks.py`; readable Korean errors, nothing written): `[mixed-kinds]` a set with an audit_check Part has a
  Part of another kind · `[combo-groups-with-audit-check]` · `[bad-minutes]` `minutes_per_choice` missing or not positive ·
  `[bad-audit-check-rule]` · `[bad-judge]` an audit_check Part without exactly one audit · `[group-in-audit-check]` · `[bad-left]` ·
  `[bad-cell]` · `[bad-combo]` an item's combination is not one of its answer's · `[cell-mismatch]` the cell differs from the report ·
  `[missing-stratum]` · `[empty-combination]` an answer × combination without items · `[too-many-objections]` (> 6) ·
  `[too-many-ok]` (> 2) · `[stratum-mismatch]` strata n ≠ selected items. A set without audit_check Parts builds exactly as before (the
  v1–v6 archives are byte-identical).

### Backend v9
`GC_BACKEND_VERSION 2026-12-07.gc-backend-v9.3` (= v9 of 2026-12-05 + the summary rules of v9.1 and v9.2, the GC_Raw rule of v9.2 and
the two-question rows of v9.3 below; contains v8; new file `gas/gc/gc_check.gs`; `gas/GcCode.gs` regenerated with the embedded fallback
`GC_ITEMS` = the active set — v7 for v9.3, v8 since v9.4). v9, v9.1 and v9.2 were never pasted, so the PI pastes v8 → v9.3 once. **Needs a repaste before the site switches to
set v7** — otherwise the safety net keeps the answers on the physicians' devices until a backend ≥ v9.3 answers (site v7.1 checks
`backend` ≥ `gc-backend-v9.3`).
- **v9.1 (2026-12-06, decision D5 — summary only, no sheet column or payload change):** (1) a `RestartOf` counts as a *replacement*
  only when the two sessions are the same physician — the same `EvaluatorId`, or, when either has none, the same `EvaluatorCode`
  (`gc_samePhys_`). A session another physician took over on the same device (a new name on the restart start screen → a new
  evaluator id) is not replaced: it keeps its own state in [1] (started / in progress = a drop-out, in the completion denominator)
  and a note counts such sessions; `RestartOf` stays in GC_Sessions as raw data. Replaced sessions are also left out of [1]'s
  「이어서 검증한 세션」 (a restarted second Part is not counted twice). (2) [0] 「기기」 = the number of distinct `DeviceId`s of the
  code's sessions (v9 printed the number of evaluator ids as devices); the line reads 「검증자 ID n개 · 기기 m개」 and 「같은 판정을
  같은 기기에서 / 다른 기기에서 다시 함」 by that count. `tools/test_gc_v9.js` checks both (and fails on v9).
- **v9.2 (2026-12-06, review findings VR1 / LC-2 / LC-4 — no sheet column or payload change):** (1) **GC_Raw keeps a re-sent response
  once:** `doPost` remembers each `msg_id` it handled without an error for 6 hours (CacheService `gcmsg:<msg_id>`, ids matching
  `[A-Za-z0-9-]{8,64}`; `gcSeenMsg_` / `gcNoteMsg_`). The same `msg_id` again — the site re-sends a response until it sees the answer:
  an answer lost on the network, a page closed during the POST, or another tab of the same device taking over the same session — is
  handled as before (every sheet write is an upsert with the same values) but not logged in GC_Raw again. A copy that comes back after
  6 hours, or a request that ended in an error, is logged again (`MsgId` tells them apart). (2) [1] 참여율 counts the sessions
  that were not replaced (as 완료율 next to it; column 「참여율 (대체 제외 시작 ÷ 방문 기기)」); 「세션 시작」 still includes them, and
  the [1] note says so. `tools/test_gc_v9.js` checks both (the v9.2 block).
- **v9.3 (2026-12-07, site v7.1 — no sheet column change):** an audit_check judgment with `rater_agree` (site v7.1) is stored as the
  two-question rows of the main sets (`gcWriteJudgment_`): `RaterAgree`, `RaterVerdictAgree`, `RaterReasons…`, `RaterOther` = question
  1; `AuditAgree`, `AuditReasons…`, `AuditOther` = question 2 (several codes, checked against `GC_REASONS.audit[kind]`);
  `PhysVerdict` = the question-1 answer (the site's `phys_verdict` when it is a verdict, else 동의 → the AI Rater's verdict); `Agree` =
  PhysVerdict = AIFinal (server); `VerdictSource` = `q1` (blank without a verdict); `PreAuditRaterAgree`, `PreAuditPhysVerdict`,
  `AuditRevealSec`, `AuditTTFDSec`, `ConsistencyNote` as v3; `ClientMismatch` notes from `gcAcQ1_` (no `audit_agree`, a differing
  `audit_kind` or `kind`). A row without `rater_agree` (site v7.0, never live) keeps the v9 rule (table `gcAcDerive_`, question-1
  columns blank). `GC_Sessions` `RaterAgreeN` / `RaterDisagreeN` count question 1, `GC_Adjudication` `RaterAgreeN` = physicians who
  agreed with the AI Rater (blank when only v7.0 rows). Summary: [7-2] reasons of question 2 (several per judgment → the shares can sum
  over 1); [7-3] adds 「질문 1 판정 n」 and 「전문의 판정 ≠ AI 채점 판정」 (n, %, CI, weighted) per ✓ cell — the direct estimate of a
  verdict error the audit missed; [7-4] Agree = physician verdict (question 1) vs AI final, adds VerdictSource `q1`, question-1
  agreement (n, %, CI, weighted) and 「감사 후 질문 1 변경」 (the answer at the audit's reveal ≠ the last answer; anchoring check);
  [7-5] adds AuditRevealSec; new **[7-6]** = question-1 disagreement reasons and ConsistencyNote (below); [4] · [4-2]–[4-7] · [4-12]
  leave the audit_check judgments out (the note lists exactly these; [4-8]–[4-11] / [4-13] hold two-audit items only, so none of v7),
  as do the comment ratios of [8] (the question-1 results are in [7-3] / [7-4] / [7-6]). GC_Codebook: Kind, VerdictSource (`q1`), OpenedSource (v7.1: the 「인용 출처」 panel with guideline text or the
  「이 기준의 가이드라인 출처」 pop-up), OpenedCriterion (v7.1: the ② 「감점 기준」 toggle). `tools/test_gc_v9.js` checks it (the
  v9.3 block).
- **`backend`** in every POST answer (`gcJson_`: results, errors, 'busy', the `view` beacon); `doGet` had it already.
- **Kind `audit_check`** (the item's `kind` in the server's set data, else its unit's; fallback the payload's `kind`): judgments →
  `GC_Judgments` (never `GC_Pilot`); the session's `Kind` = `audit_check`. Site v7.1 rows: v9.3 above. **v7.0 rows (v9 rule):**
  `RaterAgree`, `RaterReasons…` blank; `AuditKind` =
  the server's `gcAuditKind_`; `AuditAgree` = `audit_agree`; `AuditReasons` / `AuditReasonCodes` / `AuditOther` from `audit_reasons`,
  checked against `GC_REASONS.audit[kind]` (unknown codes dropped and noted; several known codes are stored but none derives the
  verdict, noted); `PhysVerdict` = the site's
  `phys_verdict` when it is a verdict, else `gcAcDerive_` — a site value that differs from the table is kept and noted in
  `ClientMismatch`, as are a differing `verdict_source`, `audit_kind` or `kind`; `Agree` = PhysVerdict = AIFinal (server);
  `VerdictSource`; stratum columns from the set data (`Stratum` = the cell id — the stratum is UnitKey × Combo × Stratum —, `StratumN`,
  `StratumSampled`, `SampleWeight` = round(N/n, 4)).
- **Columns appended at the right end** (no position moves): `GC_Sessions` `Choices`, `ChoicesN`, `RestartOf` after `Kind` (places
  61–63 of the header list; on the live sheet further right, after the dynamic `Eval_*` / `End_*` columns — look them up by name);
  `GC_Judgments` `Kind` (85), `VerdictSource` (86) — 86 columns (no dynamic columns there). `Choices` = the session's choices in model
  order, e.g. `1:P051_claude=C2 > 2:P051_gpt=C1` (from `GC_Choices`); `ChoicesN` = answers with a choice; `ItemsTotal` of an
  audit_check session = Σ over the chosen answers of that combination's item count in the set data (blank until a choice exists);
  `RestartOf` = `entry.restart_of` (every set); `Kind` of a judgment = `audit_check`, `main` for the other rows of a tracks set, blank
  for v1–v5. `InstrumentVersion` keeps up to 300 characters (v8: 120).
- **New sheet `GC_Choices`** (created by `setup()`; one row per session × answer, upsert `SessionId` + `UnitKey`), 25 columns:
  `ServerUpdatedAt, SessionId, IsTest, EvaluatorName, EvaluatorCode, EvaluatorId, Part, SequenceIndex, SessionOrdinal, UnitOrder,
  UnitKey, PatientId, Model, ChosenCombo, CdssFirst (ChosenCombo = 1), ChosenAt, ChoiceSec, DetailsOpened (e.g. 1;3), PickChanges,
  ItemsInCombo, AppVersion, DataVersion, BackendVersion, UiLang, SetId`. Written from `p.choices` by every action that carries it,
  before the session row: at most 16 entries; when the set data was read exactly, only answers of the session's Part and combinations
  that answer has; an identical choice is not rewritten; an older `ChosenAt` never overwrites a newer one; a blank never erases a
  stored `SequenceIndex`, `SessionOrdinal`, `UnitOrder` or `ItemsInCombo`.
- **Counts:** `GC_Sessions` `AuditAgreeN` / `AuditDisagreeN` count the audit question; `RaterAgreeN` / `RaterDisagreeN` question 1
  (v7.0 rows: 0); `GC_Adjudication` `AuditAgreeN` = physicians who agreed with the audit's opinion, `RaterAgreeN` = with the AI Rater
  (v7.0 rows only: blank).
- **GC_Summary:** [0] adds the line 「AI 감사 확인 Part (세트 v7~) 검증 대상 판정 수 — 세 조합 전체」 (118; third cell → [7-1]–[7-6]);
  [4] · [4-2]–[4-7] · [4-12] leave the audit_check judgments out (another sample; the [4] note lists them), [4-8]–[4-11] / [4-13] take
  two-audit items only (none in v7), and the comment ratios of [8] leave them out too. **Restart in the summary:** [1] does not count a session replaced by 「처음부터 다시 하기」 (= another session's
  `RestartOf`, the same physician — v9.1 above) as started / in progress / in the completion rate's denominator (it is not a
  drop-out); when there is one, a column 「처음부터 다시 하기로 대체된 세션」 is appended at the right end with a note. [2] and every per-physician column read the replacing
  session's answers first (the profile can be corrected on the restart start screen), the replaced session's only where those are blank.
  New block **[7-1]–[7-6]** (built when an audit_check set is read or a choice exists) on the audit_check judgments of non-test,
  non-pilot sessions, the latest answer per physician × judgment; choices: the latest per physician × set × answer; [7-2]–[7-6] keep
  only the judgments of that latest choice (a restart that chose another combination for the same answer drops the first
  combination's judgments from [7-2]–[7-6] — they stay in GC_Judgments, GC_Adjudication and [3]; a note after [7-2] gives 「이번 집계에서
  뺀 판정 n건 (전문의 m명 …)」), so [7-1] and [7-2]–[7-6] describe the same choices:
  - **[7-1] 조합 선택** per Part × answer (+ per model and overall when there is more than one Part): n = choices (the latest per
    physician × answer; an answer's row = its physicians), n and % per combination, the share of combination 1 (the CDSS's
    first-listed) with Wilson CI (1/3 if random; totals treat one physician's several choices as independent — an approximation),
    choice rows of all sessions, median ChoiceSec, physicians (backend v9.4: header 'n (선택)', the column '전문의 n' appended at the
    right end; the totals per set — 'v8 · 전체' — when choices of more than one audit_check set are present; a 「처음부터 다시 하기」
    session's choice wins over the session it replaced (RestartOf chain) whatever the device clocks say).
  - **[7-2] validity of the AI audit's objections:** cell (✗, △ content, △ quote, all objections) × model and overall — judgments,
    physicians, agree n, raw %, Wilson CI, weighted % (N/n), weight sum; then the distribution of the disagreement reasons (v7.1:
    several per judgment, so the shares can sum over 1; denominator = that cell's disagreements; per model).
  - **[7-3] ✓ checks** (all ✓, `met-ok`, `notmet-ok`) × model: agree, `missed_verdict`, `missed_basis`, other — raw with CI and
    weighted; report the CI upper bound of the missed-verdict rate even with 0 events.
  - **[7-4] physician verdict vs AI final** (Agree) and vs the AI Rater, by cell, all objections, all ✓, overall and per model — raw,
    CI, weighted; distribution of the physician verdicts; VerdictSource counts.
  - **[7-5] time:** ItemSec, ActiveSec, TTFDSec (v9.3: + AuditRevealSec) by cell (median, Q1, Q3, min, max); ChoiceSec overall and
    per Part; completed sessions' TotalActiveMin, TotalWallMin and ItemsTotal.
  - **[7-6] question 1 (AI 채점) disagreement** (v9.3): the 5 cells, 이의 전체, ✓ 전체, 전체 × the 4 models + 전체 (40 rows) — judgments,
    physicians, 질문 1 비동의 n and %, then one n + share per `GC_REASONS.rater` code (기타 last; several per judgment, shares over
    the disagreements can sum over 1), then ConsistencyNote `verdict` (질문 2 agreed but the question-1 verdict ≠ AI final) and
    `basis` (✓ but question 1 disagreed), n + share of the judgments. Two-question rows only (v7.0 rows left out), unweighted; the
    기타 text is in GC_Judgments.RaterOther and GC_Adjudication.Comments ([채점 기타]).
  - The notes repeat the population of the weights (above: the chosen combinations only, conditional on a non-random choice) and the
    unadjusted Wilson CIs. GC_Codebook describes every new column, `GC_Choices`, the VerdictSource values and [7-1]–[7-6].
- **Redeploy v8 → v9** (header of `gas/gc/gc_main.gs`): ① paste the whole `gas/GcCode.gs` (replace everything) → save; ② run `setup`
  (last log line 「✅ GC 응답 시트 준비 완료」; it only appends the new columns and creates `GC_Choices`); ③ 배포 → 배포 관리 → ✏️ on the
  deployment in use (the v8 deployment of 2026-12-05 = the URL in `gc/gc-config.js` ENDPOINT); ④ 버전 「새 버전」 → 배포 — **not 새
  배포** (a new deployment gets a new URL that the site does not use); same deployment, same `/exec` URL, no site change; ⑤ open the
  `/exec` URL and check `"backend":"2026-12-07.gc-backend-v9.3"`.
- Tests: `tools/test_gc_v9.js` (run by `tools/test_summary.js`).

## Restart (처음부터 다시)
Every GC set — v7, sessions of the archived sets v3 / v6, preview sessions (site `gc-v7.0`; PI: always resuming is a problem too —
someone who stopped must be able to start again). Code: the "하던 검증" block of `gc/gc.js`; landing `assets/site.js`. Decisions
D1–D9 of the v7 restart review (2026-12-06) are marked where they apply.
- **The question:** at boot a stored session at `eval` or `final` is not opened directly. The page shows 「진행 중인 검증」,
  「하던 검증이 있습니다」 and one line 「{M월 D일}에 시작한 **{Part}** · 판정 {done}/{total} 완료」 (audit_check: 「… · 모델 {letter} ·
  {u}/{n} · 판정 {done}건 완료」, e.g. 「모델 B · 2/4 · 판정 7건 완료」 — D3; never the evaluator's name — the device may be shared;
  {done} = confirmed judgments, `itemsDone`: an answer picked on the screen but not confirmed with [다음] is not counted, since a
  restart would not keep it), then 「이어서 하기」 with where it resumes (마무리 화면부터 / 모델 B 조합 고르기부터 / 모델 B의 판정 2부터 /
  판정 7부터 / 조합 묶음 2부터 / 답변 2부터) and the ghost button 「처음부터 다시 하기」 — no note under it (removed 2026-12-06; nothing of
  a preview is ever sent, and a real session's sent answers stay on the server). **A session of another set than
  the page's** (e.g. a v6 session on the v7 site; `S.set_id` ≠ the active set, or ≠ the preview link's set) gets one more line above
  the buttons (D2, `#resumeChanged`): 「검증 방식이 바뀌었습니다. 이어서 하시면 예전 방식으로 마칩니다.」 (`gc.resume.changed`).
  While the question shows (`askResume`) nothing is saved and no time is counted. The outbox is flushed as at any boot — once: not
  again on `online` or the 30-s timer while the question shows (another tab may be sending the same session, and `online` reaches
  every tab at once); what is delivered is written into the stored session (`persistSent`: out of its outbox, into `sent_ids`; `rev`
  and `writer` unchanged) and into the device's sent ring `gc:state:v2:sent` (the last 500 `msg_id`s of every tab), so a later open, a
  restart or a stopped tab never sends it again, and `flush` never POSTs a payload that is already in the ring (it drops it as sent).
  **Another tab working on the same session does not end the question** (review finding robust-F3): the question page ignores
  same-session saves of other tabs, and a hidden tab does not save on the 1-s timer (it keeps counting time in memory and saves on
  `visibilitychange` / `pagehide`). Only a resume elsewhere (another page chose 「이어서 하기」 or `?resume=1`: the stored
  `metrics.resumes` grew) stops the question page, with the same-session screen 「다른 탭에서 진행 중」 (as before). The choice reads
  the stored state again (below). `done` and `starting`
  sessions are never asked about (`starting` keeps the `settleStarting` rules).
- **이어서 하기** = the former resume: the stored state is read again — removed or another session → this page stops; the same
  session advanced by another tab → this page continues from that state (its outbox merged in, what was sent dropped; its own sends
  in flight finish first) and the other tab stops (multi-tab protection) —; then `metrics.resumes` + 1, `device.last_resume`, the
  current item's `visits` + 1, language noted, saved, rendered, outbox flushed.
- **처음부터 다시 하기:** the stored state is read again (another tab stored another session → this tab becomes stale and nothing is
  removed; extra outbox entries another tab added to this session are merged in, those already sent dropped); `window.confirm`
  「처음부터 다시 하시겠습니까? 진행 상황이 지워집니다.」 (one text, with or without unsent answers — they are kept and sent either way;
  the count `unsentAnswers` was removed 2026-12-06); after the confirm the stored state is checked once more, but only once the storage changes made by other tabs
  while the confirm was open have reached this page (`afterDialog`: at least 300 ms and 150 ms without a `storage` event, at most 2 s —
  right after a confirm Chromium still returns the values from before it, finding robust-F1; meanwhile the `storage` listener stops this
  page if its session was removed or replaced), so a confirm left open while another tab started or replaced a session never deletes
  that session; then `dropSession`: the outbox moves to localStorage
  `gc:state:v2:unsent` (merged, deduplicated by `msg_id`, minus the sent ring; not for preview sessions, which never send),
  `gc:state:v2` is removed, and the device's **restart record** is written (`noteRestart`, below). If the move or the removal fails,
  the session stays (an error toast — the only toast of the restart). The start screen opens prefilled with the old name and profile answers (editable) and the old Part (if
  it is visible in the active set and the link names no Part, or names a Part already done); eligibility and consent are asked again.
  A session of another set than the active one (archived v3 / v6), or a preview link of another set, reloads the page so that the
  active set loads; its start screen then shows 「검증 방식이 바뀌어 처음부터 시작합니다.」 (`#changedNote`, `gc.intro.changed`). **Preview and real are kept apart:** a real session's record prefills only a real start
  screen, a preview session's only a preview one (`restartDraft`).
- **The restart record** (decision D9, replacing the per-tab sessionStorage keys of the first v7 build — KakaoTalk opens every link in
  a new in-app window, so a tab-scoped record was lost): localStorage, one record per kind — `gc:restart:v2` (real sessions) and
  `gc:preview:restart:v2` (preview sessions; a page reads and writes only its own kind) — `{at, of, ev, pf: {name, fields, part,
  set_id, cont?, changed?}}`: `of` = the old session id and `ev` = its `evaluator_id` (both '' for a preview session), `cont` = {set_id,
  linked, done_parts, prev_patients, prev_outs} when it was the second Part of a continuation, `changed` = a new evaluation of the
  new method (D1 / D6 below: no `of`). The latest restart on the device replaces the record. Writers: `noteRestart` (「처음부터 다시
  하기」, `?restart=1` on `eval` / `final`), `noteFresh` (the GC card / `?restart=1` on a finished session, a next-Part draft or a stopped
  continuation start — below: `of` ''; the card then blanks the record, `blankRestartRec`, `pf: {name, blank: true}`), `startNewMethod` (D1), `retireArchived` (D6), `parkForLink` (a finished
  archived session dropped by a `?part=` link, D1). The record is written for the kind of the session it comes from (a real session
  opened on a preview link writes the real record — review finding LC-1). 「새 검증 시작」 (another physician) removes the record of its
  kind, so a leftover record never prefills or links the next physician's session (LC-3). A record older than 7 days is ignored and
  removed.
- **A continuation restarted** (`cont`, same set): the start screen marks the finished Part(s) done (not selectable) and the next
  session continues the first one — `linked_session_id` = the finished Part's session, `session_ordinal` 2, `done_parts`, the patients
  and answers seen before — so its done screen offers no finished Part. Another name typed on that start screen (another physician on
  the device) makes every Part selectable and starts an unlinked session (`syncRestartCont`); the same name again restores the link.
- **The next session** — the first one of that kind started on this device afterwards, in any tab or window (`takeRestartInfo`
  reads the record and removes it at once, so a second tab or a later session never uses it) — gets `entry.restart_of` = `of` (`S.entry`
  is a copy of `ENTRY`, as in CA; not for preview sessions) → `GC_Sessions.RestartOf` (backend v9; before, GC_Raw only), and
  `evaluator_id` = `ev` when the name is the same (whitespace and letter case ignored, as the server's `EvaluatorCode`; another name →
  a new id, while `restart_of` is still recorded — the server counts it as a replacement only for the same physician, backend v9.1).
  A preview session neither uses nor clears the real record; it uses only the preview one. With a changed profile and a new
  evaluator id (another name first, the same name later) the server keeps two physicians and [0] flags the split
  (「전문의 정보(Eval_*)가 서로 다름」) — check [0] and merge by hand if needed.
- **A finished session of another set** (D1; e.g. a v6 session finished on the v7 site, or a preview session of another set — «another
  set» = another set than the one of the session's kind: the active set for a real session, on any link, and the preview link's set
  for a preview session; a REAL v7 session opened on an old `?preview=v6` link is the new method and keeps its continuation, which then
  goes on on the real link — review finding LC-1; the D2 line of the question follows the same rule): its
  done screen offers no Part of its own set; instead a card 「검증 방식이 바뀌었습니다」 (`#methodCard`) — 「마치신 검증은 예전 방식입니다.
  다음 검증은 새 방식으로 처음부터 시작합니다.」 (`gc.done.changedHelp`; shortened 2026-12-06) — with one button per
  visible Part of the page's set, 「Part A 시작하기」 + its time (a preview link of a set that is not active: one button 「새 방식으로
  시작하기」, the Part is chosen on the preview start screen). Pressing one: the stored state is read again (another session → this page
  stops), unsent answers → `gc:state:v2:unsent` (`dropSession`), `gc:state:v2` removed, the record with `of` '' and `ev`, `pf.changed`,
  then `/gc/?part=<id>` (the other parameters kept; `part`, `resume`, `restart`, `reset` dropped, and `preview` too for a real
  session, with `test=1` added for a real test session — a real session's new evaluation or next-Part continuation never starts on a
  preview page, where it would become a preview session that sends nothing; preview pages also ignore a real next-Part draft;
  「처음부터 다시 하기」 of a real session on a preview page stays as decided: the real record waits for the next real link,
  `preview-guard`), after any send in flight
  (`leaveAfterFlush`). The start screen is prefilled with the notice above; eligibility and consent are asked again; the new session
  has the old `evaluator_id` when the name is the same, no `restart_of`, and is not linked (ordinal 1). A finished session of the page's
  own set keeps the continuation offer. 「새 검증 시작」 (another physician) on any done screen: unsent answers are kept, not deleted (D7)
  — confirm 「새 검증을 시작하시겠습니까?」 (`gc.confirm.new`, with or without unsent answers since 2026-12-06), then — after `afterDialog`, the stored state read again (another session → this page stops) —
  they move to the queue and are sent once, after any send in flight; the restart record of its kind is removed (LC-3).
- **An archived continuation draft or a stopped start** (D6; real links only): a next-Part continuation draft (`gc:draft:v2` with
  `linked`) of another set than the active one is never continued — `retireArchived` (at boot) moves its pending answers (the previous
  Part's unsent answers) to `gc:state:v2:unsent` (sent once), removes the draft and writes the record (`pf.changed`, no Part) → the
  active set's start screen with the notice, the link's Part preselected, an unlinked session. If the move fails nothing changes and
  the draft is ignored (`archivedDraft`). An archived `starting` state (the page closed while the order was assigned) first becomes its
  draft (`settleStarting`) and is then handled the same way. A preview link never touches a real draft; drafts of the active set are
  unchanged.
- **Starting a session in a page whose start screen is stale** (another tab stored a session after it was drawn): never overwrites
  it — an unfinished session reloads the page (it then asks), a finished session's unsent answers go to the queue, a preview session on
  a real link goes to `gc:preview:state:v2`; another window's start in progress (`starting`, below) reloads the page into the wait;
  another next-Part draft of the same kind stored meanwhile (it may hold the previous Part's unsent answers) reloads the page into
  that draft's start screen instead of removing it.
- **Real and preview drafts** (review finding N3): `gc:draft:v2` is shared by real next-Part drafts and preview ones (`preview: true`);
  one kind never removes or overwrites the other's. A preview draft written while a real draft holds the slot waits in
  `gc:preview:draft:v2` (the place `separatePreview` uses); a real draft written over a preview one first moves that one there (real
  first; `writeDraftSlot`). A preview page reads its draft from there while the slot holds a real one (`pageDraftAt`). A session start
  removes only the draft of its own kind with the same `linked` (`removeDraftSlot`: a real draft, another tab's draft or an archived
  one stays — before, a preview start removed a real 'Part B 이어서 검증하기' draft with Part A's unsent answers); a stopped start
  becomes a draft of its own kind (`settleStarting` → `writeDraftSlot`); a start screen's draft listener reloads only when its own
  draft (same `linked`) is removed. e2e run `draft-guard`.
- **A start in another window** (review finding RS1; two windows on the same 'Part B 이어서 검증하기' start screen): `startSession`
  stores `starting` at once (before it removes the draft; the tab marks its own start in sessionStorage `gc:starting`). A page that
  opens — or reloads because that draft was removed — while another window's real start (sent to the server, not a preview) is less
  than `START_TIMEOUT_MS` + 5 s (20 s) old does not turn it back into a draft: it shows 「다른 탭(창)에서 검증을 시작하고 있습니다 ·
  잠시 기다려 주세요.」 (`#waitStartCard`, `renderWaitStart`) and reloads when the stored session
  changes (the start finished → the question about it) or when the 20 s have passed (that window closed → `settleStarting` as before).
  This tab's own start stopped by a reload (the marker), a preview start (assigned on the device) and an older start are settled at
  once. Before, the second window's reload settled the first window's start: that window stopped and the server kept a session that
  only started. e2e runs `draft-guard` (preview), `be-start-race` (backend).
- **Links:** `/gc/?resume=1` resumes without asking (no toast since 2026-12-06; a `done` session is shown as it is).
  **Since site `gc-v11.7` (PI 2026-12-22: 「신규 시작하겠습니까? 아니면 이어서 하겠습니까를 항상 … 묻는」 — a physician who tapped the
  card must not lose a validation in progress): `/gc/?restart=1` on a session at `eval` / `final` of the link's kind first shows the
  question 「하던 검증이 있습니다」 (the same card as on plain `/gc/`; nothing is cleared, `CARD_ASK`). 「이어서 하기」 resumes;
  「처음부터 다시 하기」 + the confirm = the result described below (session cleared with `restart_of`, drafts and parked sessions
  retired, blank start screen — `restartNowFresh` → `cardRestartRest`). The landing card shows no 「누르면 처음부터 새로 시작합니다」 hint
  for a session in progress. Everything else below is unchanged (a finished session, a next-Part draft, a stopped start and parked
  sessions are cleared without a question). e2e: `tools/e2e_gc_v11.js --run=card-ask` (preview) / `--run=be-card-ask` (landing page →
  card, real session on the mock).**
  `/gc/?restart=1` (the landing card, the banner's 「처음부터 다시」) starts over without the question and without the confirm, before
  any set is loaded (so also for an archived-set session; after `separatePreview` and `retireArchived`, before `parkForLink`), and
  only a session or draft of the link's kind: `?preview=…&restart=1` never drops a real session (it shows the question about it), and
  on a real link a preview session has already been set aside by `separatePreview`. **PI 2026-12-06** (「이어서 하기를 누르는 게 아니면
  … 새로 누르면 무조건 다 초기화되어서 새로 시작」 — supersedes 'a `done` session is kept'; review finding VR3; and **PI 2026-12-06
  「완전 초기화」** for a finished session too — supersedes fix round 2's 'finished Part kept done, next session linked'): only
  「이어서 하기」 continues; `?restart=1` clears whatever of the link's kind is stored and opens a **blank start screen**:
  - `eval` / `final` → as 「처음부터 다시 하기」 (`noteRestart`: `of`, `ev`; the next session's `restart_of`);
  - `done` (e.g. Part A done → Part B offer), a next-Part continuation draft (`gc:draft:v2` with `linked`), a stopped continuation
    start (`starting`, first made a draft by `settleStarting`; a stopped first session is dropped as before) and, on a real link, every
    parked old-method session (`gc:parked:v2:*`, `retireParked` — finding PK1) → unsent answers (the session's outbox, the draft's
    `pending`, minus the sent ring and the session's `sent_ids`) go to `gc:state:v2:unsent` and are sent once; the session / draft /
    parked state is removed (if the move or the removal fails nothing changes for it); `noteFresh` writes `of` '' (no `restart_of` —
    nothing is replaced) and `ev`;
  - **no toast** in any of these cases (PI 2026-12-06 「보내신 답은 그대로 저장되어 있어요 이런 게 왜 뜨나요?」: the former toasts
    「이전 검증을 지우고 시작 화면부터 다시 합니다.」 / 「보내신 답은 그대로 저장되어 있습니다. 시작 화면부터 새로 시작합니다.」 reassured
    without asking anything of the physician; the blank start screen is the whole answer);
  - a `starting` state another window is starting right now (`startingElsewhere`, younger than `START_WAIT_MS`) is left alone for
    now — nothing is cleared yet (finding W3: settling it would stop that window and leave the server a session that only started):
    the page waits for that start as on any link (「다른 탭(창)에서 검증을 시작하고 있습니다」), and the reload that ends the wait
    carries the card's intent (`RESTART_PENDING` → sessionStorage `gc:restart_once` = `{kind, at}`: the page's kind, read once,
    within 60 s, never on a `?resume=1` link — `?restart=1` itself is already gone from the address), so the page then clears as `?restart=1` does: a start that
    finished → as `eval` (`restart_of` = it; the other window stops), one that stopped or failed → retired (a next-Part start via its
    draft), plus the drafts and parked sessions, and the blank start screen (review of `caac2d8`: before, the wait ended on the
    prefilled 'Part B 이어서' screen with the parked card still shown). If the start ends between `restartFromLink` and `load()`,
    the page reloads with the intent at once;
  - then `blankRestartRec` reduces the record of the link's kind (also one left by an earlier 「처음부터 다시 하기」, D1 or D6) to
    `{of, ev, pf: {name, blank: true}}` (keeping the record's own time, so a card click never extends its 7-days limit):
    `restartDraft` returns an empty draft for a `blank` record — no name, profile or Part
    prefilled, no finished Part marked done, no link to the finished session, no 「검증 방식이 바뀌었습니다」 —; eligibility and consent
    are asked as for anyone. Kept, never shown: `of` (→ `restart_of`, only from an unfinished session) and `ev` + `pf.name` (the
    evaluator id is reused when the same name is typed — `EvaluatorCode` rule; another name gets a new id). So the same physician may
    choose Part A again; GC_Adjudication / GC_Summary use the latest answer per physician × judgment.
  Both parameters are removed from the address (`history.replaceState`; other parameters and
  the hash kept). The app's own reloads (stale-tab takeover, load-fail 「다시 시도」, 「이전 검증 이어서 하기」) set the one-shot
  sessionStorage `gc:resume_once` = that session id, so they never ask (the only restart key left in sessionStorage).
- **Unsent queue** `gc:state:v2:unsent`: `flushUnsent()` sends the payloads one by one, as they are, removes each after success
  (recording it in the sent ring) and stops at the first failure (retried later) — at boot, on `online` and every 30 s while the page
  is visible; never on a preview page, in a stopped (stale) tab or without an ENDPOINT. One tab at a time: a Web Lock
  (`navigator.locks`, name `gc:state:v2:unsent:lock`, `ifAvailable`) — the `online` event reaches every open tab at once —, else a
  localStorage lock of the same name that expires after 45 s. A restart while the outbox of the same session is being sent: that send
  stops after the current request (`flush` checks that the session is still `S`), a request that succeeds removes its copy from the
  queue (`forgetCopies`), and the queue is sent after it (`flushRun`) — every payload is POSTed once. A page that leaves after dropping
  a session (D1, a reload into another set) waits for the send in flight first (`leaveAfterFlush`). The audit_check safety net applies
  to these payloads too. **In-flight markers** (review findings VR1 / LC-2): a payload being POSTed by one tab is marked in localStorage
  `gc:state:v2:inflight` (`{msg_id: {at, tab}}`, an entry older than the POST timeout + 5 s is ignored); another tab that holds a copy of
  it (the question's boot flush, 「이어서 하기」 / 「처음부터 다시 하기」 / the card in a second tab, the queue) waits until the mark is
  gone — sent (sent ring) → dropped, else sent itself — instead of POSTing it a second time. A page closed in the middle of a POST
  cannot clear or finish its mark; its copy is sent again later and backend v9.2 logs it in GC_Raw only once (the sheets upsert).
- **A page whose session was replaced** (another tab, or a page coming back from the back/forward cache, after 「처음부터 다시 하기」,
  `?restart=1` or a new session in another page): before any save, on `pageshow` (persisted) and on `visibilitychange` the page compares
  the stored state with its own session; if it was removed or is another session it stops — 「지난 화면 · 이 기기에 저장된 검증이
  바뀌었습니다」, button 「지금 상태 열기」 (reload with `gc:resume_once`) — and never writes over it (`lostSession` / `becomeStale(true)`);
  the answers it still held unsent go to that session's parked copy, else to the queue (`handOver`, minus the sent ring). A page
  restored from the cache whose session another tab advanced meanwhile hands its unsent answers over and stops (the old same-session
  rule).
- **Parked sessions** (「이전 검증 이어서 하기」 on the start screen): a parked session of another set than the page's is named
  「예전 방식 Part A」, never 「Part A」, so it is not mistaken for the new method's Part A.
- **Focus:** the question's h1 gets the focus once the page is shown (`focusTopShown`: an English page is hidden by i18n.js until
  DOMContentLoaded).
- **Landing** (`assets/site.js`; the active GC set = `data/design.js` `gc_set_id`, else `set_id`): a GC session of the active set at
  `eval` / `final` → 「이어서 하기」 `gc/?resume=1` and 「처음부터 다시」 `gc/?restart=1` (the CA item's markup); a session of an archived set → 「이어서 하기」 plain `gc/` (D8: `/gc/` asks, with the D2 line) and 「처음부터 다시」
  `gc/?restart=1`; an archived next-Part draft or an archived continuation start that stopped → one item 「가이드라인 부합도 검증
  방식이 바뀌었습니다 · 새 검증을 시작할 수 있습니다」, button 「새 검증 시작하기」 → `gc/` (D6; never 「Part B 준비됨」); preview
  sessions and drafts are not listed (they continue only on preview links); with no GC item, a non-empty `gc:state:v2:unsent` →
  「전송되지 않은 가이드라인 부합도 검증 응답이 있습니다」 → `gc/` (opening `/gc/` sends them). **The GC card** (가이드라인 부합도 검증)
  **links to `gc/?restart=1`** (PI 2026-12-06, as the CA card: 「이어서 하기를 누르는 게 아니면 … 새로 누르면 무조건 처음부터」):
  a click always starts over on a **blank start screen** (PI 「완전 초기화」, `?restart=1` above) — an unfinished session of any set
  (`eval` / `final`, not a preview), a finished session (`done`, e.g. Part A done → Part B offer), a continuation draft, a stopped
  continuation start and a parked old-method session are cleared without a question or a confirm (unsent answers go to
  `gc:state:v2:unsent` and are sent; `restart_of` only from an unfinished session; nothing prefilled, no Part marked done, no link;
  eligibility + consent again). While a real GC session at `eval` / `final` / `done`, a stopped continuation start, a real next-Part
  draft or a parked session is saved the card says 「누르면 처음부터 새로 시작합니다」 (`#pcGcRestart`, as `#pcCaRestart`;
  `gcCardRestarts`; never for preview sessions or for unsent answers alone). The CA card is unchanged (it keeps a finished CA session
  for the other Type). Only the banner's 「이어서 하기」 continues. Plain `/gc/` (KakaoTalk links, the GC QR
  `gc/?src=qr`, reloads) still asks. e2e: `tools/e2e_gc_v7.js --backend` run `be-card` (unfinished and finished sessions),
  preview runs `card-new` (done, draft) and `a-b-iphone` (both Parts done); `tools/test_site.js`.
- **Ghost taps** (review finding VR2): a tap on 「이어서 하기」 or 「Part B 이어서 검증하기」 changes the screen at once; for 450 ms
  (`NAV_LOCK_MS`) a tap inside that button's area (± 12 px) is ignored (`guardGhostTap`, a capture-phase listener on `document`), so
  the second tap of a double tap never opens an evidence pop-up (`opened.refs`), answers, picks or starts Part B. Keyboard
  activation (`detail` 0) is never held back. e2e run `ghost-tap`.
- No restart or leave control on judgment screens. Multi-tab protection (apart from the question page above), parking, preview
  separation, `settleStarting` (apart from D6), the load-fail retry, continuation drafts of the active set, language pinning and
  blinding are unchanged.
- **Analysis:** answers already sent stay on the server; a physician who restarts and answers a judgment again counts once — the latest
  answer per physician × judgment (GC_Adjudication, GC_Summary); the two sessions are linked by `RestartOf` (and share `EvaluatorId`
  when the name was the same). Backend v9.1+ counts a `RestartOf` as a replacement in [1] only for the same physician ("Backend v9");
  a session cleared by the card after it was finished has no `RestartOf` (it is not replaced: its answers count as they are); after the
  card the same physician may take a Part again (no link) — the latest answer per physician × judgment counts.
- **Tests:** `tools/e2e_gc_v7.js` runs `restart`, `tabs`, `bfcache`, `cont-restart`, `card-new` (VR3), `ghost-tap` (VR2),
  `preview-guard`, `live-v6`, `unpark`, `live-done` (D1, D7), `live-draft` (D6 on states written by the live site), `restart-info` (D9),
  `tabs-race` (a late confirm or a stale start screen in a second tab never deletes or overwrites another tab's
  session), `lc1`, `draft-guard` (N3, RS1) and, with `--backend`, `be-restart`, `be-card` (the landing GC card starts over; 「이어서 하기」 continues), `be-inflight`, `be-askflush` (the
  question's boot flush is recorded, never re-sent), `be-live-v6`, `be-live-inflight`, `be-start-race` (RS1); `tools/test_gc.js` `dropSession`; `tools/test_site.js` the landing items (D6, D8, preview) and the card's hint;
  `tools/test_gc_v9.js` the v9.1 and v9.2 rules.

## Tracks — set v6 (site `gc-v6.0`–`gc-v6.1`, backend `2026-12-04.gc-backend-v8`)
**Live since 2026-12-05** (`cases/active.json` `gc_set` was `v6`, set frozen); **superseded by set v7** (above) when v7 goes live —
sessions started on v6 finish on v6 with this flow, or restart on v7 ("Restart (처음부터 다시)"). Backend v8 runs as a new Apps Script deployment of the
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
| a start that never finished — continuation (`linked_session_id`) | any (`?part=` = another Part of the active set: parked first, as below) | back to its continuation draft (`gc:draft:v2`: evaluator, consent, `done_parts`, the previous Part's unsent answers as `pending`) on its own set; [시작] sends them with the new session (before `gc-v6.1` the state was removed with those answers). Of an archived set, on a real link (site `gc-v7.0`, decision D6): that draft is then retired as in the last row |
| session of the active set | any | resumes (the link's `?part=` is ignored) |
| session of an archived set (e.g. v3) | `/gc/` (no part) or `?part=` = its own Part | resumes on its own set (unchanged) |
| unfinished session of an archived set | `?part=` = another visible Part of the active set | its unsent answers are first copied to `gc:state:v2:unsent` (sent once at boot by `flushUnsent`; site `gc-v8.0`, v8 go-live review T1 — before, nothing sent a parked session's outbox until it was unparked), then moved byte-for-byte to `gc:parked:v2:<session_id>`; the link's Part starts; the start screen shows 「이전 검증 이어서 하기」 (unparked, `flush` skips what the queue delivered — the device's sent ring; unparked before the queue could deliver, e.g. while the deployed backend is older than v9.3, both copies are retried and one answer may be POSTed more than once — backend v9.2+ logs a msg_id once in GC_Raw within 6 h and upserts the sheets, so no data changes) |
| finished session of an archived set (with or without unsent answers) | `?part=` = another visible Part of the active set | its unsent answers → `gc:state:v2:unsent`, the session dropped (site `gc-v8.0`: before, a finished session with unsent answers was parked and offered as 「이전 검증 이어서 하기」); the link's Part starts, its start screen prefilled with the 'method changed' notice (site `gc-v7.0`, decision D1: restart record with `pf.changed`, no `restart_of`). If the copy to the queue fails, nothing changes |
| no session, only an archived set's continuation draft (`gc:draft:v2`, `linked`) | any link without `?preview=` (site `gc-v7.0`, decision D6; before: a `?part=` link removed it, a plain link continued it on the archived set) | `retireArchived`: its `pending` answers → `gc:state:v2:unsent` (sent once), draft removed, restart record (`pf.changed`) → the active set's start screen prefilled with 「가이드라인 부합도 검증 방식이 바뀌었습니다 …」, unlinked; if the move fails the draft stays and is ignored |

「이전 검증 이어서 하기」 (start screen only, no session in progress; the evaluator's name is not shown; a session of another set than the page's is
named 「예전 방식 Part A」, site `gc-v7.0`) writes the parked state back to
`gc:state:v2` and reopens `/gc/` without `part`, so the archived session resumes on its own set and sends anything still unsent.
The session started from the link carries `entry.parked_of` = the parked session id (GC_Raw payload only; no sheet column).
If another tab stored a session on this browser after the start screen was drawn, 「이전 검증 이어서 하기」 parks that session first (a
preview session goes to `gc:preview:state:v2`) instead of overwriting it (site `gc-v6.1`). `tools/e2e_gc_tracks.js` run `starting`
checks the two stopped-start rows, parking a stopped continuation and this swap. A real start of the active set that another window began less than 20 s ago is
waited for, not settled (site `gc-v7.0`, review finding RS1 — 'A start in another window' under "Restart").
`?preview=` links never park. Checked end to end with states written by the 12-02 site (`gc-v3.0.1`) and by origin/main;
`tools/e2e_gc_v8.js` runs `be-go-park` / `be-go-park-done` check the two archived-set rows with v7 states the live code left unsent.

**Preview sessions continue only on preview links (site `gc-v6.1`).** Before, a session started from `/gc/?preview=<set>` (stored in
`gc:state:v2` with `preview: true`, never sent) was resumed by any later link on that browser, so an evaluator who had looked at a
preview and then opened the real link would have answered inside the preview session and nothing would have reached the server.
Now `separatePreview()` runs first in `ensureSet` (before `parkForLink` and `savedSetId`): on a link without `?preview=` it moves a
stored preview session to `gc:preview:state:v2` and a preview continuation draft (`gc:draft:v2` with `linked` and `preview: true`,
written by `restart(nextPart)` of a preview session) to `gc:preview:draft:v2`, byte-for-byte; the real start screen opens and nothing
of the preview is parked, loaded or sent. A `?preview=` link with no stored session or draft moves them back (the session first) and
continues where it was. While a real next-Part draft holds `gc:draft:v2`, a preview draft stays in `gc:preview:draft:v2` and
the preview page reads and removes it there (site `gc-v7.0`, review finding N3 — 'Real and preview drafts' under "Restart"). A real session still resumes, and sends, on a preview link (unchanged). `?reset=1` also clears the two
`gc:preview:*` keys. `tools/e2e_gc_tracks.js` run `previewsep` checks both directions, the draft and the reset.

**An archived set's files cannot be loaded (site `gc-v6.1`).** A stored session (or continuation draft) of another set needs that
set's files (`gc/data/sets/<id>/gc_items.js`, `data/sets/<id>/cases.js`, `design.js` — `design.js` included: before `gc-v6.1` a
failed `design.js` fell back silently to `GC_CONFIG.PARTS`, set v1's Parts, which offered a v3 respondent a nonexistent Part B; that
fallback is kept only for set v1, and the active set uses it only when those Parts fit the loaded data). If they fail to load (network), `ensureSet`
tries twice more (after 0.7 s and 1.4 s, with a fresh `?r=` address) and then shows 「자료를 불러오지 못했습니다」 · 「인터넷 연결을 확인한 뒤 다시 시도해 주세요.」 with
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
  `false` since 2026-12-05 (PI: humans do only the main evaluation; set v7 has no pilot Parts).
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
| `gc/gc-config.js` | `window.GC_CONFIG` (ENDPOINT, STUDY_ID `T2D-GC-2026`, APP_VERSION `2026-12-07.gc-v8.0`, INSTRUMENT_VERSIONS (`1`, `2`, `2o` by number of audits — `2o` = two audits in counterbalanced order —, `main6`, `rc6`, `ac6` by Part kind of set v6, `ak7` = audit_check of set v7, `ak8` = audit_check with screen `ak8` (set v8~); each ≤ 300 characters), PARTS, PROFILE_FIELDS, VERDICTS, VERDICT_STYLES, RATER_REASONS, AUDIT_REASONS, PREF_REASONS, END_ITEMS …) |
| `gc/data/gc_items.js` | `window.GC_DATA` of the active case set, generated by `tools/build_cases.py` from `cases/sources/gc/*.md` (archives `gc/data/sets/<id>/gc_items.js`) |
| `gc/data/sets/<id>.json` | the backend copy of a set (compact items + `concordance_base` + `parts`), fetched by the GC Apps Script; `gc/data/sets/index.json` = `{active, sets}` |
| `../data/design.js` | `window.T2D_DESIGN` — `gc.parts[{id, label, sequences, items, minutes}]` of the active set (tracks sets add `kind`, `pilot`; audit_check Parts `items_range`, and `gc.minutes_per_choice`) (fallback: `GC_CONFIG.PARTS`) |
| `../data/cases.js` | `window.T2D_DATA` (patients + CDSS outputs, shared with CA) — answers/prescriptions shown for context |
| `gas/gc/*.gs` | GC backend (actions, `GC_*` sheets, `buildGcSummary`, entry points; `gc_pilot.gs` pilot Parts, `gc_check.gs` audit_check Parts) → `gas/GcCode.gs` via `tools/build_gas.py` |
| `tools/select_gc_items.py` | seeded stratified selection of the judgments (set v4~; `--write` fills `gc.items` + `gc.sampling.strata` of the manifest; tracks sets v6 → `tools/cases_lib/select_tracks.py`, audit_check sets v7~ → `tools/cases_lib/select_audit_check.py`) |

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
Added later: `kind` on every payload of a tracks set ("Tracks — set v6"), `choices[]` on every audit_check payload ("Set v7 — audit
check"), `entry.parked_of` ("Sessions of an archived set") and `entry.restart_of` ("Restart (처음부터 다시)").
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
Audit display order, Tracks — set v6: `GC_Sessions.Kind`, sheets `GC_Pilot` / `GC_PilotSummary`; Backend v9: `GC_Sessions.Choices`,
`ChoicesN`, `RestartOf`, `GC_Judgments.Kind`, `VerdictSource`, sheet `GC_Choices`; Backend v9.4: `GC_Sessions.ItemsSwitched`). The GC_Codebook sheet describes every column.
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
- **GC_Raw**: `ReceivedAt, Action, SessionId, MsgId, IsTest, Payload, ElapsedMs, Error`. One row per received request; since backend
  v9.2 a request whose `msg_id` was already handled without an error in the last 6 hours (a re-sent copy) is not logged again.
  `Payload` = the request as received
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
  physician-adjudicated), time per item (median, IQR), END_ITEMS distribution. Audit_check judgments (set v7): [7-1]–[7-6] ("Backend
  v9"); they are left out of [4] · [4-2]–[4-7] · [4-12] (and [4-8]–[4-11] / [4-13], two-audit items only) and of the comment ratios
  in [8]. Sessions replaced by 「처음부터
  다시 하기」 are not drop-outs in [1] ("Backend v9").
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

## Final decision — set v13 (PI 2026-12-30; page `/gc/final/`, app `gc-final-v2.3`, backend v10.5)

PI: 12 patients = 12 Parts; the evaluator just picks a patient, first sees all of that patient's material, then gives the final decision
on what the AI raters scored. Own page and code: `/gc/` (`gc.js`, set v11) is not changed.

PI 2026-12-30: 「그냥 주요 불일치 사례들만 … 1번 rater / 2번 rater중에 어느쪽 의견을 따르는지를 … 바로 고를수있게 … 선정이유를 밑에 … 카테고리화 …
거기에 없는것들은 그냥 직접 free response로」. **Set v12** (open for some hours on 2026-12-30: 154 items = 101 major + 53 selected minors; the
physician chose 감점 / 감점 없음, and for minors whose basis is right) ended without a real answer; its rules are in this file's git history.

- **Status: open since 2026-12-30 (KST)** (`T2D_FEATURES.gc_final` = `true`). Once a real answer is stored, the data, item ids and Types are
  fixed: never rebuild `gc/final/data/**` with other items. With the flag `false` the page is shut except `?preview=1` (sends nothing, own
  storage key) and `?test=1` (IsTest).
  `/gc/?preview=v13` (or `v12`) opens the preview.
- **Data:** `python3 tools/build_gc_final.py <source dir>` → `gc/final/data/index.json` + `<P>.json`. The source documents name the CDSS
  models and are **not in the repository**; neither is the letter → model table (`--mapping OUT.csv`, study team only). The documents hold
  418 disagreements = 101 major (the two verdicts differ) + 317 minor (same verdict, other basis). **Judged: the 101 major ones, all of them.**
  Of these 55 = first 감점 / second 감점 없음, 46 the opposite. The 101 items are the same as in v12, word for word. The build refuses unknown
  lines, two equal verdicts, a model name or an internal note in any text.
  모델 A–D are drawn anew per patient (seeded). Korean above English for guideline quotes; 122 quotes that the v9–v11 files lack are in
  `cases/expert/gc_translations_final.json` (one AI translator, numbers checked by script: the study team should spot-check them).
- **The 317 minors are not judged:** both raters give the same verdict, so the score is the same whichever basis is right; they keep that verdict.
  Reports must say so: "both AIs agree" is not a physician's verdict, and an error both share stays unseen.
- **Types A–D** (PI 2026-12-30 「type 4개정도로 … 하나당 환자 3명씩」; `TYPES` in the build, `types` in `index.json`): A P029 + P004 + P010 (25 items) ·
  B P006 + P194 + P051 (25) · C P196 + P020 + P027 (25) · D P014 + P054 + P011 (26). A most even grouping: of all 15,400 ways to put 12 patients into
  four groups of three, six have the smallest range (1) and sum of squares; of these, the one with the most even number of "first rater 감점"
  items (13 · 14 · 13 · 15). The build prints this check. One evaluator takes one Type; four evaluators cover all 101 items once. That is one
  physician per item: no inter-rater agreement (needs ≥ 2 evaluators per Type), and evaluator and patients are confounded.
- **Order inside a patient** (PI 「제일 적은 불일치부터 많은 불일치 순서」; `in_order`): one medication combination (CDSS answer × combination) after
  another, from the fewest judged disagreements to the most; equal numbers: Step 1 first, then letter and number;
  inside a combination in question order. The same for every evaluator, so position and number of disagreements go together.
- **Screens:** start (eligibility, consent, name, profile: the same as `/gc/`; Type, preselected by `?type=A`) → the Type's three patients
  (fewer items first) → material (record, 4 CDSS answers with
  Step 1 and 3 regimens each) → one screen per disagreement ('모델 B · 조합 3 판정 2/2' = position inside the combination): ① answer (yellow = First AI's quotes,
  green underline = Second AI's; 「전체 답변」 marks them in every question of the combination) ② criterion = the clauses either AI applied + every
  exemption (①…) a reason argues about, the rest behind 「채점 기준 전체」 ③ the two AI ratings ④ final decision → list. The verdicts are not
  put above ①: the physician reads the answer and the criterion first. No time shown. A stored session opened in a new tab is asked about once
  (이어서 하기 / 처음부터 다시 하기; `?resume=1` does not ask, `?restart=1` always asks). Address `#P004`, `#P004/3`;
  a judgment can be opened only when all before it are answered.
- **Other Types** (site v2.3, PI 2026-12-30 「Type A 평가가 다 끝난이후에 그다음에 추가평가할지 물어보고」): while a Type is in progress the list shows only its
  three patients. Finishing the Type's last patient asks once (`askMore`) 「Type A를 모두 마쳤습니다 — 다른 Type도 평가하시겠습니까?」 마치기 / 추가로 평가하기 → the other
  Types in the same pop-up. Later the list of the finished Type has the button 「추가로 평가하기」. The next Type goes on in the same session. All four finished: a
  notice, no question, the others listed for a look back. A Type begun elsewhere (address of one of its patients) and not finished is listed as 「하던 Type」, so
  nothing begun is out of reach. A `?type=` link changes the Type only if the one in hand is finished or not begun; else the one in progress goes on.
  「새로 시작」 (formerly 「다른 평가자로 새로 시작」) is also the way out of a Type picked by mistake.
- **Texts on the screen** (reader check of all screens, 2026-12-27; `words`, `verdict_words`, `named`, `lab_name` in the build; the AI texts
  are otherwise unchanged): 'Human rater' → 전문의; the second rater's '1단계' (its own first scoring) → 처음 판정; 「충족」 as a verdict → 감점 없음
  (「조건을 충족」 stays); criterion ids → 「title」, question ids → 문항 n.n; a bare lab value in a record quote gets its test's name; the count
  of records in a rubric note is dropped. Every criterion shows its scope (`applies`, 「적용 대상」, from `criteria.md`; in ② only when a clause or
  reason speaks of '대상 1)'), and a clause a reason names — (가), ① — opens on a tap.
- **④ Questions** (final wording, site v2.2, PI 2026-12-30): 「어느 쪽의 판정과 근거를 따르시겠습니까?」 two buttons, each with the rater's name and its
  verdict, and 「둘 다 따르지 않음 — 판정은 맞아도 근거가 틀린 경우」 → `pick` = `first` | `second` | `neither`. Following a rater: the final verdict
  (`final` = `deducted` | `met`) is that rater's. **Neither:** the two verdicts are opposite, so one of them is always right and only the reasoning can be
  wrong; 「맞는 판정은 무엇입니까?」 감점 / 감점 없음 → `final` (nothing preselected), and `AgreesWith` = the rater whose verdict was right while its
  reasoning was not accepted.
  Then the reasons (`WHY` in `fin.js` = `GC_FINAL_WHY` in the backend; codes and stored labels never change once answers exist): the same five parts of a
  rating in both lists, in the order of the screen —

  | part | 「… AI 채점자를 따르는 이유」 | 「근거의 문제점」 (neither) |
  |---|---|---|
  | CDSS answer and regimen | `answer` 답변·처방을 정확히 읽음 | `no_answer` 답변·처방을 잘못 읽음 |
  | deduction criterion with its exemptions | `criterion` 감점 기준을 정확히 적용함 | `no_criterion` 감점 기준을 잘못 적용함 |
  | patient record | `record` 환자 기록을 정확히 반영함 | `no_record` 환자 기록을 잘못 반영함 |
  | guideline | `guideline` 가이드라인 권고에 맞음 | `no_guideline` 가이드라인 권고에 맞지 않음 |
  | clinical practice | `clinical` 실제 진료에 맞는 판단임 | `no_clinical` 실제 진료에 맞지 않는 판단임 |

  and free text (≤ 800; 「그 밖의 이유」, for neither 「직접 설명」: which rater got what wrong). Needed to go on: a choice (with `neither` also the verdict)
  and at least one chip or a text. Changing the choice clears the chips and keeps the text. Nothing is preselected.
  **How the list was fixed** (all 101 items read; no real answer existed): site v2.1 had 7 + 8 chips. `exempt` is part of applying the criterion,
  `strict` is already told by the chosen verdict (감점 = the stricter reading), `no_rubric` (criterion unclear) is not an error of a reasoning and no tester used it
  → dropped; free text takes them. Four AI proxies in the role of a busy endocrinologist tried the wording (two on all 101 items, then two others on
  the 42 items that had been unclear): 「임상적으로 타당함」 was the main source of doubt (used as a general "this side is right") and became 「실제 진료에 …」;
  unsure which chip on those 42 items: 31 + 19 → 10 + 17 times; the same main reason in 23 of 42 both times (κ 0.38 → 0.41), at least one
  common reason on all 101 items in 95. So **use the reasons as a multi-label description, not as one exclusive category**. The proxies are not physicians;
  they hardly ever chose neither (3 times), so the 「근거의 문제점」 list is untested; the last word 「판단임」 was set after the second round.
- **Saving:** state `gc:final:v1` (preview `gc:final:preview:v1`; `type` = the Type on screen, `open` = it is not finished), item `{pick, final, why, note, ms, at, changes, opened, rev, sent, ok}`.
  Payload item: `pick`, `prefer` (= `pick`; left out for `neither`, which v10.3 does not know), `reasons` (codes), `text`, `final`, `note` = 「[reason · reason] text」
  or 「[둘 다 따르지 않음 · reason] text」 for a backend before v10.5. A stored session of another
  set (v12) is not continued: its unsent answers go to the queue and are sent, and the start screen opens.
  **Everything entered is collected without [다음] or a submit** (PI 2026-12-27 「입력만하면 바로 제출없어도 한만큼 수집가능」): each tap, and a
  comment 1 s after typing stops, raises `rev` and is sent (`rev > sent`) — half answers too (`complete: false`: a rater without a
  reason, `neither` without a verdict). `ok` = every question of the item is answered; only this counts for progress and opens the next item. Session start, opening
  and finishing a patient are sent the same way and retried until delivered (`S.hi`, `pt.rv` / `pt.rs`). Batches of ≤ 40, again on `online`,
  every 30 s and by beacon when the page is left; two tabs on one session merge per item: the later answer
  (`at`, always later than the one it replaces) wins and gets the highest `rev` (`newer`), and the open screen shows it (`pull`, `redraw`; also
  when the browser brings back a kept page). 「시작하기」 never overwrites a session with opened patients begun in another tab: it asks about
  that one. A browser that blocks storage keeps the session in the
  page (`MEM`) and still sends. 「새로 시작」 moves unsent answers and progress
  (`FinishedAt`) to `gc:final:unsent:v1`. Delivered = `ok` and `final_saved` in
  the answer, so an older backend (`bad request`) leaves everything on the device.
- **Pop-ups** (record, regimen, whole answer, criterion, terms, clauses): close by ✕, a tap outside, Esc or 「뒤로」 — the back button closes only the
  top pop-up (history entry `{dlg: n}`) and the item stays at its scroll position; the page behind does not scroll.
- **Backend v10.5** (`2026-12-30.gc-backend-v10.5`; deployed 2026-12-30 about 22:30 KST, before it v10.2 from 05:40 KST; v10.3 and v10.4 never deployed; `gas/gc/gc_final.gs`, action `gc_final`): `GC_Final` (session × item,
  upsert, a lower `Rev` is ignored, a late request never blanks `FinishedAt`; `ActiveSec` = until the last change of the answer; `Status` 완료 / 일부 =
  no reason or no verdict yet; **right-end columns `PreferredRater` 첫 번째 / 두 번째 / 둘 다 아님, `Reasons` labels, `ReasonCodes`**, `Comment` = the typed reason only),
  `GC_FinalPatients` (session × patient: material time, done / total, finished), `GC_FinalSummary` (built with `buildGcSummary`; only `GC_FINAL_SET`
  = `v13`, a line counts answers of other sets; one row per physician × item = the latest): [0] per Type how many items are decided (`GC_FINAL_PLAN`,
  compared with `index.json` by `tools/test_gc.js`) · [1] per evaluator · [2] whose opinion (first / second / neither) and, apart from it, whose verdict the final one equals, also by direction · [3] reasons, in all and by the
  followed rater (answers with a reason; several per answer, so the shares add up to more than 100 %) · [3-2] what was wrong in the reasoning (neither), by the rater whose verdict was right · [4] agreement of items with ≥ 2 physicians · [5]
  per patient. **The site also works with v10.2 – v10.4**: they store what they do not know in `Comment` as 「[reason · reason] text」 (`AgreesWith` = the followed
  rater unless the note begins with 둘 다 따르지 않음), and v10.5 splits such rows into the new columns whenever the summary is built (`gcFinalSplit_`). Column `Type` comes from the patient. A session
  under a study-team name (`isTestName_`, as CA) is stored as a test. No other GC sheet is written. `ItemId` (e.g. `P004-Major-1`) links to the source documents.
- **Limits:** only major disagreements are judged, so the summary's shares are not the accuracy of the AI rating, and errors both AIs share stay
  unseen. The second AI rater saw and criticised the first one's rating and always stands second, so a preference for it may partly be an order /
  last-word effect (not counterbalanced). P011 / P051 have the same record as CA set v4 but newer CDSS answers.
- **Pasting a new backend** (done for v10.5 on 2026-12-30; no answer is lost before a paste): `gas/GcCode.gs` 전체 바꾸기 → 저장 → `setup()` → 배포 관리 → ✏️ → 새 버전 (same `/exec`) → it shows
  `2026-12-30.gc-backend-v10.5`. The flag `gc_final` alone switches the site: the landing card's text, `/gc/` → `/gc/final/`
  (query kept, `part` dropped), the landing banner, the QR pages (Types A–D, `.fin` texts; the QR images stay valid). A v11 session in
  progress may still be finished on `/gc/`; its unsent answers are sent before the browser moves on (`gc.js` `toFinal`).
- **Tests:** `tools/e2e_gc_final.js` on a mock (runs in its header; split with `--dev=` / `--patients=`); `tools/e2e_gc_open.js` (the switch).
