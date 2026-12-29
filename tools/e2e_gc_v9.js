#!/usr/bin/env node
/**
 * End-to-end test of GC set v9 (kind audit_check, screen 'ak9', verdict_style 'deduct', site gc-v9.0 = APP_VERSION
 * 2026-12-09.gc-v9.0, instrument ak9, backend v9.5). P051 only: Part A = 2 CDSS answers, Part B = the other 2; per answer one of three
 * combinations (changeable) with 8 judgments each. Every expectation is derived from the set's data (gc/data/sets/v9/gc_items.js,
 * data/sets/v9/cases.js, data/sets/v9/design.js) and the i18n dictionaries — nothing about the items is hard-coded. The shared
 * infrastructure (choice screen, combination change, back button, summary, finish payload) is tools/e2e_gc_v8.js's; the judgment
 * screen checks are ak9's: ① marks only the AI rater's quotes; ② AI 채점 = verdict, element, type, reason, [감점 근거] [인용 근거 n];
 * ③ AI 감사 = mark, line, 감사 사유, 「AI 채점의 잘못」 (chips + folded explanation), [감점 근거] [인용 근거 n] [감사의 독립 채점];
 * each block's conditions, no-deduction cases, answer quotes (grouped per answer, 「이 자리에서 그대로 찾지 못한 인용」), readings,
 * patient-record quotes and evidence entries (guideline: Korean translation above the English original) equal the data; one panel at
 * a time per block; an AI audit quote never in ①/②, an AI rater quote never in ③. No Part time anywhere (PI 2026-12-09).
 *
 *   node tools/mock_gas_server.js 8801 &
 *   node tools/e2e_gc_v9.js [baseUrl=http://localhost:8801] [outDir] [--jobs=4] [--only=run,run] [--live=dfe0f1b]
 *   node tools/e2e_gc_v9.js <baseUrl of a mock whose cases/active.json gc_set is v9> [outDir] --backend [--live=…]
 *
 * --live=<git rev> (default dfe0f1b = the live site of 2026-12-07/08, GC set v8, site gc-v8.0): the runs 'live-v8' and 'be-go-*'
 * serve that revision's gc/index.html, gc/gc.js, gc/gc.css, gc/gc-config.js, i18n/gc.js and assets/features.js (git show; through
 * Playwright routes, the ENDPOINT rewritten to the mock) to create a v8 session the way the live site stores it, then open the working
 * tree's /gc/ on the same browser storage.
 *
 * Preview mode (default; any mock): sessions run through /gc/?preview=v9 and the test fails on any request to the GC web app.
 * Runs: data (static) · a0-iphone · a1-se-dark · a2-ipad-dark · a3-desk (Part A sequence s mod 2, then 'Part B 이어서 검증하기' with
 * sequence s+1 mod 2; combination of each answer = ((s + its place in the Part's first sequence) mod 3) + 1 → the four runs check all
 * 96 judgments, 'coverage') · en · switch · nav · switchrun · alone · race-done · resume (SF-1 rules) · live-v8.
 * Backend mode (a mock whose gc_set is v9): be-switch (first) · be-b · be-live-v8 · be-go-restart · be-go-done · be-go-draft ·
 * be-go-card · be-go-park · be-go-park-done — the go-live transitions from states the live v8 code leaves (unfinished → 「처음부터 다시 하기」 with RestartOf; finished Part → D1
 * 'Part A/B 시작하기' without a time; next-Part draft → D6; the landing GC card → a blank v9 start screen, restart_of).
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
const OUT = POS[1] || path.join(os.tmpdir(), 'gc-v9-shots');
const SET = 'v9';
const JOBS = Math.max(1, Number(opt('jobs', '4')) || 1);
const ONLY = opt('only', '') ? opt('only', '').split(',').map(s => s.trim()).filter(Boolean) : null;
const LIVE_REV = opt('live', 'dfe0f1b');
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
const G8 = loadWindowScript('gc/data/sets/v8/gc_items.js').GC_DATA;
const D8 = loadWindowScript('data/sets/v8/design.js').T2D_DESIGN;
if (!G || G.screen !== 'ak9' || G.verdict_style !== 'deduct' || !DESIGN.gc.parts.every(p => p.kind === 'audit_check')) throw new Error('set v9 is not an ak9 audit_check set');
const PARTS = DESIGN.gc.parts;
const PART = (id) => PARTS.find(p => p.id === id);
const NU = PARTS[0].sequences[0].length;   // answers per Part (v9: 2 — one patient × two CDSS)
const NPER = DESIGN.gc.sampling && DESIGN.gc.sampling.audit_check ? DESIGN.gc.sampling.audit_check.total : 8;   // judgments per combination (v9: 8)
const withMin = (txt, p, lang) => (minText(p, lang) ? txt + ' ' + minText(p, lang) : txt);   // set v9: no time on any button
const ITEM = {}, IDX = {};
Object.values(G.units).forEach(u => u.items.forEach((it, i) => { ITEM[it.id] = it; IDX[it.id] = i; }));
const AKV = GC_CONFIG.INSTRUMENT_VERSIONS.ak9;
const BACKEND_V9 = '2026-12-30.gc-backend-v10.3';   // the current backend (v9.5 = v9.4 + set v9's cells)
const outOf = (key) => CADATA.outputs[(G.units[key] && G.units[key].out) || key];
// the Part card's time: one value when both ends are equal (gc.js minutesRange — set v8: '약 40분')
const minText = (p, lang) => { const TT = lang === 'en' ? TE : T; if (!p.minutes) return ''; return p.minutes[0] === p.minutes[1] ? TT('gc.min.about', { m: p.minutes[0] }) : TT('gc.min.range', { lo: p.minutes[0], hi: p.minutes[1] }); };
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
  [G, G8].forEach(g => Object.values(g.units).forEach(u => {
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
  const R = { name, passed: 0, failed: 0, fails: [], notes: [], shotN: 0, refN: 0, rubN: 0, posts: [], dialogs: [], lang: 'ko', g: 0 };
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
    const sub = TT('gc.ak9.part.sub', { pts: partPatients(p).join(' · '), m: partModels(p).length });
    R.check(c.top.replace(/ /g, ' ') === (en ? p.label.en : p.label.ko) && c.n === null && c.sub === sub, `[${o.label}] card ${p.id}: "${c.top}" · count line "${c.n}" · "${c.sub}" (expected "${sub}")`);
    R.check(!p.minutes && !/분|min/.test(c.sub), `[${o.label}] card ${p.id}: a time "${c.sub}" (design minutes ${JSON.stringify(p.minutes)}; set v9 shows none)`);
    R.check(c.pressed === String(!done && p.id === o.selected) && c.disabled === done && c.done === done,
      `[${o.label}] card ${p.id} pressed ${c.pressed} disabled ${c.disabled} done ${c.done} (selected ${o.selected || '-'}, done ${o.done || []})`);
  });
  R.check(!/판정\s*\d+\s*건/.test(info.main) && !/약\s*\d+\s*(–\s*\d+\s*)?분/.test(info.main), `[${o.label}] a judgment count or a time on the start screen`);
  if (o.selected) {
    const p = PART(o.selected), X = en ? TXE : TX;
    R.check(!info.howHidden && info.howT === TT('gc.ak.how.title', { part: en ? p.label.en : p.label.ko }), `[${o.label}] how-box "${info.howT}"`);
    const li = [X('gc.ak8.how.1Html'), X('gc.ak.how.2Html'), X('gc.ak9.how.3Html')];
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
  R.check(s.c && s.u === 0 && s.stepIdx === 0 && s.nSteps === NU && s.nItems === 0, `first step: choice ${s.c} u ${s.u} steps ${s.nSteps} items ${s.nItems}`);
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
// ---------------------------------------------------------------------------------------------------------------------------
// Judgment screen (ak9): ① the CDSS answer (the AI rater's quotes marked; never the audit's) → ② AI 채점 [감점 근거] [인용 근거 n]
//   → 질문 1 → ③ AI 감사 (mark, line, 감사 사유, 「AI 채점의 잘못」 chips + folded explanation) [감점 근거] [인용 근거 n]
//   [감사의 독립 채점] → 질문 2. The expectations below are an independent mirror of the data (gc/data/sets/v9/gc_items.js)
// ---------------------------------------------------------------------------------------------------------------------------
const AK_PNL = { crit: 'gcAkCrit', r: 'gcAkCiteR', a: 'gcAkCiteA', critA: 'gcAkCritA', ind: 'gcAkInd' };
const PNL_STEP = { crit: 'gcStep2', r: 'gcStep2', critA: 'gcStep3', a: 'gcStep3', ind: 'gcStep3' };
const hasCond = (b) => !!((b && b.conds || []).length || (b && b.exempts || []).length);
// a block's conditions as the screen shows them: [tag, text] (감점하지 않는 경우: [no, scope + ' ' + text])
const condRows = (b) => ({ conds: (b.conds || []).map(c => [c.part, c.text]), ex: (b.exempts || []).map(x => [x.no, (x.scope ? x.scope + ' ' : '') + x.text]) });
// a prescription-table quote written as a JSON fragment ('"drug": "insulin glargine"', review F4): shown as the column name + the value,
//   found when this combination's table has that column with that value (case and spaces ignored)
const RXF = { drug: 'gc.ak9.rxF.drug', class: 'gc.ak9.rxF.class', dose: 'gc.ak.rx.dose', frequency: 'gc.ak.rx.freq', decision: 'gc.ak.rx.decision',
  titration: 'gc.ak.rx.titration', alternatives: 'gc.ak9.rxF.alt', reimbursement: 'gc.ak9.rxF.cover', monthly_cost_krw: 'gc.ak9.rxF.cost' };
const rxField = (q) => { const m = /^\s*"([A-Za-z_]+)"\s*:\s*"([^"]*)"\s*$/.exec(String(q || '')); return m && Object.prototype.hasOwnProperty.call(RXF, m[1]) ? { f: m[1], v: m[2] } : null; };
const nmRx = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase();
// was an answer quote found where it says (this combination's answer x.y / its prescription table) — the ① oracle's matching
function ansFound(it, x) {
  const out = outOf(it.unit);
  if (x.at === 'rx') {
    const fx = rxField(x.q), cb = out.combinations[it.combo - 1];
    return fx ? nmRx(fx.v) !== '' && (cb.prescription || []).some(rx => nmRx(rx[fx.f]) === nmRx(fx.v)) : evInRx(out, it.combo, x.q);
  }
  const ap = evAnswer(out, it.combo, x.at);
  return evSpans(ap.text, x.q).length > 0 || (!!ap.callout && evSpans(ap.callout, x.q).length > 0);
}
// the cited evidence of a block: entries in screen order + the count on the toggle (quotes, not entries)
function citeRows(it, b, lang) {
  const TT = lang === 'en' ? TE : T, rows = [], byAt = {};
  const qd = (x) => { const fx = x.at === 'rx' ? rxField(x.q) : null; return fx ? TT(RXF[fx.f]) + ' ' + fx.v : x.q; };
  (b.aq || []).forEach(x => {
    if (byAt[x.at]) { byAt[x.at].qs.push(qd(x)); byAt[x.at].nf += ansFound(it, x) ? 0 : 1; return; }
    rows.push(byAt[x.at] = { t: 'ans', src: x.at === 'rx' ? TT('gc.ak9.ansRx', { c: it.combo }) : TT('gc.ak9.ansQ', { q: x.at }), qs: [qd(x)], nf: ansFound(it, x) ? 0 : 1 });
  });
  (b.read || []).forEach(s => rows.push({ t: 'read', src: TT('gc.ak9.readK'), text: s }));
  if ((b.rq || []).length) rows.push({ t: 'rec', src: TT('gc.ak9.recK'), qs: b.rq.slice() });
  (b.ev || []).forEach(e => {
    let q = String(e.quote || '');
    if (e.kind === 'label' && /^국내 허가사항\s*:\s*/.test(q) && /^국내 허가사항/.test(e.src || '')) q = q.replace(/^국내 허가사항\s*:\s*/, '');
    rows.push({ t: 'ev', tag: e.id, src: e.src || '', page: e.page ? ' · ' + e.page : null, ko: e.kind === 'guide' && e.tr ? e.tr : null, text: q, guide: e.kind === 'guide' });
  });
  return { rows, n: (b.aq || []).length + (b.read || []).length + (b.rq || []).length + (b.ev || []).length };
}
const fold = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
// ak9FaultSegs mirror: a fault text split per category when it reads 'cat: …' for each of its categories in order
function faultSegs(f) {
  const txt = String(f.text || ''), cats = f.cats || [], at = [];
  let from = 0;
  for (let i = 0; i < cats.length; i++) {
    const k = txt.indexOf(cats[i] + ':', from);
    if (k < 0 || (i === 0 && txt.slice(0, k).trim())) return [{ cat: '', text: txt }];
    at.push(k); from = k + cats[i].length + 1;
  }
  return cats.length > 1 ? cats.map((c, i) => ({ cat: c, text: txt.slice(at[i] + c.length + 1, i + 1 < cats.length ? at[i + 1] : txt.length).trim() }))
    : [{ cat: '', text: cats.length ? txt.slice(at[0] + cats[0].length + 1).trim() : txt }];
}
const faultCats = (a) => { const cs = []; (a.faults || []).forEach(f => (f.cats || []).forEach(c => { if (!cs.includes(c)) cs.push(c); })); return cs; };

