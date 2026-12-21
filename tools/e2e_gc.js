/**
 * End-to-end run of the GC site (/gc/) against tools/mock_gas_server.js, whose GC web app (gas/GcCode.gs, a separate
 * Apps Script project with its own spreadsheet) answers at /gc-exec.
 *
 *   node tools/mock_gas_server.js 8791 &
 *   node tools/e2e_gc.js [baseUrl=http://localhost:8791] [outDir] [--noendpoint] [--live] [--no-layout] [--allow-no-backend] [--lang=en]
 *
 *   --noendpoint        ENDPOINT emptied (pure test mode: nothing is sent, done screen offers the JSON file)
 *   --live              no ?test=1 (sessions are not marked IsTest; default is test mode)
 *   --no-layout         skip the extra layout probes (Galaxy S8, iPad, iPhone landscape, iPhone SE)
 *   --allow-no-backend  do not fail when the backend has no GC sheets (e.g. a server without the GC project)
 *   --lang=en           run the whole flow in English (?lang=en): expected screen texts come from i18n/gc.js + i18n/ca.js and
 *                       gc-config.js `en`; every screen also checks <html lang> and that no Hangul shows outside case content
 *                       ([lang="ko"] = CDSS answers, AI rater/audit texts, patient record; [data-ugc] = the physician's name).
 * Payloads (both languages): every POST to /gc-exec and every beacon carries ui_lang = the UI language and set_id = the active
 * case set (gc/data/gc_items.js set_id; Parts from data/design.js like the page, else the gc-config.js literals); reasons are
 * sent as codes + the Korean labels of gc-config.js, so an English run proves the payload stays language-independent.
 *
 * Instrument (2026-12-01): every verdict screen asks two questions in reading order —
 *   ① CDSS 답변 → ② AI 채점 → 질문 1 (AI 채점의 판정과 근거에 동의?) → ③ AI 감사 의견 (locked until 질문 1 is answered) → 질문 2
 *   (AI 감사의 의견에 동의?). 비동의 → 질문 1: the correct verdict ('그대로' = verdict right, support wrong) + reasons (several,
 *   '기타' needs text); 질문 2: reasons from the list of the audit mark (✓ / △ / ✗). Nothing of ③ (text, marks, ① highlights of
 *   the audit evidence) is in the page before 질문 1 is answered; once opened it stays open. The conflict note under 질문 2 shows
 *   iff 질문 2 = 동의 and (the physician's verdict ≠ the final verdict after the audit, or ✓ with 질문 1 = 비동의).
 *
 * Instrument v4 (2026-12-03, sets with two AI audits such as v4): ③ AI 감사 1 → 질문 2, then ④ AI 감사 2 (locked until 질문 2 is
 * answered) → 질문 3; each audit has its own reasons list (by its mark), conflict note and pre-answer snapshot (pre_audit2 = 질문 1·2
 * when ④ opened). The verdict names follow the set's verdict_style ('criterion': 감점 기준 Met (−1) / Not met (0)); ② and the audits
 * list their references. Every check below runs per audit; a one-audit set (v1, v3) is checked exactly as before.
 * Runs
 *   1. iPhone 13: intro → eligibility "아니요" → blocked → back → eligible, profile, consent, first Part → every item
 *      (both questions; [다음] blocked with the right message at each gap: 질문 1, its verdict, its reasons, '기타' text,
 *      질문 2, its reasons; an edit via [이전]; a language switch; a reload → 「하던 검증이 있습니다」 (since site gc-v7.0: the
 *      confirmed judgments n/N, where it resumes, no name; nothing stored changes while it shows) → 「이어서 하기」; a fix from the
 *      final summary) → finish →
 *      "다른 Part 이어서" when the set has another Part (none in a one-Part set such as v3) → that Part → finish.
 *   2. Desktop 1366×860: same with ?part=<last Part> preselected.
 * Intro + unit intro: the reading order ① → ② → 질문 1 → ③ → 질문 2 (5 pills), no other numbered list.
 * Item screen also: no '판정 N / M' pill in the case head; the rubric question is labelled '채점표 질문' and quoted 「…」;
 * ② labels the reason '판정 사유'; the word 'Rater' never shows; a ② quote (③ quotes once open) from another answer of the same
 * combination is shown inside ① (.gc-cited-row) — computed here from data/cases.js independently of the page.
 * Draft probe: a draft under the old key gc:draft:v1 (one-question instrument) is ignored; a continuation draft of set v1 (no set_id)
 * is not continued on a real link (since site gc-v7.0, decision D6: the active set's start screen, prefilled, 「…검증 방식이
 * 바뀌었습니다…」, the draft removed); a continuation draft of the active set without `missing` (fields with t2d_volume) asks
 * ai_freq and starts linked (sets with two Parts or more). Nothing is sent from the probe.
 * Layout probes (unless --no-layout): Galaxy S8, iPhone SE (320 px, every item of every Part), iPad portrait + landscape,
 * iPhone 13 landscape, and a Phase 1 item (combo 0, injected into the data in the browser only; nothing is sent).
 * Every screen: no horizontal scroll, no model names on the page (tools/blinding_regex.js). Whole run: no console errors.
 * When the active GC set is a tracks set (GC_DATA.tracks, set v6~) the suite prints SKIPPED and exits 0: tools/e2e_gc_tracks.js
 * covers set v6, tools/e2e_gc_v7.js the audit_check set v7.
 * Backend (GC spreadsheet via /__sheets?app=gc): GC_Sessions / GC_Judgments rows are checked field by field against what was
 * entered (both questions, reasons, '기타' text, pre-audit answer, conflict note, timing, Opened*, Eval_*, End_*), then
 * /__gcsummary builds the GC summary and GC_Adjudication / GC_Concordance are re-derived independently from GC_Judgments +
 * gc_items.js (contract rules) and compared; GC_Summary [1]/[4]/[4-4]/[5] are spot-checked. Exit code 1 if anything failed.
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const flags = new Set(args.filter(a => a.startsWith('--')));
const pos = args.filter(a => !a.startsWith('--'));
const BASE = (pos[0] || 'http://localhost:8791').replace(/\/+$/, '').replace(/\/gc$/, '');
const OUT = pos[1] || path.join(os.tmpdir(), 'gc-e2e-shots');
const NO_ENDPOINT = flags.has('--noendpoint');
const TEST = !flags.has('--live');
const LAYOUT = !flags.has('--no-layout');
const ALLOW_NO_BACKEND = flags.has('--allow-no-backend');
const LANG = flags.has('--lang=en') ? 'en' : 'ko';
const GC_EXEC = BASE + '/gc-exec';
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
const notes = [];
const fail = (m) => { errors.push(m); console.log('  ✗ ' + m); };
const ok = (m) => console.log('  ✓ ' + m);

// GC config and data, read the same way the page reads them
function loadWindowScript(file) {
  const w = {};
  new Function('window', fs.readFileSync(path.join(__dirname, '..', file), 'utf8'))(w);
  return w;
}
const GC_CONFIG = loadWindowScript('gc/gc-config.js').GC_CONFIG;
// UI dictionaries, read the same way the page reads them; T(key) = the text the page shows in LANG
const DICT = (() => {
  const d = { ko: {}, en: {} };
  const reg = { i18n: { add: (x) => { Object.assign(d.ko, x.ko); Object.assign(d.en, x.en); } } };
  ['i18n/ca.js', 'i18n/gc.js'].forEach(f => new Function('T2D', fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))(reg));
  return d;
})();
const T = (key, vars) => String(DICT[LANG][key] !== undefined ? DICT[LANG][key] : DICT.ko[key]).replace(/\{(\w+)\}/g, (m, n) => (vars && n in vars ? vars[n] : m));
// config text as the page shows it (o.en[k] in English when present)
const CT = (o, k) => (LANG === 'en' && o.en && o.en[k] != null ? o.en[k] : o[k]);
const GC_DATA = loadWindowScript('gc/data/gc_items.js').GC_DATA;
const ACTIVE_SET = GC_DATA.set_id || 'v1';
if (GC_DATA.tracks) {
  // A tracks set (v6~: Parts of several kinds — AI Rater / AI audit comparison + main Parts; docs/GC_CONTRACT.md "Tracks") is
  // covered by tools/e2e_gc_tracks.js (preview mode + --backend); this suite drives the one-kind instruments of sets v1–v5.
  // The rubric-field-name check of this suite (FIELD_RE) therefore runs only while gc_set is a set v1–v5 (e.g. a worktree built with
  // gc_set = v3 or v5); tools/test_gc.js applies gc.js screenTerms to the texts of every archived set in any case.
  // set v7~ (Part kind audit_check: per-model combination choice + audit-objection judgments) has its own suite
  let ak = false;   // the Part kinds are in the set's design.js (gc_items.js has none)
  try { ak = ((loadWindowScript('data/sets/' + ACTIVE_SET + '/design.js').T2D_DESIGN || {}).gc || {}).parts.some(p => p && p.kind === 'audit_check'); } catch (_) {}
  console.log('SKIPPED: the active GC set ' + ACTIVE_SET + ' is a tracks set — run ' +
    (ak ? 'tools/e2e_gc_v7.js (and tools/e2e_gc_tracks.js for the archived set v6)' : 'tools/e2e_gc_tracks.js') + ' instead (see its header).');
  process.exit(0);
}
// Parts as the page reads them: window.T2D_DESIGN of the GC track's set (the page loads data/sets/<set>/design.js —
// cases/active.json "gc_set"; the CA track may use another set) when present, else the gc-config.js literals
const DESIGN = loadWindowScript('data/sets/' + ACTIVE_SET + '/design.js').T2D_DESIGN;
const PARTS = (DESIGN && DESIGN.gc && DESIGN.gc.parts && DESIGN.gc.parts.length) ? DESIGN.gc.parts : GC_CONFIG.PARTS;
const BLIND = require('./blinding_regex').blindingRegex();
const T2D_DATA = loadWindowScript('data/sets/' + ACTIVE_SET + '/cases.js').T2D_DATA;
const ITEM = {};
Object.values(GC_DATA.units).forEach(u => u.items.forEach(it => { ITEM[it.id] = it; }));
// AI audits of an item in report order (= identity, the payload's audit_* / audit2_*): item.audits (v4~, two) or item.audit (v1–v3, one)
const SRC = (it) => (it.audits && it.audits.length) ? it.audits : [it.audit];
const NAUD = (it) => SRC(it).length;
const MULTI = Object.values(GC_DATA.units).some(u => u.items.some(it => NAUD(it) > 1));
// display order (set v5~): item.audit_first (1|2) = the report audit shown first in pattern 0; pattern 1 mirrors it.
// PAT = the audit pattern of the session being driven or checked (S.audit_pattern; set by syncPat / per session in the checks).
// Screen position n ↔ report audit posOf(it, n) (the map is its own inverse). Screen checks use positions, stored values identities.
const ORDERED = Object.values(GC_DATA.units).some(u => u.items.some(it => NAUD(it) === 2 && (it.audit_first === 1 || it.audit_first === 2)));
let PAT = 0;
const FLIP = (it) => NAUD(it) === 2 && (it.audit_first === 1 || it.audit_first === 2) && (PAT === 1 ? 3 - it.audit_first : it.audit_first) === 2;
const posOf = (it, s) => FLIP(it) ? 3 - s : s;
const AUDS = (it) => FLIP(it) ? [SRC(it)[1], SRC(it)[0]] : SRC(it);   // in screen order: audit n = question n + 1
const srcFinal = (it, s = 1) => s === 1 ? it.final : ((it.finals || [])[s - 1] || SRC(it)[s - 1].corrected || it.rater.verdict);
const finalOf = (it, n = 1) => srcFinal(it, posOf(it, n));   // AI final after the audit shown n-th
const auditOrder = (it) => NAUD(it) === 2 ? (FLIP(it) ? '2-1' : '1-2') : '';
const PRE_KEY = (pos) => pos === 1 ? 'pre_audit' : 'pre_audit2';   // the page's snapshot before the audit at screen position pos
const REVEAL_KEY = (pos) => pos === 1 ? 'reveal_ms' : 'reveal2_ms';
const ATTFD_KEY = (pos) => pos === 1 ? 'a_ttfd_ms' : 'a2_ttfd_ms';
const VSTYLE = ((GC_CONFIG.VERDICT_STYLES || {})[GC_DATA.verdict_style || '']) || {};
const CRIT = GC_DATA.verdict_style === 'criterion';
// the quotes an audit cites (v4~: refs; earlier sets: the evidence strings 'label: “quote”')
const refQuotes = (a) => Array.isArray(a.refs) ? a.refs.map(x => x.quote).filter(Boolean)
  : (a.evidence || []).map(e => (String(e).match(/^([^“]*?)\s*:\s*“([\s\S]*)”\s*$/) || [])[2]).filter(Boolean);
// the AI rater's quotes the page marks in ①: its quotes + its references that are CDSS answer sentences
const raterQuotes = (it) => it.rater.quotes.concat((it.rater.refs || []).filter(x => /^CDSS 답변/.test(x.label || '')).map(x => x.quote));
const fmt = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, n) => (vars && n in vars ? vars[n] : m));
// texts that differ between one- and two-audit sets
const lockText = (n) => MULTI ? T('gc.qa.locked', { p: n, n }) : T('gc.q2.locked');
const qaAsk = (n, lang) => MULTI ? fmt(DICT[lang || LANG]['gc.qa.ask'], { q: n + 1, n }) : String(DICT[lang || LANG]['gc.q2.ask']);
const auditTitleText = (n) => MULTI ? T('gc.audit.titleN', { n }) : T('gc.audit.title');
const auditNameText = (n) => MULTI ? T('gc.audit.nameN', { n }) : T('gc.recap.a');
const ORDER_PILLS = MULTI ? 7 : 5;
const INSTRUMENT = (GC_CONFIG.INSTRUMENT_VERSIONS && ((MULTI && ORDERED && GC_CONFIG.INSTRUMENT_VERSIONS['2o']) || GC_CONFIG.INSTRUMENT_VERSIONS[String(MULTI ? 2 : 1)])) || GC_CONFIG.INSTRUMENT_VERSION;
if (INSTRUMENT.length > 120) throw new Error(`instrument version is ${INSTRUMENT.length} characters (the backend stores 120)`);
// what the page shows for ③ (and ②): the data's 'Rater' in the screen's term 'AI 채점'
// the app's screen terms: Rater → AI 채점; the rubric field names in reasons/opinions → screen words with the particle fixed after a final consonant
const FIELD_WORD = { guideline_text: '가이드라인 원문', 'guideline_text 원문': '가이드라인 원문', guideline_quote: '가이드라인 인용', deduct_if: '감점 기준' };
const screenTerms = (s) => String(s == null ? '' : s).replace(/Rater(는|가)?/g, (_, p) => 'AI 채점' + (p === '는' ? '은' : p === '가' ? '이' : ''))
  .replace(/(guideline_text 원문|guideline_text|guideline_quote|deduct_if)(를|가|는|와|로)?/g, (_, f, p) => FIELD_WORD[f] + ({ '를': '을', '가': '이', '는': '은', '와': '과', '로': '으로' }[p] || ''))
  .replace(/(항목(?:의)?\s+(?:전체\s+)?)source(?![A-Za-z_])/g, '$1가이드라인 출처')   // the rubric item's 'source' field → 가이드라인 출처
  .replace(/(^|[^A-Za-z_])where(?=[가-힣])/g, '$1출처 표시').replace(/Phase(?![A-Za-z_])/g, 'Step');   // the audit's 'where' field (v7) → 출처 표시
const questionText = (s) => String(s == null ? '' : s).replace(/\s*\((?=[^()]*[a-z]+_[a-z_]*(?=[가-힣]))[^()]*\)\s*$/, '');   // gc.js questionText: no exam instruction with field names
const FIELD_RE = /guideline_text|guideline_quote|deduct_if|항목(?:의)?\s+(?:전체\s+)?source(?![A-Za-z_])|(?:^|[^A-Za-z_])where(?=[가-힣])|next_visit/;   // a field name the screen must not show
// answers of the same combination (or Phase 1) — other than the item's own — that contain a ②/③ quote, in answer order
const ALL_Q = ['2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8', '4.1', '4.2', '4.3', '5.1', '5.2', '5.3', '5.4'];
function answerText(it, q) {
  const out = T2D_DATA.outputs[it.unit];
  if (!it.combo) { const p1 = out.phase_1 || {}; return q === '1.1' ? [(p1['1.1'] || {}).answer, (p1['1.1'] || {}).referral].join('\n') : String(p1[q] || ''); }
  const a = out.combinations[it.combo - 1].answers[q];
  return a && typeof a === 'object' ? [a.answer, a.next_visit].join('\n') : String(a == null ? '' : a);
}
function expectedCited(it, nOpen) {   // nOpen = number of audits whose opinion is open (0 before 질문 1)
  const ev = [];
  for (let n = 1; n <= (nOpen === true ? 1 : Number(nOpen) || 0); n++) ev.push(...refQuotes(AUDS(it)[n - 1]));
  const qs = it.combo ? ALL_Q : ['1.1', '1.2'];
  const hit = new Set();
  raterQuotes(it).concat(ev).map(q => String(q || '').trim()).filter(q => q.length >= 2).forEach(q => {
    if (answerText(it, it.question).indexOf(q) >= 0) return;
    const o = qs.find(x => x !== it.question && answerText(it, x).indexOf(q) >= 0);
    if (o) hit.add(o);
  });
  return qs.filter(x => hit.has(x));
}
const partItems = (pid) => PARTS.find(p => p.id === pid).sequences[0].reduce((a, k) => a + GC_DATA.units[k].items.length, 0);
const altsFor = (it) => GC_CONFIG.VERDICTS.map(v => v.id).filter(v => v !== it.final);
const VLABEL = Object.fromEntries(GC_CONFIG.VERDICTS.map(v => [v.id, VSTYLE[v.id] ? CT(VSTYLE[v.id], 'label') : CT(v, 'label')]));
const PF = Object.fromEntries(GC_CONFIG.PROFILE_FIELDS.map(f => [f.id, f]));
const PF_AI_LAST = GC_CONFIG.PROFILE_FIELDS.find(f => f.id === 'ai_freq').options[4];
const changedByAudit = (it, n = 1) => !!AUDS(it)[n - 1].corrected && AUDS(it)[n - 1].corrected !== it.rater.verdict;
const storyStats = { items: 0, changed: 0, unchanged: 0, cited: 0, notes: 0 };
const SENT = [];   // every payload sent to /gc-exec (POSTs; beacons added by takeBeacons)
async function takeBeacons(page) {
  const list = await page.evaluate(() => (window.__beacons || []).splice(0)).catch(() => []);
  list.forEach(t => { try { const j = JSON.parse(t); if (j && j.action) SENT.push(j); } catch (_) {} });
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function newPage(browser, kind) {
  const opts = kind === 'desktop' ? { viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 } : { ...devices[kind] };
  const ctx = await browser.newContext({ ...opts, locale: 'ko-KR', acceptDownloads: true });
  // the UI language for this whole context (as if the physician had chosen it once; ?lang= is also on the intro URLs)
  await ctx.addInitScript((l) => { try { localStorage.setItem('t2d:lang', l); } catch (_) {} }, LANG);
  // beacons do not expose their body to the request event: keep a copy in the page (read by takeBeacons)
  await ctx.addInitScript(() => {
    const nb = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
    if (!nb) return;
    window.__beacons = [];
    navigator.sendBeacon = function (url, data) {
      try { if (data && data.text) data.text().then(t => window.__beacons.push(t)); else window.__beacons.push(String(data)); } catch (_) {}
      return nb(url, data);
    };
  });
  // ENDPOINT → this mock's GC web app /gc-exec (or empty for --noendpoint), whether or not the mock rewrites gc-config.js itself
  await ctx.route('**/gc/gc-config.js*', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/ENDPOINT:\s*'[^']*'/, `ENDPOINT: '${NO_ENDPOINT ? '' : GC_EXEC}'`);
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/javascript; charset=utf-8' } });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => fail(`[${kind}] pageerror: ${e.message}`));
  page.on('request', r => {
    if (r.method() !== 'POST' || !/\/gc-exec(\?|$)/.test(r.url())) return;
    try { const j = JSON.parse(r.postData() || ''); if (j && j.action) SENT.push(j); } catch (_) {}
  });
  page.on('console', m => {
    if (m.type() === 'warning' && /\[i18n\]/.test(m.text())) { fail(`[${kind}] ${m.text()}`); return; }
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (/jsdelivr|fonts\.|pretendard/i.test(url + m.text())) return;   // web font CDN may be unreachable offline
    fail(`[${kind}] console error: ${m.text()} ${url}`);
  });
  return { ctx, page };
}

