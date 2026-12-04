/**
 * Render a one-page review handout to an A4 PDF.
 *   node tools/render_review_pdf.js [src = review/gc-v5/onepage.html] [out = review/gc-v5.pdf] [preview.png]
 * Waits for the web fonts, fails if the content does not fit on one A4 page (overflow of .page) or a font did not load.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.resolve(ROOT, process.argv[2] || 'review/gc-v5/onepage.html');
const OUT = path.resolve(ROOT, process.argv[3] || 'review/gc-v5.pdf');
const PREVIEW = process.argv[4];

(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } });
  await page.goto('file://' + SRC, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const info = await page.evaluate(() => {
    const p = document.querySelector('.page');
    const broken = [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.getAttribute('src'));
    return {
      overflow: p.scrollHeight - p.clientHeight,
      broken,
      sans: document.fonts.check('700 12px "Noto Sans KR"', '가'),
      serif: document.fonts.check('700 12px "Noto Serif KR"', '가')
    };
  });
  const problems = [];
  if (info.overflow > 0) problems.push(`content is ${info.overflow}px taller than one A4 page`);
  if (info.broken.length) problems.push('images not loaded: ' + info.broken.join(', '));
  if (!info.sans || !info.serif) problems.push('web fonts not loaded (Noto Sans KR / Noto Serif KR)');
  if (PREVIEW) await page.screenshot({ path: path.resolve(PREVIEW), fullPage: true });
  await page.pdf({ path: OUT, format: 'A4', printBackground: true, preferCSSPageSize: true });
  await browser.close();
  const pages = (fs.readFileSync(OUT, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  if (pages !== 1) problems.push(`PDF has ${pages} pages`);
  console.log(`${path.relative(ROOT, OUT)}: ${pages} page(s), ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
  if (problems.length) { problems.forEach(p => console.log(' - ' + p)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(2); });
