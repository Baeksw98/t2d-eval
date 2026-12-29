#!/usr/bin/env node
/* Opening set v12 (T2D_FEATURES.gc_final: false → true): the wiring from /gc/ (set v11), the landing page and the QR pages to /gc/final/.
 *   node tools/e2e_gc_open.js <mock url> [--run=name,…] [--shots=dir]        mock: node tools/mock_gas_server.js (gc_set v11)
 * The flag is set in the browser only (assets/features.js is rewritten by page routing: on, or off to start a v11 session); never run it on the live site.
 * Runs: redirect  landing card, /gc/ with nothing stored → final (params kept, part/resume dropped), ?preview=v11 stays, back button
 *       banner    a final session: 이어서 하기 / 처음부터 다시 (?resume=1 / ?restart=1), finished Type, its unsent answers, 390 px + desktop, KO + EN
 *       go        a v11 session in progress: asked first; 이어서 하기 finishes it on v11; then the done state through ?restart=1
 *       anew      처음부터 다시 하기 with unsent answers (a ?test=1 session): sent once, then /gc/final/, still a test; back button
 *       card      the landing card (?restart=1) on a session in progress and on a next-Part draft; restart=1 reaches /gc/final/
 *       parked    a session parked by an older link: its unsent answers are sent, then /gc/final/
 *       slow      the backend is unreachable: leaves after 8 s, the answers stay queued, the landing page sends them once
 *       qr        /qr/ and /qr/gc/: Types A–D, '.fin' texts, KO + EN, card / poster / present; /qr/main, /qr/ca unchanged
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const BASE = (process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://localhost:8123').replace(/\/$/, '');
if (/asclep\.org/.test(BASE)) { console.error('not on the live site'); process.exit(2); }
const arg = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').split('=')[1];
const RUNS = (arg('run') || 'redirect,banner,go,anew,card,parked,slow,qr').split(','), SHOTS = arg('shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0;
const ok = (n, c, x) => { if (c) passes++; else { fails++; console.log('FAIL ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 400))); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const PHONE = { viewport: { width: 390, height: 844 } }, DESK = { viewport: { width: 1280, height: 800 } };
const RAW_KEY = /(^|[^\w\/.@-])(qr|site|gc|gf|ca|feat)\.[a-z]\w*(\.\w+)*(?![\w\/])(?<!\.(png|svg|pdf|js|css|json))/i;

let QRLIB = null;   // the QR library, served locally (the browser has no way out)
function qrLib() {
  if (QRLIB === null) try { QRLIB = execFileSync('curl', ['-sf', '-m', '15', 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js']).toString(); } catch (_) { QRLIB = ''; }
  return QRLIB;
}
/** T2D_FEATURES.gc_final as the browser sees it, whatever the file says */
const flag = (ctx, on) => ctx.route('**/assets/features.js*', async r => {
  const res = await r.fetch(), body = await res.text(), re = /gc_final: (true|false)/;
  if (!re.test(body)) throw new Error('no gc_final in features.js');
  r.fulfill({ response: res, body: body.replace(re, 'gc_final: ' + on) });
});
async function open(br, opt, o = {}) {
  const ctx = await br.newContext(opt), errs = [], net = { block: false, sent: [] };
  ctx.setDefaultTimeout(8000);
  await ctx.route(/jsdelivr/, r => /qrcode/.test(r.request().url()) && qrLib() ? r.fulfill({ contentType: 'application/javascript', body: qrLib() }) : r.fulfill({ contentType: /\.css/.test(r.request().url()) ? 'text/css' : 'application/javascript', body: '' }));
  await flag(ctx, !o.off);
  await ctx.route(/\/gc-exec/, r => net.block ? r.abort() : r.continue());
  await ctx.addInitScript(() => { navigator.sendBeacon = () => true; });   // a beacon would pass the block
  ctx.on('response', async res => {   // every POST the backend accepted, by msg_id
    if (!/\/gc-exec/.test(res.url()) || res.request().method() !== 'POST') return;
    try { const q = JSON.parse(res.request().postData()), a = await res.json(); if (a.ok) net.sent.push(q); } catch (_) {}
  });
  const watch = p => { p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|ERR_ABORTED|Failed to load resource/.test(m.text())) errs.push(m.text()); }); };
  ctx.on('page', watch);
  const page = await ctx.newPage();
  return { ctx, page, errs, net };
}
const done = async (R, n) => { ok(n + ': no console errors', !R.errs.length, R.errs.slice(0, 4)); await R.ctx.close(); };
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
async function words(p, n, print) {
  const r = await p.evaluate(() => ({ t: document.body.innerText + '\n' + [...document.querySelectorAll('textarea')].map(x => x.value).join('\n') + '\n' + document.title, sw: document.documentElement.scrollWidth, w: document.documentElement.clientWidth }));
  const k = RAW_KEY.exec(r.t), h = /\{[a-z_]+\}/i.exec(r.t);
  ok(n + ': no untranslated key', !k, k && r.t.slice(Math.max(0, k.index - 30), k.index + 50));
  ok(n + ': no {placeholder}', !h, h && r.t.slice(Math.max(0, h.index - 30), h.index + 40));
  if (!print) ok(n + ': no sideways scroll', r.sw <= r.w + 1, [r.sw, r.w]);
}
const url = p => { const u = new URL(p.url()); return { path: u.pathname, q: Object.fromEntries(u.searchParams), hash: u.hash }; };
const atFinal = async (p, n, ms) => { try { await p.waitForURL(/\/gc\/final\//, { timeout: ms || 8000 }); await p.waitForSelector('#main input[name=elig], #main .gf-pc, dialog[open]'); return true; } catch (e) { ok(n + ': arrives at /gc/final/', false, p.url()); return false; } };
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
const table = a => (a || []).slice(1).map(r => Object.fromEntries(a[0].map((h, i) => [h, r[i]])));
const sheets = async p => (await p.request.get(BASE + '/__sheets?app=gc')).json();

async function beginFinal(p) {
  await p.waitForSelector('input[name=elig]');
  await p.click('label:has(input[name=elig][value=yes])'); await p.fill('#evName', '시험평가');
  for (const f of await p.$$('#evCard fieldset')) { const b = await f.$('label'); if (b) await b.click(); }
  if (!(await p.$('.gf-types [aria-checked=true]'))) await p.click('[data-act=pickType] >> nth=0');
  await p.check('#evConsent'); await p.click('[data-act=start]'); await p.waitForSelector('.gf-pc');
}
// ---- set v11 (after tools/e2e_gc_v11.js) ----
const gcState = p => p.evaluate(() => { const a = window.__GC_APP__, s = a.state(); return s && { id: s.session_id, screen: s.screen, part: s.part, test: s.is_test, nJudg: Object.keys(s.judgments || {}).length, outbox: (s.outbox || []).length, step: a.steps()[s.stepIdx] || {} }; });
async function v11(R, q, answers) {
  const p = R.page;
  // a start screen is only reachable while the flag is off: start the session as today's visitor did, then switch the flag on
  await R.ctx.unroute('**/assets/features.js*'); await flag(R.ctx, false);
  await p.goto(BASE + '/gc/?src=e2e' + (q || ''));
  await p.click('[data-elig="yes"]'); await p.fill('#evName', 'E2E 검증자');
  const fields = await p.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await p.click(`#profileFields .seg[data-field="${f}"] button >> nth=${(i + 1) % 3}`);
  if (await p.$('#evConsent')) await p.check('#evConsent');
  await p.click('.part-card[data-part="A"]'); await p.click('#startBtn');
  await p.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; });
  await sleep(450); await p.click('[data-act="next"]'); await sleep(520);
  await pickGo(p, 2);
  await sleep(600);
  R.net.block = !!(answers && answers.unsent);
  for (let k = 0; k < (answers ? answers.n : 2); k++) { await answerItem(p); await p.click('[data-act="next"]'); await sleep(560); }
  await flagOn(R);
  return gcState(p);
}
const flagOn = async R => { await R.ctx.unroute('**/assets/features.js*'); await flag(R.ctx, true); };
async function pickGo(p, k) { await sleep(450); await p.click('[data-pick="' + k + '"]'); await sleep(120); await p.click('#dock [data-act="next"]'); await sleep(700); }
async function answerItem(p) { await p.click('#gcQ1 [data-q1="1"]'); await p.click('#gcQ2 [data-q2="1"]'); await sleep(150); }
async function finishPart(p) {
  for (let g = 0; g < 90; g++) {
    const s = await gcState(p); if (s.screen !== 'eval') break;
    if (await p.$('.gc-sheet [data-act="mod-next"]')) { await p.click('.gc-sheet [data-act="mod-next"]'); await sleep(520); continue; }
    if (s.step.r) { await sleep(450); await p.click('[data-act="next"]'); await sleep(520); }
    else if (s.step.c) await pickGo(p, 1);
    else { await answerItem(p); await p.click('[data-act="next"]'); await sleep(560); }
  }
  await p.waitForSelector('#submitBtn');
  const fields = await p.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await p.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(450); await p.click('#submitBtn');
  await p.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 15000 });
  await p.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 20000 }).catch(() => ok('done: outbox empties', false));
}
/** 「처음부터 다시 하기」 on the question, then the browser's confirm */
async function askNew(p) { p.once('dialog', d => d.accept()); await p.click('#restartBtn'); }
/** the session's judgments in the mock sheet and the successful POSTs that carried them: each once */
async function delivered(R, n, sid, count) {
  await sleep(800);
  const rows = table((await sheets(R.page)).GC_Judgments).filter(r => r.SessionId === sid);
  eq(n + ': GC_Judgments rows / distinct items', [rows.length, new Set(rows.map(r => r.ItemId)).size], [count, count]);
  const sent = R.net.sent.filter(q => q.session_id === sid), ids = sent.map(q => q.msg_id);
  eq(n + ': no payload accepted twice', ids.length - new Set(ids).size, 0);
  return rows;
}
async function backOut(p, n, out, max) {   // presses back until out(url) is true
  let k = 0; const seen = [];
  while (k < (max || 12) && !out(p.url())) { await p.goBack({ waitUntil: 'load' }).catch(() => {}); await sleep(500); k++; seen.push(p.url().replace(BASE, '')); }
  return { presses: k, seen };
}