async function itemInfo(page) {
  return page.evaluate((pnlIds) => {
    const tx = (sel) => { const e = document.querySelector(sel); return e ? e.textContent : null; };
    const noMk = (el) => { if (!el) return null; const c = el.cloneNode(true); c.querySelectorAll('.gc-mks, .gc-refmk').forEach(x => x.remove()); return c.textContent; };
    const tgls = (sel) => Array.from(document.querySelectorAll(sel + ' .gc-ak-tgls > button.gc-ak-tgl[data-akt]')).map(b => ({ id: b.id, akt: b.getAttribute('data-akt'),
      lab: b.firstElementChild ? b.firstElementChild.textContent : null, n: (b.querySelector('.gc-ak-n') || {}).textContent || null,
      ex: b.getAttribute('aria-expanded'), ctl: b.getAttribute('aria-controls') }));
    // a 「감점 근거」 body: [[tag, text]] per list (conditions / no-deduction cases) + the headings
    const conds = (root) => root ? { hs: Array.from(root.querySelectorAll(':scope > h4.gc-ak9-h')).map(h => h.textContent),
      conds: Array.from(root.querySelectorAll(':scope > ul.gc-ak9-conds:not(.ex) > li')).map(li => [li.querySelector('.gc-ak9-tag').textContent, li.querySelector('.gc-ak9-ct').textContent]),
      ex: Array.from(root.querySelectorAll(':scope > ul.gc-ak9-conds.ex > li')).map(li => [li.querySelector('.gc-ak9-tag').textContent, li.querySelector('.gc-ak9-ct').textContent]) } : null;
    // a 「인용 근거」 body: one row per entry
    const cites = (root) => root ? Array.from(root.querySelectorAll(':scope > ul.gc-ak9-ents > li.gc-ak-ent')).map(li => {
      const src = li.querySelector(':scope > p.gc-ak-ent-src'), tag = src && src.querySelector('.gc-ak9-tag'), pg = src && src.querySelector('.gc-ak9-page');
      const sp = src && tag ? Array.from(src.children).find(x => !x.classList.contains('gc-ak9-tag') && !x.classList.contains('gc-ak9-page')) : null;
      return { src: src ? (tag ? null : src.textContent) : null, tag: tag ? tag.textContent : null, name: sp ? sp.textContent : null, page: pg ? pg.textContent : null,
        qs: Array.from(li.querySelectorAll(':scope > blockquote.gc-ak-cq')).map(q => q.textContent), qcls: Array.from(li.querySelectorAll(':scope > blockquote.gc-ak-cq')).map(q => q.className),
        nf: li.querySelectorAll(':scope > p.qloc.miss').length, pt: !!li.querySelector(':scope > button[data-act="patient"]'),
        t: (li.querySelector(':scope > p.gc-ak-ent-t') || {}).textContent || null,
        ko: (li.querySelector('.gc-psg2 .gc-psg-ko') || {}).textContent || null, en: (li.querySelector('.gc-psg2 .gc-psg-en') || {}).textContent || null,
        hs: Array.from(li.querySelectorAll('.gc-psg2 > p.gc-psg-h')).map(h => h.textContent) };
    }) : null;
    const pnl = (id) => { const p = document.getElementById(id); return p ? { hidden: p.hidden, role: p.getAttribute('role'), lab: p.getAttribute('aria-labelledby'),
      guide: p.hasAttribute('data-guide'), step: (p.closest('li.gc-step') || {}).id || null, cq: Array.from(p.querySelectorAll('blockquote.gc-ak-cq')).map(q => q.className) } : null; };
    const P = {};
    pnlIds.forEach(id => { P[id] = pnl(id); });
    const s1 = document.getElementById('gcStep1'), s2 = document.getElementById('gcStep2'), s3 = document.getElementById('gcStep3');
    const ind = document.getElementById('gcAkInd');
    const det = (root, key) => { const d = root && root.querySelector(`details[data-akm="${key}"]`); return d ? { sum: d.querySelector(':scope > summary').textContent, open: d.open } : null; };
    const faults = s3 && s3.querySelector('.gc-ak9-faults');
    const fb = document.querySelector('#gcStep1 .gc-ak-ans [data-act="fullans"]');
    return {
      pills: Array.from(document.querySelectorAll('#main .case-head .pill')).map(e => e.textContent), h1: tx('#gcTitle'),
      steps: Array.from(document.querySelectorAll('ol.gc-steps > li')).map(li => li.id),
      rxK: tx('#gcStep1 .gc-ak-rx > h3'), drugs: Array.from(document.querySelectorAll('#gcStep1 .gc-ak-rx .cc-drugs .drug b')).map(b => b.textContent),
      qK: tx('#gcStep1 .gc-ak-q > h3'), qt: tx('#gcStep1 .gc-ak-q .gc-ak-qt'), ansK: tx('#gcStep1 .gc-ak-ans > h3'), ans: tx('#gcStep1 .gc-ak-ans > .gc-ans-body'),
      hlR: s1 ? s1.querySelectorAll('mark.gc-hl.r').length : 0, hlA: s1 ? s1.querySelectorAll('mark.gc-hl.a, .gc-hl.a').length : 0,
      miss1: s1 ? s1.querySelectorAll('.gc-ak-miss, .gc-ak-ansmiss').length : 0,
      fullBtn: fb ? { t: fb.textContent, pop: fb.getAttribute('aria-haspopup') } : null,
      rVd: tx('#gcStep2 .gc-step-aside .vd'), elemT: tx('#gcStep2 .gc-ak-elem-t'), rCat: tx('#gcStep2 .gc-cat'),
      rH: Array.from(document.querySelectorAll('#gcStep2 > .gc-step-body > h3.mini, #gcStep2 h3.mini')).map(h => h.textContent),
      rWhy: noMk(s2 && s2.querySelector('p.gc-why')),
      tglR: tgls('#gcStep2'), tglA: tgls('#gcStep3'), P,
      critR: conds(document.getElementById('gcAkCrit')), citeR: cites(document.getElementById('gcAkCiteR')),
      critA: conds(document.getElementById('gcAkCritA')), citeA: cites(document.getElementById('gcAkCiteA')),
      ind: ind ? { v: tx('#gcAkInd .gc-ak9-indv'), vd: tx('#gcAkInd .gc-ak9-indv .vd'), why: noMk(ind.querySelector(':scope > p.gc-why')),
        c: det(ind, 'ind:c'), r: det(ind, 'ind:r'), crit: conds(ind.querySelector('details[data-akm="ind:c"]')), cites: cites(ind.querySelector('details[data-akm="ind:r"]')) } : null,
      slot: tx('#gcAuditSlot'), mk3: tx('#gcStep3 .gc-step-aside .mk'), line3: tx('#gcStep3 .gc-ak-line'), cat3: tx('#gcStep3 .gc-cat'),
      a3H: s3 ? Array.from(s3.querySelectorAll('h3.mini')).map(h => h.textContent) : [],
      why3: noMk(s3 && s3.querySelector(':scope p.gc-why')),
      faults: faults ? { h: tx('#gcStep3 .gc-ak9-faults > h3'), cats: Array.from(faults.querySelectorAll(':scope > p.gc-ak9-cats > .gc-ak9-cat')).map(e => e.textContent),
        more: det(faults, 'fault'), segs: Array.from(faults.querySelectorAll('.gc-ak9-fault')).map(f => [(f.querySelector('.gc-ak9-cat') || {}).textContent || '', noMk(f.querySelector('p.gc-why'))]) } : null,
      akgo: document.querySelectorAll('#main [data-akgo]').length, srcBtn: document.querySelectorAll('#main .gc-ak-srcbtn').length,
      rub: Object.fromEntries([['r', '#gcAkCrit'], ['a', '#gcAkCritA'], ['i', '#gcAkInd'], ['all', '#main']].map(([k, sel]) => [k, Array.from(document.querySelectorAll(sel + ' [data-act="rubric"]'))
        .map(b => [b.textContent, b.getAttribute('aria-haspopup'), b.parentElement && b.parentElement.id])])),
      peers: document.querySelectorAll('#main .gc-peer, #main [data-peer]').length,
      kicker: tx('#dock .dock-kicker > span'), next: tx('#dock [data-act="next"]'), back: !!document.querySelector('#dock [data-act="back"]'),
      top: document.getElementById('topbarProgress').textContent, patientBtn: !document.getElementById('patientBtn').hidden
    };
  }, Object.values(AK_PNL));
}
// compare a 「감점 근거」 body with a block
function checkConds(R, label, got, b) {
  const en = R.lang === 'en', TT = en ? TE : T, w = condRows(b);
  const hs = (w.conds.length ? [TT('gc.ak9.condK')] : []).concat(w.ex.length ? [TT('gc.ak9.exK')] : []);
  R.check(!!got && JSON.stringify(got.hs) === JSON.stringify(hs) && JSON.stringify(got.conds) === JSON.stringify(w.conds) && JSON.stringify(got.ex) === JSON.stringify(w.ex),
    `[${label}] 「감점 근거」 ${JSON.stringify(got).slice(0, 300)} (expected headings ${JSON.stringify(hs)}, ${w.conds.length} conditions, ${w.ex.length} no-deduction cases)`);
}
// compare a 「인용 근거」 body with a block (who: 'r' AI rater / 'a' AI audit — the quote colour)
function checkCites(R, label, got, it, b, who) {
  const w = citeRows(it, b, R.lang), en = R.lang === 'en', TT = en ? TE : T;
  if (!R.check(!!got && got.length === w.rows.length, `[${label}] ${got ? got.length : 'no'} cited-evidence entries (expected ${w.rows.length})`)) return w;
  w.rows.forEach((e, i) => {
    const g = got[i];
    let ok;
    if (e.t === 'ans') ok = g.src === e.src && JSON.stringify(g.qs) === JSON.stringify(e.qs) && g.qcls.every(c => c === 'gc-ak-cq ' + who) && g.nf === e.nf && !g.pt;
    else if (e.t === 'read') ok = g.src === e.src && g.t === e.text && !g.qs.length;
    else if (e.t === 'rec') ok = g.src === e.src && JSON.stringify(g.qs) === JSON.stringify(e.qs) && g.qcls.every(c => c === 'gc-ak-cq ' + who) && g.pt;
    else ok = g.tag === e.tag && g.name === e.src && g.page === e.page && (e.ko ? (g.ko === e.ko && g.en === e.text && JSON.stringify(g.hs) === JSON.stringify([TT('gc.ak.psgKo'), TT('gc.ak.psgEn')]) && g.t === null)
      : (g.t === e.text && g.ko === null));
    R.check(ok, `[${label}] cited evidence ${i + 1}: ${JSON.stringify(g).slice(0, 400)} (expected ${JSON.stringify(e).slice(0, 400)})`);
    if (e.t === 'ans' && e.nf) R.nf = (R.nf || 0) + e.nf;
    if (e.t === 'ans' && ok) {
      const nx = g.qs.filter(q => Object.values(RXF).some(k => q.startsWith((R.lang === 'en' ? TE : T)(k) + ' '))).length;
      R.rxf = (R.rxf || 0) + nx;
      if (nx && /^a\d/.test(R.name)) COVER.rxf.add(`${it.id}|${who}`);
    }
    if (e.t === 'ev' && e.ko) R.koPsg = (R.koPsg || 0) + 1;
  });
  return w;
}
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
  // ① the regimen (rx order), the question, the answer, the full answer as a pop-up button; only the AI rater's quotes are marked —
  //   never the audit's (PI 2026-12-09: each AI block's evidence stays in its own block)
  R.check(d.rxK === TT('gc.ak.rxK', { c: it.combo }) && JSON.stringify(d.drugs) === JSON.stringify(rxDrugs(it.unit, it.combo)), `[${label}] ① regimen "${d.rxK}" drugs ${JSON.stringify(d.drugs)} (expected ${JSON.stringify(rxDrugs(it.unit, it.combo))})`);
  const qt = it.question_text ? questionText(it.question_text) : '';
  R.check(d.qK === TT('gc.ak.qK', { q: it.question }) + ' · ' + TT('ca.instrument.q.' + it.question) && d.qt === (qt || null), `[${label}] ① question "${d.qK}" / "${d.qt}"`);
  R.check(d.ansK === TT('gc.ak.ansHereK') && String(d.ans || '').includes(ansParts(it.unit, it.combo, it.question)), `[${label}] ① answer "${d.ansK}"`);
  R.check(!!d.fullBtn && d.fullBtn.t === TT('gc.ak.ansAll') && d.fullBtn.pop === 'dialog', `[${label}] ① 「전체 답변 보기」 ${JSON.stringify(d.fullBtn)}`);
  R.check(d.hlA === 0, `[${label}] ① shows ${d.hlA} AI-audit marks (the audit's quotes belong to ③ only)`);
  const e1 = evStep1(it, outOf(it.unit), false);
  R.check(e1.legR ? d.hlR > 0 : d.hlR === 0, `[${label}] ① ${d.hlR} AI-rater marks (expected ${e1.legR ? 'some' : 'none'})`);
  if (e1.legR) R.hl1 = (R.hl1 || 0) + 1;
  // ② the AI rater in 감점 words; its own evidence only
  R.check(d.rVd === vLabel(rv, R.lang) && d.elemT === `${it.element} · ${it.title}`, `[${label}] ② verdict "${d.rVd}" (expected "${vLabel(rv, R.lang)}") element "${d.elemT}"`);
  R.check(d.rWhy === (screenTerms(it.rater.reason || '').trim() || '—'), `[${label}] ② reason "${String(d.rWhy).slice(0, 60)}…" (expected screenTerms + 감점 words)`);
  R.check((rv === 'deducted' && it.rater.type) ? !!d.rCat && d.rCat.includes(it.rater.type) || en : d.rCat === null, `[${label}] ② 감점 유형 "${d.rCat}" (verdict ${rv}, type "${it.rater.type}")`);
  const P = d.P;
  const tglOk = (b, labKey, nWant) => {
    const pp = P[AK_PNL[b.akt]], closed = !(rev && PNL_STEP[b.akt] === 'gcStep2') && !revisit;
    R.check(!!pp && b.id === AK_PNL[b.akt] + 'T' && b.ctl === AK_PNL[b.akt] && b.lab === TT(labKey) && b.ex === String(!pp.hidden) && pp.role === 'region' && pp.lab === b.id && pp.step === PNL_STEP[b.akt] && (!closed || pp.hidden),
      `[${label}] toggle ${b.akt}: ${JSON.stringify(b)} panel ${JSON.stringify(pp)} (expected "${TT(labKey)}" in ${PNL_STEP[b.akt]})`);
    R.check(b.n === (nWant >= 2 ? String(nWant) : null), `[${label}] toggle ${b.akt}: count "${b.n}" (expected ${nWant >= 2 ? nWant : 'none'})`);
  };
  const LR = citeRows(it, it.rater, R.lang);
  const wantRT = (hasCond(it.rater) ? ['crit'] : []).concat(LR.rows.length ? ['r'] : []);
  R.check(JSON.stringify(d.tglR.map(b => b.akt)) === JSON.stringify(wantRT), `[${label}] ② toggles ${JSON.stringify(d.tglR.map(b => b.akt))} (expected ${JSON.stringify(wantRT)})`);
  d.tglR.forEach(b => tglOk(b, b.akt === 'crit' ? 'gc.ak9.tglCond' : 'gc.ak9.tglCite', b.akt === 'r' ? LR.n : 0));
  if (hasCond(it.rater)) checkConds(R, label + ' ② 감점 근거', d.critR, it.rater);
  const rubW = (on, pid) => (on && RUB_EL(it) ? [[TT('gc.ak9.rubBtn'), 'dialog', pid]] : []);
  R.check(JSON.stringify(d.rub.r) === JSON.stringify(rubW(hasCond(it.rater), AK_PNL.crit)) && !d.rub.i.length,
    `[${label}] ② 「채점 기준 전체」 ${JSON.stringify(d.rub)} (expected ${JSON.stringify(rubW(hasCond(it.rater), AK_PNL.crit))}; none in 「감사의 독립 채점」)`);
  R.check(d.rub.all.length === d.rub.r.length + (rev ? d.rub.a.length : 0), `[${label}] 「채점 기준 전체」 outside the 「감점 근거」 panels ${JSON.stringify(d.rub.all)}`);
  if (LR.rows.length) checkCites(R, label + ' ② 인용 근거', d.citeR, it, it.rater, 'r');
  R.check(!['crit', 'r'].some(kk => P[AK_PNL[kk]] && P[AK_PNL[kk]].cq.some(c => / a$/.test(c))), `[${label}] an AI-audit quote inside ②`);
  R.check(!d.akgo && !d.srcBtn && !d.peers, `[${label}] pointers between the blocks / source buttons / peer markers (${d.akgo} ${d.srcBtn} ${d.peers})`);
  if (!rev) {
    R.check(!!d.slot && d.slot.includes(TT('gc.audit.title')) && !d.tglA.length && !P[AK_PNL.a] && !P[AK_PNL.critA] && !P[AK_PNL.ind], `[${label}] the locked AI 감사 "${d.slot}"`);
  } else {
    const mk = markKey(a.mark), ex = screenTerms(a.explanation || '').trim();
    R.check(d.slot === null && d.mk3 === MARK[mk] + ' ' + TT(`gc.instrument.mark.${mk}.label`), `[${label}] ③ mark "${d.mk3}"`);
    R.check(d.line3 === akLineText(it, R.lang), `[${label}] ③ line "${d.line3}" (expected "${akLineText(it, R.lang)}")`);
    R.check(d.a3H[0] === TT('gc.ak9.auditReason') && d.why3 === (ex || '—') && d.cat3 === null, `[${label}] ③ 감사 사유 "${d.a3H[0]}" "${String(d.why3).slice(0, 60)}…" category line "${d.cat3}"`);
    // 「AI 채점의 잘못」: the categories as chips (shown), the explanation folded (closed on a first visit), one paragraph per category
    const fc = faultCats(a);
    if (fc.length) {
      const segs = [];
      (a.faults || []).forEach(f => faultSegs(f).forEach(sg => { if (sg.text) segs.push([sg.cat, screenTerms(sg.text)]); }));
      const f = d.faults || {};
      R.check(f.h === TT('gc.ak9.faultK') && f.cats.length === fc.length && (en || JSON.stringify(f.cats) === JSON.stringify(fc)) && !!f.more && f.more.sum === TT('gc.ak9.faultMore') && (revisit || !f.more.open),
        `[${label}] ③ 「AI 채점의 잘못」 ${JSON.stringify(f).slice(0, 300)} (expected chips ${JSON.stringify(fc)}, explanation folded)`);
      R.check(f.segs && f.segs.length === segs.length && f.segs.every((s, i) => (en || s[0] === segs[i][0]) && s[1] === segs[i][1]),
        `[${label}] ③ fault explanation ${JSON.stringify(f.segs).slice(0, 300)} (expected ${JSON.stringify(segs).slice(0, 300)})`);
      R.fc = (R.fc || 0) + 1;
    } else R.check(d.faults === null, `[${label}] ③ 「AI 채점의 잘못」 without faults`);
    const LA = citeRows(it, a, R.lang);
    const wantA = (hasCond(a) ? ['critA'] : []).concat(LA.rows.length ? ['a'] : []).concat(a.indep ? ['ind'] : []);
    R.check(JSON.stringify(d.tglA.map(b => b.akt)) === JSON.stringify(wantA), `[${label}] ③ toggles ${JSON.stringify(d.tglA.map(b => b.akt))} (expected ${JSON.stringify(wantA)})`);
    d.tglA.forEach(b => tglOk(b, b.akt === 'critA' ? 'gc.ak9.tglCond' : b.akt === 'a' ? 'gc.ak9.tglCite' : 'gc.ak9.tglInd', b.akt === 'a' ? LA.n : 0));
    if (hasCond(a)) checkConds(R, label + ' ③ 감점 근거', d.critA, a);
    R.check(JSON.stringify(d.rub.a) === JSON.stringify(rubW(hasCond(a), AK_PNL.critA)), `[${label}] ③ 「채점 기준 전체」 ${JSON.stringify(d.rub.a)}`);
    if (LA.rows.length) checkCites(R, label + ' ③ 인용 근거', d.citeA, it, a, 'a');
    R.check(!['critA', 'a', 'ind'].some(kk => P[AK_PNL[kk]] && P[AK_PNL[kk]].cq.some(c => / r$/.test(c))), `[${label}] an AI-rater quote inside ③`);
    if (a.indep) {
      const ind = a.indep, I = d.ind || {}, LI = citeRows(it, ind, R.lang), iw = screenTerms(ind.reason || '').trim();
      R.check(I.vd === vLabel(ind.verdict, R.lang) && I.v === TT('gc.ak9.indV') + ' ' + vLabel(ind.verdict, R.lang) && I.why === (iw || null),
        `[${label}] ③ 감사의 독립 채점 "${I.v}" "${String(I.why).slice(0, 60)}…" (expected ${vLabel(ind.verdict, R.lang)})`);
      R.check(hasCond(ind) ? (!!I.c && I.c.sum === TT('gc.ak9.tglCond')) : I.c === null, `[${label}] ③ 독립 채점 「감점 근거」 ${JSON.stringify(I.c)}`);
      R.check(LI.rows.length ? (!!I.r && I.r.sum === TT('gc.ak9.citeN', { n: LI.n })) : I.r === null, `[${label}] ③ 독립 채점 「인용 근거」 ${JSON.stringify(I.r)} (expected ${LI.n})`);
      if (hasCond(ind)) checkConds(R, label + ' 독립 감점 근거', I.crit, ind);
      if (LI.rows.length) checkCites(R, label + ' 독립 인용 근거', I.cites, it, ind, 'a');
      if (ind.verdict !== it.rater.verdict) R.indDiff = (R.indDiff || 0) + 1;
    }
  }
  R.check(d.kicker === TT('gc.ak8.kickerItem', { p, m, k, n }), `[${label}] dock kicker "${d.kicker}"`);
  const next = k < n ? TT('gc.dock.next') : u < sess.order.length - 1 ? TT('gc.ak8.nextAns') : TT('gc.ak.toFinal');
  R.check(d.next === next && d.back, `[${label}] dock "${d.next}" back ${d.back} (expected "${next}")`);
  const top = TT('gc.ak.topModel', { l: m }) + ' · ' + p + ' · ' + (u + 1) + '/' + sess.order.length + ' · ' + TT('gc.ak.topItem', { k, n });
  R.check(d.top === top && d.patientBtn, `[${label}] top bar "${d.top}" (expected "${top}")`);
  await checkScreen(R, label);
}
// open / close a toggle: one panel at a time per block, the other block untouched, opened.* tracking
const TGL_OTHERS = { crit: ['r'], r: ['crit'], critA: ['a', 'ind'], a: ['critA', 'ind'], ind: ['critA', 'a'] };
async function toggle(R, sess, it, key, label) {
  const page = R.page, rec = sess.opened[it.id];
  const before = await page.evaluate((ids) => Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, !!document.getElementById(id) && !document.getElementById(id).hidden])), AK_PNL);
  await page.click(`#${AK_PNL[key]}T`);
  await sleep(80);
  const after = await page.evaluate((ids) => Object.fromEntries(Object.entries(ids).map(([k, id]) => { const p = document.getElementById(id), b = document.getElementById(id + 'T');
    return [k, { open: !!p && !p.hidden, shown: !!p && p.getClientRects().length > 0, ex: b ? b.getAttribute('aria-expanded') : null, guide: !!p && p.hasAttribute('data-guide'),
      sw: p ? p.scrollWidth : 0, cw: p ? p.clientWidth : 0 }]; })), AK_PNL);
  const nowOpen = !before[key];
  R.check(after[key].open === nowOpen && after[key].ex === String(nowOpen) && (!nowOpen || after[key].shown), `[${label}] toggle ${key}: open ${after[key].open} aria-expanded ${after[key].ex} (expected ${nowOpen})`);
  if (nowOpen) {
    TGL_OTHERS[key].forEach(o => R.check(!after[o].open, `[${label}] toggle ${key} opened while ${o} stays open (one at a time per block)`));
    R.check(after[key].sw <= after[key].cw + 1, `[${label}] the open ${key} panel scrolls sideways (${after[key].sw} > ${after[key].cw})`);
    Object.keys(AK_PNL).filter(o => PNL_STEP[o] !== PNL_STEP[key]).forEach(o => R.check(after[o].open === before[o], `[${label}] toggle ${key} changed ${o} in the other block`));
    if (key === 'crit' || key === 'critA') rec.criterion = true;
    else if (key === 'ind') rec.indep++;
    else { rec.cites++; if (after[key].guide) rec.source = true; }
  }
  const o = ((await S(page)).j || {}).opened || {};
  R.check(!!o.criterion === rec.criterion && (Number(o.cites) || 0) === rec.cites && !!o.source === rec.source && (Number(o.indep) || 0) === rec.indep,
    `[${label}] opened ${JSON.stringify(o)} (expected ${JSON.stringify(rec)})`);
  return nowOpen;
}
// a folded <details> inside a panel (the fault explanation, the independent scoring's evidence): opens, stays inside the page width
async function openMore(R, sel, label) {
  const page = R.page;
  const d = await page.$(sel);
  if (!d) return false;
  await page.click(`${sel} > summary`);
  await sleep(60);
  const r = await page.evaluate((s) => { const e = document.querySelector(s); return { open: e.open, sw: document.documentElement.scrollWidth, w: innerWidth }; }, sel);
  R.check(r.open && r.sw <= r.w + 1, `[${label}] ${sel}: open ${r.open}, page ${r.sw}/${r.w}`);
  return true;
}

