#!/usr/bin/env node
/**
 * Runs `docs/SCROLL-VIDEO-PROBE.html` in a real Chromium and writes the numbers.
 *
 * The probe answers ONE question before any scroll-video code is written into
 * the theme: does seeking a `<video>` from a scroll position keep up on a
 * mid-range phone? A desktop run alone would say yes to everything, so the
 * second profile emulates a 390×844 viewport with the CPU throttled 4× — the
 * closest a headless browser gets to a mid-range Android device.
 *
 * What this CANNOT prove: iOS Safari's decoder, thermal throttling, or a real
 * GPU. Those are named in the report as open, not silently assumed away.
 *
 * Usage: node scripts/scroll-video-probe.mjs [--headed]
 */
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const probe = pathToFileURL(path.join(root, 'docs/SCROLL-VIDEO-PROBE.html')).href;
const outFile = path.join(root, 'docs/SCROLL-VIDEO-PROBE-RESULTS.json');

const profiles = [
  { name: 'desktop-1440', viewport: { width: 1440, height: 900 }, rate: 1 },
  { name: 'mobile-390-4x', viewport: { width: 390, height: 844 }, rate: 4 },
];

const browser = await chromium.launch({
  /* The bundled headless shell is not always installed; the system Chrome is,
     and it is the same Blink the probe is measuring. */
  channel: process.env.PROBE_CHANNEL || 'chrome',
  headless: !process.argv.includes('--headed'),
  args: ['--autoplay-policy=no-user-gesture-required', '--disable-gpu-vsync'],
});

const results = [];
for (const profile of profiles) {
  const context = await browser.newContext({ viewport: profile.viewport });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error(`[${profile.name}] pageerror:`, err.message));
  await page.goto(probe);

  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.rate });

  await page.click('#gen');
  await page.waitForFunction(() => !document.getElementById('run').disabled, null, {
    timeout: 120_000,
  });

  const duration = await page.evaluate(() => window.__probe.state.duration);
  /* The page's own checkbox is only a label for the report; the throttle is
     applied by CDP above. Keep the two honest with each other. */
  await page.evaluate((rate) => {
    document.getElementById('throttle').checked = rate > 1;
  }, profile.rate);
  await page.click('#run');
  await page.waitForFunction(() => Boolean(window.__probeResult), null, { timeout: 60_000 });
  const report = await page.evaluate(() => window.__probeResult);
  results.push({ profile: profile.name, cpuRate: profile.rate, ...report, duration });

  await context.close();
}

await browser.close();

const fmt = (n, digits = 1) => (Number.isFinite(n) ? n.toFixed(digits) : '—');
console.log('\nScroll-video probe');
console.log('─'.repeat(74));
console.log(
  ['profile'.padEnd(16), 'seek p50', 'seek p95', 'drift p50', 'drift p95', 'fps', 'drop', 'long'].join('  ')
);
for (const r of results) {
  console.log(
    [
      r.profile.padEnd(16),
      (fmt(r.seekP50) + 'ms').padStart(8),
      (fmt(r.seekP95) + 'ms').padStart(8),
      (fmt(r.driftP50 * 1000, 0) + 'ms').padStart(9),
      (fmt(r.driftP95 * 1000, 0) + 'ms').padStart(9),
      fmt(r.fps).padStart(5),
      String(r.dropped).padStart(4),
      String(r.longTasks).padStart(4),
    ].join('  ')
  );
}
console.log('─'.repeat(74));

fs.writeFileSync(
  outFile,
  JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2) + '\n'
);
console.log(`written: ${path.relative(root, outFile)}`);
