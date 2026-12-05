#!/usr/bin/env node
/**
 * End-to-end test of the GC track screens of a track set (default v6): the two pilot Parts — RC 'AI Rater 비교 검증'
 * (kind rater_compare) and AC 'AI Audit 비교 검증' (kind audit_compare) — and the two main Parts A (P051) and B (P011).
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
 * Backend mode (--backend; the server's repository must have cases/active.json gc_set = the track set): normal ?test=1 sessions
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
  .replace(/(guideline_text(?: 원문)?|guideline_quote|deduct_if)(를|가|는|와|로)?/g, (_, f, p) => FIELD_WORD[f.split(' ')[0]] + (p ? AFTER[p] : ''));
const ws = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const normQ = (s) => String(s || '').replace(/[‘’“”'"「」『』]/g, '').replace(/\s+/g, '').toLowerCase();
const pairCols = (vw) => ((vw >= 720 && vw < 1024) || vw >= 1180 ? 2 : 1);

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
  // the pilot gate: assets/features.js as served, or with gc_pilot: false while R.gate.pilot is false
  await ctx.route('**/assets/features.js*', async (route) => {
    const res = await route.fetch();
    let body = await res.text();
    if (!R.gate.pilot) {
      body = body.replace(/gc_pilot:\s*true/, 'gc_pilot: false');
      if (!/gc_pilot:\s*false/.test(body)) R.fail('could not close the pilot gate in assets/features.js');
    }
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
    R.fail(`console error: ${m.text()} ${url}`);
  });
  page.on('request', r => {
    const u = r.url();
    if (!/\/gc-exec(\?|$)|script\.google(usercontent)?\.com/.test(u)) return;
    if (!BACKEND) R.fail(`preview session sent ${r.method()} ${u}`);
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
  const r = await R.page.evaluate(({ src, flags }) => {
    const re = new RegExp(src, flags);
    const txt = document.body.innerText;
    const m = txt.match(re);
    const attrs = [];
    document.querySelectorAll('[aria-label], [title], [placeholder]').forEach(el => {
      ['aria-label', 'title', 'placeholder'].forEach(a => { const v = el.getAttribute(a); if (v && re.test(v)) attrs.push(v.slice(0, 60)); });
    });
    const bg = getComputedStyle(document.body).backgroundColor;
    return { sw: document.documentElement.scrollWidth, w: window.innerWidth, blind: m ? m[0] : null,
      ctx: m ? txt.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') : '', attrs, title: document.title,
      titleHit: re.test(document.title), theme: document.documentElement.getAttribute('data-theme'), bg, lang: document.documentElement.lang };
  }, { src: BLIND.re.source, flags: BLIND.re.flags });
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
  return { part: o.part, kind, pattern: s.audit_pattern, order: s.order, sessionId: s.session_id, seq: s.seq_index, ans: {}, opened: {}, k: 0, prefCount: { A: 0, B: 0, same: 0 } };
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
    counts: document.querySelectorAll('#main .gc-cnt').length, pt: !!document.querySelector('#main .gc-pt')
  }));
  const groups = Array.from(new Set(sess.order.flatMap(k => G.units[k].items.map(it => it.group)))).sort((a, b) => a - b);
  const gi = groups.indexOf(s.g) + 1, k = sess.order.reduce((a, key) => a + G.units[key].items.filter(it => it.group === s.g).length, 0);
  R.check(r.pills[0] === T('gc.grp.pill', { g: gi, n: groups.length }), `[${label}] group pill "${r.pills[0]}"`);
  R.check(r.h1 === T('gc.grp.h1', { g: gi, k }), `[${label}] group h1 "${r.h1}"`);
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
  } else R.check(!r.howto && !r.pt, `[${label}] how-to / patient card repeated on group ${gi}`);
  R.check(r.next === T('gc.dock.start'), `[${label}] start button "${r.next}"`);
  await checkScreen(R, label);
}

