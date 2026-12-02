/* Reproduces the two defects the fix removed, on the live page, so the report can
   show a real before/after pair without touching the working tree.
   Both "befores" are exactly what shipped before:
     · the buy column carried `data-sr` and, once revealed, `translate: 0 0`
       (`animation-fill-mode: both`) — a `translate` value makes that element the
       containing block for `position: fixed`, so the bar was positioned against
       the form instead of the viewport;
     · the counter hung from the stage's BOTTOM edge, which is the thumbnail
       strip's bottom edge (the strip is slotted into `salla-slider`).
   Usage: node scripts/qa-before.cjs   (dev server must be warm) */
const { chromium } = require('playwright');
const path = require('path');

const BASE = process.env.QA_BASE || 'http://localhost:5173/dev-vgckq3fssfhjewwi/ar';
const OUT = path.join(__dirname, '..', 'qa-shots');
const executablePath = path.join(
  process.env.LOCALAPPDATA,
  'ms-playwright',
  'chromium_headless_shell-1248',
  'chrome-headless-shell-win64',
  'chrome-headless-shell.exe'
);

const NEUTRAL_CSS = `
  html, html.dark {
    --surface-1: #ffffff !important;
    --surface-2: #f5f7f9 !important;
    --surface-3: #eceff3 !important;
    --ink-1: #231f1e !important;
    --ink-2: #465058 !important;
    --ink-3: #7c8082 !important;
    --line-1: rgba(20,20,30,.08) !important;
    --line-2: rgba(20,20,30,.16) !important;
    --color-accent: #1f6f5c !important;
    --color-primary: #1f6f5c !important;
    --bg-page: #ffffff !important;
    --bg-store: #ffffff !important;
  }
  .store-bg, .store-bg__scrim { display: none !important; }
  body { background-color: #ffffff !important; }
`;

(async () => {
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const id = process.env.QA_PRODUCT_ID || '1303461379';

  await page.goto(`${BASE}/-/p${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5000);
  await page.addStyleTag({ content: NEUTRAL_CSS });
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark');
    document.body.classList.remove('color-mode-dark');
    document.body.classList.add('color-mode-light');
  });

  /* BEFORE: the hero is a reveal unit again. */
  await page.evaluate(() => {
    document.querySelector('[data-no-sr]')?.removeAttribute('data-no-sr');
    const form = document.querySelector('form.product-form');
    form.setAttribute('data-sr', 'rise');
    form.setAttribute('data-sr-visible', '1');
    form.style.setProperty('translate', '0 0', 'important');
  });
  const slotTop = await page.evaluate(() => {
    const slot = document.querySelector('.sticky-product-bar__slot');
    return slot.getBoundingClientRect().top + window.scrollY;
  });
  await page.evaluate((y) => window.scrollTo(0, y + 300), slotTop);
  await page.waitForTimeout(1200);
  const beforeBar = await page.evaluate(() => {
    const bar = document.querySelector('.sticky-product-bar');
    const r = bar.getBoundingClientRect();
    return {
      floating: bar.getAttribute('data-floating'),
      y: Math.round(r.y),
      expectedY: window.innerHeight - 84 - Math.round(r.height),
    };
  });
  await page.screenshot({ path: path.join(OUT, 'before-floating-bar.png') });
  console.log('before floating bar', JSON.stringify(beforeBar));

  /* BEFORE: the counter hangs from the stage's bottom edge again. */
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${BASE}/-/p${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5000);
  await page.addStyleTag({ content: NEUTRAL_CSS });
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark');
    document.body.classList.remove('color-mode-dark');
    document.body.classList.add('color-mode-light');
  });
  await page.addStyleTag({
    content: `.product-gallery__counter { inset-block-start: auto !important; inset-block-end: 12px !important; }`,
  });
  await page.waitForTimeout(500);
  const beforeCounter = await page.evaluate(() => {
    const pill = document.querySelector('.product-gallery__counter');
    const image = document.querySelector('.product-gallery__stage img');
    if (!pill || !image) return null;
    const p = pill.getBoundingClientRect();
    const i = image.getBoundingClientRect();
    return { pillY: Math.round(p.y), imageBottom: Math.round(i.bottom), onImage: p.y + p.height / 2 < i.bottom };
  });
  await page.screenshot({ path: path.join(OUT, 'before-counter.png') });
  console.log('before counter', JSON.stringify(beforeCounter));

  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