function makeRunner(page, kind) {
  let shot = 0;
  const S = () => page.evaluate(() => {
    const s = window.__GC_APP__.state();
    if (!s) return null;
    const steps = window.__GC_APP__.steps();
    const st = steps[s.stepIdx] || {};
    const it = (s.screen === 'eval' && st.i >= 0) ? window.GC_DATA.units[s.order[st.u]].items[st.i] : null;
    const k = steps.slice(0, s.stepIdx + 1).filter(x => x.i >= 0).length;
    const nItems = steps.filter(x => x.i >= 0).length;
    return {
      screen: s.screen, stepIdx: s.stepIdx, review: s.review, u: st.u, i: st.i, nSteps: steps.length, itemId: it ? it.id : null,
      k, nItems, session_id: s.session_id, evaluator_id: s.evaluator_id, part: s.part, order: s.order, seq_source: s.seq_source,
      seq_index: s.seq_index, session_ordinal: s.session_ordinal, linked: s.linked_session_id, consent: s.consent,
      is_test: s.is_test, resumes: s.metrics.resumes, outbox: s.outbox.length, net: s.net, judgments: s.judgments, entry: s.entry,
      audit_pattern: s.audit_pattern, audit_pattern_source: s.audit_pattern_source
    };
  });
  const snap = async (label, full = false) => {
    shot++;
    await page.screenshot({ path: path.join(OUT, `${kind.replace(/\W+/g, '')}_${String(shot).padStart(2, '0')}_${label}.png`), fullPage: full });
  };
  const checkLayout = async (label) => {
    const r = await page.evaluate(() => {
      // visible text with Hangul outside case content ([lang="ko"]) and the physician's own name ([data-ugc])
      const re = /[\uac00-\ud7a3]/, bad = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (!re.test(n.nodeValue)) continue;
        const el = n.parentElement;
        if (!el || el.closest('[lang="ko"], [data-ugc], script, style, noscript, [hidden]')) continue;
        if (!el.getClientRects().length) continue;
        bad.push(n.nodeValue.trim().slice(0, 50));
      }
      document.querySelectorAll('[placeholder], [aria-label], [title]').forEach(el => {
        if (el.closest('[lang="ko"], [hidden]')) return;
        ['placeholder', 'aria-label', 'title'].forEach(a => { const v = el.getAttribute(a); if (v && re.test(v)) bad.push('@' + a + ': ' + v.slice(0, 40)); });
      });
      if (re.test(document.title)) bad.push('title: ' + document.title);
      return { sw: document.documentElement.scrollWidth, w: window.innerWidth, text: document.body.innerText, lang: document.documentElement.lang, bad: bad.slice(0, 8) };
    });
    if (r.sw > r.w + 1) fail(`[${kind}] horizontal scroll on ${label}: scrollWidth ${r.sw} > ${r.w}`);
    const m = r.text.match(BLIND);
    if (m) fail(`[${kind}] blinding: "${m[0]}" visible on ${label}`);
    if (r.lang !== LANG) fail(`[${kind}] <html lang> = ${r.lang} on ${label}`);
    if (LANG === 'en' && r.bad.length) fail(`[${kind}] Hangul in the UI chrome on ${label}: ${JSON.stringify(r.bad)}`);
  };
  // the app ignores next/back for 450 ms after each screen change (double-tap guard) — act like a person
  const clickNext = async () => {
    const before = await S();
    await sleep(520);
    await page.click('[data-act="next"]');
    await page.waitForFunction(b => {
      const s = window.__GC_APP__.state();
      return s.screen !== b.screen || s.stepIdx !== b.stepIdx;
    }, { screen: before.screen, stepIdx: before.stepIdx });
  };
  const clickBack = async () => {
    const before = await S();
    await sleep(520);
    await page.click('[data-act="back"]');
    await page.waitForFunction(b => window.__GC_APP__.state().stepIdx !== b, before.stepIdx);
  };
  return { S, snap, checkLayout, clickNext, clickBack };
}

// ---- the two questions (gc/gc-config.js RATER_REASONS / AUDIT_REASONS) ----
const RATER_REASONS = GC_CONFIG.RATER_REASONS, AUDIT_REASONS = GC_CONFIG.AUDIT_REASONS;
const auditKind = (it, n = 1) => { const m = AUDS(it)[n - 1].mark; return m === 'ok' ? 'ok' : (m === 'major' && changedByAudit(it, n)) ? 'major' : 'minor'; };
const raterReasons = (it) => RATER_REASONS.filter(r => !r.only || r.only === it.rater.verdict);
const auditReasons = (it, n = 1) => AUDIT_REASONS[auditKind(it, n)];
const q1Alts = (it) => ['same'].concat(GC_CONFIG.VERDICTS.map(v => v.id).filter(v => v !== it.rater.verdict));
const ordered = (list, codes) => list.filter(r => codes.indexOf(r.id) >= 0).map(r => r.id);
const labelsKo = (list, codes) => ordered(list, codes).map(c => list.find(r => r.id === c).label);
const MARK_SYM = { ok: '✓', minor: '△', major: '✗' };
const MARK_KEY = (m) => (m === 'ok' || m === 'major') ? m : 'minor';
// what the app stores for a decision e = { r: true | { v, reasons, other }, a: [audit 1, audit 2 …] each true | { reasons, other } }
// (aud[n-1] = the answer to audit n; a_* / note = audit 1, as before)
function expectOf(it, e) {
  const rDis = e.r !== true;
  const phys = !rDis ? it.rater.verdict : (e.r.v === 'same' ? it.rater.verdict : e.r.v);
  const rc = rDis ? ordered(raterReasons(it), e.r.reasons) : [];
  const aud = AUDS(it).map((au, i) => {
    const n = i + 1, a = e.a[i], dis = a !== true;
    const codes = dis ? ordered(auditReasons(it, n), a.reasons) : [];
    let note = '';
    if (!dis) { if (phys !== finalOf(it, n)) note = 'verdict'; else if (au.mark === 'ok' && rDis) note = 'basis'; }
    return { agree: !dis, codes, other: codes.indexOf('other') >= 0 ? a.other : '', note };
  });
  return { e, r_agree: !rDis, phys, r_codes: rc, r_other: rc.indexOf('other') >= 0 ? e.r.other : '',
    a_agree: aud[0].agree, a_codes: aud[0].codes, a_other: aud[0].other, note: aud[0].note, aud };
}

// deterministic decisions: item order k → 질문 1 동의, or 비동의 (one of the verdicts incl. '그대로' + 1–2 reasons, sometimes
// '기타' with text); 질문 2 동의, or 비동의 (a reason of the mark's list, sometimes '기타' with a formula-like text)
function plan(k, it, sessionNo) {
  const rl = raterReasons(it).filter(r => !r.other), al = auditReasons(it).filter(r => !r.other);
  const e = { r: true, a: AUDS(it).map(() => true) };
  if ((k + sessionNo) % 3 === 0) {
    const alts = q1Alts(it), reasons = [rl[k % rl.length].id];
    let other = '';
    if (k % 2) { reasons.push('other'); other = `E2E 기타 ${k}: 답변에 해당 내용이 있음`; }
    else if (k % 4 === 0) reasons.push(rl[(k + 1) % rl.length].id);
    e.r = { v: alts[k % alts.length], reasons, other };
  }
  if ((k + sessionNo) % 4 === 1) {
    const reasons = [al[k % al.length].id];
    let other = '';
    if (k % 3 === 0) { reasons.push('other'); other = `=SUM(A1) 수식처럼 보이는 기타 ${k}`; }
    e.a[0] = { reasons, other };
  }
  if (NAUD(it) > 1 && (k + sessionNo) % 5 === 2) {   // audit 2: disagree with a reason of its own mark's list, sometimes '기타'
    const l2 = auditReasons(it, 2).filter(r => !r.other), reasons = [l2[k % l2.length].id];
    let other = '';
    if (k % 2 === 0) { reasons.push('other'); other = `E2E 감사 2 기타 ${k}`; }
    e.a[1] = { reasons, other };
  }
  return e;
}