// every item of a grouped Part: '답변 u · 조합 c' pill, ① title, ① drugs = that combination; the evidence of every shown AI as
// markers in its reasoning (one per reference, none as a list)
async function checkItemHead(R, s, it, label) {
  const r = await R.page.evaluate(() => ({
    pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(p => p.textContent),
    h: ((document.querySelector('#gcS1h') || {}).textContent || ''),
    drugs: Array.from(document.querySelectorAll('#gcStep1 > .card > .cc-drugs .drug b, #gcStep1 .cc-drugs .drug b')).map(b => b.textContent)
  }));
  const loc = T('gc.combo.n', { n: it.combo });
  R.check(r.pills[0] === T('gc.grp.row', { u: s.u + 1, loc }), `[${label}] answer pill "${r.pills[0]}"`);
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
    kinds: Array.from(document.querySelectorAll('#main .gc-refmk')).map(b => b.getAttribute('data-kind'))
  }));
  R.check(r.n === want, `[${label}] ${r.n} evidence markers (expected ${want})`);
  R.check(r.lists === 0, `[${label}] a reference list is still shown (${r.lists})`);
  R.check(r.inWhy, `[${label}] an evidence marker outside the reasoning text`);
  R.check(r.kinds.every(k => ['guide', 'answer', 'crit', 'patient', 'other'].includes(k)), `[${label}] marker kinds ${r.kinds.join(',')}`);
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
// reload mid-item: the same item, the same answers (state and screen), the resume toast; optionally with the pilot gate closed
async function resumeCheck(R, label, closeGate) {
  const page = R.page;
  await sleep(600);   // 'other' text is saved 400 ms after typing
  const before = await S(page), snap0 = await pressedSnapshot(page);
  if (closeGate) R.gate.pilot = false;
  await page.reload();
  await page.waitForFunction(() => { const s = window.__GC_APP__ && window.__GC_APP__.state(); return s && s.screen === 'eval'; }, null, { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('toast').hidden, null, { timeout: 3000 }).catch(() => {});
  const toast = await page.$eval('#toast', e => (e.hidden ? '' : e.textContent));
  const after = await S(page), snap1 = await pressedSnapshot(page);
  if (closeGate) R.check(await page.evaluate(() => window.T2D_FEATURES && window.T2D_FEATURES.gc_pilot === false), `[${label}] the pilot gate is not closed after the reload`);
  R.check(after.stepIdx === before.stepIdx && after.itemId === before.itemId, `[${label}] resumed on ${after.itemId} (step ${after.stepIdx}), not ${before.itemId} (step ${before.stepIdx})`);
  R.check(after.session_id === before.session_id && after.resumes === before.resumes + 1, `[${label}] session ${after.session_id} resumes ${after.resumes}`);
  R.check(toast === T('gc.toast.resumed'), `[${label}] resume toast "${toast}"`);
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
    R.check(d.title === T('gc.refdlg.t.' + kindKey), `[${L}] title "${d.title}"`);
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
      if (units === 1) await checkGroupOrder(R, sess, `${tag} steps`);
      await checkGroupIntro(R, s, sess, `${tag} group ${s.g}`);
      if (units <= 2) await shot(R, `${tag}_group${s.g}`, true);
      await clickNext(R, `${tag} group ${s.g}`);
      continue;
    }
    if (s.i < 0) {
      units++;
      await checkUnitIntro(R, s, sess.kind, `${tag} unit ${s.u + 1}`);
      if (units === 1) await shot(R, `${tag}_unit1`);
      await clickNext(R, `${tag} unit ${s.u + 1}`);
      continue;
    }
    const it = ITEM[s.itemId], k = s.k, label = `${tag} #${k}`;
    sess.k = k;
    sess.opened[it.id] = { refs: 0, source: false, full: false, patient: false };
    R.check(itemKind(it) === sess.kind, `[${label}] item kind ${itemKind(it)} in a ${sess.kind} Part`);
    if (cfg.shots(k)) await shot(R, `${tag}_item${k}_start`);
    if (itemKind(it) === 'rater_compare') await driveRC(R, sess, it, k, cfg, label);
    else if (itemKind(it) === 'audit_compare') await driveAC(R, sess, it, k, cfg, label);
    else await driveMain(R, sess, it, k, cfg, label);
    if (s.g) { await checkItemHead(R, s, it, label); await checkMarkers(R, it, label); }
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
  phone: { walk: QUICK ? (k) => k === 1 : every(3), refs: () => 'all', shots: (k) => k <= 2 },
  desk: { walk: QUICK ? (k) => k === 1 : every(4), refs: () => 'cover', shots: (k) => k <= 2 },
  small: { walk: QUICK ? (k) => k === 1 : every(6), refs: (k) => (k % 3 === 1 ? 'cover' : 'none'), shots: (k) => k <= 2 }
};

async function chain(browser, name, dev, ctxOpts, first, second, cfg, o) {
  const R = makeRun(name);
  await newPage(browser, R, dev, ctxOpts);
  try {
    const sess1 = await intro(R, { part: first, urlPart: o.urlPart, apattern: o.apattern, tour: o.tour });
    await runPart(R, sess1, { ...cfg, resumeAt: o.resumeAt });
    if (second) {
      const sess2 = await continueTo(R, sess1, second, o);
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

// ---------------------------------------------------------------------------------------------------------------------------
// Backend mode
// ---------------------------------------------------------------------------------------------------------------------------
const cellVal = (v) => (v === 'TRUE' || v === 'true' ? true : v === 'FALSE' || v === 'false' ? false : v);
const tableOf = (sheets, name) => { const rows = sheets[name] || []; const h = rows[0] || []; return rows.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, cellVal(r[i])]))); };
async function getJson(u) { const r = await fetch(u); return r.json(); }

async function runBackend(browser) {
  const R = makeRun('backend');
  const cfg = { walk: (k) => k <= 2, refs: (k) => (k <= 3 ? 'cover' : 'none'), shots: (k) => k === 1 };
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
    gate: () => runGate(browser)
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
