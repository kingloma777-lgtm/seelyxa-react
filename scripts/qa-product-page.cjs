const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

/* `scripts/dev-local.cjs` takes the first free port (5173 unless something else
   already holds it), so the QA run follows `QA_BASE` instead of hard-coding one. */
const BASE = process.env.QA_BASE || 'http://localhost:5173/dev-vgckq3fssfhjewwi/ar';
/* The preview store is in maintenance for a plain visitor, so the dev server
   shows the maintenance page unless the request carries the merchant bypass it
   prints above the store (`?utm_source=dashboard&identifier=<storeId>`). */
const MERCHANT = process.env.QA_MERCHANT_ID;
const asMerchant = (url) =>
  MERCHANT ? `${url}${url.includes('?') ? '&' : '?'}utm_source=dashboard&identifier=${MERCHANT}` : url;
const OUT = path.join(__dirname, '..', 'qa-shots');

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
    background-image: none !important;
  }
  html.dark {
    --surface-1: #141923 !important;
    --surface-2: #1b212c !important;
    --surface-3: #242b37 !important;
    --ink-1: #f2f3f5 !important;
    --ink-2: #b7bfca !important;
    --ink-3: #8d95a2 !important;
    --line-1: rgba(255,255,255,.09) !important;
    --line-2: rgba(255,255,255,.18) !important;
    --bg-page: #0e131b !important;
    --bg-store: #0e131b !important;
  }
  /* The merchant's own background image (a dark plate with a purple logo) plus
     its scrim paint over everything and are unrelated to the layout under test;
     without this a "light" shot is dark ink on a dark plate. */
  .store-bg, .store-bg__scrim { display: none !important; }
  body { background-color: #ffffff !important; }
  html.dark body { background-color: #0e131b !important; }
`;


const executablePath = path.join(
  process.env.LOCALAPPDATA,
  'ms-playwright',
  'chromium_headless_shell-1248',
  'chrome-headless-shell-win64',
  'chrome-headless-shell.exe'
);

async function findProduct(page) {
  /* Pin a product when a specific state matters (the default heuristic takes the
     newest IN-STOCK item, which on this preview store is a one-image product —
     no thumb strip, no counter). `QA_PRODUCT_ID=1303461379` is the nine-image
     chair the report's screenshots use. */
  if (process.env.QA_PRODUCT_ID) return asMerchant(`${BASE}/-/p${process.env.QA_PRODUCT_ID}`);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(asMerchant(BASE), { waitUntil: 'domcontentloaded', timeout: 45000 });
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      console.log(`  retry ${attempt} for ${BASE}`);
      await page.waitForTimeout(1500);
    }
  }
  // The SDK boots after first paint; without this wait the evaluate below runs
  // against a half-initialised `window.salla` (the call rejects), the fallback
  // then grabs a link to the production store instead of this dev server.
  await page.waitForTimeout(4500);
  const id = await page
    .evaluate(async () => {
      const sdk = window.salla;
      if (!sdk?.product?.api?.fetch) return null;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          const res = await sdk.product.api.fetch({ source: 'latest' });
          const list = res?.data ?? [];
          /* Prefer an in-stock product: the store's newest item is sold out, and
             a sold-out page replaces the buy button with "نفدت الكمية" — no price
             to check, no floating bar worth photographing. */
          const inStock = list.find((p) => p.is_available !== false && p.status !== 'out');
          const found = (inStock ?? list[0])?.id;
          if (found) return found;
        } catch {
          /* SDK still booting */
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
      return null;
    })
    .catch(() => null);
  if (id) return asMerchant(`${BASE}/-/p${id}`);

  await page.waitForFunction(() => document.querySelectorAll('a[href]').length > 20, {
    timeout: 20000,
  });
  const href = await page.evaluate(() => {
    const links = [...document.querySelectorAll('a[href]')];
    const hit = links.find((a) => /\/p\d{5,}/.test(a.getAttribute('href') || ''));
    return hit ? hit.getAttribute('href') : null;
  });
  if (!href) throw new Error('no product link on the homepage');
  return href.startsWith('http') ? href : new URL(href, BASE).href;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));

  const url = await findProduct(page);
  console.log('product:', url);

  /* workerd on Windows drops a request now and then; the theme's own dev script
     retries for the same reason. Three attempts is enough to ride one crash. */
  const open = async (target) => {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 });
        return;
      } catch (error) {
        if (attempt === 3) throw error;
        console.log(`  retry ${attempt} for ${target}`);
        await page.waitForTimeout(1500);
      }
    }
  };

  /* A fixed timeout is not a state. The first capture after a rebuild caught the
     page mid-hydration — option skeletons, no thumbnails, no counter — because
     the SDK had not finished. Wait for the page to actually be the page:
     the add-to-cart button hydrated, no skeleton buttons left, and (when the
     product has several images) the thumb strip built. */
  const settle = async () => {
    await page
      .waitForFunction(
        () => {
          const button = document.querySelector('salla-add-product-button');
          if (!button || !button.classList.contains('hydrated')) return false;
          const options = document.querySelector('salla-product-options');
          if (options && !options.classList.contains('hydrated')) return false;
          if (document.querySelector('form.product-form .animate-pulse')) return false;
          return document.querySelectorAll('.product-gallery .swiper-slide').length > 0;
        },
        { timeout: 30000 }
      )
      .catch(async () => {
        const stuck = await page
          .evaluate(() => {
            const bits = [];
            if (!document.querySelector('salla-add-product-button.hydrated')) bits.push('add-button');
            if (!document.querySelector('salla-product-options.hydrated')) bits.push('options');
            if (document.querySelector('form.product-form .animate-pulse')) bits.push('pulse');
            if (!document.querySelectorAll('.product-gallery .swiper-slide').length) bits.push('slides');
            return bits.join('+');
          })
          .catch(() => 'unknown');
        console.log(`  (settle timed out on ${stuck} — shooting anyway)`);
      });
    await page.waitForTimeout(800);
  };

  const shot = async (name, width, height, opts = {}) => {
    /* The storefront occasionally re-navigates itself a second after hydration
       (Salla's own client-side pass), which destroys the execution context under
       an injected stylesheet. One retry from a clean load is enough. */
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await page.setViewportSize({ width, height });
        await open(url);
        await settle();
        if (opts.neutral) {
          await page.addStyleTag({ content: NEUTRAL_CSS });
          await page.waitForTimeout(300);
        }
        if (opts.dark) {
          await page.evaluate(() => document.documentElement.classList.add('dark'));
          await page.waitForTimeout(600);
        }
        if (opts.light) {
          /* The preview store saves dark mode as its visitor default, so "light"
             has to be forced: both the `dark` class (the palette flip) and the
             body's `color-mode-dark` (Salla's own components) come off together. */
          await page.evaluate(() => {
            document.documentElement.classList.remove('dark');
            document.body.classList.remove('color-mode-dark');
            document.body.classList.add('color-mode-light');
          });
          await page.waitForTimeout(600);
        }
        if (opts.scrollThrough) {
          /* Below-the-fold sections mount on scroll (`renderWhenVisible`), so a
             full-page shot of a page that was never scrolled is half skeletons.
             Walk the page once, then come back for the capture. */
          await page.evaluate(async () => {
            const step = Math.round(window.innerHeight * 0.75);
            for (let y = 0; y < document.body.scrollHeight; y += step) {
              window.scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 220));
            }
            window.scrollTo(0, 0);
          });
          await page.waitForTimeout(1400);
        }
        if (opts.scroll) {
          await page.evaluate((y) => window.scrollTo(0, y), opts.scroll);
          await page.waitForTimeout(900);
        }
        await page.screenshot({
          path: path.join(OUT, `${name}.png`),
          fullPage: !!opts.full,
        });
        console.log('shot', name);
        return;
      } catch (error) {
        if (attempt === 2) throw error;
        console.log(`  retry ${attempt} for ${name}: ${String(error).slice(0, 70)}`);
        await page.waitForTimeout(1200);
      }
    }
  };

  // Design QA runs on a neutral palette: `twilight.preview.json` currently
  // holds deliberately extreme test colours (red/green/yellow surfaces), which
  // say nothing about whether the layout holds. One extra shot keeps the
  // merchant's own colours for reference.
  await shot('desktop-1440', 1440, 1000, { neutral: true, light: true });
  await shot('desktop-1440-full', 1440, 1000, { neutral: true, light: true, full: true, scrollThrough: true });
  await shot('desktop-1440-dark', 1440, 1000, { neutral: true, dark: true });
  await shot('desktop-1440-merchant-palette', 1440, 1000, { light: true });
  await shot('tablet-768', 768, 1000, { neutral: true, light: true });
  await shot('mobile-390', 390, 844, { neutral: true, light: true });
  await shot('mobile-390-full', 390, 844, { neutral: true, light: true, full: true, scrollThrough: true });
  await shot('mobile-390-dark', 390, 844, { neutral: true, dark: true });
  // the floating buy bar only exists once the buy area is above the viewport
  await page.setViewportSize({ width: 390, height: 844 });
  await open(url);
  await settle();
  await page.addStyleTag({ content: NEUTRAL_CSS });
  await page.evaluate(() => {
    document.documentElement.classList.remove('dark');
    document.body.classList.remove('color-mode-dark');
    document.body.classList.add('color-mode-light');
  });
  await page.waitForTimeout(400);
  const barTop = await page.evaluate(() => {
    const slot = document.querySelector('.sticky-product-bar__slot');
    if (!slot) return null;
    return slot.getBoundingClientRect().top + window.scrollY;
  });
  console.log('slot offset', barTop);
  if (barTop) {
    await page.evaluate((y) => window.scrollTo(0, y + 260), barTop);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, 'mobile-390-floating-bar.png') });
    const floating = await page.evaluate(() => {
      const bar = document.querySelector('.sticky-product-bar');
      const r = bar.getBoundingClientRect();
      return {
        state: bar.getAttribute('data-floating'),
        y: Math.round(r.y),
        h: Math.round(r.height),
        expectedY: window.innerHeight - 84 - Math.round(r.height),
        slotMinH: getComputedStyle(bar.parentElement).minHeight,
      };
    });
    console.log('floating:', JSON.stringify(floating));
  }

  console.log('page errors:', JSON.stringify(errors.slice(0, 6), null, 1));
  await browser.close();
})().catch((e) => {
  console.error('FAILED', e);
  process.exit(1);
});