// item screen before 질문 1: 채점 항목 → ① CDSS 답변 → ② AI 채점 → 질문 1 → ③ (locked) → 채점표 적용 근거; nothing of the audit
async function checkItemBefore(page, kind, it) {
  const tag = `[${kind}] item ${it.id}`;
  const d = await page.evaluate(([hasBasis, fre]) => {
    const q = (s) => document.querySelector(s);
    const txt = (s) => { const e = q(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
    const after = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    const ol = q('ol.gc-steps'), elem = q('.gc-elem'), basis = q('details.gc-basis'), s1 = q('#gcStep1'), s2 = q('#gcStep2');
    return {
      missing: ['.gc-elem', '.gc-elem .gc-crit #gcCrit', 'ol.gc-steps', '#gcStep1', '#gcStep2', '#gcQ1', '#gcAuditSlot'].concat(hasBasis ? ['details.gc-basis'] : []).filter(s => !q(s)),
      basisShown: !!basis,
      strip: !!q('.gc-path, .gc-compare'),
      kids: ol ? Array.from(ol.children).map(li => li.tagName + '#' + li.id).join(',') : '',
      elemFirst: after(elem, ol), basisAfter: after(q('#gcAuditSlot'), basis),
      audit: !!(q('#gcStep3') || q('#gcQ2') || q('.gc-audit')), auditHl: document.querySelectorAll('#gcStep1 mark.gc-hl.a').length,
      cls: [s1, s2].map(el => (el && el.querySelector(':scope > section') || {}).className || ''),
      heads: [1, 2].map(n => { const h = q('#gcS' + n + 'h'); return h ? h.tagName + '|' + h.textContent : ''; }),
      labelled: [s1, s2].map((el, i) => !!el && (el.querySelector(':scope > section') || { getAttribute: () => '' }).getAttribute('aria-labelledby') === 'gcS' + (i + 1) + 'h'),
      badges: [s1, s2].map(el => el ? txt('#' + el.id + ' > section > .gc-step-head > .gc-step-no') : '').join(''),
      lock: txt('#gcAuditSlot'), q1h: q('#gcQ1h') ? q('#gcQ1h').tagName + '|' + txt('#gcQ1h') : '', q1sub: txt('#gcQ1 .gc-q-sub'),
      q1btn: Array.from(document.querySelectorAll('#gcQ1 [data-q1]')).map(b => b.getAttribute('data-q1') + ':' + b.getAttribute('aria-pressed')).join(','),
      q1label: q('#gcQ1 section') ? q('#gcQ1 section').getAttribute('aria-labelledby') : '',
      h1: txt('h1'), raterChip: txt('#gcStep2 .gc-step-aside'), why: txt('#gcStep2 .gc-why'),
      navyPill: !!q('.case-head .pill.navy'), vkey: !!q('.gc-vkey'),
      qk: txt('#gcStep1 .gc-qtext-k'), qtext: txt('#gcStep1 .gc-qtext'),
      raterMini: Array.from(document.querySelectorAll('#gcStep2 h3.mini')).map(e => e.textContent.trim()),
      cited: Array.from(document.querySelectorAll('#gcStep1 .gc-cited-row')).map(e => e.getAttribute('data-q')),
      citedMarked: Array.from(document.querySelectorAll('#gcStep1 .gc-cited-row')).every(e => !!e.querySelector('mark.gc-hl')),
      body: document.body.innerText, rater: /Rater/.test(document.body.innerText), field: (document.body.innerText.match(new RegExp(fre)) || [''])[0],
      hint: txt('#dock [data-act="to-q"]'), next: (q('#dock [data-act="next"]') || { getAttribute: () => '' }).getAttribute('aria-disabled')
    };
  }, [!!it.basis, FIELD_RE.source]);
  const bad = [];
  if (d.missing.length) bad.push('missing ' + d.missing.join(', '));
  if (d.strip) bad.push('outcome strip / comparison above the reading flow');
  if (d.kids !== 'LI#gcStep1,LI#gcStep2,LI#gcQ1,LI#gcAuditSlot') bad.push(`steps list before 질문 1 = ${d.kids}`);
  if (!d.elemFirst) bad.push('채점 항목 card not before the steps');
  if (it.basis && !d.basisAfter) bad.push('채점표 적용 근거 not after the steps');
  if (!it.basis && d.basisShown) bad.push('채점표 적용 근거 shown although the item has none');
  if (d.audit || d.auditHl) bad.push('AI audit content in the page before 질문 1 is answered');
  AUDS(it).forEach((au, i) => {
    const expl = screenTerms(au.explanation).replace(/\s+/g, ' ').trim();
    if (expl.length >= 12 && d.body.replace(/\s+/g, ' ').indexOf(expl.slice(0, 24)) >= 0) bad.push(`AI audit ${i + 1} explanation text visible before 질문 1`);
  });
  ['gc-answer', 'gc-rater'].forEach((c, i) => { if (d.cls[i].split(' ').indexOf(c) < 0) bad.push(`step ${i + 1} is not .${c}`); });
  const titles = LANG === 'en' ? ['CDSS answer', 'AI rater'] : ['CDSS 답변', 'AI 채점'];
  d.heads.forEach((h, i) => { if (!h.startsWith('H2|') || h.indexOf(titles[i]) < 0) bad.push(`step ${i + 1} heading "${h}"`); });
  if (d.labelled.some(x => !x)) bad.push('step sections not labelled by their headings');
  if (d.badges !== '12') bad.push('step badges ' + d.badges);
  if (d.lock.indexOf(lockText(1)) < 0 || d.lock.indexOf(auditTitleText(1)) < 0) bad.push(`③ placeholder "${d.lock}"`);
  if (!d.q1h.startsWith('H2|' + T('gc.q1.ask')) || d.q1label !== 'gcQ1h') bad.push(`질문 1 heading "${d.q1h}" (labelled ${d.q1label})`);
  if (d.q1sub.indexOf(VLABEL[it.rater.verdict]) < 0) bad.push(`질문 1 sub-line lacks the AI rater verdict: "${d.q1sub}"`);
  if (d.q1btn !== '1:false,0:false') bad.push(`질문 1 buttons ${d.q1btn}`);
  if (d.hint !== T('gc.dock.hintQ1') + ' ↑') bad.push(`dock hint "${d.hint}"`);
  if (d.next !== 'true') bad.push('[다음] not marked disabled before any answer');
  if (d.h1 !== it.title) bad.push(`h1 "${d.h1}" ≠ element title`);
  const why = it.rater.verdict === 'deducted' ? T(CRIT ? 'gc.rater.whyDeductedC' : 'gc.rater.whyDeducted') : it.rater.verdict === 'met' ? T(CRIT ? 'gc.rater.whyMetC' : 'gc.rater.whyMet') : '';
  if (why && d.heads[1].indexOf(why) < 0) bad.push(`② heading lacks "${why}"`);
  if (d.raterChip !== VLABEL[it.rater.verdict]) bad.push(`② verdict chip "${d.raterChip}" ≠ ${VLABEL[it.rater.verdict]}`);
  if (it.rater.reason && d.why !== screenTerms(it.rater.reason).replace(/\s+/g, ' ').trim()) bad.push('② reason text differs from rater.reason');
  if (d.rater) bad.push("the word 'Rater' is visible (the screen calls it AI 채점)");
  if (d.field) bad.push(`internal field name "${d.field}" visible (the screen calls it 가이드라인 원문 / 가이드라인 인용 / 감점 기준)`);
  if (d.navyPill) bad.push("duplicate '판정 N / M' pill in the case head");
  if (d.vkey) bad.push('충족/감점 legend in the 채점 항목 card');
  if (it.question_text && (d.qk.indexOf(T('gc.ans.qtextK')) !== 0 || d.qtext.indexOf(T('gc.ans.quote', { q: questionText(it.question_text).replace(/\s+/g, ' ').trim() })) < 0)) bad.push(`rubric question not labelled/quoted: "${d.qtext}"`);
  if (d.raterMini[0] !== T('gc.rater.reason')) bad.push(`② first label "${d.raterMini[0]}" (expected ${T('gc.rater.reason')})`);
  const wantCited = expectedCited(it, 0);
  if (d.cited.join(',') !== wantCited.join(',')) bad.push(`① cited other answers [${d.cited}] ≠ expected [${wantCited}]`);
  // references (v4~): ② lists the AI rater's references; the 채점 항목 card shows the guideline source
  if (Array.isArray(it.rater.refs)) {
    const nr = await page.$$eval('#gcStep2 ul.gc-refs.r > li', els => els.length);
    if (nr !== it.rater.refs.length) bad.push(`② shows ${nr} references, the data has ${it.rater.refs.length}`);
  }
  if (it.source && it.source.label) {
    const src = await page.$eval('.gc-elem', el => ({ l: (el.querySelector('.gc-src-l') || {}).textContent || '', q: !!el.querySelector('details.gc-src-q') }));
    if (src.l !== it.source.label || src.q !== !!it.source.quote) bad.push(`guideline source "${src.l}" (quote ${src.q})`);
  }
  if (d.cited.length && !d.citedMarked) bad.push('① cited other answer shown without its highlight');
  if (wantCited.length) storyStats.cited++;
  bad.forEach(b => fail(`[${kind}] item ${it.id}: ${b}`));
  return d;
}

// after the question before audit n (질문 1 for audit 1, 질문 2 for audit 2): step n+2 = AI 감사 n 의견 (mark ✓/△/✗, meaning,
// ✗ 판정 보정 → before → after, explanation, references) + 질문 n+1 in place of its lock; the next audit (if any) still locked
const lockIdOf = (n) => n === 1 ? 'gcAuditSlot' : 'gcAudit' + n + 'Slot';
async function checkItemAfter(page, kind, it, n = 1, open = n) {   // open = audits open on the page (≥ n)
  const au = AUDS(it)[n - 1], changed = changedByAudit(it, n), k = MARK_KEY(au.mark), st = n + 2, qn = n + 1, ci = n === 1 ? '③' : '④';
  const d = await page.evaluate(([st, qn, nextLock, fre]) => {
    const q = (s) => document.querySelector(s);
    const txt = (s) => { const e = q(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
    const ol = q('ol.gc-steps'), S = '#gcStep' + st;
    return {
      kids: ol ? Array.from(ol.children).map(li => li.tagName + '#' + li.id).join(',') : '',
      cls: ((q(S) || { querySelector: () => null }).querySelector(':scope > section') || {}).className || '',
      head: q('#gcS' + st + 'h') ? q('#gcS' + st + 'h').tagName + '|' + txt('#gcS' + st + 'h') : '', badge: txt(S + ' > section > .gc-step-head > .gc-step-no'),
      chip: txt(S + ' .gc-step-aside'), mean: txt(S + ' .gc-mark-mean'), expl: txt(S + ' .gc-why'),
      ba: !!q(S + ' .gc-ba'), from: txt(S + ' .gc-ba-from .vd'), struck: !!q(S + ' .gc-ba-from .vd.struck'), to: txt(S + ' .gc-ba-to .vd'),
      nrefs: document.querySelectorAll(S + ' ul.gc-refs > li').length,
      qh: q('#gcQ' + qn + 'h') ? q('#gcQ' + qn + 'h').tagName + '|' + txt('#gcQ' + qn + 'h') : '', qsub: txt('#gcQ' + qn + ' .gc-q-sub'),
      lock: nextLock ? txt('#' + nextLock) : '',
      cited: Array.from(document.querySelectorAll('#gcStep1 .gc-cited-row')).map(e => e.getAttribute('data-q')),
      rater: /Rater/.test(document.body.innerText), field: (document.body.innerText.match(new RegExp(fre)) || [''])[0]
    };
  }, [st, qn, open < NAUD(it) ? lockIdOf(open + 1) : '', FIELD_RE.source]);
  const bad = [];
  let want = 'LI#gcStep1,LI#gcStep2,LI#gcQ1';
  for (let m = 1; m <= open; m++) want += `,LI#gcStep${m + 2},LI#gcQ${m + 1}`;
  if (open < NAUD(it)) want += ',LI#' + lockIdOf(open + 1);
  if (d.kids !== want) bad.push(`steps list after 질문 ${n} = ${d.kids} (expected ${want})`);
  if (d.cls.split(' ').indexOf('gc-audit') < 0 || d.cls.split(' ').indexOf(k) < 0) bad.push(`${ci} class "${d.cls}"`);
  if (!d.head.startsWith('H2|') || d.head.indexOf(auditTitleText(n)) < 0 || d.badge !== String(st)) bad.push(`${ci} heading "${d.head}" badge ${d.badge}`);
  if (d.chip.indexOf(MARK_SYM[k]) !== 0 || d.chip.indexOf(T('gc.instrument.mark.' + k + '.label')) < 0) bad.push(`${ci} mark chip "${d.chip}"`);
  const mean = (au.mark === 'major' && !changed) ? T('gc.instrument.mark.majorKept') : T('gc.instrument.mark.' + k + '.meaning');
  if (d.mean !== mean) bad.push(`${ci} meaning "${d.mean}" ≠ "${mean}"`);
  const expl = screenTerms(au.explanation).replace(/\s+/g, ' ').trim();
  if (expl && d.expl !== expl) bad.push(`${ci} explanation text differs`);
  if (!expl && k === 'ok' && d.expl) bad.push(`${ci} ✓ shows an explanation "${d.expl}"`);
  if (d.ba !== changed) bad.push(`${ci} before → after shown = ${d.ba}, changed = ${changed}`);
  if (changed && (!d.struck || d.from.indexOf(VLABEL[it.rater.verdict]) !== 0 || d.to !== VLABEL[finalOf(it, n)])) bad.push(`${ci} ${d.from} → ${d.to} (struck ${d.struck})`);
  if (Array.isArray(au.refs) && d.nrefs !== au.refs.length) bad.push(`${ci} shows ${d.nrefs} references, the data has ${au.refs.length}`);
  if (!d.qh.startsWith('H2|' + qaAsk(n))) bad.push(`질문 ${qn} heading "${d.qh}"`);
  if (d.qsub.indexOf(T('gc.instrument.mark.' + k + '.label')) < 0 || d.qsub.indexOf(VLABEL[it.rater.verdict]) < 0 ||
    (changed && d.qsub.indexOf(VLABEL[finalOf(it, n)]) < 0)) bad.push(`질문 ${qn} sub-line "${d.qsub}"`);
  if (open < NAUD(it) && (d.lock.indexOf(lockText(open + 1)) < 0 || d.lock.indexOf(auditTitleText(open + 1)) < 0)) bad.push(`audit ${open + 1} placeholder "${d.lock}"`);
  const wantCited = expectedCited(it, open);
  if (d.cited.join(',') !== wantCited.join(',')) bad.push(`① cited other answers after ${ci} opened [${d.cited}] ≠ [${wantCited}]`);
  if (d.rater) bad.push("the word 'Rater' is visible");
  if (d.field) bad.push(`internal field name "${d.field}" visible`);
  bad.forEach(b => fail(`[${kind}] item ${it.id}: ${b}`));
  if (n === 1) { storyStats.items++; storyStats[changed ? 'changed' : 'unchanged']++; }
  storyStats[k] = (storyStats[k] || 0) + 1;
}

async function answerQ1(page, r) {
  if (r === true) { await page.click('#gcQ1 [data-q1="1"]'); return; }
  await page.click('#gcQ1 [data-q1="0"]');
  await page.click(`#gcQ1 [data-q1v="${r.v}"]`);
  for (const c of r.reasons) await page.click(`#gcQ1 [data-q1r="${c}"]`);
  if (r.reasons.indexOf('other') >= 0) await page.fill('#gcQ1o', r.other);
}
// the question about audit n (질문 n+1)
async function answerQA(page, n, a) {
  const q = n + 1;
  if (a === true) { await page.click(`#gcQ${q} [data-q${q}="1"]`); return; }
  await page.click(`#gcQ${q} [data-q${q}="0"]`);
  for (const c of a.reasons) await page.click(`#gcQ${q} [data-q${q}r="${c}"]`);
  if (a.reasons.indexOf('other') >= 0) await page.fill(`#gcQ${q}o`, a.other);
}
const answerQ2 = (page, a) => answerQA(page, 1, a);
// the conflict note under each audit question iff the expected note
async function checkConflict(page, kind, it, x) {
  for (let n = 1; n <= NAUD(it); n++) {
    const shown = await page.$(`#gcQ${n + 1} .gc-conflict`), want = x.aud[n - 1].note;
    if (!!shown !== !!want) fail(`[${kind}] item ${it.id}: conflict note under 질문 ${n + 1} shown = ${!!shown}, expected ${want || 'none'}`);
    else if (want) storyStats.notes = (storyStats.notes || 0) + 1;
  }
}
async function decide(page, kind, it, e, expected) {
  await answerQ1(page, e.r);
  for (let n = 1; n <= NAUD(it); n++) {
    await page.waitForSelector(`#gcQ${n + 1}`);
    await checkItemAfter(page, kind, it, n);
    await answerQA(page, n, e.a[n - 1]);
  }
  const x = expectOf(it, e);
  await checkConflict(page, kind, it, x);
  expected[it.id] = x;
}
// [다음] while something is missing: stays on the item, shows the message of the first gap and focuses that control
// since site gc-v7.0 (GC restart, every set — contract "Restart (처음부터 다시)"): a reload of an unfinished session first asks
// 「하던 검증이 있습니다」 — the Part, the confirmed judgments (want.done / want.total), where 「이어서 하기」 resumes (want.where), never
// the name, no 「검증 방식이 바뀌었습니다」 for a session of the active set; the stored session does not change while it shows → 「이어서 하기」
async function passResumeAsk(page, label, want) {
  const shown = await page.waitForSelector('#resumeAsk', { timeout: 15000 }).then(() => true, () => false);
  if (!shown) { fail(`[${label}] no restart question ('하던 검증이 있습니다') after the reload`); return false; }
  const a = await page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return { asking: window.__GC_APP__.asking(), h1: tx('#resumeAsk h1'), line: tx('#resumeAsk .gc-resume-line'),
      bt: tx('#resumeBtn .gc-resume-bt'), sub: tx('#resumeBtn .gc-btn-sub'), restart: tx('#restartBtn'),
      changed: !!document.getElementById('resumeChanged'), raw: localStorage.getItem('gc:state:v2') };
  });
  const bad = [];
  if (a.asking !== true || a.h1 !== T('gc.resume.title') || a.bt !== T('gc.resume.btn') || a.restart !== T('gc.resume.restart'))
    bad.push('texts ' + JSON.stringify([a.asking, a.h1, a.bt, a.restart]));
  if (a.changed) bad.push('「검증 방식이 바뀌었습니다」 on a session of the active set');
  if (/E2E/.test(a.line || '')) bad.push(`the evaluator's name on the line "${a.line}"`);
  if (want) {
    const m = /(\d+)\s*\/\s*(\d+)\D*$/.exec(a.line || '');   // the last n/N (the English line starts with the date m/d)
    if (!m || +m[1] !== want.done || +m[2] !== want.total) bad.push(`line "${a.line}" (expected ${want.done}/${want.total} confirmed)`);
    if (a.sub !== want.where) bad.push(`「이어서 하기」 "${a.sub}" (expected "${want.where}")`);
  }
  await sleep(700);
  if ((await page.evaluate(() => localStorage.getItem('gc:state:v2'))) !== a.raw) bad.push('the stored session changed while the question showed');
  if (bad.length) fail(`[${label}] restart question: ${bad.join('; ')}`);
  else ok(`reload → 「하던 검증이 있습니다」${want ? ` (판정 ${want.done}/${want.total}, ${want.where})` : ''} → 「이어서 하기」`);
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(520);   // the ghost-tap guard (VR2) ignores taps where 「이어서 하기」 was for 450 ms
  return true;
}
async function blockedNext(page, R, kind, s, msgKey, focusSel) {   // msgKey = key or [key, vars]
  const [mk, mv] = Array.isArray(msgKey) ? msgKey : [msgKey, null];
  await sleep(520);
  await page.click('[data-act="next"]', { force: true });
  await sleep(150);
  const st = await R.S();
  const toast = await page.$eval('#toast', e => (e.hidden ? '' : e.textContent));
  const foc = await page.evaluate((sel) => { const a = document.activeElement; return !!(a && a.matches && a.matches(sel)); }, focusSel);
  if (st.stepIdx !== s.stepIdx) fail(`[${kind}] advanced although ${mk}`);
  else if (toast !== T(mk, mv)) fail(`[${kind}] toast "${toast}" (expected ${T(mk, mv)})`);
  else if (!foc) fail(`[${kind}] focus not on ${focusSel} after ${mk}`);
  else return true;
  return false;
}

// after a session starts: its audit pattern → PAT (the screen checks follow it). forced = the ?apattern of a test session
async function syncPat(R, kind, forced) {
  const s = await R.S();
  PAT = 0;
  if (!ORDERED) {
    if (s.audit_pattern !== null && s.audit_pattern !== undefined) fail(`[${kind}] audit_pattern ${s.audit_pattern} on a set without an audit order`);
    return s;
  }
  if (s.audit_pattern !== 0 && s.audit_pattern !== 1) { fail(`[${kind}] audit_pattern ${s.audit_pattern} (expected 0 or 1)`); return s; }
  PAT = s.audit_pattern;
  if (forced === 0 || forced === 1) {
    if (s.audit_pattern !== forced || s.audit_pattern_source !== 'test') fail(`[${kind}] ?apattern=${forced}: state ${s.audit_pattern} (${s.audit_pattern_source})`);
  } else if (s.audit_pattern_source === 'seq') {
    if (s.audit_pattern !== s.seq_index % 2) fail(`[${kind}] audit pattern ${s.audit_pattern} from seq ${s.seq_index}`);
  } else if (s.audit_pattern_source !== 'server') fail(`[${kind}] audit_pattern_source ${s.audit_pattern_source}`);
  return s;
}

async function intro(page, R, kind, firstPart, urlPart, apat) {
  const q = new URLSearchParams({ reset: '1', src: 'e2e' });
  if (TEST) q.set('test', '1');
  if (urlPart) q.set('part', urlPart);
  if (TEST && ORDERED && (apat === 0 || apat === 1)) q.set('apattern', String(apat));   // test sessions only (gc.js ignores it otherwise)
  q.set('lang', LANG);
  await page.goto(`${BASE}/gc/?${q}`);
  await page.waitForSelector('#eligCard');
  await sleep(150);
  await takeBeacons(page);
  if (await page.$('#evaluatorCard')) fail(`[${kind}] evaluator form visible before eligibility`);
  // intro only: discreet links to the landing page (../) and About (../about/), carrying src·site·wave (never test/part/reset)
  const links = await page.evaluate(() => ({ home: (document.getElementById('homeLink') || {}).href, about: (document.getElementById('aboutLink') || {}).href }));
  if (links.home !== `${BASE}/?src=e2e` || links.about !== `${BASE}/about/?src=e2e`) fail(`[${kind}] intro site links → ${JSON.stringify(links)}`);
  else ok('intro links to ../ and ../about/ (src kept)');
  await R.checkLayout('intro');
  await R.snap('intro');
  // eligibility "아니요" → blocked screen with a link to the CA evaluation (/ca/) and to the landing page
  await page.click('[data-elig="no"]');
  await page.waitForSelector('#blocked');
  const href = await page.$eval('#toCaLink', a => a.href);
  const home = await page.$eval('#toHomeLink', a => a.href);
  if (href !== `${BASE}/ca/?src=e2e`) fail(`[${kind}] blocked screen link → ${href}`); else ok('blocked screen links to ../ca/');
  if (home !== `${BASE}/?src=e2e`) fail(`[${kind}] blocked screen home link → ${home}`);
  await R.checkLayout('blocked');
  await R.snap('blocked');
  await page.click('[data-act="elig-back"]');
  await page.waitForSelector('#eligCard');
  // eligible → form appears
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  if (urlPart) {
    const pre = await page.$eval(`[data-part="${urlPart}"]`, b => b.getAttribute('aria-pressed'));
    if (pre !== 'true') fail(`[${kind}] ?part=${urlPart} not preselected`); else ok(`?part=${urlPart} preselected`);
  }
  // start with nothing filled → stays on intro
  await page.click('#startBtn');
  await sleep(150);
  if (await page.evaluate(() => !!window.__GC_APP__.state())) fail(`[${kind}] session started without required fields`);
  await page.fill('#evName', kind === 'desktop' ? 'E2E 데스크톱' : 'E2E 모바일');
  // profile = board_years, setting, ai_freq (no t2d_volume); ai_freq options in config order (codes 1–5)
  const prof = await page.evaluate(() => ({
    fields: Array.from(document.querySelectorAll('#profileFields [data-field]')).map(e => e.getAttribute('data-field')),
    ai: Array.from(document.querySelectorAll('.seg[data-field="ai_freq"] button')).map(b => b.textContent),
    order: document.querySelectorAll('.gc-order li').length,
    otherNumbered: document.querySelectorAll('#main ol:not(.gc-order), main ol:not(.gc-order)').length
  }));
  if (prof.fields.join(',') !== 'board_years,setting,ai_freq') fail(`[${kind}] intro profile fields ${prof.fields.join(',')}`);
  else if (JSON.stringify(prof.ai) !== JSON.stringify(CT(PF.ai_freq, 'options'))) fail(`[${kind}] ai_freq options ${JSON.stringify(prof.ai)}`);
  else ok('intro profile: board_years, setting, ai_freq (5 options in order)');
  if (prof.order !== ORDER_PILLS) fail(`[${kind}] intro reading order shows ${prof.order} pills (expected ${ORDER_PILLS}: ① ② 질문 1 ③ 질문 2${MULTI ? ' ④ 질문 3' : ''})`);
  if (prof.otherNumbered) fail(`[${kind}] intro has another numbered list besides the reading order`);
  const legend = await page.$$eval('.gc-legend .mk', els => els.map(e => e.textContent.trim().charAt(0)).join(''));
  if (legend !== '✓△✗') fail(`[${kind}] intro mark legend "${legend}" (expected ✓ △ ✗)`);
  await page.click('.seg[data-field="board_years"] button >> nth=2');
  await page.click('.seg[data-field="setting"] button >> nth=0');
  await page.click('.seg[data-field="ai_freq"] button >> nth=1');
  await page.click(`[data-part="${firstPart}"]`);
  await page.click('#startBtn');   // no consent yet → still intro
  await sleep(150);
  if (await page.evaluate(() => !!window.__GC_APP__.state())) fail(`[${kind}] session started without consent`);
  await page.check('#evConsent');
  await R.checkLayout('intro filled');
  await R.snap('intro_filled', true);
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval', null, { timeout: 20000 });
}

async function runItems(page, R, kind, sessionNo, expected, extras) {
  const s0 = await R.S();
  let unitsSeen = 0;
  for (;;) {
    const s = await R.S();
    if (s.screen !== 'eval') break;
    if (await page.$('.site-links')) fail(`[${kind}] home/About links shown during the evaluation`);
    if (s.i < 0) {
      unitsSeen++;
      await page.waitForSelector('.gc-combo');
      const n = await page.$$eval('.gc-combo', els => els.length);
      if (n !== 3) fail(`[${kind}] unit intro shows ${n} combinations`);
      const nOrder = await page.$$eval('.gc-order li', els => els.length);
      if (nOrder !== ORDER_PILLS) fail(`[${kind}] unit intro reading order shows ${nOrder} pills (expected ${ORDER_PILLS})`);
      await R.checkLayout(`unit ${s.u + 1}`);
      if (extras && s.u === 0) {
        await R.snap(`s${sessionNo}_unit${s.u + 1}`);
        await page.click('[data-act="patient"]');
        await page.waitForSelector('#drawer:not([hidden]) .lab-table');
        await R.snap(`s${sessionNo}_drawer`);
        await page.click('#drawerClose');
        await page.waitForSelector('#drawer', { state: 'hidden' });
      }
      await R.clickNext();
      continue;
    }
    const it = ITEM[s.itemId];
    const k = s.k;
    await page.waitForSelector('.gc-title');
    await checkItemBefore(page, kind, it);
    await R.checkLayout(`item ${k}`);

    if (extras && k === 1) {
      await R.snap(`s${sessionNo}_item1`);
      await R.snap(`s${sessionNo}_item1_full`, true);
      // [다음] without an answer: message + focus on 질문 1
      if (await blockedNext(page, R, kind, s, 'gc.err.q1', '#gcQ1 [data-q1]')) ok('[다음] without an answer → 질문 1 message + focus');
      // the dock hint jumps to 질문 1
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.click('#dock [data-act="to-q"]');
      const reached = await page.waitForFunction(() => {
        const r = document.getElementById('gcQ1').getBoundingClientRect();
        return r.top < window.innerHeight && r.bottom > 0;
      }, null, { timeout: 3000 }).then(() => true, () => false);
      if (!reached) fail(`[${kind}] dock hint did not scroll to 질문 1`); else ok('dock hint jumps to 질문 1');
      await page.evaluate(() => window.scrollTo(0, 0));
      // expanders → opened flags
      const crit = await page.$('[data-act="crit"]:not([hidden])');
      if (crit) await crit.click();
      await page.click('.gc-answer details.gc-more > summary');
      if (it.basis) await page.click('details.gc-basis > summary');
      await page.waitForSelector('.gc-answer details.gc-more[open] .gc-full-row.cur');
      // 질문 1 동의 → ③ opens (snapshot of the answer before the audit), then 비동의: every gap blocks [다음] with its message
      await page.click('#gcQ1 [data-q1="1"]');
      await page.waitForSelector('#gcQ2');
      await checkItemAfter(page, kind, it);
      const j0 = (await R.S()).judgments[it.id];
      if (!(j0.revealed && j0.pre_audit && j0.pre_audit.r_agree === true && j0.pre_audit.phys_verdict === it.rater.verdict && j0.reveal_ms != null))
        fail(`[${kind}] reveal not recorded: ${JSON.stringify({ r: j0.revealed, p: j0.pre_audit, ms: j0.reveal_ms })}`);
      else ok('질문 1 answered → ③ + 질문 2 open; pre-audit answer and reveal time recorded');
      await R.snap(`s${sessionNo}_item1_open`, true);
      await page.click('#gcQ1 [data-q1="0"]');
      if (!(await page.$('#gcStep3'))) fail(`[${kind}] ③ closed again after changing 질문 1`);
      await blockedNext(page, R, kind, s, 'gc.err.q1verdict', '#gcQ1 [data-q1v]');
      const v = q1Alts(it)[1];
      await page.click(`#gcQ1 [data-q1v="${v}"]`);
      await blockedNext(page, R, kind, s, 'gc.err.q1reason', '#gcQ1 [data-q1r]');
      await page.click('#gcQ1 [data-q1r="other"]');
      if (!(await page.evaluate(() => document.activeElement && document.activeElement.id === 'gcQ1o'))) fail(`[${kind}] '기타' did not move the focus to its text field`);
      await blockedNext(page, R, kind, s, 'gc.err.other', '#gcQ1o');
      await page.fill('#gcQ1o', 'E2E 첫 판정: 동의 → 비동의로 변경');
      const e1 = { r: { v, reasons: ['other'], other: 'E2E 첫 판정: 동의 → 비동의로 변경' }, a: [] };
      for (let n = 1; n <= NAUD(it); n++) {   // every audit question: no answer → its message; 비동의 without a reason → its message
        const q = n + 1, vars = { q, n };
        if (n > 1) {
          await page.waitForSelector(`#gcQ${q}`);
          await checkItemAfter(page, kind, it, n);
        }
        await blockedNext(page, R, kind, s, MULTI ? ['gc.err.qa', vars] : 'gc.err.q2', `#gcQ${q} [data-q${q}]`);
        await page.click(`#gcQ${q} [data-q${q}="0"]`);
        await blockedNext(page, R, kind, s, MULTI ? ['gc.err.qareason', vars] : 'gc.err.q2reason', `#gcQ${q} [data-q${q}r]`);
        const ar = auditReasons(it, n)[0].id;
        await page.click(`#gcQ${q} [data-q${q}r="${ar}"]`);
        e1.a.push({ reasons: [ar], other: '' });
      }
      if (NAUD(it) > 1) {
        const j2 = (await R.S()).judgments[it.id], p2 = j2.pre_audit2 || {};
        const pv = v === 'same' ? it.rater.verdict : v;
        if (!(j2.revealed2 && p2.r_agree === false && p2.phys_verdict === pv && p2.a_agree === false && j2.reveal2_ms != null && j2.a2_ttfd_ms != null))
          fail(`[${kind}] audit 2 reveal not recorded: ${JSON.stringify({ r: j2.revealed2, p: p2, ms: j2.reveal2_ms, t: j2.a2_ttfd_ms })}`);
        else ok('질문 2 answered → ④ AI 감사 2 + 질문 3 open; answers before ④ (질문 1·2) and its reveal time recorded');
      }
      expected[it.id] = expectOf(it, e1);
      await checkConflict(page, kind, it, expected[it.id]);
      await R.checkLayout('item 1 disagree');
      await R.snap(`s${sessionNo}_item1_disagree`, true);
      const j = (await R.S()).judgments[it.id];
      if (!(j.changes >= 1 && j.ttfd_ms != null && j.a_ttfd_ms != null)) fail(`[${kind}] changes/ttfd not recorded: ${JSON.stringify({ c: j.changes, t: j.ttfd_ms, a: j.a_ttfd_ms })}`);
      if (!(j.opened.full_answer && (j.opened.basis || !it.basis) && (j.opened.criterion || !crit))) fail(`[${kind}] opened flags not recorded: ${JSON.stringify(j.opened)}`);
      else ok('opened flags + ttfd + changes recorded');
      const hint = await page.$('#dock [data-act="to-q"]');
      if (hint) fail(`[${kind}] dock hint still shown after both questions were answered`);
    } else if (extras && k === 2) {
      await page.click('#patientBtn');
      await page.waitForSelector('#drawer:not([hidden])');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#drawer', { state: 'hidden' });
      await decide(page, kind, it, plan(k, it, sessionNo), expected);
      if (!(await R.S()).judgments[it.id].opened.patient) fail(`[${kind}] opened.patient not recorded`);
    } else {
      await decide(page, kind, it, plan(k, it, sessionNo), expected);
    }

    if (extras && k === 3) {
      // go back one item: both answers restored and ③ already open; change 질문 1 (re-sent as an upsert)
      await R.clickBack();
      let prev = await R.S(), hops = 1;
      if (!prev.itemId) { await R.clickBack(); prev = await R.S(); hops = 2; }
      const pit = ITEM[prev.itemId];
      const was = expected[pit.id];
      const pressed = await page.evaluate((nq) => {
        const o = {};
        for (let q = 1; q <= nq; q++) { const b = document.querySelector(`#gcQ${q} [aria-pressed="true"][data-q${q}]`); o['q' + q] = b ? b.getAttribute('data-q' + q) : ''; }
        return o;
      }, NAUD(pit) + 1);
      const wantP = { q1: was.r_agree ? '1' : '0' };
      was.aud.forEach((a, i) => { wantP['q' + (i + 2)] = a.agree ? '1' : '0'; });
      if (JSON.stringify(pressed) !== JSON.stringify(wantP)) fail(`[${kind}] previous answers not restored on [이전]: ${JSON.stringify(pressed)} ≠ ${JSON.stringify(wantP)}`);
      const e2 = { r: was.r_agree ? { v: 'same', reasons: [raterReasons(pit)[0].id], other: '' } : true, a: was.e.a };
      if (was.r_agree) {
        await page.click('#gcQ1 [data-q1="0"]');
        await page.click('#gcQ1 [data-q1v="same"]');
        await page.click(`#gcQ1 [data-q1r="${raterReasons(pit)[0].id}"]`);
      } else {
        await page.click('#gcQ1 [data-q1="1"]');
      }
      expected[pit.id] = expectOf(pit, e2);
      await checkConflict(page, kind, pit, expected[pit.id]);
      for (let h = 0; h < hops; h++) await R.clickNext();
      if ((await R.S()).itemId !== it.id) fail(`[${kind}] did not come back to the item after editing the previous one`);
      ok('edited a previous judgment via [이전]' + (hops > 1 ? ' (across a unit intro)' : ''));
    }
    if (extras && k === 4) {
      // mid-item language switch (and back): same item, same answers, questions re-rendered in the other language
      const other = LANG === 'en' ? 'ko' : 'en';
      const before = await R.S();
      await page.click(`#topbar .prefs [data-lang="${other}"]`);
      await page.waitForFunction(l => document.documentElement.lang === l, other);
      const mid = await R.S();
      const heads = await page.evaluate((nq) => Array.from({ length: nq }, (_, i) => (document.getElementById('gcQ' + (i + 1) + 'h') || {}).textContent || ''), NAUD(it) + 1);
      const pick = (j) => JSON.stringify([j.r_agree, j.r_verdict, j.r_reasons, j.a_agree, j.a_reasons, j.a2_agree, j.a2_reasons]);
      if (mid.stepIdx !== before.stepIdx || pick(mid.judgments[it.id]) !== pick(before.judgments[it.id]) || mid.session_id !== before.session_id) fail(`[${kind}] language switch changed the state`);
      if (heads[0].indexOf(String(DICT[other]['gc.q1.ask'])) !== 0 || heads.slice(1).some((h, i) => h.indexOf(qaAsk(i + 1, other)) !== 0)) fail(`[${kind}] questions not re-rendered in ${other}: ${JSON.stringify(heads)}`);
      await R.snap(`s${sessionNo}_item${k}_lang_${other}`, true);
      await page.click(`#topbar .prefs [data-lang="${LANG}"]`);
      await page.waitForFunction(l => document.documentElement.lang === l, LANG);
      for (let n = 1; n <= NAUD(it); n++) await checkItemAfter(page, kind, it, n, NAUD(it));
      ok(`language switch ${LANG} → ${other} → ${LANG} keeps the item and all ${NAUD(it) + 1} answers`);
    }
    if (extras && k === Math.min(5, s.nItems)) {   // 5th item, or the last one in a small Part
      // reload mid-item → resume with both answers and ③ open
      await takeBeacons(page);
      await page.reload();
      // since site gc-v7.0 a reload of an unfinished session first asks 「하던 검증이 있습니다」 (GC restart, every set):
      // the line counts the confirmed judgments (the k − 1 before this one), never the name → 「이어서 하기」 resumes
      await passResumeAsk(page, kind, { done: k - 1, total: s.nItems, where: T('gc.resume.at.item', { n: k }) });
      await page.waitForSelector('.gc-title');
      const r = await R.S();
      let open = true;
      for (let n = 1; n <= NAUD(it); n++) open = open && !!(await page.$(`#gcStep${n + 2}`)) && !!(await page.$(`#gcQ${n + 1} [data-q${n + 1}][aria-pressed="true"]`));
      if (r.resumes < 1 || r.itemId !== it.id || !open) fail(`[${kind}] resume failed (${r.resumes}, ${r.itemId}, audits open ${open})`);
      else ok(`reload resumes on the same item with all answers and ${NAUD(it) > 1 ? '③ + ④' : '③'} open`);
    }
    await R.clickNext();
  }
  if (unitsSeen !== (s0.order || []).length) fail(`[${kind}] saw ${unitsSeen} unit intros for ${(s0.order || []).length} answers`);
  return s0;
}

// the answers to the audits in report order (identity) — e.aud is in screen order
const idAud = (it, e) => SRC(it).map((_, i) => e.aud[posOf(it, i + 1) - 1]);
// counts of the answers: by screen position (the page's own final/done stats) or byId = by audit identity (GC_Sessions)
function tally(expected, byId = false) {
  const x = Object.values(expected), a = Object.keys(expected).map(id => byId ? idAud(ITEM[id], expected[id]) : expected[id].aud);
  const two = a.filter(l => l.length > 1);
  return { rA: x.filter(e => e.r_agree).length, rD: x.filter(e => !e.r_agree).length, aA: a.filter(l => l[0].agree).length, aD: a.filter(l => !l[0].agree).length,
    a2A: two.filter(l => l[1].agree).length, a2D: two.filter(l => !l[1].agree).length };
}
const statsText = (c) => `${c.rA} · ${c.rD}|${c.aA} · ${c.aD}` + (MULTI ? `|${c.a2A} · ${c.a2D}` : '');

async function finalAndSubmit(page, R, kind, sessionNo, expected, extras) {
  await page.waitForSelector('#submitBtn');
  await R.checkLayout('final');
  const stats = await page.$$eval('.stat-row .stat b', els => els.map(e => e.textContent.trim()));
  const c = tally(expected);
  if (stats.join('|') !== statsText(c)) fail(`[${kind}] final stats ${stats.join('|')} ≠ ${statsText(c)}`);
  const rows = await page.$$eval('.gc-recap-row .gc-r-res', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  const names = [1].concat(MULTI ? [2] : []).map(auditNameText);
  if (rows.length !== Object.keys(expected).length || rows.some(t => t.indexOf(T('gc.recap.r')) < 0 || names.some(nm => t.indexOf(nm) < 0))) fail(`[${kind}] recap rows: ${rows.slice(0, 2).join(' | ')}`);
  if (extras) {
    await R.snap(`s${sessionNo}_final`, true);
    // submit without the required end items → stays
    await sleep(500);
    await page.click('#submitBtn');
    await sleep(150);
    if ((await R.S()).screen !== 'final') fail(`[${kind}] submitted without end items`);
    // fix one judgment from the summary list (질문 2) → back to the summary
    await page.click('.gc-recap [data-edit] >> nth=1');
    await page.waitForSelector('.gc-title');
    const s = await R.S();
    if (!s.review || (await page.$('[data-act="back"]'))) fail(`[${kind}] review mode not shown`);
    if (!(await page.$('#gcStep3'))) fail(`[${kind}] ③ not open when fixing an answered judgment`);
    const it = ITEM[s.itemId];
    const was = expected[it.id];
    const e3 = { r: was.e.r, a: [was.a_agree ? { reasons: [auditReasons(it)[0].id], other: '' } : true].concat(was.e.a.slice(1)) };
    await answerQ2(page, e3.a[0]);
    expected[it.id] = expectOf(it, e3);
    await checkConflict(page, kind, it, expected[it.id]);
    await R.clickNext();
    await page.waitForSelector('#submitBtn');
    ok('fixed a judgment (질문 2) from the final summary');
  }
  await page.click('.seg[data-field="info_sufficient"] button >> nth=3');
  await page.click('.seg[data-field="hitl_acceptable"] button >> nth=' + (sessionNo % 2 ? 4 : 2));
  await page.fill('#overallComment', `E2E 전체 의견 ${kind} ${sessionNo}`);
  await sleep(500);
  await page.click('#submitBtn');
  await page.waitForSelector('.status-line');
  await page.waitForFunction((tm) => document.querySelector('.status-line.ok, .status-line.fail') ||
    ((document.querySelector('.status-line') || {}).textContent || '').indexOf(tm) >= 0, T('gc.done.testMode').slice(0, 12), { timeout: 40000 }).catch(() => {});
  await R.checkLayout('done');
  const st = await R.S();
  const status = await page.$eval('.status-line', e => e.className.replace('status-line', '').trim());
  const done = await page.$$eval('.stat-row .stat b', els => els.map(e => e.textContent.trim()));
  const c2 = tally(expected), n = Object.keys(expected).length;
  if (done.slice(0, MULTI ? 4 : 3).join('|') !== `${n} / ${n}|` + statsText(c2)) fail(`[${kind}] done stats ${done.join('|')} ≠ ${n} / ${n}|${statsText(c2)}`);
  if (extras) await R.snap(`s${sessionNo}_done`);
  return { st, status };
}

async function runFlow(browser, kind, firstPart, urlPart, apat) {
  console.log(`\n=== ${kind}: Part ${firstPart}${PARTS.length > 1 ? ' → continuation' : ''} ===`);
  const { ctx, page } = await newPage(browser, kind);
  const R = makeRunner(page, kind);
  const sessions = [];
  const expected1 = {};
  await intro(page, R, kind, firstPart, urlPart, apat);
  const s1 = await syncPat(R, kind, TEST ? apat : undefined);   // live sessions: the server's balanced pattern
  ok(`session 1 Part ${s1.part}, order ${s1.order.join(' > ')}, seq ${s1.seq_index} (${s1.seq_source})` +
    (ORDERED ? `, audit pattern ${s1.audit_pattern} (${s1.audit_pattern_source}): ${Object.values(GC_DATA.units).reduce((a, u) => a.concat(u.items), []).filter(it => s1.order.indexOf(it.unit) >= 0 && FLIP(it)).length} judgments show audit 2 first` : ''));
  if (s1.is_test !== (TEST || NO_ENDPOINT)) fail(`[${kind}] is_test = ${s1.is_test}`);
  await runItems(page, R, kind, 1, expected1, true);
  const d1 = await finalAndSubmit(page, R, kind, 1, expected1, true);
  sessions.push({ ...d1.st, expected: expected1, status: d1.status, part: firstPart, reloaded: true });
  if (kind !== 'desktop' && (await page.$('#dlBtn'))) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#dlBtn')]);
    const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    if (j.judgments.length !== partItems(firstPart)) fail(`[${kind}] JSON backup has ${j.judgments.length} judgments`);
    else ok('JSON backup downloads with all judgments');
  }

  const other = PARTS.map(p => p.id).find(p => p !== firstPart);
  if (!other) {
    const offered = await page.$$eval('[data-next-part]', bs => bs.map(b => b.getAttribute('data-next-part')));
    if (offered.length) fail(`[${kind}] one-Part set: continuation offered [${offered}]`);
    else ok('one-Part set: no continuation offered on the done screen');
  } else {
    // continuation into the other Part
    await page.click(`[data-next-part="${other}"]`);
    await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
    await page.waitForSelector('#evaluatorCard');
    if (await page.$('#evConsent')) fail(`[${kind}] continuation asks for consent again`);
    if (await page.$('#evName')) fail(`[${kind}] continuation asks for the profile again`);
    if ((await page.$eval(`[data-part="${firstPart}"]`, b => b.disabled)) !== true) fail(`[${kind}] finished Part still selectable`);
    if ((await page.$eval(`[data-part="${other}"]`, b => b.getAttribute('aria-pressed'))) !== 'true') fail(`[${kind}] other Part not preselected`);
    await R.checkLayout('continuation intro');
    await R.snap('continuation_intro');
    await page.click('#startBtn');
    await page.waitForFunction(() => window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval', null, { timeout: 20000 });
    const s2 = await syncPat(R, kind, TEST ? apat : undefined);
    if (s2.session_ordinal !== 2) fail(`[${kind}] session_ordinal ${s2.session_ordinal}`);
    if (s2.linked !== s1.session_id) fail(`[${kind}] linked_session_id ${s2.linked} ≠ ${s1.session_id}`);
    if (s2.evaluator_id !== s1.evaluator_id) fail(`[${kind}] evaluator_id changed in continuation`);
    if (!s2.consent.inherited) fail(`[${kind}] consent not marked inherited`);
    if (s2.part !== other) fail(`[${kind}] continuation part ${s2.part}`);
    ok(`session 2 Part ${s2.part}, ordinal 2, linked to session 1, same evaluator_id`);
    const expected2 = {};
    await runItems(page, R, kind, 2, expected2, false);
    const d2 = await finalAndSubmit(page, R, kind, 2, expected2, false);
    sessions.push({ ...d2.st, expected: expected2, status: d2.status, part: other });
    const left = PARTS.map(p => p.id).filter(p => p !== firstPart && p !== other);
    const offered = await page.$$eval('[data-next-part]', bs => bs.map(b => b.getAttribute('data-next-part')));
    if (offered.sort().join(',') !== left.sort().join(',')) fail(`[${kind}] continuation offered [${offered}] after Parts ${firstPart}+${other} (expected [${left}])`);
  }
  for (const s of sessions) {
    const n = Object.keys(s.expected).length, want = partItems(s.part);
    if (n !== want) fail(`[${kind}] Part ${s.part}: ${n} judgments entered, expected ${want}`);
    Object.keys(s.expected).forEach(id => {
      const j = s.judgments[id], e = s.expected[id];
      if (!j || j.r_agree !== e.r_agree || j.a_agree !== e.a_agree || (e.aud.length > 1 && j.a2_agree !== e.aud[1].agree))
        fail(`[${kind}] state ${id}: answers ${j && [j.r_agree, j.a_agree, j.a2_agree]} ≠ ${[e.r_agree, e.a_agree].concat(e.aud.slice(1).map(a => a.agree))}`);
      if (j && !(j.active_ms > 0)) fail(`[${kind}] state ${id}: no active time`);
    });
    console.log(`  · Part ${s.part}: ${n} judgments, send status "${s.status}", outbox ${s.outbox}, net ${s.net.status}${s.net.last_error ? ' (' + s.net.last_error + ')' : ''}`);
  }
  await ctx.close();
  return sessions;
}

// continuation drafts: one under the old key gc:draft:v1 (one-question instrument) → ignored (fresh intro, nothing taken over);
// one of an archived set (no set_id = set v1) → never continued on a real link since site gc-v7.0 (decision D6: the active set's
// start screen, prefilled, 「가이드라인 부합도 검증 방식이 바뀌었습니다 …」, the draft removed); one of the active set without `missing`
// (fields with t2d_volume, as an older page saved it) → ai_freq is asked and the next Part starts linked (only when the active set
// has two Parts or more)
async function draftProbe(browser) {
  console.log('\n=== continuation drafts ===');
  const kind = 'iPhone 13';
  const { ctx, page } = await newPage(browser, kind);
  // nothing is sent from this probe (ENDPOINT emptied), so the backend / summary checks below stay about the sessions of runSession
  await ctx.route('**/gc/gc-config.js*', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/ENDPOINT:\s*'[^']*'/, "ENDPOINT: ''");
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/javascript; charset=utf-8' } });
  });
  const q = new URLSearchParams({ src: 'e2e-layout', test: '1', lang: LANG });
  await page.goto(`${BASE}/gc/?reset=1&${q}`);
  await page.waitForSelector('#eligCard');
  const two = PARTS.length >= 2;
  const draft = {
    eligible: 'yes', name: 'E2E 이전 초안', fields: { board_years: '10–19년', setting: '상급종합병원', t2d_volume: '월 100–299명' },
    part: two ? PARTS[1].id : PARTS[0].id, consent: true, consent_at: new Date().toISOString(), consent_inherited: true,
    linked: '11111111-2222-4333-8444-555555555555', done_parts: two ? [PARTS[0].id] : [], evaluator_id: 'e2e-v1-draft', prev_patients: [], pending: [],
    introBucket: { active_ms: 0, idle_ms: 0, hidden_ms: 0, wall_ms: 0 }
  };
  const clean = () => page.evaluate(() => ['gc:state:v2', 'gc:draft:v2', 'gc:draft:v1', 'gc:restart:v2'].forEach(k => localStorage.removeItem(k)));
  // old key: ignored
  await clean();
  await page.evaluate(d => localStorage.setItem('gc:draft:v1', JSON.stringify(d)), draft);
  await page.goto(`${BASE}/gc/?${q}`);
  await page.waitForSelector('#eligCard, #evaluatorCard');
  const old = await page.evaluate(() => ({ cont: !document.getElementById('eligCard') || !!document.querySelector('#main .notice.info, main .notice.info'),
    kept: localStorage.getItem('gc:draft:v1') !== null }));
  if (old.cont) fail('[draft] a gc:draft:v1 draft (one-question instrument) was taken over');
  else if (!old.kept) fail('[draft] the old gc:draft:v1 draft was deleted (it must stay untouched)');
  else ok('old gc:draft:v1 draft ignored (and left untouched)');
  // a draft of an archived set (no set_id = v1) on a real link (D6)
  if (ACTIVE_SET !== 'v1') {
    await clean();
    await page.evaluate(d => localStorage.setItem('gc:draft:v2', JSON.stringify(d)), { ...draft, part: 'B', done_parts: ['A'] });
    await page.goto(`${BASE}/gc/?${q}`);
    await page.waitForSelector('#eligCard, #evaluatorCard');
    const d6 = await page.evaluate(() => ({
      elig: !!document.getElementById('eligCard'), notices: Array.from(document.querySelectorAll('.notice.info')).map(e => e.textContent.trim()),
      draft: localStorage.getItem('gc:draft:v2'), data: (window.GC_DATA || {}).set_id
    }));
    if (!d6.elig || d6.draft !== null || d6.data !== ACTIVE_SET || !d6.notices.some(n => n.indexOf(T('gc.intro.changed')) === 0))
      fail(`[draft] a set v1 continuation draft on a real link (D6): ${JSON.stringify(d6)}`);
    else {
      await page.click('[data-elig="yes"]');
      const name = await page.waitForSelector('#evName', { timeout: 5000 }).then(() => page.inputValue('#evName'), () => null);
      if (name !== draft.name) fail(`[draft] D6 start screen not prefilled with the name: ${JSON.stringify(name)}`);
      else ok(`set v1 continuation draft (D6): the active set ${ACTIVE_SET}'s start screen, prefilled, 「검증 방식이 바뀌었습니다」, draft removed`);
    }
  }
  // a draft of the active set without `missing`
  if (!two) { ok(`(the active set ${ACTIVE_SET} has one Part — no continuation draft to check)`); await ctx.close(); return; }
  await clean();
  await page.evaluate(d => localStorage.setItem('gc:draft:v2', JSON.stringify(d)), ACTIVE_SET === 'v1' ? draft : { ...draft, set_id: ACTIVE_SET });
  await page.goto(`${BASE}/gc/?${q}`);
  await page.waitForSelector('#evaluatorCard');
  const info = await page.evaluate(() => ({
    ask: Array.from(document.querySelectorAll('#evaluatorCard [data-field]')).map(e => e.getAttribute('data-field')),
    notice: (document.querySelector('.notice.info') || {}).textContent || ''
  }));
  if (info.ask.join(',') !== 'ai_freq') fail(`[draft] continuation asks [${info.ask}] (expected ai_freq)`);
  if (info.notice.indexOf(CT(PF.ai_freq, 'short')) < 0) fail(`[draft] notice does not name the new question: "${info.notice}"`);
  await page.click('.seg[data-field="ai_freq"] button >> nth=4');
  await page.click('#startBtn');
  const started = await page.waitForFunction(() => window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval', null, { timeout: 20000 }).then(() => true, () => false);
  if (!started) fail('[draft] session did not start after answering ai_freq');
  else {
    const st = await page.evaluate(() => { const s = window.__GC_APP__.state(); return { f: s.evaluator.fields, c: s.evaluator.codes, l: s.linked_session_id, p: s.part, set: s.set_id, data: (window.GC_DATA || {}).set_id }; });
    if (st.set !== ACTIVE_SET || st.data !== ACTIVE_SET) fail(`[draft] continuation not on the active set ${ACTIVE_SET}: state ${st.set}, data ${st.data}`);
    if (st.f.ai_freq !== PF_AI_LAST || st.c.ai_freq !== 5 || 't2d_volume' in st.f || st.l !== draft.linked || st.p !== draft.part) fail(`[draft] session evaluator ${JSON.stringify(st)}`);
    else ok(`draft without "missing": ai_freq asked, set ${ACTIVE_SET} Part ${draft.part} starts linked with {${Object.keys(st.f).join(', ')}}`);
    // the first item works with the questions
    await sleep(520);
    await page.click('[data-act="next"]');
    await page.waitForSelector('#gcQ1');
    await page.click('#gcQ1 [data-q1="1"]');
    if (!(await page.waitForSelector('#gcQ2', { timeout: 3000 }).then(() => true, () => false))) fail('[draft] first item: ③ / 질문 2 did not open');
    else ok(`set ${ACTIVE_SET} item: 질문 1 → ③ + 질문 2 open`);
  }
  await ctx.close();
}

// short layout probes on other form factors (no horizontal scroll on intro, unit intro, item with both questions open).
// allItems: also walk every item of the Part (both questions 동의) and check the structure and the width on each.
async function layoutProbe(browser, kind, part = PARTS[0].id, allItems = false) {
  const { ctx, page } = await newPage(browser, kind);
  const R = makeRunner(page, kind);
  const q = new URLSearchParams({ reset: '1', src: 'e2e-layout', test: '1', lang: LANG });
  await page.goto(`${BASE}/gc/?${q}`);
  await page.waitForSelector('#eligCard');
  await page.click('[data-elig="yes"]');
  await page.fill('#evName', 'E2E 레이아웃');
  for (const f of GC_CONFIG.PROFILE_FIELDS.map(x => x.id)) await page.click(`.seg[data-field="${f}"] button >> nth=0`);
  await page.click(`[data-part="${part}"]`);
  await page.check('#evConsent');
  await R.checkLayout('intro');
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval', null, { timeout: 20000 });
  await syncPat(R, kind);
  await page.waitForSelector('.gc-combo');
  await R.checkLayout('unit');
  await R.clickNext();
  await page.waitForSelector('.gc-title');
  await page.click('.gc-answer details.gc-more > summary');
  // the widest state: 질문 1 비동의 with every reason incl. 기타, 질문 2 비동의 with 기타
  const it0 = ITEM[(await R.S()).itemId];
  await page.click('#gcQ1 [data-q1="0"]');
  await page.click(`#gcQ1 [data-q1v="${q1Alts(it0)[2]}"]`);
  for (const r of raterReasons(it0)) await page.click(`#gcQ1 [data-q1r="${r.id}"]`);
  await page.fill('#gcQ1o', 'E2E 레이아웃 기타 — 긴 내용이 칸을 넘지 않는지 확인합니다');
  for (let n = 1; n <= NAUD(it0); n++) {   // every audit question 비동의 + 기타
    const q = n + 1;
    await page.waitForSelector(`#gcQ${q}`);
    await page.click(`#gcQ${q} [data-q${q}="0"]`);
    await page.click(`#gcQ${q} [data-q${q}r="other"]`);
    await page.fill(`#gcQ${q}o`, 'E2E 레이아웃');
  }
  await R.checkLayout('item, all questions 비동의');
  // [다음] stays reachable on screen (unless the dock follows the content, as on landscape phones)
  const box = await page.$eval('[data-act="next"]', b => {
    const r = b.getBoundingClientRect();
    return { b: r.bottom, h: window.innerHeight, pos: getComputedStyle(document.getElementById('dock')).position };
  });
  if (box.b > box.h + 1 && box.pos !== 'static') fail(`[${kind}] [다음] below the viewport`);
  // a question scrolled into view is not hidden behind the fixed dock
  const hidden = await page.evaluate(() => {
    const el = document.querySelector('#gcQ2 [data-q2="1"]');
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect(), dock = document.getElementById('dock'), dr = dock.getBoundingClientRect();
    return getComputedStyle(dock).position === 'fixed' && r.bottom > dr.top + 1;
  });
  if (hidden) fail(`[${kind}] 질문 2 buttons behind the fixed dock`);
  await R.snap(`probe_${part}_item`, true);
  if (allItems) {
    await page.click('#gcQ1 [data-q1="1"]');
    for (let a = 1; a <= NAUD(it0); a++) await page.click(`#gcQ${a + 1} [data-q${a + 1}="1"]`);
    let n = 0;
    for (;;) {
      await R.clickNext();
      const s = await R.S();
      if (s.screen !== 'eval') break;
      if (s.i < 0) { await R.checkLayout(`unit ${s.u + 1}`); continue; }
      await page.waitForSelector('.gc-title');
      await page.click('.gc-answer details.gc-more > summary');
      const it = ITEM[s.itemId];
      await checkItemBefore(page, kind, it);
      await page.click('#gcQ1 [data-q1="1"]');
      for (let a = 1; a <= NAUD(it); a++) {
        await page.waitForSelector(`#gcQ${a + 1}`);
        await checkItemAfter(page, kind, it, a);
        await R.checkLayout(`item ${s.k} (${s.itemId}) audit ${a}`);
        await page.click(`#gcQ${a + 1} [data-q${a + 1}="1"]`);
      }
      n++;
    }
    ok(`${kind}: Part ${part} — all ${n + 1} items: structure, ③ after 질문 1${MULTI ? ', ④ after 질문 2' : ''}, no horizontal scroll`);
  }
  ok(`${kind}: layout ok`);
  await ctx.close();
}

// Phase 1 item (combo 0): the current data has none, so one is injected into GC_DATA in the browser only
// (ENDPOINT emptied for this page: nothing is sent). Checks the story, the Phase 1 answer and its expander.
async function phase1Probe(browser, kind) {
  const ctx = await browser.newContext({ ...devices[kind], locale: 'ko-KR' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('t2d:lang', l); } catch (_) {} }, LANG);
  const CASES = loadWindowScript('data/sets/' + ACTIVE_SET + '/cases.js').T2D_DATA;
  const unit = PARTS[0].sequences[0][0];
  const p1 = (CASES.outputs[unit].phase_1 || {})['1.1'] || {};
  const tpl = GC_DATA.units[unit].items.find(it => it.audit.mark === 'major') || GC_DATA.units[unit].items[0];
  const quote = String(p1.answer || '').slice(0, 24);
  const item = JSON.parse(JSON.stringify(tpl));
  Object.assign(item, { id: unit + '|P1|Q1.1-99', combo: 0, question: '1.1', question_text: '', element: 'Q1.1-99', target_key: unit + '|P1' });
  item.rater.quotes = quote ? [quote] : [];
  await ctx.route('**/gc/gc-config.js*', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/ENDPOINT:\s*'[^']*'/, "ENDPOINT: ''");
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/javascript; charset=utf-8' } });
  });
  await ctx.route('**/gc/data/**gc_items.js*', async (route) => {
    const res = await route.fetch();
    const body = (await res.text()) + `\n;window.GC_DATA.units[${JSON.stringify(unit)}].items.unshift(${JSON.stringify(item)});\n`;
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/javascript; charset=utf-8' } });
  });
  const page = await ctx.newPage();
  const tag = `${kind} Phase 1`;
  page.on('pageerror', e => fail(`[${tag}] pageerror: ${e.message}`));
  const R = makeRunner(page, tag);
  await page.goto(`${BASE}/gc/?reset=1&test=1&src=e2e-p1`);
  await page.waitForSelector('#eligCard');
  await page.click('[data-elig="yes"]');
  await page.fill('#evName', 'E2E Phase 1');
  for (const f of GC_CONFIG.PROFILE_FIELDS.map(x => x.id)) await page.click(`.seg[data-field="${f}"] button >> nth=0`);
  await page.click(`[data-part="${PARTS[0].id}"]`);
  await page.check('#evConsent');
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval', null, { timeout: 20000 });
  await syncPat(R, tag);
  const found = await page.evaluate((id) => {
    const s = window.__GC_APP__.state(), steps = window.__GC_APP__.steps();
    const idx = steps.findIndex(st => st.i >= 0 && window.GC_DATA.units[s.order[st.u]].items[st.i].id === id);
    if (idx >= 0) s.stepIdx = idx;
    return idx >= 0;
  }, item.id);
  if (!found) { fail(`[${tag}] injected item not in the session`); await ctx.close(); return; }
  await sleep(1600);
  await page.reload();
  await passResumeAsk(page, tag);
  await page.waitForSelector('.gc-title');
  if ((await R.S()).itemId !== item.id) { fail(`[${tag}] did not open the injected item`); await ctx.close(); return; }
  await checkItemBefore(page, tag, item);
  const p = await page.evaluate(() => ({
    sub: (document.querySelector('#gcStep1 .gc-step-sub') || {}).textContent || '',
    chips: !!document.querySelector('#gcStep1 .cc-drugs'),
    hl: document.querySelectorAll('#gcStep1 .gc-ans-body mark.gc-hl.r').length,
    summary: (document.querySelector('.gc-answer details.gc-more > summary') || {}).textContent || ''
  }));
  if (p.sub.indexOf(T('gc.ans.where', { loc: 'Phase 1', q: '1.1', label: '' }).trim()) !== 0) fail(`[${tag}] ① sub "${p.sub}"`);
  if (p.chips) fail(`[${tag}] drug chips shown for a Phase 1 item`);
  if (quote && !p.hl) fail(`[${tag}] AI 채점 quote not highlighted in the Phase 1 answer`);
  if (p.summary.indexOf(T('gc.ans.moreP1')) < 0) fail(`[${tag}] expander "${p.summary}"`);
  await page.click('.gc-answer details.gc-more > summary');
  const rows = await page.$$eval('.gc-answer .gc-full-row', els => els.length);
  if (rows !== 2) fail(`[${tag}] Phase 1 full answer shows ${rows} rows`);
  await R.checkLayout('Phase 1 item');
  const e = { r: { v: q1Alts(item)[1], reasons: [raterReasons(item)[0].id], other: '' }, a: AUDS(item).map(() => true) };
  await decide(page, tag, item, e, {});
  const j = (await R.S()).judgments[item.id];
  if (!j || j.r_agree !== false || j.r_verdict !== e.r.v || j.a_agree !== true || !j.opened.full_answer) fail(`[${tag}] decision not recorded: ${JSON.stringify(j && { r: j.r_agree, v: j.r_verdict, a: j.a_agree, o: j.opened })}`);
  await R.snap('phase1_item', true);
  ok(`${tag}: story, Phase 1 answer + expander, all ${NAUD(item) + 1} questions recorded`);
  await ctx.close();
}

