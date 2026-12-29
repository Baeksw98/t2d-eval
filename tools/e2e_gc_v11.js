#!/usr/bin/env node
/* GC set v11 (modular flow, PI 2026-12-09) — preview-mode e2e on any mock:  node tools/e2e_gc_v11.js [base url] [--run=name]
 *   record page (first answer of a patient only) → combination page (3 cards, regimen always visible, tap = selection → start)
 *   → 5 judgments → bottom sheet (other regimens · next model · finish) → no sheet when all 3 are done → summary.
 *   Runs: iphone (390, light) · se-dark (320, dark) · ipad-dark (820, dark) · en (390, English) · resume (reload mid-way).
 * Prints PASS / FAIL lines; exit 1 on any failure. Screenshots only with --shots=<dir>.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.argv.slice(2).find(a => /^https?:/.test(a)) || 'http://localhost:8123').replace(/\/$/, '');
const only = (process.argv.find(a => a.startsWith('--run=')) || '').slice(6);
const LIVE = process.argv.includes('--live');   // be-mod against the real site + real backend (test=1 → IsTest rows): the sheets are read by hand afterwards
const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const SET = 'v11';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0;
const ok = (name, cond, extra) => { if (cond) { passes++; console.log('PASS ' + name); } else { fails++; console.log('FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));

const RUNS = {
  iphone: { w: 390, h: 844, theme: 'light', lang: 'ko' },
  'se-dark': { w: 320, h: 568, theme: 'dark', lang: 'ko' },
  'ipad-dark': { w: 820, h: 1180, theme: 'dark', lang: 'ko' },
  en: { w: 390, h: 844, theme: 'light', lang: 'en' },
  resume: { w: 390, h: 844, theme: 'light', lang: 'ko' },
  'be-mod': { w: 390, h: 844, theme: 'light', lang: 'ko', real: true },
  partb: { w: 390, h: 844, theme: 'light', lang: 'ko' },                 // Part A → 「Part B 이어서 검증하기」 → Part B (preview: sends nothing)
  terms: { w: 390, h: 844, theme: 'light', lang: 'ko' },   // PI 2026-12-18: First / Second AI Rater, Agreement / Minor / Major disagreement on every screen (preview)
  'terms-en': { w: 390, h: 844, theme: 'light', lang: 'en' },
  'be-partb': { w: 390, h: 844, theme: 'light', lang: 'ko', real: true },   // the same on a real backend (mock, or --live: IsTest rows)
  // site gc-v11.7 (PI 2026-12-22): ?restart=1 (the landing GC card) with a session in progress asks 이어서 하기 / 처음부터 다시 하기 first
  'card-ask': { w: 390, h: 844, theme: 'light', lang: 'ko' },              // preview link
  'be-card-ask': { w: 390, h: 844, theme: 'light', lang: 'ko', real: true }   // the landing page's card on a mock whose gc_set is v11 (never --live)
};

async function open(browser, R) {
  const ctx = await browser.newContext({ viewport: { width: R.w, height: R.h }, deviceScaleFactor: 1, colorScheme: R.theme });
  // set v12 is open since 2026-12-30 (gc_final: /gc/ leads to /gc/final/): a v11 session can only be started with the flag off
  if (R.real) await ctx.route('**/assets/features.js*', async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('gc_final: true', 'gc_final: false') }); });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  R.page = page; R.errs = errs; R.ctx = ctx;
  return page;
}
const shot = async (R, n) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(250); await R.page.screenshot({ path: path.join(SHOTS, `${R.name}-${n}.png`) }); };
const state = (page) => page.evaluate(() => {
  const a = window.__GC_APP__, s = a.state(), st = a.steps()[s.stepIdx] || {};
  return { idx: s.stepIdx, n: a.steps().length, step: st, screen: s.screen, order: s.order, choices: s.choices, steps: a.steps(),
    nJudg: Object.keys(s.judgments || {}).length };
});
const stepName = (st) => st.r ? 'record' : st.c ? 'choice' : st.i >= 0 ? 'item' : 'other';
const waitNav = (R) => sleep(520);   // NAV_LOCK_MS 450

async function start(R, o) {
  const page = R.page;
  await page.goto(R.real ? `${BASE}/gc/?test=1&reset=1&src=e2e&lang=${R.lang}` : `${BASE}/gc/?preview=${SET}&reset=1&src=e2e&lang=${R.lang}`);
  await page.waitForSelector('#eligCard');
  await page.waitForFunction(() => window.GC_DATA && window.__GC_APP__);
  eq('[' + R.name + '] the page runs set v11', await page.evaluate(() => window.GC_DATA.set_id), SET);
  eq('[' + R.name + '] GC_DATA.flow = mod', await page.evaluate(() => window.GC_DATA.flow), 'mod');
  if (R.scanHook) await R.scanHook('intro / eligibility');
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  await page.fill('#evName', 'E2E 검증자');
  const fields = await page.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#profileFields .seg[data-field="${f}"] button >> nth=${(i + 1) % 3}`);
  if (await page.$('#evConsent')) await page.check('#evConsent');
  await page.click(`.part-card[data-part="${o.part || 'A'}"]`);
  const how = await page.evaluate(() => (document.querySelector('.gc-ak-how') || {}).innerText || '');
  ok('[' + R.name + '] start screen how-to names the choose-then-continue flow and never says 적합한/most appropriate', /./.test(how) && !/적합한|most appropriate/.test(how), how.slice(0, 200));
  await shot(R, '0-start');
  if (R.scanHook) await R.scanHook('start screen (Part chosen)');
  await page.click('#startBtn');
  await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; });
}