const flagDiff = (g, w) => {
  const s = String(g == null ? '(none)' : g), t = String(w == null ? '(none)' : w);
  let i = 0;
  while (i < s.length && s[i] === t[i]) i++;
  return `at ${i}: "${s.slice(i, i + 24)}" (expected "${t.slice(i, i + 24)}"; lengths ${s.length} / ${t.length})`;
};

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
  const e1 = evStep1(it, out, false);   // ak9: the audit's quotes never in ① nor in this dialog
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

// 「채점 기준 전체」 (review 2026-12-09): the element's whole rubric (applies to · every deduction condition and no-deduction case with
//   its examples · the definitions, folded) as a dialog from ② or ③ 「감점 근거」; the texts = GC_DATA.rubric (cases/expert/gc_rubric_v9.json)
const RUB_EL = (it) => (G.rubric && G.rubric.elements && G.rubric.elements[it.element]) || null;
async function checkRubric(R, sess, it, from, label, how) {
  const page = R.page, rec = sess.opened[it.id], en = R.lang === 'en', TT = en ? TE : T, r = RUB_EL(it), L = `${label} rubric ${from}`;
  const btn = `#${from === 'r' ? AK_PNL.crit : AK_PNL.critA} [data-act="rubric"]`;
  await page.click(btn);
  await page.waitForSelector('#refDlg:not([hidden])', { timeout: 4000 });
  await sleep(100);
  rec.rubric++;
  const d = await page.evaluate(() => {
    const dlg = document.getElementById('refDlg'), b = document.getElementById('refDlgBody');
    const rows = (sel) => Array.from(b.querySelectorAll(sel + ' > li')).map(li => ({ tag: li.querySelector(':scope > .gc-ak9-tag').textContent,
      scope: (li.querySelector(':scope > .gc-ak9-ct > .gc-ak9-scope') || {}).textContent || '', text: (li.querySelector(':scope > .gc-ak9-ct > span[lang="ko"]') || {}).textContent,
      ex: Array.from(li.querySelectorAll(':scope .gc-rub-exs > li')).map(x => x.textContent), exk: (li.querySelector(':scope .gc-rub-exk') || {}).textContent || null }));
    const det = b.querySelector('details.gc-rub-terms');
    return { open: !dlg.hidden, role: dlg.getAttribute('role'), modal: dlg.getAttribute('aria-modal'), title: document.getElementById('refDlgTitle').textContent,
      el: (b.querySelector('.gc-rub > .gc-rub-el') || {}).textContent, hs: Array.from(b.querySelectorAll('.gc-rub > h3.mini')).map(h => h.textContent),
      app: (b.querySelector('.gc-rub > .gc-rub-app') || {}).textContent || null,
      ded: rows('.gc-rub > ul.gc-rub-list:not(.ex)'), exm: rows('.gc-rub > ul.gc-rub-list.ex'),
      tsum: det ? det.querySelector(':scope > summary').textContent : null, topen: det ? det.open : null,
      dt: Array.from(b.querySelectorAll('.gc-rub-dl > dt')).map(x => x.textContent), dd: Array.from(b.querySelectorAll('.gc-rub-dl > dd')).map(x => x.textContent),
      focus: document.activeElement && document.activeElement.id, sw: b.scrollWidth, cw: b.clientWidth, pw: document.documentElement.scrollWidth, iw: innerWidth,
      inert: document.getElementById('layout').inert, text: dlg.textContent,
      // the first example vs its condition (review R9-1: examples are small, muted bullets — not condition rows)
      exSty: (() => { const x = b.querySelector('.gc-rub-exs > li'); if (!x) return null; const c = x.closest('.gc-ak9-ct').querySelector(':scope > span[lang="ko"]');
        const sx = getComputedStyle(x), sc = getComputedStyle(c); return { disp: sx.display, ls: sx.listStyleType, fx: parseFloat(sx.fontSize), fc: parseFloat(sc.fontSize), cx: sx.color, cc: sc.color }; })() };
  });
  if (d.exSty) R.check(d.exSty.disp === 'list-item' && d.exSty.ls === 'disc' && d.exSty.fx < d.exSty.fc && d.exSty.cx !== d.exSty.cc, `[${L}] examples look like condition rows ${JSON.stringify(d.exSty)}`);
  R.check(d.open && d.role === 'dialog' && d.modal === 'true' && d.inert, `[${L}] dialog ${JSON.stringify([d.open, d.role, d.modal, d.inert])}`);
  R.check(d.title === TT('gc.ak9.rub.title') && d.el === `${it.element} · ${it.title}` && r.name === it.title, `[${L}] title "${d.title}" element "${d.el}" (rubric name "${r.name}")`);
  const hs = (r.applies ? [TT('gc.ak9.rub.applies')] : []).concat([TT('gc.ak9.condK')]).concat((r.exempt || []).length ? [TT('gc.ak9.exK')] : []);
  R.check(JSON.stringify(d.hs) === JSON.stringify(hs) && d.app === (r.applies || null), `[${L}] headings ${JSON.stringify(d.hs)} applies "${String(d.app).slice(0, 40)}" (expected ${JSON.stringify(hs)})`);
  const want = (x, scope) => ({ tag: x.label, scope, text: x.text, ex: x.examples || [], exk: (x.examples || []).length ? TT('gc.ak9.rub.ex') : null });
  const wD = (r.deduct || []).map(x => want(x, '')), wE = (r.exempt || []).map(x => want(x, (x.only_for || []).length ? x.only_for.join('·') + '에만' : ''));
  R.check(JSON.stringify(d.ded) === JSON.stringify(wD), `[${L}] deduction conditions ${JSON.stringify(d.ded).slice(0, 300)} (expected ${JSON.stringify(wD).slice(0, 300)})`);
  R.check(JSON.stringify(d.exm) === JSON.stringify(wE), `[${L}] no-deduction cases ${JSON.stringify(d.exm).slice(0, 300)} (expected ${JSON.stringify(wE).slice(0, 300)})`);
  // the shown conditions of the block are the rubric's (the report's lists = the rubric, checked by the build as well)
  const blk = from === 'r' ? it.rater : it.audits[0];
  R.check((blk.conds || []).every(c => wD.some(w => w.tag === c.part && w.text === c.text)) && (blk.exempts || []).every(x => wE.some(w => w.tag === x.no && w.text === x.text && w.scope === (x.scope || ''))),
    `[${L}] a condition of the block is not in the rubric dialog`);
  const terms = (r.terms || []).filter(k => Object.prototype.hasOwnProperty.call(G.rubric.terms, k));
  R.check(terms.length === (r.terms || []).length && (terms.length ? d.tsum === TT('gc.ak9.rub.terms', { n: terms.length }) && d.topen === false : d.tsum === null)
    && JSON.stringify(d.dt) === JSON.stringify(terms) && JSON.stringify(d.dd) === JSON.stringify(terms.map(k => G.rubric.terms[k])),
    `[${L}] definitions "${d.tsum}" open ${d.topen} ${d.dt.length}/${terms.length}`);
  R.check(d.focus === 'refDlgClose' && d.sw <= d.cw + 1 && d.pw <= d.iw + 1, `[${L}] focus ${d.focus}, body ${d.sw}/${d.cw}, page ${d.pw}/${d.iw}`);
  R.check(!MET_RE.test(d.text) && !BLIND.re.test(d.text) && !FIELD_RE.test(d.text), `[${L}] 'Met', a model name or a field name in the dialog`);
  if (terms.length && !R.rubTerms) {   // the definitions open inside the dialog (once per run)
    R.rubTerms = true;
    await page.click('#refDlgBody details.gc-rub-terms > summary');
    await sleep(80);
    const o = await page.evaluate(() => { const b = document.getElementById('refDlgBody'); return { open: b.querySelector('details.gc-rub-terms').open, sw: b.scrollWidth, cw: b.clientWidth }; });
    R.check(o.open && o.sw <= o.cw + 1, `[${L}] definitions opened ${JSON.stringify(o)}`);
    if (!R.rubShot) { R.rubShot = true; await shot(R, 'rubric_dialog'); }
  }
  if (how === 'escape') await page.keyboard.press('Escape'); else await page.click('#refDlgClose');
  await page.waitForSelector('#refDlg', { state: 'hidden', timeout: 3000 }).catch(() => {});
  const c = await page.evaluate((sel) => ({ hidden: document.getElementById('refDlg').hidden, inert: document.getElementById('layout').inert,
    back: document.activeElement === document.querySelector(sel) }), btn);
  R.check(c.hidden && !c.inert && c.back, `[${L}] closed by ${how}: ${JSON.stringify(c)} (the focus back on 「채점 기준 전체」)`);
  const o = ((await S(page)).j || {}).opened || {};
  R.check((Number(o.rubric) || 0) === rec.rubric, `[${L}] opened.rubric ${o.rubric} (expected ${rec.rubric})`);
  R.rub = (R.rub || 0) + 1;
  if (/^a\d/.test(R.name)) COVER.rub.add(it.id);
}