// every message sent to the GC web app: ui_lang = the UI language, set_id = the active set; values canonical (Korean labels + codes, verdict ids)
function checkPayloads(allSessions) {
  console.log('\n=== payloads (' + SENT.length + ' captured) ===');
  if (NO_ENDPOINT) { console.log('  (skipped: --noendpoint)'); return; }
  const ids = new Set(allSessions.map(s => s.session_id));
  const mine = SENT.filter(p => p.action === 'view' || ids.has(p.session_id));
  const acts = new Set(mine.map(p => p.action));
  ['view', 'gc_start', 'gc_judgment', 'gc_finish'].forEach(a => { if (!acts.has(a)) fail(`no ${a} payload captured`); });
  const badLang = mine.filter(p => p.ui_lang !== LANG);
  if (badLang.length) fail(`${badLang.length} payload(s) with ui_lang ≠ ${LANG}: ${badLang.slice(0, 3).map(p => p.action + ':' + p.ui_lang).join(', ')}`);
  const badSet = mine.filter(p => p.set_id !== ACTIVE_SET);
  if (badSet.length) fail(`${badSet.length} payload(s) with set_id ≠ ${ACTIVE_SET}`);
  const opts = (f) => GC_CONFIG.PROFILE_FIELDS.find(x => x.id === f).options;
  const sessOf = Object.fromEntries(allSessions.map(s => [s.session_id, s]));
  // stored values are by audit identity (audit_* = report audit 1, audit2_* = report audit 2); the screen positions follow the session's pattern
  const checkJ = (j, where, sid, final) => {
    const it = ITEM[j.item_id];
    if (!it) { fail(`${where}: unknown item ${j.item_id}`); return; }
    const ss = sessOf[sid] || {};
    PAT = ORDERED ? ss.audit_pattern : 0;
    const p1 = posOf(it, 1);
    if (['met', 'deducted', 'not_applicable'].indexOf(j.phys_verdict) < 0) fail(`${where} ${j.item_id}: phys_verdict ${j.phys_verdict}`);
    if (typeof j.rater_agree !== 'boolean' || typeof j.audit_agree !== 'boolean') fail(`${where} ${j.item_id}: rater_agree/audit_agree not boolean`);
    if (j.audit_kind !== auditKind(it, p1)) fail(`${where} ${j.item_id}: audit_kind ${j.audit_kind} ≠ ${auditKind(it, p1)}`);
    const rl = raterReasons(it), al = auditReasons(it, p1);
    if (JSON.stringify(j.rater_reasons_ko) !== JSON.stringify(labelsKo(rl, j.rater_reasons)) || j.rater_reasons.some(c => !rl.some(r => r.id === c))) fail(`${where} ${j.item_id}: rater reasons ${JSON.stringify([j.rater_reasons, j.rater_reasons_ko])} not canonical`);
    if (JSON.stringify(j.audit_reasons_ko) !== JSON.stringify(labelsKo(al, j.audit_reasons)) || j.audit_reasons.some(c => !al.some(r => r.id === c))) fail(`${where} ${j.item_id}: audit reasons ${JSON.stringify([j.audit_reasons, j.audit_reasons_ko])} not canonical`);
    if (j.rater_agree && (j.rater_reasons.length || j.phys_verdict !== it.rater.verdict)) fail(`${where} ${j.item_id}: 질문 1 동의 with reasons or another verdict`);
    if (j.agree !== (j.phys_verdict === it.final)) fail(`${where} ${j.item_id}: agree ${j.agree} ≠ (phys = final)`);
    if (j.comment !== '') fail(`${where} ${j.item_id}: free comment "${j.comment}" (the two-question screen has none)`);
    if (NAUD(it) > 1) {   // report audit 2 (set v4~; shown second, or first when the order is flipped), and the stratified-sample fields
      const p2 = posOf(it, 2), l2 = auditReasons(it, p2);
      if (j.n_audits !== 2 || typeof j.audit2_agree !== 'boolean' || j.audit2_kind !== auditKind(it, p2) || j.audit2_mark !== SRC(it)[1].mark ||
        j.ai_final2 !== srcFinal(it, 2) || j.agree2 !== (j.phys_verdict === srcFinal(it, 2))) fail(`${where} ${j.item_id}: audit-2 fields ${JSON.stringify([j.n_audits, j.audit2_agree, j.audit2_kind, j.audit2_mark, j.ai_final2, j.agree2])}`);
      if (j.audit_order !== auditOrder(it) || j.audit_pattern !== (ORDERED ? PAT : null))
        fail(`${where} ${j.item_id}: audit_order ${j.audit_order} / audit_pattern ${j.audit_pattern} ≠ ${auditOrder(it)} / ${ORDERED ? PAT : null}`);
      if (final) {   // the last copy: the answers by identity = the answers given on the screen at that audit's position
        const e = (ss.expected || {})[j.item_id];
        if (!e) fail(`${where} ${j.item_id}: no expected answers`);
        else {
          const [x1, x2] = idAud(it, e);
          if (j.audit_agree !== x1.agree || JSON.stringify(j.audit_reasons) !== JSON.stringify(x1.codes) || j.audit_other !== x1.other ||
            j.audit2_agree !== x2.agree || JSON.stringify(j.audit2_reasons) !== JSON.stringify(x2.codes) || j.audit2_other !== x2.other ||
            j.consistency_note !== x1.note || j.consistency_note2 !== x2.note)
            fail(`${where} ${j.item_id}: answers by audit identity ${JSON.stringify([j.audit_agree, j.audit_reasons, j.audit2_agree, j.audit2_reasons, j.consistency_note, j.consistency_note2])} ≠ ${JSON.stringify([x1.agree, x1.codes, x2.agree, x2.codes, x1.note, x2.note])} (order ${auditOrder(it)})`);
        }
      }
      if (JSON.stringify(j.audit2_reasons_ko) !== JSON.stringify(labelsKo(l2, j.audit2_reasons)) || j.audit2_reasons.some(c => !l2.some(r => r.id === c))) fail(`${where} ${j.item_id}: audit 2 reasons ${JSON.stringify([j.audit2_reasons, j.audit2_reasons_ko])} not canonical`);
      if (j.audit2_agree && j.audit2_reasons.length) fail(`${where} ${j.item_id}: 질문 3 동의 with reasons`);
    }
    if (it.stratum && (j.stratum !== it.stratum || j.stratum_N !== it.stratum_N || j.stratum_n !== it.stratum_n)) fail(`${where} ${j.item_id}: stratum ${JSON.stringify([j.stratum, j.stratum_N, j.stratum_n])}`);
  };
  mine.filter(p => p.action === 'gc_judgment').forEach(p => checkJ(p.judgment, 'gc_judgment', p.session_id, false));
  mine.filter(p => p.action === 'gc_start').forEach(p => { if ((p.audit_patterns === 2) !== ORDERED) fail(`gc_start audit_patterns ${p.audit_patterns} (set ${ORDERED ? 'with' : 'without'} an audit order)`); });
  mine.filter(p => p.action === 'gc_judgment' || p.action === 'gc_finish').forEach(p => {
    const ss = sessOf[p.session_id] || {};
    const want = ORDERED ? [ss.audit_pattern, ss.audit_pattern_source] : [undefined, undefined];
    if (p.audit_pattern !== want[0] || p.audit_pattern_source !== want[1]) fail(`${p.action}: audit_pattern ${p.audit_pattern} (${p.audit_pattern_source}) ≠ ${want[0]} (${want[1]})`);
  });
  mine.filter(p => p.action === 'gc_finish').forEach(p => {
    const f = p.evaluator.fields || {};
    Object.keys(f).forEach(k => { if (opts(k).indexOf(f[k]) < 0) fail(`gc_finish evaluator.${k} = ${f[k]} is not a canonical option`); });
    Object.keys(p.end_items || {}).forEach(k => {
      const it = GC_CONFIG.END_ITEMS.find(x => x.id === k), v = p.end_items[k];
      if (!it || it.options.indexOf(v.value) !== v.code - 1) fail(`gc_finish end_items.${k} = ${JSON.stringify(v)} not canonical`);
    });
    (p.judgments || []).forEach(j => checkJ(j, 'gc_finish', p.session_id, true));
  });
  if (!errors.some(e => /payload|canonical|phys_verdict|gc_judgment|gc_finish/.test(e))) ok(`${mine.length} payloads (${[...acts].sort().join(', ')}): ui_lang = ${LANG}, set_id = ${ACTIVE_SET}, canonical values + reason codes/labels`);
}

