#!/usr/bin/env node
/**
 * End-to-end test of GC set v7 (kind audit_check, site gc-v7.1 = APP_VERSION 2026-12-07.gc-v7.1, instrument ak7, backend v9.3 =
 * 2026-12-07.gc-backend-v9.3) and of the restart question ('하던 검증이 있습니다': 「이어서 하기」 / 「처음부터 다시 하기」, ?resume=1,
 * ?restart=1). Site v7.1 (PI 2026-12-07) replaced v7.0's audit-first one-question screen (never live) by the two questions of
 * instrument v3: ① CDSS 답변 → ② AI 채점 (+ toggles 「감점 기준」 / 「인용 출처 n」) → 질문 1 (AI 채점) → ③ AI 감사 (locked until
 * 질문 1 is answered; 「인용 출처 n」) → 질문 2 (AI 감사); the physician's verdict = 질문 1.
 *
 *   node tools/mock_gas_server.js 8801 &
 *   node tools/e2e_gc_v7.js [baseUrl=http://localhost:8801] [outDir] [--jobs=3] [--only=run,run] [--quick] [--live=6075729]
 *   node tools/e2e_gc_v7.js <baseUrl of a mock whose cases/active.json gc_set is v7> [outDir] --backend [--live=…]
 *
 * The preview runs 'lc1', 'card-new', 'preview-guard', 'live-done', 'live-draft', 'restart-info' and 'draft-guard' also open real
 * links (the active set's start screen); they print SKIPPED unless the server's cases/active.json gc_set is v7 (since 2026-12-07 the
 * working tree's is v8: run them on a copy of the repository at the v7 revision with its own mock).
 *
 * --live=<git rev> (default 6075729 = the site that was live on 2026-12-05, GC set v6, site gc-v6.1): the runs 'live-v6', 'unpark',
 * 'live-done', 'live-draft' and 'be-live-v6' serve that revision's gc/index.html, gc/gc.js, gc/gc.css, gc/gc-config.js, i18n/gc.js and assets/features.js
 * (git show; through Playwright routes, the ENDPOINT rewritten to the mock) to create a session the way the live site stores it, then
 * open the working tree's /gc/ on the same browser storage.
 *
 * Preview mode (default; any mock): sessions run through /gc/?preview=v7 and the test fails on any request to the GC web app (except
 * the runs 'unpark', 'preview-guard', 'live-done', 'live-draft', 'restart-info', 'tabs-race', 'draft-guard' and 'lc1', which stub it — answers like
 * backend v9.3 — and check
 * that their preview sessions send nothing). Runs (in parallel with --jobs; --only=<names> picks some, an unknown name is
 * an error; --quick = a-b-iphone + restart, with --backend be-a-b + be-restart + be-safety):
 *   a-b-iphone   iPhone 13 (390 px), light: start screen (one group, Part A/B cards: label, the time of the set's design — Part A
 *                '약 30–60분', Part B '약 30–55분' since v7.1 —, 'P0xx · CDSS 모델 4개', no
 *                judgment count; the how-box of the chosen Part) → Part A → done → 'Part B 이어서 검증하기' (consent inherited, A
 *                disabled) → Part B → done → /gc/?restart=1 clears the finished session too (no toast — PI 2026-12-06 —, a
 *                BLANK start screen: no name, profile, Part, no 'A 완료'). Part A: [다음] without a pick (toast, focus on the
 *                first card), arrow keys move the focus between the cards without picking (wrapping), Enter / Space pick, a reload
 *                in the middle of model B's second judgment (restart question → 「이어서 하기」: the same step, the same answers),
 *                [이전] to model A's choice from its first judgment (the locked choice: '고른 조합', the others muted and disabled,
 *                「계속」), [이전] inside model C, and a [수정] of model B's first judgment from the final recap (질문 2 and 질문 1
 *                turned round there; the audit stays open, pre_audit_* keep the first answer).
 *   b-a-desktop  1366×900, light: Part B → Part A; Part B reloads on model C's choice after the pick (the pick comes back) and
 *                goes back to model D's locked choice. The toggles are exercised on EVERY judgment of both Parts (checked per Part).
 *   se-dark      iPhone SE (320 px), dark through prefers-color-scheme: Part A → Part B; Part B reloads on the final screen
 *                (restart question '마무리 화면부터', 모델 4/4) and edits a judgment from the recap.
 *   ipad         iPad (gen 7), dark through the theme setting ('t2d:theme'): the first choice and judgment screens (screenshots).
 *   en           English UI (?lang=en): choice screen, judgment screens (pills, ① 'CDSS answer', ② 'AI rater', question 1 / 2 asks,
 *                ③ heading + audit line) until each toggle was seen: ② 'Deduction criterion' / 'Cited sources' and ③ 'Cited
 *                sources' (labels, aria-expanded, the panel opens, the guideline-source button 'Guideline sources of this criterion
 *                (n)', 'Open the patient record'); the restart question of a page that loads in English gets the focus on its h1.
 *   restart      (a) a page closed in the middle of a judgment (question 1 disagreed, no correct verdict yet — the audit still
 *                locked), a new page: the restart question (line '… · 모델 A · 1/4 · 판정 1건
 *                완료', where, no note, nothing saved while it shows) → 「이어서 하기」 → the same judgment with its answers;
 *                (c) ?resume=1 resumes without the question (no toast, the parameter removed from the address, the others and the hash
 *                kept); (F5) a judgment answered on the screen but not confirmed with [다음] is not counted ('판정 2건 완료');
 *                (b)/(e) 「처음부터 다시 하기」 dismissed → nothing changes; accepted → the start screen prefilled with the name, profile
 *                and Part (consent asked again), gc:state:v2 gone, nothing moved to gc:state:v2:unsent and nothing sent (preview), the
 *                preview restart record gc:preview:restart:v2 (no restart_of / evaluator id; no real record, nothing in sessionStorage),
 *                used up by the new session, which has no restart_of and a new evaluator id; (c) ?restart=1 on a session in progress
 *                → a BLANK start screen (the landing card, PI 「완전 초기화」), no toast, parameter removed, record {of, ev, pf {name, blank}}.
 *   tabs         (d)/(f) two tabs (finding robust-F3): the first tab in the background saves nothing on the timer; a second tab
 *                shows the restart question and keeps it — also while the first tab comes back and works (it does not stop and
 *                saves nothing); 「이어서 하기」 there continues from the first tab's latest state (its next judgment, answered) and
 *                the first tab stops, and so does a third tab on the question ('다른 탭에서 진행 중' — a resume elsewhere);
 *                its 「이 탭에서 이어서 하기」 reloads without asking again (no toast) and the second tab
 *                stops; ?restart=1 in a third tab clears the session and the active tab stops.
 *   bfcache      (its own full-Chromium browser with the back/forward cache on; Playwright turns it off by default) session X →
 *                /gc/?restart=1 in the same tab → session Y → Back: the cached X page stops ('이 기기에 저장된 검증이 바뀌었습니다',
 *                「지금 상태 열기」) and never writes X over Y; the button opens Y without asking. Without a cache: a fresh load.
 *   cont-restart Part A done → Part B → reload → 「처음부터 다시 하기」: the restart record (pf.cont) keeps the continuation; the start screen marks A
 *                done and preselects B although the address still names Part A; another name → every Part can be chosen; the
 *                same name (spaces / case ignored) → A done again; the new session is linked to A (ordinal 2, done_parts A), every
 *                payload says so, and its done screen offers no other Part.
 *   lc1          a REAL session on a preview link of another set (LC-1, web app stubbed): a real v7 done session on ?preview=v6
 *                keeps its Part B continuation, which goes on on the real link (?test=1); a real v6 done session (live code) on
 *                ?preview=v7 → D1 → the real link with the REAL record (no preview record), the notice, name prefilled.
 *   ghost-tap    a double tap on 「이어서 하기」 and on 'Part B 이어서 검증하기' (VR2): the second tap, where the button was, is
 *                ignored for 450 ms (no toggle opened on the judgment screen — ② 「감점 기준」 / 「인용 출처」, recorded as opened —, no
 *                answer, choice, Part or field change); a tap there afterwards acts.
 *   card-new     the landing card / ?restart=1 on a finished Part and on a next-Part draft (PI 2026-12-06: only 「이어서 하기」
 *                continues; 「완전 초기화」): the start screen without a question, no toast, BLANK (no name,
 *                profile, Part, no 'A 완료', no notice), the record {of '', ev, pf {name, blank}}; Part A can be taken again, unlinked
 *                (ordinal 1, no restart_of, no patients seen before); ?resume=1 on a finished session keeps it; a real parked
 *                old-method session is cleared (unsent answers to the queue); a real start another window is making is left alone
 *                while young (the wait screen) and cleared when the wait reloads — the window closed → retired, blank; the start
 *                finished → as a session in progress (restart_of), blank; a record alone is blanked with its own time kept.
 *   preview-guard a real ?test=1 session (web app stubbed): /gc/?preview=v7&restart=1 does not drop it (restart question);
 *                「처음부터 다시 하기」 on the preview link drops it and writes the real record (gc:restart:v2), but the preview start
 *                screen is not prefilled from it, and a preview session started there sends nothing and leaves the real record; the
 *                next real link is prefilled and its session has restart_of = the dropped session and the same evaluator id (gc_start
 *                entry too; the record used up); the preview session is set aside in gc:preview:state:v2.
 *   live-v6      a v6 preview session created by the live code (Part A, two judgments) opened by the working tree with
 *                /gc/?preview=v7: the restart question ('본평가 Part A · 판정 2/36', '판정 3부터', decision D2: the line '검증 방식이
 *                바뀌었습니다 …' above the buttons) → 「이어서 하기」 continues it on set v6 with its combination-group flow (top bar
 *                '묶음 1/3 · 판정 3/36'); a reload → 「처음부터 다시 하기」 reloads into the v7 preview start screen (the 'method
 *                changed' notice, name prefilled, Part A preselected) and a v7 session starts.
 *   unpark       (d) a v6 test session of the live code, then /gc/?test=1&part=B: parked ('이전 검증(… 시작 · 예전 방식 Part A)', finding
 *                EF8) → unpark resumes it on v6 without asking (no toast). The GC web app is stubbed (answers as backend v9.3).
 *   live-done    decision D1 on finished sessions of the live code: (1) a v6 preview session opened with /gc/?preview=v7, (2) a v6
 *                ?test=1 session whose finish payload was not sent, opened with /gc/?test=1 — the done screen offers the v7 Parts as a
 *                new evaluation ('검증 방식이 바뀌었습니다', 'Part A 시작하기 약 30–60분', no 'Part B 이어서 검증하기'); a Part button →
 *                /gc/?…&part=<id> with the other parameters kept, the record (pf.changed, no restart_of), the v7 start screen with the
 *                notice (prefilled, eligibility + consent again, that Part preselected); the new session is unlinked (ordinal 1), keeps
 *                the evaluator id (real), has no restart_of; the unsent answers are queued and delivered once. (3) decision D7:
 *                「새 검증 시작」 on a v7 done screen with unsent answers: the confirm names them, they are queued and delivered once.
 *   live-draft   decision D6 on states of the live code: a v6 continuation draft with the previous Part's unsent answers and a stopped
 *                continuation start ('starting'): the landing shows 'the validation has changed · you can start the new evaluation'
 *                → gc/ (never 'Part B 준비됨'); a preview link leaves the real draft untouched; /gc/?test=1&part=A and /gc/?test=1 move
 *                the unsent answers to the queue (delivered once), clear the draft and open the v7 start screen with the notice
 *                (prefilled, eligibility + consent again, the link's Part preselected); the new session is unlinked with the same
 *                evaluator id.
 *   restart-info finding EF9: the restart record is localStorage, one per kind: 「처음부터 다시 하기」 in one window → a new window of
 *                the same device is prefilled and its session has restart_of and the same evaluator id (gc_start too), the record is
 *                used up; another name → restart_of but a new evaluator id; a preview restart writes only the preview record — a real
 *                link is not prefilled from it, a preview link is; a record older than 7 days is ignored and removed.
 *   tabs-race    two tabs racing (real ?test=1 sessions; findings robust-F1 / robust-F2): (1) tab 1's 「처음부터 다시 하기」 confirm
 *                stays open while tab 2 restarts X, starts Y and answers offline; accepted late, tab 1 stops ('이 기기에 저장된 검증이
 *                바뀌었습니다'), removes nothing, writes no record; Y keeps its unsent answers and tab 2 keeps working; (2) tab 1's start
 *                screen (after its restart) left open while tab 2 starts Y and answers offline; tab 1's 시작 does not overwrite Y — it
 *                reloads into the restart question about Y. Every unsent answer (X's queue, Y's outbox) is delivered exactly once.
 *   draft-guard  fix round 3 (iPhone 13; web app stubbed): finding N3 — a real ?test=1 Part A finished offline → 'Part B 이어서
 *                검증하기' (the real draft holds Part A's unsent answers); a preview link on the same device starts a fresh preview Part A
 *                and its Part B continuation: the real draft stays byte for byte, the preview next-Part draft waits in
 *                gc:preview:draft:v2 (also after a reload) and only it is removed when that preview Part B starts; the preview pages
 *                send nothing; the real link then opens the real continuation (A done, B preselected, consent inherited), its
 *                session is linked to A (ordinal 2) and delivers Part A's answers exactly once. Finding RS1 — a real start another
 *                window began 17.5 s ago: '다른 탭(창)에서 검증을 시작하고 있습니다' (#waitStartCard, the stored start untouched), then
 *                (20 s after that start) the continuation start screen; this tab's own stopped start (sessionStorage gc:starting) is
 *                settled at once.
 *   peer-rules   (static, first) the oracle's cite parser = the shared cases tools/fixtures/gc_peer_cites.json; the three peers
 *                runs together open every cited judgment's pop-up (all 32 of v7, the 3 checked ones included).
 *   peers        iPhone 13 (390 px), light: Part A → Part B choosing the combinations whose judgments cite other judgments
 *                (item.peers, PLANS.peers): every peer marker opened — the AI rater's markers in ② before question 1, the audit's
 *                in ③ once it opened — pop-up blocks in order (채점 항목 → AI 채점 → [checked: AI 감사 → 선생님 답] → CDSS 답변 →
 *                note), title / line ('모델 A · 조합 1 · 같은 채점 항목'), element, criterion (same element: first sentence +
 *                「감점 기준 전체 보기」 toggle), the cited AI rater's verdict and reason (no nested markers), the answer of that
 *                combination with the rater's quotes highlighted (other answers when the quotes are there), drug chips, legend,
 *                note; a cited judgment the physician checks in the same combination (peer 'checked', decision D4a): line
 *                '… · 판정 n', its AI 감사 mark + line (as its ③) only once that judgment's audit is open (asserted on every
 *                opening: the block iff the run's simulation opened it — the cited Q3.8-11 always precedes Q3.8-15, so it is
 *                open in practice), and the physician's own answer from the run, live ('선생님 답: AI 채점 동의 · AI 감사 비동의 ·
 *                선생님 판정 …'; 'AI 감사' only once its audit is open, the verdict only when complete), note 「이 판정은 이 조합의
 *                판정 n에서 검증합니다.」; the body is in the Tab order (tabindex 0, region); Escape / backdrop / button return the
 *                focus; opened.refs and opened.peers in the state and the payloads.
 *   peers-se     the same on an iPhone SE (320 px), dark, with other combinations (incl. the AI rater's cite of P051 deepseek C1 and
 *                the checked P051 gpt C1 / glm C2).
 *   peers-desk   the same on a desktop with the rest (P051 deepseek C3: the checked Q3.8-15 → Q3.8-11 = 판정 3, answered one screen
 *                before; P011 claude C3, glm C2), plus the keyboard (finding S2): Tab from the close button reaches the pop-up
 *                body, PageDown / End / Home scroll it, Tab / Shift+Tab stay in the dialog.
 *   peers-en     English: marker labels ('Regimen 1 verdict' / 'Q3.8-11 verdict') — the AI rater's before question 1, the
 *                audit's after it —, no hint line, pop-up title / line / block headings / note / legend, the checked P051 glm C2
 *                ('… · verdict 3', 'Your answer: AI rater Agree · AI audit Agree · Your verdict …', its audit line, its note).
 *   Every judgment screen of every run: one peer marker per item.peers entry — the AI rater's in ②, the audit's in ③ (only once
 *   question 1 opened it) —, after the sentence that holds its cite (the cite parser of tools/cases_lib/peers.py, ported, run on the
 *   displayed text), label, and no hint line (PI 2026-12-06).
 * Every v7 session: per model the choice screen (pill '모델 A · 1/4', h1, one lead line while choosing, model 1: full patient record
 *   (the how-to is on the start screen only — PI 2026-12-06, concise), later models:
 *   key summary + 「전체 환자 기록 펼치기」; three cards '조합 k' with drug chips and 「처방 자세히」 tables (약물(계열), 용량, 복용법,
 *   결정, 조절 계획, 급여 · 월 비용); no combination name, no '순위', no judgment count, no AI verdict; dock '조합을 골라 주세요'
 *   (disabled) → '조합 k로 시작 →' + '시작하면 조합을 바꿀 수 없습니다.'; the lock has no dialog; S.choices = combo, the
 *   「처방 자세히」 opened, pick changes); every judgment of the chosen combination in the app's order (question, element):
 *   - the screen (site v7.1, checked on entering, after the audit opens, after a reload / [이전] / [수정]): pills '모델 A · 조합 2',
 *     'P051 · Q3.4', '판정 3/5'; steps in the order ① → ② → 질문 1 → (locked AI 감사 | ③ → 질문 2); ① CDSS 답변 (「조합 k 처방」 +
 *     drug chips, 「문항 q · label」 + the question text without exam field names, the answer, 「전체 답변 보기」); ② AI 채점 (verdict,
 *     채점 항목, 감점 유형, 판정 사유); NO evidence chips at sentence ends (the only pop-up buttons: peer markers in the texts and the
 *     guideline-source button inside 「감점 기준」), no marker hints; none of the AI audit's marks (answer, panels, legend) before
 *     question 1 is complete; ③ AI 감사 (mark, the ✗ 'before → after' / △ / ✓ line, 유형, opinion); the patient-record buttons;
 *   - toggles on every screen: ② 「감점 기준」 iff the element has a criterion, 「인용 출처」 iff its panel has entries, ③ 「인용 출처」
 *     iff the audit cites; the count badge only from 2 entries; aria-expanded / aria-controls, panels role=region, tabindex -1,
 *     aria-labelledby the toggle, closed on entering; a guideline passage cited by both is shown once (② — never also in ③), ③'s
 *     first entries point to ② (「② 「인용 출처」에 표시」 / 「② 「감점 기준」에 표시」) and ② then shows the audit's marks. On a subset
 *     of the judgments of every chain (CFG_BASE.toggles) and on EVERY judgment of 'b-a-desktop' they are clicked: open / close,
 *     ②'s two exclusive, ③'s independent, the pointers (② opens, scrolled to, focused; ③ stays open), the patient button inside a
 *     panel, the guideline-source pop-up — j.opened.criterion / cites / source / patient as the app counts them; every open panel
 *     (its 「전체」 expanded for the check, then restored): blinding, no field name, no horizontal scroll (checkScreen);
 *   - the evidence against an ORACLE computed from the data alone (the 'Evidence oracle' section: gc_items.js + cases.js + the contract
 *     rules, never gc/gc.js), on every judgment screen before and after question 1 (checkEvidence): ② / ③ 「인용 출처」 entries in order
 *     (guideline passage with its source line and the AI's marks per character, passage quotes it cannot mark, guideline quote not
 *     found + 「가이드라인 원문에서 그대로 찾지 못한 인용」, a 지침 기준 quote placed nowhere = a plain quote entry — never that line,
 *     patient record + its button, text), the toggle iff the list is not empty, the badge = the count from 2, data-guide (→
 *     opened.source) iff a guideline passage / not-found guideline quote is listed, ③'s pointers iff the audit marks the criterion /
 *     shares a passage (that passage never also in ③), 「감점 기준」 marks per character (감점 기준 quotes found in the criterion —
 *     never a 지침 기준 quote, whose label stays visible —, the clauses a text names) + its legend + the quotes not found; ① the marks per character of the answer and of the
 *     cited other answers (yellow = the AI rater's quotes and answer references, green = the audit's answer references only once
 *     question 1 opened it), the heading of the cited answers, the legend; 「① 답변에 표시되지 않은 인용」 in ② and ③ (where each
 *     quote is: 「조합 c 처방 표의 문구」 / another combination's answer / not found; ③ never repeats ②'s); every text node of #main,
 *     hidden panels included: blinding and field names. Once per chain a panel is left OPEN through the reveal (it stays open and
 *     shows the audit's marks) and while leaving the judgment: the next judgment starts with every toggle closed;
 *   - the two questions (instrument v3): 질문 1 agree / disagree → 올바른 판정 ('그대로' + the other verdicts) + reasons
 *     (RATER_REASONS, several, 기타 + text with the focus there); 질문 2 agree / disagree → reasons by the audit's kind (AUDIT_REASONS
 *     ok / minor / major, several, 기타); the AI audit opens the first time 질문 1 is complete and stays open (pre_audit_* = 질문 1
 *     then); changed answers (agree ↔ disagree first, another verdict, a reason picked and dropped, 질문 1 changed after the audit
 *     opened); the conflict notice under 질문 2 ('verdict' / 'basis'); every gap walked with [다음] (toast, dock hint
 *     '질문 1에 답해 주세요 ↑' / '질문 2에 답해 주세요 ↑', focus) in the app's order; the app state compared with the test's simulation after every act;
 *   - top bar '모델 B · 2/4 · 조합 고르기' / '모델 B · 2/4 · 판정 3/5' (decision D3; never cut with an ellipsis — iPhone SE 320 px in
 *     se-dark); dock kicker and button (다음 / 다음 모델 / 마무리); reference pop-ups (title, who, focus, close by Escape / backdrop /
 *     button), 전체 답변, the patient drawer;
 *   final screen (title, stats 'AI 채점 동의 · 비동의' (질문 1) then 'AI 감사 동의 · 비동의' (질문 2) with the run's counts, recap
 *   per model '모델 A · 조합 2' with rows k · element · title — no audit mark — 'AI 채점 동의/비동의', 'AI 감사 동의/비동의', '선생님
 *   판정' + verdict; end items, comment), done screen (status, stats: judgments n / n, AI 채점 동의 · 비동의, AI 감사 동의 · 비동의,
 *   time; JSON download blinded), payloads (gc_judgment per completed or changed judgment, gc_finish: every judgment with exactly the
 *   fields of gc.js buildJudgment — rater_agree, rater_verdict_agree, rater_reasons (+ _ko, rater_other), audit_agree, audit_kind,
 *   audit_reasons (+ _ko, audit_other), agree, phys_verdict = 질문 1, comment, pre_audit_rater_agree, pre_audit_phys_verdict,
 *   consistency_note, the times (reveal_ms ≥ ttfd_ms, audit_ttfd_ms), changes, visits, ui_lang*, opened {criterion, full_answer,
 *   basis, patient, source, refs, peers, cites}, n_audits, stratum*, kind, base_id, cell — and no verdict_source; kind, set_id,
 *   instrument ak7, choices on every payload). Every screen: no horizontal scroll, no overlap in the top bar, blinding
 *   (tools/blinding_regex.js + the AI models of cases/models.json + run ids of v6/v7), no console error, <html data-theme> as
 *   configured. Coverage with all three Part chains (a-b-iphone, b-a-desktop, se-dark; asserted at the end, the answers as finally
 *   sent): every combination of every model (24), all 118 judgments; 질문 1 agreed and every verdict option per AI-rater verdict,
 *   every RATER_REASONS code (기타 included); 질문 2 agreed and every AUDIT_REASONS code (기타 included) for each kind ok / minor /
 *   major; several reasons at once on both questions; both conflict notices; changed answers (질문 1 after the audit opened); the
 *   evidence of all 118 judgments against the oracle before and after 질문 1, both ③ → ② pointers clicked, the judgments with a 지침
 *   기준 quote (S3) and with a prescription-table quote (S1) shown with the audit open, P011_claude|C3|Q5.1-05's 지침 기준 quote a ②
 *   「인용 출처」 entry with its label (not moved into 「감점 기준」). Every chain (and be-a-b) keeps one panel open through a reveal and leaves the judgment with it open (E5).
 * Backend mode (--backend; the server's repository must have cases/active.json gc_set = v7, else the run prints SKIPPED): normal
 *   ?test=1 sessions; /__sheets?app=gc:
 *   be-a-b       Part A → Part B (desktop): GC_Sessions (Kind audit_check, ItemsTotal blank before a choice, then Σ chosen
 *                combination sizes, Choices '1:<unit>=C<k> > …', ChoicesN, Status, ItemsDone, AgreeN / DisagreeN, RaterAgreeN /
 *                RaterDisagreeN (질문 1), AuditAgreeN / AuditDisagreeN (질문 2), BackendVersion v9.3, RestartOf blank), GC_Choices
 *                (one row per model), GC_Judgments (one row per judgment, the v9.3 two-question columns: RaterAgree, RaterReasons /
 *                RaterReasonCodes (several), RaterOther, AuditKind, AuditAgree, AuditReasons / AuditReasonCodes (several),
 *                AuditOther, PhysVerdict (+ _code) = 질문 1, VerdictSource 'q1', Agree*, PreAuditRaterAgree, PreAuditPhysVerdict,
 *                ConsistencyNote, BackendVersion, Kind, stratum and weight, ItemOrder, UnitOrder, empty ClientMismatch; from that
 *                session's own payloads in GC_Raw — its gc_finish, else the last gc_judgment of the judgment —: OpenedCriterion,
 *                OpenedPatient, OpenedFullAnswer, OpenedSource as sent, and AuditRevealSec / AuditTTFDSec / TTFDSec / ItemSec /
 *                ActiveSec = Math.round(ms / 100) / 10 of reveal_ms / audit_ttfd_ms / ttfd_ms / item_ms / active_ms). Part A opens every cited judgment's pop-up (peers): GC_Raw.Payload keeps
 *                opened.peers / opened.refs as sent.
 *   be-restart  answers sent while offline stay in the outbox; 「처음부터 다시 하기」 (the confirm names the unsent count) moves them
 *                to gc:state:v2:unsent; back online in two tabs at once they are delivered once (one tab sends: Web Locks; GC_Raw
 *                MsgId once, one GC_Judgments row per judgment); the next session: entry.restart_of = the old id, the same evaluator
 *                id, GC_Sessions.RestartOf; ?restart=1 chains (a blank start screen; the same name → the same evaluator id).
 *   be-card     the landing page's GC card (PI 2026-12-06) links to gc/?restart=1 and says 「누르면 처음부터 새로 시작합니다」 while a
 *                session is unfinished: a click clears it with no question (a BLANK start screen — PI 「완전 초기화」 —; the same name
 *                typed → the same evaluator id, restart_of = the old session in gc_start and GC_Sessions, its confirmed judgment stored
 *                once); the banner's 「이어서 하기」 continues at the same step; a finished session with undelivered answers → cleared,
 *                answers delivered once, blank start screen, Part A again unlinked (ordinal 1, no RestartOf, the same evaluator id).
 *   be-inflight  a slow server: 「처음부터 다시 하기」 while the boot flush of the same answers is on its way → every answer is POSTed
 *                once (the dropped session's flush stops; the delivered copy leaves the unsent queue) and has one GC_Raw row.
 *   be-askflush  (review findings v7 F4 / live F7 / robust-F7) answers sent while offline → back online, the page reopened: the
 *                question's boot flush delivers them and records them (stored session: out of the outbox, in sent_ids; the sent
 *                ring gc:state:v2:sent) while the question stays; reopening the question and 「처음부터 다시 하기」 (confirm without
 *                an unsent line) send nothing again — one POST and one GC_Raw row per answer.
 *   be-live-v6   a v6 test session of the live code → the working tree asks with the 'method changed' line (decision D2) and resumes
 *                it on v6 (rows SetId v6, Kind main, no ClientMismatch) → 「처음부터 다시 하기」 → the v7 start screen with the notice →
 *                a v7 session with RestartOf = the v6 id and the same evaluator id.
 *   be-live-inflight (finding live F6) a v6 test session of the live code with an answer it could not send, then the working
 *                tree with a slow web app: 「처음부터 다시 하기」 while the boot flush of that answer is on its way → the reload into
 *                the v7 start screen waits for it; every payload of the outbox is POSTed once (GC_Raw one row each).
 *   be-start-race (finding RS1, fix round 3) two windows on the same 'Part B 이어서 검증하기' start screen (a real continuation
 *                draft); window 2 starts while its order request takes 4 s, window 1 reopens (the draft removed; its gc.js 1.5 s late):
 *                window 1 waits (#waitStartCard) and then asks about window 2's session, never turning the start back into a draft;
 *                window 2 never stops and keeps working; the draft is gone; GC_Sessions has one row for the continuation
 *                (LinkedSessionId = the draft's previous session, SessionOrdinal 2).
 *   be-safety    (last, alone) /__gcbackend?v=8 (the mock answers like the deployed backend v8, without `backend`, and does not
 *                store audit_check payloads): gc_start falls back to a local order, every payload stays in the outbox with
 *                gc.net.oldBackend, no sheet row; /__gcbackend?v=9 + 'online' → delivered once; an answer that carries
 *                '2026-12-06.gc-backend-v9.2' (the backend before v9.3, through a page route) does not count either: the judgment
 *                stays in the outbox with gc.net.oldBackend, nothing reaches the sheets, and it is delivered once when the answer
 *                carries v9.3 again; a restart during v8 keeps the answers in gc:state:v2:unsent until v9. The mock flag is always
 *                restored (v=9).
 * Exit code 1 on any failure.
 */
'use strict';
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ARGS = process.argv.slice(2);
const FLAGS = ARGS.filter(a => a.startsWith('--'));
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = (n) => FLAGS.includes('--' + n);
const opt = (n, d) => { const f = FLAGS.find(a => a.startsWith('--' + n + '=')); return f ? f.slice(n.length + 3) : d; };
const BACKEND = flag('backend');
const BASE = (POS[0] || (BACKEND ? 'http://localhost:8802' : 'http://localhost:8801')).replace(/\/+$/, '').replace(/\/gc$/, '');
const OUT = POS[1] || path.join(os.tmpdir(), 'gc-v7-shots');
const SET = 'v7';
const JOBS = Math.max(1, Number(opt('jobs', '3')) || 1);
const ONLY = opt('only', '') ? opt('only', '').split(',').map(s => s.trim()).filter(Boolean) : null;
const QUICK = flag('quick');
const LIVE_REV = opt('live', '6075729');
fs.mkdirSync(OUT, { recursive: true });

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------------------------------------
// Data, read the way the page reads it
// ---------------------------------------------------------------------------------------------------------------------------
function loadWindowScript(rel) {
  const w = {};
  new Function('window', fs.readFileSync(path.join(ROOT, rel), 'utf8'))(w);
  return w;
}
const GC_CONFIG = loadWindowScript('gc/gc-config.js').GC_CONFIG;
const DICTS = (() => {
  const ko = {}, en = {};
  const reg = { i18n: { add: (x) => { Object.assign(ko, x.ko || {}); Object.assign(en, x.en || {}); } } };
  ['i18n/ca.js', 'i18n/gc.js', 'i18n/site.js'].forEach(f => new Function('T2D', fs.readFileSync(path.join(ROOT, f), 'utf8'))(reg));
  return { ko, en };
})();
const fillVars = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, n) => (vars && n in vars ? String(vars[n]) : m));
const T = (key, vars) => { if (DICTS.ko[key] === undefined) throw new Error('no i18n key ' + key); return fillVars(DICTS.ko[key], vars); };
const TE = (key, vars) => { if (DICTS.en[key] === undefined) throw new Error('no English i18n key ' + key); return fillVars(DICTS.en[key], vars); };
const strip = (s) => String(s).replace(/<[^>]+>/g, '');
const TX = (key, vars) => strip(T(key, vars));   // the text of an *Html key as the page shows it
const G = loadWindowScript(`gc/data/sets/${SET}/gc_items.js`).GC_DATA;
const DESIGN = loadWindowScript(`data/sets/${SET}/design.js`).T2D_DESIGN;
const CADATA = loadWindowScript(`data/sets/${SET}/cases.js`).T2D_DATA;
const G6 = loadWindowScript('gc/data/sets/v6/gc_items.js').GC_DATA;
const D6 = loadWindowScript('data/sets/v6/design.js').T2D_DESIGN;
if (!G || !DESIGN || !DESIGN.gc || !DESIGN.gc.parts.every(p => p.kind === 'audit_check')) throw new Error('set v7 is not an audit_check set');
const PARTS = DESIGN.gc.parts;
const PART = (id) => PARTS.find(p => p.id === id);
const ITEM = {}, IDX = {};
Object.values(G.units).forEach(u => u.items.forEach((it, i) => { ITEM[it.id] = it; IDX[it.id] = i; }));
const LET = 'ABCD';
const AKV = GC_CONFIG.INSTRUMENT_VERSIONS.ak7;
const BACKEND_V9 = '2026-12-27.gc-backend-v10.1';   // the current backend (v9.5 = v9.4 + set v9's cells)
const BACKEND_V92 = '2026-12-06.gc-backend-v9.2';   // the backend before v9.3: its answer must not count as delivered for audit_check
const minText = (p) => T('gc.min.range', { lo: p.minutes[0], hi: p.minutes[1] });
const partPatients = (p) => Array.from(new Set(p.sequences[0].map(k => G.units[k].patient))).join(', ');
const outOf = (key) => CADATA.outputs[(G.units[key] && G.units[key].out) || key];
const rxDrugs = (key, combo) => outOf(key).combinations[combo - 1].prescription.map(rx => rx.drug);

// Blinding: tools/blinding_regex.js (CDSS models, vendor words, run ids of the active set) + the AI raters / auditors of
// cases/models.json ai_models + 'moonshot' / 'kimi' + the run ids of sets v6 and v7 and their model-specific fragments
const BLIND = (() => {
  const norm = s => String(s || '').toLowerCase().replace(/[\s_\-]+/g, '');
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flex = s => Array.from(norm(s)).map(esc).join('[\\s_\\-]*');
  const B0 = '(?<![A-Za-z0-9])', B1 = '(?![A-Za-z0-9])';
  const extra = [];
  const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'cases', 'models.json'), 'utf8'));
  (M.ai_models || []).forEach(m => {
    [m.name].concat(m.aliases || []).filter(a => a && norm(a)).forEach(a => extra.push(B0 + flex(a) + B1));
    extra.push(B0 + esc(m.code) + B1);
  });
  ['moonshot', 'kimi'].forEach(w => extra.push(B0 + esc(w) + B1));
  const frags = {};
  [G, G6].forEach(g => Object.values(g.units).forEach(u => {
    if (!u.run) return;
    extra.push(B0 + esc(u.run) + B1);
    u.run.split(/[_\-.\s]+/).filter(f => f.length >= 5 && /[A-Za-z]/.test(f) && /\d/.test(f)).forEach(f => {
      (frags[f.toLowerCase()] = frags[f.toLowerCase()] || new Set()).add(u.model);
    });
  }));
  Object.keys(frags).filter(f => frags[f].size === 1).forEach(f => extra.push(B0 + esc(f) + B1));
  const base = require('./blinding_regex').blindingTerms();
  return { re: new RegExp(base.concat(extra).join('|'), 'i') };
})();

// ---------------------------------------------------------------------------------------------------------------------------
// Expected values (mirror of gc/gc.js for audit_check)
// ---------------------------------------------------------------------------------------------------------------------------
const VERDICT_IDS = ['met', 'deducted', 'not_applicable'];
function vLabel(id, lang) {
  const v = GC_CONFIG.VERDICTS.find(x => x.id === id);
  const o = ((GC_CONFIG.VERDICT_STYLES || {})[G.verdict_style] || {})[id];
  if (lang === 'en') return (o && o.en && o.en.label) || (v && v.en && v.en.label) || String(id || '');
  return (o && o.label) || (v && v.label) || String(id || '');
}
const DIGIT_FINAL = { '0': 'ㅇ', '1': 'ㄹ', '2': '', '3': 'ㅁ', '4': '', '5': '', '6': 'ㄱ', '7': 'ㄹ', '8': 'ㄹ', '9': '' };
function josa(word, kind) {   // gc.js josa (Korean screen)
  const w = String(word == null ? '' : word).replace(/[\s)\]」』”’]+$/, ''), c = w.charAt(w.length - 1);
  let fin = null;
  if (/[0-9]/.test(c)) fin = DIGIT_FINAL[c];
  else if (c >= '가' && c <= '힣') { const k = (c.charCodeAt(0) - 0xAC00) % 28; fin = k === 0 ? '' : k === 8 ? 'ㄹ' : 'x'; }
  if (fin === null) return kind === 'ro' ? '(으)로' : kind === 'eun' ? '은(는)' : '과(와)';
  if (kind === 'ro') return fin === '' || fin === 'ㄹ' ? '로' : '으로';
  if (kind === 'eun') return fin === '' ? '는' : '은';
  return fin === '' ? '와' : '과';
}
const MARK = { ok: '✓', minor: '△', major: '✗' };
const markKey = (m) => (m === 'ok' || m === 'minor' || m === 'major') ? m : 'minor';
const auditKind = (it) => { const a = it.audits[0]; return a.mark === 'ok' ? 'ok' : (a.mark === 'major' && a.corrected && a.corrected !== it.rater.verdict) ? 'major' : 'minor'; };
const reasonList = (it) => GC_CONFIG.AUDIT_REASONS[auditKind(it)] || [];
const FIELD_WORD = { guideline_text: '가이드라인 원문', guideline_quote: '가이드라인 인용', deduct_if: '감점 기준' };
const AFTER = { '를': '을', '가': '이', '는': '은', '와': '과', '로': '으로' };
const screenTerms = (s) => String(s == null ? '' : s).replace(/Rater(는|가)?/g, (_, p) => 'AI 채점' + (p === '는' ? '은' : p === '가' ? '이' : ''))
  .replace(/(guideline_text(?: 원문)?|guideline_quote|deduct_if)(를|가|는|와|로)?/g, (_, f, p) => FIELD_WORD[f.split(' ')[0]] + (p ? AFTER[p] : ''))
  .replace(/(항목(?:의)?\s+(?:전체\s+)?)source(?![A-Za-z_])/g, '$1가이드라인 출처')
  .replace(/(^|[^A-Za-z_])where(?=[가-힣])/g, '$1출처 표시').replace(/Phase(?![A-Za-z_])/g, 'Step');   // the audit's 'where' field (v7) → 출처 표시
const questionText = (s) => String(s == null ? '' : s).replace(/\s*\((?=[^()]*[a-z]+_[a-z_]*(?=[가-힣]))[^()]*\)\s*$/, '');   // gc.js questionText: no exam instruction with field names
const FIELD_RE = /guideline_text|guideline_quote|deduct_if|항목(?:의)?\s+(?:전체\s+)?source(?![A-Za-z_])|(?:^|[^A-Za-z_])where(?=[가-힣])|next_visit/;
// the reasons of question 1 (AI 채점, gc.js raterReasonList) and of question 2 (AI 감사 by its kind, auditReasonList); picked codes are
// kept in the list order (gc.js pickedCodes)
const raterList = (it) => GC_CONFIG.RATER_REASONS.filter(r => !r.only || r.only === it.rater.verdict);
const pickedOf = (list, codes) => list.map(r => r.id).filter(id => (codes || []).includes(id));
const labelsKo = (list, codes) => pickedOf(list, codes).map(c => list.find(r => r.id === c).label);
const reasonGap = (list, codes, other) => { const p = pickedOf(list, codes); return !p.length ? 'none' : p.includes('other') && !String(other || '').trim() ? 'other' : ''; };
// question 1 disagreed → 'the correct verdict': the AI rater's verdict as is ('same') + the other verdicts (gc.js q1Inner)
const q1Opts = (it) => ['same'].concat(VERDICT_IDS.filter(v => v !== it.rater.verdict));
const q1OptLabel = (it, id, lang) => (id === 'same' ? (lang === 'en' ? TE : T)('gc.q1.same', { v: vLabel(it.rater.verdict, lang) }) : vLabel(id, lang));
const AK_PNL = { crit: 'gcAkCrit', r: 'gcAkCiteR', a: 'gcAkCiteA' };
const srcSegs = (it) => it && it.source && it.source.quote ? String(it.source.quote).split(' … ') : [];   // gc.js srcSegs: the excerpts of the element's guideline text
function natCmp(a, b) {
  const x = String(a || '').match(/\d+|\D+/g) || [], y = String(b || '').match(/\d+|\D+/g) || [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    if (/^\d/.test(x[i]) && /^\d/.test(y[i])) return Number(x[i]) - Number(y[i]);
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}
// the judgments of a model's combination in the app's order (gc.js akIdx: question → element → data order)
const akItems = (key, c) => G.units[key].items.filter(it => Number(it.combo) === c)
  .sort((a, b) => natCmp(a.question, b.question) || natCmp(a.element, b.element) || (IDX[a.id] - IDX[b.id]));

// the answers of one judgment as the app keeps them (jm) — changed by the same rules as setQ1 / setQ1Verdict / toggleReason / setQA /
// the 기타 text, and maybeReveal (instrument v3 inside audit_check, site gc-v7.1: question 1 = the AI rater, question 2 = the AI audit,
// which opens the first time question 1 is complete and stays open; the physician's verdict = question 1)
const newSim = () => ({ r_agree: null, r_verdict: null, r_reasons: [], r_other: '', a_agree: null, a_reasons: [], a_other: '',
  revealed: false, pre: null, changes: 0, visits: 0 });
function simState(it, s) {
  const kind = auditKind(it), rl = raterList(it), al = reasonList(it), rv = it.rater.verdict;
  const rGap = s.r_agree === false ? reasonGap(rl, s.r_reasons, s.r_other) : '';
  const aGap = s.a_agree === false ? reasonGap(al, s.a_reasons, s.a_other) : '';
  const q1Done = s.r_agree === true || (s.r_agree === false && !!s.r_verdict && !rGap);
  const qaDone = s.a_agree === true || (s.a_agree === false && !aGap);
  const phys = s.r_agree === true ? rv : s.r_agree === false ? (s.r_verdict === 'same' ? rv : (s.r_verdict || '')) : '';
  const complete = q1Done && s.revealed && qaDone;
  // gc.js gapInfo: the first place still unanswered [message key, the control that gets the focus]
  const gap = s.r_agree !== true && s.r_agree !== false ? ['gc.err.q1', '#gcQ1 [data-q1]']
    : s.r_agree === false && !s.r_verdict ? ['gc.err.q1verdict', '#gcQ1 [data-q1v]']
    : rGap === 'other' ? ['gc.err.other', '#gcQ1o'] : rGap ? ['gc.err.q1reason', '#gcQ1 [data-q1r]']
    : s.a_agree !== true && s.a_agree !== false ? ['gc.err.q2', '#gcQ2 [data-q2]']
    : aGap === 'other' ? ['gc.err.other', '#gcQ2o'] : aGap ? ['gc.err.q2reason', '#gcQ2 [data-q2r]'] : null;
  // gc.js qaConflict: question 2 agreed but at odds with question 1 (a notice under question 2, never a block)
  const note = s.a_agree !== true || !q1Done ? '' : phys && phys !== it.final ? 'verdict' : it.audits[0].mark === 'ok' && s.r_agree === false ? 'basis' : '';
  return { kind, rl, al, q1Done, qaDone, phys, complete, gap, note, pending: !q1Done ? 1 : (!s.revealed || !qaDone) ? 2 : 0 };
}
// one answer act on the simulation; returns true when it opened the AI audit (gc.js maybeReveal; pre = question 1 at that moment)
function simAct(it, s, a) {   // a = ['q1', bool] | ['q1v', id] | ['q1r', code] | ['q1o', text] | ['q2', bool] | ['q2r', code] | ['q2o', text]
  const [t, v] = a;
  if (t === 'q1') { if (s.r_agree !== v) { if (s.r_agree !== null) s.changes++; s.r_agree = v; } }
  else if (t === 'q1v') {
    if (s.r_agree === false && s.r_verdict !== v && (v === 'same' || (VERDICT_IDS.includes(v) && v !== it.rater.verdict))) { if (s.r_verdict) s.changes++; s.r_verdict = v; }
  } else if (t === 'q1r' || t === 'q2r') {   // a reason picked or dropped (several at once; no change counted — gc.js toggleReason)
    const q1 = t === 'q1r', list = q1 ? raterList(it) : reasonList(it), key = q1 ? 'r_reasons' : 'a_reasons';
    if ((q1 ? s.r_agree : s.a_agree) === false && list.some(r => r.id === v)) {
      const cur = pickedOf(list, s[key]);
      s[key] = pickedOf(list, cur.includes(v) ? cur.filter(x => x !== v) : cur.concat([v]));
    }
  } else if (t === 'q1o') s.r_other = v;
  else if (t === 'q2o') s.a_other = v;
  else if (t === 'q2') { if (s.revealed && s.a_agree !== v) { if (s.a_agree !== null) s.changes++; s.a_agree = v; } }
  if (s.revealed) return false;
  const st = simState(it, s);
  if (!st.q1Done) return false;
  s.revealed = true; s.pre = { r_agree: s.r_agree, phys: st.phys };
  return true;
}

// answer plans (the run's offset starts every rotation elsewhere): question 1 agreed on every third judgment, otherwise disagreed with
// a verdict option rotating per AI-rater verdict ('same' and each other verdict) and 1–3 reasons rotating through the whole list
// (기타 with its text); question 2 per audit kind a rotation through 'agree' and every reason, a second reason on every other
// disagreement; gap walks (each message in the order the app asks); changed answers (agree ↔ disagree first, another verdict
// first, a reason picked and dropped again, question 1 changed after the audit opened → pre_audit_* and the conflict notice)
function makePlanner(offset) {
  const cnt = { q1: offset, rr: offset * 2, rv: { met: offset, deducted: offset, not_applicable: offset }, a: { ok: offset, minor: offset, major: offset } };
  return function plan(it, K) {
    const kind = auditKind(it), rl = raterList(it).map(r => r.id), al = reasonList(it).map(r => r.id), rv = it.rater.verdict;
    const walk = K === 1 || K % 4 === 1, q1 = [], q2 = [], after = [];
    const reasons = (codes, q) => {   // '기타' first (its text field gets the focus; the 기타 gap walked), then the others
      const out = [], tag = 'q' + q, uniq = [...new Set(codes)];
      if (uniq.includes('other')) {
        out.push([tag + 'r', 'other']);
        if (walk) out.push(['gap', 'gc.err.other']);
        out.push([tag + 'o', `e2e 기타 의견 질문${q} ${K} ${it.element}`]);
      }
      uniq.filter(c => c !== 'other').forEach(c => out.push([tag + 'r', c]));
      return out;
    };
    if (walk) q1.push(['gap', 'gc.err.q1']);
    const r1 = cnt.q1++ % 3 === 0 ? 'agree' : 'disagree';
    if (r1 === 'agree') {
      if (K % 5 === 2) q1.push(['q1', false]);
      q1.push(['q1', true]);
    } else {
      if (K % 5 === 2) q1.push(['q1', true]);   // agreed first: the audit opens at once (pre_audit = agree), then disagreed
      q1.push(['q1', false]);
      if (walk) q1.push(['gap', 'gc.err.q1verdict']);
      const opts = q1Opts(it), v = opts[cnt.rv[rv]++ % opts.length];
      if (K % 3 === 0) q1.push(['q1v', opts.find(o => o !== v)]);
      q1.push(['q1v', v]);
      if (walk) q1.push(['gap', 'gc.err.q1reason']);
      const codes = [];
      for (let x = 0; x < 1 + (K % 3); x++) codes.push(rl[cnt.rr++ % rl.length]);
      if (K % 7 === 3) { const extra = rl.find(c => !codes.includes(c) && c !== 'other'); if (extra) q1.push(['q1r', extra], ['q1r', extra]); }   // picked, dropped
      q1.push(...reasons(codes, 1));
    }
    if (walk) q2.push(['gap', 'gc.err.q2']);
    const opts2 = ['agree'].concat(al), f2 = opts2[cnt.a[kind]++ % opts2.length];
    if (f2 === 'agree') {
      if (K % 5 === 4) q2.push(['q2', false]);
      q2.push(['q2', true]);
    } else {
      if (K % 5 === 4) q2.push(['q2', true]);
      q2.push(['q2', false]);
      if (walk) q2.push(['gap', 'gc.err.q2reason']);
      const codes = [f2];
      if (K % 2 === 0) { const nx = al[(al.indexOf(f2) + 1) % al.length]; if (nx && nx !== f2) codes.push(nx); }   // several reasons at once
      q2.push(...reasons(codes, 2));
    }
    // question 1 changed after the audit opened (and after question 2): pre_audit_* keep the earlier answer
    if (K % 6 === 5) {
      if (r1 === 'agree') after.push(['q1', false], ['q1v', 'same'], ['q1r', 'support']);
      else after.push(['q1', true]);
    }
    return { r1, f2, acts: q1.concat(q2, after) };
  };
}
// coverage over the three preview chains (final answers as sent): rater codes, kind × audit answer, AI-rater verdict × question-1 verdict
const COVER = { raterCodes: new Set(), auditPairs: new Set(), q1: new Set(), multiR: 0, multiA: 0, notes: new Set(), flips: 0,
  items: new Set(), blocks: new Set(), chains: new Set(), tglItems: new Set() };
// evidence coverage over the three preview chains: judgments whose evidence was checked before / after question 1 (id:pre, id:post),
//   ③ → ② pointers clicked, the 지침 기준 quote of EV_S3_CRIT shown with its label in ② 「인용 출처」 (S3)
Object.assign(COVER, { ev: new Set(), go: new Set(), s3crit: false });

// ---------------------------------------------------------------------------------------------------------------------------
// Evidence oracle (set v7, site v7.1): what ①, ② 「감점 기준」 / 「인용 출처」, ③ 「인용 출처」 and the two 「① 답변에 표시되지 않은
//   인용」 lists must show, computed from the DATA alone (gc_items.js + cases.js) by the rules of docs/GC_CONTRACT.md "Judgment screen
//   (site v7.1)" / "Evidence toggles (v7.1)" — written independently of gc/gc.js (no code shared; a scratch comparison over all 118
//   judgments agreed). Quotes are found with whitespace / quote-mark differences ignored ('...' = '…', each '…' piece of ≥ 4
//   characters, every occurrence) in guideline passages, the criterion and prescription tables, word for word in the answers (≥ 4
//   characters to mark, ≥ 2 to place).
// ---------------------------------------------------------------------------------------------------------------------------
const ALL_Q_O = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4'];
// text without whitespace differences and with straight quote marks; idx[i] = the place of character i in the original
function evNorm(str) {
  const s = String(str == null ? '' : str);
  let o = '';
  const idx = [];
  let gap = false;
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (/\s/.test(ch)) { gap = o.length > 0; continue; }
    if (gap) { o += ' '; idx.push(i - 1); gap = false; }
    if (ch === '“' || ch === '”') ch = '"';
    else if (ch === '‘' || ch === '’') ch = "'";
    o += ch; idx.push(i);
  }
  return { s: o, idx };
}
// the places [[from, to)] of quote q in text (quote marks / whitespace ignored; '...' = '…'; each '…' piece of ≥ 4 characters, every
// occurrence)
function evSpans(text, q) {
  const N = evNorm(text), out = [];
  String(q == null ? '' : q).replace(/\.{3}/g, '…').split('…').forEach(piece => {
    const p = evNorm(piece).s.trim();
    if (p.length < 4) return;
    for (let at = N.s.indexOf(p); at >= 0; at = N.s.indexOf(p, at + p.length)) out.push([N.idx[at], N.idx[at + p.length - 1] + 1]);
  });
  return out;
}
const evNQ = (q) => evNorm(String(q == null ? '' : q).replace(/\.{3}/g, '…')).s.trim();
// one flag per character ('r' AI 채점, 'a' AI 감사, 'b' both, '-' none) over the non-space characters of text
function evFlags(text, rr, ar) {
  const s = String(text == null ? '' : text), f = new Array(s.length).fill(0);
  (rr || []).forEach(([a, b]) => { for (let i = a; i < b; i++) f[i] |= 1; });
  (ar || []).forEach(([a, b]) => { for (let i = a; i < b; i++) f[i] |= 2; });
  let o = '';
  for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) o += '-rab'[f[i]];
  return o;
}
const evStrip = (s) => String(s == null ? '' : s).replace(/\s+/g, '');
// the number of separate marked places (overlapping or touching ones count once)
function evRuns(ranges) {
  const f = [];
  (ranges || []).forEach(([a, b]) => { for (let i = a; i < b; i++) f[i] = 1; });
  let n = 0;
  for (let i = 0; i < f.length; i++) if (f[i] && !f[i - 1]) n++;
  return n;
}
// where a reference points (its label; a guideline reference = 'seg' or a '가이드라인 …' label)
function evRefKind(x) {
  const l = String((x && x.label) || '');
  if (Array.isArray(x && x.seg) || /^가이드라인/.test(l)) return 'guide';
  if (/^CDSS 답변/.test(l)) return 'answer';
  if (/^채점 항목/.test(l)) return 'crit';
  if (/^환자 기록/.test(l)) return 'patient';
  return 'other';
}
const evOwnLabel = (x, it, what) => { const m = String((x && x.label) || '').match(new RegExp(`^채점 항목(?: (\\S+))? ${what}$`)); return !!m && (!m[1] || m[1] === it.element); };
// 지침 기준 of this element (the rubric's Korean guideline criterion) — S3
const evRubricGuide = (x, it) => evOwnLabel(x, it, '지침 기준');
// a quote of this element's 감점 기준: its label says so (a 지침 기준 quote never, even when its words stand in the criterion — S3: the
// AI's label must stay visible, the audit may object to it)
const evCritQuote = (x, it) => !!(x && x.quote) && evOwnLabel(x, it, '감점 기준');
const evSegs = (it) => (it && it.source && it.source.quote ? String(it.source.quote).split(' … ') : []);
// clause numbers of the criterion: '(가)' '(1)' '①' that head a clause (a space after it; not after '·' '[' '(' '–' '~', an element id
// (+ 의) or '여기' (+ 의))
const EV_CLAUSE = /\((?:[0-9]{1,2}|[가-하])\)|[①-⑳]/g;
function evHeads(crit) {
  const s = String(crit || ''), out = [];
  for (const m of s.matchAll(EV_CLAUSE)) {
    const before = s.slice(0, m.index), next = s[m.index + m[0].length];
    if (next === undefined || !/\s/.test(next)) continue;
    if (/[·[(–~]\s*$/.test(before) || /Q[0-9]\.[0-9]+-[0-9]+\s*(?:의\s*)?$/.test(before) || /여기\s*(?:의\s*)?$/.test(before)) continue;
    out.push({ at: m.index, lab: m[0], fam: /^\([0-9]/.test(m[0]) ? 'n' : /^\(/.test(m[0]) ? 'k' : 'c' });
  }
  return out;
}
// the clause numbers a reason / opinion names for this element (not the ones right after another element's id)
function evNamed(text, element) {
  const s = String(text || ''), out = [];
  for (const m of s.matchAll(EV_CLAUSE)) {
    const e = /(Q[0-9]\.[0-9]+-[0-9]+)\s*(?:의\s*)?$/.exec(s.slice(0, m.index));
    if (e && e[1] !== element) continue;
    if (!out.includes(m[0])) out.push(m[0]);
  }
  return out;
}
// the part a named number heads (only when it heads exactly one clause): to the next head of its kind or the end of its sentence
function evClauses(crit, labels) {
  const s = String(crit || ''), heads = evHeads(s), out = [];
  labels.forEach(lab => {
    const hs = heads.filter(h => h.lab === lab);
    if (hs.length !== 1) return;
    const h = hs[0];
    let end = s.length;
    heads.forEach(o => { if (o.fam === h.fam && o.at > h.at && o.at < end) end = o.at; });
    const dot = s.slice(h.at, end).search(/[.!?](?=\s|$)/);
    if (dot >= 0) end = h.at + dot + 1;
    out.push([h.at, end]);
  });
  return out;
}
// marks in ② 「감점 기준」 of one side: its 감점 기준 quotes (found → marks, else listed as not found) + the clauses its text names
function evCritMarks(it, refs, text) {
  const crit = String(it.criterion || ''), ranges = [], miss = [];
  (refs || []).forEach(x => {
    if (!evCritQuote(x, it)) return;
    const sp = evSpans(crit, x.quote);
    if (sp.length) ranges.push(...sp); else if (!miss.includes(x.quote)) miss.push(x.quote);
  });
  ranges.push(...evClauses(crit, evNamed(text, it.element)));
  return { ranges, miss };
}
// the passages (index k of the element's guideline excerpts) a guideline / 지침 기준 quote stands for: its 'seg' (guideline) else
// the passages that hold it
function evPsgOf(it, x) {
  const segs = evSegs(it);
  let ks = evRefKind(x) === 'guide' && Array.isArray(x.seg) ? x.seg.filter(k => k >= 0 && k < segs.length) : [];
  if (!ks.length) ks = segs.map((sg, k) => (evSpans(sg, x.quote).length ? k : -1)).filter(k => k >= 0);
  return ks;
}
// 「인용 출처」 of one side (who 'r' = ② AI 채점, 'a' = ③ AI 감사), in reference order:
//   { t: 'psg', k, qs } one entry per passage · { t: 'nf', x } a guideline quote in no passage · { t: 'quote', x, kind } patient record /
//   other element / 지침 기준 not placed / anything else · { t: 'text', x } a reference without a quote · ③: { t: 'go', key } first
//   ('crit' when the audit marks the criterion, then 'r' when a passage is also ②'s — shown there only)
function evCiteList(it, who) {
  const refs = who === 'r' ? (it.rater.refs || []) : (it.audits[0].refs || []);
  const list = [], byK = {};
  refs.forEach(x => {
    if (!x.quote) { if (x.text || x.label) list.push({ t: 'text', x }); return; }
    const kind = evRefKind(x);
    if (kind === 'answer' || evCritQuote(x, it)) return;
    const rg = evRubricGuide(x, it);
    if (kind !== 'guide' && !rg) { list.push({ t: 'quote', x, kind }); return; }
    const ks = evPsgOf(it, x);
    if (!ks.length) { list.push(rg ? { t: 'quote', x, kind } : { t: 'nf', x }); return; }
    ks.forEach(k => {
      if (!byK[k]) list.push(byK[k] = { t: 'psg', k, qs: [] });
      if (!byK[k].qs.includes(x.quote)) byK[k].qs.push(x.quote);
    });
  });
  if (who !== 'a') return list;
  const rK = new Set(evCiteList(it, 'r').filter(e => e.t === 'psg').map(e => e.k));
  const own = list.filter(e => !(e.t === 'psg' && rK.has(e.k)));
  const cm = evCritMarks(it, it.audits[0].refs, it.audits[0].explanation);
  return [].concat(String(it.criterion || '').trim() && (cm.ranges.length || cm.miss.length) ? [{ t: 'go', key: 'crit' }] : [],
    own.length < list.length ? [{ t: 'go', key: 'r' }] : [], own);
}
// the audit's quotes of a passage ② shows (green there once the audit is open): { k: [quote] }
function evShared(it) {
  const res = {};
  (it.audits[0].refs || []).forEach(x => {
    if (!x.quote || evRefKind(x) === 'answer' || evCritQuote(x, it)) return;
    if (evRefKind(x) !== 'guide' && !evRubricGuide(x, it)) return;
    evPsgOf(it, x).forEach(k => { (res[k] = res[k] || []); if (!res[k].includes(x.quote)) res[k].push(x.quote); });
  });
  return res;
}
// what one entry shows: psg → the passage with the marks (flags) and the quotes it cannot mark; others → their quote
function evEntryView(it, e, who, open) {
  if (e.t === 'go') return { go: e.key };
  if (e.t === 'text') return { text: e.x.text || e.x.label };
  if (e.t !== 'psg') return { cq: [e.x.quote], nf: e.t === 'nf', pt: e.kind === 'patient' };
  const txt = evSegs(it)[e.k] || '', mine = [], qa = who === 'r' && open ? (evShared(it)[e.k] || []) : [], aa = [], un = [];
  e.qs.forEach(q => { const sp = evSpans(txt, q); if (sp.length) mine.push(...sp); else un.push([who, q]); });
  qa.forEach(q => { const sp = evSpans(txt, q); if (sp.length) aa.push(...sp); else un.push(['a', q]); });
  return { psg: evStrip(txt), flags: who === 'a' ? evFlags(txt, [], mine) : evFlags(txt, mine, aa), un, nr: who === 'a' ? 0 : evRuns(mine), na: who === 'a' ? 0 : evRuns(aa) };
}
// ---- ① CDSS 답변 and 「① 답변에 표시되지 않은 인용」
function evAnswer(out, combo, q) {
  const a = out.combinations[combo - 1].answers[q];
  return a && typeof a === 'object' ? { text: a.answer || '', callout: a.next_visit || '' } : { text: a == null ? '' : String(a), callout: '' };
}
const evHas = (ap, q) => ap.text.includes(q) || ap.callout.includes(q);
// the question of this combination whose answer holds quote q word for word ('here' = this judgment's question), else ''
function evFind(out, it, q) {
  q = String(q || '').trim();
  if (q.length < 2) return '';
  if (evHas(evAnswer(out, it.combo, it.question), q)) return 'here';
  return ALL_Q_O.find(x => x !== it.question && evHas(evAnswer(out, it.combo, x), q)) || '';
}
// exact marks (quotes of ≥ 4 characters, every occurrence) over one text
function evMarks(text, qs) {
  const out = [];
  (qs || []).forEach(q => { q = String(q || '').trim(); if (q.length < 4) return; for (let k = text.indexOf(q); k >= 0; k = text.indexOf(q, k + q.length)) out.push([k, k + q.length]); });
  return out;
}
// the AI rater's quotes for ① (its quotes + the quotes of its CDSS-answer references) and the audit's (its answer references)
const evRQ = (it) => (it.rater.quotes || []).concat((it.rater.refs || []).filter(x => x.quote && /^CDSS 답변/.test(x.label || '')).map(x => x.quote));
const evAQ = (it) => (it.audits[0].refs || []).filter(x => x.quote && evRefKind(x) === 'answer').map(x => x.quote);
// ① as the physician sees it: the answer (callout + text flags), the other answers of this combination that hold a quote (in question
// order, with their flags), the heading of that list and the legend
function evStep1(it, out, open) {
  const rq = evRQ(it), aq = open ? evAQ(it) : [];
  const body = (ap) => ({ callout: ap.callout ? evFlags(ap.callout, evMarks(ap.callout, rq), evMarks(ap.callout, aq)) : null,
    text: evFlags(ap.text, evMarks(ap.text, rq), evMarks(ap.text, aq)) });
  const hit = new Set(), by = { r: false, a: false };
  [['r', rq], ['a', aq]].forEach(([w, qs]) => qs.forEach(q => { const l = evFind(out, it, q); if (l && l !== 'here') { hit.add(l); by[w] = true; } }));
  const others = ALL_Q_O.filter(q => hit.has(q));
  const parts = [evAnswer(out, it.combo, it.question)].concat(others.map(q => evAnswer(out, it.combo, q)));
  const has = (qs) => parts.some(ap => qs.some(q => { q = String(q || '').trim(); return q.length >= 4 && evHas(ap, q); }));
  return { body: body(parts[0]), others: others.map((q, i) => ({ q, ...body(parts[i + 1]) })), citedK: others.length ? (by.r && by.a ? 'gc.ans.citedBoth' : by.r ? 'gc.ans.citedR' : 'gc.ans.citedA') : null,
    legR: has(rq), legA: has(aq) };
}
// the strings of a prescription table row (only what the table shows: drug, class, 'drug (class)', dose, frequency,
// 'dose · frequency', titration, alternatives — nothing stitched from several cells)
function evRxTexts(rx) {
  const v = (s) => { s = String(s == null ? '' : s).trim(); return s && !/^[-–—]+$/.test(s) ? s : ''; };
  const d = v(rx.drug), c = v(rx.class), ds = v(rx.dose), f = v(rx.frequency);
  return [d, c, c ? `${d} (${c})` : '', ds, f, ds && f ? `${ds} · ${f}` : '', v(rx.titration), v(rx.alternatives)]
    .filter(Boolean).map(s => evNorm(s).s);
}
// is quote q a phrase of combination c's prescription table (each '…' piece ≥ 4 characters, inside the cells of one drug)?
function evInRx(out, c, q) {
  const cb = out.combinations[c - 1], parts = evNQ(q).split('…').map(p => p.trim()).filter(Boolean);
  if (!cb || !parts.length || parts.some(p => p.length < 4)) return false;
  return (cb.prescription || []).some(rx => { const f = evRxTexts(rx); return parts.every(p => f.some(s => s.includes(p))); });
}
// the quotes of a list that ① cannot mark (in no answer of this combination), with where they are: [{ q, key, vars, cls }]
function evMissList(it, out, xs) {
  const res = [], seen = new Set(), n = out.combinations.length;
  xs.forEach(x => {
    const q = String(x.q || '').trim(), nq = evNQ(q);
    if (!q || seen.has(nq) || evFind(out, it, q)) return;
    seen.add(nq);
    let loc = null;
    if (q.length >= 4) for (let c = 1; c <= n && !loc; c++) { if (c === it.combo) continue; const qq = ALL_Q_O.find(z => evHas(evAnswer(out, c, z), q)); if (qq) loc = { c, q: qq }; }
    const rxOther = () => { for (let c = 1; c <= n; c++) if (c !== it.combo && evInRx(out, c, q)) return c; return 0; };
    const lab = /처방/.test(x.label || '') ? String(x.label).match(/조합\s*(\d+)/) : null;
    const rc = evInRx(out, it.combo, q) ? it.combo : loc ? 0 : rxOther();
    res.push(rc ? { q, key: 'gc.ak.locRx', vars: { c: rc }, cls: 'other' }
      : loc ? { q, key: 'gc.loc.otherCombo', vars: { c: loc.c, q: loc.q, cur: it.combo }, cls: 'other' }
        : /처방/.test(x.label || '') ? { q, key: 'gc.ak.locRx', vars: { c: lab ? Number(lab[1]) : it.combo }, cls: 'other' }
          : { q, key: 'gc.loc.miss', vars: {}, cls: 'miss' });
  });
  return res;
}
const evAnsRefs = (refs) => (refs || []).filter(x => x.quote && evRefKind(x) === 'answer').map(x => ({ q: x.quote, label: x.label }));
function evMissR(it, out) { return evMissList(it, out, (it.rater.quotes || []).map(q => ({ q })).concat(evAnsRefs(it.rater.refs))); }
function evMissA(it, out) {
  const shown = new Set(evMissR(it, out).map(x => evNQ(x.q)));
  return evMissList(it, out, evAnsRefs(it.audits[0].refs)).filter(x => !shown.has(evNQ(x.q)));
}
// a guideline passage / not-found guideline quote in the list → the panel holds the guideline text (data-guide → opened.source; a 지침
//   기준 entry does not count: it is the rubric's text, not the guideline's)
const evGuide = (list) => list.some(e => e.t === 'psg' || e.t === 'nf');
// the judgments with a 지침 기준 quote (S3) and with an answer quote of a prescription table (S1), from the data
const EV_S3 = Object.values(ITEM).filter(it => (it.rater.refs || []).concat(it.audits[0].refs || []).some(x => x.quote && evRubricGuide(x, it))).map(it => it.id);
const EV_S1 = Object.values(ITEM).filter(it => evMissR(it, outOf(it.unit)).concat(evMissA(it, outOf(it.unit))).some(x => x.key === 'gc.ak.locRx')).map(it => it.id);
const EV_S3_CRIT = 'P011_claude|C3|Q5.1-05';   // its AI rater's 지침 기준 quote stands word for word in the criterion → still a 「인용 출처」 entry with its label

// ---------------------------------------------------------------------------------------------------------------------------
// Live site files (git show <rev>) served through Playwright routes
// ---------------------------------------------------------------------------------------------------------------------------
let LIVE = null;
function liveFiles() {
  if (LIVE) return LIVE;
  const get = (f) => execFileSync('git', ['show', `${LIVE_REV}:${f}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  const JS = 'text/javascript; charset=utf-8';
  const html = get('gc/index.html');
  const cfg = get('gc/gc-config.js').replace(/ENDPOINT:\s*'[^']*'/, `ENDPOINT: '${BASE}/gc-exec'`);
  const map = {
    '/gc/': { body: html, type: 'text/html; charset=utf-8' }, '/gc/index.html': { body: html, type: 'text/html; charset=utf-8' },
    '/gc/gc.js': { body: get('gc/gc.js'), type: JS }, '/gc/gc.css': { body: get('gc/gc.css'), type: 'text/css; charset=utf-8' },
    '/gc/gc-config.js': { body: cfg, type: JS }, '/i18n/gc.js': { body: get('i18n/gc.js'), type: JS },
    '/assets/features.js': { body: get('assets/features.js'), type: JS }
  };
  LIVE = { map, ver: (cfg.match(/APP_VERSION:\s*'([^']+)'/) || [])[1] || '' };
  return LIVE;
}
async function useLive(ctx) {
  const L = liveFiles();
  const match = (u) => !!L.map[u.pathname];
  await ctx.route(match, (route) => {
    const f = L.map[new URL(route.request().url()).pathname];
    return route.fulfill({ status: 200, contentType: f.type, body: f.body, headers: { 'cache-control': 'no-store' } });
  });
  return match;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Run context
// ---------------------------------------------------------------------------------------------------------------------------
const RESULTS = [];
function makeRun(name) {
  const R = { name, passed: 0, failed: 0, fails: [], notes: [], shotN: 0, refN: 0, posts: [], dialogs: [], lang: 'ko' };
  R.ok = () => { R.passed++; };
  R.fail = (m) => { R.failed++; R.fails.push(m); console.log(`  [${name}] ✗ ${m}`); };
  R.check = (cond, m) => { if (cond) R.ok(); else R.fail(m); return !!cond; };
  R.note = (m) => { R.notes.push(m); };
  R.log = (m) => console.log(`  [${name}] ${m}`);
  RESULTS.push(R);
  return R;
}

async function newContext(browser, R, dev, o = {}) {
  const base = dev === 'desktop' ? { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 } : { ...devices[dev] };
  const ctx = await browser.newContext({ ...base, locale: 'ko-KR', acceptDownloads: true, colorScheme: o.colorScheme || 'light' });
  await ctx.addInitScript(({ theme, lang }) => {
    try { if (!localStorage.getItem('t2d:lang') && lang) localStorage.setItem('t2d:lang', lang); if (theme) localStorage.setItem('t2d:theme', theme); } catch (_) {}
  }, { theme: o.theme || null, lang: o.noLang ? null : 'ko' });
  R.ctx = ctx; R.dev = dev; R.theme = o.theme || o.colorScheme || 'light';
  return ctx;
}
function watchPage(R, page) {
  page.on('pageerror', e => R.fail(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'warning' && /\[i18n\]/.test(m.text())) { R.fail(m.text()); return; }
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/jsdelivr|fonts\.|pretendard/i.test(url + m.text())) return;   // the web-font CDN may be unreachable
    if (R.ignoreConsole && R.ignoreConsole.test(url + ' ' + m.text())) return;   // requests a run fails on purpose
    R.fail(`console error: ${m.text()} ${url}`);
  });
  page.on('request', r => {
    const u = r.url();
    if (!/\/gc-exec(\?|$)|script\.google(usercontent)?\.com/.test(u)) return;
    if (!BACKEND && !R.allowSend) R.fail(`preview session sent ${r.method()} ${u}`);
    else if (r.method() === 'POST') { try { R.posts.push(JSON.parse(r.postData() || '{}')); } catch (_) {} }
  });
  page.on('dialog', async d => {
    R.dialogs.push({ type: d.type(), msg: d.message() });
    if (R.holdDialog) { R.holdDialog = false; R.heldDialog = d; return; }   // left open: the run answers it later (a late confirm)
    try { if (R.dismissNext) { R.dismissNext = false; await d.dismiss(); } else await d.accept(); } catch (_) {}
  });
  return page;
}
async function newPage(browser, R, dev, o = {}) {
  const ctx = await newContext(browser, R, dev, o);
  const page = watchPage(R, await ctx.newPage());
  R.page = page;
  return page;
}

const S = (page) => page.evaluate(() => {
  const A = window.__GC_APP__, s = A && A.state();
  if (!s) return null;
  const steps = A.steps(), st = steps[s.stepIdx] || {};
  const it = (s.screen === 'eval' && st.i >= 0 && s.order) ? window.GC_DATA.units[s.order[st.u]].items[st.i] : null;
  const cp = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
  return {
    screen: s.screen, stepIdx: s.stepIdx, u: st.u, i: st.i, c: !!st.c, g: st.g || 0, itemId: it ? it.id : null, review: s.review,
    k: steps.slice(0, s.stepIdx + 1).filter(x => x.i >= 0).length, nItems: steps.filter(x => x.i >= 0).length, nSteps: steps.length,
    part: s.part, order: s.order, session_id: s.session_id, seq_index: s.seq_index, seq_source: s.seq_source, is_test: s.is_test,
    preview: !!s.preview, resumes: s.metrics.resumes, set_id: s.set_id, linked: s.linked_session_id, done_parts: s.done_parts,
    session_ordinal: s.session_ordinal, consent: cp(s.consent), evaluator_id: s.evaluator_id, entry: cp(s.entry), audit_pattern: s.audit_pattern,
    choices: cp(s.choices || {}), picks: cp(s.picks || {}), j: it ? cp(s.judgments[it.id] || null) : null,
    outbox: (s.outbox || []).length, outboxActions: (s.outbox || []).map(p => p.action), net: cp(s.net),
    gcSet: window.GC_DATA && window.GC_DATA.set_id, asking: A.asking ? A.asking() : false
  };
});
const outboxOf = (page) => page.evaluate(() => JSON.parse(JSON.stringify((window.__GC_APP__.state() || {}).outbox || [])));
const lsGet = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);
const ssGet = (page, k) => page.evaluate((key) => sessionStorage.getItem(key), k);
// the restart info of this device (localStorage, one record per kind — finding EF9): real sessions gc:restart:v2, preview sessions
//   gc:preview:restart:v2; { at, of, ev, pf: { name, fields, part, set_id, cont?, changed? } }
const RS_REAL = 'gc:restart:v2', RS_PREVIEW = 'gc:preview:restart:v2';
const rsGet = async (page, preview) => JSON.parse((await lsGet(page, preview ? RS_PREVIEW : RS_REAL)) || 'null');
const toastText = (page) => page.$eval('#toast', e => (e.hidden ? '' : e.textContent)).catch(() => '');
const isoOk = (x) => typeof x === 'string' && !isNaN(Date.parse(x));
const numOk = (x) => typeof x === 'number' && isFinite(x) && x >= 0;

async function shot(R, label, full = false) {
  R.shotN++;
  const f = path.join(OUT, `${R.name}_${String(R.shotN).padStart(3, '0')}_${label.replace(/[^\w.-]+/g, '_')}.png`);
  try { await R.page.screenshot({ path: f, fullPage: full }); } catch (e) { R.note(`screenshot ${label}: ${e.message}`); }
}

// every screen: horizontal scroll, blinding (visible text, labels, title), theme, language
async function checkScreen(R, label) {
  const r = await R.page.evaluate(({ src, flags, fre }) => {
    const re = new RegExp(src, flags);
    const txt = document.body.innerText;
    const m = txt.match(re), fm = txt.match(new RegExp(fre));
    const attrs = [];
    document.querySelectorAll('[aria-label], [title], [placeholder]').forEach(el => {
      ['aria-label', 'title', 'placeholder'].forEach(a => { const v = el.getAttribute(a); if (v && re.test(v)) attrs.push(v.slice(0, 60)); });
    });
    // the top bar: the visible pieces (brand mark, progress label, patient button, language/theme) never overlap (a phone of 360–414 px
    //   on the choice screen overlapped the progress label on the brand mark before 2026-12-06)
    const box = (sel) => { const e = document.querySelector(sel); if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null;
      const b = e.getBoundingClientRect(); return b.width > 0 ? { s: sel, l: b.left, r: b.right } : null; };
    const bar = ['#topbar .brand-mark', '#topbarProgress', '#patientBtn', '#prefsSlot'].map(box).filter(Boolean);
    const overlap = bar.slice(1).map((b, i) => (b.l < bar[i].r - 0.5 ? `${bar[i].s} ${Math.round(bar[i].r)} > ${b.s} ${Math.round(b.l)}` : '')).filter(Boolean);
    return { overlap, sw: document.documentElement.scrollWidth, w: window.innerWidth, blind: m ? m[0] : null,
      ctx: m ? txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') : '', attrs, title: document.title,
      titleHit: re.test(document.title), theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor,
      lang: document.documentElement.lang, field: fm ? txt.slice(Math.max(0, fm.index - 30), fm.index + 40).replace(/\s+/g, ' ') : '' };
  }, { src: BLIND.re.source, flags: BLIND.re.flags, fre: FIELD_RE.source });
  R.check(!r.field, `a rubric field name is visible on ${label}: …${r.field}…`);
  R.check(r.sw <= r.w + 1, `horizontal scroll on ${label}: scrollWidth ${r.sw} > ${r.w}`);
  R.check(!r.overlap.length, `top bar pieces overlap on ${label}: ${r.overlap.join('; ')}`);
  R.check(!r.blind, `blinding: "${r.blind}" visible on ${label} (…${r.ctx}…)`);
  R.check(!r.attrs.length && !r.titleHit, `blinding: attribute/title ${JSON.stringify(r.attrs)} ${r.title} on ${label}`);
  R.check(r.lang === R.lang, `<html lang> ${r.lang} (expected ${R.lang}) on ${label}`);
  const want = R.theme === 'dark' ? 'dark' : 'light';
  R.check(r.theme === want, `data-theme ${r.theme} (expected ${want}) on ${label}`);
  const m = String(r.bg).match(/\d+(\.\d+)?/g);
  if (m) {
    const lum = (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
    R.check(want === 'dark' ? lum < 0.3 : lum > 0.7, `body background ${r.bg} does not match the ${want} theme on ${label}`);
  }
}

async function settleScroll(page) {
  const t0 = Date.now();
  let last = await page.evaluate(() => window.scrollY), same = 0;
  while (Date.now() - t0 < 4000) {
    await sleep(100);
    const y = await page.evaluate(() => window.scrollY);
    if (y !== last) { last = y; same = 0; continue; }
    if (++same >= 3 && Date.now() - t0 >= 450) return;
  }
}

// [다음] while something is missing: stays, shows the message of the first gap, focus on the gap's first control (visible between
// the top bar and the dock), the dock hint (judgments), [다음] marked aria-disabled
async function blocked(R, key, focusSel, hint, label) {
  const page = R.page;
  await sleep(520);   // the app ignores next/back for 450 ms after a screen change
  const before = await S(page);
  await page.evaluate(() => { const t = document.getElementById('toast'); t.hidden = true; t.textContent = ''; });
  await page.click('#dock [data-act="next"]', { force: true });
  await sleep(150);
  const st = await S(page);
  const toast = await toastText(page);
  if (!R.check(st.stepIdx === before.stepIdx && st.screen === before.screen && JSON.stringify(st.choices) === JSON.stringify(before.choices),
    `[${label}] advanced although ${key}`)) return;
  R.check(toast === T(key), `[${label}] toast "${toast}" (expected "${T(key)}")`);
  const foc = await page.evaluate((sel) => { const a = document.activeElement; return !!(a && a.matches && a.matches(sel)); }, focusSel);
  R.check(foc, `[${label}] focus not on ${focusSel} after ${key}`);
  if (hint) {
    const h = await page.evaluate(() => { const b = document.querySelector('#dock [data-act="to-q"]'); return b ? b.textContent : null; });
    R.check(h === hint + ' ↑', `[${label}] dock hint "${h}" (expected "${hint} ↑")`);
  }
  const dis = await page.evaluate(() => { const b = document.querySelector('#dock [data-act="next"]'); return b && b.getAttribute('aria-disabled'); });
  R.check(dis === 'true', `[${label}] [다음] not marked aria-disabled while ${key}`);
  await settleScroll(page);
  const v = await page.evaluate(() => {
    const a = document.activeElement, r = a.getBoundingClientRect(), tb = document.getElementById('topbar').getBoundingClientRect();
    const dock = document.getElementById('dock');
    const dTop = dock && dock.innerHTML && getComputedStyle(dock).position === 'fixed' ? dock.getBoundingClientRect().top : window.innerHeight;
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), tb: Math.round(tb.bottom), dock: Math.round(dTop) };
  });
  R.check(v.top >= v.tb - 2 && v.bottom <= v.dock + 2, `[${label}] after ${key} the focused control is outside the visible area: ${v.top}–${v.bottom}, visible ${v.tb}–${v.dock}`);
}

// the app ignores next/back for 450 ms after each screen change — act like a person; fail fast when [다음] is disabled
async function clickAct(R, act, label) {
  const page = R.page;
  const before = await S(page);
  await sleep(520);
  const dis = await page.evaluate((a) => { const b = document.querySelector(`#dock [data-act="${a}"]`); return b ? b.getAttribute('aria-disabled') : 'missing'; }, act);
  if (dis === 'true' || dis === 'missing') {
    const toast = await toastText(page);
    throw new Error(`[${label}] [${act}] is ${dis === 'missing' ? 'missing' : 'disabled'} (toast "${toast}")`);
  }
  await page.click(`#dock [data-act="${act}"]`);
  await page.waitForFunction(b => { const s = window.__GC_APP__.state(); return s.screen !== b.screen || s.stepIdx !== b.stepIdx; },
    { screen: before.screen, stepIdx: before.stepIdx }, { timeout: 8000 });
  // a new screen: every toggle closed again (E5 — the panel left open on the judgment just left must not follow)
  if (R.keep && R.keep.left && R.pnl && R.pnl.id === R.keep.id && Object.keys(AK_PNL).some(k => R.pnl[k])) R.keep.pending = true;
  R.pnl = null;
}
const clickNext = (R, label) => clickAct(R, 'next', label);
const clickBack = (R, label) => clickAct(R, 'back', label);

// ---------------------------------------------------------------------------------------------------------------------------
// Start screen
// ---------------------------------------------------------------------------------------------------------------------------
async function fillProfile(R) {
  const page = R.page;
  await page.fill('#evName', 'E2E 검증자');
  const fields = await page.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#profileFields .seg[data-field="${f}"] button >> nth=${(i + 1) % 3}`);
  if (await page.$('#evConsent')) await page.check('#evConsent');
}
// site gc-v11.7 (PI 2026-12-22): ?restart=1 (the landing card) on a session in progress asks 이어서 하기 / 처음부터 다시 하기 first.
//   처음부터 다시 하기 + the confirm (accepted by the page's dialog handler) = the former card result (blank start screen, restart_of)
async function cardAskRestart(R, page, label) {
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  R.check(!!(await lsGet(page, 'gc:state:v2')), `[${label}] ?restart=1 asks first: the session is still stored`);
  await page.click('#restartBtn');
}
// the start screen after the landing card (?restart=1, PI 「완전 초기화」): blank — no name, no profile answer, consent unchecked, no
// Part selected or marked done, no 「검증 방식이 바뀌었습니다」, no parked-session card, no continuation notice
async function checkBlankStart(R, label) {
  const page = R.page;
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  const b = await page.evaluate(() => ({
    name: document.getElementById('evName') ? document.getElementById('evName').value : null,
    picked: document.querySelectorAll('#profileFields .seg button[aria-checked="true"]').length,
    consent: document.getElementById('evConsent') ? document.getElementById('evConsent').checked : null,
    changed: !!document.getElementById('changedNote'), parked: !!document.getElementById('parkedCard'),
    notices: Array.from(document.querySelectorAll('#evaluatorCard .notice')).map(e => e.textContent.trim())
  }));
  R.check(b.name === '' && b.picked === 0 && b.consent === false && !b.changed && !b.parked && !b.notices.length,
    `[${label}] the start screen is not blank: ${JSON.stringify(b)}`);
  await checkPicker(R, { selected: '', done: [], label: `${label} start` });
}
// a blank start screen filled in: the name 'E2E 검증자', profile, consent and the Part
async function fillStart(R, part) {
  await fillProfile(R);
  await R.page.click(`[data-part="${part}"]`);
}
// the restart record after the card: only the analysis link (of, ev) and the name to compare (never shown)
function blankRec(rec) {
  const pf = rec.pf || {};
  return pf.blank === true && Object.keys(pf).sort().join() === 'blank,name';
}
async function pickerInfo(page) {
  return page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return {
      groups: Array.from(document.querySelectorAll('#evaluatorCard .gc-pgroup')).map(g => ({
        k: g.querySelector('.gc-pgroup-k') ? g.querySelector('.gc-pgroup-k').textContent : null,
        cards: Array.from(g.querySelectorAll('.part-card')).map(c => ({
          id: c.getAttribute('data-part'), top: c.querySelector('.pc-top b').textContent, n: c.querySelector('.pc-n').textContent,
          sub: c.querySelector('.pc-sub').textContent, pressed: c.getAttribute('aria-pressed'), disabled: c.disabled, done: !!c.querySelector('.pc-done')
        }))
      })),
      howHidden: !document.getElementById('partHow') || document.getElementById('partHow').hidden,
      howT: tx('#partHow .gc-parthow-t'), howShape: tx('#partHow .gc-parthow-shape'),
      howLi: Array.from(document.querySelectorAll('#partHow ol.gc-ak-how > li')).map(li => li.textContent), letters: tx('#partHow .gc-ak-letters'),
      desc: tx('.hero .desc'), todo: tx('.gc-todo'), main: document.getElementById('main').innerText,
      terms: Array.from(document.querySelectorAll('.gc-ak-intro .gc-ak-term')).map(e => e.textContent),
      legend: Array.from(document.querySelectorAll('.gc-ak-intro .gc-legend > div')).map(d => [d.firstElementChild.textContent.trim(), d.lastElementChild.textContent]),
      introLis: document.querySelectorAll('.gc-ak-intro li').length,
      notices: Array.from(document.querySelectorAll('#main .notice')).map(n => n.textContent)
    };
  });
}
const HOW_LI = () => [1, 2, 3].map(n => TX(`gc.ak.how.${n}Html`, { n1: '1', n2: '2' }));
async function checkPicker(R, o) {   // o = { selected, done: [part ids], label }
  const info = await pickerInfo(R.page);
  R.check(info.groups.length === 1 && info.groups[0].k === null, `[${o.label}] Part groups ${JSON.stringify(info.groups.map(g => g.k))} (expected one group without a heading)`);
  const cards = (info.groups[0] || { cards: [] }).cards;
  R.check(cards.map(c => c.id).join() === PARTS.map(p => p.id).join(), `[${o.label}] cards ${cards.map(c => c.id)}`);
  PARTS.forEach(p => {
    const c = cards.find(x => x.id === p.id);
    if (!c) return;
    const done = (o.done || []).includes(p.id);
    R.check(c.top === p.label.ko.replace(/ (\S+)$/, ' $1') && c.n === minText(p) && c.sub === T('gc.ak.part.sub', { p: partPatients(p), u: p.sequences[0].length }),
      `[${o.label}] card ${p.id}: "${c.top}" · "${c.n}" · "${c.sub}"`);
    R.check(c.pressed === String(!done && p.id === o.selected) && c.disabled === done && c.done === done,
      `[${o.label}] card ${p.id} pressed ${c.pressed} disabled ${c.disabled} done ${c.done} (selected ${o.selected || '-'}, done ${o.done || []})`);
  });
  R.check(!/판정\s*\d+\s*건/.test(info.main), `[${o.label}] a judgment count on the start screen`);
  if (o.selected) {
    const p = PART(o.selected);
    // PI 2026-12-06 (concise): no 'patient · models · minutes' line under the title — the Part card above already says it
    R.check(!info.howHidden && info.howT === T('gc.ak.how.title', { part: p.label.ko }) && info.howShape === null,
      `[${o.label}] how-box "${info.howT}" / shape line "${info.howShape}"`);
    R.check(JSON.stringify(info.howLi) === JSON.stringify(HOW_LI()), `[${o.label}] how steps ${JSON.stringify(info.howLi)}`);
    R.check(info.letters === T('gc.ak.lettersNote'), `[${o.label}] how-box note on the model letters "${info.letters}"`);
  } else R.check(info.howHidden, `[${o.label}] how-box shown without a selection`);
  return info;
}

function startUrl(o) {
  const q = new URLSearchParams();
  if (BACKEND) q.set('test', '1'); else q.set('preview', SET);
  q.set('reset', '1');
  q.set('src', 'e2e');
  if (o.urlPart) q.set('part', o.urlPart);
  if (o.lang) q.set('lang', o.lang);
  return `${BASE}/gc/?${q}`;
}

// intro → eligibility → profile → Part → start; returns the session record
async function intro(R, o) {   // o = { part, urlPart, tour, lang }
  const page = R.page;
  await page.goto(startUrl(o));
  await page.waitForSelector('#eligCard');
  await page.waitForFunction(() => window.GC_DATA && window.__GC_APP__);
  const setNow = await page.evaluate(() => window.GC_DATA.set_id);
  if (!R.check(setNow === SET, `the page runs set ${setNow}, not ${SET}${BACKEND ? ' — the server\'s cases/active.json gc_set must be v7' : ''}`)) throw new Error('wrong set');
  if (R.lang === 'ko') {
    const banner = await page.$eval('#testBanner', e => (e.hidden ? '' : e.textContent));
    R.check(banner === T(BACKEND ? 'gc.banner.test' : 'gc.banner.preview'), `test banner "${banner}"`);
  }
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  if (R.lang === 'ko') {
    const info = await checkPicker(R, { selected: o.urlPart || '', label: 'intro' });
    // PI 2026-12-06 (concise): one line of description; 'how it works' = AI 채점 / AI 감사, each with its marks → meaning; no to-do
    //   paragraph, no Reference bullet, no notes
    R.check(info.desc === T('gc.ak.intro.desc') && info.todo === null && info.introLis === 0, `[intro] description / todo / bullets "${info.desc}" / "${info.todo}" / ${info.introLis}`);
    R.check(JSON.stringify(info.terms) === JSON.stringify([TX('gc.ak.intro.raterHtml'), TX('gc.ak.intro.auditHtml')]), `[intro] terms ${JSON.stringify(info.terms)}`);
    const wantLegend = [[vLabel('deducted'), T('gc.ak.legend.deducted')], [vLabel('met'), T('gc.ak.legend.met')],
      ['✓ ' + T('gc.instrument.mark.ok.label'), T('gc.ak.legend.ok')], ['△ ' + T('gc.instrument.mark.minor.label'), T('gc.ak.legend.minor')],
      ['✗ ' + T('gc.instrument.mark.major.label'), T('gc.ak.legend.major')]];
    R.check(JSON.stringify(info.legend.map(r => [r[0].replace(/\s+/g, ' '), r[1]])) === JSON.stringify(wantLegend), `[intro] legend ${JSON.stringify(info.legend)}`);
    await checkScreen(R, 'intro');
    if (o.tour) {
      await shot(R, 'intro', true);
      for (const p of PARTS) { await page.click(`.part-card[data-part="${p.id}"]`); await checkPicker(R, { selected: p.id, label: `picked ${p.id}` }); }
    }
  }
  await fillProfile(R);
  if (!o.urlPart || o.tour) await page.click(`.part-card[data-part="${o.part}"]`);
  if (o.tour) await shot(R, 'intro_filled', true);
  await sleep(200);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  return sessionStarted(R, o);
}

async function sessionStarted(R, o) {
  const s = await S(R.page);
  const p = PART(o.part);
  R.check(s.part === o.part && s.set_id === SET && s.gcSet === SET, `session Part ${s.part} set ${s.set_id} / data ${s.gcSet}`);
  R.check(s.is_test === true && s.preview === !BACKEND, `is_test ${s.is_test} preview ${s.preview}`);
  R.check(p.sequences.some(seq => JSON.stringify(seq) === JSON.stringify(s.order)), `order ${JSON.stringify(s.order)} is not a sequence of Part ${o.part}`);
  R.check(s.c && s.u === 0 && s.stepIdx === 0 && s.nSteps === 4 && s.nItems === 0, `first step: choice ${s.c} u ${s.u} steps ${s.nSteps} items ${s.nItems}`);
  R.check(s.audit_pattern === null, `audit_check session with audit_pattern ${s.audit_pattern}`);
  R.check(!Object.keys(s.choices).length, `choices before the first pick: ${JSON.stringify(s.choices)}`);
  return { part: o.part, order: s.order, sessionId: s.session_id, seq: s.seq_index, evaluatorId: s.evaluator_id, entry: s.entry,
    choice: {}, sim: {}, ans: {}, opened: {}, ord: {}, sent: {}, nBefore: [0], k: 0, items: [], planner: o.planner, cfg: o.cfg || {}, linked: s.linked };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Choice screen (per model)
// ---------------------------------------------------------------------------------------------------------------------------
async function choiceInfo(page) {
  return page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return {
      pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(e => e.textContent), h1: tx('#main h1.gc-h1'), lead: tx('#main p.lead'),
      howto: !!document.querySelector('.gc-ak-howto'), howT: tx('.gc-ak-howto .gc-howto-k b'),
      howLi: Array.from(document.querySelectorAll('.gc-ak-howto ol.gc-ak-how > li')).map(li => li.textContent), letters: tx('.gc-ak-howto .gc-ak-letters'),
      ptH: tx('.gc-ak-pt-h'), summary: !!document.querySelector('.gc-ak-pt > .pt-summary'), more: tx('.gc-ak-pt > details.pt-more > summary'),
      moreOpen: !!document.querySelector('.gc-ak-pt > details.pt-more[open]'), ptRecord: !!document.querySelector('.gc-ak-pt') && document.querySelector('.gc-ak-pt').textContent.length,
      cardsH: tx('#gcPickH'), help: tx('.gc-ak-cards-help'), locked: tx('.gc-ak-locked'),
      notices: Array.from(document.querySelectorAll('#main .notice')).map(n => n.textContent),
      cards: Array.from(document.querySelectorAll('.gc-picks > article.gc-pick')).map(c => {
        const b = c.querySelector('button.gc-pick-btn');
        return { cls: c.className, op: getComputedStyle(c).opacity, k: b && b.getAttribute('data-pick'), pressed: b && b.getAttribute('aria-pressed'), disabled: !!(b && b.disabled),
          ariaDis: b && b.getAttribute('aria-disabled'), no: (c.querySelector('.cc-no') || {}).textContent || null,
          tag: c.querySelector('.gc-pick-tag') ? c.querySelector('.gc-pick-tag').textContent : null, dot: !!c.querySelector('.radio-dot'),
          drugs: Array.from(c.querySelectorAll('.cc-drugs .drug b')).map(x => x.textContent),
          rxSum: (c.querySelector('details.gc-rx > summary') || {}).textContent || null, rxK: (c.querySelector('details.gc-rx') || { getAttribute: () => null }).getAttribute('data-rx') };
      }),
      main: document.getElementById('main').innerText,
      aiEls: document.querySelectorAll('#main .vd, #main .mk, #main .gc-step, #main .gc-ak-line, #main [data-q1], #main [data-q2], #main .gc-ak-tgl, #main .gc-refmk').length,
      kicker: tx('#dock .dock-kicker > span'), next: tx('#dock [data-act="next"]'),
      nextDis: (document.querySelector('#dock [data-act="next"]') || { getAttribute: () => 'missing' }).getAttribute('aria-disabled'),
      note: tx('#dock .dock-note'), back: !!document.querySelector('#dock [data-act="back"]'),
      top: document.getElementById('topbarProgress').textContent, patientBtn: !document.getElementById('patientBtn').hidden,
      topFit: (() => { const e = document.getElementById('topbarProgress'); return e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().width > 0; })()
    };
  });
}
async function checkChoice(R, sess, u, state, label) {   // state = { picked: k | 0, locked: k | 0 }
  const page = R.page, key = sess.order[u], m = LET[u], unit = G.units[key], out = outOf(key), n = sess.order.length;
  const d = await choiceInfo(page);
  const cur = state.locked || state.picked || 0;
  R.check(JSON.stringify(d.pills) === JSON.stringify([T('gc.ak.pill', { m, u: u + 1, n })]), `[${label}] pills ${JSON.stringify(d.pills)}`);
  R.check(d.h1 === T('gc.ak.h1', { m }), `[${label}] h1 "${d.h1}"`);
  // PI 2026-12-06 (concise): one lead line while choosing (none once locked); the how-to is not repeated here (start screen only)
  R.check(state.locked ? d.lead === null : d.lead === TX('gc.ak.leadHtml', { p: unit.patient }), `[${label}] lead "${d.lead}" (locked ${state.locked})`);
  R.check(!d.howto, `[${label}] the how-to is repeated on the choice screen`);
  if (u === 0) {
    R.check(d.ptH === T('gc.ak.ptTitle', { p: unit.patient }) && !d.summary && d.more === null && d.ptRecord > 200, `[${label}] first model: full patient record (${d.ptH}, summary ${d.summary}, more ${d.more})`);
  } else {
    R.check(d.ptH === null, `[${label}] later model shows the record heading (${d.ptH})`);
    R.check(d.summary && d.more === T('ca.vig.fullRecord') && !d.moreOpen, `[${label}] later model: key summary ${d.summary} + "${d.more}" (open ${d.moreOpen})`);
  }
  // the cards heading is neutral ('처방 조합 3개'; the lead and the dock ask to choose); a locked choice (revisit) adds the note on the
  //   chosen combination; no help line under the heading (PI 2026-12-06)
  const wantH = T('gc.ak.cardsTitle', { n: out.combinations.length });
  R.check(d.cardsH === wantH, `[${label}] cards heading "${d.cardsH}" (expected "${wantH}")`);
  if (state.locked) {
    R.check(d.locked === T('gc.ak.lockedNote', { k: state.locked, ro: josa(String(state.locked), 'ro') }) && d.help === null, `[${label}] locked note "${d.locked}" help "${d.help}"`);
    R.check(JSON.stringify(d.notices) === JSON.stringify([d.locked]), `[${label}] notices ${JSON.stringify(d.notices)}`);
  } else {
    R.check(d.help === null && d.locked === null, `[${label}] help "${d.help}" locked "${d.locked}"`);
    R.check(!d.notices.length, `[${label}] notices on the choice screen: ${JSON.stringify(d.notices)}`);
  }
  R.check(d.cards.length === out.combinations.length, `[${label}] ${d.cards.length} cards`);
  d.cards.forEach((c, i) => {
    const k = i + 1, sel = cur === k;
    R.check(c.k === String(k) && c.no === T('gc.combo.n', { n: k }) && c.rxSum === T('gc.ak.rxMore') && c.rxK === String(k), `[${label}] card ${k}: ${c.k} "${c.no}" "${c.rxSum}"`);
    R.check(JSON.stringify(c.drugs) === JSON.stringify(rxDrugs(key, k)), `[${label}] card ${k} drugs ${JSON.stringify(c.drugs)}`);
    R.check(c.pressed === String(sel) && /\bsel\b/.test(c.cls) === sel, `[${label}] card ${k} pressed ${c.pressed} (${c.cls}), selected ${cur}`);
    if (state.locked) {
      R.check(sel ? (c.tag === T('gc.ak.chosenTag') && c.ariaDis === 'true' && !c.disabled && /\blocked\b/.test(c.cls))
        : (c.tag === null && c.disabled && /\bmuted\b/.test(c.cls)), `[${label}] locked card ${k}: tag "${c.tag}" disabled ${c.disabled} aria-disabled ${c.ariaDis} ${c.cls}`);
      // an unchosen card is marked by its surface and border, not by fading its text (「처방 자세히」 stays readable)
      R.check(c.op === '1', `[${label}] locked card ${k}: opacity ${c.op} (text must keep its full contrast)`);
      R.check(!c.dot, `[${label}] locked card ${k} shows the radio dot`);
    } else R.check(c.dot && c.tag === null && !c.disabled && c.ariaDis === null && !/muted|locked/.test(c.cls), `[${label}] open card ${k}: dot ${c.dot} tag ${c.tag} ${c.cls}`);
  });
  // no combination name (CDSS rank words), no judgment count, no AI verdict on the choice screen
  const names = out.combinations.map(cb => cb.name).filter(x => x && d.main.includes(x));
  R.check(!names.length && !/순위/.test(d.main), `[${label}] combination name / rank shown: ${JSON.stringify(names)}`);
  R.check(!/\d+\s*건/.test(d.main), `[${label}] a count ('…건') on the choice screen`);
  R.check(!d.aiEls && !['met', 'deducted'].some(v => d.main.includes(vLabel(v))), `[${label}] an AI verdict / audit mark / judgment on the choice screen (${d.aiEls} elements)`);
  // dock and top bar
  const wantK = state.locked ? T('gc.ak.kickerChosen', { m, k: state.locked }) : T('gc.ak.kickerChoice', { m, u: u + 1, n });
  R.check(d.kicker === wantK, `[${label}] dock kicker "${d.kicker}" (expected "${wantK}")`);
  const wantNext = state.locked ? T('gc.ak.continue') : cur ? T('gc.ak.startK', { k: cur, ro: josa(String(cur), 'ro') }) : T('gc.ak.pickFirst');
  R.check(d.next === wantNext && (d.nextDis === 'true') === !cur, `[${label}] dock button "${d.next}" aria-disabled ${d.nextDis} (expected "${wantNext}")`);
  R.check(state.locked ? d.note === null : d.note === T('gc.ak.lockNote'), `[${label}] dock note "${d.note}"`);
  R.check(d.back === (u > 0), `[${label}] [이전] ${d.back} on model ${m}`);
  // decision D3: '모델 B · 2/4 · 조합 고르기' — the model letter as on the pill, dock and button; never cut (ellipsis) even at 320 px
  R.check(d.top === T('gc.ak.topModel', { l: m }) + ' · ' + (u + 1) + '/' + n + ' · ' + T('gc.ak.topChoice') && d.patientBtn, `[${label}] top bar "${d.top}" patient button ${d.patientBtn}`);
  R.check(d.topFit, `[${label}] the top bar "${d.top}" does not fit (cut with an ellipsis)`);
  await checkScreen(R, label);
}

// a card click (mouse or key); the simulator keeps the pick and its changes (gc.js setPick)
function simPick(rec, k) { if (rec.combo === k) return; if (rec.combo) rec.changes++; rec.combo = k; }
async function openRx(R, k, label) {
  const page = R.page;
  await page.click(`details.gc-rx[data-rx="${k}"] > summary`);
  await page.waitForSelector(`details.gc-rx[data-rx="${k}"][open]`);
  const t = await page.evaluate((kk) => Array.from(document.querySelectorAll(`details.gc-rx[data-rx="${kk}"] table.gc-rx-t`)).map(tb => ({
    th: Array.from(tb.querySelectorAll('th')).map(x => x.textContent), drug: (tb.querySelector('td b') || {}).textContent || null })), k);
  return t;
}
async function runChoice(R, sess, u) {
  const page = R.page, cfg = sess.cfg, key = sess.order[u], m = LET[u], out = outOf(key);
  const label = `${sess.part} ${m} choice`, combo = cfg.choice[key];
  if (!combo) throw new Error(`no choice planned for ${key}`);
  const s0 = await S(page);
  R.check(s0.screen === 'eval' && s0.c && s0.u === u && s0.stepIdx === sess.nBefore.length - 1 + sess.nBefore[u] , `[${label}] not on the choice step: ${JSON.stringify([s0.screen, s0.c, s0.u, s0.stepIdx])}`);
  const rec = { combo: 0, changes: 0, opened: new Set() };
  await checkChoice(R, sess, u, { picked: 0 }, label);
  if (u === 0 || (cfg.shots && cfg.shots(u))) await shot(R, `choice_${sess.part}_${m}`, u === 0);
  if (cfg.walkChoice && cfg.walkChoice(u)) await blocked(R, 'gc.err.pick', '[data-pick="1"]', null, label + ' walk');
  // 「처방 자세히」: the table per drug (six rows in the screen order)
  for (const k of (cfg.rx && cfg.rx(u, combo)) || []) {
    const tables = await openRx(R, k, label);
    const want = ['drug', 'dose', 'freq', 'decision', 'titration', 'cost'].map(x => T('gc.ak.rx.' + x));
    const rx = out.combinations[k - 1].prescription;
    R.check(tables.length === rx.length && tables.every((t, i) => JSON.stringify(t.th) === JSON.stringify(want) && t.drug === rx[i].drug),
      `[${label}] 「처방 자세히」 ${k}: ${JSON.stringify(tables.map(t => [t.th.length, t.drug]))}`);
    rec.opened.add(k);
    if (k === combo || u % 2) await page.click(`details.gc-rx[data-rx="${k}"] > summary`);   // closing records nothing
  }
  if (cfg.keys && cfg.keys(u)) {
    // arrow keys move the focus between the cards (wrapping) without picking; Enter / Space pick
    const focusK = () => page.evaluate(() => { const a = document.activeElement; return a && a.getAttribute('data-pick'); });
    const pressedK = () => page.$$eval('[data-pick][aria-pressed="true"]', els => els.map(e => e.getAttribute('data-pick')));
    await page.focus('[data-pick="1"]');
    const p0 = await pressedK();
    await page.keyboard.press('ArrowRight'); const f1 = await focusK();
    await page.keyboard.press('ArrowLeft'); const f2 = await focusK();
    await page.keyboard.press('ArrowLeft'); const f3 = await focusK();
    await page.keyboard.press('ArrowDown'); const f4 = await focusK();
    R.check(f1 === '2' && f2 === '1' && f3 === '3' && f4 === '1', `[${label}] arrow keys moved the focus ${[f1, f2, f3, f4]} (expected 2,1,3,1)`);
    R.check(JSON.stringify(await pressedK()) === JSON.stringify(p0), `[${label}] arrow keys changed the pick`);
    await page.keyboard.press('ArrowLeft');   // → 3
    await page.keyboard.press('Enter'); simPick(rec, 3);
    R.check(JSON.stringify(await pressedK()) === '["3"]', `[${label}] Enter did not pick card 3`);
    await page.keyboard.press('ArrowLeft');   // → 2
    await page.keyboard.press(' '); simPick(rec, 2);
    R.check(JSON.stringify(await pressedK()) === '["2"]', `[${label}] Space did not pick card 2`);
  }
  for (const k of (cfg.pre && cfg.pre(u, combo)) || []) { await page.click(`[data-pick="${k}"]`); simPick(rec, k); }
  await page.click(`[data-pick="${combo}"]`); simPick(rec, combo);
  await page.click(`[data-pick="${combo}"]`);   // the same card again changes nothing
  const s1 = await S(page);
  const pk = s1.picks[key] || {};
  R.check(pk.combo === combo && pk.changes === rec.changes && JSON.stringify(pk.details_opened || []) === JSON.stringify([...rec.opened].sort()),
    `[${label}] picks ${JSON.stringify(pk)} (expected combo ${combo} changes ${rec.changes} opened ${[...rec.opened]})`);
  await checkChoice(R, sess, u, { picked: combo }, label + ' picked');
  if (cfg.choiceResume && cfg.choiceResume(u)) {   // reload on the choice step after the pick: the pick comes back
    await sleep(600);
    await page.reload();
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await passResumeAsk(R, label + ' reload', { where: T('gc.resume.at.choice', { m }), line: akLine(sess, u + 1) });
    const s2 = await S(page);
    R.check(s2.c && s2.u === u && JSON.stringify(s2.picks[key]) === JSON.stringify(s1.picks[key]), `[${label}] pick after the reload ${JSON.stringify(s2.picks[key])}`);
    await checkChoice(R, sess, u, { picked: combo }, label + ' resumed');
  }
  if (!R.check(s1.nSteps === 4 + sess.items.length, `[${label}] ${s1.nSteps} steps before the lock`)) return;
  const nd = R.dialogs.length;
  await clickNext(R, label);
  R.check(R.dialogs.length === nd, `[${label}] the lock showed a dialog: ${JSON.stringify(R.dialogs.slice(nd))}`);
  const s3 = await S(page), ch = s3.choices[key] || {};
  R.check(ch.combo === combo && ch.changes === rec.changes && JSON.stringify(ch.details_opened) === JSON.stringify([...rec.opened].sort()) &&
    isoOk(ch.chosen_at) && numOk(ch.choice_ms), `[${label}] choices[${key}] ${JSON.stringify(ch)}`);
  const list = akItems(key, combo);
  R.check(s3.nItems === sess.items.length + list.length && s3.itemId === list[0].id, `[${label}] after the lock: ${s3.nItems} judgments, on ${s3.itemId} (expected ${list[0].id})`);
  sess.choice[key] = ch;
  if (COVER_RUNS.includes(R.name)) COVER.blocks.add(`${key}:C${combo}`);
  list.forEach((it, i) => { sess.ord[it.id] = sess.items.length + i + 1; });
  sess.items.push(...list);
  sess.nBefore.push(sess.items.length);
}

// [이전] from the first judgment back to the locked choice: '고른 조합', the others muted, 「계속」 → the judgment again
async function revisitChoice(R, sess, u, it) {
  const page = R.page, key = sess.order[u], label = `${sess.part} ${LET[u]} revisit`;
  const before = await S(page);
  await clickBack(R, label);
  const s = await S(page);
  R.check(s.c && s.u === u, `[${label}] [이전] from the first judgment did not open the choice (${s.c} ${s.u})`);
  await checkChoice(R, sess, u, { locked: sess.choice[key].combo }, label);
  await shot(R, `choice_locked_${sess.part}_${LET[u]}`);
  const other = [1, 2, 3].find(k => k !== sess.choice[key].combo);
  // a muted card is disabled, the chosen one aria-disabled: clicks (forced) change nothing
  await page.click(`[data-pick="${other}"]`, { force: true, timeout: 2000 }).catch(() => {});
  await page.click(`[data-pick="${sess.choice[key].combo}"]`, { force: true, timeout: 2000 });
  const s2 = await S(page);
  R.check(JSON.stringify(s2.choices) === JSON.stringify(before.choices) && JSON.stringify(s2.picks) === JSON.stringify(before.picks) && s2.c,
    `[${label}] the locked choice changed: ${JSON.stringify(s2.choices[key])}`);
  await clickNext(R, label);
  const s3 = await S(page);
  R.check(s3.itemId === it.id, `[${label}] 「계속」 went to ${s3.itemId} (expected ${it.id})`);
  sess.sim[it.id].visits++;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Judgment screen
// ---------------------------------------------------------------------------------------------------------------------------
async function itemInfo(page) {
  return page.evaluate((pnlIds) => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    const cls = (sel) => (document.querySelector(sel) || { className: null }).className;
    const noMk = (sel) => { const e = document.querySelector(sel); if (!e) return null; const c = e.cloneNode(true); c.querySelectorAll('.gc-mks').forEach(x => x.remove()); return c.textContent; };
    const tgls = (sel) => Array.from(document.querySelectorAll(sel + ' .gc-ak-tgls > button')).map(b => ({ id: b.id, akt: b.getAttribute('data-akt'),
      lab: b.firstElementChild ? b.firstElementChild.textContent : null, n: (b.querySelector('.gc-ak-n') || {}).textContent || null,
      ex: b.getAttribute('aria-expanded'), ctl: b.getAttribute('aria-controls') }));
    const pnl = (id) => { const p = document.getElementById(id); return p ? { hidden: p.hidden, role: p.getAttribute('role'), lab: p.getAttribute('aria-labelledby'),
      tab: p.getAttribute('tabindex'), guide: p.hasAttribute('data-guide'), ents: p.querySelectorAll(':scope > ul.gc-ak-ents > li.gc-ak-ent').length,
      step: (p.closest('li.gc-step') || {}).id || null } : null; };
    const P = {};
    pnlIds.forEach(id => { P[id] = pnl(id); });
    return {
      pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(e => e.textContent), h1: tx('#gcTitle'), h1sr: cls('#gcTitle') || '',
      steps: Array.from(document.querySelectorAll('ol.gc-steps > li')).map(li => li.id),
      s1h: tx('#gcS1h'), s2h: tx('#gcS2h'), s3h: tx('#gcS3h'), s1cls: cls('#gcStep1 > section') || '', s2cls: cls('#gcStep2 > section') || '', s3cls: cls('#gcStep3 > section') || '',
      // ① CDSS 답변: the regimen, the question, the answer (+ the AI audit's marks once it is open)
      rxK: tx('#gcStep1 .gc-ak-rx > h3'), drugs: Array.from(document.querySelectorAll('#gcStep1 .gc-ak-rx .cc-drugs .drug b')).map(b => b.textContent),
      qK: tx('#gcStep1 .gc-ak-q > h3'), qt: tx('#gcStep1 .gc-ak-q .gc-ak-qt'), ansK: tx('#gcStep1 .gc-ak-ans > h3'), ans: tx('#gcStep1 .gc-ak-ans > .gc-ans-body'),
      ansAll: tx('#gcStep1 details[data-track="full_answer"] > summary'), aLegend: !!document.querySelector('#gcStep1 .gc-hl-legend mark.gc-hl.a'),
      aMarks1: Array.from(document.querySelectorAll('#gcStep1 mark.gc-hl.a')).filter(m => !m.closest('.gc-hl-legend')).length,
      // ② AI 채점
      rVd: tx('#gcStep2 .gc-step-aside .vd'), elemK: tx('#gcStep2 .gc-ak-elem > h3'), elemT: tx('#gcStep2 .gc-ak-elem-t'), rCat: tx('#gcStep2 .gc-cat'),
      rWhyK: tx('#gcStep2 h3.mini'), rWhy: noMk('#gcStep2 p.gc-why'), tglR: tgls('#gcStep2'), tglA: tgls('#gcStep3'), P,
      srcBtn: tx('#gcAkCrit .gc-ak-srcbtn'), critCt: Array.from(document.querySelectorAll('#gcAkCritB > p.gc-ak-ct')).map(p => p.textContent),
      critFull: tx('#gcAkCritB > details[data-akm="crit"] p.gc-ak-ct'),
      // the AI audit's marks anywhere, the pop-up buttons, marker hints
      aMarks: document.querySelectorAll('#main mark.gc-hl.a').length, aCq: document.querySelectorAll('#main blockquote.gc-ak-cq.a').length,
      refs: Array.from(document.querySelectorAll('#main [data-ref]')).map(b => ({ cls: b.className, inPnl: !!b.closest('.gc-ak-pnl') })),
      refmk: Array.from(document.querySelectorAll('#main .gc-refmk')).map(b => b.className), hints: document.querySelectorAll('#main .gc-mk-hint').length,
      // the locked place of ③ / ③ AI 감사
      slot: tx('#gcAuditSlot'), mk3: tx('#gcStep3 .gc-step-aside .mk'), line3: tx('#gcStep3 .gc-ak-line'), cat3: tx('#gcStep3 .gc-cat'), why3: noMk('#gcStep3 p.gc-why'),
      kicker: tx('#dock .dock-kicker > span'), next: tx('#dock [data-act="next"]'), back: !!document.querySelector('#dock [data-act="back"]'),
      top: document.getElementById('topbarProgress').textContent, patientBtn: !document.getElementById('patientBtn').hidden,
      topFit: (() => { const e = document.getElementById('topbarProgress'); return e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().width > 0; })()
    };
  }, Object.values(AK_PNL));
}
// the judgment screen as the physician enters it (every panel closed): pills, ① CDSS 답변 (regimen, question without exam field names,
// answer) → ② AI 채점 (verdict, element, type, reason, the toggles 「감점 기준」 / 「인용 출처 n」) → 질문 1 → the locked ③ until question 1 is
// complete, then ③ AI 감사 (mark, line, type, opinion, 「인용 출처 n」) → 질문 2; panels, pop-up buttons, peer markers, dock, top bar
async function checkItem(R, sess, u, it, k, n, label, review) {
  const page = R.page, m = LET[u], a = it.audits[0], rv = it.rater.verdict, s = sess.sim[it.id] || newSim(), rev = !!s.revealed;
  const d = await itemInfo(page);
  const st = await S(page);
  R.check(st.itemId === it.id && st.review === !!review, `[${label}] on ${st.itemId} review ${st.review} (expected ${it.id})`);
  R.check(JSON.stringify(d.pills) === JSON.stringify([T('gc.ak.pillMC', { m, c: it.combo }), T('gc.ak.pillPtQ', { p: it.patient, q: it.question }), T('gc.ak.pillK', { k, n })]),
    `[${label}] pills ${JSON.stringify(d.pills)}`);
  R.check(d.h1 === T('gc.ak.itemH1', { m, c: it.combo, k, n, el: it.element }) && /\bsr-only\b/.test(d.h1sr), `[${label}] h1 "${d.h1}"`);
  const wantSteps = ['gcStep1', 'gcStep2', 'gcQ1'].concat(rev ? ['gcStep3', 'gcQ2'] : ['gcAuditSlot']);
  R.check(JSON.stringify(d.steps) === JSON.stringify(wantSteps), `[${label}] steps ${JSON.stringify(d.steps)} (expected ${JSON.stringify(wantSteps)}: answer → AI 채점 → 질문 1 → ${rev ? 'AI 감사 → 질문 2' : 'AI 감사 locked'})`);
  // ① CDSS 답변
  R.check(d.s1h === T('gc.step.sr', { n: 1 }) + T('gc.ak.ansK') && /\bgc-ak-answer\b/.test(d.s1cls), `[${label}] ① heading "${d.s1h}" (${d.s1cls})`);
  R.check(d.rxK === T('gc.ak.rxK', { c: it.combo }) && JSON.stringify(d.drugs) === JSON.stringify(rxDrugs(it.unit, it.combo)), `[${label}] ① regimen "${d.rxK}" drugs ${JSON.stringify(d.drugs)}`);
  const qt = it.question_text ? questionText(it.question_text) : '';
  R.check(d.qK === T('gc.ak.qK', { q: it.question }) + ' · ' + T('ca.instrument.q.' + it.question) && d.qt === (qt || null),
    `[${label}] ① question "${d.qK}" / "${d.qt}" (expected "${qt}")`);
  const at = ansText(it.unit, it.combo, it.question);
  R.check(d.ansK === T('gc.ak.ansHereK') && String(d.ans || '').includes(at.text) && d.ansAll === T('gc.ak.ansAll'), `[${label}] ① answer "${d.ansK}" / full "${d.ansAll}" / text ${String(d.ans || '').includes(at.text)}`);
  // ② AI 채점
  R.check(d.s2h === T('gc.step.sr', { n: 2 }) + T('gc.ak.raterK') && /\bgc-ak-raterstep\b/.test(d.s2cls) && d.rVd === vLabel(rv), `[${label}] ② "${d.s2h}" verdict "${d.rVd}"`);
  R.check(d.elemK === T('gc.ak.elemK') && d.elemT === `${it.element} · ${it.title}`, `[${label}] ② element "${d.elemK}" "${d.elemT}"`);
  R.check(rv === 'deducted' && it.rater.type ? d.rCat === T('gc.rater.type') + screenTerms(it.rater.type) : d.rCat === null, `[${label}] ② type "${d.rCat}"`);
  R.check(d.rWhyK === T('gc.rater.reason') && d.rWhy === (screenTerms(it.rater.reason || '').trim() || '—'), `[${label}] ② reason "${String(d.rWhy).slice(0, 60)}…"`);
  // ② toggles (the oracle, from the data): 「감점 기준」 iff the element has a criterion, 「인용 출처」 iff the AI rater's computed list is
  //   not empty; the count = the list's length, shown only from 2
  const crit = String(it.criterion || '').trim(), P = d.P, LR = evCiteList(it, 'r'), LA = evCiteList(it, 'a');
  const wantT = (crit ? ['crit'] : []).concat(LR.length ? ['r'] : []);
  R.check(JSON.stringify(d.tglR.map(b => b.akt)) === JSON.stringify(wantT) && !!P[AK_PNL.crit] === !!crit, `[${label}] ② toggles ${JSON.stringify(d.tglR.map(b => b.akt))} (expected ${JSON.stringify(wantT)}: criterion ${!!crit}, ${LR.length} cited sources)`);
  if (!(it.rater.refs || []).length) R.check(!P[AK_PNL.r], `[${label}] 「인용 출처」 for an AI rater without references`);
  // closed on entering — except the panel a run left open on purpose on this judgment (R.pnl: kept open through the reveal, E5)
  const keptOpen = (akt) => !!(R.pnl && R.pnl.id === it.id && R.pnl[akt]);
  const tglOk = (b, step, lab) => {
    const p = P[AK_PNL[b.akt]], open = keptOpen(b.akt);
    R.check(!!p && b.id === AK_PNL[b.akt] + 'T' && b.ctl === AK_PNL[b.akt] && b.lab === lab && b.ex === String(open) && p.hidden === !open && p.role === 'region' && p.lab === b.id &&
      p.tab === '-1' && p.step === step, `[${label}] toggle ${b.akt}: ${JSON.stringify(b)} panel ${JSON.stringify(p)} (expected "${lab}", ${open ? 'open (kept)' : 'closed'}, in ${step})`);
    const L = b.akt === 'r' ? LR : b.akt === 'a' ? LA : null;
    if (p && L) R.check(p.ents === L.length && b.n === (L.length >= 2 ? String(L.length) : null), `[${label}] toggle ${b.akt}: count "${b.n}" for ${p.ents} entries (computed ${L.length})`);
    else R.check(b.n === null, `[${label}] 「감점 기준」 with a count "${b.n}"`);
  };
  d.tglR.forEach(b => tglOk(b, 'gcStep2', T(b.akt === 'crit' ? 'gc.ak.tglCrit' : 'gc.ak.tglCite')));
  if (P[AK_PNL.crit]) {
    R.check(d.critCt.length === 1 && (d.critFull !== null ? d.critFull : d.critCt[0]) === String(it.criterion), `[${label}] the criterion in 「감점 기준」: ${JSON.stringify(d.critCt).slice(0, 80)} full ${d.critFull !== null}`);
    const sm = G.sources && G.sources[it.element];
    const wantSrc = sm && srcSegs(it).length ? T('gc.ak.critSrc', { n: sm.items.length }) : null;
    R.check(d.srcBtn === wantSrc, `[${label}] guideline-source button "${d.srcBtn}" (expected "${wantSrc}")`);
  }
  // pop-up buttons: the peer markers in the texts and the guideline-source button inside 「감점 기준」 only — no evidence chips, no hints
  const badRef = d.refs.filter(r => !(/\bgc-ak-srcbtn\b/.test(r.cls) ? r.inPnl : /\bk-peer\b/.test(r.cls) && !r.inPnl));
  R.check(!badRef.length && d.refmk.every(c => /\bk-peer\b/.test(c)) && !d.hints, `[${label}] pop-up buttons ${JSON.stringify(badRef)} markers ${JSON.stringify(d.refmk)} hints ${d.hints}`);
  if (!rev) {
    R.check(!!d.slot && d.slot.includes(T('gc.audit.title')) && d.slot.includes(T('gc.q2.locked')) && d.s3h === null && !d.tglA.length && !P[AK_PNL.a],
      `[${label}] the locked AI 감사 "${d.slot}" (③ ${d.s3h})`);
    R.check(!d.aMarks && !d.aCq && !d.aLegend, `[${label}] the AI audit's marks before question 1 is complete: ${d.aMarks} marks, ${d.aCq} quotes, legend ${d.aLegend}`);
  } else {
    const mk = markKey(a.mark), ex = screenTerms(a.explanation || '').trim();
    R.check(d.slot === null && d.s3h === T('gc.step.sr', { n: 3 }) + T('gc.audit.title') && /\bgc-ak-audit\b/.test(d.s3cls) && new RegExp('\\b' + mk + '\\b').test(d.s3cls) &&
      d.mk3 === MARK[mk] + ' ' + T(`gc.instrument.mark.${mk}.label`), `[${label}] ③ "${d.s3h}" mark "${d.mk3}" (${d.s3cls})`);
    R.check(d.line3 === akLineText(it, 'ko'), `[${label}] ③ line "${d.line3}" (expected "${akLineText(it, 'ko')}")`);
    R.check(a.category ? d.cat3 === T('gc.ak.type') + screenTerms(a.category) : d.cat3 === null, `[${label}] ③ type "${d.cat3}"`);
    R.check(d.why3 === (ex || null), `[${label}] ③ opinion "${String(d.why3).slice(0, 60)}…"`);
    R.check(JSON.stringify(d.tglA.map(b => b.akt)) === JSON.stringify(LA.length ? ['a'] : []) && !!P[AK_PNL.a] === !!LA.length,
      `[${label}] ③ toggles ${JSON.stringify(d.tglA.map(b => b.akt))} (computed ${LA.length} cited sources)`);
    d.tglA.forEach(b => tglOk(b, 'gcStep3', T('gc.ak.tglCite')));
    R.check((d.aMarks1 > 0) === d.aLegend, `[${label}] ① marks of the AI audit ${d.aMarks1}, legend ${d.aLegend}`);
  }
  await checkPanels(R, it, label, rev);
  await checkEvidence(R, it, label, rev);
  await checkPeerMarks(R, it, label, 'ko', rev);
  R.check(d.kicker === T('gc.ak.kickerItem', { m, k, n }), `[${label}] dock kicker "${d.kicker}"`);
  const next = review ? T('gc.dock.saveBack') : k < n ? T('gc.dock.next') : u < sess.order.length - 1 ? T('gc.ak.nextModel') : T('gc.ak.toFinal');
  R.check(d.next === next && d.back === !review, `[${label}] dock "${d.next}" back ${d.back} (expected "${next}")`);
  R.check(d.top === T('gc.ak.topModel', { l: m }) + ' · ' + (u + 1) + '/' + sess.order.length + ' · ' + T('gc.ak.topItem', { k, n }) && d.patientBtn, `[${label}] top bar "${d.top}"`);
  R.check(d.topFit, `[${label}] the top bar "${d.top}" does not fit (cut with an ellipsis)`);
  await checkScreen(R, label);
}
// the panels' entries (closed or open): before question 1 none of the AI audit's marks; after it a guideline passage both cite is shown
// once, in ② (with the audit's marks), ③ pointing there (「② 「인용 출처」에 표시」) — and the audit's marks are in the panel it points to
async function panelInfo(page) {
  return page.evaluate(() => {
    const n = (sel) => document.querySelectorAll(sel).length;
    const ents = (id) => { const p = document.getElementById(id); return p ? Array.from(p.querySelectorAll(':scope > ul.gc-ak-ents > li.gc-ak-ent')).map(li => {
      const go = li.querySelector('[data-akgo]');
      const ps = Array.from(li.querySelectorAll('p.gc-psg-t')).map(x => x.textContent.replace(/^…\s*|\s*…$/g, '')).sort((a, b) => b.length - a.length);
      return { go: go ? go.getAttribute('data-akgo') : null, goCtl: go ? go.getAttribute('aria-controls') : null, src: (li.querySelector(':scope > .gc-ak-ent-src') || {}).textContent || null,
        psg: ps[0] || null, pt: li.querySelectorAll('.gc-ak-ptbtn').length };
    }) : null; };
    return { r: ents('gcAkCiteR'), a: ents('gcAkCiteA'), critA: n('#gcAkCritB mark.gc-hl.a') + n('#gcAkCritB blockquote.gc-ak-cq.a'),
      citeRA: n('#gcAkCiteR mark.gc-hl.a') + n('#gcAkCiteR blockquote.gc-ak-cq.a'), pt: Array.from(document.querySelectorAll('#main .gc-ak-ptbtn')).map(b => b.textContent) };
  });
}
async function checkPanels(R, it, label, rev) {
  const p = await panelInfo(R.page);
  R.check(p.pt.every(t => t === T('gc.ak.ptOpen')), `[${label}] patient-record buttons ${JSON.stringify(p.pt)}`);
  if (!rev) { R.check(!p.critA && !p.citeRA && !p.a, `[${label}] AI audit marks in ② before question 1: ${p.critA} / ${p.citeRA}`); return p; }
  const key = (e) => e.src + '|' + e.psg;
  const rKeys = new Set((p.r || []).filter(e => e.psg).map(key));
  const dup = (p.a || []).filter(e => e.psg && rKeys.has(key(e)));
  R.check(!dup.length, `[${label}] a guideline passage in both 「인용 출처」 panels: ${dup.map(e => e.src).join(' | ')}`);
  const gos = (p.a || []).map(e => e.go), first = gos.filter(Boolean);
  R.check(JSON.stringify(gos.slice(0, first.length)) === JSON.stringify(first) && first.every(g => g === 'crit' || g === 'r') && (p.a || []).every(e => !e.go || e.goCtl === AK_PNL[e.go]),
    `[${label}] ③ go entries ${JSON.stringify(gos)} (first, pointing at ②)`);
  if (first.includes('r')) R.check(p.citeRA > 0, `[${label}] ③ points to ② 「인용 출처」 but ② shows no mark / quote of the AI audit`);
  if (first.includes('crit')) R.check(p.critA > 0, `[${label}] ③ points to ② 「감점 기준」 but it shows no mark / quote of the AI audit`);
  return p;
}

// ---- the evidence on the screen against the oracle ----
// the evidence as the page shows it, closed panels included: per non-space character 'r' / 'a' / 'b' / '-' as the marks paint it (①
//   answer and cited answers, 「감점 기준」, each guideline passage — the full text: 「원문 전체」 / 「감점 기준 전체」 when the panel shows an
//   excerpt), the entries of the three panels, the two 「① 답변에 표시되지 않은 인용」 lists, and every text node of #main (blinding,
//   field names — hidden panels and closed <details> included)
async function evInfo(page) {
  return page.evaluate(({ src, fl, fre }) => {
    const WS = /\s/;
    const flags = (el) => {
      if (!el) return null;
      let o = '';
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const mk = n.parentElement && n.parentElement.closest('mark.gc-hl');
        const f = mk && el.contains(mk) ? (mk.classList.contains('r') ? 1 : 0) | (mk.classList.contains('a') ? 2 : 0) : 0;
        for (let i = 0; i < n.data.length; i++) if (!WS.test(n.data[i])) o += '-rab'[f];
      }
      return o;
    };
    const marked = (f) => String(f || '').replace(/-/g, '').length;
    const tx = (el) => (el ? el.textContent : null);
    const strip = (el) => (el ? el.textContent.replace(/\s+/g, '') : null);
    // a quote block: [who r / a, its small 'AI 채점' / 'AI 감사' line, the quote without it]
    const cq = (b) => { const sm = b.querySelector(':scope > small.gc-ak-cq-who'), c = b.cloneNode(true); c.querySelectorAll('small').forEach(x => x.remove());
      return [b.classList.contains('a') ? 'a' : b.classList.contains('r') ? 'r' : '?', sm ? sm.textContent : null, c.textContent]; };
    const legend = (root) => { const l = root.querySelector(':scope > p.gc-hl-legend'); return l ? Array.from(l.querySelectorAll(':scope > span')).map(s => s.textContent) : null; };
    const body = (root) => { if (!root) return { callout: 'missing', text: 'missing' }; const co = root.querySelector(':scope > span.callout > span[lang]'), p = root.querySelector(':scope > p');
      return { callout: co ? flags(co) : null, text: p && p.hasAttribute('lang') ? flags(p) : '' }; };
    const ans = document.querySelector('#gcStep1 .gc-ak-ans');
    const s1 = ans ? { body: body(ans.querySelector(':scope > .gc-ans-body')),
      others: Array.from(ans.querySelectorAll(':scope > .gc-cited > .gc-cited-row')).map(r => Object.assign({ q: r.getAttribute('data-q') }, body(r))),
      citedK: tx(ans.querySelector(':scope > .gc-cited > h4.mini')), legR: !!ans.querySelector(':scope > p.gc-hl-legend mark.gc-hl.r'),
      legA: !!ans.querySelector(':scope > p.gc-hl-legend mark.gc-hl.a') } : null;
    const amiss = (step) => { const d = document.querySelector(`#${step} .gc-ak-amiss`); return d ? { h: tx(d.querySelector(':scope > h3.mini')),
      li: Array.from(d.querySelectorAll('li')).map(li => { const s = li.querySelector('span.qloc'); return [tx(li.querySelector('q')), tx(s), s ? s.className.replace(/\bqloc\b/, '').trim() : null]; }) } : null; };
    const cb = document.getElementById('gcAkCritB');
    const crit = cb ? (() => {
      const vis = cb.querySelector(':scope > p.gc-ak-ct'), det = cb.querySelector(':scope > details[data-akm="crit"]'), full = det ? det.querySelector(':scope > p.gc-ak-ct') : vis;
      return { legend: legend(cb), visN: marked(flags(vis)), full: { text: strip(full), flags: flags(full) }, more: det ? tx(det.querySelector(':scope > summary')) : null,
        nfK: tx(cb.querySelector(':scope > h4.mini')), nf: Array.from(cb.querySelectorAll(':scope > blockquote.gc-ak-cq')).map(cq), nP: cb.querySelectorAll(':scope > p.gc-ak-ct').length };
    })() : null;
    const ent = (li) => {
      const go = li.querySelector(':scope > button[data-akgo]');
      if (go) return { t: 'go', key: go.getAttribute('data-akgo'), ctl: go.getAttribute('aria-controls'), text: go.textContent };
      const src = li.querySelector(':scope > p.gc-ak-ent-src'), vis = li.querySelector(':scope > p.gc-psg-t'), miss = tx(li.querySelector(':scope > p.qloc.miss'));
      const det = li.querySelector(':scope > details');
      if (vis) {
        const full = det ? det.querySelector(':scope > p.gc-psg-t') : vis, ff = flags(full);
        return { t: 'psg', src: tx(src), text: strip(full), flags: ff, visN: marked(flags(vis)), fullN: marked(ff), more: det ? tx(det.querySelector(':scope > summary')) : null, miss,
          un: Array.from(li.querySelectorAll(':scope > blockquote.gc-ak-cq')).map(cq) };
      }
      const t = li.querySelector(':scope > p.gc-ak-ent-t');
      if (t) return { t: 'text', text: t.textContent };
      const b = li.querySelector(':scope > blockquote.gc-ak-cq');
      return { t: 'cq', lab: tx(src), cq: b ? cq(b) : null, miss, more: det ? tx(det.querySelector(':scope > summary')) : null, nAll: det ? det.querySelectorAll('div.gc-psg').length : 0,
        pt: li.querySelectorAll(':scope > button.gc-ak-ptbtn').length };
    };
    const pnl = (id) => { const p = document.getElementById(id); return p ? { legend: legend(p), guide: p.hasAttribute('data-guide'),
      ents: Array.from(p.querySelectorAll(':scope > ul.gc-ak-ents > li.gc-ak-ent')).map(ent) } : null; };
    const parts = [], w = document.createTreeWalker(document.getElementById('main'), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.trim()) parts.push(n.data);
    const all = parts.join(' '), m = all.match(new RegExp(src, fl)), fm = all.match(new RegExp(fre));
    return { s1, miss2: amiss('gcStep2'), miss3: amiss('gcStep3'), crit, r: pnl('gcAkCiteR'), a: pnl('gcAkCiteA'),
      blind: m ? all.slice(Math.max(0, m.index - 40), m.index + 40) : null, field: fm ? all.slice(Math.max(0, fm.index - 30), fm.index + 40) : null };
  }, { src: BLIND.re.source, fl: BLIND.re.flags, fre: FIELD_RE.source });
}
// where two flag strings first differ
const flagDiff = (g, w) => {
  const s = String(g == null ? '(none)' : g), t = String(w == null ? '(none)' : w);
  let i = 0;
  while (i < s.length && s[i] === t[i]) i++;
  return `at ${i}: "${s.slice(i, i + 24)}" (expected "${t.slice(i, i + 24)}"; lengths ${s.length} / ${t.length})`;
};
// the judgment screen's evidence against the oracle (rev = question 1 complete, the AI audit open): ①, the two lists of quotes ①
//   cannot mark, 「감점 기준」, ② and ③ 「인용 출처」 (entries, marks, legend, data-guide), hidden text — one check per area
async function checkEvidence(R, it, label, rev) {
  const d = await evInfo(R.page), out = outOf(it.unit);
  const E = { s1: [], miss: [], crit: [], r: [], a: [] };
  R.check(!d.blind, `[${label}] blinding: hidden text "…${d.blind}…" in #main`);
  R.check(!d.field, `[${label}] a rubric field name in the text of #main: …${d.field}…`);
  // ① the marks of the AI rater (yellow) and — once question 1 opened it — of the audit's answer references (green)
  const e1 = evStep1(it, out, rev);
  if (!d.s1) E.s1.push('no answer block');
  else {
    if (d.s1.body.callout !== e1.body.callout) E.s1.push(`answer callout marks ${flagDiff(d.s1.body.callout, e1.body.callout)}`);
    if (d.s1.body.text !== e1.body.text) E.s1.push(`answer marks ${flagDiff(d.s1.body.text, e1.body.text)}`);
    if (JSON.stringify(d.s1.others.map(o => o.q)) !== JSON.stringify(e1.others.map(o => o.q))) E.s1.push(`cited answers ${JSON.stringify(d.s1.others.map(o => o.q))} (expected ${JSON.stringify(e1.others.map(o => o.q))})`);
    else e1.others.forEach((o, i) => {
      const g = d.s1.others[i];
      if (g.text !== o.text || g.callout !== o.callout) E.s1.push(`cited answer ${o.q} marks ${flagDiff(g.callout + '|' + g.text, o.callout + '|' + o.text)}`);
    });
    if (d.s1.citedK !== (e1.citedK ? T(e1.citedK) : null)) E.s1.push(`cited answers heading "${d.s1.citedK}" (expected "${e1.citedK ? T(e1.citedK) : null}")`);
    if (d.s1.legR !== e1.legR || d.s1.legA !== e1.legA) E.s1.push(`legend yellow ${d.s1.legR} green ${d.s1.legA} (expected ${e1.legR} / ${e1.legA})`);
  }
  // 「① 답변에 표시되지 않은 인용」: ② the AI rater's quotes + answer references ① cannot mark, ③ the audit's not already in ②'s list
  const mh = TX('gc.ak.ansMissKHtml', { nb: '1' }), ml = (l) => l.map(x => [x.q, T(x.key, x.vars), x.cls]);
  const chkMiss = (got, want, where) => {
    if (!want.length) { if (got) E.miss.push(`${where} list shown: ${JSON.stringify(got.li)}`); return; }
    if (!got || got.h !== mh || JSON.stringify(got.li) !== JSON.stringify(ml(want))) E.miss.push(`${where} ${JSON.stringify(got)} (expected ${JSON.stringify(ml(want))})`);
  };
  chkMiss(d.miss2, evMissR(it, out), '②');
  if (rev) chkMiss(d.miss3, evMissA(it, out), '③');
  else if (d.miss3) E.miss.push('③ list before question 1');
  if (d.miss2 && d.miss3) {
    const s2 = new Set(d.miss2.li.map(x => evNQ(x[0]))), dup = d.miss3.li.filter(x => s2.has(evNQ(x[0])));
    if (dup.length) E.miss.push(`③ repeats ②'s quotes ${JSON.stringify(dup.map(x => x[0]))}`);
  }
  // 「감점 기준」: the marks of each side (the audit's only once it is open), legend, the quotes not found
  if (!String(it.criterion || '').trim()) { if (d.crit) E.crit.push('a 「감점 기준」 body for an element without a criterion'); }
  else if (!d.crit) E.crit.push('no 「감점 기준」 body');
  else {
    const Rm = evCritMarks(it, it.rater.refs, it.rater.reason), Am = rev ? evCritMarks(it, it.audits[0].refs, it.audits[0].explanation) : { ranges: [], miss: [] };
    const want = evFlags(it.criterion, Rm.ranges, Am.ranges), nr = evRuns(Rm.ranges), na = evRuns(Am.ranges);
    if (d.crit.full.text !== evStrip(it.criterion)) E.crit.push('the text is not the criterion');
    else if (d.crit.full.flags !== want) E.crit.push(`marks ${flagDiff(d.crit.full.flags, want)}`);
    const leg = nr || na ? [].concat(nr ? [TX('gc.ak.legendNHtml', { mk: T('gc.rater.who'), n: nr })] : [], na ? [TX('gc.ak.legendNHtml', { mk: T('gc.audit.name'), n: na })] : []) : null;
    if (JSON.stringify(d.crit.legend) !== JSON.stringify(leg)) E.crit.push(`legend ${JSON.stringify(d.crit.legend)} (expected ${JSON.stringify(leg)})`);
    if (d.crit.nP !== 1 || d.crit.visN !== want.replace(/-/g, '').length) E.crit.push(`the shown part holds ${d.crit.visN} of ${want.replace(/-/g, '').length} marked characters`);
    if (d.crit.more !== null && (!(nr || na) || d.crit.more !== T('gc.ak.critFull'))) E.crit.push(`「${d.crit.more}」 (marks ${nr} / ${na})`);
    const nf = Rm.miss.map(q => ['r', T('gc.rater.who'), q]).concat(Am.miss.map(q => ['a', T('gc.audit.name'), q]));
    if (JSON.stringify(d.crit.nf) !== JSON.stringify(nf) || d.crit.nfK !== (nf.length ? T('gc.ak.critNfK') : null)) E.crit.push(`not found "${d.crit.nfK}" ${JSON.stringify(d.crit.nf)} (expected ${JSON.stringify(nf)})`);
  }
  // 「인용 출처」 of ② ('r') and ③ ('a'): toggle iff the computed list is not empty, its entries in order, data-guide
  const chkPanel = (who) => {
    const list = evCiteList(it, who), g = d[who], id = AK_PNL[who], err = (m) => E[who].push(m);
    if (who === 'a' && !rev) { if (g) err('③ 「인용 출처」 before question 1'); return; }
    if (!list.length) { if (g) err(`${id} shown for an empty list`); return; }
    if (!g) { err(`no ${id} (computed ${list.length} entries)`); return; }
    if (g.guide !== evGuide(list)) err(`data-guide ${g.guide} (expected ${evGuide(list)}: ${list.map(e => e.t).join(',')})`);
    if (g.ents.length !== list.length) err(`${g.ents.length} entries ${JSON.stringify(g.ents.map(e => e.t + (e.key ? ':' + e.key : '')))} (expected ${JSON.stringify(list.map(e => e.t + (e.key ? ':' + e.key : '')))})`);
    let nr = 0, na = 0;
    list.forEach((e, i) => {
      const v = evEntryView(it, e, who, rev), x = g.ents[i] || {}, at = `entry ${i + 1}`;
      if (e.t === 'go') {
        const t = TX(e.key === 'crit' ? 'gc.ak.critGoHtml' : 'gc.ak.citeGoHtml', { nb: '2' });
        if (x.t !== 'go' || x.key !== e.key || x.ctl !== AK_PNL[e.key] || x.text !== t) err(`${at} ${JSON.stringify(x)} (expected the pointer to ② ${e.key} "${t}")`);
        return;
      }
      if (e.t === 'text') { if (x.t !== 'text' || x.text !== screenTerms(e.x.text || e.x.label || '')) err(`${at} ${JSON.stringify(x)} (expected the text "${e.x.text || e.x.label}")`); return; }
      if (e.t === 'psg') {
        nr += v.nr; na += v.na;
        if (x.t !== 'psg') { err(`${at}: ${x.t} (expected guideline passage ${e.k})`); return; }
        if (!x.src || !x.src.trim()) err(`${at}: no source line`);
        if (x.text !== v.psg) err(`${at}: not guideline passage ${e.k}`);
        else if (x.flags !== v.flags) err(`${at} (passage ${e.k}) marks ${flagDiff(x.flags, v.flags)}`);
        if (x.visN !== x.fullN) err(`${at}: the shown excerpt holds ${x.visN} of ${x.fullN} marked characters`);
        if (x.more !== null && x.more !== T('gc.ak.psgAll')) err(`${at}: 「${x.more}」`);
        const by = who === 'r' && rev && (evShared(it)[e.k] || []).length > 0;
        const un = v.un.map(([w, q]) => [w, by ? T(w === 'a' ? 'gc.audit.name' : 'gc.rater.who') : null, q]);
        if (JSON.stringify(x.un) !== JSON.stringify(un) || x.miss !== (un.length ? T('gc.ak.psgNoMark') : null)) err(`${at}: quotes not marked ${JSON.stringify([x.miss, x.un])} (expected ${JSON.stringify(un)})`);
        return;
      }
      if (x.t !== 'cq' || !x.cq || x.cq[0] !== who || x.cq[1] !== null || x.cq[2] !== e.x.quote) { err(`${at} ${JSON.stringify(x)} (expected the ${e.t} quote "${e.x.quote}")`); return; }
      if (e.t === 'nf') {   // a guideline quote in no passage: 「가이드라인 원문에서 그대로 찾지 못한 인용」 + every passage behind 「…」
        const n = evSegs(it).length;
        if (x.miss !== T('gc.ak.guideNf') || !x.lab || (n ? x.more !== T('gc.refdlg.all', { n }) || x.nAll !== n : x.more !== null) || x.pt) err(`${at}: not-found guideline quote ${JSON.stringify(x)}`);
      } else {   // a plain quote (patient record, another element, a 지침 기준 quote placed nowhere — S3: never 'not found in the guideline')
        if (x.lab !== screenTerms(e.x.label || '') || x.miss !== null || x.more !== null || x.pt !== (e.kind === 'patient' ? 1 : 0)) err(`${at}: quote ${JSON.stringify(x)} (expected label "${screenTerms(e.x.label || '')}", ${e.kind})`);
      }
    });
    const leg = who === 'r' && (nr || na) ? [].concat(nr ? [TX('gc.ak.legendNHtml', { mk: T('gc.rater.who'), n: nr })] : [], na ? [TX('gc.ak.legendNHtml', { mk: T('gc.audit.name'), n: na })] : []) : null;
    if (JSON.stringify(g.legend) !== JSON.stringify(leg)) err(`legend ${JSON.stringify(g.legend)} (expected ${JSON.stringify(leg)})`);
  };
  chkPanel('r');
  chkPanel('a');
  if (d.r && d.a) {   // a passage both cite: in ② only
    const rs = new Set(d.r.ents.filter(x => x.t === 'psg').map(x => x.text)), both = d.a.ents.filter(x => x.t === 'psg' && rs.has(x.text));
    if (both.length) E.a.push(`${both.length} guideline passage(s) in both 「인용 출처」 panels: ${both.map(x => x.src).join(' | ')}`);
  }
  // S3: P011_claude|C3|Q5.1-05 — the AI rater's 지침 기준 quote (its words stand in the criterion; the audit objects that it is 감점
  // 기준, not 지침 기준) is a ② 「인용 출처」 entry that shows the AI's label, never moved into 「감점 기준」
  if (it.id === EV_S3_CRIT) {
    const x = (it.rater.refs || []).find(y => y.quote && evRubricGuide(y, it));
    const e = x && d.r ? d.r.ents.find(z => z.t === 'cq' && z.cq && z.cq[2] === x.quote) : null;
    const ok = !!x && evSpans(it.criterion, x.quote).length > 0 && !!e && e.lab === screenTerms(x.label) && /지침 기준/.test(e.lab || '');
    R.check(ok, `[${label}] the AI rater's 지침 기준 quote "${x && x.quote}" is not a ② 「인용 출처」 entry labelled "${x && screenTerms(x.label)}": ${JSON.stringify(e)}`);
    if (ok && COVER_RUNS.includes(R.name)) COVER.s3crit = true;
  }
  // S3: a 지침 기준 quote is never 「가이드라인 원문에서 그대로 찾지 못한 인용」
  ['r', 'a'].forEach(who => (d[who] ? d[who].ents : []).forEach(x => {
    if (x.t === 'cq' && x.cq && x.miss === T('gc.ak.guideNf') && (who === 'r' ? it.rater.refs : it.audits[0].refs).some(y => y.quote === x.cq[2] && evRubricGuide(y, it))) E[who].push(`the 지침 기준 quote "${x.cq[2]}" marked 「${x.miss}」`);
  }));
  const NAME = { s1: '① CDSS 답변 marks', miss: '「① 답변에 표시되지 않은 인용」', crit: '② 「감점 기준」', r: '② 「인용 출처」', a: '③ 「인용 출처」' };
  Object.keys(E).forEach(k => R.check(!E[k].length, `[${label}] evidence ${NAME[k]}: ${E[k].slice(0, 4).join(' | ')}${E[k].length > 4 ? ` (+${E[k].length - 4})` : ''}`));
  if (COVER_RUNS.includes(R.name)) COVER.ev.add(`${it.id}:${rev ? 'post' : 'pre'}`);
}

// the questions as the simulation expects them: question 1 (agree / disagree → the correct verdict + reasons, several, 기타 text),
// the locked ③ or ③ + question 2 (agree / disagree → reasons by the audit's kind, 기타 text, the conflict notice), the app state, the dock
async function checkQ(R, sess, it, label) {
  const s = sess.sim[it.id], st = simState(it, s), rv = it.rater.verdict;
  const d = await R.page.evaluate(() => {
    const box = (q) => {
      const r = document.getElementById('gcQ' + q);
      if (!r) return null;
      const bs = (a) => Array.from(r.querySelectorAll(`[${a}]`)).map(b => ({ id: b.getAttribute(a), p: b.getAttribute('aria-pressed'), t: (b.querySelector('b') || b).textContent }));
      const tx = (sel) => { const e = r.querySelector(sel); return e ? e.textContent : null; };
      const o = r.querySelector('#gcQ' + q + 'o');
      return { tag: tx('.gc-q-tag'), ask: tx('#gcQ' + q + 'h'), sub: tx('.gc-q-sub'), ch: bs('data-q' + q), v: bs('data-q' + q + 'v'), r: bs('data-q' + q + 'r'),
        vK: tx('#gcQ' + q + 'vK'), rK: tx('#gcQ' + q + 'rK'), other: o ? o.value : null, conflict: tx('.gc-conflict') };
    };
    const h = document.querySelector('#dock [data-act="to-q"]');
    return { q1: box(1), q2: box(2), slot: !!document.getElementById('gcAuditSlot'), step3: !!document.getElementById('gcStep3'), hint: h ? h.textContent : null,
      nextDis: (document.querySelector('#dock [data-act="next"]') || { getAttribute: () => 'missing' }).getAttribute('aria-disabled') };
  });
  const j = (await S(R.page)).j || {};
  const chs = (v) => JSON.stringify(['1:' + (v === true), '0:' + (v === false)]);
  const head = T('gc.q.reasons') + '*' + ' ' + T('gc.q.multi');
  const reasonsOk = (box, list, agree, codes, other, q) => {
    if (agree === false) {
      R.check(box.rK === head && JSON.stringify(box.r.map(b => b.id + ' ' + b.t)) === JSON.stringify(list.map(r => r.id + ' ' + r.label)),
        `[${label}] question ${q} reasons "${box.rK}" ${JSON.stringify(box.r.map(b => b.id))}`);
      R.check(box.r.filter(b => b.p === 'true').map(b => b.id).join() === pickedOf(list, codes).join(), `[${label}] question ${q} pressed reasons ${box.r.filter(b => b.p === 'true').map(b => b.id)} (expected ${pickedOf(list, codes)})`);
      R.check(pickedOf(list, codes).includes('other') ? box.other === other : box.other === null, `[${label}] question ${q} 기타 text ${JSON.stringify(box.other)}`);
    } else R.check(!box.r.length && box.rK === null && box.other === null, `[${label}] question ${q} reasons shown while ${agree}`);
  };
  const q1 = d.q1;
  if (!R.check(!!q1, `[${label}] no question 1`)) return;
  R.check(q1.tag === T('gc.q1.tag') && q1.ask === T('gc.q1.ask') + '*' && q1.sub === TX('gc.q1.subAkHtml', { nb: '2', vd: vLabel(rv) }), `[${label}] question 1 "${q1.tag}" / "${q1.ask}" / "${q1.sub}"`);
  R.check(JSON.stringify(q1.ch.map(b => b.id + ':' + b.p)) === chs(s.r_agree) && q1.ch.every(b => b.t === T(b.id === '1' ? 'gc.instrument.agree' : 'gc.instrument.disagree')),
    `[${label}] question 1 buttons ${JSON.stringify(q1.ch)} (expected ${s.r_agree})`);
  if (s.r_agree === false) {
    const opts = q1Opts(it);
    R.check(q1.vK === T('gc.q1.verdict') + '*' && JSON.stringify(q1.v.map(b => b.id)) === JSON.stringify(opts) && q1.v.every(b => b.t === q1OptLabel(it, b.id)),
      `[${label}] the correct verdict "${q1.vK}" ${JSON.stringify(q1.v.map(b => b.id + ' ' + b.t))}`);
    R.check(q1.v.filter(b => b.p === 'true').map(b => b.id).join() === (s.r_verdict || ''), `[${label}] pressed verdict ${q1.v.filter(b => b.p === 'true').map(b => b.id)} (expected ${s.r_verdict})`);
  } else R.check(!q1.v.length && q1.vK === null, `[${label}] the correct verdict shown while question 1 is ${s.r_agree}`);
  reasonsOk(q1, st.rl, s.r_agree, s.r_reasons, s.r_other, 1);
  if (s.revealed) {
    const q2 = d.q2;
    if (R.check(!!q2 && !d.slot && d.step3, `[${label}] the AI audit did not open: question 2 ${!!q2} slot ${d.slot} ③ ${d.step3}`)) {
      const a = it.audits[0], mk = markKey(a.mark);
      const op = a.corrected && a.corrected !== rv ? TX('gc.q2.op.changedHtml', { from: vLabel(rv), to: vLabel(it.final) })
        : TX(a.mark === 'major' ? 'gc.q2.op.majorKeptHtml' : 'gc.q2.op.keptHtml', { vd: vLabel(rv) });
      const sub = TX('gc.q2.subHtml', { op: `${MARK[mk]} ${T(`gc.instrument.mark.${mk}.label`)} ${op}` });
      R.check(q2.tag === T('gc.q2.tag') && q2.ask === T('gc.q2.ask') + '*' && q2.sub === sub, `[${label}] question 2 "${q2.tag}" / "${q2.ask}" / "${q2.sub}" (expected "${sub}")`);
      R.check(JSON.stringify(q2.ch.map(b => b.id + ':' + b.p)) === chs(s.a_agree) && q2.ch.every(b => b.t === T(b.id === '1' ? 'gc.instrument.agree' : 'gc.instrument.disagree')) && !q2.v.length,
        `[${label}] question 2 buttons ${JSON.stringify(q2.ch)} (expected ${s.a_agree})`);
      reasonsOk(q2, st.al, s.a_agree, s.a_reasons, s.a_other, 2);
      const note = st.note === 'verdict' ? TX('gc.q.noteVerdictHtml', { pv: vLabel(st.phys), af: vLabel(it.final) }) : st.note === 'basis' ? T('gc.q.noteBasis') : null;
      R.check(q2.conflict === note, `[${label}] conflict notice "${q2.conflict}" (expected "${note}")`);
    }
  } else R.check(!d.q2 && d.slot && !d.step3, `[${label}] question 2 / ③ shown before question 1 is complete (slot ${d.slot})`);
  const jr = { r_agree: j.r_agree, r_verdict: j.r_verdict || null, r_reasons: j.r_reasons || [], r_other: j.r_other || '', a_agree: j.a_agree, a_reasons: j.a_reasons || [],
    a_other: j.a_other || '', revealed: !!j.revealed, pre: j.pre_audit ? { r_agree: j.pre_audit.r_agree, phys: j.pre_audit.phys_verdict } : null, changes: j.changes };
  const sr = { r_agree: s.r_agree, r_verdict: s.r_verdict, r_reasons: s.r_reasons, r_other: s.r_other, a_agree: s.a_agree, a_reasons: s.a_reasons, a_other: s.a_other,
    revealed: s.revealed, pre: s.pre, changes: s.changes };
  R.check(JSON.stringify(jr) === JSON.stringify(sr), `[${label}] state ${JSON.stringify(jr)} (expected ${JSON.stringify(sr)})`);
  const hint = st.pending ? T(st.pending === 1 ? 'gc.dock.hintQ1' : 'gc.dock.hintQ2') + ' ↑' : null;
  R.check(d.hint === hint && (d.nextDis === 'true') === !st.complete, `[${label}] dock hint "${d.hint}" (expected "${hint}") / [다음] aria-disabled ${d.nextDis} (complete ${st.complete})`);
}

// one planned act: a gap walk ([다음] while something is missing) or an answer; returns true when it opened the AI audit
async function doAct(R, sess, it, a, label) {
  const page = R.page, s = sess.sim[it.id];
  if (a[0] === 'gap') {
    const st = simState(it, s);
    if (!R.check(!!st.gap && st.gap[0] === a[1], `[${label}] the plan walks ${a[1]} but the first gap is ${st.gap && st.gap[0]}`)) return false;
    await blocked(R, a[1], st.gap[1], T(st.pending === 1 ? 'gc.dock.hintQ1' : 'gc.dock.hintQ2'), label);
    return false;
  }
  const [t, v] = a, q = t[1];
  const list = q === '1' ? raterList(it) : reasonList(it), had = pickedOf(list, q === '1' ? s.r_reasons : s.a_reasons);
  if (t === 'q1o' || t === 'q2o') await page.fill(`#gcQ${q}o`, v);
  else await page.click(t === 'q1' || t === 'q2' ? `#gcQ${q} [data-q${q}="${v ? 1 : 0}"]` : `#gcQ${q} [data-${t}="${v}"]`);
  const opened = simAct(it, s, a);
  if (opened) await page.waitForSelector('#gcStep3', { timeout: 4000 }).catch(() => {});
  if ((t === 'q1r' || t === 'q2r') && v === 'other' && !had.includes('other')) {   // 기타 newly picked: the focus is in its text field
    const f = await page.evaluate(() => document.activeElement && document.activeElement.id);
    R.check(f === `gcQ${q}o`, `[${label}] 기타 picked in question ${q}: focus on "${f}" (expected its text field)`);
  }
  await checkQ(R, sess, it, `${label} ${a.join(':')}`);
  return opened;
}
// answers whatever is still missing with plain choices (agree / 'same' + 근거 / the first reason / 기타 text)
async function completeJudgment(R, sess, it, label) {
  for (let x = 0; x < 8; x++) {
    const s = sess.sim[it.id], st = simState(it, s);
    if (st.complete || !st.gap) return;
    const g = st.gap[0];
    const a = g === 'gc.err.q1' ? ['q1', true] : g === 'gc.err.q1verdict' ? ['q1v', 'same'] : g === 'gc.err.q1reason' ? ['q1r', 'support']
      : g === 'gc.err.q2' ? ['q2', true] : g === 'gc.err.q2reason' ? ['q2r', st.al.find(r => r.id !== 'other').id]
      : [st.gap[1] === '#gcQ1o' ? 'q1o' : 'q2o', `e2e 기타 ${it.element}`];
    await doAct(R, sess, it, a, label);
  }
}

// ② 「감점 기준」 / 「인용 출처 n」 and ③ 「인용 출처 n」: open state of each panel (aria-expanded, visible, guideline passages inside)
async function tglInfo(page) {
  return page.evaluate((ids) => Object.fromEntries(ids.map(id => {
    const p = document.getElementById(id), b = document.getElementById(id + 'T');
    return [id, p ? { open: !p.hidden, ex: b ? b.getAttribute('aria-expanded') : null, guide: p.hasAttribute('data-guide'), shown: p.getClientRects().length > 0 } : null];
  })), Object.values(AK_PNL));
}
async function checkOpened(R, sess, it, L) {
  const o = ((await S(R.page)).j || {}).opened || {}, rec = sess.opened[it.id];
  R.check(!!o.criterion === rec.criterion && !!o.full_answer === rec.full_answer && !!o.patient === rec.patient && !!o.source === rec.source &&
    (Number(o.refs) || 0) === rec.refs && (Number(o.peers) || 0) === rec.peers && (Number(o.cites) || 0) === rec.cites,
  `[${L}] opened ${JSON.stringify(o)} (expected ${JSON.stringify(rec)})`);
}
// an open panel (E1): its text with every 「전체」 (<details>) inside expanded — blinding, no rubric field name, no horizontal scroll of
//   the page or of the panel — then the <details> restored (the app keeps their state in ui.akMore) and the whole screen (checkScreen)
async function checkOpenPanel(R, id, label) {
  const r = await R.page.evaluate(({ pid, src, fl, fre }) => {
    const p = document.getElementById(pid);
    if (!p || p.hidden) return null;
    const ds = Array.from(p.querySelectorAll('details')), was = ds.map(x => x.open);
    ds.forEach(x => { x.open = true; });
    const txt = p.innerText, m = txt.match(new RegExp(src, fl)), fm = txt.match(new RegExp(fre));
    const res = { n: ds.length, sw: document.documentElement.scrollWidth, w: window.innerWidth, psw: p.scrollWidth, pcw: p.clientWidth,
      blind: m ? txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') : null, field: fm ? txt.slice(Math.max(0, fm.index - 30), fm.index + 40).replace(/\s+/g, ' ') : null };
    ds.forEach((x, i) => { x.open = was[i]; });
    return res;
  }, { pid: id, src: BLIND.re.source, fl: BLIND.re.flags, fre: FIELD_RE.source });
  if (!R.check(!!r, `[${label}] ${id} is not open`)) return;
  R.check(!r.blind, `[${label}] blinding: "…${r.blind}…" in the open ${id}`);
  R.check(!r.field, `[${label}] a rubric field name in the open ${id}: …${r.field}…`);
  R.check(r.sw <= r.w + 1 && r.psw <= r.pcw + 1, `[${label}] the open ${id} (${r.n} 「전체」 expanded) scrolls sideways: page ${r.sw} > ${r.w} or panel ${r.psw} > ${r.pcw}`);
  await sleep(30);   // the <details> toggle events (coalesced) settle on the restored state
  await checkScreen(R, `${label} ${id} open`);
}
// the expected open state of the panels of a judgment the run left a panel open on (R.pnl, E5) follows every click
const notePnl = (R, it, b1) => { if (R.pnl && R.pnl.id === it.id) Object.entries(AK_PNL).forEach(([k, id]) => { if (b1[id]) R.pnl[k] = b1[id].open; }); };
// one toggle click: its panel opens / closes (aria-expanded = shown); opening one of ②'s two closes the other, ③'s leaves ② alone;
//   counted as the app counts it (opened.criterion; 「인용 출처」: opened.cites + opened.source when the oracle's list holds a guideline
//   passage / not-found guideline quote — data-guide must say the same)
async function clickTgl(R, sess, it, key, label) {
  const page = R.page, rec = sess.opened[it.id], id = AK_PNL[key];
  const b0 = await tglInfo(page);
  if (!R.check(!!b0[id], `[${label}] no panel ${id}`)) return false;
  await page.click(`#${id}T`);
  const b1 = await tglInfo(page), open = !b0[id].open;
  R.check(b1[id].open === open && b1[id].shown === open && b1[id].ex === String(open), `[${label}] toggle ${key}: open ${b1[id].open} shown ${b1[id].shown} aria-expanded ${b1[id].ex} (expected ${open})`);
  const other = key === 'crit' ? AK_PNL.r : key === 'r' ? AK_PNL.crit : null;
  Object.values(AK_PNL).filter(x => x !== id && b0[x]).forEach(x => {
    const want = open && x === other ? false : b0[x].open;
    R.check(b1[x].open === want && b1[x].ex === String(want), `[${label}] toggle ${key}: ${x} open ${b1[x].open} aria-expanded ${b1[x].ex} (expected ${want})`);
  });
  notePnl(R, it, b1);
  const guide = key !== 'crit' && evGuide(evCiteList(it, key));
  if (key !== 'crit') R.check(b1[id].guide === guide, `[${label}] toggle ${key}: data-guide ${b1[id].guide} (computed ${guide})`);
  if (open) { if (key === 'crit') rec.criterion = true; else { rec.cites++; if (guide) rec.source = true; } }
  await checkOpened(R, sess, it, `${label} toggle ${key}`);
  if (open) await checkOpenPanel(R, id, `${label} toggle ${key}`);
  return open;
}
// ③'s first entries → ② (a pointer click): the ② panel opens (the other ② panel closes), is scrolled to and gets the focus; ③ stays open
async function clickGo(R, sess, it, key, label) {
  const page = R.page, rec = sess.opened[it.id], id = AK_PNL[key];
  const b0 = await tglInfo(page);
  await page.click(`#${AK_PNL.a} [data-akgo="${key}"]`);
  await page.waitForFunction((pid) => document.activeElement && document.activeElement.id === pid, id, { timeout: 3000 }).catch(() => {});
  await settleScroll(page);
  const b1 = await tglInfo(page);
  const v = await page.evaluate((pid) => { const p = document.getElementById(pid), r = p.getBoundingClientRect(), tb = document.getElementById('topbar').getBoundingClientRect();
    return { f: document.activeElement && document.activeElement.id, top: Math.round(r.top), bottom: Math.round(r.bottom), tb: Math.round(tb.bottom), h: innerHeight }; }, id);
  R.check(b1[id].open && b1[id].shown && b1[id].ex === 'true' && v.f === id, `[${label}] ③ → ② ${key}: open ${b1[id].open} aria-expanded ${b1[id].ex} focus "${v.f}" (expected ${id})`);
  R.check(v.top < v.h && v.bottom > v.tb, `[${label}] ③ → ② ${key}: the panel is not on screen (${v.top}–${v.bottom}, top bar ${v.tb}, height ${v.h})`);
  const other = key === 'crit' ? AK_PNL.r : AK_PNL.crit;
  if (b1[other]) R.check(!b1[other].open, `[${label}] ③ → ② ${key}: ${other} still open`);
  R.check(b1[AK_PNL.a].open, `[${label}] ③ → ② ${key} closed ③ 「인용 출처」`);
  notePnl(R, it, b1);
  (R.goKeys = R.goKeys || new Set()).add(key);
  if (COVER_RUNS.includes(R.name)) COVER.go.add(key);
  const guide = key === 'r' && evGuide(evCiteList(it, 'r'));
  if (key === 'r') R.check(b1[id].guide === guide, `[${label}] ③ → ② r: data-guide ${b1[id].guide} (computed ${guide})`);
  if (!b0[id].open) { if (key === 'crit') rec.criterion = true; else { rec.cites++; if (guide) rec.source = true; } }
  await checkOpened(R, sess, it, `${label} go ${key}`);
  await checkOpenPanel(R, id, `${label} go ${key}`);
}
// 「환자 기록 보기」 inside a 「인용 출처」 panel: the patient drawer (opened.patient)
async function ptFromPanel(R, sess, it, id, label) {
  const page = R.page, sel = `#${id} .gc-ak-ptbtn`;
  if (!(await page.$(sel))) return false;
  await page.click(sel);
  const shown = await page.waitForSelector('#drawer:not([hidden])', { timeout: 4000 }).then(() => true, () => false);
  if (!R.check(shown, `[${label}] 「환자 기록 보기」 in ${id} did not open the patient record`)) return false;
  const t = await page.$eval('#drawerTitle', e => e.textContent);
  R.check(t === T('gc.drawer.titleId', { id: it.patient }), `[${label}] drawer title "${t}"`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#drawer', { state: 'hidden' });
  sess.opened[it.id].patient = true;
  R.ptPanel = (R.ptPanel || 0) + 1;
  await checkOpened(R, sess, it, `${label} patient`);
  return true;
}
// the toggles of one judgment: 'pre' (before question 1) ② 「감점 기준」 (+ its guideline-source pop-up) → 「인용 출처」 (the first closes; its
//   patient button) → 「감점 기준」 again (the second closes) → closed; 'post' (the audit open) ③ 「인용 출처」 (its patient button, its go
//   entries to ②) → everything closed again
async function exerciseToggles(R, sess, u, it, label, phase, refsMode) {
  const page = R.page, L = `${label} ${phase}`, has = await tglInfo(page);
  (R.tglItems = R.tglItems || new Set()).add(`${it.id}:${phase}`);
  if (phase === 'pre') {
    if (has[AK_PNL.crit]) {
      await clickTgl(R, sess, it, 'crit', L);
      if (refsMode && refsMode !== 'none') { const b = (await refButtons(page)).find(x => x.type === 'src' && x.visible); if (b) await openOneRef(R, sess, u, it, b, L); }
      if (!R.tglShot) { R.tglShot = true; await shot(R, `tgl_crit_${it.id.split('|').join('_')}`); }
    }
    if (has[AK_PNL.r]) {
      await clickTgl(R, sess, it, 'r', L);
      await ptFromPanel(R, sess, it, AK_PNL.r, L);
      if (!R.tglShotR) { R.tglShotR = true; await page.$eval('#' + AK_PNL.r, e => e.scrollIntoView({ block: 'center' })); await shot(R, `tgl_cite_${it.id.split('|').join('_')}`); }
      if (has[AK_PNL.crit]) await clickTgl(R, sess, it, 'crit', L);
    }
  } else if (has[AK_PNL.a]) {
    await clickTgl(R, sess, it, 'a', L);
    await ptFromPanel(R, sess, it, AK_PNL.a, L);
    const gos = await page.$$eval(`#${AK_PNL.a} [data-akgo]`, els => els.map(e => e.getAttribute('data-akgo')));
    for (const g of gos) await clickGo(R, sess, it, g, L);
    if (gos.length && !R.goShot) { R.goShot = true; await shot(R, `tgl_go_${it.id.split('|').join('_')}`); }
  }
  for (const key of ['crit', 'r', 'a']) {   // everything closed again
    const t = await tglInfo(page);
    if (t[AK_PNL[key]] && t[AK_PNL[key]].open) await clickTgl(R, sess, it, key, L + ' close');
  }
}

// reference pop-ups: the peer markers (② AI 채점 reason, ③ AI 감사 opinion) and the guideline-source button inside 「감점 기준」
async function refButtons(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#main [data-ref]')).map(b => ({
    idx: b.getAttribute('data-ref'), type: b.classList.contains('gc-ak-srcbtn') ? 'src' : (b.getAttribute('data-kind') || 'other'),
    where: b.closest('#gcAkCrit') ? 'crit' : b.closest('#gcStep3') ? 'audit' : b.closest('#gcStep2') ? 'rater' : b.closest('#gcStep1') ? 'answer' : '',
    peer: b.getAttribute('data-peer'), visible: b.getClientRects().length > 0
  })));
}
async function openRefs(R, sess, u, it, mode, label, where) {   // the visible peer markers of one step (mode 'all' | 'kinds' | 'none')
  if (!mode || mode === 'none') return;
  const btns = (await refButtons(R.page)).filter(b => b.visible && b.type === 'peer' && b.where === where);
  const pick = mode === 'all' ? btns : btns.slice(0, 1);
  for (const b of pick) await openOneRef(R, sess, u, it, b, label);
}
async function openOneRef(R, sess, u, it, b, label, inspect) {   // inspect = more checks while the pop-up is open
  const page = R.page, rec = sess.opened[it.id];
  const how = ['escape', 'backdrop', 'button'][R.refN % 3];
  R.refN++;
  (R.refTypes = R.refTypes || new Set()).add(b.type + '@' + b.where);
  const sel = `#main [data-ref="${b.idx}"]`;
  await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.setAttribute('data-e2e-opener', '1'); }, sel);
  await page.click(sel);
  await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
  await page.waitForFunction(() => ['refDlg', 'refBackdrop'].every(id => {
    const e = document.getElementById(id);
    return !e || !e.getAnimations || e.getAnimations().every(a => a.playState !== 'running' && !a.pending);
  }), null, { timeout: 4000 }).catch(() => {});
  await sleep(60);
  rec.refs++;
  if (b.type === 'src') rec.source = true;
  if (b.type === 'peer') rec.peers = (rec.peers || 0) + 1;
  const d = await page.evaluate(() => {
    const dlg = document.getElementById('refDlg'), who = document.getElementById('refDlgWho'), a = document.activeElement, body = document.getElementById('refDlgBody');
    return { role: dlg.getAttribute('role'), modal: dlg.getAttribute('aria-modal'), lab: dlg.getAttribute('aria-labelledby'),
      nDlg: Array.from(document.querySelectorAll('[role="dialog"], dialog')).filter(x => !x.hidden && x.getClientRects().length).length,
      title: document.getElementById('refDlgTitle').textContent, who: who.hidden ? null : who.textContent, active: a ? (a.id || a.className) : '',
      inDlg: dlg.contains(a), text: dlg.innerText, sw: body.scrollWidth, cw: body.clientWidth, inert: document.getElementById('layout').inert };
  });
  const L = `${label} ref ${b.type}@${b.where}`;
  R.check(d.role === 'dialog' && d.modal === 'true' && d.lab === 'refDlgTitle' && d.nDlg === 1 && d.inert === true, `[${L}] dialog ${JSON.stringify([d.role, d.modal, d.lab, d.nDlg, d.inert])}`);
  R.check(d.inDlg && d.sw <= d.cw + 1, `[${L}] focus ${d.active} in dialog ${d.inDlg}, body ${d.sw}/${d.cw}`);
  const bm = d.text.match(BLIND.re);
  R.check(!bm, `[${L}] blinding: "${bm && bm[0]}" in the pop-up`);
  if (b.type === 'src') {
    R.check(d.title === T('gc.refdlg.srcTitle', { el: it.element }) && d.who === null && b.where === 'crit', `[${L}] title "${d.title}" who "${d.who}" in ${b.where}`);
  } else if (b.type === 'peer') {   // the judgment an audit opinion / AI rater reason cites (checked in full by the 'peers' runs)
    const p = (it.peers || [])[Number(b.peer)];
    if (R.check(!!p && p.by === b.where, `[${L}] marker data-peer ${b.peer} in ${b.where}: ${p && p.by}`)) {
      const want = T(p.by === 'rater' ? 'gc.refdlg.peerTitleR' : 'gc.refdlg.peerTitle');
      const who = peerWho(T, u, p);
      R.check(d.title === want && d.who === who && d.active === 'refDlgClose', `[${L}] title "${d.title}" who "${d.who}" (expected "${want}" / "${who}") focus ${d.active}`);
    }
  } else R.fail(`[${L}] an unexpected pop-up button (${b.type}, title "${d.title}")`);
  if (inspect) await inspect();
  if (R.refN <= 3 || (inspect && R.refN <= 8)) await shot(R, `dlg_${b.type}`);
  if (how === 'escape') await page.keyboard.press('Escape');
  else if (how === 'button') await page.click('#refDlgClose');
  else {
    const pt = await page.evaluate(() => {
      const c = [[innerWidth / 2, 6], [6, 6], [innerWidth - 6, 6], [6, innerHeight / 2], [innerWidth - 6, innerHeight / 2], [innerWidth / 2, innerHeight - 6]];
      for (const [x, y] of c) { const e = document.elementFromPoint(x, y); if (e && e.id === 'refBackdrop') return [x, y]; }
      return null;
    });
    if (R.check(!!pt, `[${L}] no backdrop area to click`)) await page.mouse.click(pt[0], pt[1]);
    else await page.keyboard.press('Escape');
  }
  await page.waitForSelector('#refDlg', { state: 'hidden', timeout: 3000 }).catch(() => {});
  const c = await page.evaluate(() => ({ hidden: document.getElementById('refDlg').hidden, bd: document.getElementById('refBackdrop').hidden,
    inert: document.getElementById('layout').inert, back: !!document.activeElement && document.activeElement.getAttribute('data-e2e-opener') === '1' }));
  R.check(c.hidden && c.bd && !c.inert, `[${L}] not closed by ${how}: ${JSON.stringify(c)}`);
  R.check(c.back, `[${L}] focus did not return to the opener after ${how}`);
  await page.evaluate(() => document.querySelectorAll('[data-e2e-opener]').forEach(e => e.removeAttribute('data-e2e-opener')));
  await checkOpened(R, sess, it, L);
}
// 전체 답변 보기 (①) · the patient drawer of the top bar (opened.full_answer / patient)
async function openExtras(R, sess, it, label) {
  const page = R.page, rec = sess.opened[it.id];
  await page.click('#gcStep1 details[data-track="full_answer"] > summary');
  rec.full_answer = true;
  await page.click('#patientBtn');
  await page.waitForSelector('#drawer:not([hidden])');
  const t = await page.$eval('#drawerTitle', e => e.textContent);
  R.check(t === T('gc.drawer.titleId', { id: it.patient }), `[${label}] drawer title "${t}"`);
  await checkScreen(R, label + ' drawer');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#drawer', { state: 'hidden' });
  rec.patient = true;
  await checkOpened(R, sess, it, label + ' extras');
}
// the restart question of a v7 session: '{M월 D일}에 시작한 Part A · 모델 B · 2/4 · 판정 n건 완료' (decision D3: the model letter).
//   n = judgments confirmed with [다음] (or [이전]) — an answer only picked on the screen is not counted (finding F5; gc.js itemsDone =
//   complete + sent). done defaults to the complete judgments of the simulation without the open one (open = its id): a caller that
//   reloads on a judgment not yet left passes it, since its plan can make it complete before the last act (another reason or verdict
//   first, e.g. K % 7 === 3) — counting it then depended on the random model order of the preview session
function akLine(sess, uNow, done, open) {
  if (done === undefined) done = Object.keys(sess.sim).filter(id => id !== open && simState(ITEM[id], sess.sim[id]).complete).length;
  const lab = PART(sess.part).label.ko.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${lab} · 모델 ${LET[uNow - 1]} · ${uNow}/${sess.order.length} · 판정 ${done}건 완료$`);
}
// '하던 검증이 있습니다' → 「이어서 하기」 (want = { line: RegExp, where, changed }); false when the question did not come.
//   changed: a session of another set than the page's (decision D2) — the 'method changed' line between the session line and the buttons.
//   No note under the buttons (PI 2026-12-06, concise: the buttons say what they do)
async function passResumeAsk(R, label, want, noClick) {
  const page = R.page;
  const shown = await page.waitForSelector('#resumeAsk', { timeout: 15000 }).then(() => true, () => false);
  if (!R.check(shown, `[${label}] no restart question ('하던 검증이 있습니다')`)) return false;
  const a = await page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return { asking: window.__GC_APP__.asking(), eyebrow: tx('#resumeAsk .eyebrow'), h1: tx('#resumeAsk h1'), line: tx('#resumeAsk .gc-resume-line'),
      bt: tx('#resumeBtn .gc-resume-bt'), sub: tx('#resumeBtn .gc-btn-sub'), restart: tx('#restartBtn'), note: tx('#resumeAsk .gc-resume-note'),
      changed: tx('#resumeAsk #resumeChanged'), changedBeforeBtn: (() => { const c = document.getElementById('resumeChanged'), b = document.getElementById('resumeBtn');
        return !!(c && b && (c.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)); })(),
      preview: !!(window.__GC_APP__.state() || {}).preview,
      dock: document.getElementById('dock').innerHTML.trim(), top: document.getElementById('topbarProgress').textContent,
      focus: document.activeElement && document.activeElement.id, steps: !!document.querySelector('ol.gc-steps, .gc-picks'),
      raw: localStorage.getItem('gc:state:v2') };
  });
  R.check(a.asking === true && a.eyebrow === T('gc.resume.eyebrow') && a.h1 === T('gc.resume.title') && a.restart === T('gc.resume.restart') && a.note === null,
    `[${label}] restart question texts ${JSON.stringify([a.asking, a.eyebrow, a.h1, a.restart, a.note])} (no note expected)`);
  R.check(want.changed ? (a.changed === T('gc.resume.changed') && a.changedBeforeBtn) : a.changed === null,
    `[${label}] 'method changed' line ${JSON.stringify(a.changed)} before the buttons ${a.changedBeforeBtn} (expected ${want.changed ? 'shown' : 'none'})`);
  R.check(want.line.test(a.line || ''), `[${label}] restart question line "${a.line}" (expected ${want.line})`);
  R.check(a.bt === T('gc.resume.btn') && a.sub === want.where, `[${label}] 「이어서 하기」 "${a.bt}" / "${a.sub}" (expected "${want.where}")`);
  R.check(!/E2E 검증자/.test(a.line || ''), `[${label}] the evaluator's name on the restart question`);
  R.check(!a.dock && !a.top && !a.steps && a.focus === 'resumeTitle', `[${label}] restart question: dock "${a.dock.slice(0, 40)}" top bar "${a.top}" session screen ${a.steps} focus ${a.focus}`);
  await checkScreen(R, label + ' question');
  await sleep(1300);
  R.check((await lsGet(page, 'gc:state:v2')) === a.raw, `[${label}] the stored session changed while the restart question showed`);
  if (!R.askShot) { R.askShot = true; await shot(R, label + ' question'); }
  if (noClick) return true;
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(520);   // the ghost-tap guard (VR2) ignores taps where 「이어서 하기」 was for 450 ms (checked by the run 'ghost-tap')
  return true;
}

// reload in the middle of a judgment: the question → 「이어서 하기」 → the same judgment, the same answers (state and screen)
async function resumeMidItem(R, sess, u, it, k, n, label) {
  const page = R.page;
  await sleep(600);   // '기타' text is saved 400 ms after typing
  const before = await S(page), snap0 = await pressedSnapshot(page);
  await page.reload();
  R.pnl = null;   // a reload: every toggle closed
  await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
  await passResumeAsk(R, label, { where: T('gc.resume.at.akItem', { m: LET[u], k }), line: akLine(sess, u + 1, undefined, it.id) });
  sess.sim[it.id].visits++;
  const after = await S(page), snap1 = await pressedSnapshot(page);
  R.check(after.stepIdx === before.stepIdx && after.itemId === before.itemId, `[${label}] resumed on ${after.itemId}, not ${before.itemId}`);
  R.check(after.session_id === before.session_id && after.resumes === before.resumes + 1, `[${label}] session ${after.session_id} resumes ${after.resumes}`);
  const keys = ['r_agree', 'r_verdict', 'r_reasons', 'r_other', 'a_agree', 'a_reasons', 'a_other', 'revealed', 'pre_audit', 'changes', 'opened'];
  const diff = keys.filter(x => JSON.stringify(before.j[x]) !== JSON.stringify(after.j[x]));
  R.check(!diff.length, `[${label}] answers changed by the reload: ${diff.map(x => x + ' ' + JSON.stringify(before.j[x]) + '→' + JSON.stringify(after.j[x])).join('; ')}`);
  R.check(JSON.stringify(snap0) === JSON.stringify(snap1), `[${label}] screen after the reload differs: ${JSON.stringify(snap0)} → ${JSON.stringify(snap1)}`);
  await checkItem(R, sess, u, it, k, n, label + ' resumed');
  await shot(R, label);
}
// E5: the panel kept open through the reveal is still open (aria-expanded true, shown) and now holds the AI audit's marks / quotes
async function checkKept(R, it, key, label) {
  const id = AK_PNL[key];
  const d = await R.page.evaluate((pid) => { const p = document.getElementById(pid), b = document.getElementById(pid + 'T');
    return { open: !!p && !p.hidden && p.getClientRects().length > 0, ex: b ? b.getAttribute('aria-expanded') : null,
      a: p ? p.querySelectorAll('mark.gc-hl.a, blockquote.gc-ak-cq.a').length : 0 }; }, id);
  R.check(d.open && d.ex === 'true' && d.a > 0, `[${label}] the panel ${id} kept open through the reveal: open ${d.open} aria-expanded ${d.ex}, ${d.a} marks / quotes of the AI audit`);
  R.keep.revealed = label;
}
async function pressedSnapshot(page) {
  return page.evaluate(() => ({
    pressed: Array.from(document.querySelectorAll('#main [aria-pressed="true"]')).map(b => Array.from(b.attributes)
      .filter(a => a.name.startsWith('data-')).map(a => a.name + '=' + a.value).join(',')).sort(),
    other: Array.from(document.querySelectorAll('#main textarea.gc-other')).map(t => t.id + '=' + t.value).sort()
  }));
}

// the runs whose final answers make up the answer coverage (the three preview chains)
const COVER_RUNS = ['a-b-iphone', 'b-a-desktop', 'se-dark'];
async function runItem(R, sess, u, it, k, n) {
  const page = R.page, cfg = sess.cfg, m = LET[u], label = `${sess.part} ${m}${k}`;
  sess.k++;
  const K = sess.k;
  const s = sess.sim[it.id] = newSim();
  s.visits = 1;
  sess.opened[it.id] = { criterion: false, full_answer: false, patient: false, source: false, refs: 0, peers: 0, cites: 0 };
  await checkItem(R, sess, u, it, k, n, label);
  if (R.keep && R.keep.pending) {   // E5: the judgment after the one left with a panel open starts with every toggle closed
    const t = await tglInfo(page), open = Object.entries(t).filter(([, v]) => v && (v.open || v.ex !== 'false')).map(([id]) => id);
    R.check(!open.length, `[${label}] toggles open on entering, after ${R.keep.label} was left with ${AK_PNL[R.keep.key]} open: ${open.join(', ')}`);
    R.keep.pending = false; R.keep.next = label;
  }
  await checkQ(R, sess, it, label + ' start');
  if (k === 1 && cfg.revisit && cfg.revisit(u)) await revisitChoice(R, sess, u, it);
  if (cfg.shots && cfg.shots(u, k)) await shot(R, `item_${label}`, true);
  const tgl = !!(cfg.toggles && cfg.toggles(K)), refs = cfg.refs ? cfg.refs(K) : 'none';
  // before question 1: ② only (the AI audit is locked) — its toggles, its peer markers
  if (tgl) await exerciseToggles(R, sess, u, it, label, 'pre', refs);
  await openRefs(R, sess, u, it, refs, label, 'rater');
  if (cfg.peers && (it.peers || []).some(p => p.by === 'rater')) await checkPeerDialogs(R, sess, u, it, label, !!cfg.kbd, 'rater');
  if (cfg.extras && cfg.extras(K)) await openExtras(R, sess, it, label);
  const plan = sess.planner(it, K);
  const resumeHere = cfg.resumeAt && cfg.resumeAt.u === u && cfg.resumeAt.k === k;
  // E5 (once per run): a panel left OPEN through the reveal — ② 「인용 출처」 when the audit shares a passage with it, else ② 「감점 기준」
  //   when the audit marks the criterion; after the reveal it is still open and shows the audit's marks; it is left open when the
  //   judgment is left (the next one starts closed)
  let keep = null;
  if (tgl && !R.keep && k < n && !resumeHere) {
    const la = evCiteList(it, 'a');
    keep = la.some(e => e.t === 'go' && e.key === 'r') ? 'r' : la.some(e => e.t === 'go' && e.key === 'crit') ? 'crit' : null;
    if (keep) {
      R.keep = { id: it.id, key: keep, label };
      R.pnl = { id: it.id, crit: false, r: false, a: false };
      await clickTgl(R, sess, it, keep, label + ' keep open');
    }
  }
  for (const [i, a] of plan.acts.entries()) {
    if (resumeHere && i === plan.acts.length - 1) await resumeMidItem(R, sess, u, it, k, n, label + ' reload');
    if (await doAct(R, sess, it, a, label)) {
      // question 1 complete: ③ AI 감사 + question 2 open (once) — the screen again, ③'s toggles and peer markers
      await checkItem(R, sess, u, it, k, n, label + ' audit open');
      if (keep) await checkKept(R, it, keep, label + ' audit open');
      if (tgl) await exerciseToggles(R, sess, u, it, label, 'post', refs);
      if (keep) { await clickTgl(R, sess, it, keep, label + ' keep open again'); R.keep.left = true; }
      await openRefs(R, sess, u, it, refs, label + ' audit', 'audit');
      if (cfg.peers && (it.peers || []).some(p => p.by === 'audit')) await checkPeerDialogs(R, sess, u, it, label + ' audit', !!cfg.kbd, 'audit');
      if (cfg.shots && cfg.shots(u, k)) await shot(R, `item_${label}_audit`, true);
    }
  }
  const st = simState(it, s);
  R.check(st.complete, `[${label}] the plan left the judgment incomplete (gap ${JSON.stringify(st.gap)})`);
  sess.ans[it.id] = { u, k, n };
  if (COVER_RUNS.includes(R.name)) {   // what was finally sent
    if (s.r_agree === true) COVER.q1.add(`${it.rater.verdict}:agree`);
    else {
      COVER.q1.add(`${it.rater.verdict}:${s.r_verdict}`);
      const rc = pickedOf(st.rl, s.r_reasons);
      rc.forEach(c => COVER.raterCodes.add(c));
      if (rc.length > 1) COVER.multiR++;
    }
    if (s.a_agree === true) COVER.auditPairs.add(`${st.kind}:agree`);
    else {
      const ac = pickedOf(st.al, s.a_reasons);
      ac.forEach(c => COVER.auditPairs.add(`${st.kind}:${c}`));
      if (ac.length > 1) COVER.multiA++;
    }
    if (st.note) COVER.notes.add(st.note);
    if (s.changes) COVER.flips++;
    if (s.pre && (s.pre.r_agree !== s.r_agree || s.pre.phys !== st.phys)) COVER.preDiff = (COVER.preDiff || 0) + 1;
    if (tgl) COVER.tglItems.add(it.id);
    COVER.items.add(it.id);
  }
  sess.sent[it.id] = (sess.sent[it.id] || 0) + 1;   // completed → one gc_judgment when it is left
  // [이전] inside a model (from judgment k ≥ 2): the previous judgment with its answers, then forward again
  if (cfg.backAt && cfg.backAt.u === u && cfg.backAt.k === k && k >= 2) {
    const prev = sess.items[sess.ord[it.id] - 2];
    const snapPrev = sess.sim[prev.id];
    await clickBack(R, label + ' back');
    snapPrev.visits++;
    await checkItem(R, sess, u, prev, k - 1, n, label + ' back');
    await checkQ(R, sess, prev, label + ' back answers');
    await clickNext(R, label + ' back next');
    s.visits++;
    await checkItem(R, sess, u, it, k, n, label + ' again');
    await checkQ(R, sess, it, label + ' again answers');
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Judgments a text cites (peers): marker placement on every judgment screen, the pop-up in full ('peers' runs)
// ---------------------------------------------------------------------------------------------------------------------------
// the cite parser of tools/cases_lib/peers.py (ported: the same regular expression, order and de-duplication; the 'peer-rules' run
// checks it on the shared cases tools/fixtures/gc_peer_cites.json) — run on the DISPLAYED text, it says where each cite is; the page
// reads the text with its own copy (gc.js peerCites, checked by tools/test_gc.js)
const CITE_N = '[1-9](?![.0-9])', CITE_AND = '\\s*(?:와|과|및)\\s*',
  CITE_NEXT = '(?=[은는의도에을를와과,·)]|이(?!상|하|내)|가(?!지)|\\s+(?:모두|둘|각각|역시|또한|사이|간|중|및|와|과)|\\s*$)';
const CITE_LIST = `${CITE_N}(?:(?:\\s*[·,]\\s*|${CITE_AND})${CITE_N}${CITE_NEXT})*`;
const CITE_EL = 'Q[0-9]\\.[0-9]+-[0-9]+', CITE_ELS = `${CITE_EL}(?:(?:\\s*[·,]\\s*|${CITE_AND})${CITE_EL})*`;
const CITE_RE = `조합\\s*(?<l1>${CITE_LIST})\\s*의\\s*(?<e1>${CITE_ELS})|(?<e2>${CITE_EL})\\s*\\(\\s*조합\\s*(?<l2>${CITE_LIST})\\s*\\)` +
  `|(?<e3>${CITE_EL})|조합\\s*(?<l4>${CITE_LIST})`;
function citesOf(text, combo, element) {
  const s = String(text || ''), re = new RegExp(CITE_RE, 'g'), ks = (x) => (x.match(/[1-9]/g) || []).map(Number), hits = [];
  let m;
  while ((m = re.exec(s))) {
    const g = m.groups;
    let pairs;
    if (g.e1 !== undefined) pairs = ks(g.l1).flatMap(k => g.e1.match(new RegExp(CITE_EL, 'g')).map(e => [k, e]));   // 1. 조합 2·3의 Q…·Q…
    else if (g.e2 !== undefined) pairs = ks(g.l2).map(k => [k, g.e2]);                                             // 2. Q…(조합 2)
    else if (g.e3 !== undefined) pairs = [[combo, g.e3]];                                                         // 3. Q… (its combination)
    else if (/^\s*의\s*Q[0-9]/.test(s.slice(m.index + m[0].length))) continue;                                   // '조합 2의 Q3.8 …': none
    else pairs = ks(g.l4).map(k => [k, element]);                                                                 // 4. 조합 2 · 조합 1과 3
    pairs.forEach(([c, e], n) => { if (!(c === combo && e === element)) hits.push([m.index, c, n, e, m[0]]); });
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const seen = new Set(), out = [];
  hits.forEach(h => { const k = h[1] + '|' + h[3]; if (!seen.has(k)) { seen.add(k); out.push({ pos: h[0], combo: h[1], element: h[3], cite: h[4] }); } });
  return out;
}
function splitSentsT(text) {   // gc.js splitSents
  const out = [], s = String(text || '');
  let st = 0;
  for (let k = 0; k < s.length; k++) if ('.!?'.includes(s[k]) && (k + 1 === s.length || /\s/.test(s[k + 1]))) { out.push(s.slice(st, k + 1)); st = k + 1; }
  if (s.slice(st).trim()) out.push(s.slice(st));
  return out;
}
// the displayed text of ③ (audit opinion) / ② (AI rater reason) as gc.js passes it to the marker code (screenTerms, trimmed)
const peerText = (it, by) => screenTerms((by === 'audit' ? it.audits[0].explanation : it.rater.reason) || '').trim();
// every peer marker: in the right step (② the AI rater's reason; ③ the AI audit's opinion, only once the audit is open — rev), after
// the right sentence (the one holding the first cite of its combination × element in the displayed text), with its label; no hint
// lines under the markers (lang = 'ko' | 'en')
async function checkPeerMarks(R, it, label, lang, rev) {
  const TT = lang === 'en' ? TE : T;
  const d = await R.page.evaluate(() => Array.from(document.querySelectorAll('#main .gc-refmk.k-peer')).map(m => {
    const p = m.closest('p.gc-why'), span = m.closest('.gc-mks');
    let before = '';
    if (p) for (const nd of p.childNodes) { if (nd === span) break; if (nd.nodeType === 3) before += nd.data; }
    return { n: m.getAttribute('data-peer'), where: m.closest('#gcStep3') ? 'audit' : m.closest('#gcStep2') ? 'rater' : '',
      lab: (m.querySelector('.gc-mk-k') || {}).textContent || null, before, last: !!span && !span.nextSibling,
      inSpan: !!span && span.parentNode === p, lang: span && span.getAttribute('lang') };
  }).concat([{ hints: document.querySelectorAll('#main .gc-mk-hint').length }]));
  const hints = d.pop().hints, peers = it.peers || [], bys = rev ? ['rater', 'audit'] : ['rater'];
  const want = [];
  bys.forEach(by => peers.forEach((p, n) => { if (p.by === by) want.push(String(n)); }));
  R.check(JSON.stringify(d.map(x => x.n)) === JSON.stringify(want),
    `[${label}] peer markers ${JSON.stringify(d.map(x => x.n))} (expected ${JSON.stringify(want)}: ② AI 채점${rev ? ', then ③ AI 감사' : ' only — ③ is locked'})`);
  bys.forEach(by => {
    const text = peerText(it, by), sents = splitSentsT(text), cs = citesOf(text, it.combo, it.element);
    peers.forEach((p, n) => {
      if (p.by !== by) return;
      const m = d.find(x => x.n === String(n));
      if (!R.check(!!m, `[${label}] no marker for peer ${n} (${p.by} ${p.cite})`)) return;
      const c = cs.find(x => x.combo === p.combo && x.element === p.element);
      // the build read this cite from the same text: the displayed text (screenTerms) must still hold it, as the same words
      if (!R.check(!!c && c.cite === p.cite, `[${label}] peer ${n}: the displayed ${by} text has no cite "${p.cite}" of C${p.combo} ${p.element} (${JSON.stringify(cs)})`)) return;
      let end = 0, k = 0;
      for (; k < sents.length; k++) { end += sents[k].length; if (c.pos < end) break; }
      const want = sents.slice(0, Math.min(k, sents.length - 1) + 1).join('');
      R.check(m.where === by && m.inSpan && m.before === want, `[${label}] peer ${n} (${p.cite}) marker in ${m.where} after "…${m.before.slice(-40)}" (expected ${by}, after "…${want.slice(-40)}")`);
      const lab = p.same_element ? TT('gc.mk.peerCombo', { k: p.combo }) : TT('gc.mk.peerEl', { el: p.element });
      R.check(m.lab === lab && m.lang === lang, `[${label}] peer ${n} label "${m.lab}" lang ${m.lang} (expected "${lab}" ${lang})`);
    });
  });
  // no hint line under the markers (PI 2026-12-06, concise)
  R.check(hints === 0, `[${label}] ${hints} marker hint lines (expected none)`);
}
// the pop-up line of peer p ('모델 A · 조합 1 · 다른 채점 항목', + ' · 판정 n' when the physician checks it in this combination)
const peerWho = (TT, u, p) => TT(p.same_element ? 'gc.refdlg.peerSame' : 'gc.refdlg.peerOther', { m: LET[u], k: p.combo }) +
  (p.checked ? TT('gc.refdlg.peerOrd', { n: p.ordinal }) : '');
// the one-line summary of a judgment's AI audit as ① shows it (✗ before → after / △ verdict kept / ✓ no problem)
function akLineText(it, lang) {
  const TT = lang === 'en' ? (k, v) => strip(TE(k, v)) : TX, vl = (id) => vLabel(id, lang), kind = auditKind(it), rv = it.rater.verdict, fin = it.final;
  const jo = (w, k) => (lang === 'en' ? '' : josa(w, k));
  return kind === 'major' ? TT('gc.ak.lineMajorHtml', { from: vl(rv) + (lang === 'en' ? TE('gc.vd.struckSr') : T('gc.vd.struckSr')), to: vl(fin) })
    : kind === 'minor' ? TT('gc.ak.lineMinorHtml', { vd: vl(rv), eun: jo(vl(rv), 'eun') })
      : TT('gc.ak.lineOkHtml', { vd: vl(rv), gwa: jo(vl(rv), 'gwa') });
}
// the cited judgment of a checked peer (a screen item of the same answer and combination), else null
const peerCited = (it, p) => (p.checked ? ITEM[`${it.unit}|C${p.combo}|${p.element}`] || null : null);
// the physician's own answer to it as the pop-up states it, from the run's simulation (gc.js peerMineHTML): '선생님 답: AI 채점 동의 ·
//   AI 감사 비동의 · 선생님 판정 충족' — question 2 only once its audit is open, the verdict only when the judgment is complete
function peerMineText(ci, s, lang) {
  const TT = lang === 'en' ? TE : T;
  s = s || newSim();
  const st = simState(ci, s);
  if (s.r_agree !== true && s.r_agree !== false) return TT('gc.refdlg.peerMineNone');
  const res = (k, ok) => `${TT(k)} ${TT(ok ? 'gc.instrument.agree' : 'gc.instrument.disagree')}`;
  const a = s.revealed && (s.a_agree === true || s.a_agree === false) ? s.a_agree : null;
  return `${TT('gc.refdlg.peerMine')} ${res('gc.recap.r', s.r_agree)}` + (a !== null ? ' · ' + res('gc.recap.a', a) : '') + ' · ' +
    (st.complete && st.phys ? `${TT('gc.recap.yours')} ${vLabel(st.phys, lang)}` : TT('gc.refdlg.peerMineOpen'));
}
// where the AI rater of a cited judgment quoted the answer: per quote 'here' (its question) or the first other question of its
// combination that has it (gc.js findQuote), '' = nowhere
function ansText(key, combo, q) {
  const a = outOf(key).combinations[combo - 1].answers[q];
  return a && typeof a === 'object' ? { text: a.answer || '', callout: a.next_visit || '' } : { text: a == null ? '' : String(a), callout: '' };
}
const ALL_Q = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4'];
function quoteLoc(key, combo, question, q) {
  q = String(q || '').trim();
  if (q.length < 2) return '';
  const has = (x) => { const a = ansText(key, combo, x); return a.text.includes(q) || a.callout.includes(q); };
  if (has(question)) return 'here';
  return ALL_Q.find(x => x !== question && has(x)) || '';
}
// the pop-up of peer p, open: title, line, then 채점 항목 → AI 채점 → (a judgment the physician checks in this combination: its AI
// 감사 mark + line and the physician's own answer, live) → CDSS 답변 → note (the toggle of a same-element criterion)
async function inspectPeer(R, sess, u, it, p, L) {
  const page = R.page;
  const x = await page.evaluate(() => {
    const D = document.getElementById('refDlgBody'), q = (s) => D.querySelector(s), tx = (s) => { const e = q(s); return e ? e.textContent : null; };
    const tg = q('.gc-rd-peer [data-pd]');
    return {
      order: Array.from(D.querySelectorAll('.gc-rd-peer > *')).map(e => e.className), elemT: tx('.gc-rd-peer .gc-ak-elem-t'),
      crit: tx('.gc-rd-peer .gc-ak-crit'), rest: q('#rdPeerRest') ? { hidden: q('#rdPeerRest').hidden, t: q('#rdPeerRest').textContent } : null,
      toggle: tg ? { t: tg.textContent, ex: tg.getAttribute('aria-expanded') } : null,
      vd: tx('.gc-rd-peer .gc-ak-rater-h .vd'), reason: tx('.gc-rd-peer .gc-ak-rater .gc-why'),
      // no reference markers in a pop-up, and no audit mark but the checked judgment's own (its AI 감사 block)
      nested: D.querySelectorAll('.gc-refmk, [data-ref]').length + Array.from(D.querySelectorAll('.mk')).filter(e => !e.closest('.gc-rd-peer-audit')).length,
      where: tx('.gc-rd-peer .gc-ak-where'), drugs: Array.from(D.querySelectorAll('.gc-rd-peer .gc-ak-ans .cc-drugs .drug b')).map(b => b.textContent),
      ans: tx('.gc-rd-peer .gc-ak-ans > .gc-ans-body'), hl: Array.from(D.querySelectorAll('.gc-rd-peer .gc-ak-ans mark.gc-hl.r')).map(m => m.textContent),
      cited: Array.from(D.querySelectorAll('.gc-rd-peer .gc-cited-row')).map(r => r.getAttribute('data-q')), citedK: tx('.gc-rd-peer .gc-cited .mini'),
      legend: tx('.gc-rd-peer .gc-hl-legend'), miss: D.querySelectorAll('.gc-rd-peer .qloc.miss').length, note: tx('.gc-rd-peer-note'),
      auK: tx('.gc-rd-peer-audit .gc-ak-k'), auMk: tx('.gc-rd-peer-audit .mk'), auLine: tx('.gc-rd-peer-audit .gc-ak-line'),
      mine: tx('.gc-rd-peer > .gc-rd-peer-mine'), mineVd: tx('.gc-rd-peer > .gc-rd-peer-mine .vd'),
      body: { tab: D.getAttribute('tabindex'), role: D.getAttribute('role'), lab: D.getAttribute('aria-labelledby') }
    };
  });
  // the cited judgment's AI audit only once the physician opened it there (question 1 of that judgment complete — gc.js peerDlgHTML
  //   keeps question 1 free of the audit); the physician's own answer line for every checked peer
  const ci = peerCited(it, p), cs0 = ci ? sess.sim[ci.id] || newSim() : null, ca = ci && cs0.revealed ? ci.audits[0] : null;
  R.check(!p.checked || !!ci, `[${L}] checked peer without its judgment on screen`);
  R.check(JSON.stringify(x.order) === JSON.stringify(['gc-ak-blk gc-ak-elem', 'gc-ak-blk gc-ak-rater']
    .concat(ca ? ['gc-ak-blk gc-rd-peer-audit gc-ak-audit ' + markKey(ca.mark)] : [], ci ? ['gc-rd-peer-mine'] : [], ['gc-ak-blk gc-ak-ans', 'gc-rd-peer-note'])),
    `[${L}] pop-up blocks ${JSON.stringify(x.order)} (checked ${!!p.checked}, its audit open ${!!ca})`);
  R.check(x.body.tab === '0' && x.body.role === 'region' && x.body.lab === 'refDlgTitle', `[${L}] pop-up body focusable for the keyboard: ${JSON.stringify(x.body)}`);
  if (ca) {   // the cited judgment's AI audit as its ① shows it
    R.check(x.auK === T('gc.refdlg.peerAuditK') && x.auMk === MARK[markKey(ca.mark)] + ' ' + T(`gc.instrument.mark.${markKey(ca.mark)}.label`),
      `[${L}] AI 감사 of the checked judgment: "${x.auK}" "${x.auMk}"`);
    R.check(x.auLine === akLineText(ci, 'ko'), `[${L}] its audit line "${x.auLine}" (expected "${akLineText(ci, 'ko')}")`);
  } else R.check(x.auK === null && x.auMk === null && x.auLine === null, `[${L}] an AI 감사 block for ${ci ? 'a judgment whose audit is not open yet' : 'a judgment the physician does not check here'}`);
  if (ci) {   // '선생님 답: AI 채점 동의 · AI 감사 비동의 · 선생님 판정 X' (the run's simulation, live)
    const mine = peerMineText(ci, cs0, 'ko'), st = simState(ci, cs0);
    R.check(x.mine === mine && x.mineVd === (st.complete && st.phys ? vLabel(st.phys) : null), `[${L}] the physician's answer "${x.mine}" / "${x.mineVd}" (expected "${mine}")`);
    (R.checkedSeen = R.checkedSeen || new Map()).set(`${it.id}>${ci.id}:${ca ? 'open' : 'locked'}`, { mine: x.mine, r_agree: cs0.r_agree, phys: st.phys });
    if (ca && !R.ckShot) {   // the block for review (screenshot), then back to the top of the pop-up
      R.ckShot = true;
      await page.evaluate(() => { const e = document.querySelector('#refDlgBody .gc-rd-peer-audit'); if (e) e.scrollIntoView({ block: 'center' }); });
      await sleep(200);
      await shot(R, `dlg_peer_checked_${it.id.split('|').join('_')}`);
      await page.evaluate(() => { document.getElementById('refDlgBody').scrollTop = 0; });
    }
  } else R.check(x.mine === null, `[${L}] the physician's answer line for a judgment not checked here`);
  R.check(x.elemT === `${p.element} · ${p.title}`, `[${L}] element "${x.elemT}"`);
  const crit = String(p.criterion || ''), lbl = /^\s*감점/.test(crit) ? '' : T('gc.elem.crit'), cs = p.same_element ? splitSentsT(crit) : [];
  R.check(x.crit === lbl + crit, `[${L}] criterion "${String(x.crit).slice(0, 60)}…"`);
  if (cs.length > 1) {   // same element: the criterion of ② — its first sentence, the rest behind 「감점 기준 전체 보기」
    R.check(!!x.rest && x.rest.hidden && x.rest.t === cs.slice(1).join('') && !!x.toggle && x.toggle.t === T('gc.ak.critAll') && x.toggle.ex === 'false',
      `[${L}] same-element criterion: rest ${JSON.stringify(x.rest && x.rest.hidden)} toggle ${JSON.stringify(x.toggle)}`);
    await page.click('#refDlgBody [data-pd]');
    const t1 = await page.evaluate(() => { const b = document.querySelector('#refDlgBody [data-pd]'); return { hidden: document.getElementById('rdPeerRest').hidden, t: b.textContent, ex: b.getAttribute('aria-expanded'), f: document.activeElement === b }; });
    R.check(!t1.hidden && t1.t === T('gc.ak.critLess') && t1.ex === 'true' && t1.f, `[${L}] 감점 기준 전체 보기 in the pop-up: ${JSON.stringify(t1)}`);
    await page.click('#refDlgBody [data-pd]');
    const t2 = await page.evaluate(() => ({ hidden: document.getElementById('rdPeerRest').hidden, t: document.querySelector('#refDlgBody [data-pd]').textContent }));
    R.check(t2.hidden && t2.t === T('gc.ak.critAll'), `[${L}] 접기 in the pop-up: ${JSON.stringify(t2)}`);
  } else R.check(!x.rest && !x.toggle, `[${L}] a criterion toggle for ${p.same_element ? 'a one-sentence' : 'another'} element`);
  R.check(x.vd === vLabel(p.rater.verdict) && x.reason === (screenTerms(p.rater.reason || '').trim() || '—') && !x.nested,
    `[${L}] AI 채점 "${x.vd}" (expected ${vLabel(p.rater.verdict)}), reason ${x.reason === (screenTerms(p.rater.reason || '').trim() || '—')}, nested markers / marks ${x.nested}`);
  R.check(String(x.where || '').startsWith(T('gc.ak.ansWhere', { m: LET[u], c: p.combo, q: p.question })), `[${L}] answer location "${x.where}"`);
  R.check(JSON.stringify(x.drugs) === JSON.stringify(rxDrugs(it.unit, p.combo)), `[${L}] drugs ${JSON.stringify(x.drugs)} (expected regimen ${p.combo})`);
  const at = ansText(it.unit, p.combo, p.question);
  R.check(String(x.ans || '').includes(at.text), `[${L}] the answer of regimen ${p.combo} Q${p.question} is not in the pop-up`);
  const locs = p.rater.quotes.map(q => quoteLoc(it.unit, p.combo, p.question, q));
  const wantCited = ALL_Q.filter(q => locs.includes(q));
  R.check(JSON.stringify(x.cited) === JSON.stringify(wantCited) && (wantCited.length ? x.citedK === T('gc.refdlg.peerCited') : x.citedK === null),
    `[${L}] other answers ${JSON.stringify(x.cited)} "${x.citedK}" (expected ${JSON.stringify(wantCited)})`);
  const marked = p.rater.quotes.filter((q, i) => locs[i] && String(q).trim().length >= 4);
  R.check(marked.every(q => x.hl.some(h => h.includes(String(q).trim()))), `[${L}] quotes not highlighted: ${JSON.stringify(marked.filter(q => !x.hl.some(h => h.includes(String(q).trim()))))}`);
  R.check(marked.length ? x.legend === T('gc.ans.legendR') + ' ' + T('gc.refdlg.peerLegend') : x.legend === null, `[${L}] legend "${x.legend}" (${marked.length} quotes marked)`);
  R.check(x.miss === locs.filter(l => !l).length, `[${L}] ${x.miss} quotes marked as not found (expected ${locs.filter(l => !l).length})`);
  const note = p.checked ? T('gc.refdlg.peerNoteChecked', { n: p.ordinal }) : T(p.by === 'rater' ? 'gc.refdlg.peerNoteR' : 'gc.refdlg.peerNote');
  R.check(x.note === note, `[${L}] note "${x.note}" (expected "${note}")`);
}
// the pop-up with the keyboard (finding S2): Tab from the close button reaches the body, which then scrolls with PageDown / End /
// Home; Tab and Shift+Tab never leave the dialog. Run once per run that asks for it (cfg.kbd), on the first pop-up that scrolls.
async function peerKeys(R, L) {
  const page = R.page;
  const g = await page.evaluate(() => { const b = document.getElementById('refDlgBody'); return { sh: b.scrollHeight, ch: b.clientHeight, st: b.scrollTop }; });
  if (g.sh <= g.ch + 40) return false;
  await page.focus('#refDlgClose');
  await page.keyboard.press('Tab');
  const f = await page.evaluate(() => document.activeElement && document.activeElement.id);
  R.check(f === 'refDlgBody', `[${L} keys] Tab from the close button → ${f} (expected the pop-up body)`);
  const top = () => page.evaluate(() => document.getElementById('refDlgBody').scrollTop);
  const settle = async () => { let a = -1, b = await top(); for (let k = 0; k < 20 && a !== b; k++) { await sleep(60); a = b; b = await top(); } return b; };
  await page.keyboard.press('PageDown');
  const t1 = await settle();
  R.check(t1 > 0, `[${L} keys] PageDown on the focused body scrolls it (scrollTop ${t1}, ${g.sh}/${g.ch})`);
  await page.keyboard.press('End');
  const t2 = await settle();
  R.check(Math.abs(t2 - (g.sh - g.ch)) <= 2, `[${L} keys] End → the bottom (scrollTop ${t2}, expected ${g.sh - g.ch})`);
  await page.keyboard.press('Home');
  const t3 = await settle();
  R.check(t3 === 0, `[${L} keys] Home → the top (scrollTop ${t3})`);
  const n = await page.evaluate(() => document.querySelectorAll('#refDlg button, #refDlg [href], #refDlg [tabindex="0"]').length);
  let out = [];
  for (let k = 0; k < n + 2; k++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => document.getElementById('refDlg').contains(document.activeElement));
    if (!inside) out.push('Tab ' + k);
  }
  for (let k = 0; k < n + 2; k++) {
    await page.keyboard.press('Shift+Tab');
    const inside = await page.evaluate(() => document.getElementById('refDlg').contains(document.activeElement));
    if (!inside) out.push('Shift+Tab ' + k);
  }
  R.check(!out.length, `[${L} keys] focus left the pop-up: ${out.join(', ')}`);
  R.log(`keyboard: pop-up body ${g.sh}/${g.ch} px scrolled by PageDown / End / Home; Tab / Shift+Tab stay inside (${n} focusable)`);
  return true;
}
// open every peer marker of one step (where = 'rater' ② | 'audit' ③) with the full pop-up check (openOneRef: dialog, focus, close,
// back-focus, opened counts)
async function checkPeerDialogs(R, sess, u, it, label, kbd, where) {
  const btns = (await refButtons(R.page)).filter(b => b.type === 'peer' && b.where === where);
  const n = (it.peers || []).filter(p => p.by === where).length;
  R.check(btns.length === n, `[${label}] ${btns.length} peer markers in ${where} (expected ${n})`);
  if ((R.peerShots = (R.peerShots || 0) + 1) <= 5) {   // the text with its markers (screenshots for review)
    await R.page.evaluate((sel) => { const m = document.querySelector(sel); if (m) m.scrollIntoView({ block: 'center' }); },
      `${where === 'audit' ? '#gcStep3' : '#gcStep2'} .gc-refmk.k-peer`);
    await sleep(150);
    await shot(R, `peer_marks_${where}_${it.id.split('|').join('_')}`);
  }
  for (const b of btns) {
    const p = it.peers[Number(b.peer)];
    if (!p) continue;
    await openOneRef(R, sess, u, it, b, label, async () => {
      await inspectPeer(R, sess, u, it, p, `${label} peer ${b.peer} ${p.cite}`);
      if (kbd && !R.kbdDone) R.kbdDone = await peerKeys(R, `${label} peer ${b.peer}`);
    });
    (R.peersSeen = R.peersSeen || new Set()).add(it.id + '#' + b.peer);
  }
  // a checked judgment whose AI audit is not open yet: its pop-up shows no AI 감사 block and '선생님 답' without question 2 or the
  //   verdict. The screens cannot reach that state (the cited Q3.8-11 always comes earlier in the combination than Q3.8-15 and an
  //   audit never closes again), so once per run the app's state is set to it for one opening (S.judgments[cited].revealed = false,
  //   the simulation likewise) and restored right after — a probe of gc.js peerDlgHTML's rule, marked as such in the labels
  if (!R.lockedProbe) for (const b of btns) {
    const p = it.peers[Number(b.peer)], ci = p && peerCited(it, p), sc = ci && sess.sim[ci.id];
    if (!sc || !sc.revealed) continue;
    R.lockedProbe = true;
    const setRev = (v) => R.page.evaluate(([id, rv]) => { window.__GC_APP__.state().judgments[id].revealed = rv; }, [ci.id, v]);
    await setRev(false); sc.revealed = false;
    try {
      await openOneRef(R, sess, u, it, b, `${label} probe: audit of ${ci.element} not open`, async () => {
        await inspectPeer(R, sess, u, it, p, `${label} peer ${b.peer} ${p.cite} (probe: its audit not open)`);
      });
    } finally { sc.revealed = true; await setRev(true); }
    break;
  }
}
// ---------------------------------------------------------------------------------------------------------------------------
// One Part: models (choice → judgments) → final → done
// ---------------------------------------------------------------------------------------------------------------------------
async function runPart(R, sess) {
  const page = R.page, cfg = sess.cfg;
  for (let u = 0; u < sess.order.length; u++) {
    await runChoice(R, sess, u);
    const list = sess.items.slice(sess.nBefore[u], sess.nBefore[u + 1]);
    for (const [i, it] of list.entries()) {
      await runItem(R, sess, u, it, i + 1, list.length);
      if (cfg.onItemDone) await cfg.onItemDone(R, sess, u, i + 1, list.length);
      await clickNext(R, `${sess.part} ${LET[u]}${i + 1} next`);
    }
  }
  const s = await S(page);
  R.check(s.screen === 'final', `after the last judgment: screen ${s.screen}`);
  if (cfg.togglesAll) {   // every judgment of the Part: the toggles before question 1 and once the audit opened
    const tg = R.tglItems || new Set(), miss = sess.items.filter(it => !tg.has(`${it.id}:pre`) || !tg.has(`${it.id}:post`)).map(it => it.id);
    R.check(!miss.length, `[${sess.part}] toggles not exercised on ${miss.length} of ${sess.items.length} judgments: ${miss.slice(0, 5).join(', ')}`);
    R.log(`toggles exercised on all ${sess.items.length} judgments of Part ${sess.part}`);
  }
  await finishPart(R, sess);
}

// gc.js counts() over the complete judgments: question 1 / question 2 agreed or not, physician (question 1) = AI final or not
const agreeCounts = (sess) => {
  let rA = 0, rD = 0, aA = 0, aD = 0, agree = 0;
  sess.items.forEach(it => {
    const s = sess.sim[it.id], st = simState(it, s);
    if (s.r_agree === true) rA++; else rD++;
    if (s.a_agree === true) aA++; else aD++;
    if (st.phys === it.final) agree++;
  });
  return { rA, rD, aA, aD, agree, disagree: sess.items.length - agree };
};
async function checkFinal(R, sess, label) {
  const page = R.page, c = agreeCounts(sess);
  const d = await page.evaluate(() => ({
    h1: (document.querySelector('#main h1') || {}).textContent, stats: Array.from(document.querySelectorAll('#main .stat')).map(x => [x.querySelector('b').textContent, x.querySelector('span').textContent]),
    units: Array.from(document.querySelectorAll('.gc-recap > li.gc-recap-unit')).map(x => x.textContent),
    rows: Array.from(document.querySelectorAll('.gc-recap > li.gc-recap-row')).map(x => ({ no: x.querySelector('.gc-r-no').textContent, t: x.querySelector('.gc-r-t').textContent,
      res: Array.from(x.querySelectorAll('.gc-r-res > .gc-res')).map(e => [e.className, e.textContent]), pv: (x.querySelector('.gc-r-pv .vd') || {}).textContent || null,
      pvK: (x.querySelector('.gc-r-pv small') || {}).textContent || null, pending: !!x.querySelector('.gc-r-res .muted'),
      aria: x.querySelector('[data-edit]').getAttribute('aria-label'), mk: x.querySelectorAll('.mk').length })),
    order: Array.from(document.querySelectorAll('.gc-recap > li')).map(x => x.classList.contains('gc-recap-unit') ? 'U' : 'R').join(''),
    top: document.getElementById('topbarProgress').textContent, dock: document.getElementById('dock').innerHTML.trim(),
    auditMk: document.querySelectorAll('.gc-recap .mk, .gc-recap mark.gc-hl, .gc-recap .gc-ak-line, .gc-recap .gc-hl-legend').length
  }));
  R.check(d.h1 === T('gc.fin.title', { n: sess.items.length }), `[${label}] final title "${d.h1}"`);
  // E7: the recap shows the physician's answers only — no audit mark, line, highlight or legend anywhere in it
  R.check(d.auditMk === 0, `[${label}] ${d.auditMk} audit marks / highlights in the recap`);
  // S2 (site v7.1): question 1 then question 2, agreed · disagreed over the Part's judgments as the run answered them
  const wantStats = [[`${c.rA} · ${c.rD}`, T('gc.stat.r')], [`${c.aA} · ${c.aD}`, T('gc.stat.a')]];
  R.check(JSON.stringify(d.stats) === JSON.stringify(wantStats), `[${label}] stats ${JSON.stringify(d.stats)} (expected ${JSON.stringify(wantStats)})`);
  R.check(JSON.stringify(d.units) === JSON.stringify(sess.order.map((k, u) => T('gc.ak.recapModel', { m: LET[u], c: sess.choice[k].combo }))), `[${label}] recap models ${JSON.stringify(d.units)}`);
  const wantOrder = sess.order.map((k, u) => 'U' + 'R'.repeat(sess.nBefore[u + 1] - sess.nBefore[u])).join('');
  R.check(d.order === wantOrder, `[${label}] recap layout ${d.order} (expected ${wantOrder})`);
  // each row (site v7.1): k · element · title (no audit mark), 'AI 채점 동의/비동의' (question 1), 'AI 감사 동의/비동의' (question 2),
  //   '선생님 판정' + the verdict of question 1
  const res = (k, ok) => [`gc-res ${ok ? 'agree' : 'disagree'}`, `${T(k)} ${T(ok ? 'gc.instrument.agree' : 'gc.instrument.disagree')}`];
  let bad = 0;
  sess.items.forEach((it, x) => {
    const r = d.rows[x] || {}, a = sess.ans[it.id], s = sess.sim[it.id], st = simState(it, s);
    const want = JSON.stringify([res('gc.recap.r', s.r_agree === true), res('gc.recap.a', s.a_agree === true)]);
    const ok = r.no === String(a.k) && r.t === `${it.element} · ${it.title}` && !r.mk && JSON.stringify(r.res) === want && !r.pending &&
      r.pvK === T('gc.recap.yours') && r.pv === vLabel(st.phys) && r.aria === T('gc.ak.recapEditAria', { m: LET[a.u], k: a.k });
    if (!ok && ++bad <= 3) R.fail(`[${label}] recap row ${x + 1} ${JSON.stringify(r)} for ${it.id} (expected k ${a.k}, ${want}, ${st.phys})`);
  });
  if (!bad) R.ok();
  R.check(d.top === T('gc.top.final') && !d.dock, `[${label}] top bar "${d.top}" dock "${d.dock.slice(0, 30)}"`);
  await checkScreen(R, label);
}

async function finishPart(R, sess) {
  const page = R.page, cfg = sess.cfg, label = `${sess.part} final`;
  await checkFinal(R, sess, label);
  await shot(R, `final_${sess.part}`, true);
  if (cfg.finalReload) {
    await page.reload();
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await passResumeAsk(R, label + ' reload', { where: T('gc.resume.at.final'), line: akLine(sess, sess.order.length) });
    R.check((await S(page)).screen === 'final', `[${label}] not on the final screen after 「이어서 하기」`);
    await checkFinal(R, sess, label + ' resumed');
  }
  if (cfg.recapEdit) await recapEdit(R, sess, 1, 1);
  // submit: the end items first (the app ignores [제출] for 450 ms after a screen change — act like a person)
  await sleep(520);
  await page.click('#submitBtn');
  await sleep(150);
  R.check((await toastText(page)) === T('gc.err.endItems') && (await S(page)).screen === 'final', `[${label}] submit without the end items`);
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  R.check(JSON.stringify(fields) === JSON.stringify(GC_CONFIG.END_ITEMS.map(f => f.id)), `[${label}] end items ${fields}`);
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await page.fill('#overallComment', `e2e 종합 의견 ${sess.part}`);
  await sleep(450);
  await page.click('#submitBtn');
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 8000 });
  await checkDone(R, sess);
}

// a [수정] from the final recap: model u's judgment k in review mode (no [이전], '저장하고 요약으로 →'); the answer changes
async function recapEdit(R, sess, u, k) {
  const page = R.page, it = sess.items[sess.nBefore[u] + k - 1], label = `${sess.part} recap edit ${LET[u]}${k}`;
  const idx = await page.evaluate((id) => {
    const A = window.__GC_APP__, s = A.state(), steps = A.steps();
    return steps.findIndex(st => st.i >= 0 && window.GC_DATA.units[s.order[st.u]].items[st.i].id === id);
  }, it.id);
  await page.click(`[data-edit="${idx}"]`);
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'eval', null, { timeout: 5000 });
  const s = sess.sim[it.id];
  s.visits++;
  const n = sess.nBefore[u + 1] - sess.nBefore[u];
  await checkItem(R, sess, u, it, k, n, label, true);
  await checkQ(R, sess, it, label + ' answers');
  // question 2 turned round (agree → disagree + a reason / disagree → agree), then question 1 (agree → disagree + another verdict + a
  //   reason / disagree → agree); the audit stays open (pre_audit_* keep the first answer)
  if (s.a_agree === true) {
    await doAct(R, sess, it, ['q2', false], label);
    if (!s.a_reasons.length) await doAct(R, sess, it, ['q2r', reasonList(it).map(r => r.id).find(x => x !== 'other')], label);
  } else await doAct(R, sess, it, ['q2', true], label);
  if (s.r_agree === true) {
    await doAct(R, sess, it, ['q1', false], label);
    await doAct(R, sess, it, ['q1v', q1Opts(it).find(o => o !== 'same' && o !== s.r_verdict)], label);
    if (!s.r_reasons.length) await doAct(R, sess, it, ['q1r', 'clinical'], label);
  } else await doAct(R, sess, it, ['q1', true], label);
  await completeJudgment(R, sess, it, label);
  R.check(simState(it, s).complete, `[${label}] the edited answer is incomplete`);
  sess.sent[it.id]++;
  await clickNext(R, label);
  R.check((await S(page)).screen === 'final', `[${label}] '저장하고 요약으로' did not return to the final screen`);
  await checkFinal(R, sess, label + ' final');
}

async function checkDone(R, sess) {
  const page = R.page, label = `${sess.part} done`, c = agreeCounts(sess);
  if (BACKEND) await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return !s.outbox.length && s.net.status === 'ok'; }, null, { timeout: 20000 }).catch(() => {});
  await sleep(200);
  const d = await page.evaluate(() => ({
    status: (document.querySelector('#main .status-line') || {}).textContent, stats: Array.from(document.querySelectorAll('#main .stat b')).map(b => b.textContent),
    statK: Array.from(document.querySelectorAll('#main .stat')).map(x => (x.querySelector('span') || {}).textContent || null),
    next: Array.from(document.querySelectorAll('[data-next-part]')).map(b => [b.getAttribute('data-next-part'), b.textContent]),
    dl: !!document.getElementById('dlBtn'), top: document.getElementById('topbarProgress').textContent
  }));
  R.check(d.status === T(BACKEND ? 'gc.done.ok' : 'gc.done.preview'), `[${label}] status "${d.status}"`);
  // judgments n / n, AI 채점 동의 · 비동의 (question 1), AI 감사 동의 · 비동의 (question 2), time
  R.check(d.stats.length === 4 && d.stats[0] === `${sess.items.length} / ${sess.items.length}` && d.stats[1] === `${c.rA} · ${c.rD}` && d.stats[2] === `${c.aA} · ${c.aD}` &&
    JSON.stringify(d.statK) === JSON.stringify([T('gc.done.statItems'), T('gc.stat.r'), T('gc.stat.a'), T('gc.done.statTime')]) && !!String(d.stats[3] || '').trim(),
  `[${label}] stats ${JSON.stringify(d.stats)} ${JSON.stringify(d.statK)} (expected ${sess.items.length} / ${sess.items.length}, ${c.rA} · ${c.rD}, ${c.aA} · ${c.aD}, time)`);
  const others = PARTS.filter(p => p.id !== sess.part && !(sess.donePrev || []).includes(p.id));
  R.check(JSON.stringify(d.next) === JSON.stringify(others.map(p => [p.id, T('gc.done.nextBtn', { part: p.label.ko }) + ' ' + minText(p)])), `[${label}] next Parts ${JSON.stringify(d.next)}`);
  R.check(d.dl && d.top === T('gc.top.done'), `[${label}] download button ${d.dl} top bar "${d.top}"`);
  await checkScreen(R, label);
  await shot(R, `done_${sess.part}`);
  const ob = await outboxOf(page);
  if (!BACKEND) checkPayloads(R, sess, ob, label);
  else R.check(!ob.length, `[${label}] ${ob.length} payloads still in the outbox`);
  await checkDownload(R, sess);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Payloads
// ---------------------------------------------------------------------------------------------------------------------------
// one gc_judgment as gc.js buildJudgment makes it for an audit_check judgment (site gc-v7.1): question 1 = the AI rater (agree /
//   disagree → the correct verdict + reasons), question 2 = the AI audit (reasons by its kind), the physician's verdict = question 1,
//   pre_audit_* = question 1 when the audit opened; no verdict_source (backend v9.3 writes VerdictSource 'q1' itself)
function expJudgment(sess, it) {
  const s = sess.sim[it.id], st = simState(it, s), a = it.audits[0], o = sess.opened[it.id], ans = sess.ans[it.id];
  const rDis = s.r_agree === false, aDis = s.a_agree === false;
  const rc = rDis ? pickedOf(st.rl, s.r_reasons) : [], ac = aDis ? pickedOf(st.al, s.a_reasons) : [];
  return {
    item_id: it.id, base_id: it.base_id || it.id, unit: it.unit, unit_order: ans.u + 1, item_order: sess.ord[it.id], patient: it.patient,
    combo: it.combo, question: it.question, element: it.element, target_key: it.target_key || '', audit_mark: a.mark, audit_category: a.category || '',
    rater_verdict: it.rater.verdict, audit_corrected: a.corrected || null, ai_final: it.final,
    rater_agree: s.r_agree === true, rater_verdict_agree: st.phys === it.rater.verdict,
    rater_reasons: rc, rater_reasons_ko: labelsKo(st.rl, rc), rater_other: rc.includes('other') ? String(s.r_other || '').trim() : '',
    audit_agree: s.a_agree === true, audit_kind: st.kind,
    audit_reasons: ac, audit_reasons_ko: labelsKo(st.al, ac), audit_other: ac.includes('other') ? String(s.a_other || '').trim() : '',
    agree: !!st.phys && st.phys === it.final, phys_verdict: st.phys, comment: '',
    pre_audit_rater_agree: s.pre && typeof s.pre.r_agree === 'boolean' ? s.pre.r_agree : null, pre_audit_phys_verdict: (s.pre && s.pre.phys) || '',
    consistency_note: st.note,
    kind: 'audit_check', cell: it.cell || '', stratum: it.stratum || '',
    stratum_N: it.stratum_N == null ? null : it.stratum_N, stratum_n: it.stratum_n == null ? null : it.stratum_n, n_audits: 1,
    changes: s.changes, visits: s.visits, ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false,
    opened: { criterion: o.criterion, full_answer: o.full_answer, basis: false, patient: o.patient, source: o.source, refs: o.refs, peers: o.peers || 0, cites: o.cites || 0 }
  };
}
// the answer fields of the last gc_judgment of each judgment (the full record is checked on gc_finish)
const ANSWER_KEYS = ['rater_agree', 'rater_verdict_agree', 'rater_reasons', 'rater_reasons_ko', 'rater_other', 'audit_agree', 'audit_kind', 'audit_reasons',
  'audit_reasons_ko', 'audit_other', 'agree', 'phys_verdict', 'pre_audit_rater_agree', 'pre_audit_phys_verdict', 'consistency_note'];
function checkCommon(R, sess, p, tag) {
  // the gc_start that asks the server for an order has no order yet (order / seq_source null); every other payload has the session's
  const orderOk = (p.action === 'gc_start' && p.order == null && p.seq_source == null) || JSON.stringify(p.order) === JSON.stringify(sess.order);
  const ok = p.kind === 'audit_check' && p.set_id === SET && p.instrument_version === AKV && p.app_version === GC_CONFIG.APP_VERSION &&
    p.ui_lang === 'ko' && p.is_test === true && p.part === sess.part && p.session_id === sess.sessionId &&
    orderOk && p.audit_pattern === undefined && Array.isArray(p.choices) && /^[0-9a-f-]{36}$/i.test(p.msg_id || '');
  R.check(ok, `[${tag}] ${p.action} common fields ${JSON.stringify({ kind: p.kind, set_id: p.set_id, app: p.app_version, ui: p.ui_lang, test: p.is_test, part: p.part,
    ap: p.audit_pattern, order: p.order, seq: p.seq_source, iv: p.instrument_version === AKV, choices: Array.isArray(p.choices), msg: p.msg_id })}`);
  // every payload carries the choices made so far (models in order, each as locked)
  const want = sess.order.filter(k => sess.choice[k]).map((k) => ({ unit: k, unit_order: sess.order.indexOf(k) + 1, ...sess.choice[k] }));
  const got = (p.choices || []).map(c => ({ unit: c.unit, unit_order: c.unit_order, combo: c.combo, chosen_at: c.chosen_at, choice_ms: c.choice_ms, details_opened: c.details_opened, changes: c.changes }));
  const prefix = want.slice(0, got.length).map(c => ({ unit: c.unit, unit_order: c.unit_order, combo: c.combo, chosen_at: c.chosen_at, choice_ms: c.choice_ms, details_opened: c.details_opened, changes: c.changes }));
  R.check(JSON.stringify(got) === JSON.stringify(prefix), `[${tag}] ${p.action} choices ${JSON.stringify(got).slice(0, 300)} (expected a prefix of ${JSON.stringify(prefix).slice(0, 300)})`);
  return got.length;
}
function checkJudgmentFull(R, sess, j, tag) {
  const it = ITEM[j.item_id];
  if (!R.check(!!it && sess.sim[it.id], `[${tag}] unknown judgment ${j.item_id}`)) return;
  const e = expJudgment(sess, it), bad = [];
  Object.keys(e).forEach(k => { if (JSON.stringify(j[k]) !== JSON.stringify(e[k])) bad.push(`${k} ${JSON.stringify(j[k])} ≠ ${JSON.stringify(e[k])}`); });
  if (!isoOk(j.answered_at)) bad.push('answered_at ' + j.answered_at);
  // times: reveal_ms = question 1 complete → the audit opened (from the screen start), audit_ttfd_ms = the first answer to question 2
  ['item_ms', 'active_ms', 'ttfd_ms', 'reveal_ms', 'audit_ttfd_ms'].forEach(k => { if (!numOk(j[k])) bad.push(`${k} ${j[k]}`); });
  if (numOk(j.reveal_ms) && numOk(j.ttfd_ms) && j.reveal_ms < j.ttfd_ms) bad.push(`reveal_ms ${j.reveal_ms} < ttfd_ms ${j.ttfd_ms}`);
  // v7.0's fields are gone: the physician's verdict comes from question 1, the backend stores VerdictSource 'q1'
  if ('verdict_source' in j) bad.push('verdict_source present: ' + j.verdict_source);
  const keys = Object.keys(j), want = ['item_id', 'unit', 'unit_order', 'item_order', 'patient', 'combo', 'question', 'element', 'target_key', 'audit_mark',
    'audit_category', 'rater_verdict', 'audit_corrected', 'ai_final', 'rater_agree', 'rater_verdict_agree', 'rater_reasons', 'rater_reasons_ko', 'rater_other',
    'audit_agree', 'audit_kind', 'audit_reasons', 'audit_reasons_ko', 'audit_other', 'agree', 'phys_verdict', 'comment', 'pre_audit_rater_agree',
    'pre_audit_phys_verdict', 'consistency_note', 'answered_at', 'item_ms', 'active_ms', 'ttfd_ms', 'reveal_ms', 'audit_ttfd_ms', 'changes', 'visits',
    'ui_lang', 'ui_langs', 'ui_lang_mixed', 'opened', 'n_audits', 'stratum', 'stratum_N', 'stratum_n', 'kind', 'base_id', 'cell'];
  const extra = keys.filter(k => !want.includes(k)), missing = want.filter(k => !keys.includes(k) && !(k === 'target_key' || k === 'audit_corrected' || k === 'audit_category'));
  if (extra.length || missing.length) bad.push(`fields: extra ${extra} missing ${missing}`);
  R.check(!bad.length, `[${tag}] judgment ${j.item_id}: ${bad.slice(0, 6).join('; ')}`);
}
function checkPayloads(R, sess, list, tag) {
  const mine = list.filter(p => p.session_id === sess.sessionId);
  const jud = mine.filter(p => p.action === 'gc_judgment'), fin = mine.filter(p => p.action === 'gc_finish');
  mine.filter(p => p.action !== 'view').forEach(p => checkCommon(R, sess, p, tag));
  // one gc_judgment per completed judgment, one more per later change; the last one has the final answer
  const per = {};
  jud.forEach(p => { (per[p.judgment.item_id] = per[p.judgment.item_id] || []).push(p); });
  let bad = 0;
  sess.items.forEach(it => {
    const ps = per[it.id] || [], e = expJudgment(sess, it), last = ps[ps.length - 1];
    const okN = ps.length === sess.sent[it.id];
    const okLast = !!last && ANSWER_KEYS.every(k => JSON.stringify(last.judgment[k]) === JSON.stringify(e[k]));
    const u = sess.ans[it.id].u;
    const okCh = ps.every(p => (p.choices || []).length >= u + 1);
    if (!(okN && okLast && okCh)) { if (++bad <= 4) R.fail(`[${tag}] gc_judgment for ${it.id}: ${ps.length} (expected ${sess.sent[it.id]}), last ${last && JSON.stringify(ANSWER_KEYS.map(k => last.judgment[k]))} vs ${JSON.stringify(ANSWER_KEYS.map(k => e[k]))}, choices ${ps.map(p => (p.choices || []).length)}`); else R.failed++; }
    else R.ok();
  });
  R.check(Object.keys(per).every(id => sess.sim[id]), `[${tag}] gc_judgment for judgments outside the chosen combinations: ${Object.keys(per).filter(id => !sess.sim[id])}`);
  if (!R.check(fin.length === 1, `[${tag}] ${fin.length} gc_finish payloads`)) return;
  const f = fin[0];
  R.check((f.choices || []).length === sess.order.length, `[${tag}] gc_finish choices ${(f.choices || []).length}`);
  R.check(f.judgments.length === sess.items.length && JSON.stringify(f.judgments.map(j => j.item_id)) === JSON.stringify(sess.items.map(it => it.id)),
    `[${tag}] gc_finish judgments ${f.judgments.length} (expected ${sess.items.length}, in the screen order)`);
  f.judgments.forEach(j => checkJudgmentFull(R, sess, j, tag + ' finish'));
  R.check(f.session && f.session.items_done === sess.items.length && f.overall_comment === `e2e 종합 의견 ${sess.part}` &&
    GC_CONFIG.END_ITEMS.every(x => f.end_items[x.id] && f.end_items[x.id].value), `[${tag}] gc_finish session ${JSON.stringify(f.session && f.session.items_done)} end items ${JSON.stringify(f.end_items)}`);
}

async function checkDownload(R, sess) {
  const page = R.page, label = `${sess.part} download`;
  // the name the page asks for (headless Chromium replaces a download name with non-ASCII letters — the evaluator's name — by 'download')
  await page.evaluate(() => {
    if (window.__e2eDl) return;
    window.__e2eDl = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__e2eDl.push(this.download); return click.apply(this, arguments); };
  });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#dlBtn')]);
  const name = await page.evaluate(() => window.__e2eDl[window.__e2eDl.length - 1]);
  const file = path.join(OUT, `${R.name}_${sess.part}_download.json`);
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  let J = null;
  try { J = JSON.parse(text); } catch (e) { R.fail(`[${label}] not JSON: ${e.message}`); return; }
  R.check(name === `guideline-concordance_E2E 검증자_Part${sess.part}_${sess.sessionId.slice(0, 8)}.json`, `[${label}] file name ${name}`);
  const blind = (k) => { const u = sess.order.indexOf(k); return `${G.units[k].patient}_답변${u + 1}`; };
  R.check(J.kind === 'audit_check' && J.units_blinded === true && J.set_id === SET && J.instrument_version === AKV, `[${label}] kind ${J.kind} blinded ${J.units_blinded}`);
  R.check(JSON.stringify((J.choices || []).map(c => [c.unit, c.unit_order, c.combo])) === JSON.stringify(sess.order.map((k, u) => [blind(k), u + 1, sess.choice[k].combo])),
    `[${label}] choices ${JSON.stringify((J.choices || []).map(c => [c.unit, c.combo]))}`);
  R.check(J.judgments.length === sess.items.length && J.judgments.every((j, x) => j.unit === blind(sess.items[x].unit) && j.item_id === sess.items[x].id.split(sess.items[x].unit).join(blind(sess.items[x].unit))),
    `[${label}] judgments blinded: ${J.judgments.slice(0, 2).map(j => j.item_id + ' ' + j.unit)}`);
  const raw = sess.order.filter(k => text.includes(k));
  R.check(!raw.length, `[${label}] unit keys in the file: ${raw}`);
  const bm = text.match(BLIND.re);
  R.check(!bm, `[${label}] blinding: "${bm && bm[0]}" in the file`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Chains (Part → done → continuation → Part)
// ---------------------------------------------------------------------------------------------------------------------------
async function continueTo(R, prev, next, o) {
  const page = R.page;
  await page.click(`[data-next-part="${next}"]`);
  await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  const info = await checkPicker(R, { selected: next, done: [prev.part], label: `continue ${next}` });
  R.check(info.notices.some(t => t === T('gc.consent.inherited')) && info.notices.some(t => t.startsWith(TX('gc.intro.linkedPartHtml', { part: PART(next).label.ko }))),
    `[continue ${next}] notices ${JSON.stringify(info.notices)}`);
  R.check(!(await page.$('#evConsent')) && !(await page.$('[data-elig]')), `[continue ${next}] consent / eligibility asked again`);
  await checkScreen(R, `continue ${next}`);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  const sess = await sessionStarted(R, { part: next, planner: o.planner, cfg: o.cfg });
  const s = await S(page);
  R.check(s.linked === prev.sessionId && s.session_ordinal === 2 && JSON.stringify(s.done_parts) === JSON.stringify([prev.part]) && s.evaluator_id === prev.evaluatorId &&
    s.consent && s.consent.inherited === true, `[continue ${next}] linked ${s.linked} ordinal ${s.session_ordinal} done ${s.done_parts} evaluator ${s.evaluator_id === prev.evaluatorId} consent ${JSON.stringify(s.consent)}`);
  sess.donePrev = [prev.part];
  return sess;
}

const every = (n) => (k) => (k - 1) % n === 0;
// toggles: ② 「감점 기준」 / 「인용 출처」 and ③ 「인용 출처」 opened, closed, exclusive, pointers followed — on a subset of the judgments
//   of every chain (the first, then every third); the run 'b-a-desktop' does it on every judgment of both Parts (togglesAll)
const CFG_BASE = {
  refs: (K) => (K === 1 ? 'all' : K % 6 === 2 ? 'kinds' : 'none'), extras: (K) => K === 1 || K % 13 === 0, toggles: (K) => K % 3 === 1,
  shots: (u, k) => (k === undefined ? u === 1 : u === 0 && k === 1)
};
const PLANS = {
  'a-b-iphone': { A: { P051_claude: 1, P051_gpt: 2, P051_glm: 3, P051_deepseek: 3 }, B: { P011_claude: 1, P011_gpt: 3, P011_glm: 2, P011_deepseek: 2 } },
  'b-a-desktop': { B: { P011_claude: 3, P011_gpt: 1, P011_glm: 1, P011_deepseek: 3 }, A: { P051_claude: 3, P051_gpt: 1, P051_glm: 2, P051_deepseek: 2 } },
  'se-dark': { A: { P051_claude: 2, P051_gpt: 3, P051_glm: 1, P051_deepseek: 1 }, B: { P011_claude: 2, P011_gpt: 2, P011_glm: 3, P011_deepseek: 1 } },
  'be-a-b': { A: { P051_claude: 3, P051_gpt: 2, P051_glm: 3, P051_deepseek: 1 }, B: { P011_claude: 1, P011_gpt: 2, P011_glm: 1, P011_deepseek: 1 } },
  small: { A: { P051_claude: 2, P051_gpt: 3, P051_glm: 1, P051_deepseek: 1 }, B: { P011_claude: 2, P011_gpt: 2, P011_glm: 1, P011_deepseek: 1 } },
  // at least 4 judgments in every model's chosen combination (the order of a preview / local session is random)
  four: { A: { P051_claude: 1, P051_gpt: 2, P051_glm: 2, P051_deepseek: 3 }, B: { P011_claude: 1, P011_gpt: 3, P011_glm: 2, P011_deepseek: 2 } },
  // judgments whose audit opinion / AI rater reason cites another judgment (item.peers): 'peers' = P051 claude C2 Q4.2-04, gpt C2
  // Q3.8-15 ('조합 2의 Q3.8-11') + Q5.4-07 ('조합 1' + '조합 3'), glm C3 Q3.8-15 + Q5.3-04 + Q5.4-10, deepseek C2 Q3.1-05 ('조합 3' in a
  // text that also says '조합 3.1') + Q3.8-15 + Q4.2-11 (two each); P011 claude C1 Q3.8-15 ('조합 2·3' = two markers), gpt C2 Q3.4-05
  // (the cited judgment quotes other answers), glm C1 + deepseek C2 Q4.2-11. 'peers-se' = the AI rater's cite (P051 deepseek C1
  // Q3.8-15), claude C3 (two), gpt C1, glm C2; P011 claude C2, gpt C1 (two), glm C3, deepseek C3
  peers: { A: { P051_claude: 2, P051_gpt: 2, P051_glm: 3, P051_deepseek: 2 }, B: { P011_claude: 1, P011_gpt: 2, P011_glm: 1, P011_deepseek: 2 } },
  'peers-se': { A: { P051_claude: 3, P051_gpt: 1, P051_glm: 2, P051_deepseek: 1 }, B: { P011_claude: 2, P011_gpt: 1, P011_glm: 3, P011_deepseek: 3 } },
  // 'peers-desk' = the rest (P051 deepseek C3: Q3.8-11, the checked Q3.8-15 → Q3.8-11 = 판정 3, Q4.2-11; P011 claude C3, glm C2)
  // and again the checked P051 gpt C1 / glm C2; together the three plans open every cited judgment's pop-up (all 32)
  'peers-desk': { A: { P051_claude: 2, P051_gpt: 1, P051_glm: 2, P051_deepseek: 3 }, B: { P011_claude: 3, P011_gpt: 1, P011_glm: 2, P011_deepseek: 3 } }
};
const PEER_PLANS = ['peers', 'peers-se', 'peers-desk'];
Object.entries(PLANS.four).forEach(([part, pl]) => Object.entries(pl).forEach(([k, c]) => {
  if (akItems(k, c).length < 4) throw new Error(`PLANS.four.${part}: ${k} C${c} has ${akItems(k, c).length} judgments`);
}));

async function chain(browser, name, dev, ctxOpts, first, second, cfgs, o = {}) {
  const R = makeRun(name);
  await newPage(browser, R, dev, ctxOpts);
  try {
    const planner = makePlanner(o.offset || 0);
    const s1 = await intro(R, { part: first, urlPart: o.urlPart, tour: o.tour, planner, cfg: { ...CFG_BASE, ...cfgs[first], choice: PLANS[name][first] } });
    await runPart(R, s1);
    let last = s1;
    if (second) {
      const s2 = await continueTo(R, s1, second, { planner, cfg: { ...CFG_BASE, ...cfgs[second], choice: PLANS[name][second] } });
      await runPart(R, s2);
      last = s2;
    }
    R.check(!!(R.keep && R.keep.revealed && R.keep.next), `[${name}] no panel kept open through the reveal and then left open (E5): ${JSON.stringify(R.keep || null)}`);
    if (R.keep) R.log(`E5: ${AK_PNL[R.keep.key]} kept open on ${R.keep.label} (${R.keep.id}) through the reveal; next judgment ${R.keep.next} closed`);
    if (o.restartDone) {   // ?restart=1 (the landing card) on a finished session: cleared too — a fresh start (PI 2026-12-06; card-new)
      await R.page.goto(`${BASE}/gc/?${BACKEND ? 'test=1' : 'preview=' + SET}&restart=1&src=e2e`);
      await R.page.waitForSelector('#eligCard', { timeout: 15000 });
      await sleep(500);
      const rec = (await rsGet(R.page, !BACKEND)) || {}, pf = rec.pf || {};
      R.check(!(await S(R.page)) && (await lsGet(R.page, 'gc:state:v2')) === null && !/restart=/.test(await R.page.evaluate(() => location.search)),
        `[?restart=1 on done] the finished session was not cleared`);
      R.check((await toastText(R.page)) === '', `[?restart=1 on done] toast "${await toastText(R.page)}"`);
      // PI 「완전 초기화」: the record keeps only the analysis link (no restart_of for a finished session) — nothing for the screen
      R.check(rec.of === '' && pf.name === 'E2E 검증자' && blankRec(rec), `[?restart=1 on done] record ${JSON.stringify(rec)}`);
      await checkBlankStart(R, '?restart=1 on done');
    }
    COVER.chains.add(name);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// Part A → Part B with every peer pop-up of the chosen combinations opened and checked in full (checkPeerDialogs)
async function peersChain(browser, name, dev, ctxOpts, o) {
  const cf = { peers: true, refs: () => 'none', kbd: !!o.kbd };
  const R = await chain(browser, name, dev, ctxOpts, 'A', 'B', { A: cf, B: cf }, o);
  const want = [];
  ['A', 'B'].forEach(part => Object.entries(PLANS[name][part]).forEach(([k, c]) => akItems(k, c).forEach(it => (it.peers || []).forEach((_, n) => want.push(it.id + '#' + n)))));
  const seen = R.peersSeen || new Set(), miss = want.filter(x => !seen.has(x));
  R.check(want.length >= 10 && !miss.length, `[${name}] peer pop-ups not opened: ${miss.join(', ')} (${want.length} planned)`);
  R.log(`peer pop-ups checked: ${seen.size} of ${want.length} planned`);
  // the checked peers of the plan (decision D4a): each pop-up showed the answer the run gave one screen or more earlier
  const chk = [];
  ['A', 'B'].forEach(part => Object.entries(PLANS[name][part]).forEach(([k, c]) => akItems(k, c).forEach(it => (it.peers || []).forEach(p => {
    const ci = peerCited(it, p);
    if (ci) chk.push(`${it.id}>${ci.id}`);
  }))));
  const cs = R.checkedSeen || new Map(), notAns = chk.filter(x => { const v = cs.get(x + ':open'); return !v || (v.r_agree !== true && v.r_agree !== false) || !v.phys; });
  R.check(!notAns.length, `[${name}] checked peers not shown with their open AI audit and the physician's earlier answer: ${notAns.join(', ')}`);
  if (chk.length) R.check([...cs.keys()].some(k => k.endsWith(':locked')), `[${name}] the pop-up of a checked judgment whose audit is not open was never probed`);
  if (chk.length) R.log(`checked peers: ${chk.map(x => `${x} = "${(cs.get(x + ':open') || {}).mine}"`).join(' | ')}`);
  if (o.kbd) R.check(!!R.kbdDone, `[${name}] no peer pop-up scrolled, so the keyboard was never tried`);
  return R;
}

// static (no browser): the oracle's cite rules (citesOf) on the shared cases of tools/fixtures/gc_peer_cites.json (the build's
// peers.py and the page's peerCites are checked on the same cases by test_cases.py / test_gc.js), and the peers runs together open
// every cited judgment's pop-up, the checked ones included
function runPeerRules() {
  const R = makeRun('peer-rules');
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'gc_peer_cites.json'), 'utf8'));
  fx.cases.forEach(c => {
    const got = citesOf(c.text, c.combo, c.element || fx.element).map(x => [x.combo, x.element, x.cite]);
    R.check(JSON.stringify(got) === JSON.stringify(c.want), `citesOf("${c.text}", C${c.combo}) = ${JSON.stringify(got)} (expected ${JSON.stringify(c.want)})`);
  });
  const all = [], cov = new Set();
  Object.values(G.units).forEach(u => u.items.forEach(it => (it.peers || []).forEach((_, n) => all.push(it.id + '#' + n))));
  PEER_PLANS.forEach(nm => ['A', 'B'].forEach(part => Object.entries(PLANS[nm][part]).forEach(([k, c]) =>
    akItems(k, c).forEach(it => (it.peers || []).forEach((_, n) => cov.add(it.id + '#' + n))))));
  const miss = all.filter(x => !cov.has(x));
  R.check(all.length > 0 && !miss.length, `the peers runs (${PEER_PLANS.join(', ')}) leave ${miss.length} of ${all.length} cited judgments' pop-ups unopened: ${miss.join(', ')}`);
  const chk = all.filter(x => { const [id, n] = x.split('#'); return ITEM[id].peers[Number(n)].checked; });
  R.check(chk.length > 0 && chk.every(x => cov.has(x)), `checked peers ${chk.join(', ')} not all in the peers runs`);
  R.log(`citesOf = the ${fx.cases.length} shared cases; the peers runs open ${cov.size} of ${all.length} cited judgments' pop-ups (${chk.length} checked)`);
  return R;
}

// English: peer markers ('Regimen k verdict' / 'Qx verdict'), hints and pop-ups (title, line, note, legend, criterion toggle)
async function runPeersEn(browser) {
  const R = makeRun('peers-en');
  R.lang = 'en';
  const page = await newPage(browser, R, 'iPhone 13', { noLang: true });
  try {
    const plan = { P051_claude: 2, P051_gpt: 2, P051_glm: 2, P051_deepseek: 1 };
    const sess = await intro(R, { part: 'A', urlPart: 'A', lang: 'en', planner: makePlanner(5), cfg: { choice: plan } });
    // audit · same element (claude C2 Q4.2-04), audit · other element (gpt C2 Q3.8-15), AI rater (deepseek C1 Q3.8-15), a judgment
    // the physician checks in this regimen (glm C2 Q3.8-15 → Q3.8-11 = verdict 3, agreed one screen earlier)
    const targets = new Set(['P051_claude|C2|Q4.2-04', 'P051_gpt|C2|Q3.8-15', 'P051_deepseek|C1|Q3.8-15', 'P051_glm|C2|Q3.8-15']);
    for (let u = 0; u < sess.order.length && targets.size; u++) {
      const key = sess.order[u], combo = plan[key], list = akItems(key, combo);
      await page.click(`[data-pick="${combo}"]`);
      await clickNext(R, `en ${LET[u]} lock`);
      for (const it of list) {
        const s = await S(page);
        if (!R.check(s.itemId === it.id, `[en] on ${s.itemId} (expected ${it.id})`)) throw new Error('lost the judgment order');
        const sim = sess.sim[it.id] = sess.sim[it.id] || newSim();
        if (!sim.visits) sim.visits = 1;
        sess.opened[it.id] = sess.opened[it.id] || { criterion: false, full_answer: false, patient: false, source: false, refs: 0, peers: 0, cites: 0 };
        const has = (it.peers || []).length > 0;
        // ② the AI rater's markers before question 1 (③ locked); question 1 agreed → ③ open: the audit's markers; question 2 agreed
        for (const by of ['rater', 'audit']) {
          if (by === 'audit') {
            await page.click('#gcQ1 [data-q1="1"]'); simAct(it, sim, ['q1', true]);
            await page.waitForSelector('#gcStep3', { timeout: 4000 });
          }
          if (!has) continue;
          await checkPeerMarks(R, it, `en ${it.id} ${by}`, 'en', by === 'audit');
          await checkScreen(R, `en peers ${it.id} ${by}`);
          for (const [n, p] of it.peers.entries()) {
            if (p.by !== by) continue;
            const L = `en ${it.id} peer ${n}`;
            await page.evaluate((sel) => { const e = document.querySelector(sel); if (e) e.setAttribute('data-e2e-opener', '1'); }, `#main .gc-refmk.k-peer[data-peer="${n}"]`);
            await page.click(`#main .gc-refmk.k-peer[data-peer="${n}"]`);
            await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
            await sleep(250);
            const d = await page.evaluate(() => {
              const D = document.getElementById('refDlgBody'), tx = (sl) => { const e = D.querySelector(sl); return e ? e.textContent : null; };
              const w = document.getElementById('refDlgWho');
              return { title: document.getElementById('refDlgTitle').textContent, who: w.hidden ? null : w.textContent, note: tx('.gc-rd-peer-note'),
                mine: tx('.gc-rd-peer > .gc-rd-peer-mine'), auLine: tx('.gc-rd-peer-audit .gc-ak-line'),
                legend: tx('.gc-hl-legend'), toggle: tx('[data-pd]'), where: tx('.gc-ak-where'), k: Array.from(D.querySelectorAll('.gc-ak-k')).map(e => e.textContent),
                srcNote: !!D.querySelector('.src-note'), text: document.getElementById('refDlg').innerText, sw: D.scrollWidth, cw: D.clientWidth };
            });
            const title = TE(p.by === 'rater' ? 'gc.refdlg.peerTitleR' : 'gc.refdlg.peerTitle');
            const who = peerWho(TE, u, p), ci = peerCited(it, p), cRev = !!(ci && sess.sim[ci.id] && sess.sim[ci.id].revealed);
            R.check(d.title === title && d.who === who, `[${L}] title "${d.title}" / "${d.who}" (expected "${title}" / "${who}")`);
            const note = p.checked ? TE('gc.refdlg.peerNoteChecked', { n: p.ordinal }) : TE(p.by === 'rater' ? 'gc.refdlg.peerNoteR' : 'gc.refdlg.peerNote');
            R.check(d.note === note && d.srcNote, `[${L}] note "${d.note}" (expected "${note}"), source-language note ${d.srcNote}`);
            R.check(JSON.stringify(d.k) === JSON.stringify([TE('gc.ak.elemK'), TE('gc.ak.raterK')].concat(cRev ? [TE('gc.refdlg.peerAuditK')] : [], [TE('gc.ak.ansK')])),
              `[${L}] block headings ${JSON.stringify(d.k)} (the cited judgment's audit open ${cRev})`);
            if (ci) {   // agreed on both questions one screen earlier: 'Your answer: AI rater Agree · AI audit Agree · Your verdict …'
              const mine = peerMineText(ci, sess.sim[ci.id], 'en');
              const want = `${TE('gc.refdlg.peerMine')} ${TE('gc.recap.r')} ${TE('gc.instrument.agree')} · ${TE('gc.recap.a')} ${TE('gc.instrument.agree')} · ${TE('gc.recap.yours')} `;
              R.check(d.mine === mine && String(d.mine || '').startsWith(want) && d.auLine === (cRev ? akLineText(ci, 'en') : null),
                `[${L}] the physician's answer "${d.mine}" (expected "${mine}", starting "${want}"), audit line "${d.auLine}" (expected "${akLineText(ci, 'en')}")`);
              R.enChecked = true;
            } else R.check(d.mine === null && d.auLine === null, `[${L}] an answer line / audit block for a judgment not checked here`);
            R.check(String(d.where || '').startsWith(TE('gc.ak.ansWhere', { m: LET[u], c: p.combo, q: p.question })), `[${L}] answer location "${d.where}"`);
            R.check(d.legend === null || d.legend === TE('gc.ans.legendR') + ' ' + TE('gc.refdlg.peerLegend'), `[${L}] legend "${d.legend}"`);
            R.check(d.toggle === null || d.toggle === TE('gc.ak.critAll'), `[${L}] criterion toggle "${d.toggle}"`);
            R.check(d.sw <= d.cw + 1 && !BLIND.re.test(d.text), `[${L}] pop-up overflow ${d.sw}/${d.cw} or blinding`);
            if (n === 0 || ci) await shot(R, `en_peer_${it.id.split('|').join('_')}_${n}`);
            await page.keyboard.press('Escape');
            await page.waitForSelector('#refDlg', { state: 'hidden', timeout: 3000 }).catch(() => {});
            const back = await page.evaluate(() => !!document.activeElement && document.activeElement.getAttribute('data-e2e-opener') === '1');
            R.check(back, `[${L}] focus did not return to the marker`);
            await page.evaluate(() => document.querySelectorAll('[data-e2e-opener]').forEach(e => e.removeAttribute('data-e2e-opener')));
          }
        }
        if (has) {
          const j = (await S(page)).j || {};
          R.check(j.opened && j.opened.peers === it.peers.length && j.opened.refs === it.peers.length, `[en ${it.id}] opened ${JSON.stringify(j.opened)}`);
          targets.delete(it.id);
        }
        if (!targets.size) break;
        await page.click('#gcQ2 [data-q2="1"]'); simAct(it, sim, ['q2', true]);   // what a checked peer's pop-up states later
        await clickNext(R, `en ${it.id} next`);
      }
    }
    R.check(!targets.size, `[peers-en] judgments never reached: ${[...targets].join(', ')}`);
    R.check(!!R.enChecked, `[peers-en] the pop-up of a judgment checked in this regimen was never opened`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Probes: iPad dark, English
// ---------------------------------------------------------------------------------------------------------------------------
async function runIpad(browser) {
  const R = makeRun('ipad');
  await newPage(browser, R, 'iPad (gen 7)', { theme: 'dark' });
  try {
    const sess = await intro(R, { part: 'A', urlPart: 'A', planner: makePlanner(1), cfg: { ...CFG_BASE, choice: PLANS.small.A, refs: () => 'kinds', extras: () => true, shots: () => true } });
    await runChoice(R, sess, 0);
    const it = sess.items[0];
    await runItem(R, sess, 0, it, 1, sess.nBefore[1]);
    await shot(R, 'ipad_item_answered', true);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

async function runEn(browser) {
  const R = makeRun('en');
  R.lang = 'en';
  const page = await newPage(browser, R, 'desktop', { noLang: true });
  try {
    await page.goto(startUrl({ urlPart: 'A', lang: 'en' }));
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    const card = await page.$eval('.part-card[data-part="A"] .pc-sub', e => e.textContent);
    R.check(card === TE('gc.ak.part.sub', { p: 'P051', u: 4 }), `[en] card sub "${card}"`);
    await checkScreen(R, 'en intro');
    await fillProfile(R);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s0 = await S(page), key = s0.order[0];
    const d = await choiceInfo(page);
    R.check(JSON.stringify(d.pills) === JSON.stringify([TE('gc.ak.pill', { m: 'A', u: 1, n: 4 })]) && d.h1 === TE('gc.ak.h1', { m: 'A' }) &&
      d.cardsH === TE('gc.ak.cardsTitle', { m: 'A', n: 3 }) && d.next === TE('gc.ak.pickFirst') && d.kicker === TE('gc.ak.kickerChoice', { m: 'A', u: 1, n: 4 }),
    `[en] choice ${JSON.stringify([d.pills, d.h1, d.cardsH, d.next, d.kicker])}`);
    R.check(d.top === TE('gc.ak.topModel', { l: 'A' }) + ' · 1/4 · ' + TE('gc.ak.topChoice') && d.topFit, `[en] top bar "${d.top}" (fits ${d.topFit})`);
    await checkScreen(R, 'en choice');
    await shot(R, 'en_choice');
    const combo = PLANS.small.A[key];
    await page.click(`[data-pick="${combo}"]`);
    const d2 = await choiceInfo(page);
    R.check(d2.next === TE('gc.ak.startK', { k: combo, ro: '' }) && d2.note === TE('gc.ak.lockNote'), `[en] dock "${d2.next}" / "${d2.note}"`);
    await clickNext(R, 'en lock');
    // the judgments in English until each toggle was seen: ② 「Deduction criterion」 / 「Cited sources」, ③ 「Cited sources」 (labels, count,
    //   the panel opening, the guideline-source button, the patient button); both questions in English
    const list = akItems(key, combo), seen = new Set();
    for (let k = 1; k <= list.length && seen.size < 3; k++) {
      const it = list[k - 1];
      const d3 = await itemInfo(page);
      const q1h = await page.$eval('#gcQ1h', e => e.textContent).catch(() => null);
      R.check(JSON.stringify(d3.pills) === JSON.stringify([TE('gc.ak.pillMC', { m: 'A', c: combo }), TE('gc.ak.pillPtQ', { p: it.patient, q: it.question }), TE('gc.ak.pillK', { k, n: list.length })]) &&
        d3.s1h === TE('gc.step.sr', { n: 1 }) + TE('gc.ak.ansK') && d3.s2h === TE('gc.step.sr', { n: 2 }) + TE('gc.ak.raterK') && q1h === TE('gc.q1.ask') + '*',
      `[en] judgment ${k}: ${JSON.stringify([d3.pills, d3.s1h, d3.s2h, q1h])}`);
      const tLab = (b) => TE(b.akt === 'crit' ? 'gc.ak.tglCrit' : 'gc.ak.tglCite');
      R.check(d3.tglR.every(b => b.lab === tLab(b) && b.ex === 'false'), `[en] judgment ${k}: ② toggles ${JSON.stringify(d3.tglR.map(b => [b.akt, b.lab, b.n]))}`);
      await checkScreen(R, `en judgment ${k}`);
      for (const b of d3.tglR) {
        await page.click('#' + b.id);
        const o = await page.evaluate((id) => { const pn = document.getElementById(id.slice(0, -1)), bt = document.getElementById(id);
          return { open: !pn.hidden, ex: bt.getAttribute('aria-expanded'), src: (pn.querySelector('.gc-ak-srcbtn') || {}).textContent || null,
            pt: Array.from(pn.querySelectorAll('.gc-ak-ptbtn')).map(x => x.textContent) }; }, b.id);
        const sm = b.akt === 'crit' && G.sources && G.sources[it.element];
        R.check(o.open && o.ex === 'true' && (b.akt !== 'crit' || o.src === (sm && srcSegs(it).length ? TE('gc.ak.critSrc', { n: sm.items.length }) : null)) &&
          o.pt.every(x => x === TE('gc.ak.ptOpen')), `[en] judgment ${k}: ${b.akt} panel ${JSON.stringify(o)}`);
        await checkOpenPanel(R, b.id.slice(0, -1), `en judgment ${k} ${b.akt}`);   // E1: the open panel in English
        if (!seen.has(b.akt)) { seen.add(b.akt); await shot(R, `en_toggle_${b.akt}`); }
        await page.click('#' + b.id);
      }
      await page.click('#gcQ1 [data-q1="1"]');
      await page.waitForSelector('#gcStep3', { timeout: 4000 });
      const d4 = await itemInfo(page), q2h = await page.$eval('#gcQ2h', e => e.textContent).catch(() => null);
      R.check(d4.s3h === TE('gc.step.sr', { n: 3 }) + TE('gc.audit.title') && q2h === TE('gc.q2.ask') + '*' && d4.line3 === akLineText(it, 'en') &&
        d4.tglA.every(b => b.lab === TE('gc.ak.tglCite')), `[en] judgment ${k}: ③ ${JSON.stringify([d4.s3h, q2h, d4.line3, d4.tglA.map(b => b.lab)])}`);
      if (d4.tglA.length) {
        await page.click('#gcAkCiteAT');
        const o = await page.evaluate(() => ({ open: !document.getElementById('gcAkCiteA').hidden, go: Array.from(document.querySelectorAll('#gcAkCiteA [data-akgo]')).map(b => b.textContent) }));
        R.check(o.open, `[en] judgment ${k}: ③ panel ${JSON.stringify(o)}`);
        await checkOpenPanel(R, 'gcAkCiteA', `en judgment ${k} a`);
        if (!seen.has('a')) { seen.add('a'); await shot(R, 'en_toggle_a'); }
        await page.click('#gcAkCiteAT');
      }
      await page.click('#gcQ2 [data-q2="1"]');
      await checkScreen(R, `en judgment ${k} answered`);
      if (seen.size < 3 && k < list.length) await clickNext(R, `en next ${k}`);
    }
    R.check(seen.size === 3, `[en] toggles seen in model A's judgments: ${[...seen]} (expected crit, r, a)`);
    // the restart question of a page that loads in English: the focus lands on its h1 once i18n.js shows the page
    await sleep(700);
    await page.goto(`${BASE}/gc/?preview=${SET}&lang=en&src=e2e`);
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    await page.waitForFunction(() => !document.documentElement.classList.contains('i18n-pending'), null, { timeout: 5000 });
    await sleep(400);
    const fq = await page.evaluate(() => ({ focus: document.activeElement && document.activeElement.id, h1: (document.querySelector('#resumeAsk h1') || {}).textContent,
      bt: (document.querySelector('#resumeBtn .gc-resume-bt') || {}).textContent }));
    R.check(fq.focus === 'resumeTitle' && fq.h1 === TE('gc.resume.title') && fq.bt === TE('gc.resume.btn'), `[en] restart question: focus "${fq.focus}" h1 "${fq.h1}" button "${fq.bt}"`);
    await checkScreen(R, 'en restart question');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Restart (preview): (a) new page → question → resume; (c) ?resume=1; (b)/(e) 처음부터 다시 하기; (c) ?restart=1
// ---------------------------------------------------------------------------------------------------------------------------
async function startQuick(R, part, choice) {
  return intro(R, { part, urlPart: part, planner: makePlanner(2), cfg: { choice, refs: () => 'none' } });
}
// a judgment answered with the simulation: question 1 agreed (the audit opens), question 2 agreed — each step checked (checkQ)
async function answerAgree(R, sess, u, it, k, n) {
  const s = sess.sim[it.id] = sess.sim[it.id] || newSim();
  if (!s.visits) s.visits = 1;
  sess.opened[it.id] = sess.opened[it.id] || { criterion: false, full_answer: false, patient: false, source: false, refs: 0, peers: 0, cites: 0 };
  await doAct(R, sess, it, ['q1', true], `${sess.part} ${LET[u]}${k} agree`);
  await doAct(R, sess, it, ['q2', true], `${sess.part} ${LET[u]}${k} agree`);
}
// a judgment answered without the simulation (quick finishes of the restart / tab runs): question 1 agreed → the audit opens →
//   question 2 agreed
async function agreeBoth(page) {
  await page.click('#gcQ1 [data-q1="1"]');
  await page.waitForSelector('#gcQ2 [data-q2="1"]', { timeout: 5000 });
  await page.click('#gcQ2 [data-q2="1"]');
}

async function runRestart(browser) {
  const R = makeRun('restart');
  let page = await newPage(browser, R, 'desktop');
  try {
    const sess = await startQuick(R, 'A', PLANS.four.A);
    const key = sess.order[0];
    await runChoice(R, sess, 0);
    const list = akItems(key, sess.choice[key].combo);
    await answerAgree(R, sess, 0, list[0], 1, list.length);
    await clickNext(R, 'restart A1 next');
    // judgment 2: question 1 disagreed without the correct verdict (the audit still locked), then the page is closed (interrupted)
    const it2 = list[1];
    sess.sim[it2.id] = newSim(); sess.sim[it2.id].visits = 1;
    await doAct(R, sess, it2, ['q1', false], '(a) judgment 2');
    await sleep(700);
    const raw0 = await lsGet(page, 'gc:state:v2');
    await page.close();
    // (a) a new page: the question → 「이어서 하기」 → the same judgment, the answers kept
    page = R.page = watchPage(R, await R.ctx.newPage());
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await passResumeAsk(R, '(a) new page', { where: T('gc.resume.at.akItem', { m: 'A', k: 2 }), line: akLine(sess, 1, undefined, it2.id) });
    sess.sim[it2.id].visits++;
    const s1 = await S(page);
    R.check(s1.itemId === it2.id && s1.j.r_agree === false && !s1.j.revealed && s1.session_id === sess.sessionId && !!raw0, `[(a)] resumed on ${s1.itemId} with r_agree ${s1.j && s1.j.r_agree}`);
    await checkItem(R, sess, 0, it2, 2, list.length, '(a) resumed');
    await checkQ(R, sess, it2, '(a) resumed answers');
    await completeJudgment(R, sess, it2, '(a)');   // 'same' + a reason → the audit opens → question 2 agreed
    sess.ans[it2.id] = { u: 0, k: 2 };
    await clickNext(R, '(a) next');
    // (c) ?resume=1: no question, no toast, the parameter removed (the others and the hash kept) — also with a leftover
    //     card intent of this kind in sessionStorage (gc:restart_once: a wait's reload cut off by Back): it never clears the session
    await page.evaluate((k) => sessionStorage.setItem('gc:restart_once', JSON.stringify({ kind: k, at: Date.now() })), 'p:' + SET);
    await page.goto(`${BASE}/gc/?preview=${SET}&resume=1&src=e2e#e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await sleep(700);
    const s2 = await S(page), loc = await page.evaluate(() => location.search + location.hash);
    R.check(!s2.asking && !(await page.$('#resumeAsk')) && s2.session_id === sess.sessionId && s2.itemId === list[2].id, `[(c) ?resume=1] asking ${s2.asking} on ${s2.itemId}`);
    R.check((await toastText(page)) === '' && (await ssGet(page, 'gc:restart_once')) === null, `[(c) ?resume=1] toast "${await toastText(page)}"`);
    R.check(loc === `?preview=${SET}&src=e2e#e2e`, `[(c) ?resume=1] address ${loc}`);
    // (F5) judgment 3 answered on the screen but not confirmed with [다음]: the question counts only the two confirmed judgments
    await answerAgree(R, sess, 0, list[2], 3, list.length);
    await sleep(700);
    // (b)/(e) 「처음부터 다시 하기」: dismissed → nothing changes; accepted → the start screen (preview: nothing unsent, nothing sent)
    await page.reload();
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await passResumeAsk(R, '(b) reload', { where: T('gc.resume.at.akItem', { m: 'A', k: 3 }), line: akLine(sess, 1, 2) }, true);
    const nd = R.dialogs.length;
    R.dismissNext = true;
    await page.click('#restartBtn');
    await sleep(300);
    const s3 = await S(page);
    R.check(R.dialogs.length === nd + 1 && R.dialogs[nd].type === 'confirm' && R.dialogs[nd].msg === T('gc.confirm.restart'), `[(b)] confirm ${JSON.stringify(R.dialogs.slice(nd))}`);
    R.check(s3 && s3.asking && s3.session_id === sess.sessionId && !!(await lsGet(page, 'gc:state:v2')), `[(b) dismissed] the session changed`);
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    const st = await page.evaluate(([kp, kr]) => ({ s: !!window.__GC_APP__.state(), raw: localStorage.getItem('gc:state:v2'), unsent: localStorage.getItem('gc:state:v2:unsent'),
      rec: JSON.parse(localStorage.getItem(kp) || 'null'), real: localStorage.getItem(kr),
      ss: ['gc:restart_of', 'gc:restart_ev', 'gc:restart_pf'].filter(k => sessionStorage.getItem(k) !== null) }), [RS_PREVIEW, RS_REAL]);
    R.check(R.dialogs.length === nd + 2 && R.dialogs[nd + 1].msg === T('gc.confirm.restart'), `[(e)] confirm ${JSON.stringify(R.dialogs[nd + 1])}`);
    R.check(!st.s && st.raw === null && st.unsent === null && st.real === null && !st.ss.length, `[(b)] after the restart: ${JSON.stringify({ ...st, rec: undefined })}`);
    // the preview record (localStorage — any tab of this device): no restart_of / evaluator id for a preview session, the start screen info
    const rec = st.rec || {}, pf = rec.pf;
    R.check(rec.of === '' && rec.ev === '' && Math.abs(Date.now() - Number(rec.at)) < 120000 && pf && pf.name === 'E2E 검증자' && pf.part === 'A' && pf.set_id === SET && !pf.changed && !pf.cont,
      `[(b)] ${RS_PREVIEW} ${JSON.stringify(rec)}`);
    await checkScreen(R, '(b) start screen');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    const pre = await page.evaluate(() => ({ name: document.getElementById('evName').value,
      fields: Array.from(document.querySelectorAll('#profileFields .seg[data-field]')).map(s => (s.querySelector('[aria-checked="true"]') || {}).textContent || ''),
      consent: document.getElementById('evConsent') ? document.getElementById('evConsent').checked : null }));
    R.check(pre.name === 'E2E 검증자' && pre.fields.every(Boolean) && pre.consent === false, `[(b)] prefilled ${JSON.stringify(pre)}`);
    await checkPicker(R, { selected: 'A', label: '(b) prefilled Part' });
    await shot(R, 'restart_prefilled');
    await page.check('#evConsent');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s4 = await S(page);
    R.check(s4.session_id !== sess.sessionId && s4.preview && !(s4.entry || {}).restart_of && s4.evaluator_id !== sess.evaluatorId,
      `[(e)] new preview session: restart_of ${(s4.entry || {}).restart_of} evaluator ${s4.evaluator_id === sess.evaluatorId ? 'same' : 'new'}`);
    R.check(!(await rsGet(page, true)) && !(await rsGet(page, false)), `[(e)] the restart record was not used up when the session started`);
    // (c) ?restart=1 on a session in progress: the question first (site gc-v11.7), then the start screen, no toast, the parameter removed
    await page.goto(`${BASE}/gc/?preview=${SET}&restart=1&src=e2e`);
    await cardAskRestart(R, page, '(c) ?restart=1');
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    const t5 = await toastText(page), loc5 = await page.evaluate(() => location.search);
    R.check(t5 === '' && loc5 === `?preview=${SET}&src=e2e` && (await lsGet(page, 'gc:state:v2')) === null && !(await page.$('#resumeAsk')),
      `[(c) ?restart=1] toast "${t5}" address ${loc5}`);
    await checkScreen(R, '(c) ?restart=1');
    const rc = (await rsGet(page, true)) || {};
    R.check(blankRec(rc) && (rc.pf || {}).name === 'E2E 검증자' && !rc.of && !rc.ev && !(await rsGet(page, false)),
      `[(c) ?restart=1] preview record ${JSON.stringify(rc)} (real ${JSON.stringify(await rsGet(page, false))})`);
    await checkBlankStart(R, '(c) ?restart=1');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Two tabs (preview). The restart question stays while another tab holds the session (finding robust-F3): a hidden tab does not
//   save on the 1-s timer, and the question page neither saves nor stops on the other tab's saves — it reads the stored state again
//   when the physician chooses. 「이어서 하기」 there continues from the other tab's latest state and that tab stops; (d) takeover;
//   (f) ?restart=1 in another tab
// ---------------------------------------------------------------------------------------------------------------------------
async function staleShown(page, ms) {
  return page.waitForSelector('#main [data-act="takeover"]', { timeout: ms || 8000 }).then(() => true, () => false);
}
// a background tab: document.hidden / visibilityState as for a tab behind another one (Playwright keeps every page visible)
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const storedRev = async (page) => (JSON.parse((await lsGet(page, 'gc:state:v2')) || '{}') || {}).rev || 0;
async function runTabs(browser) {
  const R = makeRun('tabs');
  const p1 = await newPage(browser, R, 'desktop');
  try {
    const sess = await startQuick(R, 'B', PLANS.four.B);
    await runChoice(R, sess, 0);
    const key = sess.order[0], list = akItems(key, sess.choice[key].combo);
    await answerAgree(R, sess, 0, list[0], 1, list.length);
    // tab 1 goes to the background (one save on visibilitychange, then none on the timer)
    await setHidden(p1, true);
    await sleep(600);
    const r0 = await storedRev(p1);
    // a second tab: the restart question; it stays (no 'continued in another tab') and nothing is saved meanwhile
    const p2 = watchPage(R, await R.ctx.newPage());
    R.page = p2;
    await p2.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await p2.waitForSelector('#resumeAsk', { timeout: 10000 });
    await sleep(3000);
    const q0 = await p2.evaluate(() => ({ ask: !!document.getElementById('resumeAsk'), stale: !!document.querySelector('#main [data-act="takeover"]'), asking: window.__GC_APP__.asking() }));
    const r1 = await storedRev(p2);
    R.check(q0.ask && !q0.stale && q0.asking, `[tabs] the restart question did not stay while the first tab was in the background ${JSON.stringify(q0)}`);
    R.check(r1 === r0 && r0 > 0, `[tabs] the stored session was saved while the first tab was hidden and the second asked (rev ${r0} → ${r1})`);
    // tab 1 comes back and keeps working (judgment 1 confirmed, judgment 2 answered; it saves every second): the question still stays
    await setHidden(p1, false);
    R.page = p1;
    await clickNext(R, 'tabs tab 1 next');
    await answerAgree(R, sess, 0, list[1], 2, list.length);
    await sleep(2500);
    R.page = p2;
    const q1 = await p2.evaluate(() => ({ ask: !!document.getElementById('resumeAsk'), stale: !!document.querySelector('#main [data-act="takeover"]'), asking: window.__GC_APP__.asking() }));
    R.check(q1.ask && !q1.stale && q1.asking, `[tabs] the restart question did not stay while the first tab was working ${JSON.stringify(q1)}`);
    R.check((await storedRev(p2)) > r1, '[tabs] the first tab did not save while it was visible');
    R.check(!(await staleShown(p1, 300)), '[tabs] the first tab stopped while the second tab only showed the question');
    await checkScreen(R, 'tab 2 question while tab 1 works');
    // a third tab also on the question: it stops (same-session 'continued in another tab') once the second tab resumes the session
    const p4 = watchPage(R, await R.ctx.newPage());
    await p4.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await p4.waitForSelector('#resumeAsk', { timeout: 10000 });
    R.page = p2;
    // 「이어서 하기」 in the second tab: it continues from the first tab's latest state (judgment 2, answered); the first tab stops
    await p2.click('#resumeBtn');
    await p2.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await sleep(400);
    const s2 = await S(p2);
    R.check(!s2.asking && s2.session_id === sess.sessionId && s2.itemId === list[1].id && s2.j && s2.j.a_agree === true,
      `[tabs] 이어서 하기 in tab 2: asking ${s2.asking} on ${s2.itemId} a_agree ${s2.j && s2.j.a_agree} (want ${list[1].id})`);
    R.check(await staleShown(p1, 8000), '[tabs] the first tab did not stop after 이어서 하기 in the second tab');
    const st1 = await p1.evaluate(() => ({ t: (document.querySelector('#main h1') || {}).textContent, b: (document.querySelector('[data-act="takeover"]') || {}).textContent }));
    R.check(st1.t === T('gc.stale.title') && st1.b === T('gc.stale.btn'), `[tabs] stale screen ${JSON.stringify(st1)}`);
    const st4 = await p4.waitForFunction((t) => { const h = document.querySelector('#staleCard h1'); return !!h && h.textContent === t; }, T('gc.stale.title'), { timeout: 8000 }).then(() => true, () => false);
    R.check(st4, '[tabs] a third tab on the question did not stop (continued in another tab) after 이어서 하기 in the second tab');
    await p4.close();
    R.page = p1;
    await checkScreen(R, 'tab 1 stale');
    // (d) 「이 탭에서 이어서 하기」 in the first tab: reloads without asking again (no toast); the second tab stops
    await p1.click('[data-act="takeover"]');
    await p1.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await sleep(600);
    const s1 = await S(p1);
    R.check(!s1.asking && !(await p1.$('#resumeAsk')) && s1.itemId === list[1].id && s1.j && s1.j.a_agree === true, `[tabs (d)] takeover: asking ${s1.asking} item ${s1.itemId} a_agree ${s1.j && s1.j.a_agree}`);
    R.check((await toastText(p1)) === '', `[tabs (d)] toast "${await toastText(p1)}"`);
    R.page = p2;
    R.check(await staleShown(p2, 8000), '[tabs (d)] the second tab did not stop after the takeover');
    // (f) ?restart=1 in a third tab: the session is cleared, the active tab stops
    const p3 = watchPage(R, await R.ctx.newPage());
    R.page = p3;
    await p3.goto(`${BASE}/gc/?preview=${SET}&restart=1&src=e2e`);
    await cardAskRestart(R, p3, 'tabs (f)');
    await p3.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(400);
    R.check((await toastText(p3)) === '' && (await lsGet(p3, 'gc:state:v2')) === null, `[tabs (f)] ?restart=1: toast "${await toastText(p3)}"`);
    R.page = p1;
    R.check(await staleShown(p1, 8000), '[tabs (f)] the active tab did not stop after ?restart=1 in another tab');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Short drives for the state runs: a session to its done screen without the screen checks (plan[key] or combination 1, agree on
// every judgment, the end items)
// ---------------------------------------------------------------------------------------------------------------------------
async function quickFinish(R, plan, label, o = {}) {   // o.beforeSubmit: called on the final screen before the end items
  const page = R.page;
  for (let n = 0; n < 200; n++) {
    const s = await S(page);
    if (s.screen === 'final') break;
    if (s.c) { await page.click(`[data-pick="${(plan && plan[s.order[s.u]]) || 1}"]`); await clickNext(R, `${label} pick ${s.u + 1}`); continue; }
    await agreeBoth(page);
    await clickNext(R, `${label} judgment ${s.k}`);
  }
  if (o.beforeSubmit) await o.beforeSubmit();
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(520);
  await page.click('#submitBtn');
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 8000 });
}
const doneNext = (page) => page.$$eval('[data-next-part]', els => els.map(b => b.getAttribute('data-next-part')));

// ---------------------------------------------------------------------------------------------------------------------------
// Back/forward cache (preview; its own browser with the cache on — Playwright turns it off by default): session X, then
// /gc/?restart=1 in the same tab and session Y, then Back → the cached X page stops ('이 기기에 저장된 검증이 바뀌었습니다') and does
// not write X over Y; 「지금 상태 열기」 opens Y without asking.
// ---------------------------------------------------------------------------------------------------------------------------
async function runBfcache() {
  const R = makeRun('bfcache');
  let bb = null;
  try { bb = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] }); }
  catch (e) { R.note(`full Chromium not available (${e.message.split('\n')[0]}); the headless shell has no back/forward cache`); bb = await chromium.launch({ ignoreDefaultArgs: ['--disable-back-forward-cache'] }); }
  const page = await newPage(bb, R, 'desktop');
  try {
    const sx = await startQuick(R, 'A', PLANS.four.A);
    await runChoice(R, sx, 0);
    const lx = akItems(sx.order[0], sx.choice[sx.order[0]].combo);
    await answerAgree(R, sx, 0, lx[0], 1, lx.length);
    await clickNext(R, 'bfcache X 1');
    await sleep(700);
    await page.evaluate(() => { window.__e2eDoc = 'X'; });
    // the same tab: ?restart=1 → a blank start screen (PI 「완전 초기화」) → session Y on Part A, one judgment
    await page.goto(`${BASE}/gc/?preview=${SET}&restart=1&src=e2e`);
    await cardAskRestart(R, page, 'bfcache ?restart=1');
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await checkBlankStart(R, 'bfcache ?restart=1');
    await fillStart(R, 'A');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const y0 = await S(page);
    R.check(y0.session_id !== sx.sessionId && y0.part === 'A', `[bfcache] session Y ${y0.session_id === sx.sessionId ? 'is X' : 'new'} Part ${y0.part}`);
    await page.click('[data-pick="2"]');
    await clickNext(R, 'bfcache Y pick');
    await agreeBoth(page);
    await clickNext(R, 'bfcache Y 1');
    await sleep(900);
    const y1 = await S(page);
    const yJ = await page.evaluate(() => Object.keys(window.__GC_APP__.state().judgments || {}).length);
    // Back → the X page
    await page.goBack({ waitUntil: 'commit' });
    await sleep(2500);
    const b = await page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('gc:state:v2') || 'null'), A = window.__GC_APP__, s = A && A.state();
      const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
      return { doc: window.__e2eDoc || null, stored: st && st.session_id, storedJ: st ? Object.keys(st.judgments || {}).length : 0, shown: s && s.session_id,
        card: !!document.getElementById('staleCard'), h1: tx('#staleCard h1'), btn: tx('#staleCard [data-act="takeover"]'), dock: document.getElementById('dock').innerHTML.trim() };
    });
    R.check(b.stored === y0.session_id && yJ >= 1 && b.storedJ === yJ, `[bfcache] stored after Back: ${b.stored === y0.session_id ? 'Y' : b.stored === sx.sessionId ? 'X' : b.stored} with ${b.storedJ} judgments (Y had ${yJ})`);
    if (b.doc === 'X') {
      R.check(b.shown === sx.sessionId && b.card && b.h1 === T('gc.stale.goneTitle') && b.btn === T('gc.stale.goneBtn') && !b.dock,
        `[bfcache] the cached X page: ${JSON.stringify({ shown: b.shown === sx.sessionId ? 'X' : b.shown, card: b.card, h1: b.h1, btn: b.btn })}`);
      await checkScreen(R, 'bfcache stopped');
      await shot(R, 'bfcache_stopped');
      await sleep(1200);   // the stopped page writes nothing (its timers keep running)
      R.check(JSON.parse((await lsGet(page, 'gc:state:v2')) || 'null').session_id === y0.session_id, '[bfcache] the stopped X page wrote X over Y');
      // 「지금 상태 열기」 → Y without the restart question (no toast)
      await page.click('#staleCard [data-act="takeover"]');
      await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
      await sleep(600);
      const s2 = await S(page);
      R.check(s2.session_id === y0.session_id && s2.stepIdx === y1.stepIdx && !(await page.$('#resumeAsk')), `[bfcache] 「지금 상태 열기」 opened ${s2.session_id === y0.session_id ? 'Y' : s2.session_id} at step ${s2.stepIdx} (expected ${y1.stepIdx})`);
      R.check((await toastText(page)) === '', `[bfcache] toast "${await toastText(page)}"`);
    } else {
      R.note('this browser did not restore the page from the back/forward cache: checked a fresh load instead');
      R.check(b.shown === y0.session_id && !!(await page.$('#resumeAsk')), `[bfcache] fresh load after Back shows ${b.shown === y0.session_id ? 'Y' : b.shown}`);
    }
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  await bb.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// 「처음부터 다시 하기」 in a continuation (preview): Part A done → Part B → restart → the start screen marks A done and preselects B
// (another name: every Part can be chosen; the same name again: A done); the new session is linked to A, ordinal 2; its done
// screen offers no other Part.
// ---------------------------------------------------------------------------------------------------------------------------
async function runContRestart(browser) {
  const R = makeRun('cont-restart');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    const sa = await startQuick(R, 'A', PLANS.small.A);
    await quickFinish(R, PLANS.small.A, 'cont A');
    R.check(JSON.stringify(await doneNext(page)) === '["B"]', `[cont-restart] Part A done screen offers ${JSON.stringify(await doneNext(page))}`);
    await page.click('[data-next-part="B"]');
    await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
    await page.waitForSelector('#evaluatorCard');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.part === 'B'; }, null, { timeout: 20000 });
    const b0 = await S(page);
    R.check(b0.linked === sa.sessionId && b0.session_ordinal === 2 && JSON.stringify(b0.done_parts) === '["A"]', `[cont-restart] continuation: linked ${b0.linked === sa.sessionId} ordinal ${b0.session_ordinal} done ${b0.done_parts}`);
    await page.click('[data-pick="1"]');
    await clickNext(R, 'cont B pick');
    await agreeBoth(page);
    await clickNext(R, 'cont B 1');
    await sleep(700);
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    const rec = (await rsGet(page, true)) || {}, pf = rec.pf || {};
    R.check(!(await rsGet(page, false)) && rec.of === '' && pf.part === 'B' && pf.cont && pf.cont.linked === sa.sessionId && JSON.stringify(pf.cont.done_parts) === '["A"]' && pf.cont.set_id === SET,
      `[cont-restart] ${RS_PREVIEW} ${JSON.stringify({ of: rec.of, part: pf.part, cont: pf.cont && { linked: pf.cont.linked === sa.sessionId, done: pf.cont.done_parts, set: pf.cont.set_id } })}`);
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await sleep(150);
    R.check((await page.$eval('#evName', e => e.value)) === 'E2E 검증자', '[cont-restart] name not prefilled');
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'cont-restart start' });
    await checkScreen(R, 'cont-restart start');
    await shot(R, 'cont_restart_start');
    // another name (another physician on this device): every Part can be chosen; the same name again: A done
    await page.fill('#evName', 'E2E 다른 검증자');
    await sleep(150);
    await checkPicker(R, { selected: 'B', done: [], label: 'cont-restart other name' });
    await page.fill('#evName', 'e2e  검증자');   // the same physician (spaces and case ignored, like the server's evaluator code)
    await sleep(150);
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'cont-restart same name' });
    await page.check('#evConsent');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const b1 = await S(page);
    R.check(b1.session_id !== b0.session_id && b1.part === 'B' && b1.linked === sa.sessionId && b1.session_ordinal === 2 && JSON.stringify(b1.done_parts) === '["A"]' && b1.preview,
      `[cont-restart] new session: Part ${b1.part} linked ${b1.linked === sa.sessionId} ordinal ${b1.session_ordinal} done ${b1.done_parts}`);
    R.check(!(await rsGet(page, true)), '[cont-restart] the restart record stayed after the session started');
    await quickFinish(R, null, 'cont B2');
    R.check(JSON.stringify(await doneNext(page)) === '[]', `[cont-restart] the done screen of the restarted Part B offers ${JSON.stringify(await doneNext(page))}`);
    const ob = await outboxOf(page);
    R.check(ob.length > 0 && ob.every(p => p.session_ordinal === 2 && p.linked_session_id === sa.sessionId), `[cont-restart] payloads: ordinal ${[...new Set(ob.map(p => p.session_ordinal))]} linked ${[...new Set(ob.map(p => p.linked_session_id === sa.sessionId))]}`);
    await checkScreen(R, 'cont-restart done');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// A REAL session opened on a preview link of another set (review finding LC-1; the web app stubbed, answering like backend v9):
// (a) a real ?test=1 v7 Part A session finished, then opened on /gc/?preview=v6: it is the new method — no 「검증 방식이 바뀌었습니다」,
//     the 'Part B 이어서 검증하기' offer; pressing it goes on on the REAL link (?test=1, no preview) with the continuation start
//     screen (consent inherited), and the Part B session is real, linked to A, ordinal 2; (b) a real ?test=1 v6 session finished by
//     the live code, opened on /gc/?preview=v7: D1's card; 「Part B 시작하기」 → the real link (?part=B&test=1), the REAL record
//     (ev, pf.changed), no preview record, the 'method changed' notice, name prefilled.
// ---------------------------------------------------------------------------------------------------------------------------
async function runLc1(browser) {
  const R = makeRun('lc1');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    await stubExec(R);
    // (a)
    await page.goto(`${BASE}/gc/?test=1&reset=1&part=A&src=e2e`);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const a0 = await S(page);
    R.check(!a0.preview && a0.is_test && a0.set_id === SET, `[lc1 (a)] a real test session of ${a0.set_id}: preview ${a0.preview}`);
    await quickFinish(R, PLANS.small.A, 'lc1 A');
    await page.goto(`${BASE}/gc/?preview=v6&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'done', null, { timeout: 15000 });
    await sleep(500);
    const d = await page.evaluate(() => ({ method: !!document.getElementById('methodCard'), next: Array.from(document.querySelectorAll('[data-next-part]')).map(b => b.getAttribute('data-next-part')),
      set: window.__GC_APP__.state().set_id, preview: !!window.__GC_APP__.state().preview }));
    R.check(!d.method && JSON.stringify(d.next) === '["B"]' && d.set === SET && !d.preview, `[lc1 (a)] the real v7 session on ?preview=v6: ${JSON.stringify(d)}`);
    await checkScreen(R, 'lc1 (a) done on preview=v6');
    await Promise.all([page.waitForURL(u => { const x = new URL(u); return x.pathname === '/gc/' && !x.searchParams.has('preview'); }, { timeout: 15000 }),
      page.click('[data-next-part="B"]')]);
    await page.waitForSelector('#evaluatorCard', { timeout: 15000 });
    await sleep(400);
    const loc = await page.evaluate(() => location.search);
    const dr = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null') || {};
    R.check(/test=1/.test(loc) && !/preview=/.test(loc) && dr.linked === a0.session_id && !dr.preview && !(await page.$('#evConsent')),
      `[lc1 (a)] the continuation on the real link: address ${loc}, draft linked ${dr.linked === a0.session_id} preview ${dr.preview}`);
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'lc1 (a) continuation' });
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const b0 = await S(page);
    R.check(!b0.preview && b0.is_test && b0.part === 'B' && b0.linked === a0.session_id && b0.session_ordinal === 2 && b0.consent && b0.consent.inherited === true,
      `[lc1 (a)] Part B: preview ${b0.preview} test ${b0.is_test} linked ${b0.linked === a0.session_id} ordinal ${b0.session_ordinal}`);
    await page.evaluate(() => localStorage.clear());
    // (b) a real v6 session (the live code) finished, then opened on ?preview=v7
    const l0 = await liveStart(R, 'test=1');
    await liveFinish(R, 'lc1 live A');
    await R.ctx.unroute(R.liveRoute);
    const v6 = await S(page);
    R.check(!v6.preview && v6.set_id === 'v6' && v6.screen === 'done' && v6.session_id === l0.session_id, `[lc1 (b)] a real v6 done session: ${v6.set_id} ${v6.screen} preview ${v6.preview}`);
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await checkMethodDone(R, 'lc1 (b) D1 on preview', 'v6');
    await Promise.all([page.waitForURL(u => { const x = new URL(u); return x.pathname === '/gc/' && x.searchParams.get('part') === 'B'; }, { timeout: 15000 }),
      page.click('#methodCard [data-method-part="B"]')]);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(400);
    const loc2 = await page.evaluate(() => location.search);
    const rr = (await rsGet(page, false)) || {}, rp = await rsGet(page, true);
    R.check(/test=1/.test(loc2) && !/preview=/.test(loc2) && rr.of === '' && rr.ev === v6.evaluator_id && rr.pf && rr.pf.changed === true && rr.pf.set_id === 'v6' && !rp,
      `[lc1 (b)] after D1: address ${loc2} real record ${JSON.stringify(rr)} preview record ${JSON.stringify(rp)}`);
    R.check(!!(await page.$('#changedNote')), '[lc1 (b)] the real start screen has no \'method changed\' notice');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    R.check((await page.$eval('#evName', e => e.value)) === 'E2E 검증자', '[lc1 (b)] the real start screen is not prefilled');
    await checkPicker(R, { selected: 'B', label: 'lc1 (b) start' });
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// A double tap on 「이어서 하기」 or on 'Part B 이어서 검증하기' (VR2; preview, iPhone 13): the first tap changes the screen, the
// second lands where the button was — for 450 ms it is ignored (no reference pop-up, no answer, no choice, no Part / field
// change); a tap there after the window acts as usual.
// ---------------------------------------------------------------------------------------------------------------------------
async function runGhostTap(browser) {
  const R = makeRun('ghost-tap');
  const page = await newPage(browser, R, 'iPhone 13');
  const snap = () => page.evaluate(() => {
    const s = window.__GC_APP__.state(), d = document.getElementById('refDlg');
    return { st: s ? JSON.stringify([s.screen, s.stepIdx, s.judgments, s.choices, s.picks]) : null, dlg: !!(d && !d.hidden),
      draft: localStorage.getItem('gc:draft:v2') };
  });
  // the first tap on `sel`; then the page is scrolled so that `target` (on the next screen) lies under the finger and tapped
  //   60 ms later (the second tap of a double tap) → ignored; tapped again after the 450-ms window → it acts
  const dbl = async (sel, target, label, alignY) => {
    await page.$eval(sel, e => e.scrollIntoView({ block: 'center' }));
    if (alignY) await page.$eval(sel, (e, y) => { const b = e.getBoundingClientRect(); window.scrollBy({ top: b.top + b.height / 2 - y, left: 0, behavior: 'instant' }); }, alignY);
    await sleep(200);
    const r = await page.$eval(sel, e => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, l: b.left, r: b.right, t: b.top, b: b.bottom }; });
    await page.mouse.click(r.x, r.y);
    await sleep(30);
    const p = await page.evaluate(([target, y]) => {
      const t = document.querySelector(target);
      if (!t) return null;
      const a = t.getBoundingClientRect();
      window.scrollBy({ top: a.top + a.height / 2 - y, left: 0, behavior: 'instant' });
      const b = t.getBoundingClientRect();
      return { x: b.left + Math.min(b.width / 2, 40), y: b.top + b.height / 2 };
    }, [target, r.y]);
    const inRect = !!p && p.x >= r.l - 12 && p.x <= r.r + 12 && p.y >= r.t - 12 && p.y <= r.b + 12;
    R.check(inRect, `[${label}] could not put ${target} under the first tap (${JSON.stringify({ p, r })})`);
    if (!inRect) return;
    const before = await snap();
    await page.mouse.click(p.x, p.y);
    await sleep(250);
    const after = await snap();
    R.check(after.st === before.st && after.dlg === before.dlg && after.draft === before.draft,
      `[${label}] the second tap on ${target} acted: ${JSON.stringify({ st: after.st === before.st, dlg: after.dlg, draft: after.draft === before.draft })}`);
    await sleep(450);
    await page.mouse.click(p.x, p.y);
    await sleep(400);
    const later = await snap();
    R.check(later.st !== after.st || later.dlg !== after.dlg, `[${label}] a tap on ${target} after the 450-ms window did nothing`);
  };
  try {
    const sess = await startQuick(R, 'A', PLANS.four.A);
    await runChoice(R, sess, 0);
    const list = sess.items.slice(0, sess.nBefore[1]);
    await answerAgree(R, sess, 0, list[0], 1, list.length);
    await clickNext(R, 'ghost 1');
    await sleep(700);
    // (1) 「이어서 하기」 tapped twice: the second tap would open judgment 2's first toggle (② 「감점 기준」 / 「인용 출처」, recorded as
    //   opened) or answer question 1 (VR2)
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    await sleep(300);
    await dbl('#resumeBtn', '#main .gc-ak-tgl, #gcQ1 [data-q1="1"]', 'ghost resume');
    const s1 = await S(page);
    R.check(s1 && s1.itemId === list[1].id && !s1.asking, `[ghost resume] resumed on ${s1 && s1.itemId}`);
    if (await page.evaluate(() => { const d = document.getElementById('refDlg'); return !!(d && !d.hidden); })) { await page.click('#refDlgClose'); await sleep(200); }
    // (2) 'Part B 이어서 검증하기' tapped twice: the second tap would start Part B at once (「검증 시작」)
    await agreeBoth(page);
    await clickNext(R, 'ghost 2');
    await quickFinish(R, PLANS.four.A, 'ghost A');
    await page.waitForSelector('[data-next-part="B"]');
    await sleep(300);
    // where 「검증 시작」 lies on the continuation start screen (it cannot be scrolled there): open it once, measure, put the done
    //   session back (preview: nothing was sent), then tap 'Part B 이어서 검증하기' at that height twice
    const doneRaw = await lsGet(page, 'gc:state:v2');
    await page.click('[data-next-part="B"]');
    await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
    await page.waitForSelector('#evaluatorCard');
    await sleep(400);
    const ty = await page.$eval('#startBtn', e => {   // its height on the screen when the page is scrolled to the end (or less, if visible earlier)
      window.scrollTo({ top: document.documentElement.scrollHeight, left: 0, behavior: 'instant' });
      const b = e.getBoundingClientRect();
      return b.top + b.height / 2;
    });
    await page.evaluate((raw) => { localStorage.setItem('gc:state:v2', raw); localStorage.removeItem('gc:draft:v2'); }, doneRaw);
    await page.reload();
    await page.waitForSelector('[data-next-part="B"]');
    await sleep(400);
    await dbl('[data-next-part="B"]', '#startBtn', 'ghost next part', ty);
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.part === 'B'; }, null, { timeout: 20000 });
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The landing card / ?restart=1 on a finished Part and on a next-Part draft (PI 2026-12-06: 「이어서 하기를 누르는 게 아니면 … 무조건 다
// 초기화되어서 새로 시작」 and, for a finished session, 「완전 초기화」; preview): (a) Part A done → ?restart=1 → the start screen
// without a question, no toast, BLANK (no name, profile, Part, no 'A 완료'), the preview record
// {of '', ev '', pf {name, blank}}; the same physician can take Part A again: the new session is unlinked (ordinal 1, no done Part,
// no restart_of, no patients seen before). (b) Part A done → 'Part B 이어서 검증하기' (the continuation start screen = the draft) →
// ?restart=1 → the draft removed, the same blank start screen; Part B started there is unlinked. (c) the banner's 「이어서 하기」
// (?resume=1) on a finished session keeps it. (d) a REAL session parked by a link to another Part (gc:parked:v2:*, the web app
// unreachable) → the real card → removed, its unsent answers (not the delivered one) in gc:state:v2:unsent, no 「이전 검증 이어서
// 하기」. (e) a REAL 'starting' that another window is starting right now → the card leaves it (the wait screen; finding W3).
// ---------------------------------------------------------------------------------------------------------------------------
async function runCardNew(browser) {
  const R = makeRun('card-new');
  const page = await newPage(browser, R, 'iPhone 13');
  const viaRestart = async (label) => {
    await page.goto(`${BASE}/gc/?preview=${SET}&restart=1&src=e2e`);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    const loc = await page.evaluate(() => location.search);
    R.check(!(await page.$('#resumeAsk')) && !/restart=/.test(loc) && !(await S(page)), `[${label}] the start screen without the question (address ${loc})`);
    R.check((await toastText(page)) === '', `[${label}] toast "${await toastText(page)}"`);
    R.check((await lsGet(page, 'gc:state:v2')) === null && (await lsGet(page, 'gc:draft:v2')) === null && !(await rsGet(page, false)),
      `[${label}] the session / draft not cleared, or a real restart record`);
    const rec = (await rsGet(page, true)) || {};
    R.check(rec.of === '' && rec.ev === '' && (rec.pf || {}).name === 'E2E 검증자' && blankRec(rec), `[${label}] record ${JSON.stringify(rec)}`);
    await checkBlankStart(R, label);
    await shot(R, `${label} blank start`);
  };
  const startPart = async (label, part) => {
    await fillStart(R, part);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s1 = await S(page);
    const pp = await page.evaluate(() => window.__GC_APP__.state().prev_patients || []);
    R.check(s1.part === part && !s1.linked && s1.session_ordinal === 1 && !(s1.done_parts || []).length && !(s1.entry && s1.entry.restart_of) &&
      s1.consent && s1.consent.inherited === false && !pp.length,
      `[${label}] new session: Part ${s1.part} linked ${s1.linked} ordinal ${s1.session_ordinal} done ${s1.done_parts} restart_of ${s1.entry && s1.entry.restart_of} ` +
      `consent ${JSON.stringify(s1.consent)} prev ${pp}`);
    R.check(!(await rsGet(page, true)), `[${label}] the restart record stayed after the session started`);
    return s1;
  };
  try {
    // (a) a finished Part A
    const sa = await startQuick(R, 'A', PLANS.small.A);
    await quickFinish(R, PLANS.small.A, 'card-new A');
    // (c) first: the banner's 「이어서 하기」 keeps a finished session
    await page.goto(`${BASE}/gc/?preview=${SET}&resume=1&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await sleep(400);
    const kept = await S(page);
    R.check(kept && kept.screen === 'done' && kept.session_id === sa.sessionId && JSON.stringify(await doneNext(page)) === '["B"]',
      `[card-new (c)] ?resume=1 on a finished session: ${kept && kept.screen} ${kept && kept.session_id === sa.sessionId}`);
    await viaRestart('card-new (a)');
    const a2 = await startPart('card-new (a)', 'A');   // the same physician may take Part A again (PI accepted)
    R.check(a2.session_id !== sa.sessionId, '[card-new (a)] the new Part A session reuses the old id');
    await quickFinish(R, null, 'card-new A again');
    R.check(JSON.stringify(await doneNext(page)) === '["B"]', `[card-new (a)] the done screen of the new Part A offers ${JSON.stringify(await doneNext(page))}`);
    const ob = await outboxOf(page);
    R.check(ob.length > 0 && ob.every(p => p.session_ordinal === 1 && !p.linked_session_id && !(p.entry && p.entry.restart_of)),
      `[card-new (a)] payloads: ordinal ${[...new Set(ob.map(p => p.session_ordinal))]} linked ${[...new Set(ob.map(p => p.linked_session_id))]}`);
    // (b) a next-Part draft: 'Part B 이어서 검증하기' → ?restart=1
    await page.click('[data-next-part="B"]');
    await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
    await page.waitForSelector('#evaluatorCard');
    R.check(!!(await lsGet(page, 'gc:draft:v2')) && (await lsGet(page, 'gc:state:v2')) === null && !(await page.$('#evConsent')), '[card-new (b)] the continuation start screen (draft)');
    await viaRestart('card-new (b)');
    await startPart('card-new (b)', 'B');
    // (d) a REAL session of an old method parked by a link to another Part: the real card clears it, its unsent answers kept
    const isExec = (u) => /\/gc-exec$/.test(u.pathname);
    R.allowSend = true;
    R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
    await R.ctx.route(isExec, route => route.abort());
    const pk = 'gc:parked:v2:11111111-2222-4333-8444-5555555555aa';
    const parked = { v: 2, session_id: '11111111-2222-4333-8444-5555555555aa', set_id: 'v6', part: 'A', screen: 'eval', created_at: new Date().toISOString(),
      outbox: [{ msg_id: 'e2e-parked-unsent', action: 'gc_progress' }, { msg_id: 'e2e-parked-sent', action: 'gc_progress' }], sent_ids: ['e2e-parked-sent'] };
    await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, JSON.stringify(v)); }, [pk, parked]);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    R.check(!!(await page.$('#parkedCard')), '[card-new (d)] plain /gc/ shows the parked session (before the card)');
    await page.goto(`${BASE}/gc/?test=1&restart=1&src=e2e`);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    const q = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check((await lsGet(page, pk)) === null && !(await page.$('#parkedCard')) && q.map(x => x.msg_id).join() === 'e2e-parked-unsent',
      `[card-new (d)] parked session removed ${(await lsGet(page, pk)) === null}, queue ${q.map(x => x.msg_id)}`);
    R.check((await toastText(page)) === '', `[card-new (d)] toast "${await toastText(page)}"`);
    await checkBlankStart(R, 'card-new (d)');
    // (e) a REAL next-Part start another window is making right now (that window then closed — e.g. a slow start, the KakaoTalk
    //     window closed, the card tapped in a new window): while it is young the card leaves it (the wait screen; nothing settled or
    //     removed, the parked session and the record untouched); when the wait reloads the page, it clears everything as the card
    //     would (review of caac2d8): the stopped start's unsent answer and the parked session's go to the queue, the record is
    //     blanked (its own time kept), no toast, a BLANK start screen — no 'Part B 이어서' screen, no parked card
    const now = Date.now();
    const young = { v: 2, session_id: '11111111-2222-4333-8444-5555555555bb', set_id: SET, part: 'B', screen: 'starting',
      started_at: new Date(now - 14000).toISOString(), created_at: new Date(now - 60000).toISOString(),
      linked_session_id: '11111111-2222-4333-8444-5555555555cc', done_parts: ['A'], prev_patients: [], prev_outs: [],
      outbox: [{ msg_id: 'e2e-start-unsent', action: 'gc_progress' }], evaluator: { name: 'E2E 다른 창', fields: {} }, evaluator_id: 'e2e-ev-other' };
    const rec0 = { of: '', ev: 'e2e-ev-other', pf: { name: 'E2E 다른 창', fields: {}, part: 'B', set_id: SET }, at: now - 3600000 };
    await page.evaluate(([v, k, pv, rk, rv]) => { localStorage.clear(); localStorage.setItem('gc:state:v2', JSON.stringify(v)); localStorage.setItem(k, JSON.stringify(pv));
      localStorage.setItem(rk, JSON.stringify(rv)); }, [young, pk, parked, RS_REAL, rec0]);
    const raw0 = await lsGet(page, 'gc:state:v2'), rraw0 = await lsGet(page, RS_REAL);
    await page.goto(`${BASE}/gc/?test=1&restart=1&src=e2e`);
    await page.waitForSelector('#waitStartCard', { timeout: 15000 });
    await sleep(500);
    const wait = await page.$eval('#waitStartCard', e => e.textContent);
    R.check((await lsGet(page, 'gc:state:v2')) === raw0 && wait.indexOf(T('gc.waitStart.title')) >= 0 && (await lsGet(page, pk)) !== null &&
      (await lsGet(page, RS_REAL)) === rraw0 && (await ssGet(page, 'gc:restart_once')) === null,
      `[card-new (e)] a start in another window: kept ${(await lsGet(page, 'gc:state:v2')) === raw0}, parked ${(await lsGet(page, pk)) !== null}, record ${(await lsGet(page, RS_REAL)) === rraw0}, screen "${wait.slice(0, 80)}"`);
    // the wait ends (≈ 6 s: the start is 20 s old) → the page reloads and clears as the card
    await page.waitForSelector('#eligCard', { timeout: 20000 });
    await sleep(500);
    const e2 = await page.evaluate(([k, rk]) => ({ st: localStorage.getItem('gc:state:v2'), dr: localStorage.getItem('gc:draft:v2'), parked: localStorage.getItem(k),
      q: JSON.parse(localStorage.getItem('gc:state:v2:unsent') || '[]').map(x => x.msg_id).sort().join(), rec: JSON.parse(localStorage.getItem(rk) || 'null'),
      once: sessionStorage.getItem('gc:restart_once'), parkedCard: !!document.getElementById('parkedCard') }), [pk, RS_REAL]);
    R.check(e2.st === null && e2.dr === null && e2.parked === null && !e2.parkedCard && e2.q === 'e2e-parked-unsent,e2e-start-unsent' && e2.once === null,
      `[card-new (e) after the wait] cleared: ${JSON.stringify({ st: e2.st, dr: e2.dr, parked: e2.parked, q: e2.q, once: e2.once })}`);
    // (the stopped start is retired as a next-Part draft: noteFresh writes a new record — its time is new — and the card blanks it)
    R.check(e2.rec && blankRec(e2.rec) && e2.rec.of === '' && e2.rec.ev === 'e2e-ev-other' && e2.rec.pf.name === 'E2E 다른 창' && e2.rec.at > rec0.at,
      `[card-new (e) after the wait] record ${JSON.stringify(e2.rec)}`);
    R.check((await toastText(page)) === '', `[card-new (e) after the wait] toast "${await toastText(page)}"`);
    await checkBlankStart(R, 'card-new (e) after the wait');
    await shot(R, 'card-new_e_after_wait');
    // (f) the other window FINISHES its start while the card waits: the page reloads and clears that session as the card clears a
    //     session in progress (restart_of = it; the other window stops), a blank start screen
    const young2 = { v: 2, session_id: '11111111-2222-4333-8444-5555555555dd', set_id: SET, part: 'A', screen: 'starting',
      started_at: new Date().toISOString(), created_at: new Date().toISOString(), linked_session_id: null, outbox: [],
      evaluator: { name: 'E2E 검증자', fields: {} }, evaluator_id: 'e2e-ev-f' };
    await page.evaluate(([v]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('gc:state:v2', JSON.stringify(v)); }, [young2]);
    await page.goto(`${BASE}/gc/?test=1&restart=1&src=e2e`);
    await page.waitForSelector('#waitStartCard', { timeout: 15000 });
    await sleep(400);
    const p2 = watchPage(R, await R.ctx.newPage());
    await p2.goto(`${BASE}/robots.txt`);
    await p2.evaluate(([v]) => { localStorage.setItem('gc:state:v2', JSON.stringify(Object.assign({}, v, { screen: 'eval', rev: 1, started_at: v.started_at }))); }, [young2]);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    const f = await page.evaluate((rk) => ({ st: localStorage.getItem('gc:state:v2'), rec: JSON.parse(localStorage.getItem(rk) || 'null') }), RS_REAL);
    R.check(f.st === null && f.rec && blankRec(f.rec) && f.rec.of === young2.session_id && f.rec.ev === 'e2e-ev-f',
      `[card-new (f)] the finished start cleared as a session in progress: ${JSON.stringify(f)}`);
    R.check((await toastText(page)) === '', `[card-new (f)] toast "${await toastText(page)}"`);
    await checkBlankStart(R, 'card-new (f)');
    await p2.close();
    // (g) nothing to clear, only an earlier record (e.g. of 「처음부터 다시 하기」): the card blanks it but keeps its time, so a card
    //     click never extends the 7-day limit of an old record (review nit); no toast
    const rec1 = { of: 'e2e-old-session', ev: 'e2e-ev-g', pf: { name: 'E2E 검증자', fields: { years: 'x' }, part: 'B', set_id: SET }, at: Date.now() - 6 * 86400000 };
    await page.evaluate(([rk, rv]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem(rk, JSON.stringify(rv)); }, [RS_REAL, rec1]);
    await page.goto(`${BASE}/gc/?test=1&restart=1&src=e2e`);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    const g = JSON.parse((await lsGet(page, RS_REAL)) || 'null');
    R.check(g && blankRec(g) && g.of === rec1.of && g.ev === rec1.ev && g.at === rec1.at && (await toastText(page)) === '',
      `[card-new (g)] record only: ${JSON.stringify(g)} toast "${await toastText(page)}"`);
    await checkBlankStart(R, 'card-new (g)');
    await page.evaluate(() => localStorage.clear());
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Preview links and a real session's restart (the web app stubbed for the real test session): ?preview=v7&restart=1 keeps the
// real session (the restart question about it); 「처음부터 다시 하기」 there drops it, but the preview start screen is not prefilled
// with it and a preview session started there leaves its restart info for the next real session, which then has restart_of and
// the same evaluator id.
// ---------------------------------------------------------------------------------------------------------------------------
async function runPreviewGuard(browser) {
  const R = makeRun('preview-guard');
  R.allowSend = true;
  const page = await newPage(browser, R, 'desktop');
  try {
    await R.ctx.route(u => /\/gc-exec$/.test(u.pathname), route => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, seq_index: 0, backend: BACKEND_V9 }) }));
    await page.goto(`${BASE}/gc/?test=1&reset=1&part=A&src=e2e`);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const r0 = await S(page);
    R.check(!r0.preview && r0.is_test, `[guard] real test session: preview ${r0.preview}`);
    await page.click('[data-pick="1"]');
    await clickNext(R, 'guard pick');
    await agreeBoth(page);
    await clickNext(R, 'guard 1');
    await sleep(700);
    // (1) ?preview=v7&restart=1: the real session is not dropped — the restart question about it
    await page.goto(`${BASE}/gc/?preview=${SET}&restart=1&src=e2e`);
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    await sleep(400);
    const g1 = await page.evaluate((kr) => ({ st: JSON.parse(localStorage.getItem('gc:state:v2') || 'null'), of: localStorage.getItem(kr),
      toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }), RS_REAL);
    R.check(g1.st && g1.st.session_id === r0.session_id && !g1.st.preview && !g1.of && g1.toast === '',
      `[guard (1)] ?preview=&restart=1 on a real session: stored ${g1.st && g1.st.session_id === r0.session_id} restart_of ${g1.of} toast "${g1.toast}"`);
    // (2) 「처음부터 다시 하기」 on the preview link: the real session is dropped; the preview start screen is not prefilled with it
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    // the dropped session was a real one: its record is the real kind (gc:restart:v2), the preview page neither reads nor writes it
    const g2 = await page.evaluate(([kr, kp]) => { const r = JSON.parse(localStorage.getItem(kr) || 'null') || {}; return { st: localStorage.getItem('gc:state:v2'), of: r.of, ev: r.ev,
      pf: r.pf || null, prev: localStorage.getItem(kp), banner: document.getElementById('testBanner').hidden ? '' : document.getElementById('testBanner').textContent }; }, [RS_REAL, RS_PREVIEW]);
    R.check(g2.st === null && g2.of === r0.session_id && g2.ev === r0.evaluator_id && g2.pf && g2.pf.name === 'E2E 검증자' && g2.prev === null && g2.banner === T('gc.banner.preview'),
      `[guard (2)] after the restart: ${JSON.stringify({ st: g2.st, of: g2.of === r0.session_id, ev: g2.ev === r0.evaluator_id, pf: !!g2.pf, preview: g2.prev, banner: g2.banner })}`);
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    R.check((await page.$eval('#evName', e => e.value)) === '', '[guard (2)] the preview start screen is prefilled with the real session');
    await page.fill('#evName', 'E2E 미리 보기');
    const fields = await page.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
    for (const [i, f] of fields.entries()) await page.click(`#profileFields .seg[data-field="${f}"] button >> nth=${i % 3}`);
    await page.click('.part-card[data-part="B"]');
    await page.check('#evConsent');
    const np = R.posts.length;
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const p0 = await S(page);
    R.check(p0.preview && !(p0.entry || {}).restart_of && p0.evaluator_id !== r0.evaluator_id, `[guard (2)] preview session: restart_of ${(p0.entry || {}).restart_of} evaluator ${p0.evaluator_id === r0.evaluator_id ? 'the real one' : 'new'}`);
    R.check(((await rsGet(page, false)) || {}).of === r0.session_id, '[guard (2)] the preview session used up the real session\'s restart info');
    await page.click('[data-pick="1"]');
    await clickNext(R, 'guard preview pick');
    await sleep(500);
    R.check(!R.posts.slice(np).length, `[guard (2)] the preview session sent ${R.posts.slice(np).map(p => p.action)}`);
    // (3) a real link: the preview session is set aside; the start screen is prefilled from the real session; the next real session
    //     has restart_of = the dropped real session and the same evaluator id
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    R.check((await page.$eval('#evName', e => e.value)) === 'E2E 검증자', '[guard (3)] the real start screen is not prefilled');
    await checkPicker(R, { selected: 'A', label: 'guard (3) prefilled Part' });
    await page.check('#evConsent');
    const np3 = R.posts.length;
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const r1 = await S(page);
    const pst = JSON.parse((await lsGet(page, 'gc:preview:state:v2')) || 'null');
    R.check(!r1.preview && (r1.entry || {}).restart_of === r0.session_id && r1.evaluator_id === r0.evaluator_id, `[guard (3)] real session: restart_of ${(r1.entry || {}).restart_of === r0.session_id} evaluator ${r1.evaluator_id === r0.evaluator_id}`);
    const st3 = R.posts.slice(np3).find(p => p.action === 'gc_start');
    R.check(st3 && st3.entry && st3.entry.restart_of === r0.session_id, `[guard (3)] gc_start entry ${st3 && JSON.stringify(st3.entry)}`);
    R.check(pst && pst.session_id === p0.session_id, `[guard (3)] the preview session is not set aside in gc:preview:state:v2`);
    R.check(!(await rsGet(page, false)), '[guard (3)] the restart record stayed after the real session started');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// A session of the live site (set v6, site gc-v6.1)
// ---------------------------------------------------------------------------------------------------------------------------
async function liveStart(R, q) {   // the live code: start Part A, answer judgments 1–2 (agree / agree), stop on judgment 3
  const page = R.page, L = liveFiles();
  R.liveRoute = await useLive(R.ctx);
  await page.goto(`${BASE}/gc/?${q}&reset=1&part=A&src=e2e`);
  await page.waitForSelector('#eligCard');
  const v = await page.evaluate(() => window.__GC_APP__.version);
  R.check(v === L.ver && /gc-v6/.test(v), `[live] the page runs ${v} (expected ${L.ver})`);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await fillProfile(R);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; }, null, { timeout: 20000 });
  const s0 = await S(page);
  R.check(s0.set_id === 'v6' && s0.gcSet === 'v6' && s0.part === 'A', `[live] session set ${s0.set_id} Part ${s0.part}`);
  await clickNext(R, 'live group 1');
  for (let k = 1; k <= 2; k++) {
    await page.click('#gcQ1 [data-q1="1"]');
    await page.waitForSelector('#gcQ2 [data-q2="1"]');
    await page.click('#gcQ2 [data-q2="1"]');
    await clickNext(R, `live ${k}`);
  }
  await sleep(700);
  const s = await S(page);
  R.check(s.k === 3 && s.i >= 0, `[live] on judgment ${s.k}`);
  return s;
}
const v6Line = (done) => new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${D6.gc.parts.find(p => p.id === 'A').label.ko} · 판정 ${done}/36 완료$`);
async function v6Resumed(R, s0, label) {
  const page = R.page, s = await S(page);
  R.check(s.session_id === s0.session_id && s.set_id === 'v6' && s.gcSet === 'v6' && s.itemId === s0.itemId && s.g === 1, `[${label}] resumed ${s.session_id === s0.session_id} set ${s.set_id}/${s.gcSet} on ${s.itemId} group ${s.g}`);
  const top = await page.$eval('#topbarProgress', e => e.textContent);
  R.check(top === T('gc.top.grp', { g: 1, n: 3 }) + ' · ' + T('gc.top.item', { k: 3, total: 36 }), `[${label}] top bar "${top}"`);
  const done = await page.evaluate(() => { const st = window.__GC_APP__.state(); return Object.values(st.judgments).filter(j => j.r_agree === true && j.a_agree === true).length; });
  R.check(done === 2, `[${label}] ${done} answered judgments kept`);
  await checkScreen(R, label);
  await shot(R, label);
}
async function v6AnswerOne(R, label) {
  const page = R.page;
  await page.click('#gcQ1 [data-q1="1"]');
  await page.waitForSelector('#gcQ2 [data-q2="1"]');
  await page.click('#gcQ2 [data-q2="1"]');
  await clickNext(R, label);
  const s = await S(page);
  R.check(s.k === 4 && s.set_id === 'v6', `[${label}] on judgment ${s.k} of set ${s.set_id}`);
}
async function restartToV7(R, q, label) {   // reload → 「처음부터 다시 하기」 → (reload) → the v7 start screen, prefilled
  const page = R.page;
  await page.reload();
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  const nd = R.dialogs.length;
  await page.click('#restartBtn');
  await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v7' && document.getElementById('eligCard'), null, { timeout: 20000 });
  R.check(R.dialogs.length === nd + 1 && R.dialogs[nd].msg.startsWith(T('gc.confirm.restart')), `[${label}] confirm ${JSON.stringify(R.dialogs.slice(nd))}`);
  R.check((await lsGet(page, 'gc:state:v2')) === null, `[${label}] gc:state:v2 kept`);
  // a session of the previous method was dropped: the start screen of the new method says so (prefilled; eligibility + consent again)
  const cn = await page.$eval('#changedNote', e => e.textContent).catch(() => null);
  R.check(cn === T('gc.intro.changed'), `[${label}] 'method changed' notice on the v7 start screen: ${JSON.stringify(cn)}`);
  const rec = (await rsGet(page, /preview=/.test(q))) || {};
  R.check(rec.pf && rec.pf.set_id === 'v6' && rec.pf.part === 'A', `[${label}] restart record ${JSON.stringify({ of: !!rec.of, pf: rec.pf && { set: rec.pf.set_id, part: rec.pf.part } })}`);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  const name = await page.$eval('#evName', e => e.value);
  R.check(name === 'E2E 검증자', `[${label}] name "${name}"`);
  await checkPicker(R, { selected: 'A', label: label + ' v7 start' });
  await checkScreen(R, label + ' v7 start');
  await page.check('#evConsent');
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  const s = await S(page);
  R.check(s.set_id === SET && s.c && s.part === 'A', `[${label}] new session set ${s.set_id} choice ${s.c}`);
  return s;
}

async function runLiveV6(browser) {
  const R = makeRun('live-v6');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveStart(R, 'preview=v6');
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state && window.__GC_APP__.asking, null, { timeout: 15000 });
    R.check((await page.evaluate(() => window.__GC_APP__.version)) === GC_CONFIG.APP_VERSION, '[live-v6] the working tree is not served');
    await passResumeAsk(R, 'live-v6', { where: T('gc.resume.at.item', { n: 3 }), line: v6Line(2), changed: true });
    await v6Resumed(R, s0, 'live-v6 resumed');
    await v6AnswerOne(R, 'live-v6 judgment 3');
    const s = await restartToV7(R, `preview=${SET}`, 'live-v6 restart');
    R.check(s.preview && !(s.entry || {}).restart_of, `[live-v6] preview session with restart_of ${(s.entry || {}).restart_of}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// (d) a parked session of an archived set: 'unpark' resumes it without asking. The GC web app is stubbed (backend v9 answers).
async function runUnpark(browser) {
  const R = makeRun('unpark');
  R.allowSend = true;
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    await R.ctx.route(u => /\/gc-exec$/.test(u.pathname), route => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, seq_index: 0, backend: BACKEND_V9 }) }));
    const s0 = await liveStart(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?test=1&part=B&src=e2e`);
    await page.waitForSelector('#parkedCard', { timeout: 15000 });
    const p = await page.evaluate(() => ({ key: document.querySelector('#parkedCard [data-act="unpark"]').getAttribute('data-key'),
      bt: document.querySelector('#parkedCard [data-act="unpark"]').textContent, raw: localStorage.getItem('gc:state:v2'), asking: window.__GC_APP__.asking(),
      parked_of: (window.__GC_APP__.state() || {}).entry }));
    R.check(p.key === 'gc:parked:v2:' + s0.session_id && p.bt === T('gc.parked.btn') && p.raw === null && !p.asking, `[unpark] parked card ${JSON.stringify(p)}`);
    // finding EF8: the parked session of the previous method is named '예전 방식 Part A' (not 'Part A', which is also a Part of this set)
    const ptxt = await page.$eval('#parkedCard p', e => e.textContent);
    const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const want = T('gc.parked.text', { what: T('gc.parked.what', { x: T('gc.parked.started', { when: T('gc.parked.date', { m: '@M', d: '@D' }) }) + ' · ' + T('gc.parked.oldPart', { p: 'A' }) }) });
    R.check(new RegExp('^' + reEsc(want).replace('@M', '\\d{1,2}').replace('@D', '\\d{1,2}') + '$').test(ptxt), `[unpark] parked text "${ptxt}" (expected "${want}")`);
    await checkScreen(R, 'unpark start');
    await shot(R, 'unpark_parked');
    await page.click('#parkedCard [data-act="unpark"]');
    await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v6' && window.__GC_APP__.state(), null, { timeout: 20000 });
    await sleep(600);
    const s = await S(page);
    R.check(!s.asking && !(await page.$('#resumeAsk')), `[unpark] the restart question after 'unpark'`);
    R.check((await toastText(page)) === '', `[unpark] toast "${await toastText(page)}"`);
    await v6Resumed(R, s0, 'unpark resumed');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The GC web app stubbed for real (?test=1) sessions of a preview-mode run (answers like backend v9): R.execFail = every request
// fails (offline); R.holdStart = the order request (gc_start) never gets an answer; R.delivered[msg_id] = the POSTs answered
// ---------------------------------------------------------------------------------------------------------------------------
async function stubExec(R) {
  R.allowSend = true; R.delivered = {}; R.execFail = false; R.holdStart = false;
  R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
  await R.ctx.route(u => /\/gc-exec$/.test(u.pathname), async route => {
    let body = {};
    try { body = JSON.parse(route.request().postData() || '{}'); } catch (_) {}
    if (R.execFail) { await route.abort().catch(() => {}); return; }
    if (R.holdStart && body.action === 'gc_start') { await sleep(30000); await route.abort().catch(() => {}); return; }
    if (body.msg_id) R.delivered[body.msg_id] = (R.delivered[body.msg_id] || 0) + 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, seq_index: 0, backend: BACKEND_V9 }) }).catch(() => {});
  });
}
// unsent answers as the confirm counts them (gc.js unsentAnswers: one per judgment, plus the finish payload)
const unsentN = (box) => new Set(box.filter(p => p.action === 'gc_judgment' || p.action === 'gc_finish')
  .map(p => (p.action === 'gc_finish' ? 'finish' : 'j:' + ((p.judgment && (p.judgment.item_id || p.judgment.base_id)) || p.msg_id)))).size;
async function waitQueueEmpty(page) {
  await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 15000 }).catch(() => {});
  return (await lsGet(page, 'gc:state:v2:unsent')) === null;
}

// the live code: its session from the current step to the done screen (every intro [다음], every judgment agree / agree, the end
// items, 제출); o.failAtFinal = the web app fails from the final screen on, so the finish payload stays in the outbox
async function liveFinish(R, label, o = {}) {
  const page = R.page;
  for (let n = 0; n < 300; n++) {
    const s = await S(page);
    if (s.screen === 'final') break;
    if (!(s.i >= 0)) { await clickNext(R, `${label} intro ${n}`); continue; }
    await page.click('#gcQ1 [data-q1="1"]');
    await page.waitForSelector('#gcQ2 [data-q2="1"]');
    await page.click('#gcQ2 [data-q2="1"]');
    await clickNext(R, `${label} judgment ${s.k}`);
  }
  if (o.failAtFinal) {
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    R.execFail = true;
  }
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(520);
  await page.click('#submitBtn');
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 8000 });
  await sleep(800);
}

// decision D1: the done screen of a finished session of another set (the page's set = the active set, or the preview set) offers the
// page set's Parts as a new evaluation (label + time), never a continuation into the old set's Parts
async function checkMethodDone(R, label, setId) {
  const page = R.page;
  await page.waitForSelector('#methodCard', { timeout: 15000 });
  const d = await page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    const s = window.__GC_APP__.state();
    return { screen: s && s.screen, set: s && s.set_id, asking: window.__GC_APP__.asking(), h2: tx('#methodCard h2'), help: tx('#methodCard p'),
      btns: Array.from(document.querySelectorAll('#methodCard [data-method-part]')).map(b => [b.getAttribute('data-method-part'), b.textContent]),
      next: document.querySelectorAll('[data-next-part]').length, newBtn: !!document.getElementById('newBtn') };
  });
  R.check(d.screen === 'done' && d.set === setId && !d.asking, `[${label}] screen ${d.screen} set ${d.set} asking ${d.asking}`);
  R.check(d.h2 === T('gc.done.changedTitle') && d.help === T('gc.done.changedHelp'), `[${label}] method card "${d.h2}" / "${d.help}"`);
  const want = PARTS.map(p => [p.id, T('gc.done.changedBtn', { part: p.label.ko }) + ' ' + minText(p)]);
  R.check(JSON.stringify(d.btns) === JSON.stringify(want), `[${label}] buttons ${JSON.stringify(d.btns)} (expected ${JSON.stringify(want)})`);
  R.check(d.next === 0 && d.newBtn, `[${label}] ${d.next} continuation buttons into the old set's Parts, 「새 검증 시작」 ${d.newBtn}`);
  await checkScreen(R, label);
  await shot(R, label, true);
}
// decisions D1 / D6: the active set's start screen with the 'method changed' notice; the name and profile prefilled, eligibility and
// consent asked again, the Part of the link (o.part, '' = none) preselected; nothing of the old session or draft left
async function checkNewMethodStart(R, label, o) {
  const page = R.page;
  await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v7' && document.getElementById('eligCard'), null, { timeout: 20000 });
  await sleep(300);
  const a = await page.evaluate(() => ({ note: (document.getElementById('changedNote') || {}).textContent || null, state: localStorage.getItem('gc:state:v2'),
    draft: localStorage.getItem('gc:draft:v2'), s: !!window.__GC_APP__.state() }));
  R.check(a.note === T('gc.intro.changed'), `[${label}] 'method changed' notice ${JSON.stringify(a.note)}`);
  R.check(!a.s && a.state === null && a.draft === null, `[${label}] session ${a.s} gc:state:v2 ${a.state ? 'kept' : 'gone'} gc:draft:v2 ${a.draft ? 'kept' : 'gone'}`);
  await checkScreen(R, label + ' start');
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  const pre = await page.evaluate(() => ({ name: document.getElementById('evName').value,
    fields: Array.from(document.querySelectorAll('#profileFields .seg[data-field]')).map(x => (x.querySelector('[aria-checked="true"]') || {}).textContent || ''),
    consent: document.getElementById('evConsent') ? document.getElementById('evConsent').checked : null, linked: !!document.querySelector('.pc-done') }));
  R.check(pre.name === 'E2E 검증자' && pre.fields.length > 0 && pre.fields.every(Boolean) && pre.consent === false && !pre.linked, `[${label}] prefilled ${JSON.stringify(pre)}`);
  await checkPicker(R, { selected: o.part, label: label + ' Part' });
  await shot(R, label + ' start', true);
}
async function startPrefilled(R) {   // consent → 시작; the session and the payloads sent meanwhile
  const page = R.page;
  await page.check('#evConsent');
  const np = R.posts.length;
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  await sleep(400);
  return { s: await S(page), posts: R.posts.slice(np) };
}
const unlinkedNew = (s) => !s.linked && s.session_ordinal === 1 && !(s.done_parts || []).length && !(s.entry || {}).restart_of;

// ---------------------------------------------------------------------------------------------------------------------------
// Decision D1 on finished sessions of the live site (set v6, the GC web app stubbed): (1) a preview session opened with
// /gc/?preview=v7, (2) a ?test=1 session whose finish payload was not sent, opened with /gc/?test=1 — the done screen offers the
// v7 Parts as a new evaluation; the chosen Part's link opens the prefilled v7 start screen; the new session keeps the evaluator id
// (same name), has no restart_of and is not linked; the unsent answers go to the queue and are delivered once. (3) Decision D7:
// 「새 검증 시작」 on a v7 done screen with unsent answers names them in the confirm, keeps them (queue) and sends them once.
// ---------------------------------------------------------------------------------------------------------------------------
async function runLiveDone(browser) {
  const R = makeRun('live-done');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    await stubExec(R);
    // (1) preview
    const p0 = await liveStart(R, 'preview=v6');
    await liveFinish(R, 'live preview A');
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await checkMethodDone(R, 'D1 preview done', 'v6');
    await page.click('#methodCard [data-method-part="B"]');
    await page.waitForURL(u => new URL(u).searchParams.get('part') === 'B', { timeout: 15000 });
    const q1 = new URL(page.url()).searchParams;
    R.check(q1.get('preview') === SET && q1.get('src') === 'e2e', `[D1 preview] address ${page.url()}`);
    const rec1 = (await rsGet(page, true)) || {};
    R.check(rec1.of === '' && rec1.pf && rec1.pf.changed === true && rec1.pf.set_id === 'v6' && rec1.pf.part === 'B' && !(await rsGet(page, false)),
      `[D1 preview] ${RS_PREVIEW} ${JSON.stringify({ of: rec1.of, pf: rec1.pf && { changed: rec1.pf.changed, set: rec1.pf.set_id, part: rec1.pf.part } })}`);
    await checkNewMethodStart(R, 'D1 preview', { part: 'B' });
    const st1 = await startPrefilled(R);
    R.check(st1.s.preview && st1.s.set_id === SET && st1.s.part === 'B' && unlinkedNew(st1.s),
      `[D1 preview] new session ${JSON.stringify({ preview: st1.s.preview, set: st1.s.set_id, part: st1.s.part, linked: st1.s.linked, ordinal: st1.s.session_ordinal, done: st1.s.done_parts })}`);
    R.check(!(await rsGet(page, true)), '[D1 preview] the record stayed after the session started');
    const sentP = R.posts.filter(p => p.session_id === p0.session_id || p.session_id === st1.s.session_id);
    R.check(!sentP.length, `[D1 preview] the preview sessions sent ${sentP.map(p => p.action)}`);
    // (2) real (?test=1): the finish payload of the live session was not sent
    const r0 = await liveStart(R, 'test=1');
    await liveFinish(R, 'live test A', { failAtFinal: true });
    await R.ctx.unroute(R.liveRoute);
    const ob = await outboxOf(page);
    R.check(ob.some(p => p.action === 'gc_finish'), `[D1] live outbox ${ob.map(p => p.action)}`);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state(), null, { timeout: 15000 });
    await checkMethodDone(R, 'D1 done', 'v6');
    await page.click('#methodCard [data-method-part="A"]');
    await page.waitForURL(u => new URL(u).searchParams.get('part') === 'A', { timeout: 15000 });
    const un = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check(ob.every(p => un.some(x => x.msg_id === p.msg_id)), `[D1] unsent answers in gc:state:v2:unsent: ${un.length} (outbox ${ob.length})`);
    const rec2 = (await rsGet(page, false)) || {};
    R.check(rec2.of === '' && rec2.ev === r0.evaluator_id && rec2.pf && rec2.pf.changed === true && rec2.pf.part === 'A' && rec2.pf.name === 'E2E 검증자',
      `[D1] ${RS_REAL} ${JSON.stringify({ of: rec2.of, ev: rec2.ev === r0.evaluator_id, pf: rec2.pf && { changed: rec2.pf.changed, part: rec2.pf.part } })}`);
    await checkNewMethodStart(R, 'D1', { part: 'A' });
    R.execFail = false;   // back online: the queue is delivered once
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[D1] the queue was not delivered');
    const st2 = await startPrefilled(R);
    const start = st2.posts.find(p => p.action === 'gc_start');
    R.check(!st2.s.preview && st2.s.set_id === SET && st2.s.part === 'A' && st2.s.evaluator_id === r0.evaluator_id && unlinkedNew(st2.s),
      `[D1] new session ${JSON.stringify({ set: st2.s.set_id, part: st2.s.part, ev: st2.s.evaluator_id === r0.evaluator_id, linked: st2.s.linked, ordinal: st2.s.session_ordinal, restart_of: (st2.s.entry || {}).restart_of })}`);
    R.check(start && !start.entry.restart_of && !start.linked_session_id && start.evaluator_id === r0.evaluator_id && start.session_ordinal === 1,
      `[D1] gc_start ${start && JSON.stringify({ entry: start.entry, linked: start.linked_session_id, ordinal: start.session_ordinal })}`);
    R.check(!(await rsGet(page, false)), '[D1] the record stayed after the session started');
    await sleep(1500);
    R.check(ob.every(p => R.delivered[p.msg_id] === 1), `[D1] deliveries per unsent answer ${JSON.stringify(ob.map(p => R.delivered[p.msg_id] || 0))} (expected 1 each)`);
    // (3) decision D7 on the v7 session: its finish payload is not sent → 「새 검증 시작」
    await quickFinish(R, null, 'D7 v7', { beforeSubmit: async () => {
      await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
      R.execFail = true;
    } });
    await sleep(800);
    const ob3 = await outboxOf(page), n3 = unsentN(ob3);
    R.check(n3 >= 1 && ob3.some(p => p.action === 'gc_finish'), `[D7] outbox ${ob3.map(p => p.action)}`);
    await checkScreen(R, 'D7 done');
    const nd = R.dialogs.length;
    await page.click('#newBtn');
    await page.waitForSelector('#eligCard', { timeout: 10000 });
    // one short confirm whether or not answers are still unsent (they are kept and sent anyway — PI 2026-12-06, concise)
    R.check(R.dialogs.length === nd + 1 && R.dialogs[nd].type === 'confirm' && R.dialogs[nd].msg === T('gc.confirm.new'),
      `[D7] confirm ${JSON.stringify(R.dialogs.slice(nd))} (expected "${T('gc.confirm.new')}")`);
    const un3 = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check(ob3.every(p => un3.some(x => x.msg_id === p.msg_id)) && (await lsGet(page, 'gc:state:v2')) === null, `[D7] gc:state:v2:unsent ${un3.length} (outbox ${ob3.length})`);
    R.check(!(await rsGet(page, false)), '[D7] 「새 검증 시작」 (another physician) wrote a restart record');
    R.execFail = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[D7] the queue was not delivered');
    await sleep(1500);
    R.check(ob3.every(p => R.delivered[p.msg_id] === 1), `[D7] deliveries ${JSON.stringify(ob3.map(p => R.delivered[p.msg_id] || 0))} (expected 1 each)`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Decision D6 on states of the live site (set v6, the GC web app stubbed): a continuation draft with the previous Part's unsent
// answers, and a continuation start that stopped while its order was assigned ('starting'), are never continued on a real link —
// the landing names 'the validation has changed'; a preview link leaves the real draft untouched; /gc/?test=1&part=A (b) and
// /gc/?test=1 (c) move the unsent answers to the queue (delivered once), clear the draft and open the v7 start screen with the
// notice (prefilled, eligibility + consent again, the link's Part preselected); the new session is unlinked with the same evaluator id
// ---------------------------------------------------------------------------------------------------------------------------
async function landingChanged(R, label) {
  const page = R.page;
  await page.goto(`${BASE}/?src=e2e`);
  const shown = await page.waitForSelector('#resume .resume.gc', { timeout: 10000 }).then(() => true, () => false);
  if (!R.check(shown, `[${label}] no GC item on the landing page`)) return;
  const d = await page.evaluate(() => {
    const el = document.querySelector('#resume .resume.gc');
    return { title: el.querySelector('.r-title').textContent, text: el.innerText, n: document.querySelectorAll('#resume .resume.gc').length,
      hrefs: Array.from(el.querySelectorAll('a')).map(a => new URL(a.getAttribute('href'), location.href).pathname + new URL(a.getAttribute('href'), location.href).search) };
  });
  R.check(d.n === 1 && d.title === T('site.resume.gc.changed.t') && d.text.includes(T('site.resume.gc.changed.s')) && d.text.includes(T('site.resume.btn.new')),
    `[${label}] landing GC item ${JSON.stringify(d)}`);
  R.check(!/준비됨|이어서 할 수 있습니다|저장되어/.test(d.text) && JSON.stringify(d.hrefs) === JSON.stringify(['/gc/?src=e2e']), `[${label}] landing item text / links ${JSON.stringify(d)}`);
  await shot(R, label + ' landing');
}
async function runLiveDraft(browser) {
  const R = makeRun('live-draft');
  let page = await newPage(browser, R, 'desktop');
  try {
    await stubExec(R);
    const s0 = await liveStart(R, 'test=1');
    await liveFinish(R, 'live A', { failAtFinal: true });
    const ob = await outboxOf(page);
    await page.click('[data-next-part="B"]');   // the live done screen: 'Part B 이어서 검증하기' → the continuation start screen
    await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
    await page.waitForSelector('#evaluatorCard');
    await sleep(700);
    const d0 = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null') || {};
    R.check(d0.linked === s0.session_id && d0.set_id === 'v6' && d0.part === 'B' && ob.length > 0 &&
      JSON.stringify((d0.pending || []).map(p => p.msg_id)) === JSON.stringify(ob.map(p => p.msg_id)),
    `[live-draft] the live continuation draft ${JSON.stringify({ linked: d0.linked === s0.session_id, set: d0.set_id, part: d0.part, pending: (d0.pending || []).length, outbox: ob.length })}`);
    const snap = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
    await R.ctx.unroute(R.liveRoute);
    // (a) the landing page
    await landingChanged(R, 'D6 draft');
    // (a2) a preview link never touches the real draft
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.GC_DATA, null, { timeout: 15000 });
    await sleep(500);
    const d1 = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null') || {};
    R.check(d1.linked === s0.session_id && d1.set_id === 'v6' && JSON.stringify((d1.pending || []).map(p => p.msg_id)) === JSON.stringify(ob.map(p => p.msg_id)) &&
      (await lsGet(page, 'gc:state:v2:unsent')) === null && !(await rsGet(page, false)), `[D6 preview link] the real draft changed: ${JSON.stringify({ linked: d1.linked === s0.session_id, pending: (d1.pending || []).length })}`);
    // (b) a v7 link with a Part
    R.execFail = false;
    await page.goto(`${BASE}/gc/?test=1&part=A&src=e2e`);
    await checkNewMethodStart(R, 'D6 part=A', { part: 'A' });
    R.check(await waitQueueEmpty(page), '[D6 part=A] the queue was not delivered');
    await sleep(1500);
    R.check(ob.every(p => R.delivered[p.msg_id] === 1), `[D6 part=A] deliveries ${JSON.stringify(ob.map(p => R.delivered[p.msg_id] || 0))} (expected 1 each)`);
    const sb = await startPrefilled(R);
    R.check(!sb.s.preview && sb.s.set_id === SET && sb.s.part === 'A' && sb.s.evaluator_id === s0.evaluator_id && unlinkedNew(sb.s),
      `[D6 part=A] new session ${JSON.stringify({ set: sb.s.set_id, part: sb.s.part, ev: sb.s.evaluator_id === s0.evaluator_id, linked: sb.s.linked, ordinal: sb.s.session_ordinal })}`);
    // (c) the stopped continuation start: the device storage the live site left (restored), the live code starts Part B while its
    //     order request gets no answer, the window closes ('starting'); then /gc/?test=1
    await page.goto(`${BASE}/?src=e2e`);   // a page that writes no GC key
    await page.evaluate((x) => { localStorage.clear(); sessionStorage.clear(); Object.entries(x).forEach(([k, v]) => localStorage.setItem(k, v)); }, snap);
    R.liveRoute = await useLive(R.ctx);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#evaluatorCard', { timeout: 15000 });
    R.holdStart = true;
    await page.click('#startBtn');
    const starting = await page.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('gc:state:v2') || 'null'); return s && s.screen === 'starting'; }, null, { timeout: 8000 })
      .then(() => true, () => false);
    R.check(starting, '[D6 starting] the live code did not store a starting continuation');
    const st0 = JSON.parse((await lsGet(page, 'gc:state:v2')) || 'null') || {};
    R.check(st0.linked_session_id === s0.session_id && st0.set_id === 'v6' && JSON.stringify((st0.outbox || []).map(p => p.msg_id)) === JSON.stringify(ob.map(p => p.msg_id)),
      `[D6 starting] stored ${JSON.stringify({ screen: st0.screen, linked: st0.linked_session_id === s0.session_id, outbox: (st0.outbox || []).length })}`);
    await page.close();
    await R.ctx.unroute(R.liveRoute);
    R.holdStart = false;
    page = R.page = watchPage(R, await R.ctx.newPage());
    await landingChanged(R, 'D6 starting');
    R.delivered = {};   // the restored storage holds the answers (b) delivered: count again
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await checkNewMethodStart(R, 'D6 starting', { part: '' });
    R.check(await waitQueueEmpty(page), '[D6 starting] the queue was not delivered');
    await sleep(1500);
    R.check(ob.every(p => R.delivered[p.msg_id] === 1), `[D6 starting] deliveries ${JSON.stringify(ob.map(p => R.delivered[p.msg_id] || 0))} (expected 1 each)`);
    await page.click('.part-card[data-part="B"]');
    const sc = await startPrefilled(R);
    R.check(!sc.s.preview && sc.s.set_id === SET && sc.s.part === 'B' && sc.s.evaluator_id === s0.evaluator_id && unlinkedNew(sc.s),
      `[D6 starting] new session ${JSON.stringify({ set: sc.s.set_id, part: sc.s.part, ev: sc.s.evaluator_id === s0.evaluator_id, linked: sc.s.linked, ordinal: sc.s.session_ordinal })}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Finding EF9: the restart info is one localStorage record per kind (real gc:restart:v2 / preview gc:preview:restart:v2), read by any
// tab or window of the device (KakaoTalk opens every link in a new in-app window), used up when the next session of that kind
// starts, ignored and removed after 7 days. The GC web app is stubbed for the real sessions.
// ---------------------------------------------------------------------------------------------------------------------------
async function realSession(R, url, part) {   // the start screen of url → profile → Part → 시작 → model A's choice → judgment 1 agreed
  const page = R.page;
  await page.goto(url);
  await page.waitForSelector('#eligCard');
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await fillProfile(R);
  await page.click(`.part-card[data-part="${part}"]`);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  await page.click('[data-pick="1"]');
  await clickNext(R, 'rs pick');
  await agreeBoth(page);
  await clickNext(R, 'rs 1');
  await sleep(700);
  return S(page);
}
async function restartHere(R) {   // reload → 「처음부터 다시 하기」 → the start screen
  const page = R.page;
  await page.reload();
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  await page.click('#restartBtn');
  await page.waitForSelector('#eligCard', { timeout: 10000 });
}
async function newWindow(R, url) {
  const page = R.page = watchPage(R, await R.ctx.newPage());
  await page.goto(url);
  await page.waitForSelector('#eligCard', { timeout: 15000 });
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  return page.$eval('#evName', e => e.value);
}
async function runRestartInfo(browser) {
  const R = makeRun('restart-info');
  let page = await newPage(browser, R, 'iPhone 13');
  try {
    await stubExec(R);
    // real: 「처음부터 다시 하기」 in window 1 → a new window of the same device: prefilled, restart_of, the same evaluator id
    const r0 = await realSession(R, `${BASE}/gc/?test=1&reset=1&src=e2e`, 'B');
    await restartHere(R);
    const rec = (await rsGet(page, false)) || {};
    R.check(rec.of === r0.session_id && rec.ev === r0.evaluator_id && rec.pf && rec.pf.name === 'E2E 검증자' && rec.pf.part === 'B' && rec.pf.set_id === SET && !rec.pf.changed &&
      !(await rsGet(page, true)) && !(await ssGet(page, 'gc:restart_of')), `[EF9] ${RS_REAL} ${JSON.stringify({ of: rec.of === r0.session_id, ev: rec.ev === r0.evaluator_id, pf: rec.pf })}`);
    await page.close();
    const n1 = await newWindow(R, `${BASE}/gc/?test=1&src=e2e`);
    page = R.page;
    R.check(n1 === 'E2E 검증자' && !(await page.$('#changedNote')), `[EF9 new window] name "${n1}" notice ${!!(await page.$('#changedNote'))}`);
    await checkPicker(R, { selected: 'B', label: 'EF9 new window' });
    const a = await startPrefilled(R);
    const gs = a.posts.find(p => p.action === 'gc_start');
    R.check((a.s.entry || {}).restart_of === r0.session_id && a.s.evaluator_id === r0.evaluator_id && !a.s.preview && gs && gs.entry.restart_of === r0.session_id,
      `[EF9 new window] restart_of ${(a.s.entry || {}).restart_of === r0.session_id} evaluator ${a.s.evaluator_id === r0.evaluator_id} gc_start ${gs && JSON.stringify(gs.entry)}`);
    R.check(!(await rsGet(page, false)), '[EF9 new window] the record was not used up');
    // another physician on the device (another name): restart_of = the restarted session, a new evaluator id
    await page.click('[data-pick="1"]');
    await clickNext(R, 'EF9 a pick');
    await restartHere(R);
    await page.close();
    await newWindow(R, `${BASE}/gc/?test=1&src=e2e`);
    page = R.page;
    await page.fill('#evName', 'E2E 다른 선생님');
    const b = await startPrefilled(R);
    R.check((b.s.entry || {}).restart_of === a.s.session_id && b.s.evaluator_id !== r0.evaluator_id, `[EF9 other name] restart_of ${(b.s.entry || {}).restart_of === a.s.session_id} evaluator ${b.s.evaluator_id === r0.evaluator_id ? 'the old one' : 'new'}`);
    // preview: only the preview record; a real link is not prefilled from it; a preview link (new window) is, and uses it up
    const p0 = await realSession(R, `${BASE}/gc/?preview=${SET}&reset=1&src=e2e`, 'A');
    R.check(p0.preview, '[EF9 preview] not a preview session');
    await restartHere(R);
    const pr = (await rsGet(page, true)) || {};
    R.check(pr.of === '' && pr.ev === '' && pr.pf && pr.pf.part === 'A' && !(await rsGet(page, false)), `[EF9 preview] ${RS_PREVIEW} ${JSON.stringify(pr)} / real ${JSON.stringify(await rsGet(page, false))}`);
    await page.close();
    const n2 = await newWindow(R, `${BASE}/gc/?test=1&src=e2e`);
    page = R.page;
    R.check(n2 === '' && !!(await rsGet(page, true)), `[EF9 preview → real link] prefilled "${n2}" from the preview record`);
    await page.close();
    const n3 = await newWindow(R, `${BASE}/gc/?preview=${SET}&src=e2e`);
    page = R.page;
    R.check(n3 === 'E2E 검증자', `[EF9 preview link] name "${n3}"`);
    await checkPicker(R, { selected: 'A', label: 'EF9 preview link' });
    const c = await startPrefilled(R);
    R.check(c.s.preview && !(c.s.entry || {}).restart_of && c.s.evaluator_id !== p0.evaluator_id && !(await rsGet(page, true)), `[EF9 preview link] session ${JSON.stringify({ preview: c.s.preview, restart_of: (c.s.entry || {}).restart_of })}`);
    const sentP = R.posts.filter(p => p.session_id === p0.session_id || p.session_id === c.s.session_id);
    R.check(!sentP.length, `[EF9 preview] the preview sessions sent ${sentP.map(p => p.action)}`);
    // a record older than 7 days is not used (and removed)
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ at: Date.now() - 8 * 24 * 3600 * 1000, of: 'e2e-old-session', ev: 'e2e-old-ev',
      pf: { name: 'E2E 오래된 기록', fields: {}, part: 'B', set_id: 'v7' } })), RS_REAL);
    await page.close();
    const n4 = await newWindow(R, `${BASE}/gc/?test=1&src=e2e`);
    page = R.page;
    R.check(n4 === '' && (await lsGet(page, RS_REAL)) === null, `[EF9 expiry] name "${n4}" record ${await lsGet(page, RS_REAL)}`);
    await fillProfile(R);
    await page.click('.part-card[data-part="A"]');
    const e = await startPrefilled(R);
    R.check(!(e.s.entry || {}).restart_of && e.s.evaluator_id !== 'e2e-old-ev', `[EF9 expiry] session restart_of ${(e.s.entry || {}).restart_of}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Two tabs racing on one device (real ?test=1 sessions, the GC web app stubbed; findings robust-F1 / robust-F2):
// (1) a late confirm: X with unsent answers, the restart question in tabs 1 and 2; tab 1's 「처음부터 다시 하기」 confirm stays open
//     while tab 2 restarts, starts Y and answers offline; then tab 1's confirm is accepted → tab 1 stops ('이 기기에 저장된 검증이
//     바뀌었습니다'), removes nothing and writes no record; Y and its outbox stay, tab 2 keeps working; online: every unsent answer of X
//     and of Y is delivered exactly once.
// (2) a start over another tab's session: tab 1 restarts X and leaves the start screen open; tab 2 starts Y and answers offline; then
//     tab 1 presses 시작 → it does not overwrite Y: it reloads into the restart question about Y; tab 2 keeps working; Y's answers are
//     delivered exactly once.
// ---------------------------------------------------------------------------------------------------------------------------
async function runTabsRace(browser) {
  const R = makeRun('tabs-race');
  let page = await newPage(browser, R, 'desktop');
  const stateOf = async (p) => { const v = JSON.parse((await lsGet(p, 'gc:state:v2')) || 'null'); return v ? { sid: v.session_id, outbox: (v.outbox || []).map(x => x.msg_id) } : null; };
  const unsentQ = async (p) => JSON.parse((await lsGet(p, 'gc:state:v2:unsent')) || '[]').map(x => x.msg_id);
  const staleGoneShown = (p, ms) => p.waitForFunction((t) => { const h = document.querySelector('#staleCard h1'); return !!h && h.textContent === t; }, T('gc.stale.goneTitle'), { timeout: ms || 8000 }).then(() => true, () => false);
  const answerOffline = async (label) => {   // model A's combination 1 + one judgment agreed, with the web app unreachable
    R.execFail = true;
    await R.page.click('[data-pick="1"]');
    await clickNext(R, `${label} pick`);
    await agreeBoth(R.page);
    await clickNext(R, `${label} judgment`);
    await sleep(1300);
  };
  const deliveredOnce = (ids) => ids.filter(id => R.delivered[id] !== 1).map(id => `${id.slice(0, 8)}×${R.delivered[id] || 0}`);
  try {
    await stubExec(R);
    // ---- (1) a late confirm in tab 1 after tab 2 restarted and started Y ----
    const x = await realSession(R, `${BASE}/gc/?test=1&reset=1&src=e2e`, 'A');
    R.execFail = true;
    await agreeBoth(page);
    await clickNext(R, 'race X 2');
    await sleep(1300);
    const xOut = (await outboxOf(page)).map(p => p.msg_id);
    R.check(xOut.length > 0, '[race late confirm] X has no unsent answers');
    await page.close();
    const p1 = watchPage(R, await R.ctx.newPage()), p2 = watchPage(R, await R.ctx.newPage());
    for (const p of [p1, p2]) { await p.goto(`${BASE}/gc/?test=1&src=e2e`); await p.waitForSelector('#resumeAsk', { timeout: 15000 }); }
    R.holdDialog = true; R.heldDialog = null;
    await p1.click('#restartBtn', { noWaitAfter: true, timeout: 3000 }).catch(() => {});
    for (let w = 0; w < 20 && !R.heldDialog; w++) await sleep(100);
    R.check(!!R.heldDialog, '[race late confirm] tab 1 confirm is not open');
    R.page = p2;
    await p2.click('#restartBtn');
    await p2.waitForSelector('#eligCard', { timeout: 10000 });
    R.execFail = false;
    await p2.click('[data-elig="yes"]');
    await p2.waitForSelector('#evaluatorCard');
    const y = (await startPrefilled(R)).s;
    R.check((y.entry || {}).restart_of === x.session_id && y.evaluator_id === x.evaluator_id, `[race late confirm] Y restart_of ${(y.entry || {}).restart_of === x.session_id} evaluator ${y.evaluator_id === x.evaluator_id}`);
    await answerOffline('race Y');
    const yBefore = await stateOf(p2);
    R.check(!!yBefore && yBefore.sid === y.session_id && yBefore.outbox.length > 0, `[race late confirm] Y stored with unsent answers ${JSON.stringify(yBefore)}`);
    const xQueued = await unsentQ(p2);
    R.check(xOut.every(id => xQueued.includes(id)), '[race late confirm] tab 2\'s restart did not queue X\'s unsent answers');
    // tab 1's confirm is accepted now
    if (R.heldDialog) await R.heldDialog.accept().catch(() => {});
    R.heldDialog = null;
    R.page = p1;
    R.check(await staleGoneShown(p1, 8000), '[race late confirm] tab 1 did not stop with 「이 기기에 저장된 검증이 바뀌었습니다」 after its late confirm');
    await sleep(600);
    const yAfter = await stateOf(p1);
    R.check(!!yAfter && yAfter.sid === y.session_id && yBefore.outbox.every(id => yAfter.outbox.includes(id)), `[race late confirm] the stored session is not Y with its unsent answers any more ${JSON.stringify(yAfter)}`);
    R.check(!(await rsGet(p1, false)), `[race late confirm] tab 1 wrote a restart record ${await lsGet(p1, RS_REAL)}`);
    R.check(!(await staleShown(p2, 300)), '[race late confirm] tab 2 (Y) stopped');
    // online: every unsent answer of X (queue) and of Y (outbox) reaches the web app exactly once
    R.execFail = false;
    await p2.evaluate(() => window.dispatchEvent(new Event('online')));
    await p2.waitForFunction(() => !(window.__GC_APP__.state() || {}).outbox.length && localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 20000 }).catch(() => {});
    await sleep(800);
    const badX = deliveredOnce(xOut), badY = deliveredOnce(yBefore.outbox);
    R.check(!badX.length && !badY.length, `[race late confirm] not delivered exactly once: X ${JSON.stringify(badX)} Y ${JSON.stringify(badY)}`);
    await R.ctx.close();

    // ---- (2) tab 1's start screen (after its restart) left open; tab 2 starts Y; tab 1 presses 시작 ----
    page = await newPage(browser, R, 'desktop');
    await stubExec(R);
    const x2 = await realSession(R, `${BASE}/gc/?test=1&reset=1&src=e2e`, 'B');
    await restartHere(R);
    const q1 = page;
    const q2 = R.page = watchPage(R, await R.ctx.newPage());
    await q2.goto(`${BASE}/gc/?test=1&src=e2e`);
    await q2.waitForSelector('#eligCard', { timeout: 15000 });
    await q2.click('[data-elig="yes"]');
    await q2.waitForSelector('#evaluatorCard');
    const y2 = (await startPrefilled(R)).s;
    R.check((y2.entry || {}).restart_of === x2.session_id, `[race start] Y restart_of ${(y2.entry || {}).restart_of}`);
    await answerOffline('race Y2');
    const y2Before = await stateOf(q2);
    R.check(!!y2Before && y2Before.sid === y2.session_id && y2Before.outbox.length > 0, `[race start] Y stored with unsent answers ${JSON.stringify(y2Before)}`);
    R.page = q1;
    await q1.click('[data-elig="yes"]');
    await q1.waitForSelector('#evaluatorCard');
    await q1.check('#evConsent');
    await Promise.all([q1.waitForNavigation({ timeout: 15000 }).catch(() => null), q1.click('#startBtn')]);
    const asked = await q1.waitForSelector('#resumeAsk', { timeout: 15000 }).then(() => true, () => false);
    const y2After = await stateOf(q1);
    R.check(asked && !!y2After && y2After.sid === y2.session_id && y2Before.outbox.every(id => y2After.outbox.includes(id)),
      `[race start] tab 1's 시작 overwrote Y or did not ask about it: question ${asked} stored ${JSON.stringify(y2After)}`);
    R.check(!(await staleShown(q2, 1500)), '[race start] tab 2 (Y) stopped');
    R.execFail = false;
    await q2.evaluate(() => window.dispatchEvent(new Event('online')));
    await q2.waitForFunction(() => !(window.__GC_APP__.state() || {}).outbox.length, null, { timeout: 20000 }).catch(() => {});
    await sleep(800);
    const badY2 = deliveredOnce(y2Before.outbox);
    R.check(!badY2.length, `[race start] Y's answers not delivered exactly once ${JSON.stringify(badY2)}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Fix round 3. Finding N3: a preview session on this device never removes or overwrites the real next-Part draft (and the previous
// Part's unsent answers inside it) — its own next-Part draft waits in gc:preview:draft:v2 while the real one holds the slot. Finding
// RS1 (a start that never finished): a real start another window began less than START_TIMEOUT_MS + 5 s ago is waited for (the
// stored start untouched), an older one is turned back into the continuation draft; this tab's own stopped start is settled at once.
// ---------------------------------------------------------------------------------------------------------------------------
async function runDraftGuard(browser) {
  const R = makeRun('draft-guard');
  const page = await newPage(browser, R, 'iPhone 13');
  const evalNow = () => page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  try {
    await stubExec(R);
    // (1) a real ?test=1 Part A finished while the web app is unreachable → 'Part B 이어서 검증하기': the real draft keeps the unsent answers
    await page.goto(`${BASE}/gc/?test=1&reset=1&part=A&src=e2e`);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    await page.click('#startBtn');
    await evalNow();
    const a = await S(page);
    R.check(!a.preview && a.is_test, `[draft-guard (1)] real Part A: preview ${a.preview} test ${a.is_test}`);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    R.execFail = true;
    await quickFinish(R, null, 'draft-guard A');
    await sleep(800);
    const ob = (await outboxOf(page)).map(p => p.msg_id);
    R.check(ob.length > 1, `[draft-guard (1)] Part A's unsent answers: ${ob.length}`);
    await page.click('[data-next-part="B"]');
    await sleep(520);
    await page.waitForSelector('#evaluatorCard');
    const raw0 = await lsGet(page, 'gc:draft:v2');
    const d0 = JSON.parse(raw0 || 'null');
    R.check(!!d0 && !d0.preview && d0.linked === a.session_id && JSON.stringify((d0.pending || []).map(p => p.msg_id)) === JSON.stringify(ob),
      `[draft-guard (1)] the real next-Part draft: ${d0 ? `preview ${!!d0.preview} linked ${d0.linked === a.session_id} pending ${(d0.pending || []).length}/${ob.length}` : 'none'}`);
    // (2) a preview link on the same device: a fresh preview start screen; the preview session started there leaves the real draft as it is
    const np = R.posts.length;
    await page.goto(`${BASE}/gc/?preview=${SET}&part=A&src=e2e`);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    R.check(!(await page.$('.pc-done')) && (await page.$eval('#evName', e => e.value)) === '', '[draft-guard (2)] the preview start screen shows the real continuation');
    await fillProfile(R);
    await page.click('#startBtn');
    await evalNow();
    const pa = await S(page);
    R.check(pa.preview && !pa.linked && pa.session_ordinal === 1, `[draft-guard (2)] preview Part A: preview ${pa.preview} linked ${pa.linked} ordinal ${pa.session_ordinal}`);
    R.check((await lsGet(page, 'gc:draft:v2')) === raw0, '[draft-guard (2)] starting a preview session removed or changed the real next-Part draft');
    // (3) the preview Part A done → 'Part B 이어서 검증하기': the preview draft waits in gc:preview:draft:v2, the real slot unchanged
    await quickFinish(R, null, 'draft-guard preview A');
    await page.click('[data-next-part="B"]');
    await sleep(520);
    await page.waitForSelector('#evaluatorCard');
    await sleep(150);
    const pd = JSON.parse((await lsGet(page, 'gc:preview:draft:v2')) || 'null');
    R.check((await lsGet(page, 'gc:draft:v2')) === raw0 && !!pd && pd.preview === true && pd.linked === pa.session_id,
      `[draft-guard (3)] drafts after the preview Part A: real ${(await lsGet(page, 'gc:draft:v2')) === raw0 ? 'unchanged' : 'CHANGED'} preview ${pd ? `linked ${pd.linked === pa.session_id}` : 'none'}`);
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'draft-guard (3) preview continuation' });
    // (4) a reload keeps the preview continuation; its start removes only the preview draft
    await page.reload();
    await page.waitForSelector('#evaluatorCard', { timeout: 15000 });
    await sleep(150);
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'draft-guard (4) preview continuation after a reload' });
    await checkScreen(R, 'draft-guard (4) preview continuation');
    await page.click('#startBtn');
    await evalNow();
    const pb = await S(page);
    R.check(pb.preview && pb.linked === pa.session_id && pb.session_ordinal === 2, `[draft-guard (4)] preview Part B: linked ${pb.linked === pa.session_id} ordinal ${pb.session_ordinal}`);
    await sleep(300);
    R.check((await lsGet(page, 'gc:preview:draft:v2')) === null && (await lsGet(page, 'gc:draft:v2')) === raw0,
      `[draft-guard (4)] after the preview Part B start: preview draft ${(await lsGet(page, 'gc:preview:draft:v2')) === null ? 'removed' : 'kept'}, real draft ${(await lsGet(page, 'gc:draft:v2')) === raw0 ? 'unchanged' : 'CHANGED'}`);
    R.check(!R.posts.slice(np).length, `[draft-guard (2)–(4)] the preview pages sent ${R.posts.slice(np).map(p => p.action)}`);
    // (5) the real link: the real Part B continuation (A done, B preselected, consent inherited); its session is linked to A and
    //     delivers Part A's unsent answers exactly once; the preview session is set aside
    R.execFail = false;
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#evaluatorCard', { timeout: 15000 });
    await sleep(150);
    const info = await checkPicker(R, { selected: 'B', done: ['A'], label: 'draft-guard (5) real continuation' });
    R.check(info.notices.some(t => t === T('gc.consent.inherited')) && !(await page.$('#evConsent')), `[draft-guard (5)] notices ${JSON.stringify(info.notices)}`);
    const ps = JSON.parse((await lsGet(page, 'gc:preview:state:v2')) || 'null');
    R.check(!!ps && ps.session_id === pb.session_id, '[draft-guard (5)] the preview session is not set aside in gc:preview:state:v2');
    await page.click('#startBtn');
    await evalNow();
    const b = await S(page);
    R.check(!b.preview && b.linked === a.session_id && b.session_ordinal === 2 && JSON.stringify(b.done_parts) === '["A"]' && b.evaluator_id === a.evaluator_id,
      `[draft-guard (5)] real Part B: preview ${b.preview} linked ${b.linked === a.session_id} ordinal ${b.session_ordinal} done ${b.done_parts} evaluator ${b.evaluator_id === a.evaluator_id}`);
    await page.click('[data-pick="1"]');
    await clickNext(R, 'draft-guard B pick');   // the choice is queued at once → the outbox (Part A's answers first) is sent
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    await sleep(600);
    const bad = ob.filter(id => R.delivered[id] !== 1).map(id => `${id.slice(0, 8)}×${R.delivered[id] || 0}`);
    R.check(!bad.length, `[draft-guard (5)] Part A's unsent answers not delivered exactly once: ${JSON.stringify(bad)}`);
    R.check((await lsGet(page, 'gc:draft:v2')) === null, '[draft-guard (5)] the real draft is still stored after its session started');
    // (6) RS1: a real continuation start another window began 17.5 s ago (its order request unanswered): this window waits
    //     ('다른 탭(창)에서 검증을 시작하고 있습니다', the stored start untouched), then — 20 s after that start — turns it back into the
    //     continuation draft (A done, B preselected)
    const stB = await lsGet(page, 'gc:state:v2');
    await page.goto(`${BASE}/robots.txt`);
    const st6 = await page.evaluate((raw) => {
      const s = JSON.parse(raw);
      s.screen = 'starting'; s.session_id = 'e2e-rs1-' + Date.now(); s.started_at = new Date(Date.now() - 17500).toISOString();
      s.writer = 'another-window'; s.order = null; s.outbox = []; s.sent_ids = [];
      localStorage.setItem('gc:state:v2', JSON.stringify(s));
      return { sid: s.session_id, linked: s.linked_session_id };
    }, stB);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    const waited = await page.waitForSelector('#waitStartCard', { timeout: 5000 }).then(() => true, () => false);
    const held = JSON.parse((await lsGet(page, 'gc:state:v2')) || 'null');
    R.check(waited && !!held && held.session_id === st6.sid && held.screen === 'starting', `[draft-guard (6)] wait card ${waited}, stored start ${held ? held.screen : 'gone'}`);
    if (waited) {
      const w = await page.evaluate(() => ({ e: document.querySelector('#waitStartCard .eyebrow').textContent, h: document.querySelector('#waitStartCard h1').textContent,
        p: document.querySelector('#waitStartCard .status-line').textContent, dock: document.getElementById('dock') ? document.getElementById('dock').innerHTML : '' }));
      R.check(w.e === T('gc.waitStart.eyebrow') && w.h === T('gc.waitStart.title') && w.p === T('gc.waitStart.lead'), `[draft-guard (6)] wait card ${JSON.stringify(w)}`);
      await checkScreen(R, 'draft-guard (6) wait');
      await shot(R, 'draft-guard wait start');
    }
    await page.waitForSelector('#evaluatorCard', { timeout: 12000 });
    await sleep(200);
    const d6 = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null');
    R.check((await lsGet(page, 'gc:state:v2')) === null && !!d6 && d6.linked === st6.linked && !d6.preview,
      `[draft-guard (6)] after the wait: state ${(await lsGet(page, 'gc:state:v2')) ? 'kept' : 'gone'} draft ${d6 ? `linked ${d6.linked === st6.linked}` : 'none'}`);
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'draft-guard (6) settled continuation' });
    // (7) this tab's own start (sessionStorage gc:starting), stopped 2 s ago by a reload: settled at once, no wait
    const st7 = await page.evaluate((raw) => {
      const s = JSON.parse(raw);
      s.screen = 'starting'; s.session_id = 'e2e-rs1-own-' + Date.now(); s.started_at = new Date(Date.now() - 2000).toISOString();
      s.order = null; s.outbox = []; s.sent_ids = [];
      localStorage.setItem('gc:state:v2', JSON.stringify(s)); localStorage.removeItem('gc:draft:v2');
      sessionStorage.setItem('gc:starting', s.session_id);
      return { sid: s.session_id, linked: s.linked_session_id };
    }, stB);
    await page.reload();
    const own = await page.waitForSelector('#evaluatorCard', { timeout: 5000 }).then(() => true, () => false);
    const d7 = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null');
    R.check(own && !(await page.$('#waitStartCard')) && (await lsGet(page, 'gc:state:v2')) === null && !!d7 && d7.linked === st7.linked && !(await ssGet(page, 'gc:starting')),
      `[draft-guard (7)] own stopped start: start screen ${own} draft ${d7 ? d7.linked === st7.linked : 'none'} marker ${await ssGet(page, 'gc:starting')}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Backend mode
// ---------------------------------------------------------------------------------------------------------------------------
const cellVal =(v) => (v === 'TRUE' || v === 'true' ? true : v === 'FALSE' || v === 'false' ? false : v);
const tableOf = (sheets, name) => { const rows = sheets[name] || []; const h = rows[0] || []; return rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, cellVal(r[i])]))); };
async function getJson(u) { const r = await fetch(u); return r.json(); }
const sheetsNow = async () => { const sh = await getJson(BASE + '/__sheets?app=gc'); return { sh, SESS: tableOf(sh, 'GC_Sessions'), CH: tableOf(sh, 'GC_Choices'), JUD: tableOf(sh, 'GC_Judgments'), RAW: tableOf(sh, 'GC_Raw') }; };
const choicesStr = (sess, upTo) => sess.order.slice(0, upTo).map((k, u) => `${u + 1}:${k}=C${sess.choice[k].combo}`).join(' > ');
const blank = (v) => v === '' || v === null || v === undefined;

function checkSheetsSession(R, sess, D, tag) {
  const n = sess.items.length, c = agreeCounts(sess);
  const row = D.SESS.find(r => r.SessionId === sess.sessionId);
  if (!R.check(!!row, `[${tag}] no GC_Sessions row`)) return;
  R.check(row.Kind === 'audit_check' && row.SetId === SET && row.IsTest === true && row.InstrumentVersion === AKV && row.Part === sess.part,
    `[${tag}] GC_Sessions Kind ${row.Kind} SetId ${row.SetId} IsTest ${row.IsTest} Instrument ${row.InstrumentVersion}`);
  R.check(row.Status === 'completed' && Number(row.ItemsDone) === n && Number(row.ItemsTotal) === n, `[${tag}] Status ${row.Status} ItemsDone ${row.ItemsDone}/${row.ItemsTotal} (expected ${n})`);
  R.check(row.SeqSource === 'server' && Number(row.SequenceIndex) === sess.seq && row.Order === sess.order.join(' > '),
    `[${tag}] SeqSource "${row.SeqSource}" SequenceIndex ${row.SequenceIndex} Order "${row.Order}"`);
  R.check(row.Choices === choicesStr(sess, 4) && Number(row.ChoicesN) === 4, `[${tag}] Choices "${row.Choices}" ChoicesN ${row.ChoicesN}`);
  // backend v9.3: question 1 (RaterAgreeN / RaterDisagreeN) and question 2 (AuditAgreeN / AuditDisagreeN) counted per session
  R.check(Number(row.AgreeN) === c.agree && Number(row.DisagreeN) === c.disagree && Number(row.AuditAgreeN) === c.aA && Number(row.AuditDisagreeN) === c.aD &&
    Number(row.RaterAgreeN) === c.rA && Number(row.RaterDisagreeN) === c.rD,
  `[${tag}] AgreeN ${row.AgreeN}/${row.DisagreeN} RaterAgreeN ${row.RaterAgreeN}/${row.RaterDisagreeN} AuditAgreeN ${row.AuditAgreeN}/${row.AuditDisagreeN} (expected ${c.agree}/${c.disagree} ${c.rA}/${c.rD} ${c.aA}/${c.aD})`);
  R.check(row.BackendVersion === BACKEND_V9, `[${tag}] GC_Sessions BackendVersion "${row.BackendVersion}" (expected ${BACKEND_V9})`);
  R.check(blank(row.RestartOf) === !sess.restartOf && (!sess.restartOf || row.RestartOf === sess.restartOf), `[${tag}] RestartOf "${row.RestartOf}"`);
  R.check(row.EvaluatorId === sess.evaluatorId && (sess.linked ? row.LinkedSessionId === sess.linked : blank(row.LinkedSessionId)), `[${tag}] EvaluatorId / LinkedSessionId ${row.LinkedSessionId}`);
  const ch = D.CH.filter(r => r.SessionId === sess.sessionId);
  R.check(ch.length === 4, `[${tag}] ${ch.length} GC_Choices rows`);
  sess.order.forEach((k, u) => {
    const r = ch.find(x => x.UnitKey === k), c0 = sess.choice[k];
    if (!R.check(!!r, `[${tag}] no GC_Choices row for ${k}`)) return;
    R.check(Number(r.UnitOrder) === u + 1 && Number(r.ChosenCombo) === c0.combo && r.CdssFirst === (c0.combo === 1) && String(r.DetailsOpened) === c0.details_opened.join(';') &&
      Number(r.PickChanges) === c0.changes && Number(r.ItemsInCombo) === akItems(k, c0.combo).length && r.PatientId === G.units[k].patient && r.Model === G.units[k].model &&
      r.Part === sess.part && r.SetId === SET && r.IsTest === true && r.BackendVersion === BACKEND_V9 && Number(r.SequenceIndex) === sess.seq && typeof r.ChoiceSec === 'number' && r.ChosenAt === c0.chosen_at,
    `[${tag}] GC_Choices ${k}: ${JSON.stringify(r).slice(0, 400)}`);
  });
  const jud = D.JUD.filter(r => r.SessionId === sess.sessionId);
  R.check(jud.length === n && new Set(jud.map(r => r.ItemId)).size === n, `[${tag}] ${jud.length} GC_Judgments rows (${new Set(jud.map(r => r.ItemId)).size} items; expected ${n})`);
  // E6: what the session itself sent, as GC_Raw stored it — per judgment its copy in the session's gc_finish, else its last
  //   gc_judgment (a Payload cut at 49 000 characters: the same POST as the browser sent it, with a note)
  const PJ = {}, rawP = D.RAW.filter(r => r.SessionId === sess.sessionId && /^gc_(judgment|finish)$/.test(r.Action));
  let cut = 0;
  rawP.forEach(r => {
    let p = null;
    try { p = JSON.parse(r.Payload); } catch (_) {
      cut++;
      p = [...R.posts].reverse().find(x => x.session_id === sess.sessionId && x.msg_id === r.MsgId) || null;
    }
    if (!p) return;
    if (p.action === 'gc_judgment' && p.judgment && !(PJ[p.judgment.item_id] && PJ[p.judgment.item_id].fin)) PJ[p.judgment.item_id] = { j: p.judgment, fin: false };
    if (p.action === 'gc_finish') (p.judgments || []).forEach(j => { PJ[j.item_id] = { j, fin: true }; });
  });
  if (cut) R.note(`[${tag}] ${cut} GC_Raw Payload(s) not JSON (cut at 49 000 characters): the POST the browser sent was used`);
  R.check(rawP.some(r => r.Action === 'gc_finish'), `[${tag}] no gc_finish of the session in GC_Raw`);
  const num = (v) => (v === null || v === undefined || v === '' || typeof v === 'boolean' || !isFinite(Number(v)) ? '' : Number(v));
  const sec = (ms) => { const x = num(ms); return x === '' ? '' : Math.round(x / 100) / 10; };   // backend gcSec_
  const bool = (v) => (v === undefined || v === null || v === '' ? '' : !!v);
  let bad = 0;
  jud.forEach(r => {
    const it = ITEM[r.ItemId];
    if (!it || !sess.sim[it.id]) { if (++bad <= 5) R.fail(`[${tag}] unknown GC_Judgments item ${r.ItemId}`); return; }
    const e = expJudgment(sess, it), w = (it.stratum_N && it.stratum_n) ? Math.round(it.stratum_N / it.stratum_n * 10000) / 10000 : '';
    const errs = [];
    const eq = (k, v) => { if (String(r[k]) !== String(v)) errs.push(`${k} ${JSON.stringify(r[k])} ≠ ${JSON.stringify(v)}`); };
    // backend v9.3: the two-question columns of an audit_check row (질문 1 = RaterAgree …, 질문 2 = AuditAgree …, PhysVerdict = 질문 1)
    eq('Kind', 'audit_check'); eq('RaterAgree', e.rater_agree); eq('RaterReasonCodes', e.rater_reasons.join(';'));
    eq('RaterReasons', e.rater_reasons_ko.join('; ')); eq('RaterOther', e.rater_other);
    eq('AuditKind', e.audit_kind); eq('AuditAgree', e.audit_agree);
    eq('AuditReasonCodes', e.audit_reasons.join(';')); eq('AuditReasons', e.audit_reasons_ko.join('; ')); eq('AuditOther', e.audit_other);
    eq('PhysVerdict', e.phys_verdict); eq('PhysVerdict_code', VERDICT_IDS.indexOf(e.phys_verdict) + 1); eq('VerdictSource', 'q1');
    eq('PreAuditRaterAgree', e.pre_audit_rater_agree === null ? '' : e.pre_audit_rater_agree); eq('PreAuditPhysVerdict', e.pre_audit_phys_verdict);
    eq('ConsistencyNote', e.consistency_note); eq('BackendVersion', BACKEND_V9);
    if (typeof r.AuditRevealSec !== 'number' || !(r.AuditRevealSec >= 0)) errs.push(`AuditRevealSec ${JSON.stringify(r.AuditRevealSec)} (expected seconds)`);
    if (typeof r.AuditTTFDSec !== 'number' || !(r.AuditTTFDSec >= 0)) errs.push(`AuditTTFDSec ${JSON.stringify(r.AuditTTFDSec)} (expected seconds)`);
    if (typeof r.TTFDSec === 'number' && typeof r.AuditRevealSec === 'number' && r.AuditRevealSec + 0.05 < r.TTFDSec) errs.push(`AuditRevealSec ${r.AuditRevealSec} < TTFDSec ${r.TTFDSec}`);
    eq('Agree', e.phys_verdict === it.final); eq('AgreeWithRater', e.phys_verdict === it.rater.verdict); eq('AgreeWithAIFinal', e.phys_verdict === it.final);
    eq('AIFinal', it.final); eq('RaterVerdict', it.rater.verdict); eq('AuditMark', it.audits[0].mark); eq('Combo', it.combo); eq('UnitKey', it.unit);
    eq('ItemOrder', e.item_order); eq('UnitOrder', e.unit_order); eq('Stratum', it.stratum || ''); eq('StratumN', it.stratum_N == null ? '' : it.stratum_N);
    eq('StratumSampled', it.stratum_n == null ? '' : it.stratum_n); eq('SampleWeight', w); eq('ClientMismatch', ''); eq('SetId', SET); eq('Changes', e.changes);
    eq('OpenedSource', e.opened.source); eq('NAudits', 1);
    const pj = PJ[it.id] && PJ[it.id].j;
    if (!pj) errs.push('no payload of this judgment in GC_Raw');
    else {
      const o = pj.opened || {};
      [['OpenedCriterion', bool(o.criterion)], ['OpenedPatient', bool(o.patient)], ['OpenedFullAnswer', bool(o.full_answer)], ['OpenedSource', o.source === undefined ? '' : bool(o.source)],
        ['AuditRevealSec', sec(pj.reveal_ms)], ['AuditTTFDSec', sec(pj.audit_ttfd_ms)], ['TTFDSec', sec(pj.ttfd_ms)], ['ItemSec', sec(pj.item_ms)], ['ActiveSec', sec(pj.active_ms)]]
        .forEach(([k, v]) => { if (String(r[k]) !== String(v)) errs.push(`${k} ${JSON.stringify(r[k])} ≠ ${JSON.stringify(v)} (GC_Raw ${PJ[it.id].fin ? 'gc_finish' : 'gc_judgment'})`); });
      if (sec(pj.reveal_ms) === '' || sec(pj.audit_ttfd_ms) === '') errs.push(`reveal_ms ${pj.reveal_ms} / audit_ttfd_ms ${pj.audit_ttfd_ms} missing in the payload`);
    }
    if (errs.length) { if (++bad <= 5) R.fail(`[${tag}] GC_Judgments ${r.ItemId}: ${errs.slice(0, 6).join('; ')}`); else R.failed++; } else R.ok();
  });
}

async function runBeAB(browser) {
  const R = makeRun('be-a-b');
  await newPage(browser, R, 'desktop');
  const sessions = [];
  try {
    const planner = makePlanner(3);
    // peers: Part A's chosen combinations hold 10 cited judgments — every pop-up opened, so opened.peers > 0 reaches the backend
    const cfgA = { ...CFG_BASE, choice: PLANS['be-a-b'].A, walkChoice: (u) => u === 0, rx: (u) => (u === 1 ? [1, 3] : []), pre: (u, c) => (u === 2 ? [c === 1 ? 2 : 1] : []),
      peers: true };
    // mid-session sheet checks: ItemsTotal blank before a choice, then the sum of the chosen combinations
    cfgA.onItemDone = async (R2, sess, u, k) => {
      if (k !== 1 || u > 1) return;
      await R2.page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
      const D = await sheetsNow(), row = D.SESS.find(r => r.SessionId === sess.sessionId) || {};
      R2.check(Number(row.ItemsTotal) === sess.nBefore[u + 1] && Number(row.ChoicesN) === u + 1 && row.Choices === choicesStr(sess, u + 1) && row.Status !== 'completed',
        `[be A mid ${LET[u]}] GC_Sessions ItemsTotal ${row.ItemsTotal} ChoicesN ${row.ChoicesN} Choices "${row.Choices}" (expected ${sess.nBefore[u + 1]})`);
    };
    const s1 = await intro(R, { part: 'A', urlPart: 'A', planner, cfg: cfgA });
    {
      await sleep(500);
      const D = await sheetsNow(), row = D.SESS.find(r => r.SessionId === s1.sessionId) || {};
      // the order request carries no seq_source: SeqSource is written by the next payload ('server')
      R.check(row.Kind === 'audit_check' && blank(row.ItemsTotal) && Number(row.ChoicesN) === 0 && blank(row.Choices) && blank(row.SeqSource) &&
        Number(row.SequenceIndex) === s1.seq, `[be A start] GC_Sessions ItemsTotal "${row.ItemsTotal}" ChoicesN ${row.ChoicesN} SeqSource "${row.SeqSource}" SequenceIndex ${row.SequenceIndex}`);
    }
    await runPart(R, s1);
    sessions.push(s1);
    const s2 = await continueTo(R, s1, 'B', { planner, cfg: { ...CFG_BASE, choice: PLANS['be-a-b'].B, recapEdit: true, backAt: { u: 1, k: 2 } } });
    await runPart(R, s2);
    sessions.push(s2);
    R.check(!!(R.keep && R.keep.revealed && R.keep.next), `[be-a-b] no panel kept open through the reveal and then left open (E5): ${JSON.stringify(R.keep || null)}`);
    if (R.keep) R.log(`E5: ${AK_PNL[R.keep.key]} kept open on ${R.keep.label} (${R.keep.id}) through the reveal; next judgment ${R.keep.next} closed`);
    COVER.chains.add('be-a-b');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  const D = await sheetsNow();
  sessions.forEach(sess => {
    checkSheetsSession(R, sess, D, `sheets ${sess.part}`);
    checkPayloads(R, sess, R.posts, `posts ${sess.part}`);
    // the lock is sent at once: a gc_progress with the model's choice before its first judgment
    sess.order.forEach((k, u) => {
      const iLock = R.posts.findIndex(p => p.session_id === sess.sessionId && p.action === 'gc_progress' && (p.choices || []).some(c => c.unit === k));
      const iFirst = R.posts.findIndex(p => p.session_id === sess.sessionId && p.action === 'gc_judgment' && p.judgment.unit === k);
      R.check(iLock >= 0 && iLock < iFirst, `[posts ${sess.part}] the choice of model ${LET[u]} was not sent before its first judgment (${iLock} / ${iFirst})`);
    });
    // opened.peers (pop-ups of cited judgments; display only, no sheet column) is kept unchanged in GC_Raw.Payload (backend v9 as is)
    const pj = R.posts.filter(p => p.session_id === sess.sessionId && p.action === 'gc_judgment' && Number(((p.judgment || {}).opened || {}).peers) > 0);
    R.check(sess.part !== 'A' || pj.length >= 5, `[raw ${sess.part}] ${pj.length} gc_judgment payloads with opened.peers > 0 (expected ≥ 5)`);
    pj.forEach(p => {
      const rows = D.RAW.filter(r => r.MsgId === p.msg_id);
      let got = null;
      try { got = JSON.parse(rows[0].Payload).judgment.opened; } catch (e) { got = null; }
      R.check(rows.length === 1 && got && got.peers === p.judgment.opened.peers && got.refs === p.judgment.opened.refs,
        `[raw ${sess.part}] GC_Raw payload of ${p.judgment.item_id}: ${rows.length} rows, opened ${JSON.stringify(got)} (sent ${JSON.stringify(p.judgment.opened)})`);
      const jr = D.JUD.filter(r => r.SessionId === sess.sessionId && r.ItemId === p.judgment.item_id);
      R.check(jr.length === 1 && blank(jr[0].ClientMismatch), `[raw ${sess.part}] GC_Judgments row of ${p.judgment.item_id} with opened.peers: ${jr.length} rows, ClientMismatch "${(jr[0] || {}).ClientMismatch}"`);
    });
  });
  fs.writeFileSync(path.join(OUT, 'backend_sheets_counts.json'), JSON.stringify(Object.fromEntries(Object.entries(D.sh).map(([k, v]) => [k, v.length])), null, 1));
  return R;
}

// answers sent while offline → 처음부터 다시 하기 → gc:state:v2:unsent → delivered once; restart_of; ?restart=1
async function runBeRestart(browser) {
  const R = makeRun('be-restart');
  const page = await newPage(browser, R, 'desktop');
  const isExec = (u) => /\/gc-exec$/.test(u.pathname);
  try {
    const sess = await startQuick(R, 'A', PLANS.four.A);
    await runChoice(R, sess, 0);
    const key = sess.order[0], list = sess.items.slice(0, sess.nBefore[1]);
    for (let k = 1; k <= 2; k++) { await answerAgree(R, sess, 0, list[k - 1], k, list.length); await clickNext(R, `be-restart ${k}`); }
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 });
    R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
    await R.ctx.route(isExec, route => route.abort());
    for (let k = 3; k <= 4; k++) { await answerAgree(R, sess, 0, list[k - 1], k, list.length); await clickNext(R, `be-restart ${k} offline`); }
    await sleep(800);
    const ob = await outboxOf(page);
    R.check(ob.length === 2 && ob.every(p => p.action === 'gc_judgment'), `[be-restart] outbox while offline: ${ob.map(p => p.action)}`);
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    const nd = R.dialogs.length;
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    R.check(R.dialogs[nd] && R.dialogs[nd].msg === T('gc.confirm.restart'), `[be-restart] confirm (no unsent line — PI 2026-12-06) "${R.dialogs[nd] && R.dialogs[nd].msg}"`);
    const un = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check(un.length === 2 && JSON.stringify(un.map(p => p.msg_id)) === JSON.stringify(ob.map(p => p.msg_id)) && (await lsGet(page, 'gc:state:v2')) === null,
      `[be-restart] gc:state:v2:unsent ${un.length} (expected the 2 unsent answers)`);
    const rec = (await rsGet(page, false)) || {};
    R.check(rec.of === sess.sessionId && rec.ev === sess.evaluatorId && !(await rsGet(page, true)), `[be-restart] ${RS_REAL} of ${rec.of === sess.sessionId} ev ${rec.ev === sess.evaluatorId}`);
    // back online in two tabs at once (the 'online' event reaches every tab; the second tab shows the start screen): delivered once
    const page2 = watchPage(R, await R.ctx.newPage());
    await page2.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page2.waitForSelector('#eligCard', { timeout: 15000 });
    await R.ctx.unroute(isExec);
    await Promise.all([page, page2].map(p => p.evaluate(() => window.dispatchEvent(new Event('online')))));
    await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 15000 }).catch(() => {});
    R.check((await lsGet(page, 'gc:state:v2:unsent')) === null, `[be-restart] unsent answers not delivered`);
    await sleep(1500);   // a second POST of the same answer, if any, has arrived by now
    await page2.close();
    let D = await sheetsNow();
    ob.forEach(p => R.check(D.RAW.filter(r => r.MsgId === p.msg_id).length === 1, `[be-restart] GC_Raw has ${D.RAW.filter(r => r.MsgId === p.msg_id).length} rows for ${p.msg_id}`));
    const jud = D.JUD.filter(r => r.SessionId === sess.sessionId);
    R.check(jud.length === 4 && new Set(jud.map(r => r.ItemId)).size === 4 && list.slice(0, 4).every(it => jud.some(r => r.ItemId === it.id && r.AuditAgree === true)),
      `[be-restart] GC_Judgments of the restarted session: ${jud.length} rows`);
    // the next session: restart_of = the old id, the same evaluator id
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await page.check('#evConsent');
    const np = R.posts.length;
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s2 = await S(page);
    const start = R.posts.slice(np).find(p => p.action === 'gc_start');
    R.check(s2.entry && s2.entry.restart_of === sess.sessionId && s2.evaluator_id === sess.evaluatorId, `[be-restart] new session entry.restart_of ${s2.entry && s2.entry.restart_of} evaluator ${s2.evaluator_id === sess.evaluatorId}`);
    R.check(start && start.entry.restart_of === sess.sessionId && start.evaluator_id === sess.evaluatorId, `[be-restart] gc_start entry ${start && JSON.stringify(start.entry)}`);
    await sleep(500);
    D = await sheetsNow();
    const r2 = D.SESS.find(r => r.SessionId === s2.session_id) || {};
    R.check(r2.RestartOf === sess.sessionId && r2.EvaluatorId === sess.evaluatorId, `[be-restart] GC_Sessions RestartOf "${r2.RestartOf}" EvaluatorId ${r2.EvaluatorId === sess.evaluatorId}`);
    // ?restart=1 → a BLANK start screen (the landing card, PI 「완전 초기화」); the same name typed → the same evaluator id; the next
    //   session's restart_of = the second session (kept in the record, never shown)
    await page.goto(`${BASE}/gc/?test=1&restart=1&src=e2e`);
    await cardAskRestart(R, page, 'be-restart ?restart=1');
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(400);
    const rr = (await rsGet(page, false)) || {};
    R.check((await toastText(page)) === '' && rr.of === s2.session_id && rr.ev === sess.evaluatorId && blankRec(rr),
      `[be-restart ?restart=1] toast / record ${JSON.stringify(rr)}`);
    await checkBlankStart(R, 'be-restart ?restart=1');
    await fillStart(R, 'A');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s3 = await S(page);
    R.check(s3.entry.restart_of === s2.session_id && s3.evaluator_id === sess.evaluatorId, `[be-restart ?restart=1] restart_of ${s3.entry.restart_of}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// The landing page (PI 2026-12-06): the GC card always starts over — it links to gc/?restart=1 (as the CA card) and says so while a
//   GC validation is unfinished; only the banner's 「이어서 하기」 continues. Real sessions on the mock (one device, iPhone 13):
//   a session with one confirmed judgment and one answered on the screen → the card → /gc/ with no question: a BLANK start screen
//   (PI 「완전 초기화」: nothing prefilled; eligibility + consent again), gc:state:v2 gone, the restart record; the same name typed →
//   the next session restart_of = the old one, the same evaluator (gc_start + GC_Sessions.RestartOf); the old session's confirmed
//   judgment is in GC_Judgments once. Then the banner's 「이어서 하기」 → that new session at the same place (no question), and the
//   card once more → cleared again. Then that session finished while the web app is unreachable → the card clears the finished
//   session too: no toast, its answers delivered once from the queue, a blank start screen, Part A taken again
//   unlinked (ordinal 1, no RestartOf, no LinkedSessionId, the same evaluator id).
async function runBeCard(browser) {
  const R = makeRun('be-card');
  let page = await newPage(browser, R, 'iPhone 13');
  const landing = async (label) => {
    await page.goto(`${BASE}/?src=e2e`);
    await page.waitForSelector('.pick-card.gc', { timeout: 10000 });
    await sleep(300);
    return page.evaluate(() => {
      const q = (sel) => document.querySelector(sel), h = q('#pcGcRestart');
      return { card: q('.pick-card.gc').getAttribute('href'), hint: h && !h.hidden ? h.textContent.trim() : null,
        cont: q('#resume .resume.gc a:not([data-restart])') && q('#resume .resume.gc a:not([data-restart])').getAttribute('href'),
        restart: q('#resume .resume.gc a[data-restart]') && q('#resume .resume.gc a[data-restart]').getAttribute('href') };
    });
  };
  const viaCard = async (label, oldId, evId) => {
    const L = await landing(label);
    R.check(L.card === '/gc/?restart=1&src=e2e' && L.hint === null && L.cont === '/gc/?resume=1&src=e2e' &&
      L.restart === '/gc/?restart=1&src=e2e', `[${label}] landing (no hint for a session in progress: the card asks) ${JSON.stringify(L)}`);
    await shot(R, `${label} landing`);
    await Promise.all([page.waitForURL(u => new URL(u).pathname === '/gc/'), page.click('.pick-card.gc')]);
    await cardAskRestart(R, page, label);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    const loc = await page.evaluate(() => location.search);
    R.check(!(await page.$('#resumeAsk')) && loc === '?src=e2e', `[${label}] card → question → 처음부터 다시 하기 → the start screen (address ${loc})`);
    R.check((await toastText(page)) === '', `[${label}] toast "${await toastText(page)}"`);
    const rec0 = (await rsGet(page, false)) || {};
    R.check((await lsGet(page, 'gc:state:v2')) === null && rec0.of === oldId && rec0.ev === evId && blankRec(rec0),
      `[${label}] the session cleared, restart record of the old session ${JSON.stringify(rec0)}`);
    await checkBlankStart(R, label);   // PI 「완전 초기화」: nothing prefilled
    await shot(R, `${label} start screen`);
    await fillStart(R, 'A');   // the same name → the same evaluator id (never shown)
    const np = R.posts.length;
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s2 = await S(page);
    const start = R.posts.slice(np).find(p => p.action === 'gc_start');
    R.check(s2.session_id !== oldId && s2.entry && s2.entry.restart_of === oldId && s2.evaluator_id === evId && start && start.entry.restart_of === oldId,
      `[${label}] new session restart_of ${s2.entry && s2.entry.restart_of} (gc_start ${start && start.entry.restart_of}) evaluator ${s2.evaluator_id === evId}`);
    await sleep(500);
    const D = await sheetsNow(), r2 = D.SESS.find(r => r.SessionId === s2.session_id) || {};
    R.check(r2.RestartOf === oldId && r2.EvaluatorId === evId, `[${label}] GC_Sessions RestartOf "${r2.RestartOf}"`);
    return s2;
  };
  try {
    const sess = await startQuick(R, 'A', PLANS.four.A);
    await runChoice(R, sess, 0);
    const list = sess.items.slice(0, sess.nBefore[1]);
    await answerAgree(R, sess, 0, list[0], 1, list.length);
    await clickNext(R, 'be-card 1');
    await answerAgree(R, sess, 0, list[1], 2, list.length);   // answered on the screen, not confirmed with [다음]
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 });
    await sleep(600);
    const s2 = await viaCard('be-card first', sess.sessionId, sess.evaluatorId);
    let D = await sheetsNow();
    const old = D.JUD.filter(r => r.SessionId === sess.sessionId);
    R.check(old.length === 1 && old[0].ItemId === list[0].id, `[be-card] GC_Judgments of the cleared session: ${old.length} (the confirmed judgment once)`);
    // the new session: choose model A's combination, one judgment confirmed → the banner's 「이어서 하기」 → the same place, no question
    const key2 = s2.order[0];
    await page.click(`[data-pick="${PLANS.four.A[key2]}"]`);
    await clickNext(R, 'be-card new choice');   // 「조합 k로 시작」
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.choices && Object.keys(s.choices).length === 1; }, null, { timeout: 10000 });
    await agreeBoth(page);
    await clickNext(R, 'be-card new 1');
    await sleep(600);
    const before = await S(page);
    const L = await landing('be-card continue');
    R.check(L.cont === '/gc/?resume=1&src=e2e' && L.hint === '누르면 처음부터 새로 시작합니다', `[be-card continue] landing ${JSON.stringify(L)}`);
    await Promise.all([page.waitForURL(u => new URL(u).pathname === '/gc/'), page.click('#resume .resume.gc a:not([data-restart])')]);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval', null, { timeout: 15000 });
    await sleep(500);
    const after = await S(page);
    R.check(!(await page.$('#resumeAsk')) && after.session_id === s2.session_id && after.stepIdx === before.stepIdx && after.itemId === before.itemId,
      `[be-card continue] 「이어서 하기」 → the same session ${after.session_id === s2.session_id} at the same step ${after.stepIdx}/${before.stepIdx}`);
    R.check((await toastText(page)) === '', `[be-card continue] toast "${await toastText(page)}"`);
    // the card once more: this session is cleared too; the next one restart_of = it
    const s3 = await viaCard('be-card again', s2.session_id, sess.evaluatorId);
    // a FINISHED session whose answers were not delivered (the web app unreachable) → the card clears it too (PI 2026-12-06: only
    //   「이어서 하기」 continues): the start screen, toast 「… 새로 시작합니다」, the answers delivered once from the queue, no restart_of
    const isExec = (u) => /\/gc-exec$/.test(u.pathname);
    R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
    await R.ctx.route(isExec, route => route.abort());
    await quickFinish(R, PLANS.four.A, 'be-card done');
    await sleep(600);
    const ob = await outboxOf(page);
    R.check(ob.length > 2 && ob.some(p => p.action === 'gc_finish'), `[be-card done] outbox while unreachable: ${ob.map(p => p.action)}`);
    await R.ctx.unroute(isExec);
    const L2 = await landing('be-card done');
    R.check(L2.card === '/gc/?restart=1&src=e2e' && L2.hint === '누르면 처음부터 새로 시작합니다', `[be-card done] landing ${JSON.stringify(L2)}`);
    const np = R.posts.length;
    await Promise.all([page.waitForURL(u => new URL(u).pathname === '/gc/'), page.click('.pick-card.gc')]);
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    R.check(!(await page.$('#resumeAsk')) && (await toastText(page)) === '', `[be-card done] start screen / toast "${await toastText(page)}"`);
    const rec = (await rsGet(page, false)) || {};
    R.check((await lsGet(page, 'gc:state:v2')) === null && rec.of === '' && rec.ev === sess.evaluatorId && blankRec(rec),
      `[be-card done] the finished session cleared; record ${JSON.stringify(rec)}`);
    await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 15000 }).catch(() => {});
    await sleep(1500);
    R.check((await lsGet(page, 'gc:state:v2:unsent')) === null, '[be-card done] the unsent answers were not delivered');
    const sentNow = R.posts.slice(np);
    ob.forEach(p => R.check(sentNow.filter(x => x.msg_id === p.msg_id).length === 1, `[be-card done] ${p.action} ${p.msg_id} POSTed ${sentNow.filter(x => x.msg_id === p.msg_id).length} times`));
    const D3 = await sheetsNow(), r3 = D3.SESS.find(r => r.SessionId === s3.session_id) || {};
    ob.forEach(p => R.check(D3.RAW.filter(r => r.MsgId === p.msg_id).length === 1, `[be-card done] GC_Raw rows for ${p.msg_id}`));
    R.check(r3.Status === 'completed', `[be-card done] GC_Sessions status of the finished session "${r3.Status}"`);
    // the next session (PI 「완전 초기화」): a blank start screen, Part A can be taken again — unlinked (ordinal 1), no restart_of (the
    //   finished session is not replaced), the same evaluator id for the same name (never shown); GC_Sessions agrees
    await checkBlankStart(R, 'be-card done');
    await fillStart(R, 'A');
    const np2 = R.posts.length;
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s4 = await S(page), st4 = R.posts.slice(np2).find(p => p.action === 'gc_start');
    R.check(s4.part === 'A' && !s4.linked && s4.session_ordinal === 1 && !(s4.done_parts || []).length && s4.evaluator_id === sess.evaluatorId && st4 && !st4.entry.restart_of,
      `[be-card done] next session Part ${s4.part} linked ${s4.linked} ordinal ${s4.session_ordinal} restart_of ${st4 && st4.entry.restart_of}`);
    await sleep(500);
    const D4 = await sheetsNow(), r4 = D4.SESS.find(r => r.SessionId === s4.session_id) || {}, r3b = D4.SESS.find(r => r.SessionId === s3.session_id) || {};
    R.check(!r4.RestartOf && !r4.LinkedSessionId && String(r4.SessionOrdinal) === '1' && r4.EvaluatorId === sess.evaluatorId && r3b.Status === 'completed',
      `[be-card done] GC_Sessions: RestartOf "${r4.RestartOf}" Linked "${r4.LinkedSessionId}" ordinal ${r4.SessionOrdinal}; the finished session ${r3b.Status}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// 「처음부터 다시 하기」 while the boot flush of the same answers is still in flight (slow server): every answer is POSTed once
async function runBeInflight(browser) {
  const R = makeRun('be-inflight');
  const page = await newPage(browser, R, 'desktop');
  const isExec = (u) => /\/gc-exec$/.test(u.pathname);
  try {
    const sess = await startQuick(R, 'B', PLANS.four.B);
    await runChoice(R, sess, 0);
    const list = sess.items.slice(0, sess.nBefore[1]);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 });
    R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
    await R.ctx.route(isExec, route => route.abort());
    for (let k = 1; k <= 2; k++) { await answerAgree(R, sess, 0, list[k - 1], k, list.length); await clickNext(R, `be-inflight ${k} offline`); }
    await sleep(800);
    const ob = await outboxOf(page);
    R.check(ob.length === 2 && ob.every(p => p.action === 'gc_judgment'), `[be-inflight] outbox while offline: ${ob.map(p => p.action)}`);
    await R.ctx.unroute(isExec);
    await R.ctx.route(isExec, async route => { await sleep(4000); try { await route.continue(); } catch (_) {} });
    const np = R.posts.length;
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    for (let w = 0; w < 30 && !R.posts.slice(np).some(p => p.msg_id === ob[0].msg_id); w++) await sleep(50);
    const inflight = R.posts.slice(np).filter(p => p.msg_id === ob[0].msg_id).length;
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    R.check(inflight === 1, `[be-inflight] the first answer was not on its way when 「처음부터 다시 하기」 was pressed (${inflight} POSTs)`);
    await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 30000 }).catch(() => {});
    R.check((await lsGet(page, 'gc:state:v2:unsent')) === null, '[be-inflight] unsent answers not delivered');
    await sleep(5000);   // a second POST of the same answer, if any, has arrived by now
    const sent = ob.map(p => R.posts.slice(np).filter(x => x.msg_id === p.msg_id).length);
    R.check(sent.every(n => n === 1), `[be-inflight] POSTs per answer ${JSON.stringify(sent)} (expected 1 each)`);
    const D = await sheetsNow();
    const raw = ob.map(p => D.RAW.filter(r => r.MsgId === p.msg_id).length);
    R.check(raw.every(n => n === 1), `[be-inflight] GC_Raw rows per answer ${JSON.stringify(raw)}`);
    R.check(D.JUD.filter(r => r.SessionId === sess.sessionId).length === 2, `[be-inflight] GC_Judgments rows ${D.JUD.filter(r => r.SessionId === sess.sessionId).length}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// The restart question's boot flush (review findings v7 F4 / live F7 / robust-F7): answers delivered while the question shows are
//   recorded in the stored session (persistSent: out of its outbox, into sent_ids) and in the device's sent ring gc:state:v2:sent —
//   reopening the question or 「처음부터 다시 하기」 from it never sends them again (one POST, one GC_Raw row per answer)
async function runBeAskFlush(browser) {
  const R = makeRun('be-askflush');
  const page = await newPage(browser, R, 'desktop');
  const isExec = (u) => /\/gc-exec$/.test(u.pathname);
  try {
    const sess = await startQuick(R, 'A', PLANS.four.A);
    await runChoice(R, sess, 0);
    const key = sess.order[0], list = akItems(key, sess.choice[key].combo);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 });
    R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
    await R.ctx.route(isExec, route => route.abort());
    for (let k = 1; k <= 2; k++) { await answerAgree(R, sess, 0, list[k - 1], k, list.length); await clickNext(R, `be-askflush ${k} offline`); }
    await sleep(800);
    const ob = (await outboxOf(page)).filter(p => p.action === 'gc_judgment');
    R.check(ob.length === 2, `[be-askflush] judgments in the outbox while offline: ${ob.length}`);
    await R.ctx.unroute(isExec);
    const np = R.posts.length;
    const count = () => ob.map(p => R.posts.slice(np).filter(x => x.msg_id === p.msg_id).length);
    // 1) back online, the page reopened: the question shows; its boot flush delivers both answers and records them
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    for (let w = 0; w < 100 && count().some(n => n < 1); w++) await sleep(100);
    await sleep(800);
    const st1 = JSON.parse((await lsGet(page, 'gc:state:v2')) || '{}');
    const ring = JSON.parse((await lsGet(page, 'gc:state:v2:sent')) || '[]');
    R.check(count().every(n => n === 1), `[be-askflush] boot flush POSTs per answer ${JSON.stringify(count())}`);
    R.check(!(st1.outbox || []).some(x => ob.some(p => p.msg_id === x.msg_id)) && ob.every(p => (st1.sent_ids || []).includes(p.msg_id)),
      `[be-askflush] the stored session still holds the delivered answers (outbox ${(st1.outbox || []).length})`);
    R.check(ob.every(p => ring.includes(p.msg_id)), '[be-askflush] the delivered answers are not in the sent ring gc:state:v2:sent');
    R.check(await page.evaluate(() => window.__GC_APP__.asking()), '[be-askflush] the question did not stay while its boot flush ran');
    // 2) the question again (reopened without choosing): nothing is sent again
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    await sleep(2500);
    R.check(count().every(n => n === 1), `[be-askflush] reopening the question re-sent answers ${JSON.stringify(count())}`);
    // 3) 「처음부터 다시 하기」 from the question: the confirm names no unsent answer, the queue gets none of them, nothing is re-sent
    const nd = R.dialogs.length;
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    await sleep(1500);
    R.check(R.dialogs.length === nd + 1 && R.dialogs[nd].msg === T('gc.confirm.restart'), `[be-askflush] restart confirm ${JSON.stringify(R.dialogs.slice(nd))}`);
    const q = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check(!q.some(x => ob.some(p => p.msg_id === x.msg_id)) && count().every(n => n === 1),
      `[be-askflush] after the restart: queued ${q.map(x => x.action)} POSTs ${JSON.stringify(count())}`);
    const D = await sheetsNow();
    const raw = ob.map(p => D.RAW.filter(r => r.MsgId === p.msg_id).length);
    R.check(raw.every(n => n === 1), `[be-askflush] GC_Raw rows per answer ${JSON.stringify(raw)}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

async function runBeLiveV6(browser) {
  const R = makeRun('be-live-v6');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveStart(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.waitForTimeout(300);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.asking, null, { timeout: 15000 });
    await passResumeAsk(R, 'be-live-v6', { where: T('gc.resume.at.item', { n: 3 }), line: v6Line(2), changed: true });
    await v6Resumed(R, s0, 'be-live-v6 resumed');
    await v6AnswerOne(R, 'be-live-v6 judgment 3');
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    let D = await sheetsNow();
    const jud = D.JUD.filter(r => r.SessionId === s0.session_id);
    R.check(jud.length === 3 && jud.every(r => r.SetId === 'v6' && r.Kind === 'main' && blank(r.ClientMismatch) && r.RaterAgree === true && r.AuditAgree === true),
      `[be-live-v6] v6 rows ${JSON.stringify(jud.map(r => [r.SetId, r.Kind, r.ClientMismatch, r.RaterAgree]))}`);
    const row0 = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row0.SetId === 'v6' && row0.Kind === 'main' && Number(row0.ItemsDone) === 3 && Number(row0.ItemsTotal) === 36, `[be-live-v6] v6 GC_Sessions ${row0.SetId} ${row0.Kind} ${row0.ItemsDone}/${row0.ItemsTotal}`);
    const np = R.posts.length;
    const s = await restartToV7(R, 'test=1', 'be-live-v6 restart');
    const start = R.posts.slice(np).find(p => p.action === 'gc_start');
    R.check(s.entry.restart_of === s0.session_id && s.evaluator_id === s0.evaluator_id && start && start.entry.restart_of === s0.session_id,
      `[be-live-v6] v7 session restart_of ${s.entry.restart_of} evaluator ${s.evaluator_id === s0.evaluator_id}`);
    await sleep(500);
    D = await sheetsNow();
    const r2 = D.SESS.find(r => r.SessionId === s.session_id) || {};
    R.check(r2.RestartOf === s0.session_id && r2.EvaluatorId === s0.evaluator_id && r2.Kind === 'audit_check' && r2.SetId === SET, `[be-live-v6] GC_Sessions of the v7 session: RestartOf "${r2.RestartOf}" Kind ${r2.Kind}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// finding live F6: a v6 test session of the live code with an answer it could not send (web app unreachable), then the working tree
// with a slow web app: 「처음부터 다시 하기」 while the boot flush of that answer is on its way → the page reloads into the v7 start screen
// only after that request (leaveAfterFlush), and every payload of the outbox is POSTed once (GC_Raw one row each)
async function runBeLiveInflight(browser) {
  const R = makeRun('be-live-inflight');
  const page = await newPage(browser, R, 'desktop');
  const isExec = (u) => /\/gc-exec$/.test(u.pathname);
  try {
    const s0 = await liveStart(R, 'test=1');
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    R.ignoreConsole = /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i;
    await R.ctx.route(isExec, route => route.abort());
    await page.click('#gcQ1 [data-q1="1"]');
    await page.waitForSelector('#gcQ2 [data-q2="1"]');
    await page.click('#gcQ2 [data-q2="1"]');
    await clickNext(R, 'be-live-inflight judgment 3 offline');
    await sleep(800);
    const ob = await outboxOf(page);
    R.check(ob.some(p => p.action === 'gc_judgment'), `[be-live-inflight] the live code's outbox while offline: ${ob.map(p => p.action)}`);
    await R.ctx.unroute(isExec);
    await R.ctx.unroute(R.liveRoute);
    await R.ctx.route(isExec, async route => { await sleep(4000); try { await route.continue(); } catch (_) {} });
    const np = R.posts.length;
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    for (let w = 0; w < 40 && !R.posts.slice(np).some(p => p.msg_id === ob[0].msg_id); w++) await sleep(50);
    const inflight = R.posts.slice(np).filter(p => p.msg_id === ob[0].msg_id).length;
    await page.click('#restartBtn');
    await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v7' && !!document.getElementById('eligCard'), null, { timeout: 25000 });
    R.check(inflight === 1, `[be-live-inflight] the first payload was not on its way when 「처음부터 다시 하기」 was pressed (${inflight} POSTs)`);
    R.check(!!(await page.$('#changedNote')), '[be-live-inflight] the v7 start screen has no method-changed notice');
    await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 40000 }).catch(() => {});
    R.check((await lsGet(page, 'gc:state:v2:unsent')) === null, '[be-live-inflight] unsent payloads not delivered');
    await sleep(5000);   // a second POST of the same payload, if any, has arrived by now
    const sent = ob.map(p => R.posts.slice(np).filter(x => x.msg_id === p.msg_id).length);
    R.check(sent.every(n => n === 1), `[be-live-inflight] POSTs per payload ${JSON.stringify(sent)} (expected 1 each; ${ob.map(p => p.action)})`);
    const D = await sheetsNow();
    const raw = ob.map(p => D.RAW.filter(r => r.MsgId === p.msg_id).length);
    R.check(raw.every(n => n === 1), `[be-live-inflight] GC_Raw rows per payload ${JSON.stringify(raw)}`);
    R.check(D.JUD.filter(r => r.SessionId === s0.session_id).length === 3, `[be-live-inflight] GC_Judgments rows of the v6 session ${D.JUD.filter(r => r.SessionId === s0.session_id).length} (expected 3)`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// finding RS1 (fix round 3): two windows on the same 'Part B 이어서 검증하기' start screen (a real continuation draft). Window 2 starts
// while its order request is slow (4 s); window 1 reopens because the draft was removed (its gc.js arrives 1.5 s late, so the start
// is stored by then) → it waits ('다른 탭(창)에서 검증을 시작하고 있습니다') instead of turning the start back into a draft, then shows
// the restart question about the started session. Window 2 never stops, reaches model A's choice and keeps working; the draft is
// gone; GC_Sessions has one row for the continuation (LinkedSessionId = the draft's previous session)
async function runBeStartRace(browser) {
  const R = makeRun('be-start-race');
  const p1 = await newPage(browser, R, 'desktop');
  try {
    const linked = require('crypto').randomUUID(), ev = require('crypto').randomUUID();
    const draft = { eligible: 'yes', name: 'E2E 검증자', fields: Object.fromEntries(GC_CONFIG.PROFILE_FIELDS.map(f => [f.id, f.options[1]])), missing: [],
      part: 'B', consent: true, consent_at: new Date().toISOString(), consent_inherited: true, linked, done_parts: ['A'], evaluator_id: ev,
      prev_patients: [], prev_outs: [], pending: [], set_id: SET };
    await p1.goto(`${BASE}/robots.txt`);
    await p1.evaluate((d) => localStorage.setItem('gc:draft:v2', JSON.stringify(d)), draft);
    const p2 = watchPage(R, await R.ctx.newPage());
    for (const p of [p1, p2]) {
      await p.goto(`${BASE}/gc/?test=1&src=e2e`);
      await p.waitForSelector('#evaluatorCard', { timeout: 15000 });
    }
    R.page = p1;
    await checkPicker(R, { selected: 'B', done: ['A'], label: 'be-start-race window 1' });
    await p1.route(u => /\/gc\/gc\.js$/.test(u.pathname), async route => { await sleep(1500); try { await route.continue(); } catch (_) {} });
    const isExec = (u) => /\/gc-exec$/.test(u.pathname);
    await p2.route(isExec, async route => {
      let body = {};
      try { body = JSON.parse(route.request().postData() || '{}'); } catch (_) {}
      if (body.action === 'gc_start') await sleep(4000);
      try { await route.continue(); } catch (_) {}
    });
    R.page = p2;
    await p2.click('#startBtn');
    const waited = await p1.waitForSelector('#waitStartCard', { timeout: 8000 }).then(() => true, () => false);
    R.check(waited, '[be-start-race] window 1 did not wait for window 2\'s start');
    if (waited) { R.page = p1; await checkScreen(R, 'be-start-race wait'); await shot(R, 'be-start-race wait'); R.page = p2; }
    await p2.waitForFunction(() => { const s = window.__GC_APP__ && window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 }).catch(() => {});
    const s2 = await S(p2);
    const asked = await p1.waitForSelector('#resumeAsk', { timeout: 15000 }).then(() => true, () => false);
    R.check(!!s2 && s2.screen === 'eval' && s2.linked === linked && s2.session_ordinal === 2 && s2.evaluator_id === ev && JSON.stringify(s2.done_parts) === '["A"]',
      `[be-start-race] window 2's session ${s2 ? `screen ${s2.screen} linked ${s2.linked === linked} ordinal ${s2.session_ordinal} evaluator ${s2.evaluator_id === ev}` : 'none'}`);
    R.check(asked, '[be-start-race] window 1 does not ask about the started session after the wait');
    const st = JSON.parse((await lsGet(p1, 'gc:state:v2')) || 'null');
    R.check(!!st && !!s2 && st.session_id === s2.session_id && st.screen === 'eval' && (await lsGet(p1, 'gc:draft:v2')) === null,
      `[be-start-race] stored: ${st ? `${st.session_id === (s2 || {}).session_id ? 'window 2\'s session' : 'another session'} ${st.screen}` : 'nothing'}, draft ${(await lsGet(p1, 'gc:draft:v2')) ? 'kept' : 'gone'}`);
    // window 2 keeps working: model A's combination and one judgment
    await p2.unroute(isExec).catch(() => {});
    await p2.click('[data-pick="1"]');
    await clickNext(R, 'be-start-race pick');
    await agreeBoth(p2);
    await clickNext(R, 'be-start-race judgment 1');
    await sleep(800);
    R.check(!(await p2.$('#staleCard')) && ((await S(p2)) || {}).k === 2, `[be-start-race] window 2 stopped or did not go on (step ${((await S(p2)) || {}).k})`);
    await p2.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    await sleep(500);
    const D = await sheetsNow();
    const rows = D.SESS.filter(r => r.LinkedSessionId === linked);
    R.check(rows.length === 1 && !!s2 && rows[0].SessionId === s2.session_id && Number(rows[0].SessionOrdinal) === 2,
      `[be-start-race] GC_Sessions rows of the continuation: ${rows.length} (${rows.map(r => r.SessionId === (s2 || {}).session_id ? 'window 2' : r.SessionId).join(', ')})`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// the safety net against the deployed backend v8 (answers without `backend`, audit_check payloads not stored)
async function runBeSafety(browser) {
  const R = makeRun('be-safety');
  const page = await newPage(browser, R, 'desktop');
  R.ignoreConsole = /gc-exec/i;
  try {
    const sim = await getJson(BASE + '/__gcbackend?v=8');
    R.check(sim.v === 8 && /gc-backend-v8/.test(sim.backend), `[be-safety] mock flag ${JSON.stringify(sim)}`);
    const sess = await startQuick(R, 'B', PLANS.four.B);
    let s = await S(page);
    R.check(s.seq_source === 'local' && s.net.last_error === T('gc.net.oldBackend'), `[be-safety] gc_start against v8: seq_source ${s.seq_source} last_error "${s.net.last_error}"`);
    await runChoice(R, sess, 0);
    const list = sess.items;
    for (let k = 1; k <= 2; k++) { await answerAgree(R, sess, 0, list[k - 1], k, list.length); await clickNext(R, `be-safety ${k}`); }
    await sleep(1200);
    const ob = await outboxOf(page);
    s = await S(page);
    R.check(JSON.stringify(ob.map(p => p.action)) === JSON.stringify(['gc_start', 'gc_progress', 'gc_judgment', 'gc_judgment']) && s.net.status === 'fail' && s.net.last_error === T('gc.net.oldBackend'),
      `[be-safety] outbox ${ob.map(p => p.action)} net ${JSON.stringify(s.net)}`);
    let D = await sheetsNow();
    R.check(!D.SESS.some(r => r.SessionId === sess.sessionId) && !D.JUD.some(r => r.SessionId === sess.sessionId) && !D.CH.some(r => r.SessionId === sess.sessionId) &&
      !D.RAW.some(r => r.SessionId === sess.sessionId), `[be-safety] rows stored by the v8 simulation`);
    // the v8 mock saw: the order request (a gc_start that is not kept — the site falls back to a local order and queues a new
    // gc_start), then on every try the first payload in the outbox (flush() stops at the first failure; the others wait behind it)
    const dropped = (await getJson(BASE + '/__gcbackend')).dropped.filter(d => d.session_id === sess.sessionId);
    const lost = dropped.filter(d => !ob.some(p => p.msg_id === d.msg_id));
    R.check(dropped.length >= 2 && lost.length === 1 && lost[0].action === 'gc_start' && dropped[0].msg_id === lost[0].msg_id &&
      dropped.slice(1).every(d => d.msg_id === ob[0].msg_id), `[be-safety] the v8 mock saw ${JSON.stringify(dropped.map(d => d.action + ':' + d.msg_id.slice(0, 4)))} (outbox ${JSON.stringify(ob.map(p => p.action + ':' + p.msg_id.slice(0, 4)))})`);
    // back to v9: delivered once from the outbox
    await getJson(BASE + '/__gcbackend?v=9');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    s = await S(page);
    R.check(s.outbox === 0 && s.net.status === 'ok' && !s.net.last_error, `[be-safety] after v9: outbox ${s.outbox} net ${JSON.stringify(s.net)}`);
    D = await sheetsNow();
    ob.forEach(p => R.check(D.RAW.filter(r => r.MsgId === p.msg_id).length === 1, `[be-safety] GC_Raw rows for ${p.action} ${p.msg_id}: ${D.RAW.filter(r => r.MsgId === p.msg_id).length}`));
    const row = D.SESS.find(r => r.SessionId === sess.sessionId) || {};
    R.check(row.SeqSource === 'local' && Number(row.ChoicesN) === 1 && D.CH.filter(r => r.SessionId === sess.sessionId).length === 1 &&
      D.JUD.filter(r => r.SessionId === sess.sessionId).length === 2, `[be-safety] rows after v9: GC_Sessions ${row.SeqSource} ChoicesN ${row.ChoicesN}`);
    // v9.2 (the backend before the two-question columns of backend v9.3): its answer to an audit_check payload does not count as
    //   delivered — the judgment stays in the outbox with gc.net.oldBackend (gc.js backendOk ≥ v9.3); once the answer carries v9.3
    //   again it is delivered, logged once in GC_Raw
    let n92 = 0;
    const exec92 = (u) => /\/gc-exec$/.test(u.pathname);
    await page.route(exec92, (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      n92++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, backend: BACKEND_V92 }) });
    });
    await answerAgree(R, sess, 0, list[2], 3, list.length);
    await clickNext(R, 'be-safety 3 (v9.2)');
    await sleep(1500);
    const ob92 = await outboxOf(page);
    s = await S(page);
    R.check(n92 >= 1 && ob92.length === 1 && ob92[0].action === 'gc_judgment' && ob92[0].judgment.item_id === list[2].id && s.net.status === 'fail' &&
      s.net.last_error === T('gc.net.oldBackend'), `[be-safety v9.2] ${n92} POSTs answered "${BACKEND_V92}": outbox ${ob92.map(p => p.action)} net ${JSON.stringify(s.net)}`);
    D = await sheetsNow();
    R.check(!D.RAW.some(r => ob92[0] && r.MsgId === ob92[0].msg_id) && D.JUD.filter(r => r.SessionId === sess.sessionId).length === 2,
      `[be-safety v9.2] the judgment reached the sheets through the v9.2 answer`);
    await page.unroute(exec92);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    s = await S(page);
    D = await sheetsNow();
    R.check(s.outbox === 0 && s.net.status === 'ok' && !s.net.last_error && D.RAW.filter(r => r.MsgId === ob92[0].msg_id).length === 1 &&
      D.JUD.filter(r => r.SessionId === sess.sessionId).length === 3,
    `[be-safety v9.2 → v9.3] outbox ${s.outbox} net ${JSON.stringify(s.net)} GC_Raw ${D.RAW.filter(r => r.MsgId === ob92[0].msg_id).length} GC_Judgments ${D.JUD.filter(r => r.SessionId === sess.sessionId).length}`);
    // v8 again: a restart keeps the unsent answer in gc:state:v2:unsent until v9
    await getJson(BASE + '/__gcbackend?v=8');
    await answerAgree(R, sess, 0, list[3], 4, list.length);
    await clickNext(R, 'be-safety 4');
    await sleep(1000);
    const ob2 = await outboxOf(page);
    R.check(ob2.length === 1 && ob2[0].action === 'gc_judgment', `[be-safety] outbox ${ob2.map(p => p.action)}`);
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    const nd = R.dialogs.length;
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 8000 });
    R.check(R.dialogs[nd] && R.dialogs[nd].msg === T('gc.confirm.restart'), `[be-safety] confirm (no unsent line — PI 2026-12-06) "${R.dialogs[nd] && R.dialogs[nd].msg}"`);
    await sleep(1500);
    const un = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check(un.length === 1 && un[0].msg_id === ob2[0].msg_id, `[be-safety] gc:state:v2:unsent while v8: ${un.length}`);
    await getJson(BASE + '/__gcbackend?v=9');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 15000 }).catch(() => {});
    R.check((await lsGet(page, 'gc:state:v2:unsent')) === null, `[be-safety] unsent answer not delivered after v9`);
    D = await sheetsNow();
    R.check(D.RAW.filter(r => r.MsgId === ob2[0].msg_id).length === 1 && D.JUD.filter(r => r.SessionId === sess.sessionId).length === 4,
      `[be-safety] the unsent answer: GC_Raw ${D.RAW.filter(r => r.MsgId === ob2[0].msg_id).length} GC_Judgments ${D.JUD.filter(r => r.SessionId === sess.sessionId).length}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  finally { try { await getJson(BASE + '/__gcbackend?v=9'); } catch (_) {} }
  await R.ctx.close();
  return R;
}

// preview runs that also open REAL links of the active set: meaningful only while the server's gc_set is v7 (else SKIPPED)
// ('tabs-race' starts real ?test=1 sessions with the v7 flow: it stopped at its first step on a v11 server — added 2026-12-22)
const REAL_SET_RUNS = ['lc1', 'card-new', 'preview-guard', 'live-done', 'live-draft', 'restart-info', 'draft-guard', 'tabs-race'];

// ---------------------------------------------------------------------------------------------------------------------------
(async () => {
  const t0 = Date.now();
  if (BACKEND) {   // real sessions run on the server's active GC set: meaningful only while that is v7
    let act = null;
    try { act = await getJson(BASE + '/cases/active.json'); } catch (e) { console.error(`cannot read ${BASE}/cases/active.json: ${e.message}`); process.exit(1); }
    const gs = act.gc_set || act.set;
    if (gs !== SET) { console.log(`SKIPPED: --backend needs a mock whose cases/active.json gc_set is ${SET} (this server: ${gs}).`); process.exit(0); }
    const sim = await getJson(BASE + '/__gcbackend').catch(() => null);
    if (!sim || sim.v === undefined) { console.error('the mock has no /__gcbackend flag (tools/mock_gas_server.js of the working tree is needed)'); process.exit(1); }
  }
  console.log(`GC v7 e2e — ${BACKEND ? 'backend' : 'preview'} mode, ${BASE}, live ${LIVE_REV}, screenshots → ${OUT}`);
  if (!BACKEND) {
    const R0 = runPeerRules();
    console.log(`■ peer-rules: ${R0.passed} passed, ${R0.failed} failed`);
  }
  const browser = await chromium.launch();
  const base = { walkChoice: (u) => u === 0 };
  const RUNS = BACKEND ? {
    'be-a-b': () => runBeAB(browser), 'be-restart': () => runBeRestart(browser), 'be-card': () => runBeCard(browser), 'be-inflight': () => runBeInflight(browser),
    'be-askflush': () => runBeAskFlush(browser), 'be-live-v6': () => runBeLiveV6(browser), 'be-live-inflight': () => runBeLiveInflight(browser),
    'be-start-race': () => runBeStartRace(browser)
  } : {
    'a-b-iphone': () => chain(browser, 'a-b-iphone', 'iPhone 13', {}, 'A', 'B', {
      A: { ...base, keys: (u) => u === 0, rx: (u, c) => (u === 0 ? [1, 2] : u === 2 ? [c] : []), pre: (u, c) => (u === 3 ? [c === 1 ? 2 : 1] : []),
        resumeAt: { u: 1, k: 2 }, revisit: (u) => u === 0, backAt: { u: 2, k: 2 }, recapEdit: true },
      B: { rx: (u) => (u === 1 ? [2] : []) }
    }, { urlPart: 'A', tour: true, restartDone: true, offset: 0 }),
    'b-a-desktop': () => chain(browser, 'b-a-desktop', 'desktop', {}, 'B', 'A', {
      B: { ...base, rx: (u, c) => (u === 2 ? [1, 2, 3] : []), choiceResume: (u) => u === 2, revisit: (u) => u === 3, backAt: { u: 0, k: 2 }, keys: (u) => u === 1,
        toggles: () => true, togglesAll: true },
      A: { pre: (u, c) => (u === 1 ? [c === 3 ? 1 : 3] : []), toggles: () => true, togglesAll: true }
    }, { urlPart: 'B', offset: 1 }),
    'se-dark': () => chain(browser, 'se-dark', 'iPhone SE', { colorScheme: 'dark' }, 'A', 'B', {
      A: { ...base, rx: (u) => (u === 0 ? [3] : []), revisit: (u) => u === 1 },
      B: { finalReload: true, recapEdit: true, backAt: { u: 3, k: 2 } }
    }, { urlPart: 'A', offset: 2 }),
    ipad: () => runIpad(browser),
    en: () => runEn(browser),
    restart: () => runRestart(browser),
    tabs: () => runTabs(browser),
    bfcache: () => runBfcache(),
    'cont-restart': () => runContRestart(browser), 'card-new': () => runCardNew(browser), 'ghost-tap': () => runGhostTap(browser), 'lc1': () => runLc1(browser),
    'preview-guard': () => runPreviewGuard(browser),
    'live-v6': () => runLiveV6(browser),
    unpark: () => runUnpark(browser),
    'live-done': () => runLiveDone(browser),
    'live-draft': () => runLiveDraft(browser),
    'restart-info': () => runRestartInfo(browser),
    'tabs-race': () => runTabsRace(browser),
    'draft-guard': () => runDraftGuard(browser),
    peers: () => peersChain(browser, 'peers', 'iPhone 13', {}, { urlPart: 'A', offset: 3 }),
    'peers-se': () => peersChain(browser, 'peers-se', 'iPhone SE', { colorScheme: 'dark' }, { urlPart: 'A', offset: 4 }),
    'peers-desk': () => peersChain(browser, 'peers-desk', 'desktop', {}, { urlPart: 'A', offset: 5, kbd: true }),
    'peers-en': () => runPeersEn(browser)
  };
  const known = Object.keys(RUNS).concat(BACKEND ? ['be-safety'] : ['peer-rules']);   // peer-rules (static) runs first in every preview run
  const unknown = (ONLY || []).filter(n => !known.includes(n));
  if (unknown.length) {   // a mistyped name must not end as "0 passed, 0 failed"
    console.error(`unknown run(s) for ${BACKEND ? 'backend' : 'preview'} mode: ${unknown.join(', ')} (runs: ${known.join(', ')})`);
    await browser.close();
    process.exit(1);
  }
  let names = Object.keys(RUNS).filter(n => !ONLY || ONLY.includes(n));
  if (QUICK && !ONLY) names = names.filter(n => ['a-b-iphone', 'restart', 'be-a-b', 'be-restart'].includes(n));
  if (!BACKEND) {   // these runs open REAL links (?test=1, ?part=B, the landing card), which load the server's active GC set
    let gs = null;
    try { const act = await getJson(BASE + '/cases/active.json'); gs = act.gc_set || act.set; } catch (e) { console.error(`cannot read ${BASE}/cases/active.json: ${e.message}`); await browser.close(); process.exit(1); }
    if (gs !== SET) {
      const skip = names.filter(n => REAL_SET_RUNS.includes(n));
      skip.forEach(n => console.log(`SKIPPED ${n}: it needs a mock whose cases/active.json gc_set is ${SET} (this server: ${gs})`));
      names = names.filter(n => !REAL_SET_RUNS.includes(n));
    }
  }
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(JOBS, names.length) }, async () => {
    while (i < names.length) {
      const n = names[i++];
      const t = Date.now();
      console.log(`▶ ${n}`);
      const R = await RUNS[n]();
      console.log(`■ ${n}: ${R.passed} passed, ${R.failed} failed (${Math.round((Date.now() - t) / 1000)} s)`);
    }
  }));
  // the old-backend simulation changes the mock for every session: alone, after the other runs
  if (BACKEND && (!ONLY || ONLY.includes('be-safety'))) {
    console.log('▶ be-safety');
    const t = Date.now(), R = await runBeSafety(browser);
    console.log(`■ be-safety: ${R.passed} passed, ${R.failed} failed (${Math.round((Date.now() - t) / 1000)} s)`);
  }
  await browser.close();
  // coverage over the three preview chains (the answers as finally sent): every combination of every model (24), every judgment (118);
  //   question 1: agreed and every verdict option per AI-rater verdict, every rater reason (기타 included), several at once; question 2:
  //   agreed and every reason per audit kind (기타 included), several at once; both conflict notices; changed answers; toggles
  if (!BACKEND && COVER_RUNS.every(n => COVER.chains.has(n))) {
    const R = makeRun('coverage');
    const blocks = [];
    Object.keys(G.units).forEach(k => [1, 2, 3].forEach(c => { if (!COVER.blocks.has(`${k}:C${c}`)) blocks.push(`${k}:C${c}`); }));
    R.check(!blocks.length && COVER.blocks.size === 3 * Object.keys(G.units).length, `combinations never chosen: ${blocks.join(', ')} (${COVER.blocks.size} chosen)`);
    const items = Object.keys(ITEM).filter(id => !COVER.items.has(id));
    R.check(!items.length, `${items.length} of ${Object.keys(ITEM).length} judgments never answered: ${items.slice(0, 5).join(', ')}`);
    const rCodes = GC_CONFIG.RATER_REASONS.map(r => r.id).filter(c => !COVER.raterCodes.has(c));
    R.check(!rCodes.length, `rater reasons never sent: ${rCodes.join(', ')}`);
    const q1Want = [];
    new Set(Object.values(ITEM).map(it => it.rater.verdict)).forEach(rv => ['agree'].concat(q1Opts({ rater: { verdict: rv } })).forEach(o => q1Want.push(`${rv}:${o}`)));
    const q1Miss = q1Want.filter(x => !COVER.q1.has(x));
    R.check(!q1Miss.length, `question-1 answers never sent (AI-rater verdict:answer): ${q1Miss.join(', ')}`);
    const pairs = [];
    Object.entries(GC_CONFIG.AUDIT_REASONS).forEach(([kind, list]) => ['agree'].concat(list.map(r => r.id)).forEach(c => { if (!COVER.auditPairs.has(`${kind}:${c}`)) pairs.push(`${kind}:${c}`); }));
    R.check(!pairs.length, `question-2 answers never sent (kind:answer): ${pairs.join(', ')}`);
    R.check(COVER.multiR >= 3 && COVER.multiA >= 3, `several reasons at once: question 1 ${COVER.multiR}, question 2 ${COVER.multiA} judgments (expected ≥ 3 each)`);
    R.check(COVER.notes.has('verdict') && COVER.notes.has('basis'), `conflict notices sent: ${[...COVER.notes]} (expected verdict and basis)`);
    R.check(COVER.flips >= 5 && (COVER.preDiff || 0) >= 3, `changed answers: ${COVER.flips} judgments, question 1 changed after the audit opened ${COVER.preDiff || 0}`);
    R.check(COVER.tglItems.size >= 30, `toggles exercised on ${COVER.tglItems.size} judgments`);
    // the evidence against the oracle (E2 / E3): every judgment before and after question 1, both ③ → ② pointers clicked, the S3
    //   judgments (지침 기준 quotes) and S1 judgments (prescription-table quotes) rendered with the audit open, S3's quote in 「감점 기준」
    const evMiss = Object.keys(ITEM).filter(id => !COVER.ev.has(id + ':pre') || !COVER.ev.has(id + ':post'));
    R.check(!evMiss.length, `evidence not checked before and after question 1 on ${evMiss.length} judgments: ${evMiss.slice(0, 5).join(', ')}`);
    R.check(COVER.go.has('crit') && COVER.go.has('r'), `③ → ② pointers clicked: ${[...COVER.go].join(', ')} (expected crit and r)`);
    const s3 = EV_S3.filter(id => COVER.ev.has(id + ':post')), s1 = EV_S1.filter(id => COVER.ev.has(id + ':post'));
    R.check(EV_S3.length >= 5 && s3.length === EV_S3.length, `judgments with a 지침 기준 quote rendered with the audit open: ${s3.length} of ${EV_S3.length}`);
    R.check(EV_S1.length >= 3 && s1.length === EV_S1.length, `judgments with a prescription-table quote rendered with the audit open: ${s1.length} of ${EV_S1.length}`);
    R.check(COVER.s3crit, `the 지침 기준 quote of ${EV_S3_CRIT} was never checked as a labelled ② 「인용 출처」 entry`);
    console.log(`coverage: ${COVER.blocks.size} combinations, ${COVER.items.size}/${Object.keys(ITEM).length} judgments, rater reasons ${COVER.raterCodes.size}/${GC_CONFIG.RATER_REASONS.length}, ` +
      `question-1 answers ${q1Want.length - q1Miss.length}/${q1Want.length} (${[...COVER.q1].sort().join(' ')}), kind × question-2 answers ${COVER.auditPairs.size}/${pairs.length + COVER.auditPairs.size}, ` +
      `several reasons q1 ${COVER.multiR} / q2 ${COVER.multiA}, notices ${[...COVER.notes]}, changed ${COVER.flips} (q1 after the audit ${COVER.preDiff || 0}), toggles on ${COVER.tglItems.size} judgments, ` +
      `evidence checked ${COVER.ev.size}/${2 * Object.keys(ITEM).length} screens (pre + post), pointers ${[...COVER.go].join('+')}, S3 ${EV_S3.length} / S1 ${EV_S1.length} judgments, S3 label kept ${COVER.s3crit}`);
  }
  console.log('\n==== summary ====');
  let P = 0, F = 0;
  RESULTS.forEach(R => {
    P += R.passed; F += R.failed;
    console.log(`${R.name}: ${R.passed} passed, ${R.failed} failed`);
    R.fails.slice(0, 40).forEach(m => console.log('   ✗ ' + m));
    if (R.fails.length > 40) console.log(`   … ${R.fails.length - 40} more`);
    R.notes.slice(0, 5).forEach(m => console.log('   note: ' + m));
    if (R.refN) console.log(`   reference pop-ups opened: ${R.refN} (types: ${Array.from(R.refTypes || []).join(', ')})`);
  });
  console.log(`\nTOTAL ${P} passed, ${F} failed — ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(F ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