async function answerItem(R) {
  const page = R.page;
  await page.waitForSelector('#gcQ1 [data-q1="1"]');
  await page.click('#gcQ1 [data-q1="1"]');
  await page.waitForSelector('#gcQ2 [data-q2="1"]');
  // PI 2026-12-11: 「감사의 독립 채점」 is not on the screen (no panel, no toggle, no wording in the judgment page)
  R.indSeen = (R.indSeen || 0) + await page.evaluate(() => (document.getElementById('gcAkInd') ? 1 : 0) + Array.from(document.querySelectorAll('#main .gc-ak-tgls button')).filter(b => /독립|independent/i.test(b.textContent)).length + (/독립 채점|independent scoring/i.test(document.getElementById('main').innerText) ? 1 : 0));
  R.indN = (R.indN || 0) + 1;
  await page.click('#gcQ2 [data-q2="1"]');
  await sleep(150);
}
/** answers the 5 judgments of the current combination; the last 「다음」 is NOT pressed when stopBefore */
async function doCombo(R, opts) {
  const page = R.page;
  for (let k = 0; k < 5; k++) {
    await answerItem(R);
    if (k === 4 && opts && opts.stopBefore) return;
    await page.click('[data-act="next"]');
    await waitNav(R);
  }
}
const sheetInfo = (page) => page.evaluate(() => {
  const sh = document.querySelector('.gc-sheet');
  if (!sh) return null;
  return { text: sh.innerText, evals: Array.from(sh.querySelectorAll('[data-act="mod-eval"]')).map(b => Number(b.getAttribute('data-k'))),
    next: (sh.querySelector('[data-act="mod-next"]') || {}).textContent || '', chips: sh.querySelectorAll('.drug-chip, .chip, [class*="chip"]').length,
    h: sh.getBoundingClientRect().height, bottom: sh.getBoundingClientRect().bottom };
});
/** tap a card (selection only) and press 「계속」 */
async function pickGo(R, k) {
  await sleep(450);
  await R.page.click('[data-pick="' + k + '"]');
  await sleep(120);
  await R.page.click('#dock [data-act="next"]');
  await sleep(700);
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const topbar = (page) => page.evaluate(() => { const e = document.getElementById('topbarProgress'); return e ? { text: e.innerText, over: e.scrollWidth > e.clientWidth + 1 } : null; });

async function flow(R) {
  const page = R.page, N = '[' + R.name + '] ';
  await start(R, { part: 'A' });
  let s = await state(page);
  eq(N + 'first step = patient record (r) of answer 0', [s.step.r === true, s.step.u, s.idx], [true, 0, 0]);
  eq(N + 'before the first pick: record + choice for the first answer, choice only for the second', s.steps.map(stepName), ['record', 'choice', 'choice']);
  ok(N + 'record page shows the full record and no regimen cards', await page.evaluate(() => !document.querySelector('.gc-pick') && !!document.querySelector('.gc-ak-pt')));
  eq(N + 'topbar on the record page', (await topbar(page)).text.replace(/\s+/g, ' ').includes(R.lang === 'en' ? 'Patient record' : '환자 기록'), true);
  await shot(R, '1-record');
  await sleep(450);
  await page.click('[data-act="next"]');
  await waitNav(R);
  s = await state(page);
  eq(N + 'next → combination page', stepName(s.step), 'choice');
  const cards = await page.evaluate(() => Array.from(document.querySelectorAll('.gc-pick')).map(c => ({ chips: c.querySelectorAll('.gc-pick-btn [class*="chip"], .gc-pick-btn .dc').length, txt: c.querySelector('.gc-pick-btn').innerText.length })));
  eq(N + 'three regimen cards, each with its drugs visible (no tap needed)', [cards.length, cards.every(c => c.txt > 20)], [3, true]);
  ok(N + 'combination page: 「계속」 disabled before any pick, no 적합한', await page.evaluate(() => { const b = document.querySelector('#dock [data-act="next"]'); return !!b && b.getAttribute('aria-disabled') === 'true' && !/적합한/.test(document.body.innerText); }));
  await shot(R, '2-choice');
  await sleep(450);
  // tap card 2: only the selection mark (the page stays), 「계속」 then starts it
  await page.click('[data-pick="2"]');
  await sleep(200);
  const selNow = await page.evaluate(() => ({ sel: Array.from(document.querySelectorAll('.gc-pick')).map(c => c.classList.contains('sel')), pressed: Array.from(document.querySelectorAll('[data-pick]')).map(b => b.getAttribute('aria-pressed')), next: !!document.querySelector('#dock [data-act="next"]:not([aria-disabled="true"])') }));
  eq(N + 'tap → only card 2 is marked, none dimmed, 「계속」 enabled', selNow, { sel: [false, true, false], pressed: ['false', 'true', 'false'], next: true });
  await sleep(700);
  s = await state(page);
  eq(N + 'the page stays on the combination page after the tap (no jump)', [stepName(s.step), ((s.choices || {})[s.order[0]] || { list: [] }).list.length], ['choice', 0]);
  await shot(R, '3-picking');
  await page.click('#dock [data-act="next"]');
  await sleep(700);
  s = await state(page);
  eq(N + 'then the first judgment of combination 2 (5 judgments)', [stepName(s.step), s.n, s.choices[s.order[0]].list.map(x => x.combo)], ['item', 8, [2]]);
  ok(N + 'item page pill shows the combination', await page.evaluate(() => /2/.test((document.querySelector('.case-head .pill') || {}).innerText || '')));
  const tb = await topbar(page);
  ok(N + 'topbar names the combination and fits (' + tb.text.replace(/\s+/g, ' ') + ')', /2/.test(tb.text) && !tb.over, tb);
  await shot(R, '4-item');
  await doCombo(R, { stopBefore: true });
  const lab = await page.evaluate(() => document.querySelector('#dock [data-act="next"]').textContent);
  ok(N + 'last judgment of the combination: the button says it finishes the combination (' + lab + ')', /조합 마치기|Finish this regimen/.test(lab), lab);
  await shot(R, '5-last');
  await page.click('[data-act="next"]');
  await sleep(300);
  let sh = await sheetInfo(page);
  ok(N + 'bottom sheet opens (stays) with the two other regimens and "다음 모델로"', !!sh && JSON.stringify(sh.evals) === '[1,3]' && /다음 모델로|Next model/.test(sh.next), sh);
  ok(N + 'sheet shows each remaining regimen\'s drugs', !!sh && sh.text.length > 60 && /\n/.test(sh.text), sh && sh.text);
  ok(N + 'sheet is not taller than 70% of the screen and stays on screen', !!sh && sh.h <= R.h * 0.72 && sh.bottom <= R.h + 2, sh);
  await shot(R, '6-sheet');
  eq(N + 'no horizontal overflow with the sheet open', await noOverflow(page), true);
  // the sheet stays: a re-render (e.g. language flip) keeps it; Esc closes it, 「이 조합 마치기」 opens it again
  await page.keyboard.press('Escape');
  await sleep(150);
  eq(N + 'Esc closes the sheet', await sheetInfo(page), null);
  await page.click('[data-act="next"]');
  await sleep(300);
  eq(N + 'the finish button opens it again', (await sheetInfo(page) || {}).evals, [1, 3]);
  await sleep(300);
  // evaluate combination 1 from the sheet
  await page.click('[data-act="mod-eval"][data-k="1"]');
  await waitNav(R);
  s = await state(page);
  eq(N + 'combination 1 added: 5 more steps, now on its first judgment', [s.n, stepName(s.step), s.step.i >= 0 && s.choices[s.order[0]].list.map(x => x.combo)], [13, 'item', [2, 1]]);
  // back from the first judgment of the added combination = the combination page (not the other combination's last judgment)
  await page.click('[data-act="back"]');
  await waitNav(R);
  s = await state(page);
  eq(N + '「이전」 from a combination\'s first judgment → the combination page', stepName(s.step), 'choice');
  const tags = await page.evaluate(() => Array.from(document.querySelectorAll('.gc-pick')).map(c => (c.querySelector('.gc-pick-tag') || {}).textContent || ''));
  ok(N + 'combination page marks the evaluated cards (2 done, 1 in progress, 3 none)', /./.test(tags[0]) && /./.test(tags[1]) && tags[2] === '', tags);
  await shot(R, '7-choice-again');
  // tap the card of the finished combination: goes to its first judgment (nothing is added)
  await sleep(450);
  await page.click('[data-pick="2"]');
  await sleep(150);
  await page.click('#dock [data-act="next"]');
  await sleep(800);
  s = await state(page);
  eq(N + 'selecting an evaluated card + 「계속」 adds nothing and opens its judgments', [s.n, s.choices[s.order[0]].list.length, stepName(s.step)], [13, 2, 'item']);
  // go on: finish combination 1 (5 judgments), the third combination via the sheet, then no sheet at the end of the answer
  await sleep(450);
  await page.click('[data-act="back"]'); await waitNav(R);
  await sleep(450);
  s = await state(page);
  eq(N + 'back from the opened combination → the combination page again', stepName(s.step), 'choice');
  await pickGo(R, 1);
  await doCombo(R, { stopBefore: true });
  await page.click('[data-act="next"]'); await sleep(300);
  sh = await sheetInfo(page);
  eq(N + 'sheet again, now only combination 3 is left', sh && sh.evals, [3]);
  await sleep(300);
  await page.click('[data-act="mod-eval"][data-k="3"]'); await waitNav(R);
  await doCombo(R, { stopBefore: true });
  const lab2 = await page.evaluate(() => document.querySelector('#dock [data-act="next"]').textContent);
  ok(N + 'all three evaluated: the last button goes to the next model (no sheet) — ' + lab2, /다음 모델|Next model/.test(lab2), lab2);
  await page.click('[data-act="next"]');
  await waitNav(R);
  s = await state(page);
  eq(N + 'no sheet; the second answer\'s combination page (no record page again — same patient)', [await sheetInfo(page), s.step.u, stepName(s.step)], [null, 1, 'choice']);
  ok(N + 'the second answer\'s page has the key summary and no regimen picked yet', await page.evaluate(() => !!document.querySelector('.gc-ak-pt') && document.querySelectorAll('.gc-pick').length === 3));
  await shot(R, '8-second-answer');
  // second answer: one combination only, then 평가 마치기
  await sleep(450);
  await pickGo(R, 3);
  await doCombo(R, { stopBefore: true });
  const lab3 = await page.evaluate(() => document.querySelector('#dock [data-act="next"]').textContent);
  ok(N + 'last answer: the button finishes with the sheet (' + lab3 + ')', /조합 마치기|Finish this regimen/.test(lab3), lab3);
  await page.click('[data-act="next"]'); await sleep(300);
  sh = await sheetInfo(page);
  ok(N + 'last model\'s sheet offers 평가 마치기', !!sh && /평가 마치기|Finish evaluation/.test(sh.next) && sh.evals.length === 2, sh);
  await shot(R, '9-sheet-last');
  await sleep(300);
  await page.click('[data-act="mod-next"]'); await waitNav(R);
  s = await state(page);
  eq(N + 'finish → the summary screen with 20 judgments (15 + 5)', [s.screen, s.nJudg >= 20], ['final', true]);
  const recap = await page.evaluate(() => ({ subs: document.querySelectorAll('.gc-recap-sub').length, rows: document.querySelectorAll('.gc-recap-row').length,
    more: Array.from(document.querySelectorAll('.gc-recap-unit .link-btn')).map(b => b.textContent) }));
  eq(N + 'summary: combination sub-headings (3 + 1), 20 rows, 「조합 더 평가하기」 only for the answer with a regimen left', [recap.subs, recap.rows, recap.more.length], [4, 20, 1]);
  await shot(R, '10-final');
  eq(N + 'no horizontal overflow on the summary', await noOverflow(page), true);
  // 「조합 더 평가하기」 from the summary → the combination page of that answer, then back to the summary after the added combination
  await page.click('.gc-recap-unit .link-btn');
  await sleep(500);
  s = await state(page);
  eq(N + 'summary → 「조합 더 평가하기」 opens that answer\'s combination page', [s.step.u, stepName(s.step), s.screen], [1, 'choice', 'eval']);
  ok(N + 'the audit\'s independent scoring is never on the screen (' + R.indN + ' judgments seen)', R.indSeen === 0 && R.indN >= 15, [R.indSeen, R.indN]);
  ok(N + 'no page errors', !R.errs.length, R.errs);
}

async function resume(R) {
  const page = R.page, N = '[' + R.name + '] ';
  await start(R, { part: 'B' });
  await sleep(450);
  await page.click('[data-act="next"]'); await waitNav(R);
  await pickGo(R, 1);
  await answerItem(R);
  await page.click('[data-act="next"]'); await waitNav(R);
  await answerItem(R);
  const before = await state(page);
  await page.goto(`${BASE}/gc/?preview=${SET}&resume=1`);
  await page.waitForFunction(() => window.__GC_APP__ && window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval');
  const after = await state(page);
  eq(N + 'reload with resume: the same step and the evaluated combinations are kept', [after.idx, after.n, after.choices[after.order[0]].list.length], [before.idx, before.n, 1]);
  ok(N + 'the second judgment\'s answers survive', after.nJudg >= 2);
  ok(N + 'no page errors', !R.errs.length, R.errs);
}

/** ?restart=1 (the landing GC card · the banner's 처음부터 다시) on a session in progress: the question first (site gc-v11.7).
 *  이어서 하기 → the same session where it stopped; 처음부터 다시 하기 (+ confirm) → the former card result: the session cleared,
 *  a BLANK start screen, the next session's restart_of = the cleared one. Preview: by link. Real (mock only): through the landing page. */
async function cardAsk(R) {
  const page = R.page, N = '[' + R.name + '] ';
  if (R.real && LIVE) { ok(N + 'never run against the live site', false); return; }
  const KEY = 'gc:state:v2', REC = R.real ? 'gc:restart:v2' : 'gc:preview:restart:v2';
  const stored = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
  const viaCard = async () => {
    if (!R.real) { await page.goto(`${BASE}/gc/?preview=${SET}&restart=1&src=e2e`); return; }
    await page.goto(`${BASE}/?src=e2e`, { waitUntil: 'networkidle' });
    const L = await page.evaluate(() => ({ card: document.querySelector('.pick-card.gc').getAttribute('href'),
      hint: !document.getElementById('pcGcRestart').hidden, banner: (document.querySelector('#resume .resume.gc') || {}).innerText || '' }));
    ok(N + 'landing: the GC card links to gc/?restart=1, no "starts over" hint while a session is in progress, the banner offers it',
      /^\/?gc\/\?restart=1/.test(L.card) && !L.hint && /이어서 하기/.test(L.banner), L);
    await page.click('.pick-card.gc');
  };
  await start(R, { part: 'A' });
  await sleep(450);
  await page.click('[data-act="next"]'); await waitNav(R);
  await pickGo(R, 1);
  await answerItem(R);
  await page.click('[data-act="next"]'); await waitNav(R);
  await answerItem(R);
  await sleep(1200);
  const s0 = await stored();
  ok(N + 'a session in progress is stored', !!s0 && s0.screen === 'eval', s0 && s0.screen);

  // 1) the card → the question, nothing cleared
  await viaCard();
  await page.waitForSelector('#resumeAsk');
  const q = await page.evaluate(() => ({ title: document.getElementById('resumeTitle').innerText.trim(),
    btns: Array.from(document.querySelectorAll('#resumeAsk button')).map(b => (b.querySelector('.gc-resume-bt') || b).innerText.trim()), url: location.search }));
  eq(N + 'card on a session in progress: the question 「하던 검증이 있습니다」 with both choices', [q.title, q.btns], ['하던 검증이 있습니다', ['이어서 하기', '처음부터 다시 하기']]);
  const s1 = await stored();
  ok(N + 'nothing cleared while the question shows; ?restart=1 removed from the address', !!s1 && s1.session_id === s0.session_id && !/restart=1/.test(q.url) &&
    (await page.evaluate((k) => localStorage.getItem(k), REC)) === null, q.url);
  await shot(R, 'ask');
  // 2) 이어서 하기 → the same session, the same step
  await page.click('#resumeBtn');
  await page.waitForFunction(() => window.__GC_APP__.state() && window.__GC_APP__.state().screen === 'eval' && !document.getElementById('resumeAsk'));
  const a2 = await page.evaluate(() => { const s = window.__GC_APP__.state(); return { id: s.session_id, idx: s.stepIdx, n: Object.keys(s.judgments || {}).length }; });
  eq(N + '이어서 하기: the same session at the same step with its answers', [a2.id, a2.idx, a2.n >= 2], [s0.session_id, s0.stepIdx, true]);
  await sleep(1200);

  // 3) the card again → 처음부터 다시 하기 (cancel keeps it; confirm clears it) → a blank start screen
  await viaCard();
  await page.waitForSelector('#resumeAsk');
  page.once('dialog', d => d.dismiss());
  await page.click('#restartBtn');
  await sleep(500);
  ok(N + '처음부터 다시 하기 → 취소: the session is kept', ((await stored()) || {}).session_id === s0.session_id && !!(await page.$('#resumeAsk')));
  page.once('dialog', d => d.accept());
  await page.click('#restartBtn');
  await page.waitForSelector('#eligCard');
  const rec = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), REC);
  ok(N + '처음부터 다시 하기 → 확인: the session is cleared', (await stored()) === null);
  ok(N + 'restart record: blank start screen' + (R.real ? ' + restart_of = the cleared session' : ''),
    !!rec && rec.pf && rec.pf.blank === true && !rec.pf.fields && rec.of === (R.real ? s0.session_id : ''), rec);
  await page.click('[data-elig="yes"]');
  await page.waitForSelector('#evaluatorCard');
  const blank = await page.evaluate(() => ({ name: document.getElementById('evName').value,
    on: document.querySelectorAll('#profileFields .seg button[aria-pressed="true"], #profileFields .seg button.on').length,
    part: document.querySelectorAll('.part-card[aria-checked="true"], .part-card.on').length,
    consent: !!(document.getElementById('evConsent') || {}).checked }));
  eq(N + 'the start screen is blank (no name, no profile answer, no Part, consent unchecked)', blank, { name: '', on: 0, part: 0, consent: false });
  ok(N + 'no toast', !(await page.evaluate(() => { const t = document.getElementById('toast'); return t && !t.hidden && t.innerText.trim(); })));

  // 4) the next session carries restart_of (real sessions; a preview sends nothing)
  if (R.real) {
    await page.fill('#evName', 'E2E 검증자');
    const fields = await page.$$eval('#profileFields .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
    for (const [i, f] of fields.entries()) await page.click(`#profileFields .seg[data-field="${f}"] button >> nth=${(i + 1) % 3}`);
    if (await page.$('#evConsent')) await page.check('#evConsent');
    await page.click('.part-card[data-part="A"]');
    await page.click('#startBtn');
    await page.waitForFunction(() => { const s = window.__GC_APP__.state(); return s && s.screen === 'eval' && s.order; });
    const s3 = await page.evaluate(() => { const s = window.__GC_APP__.state(); return { id: s.session_id, of: (s.entry || {}).restart_of, ev: s.evaluator_id }; });
    eq(N + 'the new session: restart_of = the cleared session, the same evaluator id for the same name', [s3.of, s3.ev], [s0.session_id, s0.evaluator_id]);
    await page.waitForFunction(() => !window.__GC_APP__.state().outbox.length, null, { timeout: 20000 }).catch(() => {});
    const sh = await (await fetch(BASE + '/__sheets?app=gc')).json();
    const t = sh.GC_Sessions || [], h = t[0] || [], row = t.slice(1).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]]))).find(r => r.SessionId === s3.id);
    ok(N + 'GC_Sessions.RestartOf of the new session = the cleared session', !!row && row.RestartOf === s0.session_id, row && row.RestartOf);
    // a second card tap right after: the new session is in progress → asked again (not cleared)
    await viaCard();
    await page.waitForSelector('#resumeAsk');
    ok(N + 'card on the new session: asked again, not cleared', ((await stored()) || {}).session_id === s3.id);
  }
  ok(N + 'no page errors', !R.errs.length, R.errs);
}

