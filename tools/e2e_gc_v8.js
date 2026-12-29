#!/usr/bin/env node
/**
 * End-to-end test of GC set v8 (kind audit_check, screen 'ak8', verdict_style 'deduct', site gc-v8.0 = APP_VERSION
 * 2026-12-07.gc-v8.0, instrument ak8, backend v9.4). Every expectation is derived from the set's data (gc/data/sets/v8/gc_items.js,
 * data/sets/v8/cases.js, data/sets/v8/design.js) and the i18n dictionaries — nothing about the items is hard-coded.
 *
 *   node tools/mock_gas_server.js 8801 &
 *   node tools/e2e_gc_v8.js [baseUrl=http://localhost:8801] [outDir] [--jobs=4] [--only=run,run] [--live=a0d055d]
 *   node tools/e2e_gc_v8.js <baseUrl of a mock whose cases/active.json gc_set is v8> [outDir] --backend [--live=…]
 *
 * The backend mode needs a copy of the repository whose cases/active.json says "gc_set": "v8" (built with tools/build_cases.py) served
 * by its own mock (never change cases/active.json of the working tree for this). With a mock whose gc_set is not v8 it prints SKIPPED.
 *
 * --live=<git rev> (default a0d055d = the live site of 2026-12-07, GC set v7, site gc-v7.1): the runs 'live-v7' and 'be-live-v7'
 * serve that revision's gc/index.html, gc/gc.js, gc/gc.css, gc/gc-config.js, i18n/gc.js and assets/features.js (git show; through
 * Playwright routes, the ENDPOINT rewritten to the mock) to create a v7 session the way the live site stores it, then open the working
 * tree's /gc/ on the same browser storage.
 *
 * Preview mode (default; any mock): sessions run through /gc/?preview=v8 and the test fails on any request to the GC web app. The
 * order of a preview session is drawn by crypto.getRandomValues (gc.js randInt); an init script makes that draw return the run's
 * sequence (sessionStorage 'e2e:seq') so that the four Latin-square orders of both Parts are all taken (no site change).
 * Runs (in parallel with --jobs; --only=<names>):
 *   tr-data   (static) the data the screens rely on: every English guideline passage of a v8 element has a Korean translation of the
 *             right shape (sentence spans inside the passage, one Korean sentence per span; Korean HIRA passages need none), the
 *             combinations are not all in display order already (so the 신규 → 유지 → 감량 → 중단 checks are meaningful), 'Met' /
 *             'Not met' occur only in texts that screenTerms rewrites (AI rater reasons / audit opinions).
 *   a0-iphone · a1-se-dark · a2-ipad-dark · a3-desk   Part A with sequence s (0–3), then 'Part B 이어서 검증하기' with sequence s+1
 *             — iPhone 13 (390 px) light, iPhone SE (320 px) dark (prefers-color-scheme), iPad (gen 7) dark (theme setting),
 *             desktop 1366 light. The combination of each answer is ((s + its place in the Part's first sequence) mod 3) + 1, so the four
 *             runs together take all three combinations of every answer of both Parts: every one of the 96 judgments is checked.
 *             Start screen (Part cards: label, no count line, 'P051 · P011 · CDSS 모델 2개 · 약 40분' from the design's minutes; the
 *             how-box; the legend in 감점 / 감점 없음 words); the session order = the forced sequence; per answer the choice screen
 *             (pill '{patient} · 모델 {letter} · u/4', letters per model — the same letter for both patients —, the full patient record
 *             on the first answer of each patient and the key summary on the second, cards with drug chips and 「처방 자세히」 tables in
 *             the order 신규 → 유지 → 감량 → 중단, dock, top bar '모델 A · P051 · 1/4 · 조합 고르기'); every judgment of the chosen
 *             combination: ① regimen chips (same order), question, answer marks (AI rater yellow; the AI audit's green once question 1
 *             is answered), 「전체 답변 보기」 (a dialog: title, Phase 1 + 2.1…5.4 in numeric order, the regimen in rx order, the
 *             current question tagged 「이 문항」 and scrolled into view, Escape / close button, the focus back on the button, at 320 px
 *             without sideways scroll, opened.full_answer); ② verdict in 감점 words, element, type, reason (screenTerms + 감점 words),
 *             「① 답변에 표시되지 않은 인용」, toggles [감점 기준] [인용 출처 n] (n = entries, only from 2; exclusive), the criterion as
 *             bullets (the text = the criterion, the AI rater's marks only — never the audit's, also after question 1), 「인용 출처」
 *             entries (guideline passages: 국문 번역 above 원문, the Korean sentences whose English span holds a quote marked, long
 *             passages shortened to the marked sentences + 「전체 문단」), the element's guideline sources dialog (KO + EN, no 'AI 추정');
 *             질문 1 (agree / disagree → the correct verdict in 감점 words + reasons); ③ locked until question 1 is complete, then mark,
 *             line, type, opinion, its own [감점 기준] (both sides' marks) and [인용 출처 n] (the audit's entries — also the passages ②
 *             shows, with the AI rater's quotes yellow and the audit's green; no 「② 「…」에 표시」 pointer), 질문 2; peer markers of
 *             judgments that cite others (pop-up: criterion bullets, no Met). Never 'Met' / 'Not met' anywhere on the page (hidden text
 *             and attributes included), blinding, no horizontal scroll, no top-bar overlap, theme and language on every screen. Final
 *             screen (16 rows, the chosen combinations only), done screen, the gc_finish payload (16 judgments, answers, choices).
 *   en        English UI (?lang=en), desktop: start screen card, Part A's first answer: choice, judgments with both toggles of ② and ③
 *             open, the full-answer dialog, verdicts 'Deduction' / 'No deduction', never 'Met' / 'Not met'.
 *   switch    iPhone 13 dark: the combination change (PI 2026-12-07): model A C1 → two judgments answered → back to the choice
 *             (「계속」, the chosen card tagged '선택함', no lock) → card 2 → 「조합 2로 바꾸기」 → the confirm 「조합 2로 바꾸시겠습니까?」
 *             (focus on 취소; 취소 / Escape keep C1) → 바꾸기 → C2 judgment 1 (switches 1, history 1→2) → all of C2 → back → C1 again
 *             → the first unanswered C1 judgment (3), the earlier C1 answers restored; a switch away from an untouched combination asks
 *             nothing; a reload in the middle of a judgment → the restart question (line '… · P051 · 모델 A · 1/4 · 판정 n건 완료') →
 *             「이어서 하기」 → the same judgment with its answer; counts per model always 4, the final screen 16 rows of the current
 *             choices; gc_finish = the 16 judgments of the current choices, choices with switches / history.
 *   nav       iPhone 13, review fixes of 2026-12-07 — A1 the phone's back button (landing → /gc/: with 「전체 답변 보기」 open it closes
 *             the dialog, with the patient drawer open it closes it, on judgment 2 it goes to judgment 1, on judgment 1 to the choice
 *             screen, on the first step with nothing open it leaves to the landing page; the URL and history.state {gc8: 1} kept on
 *             the page), A2 a revisited choice screen opens at 「처방 조합 3개」 (a first visit at the top), B1 the confirm 「조합 2로
 *             바꾸시겠습니까?」 open when another tab takes the session over → the confirm closes, nothing inert, the takeover button
 *             works, nothing switched, A5 「다음 답변」 on an answer's last judgment, A3 「조합 바꾸기」 on the final screen (review: no
 *             「이전」; same card → the summary; another card → confirm → the new combination's judgments one after another; back
 *             while reviewing → the summary; submit refused with unfinished judgments; 「계속」 → the first unfinished one) → the
 *             summary (16 rows), gc_finish with the new combination and switches 1.
 *   live-v7   a v7 preview session made by the live code (Part A: model A's largest combination, two judgments) opened with /gc/?preview=v8: the restart question
 *             with 「검증 방식이 바뀌었습니다 …」 → 「이어서 하기」 continues it on set v7 with v7's screens (verdicts 'Met (−1)' /
 *             'Not met (0)', pills '모델 A · 조합 k', ③ without its own 「감점 기준」, the full answer as a <details>).
 *   switchrun English, iPhone SE 320 px — the run after a switch: 「Next」 through the switched answer's unfinished judgments, then
 *             「Back to where you were →」; 「Previous」 inside the run then 「Next」 walks back one by one; a second switch starts a new
 *             run (on a fully answered combination 「Back to where you were →」 at once); the English dock kicker fits at 320 px.
 *   alone     iPhone 13, /gc/ as the first entry of its tab (window.open noopener → history.length 1, like a KakaoTalk link): back on
 *             the first step / the restart question → entry 0 + 「뒤로 가기를 한 번 더 누르면 나갑니다」, entries {a: 1} kept by a reload,
 *             a tap refills them; a back right after 「다음」 (inside the tap lock) still steps back.
 * Backend mode (--backend; mock with gc_set v8): 'be-switch' runs first and alone (it reads the summary before and after), then the
 * others in parallel:
 *   be-switch  Part A (?test=1) with the combination change: GC_Choices is upserted to the new combination at once (one row per
 *             answer), GC_Raw holds the gc_progress with switches 1; at the end GC_Choices = the latest combination per answer,
 *             GC_Sessions ItemsTotal 16, ItemsDone 16 and ItemsSwitched 4 (backend v9.4: counts follow the current combinations),
 *             GC_Judgments holds 20 rows; /__gcsummary?tests=1: [7-1] / [7-2] / [7-3] / [7-4] / [7-6] grow by exactly the 16 judgments
 *             of the latest combinations (per cell × model) and the note 「이번 집계에서 뺀 판정 N건」 by the 4 of the abandoned one.
 *   be-b      Part B (order from the server), plain: GC_Sessions (Kind, SetId v8, Status completed, ItemsDone / ItemsTotal 16,
 *             Choices), GC_Choices (4 rows), GC_Judgments (16 rows: SetId v8, Kind audit_check, VerdictSource q1, PhysVerdict,
 *             RaterAgree, AuditAgree, Combo, Cell).
 *   be-live-v7 a v7 ?test=1 session of the live code (two judgments), then the working tree's /gc/?test=1: the restart question with
 *             the 'method changed' line → 「이어서 하기」 → v7 screens (Met wording) → a third judgment stored with SetId v7.
 *   The go-live of set v8 (states the live v7 code leaves on a device, then the working tree):
 *   be-go-restart  an unfinished v7 session → /gc/?test=1 → the restart question (+ 'method changed') → 「처음부터 다시 하기」 → the
 *             v8 start screen with 「검증 방식이 바뀌어 …」, name / profile prefilled, Part A preselected, consent again → the v8
 *             session: restart_of = the v7 session, the same evaluator id (gc_start, GC_Sessions.RestartOf / EvaluatorId).
 *   be-go-done  a finished v7 Part A whose finish payload was not sent (decision D1) → /gc/?test=1: the done screen offers the v8
 *             Parts ('Part A 시작하기 약 40분', 'Part B …'), no continuation into v7's Part B → 'Part B' → ?part=B&test=1, the unsent
 *             answers in the queue (delivered once), the prefilled v8 start screen → an unlinked v8 session without restart_of.
 *   be-go-draft  the v7 next-Part draft (decision D6; iPhone SE dark) → the landing item 「검증 방식이 바뀌었습니다」 → /gc/?test=1:
 *             the draft cleared, its unsent answers delivered once, the v8 start screen with no Part preselected → Part B unlinked.
 *   be-go-card  an unfinished v7 session (iPad dark) → the landing GC card (gc/?restart=1; the banner's 「이어서 하기」 = plain gc/)
 *             → a BLANK v8 start screen → the same name → restart_of = the v7 session, the same evaluator id (a real session: the
 *             card's link has no test=1).
 *   be-go-park  an unfinished v7 session with an unsent judgment (web app unreachable) → /gc/?test=1&part=B: parked, its unsent
 *             answers copied to the queue and delivered once; 「이전 검증 이어서 하기」 resumes it and POSTs nothing twice.
 *   be-go-park-done  a finished v7 Part A with its finish payload unsent (iPhone SE dark) → /gc/?test=1&part=B: not parked (D1: the
 *             prefilled start screen with 「검증 방식이 바뀌었습니다」, Part B preselected), the unsent answers delivered once,
 *             GC_Sessions v7 completed.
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
const OUT = POS[1] || path.join(os.tmpdir(), 'gc-v8-shots');
const SET = 'v8';
const JOBS = Math.max(1, Number(opt('jobs', '4')) || 1);
const ONLY = opt('only', '') ? opt('only', '').split(',').map(s => s.trim()).filter(Boolean) : null;
const LIVE_REV = opt('live', 'a0d055d');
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
const TX = (key, vars) => strip(T(key, vars));
const TXE = (key, vars) => strip(TE(key, vars));
const G = loadWindowScript(`gc/data/sets/${SET}/gc_items.js`).GC_DATA;
const DESIGN = loadWindowScript(`data/sets/${SET}/design.js`).T2D_DESIGN;
const CADATA = loadWindowScript(`data/sets/${SET}/cases.js`).T2D_DATA;
const G7 = loadWindowScript('gc/data/sets/v7/gc_items.js').GC_DATA;
const D7 = loadWindowScript('data/sets/v7/design.js').T2D_DESIGN;
if (!G || G.screen !== 'ak8' || G.verdict_style !== 'deduct' || !DESIGN.gc.parts.every(p => p.kind === 'audit_check')) throw new Error('set v8 is not an ak8 audit_check set');
const PARTS = DESIGN.gc.parts;
const PART = (id) => PARTS.find(p => p.id === id);
const ITEM = {}, IDX = {};
Object.values(G.units).forEach(u => u.items.forEach((it, i) => { ITEM[it.id] = it; IDX[it.id] = i; }));
const AKV = GC_CONFIG.INSTRUMENT_VERSIONS.ak8;
const BACKEND_V9 = '2026-12-30.gc-backend-v10.3';   // the current backend (v9.5 = v9.4 + set v9's cells)
const outOf = (key) => CADATA.outputs[(G.units[key] && G.units[key].out) || key];
// the Part card's time: one value when both ends are equal (gc.js minutesRange — set v8: '약 40분')
const minText = (p, lang) => { const TT = lang === 'en' ? TE : T; return p.minutes[0] === p.minutes[1] ? TT('gc.min.about', { m: p.minutes[0] }) : TT('gc.min.range', { lo: p.minutes[0], hi: p.minutes[1] }); };
const partPatients = (p) => Array.from(new Set(p.sequences[0].map(k => G.units[k].patient)));
const partModels = (p) => Array.from(new Set(p.sequences[0].map(k => G.units[k].model)));
// the letters of a session's answers: per model, in the order the models first appear (the same letter for both patients)
const lettersOf = (order) => { const ms = []; return order.map(k => { const m = G.units[k].model; if (!ms.includes(m)) ms.push(m); return 'ABCDEFGH'[ms.indexOf(m)]; }); };
const firstOfPatient = (order, u) => !order.slice(0, u).some(k => G.units[k].patient === G.units[order[u]].patient);
// the order of the drugs on every v8 screen (gc.js rxOrder, PI 2026-12-07): 신규 → 유지 → (other decisions) → 감량 → 중단, stable
const RX_RANK = { '신규': 0, '유지': 1, '감량': 2, '중단': 3 };
const rxRank = (d) => { d = String(d == null ? '' : d).trim(); return Object.prototype.hasOwnProperty.call(RX_RANK, d) ? RX_RANK[d] : 1.5; };
const rxOrder = (list) => (list || []).map((rx, i) => ({ rx, i, r: rxRank(rx && rx.decision) })).sort((a, b) => (a.r - b.r) || (a.i - b.i)).map(x => x.rx);
const rxDrugs = (key, combo) => rxOrder(outOf(key).combinations[combo - 1].prescription).map(rx => rx.drug);

// Blinding: tools/blinding_regex.js + the AI raters / auditors of cases/models.json ai_models + 'moonshot' / 'kimi' + run ids of v7 / v8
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
  [G, G7].forEach(g => Object.values(g.units).forEach(u => {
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
// the report's verdict words must never reach a v8 screen ('Met' / 'Not met' — capital M; 'metformin', 'met' inside English text pass)
const MET_RE = /(^|[^A-Za-z])(Not\s+[Mm]et|Met)(?![A-Za-z])/;

// ---------------------------------------------------------------------------------------------------------------------------
// Expected values (mirror of gc/gc.js for set v8)
// ---------------------------------------------------------------------------------------------------------------------------
const VERDICT_IDS = ['met', 'deducted', 'not_applicable'];
function vLabelOf(g, id, lang) {
  const v = GC_CONFIG.VERDICTS.find(x => x.id === id);
  const o = ((GC_CONFIG.VERDICT_STYLES || {})[g.verdict_style] || {})[id];
  if (lang === 'en') return (o && o.en && o.en.label) || (v && v.en && v.en.label) || String(id || '');
  return (o && o.label) || (v && v.label) || String(id || '');
}
const vLabel = (id, lang) => vLabelOf(G, id, lang);
const DIGIT_FINAL = { '0': 'ㅇ', '1': 'ㄹ', '2': '', '3': 'ㅁ', '4': '', '5': '', '6': 'ㄱ', '7': 'ㄹ', '8': 'ㄹ', '9': '' };
function josa(word, kind) {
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
const raterList = (it) => GC_CONFIG.RATER_REASONS.filter(r => !r.only || r.only === it.rater.verdict);
const pickedOf = (list, codes) => list.map(r => r.id).filter(id => (codes || []).includes(id));
const labelsKo = (list, codes) => pickedOf(list, codes).map(c => list.find(r => r.id === c).label);
const FIELD_WORD = { guideline_text: '가이드라인 원문', guideline_quote: '가이드라인 인용', deduct_if: '감점 기준' };
const AFTER = { '를': '을', '가': '이', '는': '은', '와': '과', '로': '으로' };
// gc.js deductTerms (verdict_style 'deduct'): 'Met(감점)' · 'Met (−1)' · 'Met' → '감점', 'Not met (0)' · 'Not met' → '감점 없음'
const DEDUCT_RE = /(^|[^A-Za-z])(Not\s+[Mm]et(?:\s*\(\s*0\s*\))?|Met\s*\(\s*감점\s*\)|Met(?:\s*\(\s*[−-]\s*1\s*\))?)(?![A-Za-z])(를|가|는|와|로)?/g;
const deductTerms = (s) => String(s == null ? '' : s).replace(DEDUCT_RE, (_, pre, w, p) => pre + (/^Not/.test(w) ? '감점 없음' : '감점') + (p ? AFTER[p] : ''));
const screenTerms = (s) => deductTerms(String(s == null ? '' : s).replace(/Rater(는|가)?/g, (_, p) => 'AI 채점' + (p === '는' ? '은' : p === '가' ? '이' : ''))
  .replace(/(guideline_text(?: 원문)?|guideline_quote|deduct_if)(를|가|는|와|로)?/g, (_, f, p) => FIELD_WORD[f.split(' ')[0]] + (p ? AFTER[p] : ''))
  .replace(/(항목(?:의)?\s+(?:전체\s+)?)source(?![A-Za-z_])/g, '$1가이드라인 출처')
  .replace(/(^|[^A-Za-z_])where(?=[가-힣])/g, '$1출처 표시').replace(/Phase(?![A-Za-z_])/g, 'Step'));
const questionText = (s) => String(s == null ? '' : s).replace(/\s*\((?=[^()]*[a-z]+_[a-z_]*(?=[가-힣]))[^()]*\)\s*$/, '');
const FIELD_RE = /guideline_text|guideline_quote|deduct_if|항목(?:의)?\s+(?:전체\s+)?source(?![A-Za-z_])|(?:^|[^A-Za-z_])where(?=[가-힣])|next_visit/;
const AK_PNL = { crit: 'gcAkCrit', r: 'gcAkCiteR', a: 'gcAkCiteA', critA: 'gcAkCritA' };
function natCmp(a, b) {
  const x = String(a || '').match(/\d+|\D+/g) || [], y = String(b || '').match(/\d+|\D+/g) || [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    if (/^\d/.test(x[i]) && /^\d/.test(y[i])) return Number(x[i]) - Number(y[i]);
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}
// the judgments of an answer's combination in the app's order (gc.js akIdx: question → element → data order)
const akItems = (key, c) => G.units[key].items.filter(it => Number(it.combo) === c)
  .sort((a, b) => natCmp(a.question, b.question) || natCmp(a.element, b.element) || (IDX[a.id] - IDX[b.id]));
const ALL_Q_O = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4'];

// ---- evidence oracle (copied from tools/e2e_gc_v7.js; mirrors of gc.js akSpans / akCritMarks / akCiteList / akAnsMiss) ----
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
function evFlags(text, rr, ar) {
  const s = String(text == null ? '' : text), f = new Array(s.length).fill(0);
  (rr || []).forEach(([a, b]) => { for (let i = a; i < b; i++) f[i] |= 1; });
  (ar || []).forEach(([a, b]) => { for (let i = a; i < b; i++) f[i] |= 2; });
  let o = '';
  for (let i = 0; i < s.length; i++) if (!/\s/.test(s[i])) o += '-rab'[f[i]];
  return o;
}
const evStrip = (s) => String(s == null ? '' : s).replace(/\s+/g, '');
function evRuns(ranges) {
  const f = [];
  (ranges || []).forEach(([a, b]) => { for (let i = a; i < b; i++) f[i] = 1; });
  let n = 0;
  for (let i = 0; i < f.length; i++) if (f[i] && !f[i - 1]) n++;
  return n;
}
function evRefKind(x) {
  const l = String((x && x.label) || '');
  if (Array.isArray(x && x.seg) || /^가이드라인/.test(l)) return 'guide';
  if (/^CDSS 답변/.test(l)) return 'answer';
  if (/^채점 항목/.test(l)) return 'crit';
  if (/^환자 기록/.test(l)) return 'patient';
  return 'other';
}
const evOwnLabel = (x, it, what) => { const m = String((x && x.label) || '').match(new RegExp(`^채점 항목(?: (\\S+))? ${what}$`)); return !!m && (!m[1] || m[1] === it.element); };
const evRubricGuide = (x, it) => evOwnLabel(x, it, '지침 기준');
const evCritQuote = (x, it) => !!(x && x.quote) && evOwnLabel(x, it, '감점 기준');
const evSegs = (it) => (it && it.source && it.source.quote ? String(it.source.quote).split(' … ') : []);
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
function evNamed(text, element) {
  const s = String(text || ''), out = [];
  for (const m of s.matchAll(EV_CLAUSE)) {
    const e = /(Q[0-9]\.[0-9]+-[0-9]+)\s*(?:의\s*)?$/.exec(s.slice(0, m.index));
    if (e && e[1] !== element) continue;
    if (!out.includes(m[0])) out.push(m[0]);
  }
  return out;
}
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
function evPsgOf(it, x) {
  const segs = evSegs(it);
  let ks = evRefKind(x) === 'guide' && Array.isArray(x.seg) ? x.seg.filter(k => k >= 0 && k < segs.length) : [];
  if (!ks.length) ks = segs.map((sg, k) => (evSpans(sg, x.quote).length ? k : -1)).filter(k => k >= 0);
  return ks;
}
// 「인용 출처」 entries of one side's references, in reference order (gc.js akCiteList before its side-specific step)
function evCiteBase(it, refs) {
  const list = [], byK = {};
  (refs || []).forEach(x => {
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
  return list;
}
// set v8: ② 'r' = the AI rater's entries; ③ 'a' = ALL the audit's entries (also passages ② shows — no 「② 「…」에 표시」 pointer),
//   each passage with the AI rater's quotes of the same passage (qr, yellow there)
function evCiteList8(it, who) {
  if (who === 'r') return evCiteBase(it, it.rater.refs);
  const rq = {};
  evCiteBase(it, it.rater.refs).forEach(e => { if (e.t === 'psg') rq[e.k] = e.qs; });
  return evCiteBase(it, it.audits[0].refs).map(e => (e.t === 'psg' && rq[e.k] ? { ...e, qr: rq[e.k] } : e));
}
const evGuide = (list) => list.some(e => e.t === 'psg' || e.t === 'nf');
function evAnswer(out, combo, q) {
  const a = out.combinations[combo - 1].answers[q];
  return a && typeof a === 'object' ? { text: a.answer || '', callout: a.next_visit || '' } : { text: a == null ? '' : String(a), callout: '' };
}
const evHas = (ap, q) => ap.text.includes(q) || ap.callout.includes(q);
function evFind(out, it, q) {
  q = String(q || '').trim();
  if (q.length < 2) return '';
  if (evHas(evAnswer(out, it.combo, it.question), q)) return 'here';
  return ALL_Q_O.find(x => x !== it.question && evHas(evAnswer(out, it.combo, x), q)) || '';
}
function evMarks(text, qs) {
  const out = [];
  (qs || []).forEach(q => { q = String(q || '').trim(); if (q.length < 4) return; for (let k = text.indexOf(q); k >= 0; k = text.indexOf(q, k + q.length)) out.push([k, k + q.length]); });
  return out;
}
const evRQ = (it) => (it.rater.quotes || []).concat((it.rater.refs || []).filter(x => x.quote && /^CDSS 답변/.test(x.label || '')).map(x => x.quote));
const evAQ = (it) => (it.audits[0].refs || []).filter(x => x.quote && evRefKind(x) === 'answer').map(x => x.quote);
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
function evRxTexts(rx) {
  const v = (s) => { s = String(s == null ? '' : s).trim(); return s && !/^[-–—]+$/.test(s) ? s : ''; };
  const d = v(rx.drug), c = v(rx.class), ds = v(rx.dose), f = v(rx.frequency);
  return [d, c, c ? `${d} (${c})` : '', ds, f, ds && f ? `${ds} · ${f}` : '', v(rx.titration), v(rx.alternatives)]
    .filter(Boolean).map(s => evNorm(s).s);
}
function evInRx(out, c, q) {
  const cb = out.combinations[c - 1], parts = evNQ(q).split('…').map(p => p.trim()).filter(Boolean);
  if (!cb || !parts.length || parts.some(p => p.length < 4)) return false;
  return (cb.prescription || []).some(rx => { const f = evRxTexts(rx); return parts.every(p => f.some(s => s.includes(p))); });
}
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
const evMissR = (it, out) => evMissList(it, out, (it.rater.quotes || []).map(q => ({ q })).concat(evAnsRefs(it.rater.refs)));
// set v8: ③ lists all of the audit's answer quotes ① cannot mark (also those ② lists — each step stands on its own)
const evMissA8 = (it, out) => evMissList(it, out, evAnsRefs(it.audits[0].refs));

// ---- the criterion as bullets (gc.js critFrags, independent oracle): paren depth, top-level clause heads ----
function parenDepth(s) {
  const d = [];
  let k = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '（') { d[i] = k; k++; } else if (c === ')' || c === ']' || c === '）') { if (k > 0) k--; d[i] = k; } else d[i] = k;
  }
  return d;
}
const topHeads = (crit) => { const s = String(crit || ''), d = parenDepth(s); return evHeads(s).filter(h => d[h.at] === 0); };
// sentence ends outside parentheses ('7.0%' and abbreviations are not; '.)' closing a parenthesis is)
function sentCount(crit) {
  const s = String(crit || ''), d = parenDepth(s);
  let n = 0, st = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], nx = s[i + 1];
    if (d[i] !== 0 || !(i + 1 === s.length || /\s/.test(nx))) continue;
    const end = /[.!?]/.test(c) ? !/(?:^|[\s(])(?:e\.g|i\.e|vs|etc|cf|al|approx|Fig|No)$/i.test(s.slice(Math.max(0, i - 8), i)) : (c === ')' || c === '）') && /[.!?]/.test(s[i - 1]);
    if (end) { n++; st = i + 1; }
  }
  if (s.slice(st).trim()) n++;
  return n;
}

// ---- guideline passages: Korean translation above the English text (gc.js psgTr / psgSentMarks / psgKoEnHTML) ----
const AK_PSG_MAX = 360;
function trOf(it, k) {
  const sm = G.sources && G.sources[it.element], g = sm && sm.segs && sm.segs[k], tr = g && g.tr, en = evSegs(it)[k] || '';
  if (!tr || !Array.isArray(tr.s) || !Array.isArray(tr.ko) || !tr.s.length || tr.s.length !== tr.ko.length) return null;
  return tr.s.every(sp => Array.isArray(sp) && sp[0] >= 0 && sp[1] > sp[0] && sp[1] <= en.length) ? tr : null;
}
const hitAny = (rs, a, b) => (rs || []).some(r => r[0] < b && r[1] > a);
const clip = (rs, a, b) => (rs || []).map(r => [Math.max(r[0], a) - a, Math.min(r[1], b) - a]).filter(r => r[1] > r[0]);
// what one KO/EN passage shows: { top: { ko: [[i, mk]], en: flags }, full: same | null (「전체 문단」) }
function psgView(tr, en, rr, ar, shorten) {
  const mk = tr.s.map(([a, b]) => (hitAny(rr, a, b) ? 1 : 0) | (hitAny(ar, a, b) ? 2 : 0));
  const idx = mk.map((m, i) => (m ? i : -1)).filter(i => i >= 0);
  const full = { ko: mk.map((m, i) => [i, m]), en: evFlags(en, rr, ar) };
  if (!shorten || !idx.length || en.length <= AK_PSG_MAX || idx.length === tr.s.length) return { top: full, full: null };
  let f = idx[0] > 0 ? '-' : '';
  idx.forEach((i, j) => { if (j && i !== idx[j - 1] + 1) f += '-'; const [a, b] = tr.s[i]; f += evFlags(en.slice(a, b), clip(rr, a, b), clip(ar, a, b)); });
  if (idx[idx.length - 1] < tr.s.length - 1) f += '-';
  return { top: { ko: idx.map(i => [i, mk[i]]), en: f }, full };
}

// the one-line summary of a judgment's AI audit (✗ before → after / △ verdict kept / ✓ no problem)
function akLineText(it, lang, vl) {
  const TT = lang === 'en' ? TXE : TX, kind = auditKind(it), rv = it.rater.verdict, fin = it.final;
  vl = vl || ((id) => vLabel(id, lang));
  const jo = (w, k) => (lang === 'en' ? '' : josa(w, k));
  return kind === 'major' ? TT('gc.ak.lineMajorHtml', { from: vl(rv) + (lang === 'en' ? TE('gc.vd.struckSr') : T('gc.vd.struckSr')), to: vl(fin) })
    : kind === 'minor' ? TT('gc.ak.lineMinorHtml', { vd: vl(rv), eun: jo(vl(rv), 'eun') })
      : TT('gc.ak.lineOkHtml', { vd: vl(rv), gwa: jo(vl(rv), 'gwa') });
}
function ansParts(key, combo, q) {
  const out = outOf(key);
  if (!combo) { const p1 = out.phase_1 || {}; return q === '1.1' ? ((p1['1.1'] || {}).answer || '') : (typeof p1[q] === 'string' ? p1[q] : ''); }
  return evAnswer(out, combo, q).text;
}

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
  const R = { name, passed: 0, failed: 0, fails: [], notes: [], shotN: 0, refN: 0, posts: [], dialogs: [], lang: 'ko', g: 0 };
  R.ok = () => { R.passed++; };
  R.fail = (m) => { R.failed++; R.fails.push(m); console.log(`  [${name}] ✗ ${m}`); };
  R.check = (cond, m) => { if (cond) R.ok(); else R.fail(m); return !!cond; };
  R.note = (m) => { R.notes.push(m); console.log(`  [${name}] note: ${m}`); };
  R.log = (m) => console.log(`  [${name}] ${m}`);
  RESULTS.push(R);
  return R;
}
// the preview order: gc.js randInt(n) = crypto.getRandomValues(new Uint32Array(1))[0] % n — the run's sequence when sessionStorage
//   'e2e:seq' is set (a test hook in the browser only; the site is unchanged)
const SEQ_HOOK = () => {
  try {
    const c = window.crypto;
    if (!c || !c.getRandomValues || c.__e2eSeq) return;
    const orig = c.getRandomValues.bind(c);
    c.getRandomValues = function (a) {
      const r = orig(a);
      try { const f = sessionStorage.getItem('e2e:seq'); if (f !== null && a instanceof Uint32Array && a.length === 1) a[0] = Number(f); } catch (_) {}
      return r;
    };
    c.__e2eSeq = true;
  } catch (_) {}
};
async function newContext(browser, R, dev, o = {}) {
  const base = dev === 'desktop' ? { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 } : { ...devices[dev] };
  const ctx = await browser.newContext({ ...base, locale: o.lang === 'en' ? 'en-US' : 'ko-KR', acceptDownloads: true, colorScheme: o.colorScheme || 'light' });
  await ctx.addInitScript(({ theme, lang }) => {
    try { if (!localStorage.getItem('t2d:lang') && lang) localStorage.setItem('t2d:lang', lang); if (theme) localStorage.setItem('t2d:theme', theme); } catch (_) {}
  }, { theme: o.theme || null, lang: o.lang || 'ko' });
  await ctx.addInitScript(SEQ_HOOK);
  R.ctx = ctx; R.dev = dev; R.theme = o.theme || o.colorScheme || 'light'; R.lang = o.lang || 'ko';
  return ctx;
}
function watchPage(R, page) {
  page.on('pageerror', e => R.fail(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'warning' && /\[i18n\]/.test(m.text())) { R.fail(m.text()); return; }
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/jsdelivr|fonts\.|pretendard/i.test(url + m.text())) return;
    if (R.execRoute && /gc-exec|ERR_FAILED|Failed to load resource|Failed to fetch/i.test(url + ' ' + m.text())) return;   // the web app made unreachable on purpose
    R.fail(`console error: ${m.text()} ${url}`);
  });
  page.on('request', r => {
    const u = r.url();
    if (!/\/gc-exec(\?|$)|script\.google(usercontent)?\.com/.test(u)) return;
    if (!BACKEND && !R.allowSend) R.fail(`preview session sent ${r.method()} ${u}`);
    else if (r.method() === 'POST') { try { R.posts.push(JSON.parse(r.postData() || '{}')); } catch (_) {} }
  });
  page.on('dialog', async d => { R.dialogs.push({ type: d.type(), msg: d.message() }); try { await d.accept(); } catch (_) {} });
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
    screen: s.screen, stepIdx: s.stepIdx, u: st.u, i: st.i, c: !!st.c, itemId: it ? it.id : null, review: s.review,
    nItems: steps.filter(x => x.i >= 0).length, nSteps: steps.length, part: s.part, order: s.order, session_id: s.session_id, seq_index: s.seq_index,
    seq_source: s.seq_source, is_test: s.is_test, preview: !!s.preview, set_id: s.set_id, linked: s.linked_session_id, done_parts: s.done_parts,
    session_ordinal: s.session_ordinal, evaluator_id: s.evaluator_id, choices: cp(s.choices || {}), picks: cp(s.picks || {}),
    j: it ? cp(s.judgments[it.id] || null) : null, outbox: (s.outbox || []).length, gcSet: window.GC_DATA && window.GC_DATA.set_id,
    asking: A.asking ? A.asking() : false, answered: Object.keys(s.judgments || {}).filter(k => s.judgments[k].r_agree === true || s.judgments[k].r_agree === false).length
  };
});
const outboxOf = (page) => page.evaluate(() => JSON.parse(JSON.stringify((window.__GC_APP__.state() || {}).outbox || [])));
const lsGet = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);
const toastText = (page) => page.$eval('#toast', e => (e.hidden ? '' : e.textContent)).catch(() => '');

async function shot(R, label, full = false) {
  R.shotN++;
  const f = path.join(OUT, `${R.name}_${String(R.shotN).padStart(3, '0')}_${label.replace(/[^\w.-]+/g, '_')}.png`);
  try { await R.page.screenshot({ path: f, fullPage: full }); } catch (e) { R.note(`screenshot ${label}: ${e.message}`); }
}

// every screen: horizontal scroll, top-bar overlap, blinding (visible text, labels, title), the report's verdict words anywhere in the
//   document (hidden panels, closed <details>, attributes), rubric field names, theme, language
async function checkScreen(R, label) {
  const r = await R.page.evaluate(({ src, flags, fre, met }) => {
    const re = new RegExp(src, flags), mre = new RegExp(met);
    const txt = document.body.innerText;
    const m = txt.match(re), fm = txt.match(new RegExp(fre));
    const attrs = [], metAttr = [];
    document.querySelectorAll('[aria-label], [title], [placeholder]').forEach(el => {
      ['aria-label', 'title', 'placeholder'].forEach(a => { const v = el.getAttribute(a); if (v && re.test(v)) attrs.push(v.slice(0, 60)); if (v && mre.test(v)) metAttr.push(v.slice(0, 80)); });
    });
    // every text node of the page except scripts / styles (hidden panels and closed <details> included)
    let metHit = null;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && !metHit; n = w.nextNode()) {
      const p = n.parentElement;
      if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName)) continue;
      const mm = n.data.match(mre);
      if (mm) metHit = n.data.slice(Math.max(0, mm.index - 30), mm.index + 40).replace(/\s+/g, ' ');
    }
    const box = (sel) => { const e = document.querySelector(sel); if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null;
      const b = e.getBoundingClientRect(); return b.width > 0 ? { s: sel, l: b.left, r: b.right } : null; };
    const bar = ['#topbar .brand-mark', '#topbarProgress', '#patientBtn', '#prefsSlot'].map(box).filter(Boolean);
    const overlap = bar.slice(1).map((b, i) => (b.l < bar[i].r - 0.5 ? `${bar[i].s} ${Math.round(bar[i].r)} > ${b.s} ${Math.round(b.l)}` : '')).filter(Boolean);
    const tp = document.getElementById('topbarProgress');
    return { overlap, sw: document.documentElement.scrollWidth, w: window.innerWidth, blind: m ? m[0] : null,
      ctx: m ? txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') : '', attrs, title: document.title, metHit, metAttr,
      titleHit: re.test(document.title), theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor,
      lang: document.documentElement.lang, field: fm ? txt.slice(Math.max(0, fm.index - 30), fm.index + 40).replace(/\s+/g, ' ') : '',
      topCut: !!(tp && tp.getBoundingClientRect().width > 0 && tp.scrollWidth > tp.clientWidth + 1) };
  }, { src: BLIND.re.source, flags: BLIND.re.flags, fre: FIELD_RE.source, met: MET_RE.source });
  R.check(!r.metHit && !r.metAttr.length, `'Met' / 'Not met' on ${label}: …${r.metHit || r.metAttr[0]}…`);
  R.check(!r.field, `a rubric field name is visible on ${label}: …${r.field}…`);
  R.check(r.sw <= r.w + 1, `horizontal scroll on ${label}: scrollWidth ${r.sw} > ${r.w}`);
  R.check(!r.overlap.length, `top bar pieces overlap on ${label}: ${r.overlap.join('; ')}`);
  R.check(!r.topCut, `the top bar's progress text is cut on ${label}`);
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

async function clickAct(R, act, label) {
  const page = R.page;
  const before = await S(page);
  await sleep(520);   // the app ignores next/back for 450 ms after a screen change
  const dis = await page.evaluate((a) => { const b = document.querySelector(`#dock [data-act="${a}"]`); return b ? b.getAttribute('aria-disabled') : 'missing'; }, act);
  if (dis === 'true' || dis === 'missing') {
    const toast = await toastText(page);
    throw new Error(`[${label}] [${act}] is ${dis === 'missing' ? 'missing' : 'disabled'} (toast "${toast}")`);
  }
  await page.click(`#dock [data-act="${act}"]`);
  await page.waitForFunction(b => { const s = window.__GC_APP__.state(); return s.screen !== b.screen || s.stepIdx !== b.stepIdx || !!document.querySelector('#cfmDlg:not([hidden])'); },
    { screen: before.screen, stepIdx: before.stepIdx }, { timeout: 8000 });
}
const clickNext = (R, label) => clickAct(R, 'next', label);
const clickBack = (R, label) => clickAct(R, 'back', label);

// ---------------------------------------------------------------------------------------------------------------------------
// Start screen
// ---------------------------------------------------------------------------------------------------------------------------
async function fillProfile(R, name) {
  const page = R.page;
  await page.fill('#evName', name || 'E2E 검증자');
  const fields = await page.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#profileFields .seg[data-field="${f}"] button >> nth=${(i + 1) % 3}`);
  if (await page.$('#evConsent')) await page.check('#evConsent');
}
async function pickerInfo(page) {
  return page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return {
      cards: Array.from(document.querySelectorAll('#evaluatorCard .part-card')).map(c => ({
        id: c.getAttribute('data-part'), top: c.querySelector('.pc-top b').textContent, n: c.querySelector('.pc-n') ? c.querySelector('.pc-n').textContent : null,
        sub: c.querySelector('.pc-sub').textContent, pressed: c.getAttribute('aria-pressed'), disabled: c.disabled, done: !!c.querySelector('.pc-done')
      })),
      howHidden: !document.getElementById('partHow') || document.getElementById('partHow').hidden,
      howT: tx('#partHow .gc-parthow-t'), howLi: Array.from(document.querySelectorAll('#partHow ol.gc-ak-how > li')).map(li => li.textContent), letters: tx('#partHow .gc-ak-letters'),
      desc: tx('.hero .desc'), main: document.getElementById('main').innerText,
      legend: Array.from(document.querySelectorAll('.gc-ak-intro .gc-legend > div')).map(d => [d.firstElementChild.textContent.replace(/\s+/g, ' ').trim(), d.lastElementChild.textContent]),
      notices: Array.from(document.querySelectorAll('#main .notice')).map(n => n.textContent)
    };
  });
}
// the Part cards of set v8: label, no count line, one sub line '{patients} · CDSS 모델 {m}개 · {time}' (time from the design: '약 40분')
async function checkPicker(R, o) {   // o = { selected, done: [part ids], label }
  const info = await pickerInfo(R.page), en = R.lang === 'en', TT = en ? TE : T;
  R.check(info.cards.map(c => c.id).join() === PARTS.map(p => p.id).join(), `[${o.label}] cards ${info.cards.map(c => c.id)}`);
  PARTS.forEach(p => {
    const c = info.cards.find(x => x.id === p.id);
    if (!c) return;
    const done = (o.done || []).includes(p.id);
    const sub = TT('gc.ak8.part.sub', { pts: partPatients(p).join(' · '), m: partModels(p).length, min: minText(p, R.lang) });
    R.check(c.top.replace(/ /g, ' ') === (en ? p.label.en : p.label.ko) && c.n === null && c.sub === sub, `[${o.label}] card ${p.id}: "${c.top}" · count line "${c.n}" · "${c.sub}" (expected "${sub}")`);
    if (!en) R.check(p.minutes[0] === p.minutes[1] && c.sub.endsWith(`약 ${p.minutes[0]}분`) && p.minutes[0] === 40, `[${o.label}] card ${p.id} time: "${c.sub}" (design minutes ${JSON.stringify(p.minutes)}; expected '약 40분')`);
    R.check(c.pressed === String(!done && p.id === o.selected) && c.disabled === done && c.done === done,
      `[${o.label}] card ${p.id} pressed ${c.pressed} disabled ${c.disabled} done ${c.done} (selected ${o.selected || '-'}, done ${o.done || []})`);
  });
  R.check(!/판정\s*\d+\s*건/.test(info.main), `[${o.label}] a judgment count on the start screen`);
  if (o.selected) {
    const p = PART(o.selected), X = en ? TXE : TX;
    R.check(!info.howHidden && info.howT === TT('gc.ak.how.title', { part: en ? p.label.en : p.label.ko }), `[${o.label}] how-box "${info.howT}"`);
    const li = [X('gc.ak8.how.1Html'), X('gc.ak.how.2Html'), X('gc.ak8.how.3Html')];
    R.check(JSON.stringify(info.howLi) === JSON.stringify(li), `[${o.label}] how steps ${JSON.stringify(info.howLi)} (expected ${JSON.stringify(li)})`);
    R.check(info.letters === TT('gc.ak8.lettersNote'), `[${o.label}] how-box note on the model letters "${info.letters}"`);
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
const setSeq = (page, seq) => page.evaluate((s) => { if (s === null) sessionStorage.removeItem('e2e:seq'); else sessionStorage.setItem('e2e:seq', String(s)); }, seq == null ? null : seq);

// intro → eligibility → profile → Part → start; returns the session record
async function intro(R, o) {   // o = { part, seq, name, opened: the page is already on the start URL }
  const page = R.page, en = R.lang === 'en';
  if (!o.opened) await page.goto(startUrl({ lang: en ? 'en' : null }));
  await page.waitForSelector('#eligCard');
  await page.waitForFunction(() => window.GC_DATA && window.__GC_APP__);
  const setNow = await page.evaluate(() => window.GC_DATA.set_id);
  if (!R.check(setNow === SET, `the page runs set ${setNow}, not ${SET}`)) throw new Error('wrong set');
  R.check((await page.evaluate(() => window.__GC_APP__.version)) === GC_CONFIG.APP_VERSION, `[intro] app version is not ${GC_CONFIG.APP_VERSION}`);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  await checkPicker(R, { selected: '', label: 'intro' });
  if (!en) {
    // the legend of the how-it-works box: the verdicts in 감점 words (no 'Met' / 'Not met')
    const info = await pickerInfo(page);
    const want = [[vLabel('deducted'), T('gc.ak.legend.deducted')], [vLabel('met'), T('gc.ak.legend.met')],
      ['✓ ' + T('gc.instrument.mark.ok.label'), T('gc.ak.legend.ok')], ['△ ' + T('gc.instrument.mark.minor.label'), T('gc.ak.legend.minor')],
      ['✗ ' + T('gc.instrument.mark.major.label'), T('gc.ak.legend.major')]];
    R.check(JSON.stringify(info.legend) === JSON.stringify(want), `[intro] legend ${JSON.stringify(info.legend)} (expected ${JSON.stringify(want)})`);
  }
  await checkScreen(R, 'intro');
  await fillProfile(R, o.name);
  await page.click(`.part-card[data-part="${o.part}"]`);
  await sleep(100);
  await checkPicker(R, { selected: o.part, label: `picked ${o.part}` });
  if (!R.introShot) { R.introShot = true; await shot(R, 'intro', true); }
  if (!BACKEND) await setSeq(page, o.seq);
  await sleep(200);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; }, null, { timeout: 20000 });
  return sessionStarted(R, o);
}
async function sessionStarted(R, o) {
  const s = await S(R.page), p = PART(o.part);
  R.check(s.part === o.part && s.set_id === SET && s.gcSet === SET, `session Part ${s.part} set ${s.set_id} / data ${s.gcSet}`);
  R.check(s.is_test === true && s.preview === !BACKEND, `is_test ${s.is_test} preview ${s.preview}`);
  const seq = BACKEND ? p.sequences.findIndex(q => JSON.stringify(q) === JSON.stringify(s.order)) : o.seq;
  // the order = the Latin-square sequence (preview: the forced one)
  R.check(seq >= 0 && JSON.stringify(s.order) === JSON.stringify(p.sequences[seq]) && s.seq_index === seq,
    `[${o.part}] order ${JSON.stringify(s.order)} seq_index ${s.seq_index} (expected sequence ${seq}: ${JSON.stringify(p.sequences[seq])})`);
  R.check(s.c && s.u === 0 && s.stepIdx === 0 && s.nSteps === 4 && s.nItems === 0, `first step: choice ${s.c} u ${s.u} steps ${s.nSteps} items ${s.nItems}`);
  R.check(!Object.keys(s.choices).length, `choices before the first pick: ${JSON.stringify(s.choices)}`);
  (R.orders = R.orders || []).push(`${o.part}${seq}`);
  return { part: o.part, order: s.order, seq, letters: lettersOf(s.order), sessionId: s.session_id, evaluatorId: s.evaluator_id, linked: s.linked,
    choice: {}, items: [], ans: {}, opened: {}, plan: o.plan || {}, donePrev: [] };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Choice screen (per answer)
// ---------------------------------------------------------------------------------------------------------------------------
async function choiceInfo(page) {
  return page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return {
      pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(e => e.textContent), h1: tx('#main h1.gc-h1'), lead: tx('#main p.lead'),
      ptH: tx('.gc-ak-pt-h'), summary: !!document.querySelector('.gc-ak-pt > .pt-summary'), more: tx('.gc-ak-pt > details.pt-more > summary'),
      moreOpen: !!document.querySelector('.gc-ak-pt > details.pt-more[open]'), ptLen: document.querySelector('.gc-ak-pt') ? document.querySelector('.gc-ak-pt').textContent.length : 0,
      cardsH: tx('#gcPickH'), locked: tx('.gc-ak-locked'), notices: Array.from(document.querySelectorAll('#main .notice')).map(n => n.textContent),
      cards: Array.from(document.querySelectorAll('.gc-picks > article.gc-pick')).map(c => {
        const b = c.querySelector('button.gc-pick-btn'), no = c.querySelector('.cc-no'), nc = no ? no.cloneNode(true) : null;
        if (nc) nc.querySelectorAll('.gc-pick-tag').forEach(x => x.remove());
        return { cls: c.className, k: b && b.getAttribute('data-pick'), pressed: b && b.getAttribute('aria-pressed'), disabled: !!(b && b.disabled),
          ariaDis: b && b.getAttribute('aria-disabled'), no: nc ? nc.textContent.trim() : null, tag: c.querySelector('.gc-pick-tag') ? c.querySelector('.gc-pick-tag').textContent : null,
          drugs: Array.from(c.querySelectorAll('.cc-drugs .drug b')).map(x => x.textContent),
          tbl: Array.from(c.querySelectorAll('details.gc-rx table.gc-rx-t')).map(t => (t.querySelector('td b') || {}).textContent || null),
          rxSum: (c.querySelector('details.gc-rx > summary') || {}).textContent || null };
      }),
      main: document.getElementById('main').innerText,
      aiEls: document.querySelectorAll('#main .vd, #main .mk, #main .gc-step, #main .gc-ak-line, #main [data-q1], #main [data-q2], #main .gc-ak-tgl').length,
      kicker: tx('#dock .dock-kicker > span'), next: tx('#dock [data-act="next"]'),
      nextDis: (document.querySelector('#dock [data-act="next"]') || { getAttribute: () => 'missing' }).getAttribute('aria-disabled'),
      note: tx('#dock .dock-note'), back: !!document.querySelector('#dock [data-act="back"]'),
      top: document.getElementById('topbarProgress').textContent, patientBtn: !document.getElementById('patientBtn').hidden
    };
  });
}
// state = { chosen: k | 0 (the combination in S.choices), sel: k | 0 (the selected card) }
async function checkChoice(R, sess, u, state, label) {
  const page = R.page, key = sess.order[u], m = sess.letters[u], unit = G.units[key], out = outOf(key), n = sess.order.length, p = unit.patient;
  const en = R.lang === 'en', TT = en ? TE : T, X = en ? TXE : TX;
  const d = await choiceInfo(page);
  const sel = state.sel || state.chosen || 0;
  R.check(JSON.stringify(d.pills) === JSON.stringify([TT('gc.ak8.pill', { p, m, u: u + 1, n })]), `[${label}] pills ${JSON.stringify(d.pills)}`);
  R.check(d.h1 === TT('gc.ak.h1', { m }) && d.lead === X('gc.ak.leadHtml', { p }), `[${label}] h1 "${d.h1}" lead "${d.lead}"`);
  // the full record on the first answer of each patient, the key summary (+ the full record folded) on the second
  if (firstOfPatient(sess.order, u)) R.check(d.ptH === TT('gc.ak.ptTitle', { p }) && !d.summary && d.more === null && d.ptLen > 200, `[${label}] first answer of ${p}: full record (${d.ptH}, summary ${d.summary}, more ${d.more})`);
  else R.check(d.ptH === null && d.summary && d.more === TT('ca.vig.fullRecord') && !d.moreOpen, `[${label}] second answer of ${p}: key summary ${d.summary} + "${d.more}" (heading ${d.ptH})`);
  R.check(d.cardsH === TT('gc.ak.cardsTitle', { n: out.combinations.length }) && d.locked === null, `[${label}] cards heading "${d.cardsH}" locked note "${d.locked}"`);
  R.check(d.cards.length === out.combinations.length, `[${label}] ${d.cards.length} cards`);
  d.cards.forEach((c, i) => {
    const k = i + 1, want = rxDrugs(key, k);
    R.check(c.k === String(k) && c.no === TT('gc.combo.n', { n: k }) && c.rxSum === TT('gc.ak.rxMore'), `[${label}] card ${k}: "${c.no}" "${c.rxSum}"`);
    // 신규 → 유지 → 감량 → 중단 on the card chips and in the 「처방 자세히」 tables
    R.check(JSON.stringify(c.drugs) === JSON.stringify(want) && JSON.stringify(c.tbl) === JSON.stringify(want), `[${label}] card ${k} drugs ${JSON.stringify(c.drugs)} tables ${JSON.stringify(c.tbl)} (expected ${JSON.stringify(want)})`);
    // set v8: a choice is never locked — cards stay enabled; the chosen one is tagged '선택함' (class cur)
    R.check(c.pressed === String(sel === k) && /\bsel\b/.test(c.cls) === (sel === k) && !c.disabled && c.ariaDis === null && !/muted|locked/.test(c.cls),
      `[${label}] card ${k} pressed ${c.pressed} (${c.cls}) disabled ${c.disabled} (selected ${sel})`);
    R.check(state.chosen === k ? (c.tag === TT('gc.ak8.chosenTag') && /\bcur\b/.test(c.cls)) : (c.tag === null && !/\bcur\b/.test(c.cls)), `[${label}] card ${k}: tag "${c.tag}" ${c.cls} (chosen ${state.chosen})`);
  });
  const names = out.combinations.map(cb => cb.name).filter(x => x && d.main.includes(x));
  R.check(!names.length && !/순위/.test(d.main) && !/\d+\s*건/.test(d.main), `[${label}] combination name / rank / count shown: ${JSON.stringify(names)}`);
  R.check(!d.aiEls && !['met', 'deducted'].some(v => d.main.includes(vLabel(v, R.lang))), `[${label}] an AI verdict / judgment element on the choice screen (${d.aiEls})`);
  const wantK = state.chosen ? TT('gc.ak8.kickerChosen', { p, m, k: state.chosen }) : TT('gc.ak8.kickerChoice', { p, m });
  const ro = (k) => (en ? '' : josa(String(k), 'ro'));
  const wantNext = !sel ? TT('gc.ak.pickFirst') : !state.chosen ? TT('gc.ak.startK', { k: sel, ro: ro(sel) }) : sel === state.chosen ? TT('gc.ak.continue') : TT('gc.ak8.switchK', { k: sel, ro: ro(sel) });
  R.check(d.kicker === wantK && d.next === wantNext && (d.nextDis === 'true') === !sel && d.note === null && d.back === (u > 0),
    `[${label}] dock "${d.kicker}" / "${d.next}" aria-disabled ${d.nextDis} note "${d.note}" back ${d.back} (expected "${wantK}" / "${wantNext}")`);
  const top = TT('gc.ak.topModel', { l: m }) + ' · ' + p + ' · ' + (u + 1) + '/' + n + ' · ' + TT('gc.ak.topChoice');
  R.check(d.top === top && d.patientBtn, `[${label}] top bar "${d.top}" (expected "${top}") patient button ${d.patientBtn}`);
  await checkScreen(R, label);
}
async function pickCombo(R, k) {
  await R.page.click(`[data-pick="${k}"]`);
  await R.page.waitForFunction((kk) => { const b = document.querySelector(`[data-pick="${kk}"]`); return b && b.getAttribute('aria-pressed') === 'true'; }, k, { timeout: 4000 });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Judgment screen
// ---------------------------------------------------------------------------------------------------------------------------
async function itemInfo(page) {
  return page.evaluate((pnlIds) => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    const cls = (sel) => (document.querySelector(sel) || { className: null }).className;
    const noMk = (sel) => { const e = document.querySelector(sel); if (!e) return null; const c = e.cloneNode(true); c.querySelectorAll('.gc-mks, .gc-refmk').forEach(x => x.remove()); return c.textContent; };
    const tgls = (sel) => Array.from(document.querySelectorAll(sel + ' .gc-ak-tgls > button.gc-ak-tgl[data-akt]')).map(b => ({ id: b.id, akt: b.getAttribute('data-akt'),
      lab: b.firstElementChild ? b.firstElementChild.textContent : null, n: (b.querySelector('.gc-ak-n') || {}).textContent || null,
      ex: b.getAttribute('aria-expanded'), ctl: b.getAttribute('aria-controls') }));
    const pnl = (id) => { const p = document.getElementById(id); return p ? { hidden: p.hidden, role: p.getAttribute('role'), lab: p.getAttribute('aria-labelledby'),
      guide: p.hasAttribute('data-guide'), ents: p.querySelectorAll(':scope > ul.gc-ak-ents > li.gc-ak-ent').length, step: (p.closest('li.gc-step') || {}).id || null } : null; };
    const P = {};
    pnlIds.forEach(id => { P[id] = pnl(id); });
    const fb = document.querySelector('#gcStep1 .gc-ak-ans [data-act="fullans"]');
    return {
      pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(e => e.textContent), h1: tx('#gcTitle'),
      steps: Array.from(document.querySelectorAll('ol.gc-steps > li')).map(li => li.id),
      rxK: tx('#gcStep1 .gc-ak-rx > h3'), drugs: Array.from(document.querySelectorAll('#gcStep1 .gc-ak-rx .cc-drugs .drug b')).map(b => b.textContent),
      qK: tx('#gcStep1 .gc-ak-q > h3'), qt: tx('#gcStep1 .gc-ak-q .gc-ak-qt'), ansK: tx('#gcStep1 .gc-ak-ans > h3'), ans: tx('#gcStep1 .gc-ak-ans > .gc-ans-body'),
      fullBtn: fb ? { t: fb.textContent, pop: fb.getAttribute('aria-haspopup') } : null, fullDetails: !!document.querySelector('#gcStep1 details[data-track="full_answer"]'),
      rVd: tx('#gcStep2 .gc-step-aside .vd'), elemT: tx('#gcStep2 .gc-ak-elem-t'), rCat: tx('#gcStep2 .gc-cat'), rWhy: noMk('#gcStep2 p.gc-why'),
      tglR: tgls('#gcStep2'), tglA: tgls('#gcStep3'), P,
      akgo: document.querySelectorAll('#main [data-akgo]').length,
      slot: tx('#gcAuditSlot'), mk3: tx('#gcStep3 .gc-step-aside .mk'), line3: tx('#gcStep3 .gc-ak-line'), cat3: tx('#gcStep3 .gc-cat'), why3: noMk('#gcStep3 p.gc-why'),
      kicker: tx('#dock .dock-kicker > span'), next: tx('#dock [data-act="next"]'), back: !!document.querySelector('#dock [data-act="back"]'),
      top: document.getElementById('topbarProgress').textContent, patientBtn: !document.getElementById('patientBtn').hidden
    };
  }, Object.values(AK_PNL));
}
// the evidence as the page shows it (closed panels included): ① marks, the lists of quotes ① cannot mark, both 「감점 기준」 bodies, the
//   three 「인용 출처」 panels with each passage entry read as KO/EN blocks (or the plain passage of a Korean source)
async function evInfo(page) {
  return page.evaluate(() => {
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
    const tx = (el) => (el ? el.textContent : null);
    const strip = (el) => (el ? el.textContent.replace(/\s+/g, '') : null);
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
    // 「감점 기준」: legend → the criterion (one paragraph, or a lead line + nested bullets) → the quotes not found in it
    const crit = (id) => {
      const cb = document.getElementById(id);
      if (!cb) return null;
      const one = cb.querySelector(':scope > p.gc-ak-ct'), list = cb.querySelector(':scope > div.gc-ak-ct.gc-ak-clw'), c = one || list;
      const own = (li) => { const x = li.cloneNode(true); x.querySelectorAll('ul').forEach(u => u.remove()); return x.textContent.replace(/^\s+/, ''); };
      return { legend: legend(cb), text: strip(c), flags: flags(c), one: !!one, list: !!list, lead: list ? tx(list.querySelector(':scope > p.gc-ak-cl-lead')) : null,
        ul: list ? list.querySelectorAll(':scope > ul.gc-ak-cl').length : 0, lis: list ? Array.from(list.querySelectorAll('li')).map(own) : [],
        depth: list ? Math.max(0, ...Array.from(list.querySelectorAll('li')).map(li => { let d = 0; for (let e = li; e && e !== list; e = e.parentElement) if (e.tagName === 'UL') d++; return d; })) : 0,
        nfK: tx(cb.querySelector(':scope > h4.mini')), nf: Array.from(cb.querySelectorAll(':scope > blockquote.gc-ak-cq')).map(cq), src: tx(cb.parentElement && cb.parentElement.querySelector(':scope > .gc-ak-srcbtn')) };
    };
    // a KO/EN block: { koH, ko: [[i, mk, text]], enH, en: flags, enText }
    const ke = (blk) => {
      if (!blk) return null;
      const hs = Array.from(blk.querySelectorAll(':scope > p.gc-psg-h')).map(h => h.textContent), ko = blk.querySelector(':scope > p.gc-psg-ko'), en = blk.querySelector(':scope > p.gc-psg-en');
      const order = Array.from(blk.children).map(e => (e.classList.contains('gc-psg-ko') ? 'ko' : e.classList.contains('gc-psg-en') ? 'en' : e.classList.contains('gc-psg-h') ? 'h' : e.tagName)).join(',');
      return { hs, order, koLang: ko && ko.getAttribute('lang'), enLang: en && en.getAttribute('lang'), koText: ko ? ko.textContent : null,
        ko: ko ? Array.from(ko.querySelectorAll(':scope > span.gc-ks')).map(s => { const m = s.querySelector(':scope > mark.gc-hl');
          return [Number(s.getAttribute('data-s')), m ? (m.classList.contains('r') ? 1 : 0) | (m.classList.contains('a') ? 2 : 0) : 0, s.textContent]; }) : [],
        en: flags(en), enText: strip(en) };
    };
    const ent = (li) => {
      const go = li.querySelector(':scope > button[data-akgo]');
      if (go) return { t: 'go', key: go.getAttribute('data-akgo') };
      const src = li.querySelector(':scope > p.gc-ak-ent-src'), miss = tx(li.querySelector(':scope > p.qloc.miss'));
      const k2 = li.querySelector(':scope > div.gc-psg2');
      const det = li.querySelector(':scope > details');
      const un = Array.from(li.querySelectorAll(':scope > blockquote.gc-ak-cq')).map(cq);
      if (k2) return { t: 'psg2', src: tx(src), est: !!li.querySelector('.gc-ak-est'), top: ke(k2), full: det ? ke(det.querySelector(':scope > div.gc-psg2')) : null,
        more: det ? tx(det.querySelector(':scope > summary')) : null, miss, un };
      const vis = li.querySelector(':scope > p.gc-psg-t');
      if (vis) {
        const full = det ? det.querySelector(':scope > p.gc-psg-t') : vis;
        return { t: 'psg', src: tx(src), est: !!li.querySelector('.gc-ak-est'), text: strip(full), flags: flags(full), more: det ? tx(det.querySelector(':scope > summary')) : null, miss, un };
      }
      const t = li.querySelector(':scope > p.gc-ak-ent-t');
      if (t) return { t: 'text', text: t.textContent };
      const b = li.querySelector(':scope > blockquote.gc-ak-cq');
      return { t: 'cq', lab: tx(src), cq: b ? cq(b) : null, miss, more: det ? tx(det.querySelector(':scope > summary')) : null, nAll: det ? det.querySelectorAll('div.gc-psg').length : 0,
        nAllKo: det ? det.querySelectorAll('div.gc-psg div.gc-psg2').length : 0, pt: li.querySelectorAll(':scope > button.gc-ak-ptbtn').length };
    };
    const pnl = (id) => { const p = document.getElementById(id); return p ? { legend: legend(p), guide: p.hasAttribute('data-guide'),
      ents: Array.from(p.querySelectorAll(':scope > ul.gc-ak-ents > li.gc-ak-ent')).map(ent) } : null; };
    return { s1, miss2: amiss('gcStep2'), miss3: amiss('gcStep3'), critB: crit('gcAkCritB'), critAB: crit('gcAkCritAB'), r: pnl('gcAkCiteR'), a: pnl('gcAkCiteA'),
      est: document.querySelectorAll('#main .gc-ak-est, #main .gc-psg-how').length, aiEst: /AI 추정/.test(document.getElementById('main').textContent) };
  });
}
const flagDiff = (g, w) => {
  const s = String(g == null ? '(none)' : g), t = String(w == null ? '(none)' : w);
  let i = 0;
  while (i < s.length && s[i] === t[i]) i++;
  return `at ${i}: "${s.slice(i, i + 24)}" (expected "${t.slice(i, i + 24)}"; lengths ${s.length} / ${t.length})`;
};
// the judgment screen as entered / after question 1 (rev): pills, ① ② (③), toggles, dock, top bar — then the evidence
async function checkItem(R, sess, u, it, k, n, label, rev, revisit) {
  const page = R.page, m = sess.letters[u], a = it.audits[0], rv = it.rater.verdict, en = R.lang === 'en', TT = en ? TE : T, p = it.patient;
  const d = await itemInfo(page);
  const st = await S(page);
  R.check(st.itemId === it.id, `[${label}] on ${st.itemId} (expected ${it.id})`);
  R.check(JSON.stringify(d.pills) === JSON.stringify([TT('gc.ak8.pillMC', { p, m, c: it.combo }), TT('gc.ak8.pillQ', { q: it.question }), TT('gc.ak.pillK', { k, n })]),
    `[${label}] pills ${JSON.stringify(d.pills)}`);
  R.check(d.h1 === TT('gc.ak8.itemH1', { p, m, c: it.combo, k, n, el: it.element }), `[${label}] h1 "${d.h1}"`);
  const wantSteps = ['gcStep1', 'gcStep2', 'gcQ1'].concat(rev ? ['gcStep3', 'gcQ2'] : ['gcAuditSlot']);
  R.check(JSON.stringify(d.steps) === JSON.stringify(wantSteps), `[${label}] steps ${JSON.stringify(d.steps)} (expected ${JSON.stringify(wantSteps)})`);
  // ① the regimen (rx order), the question, the answer, the full answer as a pop-up button
  R.check(d.rxK === TT('gc.ak.rxK', { c: it.combo }) && JSON.stringify(d.drugs) === JSON.stringify(rxDrugs(it.unit, it.combo)), `[${label}] ① regimen "${d.rxK}" drugs ${JSON.stringify(d.drugs)} (expected ${JSON.stringify(rxDrugs(it.unit, it.combo))})`);
  const qt = it.question_text ? questionText(it.question_text) : '';
  R.check(d.qK === TT('gc.ak.qK', { q: it.question }) + ' · ' + TT('ca.instrument.q.' + it.question) && d.qt === (qt || null), `[${label}] ① question "${d.qK}" / "${d.qt}"`);
  R.check(d.ansK === TT('gc.ak.ansHereK') && String(d.ans || '').includes(ansParts(it.unit, it.combo, it.question)), `[${label}] ① answer "${d.ansK}"`);
  R.check(!!d.fullBtn && d.fullBtn.t === TT('gc.ak.ansAll') && d.fullBtn.pop === 'dialog' && !d.fullDetails, `[${label}] ① 「전체 답변 보기」 ${JSON.stringify(d.fullBtn)} (details ${d.fullDetails})`);
  // ② the AI rater in 감점 words
  R.check(d.rVd === vLabel(rv, R.lang) && d.elemT === `${it.element} · ${it.title}`, `[${label}] ② verdict "${d.rVd}" (expected "${vLabel(rv, R.lang)}") element "${d.elemT}"`);
  R.check(d.rWhy === (screenTerms(it.rater.reason || '').trim() || '—'), `[${label}] ② reason "${String(d.rWhy).slice(0, 60)}…" (expected screenTerms + 감점 words)`);
  const crit = String(it.criterion || '').trim(), LR = evCiteList8(it, 'r'), LA = evCiteList8(it, 'a'), P = d.P;
  const tglOk = (b, step, labKey, L) => {
    const pp = P[AK_PNL[b.akt]], closed = !(rev && step === 'gcStep2') && !revisit;
    R.check(!!pp && b.id === AK_PNL[b.akt] + 'T' && b.ctl === AK_PNL[b.akt] && b.lab === TT(labKey) && b.ex === String(!pp.hidden) && (!closed || pp.hidden) && pp.role === 'region' && pp.lab === b.id && pp.step === step,
      `[${label}] toggle ${b.akt}: ${JSON.stringify(b)} panel ${JSON.stringify(pp)} (expected "${TT(labKey)}"${closed ? ', closed' : ''}, in ${step})`);
    if (L) R.check(pp && pp.ents === L.length && b.n === (L.length >= 2 ? String(L.length) : null) && pp.guide === evGuide(L), `[${label}] toggle ${b.akt}: count "${b.n}" for ${pp && pp.ents} entries (computed ${L.length}), data-guide ${pp && pp.guide}`);
    else R.check(b.n === null, `[${label}] 「감점 기준」 with a count "${b.n}"`);
  };
  const wantR = (crit ? ['crit'] : []).concat(LR.length ? ['r'] : []);
  R.check(JSON.stringify(d.tglR.map(b => b.akt)) === JSON.stringify(wantR), `[${label}] ② toggles ${JSON.stringify(d.tglR.map(b => b.akt))} (expected ${JSON.stringify(wantR)})`);
  d.tglR.forEach(b => tglOk(b, 'gcStep2', b.akt === 'crit' ? 'gc.ak.tglCrit' : 'gc.ak.tglCite', b.akt === 'r' ? LR : null));
  R.check(!d.akgo, `[${label}] ${d.akgo} 「② 「…」에 표시」 pointers`);
  if (!rev) {
    R.check(!!d.slot && d.slot.includes(TT('gc.audit.title')) && !d.tglA.length && !P[AK_PNL.a] && !P[AK_PNL.critA], `[${label}] the locked AI 감사 "${d.slot}"`);
  } else {
    const mk = markKey(a.mark), ex = screenTerms(a.explanation || '').trim();
    R.check(d.slot === null && d.mk3 === MARK[mk] + ' ' + TT(`gc.instrument.mark.${mk}.label`), `[${label}] ③ mark "${d.mk3}"`);
    R.check(d.line3 === akLineText(it, R.lang), `[${label}] ③ line "${d.line3}" (expected "${akLineText(it, R.lang)}")`);
    R.check(d.why3 === (ex || null), `[${label}] ③ opinion "${String(d.why3).slice(0, 60)}…"`);
    // ③ its own toggles: [감점 기준] (the element has a criterion) and [인용 출처 n] (the audit's entries)
    const wantA = (crit ? ['critA'] : []).concat(LA.length ? ['a'] : []);
    R.check(JSON.stringify(d.tglA.map(b => b.akt)) === JSON.stringify(wantA), `[${label}] ③ toggles ${JSON.stringify(d.tglA.map(b => b.akt))} (expected ${JSON.stringify(wantA)})`);
    d.tglA.forEach(b => tglOk(b, 'gcStep3', b.akt === 'critA' ? 'gc.ak.tglCrit' : 'gc.ak.tglCite', b.akt === 'a' ? LA : null));
  }
  R.check(d.kicker === TT('gc.ak8.kickerItem', { p, m, k, n }), `[${label}] dock kicker "${d.kicker}"`);
  // the last judgment of an answer: 「다음 답변」 (review A5 — the next answer's letter can be a model already seen: letters per model)
  const next = k < n ? TT('gc.dock.next') : u < sess.order.length - 1 ? TT('gc.ak8.nextAns') : TT('gc.ak.toFinal');
  R.check(d.next === next && d.back, `[${label}] dock "${d.next}" back ${d.back} (expected "${next}")`);
  const top = TT('gc.ak.topModel', { l: m }) + ' · ' + p + ' · ' + (u + 1) + '/' + sess.order.length + ' · ' + TT('gc.ak.topItem', { k, n });
  R.check(d.top === top && d.patientBtn, `[${label}] top bar "${d.top}" (expected "${top}")`);
  await checkEvidence(R, it, label, rev);
  await checkScreen(R, label);
}
// the evidence against the oracle
async function checkEvidence(R, it, label, rev) {
  const d = await evInfo(R.page), out = outOf(it.unit), en = R.lang === 'en', TT = en ? TE : T, X = en ? TXE : TX;
  const E = { s1: [], miss: [], critB: [], critAB: [], r: [], a: [] };
  R.check(!d.est && !d.aiEst, `[${label}] 'AI 추정' on the judgment screen (${d.est} marks)`);
  // ① the AI rater's marks (yellow) and, once question 1 opened the audit, its answer quotes (green)
  const e1 = evStep1(it, out, rev);
  if (!d.s1) E.s1.push('no answer block');
  else {
    if (d.s1.body.callout !== e1.body.callout) E.s1.push(`answer callout marks ${flagDiff(d.s1.body.callout, e1.body.callout)}`);
    if (d.s1.body.text !== e1.body.text) E.s1.push(`answer marks ${flagDiff(d.s1.body.text, e1.body.text)}`);
    if (JSON.stringify(d.s1.others.map(o => o.q)) !== JSON.stringify(e1.others.map(o => o.q))) E.s1.push(`cited answers ${JSON.stringify(d.s1.others.map(o => o.q))} (expected ${JSON.stringify(e1.others.map(o => o.q))})`);
    else e1.others.forEach((o, i) => { const g = d.s1.others[i]; if (g.text !== o.text || g.callout !== o.callout) E.s1.push(`cited answer ${o.q} marks ${flagDiff(g.callout + '|' + g.text, o.callout + '|' + o.text)}`); });
    if (d.s1.legR !== e1.legR || d.s1.legA !== e1.legA) E.s1.push(`legend yellow ${d.s1.legR} green ${d.s1.legA} (expected ${e1.legR} / ${e1.legA})`);
  }
  // 「① 답변에 표시되지 않은 인용」 of ② (the AI rater) and ③ (all of the audit's)
  const mh = X('gc.ak.ansMissKHtml', { nb: '1' }), ml = (l) => l.map(x => [x.q, TT(x.key, x.vars), x.cls]);
  const chkMiss = (got, want, where) => {
    if (!want.length) { if (got) E.miss.push(`${where} list shown: ${JSON.stringify(got.li)}`); return; }
    if (!got || got.h !== mh || JSON.stringify(got.li) !== JSON.stringify(ml(want))) E.miss.push(`${where} ${JSON.stringify(got)} (expected ${JSON.stringify(ml(want))})`);
  };
  chkMiss(d.miss2, evMissR(it, out), '②');
  if (rev) chkMiss(d.miss3, evMissA8(it, out), '③'); else if (d.miss3) E.miss.push('③ list before question 1');
  // 「감점 기준」: ② = the AI rater's marks only (also after question 1); ③ = both; bullets keep the criterion's text and marks
  const Rm = evCritMarks(it, it.rater.refs, it.rater.reason), Am = evCritMarks(it, it.audits[0].refs, it.audits[0].explanation);
  const chkCrit = (g, both, err) => {
    const crit = String(it.criterion || '');
    if (!crit.trim()) { if (g) err('a 「감점 기준」 body for an element without a criterion'); return; }
    if (!g) { err('no 「감점 기준」 body'); return; }
    const A = both ? Am : { ranges: [], miss: [] }, want = evFlags(crit, Rm.ranges, A.ranges), nr = evRuns(Rm.ranges), na = evRuns(A.ranges);
    if (g.text !== evStrip(crit)) err(`the text is not the criterion: "${String(g.text).slice(0, 50)}…"`);
    else if (g.flags !== want) err(`marks ${flagDiff(g.flags, want)}`);
    const leg = nr || na ? [].concat(nr ? [X('gc.ak.legendNHtml', { mk: TT('gc.rater.who'), n: nr })] : [], na ? [X('gc.ak.legendNHtml', { mk: TT('gc.audit.name'), n: na })] : []) : null;
    if (JSON.stringify(g.legend) !== JSON.stringify(leg)) err(`legend ${JSON.stringify(g.legend)} (expected ${JSON.stringify(leg)})`);
    // bullets: one paragraph only for a one-sentence criterion without clause numbers; else a lead line + nested bullets where every
    //   clause number outside parentheses starts a bullet
    const heads = topHeads(crit), single = sentCount(crit) === 1 && !heads.length;
    if (single) { if (!g.one || g.list) err(`one-sentence criterion shown as ${g.list ? 'a list' : 'nothing'}`); }
    else {
      if (!g.list || g.ul !== 1 || !g.lis.length) err(`criterion of ${sentCount(crit)} sentences / ${heads.length} clause numbers not shown as bullets (${JSON.stringify({ one: g.one, list: g.list, ul: g.ul, li: g.lis.length })})`);
      else {
        const miss = heads.filter(h => !g.lis.some(t => t.startsWith(h.lab)));
        if (miss.length) err(`clause numbers not heading a bullet: ${miss.map(h => h.lab).join(' ')}`);
        if (/^\s*감점\s*[:：]/.test(crit) && !(g.lead && /^감점\s*[:：]/.test(g.lead.trim()))) err(`lead line "${g.lead}" (the criterion starts with '감점:')`);
      }
    }
    const nf = Rm.miss.map(q => ['r', TT('gc.rater.who'), q]).concat((both ? Am.miss : []).map(q => ['a', TT('gc.audit.name'), q]));
    if (JSON.stringify(g.nf) !== JSON.stringify(nf) || g.nfK !== (nf.length ? TT('gc.ak.critNfK') : null)) err(`not found "${g.nfK}" ${JSON.stringify(g.nf)} (expected ${JSON.stringify(nf)})`);
    const sm = G.sources && G.sources[it.element];
    const wantSrc = sm && evSegs(it).length ? TT('gc.ak.critSrc', { n: sm.items.length }) : null;
    if (g.src !== wantSrc) err(`guideline-source button "${g.src}" (expected "${wantSrc}")`);
    if (!both && g.flags && /[ab]/.test(g.flags)) err('the AI audit\'s marks in ② 「감점 기준」');
  };
  chkCrit(d.critB, false, (m) => E.critB.push(m));
  if (rev) chkCrit(d.critAB, true, (m) => E.critAB.push(m)); else if (d.critAB) E.critAB.push('③ 「감점 기준」 before question 1');
  // 「인용 출처」 of ② ('r') and ③ ('a')
  const chkPanel = (who) => {
    const list = evCiteList8(it, who), g = d[who], err = (m) => E[who].push(m);
    if (who === 'a' && !rev) { if (g) err('③ 「인용 출처」 before question 1'); return; }
    if (!list.length) { if (g) err(`${AK_PNL[who]} shown for an empty list`); return; }
    if (!g) { err(`no ${AK_PNL[who]} (computed ${list.length} entries)`); return; }
    if (g.ents.length !== list.length) { err(`${g.ents.length} entries ${JSON.stringify(g.ents.map(e => e.t))} (expected ${JSON.stringify(list.map(e => e.t))})`); return; }
    let nr = 0, na = 0;
    list.forEach((e, i) => {
      const x = g.ents[i] || {}, at = `entry ${i + 1}`;
      if (e.t === 'text') { if (x.t !== 'text' || x.text !== screenTerms(e.x.text || e.x.label || '')) err(`${at} ${JSON.stringify(x)} (expected the text "${e.x.text || e.x.label}")`); return; }
      if (e.t === 'psg') {
        const txt = evSegs(it)[e.k] || '', sp = (qs) => [].concat(...(qs || []).map(q => evSpans(txt, q)));
        const mine = sp(e.qs), other = who === 'a' ? sp(e.qr) : [];
        const rr = who === 'a' ? other : mine, ar = who === 'a' ? mine : [];
        nr += evRuns(rr); na += evRuns(ar);
        const un = e.qs.filter(q => !evSpans(txt, q).length).map(q => [who, null, q]);
        if (x.est) err(`${at}: 'AI 추정' on the source line`);
        if (!x.src || !x.src.trim()) err(`${at}: no source line`);
        if (JSON.stringify(x.un) !== JSON.stringify(un) || x.miss !== (un.length ? TT('gc.ak.psgNoMark') : null)) err(`${at}: quotes not marked ${JSON.stringify([x.miss, x.un])} (expected ${JSON.stringify(un)})`);
        const tr = trOf(it, e.k);
        if (!tr) {   // a passage without a translation (a Korean source): the passage itself with the marks
          (R.plainPsg = R.plainPsg || new Set()).add(`${it.element}#${e.k}`);
          if (x.t !== 'psg') { err(`${at}: ${x.t} for passage ${e.k} without a translation`); return; }
          if (x.text !== evStrip(txt)) err(`${at}: not guideline passage ${e.k}`);
          else if (x.flags !== evFlags(txt, rr, ar)) err(`${at} (passage ${e.k}) marks ${flagDiff(x.flags, evFlags(txt, rr, ar))}`);
          return;
        }
        if (x.t !== 'psg2') { err(`${at}: passage ${e.k} without its Korean translation above the original (${x.t})`); return; }
        (R.koPsg = R.koPsg || new Set()).add(`${it.element}#${e.k}`);
        const V = psgView(tr, txt, rr, ar, true);
        const chkBlock = (b, v, where) => {
          if (!b) { err(`${at} ${where}: no block`); return; }
          // 국문 번역 (heading, Korean sentences) above 원문 (heading, the English text)
          if (b.order !== 'h,ko,h,en' || JSON.stringify(b.hs) !== JSON.stringify([TT('gc.ak.psgKo'), TT('gc.ak.psgEn')]) || b.koLang !== 'ko' || b.enLang !== 'en') err(`${at} ${where}: layout ${b.order} ${JSON.stringify(b.hs)} lang ${b.koLang}/${b.enLang}`);
          const ko = b.ko.map(s => [s[0], s[1]]);
          if (JSON.stringify(ko) !== JSON.stringify(v.ko)) err(`${at} ${where} (passage ${e.k}) Korean sentences [index, mark] ${JSON.stringify(ko)} (expected ${JSON.stringify(v.ko)})`);
          b.ko.forEach(s => { if (s[2] !== tr.ko[s[0]]) err(`${at} ${where}: Korean sentence ${s[0]} "${s[2].slice(0, 30)}…" is not the translation`); });
          if (b.en !== v.en) err(`${at} ${where} (passage ${e.k}) English marks ${flagDiff(b.en, v.en)}`);
        };
        chkBlock(x.top, V.top, 'shown');
        if (V.full) {
          if (x.more !== TT('gc.ak.psgFull')) err(`${at}: 「${x.more}」 (expected 「${TT('gc.ak.psgFull')}」 for a shortened passage)`);
          chkBlock(x.full, V.full, '「전체 문단」');
          if (x.full && x.full.enText !== evStrip(txt)) err(`${at}: 「전체 문단」 is not guideline passage ${e.k}`);
        } else {
          if (x.more !== null || x.full) err(`${at}: 「${x.more}」 for a passage shown whole`);
          if (x.top && x.top.enText !== evStrip(txt)) err(`${at}: not guideline passage ${e.k}`);
        }
        if (V.top.ko.some(s => s[1])) (R.koMarked = R.koMarked || new Set()).add(`${it.element}#${e.k}:${who}`);
        if (V.full) (R.koShort = R.koShort || new Set()).add(`${it.element}#${e.k}`);
        return;
      }
      if (x.t !== 'cq' || !x.cq || x.cq[0] !== who || x.cq[1] !== null || x.cq[2] !== e.x.quote) { err(`${at} ${JSON.stringify(x)} (expected the ${e.t} quote "${e.x.quote}")`); return; }
      if (e.t === 'nf') {
        const n = evSegs(it).length;
        if (x.miss !== TT('gc.ak.guideNf') || !x.lab || (n ? x.more !== TT('gc.refdlg.all', { n }) || x.nAll !== n : x.more !== null) || x.pt) err(`${at}: not-found guideline quote ${JSON.stringify(x)}`);
        const nKo = evSegs(it).filter((_, k) => trOf(it, k)).length;
        if (n && x.nAllKo !== nKo) err(`${at}: ${x.nAllKo} of the passages behind 「${x.more}」 with their translation (expected ${nKo})`);
      } else if (x.miss !== null || x.more !== null || x.pt !== (e.kind === 'patient' ? 1 : 0)) err(`${at}: quote ${JSON.stringify(x)} (${e.kind})`);
    });
    const leg = nr || na ? [].concat(nr ? [X('gc.ak.legendNHtml', { mk: TT('gc.rater.who'), n: nr })] : [], na ? [X('gc.ak.legendNHtml', { mk: TT('gc.audit.name'), n: na })] : []) : null;
    if (JSON.stringify(g.legend) !== JSON.stringify(leg)) err(`legend ${JSON.stringify(g.legend)} (expected ${JSON.stringify(leg)})`);
    if (g.guide !== evGuide(list)) err(`data-guide ${g.guide} (expected ${evGuide(list)})`);
    if (who === 'r' && g.ents.some(x => (x.top && /[ab]/.test(x.top.en)) || (x.flags && /[ab]/.test(x.flags)) || (x.un || []).some(u => u[0] === 'a'))) err('the AI audit\'s marks in ② 「인용 출처」');
  };
  chkPanel('r');
  chkPanel('a');
  const NAME = { s1: '① CDSS 답변 marks', miss: '「① 답변에 표시되지 않은 인용」', critB: '② 「감점 기준」', critAB: '③ 「감점 기준」', r: '② 「인용 출처」', a: '③ 「인용 출처」' };
  Object.keys(E).forEach(k => R.check(!E[k].length, `[${label}] evidence ${NAME[k]}: ${E[k].slice(0, 4).join(' | ')}${E[k].length > 4 ? ` (+${E[k].length - 4})` : ''}`));
}

// toggles: open, exclusive per step, aria-expanded, panel visible, opened.criterion / opened.cites (+ opened.source)
async function toggle(R, sess, it, key, label) {
  const page = R.page, rec = sess.opened[it.id];
  const before = await page.evaluate((ids) => Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, !!document.getElementById(id) && !document.getElementById(id).hidden])), AK_PNL);
  await page.click(`#${AK_PNL[key]}T`);
  await sleep(80);
  const after = await page.evaluate((ids) => Object.fromEntries(Object.entries(ids).map(([k, id]) => { const p = document.getElementById(id), b = document.getElementById(id + 'T');
    return [k, { open: !!p && !p.hidden, shown: !!p && p.getClientRects().length > 0, ex: b ? b.getAttribute('aria-expanded') : null, guide: !!p && p.hasAttribute('data-guide'),
      sw: p ? p.scrollWidth : 0, cw: p ? p.clientWidth : 0 }]; })), AK_PNL);
  const nowOpen = !before[key];
  const other = { crit: 'r', r: 'crit', critA: 'a', a: 'critA' }[key];
  R.check(after[key].open === nowOpen && after[key].ex === String(nowOpen) && (!nowOpen || after[key].shown), `[${label}] toggle ${key}: open ${after[key].open} aria-expanded ${after[key].ex} (expected ${nowOpen})`);
  if (nowOpen) {
    R.check(!after[other].open, `[${label}] toggle ${key} opened while ${other} stays open (one at a time per step)`);
    R.check(after[key].sw <= after[key].cw + 1, `[${label}] the open ${key} panel scrolls sideways (${after[key].sw} > ${after[key].cw})`);
    // ② and ③ are independent: opening one in ③ leaves ② as it was
    const twin = { crit: ['critA', 'a'], r: ['critA', 'a'], critA: ['crit', 'r'], a: ['crit', 'r'] }[key];
    twin.forEach(t => R.check(after[t].open === before[t], `[${label}] toggle ${key} changed ${t}`));
    if (key === 'crit' || key === 'critA') rec.criterion = true;
    else { rec.cites++; if (after[key].guide) rec.source = true; }
  }
  const o = ((await S(page)).j || {}).opened || {};
  R.check(!!o.criterion === rec.criterion && (Number(o.cites) || 0) === rec.cites && !!o.source === rec.source, `[${label}] opened ${JSON.stringify(o)} (expected ${JSON.stringify(rec)})`);
  return nowOpen;
}

// 「전체 답변 보기」: a dialog — title, the regimen (rx order), Phase 1 + 2.1…5.4 in numeric order, the current question tagged and in view,
//   the answer marks of the current question as ① shows them; Escape / the close button; the focus back on the button
async function checkFullDialog(R, sess, u, it, label, rev, how) {
  const page = R.page, rec = sess.opened[it.id], en = R.lang === 'en', TT = en ? TE : T, out = outOf(it.unit);
  await page.click('#gcStep1 [data-act="fullans"]');
  await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
  await sleep(120);
  rec.full_answer = true;
  const d = await page.evaluate(() => {
    const dlg = document.getElementById('refDlg'), b = document.getElementById('refDlgBody'), cur = b.querySelector('#gcFullCur');
    const WS = /\s/, flags = (el) => { if (!el) return null; let o = ''; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const mk = n.parentElement && n.parentElement.closest('mark.gc-hl'); const f = mk && el.contains(mk) ? (mk.classList.contains('r') ? 1 : 0) | (mk.classList.contains('a') ? 2 : 0) : 0;
        for (let i = 0; i < n.data.length; i++) if (!WS.test(n.data[i])) o += '-rab'[f]; } return o; };
    const br = b.getBoundingClientRect(), cr = cur ? cur.getBoundingClientRect() : null;
    const p = cur ? cur.querySelector(':scope > p') : null;
    return { open: !dlg.hidden, role: dlg.getAttribute('role'), modal: dlg.getAttribute('aria-modal'), title: document.getElementById('refDlgTitle').textContent,
      heads: Array.from(b.querySelectorAll('.gc-full8 > h3.mini')).map(e => e.textContent), qs: Array.from(b.querySelectorAll('.gc-full8 .gc-full-row .gc-full-q > b')).map(e => e.textContent),
      rows: Array.from(b.querySelectorAll('.gc-full8 .gc-full-row')).map(r => r.textContent), nCur: b.querySelectorAll('.gc-full-row.cur').length,
      cur: cur ? (cur.querySelector('.gc-full-q > b') || {}).textContent : null, tag: cur ? (cur.querySelector('.gc-full-q .pill.orange') || {}).textContent || null : null,
      inView: cr ? cr.top >= br.top - 1 && cr.top < br.bottom - 20 : false, rx: Array.from(b.querySelectorAll('.gc-full8 > .rx-list .rx .rx-drug')).map(e => e.textContent),
      curFlags: p ? flags(p) : null, focus: document.activeElement && document.activeElement.id, sw: b.scrollWidth, cw: b.clientWidth, pw: document.documentElement.scrollWidth, iw: innerWidth,
      inert: document.getElementById('layout').inert, text: dlg.textContent };
  });
  const L = `${label} full answer`;
  R.check(d.open && d.role === 'dialog' && d.modal === 'true' && d.inert, `[${L}] dialog ${JSON.stringify([d.open, d.role, d.modal, d.inert])}`);
  R.check(d.title === TT('gc.ak8.full.title', { m: sess.letters[u], c: it.combo }), `[${L}] title "${d.title}"`);
  const wantQ = ['1.1', '1.2'].concat(ALL_Q_O);
  R.check(JSON.stringify(d.qs) === JSON.stringify(wantQ) && d.qs.slice().sort(natCmp).join() === d.qs.join(), `[${L}] questions ${d.qs.join(',')} (expected ${wantQ.join(',')} in numeric order)`);
  R.check(d.heads[0] === TT('gc.ak.rxK', { c: it.combo }) && d.heads.length === 6, `[${L}] headings ${JSON.stringify(d.heads)}`);
  R.check(JSON.stringify(d.rx) === JSON.stringify(rxDrugs(it.unit, it.combo)), `[${L}] regimen ${JSON.stringify(d.rx)} (expected ${JSON.stringify(rxDrugs(it.unit, it.combo))}, 신규 → 유지 → 감량 → 중단)`);
  R.check(d.nCur === 1 && d.cur === it.question && d.tag === TT('gc.ak8.full.this') && d.inView, `[${L}] current ${d.nCur} "${d.cur}" tag "${d.tag}" in view ${d.inView}`);
  const badRows = wantQ.filter((q, i) => { const a = ansParts(it.unit, /^1\./.test(q) ? 0 : it.combo, q); return a && !evStrip(d.rows[i] || '').includes(evStrip(a)); });
  R.check(!badRows.length, `[${L}] rows without their answer: ${badRows.join(',')}`);
  const e1 = evStep1(it, out, rev);
  R.check(d.curFlags === e1.body.text, `[${L}] marks of the current answer ${flagDiff(d.curFlags, e1.body.text)}`);
  R.check(d.focus === 'refDlgClose' && d.sw <= d.cw + 1 && d.pw <= d.iw + 1, `[${L}] focus ${d.focus}, body ${d.sw}/${d.cw}, page ${d.pw}/${d.iw}`);
  R.check(!MET_RE.test(d.text) && !BLIND.re.test(d.text), `[${L}] 'Met' or a model name in the dialog`);
  if ((R.fullShots = (R.fullShots || 0) + 1) <= 2) await shot(R, 'full_answer');
  if (how === 'escape') await page.keyboard.press('Escape'); else await page.click('#refDlgClose');
  await page.waitForSelector('#refDlg', { state: 'hidden', timeout: 3000 }).catch(() => {});
  const c = await page.evaluate(() => ({ hidden: document.getElementById('refDlg').hidden, inert: document.getElementById('layout').inert,
    back: !!document.activeElement && document.activeElement.getAttribute('data-act') === 'fullans' }));
  R.check(c.hidden && !c.inert && c.back, `[${L}] closed by ${how}: ${JSON.stringify(c)} (the focus back on 「전체 답변 보기」)`);
  const o = ((await S(page)).j || {}).opened || {};
  R.check(o.full_answer === true, `[${L}] opened.full_answer ${o.full_answer}`);
}
// the element's guideline sources (button inside 「감점 기준」): every passage KO above EN when translated, never 'AI 추정'
async function checkSrcDialog(R, sess, it, label, panelKey) {
  const page = R.page, en = R.lang === 'en', TT = en ? TE : T, segs = evSegs(it);
  const sel = `#${AK_PNL[panelKey]} .gc-ak-srcbtn`;
  if (!(await page.$(sel))) return false;
  await page.click(sel);
  await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
  await sleep(100);
  sess.opened[it.id].refs++; sess.opened[it.id].source = true;
  const d = await page.evaluate(() => {
    const b = document.getElementById('refDlgBody');
    return { title: document.getElementById('refDlgTitle').textContent, text: document.getElementById('refDlg').textContent, est: b.querySelectorAll('.gc-psg-how, .gc-ak-est').length,
      lead: b.querySelectorAll('.gc-rd-lead').length, jumps: b.querySelectorAll('ul.gc-rd-items button.gc-rd-jump').length,
      psgs: Array.from(b.querySelectorAll('section.gc-rd-item .gc-psg')).map(p => { const k2 = p.querySelector(':scope > .gc-psg2'), pl = p.querySelector(':scope > p.gc-psg-t');
        return k2 ? { ko: (k2.querySelector('.gc-psg-ko') || {}).textContent || null, en: (k2.querySelector('.gc-psg-en') || {}).textContent || null, hs: Array.from(k2.querySelectorAll(':scope > p.gc-psg-h')).map(h => h.textContent) }
          : { plain: pl ? pl.textContent : null }; }),
      sw: b.scrollWidth, cw: b.clientWidth };
  });
  const L = `${label} sources dialog`;
  R.check(d.title === TT('gc.refdlg.srcTitle', { el: it.element }), `[${L}] title "${d.title}"`);
  R.check(!d.est && !/AI 추정|AI-estimated/i.test(d.text), `[${L}] 'AI 추정' in the guideline sources (${d.est})`);
  // no lead line (the count is on the button that opens the dialog; the sources list is a list of buttons) — the list comes first
  R.check(!d.lead && d.jumps >= 1, `[${L}] lead line ${d.lead}, source buttons ${d.jumps}`);
  R.check(!MET_RE.test(d.text) && !BLIND.re.test(d.text) && d.sw <= d.cw + 1, `[${L}] 'Met' / model name / sideways scroll in the dialog`);
  const bad = [];
  d.psgs.forEach(p => {
    const txt = p.en !== undefined && p.en !== null ? p.en : p.plain, k = segs.indexOf(txt), tr = k >= 0 ? trOf(it, k) : null;
    if (k < 0) { bad.push(`unknown passage "${String(txt).slice(0, 30)}…"`); return; }
    if (tr && (p.ko !== tr.ko.join(' ') || JSON.stringify(p.hs) !== JSON.stringify([TT('gc.ak.psgKo'), TT('gc.ak.psgEn')]))) bad.push(`passage ${k}: Korean "${String(p.ko).slice(0, 30)}…" headings ${JSON.stringify(p.hs)}`);
    if (!tr && p.plain === undefined) bad.push(`passage ${k} without a translation shown as KO/EN`);
  });
  R.check(!bad.length && d.psgs.length > 0, `[${L}] passages: ${bad.slice(0, 3).join(' | ')} (${d.psgs.length} shown)`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#refDlg', { state: 'hidden', timeout: 3000 }).catch(() => {});
  return true;
}
// the judgments a text cites (peer markers): the pop-up shows the cited criterion as bullets, no 'Met' / 'Not met'
async function checkPeers(R, sess, it, label, where) {
  const page = R.page, en = R.lang === 'en', TT = en ? TE : T;
  const btns = await page.evaluate((w) => Array.from(document.querySelectorAll(`${w === 'audit' ? '#gcStep3' : '#gcStep2'} .gc-refmk.k-peer[data-ref]`))
    .map(b => ({ idx: b.getAttribute('data-ref'), peer: b.getAttribute('data-peer') })), where);
  const n = (it.peers || []).filter(p => p.by === where).length;
  R.check(btns.length === n, `[${label}] ${btns.length} peer markers in ${where} (expected ${n})`);
  for (const b of btns) {
    const p = it.peers[Number(b.peer)];
    if (!p) continue;
    const sel = `#main [data-ref="${b.idx}"]`;
    await page.click(sel);
    await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
    await sleep(80);
    sess.opened[it.id].refs++; sess.opened[it.id].peers++;
    const d = await page.evaluate(() => {
      const D = document.getElementById('refDlgBody'), c = D.querySelector('.gc-rd-peer .gc-ak-elem'), one = c && c.querySelector(':scope > p.gc-ak-ct'), list = c && c.querySelector(':scope > div.gc-ak-clw');
      return { title: document.getElementById('refDlgTitle').textContent, text: document.getElementById('refDlg').textContent, vd: (D.querySelector('.gc-rd-peer .gc-ak-rater-h .vd') || {}).textContent || null,
        crit: (one || list) ? (one || list).textContent.replace(/\s+/g, '') : null, lis: list ? list.querySelectorAll('li').length : 0, toggle: !!D.querySelector('[data-pd="crit"]'),
        why: (D.querySelector('.gc-rd-peer .gc-ak-rater .gc-why') || {}).textContent || null };
    });
    const L = `${label} peer ${p.cite || b.peer}`;
    R.check(d.title === TT(p.by === 'rater' ? 'gc.refdlg.peerTitleR' : 'gc.refdlg.peerTitle'), `[${L}] title "${d.title}"`);
    R.check(!MET_RE.test(d.text) && !BLIND.re.test(d.text), `[${L}] 'Met' / model name in the pop-up`);
    R.check(d.vd === vLabel(p.rater.verdict, R.lang) && d.why === (screenTerms(p.rater.reason).trim() || '—'), `[${L}] cited AI rater "${d.vd}" / reason`);
    const crit = String(p.criterion || '');
    R.check(d.crit === evStrip(crit) && !d.toggle && (sentCount(crit) === 1 && !topHeads(crit).length ? true : d.lis > 0), `[${L}] cited criterion as bullets: text ${d.crit === evStrip(crit)} bullets ${d.lis} toggle ${d.toggle}`);
    (R.peersSeen = R.peersSeen || new Set()).add(it.id + '#' + b.peer);
    if (R.refN++ % 2) await page.keyboard.press('Escape'); else await page.click('#refDlgClose');
    await page.waitForSelector('#refDlg', { state: 'hidden', timeout: 3000 }).catch(() => {});
    const back = await page.evaluate((s) => document.activeElement === document.querySelector(s), sel);
    R.check(back, `[${L}] the focus did not return to the marker`);
  }
}

// answers: a plan per judgment (rotating), the clicks, the state the app keeps
function planAnswer(g, it) {
  const rl = raterList(it), al = reasonList(it).filter(r => r.id !== 'other'), p = g % 4;
  const opp = it.rater.verdict === 'met' ? 'deducted' : 'met';
  if (p === 0) return { r_agree: true, a_agree: true };
  if (p === 1) return { r_agree: false, r_verdict: 'same', r_reasons: [rl[g % (rl.length - 1)].id], a_agree: false, a_reasons: [al[0].id] };
  if (p === 2) return { r_agree: false, r_verdict: opp, r_reasons: ['other'], r_other: `e2e 기타 ${it.element}`, a_agree: true };
  return { r_agree: true, a_agree: false, a_reasons: al.slice(0, 2).map(r => r.id).concat(['other']), a_other: `e2e 감사 기타 ${it.element}` };
}
const physOf = (it, a) => (a.r_agree || a.r_verdict === 'same' ? it.rater.verdict : a.r_verdict);
async function answerQ1(R, it, a, label) {
  const page = R.page;
  await page.click(`#gcQ1 [data-q1="${a.r_agree ? 1 : 0}"]`);
  if (!a.r_agree) {
    await page.click(`#gcQ1 [data-q1v="${a.r_verdict}"]`);
    // the correct verdict's labels in 감점 words ('감점 그대로' / '감점 없음' …)
    const opts = await page.$$eval('#gcQ1 [data-q1v]', els => els.map(e => [e.getAttribute('data-q1v'), (e.querySelector('b') || e).textContent]));
    const TT = R.lang === 'en' ? TE : T;
    const want = ['same'].concat(VERDICT_IDS.filter(v => v !== it.rater.verdict)).map(id => [id, id === 'same' ? TT('gc.q1.same', { v: vLabel(it.rater.verdict, R.lang) }) : vLabel(id, R.lang)]);
    R.check(JSON.stringify(opts) === JSON.stringify(want), `[${label}] the correct verdict options ${JSON.stringify(opts)} (expected ${JSON.stringify(want)})`);
    for (const c of a.r_reasons) await page.click(`#gcQ1 [data-q1r="${c}"]`);
    if (a.r_reasons.includes('other')) await page.fill('#gcQ1o', a.r_other);
  }
  await page.waitForSelector('#gcStep3', { timeout: 4000 });
}
async function answerQ2(R, it, a) {
  const page = R.page;
  await page.click(`#gcQ2 [data-q2="${a.a_agree ? 1 : 0}"]`);
  if (!a.a_agree) {
    for (const c of a.a_reasons) await page.click(`#gcQ2 [data-q2r="${c}"]`);
    if (a.a_reasons.includes('other')) await page.fill('#gcQ2o', a.a_other);
  }
}
async function checkAnswerState(R, it, a, label) {
  const j = (await S(R.page)).j || {}, rl = raterList(it), al = reasonList(it);
  const got = { r_agree: j.r_agree, r_verdict: j.r_verdict || null, r_reasons: pickedOf(rl, j.r_reasons), r_other: j.r_other || '', a_agree: j.a_agree,
    a_reasons: pickedOf(al, j.a_reasons), a_other: j.a_other || '', revealed: !!j.revealed };
  const want = { r_agree: a.r_agree, r_verdict: a.r_agree ? null : a.r_verdict, r_reasons: a.r_agree ? [] : pickedOf(rl, a.r_reasons), r_other: a.r_other || '',
    a_agree: a.a_agree, a_reasons: a.a_agree ? [] : pickedOf(al, a.a_reasons), a_other: a.a_other || '', revealed: true };
  R.check(JSON.stringify(got) === JSON.stringify(want), `[${label}] answers ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`);
  const dis = await R.page.evaluate(() => (document.querySelector('#dock [data-act="next"]') || { getAttribute: () => 'missing' }).getAttribute('aria-disabled'));
  R.check(dis === null, `[${label}] [다음] aria-disabled ${dis} after both questions`);
  // question 1 / 2 asks in the screen's words (the verdict in 감점 words)
  const q = await R.page.evaluate(() => ({ s1: (document.querySelector('#gcQ1 .gc-q-sub') || {}).textContent || null, s2: (document.querySelector('#gcQ2 .gc-q-sub') || {}).textContent || null }));
  const X = R.lang === 'en' ? TXE : TX, TT = R.lang === 'en' ? TE : T, mk = markKey(it.audits[0].mark), rv = it.rater.verdict, vl = (id) => vLabel(id, R.lang);
  const op = it.audits[0].corrected && it.audits[0].corrected !== rv ? X('gc.q2.op.changedHtml', { from: vl(rv), to: vl(it.final) })
    : X(it.audits[0].mark === 'major' ? 'gc.q2.op.majorKeptHtml' : 'gc.q2.op.keptHtml', { vd: vl(rv) });
  R.check(q.s1 === X('gc.q1.subAkHtml', { nb: '2', vd: vl(rv) }) && q.s2 === X('gc.q2.subHtml', { op: `${MARK[mk]} ${TT(`gc.instrument.mark.${mk}.label`)} ${op}` }),
    `[${label}] question subs "${q.s1}" / "${q.s2}"`);
}

// one judgment, the full treatment (ext = the run checks the extras: dialogs, peer pop-ups)
async function runJudgment(R, sess, u, it, k, n, o = {}) {
  const label = `${sess.part}${sess.seq} ${sess.letters[u]}/${it.patient} C${it.combo} ${k}/${n} ${it.element}`;
  sess.opened[it.id] = sess.opened[it.id] || { criterion: false, full_answer: false, source: false, refs: 0, peers: 0, cites: 0, patient: false };
  await checkItem(R, sess, u, it, k, n, label, false);
  const crit = !!String(it.criterion || '').trim(), LR = evCiteList8(it, 'r'), LA = evCiteList8(it, 'a');
  if (o.full) await checkFullDialog(R, sess, u, it, label, false, R.refN++ % 2 ? 'escape' : 'button');
  // ② toggles: 「감점 기준」 then 「인용 출처」 (exclusive), the sources dialog from inside 「감점 기준」 on the first judgment of each answer
  if (crit) { await toggle(R, sess, it, 'crit', label); if (k === 1 && o.src) await checkSrcDialog(R, sess, it, label, 'crit'); }
  if (LR.length) { await toggle(R, sess, it, 'r', label); if (!R.openShot && LR.some(e => e.t === 'psg') && trOf(it, LR.find(e => e.t === 'psg').k)) { R.openShot = true; await shot(R, 'cites_r_open'); } }
  if (o.peers) await checkPeers(R, sess, it, label, 'rater');
  const a = planAnswer(R.g++, it);
  sess.ans[it.id] = { ...a, u, k };
  await answerQ1(R, it, a, label);
  await checkItem(R, sess, u, it, k, n, label + ' q1', true);
  // ③ its own toggles; ② stays as it was (the AI rater's marks only — checked by checkEvidence)
  if (crit) await toggle(R, sess, it, 'critA', label + ' ③');
  if (LA.length) { await toggle(R, sess, it, 'a', label + ' ③'); if (!R.aShot && LA.some(e => e.qr)) { R.aShot = true; await shot(R, 'cites_a_open'); } }
  if (o.peers) await checkPeers(R, sess, it, label, 'audit');
  if (o.full2) await checkFullDialog(R, sess, u, it, label + ' q1', true, R.refN++ % 2 ? 'escape' : 'button');
  await answerQ2(R, it, a);
  await checkAnswerState(R, it, a, label);
  if (o.shot) await shot(R, `item_${sess.part}_${it.element}`, true);
  sess.items.push(it);
  await clickNext(R, label);
}

// one Part: per answer the choice → its judgments → final → done
async function runPart(R, sess, o = {}) {
  const page = R.page;
  for (let u = 0; u < sess.order.length; u++) {
    const key = sess.order[u], combo = sess.plan.combo(key), L = `${sess.part}${sess.seq} ${sess.letters[u]}/${G.units[key].patient} choice`;
    await checkChoice(R, sess, u, { chosen: 0, sel: 0 }, L);
    if (u === 0 && !R.choiceShot) { R.choiceShot = true; await shot(R, 'choice', true); }
    if (u === 1 && !R.choiceShot2) { R.choiceShot2 = true; await shot(R, 'choice_second', true); }
    // the 「처방 자세히」 table of the planned card opens (a <details>)
    await page.click(`details.gc-rx[data-rx="${combo}"] > summary`);
    await page.waitForSelector(`details.gc-rx[data-rx="${combo}"][open]`);
    await pickCombo(R, combo);
    await checkChoice(R, sess, u, { chosen: 0, sel: combo }, L + ' picked');
    await clickNext(R, L);
    const s = await S(page), ch = s.choices[key] || {};
    R.check(ch.combo === combo && ch.switches === 0 && JSON.stringify((ch.history || []).map(h => h.combo)) === JSON.stringify([combo]) && JSON.stringify(ch.details_opened) === JSON.stringify([combo]),
      `[${L}] choice ${JSON.stringify(ch)} (expected combo ${combo}, switches 0, history [${combo}], details [${combo}])`);
    sess.choice[key] = combo;
    const list = akItems(key, combo);
    R.check(list.length === 4 && s.nItems === sess.items.length + list.length, `[${L}] ${list.length} judgments in the combination, ${s.nItems} in the session`);
    for (let k = 1; k <= list.length; k++) {
      await runJudgment(R, sess, u, list[k - 1], k, list.length, { full: k === 1, full2: k === 2, src: true, peers: !!(list[k - 1].peers || []).length, shot: u === 0 && k === 1 && !R.itemShot && (R.itemShot = true) });
      if (k === 2) {
        // back to a judgment whose audit is open (drawn anew): ② still the AI rater's marks only, ③ and the answers as left
        const L2 = `${sess.part}${sess.seq} ${sess.letters[u]} C${combo} 2/${list.length} revisit`;
        await clickBack(R, L2);
        await checkItem(R, sess, u, list[1], 2, list.length, L2, true, true);
        await checkAnswerState(R, list[1], sess.ans[list[1].id], L2);
        await clickNext(R, L2);
      }
    }
  }
  await checkFinal(R, sess);
  await submit(R, sess);
  await checkDone(R, sess);
}
const counts = (sess) => {
  let rA = 0, rD = 0, aA = 0, aD = 0;
  sess.items.forEach(it => { const a = sess.ans[it.id]; if (a.r_agree) rA++; else rD++; if (a.a_agree) aA++; else aD++; });
  return { rA, rD, aA, aD };
};
async function checkFinal(R, sess) {
  const page = R.page, c = counts(sess), label = `${sess.part}${sess.seq} final`, en = R.lang === 'en', TT = en ? TE : T;
  const d = await page.evaluate(() => ({
    h1: (document.querySelector('#main h1') || {}).textContent, stats: Array.from(document.querySelectorAll('#main .stat')).map(x => [x.querySelector('b').textContent, x.querySelector('span').textContent]),
    units: Array.from(document.querySelectorAll('.gc-recap > li.gc-recap-unit')).map(x => (x.querySelector('.gc-recap-ut') || x).textContent),
    sw: Array.from(document.querySelectorAll('.gc-recap > li.gc-recap-unit')).map(x => { const b = x.querySelector('button[data-edit]'); return b ? [b.textContent, b.getAttribute('aria-label')] : null; }),
    rows: Array.from(document.querySelectorAll('.gc-recap > li.gc-recap-row')).map(x => ({ no: x.querySelector('.gc-r-no').textContent, t: x.querySelector('.gc-r-t').textContent,
      pv: (x.querySelector('.gc-r-pv .vd') || {}).textContent || null, aria: x.querySelector('[data-edit]').getAttribute('aria-label') })),
    top: document.getElementById('topbarProgress').textContent
  }));
  R.check(d.h1 === TT('gc.fin.title', { n: sess.items.length }) && sess.items.length === 16, `[${label}] final title "${d.h1}" (${sess.items.length} judgments)`);
  R.check(JSON.stringify(d.stats) === JSON.stringify([[`${c.rA} · ${c.rD}`, TT('gc.stat.r')], [`${c.aA} · ${c.aD}`, TT('gc.stat.a')]]), `[${label}] stats ${JSON.stringify(d.stats)}`);
  const units = sess.order.map((k, u) => TT('gc.ak8.recapModel', { p: G.units[k].patient, m: sess.letters[u], c: sess.choice[k] }));
  R.check(JSON.stringify(d.units) === JSON.stringify(units), `[${label}] recap models ${JSON.stringify(d.units)} (expected ${JSON.stringify(units)})`);
  // each model heading: 「조합 바꾸기」 (review A3 — the choice can still be changed after model D)
  const sw = sess.order.map((k, u) => [TT('gc.ak8.recapSwitch'), TT('gc.ak8.recapSwitchAria', { p: G.units[k].patient, m: sess.letters[u] })]);
  R.check(JSON.stringify(d.sw) === JSON.stringify(sw), `[${label}] recap 「조합 바꾸기」 ${JSON.stringify(d.sw)} (expected ${JSON.stringify(sw)})`);
  let bad = 0;
  sess.items.forEach((it, x) => {
    const r = d.rows[x] || {}, a = sess.ans[it.id];
    const ok = r.no === String(a.k) && r.t === `${it.element} · ${it.title}` && r.pv === vLabel(physOf(it, a), R.lang) && r.aria === TT('gc.ak8.recapEditAria', { p: it.patient, m: sess.letters[a.u], k: a.k });
    if (!ok && ++bad <= 3) R.fail(`[${label}] recap row ${x + 1} ${JSON.stringify(r)} for ${it.id}`);
  });
  R.check(!bad && d.rows.length === sess.items.length, `[${label}] ${d.rows.length} recap rows (${bad} wrong)`);
  await checkScreen(R, label);
  if (!R.finalShot) { R.finalShot = true; await shot(R, 'final', true); }
}
async function submit(R, sess) {
  const page = R.page;
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(450);
  await page.click('#submitBtn');
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 8000 });
}
// the done screen; the gc_finish payload (preview: in the outbox; backend: sent)
async function checkDone(R, sess) {
  const page = R.page, label = `${sess.part}${sess.seq} done`, en = R.lang === 'en', TT = en ? TE : T;
  if (BACKEND) await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return !s.outbox.length && s.net.status === 'ok'; }, null, { timeout: 20000 }).catch(() => {});
  await sleep(200);
  const d = await page.evaluate(() => ({ status: (document.querySelector('#main .status-line') || {}).textContent,
    next: Array.from(document.querySelectorAll('[data-next-part]')).map(b => [b.getAttribute('data-next-part'), b.textContent]) }));
  R.check(d.status === TT(BACKEND ? 'gc.done.ok' : 'gc.done.preview'), `[${label}] status "${d.status}"`);
  const others = PARTS.filter(p => p.id !== sess.part && !(sess.donePrev || []).includes(p.id));
  R.check(JSON.stringify(d.next) === JSON.stringify(others.map(p => [p.id, TT('gc.done.nextBtn', { part: en ? p.label.en : p.label.ko }) + ' ' + minText(p, R.lang)])), `[${label}] next Parts ${JSON.stringify(d.next)}`);
  await checkScreen(R, label);
  const list = BACKEND ? R.posts : await outboxOf(page);
  checkFinish(R, sess, list, label);
}
function checkFinish(R, sess, list, label) {
  const fin = list.filter(p => p.session_id === sess.sessionId && p.action === 'gc_finish');
  if (!R.check(fin.length === 1, `[${label}] ${fin.length} gc_finish payloads`)) return null;
  const f = fin[0];
  R.check(f.kind === 'audit_check' && f.set_id === SET && f.instrument_version === AKV && f.app_version === GC_CONFIG.APP_VERSION && f.part === sess.part,
    `[${label}] gc_finish ${JSON.stringify({ kind: f.kind, set: f.set_id, iv: f.instrument_version === AKV, app: f.app_version, part: f.part })}`);
  const ch = (f.choices || []).map(c => [c.unit, c.unit_order, c.combo]);
  R.check(JSON.stringify(ch) === JSON.stringify(sess.order.map((k, u) => [k, u + 1, sess.choice[k]])), `[${label}] gc_finish choices ${JSON.stringify(ch)}`);
  R.check(f.judgments.length === 16 && JSON.stringify(f.judgments.map(j => j.item_id)) === JSON.stringify(sess.items.map(it => it.id)),
    `[${label}] gc_finish judgments ${f.judgments.length} ${JSON.stringify(f.judgments.map(j => j.item_id).slice(0, 3))}… (expected the 16 of the current choices in screen order)`);
  let bad = 0;
  f.judgments.forEach(j => {
    const it = ITEM[j.item_id], a = sess.ans[j.item_id];
    if (!it || !a) { bad++; return; }
    const rl = raterList(it), al = reasonList(it), phys = physOf(it, a), o = sess.opened[it.id];
    const want = { kind: 'audit_check', unit: it.unit, combo: it.combo, cell: it.cell, rater_agree: a.r_agree, rater_verdict_agree: phys === it.rater.verdict,
      rater_reasons: a.r_agree ? [] : pickedOf(rl, a.r_reasons), rater_reasons_ko: a.r_agree ? [] : labelsKo(rl, a.r_reasons), rater_other: a.r_agree ? '' : (a.r_other || ''),
      audit_agree: a.a_agree, audit_reasons: a.a_agree ? [] : pickedOf(al, a.a_reasons), audit_other: a.a_agree ? '' : (a.a_other || ''),
      phys_verdict: phys, agree: phys === it.final, ai_final: it.final, rater_verdict: it.rater.verdict, audit_kind: auditKind(it), ui_lang: R.lang,
      opened_full: o ? o.full_answer : false, opened_crit: o ? o.criterion : false };
    const got = { kind: j.kind, unit: j.unit, combo: j.combo, cell: j.cell, rater_agree: j.rater_agree, rater_verdict_agree: j.rater_verdict_agree,
      rater_reasons: j.rater_reasons, rater_reasons_ko: j.rater_reasons_ko, rater_other: j.rater_other, audit_agree: j.audit_agree, audit_reasons: j.audit_reasons,
      audit_other: j.audit_other, phys_verdict: j.phys_verdict, agree: j.agree, ai_final: j.ai_final, rater_verdict: j.rater_verdict, audit_kind: j.audit_kind, ui_lang: j.ui_lang,
      opened_full: !!(j.opened || {}).full_answer, opened_crit: !!(j.opened || {}).criterion };
    if (JSON.stringify(got) !== JSON.stringify(want)) { if (++bad <= 3) R.fail(`[${label}] gc_finish ${j.item_id}: ${JSON.stringify(got)} (expected ${JSON.stringify(want)})`); }
  });
  R.check(!bad, `[${label}] ${bad} gc_finish judgments differ from the answers`);
  return f;
}
async function continueTo(R, prev, next, o) {
  const page = R.page;
  await page.click(`[data-next-part="${next}"]`);
  await sleep(520);
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  await checkPicker(R, { selected: next, done: [prev.part], label: `continue ${next}` });
  await checkScreen(R, `continue ${next}`);
  if (!BACKEND) await setSeq(page, o.seq);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; }, null, { timeout: 20000 });
  const sess = await sessionStarted(R, { part: next, seq: o.seq, plan: o.plan });
  const s = await S(page);
  R.check(s.linked === prev.sessionId && s.session_ordinal === 2 && JSON.stringify(s.done_parts) === JSON.stringify([prev.part]) && s.evaluator_id === prev.evaluatorId,
    `[continue ${next}] linked ${s.linked === prev.sessionId} ordinal ${s.session_ordinal} done ${s.done_parts}`);
  sess.donePrev = [prev.part];
  return sess;
}
// the combination of each answer in run s: ((s + its place in the Part's first sequence) mod 3) + 1 — all three over s = 0..3
const planFor = (s) => ({ combo: (key) => { const p = PARTS.find(x => x.sequences[0].includes(key)); return ((s + p.sequences[0].indexOf(key)) % 3) + 1; } });

// ---------------------------------------------------------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------------------------------------------------------
const COVER = { items: new Set(), orders: new Set() };
async function runChain(browser, name, dev, ctxOpts, s) {
  const R = makeRun(name);
  await newPage(browser, R, dev, ctxOpts);
  try {
    const s1 = await intro(R, { part: 'A', seq: s, plan: planFor(s) });
    await runPart(R, s1);
    const s2 = await continueTo(R, s1, 'B', { seq: (s + 1) % 4, plan: planFor(s) });
    await runPart(R, s2);
    [s1, s2].forEach(x => { x.items.forEach(it => COVER.items.add(it.id)); COVER.orders.add(`${x.part}${x.seq}`); });
    R.log(`orders ${R.orders.join(' ')}; ${s1.items.length + s2.items.length} judgments; KO/EN passages ${(R.koPsg || new Set()).size} (marked ${(R.koMarked || new Set()).size}, shortened ${(R.koShort || new Set()).size}); plain ${(R.plainPsg || new Set()).size}; peers ${(R.peersSeen || new Set()).size}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// English UI: the start card, one answer with every toggle and the full-answer dialog
async function runEn(browser) {
  const R = makeRun('en');
  const page = await newPage(browser, R, 'desktop', { lang: 'en' });
  try {
    const sess = await intro(R, { part: 'A', seq: 1, plan: planFor(1) });
    const u = 0, key = sess.order[u], combo = sess.plan.combo(key);
    await checkChoice(R, sess, u, { chosen: 0, sel: 0 }, 'en choice');
    await pickCombo(R, combo);
    await clickNext(R, 'en choice');
    sess.choice[key] = combo;
    const list = akItems(key, combo);
    for (let k = 1; k <= list.length; k++) await runJudgment(R, sess, u, list[k - 1], k, list.length, { full: k === 1, src: k === 1, peers: !!(list[k - 1].peers || []).length, shot: k === 1 });
    const s = await S(page);
    R.check(s.c && s.u === 1, `[en] after model A's judgments: the next choice (${s.c} ${s.u})`);
    await checkChoice(R, sess, 1, { chosen: 0, sel: 0 }, 'en choice 2');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// the combination change (impl2 scenario) — shared by 'switch' (preview) and 'be-switch' (backend)
async function confirmInfo(page) {
  return page.evaluate(() => { const d = document.getElementById('cfmDlg'); return d && !d.hidden ? { msg: d.querySelector('#cfmMsg').textContent, yes: d.querySelector('#cfmYes').textContent,
    no: d.querySelector('#cfmNo').textContent, role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), focus: document.activeElement && document.activeElement.id,
    inert: document.getElementById('layout').inert } : null; });
}
async function quickJudgment(R, sess, u, it, k, n, o = {}) {
  const label = `${sess.part} ${sess.letters[u]} C${it.combo} ${k}/${n}`;
  sess.opened[it.id] = sess.opened[it.id] || { criterion: false, full_answer: false, source: false, refs: 0, peers: 0, cites: 0, patient: false };
  if (o.check) await checkItem(R, sess, u, it, k, n, label, false);
  const a = planAnswer(R.g++, it);
  sess.ans[it.id] = { ...a, u, k };
  await answerQ1(R, it, a, label);
  if (o.stopAfterQ1) return a;
  await answerQ2(R, it, a);
  await checkAnswerState(R, it, a, label);
  if (o.next !== false) await clickNext(R, label);
  return a;
}
async function backTo(R, test, label, max = 12) {
  for (let x = 0; x < max; x++) {
    const s = await S(R.page);
    if (test(s)) return s;
    await clickBack(R, label);
  }
  throw new Error(`[${label}] did not reach the step`);
}
async function switchScenario(R, sess) {
  const page = R.page, u0 = 0, k0 = sess.order[0], m = sess.letters[0], p0 = G.units[k0].patient, TT = T;
  const c1 = akItems(k0, 1), c2 = akItems(k0, 2);
  // model A: C1 → two judgments answered, on judgment 3
  await checkChoice(R, sess, u0, { chosen: 0, sel: 0 }, 'switch choice');
  await pickCombo(R, 1);
  await clickNext(R, 'switch start C1');
  let s = await S(page);
  R.check(s.choices[k0].combo === 1 && s.choices[k0].switches === 0 && JSON.stringify(s.choices[k0].history.map(h => h.combo)) === '[1]', `[switch] lock C1 ${JSON.stringify(s.choices[k0])}`);
  sess.choice[k0] = 1;
  const a1 = await quickJudgment(R, sess, u0, c1[0], 1, 4, { check: true });
  const a2 = await quickJudgment(R, sess, u0, c1[1], 2, 4);
  s = await S(page);
  R.check(s.itemId === c1[2].id, `[switch] on C1 judgment 3 (${s.itemId})`);
  // back to the choice: 「계속」, the chosen card tagged, nothing locked
  s = await backTo(R, (x) => x.c && x.u === 0, 'switch back');
  await checkChoice(R, sess, u0, { chosen: 1, sel: 1 }, 'switch revisit');
  if (!R.revisitShot) { R.revisitShot = true; await shot(R, 'choice_revisit', true); }
  // card 2 → 「조합 2로 바꾸기」 → the confirm (C1 has answers)
  await pickCombo(R, 2);
  await checkChoice(R, sess, u0, { chosen: 1, sel: 2 }, 'switch picked 2');
  await clickNext(R, 'switch ask');
  let cf = await confirmInfo(page);
  R.check(!!cf && cf.msg === TT('gc.ak8.switchQ', { k: 2, ro: josa('2', 'ro') }) && cf.yes === TT('gc.ak8.switchOk') && cf.no === TT('gc.ak8.switchCancel') &&
    cf.role === 'alertdialog' && cf.modal === 'true' && cf.focus === 'cfmNo' && cf.inert, `[switch] confirm ${JSON.stringify(cf)}`);
  await checkScreen(R, 'switch confirm');
  if (!R.cfmShot) { R.cfmShot = true; await shot(R, 'confirm'); }
  // 취소 keeps C1 (and the selected card 2)
  await sleep(400);
  await page.click('#cfmNo');
  await sleep(150);
  s = await S(page);
  R.check(!(await confirmInfo(page)) && s.c && s.u === 0 && s.choices[k0].combo === 1 && s.choices[k0].switches === 0, `[switch] 취소: ${JSON.stringify(s.choices[k0])} on choice ${s.c}`);
  const fb = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-act'));
  R.check(fb === 'next', `[switch] the focus after 취소 on ${fb} (expected the dock button)`);
  // Escape cancels too
  await clickNext(R, 'switch ask 2');
  await sleep(400);
  await page.keyboard.press('Escape');
  await sleep(150);
  s = await S(page);
  R.check(!(await confirmInfo(page)) && s.c && s.choices[k0].combo === 1, `[switch] Escape: ${JSON.stringify(s.choices[k0])}`);
  // 바꾸기 → C2 judgment 1
  await clickNext(R, 'switch ask 3');
  await sleep(400);
  await page.click('#cfmYes');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(), st = window.__GC_APP__.steps()[s.stepIdx]; return st && st.i >= 0; }, null, { timeout: 5000 });
  s = await S(page);
  R.check(s.choices[k0].combo === 2 && s.choices[k0].switches === 1 && JSON.stringify(s.choices[k0].history.map(h => h.combo)) === '[1,2]' && s.itemId === c2[0].id,
    `[switch] switched to C2: ${JSON.stringify(s.choices[k0])} on ${s.itemId} (expected ${c2[0].id})`);
  sess.choice[k0] = 2;
  if (BACKEND) {
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    const D = await sheetsNow(), ch = D.CH.filter(r => r.SessionId === sess.sessionId);
    R.check(ch.length === 1 && ch[0].UnitKey === k0 && Number(ch[0].ChosenCombo) === 2, `[be-switch] GC_Choices after the switch ${JSON.stringify(ch.map(r => [r.UnitKey, r.ChosenCombo]))} (expected one row, C2)`);
    const raw = D.RAW.filter(r => r.SessionId === sess.sessionId && r.Action === 'gc_progress' && /"switches":1/.test(r.Payload || ''));
    R.check(raw.length >= 1, `[be-switch] no gc_progress with switches 1 in GC_Raw`);
  }
  // all of C2 (counts per model 4)
  for (let k = 1; k <= 4; k++) await quickJudgment(R, sess, u0, c2[k - 1], k, 4, { check: k === 1 });
  s = await S(page);
  R.check(s.c && s.u === 1, `[switch] after C2: model ${sess.letters[1]}'s choice (${s.c} ${s.u})`);
  await checkChoice(R, sess, 1, { chosen: 0, sel: 0 }, 'switch u1 choice');
  // back to model A's choice, C1 again → the confirm (C2 has answers) → the first unanswered C1 judgment (3)
  s = await backTo(R, (x) => x.c && x.u === 0, 'switch back 2');
  await checkChoice(R, sess, u0, { chosen: 2, sel: 2 }, 'switch revisit 2');
  await pickCombo(R, 1);
  await clickNext(R, 'switch ask back');
  cf = await confirmInfo(page);
  R.check(!!cf && cf.msg === TT('gc.ak8.switchQ', { k: 1, ro: josa('1', 'ro') }), `[switch] confirm back ${JSON.stringify(cf)}`);
  await sleep(400);
  await page.click('#cfmYes');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(), st = window.__GC_APP__.steps()[s.stepIdx]; return st && st.i >= 0; }, null, { timeout: 5000 });
  s = await S(page);
  R.check(s.choices[k0].combo === 1 && s.choices[k0].switches === 2 && JSON.stringify(s.choices[k0].history.map(h => h.combo)) === '[1,2,1]' && s.itemId === c1[2].id,
    `[switch] back to C1: ${JSON.stringify(s.choices[k0])} on ${s.itemId} (expected the first unanswered ${c1[2].id})`);
  sess.choice[k0] = 1;
  const top = await page.$eval('#topbarProgress', e => e.textContent);
  R.check(top === `${T('gc.ak.topModel', { l: m })} · ${p0} · 1/4 · ${T('gc.ak.topItem', { k: 3, n: 4 })}`, `[switch] top bar "${top}"`);
  // the earlier C1 answers are restored
  s = await backTo(R, (x) => x.itemId === c1[0].id, 'switch to C1 j1');
  await checkAnswerState(R, c1[0], a1, 'switch C1 j1 restored');
  const pressed = await page.$$eval('#gcQ1 [data-q1][aria-pressed="true"]', els => els.map(e => e.getAttribute('data-q1')));
  R.check(JSON.stringify(pressed) === JSON.stringify([a1.r_agree ? '1' : '0']), `[switch] C1 judgment 1 question 1 pressed ${JSON.stringify(pressed)}`);
  await clickNext(R, 'switch fwd 1');
  await checkAnswerState(R, c1[1], a2, 'switch C1 j2 restored');
  await clickNext(R, 'switch fwd 2');
  await quickJudgment(R, sess, u0, c1[2], 3, 4);
  // judgment 4: question 1 only, then a reload → the restart question → 「이어서 하기」 → the same judgment, the answer kept
  const a4 = await quickJudgment(R, sess, u0, c1[3], 4, 4, { stopAfterQ1: true });
  await sleep(400);
  await page.reload();
  await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state && window.__GC_APP__.asking, null, { timeout: 15000 });
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  const ask = await page.evaluate(() => ({ line: (document.querySelector('#resumeAsk .gc-resume-line') || {}).textContent, sub: (document.querySelector('#resumeBtn .gc-btn-sub') || {}).textContent,
    changed: !!document.getElementById('resumeChanged') }));
  const lab = PART(sess.part).label.ko;
  const lineRe = new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${lab} · ${p0} · 모델 ${m} · 1/4 · 판정 3건 완료$`);
  R.check(lineRe.test(ask.line || '') && ask.sub === T('gc.ak8.resume.at.akItem', { p: p0, m, k: 4 }) && !ask.changed, `[switch] restart question "${ask.line}" / "${ask.sub}" changed ${ask.changed}`);
  await checkScreen(R, 'switch restart question');
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(520);
  s = await S(page);
  R.check(s.itemId === c1[3].id && s.j && s.j.r_agree === a4.r_agree && s.choices[k0].combo === 1, `[switch] resumed on ${s.itemId} with question 1 ${s.j && s.j.r_agree}`);
  await answerQ2(R, c1[3], a4);
  await checkAnswerState(R, c1[3], a4, 'switch C1 j4 after reload');
  await clickNext(R, 'switch j4');
  sess.items.push(...c1);
  // model B: C1 started, back from its first judgment unanswered, C2 → no confirm (nothing answered in C1)
  const k1 = sess.order[1];
  await pickCombo(R, 1);
  await clickNext(R, 'switch u1 start');
  await clickBack(R, 'switch u1 back');
  await pickCombo(R, 2);
  await clickNext(R, 'switch u1 switch');
  await sleep(300);
  s = await S(page);
  R.check(!(await confirmInfo(page)) && s.choices[k1].combo === 2 && s.choices[k1].switches === 1 && s.itemId === akItems(k1, 2)[0].id,
    `[switch] untouched C1 → C2 without a confirm: ${JSON.stringify(s.choices[k1])} on ${s.itemId}`);
  sess.choice[k1] = 2;
  for (let u = 1; u < 4; u++) {
    const key = sess.order[u];
    if (u > 1) { const c = sess.plan.combo(key); await pickCombo(R, c); await clickNext(R, `switch u${u} start`); sess.choice[key] = c; }
    const list = akItems(key, sess.choice[key]);
    for (let k = 1; k <= list.length; k++) await quickJudgment(R, sess, u, list[k - 1], k, list.length);
    sess.items.push(...list);
  }
  s = await S(page);
  R.check(s.screen === 'final' && s.answered === 20, `[switch] final screen ${s.screen}; ${s.answered} judgments answered in the state (16 + C2's 4 kept)`);
  await checkFinal(R, sess);
  await submit(R, sess);
  await checkDone(R, sess);
  const f = checkFinish(R, sess, BACKEND ? R.posts : await outboxOf(page), 'switch finish');
  if (f) {
    const c0 = f.choices[0] || {};
    R.check(c0.switches === 2 && JSON.stringify((c0.history || []).map(h => h.combo)) === '[1,2,1]' && (c0.history || []).every(h => !isNaN(Date.parse(h.at))) &&
      !f.judgments.some(j => j.item_id.startsWith(k0 + '|C2|')), `[switch] gc_finish choice of model A ${JSON.stringify(c0)}; C2 judgments ${f.judgments.filter(j => j.item_id.startsWith(k0 + '|C2|')).length}`);
  }
  return sess;
}
async function runSwitch(browser) {
  const R = makeRun('switch');
  await newPage(browser, R, 'iPhone 13', { colorScheme: 'dark' });
  try {
    const sess = await intro(R, { part: 'A', seq: 0, plan: planFor(2) });
    await switchScenario(R, sess);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// 'nav' — review fixes of 2026-12-07: A1 the phone's back button (dialogs close, 「이전」, the first step leaves the page),
//   A2 a revisited choice opens at the cards, A3 「조합 바꾸기」 on the final screen (switch, unfinished judgments, back to the
//   summary), A5 「다음 답변」, B1 a takeover by another tab closes the combination-change confirm
// ---------------------------------------------------------------------------------------------------------------------------
const histOf = (page) => page.evaluate(() => ({ url: location.pathname + location.search, st: history.state }));
async function phoneBack(R, label) {
  const page = R.page;
  await sleep(520);   // the app ignores next / back for 450 ms after a screen change
  await page.goBack({ timeout: 8000 }).catch((e) => R.note(`[${label}] goBack: ${e.message.split('\n')[0]}`));
  await sleep(450);
}
async function cardsAt(page) {
  return page.evaluate(() => { const h = document.getElementById('gcPickH'), bar = document.getElementById('topbar'); if (!h) return null;
    return { top: Math.round(h.getBoundingClientRect().top), bar: bar ? bar.offsetHeight : 0, y: Math.round(window.scrollY), doc: document.documentElement.scrollHeight, vh: window.innerHeight }; });
}
const dockOf = (page) => page.evaluate(() => ({ next: (document.querySelector('#dock [data-act="next"]') || {}).textContent || null, back: !!document.querySelector('#dock [data-act="back"]') }));
async function runNav(browser) {
  const R = makeRun('nav');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    await page.goto(`${BASE}/`);   // the landing page first (where a physician comes from); the phone's back button leaves to it
    await page.waitForSelector('body');
    const sess = await intro(R, { part: 'A', seq: 1, plan: planFor(1) });
    const k0 = sess.order[0], c1 = akItems(k0, 1), gcPath = (await histOf(page)).url;
    let s, h, d, c;
    c = await cardsAt(page);
    R.check(c && c.y === 0, `[nav A2] a first visit of a choice screen starts at the top (scrollY ${c && c.y})`);
    await pickCombo(R, 1);
    await clickNext(R, 'nav start C1');
    sess.choice[k0] = 1;
    s = await S(page); h = await histOf(page);
    R.check(s.itemId === c1[0].id && h.st && h.st.gc8 === 6, `[nav A1] judgment 1 keeps six history entries for the back button after a tap (${s.itemId}, state ${JSON.stringify(h.st)})`);
    // A1: back with the full-answer dialog open → the dialog closes, the judgment stays, the focus back on the button
    await page.click('#gcStep1 [data-act="fullans"]');
    await page.waitForSelector('#refDlg:not([hidden])');
    sess.opened[c1[0].id] = { criterion: false, full_answer: true, source: false, refs: 0, peers: 0, cites: 0, patient: true };
    await phoneBack(R, 'nav back dialog');
    s = await S(page); h = await histOf(page);
    const dlg = await page.evaluate(() => ({ open: !document.getElementById('refDlg').hidden, inert: document.getElementById('layout').inert, focus: document.activeElement && document.activeElement.getAttribute('data-act') }));
    R.check(!dlg.open && !dlg.inert && dlg.focus === 'fullans' && s.itemId === c1[0].id && h.url === gcPath && h.st && h.st.gc8 >= 1,
      `[nav A1] back with 「전체 답변 보기」 open: dialog ${dlg.open} inert ${dlg.inert} focus ${dlg.focus} item ${s.itemId} url ${h.url} state ${JSON.stringify(h.st)}`);
    // the patient drawer closes the same way
    await page.click('#patientBtn');
    await page.waitForSelector('#drawer:not([hidden])');
    await phoneBack(R, 'nav back drawer');
    s = await S(page); h = await histOf(page);
    const dr = await page.evaluate(() => document.getElementById('drawer').hidden);
    R.check(dr && s.itemId === c1[0].id && h.url === gcPath, `[nav A1] back with the patient drawer open: hidden ${dr} item ${s.itemId} url ${h.url}`);
    // back on judgment 2 = 「이전」 (judgment 1, its answers kept)
    const a1 = await quickJudgment(R, sess, 0, c1[0], 1, 4);
    await phoneBack(R, 'nav back judgment 2');
    s = await S(page); h = await histOf(page);
    R.check(s.itemId === c1[0].id && h.url === gcPath && h.st && h.st.gc8 >= 1, `[nav A1] back on judgment 2 → judgment 1 (${s.itemId}) url ${h.url} state ${JSON.stringify(h.st)}`);
    await checkAnswerState(R, c1[0], a1, 'nav A1 judgment 1 after back');
    // back again → the choice screen (revisit): A2 it opens at the cards (the first answer of the patient has the full record above)
    await phoneBack(R, 'nav back choice');
    s = await S(page);
    R.check(s.c && s.u === 0 && s.stepIdx === 0, `[nav A1] back on judgment 1 → the choice screen (${s.c} ${s.u} ${s.stepIdx})`);
    c = await cardsAt(page);
    R.check(c && c.y > 200 && c.top >= c.bar && c.top <= c.bar + 40, `[nav A2] the revisited choice screen opens at 「처방 조합 3개」 ${JSON.stringify(c)}`);
    await checkChoice(R, sess, 0, { chosen: 1, sel: 1 }, 'nav revisit');
    await shot(R, 'revisit_cards');
    // B1: the confirm 「조합 2로 바꾸시겠습니까?」 open, another tab takes the session over → the confirm closes, the takeover button works
    await pickCombo(R, 2);
    await clickNext(R, 'nav ask');
    R.check(!!(await confirmInfo(page)), '[nav B1] the confirm did not open');
    const p2 = watchPage(R, await R.ctx.newPage());
    await p2.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await p2.waitForSelector('#resumeAsk', { timeout: 10000 });
    await p2.click('#resumeBtn');
    await p2.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await page.waitForSelector('#staleCard', { timeout: 8000 });
    const st1 = await page.evaluate(() => ({ cfm: !!document.querySelector('#cfmDlg:not([hidden])'), bd: !!document.querySelector('#cfmBackdrop:not([hidden])'),
      inert: document.getElementById('layout').inert, top: document.getElementById('topbar').inert, ov: document.body.style.overflow }));
    R.check(!st1.cfm && !st1.bd && !st1.inert && !st1.top && st1.ov === '', `[nav B1] the stale tab still shows the confirm or stays inert ${JSON.stringify(st1)}`);
    await checkScreen(R, 'nav B1 stale');
    await page.click('[data-act="takeover"]');
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking() && !document.getElementById('staleCard'), null, { timeout: 15000 });
    await sleep(600);
    s = await S(page);
    R.check(s.c && s.u === 0 && s.choices[k0].combo === 1 && s.choices[k0].switches === 0, `[nav B1] after the takeover: choice ${s.c} u ${s.u} ${JSON.stringify(s.choices[k0])} (nothing switched)`);
    await p2.close();
    // A1: back on the first step with nothing open → the page is left (to the landing page)
    await phoneBack(R, 'nav back first step');
    await page.waitForURL(u => !/\/gc\//.test(new URL(u).pathname), { timeout: 8000 }).catch(() => {});
    R.check(!/\/gc\//.test(new URL(page.url()).pathname), `[nav A1] back on the first step did not leave the page (${page.url()})`);
    // back to the session: the restart question → 「이어서 하기」 → the choice screen of model A (C1 kept)
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForSelector('#resumeAsk', { timeout: 10000 });
    await page.click('#resumeBtn');
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await sleep(520);
    s = await S(page);
    R.check(s.c && s.u === 0 && s.choices[k0].combo === 1, `[nav] resumed on ${s.c} ${s.u} ${JSON.stringify(s.choices[k0])}`);
    c = await cardsAt(page);
    R.check(c && c.y > 200 && c.top >= c.bar && c.top <= c.bar + 40, `[nav A2] 「이어서 하기」 on a chosen choice screen opens at 「처방 조합 3개」 ${JSON.stringify(c)}`);
    // the card picked before the takeover (2) is still selected on the reloaded screen (impl2: a pending pick survives a reload of
    //   that screen) → card 1 again → 「계속」
    await pickCombo(R, 1);
    d = await dockOf(page);
    R.check(d.next === T('gc.ak.continue'), `[nav] the chosen card again: dock "${d.next}"`);
    await clickNext(R, 'nav continue C1');   // 「계속」 → judgment 1 (answered)
    await clickNext(R, 'nav C1 j1');
    for (let k = 2; k <= 4; k++) {
      if (k === 4) {   // A5: the last judgment of an answer → 「다음 답변」
        d = await dockOf(page);
        R.check(d.next === T('gc.ak8.nextAns'), `[nav A5] last judgment of model A: "${d.next}" (expected "${T('gc.ak8.nextAns')}")`);
      }
      await quickJudgment(R, sess, 0, c1[k - 1], k, 4);
    }
    for (let u = 1; u < 4; u++) {
      const key = sess.order[u], cb = sess.plan.combo(key);
      c = await cardsAt(page);
      R.check(c && c.y === 0, `[nav A2] the first visit of answer ${u + 1} starts at the top (scrollY ${c && c.y})`);
      await pickCombo(R, cb); await clickNext(R, `nav u${u} start`);
      sess.choice[key] = cb;
      const list = akItems(key, cb);
      for (let k = 1; k <= 4; k++) await quickJudgment(R, sess, u, list[k - 1], k, 4);
    }
    const rebuild = () => { sess.items = sess.order.flatMap(k => akItems(k, sess.choice[k])); };
    rebuild();
    s = await S(page);
    R.check(s.screen === 'final' && !s.review, `[nav] final screen (${s.screen}, review ${s.review})`);
    await checkFinal(R, sess);
    // A3: 「조합 바꾸기」 of the second answer → its choice screen (review: no 「이전」; same card → 「저장하고 요약으로」), at the cards
    const u1 = 1, k1 = sess.order[u1], cOld = sess.choice[k1], cNew = (cOld % 3) + 1, lNew = akItems(k1, cNew);
    await sleep(450);
    const swBtn = await page.$$('.gc-recap > li.gc-recap-unit button[data-edit]');
    R.check(swBtn.length === 4, `[nav A3] ${swBtn.length} 「조합 바꾸기」 buttons on the final screen`);
    await swBtn[u1].click();
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s.screen === 'eval'; }, null, { timeout: 5000 });
    await sleep(300);
    s = await S(page); d = await dockOf(page); c = await cardsAt(page);
    R.check(s.c && s.u === u1 && s.review && !d.back && d.next === T('gc.dock.saveBack'), `[nav A3] 조합 바꾸기 → choice u${s.u} review ${s.review}, dock "${d.next}" back ${d.back}`);
    R.check(c && c.top >= c.bar && c.top <= c.bar + 40, `[nav A2/A3] the choice screen opened from the summary starts at the cards ${JSON.stringify(c)}`);
    await checkScreen(R, 'nav A3 choice');
    // the same card → back to the summary, nothing changed
    await clickNext(R, 'nav A3 same');
    s = await S(page);
    R.check(s.screen === 'final' && s.choices[k1].combo === cOld && !s.review, `[nav A3] same card → summary (${s.screen}) ${JSON.stringify(s.choices[k1])}`);
    // again, another card → 「조합 k로 바꾸기」 → the confirm → the new combination's first judgment (review: 「다음」 while others are open)
    await sleep(450);
    await (await page.$$('.gc-recap > li.gc-recap-unit button[data-edit]'))[u1].click();
    await page.waitForFunction(() => window.__GC_APP__.state().screen === 'eval', null, { timeout: 5000 });
    await pickCombo(R, cNew);
    d = await dockOf(page);
    R.check(d.next === T('gc.ak8.switchK', { k: cNew, ro: josa(String(cNew), 'ro') }), `[nav A3] dock "${d.next}" after picking ${cNew}`);
    await clickNext(R, 'nav A3 switch');
    const cf = await confirmInfo(page);
    R.check(!!cf && cf.msg === T('gc.ak8.switchQ', { k: cNew, ro: josa(String(cNew), 'ro') }), `[nav A3] confirm ${JSON.stringify(cf)}`);
    await sleep(400);
    await page.click('#cfmYes');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(), st = window.__GC_APP__.steps()[s.stepIdx]; return st && st.i >= 0; }, null, { timeout: 5000 });
    s = await S(page); d = await dockOf(page);
    R.check(s.itemId === lNew[0].id && s.review && s.choices[k1].combo === cNew && s.choices[k1].switches === 1 && d.next === T('gc.dock.next') && !d.back,
      `[nav A3] switched: on ${s.itemId} (expected ${lNew[0].id}) review ${s.review} ${JSON.stringify(s.choices[k1])} dock "${d.next}" back ${d.back}`);
    sess.choice[k1] = cNew;
    await quickJudgment(R, sess, u1, lNew[0], 1, 4);
    s = await S(page);
    R.check(s.itemId === lNew[1].id && s.review, `[nav A3] review goes on to the next unfinished judgment (${s.itemId}, expected ${lNew[1].id})`);
    await quickJudgment(R, sess, u1, lNew[1], 2, 4, { next: false });
    // A1: back in review → the summary; two judgments of the new combination still open → submit refused
    await phoneBack(R, 'nav back review');
    s = await S(page);
    R.check(s.screen === 'final' && !s.review, `[nav A1] back while reviewing → the summary (${s.screen}, review ${s.review})`);
    const pend = await page.$$eval('.gc-recap > li.gc-recap-row .gc-r-res .muted', els => els.length);
    R.check(pend === 2, `[nav A3] ${pend} judgments shown as pending on the summary (expected 2)`);
    const finTop = await page.evaluate(() => { const b = document.querySelector('#main [data-act="todo"]');
      return { h1: (document.querySelector('#main h1.gc-h1') || {}).textContent || null, todo: b ? b.textContent : null, edit: b ? b.getAttribute('data-edit') : null }; });
    R.check(finTop.h1 === T('gc.ak8.fin.leftTitle', { n: 2 }) && finTop.todo === T('gc.ak8.fin.todo') && finTop.edit !== null,
      `[nav A3] the summary says judgments are left: h1 "${finTop.h1}" button "${finTop.todo}" step ${finTop.edit} (expected "${T('gc.ak8.fin.leftTitle', { n: 2 })}" / "${T('gc.ak8.fin.todo')}")`);
    const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
    for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
    await sleep(450);
    await page.click('#submitBtn');
    await sleep(300);
    s = await S(page);
    R.check(s.screen === 'final' && (await toastText(page)) === T('gc.err.incomplete'), `[nav A3] submit with open judgments: ${s.screen}, toast "${await toastText(page)}"`);
    const fcs = await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-act'));
    R.check(fcs === 'todo', `[nav A3] the refused submit moves the focus to 「남은 판정 확인 →」 (focus ${fcs})`);
    // 「남은 판정 확인 →」 → the first unfinished judgment (the new combination's judgment 3), in review; back to the summary with the phone's back
    await sleep(450);
    await page.click('#main [data-act="todo"]');
    await page.waitForFunction(() => window.__GC_APP__.state().screen === 'eval', null, { timeout: 5000 });
    s = await S(page);
    R.check(s.itemId === lNew[2].id && s.review, `[nav A3] 「남은 판정 확인 →」 → the first unfinished judgment (${s.itemId}, expected ${lNew[2].id}) review ${s.review}`);
    await phoneBack(R, 'nav back todo');
    s = await S(page);
    R.check(s.screen === 'final', `[nav A3] back from the remaining judgment → the summary (${s.screen})`);
    // 「조합 바꾸기」 again, the same (new) card → 「계속」 → the first unfinished judgment (3) → 4 → the summary
    await sleep(450);
    await (await page.$$('.gc-recap > li.gc-recap-unit button[data-edit]'))[u1].click();
    await page.waitForFunction(() => window.__GC_APP__.state().screen === 'eval', null, { timeout: 5000 });
    d = await dockOf(page);
    R.check(d.next === T('gc.ak.continue'), `[nav A3] the current card with unfinished judgments: dock "${d.next}" (expected 「계속」)`);
    await clickNext(R, 'nav A3 continue');
    s = await S(page);
    R.check(s.itemId === lNew[2].id, `[nav A3] 「계속」 → the first unfinished judgment (${s.itemId}, expected ${lNew[2].id})`);
    await quickJudgment(R, sess, u1, lNew[2], 3, 4);
    d = await dockOf(page);
    R.check(d.next === T('gc.dock.saveBack'), `[nav A3] the last unfinished judgment: dock "${d.next}"`);
    await quickJudgment(R, sess, u1, lNew[3], 4, 4);
    s = await S(page);
    R.check(s.screen === 'final' && !s.review, `[nav A3] all done → the summary (${s.screen})`);
    rebuild();
    await checkFinal(R, sess);
    await submit(R, sess);
    await checkDone(R, sess);
    const f = checkFinish(R, sess, await outboxOf(page), 'nav finish');
    if (f) {
      const ch1 = f.choices[u1] || {};
      R.check(ch1.combo === cNew && ch1.switches === 1 && JSON.stringify((ch1.history || []).map(x => x.combo)) === JSON.stringify([cOld, cNew]),
        `[nav A3] gc_finish choice of answer 2 ${JSON.stringify(ch1)}`);
    }
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// 'switchrun' (English, iPhone SE 320 px) — review fix of 2026-12-07: a combination changed outside the summary review is a
//   "switch run": 「Next」 goes through that answer's unfinished judgments, then back to where the physician was (another model:
//   「Back to where you were →」), not on through the next answers; the dock kicker fits at 320 px in English
// ---------------------------------------------------------------------------------------------------------------------------
async function runSwitchRun(browser) {
  const R = makeRun('switchrun');
  const page = await newPage(browser, R, 'iPhone SE', { lang: 'en' });
  try {
    const sess = await intro(R, { part: 'A', seq: 2, plan: planFor(2) });
    const k0 = sess.order[0], k1 = sess.order[1];
    const cA = 1, cB = sess.plan.combo(k1), a1 = akItems(k0, cA), b = akItems(k1, cB);
    await pickCombo(R, cA); await clickNext(R, 'sr A start'); sess.choice[k0] = cA;
    for (let k = 1; k <= 4; k++) await quickJudgment(R, sess, 0, a1[k - 1], k, 4);
    await pickCombo(R, cB); await clickNext(R, 'sr B start'); sess.choice[k1] = cB;
    await quickJudgment(R, sess, 1, b[0], 1, 4);
    await quickJudgment(R, sess, 1, b[1], 2, 4);
    let s = await S(page), d;
    R.check(s.itemId === b[2].id, `[sr] on model B's judgment 3 (${s.itemId}, expected ${b[2].id})`);
    // the dock kicker fits at 320 px in English
    const kk = await page.evaluate(() => { const e = document.querySelector('#dock .dock-kicker > span'); return e ? { t: e.textContent, sw: e.scrollWidth, cw: e.clientWidth, vw: window.innerWidth } : null; });
    R.check(!!kk && kk.vw === 320 && kk.sw <= kk.cw + 1 && / · Model B · verdict 3\/4$/.test(kk.t), `[sr] English dock kicker at 320 px fits: ${JSON.stringify(kk)}`);
    // back (「Previous」) to model A's choice screen, then switch A to another combination (A has answers → the confirm)
    s = await backTo(R, (x) => x.c && x.u === 0, 'sr back to A');
    const cA2 = 2, a2 = akItems(k0, cA2);
    await pickCombo(R, cA2);
    await clickNext(R, 'sr switch');
    R.check(!!(await confirmInfo(page)), '[sr] the switch asks first (model A has answers)');
    await sleep(400);
    await page.click('#cfmYes');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(), st = window.__GC_APP__.steps()[s.stepIdx]; return st && st.i >= 0; }, null, { timeout: 5000 });
    sess.choice[k0] = cA2;
    s = await S(page);
    R.check(s.itemId === a2[0].id && !s.review && s.choices[k0].combo === cA2 && s.choices[k0].switches === 1,
      `[sr] switched: on ${s.itemId} (expected ${a2[0].id}) review ${s.review} ${JSON.stringify(s.choices[k0])}`);
    for (let k = 1; k <= 4; k++) {
      d = await dockOf(page);
      const want = k < 4 ? TE('gc.dock.next') : TE('gc.ak8.toTodo');
      R.check(d.next === want, `[sr] model A ${'C' + cA2} judgment ${k}/4: dock "${d.next}" (expected "${want}")`);
      await quickJudgment(R, sess, 0, a2[k - 1], k, 4);
      if (k === 2) {
        // 「Previous」 twice inside the run, then 「Next」 goes back through the screens passed, one by one (no skip; switchRunMax)
        await clickBack(R, 'sr back in run 1');
        await clickBack(R, 'sr back in run 2');
        s = await S(page);
        R.check(s.itemId === a2[0].id, `[sr] back in the run: on ${s.itemId} (expected ${a2[0].id})`);
        for (const [x, lab] of [[1, 'sr fwd 1'], [2, 'sr fwd 2']]) {
          d = await dockOf(page);
          R.check(d.next === TE('gc.dock.next'), `[sr] ${lab}: dock "${d.next}" (expected "${TE('gc.dock.next')}")`);
          await clickNext(R, lab);
          s = await S(page);
          R.check(s.itemId === a2[x].id, `[sr] ${lab}: on ${s.itemId} (expected ${a2[x].id}, no skip)`);
        }
      }
    }
    // 「Back to where you were →」 → model B's judgment 3 (the first unfinished step), not model B's choice screen
    s = await S(page);
    R.check(s.itemId === b[2].id && s.u === 1 && !s.review, `[sr] after the switched combination: back on model B's judgment 3 (${s.itemId} u${s.u}, expected ${b[2].id})`);
    d = await dockOf(page);
    R.check(d.next === TE('gc.dock.next') && d.back, `[sr] the switch run is over: dock "${d.next}" back ${d.back}`);
    await quickJudgment(R, sess, 1, b[2], 3, 4);
    s = await S(page);
    R.check(s.itemId === b[3].id, `[sr] then on as usual: model B's judgment 4 (${s.itemId})`);
    await checkScreen(R, 'sr B j4');
    await shot(R, 'sr_b4');
    // a second switch starts a new run (review: S.switchRunMax was kept): model A → C3 (unanswered → its judgment 1), two answered,
    //   「Previous」 back to the choice, C2 again (all answered) → 「Back to where you were →」 already on C2's judgment 1 → model B's judgment 4
    s = await backTo(R, (x) => x.c && x.u === 0, 'sr back to A 2');
    const a3 = akItems(k0, 3);
    for (const [cb, lab, first] of [[3, 'sr switch C3', a3[0]], [cA2, 'sr switch C2 again', a2[0]]]) {
      if (cb === cA2) {
        await quickJudgment(R, sess, 0, a3[0], 1, 4);
        await quickJudgment(R, sess, 0, a3[1], 2, 4);
        s = await backTo(R, (x) => x.c && x.u === 0, 'sr back to A 3');
      }
      await pickCombo(R, cb);
      await clickNext(R, lab);
      R.check(!!(await confirmInfo(page)), `[sr] ${lab}: the confirm (the current combination has answers)`);
      await sleep(400);
      await page.click('#cfmYes');
      await page.waitForFunction(() => { const s = window.__GC_APP__.state(), st = window.__GC_APP__.steps()[s.stepIdx]; return st && st.i >= 0; }, null, { timeout: 5000 });
      sess.choice[k0] = cb;
      s = await S(page);
      R.check(s.itemId === first.id && s.choices[k0].combo === cb && !s.review, `[sr] ${lab}: on ${s.itemId} (expected ${first.id}) ${JSON.stringify(s.choices[k0])}`);
    }
    d = await dockOf(page);
    R.check(d.next === TE('gc.ak8.toTodo'), `[sr] a new switch starts a new run: C2 judgment 1 (all answered) dock "${d.next}" (expected "${TE('gc.ak8.toTodo')}")`);
    await clickNext(R, 'sr to todo 2');
    s = await S(page);
    R.check(s.itemId === b[3].id && s.u === 1, `[sr] 「Back to where you were」 → model B's judgment 4 (${s.itemId} u${s.u}, expected ${b[3].id})`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// 'alone' (iPhone 13) — review fixes of 2026-12-07: /gc/ is the first page of its tab (a link opened straight from KakaoTalk:
//   history.length 1, as every run here that opens /gc/ in a new page). A back with nowhere to go on the page (first step, the
//   restart question) goes down to the page's first entry and says 「뒤로 가기를 한 번 더 누르면 나갑니다」 — the next back is the
//   browser's (it closes the window) — instead of history.go(-(n + 1)) out of range doing nothing for seven presses; the entries carry
//   {a: 1} through a reload; a tap fills them again; a back pressed right after 「다음」 (inside the 450 ms tap lock) still steps back
// ---------------------------------------------------------------------------------------------------------------------------
async function runAlone(browser) {
  const R = makeRun('alone');
  const opener = await newPage(browser, R, 'iPhone 13');
  try {
    // a page opened by window.open(…, 'noopener') starts with history.length 1, like a link opened from KakaoTalk (page.goto in a
    //   new Playwright page keeps the initial about:blank entry → 2)
    await opener.goto(`${BASE}/`);
    const [page] = await Promise.all([R.ctx.waitForEvent('page'), opener.evaluate((u) => { window.open(u, '_blank', 'noopener'); }, startUrl({}))]);
    R.page = watchPage(R, page);
    await page.waitForLoadState();
    await opener.close();
    const len = await page.evaluate(() => history.length);
    if (!R.check(len === 1, `[alone] the opened page starts with history.length ${len} (expected 1)`)) throw new Error('not alone');
    const sess = await intro(R, { part: 'A', seq: 0, plan: planFor(0), opened: true });
    const k0 = sess.order[0], c1 = akItems(k0, 1);
    let h = await histOf(page), s, tt;
    const len0 = await page.evaluate(() => history.length);
    R.check(h.st && h.st.gc8 === 6 && h.st.a === 1 && len0 === 7, `[alone] the start tap filled the history: state ${JSON.stringify(h.st)}, length ${len0} (expected {gc8: 6, a: 1}, 7)`);
    // back on the first step (model A's choice screen) → the first entry + the toast, still on the page
    await phoneBack(R, 'alone back 1');
    h = await histOf(page); s = await S(page); tt = await toastText(page);
    R.check(/\/gc\//.test(h.url) && s.screen === 'eval' && s.stepIdx === 0 && h.st && h.st.a === 1 && !h.st.gc8 && tt === T('gc.ak8.backAgain'),
      `[alone] back on the first step: url ${h.url} step ${s.stepIdx} state ${JSON.stringify(h.st)} toast "${tt}" (expected the first entry, "${T('gc.ak8.backAgain')}")`);
    await sleep(400);
    s = await S(page);
    R.check(s.screen === 'eval' && s.stepIdx === 0 && !(await confirmInfo(page)), `[alone] nothing else happened (step ${s.stepIdx})`);
    await checkScreen(R, 'alone toast');
    await shot(R, 'alone_back_toast');
    // a tap fills the entries again
    await pickCombo(R, 1);
    h = await histOf(page);
    const len1 = await page.evaluate(() => history.length);
    R.check(h.st && h.st.gc8 === 6 && h.st.a === 1 && len1 === 7, `[alone] a tap fills the history again: ${JSON.stringify(h.st)}, length ${len1}`);
    await clickNext(R, 'alone start C1');
    sess.choice[k0] = 1;
    await quickJudgment(R, sess, 0, c1[0], 1, 4);
    await quickJudgment(R, sess, 0, c1[1], 2, 4);   // ends with 「다음」 → judgment 3
    // a back right after 「다음」 (inside the tap lock) → judgment 2
    await page.goBack({ timeout: 4000 }).catch(() => {});
    await sleep(300);
    s = await S(page);
    R.check(s.itemId === c1[1].id, `[alone] a quick back right after 「다음」 → judgment 2 (${s.itemId}, expected ${c1[1].id})`);
    // a reload keeps {a: 1}; back on the restart question → the first entry + the toast, the question stays
    await sleep(300);
    await page.reload();
    await page.waitForSelector('#resumeAsk', { timeout: 15000 });
    h = await histOf(page);
    R.check(h.st && h.st.a === 1 && h.st.gc8 >= 1, `[alone] after a reload the entry keeps {a: 1}: ${JSON.stringify(h.st)}`);
    await phoneBack(R, 'alone back on the restart question');
    h = await histOf(page); tt = await toastText(page);
    const ask = !!(await page.$('#resumeAsk'));
    R.check(ask && /\/gc\//.test(h.url) && h.st && h.st.a === 1 && !h.st.gc8 && tt === T('gc.ak8.backAgain'),
      `[alone] back on the restart question: question ${ask} url ${h.url} state ${JSON.stringify(h.st)} toast "${tt}"`);
    await page.click('#resumeBtn');
    await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
    await sleep(520);
    s = await S(page);
    R.check(s.itemId === c1[1].id || s.itemId === c1[2].id, `[alone] 「이어서 하기」 → judgment ${s.itemId}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// a v7 session made by the live code (Part A: model A's combination 1, two judgments), then the working tree's page
async function liveV7Start(R, q) {
  const page = R.page, L = liveFiles();
  R.liveRoute = await useLive(R.ctx);
  await page.goto(`${BASE}/gc/?${q}&reset=1&part=A&src=e2e`);
  await page.waitForSelector('#eligCard');
  const v = await page.evaluate(() => window.__GC_APP__.version);
  R.check(v === L.ver && /gc-v7/.test(v), `[live] the page runs ${v} (expected ${L.ver})`);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await fillProfile(R, 'E2E 라이브');
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; }, null, { timeout: 20000 });
  const s0 = await S(page);
  R.check(s0.set_id === 'v7' && s0.gcSet === 'v7' && s0.part === 'A' && s0.c, `[live] session set ${s0.set_id} Part ${s0.part} on the choice ${s0.c}`);
  // the combination of the first answer with the most judgments (v7 has 2–8 per combination; the order is the server's in --backend)
  const k0 = s0.order[0], c0 = [1, 2, 3].sort((a, b) => akItemsOf(G7, k0, b).length - akItemsOf(G7, k0, a).length)[0];
  R.liveCombo = c0;
  await page.click(`[data-pick="${c0}"]`);
  await clickNext(R, 'live choice');
  for (let k = 1; k <= 2; k++) {
    await page.click('#gcQ1 [data-q1="1"]');
    await page.waitForSelector('#gcQ2 [data-q2="1"]');
    await page.click('#gcQ2 [data-q2="1"]');
    await clickNext(R, `live ${k}`);
  }
  await sleep(700);
  return S(page);
}
// the v7 judgment screen after 「이어서 하기」 on the v8 page: v7 words and flow
async function checkV7Screen(R, s0, label) {
  const page = R.page, s = await S(page);
  const it = G7.units[s.order[0]].items.find(x => x.id === s.itemId);
  R.check(s.session_id === s0.session_id && s.set_id === 'v7' && s.gcSet === 'v7' && s.itemId === s0.itemId && !!it, `[${label}] resumed ${s.session_id === s0.session_id} set ${s.set_id}/${s.gcSet} on ${s.itemId}`);
  if (!it) return;
  const d = await itemInfo(page);
  const v7 = (id) => vLabelOf(G7, id, 'ko');
  R.check(d.rVd === v7(it.rater.verdict) && /^(Met \(−1\)|Not met \(0\))$/.test(d.rVd || ''), `[${label}] v7 verdict "${d.rVd}" (expected "${v7(it.rater.verdict)}")`);
  R.check(d.pills[0] === T('gc.ak.pillMC', { m: 'A', c: R.liveCombo }) && d.pills[1] === T('gc.ak.pillPtQ', { p: it.patient, q: it.question }), `[${label}] v7 pills ${JSON.stringify(d.pills)}`);
  R.check(d.fullDetails && !d.fullBtn, `[${label}] v7 full answer as <details> (${d.fullDetails}) not a dialog button (${!!d.fullBtn})`);
  const top = await page.$eval('#topbarProgress', e => e.textContent);
  R.check(top === `${T('gc.ak.topModel', { l: 'A' })} · 1/4 · ${T('gc.ak.topItem', { k: 3, n: akItemsOf(G7, s.order[0], R.liveCombo).length })}`, `[${label}] v7 top bar "${top}"`);
  await page.click('#gcQ1 [data-q1="1"]');
  await page.waitForSelector('#gcStep3', { timeout: 4000 });
  const d2 = await itemInfo(page);
  R.check(!d2.tglA.some(b => b.akt === 'critA'), `[${label}] v7 ③ with its own 「감점 기준」`);
  await page.click('#gcQ2 [data-q2="1"]');
  await clickNext(R, label + ' next');
  const s2 = await S(page);
  R.check(s2.set_id === 'v7' && s2.answered === 3, `[${label}] after the third judgment: set ${s2.set_id}, ${s2.answered} answered`);
  await shot(R, label);
  return s;
}
function akItemsOf(g, key, c) {
  const idx = {};
  g.units[key].items.forEach((it, i) => { idx[it.id] = i; });
  return g.units[key].items.filter(it => Number(it.combo) === c).sort((a, b) => natCmp(a.question, b.question) || natCmp(a.element, b.element) || (idx[a.id] - idx[b.id]));
}
async function resumeChanged(R, label) {
  const page = R.page;
  await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.asking, null, { timeout: 15000 });
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  const a = await page.evaluate(() => ({ line: (document.querySelector('#resumeAsk .gc-resume-line') || {}).textContent, changed: (document.getElementById('resumeChanged') || {}).textContent || null,
    sub: (document.querySelector('#resumeBtn .gc-btn-sub') || {}).textContent }));
  const lab = D7.gc.parts.find(p => p.id === 'A').label.ko;
  R.check(new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${lab} · 모델 A · 1/4 · 판정 2건 완료$`).test(a.line || '') && a.changed === T('gc.resume.changed') && a.sub === T('gc.resume.at.akItem', { m: 'A', k: 3 }),
    `[${label}] restart question ${JSON.stringify(a)}`);
  await checkScreen(R, label + ' question');
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(600);
}
async function runLiveV7(browser) {
  const R = makeRun('live-v7');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveV7Start(R, 'preview=v7');
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    R.check((await page.evaluate(() => window.__GC_APP__.version)) === GC_CONFIG.APP_VERSION, '[live-v7] the working tree is not served');
    await resumeChanged(R, 'live-v7');
    await checkV7Screen(R, s0, 'live-v7 resumed');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// static: the data the v8 screens rely on
function runTrData() {
  const R = makeRun('tr-data');
  const items = Object.values(ITEM), els = Array.from(new Set(items.map(it => it.element)));
  const missing = [], badShape = [], korean = [];
  els.forEach(el => {
    const it = items.find(x => x.element === el), segs = evSegs(it), sm = G.sources[el];
    if (!sm) { missing.push(`${el}: no source map`); return; }
    segs.forEach((sg, k) => {
      // an English passage: no Hangul, three words or more (the Korean HIRA notices name drugs in English but need no translation)
      const eng = !/[가-힣]/.test(sg) && (sg.match(/[A-Za-z]{3,}/g) || []).length >= 3, g = sm.segs[k] || {};
      if (!eng && /[가-힣]/.test(sg)) korean.push(`${el}#${k}`);
      if (g.tr && !trOf(it, k)) badShape.push(`${el}#${k}`);
      if (eng && !trOf(it, k)) missing.push(`${el}#${k}`);
    });
  });
  R.check(!badShape.length, `translations with a wrong shape: ${badShape.join(', ')}`);
  R.check(!missing.length, `English guideline passages without a Korean translation: ${missing.join(', ')}`);
  R.log(`${korean.length} Korean passages (shown as they are): ${Array.from(new Set(korean.map(x => x.split('#')[0]))).join(', ')}`);
  const combos = [];
  Object.keys(G.units).forEach(k => outOf(k).combinations.forEach((cb, i) => combos.push({ k, c: i + 1, same: JSON.stringify(cb.prescription.map(r => r.drug)) === JSON.stringify(rxOrder(cb.prescription).map(r => r.drug)) })));
  R.check(combos.some(x => !x.same), `every combination is already in the display order (the rx-order checks would prove nothing)`);
  R.log(`${combos.filter(x => !x.same).length} of ${combos.length} combinations change order on the screen; ${els.length} elements`);
  const metIn = [];
  items.forEach(it => {
    const fields = { criterion: it.criterion, title: it.title, question_text: it.question_text, source: it.source && it.source.quote, quotes: (it.rater.quotes || []).join(' '),
      refs: (it.rater.refs || []).concat(it.audits[0].refs || []).map(x => [x.label, x.quote, x.text].join(' ')).join(' ') };
    Object.entries(fields).forEach(([f, v]) => { if (MET_RE.test(String(v || ''))) metIn.push(`${it.id}.${f}`); });
  });
  R.check(!metIn.length, `'Met' / 'Not met' in texts the screen shows as they are (not through screenTerms): ${metIn.slice(0, 5).join(', ')}`);
  const both = items.filter(it => MET_RE.test(it.rater.reason || '') || MET_RE.test(it.audits[0].explanation || ''));
  R.check(both.every(it => !MET_RE.test(screenTerms(it.rater.reason)) && !MET_RE.test(screenTerms(it.audits[0].explanation))), `screenTerms leaves 'Met' in a reason / opinion`);
  R.log(`${both.length} judgments whose AI texts say 'Met' / 'Not met' (shown in 감점 words)`);
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Backend (mock with gc_set v8)
// ---------------------------------------------------------------------------------------------------------------------------
const cellVal = (v) => (v === 'TRUE' || v === 'true' ? true : v === 'FALSE' || v === 'false' ? false : v);
const tableOf = (sheets, name) => { const rows = sheets[name] || []; const h = rows[0] || []; return rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, cellVal(r[i])]))); };
async function getJson(u) { const r = await fetch(u); return r.json(); }
const sheetsNow = async () => { const sh = await getJson(BASE + '/__sheets?app=gc'); return { sh, SESS: tableOf(sh, 'GC_Sessions'), CH: tableOf(sh, 'GC_Choices'), JUD: tableOf(sh, 'GC_Judgments'), RAW: tableOf(sh, 'GC_Raw') }; };
// GC_Summary [7-k] tables: { '[7-2]': { 'cell|model': n } … } and the superseded count of the note
async function summaryNow() {
  const out = await getJson(BASE + '/__gcsummary?tests=1');
  if (out.error) throw new Error('/__gcsummary: ' + out.error);
  const rows = out.GC_Summary || [], T7 = {};
  let cur = null, head = false, note = 0;
  rows.forEach(r => {
    const c0 = String(r[0] == null ? '' : r[0]);
    const m = c0.match(/^\[(7-[1-6])\]/);
    if (m && !/\(이어서\)/.test(c0)) { cur = '[' + m[1] + ']'; T7[cur] = T7[cur] || {}; head = true; return; }
    if (m) { cur = null; return; }
    if (/^\[\d/.test(c0)) { cur = null; return; }
    const nm = r.join(' ').match(/이번 집계에서 뺀 판정 (\d+)건/);
    if (nm) note = Number(nm[1]);
    if (!cur) return;
    if (head) { head = false; return; }
    if (cur === '[7-4]') { if (typeof r[1] === 'number') T7[cur][c0] = r[1]; return; }
    if (cur === '[7-1]') { if (typeof r[3] === 'number') T7[cur][c0 + '|' + r[1]] = r.slice(3); return; }
    if (typeof r[2] === 'number') T7[cur][c0 + '|' + r[1]] = r[2];
  });
  return { T7, note };
}
const CELL_LABEL = { major: '✗ 판정 보정', 'minor-content': '△ 내용 오류 (사유 부족 · 답변 내용 오독 · 환자 사실 오류)', 'minor-quote': '△ 인용 불일치',
  'met-ok': '✓ 문제 없음 · AI 채점 Met (−1) = 감점', 'notmet-ok': '✓ 문제 없음 · AI 채점 Not met (0) = 충족' };
const OBJ = ['major', 'minor-content', 'minor-quote'], OKC = ['met-ok', 'notmet-ok'];
function summaryDelta(items) {
  const d = { '[7-2]': {}, '[7-3]': {}, '[7-4]': {}, '[7-6]': {} };
  const add = (t, k) => { d[t][k] = (d[t][k] || 0) + 1; };
  items.forEach(it => {
    const md = G.units[it.unit].model, c = it.cell, L = CELL_LABEL[c];
    if (OBJ.includes(c)) [md, '전체'].forEach(g => { add('[7-2]', `${L}|${g}`); add('[7-2]', `이의 전체 (✗ + △)|${g}`); add('[7-6]', `${L}|${g}`); add('[7-6]', `이의 전체 (✗ + △)|${g}`); });
    if (OKC.includes(c)) [md, '전체'].forEach(g => { add('[7-3]', `${L}|${g}`); add('[7-3]', `✓ 전체|${g}`); add('[7-6]', `${L}|${g}`); add('[7-6]', `✓ 전체|${g}`); });
    [md, '전체'].forEach(g => add('[7-6]', `전체|${g}`));
    add('[7-4]', L); add('[7-4]', OBJ.includes(c) ? '이의 전체 (✗ + △)' : '✓ 전체'); add('[7-4]', '전체'); add('[7-4]', '모델 ' + md);
  });
  return d;
}
async function runBeSwitch(browser) {
  const R = makeRun('be-switch');
  await newPage(browser, R, 'desktop');
  const name = `E2E v8 전환 ${Date.now().toString(36)}`;
  let sess = null;
  try {
    const before = await summaryNow();
    sess = await intro(R, { part: 'A', name, plan: planFor(1) });
    await switchScenario(R, sess);
    await R.page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    await sleep(500);
    const D = await sheetsNow();
    const row = D.SESS.find(r => r.SessionId === sess.sessionId) || {};
    R.check(row.Kind === 'audit_check' && row.SetId === SET && row.Status === 'completed' && Number(row.ItemsTotal) === 16 && Number(row.ChoicesN) === 4 &&
      row.Choices === sess.order.map((k, u) => `${u + 1}:${k}=C${sess.choice[k]}`).join(' > ') && row.BackendVersion === BACKEND_V9,
    `[be-switch] GC_Sessions ${JSON.stringify({ Kind: row.Kind, SetId: row.SetId, Status: row.Status, ItemsTotal: row.ItemsTotal, ItemsDone: row.ItemsDone, Choices: row.Choices, ChoicesN: row.ChoicesN, BV: row.BackendVersion })}`);
    // backend v9.4: the session counts follow the current combinations; the 4 answered judgments of the abandoned one → ItemsSwitched
    R.check(Number(row.ItemsDone) === 16 && Number(row.ItemsSwitched) === 4,
      `[be-switch] GC_Sessions ItemsDone ${row.ItemsDone} / ItemsSwitched ${row.ItemsSwitched} (expected 16 / 4: backend v9.4 counts the current combinations)`);
    const ch = D.CH.filter(r => r.SessionId === sess.sessionId);
    R.check(ch.length === 4 && sess.order.every((k, u) => { const r = ch.find(x => x.UnitKey === k); return r && Number(r.ChosenCombo) === sess.choice[k] && Number(r.UnitOrder) === u + 1 && r.SetId === SET; }),
      `[be-switch] GC_Choices ${JSON.stringify(ch.map(r => [r.UnitKey, r.ChosenCombo, r.UnitOrder]))} (expected the latest combination per answer)`);
    const jud = D.JUD.filter(r => r.SessionId === sess.sessionId);
    R.check(jud.length === 20 && jud.every(r => r.SetId === SET && r.Kind === 'audit_check'), `[be-switch] ${jud.length} GC_Judgments rows (expected 20: 16 + the 4 of the abandoned combination)`);
    const after = await summaryNow(), want = summaryDelta(sess.items);
    const bad = [];
    Object.keys(want).forEach(t => {
      const keys = new Set(Object.keys(want[t]).concat(Object.keys(after.T7[t] || {})));
      keys.forEach(k => {
        const delta = ((after.T7[t] || {})[k] || 0) - ((before.T7[t] || {})[k] || 0), w = want[t][k] || 0;
        if (delta !== w && (w || /모델|전체|✓|✗|△/.test(k))) bad.push(`${t} ${k}: +${delta} (expected +${w})`);
      });
    });
    R.check(!bad.length, `[be-switch] summary [7-2]/[7-3]/[7-4]/[7-6] grew by other than the 16 judgments of the latest combinations: ${bad.slice(0, 6).join(' | ')}`);
    // [7-1]: each answer's row: n (전문의) +1 and the latest combination's n +1
    const b1 = [];
    sess.order.forEach(k => {
      const key = Object.keys(after.T7['[7-1]'] || {}).find(x => x.endsWith('|' + k) && /^(v8 · )?Part A\|/.test(x));
      if (!key) { b1.push(`no row for ${k}`); return; }
      const a = after.T7['[7-1]'][key], b = (before.T7['[7-1]'] || {})[key] || a.map(() => 0);
      const dn = a[0] - b[0], dk = a[1 + (sess.choice[k] - 1) * 2] - b[1 + (sess.choice[k] - 1) * 2];
      if (dn !== 1 || dk !== 1) b1.push(`${k}: n +${dn}, C${sess.choice[k]} +${dk}`);
    });
    R.check(!b1.length, `[be-switch] [7-1] rows: ${b1.join(' | ')}`);
    R.check(after.note - before.note === 4, `[be-switch] the note 「이번 집계에서 뺀 판정 N건」 grew by ${after.note - before.note} (expected 4: C2's judgments of model A)`);
    R.log(`summary: [7-2] ${Object.keys(want['[7-2]']).length} cells, superseded ${before.note} → ${after.note}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
async function runBeB(browser) {
  const R = makeRun('be-b');
  await newPage(browser, R, 'iPhone 13');
  try {
    const sess = await intro(R, { part: 'B', name: `E2E v8 B ${Date.now().toString(36)}`, plan: planFor(0) });
    const page = R.page;
    for (let u = 0; u < 4; u++) {
      const key = sess.order[u], c = sess.plan.combo(key);
      await checkChoice(R, sess, u, { chosen: 0, sel: 0 }, `be-b ${sess.letters[u]} choice`);
      await pickCombo(R, c);
      await clickNext(R, `be-b ${u}`);
      sess.choice[key] = c;
      const list = akItems(key, c);
      for (let k = 1; k <= list.length; k++) await quickJudgment(R, sess, u, list[k - 1], k, list.length, { check: k === 1 });
      sess.items.push(...list);
    }
    await checkFinal(R, sess);
    await submit(R, sess);
    await checkDone(R, sess);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    await sleep(400);
    const D = await sheetsNow();
    const row = D.SESS.find(r => r.SessionId === sess.sessionId) || {};
    R.check(row.Kind === 'audit_check' && row.SetId === SET && row.Status === 'completed' && Number(row.ItemsTotal) === 16 && Number(row.ItemsDone) === 16 && row.InstrumentVersion === AKV &&
      row.SeqSource === 'server' && row.Order === sess.order.join(' > ') && row.Choices === sess.order.map((k, u) => `${u + 1}:${k}=C${sess.choice[k]}`).join(' > '),
    `[be-b] GC_Sessions ${JSON.stringify({ Kind: row.Kind, SetId: row.SetId, Status: row.Status, ItemsDone: row.ItemsDone, ItemsTotal: row.ItemsTotal, SeqSource: row.SeqSource, Choices: row.Choices })}`);
    const ch = D.CH.filter(r => r.SessionId === sess.sessionId);
    R.check(ch.length === 4 && ch.every(r => Number(r.ChosenCombo) === sess.choice[r.UnitKey] && Number(r.ItemsInCombo) === 4 && r.Model === G.units[r.UnitKey].model && r.PatientId === G.units[r.UnitKey].patient),
      `[be-b] GC_Choices ${JSON.stringify(ch.map(r => [r.UnitKey, r.ChosenCombo, r.ItemsInCombo]))}`);
    const jud = D.JUD.filter(r => r.SessionId === sess.sessionId);
    let bad = 0;
    sess.items.forEach(it => {
      const r = jud.find(x => x.ItemId === it.id), a = sess.ans[it.id], phys = physOf(it, a);
      const ok = r && r.SetId === SET && r.Kind === 'audit_check' && r.VerdictSource === 'q1' && r.PhysVerdict === phys && r.RaterAgree === a.r_agree && r.AuditAgree === a.a_agree &&
        Number(r.Combo) === it.combo && r.Stratum === it.stratum && Number(r.StratumN) === it.stratum_N && Number(r.StratumSampled) === it.stratum_n &&
        r.RaterVerdict === it.rater.verdict && r.AIFinal === it.final && r.AgreeWithAIFinal === (phys === it.final);
      if (!ok && ++bad <= 3) R.fail(`[be-b] GC_Judgments ${it.id}: ${r ? JSON.stringify({ SetId: r.SetId, Kind: r.Kind, VS: r.VerdictSource, PV: r.PhysVerdict, RA: r.RaterAgree, AA: r.AuditAgree, Combo: r.Combo, Stratum: r.Stratum, N: r.StratumN, n: r.StratumSampled, RV: r.RaterVerdict, AF: r.AIFinal }) : 'missing'} (expected ${JSON.stringify({ phys, ra: a.r_agree, aa: a.a_agree, stratum: it.stratum, N: it.stratum_N, n: it.stratum_n })})`);
    });
    R.check(!bad && jud.length === 16, `[be-b] ${jud.length} GC_Judgments rows, ${bad} wrong`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
async function runBeLiveV7(browser) {
  const R = makeRun('be-live-v7');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveV7Start(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    R.check((await page.evaluate(() => window.__GC_APP__.version)) === GC_CONFIG.APP_VERSION, '[be-live-v7] the working tree is not served');
    await resumeChanged(R, 'be-live-v7');
    await checkV7Screen(R, s0, 'be-live-v7 resumed');
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    const D = await sheetsNow();
    const jud = D.JUD.filter(r => r.SessionId === s0.session_id);
    R.check(jud.length === 3 && jud.every(r => r.SetId === 'v7' && r.Kind === 'audit_check' && r.VerdictSource === 'q1' && r.RaterAgree === true), `[be-live-v7] v7 rows ${JSON.stringify(jud.map(r => [r.SetId, r.Kind, r.VerdictSource]))}`);
    const row = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row.SetId === 'v7' && row.Kind === 'audit_check', `[be-live-v7] GC_Sessions ${row.SetId} ${row.Kind}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The go-live of set v8 (backend mode, ?test=1 sessions on the mock): states the live v7 site (--live) leaves on a device, then the
// working tree with gc_set v8. be-go-restart: an unfinished v7 session → 「처음부터 다시 하기」 → the prefilled v8 start screen with the
// 'method changed' notice → the v8 session restart_of = the v7 one (GC_Sessions.RestartOf, the same EvaluatorId). be-go-done: a
// finished v7 Part (decision D1) → the done screen offers the v8 Parts ('Part A 시작하기 약 40분') → the prefilled start screen of the
// chosen Part → an unlinked v8 session, no restart_of. be-go-draft: the v7 next-Part draft (decision D6) → the landing item
// 「검증 방식이 바뀌었습니다」 → /gc/?test=1: the draft cleared, its unsent answers delivered once, the v8 start screen (no Part
// preselected) → an unlinked v8 session. be-go-card: an unfinished v7 session → the landing GC card (gc/?restart=1) → a BLANK v8 start
// screen → the same name → restart_of = the v7 session.
// ---------------------------------------------------------------------------------------------------------------------------
const RS_REAL = 'gc:restart:v2';
const rsGet = async (page) => JSON.parse((await lsGet(page, RS_REAL)) || 'null');
const LIVE_NAME = 'E2E 라이브';
async function waitQueueEmpty(page) {
  await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 15000 }).catch(() => {});
  return (await lsGet(page, 'gc:state:v2:unsent')) === null;
}
// the live code: from the current step to its done screen — each answer's combination with the fewest judgments, agree / agree
async function liveV7Finish(R, label, o = {}) {
  const page = R.page;
  for (let n = 0; n < 200; n++) {
    const s = await S(page);
    if (s.screen === 'final') break;
    if (s.c) {
      const k = s.order[s.u], c = [1, 2, 3].sort((a, b) => akItemsOf(G7, k, a).length - akItemsOf(G7, k, b).length)[0];
      if (!(s.choices || {})[k]) await page.click(`[data-pick="${c}"]`);
      await clickNext(R, `${label} pick ${s.u + 1}`);
      continue;
    }
    await page.click('#gcQ1 [data-q1="1"]');
    await page.waitForSelector('#gcQ2 [data-q2="1"]');
    await page.click('#gcQ2 [data-q2="1"]');
    await clickNext(R, `${label} judgment ${n}`);
  }
  if (o.failAtFinal) {   // the web app unreachable from the final screen on: the finish payload stays in the outbox
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    R.execRoute = (u) => /\/gc-exec$/.test(u.pathname);
    await R.ctx.route(R.execRoute, route => route.abort());
  }
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(520);
  await page.click('#submitBtn');
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 8000 });
  await sleep(800);
  return S(page);
}
async function execBack(R) {   // the web app reachable again
  if (R.execRoute) await R.ctx.unroute(R.execRoute);
  await sleep(300);
  R.execRoute = null;
}
// the v8 start screen after a v7 state was replaced by a new-method start: the notice, nothing of the v7 session / draft left; the
//   name and profile prefilled, eligibility + consent asked again, the Part o.part ('' = none) preselected, no Part marked done
async function checkV8MethodStart(R, label, o) {
  const page = R.page;
  await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v8' && document.getElementById('eligCard'), null, { timeout: 20000 });
  await sleep(300);
  const a = await page.evaluate(() => ({ note: (document.getElementById('changedNote') || {}).textContent || null, state: localStorage.getItem('gc:state:v2'),
    draft: localStorage.getItem('gc:draft:v2'), s: !!window.__GC_APP__.state(), ask: !!document.getElementById('resumeAsk') }));
  R.check(a.note === T('gc.intro.changed') && !a.ask, `[${label}] 'method changed' notice ${JSON.stringify(a.note)} (question shown ${a.ask})`);
  R.check(!a.s && a.state === null && a.draft === null, `[${label}] session ${a.s} gc:state:v2 ${a.state ? 'kept' : 'gone'} gc:draft:v2 ${a.draft ? 'kept' : 'gone'}`);
  await checkScreen(R, label + ' start');
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  const pre = await page.evaluate(() => ({ name: document.getElementById('evName').value,
    fields: Array.from(document.querySelectorAll('#profileFields .seg[data-field]')).map(x => (x.querySelector('[aria-checked="true"]') || {}).textContent || ''),
    consent: document.getElementById('evConsent') ? document.getElementById('evConsent').checked : null }));
  R.check(pre.name === LIVE_NAME && pre.fields.length > 0 && pre.fields.every(Boolean) && pre.consent === false, `[${label}] prefilled ${JSON.stringify(pre)}`);
  await checkPicker(R, { selected: o.part, done: [], label: label + ' Part' });
  await shot(R, label + ' start', true);
}
// consent → (Part) → 시작: the v8 session and its gc_start
// site gc-v11.7 (PI 2026-12-22): ?restart=1 (the landing card) on a session in progress asks 이어서 하기 / 처음부터 다시 하기 first.
//   처음부터 다시 하기 + the confirm (accepted by the page's dialog handler) = the former card result (blank start screen, restart_of)
async function cardAskRestart(R, page, label) {
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  R.check(!!(await lsGet(page, 'gc:state:v2')), `[${label}] ?restart=1 asks first: the session is still stored`);
  await page.click('#restartBtn');
}
async function startV8(R, label, part, test = true) {   // test: the landing card links to gc/?restart=1 (no test=1) → a real session
  const page = R.page;
  if (part) await page.click(`.part-card[data-part="${part}"]`);
  await page.check('#evConsent');
  const np = R.posts.length;
  await sleep(200);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; }, null, { timeout: 20000 });
  await sleep(700);
  const s = await page.evaluate(() => { const x = window.__GC_APP__.state(); return { sid: x.session_id, set: x.set_id, part: x.part, ev: x.evaluator_id, linked: x.linked_session_id || '',
    ord: x.session_ordinal, done: x.done_parts || [], ro: (x.entry || {}).restart_of || '', test: x.is_test, data: window.GC_DATA.set_id }; });
  const start = R.posts.slice(np).find(p => p.action === 'gc_start');
  R.check(s.set === SET && s.data === SET && s.test === test && start && start.set_id === SET && start.is_test === test,
    `[${label}] new session set ${s.set} / data ${s.data} / test ${s.test} (expected ${test}) / gc_start ${start && start.set_id} ${start && start.is_test}`);
  return { s, start };
}
async function sessRow(page, sid) {
  await page.waitForFunction(() => !window.__GC_APP__.state() || !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
  await sleep(400);
  const D = await sheetsNow();
  return { D, row: D.SESS.find(r => r.SessionId === sid) || {} };
}
async function runBeGoRestart(browser) {
  const R = makeRun('be-go-restart');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    const s0 = await liveV7Start(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await resumeAskChanged(R, 'be-go-restart');
    const nd = R.dialogs.length;
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 10000 });
    R.check(R.dialogs[nd] && R.dialogs[nd].msg === T('gc.confirm.restart'), `[be-go-restart] confirm "${R.dialogs[nd] && R.dialogs[nd].msg}"`);
    const rec = (await rsGet(page)) || {};
    R.check(rec.of === s0.session_id && rec.ev === s0.evaluator_id && rec.pf && rec.pf.set_id === 'v7' && rec.pf.part === 'A' && rec.pf.name === LIVE_NAME,
      `[be-go-restart] restart record ${JSON.stringify({ of: rec.of === s0.session_id, ev: rec.ev === s0.evaluator_id, pf: rec.pf && { set: rec.pf.set_id, part: rec.pf.part } })}`);
    await checkV8MethodStart(R, 'be-go-restart', { part: 'A' });
    const { s, start } = await startV8(R, 'be-go-restart', '');
    R.check(s.part === 'A' && s.ro === s0.session_id && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && !s.done.length && start && start.entry.restart_of === s0.session_id,
      `[be-go-restart] v8 session ${JSON.stringify({ part: s.part, restart_of: s.ro === s0.session_id, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord, gc_start: start && start.entry })}`);
    R.check(!(await rsGet(page)), '[be-go-restart] the restart record stayed after the session started');
    const { D, row } = await sessRow(page, s.sid);
    const old = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row.SetId === SET && row.Kind === 'audit_check' && row.RestartOf === s0.session_id && row.EvaluatorId === s0.evaluator_id && old.SetId === 'v7',
      `[be-go-restart] GC_Sessions new ${JSON.stringify({ SetId: row.SetId, RestartOf: row.RestartOf === s0.session_id, Ev: row.EvaluatorId === s0.evaluator_id })} old SetId ${old.SetId}`);
    R.check(D.JUD.filter(r => r.SessionId === s0.session_id).length === 2, `[be-go-restart] the v7 session's 2 judgments in GC_Judgments: ${D.JUD.filter(r => r.SessionId === s0.session_id).length}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
// the restart question about a v7 session on the v8 page (one line + the 'method changed' line) — not answered here
async function resumeAskChanged(R, label) {
  const page = R.page;
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  const a = await page.evaluate(() => ({ changed: (document.getElementById('resumeChanged') || {}).textContent || null, restart: !!document.getElementById('restartBtn') }));
  R.check(a.changed === T('gc.resume.changed') && a.restart, `[${label}] restart question ${JSON.stringify(a)}`);
  await checkScreen(R, label + ' question');
  await shot(R, label + ' question');
}
async function runBeGoDone(browser) {
  const R = makeRun('be-go-done');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveV7Start(R, 'test=1');
    const fin = await liveV7Finish(R, 'live v7 A', { failAtFinal: true });
    R.check(fin.screen === 'done' && fin.set_id === 'v7', `[be-go-done] the live v7 session ${fin.screen} ${fin.set_id}`);
    const ob = await outboxOf(page);
    R.check(ob.some(p => p.action === 'gc_finish'), `[be-go-done] live outbox ${ob.map(p => p.action)}`);
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#methodCard', { timeout: 15000 });
    const d = await page.evaluate(() => ({ s: window.__GC_APP__.state() && window.__GC_APP__.state().screen, set: window.__GC_APP__.state() && window.__GC_APP__.state().set_id,
      h2: (document.querySelector('#methodCard h2') || {}).textContent, help: (document.querySelector('#methodCard p') || {}).textContent,
      btns: Array.from(document.querySelectorAll('#methodCard [data-method-part]')).map(b => [b.getAttribute('data-method-part'), b.textContent]),
      next: document.querySelectorAll('[data-next-part]').length }));
    const want = PARTS.map(p => [p.id, T('gc.done.changedBtn', { part: p.label.ko }) + ' ' + minText(p)]);
    R.check(d.s === 'done' && d.set === 'v7' && d.h2 === T('gc.done.changedTitle') && d.help === T('gc.done.changedHelp') && d.next === 0,
      `[be-go-done] done screen ${JSON.stringify({ s: d.s, set: d.set, h2: d.h2, next: d.next })}`);
    R.check(JSON.stringify(d.btns) === JSON.stringify(want) && want.every(w => /약 40분$/.test(w[1])), `[be-go-done] buttons ${JSON.stringify(d.btns)} (expected ${JSON.stringify(want)})`);
    await checkScreen(R, 'be-go-done method card');
    await shot(R, 'be-go-done method card', true);
    await page.click('#methodCard [data-method-part="B"]');
    await page.waitForURL(u => new URL(u).searchParams.get('part') === 'B', { timeout: 15000 });
    const q = new URL(page.url()).searchParams;
    R.check(q.get('test') === '1' && !q.get('preview'), `[be-go-done] address ${page.url()}`);
    const un = JSON.parse((await lsGet(page, 'gc:state:v2:unsent')) || '[]');
    R.check(ob.every(p => un.some(x => x.msg_id === p.msg_id)), `[be-go-done] unsent answers moved to the queue: ${un.length} (outbox ${ob.length})`);
    const rec = (await rsGet(page)) || {};
    R.check(rec.of === '' && rec.ev === s0.evaluator_id && rec.pf && rec.pf.changed === true && rec.pf.part === 'B', `[be-go-done] record ${JSON.stringify({ of: rec.of, pf: rec.pf && { changed: rec.pf.changed, part: rec.pf.part } })}`);
    await execBack(R);
    await checkV8MethodStart(R, 'be-go-done', { part: 'B' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[be-go-done] the queue was not delivered');
    const { s, start } = await startV8(R, 'be-go-done', '');
    R.check(s.part === 'B' && !s.ro && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && !s.done.length && start && !start.entry.restart_of && !start.linked_session_id,
      `[be-go-done] v8 session ${JSON.stringify({ part: s.part, restart_of: s.ro, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord })}`);
    const { D, row } = await sessRow(page, s.sid);
    const old = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row.SetId === SET && !row.RestartOf && !row.LinkedSessionId && row.EvaluatorId === s0.evaluator_id && old.SetId === 'v7' && old.Status === 'completed',
      `[be-go-done] GC_Sessions new ${JSON.stringify({ SetId: row.SetId, RestartOf: row.RestartOf, Linked: row.LinkedSessionId })} old ${old.SetId} ${old.Status}`);
    R.check(ob.filter(p => p.action === 'gc_finish').every(p => D.RAW.filter(r => r.MsgId === p.msg_id).length === 1), '[be-go-done] the v7 finish payload is not in GC_Raw exactly once');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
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
  R.check(d.n === 1 && d.title === T('site.resume.gc.changed.t') && d.text.includes(T('site.resume.gc.changed.s')) && d.text.includes(T('site.resume.btn.new')) &&
    JSON.stringify(d.hrefs) === JSON.stringify(['/gc/?src=e2e']), `[${label}] landing GC item ${JSON.stringify(d)}`);
  await shot(R, label + ' landing');
}
async function runBeGoDraft(browser) {
  const R = makeRun('be-go-draft');
  const page = await newPage(browser, R, 'iPhone SE', { colorScheme: 'dark' });
  try {
    const s0 = await liveV7Start(R, 'test=1');
    await liveV7Finish(R, 'live v7 A', { failAtFinal: true });
    const ob = await outboxOf(page);
    await page.click('[data-next-part="B"]');   // the live done screen: 'Part B 이어서 검증하기' → the continuation start screen (the draft)
    await sleep(520);
    await page.waitForSelector('#evaluatorCard');
    await sleep(700);
    const d0 = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null') || {};
    R.check(d0.linked === s0.session_id && d0.set_id === 'v7' && d0.part === 'B' && ob.length > 0 &&
      JSON.stringify((d0.pending || []).map(p => p.msg_id)) === JSON.stringify(ob.map(p => p.msg_id)),
    `[be-go-draft] the live v7 draft ${JSON.stringify({ linked: d0.linked === s0.session_id, set: d0.set_id, part: d0.part, pending: (d0.pending || []).length, outbox: ob.length })}`);
    await R.ctx.unroute(R.liveRoute);
    await execBack(R);
    await landingChanged(R, 'be-go-draft');
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await checkV8MethodStart(R, 'be-go-draft', { part: '' });
    R.check(await waitQueueEmpty(page), '[be-go-draft] the queue was not delivered');
    const { s, start } = await startV8(R, 'be-go-draft', 'B');
    R.check(s.part === 'B' && !s.ro && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && !s.done.length && start && !start.linked_session_id,
      `[be-go-draft] v8 session ${JSON.stringify({ part: s.part, restart_of: s.ro, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord })}`);
    const { D, row } = await sessRow(page, s.sid);
    R.check(row.SetId === SET && !row.LinkedSessionId && Number(row.SessionOrdinal) === 1, `[be-go-draft] GC_Sessions ${JSON.stringify({ SetId: row.SetId, Linked: row.LinkedSessionId, Ord: row.SessionOrdinal })}`);
    R.check(ob.every(p => D.RAW.filter(r => r.MsgId === p.msg_id).length === 1), `[be-go-draft] the draft's unsent answers in GC_Raw: ${ob.map(p => D.RAW.filter(r => r.MsgId === p.msg_id).length)} (expected 1 each)`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
async function runBeGoCard(browser) {
  const R = makeRun('be-go-card');
  const page = await newPage(browser, R, 'iPad (gen 7)', { theme: 'dark' });
  try {
    const s0 = await liveV7Start(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await page.goto(`${BASE}/?src=e2e`);
    await page.waitForSelector('.pick-card.gc', { timeout: 10000 });
    await sleep(300);
    const L = await page.evaluate(() => {
      const q = (sel) => document.querySelector(sel), h = q('#pcGcRestart');
      return { card: q('.pick-card.gc').getAttribute('href'), hint: h && !h.hidden ? h.textContent.trim() : null,
        cont: q('#resume .resume.gc a:not([data-restart])') && q('#resume .resume.gc a:not([data-restart])').getAttribute('href') };
    });
    // a session of an archived set: the banner's 「이어서 하기」 = plain gc/ (it asks there); the card asks too (site gc-v11.7) → 처음부터 다시 하기
    R.check(L.card === '/gc/?restart=1&src=e2e' && L.hint === null && L.cont === '/gc/?src=e2e', `[be-go-card] landing ${JSON.stringify(L)}`);
    await shot(R, 'be-go-card landing');
    await Promise.all([page.waitForURL(u => new URL(u).pathname === '/gc/'), page.click('.pick-card.gc')]);
    await cardAskRestart(R, page, 'be-go-card');
    await page.waitForSelector('#eligCard', { timeout: 15000 });
    await sleep(500);
    R.check(!(await page.$('#resumeAsk')) && (await page.evaluate(() => location.search)) === '?src=e2e', `[be-go-card] the card → question → 처음부터 다시 하기 → the start screen`);
    const rec = (await rsGet(page)) || {}, pf = rec.pf || {};
    R.check((await lsGet(page, 'gc:state:v2')) === null && rec.of === s0.session_id && rec.ev === s0.evaluator_id && pf.blank === true && Object.keys(pf).sort().join() === 'blank,name',
      `[be-go-card] the v7 session cleared; record ${JSON.stringify(rec)}`);
    await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v8', null, { timeout: 15000 });
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await sleep(150);
    const b = await page.evaluate(() => ({ name: document.getElementById('evName').value, picked: document.querySelectorAll('#profileFields .seg button[aria-checked="true"]').length,
      consent: document.getElementById('evConsent') ? document.getElementById('evConsent').checked : null, changed: !!document.getElementById('changedNote'),
      notices: Array.from(document.querySelectorAll('#evaluatorCard .notice')).map(e => e.textContent.trim()) }));
    R.check(b.name === '' && b.picked === 0 && b.consent === false && !b.changed && !b.notices.length, `[be-go-card] the v8 start screen is not blank: ${JSON.stringify(b)}`);
    await checkPicker(R, { selected: '', done: [], label: 'be-go-card start' });
    await checkScreen(R, 'be-go-card start');
    await shot(R, 'be-go-card start', true);
    await fillProfile(R, LIVE_NAME);   // the same name → the same evaluator id, restart_of = the v7 session (never shown)
    await page.uncheck('#evConsent');
    const { s, start } = await startV8(R, 'be-go-card', 'A', false);
    R.check(s.part === 'A' && s.ro === s0.session_id && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && start && start.entry.restart_of === s0.session_id,
      `[be-go-card] v8 session ${JSON.stringify({ part: s.part, restart_of: s.ro === s0.session_id, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord })}`);
    const { row } = await sessRow(page, s.sid);
    R.check(row.SetId === SET && row.RestartOf === s0.session_id && row.EvaluatorId === s0.evaluator_id, `[be-go-card] GC_Sessions ${JSON.stringify({ SetId: row.SetId, RestartOf: row.RestartOf === s0.session_id })}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// be-go-park / be-go-park-done (review of the v8 go-live, finding T1): a v7 session that still holds unsent answers (the deployed
// backend v8 keeps every v7 audit_check answer in the outbox) meets a link to the other Part (/gc/?part=B). Before the fix the session
// was parked whole and its outbox was never sent (nothing flushes a parked session; a finished Part was parked too and offered as
// 「이전 검증 이어서 하기」). Now: the unsent answers are copied to the device's queue (sent at boot, once); an unfinished session is
// still parked (unpark resumes it and sends nothing twice); a finished one is dropped as in decision D1 (prefilled start screen with
// 「검증 방식이 바뀌었습니다」, Part B preselected, no parked card).
async function blockExec(R) {   // the web app unreachable (as the deployed v8 is for v7 answers: nothing counts as delivered)
  R.execRoute = (u) => /\/gc-exec$/.test(u.pathname);
  await R.ctx.route(R.execRoute, route => route.abort());
}
async function runBeGoPark(browser) {
  const R = makeRun('be-go-park');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    const s0 = await liveV7Start(R, 'test=1');
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await blockExec(R);
    await page.click('#gcQ1 [data-q1="1"]');   // a third judgment the web app never receives
    await page.waitForSelector('#gcQ2 [data-q2="1"]');
    await page.click('#gcQ2 [data-q2="1"]');
    await clickNext(R, 'live 3 (unsent)');
    await sleep(700);
    const ob = await outboxOf(page), jm = ob.filter(p => p.action === 'gc_judgment').map(p => p.msg_id);
    R.check(jm.length === 1, `[be-go-park] the live outbox holds the unsent judgment: ${ob.map(p => p.action)}`);
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?test=1&part=B&src=e2e`);
    await page.waitForSelector('#parkedCard', { timeout: 15000 });
    const a = await page.evaluate((sid) => ({ parked: localStorage.getItem('gc:parked:v2:' + sid), st: localStorage.getItem('gc:state:v2'),
      q: JSON.parse(localStorage.getItem('gc:state:v2:unsent') || '[]').map(x => x.msg_id) }), s0.session_id);
    R.check(!!a.parked && a.st === null && ob.every(p => a.q.indexOf(p.msg_id) >= 0),
      `[be-go-park] parked ${!!a.parked}, the unsent answers copied to the queue: ${a.q.length} of ${ob.length}`);
    await checkScreen(R, 'be-go-park start');
    const np = R.posts.length;
    await execBack(R);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[be-go-park] the queue was not delivered');
    let D = await sheetsNow();
    R.check(D.JUD.filter(r => r.SessionId === s0.session_id).length === 3, `[be-go-park] the parked v7 session's 3 judgments in GC_Judgments: ${D.JUD.filter(r => r.SessionId === s0.session_id).length}`);
    // unpark: the v7 session resumes; its outbox still lists the judgment, which flush recognises as sent (no second POST)
    await page.click('#parkedCard [data-act="unpark"]');
    await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v7' && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 20000 });
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await sleep(800);
    const again = R.posts.slice(np).filter(p => jm.indexOf(p.msg_id) >= 0).length;
    const s1 = await S(page);
    R.check(s1.session_id === s0.session_id && s1.set_id === 'v7' && !s1.outbox.length && again === 1,
      `[be-go-park] unparked ${s1.session_id === s0.session_id} set ${s1.set_id}, outbox ${s1.outbox.length}, POSTs of the judgment after the block ${again} (expected 1)`);
    D = await sheetsNow();
    R.check(jm.every(id => D.RAW.filter(r => r.MsgId === id).length === 1), '[be-go-park] the unsent judgment is not in GC_Raw exactly once');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
async function runBeGoParkDone(browser) {
  const R = makeRun('be-go-park-done');
  const page = await newPage(browser, R, 'iPhone SE', { colorScheme: 'dark' });
  try {
    const s0 = await liveV7Start(R, 'test=1');
    const fin = await liveV7Finish(R, 'live v7 A', { failAtFinal: true });
    const ob = await outboxOf(page);
    R.check(fin.screen === 'done' && ob.some(p => p.action === 'gc_finish'), `[be-go-park-done] the live v7 session ${fin.screen}, outbox ${ob.map(p => p.action)}`);
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?test=1&part=B&src=e2e`);
    await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v8' && document.getElementById('eligCard'), null, { timeout: 20000 });
    const a = await page.evaluate(() => ({ parked: Object.keys(localStorage).filter(k => k.indexOf('gc:parked:v2:') === 0), card: !!document.getElementById('parkedCard'),
      q: JSON.parse(localStorage.getItem('gc:state:v2:unsent') || '[]').map(x => x.msg_id) }));
    R.check(!a.parked.length && !a.card && ob.every(p => a.q.indexOf(p.msg_id) >= 0),
      `[be-go-park-done] not parked (${a.parked.length}, card ${a.card}); unsent answers in the queue: ${a.q.length} of ${ob.length}`);
    const rec = (await rsGet(page)) || {};
    R.check(rec.of === '' && rec.ev === s0.evaluator_id && rec.pf && rec.pf.changed === true, `[be-go-park-done] record ${JSON.stringify({ of: rec.of, pf: rec.pf && { changed: rec.pf.changed } })}`);
    await execBack(R);
    await checkV8MethodStart(R, 'be-go-park-done', { part: 'B' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[be-go-park-done] the queue was not delivered');
    const { s, start } = await startV8(R, 'be-go-park-done', '');
    R.check(s.part === 'B' && !s.ro && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && start && !start.entry.restart_of && !start.entry.parked_of,
      `[be-go-park-done] v8 session ${JSON.stringify({ part: s.part, restart_of: s.ro, linked: s.linked, ord: s.ord, parked_of: start && start.entry.parked_of })}`);
    const { D } = await sessRow(page, s.sid);
    const old = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(old.SetId === 'v7' && old.Status === 'completed', `[be-go-park-done] the v7 session in GC_Sessions: ${old.SetId} ${old.Status}`);
    R.check(ob.every(p => D.RAW.filter(r => r.MsgId === p.msg_id).length === 1), '[be-go-park-done] a v7 payload is not in GC_Raw exactly once');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------------------------------------
const PREVIEW_RUNS = {
  'tr-data': () => runTrData(),
  'a0-iphone': (b) => runChain(b, 'a0-iphone', 'iPhone 13', {}, 0),
  'a1-se-dark': (b) => runChain(b, 'a1-se-dark', 'iPhone SE', { colorScheme: 'dark' }, 1),
  'a2-ipad-dark': (b) => runChain(b, 'a2-ipad-dark', 'iPad (gen 7)', { theme: 'dark' }, 2),
  'a3-desk': (b) => runChain(b, 'a3-desk', 'desktop', {}, 3),
  en: (b) => runEn(b),
  switch: (b) => runSwitch(b),
  nav: (b) => runNav(b),
  switchrun: (b) => runSwitchRun(b),
  alone: (b) => runAlone(b),
  'live-v7': (b) => runLiveV7(b)
};
const BACKEND_FIRST = { 'be-switch': (b) => runBeSwitch(b) };
const BACKEND_RUNS = { 'be-b': (b) => runBeB(b), 'be-live-v7': (b) => runBeLiveV7(b), 'be-go-restart': (b) => runBeGoRestart(b), 'be-go-done': (b) => runBeGoDone(b),
  'be-go-draft': (b) => runBeGoDraft(b), 'be-go-card': (b) => runBeGoCard(b), 'be-go-park': (b) => runBeGoPark(b), 'be-go-park-done': (b) => runBeGoParkDone(b) };

(async () => {
  const t0 = Date.now();
  if (BACKEND) {
    let active = null;
    try { active = await getJson(BASE + '/cases/active.json'); } catch (e) { console.log(`cannot read ${BASE}/cases/active.json: ${e.message}`); process.exit(1); }
    if ((active.gc_set || active.set) !== SET) { console.log(`SKIPPED: the mock at ${BASE} serves gc_set ${active.gc_set || active.set}, not ${SET} (build a copy with gc_set ${SET})`); process.exit(0); }
    try { await getJson(BASE + '/__gcbackend?v=9'); } catch (_) {}
  }
  const all = BACKEND ? { ...BACKEND_FIRST, ...BACKEND_RUNS } : PREVIEW_RUNS;
  if (ONLY) { const unknown = ONLY.filter(n => !all[n]); if (unknown.length) { console.log(`unknown run(s): ${unknown.join(', ')} — known: ${Object.keys(all).join(', ')}`); process.exit(1); } }
  const pick = (m) => Object.keys(m).filter(n => !ONLY || ONLY.includes(n));
  const browser = await chromium.launch();
  const runPool = async (names, map) => {
    const queue = names.slice();
    const worker = async () => { while (queue.length) { const n = queue.shift(); const t = Date.now(); console.log(`▶ ${n}`); const R = await map[n](browser); console.log(`■ ${n}: ${R.passed} passed, ${R.failed} failed (${Math.round((Date.now() - t) / 1000)} s)`); } };
    await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, worker));
  };
  if (BACKEND) { await runPool(pick(BACKEND_FIRST), BACKEND_FIRST); await runPool(pick(BACKEND_RUNS), BACKEND_RUNS); } else await runPool(pick(PREVIEW_RUNS), PREVIEW_RUNS);
  await browser.close();
  // coverage of the four chains: every judgment of set v8, all eight orders
  const chains = ['a0-iphone', 'a1-se-dark', 'a2-ipad-dark', 'a3-desk'];
  if (!BACKEND && chains.every(n => !ONLY || ONLY.includes(n))) {
    const R = makeRun('coverage');
    const missing = Object.keys(ITEM).filter(id => !COVER.items.has(id));
    R.check(!missing.length, `judgments never checked: ${missing.length} (${missing.slice(0, 4).join(', ')})`);
    const orders = PARTS.flatMap(p => p.sequences.map((_, s) => `${p.id}${s}`)).filter(o => !COVER.orders.has(o));
    R.check(!orders.length, `orders never taken: ${orders.join(', ')}`);
    R.log(`${COVER.items.size} of ${Object.keys(ITEM).length} judgments checked, orders ${Array.from(COVER.orders).sort().join(' ')}`);
  }
  let P = 0, F = 0;
  console.log('\n== summary ==');
  RESULTS.forEach(R => {
    P += R.passed; F += R.failed;
    console.log(`${R.failed ? 'FAIL' : 'ok  '} ${R.name}: ${R.passed} passed, ${R.failed} failed${R.notes.length ? ` · notes: ${R.notes.join(' | ')}` : ''}`);
    R.fails.slice(0, 8).forEach(f => console.log(`     ✗ ${f}`));
    if (R.fails.length > 8) console.log(`     … ${R.fails.length - 8} more`);
  });
  console.log(`TOTAL ${P} passed, ${F} failed (${Math.round((Date.now() - t0) / 1000)} s) — ${BACKEND ? 'backend' : 'preview'} mode, ${BASE}, shots in ${OUT}`);
  process.exit(F ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
