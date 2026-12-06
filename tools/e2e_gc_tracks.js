#!/usr/bin/env node
/**
 * End-to-end test of the GC track screens of a track set (default v6): the two pilot Parts — RC 'AI Rater 비교 검증'
 * (kind rater_compare) and AC 'AI Audit 비교 검증' (kind audit_compare) — and the two main Parts A (P051) and B (P011).
 * Since 2026-12-05 the active GC set is v7 (audit_check; tools/e2e_gc_v7.js) and v6 is archived: its sessions in progress finish on v6.
 * This test keeps checking v6 through preview links (?preview=v6), with the pilot gate opened by page.route (assets/features.js ships
 * gc_pilot: false since v7). Every reload of a session in progress passes the restart question of site gc-v7.0 ('하던 검증이
 * 있습니다': title, the session line, where 「이어서 하기」 resumes) and continues with 「이어서 하기」; the app's own reloads (load-fail
 * 'try again') do not ask. 'starting' expects the start screen of the ACTIVE GC set (cases/active.json gc_set).
 *
 *   node tools/mock_gas_server.js 8801 &
 *   node tools/e2e_gc_tracks.js [baseUrl=http://localhost:8801] [outDir] [--jobs=3] [--only=run,run] [--quick] [--set=v6]
 *   node tools/e2e_gc_tracks.js <baseUrl of a mock whose gc_set is the track set> [outDir] --backend
 *
 * Preview mode (default): every session runs through /gc/?preview=<set> (test session on this device only; the test fails on any
 * request to the GC web app). Runs (in parallel with --jobs; --only=<names> picks some):
 *   rc-ac-iphone   iPhone 13, light, ?apattern=0: start screen (4 Parts in two groups — 사전 검증: RC, AC · 본평가: A, B — labels,
 *                  item counts and minutes from data/sets/<set>/design.js, the how-box of every kind) → RC → done ('AC 이어서'
 *                  only) → AC as a continuation (consent inherited, same group only)
 *   a-b-iphone     iPhone 13, light: Part A → 'Part B 이어서' → Part B
 *   ac-rc-desktop  1366×900, light, ?apattern=1: AC → RC
 *   b-a-desktop    1366×900, light: Part B → Part A
 *   rc-se-dark     iPhone SE (320 px), dark through prefers-color-scheme, ?apattern=1: RC with a reload mid-Part after the pilot
 *                  gate is closed (assets/features.js gc_pilot=false served by page.route): the session resumes on the same item
 *                  with its answers, and the done screen offers no hidden Part
 *   ac-se-dark     iPhone SE, dark through the theme setting ('t2d:theme'), ?apattern=0: AC with a reload mid-item
 *   ipad           iPad (gen 7) portrait probe (RC, AC, Part A first items: two columns, A left of B, centred pop-up) and a
 *                  desktop dark probe (screenshots)
 *   gate           assets/features.js with gc_pilot=false: only the main group, ?part=RC / ?part=AC select nothing
 *   loadfail       an unfinished v3 preview session whose set files cannot be loaded: 3 tries, then the 'try again' screen (state
 *                  untouched, nothing to start); 'try again' with the network back resumes it on v3; a one-request blip resumes
 *                  directly; only the archived design.js failing → the same retries and screen (never gc-config.js's v1 Parts)
 *   previewsep     a preview session continues only on a preview link: a link without ?preview= sets it aside unchanged
 *                  (gc:preview:state:v2) and opens the real start screen (nothing parked); the preview link brings it back on
 *                  the same step; the same for a continuation draft of a preview session (gc:preview:draft:v2); ?reset=1 clears both
 *   starting       a start stopped while the order was assigned (screen 'starting'): a continuation comes back as its draft with
 *                  the previous Part's unsent answers (then sent with the new session); a first session of the archived set v3 is
 *                  dropped and the ACTIVE set's start screen opens; a stopped continuation of an archived set opened by a link to
 *                  another Part is retired (decision D6: its unsent answer queued, no draft, nothing parked, the method-changed
 *                  notice, name prefilled, the link's Part preselected); an unfinished archived session is parked by such a link
 *                  ('예전 방식 Part A'); unpark() parks a session another tab stored meanwhile instead of overwriting it
 *   enmarkers      English UI (?lang=en), AC first judgment: marker groups lang="en", English marker names, a Korean hidden
 *                  source label lang="ko" (none on an English one); loadfail also checks that the retry asks for a new address (?r=)
 * Combination groups (every Part): exactly 3 group intros (pill, '판정 a–b / 36' range, h1/lead/dock without any count, regimens in
 *   answer order, how-to + patient on group 1 only, top bar; on group 1 of a continuation the note on the patient seen in the previous
 *   Part: 'same answers' when the previous Part showed the same CDSS answers — RC ↔ AC), steps group-major, every item shown at its expected ordinal (= payload
 *   item_order, GC_* ItemOrder; unit_order = the answer's place), item head ('답변 u · 조합 c', ① title and drugs, top bar not cut off,
 *   dock kicker), evidence markers (one reasoning per shown AI with exactly its references' kinds; labels 'name' or 'name 1, 2…' in
 *   reading order; '답변 인용', never 'CDSS 답변'; lang), the progress beacon at group intros = the last judgment before; [이전] across
 *   a group intro + reload + [다음] (navAt); the final recap (group headings, rows 1…n) and a [수정] in group 2 (recapEdit).
 * Every item, by kind:
 *   RC   ① CDSS 답변 → ② AI 채점 A·B (badges; column A = raters[idx], idx = (left===2) XOR pattern) → 질문 1 (올바른 판정) →
 *        질문 2 (더 나은 AI 채점: A / 비슷함 / B → reasons; '판정이 맞음' (verdict) only when the two verdicts differ); no audit
 *   AC   ① → ② AI 채점 → 질문 1 → ③ AI 감사 A·B (locked until 질문 1 is complete; column A = audits[idx]) with 질문 2-A · 2-B →
 *        질문 3 (더 나은 감사; '보정한 판정이 맞음' (correction) only when an audit changed the verdict)
 *   main ① → ② AI 채점 → 질문 1 → ③ AI 감사 (one; locked until 질문 1) → 질문 2
 *   [다음] is blocked at every gap in gapInfo order (missing 질문 1, its verdict / reasons on 비동의, '기타' without text, missing
 *   preference, missing preference reasons; on some items answered out of order): the i18n message, the dock hint, focus on the gap
 *   and the gap scrolled into the visible area. Changing the preferred side clears its reasons. Reference pop-ups: on every item the
 *   types present (guideline source chip, all sources, guideline quote, CDSS-answer quote, rubric-criterion quote, patient-record
 *   quote) are opened per the run's mode: role=dialog, aria-modal, title and 'who', source item + highlighted passage (guideline),
 *   closed by Escape / backdrop / close button in turn, focus back on the opener, never two dialogs; opened.refs counted.
 *   Every screen: no horizontal scroll, no model / AI rater / auditor name or run id (tools/blinding_regex.js + cases/models.json
 *   ai_models + run ids of the set), no console errors (web-font CDN ignored), <html data-theme> as configured.
 *   Done screen: the JSON download is parsed and every judgment checked (kind, base_id, left_identity, pref_position → pref
 *   identity, r1_correct / r2_correct, audit_order, agree / agree2, audit_* by identity, phys_verdict, reasons, opened, instrument
 *   version per kind (main6 / rc6 / ac6), set_id, ui_lang, audit_pattern).
 * Backend mode (--backend; the server's repository must have cases/active.json gc_set = the track set, else the run prints SKIPPED —
 *   a real v6 session against backend v9 is covered by tools/e2e_gc_v7.js 'live-v6'): normal ?test=1 sessions
 *   (RC with the server's side pattern, AC with ?apattern=1, Part A), then /__sheets?app=gc: GC_Sessions.Kind, GC_Pilot (one row per
 *   item: identities, judges, preference, physician verdict, correctness flags, reasons, AuditOrder, empty ClientMismatch),
 *   GC_Judgments (main rows only), /__gcsummary?tests=1 → GC_PilotSummary counts.
 * Known site bugs are expected failures (KNOWN below): printed as xfail, not counted as failures. Exit code 1 on any failure.
 */
'use strict';
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARGS = process.argv.slice(2);
const FLAGS = ARGS.filter(a => a.startsWith('--'));
const POS = ARGS.filter(a => !a.startsWith('--'));
const flag = (n) => FLAGS.includes('--' + n);
const opt = (n, d) => { const f = FLAGS.find(a => a.startsWith('--' + n + '=')); return f ? f.slice(n.length + 3) : d; };
const BACKEND = flag('backend');
const BASE = (POS[0] || (BACKEND ? 'http://localhost:8802' : 'http://localhost:8801')).replace(/\/+$/, '').replace(/\/gc$/, '');
const OUT = POS[1] || path.join(os.tmpdir(), 'gc-tracks-shots');
const SET = opt('set', 'v6');
const JOBS = Math.max(1, Number(opt('jobs', '3')) || 1);
const ONLY = opt('only', '') ? opt('only', '').split(',').map(s => s.trim()).filter(Boolean) : null;
const QUICK = flag('quick');
fs.mkdirSync(OUT, { recursive: true });

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// the GC set new evaluators get (cases/active.json gc_set, default = set): a plain /gc/ link opens it
const ACTIVE_GC = (() => { const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'cases', 'active.json'), 'utf8')); return a.gc_set || a.set; })();

// Known site bugs (expected failures): id → short description. A check that hits a bug calls R.xfail(id, …); an id listed here
// is reported as an expected failure, any other id as a failure. Empty: the four bugs this test found on 2026-12-04 (CDSS-answer
// pop-up 'here' → 'answer-here', focus under the dock after a blocked [다음] → 'focus-offscreen', 기타 text kept across a preference
// change → 'pref-other-stale', Tab leaving the source pop-up → 'src-tab-escape') are fixed in gc/gc.js, so they fail again if they return.
const KNOWN = {};

// ---------------------------------------------------------------------------------------------------------------------------
// Data, read the way the page reads it
// ---------------------------------------------------------------------------------------------------------------------------
function loadWindowScript(rel) {
  const w = {};
  new Function('window', fs.readFileSync(path.join(ROOT, rel), 'utf8'))(w);
  return w;
}
const GC_CONFIG = loadWindowScript('gc/gc-config.js').GC_CONFIG;
const DICT = (() => {
  const d = {};
  const reg = { i18n: { add: (x) => Object.assign(d, x.ko) } };
  ['i18n/ca.js', 'i18n/gc.js'].forEach(f => new Function('T2D', fs.readFileSync(path.join(ROOT, f), 'utf8'))(reg));
  return d;
})();
const T = (key, vars) => {
  if (DICT[key] === undefined) throw new Error('no i18n key ' + key);
  return String(DICT[key]).replace(/\{(\w+)\}/g, (m, n) => (vars && n in vars ? String(vars[n]) : m));
};
const TX = (key, vars) => T(key, vars).replace(/<[^>]+>/g, '');   // the text of an *Html key as the page shows it
const G = loadWindowScript(`gc/data/sets/${SET}/gc_items.js`).GC_DATA;
const DESIGN = loadWindowScript(`data/sets/${SET}/design.js`).T2D_DESIGN;
const ACT_DESIGN = loadWindowScript('data/design.js').T2D_DESIGN;   // the active sets (CA set + the GC set's Parts)
const CADATA = loadWindowScript(`data/sets/${SET}/cases.js`).T2D_DATA;
const MAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'cases', 'sets', SET + '.json'), 'utf8'));
const PER_BLOCK = ((MAN.gc || {}).sampling || {}).per_block || 0;   // judgments per answer × combination (= per answer in a combination group)
const rxDrugs = (unitKey, combo) => {   // the drugs of an answer's combination as the page shows them (drugChipsHTML)
  const o = CADATA.outputs[(G.units[unitKey] && G.units[unitKey].out) || unitKey];
  return combo ? o.combinations[combo - 1].prescription.map(rx => rx.drug) : [];
};
const BACKSET = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', SET + '.json'), 'utf8'));
if (!G || !G.tracks || !DESIGN || !DESIGN.gc || !DESIGN.gc.tracks) throw new Error(`set ${SET} is not a track set`);
const PARTS = DESIGN.gc.parts;
const PART = (id) => PARTS.find(p => p.id === id);
const KIND = (p) => (p && p.kind) || 'main';
const ITEM = {};
Object.values(G.units).forEach(u => u.items.forEach(it => { ITEM[it.id] = it; }));
const itemKind = (it) => (G.units[it.unit] && G.units[it.unit].kind) || 'main';
const partItems = (p) => p.sequences[0].reduce((a, k) => a + G.units[k].items.length, 0);
const partShape = (p) => ({ u: p.sequences[0].length, p: new Set(p.sequences[0].map(k => G.units[k].patient)).size });
const minText = (p) => T('gc.min.range', { lo: p.minutes[0], hi: p.minutes[1] });
const INSTR = { main: GC_CONFIG.INSTRUMENT_VERSIONS.main6, rater_compare: GC_CONFIG.INSTRUMENT_VERSIONS.rc6, audit_compare: GC_CONFIG.INSTRUMENT_VERSIONS.ac6 };
const JUDGES = (part) => ((BACKSET.parts || []).find(p => p.id === part) || {}).judges || {};

// Blinding: tools/blinding_regex.js (CDSS models, vendor words, run ids of the ACTIVE set) + the AI raters / auditors of
// cases/models.json ai_models + 'moonshot' / 'kimi' + the run ids of this set and their model-specific fragments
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
  Object.values(G.units).forEach(u => {
    if (!u.run) return;
    extra.push(B0 + esc(u.run) + B1);
    u.run.split(/[_\-.\s]+/).filter(f => f.length >= 5 && /[A-Za-z]/.test(f) && /\d/.test(f)).forEach(f => {
      (frags[f.toLowerCase()] = frags[f.toLowerCase()] || new Set()).add(u.model);
    });
  });
  Object.keys(frags).filter(f => frags[f].size === 1).forEach(f => extra.push(B0 + esc(f) + B1));
  const base = require('./blinding_regex').blindingTerms();
  return { re: new RegExp(base.concat(extra).join('|'), 'i'), extra: new RegExp(extra.join('|'), 'i'), base: new RegExp(base.join('|'), 'i') };
})();

// ---------------------------------------------------------------------------------------------------------------------------
// Expected values (mirror of gc/gc.js for the track set)
// ---------------------------------------------------------------------------------------------------------------------------
const opp = (v) => (v === 'met' ? 'deducted' : 'met');
// screen position → index into item.raters / item.audits: (left === 2) XOR pattern for A, the other for B
const idxAt = (it, pos, pat) => { const a = (it.left === 2 ? 1 : 0) ^ (pat === 1 ? 1 : 0); return pos === 'B' ? 1 - a : a; };
const WHO = { rater_compare: 'r', audit_compare: 'a' };
const rcDiffer = (it) => it.raters[0].verdict !== it.raters[1].verdict;
const changed = (it, a) => !!a.corrected && a.corrected !== it.rater.verdict;
const acCorrected = (it) => it.audits.some(a => changed(it, a));
const MARKKEY = (m) => (m === 'ok' || m === 'minor' || m === 'major') ? m : 'minor';
const auditKind = (it, a) => (a.mark === 'ok' ? 'ok' : (a.mark === 'major' && changed(it, a)) ? 'major' : 'minor');
const srcFinal = (it, s) => (s === 1 ? it.final : (((it.finals || [])[s - 1]) || (it.audits[s - 1] && it.audits[s - 1].corrected) || it.rater.verdict));
const raterReasons = (it) => GC_CONFIG.RATER_REASONS.filter(r => !r.only || r.only === it.rater.verdict);
const auditReasons = (it, a) => GC_CONFIG.AUDIT_REASONS[auditKind(it, a)] || [];
const prefList = (it, pref) => (pref === 'same' ? GC_CONFIG.PREF_REASONS.same : GC_CONFIG.PREF_REASONS[itemKind(it)].filter(r =>
  !r.when || (r.when === 'differ' ? rcDiffer(it) : r.when === 'corrected' ? acCorrected(it) : true)));
const picked = (list, codes) => list.filter(r => (codes || []).includes(r.id)).map(r => r.id);
const pickedKo = (list, codes) => list.filter(r => (codes || []).includes(r.id)).map(r => r.label);
const physOf = (it, q1) => (q1.agree ? it.rater.verdict : q1.verdict === 'same' ? it.rater.verdict : q1.verdict);
const FIELD_WORD = { guideline_text: '가이드라인 원문', guideline_quote: '가이드라인 인용', deduct_if: '감점 기준' };
const AFTER = { '를': '을', '가': '이', '는': '은', '와': '과', '로': '으로' };
const screenTerms = (s) => String(s == null ? '' : s).replace(/Rater(는|가)?/g, (_, p) => 'AI 채점' + (p === '는' ? '은' : p === '가' ? '이' : ''))
  .replace(/(guideline_text(?: 원문)?|guideline_quote|deduct_if)(를|가|는|와|로)?/g, (_, f, p) => FIELD_WORD[f.split(' ')[0]] + (p ? AFTER[p] : ''))
  .replace(/(항목(?:의)?\s+(?:전체\s+)?)source(?![A-Za-z_])/g, '$1가이드라인 출처')   // the rubric item's 'source' field
  .replace(/(^|[^A-Za-z_])where(?=[가-힣])/g, '$1출처 표시');   // the audit's 'where' field (v7) → 출처 표시