const RUN = {
  async redirect(br) {
    for (const [dev, lang] of [[PHONE, 'ko'], [DESK, 'en']]) {
      const R = await open(br, dev), p = R.page, n = 'redirect ' + lang;
      await p.goto(BASE + '/?lang=' + lang);
      const desc = (await p.textContent('#pcGc')).trim();
      ok(n + ': card description is the .fin one', lang === 'ko' ? desc === '두 AI 채점이 갈린 판정을 확정' : desc === 'Decide where two AI raters disagree', desc);
      await words(p, n + ' landing'); await shot(p, n + '-landing');
      eq(n + ': card href', (await p.getAttribute('a:has(#pcGc)', 'href')).split('?')[0] + '?' + 'restart=1', 'gc/?restart=1');
      await p.click('a:has(#pcGc)');
      if (await atFinal(p, n)) { eq(n + ': card → path, restart removed by the page', [url(p).path, url(p).q.restart], ['/gc/final/', undefined]); await words(p, n + ' final intro'); }
      await p.goBack(); await sleep(600);
      eq(n + ': back from final → landing (no trap)', url(p).path, '/');
      await p.goto('about:blank');
      await p.goto(BASE + '/gc/?src=qr&site=s1&wave=w2&type=C&test=1&lang=' + lang + '&restart=1&part=A&resume=1');
      if (await atFinal(p, n + ' params')) {
        const q = url(p).q;   // restart / resume are consumed by fin.js
        eq(n + ': params kept, part dropped', q, { src: 'qr', site: 's1', wave: 'w2', type: 'C', test: '1', lang });
        eq(n + ': Type C preselected', await p.getAttribute('.gf-types [data-type=C]', 'aria-checked'), 'true');
      }
      await p.goBack(); await sleep(500); eq(n + ': back leaves /gc/', p.url(), 'about:blank');
      // the address the redirect builds, before fin.js touches it
      const seen = []; p.on('framenavigated', f => { if (f === p.mainFrame()) seen.push(f.url()); });
      await p.goto(BASE + '/gc/?part=B&restart=1&resume=1&src=x'); await atFinal(p, n);
      ok(n + ': redirect keeps restart, drops part and resume', seen.some(u => u.endsWith('/gc/final/?restart=1&src=x')), seen);
      await p.goto(BASE + '/gc/?preview=v11&lang=' + lang); await p.waitForSelector('#eligCard'); await sleep(600);
      eq(n + ': ?preview=v11 never redirects', url(p).path, '/gc/');
      await done(R, n);
    }
    const R = await open(br, PHONE, { off: true }), p = R.page;
    await p.goto(BASE + '/'); eq('flag off: card description', (await p.textContent('#pcGc')).trim(), 'AI가 진료지침으로 채점한 판정 확인');
    await p.goto(BASE + '/gc/'); await p.waitForSelector('#eligCard'); await sleep(500); eq('flag off: /gc/ stays', url(p).path, '/gc/');
    await done(R, 'flag off');
  },

  async banner(br) {
    for (const [dev, lang] of [[PHONE, 'ko'], [DESK, 'en']]) {
      const R = await open(br, dev), p = R.page, n = 'banner ' + lang;
      await p.goto(BASE + '/gc/?src=qr&type=B&test=1&lang=' + lang); await atFinal(p, n);
      eq(n + ': /gc/?src=qr&type=B → Type B preselected', await p.getAttribute('.gf-types [data-type=B]', 'aria-checked'), 'true');
      await beginFinal(p);
      let st = await ls(p, 'gc:final:v1');
      eq(n + ': session type, entry, test', [st.type, st.entry.src, st.entry.type_param, st.is_test, st.open], ['B', 'qr', 'B', true, true]);
      await p.goto(BASE + '/'); eq(n + ': no banner before a patient is opened', await p.$$eval('#resume .resume', e => e.length), 0);
      await p.goto(BASE + '/gc/final/?test=1'); await p.click('.gf-pc'); await p.waitForSelector('.lab-table');
      await p.goto(BASE + '/'); await p.waitForSelector('#resume .resume.gc');
      eq(n + ': banner links', await p.$$eval('#resume .resume.gc a', a => a.map(x => x.getAttribute('href').split('&').filter(s => !/^lang=/.test(s)).join('&'))), ['gc/final/?resume=1&test=1', 'gc/final/?restart=1&test=1']);
      await words(p, n + ' landing banner'); await shot(p, n + '-banner');
      const fresh = await R.ctx.newPage();
      await fresh.goto(BASE + '/'); await fresh.click('#resume .resume.gc a.btn-gc'); await fresh.waitForSelector('.gf-pc'); await sleep(300);
      eq(n + ': 이어서 하기 in a new tab asks nothing, param removed', [await fresh.$$eval('dialog[open]', d => d.length), url(fresh).q.resume], [0, undefined]);
      await fresh.close();
      await p.click('#resume .resume.gc a[data-restart]'); await p.waitForSelector('dialog[open]');
      eq(n + ': 처음부터 다시 asks in the same tab, param removed', url(p).q.restart, undefined);
      await words(p, n + ' ask dialog'); await shot(p, n + '-ask');
      await p.reload(); await p.waitForSelector('.gf-pc'); await sleep(300); eq(n + ': a reload does not ask again', await p.$$eval('dialog[open]', d => d.length), 0);
      await p.goto(BASE + '/?lang=' + lang); await p.click('a:has(#pcGc)'); await atFinal(p, n);
      ok(n + ': the GC card with a final session asks', !!(await p.$('dialog[open]')), p.url());
      await p.goto(BASE + '/');   // a finished Type: no banner
      await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('gc:final:v1')); s.open = false; localStorage.setItem('gc:final:v1', JSON.stringify(s)); });
      await p.reload(); await sleep(300); eq(n + ': finished Type → no banner', await p.$$eval('#resume .resume', e => e.length), 0);
      // a finished Type with an answer that never reached the server: the banner opens the page, which sends it
      const all = JSON.parse(fs.readFileSync(path.join(__dirname, '../gc/final/data/index.json'))).types.find(x => x.id === 'B').patients.map(id => [id, JSON.parse(fs.readFileSync(path.join(__dirname, '../gc/final/data', id + '.json'))).items.map(x => x.id)]);
      await p.evaluate(all => { const s = JSON.parse(localStorage.getItem('gc:final:v1')); all.forEach(([id, l], k) => { const q = s.pt[id] = s.pt[id] || { ms: 1000 }; q.finished_at = new Date().toISOString(); q.j = {};
        l.forEach((i, m) => { q.j[i] = { pick: 'first', final: 'met', why: ['answer'], note: '', ms: 1000, at: new Date().toISOString(), changes: 0, opened: {}, rev: 1, sent: k || m ? 1 : 0, ok: 1 }; }); });
        s.open = false; localStorage.setItem('gc:final:v1', JSON.stringify(s)); }, all);
      await p.reload(); await p.waitForSelector('#resume .resume'); await words(p, n + ' unsent banner'); await shot(p, n + '-unsent');
      await p.click('#resume .resume a.btn-gc, #resume .resume a'); await atFinal(p, n + ' unsent');
      ok(n + ': opening it sends the answer', await p.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('gc:final:v1')); return Object.values(s.pt).every(q => Object.values(q.j).every(j => j.sent >= j.rev)); }, null, { timeout: 6000 }).then(() => true, () => false));
      await p.goto(BASE + '/'); await sleep(300); eq(n + ': sent → no banner', await p.$$eval('#resume .resume', e => e.length), 0);
      await done(R, n);
    }
  },

  async go(br) {
    const R = await open(br, PHONE), p = R.page, n = 'go';
    await p.goto(BASE + '/?from=go');
    const s0 = await v11(R, '&test=1', { n: 2 });
    await p.goto(BASE + '/'); await p.waitForSelector('#resume .resume.gc');
    eq(n + ': banner of the v11 session', await p.getAttribute('#resume .resume.gc a.btn-gc', 'href'), 'gc/?resume=1');
    await p.goto(BASE + '/gc/?test=1'); await p.waitForSelector('#resumeAsk');
    eq(n + ': /gc/ still asks', url(p).path, '/gc/'); await words(p, n + ' ask');
    await p.locator('#resumeAsk button').filter({ hasText: '이어서' }).click(); await sleep(600);
    eq(n + ': 이어서 하기 stays on v11', [url(p).path, (await gcState(p)).screen], ['/gc/', 'eval']);
    await finishPart(p);
    eq(n + ': finished on v11', [url(p).path, (await gcState(p)).screen], ['/gc/', 'done']);
    const jd = (await gcState(p)).nJudg; await delivered(R, n, s0.id, jd);
    // the done screen's 「새 검증」 (the app's own button, history entries of the v11 screens behind it)
    p.on('dialog', d => d.accept());
    await p.click('#newBtn'); await atFinal(p, n + ' done → new', 12000);
    const b = await backOut(p, n, u => !/\/gc\/final\//.test(u));
    console.log('INFO go: back presses from /gc/final/ after the done screen until another page: ' + b.presses + ' ' + JSON.stringify(b.seen));
    ok(n + ': back gets out without repeating the final start screen', b.presses === 1, b);
    await p.goto(BASE + '/gc/?test=1&restart=1');
    if (await atFinal(p, n + ' done → ?restart=1')) eq(n + ': final, test kept', url(p).q.test, '1');
    eq(n + ': nothing left queued', await ls(p, 'gc:state:v2:unsent'), null);
    await done(R, n);
  },

  async anew(br) {
    const R = await open(br, PHONE), p = R.page, n = 'anew';
    const s0 = await v11(R, '&test=1', { n: 2, unsent: true });
    ok(n + ': two answers unsent', s0.outbox > 0 && s0.test === true, s0);
    await p.goto('about:blank');
    await p.goto(BASE + '/'); const home = p.url();
    await p.goto(BASE + '/gc/?test=1&src=e2e'); await p.waitForSelector('#resumeAsk');
    R.net.block = false;
    await askNew(p);
    if (await atFinal(p, n, 12000)) eq(n + ': final, test=1 kept', url(p).q.test, '1');
    eq(n + ': no session, no queue left', [await ls(p, 'gc:state:v2'), await ls(p, 'gc:state:v2:unsent')], [null, null]);
    const rows = await delivered(R, n, s0.id, 2);
    ok(n + ': the rows are test rows', rows.every(r => String(r.IsTest).toLowerCase() === 'true'), rows.map(r => r.IsTest));
    await beginFinal(p);
    eq(n + ': the new final session is a test', (await ls(p, 'gc:final:v1')).is_test, true);
    const sid = (await ls(p, 'gc:final:v1')).session_id; await sleep(700);
    eq(n + ': GC_FinalPatients IsTest', table((await sheets(p)).GC_FinalPatients).filter(r => r.SessionId === sid).map(r => r.IsTest), [true]);
    await p.evaluate(() => { location.hash = ''; });
    const b = await backOut(p, n, u => u === home);
    console.log('INFO anew: back presses from /gc/final/ to the landing page: ' + b.presses + ' ' + JSON.stringify(b.seen));
    ok(n + ': back reaches the landing page without repeating the final start screen', b.presses === 1 && p.url() === home, b);
    await done(R, n);
  },

  async card(br) {
    for (const kind of ['in progress', 'next-Part draft']) {
      const R = await open(br, PHONE), p = R.page, n = 'card ' + kind;
      // a final session in progress too: ?restart=1 must reach /gc/final/ so that it asks
      await p.goto(BASE + '/gc/final/?test=1'); await beginFinal(p); await p.click('.gf-pc'); await p.waitForSelector('.lab-table');
      await p.goto(BASE + '/?lang=ko');
      const s0 = await v11(R, '&test=1', { n: 1 });
      if (kind === 'next-Part draft') {
        await finishPart(p); await sleep(500); await p.click('[data-next-part="B"]'); await p.waitForSelector('#startBtn');
        const d = await ls(p, 'gc:draft:v2'); ok(n + ': a linked draft is stored', !!(d && d.linked), d);
        await p.goto(BASE + '/gc/?test=1'); await p.waitForSelector('#startBtn'); await sleep(400);
        eq(n + ': plain /gc/ continues the draft on v11', url(p).path, '/gc/');
      }
      await p.goto(BASE + '/');
      await p.click('a:has(#pcGc)');
      if (kind === 'in progress') { await p.waitForSelector('#resumeAsk'); await askNew(p); }
      if (await atFinal(p, n, 12000)) { await sleep(300); ok(n + ': the card\'s restart=1 reaches /gc/final/ (it asks about the final session)', !!(await p.$('dialog[open]')), { url: p.url(), dialogs: 0 }); }
      eq(n + ': no v11 session or draft left', [await ls(p, 'gc:state:v2'), await ls(p, 'gc:draft:v2')], [null, null]);
      await done(R, n);
    }
  },

  async parked(br) {
    const R = await open(br, PHONE), p = R.page, n = 'parked';
    const s0 = await v11(R, '&test=1', { n: 2, unsent: true });
    await p.goto(BASE + '/'); ok(n + ': no 「start over」 hint on the card', !(await p.isVisible('#pcGcRestart')));
    await p.evaluate(() => { const v = localStorage.getItem('gc:state:v2'), o = JSON.parse(v); localStorage.setItem('gc:parked:v2:' + o.session_id, v); localStorage.removeItem('gc:state:v2'); });
    R.net.block = false; await p.goto(BASE + '/gc/?test=1');
    if (await atFinal(p, n, 12000)) {
      eq(n + ': nothing parked is left', await p.evaluate(() => Object.keys(localStorage).filter(k => /^gc:parked:/.test(k))), []);
      const rows = table((await sheets(p)).GC_Judgments).filter(r => r.SessionId === s0.id); eq(n + ': its unsent answers arrived once', [rows.length, new Set(rows.map(r => r.ItemId)).size], [2, 2]);
    }
    await done(R, n);
  },

  async slow(br) {
    const R = await open(br, PHONE), p = R.page, n = 'slow';
    const s0 = await v11(R, '&test=1', { n: 2, unsent: true });
    await p.goto(BASE + '/gc/?test=1'); await p.waitForSelector('#resumeAsk');
    await askNew(p); const t0 = Date.now();
    if (await atFinal(p, n, 15000)) { const s = (Date.now() - t0) / 1000; ok(n + ': leaves after about 8 s', s > 6 && s < 12, s); }
    const q = await ls(p, 'gc:state:v2:unsent'); ok(n + ': answers stay queued', q && q.filter(x => x.session_id === s0.id).length >= 2, q && q.length);
    await p.goto(BASE + '/'); await p.waitForSelector('#resume .resume.gc');
    eq(n + ': landing offers to send', await p.$$eval('#resume .resume.gc a', a => a.map(x => x.getAttribute('href'))), ['gc/']);
    await words(p, n + ' landing'); R.net.block = false;
    await p.click('#resume .resume.gc a');
    await atFinal(p, n + ' send', 15000);
    eq(n + ': queue empty', await ls(p, 'gc:state:v2:unsent'), null);
    await delivered(R, n, s0.id, 2);
    await p.goto(BASE + '/'); await sleep(300); eq(n + ': no send banner left', await p.$$eval('#resume .resume', e => e.length), 0);
    await done(R, n);
  },

  async qr(br) {
    for (const [dev, lang] of [[PHONE, 'ko'], [DESK, 'en']]) {
      const R = await open(br, dev), p = R.page, n = 'qr ' + lang;
      const noPart = (label, s) => { const m = /\bParts?\b|[?&]part=/.exec(s); ok(label + ': no Part', !m, m && s.slice(Math.max(0, m.index - 40), m.index + 40)); };
      const all = () => p.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('textarea')].map(x => x.value), ...[...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')), ...[...document.querySelectorAll('[aria-label],[alt]')].map(e => e.getAttribute('aria-label') || e.alt)].join('\n'));
      await p.goto(BASE + '/qr/gc/?lang=' + lang); await p.waitForSelector('#msg');
      eq(n + ': Types A–D', await p.$$eval('[data-variant]', b => b.map(x => x.getAttribute('data-variant')).filter(Boolean)), ['A', 'B', 'C', 'D']);
      await words(p, n + ' /qr/gc/'); noPart(n + ' /qr/gc/', await all()); await shot(p, n + '-gc');
      let msg = await p.inputValue('#msg');
      ok(n + ': .fin message', lang === 'ko' ? /어느 쪽 의견을 따르실지와 그 이유/.test(msg) && /25–26문항/.test(msg) && !/소요 시간|AI 감사/.test(msg) : /whose opinion you follow/.test(msg) && /25–26 items/.test(msg) && !/Time:|AI audit/.test(msg), msg);
      await p.click('[data-variant="B"]'); msg = await p.inputValue('#msg');
      ok(n + ': Type B link and note', /\/gc\/\?src=kakao&type=B/.test(msg) && /Type B/.test(msg), msg);
      eq(n + ': address has type=B', url(p).q.type, 'B'); await words(p, n + ' type B'); noPart(n + ' type B', await all());
      await p.reload(); await p.waitForSelector('#msg'); eq(n + ': reload keeps Type B', await p.getAttribute('[data-variant="B"]', 'aria-pressed'), 'true');
      await p.click('#present'); await p.waitForSelector('.present');
      const pt = await p.textContent('.present'); ok(n + ': present names Type B, no Part', /Type B/.test(pt) && !/Part/.test(pt), pt);
      await words(p, n + ' present'); await p.keyboard.press('Escape');
      for (const mode of ['card', 'poster']) {
        await p.goto(BASE + '/qr/gc/?mode=' + mode + '&type=B&lang=' + lang); await sleep(700);
        await words(p, n + ' ' + mode, true); const t = await p.evaluate(() => document.body.innerText); noPart(n + ' ' + mode, t);
        if (mode === 'poster') ok(n + ': poster has the Type B step and the .fin step 3', /Type B/.test(t) && (lang === 'ko' ? /환자 3명/ : /three patients/).test(t), t);
        await shot(p, n + '-' + mode);
      }
      await p.goto(BASE + '/qr/?lang=' + lang); await p.waitForSelector('.qr-card[data-track=gc]');
      await words(p, n + ' hub'); noPart(n + ' hub gc card', await p.evaluate(() => { const c = document.querySelector('.qr-card[data-track=gc]'); return c.innerText + [...c.querySelectorAll('a')].map(a => a.href).join(' '); }));
      // /qr/main and /qr/ca: the same text with the flag on and off
      const O = await open(br, dev, { off: true });
      for (const t of ['main', 'ca']) {
        const read = async pg => { await pg.goto(BASE + '/qr/' + t + '/?lang=' + lang); await pg.waitForSelector('#msg'); return (await pg.evaluate(() => document.querySelector('main').innerText)) + '\n' + await pg.inputValue('#msg'); };
        const a = await read(p), b = await read(O.page);
        ok(n + ': /qr/' + t + ' unchanged', a === b, a.split('\n').filter((l, i) => l !== b.split('\n')[i]).slice(0, 3)); await words(p, n + ' /qr/' + t);
      }
      await done(O, n + ' off'); await done(R, n);
    }
  }
};
(async () => {
  const br = await chromium.launch();
  for (const r of RUNS) { const f0 = fails; try { await RUN[r](br); } catch (e) { fails++; console.log('FAIL ' + r + ' stopped: ' + String(e && e.stack || e).slice(0, 900)); } console.log((fails === f0 ? 'PASS run ' : 'FAIL run ') + r); }
  await br.close(); console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
})();
