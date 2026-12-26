/* /gc/final/ (set v12: patient → whole material → final decision per disagreement).
 *   node tools/e2e_gc_final.js <base url> [--run=name,…] [--dev=iphone,se-dark,ipad,desk-en] [--patients=P004,…] [--shots=dir]        runs: preview, all, backend, old, tabs, closed
 * preview (no POST): iphone / 320 dark / iPad / desktop EN, layout, blinding, back button, resume · all: every item of every patient
 * renders · backend: a real test session on the mock (tools/mock_gas_server.js) → GC_Final · old: a backend that rejects the action
 * keeps the answers on the device · tabs: two tabs merge · closed: without the flag the page is shut. Never run it on the live site. */
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = (process.argv[2] || 'http://localhost:8123').replace(/\/$/, ''), arg = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').split('=')[1];
if (/asclep\.org/.test(BASE)) { console.error('not on the live site'); process.exit(2); }
const RUNS = (arg('run') || 'preview,all,backend,old,tabs,closed').split(','), SHOTS = arg('shots');
const INDEX = JSON.parse(fs.readFileSync(path.join(__dirname, '../gc/final/data/index.json')));
const BLIND = /claude|anthropic|fable|haiku|sonnet|opus|openai|gpt|deep\s*seek|glm|kimi/i, WORDS = /\bRater\b|Phase(?![a-z])|\bundefined\b|\[object|\bNaN\b|SPEC|보정기준|\bgf\.[a-z]|\bca\.[a-z]+\.|\bMet\b/;
let fails = 0, oks = 0;
const ok = (n, c, x) => { if (c) oks++; else { fails++; console.log('✗ ' + n + (x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 300))); } };
const KEY = 'gc:final:v1', PKEY = 'gc:final:preview:v1';

async function page(br, opt, errs) {
  const c = await br.newContext(opt || {}), p = await c.newPage();
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|400|500/.test(m.text())) errs.push(m.text()); });
  await p.route(/jsdelivr/, r => r.abort());
  return p;
}
async function check(p, n) {
  const r = await p.evaluate(() => ({ t: (document.querySelector('dialog[open]:last-of-type') || document.body).innerText, sw: document.documentElement.scrollWidth, w: innerWidth }));
  const m = BLIND.exec(r.t) || WORDS.exec(r.t); ok(n + ': words', !m, m && r.t.slice(Math.max(0, m.index - 40), m.index + 40)); ok(n + ': no sideways scroll', r.sw <= r.w, [r.sw, r.w]);
}
const shot = (p, n) => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: false }) : null;
async function begin(p, q) {
  await p.goto(BASE + '/gc/final/' + q); await p.waitForSelector('input[name=elig]');
  await p.click('label:has(input[name=elig][value=yes])'); await p.click('[data-act=start]');
  ok('start refuses missing fields', (await p.textContent('#err')).length > 5);
  await p.fill('#evName', '시험평가'); for (const f of await p.$$('#evCard fieldset')) await (await f.$('label')).click();
  await p.check('#evConsent'); await p.click('[data-act=start]'); await p.waitForSelector('.gf-pc');
}
async function answer(p) {
  await p.waitForSelector('#final');
  const minor = await p.$('.gf-sev.minor'); await p.click('[data-act=final][data-v=deducted]'); if (minor) await p.click('[data-act=basis][data-v=second]');
}
async function nextItem(p) { const h = await p.evaluate(() => location.hash); await p.click('[data-act=next]'); await p.waitForFunction(x => location.hash !== x, h, { timeout: 5000 }); }
const sheets = async p => (await p.request.get(BASE + '/__sheets?app=gc')).json();
const table = a => (a || []).slice(1).map(r => Object.fromEntries(a[0].map((h, i) => [h, r[i]])));

