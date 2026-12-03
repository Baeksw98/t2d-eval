#!/usr/bin/env node
/*
 * CA live safety for a set switch (cases/active.json "set"): a physician who started on the site as it is live now and comes back
 * after the deploy must resume the same session on the set it started with, finish it there, and continue into another Type of
 * that set — never into the new set's data. A new browser gets the new set.
 *
 * Phase 1 serves the live data files (data/cases.js, data/design.js from git revision LIVE) through page.route; the app code is the
 * working tree's (run it when app.js / config.js are unchanged since LIVE, or after checking that the changes keep old sessions).
 * Phase 2 serves the working tree (the switched set).
 *
 * Usage: node tools/e2e_set_switch.js <mock url> [LIVE git rev = origin/main]
 *   (mock: node tools/mock_gas_server.js <port>; nothing to check when the live set = the active set)
 */
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const base = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
const rev = process.argv[3] || 'origin/main';
const gitShow = (p) => execSync('git show ' + rev + ':' + p, { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
const readWin = (src, key) => { const w = {}; new Function('window', src)(w); return w[key]; };
const LIVE = { cases: gitShow('data/cases.js'), design: gitShow('data/design.js') };
const liveSet = readWin(LIVE.cases, 'T2D_DATA').set_id || 'v1';
const liveTypes = ((readWin(LIVE.design, 'T2D_DESIGN') || {}).ca || {}).types || [];
const nowSet = readWin(fs.readFileSync(path.join(ROOT, 'data/cases.js'), 'utf8'), 'T2D_DATA').set_id || 'v1';
const nowTypes = ((readWin(fs.readFileSync(path.join(ROOT, 'data/design.js'), 'utf8'), 'T2D_DESIGN') || {}).ca || {}).types || [];
const unitsOf = (ty) => new Set([].concat(...(ty.sequences || [])));
const ids = (ts) => ts.map(t => t.id).join('');

const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) errors.push(m); };

