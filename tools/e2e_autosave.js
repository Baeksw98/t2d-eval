/**
 * CA auto-save (site ca-v4.8, PI 2026-12-22 「꼭 제출 안눌러도 서버에 저장되도록」): a case whose combination and Step 1–5 scores are all
 * entered is stored on the server without the last [다음] (action 'case', case.auto_saved, items.save_mode = 자동 저장 → Case_save_mode).
 * Runs against tools/mock_gas_server.js only (never the live site). Usage:
 *   node tools/mock_gas_server.js 8787   then   node tools/e2e_autosave.js http://localhost:8787
 * Checks
 *  1. The moment the fifth score is entered the case is in Responses (scores, CaseCompletedAt, Case_save_mode 자동 저장), PhaseLong has
 *     its five rows, Sessions.CasesCompleted = 1 — before any [다음].
 *  2. A chip chosen afterwards arrives when the step changes; a chip removed later blanks its cell (no stale value).
 *  3. Leaving the page (visibilitychange) sends what changed since (beacon + outbox); the progress ping carries the current scores.
 *  4. The real [다음] overwrites the same row: Case_save_mode 제출, one row per case.
 *  5. A session of an earlier site version that stopped with all five scores entered is stored as soon as the page is opened again.
 *  6. A case with fewer than five scores is never stored.
 */
const { chromium, devices } = require('playwright');

