#!/usr/bin/env node
/**
 * Unit test for the guideline-concordance (GC) backend: gas/GcCode.gs (= gas/gc/*.gs + shared helpers + GC_ITEMS),
 * the SEPARATE Apps Script project with its own spreadsheet (docs/GC_CONTRACT.md).
 *
 *   python3 tools/build_gas.py && node tools/test_gc.js [--dump <dir>]
 *
 * Loads gas/GcCode.gs unchanged into a vm context with an in-memory Sheets mock (same semantics as
 * tools/mock_gas_server.js: the leading text-marker apostrophe is stripped on read). Checks the build (no duplicate
 * top-level names, no CA entry points), setup() (creates the GC spreadsheet when no ID is set, sheets, one trigger,
 * idempotent), drives doPost with the contract payloads (start, judgments incl. edits / stale re-sends, finish twice,
 * progress, test session, CA payloads rejected), checks the GC_* sheets, balanced sequences and pseudonym codes, then
 * builds a synthetic multi-physician study and checks buildGcSummary (adjudication statuses, hand-computed adjusted
 * concordance, agreement, Fleiss kappa, GC_Codebook), the 10-minute refreshGcSummaryIfDirty trigger, and finally runs
 * tools/test_summary.js (CA backend, gas/Code.gs). No network. Prints PASS/FAIL lines; exit 1 on failure.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DUMP = process.argv.indexOf('--dump') >= 0 ? process.argv[process.argv.indexOf('--dump') + 1] : '';   // write GC sheets as TSV
const CODE_REAL = fs.readFileSync(path.join(ROOT, 'gas', 'GcCode.gs'), 'utf8');
const CA_CODE = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
const loadWindow = (rel) => { const win = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { window: win }); return win; };
// The protocol / summary tests below are written against set v1 (the live study: its items, Parts and the v1 literals in
// gc-config.js). They read v1 from its archive, so they keep passing after cases/active.json switches to another set.
// The ACTIVE set (gc/data/gc_items.js, embedded in gas/GcCode.gs as GC_ITEMS) is checked on its own in staticChecks.
const ACTIVE_GC = loadWindow('gc/data/gc_items.js').GC_DATA;
const ACTIVE_ID = ACTIVE_GC.set_id || 'v1';
const GC_DATA = loadWindow('gc/data/sets/v1/gc_items.js').GC_DATA;
const GC_CONFIG = loadWindow('gc/gc-config.js').GC_CONFIG;
const V1_SET_TEXT = fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v1.json'), 'utf8');
const GC_ITEMS_AT = CODE_REAL.lastIndexOf('\nvar GC_ITEMS = {');
// v1 world: the real GcCode.gs, with set v1 as the embedded copy when another set is active (identical when v1 is active)
const CODE = ACTIVE_ID === 'v1' ? CODE_REAL : CODE_REAL.slice(0, GC_ITEMS_AT) + '\nvar GC_ITEMS = ' + V1_SET_TEXT.trim() + ';\n';
const INDEX_URL = 'https://eval.asclep.org/gc/data/sets/index.json';

// ---------------- In-memory spreadsheet mock (same as tools/test_summary.js) ----------------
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
  static copies = 0;
  constructor(name) { this.sheets = [new Sheet('Sheet1')]; this.name = name || 'Untitled'; this.id = 'mock-ss-' + (++ssSeq); }
  getId() { return this.id; }
  getName() { return this.name; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
  getSpreadsheetTimeZone() { return this.tz || 'America/New_York'; }
  setSpreadsheetTimeZone(tz) { this.tz = tz; }
  copy(name) {
    const c = Object.create(Object.getPrototypeOf(this));
    Object.assign(c, this, { name, id: (this.id || 'ss') + '-copy-' + (++Spreadsheet.copies) });
    c.sheets = this.sheets.map(sh => { const n = new Sheet(sh.name); n.cells = sh.cells.map(r => (r || []).slice()); n.formats = Object.assign({}, sh.formats || {}); return n; });
    (Spreadsheet.copied = Spreadsheet.copied || []).push(c);
    return c;
  }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
  getUrl() { return 'mock://spreadsheet'; }
}

/**
 * opts.bound   → the script is bound to a spreadsheet (getActiveSpreadsheet returns it); default: standalone project
 *                created at script.google.com (getActiveSpreadsheet → null, setup() creates the spreadsheet)
 * opts.setup   → run setup() right away (default true)
 * opts.code    → script source (default gas/GcCode.gs)
 * opts.fetch   → false: no UrlFetchApp (a deployment without the 'external service' permission); default: UrlFetchApp serves
 *                the repository files for https://eval.asclep.org/<path> (env.site[url] = {code, text} overrides one URL,
 *                env.fetches logs every fetched URL). CacheService.getScriptCache() is an in-memory store (env.cache).
 * opts.from    → an earlier env: the new code runs as a redeploy of that project (same spreadsheets, script properties, triggers)
 */
function makeEnv(opts) {
  opts = opts || {};
  const prev = opts.from || null;
  const SS = prev ? prev.SS : new Spreadsheet('bound');
  const props = prev ? prev.props : {};
  const triggers = prev ? prev.triggers : [];
  const lock = { busy: false, acquired: 0, released: 0, held: false, flushHeld: 0, flushFree: 0 };
  const created = [], opened = [], logs = [];
  const books = prev ? prev.books : { [SS.getId()]: SS };
  const env = { SS, props, triggers, lock, created, opened, logs, fetches: [], site: {}, cache: {}, cachePuts: 0, books };
  // v1 world: when another set is active on the site, the site's index.json is served as if v1 were active
  if (ACTIVE_ID !== 'v1') env.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v1', sets: ['v1'] }) };
  const ctx = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (opts.bound ? SS : null),
      openById: id => { opened.push(id); if (!books[id]) throw new Error('mock: no spreadsheet ' + id); return books[id]; },
      create: name => { const s = new Spreadsheet(name); books[s.getId()] = s; created.push(s); env.SS = s; return s; },
      getUi: () => ({ alert() {}, createMenu() { return { addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }; } }),
      flush: () => { if (lock.held) lock.flushHeld++; else lock.flushFree++; }
    },
    LockService: { getScriptLock: () => ({
      waitLock() { if (lock.busy) throw new Error('busy'); lock.acquired++; lock.held = true; },
      tryLock() { if (lock.busy) return false; lock.acquired++; lock.held = true; return true; },
      releaseLock() { lock.released++; lock.held = false; } }) },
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
      formatDate: (d, tz, fmt) => new Date(d).toISOString().replace('T', ' ').slice(0, 19),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, str) => Array.from(crypto.createHash(alg).update(String(str), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      sleep: () => {}
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => (k in env.cache ? env.cache[k] : null),
      put: (k, v, ttl) => { if (String(v).length > 100000) throw new Error('Argument too large'); env.cache[k] = String(v); env.cachePuts++; env.lastTtl = ttl; },
      remove: k => { delete env.cache[k]; } }) },
    Logger: { log: (m) => logs.push(String(m)) },
    console: { log: () => {}, warn: (...a) => console.warn(...a), error: () => {} },
    JSON, Math, Date, String, Number, Object, Array, isNaN
  };
  if (opts.fetch !== false) {
    ctx.UrlFetchApp = { fetch: (url, o) => {
      env.fetches.push(url);
      (env.fetchHeld = env.fetchHeld || []).push(lock.held);
      if (!o || o.muteHttpExceptions !== true) throw new Error('test: muteHttpExceptions must be set');
      const fake = env.site[url];
      if (fake) { if (fake.throw) throw new Error(fake.throw); return { getResponseCode: () => fake.code, getContentText: () => fake.text }; }
      const m = /^https:\/\/eval\.asclep\.org\/(.+)$/.exec(url);
      const fp = m ? path.join(ROOT, decodeURIComponent(m[1])) : '';
      if (!fp || !fp.startsWith(ROOT) || !fs.existsSync(fp)) return { getResponseCode: () => 404, getContentText: () => 'Not Found' };
      return { getResponseCode: () => 200, getContentText: () => fs.readFileSync(fp, 'utf8') };
    } };
  }
  vm.createContext(ctx);
  vm.runInContext(opts.code || CODE, ctx, { filename: 'GcCode.gs' });
  env.ctx = ctx;
  env.post = (payload) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(payload), type: 'text/plain' } }).getContent());
  if (opts.setup !== false) env.setupUrl = ctx.setup();
  return env;
}

function read(SS, name) {
  const sh = SS.getSheetByName(name);
  if (!sh) return null;
  const lr = sh.getLastRow(), lc = sh.getLastColumn();
  return lr ? sh.getRange(1, 1, lr, Math.max(lc, 1)).getValues() : [];
}
/** sheet → array of {header: value} (data rows only) */
function objs(SS, name) {
  const v = read(SS, name);
  if (!v || !v.length) return [];
  return v.slice(1).map(r => { const o = {}; v[0].forEach((h, i) => { if (h !== '') o[h] = r[i]; }); return o; });
}
function rawCell(SS, name, rowPred, col) {   // stored value incl. the text-marker apostrophe
  const sh = SS.getSheetByName(name), hdr = sh.cells[0].map(h => String(h).replace(/^'/, ''));
  const ci = hdr.indexOf(col);
  const r = sh.cells.slice(1).find(row => rowPred(row.map(v => (typeof v === 'string' && v[0] === "'") ? v.slice(1) : v), hdr));
  return r ? r[ci] : undefined;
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
function section(rows, n) {
  const i = rows.findIndex(r => String(r[0]).startsWith('[' + n + ']'));
  if (i < 0) return [];
  const j = rows.findIndex((r, k) => k > i && /^\[\d+\]/.test(String(r[0])));
  return rows.slice(i, j < 0 ? rows.length : j);
}
function row(rows, pred) { return rows.find(pred) || []; }
const r3 = v => Math.round(v * 1000) / 1000;
const r4 = v => Math.round(v * 10000) / 10000;
function wilson(x, n) {   // independent implementation for cross-checking
  const z = 1.959963984540054, p = x / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

// ---------------- contract (docs/GC_CONTRACT.md) ----------------
const H_GC_SESS = ['FirstSeenAt', 'ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part',
  'SequenceIndex', 'SeqSource', 'Order', 'Status', 'ItemsTotal', 'ItemsDone', 'AgreeN', 'DisagreeN', 'LinkedSessionId', 'SessionOrdinal',
  'DeviceId', 'VisitId', 'Src', 'Site', 'Wave', 'PartPreselected', 'ConsentVersion', 'ConsentAt', 'ConsentInherited', 'InstrumentVersion',
  'Incentive', 'StartedAt', 'FinishedAt', 'TotalActiveMin', 'TotalWallMin', 'Resumes', 'SendFailures', 'FurthestUnit', 'FurthestItem',
  'LastActivityAt', 'OverallComment', 'FormFactor', 'ViewportW', 'ViewportH', 'UserAgent', 'AppVersion', 'DataVersion', 'BackendVersion',
  'UiLang', 'UiLangStart', 'UiLangs', 'UiLangSwitches', 'SetId',   // v4: language + case set appended at the end
  'RaterAgreeN', 'RaterDisagreeN', 'AuditAgreeN', 'AuditDisagreeN',   // v5: two-question counts appended
  'Audit2AgreeN', 'Audit2DisagreeN',   // v6: question 3 (AI audit 2) counts appended
  'AuditPattern', 'AuditPatternSource',   // v7: audit display-order pattern (set v5~) appended
  'Kind',   // v8: the session Part's kind (tracks set v6~: main / rater_compare / audit_compare) appended
  'Choices', 'ChoicesN', 'RestartOf',   // v9: combinations chosen (set v7 audit_check), entry.restart_of appended
  'ItemsSwitched'];   // v9.4: judgments of a combination left behind (set v8 combination change)
const H_GC_JUDG = ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part', 'SequenceIndex',
  'SessionOrdinal', 'UnitOrder', 'ItemOrder', 'UnitKey', 'PatientId', 'Model', 'Combo', 'Question', 'Element', 'ItemId', 'TargetKey',
  'AuditMark', 'AuditCategory', 'RaterVerdict', 'AuditCorrected', 'AIFinal', 'Agree', 'PhysVerdict', 'PhysVerdict_code', 'AgreeWithRater',
  'AgreeWithAIFinal', 'Comment', 'AnsweredAt', 'ItemSec', 'ActiveSec', 'TTFDSec', 'Changes', 'OpenedCriterion', 'OpenedFullAnswer',
  'OpenedBasis', 'OpenedPatient', 'ClientMismatch', 'AppVersion', 'DataVersion', 'BackendVersion', 'UiLang', 'UiLangs', 'SetId',
  // v5: two questions (Q1 AI rater, Q2 AI audit) appended
  'RaterAgree', 'RaterReasons', 'RaterReasonCodes', 'RaterOther', 'AuditKind', 'AuditAgree', 'AuditReasons', 'AuditReasonCodes',
  'AuditOther', 'PreAuditRaterAgree', 'PreAuditPhysVerdict', 'ConsistencyNote', 'AuditRevealSec', 'AuditTTFDSec',
  // v6: AI audit 2 + question 3, guideline source opened, stratified sample (set v4~) appended
  'NAudits', 'Audit2Mark', 'Audit2Category', 'Audit2Corrected', 'AIFinal2', 'Audit2Kind', 'Audit2Agree', 'Audit2Reasons', 'Audit2ReasonCodes',
  'Audit2Other', 'AgreeWithAIFinal2', 'PreAudit2RaterAgree', 'PreAudit2PhysVerdict', 'PreAudit2AuditAgree', 'ConsistencyNote2', 'Audit2RevealSec',
  'Audit2TTFDSec', 'OpenedSource', 'Stratum', 'StratumN', 'StratumSampled', 'SampleWeight',
  // v7: audit display order (set v5~)
  'AuditOrder', 'PreAuditAudit2Agree',
  // v9: the Part's kind (main / audit_check) and where the physician verdict came from (audit_check: agree / reason / explicit)
  'Kind', 'VerdictSource'];
// v8: GC_Pilot = one row per session × pilot judgment (tracks set v6~: Parts RC rater_compare / AC audit_compare)
const H_GC_PILOT = ['ServerUpdatedAt', 'SessionId', 'IsTest', 'EvaluatorName', 'EvaluatorCode', 'EvaluatorId', 'Part', 'Kind', 'SequenceIndex',
  'SidePattern', 'SessionOrdinal', 'UnitOrder', 'ItemOrder', 'UnitKey', 'PatientId', 'Model', 'Combo', 'Question', 'Element', 'ItemId',
  'BaseItemId', 'TargetKey', 'Cell', 'Tier', 'Complexity', 'Stratum', 'StratumN', 'StratumSampled', 'SampleWeight',
  'IdentityA', 'IdentityB', 'JudgeA', 'JudgeB', 'PhysVerdict', 'PhysVerdict_code',
  'R1Verdict', 'R2Verdict', 'R1Correct', 'R2Correct', 'R1AuditMark', 'R1AuditCorrected', 'R2AuditMark', 'R2AuditCorrected',
  'RaterVerdict', 'RaterAgree', 'RaterReasons', 'RaterReasonCodes', 'RaterOther', 'PreAuditRaterAgree', 'PreAuditPhysVerdict',
  'A1Mark', 'A1Category', 'A1Corrected', 'A1Final', 'A1Kind', 'A1Agree', 'A1Reasons', 'A1ReasonCodes', 'A1Other', 'A1FinalMatch', 'A1ConsistencyNote',
  'A2Mark', 'A2Category', 'A2Corrected', 'A2Final', 'A2Kind', 'A2Agree', 'A2Reasons', 'A2ReasonCodes', 'A2Other', 'A2FinalMatch', 'A2ConsistencyNote',
  'AuditOrder', 'AuditRevealSec', 'A1TTFDSec', 'A2TTFDSec',
  'PrefPosition', 'Pref', 'PrefJudge', 'PrefReasons', 'PrefReasonCodes', 'PrefOther', 'PrefTTFDSec',
  'AnsweredAt', 'ItemSec', 'ActiveSec', 'TTFDSec', 'Changes', 'Visits', 'OpenedCriterion', 'OpenedFullAnswer', 'OpenedBasis', 'OpenedPatient',
  'OpenedSource', 'OpenedRefs', 'ClientMismatch', 'AppVersion', 'DataVersion', 'BackendVersion', 'UiLang', 'UiLangs', 'SetId',
  'RaterCorrect'];
const H_RAW = ['ReceivedAt', 'Action', 'SessionId', 'MsgId', 'IsTest', 'Payload', 'ElapsedMs', 'Error'];
const H_ADJ = ['ItemId', 'UnitKey', 'Element', 'Title', 'Combo', 'Question', 'AuditMark', 'AuditCategory', 'RaterVerdict', 'AIFinal', 'N',
  'AgreeN', 'Met', 'Deducted', 'NotApplicable', 'Adjudicated', 'Status', 'Comments', 'SetId', 'Model', 'RaterAgreeN', 'AuditAgreeN',
  'Audit2Mark', 'Audit2Category', 'AIFinal2', 'Audit2AgreeN', 'Stratum', 'StratumN', 'StratumSampled', 'SampleWeight'];   // v6
const H_CONC = ['TargetKey', 'N_AI', 'Met_Raw', 'Met_AI', 'Score_Raw', 'Score_AI', 'N_Adj', 'Met_Adj', 'ConcordanceScore', 'FlaggedItems',
  'Adjudicated', 'Pending', 'SetId', 'Met_AI2', 'Score_AI2'];   // v6: audit-2 based AI score

// ---------------- payload builders ----------------
const ITEM = {};
Object.values(GC_DATA.units).forEach(u => u.items.forEach(it => { ITEM[it.id] = it; }));
const PART_UNITS = {};
GC_CONFIG.PARTS.forEach(p => { PART_UNITS[p.id] = p.sequences[0].slice(); });
const partItems = part => PART_UNITS[part].reduce((a, k) => a.concat(GC_DATA.units[k].items.map(it => it.id)), []);
const uuid = () => crypto.randomUUID();
const BACKEND_NOW = '2026-12-30.gc-backend-v10.5';
const T0 = Date.parse('2026-11-20T01:00:00Z');
const iso = ms => new Date(T0 + ms).toISOString();

function physician(name, part, extra) {
  return Object.assign({ name, part, sid: uuid(), evId: uuid(), dev: 'dev-' + name, visit: uuid(), seq: null, seqSource: 'server', order: null,
    ordinal: 1, linked: null, test: false, fields: { board_years: '10–19년', setting: '상급종합병원', ai_freq: '주 1–2회' },
    codes: { board_years: 3, setting: 1, ai_freq: 3 } }, extra || {});
}
function base(ph, action, extra) {
  return Object.assign({
    action, msg_id: uuid(), client_time: new Date().toISOString(), study_id: 'T2D-GC-2026', app_version: GC_CONFIG.APP_VERSION,
    data_version: GC_DATA.data_version, instrument_version: GC_CONFIG.INSTRUMENT_VERSION, session_id: ph.sid, is_test: ph.test,
    evaluator: { name: ph.name, role: 'endo', eligible: true, fields: ph.fields, codes: ph.codes },
    evaluator_id: ph.evId, device_id: ph.dev, visit_id: ph.visit, session_ordinal: ph.ordinal, linked_session_id: ph.linked, part: ph.part,
    sequence_index: ph.seq, seq_source: ph.seqSource, order: ph.order, n_sequences: 2,
    entry: { src: 'qr', site: '', wave: 'main', part_preselected: false, in_app: '', referrer_origin: '' },
    consent: { version: GC_CONFIG.CONSENT_VERSION, at: iso(0), inherited: ph.ordinal > 1 }, incentive: GC_CONFIG.INCENTIVE,
    ui_lang: ph.lang || 'ko', set_id: ph.set || 'v1'   // site v2.2+: screen language and case set on every payload
  }, extra || {});
}
const DEVICE = { form_factor: 'mobile', vw: 390, vh: 844, ua: 'Mozilla/5.0 (iPhone) test' };
function startPh(env, ph) {
  const r = env.post(base(ph, 'gc_start', { device: DEVICE }));
  if (r.ok) {
    ph.seq = r.seq_index;
    ph.order = GC_CONFIG.PARTS.find(p => p.id === ph.part).sequences[r.seq_index].slice();
  }
  return r;
}
function judgment(ph, itemId, verdict, o) {
  o = o || {};
  const it = ITEM[itemId];
  const unitOrder = ph.order ? ph.order.indexOf(it.unit) + 1 : 1;
  return {
    item_id: itemId, unit: it.unit, unit_order: unitOrder, item_order: o.item_order || 1, patient: it.patient, combo: it.combo,
    question: it.question, element: it.element, audit_mark: it.audit.mark, audit_category: it.audit.category,
    rater_verdict: it.rater.verdict, audit_corrected: it.audit.corrected, ai_final: o.ai_final || it.final,
    agree: verdict === it.final, phys_verdict: verdict, comment: o.comment || '', answered_at: o.at || iso(60e3),
    item_ms: o.ms !== undefined ? o.ms : 30000, active_ms: o.active !== undefined ? o.active : 25000, ttfd_ms: o.ttfd !== undefined ? o.ttfd : 12000,
    changes: o.changes || 0, opened: o.opened || { criterion: true, full_answer: false, basis: true, patient: false }
  };
}
const endItems = (a, b) => ({
  info_sufficient: { value: GC_CONFIG.END_ITEMS[0].options[a - 1], code: a },
  hitl_acceptable: { value: GC_CONFIG.END_ITEMS[1].options[b - 1], code: b }
});

// =====================================================================
// 1) Static: generated GC_ITEMS, Part mapping, setup()
// =====================================================================
(function staticChecks() {
  // --- build: one file per project, no duplicates, no CA entry points in the GC project ---
  const topNames = src => (src.match(/^(?:function|var)\s+[A-Za-z_$][\w$]*/gm) || []).map(x => x.split(/\s+/)[1]);
  const gcNames = topNames(CODE);
  const dupes = gcNames.filter((n, i) => gcNames.indexOf(n) !== i);
  eq('GcCode.gs: no top-level name declared twice', dupes.join(','), '');
  const caOnly = ['buildSummary', 'buildSummaryIncludingTests', 'refreshSummaryIfDirty', 'ensureSummaryTrigger_', 'showCounter', 'ss_',
    'handleView_', 'handleStart_', 'logRaw_', 'SPREADSHEET_ID', 'BACKEND_VERSION', 'EXPECTED_STUDY_ID', 'VALID_ACTIONS'];
  eq('GcCode.gs: no CA entry points / CA spreadsheet settings', caOnly.filter(n => gcNames.indexOf(n) >= 0).join(','), '');
  ok('GcCode.gs: does not contain the CA spreadsheet id', !/1-R-BZKkhyaTSHvHssM5sazwjq/.test(CODE));
  ok('GcCode.gs: Korean deployment header first, GC_SPREADSHEET_ID before any function',
    /^\/\*\*[\s\S]*?script\.google\.com[\s\S]*?새 배포[\s\S]*?웹 앱[\s\S]*?모든 사용자[\s\S]*?ENDPOINT[\s\S]*?\*\//.test(CODE) &&
    CODE.indexOf('var GC_SPREADSHEET_ID = "";') > 0 && CODE.indexOf('var GC_SPREADSHEET_ID') < CODE.search(/^function /m));
  const pub = gcNames.filter(n => /^[a-z]/i.test(n) && !/_$/.test(n) && new RegExp('^function ' + n + '\\b', 'm').test(CODE));
  eq('GC Run dropdown = GC functions only', pub.slice().sort().join(','),
    ['buildGcSummary', 'buildGcSummaryIncludingTests', 'doGet', 'doPost', 'onOpen', 'refreshGcSummaryIfDirty', 'resetAllGcResponses', 'setup', 'showGcCounter'].join(','));
  const caNames = topNames(CA_CODE);
  eq('Code.gs (CA): no top-level name declared twice', caNames.filter((n, i) => caNames.indexOf(n) !== i).join(','), '');
  ok('Code.gs (CA): no GC code', !/gc_|GC_/.test(CA_CODE));

  // --- before setup: requests fail with a clear Korean message, nothing is created ---
  const pre = makeEnv({ setup: false });
  const r0 = pre.post({ action: 'gc_start', session_id: uuid(), study_id: 'T2D-GC-2026', msg_id: uuid() });
  ok('before setup: request refused with "setup" hint', r0.ok === false && /setup/.test(r0.error) && /스프레드시트/.test(r0.error), r0.error);
  eq('before setup: no spreadsheet created by a request', pre.created.length, 0);

  // --- setup in a standalone project: creates the GC spreadsheet, stores its id, logs + returns the URL ---
  const env = makeEnv();
  eq('setup: created one spreadsheet', env.created.length, 1);
  eq('setup: spreadsheet name', env.created[0] && env.created[0].getName(), '가이드라인 부합도 검증 (GC) 응답');
  eq('setup: id stored in script property GC_SPREADSHEET_ID', env.props.GC_SPREADSHEET_ID, env.created[0].getId());
  eq('setup: returns the URL', env.setupUrl, env.created[0].getUrl());
  ok('setup: logs the URL', env.logs.some(l => l.indexOf(env.created[0].getUrl()) >= 0));
  const G = env.ctx.GC_ITEMS;
  GC_CONFIG.PROFILE_FIELDS.forEach(f => eq('GC_OPT.' + f.id + ' = gc-config.js PROFILE_FIELDS options (codes)', JSON.stringify(env.ctx.GC_OPT[f.id]), JSON.stringify(f.options)));
  eq('profile fields = board_years, setting, ai_freq', GC_CONFIG.PROFILE_FIELDS.map(f => f.id).join(','), 'board_years,setting,ai_freq');
  eq('GC_BACKEND_VERSION', env.ctx.GC_BACKEND_VERSION, BACKEND_NOW);
  eq('GC_ITEMS data_version = gc/data/sets/v1/gc_items.js', G.data_version, GC_DATA.data_version);
  eq('GC_ITEMS units', Object.keys(G.units).join(','), Object.keys(GC_DATA.units).join(','));
  eq('GC_ITEMS item counts (P051_gpt 4, P051_deepseek 8, P011_gpt 10, P011_deepseek 7)',
    Object.keys(G.units).map(k => G.units[k].items.length).join(','), '4,8,10,7');
  eq('Part A items = 18', partItems('A').length, 18);
  eq('Part B items = 11', partItems('B').length, 11);
  const allowed = ['id', 'unit', 'patient', 'model', 'combo', 'question', 'element', 'title', 'target_key', 'audit_mark', 'audit_category',
    'audit_corrected', 'rater_verdict', 'final'].sort().join(',');
  ok('GC_ITEMS items carry only the backend fields', Object.values(G.units).every(u => u.items.every(it => Object.keys(it).sort().join(',') === allowed)));
  ok('GC_ITEMS items match gc_items.js (final, rater, audit, target)', Object.values(G.units).every(u => u.items.every(it => {
    const s = ITEM[it.id];
    return s && it.final === s.final && it.rater_verdict === s.rater.verdict && it.audit_mark === s.audit.mark &&
      it.audit_corrected === s.audit.corrected && it.target_key === s.target_key && it.model === GC_DATA.units[it.unit].model;
  })));
  ok('GC_ITEMS concordance_base = gc_items.js', Object.keys(G.units).every(k => JSON.stringify(G.units[k].concordance_base) === JSON.stringify(GC_DATA.units[k].concordance_base)));
  ok('GC_ITEMS block is compact (no criterion/explanation text)', CODE.indexOf('"criterion"') < 0 && CODE.indexOf('"explanation"') < 0);
  // backend Part mapping must match the site config
  const gp = env.ctx.gcParts_(G);
  ok('embedded Parts (GC_ITEMS.parts) = GC_CONFIG.PARTS (gc-config.js fallback)', GC_CONFIG.PARTS.every(p => gp[p.id] &&
    p.sequences.every(seq => seq.slice().sort().join(',') === gp[p.id].slice().sort().join(','))) && Object.keys(gp).length === GC_CONFIG.PARTS.length);
  ok('GC_CONFIG.PARTS sequences per Part = 2 (n_sequences default)', GC_CONFIG.PARTS.every(p => p.sequences.length === 2));
  ok('no GC_PARTS literal left in the backend (Parts come from the set data)', !/var GC_PARTS\b/.test(CODE));
  eq('GC_ITEMS.set_id = v1 (v1 world)', G.set_id, GC_DATA.set_id);
  const SET_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', GC_DATA.set_id + '.json'), 'utf8'));
  eq('GC_ITEMS = gc/data/sets/<active>.json (the copy the backend fetches)', JSON.stringify(G), JSON.stringify(SET_JSON));
  const DESIGN = loadWindow('data/sets/v1/design.js').T2D_DESIGN;
  eq('GC_ITEMS.parts = data/sets/v1/design.js gc.parts (sequences, items, minutes)', JSON.stringify(G.parts),
    JSON.stringify(DESIGN.gc.parts.map(p => ({ id: p.id, sequences: p.sequences, items: p.items, minutes: p.minutes }))));
  // the ACTIVE set: gas/GcCode.gs embeds exactly gc/data/sets/<active>.json, which matches gc/data/gc_items.js and data/design.js
  const realCtx = { console: { log() {}, warn() {}, error() {} } };
  vm.createContext(realCtx);
  vm.runInContext(CODE_REAL.slice(GC_ITEMS_AT) + '\nthis.__G = GC_ITEMS;', realCtx);
  // the GC track's set (cases/active.json gc_set; the GC page loads its design from the archive, the CA track may use another set)
  const RG = realCtx.__G, ACT_DESIGN = loadWindow('data/sets/' + ACTIVE_ID + '/design.js').T2D_DESIGN;
  const ACT_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', ACTIVE_ID + '.json'), 'utf8'));
  eq('gas/GcCode.gs embedded GC_ITEMS = gc/data/sets/' + ACTIVE_ID + '.json (active set ' + ACTIVE_ID + ')', JSON.stringify(RG), JSON.stringify(ACT_JSON));
  eq('active set: embedded data_version = gc/data/gc_items.js', RG.data_version, ACTIVE_GC.data_version);
  eq('active set: embedded units / item counts = gc/data/gc_items.js', Object.keys(RG.units).map(k => k + ':' + RG.units[k].items.length).join(','),
    Object.keys(ACTIVE_GC.units).map(k => k + ':' + ACTIVE_GC.units[k].items.length).join(','));
  eq('GC set: data/sets/' + ACTIVE_ID + '/design.js set_id', ACT_DESIGN.set_id, ACTIVE_ID);
  // (a tracks set's backend parts also carry kind + judges; judges are identities and never in design.js — compared separately)
  const partView = p => ({ id: p.id, sequences: p.sequences, items: p.items, minutes: p.minutes });
  eq('GC set: embedded parts = its design.js gc.parts', JSON.stringify(RG.parts.map(partView)), JSON.stringify(ACT_DESIGN.gc.parts.map(partView)));
  eq('GC set: embedded part kinds = its design.js gc.parts kinds (none = main)', RG.parts.map(p => p.kind || 'main').join(','),
    ACT_DESIGN.gc.parts.map(p => p.kind || 'main').join(','));
  ok('GC set: no AI judge identity in design.js gc.parts (judges only in the backend copy)', ACT_DESIGN.gc.parts.every(p => !('judges' in p)));
  if (ACTIVE_ID !== 'v1') console.log('NOTE active set is ' + ACTIVE_ID + ': protocol and summary tests run on set v1 (archive gc/data/sets/v1/, embedded copy swapped in memory)');
  ok('deployment header names the one extra permission (외부 서비스에 연결)', /외부 서비스에 연결/.test(CODE.slice(0, 6000)) && /외부 서비스 연결/.test(CODE.slice(0, 6000)));
  const ends = GC_CONFIG.END_ITEMS.map(e => e.id).sort().join(',');
  ok('GC_CB_ITEMS covers END_ITEMS and PROFILE_FIELDS', ends === Object.keys(env.ctx.GC_CB_ITEMS).filter(k => env.ctx.GC_CB_ITEMS[k][0] === 'End_').sort().join(',') &&
    GC_CONFIG.PROFILE_FIELDS.every(f => env.ctx.GC_CB_ITEMS[f.id] && JSON.stringify(env.ctx.GC_OPT[f.id]) === JSON.stringify(f.options)));

  eq('setup: sheets of the GC spreadsheet', env.SS.getSheets().map(s => s.getName()).join(','), 'Visits,GC_Sessions,GC_Judgments,GC_Pilot,GC_Choices,GC_Final,GC_FinalPatients,GC_Raw');
  eq('setup: Visits headers (same columns as CA)', JSON.stringify(read(env.SS, 'Visits')[0]), JSON.stringify(['ReceivedAt', 'VisitId', 'DeviceId', 'Src', 'Site', 'Wave', 'TypeParam', 'FormFactor', 'InAppBrowser', 'ReferrerOrigin', 'IsTest', 'AppVersion', 'UiLang', 'SetId']));
  eq('setup: GC_Sessions headers = contract', JSON.stringify(read(env.SS, 'GC_Sessions')[0]), JSON.stringify(H_GC_SESS));
  eq('setup: GC_Judgments headers = contract', JSON.stringify(read(env.SS, 'GC_Judgments')[0]), JSON.stringify(H_GC_JUDG));
  eq('setup: GC_Pilot headers = contract (v8)', JSON.stringify(read(env.SS, 'GC_Pilot')[0]), JSON.stringify(H_GC_PILOT));
  eq('setup: GC_Raw headers = contract', JSON.stringify(read(env.SS, 'GC_Raw')[0]), JSON.stringify(H_RAW));
  eq('setup: one GC summary trigger', env.triggers.map(t => t.getHandlerFunction()).join(','), 'refreshGcSummaryIfDirty');
  // setup again: same spreadsheet (no second create), still one trigger; test-only sheet rebuilt, real data kept
  env.SS.getSheetByName('GC_Raw').cells.push(['x', "'gc_start", "'s", "'m", true, "'{}", 1, '']);
  eq('setup again: returns the same URL', env.ctx.setup(), env.setupUrl);
  eq('setup again: no new spreadsheet', env.created.length, 1);
  eq('setup again: still one trigger', env.triggers.length, 1);
  eq('setup: test-only GC_Raw rebuilt', read(env.SS, 'GC_Raw').length, 1);
  env.SS.getSheetByName('GC_Raw').cells.push(['x', "'gc_start", "'s", "'m", false, "'{}", 1, '']);
  env.ctx.setup();
  eq('setup: GC_Raw with real rows kept', read(env.SS, 'GC_Raw').length, 2);
  eq('doGet: GC service', JSON.parse(env.ctx.doGet({}).getContent()).service, 'guideline-concordance');

  // --- bound to a spreadsheet: uses it instead of creating one ---
  const bound = makeEnv({ bound: true });
  eq('bound project: no spreadsheet created', bound.created.length, 0);
  eq('bound project: id of the bound sheet stored', bound.props.GC_SPREADSHEET_ID, bound.SS.getId());
  ok('bound project: GC sheets created there', !!bound.SS.getSheetByName('GC_Sessions'));
  // --- GC_SPREADSHEET_ID constant wins over the script property ---
  const fixed = makeEnv({ setup: false, code: CODE.replace('var GC_SPREADSHEET_ID = "";', 'var GC_SPREADSHEET_ID = "mock-ss-fixed";') });
  let msg = '';
  try { fixed.ctx.setup(); } catch (e) { msg = e.message; }
  ok('GC_SPREADSHEET_ID constant is used (openById, no create)', fixed.opened.indexOf('mock-ss-fixed') >= 0 && fixed.created.length === 0, msg);
})();

// =====================================================================
// 2) doPost protocol: validation, start, judgments, finish, progress, test session, CA unaffected
// =====================================================================
(function protocol() {
  const env = makeEnv();
  const { post, SS, props } = env;
  const p1 = physician('김 가나', 'A');

  // --- validation (same lock / json / UUID checks as CA) ---
  eq('bad session id rejected', post(base(Object.assign({}, p1, { sid: 'abc' }), 'gc_start')).error, 'bad session id');
  eq('GC action with CA study id rejected', post(base(p1, 'gc_start', { study_id: 'T2D-CA-2026' })).error, 'unknown study');
  eq('CA action rejected by the GC project', post(base(p1, 'start')).error, 'bad request');
  eq('unknown gc_ action rejected', post(base(p1, 'gc_bogus')).error, 'bad request');
  eq('no GC_Sessions row after rejected requests', objs(SS, 'GC_Sessions').length, 0);
  env.lock.busy = true;
  eq('busy lock → busy (client retries)', post(base(p1, 'gc_start')).error, 'busy');
  env.lock.busy = false;
  const rel0 = env.lock.released;

  // --- view beacon: GC study id only (the CA site has its own project) ---
  const view = (study, app, dev, test) => post({ action: 'view', msg_id: uuid(), client_time: iso(0), study_id: study, app_version: app, is_test: !!test,
    visit_id: uuid(), device_id: dev, entry: { src: 'qr', site: '', wave: 'main', part_preselected: false, in_app: '', referrer_origin: '' }, form_factor: 'mobile' });
  eq('view with GC study id ok', view('T2D-GC-2026', GC_CONFIG.APP_VERSION, 'dev-v1').ok, true);
  eq('view with CA study id rejected', view('T2D-CA-2026', '2026-11-19.ca-v3.3', 'dev-v2').error, 'bad request');
  eq('view with other study id rejected', view('OTHER', 'x', 'dev-v3').error, 'bad request');
  const visits = objs(SS, 'Visits');
  eq('Visits rows (GC only)', visits.length, 1);
  eq('Visits row: Src / AppVersion / IsTest', [visits[0].Src, visits[0].AppVersion, visits[0].IsTest].join('/'), 'qr/' + GC_CONFIG.APP_VERSION + '/false');

  // --- start + balanced sequences within a Part ---
  const r1 = startPh(env, p1);
  eq('gc_start ok', r1.ok, true);
  eq('lock released after request', env.lock.released > rel0, true);
  eq('first Part A session → seq 0', r1.seq_index, 0);
  let S = objs(SS, 'GC_Sessions');
  eq('one GC_Sessions row', S.length, 1);
  let s1 = S[0];
  eq('Status started', s1.Status, 'started');
  eq('EvaluatorCode G001', s1.EvaluatorCode, 'G001');
  eq('Part A', s1.Part, 'A');
  eq('SequenceIndex 0', s1.SequenceIndex, 0);
  eq('SeqSource server', s1.SeqSource, 'server');
  eq('ItemsTotal from Part before order is known', s1.ItemsTotal, 18);
  eq('ItemsDone 0', s1.ItemsDone, 0);
  eq('IsTest FALSE (boolean)', s1.IsTest, false);
  eq('Eval_board_years label', s1.Eval_board_years, '10–19년');
  eq('Eval_board_years_code', s1.Eval_board_years_code, 3);
  eq('Eval_ai_freq label', s1.Eval_ai_freq, '주 1–2회');
  eq('Eval_ai_freq_code', s1.Eval_ai_freq_code, 3);
  ok('no Eval_t2d_volume column (question removed)', !read(SS, 'GC_Sessions')[0].some(h => /t2d_volume/.test(h)));
  eq('device FormFactor', s1.FormFactor, 'mobile');
  eq('device ViewportW', s1.ViewportW, 390);
  eq('ConsentVersion', s1.ConsentVersion, GC_CONFIG.CONSENT_VERSION);
  eq('PartPreselected FALSE', s1.PartPreselected, false);
  eq('Src', s1.Src, 'qr');
  eq('BackendVersion', s1.BackendVersion, BACKEND_NOW);
  ok('FirstSeenAt is a Date', s1.FirstSeenAt instanceof Date);
  eq('GC_Raw logged gc_start', objs(SS, 'GC_Raw').filter(r => r.Action === 'gc_start').length, 1);
  ok('no CA sheets in the GC spreadsheet', ['RawJSON', 'Sessions', 'Responses', 'PhaseLong', 'Summary'].every(n => !SS.getSheetByName(n)));
  ok('CA evaluator code counter untouched', !('EVC_COUNTER' in props));
  eq('re-sent gc_start returns the same seq', post(base(p1, 'gc_start', { sequence_index: null })).seq_index, 0);
  eq('re-sent gc_start: still one row', objs(SS, 'GC_Sessions').length, 1);

  const p2 = physician('이다라', 'A'), p3 = physician('박마바', 'A'), p4 = physician('최사아', 'B');
  eq('second Part A session → seq 1 (least used)', startPh(env, p2).seq_index, 1);
  eq('third Part A session → seq 0 (tie → rotating counter)', startPh(env, p3).seq_index, 0);
  eq('first Part B session → seq 0 (own namespace)', startPh(env, p4).seq_index, 0);
  eq('GC_SEQ_COUNTER_A', props.GC_SEQ_COUNTER_A, '3');
  eq('GC_SEQ_COUNTER_B', props.GC_SEQ_COUNTER_B, '1');
  ok('CA SEQ_COUNTER untouched', !Object.keys(props).some(k => k.indexOf('SEQ_COUNTER') === 0));
  eq('codes G002–G004 in arrival order', objs(SS, 'GC_Sessions').map(r => r.EvaluatorCode).join(','), 'G001,G002,G003,G004');
  const p5 = physician('정자차', 'B', { seq: 1, seqSource: 'local' });
  eq('local seq recorded as given', startPh(env, p5).seq_index, 1);
  eq('SeqSource local', objs(SS, 'GC_Sessions').find(r => r.SessionId === p5.sid).SeqSource, 'local');

  // --- judgments: write, metadata from GC_ITEMS, edit, stale re-send ---
  delete props.GC_SUMMARY_DIRTY;
  const A1 = 'P051_deepseek|C1|Q2.2-04', A2 = 'P051_deepseek|C2|Q3.4-09';
  let r = post(base(p1, 'gc_judgment', { judgment: judgment(p1, A1, 'deducted', { item_order: 1, at: iso(60e3), ai_final: 'met' }) }));
  eq('gc_judgment ok', r.ok, true);
  post(base(p1, 'gc_judgment', { judgment: judgment(p1, A2, 'not_applicable', { item_order: 2, at: iso(120e3), comment: '=HYPERLINK("http://x","y")', ms: 45678, changes: 2 }) }));
  let J = objs(SS, 'GC_Judgments');
  eq('two judgment rows', J.length, 2);
  const j1 = J.find(x => x.ItemId === A1);
  eq('TargetKey from GC_ITEMS', j1.TargetKey, 'P051_deepseek|C1|P2');
  eq('UnitKey', j1.UnitKey, 'P051_deepseek');
  eq('Model derived from unit', j1.Model, 'deepseek');
  eq('PatientId', j1.PatientId, 'P051');
  eq('Combo', j1.Combo, 1);
  eq('Question', j1.Question, '2.2');
  eq('Element', j1.Element, 'Q2.2-04');
  eq('AuditMark', j1.AuditMark, 'major');
  eq('AuditCategory', j1.AuditCategory, ITEM[A1].audit.category);
  eq('RaterVerdict', j1.RaterVerdict, 'met');
  eq('AuditCorrected', j1.AuditCorrected, 'deducted');
  eq('AIFinal is server-authoritative (client sent met)', j1.AIFinal, 'deducted');
  eq('ClientMismatch records the client\'s different ai_final', j1.ClientMismatch, 'ai_final met ≠ deducted');
  eq('Agree TRUE', j1.Agree, true);
  eq('PhysVerdict', j1.PhysVerdict, 'deducted');
  eq('PhysVerdict_code 2', j1.PhysVerdict_code, 2);
  eq('AgreeWithRater FALSE', j1.AgreeWithRater, false);
  eq('AgreeWithAIFinal TRUE', j1.AgreeWithAIFinal, true);
  eq('UnitOrder (order P051_deepseek first)', j1.UnitOrder, 1);
  eq('ItemSec', j1.ItemSec, 30);
  eq('ActiveSec', j1.ActiveSec, 25);
  eq('TTFDSec', j1.TTFDSec, 12);
  eq('OpenedCriterion TRUE', j1.OpenedCriterion, true);
  eq('OpenedFullAnswer FALSE', j1.OpenedFullAnswer, false);
  eq('EvaluatorCode on judgment', j1.EvaluatorCode, 'G001');
  eq('Part on judgment', j1.Part, 'A');
  eq('SequenceIndex on judgment', j1.SequenceIndex, 0);
  ok('GC_Judgments has no Eval_* columns', read(SS, 'GC_Judgments')[0].every(h => !/^Eval_/.test(h)));
  eq('GC_Judgments header unchanged', JSON.stringify(read(SS, 'GC_Judgments')[0]), JSON.stringify(H_GC_JUDG));
  const j2 = J.find(x => x.ItemId === A2);
  eq('not_applicable code 3', j2.PhysVerdict_code, 3);
  eq('ClientMismatch empty when the site matches the server', j2.ClientMismatch, '');
  eq('disagree → Agree FALSE', j2.Agree, false);
  eq('ItemSec rounding (45678 ms → 45.7)', j2.ItemSec, 45.7);
  eq('Changes', j2.Changes, 2);
  eq('formula-like comment stored as text', rawCell(SS, 'GC_Judgments', (r, h) => r[h.indexOf('ItemId')] === A2, 'Comment'), '\'=HYPERLINK("http://x","y")');
  s1 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p1.sid);
  eq('session in_progress after judgment', s1.Status, 'in_progress');
  eq('ItemsDone recomputed', s1.ItemsDone, 2);
  eq('AgreeN', s1.AgreeN, 1);
  eq('DisagreeN', s1.DisagreeN, 1);
  eq('Order written', s1.Order, 'P051_deepseek > P011_gpt');
  eq('ItemsTotal from order', s1.ItemsTotal, 18);
  eq('GC_SUMMARY_DIRTY set by real judgment', props.GC_SUMMARY_DIRTY, '1');
  ok('CA SUMMARY_DIRTY not set by GC', props.SUMMARY_DIRTY !== '1');

  // edit (re-sent with a later answered_at) → upsert, counts recomputed
  post(base(p1, 'gc_judgment', { judgment: judgment(p1, A2, 'met', { item_order: 2, at: iso(180e3), comment: '다시 보니 충족' }) }));
  J = objs(SS, 'GC_Judgments');
  eq('edit: still two rows', J.length, 2);
  eq('edit: verdict replaced', J.find(x => x.ItemId === A2).PhysVerdict, 'met');
  s1 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p1.sid);
  eq('edit: AgreeN 2', s1.AgreeN, 2);
  eq('edit: DisagreeN 0', s1.DisagreeN, 0);
  // a stale re-send (older answered_at) does not overwrite the newer edit
  post(base(p1, 'gc_judgment', { judgment: judgment(p1, A2, 'deducted', { item_order: 2, at: iso(120e3) }) }));
  eq('stale re-send ignored', objs(SS, 'GC_Judgments').find(x => x.ItemId === A2).PhysVerdict, 'met');

  // --- finish (all 18 judgments), then re-send ---
  const ids = partItems('A');
  const all = ids.map((id, i) => {
    if (id === A2) return judgment(p1, A2, 'met', { item_order: 2, at: iso(180e3), comment: '다시 보니 충족' });
    return judgment(p1, id, i === 5 ? (ITEM[id].final === 'met' ? 'deducted' : 'met') : ITEM[id].final, { item_order: i + 1, at: iso((i + 1) * 60e3) });
  });
  const updA2 = objs(SS, 'GC_Judgments').find(x => x.ItemId === A2).ServerUpdatedAt;
  const fin = base(p1, 'gc_finish', {
    judgments: all, end_items: endItems(4, 5), overall_comment: '+수고하셨습니다',
    session: { started_at: iso(0), finished_at: iso(20 * 60e3), total_active_ms: 600000, total_wall_ms: 900000, resumes: 1, send_failures: 0 }, device: DEVICE
  });
  eq('gc_finish ok', post(fin).ok, true);
  J = objs(SS, 'GC_Judgments').filter(x => x.SessionId === p1.sid);
  eq('finish: 18 judgment rows, no duplicates', J.length, 18);
  ok('finish: identical re-sent judgment skipped (ServerUpdatedAt kept)', J.find(x => x.ItemId === A2).ServerUpdatedAt === updA2);
  s1 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p1.sid);
  eq('finish: Status completed', s1.Status, 'completed');
  eq('finish: ItemsDone 18', s1.ItemsDone, 18);
  eq('finish: AgreeN 17', s1.AgreeN, 17);
  eq('finish: DisagreeN 1', s1.DisagreeN, 1);
  eq('finish: End_info_sufficient', s1.End_info_sufficient, '4 · 그렇다');
  eq('finish: End_info_sufficient_code', s1.End_info_sufficient_code, 4);
  eq('finish: End_hitl_acceptable_code', s1.End_hitl_acceptable_code, 5);
  eq('finish: TotalActiveMin', s1.TotalActiveMin, 10);
  eq('finish: TotalWallMin', s1.TotalWallMin, 15);
  eq('finish: Resumes', s1.Resumes, 1);
  eq('finish: FinishedAt is a Date (초 단위 표시)', s1.FinishedAt instanceof Date && s1.FinishedAt.toISOString(), iso(20 * 60e3));
  eq('finish: OverallComment stored as text', rawCell(SS, 'GC_Sessions', (r, h) => r[h.indexOf('SessionId')] === p1.sid, 'OverallComment'), "'+수고하셨습니다");
  const snap = JSON.stringify(objs(SS, 'GC_Judgments').map(x => [x.SessionId, x.ItemId, x.PhysVerdict, String(x.ServerUpdatedAt)]));
  eq('finish re-sent ok', post(Object.assign({}, fin, { msg_id: uuid() })).ok, true);
  eq('finish re-send: judgments unchanged (idempotent)', JSON.stringify(objs(SS, 'GC_Judgments').map(x => [x.SessionId, x.ItemId, x.PhysVerdict, String(x.ServerUpdatedAt)])), snap);
  s1 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p1.sid);
  eq('finish re-send: still completed, ItemsDone 18', s1.Status + '/' + s1.ItemsDone, 'completed/18');
  eq('finish re-send: one session row', objs(SS, 'GC_Sessions').filter(x => x.SessionId === p1.sid).length, 1);
  // late message after completion
  post(base(p1, 'gc_judgment', { judgment: judgment(p1, A1, 'met', { at: iso(30e3) }), session: { total_active_ms: 1000 } }));
  s1 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p1.sid);
  eq('late stale judgment: status does not regress', s1.Status, 'completed');
  eq('late stale judgment: verdict kept', objs(SS, 'GC_Judgments').find(x => x.SessionId === p1.sid && x.ItemId === A1).PhysVerdict, 'deducted');
  eq('late message: time summary not rolled back', s1.TotalActiveMin, 10);
  post(base(p1, 'gc_progress', { progress: { furthest_unit: 1, furthest_item: 2, items_done: 2, last_activity_at: iso(1) } }));
  eq('progress after completion ignored', objs(SS, 'GC_Sessions').find(x => x.SessionId === p1.sid).FurthestUnit, '');
  // 6 starts (incl. re-send) + 4 judgments + 2 finishes + 1 late judgment + 1 progress; rejected/busy requests are not logged
  eq('GC_Raw logs every accepted GC request', objs(SS, 'GC_Raw').length, 14);
  // GC_Raw.Payload = the request as received: valid JSON, no server-added keys (v4 must not copy the case-set data into every row)
  const rawP = objs(SS, 'GC_Raw').map(x => String(x.Payload).replace(/^'/, ''));
  const parsed = rawP.map(t => { try { return JSON.parse(t); } catch (e) { return null; } });
  ok('GC_Raw.Payload: every row parses as JSON', parsed.every(Boolean), rawP.filter((t, i) => !parsed[i]).map(t => t.slice(-40)).join(' | '));
  ok('GC_Raw.Payload: no server-added keys (_set, _gcev)', parsed.every(o => o && !('_set' in o) && !('_gcev' in o)),
    parsed.filter(o => o && ('_set' in o || '_gcev' in o)).map(o => Object.keys(o).filter(k => k[0] === '_').join(',')).join(' | '));
  ok('GC_Raw.Payload: a judgment row stays small (< 4,000 chars)', rawP.filter((t, i) => parsed[i] && parsed[i].action === 'gc_judgment').every(t => t.length < 4000),
    rawP.map(t => t.length).join(','));

  // --- progress ---
  post(base(p2, 'gc_progress', { progress: { furthest_unit: 1, furthest_item: 3, items_done: 2, last_activity_at: iso(5e3) } }));
  const s2 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p2.sid);
  eq('progress: FurthestUnit', s2.FurthestUnit, 1);
  eq('progress: FurthestItem', s2.FurthestItem, 3);
  eq('progress: LastActivityAt is a Date', s2.LastActivityAt instanceof Date && s2.LastActivityAt.toISOString(), iso(5e3));
  eq('progress: status unchanged', s2.Status, 'started');
  const p6 = physician('윤가가', 'B', { seq: 1, order: ['P051_gpt', 'P011_deepseek'] });
  post(base(p6, 'gc_progress', { progress: { furthest_unit: 2, furthest_item: 9, items_done: 8, last_activity_at: iso(9e3) } }));
  const s6 = objs(SS, 'GC_Sessions').find(x => x.SessionId === p6.sid);
  eq('progress for unseen session creates a started row', s6 && s6.Status, 'started');
  eq('progress-created row: Part and ItemsTotal', s6.Part + '/' + s6.ItemsTotal, 'B/11');

  // --- same person, continuation (Part B, linked) → same code; name normalised ---
  const p1b = physician('김가나', 'B', { evId: p1.evId, ordinal: 2, linked: p1.sid });
  startPh(env, p1b);
  const s1b = objs(SS, 'GC_Sessions').find(x => x.SessionId === p1b.sid);
  eq('continuation: same code (whitespace-insensitive name)', s1b.EvaluatorCode, 'G001');
  eq('continuation: SessionOrdinal 2', s1b.SessionOrdinal, 2);
  eq('continuation: LinkedSessionId', s1b.LinkedSessionId, p1.sid);
  eq('continuation: ConsentInherited', s1b.ConsentInherited, true);

  // --- test session ---
  delete props.GC_SUMMARY_DIRTY;
  const t1 = physician('테스트', 'A', { test: true });
  const rt = startPh(env, t1);
  ok('test session: random seq within range', rt.seq_index === 0 || rt.seq_index === 1);
  post(base(t1, 'gc_judgment', { judgment: Object.assign(judgment(t1, A1, 'met'), { item_id: 'P051_deepseek|C9|Q4.9-99' }) }));
  const tj = objs(SS, 'GC_Judgments').find(x => x.SessionId === t1.sid);
  eq('test session: code GT001', objs(SS, 'GC_Sessions').find(x => x.SessionId === t1.sid).EvaluatorCode, 'GT001');
  eq('test session: IsTest TRUE on judgment', tj.IsTest, true);
  eq('unknown ItemId: TargetKey derived from the id', tj.TargetKey, 'P051_deepseek|C9|P4');
  ok('test judgment does not mark the GC summary dirty', props.GC_SUMMARY_DIRTY !== '1');
  ok('test session does not advance the balanced counter', props.GC_SEQ_COUNTER_A === '3');
  // error path → logged to GC_Raw with the error, not to RawJSON
  const bad = post(base(t1, 'gc_finish', { judgments: 5 }));
  eq('error path returns ok:false', bad.ok, false);
  ok('error path logged to GC_Raw with Error', objs(SS, 'GC_Raw').some(x => x.Action === 'gc_finish' && x.SessionId === t1.sid && String(x.Error) !== ''));
  ok('error path: no RawJSON sheet', !SS.getSheetByName('RawJSON'));

  // --- CA payloads are not accepted by the GC project (CA keeps its own project and spreadsheet) ---
  const caSid = uuid();
  const caBase = (action, extra) => Object.assign({ action, msg_id: uuid(), client_time: iso(0), study_id: 'T2D-CA-2026', app_version: '2026-11-19.ca-v3.3',
    data_version: 'd', session_id: caSid, is_test: false, evaluator: { name: '홍길동', role: 'resident' }, study_type: 'A', n_sequences: 2 }, extra || {});
  const nRaw = objs(SS, 'GC_Raw').length;
  eq('CA start rejected', post(caBase('start', { device: DEVICE })).error, 'bad request');
  eq('CA case rejected', post(caBase('case', { case: { case_key: 'P051_deepseek' } })).error, 'bad request');
  eq('CA start with GC study id still rejected', post(caBase('start', { study_id: 'T2D-GC-2026' })).error, 'bad request');
  ok('CA payloads write nothing', !objs(SS, 'GC_Sessions').some(x => x.SessionId === caSid) && objs(SS, 'GC_Raw').length === nRaw &&
    !SS.getSheetByName('Sessions'));
  ok('CA summary flags untouched', props.SUMMARY_DIRTY === undefined && !Object.keys(props).some(k => /^(SEQ_COUNTER|EV[CT]_)/.test(k)));
})();

// =====================================================================
// 3) Adjudication + summary with synthetic multi-physician judgments
// =====================================================================
(function adjudication() {
  const env = makeEnv();
  const { post, SS, props, ctx } = env;
  // item aliases (see docs/GC_CONTRACT.md data; finals in comments)
  const a = {
    a1: 'P051_deepseek|C1|Q2.2-04',  // ✗ final deducted (rater met)
    a2: 'P051_deepseek|C2|Q3.4-09',  // △ met
    a4: 'P051_deepseek|C1|Q3.8-15',  // ✗ met (rater deducted)
    a5: 'P051_deepseek|C1|Q4.2-11',  // ✗ met
    a7: 'P051_deepseek|C1|Q5.4-01',  // ✗ met
    a8: 'P051_deepseek|C1|Q5.4-10',  // △ deducted
    b3: 'P011_gpt|C3|Q3.1-03',       // ✗ deducted (rater met)
    c1: 'P011_deepseek|C1|Q2.2-04',  // △ met
    c2: 'P011_deepseek|C1|Q3.2-05',  // △ met
    c3: 'P011_deepseek|C3|Q4.2-03',  // ✗ met
    c4: 'P011_deepseek|C1|Q4.2-11',  // ✗ met
    c7: 'P011_deepseek|C3|Q4.2-17',  // ✗ met
    d1: 'P051_gpt|C3|Q2.1-02',       // ✗ met (rater deducted)
    d2: 'P051_gpt|C2|Q5.3-03',       // △ met
    d3: 'P051_gpt|C3|Q5.3-03'        // △ met
  };
  const NA = 'not_applicable';
  const PROFILE = [
    // ai_freq: G1 거의 매일, G2 주 3–6회, G3 거의 매일, G4 사용한 적 없음, G5 주 1회 미만, G6 주 1–2회 (→ [2], [4-3])
    { board_years: ['5–9년', 2], setting: ['상급종합병원', 1], ai_freq: ['거의 매일', 5] },
    { board_years: ['10–19년', 3], setting: ['종합병원', 2], ai_freq: ['주 3–6회', 4] },
    { board_years: ['10–19년', 3], setting: ['상급종합병원', 1], ai_freq: ['거의 매일', 5] },
    { board_years: ['20년 이상', 4], setting: ['병원·의원', 3], ai_freq: ['사용한 적 없음', 1] },
    { board_years: ['5년 미만', 1], setting: ['상급종합병원', 1], ai_freq: ['주 1회 미만', 2] },
    { board_years: ['10–19년', 3], setting: ['상급종합병원', 1], ai_freq: ['주 1–2회', 3] }
  ];
  const mk = (name, part, i, extra) => {
    const pr = PROFILE[i];
    const f = {}, c = {};
    Object.keys(pr).forEach(k => { f[k] = pr[k][0]; c[k] = pr[k][1]; });
    return physician(name, part, Object.assign({ fields: f, codes: c }, extra || {}));
  };
  const G1 = mk('일번', 'A', 0), G2 = mk('이번', 'A', 1), G3 = mk('삼번', 'A', 2), G4 = mk('사번', 'B', 3), G5 = mk('오번', 'B', 4), G6 = mk('육번', 'B', 5);
  const plan = (ph, ids, over, ms, comments) => ids.map((id, i) => judgment(ph, id, over[id] !== undefined ? over[id] : ITEM[id].final,
    { item_order: i + 1, at: iso((i + 1) * 60e3), ms, comment: (comments || {})[id] || '' }));
  const finish = (ph, js, ends) => post(base(ph, 'gc_finish', { judgments: js, end_items: endItems(ends[0], ends[1]), overall_comment: '',
    session: { started_at: iso(0), finished_at: iso(30 * 60e3), total_active_ms: 20 * 60e3, total_wall_ms: 25 * 60e3, resumes: 0, send_failures: 0 }, device: DEVICE }));
  const partA = partItems('A'), partB = partItems('B');

  // views: 3 GC (2 devices) + 1 GC test + 1 CA (rejected by this project)
  const view = (study, app, dev, test) => post({ action: 'view', msg_id: uuid(), client_time: iso(0), study_id: study, app_version: app, is_test: !!test,
    visit_id: uuid(), device_id: dev, entry: { src: 'qr' }, form_factor: 'mobile' });
  view('T2D-GC-2026', GC_CONFIG.APP_VERSION, 'dev-g1'); view('T2D-GC-2026', GC_CONFIG.APP_VERSION, 'dev-g1'); view('T2D-GC-2026', GC_CONFIG.APP_VERSION, 'dev-g2');
  view('T2D-GC-2026', GC_CONFIG.APP_VERSION, 'dev-gt', true); view('T2D-CA-2026', '2026-11-19.ca-v3.3', 'dev-c1');

  [G1, G2, G3, G4, G5, G6].forEach(ph => startPh(env, ph));
  finish(G1, plan(G1, partA, { [a.a1]: 'met', [a.a4]: 'deducted', [a.a5]: NA, [a.a8]: NA, [a.b3]: 'met' }, 30000, { [a.a1]: '환자 기록 확인' }), [3, 4]);
  finish(G2, plan(G2, partA, { [a.a1]: 'met', [a.a4]: 'deducted', [a.a5]: NA, [a.a7]: 'deducted', [a.a8]: NA, [a.b3]: 'met' }, 40000, { [a.a7]: '=근거 부족' }), [4, 4]);
  finish(G3, plan(G3, partA, { [a.a1]: 'met', [a.a5]: 'deducted', [a.a7]: NA, [a.a8]: NA }, 50000, { [a.a1]: '동의' }), [2, 5]);
  finish(G4, plan(G4, partB.filter(id => id !== a.c2), { [a.c1]: 'deducted', [a.c3]: 'deducted', [a.c4]: 'deducted', [a.c7]: NA, [a.d1]: 'deducted' }, 20000), [4, 5]);
  plan(G5, partB.filter(id => id !== a.c1 && id !== a.c2), { [a.c3]: 'deducted', [a.c4]: 'deducted', [a.c7]: NA }, 60000)
    .forEach(j => post(base(G5, 'gc_judgment', { judgment: j })));
  plan(G6, [a.d2, a.d3], { [a.d3]: 'deducted' }, 10000).forEach(j => post(base(G6, 'gc_judgment', { judgment: j })));
  // G1 again (second Part A attempt, later): changes a2 → latest wins for G001
  const G1b = mk('일번', 'A', 0, { ordinal: 1 });
  startPh(env, G1b);
  post(base(G1b, 'gc_judgment', { judgment: judgment(G1b, a.a2, 'deducted', { at: iso(5 * 3600e3), ms: 30000 }) }));
  // test physician: excluded unless includeTests
  const T = mk('테스트', 'B', 0, { test: true });
  startPh(env, T);
  post(base(T, 'gc_judgment', { judgment: judgment(T, a.c2, 'deducted') }));
  eq('codes G001–G006 + GT001', objs(SS, 'GC_Sessions').map(r => r.EvaluatorCode).join(','), 'G001,G002,G003,G004,G005,G006,G001,GT001');
  eq('GC_SUMMARY_DIRTY set', props.GC_SUMMARY_DIRTY, '1');

  let res;
  try { res = ctx.buildGcSummary(false); ok('buildGcSummary(false) runs', true); }
  catch (e) { ok('buildGcSummary(false) runs', false, e.stack); return; }
  ok('GC_SUMMARY_DIRTY cleared', props.GC_SUMMARY_DIRTY !== '1');
  ok('buildGcSummary does not touch CA flags', props.SUMMARY_DIRTY === undefined);
  ok('GC_SUMMARY_BUILT_AT recorded', /^\d{4}-/.test(props.GC_SUMMARY_BUILT_AT || ''));
  eq('result: physicians', res.physicians, 6);
  eq('result: counted judgments', res.judgments, 75);

  // --- GC_Adjudication ---
  const ADJ = read(SS, 'GC_Adjudication');
  eq('GC_Adjudication header = contract', JSON.stringify(ADJ[0]), JSON.stringify(H_ADJ));
  eq('GC_Adjudication one row per flagged item', ADJ.length - 1, 29);
  const A = id => { const o = objs(SS, 'GC_Adjudication').find(x => x.ItemId === id); return o || {}; };
  const st = id => A(id).Status + ' → ' + A(id).Adjudicated;
  eq('a1 unanimous met (AI final deducted)', st(a.a1), '확정(만장일치) → met');
  eq('a2 latest-wins per physician → majority met', st(a.a2), '확정(다수결) → met');
  eq('a2 N counts each physician once', A(a.a2).N, 3);
  eq('a2 AgreeN', A(a.a2).AgreeN, 2);
  eq('a4 majority deducted', st(a.a4), '확정(다수결) → deducted');
  eq('a5 majority not_applicable', st(a.a5), '확정(다수결) → not_applicable');
  eq('a7 1/1/1 → further review, AI final kept', st(a.a7), '추가 검토 필요 → met');
  eq('a8 unanimous not_applicable', st(a.a8), '확정(만장일치) → not_applicable');
  eq('b3 majority met', st(a.b3), '확정(다수결) → met');
  eq('c1 single physician → provisional', st(a.c1), '잠정(1인) → deducted');
  eq('c2 no physician (test excluded) → pending, AI final kept', st(a.c2), '대기 → met');
  eq('c2 N = 0', A(a.c2).N, 0);
  eq('c3 n=2 unanimous deducted', st(a.c3), '확정(만장일치) → deducted');
  eq('c7 unanimous not_applicable', st(a.c7), '확정(만장일치) → not_applicable');
  eq('d1 n=2 split → further review', st(a.d1), '추가 검토 필요 → met');
  eq('d2 n=3 unanimous', st(a.d2), '확정(만장일치) → met');
  eq('d3 2:1 majority met', st(a.d3), '확정(다수결) → met');
  eq('a5 counts', [A(a.a5).Met, A(a.a5).Deducted, A(a.a5).NotApplicable].join('/'), '0/1/2');
  eq('Comments joined with codes', A(a.a1).Comments, 'G001: 환자 기록 확인 / G003: 동의');
  eq('formula-like comment guarded in GC_Adjudication', rawCell(SS, 'GC_Adjudication', (r, h) => r[h.indexOf('ItemId')] === a.a7, 'Comments'), "'G002: =근거 부족");
  const statusCount = s => objs(SS, 'GC_Adjudication').filter(x => x.Status === s).length;
  eq('status totals 20/5/1/2/1', ['확정(만장일치)', '확정(다수결)', '잠정(1인)', '추가 검토 필요', '대기'].map(statusCount).join('/'), '20/5/1/2/1');

  // --- GC_Concordance (hand-computed) ---
  const CONC = read(SS, 'GC_Concordance');
  eq('GC_Concordance header = contract', JSON.stringify(CONC[0]), JSON.stringify(H_CONC));
  eq('GC_Concordance one row per TargetKey (4 × 13)', CONC.length - 1, 52);
  const C = k => objs(SS, 'GC_Concordance').find(x => x.TargetKey === k) || {};
  const cc = k => [C(k).N_AI, C(k).Met_Raw, C(k).Met_AI, C(k).N_Adj, C(k).Met_Adj, C(k).ConcordanceScore].join(' ');
  eq('P051_deepseek|C1|P2: a1 deducted→met (+1)', cc('P051_deepseek|C1|P2'), '7 5 4 7 5 0.7143');
  eq('P051_deepseek|C1|P2 Score_Raw / Score_AI', C('P051_deepseek|C1|P2').Score_Raw + ' ' + C('P051_deepseek|C1|P2').Score_AI, '0.7143 0.5714');
  eq('P051_deepseek|C1|P3: a4 met→deducted (−1)', cc('P051_deepseek|C1|P3'), '25 22 23 25 22 0.88');
  eq('P051_deepseek|C1|P4: a5 met→n/a (n−1, met−1)', cc('P051_deepseek|C1|P4'), '16 13 14 15 13 0.8667');
  eq('P051_deepseek|C1|P5: a8 deducted→n/a (n−1), a7 kept', cc('P051_deepseek|C1|P5'), '18 8 9 17 9 0.5294');
  eq('P051_deepseek|C1|P5 flagged/adjudicated/pending', [C('P051_deepseek|C1|P5').FlaggedItems, C('P051_deepseek|C1|P5').Adjudicated, C('P051_deepseek|C1|P5').Pending].join('/'), '2/1/1');
  eq('P051_deepseek|C2|P3: no change', cc('P051_deepseek|C2|P3'), '27 25 25 27 25 0.9259');
  eq('P011_gpt|C3|P3: b3 deducted→met (+1)', cc('P011_gpt|C3|P3'), '17 16 14 17 15 0.8824');
  eq('P011_deepseek|C1|P2: provisional c1 applied', cc('P011_deepseek|C1|P2'), '7 7 7 7 6 0.8571');
  eq('P011_deepseek|C1|P3: pending c2 keeps AI score', cc('P011_deepseek|C1|P3'), '17 16 16 17 16 0.9412');
  eq('P011_deepseek|C1|P3 pending count', C('P011_deepseek|C1|P3').Pending, 1);
  eq('P011_deepseek|C1|P4: c4 met→deducted', cc('P011_deepseek|C1|P4'), '19 17 18 19 17 0.8947');
  eq('P011_deepseek|C3|P4: c3 deducted, c7 n/a', cc('P011_deepseek|C3|P4'), '18 14 17 17 15 0.8824');
  eq('P051_gpt|C3|P2: d1 under review keeps AI', cc('P051_gpt|C3|P2'), '7 5 6 7 6 0.8571');
  eq('P051_gpt|P1 (no flagged items)', cc('P051_gpt|P1') + ' ' + C('P051_gpt|P1').FlaggedItems, '2 2 2 2 2 1 0');
  eq('Phase 1 row sorted first per unit', CONC[1][0], Object.keys(GC_DATA.units)[0] + '|P1');

  // --- GC_Summary ---
  const S = read(SS, 'GC_Summary');
  ok('GC_Summary has sections [0]–[8]', Array.from({ length: 9 }, (_, i) => i).every(i => S.some(r => String(r[0]).startsWith('[' + i + ']'))));
  const names = [G1, G2, G3, G4, G5, G6, T].map(p => p.name);
  ok('no physician names in GC_Summary / GC_Adjudication / GC_Concordance', ['GC_Summary', 'GC_Adjudication', 'GC_Concordance']
    .every(n => !read(SS, n).some(r => r.some(v => names.indexOf(String(v)) >= 0))));
  const s1 = section(S, 1);
  const tot = row(s1, r => r[0] === '전체');
  eq('[1] GC visits (test + CA excluded)', tot[1], 3);
  eq('[1] GC visiting devices', tot[2], 2);
  eq('[1] sessions started', tot[3], 7);
  eq('[1] in progress', tot[5], 3);
  eq('[1] completed', tot[6], 4);
  eq('[1] completion rate 4/7', tot[8], 0.571);
  eq('[1] Part A sessions', row(s1, r => r[0] === 'Part A')[3], 4);
  eq('[1] physicians', row(s1, r => String(r[0]).startsWith('참여 전문의'))[1], 6);
  const s2 = section(S, 2);
  eq('[2] board_years 10–19년 n (G002, G003, G006)', row(s2, r => r[1] === '10–19년')[2], 3);
  eq('[2] board_years 10–19년 %', row(s2, r => r[1] === '10–19년')[3], 50);
  eq('[2] setting 상급종합병원 n', row(s2, r => r[1] === '상급종합병원')[2], 4);
  eq('[2] ai_freq 거의 매일 n / % (G001, G003)', row(s2, r => r[1] === '거의 매일').slice(2, 4).join('/'), '2/33.3');
  ok('[2] ai_freq listed in GC_OPT order', ['사용한 적 없음', '주 1회 미만', '주 1–2회', '주 3–6회', '거의 매일']
    .map(l => s2.findIndex(r => r[1] === l)).every((v, i, a) => v > 0 && (i === 0 || v > a[i - 1])));
  ok('[2] no t2d_volume row', !s2.some(r => /t2d_volume|진료량/.test(String(r[0]))));
  const s3 = section(S, 3);
  eq('[3] status table: 확정(만장일치) total', row(s3, r => r[0] === '확정(만장일치)')[1], 20);
  eq('[3] status table: ✓ column (none in v1)', row(s3, r => r[0] === '합계')[6], 0);
  eq('[3] status table: changed among decided', row(s3, r => r[0] === '합계')[7], 9);
  const s4 = section(S, 4);
  const all = row(s4, r => r[0] === '전체' && r[2] === 75);
  const wa = wilson(50, 75), wr = wilson(36, 75);
  eq('[4] agree with AI final 50/75', all[3], 50); eq('[4] rate', all[4], 0.667);
  eq('[4] Wilson low', all[5], r3(wa[0])); eq('[4] Wilson high', all[6], r3(wa[1]));
  eq('[4] agree with raw Rater 36/75', all[7], 36); eq('[4] rater rate', all[8], 0.48);
  eq('[4] rater Wilson low', all[9], r3(wr[0])); eq('[4] rater Wilson high', all[10], r3(wr[1]));
  const maj = row(s4, r => r[0] === '감사 표시' && String(r[1]).startsWith('✗'));
  eq('[4] ✗ judgments / agree final / agree rater', [maj[2], maj[3], maj[7]].join('/'), '47/28/14');
  const min = row(s4, r => r[0] === '감사 표시' && String(r[1]).startsWith('△'));
  eq('[4] △ judgments / agree final / agree rater (equal: no correction)', [min[2], min[3], min[7]].join('/'), '28/22/22');
  // audit marks are named as on the item screen (gc/gc.js MARK): ✗ 판정 보정 / △ 미세한 오류
  eq('[4] audit mark labels match the screen', [maj[1], min[1]].join(' | '), '✗ (판정 보정) | △ (미세한 오류)');
  ok('summary uses no old mark names (판정 수정 / 경미한 지적)', !S.some(r => r.some(c => /판정 수정|경미한 지적/.test(String(c)))));
  const it = row(s4, r => r[0] === '전체' && r[1] === 26);
  eq('[4-2] decided items equal to AI final 17/26', it[2] + '/' + it[3], '17/0.654');
  // [4-3] AI 사용 빈도별 AI 최종 동의율. Hand count (latest per physician, final = ITEM.final):
  //   G001 Part A 18 − 6 disagree (a1, a4, a5, a8, b3 + a2 changed later) = 12; G002 18 − 6 = 12; G003 18 − 4 = 14;
  //   G004 10 − 5 = 5; G005 9 − 3 = 6; G006 2 − 1 = 1  → 거의 매일 = G001 + G003 = 26/36
  const i43 = s4.findIndex(r => String(r[0]).startsWith('[4-3]'));
  ok('[4-3] AI use frequency table present inside [4]', i43 > 0);
  const f43 = s4.slice(i43);
  const fr = l => row(f43, r => r[0] === l);
  const frs = l => fr(l).slice(1, 6).join('/');
  eq('[4-3] header', JSON.stringify(f43[1].slice(0, 8)), JSON.stringify(['AI 사용 빈도 (ai_freq)', '코드', '전문의 n', '판정 n', 'AI 최종 동의 n', 'AI 최종 동의율', '95% CI 하한', '95% CI 상한']));
  eq('[4-3] 사용한 적 없음 code/phys/n/agree/rate', frs('사용한 적 없음'), '1/1/10/5/0.5');
  eq('[4-3] 주 1회 미만', frs('주 1회 미만'), '2/1/9/6/' + r3(6 / 9));
  eq('[4-3] 주 1–2회', frs('주 1–2회'), '3/1/2/1/0.5');
  eq('[4-3] 주 3–6회', frs('주 3–6회'), '4/1/18/12/' + r3(12 / 18));
  eq('[4-3] 거의 매일 (2 physicians)', frs('거의 매일'), '5/2/36/26/' + r3(26 / 36));
  const w43 = wilson(26, 36);
  eq('[4-3] 거의 매일 Wilson CI', fr('거의 매일').slice(6, 8).join('/'), r3(w43[0]) + '/' + r3(w43[1]));
  eq('[4-3] 전체 = [4] 전체', fr('전체').slice(2, 6).join('/'), '6/75/50/' + r3(50 / 75));
  ok('[4-3] no (미응답) row when every physician answered', !f43.some(r => String(r[0]).startsWith('(미응답')));
  const s5 = section(S, 5);
  const pa = row(s5, r => r[0] === 'Part A'), pb = row(s5, r => r[0] === 'Part B'), pt = row(s5, r => r[0] === '전체');
  eq('[5] Part A percent agreement = 43/54', pa[4], r3(43 / 54));
  eq('[5] Part A Fleiss kappa = 684/1278', pa[6], r3(684 / 1278));
  eq('[5] Part A raters per item', pa[3], '3');
  eq('[5] Part A unanimous ratio 13/18', pa[5], r3(13 / 18));
  eq('[5] Part B percent agreement = (22/3)/9', pb[4], r3(22 / 27));
  eq('[5] Part B kappa not computed (unequal n)', pb[6], '');
  eq('[5] overall percent agreement = 65/81', pt[4], r3(65 / 81));
  const s6 = section(S, 6);
  const sc = (u, scope) => row(s6, r => r[0] === u && r[2] === scope);
  const p25 = sc('P051_deepseek', 'Phase 2–5');
  eq('[6] P051_deepseek Phase 2–5 N/raw/AI', [p25[3], p25[4], p25[6]].join('/'), '204/150/153');
  eq('[6] P051_deepseek Phase 2–5 scores raw → AI → adjudicated', [p25[5], p25[7], p25[10]].join(' → '), [r4(150 / 204), r4(153 / 204), r4(152 / 202)].join(' → '));
  eq('[6] P051_deepseek Phase 2–5 N_adj/Met_adj', p25[8] + '/' + p25[9], '202/152');
  const c1 = sc('P051_deepseek', '조합 1 (Phase 2–5)');
  eq('[6] P051_deepseek combo 1 adjusted 49/64', [c1[3], c1[6], c1[8], c1[9], c1[10]].join('/'), ['66', '50', '64', '49', r4(49 / 64)].join('/'));
  eq('[6] P051_deepseek Phase 1', [sc('P051_deepseek', 'Phase 1')[3], sc('P051_deepseek', 'Phase 1')[10]].join('/'), '2/1');
  const s7 = section(S, 7);
  const tm = row(s7, r => String(r[0]).startsWith('판정 화면 표시 시간') && r[1] === '전체');
  eq('[7] item time n (all non-test judgment rows)', tm[2], 76);
  eq('[7] item time median / Q1 / Q3', [tm[3], tm[4], tm[5]].join('/'), '40/30/50');
  const s8 = section(S, 8);
  const e1 = row(s8, r => r[0] === 'info_sufficient'), e2 = row(s8, r => r[0] === 'hitl_acceptable');
  eq('[8] info_sufficient n / dist / ≥4 rate / median', [e1[2], e1.slice(3, 8).join(''), e1[8], e1[9]].join(' '), '4 01120 0.5 3.5');
  eq('[8] hitl_acceptable ≥4 rate / median', [e2[8], e2[9]].join(' '), '1 4.5');

  if (DUMP) {
    fs.mkdirSync(DUMP, { recursive: true });
    ['GC_Summary', 'GC_Adjudication', 'GC_Concordance', 'GC_Sessions', 'GC_Judgments'].forEach(n => fs.writeFileSync(path.join(DUMP, n + '.tsv'),
      read(SS, n).map(r => r.map(v => (v instanceof Date ? v.toISOString() : String(v))).join('\t').replace(/\t+$/, '')).join('\n') + '\n'));
    console.log('dumped GC sheets as TSV to ' + DUMP);
  }

  // --- includeTests ---
  ctx.buildGcSummaryIncludingTests();
  eq('includeTests: c2 provisional from the test judgment', objs(SS, 'GC_Adjudication').find(x => x.ItemId === a.c2).Status, '잠정(1인)');
  ctx.buildGcSummary(false);
  eq('rebuild without tests: c2 pending again', objs(SS, 'GC_Adjudication').find(x => x.ItemId === a.c2).Status, '대기');

  // --- GC_Codebook (the GC spreadsheet's own codebook) ---
  const CB = read(SS, 'GC_Codebook');
  eq('GC_Codebook header', JSON.stringify(CB[0]), JSON.stringify(['Sheet', 'Column', 'Description', 'Type / values', 'InSheet']));
  ok('GC_Codebook lists every GC sheet', ['Visits', 'GC_Sessions', 'GC_Judgments', 'GC_Raw', 'GC_Adjudication', 'GC_Concordance'].every(n => CB.some(r => r[0] === n)));
  ok('GC_Codebook: every contract column of GC_Sessions / GC_Judgments listed and present', H_GC_SESS.every(c => CB.some(r => r[0] === 'GC_Sessions' && r[1] === c && r[4] === 'Y')) &&
    H_GC_JUDG.every(c => CB.some(r => r[0] === 'GC_Judgments' && r[1] === c && r[4] === 'Y')));
  ok('GC_Codebook: dynamic Eval_* / End_* columns listed', ['Eval_board_years', 'Eval_board_years_code', 'End_info_sufficient', 'End_hitl_acceptable_code']
    .every(c => CB.some(r => r[0] === 'GC_Sessions' && r[1] === c && r[4] === 'Y')));
  eq('GC_Codebook: Eval_ai_freq documents codes 1–5', (CB.find(r => r[0] === 'GC_Sessions' && r[1] === 'Eval_ai_freq') || [])[3],
    '1 사용한 적 없음, 2 주 1회 미만, 3 주 1–2회, 4 주 3–6회, 5 거의 매일');
  ok('GC_Codebook: Eval_ai_freq_code listed', CB.some(r => r[0] === 'GC_Sessions' && r[1] === 'Eval_ai_freq_code' && r[4] === 'Y'));
  ok('GC_Codebook: no t2d_volume definition', !CB.some(r => /t2d_volume/.test(String(r[1]))));
  eq('GC_Codebook: AuditMark names as on screen', (CB.find(r => r[1] === 'AuditMark') || [])[3], 'major = ✗ 판정 보정 / minor = △ 미세한 오류 / ok = ✓ 문제 없음 (세트 v3~)');
  eq('GC_Codebook: End_ item code described', (CB.find(r => r[0] === 'GC_Sessions' && r[1] === 'End_hitl_acceptable_code') || [])[3], '정수 (선택지 순서, 1부터)');
  eq('GC_Codebook: Visits.TypeParam = ?part', (CB.find(r => r[0] === 'Visits' && r[1] === 'TypeParam') || [])[2], '링크로 미리 지정된 Part (?part=)');
  ok('GC_Codebook descriptions are filled', CB.slice(1).every(r => String(r[2]).length > 0 && String(r[2]).indexOf('설명 없음') < 0),
    CB.filter(r => String(r[2]).indexOf('설명 없음') >= 0).map(r => r[0] + '.' + r[1]).join(', '));
  ok('no CA sheets written by the GC summary', ['Summary', 'AnalysisLong', 'Codebook', 'Concordance'].every(n => !SS.getSheetByName(n)));

  // --- 10-minute trigger (refreshGcSummaryIfDirty) ---
  post(base(G6, 'gc_judgment', { judgment: judgment(G6, a.d2, 'deducted', { at: iso(9 * 3600e3) }) }));
  eq('new GC judgment marks GC dirty', props.GC_SUMMARY_DIRTY, '1');
  env.lock.busy = true;
  eq('refreshGcSummaryIfDirty skips when lock busy', ctx.refreshGcSummaryIfDirty(), false);
  eq('GC dirty flag kept when skipped', props.GC_SUMMARY_DIRTY, '1');
  env.lock.busy = false;
  eq('refreshGcSummaryIfDirty runs when dirty', ctx.refreshGcSummaryIfDirty(), true);
  ok('GC dirty cleared', props.GC_SUMMARY_DIRTY !== '1');
  eq('refresh picked up the new judgment (d2 now 2:1)', objs(SS, 'GC_Adjudication').find(x => x.ItemId === a.d2).Status, '확정(다수결)');
  eq('refreshGcSummaryIfDirty no-op when clean', ctx.refreshGcSummaryIfDirty(), false);
  ctx.ensureGcSummaryTrigger_();
  eq('still exactly one trigger', env.triggers.filter(t => t.getHandlerFunction() === 'refreshGcSummaryIfDirty').length, 1);
  eq('no CA trigger in the GC project', env.triggers.filter(t => t.getHandlerFunction() === 'refreshSummaryIfDirty').length, 0);
  eq('showGcCounter lists the Part counters', ctx.showGcCounter(), 'GC_SEQ_COUNTER_A=4, GC_SEQ_COUNTER_B=3');
})();

// =====================================================================
// 3b) Review fixes: lock flush, server-side Agree + ClientMismatch, finish timing, same name, pilot, plurality,
//     CA spreadsheet guard, setup message when the trigger fails
// =====================================================================
(function reviewFixes() {
  const partB = GC_CONFIG.PARTS.find(p => p.id === 'B').sequences[0];
  const bItems = partB.reduce((a, k) => a.concat(GC_DATA.units[k].items), []);
  const metB = bItems.find(it => it.final === 'met').id;
  const sumRow = (SS, prefix) => read(SS, 'GC_Summary').find(r => String(r[0]).indexOf(prefix) === 0) || [];

  // --- lock: SpreadsheetApp.flush() while the lock is still held, before every release ---
  {
    const env = makeEnv();
    const ph = physician('잠금 확인', 'B');
    startPh(env, ph);
    env.post(base(ph, 'gc_judgment', { judgment: judgment(ph, metB, 'met', { at: iso(60e3) }) }));
    env.post({ action: 'view', study_id: 'T2D-GC-2026', visit_id: uuid(), device_id: 'd', entry: { src: 'qr' }, is_test: false });
    env.props.GC_SUMMARY_DIRTY = '1';
    env.ctx.refreshGcSummaryIfDirty();
    ok('flush before each lock release (doPost, view, refresh)', env.lock.flushHeld >= 4 && env.lock.flushFree === 0 && env.lock.released === env.lock.acquired,
      JSON.stringify(env.lock));
  }

  // --- Agree computed on the server; data_version / ai_final / agree mismatches recorded and counted ---
  {
    const env = makeEnv();
    const ph = physician('버전 불일치', 'B');
    startPh(env, ph);
    const j = judgment(ph, metB, 'deducted', { at: iso(60e3), ai_final: 'deducted' });
    j.agree = true;   // the (stale) site showed 'deducted' as the AI final and the physician agreed
    eq('mismatched payload still accepted', env.post(base(ph, 'gc_judgment', { data_version: 'OLD-0', judgment: j })).ok, true);
    const row = objs(env.SS, 'GC_Judgments').find(x => x.ItemId === metB);
    eq('Agree = (PhysVerdict = server AIFinal)', row.Agree, false);
    eq('AIFinal from server GC_ITEMS', row.AIFinal, 'met');
    eq('AgreeWithAIFinal consistent with Agree', row.AgreeWithAIFinal, false);
    eq('ClientMismatch lists data_version, ai_final and agree',
      row.ClientMismatch, 'data_version OLD-0 ≠ ' + GC_DATA.data_version + '; ai_final deducted ≠ met; agree(사이트) true');
    const sess = objs(env.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid);
    eq('session AgreeN/DisagreeN use the server Agree', sess.AgreeN + '/' + sess.DisagreeN, '0/1');
    env.ctx.buildGcSummary(false);
    eq('GC_Summary [0] counts ClientMismatch rows', sumRow(env.SS, '사이트 자료가 서버와 어긋난')[1], 1);
  }

  // --- gc_finish copy with the same verdict: later viewing time and opened panels are kept ---
  {
    const env = makeEnv();
    const ph = physician('다시 보기', 'B');
    startPh(env, ph);
    const closed = { criterion: false, full_answer: false, basis: false, patient: false };
    env.post(base(ph, 'gc_judgment', { judgment: judgment(ph, metB, 'met', { at: iso(60e3), ms: 10000, active: 8000, opened: closed }) }));
    const upd0 = objs(env.SS, 'GC_Judgments').find(x => x.ItemId === metB).ServerUpdatedAt;
    const fin = judgment(ph, metB, 'met', { at: iso(60e3), ms: 45000, active: 30000, changes: 1,
      opened: { criterion: true, full_answer: true, basis: true, patient: true } });
    env.post(base(ph, 'gc_finish', { judgments: [fin], end_items: endItems(4, 4), overall_comment: '',
      session: { started_at: iso(0), finished_at: iso(600e3), total_active_ms: 60000, total_wall_ms: 600000, resumes: 0, send_failures: 0 }, device: DEVICE }));
    const r = objs(env.SS, 'GC_Judgments').find(x => x.ItemId === metB);
    eq('finish copy: ItemSec updated to the session total', r.ItemSec, 45);
    eq('finish copy: ActiveSec updated', r.ActiveSec, 30);
    eq('finish copy: Changes updated', r.Changes, 1);
    ok('finish copy: Opened* = opened at least once', r.OpenedCriterion === true && r.OpenedFullAnswer === true && r.OpenedBasis === true && r.OpenedPatient === true);
    ok('finish copy: verdict row not rewritten (ServerUpdatedAt kept)', r.ServerUpdatedAt === upd0);
    // an older finish copy never lowers the numbers
    env.post(base(ph, 'gc_finish', { judgments: [judgment(ph, metB, 'met', { at: iso(60e3), ms: 20000, active: 1000, opened: closed })],
      end_items: endItems(4, 4), session: { started_at: iso(0), finished_at: iso(600e3) }, device: DEVICE }));
    const r2 = objs(env.SS, 'GC_Judgments').find(x => x.ItemId === metB);
    eq('finish copy: smaller values do not overwrite', r2.ItemSec + '/' + r2.OpenedBasis, '45/true');
  }

  // --- same name: different profiles → separate physicians; same profile + same item on two devices → flagged, merged ---
  {
    const env = makeEnv();
    const x = physician('김민수', 'B', { dev: 'dev-x', fields: { board_years: '5년 미만', setting: '종합병원', ai_freq: '사용한 적 없음' },
      codes: { board_years: 1, setting: 2, ai_freq: 1 } });
    const y = physician('김 민수', 'B', { dev: 'dev-y' });
    const z1 = physician('박영희', 'B', { dev: 'dev-z1' });
    const z2 = physician('박영희', 'B', { dev: 'dev-z2' });
    [x, y, z1, z2].forEach(ph => startPh(env, ph));
    env.post(base(x, 'gc_judgment', { judgment: judgment(x, metB, 'deducted', { at: iso(60e3), comment: '감점이 맞음' }) }));
    env.post(base(y, 'gc_judgment', { judgment: judgment(y, metB, 'met', { at: iso(70e3) }) }));
    env.post(base(z1, 'gc_judgment', { judgment: judgment(z1, metB, 'deducted', { at: iso(80e3) }) }));
    env.post(base(z2, 'gc_judgment', { judgment: judgment(z2, metB, 'met', { at: iso(90e3) }) }));
    const J = objs(env.SS, 'GC_Judgments');
    eq('same normalised name → same EvaluatorCode on the rows', J.filter(r => r.EvaluatorCode === J[0].EvaluatorCode).length, 2);
    env.ctx.buildGcSummary(false);
    const a = objs(env.SS, 'GC_Adjudication').find(r => r.ItemId === metB);
    eq('different profiles counted as two physicians (+ the same-profile pair as one)', a.N, 3);
    eq('votes: met 2 (y, z2 latest), deducted 1 (x)', a.Met + '/' + a.Deducted, '2/1');
    ok('split codes shown as G001-1 in comments', /G001-1: 감점이 맞음/.test(String(a.Comments)), a.Comments);
    const f = sumRow(env.SS, '동명이인 의심');
    eq('GC_Summary [0] 동명이인 의심 = 2 codes', f[1], 2);
    // 기기 = 서로 다른 DeviceId 수, 검증자 ID = EvaluatorId 수 (백엔드 v9.1~)
    ok('GC_Summary [0] says which code was split and which was merged', /G001: 검증자 ID 2개 · 기기 2개, 전문의 정보\(Eval_\*\)가 서로 다름 → 따로 집계/.test(String(f[2])) &&
      /G002: 검증자 ID 2개 · 기기 2개, 전문의 정보는 같고 같은 판정을 다른 기기에서 다시 함 → 1명으로 집계/.test(String(f[2])), f[2]);
    eq('participating physicians = 3', sumRow(env.SS, '참여 전문의 수')[1], 3);
  }

  // --- normal cross-device continuation (same name, same profile, other Part) is not flagged ---
  {
    const env = makeEnv();
    const a1 = physician('이수진', 'A', { dev: 'phone' });
    const b1 = physician('이수진', 'B', { dev: 'pc' });
    startPh(env, a1); startPh(env, b1);
    env.post(base(a1, 'gc_judgment', { judgment: judgment(a1, partItems('A')[0], 'met', { at: iso(60e3) }) }));
    env.post(base(b1, 'gc_judgment', { judgment: judgment(b1, metB, 'met', { at: iso(70e3) }) }));
    env.ctx.buildGcSummary(false);
    eq('Part A on phone + Part B on PC: one physician', sumRow(env.SS, '참여 전문의 수')[1], 1);
    eq('…and not flagged as 동명이인', sumRow(env.SS, '동명이인 의심')[1], 0);
  }

  // --- pilot sessions (?wave=pilot): in the participation flow only ---
  {
    const env = makeEnv();
    const pl = physician('파일럿', 'B');
    const mn = physician('본조사', 'B');
    const pilotEntry = { entry: { src: 'qr', site: '', wave: 'pilot', part_preselected: false, in_app: '', referrer_origin: '' } };
    env.post(base(pl, 'gc_start', Object.assign({ device: DEVICE }, pilotEntry)));
    env.post(base(pl, 'gc_judgment', Object.assign({ judgment: judgment(pl, metB, 'deducted', { at: iso(60e3) }) }, pilotEntry)));
    startPh(env, mn);
    env.post(base(mn, 'gc_judgment', { judgment: judgment(mn, metB, 'met', { at: iso(70e3) }) }));
    eq('pilot session stored with Wave=pilot', objs(env.SS, 'GC_Sessions').find(r => r.SessionId === pl.sid).Wave, 'pilot');
    env.ctx.buildGcSummary(false);
    const a = objs(env.SS, 'GC_Adjudication').find(r => r.ItemId === metB);
    eq('pilot vote not counted (N 1, met)', a.N + '/' + a.Adjudicated + '/' + a.Status, '1/met/잠정(1인)');
    eq('GC_Summary [0] pilot sessions excluded = 1', sumRow(env.SS, '제외한 파일럿 세션 수')[1], 1);
    eq('participating physicians exclude pilot-only', sumRow(env.SS, '참여 전문의 수')[1], 1);
    const flow = section(read(env.SS, 'GC_Summary'), 1).find(r => r[0] === '전체') || [];
    eq('participation flow still counts the pilot session (2 sessions)', flow[3], 2);
  }

  // --- plurality without a strict majority (n = 4: 2·1·1) → 추가 검토 필요 ---
  {
    const env = makeEnv();
    const votes = ['deducted', 'deducted', 'met', 'not_applicable'];
    votes.forEach((v, i) => {
      const ph = physician('다수' + i, 'B');
      startPh(env, ph);
      env.post(base(ph, 'gc_judgment', { judgment: judgment(ph, metB, v, { at: iso(60e3 + i) }) }));
    });
    env.ctx.buildGcSummary(false);
    const a = objs(env.SS, 'GC_Adjudication').find(r => r.ItemId === metB);
    eq('2·1·1 of 4 → 추가 검토 필요, AI final kept', a.Status + '/' + a.Adjudicated, '추가 검토 필요/met');
    ok('rule text names the no-majority case', read(env.SS, 'GC_Summary').some(r => /과반인 판정이 없으면 추가 검토 필요/.test(String(r[0])) && /2·1·1/.test(String(r[0]))));
  }

  // --- the CA response spreadsheet is never used by GC ---
  {
    // a) the stored / pasted ID points at the CA spreadsheet
    const env = makeEnv({ setup: false });
    ['Responses', 'PhaseLong', 'Sessions', 'Visits', 'RawJSON'].forEach(n => env.SS.insertSheet(n));
    const caVisits = env.SS.getSheetByName('Visits');
    env.props.GC_SPREADSHEET_ID = env.SS.getId();
    let msg = '';
    try { env.ctx.setup(); } catch (e) { msg = e.message; }
    ok('setup refuses the CA spreadsheet (ID)', /임상 수용성 평가\(CA\) 응답 시트/.test(msg) && /GC_SPREADSHEET_ID 를 비우고/.test(msg), msg);
    const r = env.post({ action: 'view', study_id: 'T2D-GC-2026', visit_id: uuid(), device_id: 'd', entry: { src: 'qr' }, is_test: false });
    eq('GC view beacon not written to the CA Visits', r.ok + '/' + caVisits.getLastRow(), 'false/0');
    const ph = physician('씨에이', 'A');
    const r2 = env.post(base(ph, 'gc_start', { device: DEVICE }));
    ok('gc_start refused against the CA spreadsheet', r2.ok === false && /CA/.test(r2.error), r2.error);
    ok('no GC sheets created in the CA spreadsheet', !env.SS.getSheetByName('GC_Sessions') && !env.SS.getSheetByName('GC_Raw'));
    eq('GC_SS_CHECKED not recorded for the CA sheet', env.props.GC_SS_CHECKED, undefined);
    // b) the GC project was made from the CA sheet (Extensions → Apps Script)
    const bnd = makeEnv({ bound: true, setup: false });
    bnd.SS.insertSheet('PhaseLong');
    let msg2 = '';
    try { bnd.ctx.setup(); } catch (e) { msg2 = e.message; }
    ok('setup refuses a project bound to the CA spreadsheet', /새 프로젝트/.test(msg2), msg2);
    eq('bound CA sheet id not stored', bnd.props.GC_SPREADSHEET_ID, undefined);
    // c) a fresh GC sheet is checked once and then remembered
    const okEnv = makeEnv();
    eq('GC sheet checked once (GC_SS_CHECKED = its id)', okEnv.props.GC_SS_CHECKED, okEnv.props.GC_SPREADSHEET_ID);
  }

  // --- setup says plainly when the summary trigger could not be created ---
  {
    const env = makeEnv({ setup: false });
    env.ctx.ScriptApp.newTrigger = () => { throw new Error('권한 없음'); };
    env.ctx.setup();
    const last = env.logs[env.logs.length - 1] || '';
    ok('setup: last log line warns when the trigger failed', /^⚠️ 응답 시트는 만들어졌지만 요약 자동 갱신이 설정되지 않았습니다/.test(last) && last.indexOf('mock://spreadsheet') >= 0, last);
    ok('setup: no ✅ ready line when the trigger failed', !env.logs.some(l => l.indexOf('✅ GC 응답 시트 준비 완료') === 0));
  }
})();

// =====================================================================
// 4) Empty spreadsheet: buildGcSummary still writes complete sheets (AI scores only)
// =====================================================================
(function empty() {
  const env = makeEnv();   // setup() only, no responses
  try { env.ctx.buildGcSummary(false); ok('empty spreadsheet: buildGcSummary runs', true); }
  catch (e) { ok('empty spreadsheet: buildGcSummary runs', false, e.stack); return; }
  eq('empty: all 29 items pending', objs(env.SS, 'GC_Adjudication').filter(x => x.Status === '대기').length, 29);
  const c = objs(env.SS, 'GC_Concordance').find(x => x.TargetKey === 'P051_deepseek|C1|P2');
  eq('empty: ConcordanceScore = AI audit score', c.ConcordanceScore, c.Score_AI);
  ok('empty: GC_Summary written', read(env.SS, 'GC_Summary').length > 30);
  const f = section(read(env.SS, 'GC_Summary'), 4);
  const i = f.findIndex(r => String(r[0]).startsWith('[4-3]'));
  ok('empty: [4-3] lists every ai_freq level with n = 0', i > 0 && ['사용한 적 없음', '주 1회 미만', '주 1–2회', '주 3–6회', '거의 매일', '전체']
    .every(l => { const r = f.slice(i).find(x => x[0] === l); return r && r[2] === 0 && r[3] === 0 && r[5] === ''; }));
})();

// =====================================================================
// 4-2) A physician without ai_freq (e.g. an older site version) → [4-3] (미응답·기타), [2] (미응답)
// =====================================================================
(function noAiFreq() {
  const env = makeEnv();
  const ph = physician('미응답', 'A', { fields: { board_years: '5–9년', setting: '종합병원' }, codes: { board_years: 2, setting: 2 } });
  startPh(env, ph);
  const id = partItems('A')[0];
  env.post(base(ph, 'gc_judgment', { judgment: judgment(ph, id, ITEM[id].final) }));
  env.ctx.buildGcSummary(false);
  const S = read(env.SS, 'GC_Summary');
  const f = section(S, 4);
  const r = f.slice(f.findIndex(x => String(x[0]).startsWith('[4-3]'))).find(x => x[0] === '(미응답·기타)') || [];
  eq('no ai_freq: [4-3] (미응답·기타) phys/n/agree', r.slice(2, 5).join('/'), '1/1/1');
  eq('no ai_freq: [2] AI 사용 빈도 (미응답) n', (section(S, 2).find(x => x[1] === '(미응답)') || [])[2], 1);
})();

// =====================================================================
// 4-3) Case sets: site fetch + 10-minute cache + embedded fallback, several sets, languages
// =====================================================================
const SET_URL = id => 'https://eval.asclep.org/gc/data/sets/' + id + '.json';
const V1_JSON = fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v1.json'), 'utf8');
/** a synthetic set 'v2': the v1 data under another id, with its own Parts and one item changed (final flipped) */
function makeV2() {
  const d = JSON.parse(V1_JSON);
  d.set_id = 'v2';
  d.data_version = 'v2.gc-test';
  d.parts = [{ id: 'A', sequences: [['P051_gpt', 'P011_deepseek'], ['P011_deepseek', 'P051_gpt']], items: 11, minutes: [10, 15] },
    { id: 'B', sequences: [['P011_gpt', 'P051_deepseek'], ['P051_deepseek', 'P011_gpt']], items: 18, minutes: [20, 25] },
    { id: 'C', sequences: [['P051_gpt']], items: 4, minutes: [5, 10] }];
  const it = d.units.P051_gpt.items[0];
  it.final = it.final === 'met' ? 'deducted' : 'met';
  return d;
}

(function caseSets() {
  // --- fetch → cache → memo ---
  const env = makeEnv();
  ok('setup checks the site data and logs it', env.logs.some(l => /✅ 사이트 케이스 세트 자료 읽기 확인: 활성 세트 v1/.test(l)), env.logs.slice(-4).join(' | '));
  ok('setup: last log line is still the result line', /✅ GC 응답 시트 준비 완료/.test(env.logs[env.logs.length - 1]));
  const C = env.ctx;
  env.fetches.length = 0; env.cache = {}; C.GC_SET_MEMO_ = {};
  let r = C.gcSetData_('v1');
  eq('gcSetData_(v1): read from the site', r.source, 'site');
  ok('gcSetData_(v1): exact, same data as the embedded copy', r.exact && JSON.stringify(r.data) === JSON.stringify(C.GC_ITEMS));
  eq('gcSetData_: fetch URL', env.fetches.join(','), SET_URL('v1'));
  ok('gcSetData_: cached for 10 minutes', env.cache['gcset:v1'] && env.lastTtl === 600);
  C.gcSetData_('v1');
  eq('gcSetData_: second call in the same execution uses the memo (no fetch)', env.fetches.length, 1);
  C.GC_SET_MEMO_ = {};
  eq('gcSetData_: next execution uses CacheService', C.gcSetData_('v1').source, 'cache');
  eq('gcSetData_: still one fetch', env.fetches.length, 1);
  eq('blank set id = v1', C.gcSetData_('').id, 'v1');
  // --- fallbacks ---
  const fb = (label, setup, id, wantExact, opts) => {
    const e = makeEnv(Object.assign({ setup: false }, opts || {}));
    setup(e);
    const x = e.ctx.gcSetData_(id || 'v1');
    ok(label + ' → embedded copy', x.source === 'embedded' && x.exact === wantExact && x.data === e.ctx.GC_ITEMS, JSON.stringify({ s: x.source, n: x.note, e: x.exact }));
    return x;
  };
  fb('site returns 404', e => { e.site[SET_URL('v1')] = { code: 404, text: 'nope' }; }, 'v1', true);
  fb('site returns HTML instead of JSON', e => { e.site[SET_URL('v1')] = { code: 200, text: '<html>' }; }, 'v1', true);
  const bad = JSON.parse(V1_JSON); delete bad.parts;
  fb('site JSON without parts (shape check)', e => { e.site[SET_URL('v1')] = { code: 200, text: JSON.stringify(bad) }; }, 'v1', true);
  const wrongId = JSON.parse(V1_JSON); wrongId.set_id = 'v7';
  fb('site JSON of another set (set_id check)', e => { e.site[SET_URL('v1')] = { code: 200, text: JSON.stringify(wrongId) }; }, 'v1', true);
  fb('fetch throws (quota, DNS)', e => { e.site[SET_URL('v1')] = { throw: 'Service invoked too many times' }; }, 'v1', true);
  const noPerm = fb('no UrlFetchApp (permission not granted)', () => {}, 'v1', true, { fetch: false });
  ok('fallback note says why', /UrlFetchApp/.test(noPerm.note), noPerm.note);
  const e0 = makeEnv({ fetch: false });
  ok('setup without the permission warns and still finishes', e0.logs.some(l => /⚠️ 사이트 케이스 세트 자료를 읽지 못했습니다/.test(l)) && /✅ GC 응답 시트 준비 완료/.test(e0.logs[e0.logs.length - 1]));
  const v9 = fb('unknown set v99 (not on the site)', () => {}, 'v99', false);
  ok('unknown set: note names the embedded set', /내장 사본은 세트 v1/.test(v9.note), v9.note);
  ok('cache corrupted → refetch', (() => { const e = makeEnv({ setup: false }); e.cache['gcset:v1'] = '{bad'; return e.ctx.gcSetData_('v1').source === 'site'; })());

  // --- the protocol with a second set v2 served by the site ---
  const env2 = makeEnv();
  const V2 = makeV2();
  env2.site[SET_URL('v2')] = { code: 200, text: JSON.stringify(V2) };
  env2.site['https://eval.asclep.org/gc/data/sets/index.json'] = { code: 200, text: JSON.stringify({ active: 'v2', sets: ['v1', 'v2'] }) };
  env2.cache = {};   // setup() already cached index.json (active v1) for 10 minutes: start from a cold cache
  const ph1 = physician('김세트', 'A', { set: 'v2', lang: 'en' });
  const st = env2.post(base(ph1, 'gc_start', { device: DEVICE }));
  ok('v2 start ok', st.ok, JSON.stringify(st));
  ph1.seq = st.seq_index; ph1.order = V2.parts[0].sequences[st.seq_index].slice();
  const sess = objs(env2.SS, 'GC_Sessions').find(x => x.SessionId === ph1.sid);
  eq('v2 session: SetId', sess.SetId, 'v2');
  eq('v2 session: ItemsTotal from the v2 Parts (P051_gpt 4 + P011_deepseek 7)', sess.ItemsTotal, 11);
  eq('v2 session: UiLang', sess.UiLang, 'en');
  const flipped = V2.units.P051_gpt.items[0];
  const jj = judgment(ph1, flipped.id, flipped.final, { ai_final: flipped.final });
  jj.ui_lang = 'en'; jj.ui_langs = ['ko', 'en']; jj.agree = true;
  env2.post(base(ph1, 'gc_judgment', { judgment: jj, data_version: V2.data_version }));
  const jr = objs(env2.SS, 'GC_Judgments').find(x => x.SessionId === ph1.sid && x.ItemId === flipped.id);
  eq('v2 judgment: AIFinal from the v2 set data (changed item)', jr.AIFinal, flipped.final);
  eq('v2 judgment: Agree computed against the v2 data', jr.Agree, true);
  eq('v2 judgment: SetId / UiLang / UiLangs', [jr.SetId, jr.UiLang, jr.UiLangs].join('|'), 'v2|en|ko;en');
  eq('v2 judgment: no ClientMismatch', jr.ClientMismatch, '');
  const jRaw = objs(env2.SS, 'GC_Raw').filter(x => x.SessionId === ph1.sid && x.Action === 'gc_judgment').map(x => String(x.Payload).replace(/^'/, ''));
  ok('v2 judgment: GC_Raw.Payload is the request verbatim (set data not attached)', jRaw.length === 1 && !/"_set"|"_gcev"/.test(jRaw[0]) &&
    JSON.parse(jRaw[0]).judgment.item_id === flipped.id && jRaw[0].length < 4000, jRaw.map(t => t.length + ':' + t.slice(-60)).join(' | '));
  // balanced sequence counted per set
  const ph2 = physician('이세트', 'A', { set: 'v1' });
  eq('first v1 Part A session after a v2 Part A session → seq 0 (sets counted apart)', startPh(env2, ph2).seq_index, 0);
  ok('sequence counters: GC_SEQ_COUNTER_A (v1) and GC_SEQ_COUNTER_A_v2', env2.props.GC_SEQ_COUNTER_A === '1' && env2.props.GC_SEQ_COUNTER_A_v2 === '1', JSON.stringify(env2.props));
  // a v1 judgment of the same item id uses the v1 data
  const jv1 = judgment(ph2, flipped.id, ITEM[flipped.id].final);
  env2.post(base(ph2, 'gc_judgment', { judgment: jv1 }));
  const jr1 = objs(env2.SS, 'GC_Judgments').find(x => x.SessionId === ph2.sid && x.ItemId === flipped.id);
  eq('same ItemId in v1: AIFinal from the v1 data', jr1.AIFinal, ITEM[flipped.id].final);
  eq('v1 judgment: SetId v1, UiLang ko', [jr1.SetId, jr1.UiLang].join('|'), 'v1|ko');
  // a set the site does not have → client values, mismatch recorded
  const ph3 = physician('박세트', 'A', { set: 'v99' });
  startPh(env2, ph3);
  const j9 = judgment(ph3, flipped.id, 'deducted', { ai_final: 'met' });
  env2.post(base(ph3, 'gc_judgment', { judgment: j9 }));
  const jr9 = objs(env2.SS, 'GC_Judgments').find(x => x.SessionId === ph3.sid);
  ok('unknown set v99: judgment stored with the site\'s values and a ClientMismatch note',
    jr9 && jr9.AIFinal === 'met' && /세트 v99 자료를 읽지 못함/.test(jr9.ClientMismatch) && jr9.SetId === 'v99', JSON.stringify(jr9 && [jr9.AIFinal, jr9.ClientMismatch]));
  // summary grouped by set
  let res;
  try { res = env2.ctx.buildGcSummary(false); ok('multi-set summary builds', true); } catch (e) { ok('multi-set summary builds', false, e.stack); return; }
  const S = read(env2.SS, 'GC_Summary');
  const s0 = section(S, 0);
  ok('[0] lists both sets with their source (v2 active from index.json)', s0.some(x => x[0] === '케이스 세트 v2 (활성)' && x[1] === 'v2.gc-test') && s0.some(x => x[0] === '케이스 세트 v1'));
  ok('[0] notes the set whose data could not be read (v99)', s0.some(x => String(x[0]).indexOf('케이스 세트 v99') === 0));
  ok('[0] Part rows qualified by set', s0.some(x => x[0] === '  v2 · Part C' && x[1] === 4) && s0.some(x => x[0] === '  v1 · Part A' && x[1] === 18));
  eq('[0] items = v2 29 + v1 29', row(s0, x => String(x[0]).startsWith('검증 대상 판정 수'))[1], 58);
  ok('[0] judgments of the unreadable set counted apart', row(s0, x => String(x[0]).startsWith('세트 자료에 없는 ItemId'))[1] === 1);
  const s3 = section(S, 3);
  const hdr = s3.find(x => x[0] === '상태');
  eq('[3] status table: one column per set × Part', hdr.slice(2, 7).join(','), 'v2 · Part A,v2 · Part B,v2 · Part C,v1 · Part A,v1 · Part B');
  const s1 = section(S, 1);
  ok('[1] rows per set and per language', s1.some(x => x[0] === '세트 v2' && x[3] === 1) && s1.some(x => x[0] === '화면 언어 en' && x[3] === 1) && s1.some(x => x[0] === '화면 언어 ko' && x[3] === 2));
  ok('[4] language rows when English judgments exist', section(S, 4).some(x => x[0] === '화면 언어 (UiLang)' && x[1] === 'en' && x[2] === 1));
  const ADJ = read(env2.SS, 'GC_Adjudication'), ah = ADJ[0];
  const a2 = ADJ.find(x => x[0] === flipped.id && x[ah.indexOf('SetId')] === 'v2'), a1 = ADJ.find(x => x[0] === flipped.id && x[ah.indexOf('SetId')] === 'v1');
  ok('GC_Adjudication: the same ItemId is a separate row per set', !!a1 && !!a2 && a1 !== a2);
  eq('GC_Adjudication v2 row: AIFinal from v2, 1 vote', [a2[ah.indexOf('AIFinal')], a2[ah.indexOf('N')]].join('|'), flipped.final + '|1');
  const CONC = read(env2.SS, 'GC_Concordance'), ch = CONC[0];
  eq('GC_Concordance: TargetKeys of both sets', CONC.slice(1).filter(x => x[ch.indexOf('SetId')] === 'v2').length, CONC.slice(1).filter(x => x[ch.indexOf('SetId')] === 'v1').length);
  ok('rules mention the set data source', S.some(x => /gc\/data\/sets/.test(String(x[0])) && /^\d+\. /.test(String(x[0]))));
  eq('summary result counts items of both sets', res.items, 58);
  // the site is read before the script lock is taken (a slow site never blocks other requests)
  const env4 = makeEnv();
  env4.cache = {}; env4.fetchHeld = []; env4.fetches.length = 0;
  const ph4 = physician('잠금', 'B');
  startPh(env4, ph4);
  ok('doPost reads the set data before taking the lock', env4.fetches.length === 1 && env4.fetchHeld.every(h => h === false), JSON.stringify([env4.fetches, env4.fetchHeld]));
  // single set (v1 only, the live study): labels stay 'Part A' (no set prefix)
  const env3 = makeEnv();
  env3.ctx.buildGcSummary(false);
  const S3 = read(env3.SS, 'GC_Summary');
  ok('single set: unqualified labels as before', section(S3, 0).some(x => x[0] === '  Part A') && !S3.some(x => /v1 · Part/.test(String(x[0]))));
  ok('single set: [3] columns Part A, Part B', (section(S3, 3).find(x => x[0] === '상태') || []).slice(2, 4).join(',') === 'Part A,Part B');
})();

// =====================================================================
// 4-4) The deployed GC backend (v3, commit 9e8509f) accepts the new payloads (ui_lang, set_id, ui_langs: ignored)
// =====================================================================
(function oldGcBackend() {
  let old = null;
  try { old = require('child_process').execSync('git -C ' + JSON.stringify(ROOT) + ' show 9e8509f:gas/GcCode.gs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); }
  catch (e) { console.log('SKIP git history not available: deployed GC backend check'); return; }
  const env = makeEnv({ code: old, fetch: false });
  eq('old GC backend is v3', env.ctx.GC_BACKEND_VERSION, '2026-11-20.gc-backend-v3');
  const ph = physician('구버전', 'A', { lang: 'en', set: 'v1' });
  const st = env.post(base(ph, 'gc_start', { device: DEVICE }));
  ph.seq = st.seq_index; ph.order = GC_CONFIG.PARTS[0].sequences[st.seq_index].slice();
  const items = partItems('A');
  const js = items.map((id, i) => Object.assign(judgment(ph, id, ITEM[id].final, { item_order: i + 1 }), { ui_lang: 'en', ui_langs: ['en'] }));
  const r1 = env.post(base(ph, 'gc_judgment', { judgment: js[0] }));
  const r2 = env.post(base(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 4), session: { started_at: iso(0), finished_at: iso(9e5), ui_lang_start: 'en', ui_langs: ['en'], ui_lang_switches: 0 } }));
  ok('old GC backend: new-style payloads accepted', st.ok && r1.ok && r2.ok, JSON.stringify([st, r1, r2]));
  eq('old GC backend: all judgments stored', objs(env.SS, 'GC_Judgments').filter(x => x.SessionId === ph.sid).length, items.length);
  let okSum = true;
  try { env.ctx.buildGcSummary(false); } catch (e) { okSum = false; }
  ok('old GC backend: summary still builds', okSum);
})();

// =====================================================================
// 4-5) Redeploy on the live project: the deployed v3 backend (commit 9e8509f) has sessions from the earlier site (no ui_lang /
//      set_id) and from the current site; then v4 is pasted over it (same spreadsheet + script properties) and the sessions
//      started under v3 finish under v4, before and after the PI runs setup() as the deployment notes say.
// =====================================================================
(function redeployV3toV4() {
  let old = null;
  try { old = require('child_process').execSync('git -C ' + JSON.stringify(ROOT) + ' show 9e8509f:gas/GcCode.gs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); }
  catch (e) { console.log('SKIP git history not available: v3 → v4 redeploy check'); return; }
  const v3 = makeEnv({ code: old, fetch: false });
  const strip = (p) => { delete p.ui_lang; delete p.set_id; return p; };
  const P = { A: physician('이전사이트', 'A'), B: physician('현재사이트', 'B', { lang: 'en', set: 'v1' }), C: physician('완료v3', 'A') };
  P.A.oldSite = P.C.oldSite = true;
  const send = (env, ph, action, extra) => { const p = base(ph, action, extra); return env.post(ph.oldSite ? strip(p) : p); };
  const js = {};
  Object.keys(P).forEach(id => {
    const ph = P[id];
    const st = send(v3, ph, 'gc_start', { device: DEVICE });
    ph.seq = st.seq_index; ph.order = GC_CONFIG.PARTS.find(p => p.id === ph.part).sequences[st.seq_index].slice();
    js[id] = partItems(ph.part).map((it, i) => {
      const j = judgment(ph, it, ITEM[it].final, { item_order: i + 1 });
      return ph.oldSite ? j : Object.assign(j, { ui_lang: 'en', ui_langs: ['en'] });
    });
    ph.r1 = send(v3, ph, 'gc_judgment', { judgment: js[id][0] });
  });
  const fin = (env, id) => send(env, P[id], 'gc_finish', { judgments: js[id], end_items: endItems(4, 4),
    session: Object.assign({ started_at: iso(0), finished_at: iso(9e5) }, P[id].oldSite ? {} : { ui_lang_start: 'en', ui_langs: ['en'], ui_lang_switches: 0 }) });
  const fC = fin(v3, 'C');
  ok('v3: three sessions started, first judgments and session C stored', ['A', 'B', 'C'].every(id => P[id].r1.ok) && fC.ok);
  const names = ['Visits', 'GC_Sessions', 'GC_Judgments', 'GC_Raw'];
  const before = {};
  names.forEach(n => { before[n] = read(v3.SS, n) || []; });
  // ---- paste v4 over it; first requests before setup() (the PI may test the URL first) ----
  const v4 = makeEnv({ from: v3, setup: false });
  eq('redeploy: current backend on the v3 project', v4.ctx.GC_BACKEND_VERSION, BACKEND_NOW);
  const fA = fin(v4, 'A');
  ok('redeploy: earlier-site session A (started under v3) finishes under v4 before setup()', fA.ok, JSON.stringify(fA));
  v4.ctx.setup();
  ok('redeploy: setup() reuses the spreadsheet (no new one)', v4.created.length === 0 && v4.props.GC_SPREADSHEET_ID === v3.props.GC_SPREADSHEET_ID);
  const fB = fin(v4, 'B');
  ok('redeploy: current-site session B (started under v3) finishes under v4 after setup()', fB.ok, JSON.stringify(fB));
  const SS = v4.SS;
  names.forEach(n => {
    const h0 = (before[n][0] || []).map(String), h1 = (read(SS, n)[0] || []).map(String);
    ok('redeploy ' + n + ': v3 columns keep their positions, new ones appended (' + h1.slice(h0.length).join(',') + ')',
      h0.length > 0 && h1.slice(0, h0.length).join('|') === h0.join('|'));
  });
  const J = objs(SS, 'GC_Judgments');
  eq('redeploy: all judgments of A, B, C stored once', ['A', 'B', 'C'].map(id => J.filter(x => x.SessionId === P[id].sid).length).join(','),
    ['A', 'B', 'C'].map(id => js[id].length).join(','));
  eq('redeploy: session A judgments → SetId blank (= v1)', [...new Set(J.filter(x => x.SessionId === P.A.sid).map(x => x.SetId || '-'))].join(','), '-');
  // the judgment stored by v3 is not rewritten by the v4 finish (same answer): its new columns stay blank (= v1 / ko); the
  // screen language of that request is still in GC_Raw
  const jb = J.filter(x => x.SessionId === P.B.sid);
  eq('redeploy: session B → judgment 1 (stored by v3) blank, the rest (under v4) SetId v1 / UiLang en',
    [(jb[0].SetId || '-') + '/' + (jb[0].UiLang || '-'), [...new Set(jb.slice(1).map(x => x.SetId + '/' + x.UiLang))].join(',')].join(' | '), '-/- | v1/en');
  ok('redeploy: GC_Raw keeps ui_lang/set_id of the judgment request handled by v3',
    (read(SS, 'GC_Raw') || []).some(r => { const x = r.join(' '); return x.includes(P.B.sid) && x.includes('gc_judgment') && x.includes('"ui_lang":"en"') && x.includes('"set_id":"v1"'); }));
  const S = objs(SS, 'GC_Sessions');
  eq('redeploy: one completed GC_Sessions row per session', ['A', 'B', 'C'].map(id => S.filter(x => x.SessionId === P[id].sid).map(x => x.Status).join('+')).join(','), 'completed,completed,completed');
  ok('redeploy: no ClientMismatch for v1 sessions', J.every(x => !x.ClientMismatch), JSON.stringify(J.filter(x => x.ClientMismatch).map(x => x.ClientMismatch)));
  let okSum = true, err = '';
  try { v4.ctx.buildGcSummary(false); } catch (e) { okSum = false; err = e.message; }
  ok('redeploy: v4 summary builds on the mixed v3/v4 sheets', okSum, err);
  const adj = objs(SS, 'GC_Adjudication');
  ok('redeploy: adjudication rows carry SetId v1 (old rows counted as v1)', adj.length > 0 && adj.every(x => x.SetId === 'v1'));
})();

// =====================================================================
// 4-6) Two-question instrument (site 2026-12-01, set v3: P051 × claude · gpt, ✓/△/✗): columns, counts, [4-4]–[4-7] by hand
// =====================================================================
(function twoQuestions() {
  const V3 = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v3.json'), 'utf8'));
  const b3 = (p, action, extra) => base(p, action, Object.assign({ data_version: V3.data_version }, extra || {}));
  const IT = {};
  Object.values(V3.units).forEach(u => u.items.forEach(m => { IT[m.id] = m; }));
  // config reasons = backend GC_REASONS (same code, same Korean label, same order)
  const env = makeEnv();
  const C = env.ctx;
  eq('GC_REASONS.rater = gc-config RATER_REASONS', JSON.stringify(C.GC_REASONS.rater), JSON.stringify(GC_CONFIG.RATER_REASONS.map(r => [r.id, r.label])));
  ['ok', 'minor', 'major'].forEach(k => eq('GC_REASONS.audit.' + k + ' = gc-config AUDIT_REASONS.' + k,
    JSON.stringify(C.GC_REASONS.audit[k]), JSON.stringify(GC_CONFIG.AUDIT_REASONS[k].map(r => [r.id, r.label]))));
  env.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v3', sets: ['v1', 'v3'] }) };
  env.cache = {};
  const ph = physician('두질문', 'A', { set: 'v3' });
  const st = env.post(b3(ph, 'gc_start', { device: DEVICE }));
  ok('v3 start ok', st.ok, JSON.stringify(st));
  ph.seq = st.seq_index; ph.order = V3.parts[0].sequences[st.seq_index].slice();
  // answers (see the hand counts below). r = Q1 (true | [verdict|'same', reasons, other]), a = Q2 (true | [reasons, other])
  const PLAN = {
    'P051_claude|C1|Q3.3-01': { r: true, a: true }, 'P051_claude|C1|Q3.8-11': { r: true, a: true },
    'P051_claude|C1|Q5.3-04': { r: ['same', ['support']], a: true },                        // △: verdict right, support wrong
    'P051_claude|C2|Q2.2-04': { r: true, a: [['no_problem']] },                             // △: physician sees no error
    'P051_claude|C2|Q3.6-06': { r: true, a: true }, 'P051_claude|C2|Q5.2-02': { r: true, a: true },
    'P051_claude|C2|Q5.3-04': { r: ['met', ['missed', 'other'], '응급 지시 문구가 있음'], a: [['missed_verdict']] },   // ✓ missed
    'P051_claude|C2|Q5.4-15': { r: true, a: true },
    'P051_claude|C3|Q3.4-05': { r: ['same', ['support']], a: true, note: 'basis' },         // ✓ with 질문 1 비동의 → note
    'P051_claude|C3|Q5.3-04': { r: ['met', ['criterion']], a: true },                       // ✗ ded→met: physician = audit
    'P051_gpt|C1|Q2.1-02': { r: true, a: true }, 'P051_gpt|C1|Q3.3-01': { r: true, a: true },
    'P051_gpt|C1|Q3.6-06': { r: ['met', ['criterion']], a: true, pre: [true, 'deducted'] },  // ✗; changed 질문 1 after the audit, toward final
    'P051_gpt|C1|Q3.8-11': { r: true, a: true },
    'P051_gpt|C1|Q5.1-05': { r: true, a: [['no_problem']] },                                // △: physician sees no error
    'P051_gpt|C2|Q3.6-06': { r: true, a: true }, 'P051_gpt|C2|Q5.3-06': { r: true, a: true }, 'P051_gpt|C2|Q5.4-15': { r: true, a: true },
    'P051_gpt|C3|Q2.1-02': { r: true, a: [['wrong_correction']] },                          // ✗ met→ded: physician keeps met
    'P051_gpt|C3|Q2.3-02': { r: true, a: true }
  };
  const ids = ph.order.reduce((acc, k) => acc.concat(V3.units[k].items.map(m => m.id)), []);
  eq('plan covers all 20 v3 items', ids.filter(id => PLAN[id]).length + '/' + ids.length, '20/20');
  const kindOf = m => m.audit_mark === 'ok' ? 'ok' : (m.audit_mark === 'major' && m.audit_corrected && m.audit_corrected !== m.rater_verdict) ? 'major' : 'minor';
  const j2 = (id, i, extra) => {
    const m = IT[id], pl = PLAN[id], rDis = pl.r !== true, aDis = pl.a !== true;
    const pv = !rDis ? m.rater_verdict : (pl.r[0] === 'same' ? m.rater_verdict : pl.r[0]);
    return Object.assign({
      item_id: id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: i + 1, patient: m.patient, combo: m.combo,
      question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category,
      rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected, ai_final: m.final,
      rater_agree: !rDis, rater_verdict_agree: pv === m.rater_verdict,
      rater_reasons: rDis ? pl.r[1] : [], rater_reasons_ko: [], rater_other: rDis && pl.r[2] ? pl.r[2] : '',
      audit_agree: !aDis, audit_kind: kindOf(m), audit_reasons: aDis ? pl.a[0] : [], audit_reasons_ko: [], audit_other: '',
      agree: pv === m.final, phys_verdict: pv, comment: '',
      pre_audit_rater_agree: pl.pre ? pl.pre[0] : !rDis, pre_audit_phys_verdict: pl.pre ? pl.pre[1] : pv,
      consistency_note: pl.note || '', answered_at: iso(60e3 + i * 1000),
      item_ms: 40000, active_ms: 35000, ttfd_ms: 15000, reveal_ms: 20000, audit_ttfd_ms: 8000, changes: pl.pre ? 1 : 0, visits: 1,
      ui_lang: 'ko', ui_langs: ['ko'], opened: { criterion: true, full_answer: false, basis: false, patient: false }
    }, extra || {});
  };
  const js = ids.map((id, i) => j2(id, i));
  const r1 = env.post(b3(ph, 'gc_judgment', { judgment: js[0] }));
  ok('v3 judgment ok', r1.ok, JSON.stringify(r1));
  const fin = env.post(b3(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 5), overall_comment: '',
    session: { started_at: iso(0), finished_at: iso(20 * 60e3), total_active_ms: 18 * 60e3, total_wall_ms: 20 * 60e3, ui_lang_start: 'ko', ui_langs: ['ko'], ui_lang_switches: 0 } }));
  ok('v3 finish ok', fin.ok, JSON.stringify(fin));
  const J = objs(env.SS, 'GC_Judgments').filter(x => x.SessionId === ph.sid);
  eq('v3: 20 judgment rows', J.length, 20);
  ok('v3: no ClientMismatch', J.every(x => !x.ClientMismatch), JSON.stringify(J.filter(x => x.ClientMismatch).map(x => x.ItemId + ': ' + x.ClientMismatch)));
  const jx = id => J.find(x => x.ItemId === id) || {};
  const a = jx('P051_claude|C2|Q5.3-04');
  eq('row: RaterAgree FALSE', a.RaterAgree, false);
  eq('row: PhysVerdict = Q1 verdict', a.PhysVerdict, 'met');
  eq('row: Agree (= PhysVerdict vs AIFinal)', a.Agree, false);
  eq('row: AgreeWithRater', a.AgreeWithRater, false);
  eq('row: RaterReasons (Korean labels, config order)', a.RaterReasons, '답변에 있는 내용을 놓침; 기타');
  eq('row: RaterReasonCodes', a.RaterReasonCodes, 'missed;other');
  eq('row: RaterOther', a.RaterOther, '응급 지시 문구가 있음');
  eq('row: AuditKind ✓', a.AuditKind, 'ok');
  eq('row: AuditAgree FALSE + reason', [a.AuditAgree, a.AuditReasons, a.AuditReasonCodes].join('|'), 'false|감사가 AI 채점의 판정 오류를 놓침|missed_verdict');
  eq('row: AuditMark ok (✓) from the set data', a.AuditMark, 'ok');
  eq('row: AuditRevealSec / AuditTTFDSec', a.AuditRevealSec + '/' + a.AuditTTFDSec, '20/8');
  const b = jx('P051_gpt|C3|Q2.1-02');
  eq('row ✗ kept by physician: AuditKind major, reason label', [b.AuditKind, b.AuditReasons, b.PhysVerdict, b.Agree].join('|'), 'major|AI 채점 판정이 맞음|met|false');
  const c = jx('P051_gpt|C1|Q5.1-05');
  eq('row △: AuditKind minor, reason label', [c.AuditKind, c.AuditReasons].join('|'), 'minor|근거에 문제가 없음');
  const d = jx('P051_gpt|C1|Q3.6-06');
  eq('row: pre-audit answer kept', [d.PreAuditRaterAgree, d.PreAuditPhysVerdict, d.RaterAgree, d.PhysVerdict].join('|'), 'true|deducted|false|met');
  eq('row: ConsistencyNote', jx('P051_claude|C3|Q3.4-05').ConsistencyNote, 'basis');
  ok('row: RaterOther blank when "other" not chosen; agree rows have no reasons',
    jx('P051_claude|C3|Q5.3-04').RaterOther === '' && jx('P051_claude|C1|Q3.3-01').RaterReasons === '' && jx('P051_claude|C1|Q3.3-01').RaterAgree === true);
  const S1 = objs(env.SS, 'GC_Sessions').find(x => x.SessionId === ph.sid);
  eq('session: Q1 agree / disagree, Q2 agree / disagree', [S1.RaterAgreeN, S1.RaterDisagreeN, S1.AuditAgreeN, S1.AuditDisagreeN].join('/'), '15/5/16/4');
  eq('session: AgreeN (= with AI final) 18', S1.AgreeN, 18);
  eq('session: SetId v3, ItemsTotal 20', S1.SetId + '/' + S1.ItemsTotal, 'v3/20');

  // finish re-sent with the same answers: rows untouched; with other reasons at the same AnsweredAt: the row is rewritten
  const upd0 = jx('P051_gpt|C1|Q3.6-06').ServerUpdatedAt;
  env.post(b3(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 5), session: { started_at: iso(0), finished_at: iso(20 * 60e3) } }));
  const J2 = objs(env.SS, 'GC_Judgments').filter(x => x.SessionId === ph.sid);
  ok('finish re-sent, same answers: judgment row not rewritten', String(J2.find(x => x.ItemId === 'P051_gpt|C1|Q3.6-06').ServerUpdatedAt) === String(upd0));
  const k6 = ids.indexOf('P051_gpt|C1|Q3.6-06');
  const js3 = js.slice(); js3[k6] = Object.assign({}, js[k6], { rater_reasons: ['criterion', 'patient'] });
  env.post(b3(ph, 'gc_finish', { judgments: js3, end_items: endItems(4, 5), session: { started_at: iso(0), finished_at: iso(20 * 60e3) } }));
  eq('finish with other reasons, same AnsweredAt: row rewritten', objs(env.SS, 'GC_Judgments').find(x => x.SessionId === ph.sid && x.ItemId === 'P051_gpt|C1|Q3.6-06').RaterReasonCodes, 'criterion;patient');
  env.post(b3(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 5), session: { started_at: iso(0), finished_at: iso(20 * 60e3) } }));

  // client values the server does not accept: unknown reason codes are dropped and noted; rater_agree TRUE with another verdict is noted
  const env2 = makeEnv();
  env2.site[INDEX_URL] = env.site[INDEX_URL]; env2.cache = {};
  const q = physician('검사용', 'A', { set: 'v3' });
  const st2 = env2.post(b3(q, 'gc_start', { device: DEVICE }));
  q.seq = st2.seq_index; q.order = V3.parts[0].sequences[st2.seq_index].slice();
  env2.post(b3(q, 'gc_judgment', { judgment: Object.assign(j2('P051_claude|C2|Q5.3-04', 0), { rater_reasons: ['bogus', 'missed'] }) }));
  env2.post(b3(q, 'gc_judgment', { judgment: Object.assign(j2('P051_gpt|C1|Q3.3-01', 1), { phys_verdict: 'met' }) }));
  const Q = objs(env2.SS, 'GC_Judgments');
  const qa = Q.find(x => x.ItemId === 'P051_claude|C2|Q5.3-04'), qb = Q.find(x => x.ItemId === 'P051_gpt|C1|Q3.3-01');
  eq('unknown reason code dropped', qa.RaterReasonCodes, 'missed');
  ok('unknown reason code noted in ClientMismatch', /모르는 이유 code bogus/.test(qa.ClientMismatch), qa.ClientMismatch);
  ok('rater_agree TRUE with another verdict noted', /rater_agree TRUE 인데 phys_verdict met ≠ deducted/.test(qb.ClientMismatch), qb.ClientMismatch);

  // ---- summary: [0] counts, [3] per-item columns, [4] model rows, [4-4]–[4-7] by hand ----
  C.buildGcSummary(false);
  const S = read(env.SS, 'GC_Summary');
  const s0 = section(S, 0);
  eq('[0] v3 items by mark ✗/△/✓ (both models)', row(s0, r => /^\s+✗ \(판정 보정\) \/ △/.test(String(r[0]))).slice(1, 4).join('/'), '3/5/12');
  eq('[0] model claude ✗/△/✓', row(s0, r => /모델 claude/.test(String(r[0]))).slice(1, 5).join('/'), '10/1/4/5');
  eq('[0] model gpt ✗/△/✓', row(s0, r => /모델 gpt/.test(String(r[0]))).slice(1, 5).join('/'), '10/2/1/7');
  const s3 = section(S, 3);
  const r3a = row(s3, r => r[0] === 'P051_claude|C2|Q5.3-04');
  eq('[3] item row: model, Q1 agree n, Q2 agree n', r3a.slice(17, 20).join('/'), 'claude/0/0');
  eq('[3] status table ✓ column (v3: 12)', row(s3, r => r[0] === '합계')[5], 12);
  const s4 = section(S, 4);
  eq('[4] model rows: claude 9/10 agree with AI final', row(s4, r => r[0] === '모델 (CDSS)' && r[1] === 'claude').slice(2, 4).join('/'), '10/9');
  eq('[4] model rows: gpt 9/10', row(s4, r => r[0] === '모델 (CDSS)' && r[1] === 'gpt').slice(2, 4).join('/'), '10/9');
  const t44 = section(S, '4-4');
  const g44 = (md, mk) => row(t44, r => r[0] === md && r[1] === mk);
  const cl = g44('claude', '전체');
  eq('[4-4] claude: n, Q1 agree, rate', cl.slice(2, 5).join('/'), '10/6/0.6');
  const w7 = wilson(6, 10);
  eq('[4-4] claude Q1 Wilson CI', cl.slice(5, 7).join('/'), [r3(w7[0]), r3(w7[1])].join('/'));
  eq('[4-4] claude: verdict agree 8, Q2 agree 8, final agree 9', [cl[7], cl[9], cl[13]].join('/'), '8/8/9');
  const gp = g44('gpt', '전체');
  eq('[4-4] gpt: n / Q1 9 / verdict 9 / Q2 8 / final 9', [gp[2], gp[3], gp[7], gp[9], gp[13]].join('/'), '10/9/9/8/9');
  eq('[4-4] gpt ✗ (2): Q1 1, Q2 1', [g44('gpt', '✗ (판정 보정)')[2], g44('gpt', '✗ (판정 보정)')[3], g44('gpt', '✗ (판정 보정)')[9]].join('/'), '2/1/1');
  eq('[4-4] both models (전체): n 20, Q1 15, Q2 16', [g44('전체', '전체')[2], g44('전체', '전체')[3], g44('전체', '전체')[9]].join('/'), '20/15/16');
  const t45 = section(S, '4-5');
  const c45 = row(t45, r => r[0] === 'claude'), g45 = row(t45, r => r[0] === 'gpt');
  eq('[4-5] claude: n 10, rater wrong 2, fixed 1, other 0, △ 0, missed ✓ 1', c45.slice(1, 7).join('/'), '10/2/1/0/0/1');
  eq('[4-5] claude: ✓ n 5, wrong 1, miss rate 0.2', c45.slice(7, 10).join('/'), '5/1/0.2');
  const w18 = wilson(1, 5);
  eq('[4-5] claude: ✓ miss-rate Wilson CI', c45.slice(10, 12).join('/'), [r3(w18[0]), r3(w18[1])].join('/'));
  eq('[4-5] claude: ✗ n 1, correct 1, 1', c45.slice(12, 15).join('/'), '1/1/1');
  eq('[4-5] gpt: rater wrong 1, fixed 1, missed 0; ✓ 7 with 0 wrong (rate 0)', [g45[2], g45[3], g45[6], g45[7], g45[8], g45[9]].join('/'), '1/1/0/7/0/0');
  const w05 = wilson(0, 7);
  eq('[4-5] gpt: 0/7 still reports the upper bound', g45[11], r3(w05[1]));
  eq('[4-5] gpt: ✗ n 2, correction = physician 1 (0.5)', g45.slice(12, 15).join('/'), '2/1/0.5');
  const t46 = section(S, '4-6');
  const q1 = (md, code) => row(t46, r => r[0] === '질문 1 · AI 채점' && r[1] === '모델 ' + md && r[3] === code);
  eq('[4-6] claude Q1 reasons criterion/missed/support/other (of 4)', ['criterion', 'missed', 'support', 'other'].map(k => q1('claude', k)[4]).join('/') + ' of ' + q1('claude', 'criterion')[6], '1/1/2/1 of 4');
  eq('[4-6] gpt Q1 criterion 1/1 = 1', q1('gpt', 'criterion').slice(4, 7).join('/'), '1/1/1');
  const q2 = (kind, md, code) => row(t46, r => r[0] === '질문 2 · AI 감사' && r[1] === kind + ' · 모델 ' + md && r[3] === code);
  eq('[4-6] Q2 ✓ claude missed_verdict 1/1', q2('✓ 문제 없음', 'claude', 'missed_verdict').slice(4, 7).join('/'), '1/1/1');
  eq('[4-6] Q2 ✗ gpt wrong_correction 1/1', q2('✗ 판정 보정', 'gpt', 'wrong_correction').slice(4, 7).join('/'), '1/1/1');
  eq('[4-6] Q2 △ claude no_problem 1/1', q2('△ 미세한 오류 (판정 유지)', 'claude', 'no_problem').slice(4, 7).join('/'), '1/1/1');
  eq('[4-6] Q2 △ gpt no_problem 1/1', q2('△ 미세한 오류 (판정 유지)', 'gpt', 'no_problem').slice(4, 7).join('/'), '1/1/1');
  const t47 = section(S, '4-7');
  eq('[4-7] gpt: 10 two-question judgments, 10 with pre-audit, 1 changed (0.1), 1 toward AI final', row(t47, r => r[0] === 'gpt').slice(1, 6).join('/'), '10/10/1/0.1/1');
  eq('[4-7] claude: notes 1 (basis)', row(t47, r => r[0] === 'claude').slice(6, 9).join('/'), '1/0/1');
  const s7 = section(S, 7);
  ok('[7] ✓ group and AuditRevealSec rows', s7.some(r => r[1] === '✓ (문제 없음)') && s7.some(r => /AuditRevealSec/.test(String(r[0]))));
  const s8 = section(S, 8);
  eq('[8] Q1 disagree with "other" text: 1 of 5', row(s8, r => /질문 1 비동의 중/.test(String(r[0]))).slice(1, 4).join('/'), '0.2/1/5');
  ok('[8] no old-instrument comment rows when only two-question rows exist', !s8.some(r => /이전 문항/.test(String(r[0]))));
  const ADJ = objs(env.SS, 'GC_Adjudication');
  const ad = ADJ.find(x => x.ItemId === 'P051_claude|C2|Q5.3-04' && x.SetId === 'v3');
  eq('GC_Adjudication: Model, RaterAgreeN, AuditAgreeN', [ad.Model, ad.RaterAgreeN, ad.AuditAgreeN].join('/'), 'claude/0/0');
  ok('GC_Adjudication: "other" text in Comments', /\[채점 기타\] 응급 지시 문구가 있음/.test(ad.Comments), ad.Comments);
  eq('GC_Adjudication: v3 ✓ item decided with the physician verdict (잠정)', ad.Adjudicated + '/' + ad.Status, 'met/잠정(1인)');
  const CB = read(env.SS, 'GC_Codebook');
  ok('GC_Codebook describes every new column', H_GC_JUDG.slice(46).concat(H_GC_SESS.slice(51)).every(cn =>
    CB.some(r => r[1] === cn && !/설명 없음/.test(String(r[2])))), H_GC_JUDG.slice(46).filter(cn => !CB.some(r => r[1] === cn && !/설명 없음/.test(String(r[2])))).join(','));
})();

// =====================================================================
// 4-7) Redeploy v4 → v5 on the live project: the deployed v4 backend (commit fff9ae7) has old-instrument rows; v5 is pasted
//      over it: columns are appended, old rows stay valid (RaterAgree blank), new two-question rows are written, summary builds.
// =====================================================================
(function redeployV4toV5() {
  let old = null;
  try { old = require('child_process').execSync('git -C ' + JSON.stringify(ROOT) + ' show fff9ae7:gas/GcCode.gs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); }
  catch (e) { console.log('SKIP git history not available: v4 → v5 redeploy check'); return; }
  // v4 with the v1 embedded copy (its own build embedded v1), the site index served as v1 active
  const v4 = makeEnv({ code: old, fetch: true });
  eq('deployed GC backend is v4', v4.ctx.GC_BACKEND_VERSION, '2026-11-21.gc-backend-v4');
  const ph = physician('v4사용자', 'A');
  const st = v4.post(base(ph, 'gc_start', { device: DEVICE }));
  ph.seq = st.seq_index; ph.order = GC_CONFIG.PARTS[0].sequences[st.seq_index].slice();
  const items = partItems('A');
  const js = items.map((id, i) => judgment(ph, id, ITEM[id].final, { item_order: i + 1 }));
  v4.post(base(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 4), session: { started_at: iso(0), finished_at: iso(9e5) } }));
  // the window before the PI pastes v5: the new site's two-question judgment on the deployed v4 → accepted, verdict stored,
  // the new fields kept in GC_Raw (nothing lost)
  v4.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v3', sets: ['v1', 'v3'] }) };
  v4.cache = {};
  const V3w = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v3.json'), 'utf8'));
  const mw = V3w.units.P051_claude.items[0];
  const w = physician('v4창구', 'A', { set: 'v3' });
  const stw = v4.post(base(w, 'gc_start', { device: DEVICE, data_version: V3w.data_version }));
  w.seq = stw.seq_index; w.order = V3w.parts[0].sequences[stw.seq_index].slice();
  const rw = v4.post(base(w, 'gc_judgment', { data_version: V3w.data_version, judgment: {
    item_id: mw.id, unit: mw.unit, unit_order: 1, item_order: 1, patient: mw.patient, combo: mw.combo, question: mw.question, element: mw.element,
    audit_mark: mw.audit_mark, audit_category: '', rater_verdict: mw.rater_verdict, audit_corrected: mw.audit_corrected, ai_final: mw.final,
    rater_agree: false, rater_reasons: ['missed'], rater_reasons_ko: ['답변에 있는 내용을 놓침'], rater_other: '', audit_agree: true, audit_kind: 'ok',
    audit_reasons: [], audit_reasons_ko: [], audit_other: '', agree: false, phys_verdict: 'deducted', comment: '',
    pre_audit_rater_agree: false, pre_audit_phys_verdict: 'deducted', consistency_note: '', answered_at: iso(2e5),
    item_ms: 1, active_ms: 1, ttfd_ms: 1, reveal_ms: 1, audit_ttfd_ms: 1, changes: 0, opened: {} } }));
  const jw = objs(v4.SS, 'GC_Judgments').find(x => x.SessionId === w.sid) || {};
  ok('deployed v4 + new site: two-question judgment accepted and stored with its verdict', rw.ok && jw.PhysVerdict === 'deducted' && jw.SetId === 'v3', JSON.stringify([rw, jw.PhysVerdict, jw.SetId]));
  ok('deployed v4 + new site: the two-question fields are kept in GC_Raw', (read(v4.SS, 'GC_Raw') || []).some(r => { const x = r.join(' '); return x.includes(w.sid) && x.includes('"rater_reasons":["missed"]'); }));
  const before = {};
  ['GC_Sessions', 'GC_Judgments'].forEach(n => { before[n] = (read(v4.SS, n)[0] || []).map(String); });
  const v5 = makeEnv({ from: v4, setup: false });
  eq('redeploy v4 → v5: version', v5.ctx.GC_BACKEND_VERSION, BACKEND_NOW);
  v5.ctx.setup();
  v5.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v3', sets: ['v1', 'v3'] }) };
  v5.cache = {};
  const V3 = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v3.json'), 'utf8'));
  const m = V3.units.P051_gpt.items[0];
  const q = physician('v5사용자', 'A', { set: 'v3' });
  const st2 = v5.post(base(q, 'gc_start', { device: DEVICE }));
  q.seq = st2.seq_index; q.order = V3.parts[0].sequences[st2.seq_index].slice();
  const r = v5.post(base(q, 'gc_judgment', { judgment: {
    item_id: m.id, unit: m.unit, unit_order: 1, item_order: 1, patient: m.patient, combo: m.combo, question: m.question, element: m.element,
    audit_mark: m.audit_mark, audit_category: '', rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected, ai_final: m.final,
    rater_agree: false, rater_reasons: ['criterion'], rater_other: '', audit_agree: true, audit_reasons: [], audit_other: '',
    agree: true, phys_verdict: m.final, comment: '', pre_audit_rater_agree: false, pre_audit_phys_verdict: m.final, consistency_note: '',
    answered_at: iso(1e5), item_ms: 1, active_ms: 1, ttfd_ms: 1, reveal_ms: 1, audit_ttfd_ms: 1, changes: 0, opened: {} } }));
  ok('v5 on the v4 project: two-question judgment accepted', r.ok, JSON.stringify(r));
  ['GC_Sessions', 'GC_Judgments'].forEach(n => {
    const h0 = before[n], h1 = (read(v5.SS, n)[0] || []).map(String);
    ok('redeploy v4 → v5 ' + n + ': v4 columns keep their positions, new ones appended (' + h1.slice(h0.length).join(',') + ')',
      h0.length > 0 && h1.length > h0.length && h1.slice(0, h0.length).join('|') === h0.join('|'));
  });
  const J = objs(v5.SS, 'GC_Judgments');
  ok('redeploy v4 → v5: v4 rows keep RaterAgree blank', J.filter(x => x.SessionId === ph.sid).every(x => x.RaterAgree === '' || x.RaterAgree === undefined));
  eq('redeploy v4 → v5: new row RaterAgree FALSE, reason', [J.find(x => x.SessionId === q.sid).RaterAgree, J.find(x => x.SessionId === q.sid).RaterReasonCodes].join('|'), 'false|criterion');
  let okSum = true, err = '';
  try { v5.ctx.buildGcSummary(false); } catch (e) { okSum = false; err = e.message; }
  ok('redeploy v4 → v5: summary builds on mixed old/new rows', okSum, err);
  const S = read(v5.SS, 'GC_Summary');
  ok('redeploy v4 → v5: old-instrument comment rows and two-question rows both present', section(S, 8).some(r => /이전 문항/.test(String(r[0]))) &&
    section(S, 8).some(r => /질문 1 비동의 중/.test(String(r[0]))));
})();

// =====================================================================
// 4-7) Set v4 (two AI audits, three questions, stratified sample) and the v5 → v6 redeploy: the deployed v5 (commit 0edcd93)
//      holds v3 two-question rows; the site switches to v4 before the PI pastes v6 (the v4 judgment is accepted, question 3 is kept
//      in GC_Raw); then v6 is pasted (+ setup()), v5 columns keep their positions, and v4 judgments fill the audit-2 columns.
// =====================================================================
(function setV4ThreeQuestions() {
  let old = null;
  try { old = require('child_process').execSync('git -C ' + JSON.stringify(ROOT) + ' show 0edcd93:gas/GcCode.gs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); }
  catch (e) { console.log('SKIP git history not available: v5 → v6 redeploy check'); return; }
  const V3 = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v3.json'), 'utf8'));
  const V4 = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v4.json'), 'utf8'));
  const V4C = loadWindow('gc/data/sets/v4/gc_items.js').GC_DATA;   // what the site shows (incl. references, verdict_style)
  const IT4 = {};
  Object.values(V4.units).forEach(u => u.items.forEach(m => { IT4[m.id] = m; }));
  const V4P = {};
  V4.parts.forEach(p => { V4P[p.id] = p; });
  const v5 = makeEnv({ code: old, fetch: true });
  eq('deployed GC backend is v5', v5.ctx.GC_BACKEND_VERSION, '2026-12-01.gc-backend-v5');
  v5.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v3', sets: ['v1', 'v3'] }) };
  v5.cache = {};
  // a v3 two-question row under v5
  const m3 = V3.units.P051_claude.items[0];
  const a3 = physician('v5행', 'A', { set: 'v3' });
  const s3 = v5.post(base(a3, 'gc_start', { device: DEVICE, data_version: V3.data_version }));
  a3.seq = s3.seq_index; a3.order = V3.parts[0].sequences[s3.seq_index].slice();
  const twoQ = (m, o) => Object.assign({
    item_id: m.id, unit: m.unit, unit_order: 1, item_order: 1, patient: m.patient, combo: m.combo, question: m.question, element: m.element,
    audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected,
    ai_final: m.final, rater_agree: true, rater_reasons: [], rater_reasons_ko: [], rater_other: '', audit_agree: true,
    audit_kind: '', audit_reasons: [], audit_reasons_ko: [], audit_other: '', agree: true, phys_verdict: m.rater_verdict, comment: '',
    pre_audit_rater_agree: true, pre_audit_phys_verdict: m.rater_verdict, consistency_note: '', answered_at: iso(1e5),
    item_ms: 30000, active_ms: 25000, ttfd_ms: 9000, reveal_ms: 15000, audit_ttfd_ms: 4000, changes: 0,
    opened: { criterion: true, full_answer: false, basis: false, patient: false } }, o || {});
  const r3a = v5.post(base(a3, 'gc_judgment', { data_version: V3.data_version, judgment: twoQ(m3) }));
  ok('v5: v3 two-question judgment stored', r3a.ok, JSON.stringify(r3a));
  // the site switches to v4 before v6 is pasted: a three-question judgment on v5 → accepted, question 3 kept in GC_Raw
  v5.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v4', sets: ['v1', 'v3', 'v4'] }) };
  v5.cache = {};
  const b4 = (ph, action, extra) => base(ph, action, Object.assign({ data_version: V4.data_version, n_sequences: 4 }, extra || {}));
  // the client record for a v4 judgment (gc/gc.js buildJudgment, set with two audits)
  const threeQ = (ph, m, ans, o) => {
    const order = ph.order || [];
    const rec = twoQ(m, {
      unit_order: order.indexOf(m.unit) + 1, item_order: (o && o.item_order) || 1,
      rater_agree: ans.r, phys_verdict: ans.v, agree: ans.v === m.final,
      rater_reasons: ans.r ? [] : (ans.rr || ['criterion']), audit_agree: ans.a1, audit_kind: '',
      audit_reasons: ans.a1 ? [] : (ans.ar1 || []), pre_audit_rater_agree: ans.r, pre_audit_phys_verdict: ans.v,
      consistency_note: ans.note1 || '',
      n_audits: 2, audit2_mark: m.audit2_mark, audit2_category: m.audit2_category || '', audit2_corrected: m.audit2_corrected,
      ai_final2: (o && o.final2) || m.final2, audit2_agree: ans.a2, audit2_kind: '',
      audit2_reasons: ans.a2 ? [] : (ans.ar2 || []), audit2_reasons_ko: [], audit2_other: ans.a2other || '',
      agree2: ans.v === m.final2, consistency_note2: ans.note2 || '',
      pre_audit2_rater_agree: ans.r, pre_audit2_phys_verdict: ans.v, pre_audit2_audit_agree: ans.a1,
      reveal2_ms: 21000, audit2_ttfd_ms: 5000, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n,
      opened: { criterion: true, full_answer: false, basis: false, patient: false, source: !!ans.src }
    });
    if (ans.pre2) Object.assign(rec, ans.pre2);
    return rec;
  };
  const w = physician('v5창구', 'A', { set: 'v4' });
  const sw = v5.post(b4(w, 'gc_start', { device: DEVICE }));
  ok('v5 + site on v4: start accepted, one of the 4 orders', sw.ok && sw.seq_index >= 0 && sw.seq_index < 4, JSON.stringify(sw));
  w.seq = sw.seq_index; w.order = V4P.A.sequences[sw.seq_index].slice();
  const mw = IT4[V4P.A.sequences[0].map(k => V4.units[k].items[0].id)[0]];
  const rw = v5.post(b4(w, 'gc_judgment', { judgment: threeQ(w, mw, { r: true, v: mw.rater_verdict, a1: true, a2: false, ar2: ['other'], a2other: '감사2 창구' }) }));
  const jw = objs(v5.SS, 'GC_Judgments').find(x => x.SessionId === w.sid) || {};
  ok('v5 + site on v4: three-question judgment accepted, verdict + set stored', rw.ok && jw.PhysVerdict === mw.rater_verdict && jw.SetId === 'v4',
    JSON.stringify([rw, jw.PhysVerdict, jw.SetId]));
  ok('v5 + site on v4: question 3 kept in GC_Raw', (read(v5.SS, 'GC_Raw') || []).some(r => { const x = r.join(' '); return x.includes(w.sid) && x.includes('"audit2_agree":false') && x.includes('감사2 창구'); }));
  const before = {};
  ['GC_Sessions', 'GC_Judgments'].forEach(n => { before[n] = (read(v5.SS, n)[0] || []).map(String); });
  // ---- paste v6 over it ----
  const v6 = makeEnv({ from: v5, setup: false, code: CODE_REAL });
  eq('redeploy v5 → v6: version', v6.ctx.GC_BACKEND_VERSION, BACKEND_NOW);
  v6.ctx.setup();
  v6.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v4', sets: ['v1', 'v3', 'v4'] }) };
  v6.cache = {};
  ['GC_Sessions', 'GC_Judgments'].forEach(n => {
    const h0 = before[n], h1 = (read(v6.SS, n)[0] || []).map(String);
    ok('redeploy v5 → v6 ' + n + ': v5 columns keep their positions, new ones appended (' + h1.slice(h0.length).join(',') + ')',
      h0.length > 0 && h1.length > h0.length && h1.slice(0, h0.length).join('|') === h0.join('|'));
  });
  eq('setup: GC_Judgments headers = contract (v6)', JSON.stringify(read(v6.SS, 'GC_Judgments')[0]), JSON.stringify(H_GC_JUDG));
  // ---- client data = server data (the site's v4 items and the backend's set file describe the same judgments) ----
  const cli = {};
  Object.values(V4C.units).forEach(u => u.items.forEach(it => { cli[it.id] = it; }));
  const sameMeta = Object.keys(IT4).every(id => {
    const c = cli[id], m = IT4[id];
    const au = c && (c.audits || [c.audit]);
    return c && au.length === 2 && c.rater.verdict === m.rater_verdict && au[0].mark === m.audit_mark && au[1].mark === m.audit2_mark &&
      (au[0].corrected || null) === (m.audit_corrected || null) && (au[1].corrected || null) === (m.audit2_corrected || null) &&
      c.final === m.final && (c.finals ? c.finals[1] : c.final) === m.final2 && c.stratum === m.stratum && c.stratum_N === m.stratum_N && c.stratum_n === m.stratum_n;
  });
  ok('set v4: site items (gc_items.js) = backend set file (marks, corrections, finals, strata) for all 40 judgments', sameMeta && Object.keys(IT4).length === 40);
  eq('set v4: verdict_style criterion on the site data', V4C.verdict_style, 'criterion');
  // ---- two physicians, Part A, all 20 judgments under v6 ----
  const itemsA = p => p.order.reduce((a, k) => a.concat(V4.units[k].items.map(m => m.id)), []);
  const plan = {};   // per physician: id → answers
  const P = [physician('세질문1', 'A', { set: 'v4' }), physician('세질문2', 'A', { set: 'v4' })];
  P.forEach((ph, pi) => {
    const st = v6.post(b4(ph, 'gc_start', { device: DEVICE }));
    ph.seq = st.seq_index; ph.order = V4P.A.sequences[st.seq_index].slice();
    plan[pi] = {};
    itemsA(ph).forEach((id, i) => {
      const m = IT4[id];
      // physician 1: agrees with the rater and both audits except: rejects audit 2 on its △ judgments (reason no_problem);
      // physician 2: follows audit 1's ✗ corrections (disagrees with the rater there), agrees with audit 2 everywhere
      let ans = { r: true, v: m.rater_verdict, a1: true, a2: true, src: i % 2 === 0 };
      if (pi === 0 && m.audit2_mark === 'minor') ans = Object.assign(ans, { a2: false, ar2: ['no_problem'] });
      if (pi === 1 && m.audit_mark === 'major' && m.audit_corrected) ans = Object.assign(ans, { r: false, v: m.audit_corrected, rr: ['criterion'] });
      if (pi === 1 && i === 0) ans.pre2 = { pre_audit2_rater_agree: true, pre_audit2_phys_verdict: m.rater_verdict, pre_audit2_audit_agree: false };
      plan[pi][id] = ans;
      const r = v6.post(b4(ph, 'gc_judgment', { judgment: threeQ(ph, m, ans, { item_order: i + 1 }) }));
      if (!r.ok) ok('v6 judgment ' + id, false, JSON.stringify(r));
    });
    const js = itemsA(ph).map((id, i) => threeQ(ph, IT4[id], plan[pi][id], { item_order: i + 1 }));
    const fin = v6.post(b4(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 3), session: { started_at: iso(0), finished_at: iso(24e5) } }));
    ok('v6: physician ' + (pi + 1) + ' finished Part A (20 judgments)', fin.ok, JSON.stringify(fin));
  });
  const J = objs(v6.SS, 'GC_Judgments');
  const J1 = J.filter(x => x.SessionId === P[0].sid), J2 = J.filter(x => x.SessionId === P[1].sid);
  eq('v6: 20 rows per physician', J1.length + '/' + J2.length, '20/20');
  const metaOk = J1.every(x => {
    const m = IT4[x.ItemId];
    return Number(x.NAudits) === 2 && x.AuditMark === m.audit_mark && x.Audit2Mark === m.audit2_mark && x.AIFinal === m.final && x.AIFinal2 === m.final2 &&
      String(x.Audit2Corrected) === String(m.audit2_corrected || '') && x.Stratum === m.stratum && Number(x.StratumN) === m.stratum_N &&
      Number(x.StratumSampled) === m.stratum_n && Math.abs(Number(x.SampleWeight) - r4(m.stratum_N / m.stratum_n)) < 1e-9;
  });
  ok('v6 rows: NAudits 2, audit marks, AIFinal / AIFinal2, Stratum / StratumN / StratumSampled / SampleWeight = set data', metaOk);
  const minor2 = J1.filter(x => x.Audit2Mark === 'minor');
  ok('v6 rows: question 3 disagreement stored with kind and reason (physician 1, audit-2 △)', minor2.length > 0 && minor2.every(x =>
    x.Audit2Agree === false && x.Audit2Kind === 'minor' && x.Audit2ReasonCodes === 'no_problem' && x.Audit2Reasons === '근거에 문제가 없음'), JSON.stringify(minor2.map(x => [x.Audit2Agree, x.Audit2Kind, x.Audit2ReasonCodes])));
  ok('v6 rows: question 3 agreement stored, reasons blank elsewhere', J1.filter(x => x.Audit2Mark !== 'minor').every(x => x.Audit2Agree === true && x.Audit2ReasonCodes === ''));
  ok('v6 rows: OpenedSource TRUE/FALSE as sent', J1.every(x => x.OpenedSource === plan[0][x.ItemId].src));
  ok('v6 rows: Audit2RevealSec / Audit2TTFDSec', J1.every(x => Number(x.Audit2RevealSec) === 21 && Number(x.Audit2TTFDSec) === 5));
  const fix = J2.filter(x => x.AuditMark === 'major' && x.AuditCorrected);
  ok('v6 rows: physician 2 follows audit 1 → AgreeWithAIFinal TRUE, AgreeWithAIFinal2 = (PhysVerdict = AIFinal2)', fix.length > 0 && fix.every(x =>
    x.AgreeWithAIFinal === true && x.AgreeWithAIFinal2 === (x.PhysVerdict === x.AIFinal2) && x.RaterAgree === false));
  const first2 = J2.find(x => Number(x.ItemOrder) === 1);
  eq('v6 rows: PreAudit2* stored', [first2.PreAudit2RaterAgree, first2.PreAudit2PhysVerdict, first2.PreAudit2AuditAgree].join('|'), ['true', IT4[first2.ItemId].rater_verdict, 'false'].join('|'));
  ok('v6 rows: no ClientMismatch for correct v4 payloads', J1.concat(J2).every(x => x.ClientMismatch === ''), JSON.stringify(J1.concat(J2).filter(x => x.ClientMismatch).map(x => x.ClientMismatch)));
  ok('v7 on v4 rows (no audit_first): AuditOrder 1-2, PreAuditAudit2Agree blank', J1.concat(J2).every(x => x.AuditOrder === '1-2' && x.PreAuditAudit2Agree === ''));
  const S6 = objs(v6.SS, 'GC_Sessions');
  const s1 = S6.find(x => x.SessionId === P[0].sid);
  eq('v6 session: Audit2AgreeN / Audit2DisagreeN', s1.Audit2AgreeN + '/' + s1.Audit2DisagreeN, (20 - minor2.length) + '/' + minor2.length);
  // a stale site record of AI final 2 → ClientMismatch, server value kept
  const q = physician('불일치', 'A', { set: 'v4' });
  const sq = v6.post(b4(q, 'gc_start', { device: DEVICE }));
  q.seq = sq.seq_index; q.order = V4P.A.sequences[sq.seq_index].slice();
  const mq = IT4[itemsA(q)[0]];
  const wrong2 = mq.final2 === 'met' ? 'deducted' : 'met';
  v6.post(b4(q, 'gc_judgment', { judgment: threeQ(q, mq, { r: true, v: mq.rater_verdict, a1: true, a2: true }, { final2: wrong2 }) }));
  const jq = objs(v6.SS, 'GC_Judgments').find(x => x.SessionId === q.sid) || {};
  ok('v6: a wrong ai_final2 from the site → ClientMismatch, AIFinal2 = server value', /ai_final2/.test(jq.ClientMismatch) && jq.AIFinal2 === mq.final2, JSON.stringify([jq.ClientMismatch, jq.AIFinal2]));
  // the v3 row stays as it was (audit-2 columns blank)
  const j3 = objs(v6.SS, 'GC_Judgments').find(x => x.SessionId === a3.sid) || {};
  ok('v6: v3 row keeps its values, audit-2 / stratum columns blank', j3.RaterAgree === true && ['NAudits', 'Audit2Mark', 'AIFinal2', 'Audit2Agree', 'Stratum', 'SampleWeight'].every(k => j3[k] === '' || j3[k] === undefined));
  // ---- summary ----
  let okSum = true, err = '';
  try { v6.ctx.buildGcSummary(false); } catch (e) { okSum = false; err = e.stack; }
  ok('v6: summary builds with v3 + v4 rows', okSum, err);
  const S = read(v6.SS, 'GC_Summary') || [];
  const at = t => S.findIndex(r => String(r[0]).startsWith(t));
  ok('v6 summary: [4-8] … [4-12] present after [4-7]', ['[4-7]', '[4-8]', '[4-9]', '[4-10]', '[4-11]', '[4-12]'].every((t, i, a) => at(t) >= 0 && (i === 0 || at(t) > at(a[i - 1]))),
    JSON.stringify(['[4-7]', '[4-8]', '[4-9]', '[4-10]', '[4-11]', '[4-12]'].map(at)));
  const blk = (t) => { const i = at(t); const j = S.findIndex((r, k) => k > i && /^\[/.test(String(r[0]))); return S.slice(i, j < 0 ? S.length : j); };
  const B8 = blk('[4-8]');
  function blkNote() { return B8.some(r => /AI 감사 2 에 대한 답이 시트에 없는 판정 1건/.test(String(r[0]))); }
  const allRow = (rows, label) => rows.find(r => String(r[0]) === label && String(r[1]) === '전체') || [];
  // hand count over the counted v4 judgments (2 physicians × 20; the mismatch physician has 1 judgment)
  const V4rows = J.filter(x => x.SetId === 'v4' && [P[0].sid, P[1].sid].includes(x.SessionId)).concat([jq]);
  // [4-8]–[4-11] count rows that recorded question 3: the v4 row stored under v5 (physician w) has it only in GC_Raw → left out, with a note
  const V4every = objs(v6.SS, 'GC_Judgments').filter(x => x.SetId === 'v4');
  const V4all = V4every.filter(x => x.SessionId !== w.sid);
  ok('v6 summary [4-8]: note on the v4 row without question 3 (stored before v6)', blkNote());
  const a2n = V4all.filter(x => x.Audit2Agree === true).length;
  const md = V4all.reduce((a, x) => { (a[x.Model] = a[x.Model] || []).push(x); return a; }, {});
  const models = Object.keys(md);
  const rowAll = models.length > 1 ? allRow(B8, '전체') : allRow(B8, models[0]);
  eq('v6 summary [4-8]: judgments n (all v4 rows, latest per physician)', Number(rowAll[2]), V4all.length);
  eq('v6 summary [4-8]: question 3 agree n', Number(rowAll[7]), a2n);
  eq('v6 summary [4-8]: AIFinal2 = physician n', Number(rowAll[11]), V4all.filter(x => x.PhysVerdict === x.AIFinal2).length);
  const B10 = blk('[4-10]');
  const noProb = B10.filter(r => r[3] === 'no_problem' && /AI 감사 2/.test(String(r[0])));
  ok('v6 summary [4-10]: question 3 reason no_problem counted', noProb.some(r => Number(r[4]) > 0), JSON.stringify(noProb));
  const B12 = blk('[4-12]');
  // weighted share of physician verdict = rater verdict, all models: Σw·1[v = rater] / Σw
  // [4-12] weights every counted v4 judgment (its verdict is recorded, also for the row stored under v5)
  const wOf = x => Number(x.SampleWeight) || r4(IT4[x.ItemId].stratum_N / IT4[x.ItemId].stratum_n);
  const wv = V4every.reduce((a, x) => a + wOf(x), 0);
  const wr = V4every.filter(x => x.PhysVerdict === x.RaterVerdict).reduce((a, x) => a + wOf(x), 0);
  const q3d = V4all.reduce((a, x) => a + wOf(x), 0), q3n = V4all.filter(x => x.Audit2Agree === true).reduce((a, x) => a + wOf(x), 0);
  const r12 = models.length > 1 ? (B12.find(r => String(r[0]) === '전체') || []) : (B12.find(r => String(r[0]) === models[0]) || []);
  eq('v6 summary [4-12]: weighted n (every v4 judgment)', Number(r12[1]), V4every.length);
  ok('v6 summary [4-12]: weighted share (physician = AI rater) = hand computation', Math.abs(Number(r12[3]) - r3(wr / wv)) < 1e-9, JSON.stringify([r12[3], r3(wr / wv)]));
  ok('v6 summary [4-12]: weighted question 3 agreement over rows that recorded question 3', Math.abs(Number(r12[8]) - r3(q3n / q3d)) < 1e-9, JSON.stringify([r12[8], r3(q3n / q3d)]));
  // ---- adjudication / concordance rows of v4 ----
  const ADJ = objs(v6.SS, 'GC_Adjudication').filter(x => x.SetId === 'v4');
  eq('v6 GC_Adjudication: header = contract', JSON.stringify(read(v6.SS, 'GC_Adjudication')[0]), JSON.stringify(H_ADJ));
  eq('v6 GC_Adjudication: 40 v4 rows', ADJ.length, 40);
  ok('v6 GC_Adjudication: Audit2Mark / AIFinal2 / Stratum / SampleWeight = set data', ADJ.every(x => {
    const m = IT4[x.ItemId];
    return x.Audit2Mark === m.audit2_mark && x.AIFinal2 === m.final2 && x.Stratum === m.stratum && Number(x.StratumN) === m.stratum_N &&
      Number(x.StratumSampled) === m.stratum_n && Math.abs(Number(x.SampleWeight) - r4(m.stratum_N / m.stratum_n)) < 1e-9;
  }));
  const adA = ADJ.filter(x => Number(x.N) > 0);
  ok('v6 GC_Adjudication: Audit2AgreeN = physicians agreeing with audit 2', adA.length > 0 && adA.every(x =>
    Number(x.Audit2AgreeN) === V4all.filter(y => y.ItemId === x.ItemId && y.Audit2Agree === true).length));
  const CONC = objs(v6.SS, 'GC_Concordance').filter(x => x.SetId === 'v4');
  eq('v6 GC_Concordance: header = contract', JSON.stringify(read(v6.SS, 'GC_Concordance')[0]), JSON.stringify(H_CONC));
  const base4 = {};
  Object.values(V4.units).forEach(u => Object.keys(u.concordance_base).forEach(k => { base4[k] = u.concordance_base[k]; }));
  ok('v6 GC_Concordance: Met_AI2 / Score_AI2 = set data (every v4 target)', CONC.length === Object.keys(base4).length && CONC.every(x => {
    const b = base4[x.TargetKey];
    return b && Number(x.Met_AI2) === b.met_ai2 && Math.abs(Number(x.Score_AI2) - r4(b.met_ai2 / b.n)) < 1e-9;
  }), JSON.stringify([CONC.length, Object.keys(base4).length]));
  ok('v6 GC_Concordance: v3 rows keep Met_AI2 blank', objs(v6.SS, 'GC_Concordance').filter(x => x.SetId === 'v3').every(x => x.Met_AI2 === '' || x.Met_AI2 === undefined));
  // ---- codebook: every v6 column is described ----
  const CB = objs(v6.SS, 'GC_Codebook');
  const newCols = H_GC_JUDG.slice(H_GC_JUDG.indexOf('NAudits')).map(c => ['GC_Judgments', c]).concat([['GC_Sessions', 'Audit2AgreeN'], ['GC_Sessions', 'Audit2DisagreeN'],
    ['GC_Sessions', 'AuditPattern'], ['GC_Sessions', 'AuditPatternSource']])
    .concat(H_ADJ.slice(H_ADJ.indexOf('Audit2Mark')).map(c => ['GC_Adjudication', c])).concat([['GC_Concordance', 'Met_AI2'], ['GC_Concordance', 'Score_AI2']]);
  const undesc = newCols.filter(([sh, c]) => { const r = CB.find(x => x.Sheet === sh && x.Column === c); return !r || /설명 없음/.test(String(r.Description)); });
  eq('v6 GC_Codebook: all new columns described', undesc.map(x => x.join('.')).join(','), '');
})();

// =====================================================================
// 4-8) Set v5: the two AI audits in counterbalanced display order (backend v7). gc_start balances the audit-order pattern (0/1)
//      first and the block order inside it; a judgment's Audit* / Audit2* columns follow the audit's identity (report audit 1 / 2),
//      AuditOrder records which was shown first; the summary reads the snapshot before any audit / before the second audit by order.
// =====================================================================
(function setV5AuditOrder() {
  const V5 = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v5.json'), 'utf8'));
  const V5C = loadWindow('gc/data/sets/v5/gc_items.js').GC_DATA;
  const IT5 = {};
  Object.values(V5.units).forEach(u => u.items.forEach(m => { IT5[m.id] = m; }));
  const V5P = {};
  V5.parts.forEach(p => { V5P[p.id] = p; });
  ok('set v5: 40 judgments, every one with audit_first 1 or 2 (backend set file)', Object.keys(IT5).length === 40 &&
    Object.values(IT5).every(m => m.audit_first === 1 || m.audit_first === 2));
  const cli = {};
  Object.values(V5C.units).forEach(u => u.items.forEach(it => { cli[it.id] = it; }));
  ok('set v5: site items carry the same audit_first', Object.keys(IT5).every(id => cli[id] && cli[id].audit_first === IT5[id].audit_first));
  const env = makeEnv({ code: CODE_REAL, fetch: true });
  eq('v7: version', env.ctx.GC_BACKEND_VERSION, BACKEND_NOW);
  env.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v5', sets: ['v1', 'v3', 'v4', 'v5'] }) };
  env.cache = {};
  const b5 = (ph, action, extra) => base(ph, action, Object.assign({ data_version: V5.data_version, n_sequences: 4,
    audit_pattern: ph.pat === undefined ? undefined : ph.pat, audit_pattern_source: ph.patSrc }, extra || {}));
  // ---- balanced assignment: 8 physicians per Part → every order × pattern once, patterns alternate ----
  const cellsBy = {};
  ['A', 'B'].forEach(part => {
    const cells = [];
    for (let i = 0; i < 8; i++) {
      const ph = physician('배정' + part + i, part, { set: 'v5' });
      const r = env.post(b5(ph, 'gc_start', { device: DEVICE, audit_patterns: 2 }));
      cells.push([r.seq_index, r.audit_pattern]);
    }
    cellsBy[part] = cells;
    eq('v7 Part ' + part + ': 8 sessions = 4 orders × 2 audit patterns, each once', new Set(cells.map(c => c.join(':'))).size, 8);
    ok('v7 Part ' + part + ': the two patterns alternate in each consecutive pair', [0, 2, 4, 6].every(i => cells[i][1] !== cells[i + 1][1] &&
      [0, 1].includes(cells[i][1])), JSON.stringify(cells));
    ok('v7 Part ' + part + ': the first 4 sessions use 4 different orders', new Set(cells.slice(0, 4).map(c => c[0])).size === 4, JSON.stringify(cells));
  });
  const S0 = objs(env.SS, 'GC_Sessions');
  ok('v7: GC_Sessions.AuditPattern / AuditPatternSource = server assignment', S0.filter(x => /^배정/.test(x.EvaluatorName)).every(x =>
    [0, 1].includes(Number(x.AuditPattern)) && x.AuditPattern !== '' && x.AuditPatternSource === 'server'));
  // a start without audit_patterns (set with one audit) gets no pattern, as before
  const one = physician('감사하나', 'A', { set: 'v3' });
  const r1 = env.post(base(one, 'gc_start', { device: DEVICE }));
  ok('v7: a start without audit_patterns → no audit_pattern in the reply, AuditPattern blank', r1.ok && !('audit_pattern' in r1) &&
    (objs(env.SS, 'GC_Sessions').find(x => x.SessionId === one.sid) || {}).AuditPattern === '', JSON.stringify(r1));
  // the same session asks again → the same order and pattern
  const again = physician('다시', 'A', { set: 'v5' });
  const ra = env.post(b5(again, 'gc_start', { device: DEVICE, audit_patterns: 2 }));
  const rb = env.post(b5(again, 'gc_start', { device: DEVICE, audit_patterns: 2 }));
  eq('v7: repeated gc_start → same order and pattern', [rb.seq_index, rb.audit_pattern].join(':'), [ra.seq_index, ra.audit_pattern].join(':'));
  // a test session: random pattern, the counter is not used
  const tst = physician('테스트', 'A', { set: 'v5', test: true });
  const cBefore = env.props.GC_SEQ_COUNTER_A_v5;
  const rt = env.post(b5(tst, 'gc_start', { device: DEVICE, audit_patterns: 2 }));
  ok('v7: test session gets pattern 0/1 without touching the counter', [0, 1].includes(rt.audit_pattern) && env.props.GC_SEQ_COUNTER_A_v5 === cBefore,
    JSON.stringify([rt, cBefore, env.props.GC_SEQ_COUNTER_A_v5]));
  // a device-assigned session (server not reached): its order and pattern are recorded
  const loc = physician('기기배정', 'B', { set: 'v5', seq: 2, seqSource: 'local', pat: 0, patSrc: 'seq' });
  loc.order = V5P.B.sequences[2].slice();
  const rl = env.post(b5(loc, 'gc_start', { device: DEVICE }));
  const sl = objs(env.SS, 'GC_Sessions').find(x => x.SessionId === loc.sid) || {};
  ok('v7: device-assigned order + pattern recorded (SequenceIndex 2, AuditPattern 0, source seq)', rl.ok && Number(sl.SequenceIndex) === 2 &&
    sl.AuditPattern !== '' && Number(sl.AuditPattern) === 0 && sl.AuditPatternSource === 'seq', JSON.stringify(sl));

  // ---- two physicians on Part A with opposite patterns; each agrees with the audit shown first and disagrees with the second ----
  const orderOf = (m, pat) => ((pat === 1 ? 3 - m.audit_first : m.audit_first) === 1 ? '1-2' : '2-1');
  const P = [physician('순서1', 'A', { set: 'v5' }), physician('순서2', 'A', { set: 'v5' })];
  P.forEach(ph => {
    const st = env.post(b5(ph, 'gc_start', { device: DEVICE, audit_patterns: 2 }));
    ph.seq = st.seq_index; ph.pat = st.audit_pattern; ph.patSrc = 'server'; ph.order = V5P.A.sequences[st.seq_index].slice();
  });
  ok('v7: the next two sessions get opposite patterns', P[0].pat !== P[1].pat, JSON.stringify(P.map(x => x.pat)));
  const ids = ph => ph.order.reduce((a, k) => a.concat(V5.units[k].items.map(m => m.id)), []);
  // the client record (gc/gc.js buildJudgment): audit_* = report audit 1, audit2_* = report audit 2, whatever the screen order
  let special = null;
  const rec = (ph, m, i, o) => {
    o = o || {};
    const ord = o.order || orderOf(m, ph.pat), a1first = ord === '1-2';
    const ans = { a1: a1first, a2: !a1first };           // agree with the audit shown first
    const pv = m.rater_verdict;
    const r = {
      item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: i + 1, patient: m.patient, combo: m.combo,
      question: m.question, element: m.element, audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict,
      audit_corrected: m.audit_corrected, ai_final: m.final, rater_agree: true, rater_verdict_agree: true, rater_reasons: [], rater_reasons_ko: [],
      rater_other: '', audit_agree: ans.a1, audit_kind: '', audit_reasons: ans.a1 ? [] : ['other'], audit_reasons_ko: [], audit_other: ans.a1 ? '' : '두번째',
      agree: pv === m.final, phys_verdict: pv, comment: '', pre_audit_rater_agree: true, pre_audit_phys_verdict: pv, consistency_note: '',
      answered_at: iso(2e5 + i), item_ms: 30000, active_ms: 25000, ttfd_ms: 9000, reveal_ms: a1first ? 15000 : 21000, audit_ttfd_ms: 4000,
      changes: 0, visits: 1, opened: { criterion: true, full_answer: false, basis: false, patient: false, source: false },
      n_audits: 2, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n,
      audit2_mark: m.audit2_mark, audit2_category: m.audit2_category || '', audit2_corrected: m.audit2_corrected, ai_final2: m.final2,
      audit2_agree: ans.a2, audit2_kind: '', audit2_reasons: ans.a2 ? [] : ['other'], audit2_reasons_ko: [], audit2_other: ans.a2 ? '' : '두번째',
      agree2: pv === m.final2, consistency_note2: '', audit_order: ord, audit_pattern: ph.pat,
      pre_audit2_rater_agree: true, pre_audit2_phys_verdict: pv, pre_audit2_audit_agree: a1first ? true : null,
      pre_audit_audit2_agree: a1first ? null : true, reveal2_ms: a1first ? 21000 : 15000, audit2_ttfd_ms: 5000
    };
    // physician 1, first judgment shown 2-1: Q1 disagreed before any audit, switched to agree after audit 2 (shown first);
    // and the answer to audit 2 was "disagree" when audit 1 opened, changed to "agree" afterwards (snapshot logic of [4-7] / [4-11])
    if (o.special) {
      const other = pv === 'met' ? 'deducted' : 'met';
      Object.assign(r, { pre_audit2_rater_agree: false, pre_audit2_phys_verdict: other, pre_audit_rater_agree: true, pre_audit_phys_verdict: pv,
        pre_audit_audit2_agree: false });
    }
    return r;
  };
  P.forEach((ph, pi) => {
    const js = ids(ph).map((id, i) => {
      const m = IT5[id];
      const sp = pi === 0 && !special && orderOf(m, ph.pat) === '2-1';
      if (sp) special = id;
      return rec(ph, m, i, { special: sp });
    });
    js.forEach(j => { const r = env.post(b5(ph, 'gc_judgment', { judgment: j })); if (!r.ok) ok('v7 judgment ' + j.item_id, false, JSON.stringify(r)); });
    const fin = env.post(b5(ph, 'gc_finish', { judgments: js, end_items: endItems(4, 3), session: { started_at: iso(0), finished_at: iso(24e5) } }));
    ok('v7: physician ' + (pi + 1) + ' finished Part A (20 judgments)', fin.ok, JSON.stringify(fin));
  });
  const J = objs(env.SS, 'GC_Judgments');
  const JP = P.map(ph => J.filter(x => x.SessionId === ph.sid));
  eq('v7: 20 rows per physician', JP.map(a => a.length).join('/'), '20/20');
  ok('v7 rows: AuditOrder = set audit_first × session pattern', JP.every((a, pi) => a.every(x => x.AuditOrder === orderOf(IT5[x.ItemId], P[pi].pat))));
  ok('v7 rows: each judgment shown 1-2 to one physician and 2-1 to the other', JP[0].every(x => {
    const y = JP[1].find(z => z.ItemId === x.ItemId); return y && x.AuditOrder !== y.AuditOrder; }));
  const n21 = JP[0].filter(x => x.AuditOrder === '2-1').length;
  eq('v7 rows: within one session the two audits are each shown first 10 times', n21 + '/' + (20 - n21), '10/10');
  ok('v7 rows: Audit* = report audit 1, Audit2* = report audit 2 (marks), answers by identity', JP.every(a => a.every(x => {
    const m = IT5[x.ItemId], a1first = x.AuditOrder === '1-2';
    return x.AuditMark === m.audit_mark && x.Audit2Mark === m.audit2_mark && x.AuditAgree === a1first && x.Audit2Agree === !a1first &&
      x.AuditReasonCodes === (a1first ? '' : 'other') && x.Audit2ReasonCodes === (a1first ? 'other' : '');
  })));
  ok('v7 rows: reveal times by identity (audit shown first = 15 s, second = 21 s)', JP.every(a => a.every(x => {
    const a1first = x.AuditOrder === '1-2';
    return Number(x.AuditRevealSec) === (a1first ? 15 : 21) && Number(x.Audit2RevealSec) === (a1first ? 21 : 15);
  })));
  ok('v7 rows: PreAuditAudit2Agree only on 2-1, PreAudit2AuditAgree only on 1-2', JP.every(a => a.every(x =>
    x.AuditOrder === '2-1' ? (x.PreAuditAudit2Agree !== '' && x.PreAudit2AuditAgree === '') : (x.PreAuditAudit2Agree === '' && x.PreAudit2AuditAgree === true))));
  ok('v7 rows: no ClientMismatch', JP.every(a => a.every(x => x.ClientMismatch === '')), JSON.stringify(JP[0].concat(JP[1]).filter(x => x.ClientMismatch).map(x => x.ClientMismatch)));
  // a site that reports the wrong order → kept as sent, flagged
  const bad = physician('순서오류', 'A', { set: 'v5' });
  const sb = env.post(b5(bad, 'gc_start', { device: DEVICE, audit_patterns: 2 }));
  bad.seq = sb.seq_index; bad.pat = sb.audit_pattern; bad.order = V5P.A.sequences[sb.seq_index].slice();
  const mb = IT5[ids(bad)[0]], wrongOrd = orderOf(mb, bad.pat) === '1-2' ? '2-1' : '1-2';
  env.post(b5(bad, 'gc_judgment', { judgment: rec(bad, mb, 0, { order: wrongOrd }) }));
  const jb = objs(env.SS, 'GC_Judgments').find(x => x.SessionId === bad.sid) || {};
  ok('v7: a site order ≠ set data × pattern → AuditOrder as sent, ClientMismatch notes it', jb.AuditOrder === wrongOrd && /audit_order/.test(jb.ClientMismatch),
    JSON.stringify([jb.AuditOrder, jb.ClientMismatch]));

  // ---- summary ----
  let okSum = true, err = '';
  try { env.ctx.buildGcSummary(false); } catch (e) { okSum = false; err = e.stack; }
  ok('v7: summary builds', okSum, err);
  const S = read(env.SS, 'GC_Summary') || [];
  const at = t => S.findIndex(r => String(r[0]).startsWith(t));
  ok('v7 summary: [4-11] → [4-12] → [4-13]', at('[4-11]') >= 0 && at('[4-12]') > at('[4-11]') && at('[4-13]') > at('[4-12]'), JSON.stringify(['[4-11]', '[4-12]', '[4-13]'].map(at)));
  const blk = (t) => { const i = at(t); const j = S.findIndex((r, k) => k > i && /^\[/.test(String(r[0]))); return S.slice(i, j < 0 ? S.length : j); };
  const B13 = blk('[4-13]');
  const all = J.filter(x => x.SetId === 'v5' && x.ClientMismatch === '' && [P[0].sid, P[1].sid].includes(x.SessionId));
  const counted = all.concat([jb]);   // the mismatch row is counted too (its order is as sent)
  const o12 = counted.filter(x => x.AuditOrder === '1-2'), o21 = counted.filter(x => x.AuditOrder === '2-1');
  const r13 = label => B13.find(r => String(r[0]) === label) || [];
  const a1 = r13('AI 감사 1'), a2 = r13('AI 감사 2'), both = r13('두 감사 합침 (위치만)');
  eq('v7 summary [4-13] AI 감사 1: first n / agree, later n / agree', [a1[1], a1[2], a1[6], a1[7]].map(Number).join('/'),
    [o12.length, o12.filter(x => x.AuditAgree === true).length, o21.length, o21.filter(x => x.AuditAgree === true).length].join('/'));
  eq('v7 summary [4-13] AI 감사 2: first n / agree, later n / agree', [a2[1], a2[2], a2[6], a2[7]].map(Number).join('/'),
    [o21.length, o21.filter(x => x.Audit2Agree === true).length, o12.length, o12.filter(x => x.Audit2Agree === true).length].join('/'));
  eq('v7 summary [4-13] position only: agree with first / second shown', [both[2], both[7]].map(Number).join('/'),
    [counted.filter(x => (x.AuditOrder === '1-2' ? x.AuditAgree : x.Audit2Agree) === true).length,
     counted.filter(x => (x.AuditOrder === '1-2' ? x.Audit2Agree : x.AuditAgree) === true).length].join('/'));
  ok('v7 summary [4-13]: the physicians always agreed with the audit shown first → difference 1', Number(a1[11]) === 1 && Number(a2[11]) === 1, JSON.stringify([a1, a2]));
  // [4-7]: the answer before any audit = PreAudit2* on the 2-1 judgment → counted as "changed after seeing an audit"
  const B7 = blk('[4-7]');
  const allRow7 = B7.find(r => String(r[0]) === '전체') || B7.find(r => r[0] && !/^\[|모델/.test(String(r[0]))) || [];
  ok('v7 summary [4-7]: one judgment changed (Q1 before any audit, from PreAudit2* on a 2-1 judgment)', Number(allRow7[3]) === 1, JSON.stringify(allRow7));
  // [4-11]: before the second-shown audit (audit 1 on that 2-1 judgment): Q1 unchanged, answer to the first-shown audit changed
  const B11 = blk('[4-11]');
  const allRow11 = B11.find(r => String(r[0]) === '전체') || [];
  eq('v7 summary [4-11]: Q1 changed n / first-audit answer changed n', [allRow11[3], allRow11[5]].map(Number).join('/'), '0/1');
  ok('v7: the special judgment was a 2-1 judgment of physician 1', !!special && (JP[0].find(x => x.ItemId === special) || {}).AuditOrder === '2-1');
  // ---- codebook ----
  const CB = objs(env.SS, 'GC_Codebook');
  const need = [['GC_Judgments', 'AuditOrder'], ['GC_Judgments', 'PreAuditAudit2Agree'], ['GC_Sessions', 'AuditPattern'], ['GC_Sessions', 'AuditPatternSource']];
  eq('v7 GC_Codebook: new columns described', need.filter(([sh, c]) => { const r = CB.find(x => x.Sheet === sh && x.Column === c); return !r || /설명 없음/.test(String(r.Description)); }).map(x => x.join('.')).join(','), '');
})();

// =====================================================================
// 4e) Tracks set v6 + backend v8: pilot Parts RC (rater_compare) / AC (audit_compare) → GC_Pilot, main Parts → GC_Judgments,
//     GC_Sessions.Kind, balanced side patterns, GC_PilotSummary (hand-checked numbers), codebook
// =====================================================================
(function setV6Tracks() {
  const V6 = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v6.json'), 'utf8'));
  const V6P = {};
  V6.parts.forEach(p => { V6P[p.id] = p; });
  ok('set v6: tracks set, Part RC = rater_compare (2 raters), Part AC = audit_compare (2 audits)', V6.tracks === true && !!V6P.RC && !!V6P.AC &&
    V6P.RC.kind === 'rater_compare' && V6P.AC.kind === 'audit_compare' && ((V6P.RC.judges || {}).raters || []).length === 2 &&
    ((V6P.AC.judges || {}).audits || []).length === 2);
  if (!V6P.RC || !V6P.AC || !V6P.A) return;
  const RJ = V6P.RC.judges.raters, AJ = V6P.AC.judges.audits;   // judge codes as the set file has them
  const itemsOf = part => V6P[part].sequences[0].reduce((a, k) => a.concat(V6.units[k].items), []);
  const RCI = itemsOf('RC'), ACI = itemsOf('AC'), MAI = itemsOf('A');
  ok('set v6: every RC / AC judgment has left 1|2, both values occur', [RCI, ACI].every(a => a.length > 0 && a.every(m => m.left === 1 || m.left === 2) &&
    a.some(m => m.left === 1) && a.some(m => m.left === 2)));
  const other = v => (v === 'met' ? 'deducted' : 'met');
  const flagged = mk => mk !== 'ok';
  const fixes = (mk, corr, rv) => mk === 'major' && !!corr && corr !== rv;   // ✗ that changes the AI rater's verdict
  const kindOfAudit = (mk, corr, rv) => (mk === 'ok' ? 'ok' : fixes(mk, corr, rv) ? 'major' : 'minor');
  const sideIdx = (m, pat) => (m.left === 2 ? 1 : 0) ^ (pat === 1 ? 1 : 0);   // gc/gc.js idxAt(item, 'A')
  const idAOf = (w, m, pat) => w + (sideIdx(m, pat) + 1);
  const flip = id => id[0] + (id[1] === '1' ? '2' : '1');
  const b6 = (ph, action, extra) => {
    const o = { data_version: V6.data_version, n_sequences: 4 };
    if (ph.kind) o.kind = ph.kind;
    if (ph.pat === 0 || ph.pat === 1) { o.audit_pattern = ph.pat; o.audit_pattern_source = 'server'; }
    if (ph.wave) o.entry = { src: 'qr', site: '', wave: ph.wave, part_preselected: false, in_app: '', referrer_origin: '' };
    return base(ph, action, Object.assign(o, extra || {}));
  };
  const v6env = () => {
    const e = makeEnv({ code: CODE_REAL, fetch: true });
    e.site[INDEX_URL] = { code: 200, text: JSON.stringify({ active: 'v6', sets: ['v1', 'v3', 'v4', 'v5', 'v6'] }) };
    e.cache = {};
    return e;
  };
  // gc_start as the site sends it (pilot Parts: audit_patterns 2 → order + side pattern from the server)
  const start = (e, ph) => {
    const pilot = ph.kind === 'rater_compare' || ph.kind === 'audit_compare';
    const r = e.post(b6(ph, 'gc_start', pilot ? { device: DEVICE, audit_patterns: 2 } : { device: DEVICE }));
    ph.seq = r.seq_index; ph.pat = r.audit_pattern; ph.order = V6P[ph.part].sequences[r.seq_index].slice();
    return r;
  };
  const itemOrder = (ph, m) => ph.order.reduce((a, k) => a.concat(V6.units[k].items.map(x => x.id)), []).indexOf(m.id) + 1;
  // site records (gc/gc.js buildRcJudgment / buildJudgment + prefFields). a = the physician's answers by identity; s = a faulty site
  const rcRec = (ph, m, a, s) => {
    s = s || {};
    const pat = s.pat !== undefined ? s.pat : ph.pat;   // the pattern the site drew the screen with
    const idA = idAOf('r', m, pat), pv = a.pv;
    return {
      item_id: m.id, base_id: m.base_id, kind: s.kind || 'rater_compare', unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1,
      item_order: itemOrder(ph, m), patient: m.patient, combo: m.combo, question: m.question, element: m.element, target_key: m.target_key,
      audit_pattern: s.noPat ? null : ph.pat, r1_verdict: s.r1 || m.r1_verdict, r2_verdict: m.r2_verdict, phys_verdict: pv,
      r1_correct: pv === m.r1_verdict, r2_correct: pv === m.r2_verdict,
      answered_at: a.at || iso(3e5), item_ms: a.ms || ph.ms || 30000, active_ms: ph.active || 20000, ttfd_ms: 8000, changes: 0, visits: a.visits || 1,
      ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false,
      opened: { criterion: true, full_answer: false, basis: false, patient: !!a.patient, source: false, refs: a.refs || 0 },
      left_identity: idA, pref_position: a.pref === 'same' ? 'same' : a.pref === idA ? 'A' : 'B', pref: a.pref,
      pref_reasons: a.reasons || [], pref_reasons_ko: [], pref_other: a.other || '', pref_ttfd_ms: 5000
    };
  };
  const acRec = (ph, m, a, s) => {
    s = s || {};
    const pat = s.pat !== undefined ? s.pat : ph.pat;
    const idA = idAOf('a', m, pat), a1first = idA === 'a1';
    const pv = a.rAgree ? m.rater_verdict : a.pv;
    return {
      item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: itemOrder(ph, m), patient: m.patient, combo: m.combo,
      question: m.question, element: m.element, target_key: m.target_key,
      audit_mark: m.audit_mark, audit_category: m.audit_category || '', rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected,
      ai_final: m.final, rater_agree: !!a.rAgree, rater_verdict_agree: pv === m.rater_verdict,
      rater_reasons: a.rAgree ? [] : (a.rReasons || ['missed']), rater_reasons_ko: [], rater_other: a.rOther || '',
      audit_agree: a.a1 === true, audit_kind: kindOfAudit(m.audit_mark, m.audit_corrected, m.rater_verdict),
      audit_reasons: a.a1 ? [] : (a.a1Reasons || ['other']), audit_reasons_ko: [],
      audit_other: a.a1Other !== undefined ? a.a1Other : (a.a1 ? '' : 'a1 의견 이유'),
      agree: pv === m.final, phys_verdict: pv, comment: '',
      pre_audit_rater_agree: !!a.rAgree, pre_audit_phys_verdict: pv, consistency_note: '',
      answered_at: a.at || iso(3e5), item_ms: a.ms || ph.ms || 40000, active_ms: ph.active || 30000, ttfd_ms: 9000,
      reveal_ms: 15000, audit_ttfd_ms: a1first ? 4000 : 6000, changes: 0, visits: a.visits || 1,
      ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false,
      opened: { criterion: true, full_answer: false, basis: false, patient: !!a.patient, source: true, refs: a.refs || 0 },
      n_audits: 2, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n,
      audit2_mark: m.audit2_mark, audit2_category: m.audit2_category || '', audit2_corrected: m.audit2_corrected, ai_final2: m.final2,
      audit2_agree: a.a2 === true, audit2_kind: kindOfAudit(m.audit2_mark, m.audit2_corrected, m.rater_verdict),
      audit2_reasons: a.a2 ? [] : (a.a2Reasons || ['other']), audit2_reasons_ko: [],
      audit2_other: a.a2Other !== undefined ? a.a2Other : (a.a2 ? '' : 'a2 의견 이유'),
      agree2: pv === m.final2, consistency_note2: '', audit_order: a1first ? '1-2' : '2-1', audit_pattern: ph.pat,
      pre_audit2_rater_agree: !!a.rAgree, pre_audit2_phys_verdict: pv, pre_audit2_audit_agree: null, pre_audit_audit2_agree: null,
      reveal2_ms: 15000, audit2_ttfd_ms: a1first ? 6000 : 4000,
      kind: 'audit_compare', base_id: m.base_id, left_identity: idA,
      pref_position: a.pref === 'same' ? 'same' : a.pref === idA ? 'A' : 'B', pref: a.pref,
      pref_reasons: a.reasons || [], pref_reasons_ko: [], pref_other: a.other || '', pref_ttfd_ms: 7000
    };
  };
  const mainRec = (ph, m, pv, at) => {
    const agreeR = pv === m.rater_verdict;
    return {
      item_id: m.id, unit: m.unit, unit_order: ph.order.indexOf(m.unit) + 1, item_order: itemOrder(ph, m), patient: m.patient, combo: m.combo,
      question: m.question, element: m.element, target_key: m.target_key, audit_mark: m.audit_mark, audit_category: m.audit_category || '',
      rater_verdict: m.rater_verdict, audit_corrected: m.audit_corrected, ai_final: m.final,
      rater_agree: agreeR, rater_verdict_agree: agreeR, rater_reasons: agreeR ? [] : ['missed'], rater_reasons_ko: [], rater_other: '',
      audit_agree: true, audit_kind: kindOfAudit(m.audit_mark, m.audit_corrected, m.rater_verdict), audit_reasons: [], audit_reasons_ko: [],
      audit_other: '', agree: pv === m.final, phys_verdict: pv, comment: '', pre_audit_rater_agree: agreeR, pre_audit_phys_verdict: pv,
      consistency_note: '', answered_at: at, item_ms: 30000, active_ms: 25000, ttfd_ms: 9000, reveal_ms: 12000, audit_ttfd_ms: 3000,
      changes: 0, visits: 1, ui_lang: 'ko', ui_langs: ['ko'], ui_lang_mixed: false,
      opened: { criterion: true, full_answer: false, basis: false, patient: false, source: false, refs: 0 },
      n_audits: 1, stratum: m.stratum, stratum_N: m.stratum_N, stratum_n: m.stratum_n, kind: 'main', base_id: m.base_id
    };
  };
  const sameVals = (got, want) => want.every((w, i) => (typeof w === 'number' ? typeof got[i] === 'number' && Math.abs(got[i] - w) < 1e-9 : got[i] === w));
  const rowEq = (name, got, want) => ok(name, !!got && got.length >= want.length && sameVals(got, want),
    'expected ' + JSON.stringify(want) + ', got ' + JSON.stringify((got || []).slice(0, want.length)));
  const W = (x, n) => wilson(x, n).map(r3);

  // ---- 1) constants: reasons = site config, exact sign test ----
  const env = v6env();
  const C = env.ctx;
  eq('v8: version', C.GC_BACKEND_VERSION, BACKEND_NOW);
  eq('v8: GC_PREF_REASONS kinds = gc-config PREF_REASONS', Object.keys(C.GC_PREF_REASONS).sort().join(','), Object.keys(GC_CONFIG.PREF_REASONS).sort().join(','));
  Object.keys(GC_CONFIG.PREF_REASONS).forEach(k => eq('v8: GC_PREF_REASONS.' + k + ' = gc-config (id, Korean label, order)',
    JSON.stringify(C.GC_PREF_REASONS[k]), JSON.stringify(GC_CONFIG.PREF_REASONS[k].map(r => [r.id, r.label]))));
  [[5, 0, 0.0625], [8, 2, 0.109375], [2, 8, 0.109375], [3, 3, 1], [10, 0, 0.001953125], [1, 0, 1], [6, 1, 0.125], [4, 1, 0.375],
    [6, 2, 0.2890625], [7, 1, 0.0703125], [4, 2, 0.6875], [3, 1, 0.625]].forEach(([a, b, p]) => eq('v8: gcp_signP_(' + a + ', ' + b + ') (exact, two-sided)', C.gcp_signP_(a, b), p));
  ok('v8: gcp_signP_(0, 0) = NaN (no pairs → blank)', isNaN(C.gcp_signP_(0, 0)));

  // ---- 2) gc_start: Parts RC / AC send audit_patterns 2 → order × side pattern balanced per Part; Kind on every session ----
  {
    const e = v6env();
    ['RC', 'AC'].forEach(part => {
      const cells = [];
      for (let i = 0; i < 8; i++) {
        const r = start(e, physician('배정' + part + i, part, { set: 'v6', kind: V6P[part].kind }));
        cells.push([r.seq_index, r.audit_pattern]);
      }
      eq('v8 Part ' + part + ': 8 sessions = 4 orders × 2 side patterns, each once', new Set(cells.map(c => c.join(':'))).size, 8);
      ok('v8 Part ' + part + ': the two side patterns alternate in each consecutive pair', [0, 2, 4, 6].every(i => cells[i][1] !== cells[i + 1][1] &&
        [0, 1].includes(cells[i][1])), JSON.stringify(cells));
      eq('v8 Part ' + part + ': its own counter GC_SEQ_COUNTER_' + part + '_v6', e.props['GC_SEQ_COUNTER_' + part + '_v6'], '8');
    });
    const S0 = objs(e.SS, 'GC_Sessions');
    ok('v8 gc_start: Kind = Part kind, AuditPattern from the server, ItemsTotal = the Part\'s judgments (prefixed unit keys: RC ' + RCI.length +
      ', AC ' + ACI.length + ')', S0.length === 16 && S0.every(x => {
      const rc = x.Part === 'RC';
      return x.Kind === (rc ? 'rater_compare' : 'audit_compare') && x.AuditPattern !== '' && [0, 1].includes(Number(x.AuditPattern)) &&
        x.AuditPatternSource === 'server' && Number(x.ItemsTotal) === (rc ? RCI.length : ACI.length) && x.SetId === 'v6';
    }), JSON.stringify(S0.map(x => [x.Part, x.Kind, x.AuditPattern, x.ItemsTotal])));
    const mainPh = physician('본평가배정', 'A', { set: 'v6', kind: 'main' });
    const rm = start(e, mainPh);
    const v5ph = physician('세트5', 'A', { set: 'v5' });
    e.post(base(v5ph, 'gc_start', { device: DEVICE, n_sequences: 4, data_version: JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v5.json'), 'utf8')).data_version }));
    const S1 = objs(e.SS, 'GC_Sessions');
    const sm = S1.find(x => x.SessionId === mainPh.sid) || {}, s5 = S1.find(x => x.SessionId === v5ph.sid) || {};
    ok('v8 gc_start: main Part of the tracks set → Kind main, no side pattern; set v5 (no tracks) → Kind blank',
      rm.ok && !('audit_pattern' in rm) && sm.Kind === 'main' && sm.AuditPattern === '' && Number(sm.ItemsTotal) === MAI.length && s5.Kind === '',
      JSON.stringify([rm, sm.Kind, sm.AuditPattern, sm.ItemsTotal, s5.Kind]));
  }

  // ---- 3) the study: RC physicians on opposite side patterns (one of them Wave=pilot), AC likewise, a main Part A physician, a test RC session ----
  const pick = (arr, f, what) => { const m = arr.find(f); ok('set v6 has ' + what, !!m); return m; };
  const d1 = pick(RCI, m => m.r1_verdict !== m.r2_verdict && m.left === 1 && !flagged(m.r1_audit_mark) && flagged(m.r2_audit_mark),
    'an RC judgment: verdicts differ, left 1, hidden audit ✓ on r1 and △/✗ on r2');
  const d2 = pick(RCI, m => m.r1_verdict !== m.r2_verdict && m.left === 2 && flagged(m.r1_audit_mark) && !flagged(m.r2_audit_mark),
    'an RC judgment: verdicts differ, left 2, △/✗ on r1, ✓ on r2');
  const s1 = pick(RCI, m => m.r1_verdict === m.r2_verdict && m.left === 1 && !flagged(m.r1_audit_mark) && !flagged(m.r2_audit_mark),
    'an RC judgment: same verdict, left 1, ✓ on both');
  const s2 = pick(RCI, m => m.r1_verdict === m.r2_verdict && m.left === 2 && flagged(m.r1_audit_mark) && !flagged(m.r2_audit_mark),
    'an RC judgment: same verdict, left 2, △/✗ on r1, ✓ on r2');
  const e1 = pick(ACI, m => m.left === 1 && fixes(m.audit_mark, m.audit_corrected, m.rater_verdict) && m.audit2_mark === 'ok',
    'an AC judgment: left 1, audit a1 ✗ corrects, a2 ✓');
  const e2 = pick(ACI, m => m.left === 2 && m.audit_mark === 'ok' && fixes(m.audit2_mark, m.audit2_corrected, m.rater_verdict),
    'an AC judgment: left 2, a1 ✓, a2 ✗ corrects');
  const e3 = pick(ACI, m => m.left === 1 && m.audit_mark === 'ok' && flagged(m.audit2_mark) && !fixes(m.audit2_mark, m.audit2_corrected, m.rater_verdict),
    'an AC judgment: left 1, a1 ✓, a2 △ (verdict kept)');
  const e4 = pick(ACI, m => m.left === 2 && flagged(m.audit_mark) && !fixes(m.audit_mark, m.audit_corrected, m.rater_verdict) && m.audit2_mark === 'ok',
    'an AC judgment: left 2, a1 △ (verdict kept), a2 ✓');
  const x1 = MAI[0], x2 = MAI.find(m => m.unit === x1.unit && m.id !== x1.id);
  if (![d1, d2, s1, s2, e1, e2, e3, e4, x1, x2].every(Boolean)) return;
  ok('set v6: AC finals = the audit\'s correction, else the AI rater verdict', [e1, e2, e3, e4].every(m =>
    m.final === (m.audit_corrected || m.rater_verdict) && m.final2 === (m.audit2_corrected || m.rater_verdict)));

  const rA = physician('비교채점가', 'RC', { set: 'v6', kind: 'rater_compare', ms: 30000, active: 20000 });
  const rB = physician('비교채점나', 'RC', { set: 'v6', kind: 'rater_compare', ms: 50000, active: 40000, wave: 'pilot' });
  const aA = physician('비교감사가', 'AC', { set: 'v6', kind: 'audit_compare', ms: 40000, active: 30000 });
  const aB = physician('비교감사나', 'AC', { set: 'v6', kind: 'audit_compare', ms: 60000, active: 50000 });
  [rA, rB, aA, aB].forEach(ph => start(env, ph));
  ok('v8: the two RC sessions and the two AC sessions got opposite side patterns', [rA.pat, rB.pat].sort().join() === '0,1' &&
    [aA.pat, aB.pat].sort().join() === '0,1', JSON.stringify([rA.pat, rB.pat, aA.pat, aB.pat]));
  const R0 = rA.pat === 0 ? rA : rB, R1 = R0 === rA ? rB : rA, A0 = aA.pat === 0 ? aA : aB, A1 = A0 === aA ? aB : aA;
  const rcPlan = [
    [R0, d1, { pv: d1.r1_verdict, pref: 'r1', reasons: ['verdict', 'reason'] }],
    [R0, d2, { pv: d2.r1_verdict, pref: 'r1', reasons: ['verdict'] }],
    [R0, s1, { pv: s1.r1_verdict, pref: 'same', reasons: ['both_good'] }],
    [R0, s2, { pv: other(s2.r1_verdict), pref: 'r2', reasons: ['other'], other: '둘 다 틀렸지만 덜 틀림' }],
    [R1, d1, { pv: d1.r2_verdict, pref: 'r2', reasons: ['verdict', 'refs'] }],
    [R1, d2, { pv: d2.r1_verdict, pref: 'r1', reasons: ['quotes'] }],
    [R1, s1, { pv: s1.r1_verdict, pref: 'same', reasons: ['both_good'] }],
    [R1, s2, { pv: s2.r1_verdict, pref: 'same', reasons: ['minor_diff'] }]
  ].map(([ph, m, a], i) => [ph, m, Object.assign({ at: iso(3e5 + i * 1000) }, a)]);
  const acPlan = [
    [A0, e1, { rAgree: false, pv: e1.audit_corrected, rReasons: ['missed'], a1: true, a2: false, a2Reasons: ['missed_verdict'], a2Other: '',
      pref: 'a1', reasons: ['caught', 'correction'] }],
    [A0, e2, { rAgree: true, a1: true, a2: false, a2Reasons: ['wrong_correction'], a2Other: '', pref: 'a1', reasons: ['no_false'] }],
    [A0, e3, { rAgree: true, a1: true, a2: true, pref: 'same', reasons: ['both_good'] }],
    [A0, e4, { rAgree: true, a1: false, a1Reasons: ['no_problem'], a1Other: '', a2: true, pref: 'a2', reasons: ['no_false'] }],
    [A1, e1, { rAgree: false, pv: e1.audit_corrected, rReasons: ['missed'], a1: true, a2: false, a2Reasons: ['missed_verdict'], a2Other: '',
      pref: 'a1', reasons: ['caught'] }],
    [A1, e2, { rAgree: false, pv: e2.audit2_corrected, rReasons: ['credited'], a1: false, a1Reasons: ['missed_verdict'], a1Other: '', a2: true,
      pref: 'a2', reasons: ['caught', 'correction'] }],
    [A1, e3, { rAgree: true, a1: true, a2: false, a2Reasons: ['no_problem'], a2Other: '', pref: 'a1', reasons: ['explanation'] }],
    [A1, e4, { rAgree: true, a1: true, a2: true, pref: 'same', reasons: ['minor_diff'] }]
  ].map(([ph, m, a], i) => [ph, m, Object.assign({ at: iso(4e5 + i * 1000) }, a)]);
  const rcRecs = rcPlan.map(([ph, m, a]) => [ph, rcRec(ph, m, a)]), acRecs = acPlan.map(([ph, m, a]) => [ph, acRec(ph, m, a)]);
  rcRecs.concat(acRecs).forEach(([ph, j]) => {
    const r = env.post(b6(ph, 'gc_judgment', { judgment: j }));
    if (!r.ok) ok('v8 judgment ' + j.item_id, false, JSON.stringify(r));
  });
  // R0 and A0 submit (gc_finish re-sends the same judgments); R1 and A1 stay in progress
  [[R0, rcRecs], [A0, acRecs]].forEach(([ph, recs]) => {
    const r = env.post(b6(ph, 'gc_finish', { judgments: recs.filter(x => x[0] === ph).map(x => x[1]), end_items: {},
      session: { started_at: iso(0), finished_at: iso(9e5) } }));
    ok('v8: ' + ph.part + ' physician (pattern 0) finished', r.ok, JSON.stringify(r));
  });
  const rT = physician('시험', 'RC', { set: 'v6', kind: 'rater_compare', test: true });
  start(env, rT);
  env.post(b6(rT, 'gc_judgment', { judgment: rcRec(rT, d1, { pv: d1.r1_verdict, pref: 'r1', reasons: ['reason'] }) }));
  const mP = physician('본평가', 'A', { set: 'v6', kind: 'main' });
  start(env, mP);
  [[x1, x1.rater_verdict], [x2, other(x2.rater_verdict)]].forEach(([m, pv], i) => {
    const r = env.post(b6(mP, 'gc_judgment', { judgment: mainRec(mP, m, pv, iso(5e5 + i * 1000)) }));
    if (!r.ok) ok('v8 main judgment ' + m.id, false, JSON.stringify(r));
  });

  const P = objs(env.SS, 'GC_Pilot'), J = objs(env.SS, 'GC_Judgments'), S = objs(env.SS, 'GC_Sessions');
  const prow = (ph, m) => P.find(x => x.SessionId === ph.sid && x.ItemId === m.id) || {};
  eq('v8 routing: GC_Pilot = 8 RC + 8 AC + 1 test row (one row per session × judgment)', P.length, 17);
  eq('v8 routing: GC_Judgments = only the main physician\'s 2 judgments (no RC/AC item)', J.map(x => x.ItemId).sort().join(' '), [x1.id, x2.id].sort().join(' '));
  ok('v8 routing: v6 main rows as before (stratum, weight, no ClientMismatch)', J.every(x => {
    const m = x.ItemId === x1.id ? x1 : x2;
    return x.Stratum === m.stratum && Number(x.SampleWeight) === r4(m.stratum_N / m.stratum_n) && x.ClientMismatch === '' && x.SetId === 'v6';
  }), JSON.stringify(J.map(x => [x.ItemId, x.Stratum, x.SampleWeight, x.ClientMismatch])));
  eq('v8 GC_Pilot header = contract', JSON.stringify(read(env.SS, 'GC_Pilot')[0]), JSON.stringify(H_GC_PILOT));
  const rcBad = rcPlan.filter(([ph, m, a]) => {
    const x = prow(ph, m), idA = idAOf('r', m, ph.pat), jd = id => RJ[Number(id[1]) - 1];
    return !(x.Kind === 'rater_compare' && x.Part === 'RC' && x.SidePattern !== '' && Number(x.SidePattern) === ph.pat &&
      x.IdentityA === idA && x.IdentityB === flip(idA) && x.JudgeA === jd(idA) && x.JudgeB === jd(flip(idA)) && x.PhysVerdict === a.pv &&
      x.R1Verdict === m.r1_verdict && x.R2Verdict === m.r2_verdict && x.R1Correct === (a.pv === m.r1_verdict) && x.R2Correct === (a.pv === m.r2_verdict) &&
      x.R1AuditMark === m.r1_audit_mark && x.R2AuditMark === m.r2_audit_mark && x.Pref === a.pref &&
      x.PrefPosition === (a.pref === 'same' ? 'same' : a.pref === idA ? 'A' : 'B') && x.PrefJudge === (a.pref === 'same' ? '' : jd(a.pref)) &&
      x.PrefReasonCodes === a.reasons.join(';') && x.PrefOther === (a.other || '') && x.UnitKey === m.unit && x.PatientId === m.patient &&
      x.Model === m.model && x.BaseItemId === m.base_id && x.TargetKey === m.target_key && x.Cell === m.cell && x.Tier === m.tier &&
      x.Stratum === m.stratum && Number(x.SampleWeight) === r4(m.stratum_N / m.stratum_n) && x.RaterVerdict === '' && x.A1Mark === '' &&
      x.AuditOrder === '' && x.RaterCorrect === '' && x.SetId === 'v6' && x.BackendVersion === BACKEND_NOW && x.ClientMismatch === '');
  });
  eq('v8 RC rows: identities = left XOR session pattern (server), judges from parts[].judges.raters, Pref = PrefPosition → identity, ' +
    'R1/R2Correct by the server', rcBad.map(([ph, m]) => JSON.stringify(prow(ph, m))).join(' | '), '');
  eq('v8 RC rows: PrefReasons in Korean (rater_compare / same lists)', [prow(R0, d1).PrefReasons, prow(R0, s1).PrefReasons, prow(R0, s2).PrefReasons].join(' / '),
    '판정이 맞음; 판정 사유가 더 정확함 / 둘 다 적절함 / 기타');
  const acBad = acPlan.filter(([ph, m, a]) => {
    const x = prow(ph, m), idA = idAOf('a', m, ph.pat), jd = id => AJ[Number(id[1]) - 1], pv = a.rAgree ? m.rater_verdict : a.pv;
    return !(x.Kind === 'audit_compare' && x.Part === 'AC' && Number(x.SidePattern) === ph.pat && x.IdentityA === idA && x.IdentityB === flip(idA) &&
      x.JudgeA === jd(idA) && x.JudgeB === jd(flip(idA)) && x.AuditOrder === (idA === 'a1' ? '1-2' : '2-1') && x.PhysVerdict === pv &&
      x.RaterVerdict === m.rater_verdict && x.RaterAgree === !!a.rAgree && x.RaterCorrect === (pv === m.rater_verdict) &&
      x.RaterReasonCodes === (a.rAgree ? '' : a.rReasons.join(';')) && x.A1Mark === m.audit_mark && x.A2Mark === m.audit2_mark &&
      x.A1Corrected === (m.audit_corrected || '') && x.A2Corrected === (m.audit2_corrected || '') && x.A1Final === m.final && x.A2Final === m.final2 &&
      x.A1Kind === kindOfAudit(m.audit_mark, m.audit_corrected, m.rater_verdict) && x.A2Kind === kindOfAudit(m.audit2_mark, m.audit2_corrected, m.rater_verdict) &&
      x.A1Agree === a.a1 && x.A2Agree === a.a2 && x.A1FinalMatch === (pv === m.final) && x.A2FinalMatch === (pv === m.final2) &&
      x.A1ReasonCodes === (a.a1 ? '' : a.a1Reasons.join(';')) && x.A2ReasonCodes === (a.a2 ? '' : a.a2Reasons.join(';')) &&
      x.Pref === a.pref && x.PrefPosition === (a.pref === 'same' ? 'same' : a.pref === idA ? 'A' : 'B') &&
      x.PrefJudge === (a.pref === 'same' ? '' : jd(a.pref)) && x.PrefReasonCodes === a.reasons.join(';') &&
      Number(x.A1TTFDSec) === (idA === 'a1' ? 4 : 6) && Number(x.A2TTFDSec) === (idA === 'a1' ? 6 : 4) && Number(x.AuditRevealSec) === 15 &&
      x.OpenedSource === true && x.R1Verdict === '' && x.R1Correct === '' && x.ClientMismatch === '');
  });
  eq('v8 AC rows: identities by the server, AuditOrder from IdentityA, A1* = report audit 1 / A2* = audit 2 (answers by identity), FinalMatch, ' +
    'RaterCorrect', acBad.map(([ph, m]) => JSON.stringify(prow(ph, m))).join(' | '), '');
  const combos = new Set(rcPlan.concat(acPlan).map(([ph, m]) => m.left + ':' + ph.pat));
  eq('v8: the study covers both left values × both side patterns', combos.size, 4);
  const srow = ph => S.find(x => x.SessionId === ph.sid) || {};
  ok('v8 GC_Sessions RC: Kind rater_compare, ItemsDone 4 (from GC_Pilot), agreement counts blank, R0 completed / R1 in progress',
    [R0, R1].every(ph => { const x = srow(ph); return x.Kind === 'rater_compare' && Number(x.ItemsDone) === 4 && x.AgreeN === '' && x.DisagreeN === '' &&
      x.RaterAgreeN === '' && x.AuditAgreeN === '' && x.Audit2AgreeN === '' && Number(x.ItemsTotal) === RCI.length; }) &&
    srow(R0).Status === 'completed' && srow(R1).Status === 'in_progress', JSON.stringify([R0, R1].map(srow)));
  const cnt = ph => { const x = srow(ph); return ['ItemsDone', 'RaterAgreeN', 'RaterDisagreeN', 'AuditAgreeN', 'AuditDisagreeN', 'Audit2AgreeN', 'Audit2DisagreeN']
    .map(k => x[k]).join('/'); };
  eq('v8 GC_Sessions AC (pattern 0): ItemsDone / Q1 agree / disagree / a1 agree / disagree / a2 agree / disagree', cnt(A0), '4/3/1/3/1/2/2');
  eq('v8 GC_Sessions AC (pattern 1): same counts by identity', cnt(A1), '4/2/2/3/1/2/2');
  ok('v8 GC_Sessions AC: Kind audit_compare, AgreeN blank, A0 completed', [A0, A1].every(ph => srow(ph).Kind === 'audit_compare' && srow(ph).AgreeN === '') &&
    srow(A0).Status === 'completed');
  ok('v8 GC_Sessions main: Kind main, ItemsDone 2 (GC_Judgments)', srow(mP).Kind === 'main' && Number(srow(mP).ItemsDone) === 2, JSON.stringify(srow(mP)));
  ok('v8 GC_Sessions: Wave=pilot recorded for one RC session', srow(rB).Wave === 'pilot' && srow(rA).Wave === 'main');

  // ---- 4) summaries ----
  let okSum = true, err = '', res = null;
  try { res = C.buildGcSummary(false); } catch (e) { okSum = false; err = e.stack; }
  ok('v8: buildGcSummary builds GC_Summary + GC_PilotSummary', okSum && !!env.SS.getSheetByName('GC_PilotSummary'), err);
  eq('v8: buildGcSummary result pilotJudgments = 16 (test row excluded)', res && res.pilotJudgments, 16);
  const ADJ = objs(env.SS, 'GC_Adjudication'), CONC = objs(env.SS, 'GC_Concordance'), GS = read(env.SS, 'GC_Summary') || [];
  ok('v8: no RC/AC judgment in GC_Adjudication / GC_Concordance', ADJ.length > 0 && CONC.length > 0 && ADJ.every(x => !/^(RC|AC)\//.test(String(x.ItemId)) &&
    !/^(RC|AC)\//.test(String(x.UnitKey))) && CONC.every(x => !/^(RC|AC)\//.test(String(x.TargetKey))));
  ok('v8 GC_Summary: no pilot Part in any table', !GS.some(r => r.some(c => /Part (RC|AC)\b|^(RC|AC)\//.test(String(c)))));
  eq('v8 GC_Summary [0]: pilot Part sessions counted apart (2 RC + 2 AC, test excluded)',
    (GS.find(r => /^사전 검증 Part 세션 수/.test(String(r[0]))) || [])[1], 4);
  const s0 = section(GS, 0);
  eq('v8 GC_Summary [0]: physicians / judgments counted = the main physician and his 2 judgments',
    [(s0.find(r => /^참여 전문의 수/.test(String(r[0]))) || [])[1], (s0.find(r => /^집계한 전문의 판정 수/.test(String(r[0]))) || [])[1]].join('/'), '1/2');
  const g12 = (() => { const i = GS.findIndex(r => String(r[0]).startsWith('[4-12]')); return i < 0 ? [] : GS.slice(i, i + 6); })();
  const w1 = x1.stratum_N / x1.stratum_n, w2 = x2.stratum_N / x2.stratum_n;
  const fin = (m, pv) => (pv === m.final ? 1 : 0);
  rowEq('v8 GC_Summary [4-12] for a one-audit stratified set (main Part A of v6): weights N/n, rater / audit-1 match, Q1 / audit agree',
    g12.find(r => String(r[0]) === String(x1.model)), [String(x1.model), 2, Math.round((w1 + w2) * 100) / 100, r3(w1 / (w1 + w2)),
      r3((w1 * fin(x1, x1.rater_verdict) + w2 * fin(x2, other(x2.rater_verdict))) / (w1 + w2)), '', r3(w1 / (w1 + w2)), 1, '']);

  const PS = read(env.SS, 'GC_PilotSummary') || [];
  if (DUMP) {
    fs.mkdirSync(DUMP, { recursive: true });
    ['GC_PilotSummary', 'GC_Pilot'].forEach(n => fs.writeFileSync(path.join(DUMP, 'v8_' + n + '.tsv'),
      read(env.SS, n).map(r => r.map(v => (v instanceof Date ? v.toISOString() : String(v))).join('\t').replace(/\t+$/, '')).join('\n') + '\n'));
    console.log('dumped set v6 GC_PilotSummary / GC_Pilot as TSV to ' + DUMP);
  }
  const blk = t => {
    const i = PS.findIndex(r => String(r[0]).startsWith(t + ' '));
    if (i < 0) return [];
    const j = PS.findIndex((r, k) => k > i && /^\[P-\d+\]/.test(String(r[0])));
    return PS.slice(i, j < 0 ? PS.length : j);
  };
  const find = (B, label) => B.find(r => String(r[0]) === label);
  ok('v8 GC_PilotSummary: tables [P-0] … [P-13] in order', Array.from({ length: 14 }, (_, i) => PS.findIndex(r => String(r[0]).startsWith('[P-' + i + '] ')))
    .every((x, i, a) => x >= 0 && (i === 0 || x > a[i - 1])), JSON.stringify(PS.filter(r => /^\[P-/.test(String(r[0]))).map(r => String(r[0]).slice(0, 8))));
  const B0 = blk('[P-0]'), B1 = blk('[P-1]');
  const rcLabel = 'AI Rater 비교 (RC) · 세트 v6 · Part RC', acLabel = 'AI Audit 비교 (AC) · 세트 v6 · Part AC';
  eq('v8 [P-0]: RC block counted judgments', (find(B0, rcLabel) || [])[1], 8);
  eq('v8 [P-0]: AC block counted judgments', (find(B0, acLabel) || [])[1], 8);
  const jrows = B0.filter(r => String(r[0]) === '  심사자 (code)').map(r => r[1]);
  eq('v8 [P-0]: judge codes from the set file (RC: r1, r2, hidden audit; AC: rater, a1, a2)', jrows.join(' | '),
    'r1 = ' + RJ[0] + ' · r2 = ' + RJ[1] + ' · 각 AI 채점의 감사 = ' + V6P.RC.judges.audit + ' | AI 채점 = ' + V6P.AC.judges.rater + ' · a1 = ' + AJ[0] + ' · a2 = ' + AJ[1]);
  eq('v8 [P-0]: GC_Pilot rows / excluded test rows / no verdict / mismatch / Wave=pilot sessions', [
    (B0.find(r => /^GC_Pilot 행/.test(String(r[0]))) || [])[1], (find(B0, '제외한 테스트 행') || [])[1],
    (find(B0, '전문의 판정이 없는 행 (집계 제외)') || [])[1], (B0.find(r => /^사이트 값이 서버와 어긋난 행/.test(String(r[0]))) || [])[1],
    (find(B0, '파일럿 차수(Wave=pilot) 세션 (포함)') || [])[1]].join('/'), '16/1/0/0/1');
  ok('v8 [P-0]: rules mention the server mapping and the self-enhancement note without inferring model families',
    B0.some(r => /서버가 계산/.test(String(r[0]))) && B0.some(r => /자기 선호\(self-enhancement\)/.test(String(r[0])) && /추론하지 않습니다/.test(String(r[0]))));
  rowEq('v8 [P-1] RC: sessions, started / in progress / completed, sessions with rows, physicians, judgments, median ItemSec / ActiveSec',
    find(B1, rcLabel), [rcLabel, 2, 0, 1, 1, 2, 2, 8, 40, 30]);
  rowEq('v8 [P-1] AC: same', find(B1, acLabel), [acLabel, 2, 0, 1, 1, 2, 2, 8, 50, 40]);

  // RC: R0 (pattern 0) and R1 (pattern 1) on d1 / d2 (verdicts differ) and s1 / s2 (same verdict) — numbers worked out by hand
  const rn1 = 'r1 (' + RJ[0] + ')', rn2 = 'r2 (' + RJ[1] + ')';
  const pair = (label, n, c1, c2, o1, o2, p) => [label, n, c1, r3(c1 / n)].concat(W(c1, n)).concat([c2, r3(c2 / n)]).concat(W(c2, n)).concat([o1, o2, p]);
  const prefR = (label, n, c1, cs, c2, p) => [label, n, c1, r3(c1 / n), cs, r3(cs / n), c2, r3(c2 / n), p];
  const B2 = blk('[P-2]'), B3 = blk('[P-3]'), B4 = blk('[P-4]'), B5 = blk('[P-5]'), B6 = blk('[P-6]');
  rowEq('v8 [P-2] RC accuracy, all: r1 6/8, r2 4/8, discordant 3 vs 1, McNemar exact p 0.625', find(B2, '전체'), pair('전체', 8, 6, 4, 3, 1, 0.625));
  rowEq('v8 [P-2] verdicts differ: r1 3/4, r2 1/4', find(B2, '두 판정이 다름'), pair('두 판정이 다름', 4, 3, 1, 3, 1, 0.625));
  rowEq('v8 [P-2] same verdict: 3/4 each, no discordant pair → p blank', find(B2, '두 판정이 같음'), pair('두 판정이 같음', 4, 3, 3, 0, 0, ''));
  const cellsRC = [d1, d2, s1, s2].reduce((o, m) => { o[m.cell] = (o[m.cell] || 0) + 2; return o; }, {});
  ok('v8 [P-2]: one row per selection cell (n = 2 physicians × its judgments)', Object.keys(cellsRC).every(c => (find(B2, 'Cell ' + c) || [])[1] === cellsRC[c]),
    JSON.stringify(cellsRC));
  rowEq('v8 [P-3] RC preference, all: r1 3, similar 3, r2 2, sign test p 1', find(B3, '전체'), prefR('전체', 8, 3, 3, 2, 1));
  rowEq('v8 [P-3] verdicts differ: r1 3, r2 1', find(B3, '두 판정이 다름'), prefR('두 판정이 다름', 4, 3, 0, 1, 0.625));
  rowEq('v8 [P-3] same verdict: similar 3, r2 1', find(B3, '두 판정이 같음'), prefR('두 판정이 같음', 4, 0, 3, 1, 1));
  rowEq('v8 [P-3] differ, only r1 right: all 3 preferred r1 (p 0.25)', find(B3, '다름 · ' + rn1 + ' 만 정답'), prefR('다름 · ' + rn1 + ' 만 정답', 3, 3, 0, 0, 0.25));
  rowEq('v8 [P-3] differ, only r2 right: preferred r2', find(B3, '다름 · ' + rn2 + ' 만 정답'), prefR('다름 · ' + rn2 + ' 만 정답', 1, 0, 0, 1, 1));
  ok('v8 [P-3]: empty group (both wrong) left out', !find(B3, '다름 · 둘 다 오답'));
  rowEq('v8 [P-4] RC side, all: A 4, similar 3, B 1, p 0.375', find(B4, '전체'), prefR('전체', 8, 4, 3, 1, 0.375));
  rowEq('v8 [P-4] r1 shown at A', find(B4, 'A = ' + rn1), prefR('A = ' + rn1, 4, 2, 2, 0, 0.5));
  rowEq('v8 [P-4] r2 shown at A', find(B4, 'A = ' + rn2), prefR('A = ' + rn2, 4, 2, 1, 1, 1));
  rowEq('v8 [P-4] session pattern 0', find(B4, '세션 패턴 0'), prefR('세션 패턴 0', 4, 2, 1, 1, 1));
  rowEq('v8 [P-4] session pattern 1', find(B4, '세션 패턴 1'), prefR('세션 패턴 1', 4, 2, 2, 0, 0.5));
  const rsn = (B, who, code) => B.find(r => String(r[0]) === who && String(r[3]) === code);
  [[rn1, 'verdict', 3, '판정이 맞음', 2], [rn1, 'reason', 3, '판정 사유가 더 정확함', 1], [rn1, 'quotes', 3, '답변 인용이 더 정확함', 1], [rn1, 'refs', 3, '근거(Reference)가 더 적절함', 0],
    [rn2, 'verdict', 2, '판정이 맞음', 1], [rn2, 'refs', 2, '근거(Reference)가 더 적절함', 1], [rn2, 'other', 2, '기타', 1], [rn2, 'reason', 2, '판정 사유가 더 정확함', 0],
    ['비슷함', 'both_good', 3, '둘 다 적절함', 2], ['비슷함', 'minor_diff', 3, '차이가 사소함', 1], ['비슷함', 'both_flawed', 3, '둘 다 비슷한 문제가 있음', 0]]
    .forEach(([who, code, n, label, c]) => rowEq('v8 [P-5] RC reason ' + who + ' · ' + code, rsn(B5, who, code), [who, n, label, code, c, r3(c / n)]));
  rowEq('v8 [P-6] hidden audit on r1: TP 1, FP 3, FN 1, TN 3 → sensitivity 1/2, specificity 3/6', find(B6, rn1),
    [rn1, 8, 1, 3, 1, 3, 0.5].concat(W(1, 2)).concat([0.5]).concat(W(3, 6)));
  rowEq('v8 [P-6] hidden audit on r2: TP 1, FP 1, FN 3, TN 3 → 1/4, 3/4', find(B6, rn2), [rn2, 8, 1, 1, 3, 3, 0.25].concat(W(1, 4)).concat([0.75]).concat(W(3, 4)));

  // AC: A0 (pattern 0) and A1 (pattern 1) on e1 (a1 ✗ corrects), e2 (a2 ✗ corrects), e3 (a2 △), e4 (a1 △)
  const an1 = 'a1 (' + AJ[0] + ')', an2 = 'a2 (' + AJ[1] + ')';
  const WRONG = 'AI 채점 오답 (전문의 ≠ AI 채점)', RIGHT = 'AI 채점 정답 (전문의 = AI 채점)';
  const B7 = blk('[P-7]'), B8 = blk('[P-8]'), B9 = blk('[P-9]'), B10 = blk('[P-10]'), B11 = blk('[P-11]'), B12 = blk('[P-12]'), B13 = blk('[P-13]');
  rowEq('v8 [P-7] AC agreement, all: a1 6/8, a2 4/8, discordant 4 vs 2, p 0.6875', find(B7, '전체'), pair('전체', 8, 6, 4, 4, 2, 0.6875));
  rowEq('v8 [P-7] AI rater wrong (3): a1 2, a2 1', find(B7, WRONG), pair(WRONG, 3, 2, 1, 2, 1, 1));
  rowEq('v8 [P-7] AI rater right (5): a1 4, a2 3', find(B7, RIGHT), pair(RIGHT, 5, 4, 3, 2, 1, 1));
  rowEq('v8 [P-8] final = physician, all: a1 7/8, a2 5/8, 3 vs 1, rater = physician 5', find(B8, '전체'), pair('전체', 8, 7, 5, 3, 1, 0.625).concat([5, 0.625]));
  rowEq('v8 [P-8] AI rater wrong: a1 2, a2 1, rater 0', find(B8, WRONG), pair(WRONG, 3, 2, 1, 2, 1, 1).concat([0, 0]));
  rowEq('v8 [P-8] AI rater right: a1 5, a2 4, rater 5', find(B8, RIGHT), pair(RIGHT, 5, 5, 4, 1, 0, 1).concat([5, 1]));
  rowEq('v8 [P-9] sensitivity (△/✗ when the AI rater is wrong): a1 2/3, a2 1/3', find(B9, 'AI 채점 오답 — △ · ✗ 표시 (민감도)'),
    pair('AI 채점 오답 — △ · ✗ 표시 (민감도)', 3, 2, 1, 2, 1, 1));
  rowEq('v8 [P-9] false alarms (△/✗ when right): a1 2/5, a2 3/5', find(B9, 'AI 채점 정답 — △ · ✗ 표시 (거짓 경보율)'),
    pair('AI 채점 정답 — △ · ✗ 표시 (거짓 경보율)', 5, 2, 3, 2, 3, 1));
  rowEq('v8 [P-9] correct correction when the AI rater is wrong: a1 2/3, a2 1/3', find(B9, 'AI 채점 오답 — 반영 판정 = 전문의 (✗ 가 바르게 보정)'),
    pair('AI 채점 오답 — 반영 판정 = 전문의 (✗ 가 바르게 보정)', 3, 2, 1, 2, 1, 1));
  rowEq('v8 [P-10] AC preference, all: a1 4, similar 2, a2 2, p 0.6875', find(B10, '전체'), prefR('전체', 8, 4, 2, 2, 0.6875));
  rowEq('v8 [P-10] AI rater wrong: a1 2, a2 1', find(B10, WRONG), prefR(WRONG, 3, 2, 0, 1, 1));
  rowEq('v8 [P-10] AI rater right: a1 2, similar 2, a2 1', find(B10, RIGHT), prefR(RIGHT, 5, 2, 2, 1, 1));
  rowEq('v8 [P-11] AC side, all: A 2, similar 2, B 4, p 0.6875', find(B11, '전체'), prefR('전체', 8, 2, 2, 4, 0.6875));
  rowEq('v8 [P-11] a1 shown at A', find(B11, 'A = ' + an1), prefR('A = ' + an1, 4, 1, 2, 1, 1));
  rowEq('v8 [P-11] a2 shown at A', find(B11, 'A = ' + an2), prefR('A = ' + an2, 4, 1, 0, 3, 0.625));
  rowEq('v8 [P-11] session pattern 0', find(B11, '세션 패턴 0'), prefR('세션 패턴 0', 4, 2, 1, 1, 1));
  rowEq('v8 [P-11] session pattern 1', find(B11, '세션 패턴 1'), prefR('세션 패턴 1', 4, 0, 1, 3, 0.25));
  [[an1, 'caught', 4, '실제 오류를 바르게 짚음', 2], [an1, 'no_false', 4, '문제없는 채점을 바르게 인정함', 1], [an1, 'correction', 4, '보정한 판정이 맞음', 1],
    [an1, 'explanation', 4, '감사 의견이 더 정확하고 구체적임', 1], [an1, 'concise', 4, '더 간결하고 명확함', 0],
    [an2, 'caught', 2, '실제 오류를 바르게 짚음', 1], [an2, 'no_false', 2, '문제없는 채점을 바르게 인정함', 1], [an2, 'correction', 2, '보정한 판정이 맞음', 1],
    ['비슷함', 'both_good', 2, '둘 다 적절함', 1], ['비슷함', 'minor_diff', 2, '차이가 사소함', 1], ['비슷함', 'other', 2, '기타', 0]]
    .forEach(([who, code, n, label, c]) => rowEq('v8 [P-12] AC reason ' + who + ' · ' + code, rsn(B12, who, code), [who, n, label, code, c, r3(c / n)]));
  const ord = (label, nA, kA, nB, kB, d) => [label, nA, kA, r3(kA / nA)].concat(W(kA, nA)).concat([nB, kB, r3(kB / nB)]).concat(W(kB, nB)).concat([d]);
  rowEq('v8 [P-13] a1 agreement at A 3/4 vs at B 3/4', find(B13, an1), ord(an1, 4, 3, 4, 3, 0));
  rowEq('v8 [P-13] a2 agreement at A 1/4 vs at B 3/4', find(B13, an2), ord(an2, 4, 1, 4, 3, -0.5));
  rowEq('v8 [P-13] position only: audit at A 4/8 vs at B 6/8', find(B13, '두 감사 합침 (자리만)'), ord('두 감사 합침 (자리만)', 8, 4, 8, 6, -0.25));

  // ---- 5) GC_Codebook: GC_Pilot columns, GC_Sessions.Kind, GC_PilotSummary tables ----
  const CB = objs(env.SS, 'GC_Codebook');
  eq('v8 GC_Codebook: every GC_Pilot column described, InSheet Y', H_GC_PILOT.filter(c => {
    const r = CB.find(x => x.Sheet === 'GC_Pilot' && x.Column === c);
    return !r || r.InSheet !== 'Y' || /설명 없음/.test(String(r.Description));
  }).join(','), '');
  const ck = CB.find(x => x.Sheet === 'GC_Sessions' && x.Column === 'Kind') || {};
  ok('v8 GC_Codebook: GC_Sessions.Kind described (main / rater_compare / audit_compare)', ck.InSheet === 'Y' && /rater_compare/.test(String(ck['Type / values'])) &&
    !/설명 없음/.test(String(ck.Description)), JSON.stringify(ck));
  eq('v8 GC_Codebook: GC_PilotSummary tables listed and present', CB.filter(x => x.Sheet === 'GC_PilotSummary' && x.InSheet === 'Y').map(x => x.Column).join(','),
    Array.from({ length: 14 }, (_, i) => '[P-' + i + ']').join(','));

  // ---- 6) edge cases on a separate spreadsheet ----
  const E = v6env();
  // every RC / AC judgment on both side patterns, sent in one gc_finish each
  const eR = [physician('전체채점가', 'RC', { set: 'v6', kind: 'rater_compare' }), physician('전체채점나', 'RC', { set: 'v6', kind: 'rater_compare' })];
  const eA = [physician('전체감사가', 'AC', { set: 'v6', kind: 'audit_compare' }), physician('전체감사나', 'AC', { set: 'v6', kind: 'audit_compare' })];
  eR.concat(eA).forEach(ph => start(E, ph));
  const rcCycle = ['r1', 'r2', 'same'], acCycle = ['a1', 'a2', 'same'];
  eR.forEach(ph => {
    const js = RCI.map((m, i) => rcRec(ph, m, { pv: m.r1_verdict, pref: rcCycle[i % 3], reasons: i % 3 === 2 ? ['both_good'] : ['reason'], at: iso(5e5 + i * 1000) }));
    const r = E.post(b6(ph, 'gc_finish', { judgments: js, end_items: {}, session: { started_at: iso(0), finished_at: iso(9e5) } }));
    ok('v8 all RC judgments (pattern ' + ph.pat + '): one gc_finish', r.ok, JSON.stringify(r));
  });
  eA.forEach(ph => {
    const js = ACI.map((m, i) => acRec(ph, m, { rAgree: true, a1: true, a2: i % 2 === 0, pref: acCycle[i % 3],
      reasons: i % 3 === 2 ? ['both_good'] : ['explanation'], at: iso(5e5 + i * 1000) }));
    const r = E.post(b6(ph, 'gc_finish', { judgments: js, end_items: {}, session: { started_at: iso(0), finished_at: iso(9e5) } }));
    ok('v8 all AC judgments (pattern ' + ph.pat + '): one gc_finish', r.ok, JSON.stringify(r));
  });
  const EP = () => objs(E.SS, 'GC_Pilot');
  const erow = (ph, id) => EP().find(x => x.SessionId === ph.sid && x.ItemId === id) || {};
  ok('v8 all judgments: the two sessions of each Part have opposite side patterns', eR[0].pat !== eR[1].pat && eA[0].pat !== eA[1].pat);
  const P1 = EP();
  const badRC = [], badAC = [];
  eR.forEach(ph => RCI.forEach((m, i) => {
    const x = P1.find(y => y.SessionId === ph.sid && y.ItemId === m.id) || {};
    const idA = 'r' + (ph.pat === 1 ? 3 - m.left : m.left), pref = rcCycle[i % 3];
    if (!(x.IdentityA === idA && x.IdentityB === flip(idA) && x.JudgeA === RJ[Number(idA[1]) - 1] && x.JudgeB === RJ[2 - Number(idA[1])] &&
      x.Pref === pref && x.PrefJudge === (pref === 'same' ? '' : RJ[Number(pref[1]) - 1]) && x.R1Correct === true &&
      x.R2Correct === (m.r2_verdict === m.r1_verdict) && x.ClientMismatch === '')) badRC.push(m.id + '@' + ph.pat + ' ' + JSON.stringify([x.IdentityA, x.Pref, x.ClientMismatch]));
  }));
  eA.forEach(ph => ACI.forEach((m, i) => {
    const x = P1.find(y => y.SessionId === ph.sid && y.ItemId === m.id) || {};
    const idA = 'a' + (ph.pat === 1 ? 3 - m.left : m.left), pref = acCycle[i % 3];
    if (!(x.IdentityA === idA && x.JudgeA === AJ[Number(idA[1]) - 1] && x.AuditOrder === (idA === 'a1' ? '1-2' : '2-1') && x.Pref === pref &&
      x.PhysVerdict === m.rater_verdict && x.RaterCorrect === true && x.A1Agree === true && x.A2Agree === (i % 2 === 0) &&
      x.A2ReasonCodes === (i % 2 === 0 ? '' : 'other') && x.A2Other === (i % 2 === 0 ? '' : 'a2 의견 이유') &&
      x.A1FinalMatch === (m.rater_verdict === m.final) && x.A2FinalMatch === (m.rater_verdict === m.final2) && x.ClientMismatch === '')) {
      badAC.push(m.id + '@' + ph.pat + ' ' + JSON.stringify([x.IdentityA, x.AuditOrder, x.Pref, x.ClientMismatch]));
    }
  }));
  eq('v8 all RC judgments × both patterns: IdentityA = r<left> on pattern 0, the other on pattern 1; Pref/PrefJudge; R1/R2Correct', badRC.join(' | '), '');
  eq('v8 all AC judgments × both patterns: IdentityA, AuditOrder, answers by identity, FinalMatch', badAC.join(' | '), '');
  const ES = () => objs(E.SS, 'GC_Sessions');
  const esrow = ph => ES().find(x => x.SessionId === ph.sid) || {};
  eq('v8 all judgments: GC_Sessions ItemsDone RC / RC / AC / AC', eR.concat(eA).map(ph => esrow(ph).ItemsDone).join('/'),
    [RCI.length, RCI.length, ACI.length, ACI.length].join('/'));
  eq('v8 all AC judgments: Q1 / a1 / a2 agree and disagree counts', ['RaterAgreeN', 'RaterDisagreeN', 'AuditAgreeN', 'AuditDisagreeN', 'Audit2AgreeN', 'Audit2DisagreeN']
    .map(k => esrow(eA[0])[k]).join('/'), [ACI.length, 0, ACI.length, 0, Math.ceil(ACI.length / 2), Math.floor(ACI.length / 2)].join('/'));

  // a faulty site: screen drawn with the other pattern → server identities kept, both noted
  const wr = physician('오류', 'RC', { set: 'v6', kind: 'rater_compare' }), wa = physician('오류감사', 'AC', { set: 'v6', kind: 'audit_compare' });
  start(E, wr); start(E, wa);
  const siteA = idAOf('r', d1, 1 - wr.pat), servA = idAOf('r', d1, wr.pat);
  E.post(b6(wr, 'gc_judgment', { judgment: rcRec(wr, d1, { pv: d1.r1_verdict, pref: siteA, reasons: ['reason'], at: iso(6e5) }, { pat: 1 - wr.pat }) }));
  E.post(b6(wr, 'gc_judgment', { judgment: rcRec(wr, s1, { pv: s1.r1_verdict, pref: 'same', reasons: ['both_good'], at: iso(6e5 + 1) }, { pat: 1 - wr.pat }) }));
  let x = erow(wr, d1.id);
  ok('v8 wrong site mapping: IdentityA by the server, side A → the server\'s identity (Pref, PrefJudge), ClientMismatch notes left_identity and pref',
    x.IdentityA === servA && x.PrefPosition === 'A' && x.Pref === servA && x.PrefJudge === RJ[Number(servA[1]) - 1] &&
    x.ClientMismatch.indexOf('left_identity(사이트) ' + siteA + ' ≠ ' + servA) >= 0 && x.ClientMismatch.indexOf('pref(사이트) ' + siteA + ' ≠ ' + servA) >= 0, JSON.stringify(x));
  x = erow(wr, s1.id);
  ok('v8 wrong site mapping: \'same\' stays same (PrefJudge blank), only left_identity noted', x.Pref === 'same' && x.PrefPosition === 'same' &&
    x.PrefJudge === '' && /left_identity\(사이트\)/.test(x.ClientMismatch) && !/pref\(사이트\)/.test(x.ClientMismatch), JSON.stringify(x));
  E.post(b6(wa, 'gc_judgment', { judgment: acRec(wa, e1, { rAgree: true, a1: true, a2: true, pref: 'same', reasons: ['both_good'], at: iso(6e5) }, { pat: 1 - wa.pat }) }));
  x = erow(wa, e1.id);
  const servAA = idAOf('a', e1, wa.pat);
  ok('v8 wrong site mapping (AC): AuditOrder from the server\'s IdentityA, audit_order(사이트) noted', x.IdentityA === servAA &&
    x.AuditOrder === (servAA === 'a1' ? '1-2' : '2-1') && /audit_order\(사이트\)/.test(x.ClientMismatch) && /left_identity\(사이트\)/.test(x.ClientMismatch), JSON.stringify(x));

  // reasons: checked against the lists; unknown codes noted, conditional reasons kept + noted, other-text only with 'other'
  const rv = physician('이유', 'RC', { set: 'v6', kind: 'rater_compare' }), av = physician('이유감사', 'AC', { set: 'v6', kind: 'audit_compare' });
  start(E, rv); start(E, av);
  E.post(b6(rv, 'gc_judgment', { judgment: rcRec(rv, d1, { pv: d1.r1_verdict, pref: 'r1', reasons: ['reason', 'bogus', 'caught'], other: '쓰지 않는 글', at: iso(6e5) }) }));
  E.post(b6(rv, 'gc_judgment', { judgment: rcRec(rv, s1, { pv: s1.r1_verdict, pref: 'same', reasons: ['both_good', 'verdict'], at: iso(6e5 + 1) }) }));
  E.post(b6(rv, 'gc_judgment', { judgment: rcRec(rv, s2, { pv: s2.r1_verdict, pref: 'r1', reasons: ['verdict', 'other'], other: '직접 쓴 이유', at: iso(6e5 + 2) }) }));
  x = erow(rv, d1.id);
  ok('v8 reasons: unknown pref codes dropped and noted; pref_other without "other" not stored', x.PrefReasonCodes === 'reason' && x.PrefOther === '' &&
    /모르는 이유 code bogus,caught/.test(x.ClientMismatch), JSON.stringify([x.PrefReasonCodes, x.PrefOther, x.ClientMismatch]));
  x = erow(rv, s1.id);
  ok('v8 reasons: \'same\' uses the same list (verdict unknown there)', x.PrefReasonCodes === 'both_good' && /모르는 이유 code verdict/.test(x.ClientMismatch),
    JSON.stringify([x.PrefReasonCodes, x.ClientMismatch]));
  x = erow(rv, s2.id);
  ok('v8 reasons: "verdict" on a same-verdict judgment kept and noted; other-text stored with "other"', x.PrefReasonCodes === 'verdict;other' &&
    x.PrefOther === '직접 쓴 이유' && /선호 이유 verdict/.test(x.ClientMismatch), JSON.stringify([x.PrefReasonCodes, x.PrefOther, x.ClientMismatch]));
  E.post(b6(av, 'gc_judgment', { judgment: acRec(av, e2, { rAgree: false, pv: e2.audit2_corrected, rReasons: ['missed', 'zzz'], rOther: '안 씀', a1: false,
    a1Reasons: ['wrong_correction', 'missed_verdict'], a1Other: '', a2: true, a2Other: '동의했는데 보낸 글', pref: 'a2', reasons: ['caught'], at: iso(6e5) }) }));
  E.post(b6(av, 'gc_judgment', { judgment: acRec(av, e3, { rAgree: true, a1: true, a2: true, pref: 'a1', reasons: ['correction'], at: iso(6e5 + 1) }) }));
  x = erow(av, e2.id);
  ok('v8 reasons (AC): Q1 and audit codes checked against the audit\'s list (a1 = ✓ list), unknown noted, texts only with "other" and disagreement',
    x.RaterReasonCodes === 'missed' && x.RaterOther === '' && x.A1Kind === 'ok' && x.A1ReasonCodes === 'missed_verdict' && x.A2Other === '' &&
    x.A1Reasons === '감사가 AI 채점의 판정 오류를 놓침' && /모르는 이유 code zzz,wrong_correction/.test(x.ClientMismatch), JSON.stringify(x));
  x = erow(av, e3.id);
  ok('v8 reasons (AC): "correction" without any correcting audit kept and noted', x.PrefReasonCodes === 'correction' && /선호 이유 correction/.test(x.ClientMismatch),
    JSON.stringify([x.PrefReasonCodes, x.ClientMismatch]));

  // resends: a late older answer is ignored; a gc_finish copy of the same answer only merges timing / opened; a newer answer rewrites
  const lt = physician('늦음', 'RC', { set: 'v6', kind: 'rater_compare' }), fi = physician('제출', 'AC', { set: 'v6', kind: 'audit_compare' });
  start(E, lt); start(E, fi);
  E.post(b6(lt, 'gc_judgment', { judgment: rcRec(lt, d2, { pv: d2.r1_verdict, pref: 'r1', reasons: ['reason'], at: iso(7e5) }) }));
  E.post(b6(lt, 'gc_judgment', { judgment: rcRec(lt, d2, { pv: d2.r2_verdict, pref: 'r2', reasons: ['quotes'], at: iso(6e5) }) }));
  x = erow(lt, d2.id);
  ok('v8 resend: a late older answer does not overwrite the newer one', x.PhysVerdict === d2.r1_verdict && x.Pref === 'r1' && x.PrefReasonCodes === 'reason' &&
    new Date(x.AnsweredAt).toISOString() === iso(7e5), JSON.stringify([x.PhysVerdict, x.Pref, x.AnsweredAt]));
  const fj = acRec(fi, e1, { rAgree: true, a1: true, a2: true, pref: 'a1', reasons: ['caught'], at: iso(7e5), visits: 2, refs: 1, ms: 40000 });
  E.post(b6(fi, 'gc_judgment', { judgment: fj }));
  const fcopy = Object.assign({}, fj, { item_ms: 30000, visits: 3, opened: Object.assign({}, fj.opened, { refs: 4, patient: true }) });
  E.post(b6(fi, 'gc_finish', { judgments: [fcopy], end_items: {}, session: { started_at: iso(0), finished_at: iso(9e5) } }));
  x = erow(fi, e1.id);
  ok('v8 gc_finish copy of the same answer: timing / opened merged upward only (ItemSec kept 40, Visits 3, OpenedRefs 4, OpenedPatient TRUE)',
    Number(x.ItemSec) === 40 && Number(x.Visits) === 3 && Number(x.OpenedRefs) === 4 && x.OpenedPatient === true && x.Pref === 'a1', JSON.stringify(x));
  const snap = JSON.stringify(erow(fi, e1.id));
  E.post(b6(fi, 'gc_finish', { judgments: [fcopy], end_items: {}, session: { started_at: iso(0), finished_at: iso(9e5) } }));
  eq('v8 gc_finish again: row unchanged (idempotent)', JSON.stringify(erow(fi, e1.id)), snap);
  E.post(b6(fi, 'gc_finish', { judgments: [acRec(fi, e1, { rAgree: true, a1: true, a2: true, pref: 'a2', reasons: ['explanation'], at: iso(8e5) })],
    end_items: {}, session: { started_at: iso(0), finished_at: iso(9e5) } }));
  x = erow(fi, e1.id);
  ok('v8 gc_finish with a newer, changed answer rewrites the row', x.Pref === 'a2' && x.PrefReasonCodes === 'explanation', JSON.stringify([x.Pref, x.PrefReasonCodes]));
  eq('v8 resends: still one GC_Pilot row per session × judgment', EP().filter(y => [lt.sid, fi.sid].includes(y.SessionId)).length, 2);
  eq('v8 resends: ItemsDone 1 / 1', [esrow(lt).ItemsDone, esrow(fi).ItemsDone].join('/'), '1/1');

  // routing when the site's kind is wrong or the server does not know the item; side pattern from GC_Sessions
  const km = physician('종류', 'RC', { set: 'v6', kind: 'rater_compare' });
  start(E, km);
  E.post(b6(km, 'gc_judgment', { judgment: rcRec(km, s2, { pv: s2.r1_verdict, pref: 'r1', reasons: ['reason'], at: iso(6e5) }, { kind: 'main', r1: other(s2.r1_verdict) }) }));
  x = erow(km, s2.id);
  ok('v8 routing by the set data: site kind main on an RC judgment → GC_Pilot, kind and r1_verdict notes, R1Verdict from the set',
    x.Kind === 'rater_compare' && x.R1Verdict === s2.r1_verdict && /kind\(사이트\) main ≠ rater_compare/.test(x.ClientMismatch) &&
    /r1_verdict\(사이트\)/.test(x.ClientMismatch) && !objs(E.SS, 'GC_Judgments').some(y => y.SessionId === km.sid), JSON.stringify(x));
  const ghost = Object.assign({}, s1, { id: s1.unit + '|C9|Q9.9-99', base_id: s1.base_id.split('|')[0] + '|C9|Q9.9-99' });
  E.post(b6(km, 'gc_judgment', { judgment: rcRec(km, ghost, { pv: 'met', pref: 'r2', reasons: ['reason'], at: iso(6e5 + 1) }) }));
  x = erow(km, ghost.id);
  ok('v8 routing: a judgment the server does not know goes by the site kind (GC_Pilot); identity = the site\'s, noted',
    x.Kind === 'rater_compare' && x.IdentityA === idAOf('r', s1, km.pat) && /정하지 못함/.test(x.ClientMismatch) && x.UnitKey === s1.unit, JSON.stringify(x));
  const np = physician('패턴없음', 'RC', { set: 'v6', kind: 'rater_compare' });
  start(E, np);
  const npPat = np.pat;
  const npRec = rcRec(np, d2, { pv: d2.r2_verdict, pref: 'r2', reasons: ['reason'], at: iso(6e5) }, { noPat: true });
  np.pat = undefined;   // payload without audit_pattern
  E.post(b6(np, 'gc_judgment', { judgment: npRec }));
  x = erow(np, d2.id);
  ok('v8: no audit_pattern in the request → the session\'s AuditPattern (GC_Sessions) decides the sides', x.SidePattern !== '' && Number(x.SidePattern) === npPat &&
    x.IdentityA === idAOf('r', d2, npPat) && x.ClientMismatch === '', JSON.stringify([x.SidePattern, npPat, x.IdentityA, x.ClientMismatch]));

  let okE = true, errE = '';
  try { E.ctx.buildGcSummary(false); } catch (e) { okE = false; errE = e.stack; }
  const PE = read(E.SS, 'GC_PilotSummary') || [];
  const mm = PE.find(r => /^사이트 값이 서버와 어긋난 행/.test(String(r[0]))) || [];
  ok('v8 edge summary builds; [P-0] counts the mismatch rows and the side mismatches', okE && Number(mm[1]) > 0 && /화면 자리/.test(String(mm[2])), errE || JSON.stringify(mm));
  ok('v8 edge summary: no GC_Judgments → GC_Summary still builds without pilot rows in it', !(read(E.SS, 'GC_Summary') || []).some(r => r.some(c => /^(RC|AC)\//.test(String(c)))));
})();

// =====================================================================
// 5) CA unit tests must still pass
// =====================================================================
(function caTests() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'test_summary.js')], { encoding: 'utf8' });
  const tail = (r.stdout || '').trim().split('\n').pop();
  ok('tools/test_summary.js still all PASS (' + tail + ')', r.status === 0, (r.stdout || '').split('\n').filter(l => l.startsWith('FAIL')).join(' | ') || r.stderr);
})();

// ---- 시각 저장(초 단위·한국 시간) + resetAllGcResponses ----
(function () {
  const env = makeEnv();
  const C = env.ctx;
  C.setup();
  const SS = env.SS;
  eq('GC setup: time zone Asia/Seoul', SS.getSpreadsheetTimeZone(), 'Asia/Seoul');
  const J = SS.getSheetByName('GC_Judgments');
  const jh = J.getRange(1, 1, 1, J.getLastColumn()).getValues()[0];
  eq('GC setup: AnsweredAt formatted to seconds', J.getRange(2, jh.indexOf('AnsweredAt') + 1).getNumberFormat(), 'yyyy-mm-dd hh:mm:ss');
  const db = {};
  const t = C.table_(SS, db, 'GC_Judgments', C.gcJudgHeaders_());
  C.tWrite_(t, -1, { SessionId: 's', ItemId: 'i', AnsweredAt: '2026-11-20T03:04:05.678Z', Comment: '2026-11-20T03:04:05Z' });
  C.tFlush_(t);
  const r = J.getRange(2, 1, 1, jh.length).getValues()[0];
  ok('GC AnsweredAt stored as Date', r[jh.indexOf('AnsweredAt')] instanceof Date && r[jh.indexOf('AnsweredAt')].toISOString() === '2026-11-20T03:04:05.678Z');
  eq('GC Comment stays text', r[jh.indexOf('Comment')], '2026-11-20T03:04:05Z');
  env.props.GCC_x = 'G001'; env.props.GCC_COUNTER = '1'; env.props.GCT_COUNTER = '1'; env.props.GC_SEQ_COUNTER_A = '2'; env.props.GC_SUMMARY_DIRTY = '1';
  const id = env.props.GC_SPREADSHEET_ID;
  const before = (Spreadsheet.copied || []).length;
  C.resetAllGcResponses();
  eq('GC reset: one backup copy', (Spreadsheet.copied || []).length - before, 1);
  eq('GC reset: backup keeps the judgment row', Spreadsheet.copied[Spreadsheet.copied.length - 1].getSheetByName('GC_Judgments').getLastRow(), 2);
  ['Visits', 'GC_Sessions', 'GC_Judgments', 'GC_Pilot', 'GC_Raw'].forEach(n => eq('GC reset: ' + n + ' header only', SS.getSheetByName(n).getLastRow(), 1));
  ok('GC reset: codes/counters cleared', !Object.keys(env.props).some(k => /^(GCC_|GCT_|GC_SEQ_COUNTER|GC_SUMMARY_DIRTY$)/.test(k)));
  eq('GC reset: spreadsheet id kept', env.props.GC_SPREADSHEET_ID, id);
  eq('GC reset: lock released', env.lock.acquired, env.lock.released);
})();

// ---- Screen words over every archived set: gc.js screenTerms (display only) must leave no rubric field name in any text of
// gc/data/sets/<id>/gc_items.js. tools/e2e_gc.js checks the visible page only while gc_set is a set v1–v5, so this keeps the rule
// tested whatever set is active. Not vacuous: the raw archives do contain such names (v5: '항목 source'; earlier sets: field names).
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const grab = (re, what) => { const m = src.match(re); if (!m) throw new Error('gc.js: ' + what + ' not found'); return m[0]; };
  const code = [grab(/var FIELD_TERMS = \{[^\n]*\};/, 'FIELD_TERMS'), grab(/var AFTER_CONSONANT = \{[^\n]*\};/, 'AFTER_CONSONANT'),
    'var G = null;', grab(/function vStyle\(\) \{[^\n]*\}/, 'vStyle'), grab(/var DEDUCT_RE = [^\n]*;/, 'DEDUCT_RE'),
    grab(/function deductTerms\(s\) \{[\s\S]*?\n  \}/, 'deductTerms'),
    grab(/function screenTerms\(s\) \{[\s\S]*?\n  \}/, 'screenTerms'), grab(/function questionText\(s\) \{[\s\S]*?\n  \}/, 'questionText'),
    'this.screenTerms = screenTerms; this.questionText = questionText;'].join('\n');
  const box = {};
  vm.runInNewContext(code, box);
  // as in the e2e suites; 'where' (+ Hangul) = the audit's field name in v7 opinions, next_visit = the exam field in two Q4.1 question texts
  const FIELD_RE = /guideline_text|guideline_quote|deduct_if|항목(?:의)?\s+(?:전체\s+)?source(?![A-Za-z_])|(?:^|[^A-Za-z_])where(?=[가-힣])|next_visit/;
  const dir = path.join(ROOT, 'gc', 'data', 'sets');
  const sets = fs.readdirSync(dir).filter(d => fs.existsSync(path.join(dir, d, 'gc_items.js'))).sort();
  let raw = 0, left = 0, texts = 0;
  const bad = [];
  sets.forEach((id) => {
    const w = {};
    vm.runInNewContext(fs.readFileSync(path.join(dir, id, 'gc_items.js'), 'utf8'), { window: w });
    const walk = (v, p) => {
      if (typeof v === 'string') {
        texts++;
        if (FIELD_RE.test(v)) raw++;
        const shown = /\.question_text$/.test(p) ? box.questionText(v) : box.screenTerms(v);   // as the screen shows each text
        if (FIELD_RE.test(shown)) { left++; if (bad.length < 3) bad.push(id + p + ': ' + shown.slice(0, 80)); }
      } else if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k], p + '.' + k));
    };
    walk(w.GC_DATA, '');
  });
  ok('GC screen words: archives ' + sets.join(',') + ' read (' + texts + ' texts)', sets.length >= 5 && texts > 1000, sets.join(','));
  ok('GC screen words: the raw archives contain rubric field names (' + raw + ' texts) — the check is not vacuous', raw > 0);
  eq('GC screen words: no rubric field name left after screenTerms in any archived set', left, 0);
  if (bad.length) console.log('   e.g. ' + bad.join(' | '));
  eq("GC screen words: '항목 source' → '항목 가이드라인 출처'", box.screenTerms('항목 source 를 보면'), '항목 가이드라인 출처 를 보면');
  eq('GC screen words: particle after a field name', box.screenTerms('deduct_if를 적용'), '감점 기준을 적용');
  eq("GC screen words: the audit's 'where' field → 출처 표시 (v7 P051_claude|C1|Q3.2-02)",
    box.screenTerms("Rater가 where를 '감점 기준'으로 달아 옮긴 문장"), "AI 채점이 출처 표시를 '감점 기준'으로 달아 옮긴 문장");
  eq("GC screen words: 'where' inside an English word or sentence is left alone", box.screenTerms('somewhere에 nowhere, where it is'), 'somewhere에 nowhere, where it is');
  eq('GC question text: the trailing exam instruction with field names is not shown (v4 / v7 Q4.1)',
    box.questionText('추적관찰 권장 시기와 근거가 타당합니까? (next_visit에서 하나를 고르고, answer에 판단과 근거를 씁니다)'), '추적관찰 권장 시기와 근거가 타당합니까?');
  eq('GC question text: abbreviations and a Korean parenthesis are kept', JSON.stringify([box.questionText('환자의 체중·BMI에 근거한 약물 선택이 타당합니까?'),
    box.questionText('목표가 타당합니까? (예: 7% 미만)'), box.questionText('(eGFR 30 미만) 용량을 줄였습니까?'), box.questionText('약을 줄였습니까? (metformin은 제외)')]),
    JSON.stringify(['환자의 체중·BMI에 근거한 약물 선택이 타당합니까?', '목표가 타당합니까? (예: 7% 미만)', '(eGFR 30 미만) 용량을 줄였습니까?', '약을 줄였습니까? (metformin은 제외)']));
})();

// ---- Restart helper of gc.js (site gc-v7.0): the restart's name match ignores case and spaces like the server's evaluator code
// (gcCode_ is case-insensitive). (The confirm no longer counts unsent answers — PI 2026-12-06: no reassuring explanations.)
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const grab = (re, what) => { const m = src.match(re); if (!m) throw new Error('gc.js: ' + what + ' not found'); return m[0]; };
  const box = {};
  vm.runInNewContext([grab(/function sameEvName\(a, b\) \{[\s\S]*?\n  \}/, 'sameEvName'), 'this.sameEvName = sameEvName;'].join('\n'), box);
  eq('GC restart: the name match ignores case and spaces (as the server code), and never matches an empty name',
    JSON.stringify([box.sameEvName('Kim Minsu', 'kim  minsu'), box.sameEvName('김민수', '김 민수 '), box.sameEvName('김민수', '김민서'), box.sameEvName('', ''), box.sameEvName(' ', '')]),
    JSON.stringify([true, true, false, false, false]));
  ok('GC restart confirm: no count of unsent answers (PI 2026-12-06: no reassuring explanations)', !/function unsentAnswers\(/.test(src));
})();

// ---- Evidence markers (tracks sets, display only): the sentence of a reasoning a reference is placed after (gc.js refSentence):
// the sentence that shares the most words with the reference (score ≥ 2); a tie → the later of the tied sentences; else the last
// sentence. The e2e suites check that markers exist and open, not where they sit, so the rule is pinned here.
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const fn = (name) => {   // a whole function by brace matching (none of these has a brace inside a string or regex)
    const i = src.indexOf('function ' + name + '(');
    if (i < 0) throw new Error('gc.js: function ' + name + ' not found');
    for (let k = src.indexOf('{', i), d = 0; k < src.length; k++) {
      if (src[k] === '{') d++;
      else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
    }
    throw new Error('gc.js: function ' + name + ' not closed');
  };
  const grab = (re, what) => { const m = src.match(re); if (!m) throw new Error('gc.js: ' + what + ' not found'); return m[0]; };
  const box = {};
  vm.runInNewContext([grab(/var FIELD_TERMS = \{[^\n]*\};/, 'FIELD_TERMS'), grab(/var AFTER_CONSONANT = \{[^\n]*\};/, 'AFTER_CONSONANT'),
    'var G = null;', fn('vStyle'), grab(/var DEDUCT_RE = [^\n]*;/, 'DEDUCT_RE'), fn('deductTerms'),
    fn('screenTerms'), fn('splitSents'), fn('mkTokens'), fn('refSentence'),
    'this.f = { screenTerms: screenTerms, splitSents: splitSents, refSentence: refSentence };'].join('\n'), box);
  const { screenTerms, splitSents, refSentence } = box.f;
  const at = (text, quote) => refSentence(splitSents(text), { quote: quote, label: '' });
  eq('markers: three sentences', splitSents('Metformin dose is fine. Metformin dose is fine. Nothing else here.').length, 3);
  eq('markers: a tie → the later tied sentence, not the last sentence', at('Metformin dose is fine. Metformin dose is fine. Nothing else here.', 'metformin dose'), 1);
  eq('markers: the one best sentence', at('Alpha beta gamma. Delta epsilon zeta. Eta theta iota.', 'delta epsilon'), 1);
  eq('markers: no sentence shares 2 words → the last sentence', at('One two. Three four. Five six.', 'seven eight'), 2);
  eq('markers: one sentence', at('Only one sentence here', 'only one'), 0);
  // set v6: the only reasoning where the tie rule decides (Part B audit, 3rd reference = the CDSS answer quote → sentence 2 of 3)
  const w = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v6', 'gc_items.js'), 'utf8'), { window: w });
  const it = ((w.GC_DATA.units.P011_claude || {}).items || []).find(m => m.id === 'P011_claude|C1|Q3.8-15');
  ok('markers v6: Part B P011_claude|C1|Q3.8-15 with one audit and 4 references', !!it && it.audits.length === 1 && it.audits[0].refs.length === 4);
  if (it) {
    const sents = splitSents(screenTerms(it.audits[0].explanation).trim());
    eq('markers v6: its audit opinion has 3 sentences', sents.length, 3);
    eq('markers v6: references placed after sentences 1, 1, 2, 2', it.audits[0].refs.map(x => refSentence(sents, x) + 1).join(','), '1,1,2,2');
  }
})();

// ---- Set v7 audit_check + restart (site gc/gc.js, pure logic; e2e: tools/e2e_gc_v7.js): the backend version check of the safety
// net (backendOk: audit_check answers of site v7.1 — two questions — count as delivered only from gc-backend-v9.3 on; the physician
// verdict is the question-1 answer, as in every main set, so the site has no verdict table any more — the backend keeps gcAcDerive_
// for v7.0 payloads, tools/test_gc_v9.js), the unsent queue gc:state:v2:unsent (mergeUnsent /
// readUnsent / writeUnsent: dedupe by msg_id, drop invalid, keep order), Korean particles after numbers / verdict labels (josa),
// and the reading order of judgments inside a combination (natCmp).
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const fnIn = (code, name, where) => {   // a whole function by brace matching (none of these has a brace inside a string or regex)
    const i = code.indexOf('function ' + name + '(');
    if (i < 0) throw new Error(where + ': function ' + name + ' not found');
    for (let k = code.indexOf('{', i), d = 0; k < code.length; k++) {
      if (code[k] === '{') d++;
      else if (code[k] === '}' && --d === 0) return code.slice(i, k + 1);
    }
    throw new Error(where + ': function ' + name + ' not closed');
  };
  const fn = (name) => fnIn(src, name, 'gc.js');
  const grab = (code, re, what) => { const m = code.match(re); if (!m) throw new Error(what + ' not found'); return m[0]; };
  const store = {};
  const box = {
    I18N: { lang: 'ko' }, UNSENT_KEY: 'gc:state:v2:unsent',
    localStorage: {
      fail: false,
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { if (this.fail) throw new Error('quota'); store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    }
  };
  vm.runInNewContext([grab(src, /var DIGIT_FINAL = \{[^\n]*?\};/, 'gc.js DIGIT_FINAL'),
    fn('uiLang'), fn('backendOk'), fn('mergeUnsent'), fn('readUnsent'), fn('writeUnsent'), fn('josa'), fn('natCmp'),
    'this.f = { backendOk: backendOk, mergeUnsent: mergeUnsent, readUnsent: readUnsent, writeUnsent: writeUnsent, josa: josa, natCmp: natCmp };'
  ].join('\n'), box);
  const F = box.f;
  ok('ak7.1: the site has no verdict table (physician verdict = question 1)', !/function akDerive\(/.test(src));

  // safety net: an audit_check answer counts as delivered only when the response names gc-backend-v9.3 or later (v9–v9.2 stored the
  // one-question instrument of site v7.0; never pasted, but a stale deployment must not swallow two-question answers)
  [[undefined, false], ['', false], ['2026-12-04.gc-backend-v8', false], ['gc-backend-v7', false], ['2026-12-04.ca-backend-v9', false],
    ['gc-backend-v', false], ['2026-12-05.gc-backend-v9', false], ['2026-12-06.gc-backend-v9.1', false], ['2026-12-06.gc-backend-v9.2', false],
    ['2026-12-07.gc-backend-v9.3', true], ['2026-12-07.gc-backend-v9.4', true], ['gc-backend-v9.10', true], ['2027-01-10.gc-backend-v10', true], ['gc-backend-v12', true], ['gc-backend-v10.0', true]]
    .forEach(([v, want]) => eq(`ak7 safety net: backendOk(${JSON.stringify(v)})`, F.backendOk(v), want));
  const bv = (CODE_REAL.match(/var GC_BACKEND_VERSION = '([^']+)'/) || [])[1];
  ok('ak7 safety net: the built backend (gas/GcCode.gs ' + bv + ') is accepted', !!bv && F.backendOk(bv));

  // unsent queue (처음부터 다시 → gc:state:v2:unsent): order kept, first copy of a msg_id wins, entries without msg_id dropped
  const ids = (l) => l.map(x => x.msg_id + (x.n ? ':' + x.n : '')).join(',');
  eq('unsent: merge dedupes by msg_id and drops invalid entries',
    ids(F.mergeUnsent([], [{ msg_id: 'a' }, { msg_id: 'b' }, { msg_id: 'a', n: 2 }, null, {}, 'x', { msg_id: '' }, 7])), 'a,b');
  eq('unsent: merge keeps the stored copy and appends new ones', ids(F.mergeUnsent([{ msg_id: 'a', n: 1 }], [{ msg_id: 'a', n: 2 }, { msg_id: 'c' }])), 'a:1,c');
  eq('unsent: merge of nothing', F.mergeUnsent(undefined, undefined).length, 0);
  eq('unsent: empty storage → []', F.readUnsent().length, 0);
  store['gc:state:v2:unsent'] = 'not json{';
  eq('unsent: garbage → []', F.readUnsent().length, 0);
  store['gc:state:v2:unsent'] = '{"msg_id":"a"}';
  eq('unsent: not a list → []', F.readUnsent().length, 0);
  store['gc:state:v2:unsent'] = JSON.stringify([{ msg_id: 'a' }, { msg_id: 'a' }, { x: 1 }, { msg_id: 'b' }]);
  eq('unsent: read dedupes', ids(F.readUnsent()), 'a,b');
  ok('unsent: write a list', F.writeUnsent([{ msg_id: 'z' }]) && ids(JSON.parse(store['gc:state:v2:unsent'])) === 'z');
  ok('unsent: write [] removes the key', F.writeUnsent([]) && !('gc:state:v2:unsent' in store));
  box.localStorage.fail = true;
  ok('unsent: a failing write reports false (the restart then keeps the session)', F.writeUnsent([{ msg_id: 'q' }]) === false);
  box.localStorage.fail = false;

  // dropSession (「처음부터 다시 하기」 · ?restart=1 · 새 검증 시작 · D1): the stored session's unsent answers move to the queue (minus
  //   what this device already sent — the sent ring gc:state:v2:sent), then the session is removed. If the removal fails, the queue is
  //   put back as it was (review finding robust-F8: otherwise the answers stay both in the session and in the queue → sent twice)
  (function () {
    const st = {};
    const lsx = {
      failRemove: '',
      getItem(k) { return Object.prototype.hasOwnProperty.call(st, k) ? st[k] : null; },
      setItem(k, v) { st[k] = String(v); },
      removeItem(k) { if (k === this.failRemove) throw new Error('blocked'); delete st[k]; }
    };
    const dbox = { localStorage: lsx, sessionStorage: { setItem() {}, removeItem() {} }, CFG: { ENDPOINT: 'https://x' }, S: null, PREVIEW_SET: '' };
    vm.runInNewContext([
      "var STORE_KEY = 'gc:state:v2', UNSENT_KEY = STORE_KEY + ':unsent', SENT_KEY = STORE_KEY + ':sent', RESUME_ONCE_SS = 'gc:resume_once';",
      fn('online'), fn('mergeUnsent'), fn('readUnsent'), fn('writeUnsent'), fn('readSent'), fn('sentSet'), fn('ssSet'), fn('dropSession'),
      'this.drop = dropSession;'
    ].join('\n'), dbox);
    const sess = (id, outbox, extra) => Object.assign({ v: 2, session_id: id, screen: 'eval', outbox: outbox.map(m => ({ msg_id: m, action: 'gc_judgment' })) }, extra || {});
    const qIds = () => JSON.parse(st['gc:state:v2:unsent'] || '[]').map(x => x.msg_id).join(',');
    const reset = (stored, queue, sent) => {
      Object.keys(st).forEach(k => delete st[k]);
      if (stored) st['gc:state:v2'] = JSON.stringify(stored);
      if (queue) st['gc:state:v2:unsent'] = JSON.stringify(queue.map(m => ({ msg_id: m })));
      if (sent) st['gc:state:v2:sent'] = JSON.stringify(sent);
      lsx.failRemove = '';
    };
    // normal: the page's and the stored outbox merged, what the sent ring holds dropped, the session removed
    const a = sess('s1', ['m1', 'm2'], { sent_ids: [] });
    reset(sess('s1', ['m2', 'm3']), ['q0'], ['m3']);
    ok('dropSession: moves the unsent answers (minus the sent ring) to the queue and removes the session',
      dbox.drop(a) === true && qIds() === 'q0,m1,m2' && !('gc:state:v2' in st), qIds());
    // the removal fails: the queue is restored exactly, the session stays, false
    reset(sess('s1', ['m1']), ['q0']);
    lsx.failRemove = 'gc:state:v2';
    const before = st['gc:state:v2:unsent'];
    ok('dropSession: a failed removal puts the queue back as it was and keeps the session (robust-F8)',
      dbox.drop(sess('s1', ['m1', 'm9'])) === false && st['gc:state:v2:unsent'] === before && 'gc:state:v2' in st, qIds());
    reset(sess('s1', ['m1']), null);
    lsx.failRemove = 'gc:state:v2';
    ok('dropSession: a failed removal with an empty queue leaves no queue behind (robust-F8)',
      dbox.drop(sess('s1', ['m1'])) === false && !('gc:state:v2:unsent' in st) && 'gc:state:v2' in st, JSON.stringify(Object.keys(st)));
    // another session stored meanwhile (another tab): nothing changes
    reset(sess('s2', ['x1']), ['q0']);
    ok('dropSession: another stored session → false, nothing moved or removed',
      dbox.drop(sess('s1', ['m1'])) === false && qIds() === 'q0' && JSON.parse(st['gc:state:v2']).session_id === 's2');
    // a preview session never sends: nothing goes to the queue, the session is removed
    reset(sess('p1', ['m1'], { preview: true }), null);
    ok('dropSession: a preview session → nothing queued, the session removed',
      dbox.drop(sess('p1', ['m1'], { preview: true })) === true && !('gc:state:v2:unsent' in st) && !('gc:state:v2' in st));
  })();

  // Korean particles: after the reading of the last character (digits as read: 1 일 · 2 이 · 3 삼 · 6 육 · 0 영)
  [['1', 'ro', '로'], ['2', 'ro', '로'], ['3', 'ro', '으로'], ['6', 'ro', '으로'], ['10', 'ro', '으로'], ['Met (−1)', 'ro', '로'],
    ['Not met (0)', 'ro', '으로'], ['해당 없음', 'ro', '으로'], ['길', 'ro', '로'], ['조합 2', 'ro', '로'], ['ABC', 'ro', '(으)로'],
    ['충족', 'eun', '은'], ['감사', 'eun', '는'], ['Met (−1)', 'eun', '은'], ['Not met (0)', 'gwa', '과'], ['기타', 'gwa', '와'], ['', 'eun', '은(는)']]
    .forEach(([w, k, want]) => eq(`josa(${JSON.stringify(w)}, ${k})`, F.josa(w, k), want));
  box.I18N.lang = 'en';
  eq('josa: English screen → no particle', F.josa('3', 'ro'), '');
  box.I18N.lang = 'ko';

  // reading order inside a combination: numbers compare as numbers
  ok('natCmp: Q3.4-06 before Q3.10-2', F.natCmp('Q3.4-06', 'Q3.10-2') < 0 && F.natCmp('Q3.10-2', 'Q3.4-06') > 0);
  eq('natCmp: equal ids', F.natCmp('Q3.4-06', 'Q3.4-06'), 0);
  eq('natCmp: sort', ['Q3.10-2', 'Q3.4-06', 'Q3.4-1', 'Q2.9', 'Q3.4'].sort(F.natCmp).join(' '), 'Q2.9 Q3.4 Q3.4-1 Q3.4-06 Q3.10-2');
})();

// ---- Peers (set v7 audit_check, display only; docs/GC_CONTRACT.md "Judgments a text cites (peers)"): the screen's copy of the
// cite rules (gc.js peerCites / peerAt, which place the 「조합 k 판정」 / 「Qx 판정」 markers) must read every text as the build does
// (tools/cases_lib/peers.py cites): the shared cases tools/fixtures/gc_peer_cites.json (also run by test_cases.py and e2e_gc_v7.js),
// and every v7 judgment's audit opinion / AI Rater reason — raw and as shown (screenTerms) — gives exactly its 'peers'. A 'checked'
// peer's ordinal = the cited judgment's place in akIdx (the screen order of that combination: its 「판정 n」).
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const fn = (name) => {   // a whole function by brace matching (none of these has a brace inside a string or regex)
    const i = src.indexOf('function ' + name + '(');
    if (i < 0) throw new Error('gc.js: function ' + name + ' not found');
    for (let k = src.indexOf('{', i), d = 0; k < src.length; k++) {
      if (src[k] === '{') d++;
      else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
    }
    throw new Error('gc.js: function ' + name + ' not closed');
  };
  const grab = (re, what) => { const m = src.match(re); if (!m) throw new Error('gc.js: ' + what + ' not found'); return m[0]; };
  const w = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v7', 'gc_items.js'), 'utf8'), { window: w });
  const GD = w.GC_DATA;
  const box = { unitItems: (k) => GD.units[k].items };
  vm.runInNewContext([grab(/var FIELD_TERMS = \{[^\n]*\};/, 'FIELD_TERMS'), grab(/var AFTER_CONSONANT = \{[^\n]*\};/, 'AFTER_CONSONANT'),
    grab(/var PEER_N = [\s\S]*?var PEER_RE = [^;]*;/, 'PEER_N … PEER_RE'), 'var G = null;', fn('vStyle'), grab(/var DEDUCT_RE = [^\n]*;/, 'DEDUCT_RE'),
    fn('deductTerms'), fn('screenTerms'), fn('natCmp'), fn('akIdx'), fn('peerCites'), fn('peerAt'),
    'this.f = { screenTerms: screenTerms, akIdx: akIdx, peerCites: peerCites, peerAt: peerAt };'].join('\n'), box);
  const F = box.f;
  const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'gc_peer_cites.json'), 'utf8'));
  const bad = [], badPos = [];
  fx.cases.forEach((c) => {
    const got = F.peerCites(c.text, c.combo, c.element || fx.element);
    if (JSON.stringify(got.map(x => [x.combo, x.element, x.cite])) !== JSON.stringify(c.want)) bad.push(c.text + ' → ' + JSON.stringify(got.map(x => [x.combo, x.element, x.cite])));
    got.forEach((x) => { if (c.text.slice(x.pos, x.pos + x.cite.length) !== x.cite) badPos.push(c.text + ' @' + x.pos); });
  });
  ok('peers (screen): gc.js peerCites = the build\'s cite rules on the ' + fx.cases.length + ' cases of tools/fixtures/gc_peer_cites.json', fx.cases.length >= 40 && !bad.length, bad.slice(0, 3).join(' | '));
  ok('peers (screen): each cite\'s position = where its text starts', !badPos.length, badPos.slice(0, 3).join(' | '));
  let nItems = 0, nPeers = 0, nChecked = 0;
  const badData = [], badShown = [], badAt = [], badChk = [];
  Object.keys(GD.units).forEach((k) => GD.units[k].items.forEach((it) => {
    const raw = { audit: (it.audits[0] || {}).explanation || '', rater: (it.rater || {}).reason || '' };
    const want = (it.peers || []);
    if (want.length) { nItems++; nPeers += want.length; }
    const gotRaw = [], gotShown = [];
    ['audit', 'rater'].forEach((by) => {
      F.peerCites(raw[by], Number(it.combo), it.element).forEach(x => gotRaw.push([by, x.combo, x.element, x.cite]));
      F.peerCites(F.screenTerms(raw[by]), Number(it.combo), it.element).forEach(x => gotShown.push([by, x.combo, x.element]));
    });
    if (JSON.stringify(gotRaw) !== JSON.stringify(want.map(p => [p.by, p.combo, p.element, p.cite]))) badData.push(it.id);
    if (JSON.stringify(gotShown) !== JSON.stringify(want.map(p => [p.by, p.combo, p.element]))) badShown.push(it.id);
    want.forEach((p) => {
      if (F.peerAt(F.screenTerms(raw[p.by]), it, p) < 0) badAt.push(it.id + ' → ' + p.cite);
      const list = F.akIdx(k, Number(p.combo)), at = GD.units[k].items.findIndex(x => x.id === k + '|C' + p.combo + '|' + p.element);
      const shouldCheck = Number(p.combo) === Number(it.combo) && at >= 0;
      if (p.checked) nChecked++;
      if (shouldCheck ? !(p.checked === true && p.ordinal === list.indexOf(at) + 1) : ('checked' in p || 'ordinal' in p)) badChk.push(it.id + ' → ' + p.cite);
    });
  }));
  eq('peers (screen): v7 has 27 judgments citing 32 others, 3 of them checked in the same combination', [nItems, nPeers, nChecked].join(','), '27,32,3');
  ok('peers (screen): peerCites over every v7 audit opinion / AI Rater reason (raw) = its peers (by, combination, element, cite; order)', !badData.length, badData.slice(0, 3).join(' | '));
  ok('peers (screen): … and over the text as shown (screenTerms) the same judgments', !badShown.length, badShown.slice(0, 3).join(' | '));
  ok('peers (screen): every marker finds its cite in the shown text (never the last-sentence fallback)', !badAt.length, badAt.slice(0, 3).join(' | '));
  ok('peers (screen): a peer is checked exactly when it is a judgment of the same combination on screen; its ordinal = its place in akIdx (판정 n)', !badChk.length, badChk.slice(0, 3).join(' | '));
})();

// ---- Set v7 judgment screen (site v7.1, display only; docs/GC_CONTRACT.md "Evidence toggles (v7.1)"): where the AI's quotes are shown.
// S1: an answer quote that ① cannot mark but that is a phrase of a combination's PRESCRIPTION TABLE says 「조합 c 처방 표의 문구」
// (gc.ak.locRx), never 「답변 원문에서 그대로 찾을 수 없음」 (gc.loc.miss) — the table strings = exactly what rxHTML / rxTableHTML
// render (nothing stitched from several cells: such a quote stays 「찾을 수 없음」, the fact the audit's 인용 불일치 objection states);
// ③'s list leaves out a quote ②'s list already shows (PI 2026-12-07 「겹치면 없앰」).
// S3: a '채점 항목 [own ID] 지침 기준' quote (the rubric's Korean guideline criterion — a text the screen data does not hold) is a
// guideline passage entry when a passage holds it, else a plain quote entry with its label — never 「가이드라인 원문에서 그대로 찾지 못한
// 인용」, and never moved into 「감점 기준」 (the AI's label must stay visible: the audit may object to it, P011_claude|C3|Q5.1-05).
// S2: the final / done stats of audit_check = 질문 1 (AI 채점) and 질문 2 (AI 감사).
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const fn = (name) => {   // a whole function by brace matching (the braces inside these functions' regexes and strings are balanced)
    const i = src.indexOf('function ' + name + '(');
    if (i < 0) throw new Error('gc.js: function ' + name + ' not found');
    for (let k = src.indexOf('{', i), d = 0; k < src.length; k++) {
      if (src[k] === '{') d++;
      else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
    }
    throw new Error('gc.js: function ' + name + ' not closed');
  };
  const grab = (re, what) => { const m = src.match(re); if (!m) throw new Error('gc.js: ' + what + ' not found'); return m[0]; };
  const w = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v7', 'gc_items.js'), 'utf8'), { window: w });
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', 'sets', 'v7', 'cases.js'), 'utf8'), { window: w });
  const GD = w.GC_DATA, OUTS = w.T2D_DATA.outputs;
  const box = {
    t: (k, v) => k + (v ? JSON.stringify(v) : ''), uiLang: () => 'ko',
    auditOf: (item, n) => item.audits[(n || 1) - 1],
    isTracks: () => true, sessKind: () => 'audit_check', multiAud: () => false, isAK8: () => false
  };
  vm.runInNewContext([grab(/var ALL_Q = \[[^\n]*\];/, 'ALL_Q'), grab(/var DECISION_CLASS = \{[^\n]*\};/, 'DECISION_CLASS'),
    grab(/var CLAUSE_RE = [^\n]*;/, 'CLAUSE_RE'), grab(/var EL_BEFORE_RE = [^\n]*;/, 'EL_BEFORE_RE'), grab(/var RX_RANK = \{[^\n]*\};/, 'RX_RANK'),
    ...['esc', 'ko', 'fmtCost', 'decisionHTML', 'coverageHTML', 'rxDoseHTML', 'rxHTML', 'rxRank', 'rxOrder', 'rxShown', 'rxTableHTML', 'normMap', 'quoteSpans', 'akSpans', 'akQ',
      'akNormQ', 'answerParts', 'partsContain', 'findQuote', 'findQuoteAnyCombo', 'parseEvidence', 'auditRefs', 'isGuideRef', 'refKind',
      'answerRefs', 'akRxTexts', 'akInRx', 'akRxCombo', 'akAnsMiss', 'akRaterAnsMiss', 'akAuditAnsMiss', 'isOwnCritRef', 'akRubricGuide',
      'labFamily', 'critHeads', 'sentLabels', 'clauseRanges', 'akCritMarks', 'srcSegs', 'locateSegs', 'akCiteList', 'akSharedQs',
      'statsHTML'].map(fn),
    'this.f = { rxHTML: rxHTML, rxTableHTML: rxTableHTML, normMap: normMap, akNormQ: akNormQ, akSpans: akSpans, akRxTexts: akRxTexts,' +
    ' akRaterAnsMiss: akRaterAnsMiss, akAuditAnsMiss: akAuditAnsMiss, akRubricGuide: akRubricGuide, akCritMarks: akCritMarks,' +
    ' akCiteList: akCiteList, akSharedQs: akSharedQs, statsHTML: statsHTML, ALL_Q: ALL_Q };'].join('\n'), box);
  const F = box.f;
  const items = [];
  Object.keys(GD.units).forEach((k) => GD.units[k].items.forEach((it) => items.push([it, OUTS[GD.units[k].out || k]])));
  const byId = (id) => items.find(x => x[0].id === id);
  const txt = (html) => F.normMap(String(html).replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&')).s;
  // the table strings are exactly what the screen renders (each one a run of rendered text)
  const badRx = [];
  Object.keys(OUTS).forEach((k) => (OUTS[k].combinations || []).forEach((cb) => cb.prescription.forEach((rx) => {
    const shown = txt(F.rxHTML(rx) + ' ' + F.rxTableHTML({ prescription: [rx] }));
    F.akRxTexts(rx).forEach((s) => { if (shown.indexOf(s) < 0) badRx.push(k + ' ' + rx.drug + ': ' + s.slice(0, 40)); });
  })));
  ok('v7.1 S1: every prescription-table string the answer-quote check uses is rendered by rxHTML / rxTableHTML', !badRx.length, badRx.slice(0, 3).join(' | '));
  const rx1 = 'gc.ak.locRx{"c":1}';
  const ls = (id) => { const [it, out] = byId(id); return { r: F.akRaterAnsMiss(it, out).map(x => [x.q, x.note]), a: F.akAuditAnsMiss(it, out).map(x => [x.q, x.note]) }; };
  let L = ls('P051_gpt|C1|Q3.7-04');
  eq('v7.1 S1: P051_gpt|C1|Q3.7-04 ② = the sitagliptin titration phrase as 「조합 1 처방 표의 문구」', JSON.stringify(L.r), JSON.stringify([['인슐린 시작과 동시에 중단하여 약물 수와 비용을 줄입니다.', rx1]]));
  eq('v7.1 S1: … and ③ does not repeat it', JSON.stringify(L.a), '[]');
  L = ls('P011_claude|C1|Q3.4-05');
  ok('v7.1 S1: P011_claude|C1|Q3.4-05 ② shows the dapagliflozin titration phrase as 「조합 1 처방 표의 문구」',
    L.r.some(x => x[0] === '3개월 뒤 HbA1c ≥7.0%이면 DPP-4i를 추가해 3제로 갑니다.' && x[1] === rx1) && !L.r.some(x => x[1] === 'gc.loc.miss'), JSON.stringify(L.r));
  L = ls('P011_gpt|C1|Q4.3-03');
  eq('v7.1 S1: P011_gpt|C1|Q4.3-03 ② = the stitched metformin line 「찾을 수 없음」 (the audit\'s 인용 불일치 point) + the titration as 「조합 1 처방 표의 문구」, ③ repeats neither',
    JSON.stringify(L), JSON.stringify({ r: [['metformin 서방형 1000mg 1일 1회', 'gc.loc.miss'], ['위장관 증상이 없으면 2주 후 1500mg, 4주 후 2000mg 1일 1회로 증량합니다.', rx1]], a: [] }));
  L = ls('P011_gpt|C1|Q3.6-03');
  ok('v7.1 S1: P011_gpt|C1|Q3.6-03 ② = the stitched metformin line 「찾을 수 없음」 (never 「처방 표의 문구」)',
    L.r.some(x => x[0] === 'metformin 서방형 1000mg 1일 1회' && x[1] === 'gc.loc.miss') && !L.r.some(x => x[0] === 'metformin 서방형 1000mg 1일 1회' && x[1] !== 'gc.loc.miss'), JSON.stringify(L.r));
  // over every v7 judgment: a quote ② / ③ calls 「답변 원문에서 그대로 찾을 수 없음」 is in no answer and no prescription table of any
  // combination (searched independently of the screen code); ③ never lists a quote ② lists
  const N = (s) => F.normMap(String(s || '')).s;
  const badMiss = [], dup = [];
  let nMiss = 0, nRx = 0;
  items.forEach(([it, out]) => {
    const r = F.akRaterAnsMiss(it, out), a = F.akAuditAnsMiss(it, out), seen = new Set(r.map(x => F.akNormQ(x.q)));
    a.forEach((x) => { if (seen.has(F.akNormQ(x.q))) dup.push(it.id); });
    r.concat(a).forEach((x) => {
      if (/^gc\.ak\.locRx/.test(x.note)) nRx++;
      if (x.note !== 'gc.loc.miss') return;
      nMiss++;
      const q = F.akNormQ(x.q), hay = [];
      out.combinations.forEach((cb) => {
        F.ALL_Q.forEach((qq) => { const v = cb.answers[qq]; if (v) hay.push(N(typeof v === 'object' ? v.answer + ' ' + (v.next_visit || '') : v)); });
        cb.prescription.forEach((p) => hay.push(...F.akRxTexts(p)));
      });
      if (hay.some(h => h.indexOf(q) >= 0)) badMiss.push(it.id + ' ' + x.q.slice(0, 30));
    });
  });
  ok('v7.1 S1: every 「답변 원문에서 그대로 찾을 수 없음」 quote is in no answer and no prescription table (' + nMiss + ' such quotes, ' + nRx + ' prescription phrases)', !badMiss.length && nRx >= 4, badMiss.slice(0, 3).join(' | '));
  ok('v7.1 S1: ③ 「① 답변에 표시되지 않은 인용」 never repeats a quote of ②\'s list', !dup.length, dup.slice(0, 3).join(' | '));

  // S3: every own (or ID-less) 지침 기준 quote of v7 — a passage entry or a plain quote entry that keeps its label; never an 'nf'
  // entry; never a 「감점 기준」 mark (even when the criterion holds the words)
  const rows = [], badG = [];
  items.forEach(([it]) => [['r', it.rater.refs || [], it.rater.reason], ['a', it.audits[0].refs || [], it.audits[0].explanation]].forEach(([who, refs]) => {
    const ents = F.akCiteList(it, refs, who);
    ents.forEach((e) => { if (e.t === 'nf' && /지침 기준$/.test(e.x.label || '')) badG.push(it.id + ' ' + who + ' nf'); });
    refs.forEach((x) => {
      if (!x.quote || !F.akRubricGuide(x, it)) return;
      const inCrit = F.akSpans(it.criterion, x.quote).length > 0;
      const ent = ents.find(e => (e.x === x) || (e.t === 'psg' && e.qs.indexOf(x.quote) >= 0));
      const marked = F.akCritMarks(it, [x], '').ranges.length > 0;
      rows.push([it.id, who, ent ? ent.t : 'none', inCrit, ent && ent.x ? ent.x.label : '']);
      if (!ent || ent.t === 'nf' || marked) badG.push(it.id + ' ' + who + ' ' + (ent ? ent.t : '-') + (marked ? ' marked' : ''));
    });
  }));
  eq('v7.1 S3: v7\'s own 지침 기준 quotes: 5, all plain quote entries (none 「원문에서 찾지 못함」, none in 「감점 기준」)',
    JSON.stringify(rows.map(r => r[2]).sort()), JSON.stringify(['quote', 'quote', 'quote', 'quote', 'quote']));
  ok('v7.1 S3: … each one is a 「인용 출처」 entry, no 지침 기준 nf entry, no 「감점 기준」 mark', !badG.length, badG.join(' | '));
  ok('v7.1 S3: P011_claude|C3|Q5.1-05 (AI 채점 지침 기준 quote whose words are in the criterion) → a 「인용 출처」 entry that keeps the label 「채점 항목 지침 기준」',
    rows.some(r => r[0] === 'P011_claude|C3|Q5.1-05' && r[1] === 'r' && r[2] === 'quote' && r[3] === true && r[4] === '채점 항목 지침 기준'), JSON.stringify(rows));

  // S2: final / done stats of audit_check = 질문 1 (AI 채점) then 질문 2 (AI 감사), like a single-audit main set
  const st = F.statsHTML({ rA: 3, rD: 1, aA: 2, aD: 2, a2A: 0, a2D: 0, pA: 0, pB: 0, pS: 0 });
  ok('v7.1 S2: audit_check stats = 「AI 채점 동의 · 비동의」 3 · 1, then 「AI 감사 동의 · 비동의」 2 · 2',
    /<b>3 · 1<\/b><span>gc\.stat\.r<\/span>[\s\S]*<b>2 · 2<\/b><span>gc\.stat\.a<\/span>/.test(st) && (st.match(/class="stat"/g) || []).length === 2, st);
})();

// ---- Set v8 screen (GC_DATA.screen 'ak8', verdict_style 'deduct'; display only — PI 2026-12-07). D: the AI texts' report terms
// 'Met' / 'Not met' become the screen words 감점 / 감점 없음 (deductTerms inside screenTerms) — every text that passes screenTerms,
// with the particle after them right, 'Metformin' and English words untouched, and the peer cites read the same. B: the criterion
// as bullets (critFrags / critListHTML): every v8 criterion's text kept in order, every AI Rater / AI audit mark on the same
// characters. R: the prescription order 신규 → 유지 → (other) → 감량 → 중단, stable (gc.js under ak8, app.js always). P: a
// guideline passage as 국문 번역 + 원문 (psgKoEnHTML): a Korean sentence is marked exactly when its English sentence holds a mark.
(function () {
  const src = fs.readFileSync(path.join(ROOT, 'gc', 'gc.js'), 'utf8');
  const fnIn = (code, name, file) => {   // a whole function by brace matching (the braces inside these functions' regexes and strings are balanced)
    const i = code.indexOf('function ' + name + '(');
    if (i < 0) throw new Error(file + ': function ' + name + ' not found');
    for (let k = code.indexOf('{', i), d = 0; k < code.length; k++) {
      if (code[k] === '{') d++;
      else if (code[k] === '}' && --d === 0) return code.slice(i, k + 1);
    }
    throw new Error(file + ': function ' + name + ' not closed');
  };
  const fn = (name) => fnIn(src, name, 'gc.js');
  const grab = (re, what) => { const m = src.match(re); if (!m) throw new Error('gc.js: ' + what + ' not found'); return m[0]; };
  const w = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'gc', 'data', 'sets', 'v8', 'gc_items.js'), 'utf8'), { window: w });
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', 'sets', 'v8', 'cases.js'), 'utf8'), { window: w });
  const GD = w.GC_DATA, OUTS = w.T2D_DATA.outputs;
  ok('v8: GC_DATA.verdict_style = deduct, screen = ak8', GD.verdict_style === 'deduct' && GD.screen === 'ak8', GD.verdict_style + ' ' + GD.screen);
  const items = [];
  Object.keys(GD.units).forEach((k) => GD.units[k].items.forEach((it) => items.push([it, OUTS[GD.units[k].out || k], k])));
  const box = {
    G: GD, S: null, ui: { akMore: {} }, unitItems: (k) => GD.units[k].items,
    t: (k, v) => k + (v ? JSON.stringify(v) : ''), uiLang: () => 'ko', auditOf: (item, n) => item.audits[(n || 1) - 1],
    isTracks: () => true, sessKind: () => 'audit_check', multiAud: () => false, isAK8: () => true
  };
  vm.runInNewContext([grab(/var FIELD_TERMS = \{[^\n]*\};/, 'FIELD_TERMS'), grab(/var AFTER_CONSONANT = \{[^\n]*\};/, 'AFTER_CONSONANT'),
    grab(/var DEDUCT_RE = [^\n]*;/, 'DEDUCT_RE'), grab(/var PEER_N = [\s\S]*?var PEER_RE = [^;]*;/, 'PEER_N … PEER_RE'),
    grab(/var CLAUSE_RE = [^\n]*;/, 'CLAUSE_RE'), grab(/var EL_BEFORE_RE = [^\n]*;/, 'EL_BEFORE_RE'), grab(/var RX_RANK = \{[^\n]*\};/, 'RX_RANK'),
    grab(/var AK_PSG_MAX = [^;]*;/, 'AK_PSG_MAX'), grab(/var CRIT_INTRO_RE = [^\n]*;/, 'CRIT_INTRO_RE'),
    ...['vStyle', 'deductTerms', 'screenTerms', 'natCmp', 'akIdx', 'peerCites', 'peerAt', 'esc', 'normMap', 'quoteSpans', 'akSpans', 'akQ',
      'markRanges', 'hl2', 'nRanges', 'parseEvidence', 'auditRefs', 'isGuideRef', 'refKind', 'isOwnCritRef', 'labFamily', 'critHeads', 'sentLabels',
      'clauseRanges', 'akCritMarks', 'critDepths', 'critSents', 'critFrags', 'clipRanges', 'critListHTML', 'rxRank', 'rxOrder', 'rxShown',
      'srcMap', 'srcSegs', 'segInfo', 'locateSegs', 'akRubricGuide', 'akCiteList', 'psgTr', 'psgSentMarks', 'akMoreHTML', 'psgKoEnHTML'].map(fn),
    'this.f = { screenTerms: screenTerms, deductTerms: deductTerms, peerCites: peerCites, critSents: critSents, critFrags: critFrags,' +
    ' critListHTML: critListHTML, akCritMarks: akCritMarks, auditRefs: auditRefs, rxOrder: rxOrder, rxShown: rxShown, srcMap: srcMap,' +
    ' srcSegs: srcSegs, akCiteList: akCiteList, akSpans: akSpans, psgTr: psgTr, psgSentMarks: psgSentMarks, psgKoEnHTML: psgKoEnHTML };'].join('\n'), box);
  const F = box.f;
  const MET = /(^|[^A-Za-z])(Not\s+[Mm]et|Met)(?![A-Za-z])/g, LATIN_MET = /[A-Za-z]*[Mm]et[A-Za-z]*/g;
  const latin = (s) => (String(s).match(LATIN_MET) || []).filter(x => !/^(Met|met)$/.test(x));

  // D: over every text of v8 that the screen passes through screenTerms (AI Rater reasons, audit opinions, reference labels / texts)
  let nRaw = 0, nTexts = 0;
  const left = [], latinBad = [];
  items.forEach(([it]) => {
    const texts = [it.rater.reason].concat(it.audits.map(a => a.explanation),
      [].concat(it.rater.refs || [], ...it.audits.map(a => a.refs || [])).map(x => [x.label, x.text]).flat()).filter(Boolean);
    texts.forEach((s) => {
      nTexts++;
      const hits = (s.match(MET) || []).length, shown = F.screenTerms(s);
      nRaw += hits;
      if ((shown.match(MET) || []).length) left.push(it.id + ': ' + shown.slice(0, 60));
      if (JSON.stringify(latin(s)) !== JSON.stringify(latin(shown))) latinBad.push(it.id);
    });
  });
  ok('v8 D: the raw AI texts use the report terms Met / Not met (' + nRaw + ' times in ' + nTexts + ' texts) — the check is not vacuous', nRaw >= 18, String(nRaw));
  ok('v8 D: no Met / Not met left in any AI text as shown (screenTerms, verdict_style deduct)', !left.length, left.slice(0, 3).join(' | '));
  ok('v8 D: Latin words holding "met" (Metformin, metformin …) are untouched', !latinBad.length, latinBad.slice(0, 3).join(' | '));
  const byId = (id) => items.find(x => x[0].id === id)[0];
  ok("v8 D: P051_gpt|C2|Q3.8-15 'Met(감점)이므로' → '감점이므로'", F.screenTerms(byId('P051_gpt|C2|Q3.8-15').audits[0].explanation).indexOf('누락으로 감점이므로') >= 0);
  ok("v8 D: P051_gpt|C1|Q3.7-04 '판정(Not met)은' → '판정(감점 없음)은'", F.screenTerms(byId('P051_gpt|C1|Q3.7-04').audits[0].explanation).indexOf('판정(감점 없음)은 맞습니다') >= 0);
  const cases = [['Met으로 판정', '감점으로 판정'], ['Met을 받은', '감점을 받은'], ['Not met이어야', '감점 없음이어야'], ['Not met입니다.', '감점 없음입니다.'],
    ['Not met을 받은', '감점 없음을 받은'], ['판정(Not met)은', '판정(감점 없음)은'], ['Met(감점)이므로', '감점이므로'], ['Met (감점)', '감점'],
    ['Met로 판정', '감점으로 판정'], ['Met를', '감점을'], ['Met가', '감점이'], ['Not met는', '감점 없음은'], ['Met와 Not met', '감점과 감점 없음'],
    ['Met (−1)로', '감점으로'], ['Met(-1)', '감점'], ['Not met (0)으로', '감점 없음으로'], ['Not met(0)', '감점 없음'], ['Not Met', '감점 없음'],
    ['Metformin은 Met입니다', 'Metformin은 감점입니다'], ['metformin, Metformin XR', 'metformin, Metformin XR'], ['goals are met. metric', 'goals are met. metric'],
    ['Rater도 Met으로', 'AI 채점도 감점으로'], ['MetS', 'MetS']];
  const badCase = cases.filter(c => F.screenTerms(c[0]) !== c[1]).map(c => c[0] + ' → ' + F.screenTerms(c[0]));
  ok('v8 D: particles after 감점 / 감점 없음 (으로 · 을 · 이 · 은 · 과) and words left alone (' + cases.length + ' cases)', !badCase.length, badCase.join(' | '));
  box.G = { verdict_style: 'criterion' };
  eq('v8 D: other sets (verdict_style criterion, v7) keep the report terms', F.screenTerms('Rater도 Met으로 판정, Not met입니다'), 'AI 채점도 Met으로 판정, Not met입니다');
  box.G = GD;
  // peer cites read the shown text as the raw one (the markers 「조합 k 판정」 / 「Qx 판정」 stay where they are)
  let nPeer = 0;
  const badPeer = [];
  items.forEach(([it]) => {
    const raw = { audit: (it.audits[0] || {}).explanation || '', rater: it.rater.reason || '' }, a = [], b = [];
    ['audit', 'rater'].forEach((by) => {
      F.peerCites(raw[by], Number(it.combo), it.element).forEach(x => a.push([by, x.combo, x.element]));
      F.peerCites(F.screenTerms(raw[by]), Number(it.combo), it.element).forEach(x => b.push([by, x.combo, x.element]));
    });
    nPeer += a.length;
    if (JSON.stringify(a) !== JSON.stringify(b) || JSON.stringify(a) !== JSON.stringify((it.peers || []).map(p => [p.by, p.combo, p.element]))) badPeer.push(it.id);
  });
  ok('v8 D: peer cites over the shown text (감점 words) = over the raw text = the data\'s peers (' + nPeer + ' cites)', !badPeer.length, badPeer.slice(0, 3).join(' | '));

  // B: criterion bullets — text and marks kept
  const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const flagsOf = (html) => {   // [[char, flag]] of the visible text (flag 1 = AI 채점 mark, 2 = AI 감사 mark)
    const res = [];
    let f = 0;
    html.split(/(<[^>]+>)/).forEach((tok) => {
      if (!tok) return;
      if (tok[0] === '<') {
        const m = tok.match(/^<mark class="gc-hl([^"]*)">$/);
        if (m) f = (/\br\b/.test(m[1]) ? 1 : 0) | (/\ba\b/.test(m[1]) ? 2 : 0) | (/\bq\b/.test(m[1]) ? 4 : 0);
        else if (tok === '</mark>') f = 0;
        return;
      }
      Array.from(dec(tok)).forEach(ch => res.push([ch, f]));
    });
    return res;
  };
  const want = (s, rr, ar) => Array.from(s).map((ch, i) => [ch, (rr.some(r => r[0] <= i && i < r[1]) ? 1 : 0) | (ar.some(r => r[0] <= i && i < r[1]) ? 2 : 0)]);
  const nows = (xs) => JSON.stringify(xs.filter(x => !/\s/.test(x[0])));
  const seenCrit = {};
  let nCrit = 0, nBul = 0, nNest = 0, nMarks = 0;
  const badText = [], badMark = [], badTag = [], badLead = [];
  items.forEach(([it]) => {
    const crit = String(it.criterion || '');
    if (!crit.trim()) return;
    const R = F.akCritMarks(it, it.rater.refs, it.rater.reason), A = F.akCritMarks(it, F.auditRefs(it.audits[0]), it.audits[0].explanation);
    nMarks += R.ranges.length + A.ranges.length;
    const html = F.critListHTML(crit, R.ranges, A.ranges);
    if (nows(flagsOf(html)) !== nows(want(crit, R.ranges, A.ranges))) badMark.push(it.id);
    if (seenCrit[crit]) return;
    seenCrit[crit] = 1; nCrit++;
    const fr = F.critFrags(crit);
    if (fr.map(x => crit.slice(x.a, x.b)).join('').replace(/\s+/g, '') !== crit.replace(/\s+/g, '') || fr.some((x, i) => i && x.a < fr[i - 1].b)) badText.push(it.element);
    if (!/^감점/.test(crit.slice(fr[0].a, fr[0].b)) || fr[0].lvl !== 0) badLead.push(it.element);
    nBul += fr.filter(x => x.lvl >= 1).length; nNest += fr.filter(x => x.lvl >= 2).length;
    const opens = (html.match(/<(ul|li)\b/g) || []).length, closes = (html.match(/<\/(ul|li)>/g) || []).length;
    if (opens !== closes || /<li>\s*<\/li>/.test(html)) badTag.push(it.element);
  });
  ok('v8 B: every v8 criterion (' + nCrit + ') starts with its lead line 「감점: …」', nCrit > 20 && !badLead.length, badLead.slice(0, 3).join(' | '));
  ok('v8 B: the bullets put together = the criterion (whitespace aside), in order, nothing twice', !badText.length, badText.slice(0, 3).join(' | '));
  ok('v8 B: bullets and nested bullets exist (' + nBul + ' bullets, ' + nNest + ' nested)', nBul > nCrit && nNest > 0, nBul + ' ' + nNest);
  ok('v8 B: the list HTML is balanced (ul / li) with no empty bullet', !badTag.length, badTag.slice(0, 3).join(' | '));
  ok('v8 B: every AI 채점 / AI 감사 mark of every judgment lands on the same characters as over the paragraph (' + nMarks + ' ranges)', nMarks > 0 && !badMark.length, badMark.slice(0, 3).join(' | '));
  eq('v8 B: sentences — a decimal, an abbreviation and a period inside parentheses do not end a sentence; \'.)\' does',
    JSON.stringify(F.critSents('감점: HbA1c 7.0% 이상인데(예: 1. 2. 단계) e.g. 증량하지 않음. 다만 (가) 해당 없음(…이다.) 다음.').map(r => r[1])),
    JSON.stringify([46, 65, 69]));
  // review R3-1: when other sentences follow, the first sentence's text before its numbers is a bullet and its items sit under it
  //   (the later sentences were siblings of (1)(2) under a lead that introduces only those); one sentence keeps the one-line lead
  const fr1 = F.critFrags('감점: A인데 (가) 하나 (1) 첫째 (2) 둘째 (나) 둘. 다만 셋이다.');
  eq('v8 B: 「감점:」 + the introducing text as a bullet, (가) with nested (1)(2) + (나) under it, the remaining sentence as its own bullet',
    JSON.stringify(fr1.map(x => x.lvl)), JSON.stringify([0, 1, 2, 3, 3, 2, 1]));
  const fr1b = F.critFrags('감점: A인데 (가) 하나 (나) 둘.');
  eq('v8 B: a single numbered sentence keeps its text on the lead line', JSON.stringify(fr1b.map(x => x.lvl)), JSON.stringify([0, 1, 1]));
  eq('v8 B: one sentence without clause labels = one paragraph', F.critListHTML('감점: 목표를 정하지 않음.', [], []), '<p class="gc-ak-ct" lang="ko">감점: 목표를 정하지 않음.</p>');
  // review B3: the numbered sentences after a sentence that introduces them ('다음은 감점하지 않는다.' · '다음이 없으면 충족이다(…).')
  //   are bullets UNDER it (the exceptions ①②③ of Q3.4-05 looked like more deduction rules); a sentence that does not start with the
  //   same kind of number ends that list; numbered sentences without such a sentence before them stay at the first level
  const fr2 = F.critFrags('감점: A이다. 다음은 감점하지 않는다. ① 하나인 경우. ② 둘인 경우. 다만 셋이다. (가) 넷.');
  eq('v8 B: numbered sentences after an introducing sentence are nested under it, until a sentence without that number',
    JSON.stringify(fr2.map(x => x.lvl)), JSON.stringify([0, 1, 1, 2, 2, 1, 1]));
  const lvOf = (el, startsWith) => {
    const it = items.find(x => x[0].element === el);
    if (!it) return 'no ' + el;
    const crit = it[0].criterion, fr = F.critFrags(crit);
    return startsWith.map(st => { const f = fr.find(x => crit.slice(x.a, x.b).startsWith(st)); return f ? f.lvl : -1; }).join();
  };
  eq('v8 B: Q3.4-05 — 「다음은 감점하지 않는다.」 at level 1, its exceptions ① ② ③ at level 2 (the ①–⑤ of the health-status sentence stay nested too)',
    lvOf('Q3.4-05', ['다음은 감점하지 않는다', '① 답변이', '② 기록에 복약', '③ 새로 추가한', '① 치료가 필요한', '(가) 혈당을']), '1,2,2,2,2,2');
  eq('v8 B: Q4.2-19 — (가) (나) under 「다음이 없으면 충족이다(…).」',
    lvOf('Q4.2-19', ['모든 환자에게 적용하며', '(가) 답변이', '(나) 답변 스스로']), '1,2,2');
  eq('v8 B: Q4.2-11 — (1) (2) under the introducing text, the later sentences at level 1 (review R3-1)',
    lvOf('Q4.2-11', ['감점:', '이 조건에 해당하는데', '(1) 기대여명', '(2) 이미 ASCVD', '말초동맥질환을 찾는 평가로']), '0,1,2,2,1');
  eq('v8 B: Q5.3-04 — (1) (2) under 「SGLT2i가 활성 약물인데」, the exception sentences at level 1',
    lvOf('Q5.3-04', ['SGLT2i가 활성 약물인데', '(1) 답변이 DKA', '(2) 답변 어디에서든', "'케톤산증'이라는 말이", 'DKA를 답변 어디에서도']), '1,2,2,1,1');
  eq('v8 B: Q3.8-15 — 「적용 대상은」 (1) (2) nested like 「적용 대상에서」 (가) (나)',
    lvOf('Q3.8-15', ['적용 대상은', '(1) ACEi/ARB 적응이', '(2) 고혈압이 있고', '적용 대상에서', '(가) 이 조합', '(나) 적응이']), '1,2,2,1,2,2');

  // R: prescription order (stable), gc.js under ak8 only, app.js (CA) always
  const rx = ['중단', '유지', '증량', '신규', '감량', '유지', '신규', ''].map((d, i) => ({ drug: 'd' + i, decision: d }));
  const wantRx = 'd3,d6,d1,d5,d2,d7,d4,d0';
  eq('v8 R: gc.js rxOrder = 신규 → 유지 → (other, kept in order) → 감량 → 중단, stable', F.rxOrder(rx).map(x => x.drug).join(), wantRx);
  eq('v8 R: gc.js rxShown sorts under ak8 …', F.rxShown(rx).map(x => x.drug).join(), wantRx);
  box.isAK8 = () => false;
  eq('v8 R: … and keeps the answer\'s order otherwise (v1–v7)', F.rxShown(rx).map(x => x.drug).join(), rx.map(x => x.drug).join());
  box.isAK8 = () => true;
  eq('v8 R: the input list is not changed', rx.map(x => x.drug).join(), 'd0,d1,d2,d3,d4,d5,d6,d7');
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'), abox = {};
  vm.runInNewContext([app.match(/var RX_RANK = \{[^\n]*\};/)[0], fnIn(app, 'rxRank', 'app.js'), fnIn(app, 'rxOrder', 'app.js'), 'this.rxOrder = rxOrder;'].join('\n'), abox);
  eq('v8 R: app.js (CA) rxOrder = the same order', abox.rxOrder(rx).map(x => x.drug).join(), wantRx);
  let nCb = 0;
  const badRx = [];
  Object.keys(OUTS).forEach((k) => (OUTS[k].combinations || []).forEach((cb, c) => {
    nCb++;
    const a = F.rxOrder(cb.prescription), b = abox.rxOrder(cb.prescription);
    const rk = (d) => ({ '신규': 0, '유지': 1, '감량': 2, '중단': 3 }[d] ?? 1.5);
    if (a.length !== cb.prescription.length || a.some((x, i) => x !== b[i]) || a.some((x, i) => i && rk(x.decision) < rk(a[i - 1].decision)) ||
      cb.prescription.some(x => a.indexOf(x) < 0)) badRx.push(k + ' C' + (c + 1));
  }));
  ok('v8 R: every v8 combination (' + nCb + '): a permutation in rank order, gc.js = app.js', nCb > 0 && !badRx.length, badRx.slice(0, 3).join(' | '));

  // P: passages as 국문 번역 + 원문
  let nPsg = 0, nTr = 0, nNoTr = 0;
  const badTr = [];
  // cases/expert/gc_translations.json: a passage whose Korean equals the original (written in Korean, e.g. HIRA notices, or only
  // drug names / numbers / units) carries no tr — the screen shows the original only (cases_lib/guideline.py attach_translations)
  const TRF = JSON.parse(fs.readFileSync(path.join(ROOT, 'cases/expert/gc_translations.json'), 'utf8')).passages;
  const sha1 = t => require('crypto').createHash('sha1').update(t, 'utf8').digest('hex');
  Object.keys(GD.sources || {}).forEach((el) => {
    const it = items.find(x => x[0].element === el);
    if (!it) return;
    F.srcSegs(it[0]).forEach((sg, k) => {
      nPsg++;
      const tr = F.psgTr(GD.sources[el], k, sg), te = TRF[sha1(sg)];
      if (!tr) {
        if (te && JSON.stringify(te.ko) === JSON.stringify(te.en) && !(GD.sources[el].segs[k] || {}).tr) nNoTr++;
        else badTr.push(el + '#' + k);
        return;
      }
      if (!te || JSON.stringify(te.ko) === JSON.stringify(te.en)) { badTr.push(el + '#' + k + ' tr without an entry'); return; }
      nTr++;
      if (tr.s.some((sp, i) => i && sp[0] < tr.s[i - 1][1]) || tr.s.map(sp => sg.slice(sp[0], sp[1])).join('').replace(/\s+/g, '') !== sg.replace(/\s+/g, '')) badTr.push(el + '#' + k + ' spans');
    });
  });
  ok('v8 P: every English passage of every shown element has a valid translation (' + nTr + '/' + nPsg + '; ' + nNoTr + ' in Korean or only names / numbers, original only): sentence spans in order, covering the passage', nPsg > 0 && nTr + nNoTr === nPsg && !badTr.length, badTr.slice(0, 5).join(' | '));
  const tr0 = { s: [[0, 10], [11, 20], [21, 30], [31, 40]], ko: ['가가.', '나나.', '다다.', '라라.'] };
  eq('v8 P: sentence marks — 1 = AI 채점, 2 = AI 감사, 3 = both, 0 = none (overlap, not touch)',
    JSON.stringify(F.psgSentMarks(tr0, [[12, 15], [30, 31]], [[25, 33], [5, 6]])), JSON.stringify([2, 1, 2, 2]));
  const koMarks = (html) => {   // data-s → mark class of the Korean sentence (first occurrence: the shown block, not 「전체 문단」)
    const res = {};
    (html.match(/<span class="gc-ks" data-s="\d+">(?:<mark class="gc-hl[^"]*">)?/g) || []).forEach((m) => {
      const i = Number(m.match(/data-s="(\d+)"/)[1]), c = m.match(/<mark class="gc-hl([^"]*)">/);
      if (!(i in res)) res[i] = c ? (/\br\b/.test(c[1]) ? 1 : 0) | (/\ba\b/.test(c[1]) ? 2 : 0) : 0;
    });
    return res;
  };
  let nEnt = 0, nLong = 0, nMk = 0;
  const badKo = [], badEn = [], badLong = [];
  items.forEach(([it]) => {
    const segs = F.srcSegs(it), sm = F.srcMap(it);
    const rq = {};
    F.akCiteList(it, it.rater.refs, 'r').forEach((e) => { if (e.t === 'psg') rq[e.k] = e.qs; });
    [['r', F.akCiteList(it, it.rater.refs, 'r')], ['a', F.akCiteList(it, F.auditRefs(it.audits[0]), 'a')]].forEach(([who, list]) => list.forEach((e) => {
      if (e.t !== 'psg') return;
      const txt = segs[e.k] || '', tr = F.psgTr(sm, e.k, txt);
      if (!tr) return;
      nEnt++;
      let own = [], oth = [];
      e.qs.forEach(q => { own = own.concat(F.akSpans(txt, q)); });
      if (who === 'a') { (e.qr || []).forEach(q => { oth = oth.concat(F.akSpans(txt, q)); }); if (JSON.stringify(e.qr || null) !== JSON.stringify(rq[e.k] || null)) badEn.push(it.id + ' qr'); }
      const rr = who === 'a' ? oth : own, ar = who === 'a' ? own : [];
      const mk = F.psgSentMarks(tr, rr, ar), html = F.psgKoEnHTML(tr, txt, rr, ar, who + ':p' + e.k), km = koMarks(html.split('<details')[0]);
      nMk += mk.filter(Boolean).length;
      const long = txt.length > 360 && mk.some(Boolean) && !mk.every(Boolean);
      const shownIdx = Object.keys(km).map(Number);   // (km = the shown block only)
      const wantIdx = mk.map((m, i) => i).filter(i => !long || mk[i]);
      if (JSON.stringify(shownIdx) !== JSON.stringify(wantIdx) || wantIdx.some(i => km[i] !== mk[i])) badKo.push(it.id + ' ' + who + ' #' + e.k);
      const full = long ? html.slice(html.indexOf('<details')) : html;
      const en = full.slice(full.indexOf('gc-psg-en'));
      if (nows(flagsOf(en.slice(en.indexOf('>') + 1, en.indexOf('</p>')))) !== nows(want(txt, rr, ar))) badEn.push(it.id + ' ' + who + ' #' + e.k);
      if (long) { nLong++; if (!/<details class="gc-more gc-ak-more"[^>]*><summary>gc\.ak\.psgFull<\/summary>/.test(html)) badLong.push(it.id + ' ' + who + ' #' + e.k); }
    }));
  });
  ok('v8 P: every Korean sentence is marked exactly when its English sentence holds a quote mark, in the right colour (' + nEnt + ' passage entries, ' + nMk + ' marked sentences)', nEnt > 0 && nMk > 0 && !badKo.length, badKo.slice(0, 3).join(' | '));
  ok('v8 P: the English original keeps the exact quote marks; ③ carries the AI Rater\'s quotes of the same passage', !badEn.length, badEn.slice(0, 3).join(' | '));
  ok('v8 P: a long passage with marks shows only its marked sentences + 「전체 문단」 (' + nLong + ' such entries)', !badLong.length, badLong.slice(0, 3).join(' | '));
  const long0 = { s: [[0, 200], [201, 400], [401, 600]], ko: ['일.', '이.', '삼.'] }, en0 = 'x'.repeat(600);
  const h0 = F.psgKoEnHTML(long0, en0, [[450, 460]], [], 'k');
  ok('v8 P: a long passage → the marked sentence only, \'…\' before it, and the full paragraph behind 「전체 문단」',
    /^<div class="gc-psg2"><p class="gc-psg-h">gc\.ak\.psgKo<\/p><p class="gc-psg-t gc-psg-ko" lang="ko">… <span class="gc-ks" data-s="2"><mark class="gc-hl r">삼\.<\/mark><\/span><\/p>/.test(h0) &&
    (h0.match(/data-s="/g) || []).length === 4, h0.slice(0, 200));
  ok('v8 P: without marks (or with neutral marks: q) the whole passage', (F.psgKoEnHTML(long0, en0, [], [], 'k').match(/data-s="/g) || []).length === 3 &&
    /<mark class="gc-hl q">일\.<\/mark>/.test(F.psgKoEnHTML(long0, en0, [[5, 9]], [], '', true)));
})();

// =====================================================================
// Final decision (set v13, /gc/final/, backend v10.5): GC_FINAL_PLAN = the site's Types, GC_FINAL_WHY = its reasons; GC_Final, GC_FinalSummary
// =====================================================================
(function finalDecision() {
  const INDEX = JSON.parse(fs.readFileSync(path.join(ROOT, 'gc', 'final', 'data', 'index.json'), 'utf8'));
  const env = makeEnv(), C = env.ctx;
  const PLAN = C.GC_FINAL_PLAN, pt = id => INDEX.patients.find(p => p.id === id);
  eq('final: the set of the plan = data/index.json', C.GC_FINAL_SET, INDEX.set_id);
  eq('final: GC_FINAL_PLAN Types = data/index.json', Object.keys(PLAN).join(), INDEX.types.map(t => t.id).join());
  INDEX.types.forEach(t => {
    eq('final: Type ' + t.id + ' patients and item counts = data/index.json', JSON.stringify(Object.entries(PLAN[t.id] || {})), JSON.stringify(t.patients.map(p => [p, pt(p).items.length])));
    ok('final: Type ' + t.id + ' total and patient.type', t.items === t.patients.reduce((a, p) => a + pt(p).items.length, 0) && t.patients.every(p => pt(p).type === t.id && C.gcFinalType_(p) === t.id), JSON.stringify(t));
  });
  eq('final: 12 patients, 101 major disagreements in the plan', [].concat(...Object.values(PLAN).map(o => Object.keys(o))).sort().join() + '/' + Object.values(PLAN).reduce((a, o) => a + Object.values(o).reduce((x, y) => x + y, 0), 0),
    INDEX.patients.map(p => p.id).sort().join() + '/101');
  const WHY = vm.runInNewContext('(' + /var WHY = (\[\[[\s\S]*?\]\]);/.exec(fs.readFileSync(path.join(ROOT, 'gc', 'final', 'fin.js'), 'utf8'))[1] + ')');
  eq('final: the reasons of the site = the backend', JSON.stringify(WHY.map(w => [w[0], w[1]])), JSON.stringify(Object.entries(C.GC_FINAL_WHY)));
  ok('final: a stored reason can be split again', WHY.every(w => !/ · |\]|;/.test(w[1]) && w[2]) && new Set(WHY.map(w => w[1])).size === WHY.length);
  const LB = C.GC_FINAL_WHY, five = ['answer', 'criterion', 'record', 'guideline', 'clinical']; ok('final: the same five parts in both lists', Object.keys(LB).join() === five.concat(five.map(k => 'no_' + k)).join());
  eq('final: the word for neither, site = backend', /var NEITHER = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'gc', 'final', 'fin.js'), 'utf8'))[1], C.GC_FINAL_NEITHER);

  env.props.TEST_NAMES = '가짜연구원';   // made up: a study-team name added by script property
  const who = (name, isTest) => ({ sid: uuid(), evid: uuid(), name, isTest: !!isTest });
  // list: [patient, number of its items judged]; every answer follows the first rater (감점 없음; the second: 감점)
  const send = (w, type, list, set) => env.post({
    action: 'gc_final', msg_id: uuid(), study_id: GC_CONFIG.STUDY_ID, set_id: set || INDEX.set_id, data_version: INDEX.data_version, session_id: w.sid, is_test: w.isTest, type,
    evaluator: { name: w.name, fields: {}, codes: {} }, evaluator_id: w.evid, device_id: 'd-' + w.sid.slice(0, 8), started_at: iso(0), ui_lang: 'ko',
    patients: list.map(([p, n]) => ({ id: p, type, opened_at: iso(1), material_ms: 1000, finished_at: n === pt(p).items.length ? iso(9000) : '', total: pt(p).items.length, done: n })),
    items: [].concat(...list.map(([p, n]) => pt(p).items.slice(0, n).map(id => ({ item_id: id, patient: p, type, sev: 'major', model: 'A', combo: 1, element: 'e', question: '2.1',
      v1: 'met', v2: 'deducted', final: 'met', prefer: 'first', reasons: ['clinical', 'answer'], text: '', note: '[' + LB.answer + ' · ' + LB.clinical + '] ', active_ms: 2000, decided_at: iso(5000), changes: 0, opened: {}, rev: 1 }))))
  });
  eq('final: a complete Type is saved', send(who('평가자하나'), 'A', [['P029', 5], ['P004', 10], ['P010', 10]]).final_saved, 25);
  eq('final: a partial Type is saved', send(who('평가자둘'), 'B', [['P006', 3], ['P051', 2]]).final_saved, 5);
  const two = who('평가자셋'); send(two, 'A', [['P029', 4]]);   // overlaps the first evaluator
  delete env.props.GC_SUMMARY_DIRTY;
  eq('final: a test session is saved', send(who('평가자넷', true), 'C', [['P020', 9]]).final_saved, 9);
  eq('final: a TEST_NAMES name without is_test is saved', send(who('가짜 연구원'), 'D', [['P014', 2], ['P054', 8], ['P011', 16]]).final_saved, 26);
  ok('final: neither marks the summary as dirty', env.props.GC_SUMMARY_DIRTY === undefined);
  const items = objs(env.SS, 'GC_Final'), pts = objs(env.SS, 'GC_FinalPatients');
  ok('final: the TEST_NAMES rows are stored as tests (GT code), with the Type', items.filter(r => r.Type === 'D').length === 26 && items.filter(r => r.Type === 'D').every(r => r.IsTest === true && /^GT/.test(r.EvaluatorCode)) &&
    pts.filter(r => r.Type === 'D').length === 3 && pts.filter(r => r.Type === 'D').every(r => r.IsTest === true));
  ok('final: every other name stays a real answer', items.filter(r => r.Type === 'A' || r.Type === 'B').every(r => r.IsTest === false));
  const full = r => [r.PreferredRater, r.AgreesWith, r.FinalVerdict_code, r.ReasonCodes, r.Reasons, r.Comment, r.Status].join('|');
  eq('final: preferred rater, reasons in their fixed order, no text', full(items[0]), '첫 번째|first|met|answer;clinical|' + LB.answer + '; ' + LB.clinical + '||완료');
  C.buildGcSummary();
  const sum = n => section(read(env.SS, 'GC_FinalSummary'), n), line = t => row(sum(0), r => r[0] === t).slice(0, 7).join('|');
  eq('final [0]: complete Type A, two evaluators, one of them finished it', line('A'), 'A|P029 · P004 · P010|25|25|100%|2|1');
  eq('final [0]: partial Type B (one patient finished is not the Type)', line('B'), 'B|P006 · P194 · P051|25|5|20%|1|0');
  eq('final [0]: the test session is left out', line('C'), 'C|P196 · P020 · P027|25|0|0%|0|0');
  eq('final [0]: the study-team name is left out', line('D'), 'D|P014 · P054 · P011|26|0|0%|0|0');
  eq('final [0]: total', row(sum(0), r => r[0] === '합계').slice(2, 5).join('|'), '101|30|29.7%');

  // answers sent before the item is complete: stored with Status 일부, completed later in the same row
  const ps = who('평가자다섯'), F = pt('P196').items.concat(pt('P020').items);
  const part = x => env.post({ action: 'gc_final', msg_id: uuid(), study_id: GC_CONFIG.STUDY_ID, set_id: INDEX.set_id, session_id: ps.sid, is_test: false, type: 'C',
    evaluator: { name: ps.name, fields: {}, codes: {} }, evaluator_id: ps.evid, patients: [{ id: 'P196', total: 3, done: 0 }], items: x.map(y => Object.assign({ patient: 'P196', sev: 'major', v1: 'met', v2: 'deducted', model: 'A', combo: 1, reasons: [], text: '', note: y.text || '' }, y)) });
  const mine = () => objs(env.SS, 'GC_Final').filter(r => r.SessionId === ps.sid);
  eq('final: a rater without a reason is saved, an empty answer is not', part([{ item_id: F[0], final: 'deducted', prefer: 'second', rev: 1 }, { item_id: F[1], final: '', prefer: '', rev: 1 }]).final_saved, 1);
  eq('final: it is 일부', mine().map(full).join(), '두 번째|second|deducted||||일부');
  part([{ item_id: F[0], final: 'deducted', prefer: 'second', reasons: ['made_up'], text: ' ', rev: 2 }]); eq('final: an unknown reason or blanks do not complete it', mine()[0].Status + mine()[0].ReasonCodes, '일부');
  part([{ item_id: F[0], final: 'deducted', prefer: 'second', text: '=직접 쓴 이유', rev: 3 }, { item_id: F[2], final: 'met', prefer: 'first', reasons: ['clinical', 'record'], text: '덧붙임', rev: 1 }]);
  eq('final: a typed reason completes it, in the same row; chips and text together', mine().map(full).join(' '), '두 번째|second|deducted|||=직접 쓴 이유|완료 첫 번째|first|met|record;clinical|' + LB.record + '; ' + LB.clinical + '|덧붙임|완료');
  part([{ item_id: F[3], final: 'met', prefer: 'first', rev: 1 }]);
  C.buildGcSummary();
  eq('final [0]: an item without a reason counts as decided', line('C'), 'C|P196 · P020 · P027|25|3|12%|1|0');
  eq('final [2]: whose opinion', row(sum(2), r => r[0] === '전체').slice(1, 14).join('|'), '37|36|97.3%|1|2.7%|0|0%|36|97.3%|1|2.7%|1|2.7%');
  eq('final [2]: by direction', [row(sum(2), r => /^첫 번째 감점 ·/.test(r[0]))[1], row(sum(2), r => /^첫 번째 감점 없음/.test(r[0]))[1]].join(), '0,37');
  const why = k => row(sum(3), r => r[0] === k).slice(1, 7).join('|');
  eq('final [3]: denominators = answers with a reason', sum(3)[0].slice(1, 6).join('|'), '전체 36|%|첫 번째 AI를 따름 35|%|두 번째 AI를 따름 1');
  eq('final [3]: a reason', why(LB.answer), '34|94.4%|34|97.1%|0|0%');
  eq('final [3]: typed ones', why('직접 적음 (GC_Final 의 Comment)'), '2|5.6%|1|2.9%|1|100%');

  // neither rater: the physician's own verdict + reasons (no_…)
  part([{ item_id: F[4], final: '', pick: 'neither', rev: 1 }]);
  const at4 = () => full(mine().find(r => r.ItemId === F[4]));
  eq('final: neither without a verdict is 일부', at4(), '둘 다 아님||||||일부');
  part([{ item_id: F[4], final: '', pick: 'neither', reasons: ['no_record'], rev: 2 }]); eq('final: a reason without a verdict too', at4(), '둘 다 아님|||no_record|' + LB.no_record + '||일부');
  part([{ item_id: F[4], final: 'deducted', pick: 'neither', reasons: ['no_record', 'no_answer'], text: '설명', rev: 3 }, { item_id: F[5], final: 'met', pick: 'neither', reasons: ['no_criterion'], rev: 1 }, { item_id: F[6], final: 'met', pick: 'first', prefer: 'first', reasons: ['record'], rev: 1 }]);
  eq('final: neither, verdict and reasons', at4(), '둘 다 아님|second|deducted|no_answer;no_record|' + LB.no_answer + '; ' + LB.no_record + '|설명|완료');
  C.buildGcSummary();
  eq('final [2]: neither counts apart; the verdict still agrees with one rater', row(sum(2), r => r[0] === '전체').slice(1, 14).join('|'), '40|37|92.5%|1|2.5%|2|5%|38|95%|2|5%|2|5%');
  eq('final [3]: without the answers that follow neither', sum(3)[0].slice(1, 6).join('|'), '전체 37|%|첫 번째 AI를 따름 36|%|두 번째 AI를 따름 1');
  const no = k => row(sum('3-2'), r => r[0] === k).slice(1, 7).join('|');
  eq('final [3-2]: why neither', [sum('3-2')[0].slice(1, 6).join('|'), no(LB.no_record), no(LB.no_criterion), no('직접 적음 (GC_Final 의 Comment)')].join(' '), '전체 2|%|최종 판정이 첫 번째와 같음 1|%|최종 판정이 두 번째와 같음 1 1|50%|0|0%|1|100% 1|50%|1|100%|0|0% 1|50%|0|0%|1|100%');
  eq('final [1]: per evaluator', row(sum(1), r => r[1] === 6).slice(1, 6).join('|'), '6|3|1|2|5');

  // the site on a backend deployed before (v10.2, v10.3): reasons and text arrive in the Comment column; the new backend splits them
  const old = who('평가자일곱'), cell = (r, k, v) => { const sh = env.SS.getSheetByName('GC_Final'), h = read(env.SS, 'GC_Final')[0]; sh.getRange(r, h.indexOf(k) + 1, 1, 1).setValues([[v]]); };
  send(old, 'C', [['P196', 3]]);
  const all = read(env.SS, 'GC_Final'), sc = all[0].indexOf('SessionId'), at = all.map((r, i) => r[sc] === old.sid ? i + 1 : 0).filter(Boolean);
  const notes = ['[' + LB.criterion + ' · ' + LB.clinical + '] 첫 줄\n둘째 줄', '[대괄호로 시작한] 직접 쓴 이유', ''];
  at.forEach((r, i) => { cell(r, 'BackendVersion', '2026-12-27.gc-backend-v10.2'); cell(r, 'Comment', notes[i]); ['PreferredRater', 'Reasons', 'ReasonCodes'].forEach(k => cell(r, k, '')); cell(r, 'Status', '완료'); });
  const oldRows = () => objs(env.SS, 'GC_Final').filter(r => r.SessionId === old.sid).map(full);
  C.buildGcSummary();
  const want = ['첫 번째|first|met|criterion;clinical|' + LB.criterion + '; ' + LB.clinical + '|첫 줄\n둘째 줄|완료', '첫 번째|first|met|||[대괄호로 시작한] 직접 쓴 이유|완료', '첫 번째|first|met||||일부'];
  eq('final: rows of backend v10.2 are split into the new columns', JSON.stringify(oldRows()), JSON.stringify(want));
  C.buildGcSummary(); eq('final: splitting twice changes nothing', JSON.stringify(oldRows()), JSON.stringify(want));
  const no3 = ['[둘 다 따르지 않음 · ' + LB.no_guideline + '] 근거가 틀림', '[둘 다 따르지 않음] ', '[둘 다 따르지 않음 · ' + LB.no_answer + '] '];
  at.forEach((r, i) => { cell(r, 'BackendVersion', i ? '2026-12-27.gc-backend-v10.2' : '2026-12-30.gc-backend-v10.3'); cell(r, 'Comment', no3[i]); ['PreferredRater', 'Reasons', 'ReasonCodes'].concat(i === 2 ? ['FinalVerdict', 'FinalVerdict_code', 'AgreesWith'] : []).forEach(k => cell(r, k, '')); cell(r, 'Status', '완료'); });
  C.buildGcSummary(); eq('final: neither in rows of an older backend', JSON.stringify(oldRows()), JSON.stringify(['둘 다 아님|first|met|no_guideline|' + LB.no_guideline + '|근거가 틀림|완료', '둘 다 아님|first|met||||일부', '둘 다 아님|||no_answer|' + LB.no_answer + '||일부']));

  at.forEach((r, i) => { cell(r, 'BackendVersion', '2026-12-27.gc-backend-v10.2'); cell(r, 'Comment', ['[둘 다 따르지 않음 · 예전 말] 글', '[예전 말 · ' + LB.record + '] 글', '[둘 다 따르지 않음 · 예전 말] '][i]); ['PreferredRater', 'Reasons', 'ReasonCodes'].forEach(k => cell(r, k, '')); ['FinalVerdict', 'FinalVerdict_code', 'AgreesWith'].forEach((k, n) => cell(r, k, ['감점 없음', 'met', 'first'][n])); });
  C.buildGcSummary(); eq('final: a label of an earlier list stays as text', JSON.stringify(oldRows()), JSON.stringify(['둘 다 아님|first|met|||[예전 말] 글|완료', '첫 번째|first|met|||[예전 말 · ' + LB.record + '] 글|완료', '둘 다 아님|first|met|||[예전 말] |완료']));

  // an answer of set v12 (sent late by a device): stored as it was, not counted
  const v12 = who('평가자여덟');
  env.post({ action: 'gc_final', msg_id: uuid(), study_id: GC_CONFIG.STUDY_ID, set_id: 'v12', session_id: v12.sid, is_test: false, type: 'A', evaluator: { name: v12.name, fields: {}, codes: {} }, evaluator_id: v12.evid, patients: [{ id: 'P014', total: 9, done: 1 }],
    items: [{ item_id: 'P014-Minor-1', patient: 'P014', sev: 'minor', v1: 'met', v2: 'met', final: 'met', basis: 'both', note: '예전 의견', rev: 1 }, { item_id: 'P014-Major-1', patient: 'P014', sev: 'major', v1: 'met', v2: 'deducted', final: 'met', basis: '', note: '', rev: 1 }] });
  const o12 = objs(env.SS, 'GC_Final').filter(r => r.SessionId === v12.sid);
  eq('final: a v12 answer keeps its columns', o12.map(r => [r.BasisRight_code, r.Comment, r.Status, r.PreferredRater].join('|')).join(' '), 'both|예전 의견|완료| ||완료|');
  C.buildGcSummary(); eq('final: and is left out of the summary, with a note', line('D').split('|')[3] + '/' + read(env.SS, 'GC_FinalSummary').some(r => /^다른 세트의 답 2건/.test(r[0])), '0/true');

  const pr = (sid, msg) => env.post(Object.assign({ action: 'gc_final', study_id: GC_CONFIG.STUDY_ID, set_id: INDEX.set_id, session_id: sid, is_test: false, type: 'C', evaluator: { name: '평가자여섯', role: 'endo_board', fields: {}, codes: {} },
    evaluator_id: sid, device: {}, entry: {}, consent: {}, started_at: iso(0), items: [] }, { msg_id: uuid(), patients: [Object.assign({ id: 'P196', type: 'C', opened_at: iso(1000), material_ms: 1000, total: 3, done: 3 }, msg)] })), six = uuid();
  const fin6 = () => objs(env.SS, 'GC_FinalPatients').filter(r => r.SessionId === six).map(r => r.FinishedAt ? 'finished' : 'open').join();
  pr(six, { finished_at: '' }); eq('final: every item answered, not finished yet', fin6(), 'open');
  pr(six, { finished_at: iso(9000) }); pr(six, { finished_at: '' }); eq('final: an earlier request that arrives late does not remove FinishedAt', fin6(), 'finished');
  C.buildGcSummary(true);
  eq('final [0]: with tests the study-team Type counts', line('D'), 'D|P014 · P054 · P011|26|26|100%|1|1');
})();

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