const questionText = (s) => String(s == null ? '' : s).replace(/\s*\((?=[^()]*[a-z]+_[a-z_]*(?=[가-힣]))[^()]*\)\s*$/, '');   // gc.js questionText: no exam instruction with field names
const FIELD_RE = /guideline_text|guideline_quote|deduct_if|항목(?:의)?\s+(?:전체\s+)?source(?![A-Za-z_])|(?:^|[^A-Za-z_])where(?=[가-힣])|next_visit/;   // never visible (screenTerms)
const ws = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const normQ = (s) => String(s || '').replace(/[‘’“”'"「」『』]/g, '').replace(/\s+/g, '').toLowerCase();
const pairCols = (vw) => ((vw >= 720 && vw < 1024) || vw >= 1180 ? 2 : 1);
// the screen ordinal of every judgment of a session (= payload item_order, the recap number): combination group by group, the answers
// in session order, each answer's judgments of that group in data order
function expOrd(order) {
  const groups = Array.from(new Set(order.flatMap(k => G.units[k].items.map(it => it.group)))).sort((a, b) => a - b);
  const m = {};
  let n = 0;
  groups.forEach(g => order.forEach(k => G.units[k].items.forEach(it => { if (it.group === g) m[it.id] = ++n; })));
  return m;
}
const unitPos = (order, it) => order.indexOf(it.unit) + 1;   // the answer's place in the session (= payload unit_order)
// the last judgment before group g on the screen: [item id, ordinal] (null before group 1)
const lastBefore = (sess, g) => Object.entries(sess.expOrd).filter(([id]) => ITEM[id].group < g).sort((a, b) => b[1] - a[1])[0] || null;
// the kind of a reference as the app names it (gc.js refKind / isGuideRef)
const refKindT = (x) => {
  const l = String((x && x.label) || '');
  return (x && (Array.isArray(x.seg) || /^가이드라인/.test(l))) ? 'guide' : /^CDSS 답변/.test(l) ? 'answer' : /^채점 항목/.test(l) ? 'crit' : /^환자 기록/.test(l) ? 'patient' : 'other';
};

// answer plans (deterministic by the item's order k in the session)
function planRC(it, k) {
  const rcv = [it.raters[0].verdict, it.raters[1].verdict, opp(it.raters[0].verdict)][k % 3];
  const pref = ['A', 'B', 'same'][(k + 1) % 3];
  const ids = prefList(it, pref).map(r => r.id);
  let reasons;
  if (pref === 'same') reasons = k % 4 === 0 ? ['minor_diff', 'other'] : ['both_good'];
  else {
    reasons = ['reason'];
    if (ids.includes('verdict') && k % 2 === 0) reasons.unshift('verdict');
    if (k % 4 === 2) reasons.push('other');
  }
  return { rcv, pref, prefReasons: reasons, prefOther: reasons.includes('other') ? `e2e 선호 기타 ${k}` : '' };
}
function planQ1(it, k) {
  switch (k % 4) {
    case 1: return { agree: true };
    case 2: return { agree: false, verdict: 'same', reasons: ['support'], other: '' };
    case 3: return { agree: false, verdict: k % 8 === 7 ? 'not_applicable' : opp(it.rater.verdict), reasons: ['clinical', 'patient'], other: '' };
    default: return { agree: false, verdict: opp(it.rater.verdict), reasons: ['criterion', 'other'], other: `e2e 질문 1 기타 ${k}` };
  }
}
function planAudit(it, a, k, n) {   // n = screen position: 1 = A (or the only audit), 2 = B
  const agree = n === 1 ? k % 2 === 1 : k % 3 !== 1;
  if (agree) return { agree: true, reasons: [], other: '' };
  const ids = auditReasons(it, a).map(r => r.id).filter(id => id !== 'other');
  const withOther = (k + n) % 4 === 0;
  return { agree: false, reasons: withOther ? [ids[0], 'other'] : [ids[ids.length - 1]], other: withOther ? `e2e 감사 ${n} 기타 ${k}` : '' };
}
function planPrefAC(it, k) {
  const pref = ['B', 'same', 'A'][k % 3];
  let reasons;
  if (pref === 'same') reasons = k % 4 === 3 ? ['both_flawed', 'other'] : ['minor_diff'];
  else {
    reasons = ['explanation'];
    if (acCorrected(it) && k % 2 === 0) reasons.push('correction');
    if (k % 5 === 0) reasons.push('other');
  }
  return { pref, prefReasons: reasons, prefOther: reasons.includes('other') ? `e2e 감사 선호 기타 ${k}` : '' };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Run context
// ---------------------------------------------------------------------------------------------------------------------------
const RESULTS = [];
function makeRun(name) {
  const R = { name, passed: 0, failed: 0, xfailed: 0, fails: [], xfails: [], notes: [], shotN: 0, refN: 0, refTypes: new Set(), tabDone: new Set(),
    metrics: { itemScreens: {}, focusHidden: [] }, gate: { pilot: true }, posts: [] };
  R.ok = () => { R.passed++; };
  R.fail = (m) => { R.failed++; R.fails.push(m); console.log(`  [${name}] ✗ ${m}`); };
  R.check = (cond, m) => { if (cond) R.ok(); else R.fail(m); return !!cond; };
  R.xfail = (id, m) => {
    if (!KNOWN[id]) { R.fail(m); return; }
    R.xfailed++; R.xfails.push(`${id}: ${m}`);
    if (R.xfails.length <= 3) console.log(`  [${name}] (xfail ${id}) ${m}`);
  };
  R.note = (m) => { R.notes.push(m); };
  R.log = (m) => console.log(`  [${name}] ${m}`);
  RESULTS.push(R);
  return R;
}

async function newPage(browser, R, dev, o = {}) {
  const base = dev === 'desktop' ? { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 } : { ...devices[dev] };
  const ctx = await browser.newContext({ ...base, locale: 'ko-KR', acceptDownloads: true, colorScheme: o.colorScheme || 'light' });
  await ctx.addInitScript((theme) => {
    try { localStorage.setItem('t2d:lang', 'ko'); if (theme) localStorage.setItem('t2d:theme', theme); } catch (_) {}
  }, o.theme || null);
  // the pilot gate: assets/features.js with gc_pilot: true while R.gate.pilot is true (the file ships gc_pilot: false since set v7,
  // which has no pilot Parts), gc_pilot: false once a run closes it
  await ctx.route('**/assets/features.js*', async (route) => {
    const res = await route.fetch();
    const want = R.gate.pilot ? 'true' : 'false';
    let body = (await res.text()).replace(/gc_pilot:\s*(true|false)/, 'gc_pilot: ' + want);
    if (!new RegExp('gc_pilot:\\s*' + want).test(body)) R.fail(`could not ${R.gate.pilot ? 'open' : 'close'} the pilot gate in assets/features.js`);
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/javascript; charset=utf-8' } });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => R.fail(`pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'warning' && /\[i18n\] missing key: ca\.instrument\.q\.here$/.test(m.text())) { R.xfail('answer-here', m.text()); return; }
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
  R.page = page; R.ctx = ctx; R.dev = dev; R.theme = o.theme || o.colorScheme || 'light';
  return page;
}

const S = (page) => page.evaluate(() => {
  const A = window.__GC_APP__, s = A && A.state();
  if (!s) return null;
  const steps = A.steps(), st = steps[s.stepIdx] || {};
  const it = (s.screen === 'eval' && st.i >= 0 && s.order) ? window.GC_DATA.units[s.order[st.u]].items[st.i] : null;
  return {
    screen: s.screen, stepIdx: s.stepIdx, u: st.u, i: st.i, g: st.g || 0, itemId: it ? it.id : null, review: s.review,
    k: steps.slice(0, s.stepIdx + 1).filter(x => x.i >= 0).length, nItems: steps.filter(x => x.i >= 0).length, nSteps: steps.length,
    part: s.part, order: s.order, session_id: s.session_id, audit_pattern: s.audit_pattern, audit_pattern_source: s.audit_pattern_source,
    seq_index: s.seq_index, seq_source: s.seq_source, is_test: s.is_test, preview: !!s.preview, resumes: s.metrics.resumes, set_id: s.set_id,
    linked: s.linked_session_id, done_parts: s.done_parts, session_ordinal: s.session_ordinal, consent: s.consent,
    j: it ? JSON.parse(JSON.stringify(s.judgments[it.id] || null)) : null, outbox: (s.outbox || []).length, net: s.net,
    gcSet: window.GC_DATA && window.GC_DATA.set_id
  };
});

async function shot(R, label, full = false) {
  R.shotN++;
  const f = path.join(OUT, `${R.name}_${String(R.shotN).padStart(3, '0')}_${label.replace(/[^\w.-]+/g, '_')}.png`);
  try { await R.page.screenshot({ path: f, fullPage: full }); } catch (e) { R.note(`screenshot ${label}: ${e.message}`); }
}

// every screen: horizontal scroll, blinding (visible text, labels, title), theme
async function checkScreen(R, label) {
  const r = await R.page.evaluate(({ src, flags, fre }) => {
    const re = new RegExp(src, flags);
    const txt = document.body.innerText;
    const m = txt.match(re), fm = txt.match(new RegExp(fre));
    const attrs = [];
    document.querySelectorAll('[aria-label], [title], [placeholder]').forEach(el => {
      ['aria-label', 'title', 'placeholder'].forEach(a => { const v = el.getAttribute(a); if (v && re.test(v)) attrs.push(v.slice(0, 60)); });
    });
    const bg = getComputedStyle(document.body).backgroundColor;
    return { sw: document.documentElement.scrollWidth, w: window.innerWidth, blind: m ? m[0] : null,
      ctx: m ? txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') : '', attrs, title: document.title,
      titleHit: re.test(document.title), theme: document.documentElement.getAttribute('data-theme'), bg, lang: document.documentElement.lang,
      field: fm ? txt.slice(Math.max(0, fm.index - 30), fm.index + 40).replace(/\s+/g, ' ') : '' };
  }, { src: BLIND.re.source, flags: BLIND.re.flags, fre: FIELD_RE.source });
  R.check(!r.field, `a rubric field name is visible on ${label}: …${r.field}…`);
  R.check(r.sw <= r.w + 1, `horizontal scroll on ${label}: scrollWidth ${r.sw} > ${r.w}`);
  R.check(!r.blind, `blinding: "${r.blind}" visible on ${label} (…${r.ctx}…)`);
  R.check(!r.attrs.length && !r.titleHit, `blinding: attribute/title ${JSON.stringify(r.attrs)} ${r.title} on ${label}`);
  R.check(r.lang === 'ko', `<html lang> ${r.lang} on ${label}`);
  const want = R.theme === 'dark' ? 'dark' : 'light';
  R.check(r.theme === want, `data-theme ${r.theme} (expected ${want}) on ${label}`);
  const m = String(r.bg).match(/\d+(\.\d+)?/g);
  if (m) {
    const lum = (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
    R.check(want === 'dark' ? lum < 0.3 : lum > 0.7, `body background ${r.bg} does not match the ${want} theme on ${label}`);
  }
}

// wait until a (smooth) scroll has ended: scrollY unchanged for 300 ms, at least 450 ms after the action (a busy page may
// start the smooth scroll late), at most 4 s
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

// [다음] while something is missing: stays, shows the message of the first gap, the dock hint names that question,
// focus on the gap's first control, scrolled into the area between the top bar and the dock
async function blocked(R, key, vars, focusSel, hint, label) {
  const page = R.page;
  await sleep(520);   // the app ignores next/back for 450 ms after a screen change
  const before = await S(page);
  await page.evaluate(() => { const t = document.getElementById('toast'); t.hidden = true; t.textContent = ''; });
  await page.click('[data-act="next"]', { force: true });
  await sleep(120);
  const st = await S(page);
  const toast = await page.$eval('#toast', e => (e.hidden ? '' : e.textContent));
  const want = T(key, vars);
  if (!R.check(st.stepIdx === before.stepIdx && st.screen === before.screen, `[${label}] advanced although ${key}`)) return;
  R.check(toast === want, `[${label}] toast "${toast}" (expected "${want}")`);
  const foc = await page.evaluate((sel) => { const a = document.activeElement; return !!(a && a.matches && a.matches(sel)); }, focusSel);
  R.check(foc, `[${label}] focus not on ${focusSel} after ${key}`);
  if (hint) {
    const h = await page.evaluate(() => { const b = document.querySelector('#dock [data-act="to-q"]'); return b ? b.textContent : null; });
    R.check(h === hint + ' ↑', `[${label}] dock hint "${h}" (expected "${hint} ↑")`);
  }
  const nextDisabled = await page.evaluate(() => { const b = document.querySelector('#dock [data-act="next"]'); return b && b.getAttribute('aria-disabled'); });
  R.check(nextDisabled === 'true', `[${label}] [다음] not marked aria-disabled while ${key}`);
  await settleScroll(page);
  const v = await page.evaluate(() => {
    const a = document.activeElement, r = a.getBoundingClientRect(), box = (a.closest('.gc-qs') || a).getBoundingClientRect();
    const tb = document.getElementById('topbar').getBoundingClientRect();
    const dock = document.getElementById('dock');
    const dTop = dock && dock.innerHTML && getComputedStyle(dock).position === 'fixed' ? dock.getBoundingClientRect().top : window.innerHeight;
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), tb: Math.round(tb.bottom), dock: Math.round(dTop), vh: window.innerHeight,
      boxH: Math.round(box.height), boxTop: Math.round(box.top) };
  });
  const visible = v.top >= v.tb - 2 && v.bottom <= v.dock + 2;
  if (!visible) {
    const band = v.dock - v.tb;
    R.metrics.focusHidden.push(`${label} ${key}: control ${v.top}–${v.bottom}, visible ${v.tb}–${v.dock} (vh ${v.vh}), question box ${v.boxH} px`);
    if (R.metrics.focusHidden.length <= 3) await shot(R, `focus_hidden_${label}_${key}`);
    const m = `[${label}] after ${key} the focused control (${focusSel}) is outside the visible area: ${v.top}–${v.bottom} px, visible ${v.tb}–${v.dock}, question box ${v.boxH} px high (visible band ${band} px)`;
    if (v.boxH > band) R.xfail('focus-offscreen', m); else R.fail(m);
  } else R.ok();
}

// the app ignores next/back for 450 ms after each screen change — act like a person; fail fast when the item is incomplete
async function clickNext(R, label) {
  const page = R.page;
  const before = await S(page);
  await sleep(520);
  const dis = await page.evaluate(() => { const b = document.querySelector('#dock [data-act="next"]'); return b ? b.getAttribute('aria-disabled') : 'missing'; });
  if (dis === 'true' || dis === 'missing') {
    await page.click('[data-act="next"]', { force: true }).catch(() => {});
    await sleep(150);
    const toast = await page.$eval('#toast', e => (e.hidden ? '' : e.textContent)).catch(() => '');
    throw new Error(`[${label}] [다음] is ${dis === 'missing' ? 'missing' : 'disabled'} (toast "${toast}")`);
  }
  await page.click('[data-act="next"]');
  await page.waitForFunction(b => { const s = window.__GC_APP__.state(); return s.screen !== b.screen || s.stepIdx !== b.stepIdx; },
    { screen: before.screen, stepIdx: before.stepIdx }, { timeout: 8000 });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Start screen
// ---------------------------------------------------------------------------------------------------------------------------
function cardExpect(p) {
  const k = KIND(p), n = partItems(p), min = minText(p);
  return {
    id: p.id, top: p.label.ko.replace(/ (\S+)$/, ' $1'), n: TX('gc.part.nHtml', { n }),
    sub: k === 'rater_compare' ? T('gc.part.subRc', { min }) : k === 'audit_compare' ? T('gc.part.subAc', { min }) : T('gc.part.sub', { min, u: partShape(p).u })
  };
}
function orderExpect(kind) {
  const L = kind === 'rater_compare' ? [['1', 'gc.order.1'], ['2', 'gc.order.rc2'], ['', 'gc.order.qRc1'], ['', 'gc.order.qRcP']]
    : kind === 'audit_compare' ? [['1', 'gc.order.1'], ['2', 'gc.order.2'], ['', 'gc.order.q1'], ['3', 'gc.order.ac3'], ['', 'gc.order.qAB'], ['', 'gc.order.qAcP']]
      : [['1', 'gc.order.1'], ['2', 'gc.order.2'], ['', 'gc.order.q1'], ['3', 'gc.order.3'], ['', 'gc.order.q2']];
  return L.map(x => x[0] + T(x[1]));
}
const HOW_KEY = { rater_compare: 'gc.how.rcHtml', audit_compare: 'gc.how.acHtml', main: 'gc.how.mainHtml' };

async function pickerInfo(page) {
  return page.evaluate(() => ({
    groups: Array.from(document.querySelectorAll('#evaluatorCard .gc-pgroup')).map(g => ({
      k: g.querySelector('.gc-pgroup-k b') ? g.querySelector('.gc-pgroup-k b').textContent : null,
      sub: g.querySelector('.gc-pgroup-k span') ? g.querySelector('.gc-pgroup-k span').textContent : null,
      cards: Array.from(g.querySelectorAll('.part-card')).map(c => ({
        id: c.getAttribute('data-part'), top: c.querySelector('.pc-top b').textContent, n: c.querySelector('.pc-n').textContent,
        sub: c.querySelector('.pc-sub').textContent, pressed: c.getAttribute('aria-pressed'), disabled: c.disabled, done: !!c.querySelector('.pc-done')
      }))
    })),
    howHidden: !document.getElementById('partHow') || document.getElementById('partHow').hidden,
    how: document.getElementById('partHow') ? {
      title: (document.querySelector('#partHow .gc-parthow-t') || {}).textContent || '',
      shape: (document.querySelector('#partHow .gc-parthow-shape') || {}).textContent || '',
      todo: (document.querySelector('#partHow .gc-howto-k') || {}).textContent || '',
      order: Array.from(document.querySelectorAll('#partHow .gc-order li')).map(li => li.textContent),
      ab: document.querySelector('#partHow .gc-abnote') ? document.querySelector('#partHow .gc-abnote').textContent : null
    } : null
  }));
}

async function checkHow(R, id, label) {
  const p = PART(id), k = KIND(p), sh = partShape(p), info = await pickerInfo(R.page);
  R.check(!info.howHidden, `[${label}] how-box hidden after choosing ${id}`);
  const h = info.how || {};
  R.check(h.title === T('gc.how.title', { part: p.label.ko }), `[${label}] how title "${h.title}"`);
  R.check(h.shape === T('gc.how.shape', { p: sh.p, u: sh.u, n: partItems(p), min: minText(p) }), `[${label}] how shape "${h.shape}"`);
  R.check(h.todo === TX(HOW_KEY[k]), `[${label}] how text for ${k}: "${h.todo}"`);
  R.check(JSON.stringify(h.order) === JSON.stringify(orderExpect(k)), `[${label}] reading order ${JSON.stringify(h.order)} (expected ${JSON.stringify(orderExpect(k))})`);
  R.check(k === 'main' ? h.ab === null : h.ab === T('gc.how.abNote'), `[${label}] A·B note for ${k}: ${h.ab}`);
}

async function checkPicker(R, o) {   // o = { gate, selected, label }
  const info = await pickerInfo(R.page);
  const pilot = PARTS.filter(p => p.pilot), main = PARTS.filter(p => !p.pilot);
  const groups = o.gate
    ? [{ k: T('gc.part.gPilot'), sub: T('gc.part.gPilotSub'), cards: pilot.map(cardExpect) }, { k: T('gc.part.gMain'), sub: T('gc.part.gMainSub'), cards: main.map(cardExpect) }]
    : [{ k: null, sub: null, cards: main.map(cardExpect) }];
  R.check(info.groups.length === groups.length, `[${o.label}] ${info.groups.length} Part groups (expected ${groups.length})`);
  groups.forEach((g, gi) => {
    const got = info.groups[gi] || { cards: [] };
    R.check(got.k === g.k && got.sub === g.sub, `[${o.label}] group ${gi + 1} heading "${got.k}" / "${got.sub}" (expected "${g.k}" / "${g.sub}")`);
    R.check(got.cards.map(c => c.id).join() === g.cards.map(c => c.id).join(), `[${o.label}] group ${gi + 1} cards ${got.cards.map(c => c.id)} (expected ${g.cards.map(c => c.id)})`);
    g.cards.forEach(c => {
      const gc = got.cards.find(x => x.id === c.id);
      if (!gc) return;
      R.check(gc.top === c.top && gc.n === c.n && gc.sub === c.sub, `[${o.label}] card ${c.id}: "${gc.top}" · "${gc.n}" · "${gc.sub}" (expected "${c.top}" · "${c.n}" · "${c.sub}")`);
      R.check(gc.pressed === String(c.id === o.selected), `[${o.label}] card ${c.id} aria-pressed ${gc.pressed} (selected ${o.selected || 'none'})`);
    });
  });
  R.check(o.selected ? !info.howHidden : info.howHidden, `[${o.label}] how-box ${info.howHidden ? 'hidden' : 'shown'} with selection "${o.selected || ''}"`);
}

async function fillProfile(R) {
  const page = R.page;
  await page.fill('#evName', 'E2E 검증자');
  const fields = await page.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#profileFields .seg[data-field="${f}"] button >> nth=${(i + 1) % 3}`);
  if (await page.$('#evConsent')) await page.check('#evConsent');
}

function startUrl(o) {
  const q = new URLSearchParams();
  if (BACKEND) q.set('test', '1'); else q.set('preview', SET);
  q.set('reset', '1');
  q.set('src', 'e2e');
  if (o.urlPart) q.set('part', o.urlPart);
  if (o.apattern === 0 || o.apattern === 1) q.set('apattern', String(o.apattern));
  return `${BASE}/gc/?${q}`;
}

// intro → eligibility → profile → (all-cards tour) → chosen Part → start; returns the session's first state
async function intro(R, o) {   // o = { part, urlPart, apattern, tour }
  const page = R.page;
  await page.goto(startUrl(o));
  await page.waitForSelector('#eligCard');
  await page.waitForFunction(() => window.GC_DATA && window.__GC_APP__);
  const setNow = await page.evaluate(() => window.GC_DATA.set_id);
  if (!R.check(setNow === SET, `the page runs set ${setNow}, not ${SET}${BACKEND ? ' — the server\'s cases/active.json gc_set must be ' + SET : ''}`)) throw new Error('wrong set');
  const banner = await page.$eval('#testBanner', e => (e.hidden ? '' : e.textContent));
  R.check(banner === T(BACKEND ? 'gc.banner.test' : 'gc.banner.preview'), `test banner "${banner}"`);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await sleep(150);
  await checkPicker(R, { gate: R.gate.pilot, selected: o.urlPart || '', label: 'intro' });
  await checkScreen(R, 'intro');
  if (o.tour) {
    await shot(R, 'intro', true);
    for (const p of PARTS) {
      await page.click(`.part-card[data-part="${p.id}"]`);
      await checkHow(R, p.id, `how ${p.id}`);
      await checkPicker(R, { gate: true, selected: p.id, label: `picked ${p.id}` });
    }
    await shot(R, 'intro_how_last');
  }
  await fillProfile(R);
  if (!o.urlPart || o.tour) await page.click(`.part-card[data-part="${o.part}"]`);
  await checkHow(R, o.part, 'intro how');
  if (o.tour) await shot(R, 'intro_filled', true);
  await sleep(200);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  return sessionStarted(R, o);
}

async function sessionStarted(R, o) {
  const s = await S(R.page);
  const p = PART(o.part), kind = KIND(p);
  R.check(s.part === o.part, `session Part ${s.part} (expected ${o.part})`);
  R.check(s.set_id === SET && s.gcSet === SET, `session set ${s.set_id} / data ${s.gcSet}`);
  R.check(s.is_test === true, `is_test ${s.is_test}`);
  R.check(s.preview === !BACKEND, `preview flag ${s.preview}`);
  R.check(s.nItems === partItems(p), `${s.nItems} judgments in Part ${o.part} (expected ${partItems(p)})`);
  R.check(p.sequences.some(seq => JSON.stringify(seq) === JSON.stringify(s.order)), `order ${JSON.stringify(s.order)} is not a sequence of Part ${o.part}`);
  if (kind === 'main') R.check(s.audit_pattern === null, `main Part has audit_pattern ${s.audit_pattern}`);
  else if (o.apattern === 0 || o.apattern === 1) R.check(s.audit_pattern === o.apattern && s.audit_pattern_source === 'test', `?apattern=${o.apattern}: pattern ${s.audit_pattern} (${s.audit_pattern_source})`);
  else if (BACKEND) R.check((s.audit_pattern === 0 || s.audit_pattern === 1) && s.audit_pattern_source === 'server', `server pattern ${s.audit_pattern} (${s.audit_pattern_source})`);
  else R.check(s.audit_pattern === s.seq_index % 2 && s.audit_pattern_source === 'seq', `pattern ${s.audit_pattern} (${s.audit_pattern_source}) for seq ${s.seq_index}`);
  return { part: o.part, kind, pattern: s.audit_pattern, order: s.order, sessionId: s.session_id, seq: s.seq_index, ans: {}, opened: {}, k: 0, prefCount: { A: 0, B: 0, same: 0 },
    expOrd: expOrd(s.order), groupsSeen: 0 };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Item screens
// ---------------------------------------------------------------------------------------------------------------------------
async function stepIds(page) { return page.evaluate(() => Array.from(document.querySelectorAll('ol.gc-steps > li')).map(li => li.id)); }

async function checkUnitIntro(R, s, kind, label) {
  const r = await R.page.evaluate(() => ({
    howto: (document.querySelector('.gc-howto .gc-howto-k') || {}).textContent || '',
    order: Array.from(document.querySelectorAll('.gc-howto .gc-order li')).map(li => li.textContent),
    next: (document.querySelector('#dock [data-act="next"]') || {}).textContent
  }));
  const key = kind === 'rater_compare' ? 'gc.unit.howtoRcHtml' : kind === 'audit_compare' ? 'gc.unit.howtoAcHtml' : 'gc.unit.howtoHtml';
  R.check(r.howto === TX(key), `[${label}] unit how-to "${r.howto}"`);
  R.check(JSON.stringify(r.order) === JSON.stringify(orderExpect(kind)), `[${label}] unit reading order ${JSON.stringify(r.order)}`);
  R.check(r.next === T('gc.dock.start'), `[${label}] unit start button "${r.next}"`);
  await checkScreen(R, label);
}

// Combination groups (set v6~, PI 2026-12-05): the steps are group by group — group 1 (intro, then every answer in session order with
// its PER_BLOCK judgments of that group) → group 2 → …; every judgment exactly once; the items of an answer in one group share one
// combination; the item ordinal = its place on the screen.
async function checkGroupOrder(R, sess, label) {
  const steps = await R.page.evaluate(() => window.__GC_APP__.steps().map(x => ({ u: x.u, i: x.i, g: x.g || 0 })));
  const got = [], seen = new Set(), bad = [];
  let g = 0;
  steps.forEach((st, n) => {
    if (st.i < 0) { if (!(st.g > g)) bad.push(`intro ${n} group ${st.g} after ${g}`); g = st.g; got.push('G' + st.g); return; }
    const it = G.units[sess.order[st.u]].items[st.i];
    if (it.group !== st.g || st.g !== g) bad.push(`step ${n}: ${it.id} group ${it.group} under ${g}`);
    if (seen.has(it.id)) bad.push(`twice ${it.id}`);
    seen.add(it.id);
    got.push(st.u + ':' + it.combo);
  });
  const groups = Array.from(new Set(sess.order.flatMap(k => G.units[k].items.map(it => it.group)))).sort((a, b) => a - b);
  const want = [];
  groups.forEach(gg => {
    want.push('G' + gg);
    sess.order.forEach((k, u) => G.units[k].items.filter(it => it.group === gg).forEach(it => want.push(u + ':' + it.combo)));
  });
  R.check(!bad.length, `[${label}] group order: ${bad.slice(0, 3).join('; ')}`);
  R.check(JSON.stringify(got) === JSON.stringify(want), `[${label}] steps ${got.slice(0, 8).join(',')}… (expected ${want.slice(0, 8).join(',')}…)`);
  R.check(seen.size === partItems(PART(sess.part)), `[${label}] ${seen.size} judgments on screen of ${partItems(PART(sess.part))}`);
  // every answer: PER_BLOCK judgments in every group, all of one combination (its own combination number may differ from the group)
  sess.order.forEach((k, u) => groups.forEach(gg => {
    const its = G.units[k].items.filter(it => it.group === gg);
    R.check(its.length === PER_BLOCK, `[${label}] answer ${u + 1} has ${its.length} judgments in group ${gg} (expected ${PER_BLOCK})`);
    R.check(new Set(its.map(it => it.combo)).size === 1, `[${label}] answer ${u + 1}: group ${gg} mixes combinations`);
  }));
  R.check(groups.length === 3 && groups.join() === '1,2,3', `[${label}] groups ${groups.join()}`);
}

async function checkGroupIntro(R, s, sess, label) {
  const r = await R.page.evaluate(() => ({
    howto: (document.querySelector('.gc-howto .gc-howto-k') || {}).textContent || '',
    order: Array.from(document.querySelectorAll('.gc-howto .gc-order li')).map(li => li.textContent),
    next: (document.querySelector('#dock [data-act="next"]') || {}).textContent,
    pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(p => p.textContent),
    h1: (document.querySelector('#main h1') || {}).textContent,
    rows: Array.from(document.querySelectorAll('#main .gc-grp-combos .gc-combo')).map(a => ({
      head: (a.querySelector('.cc-no') || {}).textContent, drugs: Array.from(a.querySelectorAll('.drug b')).map(b => b.textContent) })),
    counts: document.querySelectorAll('#main .gc-cnt').length, pt: !!document.querySelector('#main .gc-pt'),
    lead: (document.querySelector('#main p.lead') || {}).textContent || '',
    seen: Array.from(document.querySelectorAll('#main .notice.info')).map(n => n.textContent),
    dockMsg: (document.querySelector('#dock .dock-msg') || {}).textContent || '', dockKicker: (document.querySelector('#dock .dock-kicker') || {}).textContent || '',
    top: (document.getElementById('topbarProgress') || {}).textContent || ''
  }));
  const groups = Array.from(new Set(sess.order.flatMap(k => G.units[k].items.map(it => it.group)))).sort((a, b) => a - b);
  const gi = groups.indexOf(s.g) + 1, ords = Object.entries(sess.expOrd).filter(([id]) => ITEM[id].group === s.g).map(([, n]) => n);
  R.check(r.pills[0] === T('gc.grp.pill', { g: gi, n: groups.length }), `[${label}] group pill "${r.pills[0]}"`);
  // progress only as the range of judgments ('판정 a–b / 36'); no count of judgments per group or per combination anywhere (PI 2026-12-05)
  R.check(r.pills[1] === T('gc.unit.range', { a: Math.min(...ords), b: Math.max(...ords), total: partItems(PART(sess.part)) }), `[${label}] range pill "${r.pills[1]}"`);
  R.check(r.h1 === T('gc.grp.h1', { g: gi }), `[${label}] group h1 "${r.h1}"`);
  R.check(r.lead === TX('gc.grp.leadHtml', { p: G.units[sess.order[0]].patient, u: sess.order.length }), `[${label}] group lead "${r.lead}"`);
  R.check(r.dockKicker === T('gc.grp.pill', { g: gi, n: groups.length }) && r.dockMsg === TX('gc.dock.grpMsgHtml'), `[${label}] dock "${r.dockKicker}" "${r.dockMsg}"`);
  R.check(r.top === T('gc.top.grp', { g: gi, n: groups.length }) + ' · ' + T('gc.top.start'), `[${label}] top bar "${r.top}"`);
  const want = sess.order.map((key, u) => {
    const c = G.units[key].items.find(it => it.group === s.g).combo;
    return { head: T('gc.grp.row', { u: u + 1, loc: T('gc.combo.n', { n: c }) }), drugs: rxDrugs(key, c) };
  });
  R.check(JSON.stringify(r.rows) === JSON.stringify(want), `[${label}] regimens ${JSON.stringify(r.rows).slice(0, 200)} (expected ${JSON.stringify(want).slice(0, 200)})`);
  R.check(r.counts === 0, `[${label}] per-combination counts shown (${r.counts})`);
  if (gi === 1) {
    const key = sess.kind === 'rater_compare' ? 'gc.unit.howtoRcHtml' : sess.kind === 'audit_compare' ? 'gc.unit.howtoAcHtml' : 'gc.unit.howtoHtml';
    R.check(r.howto === TX(key), `[${label}] how-to "${r.howto}"`);
    R.check(JSON.stringify(r.order) === JSON.stringify(orderExpect(sess.kind)), `[${label}] reading order ${JSON.stringify(r.order)}`);
    R.check(r.pt, `[${label}] no patient card on the first group`);
    // a patient seen in the previous Part (a continuation): the same CDSS answers there → 'same', never 'a different CDSS answer'
    const pat = G.units[sess.order[0]].patient, outOf = (k) => G.units[k].out || k;
    let wantSeen = [];
    if (sess.prevOrder && sess.prevOrder.some(k => G.units[k].patient === pat)) {
      const prevOuts = sess.prevOrder.map(outOf), mine = sess.order.filter(k => G.units[k].patient === pat).map(outOf);
      const same = mine.filter(x => prevOuts.includes(x)).length;
      // the same answers: also whether their numbers (the presentation order of each Part, assigned separately) are the same
      const sameNo = prevOuts.slice(-mine.length).join('|') === mine.join('|');
      wantSeen = [TX(same === mine.length ? (sameNo ? 'gc.seen.prevSameNoHtml' : 'gc.seen.prevSameHtml') : same ? 'gc.seen.prevSomeHtml' : 'gc.seen.prevHtml')];
      // the two pilot Parts show the same patient and the same four answers
      if (PART(sess.part).pilot) R.check(same === mine.length && mine.length === 4, `[${label}] pilot Parts: ${same} of ${mine.length} answers as in the previous Part`);
    }
    R.check(JSON.stringify(r.seen) === JSON.stringify(wantSeen), `[${label}] notes ${JSON.stringify(r.seen)} (expected ${JSON.stringify(wantSeen)})`);
  } else R.check(!r.howto && !r.pt && !r.seen.length, `[${label}] how-to / patient card / note repeated on group ${gi}`);
  R.check(r.next === T('gc.dock.start'), `[${label}] start button "${r.next}"`);
  await checkScreen(R, label);
}

// every item of a grouped Part: '답변 u · 조합 c' pill, ① title, ① drugs = that combination; the evidence of every shown AI as
// markers in its reasoning (one per reference, none as a list)
async function checkItemHead(R, s, it, label) {
  const r = await R.page.evaluate(() => ({
    top: (document.getElementById('topbarProgress') || {}).textContent || '',
    topCut: (() => { const e = document.getElementById('topbarProgress'); return e ? e.scrollWidth - e.clientWidth : 0; })(),
    kicker: (document.querySelector('#dock .dock-kicker > span') || {}).textContent || '',
    pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(p => p.textContent),
    h: ((document.querySelector('#gcS1h') || {}).textContent || ''),
    drugs: Array.from(document.querySelectorAll('#gcStep1 > .card > .cc-drugs .drug b, #gcStep1 .cc-drugs .drug b')).map(b => b.textContent)
  }));
  const loc = T('gc.combo.n', { n: it.combo });
  R.check(r.pills[0] === T('gc.grp.row', { u: s.u + 1, loc }), `[${label}] answer pill "${r.pills[0]}"`);
  const groups = Array.from(new Set(s.order.flatMap(k => G.units[k].items.map(x => x.group)))).sort((a, b) => a - b), total = s.nItems;
  R.check(r.top === T('gc.top.grp', { g: groups.indexOf(it.group) + 1, n: groups.length }) + ' · ' + T('gc.top.item', { k: s.k, total }), `[${label}] top bar "${r.top}"`);
  R.check(r.topCut <= 1, `[${label}] top bar text cut off (${r.topCut}px): "${r.top}"`);
  R.check(r.kicker === T('gc.dock.kicker', { n: s.k, total }), `[${label}] dock kicker "${r.kicker}"`);
  R.check(r.h.endsWith(T('gc.ans.titleT', { u: s.u + 1, loc })), `[${label}] ① title "${r.h}"`);
  const want = rxDrugs(s.order[s.u], it.combo);
  R.check(JSON.stringify(r.drugs.slice(0, want.length)) === JSON.stringify(want), `[${label}] ① drugs ${JSON.stringify(r.drugs)} (expected ${JSON.stringify(want)})`);
}
async function checkMarkers(R, it, label) {
  const kind = itemKind(it);
  const refsOf = (x) => (x && Array.isArray(x.refs) ? x.refs.length : 0);
  const want = (it.raters || [it.rater]).reduce((a, x) => a + refsOf(x), 0) + (kind === 'rater_compare' ? 0 : (it.audits || []).reduce((a, x) => a + refsOf(x), 0));
  const r = await R.page.evaluate(() => ({
    n: document.querySelectorAll('#main .gc-refmk').length, lists: document.querySelectorAll('#main .gc-refs').length,
    inWhy: Array.from(document.querySelectorAll('#main .gc-refmk')).every(b => !!b.closest('.gc-why')),
    kinds: Array.from(document.querySelectorAll('#main .gc-refmk')).map(b => b.getAttribute('data-kind')),
    paras: Array.from(document.querySelectorAll('#main .gc-why')).filter(p => p.querySelector('.gc-refmk')).map(p => ({
      marks: Array.from(p.querySelectorAll('.gc-refmk')).map(b => ({ k: b.getAttribute('data-kind'), t: (b.querySelector('.gc-mk-k') || {}).textContent || '' })),
      lang: Array.from(p.querySelectorAll('.gc-mks')).map(x => x.getAttribute('lang'))
    }))
  }));
  R.check(r.n === want, `[${label}] ${r.n} evidence markers (expected ${want})`);
  R.check(r.lists === 0, `[${label}] a reference list is still shown (${r.lists})`);
  R.check(r.inWhy, `[${label}] an evidence marker outside the reasoning text`);
  R.check(r.kinds.every(k => ['guide', 'answer', 'crit', 'patient', 'other'].includes(k)), `[${label}] marker kinds ${r.kinds.join(',')}`);
  // one reasoning per shown AI holds exactly that AI's references (kinds as the app names them)
  const lists = (it.raters || [it.rater]).concat(kind === 'rater_compare' ? [] : (it.audits || [])).map(x => (x && Array.isArray(x.refs) ? x.refs : []));
  const sig = (ks) => ks.slice().sort().join(',');
  const wantSigs = lists.filter(l => l.length).map(l => sig(l.map(refKindT))).sort(), gotSigs = r.paras.map(p => sig(p.marks.map(m => m.k))).sort();
  R.check(JSON.stringify(gotSigs) === JSON.stringify(wantSigs), `[${label}] marker kinds per reasoning ${JSON.stringify(gotSigs)} (expected ${JSON.stringify(wantSigs)})`);
  // labels: a kind once in a reasoning = its name; several = 'name 1', 'name 2', … in reading (DOM) order; a quote of the CDSS answer is
  // '답변 인용' — never 'CDSS 답변 …', the screen's name of an answer; the marker labels are in the screen language
  const bad = [];
  r.paras.forEach((p, n) => {
    const per = {}, seen = {};
    p.marks.forEach(m => { per[m.k] = (per[m.k] || 0) + 1; });
    p.marks.forEach(m => {
      seen[m.k] = (seen[m.k] || 0) + 1;
      const lab = T('gc.mk.' + m.k), w = per[m.k] > 1 ? T('gc.mk.nth', { k: lab, n: seen[m.k] }) : lab;
      if (m.t !== w) bad.push(`reasoning ${n + 1}: ${m.k} "${m.t}" (expected "${w}")`);
      if (/^CDSS 답변/.test(m.t)) bad.push(`reasoning ${n + 1}: label "${m.t}"`);
    });
    if (p.lang.some(l => l !== 'ko')) bad.push(`reasoning ${n + 1}: marker lang ${p.lang.join(',')}`);
  });
  R.check(!bad.length, `[${label}] marker labels: ${bad.slice(0, 4).join('; ')}`);
}

// the progress beacon (GC_Sessions.FurthestUnit / FurthestItem) on the first arrival at a group intro = the last judgment before it
// (an intro belongs to no answer, so it never resets the item to 0)
async function checkFurthestAtGroup(R, sess, s, label) {
  const f = await R.page.evaluate(() => JSON.parse(JSON.stringify(window.__GC_APP__.state().furthest || null)));
  const prev = lastBefore(sess, s.g), wantItem = prev ? prev[1] : 0, wantUnit = prev ? unitPos(sess.order, ITEM[prev[0]]) : 1;
  R.check(!!f && f.rank === s.stepIdx + 1 && f.item === wantItem && f.unit === wantUnit,
    `[${label}] furthest ${JSON.stringify(f)} (expected rank ${s.stepIdx + 1}, unit ${wantUnit}, item ${wantItem})`);
}

// [이전] on a group intro (group ≥ 2) → the last judgment of the group before, answered as before; a reload there resumes it;
// [다음] → the same group intro again (nothing re-asked)
async function navAcrossGroup(R, sess, s, label) {
  const page = R.page, prev = lastBefore(sess, s.g);
  if (!R.check(!!prev, `[${label}] no judgment before group ${s.g}`)) return;
  await sleep(520);
  const back = await page.$('#dock [data-act="back"]');
  if (!R.check(!!back, `[${label}] no [이전] on the group intro`)) return;
  await back.click();
  await page.waitForFunction(b => window.__GC_APP__.state().stepIdx !== b, s.stepIdx, { timeout: 8000 });
  const p = await S(page);
  R.check(p.screen === 'eval' && p.stepIdx === s.stepIdx - 1 && p.itemId === prev[0] && p.k === prev[1],
    `[${label}] [이전] → step ${p.stepIdx} ${p.itemId} #${p.k} (expected step ${s.stepIdx - 1} ${prev[0]} #${prev[1]})`);
  R.check(!!(p.j && p.j.answered_at), `[${label}] the judgment before the intro is not answered after [이전]`);
  await checkItemHead(R, p, ITEM[prev[0]], `${label} item`);
  await resumeCheck(R, `${label} reload`);
  await clickNext(R, `${label} next`);
  const q = await S(page);
  R.check(q.screen === 'eval' && q.stepIdx === s.stepIdx && q.i < 0 && q.g === s.g, `[${label}] [다음] → step ${q.stepIdx} i ${q.i} g ${q.g} (expected the group ${s.g} intro, step ${s.stepIdx})`);
  await checkGroupIntro(R, q, sess, `${label} intro again`);
}

// columns A / B of the pair step: identity, badge, heading; the grid has two columns on tablets / wide screens, else A above B
async function checkPair(R, it, sess, label) {
  const kind = itemKind(it), rc = kind === 'rater_compare', step = rc ? '#gcStep2' : '#gcStep3';
  const got = await R.page.evaluate((step) => ['pa', 'pb'].map(c => {
    // the reasoning text without its evidence markers (tracks sets put them inside .gc-why)
    const bare = (el) => { const x = el.cloneNode(true); x.querySelectorAll('.gc-mks, .gc-refmk, .gc-mk-lead').forEach(e => e.remove()); return x.textContent; };
    const col = document.querySelector(step + ' .gc-col.' + c);
    if (!col) return null;
    const why = col.querySelector('.gc-why');
    const vd = col.querySelector('.gc-col-head .vd'), mk = col.querySelector('.gc-col-head .mk');
    return { h3: col.querySelector('.gc-col-head h3').textContent, badge: col.querySelector('.gc-col-head .gc-ab').textContent,
      vd: vd ? (vd.className.match(/v-(\S+)/) || [])[1] : null, mk: mk ? (mk.className.match(/mk (\S+)/) || [])[1] : null,
      cls: col.className, why: why ? (bare(why) || null) : null, rect: col.getBoundingClientRect().toJSON(),
      q: col.parentElement && col.parentElement.classList.contains('gc-pcol') ? Array.from(col.parentElement.querySelectorAll('.gc-qs')).map(x => x.id) : null };
  }), step);
  const vw = await R.page.evaluate(() => window.innerWidth);
  if (!R.check(got[0] && got[1], `[${label}] pair columns missing in ${step}`)) return;
  ['A', 'B'].forEach((pos, n) => {
    const g = got[n], idx = idxAt(it, pos, sess.pattern);
    R.check(g.badge === pos && g.h3 === T(rc ? 'gc.rc.name' : 'gc.ac.name', { p: pos }), `[${label}] column ${pos} header "${g.badge}" "${g.h3}"`);
    if (rc) {
      const r = it.raters[idx], o = it.raters[1 - idx];
      const want = ws(screenTerms(r.reason) || '—');
      R.check(g.vd === r.verdict, `[${label}] column ${pos} verdict ${g.vd} (expected raters[${idx}] ${r.verdict})`);
      if (want !== ws(screenTerms(o.reason) || '—')) R.check(ws(g.why) === want, `[${label}] column ${pos} shows the wrong AI rater (expected raters[${idx}], pattern ${sess.pattern}, left ${it.left})`);
    } else {
      const a = it.audits[idx], o = it.audits[1 - idx];
      const want = ws(screenTerms(a.explanation)) || (MARKKEY(a.mark) === 'ok' ? null : '—');
      const other = ws(screenTerms(o.explanation)) || (MARKKEY(o.mark) === 'ok' ? null : '—');
      R.check(g.mk === MARKKEY(a.mark) && g.cls.includes('gc-audit ' + MARKKEY(a.mark)), `[${label}] column ${pos} mark ${g.mk} (expected audits[${idx}] ${a.mark})`);
      if (want !== other || a.mark !== o.mark) R.check((g.why === null ? null : ws(g.why)) === want, `[${label}] column ${pos} shows the wrong AI audit (expected audits[${idx}], pattern ${sess.pattern}, left ${it.left})`);
      R.check(JSON.stringify(g.q) === JSON.stringify([n === 0 ? 'gcQ2' : 'gcQ3']), `[${label}] question under column ${pos}: ${JSON.stringify(g.q)}`);
    }
  });
  const a = got[0].rect, b = got[1].rect;
  if (pairCols(vw) === 2) R.check(a.x + a.width <= b.x + 1 && Math.abs(a.y - b.y) < 2, `[${label}] ${vw} px: columns A/B not side by side (${Math.round(a.x)},${Math.round(a.y)} / ${Math.round(b.x)},${Math.round(b.y)})`);
  else R.check(a.y + a.height <= b.y + 1 && Math.abs(a.x - b.x) < 2, `[${label}] ${vw} px: column A not above column B`);
  if (rc) {
    const agree = await R.page.$eval('#gcStep2 .gc-agree', e => e.className + '|' + e.textContent).catch(() => '');
    R.check(agree === `gc-agree ${rcDiffer(it) ? 'diff' : 'same'}|${T(rcDiffer(it) ? 'gc.rc.diff' : 'gc.rc.same')}`, `[${label}] same/different badge "${agree}"`);
  }
}

async function qTag(page, id) { return page.$eval(`#${id} .gc-q-tag`, e => e.textContent).catch(() => null); }
async function pressed(page, sel) { return page.$$eval(sel, els => els.filter(e => e.getAttribute('aria-pressed') === 'true').length); }
async function reasonIds(page, box, attr) { return page.$$eval(`${box} [${attr}]`, (els, a) => els.map(e => e.getAttribute(a)), attr); }

// '기타' first (its field gets focus; [다음] is blocked until it has text), then the other reasons
async function pickReasons(R, box, attr, codes, otherId, otherText, walk, hint, label, staleText) {
  const page = R.page;
  if (codes.includes('other')) {
    await page.click(`${box} [${attr}="other"]`);
    const f = await page.evaluate(id => !!document.activeElement && document.activeElement.id === id, otherId);
    R.check(f, `[${label}] '기타' did not move focus to #${otherId}`);
    const val = await page.$eval('#' + otherId, e => e.value).catch(() => null);
    if (staleText) {
      if (val === staleText) R.xfail('pref-other-stale', `[${label}] the '기타' text typed for the other side ("${staleText}") reappears after changing the preferred side`);
      else R.ok();
    }
    if (walk && !val) await blocked(R, 'gc.err.other', null, '#' + otherId, hint, label);
    await page.fill('#' + otherId, otherText);
  }
  for (const c of codes) if (c !== 'other') await page.click(`${box} [${attr}="${c}"]`);
}

async function answerQ1(R, it, q1, walk, label, lockCheck) {
  const page = R.page, hint = T('gc.dock.hintQ1');
  if (q1.agree) { await page.click('#gcQ1 [data-q1="1"]'); return; }
  await page.click('#gcQ1 [data-q1="0"]');
  if (walk) await blocked(R, 'gc.err.q1verdict', null, '#gcQ1 [data-q1v]', hint, label);
  const vopts = await page.$$eval('#gcQ1 [data-q1v]', els => els.map(e => e.getAttribute('data-q1v')));
  const wantV = ['same'].concat(GC_CONFIG.VERDICTS.map(v => v.id).filter(id => id !== it.rater.verdict));
  R.check(JSON.stringify(vopts) === JSON.stringify(wantV), `[${label}] 질문 1 verdict options ${vopts} (expected ${wantV})`);
  await page.click(`#gcQ1 [data-q1v="${q1.verdict}"]`);
  if (walk) await blocked(R, 'gc.err.q1reason', null, '#gcQ1 [data-q1r]', hint, label);
  const ids = await reasonIds(page, '#gcQ1', 'data-q1r');
  R.check(JSON.stringify(ids) === JSON.stringify(raterReasons(it).map(r => r.id)), `[${label}] 질문 1 reasons ${ids}`);
  if (lockCheck) await lockCheck('질문 1 not complete');
  await pickReasons(R, '#gcQ1', 'data-q1r', q1.reasons, 'gcQ1o', q1.other, walk, hint, label);
}

async function answerAudit(R, it, a, plan, q, walk, hint, errKey, errVars, label) {   // q = 2 (A / the only audit) or 3 (B)
  const page = R.page, box = '#gcQ' + q;
  await page.click(`${box} [data-q${q}="${plan.agree ? 1 : 0}"]`);
  if (plan.agree) return;
  if (walk) await blocked(R, errKey, errVars, `${box} [data-q${q}r]`, hint, label);
  const ids = await reasonIds(page, box, `data-q${q}r`);
  R.check(JSON.stringify(ids) === JSON.stringify(auditReasons(it, a).map(r => r.id)), `[${label}] reasons of ${box} ${ids} (audit mark ${a.mark}${changed(it, a) ? ', changed' : ''})`);
  await pickReasons(R, box, `data-q${q}r`, plan.reasons, `gcQ${q}o`, plan.other, walk, hint, label);
}

// '어느 쪽이 더 낫습니까?': (walk) the other side first with a reason (+ '기타' text), then the planned side → its reasons are cleared
async function answerPref(R, it, plan, qno, walk, label) {
  const page = R.page, hint = T('gc.dock.hintQn', { q: qno });
  const cur = (await S(page)).j.pref;
  let stale = null;
  if (walk && !cur) {
    await blocked(R, 'gc.err.pref', { q: qno }, '#gcQP [data-pref]', hint, label);
    const other = plan.pref === 'A' ? 'B' : 'A';
    await page.click(`#gcQP [data-pref="${other}"]`);
    const ids0 = await reasonIds(page, '#gcQP', 'data-prefr');
    R.check(JSON.stringify(ids0) === JSON.stringify(prefList(it, other).map(r => r.id)), `[${label}] preference reasons for ${other}: ${ids0}`);
    await page.click(`#gcQP [data-prefr="${ids0[0]}"]`);
    if (plan.prefReasons.includes('other')) {
      await page.click('#gcQP [data-prefr="other"]');
      stale = `다른 쪽 기타 ${label}`;
      await page.fill('#gcQPo', stale);
    }
    R.check(await pressed(page, '#gcQP [data-prefr]') >= 1, `[${label}] preference reason not pressed`);
    await page.click(`#gcQP [data-pref="${plan.pref}"]`);
    const s = await S(page);
    R.check(s.j.pref === plan.pref && s.j.pref_reasons.length === 0 && await pressed(page, '#gcQP [data-prefr]') === 0,
      `[${label}] changing the preferred side ${other} → ${plan.pref} did not clear its reasons (${JSON.stringify(s.j.pref_reasons)})`);
  } else if (cur !== plan.pref) await page.click(`#gcQP [data-pref="${plan.pref}"]`);
  const ids = await reasonIds(page, '#gcQP', 'data-prefr');
  R.check(JSON.stringify(ids) === JSON.stringify(prefList(it, plan.pref).map(r => r.id)), `[${label}] preference reasons for ${plan.pref}: ${ids} (expected ${prefList(it, plan.pref).map(r => r.id)})`);
  const head = await page.$eval('#gcQPrK', e => e.textContent).catch(() => '');
  const nm = itemKind(it) === 'rater_compare' ? 'gc.rc.name' : 'gc.ac.name';
  const wantHead = plan.pref === 'same' ? T('gc.pref.whySame') : T('gc.pref.whyBetter', { x: T(nm, { p: plan.pref }) });
  R.check(head.startsWith(wantHead), `[${label}] preference reasons heading "${head}"`);
  if (walk) await blocked(R, 'gc.err.prefreason', { q: qno }, '#gcQP [data-prefr]', hint, label);
  await pickReasons(R, '#gcQP', 'data-prefr', plan.prefReasons, 'gcQPo', plan.prefOther, walk, hint, label, stale);
}

async function pressedSnapshot(page) {
  return page.evaluate(() => ({
    pressed: Array.from(document.querySelectorAll('#main [aria-pressed="true"]')).map(b => Array.from(b.attributes)
      .filter(a => a.name.startsWith('data-')).map(a => a.name + '=' + a.value).join(',')).sort(),
    other: Array.from(document.querySelectorAll('#main textarea.gc-other')).map(t => t.id + '=' + t.value).sort(),
    steps: Array.from(document.querySelectorAll('ol.gc-steps > li')).map(li => li.id)
  }));
}
// site gc-v7.0: a page that finds a session in progress (eval / final) first asks '하던 검증이 있습니다' — eyebrow, title, the session
// line ('M월 D일에 시작한 <Part> · 판정 done/total 완료', never the evaluator's name), 「이어서 하기」 with where it resumes,
// 「처음부터 다시 하기」 and the note; no dock, no progress in the top bar, focus on the title, nothing saved while it shows.
// 「이어서 하기」 then shows the session as it was (no resume toast: that is for the resumes that do not ask).
// want = { where: the sub-line, done, total, part: the session's Part id } — returns false when the question did not come
async function passResumeAsk(R, label, want) {
  const page = R.page;
  const shown = await page.waitForSelector('#resumeAsk', { timeout: 15000 }).then(() => true, () => false);
  if (!R.check(shown, `[${label}] no restart question ('하던 검증이 있습니다') after the reload`)) return false;
  const q = () => page.evaluate(() => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    return { asking: window.__GC_APP__.asking(), eyebrow: tx('#resumeAsk .eyebrow'), h1: tx('#resumeAsk h1'), line: tx('#resumeAsk .gc-resume-line'),
      bt: tx('#resumeBtn .gc-resume-bt'), sub: tx('#resumeBtn .gc-btn-sub'), restart: tx('#restartBtn'), note: tx('#resumeAsk .gc-resume-note'),
      dock: document.getElementById('dock').innerHTML.trim(), top: document.getElementById('topbarProgress').textContent,
      focus: document.activeElement && document.activeElement.id, steps: !!document.querySelector('ol.gc-steps, .gc-picks'),
      raw: localStorage.getItem('gc:state:v2') };
  });
  const a = await q();
  const p = PART(want.part), plab = want.plab || (p ? (typeof p.label === 'object' ? p.label.ko : p.label) : want.part);
  const lineRe = new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${plab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · 판정 ${want.done}/${want.total} 완료$`);
  // the note: a preview session (?preview=, nothing is ever sent) says so instead of 'answers already sent are kept' (review EF3)
  const isPreview = !!(JSON.parse(a.raw || '{}') || {}).preview;
  R.check(a.asking === true && a.eyebrow === T('gc.resume.eyebrow') && a.h1 === T('gc.resume.title') && a.restart === T('gc.resume.restart') &&
    a.note === T(isPreview ? 'gc.resume.notePreview' : 'gc.resume.note'),
    `[${label}] restart question texts ${JSON.stringify([a.asking, a.eyebrow, a.h1, a.restart, a.note, isPreview])}`);
  R.check(lineRe.test(a.line || ''), `[${label}] restart question line "${a.line}" (expected ${lineRe})`);
  R.check(a.bt === T('gc.resume.btn') && a.sub === want.where, `[${label}] 「이어서 하기」 "${a.bt}" / "${a.sub}" (expected "${want.where}")`);
  R.check(!/E2E 검증자/.test(a.line || ''), `[${label}] the evaluator's name on the restart question`);
  R.check(!a.dock && !a.top && !a.steps && a.focus === 'resumeTitle', `[${label}] restart question: dock "${a.dock.slice(0, 40)}" top bar "${a.top}" session screen ${a.steps} focus ${a.focus}`);
  await checkScreen(R, label + ' question');
  await sleep(700);
  R.check((await page.evaluate(() => localStorage.getItem('gc:state:v2'))) === a.raw, `[${label}] the stored session changed while the restart question showed`);
  if (R.shotN < 400 && !R.askShot) { R.askShot = true; await shot(R, label + ' question'); }
  await sleep(150);
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(520);   // the ghost-tap guard (VR2) ignores taps where 「이어서 하기」 was for 450 ms
  return true;
}
// the restart question's resume point for the current step (gc.js resumeWhere) and the judgments confirmed so far, read before a reload
async function askWant(R) {
  const page = R.page, s = await S(page);
  const nextOn = await page.evaluate(() => { const b = document.querySelector('#dock [data-act="next"]'); return !!b && b.getAttribute('aria-disabled') !== 'true'; });
  let where;
  if (s.screen === 'final') where = T('gc.resume.at.final');
  else if (s.i >= 0) where = T('gc.resume.at.item', { n: s.k });
  else if (s.g) where = T('gc.resume.at.group', { g: (await page.evaluate(() => { const A = window.__GC_APP__, st = A.state(), steps = A.steps(); return steps.slice(0, st.stepIdx + 1).filter(x => x.i < 0 && x.g).length; })) });
  else where = T('gc.resume.at.unit', { n: s.u + 1 });
  // every judgment before this one is confirmed in these runs; the open one counts only when it is complete ([다음] enabled) AND was
  // confirmed before (sent_sig — set by [다음]/[이전], gc.js itemsDone): an answer picked on the screen but not confirmed is not counted
  const openConfirmed = s.i >= 0 && await page.evaluate(() => {
    const A = window.__GC_APP__, st = A.state(), step = A.steps()[st.stepIdx];
    const it = step && step.i >= 0 ? window.GC_DATA.units[st.order[step.u]].items[step.i] : null, j = it && st.judgments[it.id];
    return !!(j && j.sent_sig);
  });
  const done = s.screen === 'final' ? s.nItems : (s.i >= 0 ? s.k - 1 + (nextOn && openConfirmed ? 1 : 0) : s.k);
  return { where, done, total: s.nItems, part: s.part };
}

// reload mid-item: the restart question → 「이어서 하기」 → the same item, the same answers (state and screen); optionally with the
// pilot gate closed
async function resumeCheck(R, label, closeGate) {
  const page = R.page;
  await sleep(600);   // 'other' text is saved 400 ms after typing
  const before = await S(page), snap0 = await pressedSnapshot(page), want = await askWant(R);
  if (closeGate) R.gate.pilot = false;
  await page.reload();
  await page.waitForFunction(() => { const s = window.__GC_APP__ && window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 15000 });
  await passResumeAsk(R, label, want);
  const after = await S(page), snap1 = await pressedSnapshot(page);
  if (closeGate) R.check(await page.evaluate(() => window.T2D_FEATURES && window.T2D_FEATURES.gc_pilot === false), `[${label}] the pilot gate is not closed after the reload`);
  R.check(after.stepIdx === before.stepIdx && after.itemId === before.itemId, `[${label}] resumed on ${after.itemId} (step ${after.stepIdx}), not ${before.itemId} (step ${before.stepIdx})`);
  R.check(after.session_id === before.session_id && after.resumes === before.resumes + 1, `[${label}] session ${after.session_id} resumes ${after.resumes}`);
  const keys = ['r_agree', 'r_verdict', 'r_reasons', 'r_other', 'rc_verdict', 'pref', 'pref_reasons', 'pref_other', 'a_agree', 'a_reasons', 'a_other', 'a2_agree', 'a2_reasons', 'a2_other', 'revealed', 'revealed2'];
  const diff = keys.filter(k => JSON.stringify(before.j[k]) !== JSON.stringify(after.j[k]));
  R.check(!diff.length, `[${label}] answers changed by the reload: ${diff.map(k => k + ' ' + JSON.stringify(before.j[k]) + '→' + JSON.stringify(after.j[k])).join('; ')}`);
  R.check(JSON.stringify(snap0) === JSON.stringify(snap1), `[${label}] screen after the reload differs: ${JSON.stringify(snap0)} → ${JSON.stringify(snap1)}`);
  await checkScreen(R, label);
  await shot(R, label);
}

async function driveRC(R, sess, it, k, cfg, label) {
  const page = R.page, plan = planRC(it, k), walk = cfg.walk(k);
  sess.ans[it.id] = plan;
  R.check(JSON.stringify(await stepIds(page)) === JSON.stringify(['gcStep1', 'gcStep2', 'gcQ1', 'gcQP']), `[${label}] RC steps ${await stepIds(page)}`);
  R.check(!(await page.$('#gcAuditSlot, .gc-audit, #gcStep3')), `[${label}] RC item shows an audit`);
  R.check(await qTag(page, 'gcQ1') === T('gc.rcq1.tag') && await qTag(page, 'gcQP') === T('gc.pref.rcTag', { q: '2' }), `[${label}] RC question tags`);
  await checkPair(R, it, sess, label);
  const hint1 = T('gc.dock.hintQ1');
  if (walk) {
    await blocked(R, 'gc.err.rcq1', null, '#gcQ1 [data-rcv]', hint1, label);
    if (k % 2 === 0) {   // out of order: the preference first — the 질문 1 gap still comes first
      await page.click(`#gcQP [data-pref="${plan.pref}"]`);
      await blocked(R, 'gc.err.rcq1', null, '#gcQ1 [data-rcv]', hint1, label + ' pref-first');
    }
  }
  await page.click(`#gcQ1 [data-rcv="${plan.rcv}"]`);
  R.check((await S(page)).j.rc_verdict === plan.rcv && await pressed(page, '#gcQ1 [data-rcv]') === 1, `[${label}] 질문 1 answer not kept`);
  if (cfg.resumeAt === k) await resumeCheck(R, label + ' resume', cfg.closeGateOnResume);
  await answerPref(R, it, plan, '2', walk, label);
  sess.prefCount[plan.pref]++;
}

async function driveAC(R, sess, it, k, cfg, label) {
  const page = R.page, walk = cfg.walk(k), pat = sess.pattern;
  const idxA = idxAt(it, 'A', pat), aA = it.audits[idxA], aB = it.audits[1 - idxA];
  const q1 = planQ1(it, k), pa = planAudit(it, aA, k, 1), pb = planAudit(it, aB, k, 2), pp = planPrefAC(it, k);
  sess.ans[it.id] = { q1, A: pa, B: pb, idxA, ...pp };
  const lockCheck = async (when) => {
    const r = await page.evaluate(() => ({ slot: (document.getElementById('gcAuditSlot') || {}).textContent || null,
      step3: !!document.getElementById('gcStep3'), q: ['gcQ2', 'gcQ3', 'gcQP'].filter(id => document.getElementById(id)) }));
    R.check(r.slot && r.slot.includes(T('gc.ac.title')) && r.slot.includes(T('gc.ac.locked')) && !r.step3 && !r.q.length,
      `[${label}] AC audits not locked (${when}): ${JSON.stringify(r)}`);
  };
  R.check(JSON.stringify(await stepIds(page)) === JSON.stringify(['gcStep1', 'gcStep2', 'gcQ1', 'gcAuditSlot']), `[${label}] AC steps before 질문 1 ${await stepIds(page)}`);
  await lockCheck('before 질문 1');
  R.check(await qTag(page, 'gcQ1') === T('gc.q1.tag'), `[${label}] AC 질문 1 tag`);
  if (walk) await blocked(R, 'gc.err.q1', null, '#gcQ1 [data-q1]', T('gc.dock.hintQ1'), label);
  await answerQ1(R, it, q1, walk, label, walk ? lockCheck : null);
  // 질문 1 complete → both audits open at once
  R.check(JSON.stringify(await stepIds(page)) === JSON.stringify(['gcStep1', 'gcStep2', 'gcQ1', 'gcStep3', 'gcQP']), `[${label}] AC steps after 질문 1 ${await stepIds(page)}`);
  const s1 = await S(page);
  R.check(s1.j.revealed === true && s1.j.revealed2 === true && JSON.stringify(s1.j.pre_audit) === JSON.stringify(s1.j.pre_audit2), `[${label}] AC reveal state ${JSON.stringify([s1.j.revealed, s1.j.revealed2])}`);
  R.check(await qTag(page, 'gcQ2') === T('gc.qa.tag', { q: '2-A', n: 'A' }) && await qTag(page, 'gcQ3') === T('gc.qa.tag', { q: '2-B', n: 'B' }) &&
    await qTag(page, 'gcQP') === T('gc.pref.acTag', { q: '3' }), `[${label}] AC question tags`);
  await checkPair(R, it, sess, label);
  if (cfg.shots(k)) await shot(R, `item${k}_revealed`);
  const hA = T('gc.dock.hintQn', { q: '2-A' }), hB = T('gc.dock.hintQn', { q: '2-B' });
  if (walk && k % 2 === 1) {   // out of order: 질문 2-B first — the 2-A gap still comes first
    await answerAudit(R, it, aB, pb, 3, false, hB, 'gc.err.qareason', { q: '2-B', n: 'B' }, label + ' B-first');
    await blocked(R, 'gc.err.qa', { q: '2-A', n: 'A' }, '#gcQ2 [data-q2]', hA, label + ' B-first');
  }
  if (walk && (await S(page)).j.a_agree === null) await blocked(R, 'gc.err.qa', { q: '2-A', n: 'A' }, '#gcQ2 [data-q2]', hA, label);
  await answerAudit(R, it, aA, pa, 2, walk, hA, 'gc.err.qareason', { q: '2-A', n: 'A' }, label);
  if (cfg.resumeAt === k) await resumeCheck(R, label + ' resume', cfg.closeGateOnResume);
  if ((await S(page)).j.a2_agree === null) {
    if (walk) await blocked(R, 'gc.err.qa', { q: '2-B', n: 'B' }, '#gcQ3 [data-q3]', hB, label);
    await answerAudit(R, it, aB, pb, 3, walk, hB, 'gc.err.qareason', { q: '2-B', n: 'B' }, label);
  }
  await answerPref(R, it, pp, '3', walk, label);
  sess.prefCount[pp.pref]++;
}

async function driveMain(R, sess, it, k, cfg, label) {
  const page = R.page, walk = cfg.walk(k), a = it.audits[0];
  const q1 = planQ1(it, k), pa = planAudit(it, a, k, 1);
  sess.ans[it.id] = { q1, A: pa };
  const lockCheck = async (when) => {
    const r = await page.evaluate(() => ({ slot: (document.getElementById('gcAuditSlot') || {}).textContent || null, step3: !!document.getElementById('gcStep3'), q2: !!document.getElementById('gcQ2') }));
    R.check(r.slot && r.slot.includes(T2('gc.q2.locked')) && !r.step3 && !r.q2, `[${label}] audit not locked (${when}): ${JSON.stringify(r)}`);
  };
  const T2 = (key) => T(key);
  R.check(JSON.stringify(await stepIds(page)) === JSON.stringify(['gcStep1', 'gcStep2', 'gcQ1', 'gcAuditSlot']), `[${label}] main steps before 질문 1 ${await stepIds(page)}`);
  R.check(!(await page.$('.gc-pair-grid, .gc-col, #gcQP')), `[${label}] main item shows a pair / preference`);
  await lockCheck('before 질문 1');
  if (walk) await blocked(R, 'gc.err.q1', null, '#gcQ1 [data-q1]', T('gc.dock.hintQ1'), label);
  await answerQ1(R, it, q1, walk, label, walk ? lockCheck : null);
  R.check(JSON.stringify(await stepIds(page)) === JSON.stringify(['gcStep1', 'gcStep2', 'gcQ1', 'gcStep3', 'gcQ2']), `[${label}] main steps after 질문 1 ${await stepIds(page)}`);
  R.check(await qTag(page, 'gcQ2') === T('gc.q2.tag'), `[${label}] main 질문 2 tag`);
  const au = await page.evaluate(() => {
    const s = document.querySelector('#gcStep3 section.gc-audit'), w = s && s.querySelector('.gc-why');
    let why = null;
    if (w) { const x = w.cloneNode(true); x.querySelectorAll('.gc-mks, .gc-refmk, .gc-mk-lead').forEach(e => e.remove()); why = x.textContent || null; }
    return s ? { cls: s.className, why } : null;
  });
  R.check(au && au.cls.includes('gc-audit ' + MARKKEY(a.mark)), `[${label}] main audit mark ${au && au.cls} (expected ${a.mark})`);
  if (au) R.check(ws(au.why) === (ws(screenTerms(a.explanation)) || (MARKKEY(a.mark) === 'ok' ? '' : '—')), `[${label}] main audit text`);
  if (cfg.resumeAt === k) await resumeCheck(R, label + ' resume', false);
  const h2 = T('gc.dock.hintQ2');
  if (walk) await blocked(R, 'gc.err.q2', null, '#gcQ2 [data-q2]', h2, label);
  await answerAudit(R, it, a, pa, 2, walk, h2, 'gc.err.q2reason', null, label);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Reference pop-ups
// ---------------------------------------------------------------------------------------------------------------------------
async function refButtons(page) {
  return page.evaluate((openGuide) => {
    const chips = Array.from(document.querySelectorAll('#main .gc-src-chip'));
    return Array.from(document.querySelectorAll('#main [data-ref]')).map(b => {
      let type;
      const l = ((b.querySelector('.ev-src') || {}).textContent || '').trim();
      if (b.classList.contains('gc-src-chip')) type = 'src';
      else if (b.classList.contains('gc-src-all')) type = 'srcAll';
      else if (b.classList.contains('gc-refmk')) type = b.getAttribute('data-kind');
      else {
        const o = b.querySelector('.gc-ref-open');
        type = o && o.textContent.replace(/›/g, '').trim() === openGuide ? 'guide' : /^CDSS 답변/.test(l) ? 'answer' : /^환자 기록/.test(l) ? 'patient' : /^채점 항목/.test(l) ? 'crit' : 'other';
      }
      const where = b.closest('.gc-col.pa') ? 'A' : b.closest('.gc-col.pb') ? 'B' : b.closest('.gc-rater') ? 'rater' : b.closest('.gc-audit') ? 'audit' : '';
      return { idx: b.getAttribute('data-ref'), type, where, chipK: chips.indexOf(b), label: l };
    });
  }, T('gc.ref.openGuide'));
}
const REF_ORDER = ['src', 'srcAll', 'guide', 'answer', 'crit', 'patient', 'other'];
function whoName(kind, where) {
  if (where === 'A' || where === 'B') return T(kind === 'rater_compare' ? 'gc.rc.name' : 'gc.ac.name', { p: where });
  if (where === 'rater') return T('gc.rater.who');
  if (where === 'audit') return T('gc.audit.name');
  return '';
}

async function openRefs(R, sess, it, k, mode, label) {
  if (mode === 'none') return;
  const page = R.page, kind = itemKind(it);
  const btns = await refButtons(page);
  if (!R.check(btns.length > 0, `[${label}] no reference buttons`)) return;
  const pick = [];
  const firstOf = (t) => {
    const of = btns.filter(b => b.type === t);
    return of.length ? of[(k + R.refN) % of.length] : null;
  };
  if (mode === 'all') REF_ORDER.forEach(t => { const b = firstOf(t); if (b) pick.push(b); });
  else {
    REF_ORDER.filter(t => !R.refTypes.has(t)).forEach(t => { const b = firstOf(t); if (b) pick.push(b); });
    const extra = btns[(k * 7 + R.refN) % btns.length];
    if (!pick.includes(extra)) pick.push(extra);
  }
  for (const b of pick) await openOneRef(R, sess, it, kind, b, label);
}

async function openOneRef(R, sess, it, kind, b, label) {
  const page = R.page, rec = sess.opened[it.id];
  const how = ['escape', 'backdrop', 'button'][R.refN % 3];
  R.refN++;
  R.refTypes.add(b.type);
  (R.allRefTypes = R.allRefTypes || new Set()).add(b.type + (b.where ? '@' + b.where : ''));
  const sel = `#main [data-ref="${b.idx}"]`;
  await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.setAttribute('data-e2e-opener', '1'); }, sel);
  await page.click(sel);
  await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
  // the sheet / dialog slides in (gc.css gcSheetIn / gcDlgIn, 0.2 s): measure once its animations have finished
  await page.waitForFunction(() => ['refDlg', 'refBackdrop'].every(id => {
    const e = document.getElementById(id);
    return !e || !e.getAnimations || e.getAnimations().every(a => a.playState !== 'running' && !a.pending);
  }), null, { timeout: 4000 }).catch(() => {});
  await sleep(60);
  rec.refs++;
  if (b.type === 'src' || b.type === 'srcAll') rec.source = true;
  const d = await page.evaluate(() => {
    const dlg = document.getElementById('refDlg'), body = document.getElementById('refDlgBody'), who = document.getElementById('refDlgWho');
    const q = body.querySelector('blockquote.gc-rd-quote'), a = document.activeElement;
    return {
      hidden: dlg.hidden, role: dlg.getAttribute('role'), modal: dlg.getAttribute('aria-modal'), lab: dlg.getAttribute('aria-labelledby'),
      nDlg: Array.from(document.querySelectorAll('[role="dialog"], dialog')).filter(x => !x.hidden && x.getClientRects().length).length,
      bd: !document.getElementById('refBackdrop').hidden, inert: document.getElementById('layout').inert,
      title: document.getElementById('refDlgTitle').textContent, who: who.hidden ? null : who.textContent,
      active: a ? (a.id || a.className) : '', inDlg: dlg.contains(a), quote: q ? q.textContent : null,
      marks: Array.from(body.querySelectorAll('mark.gc-hl')).map(m => m.textContent), rdAt: !!body.querySelector('.gc-rd-at'),
      rdSrc: Array.from(body.querySelectorAll('.gc-rd-src')).map(x => x.textContent.trim()), atNone: !!body.querySelector('.gc-rd-at ul.gc-rd-items'),
      cited: body.querySelectorAll('.gc-psg.cited').length, warn: Array.from(body.querySelectorAll('.notice.warn')).map(x => x.textContent),
      ans: !!body.querySelector('.gc-rd-ans'), rx: !!body.querySelector('.rx-list'), pt: body.querySelector('.gc-rd-pt') ? body.querySelector('.gc-rd-pt').textContent.length : 0,
      rdItems: Array.from(body.querySelectorAll('section.gc-rd-item[id^="rdItem"]')).map(x => x.id),
      text: dlg.innerText, sw: body.scrollWidth, cw: body.clientWidth, rect: dlg.getBoundingClientRect().toJSON(), vw: innerWidth, vh: innerHeight
    };
  });
  const L = `${label} ref ${b.type}${b.where ? '@' + b.where : ''}`;
  R.check(!d.hidden && d.role === 'dialog' && d.modal === 'true' && d.lab === 'refDlgTitle', `[${L}] dialog attributes ${d.role} ${d.modal} ${d.lab}`);
  R.check(d.nDlg === 1, `[${L}] ${d.nDlg} dialogs visible`);
  R.check(d.bd && d.inert === true, `[${L}] backdrop ${d.bd} / page inert ${d.inert}`);
  R.check(d.inDlg, `[${L}] focus outside the dialog (${d.active})`);
  R.check(d.sw <= d.cw + 1, `[${L}] dialog body scrolls horizontally (${d.sw} > ${d.cw})`);
  const bm = d.text.match(BLIND.re);
  R.check(!bm, `[${L}] blinding: "${bm && bm[0]}" in the pop-up`);
  if (d.vw >= 768) R.check(Math.abs(d.rect.x + d.rect.width / 2 - d.vw / 2) < 3 && d.rect.y > 0, `[${L}] ${d.vw} px: the dialog is not centred`);
  else R.check(Math.abs(d.rect.y + d.rect.height - d.vh) < 3 && d.rect.height <= 0.88 * d.vh + 2, `[${L}] ${d.vw} px: the sheet is not at the bottom (≤ 88% high)`);
  if (b.type === 'src' || b.type === 'srcAll') {
    const sm = G.sources[it.element];
    R.check(d.title === T('gc.refdlg.srcTitle', { el: it.element }) && d.who === null, `[${L}] title "${d.title}" who "${d.who}"`);
    R.check(sm && d.rdItems.length === sm.items.length, `[${L}] ${d.rdItems.length} source sections (expected ${sm && sm.items.length})`);
    if (b.type === 'src') R.check(d.active === 'rdItem' + b.chipK, `[${L}] focus on ${d.active}, expected #rdItem${b.chipK}`);
    else R.check(d.active === 'refDlgClose', `[${L}] focus on ${d.active}, expected the close button`);
  } else {
    const kindKey = b.type === 'guide' ? 'guide' : b.type;
    // a quote of the CDSS answer names the answer being judged ('CDSS 답변 u의 인용', u = its place in the session)
    const wantTitle = kindKey === 'answer' ? T('gc.refdlg.t.answerU', { u: unitPos(sess.order, it) }) : T('gc.refdlg.t.' + kindKey);
    R.check(d.title === wantTitle, `[${L}] title "${d.title}" (expected "${wantTitle}")`);
    R.check(d.who === T('gc.refdlg.who', { who: whoName(kind, b.where) }), `[${L}] who "${d.who}" (expected ${T('gc.refdlg.who', { who: whoName(kind, b.where) })})`);
    R.check(d.active === 'refDlgClose', `[${L}] focus on ${d.active}, expected the close button`);
    R.check(!!d.quote && d.quote.trim().length > 0, `[${L}] no quote`);
    if (b.type === 'guide') {
      R.check(d.rdAt && (d.rdSrc.length > 0 && d.rdSrc.every(x => x.length > 0) || d.atNone), `[${L}] no source item (${JSON.stringify(d.rdSrc)})`);
      const notIn = d.warn.includes(T('gc.refdlg.notInSource'));
      if (!notIn) {
        R.check(d.cited >= 1 && d.marks.length >= 1, `[${L}] guideline passage without a highlight (cited ${d.cited}, marks ${d.marks.length})`);
        const bad = d.marks.filter(m => !normQ(d.quote).includes(normQ(m)));
        R.check(!bad.length, `[${L}] highlight outside the quote: ${JSON.stringify(bad.slice(0, 2))}`);
      } else R.note(`${L}: quote not found in the guideline text (notice shown)`);
    }
    if (b.type === 'answer') {
      if (/· 답 here|ca\.instrument\.q\./.test(d.text)) R.xfail('answer-here', `[${L}] the pop-up shows "${(d.text.match(/조합[^\n]*here[^\n]*/) || [''])[0]}" and no answer text`);
      else if (/처방/.test(b.label)) R.check(d.rx || d.warn.length > 0, `[${L}] prescription reference without the prescription list`);
      else R.check(d.ans ? (d.marks.length >= 1 || d.warn.length > 0) : d.warn.length > 0, `[${L}] CDSS answer without the highlighted quote`);
    }
    if (b.type === 'patient') R.check(d.pt > 20, `[${L}] patient record missing`);
  }
  const tabKey = b.type === 'src' || b.type === 'srcAll' ? 'src' : 'ref';
  if (!R.tabDone.has(tabKey)) {   // Tab / Shift+Tab stay inside the dialog (once per run for the source pop-up and for a reference)
    R.tabDone.add(tabKey);
    const where = () => page.evaluate(() => { const a = document.activeElement; return { inD: document.getElementById('refDlg').contains(a), rd: !!(a && /^rdItem\d+$/.test(a.id || '')), id: a ? a.tagName + (a.id ? '#' + a.id : '') : '' }; });
    let prev = await where(), out = [], outRd = 0;
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      const now = await where();
      if (!now.inD) { if (prev.rd && key === 'Tab') outRd++; else out.push(`${key} from ${prev.id} → ${now.id}`); }
      prev = now;
    }
    if (outRd) R.xfail('src-tab-escape', `[${L}] Tab from section#rdItem left the dialog (${outRd}×)`);
    R.check(!out.length, `[${L}] Tab left the dialog: ${out.join('; ')}`);
  }
  if (R.refN <= 3 || (b.type === 'guide' && R.refN < 12)) await shot(R, `dlg_${b.type}`);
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
    inert: document.getElementById('layout').inert, back: !!document.activeElement && document.activeElement.getAttribute('data-e2e-opener') === '1',
    ov: document.body.style.overflow }));
  R.check(c.hidden && c.bd && !c.inert && c.ov === '', `[${L}] not closed by ${how}: ${JSON.stringify(c)}`);
  R.check(c.back, `[${L}] focus did not return to the opener after ${how}`);
  await page.evaluate(() => document.querySelectorAll('[data-e2e-opener]').forEach(e => e.removeAttribute('data-e2e-opener')));
  const s = await S(page);
  R.check(s.j.opened.refs === rec.refs && !!s.j.opened.source === rec.source, `[${L}] opened.refs ${s.j.opened.refs} / source ${s.j.opened.source} (expected ${rec.refs} / ${rec.source})`);
}

// first item of a Part: the full answer (details) and the patient drawer (opened.full_answer / opened.patient)
async function openExtras(R, sess, it, label) {
  const page = R.page;
  await page.click('#gcStep1 details[data-track="full_answer"] > summary');
  await page.click('#patientBtn');
  await page.waitForSelector('#drawer:not([hidden])');
  const t = await page.$eval('#drawerTitle', e => e.textContent);
  R.check(t === T('gc.drawer.titleId', { id: it.patient }), `[${label}] drawer title "${t}"`);
  await checkScreen(R, label + ' drawer');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#drawer', { state: 'hidden' });
  sess.opened[it.id].full = true;
  sess.opened[it.id].patient = true;
}

// ---------------------------------------------------------------------------------------------------------------------------
// One Part from its first step to the done screen
// ---------------------------------------------------------------------------------------------------------------------------
async function runPart(R, sess, cfg) {
  const page = R.page, tag = sess.part;
  let units = 0;
  for (;;) {
    const s = await S(page);
    if (s.screen !== 'eval') break;
    if (s.i < 0 && s.g) {
      units++;
      sess.groupsSeen++;
      if (units === 1) await checkGroupOrder(R, sess, `${tag} steps`);
      await checkGroupIntro(R, s, sess, `${tag} group ${s.g}`);
      if (units > 1) await checkFurthestAtGroup(R, sess, s, `${tag} group ${s.g} progress`);
      if (cfg.navAt === s.g) await navAcrossGroup(R, sess, s, `${tag} group ${s.g} back`);
      if (units <= 2) await shot(R, `${tag}_group${s.g}`, true);
      await clickNext(R, `${tag} group ${s.g}`);
      continue;
    }
    if (s.i < 0) {
      units++;
      R.fail(`[${tag}] an answer intro (step ${s.stepIdx}) in a Part of a tracks set (expected combination groups only)`);
      await checkUnitIntro(R, s, sess.kind, `${tag} unit ${s.u + 1}`);
      if (units === 1) await shot(R, `${tag}_unit1`);
      await clickNext(R, `${tag} unit ${s.u + 1}`);
      continue;
    }
    const it = ITEM[s.itemId], k = s.k, label = `${tag} #${k}`;
    sess.k = k;
    sess.opened[it.id] = { refs: 0, source: false, full: false, patient: false };
    R.check(itemKind(it) === sess.kind, `[${label}] item kind ${itemKind(it)} in a ${sess.kind} Part`);
    R.check(k === sess.expOrd[it.id] && s.g === it.group, `[${label}] ${it.id} shown as #${k} in group ${s.g} (expected #${sess.expOrd[it.id]} in group ${it.group})`);
    if (cfg.shots(k)) await shot(R, `${tag}_item${k}_start`);
    if (itemKind(it) === 'rater_compare') await driveRC(R, sess, it, k, cfg, label);
    else if (itemKind(it) === 'audit_compare') await driveAC(R, sess, it, k, cfg, label);
    else await driveMain(R, sess, it, k, cfg, label);
    await checkItemHead(R, s, it, label);
    await checkMarkers(R, it, label);
    if (k === 1) await openExtras(R, sess, it, label);
    await openRefs(R, sess, it, k, cfg.refs(k), label);
    const st = await S(page);
    R.check(st.j.answered_at === null || typeof st.j.answered_at === 'string', `[${label}] state`);
    const h = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, vh: window.innerHeight }));
    if (k > 1) (R.metrics.itemScreens[sess.kind] = R.metrics.itemScreens[sess.kind] || []).push(+(h.sh / h.vh).toFixed(1));
    await checkScreen(R, label);
    if (cfg.shots(k)) await shot(R, `${tag}_item${k}_done`, true);
    await clickNext(R, label);
  }
  R.check(sess.groupsSeen === 3, `[${tag}] ${sess.groupsSeen} combination group intros (expected 3)`);
  await finishPart(R, sess, cfg);
}