/** backend mode (a mock whose gc_set is v11): a real session through the real backend code (v9.6) */
async function beMod(R) {
  const page = R.page, N = '[' + R.name + '] ';
  const NET = [];
  if (LIVE) {
    const t0 = Date.now();
    page.on('response', async r => { if (/script\.google(usercontent)?\.com/.test(r.url()) && r.request().method() === 'POST') { let b = ''; try { b = (await r.text()).slice(0, 90); } catch (e) { b = 'ERR ' + e.message; } NET.push(`${Math.round((Date.now() - t0) / 1000)}s ${r.status()} ${b}`); } });
    page.on('requestfailed', r => { if (/script\.google/.test(r.url())) NET.push(`${Math.round((Date.now() - t0) / 1000)}s FAILED ${r.failure() && r.failure().errorText}`); });
  }
  await start(R, { part: 'A' });
  await sleep(450); await page.click('[data-act="next"]'); await waitNav(R);                 // record → combinations
  await pickGo(R, 2);                                                                       // answer 1: combination 2
  await doCombo(R, { stopBefore: true }); await page.click('[data-act="next"]'); await sleep(400);
  await page.click('[data-act="mod-eval"][data-k="1"]'); await waitNav(R);                  // + combination 1
  await doCombo(R, { stopBefore: true }); await page.click('[data-act="next"]'); await sleep(400);
  await page.click('[data-act="mod-next"]'); await waitNav(R);                              // next model (combination 3 left out)
  await pickGo(R, 3);                                                                       // answer 2: combination 3
  await doCombo(R, { stopBefore: true }); await page.click('[data-act="next"]'); await sleep(400);
  await page.click('[data-act="mod-next"]'); await waitNav(R);                              // 평가 마치기 → summary
  let s = await state(page);
  eq(N + 'summary with 15 judgments', [s.screen, s.nJudg], ['final', 15]);
  await page.waitForSelector('#submitBtn', { timeout: 5000 }).catch(() => {});
  ok(N + 'the summary has a submit button', !!(await page.$('#submitBtn')));
  // the end items (선생님 background questions) must be answered before the session can be submitted
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(450);
  await page.click('#submitBtn');
  const done = await page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 15000 }).then(() => true, () => false);
  ok(N + 'the session reached the done screen (' + fields.length + ' end items answered)', done);
  await sleep(2500);
  if (LIVE) {
    // real backend: wait until the outbox is empty (the POSTs went through and the backend answered v9.6), then print the session
    let left = -1;
    for (let i = 0; i < 120; i++) {
      left = await page.evaluate(() => { try { return (window.__GC_APP__.state().outbox || []).length; } catch (e) { return -1; } });   // the session's own outbox (S.outbox)
      if (left === 0) break;
      await sleep(1500);
    }
    if (left !== 0) console.log('NET ' + NET.join('\n NET '), '\nSTATE', JSON.stringify(await page.evaluate(() => { const st = window.__GC_APP__.state(); return { net: st.net, outbox: (st.outbox || []).map(o => o.action), metrics: st.metrics && st.metrics.send_failures }; })));
    ok(N + 'live: nothing left in the outbox (every answer was accepted by the backend)', left === 0, left);
    const info = await page.evaluate(() => { const st = window.__GC_APP__.state(); return { id: st.session_id || st.sid || st.id, keys: Object.keys(st).filter(k => /id$/i.test(k)), ev: (st.evaluator || {}).code }; });
    console.log('LIVE-SESSION ' + JSON.stringify(info));
    ok(N + 'no page errors', !R.errs.length, R.errs);
    return;
  }
  const sh = await (await fetch(BASE + '/__sheets?app=gc')).json();
  const rows = (n) => { const t = sh[n]; if (!t) return []; const h = t[0]; return t.slice(1).map(r => Object.fromEntries(h.map((c, i) => [c, r[i]]))); };
  const ch = rows('GC_Choices'), jd = rows('GC_Judgments'), se = rows('GC_Sessions');
  eq(N + 'GC_Choices: one row per evaluated combination (3), Flow = mod', [ch.length, ch.every(r => r.Flow === 'mod'), ch.map(r => Number(r.ChosenCombo)).sort()], [3, true, [1, 2, 3]]);
  eq(N + 'GC_Judgments: 15 rows', jd.length, 15);
  ok(N + 'GC_Sessions: ItemsDone 15, ItemsSwitched 0, status done', se.length === 1 && Number(se[0].ItemsDone) === 15 && Number(se[0].ItemsSwitched || 0) === 0 && /done|complete/i.test(String(se[0].Status)), se.map(r => [r.ItemsDone, r.ItemsTotal, r.ItemsSwitched, r.Status]));
  const left = await page.evaluate(() => { try { return (window.__GC_APP__.state().outbox || []).length + Object.keys(JSON.parse(localStorage.getItem('gc:state:v2:unsent') || '[]')).length; } catch (e) { return -1; } });
  ok(N + 'nothing left in the outbox (the session\'s own + the restart queue)', left === 0, left);
  ok(N + 'no page errors', !R.errs.length, R.errs);
}