const RUN = {
  async preview(br) {
    for (const [name, opt, q] of [['iphone', devices['iPhone 13'], ''], ['se-dark', { viewport: { width: 320, height: 568 }, colorScheme: 'dark', hasTouch: true }, ''], ['ipad', devices['iPad (gen 7)'], ''], ['desk-en', { viewport: { width: 1280, height: 800 } }, '&lang=en']].filter(x => !arg('dev') || arg('dev').split(',').includes(x[0]))) {
      const errs = [], p = await page(br, opt, errs); let posts = 0; p.on('request', r => { if (r.method() === 'POST') posts++; });
      await p.goto(BASE + '/gc/?preview=v12'); await p.waitForURL(/gc\/final\/\?preview=1/); await check(p, name + ' intro'); await shot(p, name + '-1intro');
      await begin(p, '?preview=1' + q); ok(name + ' 12 patients', (await p.$$('.gf-pc')).length === 12); await check(p, name + ' list'); await shot(p, name + '-2list');
      await p.click('.gf-pc[href="#P051"]'); await p.waitForSelector('.lab-table'); await check(p, name + ' record'); await shot(p, name + '-3record');
      await p.click('.gf-tabs [data-k=B]'); ok(name + ' tab B', await p.getAttribute('.gf-tabs [data-k=B]', 'aria-selected') === 'true');
      await p.click('.gf-unit[data-unit="1"] summary'); await p.evaluate(() => document.getElementById('answers').scrollIntoView()); await check(p, name + ' answers'); await shot(p, name + '-4answers');
      await p.click('[data-act=judge]'); await p.waitForSelector('#final'); await check(p, name + ' item'); await shot(p, name + '-5item');
      ok(name + ' progress in the top bar', await p.isVisible('#topProgress') && /1\/18/.test(await p.textContent('#topProgress'))); ok(name + ' major has one question', !(await p.$('#basisL')));
      await p.evaluate(() => document.querySelector('.gf-two').scrollIntoView()); await shot(p, name + '-6raters');
      for (const s of await p.$$('.gf-ev summary')) await s.click(); await check(p, name + ' evidence'); await shot(p, name + '-7evidence');
      for (const a of ['record', 'rx', 'whole', 'crit']) { const b = await p.$('main [data-act=' + a + ']'); if (!b) continue; await b.click(); await p.waitForSelector('dialog[open]'); await check(p, name + ' dlg ' + a); await shot(p, name + '-8' + a); await p.keyboard.press('Escape'); await p.waitForSelector('dialog', { state: 'detached' }); }
      const term = await p.$('main .gf-term'); if (term) { await term.click(); await p.waitForSelector('dialog[open]'); await check(p, name + ' term'); await p.click('dialog [data-act=close]'); }
      await p.click('[data-act=next]'); ok(name + ' next needs an answer', (await p.textContent('#err')).length > 3 && /P051\/1/.test(p.url()));
      await answer(p); await p.waitForTimeout(400); await shot(p, name + '-9final'); await nextItem(p);
      ok(name + ' item 2', /P051\/2/.test(p.url())); await p.goBack(); await p.waitForFunction(() => /P051\/1$/.test(location.hash)); await p.waitForSelector('#final');
      ok(name + ' back keeps the answer', await p.getAttribute('[data-act=final][data-v=deducted]', 'aria-checked') === 'true');
      await p.goto(BASE + '/gc/final/?preview=1' + q + '#P051/12'); await p.reload(); await p.waitForSelector('#final'); ok(name + ' cannot skip ahead', /P051\/2$/.test(p.url()), p.url());
      while (!(await p.$('#basisL'))) { await answer(p); await nextItem(p); await p.waitForSelector('#final'); }
      await p.click('[data-act=final][data-v=met]'); await p.click('[data-act=next]'); ok(name + ' minor needs the basis', (await p.textContent('#err')).length > 3);
      await p.evaluate(() => document.getElementById('final').scrollIntoView({ block: 'center' })); await shot(p, name + '-10minor'); await check(p, name + ' minor');
      await p.goto(BASE + '/gc/final/?preview=1' + q); await p.waitForSelector('.gf-pc'); ok(name + ' list shows progress', (await p.$$('.gf-st.prog')).length === 1); await shot(p, name + '-11list');
      ok(name + ' no POST, no real state', posts === 0 && await p.evaluate(k => localStorage.getItem(k) === null, KEY), posts); ok(name + ' no errors', !errs.length, errs); await p.context().close();
    }
  },
  async all(br) {
    const sum = k => INDEX.patients.reduce((a, x) => a + x[k], 0); ok('every major + the chosen minors', sum('major') === 101 && sum('minor') === 53, [sum('major'), sum('minor')]);
    const errs = [], p = await page(br, { viewport: { width: 390, height: 800 } }, errs); await begin(p, '?preview=1'); let n = 0;
    const only = arg('patients'); for (const q of INDEX.patients.filter(x => !only || only.includes(x.id))) {
      const d = JSON.parse(fs.readFileSync(path.join(__dirname, '../gc/final/data', q.id + '.json')));
      ok(q.id + ' items = index', JSON.stringify(d.items.map(x => x.id)) === JSON.stringify(q.items));
      await p.evaluate(([k, id, items]) => { const s = JSON.parse(localStorage.getItem(k)); s.pt[id] = { opened_at: new Date().toISOString(), ms: 0, j: {} }; items.forEach(i => { s.pt[id].j[i] = { final: 'met', basis: 'both', ok: true, rev: 1, sent: 1, ms: 0 }; }); localStorage.setItem(k, JSON.stringify(s)); }, [PKEY, q.id, q.items]);
      await p.goto(BASE + '/gc/final/?preview=1#' + q.id); await p.reload(); await p.waitForSelector('.lab-table');
      for (const k of 'ABCD') { await p.click('.gf-tabs [data-k=' + k + ']'); await p.evaluate(() => document.querySelectorAll('details').forEach(x => { x.open = true; })); await check(p, q.id + ' model ' + k); ok(q.id + k + ' 56 answers', (await p.$$('.gf-qa')).length === 56); }
      for (let i = 0; i < d.items.length; i++) {
        const x = d.items[i]; await p.evaluate(h => { location.hash = h; }, q.id + '/' + (i + 1)); await p.waitForFunction(s => document.getElementById('topProgress').textContent.includes(s) && document.getElementById('final'), ' ' + (i + 1) + '/');
        await p.evaluate(() => document.querySelectorAll('details').forEach(y => { y.open = true; }));
        const r = await p.evaluate(() => ({ v: [...document.querySelectorAll('.gf-r .gf-v')].map(e => e.className.replace('gf-v ', '')), q1: document.querySelectorAll('.gf-ans .q1,.gf-ans .q3').length, q2: document.querySelectorAll('.gf-ans .q2,.gf-ans .q3').length, cl: document.querySelectorAll('main .gf-cl li').length, ans: document.querySelector('.gf-ans').innerText }));
        ok(x.id + ' verdicts', r.v.join() === x.r.map(y => y.v).join(), r.v); ok(x.id + ' criterion', r.cl > 0);
        const u = d.models.find(m => m.k === x.m).units[x.c].ans[x.q]; ok(x.id + ' whole answer', r.ans.replace(/\s/g, '') === u.replace(/\s/g, ''));
        [0, 1].forEach(z => { const has = x.r[z].aq.some(a => u.replace(/\s/g, '').includes(a.q.replace(/\s/g, ''))); ok(x.id + ' quote ' + (z + 1), !has || r['q' + (z + 1)] > 0); });
        await check(p, x.id); await p.click('[data-act=crit]'); await check(p, x.id + ' criterion'); await p.keyboard.press('Escape'); n++;
      }
    }
    ok('all items', n === INDEX.patients.filter(x => !only || only.includes(x.id)).reduce((a, x) => a + x.items.length, 0) && (only || n === 154), n); ok('no errors', !errs.length, errs); await p.context().close();
  },
  async backend(br) {
    const errs = [], p = await page(br, devices['iPhone 13'], errs); await begin(p, '?test=1'); await p.waitForTimeout(800);
    const sid0 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).session_id, KEY); let F = table((await sheets(p)).GC_FinalPatients).filter(r => r.SessionId === sid0); ok('start = one row', F.length === 1 && F[0].Patient === '' && F[0].IsTest === true, F); ok('profile columns', !!F[0].Eval_board_years, F[0]);
    await p.click('.gf-pc[href="#P054"]'); await p.waitForSelector('.lab-table'); await p.click('[data-act=judge]'); const n = INDEX.patients.find(x => x.id === 'P054').items.length;
    for (let i = 0; i < n; i++) { await p.waitForSelector('#final'); await p.waitForTimeout(i ? 120 : 1600); await answer(p); if (i === 1) await p.fill('#note', '=의견 "시험"'); await nextItem(p); }
    await p.waitForSelector('.gf-pc'); ok('done mark', (await p.$$('.gf-st.done')).length === 1); await p.waitForFunction(k => { const s = JSON.parse(localStorage.getItem(k)); return Object.values(s.pt.P054.j).every(j => j.sent === j.rev); }, KEY, { timeout: 15000 });
    await p.waitForTimeout(600); let s = await sheets(p), sid = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).session_id, KEY), R = table(s.GC_Final).filter(r => r.SessionId === sid);
    ok('one row per item', R.length === n && new Set(R.map(r => r.ItemId)).size === n, R.length); ok('final verdict', R.every(r => r.FinalVerdict_code === 'deducted')); ok('basis only for minor', R.every(r => (r.Disagreement === 'Minor') === (r.BasisRight_code === 'second')));
    ok('comment', R.some(r => r.Comment === '=의견 "시험"'), R.map(r => r.Comment)); ok('time', R.every(r => r.ActiveSec !== '' && r.ActiveSec >= 0.1), R.map(r => r.ActiveSec)); ok('time up to the answer', R.some(r => r.ActiveSec >= 1.5)); ok('agrees', R.filter(r => r.Disagreement === 'Major').every(r => /first|second/.test(r.AgreesWith)));
    F = table(s.GC_FinalPatients).filter(r => r.SessionId === sid); ok('patient row', F.length === 1 && F[0].Patient === 'P054' && F[0].ItemsDone === n && !!F[0].FinishedAt, F); ok('other GC sheets untouched', !table(s.GC_Judgments).some(r => r.SessionId === sid) && !table(s.GC_Sessions).some(r => r.SessionId === sid));
    await p.goto(BASE + '/gc/final/?test=1#P054/1'); await p.reload(); await p.waitForSelector('#final'); await p.click('[data-act=final][data-v=met]'); await p.waitForTimeout(2500);
    await p.click('#note'); await p.keyboard.type('나감'); await p.goto('about:blank'); await p.waitForTimeout(700); ok('a comment typed just before leaving is sent', table((await sheets(p)).GC_Final).some(r => r.SessionId === sid && /나감/.test(r.Comment)));
    R = table((await sheets(p)).GC_Final).filter(r => r.SessionId === sid); ok('a changed answer replaces the row', R.length === n && R.filter(r => r.FinalVerdict_code === 'met').length === 1 && R.find(r => r.FinalVerdict_code === 'met').Changes === 1);
    await p.request.get(BASE + '/__gcsummary?tests=1'); const sum = (await sheets(p)).GC_FinalSummary; ok('summary', !!sum && sum.some(r => String(r[0]).startsWith('[5]')), sum && sum.length);
    await p.goto(BASE + '/gc/final/?test=1'); await p.waitForSelector('.gf-pc'); await p.click('[data-act=restart]'); await p.click('[data-act=restartYes]'); await p.waitForSelector('input[name=elig]'); ok('blank after a new start', (await p.inputValue('#evName')) === ''); ok('no errors', !errs.length, errs); await p.context().close();
  },
  async old(br) {
    const errs = [], p = await page(br, { viewport: { width: 390, height: 800 } }, errs); let on = true;
    await p.route(/gc-exec/, r => on ? r.fulfill({ contentType: 'application/json', body: '{"ok":false,"error":"bad request","backend":"2026-12-09.gc-backend-v9.6"}' }) : r.continue());
    await begin(p, '?test=1'); await p.goto(BASE + '/gc/final/?test=1#P029/1'); await answer(p); await p.waitForTimeout(2000);
    ok('kept while the backend is old', await p.evaluate(k => { const j = Object.values(JSON.parse(localStorage.getItem(k)).pt.P029.j)[0]; return j.ok && !j.sent; }, KEY)); await p.goto(BASE + '/gc/final/?test=1#'); await p.waitForSelector('.gf-pc'); await p.waitForTimeout(800); ok('waiting notice', /1/.test(await p.textContent('#unsent')));
    await p.click('[data-act=restart]'); await p.click('[data-act=restartYes]'); await p.waitForSelector('input[name=elig]'); on = false; await p.reload(); await p.waitForTimeout(500); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(1500);
    ok('sent after the update, also after a new start', await p.evaluate(() => (JSON.parse(localStorage.getItem('gc:final:unsent:v1')) || []).length === 0) && table((await sheets(p)).GC_Final).some(r => r.Patient === 'P029')); ok('no errors', !errs.length, errs); await p.context().close();
  },
  async tabs(br) {
    const errs = [], a = await page(br, { viewport: { width: 390, height: 800 } }, errs); await begin(a, '?preview=1'); const b = await a.context().newPage(); await b.route(/jsdelivr/, r => r.abort());
    await a.goto(BASE + '/gc/final/?preview=1#P029/1'); await b.goto(BASE + '/gc/final/?preview=1#P054/1'); await answer(a); await answer(b); await nextItem(a); await nextItem(b); await a.waitForTimeout(700);
    ok('two tabs keep both answers', await a.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); return ['P029', 'P054'].every(x => Object.values(s.pt[x].j).some(j => j.ok)); }, PKEY));
    await b.goto(BASE + '/gc/final/?preview=1#'); await b.waitForSelector('.gf-pc'); await b.click('[data-act=restart]'); await b.click('[data-act=restartYes]'); await a.waitForSelector('input[name=elig]'); ok('new start in one tab ends the other', await a.evaluate(k => localStorage.getItem(k) === null, PKEY)); ok('no errors', !errs.length, errs); await a.context().close();
  },
  async closed(br) { const p = await page(br, {}, []); await p.goto(BASE + '/gc/final/'); await p.waitForSelector('main a.btn'); ok('closed without the flag', !(await p.$('input'))); await p.context().close(); }
};
(async () => {
  const br = await chromium.launch(); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const r of RUNS) { const f0 = fails; try { await RUN[r](br); } catch (e) { fails++; console.log('✗ ' + r + ' stopped: ' + String(e).slice(0, 700)); } console.log((fails === f0 ? 'PASS ' : 'FAIL ') + r); }
  await br.close(); console.log(fails ? fails + ' FAILED, ' + oks + ' ok' : 'ALL PASS (' + oks + ' checks)'); process.exit(fails ? 1 : 0);
})();