function statsExpect(sess) {
  const c = { pA: sess.prefCount.A, pB: sess.prefCount.B, pS: sess.prefCount.same, rA: 0, rD: 0, aA: 0, aD: 0, a2A: 0, a2D: 0 };
  Object.entries(sess.ans).forEach(([id, a]) => {
    if (!a.q1) return;
    if (a.q1.agree) c.rA++; else c.rD++;
    if (sess.kind === 'audit_compare') {
      [a.A, a.B].forEach(x => { if (x.agree) c.aA++; else c.aD++; });
    } else if (a.A.agree) c.aA++; else c.aD++;
  });
  const pref = `${c.pA} · ${c.pB} · ${c.pS}`;
  if (sess.kind === 'rater_compare') return [pref];
  if (sess.kind === 'audit_compare') return [`${c.rA} · ${c.rD}`, `${c.aA} · ${c.aD}`, pref];
  return [`${c.rA} · ${c.rD}`, `${c.aA} · ${c.aD}`];
}

async function finishPart(R, sess, cfg) {
  const page = R.page, tag = sess.part, n = partItems(PART(sess.part));
  let s = await S(page);
  R.check(s.screen === 'final', `[${tag}] after the last item: screen ${s.screen}`);
  const fin = await page.evaluate(() => ({ lead: (document.querySelector('#main p.lead') || {}).textContent || '', end: !!document.getElementById('endItems'),
    fields: Array.from(document.querySelectorAll('#endItems .seg[data-field]')).map(e => e.getAttribute('data-field')),
    stats: Array.from(document.querySelectorAll('#main .stat-row .stat b')).map(b => b.textContent) }));
  const pilot = sess.kind !== 'main';
  R.check(fin.lead === TX(pilot ? 'gc.fin.leadPHtml' : 'gc.fin.leadHtml'), `[${tag}] final lead "${fin.lead}"`);
  R.check(pilot ? !fin.end : JSON.stringify(fin.fields) === JSON.stringify(GC_CONFIG.END_ITEMS.map(f => f.id)), `[${tag}] closing questions ${JSON.stringify(fin.fields)} (pilot ${pilot})`);
  R.check(JSON.stringify(fin.stats) === JSON.stringify(statsExpect(sess)), `[${tag}] final stats ${JSON.stringify(fin.stats)} (expected ${JSON.stringify(statsExpect(sess))})`);
  await checkScreen(R, `${tag} final`);
  await shot(R, `${tag}_final`, true);
  await checkRecap(R, sess, cfg);
  if (!pilot) {
    await sleep(520);
    await page.evaluate(() => { const t = document.getElementById('toast'); t.hidden = true; t.textContent = ''; });
    await page.click('#submitBtn');
    await sleep(120);
    R.check(await page.$eval('#toast', e => (e.hidden ? '' : e.textContent)) === T('gc.err.endItems'), `[${tag}] submit without the closing questions not blocked`);
    for (const f of fin.fields) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=3`);
  }
  await page.fill('#overallComment', `e2e ${tag} 의견`);
  await sleep(520);
  await page.click('#submitBtn');
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 8000 });
  if (BACKEND) await page.waitForSelector('.status-line.ok', { timeout: 30000 }).catch(() => {});
  const done = await page.evaluate(() => ({
    status: (document.querySelector('#main .status-line') || {}).textContent || '', cls: (document.querySelector('#main .status-line') || {}).className || '',
    next: Array.from(document.querySelectorAll('#main .gc-next [data-next-part]')).map(b => b.getAttribute('data-next-part') + '|' + b.firstChild.textContent.trim()),
    dl: !!document.getElementById('dlBtn'), stats: Array.from(document.querySelectorAll('#main .stat-row .stat b')).map(b => b.textContent)
  }));
  R.check(done.status === (BACKEND ? T('gc.done.ok') : T('gc.done.preview')), `[${tag}] done status "${done.status}"`);
  R.check(done.dl, `[${tag}] no JSON download button on the done screen`);
  R.check(done.stats[0] === `${n} / ${n}`, `[${tag}] done count ${done.stats[0]}`);
  const p = PART(sess.part), doneParts = ((await S(page)).done_parts || []).concat([sess.part]);
  const wantNext = PARTS.filter(x => !doneParts.includes(x.id) && (!x.pilot || R.gate.pilot) && !!x.pilot === !!p.pilot)
    .map(x => x.id + '|' + T('gc.done.nextBtn', { part: x.label.ko }));
  R.check(JSON.stringify(done.next) === JSON.stringify(wantNext), `[${tag}] 'continue' Parts ${JSON.stringify(done.next)} (expected ${JSON.stringify(wantNext)})`);
  await checkScreen(R, `${tag} done`);
  await shot(R, `${tag}_done`, true);
  await checkDownload(R, sess);
  return done;
}

// the summary list of the final screen: one heading per combination group, the rows numbered 1…n in screen order with '답변 u · 조합 c';
// [수정] on the first judgment of group 2 opens it in review mode (no [이전]; [저장하고 요약으로 →]) and returns to the final screen
// with nothing changed
async function checkRecap(R, sess, cfg) {
  const page = R.page, tag = `${sess.part} recap`;
  const r = await page.evaluate(() => ({
    heads: Array.from(document.querySelectorAll('#main .gc-recap .gc-recap-unit')).map(e => e.textContent),
    rows: Array.from(document.querySelectorAll('#main .gc-recap .gc-recap-row')).map(e => ({
      no: (e.querySelector('.gc-r-no') || {}).textContent, t: (e.querySelector('.gc-r-t') || {}).textContent || '',
      edit: (e.querySelector('[data-edit]') || { getAttribute: () => null }).getAttribute('data-edit') }))
  }));
  const groups = Array.from(new Set(sess.order.flatMap(k => G.units[k].items.map(it => it.group)))).sort((a, b) => a - b);
  const pt = G.units[sess.order[0]].patient, byOrd = Object.entries(sess.expOrd).sort((a, b) => a[1] - b[1]);
  R.check(JSON.stringify(r.heads) === JSON.stringify(groups.map((g, i) => T('gc.recap.grp', { g: i + 1, p: pt }))), `[${tag}] headings ${JSON.stringify(r.heads)}`);
  const badRows = [];
  r.rows.forEach((row, n) => {
    const it = byOrd[n] && ITEM[byOrd[n][0]];
    if (!it) { badRows.push(`row ${n + 1} has no judgment`); return; }
    const head = it.element + ' ' + T('gc.grp.row', { u: unitPos(sess.order, it), loc: T('gc.combo.n', { n: it.combo }) }) + ' · ';
    if (row.no !== String(n + 1)) badRows.push(`row ${n + 1} numbered ${row.no}`);
    if (!row.t.startsWith(head)) badRows.push(`row ${n + 1} "${row.t.slice(0, 70)}" (expected "${head}…")`);
  });
  R.check(r.rows.length === byOrd.length && !badRows.length, `[${tag}] ${r.rows.length} rows (expected ${byOrd.length}): ${badRows.slice(0, 3).join('; ')}`);
  if (!cfg.recapEdit) return;
  const target = byOrd.find(([id]) => ITEM[id].group === groups[1]);
  const row = target && r.rows[target[1] - 1];
  if (!R.check(!!(row && row.edit !== null), `[${tag}] no [수정] for the first judgment of group ${groups[1]}`)) return;
  await sleep(200);
  await page.click(`#main .gc-recap [data-edit="${row.edit}"]`);
  await page.waitForFunction(() => window.__GC_APP__.state().screen === 'eval', null, { timeout: 8000 });
  const e = await S(page);
  const dock = await page.evaluate(() => ({ back: !!document.querySelector('#dock [data-act="back"]'), next: (document.querySelector('#dock [data-act="next"]') || {}).textContent }));
  R.check(e.review === true && e.itemId === target[0] && e.k === target[1] && e.g === ITEM[target[0]].group,
    `[${tag}] [수정] opened ${e.itemId} #${e.k} group ${e.g} review ${e.review} (expected ${target[0]} #${target[1]})`);
  R.check(!dock.back && dock.next === T('gc.dock.saveBack'), `[${tag}] review dock: back ${dock.back}, next "${dock.next}"`);
  await checkItemHead(R, e, ITEM[target[0]], `${tag} edit`);
  await checkScreen(R, `${tag} edit`);
  await shot(R, `${sess.part}_recap_edit`);
  await clickNext(R, `${tag} save back`);
  const f = await S(page);
  R.check(f.screen === 'final' && !f.review, `[${tag}] after [저장하고 요약으로]: screen ${f.screen} review ${f.review}`);
  const st2 = await page.evaluate(() => Array.from(document.querySelectorAll('#main .stat-row .stat b')).map(b => b.textContent));
  R.check(JSON.stringify(st2) === JSON.stringify(statsExpect(sess)), `[${tag}] stats after the review ${JSON.stringify(st2)} (expected ${JSON.stringify(statsExpect(sess))})`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// The JSON download of the done screen, judgment by judgment
// ---------------------------------------------------------------------------------------------------------------------------
function blindIds(s, order) {
  order.forEach((k, u) => {
    const unit = G.units[k], lab = unit.patient + '_답변' + (u + 1), ok = unit.out || k;
    s = s.split(k).join(lab);
    if (ok !== k) s = s.split(ok).join(lab);
  });
  return s;
}
async function checkDownload(R, sess) {
  const page = R.page, tag = sess.part + ' json';
  // the name the page asks for (headless Chromium replaces a download name with non-ASCII letters — the evaluator's name — by 'download')
  await page.evaluate(() => {
    if (window.__e2eDl) return;
    window.__e2eDl = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__e2eDl.push(this.download); return click.apply(this, arguments); };
  });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#dlBtn')]);
  const name = await page.evaluate(() => window.__e2eDl[window.__e2eDl.length - 1]);
  R.check(name === `guideline-concordance_E2E 검증자_Part${sess.part}_${sess.sessionId.slice(0, 8)}.json`, `[${tag}] file name ${name}`);
  if (dl.suggestedFilename() !== name) R.note(`download name "${name}" arrives as "${dl.suggestedFilename()}" in headless Chromium`);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  fs.writeFileSync(path.join(OUT, `${R.name}_${sess.part}.json`), text);
  const bm = text.match(BLIND.re);
  R.check(!bm, `[${tag}] blinding: "${bm && bm[0]}" in the JSON file`);
  let J;
  try { J = JSON.parse(text); } catch (e) { R.fail(`[${tag}] not JSON: ${e.message}`); return; }
  const n = partItems(PART(sess.part));
  R.check(J.instrument_version === INSTR[sess.kind], `[${tag}] instrument_version "${J.instrument_version}"`);
  R.check(J.set_id === SET && J.ui_lang === 'ko' && J.part === sess.part && J.is_test === true && J.units_blinded === true,
    `[${tag}] header ${JSON.stringify({ set_id: J.set_id, ui_lang: J.ui_lang, part: J.part, is_test: J.is_test, units_blinded: J.units_blinded })}`);
  R.check(sess.kind === 'main' ? !('audit_pattern' in J) : J.audit_pattern === sess.pattern, `[${tag}] audit_pattern ${J.audit_pattern}`);
  R.check(J.session_id === sess.sessionId && J.sequence_index === sess.seq, `[${tag}] session ${J.session_id} seq ${J.sequence_index}`);
  R.check(JSON.stringify(J.order) === JSON.stringify(sess.order.map((k, u) => G.units[k].patient + '_답변' + (u + 1))), `[${tag}] blinded order ${JSON.stringify(J.order)}`);
  R.check(Array.isArray(J.judgments) && J.judgments.length === n, `[${tag}] ${J.judgments && J.judgments.length} judgments (expected ${n})`);
  const byId = {};
  (J.judgments || []).forEach(j => { byId[j.item_id] = j; });
  let bad = 0;
  const each = (cond, m) => { if (cond) R.ok(); else { bad++; if (bad <= 12) R.fail(`[${tag}] ${m}`); else R.failed++; } };
  sess.order.forEach(k => G.units[k].items.forEach(it => {
    const id = blindIds(it.id, sess.order), j = byId[id], a = sess.ans[it.id], op = sess.opened[it.id] || { refs: 0, source: false };
    if (!j || !a) { each(false, `${it.id}: no judgment in the file (${id})`); return; }
    const kind = itemKind(it), L = it.id;
    each(j.kind === kind, `${L} kind ${j.kind}`);
    each(j.base_id === blindIds(it.base_id || it.id, sess.order), `${L} base_id ${j.base_id}`);
    each(j.opened && j.opened.refs === op.refs && !!j.opened.source === !!op.source, `${L} opened ${JSON.stringify(j.opened)} (expected refs ${op.refs}, source ${op.source})`);
    each(j.opened && !!j.opened.full_answer === !!op.full && !!j.opened.patient === !!op.patient, `${L} opened.full_answer/patient ${JSON.stringify(j.opened)}`);
    each(j.ui_lang === 'ko', `${L} ui_lang ${j.ui_lang}`);
    each(j.item_order === sess.expOrd[it.id] && j.unit_order === unitPos(sess.order, it),
      `${L} item_order ${j.item_order} unit_order ${j.unit_order} (expected ${sess.expOrd[it.id]} / ${unitPos(sess.order, it)})`);
    if (kind === 'rater_compare') {
      const pv = a.rcv, w = 'r', idA = w + (idxAt(it, 'A', sess.pattern) + 1);
      each(j.phys_verdict === pv, `${L} phys_verdict ${j.phys_verdict} (expected ${pv})`);
      each(j.r1_verdict === it.raters[0].verdict && j.r2_verdict === it.raters[1].verdict, `${L} r1/r2 verdicts`);
      each(j.r1_correct === (pv === it.raters[0].verdict) && j.r2_correct === (pv === it.raters[1].verdict), `${L} r1_correct ${j.r1_correct} r2_correct ${j.r2_correct}`);
      checkPrefJ(each, L, j, it, a, sess, w, idA);
      each(j.audit_pattern === sess.pattern, `${L} audit_pattern ${j.audit_pattern}`);
    } else {
      const pv = physOf(it, a.q1), rl = raterReasons(it);
      each(j.phys_verdict === pv, `${L} phys_verdict ${j.phys_verdict} (expected ${pv})`);
      each(j.rater_agree === a.q1.agree, `${L} rater_agree ${j.rater_agree}`);
      each(JSON.stringify(j.rater_reasons) === JSON.stringify(a.q1.agree ? [] : picked(rl, a.q1.reasons)), `${L} rater_reasons ${JSON.stringify(j.rater_reasons)}`);
      each(JSON.stringify(j.rater_reasons_ko) === JSON.stringify(a.q1.agree ? [] : pickedKo(rl, a.q1.reasons)), `${L} rater_reasons_ko`);
      each(j.rater_other === (a.q1.agree ? '' : a.q1.other || ''), `${L} rater_other "${j.rater_other}"`);
      each(j.agree === (pv === it.final), `${L} agree ${j.agree}`);
      each(j.pre_audit_rater_agree === a.q1.agree && j.pre_audit_phys_verdict === pv, `${L} pre_audit ${j.pre_audit_rater_agree} ${j.pre_audit_phys_verdict}`);
      if (kind === 'audit_compare') {
        const idA = 'a' + (a.idxA + 1);
        const ans1 = a.idxA === 0 ? a.A : a.B, ans2 = a.idxA === 0 ? a.B : a.A;   // answers by identity (report audit 1 / 2)
        const l1 = auditReasons(it, it.audits[0]), l2 = auditReasons(it, it.audits[1]);
        each(j.audit_agree === ans1.agree && j.audit2_agree === ans2.agree, `${L} audit_agree ${j.audit_agree} audit2_agree ${j.audit2_agree} (a1 at ${a.idxA === 0 ? 'A' : 'B'})`);
        each(JSON.stringify(j.audit_reasons) === JSON.stringify(ans1.agree ? [] : picked(l1, ans1.reasons)) &&
          JSON.stringify(j.audit2_reasons) === JSON.stringify(ans2.agree ? [] : picked(l2, ans2.reasons)), `${L} audit reasons ${JSON.stringify([j.audit_reasons, j.audit2_reasons])}`);
        each(j.audit_other === (ans1.agree ? '' : ans1.other || '') && j.audit2_other === (ans2.agree ? '' : ans2.other || ''), `${L} audit other texts`);
        each(j.audit_mark === it.audits[0].mark && j.audit2_mark === it.audits[1].mark, `${L} audit marks`);
        each(j.agree2 === (pv === srcFinal(it, 2)), `${L} agree2 ${j.agree2}`);
        each(j.audit_order === (a.idxA === 0 ? '1-2' : '2-1'), `${L} audit_order ${j.audit_order} (pattern ${sess.pattern}, left ${it.left})`);
        each(j.audit_pattern === sess.pattern && j.n_audits === 2, `${L} audit_pattern ${j.audit_pattern} n_audits ${j.n_audits}`);
        each(j.pre_audit2_rater_agree === a.q1.agree, `${L} pre_audit2_rater_agree ${j.pre_audit2_rater_agree}`);
        checkPrefJ(each, L, j, it, a, sess, 'a', idA);
      } else {
        const l1 = auditReasons(it, it.audits[0]);
        each(j.audit_agree === a.A.agree && JSON.stringify(j.audit_reasons) === JSON.stringify(a.A.agree ? [] : picked(l1, a.A.reasons)) &&
          j.audit_other === (a.A.agree ? '' : a.A.other || ''), `${L} audit answer ${j.audit_agree} ${JSON.stringify(j.audit_reasons)} "${j.audit_other}"`);
        each(j.n_audits === 1 && !('left_identity' in j) && !('pref' in j) && !('audit_order' in j), `${L} main judgment has pilot fields ${JSON.stringify(Object.keys(j).filter(x => /left|pref|audit_order|audit2/.test(x)))}`);
      }
    }
  }));
  if (!bad) R.log(`JSON ${sess.part}: ${n} judgments checked`);
}
function checkPrefJ(each, L, j, it, a, sess, w, idA) {
  const idB = w + (idA === w + '1' ? 2 : 1);
  const list = prefList(it, a.pref);
  each(j.left_identity === idA, `${L} left_identity ${j.left_identity} (expected ${idA}; pattern ${sess.pattern}, left ${it.left})`);
  each(j.pref_position === a.pref, `${L} pref_position ${j.pref_position}`);
  each(j.pref === (a.pref === 'same' ? 'same' : a.pref === 'A' ? idA : idB), `${L} pref ${j.pref} (position ${a.pref}, A = ${idA})`);
  each(JSON.stringify(j.pref_reasons) === JSON.stringify(picked(list, a.prefReasons)) && JSON.stringify(j.pref_reasons_ko) === JSON.stringify(pickedKo(list, a.prefReasons)),
    `${L} pref_reasons ${JSON.stringify(j.pref_reasons)} (expected ${JSON.stringify(picked(list, a.prefReasons))})`);
  each(j.pref_other === (a.prefReasons.includes('other') ? a.prefOther : ''), `${L} pref_other "${j.pref_other}"`);
  each(typeof j.pref_ttfd_ms === 'number' && j.pref_ttfd_ms >= 0, `${L} pref_ttfd_ms ${j.pref_ttfd_ms}`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Continuation into the other Part of the same group
// ---------------------------------------------------------------------------------------------------------------------------
async function continueTo(R, prev, next, o) {
  const page = R.page;
  await page.click(`[data-next-part="${next}"]`);
  await sleep(520);   // the ghost-tap guard (VR2) ignores taps where that button was for 450 ms
  await page.waitForSelector('#evaluatorCard');
  await sleep(200);
  const r = await page.evaluate(() => ({ notice: (document.querySelector('#evaluatorCard .notice') || {}).textContent || '', consent: !!document.getElementById('evConsent') }));
  R.check(r.notice === T('gc.consent.inherited') && !r.consent, `[continue ${next}] consent not inherited: "${r.notice}"`);
  const info = await pickerInfo(page);
  const group = PARTS.filter(p => !!p.pilot === !!PART(prev.part).pilot && (!p.pilot || R.gate.pilot));
  const cards = info.groups.reduce((a, g) => a.concat(g.cards), []);
  R.check(info.groups.length === 1 && info.groups[0].k === null, `[continue ${next}] groups ${JSON.stringify(info.groups.map(g => g.k))} (one group, no heading)`);
  R.check(cards.map(c => c.id).join() === group.map(p => p.id).join(), `[continue ${next}] cards ${cards.map(c => c.id)} (expected ${group.map(p => p.id)})`);
  const pc = cards.find(c => c.id === prev.part), nc = cards.find(c => c.id === next);
  R.check(pc && pc.disabled && pc.done && nc && nc.pressed === 'true', `[continue ${next}] previous Part disabled/done, next pressed: ${JSON.stringify([pc, nc])}`);
  await checkHow(R, next, `continue ${next}`);
  await checkScreen(R, `continue ${next}`);
  await shot(R, `continue_${next}`, true);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  const sess = await sessionStarted(R, { ...o, part: next });
  const s = await S(page);
  R.check(s.linked === prev.sessionId && (s.done_parts || []).includes(prev.part) && s.session_ordinal === 2 && s.consent && s.consent.inherited === true,
    `[continue ${next}] linked ${s.linked} done ${JSON.stringify(s.done_parts)} ordinal ${s.session_ordinal} consent ${JSON.stringify(s.consent)}`);
  return sess;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------------------------------------------------------
const every = (n) => (k) => (k - 1) % n === 0;
const CFG = {
  phone: { walk: QUICK ? (k) => k === 1 : every(3), refs: () => 'all', shots: (k) => k <= 2, navAt: 2, recapEdit: true },
  desk: { walk: QUICK ? (k) => k === 1 : every(4), refs: () => 'cover', shots: (k) => k <= 2, navAt: 3, recapEdit: true },
  small: { walk: QUICK ? (k) => k === 1 : every(6), refs: (k) => (k % 3 === 1 ? 'cover' : 'none'), shots: (k) => k <= 2, navAt: 2 }
};

async function chain(browser, name, dev, ctxOpts, first, second, cfg, o) {
  const R = makeRun(name);
  await newPage(browser, R, dev, ctxOpts);
  try {
    const sess1 = await intro(R, { part: first, urlPart: o.urlPart, apattern: o.apattern, tour: o.tour });
    await runPart(R, sess1, { ...cfg, resumeAt: o.resumeAt });
    if (second) {
      const sess2 = await continueTo(R, sess1, second, o);
      sess2.prevOrder = sess1.order.slice();
      await runPart(R, sess2, { ...cfg, resumeAt: o.resumeAt2 });
    }
  } catch (e) {
    R.fail(`exception: ${e.stack || e.message}`);
    await shot(R, 'EXCEPTION', true);
  }
  await R.ctx.close();
  return R;
}

async function runGate(browser) {
  const R = makeRun('gate');
  const page = await newPage(browser, R, 'iPhone 13');
  R.gate.pilot = false;
  try {
    for (const up of ['RC', 'AC', 'A']) {
      await page.goto(startUrl({ urlPart: up }));
      await page.waitForSelector('#eligCard');
      R.check(await page.evaluate(() => window.T2D_FEATURES && window.T2D_FEATURES.gc_pilot === false), `[gate ${up}] features.js gc_pilot not false`);
      await page.click('[data-elig="yes"]');
      await page.waitForSelector('#evaluatorCard');
      await checkPicker(R, { gate: false, selected: up === 'A' ? 'A' : '', label: `gate ?part=${up}` });
      R.check(!(await page.$('[data-part="RC"], [data-part="AC"]')), `[gate ${up}] a pilot Part is offered`);
      await checkScreen(R, `gate ${up}`);
      await shot(R, `gate_part_${up}`, true);
      if (up === 'RC') {   // nothing selected: start asks for a Part
        await fillProfile(R);
        await page.evaluate(() => { const t = document.getElementById('toast'); t.hidden = true; t.textContent = ''; });
        await page.click('#startBtn');
        await sleep(150);
        R.check(await page.$eval('#toast', e => (e.hidden ? '' : e.textContent)) === T('gc.err.part'), `[gate] start without a Part not blocked`);
        R.check((await S(page)) === null, `[gate] a session started without a Part`);
      }
    }
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// iPad portrait (two columns side by side, centred pop-up) and desktop dark: first items of RC, AC, Part A
async function runProbe(browser) {
  const R = makeRun('ipad');
  const probes = [['iPad (gen 7)', {}, 'ipad'], ['desktop', { colorScheme: 'dark' }, 'deskdark']];
  try {
    for (const [dev, ctxOpts, tag] of probes) {
      for (const part of ['RC', 'AC', 'A']) {
        await newPage(browser, R, dev, ctxOpts);
        R.refTypes = new Set();
        const sess = await intro(R, { part, urlPart: part, apattern: part === 'AC' ? 1 : part === 'RC' ? null : 0 });
        await clickNext(R, `${tag} ${part} unit`);
        const s = await S(R.page), it = ITEM[s.itemId], label = `${tag} ${part} #1`;
        sess.opened[it.id] = { refs: 0, source: false };
        await shot(R, `${tag}_${part}_item1`);
        if (part === 'RC') await checkPair(R, it, sess, label);
        else {
          await R.page.click('#gcQ1 [data-q1="1"]');
          if (part === 'AC') {
            await checkPair(R, it, sess, label);
            const q = await R.page.evaluate(() => ['gcQ2', 'gcQ3'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top)));
            const two = pairCols(await R.page.evaluate(() => innerWidth)) === 2;
            if (two) R.check(Math.abs(q[0] - q[1]) <= 2, `[${label}] 질문 2-A / 2-B do not start at the same height (${q})`);
          }
        }
        await openRefs(R, sess, it, 1, 'cover', label);
        await checkScreen(R, label);
        await shot(R, `${tag}_${part}_item1_full`, true);
        await R.ctx.close();
      }
    }
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  return R;
}

// An unfinished session of an archived set (a v3 preview session) whose set files cannot be loaded (network down): the page never
// opens it with the active set's data — a 'try again' screen, the saved state byte-for-byte untouched, nothing to start; 'try again'
// resumes it on its own set once the files load. A failure of the first try only (a blip) is retried by the page and resumes directly.
async function runLoadFail(browser) {
  const R = makeRun('loadfail');
  const page = await newPage(browser, R, 'iPhone 13');
  const OLD = 'v3', all = `**/data/sets/${OLD}/**`;
  R.ignoreConsole = new RegExp(`/data/sets/${OLD}/`);
  const waitEval = () => page.waitForFunction(() => { const s = window.__GC_APP__ && window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
  try {
    if (!fs.existsSync(path.join(ROOT, 'gc', 'data', 'sets', OLD, 'gc_items.js'))) throw new Error(`no archive of set ${OLD}`);
    await page.goto(`${BASE}/gc/?preview=${OLD}&reset=1&src=e2e-loadfail`);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    const parts = await page.$$eval('[data-part]', els => els.map(e => [e.getAttribute('data-part'), e.getAttribute('aria-pressed')]));
    if (parts.length && !parts.some(x => x[1] === 'true')) await page.click(`[data-part="${parts[0][0]}"]`);
    await sleep(200);
    await page.click('#startBtn');
    await waitEval();
    await clickNext(R, 'v3 first answer intro');
    const s0 = await S(page);
    R.check(s0.set_id === OLD && s0.gcSet === OLD && s0.preview === true && s0.i >= 0, `[v3 session] set ${s0.set_id} data ${s0.gcSet} preview ${s0.preview} item ${s0.i}`);
    const rawSeen = await page.evaluate(() => localStorage.getItem('gc:state:v2'));
    // the stored state as the next page finds it at document start: leaving the session page flushes its timing (pagehide), so the
    // reference for "untouched" is that state, not the one read above; the flush itself may change only timing fields.
    await R.ctx.addInitScript(() => { window.__GC_RAW_AT_START__ = localStorage.getItem('gc:state:v2'); });
    // 1) every request for the archived set's files fails: 3 tries, then the 'try again' screen
    let hits = 0;
    const block = (route) => { hits++; return route.abort('failed'); };
    await R.ctx.route(all, block);
    await page.goto(`${BASE}/gc/?preview=${OLD}&src=e2e-loadfail`);   // a preview session continues only on a preview link
    await page.waitForSelector('#loadFailCard', { timeout: 20000 });
    const raw0 = await page.evaluate(() => window.__GC_RAW_AT_START__);
    const TIMING = new Set(['active_ms', 'idle_ms', 'hidden_ms', 'wall_ms', 'interruptions', 'rev']);   // gc.js metrics / per-judgment buckets
    const nonTiming = (a, b, p = '') => {
      if (JSON.stringify(a) === JSON.stringify(b)) return [];
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        return Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).filter(k => !TIMING.has(k)).flatMap(k => nonTiming(a[k], b[k], p + '.' + k));
      }
      return [p];
    };
    const flushDiff = raw0 && rawSeen ? nonTiming(JSON.parse(rawSeen), JSON.parse(raw0)) : ['(missing state)'];
    R.check(!flushDiff.length, `[loadfail] leaving the session page changed more than its timing: ${flushDiff.slice(0, 5).join(', ')}`);
    const lf = await page.evaluate(() => ({
      eyebrow: (document.querySelector('#loadFailCard .eyebrow') || {}).textContent, h1: (document.querySelector('#loadFailCard h1') || {}).textContent,
      lead: (document.querySelector('#loadFailCard .lead') || {}).textContent, btn: (document.querySelector('#loadFailCard [data-act="takeover"]') || {}).textContent,
      dock: document.getElementById('dock').innerHTML.trim(), other: !!document.querySelector('#startBtn, #eligCard, #evaluatorCard, ol.gc-steps'),
      state: window.__GC_APP__.state(), raw: localStorage.getItem('gc:state:v2'), set: window.GC_DATA && window.GC_DATA.set_id
    }));
    R.check(lf.eyebrow === T('gc.loadfail.eyebrow') && lf.h1 === T('gc.loadfail.title') && lf.lead === T('gc.loadfail.lead') && lf.btn === T('gc.loadfail.btn'),
      `[loadfail] texts ${JSON.stringify([lf.eyebrow, lf.h1, lf.lead, lf.btn])}`);
    R.check(!lf.dock && !lf.other && lf.state === null, `[loadfail] dock "${lf.dock.slice(0, 60)}" other screen ${lf.other} state ${JSON.stringify(lf.state)}`);
    R.check(lf.raw === raw0, '[loadfail] the saved session changed while its set could not be loaded');
    R.check(hits === 3, `[loadfail] ${hits} tries for the set files (expected 3: the first and two retries)`);
    await checkScreen(R, 'loadfail');
    await shot(R, 'loadfail', true);
    // the button does nothing else while the files are still unreachable: the same screen after a reload
    await page.click('#loadFailCard [data-act="takeover"]');
    for (let w = 0; w < 200 && hits < 6; w++) await sleep(100);
    await page.waitForSelector('#loadFailCard', { timeout: 20000 });
    await sleep(300);
    R.check(await page.evaluate(() => localStorage.getItem('gc:state:v2')) === raw0 && hits === 6, `[loadfail] second failure: ${hits} tries (expected 6), state kept`);
    // 2) the network is back: 'try again' resumes the session on its own set, on the same item
    await R.ctx.unroute(all, block);
    await page.click('#loadFailCard [data-act="takeover"]');
    await waitEval();
    const s1 = await S(page);
    R.check(s1.session_id === s0.session_id && s1.set_id === OLD && s1.gcSet === OLD && s1.stepIdx === s0.stepIdx && s1.itemId === s0.itemId,
      `[loadfail retry] session ${s1.session_id} set ${s1.set_id}/${s1.gcSet} step ${s1.stepIdx} item ${s1.itemId} (expected ${s0.session_id} ${OLD} ${s0.stepIdx} ${s0.itemId})`);
    // 'try again' is the app's own reload (gc:resume_once): it resumes without the restart question, with the resume toast
    await page.waitForFunction(() => !document.getElementById('toast').hidden, null, { timeout: 3000 }).catch(() => {});
    const r1 = await page.evaluate(() => ({ asking: window.__GC_APP__.asking(), ask: !!document.getElementById('resumeAsk'),
      toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent, once: sessionStorage.getItem('gc:resume_once') }));
    R.check(!r1.asking && !r1.ask && r1.toast === T('gc.toast.resumed') && !r1.once, `[loadfail retry] asked again after 'try again': ${JSON.stringify(r1)}`);
    await checkScreen(R, 'loadfail resumed');
    // 3) a blip: only the first request fails → the page retries by itself (a new address) and resumes without the 'try again' screen
    let first = true, hits2 = 0;
    const blipUrls = [];
    const blip = (route) => { hits2++; blipUrls.push(route.request().url()); if (first) { first = false; return route.abort('failed'); } return route.continue(); };
    await R.ctx.route(`**/gc/data/sets/${OLD}/gc_items.js*`, blip);
    const want3 = await askWant(R);
    await page.reload();
    await waitEval();
    // a reload by the person: the restart question (an archived-set session too), then 「이어서 하기」
    await passResumeAsk(R, 'loadfail blip', Object.assign(want3, { plab: 'Part A' }));
    const s2 = await S(page);
    R.check(s2.session_id === s0.session_id && s2.gcSet === OLD && s2.itemId === s0.itemId && hits2 === 2 && !(await page.$('#loadFailCard')),
      `[loadfail blip] session ${s2.session_id} data ${s2.gcSet} item ${s2.itemId}, ${hits2} requests (expected 2)`);
    // the retry asks for a new address (?r=…), so a cached failed response is not used again
    R.check(blipUrls.length === 2 && !/[?&]r=/.test(blipUrls[0]) && /[?&]r=1\./.test(blipUrls[1]), `[loadfail blip] request addresses ${JSON.stringify(blipUrls.map(u => u.replace(/^.*\/gc\//, '/gc/')))}`);
    await R.ctx.unroute(`**/gc/data/sets/${OLD}/gc_items.js*`, blip);
    // 4) only the archived set's design.js fails (its Parts are unknown): the same 3 tries and the 'try again' screen with the state
    //    untouched — never the session opened with gc-config.js's default Parts (set v1: Parts A and B, wrong for v3)
    let hits3 = 0;
    const blockDesign = (route) => { hits3++; return route.abort('failed'); };
    await R.ctx.route(`**/data/sets/${OLD}/design.js*`, blockDesign);
    await page.reload();
    await page.waitForSelector('#loadFailCard', { timeout: 20000 });
    const d4 = await page.evaluate(() => ({ start: window.__GC_RAW_AT_START__, raw: localStorage.getItem('gc:state:v2'), state: window.__GC_APP__.state(),
      other: !!document.querySelector('#startBtn, #eligCard, #evaluatorCard, ol.gc-steps') }));
    R.check(hits3 === 3 && d4.state === null && !d4.other && !!d4.raw && d4.raw === d4.start, `[loadfail design] ${hits3} tries (expected 3), state ${JSON.stringify(d4.state)}, other screen ${d4.other}, stored state kept ${!!d4.raw && d4.raw === d4.start}`);
    await R.ctx.unroute(`**/data/sets/${OLD}/design.js*`, blockDesign);
    await page.click('#loadFailCard [data-act="takeover"]');
    await waitEval();
    const s4 = await S(page);
    R.check(s4.session_id === s0.session_id && s4.gcSet === OLD && s4.itemId === s0.itemId && s4.part === s0.part,
      `[loadfail design retry] session ${s4.session_id} data ${s4.gcSet} item ${s4.itemId} part ${s4.part}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// A preview session (?preview=, nothing sent) continues only on a preview link (gc.js separatePreview): a link without ?preview= sets
// it aside unchanged and opens the real start screen; the preview link brings it back. The same for the continuation draft that a
// finished preview Part leaves (restart(nextPart) marks it preview). ?reset=1 clears the set-aside copies too.
async function runPreviewSep(browser) {
  const R = makeRun('previewsep');
  const page = await newPage(browser, R, 'iPhone 13');
  const keys = () => page.evaluate(() => ({
    st: localStorage.getItem('gc:state:v2'), dr: localStorage.getItem('gc:draft:v2'),
    pst: localStorage.getItem('gc:preview:state:v2'), pdr: localStorage.getItem('gc:preview:draft:v2'),
    parked: Object.keys(localStorage).filter(k => k.indexOf('gc:parked:') === 0)
  }));
  try {
    // 1) a preview session of RC, on its first judgment
    await page.goto(`${BASE}/gc/?preview=${SET}&reset=1&part=RC&src=e2e-sep`);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    await sleep(200);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    await clickNext(R, 'preview group intro');
    const s0 = await S(page);
    R.check(s0.preview === true && s0.part === 'RC' && s0.i >= 0, `[sep] preview session ${JSON.stringify([s0.preview, s0.part, s0.i])}`);
    // 2) a real link (no ?preview=): the stored preview session is set aside as it was when the page started; the real start screen
    //    opens with the link's Part, nothing is parked (the visit beacon of the real page goes to the web app — expected here)
    await R.ctx.addInitScript(() => { window.__GC_RAW_AT_START__ = localStorage.getItem('gc:state:v2'); });
    R.allowSend = true;
    await page.goto(`${BASE}/gc/?part=RC&src=e2e-sep`);
    await page.waitForSelector('#eligCard');
    const k1 = await keys();
    const r1 = await page.evaluate(() => ({ start: window.__GC_RAW_AT_START__, state: window.__GC_APP__.state(),
      bannerHidden: document.getElementById('testBanner').hidden }));
    R.check(r1.state === null && k1.st === null, `[sep real link] session ${JSON.stringify(r1.state && r1.state.session_id)}, stored state ${!!k1.st}`);
    R.check(!!r1.start && k1.pst === r1.start, '[sep real link] the preview session was not set aside unchanged');
    R.check(!k1.parked.length && k1.dr === null, `[sep real link] parked ${JSON.stringify(k1.parked)} draft ${k1.dr}`);
    R.check(r1.bannerHidden === true, '[sep real link] a test/preview banner on the real start screen');
    await checkScreen(R, 'sep real link');
    // 3) the preview link again: the same preview session on the same step (after the restart question); the set-aside copy is gone
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e-sep`);
    await page.waitForFunction(() => { const s = window.__GC_APP__ && window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    await passResumeAsk(R, 'sep back', { where: T('gc.resume.at.item', { n: 1 }), done: 0, total: partItems(PART('RC')), part: 'RC' });
    const s2 = await S(page), k2 = await keys();
    R.check(s2.session_id === s0.session_id && s2.stepIdx === s0.stepIdx && s2.preview === true,
      `[sep back] session ${s2.session_id} step ${s2.stepIdx} preview ${s2.preview} (expected ${s0.session_id} ${s0.stepIdx})`);
    R.check(k2.pst === null, '[sep back] the set-aside copy is still there');
    // 4) the continuation draft of a finished preview Part
    await page.goto(`${BASE}/gc/?preview=${SET}&reset=1&src=e2e-sep`);
    await page.waitForSelector('#eligCard');
    const draft = { linked: 'e2e-preview-session', preview: true, set_id: SET, eligible: 'yes', name: '미리보기 검증자', fields: {}, missing: [],
      part: 'AC', consent: true, consent_at: '2026-12-05T00:00:00.000Z', consent_inherited: true, done_parts: ['RC'], evaluator_id: null,
      prev_patients: [], pending: [] };
    await page.evaluate((d) => localStorage.setItem('gc:draft:v2', JSON.stringify(d)), draft);
    await page.goto(`${BASE}/gc/?src=e2e-sep`);
    await page.waitForSelector('#eligCard');
    const k3 = await keys();
    R.check(k3.dr === null && k3.pdr === JSON.stringify(draft), `[sep draft, real link] draft ${k3.dr ? 'still stored' : 'moved'}, set-aside ${!!k3.pdr}`);
    R.check(!(await page.evaluate(() => document.body.innerText.includes('미리보기 검증자'))), '[sep draft, real link] the preview draft is shown');
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e-sep`);
    await page.waitForSelector('#eligCard, #evaluatorCard');
    const k4 = await keys();
    R.check(k4.dr !== null && k4.pdr === null, `[sep draft back] draft ${!!k4.dr}, set-aside ${!!k4.pdr}`);
    // 5) ?reset=1 clears the set-aside copies as well
    await page.evaluate(() => { localStorage.setItem('gc:preview:state:v2', '{"v":2}'); localStorage.setItem('gc:preview:draft:v2', '{"linked":"x"}'); });
    await page.goto(`${BASE}/gc/?preview=${SET}&reset=1&src=e2e-sep`);
    await page.waitForSelector('#eligCard');
    const k5 = await keys();
    R.check(!k5.st && !k5.dr && !k5.pst && !k5.pdr, `[sep reset] left ${JSON.stringify([!!k5.st, !!k5.dr, !!k5.pst, !!k5.pdr])}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// A start that never finished: [시작] was pressed and the page closed while the order was being assigned (screen 'starting', at
// most a few seconds; gc.js settleStarting). A continuation (next Part) comes back as its continuation draft with the previous Part's
// unsent answers, which go out with the new session; a first session is dropped and the ACTIVE set's start screen opens (never the
// start screen of the archived set it was made on). parkForLink keeps a stopped continuation of an archived set; unpark() never
// overwrites a session that another tab stored meanwhile (it parks it).
async function runStarting(browser) {
  const R = makeRun('starting');
  const page = await newPage(browser, R, 'iPhone 13');
  const keys = () => page.evaluate(() => ({
    st: localStorage.getItem('gc:state:v2'), dr: localStorage.getItem('gc:draft:v2'),
    parked: Object.keys(localStorage).filter(k => k.indexOf('gc:parked:v2:') === 0).sort()
  }));
  // write the stored state from a same-origin page without the app (a session page would overwrite it with its own state on pagehide);
  // stay = keep the current page (a start screen holds no session, so it writes nothing) — as another tab would write it
  const put = async (s, stay) => {
    if (!stay) await page.goto(`${BASE}/robots.txt`);
    await page.evaluate((x) => localStorage.setItem('gc:state:v2', JSON.stringify(x)), s);
  };
  const startOn = async (url) => {
    await page.goto(url);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    const parts = await page.$$eval('[data-part]', els => els.map(e => [e.getAttribute('data-part'), e.getAttribute('aria-pressed')]));
    if (parts.length && !parts.some(x => x[1] === 'true')) await page.click(`[data-part="${parts[0][0]}"]`);
    await sleep(200);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    return page.evaluate(() => JSON.parse(localStorage.getItem('gc:state:v2')));
  };
  const stopped = (s, extra) => Object.assign(JSON.parse(JSON.stringify(s)), { screen: 'starting', order: null, stepIdx: 0, judgments: {},
    seq_index: null, seq_source: null, audit_pattern: null, audit_pattern_source: null }, extra);
  try {
    // 1) RC as the continuation of AC, stopped while starting, with two unsent answers of AC (preview: nothing is sent)
    const base = await startOn(`${BASE}/gc/?preview=${SET}&reset=1&part=RC&src=e2e-starting`);
    const acOuts = PART('AC').sequences[0].map(k => G.units[k].out || k);
    const pend = [{ msg_id: 'e2e-unsent-1', action: 'gc_judgment' }, { msg_id: 'e2e-unsent-2', action: 'gc_judgment' }];
    await put(stopped(base, { linked_session_id: 'e2e-ac-session', done_parts: ['AC'], session_ordinal: 2, prev_patients: ['P051'],
      prev_outs: acOuts, outbox: pend, consent: Object.assign({}, base.consent, { inherited: true }) }));
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e-starting`);
    await page.waitForSelector('#evaluatorCard');
    const k1 = await keys(), d1 = k1.dr ? JSON.parse(k1.dr) : null;
    R.check(!k1.st, '[starting continuation] the stopped start is still stored as a session');
    R.check(!!d1 && d1.linked === 'e2e-ac-session' && d1.part === 'RC' && JSON.stringify(d1.done_parts) === '["AC"]' && d1.preview === true && d1.set_id === SET,
      `[starting continuation] draft ${String(k1.dr).slice(0, 240)}`);
    R.check(!!d1 && JSON.stringify(d1.pending) === JSON.stringify(pend), '[starting continuation] the unsent answers of the previous Part are not in the draft');
    R.check(!!d1 && d1.name === base.evaluator.name && d1.consent === true && d1.consent_inherited === true && JSON.stringify(d1.prev_outs) === JSON.stringify(acOuts),
      '[starting continuation] evaluator, consent or the previous answers not kept');
    const notice = await page.evaluate(() => (document.querySelector('#evaluatorCard .notice') || {}).textContent || '');
    R.check(notice === T('gc.consent.inherited'), `[starting continuation] not the continuation screen: "${notice}"`);
    await checkScreen(R, 'starting continuation');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const s2 = await page.evaluate(() => window.__GC_APP__.state());
    const ob = (s2.outbox || []).map(x => x.msg_id);
    R.check(s2.linked_session_id === 'e2e-ac-session' && ob.includes('e2e-unsent-1') && ob.includes('e2e-unsent-2'),
      `[starting continuation] the new session lost the link or the unsent answers: ${JSON.stringify([s2.linked_session_id, ob])}`);
    const seen = await page.evaluate(() => Array.from(document.querySelectorAll('#main .notice.info')).map(n => n.textContent));
    const rcOuts = s2.order.map(k => G.units[k].out || k), sameNo = rcOuts.join('|') === acOuts.join('|');
    R.check(JSON.stringify(seen) === JSON.stringify([TX(sameNo ? 'gc.seen.prevSameNoHtml' : 'gc.seen.prevSameHtml')]), `[starting continuation] notes ${JSON.stringify(seen)}`);
    await checkScreen(R, 'starting continuation group 1');
    // 2) a first session of the archived set v3 (a real, not a preview, session) stopped while starting, then the plain link:
    //    the ACTIVE set's start screen — not v3's start screen, not the 'try again' screen; the stopped start is gone
    R.allowSend = true;   // real (test) sessions: the visit beacon goes to the mock web app
    const v3 = await startOn(`${BASE}/gc/?preview=v3&reset=1&src=e2e-starting`);
    const st3 = stopped(v3, { is_test: true, outbox: [] });
    delete st3.preview;
    await put(st3);
    await page.goto(`${BASE}/gc/?src=e2e-starting`);
    await page.waitForSelector('#eligCard');
    const k3 = await keys();
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    const r3 = await page.evaluate(() => ({ set: window.GC_DATA.set_id, lf: !!document.getElementById('loadFailCard'), state: window.__GC_APP__.state(),
      parts: Array.from(document.querySelectorAll('[data-part]')).map(e => e.getAttribute('data-part')) }));
    const actParts = (ACT_DESIGN.gc ? ACT_DESIGN.gc.parts : []).map(p => p.id);
    R.check(r3.set === ACTIVE_GC && !r3.lf && r3.state === null && !k3.st && !k3.dr, `[starting v3] data ${r3.set} (expected the active GC set ${ACTIVE_GC}) loadfail ${r3.lf} stored ${!!k3.st} draft ${!!k3.dr}`);
    R.check(JSON.stringify(r3.parts) === JSON.stringify(actParts), `[starting v3] Parts on the start screen ${JSON.stringify(r3.parts)} (expected the active set's ${JSON.stringify(actParts)})`);
    // 3) a stopped continuation of the archived set with an unsent answer, then a link to another Part of the active set: decision D6 —
    //    not continued into the old set and not parked: the unsent answer goes to the unsent queue (sent from there, never dropped), the
    //    stopped start is cleared, and the active set's start screen says that the validation method changed (name prefilled, the
    //    link's Part preselected, eligibility and consent asked again)
    const st4 = stopped(v3, { is_test: true, session_id: 'e2e-v3-cont', linked_session_id: 'e2e-v3-first', outbox: [{ msg_id: 'e2e-unsent-3', action: 'gc_judgment' }] });
    delete st4.preview;
    await put(st4);
    const linkPart = actParts.find(id => id !== st4.part);
    await page.goto(`${BASE}/gc/?part=${linkPart}&src=e2e-starting`);
    await page.waitForSelector('#eligCard');
    const k4 = await keys();
    let queued4 = false;
    for (let w = 0; w < 25 && !queued4; w++) {
      const un = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('gc:state:v2:unsent') || '[]').map(p => p.msg_id); } catch (_) { return []; } });
      queued4 = un.includes('e2e-unsent-3') || R.posts.some(p => p.msg_id === 'e2e-unsent-3');
      if (!queued4) await sleep(200);
    }
    const note4 = await page.$eval('#changedNote', e => e.textContent).catch(() => null);
    R.check(!k4.st && !k4.dr && JSON.stringify(k4.parked) === '[]' && !(await page.$('#parkedCard')),
      `[starting archived cont, D6] stored ${!!k4.st} draft ${!!k4.dr} parked ${JSON.stringify(k4.parked)} card ${!!(await page.$('#parkedCard'))}`);
    R.check(queued4, '[starting archived cont, D6] the unsent answer of the stopped start is neither queued nor sent');
    R.check(note4 === T('gc.intro.changed'), `[starting archived cont, D6] method-changed notice "${note4}"`);
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    const f4 = await page.evaluate(() => ({ name: (document.getElementById('evName') || {}).value || '', set: window.GC_DATA.set_id, state: window.__GC_APP__.state(),
      pressed: Array.from(document.querySelectorAll('[data-part][aria-pressed="true"]')).map(e => e.getAttribute('data-part')),
      consent: !!(document.getElementById('evConsent') || {}).checked }));
    R.check(f4.name === v3.evaluator.name && f4.set === ACTIVE_GC && f4.state === null && JSON.stringify(f4.pressed) === JSON.stringify([linkPart]) && !f4.consent,
      `[starting archived cont, D6] start screen ${JSON.stringify(f4)} (expected the name "${v3.evaluator.name}", set ${ACTIVE_GC}, Part ${linkPart}, consent asked again)`);
    // 4) an unfinished session of the archived set (eval, with an unsent answer), then a link to another Part of the active set: parked
    //    (kept), not dropped; the notice names its Part as the previous method's (EF8)
    const st5 = Object.assign(JSON.parse(JSON.stringify(v3)), { is_test: true, session_id: 'e2e-v3-eval', outbox: [{ msg_id: 'e2e-unsent-4', action: 'gc_judgment' }] });
    delete st5.preview;
    await put(st5);
    await page.goto(`${BASE}/gc/?part=${linkPart}&src=e2e-starting`);
    await page.waitForSelector('#eligCard');
    const k5p = await keys();
    const card5 = await page.$eval('#parkedCard p', e => e.textContent).catch(() => '');
    R.check(!k5p.st && JSON.stringify(k5p.parked) === '["gc:parked:v2:e2e-v3-eval"]' && !!card5,
      `[starting parked] stored ${!!k5p.st} parked ${JSON.stringify(k5p.parked)} card ${!!card5}`);
    R.check(card5.includes(T('gc.parked.oldPart', { p: st5.part })), `[starting parked] the notice does not name the previous method: "${card5}"`);
    // 5) meanwhile another tab stores an unfinished session; '이전 검증 이어서 하기' here parks that session instead of overwriting it
    const other = Object.assign(JSON.parse(JSON.stringify(v3)), { session_id: 'e2e-other-tab', is_test: true });
    delete other.preview;
    await put(other, true);
    await Promise.all([page.waitForNavigation(), page.click('#parkedCard [data-act="unpark"]')]);
    await page.waitForFunction(() => { const s = window.__GC_APP__ && window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    const k5 = await keys();
    const otherKept = await page.evaluate(() => localStorage.getItem('gc:parked:v2:e2e-other-tab'));
    R.check(otherKept === JSON.stringify(other) && JSON.stringify(k5.parked) === '["gc:parked:v2:e2e-other-tab"]', `[unpark] parked ${JSON.stringify(k5.parked)}, other tab's session kept unchanged ${otherKept === JSON.stringify(other)}`);
    // the unparked session resumes on its own set without the question (the app's own reload: gc:resume_once)
    const r5 = await page.evaluate(() => ({ set: window.GC_DATA.set_id, sid: window.__GC_APP__.state().session_id, ask: !!document.getElementById('resumeAsk') }));
    R.check(!!k5.st && r5.set === 'v3' && r5.sid === 'e2e-v3-eval' && !r5.ask, `[unpark] resumed ${JSON.stringify(r5)}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// English UI (?lang=en): the evidence markers are English (lang="en" = <html lang>, labels from the English dictionary); a hidden
// source label that is Korean (a Korean clause or record name) carries lang="ko", an English one none. Every suite run above is in
// Korean (newPage), so this is the only check of the marker language in English.
async function runEnMarkers(browser) {
  const R = makeRun('enmarkers');
  const page = await newPage(browser, R, 'desktop');
  try {
    await page.goto(`${BASE}/gc/?preview=${SET}&reset=1&part=AC&lang=en&src=e2e-en`);
    await page.waitForSelector('#eligCard');
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await fillProfile(R);
    await sleep(200);
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 20000 });
    let marks = 0, koLabels = 0;
    await clickNext(R, 'en group intro');   // → the first judgment (the next ones need answers first)
    {
      const s = await S(page);
      const r = await page.evaluate(() => ({
        html: document.documentElement.lang,
        mks: Array.from(document.querySelectorAll('.gc-mks')).map(m => m.getAttribute('lang')),
        srcs: Array.from(document.querySelectorAll('.gc-refmk .ev-src')).map(e => ({ t: e.textContent, lang: e.getAttribute('lang') })),
        keys: Array.from(document.querySelectorAll('.gc-refmk .gc-mk-k')).map(e => e.textContent)
      }));
      R.check(r.html === 'en', `[en] <html lang> ${r.html}`);
      R.check(r.mks.length > 0 && r.mks.every(l => l === 'en'), `[en ${s.itemId}] marker groups lang ${JSON.stringify(r.mks)} (expected all "en")`);
      R.check(r.keys.every(k => !/[가-힣]/.test(k)), `[en ${s.itemId}] a Korean marker name ${JSON.stringify(r.keys)}`);
      r.srcs.forEach((x) => {
        const ko = /[가-힣]/.test(x.t);
        if (ko) koLabels++;
        R.check(ko ? x.lang === 'ko' : x.lang === null, `[en ${s.itemId}] hidden source label "${x.t.slice(0, 60)}" lang ${x.lang} (expected ${ko ? 'ko' : 'none'})`);
      });
      marks += r.srcs.length;
    }
    R.check(marks > 0, '[en] no evidence marker on the first judgments');
    R.note && R.note(`[en] ${marks} markers, ${koLabels} Korean hidden labels`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Backend mode
// ---------------------------------------------------------------------------------------------------------------------------
const cellVal = (v) => (v === 'TRUE' || v === 'true' ? true : v === 'FALSE' || v === 'false' ? false : v);
const tableOf = (sheets, name) => { const rows = sheets[name] || []; const h = rows[0] || []; return rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, cellVal(r[i])]))); };
async function getJson(u) { const r = await fetch(u); return r.json(); }

async function runBackend(browser) {
  const R = makeRun('backend');
  const cfg = { walk: (k) => k <= 2, refs: (k) => (k <= 3 ? 'cover' : 'none'), shots: (k) => k === 1, navAt: 2, recapEdit: true };
  const sessions = [];
  const plan = [['RC', 'iPhone 13', null], ['AC', 'desktop', 1], ['A', 'iPhone 13', null]];
  for (const [part, dev, ap] of plan) {
    await newPage(browser, R, dev);
    R.refTypes = new Set(); R.tabDone = new Set();
    try {
      const sess = await intro(R, { part, urlPart: part, apattern: ap });
      await runPart(R, sess, cfg);
      sessions.push(sess);
    } catch (e) { R.fail(`exception in ${part}: ${e.stack || e.message}`); await shot(R, `EXCEPTION_${part}`, true); }
    await R.ctx.close();
  }
  const sheets = await getJson(BASE + '/__sheets?app=gc');
  const SESS = tableOf(sheets, 'GC_Sessions'), PIL = tableOf(sheets, 'GC_Pilot'), JUD = tableOf(sheets, 'GC_Judgments');
  for (const sess of sessions) {
    const tag = `sheets ${sess.part}`, n = partItems(PART(sess.part));
    const row = SESS.find(r => r.SessionId === sess.sessionId);
    if (!R.check(!!row, `[${tag}] no GC_Sessions row`)) continue;
    R.check(row.Kind === sess.kind, `[${tag}] GC_Sessions.Kind "${row.Kind}" (expected ${sess.kind})`);
    R.check(row.Status === 'completed' && Number(row.ItemsDone) === n && Number(row.ItemsTotal) === n, `[${tag}] Status ${row.Status} ItemsDone ${row.ItemsDone}/${row.ItemsTotal}`);
    R.check(row.SetId === SET && row.IsTest === true && row.InstrumentVersion === INSTR[sess.kind], `[${tag}] SetId ${row.SetId} IsTest ${row.IsTest} Instrument ${row.InstrumentVersion}`);
    if (sess.kind !== 'main') R.check(String(row.AuditPattern) === String(sess.pattern), `[${tag}] AuditPattern ${row.AuditPattern} (expected ${sess.pattern})`);
    const pil = PIL.filter(r => r.SessionId === sess.sessionId), jud = JUD.filter(r => r.SessionId === sess.sessionId);
    if (sess.kind === 'main') {
      R.check(jud.length === n && !pil.length, `[${tag}] main session: ${jud.length} GC_Judgments rows, ${pil.length} GC_Pilot rows`);
      R.check(new Set(jud.map(r => r.ItemId)).size === n, `[${tag}] GC_Judgments: ${new Set(jud.map(r => r.ItemId)).size} distinct items (expected ${n})`);
      const badOrd = jud.filter(r => { const it = ITEM[r.ItemId]; return !it || Number(r.ItemOrder) !== sess.expOrd[it.id] || Number(r.UnitOrder) !== unitPos(sess.order, it); });
      R.check(!badOrd.length, `[${tag}] GC_Judgments ItemOrder/UnitOrder: ${badOrd.slice(0, 3).map(r => `${r.ItemId} ${r.ItemOrder}/${r.UnitOrder}`).join('; ')}`);
      continue;
    }
    R.check(!jud.length, `[${tag}] pilot session has ${jud.length} GC_Judgments rows`);
    R.check(pil.length === n && new Set(pil.map(r => r.ItemId)).size === n, `[${tag}] ${pil.length} GC_Pilot rows (${new Set(pil.map(r => r.ItemId)).size} items; expected ${n})`);
    const judges = sess.kind === 'rater_compare' ? JUDGES(sess.part).raters : JUDGES(sess.part).audits;
    let bad = 0;
    const each = (c, m) => { if (c) R.ok(); else { bad++; if (bad <= 15) R.fail(`[${tag}] ${m}`); else R.failed++; } };
    pil.forEach(r => {
      const it = ITEM[r.ItemId], a = it && sess.ans[it.id], op = it && sess.opened[it.id];
      if (!it || !a) { each(false, `unknown GC_Pilot item ${r.ItemId}`); return; }
      const w = WHO[sess.kind], ia = idxAt(it, 'A', sess.pattern), idA = w + (ia + 1), idB = w + (2 - ia), L = it.id;
      each(r.Kind === sess.kind && r.Part === sess.part && r.SetId === SET && r.IsTest === true, `${L} Kind ${r.Kind} Part ${r.Part} SetId ${r.SetId} IsTest ${r.IsTest}`);
      each(String(r.SidePattern) === String(sess.pattern), `${L} SidePattern ${r.SidePattern}`);
      each(r.IdentityA === idA && r.IdentityB === idB, `${L} IdentityA/B ${r.IdentityA}/${r.IdentityB} (expected ${idA}/${idB})`);
      each(r.JudgeA === judges[ia] && r.JudgeB === judges[1 - ia], `${L} JudgeA/B ${r.JudgeA}/${r.JudgeB}`);
      each(r.BaseItemId === it.base_id, `${L} BaseItemId ${r.BaseItemId}`);
      each(Number(r.ItemOrder) === sess.expOrd[it.id] && Number(r.UnitOrder) === unitPos(sess.order, it),
        `${L} ItemOrder ${r.ItemOrder} UnitOrder ${r.UnitOrder} (expected ${sess.expOrd[it.id]} / ${unitPos(sess.order, it)})`);
      each(r.PrefPosition === a.pref && r.Pref === (a.pref === 'same' ? 'same' : a.pref === 'A' ? idA : idB), `${L} PrefPosition ${r.PrefPosition} Pref ${r.Pref}`);
      each(r.PrefJudge === (a.pref === 'same' ? '' : judges[a.pref === 'A' ? ia : 1 - ia]), `${L} PrefJudge ${r.PrefJudge}`);
      const list = prefList(it, a.pref);
      each(r.PrefReasonCodes === picked(list, a.prefReasons).join(';') && r.PrefOther === (a.prefReasons.includes('other') ? a.prefOther : ''), `${L} PrefReasonCodes ${r.PrefReasonCodes} PrefOther "${r.PrefOther}"`);
      each(!r.ClientMismatch, `${L} ClientMismatch "${r.ClientMismatch}"`);
      each(Number(r.OpenedRefs) === op.refs && String(r.OpenedSource) === String(op.source), `${L} OpenedRefs ${r.OpenedRefs} OpenedSource ${r.OpenedSource} (expected ${op.refs} ${op.source})`);
      if (sess.kind === 'rater_compare') {
        each(r.PhysVerdict === a.rcv && r.R1Verdict === it.raters[0].verdict && r.R2Verdict === it.raters[1].verdict, `${L} PhysVerdict ${r.PhysVerdict} R1/R2 ${r.R1Verdict}/${r.R2Verdict}`);
        each(r.R1Correct === (a.rcv === it.raters[0].verdict) && r.R2Correct === (a.rcv === it.raters[1].verdict), `${L} R1Correct ${r.R1Correct} R2Correct ${r.R2Correct}`);
      } else {
        const pv = physOf(it, a.q1), ans1 = a.idxA === 0 ? a.A : a.B, ans2 = a.idxA === 0 ? a.B : a.A;
        each(r.PhysVerdict === pv && r.RaterAgree === a.q1.agree && r.RaterReasonCodes === (a.q1.agree ? '' : picked(raterReasons(it), a.q1.reasons).join(';')),
          `${L} PhysVerdict ${r.PhysVerdict} RaterAgree ${r.RaterAgree} RaterReasonCodes ${r.RaterReasonCodes}`);
        each(r.A1Agree === ans1.agree && r.A2Agree === ans2.agree, `${L} A1Agree ${r.A1Agree} A2Agree ${r.A2Agree} (a1 at ${a.idxA === 0 ? 'A' : 'B'})`);
        each(r.A1ReasonCodes === (ans1.agree ? '' : picked(auditReasons(it, it.audits[0]), ans1.reasons).join(';')) &&
          r.A2ReasonCodes === (ans2.agree ? '' : picked(auditReasons(it, it.audits[1]), ans2.reasons).join(';')), `${L} A1/A2ReasonCodes ${r.A1ReasonCodes} / ${r.A2ReasonCodes}`);
        each(r.AuditOrder === (a.idxA === 0 ? '1-2' : '2-1'), `${L} AuditOrder ${r.AuditOrder}`);
        each(r.A1FinalMatch === (pv === it.final) && r.A2FinalMatch === (pv === srcFinal(it, 2)) && r.RaterCorrect === (pv === it.rater.verdict), `${L} A1FinalMatch/A2FinalMatch/RaterCorrect`);
      }
    });
    if (!bad) R.log(`GC_Pilot ${sess.part}: ${n} rows checked`);
  }
  R.check(!JUD.some(r => /^(RC|AC)\//.test(String(r.ItemId))), `GC_Judgments has pilot item rows`);
  // GC summary → GC_PilotSummary
  const sum = await getJson(BASE + '/__gcsummary?tests=1');
  R.check(!sum.error, `buildGcSummary error: ${sum.error}`);
  const sh2 = await getJson(BASE + '/__sheets?app=gc');
  const PS = sh2.GC_PilotSummary || [];
  if (R.check(PS.length > 0, 'GC_PilotSummary missing or empty')) {
    fs.writeFileSync(path.join(OUT, 'backend_GC_PilotSummary.json'), JSON.stringify(PS, null, 1));
    for (const sess of sessions.filter(x => x.kind !== 'main')) {
      const lab = `${sess.kind === 'rater_compare' ? 'AI Rater 비교 (RC)' : 'AI Audit 비교 (AC)'} · 세트 ${SET} · Part ${sess.part}`;
      const p0 = PS.find(r => r[0] === lab), n = partItems(PART(sess.part));
      R.check(p0 && Number(p0[1]) === n, `[P-0] ${lab}: ${p0 && p0[1]} (expected ${n})`);
      const p1 = PS.filter(r => r[0] === lab)[1];
      R.check(p1 && Number(p1[1]) >= 1 && Number(p1[4]) >= 1 && Number(p1[7]) === n, `[P-1] ${lab}: ${JSON.stringify(p1 && p1.slice(0, 8))}`);
    }
    const txt = JSON.stringify(PS);
    R.check(/\[P-2\]/.test(txt) && /\[P-3\]/.test(txt), 'GC_PilotSummary has no [P-2]/[P-3] tables');
  }
  const ADJ = tableOf(sh2, 'GC_Adjudication');
  R.check(!ADJ.some(r => Object.values(r).some(v => /^(RC|AC)\//.test(String(v)))), 'GC_Adjudication contains pilot items');
  fs.writeFileSync(path.join(OUT, 'backend_sheets_counts.json'), JSON.stringify(Object.fromEntries(Object.entries(sh2).map(([k, v]) => [k, v.length])), null, 1));
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
(async () => {
  const t0 = Date.now();
  if (BACKEND) {   // real sessions run on the server's active GC set: meaningful only while that is the track set
    let act = null;
    try { act = await getJson(BASE + '/cases/active.json'); } catch (e) { console.error(`cannot read ${BASE}/cases/active.json: ${e.message}`); process.exit(1); }
    const gs = act.gc_set || act.set;
    if (gs !== SET) {
      console.log(`SKIPPED: --backend needs a mock whose cases/active.json gc_set is ${SET} (this server: ${gs}). New sessions there run ` +
        `set ${gs}; a v6 session in progress against the current backend is covered by tools/e2e_gc_v7.js (run live-v6).`);
      process.exit(0);
    }
  }
  console.log(`GC tracks e2e — ${BACKEND ? 'backend' : 'preview'} mode, set ${SET}, ${BASE}, screenshots → ${OUT}`);
  const browser = await chromium.launch();
  const RUNS = BACKEND ? { backend: () => runBackend(browser) } : {
    'rc-ac-iphone': () => chain(browser, 'rc-ac-iphone', 'iPhone 13', {}, 'RC', 'AC', CFG.phone, { urlPart: 'RC', apattern: 0, tour: true, resumeAt: 3 }),
    'a-b-iphone': () => chain(browser, 'a-b-iphone', 'iPhone 13', {}, 'A', 'B', CFG.phone, { urlPart: 'A', resumeAt: 4 }),
    'ac-rc-desktop': () => chain(browser, 'ac-rc-desktop', 'desktop', {}, 'AC', 'RC', CFG.desk, { apattern: 1, resumeAt: 5 }),
    'b-a-desktop': () => chain(browser, 'b-a-desktop', 'desktop', {}, 'B', 'A', CFG.desk, { urlPart: 'B' }),
    'rc-se-dark': () => chain(browser, 'rc-se-dark', 'iPhone SE', { colorScheme: 'dark' }, 'RC', null, { ...CFG.small, closeGateOnResume: true }, { urlPart: 'RC', apattern: 1, resumeAt: 6 }),
    'ac-se-dark': () => chain(browser, 'ac-se-dark', 'iPhone SE', { theme: 'dark' }, 'AC', null, CFG.small, { urlPart: 'AC', apattern: 0, resumeAt: 2 }),
    ipad: () => runProbe(browser),
    gate: () => runGate(browser),
    loadfail: () => runLoadFail(browser),
    previewsep: () => runPreviewSep(browser),
    starting: () => runStarting(browser),
    enmarkers: () => runEnMarkers(browser)
  };
  // the theme of each run (checkScreen compares <html data-theme> and the body colour)
  const names = Object.keys(RUNS).filter(n => !ONLY || ONLY.includes(n));
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(JOBS, names.length) }, async () => {
    while (i < names.length) {
      const n = names[i++];
      const t = Date.now();
      console.log(`▶ ${n}`);
      const R = await RUNS[n]();
      console.log(`■ ${n}: ${R.passed} passed, ${R.failed} failed${R.xfailed ? `, ${R.xfailed} expected failures` : ''} (${Math.round((Date.now() - t) / 1000)} s)`);
    }
  }));
  await browser.close();
  console.log('\n==== summary ====');
  let P = 0, F = 0, X = 0;
  RESULTS.forEach(R => {
    P += R.passed; F += R.failed; X += R.xfailed;
    console.log(`${R.name}: ${R.passed} passed, ${R.failed} failed, ${R.xfailed} xfail`);
    R.fails.slice(0, 40).forEach(m => console.log('   ✗ ' + m));
    if (R.fails.length > 40) console.log(`   … ${R.fails.length - 40} more`);
    const xs = {};
    R.xfails.forEach(m => { const id = m.split(':')[0]; xs[id] = (xs[id] || 0) + 1; });
    Object.entries(xs).forEach(([id, c]) => console.log(`   (xfail) ${id} × ${c} — ${KNOWN[id]}`));
    const sc = Object.entries(R.metrics.itemScreens).map(([k, v]) => `${k}: item page ${Math.min(...v)}–${Math.max(...v)} screens (median ${v.slice().sort((a, b) => a - b)[v.length >> 1]})`);
    if (sc.length) console.log('   ' + sc.join(' · '));
    if (R.metrics.focusHidden.length) console.log(`   focus outside the visible area: ${R.metrics.focusHidden.length}× e.g. ${R.metrics.focusHidden.slice(0, 3).join(' | ')}`);
    R.notes.slice(0, 5).forEach(m => console.log('   note: ' + m));
    if (R.refN) console.log(`   reference pop-ups opened: ${R.refN} (types: ${Array.from(R.allRefTypes || []).join(', ')})`);
  });
  console.log(`\nTOTAL ${P} passed, ${F} failed, ${X} expected failures — ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(F ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
