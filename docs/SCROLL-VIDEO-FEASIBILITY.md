# Scroll-driven video — feasibility, measured

**Verdict: usable on desktop-class widths, not usable on a mid-range phone.**
The theme therefore ships the type with a hard width gate (≥1024px) and a poster
fallback below it. Nothing here is a promise; it is a measurement with a date.

- Harness: [`SCROLL-VIDEO-PROBE.html`](./SCROLL-VIDEO-PROBE.html) (standalone, no libraries)
- Runner: [`../scripts/scroll-video-probe.mjs`](../scripts/scroll-video-probe.mjs)
- Raw output: [`SCROLL-VIDEO-PROBE-RESULTS.json`](./SCROLL-VIDEO-PROBE-RESULTS.json)
- Measured: 2026-11-26, Chrome for Testing 157 (headless), Windows 11

## What was measured, and why these three numbers

| Metric | What it means for a visitor |
|---|---|
| **Seek p50 / p95** | How long the decoder takes to answer `currentTime = x`. It bounds how fast a scroll can be followed at all. |
| **Drift p50 / p95** | The gap between the frame the compositor actually presented and the frame the scroll position asked for. This is the only number that describes what the eye sees: a seek can "succeed" and still land two frames late. |
| **Presented fps / dropped** | Whether the clip moves at all while the page scrolls, or turns into a slideshow. |

Thresholds, fixed before the first run: **good** = drift p95 < 150ms, fps ≥ 24,
dropped < 20; **unusable** = drift p95 > 350ms or fps < 20; anything between is
"marginal" and must not be sold as smooth.

## Method

- A 12-second clip is generated **inside the page** with `canvas.captureStream()`
  + `MediaRecorder` (VP9). No network, no asset in the repo, and the content is
  high-frequency on purpose (moving bars + a millisecond counter) so a decoder
  cannot fake smoothness by repeating a frame.
- The scrub loop is the same shape the theme uses: one `requestAnimationFrame`,
  one `currentTime` assignment, `video.seeking` as back-pressure, no React state
  per frame.
- The scroll is **scripted** — 4 seconds, 240 steps, ease-in-out — so two runs
  are comparable. It writes `scrollTop` from rAF, the same primitive a wheel
  produces.
- Two profiles: 1440×900 at 1× CPU, and 390×844 with
  `Emulation.setCPUThrottlingRate = 4` (the closest a headless browser gets to a
  mid-range Android device).

## Results

Two consecutive runs, same machine:

| Profile | Seek p50 | Seek p95 | Drift p50 | Drift p95 | fps | Dropped | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| desktop 1440, 1× | 13.5 ms | 81.3 ms | 27 ms | **242 ms** | 30.5 | 0 | marginal |
| mobile 390, **4× CPU** | 36.3 ms | 115.8 ms | 70 ms | **473 ms** | **17.0** | 52 | unusable |
| desktop 1440 (first run) | 14.2 ms | 88.1 ms | 27 ms | 295 ms | 29.5 | 2 | marginal |
| mobile 390, 4× (first run) | 41.6 ms | 113.3 ms | 78 ms | 448 ms | 17.0 | 52 | unusable |

Run-to-run spread on desktop p95 was 242–295ms — the verdict does not flip, but
the number is not precise to the millisecond and should not be quoted as if it
were.

## What this decides

1. **The scrub runs at ≥1024px only.** Below that the visitor sees the poster —
   which is already the layer's own image, in the right place — instead of a
   clip that lags half a second behind the thumb.
2. **`prefers-reduced-motion` and the store's own motion switch still win.** The
   element is hidden, not paused, so the poster shows through.
3. **The merchant is told the cost, in the field description**, and told that a
   file with sparse keyframes (a large GOP) degrades to a slideshow regardless of
   the device.
4. **No full system was built before this.** The type exists as a thin branch in
   `storeBackground.ts` + one effect; the gate is the finding.

## What this does NOT prove

- **iOS Safari.** Its decoder and seek behaviour differ, and a background video
  there also competes with Low Power Mode. Needs a real device.
- **Thermal throttling.** A 30-second test says nothing about a phone that has
  been in a pocket for an hour.
- **Real GPU / compositor.** Headless Chrome is software-rendered; a real device
  may be better or worse.
- **File weight.** The probe clip is ~2MB for 12s at 960×540. A production clip
  at 1440p is 4–8× that, and the drift numbers would get worse, not better.

**Re-run before widening the gate:** `node scripts/scroll-video-probe.mjs`.