/** drives the current Part with the modular flow: one combination per answer (the first card), then 「평가 마치기」 → the summary */
async function drivePart(R) {
  const page = R.page;
  const seen = { record: 0, choice: 0, item: 0, sheet: 0 };
  for (let g = 0; g < 120; g++) {
    const s = await state(page);
    if (s.screen !== 'eval') break;
    if (await page.$('.gc-sheet [data-act="mod-next"]')) { seen.sheet++; await page.click('.gc-sheet [data-act="mod-next"]'); await waitNav(R); continue; }
    const nm = stepName(s.step);
    if (nm === 'record') { seen.record++; await sleep(450); await page.click('[data-act="next"]'); await waitNav(R); }
    else if (nm === 'choice') { seen.choice++; await pickGo(R, 1); }
    else if (nm === 'item') { seen.item++; await answerItem(R); await page.click('[data-act="next"]'); await sleep(560); }
    else break;
  }
  return seen;
}
async function submitFinal(R, N) {
  const page = R.page;
  await page.waitForSelector('#submitBtn', { timeout: 8000 }).catch(() => {});
  const fields = await page.$$eval('#endItems .seg[data-field]', els => els.map(e => e.getAttribute('data-field')));
  for (const [i, f] of fields.entries()) await page.click(`#endItems .seg[data-field="${f}"] button >> nth=${(i + 2) % 5}`);
  await sleep(450);
  await page.click('#submitBtn');
  return page.waitForFunction(() => window.__GC_APP__.state().screen === 'done', null, { timeout: 20000 }).then(() => true, () => false);
}
const outboxLeft = async (R) => {
  for (let i = 0; i < 120; i++) {
    const n = await R.page.evaluate(() => { try { return (window.__GC_APP__.state().outbox || []).length; } catch (e) { return -1; } });
    if (n === 0) return 0;
    if (!R.real) return n;     // preview keeps its payloads
    await sleep(1500);
  }
  return await R.page.evaluate(() => (window.__GC_APP__.state().outbox || []).length);
};
const sessInfo = (page) => page.evaluate(() => { const x = window.__GC_APP__.state(); return { id: x.session_id, part: x.part, linked: x.linked_session_id || '', ord: x.session_ordinal, done: x.done_parts || [], ev: x.evaluator_id, order: x.order, set: x.set_id, screen: x.screen, nJudg: Object.keys(x.judgments || {}).length }; });