(async () => {
  console.log(`live (${rev}): set ${liveSet}, Types ${ids(liveTypes)} · working tree: set ${nowSet}, Types ${ids(nowTypes)}`);
  if (liveSet === nowSet) { console.log('nothing to check: the live set is the active set'); process.exit(0); }
  if (liveTypes.length < 1) { console.log('FAIL live design has no CA Types'); process.exit(1); }
  const T0 = liveTypes[0], T1 = liveTypes[1] || null;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'ko-KR' });
  const page = await ctx.newPage();
  const pageErr = []; page.on('pageerror', e => pageErr.push(e.message));
  page.on('dialog', d => d.accept());
  const sent = []; page.on('request', r => { if (r.method() === 'POST' && /\/exec(\?|$)/.test(r.url())) { try { sent.push(JSON.parse(r.postData())); } catch (_) {} } });
  const loaded = []; page.on('response', r => { if (/\/data\/.*\.js/.test(r.url())) loaded.push(new URL(r.url()).pathname); });
  const st = () => page.evaluate(() => window.__T2D_APP__.state());
  const typeIds = (p) => p.$$eval('#typeSeg button[data-type]', bs => bs.map(b => b.getAttribute('data-type')).join(''));
  const next = async () => { await page.waitForTimeout(500); await page.click('[data-act="next"]'); };
  // the rest of a case from step `from` (0 = vignette, 1 = Phase 1 rating, 2 = combination); scores 4 = no shortcomings asked
  const doCase = async (from) => {
    if (from <= 0) { await page.waitForSelector('.pt-head'); await next(); }
    if (from <= 1) { await page.waitForSelector('.likert button[data-rate]'); await page.click('.likert button[data-rate="4"]'); await next(); }
    await page.waitForSelector('.combo-card'); await page.waitForTimeout(500);
    await page.click('.combo-card[data-combo="1"] .cc-drugs');
    await page.waitForFunction(() => window.__T2D_APP__.state().stepIdx === 3); await page.waitForTimeout(900);
    for (let i = 0; i < 4; i++) { await page.waitForSelector('.likert button[data-rate]'); await page.click('.likert button[data-rate="4"]'); await next(); }
    await page.waitForSelector('#caseItems');
    await page.click('#caseItems .seg[data-field="harm"] button >> nth=0');
    await page.click('#caseItems .seg[data-field="would_prescribe"] button >> nth=0');
    await next();
  };
  const startType = async (tid) => {
    if (!(await page.isChecked('#evConsent'))) await page.check('#evConsent');
    const on = await page.$eval(`#typeSeg button[data-type="${tid}"]`, b => /true/.test(String(b.getAttribute('aria-pressed') || b.getAttribute('aria-checked'))));
    if (!on) { await page.click(`#typeSeg button[data-type="${tid}"]`); await page.waitForTimeout(100); }
    await page.waitForTimeout(500); await page.click('#startBtn');
    await page.waitForFunction(() => window.__T2D_APP__.state() && window.__T2D_APP__.state().screen === 'case');
  };

  // ---- phase 1: the live site — start Type T0, stop inside the last case (Phase 1 rated) ----
  await page.route('**/data/cases.js*', r => r.fulfill({ contentType: 'application/javascript', body: LIVE.cases }));
  await page.route('**/data/design.js*', r => r.fulfill({ contentType: 'application/javascript', body: LIVE.design }));
  await page.goto(base + '/ca/?reset=1&src=e2e&lang=ko');
  await page.waitForSelector('#evName');
  ok(await page.evaluate(() => window.T2D_DATA.set_id) === liveSet, `phase 1 runs on the live data (set ${liveSet})`);
  ok((await typeIds(page)) === ids(liveTypes), `live intro offers Types ${ids(liveTypes)}`);
  await page.fill('#evName', '세트전환검사'); await page.click('#roleSeg button[data-role="intern"]');
  await page.click('#commonFields .seg[data-field="ai_freq"] button >> nth=2');
  await page.click(`#typeSeg button[data-type="${T0.id}"]`); await page.waitForTimeout(100);
  await startType(T0.id);
  const n = (await st()).order.length;
  for (let c = 0; c < n - 1; c++) await doCase(0);
  await page.waitForSelector('.pt-head'); await next();
  await page.waitForSelector('.likert button[data-rate]'); await page.click('.likert button[data-rate="5"]');
  await page.waitForTimeout(600);
  const s1 = await st();
  ok(s1.set_id === liveSet && s1.study_type === T0.id && s1.order.every(k => unitsOf(T0).has(k)), `live session = set ${liveSet} Type ${T0.id} (${s1.order.join(', ')})`);

  // ---- phase 2: the deploy — the same browser reloads the working tree ----
  await page.unrouteAll({ behavior: 'wait' });
  loaded.length = 0;
  await page.reload();
  await page.waitForFunction(() => window.__T2D_APP__ && window.__T2D_APP__.state() && window.__T2D_APP__.state().screen === 'case');
  await page.waitForTimeout(400);
  const s2 = await st();
  const w = await page.evaluate(() => ({ data: window.T2D_DATA.set_id, design: window.T2D_DESIGN && window.T2D_DESIGN.set_id, types: (((window.T2D_DESIGN || {}).ca || {}).types || []).map(t => t.id).join('') }));
  ok(loaded.includes(`/data/sets/${liveSet}/cases.js`) && loaded.includes(`/data/sets/${liveSet}/design.js`), `after the deploy the page loads the ${liveSet} archive (${loaded.join(' ')})`);
  ok(w.data === liveSet && w.design === liveSet && w.types === ids(liveTypes), `resumed with ${liveSet} data + design (${JSON.stringify(w)})`);
  ok(s2.session_id === s1.session_id && JSON.stringify(s2.order) === JSON.stringify(s1.order) && s2.caseIdx === n - 1 && s2.stepIdx === s1.stepIdx && s2.cases[n - 1].ratings.p1 === 5,
     'same session, order, case and step; the rating is kept');
  ok(await page.$eval('.likert button[data-rate="5"]', b => b.getAttribute('aria-checked') === 'true'), 'the saved rating is shown pressed');
  await next();
  await doCase(2);
  await page.waitForSelector('#submitBtn');
  await page.click('#endItems .seg[data-field="intent_use"] button >> nth=3');
  await page.waitForTimeout(500); await page.click('#submitBtn');
  await page.waitForFunction(() => document.querySelector('.status-line.ok') || document.querySelector('.status-line.fail'), null, { timeout: 30000 }).catch(() => {});
  const s3 = await st();
  ok(s3.screen === 'done' && s3.cases.every(c => c.completed_at), 'the session finished after the deploy');
  const mine = sent.filter(p => p.session_id === s1.session_id);
  ok(mine.length > 0 && mine.every(p => p.set_id === liveSet), `every payload says set_id ${liveSet} (${mine.map(p => p.action + ':' + p.set_id).join(', ')})`);
  const other = (await page.$$eval('[data-next-type]', bs => bs.map(b => b.getAttribute('data-next-type')))).join('');
  ok(other === ids(liveTypes.filter(t => t.id !== T0.id)), `done screen offers the other ${liveSet} Types only (${other})`);
  try {
    const sh = await (await fetch(base + '/__sheets')).json();
    const S = sh.Sessions, H = S[0], row = S.find(x => x[H.indexOf('SessionId')] === s1.session_id);
    ok(row && row[H.indexOf('Status')] === 'completed' && row[H.indexOf('SetId')] === liveSet, `Sessions row completed with SetId ${liveSet}`);
    const R = sh.Responses, RH = R[0], rows = R.filter(x => x[RH.indexOf('SessionId')] === s1.session_id);
    ok(rows.length === n && rows.every(x => x[RH.indexOf('SetId')] === liveSet) && rows.map(x => x[RH.indexOf('CaseKey')]).join() === s1.order.join(), `Responses: ${n} rows on ${liveSet}`);
  } catch (e) { console.log('skip sheet checks (' + e.message + ')'); }

  // ---- continuation into another Type of the live set ----
  if (T1) {
    await page.waitForTimeout(500);
    await page.click(`[data-next-type="${T1.id}"]`);
    await page.waitForSelector('#evName'); await page.waitForTimeout(300);
    const intro = await page.evaluate(() => ({ data: window.T2D_DATA.set_id, name: document.getElementById('evName').value }));
    ok(intro.data === liveSet && (await typeIds(page)) === ids(liveTypes) && intro.name === '세트전환검사', `continuation intro: still ${liveSet}, Types ${ids(liveTypes)}, name prefilled`);
    await startType(T1.id);
    const s4 = await st();
    ok(s4.set_id === liveSet && s4.study_type === T1.id && s4.order.every(k => unitsOf(T1).has(k)), `continuation = ${liveSet} Type ${T1.id} (${s4.order.join(', ')})`);
    await page.reload();
    await page.waitForFunction(() => window.__T2D_APP__ && window.__T2D_APP__.state() && window.__T2D_APP__.state().screen === 'case');
    ok(await page.evaluate(() => window.T2D_DATA.set_id) === liveSet, `a reload during the continuation stays on ${liveSet}`);
  }

  // ---- a new browser after the deploy gets the new set ----
  const ctx2 = await browser.newContext({ ...devices['iPhone 13'], locale: 'ko-KR' });
  const p2 = await ctx2.newPage(); p2.on('pageerror', e => pageErr.push('new: ' + e.message));
  await p2.goto(base + '/ca/?src=e2e'); await p2.waitForSelector('#evName');
  ok(await p2.evaluate(() => window.T2D_DATA.set_id) === nowSet && (await typeIds(p2)) === ids(nowTypes), `a new evaluator gets ${nowSet} with Types ${ids(nowTypes)}`);
  ok(pageErr.length === 0, 'no page errors ' + pageErr.join(' | '));
  await browser.close();
  console.log(errors.length ? 'FAILED: ' + errors.length : 'ALL PASS');
  process.exit(errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
