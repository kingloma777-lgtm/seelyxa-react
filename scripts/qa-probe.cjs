const { chromium } = require('playwright');
const path = require('path');

const executablePath = path.join(
  process.env.LOCALAPPDATA,
  'ms-playwright',
  'chromium_headless_shell-1248',
  'chrome-headless-shell-win64',
  'chrome-headless-shell.exe'
);
const URL_ = 'http://localhost:5174/dev-vgckq3fssfhjewwi/ar/-/p677709975';

(async () => {
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3500);

  const info = await page.evaluate(() => {
    const text = (el) => (el ? el.textContent.trim().replace(/\s+/g, ' ') : null);
    const strip = document.querySelector('[slot="thumbs"]');
    const stripKids = strip
      ? [...strip.children].map((el) => ({
          tag: el.tagName.toLowerCase(),
          cls: (el.className || '').toString().slice(0, 60),
          text: text(el)?.slice(0, 40),
        }))
      : null;
    return {
      htmlClass: document.documentElement.className,
      bodyClass: document.body.className,
      priceNow: text(document.querySelector('.pp-price__now')),
      priceWas: text(document.querySelector('.pp-price__was')),
      priceSave: text(document.querySelector('.pp-price__save')),
      counter: text(document.querySelector('.product-gallery__counter')),
      chips: [...document.querySelectorAll('.pp-chip')].map(text),
      stock: text(document.querySelector('.pp-stock')),
      trustRows: [...document.querySelectorAll('.pp-trust__row')].map(text),
      payChips: [...document.querySelectorAll('.pp-trust__pay-chip')].map(text),
      tools: [...document.querySelectorAll('.pp-tool')].map((el) => ({
        tag: el.tagName.toLowerCase(),
        cls: el.className.toString().slice(0, 40),
        label: el.getAttribute('aria-label'),
        rect: el.getBoundingClientRect().width,
      })),
      stripKids,
      stripParent: strip?.parentElement?.className?.toString().slice(0, 60),
      galleryBox: (() => {
        const g = document.querySelector('.product-gallery');
        const r = g?.getBoundingClientRect();
        return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null;
      })(),
      details: !!document.querySelector('.pp-details'),
      detailsMode: document.querySelector('.pp-details')?.getAttribute('data-mode'),
      detailsTitles: [...document.querySelectorAll('.pp-details__title')].map(text),
      tabs: [...document.querySelectorAll('.pp-tab')].map(text),
      floating: document.querySelector('.sticky-product-bar')?.getAttribute('data-floating'),
      barH: getComputedStyle(document.documentElement).getPropertyValue('--bar-h'),
      barSlotH: document.querySelector('.sticky-product-bar__slot')?.getBoundingClientRect().height,
      sections: [...document.querySelectorAll('main > *, #main-content > *')]
        .slice(0, 14)
        .map((el) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 40)}`),
    };
  });

  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e.message);
  process.exit(1);
});
