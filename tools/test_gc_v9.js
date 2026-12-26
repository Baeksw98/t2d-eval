#!/usr/bin/env node
/**
 * Unit test for GC backend v9 (gas/GcCode.gs = gas/gc/*.gs; set v7, Part kind audit_check; docs/GC_CONTRACT.md "Backend v9").
 *
 *   python3 tools/build_gas.py && node tools/test_gc_v9.js
 *
 *   1) contract: version string; every doPost / view response carries `backend` (errors too); headers = backend v8's lists
 *      (git 6075729:gas/GcCode.gs) + the new columns at the right end only; setup() creates GC_Choices and the new columns,
 *      idempotently, also as a redeploy over a v8 project (with and without running setup first)
 *   2) audit_check storage: every verdict-derivation path of the SPEC §2.4 table (re-implemented below as the oracle) for ✗ / △ / ✓,
 *      incl. 기타 + explicit verdict; VerdictSource; ClientMismatch notes for inconsistent site values; edits, stale re-sends, finish
 *      (timing merge); GC_Choices upsert / stale / identical / invalid choices; GC_Sessions Kind / Choices / ChoicesN / ItemsTotal /
 *      RestartOf / counts; progress; the payload-kind fallback when the server cannot read the session's set
 *   3) v1 / v3 / v5 / v6 (main + RC + AC) payloads: rows of every sheet and the summary sheets identical to backend v8 (the same
 *      payloads through git 6075729:gas/GcCode.gs), apart from BackendVersion, timestamps and the new columns / codebook rows
 *   4) buildGcSummary: [7-1]–[7-6] against numbers computed here from the study plan (latest choice per physician × answer, latest
 *      answer per physician × judgment, test and pilot-wave sessions excluded, a restarted session whose dropped combination's
 *      judgments are left out of [7-2]–[7-5] with a note but kept in GC_Adjudication), the restart in [1] (own column, not a
 *      drop-out) and [2] (the restarted session's corrected profile), v7 judgments kept out of [4] / [4-2] / [4-3], codebook rows
 *      for every new column, the GC_Choices sheet and the [7-x] tables; no [7-x] block when the active set is not audit_check
 *   5) backend v9.1 (2026-12-06): a RestartOf replaces only a session of the same physician (same EvaluatorId; EvaluatorCode when one
 *      row has none — decision D5): [1] keeps another physician's dropped session as a drop-out (status, completion denominator, note
 *      with the count), [2] reads that physician's own first session, 「이어서 검증한 세션」 leaves replaced sessions out; [0] 동명이인
 *      counts devices as distinct DeviceIds and says 같은 기기 / 다른 기기 from them (EF10)
 *   6) backend v9.2 (2026-12-06, review VR1 / LC-2 / LC-4): the same msg_id twice → one GC_Raw row (the sheets unchanged by the copy;
 *      a failed request or an odd msg_id is not remembered; a copy after the cache lapsed is logged again); [1] 참여율 = (sessions −
 *      replaced) ÷ devices that visited, with the note
 *   7) backend v9.3 (2026-12-07, site v7.1, PI: the AI rater and the AI audit are both asked): an audit_check judgment with question 1
 *      (rater_agree …) → the two-question columns (RaterAgree / RaterReasons* / RaterOther, PhysVerdict = question 1, AuditAgree with
 *      several reasons, PreAudit*, ConsistencyNote, AuditRevealSec / AuditTTFDSec), VerdictSource q1, ClientMismatch blank for a
 *      consistent answer and a note for an inconsistent one; the single-question path (sections 2 and 4, site v7.0) unchanged;
 *      [7-3] / [7-4] / [7-5] question-1 columns and rows against numbers computed here; [4] · [4-2] still leave audit_check out;
 *      [7-6] (question-1 disagreement reasons — several per judgment, 기타 — and ConsistencyNote verdict / basis per cell × model)
 *      against numbers computed here, on the [7-2]–[7-5] population (a restart's replaced combination left out, v7.0 rows left out);
 *      the same v6 main answers with and without v7.1 sessions give the same [4]–[4-13] (the tables the [4] note lists)
 * Run by tools/test_summary.js (so also by tools/test_gc.js). No network. Prints PASS/FAIL lines; exit 1 on failure.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CODE = fs.readFileSync(path.join(ROOT, 'gas', 'GcCode.gs'), 'utf8');
const V8_REV = '6075729';   // origin/main on 2026-12-05: the deployed backend v8 (site gc-v6.1)
let CODE_V8 = null;
try { CODE_V8 = execSync('git -C ' + JSON.stringify(ROOT) + ' show ' + V8_REV + ':gas/GcCode.gs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); }
catch (e) { CODE_V8 = null; }
const setJson = id => JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', id + '.json'), 'utf8'));
const V7 = setJson('v7');
const PART7 = {};
V7.parts.forEach(p => { PART7[p.id] = p; });
const INDEX_URL = 'https://eval.asclep.org/gc/data/sets/index.json';
const BACKEND = '2026-12-27.gc-backend-v10.1';   // v9.5 = v9.4 + set v9's cells (met-minor / notmet-minor) in [7-2]–[7-6]; v9.2 = v9 + summary rules (restart replacement, [0] devices, [1] 참여율) + GC_Raw dedupe by MsgId;
                                                //   v9.3 = v9.2 + the two-question audit_check rows of site v7.1 (section 7)
const BACKEND_V8 = '2026-12-04.gc-backend-v8';
const APP7 = '2026-12-05.gc-v7.0';
const INSTR7 = 'GC physician validation v7 (per CDSS model: physician picks one of three regimens; per judgment: AI audit first, ' +
  'then the conflict point; one question — agree with the AI audit?; single structured reason, derived verdict)';
const H_CHOICES = ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part', 'SequenceIndex',
  'SessionOrdinal', 'UnitOrder', 'UnitKey', 'PatientId', 'Model', 'ChosenCombo', 'CdssFirst', 'ChosenAt', 'ChoiceSec', 'DetailsOpened',
  'PickChanges', 'ItemsInCombo', 'AppVersion', 'DataVersion', 'BackendVersion', 'UiLang', 'SetId', 'Flow'];   // SPEC §4 (GC_Choices; Flow = backend v9.6)
const NEW_SESS = ['Choices', 'ChoicesN', 'RestartOf', 'ItemsSwitched'], NEW_JUDG = ['Kind', 'VerdictSource'];
const VERDICTS = ['met', 'deducted', 'not_applicable'];

// ---------------- In-memory spreadsheet mock (same as tools/test_gc.js) ----------------
class Range {
  constructor(sheet, row, col, nr, nc) { Object.assign(this, { sheet, row, col, nr, nc }); }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const line = [];
      for (let c = 0; c < this.nc; c++) {
        let v = (this.sheet.cells[this.row - 1 + r] || [])[this.col - 1 + c];
        if (typeof v === 'string' && v[0] === "'") v = v.slice(1);   // Sheets hides the text-marker apostrophe
        line.push(v === undefined ? '' : v);
      }
      out.push(line);
    }
    return out;
  }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some(r => r.length !== this.nc)) throw new Error(`setValues dim mismatch ${vals.length}x${vals[0] && vals[0].length} vs ${this.nr}x${this.nc}`);
    for (let r = 0; r < this.nr; r++) {
      const ri = this.row - 1 + r;
      this.sheet.cells[ri] = this.sheet.cells[ri] || [];
      for (let c = 0; c < this.nc; c++) this.sheet.cells[ri][this.col - 1 + c] = vals[r][c];
    }
    return this;
  }
  setValue(v) { return this.setValues([[v]]); }
  setFontWeight() { return this; } setBackground() { return this; } setFontSize() { return this; }
  setNumberFormat(fmt) {
    this.sheet.formats = this.sheet.formats || {};
    for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) this.sheet.formats[(this.row + r) + ':' + (this.col + c)] = fmt;
    return this;
  }
  getNumberFormat() { return ((this.sheet.formats || {})[this.row + ':' + this.col]) || 'General'; }
}
class Sheet {
  constructor(name) { this.name = name; this.cells = []; }
  getName() { return this.name; }
  getRange(r, c, nr = 1, nc = 1) {
    if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error(`bad range ${r},${c},${nr},${nc}`);
    return new Range(this, r, c, nr, nc);
  }
  getMaxRows() { return Math.max(1000, this.cells.length); }
  getLastRow() {
    for (let i = this.cells.length - 1; i >= 0; i--) if ((this.cells[i] || []).some(v => v !== '' && v !== undefined)) return i + 1;
    return 0;
  }
  getLastColumn() {
    let m = 0;
    this.cells.forEach(row => { if (row) for (let i = row.length - 1; i >= 0; i--) if (row[i] !== '' && row[i] !== undefined) { m = Math.max(m, i + 1); break; } });
    return m;
  }
  appendRow(vals) { this.cells[this.getLastRow()] = vals.slice(); return this; }
  setFrozenRows() {} clear() { this.cells = []; } autoResizeColumns() {}
}
let ssSeq = 0;
class Spreadsheet {
  constructor(name) { this.sheets = [new Sheet('Sheet1')]; this.name = name || 'Untitled'; this.id = 'mock-ss-' + (++ssSeq); }
  getId() { return this.id; }
  getName() { return this.name; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
  getSpreadsheetTimeZone() { return this.tz || 'America/New_York'; }
  setSpreadsheetTimeZone(tz) { this.tz = tz; }
  copy(name) {
    const c = Object.create(Object.getPrototypeOf(this));
    Object.assign(c, this, { name, id: this.id + '-copy' });
    c.sheets = this.sheets.map(sh => { const n = new Sheet(sh.name); n.cells = sh.cells.map(r => (r || []).slice()); return n; });
    return c;
  }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
  getUrl() { return 'mock://spreadsheet'; }
}

/**
 * opts.code   → script source (default gas/GcCode.gs)       opts.setup → run setup() (default true)
 * opts.active → serve gc/data/sets/index.json with this active set (default 'v7': sections 1–7 are the v7 world — the active
 *               set decides which Parts / models [7-1]–[7-6] list, and the repository's index.json follows cases/active.json)
 * opts.from   → an earlier env: the new code runs as a redeploy of that project (same spreadsheet, properties, triggers, site)
 * UrlFetchApp serves the repository files for https://eval.asclep.org/<path>; env.site[url] = {code, text} overrides one URL.
 */
function makeEnv(opts) {
  opts = opts || {};
  const prev = opts.from || null;
  const SS = prev ? prev.SS : new Spreadsheet('bound');
  const props = prev ? prev.props : {};
  const triggers = prev ? prev.triggers : [];
  const lock = { busy: false, held: false };
  const books = prev ? prev.books : { [SS.getId()]: SS };
  const env = { SS, props, triggers, lock, books, created: [], site: prev ? prev.site : {}, cache: {} };
  if (opts.active || !prev) env.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: opts.active || 'v7', sets: ['v1', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9'] }) };
  const ctx = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => null,
      openById: id => { if (!books[id]) throw new Error('mock: no spreadsheet ' + id); return books[id]; },
      create: name => { const s = new Spreadsheet(name); books[s.getId()] = s; env.created.push(s); env.SS = s; return s; },
      getUi: () => ({ alert() {}, createMenu() { return { addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }; } }),
      flush: () => {}
    },
    LockService: { getScriptLock: () => ({
      waitLock() { if (lock.busy) throw new Error('busy'); lock.held = true; },
      tryLock() { if (lock.busy) return false; lock.held = true; return true; },
      releaseLock() { lock.held = false; } }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); },
      deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props) }) },
    ScriptApp: {
      EventType: { CLOCK: 'CLOCK' },
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: t => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: fn => {
        const b = { timeBased: () => b, everyMinutes: () => b, everyHours: () => b,
          create: () => { const t = { getHandlerFunction: () => fn, getEventType: () => 'CLOCK' }; triggers.push(t); return t; } };
        return b;
      }
    },
    Utilities: {
      formatDate: (d) => new Date(d).toISOString().replace('T', ' ').slice(0, 19),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, str) => Array.from(crypto.createHash(alg).update(String(str), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      sleep: () => {}
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => (k in env.cache ? env.cache[k] : null),
      put: (k, v) => { if (String(v).length > 100000) throw new Error('Argument too large'); env.cache[k] = String(v); },
      remove: k => { delete env.cache[k]; } }) },
    UrlFetchApp: { fetch: (url, o) => {
      if (!o || o.muteHttpExceptions !== true) throw new Error('test: muteHttpExceptions must be set');
      const fake = env.site[url];
      if (fake) return { getResponseCode: () => fake.code, getContentText: () => fake.text };
      const m = /^https:\/\/eval\.asclep\.org\/(.+)$/.exec(url);
      const fp = m ? path.join(ROOT, decodeURIComponent(m[1])) : '';
      if (!fp || !fp.startsWith(ROOT) || !fs.existsSync(fp)) return { getResponseCode: () => 404, getContentText: () => 'Not Found' };
      return { getResponseCode: () => 200, getContentText: () => fs.readFileSync(fp, 'utf8') };
    } },
    Logger: { log: () => {} },
    console: { log: () => {}, warn: (...a) => console.warn(...a), error: () => {} },
    JSON, Math, Date, String, Number, Object, Array, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(opts.code || CODE, ctx, { filename: 'GcCode.gs' });
  env.ctx = ctx;
  env.raw = body => JSON.parse(ctx.doPost({ postData: { contents: body, type: 'text/plain' } }).getContent());
  env.post = payload => env.raw(JSON.stringify(payload));
  if (opts.setup !== false) ctx.setup();
  return env;
}

function read(SS, name) {
  const sh = SS.getSheetByName(name);
  if (!sh) return null;
  const lr = sh.getLastRow(), lc = sh.getLastColumn();
  return lr ? sh.getRange(1, 1, lr, Math.max(lc, 1)).getValues() : [];
}
function objs(SS, name) {
  const v = read(SS, name);
  if (!v || !v.length) return [];
  return v.slice(1).map(r => { const o = {}; v[0].forEach((h, i) => { if (h !== '') o[h] = r[i]; }); return o; });
}