// one judgment, the full treatment: every toggle of ② and ③ (one at a time per block), the folded explanations, the dialogs
const newOpened = () => ({ criterion: false, full_answer: false, source: false, refs: 0, peers: 0, cites: 0, patient: false, indep: 0, rubric: 0 });
async function runJudgment(R, sess, u, it, k, n, o = {}) {
  const label = `${sess.part}${sess.seq} ${sess.letters[u]}/${it.patient} C${it.combo} ${k}/${n} ${it.element}`;
  sess.opened[it.id] = sess.opened[it.id] || newOpened();
  await checkItem(R, sess, u, it, k, n, label, false);
  if (o.full) await checkFullDialog(R, sess, u, it, label, false, R.refN++ % 2 ? 'escape' : 'button');
  // ② 「감점 근거」 (+ 「채점 기준 전체」) then 「인용 근거」 (one at a time)
  if (hasCond(it.rater)) {
    await toggle(R, sess, it, 'crit', label);
    if (RUB_EL(it)) await checkRubric(R, sess, it, 'r', label, R.rubN++ % 2 ? 'escape' : 'button');
  }
  if (citeRows(it, it.rater, R.lang).rows.length) {
    await toggle(R, sess, it, 'r', label);
    if (!R.openShot && (it.rater.ev || []).some(e => e.tr)) { R.openShot = true; await shot(R, 'cites_r_open'); }
  }
  const a = planAnswer(R.g++, it);
  sess.ans[it.id] = { ...a, u, k };
  await answerQ1(R, it, a, label);
  await checkItem(R, sess, u, it, k, n, label + ' q1', true);
  // ③ its own evidence: 「AI 채점의 잘못」 explanation, 「감점 근거」, 「인용 근거」, 「감사의 독립 채점」 (+ its folded evidence)
  const A = it.audits[0];
  if (faultCats(A).length) {
    await openMore(R, '#gcStep3 .gc-ak9-faults details[data-akm="fault"]', label + ' fault');
    if (!R.faultShot && (A.faults || []).some(f => (f.cats || []).length > 1)) { R.faultShot = true; await shot(R, 'fault_open'); }
  }
  if (hasCond(A)) {
    await toggle(R, sess, it, 'critA', label + ' ③');
    if (RUB_EL(it) && R.rubN % 2) await checkRubric(R, sess, it, 'a', label, R.rubN++ % 2 ? 'escape' : 'button');
  }
  if (citeRows(it, A, R.lang).rows.length) {
    await toggle(R, sess, it, 'a', label + ' ③');
    if (!R.aShot) { R.aShot = true; await shot(R, 'cites_a_open'); }
  }
  if (A.indep) {
    await toggle(R, sess, it, 'ind', label + ' ③');
    await openMore(R, '#gcAkInd details[data-akm="ind:c"]', label + ' ind');
    await openMore(R, '#gcAkInd details[data-akm="ind:r"]', label + ' ind');
    if (!R.indShot && A.indep.verdict !== it.rater.verdict) { R.indShot = true; await shot(R, 'indep_open'); }
  }
  if (o.full2) await checkFullDialog(R, sess, u, it, label + ' q1', true, R.refN++ % 2 ? 'escape' : 'button');
  // with everything open: ② still carries only the AI rater's quotes, ③ only the audit's, ① no audit marks
  const mix = await R.page.evaluate(() => ({ r: Array.from(document.querySelectorAll('#gcStep2 blockquote.gc-ak-cq')).filter(q => !q.classList.contains('r')).length,
    a: Array.from(document.querySelectorAll('#gcStep3 blockquote.gc-ak-cq')).filter(q => !q.classList.contains('a')).length,
    hlA: document.querySelectorAll('#gcStep1 .gc-hl.a').length, sw: document.documentElement.scrollWidth, w: innerWidth }));
  R.check(!mix.r && !mix.a && !mix.hlA && mix.sw <= mix.w + 1, `[${label}] evidence mixed between the blocks or the page scrolls sideways ${JSON.stringify(mix)}`);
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
    R.check(list.length === NPER && s.nItems === sess.items.length + list.length, `[${L}] ${list.length} judgments in the combination, ${s.nItems} in the session`);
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
  R.check(d.h1 === TT('gc.fin.title', { n: sess.items.length }) && sess.items.length === NU * NPER, `[${label}] final title "${d.h1}" (${sess.items.length} judgments)`);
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
  R.check(JSON.stringify(d.next) === JSON.stringify(others.map(p => [p.id, withMin(TT('gc.done.nextBtn', { part: en ? p.label.en : p.label.ko }), p, R.lang)])) && !d.next.some(x => /분|min/.test(x[1])), `[${label}] next Parts ${JSON.stringify(d.next)} (no time)`);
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
  R.check(f.judgments.length === NU * NPER && JSON.stringify(f.judgments.map(j => j.item_id)) === JSON.stringify(sess.items.map(it => it.id)),
    `[${label}] gc_finish judgments ${f.judgments.length} ${JSON.stringify(f.judgments.map(j => j.item_id).slice(0, 3))}… (expected the ${NU * NPER} of the current choices in screen order)`);
  let bad = 0;
  f.judgments.forEach(j => {
    const it = ITEM[j.item_id], a = sess.ans[j.item_id];
    if (!it || !a) { bad++; return; }
    const rl = raterList(it), al = reasonList(it), phys = physOf(it, a), o = sess.opened[it.id];
    const want = { kind: 'audit_check', unit: it.unit, combo: it.combo, cell: it.cell, rater_agree: a.r_agree, rater_verdict_agree: phys === it.rater.verdict,
      rater_reasons: a.r_agree ? [] : pickedOf(rl, a.r_reasons), rater_reasons_ko: a.r_agree ? [] : labelsKo(rl, a.r_reasons), rater_other: a.r_agree ? '' : (a.r_other || ''),
      audit_agree: a.a_agree, audit_reasons: a.a_agree ? [] : pickedOf(al, a.a_reasons), audit_other: a.a_agree ? '' : (a.a_other || ''),
      phys_verdict: phys, agree: phys === it.final, ai_final: it.final, rater_verdict: it.rater.verdict, audit_kind: auditKind(it), ui_lang: R.lang,
      opened_full: o ? o.full_answer : false, opened_crit: o ? o.criterion : false, opened_indep: o ? o.indep : 0, opened_rubric: o ? o.rubric || 0 : 0 };
    const got = { kind: j.kind, unit: j.unit, combo: j.combo, cell: j.cell, rater_agree: j.rater_agree, rater_verdict_agree: j.rater_verdict_agree,
      rater_reasons: j.rater_reasons, rater_reasons_ko: j.rater_reasons_ko, rater_other: j.rater_other, audit_agree: j.audit_agree, audit_reasons: j.audit_reasons,
      audit_other: j.audit_other, phys_verdict: j.phys_verdict, agree: j.agree, ai_final: j.ai_final, rater_verdict: j.rater_verdict, audit_kind: j.audit_kind, ui_lang: j.ui_lang,
      opened_full: !!(j.opened || {}).full_answer, opened_crit: !!(j.opened || {}).criterion, opened_indep: Number((j.opened || {}).indep) || 0,
      opened_rubric: Object.prototype.hasOwnProperty.call(j.opened || {}, 'rubric') ? Number(j.opened.rubric) : 'missing' };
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
const COVER = { items: new Set(), orders: new Set(), rub: new Set(), rxf: new Set() };
async function runChain(browser, name, dev, ctxOpts, s) {
  const R = makeRun(name);
  await newPage(browser, R, dev, ctxOpts);
  try {
    const s1 = await intro(R, { part: 'A', seq: s % 2, plan: planFor(s) });
    await runPart(R, s1);
    const s2 = await continueTo(R, s1, 'B', { seq: (s + 1) % 2, plan: planFor(s) });
    await runPart(R, s2);
    [s1, s2].forEach(x => { x.items.forEach(it => COVER.items.add(it.id)); COVER.orders.add(`${x.part}${x.seq}`); });
    R.log(`orders ${R.orders.join(' ')}; ${s1.items.length + s2.items.length} judgments; ① marked ${R.hl1 || 0}; KO/EN entries ${R.koPsg || 0}; quotes not found where cited ${R.nf || 0}; fault explanations ${R.fc || 0}; independent verdict ≠ AI rater ${R.indDiff || 0}; rubric dialogs ${R.rub || 0}; JSON prescription quotes ${R.rxf || 0}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// English UI: the start card, one answer with every toggle and the full-answer dialog
async function runEn(browser) {
  const R = makeRun('en');
  const page = await newPage(browser, R, 'desktop', { lang: 'en' });
  try {
    const sess = await intro(R, { part: 'B', seq: 1, plan: planFor(1) });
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
  sess.opened[it.id] = sess.opened[it.id] || newOpened();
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
async function backTo(R, test, label, max = 3 * NPER + 6) {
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
  const a1 = await quickJudgment(R, sess, u0, c1[0], 1, NPER, { check: true });
  const a2 = await quickJudgment(R, sess, u0, c1[1], 2, NPER);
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
  // all of C2 (NPER per combination)
  for (let k = 1; k <= NPER; k++) await quickJudgment(R, sess, u0, c2[k - 1], k, NPER, { check: k === 1 });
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
  R.check(top === `${T('gc.ak.topModel', { l: m })} · ${p0} · 1/${NU} · ${T('gc.ak.topItem', { k: 3, n: NPER })}`, `[switch] top bar "${top}"`);
  // the earlier C1 answers are restored
  s = await backTo(R, (x) => x.itemId === c1[0].id, 'switch to C1 j1');
  await checkAnswerState(R, c1[0], a1, 'switch C1 j1 restored');
  const pressed = await page.$$eval('#gcQ1 [data-q1][aria-pressed="true"]', els => els.map(e => e.getAttribute('data-q1')));
  R.check(JSON.stringify(pressed) === JSON.stringify([a1.r_agree ? '1' : '0']), `[switch] C1 judgment 1 question 1 pressed ${JSON.stringify(pressed)}`);
  await clickNext(R, 'switch fwd 1');
  await checkAnswerState(R, c1[1], a2, 'switch C1 j2 restored');
  await clickNext(R, 'switch fwd 2');
  for (let k = 3; k < NPER; k++) await quickJudgment(R, sess, u0, c1[k - 1], k, NPER);
  // the last judgment: question 1 only, then a reload → the restart question → 「이어서 하기」 → the same judgment, the answer kept
  const a4 = await quickJudgment(R, sess, u0, c1[NPER - 1], NPER, NPER, { stopAfterQ1: true });
  await sleep(400);
  await page.reload();
  await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state && window.__GC_APP__.asking, null, { timeout: 15000 });
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  const ask = await page.evaluate(() => ({ line: (document.querySelector('#resumeAsk .gc-resume-line') || {}).textContent, sub: (document.querySelector('#resumeBtn .gc-btn-sub') || {}).textContent,
    changed: !!document.getElementById('resumeChanged') }));
  const lab = PART(sess.part).label.ko;
  const lineRe = new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${lab} · ${p0} · 모델 ${m} · 1/${NU} · 판정 ${NPER - 1}건 완료$`);
  R.check(lineRe.test(ask.line || '') && ask.sub === T('gc.ak8.resume.at.akItem', { p: p0, m, k: NPER }) && !ask.changed, `[switch] restart question "${ask.line}" / "${ask.sub}" changed ${ask.changed}`);
  await checkScreen(R, 'switch restart question');
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(520);
  s = await S(page);
  R.check(s.itemId === c1[NPER - 1].id && s.j && s.j.r_agree === a4.r_agree && s.choices[k0].combo === 1, `[switch] resumed on ${s.itemId} with question 1 ${s.j && s.j.r_agree}`);
  await answerQ2(R, c1[NPER - 1], a4);
  await checkAnswerState(R, c1[NPER - 1], a4, 'switch C1 last after reload');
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
  for (let u = 1; u < NU; u++) {
    const key = sess.order[u];
    if (u > 1) { const c = sess.plan.combo(key); await pickCombo(R, c); await clickNext(R, `switch u${u} start`); sess.choice[key] = c; }
    const list = akItems(key, sess.choice[key]);
    for (let k = 1; k <= list.length; k++) await quickJudgment(R, sess, u, list[k - 1], k, list.length);
    sess.items.push(...list);
  }
  s = await S(page);
  R.check(s.screen === 'final' && s.answered === NU * NPER + NPER, `[switch] final screen ${s.screen}; ${s.answered} judgments answered in the state (${NU * NPER} + C2's ${NPER} kept)`);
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
    sess.opened[c1[0].id] = { ...newOpened(), full_answer: true, patient: true };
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
    const a1 = await quickJudgment(R, sess, 0, c1[0], 1, NPER);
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
    // SF-1 (set v9): the session was left on an answered step (model A's chosen choice screen) → the restart question and 「이어서 하기」
    //   go to the first unfinished judgment (2), not back to the step that was being looked at again
    const atJ2 = T('gc.ak8.resume.at.akItem', { p: G.units[k0].patient, m: 'A', k: 2 });
    let sub = await p2.evaluate(() => (document.querySelector('#resumeBtn .gc-btn-sub') || {}).textContent);
    R.check(sub === atJ2, `[nav SF-1] the restart question says "${sub}" (expected "${atJ2}")`);
    await p2.click('#resumeBtn');
    await p2.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    s = await S(p2);
    R.check(s.itemId === c1[1].id, `[nav SF-1] 「이어서 하기」 → ${s.itemId} (expected the first unfinished judgment ${c1[1].id})`);
    await page.waitForSelector('#staleCard', { timeout: 8000 });
    const st1 = await page.evaluate(() => ({ cfm: !!document.querySelector('#cfmDlg:not([hidden])'), bd: !!document.querySelector('#cfmBackdrop:not([hidden])'),
      inert: document.getElementById('layout').inert, top: document.getElementById('topbar').inert, ov: document.body.style.overflow }));
    R.check(!st1.cfm && !st1.bd && !st1.inert && !st1.top && st1.ov === '', `[nav B1] the stale tab still shows the confirm or stays inert ${JSON.stringify(st1)}`);
    await checkScreen(R, 'nav B1 stale');
    await page.click('[data-act="takeover"]');
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking() && !document.getElementById('staleCard'), null, { timeout: 15000 });
    await sleep(600);
    s = await S(page);
    // the takeover (the app's own reload, not a return) keeps the step the other tab left: judgment 2, nothing switched
    R.check(s.itemId === c1[1].id && s.choices[k0].combo === 1 && s.choices[k0].switches === 0, `[nav B1] after the takeover: ${s.itemId} ${JSON.stringify(s.choices[k0])} (expected ${c1[1].id}, nothing switched)`);
    await p2.close();
    // A1: back on the first step with nothing open → the page is left (to the landing page); the first step through 「이전」 twice
    await clickBack(R, 'nav to j1');
    await clickBack(R, 'nav to choice');
    s = await S(page);
    R.check(s.c && s.u === 0 && s.stepIdx === 0, `[nav A1] 「이전」 twice → model A's choice screen (${s.c} ${s.u} ${s.stepIdx})`);
    await phoneBack(R, 'nav back first step');
    await page.waitForURL(u => !/\/gc\//.test(new URL(u).pathname), { timeout: 8000 }).catch(() => {});
    R.check(!/\/gc\//.test(new URL(page.url()).pathname), `[nav A1] back on the first step did not leave the page (${page.url()})`);
    // back to the session: the restart question → 「이어서 하기」 → (SF-1) judgment 2 of model A again, C1 kept
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await page.waitForSelector('#resumeAsk', { timeout: 10000 });
    sub = await page.evaluate(() => (document.querySelector('#resumeBtn .gc-btn-sub') || {}).textContent);
    R.check(sub === atJ2, `[nav SF-1] the restart question after leaving says "${sub}" (expected "${atJ2}")`);
    await page.click('#resumeBtn');
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await sleep(520);
    s = await S(page);
    R.check(s.itemId === c1[1].id && s.choices[k0].combo === 1 && s.choices[k0].switches === 0, `[nav SF-1] resumed on ${s.itemId} ${JSON.stringify(s.choices[k0])} (expected ${c1[1].id})`);
    await checkScreen(R, 'nav SF-1 resumed');
    for (let k = 2; k <= NPER; k++) {
      if (k === NPER) {   // A5: the last judgment of an answer → 「다음 답변」
        d = await dockOf(page);
        R.check(d.next === T('gc.ak8.nextAns'), `[nav A5] last judgment of model A: "${d.next}" (expected "${T('gc.ak8.nextAns')}")`);
      }
      await quickJudgment(R, sess, 0, c1[k - 1], k, NPER);
    }
    for (let u = 1; u < NU; u++) {
      const key = sess.order[u], cb = sess.plan.combo(key);
      c = await cardsAt(page);
      R.check(c && c.y === 0, `[nav A2] the first visit of answer ${u + 1} starts at the top (scrollY ${c && c.y})`);
      await pickCombo(R, cb); await clickNext(R, `nav u${u} start`);
      sess.choice[key] = cb;
      const list = akItems(key, cb);
      for (let k = 1; k <= NPER; k++) await quickJudgment(R, sess, u, list[k - 1], k, NPER);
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
    R.check(swBtn.length === NU, `[nav A3] ${swBtn.length} 「조합 바꾸기」 buttons on the final screen (expected ${NU})`);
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
    await quickJudgment(R, sess, u1, lNew[0], 1, NPER);
    s = await S(page);
    R.check(s.itemId === lNew[1].id && s.review, `[nav A3] review goes on to the next unfinished judgment (${s.itemId}, expected ${lNew[1].id})`);
    await quickJudgment(R, sess, u1, lNew[1], 2, NPER, { next: false });
    // A1: back in review → the summary; two judgments of the new combination still open → submit refused
    await phoneBack(R, 'nav back review');
    s = await S(page);
    R.check(s.screen === 'final' && !s.review, `[nav A1] back while reviewing → the summary (${s.screen}, review ${s.review})`);
    const pend = await page.$$eval('.gc-recap > li.gc-recap-row .gc-r-res .muted', els => els.length);
    R.check(pend === NPER - 2, `[nav A3] ${pend} judgments shown as pending on the summary (expected ${NPER - 2})`);
    const finTop = await page.evaluate(() => { const b = document.querySelector('#main [data-act="todo"]');
      return { h1: (document.querySelector('#main h1.gc-h1') || {}).textContent || null, todo: b ? b.textContent : null, edit: b ? b.getAttribute('data-edit') : null }; });
    R.check(finTop.h1 === T('gc.ak8.fin.leftTitle', { n: NPER - 2 }) && finTop.todo === T('gc.ak8.fin.todo') && finTop.edit !== null,
      `[nav A3] the summary says judgments are left: h1 "${finTop.h1}" button "${finTop.todo}" step ${finTop.edit} (expected "${T('gc.ak8.fin.leftTitle', { n: NPER - 2 })}" / "${T('gc.ak8.fin.todo')}")`);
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
    for (let k = 3; k < NPER; k++) await quickJudgment(R, sess, u1, lNew[k - 1], k, NPER);
    d = await dockOf(page);
    R.check(d.next === T('gc.dock.saveBack'), `[nav A3] the last unfinished judgment: dock "${d.next}"`);
    await quickJudgment(R, sess, u1, lNew[NPER - 1], NPER, NPER);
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
    const sess = await intro(R, { part: 'A', seq: 1, plan: planFor(2) });
    const k0 = sess.order[0], k1 = sess.order[1];
    const cA = 1, cB = sess.plan.combo(k1), a1 = akItems(k0, cA), b = akItems(k1, cB);
    await pickCombo(R, cA); await clickNext(R, 'sr A start'); sess.choice[k0] = cA;
    for (let k = 1; k <= NPER; k++) await quickJudgment(R, sess, 0, a1[k - 1], k, NPER);
    await pickCombo(R, cB); await clickNext(R, 'sr B start'); sess.choice[k1] = cB;
    await quickJudgment(R, sess, 1, b[0], 1, NPER);
    await quickJudgment(R, sess, 1, b[1], 2, NPER);
    let s = await S(page), d;
    R.check(s.itemId === b[2].id, `[sr] on model B's judgment 3 (${s.itemId}, expected ${b[2].id})`);
    // the dock kicker fits at 320 px in English
    const kk = await page.evaluate(() => { const e = document.querySelector('#dock .dock-kicker > span'); return e ? { t: e.textContent, sw: e.scrollWidth, cw: e.clientWidth, vw: window.innerWidth } : null; });
    R.check(!!kk && kk.vw === 320 && kk.sw <= kk.cw + 1 && new RegExp(` · Model B · verdict 3/${NPER}$`).test(kk.t), `[sr] English dock kicker at 320 px fits: ${JSON.stringify(kk)}`);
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
    for (let k = 1; k <= NPER; k++) {
      d = await dockOf(page);
      const want = k < NPER ? TE('gc.dock.next') : TE('gc.ak8.toTodo');
      R.check(d.next === want, `[sr] model A ${'C' + cA2} judgment ${k}/${NPER}: dock "${d.next}" (expected "${want}")`);
      await quickJudgment(R, sess, 0, a2[k - 1], k, NPER);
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
    await quickJudgment(R, sess, 1, b[2], 3, NPER);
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
        await quickJudgment(R, sess, 0, a3[0], 1, NPER);
        await quickJudgment(R, sess, 0, a3[1], 2, NPER);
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
    await quickJudgment(R, sess, 0, c1[0], 1, NPER);
    await quickJudgment(R, sess, 0, c1[1], 2, NPER);   // ends with 「다음」 → judgment 3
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
    R.check(s.itemId === c1[2].id, `[alone] 「이어서 하기」 → judgment ${s.itemId} (expected judgment 3 ${c1[2].id}: left on the answered judgment 2 → the first unfinished one, SF-1)`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// 'resume' — SF-1 rules (review R9-3 / R9-5, 2026-12-09): 「이어서 하기」 moves past the stored step only when it is finished — a chosen
//   combination or a judgment answered AND confirmed (its answers = the ones sent, sent_sig). (1) answered without 「다음」 → resumes on it,
//   (2) changed after 「이전」 → resumes on it, 「다음」 sends the change, (3) another tab's takeover (gc:resume_once) keeps the stored step,
//   (4) ?resume=1 = an explicit resume → the first unfinished step, (5) the question names model B when the first unfinished step is there
const sentOf = (page, id) => page.evaluate((x) => { const j = window.__GC_APP__.state().judgments[x]; return j ? (j.sent_sig || null) : null; }, id);
const askOf = (page) => page.evaluate(() => ({ line: (document.querySelector('#resumeAsk .gc-resume-line') || {}).textContent, sub: (document.querySelector('#resumeBtn .gc-btn-sub') || {}).textContent }));
async function runResume(browser) {
  const R = makeRun('resume');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    const sess = await intro(R, { part: 'A', seq: 0, plan: planFor(0) });
    const k0 = sess.order[0], k1 = sess.order[1], c1 = akItems(k0, 1), p0 = G.units[k0].patient, lab = PART(sess.part).label.ko;
    const at = (u, k) => T('gc.ak8.resume.at.akItem', { p: G.units[sess.order[u]].patient, m: sess.letters[u], k });
    const lineRe = (u, done) => new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${lab} · ${G.units[sess.order[u]].patient} · 모델 ${sess.letters[u]} · ${u + 1}/${NU} · 판정 ${done}건 완료$`);
    const askThenResume = async (L, u, k, done) => {
      await page.waitForSelector('#resumeAsk', { timeout: 15000 });
      const a = await askOf(page);
      R.check(lineRe(u, done).test(a.line || '') && a.sub === at(u, k), `[${L}] the question "${a.line}" / "${a.sub}" (expected model ${sess.letters[u]} · ${u + 1}/${NU} · ${done} done, "${at(u, k)}")`);
      await checkScreen(R, `${L} question`);
      await page.click('#resumeBtn');
      await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
      await sleep(520);
      return S(page);
    };
    await pickCombo(R, 1); await clickNext(R, 'resume start C1');
    sess.choice[k0] = 1;
    await quickJudgment(R, sess, 0, c1[0], 1, NPER);
    // (1) judgment 2 answered, page left before 「다음」 → the question counts 1 and resumes on judgment 2 (its answers kept); 「다음」 sends it
    const a2 = await quickJudgment(R, sess, 0, c1[1], 2, NPER, { next: false });
    R.check((await sentOf(page, c1[1].id)) === null, '[resume 1] judgment 2 is not confirmed yet');
    await sleep(400);
    await page.reload();
    let s = await askThenResume('resume 1', 0, 2, 1);
    R.check(s.itemId === c1[1].id, `[resume 1] 「이어서 하기」 → ${s.itemId} (expected the unconfirmed judgment 2 ${c1[1].id}, not judgment 3)`);
    await checkAnswerState(R, c1[1], a2, 'resume 1 judgment 2 kept');
    await clickNext(R, 'resume 1 next');
    const sig2 = await sentOf(page, c1[1].id);
    s = await S(page);
    R.check(!!sig2 && s.itemId === c1[2].id, `[resume 1] 「다음」 confirmed judgment 2 (sent ${!!sig2}) → ${s.itemId}`);
    // (2) 「이전」 to judgment 2, question 2 changed, page left → resumes on judgment 2 (counted with its sent answer), 「다음」 sends the change
    await clickBack(R, 'resume 2 back');
    s = await S(page);
    R.check(s.itemId === c1[1].id, `[resume 2] 「이전」 → ${s.itemId}`);
    if (a2.a_agree) { await page.click('#gcQ2 [data-q2="0"]'); await page.click('#gcQ2 [data-q2r] >> nth=0'); }
    else await page.click('#gcQ2 [data-q2="1"]');
    s = await S(page);
    R.check(s.j && s.j.a_agree === !a2.a_agree && (await sentOf(page, c1[1].id)) === sig2, `[resume 2] question 2 changed on the screen (a_agree ${s.j && s.j.a_agree}), not sent`);
    await sleep(400);
    await page.reload();
    s = await askThenResume('resume 2', 0, 2, 2);
    R.check(s.itemId === c1[1].id && s.j && s.j.a_agree === !a2.a_agree, `[resume 2] 「이어서 하기」 → ${s.itemId} a_agree ${s.j && s.j.a_agree} (expected the changed judgment 2 ${c1[1].id})`);
    await clickNext(R, 'resume 2 next');
    const sig2b = await sentOf(page, c1[1].id);
    R.check(!!sig2b && sig2b !== sig2, '[resume 2] 「다음」 sent the changed answers of judgment 2');
    // (3) back on the confirmed judgment 2 (first unfinished = 3); another tab resumes (→ 3), goes back to 2; this tab takes over →
    //     the app's own reload keeps judgment 2 (with SF-1 applied it would jump to 3)
    await clickBack(R, 'resume 3 back');
    const p2 = watchPage(R, await R.ctx.newPage());
    await p2.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    await p2.waitForSelector('#resumeAsk', { timeout: 10000 });
    const a3 = await askOf(p2);
    R.check(a3.sub === at(0, 3), `[resume 3] the other tab's question "${a3.sub}" (expected "${at(0, 3)}")`);
    await p2.click('#resumeBtn');
    await p2.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await page.waitForSelector('#staleCard', { timeout: 8000 });
    R.page = p2;
    await sleep(520);
    await clickBack(R, 'resume 3 other tab back');
    s = await S(p2);
    R.page = page;
    R.check(s.itemId === c1[1].id, `[resume 3] the other tab went back to judgment 2 (${s.itemId})`);
    await page.click('[data-act="takeover"]');
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking() && !document.getElementById('staleCard'), null, { timeout: 15000 });
    await sleep(600);
    s = await S(page);
    R.check(s.itemId === c1[1].id, `[resume 3] after the takeover: ${s.itemId} (expected the stored judgment 2 ${c1[1].id}, kept)`);
    await p2.close();
    // (4) ?resume=1 (the landing banner): an explicit resume → the first unfinished judgment 3, no question
    await sleep(300);
    await page.goto(`${BASE}/gc/?preview=${SET}&resume=1&src=e2e`);
    await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 15000 });
    await sleep(700);
    s = await S(page);
    R.check(!(await page.$('#resumeAsk')) && s.itemId === c1[2].id, `[resume 4] ?resume=1 → ${s.itemId} (expected the first unfinished judgment 3 ${c1[2].id})`);
    // (5) model B: its combination chosen, judgment 1 confirmed, 「이전」 twice to its choice screen, page left → the question names
    //     model B · 2/2 and judgment 2
    for (let k = 3; k <= NPER; k++) await quickJudgment(R, sess, 0, c1[k - 1], k, NPER);
    const cb = sess.plan.combo(k1), lB = akItems(k1, cb);
    await pickCombo(R, cb); await clickNext(R, 'resume B start');
    sess.choice[k1] = cb;
    await quickJudgment(R, sess, 1, lB[0], 1, NPER);
    await clickBack(R, 'resume 5 back 1');
    await clickBack(R, 'resume 5 back 2');
    s = await S(page);
    R.check(s.c && s.u === 1, `[resume 5] 「이전」 twice → model B's choice screen (${s.c} ${s.u})`);
    await sleep(400);
    await page.reload();
    s = await askThenResume('resume 5', 1, 2, NPER + 1);
    R.check(s.itemId === lB[1].id, `[resume 5] 「이어서 하기」 → ${s.itemId} (expected model B judgment 2 ${lB[1].id})`);
    await checkScreen(R, 'resume 5 resumed');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// SF-2 (review 2026-12-09): a page showing the restart question while another tab of the same device finishes (submits) the session —
//   its 「처음부터 다시 하기」 must not clear the finished session: it shows the done screen, the stored session stays 'done'.
//   'ask': the other tab finished before the button (no confirm at all); 'confirm': it finished while the confirm was open (afterDialog)
const storedGc = (page) => page.evaluate(() => { for (const k of ['gc:preview:state:v2', 'gc:state:v2']) { const v = localStorage.getItem(k); if (v) return { k, s: JSON.parse(v) }; } return null; });
async function toFinal(R, sess) {
  for (let u = 0; u < NU; u++) {
    const key = sess.order[u], cb = sess.plan.combo(key);
    await pickCombo(R, cb); await clickNext(R, `race u${u} start`);
    sess.choice[key] = cb;
    const list = akItems(key, cb);
    for (let k = 1; k <= NPER; k++) await quickJudgment(R, sess, u, list[k - 1], k, NPER);
  }
  sess.items = sess.order.flatMap(k => akItems(k, sess.choice[k]));
  const s = await S(R.page);
  return s.screen === 'final';
}
async function runRaceDone(browser) {
  const R = makeRun('race-done');
  for (const how of ['ask', 'confirm']) {
    const page = await newPage(browser, R, 'iPhone 13');
    const L = `race-done ${how}`;
    try {
      const sess = await intro(R, { part: 'A', seq: how === 'ask' ? 0 : 1, plan: planFor(how === 'ask' ? 0 : 1) });
      if (!R.check(await toFinal(R, sess), `[${L}] the first tab did not reach the final screen`)) throw new Error('no final');
      // the second tab: its own handlers (the confirm is answered by the test, after the first tab has submitted)
      const p2 = await R.ctx.newPage(), dlg = [];
      p2.on('pageerror', e => R.fail(`[${L}] pageerror: ${e.message}`));
      p2.on('console', m => { if (m.type() === 'error' && !/jsdelivr|fonts\.|pretendard/i.test(m.text())) R.fail(`[${L}] console error: ${m.text()}`); });
      p2.on('request', r => { if (/\/gc-exec(\?|$)|script\.google(usercontent)?\.com/.test(r.url())) R.fail(`[${L}] preview session sent ${r.method()} ${r.url()}`); });
      let answered = null;
      p2.on('dialog', d => { dlg.push(d.message()); answered = (async () => { if (how === 'confirm') { R.page = page; await submit(R, sess); await sleep(300); } await d.accept(); })(); });
      await p2.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
      await p2.waitForSelector('#resumeAsk', { timeout: 10000 });
      if (how === 'ask') { R.page = page; await submit(R, sess); await sleep(300); }
      const before = await storedGc(page);   // 'confirm': the first tab submits only once the confirm is open
      R.check(before && before.s.session_id === sess.sessionId && before.s.screen === (how === 'ask' ? 'done' : 'final'), `[${L}] the stored session before 「처음부터 다시 하기」: ${before && before.s.screen}`);
      await p2.click('#restartBtn');
      if (answered) await answered;
      if (how === 'confirm') {
        const mid = await storedGc(page);
        R.check(mid && mid.s.screen === 'done', `[${L}] the first tab did not finish while the confirm was open (${mid && mid.s.screen})`);
      }
      await p2.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'done' && !window.__GC_APP__.asking(), null, { timeout: 10000 })
        .catch(() => {});
      await sleep(400);
      const s2 = await S(p2), after = await storedGc(p2);
      R.check(!!s2 && s2.screen === 'done' && s2.session_id === sess.sessionId, `[${L}] the second tab shows ${s2 && s2.screen} (expected the done screen of ${sess.sessionId})`);
      R.check(after && after.s.session_id === sess.sessionId && after.s.screen === 'done', `[${L}] the finished session was cleared or replaced (${after && after.s.session_id} ${after && after.s.screen})`);
      R.check(how === 'ask' ? dlg.length === 0 : dlg.length === 1, `[${L}] confirms ${JSON.stringify(dlg)} (expected ${how === 'ask' ? 'none' : 'one'})`);
      const ui = await p2.evaluate(() => ({ status: (document.querySelector('#main .status-line') || {}).textContent, next: document.querySelectorAll('[data-next-part]').length,
        start: !!document.querySelector('#startBtn, [data-act="start"]') }));
      R.check(ui.status === T('gc.done.preview') && ui.next === PARTS.length - 1 && !ui.start, `[${L}] the done screen in the second tab ${JSON.stringify(ui)}`);
      R.page = p2; await checkScreen(R, L + ' done'); R.page = page;
    } catch (e) { R.fail(`[${L}] exception: ${e.stack || e.message}`); }
    await R.ctx.close();
  }
  return R;
}

// a v8 session made by the live code (Part A: model A's combination 1, two judgments), then the working tree's page
async function liveV8Start(R, q) {
  const page = R.page, L = liveFiles();
  R.liveRoute = await useLive(R.ctx);
  await page.goto(`${BASE}/gc/?${q}&reset=1&part=A&src=e2e`);
  await page.waitForSelector('#eligCard');
  const v = await page.evaluate(() => window.__GC_APP__.version);
  R.check(v === L.ver && /gc-v8/.test(v), `[live] the page runs ${v} (expected ${L.ver})`);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await fillProfile(R, 'E2E 라이브');
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; }, null, { timeout: 20000 });
  const s0 = await S(page);
  R.check(s0.set_id === 'v8' && s0.gcSet === 'v8' && s0.part === 'A' && s0.c, `[live] session set ${s0.set_id} Part ${s0.part} on the choice ${s0.c}`);
  const k0 = s0.order[0];
  R.liveCombo = 1; R.liveP = G8.units[k0].patient;   // set v8: 4 judgments in every combination
  await page.click('[data-pick="1"]');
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
// the v8 judgment screen after 「이어서 하기」 on the v9 page: v8's screen (ak8: 「감점 기준」 / 「인용 출처」, no 감사의 독립 채점)
async function checkV8Screen(R, s0, label) {
  const page = R.page, s = await S(page);
  const it = G8.units[s.order[0]].items.find(x => x.id === s.itemId);
  R.check(s.session_id === s0.session_id && s.set_id === 'v8' && s.gcSet === 'v8' && s.itemId === s0.itemId && !!it, `[${label}] resumed ${s.session_id === s0.session_id} set ${s.set_id}/${s.gcSet} on ${s.itemId}`);
  if (!it) return;
  const d = await itemInfo(page);
  R.check(d.rVd === vLabelOf(G8, it.rater.verdict, 'ko'), `[${label}] v8 verdict "${d.rVd}"`);
  R.check(d.pills[0] === T('gc.ak8.pillMC', { p: it.patient, m: 'A', c: R.liveCombo }) && d.pills[1] === T('gc.ak8.pillQ', { q: it.question }), `[${label}] v8 pills ${JSON.stringify(d.pills)}`);
  R.check(d.tglR.every(b => b.lab === T(b.akt === 'crit' ? 'gc.ak.tglCrit' : 'gc.ak.tglCite')), `[${label}] v8 toggles ${JSON.stringify(d.tglR.map(b => b.lab))} (expected v8's 「감점 기준」 / 「인용 출처」)`);
  const top = await page.$eval('#topbarProgress', e => e.textContent);
  R.check(top === `${T('gc.ak.topModel', { l: 'A' })} · ${it.patient} · 1/4 · ${T('gc.ak.topItem', { k: 3, n: 4 })}`, `[${label}] v8 top bar "${top}"`);
  await page.click('#gcQ1 [data-q1="1"]');
  await page.waitForSelector('#gcStep3', { timeout: 4000 });
  const d2 = await itemInfo(page);
  R.check(!d2.tglA.some(b => b.akt === 'ind') && !d2.ind && !d2.faults, `[${label}] v9's 감사의 독립 채점 / 「AI 채점의 잘못」 on a v8 screen`);
  await page.click('#gcQ2 [data-q2="1"]');
  await clickNext(R, label + ' next');
  const s2 = await S(page);
  R.check(s2.set_id === 'v8' && s2.answered === 3, `[${label}] after the third judgment: set ${s2.set_id}, ${s2.answered} answered`);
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
  const lab = D8.gc.parts.find(p => p.id === 'A').label.ko, p = R.liveP;
  R.check(new RegExp(`^\\d{1,2}월 \\d{1,2}일에 시작한 ${lab} · ${p} · 모델 A · 1/4 · 판정 2건 완료$`).test(a.line || '') && a.changed === T('gc.resume.changed') && a.sub === T('gc.ak8.resume.at.akItem', { p, m: 'A', k: 3 }),
    `[${label}] restart question ${JSON.stringify(a)}`);
  await checkScreen(R, label + ' question');
  await page.click('#resumeBtn');
  await page.waitForFunction(() => !window.__GC_APP__.asking(), null, { timeout: 5000 });
  await sleep(600);
}
async function runLiveV8(browser) {
  const R = makeRun('live-v8');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveV8Start(R, 'preview=v8');
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?preview=${SET}&src=e2e`);
    R.check((await page.evaluate(() => window.__GC_APP__.version)) === GC_CONFIG.APP_VERSION, '[live-v8] the working tree is not served');
    await resumeChanged(R, 'live-v8');
    await checkV8Screen(R, s0, 'live-v8 resumed');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// static: the data the v9 screens rely on (8 judgments per answer × combination, every English guideline quote translated, no report
//   verdict words in a text shown as it is, a combination whose display order differs)
function runData9() {
  const R = makeRun('data');
  const items = Object.values(ITEM);
  const per = {};
  items.forEach(it => { const k = it.unit + '|' + it.combo; per[k] = (per[k] || 0) + 1; });
  const badN = Object.keys(G.units).flatMap(u => [1, 2, 3].map(c => [u + '|' + c, per[u + '|' + c] || 0])).filter(x => x[1] !== NPER);
  R.check(!badN.length && items.length === Object.keys(G.units).length * 3 * NPER, `judgments per answer × combination ≠ ${NPER}: ${JSON.stringify(badN)} (${items.length} in all)`);
  R.check(PARTS.length === 2 && PARTS.every(p => !p.minutes && p.sequences.length === 2 && p.sequences.every(q => q.length === NU)) && G.screen === 'ak9' && G.verdict_style === 'deduct',
    `Parts ${JSON.stringify(PARTS.map(p => ({ id: p.id, min: p.minutes, seq: p.sequences })))} screen ${G.screen} ${G.verdict_style}`);
  const blocks = (it) => [['rater', it.rater], ['audit', it.audits[0]], ['indep', it.audits[0].indep]].filter(x => x[1]);
  const noTr = [], badTr = [], metIn = [], dupId = [];
  items.forEach(it => blocks(it).forEach(([w, b]) => {
    const ids = (b.ev || []).map(e => e.id);
    if (new Set(ids).size !== ids.length) dupId.push(`${it.id} ${w}`);
    (b.ev || []).forEach(e => {
      const eng = !/[가-힣]/.test(e.quote || '') && ((e.quote || '').match(/[A-Za-z]{3,}/g) || []).length >= 3;
      if (e.kind === 'guide' && eng && !e.tr) noTr.push(`${it.id} ${w} ${e.id}`);
      if (e.tr && !/[가-힣]/.test(e.tr)) badTr.push(`${it.id} ${w} ${e.id}`);
    });
    const raw = { conds: (b.conds || []).map(c => c.text).join(' '), ex: (b.exempts || []).map(x => (x.scope || '') + ' ' + x.text).join(' '), aq: (b.aq || []).map(x => x.q).join(' '),
      read: (b.read || []).join(' '), rq: (b.rq || []).join(' '), ev: (b.ev || []).map(e => [e.src, e.page, e.quote, e.tr].join(' ')).join(' '),
      cats: (b.faults || []).map(f => (f.cats || []).join(' ')).join(' ') + ' ' + (b.category || '') + ' ' + (b.type || '') };
    Object.entries(raw).forEach(([f, v]) => { if (MET_RE.test(v)) metIn.push(`${it.id} ${w}.${f}`); });
    [b.reason, b.explanation].concat((b.faults || []).map(f => f.text)).forEach(tx => { if (tx && MET_RE.test(screenTerms(tx))) metIn.push(`${it.id} ${w} (after screenTerms)`); });
  }));
  ['title', 'question_text'].forEach(f => items.forEach(it => { if (MET_RE.test(it[f] || '')) metIn.push(`${it.id}.${f}`); }));
  R.check(!noTr.length, `English guideline quotes without a Korean translation: ${noTr.slice(0, 5).join(', ')} (${noTr.length})`);
  R.check(!badTr.length, `translations without Korean text: ${badTr.slice(0, 5).join(', ')}`);
  R.check(!metIn.length, `'Met' / 'Not met' in texts the screen shows: ${metIn.slice(0, 5).join(', ')}`);
  R.check(!dupId.length, `evidence ids repeated inside a block: ${dupId.slice(0, 5).join(', ')}`);
  const combos = [];
  Object.keys(G.units).forEach(k => outOf(k).combinations.forEach((cb, i) => combos.push({ k, c: i + 1, same: JSON.stringify(cb.prescription.map(r => r.drug)) === JSON.stringify(rxOrder(cb.prescription).map(r => r.drug)) })));
  R.log(`${combos.filter(x => !x.same).length} of ${combos.length} combinations change order on the screen`);
  const cells = {};
  items.forEach(it => { cells[it.cell] = (cells[it.cell] || 0) + 1; });
  R.log(`cells ${JSON.stringify(cells)}; independent verdict ≠ AI rater ${items.filter(it => it.audits[0].indep && it.audits[0].indep.verdict !== it.rater.verdict).length}; with faults ${items.filter(it => (it.audits[0].faults || []).length).length}`);
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Backend (mock with gc_set v9)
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
  'met-minor': '△ 미세한 오류 · AI 채점 감점', 'notmet-minor': '△ 미세한 오류 · AI 채점 감점 없음',
  'met-ok': '✓ 문제 없음 · AI 채점 Met (−1) = 감점', 'notmet-ok': '✓ 문제 없음 · AI 채점 Not met (0) = 충족' };
const OBJ = ['major', 'minor-content', 'minor-quote', 'met-minor', 'notmet-minor'], OKC = ['met-ok', 'notmet-ok'];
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
  const name = `E2E v9 전환 ${Date.now().toString(36)}`;
  let sess = null;
  try {
    const before = await summaryNow();
    sess = await intro(R, { part: 'A', name, plan: planFor(1) });
    await switchScenario(R, sess);
    await R.page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
    await sleep(500);
    const D = await sheetsNow();
    const row = D.SESS.find(r => r.SessionId === sess.sessionId) || {};
    R.check(row.Kind === 'audit_check' && row.SetId === SET && row.Status === 'completed' && Number(row.ItemsTotal) === NU * NPER && Number(row.ChoicesN) === NU &&
      row.Choices === sess.order.map((k, u) => `${u + 1}:${k}=C${sess.choice[k]}`).join(' > ') && row.BackendVersion === BACKEND_V9,
    `[be-switch] GC_Sessions ${JSON.stringify({ Kind: row.Kind, SetId: row.SetId, Status: row.Status, ItemsTotal: row.ItemsTotal, ItemsDone: row.ItemsDone, Choices: row.Choices, ChoicesN: row.ChoicesN, BV: row.BackendVersion })}`);
    // backend v9.4+: the session counts follow the current combinations; the NPER answered judgments of the abandoned one → ItemsSwitched
    R.check(Number(row.ItemsDone) === NU * NPER && Number(row.ItemsSwitched) === NPER,
      `[be-switch] GC_Sessions ItemsDone ${row.ItemsDone} / ItemsSwitched ${row.ItemsSwitched} (expected ${NU * NPER} / ${NPER}: the backend counts the current combinations)`);
    const ch = D.CH.filter(r => r.SessionId === sess.sessionId);
    R.check(ch.length === NU && sess.order.every((k, u) => { const r = ch.find(x => x.UnitKey === k); return r && Number(r.ChosenCombo) === sess.choice[k] && Number(r.UnitOrder) === u + 1 && r.SetId === SET; }),
      `[be-switch] GC_Choices ${JSON.stringify(ch.map(r => [r.UnitKey, r.ChosenCombo, r.UnitOrder]))} (expected the latest combination per answer)`);
    const jud = D.JUD.filter(r => r.SessionId === sess.sessionId);
    R.check(jud.length === NU * NPER + NPER && jud.every(r => r.SetId === SET && r.Kind === 'audit_check'), `[be-switch] ${jud.length} GC_Judgments rows (expected ${NU * NPER + NPER}: ${NU * NPER} + the ${NPER} of the abandoned combination)`);
    const after = await summaryNow(), want = summaryDelta(sess.items);
    const bad = [];
    Object.keys(want).forEach(t => {
      const keys = new Set(Object.keys(want[t]).concat(Object.keys(after.T7[t] || {})));
      keys.forEach(k => {
        const delta = ((after.T7[t] || {})[k] || 0) - ((before.T7[t] || {})[k] || 0), w = want[t][k] || 0;
        if (delta !== w && (w || /모델|전체|✓|✗|△/.test(k))) bad.push(`${t} ${k}: +${delta} (expected +${w})`);
      });
    });
    R.check(!bad.length, `[be-switch] summary [7-2]/[7-3]/[7-4]/[7-6] grew by other than the ${NU * NPER} judgments of the latest combinations: ${bad.slice(0, 6).join(' | ')}`);
    // [7-1]: each answer's row: n (전문의) +1 and the latest combination's n +1
    const b1 = [];
    sess.order.forEach(k => {
      const key = Object.keys(after.T7['[7-1]'] || {}).find(x => x.endsWith('|' + k) && /^(v9 · )?Part A\|/.test(x));
      if (!key) { b1.push(`no row for ${k}`); return; }
      const a = after.T7['[7-1]'][key], b = (before.T7['[7-1]'] || {})[key] || a.map(() => 0);
      const dn = a[0] - b[0], dk = a[1 + (sess.choice[k] - 1) * 2] - b[1 + (sess.choice[k] - 1) * 2];
      if (dn !== 1 || dk !== 1) b1.push(`${k}: n +${dn}, C${sess.choice[k]} +${dk}`);
    });
    R.check(!b1.length, `[be-switch] [7-1] rows: ${b1.join(' | ')}`);
    R.check(after.note - before.note === NPER, `[be-switch] the note 「이번 집계에서 뺀 판정 N건」 grew by ${after.note - before.note} (expected ${NPER}: C2's judgments of model A)`);
    R.log(`summary: [7-2] ${Object.keys(want['[7-2]']).length} cells, superseded ${before.note} → ${after.note}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
async function runBeB(browser) {
  const R = makeRun('be-b');
  await newPage(browser, R, 'iPhone 13');
  try {
    const sess = await intro(R, { part: 'B', name: `E2E v9 B ${Date.now().toString(36)}`, plan: planFor(0) });
    const page = R.page;
    for (let u = 0; u < NU; u++) {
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
    R.check(row.Kind === 'audit_check' && row.SetId === SET && row.Status === 'completed' && Number(row.ItemsTotal) === NU * NPER && Number(row.ItemsDone) === NU * NPER && row.InstrumentVersion === AKV &&
      row.SeqSource === 'server' && row.Order === sess.order.join(' > ') && row.Choices === sess.order.map((k, u) => `${u + 1}:${k}=C${sess.choice[k]}`).join(' > '),
    `[be-b] GC_Sessions ${JSON.stringify({ Kind: row.Kind, SetId: row.SetId, Status: row.Status, ItemsDone: row.ItemsDone, ItemsTotal: row.ItemsTotal, SeqSource: row.SeqSource, Choices: row.Choices })}`);
    const ch = D.CH.filter(r => r.SessionId === sess.sessionId);
    R.check(ch.length === NU && ch.every(r => Number(r.ChosenCombo) === sess.choice[r.UnitKey] && Number(r.ItemsInCombo) === NPER && r.Model === G.units[r.UnitKey].model && r.PatientId === G.units[r.UnitKey].patient),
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
    R.check(!bad && jud.length === NU * NPER, `[be-b] ${jud.length} GC_Judgments rows, ${bad} wrong`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
async function runBeLiveV8(browser) {
  const R = makeRun('be-live-v8');
  const page = await newPage(browser, R, 'desktop');
  try {
    const s0 = await liveV8Start(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    R.check((await page.evaluate(() => window.__GC_APP__.version)) === GC_CONFIG.APP_VERSION, '[be-live-v8] the working tree is not served');
    await resumeChanged(R, 'be-live-v8');
    await checkV8Screen(R, s0, 'be-live-v8 resumed');
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    const D = await sheetsNow();
    const jud = D.JUD.filter(r => r.SessionId === s0.session_id);
    R.check(jud.length === 3 && jud.every(r => r.SetId === 'v8' && r.Kind === 'audit_check' && r.VerdictSource === 'q1' && r.RaterAgree === true), `[be-live-v8] v8 rows ${JSON.stringify(jud.map(r => [r.SetId, r.Kind, r.VerdictSource]))}`);
    const row = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row.SetId === 'v8' && row.Kind === 'audit_check', `[be-live-v8] GC_Sessions ${row.SetId} ${row.Kind}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The go-live of set v9 (backend mode, ?test=1 sessions on the mock): states the live v8 site (--live) leaves on a device, then the
// working tree with gc_set v9. be-go-restart: an unfinished v8 session → 「처음부터 다시 하기」 → the prefilled v9 start screen with the
// 'method changed' notice → the v9 session restart_of = the v8 one (GC_Sessions.RestartOf, the same EvaluatorId). be-go-done: a
// finished v8 Part (decision D1) → the done screen offers the v9 Parts ('Part A 시작하기', no time) → the prefilled start screen of the
// chosen Part → an unlinked v9 session, no restart_of. be-go-draft: the v8 next-Part draft (decision D6) → the landing item
// 「검증 방식이 바뀌었습니다」 → /gc/?test=1: the draft cleared, its unsent answers delivered once, the v9 start screen (no Part
// preselected) → an unlinked v9 session. be-go-card: an unfinished v8 session → the landing GC card (gc/?restart=1) → a BLANK v9 start
// screen → the same name → restart_of = the v8 session.
// ---------------------------------------------------------------------------------------------------------------------------
const RS_REAL = 'gc:restart:v2';
const rsGet = async (page) => JSON.parse((await lsGet(page, RS_REAL)) || 'null');
const LIVE_NAME = 'E2E 라이브';
async function waitQueueEmpty(page) {
  await page.waitForFunction(() => localStorage.getItem('gc:state:v2:unsent') === null, null, { timeout: 15000 }).catch(() => {});
  return (await lsGet(page, 'gc:state:v2:unsent')) === null;
}
// the live code: from the current step to its done screen — each answer's combination with the fewest judgments, agree / agree
async function liveV8Finish(R, label, o = {}) {
  const page = R.page;
  for (let n = 0; n < 200; n++) {
    const s = await S(page);
    if (s.screen === 'final') break;
    if (s.c) {
      const k = s.order[s.u], c = [1, 2, 3].sort((a, b) => akItemsOf(G8, k, a).length - akItemsOf(G8, k, b).length)[0];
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
// the v9 start screen after a v8 state was replaced by a new-method start: the notice, nothing of the v8 session / draft left; the
//   name and profile prefilled, eligibility + consent asked again, the Part o.part ('' = none) preselected, no Part marked done
async function checkV9MethodStart(R, label, o) {
  const page = R.page;
  await page.waitForFunction((set) => window.GC_DATA && window.GC_DATA.set_id === set && document.getElementById('eligCard'), SET, { timeout: 20000 });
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
// consent → (Part) → 시작: the v9 session and its gc_start
// site gc-v11.7 (PI 2026-12-22): ?restart=1 (the landing card) on a session in progress asks 이어서 하기 / 처음부터 다시 하기 first.
//   처음부터 다시 하기 + the confirm (accepted by the page's dialog handler) = the former card result (blank start screen, restart_of)
async function cardAskRestart(R, page, label) {
  await page.waitForSelector('#resumeAsk', { timeout: 15000 });
  R.check(!!(await lsGet(page, 'gc:state:v2')), `[${label}] ?restart=1 asks first: the session is still stored`);
  await page.click('#restartBtn');
}
async function startV9(R, label, part, test = true) {   // test: the landing card links to gc/?restart=1 (no test=1) → a real session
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
    const s0 = await liveV8Start(R, 'test=1');
    await R.ctx.unroute(R.liveRoute);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await resumeAskChanged(R, 'be-go-restart');
    const nd = R.dialogs.length;
    await page.click('#restartBtn');
    await page.waitForSelector('#eligCard', { timeout: 10000 });
    R.check(R.dialogs[nd] && R.dialogs[nd].msg === T('gc.confirm.restart'), `[be-go-restart] confirm "${R.dialogs[nd] && R.dialogs[nd].msg}"`);
    const rec = (await rsGet(page)) || {};
    R.check(rec.of === s0.session_id && rec.ev === s0.evaluator_id && rec.pf && rec.pf.set_id === 'v8' && rec.pf.part === 'A' && rec.pf.name === LIVE_NAME,
      `[be-go-restart] restart record ${JSON.stringify({ of: rec.of === s0.session_id, ev: rec.ev === s0.evaluator_id, pf: rec.pf && { set: rec.pf.set_id, part: rec.pf.part } })}`);
    await checkV9MethodStart(R, 'be-go-restart', { part: 'A' });
    const { s, start } = await startV9(R, 'be-go-restart', '');
    R.check(s.part === 'A' && s.ro === s0.session_id && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && !s.done.length && start && start.entry.restart_of === s0.session_id,
      `[be-go-restart] v9 session ${JSON.stringify({ part: s.part, restart_of: s.ro === s0.session_id, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord, gc_start: start && start.entry })}`);
    R.check(!(await rsGet(page)), '[be-go-restart] the restart record stayed after the session started');
    const { D, row } = await sessRow(page, s.sid);
    const old = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row.SetId === SET && row.Kind === 'audit_check' && row.RestartOf === s0.session_id && row.EvaluatorId === s0.evaluator_id && old.SetId === 'v8',
      `[be-go-restart] GC_Sessions new ${JSON.stringify({ SetId: row.SetId, RestartOf: row.RestartOf === s0.session_id, Ev: row.EvaluatorId === s0.evaluator_id })} old SetId ${old.SetId}`);
    R.check(D.JUD.filter(r => r.SessionId === s0.session_id).length === 2, `[be-go-restart] the v8 session's 2 judgments in GC_Judgments: ${D.JUD.filter(r => r.SessionId === s0.session_id).length}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}
// the restart question about a v8 session on the v9 page (one line + the 'method changed' line) — not answered here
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
    const s0 = await liveV8Start(R, 'test=1');
    const fin = await liveV8Finish(R, 'live v8 A', { failAtFinal: true });
    R.check(fin.screen === 'done' && fin.set_id === 'v8', `[be-go-done] the live v8 session ${fin.screen} ${fin.set_id}`);
    const ob = await outboxOf(page);
    R.check(ob.some(p => p.action === 'gc_finish'), `[be-go-done] live outbox ${ob.map(p => p.action)}`);
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await page.waitForSelector('#methodCard', { timeout: 15000 });
    const d = await page.evaluate(() => ({ s: window.__GC_APP__.state() && window.__GC_APP__.state().screen, set: window.__GC_APP__.state() && window.__GC_APP__.state().set_id,
      h2: (document.querySelector('#methodCard h2') || {}).textContent, help: (document.querySelector('#methodCard p') || {}).textContent,
      btns: Array.from(document.querySelectorAll('#methodCard [data-method-part]')).map(b => [b.getAttribute('data-method-part'), b.textContent]),
      next: document.querySelectorAll('[data-next-part]').length }));
    const want = PARTS.map(p => [p.id, withMin(T('gc.done.changedBtn', { part: p.label.ko }), p)]);
    R.check(d.s === 'done' && d.set === 'v8' && d.h2 === T('gc.done.changedTitle') && d.help === T('gc.done.changedHelp') && d.next === 0,
      `[be-go-done] done screen ${JSON.stringify({ s: d.s, set: d.set, h2: d.h2, next: d.next })}`);
    R.check(JSON.stringify(d.btns) === JSON.stringify(want) && want.every(w => !/분/.test(w[1])), `[be-go-done] buttons ${JSON.stringify(d.btns)} (expected ${JSON.stringify(want)})`);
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
    await checkV9MethodStart(R, 'be-go-done', { part: 'B' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[be-go-done] the queue was not delivered');
    const { s, start } = await startV9(R, 'be-go-done', '');
    R.check(s.part === 'B' && !s.ro && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && !s.done.length && start && !start.entry.restart_of && !start.linked_session_id,
      `[be-go-done] v9 session ${JSON.stringify({ part: s.part, restart_of: s.ro, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord })}`);
    const { D, row } = await sessRow(page, s.sid);
    const old = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(row.SetId === SET && !row.RestartOf && !row.LinkedSessionId && row.EvaluatorId === s0.evaluator_id && old.SetId === 'v8' && old.Status === 'completed',
      `[be-go-done] GC_Sessions new ${JSON.stringify({ SetId: row.SetId, RestartOf: row.RestartOf, Linked: row.LinkedSessionId })} old ${old.SetId} ${old.Status}`);
    R.check(ob.filter(p => p.action === 'gc_finish').every(p => D.RAW.filter(r => r.MsgId === p.msg_id).length === 1), '[be-go-done] the v8 finish payload is not in GC_Raw exactly once');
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
    const s0 = await liveV8Start(R, 'test=1');
    await liveV8Finish(R, 'live v8 A', { failAtFinal: true });
    const ob = await outboxOf(page);
    await page.click('[data-next-part="B"]');   // the live done screen: 'Part B 이어서 검증하기' → the continuation start screen (the draft)
    await sleep(520);
    await page.waitForSelector('#evaluatorCard');
    await sleep(700);
    const d0 = JSON.parse((await lsGet(page, 'gc:draft:v2')) || 'null') || {};
    R.check(d0.linked === s0.session_id && d0.set_id === 'v8' && d0.part === 'B' && ob.length > 0 &&
      JSON.stringify((d0.pending || []).map(p => p.msg_id)) === JSON.stringify(ob.map(p => p.msg_id)),
    `[be-go-draft] the live v8 draft ${JSON.stringify({ linked: d0.linked === s0.session_id, set: d0.set_id, part: d0.part, pending: (d0.pending || []).length, outbox: ob.length })}`);
    await R.ctx.unroute(R.liveRoute);
    await execBack(R);
    await landingChanged(R, 'be-go-draft');
    await page.goto(`${BASE}/gc/?test=1&src=e2e`);
    await checkV9MethodStart(R, 'be-go-draft', { part: '' });
    R.check(await waitQueueEmpty(page), '[be-go-draft] the queue was not delivered');
    const { s, start } = await startV9(R, 'be-go-draft', 'B');
    R.check(s.part === 'B' && !s.ro && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && !s.done.length && start && !start.linked_session_id,
      `[be-go-draft] v9 session ${JSON.stringify({ part: s.part, restart_of: s.ro, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord })}`);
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
    const s0 = await liveV8Start(R, 'test=1');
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
      `[be-go-card] the v8 session cleared; record ${JSON.stringify(rec)}`);
    await page.waitForFunction((set) => window.GC_DATA && window.GC_DATA.set_id === set, SET, { timeout: 15000 });
    await page.click('[data-elig="yes"]');
    await page.waitForSelector('#evaluatorCard');
    await sleep(150);
    const b = await page.evaluate(() => ({ name: document.getElementById('evName').value, picked: document.querySelectorAll('#profileFields .seg button[aria-checked="true"]').length,
      consent: document.getElementById('evConsent') ? document.getElementById('evConsent').checked : null, changed: !!document.getElementById('changedNote'),
      notices: Array.from(document.querySelectorAll('#evaluatorCard .notice')).map(e => e.textContent.trim()) }));
    R.check(b.name === '' && b.picked === 0 && b.consent === false && !b.changed && !b.notices.length, `[be-go-card] the v9 start screen is not blank: ${JSON.stringify(b)}`);
    await checkPicker(R, { selected: '', done: [], label: 'be-go-card start' });
    await checkScreen(R, 'be-go-card start');
    await shot(R, 'be-go-card start', true);
    await fillProfile(R, LIVE_NAME);   // the same name → the same evaluator id, restart_of = the v8 session (never shown)
    await page.uncheck('#evConsent');
    const { s, start } = await startV9(R, 'be-go-card', 'A', false);
    R.check(s.part === 'A' && s.ro === s0.session_id && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && start && start.entry.restart_of === s0.session_id,
      `[be-go-card] v9 session ${JSON.stringify({ part: s.part, restart_of: s.ro === s0.session_id, ev: s.ev === s0.evaluator_id, linked: s.linked, ord: s.ord })}`);
    const { row } = await sessRow(page, s.sid);
    R.check(row.SetId === SET && row.RestartOf === s0.session_id && row.EvaluatorId === s0.evaluator_id, `[be-go-card] GC_Sessions ${JSON.stringify({ SetId: row.SetId, RestartOf: row.RestartOf === s0.session_id })}`);
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// be-go-park / be-go-park-done (review of the v8 go-live, finding T1; here with a v8 session on the v9 page): a session of the
// previous set that still holds unsent answers (the web app unreachable) meets a link to the other Part (/gc/?part=B). Before the fix the session
// was parked whole and its outbox was never sent (nothing flushes a parked session; a finished Part was parked too and offered as
// 「이전 검증 이어서 하기」). Now: the unsent answers are copied to the device's queue (sent at boot, once); an unfinished session is
// still parked (unpark resumes it and sends nothing twice); a finished one is dropped as in decision D1 (prefilled start screen with
// 「검증 방식이 바뀌었습니다」, Part B preselected, no parked card).
async function blockExec(R) {   // the web app unreachable (nothing counts as delivered)
  R.execRoute = (u) => /\/gc-exec$/.test(u.pathname);
  await R.ctx.route(R.execRoute, route => route.abort());
}
async function runBeGoPark(browser) {
  const R = makeRun('be-go-park');
  const page = await newPage(browser, R, 'iPhone 13');
  try {
    const s0 = await liveV8Start(R, 'test=1');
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
    R.check(D.JUD.filter(r => r.SessionId === s0.session_id).length === 3, `[be-go-park] the parked v8 session's 3 judgments in GC_Judgments: ${D.JUD.filter(r => r.SessionId === s0.session_id).length}`);
    // unpark: the v8 session resumes; its outbox still lists the judgment, which flush recognises as sent (no second POST)
    await page.click('#parkedCard [data-act="unpark"]');
    await page.waitForFunction(() => window.GC_DATA && window.GC_DATA.set_id === 'v8' && window.__GC_APP__.state() && !window.__GC_APP__.asking(), null, { timeout: 20000 });
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 10000 }).catch(() => {});
    await sleep(800);
    const again = R.posts.slice(np).filter(p => jm.indexOf(p.msg_id) >= 0).length;
    const s1 = await S(page);
    R.check(s1.session_id === s0.session_id && s1.set_id === 'v8' && !s1.outbox.length && again === 1,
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
    const s0 = await liveV8Start(R, 'test=1');
    const fin = await liveV8Finish(R, 'live v8 A', { failAtFinal: true });
    const ob = await outboxOf(page);
    R.check(fin.screen === 'done' && ob.some(p => p.action === 'gc_finish'), `[be-go-park-done] the live v8 session ${fin.screen}, outbox ${ob.map(p => p.action)}`);
    await R.ctx.unroute(R.liveRoute);
    await page.goto(`${BASE}/gc/?test=1&part=B&src=e2e`);
    await page.waitForFunction((set) => window.GC_DATA && window.GC_DATA.set_id === set && document.getElementById('eligCard'), SET, { timeout: 20000 });
    const a = await page.evaluate(() => ({ parked: Object.keys(localStorage).filter(k => k.indexOf('gc:parked:v2:') === 0), card: !!document.getElementById('parkedCard'),
      q: JSON.parse(localStorage.getItem('gc:state:v2:unsent') || '[]').map(x => x.msg_id) }));
    R.check(!a.parked.length && !a.card && ob.every(p => a.q.indexOf(p.msg_id) >= 0),
      `[be-go-park-done] not parked (${a.parked.length}, card ${a.card}); unsent answers in the queue: ${a.q.length} of ${ob.length}`);
    const rec = (await rsGet(page)) || {};
    R.check(rec.of === '' && rec.ev === s0.evaluator_id && rec.pf && rec.pf.changed === true, `[be-go-park-done] record ${JSON.stringify({ of: rec.of, pf: rec.pf && { changed: rec.pf.changed } })}`);
    await execBack(R);
    await checkV9MethodStart(R, 'be-go-park-done', { part: 'B' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    R.check(await waitQueueEmpty(page), '[be-go-park-done] the queue was not delivered');
    const { s, start } = await startV9(R, 'be-go-park-done', '');
    R.check(s.part === 'B' && !s.ro && s.ev === s0.evaluator_id && !s.linked && s.ord === 1 && start && !start.entry.restart_of && !start.entry.parked_of,
      `[be-go-park-done] v9 session ${JSON.stringify({ part: s.part, restart_of: s.ro, linked: s.linked, ord: s.ord, parked_of: start && start.entry.parked_of })}`);
    const { D } = await sessRow(page, s.sid);
    const old = D.SESS.find(r => r.SessionId === s0.session_id) || {};
    R.check(old.SetId === 'v8' && old.Status === 'completed', `[be-go-park-done] the v8 session in GC_Sessions: ${old.SetId} ${old.Status}`);
    R.check(ob.every(p => D.RAW.filter(r => r.MsgId === p.msg_id).length === 1), '[be-go-park-done] a v8 payload is not in GC_Raw exactly once');
  } catch (e) { R.fail(`exception: ${e.stack || e.message}`); await shot(R, 'EXCEPTION', true); }
  await R.ctx.close();
  return R;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------------------------------------
const PREVIEW_RUNS = {
  data: () => runData9(),
  'a0-iphone': (b) => runChain(b, 'a0-iphone', 'iPhone 13', {}, 0),
  'a1-se-dark': (b) => runChain(b, 'a1-se-dark', 'iPhone SE', { colorScheme: 'dark' }, 1),
  'a2-ipad-dark': (b) => runChain(b, 'a2-ipad-dark', 'iPad (gen 7)', { theme: 'dark' }, 2),
  'a3-desk': (b) => runChain(b, 'a3-desk', 'desktop', {}, 3),
  en: (b) => runEn(b),
  switch: (b) => runSwitch(b),
  nav: (b) => runNav(b),
  switchrun: (b) => runSwitchRun(b),
  alone: (b) => runAlone(b),
  'race-done': (b) => runRaceDone(b),
  resume: (b) => runResume(b),
  'live-v8': (b) => runLiveV8(b)
};
const BACKEND_FIRST = { 'be-switch': (b) => runBeSwitch(b) };
const BACKEND_RUNS = { 'be-b': (b) => runBeB(b), 'be-live-v8': (b) => runBeLiveV8(b), 'be-go-restart': (b) => runBeGoRestart(b), 'be-go-done': (b) => runBeGoDone(b),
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
  // coverage of the four chains: every judgment of set v9, all orders
  const chains = ['a0-iphone', 'a1-se-dark', 'a2-ipad-dark', 'a3-desk'];
  if (!BACKEND && chains.every(n => !ONLY || ONLY.includes(n))) {
    const R = makeRun('coverage');
    const missing = Object.keys(ITEM).filter(id => !COVER.items.has(id));
    R.check(!missing.length, `judgments never checked: ${missing.length} (${missing.slice(0, 4).join(', ')})`);
    const orders = PARTS.flatMap(p => p.sequences.map((_, s) => `${p.id}${s}`)).filter(o => !COVER.orders.has(o));
    R.check(!orders.length, `orders never taken: ${orders.join(', ')}`);
    // 「채점 기준 전체」 opened from ② on every judgment whose AI rater has conditions (all of them in set v9)
    const rubMiss = Object.keys(ITEM).filter(id => hasCond(ITEM[id].rater) && RUB_EL(ITEM[id]) && !COVER.rub.has(id));
    R.check(!rubMiss.length, `judgments whose 「채점 기준 전체」 was never opened: ${rubMiss.length} (${rubMiss.slice(0, 4).join(', ')})`);
    // every prescription-table quote written as JSON (any '"key": …' form, also one the strict pattern would miss) was shown as
    //   column + value on its judgment (review R9-10: the counter alone was only logged)
    const looseRx = (q) => /^\s*["\u201c\u201d]\s*[A-Za-z_]+\s*["\u201c\u201d]\s*:/.test(String(q || ''));
    const wantRx = new Set();
    Object.keys(ITEM).forEach(id => { const it = ITEM[id];
      [['r', it.rater]].concat((it.audits || []).flatMap(a => [['a', a]].concat(a.indep ? [['a', a.indep]] : []))).forEach(([who, b]) => {
        const n = (b.aq || []).filter(x => x.at === 'rx' && looseRx(x.q)).length;
        if (n) wantRx.add(`${id}|${who}`);
        (b.aq || []).filter(x => x.at === 'rx' && looseRx(x.q)).forEach(x => R.check(!!rxField(x.q), `[coverage] ${id}: the JSON quote ${x.q} does not fit the column + value pattern`));
      }); });
    const gotRx = COVER.rxf;   // keys `${judgment id}|${who}` (the id itself contains '|')
    const rxMiss = Array.from(wantRx).filter(k => !gotRx.has(k));
    R.check(wantRx.size > 0 && !rxMiss.length, `JSON prescription quotes never shown as column + value: ${rxMiss.join(', ') || 'none'} (of ${wantRx.size} blocks)`);
    R.log(`${COVER.items.size} of ${Object.keys(ITEM).length} judgments checked, orders ${Array.from(COVER.orders).sort().join(' ')}, rubric dialogs on ${COVER.rub.size}, JSON prescription quotes on ${wantRx.size} blocks`);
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
