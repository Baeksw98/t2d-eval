/* /gc/final/ (set v13: patient → whole material → per major disagreement whose opinion the physician follows, and why).
 *   node tools/e2e_gc_final.js <base url> [--run=name,…] [--dev=iphone,se-dark,ipad,desk-en] [--patients=P004,…] [--shots=dir]        runs: preview, types, resume, all, popups, backend, partial, lose, old, tabs, closed
 * preview (no POST): iphone / 320 dark / iPad / desktop EN, layout, blinding, back button, resume · all: every item of every patient
 * renders (and the group position label) · types: Type A–D (picker, ?type=, cards, switching, hash, order of the items, finished notices) ·
 * resume: the question a new tab asks · backend: a real test session on the mock (tools/mock_gas_server.js) → GC_Final · old: a backend that rejects the action
 * keeps the answers on the device · popups: every pop-up of every item opens with its content and closes by ✕, outside, Esc and 「뒤로」 without leaving the item ·
 * partial: answers reach the server without 「다음」, also half answered; reasons: chips, free text, a change of the rater, neither rater + the right verdict, the backend before v10.5, a session of set v12; slow server; blocked storage · lose: two tabs on one judgment, two start screens, a finish not sent before a new start · tabs: two tabs merge · closed: without the flag the page is shut. Never run it on the live site. */
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = (process.argv[2] || 'http://localhost:8123').replace(/\/$/, ''), arg = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').split('=')[1];
if (/asclep\.org/.test(BASE)) { console.error('not on the live site'); process.exit(2); }
const RUNS = (arg('run') || 'preview,types,resume,all,popups,backend,partial,reasons,lose,old,tabs,closed').split(','), SHOTS = arg('shots');
const INDEX = JSON.parse(fs.readFileSync(path.join(__dirname, '../gc/final/data/index.json')));
const data = id => JSON.parse(fs.readFileSync(path.join(__dirname, '../gc/final/data', id + '.json')));
const tyOf = id => INDEX.types.find(x => x.id === id), ptOf = id => INDEX.patients.find(x => x.id === id);
const SIZES = { A: 25, B: 25, C: 25, D: 26 }, WHY = ['answer', 'criterion', 'record', 'guideline', 'clinical'], NO = WHY.map(k => 'no_' + k);
const LB = Object.fromEntries([...fs.readFileSync(path.join(__dirname, '../gc/final/fin.js'), 'utf8').matchAll(/\['((?:no_)?[a-z]+)', '([^']+)', '[^']+'\]/g)].map(m => [m[1], m[2]]));
// the order rule, on its own (not the builder's code): combinations from the fewest disagreements; ties: no combination (c 0) first, letter, number; inside one, question order
function ordered(items) {
  const g = {}; items.forEach(x => (g[x.m + '|' + x.c] = g[x.m + '|' + x.c] || []).push(x));
  const qn = q => q.split('.').reduce((a, v) => a * 100 + +v, 0);
  return Object.values(g).sort((a, b) => a.length - b.length || (a[0].c !== 0) - (b[0].c !== 0) || a[0].m.localeCompare(b[0].m) || a[0].c - b[0].c)
    .flatMap(l => l.slice().sort((x, y) => qn(x.q) - qn(y.q) || (x.el < y.el ? -1 : x.el > y.el ? 1 : 0) || (x.id < y.id ? -1 : 1)));
}
const BLIND = /claude|anthropic|fable|haiku|sonnet|opus|openai|gpt|deep\s*seek|glm|kimi/i, WORDS = /\bRater\b|Phase(?![a-z])|\bundefined\b|\[object|\bNaN\b|SPEC|보정기준|\bgf\.[a-z]|\bca\.[a-z]+\.|\bMet\b|[Hh]uman rater|1단계(?:에서는| 판정| 채점|의 감점|가 틀)|근거 ID|###|감점\(감점\)|Q\d\.\d|\d+명 가운데 \d+명/;
let fails = 0, oks = 0;
const ok = (n, c, x) => { if (c) oks++; else { fails++; console.log('✗ ' + n + (x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 300))); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PTS = (arg('patients') || INDEX.patients.map(x => x.id).join()).split(',');
const KEY = 'gc:final:v1', PKEY = 'gc:final:preview:v1';

async function page(br, opt, errs) {
  const c = await br.newContext(opt || {}), p = await c.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|400|500/.test(m.text())) errs.push(m.text()); });
  await p.route(/jsdelivr/, r => r.abort());
  return p;
}
async function check(p, n) {
  const r = await p.evaluate(() => ({ t: (document.querySelector('dialog[open]:last-of-type') || document.body).innerText, sw: document.documentElement.scrollWidth, w: innerWidth }));
  const m = BLIND.exec(r.t) || WORDS.exec(r.t); ok(n + ': words', !m, m && r.t.slice(Math.max(0, m.index - 40), m.index + 40)); ok(n + ': no sideways scroll', r.sw <= r.w, [r.sw, r.w]);
}
const shot = (p, n) => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: false }) : null;
async function begin(p, q, ty) {
  await p.goto(BASE + '/gc/final/' + q); await p.waitForSelector('input[name=elig]');
  await p.click('label:has(input[name=elig][value=yes])'); await p.click('[data-act=start]');
  ok('start refuses missing fields', (await p.textContent('#err')).length > 5);
  await p.fill('#evName', '시험평가'); for (const f of await p.$$('#evCard fieldset:has(input[type=radio])')) await (await f.$('label')).click();
  await p.check('#evConsent'); await p.click('[data-act=start]');
  ok('start refuses without a Type', /: Type$/.test(await p.textContent('#err')) && !(await p.$('.gf-pc')), await p.textContent('#err'));
  await p.click('[data-act=pickType][data-type=' + (ty || 'A') + ']'); await p.click('[data-act=start]'); await p.waitForSelector('.gf-pc');
}
async function answer(p) {
  await p.waitForSelector('#final');
  await p.click('[data-act=pick][data-v=second]'); await p.click('[data-act=why][data-v=criterion]');
}
async function nextItem(p) { const h = await p.evaluate(() => location.hash); await p.click('[data-act=next]'); await p.waitForFunction(x => location.hash !== x, h, { timeout: 5000 }); }
const sheets = async p => (await p.request.get(BASE + '/__sheets?app=gc')).json();
const onItem = (p, i) => p.waitForFunction(s => document.getElementById('topProgress').textContent.includes(s) && document.getElementById('final'), ' ' + i + '/');
const jump = async (p, id, i) => { await p.evaluate(h => { location.hash = h; }, id + '/' + i); await onItem(p, i); };
const listOf = (p, ty) => p.waitForFunction(h => (document.querySelector('.gf-lh h1') || {}).textContent === h, 'Type ' + ty);
const cards = p => p.$$eval('.gf-pc', a => a.map(e => e.getAttribute('href').slice(1)));
const tt = (p, k, v) => p.evaluate(([k, v]) => T2D.t(k, v), [k, v]);
// write answered items into the preview state (all of each patient, or all but its last one), then reload
async function fill(p, ids, open) {
  await p.evaluate(([k, l]) => { const s = JSON.parse(localStorage.getItem(k)); l.forEach(([id, items, done]) => { const x = s.pt[id] = { opened_at: new Date().toISOString(), ms: 0, j: {} }; items.forEach(i => { x.j[i] = { pick: 'first', final: 'met', why: ['answer'], ok: true, rev: 1, sent: 1, ms: 0 }; }); if (done) x.finished_at = x.opened_at; }); localStorage.setItem(k, JSON.stringify(s)); },
    [PKEY, ids.map(id => [id, id === open ? ptOf(id).items.slice(0, -1) : ptOf(id).items, id !== open])]);
  await p.reload(); await p.waitForSelector('.gf-pc');
}
const table = a => (a || []).slice(1).map(r => Object.fromEntries(a[0].map((h, i) => [h, r[i]])));

