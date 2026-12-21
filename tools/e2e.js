/**
 * End-to-end run against tools/mock_gas_server.js (or any server that serves the site).
 * Usage: node tools/e2e.js <baseUrl> <outDir> [device=mobile|desktop] [name] [role=resident|specialist|intern|all] [type=A|B] [lang=ko|en]
 *   <baseUrl> is the site root (e.g. http://localhost:8787/) or the CA page itself (…/ca/): the CA evaluation lives at
 *   /ca/ since the landing page took over /, so a site root gets 'ca/' appended. Anything else is used as given.
 *   role 'all' runs the intern, resident and specialist paths one after another (fresh browser context each).
 * Per role: fills the intro (v3.4 profile: role-specific items + the single AI-use question 'ai_freq'), checks that
 * starting without the AI question names it ('AI 사용 빈도를 선택해 주세요.'), completes both cases of the Type with
 * deterministic answers, submits, and checks the evaluator payload (field set per role, ai_freq code). If <baseUrl>
 * serves /__sheets (the mock), also checks the Sessions row (Eval_ai_freq / _code). Screenshots go to <outDir>
 * (case-step shots for the first role only). Prints one JSON line per role; exit 1 if any role reported errors.
 * Language (KO/EN, assets/i18n.js + i18n/ca.js): the page is opened with ?lang=<lang>; expected texts come from the
 * dictionary. Every screen: <html lang> = lang, and in English no Hangul outside case content ([lang="ko"] = patient
 * record / AI output, [data-ugc] = the evaluator's own name, inputs). Every POST to the CA web app is captured: each
 * carries ui_lang = lang and set_id = the active case set (data/cases.js), and stored values stay the canonical Korean label +
 * code in either language. Every screen: no model name / code / run id visible (tools/blinding_regex.js, from cases/models.json);
 * the evaluator's response file (first role, __T2D_APP__.downloadText) is blinded the same way (units_blinded, '<patient>_답변N').
 * First role also: a mid-case language switch (and back) keeps the step, the rating and the timing; the theme button
 * cycles system → light → dark → system and sets <html data-theme>. The language history is sent: session.ui_lang_start,
 * session.ui_lang_switches, case.ui_langs / ui_lang_mixed (case 1 of the first role is seen in both languages).
 * Once per run (live safety): a session saved by the previous, Korean-only version (no language fields) resumes in Korean on a
 * device whose browser language is English (locale en-US) and nothing is saved to 't2d:lang'; a session started in English
 * resumes in English even when 't2d:lang' is gone; an explicit ?lang= wins over the session's language.
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

// UI dictionary, read the same way the page reads it (i18n/ca.js registers ko/en through T2D.i18n.add)
const DICT = (() => {
  const d = { ko: {}, en: {} };
  new Function('T2D', fs.readFileSync(path.join(__dirname, '..', 'i18n', 'ca.js'), 'utf8'))({ i18n: { add: (x) => { Object.assign(d.ko, x.ko); Object.assign(d.en, x.en); } } });
  return d;
})();
const T = (lang, key, vars) => String(DICT[lang][key] !== undefined ? DICT[lang][key] : DICT.ko[key]).replace(/\{(\w+)\}/g, (m, n) => (vars && n in vars ? vars[n] : m));
const HANGUL = /[\uac00-\ud7a3]/;
// the active case set of this checkout (tools/build_cases.py): payloads carry its set_id
const ACTIVE_SET = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '..', 'data', 'cases.js'), 'utf8'))(w); return (w.T2D_DATA && w.T2D_DATA.set_id) || 'v1'; })();
const BLIND = require('./blinding_regex').blindingRegex();
// Phase score 1–3 → 부족한 점 (config.js PHASE_REASONS, REASON_MAX_SCORE): codes + canonical Korean labels
const CFG_CA = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8'))(w); return w.T2D_CONFIG; })();
const CFG_STRENGTHS = CFG_CA.PHASE_STRENGTHS;
const PR = CFG_CA.PHASE_REASONS, PR_MAX = CFG_CA.REASON_MAX_SCORE;
const PR_KO = Object.fromEntries(PR.map(r => [r.id, r.label]));
// deterministic shortcomings per phase score ≤ 3 (p4 = 3: two reasons; p5 = 2: 'other' + text)
// optional free comment on a 5-point step (PI 2026-12-22): always open, any score; 450 chars > the old 200-char column limit
const NOTE_P2 = 'E2E 의견 p2: ' + '가이드라인 근거는 좋으나 과정 설명이 불충분함. '.repeat(18);
// which items (2.1 · 2.2 …) the comment is about: multi-select chips under the box, any score
const PLAN_STRENGTHS = { p2: ['st_complete', 'st_actionable'], p3: ['st_rationale'], p4: ['st_correct'], p5: ['st_individualized'] };   // '좋았던 점': optional, any score 1–5
const OPT_REASON_P3 = 'not_actionable';   // '부족한 점' is optional at 4–5 points: p3 (4 points) keeps one chip
const PLAN_ITEMS = { p2: ['2.1', '2.3'], p5: ['5.2'] };
const PLAN_REASONS = { p4: { codes: ['missing', 'weak_rationale'], other: '' }, p5: { codes: ['incorrect', 'not_actionable'], other: '' } };
const NOTE_P5 = 'E2E 의견 p5: =SUM(A1) 용량 근거가 없음';   // free comment (no 기타 chip any more)
// visible text with Hangul outside case content (patient record / AI output carry lang="ko"), the evaluator's name and inputs
async function hangulInChrome(page) {
  return page.evaluate(() => {
    const re = /[\uac00-\ud7a3]/, bad = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!re.test(n.nodeValue)) continue;
      const el = n.parentElement;
      if (!el || el.closest('[lang="ko"], [data-ugc], script, style, noscript, [hidden]')) continue;
      if (!el.getClientRects().length) continue;
      bad.push(n.nodeValue.trim().slice(0, 50));
    }
    // attributes people see or hear: placeholders, aria-labels, titles
    document.querySelectorAll('[placeholder], [aria-label], [title]').forEach(el => {
      if (el.closest('[lang="ko"], [hidden]')) return;
      ['placeholder', 'aria-label', 'title'].forEach(a => { const v = el.getAttribute(a); if (v && re.test(v)) bad.push('@' + a + ': ' + v.slice(0, 40)); });
    });
    if (re.test(document.title)) bad.push('title: ' + document.title);
    return bad.slice(0, 8);
  });
}

const AI_FREQ_PICK = 3;                         // 0-based → '주 3–6회', code 4
const AI_FREQ_LABEL = '주 3–6회';
const EXPECT_FIELDS = {                          // evaluator.fields keys sent for each role (config.js v3.4)
  intern: ['ai_freq'],
  resident: ['year', 'ai_freq'],
  specialist: ['specialty', 'board_years', 'ai_freq']
};
const LEGACY_IDS = ['major', 't2d_volume', 'ai_use', 'ai_trust'];   // v3.3 questions that must no longer be shown

(async () => {
  const base = caUrl(process.argv[2] || 'http://localhost:8787/');
  const outDir = process.argv[3] || 'shots';
  const kind = process.argv[4] || 'mobile';
  const evName = process.argv[5] || '테스트평가자';
  const roleArg = process.argv[6] || 'resident';
  const studyType = process.argv[7] || 'A';
  const lang = process.argv[8] === 'en' ? 'en' : 'ko';
  const roles = roleArg === 'all' ? ['intern', 'resident', 'specialist'] : [roleArg];
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  let failed = 0;
  for (let ri = 0; ri < roles.length; ri++) {
    const res = await runRole(browser, { base, outDir, kind, evName: roles.length > 1 ? evName + '-' + roles[ri] : evName, role: roles[ri], studyType, detail: ri === 0, lang });
    console.log(JSON.stringify(res));
    if (res.errors.length) failed++;
  }
  const rl = await resumeLangCheck(browser, base);
  console.log(JSON.stringify(rl));
  if (rl.errors.length) failed++;
  await browser.close();
  if (failed) { console.error(`e2e: ${failed} role path(s) reported errors`); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });

// site root → CA page (/ca/). A URL whose path already names a page (…/ca/, …/index.html, a temp copy) is kept.
function caUrl(u) {
  const x = new URL(u);
  if (x.pathname === '/' || x.pathname === '') x.pathname = '/ca/';
  return x.toString();
}

async function runRole(browser, { base, outDir, kind, evName, role, studyType, detail, lang }) {
  const ctxOpts = kind === 'mobile' ? { ...devices['iPhone 13'] } : { viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 };
  const ctx = await browser.newContext({ ...ctxOpts, locale: 'ko-KR' });
  const sent = [];
  // beacons (view / progress) do not expose their body to the request event: keep a copy in the page
  await ctx.addInitScript(() => {
    const nb = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
    if (!nb) return;
    window.__beacons = [];
    navigator.sendBeacon = function (url, data) {
      try { if (data && data.text) data.text().then(t => window.__beacons.push(t)); else window.__beacons.push(String(data)); } catch (_) {}
      return nb(url, data);
    };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /\[i18n\]/.test(m.text()))) errors.push('console: ' + m.text()); });
  const takeBeacons = async () => {
    const list = await page.evaluate(() => (window.__beacons || []).splice(0)).catch(() => []);
    list.forEach(t => { try { const j = JSON.parse(t); if (j && j.action) sent.push(j); } catch (_) {} });
  };
  // every payload sent to the CA web app (outbox POSTs; beacons via takeBeacons)
  page.on('request', r => {
    if (r.method() !== 'POST' || !/\/exec(\?|$)/.test(r.url())) return;
    try { const j = JSON.parse(r.postData() || ''); if (j && j.action) sent.push(j); } catch (_) {}
  });
  // per screen: <html lang> and (English) no Hangul in the UI chrome
  const checkLang = async (label) => {
    const hl = await page.evaluate(() => document.documentElement.lang);
    if (hl !== lang) errors.push(`${label}: <html lang> = ${hl}`);
    const bm = (await page.evaluate(() => document.body.innerText)).match(BLIND);   // blinding: no model name / code / run id
    if (bm) errors.push(`${label}: blinding — "${bm[0]}" visible`);
    if (lang === 'en') { const bad = await hangulInChrome(page); if (bad.length) errors.push(`${label}: Hangul in UI chrome ${JSON.stringify(bad)}`); }
  };

  // the app ignores next/back for 450 ms after each screen change (double-tap guard) — act like a person
  const clickNext = async () => { await page.waitForTimeout(500); await page.click('[data-act="next"]'); };
  // [다음] with a missing answer: stays on the step and shows the message
  const blocked = async (msgKey) => {
    const before = await page.evaluate(() => window.__T2D_APP__.state().stepIdx);
    await page.waitForTimeout(500); await page.click('[data-act="next"]', { force: true }); await page.waitForTimeout(150);
    const after = await page.evaluate(() => ({ st: window.__T2D_APP__.state().stepIdx, toast: (document.getElementById('toast') || {}).hidden ? '' : document.getElementById('toast').textContent }));
    if (after.st !== before) errors.push('advanced although ' + msgKey);
    else if (after.toast !== T(lang, msgKey)) errors.push(`toast "${after.toast}" (expected ${T(lang, msgKey)})`);
  };
  // pick the shortcomings of a phase with score ≤ 3 (checks the gaps on the first case)
  const pickReasons = async (k, strict) => {
    const pl = PLAN_REASONS[k];
    if (!(await page.$('.ca-rs'))) { errors.push(`${k}: score ≤ ${PR_MAX} but no shortcomings shown`); return; }
    const chips = await page.$$eval('.ca-rs-chips [data-reason]', bs => bs.map(b => b.getAttribute('data-reason') + ':' + b.textContent.trim()));
    const scr = r => (lang === 'en' && r.en ? (r.en.short || r.en.label) : (r.short || r.label));   // screen wording = short (ca-v4.6); stored value = label
    const want = PR.filter(r => !r.hidden).map(r => r.id + ':' + scr(r));
    if (chips.join('|') !== want.join('|')) errors.push(`${k}: shortcoming chips ${chips.join('|')}`);
    for (const c of pl.codes) await page.click(`.ca-rs-chips [data-reason="${c}"]`);
    if (k === 'p5') {
      await page.fill('#phNote', NOTE_P5);
      if (kind === 'mobile') {
        // on-screen keyboard in a browser that shrinks the page (Android in-app browsers): the focused comment box must stay
        // visible above the sticky [이전]/[다음] bar (site ca-v4.6.1 — it used to end up behind the bar)
        const vp = page.viewportSize();
        await page.focus('#phNote');
        await page.setViewportSize({ width: vp.width, height: vp.height - 150 });
        await page.waitForTimeout(700);
        const g = await page.evaluate(() => { const r = document.querySelector('#phNote').getBoundingClientRect(), d = document.querySelector('.dock'), nv = d.querySelector('.dock-nav'); return { top: r.top, bottom: r.bottom, dockTop: d.getBoundingClientRect().top, navTop: nv.getBoundingClientRect().top, sticky: getComputedStyle(nv).position === 'sticky', fixed: getComputedStyle(d).position === 'fixed', vh: innerHeight }; });
        if (!g.fixed || !g.sticky) errors.push('p5 keyboard: the panel is not fixed with a sticky nav at ' + g.vh + 'px');
        else if (g.top < g.dockTop - 1 || g.bottom > g.navTop + 1) errors.push('p5 keyboard: comment box hidden ' + JSON.stringify(g));
        await page.setViewportSize(vp);
        await page.waitForTimeout(200);
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
      }
    }
  };
  const pickStrengths = async (k) => {
    if (!(await page.$('.ca-st'))) { errors.push(`${k}: no strengths offered`); return; }
    const chips = await page.$$eval('.ca-st [data-strength]', bs => bs.map(b => b.getAttribute('data-strength') + ':' + b.textContent.trim()));
    const scr = r => (lang === 'en' && r.en ? (r.en.short || r.en.label) : (r.short || r.label));
    const want = (CFG_STRENGTHS || []).map(r => r.id + ':' + scr(r));
    if (!want.length || chips.join('|') !== want.join('|')) errors.push(`${k}: strength chips ${chips.join('|')}`);
    // order on screen: strengths chips above the item chips above the comment box
    const ord = await page.evaluate(() => { const y = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().top : null; }; return [y('.ca-note-items'), y('.ca-st'), y('.ca-rs'), y('#phNote')]; });
    if (ord.some(v => v == null) || !(ord[0] < ord[1] && ord[1] < ord[2] && ord[2] < ord[3])) errors.push(`${k}: panel order items/strengths/shortcomings/comment ${ord.join('/')}`);
    // two chips per row on phones / the side panel (five on a tablet's bottom panel), never clipped
    const geo = await page.evaluate(() => [...document.querySelectorAll('.ca-rs-chips')].map(g => { const bs = [...g.querySelectorAll('.chip')]; const tops = bs.map(b => Math.round(b.getBoundingClientRect().top)); return { perRow: tops.filter(t => t === tops[0]).length, clip: bs.some(b => b.scrollWidth > b.clientWidth + 1) }; }));
    if (geo.some(g => g.clip || (g.perRow !== 2 && g.perRow !== 5))) errors.push(`${k}: chip grid ${JSON.stringify(geo)}`);
    if (k === 'p3') { const rows = await page.$$eval('.ca-note-items .chip', bs => bs.map(b => Math.round(b.getBoundingClientRect().top))); if (!(new Set(rows).size === 2 && rows.filter(r => r === rows[0]).length === 4)) errors.push('p3: item chips not 4 + 4 ' + rows.join(',')); }
    for (const c of (PLAN_STRENGTHS[k] || [])) await page.click(`.ca-st [data-strength="${c}"]`);
    const on = await page.$$eval('.ca-st [aria-pressed="true"]', bs => bs.map(b => b.getAttribute('data-strength')));
    if (on.join('|') !== (PLAN_STRENGTHS[k] || []).join('|')) errors.push(`${k}: strengths pressed ${on.join('|')}`);
  };
  const pickNoteItems = async (k) => {
    const chips = await page.$$eval('.ca-note-items [data-noteitem]', bs => bs.map(b => b.getAttribute('data-noteitem')));
    const want = { p2: ['2.1', '2.2', '2.3'], p3: ['3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '3.7', '3.8'], p4: ['4.1', '4.2', '4.3'], p5: ['5.1', '5.2', '5.3', '5.4'] }[k];
    if (chips.join('|') !== want.join('|')) errors.push(`${k}: note item chips ${chips.join('|')}`);
    for (const q of (PLAN_ITEMS[k] || [])) { await page.click(`.ca-note-items [data-noteitem="${q}"]`); }
    if (PLAN_ITEMS[k]) {
      const on = await page.$$eval('.ca-note-items [aria-pressed="true"]', bs => bs.map(b => b.getAttribute('data-noteitem')));
      if (on.join('|') !== PLAN_ITEMS[k].join('|')) errors.push(`${k}: note items pressed ${on.join('|')}`);
      const txt = await page.$eval('#phNote', e => e.value);
      if (k === 'p2' && !txt) errors.push('p2: the comment text was lost when an item was tagged');
    }
  };
  const clickBack = async () => { await page.waitForTimeout(500); await page.click('[data-act="back"]'); };
  let shot = 0;
  const snap = async (label, full = false) => {
    shot++;
    await page.screenshot({ path: path.join(outDir, `${role}_${String(shot).padStart(2, '0')}_${kind}_${label}.png`), fullPage: full });
  };

  await page.goto(base + (base.includes('?') ? '&' : '?') + 'reset=1&src=e2e&site=S1&lang=' + lang);
  await page.waitForSelector('#evName');
  await page.waitForTimeout(200);
  await takeBeacons();
  await snap('intro_top');
  await checkLang('intro');
  // intro only: discreet links back to the landing page (../) and About (../about/), carrying src·site·wave only
  if (new URL(page.url()).pathname.endsWith('/ca/')) {
    const links = await page.evaluate(() => ({ home: (document.getElementById('homeLink') || {}).href, about: (document.getElementById('aboutLink') || {}).href }));
    const root = new URL('../', page.url()).toString();
    if (links.home !== root + '?src=e2e&site=S1') errors.push('intro home link → ' + links.home);
    if (links.about !== root + 'about/?src=e2e&site=S1') errors.push('intro About link → ' + links.about);
  }
  await page.fill('#evName', evName);
  await page.click(`#roleSeg button[data-role="${role}"]`);
  if (role === 'resident') {
    await page.click('#roleFields .seg[data-field="year"] button[data-value="R2"]');
  }
  if (role === 'specialist') {
    await page.selectOption('#fld_ev_specialty', '기타 (직접 입력)');
    await page.fill('[data-other="specialty"]', '=임상약리학');
    await page.click('#roleFields .seg[data-field="board_years"] button[data-value="5–9년"]');
  }
  // v3.4 profile: role-specific items only (intern: none), one common AI question, no legacy questions
  const shown = await page.evaluate(() => Array.from(document.querySelectorAll('#evaluatorCard [data-field]')).map(x => x.getAttribute('data-field')));
  const wantShown = EXPECT_FIELDS[role].filter(id => id !== 'ai_freq');
  const roleShown = await page.evaluate(() => Array.from(document.querySelectorAll('#roleFields [data-field]')).map(x => x.getAttribute('data-field')));
  if (roleShown.join() !== wantShown.join()) errors.push(`role fields shown [${roleShown}] ≠ [${wantShown}]`);
  if (role === 'intern' && (await page.$eval('#roleFields', el => el.innerHTML.trim())) !== '') errors.push('intern: role-specific block is not empty');
  LEGACY_IDS.forEach(id => { if (shown.indexOf(id) >= 0) errors.push('legacy question still shown: ' + id); });
  if (shown.indexOf('ai_freq') < 0) errors.push('ai_freq question missing');
  await page.click(`#typeSeg button[data-type="${studyType}"]`);
  await page.waitForTimeout(100);   // headless click-after-scroll race; a person is never this fast
  await page.check('#evConsent');
  // start without the AI question → the toast must name it and the session must not start
  await page.click('#startBtn');
  await page.waitForTimeout(300);
  const toastText = (await page.textContent('#toast')) || '';
  const wantToast = lang === 'en' ? T('en', 'ca.err.fieldSelect', { name: 'AI use frequency' }) : 'AI 사용 빈도를 선택해 주세요.';
  if (toastText.trim() !== wantToast) errors.push('missing-AI toast was: ' + JSON.stringify(toastText) + ' (expected ' + JSON.stringify(wantToast) + ')');
  if (await page.evaluate(() => !!window.__T2D_APP__.state())) errors.push('session started without the AI question');
  if (!(await page.$('#commonFields .field.missing'))) errors.push('missing AI question was not highlighted');
  await page.waitForTimeout(400);
  await snap('intro_missing_ai');
  await page.click(`#commonFields .seg[data-field="ai_freq"] button >> nth=${AI_FREQ_PICK}`);
  await snap('intro_filled', true);
  await page.waitForTimeout(500);
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__T2D_APP__ && window.__T2D_APP__.state() && window.__T2D_APP__.state().screen === 'case');

  const nCases = await page.evaluate(() => window.__T2D_APP__.state().order.length);
  for (let ci = 0; ci < nCases; ci++) {
    // vignette
    await page.waitForSelector('.pt-head');
    await page.waitForTimeout(150);
    if (await page.$('.site-links')) errors.push('site links (home/About) shown during a case');
    await checkLang(`case ${ci + 1} vignette`);
    if (detail && ci < 2) await snap(`c${ci + 1}_vignette`);
    if (detail && ci === 0) await snap(`c${ci + 1}_vignette_full`, true);
    await clickNext();
    // p1
    await page.waitForSelector('.likert button[data-rate]');
    if (detail && ci === 0) await snap(`c${ci + 1}_p1`);
    await checkLang(`case ${ci + 1} p1`);
    // try next without rating -> should not advance
    await page.waitForTimeout(500); await page.click('[data-act="next"]', { force: true });
    const st1 = await page.evaluate(() => window.__T2D_APP__.state().stepIdx);
    if (st1 !== 1) errors.push('advanced without rating at p1');
    await page.click(`.likert button[data-rate="${(ci % 5) + 1}"]`);
    await page.click(`.likert button[data-rate="4"]`); // change -> changes=1
    await clickNext();
    // combo
    await page.waitForSelector('.combo-card');
    if (detail && ci === 0) { await snap(`c${ci + 1}_combo`); await snap(`c${ci + 1}_combo_full`, true); }
    await checkLang(`case ${ci + 1} combo`);
    const comboPick = (ci % 3) + 1;
    await page.waitForTimeout(500);
    // combo boxes show the regimen + prescription only (ca-v4.6): no 2.1–2.3 prose, nothing folded; the chosen regimen's text follows in Step 2
    {
      const cc = await page.evaluate(() => [...document.querySelectorAll('.combo-card')].map(c => ({ rx: c.querySelectorAll('.cc-rxlist .rx').length, chips: c.querySelectorAll('.cc-drugs .drug').length, prose: !!c.querySelector('.cc-points, .pt-text'), folded: !!c.querySelector('details') })));
      if (cc.length !== 3 || cc.some(x => !x.rx || x.rx !== x.chips || x.prose || x.folded)) errors.push('combo cards: ' + JSON.stringify(cc));
    }
    await page.click(`.combo-card[data-combo="${comboPick}"] .cc-drugs`);   // tap the box → fly to top → Phase 2
    if (detail && ci === 0) { await page.waitForTimeout(330); await snap(`c${ci + 1}_combo_flying`); }
    await page.waitForFunction(() => window.__T2D_APP__.state().stepIdx === 3);
    await page.waitForTimeout(900);
    if (detail && ci === 0) await snap(`c${ci + 1}_p2_arrived`);
    if (await page.$('.combo-card.fly')) errors.push('flying clone left behind');
    for (const k of ['p2', 'p3', 'p4', 'p5']) {
      await page.waitForSelector('.likert button[data-rate]');
      if (detail && ci === 0) await snap(`c${ci + 1}_${k}`);
      if (detail && ci === 0 && k === 'p3') { await page.mouse.wheel(0, 3000); await page.waitForTimeout(200); await snap(`c${ci + 1}_${k}_scrolled`); }
      if (ci === 0 && k === 'p2') {
        await page.click('#patientBtn');
        await page.waitForSelector('#drawer:not([hidden])');
        await page.waitForTimeout(200);
        if (detail) await snap(`c${ci + 1}_drawer`);
        await page.click('#drawerClose');
      }
      const score = { p2: 5, p3: 4, p4: 3, p5: 2 }[k];
      await page.click(`.likert button[data-rate="${score}"]`);
      if (!(await page.$('#phNote'))) errors.push(`${k}: the comment box is not open at score ${score}`);
      if (k === 'p2') { await page.fill('#phNote', NOTE_P2); await page.click(`.likert button[data-rate="${score}"]`); }   // the text survives a re-render
      await pickStrengths(k);
      if (score <= PR_MAX) await pickReasons(k, ci === 0);
      else if (!(await page.$('.ca-rs'))) errors.push(`${k}: shortcomings not offered at score ${score}`);
      if (ci === 0 || PLAN_ITEMS[k]) await pickNoteItems(k);
      if (detail && ci === 0 && (k === 'p3' || k === 'p2')) await snap(`c1_${k}_picked`);
      if (k === 'p3') {   // 4 points: shortcomings optional — one chip may be kept; at 2 points they are required again, back at 4 the chip is still there
        if (ci === 0) {
          await page.click('.likert button[data-rate="2"]');
          if ((await page.$$eval('.ca-rs-chips [data-reason][aria-pressed="true"]', bs => bs.length))) errors.push('p3: a shortcoming is pressed before any was chosen');
          // nothing but the score is required: at 2 points with no chip, no item, no comment the step can be left
          if ((await page.$eval('[data-act="next"]', b => b.getAttribute('aria-disabled'))) === 'true') errors.push('p3: score 2 without shortcomings blocks 다음');
          if (await page.$('.ca-rs-k .req')) errors.push('p3: shortcomings still marked required');
          if (await page.$('.ca-rs-chips [data-reason="other"]')) errors.push('p3: the 기타 chip is still shown');
          const lk = await page.$$eval('.likert button[data-rate]', bs => bs.map(b => b.textContent.trim()).join('|'));
          if (lk !== '1|2|3|4|5') errors.push('likert buttons carry more than the number: ' + lk);
          const ph = await page.$eval('#phNote', e => e.placeholder);
          if (ph !== (lang === 'en' ? 'Please share any feedback freely' : '남기고 싶은 피드백을 자유롭게 적어 주세요')) errors.push('comment placeholder: ' + ph);
          const lb = await page.$eval('label[for="phNote"]', e => e.textContent.trim());
          if (lb !== (lang === 'en' ? 'Free comments' : '자유 의견')) errors.push('comment label: ' + lb);
          await page.click('.likert button[data-rate="' + score + '"]');
        }
        await page.click(`.ca-rs-chips [data-reason="${OPT_REASON_P3}"]`);
        const on = await page.$$eval('.ca-rs-chips [data-reason][aria-pressed="true"]', bs => bs.map(b => b.getAttribute('data-reason')));
        if (on.join('|') !== OPT_REASON_P3) errors.push('p3: optional shortcoming ' + on.join('|'));
      }
      await checkLang(`case ${ci + 1} ${k}`);
      if (detail && ci === 0 && k === 'p5') await snap('c1_p5_reasons');
      if (detail && ci === 0 && k === 'p3') {
        // mid-case language switch (and back): same step, same rating, timing keeps running, no new session
        const other = lang === 'en' ? 'ko' : 'en';
        const before = await page.evaluate(() => { const s = window.__T2D_APP__.state(); return { step: s.stepIdx, r: s.cases[0].ratings.p3, id: s.session_id, ms: s.cases[0].metrics.steps.p3.active_ms }; });
        await page.click(`#topbar .prefs [data-lang="${other}"]`);
        await page.waitForFunction(l => document.documentElement.lang === l, other);
        await page.waitForTimeout(1200);
        const mid = await page.evaluate(() => { const s = window.__T2D_APP__.state(); return { step: s.stepIdx, r: s.cases[0].ratings.p3, id: s.session_id, ms: s.cases[0].metrics.steps.p3.active_ms, pressed: (document.querySelector('.likert button[aria-checked="true"]') || {}).getAttribute ? document.querySelector('.likert button[aria-checked="true"]').getAttribute('data-rate') : null, stmt: document.getElementById('stmt').textContent }; });
        if (mid.step !== before.step || mid.r !== before.r || mid.id !== before.id || mid.pressed !== String(before.r)) errors.push('language switch changed the state ' + JSON.stringify({ before, mid }));
        if (!(mid.ms > before.ms)) errors.push('timing stopped after the language switch');
        if (mid.stmt.trim() !== T(other, 'ca.instrument.p3.statement')) errors.push('statement not re-rendered in ' + other + ': ' + mid.stmt);
        if (detail) await snap(`c1_p3_lang_${other}`);
        await page.click(`#topbar .prefs [data-lang="${lang}"]`);
        await page.waitForFunction(l => document.documentElement.lang === l, lang);
        // theme: system → light → dark → system; <html data-theme> always light|dark
        const themes = [];
        for (let i = 0; i < 3; i++) {
          await page.click('#topbar .prefs [data-theme-cycle]');
          themes.push(await page.evaluate(() => [window.T2D.theme, document.documentElement.getAttribute('data-theme')].join(':')));
        }
        if (themes.join(',') !== 'light:light,dark:dark,system:light') errors.push('theme cycle ' + themes.join(','));
        if ((await page.evaluate(() => window.__T2D_APP__.state().stepIdx)) !== before.step) errors.push('theme switch moved the step');
      }
      await clickNext();
    }
    // comment: the free comment is folded as 「기타 의견 (선택)」
    await page.waitForSelector('#caseItems');
    const fold = await page.evaluate(() => { const d = document.querySelector('details.more-comment'); return d ? { open: d.open, sum: d.querySelector('summary').textContent.trim() } : null; });
    if (!fold || fold.open || fold.sum !== T(lang, 'ca.wrap.comment')) errors.push('case comment not folded as ' + T(lang, 'ca.wrap.comment') + ': ' + JSON.stringify(fold));
    const recap = await page.$$eval('.recap-rs:not(.recap-st)', els => els.map(e => e.textContent.trim()));
    if (recap.length !== 3) errors.push('case recap shows ' + recap.length + ' shortcoming lines (expected p3, p4, p5)');
    // secondary items: case 1 → minor harm in P3+P4, would prescribe with modification
    if (ci === 0) {
      await page.click('#caseItems .seg[data-field="harm"] button >> nth=1');
      await page.click('#caseItems .chips[data-multi="harm_phases"] .chip[data-value="P3"]');
      await page.click('#caseItems .chips[data-multi="harm_phases"] .chip[data-value="P4"]');
      await page.click('#caseItems .seg[data-field="would_prescribe"] button >> nth=1');
    } else {
      await page.click('#caseItems .seg[data-field="harm"] button >> nth=0');
      await page.click('#caseItems .seg[data-field="would_prescribe"] button >> nth=0');
    }
    await checkLang(`case ${ci + 1} comment`);
    await page.click('details.more-comment > summary');
    await page.fill('#caseComment', `케이스 ${ci + 1} 의견: =SUM(A1) 테스트`);
    if (detail && ci === 0) await snap(`c${ci + 1}_comment`);
    if (ci === 0) {
      // back navigation check + combo change reset
      await clickBack(); // p5
      await clickBack(); // p4
      await clickBack(); // p3
      await clickBack(); // p2
      await clickBack(); // combo
      await page.waitForSelector('.combo-card');
      page.once('dialog', d => d.accept());
      const other = comboPick === 3 ? 1 : comboPick + 1;
      await page.waitForTimeout(500);
      await page.click(`.combo-card[data-combo="${other}"] .cc-drugs`);
      await page.waitForFunction(() => window.__T2D_APP__.state().stepIdx === 3);
      const r = await page.evaluate(() => window.__T2D_APP__.state().cases[0].ratings);
      if (r.p2 !== null || r.p5 !== null) errors.push('combo change did not reset p2-p5');
      await page.waitForTimeout(900);
      for (const k of ['p2', 'p3', 'p4', 'p5']) {
        await page.waitForSelector('.likert button[data-rate]');
        const sc = { p2: 5, p3: 4, p4: 3, p5: 2 }[k];
        await page.click(`.likert button[data-rate="${sc}"]`);
        if (k === 'p2') {   // the combo change also cleared the comment typed for the other regimen's answers
          if (await page.$eval('#phNote', e => e.value)) errors.push('p2: comment survived the combo change');
          await page.fill('#phNote', NOTE_P2);
        }
        if (k === 'p5') await page.fill('#phNote', NOTE_P5);
        // the combo change also cleared the shortcomings (they are about the other regimen's answers): pick them again
        if (sc <= PR_MAX) {
          const have = await page.$$eval('.ca-rs-chips [data-reason][aria-pressed="true"]', bs => bs.length);
          if (have) errors.push(`${k}: shortcomings survived the combo change`);
          await pickReasons(k, false);
        }
        if ((await page.$$('.ca-st [aria-pressed="true"]')).length) errors.push(`${k}: strengths survived the combo change`);
        await pickStrengths(k);
        if (k === 'p3') await page.click(`.ca-rs-chips [data-reason="${OPT_REASON_P3}"]`);
        if (k === 'p2' || k === 'p5') {
          if ((await page.$$('.ca-note-items [aria-pressed="true"]')).length) errors.push(`${k}: tagged items survived the combo change`);
          await pickNoteItems(k);
        }
        await clickNext();
      }
      await page.waitForSelector('#caseComment');
      // reload mid-flow to test resume
      await takeBeacons();
      await page.reload();
      await page.waitForSelector('#caseComment');
      const resumed = await page.evaluate(() => window.__T2D_APP__.state().metrics.resumes);
      if (resumed < 1) errors.push('resume not counted');
    }
    await clickNext();
  }
  await page.waitForSelector('#submitBtn');
  const foldF = await page.evaluate(() => { const d = document.querySelector('details.more-comment'); return d ? d.open : null; });
  if (foldF !== false) errors.push('final comment not folded');
  await page.click('details.more-comment > summary');
  await snap('final');
  await checkLang('final');
  await page.click('#endItems .seg[data-field="intent_use"] button >> nth=3');
  await page.fill('#overallComment', '전반적으로 참고 가치가 있음');
  await page.waitForTimeout(500);
  await page.click('#submitBtn');
  await page.waitForSelector('.status-line');
  await page.waitForFunction(() => document.querySelector('.status-line.ok') || document.querySelector('.status-line.fail'), null, { timeout: 30000 }).catch(() => {});
  await snap('done');
  await checkLang('done');
  const st = await page.evaluate(() => window.__T2D_APP__.state());
  // payload: evaluator field set per role, AI question coded 1–5 in display order
  const ev = st.evaluator || {};
  const keys = Object.keys(ev.fields || {}).sort();
  if (keys.join() !== EXPECT_FIELDS[role].slice().sort().join()) errors.push(`evaluator.fields keys [${keys}] ≠ [${EXPECT_FIELDS[role]}]`);
  if ((ev.fields || {}).ai_freq !== AI_FREQ_LABEL || (ev.codes || {}).ai_freq !== AI_FREQ_PICK + 1) errors.push('ai_freq payload ' + JSON.stringify([ev.fields && ev.fields.ai_freq, ev.codes && ev.codes.ai_freq]));
  if (st.screen !== 'done') errors.push('session did not reach the done screen: ' + st.screen);
  if (st.cases.filter(c => c.completed_at).length !== st.order.length) errors.push('not all cases completed');
  // payloads: ui_lang / set_id on every message; canonical Korean values + codes whatever the UI language
  const mine = sent.filter(p => p.action === 'view' || p.session_id === st.session_id);
  const acts = mine.map(p => p.action);
  ['view', 'start', 'case', 'finish'].forEach(a => { if (acts.indexOf(a) < 0) errors.push('no ' + a + ' payload captured'); });
  mine.forEach(p => {
    if (p.ui_lang !== lang) errors.push(`${p.action} payload ui_lang = ${p.ui_lang}`);
    if (p.set_id !== ACTIVE_SET) errors.push(`${p.action} payload set_id = ${p.set_id} (active set ${ACTIVE_SET})`);
  });
  const fin = mine.filter(p => p.action === 'finish').pop();
  if (fin) {
    const e = fin.evaluator || {};
    const roleKo = { intern: '인턴', resident: '레지던트', specialist: '전문의' }[role];
    if (e.role_label !== roleKo) errors.push('payload role_label ' + e.role_label);
    if ((e.fields || {}).ai_freq !== AI_FREQ_LABEL) errors.push('payload ai_freq ' + (e.fields || {}).ai_freq);
    if (role === 'specialist' && (e.fields.specialty !== '기타: =임상약리학' || e.fields.board_years !== '5–9년')) errors.push('payload specialist fields ' + JSON.stringify(e.fields));
    if (!HANGUL.test(e.detail || '')) errors.push('payload detail not canonical Korean: ' + e.detail);
    const c1 = fin.cases[0].items || {};
    if (!c1.harm || c1.harm.value !== '경미한 위해 가능성' || c1.harm.code !== 2) errors.push('payload case 1 harm ' + JSON.stringify(c1.harm));
    if (!c1.would_prescribe || c1.would_prescribe.value !== '일부 수정하여 처방하겠다' || c1.would_prescribe.code !== 2) errors.push('payload case 1 would_prescribe ' + JSON.stringify(c1.would_prescribe));
    if (!c1.harm_phases || c1.harm_phases.value !== 'P3;P4') errors.push('payload harm_phases ' + JSON.stringify(c1.harm_phases));
    // shortcomings: phases with score ≤ 3 only (p3 was 2 → 4: nothing sent), canonical Korean labels + codes + 기타
    fin.cases.forEach((cc, i) => {
      const it = cc.items || {};
      const got = Object.keys(it).filter(x => /^reason_/.test(x)).sort().join(',');
      if (got !== 'reason_p3,reason_p3_codes,reason_p4,reason_p4_codes,reason_p5,reason_p5_codes') errors.push(`case ${i + 1} reason items [${got}]`);
      PLAN_REASONS.p3 = { codes: [OPT_REASON_P3], other: '' };
      ['p3', 'p4', 'p5'].forEach(k => {
        const pl = PLAN_REASONS[k];
        if (!it['reason_' + k] || it['reason_' + k].value !== pl.codes.map(x => PR_KO[x]).join('; ')) errors.push(`case ${i + 1} reason_${k} ${JSON.stringify(it['reason_' + k])}`);
        if (!it['reason_' + k + '_codes'] || it['reason_' + k + '_codes'].value !== pl.codes.join(';')) errors.push(`case ${i + 1} reason_${k}_codes ${JSON.stringify(it['reason_' + k + '_codes'])}`);
        const rs = (cc.reasons || {})[k] || {};
        if (rs.score !== { p3: 4, p4: 3, p5: 2 }[k] || JSON.stringify(rs.codes) !== JSON.stringify(pl.codes) || rs.other !== pl.other) errors.push(`case ${i + 1} reasons.${k} ${JSON.stringify(rs)}`);
      });
      // 좋았던 점: optional at every score — p2 two chips, p3 / p4 / p5 one each
      const SKO = Object.fromEntries(CFG_STRENGTHS.map(r => [r.id, r.label]));
      const sk = Object.keys(it).filter(x => /^strength_/.test(x)).sort().join(',');
      if (sk !== 'strength_p2,strength_p2_codes,strength_p3,strength_p3_codes,strength_p4,strength_p4_codes,strength_p5,strength_p5_codes') errors.push(`case ${i + 1} strength items [${sk}]`);
      ['p2', 'p3', 'p4', 'p5'].forEach(k => {
        const codes = PLAN_STRENGTHS[k], ss = (cc.strengths || {})[k] || {};
        if (!it['strength_' + k + '_codes'] || it['strength_' + k + '_codes'].value !== codes.join(';')) errors.push(`case ${i + 1} strength_${k}_codes ${JSON.stringify(it['strength_' + k + '_codes'])}`);
        if (!it['strength_' + k] || it['strength_' + k].value !== codes.map(x => SKO[x]).join('; ')) errors.push(`case ${i + 1} strength_${k} ${JSON.stringify(it['strength_' + k])}`);
        if (ss.score !== { p2: 5, p3: 4, p4: 3, p5: 2 }[k] || JSON.stringify(ss.codes) !== JSON.stringify(codes)) errors.push(`case ${i + 1} strengths.${k} ${JSON.stringify(ss)}`);
      });
      if (Object.keys(cc.strengths || {}).sort().join(',') !== 'p2,p3,p4,p5') errors.push(`case ${i + 1} strengths keys ${Object.keys(cc.strengths || {})}`);
      // optional comments: p2 (5 points, free text only) + p5 ('기타' text), nothing for the steps left empty
      const nk = Object.keys(it).filter(x => /^note_/.test(x)).sort().join(',');
      if (nk !== 'note_p2,note_p2_items,note_p5,note_p5_items') errors.push(`case ${i + 1} note items [${nk}]`);
      if (!it.note_p2 || it.note_p2.value !== NOTE_P2.trim()) errors.push(`case ${i + 1} note_p2 ${JSON.stringify(it.note_p2 && it.note_p2.value.slice(0, 30))}`);
      if (!it.note_p2_items || it.note_p2_items.value !== '2.1;2.3' || !it.note_p5_items || it.note_p5_items.value !== '5.2') errors.push(`case ${i + 1} note items ${JSON.stringify([it.note_p2_items, it.note_p5_items])}`);
      const nn = cc.notes || {};
      if (JSON.stringify([(nn.p2 || {}).items, (nn.p5 || {}).items]) !== '[["2.1","2.3"],["5.2"]]') errors.push(`case ${i + 1} notes.items ${JSON.stringify(nn)}`);
      if (Object.keys(nn).sort().join(',') !== 'p2,p5' || nn.p2.score !== 5 || nn.p2.text !== NOTE_P2.trim() || nn.p5.score !== 2 || nn.p5.text !== NOTE_P5) errors.push(`case ${i + 1} notes ${JSON.stringify(nn).slice(0, 200)}`);
    });
    const iu = (fin.end_items || {}).intent_use;
    if (!iu || iu.value !== '4 · 그렇다' || iu.code !== 4) errors.push('payload intent_use ' + JSON.stringify(iu));
    // language history: start language, switches (first role switched twice inside case 1), per-case languages
    const ss = fin.session || {}, cs = fin.cases || [];
    if (ss.ui_lang_start !== lang) errors.push('session.ui_lang_start ' + ss.ui_lang_start);
    if (ss.ui_lang_switches !== (detail ? 2 : 0)) errors.push('session.ui_lang_switches ' + ss.ui_lang_switches);
    const wantLangs = detail ? [lang, lang === 'en' ? 'ko' : 'en'] : [lang];
    if (JSON.stringify(ss.ui_langs) !== JSON.stringify(wantLangs)) errors.push('session.ui_langs ' + JSON.stringify(ss.ui_langs));
    cs.forEach((c, i) => {
      const mixed = detail && i === 0;
      if (c.ui_lang_mixed !== mixed || c.ui_langs[0] !== lang) errors.push(`case ${i + 1} ui_langs ${JSON.stringify(c.ui_langs)} mixed ${c.ui_lang_mixed}`);
      const p1 = ((c.metrics || {}).steps || {}).p1 || {};
      if (p1.ui_lang !== lang) errors.push(`case ${i + 1} p1 rated in ${p1.ui_lang}`);
    });
  }
  // the evaluator's response file (shown when sending fails or ENDPOINT is empty): blinded like the GC file
  if (detail) {
    const txt = await page.evaluate(() => window.__T2D_APP__.downloadText ? window.__T2D_APP__.downloadText() : '');
    let dj = null;
    try { dj = JSON.parse(txt); } catch (_) { errors.push('response file is not JSON'); }
    if (dj) {
      const bm = txt.match(BLIND);
      if (bm) errors.push('response file: blinding — "' + bm[0] + '"');
      if (dj.units_blinded !== true) errors.push('response file: units_blinded missing');
      if (st.order.some(k => txt.includes('"' + k + '"') || txt.includes(k + '_C'))) errors.push('response file still has unit keys ' + st.order.join(','));
      const want = st.order.map((k, i) => k.split('_')[0] + '_답변' + (i + 1));
      if (JSON.stringify(dj.order) !== JSON.stringify(want)) errors.push('response file order ' + JSON.stringify(dj.order) + ' ≠ ' + JSON.stringify(want));
      if (dj.cases.some(c => 'model' in c || 'model_name' in c)) errors.push('response file: model / model_name present');
      if (dj.cases.some((c, i) => c.case_key !== want[i] || (c.combo_key && c.combo_key.indexOf(want[i] + '_C') !== 0))) errors.push('response file case_key / combo_key not blinded');
      if (dj.cases.length !== st.order.length || dj.study_type !== st.study_type || dj.sequence_index !== st.seq_index) errors.push('response file: cases / study_type / sequence_index');
    }
  }
  // backend rows (mock only): Sessions row carries Eval_ai_freq / Eval_ai_freq_code and no legacy values
  let sheet = 'skipped (no /__sheets)';
  try {
    const r = await fetch(new URL('/__sheets', base).toString());
    if (r.ok) {
      const sh = await r.json(), S = sh.Sessions || [], H = S[0] || [], c = n => H.indexOf(n);
      const row = S.find(x => x[c('SessionId')] === st.session_id);
      if (!row) errors.push('no Sessions row for ' + st.session_id);
      else {
        if (row[c('Eval_ai_freq')] !== AI_FREQ_LABEL || row[c('Eval_ai_freq_code')] !== AI_FREQ_PICK + 1) errors.push('Sessions Eval_ai_freq row value ' + JSON.stringify([row[c('Eval_ai_freq')], row[c('Eval_ai_freq_code')]]));
        LEGACY_IDS.forEach(id => { if (c('Eval_' + id) >= 0 && row[c('Eval_' + id)] !== '') errors.push('legacy column filled: Eval_' + id); });
        if (row[c('Status')] !== 'completed') errors.push('Sessions Status ' + row[c('Status')]);
        // the shortcomings land in Case_* columns that the current CA backend adds by itself (no redeploy)
        const R = sh.Responses || [], RH = R[0] || [], rc = n => RH.indexOf(n);
        const rows = R.filter(x => x[rc('SessionId')] === st.session_id);
        const r1 = rows[0] || [];
        if (rc('Case_reason_p4') < 0 || rc('Case_reason_p5_codes') < 0) errors.push('Responses: Case_reason_* columns missing ' + JSON.stringify(RH.filter(h => /reason/.test(h))));
        else if (r1[rc('Case_reason_p4')] !== PLAN_REASONS.p4.codes.map(x => PR_KO[x]).join('; ') || r1[rc('Case_reason_p5_codes')] !== PLAN_REASONS.p5.codes.join(';')) errors.push('Responses Case_reason_* values ' + JSON.stringify([r1[rc('Case_reason_p4')], r1[rc('Case_reason_p5_codes')]]));
        if (rc('Case_note_p2') < 0 || r1[rc('Case_note_p2')] !== NOTE_P2.trim()) errors.push('Responses Case_note_p2 (full text, > 200 chars) ' + JSON.stringify(String(r1[rc('Case_note_p2')]).length));
        sheet = 'ok (Status=completed, Eval_ai_freq=' + row[c('Eval_ai_freq')] + '/' + row[c('Eval_ai_freq_code')] + ')';
      }
    }
  } catch (e) { sheet = 'skipped (' + e.message + ')'; }
  await ctx.close();
  return { kind, lang, role, detail: ev.detail, fields: ev.fields, codes: ev.codes, order: st.order, seq: st.seq_index, seq_source: st.seq_source, outbox: st.outbox.length, net: st.net.status, payloads: acts.length, sheet, errors };
}

// Live safety: which language a resumed session is shown in (assets/i18n.js default 'ko' + app.js pinSessionLang).
async function resumeLangCheck(browser, base) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const view = () => page.evaluate(() => ({
    html: document.documentElement.lang, lang: window.T2D && window.T2D.lang,
    stored: localStorage.getItem('t2d:lang'), main: (document.getElementById('main') || {}).innerText || ''
  }));
  const reopen = async (q) => { await page.goto(base + (q || '')); await page.waitForSelector('.pt-head'); await page.waitForTimeout(300); };
  // start a test session (Korean UI: no language chosen), then make its saved state look like the Korean-only version's
  await page.goto(base + (base.includes('?') ? '&' : '?') + 'reset=1&test=1&src=e2e-lang');
  await page.waitForSelector('#evName');
  await page.evaluate(() => localStorage.removeItem('t2d:lang'));
  await page.fill('#evName', '언어확인');
  await page.click('#roleSeg button[data-role="intern"]');
  await page.click('#commonFields .seg[data-field="ai_freq"] button >> nth=0');
  await page.click('#typeSeg button[data-type="A"]');
  await page.check('#evConsent');
  await page.waitForTimeout(300);
  await page.click('#startBtn');
  await page.waitForSelector('.pt-head');
  const KEY = 't2d-ca:T2D-CA-2026:v3';
  // edit the saved state while the app is NOT open (it saves its in-memory state when the page is left): on /about/, same origin
  const edit = async (fn) => {
    await page.goto(new URL('/about/', base).toString());
    await page.evaluate(([k, src]) => {
      const s = JSON.parse(localStorage.getItem(k)); (new Function('s', src))(s); localStorage.setItem(k, JSON.stringify(s));
      localStorage.removeItem('t2d:lang');
    }, [KEY, fn]);
  };
  // (a session of the Korean-only version is always a set v1 session: set_id is dropped only when the session is v1)
  await edit("delete s.ui_lang_start; delete s.ui_langs; if ((s.set_id || 'v1') === 'v1') delete s.set_id; (s.cases || []).forEach(function (c) { delete c.metrics.ui_langs; });");
  // 1) old Korean session, English browser → Korean, nothing saved
  await reopen('');
  let v = await view();
  if (v.html !== 'ko' || v.lang !== 'ko' || v.stored !== null || !/환자/.test(v.main)) errors.push('old session on an en-US browser: ' + JSON.stringify({ html: v.html, lang: v.lang, stored: v.stored }));
  const st = await page.evaluate(() => window.__T2D_APP__.state());
  if (JSON.stringify(st.ui_langs) !== '["ko"]' || JSON.stringify(st.cases[0].metrics.ui_langs) !== '["ko"]') errors.push('old session language history not seeded with ko: ' + JSON.stringify([st.ui_langs, st.cases[0].metrics.ui_langs]));
  // 2) a session started in English, 't2d:lang' gone → English (not saved)
  await edit("s.ui_lang_start = 'en';");
  await reopen('');
  v = await view();
  if (v.html !== 'en' || v.lang !== 'en' || v.stored !== null || !v.main.includes(T('en', 'ca.vig.title'))) errors.push('English session without t2d:lang: ' + JSON.stringify({ html: v.html, lang: v.lang, stored: v.stored }));
  // 3) an explicit choice wins: ?lang=ko on that English session
  await reopen('?lang=ko');
  v = await view();
  if (v.html !== 'ko' || v.stored !== 'ko') errors.push('explicit ?lang=ko: ' + JSON.stringify({ html: v.html, stored: v.stored }));
  await ctx.close();
  return { check: 'resume-language', errors };
}