async function checkBackend(allSessions) {
  console.log('\n=== backend sheets ===');
  if (NO_ENDPOINT) { console.log('  (skipped: --noendpoint)'); return; }
  let sheets;
  try { sheets = await (await fetch(BASE + '/__sheets?app=gc')).json(); } catch (e) { fail('cannot read /__sheets?app=gc: ' + e.message); return; }
  if (!sheets.GC_Sessions || !sheets.GC_Judgments || !sheets.GC_Sessions.length) {
    if (!ALLOW_NO_BACKEND) { fail('GC_Sessions / GC_Judgments missing in the GC backend (/__sheets?app=gc) — backend checks could not run'); return; }
    console.log('  SKIP: GC_Sessions / GC_Judgments do not exist in this backend (--allow-no-backend).');
    notes.push('backend checks skipped (no GC sheets)');
    allSessions.forEach(s => { if (s.status !== 'fail' && s.status !== 'ok') fail(`unexpected send status ${s.status}`); });
    return;
  }
  if (sheets.Sessions || sheets.Responses || sheets.RawJSON) fail('CA sheets found in the GC spreadsheet');
  const table = (name) => {
    const rows = sheets[name] || [];
    const h = rows[0] || [];
    return rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
  };
  const S = table('GC_Sessions'), J = table('GC_Judgments'), V = table('Visits');
  let timingExact = 0;
  allSessions.forEach((s, n) => {
    const tag = `session ${n + 1} (Part ${s.part})`;
    PAT = ORDERED ? s.audit_pattern : 0;   // this session's screen positions; the sheets store by audit identity
    if (s.status !== 'ok') fail(`${tag}: done screen send status "${s.status}" (expected ok)`);
    const rows = S.filter(r => r.SessionId === s.session_id);
    if (rows.length !== 1) { fail(`${tag}: ${rows.length} GC_Sessions rows`); return; }
    const r = rows[0];
    const exp = s.expected, ids = Object.keys(exp);
    const nAgree = ids.filter(id => exp[id].phys === ITEM[id].final).length, c = tally(exp, true);
    const want = {
      Part: s.part, Status: 'completed', IsTest: !!(TEST), ItemsTotal: ids.length, ItemsDone: ids.length,
      AgreeN: nAgree, DisagreeN: ids.length - nAgree, RaterAgreeN: c.rA, RaterDisagreeN: c.rD, AuditAgreeN: c.aA, AuditDisagreeN: c.aD,
      SessionOrdinal: s.session_ordinal, InstrumentVersion: INSTRUMENT,
      LinkedSessionId: s.linked || '', EvaluatorId: s.evaluator_id, SeqSource: s.seq_source, SequenceIndex: s.seq_index,
      Src: 'e2e', ConsentInherited: !!s.consent.inherited, ConsentVersion: GC_CONFIG.CONSENT_VERSION,
      Eval_board_years: PF.board_years.options[2], Eval_board_years_code: 3,
      Eval_setting: PF.setting.options[0], Eval_setting_code: 1,
      Eval_ai_freq: PF.ai_freq.options[1], Eval_ai_freq_code: 2,
      End_info_sufficient: GC_CONFIG.END_ITEMS[0].options[3], End_info_sufficient_code: 4,
      End_hitl_acceptable: GC_CONFIG.END_ITEMS[1].options[s.session_ordinal === 1 ? 4 : 2], End_hitl_acceptable_code: s.session_ordinal === 1 ? 5 : 3,
      Resumes: s.resumes,
      AuditPattern: ORDERED ? s.audit_pattern : '', AuditPatternSource: ORDERED ? s.audit_pattern_source : ''
    };
    if (MULTI) Object.assign(want, { Audit2AgreeN: c.a2A, Audit2DisagreeN: c.a2D });
    Object.keys(want).forEach(k => { if (r[k] !== want[k]) fail(`${tag}: GC_Sessions.${k} = ${JSON.stringify(r[k])}, expected ${JSON.stringify(want[k])}`); });
    if (Object.keys(r).some(cn => /t2d_volume/.test(cn))) fail(`${tag}: GC_Sessions still has a t2d_volume column`);
    if (!/^GT?\d{3}$/.test(String(r.EvaluatorCode))) fail(`${tag}: EvaluatorCode ${r.EvaluatorCode}`);
    if (s.reloaded && !(Number(r.FurthestUnit) >= 1 && Number(r.FurthestItem) >= 1)) fail(`${tag}: FurthestUnit/FurthestItem not recorded (${r.FurthestUnit}/${r.FurthestItem})`);
    if (!String(r.OverallComment).startsWith('E2E 전체 의견')) fail(`${tag}: OverallComment ${r.OverallComment}`);
    if (!(Number(r.TotalActiveMin) >= 0) || r.FinishedAt === '') fail(`${tag}: session timing missing`);
    const jr = J.filter(x => x.SessionId === s.session_id);
    if (jr.length !== ids.length) fail(`${tag}: ${jr.length} GC_Judgments rows, expected ${ids.length}`);
    jr.forEach(x => {
      const e = exp[x.ItemId], it = ITEM[x.ItemId];
      if (!e || !it) { fail(`${tag}: unexpected judgment row ${x.ItemId}`); return; }
      const p1 = posOf(it, 1), a1 = e.aud[p1 - 1];   // report audit 1 = the screen's audit at position p1
      const rl = raterReasons(it), al = auditReasons(it, p1);
      const cj = (s.judgments || {})[x.ItemId] || {}, pre = cj[PRE_KEY(p1)] || {};
      const w = {
        Agree: e.phys === it.final, PhysVerdict: e.phys, PhysVerdict_code: GC_CONFIG.VERDICTS.findIndex(v => v.id === e.phys) + 1,
        Comment: '', AIFinal: it.final, RaterVerdict: it.rater.verdict, AuditMark: SRC(it)[0].mark,
        TargetKey: it.target_key, Part: s.part, SessionOrdinal: s.session_ordinal, IsTest: !!TEST,
        AgreeWithAIFinal: e.phys === it.final, AgreeWithRater: e.phys === it.rater.verdict,
        RaterAgree: e.r_agree, RaterReasonCodes: e.r_codes.join(';'), RaterReasons: labelsKo(rl, e.r_codes).join('; '), RaterOther: e.r_other,
        AuditKind: auditKind(it, p1), AuditAgree: a1.agree, AuditReasonCodes: a1.codes.join(';'), AuditReasons: labelsKo(al, a1.codes).join('; '),
        AuditOther: a1.other, ConsistencyNote: a1.note, PreAuditRaterAgree: pre.r_agree, PreAuditPhysVerdict: pre.phys_verdict,
        ClientMismatch: ''
      };
      const sec = ms => Math.round(Math.round(ms) / 100) / 10;
      cj.item_ms = (cj.active_ms || 0) + (cj.idle_ms || 0);
      w.Changes = cj.changes;
      w.OpenedCriterion = !!(cj.opened || {}).criterion; w.OpenedFullAnswer = !!(cj.opened || {}).full_answer;
      w.OpenedBasis = !!(cj.opened || {}).basis; w.OpenedPatient = !!(cj.opened || {}).patient;
      w.AuditRevealSec = sec(cj[REVEAL_KEY(p1)]); w.AuditTTFDSec = sec(cj[ATTFD_KEY(p1)]);
      if (NAUD(it) > 1) {   // audit 2 · 질문 3, guideline source opened, stratified sample (set v4~)
        const p2 = posOf(it, 2), a2 = e.aud[p2 - 1], l2 = auditReasons(it, p2), pre2 = cj[PRE_KEY(p2)] || {}, m2 = SRC(it)[1];
        Object.assign(w, {
          NAudits: 2, Audit2Mark: m2.mark, Audit2Category: m2.category || '', Audit2Corrected: m2.corrected || '', AIFinal2: srcFinal(it, 2),
          Audit2Kind: auditKind(it, p2), Audit2Agree: a2.agree, Audit2ReasonCodes: a2.codes.join(';'), Audit2Reasons: labelsKo(l2, a2.codes).join('; '),
          Audit2Other: a2.other, AgreeWithAIFinal2: e.phys === srcFinal(it, 2), ConsistencyNote2: a2.note,
          // the answers when the other audit opened: PreAudit2AuditAgree only if audit 1 came first, PreAuditAudit2Agree only if audit 2 came first
          PreAudit2RaterAgree: pre2.r_agree, PreAudit2PhysVerdict: pre2.phys_verdict, PreAudit2AuditAgree: p2 === 2 ? pre2.a_agree : '',
          PreAuditAudit2Agree: p1 === 2 ? pre.a_agree : '', AuditOrder: auditOrder(it),
          Audit2RevealSec: sec(cj[REVEAL_KEY(p2)]), Audit2TTFDSec: sec(cj[ATTFD_KEY(p2)]), OpenedSource: !!(cj.opened || {}).source
        });
      }
      if (it.stratum) Object.assign(w, { Stratum: it.stratum, StratumN: it.stratum_N, StratumSampled: it.stratum_n, SampleWeight: Math.round(it.stratum_N / it.stratum_n * 10000) / 10000 });
      Object.keys(w).forEach(k => { if (x[k] !== w[k]) fail(`${tag}: ${x.ItemId} ${k} = ${JSON.stringify(x[k])}, expected ${JSON.stringify(w[k])}`); });
      if (!(Number(x.ItemSec) > 0)) fail(`${tag}: ${x.ItemId} ItemSec ${x.ItemSec}`);
      if (x.TTFDSec === '' || x.TTFDSec == null) fail(`${tag}: ${x.ItemId} TTFDSec empty`);
      if (!(x.ItemSec <= sec(cj.item_ms) + 0.05 && x.ActiveSec <= sec(cj.active_ms) + 0.05 && x.ActiveSec <= x.ItemSec + 0.05 &&
        x.TTFDSec <= x.ItemSec + 0.05 && x.AuditRevealSec <= x.ItemSec + 0.05)) fail(`${tag}: ${x.ItemId} timing ${x.ItemSec}/${x.ActiveSec}/${x.TTFDSec}/${x.AuditRevealSec} vs client ${sec(cj.item_ms)}/${sec(cj.active_ms)}/${sec(cj.ttfd_ms)}`);
      if (x.TTFDSec !== sec(cj.ttfd_ms)) fail(`${tag}: ${x.ItemId} TTFDSec ${x.TTFDSec} ≠ client ${sec(cj.ttfd_ms)}`);
      if (x.ItemSec === sec(cj.item_ms)) timingExact++;
    });
    if (ORDERED) {   // the balanced design reaches the sheet: half the Part's judgments show report audit 2 first, in either pattern
      const n21 = jr.filter(x => x.AuditOrder === '2-1').length;
      if (n21 * 2 !== jr.length) fail(`${tag}: ${n21} of ${jr.length} judgments with AuditOrder 2-1 (pattern ${s.audit_pattern}; expected half)`);
    }
    if (!errors.some(er => er.startsWith(tag))) ok(`${tag}: GC_Sessions row + ${jr.length} GC_Judgments rows match (${MULTI ? 'all three questions' : 'both questions'}, reasons, 기타, pre-audit answer${MULTI ? 's' : ''}, note${MULTI ? 's, strata' : ''}${ORDERED ? ', by audit identity in pattern ' + s.audit_pattern : ''})`);
  });
  const nJ = J.filter(x => allSessions.some(s => s.session_id === x.SessionId)).length;
  ok(`timing columns consistent; ItemSec equal to the client total for ${timingExact}/${nJ} judgments (the rest were revisited after the last change)`);
  const formula = J.filter(x => /^=SUM\(A1\)/.test(String(x.AuditOther)));
  if (allSessions.some(s => Object.values(s.expected).some(e => /^=SUM/.test(e.a_other))) && !formula.length) fail('formula-like 기타 text not stored verbatim');
  const opened = J.filter(x => allSessions.some(s => s.session_id === x.SessionId) && (x.OpenedCriterion === true || x.OpenedFullAnswer === true || x.OpenedBasis === true)).length;
  if (!opened) fail('no Opened* flags stored'); else ok(`Opened* flags stored (${opened} rows)`);
  const visits = V.filter(v => v.Src === 'e2e' && /gc/i.test(String(v.AppVersion)));
  if (!visits.length) fail('no Visits row for the GC intro (view beacon)'); else ok(`view beacon stored (${visits.length} Visits rows)`);
  await checkSummary(J, S, V);
}