/** Part A → the done screen → 「Part B 이어서 검증하기」 → Part B (same physician, linked session, ordinal 2) */
async function partB(R) {
  const page = R.page, N = '[' + R.name + '] ';
  await start(R, { part: 'A' });
  const a = await drivePart(R);
  let s = await state(page);
  eq(N + 'Part A: summary reached', s.screen, 'final');
  ok(N + 'Part A: record page, 2 combination pages, 10 judgments, 2 sheets seen', a.record === 1 && a.choice === 2 && a.item === 10 && a.sheet === 2, a);
  ok(N + 'Part A: submitted', await submitFinal(R, N));
  const A = await sessInfo(page);
  console.log('PART-A ' + JSON.stringify({ id: A.id, order: A.order }));
  ok(N + 'Part A: the done screen offers Part B', !!(await page.$('[data-next-part="B"]')));
  ok(N + 'Part A: no page errors so far', !R.errs.length, R.errs);
  await sleep(800);
  await page.click('[data-next-part="B"]');
  await page.waitForSelector('#startBtn', { timeout: 8000 });
  await shot(R, 'b-0-start');
  const lead = await page.evaluate(() => document.getElementById('main').innerText.slice(0, 400));
  ok(N + 'continuation start screen has no model name / run id', !/claude|gpt|deepseek|glm|fable|20261209/i.test(lead), lead);
  await sleep(500);
  await page.click('#startBtn');
  await page.waitForFunction(() => { const x = window.__GC_APP__.state(); return x && x.screen === 'eval' && x.part === 'B' && x.order; }, null, { timeout: 15000 });
  let B = await sessInfo(page);
  ok(N + 'Part B: a linked session of the same physician (ordinal 2, Part A done)', B.part === 'B' && B.linked === A.id && B.ord === 2 && JSON.stringify(B.done) === '["A"]' && B.ev === A.ev, B);
  ok(N + 'Part B: the other two answers', B.order.length === 2 && !B.order.some(k => A.order.includes(k)), [A.order, B.order]);
  const first = await state(page);
  console.log('PART-B first step ' + stepName(first.step));
  await shot(R, 'b-1-first');
  const b = await drivePart(R);
  s = await state(page);
  eq(N + 'Part B: summary reached', s.screen, 'final');
  ok(N + 'Part B: 2 combination pages, 10 judgments, 2 sheets', b.choice === 2 && b.item === 10 && b.sheet === 2, b);
  console.log('PART-B steps ' + JSON.stringify(b) + ' (record pages: ' + b.record + ')');
  ok(N + 'Part B: submitted', await submitFinal(R, N));
  B = await sessInfo(page);
  console.log('PART-B ' + JSON.stringify({ id: B.id, order: B.order, nJudg: B.nJudg }));
  eq(N + 'Part B: 10 judgments', B.nJudg, 10);
  ok(N + 'Part B: the done screen offers no further Part', !(await page.$('[data-next-part]')));
  const left = await outboxLeft(R);
  ok(N + (R.real ? 'every answer of both Parts was accepted by the backend (outbox empty)' : 'preview keeps its payloads in the outbox'), R.real ? left === 0 : left > 0, left);
  ok(N + 'no page errors', !R.errs.length, R.errs);
}