const RUN = {
  async popups(br) {
    const errs = [], p = await page(br, devices['iPhone 13'], errs); await begin(p, '?preview=1'); await fill(p, PTS); await p.evaluate(() => sessionStorage.setItem('gc:final:open', JSON.parse(localStorage.getItem('gc:final:preview:v1')).session_id));
    await p.reload(); await p.waitForSelector('.gf-pc'); let n = 0, way = 0;
    const open = () => p.$$eval('dialog[open]', l => l.map(d => ({ h: d.querySelector('h2').textContent.trim(), b: d.querySelector('.gf-dlg-b').innerText.trim(), w: d.scrollWidth <= d.clientWidth + 1, x: d.getBoundingClientRect() })));
    for (const id of PTS) {
      const d = data(id), items = ptOf(id).items;
      for (let i = 0; i < items.length; i++) {
        await jump(p, id, i + 1); const at = '#' + id + '/' + (i + 1), nm = items[i];
        await p.$$eval('details.gf-ev', l => l.forEach(e => { e.open = true; }));
        const bs = await p.$$('#main .btn-s, #main .gf-term'); ok(nm + ': has pop-ups', bs.length >= 3, bs.length);
        const seen = {};
        for (const b of bs) {
          const [act, key, vis] = await b.evaluate(e => [e.dataset.act, e.dataset.t || e.dataset.k || '', e.getClientRects().length > 0]); if (seen[act + key]) continue; seen[act + key] = 1; n++;
          ok(nm + ' ' + act + key + ': visible', vis); const y0 = await b.evaluate(e => { e.scrollIntoView({ block: 'center' }); return scrollY; });
          await b.click(); let o = await open(); ok(nm + ' ' + act + ' ' + key + ': opens with content', o.length === 1 && o[0].h.length > 0 && o[0].b.length > 3 && o[0].w, o.map(x => [x.h, x.b.length, x.w]));
          if (act === 'term') ok(nm + ' term ' + key + ': its own definition', o[0].h === key && o[0].b.replace(/\s+/g, '').slice(0, 20) === d.terms[key].replace(/[\[\]]/g, '').replace(/\s+/g, '').slice(0, 20), [o[0].h, o[0].b.slice(0, 40), (d.terms[key] || '').slice(0, 40)]);
          if (act === 'cl') ok(nm + ' clause ' + key, o[0].h.endsWith(key), o[0].h);
          const inner = act === 'crit' || act === 'cl' || act === 'term' ? await p.$('dialog[open] .gf-term') : null;
          if (inner && n % 3 === 0) { await inner.evaluate(e => e.scrollIntoView({ block: 'center' })); await inner.click(); ok(nm + ' ' + act + ': a term inside opens on top', (await open()).length === 2); await p.goBack(); await sleep(60); ok(nm + ' ' + act + ': 뒤로 closes only the top one', (await open()).length === 1); }
          way = (way + 1) % 4;
          if (way === 0) await p.click('dialog[open] [data-act=close]'); else if (way === 1) await p.keyboard.press('Escape');
          else if (way === 2) await p.mouse.click(3, 3); else await p.goBack();
          await sleep(40); const r = await p.evaluate(() => [document.querySelectorAll('dialog').length, location.hash, scrollY]);
          ok(nm + ' ' + act + ' ' + key + ': closes (' + ['✕', 'Esc', 'outside', '뒤로'][way] + ') and stays on the item', r[0] === 0 && r[1] === at && Math.abs(r[2] - y0) < 3, [r, at, y0]);
        }
      }
    }
    // ✕, then 「뒤로」: exactly one screen back; ✕, then 「다음」
    const P3 = PTS.find(x => ptOf(x).items.length > 2) || 'P029';
    await jump(p, P3, 2); await p.click('[data-act=next]'); await onItem(p, 3); await p.click('[data-act=crit]'); await p.click('dialog[open] [data-act=close]'); await sleep(60); await p.goBack(); await sleep(150);
    ok('after ✕, 뒤로 goes to the item before', await p.evaluate(() => location.hash) === '#' + P3 + '/2', await p.evaluate(() => location.hash));
    await p.click('[data-act=record]'); await p.click('dialog[open] [data-act=close]'); await p.click('[data-act=next]'); await onItem(p, 3); await p.goBack(); await sleep(150); ok('✕, 다음, 뒤로', await p.evaluate(() => location.hash) === '#' + P3 + '/2');
    console.log('pop-ups opened: ' + n); ok('popups: no errors', !errs.length, errs);
  },

  async partial(br) {
    const errs = [], p = await page(br, devices['iPhone 13'], errs); await begin(p, '?test=1', 'B'); const sid = (await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY)).session_id;
    const rows = async (n, f, what) => { let r; for (let i = 0; i < 40; i++) { r = table((await sheets(p))[n]).filter(x => x.SessionId === sid); if (f(r)) return r; await sleep(150); } ok('partial: ' + what, false, r.slice(-3)); return r; };
    await rows('GC_FinalPatients', r => r.length === 1 && r[0].Type === 'B', 'the start is on the server');
    const id = 'P051', I = ptOf(id).items, k = 1, X = data(id).items[k];
    await p.click('.gf-pc[href="#' + id + '"]'); await p.waitForSelector('.lab-table'); await rows('GC_FinalPatients', r => r.some(x => x.Patient === id && x.OpenedAt), 'opening a patient is on the server');
    await p.click('[data-act=judge]'); for (let i = 0; i < k; i++) { await onItem(p, i + 1); await answer(p); await nextItem(p); } await onItem(p, k + 1);
    const row = async (f, what) => (await rows('GC_Final', r => r.some(x => x.ItemId === I[k] && f(x)), what)).find(x => x.ItemId === I[k]);
    ok('partial: the reasons are asked after the choice', !(await p.isVisible('#whyBox')));
    await p.click('[data-act=pick][data-v=first]'); await row(x => x.FinalVerdict_code === X.r[0].v && x.PreferredRater === '첫 번째' && !x.ReasonCodes && x.Status === '일부' && !x.Comment, 'the rater without a reason');
    await p.click('[data-act=next]'); ok('partial: 다음 asks for a reason', (await p.textContent('#err2')).length > 5 && !(await p.textContent('#err')) && await p.evaluate(() => location.hash) === '#' + id + '/' + (k + 1));
    await p.reload(); await onItem(p, k + 1); ok('partial: the half answer is there after a reload', await p.getAttribute('[data-act=pick][data-v=first]', 'aria-checked') === 'true' && await p.isVisible('#whyBox'));
    await p.click('#note'); await p.keyboard.type('쓰다 만 이유'); await row(x => x.Comment === '쓰다 만 이유' && x.Status === '완료' && !x.ReasonCodes, 'a typed reason alone, still typing: completed in the same row');
    ok('partial: nothing counted twice', (await rows('GC_Final', r => r.length === k + 1, 'one row per item')).length === k + 1);
    // the page closes right after a tap
    await p.click('[data-act=why][data-v=clinical]'); await p.goto('about:blank'); await row(x => x.ReasonCodes === 'clinical' && x.Reasons === LB.clinical, 'the last tap before the page closes');
    // a slow server: 마치기 while the last answer is on its way → FinishedAt still arrives
    await p.goto(BASE + '/gc/final/?test=1#' + id + '/' + (k + 1)); await onItem(p, k + 1); await p.route(/gc-exec/, async r => { await sleep(1500); r.continue(); });
    for (let i = k; i < I.length; i++) { await onItem(p, i + 1); await answer(p); if (i < I.length - 1) await nextItem(p); }
    await sleep(1400); await p.click('[data-act=next]'); await p.waitForSelector('.gf-pc');
    let f = []; for (let i = 0; i < 40 && !f.length; i++) { f = table((await sheets(p)).GC_FinalPatients).filter(x => x.SessionId === sid && x.Patient === id && x.FinishedAt && Number(x.ItemsDone) === I.length); await sleep(200); }
    ok('partial: 마친 시각 with a slow server', f.length === 1); await p.unroute(/gc-exec/);
    // storage blocked: the session works and is sent
    const c2 = await br.newContext(devices['iPhone 13']); await c2.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; Storage.prototype.getItem = () => { throw new Error('blocked'); }; });
    const q = await c2.newPage(); q.setDefaultTimeout(8000); q.on('pageerror', e => errs.push('blocked: ' + e)); await q.route(/jsdelivr/, r => r.abort());
    const n0 = table((await sheets(p)).GC_Final).length; await begin(q, '?test=1', 'C'); await q.click('.gf-pc'); await q.waitForSelector('.lab-table'); await q.click('[data-act=judge]'); await answer(q); await nextItem(q); await answer(q);
    let m = 0; for (let i = 0; i < 40 && m < 2; i++) { m = table((await sheets(p)).GC_Final).length - n0; await sleep(150); } ok('blocked storage: answers reach the server', m === 2, m);
    // the keyboard makes the page smaller: the comment box stays above the bar
    await q.setViewportSize({ width: 390, height: 844 }); await q.click('#note'); await q.setViewportSize({ width: 390, height: 420 }); await sleep(200);
    ok('keyboard: the comment box is above the bar', await q.evaluate(() => document.getElementById('note').getBoundingClientRect().bottom <= document.getElementById('bar').getBoundingClientRect().top && document.getElementById('note').getBoundingClientRect().top > 0));
    ok('partial: no errors', !errs.length, errs);
  },

  async preview(br) {
    for (const [name, opt, q] of [['iphone', devices['iPhone 13'], ''], ['se-dark', { viewport: { width: 320, height: 568 }, colorScheme: 'dark', hasTouch: true }, ''], ['ipad', devices['iPad (gen 7)'], ''], ['desk-en', { viewport: { width: 1280, height: 800 } }, '&lang=en']].filter(x => !arg('dev') || arg('dev').split(',').includes(x[0]))) {
      const errs = [], p = await page(br, opt, errs); let posts = 0; p.on('request', r => { if (r.method() === 'POST') posts++; });
      await p.goto(BASE + '/gc/?preview=v13'); await p.waitForURL(/gc\/final\/\?preview=1/); await check(p, name + ' intro'); await shot(p, name + '-1intro');
      await begin(p, '?preview=1' + q, 'B'); ok(name + ' 3 patients of the Type', (await cards(p)).join() === tyOf('B').patients.join(), await cards(p)); await check(p, name + ' list'); await shot(p, name + '-2list');
      const P = data('P051').items;
      await p.click('.gf-pc[href="#P051"]'); await p.waitForSelector('.lab-table'); await check(p, name + ' record'); await shot(p, name + '-3record');
      await p.click('.gf-tabs [data-k=B]'); ok(name + ' tab B', await p.getAttribute('.gf-tabs [data-k=B]', 'aria-selected') === 'true');
      await p.click('.gf-unit[data-unit="1"] summary'); await p.evaluate(() => document.getElementById('answers').scrollIntoView()); await check(p, name + ' answers'); await shot(p, name + '-4answers');
      await p.click('[data-act=judge]'); await p.waitForSelector('#final'); await check(p, name + ' item'); await shot(p, name + '-5item');
      ok(name + ' progress in the top bar', await p.isVisible('#topProgress') && (await p.textContent('#topProgress')).includes(' 1/' + P.length)); ok(name + ' nothing chosen beforehand', !(await p.$('#final [aria-checked=true], #final [aria-pressed=true]')) && !(await p.isVisible('#whyBox')));
      await p.evaluate(() => document.querySelector('.gf-two').scrollIntoView()); await shot(p, name + '-6raters');
      for (const s of await p.$$('.gf-ev summary')) await s.click(); await check(p, name + ' evidence'); await shot(p, name + '-7evidence');
      for (const a of ['record', 'rx', 'whole', 'crit']) { const b = await p.$('main [data-act=' + a + ']'); if (!b) continue; await b.click(); await p.waitForSelector('dialog[open]'); await check(p, name + ' dlg ' + a); await shot(p, name + '-8' + a); await p.keyboard.press('Escape'); await p.waitForSelector('dialog', { state: 'detached' }); }
      const term = await p.$('main .gf-term'); if (term) { await term.click(); await p.waitForSelector('dialog[open]'); await check(p, name + ' term'); await p.click('dialog [data-act=close]'); }
      await p.click('[data-act=next]'); ok(name + ' next needs an answer', (await p.textContent('#err')).length > 3 && /P051\/1/.test(p.url()));
      await answer(p); await p.waitForTimeout(400); await shot(p, name + '-9final'); await nextItem(p); await onItem(p, 2);
      ok(name + ' item 2', /P051\/2/.test(p.url())); await p.goBack(); await p.waitForFunction(() => /P051\/1$/.test(location.hash)); await onItem(p, 1);
      ok(name + ' back keeps the answer', await p.getAttribute('[data-act=why][data-v=criterion]', 'aria-pressed') === 'true' && await p.getAttribute('[data-act=pick][data-v=second]', 'aria-checked') === 'true');
      await p.goto(BASE + '/gc/final/?preview=1' + q + '#P051/12'); await p.reload(); await p.waitForSelector('#final'); ok(name + ' cannot skip ahead', /P051\/2$/.test(p.url()), p.url());
      await onItem(p, 2); await p.click('[data-act=pick][data-v=first]'); await p.click('[data-act=next]'); ok(name + ' a reason is needed', (await p.textContent('#err2')).length > 3 && /P051\/2$/.test(p.url()));
      for (const w of WHY) { const b = await p.$('[data-act=why][data-v=' + w + ']'); const r = await b.boundingBox(); ok(name + ' chip ' + w + ' is large enough and not cut', r.height >= 44 && await b.evaluate(e => e.scrollWidth <= e.clientWidth), r); }
      await sleep(500); await p.evaluate(() => document.getElementById('final').scrollIntoView({ block: 'start' })); await shot(p, name + '-10why'); await check(p, name + ' reasons');
      await p.click('[data-act=pick][data-v=neither]'); await sleep(500); ok(name + ' neither: verdict and its own reasons', await p.isVisible('#verBox') && !(await p.isVisible('#whyYes')) && await p.$$eval('[data-act=final]', l => l.every(b => b.getAttribute('aria-checked') === 'false' && b.getBoundingClientRect().height >= 44)));
      for (const w of NO) { const b = await p.$('[data-act=why][data-v=' + w + ']'); const r = await b.boundingBox(); ok(name + ' chip ' + w + ' is large enough and not cut', r && r.height >= 44 && await b.evaluate(e => e.scrollWidth <= e.clientWidth), r); }
      await p.click('[data-act=next]'); ok(name + ' the right verdict is needed', (await p.textContent('#err3')).length > 3 && !(await p.textContent('#err2')) && /P051\/2$/.test(p.url())); await p.click('[data-act=final][data-v=met]'); await p.click('[data-act=next]'); ok(name + ' then a reason', (await p.textContent('#err2')).length > 3 && !(await p.textContent('#err3')));
      await p.click('[data-act=why][data-v=no_guideline]'); await sleep(500); await p.evaluate(() => document.getElementById('final').scrollIntoView({ block: 'start' })); await shot(p, name + '-10no'); await check(p, name + ' neither'); await p.click('[data-act=why][data-v=no_guideline]'); await p.click('[data-act=pick][data-v=first]');
      await p.goto(BASE + '/gc/final/?preview=1' + q); await p.waitForSelector('.gf-pc'); ok(name + ' list shows progress', (await p.$$('.gf-st.prog')).length === 1); await shot(p, name + '-11list');
      ok(name + ' no POST, no real state', posts === 0 && await p.evaluate(k => localStorage.getItem(k) === null, KEY), posts); ok(name + ' no errors', !errs.length, errs); await p.context().close();
    }
  },
  async all(br) {
    ok('the 101 major disagreements, each once', new Set(INDEX.patients.flatMap(x => x.items)).size === 101 && INDEX.patients.every(x => x.items.every(i => new RegExp('^' + x.id + '-Major-\\d+$').test(i))));
    const errs = [], p = await page(br, { viewport: { width: 390, height: 800 } }, errs); await begin(p, '?preview=1'); let n = 0;
    const only = arg('patients'); for (const q of INDEX.patients.filter(x => !only || only.includes(x.id))) {
      const d = data(q.id);
      ok(q.id + ' items = index', JSON.stringify(d.items.map(x => x.id)) === JSON.stringify(q.items));
      await p.evaluate(([k, id, items]) => { const s = JSON.parse(localStorage.getItem(k)); s.pt[id] = { opened_at: new Date().toISOString(), ms: 0, j: {} }; items.forEach(i => { s.pt[id].j[i] = { pick: 'first', final: 'met', why: ['answer'], ok: true, rev: 1, sent: 1, ms: 0 }; }); localStorage.setItem(k, JSON.stringify(s)); }, [PKEY, q.id, q.items]);
      await p.goto(BASE + '/gc/final/?preview=1#' + q.id); await p.reload(); await p.waitForSelector('.lab-table');
      const lb = await p.evaluate(() => ({ m: T2D.t('gf.model', { k: '@' }), c: T2D.t('gf.combo', { n: '#' }), p: T2D.t('gf.it.pos', { i: '@', n: '#' }) }));
      for (const k of 'ABCD') { await p.click('.gf-tabs [data-k=' + k + ']'); await p.evaluate(() => document.querySelectorAll('details').forEach(x => { x.open = true; })); await check(p, q.id + ' model ' + k); ok(q.id + k + ' 56 answers', (await p.$$('.gf-qa')).length === 56); }
      for (let i = 0; i < d.items.length; i++) {
        const x = d.items[i]; await p.evaluate(h => { location.hash = h; }, q.id + '/' + (i + 1)); await onItem(p, i + 1);
        const same = d.items.filter(y => y.m === x.m && y.c === x.c), want = lb.m.replace('@', x.m) + ' · ' + (x.c ? lb.c.replace('#', x.c) : 'Step 1') + (same.length > 1 ? ' ' + lb.p.replace('@', same.indexOf(x) + 1).replace('#', same.length) : '');
        const got = await p.textContent('.gf-n small'); ok(x.id + ' group position', got === want, [got, want]);
        await p.evaluate(() => document.querySelectorAll('details').forEach(y => { y.open = true; }));
        const r = await p.evaluate(() => ({ v: [...document.querySelectorAll('.gf-r .gf-v')].map(e => e.className.replace('gf-v ', '')), q1: document.querySelectorAll('.gf-ans .q1,.gf-ans .q3').length, q2: document.querySelectorAll('.gf-ans .q2,.gf-ans .q3').length, cl: document.querySelectorAll('main .gf-cl li').length, ans: document.querySelector('.gf-ans').innerText }));
        ok(x.id + ' verdicts', r.v.join() === x.r.map(y => y.v).join(), r.v); ok(x.id + ' criterion', r.cl > 0);
        const u = d.models.find(m => m.k === x.m).units[x.c].ans[x.q]; ok(x.id + ' whole answer', r.ans.replace(/\s/g, '') === u.replace(/\s/g, ''));
        [0, 1].forEach(z => { const has = x.r[z].aq.some(a => u.replace(/\s/g, '').includes(a.q.replace(/\s/g, ''))); ok(x.id + ' quote ' + (z + 1), !has || r['q' + (z + 1)] > 0); });
        const cl = await p.$$eval('.gf-why [data-act=cl]', a => a.map(e => e.dataset.k)), e = d.elements[x.el], ks = e.conds.concat(e.exempts).map(c => /[①-⑳]|\([가-하]\)/.exec(c.k)[0]);
        const cited = x.r.flatMap(y => (y.why.replace(/\[[^\]]*\]/g, '').match(/\([가-하]\)(?!-\d)|[①-⑳](?!-\d)/g) || []).filter(k => ks.includes(k))); ok(x.id + ' every clause a reason names can be opened', cl.join() === cited.join(), [cl, cited]);
        if (cl.length) { await p.click('.gf-why [data-act=cl]'); const o = await p.textContent('dialog[open]'); ok(x.id + ' the clause', o.includes(cl[0]) && o.length > 20, o.slice(0, 60)); await p.keyboard.press('Escape'); await p.waitForSelector('dialog', { state: 'detached' }); }
        const bt = await p.$$eval('#final .gf-b[data-act=pick]:not(.wide)', a => a.map(e => [e.dataset.v, e.querySelector('.gf-v').className.replace('gf-v ', '')].join())); ok(x.id + ' ④ each rater with its verdict, which differ', bt.join(' ') === 'first,' + x.r[0].v + ' second,' + x.r[1].v && x.r[0].v !== x.r[1].v, bt);
        const exK = e.exempts.map(c => /[①-⑳]|\([가-하]\)/.exec(c.k)[0]).filter(k => /[①-⑳]/.test(k) && x.r.some(y => new RegExp(k + '(?!-\\d)').test(y.why))), shownK = await p.$$eval('main .gf-cl li > b', l => l.map(b => b.textContent));
        ok(x.id + ' an exemption a reason argues about is on the screen', exK.every(k => shownK.includes(k)), [exK, shownK]);
        await p.click('[data-act=whole]'); const wh = await p.evaluate(() => ({ h: document.querySelector('dialog[open] .here .gf-hk').textContent, id: document.querySelector('dialog[open] .here').id, m: Object.fromEntries([...document.querySelectorAll('dialog[open] details[open] .gf-qa')].map(q => [q.id.slice(3).replace('-', '.'), [...q.querySelectorAll('mark')].map(m => m.textContent).join('')])) }));
        ok(x.id + ' whole answer: the judged question named', wh.id === 'qa-' + x.q.replace('.', '-') && got.startsWith(wh.h), wh.h);
        const au = d.models.find(m => m.k === x.m).units[x.c].ans, sq = v => v.replace(/\s/g, ''), lost = x.r.flatMap(y => y.aq).filter(a => Object.keys(au).some(q => a.at.includes(q) && sq(au[q]).includes(sq(a.q)) && !sq(wh.m[q] || '').includes(sq(a.q)))); ok(x.id + ' whole answer: every quote marked', !lost.length, lost);
        await p.click('dialog[open] [data-act=tab][data-k=' + (x.m === 'A' ? 'B' : 'A') + ']'); ok(x.id + ' whole answer: no marks in another model', !(await p.$('dialog[open] mark, dialog[open] .here'))); await p.keyboard.press('Escape'); await p.waitForSelector('dialog', { state: 'detached' });
        await check(p, x.id); await p.click('[data-act=crit]'); await check(p, x.id + ' criterion'); await p.keyboard.press('Escape'); n++;
      }
    }
    ok('all items', n === INDEX.patients.filter(x => !only || only.includes(x.id)).reduce((a, x) => a + x.items.length, 0) && (only || n === 101), n); ok('no errors', !errs.length, errs); await p.context().close();
  },
  async types(br) {
    const T = INDEX.types; ok('four Types', T.map(x => x.id).join('') === 'ABCD', T.map(x => x.id));
    for (const x of T) {
      const sum = x.patients.reduce((a, id) => a + ptOf(id).items.length, 0); ok('Type ' + x.id + ' 3 patients, ' + SIZES[x.id] + ' items', x.patients.length === 3 && x.items === SIZES[x.id] && sum === x.items && x.patients.every(id => ptOf(id).type === x.id), [x, sum]);
    }
    const all = T.flatMap(x => x.patients); ok('each patient once', all.length === 12 && new Set(all).size === 12 && INDEX.patients.length === 12 && INDEX.patients.every(q => all.includes(q.id)), all);
    ok('101 items', T.reduce((a, x) => a + x.items, 0) === 101);
    for (const q of INDEX.patients) {
      const d = data(q.id), want = ordered(d.items).map(x => x.id); ok(q.id + ' item order rule', JSON.stringify(q.items) === JSON.stringify(want) && JSON.stringify(d.items.map(x => x.id)) === JSON.stringify(want), [q.items, want]);
      const seq = q.items.map(i => { const x = d.items.find(y => y.id === i); return x.m + x.c; }), runs = []; seq.forEach((k, i) => { if (i && seq[i - 1] === k) runs[runs.length - 1][1]++; else runs.push([k, 1]); });
      ok(q.id + ' each combination together', new Set(runs.map(r => r[0])).size === runs.length, runs); ok(q.id + ' combinations never get smaller', runs.every((r, i) => !i || r[1] >= runs[i - 1][1]), runs);
    }
    const errs = [], p = await page(br, { viewport: { width: 320, height: 640 }, hasTouch: true }, errs);
    for (const [v, want] of [['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['D', 'D'], ['e', ''], ['F', ''], ['z', ''], ['ab', '']]) {
      await p.goto(BASE + '/gc/final/?preview=1&type=' + v); await p.waitForSelector('input[name=elig]');
      const on = await p.$$eval('[data-act=pickType][aria-checked=true]', a => a.map(e => e.dataset.type).join()); ok('?type=' + v + ' preselects ' + (want || 'nothing'), on === want, on);
    }
    await p.click('label:has(input[name=elig][value=yes])'); await check(p, 'picker'); await shot(p, 'types-1picker');
    await begin(p, '?preview=1', 'A');
    // PI 2026-12-30: only the chosen Type is on the list; the others come after it is finished, and only when asked for
    const seenT = q => q.evaluate(() => [...document.querySelectorAll('[data-act=toType]')].map(e => e.dataset.type).join('') + (document.querySelector('main [data-act=more]') ? '+' : ''));
    const listIs = async (ty, n, oth, q = p) => {
      await listOf(q, ty.id); ok(ty.id + ' cards', (await cards(q)).join() === ty.patients.join(), await cards(q));
      const h = await q.textContent('.gf-lh p'); ok(ty.id + ' progress', n === ty.items ? h === await tt(q, 'gf.list.st.done') : h.includes(n + '/' + ty.items), h);
      const o = await seenT(q); ok(ty.id + ' other Types: ' + (oth || 'none'), o === (oth || ''), o);
      if (!oth) ok(ty.id + ' names no other Type', !new RegExp('Type [' + 'ABCD'.replace(ty.id, '') + ']').test(await q.textContent('main')) && !(await q.$('.gf-others')));
    };
    await listIs(tyOf('A'), 0); await check(p, 'list A'); await shot(p, 'types-2list');
    const tab = async (type) => { const q = await p.context().newPage(); q.setDefaultTimeout(8000); q.on('pageerror', e => errs.push(String(e))); await q.route(/jsdelivr/, r => r.abort()); await q.goto(BASE + '/gc/final/?preview=1&type=' + type); await q.waitForSelector('.gf-pc'); return q; };
    for (const x of 'BCDA') { const q = await tab(x); ok('nothing begun: the link of ' + x + ' opens it without a question', !(await q.$('dialog'))); await listIs(tyOf(x), 0, '', q); await q.close(); }
    const a1 = tyOf('A').patients[0]; await listIs(tyOf('A'), 0);
    await p.click('.gf-pc[href="#' + a1 + '"]'); await p.waitForSelector('.lab-table'); await p.click('[data-act=judge]'); await onItem(p, 1); await answer(p); await nextItem(p); await onItem(p, 2);
    await p.evaluate(() => { location.hash = ''; }); await listIs(tyOf('A'), 1);
    const sid = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).session_id, PKEY), stored = (q = p) => q.evaluate(k => JSON.parse(localStorage.getItem(k)), PKEY);
    // a patient of another Type by its address: that Type opens, the one in progress stays in reach — and only that one
    await p.evaluate(() => { location.hash = 'P051'; }); await p.waitForFunction(() => (document.querySelector('.pt-id') || {}).textContent === 'P051');
    await p.click('[data-act=list]'); await listIs(tyOf('B'), 0, 'A'); ok('heading: Types in progress', (await p.textContent('.gf-others h2')) === await tt(p, 'gf.type.begun')); ok('the button of A shows its progress', (await p.textContent('[data-act=toType][data-type=A] small')) === '1/25'); await check(p, 'list with a begun Type');
    await p.click('[data-act=toType][data-type=A]'); await listIs(tyOf('A'), 1, 'B'); ok('card in progress after switching back', (await p.$$('.gf-st.prog')).length === 1);
    await jump(p, a1, 1); ok('answer kept after switching Types', await p.getAttribute('[data-act=pick][data-v=second]', 'aria-checked') === 'true'); ok('same session across Types', (await stored()).session_id === sid);
    // finishing: a patient → a notice; the Type → the question; the other Types only after 「추가로 평가하기」
    await p.evaluate(() => { location.hash = ''; }); await p.click('[data-act=restart]'); await p.click('[data-act=restartYes]'); await p.waitForSelector('input[name=elig]'); await begin(p, '?preview=1', 'B');
    const end = async id => { const n = ptOf(id).items.length; await jump(p, id, n); await answer(p); await p.click('[data-act=next]'); await p.waitForSelector('.gf-pc'); }, note = () => p.$eval('.notice.info', e => e.textContent).catch(() => '');
    const dlg = () => p.$$eval('dialog[open]', a => a.map(d => d.innerText.replace(/\s+/g, ' ')).join('|')), gone = () => p.waitForSelector('dialog', { state: 'detached' });
    const [b1, b2, b3] = tyOf('B').patients;
    await fill(p, [b1], b1); await end(b1); ok('patient finished notice', await note() === await tt(p, 'gf.list.done', { p: b1 }), await note()); ok('not finished: no question', await dlg() === ''); await listIs(tyOf('B'), ptOf(b1).items.length);
    await fill(p, [b1, b2, b3], b3); await end(b3); await p.waitForSelector('dialog[open]'); let txt = await dlg();
    ok('the Type is finished: asked', txt.includes(await tt(p, 'gf.more.t', { t: 'B' })) && txt.includes(await tt(p, 'gf.more.q')) && (await p.$$('dialog')).length === 1, txt); ok('said once', await note() === '');
    ok('no other Type named yet', !/Type [ACD]/.test(txt) && await seenT(p) === '+', txt); ok('focus on 「마치기」', await p.evaluate(() => document.activeElement.dataset.act === 'close' && document.activeElement.textContent === T2D.t('gf.more.n'))); await check(p, 'question'); await shot(p, 'types-3ask');
    await p.click('dialog .gf-btns [data-act=close]'); await gone(); await listIs(tyOf('B'), 25, '+'); await check(p, 'finished list'); await shot(p, 'types-4done');
    await p.reload(); await listIs(tyOf('B'), 25, '+'); ok('not asked again after a reload', await dlg() === '');
    await p.click('main [data-act=more]'); await p.waitForSelector('dialog[open]'); ok('the button opens the other Types', await seenT(p) === 'ACD+', await seenT(p)); ok('each with its number of items', await p.$$eval('dialog [data-act=toType] small', a => a.map(e => e.textContent).join()) === (await Promise.all(['A', 'C', 'D'].map(x => tt(p, 'gf.type.n', { n: SIZES[x] })))).join()); await check(p, 'choose'); await shot(p, 'types-5choose');
    await p.goBack(); await gone(); await listIs(tyOf('B'), 25, '+');
    await jump(p, b3, 1); await jump(p, b3, ptOf(b3).items.length); await p.click('[data-act=next]'); await p.waitForSelector('.gf-pc'); ok('looked through again: a notice, no question', await note() === await tt(p, 'gf.list.typeDone', { t: 'B' }) && await dlg() === '', [await note(), await dlg()]);
    // the question again on a new session: yes → Types in the same pop-up → C
    await p.click('main [data-act=more]'); await p.click('dialog [data-act=toType][data-type=C]'); await gone(); await listIs(tyOf('C'), 0); ok('same session in the next Type', (await stored()).type === 'C' && Object.keys((await stored()).pt).length === 3);
    const [c1, c2, c3] = tyOf('C').patients; await fill(p, [b1, b2, b3, c1, c2, c3], c3); await end(c3); await p.waitForSelector('dialog[open]'); await p.click('dialog [data-act=more]'); ok('yes: the Types in the same pop-up', (await p.$$('dialog')).length === 1 && await seenT(p) === 'ABD+' && (await p.textContent('dialog h2')) === await tt(p, 'gf.more.pick'), await seenT(p));
    ok('the finished one is marked', (await p.textContent('dialog [data-type=B] small')).startsWith('✓')); await p.click('dialog [data-act=toType][data-type=B]'); await gone(); await listIs(tyOf('B'), 25, '+');
    const last = tyOf('A').patients[1]; await fill(p, all, last); await end(last); ok('all finished: a notice, no question', await note() === await tt(p, 'gf.list.allDone') && await dlg() === '', [await note(), await dlg()]); await listIs(tyOf('A'), 25, 'BCD'); await shot(p, 'types-6alldone');
    ok('no errors', !errs.length, errs); await p.context().close();
  },
  async resume(br) {
    const errs = [], p = await page(br, { viewport: { width: 320, height: 640 }, hasTouch: true }, errs); await begin(p, '?preview=1', 'A');
    const tab = async (h) => { const q = await p.context().newPage(); q.setDefaultTimeout(8000); q.on('pageerror', e => errs.push(String(e))); await q.route(/jsdelivr/, r => r.abort()); await q.goto(BASE + '/gc/final/?preview=1' + (h || '')); await q.waitForSelector(h ? '#final' : '.gf-pc, input[name=elig]'); return q; };
    const asked = q => q.$$eval('dialog[open]', a => a.filter(d => d.querySelector('[data-act=resume]')).length);
    let q = await tab(); ok('nothing opened yet: not asked', await asked(q) === 0); await q.close();
    const a1 = tyOf('A').patients[0]; await jump(p, a1, 1); await answer(p); await nextItem(p); await onItem(p, 2);
    ok('the tab in use is not asked', await asked(p) === 0);
    q = await tab(); ok('new tab: asked once', await asked(q) === 1 && (await q.$$('dialog')).length === 1);
    const txt = await q.textContent('dialog'); ok('the question names the Type and progress', txt.includes(await tt(q, 'gf.ask.q')) && txt.includes('Type A') && txt.includes('1/25'), txt); await check(q, 'ask'); await shot(q, 'resume-1ask');
    await q.click('[data-act=resume]'); await q.waitForSelector('dialog', { state: 'detached' }); ok('resume keeps the progress', (await q.textContent('.gf-lh p')).includes('1/25') && (await q.$$('.gf-st.prog')).length === 1);
    await q.reload(); await q.waitForSelector('.gf-pc'); ok('same tab reload: not asked', await asked(q) === 0);
    await jump(q, a1, 1); await q.reload(); await q.waitForSelector('#final'); ok('reload on an item: not asked, answer kept', await asked(q) === 0 && await q.getAttribute('[data-act=pick][data-v=second]', 'aria-checked') === 'true'); await q.close();
    q = await tab('#' + a1 + '/1'); ok('new tab on an item: asked', await asked(q) === 1); await q.click('[data-act=resume]'); await q.waitForSelector('dialog', { state: 'detached' }); ok('resume stays on the item', q.url().endsWith('#' + a1 + '/1') && await q.getAttribute('[data-act=pick][data-v=second]', 'aria-checked') === 'true'); await q.close();
    q = await p.context().newPage(); q.setDefaultTimeout(8000); await q.route(/jsdelivr/, r => r.abort()); await q.goto(BASE + '/gc/final/?preview=1&type=C'); await q.waitForSelector('dialog[open]');
    ok('a link to another Type: the question names the Type in progress', /Type A · 1\/25/.test(await q.textContent('dialog'))); await q.click('[data-act=resume]'); await listOf(q, 'A'); ok('the Type in progress goes on', (await q.textContent('.gf-lh p')).includes('1/25') && !(await q.$('[data-act=toType]'))); await q.reload(); await listOf(q, 'A'); await fill(q, tyOf('A').patients); await q.close();
    q = await p.context().newPage(); q.setDefaultTimeout(8000); await q.route(/jsdelivr/, r => r.abort()); await q.goto(BASE + '/gc/final/?preview=1&type=C'); await q.waitForSelector('dialog[open]'); await q.click('[data-act=resume]'); await listOf(q, 'C'); ok('Type A finished: the link of C opens C', !(await q.$('.gf-others'))); await q.close();
    q = await tab(); await q.click('dialog [data-act=restart]'); await q.waitForSelector('[data-act=restartYes]'); await check(q, 'ask confirm'); await q.click('dialog [data-act=close]'); await q.waitForSelector('dialog', { state: 'detached' });
    ok('cancelled start over keeps the answers', await q.evaluate(k => Object.values(localStorage.getItem(k) ? JSON.parse(localStorage.getItem(k)).pt : {}).some(x => Object.values(x.j).some(j => j.ok)), PKEY)); await q.close();
    q = await tab(); await q.click('dialog [data-act=restart]'); ok('start over asks to confirm', await q.isVisible('[data-act=restartYes]') && await q.evaluate(k => localStorage.getItem(k) !== null, PKEY)); await q.click('[data-act=restartYes]'); await q.waitForSelector('input[name=elig]');
    ok('start over: blank start screen', await q.evaluate(k => localStorage.getItem(k) === null && !document.querySelector('dialog') && !document.querySelector('#evName').value && !document.querySelector('main input:checked') && !document.querySelector('[data-act=pickType][aria-checked=true]'), PKEY));
    await p.waitForSelector('input[name=elig]'); await q.reload(); await q.waitForSelector('input[name=elig]'); ok('nothing to ask afterwards', await asked(q) === 0);
    ok('no errors', !errs.length, errs); await p.context().close();
  },
  async backend(br) {
    const errs = [], p = await page(br, devices['iPhone 13'], errs); await begin(p, '?test=1', 'D'); await p.waitForTimeout(800);
    const sid0 = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).session_id, KEY); let F = table((await sheets(p)).GC_FinalPatients).filter(r => r.SessionId === sid0); ok('start = one row', F.length === 1 && F[0].Patient === '' && F[0].IsTest === true, F); ok('profile columns', !!F[0].Eval_board_years, F[0]); ok('start row has the Type', F[0].Type === 'D', F[0].Type);
    await p.click('.gf-pc[href="#P054"]'); await p.waitForSelector('.lab-table'); await p.click('[data-act=judge]'); const n = INDEX.patients.find(x => x.id === 'P054').items.length;
    for (let i = 0; i < n; i++) { await onItem(p, i + 1); await p.waitForTimeout(i ? 120 : 1600); await answer(p); if (i === 1) await p.fill('#note', '=의견 "시험"'); await nextItem(p); }
    await p.waitForSelector('.gf-pc'); ok('patient finished notice', (await p.textContent('.notice.info')) === await tt(p, 'gf.list.done', { p: 'P054' })); ok('done mark', (await p.$$('.gf-st.done')).length === 1); await p.waitForFunction(k => { const s = JSON.parse(localStorage.getItem(k)); return Object.values(s.pt.P054.j).every(j => j.sent === j.rev); }, KEY, { timeout: 15000 });
    await p.waitForTimeout(600); let s = await sheets(p), sid = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).session_id, KEY), R = table(s.GC_Final).filter(r => r.SessionId === sid);
    ok('one row per item', R.length === n && new Set(R.map(r => r.ItemId)).size === n, R.length); ok('the verdict of the followed rater', R.every(r => r.PreferredRater === '두 번째' && r.AgreesWith === 'second' && r.FinalVerdict_code === data('P054').items.find(x => x.id === r.ItemId).r[1].v)); ok('reason', R.every(r => r.ReasonCodes === 'criterion' && r.Reasons === LB.criterion && r.Status === '완료'));
    ok('comment', R.some(r => r.Comment === '=의견 "시험"'), R.map(r => r.Comment)); ok('time', R.every(r => r.ActiveSec !== '' && r.ActiveSec >= 0.1), R.map(r => r.ActiveSec)); ok('time up to the answer', R.some(r => r.ActiveSec >= 1.5));
    F = table(s.GC_FinalPatients).filter(r => r.SessionId === sid); ok('Type column', R.every(r => r.Type === 'D') && F[0].Type === 'D', [R[0] && R[0].Type, F[0] && F[0].Type]); ok('patient row', F.length === 1 && F[0].Patient === 'P054' && F[0].ItemsDone === n && !!F[0].FinishedAt, F); ok('other GC sheets untouched', !table(s.GC_Judgments).some(r => r.SessionId === sid) && !table(s.GC_Sessions).some(r => r.SessionId === sid));
    await p.goto(BASE + '/gc/final/?test=1#P054/1'); await p.reload(); await p.waitForSelector('#final'); await p.click('[data-act=pick][data-v=first]'); await p.waitForTimeout(2500);
    await p.click('#note'); await p.keyboard.type('나감'); await p.goto('about:blank'); await p.waitForTimeout(700); ok('a comment typed just before leaving is sent', table((await sheets(p)).GC_Final).some(r => r.SessionId === sid && /나감/.test(r.Comment)));
    R = table((await sheets(p)).GC_Final).filter(r => r.SessionId === sid); ok('a changed answer replaces the row', R.length === n && R.filter(r => r.AgreesWith === 'first').length === 1 && R.find(r => r.AgreesWith === 'first').Changes === 1);
    await p.request.get(BASE + '/__gcsummary?tests=1'); const sum = (await sheets(p)).GC_FinalSummary; ok('summary', !!sum && sum.some(r => String(r[0]).startsWith('[5]')), sum && sum.length);
    const d0 = a => { const i = a.findIndex(r => String(r[0]).startsWith('[0]')); return i < 0 ? [] : a.slice(i + 1, i + 9).find(r => r[0] === 'D') || []; }, D = d0(sum);
    const got = new Set(table((await sheets(p)).GC_Final).filter(r => r.SetId === INDEX.set_id && tyOf('D').patients.includes(r.Patient)).map(r => r.ItemId)).size;
    ok('summary [0] row of the Type', D[1] === tyOf('D').patients.join(' · ') && D[2] === 26 && got >= n && D[3] === got && D[4] === Math.round(1000 * got / 26) / 10 + '%' && D[5] >= 1 && D[6] === 0, [D, got]);
    await p.request.get(BASE + '/__gcsummary'); const E = d0((await sheets(p)).GC_FinalSummary); ok('summary [0] leaves test answers out', E[3] === 0 && E[5] === 0, E);
    await p.goto(BASE + '/gc/final/?test=1'); await p.waitForSelector('.gf-pc'); ok('same tab: no resume question', !(await p.$('dialog'))); await p.click('[data-act=restart]'); await p.click('[data-act=restartYes]'); await p.waitForSelector('input[name=elig]'); ok('blank after a new start', (await p.inputValue('#evName')) === '' && !(await p.$('main input:checked')) && !(await p.$('[data-act=pickType][aria-checked=true]'))); ok('no errors', !errs.length, errs); await p.context().close();
  },
  async old(br) {
    const errs = [], p = await page(br, { viewport: { width: 390, height: 800 } }, errs); let on = true;
    await p.route(/gc-exec/, r => on ? r.fulfill({ contentType: 'application/json', body: '{"ok":false,"error":"bad request","backend":"2026-12-09.gc-backend-v9.6"}' }) : r.continue());
    await begin(p, '?test=1'); await p.goto(BASE + '/gc/final/?test=1#P029/1'); await answer(p); await p.waitForTimeout(2000);
    ok('kept while the backend is old', await p.evaluate(k => { const j = Object.values(JSON.parse(localStorage.getItem(k)).pt.P029.j)[0]; return j.ok && !j.sent; }, KEY)); await p.goto(BASE + '/gc/final/?test=1#'); await p.waitForSelector('.gf-pc'); await p.waitForTimeout(800); ok('waiting notice', /1/.test(await p.textContent('#unsent')));
    await p.click('[data-act=restart]'); await p.click('[data-act=restartYes]'); await p.waitForSelector('input[name=elig]'); on = false; await p.reload(); await p.waitForTimeout(500); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(1500);
    ok('sent after the update, also after a new start', await p.evaluate(() => (JSON.parse(localStorage.getItem('gc:final:unsent:v1')) || []).length === 0) && table((await sheets(p)).GC_Final).some(r => r.Patient === 'P029')); ok('no errors', !errs.length, errs); await p.context().close();
  },
  async reasons(br) {
    const errs = [], phone = devices['iPhone 13'], st = q => q.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY), id = tyOf('C').patients[0], X = data(id).items[0];
    const row = async (p, sid, f, what) => { let r; for (let i = 0; i < 40; i++) { r = table((await sheets(p)).GC_Final).filter(x => x.SessionId === sid && x.ItemId === X.id); if (r.length === 1 && f(r[0])) { ok('reasons: ' + what, true); return r[0]; } await sleep(150); } ok('reasons: ' + what, false, r); };
    const on = p => p.$$eval('[data-act=why][aria-pressed=true]', l => l.map(b => b.dataset.v).join());
    const p = await page(br, phone, errs); await begin(p, '?test=1', 'C'); const sid = (await st(p)).session_id; await jump(p, id, 1);
    await p.click('[data-act=pick][data-v=second]'); const head = await p.textContent('#whyL'); ok('reasons: the question names the rater', head === await tt(p, 'gf.f.why', { r: await tt(p, 'gf.r.2') }), head);
    const seen = q => q.$$eval('[data-act=why]', l => l.filter(b => b.offsetParent).map(b => b.dataset.v).join()); ok('reasons: five, in their order', await seen(p) === WHY.join(), await seen(p));
    await p.click('[data-act=why][data-v=clinical]'); await p.click('[data-act=why][data-v=answer]'); await p.click('[data-act=why][data-v=record]'); await p.click('[data-act=why][data-v=record]'); await p.fill('#note', '목록에 없는 이유\n둘째 줄');
    await row(p, sid, r => r.PreferredRater === '두 번째' && r.FinalVerdict_code === X.r[1].v && r.ReasonCodes === 'answer;clinical' && r.Comment === '목록에 없는 이유\n둘째 줄' && r.Status === '완료', 'several chips, one taken back, and a typed one'); ok('reasons: marked on the screen', await on(p) === 'answer,clinical', await on(p));
    await p.click('[data-act=pick][data-v=first]'); ok('reasons: another rater clears the chips, not the text', await on(p) === '' && await p.inputValue('#note') === '목록에 없는 이유\n둘째 줄' && (await p.textContent('#whyL')) === await tt(p, 'gf.f.why', { r: await tt(p, 'gf.r.1') }));
    await row(p, sid, r => r.PreferredRater === '첫 번째' && r.FinalVerdict_code === X.r[0].v && r.ReasonCodes === '' && r.Changes === 1, 'the change reaches the server');
    await p.fill('#note', '   '); await sleep(1300); await p.click('[data-act=next]'); ok('reasons: blanks are no reason', (await p.textContent('#err2')).length > 5 && p.url().endsWith('/1')); await p.click('[data-act=why][data-v=guideline]'); ok('reasons: the message goes away', !(await p.textContent('#err2')));
    await nextItem(p); await p.goBack(); await onItem(p, 1); ok('reasons: kept on the way back', await on(p) === 'guideline');
    // neither rater: the right verdict is asked, with reasons of its own
    const other = v => v === 'met' ? 'deducted' : 'met', fv = X.r[1].v;
    await p.click('[data-act=pick][data-v=neither]'); ok('neither: its own question and reasons', await seen(p) === NO.join() && await on(p) === '' && await p.isVisible('#verBox') && (await p.textContent('#whyL')) === await tt(p, 'gf.f.whyNo') && (await p.textContent('#noteL')) === await tt(p, 'gf.f.noteNo') && await p.getAttribute('#note', 'placeholder') === await tt(p, 'gf.f.noteNoHint'));
    await row(p, sid, r => r.PreferredRater === '둘 다 아님' && !r.FinalVerdict_code && !r.AgreesWith && r.Status === '일부', 'neither, before the verdict');
    await p.click('[data-act=why][data-v=no_guideline]'); await p.click('[data-act=next]'); ok('neither: 다음 asks for the verdict', (await p.textContent('#err3')).length > 5 && !(await p.textContent('#err2')) && p.url().endsWith('/1'));
    await row(p, sid, r => r.ReasonCodes === 'no_guideline' && !r.FinalVerdict_code && r.Status === '일부', 'neither with a reason but no verdict is half');
    await p.click('[data-act=final][data-v=' + fv + ']'); ok('neither: the message goes away', !(await p.textContent('#err3'))); await p.fill('#note', '근거가 지침과 다름');
    await row(p, sid, r => r.PreferredRater === '둘 다 아님' && r.FinalVerdict_code === fv && r.AgreesWith === 'second' && r.Reasons === LB.no_guideline && r.Comment === '근거가 지침과 다름' && r.Status === '완료', 'neither, verdict and reasons');
    await p.reload(); await onItem(p, 1); ok('neither: there after a reload', await p.getAttribute('[data-act=pick][data-v=neither]', 'aria-checked') === 'true' && await p.getAttribute('[data-act=final][data-v=' + fv + ']', 'aria-checked') === 'true' && await on(p) === 'no_guideline' && await seen(p) === NO.join() && await p.inputValue('#note') === '근거가 지침과 다름');
    await p.click('[data-act=final][data-v=' + other(fv) + ']'); await row(p, sid, r => r.FinalVerdict_code === other(fv) && r.AgreesWith === 'first' && r.PreferredRater === '둘 다 아님' && r.ReasonCodes === 'no_guideline', 'the other verdict keeps the reasons');
    await nextItem(p); await p.goBack(); await onItem(p, 1); await p.click('[data-act=pick][data-v=second]'); ok('neither → a rater: his verdict, his reasons', !(await p.isVisible('#verBox')) && await seen(p) === WHY.join() && await on(p) === ''); await row(p, sid, r => r.PreferredRater === '두 번째' && r.FinalVerdict_code === X.r[1].v && !r.ReasonCodes && r.Comment === '근거가 지침과 다름', 'back to a rater'); await p.context().close();
    // the site on the backend that is deployed before v10.5: reasons and text in one line in Comment
    const o = await page(br, phone, errs); let sent = []; await o.route(/gc-exec/, async r => { const b = r.request().postData(); if (b) sent.push(JSON.parse(b)); r.fulfill({ contentType: 'application/json', body: '{"ok":true,"final_saved":1,"backend":"2026-12-27.gc-backend-v10.2"}' }); });
    await begin(o, '?test=1', 'C'); await jump(o, id, 1); await o.click('[data-act=pick][data-v=first]'); await o.click('[data-act=why][data-v=criterion]'); await o.click('[data-act=why][data-v=clinical]'); await o.fill('#note', '직접'); await sleep(2600);
    const last = sent.flatMap(b => b.items || []).pop(); ok('reasons: v10.2 gets them in the note', last && last.note === `[${LB.criterion} · ${LB.clinical}] 직접` && last.text === '직접' && last.reasons.join() === 'criterion,clinical' && last.prefer === 'first' && last.pick === 'first' && last.final === X.r[0].v, last);
    await o.click('[data-act=pick][data-v=neither]'); await o.click('[data-act=final][data-v=met]'); await o.click('[data-act=why][data-v=no_record]'); await sleep(2600);
    const l2 = sent.flatMap(b => b.items || []).pop(); ok('neither: an older backend gets it in the note, without prefer', l2 && l2.note === `[둘 다 따르지 않음 · ${LB.no_record}] 직접` && l2.pick === 'neither' && l2.prefer === undefined && l2.final === 'met', l2);
    ok('reasons: v10.2 counts as delivered', await o.evaluate(k => Object.values(JSON.parse(localStorage.getItem(k)).pt).every(q => Object.values(q.j).every(j => !j.rev || j.sent === j.rev)), KEY)); await o.context().close();
    // a session of set v12 on this device: its unsent answers are sent, the page starts anew
    const v = await page(br, phone, errs), old = '11111111-2222-4333-8444-' + String(Date.now()).slice(-12); await v.goto(BASE + '/gc/final/?test=1'); await v.waitForSelector('input[name=elig]');
    await v.evaluate(([k, s]) => localStorage.setItem(k, s), [KEY, JSON.stringify({ v: 1, session_id: old, set_id: 'v12', data_version: 'v12.x', type: 'A', evaluator_id: old, device_id: old, is_test: true, created_at: new Date().toISOString(), evaluator: { name: '시험평가', fields: {}, codes: {} }, consent: {}, entry: {}, stored: 1, open: true, hi: 1,
      pt: { P014: { opened_at: new Date().toISOString(), ms: 5, rv: 1, rs: 1, j: { 'P014-Minor-1': { final: 'met', basis: 'both', note: '예전', rev: 2, sent: 0, ok: true, ms: 9, at: new Date().toISOString(), meta: { sev: 'minor', v1: 'met', v2: 'met' } } } } } })]);
    await v.reload(); await v.waitForSelector('input[name=elig]'); ok('v12 session: a new start, no question', !(await v.$('dialog')) && await v.evaluate(k => localStorage.getItem(k) === null, KEY));
    let r = []; for (let i = 0; i < 40 && !r.length; i++) { r = table((await sheets(v)).GC_Final).filter(x => x.SessionId === old); await sleep(150); } ok('v12 session: its answer arrives as it was', r.length === 1 && r[0].SetId === 'v12' && r[0].BasisRight_code === 'both' && r[0].Comment === '예전' && r[0].Status === '완료' && !r[0].PreferredRater, r); await v.context().close();
    ok('reasons: no errors', !errs.length, errs);
  },
  async lose(br) {   // ways to lose an answer found by a random test (2026-12-27): two tabs on one judgment, two start screens, a finish that was not sent before a new start
    const errs = [], phone = devices['iPhone 13'], st = q => q.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    const rows = async (p, n, sid, f, what) => { let r = []; for (let i = 0; i < 40; i++) { r = table((await sheets(p))[n]).filter(x => x.SessionId === sid); if (f(r)) break; await sleep(150); } ok('lose: ' + what, f(r), r.slice(-2)); return r; };
    const tab2 = async (a, h) => { const b = await a.context().newPage(); b.setDefaultTimeout(8000); b.on('pageerror', e => errs.push(String(e))); await b.route(/jsdelivr/, r => r.abort()); await b.goto(BASE + '/gc/final/?test=1' + (h || '')); return b; };
    const pick = (p, k, v) => p.click('[data-act=' + k + '][data-v=' + v + ']'), on = (p, k) => p.$$eval('[data-act=' + k + '][aria-checked=true]', l => l.map(b => b.dataset.v).join());
    for (const deaf of [false, true]) {   // deaf: the first tab never hears of the other one (a page the browser kept in the back/forward cache)
      const n = deaf ? 'deaf tab' : 'same item', a = await page(br, phone, errs); if (deaf) await a.addInitScript(() => addEventListener('storage', e => e.stopImmediatePropagation(), true));
      await begin(a, '?test=1', 'A'); const sid = (await st(a)).session_id, id = tyOf('A').patients[0], it = data(id).items[0], I = it.id;
      await a.click('.gf-pc[href="#' + id + '"]'); await a.click('[data-act=judge]'); await onItem(a, 1);
      const b = await tab2(a, '&resume=1#' + id + '/1'); await onItem(b, 1); await pick(b, 'pick', 'second'); await pick(b, 'why', 'record'); await b.fill('#note', 'B탭'); await rows(b, 'GC_Final', sid, r => r.length === 1 && r[0].Comment === 'B탭', n + ': the second tab is saved');
      if (!deaf) ok('lose: the first tab shows it', await on(a, 'pick') === 'second' && await a.getAttribute('[data-act=why][data-v=record]', 'aria-pressed') === 'true' && await a.isVisible('#whyBox') && await a.inputValue('#note') === 'B탭', [await on(a, 'pick'), await a.inputValue('#note')]);
      await pick(a, 'pick', 'first'); await a.fill('#note', 'A탭 의견'); await rows(a, 'GC_Final', sid, r => r.length === 1 && r[0].FinalVerdict_code === it.r[0].v && r[0].ReasonCodes === '' && r[0].Comment === 'A탭 의견', n + ': the later answer of the first tab counts');
      await sleep(300); ok('lose: ' + n + ': both tabs and the device agree', await on(b, 'pick') === 'first' && await b.inputValue('#note') === 'A탭 의견' && (await st(a)).pt[id].j[I].pick === 'first', [await on(b, 'pick'), await b.inputValue('#note')]);
      await pick(b, 'why', 'clinical'); await rows(a, 'GC_Final', sid, r => r.length === 1 && r[0].AgreesWith === 'first' && r[0].ReasonCodes === 'clinical' && r[0].Comment === 'A탭 의견', n + ': going on in the second tab');
      await a.context().close();
    }
    {   // the device's clock is set back between two taps
      const a = await page(br, phone, errs); await begin(a, '?test=1', 'A'); const sid = (await st(a)).session_id, id = tyOf('A').patients[0]; await a.click('.gf-pc[href="#' + id + '"]'); await a.click('[data-act=judge]'); await onItem(a, 1);
      await pick(a, 'pick', 'second'); await a.evaluate(() => { const N = Date.now; Date.now = () => N() - 60000; }); await pick(a, 'pick', 'first'); ok('lose: clock set back: the screen keeps the tap', await on(a, 'pick') === 'first'); await rows(a, 'GC_Final', sid, r => r.length === 1 && r[0].AgreesWith === 'first', 'clock set back: the later tap counts'); await a.context().close();
    }
    for (const deaf of [false, true]) {   // two start screens; the second one is offline
      const n = deaf ? 'start screens, deaf' : 'start screens', a = await page(br, phone, errs); if (deaf) await a.addInitScript(() => addEventListener('storage', e => e.stopImmediatePropagation(), true));
      await a.goto(BASE + '/gc/final/?test=1'); await a.waitForSelector('input[name=elig]'); const b = await tab2(a); await begin(b, '?test=1', 'A'); const sid = (await st(b)).session_id, id = tyOf('A').patients[0];
      await b.click('.gf-pc[href="#' + id + '"]'); await b.click('[data-act=judge]'); await onItem(b, 1); await a.context().setOffline(true); await pick(b, 'pick', 'first'); await b.fill('#note', '오프라인 답'); await sleep(1300);
      if (deaf) { await a.click('label:has(input[name=elig][value=yes])'); await a.fill('#evName', '둘째 탭'); for (const f of await a.$$('#evCard fieldset:has(input[type=radio])')) await (await f.$('label')).click(); await a.click('.gf-types [data-type=B]'); await a.check('#evConsent'); await a.click('[data-act=start]'); await a.waitForSelector('dialog[open] [data-act=resume]'); await a.click('dialog[open] [data-act=resume]'); }
      await a.waitForSelector('.gf-pc'); ok('lose: ' + n + ': the session begun first goes on', (await st(a)).session_id === sid);
      await a.context().setOffline(false); await rows(b, 'GC_Final', sid, r => r.length === 1 && r[0].Comment === '오프라인 답', n + ': its answer arrives'); await a.context().close();
    }
    {   // 마치기 offline, then another evaluator begins
      const a = await page(br, phone, errs); await begin(a, '?test=1', 'B'); const sid = (await st(a)).session_id, id = tyOf('B').patients[0], N = ptOf(id).items.length; await a.click('.gf-pc[href="#' + id + '"]'); await a.click('[data-act=judge]');
      for (let i = 0; i < N; i++) { await onItem(a, i + 1); await answer(a); if (i < N - 1) await nextItem(a); } await rows(a, 'GC_Final', sid, r => r.length === N, 'all answers of the patient');
      await a.context().setOffline(true); await a.click('[data-act=next]'); await a.waitForSelector('.gf-pc'); await a.click('[data-act=restart]'); await a.click('[data-act=restartYes]'); await a.waitForSelector('input[name=elig]'); await a.context().setOffline(false);
      await rows(a, 'GC_FinalPatients', sid, r => r.some(x => x.Patient === id && x.FinishedAt && Number(x.ItemsDone) === N), '마친 시각 after a new start'); await a.context().close();
    }
    ok('lose: no errors', !errs.length, errs);
  },
  async tabs(br) {
    const errs = [], a = await page(br, { viewport: { width: 390, height: 800 } }, errs); await begin(a, '?preview=1'); const b = await a.context().newPage(); await b.route(/jsdelivr/, r => r.abort());
    await a.goto(BASE + '/gc/final/?preview=1#P029/1'); await b.goto(BASE + '/gc/final/?preview=1#P054/1'); await answer(a); await answer(b); await nextItem(a); await nextItem(b); await a.waitForTimeout(700);
    ok('two tabs keep both answers', await a.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); return ['P029', 'P054'].every(x => Object.values(s.pt[x].j).some(j => j.ok)); }, PKEY));
    await b.goto(BASE + '/gc/final/?preview=1#'); await b.waitForSelector('.gf-pc'); await b.click('[data-act=restart]'); await b.click('[data-act=restartYes]'); await a.waitForSelector('input[name=elig]'); ok('new start in one tab ends the other', await a.evaluate(k => localStorage.getItem(k) === null, PKEY)); ok('no errors', !errs.length, errs); await a.context().close();
  },
  async closed(br) { const p = await page(br, {}, []); await p.route('**/assets/features.js*', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('gc_final: true', 'gc_final: false') }); }); await p.goto(BASE + '/gc/final/'); await p.waitForSelector('main a.btn'); ok('closed without the flag', !(await p.$('input'))); await p.context().close(); }
};
(async () => {
  const br = await chromium.launch(); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const r of RUNS) { const f0 = fails; try { await RUN[r](br); } catch (e) { fails++; console.log('✗ ' + r + ' stopped: ' + String(e).slice(0, 700)); } console.log((fails === f0 ? 'PASS ' : 'FAIL ') + r); }
  await br.close(); console.log(fails ? fails + ' FAILED, ' + oks + ' ok' : 'ALL PASS (' + oks + ' checks)'); process.exit(fails ? 1 : 0);
})();