// ---------------- assertions ----------------
let failures = 0, passes = 0;
function ok(name, cond, detail) {
  if (cond) { passes++; console.log('PASS ' + name); }
  else { failures++; console.log('FAIL ' + name + (detail !== undefined ? ' — ' + detail : '')); }
}
function eq(name, got, want) {
  const same = (typeof want === 'number' && typeof got === 'number') ? Math.abs(got - want) < 1e-9 : got === want;
  ok(name, same, `expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
}
const r3 = v => Math.round(v * 1000) / 1000;
const r4 = v => Math.round(v * 10000) / 10000;
const r2 = v => Math.round(v * 100) / 100;
const sec = ms => Math.round(ms / 100) / 10;
function wilson(x, n) {
  const z = 1.959963984540054, p = x / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
const median = a => { const b = a.slice().sort((x, y) => x - y), h = Math.floor(b.length / 2); return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };
/** cell value comparison: Date ↔ ISO string, numbers with tolerance */
function same(got, want) {
  if (got instanceof Date) return typeof want === 'string' ? got.toISOString() === want : (want instanceof Date && got.getTime() === want.getTime());
  if (typeof want === 'number') return typeof got === 'number' && Math.abs(got - want) < 1e-9;
  return got === want;
}
/** backend v9.5: the [7-x] tables list only the cells of the set(s) shown — sets v7 / v8 have no met-minor / notmet-minor */
const C78 = ([c]) => c !== 'met-minor' && c !== 'notmet-minor';
function rowCheck(name, row, want) {
  if (!row) { ok(name, false, 'row missing'); return; }
  const bad = Object.keys(want).filter(k => !same(row[k], want[k]));
  ok(name, bad.length === 0, bad.map(k => k + ': got ' + JSON.stringify(row[k]) + ', want ' + JSON.stringify(want[k])).join('; '));
}
/** rows of GC_Summary from the title row starting with `id` up to (not incl.) the next row starting with `next` */
function sec7(rows, id, next) {
  const i = rows.findIndex(r => String(r[0]).startsWith(id));
  if (i < 0) return [];
  const j = next ? rows.findIndex((r, k) => k > i && String(r[0]).startsWith(next)) : -1;
  return rows.slice(i, j < 0 ? rows.length : j);
}
/** data rows of a summary block: rows after the header row (2nd row of the block) up to the first blank / note / sub-title row */
function blockRows(blk) {
  const out = [];
  for (let k = 2; k < blk.length; k++) {
    const r = blk[k], c0 = String(r[0]);
    if (c0 === '' || c0.startsWith('※') || /^\[7-/.test(c0)) break;
    out.push(r);
  }
  return out;
}
function vals(row, want) {   // positional comparison, numbers with tolerance, '' for blanks
  return want.every((w, i) => (typeof w === 'number' ? typeof row[i] === 'number' && Math.abs(row[i] - w) < 1e-9 : row[i] === w));
}

// ---------------- v7 model of the site (SPEC §2.4 / §2.6) ----------------
const NEG = v => (v === 'met' ? 'deducted' : v === 'deducted' ? 'met' : '');
const kindOf = m => (m.audit_mark === 'ok' ? 'ok' : (m.audit_mark === 'major' && m.audit_corrected && m.audit_corrected !== m.rater_verdict) ? 'major' : 'minor');
// SPEC §2.4, written out here independently of gas/gc/gc_check.gs (V_r = Rater, V_a = AI final for ✗, ¬ = met ↔ deducted)
const TABLE = {
  major: { wrong_correction: m => m.rater_verdict, minor_enough: m => m.rater_verdict, wrong_target: () => 'not_applicable',
    wrong_reason: m => m.final, misread: m => m.rater_verdict },
  minor: { no_problem: m => m.rater_verdict, needs_change: m => NEG(m.rater_verdict), wrong_reason: m => m.rater_verdict },
  ok: { missed_verdict: m => NEG(m.rater_verdict), missed_basis: m => m.rater_verdict }
};
const PATHS = { major: ['wrong_correction', 'minor_enough', 'wrong_target', 'wrong_reason', 'misread', 'other'],
  minor: ['no_problem', 'needs_change', 'wrong_reason', 'other'], ok: ['missed_verdict', 'missed_basis', 'other'] };
function expectV(m, a) {
  const k = kindOf(m);
  if (a.agree) return { v: k === 'major' ? m.final : m.rater_verdict, src: 'agree' };
  if (a.code === 'other') return { v: a.explicit, src: 'explicit' };
  return { v: TABLE[k][a.code](m), src: 'reason' };
}
const comboItems = (unit, combo) => V7.units[unit].items.filter(m => m.combo === combo);
const DEVICE = { form_factor: 'mobile', vw: 390, vh: 844, ua: 'Mozilla/5.0 (iPhone) test' };
const T0 = Date.parse('2026-12-06T01:00:00Z');
const iso = ms => new Date(T0 + ms).toISOString();
const uuid = () => crypto.randomUUID();

function physician(name, part, extra) {
  return Object.assign({ name, part, sid: uuid(), evId: uuid(), dev: 'dev-' + name, visit: uuid(), seq: null, order: null, ordinal: 1,
    linked: null, test: false, wave: 'main', restartOf: '', set: 'v7', choices: [],
    fields: { board_years: '10–19년', setting: '상급종합병원', ai_freq: '주 1–2회' }, codes: { board_years: 3, setting: 1, ai_freq: 3 } }, extra || {});
}
function base7(ph, action, extra) {
  const entry = { src: 'qr', site: '', wave: ph.wave, part_preselected: false, in_app: '', referrer_origin: '' };
  if (ph.restartOf) entry.restart_of = ph.restartOf;
  return Object.assign({
    action, msg_id: uuid(), client_time: new Date().toISOString(), study_id: 'T2D-GC-2026', app_version: APP7,
    data_version: V7.data_version, instrument_version: INSTR7, session_id: ph.sid, is_test: ph.test,
    evaluator: { name: ph.name, role: 'endo', eligible: true, fields: ph.fields, codes: ph.codes },
    evaluator_id: ph.evId, device_id: ph.dev, visit_id: ph.visit, session_ordinal: ph.ordinal, linked_session_id: ph.linked,
    part: ph.part, sequence_index: ph.seq, seq_source: 'server', order: ph.order, n_sequences: 4, kind: 'audit_check', entry,
    consent: { version: 'gc-consent-2026-11', at: iso(0), inherited: ph.ordinal > 1 }, incentive: '',
    ui_lang: 'ko', set_id: ph.set, choices: ph.choices.map(c => Object.assign({}, c))
  }, extra || {});
}
function start7(env, ph) {
  const r = env.post(base7(ph, 'gc_start', { device: DEVICE }));
  if (r.ok) { ph.seq = r.seq_index; ph.order = PART7[ph.part].sequences[r.seq_index].slice(); }
  return r;
}
function choose(ph, unit, combo, o) {
  o = o || {};
  ph.choices.push({ unit, unit_order: ph.order.indexOf(unit) + 1, combo, chosen_at: o.at || iso(1000 * (ph.choices.length + 1)),
    choice_ms: o.ms !== undefined ? o.ms : 45000, details_opened: o.opened || [], changes: o.changes || 0 });
}
/** the session's judgments in screen order (models in session order, the chosen combination's items in set order) */
function sessionItems(ph) {
  const out = [];
  ph.order.forEach(u => { const c = ph.choices.find(x => x.unit === u); if (c) comboItems(u, c.combo).forEach(m => out.push(m)); });
  return out;
}
/** gc_judgment record as the v7 site sends it (SPEC §2.6). a = { agree, code, explicit, other, at, ms, active, ttfd } */
function acJ(ph, m, a, itemOrder, over) {
  const e = expectV(m, a);
  const j = {
    item_id: m.id, base_id: m.base_id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: itemOrder,
    patient: m.patient, combo: m.combo, question: m.question, element: m.element, target_key: m.target_key,
    audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict,
    audit_corrected: m.audit_corrected || '', ai_final: m.final, audit_kind: kindOf(m),
    audit_agree: a.agree, audit_reasons: a.agree ? [] : [a.code], audit_reasons_ko: [],
    audit_other: !a.agree && a.code === 'other' ? (a.other || '근거가 다른 문항에 있음') : '',
    phys_verdict: e.v, verdict_source: e.src, agree: e.v === m.final,
    kind: 'audit_check', cell: m.cell, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, n_audits: 1,
    answered_at: a.at, item_ms: a.ms || 30000, active_ms: a.active || 20000, ttfd_ms: a.ttfd || 8000, changes: 0, visits: 1,
    opened: { criterion: true, full_answer: false, patient: false, source: !!a.src, refs: 0 },
    ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false
  };
  return Object.assign(j, over || {});
}
function judge(env, ph, m, a, itemOrder, over) {
  return env.post(base7(ph, 'gc_judgment', { judgment: acJ(ph, m, a, itemOrder, over) }));
}
const choicesText = ph => ph.order.filter(u => ph.choices.some(c => c.unit === u))
  .map(u => (ph.order.indexOf(u) + 1) + ':' + u + '=C' + ph.choices.find(c => c.unit === u).combo).join(' > ');
const itemsTotal = ph => ph.choices.reduce((s, c) => s + comboItems(c.unit, c.combo).length, 0);
/** expected GC_Judgments row of an audit_check answer */
function wantRow(C, ph, m, a, itemOrder) {
  const e = expectV(m, a), k = kindOf(m);
  const label = c => (C.GC_REASONS.audit[k].find(x => x[0] === c) || [c, c])[1];
  return {
    SessionId: ph.sid, IsTest: ph.test, EvaluatorName: ph.name, EvaluatorId: ph.evId, Part: ph.part, SequenceIndex: ph.seq,
    SessionOrdinal: ph.ordinal, UnitOrder: ph.order.indexOf(m.unit) + 1, ItemOrder: itemOrder, UnitKey: m.unit, PatientId: m.patient,
    Model: m.model, Combo: m.combo, Question: m.question, Element: m.element, ItemId: m.id, TargetKey: m.target_key,
    AuditMark: m.audit_mark, AuditCategory: m.audit_category || '', RaterVerdict: m.rater_verdict, AuditCorrected: m.audit_corrected || '',
    AIFinal: m.final, Agree: e.v === m.final, PhysVerdict: e.v, PhysVerdict_code: VERDICTS.indexOf(e.v) + 1,
    AgreeWithRater: e.v === m.rater_verdict, AgreeWithAIFinal: e.v === m.final, Comment: '', AnsweredAt: a.at,
    ItemSec: sec(a.ms || 30000), ActiveSec: sec(a.active || 20000), TTFDSec: sec(a.ttfd || 8000), Changes: 0,
    OpenedCriterion: true, OpenedFullAnswer: false, OpenedBasis: '', OpenedPatient: false, OpenedSource: !!a.src, ClientMismatch: '',
    AppVersion: APP7, DataVersion: V7.data_version, BackendVersion: BACKEND, UiLang: 'ko', UiLangs: 'ko', SetId: 'v7',
    RaterAgree: '', RaterReasons: '', RaterReasonCodes: '', RaterOther: '', AuditKind: k, AuditAgree: a.agree,
    AuditReasons: a.agree ? '' : label(a.code), AuditReasonCodes: a.agree ? '' : a.code,
    AuditOther: !a.agree && a.code === 'other' ? (a.other || '근거가 다른 문항에 있음') : '',
    PreAuditRaterAgree: '', PreAuditPhysVerdict: '', ConsistencyNote: '', AuditRevealSec: '', AuditTTFDSec: '', NAudits: 1,
    Audit2Mark: '', Audit2Category: '', Audit2Corrected: '', AIFinal2: '', Audit2Kind: '', Audit2Agree: '', Audit2Reasons: '',
    Audit2ReasonCodes: '', Audit2Other: '', AgreeWithAIFinal2: '', PreAudit2RaterAgree: '', PreAudit2PhysVerdict: '', PreAudit2AuditAgree: '',
    ConsistencyNote2: '', Audit2RevealSec: '', Audit2TTFDSec: '', Stratum: m.stratum, StratumN: m.stratum_N, StratumSampled: m.stratum_n,
    SampleWeight: r4(m.stratum_N / m.stratum_n), AuditOrder: '', PreAuditAudit2Agree: '', Kind: 'audit_check', VerdictSource: e.src
  };
}

// =====================================================================
// 1) Contract: version, `backend` in every response, headers, setup (fresh and as a redeploy over v8)
// =====================================================================
(function contract() {
  const env = makeEnv();
  const C = env.ctx;
  eq('v9: GC_BACKEND_VERSION', C.GC_BACKEND_VERSION, BACKEND);
  eq('v9: doGet shows the version', JSON.parse(C.doGet({}).getContent()).backend, BACKEND);
  eq('v9: GC_Choices headers = SPEC §4', JSON.stringify(C.gcChoiceHeaders_()), JSON.stringify(H_CHOICES));
  eq('setup: sheets of the GC spreadsheet (GC_Choices before GC_Raw)', env.SS.getSheets().map(s => s.getName()).join(','),
    'Visits,GC_Sessions,GC_Judgments,GC_Pilot,GC_Choices,GC_Final,GC_FinalPatients,GC_Raw');
  eq('setup: GC_Choices header row', JSON.stringify(read(env.SS, 'GC_Choices')[0]), JSON.stringify(H_CHOICES));
  eq('setup: one summary trigger', env.triggers.length, 1);
  if (!CODE_V8) { ok('backend v8 source (git ' + V8_REV + ') available for the header / redeploy checks', false, 'git show failed'); }
  else {
    const e8 = makeEnv({ code: CODE_V8, setup: false });
    const C8 = e8.ctx;
    eq('v8 source = backend v8', C8.GC_BACKEND_VERSION, BACKEND_V8);
    eq('GC_Sessions headers = v8 + Choices, ChoicesN, RestartOf, ItemsSwitched (right end only)', JSON.stringify(C.gcSessHeaders_()),
      JSON.stringify(C8.gcSessHeaders_().concat(NEW_SESS)));
    eq('GC_Judgments headers = v8 + Kind, VerdictSource (right end only)', JSON.stringify(C.gcJudgHeaders_()),
      JSON.stringify(C8.gcJudgHeaders_().concat(NEW_JUDG)));
    eq('GC_Pilot headers unchanged', JSON.stringify(C.gcPilotHeaders_()), JSON.stringify(C8.gcPilotHeaders_()));
    eq('Visits / GC_Raw headers unchanged', JSON.stringify([C.visitsHeaders_(), C.rawHeaders_()]), JSON.stringify([C8.visitsHeaders_(), C8.rawHeaders_()]));
    eq('GC_Adjudication / GC_Concordance columns unchanged', JSON.stringify([C.GC_ADJ_COLS, C.GC_CONC_COLS]), JSON.stringify([C8.GC_ADJ_COLS, C8.GC_CONC_COLS]));
    eq('GC_REASONS unchanged (codes, labels, order)', JSON.stringify(C.GC_REASONS), JSON.stringify(C8.GC_REASONS));
  }
  const H = n => JSON.stringify(read(env.SS, n)[0]);
  const before = ['GC_Sessions', 'GC_Judgments', 'GC_Pilot', 'GC_Choices', 'GC_Raw', 'Visits'].map(H);
  C.setup();
  ok('setup twice: same sheets, same headers, still one trigger', env.SS.getSheets().map(s => s.getName()).join(',') ===
    'Visits,GC_Sessions,GC_Judgments,GC_Pilot,GC_Choices,GC_Final,GC_FinalPatients,GC_Raw' &&
    ['GC_Sessions', 'GC_Judgments', 'GC_Pilot', 'GC_Choices', 'GC_Raw', 'Visits'].map(H).join() === before.join() && env.triggers.length === 1);

  // --- `backend` in every POST response (results and errors) ---
  const ph = physician('응답확인', 'A');
  const R = {};
  R.gc_start = start7(env, ph);
  choose(ph, ph.order[0], 1);
  const m0 = comboItems(ph.order[0], 1)[0];
  R.gc_judgment = judge(env, ph, m0, { agree: true, at: iso(5000) }, 1);
  R.gc_progress = env.post(base7(ph, 'gc_progress', { progress: { furthest_unit: 1, furthest_item: 1, last_activity_at: iso(6000) } }));
  R.gc_finish = env.post(base7(ph, 'gc_finish', { judgments: [], session: { started_at: iso(0), finished_at: iso(9000) } }));
  R.view = env.post({ action: 'view', study_id: 'T2D-GC-2026', visit_id: uuid(), device_id: 'd', entry: {}, is_test: false, app_version: APP7, ui_lang: 'ko', set_id: 'v7' });
  R['view: bad request'] = env.post({ action: 'view', study_id: 'nope', visit_id: 'x' });
  R['bad request (unknown action)'] = env.post({ action: 'gc_choice', session_id: uuid(), study_id: 'T2D-GC-2026' });
  R['bad session id'] = env.post({ action: 'gc_start', session_id: 'abc', study_id: 'T2D-GC-2026' });
  R['unknown study'] = env.post({ action: 'gc_start', session_id: uuid(), study_id: 'T2D-CA-2026' });
  R['malformed JSON'] = env.raw('{"action":');
  R['payload too large'] = env.raw(JSON.stringify({ action: 'gc_progress', pad: 'x'.repeat(900001) }));
  env.lock.busy = true;
  R['busy (POST)'] = env.post(base7(ph, 'gc_progress', { progress: {} }));
  R['busy (view)'] = env.post({ action: 'view', study_id: 'T2D-GC-2026', visit_id: uuid() });
  env.lock.busy = false;
  const pre = makeEnv({ setup: false });
  R['before setup (no spreadsheet)'] = pre.post(base7(physician('설치전', 'A'), 'gc_start'));
  Object.keys(R).forEach(k => ok('response carries backend v9: ' + k + ' (ok=' + R[k].ok + (R[k].error ? ', ' + R[k].error : '') + ')',
    R[k].backend === BACKEND, JSON.stringify(R[k]).slice(0, 200)));
  ok('results are still ok:true / errors ok:false', R.gc_start.ok && R.gc_judgment.ok && R.gc_progress.ok && R.gc_finish.ok && R.view.ok &&
    ['bad request (unknown action)', 'bad session id', 'unknown study', 'malformed JSON', 'payload too large', 'busy (POST)', 'busy (view)',
      'before setup (no spreadsheet)', 'view: bad request'].every(k => R[k].ok === false));
  eq('gc_start result keeps seq_index (and no audit_pattern for an audit_check Part)', JSON.stringify(Object.keys(R.gc_start).sort()),
    JSON.stringify(['backend', 'ok', 'seq_index']));

  // --- redeploy over a v8 project: (a) paste + setup, (b) paste without setup (the first request adds the columns) ---
  if (CODE_V8) {
    ['setup', 'no setup'].forEach(mode => {
      const e8 = makeEnv({ code: CODE_V8, active: 'v6' });
      const V6 = setJson('v6');
      const ph6 = physician('기존' + mode, 'A', { set: 'v6' });
      const b6 = (action, extra) => Object.assign(base7(ph6, action, extra), { app_version: '2026-12-05.gc-v6.1', data_version: V6.data_version,
        instrument_version: 'v6', kind: 'main', choices: undefined });
      const r0 = e8.post(b6('gc_start', { device: DEVICE }));
      ph6.seq = r0.seq_index; ph6.order = V6.parts.find(p => p.id === 'A').sequences[r0.seq_index];
      const m6 = V6.units[ph6.order[0]].items[0];
      e8.post(b6('gc_judgment', { judgment: { item_id: m6.id, unit: m6.unit, unit_order: 1, item_order: 1, patient: m6.patient, combo: m6.combo,
        question: m6.question, element: m6.element, audit_mark: m6.audit_mark, rater_verdict: m6.rater_verdict, ai_final: m6.final,
        rater_agree: true, audit_agree: true, audit_kind: kindOf(m6), phys_verdict: m6.rater_verdict, agree: m6.rater_verdict === m6.final,
        answered_at: iso(3000), item_ms: 1000, n_audits: 1, kind: 'main', stratum: m6.stratum, stratum_N: m6.stratum_N, stratum_n: m6.stratum_n } }));
      const old = { S: read(e8.SS, 'GC_Sessions'), J: read(e8.SS, 'GC_Judgments'), P: read(e8.SS, 'GC_Pilot') };
      const e9 = makeEnv({ from: e8, setup: mode === 'setup', active: 'v7' });
      if (mode === 'no setup') {   // first request after the paste: an audit_check session of set v7
        const ph7 = physician('붙여넣기직후', 'B');
        const rs = start7(e9, ph7);
        choose(ph7, ph7.order[0], 2);
        const r1 = judge(e9, ph7, comboItems(ph7.order[0], 2)[0], { agree: true, at: iso(4000) }, 1);
        ok('redeploy without setup: v7 requests succeed (backend v9)', rs.ok && r1.ok && r1.backend === BACKEND, JSON.stringify(r1));
        ok('redeploy without setup: GC_Choices created by the first request, 1 row',
          !!e9.SS.getSheetByName('GC_Choices') && objs(e9.SS, 'GC_Choices').length === 1);
      }
      const S = read(e9.SS, 'GC_Sessions'), J = read(e9.SS, 'GC_Judgments');
      eq('redeploy (' + mode + '): GC_Sessions header = v8 header + new columns at the right end', JSON.stringify(S[0]),
        JSON.stringify(old.S[0].concat(NEW_SESS)));
      eq('redeploy (' + mode + '): GC_Judgments header = v8 header + new columns at the right end', JSON.stringify(J[0]),
        JSON.stringify(old.J[0].concat(NEW_JUDG)));
      ok('redeploy (' + mode + '): the v8 rows are unchanged, their new cells blank',
        old.S.slice(1).every((r, i) => JSON.stringify(S[i + 1].slice(0, r.length)) === JSON.stringify(r) && S[i + 1].slice(r.length).every(v => v === '')) &&
        old.J.slice(1).every((r, i) => JSON.stringify(J[i + 1].slice(0, r.length)) === JSON.stringify(r) && J[i + 1].slice(r.length).every(v => v === '')));
      eq('redeploy (' + mode + '): GC_Pilot untouched', JSON.stringify(read(e9.SS, 'GC_Pilot')), JSON.stringify(old.P));
      if (mode === 'setup') {
        eq('redeploy (setup): GC_Choices created with the contract header', JSON.stringify(read(e9.SS, 'GC_Choices')[0]), JSON.stringify(H_CHOICES));
        eq('redeploy (setup): still one trigger', e9.triggers.length, 1);
        const hs = ['GC_Sessions', 'GC_Judgments', 'GC_Pilot', 'GC_Choices', 'GC_Raw', 'Visits'].map(n => JSON.stringify(read(e9.SS, n)[0]));
        e9.ctx.setup();
        ok('redeploy (setup): setup again changes nothing', ['GC_Sessions', 'GC_Judgments', 'GC_Pilot', 'GC_Choices', 'GC_Raw', 'Visits']
          .map(n => JSON.stringify(read(e9.SS, n)[0])).join() === hs.join() && e9.triggers.length === 1);
        // a v6 main judgment after the redeploy: Kind main (tracks set), VerdictSource blank, BackendVersion v9
        const m7 = V6.units[ph6.order[0]].items[1];
        e9.post(b6('gc_judgment', { judgment: { item_id: m7.id, unit: m7.unit, unit_order: 1, item_order: 2, patient: m7.patient, combo: m7.combo,
          question: m7.question, element: m7.element, audit_mark: m7.audit_mark, rater_verdict: m7.rater_verdict, ai_final: m7.final,
          rater_agree: true, audit_agree: true, audit_kind: kindOf(m7), phys_verdict: m7.rater_verdict, agree: m7.rater_verdict === m7.final,
          answered_at: iso(5000), item_ms: 1000, n_audits: 1, kind: 'main' } }));
        const jr = objs(e9.SS, 'GC_Judgments').find(x => x.ItemId === m7.id) || {};
        ok('after the redeploy: a v6 main judgment → Kind main, VerdictSource blank, BackendVersion v9, ClientMismatch blank',
          jr.Kind === 'main' && jr.VerdictSource === '' && jr.BackendVersion === BACKEND && jr.ClientMismatch === '', JSON.stringify(jr).slice(0, 300));
        const sr = objs(e9.SS, 'GC_Sessions').find(x => x.SessionId === ph6.sid) || {};
        ok('after the redeploy: the v6 session keeps Kind main, Choices / ChoicesN / RestartOf blank',
          sr.Kind === 'main' && sr.Choices === '' && sr.ChoicesN === '' && sr.RestartOf === '', JSON.stringify(sr).slice(0, 300));
      }
    });
  }
})();

// =====================================================================
// 2) audit_check storage: GC_Judgments (every path), GC_Choices, GC_Sessions
// =====================================================================
(function storage() {
  const env = makeEnv();
  const C = env.ctx;
  // ---- direct check of the derivation function against the oracle (all kinds × answers × both Rater verdicts) ----
  {
    const bad = [];
    ['major', 'minor', 'ok'].forEach(k => ['met', 'deducted'].forEach(vr => {
      const m = { rater_verdict: vr, final: k === 'major' ? NEG(vr) : vr, audit_mark: k, audit_corrected: k === 'major' ? NEG(vr) : null };
      [{ agree: true }].concat(PATHS[k].map(code => ({ agree: false, code }))).forEach(a => {
        const got = C.gcAcDerive_(k, a.agree, a.code || '', vr, m.final);
        const w = a.code === 'other' ? { v: '', src: 'explicit' } : expectV(m, a);
        if (got.v !== w.v || got.source !== w.src) bad.push(k + '/' + vr + '/' + (a.code || 'agree') + ': ' + JSON.stringify(got));
      });
      ['bogus', ''].forEach(code => { const g = C.gcAcDerive_(k, false, code, vr, m.final); if (g.v !== '' || g.source !== '') bad.push(k + ' ' + code + ' ' + JSON.stringify(g)); });
    }));
    // V_r = not_applicable (never in this data): needs_change / missed_verdict → the physician picks (explicit), others as the table
    const na = [['minor', 'needs_change', '', 'explicit'], ['ok', 'missed_verdict', '', 'explicit'], ['minor', 'no_problem', 'not_applicable', 'reason'],
      ['ok', 'missed_basis', 'not_applicable', 'reason'], ['minor', 'wrong_reason', 'not_applicable', 'reason']];
    na.forEach(([k, code, v, s]) => { const g = C.gcAcDerive_(k, false, code, 'not_applicable', 'not_applicable'); if (g.v !== v || g.source !== s) bad.push('NA ' + k + '/' + code + ' ' + JSON.stringify(g)); });
    const g0 = C.gcAcDerive_('major', null, '', 'met', 'deducted');
    if (g0.v !== '' || g0.source !== '') bad.push('no answer ' + JSON.stringify(g0));
    eq('gcAcDerive_ = SPEC §2.4 table for every kind × answer × Rater verdict (+ not_applicable Rater, no answer, unknown code)', bad.join(' | '), '');
  }

  // ---- session A (Part A) and B (Part B): every reason path, one answer each ----
  const A = physician('확인가', 'A'), B = physician('확인나', 'B');
  const rA = start7(env, A), rB = start7(env, B);
  ok('gc_start (audit_check): ok, seq_index 0–3', rA.ok && rB.ok && [rA.seq_index, rB.seq_index].every(s => s >= 0 && s < 4), JSON.stringify([rA, rB]));
  const sOf = ph => objs(env.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid) || {};
  rowCheck('GC_Sessions after gc_start: Kind audit_check, Status started, ItemsTotal blank (no choice yet), Choices "", ChoicesN 0, RestartOf blank',
    sOf(A), { Kind: 'audit_check', Status: 'started', ItemsTotal: '', Choices: '', ChoicesN: 0, RestartOf: '', SetId: 'v7', Part: 'A',
      SequenceIndex: A.seq, BackendVersion: BACKEND, InstrumentVersion: INSTR7, ItemsDone: 0, RaterAgreeN: 0, AuditAgreeN: 0 });
  eq('InstrumentVersion: the v7 instrument text is stored whole (' + INSTR7.length + ' characters; backend v9 keeps up to 300)', sOf(A).InstrumentVersion, INSTR7);
  // choices: Part A — claude C2 (✗1 ✓2), gpt C1 (✗1 △1 ✓2), glm C3 (✗5 △1 ✓2), deepseek C3 (✗5 △1 ✓2) = 23 judgments
  const pickA = { P051_claude: 2, P051_gpt: 1, P051_glm: 3, P051_deepseek: 3 };
  const pickB = { P011_claude: 1, P011_gpt: 1, P011_glm: 2, P011_deepseek: 2 };
  A.order.forEach((u, i) => { if (i < 2) choose(A, u, pickA[u], { at: iso(60000 * (i + 1)), ms: 30000 + 7000 * i, opened: i === 0 ? [3, 1, 3, 12, 'x'] : [], changes: i }); });
  env.post(base7(A, 'gc_progress', { progress: { furthest_unit: 2, furthest_item: 3, last_activity_at: iso(130000) } }));
  rowCheck('gc_progress with 2 choices → GC_Sessions Choices / ChoicesN / ItemsTotal (sum of the chosen combinations), progress fields',
    sOf(A), { Choices: choicesText(A), ChoicesN: 2, ItemsTotal: itemsTotal(A), FurthestUnit: 2, FurthestItem: 3, Status: 'started', Kind: 'audit_check' });
  A.order.forEach((u, i) => { if (i >= 2) choose(A, u, pickA[u], { at: iso(60000 * (i + 1)), ms: 30000 + 7000 * i }); });
  B.order.forEach((u, i) => choose(B, u, pickB[u], { at: iso(60000 * (i + 1)), ms: 50000 - 5000 * i, opened: [1, 2, 3], changes: 2 }));
  const ITEMS_A = sessionItems(A), ITEMS_B = sessionItems(B);
  eq('plan: Part A choices = 23 judgments, Part B = 25', ITEMS_A.length + '/' + ITEMS_B.length, '23/25');
  // answers: cycle through every path per kind (agree first), 기타 with each of the three verdicts
  const cyc = { major: 0, minor: 0, ok: 0 };
  const explicitOf = n => VERDICTS[n % 3];
  const plan = [];
  [[A, ITEMS_A], [B, ITEMS_B]].forEach(([ph, items]) => items.forEach((m, i) => {
    const k = kindOf(m), opts = [null].concat(PATHS[k]), n = cyc[k]++, code = opts[n % opts.length];
    const a = code === null ? { agree: true } : { agree: false, code };
    if (code === 'other') a.explicit = explicitOf(Math.floor(n / opts.length) + (k === 'ok' ? 1 : 0)), a.other = '기타 ' + k + ' ' + n;
    Object.assign(a, { at: iso(200000 + plan.length * 1000), ms: 20000 + 1000 * (i % 9), active: 15000 + 500 * (i % 7), ttfd: 4000 + 300 * (i % 5), src: i % 4 === 0 });
    plan.push({ ph, m, a, order: i + 1 });
  }));
  const covered = new Set(plan.map(p => kindOf(p.m) + ':' + (p.a.agree ? 'agree' : p.a.code + (p.a.code === 'other' ? '=' + p.a.explicit : ''))));
  const need = ['major', 'minor', 'ok'].reduce((s, k) => s.concat(['agree'].concat(PATHS[k].filter(c => c !== 'other')).map(c => k + ':' + c)), []);
  eq('plan covers every (kind, answer) path of the table', need.filter(x => !covered.has(x)).join(','), '');
  ok('plan covers 기타 with an explicit verdict for every kind, and every verdict at least once',
    ['major', 'minor', 'ok'].every(k => [...covered].some(x => x.startsWith(k + ':other='))) &&
    VERDICTS.every(v => [...covered].some(x => x.endsWith('=' + v))), [...covered].join(' '));
  const responses = plan.map(p => judge(env, p.ph, p.m, p.a, p.order));
  ok('every audit_check judgment answered ok with backend v9', responses.every(r => r.ok && r.backend === BACKEND), JSON.stringify(responses.find(r => !r.ok)));
  let J = objs(env.SS, 'GC_Judgments');
  eq('GC_Judgments: one row per session × judgment (48), GC_Pilot empty', J.length + '/' + objs(env.SS, 'GC_Pilot').length, '48/0');
  plan.forEach(p => {
    const r = J.find(x => x.SessionId === p.ph.sid && x.ItemId === p.m.id);
    const w = wantRow(C, p.ph, p.m, p.a, p.order);
    rowCheck('audit_check row ' + kindOf(p.m) + ' ' + (p.a.agree ? '동의' : '비동의 ' + p.a.code + (p.a.code === 'other' ? ' → ' + p.a.explicit : '')) +
      ' (' + p.m.cell + ', ' + p.m.id + ')', r, w);
  });
  // session rows: counts from GC_Judgments, Choices, ItemsTotal
  [[A, 'A'], [B, 'B']].forEach(([ph, lab]) => {
    const P = plan.filter(p => p.ph === ph), e = P.map(p => expectV(p.m, p.a));
    rowCheck('GC_Sessions ' + lab + ' after the judgments: Status in_progress, ItemsDone = ItemsTotal = ' + P.length + ', Choices, counts', sOf(ph), {
      Status: 'in_progress', Kind: 'audit_check', ItemsTotal: P.length, ItemsDone: P.length, ChoicesN: 4, Choices: choicesText(ph),
      AgreeN: e.filter((x, i) => x.v === P[i].m.final).length, DisagreeN: e.filter((x, i) => x.v !== P[i].m.final).length,
      AuditAgreeN: P.filter(p => p.a.agree).length, AuditDisagreeN: P.filter(p => !p.a.agree).length, RaterAgreeN: 0, RaterDisagreeN: 0,
      Audit2AgreeN: '', Audit2DisagreeN: '', AuditPattern: '', RestartOf: '', SetId: 'v7', BackendVersion: BACKEND, Order: ph.order.join(' > ')
    });
  });

  // ---- GC_Choices rows ----
  const CH = () => objs(env.SS, 'GC_Choices');
  eq('GC_Choices: one row per session × answer (8)', CH().length, 8);
  [A, B].forEach(ph => ph.choices.forEach(c => {
    const m = V7.units[c.unit];
    const opened = [...new Set((c.details_opened || []).filter(x => Number.isInteger(x) && x >= 1 && x <= 9))].sort((x, y) => x - y).join(';');
    rowCheck('GC_Choices ' + ph.part + ' ' + c.unit + ' = C' + c.combo, CH().find(x => x.SessionId === ph.sid && x.UnitKey === c.unit), {
      IsTest: false, EvaluatorName: ph.name, EvaluatorId: ph.evId, Part: ph.part, SequenceIndex: ph.seq, SessionOrdinal: 1,
      UnitOrder: ph.order.indexOf(c.unit) + 1, PatientId: m.patient, Model: m.model, ChosenCombo: c.combo, CdssFirst: c.combo === 1,
      ChosenAt: c.chosen_at, ChoiceSec: sec(c.choice_ms), DetailsOpened: opened, PickChanges: c.changes,
      ItemsInCombo: comboItems(c.unit, c.combo).length, AppVersion: APP7, DataVersion: V7.data_version, BackendVersion: BACKEND, UiLang: 'ko', SetId: 'v7'
    });
  }));
  eq('GC_Choices: DetailsOpened = valid combination numbers, unique, ascending (sent [3,1,3,12,"x"])',
    (CH().find(x => x.SessionId === A.sid && x.UnitKey === A.order[0]) || {}).DetailsOpened, '1;3');
  ok('GC_Choices: EvaluatorCode = the session\'s pseudonym code', CH().every(x => x.EvaluatorCode === sOf(x.SessionId === A.sid ? A : B).EvaluatorCode && /^G\d{3}$/.test(x.EvaluatorCode)));

  // ---- identical re-send: no rewrite; stale (older chosen_at): ignored; newer: rewritten ----
  const sh = env.SS.getSheetByName('GC_Choices');
  const updOf = unit => { const v = read(env.SS, 'GC_Choices'); const ci = v[0].indexOf('ServerUpdatedAt'), ui = v[0].indexOf('UnitKey'), si = v[0].indexOf('SessionId');
    const r = v.find(x => x[si] === A.sid && x[ui] === unit); return r && r[ci] instanceof Date ? r[ci].getTime() : null; };
  const u0 = A.order[0], t0 = updOf(u0);
  const cells0 = JSON.stringify(sh.cells);
  env.post(base7(A, 'gc_progress', { progress: { furthest_unit: 4, furthest_item: 23, last_activity_at: iso(300000) } }));
  ok('GC_Choices: the same choices re-sent → no row rewritten (ServerUpdatedAt unchanged)', updOf(u0) === t0 && JSON.stringify(sh.cells) === cells0);
  const keep = A.choices[0];
  A.choices[0] = Object.assign({}, keep, { combo: 3, chosen_at: iso(30000) });   // older than the stored choice
  env.post(base7(A, 'gc_progress', { progress: { furthest_unit: 4 } }));
  eq('GC_Choices: an older choice (earlier chosen_at) is ignored', (CH().find(x => x.SessionId === A.sid && x.UnitKey === u0) || {}).ChosenCombo, keep.combo);
  A.choices[0] = keep;
  // ---- invalid choices are not written (Part, unit, combination, shape) ----
  const X = physician('잘못된선택', 'A');
  start7(env, X);
  X.choices = [null, 'P051_claude', { combo: 1 }, { unit: 'P011_claude', combo: 1, chosen_at: iso(1) }, { unit: X.order[0], combo: 4, chosen_at: iso(2) },
    { unit: X.order[0], combo: 0, chosen_at: iso(3) }, { unit: X.order[0], combo: 1.5, chosen_at: iso(4) }, { unit: X.order[0], combo: 'x', chosen_at: iso(5) },
    { unit: X.order[0], combo: null, chosen_at: iso(6) }, { unit: 'RC/P051_claude', combo: 1, chosen_at: iso(7) },
    { unit: X.order[1], combo: '2', chosen_at: iso(8), choice_ms: 1234 }, { unit: X.order[1], combo: 3, chosen_at: iso(9) },
    { unit: X.order[2], combo: 1, chosen_at: iso(10), unit_order: null }];
  env.post(base7(X, 'gc_progress', { progress: { furthest_unit: 3 } }));
  const xr = CH().filter(x => x.SessionId === X.sid);
  eq('GC_Choices: only valid choices of the session Part are written, the first per answer wins (combo "2" accepted as 2)',
    xr.map(x => x.UnitKey + '=C' + x.ChosenCombo + '@' + x.UnitOrder).sort().join(' '),
    [X.order[1] + '=C2@2', X.order[2] + '=C1@3'].sort().join(' '));
  rowCheck('GC_Sessions of that session: Choices / ChoicesN / ItemsTotal from the valid choices only', sOf(X),
    { ChoicesN: 2, Choices: '2:' + X.order[1] + '=C2 > 3:' + X.order[2] + '=C1',
      ItemsTotal: comboItems(X.order[1], 2).length + comboItems(X.order[2], 1).length });
  const raw = objs(env.SS, 'GC_Raw').filter(x => x.SessionId === X.sid && x.Action === 'gc_progress');
  ok('GC_Raw keeps the whole request (invalid choices included) for audit', raw.length === 1 && /P011_claude/.test(raw[0].Payload) && /RC\/P051_claude/.test(raw[0].Payload));
  // more than 16 entries: only the first 16 are read
  const Y = physician('많은선택', 'A');
  start7(env, Y);
  Y.choices = Array.from({ length: 16 }, () => ({ unit: 'P011_gpt', combo: 1, chosen_at: iso(1) })).concat([{ unit: Y.order[0], combo: 1, chosen_at: iso(2) }]);
  env.post(base7(Y, 'gc_progress', { progress: {} }));
  eq('GC_Choices: at most 16 entries of p.choices are read (the 17th is ignored)', CH().filter(x => x.SessionId === Y.sid).length, 0);
  // later choice (newer chosen_at) for an answer → row rewritten, session totals follow
  Y.choices = [{ unit: Y.order[0], unit_order: 1, combo: 1, chosen_at: iso(100), choice_ms: 1000 }];
  env.post(base7(Y, 'gc_progress', { progress: {} }));
  Y.choices = [{ unit: Y.order[0], unit_order: 1, combo: 3, chosen_at: iso(200), choice_ms: 2000 }];
  env.post(base7(Y, 'gc_progress', { progress: {} }));
  rowCheck('GC_Choices: a newer choice for the same answer replaces the row (upsert SessionId + UnitKey)',
    CH().find(x => x.SessionId === Y.sid && x.UnitKey === Y.order[0]), { ChosenCombo: 3, CdssFirst: false, ChosenAt: iso(200), ChoiceSec: 2 });
  rowCheck('… and GC_Sessions.Choices / ItemsTotal follow it', sOf(Y), { Choices: '1:' + Y.order[0] + '=C3', ChoicesN: 1, ItemsTotal: comboItems(Y.order[0], 3).length });
  eq('GC_Choices: one row for that answer', CH().filter(x => x.SessionId === Y.sid).length, 1);

  // ---- edits and stale re-sends of a judgment ----
  const p0 = plan.find(p => p.ph === A && kindOf(p.m) === 'major' && p.a.agree);
  const edit = { agree: false, code: 'wrong_correction', at: iso(900000), ms: 99000 };
  judge(env, A, p0.m, edit, p0.order);
  rowCheck('edit (later answered_at) replaces the row: ✗ 동의 → 비동의 wrong_correction', objs(env.SS, 'GC_Judgments').find(x => x.SessionId === A.sid && x.ItemId === p0.m.id),
    wantRow(C, A, p0.m, edit, p0.order));
  judge(env, A, p0.m, p0.a, p0.order);   // the original answer arrives late (older answered_at)
  rowCheck('stale re-send (older answered_at) does not overwrite', objs(env.SS, 'GC_Judgments').find(x => x.SessionId === A.sid && x.ItemId === p0.m.id),
    { AuditAgree: false, AuditReasonCodes: 'wrong_correction', PhysVerdict: p0.m.rater_verdict, VerdictSource: 'reason' });
  judge(env, A, p0.m, p0.a = Object.assign({}, p0.a, { at: iso(950000) }), p0.order);   // back to 동의 (newest)

  // ---- finish: all judgments re-sent (same answers) → timing merge only; status completed ----
  const finJ = plan.filter(p => p.ph === A).map(p => acJ(A, p.m, p.a, p.order, p === plan.find(q => q.ph === A) ? { item_ms: (p.a.ms || 30000) + 50000 } : {}));
  const beforeFin = objs(env.SS, 'GC_Judgments').filter(x => x.SessionId === A.sid);
  const rf = env.post(base7(A, 'gc_finish', { judgments: finJ, session: { started_at: iso(0), finished_at: iso(999000), total_active_ms: 1500000,
    total_wall_ms: 1800000, resumes: 1, send_failures: 0, ui_lang_start: 'ko', ui_langs: ['ko'], ui_lang_switches: 0 },
    end_items: { info_sufficient: { value: '대체로 충분', code: 3 }, hitl_acceptable: { value: '예', code: 1 } }, overall_comment: '좋음' }));
  ok('gc_finish ok', rf.ok && rf.backend === BACKEND, JSON.stringify(rf));
  const afterFin = objs(env.SS, 'GC_Judgments').filter(x => x.SessionId === A.sid);
  const first = plan.find(q => q.ph === A);
  ok('gc_finish: unchanged answers keep their rows (ServerUpdatedAt kept); ItemSec takes the larger finish value',
    afterFin.every(x => { const b = beforeFin.find(y => y.ItemId === x.ItemId); return b && b.ServerUpdatedAt.getTime() === x.ServerUpdatedAt.getTime(); }) &&
    (afterFin.find(x => x.ItemId === first.m.id) || {}).ItemSec === sec((first.a.ms || 30000) + 50000));
  rowCheck('GC_Sessions A after gc_finish: completed, ItemsDone 23 = ItemsTotal, times, end items', sOf(A), {
    Status: 'completed', ItemsDone: 23, ItemsTotal: 23, ChoicesN: 4, TotalActiveMin: 25, TotalWallMin: 30, OverallComment: '좋음',
    End_info_sufficient: '대체로 충분', End_info_sufficient_code: 3, Kind: 'audit_check' });

  // ---- inconsistent site values: the site's verdict is kept, the server's table check goes to ClientMismatch ----
  const M = physician('불일치', 'A');
  start7(env, M);
  const pickM = { P051_claude: 3, P051_gpt: 2, P051_glm: 1, P051_deepseek: 2 };
  M.order.forEach(u => choose(M, u, pickM[u]));
  const its = sessionItems(M), maj = its.filter(m => kindOf(m) === 'major'), mnr = its.filter(m => kindOf(m) === 'minor'), oks = its.filter(m => kindOf(m) === 'ok');
  let t = 0;
  const at = () => iso(400000 + 1000 * (++t));
  const cases = [
    ['phys_verdict / verdict_source missing → server derives from the table', maj[0], { agree: false, code: 'wrong_correction' }, { phys_verdict: undefined, verdict_source: undefined },
      { PhysVerdict: maj[0].rater_verdict, VerdictSource: 'reason', mm: ['phys_verdict 없음 — 서버가 표로 정함 ' + maj[0].rater_verdict] }],
    ['site verdict ≠ table → site value kept, noted', maj[1], { agree: false, code: 'wrong_correction' }, { phys_verdict: maj[1].final, agree: true },
      { PhysVerdict: maj[1].final, VerdictSource: 'reason', mm: ['phys_verdict(사이트) ' + maj[1].final + ' ≠ 표 ' + maj[1].rater_verdict] }],
    ['two reason codes (single-select question) → noted, site verdict kept', mnr[0], { agree: false, code: 'no_problem' },
      { audit_reasons: ['no_problem', 'needs_change'] }, { PhysVerdict: mnr[0].rater_verdict, AuditReasonCodes: 'no_problem;needs_change',
        VerdictSource: 'reason', mm: ['이유 code 2개 (하나만 고르는 문항): no_problem,needs_change'] }],
    ['unknown reason code only → codes blank, noted', oks[0], { agree: false, code: 'missed_basis' }, { audit_reasons: ['bogus'] },
      { PhysVerdict: oks[0].rater_verdict, AuditReasonCodes: '', AuditReasons: '', VerdictSource: 'reason', mm: ['모르는 이유 code bogus'] }],
    ['기타 without a verdict → PhysVerdict blank (not counted), noted', oks[1], { agree: false, code: 'other', explicit: 'met' },
      { phys_verdict: '', verdict_source: 'explicit' }, { PhysVerdict: '', VerdictSource: '', AuditReasonCodes: 'other', mm: ['직접 고르는 판정(기타)인데 phys_verdict 없음'] }],
    ['verdict_source contradicts the table → site value kept, noted', maj[2], { agree: true }, { verdict_source: 'reason' },
      { PhysVerdict: maj[2].final, VerdictSource: 'reason', mm: ['verdict_source(사이트) reason ≠ agree'] }],
    ['unknown verdict_source → the table\'s source, noted', mnr[1], { agree: true }, { verdict_source: 'xyz' },
      { PhysVerdict: mnr[1].rater_verdict, VerdictSource: 'agree', mm: ['모르는 verdict_source xyz'] }],
    ['audit_kind / kind / ai_final of the site differ from the set → set values stored, noted', maj[3], { agree: true },
      { audit_kind: 'ok', kind: 'main', ai_final: maj[3].rater_verdict, agree: false },
      { AuditKind: 'major', Kind: 'audit_check', AIFinal: maj[3].final, mm: ['ai_final ' + maj[3].rater_verdict + ' ≠ ' + maj[3].final, 'agree(사이트) false',
        'audit_kind(사이트) ok ≠ major', 'kind(사이트) main ≠ audit_check'] }],
    ['audit_agree missing → AuditAgree blank, site verdict kept, noted', oks[2], { agree: true }, { audit_agree: undefined },
      { AuditAgree: '', PhysVerdict: oks[2].rater_verdict, VerdictSource: 'agree', mm: ['audit_agree 없음'] }],
    ['비동의 without a reason → noted, site verdict kept', mnr[2], { agree: false, code: 'needs_change' }, { audit_reasons: [] },
      { AuditAgree: false, AuditReasonCodes: '', PhysVerdict: NEG(mnr[2].rater_verdict), mm: ['비동의인데 이유 없음'] }]
  ];
  cases.forEach(([name, m, a, over, want]) => {
    if (!m) { ok('mismatch case available: ' + name, false); return; }
    a.at = at();
    const r = judge(env, M, m, a, its.indexOf(m) + 1, over);
    const row = objs(env.SS, 'GC_Judgments').find(x => x.SessionId === M.sid && x.ItemId === m.id);
    const mm = want.mm; delete want.mm;
    rowCheck('mismatch: ' + name, row, want);
    ok('mismatch: ' + name + ' — ClientMismatch = ' + mm.join('; '), r.ok && row && row.ClientMismatch === mm.join('; '), row && row.ClientMismatch);
  });
  rowCheck('session of the mismatch cases: ItemsDone counts rows with a verdict only (기타 without a verdict excluded)', sOf(M),
    { ItemsDone: cases.length - 1, ItemsTotal: its.length });

  // ---- restart: entry.restart_of → GC_Sessions.RestartOf (and the first session keeps a blank RestartOf) ----
  const R2 = physician(A.name, 'A', { evId: A.evId, restartOf: A.sid, dev: A.dev });
  start7(env, R2);
  rowCheck('restart: the new session stores RestartOf = the old session id, same EvaluatorCode', sOf(R2),
    { RestartOf: A.sid, EvaluatorCode: sOf(A).EvaluatorCode, EvaluatorId: A.evId, Kind: 'audit_check', ChoicesN: 0, ItemsTotal: '' });
  eq('restart: the old session keeps RestartOf blank', sOf(A).RestartOf, '');

  // ---- a gc_start that already carries choices (sent late from the device) ----
  // server-assigned order: the choice rows get the SequenceIndex the server assigns in that same request
  const L = physician('늦은시작', 'A');
  L.order = PART7.A.sequences[0].slice();
  choose(L, L.order[0], 2, { at: iso(11000) }); choose(L, L.order[1], 1, { at: iso(12000) });
  L.order = null;   // the site's payload before the server's answer: no order, sequence_index null, seq_source server
  const rl = env.post(base7(L, 'gc_start', { device: DEVICE }));
  rowCheck('gc_start with choices (server order): GC_Sessions Choices / ChoicesN / ItemsTotal, SequenceIndex = the assigned one', sOf(L),
    { ChoicesN: 2, SequenceIndex: rl.seq_index, Status: 'started', Kind: 'audit_check',
      ItemsTotal: comboItems(L.choices[0].unit, 2).length + comboItems(L.choices[1].unit, 1).length });
  ok('gc_start with choices (server order): every GC_Choices row has that SequenceIndex',
    CH().filter(x => x.SessionId === L.sid).length === 2 && CH().filter(x => x.SessionId === L.sid).every(x => x.SequenceIndex === rl.seq_index),
    JSON.stringify(CH().filter(x => x.SessionId === L.sid).map(x => x.SequenceIndex)));
  // local order (the device's fallback order): stored as sent
  const L2 = physician('늦은시작2', 'B', { seq: 2 });
  L2.order = PART7.B.sequences[2].slice();
  choose(L2, L2.order[0], 3, { at: iso(13000) });
  const rl2 = env.post(base7(L2, 'gc_start', { device: DEVICE, seq_source: 'local' }));
  ok('gc_start with choices (local order): seq_index 2 kept, GC_Choices SequenceIndex 2 / UnitOrder 1',
    rl2.ok && rl2.seq_index === 2 && sOf(L2).SequenceIndex === 2 &&
    CH().filter(x => x.SessionId === L2.sid).map(x => x.SequenceIndex + '/' + x.UnitOrder + '/C' + x.ChosenCombo).join(',') === '2/1/C3',
    JSON.stringify([rl2, CH().filter(x => x.SessionId === L2.sid)]));

  // ---- test session: stored with IsTest TRUE everywhere ----
  const Tt = physician('시험', 'B', { test: true });
  start7(env, Tt);
  choose(Tt, Tt.order[0], 1);
  judge(env, Tt, comboItems(Tt.order[0], 1)[0], { agree: true, at: iso(5) }, 1);
  ok('test session: GC_Sessions / GC_Choices / GC_Judgments rows IsTest TRUE, code GT…', sOf(Tt).IsTest === true && /^GT\d{3}$/.test(sOf(Tt).EvaluatorCode) &&
    CH().filter(x => x.SessionId === Tt.sid).every(x => x.IsTest === true) && objs(env.SS, 'GC_Judgments').filter(x => x.SessionId === Tt.sid).every(x => x.IsTest === true));

  // ---- the server cannot read the session's set (unknown set id): the site's kind / values are stored, noted ----
  const U = physician('세트없음', 'A', { set: 'v99' });
  const ru = start7(env, U);
  choose(U, U.order[0], 2);
  const mu = comboItems(U.order[0], 2)[0];
  const rj = judge(env, U, mu, { agree: true, at: iso(7) }, 1);
  const ju = objs(env.SS, 'GC_Judgments').find(x => x.SessionId === U.sid) || {};
  ok('unknown set: requests still ok', ru.ok && rj.ok);
  rowCheck('unknown set: the judgment is stored as audit_check from the payload (site values), the missing set noted', ju, {
    Kind: 'audit_check', AuditKind: kindOf(mu), PhysVerdict: kindOf(mu) === 'major' ? mu.final : mu.rater_verdict, VerdictSource: 'agree',
    Stratum: mu.stratum, StratumN: mu.stratum_N, StratumSampled: mu.stratum_n, AIFinal: mu.final, SetId: 'v99' });
  ok('unknown set: ClientMismatch names the set that could not be read', /^세트 v99 자료를 읽지 못함/.test(String(ju.ClientMismatch)), ju.ClientMismatch);
  rowCheck('unknown set: GC_Sessions Kind from the payload, choice stored, ItemsTotal blank (count unknown)', sOf(U),
    { Kind: 'audit_check', ChoicesN: 1, Choices: '1:' + U.order[0] + '=C2', ItemsTotal: '' });
  rowCheck('unknown set: GC_Choices row without ItemsInCombo', CH().find(x => x.SessionId === U.sid), { ChosenCombo: 2, ItemsInCombo: '', SetId: 'v99' });
})();

// =====================================================================
// 3) v1 / v3 / v5 / v6 payloads: identical to backend v8 (rows + summary sheets)
// =====================================================================
(function sameAsV8() {
  if (!CODE_V8) { ok('backend v8 source available for the v8 comparison', false, 'git show ' + V8_REV + ' failed'); return; }
  let n = 0;
  const did = () => { const h = crypto.createHash('sha1').update('t2d-gc-v9-test-' + (++n)).digest('hex');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32); };
  const SETS = { v1: setJson('v1'), v3: setJson('v3'), v5: setJson('v5'), v6: setJson('v6') };
  const pick = (set, part, k) => SETS[set].parts.find(p => p.id === part);
  // the same scenario (deterministic ids and times) against one backend → env
  function run(code) {
    n = 0;
    const e = makeEnv({ code, active: 'v6' });
    const phs = [];
    const mk = (name, set, part, extra) => { const ph = Object.assign({ name, set, part, sid: did(), evId: did(), visit: did(), ordinal: 1, linked: null,
      test: false, seq: null, order: null, pat: null }, extra || {}); phs.push(ph); return ph; };
    const basePl = (ph, action, extra) => Object.assign({
      action, msg_id: did(), client_time: iso(1), study_id: 'T2D-GC-2026', app_version: 'old-site', data_version: SETS[ph.set].data_version,
      instrument_version: 'old', session_id: ph.sid, is_test: ph.test, evaluator: { name: ph.name, role: 'endo', eligible: true,
        fields: { board_years: '5–9년', setting: '종합병원', ai_freq: '주 3–6회' }, codes: { board_years: 2, setting: 2, ai_freq: 4 } },
      evaluator_id: ph.evId, device_id: 'dev-' + ph.name, visit_id: ph.visit, session_ordinal: ph.ordinal, linked_session_id: ph.linked,
      part: ph.part, sequence_index: ph.seq, seq_source: ph.seqSource || 'server', order: ph.order, n_sequences: pick(ph.set, ph.part).sequences.length,
      entry: { src: 'qr', site: '', wave: ph.wave || 'main', part_preselected: false, in_app: '', referrer_origin: '' },
      consent: { version: 'c1', at: iso(0), inherited: false }, incentive: '', ui_lang: 'ko', set_id: ph.set
    }, ph.kind ? { kind: ph.kind } : {}, ph.pat !== null && ph.pat !== undefined ? { audit_pattern: ph.pat, audit_pattern_source: 'server' } : {}, extra || {});
    const startP = (ph, two) => {
      const r = e.post(basePl(ph, 'gc_start', Object.assign({ device: DEVICE }, two ? { audit_patterns: 2 } : {})));
      ph.seq = r.seq_index; ph.pat = r.audit_pattern !== undefined ? r.audit_pattern : null;
      ph.order = pick(ph.set, ph.part).sequences[r.seq_index].slice();
    };
    const items = ph => ph.order.reduce((a, k) => a.concat(SETS[ph.set].units[k].items), []);
    const jOf = (ph, m, k, mode) => {
      const v = k % 3 === 1 ? (NEG(m.final || m.r1_verdict) || 'met') : (m.final || m.r1_verdict);
      const j = { item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1, patient: m.patient, combo: m.combo,
        question: m.question, element: m.element, audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict,
        audit_corrected: m.audit_corrected, ai_final: m.final, agree: v === m.final, phys_verdict: v, comment: k === 2 ? '의견 ' + k : '',
        answered_at: iso(100000 + k * 60000), item_ms: 30000 + k * 1000, active_ms: 25000, ttfd_ms: 9000, changes: k % 2,
        opened: { criterion: true, full_answer: k % 2 === 0, basis: false, patient: false } };
      if (mode === 'one') return j;
      const rAgree = v === m.rater_verdict;
      Object.assign(j, { rater_agree: rAgree, rater_reasons: rAgree ? [] : ['missed', 'other'], rater_reasons_ko: [], rater_other: rAgree ? '' : '기타 이유',
        audit_agree: k % 2 === 0, audit_kind: kindOf(m), audit_reasons: k % 2 === 0 ? [] : ['other'], audit_reasons_ko: [],
        audit_other: k % 2 === 0 ? '' : '감사 기타', pre_audit_rater_agree: rAgree, pre_audit_phys_verdict: v, consistency_note: '',
        reveal_ms: 12000, audit_ttfd_ms: 3000, n_audits: 1 });
      if (mode === 'two2') {
        const k2 = kindOf({ audit_mark: m.audit2_mark, audit_corrected: m.audit2_corrected, rater_verdict: m.rater_verdict });
        const af = Number(m.audit_first);
        Object.assign(j, { n_audits: 2, audit2_mark: m.audit2_mark, audit2_category: m.audit2_category || '', audit2_corrected: m.audit2_corrected,
          ai_final2: m.final2, audit2_agree: k % 3 !== 2, audit2_kind: k2, audit2_reasons: k % 3 !== 2 ? [] : ['other'], audit2_reasons_ko: [],
          audit2_other: k % 3 !== 2 ? '' : '감사2 기타', agree2: v === m.final2, consistency_note2: '',
          audit_order: (af === 1 || af === 2) ? (((ph.pat === 1 ? 3 - af : af) === 1) ? '1-2' : '2-1') : '1-2', audit_pattern: ph.pat,
          pre_audit2_rater_agree: rAgree, pre_audit2_phys_verdict: v, pre_audit2_audit_agree: null, pre_audit_audit2_agree: k % 2 === 0,
          reveal2_ms: 15000, audit2_ttfd_ms: 5000, opened: Object.assign(j.opened, { source: k % 2 === 1 }) });
      }
      if (m.stratum) Object.assign(j, { stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n });
      if (mode === 'main') Object.assign(j, { kind: 'main', base_id: m.base_id });
      return j;
    };
    const pilotJ = (ph, m, k) => {
      const idx = (m.left === 2 ? 1 : 0) ^ (ph.pat === 1 ? 1 : 0), w = ph.kind === 'rater_compare' ? 'r' : 'a';
      const idA = w + (idx + 1), pref = k % 3 === 0 ? 'same' : k % 3 === 1 ? idA : (w + (idx === 0 ? 2 : 1));
      const j = { item_id: m.id, base_id: m.base_id, kind: ph.kind, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1,
        patient: m.patient, combo: m.combo, question: m.question, element: m.element, target_key: m.target_key, audit_pattern: ph.pat,
        answered_at: iso(200000 + k * 60000), item_ms: 40000, active_ms: 30000, ttfd_ms: 9000, changes: 0, visits: 1,
        ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: { criterion: true, full_answer: false, basis: false, patient: false, source: true, refs: 1 },
        left_identity: idA, pref_position: pref === 'same' ? 'same' : pref === idA ? 'A' : 'B', pref,
        pref_reasons: pref === 'same' ? ['minor_diff'] : ['other'], pref_reasons_ko: [], pref_other: pref === 'same' ? '' : '더 나음', pref_ttfd_ms: 5000 };
      if (ph.kind === 'rater_compare') {
        const pv = k % 2 ? m.r2_verdict : m.r1_verdict;
        return Object.assign(j, { r1_verdict: m.r1_verdict, r2_verdict: m.r2_verdict, phys_verdict: pv, r1_correct: pv === m.r1_verdict, r2_correct: pv === m.r2_verdict });
      }
      const pv = m.rater_verdict;
      return Object.assign(j, { audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected,
        ai_final: m.final, rater_agree: true, rater_reasons: [], audit_agree: k % 2 === 0, audit_kind: kindOf(m), audit_reasons: k % 2 === 0 ? [] : ['other'],
        audit_other: k % 2 === 0 ? '' : 'a1 이유', agree: pv === m.final, phys_verdict: pv, n_audits: 2, audit2_mark: m.audit2_mark,
        audit2_category: m.audit2_category || '', audit2_corrected: m.audit2_corrected, ai_final2: m.final2, audit2_agree: true,
        audit2_kind: kindOf({ audit_mark: m.audit2_mark, audit_corrected: m.audit2_corrected, rater_verdict: m.rater_verdict }), audit2_reasons: [],
        audit_order: idA === 'a1' ? '1-2' : '2-1', reveal_ms: 15000, audit_ttfd_ms: 4000, audit2_ttfd_ms: 6000, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n });
    };
    const flow = (ph, mode, nJ) => {
      startP(ph, mode === 'two2' || mode === 'pilot');
      const its = items(ph).slice(0, nJ);
      const js = its.map((m, k) => (mode === 'pilot' ? pilotJ(ph, m, k) : jOf(ph, m, k, mode)));
      js.forEach(j => e.post(basePl(ph, 'gc_judgment', { judgment: j })));
      e.post(basePl(ph, 'gc_progress', { progress: { furthest_unit: 1, furthest_item: nJ, last_activity_at: iso(500000) } }));
      if (ph.finish !== false) e.post(basePl(ph, 'gc_finish', { judgments: js, session: { started_at: iso(0), finished_at: iso(900000), total_active_ms: 600000,
        total_wall_ms: 900000, resumes: 0, send_failures: 0 }, end_items: { info_sufficient: { value: '충분', code: 4 } }, overall_comment: '' }));
    };
    // two physicians per set so the adjudication has more than one vote; a test session and a pilot-wave session too
    ['가', '나'].forEach((s, i) => {
      flow(mk('일번' + s, 'v1', i ? 'B' : 'A'), 'one', 4);
      flow(mk('삼번' + s, 'v3', 'A'), 'two', 5);
      flow(mk('오번' + s, 'v5', i ? 'B' : 'A', { finish: i === 0 }), 'two2', 5);
      flow(mk('육번' + s, 'v6', 'A', { kind: 'main' }), 'main', 6);
      flow(mk('육비교' + s, 'v6', 'RC', { kind: 'rater_compare' }), 'pilot', 5);
      flow(mk('육감사' + s, 'v6', 'AC', { kind: 'audit_compare' }), 'pilot', 4);
    });
    flow(mk('시험', 'v6', 'B', { kind: 'main', test: true, seq: 1, seqSource: 'local' }), 'main', 3);   // test sessions draw a random order unless the device sends one
    flow(mk('예비', 'v1', 'A', { wave: 'pilot' }), 'one', 2);
    e.post({ action: 'view', study_id: 'T2D-GC-2026', visit_id: did(), device_id: 'dv', form_factor: 'mobile', entry: { src: 'qr' }, is_test: false,
      app_version: 'old-site', ui_lang: 'ko', set_id: 'v6' });
    e.ctx.buildGcSummary(false);
    return e;
  }
  const e8 = run(CODE_V8), e9 = run(CODE);
  const IGN = new Set(['FirstSeenAt', 'ServerUpdatedAt', 'ReceivedAt', 'ElapsedMs', 'BackendVersion']);
  const NEW_COLS = { GC_Sessions: NEW_SESS, GC_Judgments: NEW_JUDG };
  ['Visits', 'GC_Sessions', 'GC_Judgments', 'GC_Pilot', 'GC_Raw'].forEach(name => {
    const a = read(e8.SS, name) || [], b = read(e9.SS, name) || [];
    const extra = NEW_COLS[name] || [];
    // fresh spreadsheets: the dynamic Eval_* / End_* columns come after the fixed ones, so compare by column name
    eq(name + ': v9 columns = v8 columns + ' + (extra.join(', ') || 'nothing') + ' (by name)', JSON.stringify(b[0].slice().sort()),
      JSON.stringify((a[0] || []).concat(extra).sort()));
    ok(name + ': the fixed v8 columns keep their order, the new ones follow them', JSON.stringify(b[0].filter(h => !/^(Eval|End)_/.test(h))) ===
      JSON.stringify(a[0].filter(h => !/^(Eval|End)_/.test(h)).concat(extra)));
    const diffs = [];
    if (a.length !== b.length) diffs.push('rows ' + a.length + ' vs ' + b.length);
    a.slice(1).forEach((r, i) => {
      const s2 = b[i + 1] || [];
      a[0].forEach((h, c) => {
        if (IGN.has(h)) return;
        const x = r[c], y = s2[b[0].indexOf(h)];
        const sameV = (x instanceof Date && y instanceof Date) ? x.getTime() === y.getTime() : x === y;
        if (!sameV) diffs.push('row ' + (i + 2) + ' ' + h + ': ' + JSON.stringify(x) + ' vs ' + JSON.stringify(y));
      });
      const bv = a[0].indexOf('BackendVersion');
      if (bv >= 0 && !(r[bv] === BACKEND_V8 && s2[b[0].indexOf('BackendVersion')] === BACKEND)) diffs.push('row ' + (i + 2) + ' BackendVersion');
    });
    eq(name + ': every row identical to backend v8 (apart from timestamps and BackendVersion) — ' + (a.length - 1) + ' rows', diffs.slice(0, 5).join(' | '), '');
  });
  // new columns on old-set rows: blank, except GC_Judgments.Kind = main on v6 main rows (tracks set)
  const J9 = objs(e9.SS, 'GC_Judgments'), S9 = objs(e9.SS, 'GC_Sessions');
  ok('GC_Judgments.Kind: main on v6 main rows, blank on v1 / v3 / v5 rows; VerdictSource blank everywhere',
    J9.every(x => x.VerdictSource === '' && x.Kind === (x.SetId === 'v6' ? 'main' : '')) && J9.some(x => x.Kind === 'main') && J9.some(x => x.Kind === ''),
    JSON.stringify(J9.map(x => x.SetId + ':' + x.Kind)));
  ok('GC_Sessions.Choices / ChoicesN / RestartOf blank on every old-set session', S9.every(x => x.Choices === '' && x.ChoicesN === '' && x.RestartOf === ''));
  eq('GC_Choices: no rows from old-set payloads', objs(e9.SS, 'GC_Choices').length, 0);
  // summary sheets: identical (timestamps, the backend string and the [1] column renamed in v9.2 — 「참여율 (대체 제외 시작 ÷ 방문
  //   기기)」, the same value while no session is replaced — masked)
  const mask = v => (v instanceof Date ? 'D' : typeof v === 'string' ? v.replace(/\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+Z?)?/g, 'T')
    .split(BACKEND).join('BV').split(BACKEND_V8).join('BV').split('참여율 (대체 제외 시작 ÷ 방문 기기)').join('참여율 (시작 ÷ 방문 기기)') : v);
  ['GC_Summary', 'GC_Adjudication', 'GC_Concordance', 'GC_PilotSummary'].forEach(name => {
    const a = (read(e8.SS, name) || []).map(r => r.map(mask)), b = (read(e9.SS, name) || []).map(r => r.map(mask));
    const diffs = [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) diffs.push('row ' + (i + 1) + ': ' + JSON.stringify(a[i]).slice(0, 120) + ' vs ' + JSON.stringify(b[i]).slice(0, 120));
    ok(name + ': identical to backend v8 (' + a.length + ' rows)', a.length > 1 && diffs.length === 0, diffs.slice(0, 3).join(' | '));
  });
  ok('GC_Summary of the old sets: no [7-x] block', !(read(e9.SS, 'GC_Summary') || []).some(r => /^\[7-/.test(String(r[0]))));
  // codebook: every v8 row is still there; only the documented descriptions changed; the added rows are the v9 ones
  const cb = SS => (read(SS, 'GC_Codebook') || []).slice(1).map(r => r.map(mask));
  const c8 = cb(e8.SS), c9 = cb(e9.SS);
  const key = r => r[0] + '.' + r[1];
  const k9 = new Map(c9.map(r => [key(r), r]));
  const CHANGED = new Set(['GC_Sessions.ItemsTotal', 'GC_Sessions.Kind', 'GC_Judgments.Stratum', 'GC_Judgments.SampleWeight', 'GC_Raw.MsgId',
    'GC_Judgments.OpenedCriterion', 'GC_Judgments.OpenedSource',   // v9.3: the v7.1 toggles 「감점 기준」 / 「인용 출처」 (GC_Judgments only)
    // v9.4: the session counts of an audit_check session follow the current combination per answer (wording only)
    'GC_Sessions.ItemsDone', 'GC_Sessions.AgreeN', 'GC_Sessions.DisagreeN', 'GC_Sessions.RaterAgreeN', 'GC_Sessions.RaterDisagreeN',
    'GC_Sessions.AuditAgreeN', 'GC_Sessions.AuditDisagreeN']);
  const lost = c8.filter(r => !k9.has(key(r))).map(key);
  const changed = c8.filter(r => k9.has(key(r)) && JSON.stringify(k9.get(key(r))) !== JSON.stringify(r)).map(key);
  eq('GC_Codebook: no v8 row lost', lost.join(','), '');
  eq('GC_Codebook: changed v8 rows = ItemsTotal, Kind, Stratum, SampleWeight (v7 wording added), GC_Raw.MsgId (v9.2 dedupe), GC_Judgments OpenedCriterion / OpenedSource (v9.3: v7.1 toggles; GC_Pilot unchanged), GC_Sessions counts (v9.4: current combination)', changed.filter(k => !CHANGED.has(k)).join(','), '');
  const k8 = new Set(c8.map(key));
  const added = c9.filter(r => !k8.has(key(r))).map(key);
  const ADDED = NEW_SESS.map(c => 'GC_Sessions.' + c).concat(NEW_JUDG.map(c => 'GC_Judgments.' + c), H_CHOICES.map(c => 'GC_Choices.' + c),
    ['[7-1]', '[7-2]', '[7-3]', '[7-4]', '[7-5]', '[7-6]'].map(c => 'GC_Summary.' + c));
  eq('GC_Codebook: added rows = the new columns, the GC_Choices sheet and the [7-x] tables', added.slice().sort().join(','), ADDED.slice().sort().join(','));
})();

// =====================================================================
// 4) Summary [7-1]–[7-5] (hand-computed from the plan) + codebook
// =====================================================================
(function summary() {
  const env = makeEnv();   // active v7 (makeEnv default)
  const C = env.ctx;
  const study = [];   // { ph, m, a } in posting order
  const choiceRows = [];   // { ph, c } every stored choice
  let tick = 0;
  const T = () => iso(1000000 + 1000 * (++tick));
  // answers: deterministic mix per physician (index p) and judgment (index k)
  const answer = (p, k, m) => {
    const kind = kindOf(m), opts = [null, null].concat(PATHS[kind]);
    const code = opts[(k * 3 + p * 5) % opts.length];
    const a = code === null ? { agree: true } : { agree: false, code };
    if (code === 'other') { a.explicit = VERDICTS[(k + p) % 3]; a.other = '기타 ' + p + '-' + k; }
    return Object.assign(a, { at: T(), ms: 10000 + 1000 * ((k * 7 + p * 3) % 23), active: 8000 + 1000 * ((k * 5 + p) % 11), ttfd: 3000 + 500 * (k % 5) });
  };
  const session = (ph, p, picks, o) => {
    o = o || {};
    start7(env, ph);
    ph.order.forEach((u, i) => { if (picks[u]) choose(ph, u, picks[u], { at: T(), ms: 20000 + 9000 * ((i + p) % 5), opened: i % 2 ? [1] : [], changes: (i + p) % 3 }); });
    ph.choices.forEach(c => choiceRows.push({ ph, c }));
    const its = sessionItems(ph).slice(0, o.limit || 999);
    its.forEach((m, k) => { const a = answer(p, k, m); study.push({ ph, m, a }); judge(env, ph, m, a, k + 1); });
    if (o.finish) env.post(base7(ph, 'gc_finish', { judgments: [], session: { started_at: iso(0), finished_at: T(), total_active_ms: o.active, total_wall_ms: o.wall } }));
  };
  // P1's dropped session has another profile, corrected on the restart start screen (P1b = the default profile)
  const P1 = physician('가검증', 'A', { fields: { board_years: '5년 미만', setting: '병원·의원', ai_freq: '거의 매일' }, codes: { board_years: 1, setting: 3, ai_freq: 5 } }),
    P2 = physician('나검증', 'A'), P3 = physician('다검증', 'A', { test: true }),
    P4 = physician('라검증', 'B'), P5 = physician('마검증', 'A', { wave: 'pilot' });
  session(P1, 1, { P051_claude: 1 }, { limit: 2 });                                                   // interrupted, then restarted
  const P1b = physician(P1.name, 'A', { evId: P1.evId, dev: P1.dev, restartOf: P1.sid });
  session(P1b, 1, { P051_claude: 2, P051_gpt: 1, P051_glm: 3, P051_deepseek: 3 }, { finish: true, active: 1800000, wall: 2400000 });
  session(P2, 2, { P051_claude: 1, P051_gpt: 2, P051_glm: 2, P051_deepseek: 1 }, { finish: true, active: 1500000, wall: 1500000 });
  session(P3, 3, { P051_claude: 3, P051_gpt: 3 }, { finish: true, active: 60000, wall: 60000 });       // test session: excluded
  session(P4, 4, { P011_claude: 1, P011_gpt: 3, P011_glm: 2, P011_deepseek: 2 }, { finish: true, active: 2100000, wall: 2700000 });
  session(P5, 5, { P051_gpt: 3, P051_glm: 1 }, { finish: true, active: 900000, wall: 900000 });         // pilot wave: excluded
  // a late duplicate of P2's first answer with an older answered_at (ignored as the latest) is posted as a stale re-send
  const sOf = ph => objs(env.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid) || {};
  rowCheck('summary world: P1\'s restarted session stores RestartOf', sOf(P1b), { RestartOf: P1.sid, Status: 'completed', ItemsTotal: itemsTotal(P1b) });
  C.buildGcSummary(false);
  const S = read(env.SS, 'GC_Summary') || [];
  ok('GC_Summary built', S.length > 10);

  // ---- expected values from the plan ----
  const real = x => !x.ph.test && x.ph.wave !== 'pilot';
  const ident = ph => ph.name;   // one physician = one name = one pseudonym code
  // latest choice per physician × answer (chosen_at), all valid rows
  const chAll = choiceRows.filter(real);
  const chBy = {};
  chAll.forEach(x => { const k = ident(x.ph) + '|' + x.c.unit; if (!chBy[k] || Date.parse(x.c.chosen_at) > Date.parse(chBy[k].c.chosen_at)) chBy[k] = x; });
  const CH = Object.values(chBy);
  // latest answer per physician × judgment (answered_at)
  const vBy = {};
  study.filter(real).forEach(x => { const k = ident(x.ph) + '|' + x.m.id; if (!vBy[k] || Date.parse(x.a.at) > Date.parse(vBy[k].a.at)) vBy[k] = x; });
  const VOTES_ALL = Object.values(vBy).map(x => Object.assign({}, x, { e: expectV(x.m, x.a), w: x.m.stratum_N / x.m.stratum_n }));
  // [7-2]–[7-5]: only the judgments of the combination the physician chose last for that answer (the [7-1] choice); P1 answered 2
  // judgments of P051_claude C1, restarted and chose C2, so those 2 are left out (GC_Adjudication keeps them)
  const VOTES = VOTES_ALL.filter(x => { const c = chBy[ident(x.ph) + '|' + x.m.unit]; return !c || c.c.combo === x.m.combo; });
  const SUPERSEDED = VOTES_ALL.filter(x => !VOTES.includes(x));
  ok('summary world: the 2 judgments of P1\'s dropped combination (P051_claude C1) are superseded by the restart (C2)',
    SUPERSEDED.length === 2 && SUPERSEDED.every(x => x.ph === P1 && x.m.unit === 'P051_claude' && x.m.combo === 1), JSON.stringify(SUPERSEDED.map(x => x.m.id)));
  const MODELS = ['claude', 'gpt', 'glm', 'deepseek'];
  const nEv = arr => new Set(arr.map(x => ident(x.ph))).size;
  const pct = (x, n) => (n ? r3(x / n) : '');
  const ci = (x, n) => (n ? wilson(x, n).map(r3) : ['', '']);
  const wr = (arr, f) => { let sw = 0, sx = 0; arr.forEach(x => { sw += x.w; if (f(x)) sx += x.w; }); return sw ? r3(sx / sw) : ''; };
  const ws = arr => (arr.length ? r2(arr.reduce((s, x) => s + x.w, 0)) : '');

  // [1]: the session dropped by the restart is neither 진행 중 nor in the 완료율 denominator; it has its own column (finding: restart ≠ drop-out)
  const b1 = sec7(S, '[1] 참여 흐름', '[2]');
  const h1 = b1[1] || [], r1 = (b1.slice(2).find(r => r[0] === '전체')) || [];
  const repCol = h1.indexOf('처음부터 다시 하기로 대체된 세션');
  ok('[1] has the column 처음부터 다시 하기로 대체된 세션 (right end) when a session was restarted', repCol === h1.filter(x => x !== '').length - 1 && repCol > 0, JSON.stringify(h1));
  ok('[1] 전체: 5 sessions started (P1, P1b, P2, P4, pilot-wave P5), 진행 중 0, 완료 4, 완료율 1 (4 ÷ 4 not replaced), 대체된 세션 1',
    r1[3] === 5 && r1[5] === 0 && r1[6] === 4 && r1[8] === 1 && r1[repCol] === 1, JSON.stringify(r1));
  ok('[1] note explains the replaced sessions', b1.some(r => /처음부터 다시 하기로 대체된 세션 = 다른 세션의 RestartOf/.test(String(r[0]))));
  // [2]: the profile is the restarted session's (corrected on the restart start screen), not the dropped session's
  const b2 = sec7(S, '[2] 검증자 특성', '[3]');
  const by2 = b2.filter(r => r[1] !== '' && r[1] !== undefined).map(r => [r[1], r[2]]);
  const nPhys = (b2.find(r => String(r[0]).startsWith('분과전문의 취득 후 경력')) || [])[4];
  ok('[2] profile from the restarted session: board_years 10–19년 for every physician, no 5년 미만 / 병원·의원 / 거의 매일',
    nPhys >= 3 && by2.some(x => x[0] === '10–19년' && x[1] === nPhys) && !by2.some(x => ['5년 미만', '병원·의원', '거의 매일'].includes(x[0])), JSON.stringify(b2.slice(0, 14)));
  // [4] / [4-2] / [4-3]: v7 audit-check judgments are reported in [7-2]–[7-4] only (a different instrument and sample)
  const b4 = sec7(S, '[4] AI 판정과 전문의 판정의 일치', '[4-3]');
  const r4 = b4.find(r => r[0] === '전체') || [], r42 = b4.filter(r => r[0] === '전체')[1] || [];
  ok('[4] 전체 n 0 and [4-2] 전체 0 judgments: only v7 audit-check answers exist in this world', r4[2] === 0 && r42[1] === 0, JSON.stringify([r4, r42]));
  ok('[4] note: AI 감사 확인 judgments are not pooled into [4] · [4-2]–[4-7] · [4-12] (sample differs; [7-2]–[7-6])', b4.some(r => /^※ AI 감사 확인 Part\(세트 v7~\)의 판정은 \[4\] · \[4-2\]–\[4-7\] · \[4-12\] 에 넣지 않습니다 — 표본\(고른 조합의 이의 · ✓ 판정\)이 달라 \[7-2\]–\[7-6\] 에서 따로 봅니다\.$/.test(String(r[0]))),
    JSON.stringify(b4.filter(r => /^※/.test(String(r[0])))));
  ok('[4] note no longer describes the v7.0 instrument (AI 감사 의견 먼저 · 질문 하나)', !S.some(r => /AI 감사 의견 먼저|질문 하나\)/.test(String(r[0]))));
  const b43 = sec7(S, '[4-3]', '[4-4]');
  ok('[4-3] no v7 judgment counted (판정 n 0 on every row)', blockRows(b43).filter(r => typeof r[3] === 'number').every(r => r[3] === 0), JSON.stringify(b43.slice(0, 6)));

  // [0]
  ok('[0] counts the v7 judgments of all three combinations (118)', S.some(r => /AI 감사 확인 Part \(세트 v7~\) 검증 대상 판정 수/.test(String(r[0])) && r[1] === 118));

  // [7-1]
  const b71 = sec7(S, '[7-1]', '[7-2]');
  const rows71 = blockRows(b71);
  ok('[7-1] present with its header', b71.length > 3 && String(b71[1][0]) === 'Part' && b71[1].indexOf('조합 1 (CDSS 첫 제시) 비율') > 0, JSON.stringify(b71[1]));
  const want71 = [];
  const row71 = (label, unit, model, arr, all) => {
    const n = arr.length, r = [label, unit, model, n];
    [1, 2, 3].forEach(k => { const x = arr.filter(c => c.c.combo === k).length; r.push(x, pct(x, n)); });
    const one = arr.filter(c => c.c.combo === 1).length, secs = arr.map(c => sec(c.c.choice_ms));
    return r.concat([pct(one, n)], ci(one, n), [all.length, secs.length ? Math.round(median(secs) * 10) / 10 : '']);
  };
  [['A', PART7.A.sequences[0]], ['B', PART7.B.sequences[0]]].forEach(([part, units]) => {
    const inP = x => x.ph.part === part;
    units.forEach(u => want71.push(row71('Part ' + part, u, V7.units[u].model, CH.filter(x => inP(x) && x.c.unit === u), chAll.filter(x => inP(x) && x.c.unit === u))));
    want71.push(row71('Part ' + part, '(Part 전체)', '', CH.filter(inP), chAll.filter(inP)));
  });
  MODELS.forEach(md => { const f = x => V7.units[x.c.unit].model === md; want71.push(row71('전체', '(모델별)', md, CH.filter(f), chAll.filter(f))); });
  want71.push(row71('전체', '', '', CH, chAll));
  eq('[7-1] number of rows (2 Parts × (4 answers + total) + 4 models + overall)', rows71.length, want71.length);
  want71.forEach((w, i) => ok('[7-1] ' + w.slice(0, 3).join(' / ') + ': ' + JSON.stringify(w.slice(3)), !!rows71[i] && vals(rows71[i], w), JSON.stringify(rows71[i])));
  const claudeA = want71.find(w => w[1] === 'P051_claude');
  ok('[7-1] spot check: P051_claude n 2 (P1 restarted → C2, P2 C1), 3 choice rows, test / pilot sessions excluded',
    claudeA[3] === 2 && claudeA[4] === 1 && claudeA[6] === 1 && claudeA[13] === 3, JSON.stringify(claudeA));

  // [7-2]
  const b72 = sec7(S, '[7-2] AI', '[7-3]');
  const rows72 = blockRows(b72);
  const CELL_KO = Object.fromEntries(C.GC_AC_CELLS.map(x => [x[0], x[1]]));
  const objCats = [['major', CELL_KO.major, ['major']], ['minor-content', CELL_KO['minor-content'], ['minor-content']],
    ['minor-quote', CELL_KO['minor-quote'], ['minor-quote']], ['obj', '이의 전체 (✗ + △)', ['major', 'minor-content', 'minor-quote']]];
  const mg = MODELS.map(md => [md, x => x.m.model === md]).concat([['전체', () => true]]);
  const want72 = [];
  objCats.forEach(([, label, cells]) => mg.forEach(([g, f]) => {
    const arr = VOTES.filter(x => cells.includes(x.m.cell) && f(x)), a = arr.filter(x => x.a.agree).length;
    want72.push([label, g, arr.length, nEv(arr), a, pct(a, arr.length)].concat(ci(a, arr.length), [wr(arr, x => x.a.agree), ws(arr)]));
  }));
  eq('[7-2] rows: 4 categories × (4 models + 전체)', rows72.length, want72.length);
  want72.forEach((w, i) => ok('[7-2] ' + w[0] + ' / ' + w[1] + ': ' + JSON.stringify(w.slice(2)), !!rows72[i] && vals(rows72[i], w), JSON.stringify(rows72[i])));
  const objAll = want72.find(w => w[0] === '이의 전체 (✗ + △)' && w[1] === '전체');
  ok('[7-2] objections overall: n > 20, some agree and some disagree, weighted ≠ raw where weights differ', objAll[2] > 20 && objAll[4] > 0 && objAll[4] < objAll[2], JSON.stringify(objAll));
  ok('[7-2] note: the superseded combination\'s judgments are left out, with their count (2 judgments, 1 physician)',
    b72.some(r => /이번 집계에서 뺀 판정 2건 \(전문의 1명/.test(String(r[0]))), JSON.stringify(b72.filter(r => /^※/.test(String(r[0]))).map(r => String(r[0]).slice(0, 80))));
  // reasons
  const bR = sec7(S, '[7-2] (이어서)', '[7-3]');
  const rowsR = blockRows(bR);
  const wantR = [];
  objCats.slice(0, 3).forEach(([cat, label, cells]) => {
    const dis = VOTES.filter(x => cells.includes(x.m.cell) && !x.a.agree);
    C.GC_REASONS.audit[cat === 'major' ? 'major' : 'minor'].forEach(([code, lab]) => {
      const hit = dis.filter(x => x.a.code === code);
      wantR.push([label, lab, code, hit.length, pct(hit.length, dis.length), dis.length].concat(MODELS.map(md => hit.filter(x => x.m.model === md).length)));
    });
  });
  eq('[7-2] reasons rows: ✗ 6 reasons + △ content 4 + △ quote 4', rowsR.length, wantR.length);
  wantR.forEach((w, i) => ok('[7-2] reason ' + w[0].slice(0, 8) + ' / ' + w[2] + ': ' + JSON.stringify(w.slice(3)), !!rowsR[i] && vals(rowsR[i], w), JSON.stringify(rowsR[i])));

  // [7-3]
  const b73 = sec7(S, '[7-3]', '[7-4]');
  const rows73 = blockRows(b73);
  const okCats = [['✓ 전체', ['met-ok', 'notmet-ok']], [CELL_KO['met-ok'], ['met-ok']], [CELL_KO['notmet-ok'], ['notmet-ok']]];
  const want73 = [];
  const has = code => x => !x.a.agree && x.a.code === code;
  okCats.forEach(([label, cells]) => mg.forEach(([g, f]) => {
    const arr = VOTES.filter(x => cells.includes(x.m.cell) && f(x)), n = arr.length, a = arr.filter(x => x.a.agree).length;
    const mv = arr.filter(has('missed_verdict')).length, mb = arr.filter(has('missed_basis')).length, ot = arr.filter(has('other')).length;
    want73.push([label, g, n, nEv(arr), a, pct(a, n)].concat(ci(a, n), [mv, pct(mv, n)], ci(mv, n),
      [mb, pct(mb, n), ot, pct(ot, n), wr(arr, x => x.a.agree), wr(arr, has('missed_verdict')), wr(arr, has('missed_basis'))]));
  }));
  eq('[7-3] rows: 3 categories × (4 models + 전체)', rows73.length, want73.length);
  want73.forEach((w, i) => ok('[7-3] ' + w[0].slice(0, 12) + ' / ' + w[1] + ': ' + JSON.stringify(w.slice(2)), !!rows73[i] && vals(rows73[i], w), JSON.stringify(rows73[i])));
  ok('[7-3] the plan has ✓ judgments with missed_verdict and missed_basis', VOTES.some(has('missed_verdict')) && VOTES.some(has('missed_basis')));

  // [7-4]
  const b74 = sec7(S, '[7-4]', '[7-5]');
  const rows74 = blockRows(b74);
  const vRow = (label, arr) => {
    const n = arr.length, f = arr.filter(x => x.e.v === x.m.final).length, r = arr.filter(x => x.e.v === x.m.rater_verdict).length;
    const cnt = v => arr.filter(x => x.e.v === v).length, src = s => arr.filter(x => x.e.src === s).length;
    return [label, n, nEv(arr), f, pct(f, n)].concat(ci(f, n), [wr(arr, x => x.e.v === x.m.final), r, pct(r, n), wr(arr, x => x.e.v === x.m.rater_verdict),
      cnt('met'), cnt('deducted'), cnt('not_applicable'), src('agree'), src('reason'), src('explicit')]);
  };
  const want74 = C.GC_AC_CELLS.filter(C78).map(([c, label]) => vRow(label, VOTES.filter(x => x.m.cell === c)))
    .concat([vRow('이의 전체 (✗ + △)', VOTES.filter(x => ['major', 'minor-content', 'minor-quote'].includes(x.m.cell))),
      vRow('✓ 전체', VOTES.filter(x => ['met-ok', 'notmet-ok'].includes(x.m.cell))), vRow('전체', VOTES)])
    .concat(MODELS.map(md => vRow('모델 ' + md, VOTES.filter(x => x.m.model === md))));
  eq('[7-4] rows: 5 cells + objections + ✓ + overall + 4 models', rows74.length, want74.length);
  want74.forEach((w, i) => ok('[7-4] ' + w[0].slice(0, 14) + ': ' + JSON.stringify(w.slice(1)), !!rows74[i] && vals(rows74[i], w), JSON.stringify(rows74[i])));
  ok('[7-4] every verdict source occurs (agree / reason / explicit)', ['agree', 'reason', 'explicit'].every(s => VOTES.some(x => x.e.src === s)));

  // [7-5]
  const b75 = sec7(S, '[7-5]', null);
  const rows75 = blockRows(b75);
  const desc = (label, target, v) => (v.length ? [label, target, v.length, Math.round(median(v) * 10) / 10, Math.round(C.sm_q_(v, 0.25) * 10) / 10,
    Math.round(C.sm_q_(v, 0.75) * 10) / 10, Math.round(Math.min(...v) * 10) / 10, Math.round(Math.max(...v) * 10) / 10] : [label, target, 0]);
  const groups = C.GC_AC_CELLS.filter(C78).map(([c, label]) => [label, VOTES.filter(x => x.m.cell === c)])
    .concat([['이의 전체 (✗ + △)', VOTES.filter(x => ['major', 'minor-content', 'minor-quote'].includes(x.m.cell))],
      ['✓ 전체', VOTES.filter(x => ['met-ok', 'notmet-ok'].includes(x.m.cell))], ['전체', VOTES]]);
  const want75 = [];
  [['AI 감사 확인 판정 화면 표시 시간 (초, ItemSec)', a => a.ms], ['AI 감사 확인 판정 화면 active 시간 (초, ActiveSec)', a => a.active],
    ['AI 감사 확인 첫 결정까지 시간 (초, TTFDSec)', a => a.ttfd]].forEach(([label, f]) => groups.forEach(([g, arr]) => want75.push(desc(label, g, arr.map(x => sec(f(x.a)))))));
  // backend v9.3: AuditRevealSec (question 1 → the audit opens) — blank in the single-question rows of this world → n 0
  groups.forEach(([g]) => want75.push(desc('AI 감사 의견이 열릴 때까지 시간 (초, AuditRevealSec = 질문 1 에 답하기까지; 사이트 v7.1~)', g, [])));
  const csec = arr => arr.map(x => sec(x.c.choice_ms));
  want75.push(desc('조합 선택 화면 시간 (초, GC_Choices.ChoiceSec)', '전체', csec(CH)));
  ['A', 'B'].forEach(p => want75.push(desc('조합 선택 화면 시간 (초, GC_Choices.ChoiceSec)', 'Part ' + p, csec(CH.filter(x => x.ph.part === p)))));
  const done = [[P1b, 1800000, 2400000], [P2, 1500000, 1500000], [P4, 2100000, 2700000]];
  want75.push(desc('AI 감사 확인 세션 총 active 시간 (분)', '완료 세션', done.map(d => d[1] / 60000)));
  want75.push(desc('AI 감사 확인 세션 시작~제출 경과 시간 (분)', '완료 세션', done.map(d => d[2] / 60000)));
  want75.push(desc('AI 감사 확인 세션의 판정 수 (ItemsTotal = 고른 조합의 판정 수 합)', '완료 세션', done.map(d => itemsTotal(d[0]))));
  eq('[7-5] rows: 4 timing measures × 8 groups + choice time (overall, Part A, Part B) + 3 session rows', rows75.length, want75.length);
  want75.forEach((w, i) => ok('[7-5] ' + w[0].slice(0, 22) + ' / ' + w[1] + ': ' + JSON.stringify(w.slice(2)), !!rows75[i] && vals(rows75[i], w), JSON.stringify(rows75[i])));
  ok('[7-5] note: weighted estimates are conditional on the combinations the physicians chose',
    b75.some(r => /전문의가 고르지 않은 조합에는 일반화되지 않으며/.test(String(r[0]))));
  // [7-6]: only two-question rows (site v7.1) — this world has v7.0 single-question rows only → every row n 0
  const rows76s = blockRows(sec7(S, '[7-6]', '[8]'));
  ok('[7-6]: v7.0 single-question rows (no 질문 1) are left out — 40 rows (8 groups × 4 models + 전체), every n 0',
    rows76s.length === 40 && rows76s.every(r => r[2] === 0 && r[3] === 0 && r[4] === 0 && r[5] === ''), JSON.stringify(rows76s.slice(0, 2)));

  // existing tables still use the v7 rows sensibly: GC_Adjudication AuditAgreeN = 동의 votes; RaterAgreeN blank
  const ADJ = objs(env.SS, 'GC_Adjudication');
  const adjBad = ADJ.filter(x => V7.units[x.UnitKey]).filter(x => {
    const vs = VOTES_ALL.filter(v => v.m.id === x.ItemId);   // GC_Adjudication keeps the superseded combination's votes
    return x.RaterAgreeN !== '' || x.AuditAgreeN !== (vs.length ? vs.filter(v => v.a.agree).length : '') || Number(x.N) !== vs.length;
  });
  eq('GC_Adjudication (v7 items): N = votes, AuditAgreeN = 동의 votes (blank without votes), RaterAgreeN blank', adjBad.map(x => x.ItemId).slice(0, 5).join(','), '');
  eq('GC_Adjudication lists all 118 v7 judgments (unchosen combinations = 대기)', ADJ.filter(x => V7.units[x.UnitKey]).length, 118);

  // ---- codebook ----
  const CB = (read(env.SS, 'GC_Codebook') || []).slice(1);
  const cbRow = (sh, col) => CB.find(r => r[0] === sh && r[1] === col);
  const missing = H_CHOICES.map(c => ['GC_Choices', c]).concat(NEW_SESS.map(c => ['GC_Sessions', c]), NEW_JUDG.map(c => ['GC_Judgments', c]))
    .filter(([sh, c]) => { const r = cbRow(sh, c); return !r || !r[2] || /설명 없음/.test(r[2]) || r[4] !== 'Y'; });
  eq('GC_Codebook: every GC_Choices column and every new column described, InSheet Y', missing.map(x => x.join('.')).join(','), '');
  const vs = cbRow('GC_Judgments', 'VerdictSource') || [];
  ok('GC_Codebook: VerdictSource values agree / reason / explicit and the table described', /agree/.test(vs[3]) && /reason/.test(vs[3]) && /explicit/.test(vs[3]) &&
    /기타/.test(vs[2]) && /반대 판정/.test(vs[2]), JSON.stringify(vs));
  ok('GC_Codebook: Kind of GC_Judgments and GC_Sessions lists audit_check', /audit_check/.test((cbRow('GC_Judgments', 'Kind') || [])[3]) &&
    /audit_check/.test((cbRow('GC_Sessions', 'Kind') || [])[3]));
  ok('GC_Codebook: SampleWeight / [7-2] say the weighted estimates generalise only to the chosen combinations',
    /고르지 않은 조합에는 일반화되지 않음/.test((cbRow('GC_Judgments', 'SampleWeight') || [])[2]) && /고르지 않은 조합에는 일반화되지 않음/.test((cbRow('GC_Summary', '[7-2]') || [])[2]));
  eq('GC_Codebook: [7-1]–[7-6] rows present, InSheet Y', ['[7-1]', '[7-2]', '[7-3]', '[7-4]', '[7-5]', '[7-6]'].map(k => (cbRow('GC_Summary', k) || [])[4]).join(','), 'Y,Y,Y,Y,Y,Y');

  // ---- including tests: the test session's choices / answers are counted ----
  C.buildGcSummary(true);
  const St = read(env.SS, 'GC_Summary') || [];
  const claudeT = blockRows(sec7(St, '[7-1]', '[7-2]')).find(r => r[1] === 'P051_claude') || [];
  eq('[7-1] with tests included: P051_claude n 3 (the test session\'s C3 added)', claudeT[3], 3);

  // ---- active set not audit_check, no choices → no [7-x] block, codebook says not generated ----
  const e6 = makeEnv({ active: 'v6' });
  e6.ctx.buildGcSummary(false);
  ok('active v6, no choices: GC_Summary has no [7-x] block', !(read(e6.SS, 'GC_Summary') || []).some(r => /^\[7-/.test(String(r[0]))));
  ok('active v6: codebook [7-x] rows marked as not generated', (read(e6.SS, 'GC_Codebook') || []).filter(r => r[0] === 'GC_Summary' && /^\[7-/.test(String(r[1])))
    .every(r => /요약 실행 시 생성/.test(String(r[4]))));
  // active v7, empty sheets: the block exists with zero counts and no errors
  const e7 = makeEnv();
  let err = '';
  try { e7.ctx.buildGcSummary(false); } catch (e) { err = e.message; }
  const S7 = read(e7.SS, 'GC_Summary') || [];
  ok('active v7, no responses: summary builds, [7-1]–[7-6] present with n 0', !err && ['[7-1]', '[7-2]', '[7-3]', '[7-4]', '[7-5]', '[7-6]'].every(k => S7.some(r => String(r[0]).startsWith(k))) &&
    blockRows(sec7(S7, '[7-1]', '[7-2]')).every(r => r[3] === 0) && blockRows(sec7(S7, '[7-6]', '[8]')).every(r => r[2] === 0 && r[4] === 0), err);
})();

// =====================================================================
// 5) Backend v9.1: a RestartOf replaces only a session of the same physician (decision D5) · [0] device counts (EF10)
// =====================================================================
(function restartPhysicians() {
  const env = makeEnv();
  const C = env.ctx;
  let tick = 0;
  const T = () => iso(5000000 + 1000 * (++tick));
  // a session: models 1..n chose combination 1, `limit` judgments answered (agree), finished or not
  const run = (ph, o) => {
    o = o || {};
    start7(env, ph);
    ph.order.slice(0, o.models || 4).forEach(u => choose(ph, u, 1, { at: T() }));
    sessionItems(ph).slice(0, o.limit || 999).forEach((m, k) => judge(env, ph, m, { agree: true, at: T() }, k + 1));
    if (o.finish) env.post(base7(ph, 'gc_finish', { judgments: [], session: { started_at: iso(0), finished_at: T(), total_active_ms: 600000, total_wall_ms: 900000 } }));
  };
  // (b) physician 1 stops Part A (another profile); on the same device another physician presses 처음부터 다시 하기, types another name
  //     (new evaluator id) and finishes — the device's record still names physician 1's session (RestartOf, the raw link).
  //     Physician 1 later finishes Part B on the same device (their first session's profile is the one [2] reads)
  const P1a = physician('가나다', 'A', { fields: { board_years: '5년 미만', setting: '병원·의원', ai_freq: '거의 매일' }, codes: { board_years: 1, setting: 3, ai_freq: 5 } });
  run(P1a, { models: 1, limit: 2 });
  const Q = physician('다른의사', 'A', { dev: P1a.dev, restartOf: P1a.sid });
  run(Q, { finish: true });
  const P1b = physician('가나다', 'B', { evId: P1a.evId, dev: P1a.dev });
  run(P1b, { models: 2, finish: true });
  // (a) the same physician restarts a continuation (Part B after Part A): replaced, as in backend v9
  const R0 = physician('라마바', 'A');
  run(R0, { models: 2, finish: true });
  const R1 = physician('라마바', 'B', { evId: R0.evId, dev: R0.dev, ordinal: 2, linked: R0.sid });
  run(R1, { models: 1, limit: 2 });
  const R2 = physician('라마바', 'B', { evId: R0.evId, dev: R0.dev, ordinal: 2, linked: R0.sid, restartOf: R1.sid });
  run(R2, { models: 2, finish: true });
  // fallback without an EvaluatorId on one row: the same EvaluatorCode (same name) = replaced; another name = not replaced
  const S1 = physician('사아자', 'A', { evId: '' });
  run(S1, { models: 1, limit: 2 });
  const S2 = physician('사 아자', 'A', { dev: S1.dev, restartOf: S1.sid });   // spaces ignored by the pseudonym code
  run(S2, { models: 2, finish: true });
  const S3 = physician('차카타', 'B', { evId: '' });
  run(S3, { models: 1, limit: 2 });
  const S4 = physician('파하가', 'B', { dev: S3.dev, restartOf: S3.sid });
  run(S4, { models: 2, finish: true });

  const SS = objs(env.SS, 'GC_Sessions');
  const sOf = ph => SS.find(x => x.SessionId === ph.sid) || {};
  ok('D5 world: RestartOf stored as the raw link whatever the name (Q → P1a, R2 → R1, S2 → S1, S4 → S3)',
    sOf(Q).RestartOf === P1a.sid && sOf(R2).RestartOf === R1.sid && sOf(S2).RestartOf === S1.sid && sOf(S4).RestartOf === S3.sid,
    JSON.stringify([sOf(Q).RestartOf, sOf(R2).RestartOf, sOf(S2).RestartOf, sOf(S4).RestartOf]));
  ok('D5 world: the dropped sessions are in_progress (P1a, R1, S1, S3), the others completed',
    [P1a, R1, S1, S3].every(ph => sOf(ph).Status === 'in_progress') && [Q, P1b, R0, R2, S2, S4].every(ph => sOf(ph).Status === 'completed'),
    JSON.stringify(SS.map(x => [x.EvaluatorName, x.Status])));
  ok('D5 world: Q has another EvaluatorCode and EvaluatorId than P1a; S2 the same EvaluatorCode as S1 (S1 without EvaluatorId)',
    sOf(Q).EvaluatorCode !== sOf(P1a).EvaluatorCode && sOf(Q).EvaluatorId !== sOf(P1a).EvaluatorId &&
    sOf(S1).EvaluatorId === '' && sOf(S2).EvaluatorCode === sOf(S1).EvaluatorCode && sOf(S4).EvaluatorCode !== sOf(S3).EvaluatorCode);

  C.buildGcSummary(false);
  const S = read(env.SS, 'GC_Summary') || [];
  const b1 = sec7(S, '[1] 참여 흐름', '[2]');
  const h1 = b1[1] || [], r1 = (b1.slice(2).find(r => r[0] === '전체')) || [];
  const repCol = h1.indexOf('처음부터 다시 하기로 대체된 세션');
  // 10 sessions; replaced = R1 (same EvaluatorId) and S1 (same EvaluatorCode, no EvaluatorId); P1a and S3 keep their status
  ok('[1] 전체 (D5): 10 sessions, 시작만 0, 진행 중 2 (P1a, S3 = drop-outs), 완료 6, 완료율 6 ÷ 8 = 0.75, 대체된 세션 2 (R1, S1)',
    repCol > 0 && r1[3] === 10 && r1[4] === 0 && r1[5] === 2 && r1[6] === 6 && r1[8] === 0.75 && r1[repCol] === 2, JSON.stringify([h1, r1]));
  ok('[1] note: 다른 전문의가 처음부터 다시 하기로 이어받은 세션 2개는 대체로 보지 않고 원래 상태로 셉니다',
    b1.some(r => /다른 전문의가 처음부터 다시 하기로 이어받은 세션 2개는 대체로 보지 않고 원래 상태로 셉니다/.test(String(r[0]))), JSON.stringify(b1.map(r => r[0])));
  ok('[1] note on the replaced sessions names the same-physician rule and the continuation count',
    b1.some(r => /두 세션이 같은 전문의 — 같은 EvaluatorId, 어느 한쪽에 없으면 같은 EvaluatorCode — 일 때만/.test(String(r[0])) && /「이어서 검증한 세션」에서도 뺍니다/.test(String(r[0]))));
  const cont = b1.find(r => /^이어서 검증한 세션/.test(String(r[0]))) || [];
  eq('[1] 이어서 검증한 세션 = 1 (R2; R1 was replaced by R2)', cont[1], 1);
  // (c) [2]: physician 1's profile = their first session's (P1a is not replaced by another physician's restart)
  const b2 = sec7(S, '[2] 검증자 특성', '[3]');
  const by2 = b2.filter(r => r[1] !== '' && r[1] !== undefined).map(r => [r[1], r[2]]);
  ok('[2] (D5): board_years 5년 미만 n 1 (physician 1 from P1a, not from P1b) and 10–19년 n 5',
    by2.some(x => x[0] === '5년 미만' && x[1] === 1) && by2.some(x => x[0] === '10–19년' && x[1] === 5), JSON.stringify(b2.slice(0, 8)));
  eq('[0] (D5): 참여 전문의 수 = 6 (가나다, 다른의사, 라마바, 사아자, 차카타, 파하가)', (S.find(r => String(r[0]).startsWith('참여 전문의 수')) || [])[1], 6);
  // (the previous v9 rule replaced every RestartOf target: 진행 중 0, 완료율 1, 대체된 세션 4, 이어서 검증한 세션 2, 5년 미만 n 0)

  // ---- EF10: [0] '동명이인 의심' counts devices as distinct DeviceIds ----
  const e2 = makeEnv();
  const run2 = ph => {   // every session answers the same judgment (P051_claude combination 1, first item)
    start7(e2, ph);
    choose(ph, 'P051_claude', 1, { at: T() });
    e2.post(base7(ph, 'gc_judgment', { judgment: acJ(ph, comboItems('P051_claude', 1)[0], { agree: true, at: T() }, 1) }));
  };
  // one device, two evaluator ids, same profile, the same judgment again (a restart continued without the device's record)
  const T1 = physician('한기기', 'A', { dev: 'dev-one' }), T2 = physician('한기기', 'A', { dev: 'dev-one' });
  // two devices, two evaluator ids, same profile, the same judgment again
  const U1 = physician('두기기', 'A', { dev: 'dev-u1' }), U2 = physician('두기기', 'A', { dev: 'dev-u2' });
  // one device, two evaluator ids, different profiles → split
  const V1 = physician('나눔', 'A', { dev: 'dev-v' }),
    V2 = physician('나눔', 'A', { dev: 'dev-v', fields: { board_years: '5년 미만', setting: '병원·의원', ai_freq: '거의 매일' }, codes: { board_years: 1, setting: 3, ai_freq: 5 } });
  [T1, T2, U1, U2, V1, V2].forEach(run2);
  e2.ctx.buildGcSummary(false);
  const S0 = read(e2.SS, 'GC_Summary') || [];
  const f = S0.find(r => String(r[0]).startsWith('동명이인 의심')) || [];
  const code = ph => (objs(e2.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid) || {}).EvaluatorCode;
  eq('[0] 동명이인 의심 = 3 codes', f[1], 3);
  ok('[0] (EF10) one DeviceId: 검증자 ID 2개 · 기기 1개, … 같은 판정을 같은 기기에서 다시 함 → 1명으로 집계',
    String(f[2]).includes(code(T1) + ': 검증자 ID 2개 · 기기 1개, 전문의 정보는 같고 같은 판정을 같은 기기에서 다시 함 → 1명으로 집계 (최신 판정)'), f[2]);
  ok('[0] (EF10) two DeviceIds: 검증자 ID 2개 · 기기 2개, … 다른 기기에서 다시 함',
    String(f[2]).includes(code(U1) + ': 검증자 ID 2개 · 기기 2개, 전문의 정보는 같고 같은 판정을 다른 기기에서 다시 함 → 1명으로 집계 (최신 판정)'), f[2]);
  ok('[0] (EF10) split rule unchanged: different profiles on one device → 검증자 ID 2개 · 기기 1개, 따로 집계',
    String(f[2]).includes(code(V1) + ': 검증자 ID 2개 · 기기 1개, 전문의 정보(Eval_*)가 서로 다름 → 따로 집계 (' + code(V1) + '-1 …)'), f[2]);
  eq('[0] (EF10) 참여 전문의 수 = 4 (한기기, 두기기, 나눔 × 2)', (S0.find(r => String(r[0]).startsWith('참여 전문의 수')) || [])[1], 4);
})();

// ---- v9.2: GC_Raw keeps a re-sent response (same msg_id) once; [1] 참여율 leaves replaced sessions out ----
(function v92() {
  let tick = 0;
  const T = () => iso(9000000 + 1000 * (++tick));
  const e = makeEnv();
  const X = physician('재전송', 'A');
  start7(e, X);
  choose(X, 'P051_claude', 1, { at: T() });
  const it0 = comboItems('P051_claude', 1)[0];
  const pay = base7(X, 'gc_judgment', { judgment: acJ(X, it0, { agree: true, at: T() }, 1) });
  const rawOf = id => objs(e.SS, 'GC_Raw').filter(x => x.MsgId === id);
  const jRows = () => objs(e.SS, 'GC_Judgments').filter(x => x.SessionId === X.sid);
  const r1 = e.post(pay), sheets1 = ['GC_Sessions', 'GC_Judgments', 'GC_Choices'].map(n => JSON.stringify(read(e.SS, n)));
  const r2 = e.post(pay);   // the same response again (an outbox copy sent by another tab, or a retry after a lost answer)
  const sheets2 = ['GC_Sessions', 'GC_Judgments', 'GC_Choices'].map(n => JSON.stringify(read(e.SS, n)));
  ok('v9.2: the same msg_id twice → both answered ok with the backend version', r1.ok && r2.ok && r2.backend === BACKEND, JSON.stringify([r1, r2]));
  eq('v9.2: the same msg_id twice → one GC_Raw row', rawOf(pay.msg_id).length, 1);
  eq('v9.2: the same msg_id twice → one GC_Judgments row', jRows().length, 1);
  ok('v9.2: the second copy leaves GC_Sessions / GC_Judgments / GC_Choices as the first wrote them (ReceivedAt aside)',
    sheets2.map(t => t.replace(/"\d{4}-\d\d-\d\dT[^"]*"/g, '')).join() === sheets1.map(t => t.replace(/"\d{4}-\d\d-\d\dT[^"]*"/g, '')).join());
  const pay2 = Object.assign({}, pay, { msg_id: uuid() });   // same answer, a new message id → a new raw row
  e.post(pay2);
  ok('v9.2: the same answer with another msg_id → its own GC_Raw row (still one judgment row)', rawOf(pay2.msg_id).length === 1 && jRows().length === 1);
  // a request that failed is not remembered: sent again, it is logged again
  const bad = base7(X, 'gc_judgment', { judgment: { item_id: 'no-such-item' } });
  const rb1 = e.post(bad), rb2 = e.post(bad);
  ok('v9.2: a failed request is not remembered (logged each time it comes, if it fails)', rb1.ok === rb2.ok && (rb1.ok ? rawOf(bad.msg_id).length === 1 : rawOf(bad.msg_id).length === 2),
    JSON.stringify([rb1, rb2, rawOf(bad.msg_id).length]));
  // a msg_id the key rule refuses (too short / odd characters) is never cached → logged every time
  const odd = Object.assign({}, pay, { msg_id: 'x' });
  e.post(odd); e.post(odd);
  eq('v9.2: a msg_id outside [A-Za-z0-9-]{8,64} is not cached (logged twice)', rawOf('x').length, 2);
  // the cache lapsed (6 h) → a late copy is logged again (MsgId tells them apart)
  Object.keys(e.cache).filter(k => k.startsWith('gcmsg:')).forEach(k => delete e.cache[k]);
  e.post(pay);
  eq('v9.2: after the msg_id cache lapsed, a late copy is logged again', rawOf(pay.msg_id).length, 2);

  // [1] 참여율 = (sessions − replaced) ÷ devices that visited
  const f = makeEnv();
  const view = dev => f.post({ action: 'view', study_id: 'T2D-GC-2026', visit_id: uuid(), device_id: dev, form_factor: 'mobile', entry: { src: 'qr' },
    is_test: false, app_version: APP7, ui_lang: 'ko', set_id: 'v7' });
  ['d1', 'd2', 'd3', 'd4'].forEach(view);
  const A1 = physician('참여율', 'A', { dev: 'd1' });
  start7(f, A1);
  const A2 = physician('참여율', 'A', { dev: 'd1', evId: A1.evId, restartOf: A1.sid });   // A1 replaced by A2 (same physician)
  start7(f, A2);
  const B1 = physician('참여둘', 'A', { dev: 'd2' });
  start7(f, B1);
  f.ctx.buildGcSummary(false);
  const S = read(f.SS, 'GC_Summary') || [];
  const b1 = sec7(S, '[1] 참여 흐름', '[2]');
  const h1 = b1[1] || [], r1row = (b1.slice(2).find(r => r[0] === '전체')) || [];
  const pc = h1.indexOf('참여율 (대체 제외 시작 ÷ 방문 기기)'), rc = h1.indexOf('처음부터 다시 하기로 대체된 세션');
  ok('[1] (v9.2): 방문 고유 기기 4, 세션 시작 3, 대체된 세션 1, 참여율 = (3 − 1) ÷ 4 = 0.5 (v9.1: 0.75)',
    pc > 0 && rc > 0 && r1row[2] === 4 && r1row[3] === 3 && r1row[rc] === 1 && r1row[pc] === 0.5, JSON.stringify([h1, r1row]));
  ok('[1] (v9.2) note: replaced sessions are left out of 참여율 too', b1.some(r => /참여율\(대체 제외 시작 ÷ 방문 기기, 백엔드 v9\.2~\)/.test(String(r[0]))));
})();

// =====================================================================
// 7) backend v9.3 (site v7.1, PI 2026-12-07): audit_check judgments with question 1 (AI 채점) → the two-question columns
// =====================================================================
(function v93() {
  const APP71 = '2026-12-07.gc-v7.1';
  const INSTR71 = 'GC physician validation v7.1 (per CDSS model: physician picks one of three regimens; per judgment of that regimen: ' +
    'CDSS answer, Q1 AI rater, then the AI audit opens, Q2 AI audit; structured reasons; physician verdict = Q1)';
  ok('v9.3: the instrument string mirrors gc/gc-config.js INSTRUMENT_VERSIONS.ak7',
    fs.readFileSync(path.join(ROOT, 'gc', 'gc-config.js'), 'utf8').includes("'ak7': '" + INSTR71 + "'"));
  let tick = 0;
  const T = () => iso(20000000 + 1000 * (++tick));
  const e = makeEnv();
  const C = e.ctx;
  const RCODES = C.GC_REASONS.rater.map(x => x[0]);
  const labOf = (list, codes) => list.filter(x => codes.includes(x[0])).map(x => x[1]).join('; ');   // list order, as stored
  const codesOf = (list, codes) => list.filter(x => codes.includes(x[0])).map(x => x[0]).join(';');
  const otherV = (m, k) => VERDICTS.filter(v => v !== m.rater_verdict)[k % 2];
  /** answer plan of physician p, judgment k: question 1 (AI 채점) and question 2 (AI 감사) as the v7.1 site records them */
  const plan = (p, k, m) => {
    const kind = kindOf(m), al = C.GC_REASONS.audit[kind].map(x => x[0]);
    const rAgree = (k + p) % 3 !== 0;
    const keep = !rAgree && k % 4 === 0;   // 비동의 + '그대로' (판정은 AI 채점 그대로, 근거만 문제)
    const phys = rAgree || keep ? m.rater_verdict : otherV(m, k + p);
    // several reasons, picked in reverse list order (the backend stores them in list order)
    const rCodes = rAgree ? [] : Array.from(new Set([RCODES[(k + 2 * p + 1) % RCODES.length], RCODES[(k + p) % RCODES.length]]));
    const aAgree = (2 * k + p) % 4 !== 1;
    const aCodes = aAgree ? [] : Array.from(new Set([al[(k + p + 1) % al.length], al[k % al.length]]));
    const preAgree = k % 5 === 0 ? null : (k % 3 === 1 ? !rAgree : rAgree);
    const preV = preAgree === null ? '' : preAgree ? m.rater_verdict : (k % 2 ? otherV(m, k) : phys);
    return { kind, rAgree, keep, phys, rCodes, rOther: rCodes.includes('other') ? '  질문1 기타 ' + p + '-' + k + '  ' : '',
      aAgree, aCodes, aOther: aCodes.includes('other') ? ' 감사 기타 ' + p + '-' + k + ' ' : '',
      preAgree, preV, note: k % 6 === 2 ? 'verdict' : k % 6 === 4 ? 'basis' : '',
      at: T(), ms: 12000 + 1000 * ((k * 7 + p * 3) % 23), active: 9000 + 1000 * ((k * 5 + p) % 11), ttfd: 3000 + 500 * (k % 5),
      reveal: 5000 + 700 * ((3 * k + p) % 9), attfd: 2000 + 300 * ((k + p) % 7),
      opened: { criterion: k % 2 === 0, full_answer: k % 5 === 1, basis: false, patient: false, source: k % 3 === 0, refs: k % 4, peers: 0 } };
  };
  /** gc_judgment record as the v7.1 site sends it (gc/gc.js buildJudgment for an audit_check item: no verdict_source) */
  const j71 = (ph, m, a, itemOrder, over) => Object.assign({
    item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: itemOrder,
    patient: m.patient, combo: m.combo, question: m.question, element: m.element, target_key: m.target_key,
    audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict,
    audit_corrected: m.audit_corrected || '', ai_final: m.final,
    rater_agree: a.rAgree, rater_verdict_agree: a.phys === m.rater_verdict,
    rater_reasons: a.rCodes.slice(), rater_reasons_ko: [], rater_other: a.rOther,
    audit_agree: a.aAgree, audit_kind: a.kind, audit_reasons: a.aCodes.slice(), audit_reasons_ko: [], audit_other: a.aOther,
    agree: a.phys === m.final, phys_verdict: a.phys, comment: '',
    pre_audit_rater_agree: a.preAgree, pre_audit_phys_verdict: a.preV, consistency_note: a.note,
    answered_at: a.at, item_ms: a.ms, active_ms: a.active, ttfd_ms: a.ttfd, reveal_ms: a.reveal, audit_ttfd_ms: a.attfd,
    changes: 1, visits: 1, ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: Object.assign({}, a.opened),
    n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n,
    kind: 'audit_check', base_id: m.base_id, cell: m.cell
  }, over || {});
  const base71 = (ph, action, extra) => Object.assign(base7(ph, action, extra), { app_version: APP71, instrument_version: INSTR71 });
  const post71 = (env, ph, m, a, itemOrder, over) => env.post(base71(ph, 'gc_judgment', { judgment: j71(ph, m, a, itemOrder, over) }));
  /** expected GC_Judgments row of a v7.1 answer: the two-question columns, VerdictSource q1 */
  const want71 = (ph, m, a, itemOrder) => Object.assign(wantRow(C, ph, m, { agree: true, at: a.at, ms: a.ms, active: a.active, ttfd: a.ttfd }, itemOrder), {
    Agree: a.phys === m.final, PhysVerdict: a.phys, PhysVerdict_code: VERDICTS.indexOf(a.phys) + 1,
    AgreeWithRater: a.phys === m.rater_verdict, AgreeWithAIFinal: a.phys === m.final, Changes: 1,
    OpenedCriterion: a.opened.criterion, OpenedFullAnswer: a.opened.full_answer, OpenedBasis: false, OpenedPatient: false,
    OpenedSource: a.opened.source, AppVersion: APP71,
    RaterAgree: a.rAgree, RaterReasons: labOf(C.GC_REASONS.rater, a.rCodes), RaterReasonCodes: codesOf(C.GC_REASONS.rater, a.rCodes),
    RaterOther: a.rOther.trim(), AuditKind: a.kind, AuditAgree: a.aAgree,
    AuditReasons: labOf(C.GC_REASONS.audit[a.kind], a.aCodes), AuditReasonCodes: codesOf(C.GC_REASONS.audit[a.kind], a.aCodes),
    AuditOther: a.aOther.trim(), PreAuditRaterAgree: a.preAgree === null ? '' : a.preAgree, PreAuditPhysVerdict: a.preV,
    ConsistencyNote: a.note, AuditRevealSec: sec(a.reveal), AuditTTFDSec: sec(a.attfd), VerdictSource: 'q1', ClientMismatch: ''
  });

  // ---- world: three physicians on the v7.1 site + one v7.0 single-question session (no real answers exist; mixing must hold) ----
  const votes = [];   // { ph, m, a, two, v, src, rAgree, aAgree, aCodes, preAgree, preV, w }
  const session = (ph, p, picks, legacy) => {
    start7(e, ph);
    ph.order.forEach((u, i) => { if (picks[u]) choose(ph, u, picks[u], { at: T(), ms: 30000 + 1000 * i }); });
    sessionItems(ph).forEach((m, k) => {
      const w = m.stratum_N / m.stratum_n;
      if (legacy) {
        const code = [null, ...PATHS[kindOf(m)]][(k + p) % (PATHS[kindOf(m)].length + 1)];
        const a = code === null ? { agree: true } : { agree: false, code };
        if (code === 'other') a.explicit = VERDICTS[k % 3];
        Object.assign(a, { at: T(), ms: 20000, active: 15000, ttfd: 5000 });
        judge(e, ph, m, a, k + 1);
        const x = expectV(m, a);
        votes.push({ ph, m, a, two: false, v: x.v, src: x.src, rAgree: null, aAgree: a.agree, aCodes: a.agree ? [] : [a.code], preAgree: null, preV: '', w });
        return;
      }
      const a = plan(p, k, m);
      const r = post71(e, ph, m, a, k + 1);
      if (!r.ok || r.backend !== BACKEND) ok('v9.3: post ' + m.id, false, JSON.stringify(r));
      votes.push({ ph, m, a, two: true, v: a.phys, src: 'q1', rAgree: a.rAgree, aAgree: a.aAgree, aCodes: a.aCodes, preAgree: a.preAgree, preV: a.preV, w });
    });
  };
  const Q1 = physician('일질문', 'A'), Q2 = physician('이질문', 'A'), Q3 = physician('삼질문', 'B'), L1 = physician('옛문항', 'A');
  session(Q1, 1, { P051_claude: 1, P051_gpt: 2, P051_glm: 3, P051_deepseek: 1 });
  session(Q2, 2, { P051_claude: 2, P051_gpt: 3, P051_glm: 1, P051_deepseek: 2 });
  session(Q3, 3, { P011_claude: 3, P011_gpt: 1, P011_glm: 2, P011_deepseek: 3 });
  session(L1, 4, { P051_claude: 3, P051_gpt: 1 }, true);

  // ---- rows ----
  const JR = objs(e.SS, 'GC_Judgments');
  const rowOf = (ph, m) => JR.find(x => x.SessionId === ph.sid && x.ItemId === m.id);
  const two = votes.filter(x => x.two);
  let bad = 0;
  two.forEach((x, i) => {
    const want = want71(x.ph, x.m, x.a, sessionItems(x.ph).indexOf(x.m) + 1);
    const row = rowOf(x.ph, x.m);
    const diff = row ? Object.keys(want).filter(k => !same(row[k], want[k])) : ['(row missing)'];
    if (diff.length) { bad++; if (bad <= 5) ok('v9.3 row ' + x.ph.name + ' ' + x.m.id, false, diff.map(k => k + ': got ' + JSON.stringify(row && row[k]) + ', want ' + JSON.stringify(want[k])).join('; ')); }
  });
  ok('v9.3: every two-question audit_check row = RaterAgree / RaterReasons (list order, several) / PhysVerdict (질문 1) / AuditAgree / several audit reasons / PreAudit* / ' +
    'ConsistencyNote / AuditRevealSec / AuditTTFDSec / VerdictSource q1 / ClientMismatch blank (' + two.length + ' rows)', bad === 0, bad + ' rows differ');
  ok('v9.3 plan covers: 동의, 비동의 + 그대로, 비동의 + other verdict, several rater reasons incl. other, several audit reasons incl. other, ' +
    'PreAudit null / same / changed, both consistency notes, audit agree and disagree',
    two.some(x => x.rAgree) && two.some(x => x.a.keep) && two.some(x => !x.rAgree && !x.a.keep) && two.some(x => x.rAgree === false && x.a.rCodes.length > 1) &&
    two.some(x => x.a.rCodes.includes('other')) && two.some(x => x.aCodes.length > 1) && two.some(x => x.aCodes.includes('other')) &&
    two.some(x => x.preAgree === null) && two.some(x => x.preAgree !== null && x.preAgree !== x.rAgree) && two.some(x => x.preAgree === x.rAgree) &&
    two.some(x => x.a.note === 'verdict') && two.some(x => x.a.note === 'basis') && two.some(x => x.aAgree) && two.some(x => x.aAgree === false) &&
    ['major', 'minor', 'ok'].every(k => two.some(x => x.a.kind === k)));
  const leg = votes.filter(x => !x.two);
  ok('v9.3: v7.0 single-question rows in the same sheet keep the old rule (RaterAgree blank, VerdictSource agree / reason / explicit)',
    leg.length > 0 && leg.every(x => { const r = rowOf(x.ph, x.m); return r && r.RaterAgree === '' && r.VerdictSource === x.src && r.PhysVerdict === x.v; }));
  // GC_Sessions counts the two questions of the audit_check session
  const sQ1 = objs(e.SS, 'GC_Sessions').find(x => x.SessionId === Q1.sid) || {};
  const q1v = two.filter(x => x.ph === Q1);
  rowCheck('v9.3: GC_Sessions counts of a v7.1 session (ItemsDone, AgreeN, RaterAgreeN / RaterDisagreeN, AuditAgreeN / AuditDisagreeN)', sQ1, {
    ItemsDone: q1v.length, AgreeN: q1v.filter(x => x.v === x.m.final).length, DisagreeN: q1v.filter(x => x.v !== x.m.final).length,
    RaterAgreeN: q1v.filter(x => x.rAgree).length, RaterDisagreeN: q1v.filter(x => !x.rAgree).length,
    AuditAgreeN: q1v.filter(x => x.aAgree).length, AuditDisagreeN: q1v.filter(x => !x.aAgree).length });

  // ---- inconsistent or incomplete v7.1 payloads (their own world) ----
  const f = makeEnv();
  const M = physician('이상값', 'A');
  start7(f, M);
  choose(M, 'P051_claude', 1, { at: iso(30000000) });
  choose(M, 'P051_gpt', 2, { at: iso(30001000) });
  const its = sessionItems(M);
  const pick = k => its[k % its.length];
  const fRow = m => objs(f.SS, 'GC_Judgments').find(x => x.SessionId === M.sid && x.ItemId === m.id) || {};
  let ft = 0;
  const fa = (m, o) => Object.assign(plan(9, 0, m), { rAgree: true, keep: false, phys: m.rater_verdict, rCodes: [], rOther: '', aAgree: true, aCodes: [], aOther: '',
    preAgree: true, preV: m.rater_verdict, note: '', at: iso(30100000 + 1000 * (++ft)) }, o || {});
  const cases = [
    ['rater_agree TRUE with another phys_verdict → stored as sent + note', m => fa(m, { phys: otherV(m, 0) }), null,
      (m, r) => r.PhysVerdict === otherV(m, 0) && r.RaterAgree === true && r.VerdictSource === 'q1' &&
        String(r.ClientMismatch).includes('rater_agree TRUE 인데 phys_verdict ' + otherV(m, 0) + ' ≠ ' + m.rater_verdict)],
    ['an unknown rater reason code is dropped + noted', m => fa(m, { rAgree: false, keep: true, rCodes: ['nonsense_x', 'missed'] }), null,
      (m, r) => r.RaterReasonCodes === 'missed' && r.RaterAgree === false && String(r.ClientMismatch).includes('모르는 이유 code nonsense_x')],
    ['audit_agree missing → AuditAgree blank + note, the verdict still from 질문 1', m => fa(m), { audit_agree: undefined },
      (m, r) => r.AuditAgree === '' && r.PhysVerdict === m.rater_verdict && r.VerdictSource === 'q1' && String(r.ClientMismatch).includes('audit_agree 없음')],
    ['audit_kind differs from the server → note', m => fa(m), { audit_kind: 'zz' },
      (m, r) => String(r.ClientMismatch).includes('audit_kind(사이트) zz ≠ ' + kindOf(m)) && r.AuditKind === kindOf(m)],
    ['phys_verdict missing + rater_agree TRUE → AI 채점 판정', m => fa(m), { phys_verdict: '' },
      (m, r) => r.PhysVerdict === m.rater_verdict && r.VerdictSource === 'q1' && r.ClientMismatch === ''],
    ['phys_verdict missing + rater_agree FALSE → no verdict (PhysVerdict, Agree, VerdictSource blank)', m => fa(m, { rAgree: false, rCodes: ['missed'] }), { phys_verdict: '' },
      (m, r) => r.PhysVerdict === '' && r.Agree === '' && r.VerdictSource === '' && r.RaterAgree === false],
    ['agree (site) contradicts → note', m => fa(m), { agree: true, ai_final: m => m.final },
      (m, r) => (m.rater_verdict === m.final ? r.ClientMismatch === '' : String(r.ClientMismatch).includes('agree(사이트) true'))],
    ['a verdict_source sent by mistake is ignored (VerdictSource q1)', m => fa(m), { verdict_source: 'explicit' },
      (m, r) => r.VerdictSource === 'q1' && r.ClientMismatch === ''],
    ['rater_other without the other code → RaterOther blank; odd consistency_note → blank', m => fa(m, { rAgree: false, keep: true, rCodes: ['missed'], rOther: 'x', note: 'weird' }), null,
      (m, r) => r.RaterOther === '' && r.ConsistencyNote === '' && r.RaterReasons === labOf(C.GC_REASONS.rater, ['missed'])]
  ];
  cases.forEach(([name, mk, over], i) => {
    const m = pick(i), a = mk(m);
    const ov = over ? Object.fromEntries(Object.entries(over).map(([k, v]) => [k, typeof v === 'function' ? v(m) : v])) : null;
    const r = f.post(base71(M, 'gc_judgment', { judgment: j71(M, m, a, i + 1, ov) }));
    const row = fRow(m);
    ok('v9.3 (' + m.id + '): ' + name, r.ok && cases[i][3](m, row), JSON.stringify({ r, PhysVerdict: row.PhysVerdict, RaterAgree: row.RaterAgree, AuditAgree: row.AuditAgree,
      VerdictSource: row.VerdictSource, ClientMismatch: row.ClientMismatch, RaterReasonCodes: row.RaterReasonCodes, RaterOther: row.RaterOther, ConsistencyNote: row.ConsistencyNote }));
  });
  // a newer answer replaces the row; an older copy arriving late does not
  const mR = pick(20);
  const a1 = fa(mR, { at: iso(30500000) }), a2 = fa(mR, { rAgree: false, keep: false, phys: otherV(mR, 1), rCodes: ['clinical'], at: iso(30600000) });
  post71(f, M, mR, a1, 21);
  post71(f, M, mR, a2, 21);
  const afterNew = fRow(mR);
  post71(f, M, mR, fa(mR, { at: iso(30550000), aAgree: false, aCodes: ['other'], aOther: '늦은 사본' }), 21);
  const afterLate = fRow(mR);
  ok('v9.3: a newer answer replaces the row (질문 1 → 비동의 + 다른 판정)', afterNew.RaterAgree === false && afterNew.PhysVerdict === otherV(mR, 1) &&
    afterNew.RaterReasonCodes === 'clinical' && afterNew.VerdictSource === 'q1', JSON.stringify(afterNew));
  ok('v9.3: an older copy that arrives later leaves the newer row as it was', afterLate.PhysVerdict === afterNew.PhysVerdict && afterLate.AuditAgree === afterNew.AuditAgree &&
    afterLate.AuditOther === afterNew.AuditOther, JSON.stringify([afterNew.AuditAgree, afterLate.AuditAgree, afterLate.AuditOther]));

  // ---- summary of the main world ----
  C.buildGcSummary(false);
  const S = read(e.SS, 'GC_Summary') || [];
  const MODELS = ['claude', 'gpt', 'glm', 'deepseek'];
  const nEv = arr => new Set(arr.map(x => x.ph.name)).size;
  const pct = (x, n) => (n ? r3(x / n) : '');
  const ci = (x, n) => (n ? wilson(x, n).map(r3) : ['', '']);
  const wr = (arr, fn) => { let sw = 0, sx = 0; arr.forEach(x => { sw += x.w; if (fn(x)) sx += x.w; }); return sw ? r3(sx / sw) : ''; };
  const ws = arr => (arr.length ? r2(arr.reduce((s, x) => s + x.w, 0)) : '');
  const CELL_KO = Object.fromEntries(C.GC_AC_CELLS.map(x => [x[0], x[1]]));
  const OBJ = ['major', 'minor-content', 'minor-quote'], OKC = ['met-ok', 'notmet-ok'];
  const mg = MODELS.map(md => [md, x => x.m.model === md]).concat([['전체', () => true]]);
  const Aq = votes.filter(x => x.aAgree !== null);
  // [4] still leaves audit_check out
  const b4 = sec7(S, '[4] AI 판정과 전문의 판정의 일치', '[4-3]');
  ok('v9.3 [4] 전체 n 0: two-question audit_check judgments are not pooled into [4] / [4-2]',
    ((b4.find(r => r[0] === '전체') || [])[2] === 0) && ((b4.filter(r => r[0] === '전체')[1] || [])[1] === 0), JSON.stringify(b4.slice(0, 4)));
  // [7-2] (audit agreement) and its reasons (several per judgment)
  const objCats = [['major', CELL_KO.major, ['major']], ['minor-content', CELL_KO['minor-content'], ['minor-content']],
    ['minor-quote', CELL_KO['minor-quote'], ['minor-quote']], ['obj', '이의 전체 (✗ + △)', OBJ]];
  const rows72 = blockRows(sec7(S, '[7-2] AI', '[7-3]'));
  const w72 = [];
  objCats.forEach(([, label, cells]) => mg.forEach(([g, fn]) => {
    const arr = Aq.filter(x => cells.includes(x.m.cell) && fn(x)), a = arr.filter(x => x.aAgree).length;
    w72.push([label, g, arr.length, nEv(arr), a, pct(a, arr.length)].concat(ci(a, arr.length), [wr(arr, x => x.aAgree), ws(arr)]));
  }));
  eq('v9.3 [7-2] rows', rows72.length, w72.length);
  w72.forEach((w, i) => ok('v9.3 [7-2] ' + w[0] + ' / ' + w[1] + ': ' + JSON.stringify(w.slice(2)), !!rows72[i] && vals(rows72[i], w), JSON.stringify(rows72[i])));
  const rowsR = blockRows(sec7(S, '[7-2] (이어서)', '[7-3]'));
  const wR = [];
  objCats.slice(0, 3).forEach(([cat, label, cells]) => {
    const dis = Aq.filter(x => cells.includes(x.m.cell) && x.aAgree === false);
    C.GC_REASONS.audit[cat === 'major' ? 'major' : 'minor'].forEach(([code, lab]) => {
      const hit = dis.filter(x => x.aCodes.includes(code));
      wR.push([label, lab, code, hit.length, pct(hit.length, dis.length), dis.length].concat(MODELS.map(md => hit.filter(x => x.m.model === md).length)));
    });
  });
  eq('v9.3 [7-2] reason rows', rowsR.length, wR.length);
  wR.forEach((w, i) => ok('v9.3 [7-2] reason ' + w[0].slice(0, 8) + ' / ' + w[2] + ': ' + JSON.stringify(w.slice(3)), !!rowsR[i] && vals(rowsR[i], w), JSON.stringify(rowsR[i])));
  ok('v9.3 [7-2] (이어서): an objection with several reasons counts in each (some reason sum > its 비동의 n)',
    objCats.slice(0, 3).some(([cat, label]) => { const rs = wR.filter(w => w[0] === label); return rs.length && rs.reduce((s, w) => s + w[3], 0) > rs[0][5]; }));
  // [7-3] incl. the question-1 columns (전문의 판정 ≠ AI 채점 on ✓ judgments)
  const has = code => x => x.aAgree === false && x.aCodes.includes(code);
  const diffR = x => x.v !== '' && x.v !== x.m.rater_verdict;
  const rows73 = blockRows(sec7(S, '[7-3]', '[7-4]'));
  const w73 = [];
  [['✓ 전체', OKC], [CELL_KO['met-ok'], ['met-ok']], [CELL_KO['notmet-ok'], ['notmet-ok']]].forEach(([label, cells]) => mg.forEach(([g, fn]) => {
    const arr = Aq.filter(x => cells.includes(x.m.cell) && fn(x)), n = arr.length, a = arr.filter(x => x.aAgree).length;
    const mv = arr.filter(has('missed_verdict')).length, mb = arr.filter(has('missed_basis')).length, ot = arr.filter(has('other')).length;
    const q1 = votes.filter(x => cells.includes(x.m.cell) && fn(x) && x.two && x.v !== ''), dr = q1.filter(diffR).length;
    w73.push([label, g, n, nEv(arr), a, pct(a, n)].concat(ci(a, n), [mv, pct(mv, n)], ci(mv, n),
      [mb, pct(mb, n), ot, pct(ot, n), wr(arr, x => x.aAgree), wr(arr, has('missed_verdict')), wr(arr, has('missed_basis'))],
      [q1.length, q1.length ? dr : '', pct(dr, q1.length)], ci(dr, q1.length), [q1.length ? wr(q1, diffR) : '']));
  }));
  eq('v9.3 [7-3] rows', rows73.length, w73.length);
  w73.forEach((w, i) => ok('v9.3 [7-3] ' + w[0].slice(0, 12) + ' / ' + w[1] + ': ' + JSON.stringify(w.slice(2)), !!rows73[i] && vals(rows73[i], w), JSON.stringify(rows73[i])));
  ok('v9.3 [7-3]: the plan has ✓ judgments whose 질문 1 verdict differs from the AI rater (the direct estimate is not 0)',
    w73.find(w => w[0] === '✓ 전체' && w[1] === '전체')[20] > 0);
  // [7-4] incl. the question-1 columns
  const rows74 = blockRows(sec7(S, '[7-4]', '[7-5]'));
  const vRow = (label, arr) => {
    const n = arr.length, fN = arr.filter(x => x.v === x.m.final).length, rN = arr.filter(x => x.v === x.m.rater_verdict).length;
    const cnt = v => arr.filter(x => x.v === v).length, src = s => arr.filter(x => x.src === s).length;
    const q1 = arr.filter(x => x.two), ra = q1.filter(x => x.rAgree === true).length, pre = q1.filter(x => x.preAgree !== null);
    const chg = pre.filter(x => x.preAgree !== x.rAgree || (x.preV !== '' && x.preV !== x.v)).length;
    return [label, n, nEv(arr), fN, pct(fN, n)].concat(ci(fN, n), [wr(arr, x => x.v === x.m.final), rN, pct(rN, n), wr(arr, x => x.v === x.m.rater_verdict),
      cnt('met'), cnt('deducted'), cnt('not_applicable'), src('agree'), src('reason'), src('explicit'), src('q1'), q1.length ? ra : '', pct(ra, q1.length)],
      ci(ra, q1.length), [q1.length ? wr(q1, x => x.rAgree === true) : '', pre.length, pre.length ? chg : '', pct(chg, pre.length)]);
  };
  const w74 = C.GC_AC_CELLS.filter(C78).map(([c, label]) => vRow(label, votes.filter(x => x.m.cell === c)))
    .concat([vRow('이의 전체 (✗ + △)', votes.filter(x => OBJ.includes(x.m.cell))), vRow('✓ 전체', votes.filter(x => OKC.includes(x.m.cell))), vRow('전체', votes)])
    .concat(MODELS.map(md => vRow('모델 ' + md, votes.filter(x => x.m.model === md))));
  eq('v9.3 [7-4] rows', rows74.length, w74.length);
  w74.forEach((w, i) => ok('v9.3 [7-4] ' + w[0].slice(0, 14) + ': ' + JSON.stringify(w.slice(1)), !!rows74[i] && vals(rows74[i], w), JSON.stringify(rows74[i])));
  const all74 = w74.find(w => w[0] === '전체');
  ok('v9.3 [7-4] 전체: q1 and the v7.0 sources both counted, 감사 후 질문 1 변경 > 0', all74[17] === two.length && all74[14] + all74[15] + all74[16] === leg.length && all74[24] > 0,
    JSON.stringify(all74));
  // [7-5] AuditRevealSec over the two-question rows
  const b75 = sec7(S, '[7-5]', null), rows75 = blockRows(b75);
  const LBL = 'AI 감사 의견이 열릴 때까지 시간 (초, AuditRevealSec = 질문 1 에 답하기까지; 사이트 v7.1~)';
  const desc = (label, target, v) => (v.length ? [label, target, v.length, Math.round(median(v) * 10) / 10, Math.round(C.sm_q_(v, 0.25) * 10) / 10,
    Math.round(C.sm_q_(v, 0.75) * 10) / 10, Math.round(Math.min(...v) * 10) / 10, Math.round(Math.max(...v) * 10) / 10] : [label, target, 0]);
  const groups = C.GC_AC_CELLS.filter(C78).map(([c, label]) => [label, votes.filter(x => x.m.cell === c)])
    .concat([['이의 전체 (✗ + △)', votes.filter(x => OBJ.includes(x.m.cell))], ['✓ 전체', votes.filter(x => OKC.includes(x.m.cell))], ['전체', votes]]);
  const got75 = rows75.filter(r => r[0] === LBL);
  eq('v9.3 [7-5] AuditRevealSec rows (8 groups)', got75.length, groups.length);
  groups.forEach(([g, arr], i) => {
    const w = desc(LBL, g, arr.filter(x => x.two).map(x => sec(x.a.reveal)));
    ok('v9.3 [7-5] AuditRevealSec / ' + g + ': ' + JSON.stringify(w.slice(2)), !!got75[i] && vals(got75[i], w), JSON.stringify(got75[i]));
  });
  // GC_Adjudication: RaterAgreeN = 질문 1 동의 수 (two-question votes), AuditAgreeN = 감사 동의 수
  const ADJ = objs(e.SS, 'GC_Adjudication').filter(x => V7.units[x.UnitKey]);
  const adjBad = ADJ.filter(x => {
    const vs = votes.filter(v => v.m.id === x.ItemId), t2 = vs.filter(v => v.two), aq = vs.filter(v => v.aAgree !== null);
    return x.RaterAgreeN !== (t2.length ? t2.filter(v => v.rAgree).length : '') || x.AuditAgreeN !== (aq.length ? aq.filter(v => v.aAgree).length : '');
  });
  eq('v9.3 GC_Adjudication: RaterAgreeN = 질문 1 동의 수 (blank without two-question votes), AuditAgreeN = 감사 동의 수', adjBad.map(x => x.ItemId).slice(0, 5).join(','), '');
  // codebook
  const CB = (read(e.SS, 'GC_Codebook') || []).slice(1);
  const vs = CB.find(r => r[0] === 'GC_Judgments' && r[1] === 'VerdictSource') || [];
  ok('v9.3 GC_Codebook: VerdictSource lists q1 (질문 1) next to agree / reason / explicit', /q1/.test(vs[3]) && /질문 1/.test(vs[3]) && /agree/.test(vs[3]), JSON.stringify(vs));
  const cb76 = CB.find(r => r[0] === 'GC_Summary' && r[1] === '[7-6]') || [];
  ok('v9.3 GC_Codebook: [7-6] described (질문 1 비동의 이유 · ConsistencyNote), InSheet Y', /질문 1/.test(cb76[2]) && /ConsistencyNote/.test(cb76[2]) && cb76[4] === 'Y',
    JSON.stringify(cb76));

  // ---- [7-6] 질문 1 (AI 채점) 비동의 이유 · 확인 알림: cell × model, two-question rows of the [7-2]–[7-5] population ----
  const RLIST = C.GC_REASONS.rater;
  const CATS76 = C.GC_AC_CELLS.filter(C78).map(([c, label]) => [label, x => x.m.cell === c])
    .concat([['이의 전체 (✗ + △)', x => OBJ.includes(x.m.cell)], ['✓ 전체', x => OKC.includes(x.m.cell)], ['전체', () => true]]);
  const HEAD76 = ['감사 칸', '모델', '판정 n', '전문의 n', '질문 1 비동의 n', '비율'].concat(...RLIST.map(([code, lab]) => [lab + ' (' + code + ') n', '비율']),
    ['확인 알림: 판정 다름 (verdict) n', '비율', '✓ 인데 질문 1 비동의 (basis) n', '비율']);
  /** expected [7-6] rows from the counted votes (x.two, x.rAgree, x.a.rCodes, x.a.note) */
  const want76 = list => {
    const A2 = list.filter(x => x.two), out = [];
    CATS76.forEach(([label, cf]) => mg.forEach(([g, fn]) => {
      const arr = A2.filter(x => cf(x) && fn(x)), n = arr.length, dis = arr.filter(x => x.rAgree === false);
      const r = [label, g, n, nEv(arr), dis.length, pct(dis.length, n)];
      RLIST.forEach(([code]) => { const k = dis.filter(x => x.a.rCodes.includes(code)).length; r.push(k, pct(k, dis.length)); });
      const nv = arr.filter(x => x.a.note === 'verdict').length, nb = arr.filter(x => x.a.note === 'basis').length;
      out.push(r.concat([nv, pct(nv, n), nb, pct(nb, n)]));
    }));
    return out;
  };
  const check76 = (tag, SS, list) => {
    const blk = sec7(SS, '[7-6]', '[8]'), rows = blockRows(blk), w = want76(list);
    ok(tag + ' [7-6] title + header (one column pair per GC_REASONS.rater code, 기타 incl.)', /^\[7-6\] 질문 1 \(AI 채점\) 비동의 이유 · 확인 알림/.test(String((blk[0] || [])[0])) &&
      /이유는 여럿 고를 수 있어 이유 비율의 합이 1 을 넘을 수 있음/.test(String((blk[0] || [])[0])) && JSON.stringify((blk[1] || []).filter(h => h !== '')) === JSON.stringify(HEAD76),
      JSON.stringify(blk.slice(0, 2)));
    eq(tag + ' [7-6] rows (8 groups × (4 models + 전체))', rows.length, w.length);
    let badN = 0;
    w.forEach((x, i) => { if (!rows[i] || !vals(rows[i], x)) { badN++; if (badN <= 4) ok(tag + ' [7-6] ' + x[0].slice(0, 12) + ' / ' + x[1], false, 'got ' + JSON.stringify(rows[i]) + ' want ' + JSON.stringify(x)); } });
    ok(tag + ' [7-6] every row = hand-computed (' + w.length + ' rows)', badN === 0, badN + ' rows differ');
    ok(tag + ' [7-6] note: unweighted, v7.0 rows left out, ConsistencyNote explained', blk.some(r => /원 비율\(가중치 없음\)/.test(String(r[0])) &&
      /사이트 v7\.0 의 한 질문 행\(질문 1 없음\)은 뺍니다/.test(String(r[0])) && /verdict/.test(String(r[0])) && /basis/.test(String(r[0]))));
    return { rows, w };
  };
  const m76 = check76('v9.3 main world:', S, votes);
  const all76 = m76.w.find(x => x[0] === '전체' && x[1] === '전체');
  const RC0 = 6, RCOL = code => RC0 + 2 * RLIST.findIndex(x => x[0] === code);
  ok('v9.3 [7-6] main world covers: several reasons on one judgment counted in each (reason sum > 비동의 n), 기타 (other) > 0, verdict > 0, basis > 0, ' +
    'v7.0 rows left out (전체 n = two-question votes only)',
    m76.w.some(x => RLIST.reduce((s, r, i) => s + x[RC0 + 2 * i], 0) > x[4]) && all76[RCOL('other')] > 0 &&
    all76[RC0 + 2 * RLIST.length] > 0 && all76[RC0 + 2 * RLIST.length + 2] > 0 && all76[2] === two.length && leg.length > 0, JSON.stringify(all76));

  // ---- [7-6] keeps only each physician's latest choice per answer (as [7-2]–[7-5]); v7.0 rows of another physician left out ----
  const g = makeEnv();
  const counted = [], replaced = [];
  const feed71 = (env, ph, p, picks, sink) => {
    start7(env, ph);
    ph.order.forEach(u => { if (picks[u]) choose(ph, u, picks[u], { at: T() }); });
    sessionItems(ph).forEach((m, k) => {
      const a = plan(p, k, m);
      const r = post71(env, ph, m, a, k + 1);
      if (!r.ok) ok('v9.3 [7-6] world: post ' + m.id, false, JSON.stringify(r));
      (typeof sink === 'function' ? sink(m) : sink).push({ ph, m, a, two: true, rAgree: a.rAgree });
    });
  };
  const R1 = physician('다시고름', 'A');
  feed71(g, R1, 5, { P051_claude: 1, P051_gpt: 2 }, m => (m.unit === 'P051_claude' ? replaced : counted));
  const R2 = physician(R1.name, 'A', { evId: R1.evId, dev: R1.dev, restartOf: R1.sid });
  feed71(g, R2, 7, { P051_claude: 2 }, counted);   // restart: another combination for P051_claude (P051_gpt C2 of the first session stays)
  const O1 = physician('옛문항둘', 'A');
  start7(g, O1);
  choose(O1, O1.order[0], 3, { at: T() });
  sessionItems(O1).forEach((m, k) => judge(g, O1, m, { agree: k % 2 === 0, code: 'other', explicit: 'met', at: T() }, k + 1));
  g.ctx.buildGcSummary(false);
  const Sg = read(g.SS, 'GC_Summary') || [];
  const r76 = check76('v9.3 restart world:', Sg, counted);
  const withOld = want76(counted.concat(replaced));
  ok('v9.3 [7-6] restart world: the replaced combination (P051_claude C1, ' + replaced.length + ' judgments, ' + replaced.filter(x => x.rAgree === false).length +
    ' 질문 1 비동의) is not counted — it would change the table', replaced.length > 0 && replaced.some(x => x.rAgree === false) &&
    JSON.stringify(withOld) !== JSON.stringify(r76.w) && counted.some(x => x.ph === R1) && counted.some(x => x.ph === R2));
  const n74g = (blockRows(sec7(Sg, '[7-4]', '[7-5]')).find(r => r[0] === '전체') || [])[1], n76g = (r76.rows.find(r => r[0] === '전체' && r[1] === '전체') || [])[2];
  ok('v9.3 [7-6] restart world: the v7.0 rows that [7-4] counts are left out of [7-6] (전체 n ' + n74g + ' vs ' + n76g + ')',
    n76g === counted.length && n74g === counted.length + sessionItems(O1).length, JSON.stringify([n74g, n76g, counted.length]));

  // ---- the tables the [4] note lists leave the v7.1 rows out: the same v6 main answers with and without v7.1 sessions → the same [4]–[4-13] ----
  const S6 = setJson('v6');
  const feed6 = env => {
    let n6 = 0;
    const did = () => { const h = crypto.createHash('sha1').update('t2d-gc-v93-v6-' + (++n6)).digest('hex');
      return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32); };
    ['육가', '육나', '육다'].forEach((name, i) => {
      const part = i === 1 ? 'B' : 'A', P = S6.parts.find(x => x.id === part);
      const ph = { sid: did(), evId: did(), visit: did(), seq: null, order: null };
      const pl = (action, extra) => Object.assign({ action, msg_id: did(), client_time: iso(1), study_id: 'T2D-GC-2026', app_version: 'gc-v6.1',
        data_version: S6.data_version, instrument_version: 'v6', session_id: ph.sid, is_test: false,
        evaluator: { name, role: 'endo', eligible: true, fields: { board_years: '5–9년', setting: '종합병원', ai_freq: '주 3–6회' },
          codes: { board_years: 2, setting: 2, ai_freq: 4 } },
        evaluator_id: ph.evId, device_id: 'dev-' + name, visit_id: ph.visit, session_ordinal: 1, linked_session_id: null, part,
        sequence_index: ph.seq, seq_source: 'server', order: ph.order, n_sequences: P.sequences.length, kind: 'main',
        entry: { src: 'qr', site: '', wave: 'main', part_preselected: false, in_app: '', referrer_origin: '' },
        consent: { version: 'c1', at: iso(0), inherited: false }, incentive: '', ui_lang: 'ko', set_id: 'v6' }, extra || {});
      const r = env.post(pl('gc_start', { device: DEVICE }));
      ph.seq = r.seq_index; ph.order = P.sequences[r.seq_index].slice();
      P.sequences[0].reduce((acc, u) => acc.concat(S6.units[u].items), []).forEach((m, k) => {   // canonical order → the same answers in both worlds
        const v = (k + i) % 3 === 1 ? (NEG(m.final) || 'met') : m.final, rAgree = v === m.rater_verdict;
        env.post(pl('gc_judgment', { judgment: { item_id: m.id, base_id: m.base_id, kind: 'main', unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1,
          item_order: k + 1, patient: m.patient, combo: m.combo, question: m.question, element: m.element, target_key: m.target_key,
          audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected,
          ai_final: m.final, agree: v === m.final, phys_verdict: v, rater_agree: rAgree, rater_reasons: rAgree ? [] : ['missed', 'support'],
          rater_reasons_ko: [], rater_other: '', audit_agree: k % 2 === 0, audit_kind: kindOf(m), audit_reasons: k % 2 === 0 ? [] : ['other'],
          audit_reasons_ko: [], audit_other: k % 2 === 0 ? '' : '감사 기타', pre_audit_rater_agree: k % 4 ? rAgree : !rAgree,
          pre_audit_phys_verdict: v, consistency_note: k % 5 === 2 ? 'verdict' : k % 5 === 4 ? 'basis' : '', answered_at: iso(400000 + 60000 * k + i),
          item_ms: 30000, active_ms: 20000, ttfd_ms: 8000, reveal_ms: 9000, audit_ttfd_ms: 3000, changes: 0,
          opened: { criterion: true, full_answer: false, basis: false, patient: false }, n_audits: 1,
          stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n } }));
      });
    });
  };
  const X = makeEnv(), Y = makeEnv();
  feed6(X); feed6(Y);
  feed71(Y, physician('칠일가', 'A'), 1, { P051_claude: 1, P051_gpt: 2, P051_glm: 3, P051_deepseek: 1 }, []);
  feed71(Y, physician('칠일나', 'B'), 2, { P011_claude: 2, P011_gpt: 3, P011_glm: 1, P011_deepseek: 2 }, []);
  X.ctx.buildGcSummary(false); Y.ctx.buildGcSummary(false);
  const SX = read(X.SS, 'GC_Summary') || [], SY = read(Y.SS, 'GC_Summary') || [];
  const b4X = sec7(SX, '[4] AI 판정과 전문의 판정의 일치', '[5] 전문의 간 일치도'), b4Y = sec7(SY, '[4] AI 판정과 전문의 판정의 일치', '[5] 전문의 간 일치도');
  const ids4 = b4X.map(r => (/^\[4(-\d+)?\]/.exec(String(r[0])) || [''])[0]).filter(Boolean);
  const diff4 = [];
  for (let i = 0; i < Math.max(b4X.length, b4Y.length); i++) if (JSON.stringify(b4X[i]) !== JSON.stringify(b4Y[i])) diff4.push(i + ': ' + JSON.stringify(b4X[i]).slice(0, 90) + ' vs ' + JSON.stringify(b4Y[i]).slice(0, 90));
  ok('v9.3: [4] · [4-2]–[4-7] · [4-12] identical with and without ' + objs(Y.SS, 'GC_Judgments').filter(x => x.Kind === 'audit_check').length +
    ' v7.1 audit_check rows (' + ids4.join(' ') + '; ' + b4X.length + ' rows)', diff4.length === 0 && ['[4]', '[4-2]', '[4-3]', '[4-4]', '[4-5]', '[4-6]', '[4-7]', '[4-12]'].every(k => ids4.includes(k)),
    diff4.slice(0, 3).join(' | '));
  const n44 = (blockRows(sec7(SX, '[4-4]', '[4-5]')).find(r => r[0] === '전체' && r[1] === '전체') || [])[2];
  ok('v9.3: the v6 world fills those tables (the comparison is not empty): [4-4] 전체 n = ' + n44, n44 > 0 && objs(Y.SS, 'GC_Judgments').some(x => x.Kind === 'audit_check' && x.RaterAgree === false));
  // [8] comment ratios (질문 1 / 질문 2 비동의 중 "기타") leave the audit_check judgments out, as the contract says (their 기타 is in [7-2] / [7-6])
  const r8 = SS => SS.filter(r => /^질문 [12] 비동의 중 "기타" 내용을 적은 비율$/.test(String(r[0])));
  const r8X = r8(SX), r8Y = r8(SY);
  ok('v9.3: [8] 질문 1 · 질문 2 "기타" ratios identical with and without the v7.1 audit_check rows (both rows present, denominators > 0)',
    r8X.length === 2 && JSON.stringify(r8X) === JSON.stringify(r8Y) && r8X.every(r => r[3] > 0) &&
    objs(Y.SS, 'GC_Judgments').some(x => x.Kind === 'audit_check' && x.AuditAgree === false && x.AuditOther !== ''), JSON.stringify([r8X, r8Y]));
  // [0]: the v7 line names [7-1]–[7-6]
  const r0 = SY.find(r => /AI 감사 확인 Part \(세트 v7~\) 검증 대상 판정 수/.test(String(r[0]))) || [];
  ok('v9.3: [0] v7 line points to [7-1]–[7-6] (질문 1 비동의 이유 incl.)', /질문 1 비동의 이유는 \[7-1\]–\[7-6\]$/.test(String(r0[2])), JSON.stringify(r0));
})();

// =====================================================================
// 8) backend v9.4 (set v8, PI 2026-12-07 「조합1을 골라서 … 뒤로가기해서 조합2로 변경하면 … 유기적으로」): the physician may change the
//    chosen combination; GC_Sessions.ItemsDone and the agreement counts follow the current choice (= ItemsTotal), the judgments of
//    the combination left behind stay in GC_Judgments and are counted in ItemsSwitched; [7-2]–[7-6] keep the latest choice only
// =====================================================================
(function v94() {
  const V8 = setJson('v8');
  const PART8 = {};
  V8.parts.forEach(p => { PART8[p.id] = p; });
  const APP8 = '2026-12-07.gc-v8.0';
  let tick = 0;
  const T = () => iso(40000000 + 1000 * (++tick));
  const e = makeEnv();
  const ph = physician('조합바꾸기', 'A', { set: 'v8' });
  const b8 = (action, extra) => Object.assign(base7(ph, action, extra), { app_version: APP8, data_version: V8.data_version });
  const st = e.post(b8('gc_start', { device: DEVICE }));
  ph.seq = st.seq_index; ph.order = PART8.A.sequences[st.seq_index].slice();
  ok('v9.4: a v8 session starts on the v8 data (order = one of Part A\'s four sequences)', st.ok && st.backend === BACKEND &&
    PART8.A.sequences.some(q => JSON.stringify(q) === JSON.stringify(ph.order)), JSON.stringify(st));
  const eqj = (name, got, want) => eq(name, JSON.stringify(got), JSON.stringify(want));
  const items8 = (u, c) => V8.units[u].items.filter(m => m.combo === c);
  const j8 = (m, k) => ({
    item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1, patient: m.patient, combo: m.combo,
    question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category || '',
    rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected || '', ai_final: m.final,
    rater_agree: true, rater_verdict_agree: true, rater_reasons: [], rater_reasons_ko: [], rater_other: '',
    audit_agree: k % 2 === 0, audit_kind: kindOf(m), audit_reasons: k % 2 === 0 ? [] : ['other'], audit_reasons_ko: [],
    audit_other: k % 2 === 0 ? '' : '기타', agree: m.rater_verdict === m.final, phys_verdict: m.rater_verdict, comment: '',
    pre_audit_rater_agree: true, pre_audit_phys_verdict: m.rater_verdict, consistency_note: '', answered_at: T(),
    item_ms: 30000, active_ms: 20000, ttfd_ms: 8000, reveal_ms: 9000, audit_ttfd_ms: 3000, changes: 0, visits: 1,
    ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: { criterion: true, full_answer: false, basis: false, patient: false },
    n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, kind: 'audit_check', base_id: m.base_id, cell: m.cell });
  const answer = (m, k) => e.post(b8('gc_judgment', { judgment: j8(m, k) }));
  const sess = () => objs(e.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid) || {};
  const choiceRow = u => objs(e.SS, 'GC_Choices').find(x => x.SessionId === ph.sid && x.UnitKey === u) || {};
  const counts = () => { const s = sess(); return [s.ItemsTotal, s.ItemsDone, s.ItemsSwitched, s.RaterAgreeN, s.AgreeN + s.DisagreeN]; };
  /** the site's choice record (gc/gc.js lockChoice / switchChoice): the latest combination, switches and history (GC_Raw only) */
  const pick = (u, combo) => {
    const at = T(), c = ph.choices.find(x => x.unit === u);
    if (!c) ph.choices.push({ unit: u, unit_order: ph.order.indexOf(u) + 1, combo, chosen_at: at, choice_ms: 40000, details_opened: [],
      changes: 0, switches: 0, history: [{ combo, at }] });
    else Object.assign(c, { combo, chosen_at: at, choice_ms: c.choice_ms + 5000, switches: c.switches + 1, history: c.history.concat([{ combo, at }]) });
    return e.post(b8('gc_progress', { progress: { furthest_unit: u, furthest_item: '', last_activity_at: at } }));
  };
  const u0 = ph.order[0], c1 = items8(u0, 1), c2 = items8(u0, 2);
  eqj('v9.4: set v8 has exactly 4 judgments in each combination of the first answer', [c1.length, c2.length], [4, 4]);
  pick(u0, 1);
  eqj('v9.4: after choosing C1 → ItemsTotal 4, ItemsDone 0, ItemsSwitched 0', counts(), [4, 0, 0, 0, 0]);
  answer(c1[0], 0); answer(c1[1], 1);
  eqj('v9.4: two judgments of C1 → ItemsDone 2, ItemsSwitched 0, RaterAgreeN 2', counts(), [4, 2, 0, 2, 2]);
  const rp = pick(u0, 2);
  ok('v9.4: the switch (gc_progress with the new choice) is answered ok', rp.ok && rp.backend === BACKEND, JSON.stringify(rp));
  eqj('v9.4: switched to C2 → GC_Choices row = C2; GC_Sessions counts drop to C2 at once (ItemsDone 0, ItemsSwitched 2)',
    [choiceRow(u0).ChosenCombo, ...counts()], [2, 4, 0, 2, 0, 0]);
  c2.forEach((m, k) => answer(m, k));
  eqj('v9.4: all four of C2 answered → ItemsDone 4, ItemsSwitched 2 (C1\'s two stay in GC_Judgments)',
    [...counts(), objs(e.SS, 'GC_Judgments').filter(x => x.SessionId === ph.sid).length], [4, 4, 2, 4, 4, 6]);
  // a late copy of the first choice (C1, earlier chosen_at) changes nothing
  const late = b8('gc_progress', { progress: {} });
  late.choices = late.choices.map(c => (c.unit === u0 ? Object.assign({}, c, { combo: 1, chosen_at: c.history[0].at }) : c));
  e.post(late);
  eqj('v9.4: a late copy of the earlier choice is ignored (GC_Choices C2, counts unchanged)', [choiceRow(u0).ChosenCombo, ...counts()], [2, 4, 4, 2, 4, 4]);
  pick(u0, 1);   // back to C1: its two answers are restored on the site; the server counts them again
  eqj('v9.4: back to C1 → ItemsDone 2 (C1\'s answers count again), ItemsSwitched 4', [choiceRow(u0).ChosenCombo, ...counts()], [1, 4, 2, 4, 2, 2]);
  const done = [];
  ph.order.forEach((u, ui) => {
    if (ui > 0) pick(u, 1 + (ui % 3));
    const c = ph.choices.find(x => x.unit === u).combo;
    items8(u, c).forEach((m, k) => { if (!(ui === 0 && k < 2)) answer(m, k); done.push(j8(m, k)); });
  });
  const fin = e.post(b8('gc_finish', { judgments: done, end_items: {}, overall_comment: '', session: { started_at: iso(0), finished_at: T(),
    total_active_ms: 1800000, total_wall_ms: 2400000, resumes: 0, send_failures: 0 } }));
  const S1 = sess();
  ok('v9.4: finished → completed, ItemsTotal 16, ItemsDone 16, ItemsSwitched 4, GC_Judgments 20 rows for the session',
    fin.ok && S1.Status === 'completed' && S1.ItemsTotal === 16 && S1.ItemsDone === 16 && S1.ItemsSwitched === 4 &&
    objs(e.SS, 'GC_Judgments').filter(x => x.SessionId === ph.sid).length === 20, JSON.stringify([fin, S1.Status, counts()]));
  eq('v9.4: GC_Sessions.Choices = the latest combination of every answer', S1.Choices,
    ph.order.map((u, i) => (i + 1) + ':' + u + '=C' + ph.choices.find(x => x.unit === u).combo).join(' > '));
  const raw = objs(e.SS, 'GC_Raw').map(x => String(x.Payload || x.RawJson || x.Body || JSON.stringify(x))).join('\n');
  ok('v9.4: switches and history reach GC_Raw (the request text)', /"switches":2/.test(raw) && /"history":\[/.test(raw));
  // the summary: [7-2]–[7-6] use the 16 judgments of the current choices; the note names the 4 left out; GC_Adjudication keeps them
  e.ctx.buildGcSummary(false);
  const SS = read(e.SS, 'GC_Summary') || [];
  const note = SS.map(r => String(r[0])).find(t => /조합을 바꾸면\(세트 v8~/.test(t)) || '';
  ok('v9.4: [7-2] note — a changed combination drops the earlier judgments: 4 left out (1 physician)', /이번 집계에서 뺀 판정 4건 \(전문의 1명/.test(note), note);
  const adj = objs(e.SS, 'GC_Adjudication');
  const adjN = m => (adj.find(x => x.SetId === 'v8' && x.ItemId === m.id) || {}).N;   // v7 and v8 share judgment ids
  ok('v9.4: GC_Adjudication keeps every answered judgment of the session (20 items with N = 1, C2\'s four included)',
    c2.every(m => adjN(m) === 1) && adj.filter(x => x.SetId === 'v8' && x.N > 0).length === 20,
    JSON.stringify([c2.map(adjN), adj.filter(x => x.SetId === 'v8' && x.N > 0).length, Object.keys(adj[0] || {}).slice(0, 4)]));
  // a v7 session (no switching) → ItemsSwitched 0; a session without a choice yet → blank
  const q = physician('칠세트', 'B');
  start7(e, q);
  eq('v9.4: a session without any choice → ItemsSwitched blank', (objs(e.SS, 'GC_Sessions').find(x => x.SessionId === q.sid) || {}).ItemsSwitched, '');
  choose(q, q.order[0], 1);
  judge(e, q, comboItems(q.order[0], 1)[0], { agree: true, at: T() }, 1);
  const sq = objs(e.SS, 'GC_Sessions').find(x => x.SessionId === q.sid) || {};
  eqj('v9.4: a v7 session with a choice → ItemsDone 1, ItemsSwitched 0', [sq.ItemsDone, sq.ItemsSwitched], [1, 0]);
})();

// =====================================================================
// 9) backend v9.4, review fixes (2026-12-07): (a) all six GC_Sessions counts with varied answers across a switch, a late judgment of the
//    combination left behind and the switch back; (b) choices ordered by PickChanges (a switch made after the device clock moved back is
//    taken, a late older copy is not); (c) gc_progress recounts only when a GC_Choices row changed (or ItemsSwitched is still blank);
//    (d) [7-2]–[7-6] split by set when judgments of two audit_check sets are present (v7 + v8, active v8)
// =====================================================================
(function v94fixes() {
  const V8 = setJson('v8');
  const PART8 = {};
  V8.parts.forEach(p => { PART8[p.id] = p; });
  const APP8 = '2026-12-07.gc-v8.0';
  let tick = 0;
  const T = () => iso(50000000 + 1000 * (++tick));
  const e = makeEnv({ active: 'v8' });
  const C = e.ctx;
  const ph = physician('세트비교', 'A', { set: 'v8' });
  const b8 = (action, extra) => Object.assign(base7(ph, action, extra), { app_version: APP8, data_version: V8.data_version });
  const st = e.post(b8('gc_start', { device: DEVICE }));
  ph.seq = st.seq_index; ph.order = PART8.A.sequences[st.seq_index].slice();
  const eqj = (name, got, want) => eq(name, JSON.stringify(got), JSON.stringify(want));
  const items8 = (u, c) => V8.units[u].items.filter(m => m.combo === c);
  const FLIP = v => (v === 'met' ? 'deducted' : 'met');
  const sent = [];   // { m, ra, aa, phys } in arrival order
  /** two-question judgment (site v8): question 1 = ra (false → the other verdict, reason 'criterion'), question 2 = aa */
  const j8 = (m, k, ra, aa) => {
    const phys = ra ? m.rater_verdict : FLIP(m.rater_verdict);
    return {
      item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1, patient: m.patient, combo: m.combo,
      question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category || '',
      rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected || '', ai_final: m.final,
      rater_agree: ra, rater_verdict_agree: ra, rater_reasons: ra ? [] : ['criterion'], rater_reasons_ko: [], rater_other: '',
      audit_agree: aa, audit_kind: kindOf(m), audit_reasons: aa ? [] : ['other'], audit_reasons_ko: [], audit_other: aa ? '' : '기타',
      agree: phys === m.final, phys_verdict: phys, comment: '', pre_audit_rater_agree: ra, pre_audit_phys_verdict: phys, consistency_note: '',
      answered_at: T(), item_ms: 30000, active_ms: 20000, ttfd_ms: 8000, reveal_ms: 9000, audit_ttfd_ms: 3000, changes: 0, visits: 1,
      ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: { criterion: true, full_answer: false, basis: false, patient: false },
      n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, kind: 'audit_check', base_id: m.base_id, cell: m.cell };
  };
  /** answer with the current choices (choicesSnap = an older copy of the choices, for a judgment queued before a switch) */
  const answer = (m, k, ra, aa, choicesSnap) => {
    const p = b8('gc_judgment', { judgment: j8(m, k, ra, aa) });
    if (choicesSnap) p.choices = choicesSnap.map(c => Object.assign({}, c));
    sent.push({ m, ra, aa, phys: ra ? m.rater_verdict : FLIP(m.rater_verdict) });
    return e.post(p);
  };
  const sess = () => objs(e.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid) || {};
  const choiceRow = u => objs(e.SS, 'GC_Choices').find(x => x.SessionId === ph.sid && x.UnitKey === u) || {};
  /** the site's lock / switch: a switch first taps another card (changes + 1), then 「조합 k로 바꾸기」 (switches + 1, history) */
  const pick = (u, combo, at) => {
    at = at || T();
    const c = ph.choices.find(x => x.unit === u);
    if (!c) ph.choices.push({ unit: u, unit_order: ph.order.indexOf(u) + 1, combo, chosen_at: at, choice_ms: 40000, details_opened: [],
      changes: 0, switches: 0, history: [{ combo, at }] });
    else Object.assign(c, { combo, chosen_at: at, choice_ms: c.choice_ms + 5000, changes: c.changes + 1, switches: c.switches + 1,
      history: c.history.concat([{ combo, at }]) });
    return e.post(b8('gc_progress', { progress: { furthest_unit: u, furthest_item: '', last_activity_at: at } }));
  };
  const current = () => sent.filter(x => { const c = ph.choices.find(y => y.unit === x.m.unit); return c && c.combo === x.m.combo; });
  const COLS = ['ItemsDone', 'ItemsSwitched', 'AgreeN', 'DisagreeN', 'RaterAgreeN', 'RaterDisagreeN', 'AuditAgreeN', 'AuditDisagreeN'];
  const want = () => {
    const cur = current(), n = cur.length, ag = cur.filter(x => x.phys === x.m.final).length;
    return [n, sent.length - n, ag, n - ag, cur.filter(x => x.ra).length, cur.filter(x => !x.ra).length,
      cur.filter(x => x.aa).length, cur.filter(x => !x.aa).length];
  };
  const got = () => { const s = sess(); return COLS.map(k => s[k]); };

  // (a) varied answers: C1 three judgments, switch to C2, two of C2, a late C1 judgment queued before the switch, back to C1
  const u0 = ph.order[0], c1 = items8(u0, 1), c2 = items8(u0, 2);
  pick(u0, 1);
  const snapC1 = ph.choices.map(c => Object.assign({}, c, { history: c.history.slice() }));
  answer(c1[0], 0, true, false); answer(c1[1], 1, false, true); answer(c1[2], 2, false, false);
  eqj('v9.4 fixes (a): C1 answered 3 (question 1 T/F/F, question 2 F/T/F) → ' + COLS.join(' · '), got(), want());
  eqj('v9.4 fixes (a): the hand count of the same state', got(), [3, 0, c1.slice(0, 3).filter((m, i) => (i === 0 ? m.rater_verdict : FLIP(m.rater_verdict)) === m.final).length,
    3 - c1.slice(0, 3).filter((m, i) => (i === 0 ? m.rater_verdict : FLIP(m.rater_verdict)) === m.final).length, 1, 2, 1, 2]);
  const sw = pick(u0, 2);
  ok('v9.4 fixes (a): the switch is answered ok', sw.ok && sw.backend === BACKEND, JSON.stringify(sw));
  eqj('v9.4 fixes (a): switched to C2 → every count drops to C2 (none yet), ItemsSwitched 3', got(), [0, 3, 0, 0, 0, 0, 0, 0]);
  answer(c2[0], 0, true, true); answer(c2[1], 1, false, true);
  eqj('v9.4 fixes (a): two of C2 answered → counts of C2 only', got(), want());
  const late = answer(c1[3], 3, true, false, snapC1);   // queued before the switch: its choices still say C1 (changes 0)
  ok('v9.4 fixes (a): a late C1 judgment is stored (GC_Judgments) and answered ok', late.ok &&
    objs(e.SS, 'GC_Judgments').some(x => x.SessionId === ph.sid && x.ItemId === c1[3].id), JSON.stringify(late));
  eqj('v9.4 fixes (a): …but its older choices do not undo the switch (GC_Choices C2, PickChanges 1) and it counts as switched',
    [choiceRow(u0).ChosenCombo, choiceRow(u0).PickChanges].concat(got()), [2, 1].concat(want()));
  eqj('v9.4 fixes (a): want() at that point = C2 two, switched 4', want().slice(0, 2), [2, 4]);
  pick(u0, 1);
  eqj('v9.4 fixes (a): back to C1 → the four C1 judgments count again (ItemsSwitched 2), every count recomputed', got(), want());
  eqj('v9.4 fixes (a): …= ItemsDone 4, ItemsSwitched 2', got().slice(0, 2), [4, 2]);

  // (b) the device clock moved back before a switch: the switch is taken (PickChanges 1 > 0); a late copy of the first choice is not
  const u1 = ph.order[1];
  const t1 = T();
  pick(u1, 1, t1);
  const back = iso(50000000 - 600000);   // 10 minutes before the first choice (and before every other time of this run)
  pick(u1, 3, back);
  eqj('v9.4 fixes (b): a switch whose chosen_at is earlier than the stored one (clock moved back) is taken: C3, PickChanges 1',
    [choiceRow(u1).ChosenCombo, choiceRow(u1).PickChanges, choiceRow(u1).ChosenAt], [3, 1, back]);
  const old = b8('gc_progress', { progress: {} });
  old.choices = old.choices.map(c => (c.unit === u1 ? Object.assign({}, c, { combo: 1, chosen_at: t1, changes: 0 }) : c));
  e.post(old);
  eqj('v9.4 fixes (b): a late copy of the first choice (later chosen_at, PickChanges 0) is ignored', [choiceRow(u1).ChosenCombo, choiceRow(u1).PickChanges], [3, 1]);
  eq('v9.4 fixes (b): GC_Sessions.Choices follows (answer 2 = C3)', (sess().Choices || '').split(' > ')[1], '2:' + u1 + '=C3');

  // (c) gc_progress recounts (reads GC_Judgments) only when a GC_Choices row changed, the session row is new, or ItemsSwitched is blank
  const orig = C.gcCounts_;
  let calls = 0;
  C.gcCounts_ = function () { calls++; return orig.apply(this, arguments); };
  const beacon = () => e.post(b8('gc_progress', { progress: { furthest_unit: 2, furthest_item: '', last_activity_at: T() } }));
  calls = 0; beacon(); beacon();
  eq('v9.4 fixes (c): two beacons with unchanged choices → no recount', calls, 0);
  const before = got();
  eqj('v9.4 fixes (c): …and the stored counts are kept', got(), before);
  calls = 0; pick(u1, 2);
  eq('v9.4 fixes (c): a beacon carrying a switch → one recount', calls, 1);
  calls = 0; answer(items8(u1, 2)[0], 0, true, true);
  ok('v9.4 fixes (c): a gc_judgment always recounts (gcUpsertSession_)', calls >= 1, String(calls));
  eqj('v9.4 fixes (c): counts after the judgment = current choices', got(), want());
  // a session row written before v9.4 (ItemsSwitched blank) is filled by the next beacon, then left alone
  const sh = e.SS.getSheetByName('GC_Sessions'), hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const rIdx = objs(e.SS, 'GC_Sessions').findIndex(x => x.SessionId === ph.sid) + 2, cSw = hdr.indexOf('ItemsSwitched') + 1;
  sh.getRange(rIdx, cSw).setValue('');
  calls = 0; beacon();
  eqj('v9.4 fixes (c): blank ItemsSwitched (a v9.3 row) → one recount fills it', [calls, sess().ItemsSwitched], [1, want()[1]]);
  calls = 0; beacon();
  eq('v9.4 fixes (c): …and the next beacon does not recount', calls, 0);
  C.gcCounts_ = orig;

  // (d) the same physician also answered on v7 (a session started before the switch, its answers delivered now): [7-2]–[7-6] by set
  const q = physician('세트비교', 'A');
  start7(e, q);
  const v7sent = [];
  q.order.slice(0, 2).forEach((u, ui) => {
    choose(q, u, 1 + ui, { at: T() });
    comboItems(u, 1 + ui).slice(0, 3).forEach((m, k) => {
      const a = { agree: k !== 1, code: 'other', explicit: m.rater_verdict, at: T() };
      judge(e, q, m, a, k + 1);
      v7sent.push({ m, aa: a.agree });
    });
  });
  // finish the v8 session's other answers so both sets have a full picture
  ph.order.slice(1).forEach(u => {
    const c = ph.choices.find(x => x.unit === u) || (pick(u, 1), ph.choices.find(x => x.unit === u));
    items8(u, c.combo).forEach((m, k) => { if (!sent.some(x => x.m.id === m.id)) answer(m, k, k !== 2, k % 2 === 0); });
  });
  C.buildGcSummary(false);
  const S = read(e.SS, 'GC_Summary') || [];
  const b72 = sec7(S, '[7-2] AI', '[7-3]'), rows72 = blockRows(b72);
  const CELL_KO = Object.fromEntries(C.GC_AC_CELLS.map(x => [x[0], x[1]]));
  const cats = [['major', CELL_KO.major, ['major']], ['minor-content', CELL_KO['minor-content'], ['minor-content']],
    ['minor-quote', CELL_KO['minor-quote'], ['minor-quote']], ['obj', '이의 전체 (✗ + △)', ['major', 'minor-content', 'minor-quote']]];
  ok('v9.4 fixes (d): [7-2] rows are split by set (v8 first = active, then v7); no unprefixed row',
    rows72.length > 0 && rows72.every(r => /^v[78] · /.test(String(r[0]))) && String(rows72[0][0]).startsWith('v8 · ') &&
    rows72.some(r => String(r[0]).startsWith('v7 · ')), JSON.stringify(rows72.map(r => r[0] + ' / ' + r[1]).slice(0, 6)));
  const cur8 = current();
  const bySet = { v8: cur8.map(x => ({ m: x.m, aa: x.aa })), v7: v7sent };
  let bad = [];
  ['v8', 'v7'].forEach(sid => {
    const models = [...new Set(Object.values(setJson(sid).units).map(u => u.model))];
    cats.forEach(([, label, cells]) => models.concat(['전체']).forEach(md => {
      const arr = bySet[sid].filter(x => cells.includes(x.m.cell) && (md === '전체' || x.m.model === md));
      const row = rows72.find(r => r[0] === sid + ' · ' + label && r[1] === md);
      const w = [arr.length, arr.length ? 1 : 0, arr.filter(x => x.aa).length];
      if (!row || row[2] !== w[0] || row[3] !== w[1] || row[4] !== w[2]) bad.push(sid + ' ' + label.slice(0, 6) + ' ' + md + ' want ' + w + ' got ' + (row ? row.slice(2, 5) : 'none'));
    }));
  });
  ok('v9.4 fixes (d): [7-2] per set × cell × model = that set\'s current judgments only (n, 전문의 n = 1, 동의 n)', !bad.length, bad.slice(0, 5).join(' | '));
  ok('v9.4 fixes (d): [7-2] note names the split', b72.some(r => /^※ \[7-2\]–\[7-6\] 은 세트별로 나눕니다 \(v8 · v7;/.test(String(r[0]))),
    JSON.stringify(b72.filter(r => /^※/.test(String(r[0]))).map(r => String(r[0]).slice(0, 60))));
  const pre = (id, next) => blockRows(sec7(S, id, next)).map(r => String(r[0]));
  const r73 = pre('[7-3]', '[7-4]'), r74 = pre('[7-4]', '[7-5]'), r76 = pre('[7-6]', null);
  const r75 = blockRows(sec7(S, '[7-5]', '[7-6]')).map(r => String(r[1]));
  ok('v9.4 fixes (d): [7-3], [7-4], [7-6] rows carry the set prefix (both sets); [7-5] groups too',
    [r73, r74, r76].every(rs => rs.length && rs.every(x => /^v[78] · /.test(x)) && rs.some(x => x.startsWith('v7 · ')) && rs.some(x => x.startsWith('v8 · '))) &&
    r75.some(x => x.startsWith('v8 · ')) && r75.some(x => x.startsWith('v7 · ')), JSON.stringify([r73.slice(0, 2), r74.slice(0, 2), r76.slice(0, 2), r75.slice(0, 4)]));
  const all74 = blockRows(sec7(S, '[7-4]', '[7-5]'));
  eqj('v9.4 fixes (d): [7-4] 전체 per set = that set\'s current judgment count', ['v8', 'v7'].map(sid => (all74.find(r => r[0] === sid + ' · 전체') || [])[1]),
    [cur8.length, v7sent.length]);
  // one set only → the v9.3 layout (no prefix): a fresh env with the v8 session alone
  const e1 = makeEnv({ active: 'v8' });
  const p1 = physician('한세트', 'B', { set: 'v8' });
  const b1 = (action, extra) => Object.assign(base7(p1, action, extra), { app_version: APP8, data_version: V8.data_version });
  const s1 = e1.post(b1('gc_start', { device: DEVICE }));
  p1.seq = s1.seq_index; p1.order = PART8.B.sequences[s1.seq_index].slice();
  p1.choices.push({ unit: p1.order[0], unit_order: 1, combo: 1, chosen_at: T(), choice_ms: 1000, details_opened: [], changes: 0 });
  items8(p1.order[0], 1).forEach((m, k) => e1.post(b1('gc_judgment', { judgment: Object.assign(j8(m, k, true, true), { unit_order: 1 }) })));
  e1.ctx.buildGcSummary(false);
  const rowsOne = blockRows(sec7(read(e1.SS, 'GC_Summary') || [], '[7-2] AI', '[7-3]'));
  ok('v9.4 fixes (d): with one audit_check set the [7-2] rows keep the v9.3 labels (no set prefix)',
    rowsOne.length > 0 && rowsOne.every(r => !/^v\d+ · /.test(String(r[0]))) && rowsOne[0][0] === CELL_KO.major, JSON.stringify(rowsOne.slice(0, 2).map(r => r.slice(0, 3))));
})();


// =====================================================================
// 10) backend v9.4, final review (2026-12-07): (a) a gc_progress that changes a choice marks the summary dirty (a beacon that changes
//     nothing does not); (b) a 「처음부터 다시 하기」 session's choice wins over the session it replaced even when its ChosenAt is earlier
//     (device clock moved back); (c) [7-1]: header 'n (선택)', '전문의 n' at the right end, totals per set when two audit_check sets have
//     choices (v7 + v8)
// =====================================================================
(function v94final() {
  const V8 = setJson('v8');
  const PART8 = {};
  V8.parts.forEach(p => { PART8[p.id] = p; });
  const APP8 = '2026-12-07.gc-v8.0';
  let tick = 0;
  const T = (base) => iso((base || 70000000) + 1000 * (++tick));
  const mk = (e, ph) => (action, extra) => Object.assign(base7(ph, action, extra), { app_version: APP8, data_version: V8.data_version });
  const j8 = (ph, m, k) => ({
    item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1, patient: m.patient, combo: m.combo,
    question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category || '',
    rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected || '', ai_final: m.final,
    rater_agree: true, rater_verdict_agree: true, rater_reasons: [], rater_reasons_ko: [], rater_other: '',
    audit_agree: true, audit_kind: kindOf(m), audit_reasons: [], audit_reasons_ko: [], audit_other: '',
    agree: m.rater_verdict === m.final, phys_verdict: m.rater_verdict, comment: '', pre_audit_rater_agree: true, pre_audit_phys_verdict: m.rater_verdict,
    consistency_note: '', answered_at: T(), item_ms: 30000, active_ms: 20000, ttfd_ms: 8000, reveal_ms: 9000, audit_ttfd_ms: 3000, changes: 0, visits: 1,
    ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: { criterion: true, full_answer: false, basis: false, patient: false },
    n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, kind: 'audit_check', base_id: m.base_id, cell: m.cell });
  const items8 = (u, c) => V8.units[u].items.filter(m => m.combo === c);
  const setPick = (ph, u, combo, at) => {
    const c = ph.choices.find(x => x.unit === u);
    if (!c) ph.choices.push({ unit: u, unit_order: ph.order.indexOf(u) + 1, combo, chosen_at: at, choice_ms: 40000, details_opened: [],
      changes: 0, switches: 0, history: [{ combo, at }] });
    else Object.assign(c, { combo, chosen_at: at, changes: c.changes + 1, switches: c.switches + 1, history: c.history.concat([{ combo, at }]) });
  };

  // (a) the dirty flag
  const e = makeEnv({ active: 'v8' });
  const ph = physician('더티', 'A', { set: 'v8' });
  const b = mk(e, ph);
  const st = e.post(b('gc_start', { device: DEVICE }));
  ph.seq = st.seq_index; ph.order = PART8.A.sequences[st.seq_index].slice();
  const u0 = ph.order[0];
  setPick(ph, u0, 1, T());
  e.post(b('gc_progress', { progress: { furthest_unit: 1 } }));
  items8(u0, 1).forEach((m, k) => e.post(b('gc_judgment', { judgment: j8(ph, m, k) })));
  e.ctx.buildGcSummary(false);
  delete e.props.GC_SUMMARY_DIRTY;
  e.post(b('gc_progress', { progress: { furthest_unit: 1 } }));
  ok('v9.4 final (a): a beacon that changes no choice leaves the summary clean', !('GC_SUMMARY_DIRTY' in e.props), JSON.stringify(e.props.GC_SUMMARY_DIRTY));
  setPick(ph, u0, 2, T());
  e.post(b('gc_progress', { progress: { furthest_unit: 1 } }));
  eq('v9.4 final (a): a switch (gc_progress with a changed choice) marks the summary dirty', e.props.GC_SUMMARY_DIRTY, '1');
  delete e.props.GC_SUMMARY_DIRTY;
  const tp = physician('더티테스트', 'A', { set: 'v8', test: true });
  const bt = mk(e, tp);
  const stt = e.post(bt('gc_start', { device: DEVICE }));
  tp.seq = stt.seq_index; tp.order = PART8.A.sequences[stt.seq_index].slice();
  setPick(tp, tp.order[0], 3, T());
  e.post(bt('gc_progress', { progress: { furthest_unit: 1 } }));
  ok('v9.4 final (a): a test session\'s switch does not mark it', !('GC_SUMMARY_DIRTY' in e.props), JSON.stringify(e.props.GC_SUMMARY_DIRTY));

  // (b) restart with an earlier device clock: S1 chooses C1 at t+1000 s and answers; S2 (RestartOf S1, same physician) chooses C2 at t
  const f = makeEnv({ active: 'v8' });
  const s1 = physician('시계', 'A', { set: 'v8' });
  const bs1 = mk(f, s1);
  const r1 = f.post(bs1('gc_start', { device: DEVICE }));
  s1.seq = r1.seq_index; s1.order = PART8.A.sequences[r1.seq_index].slice();
  const w0 = s1.order[0];
  setPick(s1, w0, 1, iso(80000000 + 1000000));
  items8(w0, 1).forEach((m, k) => f.post(bs1('gc_judgment', { judgment: Object.assign(j8(s1, m, k), { answered_at: iso(80000000 + 1001000 + k) }) })));
  const s2 = Object.assign(physician('시계', 'A', { set: 'v8' }), { evId: s1.evId, dev: s1.dev, restartOf: s1.sid });
  const bs2 = mk(f, s2);
  const r2 = f.post(bs2('gc_start', { device: DEVICE }));
  s2.seq = r2.seq_index; s2.order = PART8.A.sequences[r2.seq_index].slice();
  setPick(s2, w0, 2, iso(80000000));
  s2.choices[0].unit_order = s2.order.indexOf(w0) + 1;
  items8(w0, 2).forEach((m, k) => f.post(bs2('gc_judgment', { judgment: Object.assign(j8(s2, m, k), { answered_at: iso(80000000 + 1000 + k) }) })));
  f.ctx.buildGcSummary(false);
  const Sf = read(f.SS, 'GC_Summary') || [];
  const b71f = sec7(Sf, '[7-1]', '[7-2]'), h71 = b71f[1] || [];
  const rowW = blockRows(b71f).find(r => r[1] === w0) || [];
  const i1 = h71.indexOf('조합 1 n'), i2 = h71.indexOf('조합 2 n');
  ok('v9.4 final (b): [7-1] counts the restarted session\'s C2 although its ChosenAt is earlier (clock moved back)',
    rowW[3] === 1 && rowW[i2] === 1 && rowW[i1] === 0, JSON.stringify([h71.slice(0, 8), rowW.slice(0, 8)]));
  const b74f = blockRows(sec7(Sf, '[7-4]', '[7-5]'));
  const tot74 = b74f.find(r => r[0] === '전체') || [];
  eq('v9.4 final (b): [7-4] 전체 n = the restarted session\'s 4 judgments (C2)', tot74[1], 4);

  // (c) [7-1] header and the per-set totals: one physician with a v7 session (2 answers chosen) and a v8 session (4 answers)
  const g = makeEnv({ active: 'v8' });
  const p8 = physician('두세트', 'A', { set: 'v8' });
  const bp8 = mk(g, p8);
  const r8 = g.post(bp8('gc_start', { device: DEVICE }));
  p8.seq = r8.seq_index; p8.order = PART8.A.sequences[r8.seq_index].slice();
  p8.order.forEach((u, k) => setPick(p8, u, 1 + (k % 3), T()));
  g.post(bp8('gc_progress', { progress: { furthest_unit: 4 } }));
  const p7 = Object.assign(physician('두세트', 'A'), { evId: p8.evId, dev: p8.dev });
  start7(g, p7);
  p7.order.slice(0, 2).forEach((u, ui) => choose(p7, u, 1 + ui, { at: T() }));
  g.post(base7(p7, 'gc_progress', { progress: { furthest_unit: 2 } }));
  // judgments of both sets (the first answer's chosen combination each), so that [7-2]–[7-6] hold v8 and v7
  items8(p8.order[0], 1).forEach((m, k) => g.post(bp8('gc_judgment', { judgment: j8(p8, m, k) })));
  comboItems(p7.order[0], 1).forEach((m, k) => judge(g, p7, m, { agree: true, at: T() }, k + 1));
  g.ctx.buildGcSummary(false);
  const Sg = read(g.SS, 'GC_Summary') || [];
  const b71 = sec7(Sg, '[7-1]', '[7-2]'), hd = b71[1] || [], rows = blockRows(b71);
  const hdN = hd.filter(x => x !== ''), iPh = hd.indexOf('전문의 n');
  ok('v9.4 final (c): [7-1] header: column 4 \'n (선택)\', last (non-blank) column \'전문의 n\'',
    hd[3] === 'n (선택)' && iPh === hdN.length - 1 && hdN[hdN.length - 1] === '전문의 n', JSON.stringify(hd));
  const tot = sid => rows.find(r => r[0] === sid + ' · 전체' && r[1] === '' && r[2] === '') || [];
  eqj71('v9.4 final (c): totals per set — v8 · 전체 n 4 (1 physician), v7 · 전체 n 2 (1 physician)',
    [tot('v8')[3], tot('v8')[iPh], tot('v7')[3], tot('v7')[iPh]], [4, 1, 2, 1]);
  ok('v9.4 final (c): no pooled \'전체\' row when two sets have choices', !rows.some(r => r[0] === '전체'), JSON.stringify(rows.map(r => r[0]).filter((x, i, a) => a.indexOf(x) === i)));
  const m8 = rows.filter(r => r[0] === 'v8 · 전체' && r[1] === '(모델별)').map(r => r[2]).sort();
  const want8 = [...new Set(p8.order.map(u => V8.units[u].model))].sort();
  eqj71('v9.4 final (c): v8 · 전체 (모델별) = the v8 Part\'s models only', m8, want8);
  const perAns = rows.filter(r => /Part A$/.test(String(r[0])) && r[1] && r[1] !== '(Part 전체)');
  const chosen7 = p7.order.slice(0, 2);
  ok('v9.4 final (c): an answer\'s row: n = 전문의 n (1 when chosen; a v7 answer nobody chose yet: 0 and 0)',
    perAns.length === 8 && perAns.every(r => {
      const want = /^v8/.test(r[0]) || chosen7.indexOf(r[1]) >= 0 ? 1 : 0;
      return r[3] === want && r[iPh] === want;
    }), JSON.stringify(perAns.map(r => [r[0], r[1], r[3], r[iPh]])));
  // (d) the sampling-design notes of [7-3] / [7-5]: the numbers in GC_AC_DESIGN_ = cases/sets/<id>.json; one sentence per set in the sheet
  const DES = g.ctx.GC_AC_DESIGN_ || {};
  ['v7', 'v8'].forEach(sid => {
    const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'cases', 'sets', sid + '.json'), 'utf8')).gc.sampling.strata;
    const z = { ok: [0, 0], obj: [0, 0] }, under = [];
    Object.keys(st).forEach(pt => Object.keys(st[pt]).forEach(u => Object.keys(st[pt][u]).forEach(c => Object.keys(st[pt][u][c]).forEach(cell => {
      const v = st[pt][u][c][cell], k = /-ok$/.test(cell) ? 'ok' : 'obj';
      if (v.N > 0 && v.n === 0) { z[k][0]++; z[k][1] += v.N; }
      if (cell === 'major' && v.n < v.N) under.push(u + ' ' + c + ' ' + v.n + '/' + v.N);
    }))));
    eqj71('v9.4 final (d): ' + sid + ' design note — unsampled ✓ / objection strata [strata, judgments] = cases/sets/' + sid + '.json',
      [DES[sid] && DES[sid].zeroOk, DES[sid] && DES[sid].zeroObj], [z.ok, z.obj]);
    const txt = (DES[sid] && DES[sid].obj) || '';
    ok('v9.4 final (d): ' + sid + ' design note — ✗ not a census exactly where the set says so (' + (under.join(', ') || 'none') + ')',
      under.length ? under.every(x => txt.indexOf(x.split(' ')[0]) >= 0) && txt.indexOf('5건 중 3건') >= 0 && under.every(x => / 3\/5$/.test(x))
        : /모두\(최대 6건, 가중치 1\)/.test(txt), txt);
  });
  const notes = Sg.map(r => r.join(' ')).filter(x => /한 건도 뽑히지 않은/.test(x));
  ok('v9.4 final (d): [7-3] note: one sentence per set (v8 first) — v8: 12 ✓ strata (216), v7: none',
    notes.some(x => x.indexOf('v8: ✓ 는 조합마다 4건에서 이의 수를 뺀 만큼') >= 0 && x.indexOf('✓ 층 12개(판정 216건)') >= 0 && x.indexOf('v7: ✓ 는 조합마다 두 칸') >= 0 &&
      x.indexOf('v8: ') < x.indexOf('v7: ')), JSON.stringify(notes.map(x => x.slice(0, 120))));
  ok('v9.4 final (d): [7-5] note: v8 17 strata (226), v7 1 stratum (3); no v7-only wording',
    notes.some(x => x.indexOf('층 17개(판정 226건)') >= 0 && x.indexOf('층 1개(판정 3건)') >= 0) &&
      !Sg.some(r => r.join(' ').indexOf('cases/sets/v7.json') >= 0), JSON.stringify(notes.map(x => x.slice(-160))));
  const h = makeEnv({ active: 'v8' });
  h.ctx.buildGcSummary(false);
  const Sh = (read(h.SS, 'GC_Summary') || []).map(r => r.join(' '));
  ok('v9.4 final (d): with no answers yet the notes describe the active set only (v8, no set prefix)',
    Sh.some(x => x.indexOf('✓ 는 조금만 뽑으므로') >= 0 && x.indexOf('✓ 는 조합마다 4건에서 이의 수를 뺀 만큼') >= 0 && x.indexOf('v8: ') < 0 && x.indexOf('v7: ') < 0 &&
      x.indexOf('두 칸(AI 채점 감점 · 충족)') < 0),
    JSON.stringify(Sh.filter(x => /조금만 뽑으므로/.test(x)).map(x => x.slice(0, 200))));
  // (f) the same rule for judgments (G.counted, gc_newerRow_): S1 answers C1's 4 judgments agreeing with the AI rater (device clock
  //     late); its restart S2 (same physician) picks C1 again and answers the same 4 disagreeing, with an earlier clock → S2's answers
  const k = makeEnv({ active: 'v8' });
  const q1 = physician('시계판정', 'A', { set: 'v8' });
  const bq1 = mk(k, q1);
  const rq1 = k.post(bq1('gc_start', { device: DEVICE }));
  q1.seq = rq1.seq_index; q1.order = PART8.A.sequences[rq1.seq_index].slice();
  const x0 = q1.order[0];
  setPick(q1, x0, 1, iso(90000000 + 1000000));
  items8(x0, 1).forEach((m, i) => k.post(bq1('gc_judgment', { judgment: Object.assign(j8(q1, m, i), { answered_at: iso(90000000 + 1001000 + i) }) })));
  const q2 = Object.assign(physician('시계판정', 'A', { set: 'v8' }), { evId: q1.evId, dev: q1.dev, restartOf: q1.sid });
  const bq2 = mk(k, q2);
  const rq2 = k.post(bq2('gc_start', { device: DEVICE }));
  q2.seq = rq2.seq_index; q2.order = PART8.A.sequences[rq2.seq_index].slice();
  setPick(q2, x0, 1, iso(90000000));
  const flip = v => (v === 'met' ? 'deducted' : 'met');
  items8(x0, 1).forEach((m, i) => k.post(bq2('gc_judgment', { judgment: Object.assign(j8(q2, m, i), {
    answered_at: iso(90000000 + 1000 + i), rater_agree: false, rater_verdict_agree: false, phys_verdict: flip(m.rater_verdict),
    pre_audit_rater_agree: false, pre_audit_phys_verdict: flip(m.rater_verdict), agree: flip(m.rater_verdict) === m.final }) })));
  k.ctx.buildGcSummary(false);
  const Sk = read(k.SS, 'GC_Summary') || [];
  const b74k = sec7(Sk, '[7-4]', '[7-5]'), h74 = b74k[1] || [], t74 = blockRows(b74k).find(r => r[0] === '전체') || [];
  const iq = h74.indexOf('질문 1 (AI 채점) 동의 n');
  ok('v9.4 final (f): a restart\'s re-answers win over the replaced session\'s although answered earlier by the device clock ([7-4] 전체: n 4, 질문 1 동의 0)',
    t74[1] === 4 && iq > 0 && t74[iq] === 0, JSON.stringify([h74.slice(0, 3), t74.slice(0, 3), iq, t74[iq]]));
  function eqj71(name, got, want) { eq(name, JSON.stringify(got), JSON.stringify(want)); }
})();

// =====================================================================
// 11) backend v9.5 (set v9, PI 2026-12-09): P051 × 2 models per Part, 8 judgments per combination; the cells are major / met-minor /
//     notmet-minor / met-ok / notmet-ok (△ split by the AI rater's verdict). A v9 session stores like a v8 one (ItemsTotal 16, counts of
//     the current choice); [7-2]–[7-6] list the v9 cells only (no △ 내용 / △ 인용 rows), with v8 judgments present split by set (each
//     set its own cells); the v9 design note = cases/sets/v9.json (no unsampled stratum); embedded GC_ITEMS unchanged in shape
// =====================================================================
(function v95() {
  const V9 = setJson('v9'), V8 = setJson('v8');
  const PART9 = {}, PART8 = {};
  V9.parts.forEach(p => { PART9[p.id] = p; });
  V8.parts.forEach(p => { PART8[p.id] = p; });
  const APP9 = '2026-12-09.gc-v9.0', APP8 = '2026-12-07.gc-v8.0';
  let tick = 0;
  const T = () => iso(70000000 + 1000 * (++tick));
  const eqj = (name, got, want) => eq(name, JSON.stringify(got), JSON.stringify(want));
  const CELLS9 = ['major', 'met-minor', 'notmet-minor', 'met-ok', 'notmet-ok'];
  const LAB = { major: '✗ 판정 보정', 'minor-content': '△ 내용 오류 (사유 부족 · 답변 내용 오독 · 환자 사실 오류)', 'minor-quote': '△ 인용 불일치',
    'met-minor': '△ 미세한 오류 · AI 채점 감점', 'notmet-minor': '△ 미세한 오류 · AI 채점 감점 없음',
    'met-ok': '✓ 문제 없음 · AI 채점 Met (−1) = 감점', 'notmet-ok': '✓ 문제 없음 · AI 채점 Not met (0) = 충족' };
  // the data: every v9 item is one of the five v9 cells, 8 per answer × combination
  const all9 = [].concat(...Object.values(V9.units).map(u => u.items));
  ok('v9.5: set v9 items carry only the v9 cells', all9.length === 96 && all9.every(m => CELLS9.indexOf(m.cell) >= 0),
    JSON.stringify([all9.length, [...new Set(all9.map(m => m.cell))]]));
  ok('v9.5: set v9 has 8 judgments in every answer × combination', Object.values(V9.units).every(u => [1, 2, 3].every(c => u.items.filter(m => m.combo === c).length === 8)), '');
  const j9 = (ph, m, k, ra, aa) => ({
    item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1, patient: m.patient, combo: m.combo,
    question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category || '',
    rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected || '', ai_final: m.final,
    rater_agree: ra, rater_verdict_agree: ra, rater_reasons: ra ? [] : ['criterion'], rater_reasons_ko: [], rater_other: '',
    audit_agree: aa, audit_kind: kindOf(m), audit_reasons: aa ? [] : ['other'], audit_reasons_ko: [], audit_other: aa ? '' : '기타',
    agree: (ra ? m.rater_verdict : NEG(m.rater_verdict)) === m.final, phys_verdict: ra ? m.rater_verdict : NEG(m.rater_verdict), comment: '',
    pre_audit_rater_agree: ra, pre_audit_phys_verdict: ra ? m.rater_verdict : NEG(m.rater_verdict), consistency_note: '', answered_at: T(),
    item_ms: 30000, active_ms: 20000, ttfd_ms: 8000, reveal_ms: 9000, audit_ttfd_ms: 3000, changes: 0, visits: 1,
    ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: { criterion: true, full_answer: false, basis: false, patient: false, cites: 1, indep: 1 },
    n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, kind: 'audit_check', base_id: m.base_id, cell: m.cell });
  const mk = (e, ph, app, data) => (action, extra) => Object.assign(base7(ph, action, extra), { app_version: app, data_version: data.data_version });
  const pick = (e, b, ph, u, combo) => {
    const at = T(), c = ph.choices.find(x => x.unit === u);
    if (!c) ph.choices.push({ unit: u, unit_order: ph.order.indexOf(u) + 1, combo, chosen_at: at, choice_ms: 40000, details_opened: [],
      changes: 0, switches: 0, history: [{ combo, at }] });
    else Object.assign(c, { combo, chosen_at: at, switches: c.switches + 1, history: c.history.concat([{ combo, at }]) });
    return e.post(b('gc_progress', { progress: { furthest_unit: u, furthest_item: '', last_activity_at: at } }));
  };
  /** one full Part: combination per answer from plan; answers ra = (k % 3 !== 1), aa = (k % 4 !== 2) */
  const runPart = (e, ph, b, data, partOf, plan) => {
    const st = e.post(b('gc_start', { device: DEVICE }));
    ph.seq = st.seq_index; ph.order = partOf[ph.part].sequences[st.seq_index].slice();
    const done = [];
    ph.order.forEach((u, ui) => {
      pick(e, b, ph, u, plan(u, ui));
      data.units[u].items.filter(m => m.combo === plan(u, ui)).forEach((m, k) => {
        const jj = j9(ph, m, done.length, k % 3 !== 1, k % 4 !== 2);
        e.post(b('gc_judgment', { judgment: jj }));
        done.push(jj);
      });
    });
    const fin = e.post(b('gc_finish', { judgments: done, end_items: {}, overall_comment: '', session: { started_at: iso(0), finished_at: T(),
      total_active_ms: 1800000, total_wall_ms: 2400000, resumes: 0, send_failures: 0 } }));
    return { st, fin, done };
  };
  // (a) a v9 Part A session (active v9) and a v9 Part B session
  const e = makeEnv({ active: 'v9' });
  const pa = physician('구판정A', 'A', { set: 'v9' }), pb = physician('구판정B', 'B', { set: 'v9' });
  const ra = runPart(e, pa, mk(e, pa, APP9, V9), V9, PART9, (u, ui) => 1 + ui);
  const rb = runPart(e, pb, mk(e, pb, APP9, V9), V9, PART9, (u, ui) => 3 - ui);
  const sA = objs(e.SS, 'GC_Sessions').find(x => x.SessionId === pa.sid) || {};
  ok('v9.5: a v9 Part A session starts on the v9 data (order = one of the Part\'s sequences) and finishes',
    ra.st.ok && ra.st.backend === BACKEND && PART9.A.sequences.some(q => JSON.stringify(q) === JSON.stringify(pa.order)) && ra.fin.ok, JSON.stringify([ra.st, ra.fin]));
  eqj('v9.5: GC_Sessions of a v9 session: SetId v9, Kind audit_check, completed, ItemsTotal 16, ItemsDone 16, ItemsSwitched 0, ChoicesN 2',
    [sA.SetId, sA.Kind, sA.Status, sA.ItemsTotal, sA.ItemsDone, sA.ItemsSwitched, sA.ChoicesN], ['v9', 'audit_check', 'completed', 16, 16, 0, 2]);
  const JA = objs(e.SS, 'GC_Judgments').filter(x => x.SessionId === pa.sid);
  ok('v9.5: 16 GC_Judgments rows of the v9 session with SetId v9, Kind audit_check, VerdictSource q1 and the v9 cell / stratum',
    JA.length === 16 && JA.every(x => x.SetId === 'v9' && x.Kind === 'audit_check' && x.VerdictSource === 'q1' && CELLS9.indexOf(x.Stratum) >= 0),
    JSON.stringify(JA.slice(0, 2).map(x => [x.SetId, x.Kind, x.VerdictSource, x.Stratum])));
  const nCh = objs(e.SS, 'GC_Choices').filter(x => x.SessionId === pa.sid);
  eqj('v9.5: GC_Choices rows of the v9 session (ItemsInCombo 8 each)', nCh.map(x => [x.UnitKey, x.ChosenCombo, x.ItemsInCombo]),
    pa.order.map((u, ui) => [u, 1 + ui, 8]));
  e.ctx.buildGcSummary(false);
  const S9 = read(e.SS, 'GC_Summary') || [];
  const lab = (blk) => [...new Set(blockRows(blk).map(r => String(r[0])))];
  const b72 = sec7(S9, '[7-2]', '[7-3]');
  eqj('v9.5: [7-2] rows (active v9 only) = the v9 objection cells + 이의 전체 (no △ 내용 / △ 인용)', lab(b72),
    [LAB.major, LAB['met-minor'], LAB['notmet-minor'], '이의 전체 (✗ + △)']);
  const b74 = sec7(S9, '[7-4]', '[7-5]');
  const l74 = lab(b74);
  eqj('v9.5: [7-4] rows start with the five v9 cells, then 이의 전체 · ✓ 전체 · 전체', l74.slice(0, 8),
    CELLS9.map(c => LAB[c]).concat(['이의 전체 (✗ + △)', '✓ 전체', '전체']));
  // numbers: [7-4] n per cell = the judgments answered in that cell (both sessions, one physician each)
  const done9 = ra.done.concat(rb.done);
  const rows74 = blockRows(b74);
  const bad74 = CELLS9.filter(c => {
    const r = rows74.find(x => x[0] === LAB[c]) || [];
    const arr = done9.filter(j => j.cell === c), f = arr.filter(j => j.phys_verdict === j.ai_final).length;
    return r[1] !== arr.length || r[3] !== f;
  });
  ok('v9.5: [7-4] n and Agree n per v9 cell = the answered judgments of that cell', !bad74.length,
    JSON.stringify(bad74.map(c => [c, (rows74.find(x => x[0] === LAB[c]) || []).slice(0, 4), done9.filter(j => j.cell === c).length])));
  const b72r = blockRows(b72);
  const bad72 = ['major', 'met-minor', 'notmet-minor'].filter(c => {
    const r = b72r.find(x => x[0] === LAB[c] && x[1] === '전체') || [];
    const arr = done9.filter(j => j.cell === c), a = arr.filter(j => j.audit_agree).length;
    return r[2] !== arr.length || r[4] !== a;
  });
  ok('v9.5: [7-2] 전체 rows: n and 동의 n per v9 objection cell', !bad72.length, JSON.stringify(bad72));
  const reasons = S9.filter(r => /^\[7-2\] \(이어서\)/.test(String(r[0])));
  ok('v9.5: [7-2] (이어서) title present', reasons.length === 1, '');
  const b76 = sec7(S9, '[7-6]', '[8]');
  ok('v9.5: [7-6] rows use the v9 cells (no △ 내용 / △ 인용)', lab(b76).indexOf(LAB['notmet-minor']) >= 0 && lab(b76).indexOf(LAB['minor-quote']) < 0 &&
    lab(b76).indexOf(LAB['minor-content']) < 0, JSON.stringify(lab(b76)));
  const b75 = S9.slice(S9.findIndex(r => /^\[7-5\]/.test(String(r[0]))));
  const r75 = b75.filter(r => String(r[1]) === LAB['met-minor'] || String(r[1]) === LAB['minor-quote']).map(r => r[1]);
  ok('v9.5: [7-5] time rows per v9 cell (met-minor present, minor-quote absent)', r75.indexOf(LAB['met-minor']) >= 0 && r75.indexOf(LAB['minor-quote']) < 0, JSON.stringify([...new Set(r75)]));
  // the design note: v9's numbers = cases/sets/v9.json (no unsampled stratum)
  const DES = e.ctx.GC_AC_DESIGN_ || {};
  const st9 = JSON.parse(fs.readFileSync(path.join(ROOT, 'cases', 'sets', 'v9.json'), 'utf8')).gc.sampling.strata;
  const z = { ok: [0, 0], obj: [0, 0] }, under = [];
  Object.keys(st9).forEach(pt => Object.keys(st9[pt]).forEach(u => Object.keys(st9[pt][u]).forEach(c => Object.keys(st9[pt][u][c]).forEach(cell => {
    const v = st9[pt][u][c][cell], k = /-ok$/.test(cell) ? 'ok' : 'obj';
    if (v.N > 0 && v.n === 0) { z[k][0]++; z[k][1] += v.N; }
    if (cell === 'major' && v.n < v.N) under.push(u + ' ' + c);
  }))));
  eqj('v9.5: v9 design note — unsampled ✓ / objection strata = cases/sets/v9.json', [DES.v9 && DES.v9.zeroOk, DES.v9 && DES.v9.zeroObj], [z.ok, z.obj]);
  ok('v9.5: v9 design note — ✗ is a census in every combination (as the note says)', !under.length && /✗\(판정이 갈린 곳\)는 조합마다 모두\(가중치 1\)/.test((DES.v9 || {}).obj || ''), JSON.stringify(under));
  ok('v9.5: [7-3] note names the v9 design (no set prefix with one set)', S9.some(r => String(r[0]).indexOf('✓ 는 조합마다 8건에서 ✗ · △ 수를 뺀 만큼') >= 0 &&
    String(r[0]).indexOf('v9: ') < 0 && String(r[0]).indexOf('한 건도 뽑히지 않은 ✓ 층은 없습니다') >= 0), '');
  // codebook: Stratum lists the v9 cells
  const stratum = (read(e.SS, 'GC_Codebook') || []).find(r => r[0] === 'GC_Judgments' && r[1] === 'Stratum') || [];
  ok('v9.5: GC_Codebook GC_Judgments.Stratum names the v9 cells', JSON.stringify(stratum).indexOf('v9: major · met-minor · notmet-minor') >= 0, JSON.stringify(stratum).slice(0, 200));
  // (b) v8 + v9 judgments (active v9): split by set, each set its own cells
  const e2 = makeEnv({ active: 'v9' });
  const p8 = physician('팔세트', 'A', { set: 'v8' }), p9 = physician('구세트', 'A', { set: 'v9' });
  runPart(e2, p8, mk(e2, p8, APP8, V8), V8, PART8, (u, ui) => 1 + (ui % 3));
  runPart(e2, p9, mk(e2, p9, APP9, V9), V9, PART9, (u, ui) => 1 + ui);
  e2.ctx.buildGcSummary(false);
  const S2 = read(e2.SS, 'GC_Summary') || [];
  const l72 = lab(sec7(S2, '[7-2]', '[7-3]'));
  ok('v9.5: v8 + v9 → [7-2] split by set: v9 rows = v9 cells, v8 rows = v8 cells (v9 first: the active set)',
    l72[0] === 'v9 · ' + LAB.major && l72.indexOf('v9 · ' + LAB['notmet-minor']) >= 0 && l72.indexOf('v9 · ' + LAB['minor-quote']) < 0 &&
    l72.indexOf('v8 · ' + LAB['minor-content']) >= 0 && l72.indexOf('v8 · ' + LAB['notmet-minor']) < 0 && l72.indexOf('v8 · ' + LAB['met-minor']) < 0,
    JSON.stringify(l72));
  const l74b = lab(sec7(S2, '[7-4]', '[7-5]'));
  ok('v9.5: v8 + v9 → [7-4]: v9 · the five v9 cells, v8 · the five v8 cells', CELLS9.every(c => l74b.indexOf('v9 · ' + LAB[c]) >= 0) &&
    ['major', 'minor-content', 'minor-quote', 'met-ok', 'notmet-ok'].every(c => l74b.indexOf('v8 · ' + LAB[c]) >= 0) &&
    l74b.indexOf('v9 · ' + LAB['minor-quote']) < 0 && l74b.indexOf('v8 · ' + LAB['met-minor']) < 0, JSON.stringify(l74b));
  // (c) a v8-only world (active v8): the tables keep exactly the v8 rows of backend v9.4
  const e3 = makeEnv({ active: 'v8' });
  const q8 = physician('팔만', 'A', { set: 'v8' });
  runPart(e3, q8, mk(e3, q8, APP8, V8), V8, PART8, (u, ui) => 1 + (ui % 3));
  e3.ctx.buildGcSummary(false);
  const S3 = read(e3.SS, 'GC_Summary') || [];
  eqj('v9.5: active v8, v8 judgments only → [7-2] rows as backend v9.4 (✗ · △ 내용 · △ 인용 · 이의 전체)', lab(sec7(S3, '[7-2]', '[7-3]')),
    [LAB.major, LAB['minor-content'], LAB['minor-quote'], '이의 전체 (✗ + △)']);
  eqj('v9.5: active v8 → [7-4] the five v8 cells first', lab(sec7(S3, '[7-4]', '[7-5]')).slice(0, 5),
    ['major', 'minor-content', 'minor-quote', 'met-ok', 'notmet-ok'].map(c => LAB[c]));
})();

// 10e) instrument strings: every one fits the backend's 300 characters (gas/gc/gc.gs short_(…, 300)); set v8 has its own (ak8), v7 keeps ak7
(function instrumentStrings() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gc', 'gc-config.js'), 'utf8'), ctx);
  const IV = (ctx.window.GC_CONFIG || {}).INSTRUMENT_VERSIONS || {};
  const long = Object.keys(IV).filter(k => String(IV[k]).length > 300);
  ok('10e: every INSTRUMENT_VERSIONS string ≤ 300 characters (backend keeps 300)', !long.length && Object.keys(IV).length >= 8, JSON.stringify(long));
  ok('10e: ak8 (set v8) differs from ak7 (set v7) and names v8', !!IV.ak8 && IV.ak8 !== IV.ak7 && /validation v8 /.test(IV.ak8) && /v7\.1 /.test(IV.ak7), IV.ak8);
  const gcjs = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  ok('10e: gc.js picks ak9 for the v9 screen (isAK9), ak8 for the v8 screen (isAK8), else ak7',
    /sk === 'audit_check' \? \(isMod\(\) && V\.ak11 \? 'ak11' : isAK9\(\) && V\.ak9 \? 'ak9' : isAK8\(\) && V\.ak8 \? 'ak8' : 'ak7'\)/.test(gcjs), '');
  ok('10e: ak11 (set v11, modular) differs from ak9 and names v11', !!IV.ak11 && IV.ak11 !== IV.ak9 && /validation v11 /.test(IV.ak11), IV.ak11);
  ok('10e: ak9 (set v9) differs from ak8 and names v9', !!IV.ak9 && IV.ak9 !== IV.ak8 && /validation v9 /.test(IV.ak9), IV.ak9);
})();


// =====================================================================
// 11) backend v9.6 (set v11, PI 2026-12-09, modular flow): the physician evaluates one combination of an answer and may evaluate more —
//     GC_Choices has one row per evaluated combination (Flow = mod), GC_Sessions counts every evaluated combination, [7-1] counts the
//     first-chosen combination, [7-2]–[7-6] include every evaluated combination's judgments
// =====================================================================
(function v96mod() {
  const V = setJson('v11');
  const PART = {};
  V.parts.forEach(p => { PART[p.id] = p; });
  const APP = '2026-12-21.gc-v11.6';
  let tick = 0;
  const T = () => iso(70000000 + 1000 * (++tick));
  const e = makeEnv({ active: 'v11' });
  const ph = physician('모듈형', 'A', { set: 'v11' });
  const bm = (action, extra) => Object.assign(base7(ph, action, extra), { app_version: APP, data_version: V.data_version, flow: 'mod' });
  const st = e.post(bm('gc_start', { device: DEVICE }));
  ph.seq = st.seq_index; ph.order = PART.A.sequences[st.seq_index].slice();
  ok('v9.6: a v11 Part A session starts on the v11 data', st.ok && st.backend === BACKEND && PART.A.sequences.some(q => JSON.stringify(q) === JSON.stringify(ph.order)), JSON.stringify(st));
  const eqj = (name, got, want) => eq(name, JSON.stringify(got), JSON.stringify(want));
  const items = (u, c) => V.units[u].items.filter(m => m.combo === c);
  const jm = (m, k) => ({
    item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: k + 1, patient: m.patient, combo: m.combo,
    question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category || '',
    rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected || '', ai_final: m.final,
    rater_agree: true, rater_verdict_agree: true, rater_reasons: [], rater_reasons_ko: [], rater_other: '',
    audit_agree: true, audit_kind: kindOf(m), audit_reasons: [], audit_reasons_ko: [], audit_other: '',
    agree: m.rater_verdict === m.final, phys_verdict: m.rater_verdict, comment: '',
    pre_audit_rater_agree: true, pre_audit_phys_verdict: m.rater_verdict, consistency_note: '', answered_at: T(),
    item_ms: 30000, active_ms: 20000, ttfd_ms: 8000, reveal_ms: 9000, audit_ttfd_ms: 3000, changes: 0, visits: 1,
    ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false, opened: { criterion: true, full_answer: false, basis: false, patient: false },
    n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, kind: 'audit_check', base_id: m.base_id, cell: m.cell });
  const answer = (m, k) => e.post(bm('gc_judgment', { judgment: jm(m, k) }));
  const sess = () => objs(e.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid) || {};
  const rows = u => objs(e.SS, 'GC_Choices').filter(x => x.SessionId === ph.sid && (!u || x.UnitKey === u));
  const counts = () => { const s = sess(); return [s.ItemsTotal, s.ItemsDone, s.ItemsSwitched, s.ChoicesN]; };
  /** the site's record (gc/gc.js modStart): evaluated combinations in order; `combo` = the latest started */
  const start = (u, combo) => {
    const at = T();
    let c = ph.choices.find(x => x.unit === u);
    if (!c) { c = { unit: u, unit_order: ph.order.indexOf(u) + 1, combo, chosen_at: at, choice_ms: 40000, details_opened: [], changes: 0, combos: [] }; ph.choices.push(c); }
    c.combos.push({ combo, chosen_at: at, choice_ms: 40000 + 1000 * c.combos.length }); c.combo = combo;
    return e.post(bm('gc_progress', { progress: { furthest_unit: u, furthest_item: '', last_activity_at: at } }));
  };
  const u0 = ph.order[0], u1 = ph.order[1];
  eqj('v9.6: set v11 has exactly 5 judgments in every combination of both answers', [1, 2, 3].map(c => [items(u0, c).length, items(u1, c).length]), [[5, 5], [5, 5], [5, 5]]);
  const r0 = start(u0, 2);
  ok('v9.6: the first combination (gc_progress with choices[].combos) is answered ok', r0.ok && r0.backend === BACKEND, JSON.stringify(r0));
  eqj('v9.6: after starting C2 → one GC_Choices row (Flow = mod, ChosenCombo 2), ItemsTotal 5, ItemsDone 0', [rows(u0).map(x => [x.ChosenCombo, x.Flow, x.ItemsInCombo]), ...counts()], [[[2, 'mod', 5]], 5, 0, 0, 1]);
  items(u0, 2).forEach((m, k) => answer(m, k));
  eqj('v9.6: five judgments of C2 → ItemsDone 5', counts(), [5, 5, 0, 1]);
  start(u0, 1);
  eqj('v9.6: C1 added → two rows for the answer (C2, C1), ItemsTotal 10, ItemsDone 5, ItemsSwitched 0 (a second combination is not a switch)',
    [rows(u0).map(x => x.ChosenCombo), ...counts()], [[2, 1], 10, 5, 0, 1]);
  items(u0, 1).slice(0, 2).forEach((m, k) => answer(m, k));
  eqj('v9.6: two judgments of C1 → ItemsDone 7', counts(), [10, 7, 0, 1]);
  start(u0, 1);   // the same request again (a re-sent copy / a revisit): no new row
  eqj('v9.6: the same combination again → still two rows', rows(u0).length, 2);
  eq('v9.6: GC_Sessions.Choices lists every evaluated combination', sess().Choices, '1:' + u0 + '=C2+C1');
  // an unevaluated combination's judgment (not in the session's list) counts as switched, not done
  answer(items(u0, 3)[0], 0);
  eqj('v9.6: a judgment of a combination nobody started → ItemsSwitched 1, ItemsDone unchanged', counts(), [10, 7, 1, 1]);
  // second answer: one combination only (modular: evaluating more is optional)
  start(u1, 3);
  items(u1, 3).forEach((m, k) => answer(m, k));
  eqj('v9.6: second answer, C3 only → ItemsTotal 15, ItemsDone 12, ChoicesN 2', counts(), [15, 12, 1, 2]);
  eq('v9.6: Choices text', sess().Choices, '1:' + u0 + '=C2+C1 > 2:' + u1 + '=C3');
  // finish the rest of C1 and the session
  const done = [];
  items(u0, 2).forEach((m, k) => done.push(jm(m, k)));
  items(u0, 1).forEach((m, k) => { if (k >= 2) answer(m, k); done.push(jm(m, k)); });
  items(u1, 3).forEach((m, k) => done.push(jm(m, k)));
  const fin = e.post(bm('gc_finish', { judgments: done, end_items: {}, overall_comment: '', session: { started_at: iso(0), finished_at: T(),
    total_active_ms: 1800000, total_wall_ms: 2400000, resumes: 0, send_failures: 0 } }));
  const S1 = sess();
  ok('v9.6: finished → completed, ItemsTotal 15, ItemsDone 15, ItemsSwitched 1', fin.ok && S1.Status === 'completed' && S1.ItemsTotal === 15 && S1.ItemsDone === 15 && S1.ItemsSwitched === 1, JSON.stringify([fin, S1.Status, counts()]));
  // the summary: [7-1] = the first-chosen combination per answer (C2 and C3: n 2), [7-2]–[7-6] keep all 15 evaluated judgments
  e.ctx.buildGcSummary(false);
  const SS = read(e.SS, 'GC_Summary') || [];
  const sec1 = sec7(SS, '[7-1]', '[7-2]');
  const rowOf = (arr, u) => arr.find(r => String(r[1]) === u) || [];
  const r1 = rowOf(sec1, u0), r2 = rowOf(sec1, u1);
  // columns: Part, UnitKey, model, n(선택), 조합 1 n, %, 조합 2 n, %, 조합 3 n, %, …, 선택 행 n (세션 모두) at 13
  eqj('v9.6: [7-1] first answer = the first-chosen combination (C2) once, not the added C1; all rows of the session = 2',
    [r1[3], r1[4], r1[6], r1[8], r1[13]], [1, 0, 1, 0, 2]);
  eqj('v9.6: [7-1] second answer = C3, one row', [r2[3], r2[4], r2[6], r2[8], r2[13]], [1, 0, 0, 1, 1]);
  const t72 = sec7(SS, '[7-2]', '[7-3]'), t73 = sec7(SS, '[7-3]', '[7-4]');
  const sumN = (tbl, label) => tbl.filter(r => String(r[0]) === label && String(r[1]) !== '전체').reduce((x, r) => x + Number(r[2] || 0), 0);
  const objN = done.filter(j => !/-ok$/.test(j.cell)).length;
  const okN = done.filter(j => /-ok$/.test(j.cell)).length;
  eqj('v9.6: [7-2] holds the objection judgments of every evaluated combination (all 15 answered judgments are in)',
    [sumN(t72, '이의 전체 (✗ + △)'), objN + okN === 15], [objN, true]);
  ok('v9.6: [7-3] holds the ✓ judgments of every evaluated combination', t73.some(r => /^✓/.test(String(r[0]))) && okN >= 0, JSON.stringify(t73.slice(0, 4)).slice(0, 300));
  // a v10-style row (no Flow) still counts by its latest choice only: a second physician on the old protocol
  const e2 = makeEnv({ active: 'v11' });
  const q = physician('옛흐름', 'A', { set: 'v11' });
  const bq = (action, extra) => Object.assign(base7(q, action, extra), { app_version: APP, data_version: V.data_version });
  const st2 = e2.post(bq('gc_start', { device: DEVICE }));
  q.seq = st2.seq_index; q.order = PART.A.sequences[st2.seq_index].slice();
  q.choices.push({ unit: q.order[0], unit_order: 1, combo: 1, chosen_at: iso(80000000), choice_ms: 1000, details_opened: [], changes: 0 });
  e2.post(bq('gc_progress', { progress: {} }));
  q.choices[0] = Object.assign({}, q.choices[0], { combo: 2, chosen_at: iso(80001000), changes: 1 });
  e2.post(bq('gc_progress', { progress: {} }));
  const qs = objs(e2.SS, 'GC_Sessions').find(x => x.SessionId === q.sid) || {};
  const qrows = objs(e2.SS, 'GC_Choices').filter(x => x.SessionId === q.sid);
  eqj('v9.6: without flow the old protocol is unchanged (one row per answer = latest choice, Flow blank, Choices "=C2")', [qrows.length, qrows[0].ChosenCombo, qrows[0].Flow, qs.Choices], [1, 2, '', '1:' + q.order[0] + '=C2']);
})();

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