/** PI 2026-12-18 — screen words of the modular flow: «AI 채점» → First AI Rater, «AI 감사» → Second AI Rater, ✓ / △ / ✗ → Agreement / Minor /
 *  Major disagreement. Walks Part A (first combination of both answers, every toggle, the criterion dialog, both questions with their reasons,
 *  the summary + end items) and fails if an old word is visible anywhere; the stored payload must keep its canonical (old) values. */
async function terms(R) {
  const page = R.page, N = '[' + R.name + '] ', en = R.lang === 'en';
  const BAD = en ? /(?<!(?:First|Second) )AI (?:rater|audit)|AI audit|Minor error|Verdict corrected|No problem|the audit|(?:First|Second) (?:First|Second)|[Pp]hase/
                 : /AI 채점(?!자)|AI 감사|미세한 오류|판정 보정|문제 없음|Rater|[Dd]isagreement|Agreement|First AI|Second AI|(?:첫 번째|두 번째) (?:첫 번째|두 번째)|채점자자|[Pp]hase/;
  const bad = {}, seen = { first: 0, second: 0, agreement: 0, minor: 0, major: 0 }, pages = { n: 0 };
  const scan = async (where) => {
    const txt = await page.evaluate(() => document.body.innerText);
    pages.n++;
    const lines = txt.split('\n').filter(l => BAD.test(l));
    for (const l of lines) (bad[l.trim().slice(0, 140)] = bad[l.trim().slice(0, 140)] || []).push(where);
    const marks = await page.evaluate(() => Array.from(document.querySelectorAll('.mk')).map(e => e.textContent.replace(/^[^\wㄱ-힣]+/, '').trim()));
    if (en ? /First AI [Rr]ater/.test(txt) : /첫 번째 AI 채점자/.test(txt)) seen.first++;
    if (en ? /Second AI [Rr]ater/.test(txt) : /두 번째 AI 채점자/.test(txt)) seen.second++;
    if (marks.some(m => m === (en ? 'Agreement' : '일치'))) seen.agreement++;
    if (marks.some(m => m === (en ? 'Minor disagreement' : '경미한 불일치'))) seen.minor++;
    if (marks.some(m => m === (en ? 'Major disagreement' : '주요 불일치'))) seen.major++;
    return txt;
  };
  R.scanHook = scan;
  await start(R, { part: 'A' });
  await scan('after start');
  for (let g = 0; g < 80; g++) {
    const s = await state(page);
    if (s.screen !== 'eval') break;
    if (await page.$('.gc-sheet [data-act="mod-next"]')) { await scan('sheet'); await page.click('.gc-sheet [data-act="mod-next"]'); await waitNav(R); continue; }
    const nm = stepName(s.step);
    if (nm === 'record') { await scan('record'); await sleep(450); await page.click('[data-act="next"]'); await waitNav(R); }
    else if (nm === 'choice') { await scan('choice'); await pickGo(R, 1); }
    else if (nm === 'item') {
      const w = 'item ' + s.step.i;
      await page.waitForSelector('#gcQ1 [data-q1="1"]');
      await scan(w + ' ①②');
      if (s.step.i === 0) await shot(R, 'terms-item0-q1');
      for (const b of await page.$$('#main .gc-ak-tgl[data-akt]')) {
        await b.click(); await sleep(120); await scan(w + ' toggle');
        const rb = await page.$('[data-act="rubric"]:visible');
        if (rb) { await rb.click(); await sleep(350); await scan(w + ' criterion dialog'); await page.keyboard.press('Escape'); await sleep(200); }
        await b.click(); await sleep(60);
      }
      await page.click('#gcQ1 [data-q1="0"]'); await sleep(250); await scan(w + ' Q1 disagree');
      await page.click('#gcQ1 [data-q1="1"]');
      await page.waitForSelector('#gcQ2 [data-q2="1"]');
      await sleep(200); await scan(w + ' ③ Q2');
      for (const [kind, kw] of [['Major', en ? 'Major' : '주요 불일치'], ['Minor', en ? 'Minor' : '경미한 불일치'], ['Agreement', en ? 'Agreement' : '일치']]) {
        if (!R['shot' + kind] && await page.evaluate(k => { const m = document.querySelector('.gc-ak-audit .mk'); return !!m && m.textContent.replace(/^[^\wㄱ-힣]+/, '').trim().indexOf(k) === 0; }, kw)) {
          R['shot' + kind] = 1;
          await page.evaluate(() => { const e = document.querySelector('.gc-ak-audit'); if (e) e.scrollIntoView({ block: 'start' }); });
          await shot(R, 'terms-' + kind.toLowerCase());
        }
      }
      for (const b of await page.$$('#main .gc-ak-tgl[data-akt]')) {
        await b.click(); await sleep(120); await scan(w + ' toggle ③');
        const rb = await page.$('[data-act="rubric"]:visible');
        if (rb) { await rb.click(); await sleep(350); await scan(w + ' criterion dialog ③'); await page.keyboard.press('Escape'); await sleep(200); }
        await b.click(); await sleep(60);
      }
      await page.click('#gcQ2 [data-q2="0"]'); await sleep(250); await scan(w + ' Q2 disagree');
      await page.click('#gcQ2 [data-q2="1"]'); await sleep(150);
      await page.click('[data-act="next"]'); await sleep(560);
    } else break;
  }
  const fin = await state(page);
  eq(N + 'summary reached', fin.screen, 'final');
  await scan('summary + end items');
  const payload = await page.evaluate(() => JSON.stringify((window.__GC_APP__.state().outbox || [])) + JSON.stringify(window.__GC_APP__.state().judgments || {}));
  ok(N + 'stored payload keeps the canonical values (no new screen words)', !/First AI Rater|Second AI Rater|Major disagreement|Minor disagreement|First AI rater|Second AI rater|첫 번째 AI 채점자|두 번째 AI 채점자|주요 불일치|경미한 불일치/.test(payload), payload.slice(0, 120));
  console.log('TERMS seen ' + JSON.stringify(seen) + ' screens scanned ' + pages.n);
  const keys = Object.keys(bad);
  ok(N + 'no old word on any screen (' + keys.length + ' distinct lines)', keys.length === 0, keys.slice(0, 12).map(k => k + '  <= ' + [...new Set(bad[k])].slice(0, 3).join(', ')));
  ok(N + 'first / second AI rater and the three marks (agreement, minor, major disagreement) all appear in this language', seen.first > 0 && seen.second > 0 && seen.agreement > 0 && seen.minor > 0 && seen.major > 0, seen);
  ok(N + 'no page errors', !R.errs.length, R.errs);
}

(async () => {
  const names = Object.keys(RUNS).filter(n => only ? n === only : !RUNS[n].real);
  const browser = await chromium.launch();
  for (const n of names) {
    const R = Object.assign({ name: n }, RUNS[n]);
    try {
      await open(browser, R);
      if (n === 'resume') await resume(R); else if (n === 'card-ask' || n === 'be-card-ask') await cardAsk(R); else if (n === 'be-mod') await beMod(R); else if (n === 'partb' || n === 'be-partb') await partB(R); else if (n === 'terms' || n === 'terms-en') await terms(R); else await flow(R);
    } catch (e) {
      fails++; console.log('FAIL [' + n + '] exception — ' + (e && e.message || e)); if (process.env.E2E_STACK) console.log(String(e && e.stack).split('\n').slice(0, 8).join('\n'));
    }
    await R.ctx.close();
  }
  await browser.close();
  console.log(`\n${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