const base = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) { console.error('mock server only'); process.exit(2); }
const KEY = 't2d-ca:T2D-CA-2026:v3';
let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const sheets = async () => (await fetch(base + '/__sheets')).json();
const rowsOf = (dump, name) => {
  const t = dump[name]; if (!t || !t.length) return [];
  const h = t[0]; return t.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'ko-KR' });
  await ctx.route(/script\.google(usercontent)?\.com/, r => r.abort());
  let block = false;
  await ctx.route(/\/exec(\?|$)/, r => (block && r.request().method() === 'POST') ? r.abort() : r.continue());
  const sent = [];
  ctx.on('request', r => {
    if (r.method() !== 'POST' || !/\/exec(\?|$)/.test(r.url())) return;
    try { const j = JSON.parse(r.postData() || ''); if (j && j.action) sent.push(j); } catch (_) {}
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  const st = () => page.evaluate(() => window.__T2D_APP__ && window.__T2D_APP__.state());
  const wait = (ms) => page.waitForTimeout(ms);
  const next = async () => { await wait(500); await page.click('[data-act="next"]'); };
  const back = async () => { await wait(500); await page.click('.dock-nav [data-act="back"]'); };
  const rate = async (n) => { await page.waitForSelector('.likert button[data-rate]'); await page.click(`.likert button[data-rate="${n}"]`); };
  const respRow = async (sid, key) => rowsOf(await sheets(), 'Responses').filter(r => r.SessionId === sid && (!key || r.CaseKey === key));
  const until = async (fn, ms = 12000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await wait(250); } };
  const setHidden = (h) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, h);

  await page.goto(base + '/ca/?reset=1&test=1&src=e2e');
  await page.waitForSelector('#evName');
  await page.fill('#evName', '자동저장 시험');
  await page.click('#roleSeg button[data-role="resident"]');
  await page.click('#roleFields .seg[data-field="year"] button[data-value="R2"]');
  await page.click('#commonFields .seg[data-field="ai_freq"] button >> nth=2');
  await page.click('#typeSeg button[data-type="A"]');
  await wait(100);
  await page.check('#evConsent');
  await wait(500);
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__T2D_APP__.state() && window.__T2D_APP__.state().screen === 'case');
  const s0 = await st();
  const sid = s0.session_id, key1 = s0.order[0], key2 = s0.order[1];

  // ---- case 1: up to Step 4 — nothing stored yet ----
  await page.waitForSelector('.pt-head'); await next();
  await rate(4); await next();
  await page.waitForSelector('.combo-card'); await wait(500); await page.click('.combo-card[data-combo="1"] .cc-drugs');
  await page.waitForFunction(() => window.__T2D_APP__.state().stepIdx === 3); await wait(900);
  await rate(5); await next();
  await rate(4); await next();
  await rate(3); await page.click('.ca-rs-chips [data-reason="missing"]'); await next();
  await page.waitForFunction(() => window.__T2D_APP__.state().stepIdx === 6);
  await wait(1500);
  ok((await respRow(sid)).length === 0 && !sent.some(p => p.action === 'case'), '6) four of five scores: no case stored');

  // ---- 1. the fifth score → stored at once ----
  await rate(2);
  let r = await until(async () => (await respRow(sid, key1))[0]);
  ok(!!r, '1) fifth score entered: the case is in Responses without [다음]');
  r = r || {};
  ok(String(r.P1_Referral) === '4' && String(r.P2_SharedDecision) === '5' && String(r.P3_Pharmacotherapy) === '4' && String(r.P4_FollowUp) === '3' && String(r.P5_Education) === '2' && String(r.ComboChoice) === '1',
    `1) scores ${[r.P1_Referral, r.P2_SharedDecision, r.P3_Pharmacotherapy, r.P4_FollowUp, r.P5_Education].join('/')} combo ${r.ComboChoice}`);
  ok(r.Case_save_mode === '자동 저장' && String(r.Case_save_mode_code) === '1' && String(r.CaseCompletedAt || '') !== '', `1) Case_save_mode ${r.Case_save_mode} · CaseCompletedAt ${r.CaseCompletedAt}`);
  ok(String(r.Case_reason_p4 || '') !== '' && String(r.Case_reason_p5 || '') === '', `1) Step 4 chip stored (${r.Case_reason_p4}), Step 5 chip not chosen yet`);
  let d = await sheets();
  const long1 = rowsOf(d, 'PhaseLong').filter(x => x.SessionId === sid && x.CaseKey === key1);
  const sess1 = rowsOf(d, 'Sessions').find(x => x.SessionId === sid) || {};
  ok(long1.length === 5 && String(sess1.CasesCompleted) === '1' && sess1.Status === 'in_progress', `1) PhaseLong ${long1.length} rows · Sessions ${sess1.Status} CasesCompleted ${sess1.CasesCompleted}`);
  const auto1 = sent.filter(p => p.action === 'case');
  ok(auto1.length === 1 && auto1[0].case.auto_saved === true && auto1[0].is_test === true, `1) one auto-saved case payload (${auto1.length})`);
  ok((await st()).stepIdx === 6 && !(await page.isVisible('#toast:not([hidden])')), '1) the evaluator stays on Step 5, no message');

  // ---- 2. a chip chosen afterwards arrives at the step change; removed later → the cell is blanked ----
  await page.click('.ca-rs-chips [data-reason="missing"]');
  await next();
  await page.waitForSelector('#caseItems');
  r = await until(async () => { const x = (await respRow(sid, key1))[0]; return x && String(x.Case_reason_p5 || '') !== '' ? x : null; });
  ok(!!r && r.Case_save_mode === '자동 저장', `2) chip chosen after the auto-save is stored at the step change (${r && r.Case_reason_p5})`);
  await back();
  await page.waitForSelector('.likert button[data-rate]');
  await page.click('.ca-rs-chips [data-reason="missing"]');   // remove it again
  await next();
  await page.waitForSelector('#caseItems');
  r = await until(async () => { const x = (await respRow(sid, key1))[0]; return x && String(x.Case_reason_p5 || '') === '' ? x : null; });
  ok(!!r && String(r.Case_reason_p5_codes || '') === '', '2) chip removed: its cell is blank again (no stale value)');
  ok((await respRow(sid)).length === 1, '2) still one row for the case');

  // ---- 3. leaving the page sends what changed (beacon + outbox) and the progress ping carries the scores ----
  await page.click('#caseItems .seg[data-field="harm"] button >> nth=0');
  const nBefore = sent.filter(p => p.action === 'case').length;
  await wait(10500);   // progress pings are throttled to one per 10 s
  await setHidden(true);
  r = await until(async () => { const x = (await respRow(sid, key1))[0]; return x && String(x.Case_harm || '') !== '' ? x : null; });
  ok(!!r && r.Case_save_mode === '자동 저장', `3) answer on the last screen stored when the page is left (Case_harm ${r && r.Case_harm})`);
  const raw = rowsOf(await sheets(), 'RawJSON').filter(x => x.SessionId === sid && x.Action === 'progress');
  const lastP = raw.length ? JSON.parse(raw[raw.length - 1].Payload) : {};
  ok(lastP.progress && lastP.progress.current && lastP.progress.current.case_key === key1 && lastP.progress.current.ratings.p5 === 2,
    `3) progress ping carries the current scores ${JSON.stringify(lastP.progress && lastP.progress.current)}`);
  await setHidden(false);
  await page.waitForFunction(() => !window.__T2D_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});
  ok((await st()).outbox.length === 0 && sent.filter(p => p.action === 'case').length > nBefore, '3) back on the page: outbox empty');

  // ---- 4. the real [다음] overwrites the row ----
  await page.click('#caseItems .seg[data-field="would_prescribe"] button >> nth=0');
  await next();
  await page.waitForFunction(() => window.__T2D_APP__.state().caseIdx === 1);
  const done1 = (await st()).cases[0].completed_at;
  r = await until(async () => { const x = (await respRow(sid, key1))[0]; return x && x.Case_save_mode === '제출' ? x : null; });
  ok(!!r && String(r.Case_save_mode_code) === '2' && String(r.Case_would_prescribe || '') !== '', `4) [다음]: Case_save_mode ${r && r.Case_save_mode}`);
  ok((await respRow(sid)).length === 1 && rowsOf(await sheets(), 'PhaseLong').filter(x => x.SessionId === sid).length === 5, '4) one Responses row, five PhaseLong rows');
  const lastCase = sent.filter(p => p.action === 'case').pop();
  ok(lastCase.case.auto_saved === false && lastCase.case.completed_at === done1 && !!done1, '4) the submitted payload carries the real completion time');
  await page.waitForFunction(() => !window.__T2D_APP__.state().outbox.length, null, { timeout: 15000 }).catch(() => {});

  // ---- 5. a session of an earlier version that stopped with five scores: stored when the page is opened again ----
  block = true;   // while offline nothing reaches the server
  await page.waitForSelector('.pt-head'); await next();
  await rate(3); await page.click('.ca-rs-chips [data-reason="missing"]'); await next();
  await page.waitForSelector('.combo-card'); await wait(500); await page.click('.combo-card[data-combo="2"] .cc-drugs');
  await page.waitForFunction(() => window.__T2D_APP__.state().stepIdx === 3); await wait(900);
  for (const n of [4, 4, 5, 5]) { await rate(n); if ((await st()).stepIdx < 6) await next(); }
  await wait(600);
  ok((await respRow(sid, key2)).length === 0, '5) offline: case 2 not on the server');
  // make the stored state look like one written by an earlier version: no auto-save marks, nothing waiting
  await page.evaluate((k) => {
    const o = JSON.parse(localStorage.getItem(k));
    o.cases.forEach(c => { delete c.auto_sig; delete c.auto_items; });
    o.outbox = [];
    window.__T2D_APP__ = null;
    localStorage.setItem(k, JSON.stringify(o));
  }, KEY).catch(() => {});
  block = false;
  await page.goto(base + '/ca/?test=1&src=e2e');
  await page.waitForSelector('.likert button[data-rate]');
  r = await until(async () => (await respRow(sid, key2))[0]);
  ok(!!r && r.Case_save_mode === '자동 저장' && String(r.P5_Education) === '5' && String(r.ComboChoice) === '2', `5) reopened: case 2 stored (${r && r.Case_save_mode}, P5 ${r && r.P5_Education})`);
  const sess2 = rowsOf(await sheets(), 'Sessions').find(x => x.SessionId === sid) || {};
  ok(String(sess2.CasesCompleted) === '2' && sess2.Status === 'in_progress', `5) Sessions CasesCompleted ${sess2.CasesCompleted} · ${sess2.Status}`);
  ok((await st()).session_id === sid && (await st()).stepIdx === 6, '5) the evaluator is where they stopped');

  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await browser.close();
  console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(1); });