/**
 * buildGcSummary on the GC backend (/__gcsummary), then an independent re-derivation of GC_Adjudication and
 * GC_Concordance from GC_Judgments + gc_items.js with the contract rules (docs/GC_CONTRACT.md), plus spot checks of GC_Summary.
 */
function allItemsHaveStrata() { return Object.values(GC_DATA.units).every(u => u.items.every(it => !!it.stratum)); }
async function checkSummary(J, S, V) {
  console.log('\n=== GC summary (buildGcSummary' + (TEST ? 'IncludingTests' : '') + ') ===');
  let out;
  try { out = await (await fetch(BASE + '/__gcsummary' + (TEST ? '?tests=1' : ''))).json(); } catch (e) { fail('cannot run /__gcsummary: ' + e.message); return; }
  if (out.error) { fail('buildGcSummary threw: ' + out.error); return; }
  const tab = (rows) => rows.slice(1).map(r => Object.fromEntries(rows[0].map((k, i) => [k, r[i]])));
  const ADJ = tab(out.GC_Adjudication), CONC = tab(out.GC_Concordance), SUM = out.GC_Summary;
  const allItems = Object.values(GC_DATA.units).reduce((a, u) => a.concat(u.items), []);
  if (ADJ.length !== allItems.length) fail(`GC_Adjudication has ${ADJ.length} rows, expected ${allItems.length}`);
  // votes: counted rows (test rows only in test mode), one per EvaluatorCode per item, latest AnsweredAt wins
  const pool = J.filter(x => TEST || x.IsTest !== true).filter(x => ['met', 'deducted', 'not_applicable'].indexOf(x.PhysVerdict) >= 0);
  const votes = {};
  pool.forEach(x => {
    const v = votes[x.ItemId] = votes[x.ItemId] || {};
    const prev = v[x.EvaluatorCode];
    if (!prev || Date.parse(x.AnsweredAt) >= Date.parse(prev.AnsweredAt)) v[x.EvaluatorCode] = x;
  });
  const adjExp = {};
  let nVotes = 0, nAgreeFinal = 0, nAgreeRater = 0;
  allItems.forEach(it => {
    const vs = Object.values(votes[it.id] || {}).map(x => x.PhysVerdict);
    nVotes += vs.length; nAgreeFinal += vs.filter(v => v === it.final).length; nAgreeRater += vs.filter(v => v === it.rater.verdict).length;
    const cnt = { met: 0, deducted: 0, not_applicable: 0 };
    vs.forEach(v => { cnt[v]++; });
    const n = vs.length;
    const best = ['met', 'deducted', 'not_applicable'].reduce((b, k) => (cnt[k] > cnt[b] ? k : b), 'met');
    let adj = it.final, status = '대기';
    if (n && cnt[best] * 2 > n) { adj = best; status = n === 1 ? '잠정(1인)' : (cnt[best] === n ? '확정(만장일치)' : '확정(다수결)'); }
    else if (n) status = '추가 검토 필요';
    adjExp[it.id] = { n, adj, status, cnt };
    const row = ADJ.find(r => r.ItemId === it.id);
    if (!row) { fail(`GC_Adjudication: no row for ${it.id}`); return; }
    const got = [row.N, row.Met, row.Deducted, row.NotApplicable, row.Adjudicated, row.Status, row.AIFinal].join('|');
    const want = [n, cnt.met, cnt.deducted, cnt.not_applicable, adj, status, it.final].join('|');
    if (got !== want) fail(`GC_Adjudication ${it.id}: ${got} ≠ expected ${want}`);
  });
  const statusN = {};
  Object.values(adjExp).forEach(e => { statusN[e.status] = (statusN[e.status] || 0) + 1; });
  ok(`GC_Adjudication: ${ADJ.length} items match the contract rules (${Object.keys(statusN).map(k => k + ' ' + statusN[k]).join(', ')})`);
  // concordance: start from concordance_base (met_ai, n); adjudicated ≠ AI final moves met/deducted or removes n/a
  let concN = 0;
  Object.values(GC_DATA.units).forEach(u => Object.keys(u.concordance_base).forEach(k => {
    const b = u.concordance_base[k];
    let n = b.n, met = b.met_ai;
    u.items.filter(it => it.target_key === k).forEach(it => {
      const e = adjExp[it.id];
      if (!e || e.adj === it.final) return;
      if (e.adj === 'not_applicable') { n--; if (it.final === 'met') met--; } else if (e.adj === 'met') met++; else met--;
    });
    const row = CONC.find(r => r.TargetKey === k);
    const score = n > 0 ? Math.round(met / n * 10000) / 10000 : '';
    if (!row) { fail(`GC_Concordance: no row for ${k}`); return; }
    const got = [row.N_AI, row.Met_AI, row.N_Adj, row.Met_Adj, row.ConcordanceScore].join('|'), want = [b.n, b.met_ai, n, met, score].join('|');
    if (got !== want) fail(`GC_Concordance ${k}: ${got} ≠ expected ${want}`);
    concN++;
  }));
  if (CONC.length !== concN) fail(`GC_Concordance has ${CONC.length} rows, expected ${concN}`);
  else ok(`GC_Concordance: ${concN} TargetKeys re-derived (N_Adj, Met_Adj, ConcordanceScore)`);
  // GC_Summary spot checks
  const section = (n) => { const i = SUM.findIndex(r => String(r[0]).startsWith('[' + n + ']')); const j = SUM.findIndex((r, k) => k > i && /^\[\d+\]/.test(String(r[0]))); return i < 0 ? [] : SUM.slice(i, j < 0 ? SUM.length : j); };
  for (let i = 0; i <= 8; i++) if (!section(i).length) fail(`GC_Summary: section [${i}] missing`);
  ['4-4', '4-5', '4-6', '4-7'].concat(MULTI ? ['4-8', '4-9', '4-10', '4-11'] : []).concat(allItemsHaveStrata() ? ['4-12'] : [])
    .forEach(n => { if (!SUM.some(r => String(r[0]).startsWith('[' + n + ']'))) fail(`GC_Summary: section [${n}] missing`); });
  if (MULTI) {   // audit 2: GC_Adjudication.Audit2AgreeN / AIFinal2 and GC_Concordance.Met_AI2 from the data
    allItems.forEach(it => {
      const row = ADJ.find(r => r.ItemId === it.id) || {};
      const a2n = Object.values(votes[it.id] || {}).filter(x => x.Audit2Agree === true).length;
      if (row.AIFinal2 !== srcFinal(it, 2) || row.Audit2Mark !== SRC(it)[1].mark || Number(row.Audit2AgreeN) !== a2n)
        fail(`GC_Adjudication ${it.id}: audit 2 ${[row.Audit2Mark, row.AIFinal2, row.Audit2AgreeN].join('|')} ≠ ${[SRC(it)[1].mark, srcFinal(it, 2), a2n].join('|')}`);
    });
    Object.values(GC_DATA.units).forEach(u => Object.keys(u.concordance_base).forEach(k => {
      const b = u.concordance_base[k], row = CONC.find(r => r.TargetKey === k) || {};
      if (b.met_ai2 !== undefined && Number(row.Met_AI2) !== b.met_ai2) fail(`GC_Concordance ${k}: Met_AI2 ${row.Met_AI2} ≠ ${b.met_ai2}`);
    }));
    ok('GC_Adjudication audit-2 columns and GC_Concordance Met_AI2 match the data; [4-8]–[4-11] present');
  }
  if (ORDERED) {   // [4-13] order effect, re-derived from the counted votes: agreement with the same audit when shown first vs later
    const VO = Object.values(votes).reduce((a, v) => a.concat(Object.values(v)), [])
      .filter(x => (x.AuditOrder === '1-2' || x.AuditOrder === '2-1') && (x.Audit2Agree === true || x.Audit2Agree === false));
    const i413 = SUM.findIndex(r => String(r[0]).startsWith('[4-13]'));
    if (!VO.some(x => x.AuditOrder === '2-1') || !VO.some(x => x.AuditOrder === '1-2')) fail(`counted votes have AuditOrder ${[...new Set(VO.map(x => x.AuditOrder))]} only — both orders expected`);
    else if (i413 < 0) fail('GC_Summary: section [4-13] missing');
    else {
      const o12 = VO.filter(x => x.AuditOrder === '1-2'), o21 = VO.filter(x => x.AuditOrder === '2-1');
      const yes = (l, k) => l.filter(x => x[k] === true).length;
      const want = {
        'AI 감사 1': [o12.length, yes(o12, 'AuditAgree'), o21.length, yes(o21, 'AuditAgree')],
        'AI 감사 2': [o21.length, yes(o21, 'Audit2Agree'), o12.length, yes(o12, 'Audit2Agree')],
        '두 감사 합침 (위치만)': [VO.length, yes(o12, 'AuditAgree') + yes(o21, 'Audit2Agree'), VO.length, yes(o12, 'Audit2Agree') + yes(o21, 'AuditAgree')]
      };
      const j413 = SUM.findIndex((r, k) => k > i413 && /^\[\d/.test(String(r[0])));
      const rows413 = SUM.slice(i413, j413 < 0 ? SUM.length : j413);
      Object.keys(want).forEach(l => {
        const r = rows413.find(x => x[0] === l) || [], got = [r[1], r[2], r[6], r[7]];
        if (got.join('|') !== want[l].join('|')) fail(`GC_Summary [4-13] ${l}: first n/agree, later n/agree ${got.join('|')} ≠ ${want[l].join('|')}`);
      });
      if (!errors.some(e => /\[4-13\]/.test(e))) ok(`GC_Summary [4-13]: order effect re-derived (${o12.length} votes 1-2, ${o21.length} votes 2-1)`);
    }
  }
  // [4-4]: 질문 1 / 질문 2 agreement from the same counted votes (two-question rows), all models together
  const vlist = Object.values(votes).reduce((a, v) => a.concat(Object.values(v)), []).filter(x => x.RaterAgree === true || x.RaterAgree === false);
  const models = [...new Set(allItems.map(it => GC_DATA.units[it.unit].model || ''))];
  const i44 = SUM.findIndex(r => String(r[0]).startsWith('[4-4]'));
  const r44 = SUM.slice(i44).find(r => r[0] === (models.length > 1 ? '전체' : (models[0] || '(없음)')) && r[1] === '전체') || [];
  const q1a = vlist.filter(x => x.RaterAgree === true).length, q2a = vlist.filter(x => x.AuditAgree === true).length;
  if (r44[2] !== vlist.length || r44[3] !== q1a || r44[9] !== q2a) fail(`GC_Summary [4-4] n/질문 1/질문 2 ${r44[2]}/${r44[3]}/${r44[9]} ≠ ${vlist.length}/${q1a}/${q2a}`);
  else ok(`GC_Summary [4-4]: ${vlist.length} two-question votes, 질문 1 동의 ${q1a}, 질문 2 동의 ${q2a} (models: ${models.join(', ')})`);
  const pool2 = S.filter(r => TEST || r.IsTest !== true);
  const s1 = section(1).find(r => r[0] === '전체') || [];
  const completed = pool2.filter(r => r.Status === 'completed').length;
  if (s1[3] !== pool2.length || s1[6] !== completed) fail(`GC_Summary [1]: sessions ${s1[3]}/${s1[6]} ≠ ${pool2.length}/${completed}`);
  const s4all = section(4).find(r => r[0] === '전체' && r[2] === nVotes) || [];
  if (s4all[3] !== nAgreeFinal || s4all[7] !== nAgreeRater) fail(`GC_Summary [4]: agree final/rater ${s4all[3]}/${s4all[7]} ≠ ${nAgreeFinal}/${nAgreeRater} (n ${nVotes})`);
  const s4 = section(4);
  const i43 = s4.findIndex(r => String(r[0]).startsWith('[4-3]'));
  const all43 = i43 < 0 ? null : s4.slice(i43).find(r => r[0] === '전체');
  if (!all43) fail('GC_Summary [4-3] (AI 사용 빈도별 AI 최종 동의율) missing');
  else if (all43[3] !== nVotes || all43[4] !== nAgreeFinal) fail(`GC_Summary [4-3] 전체 ${all43[3]}/${all43[4]} ≠ ${nVotes}/${nAgreeFinal}`);
  const s5 = section(5);
  PARTS.map(q => 'Part ' + q.id).forEach(p => {
    const r = s5.find(x => x[0] === p) || [];
    const items = allItems.filter(it => PARTS.find(q => 'Part ' + q.id === p).sequences[0].indexOf(it.unit) >= 0);
    const ns = items.map(it => adjExp[it.id].n);
    const sameN = ns.every(n => n === ns[0]) && ns[0] >= 2;
    if (sameN && typeof r[6] !== 'number') fail(`GC_Summary [5] ${p}: Fleiss κ missing although every item has n = ${ns[0]}`);
    if (!sameN && r[6] !== '') fail(`GC_Summary [5] ${p}: κ ${r[6]} although item n differ`);
  });
  const names = S.map(r => String(r.EvaluatorName)).filter(Boolean);
  const leak = ['GC_Summary', 'GC_Adjudication', 'GC_Concordance'].some(n => out[n].some(r => r.some(v => names.indexOf(String(v)) >= 0)));
  if (leak) fail('physician names appear in the GC summary sheets');
  if (!out.GC_Codebook.length || out.GC_Codebook.slice(1).some(r => String(r[2]).indexOf('설명 없음') >= 0)) fail('GC_Codebook missing or has undocumented columns');
  ok(`GC_Summary: [0]–[8] + [4-4]–[4-7] present; [1] ${pool2.length} sessions / ${completed} completed; [4] AI final agreement ${nAgreeFinal}/${nVotes}, raw Rater ${nAgreeRater}/${nVotes}; [4-3] by ai_freq; [5] κ ` +
    (s5.filter(x => /^Part/.test(x[0])).map(x => x[0] + ' ' + (x[6] === '' ? '—' : x[6])).join(', ')) + '; no names; GC_Codebook complete');
}

(async () => {
  console.log(`GC e2e → ${BASE}/gc/  (${NO_ENDPOINT ? 'no ENDPOINT' : 'ENDPOINT ' + BASE + '/gc-exec'}, ${TEST ? 'test sessions' : 'live sessions'}), set ${ACTIVE_SET} (Parts ${PARTS.map(p => p.id).join(', ')}), screenshots: ${OUT}`);
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const all = [];
  const P0 = PARTS[0].id, PL = PARTS[PARTS.length - 1].id;
  // test sessions: the iPhone flow in audit pattern 1, the desktop flow in pattern 0 (?apattern; sets with an audit order only)
  all.push(...await runFlow(browser, 'iPhone 13', P0, '', 1));
  all.push(...await runFlow(browser, 'desktop', PL, PL, 0));
  if (ORDERED && new Set(all.map(s => s.audit_pattern)).size < 2) fail(`the flows saw audit pattern(s) ${[...new Set(all.map(s => s.audit_pattern))]} only`);
  if (LAYOUT) {
    console.log('\n=== layout probes ===');
    for (const k of ['Galaxy S8', 'iPad (gen 7)', 'iPad (gen 7) landscape', 'iPhone 13 landscape']) await layoutProbe(browser, k);
    for (const p of PARTS) await layoutProbe(browser, 'iPhone SE', p.id, true);   // 320 px: every item of every Part
    await phase1Probe(browser, 'iPhone 13');
  }
  await draftProbe(browser);
  await sleep(800);   // let the last beacons land
  checkPayloads(all);
  await checkBackend(all);
  await browser.close();
  console.log(`\nitem screens checked (① ② 질문 1 → ③ + 질문 2; ✗ before → after iff corrected ≠ rater): ${storyStats.items} (✓ ${storyStats.ok || 0}, △ ${storyStats.minor || 0}, ✗ ${storyStats.major || 0}; 바뀜 ${storyStats.changed}, 변경 없음 ${storyStats.unchanged}; cited other answers ${storyStats.cited}; conflict notes ${storyStats.notes})`);
  console.log(`\n${errors.length ? 'FAILED' : 'PASSED'}: ${errors.length} problem(s)${notes.length ? ' · ' + notes.join('; ') : ''}`);
  if (errors.length) { errors.forEach(e => console.log(' - ' + e)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
