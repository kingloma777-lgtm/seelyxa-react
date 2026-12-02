import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const source = readFileSync(path.join(root, 'app/components/dev/SettingsStudio.tsx'), 'utf8');
const bottomBar = readFileSync(
  path.join(root, 'app/styles/04-components/mobile-bottom-bar.scss'),
  'utf8'
);

/** Pull one CSS rule body out of the studio's template literal. */
function rule(selector: string): string {
  const start = source.indexOf(`${selector}{`);
  if (start < 0) throw new Error(`rule not found: ${selector}`);
  const open = source.indexOf('{', start);
  const close = source.indexOf('}', open);
  return source.slice(open + 1, close);
}

/**
 * The dev settings studio is a side panel that opens from the inline-start
 * edge — the right edge in RTL, the left in LTR. These are the invariants that
 * make it one: pinned to a vertical edge, sliding horizontally, overlaying the
 * storefront, never clipped, never behind the bottom bar, and dismissable
 * three ways.
 */
describe('settings studio — side panel', () => {
  it('is pinned to the inline-start edge at full height', () => {
    const panel = rule('.ss-panel');
    expect(panel).toMatch(/position:fixed/);
    expect(panel).toMatch(/inset-block:0/);
    expect(panel).toMatch(/inset-inline-start:0/);
    // The previous presentations parked it in a corner or on the bottom edge.
    expect(panel).not.toMatch(/bottom:0/);
    expect(panel).not.toMatch(/left:14px/);
    expect(panel).not.toMatch(/margin-inline:auto/);
  });

  it('slides in horizontally from its own edge', () => {
    const panel = rule('.ss-panel');
    expect(panel).toMatch(/--ss-slide:100%/);
    expect(panel).toMatch(/transform:translateX\(var\(--ss-slide\)\)/);
    // LTR flips only the offset, so the "open" rule needs no direction selector.
    expect(rule('.ss-panel[dir="ltr"]')).toMatch(/--ss-slide:-100%/);
    expect(rule('.ss-panel--in')).toMatch(/transform:translateX\(0\)/);
    expect(panel).toMatch(/transition:transform \.3s cubic-bezier\(\.4,0,\.2,1\)/);
  });

  it('takes its direction from the store, not from the document', () => {
    // The panel carries `dir={dir}`, which is what the `[dir="ltr"]` rule reads.
    expect(source).toMatch(/<section[\s\S]{0,200}dir=\{dir\}/);
  });

  it('stacks above the mobile bottom bar so it can never be covered', () => {
    const barZ = /z-\[(\d+)\]/.exec(bottomBar);
    expect(barZ).not.toBeNull();
    const bar = Number(barZ![1]);

    for (const selector of ['.ss-panel', '.ss-scrim']) {
      const z = /z-index:(\d+)/.exec(rule(selector));
      expect(z, `${selector} declares no z-index`).not.toBeNull();
      expect(Number(z![1])).toBeGreaterThan(bar);
    }
  });

  it('never exceeds the viewport width, so no field is clipped', () => {
    const panel = rule('.ss-panel');
    expect(panel).toMatch(/width:min\(560px,100vw\)/);
    expect(panel).toMatch(/max-width:100vw/);
    expect(panel).toMatch(/box-sizing:border-box/);
    // A full-height panel must not keep the rounded corners of a sheet.
    expect(panel).not.toMatch(/border-radius/);
  });

  it('keeps the header fixed while the body scrolls', () => {
    expect(rule('.ss-panel')).toMatch(/display:flex;flex-direction:column;overflow:hidden/);
    expect(rule('.ss-head')).toMatch(/flex:none/);
    expect(rule('.ss-tools')).toMatch(/flex:none/);
    expect(rule('.ss-layout')).toMatch(/min-height:0;flex:1/);
    expect(rule('.ss-body')).toMatch(/overflow:auto/);
  });

  it('respects the safe areas on both edges it touches', () => {
    expect(rule('.ss-panel')).toMatch(/padding-block-start:env\(safe-area-inset-top,0px\)/);
    expect(rule('.ss-body')).toMatch(/padding:14px 14px calc\(14px \+ var\(--safe-bottom,0px\)\)/);
  });

  it('keeps the trigger clear of the mobile bottom bar', () => {
    const fab = rule('.ss-fab');
    expect(fab).toMatch(/bottom:calc\(88px \+ var\(--safe-bottom,0px\)\)/);
    const barInner = /height:\s*52px/.test(bottomBar);
    const barPadding = /padding:\s*0 16px calc\(12px \+ var\(--safe-bottom\)\)/.test(bottomBar);
    expect(barInner && barPadding, 'bottom-bar metrics changed — re-check the FAB offset').toBe(
      true
    );
    expect(Number(/bottom:calc\((\d+)px/.exec(fab)![1])).toBeGreaterThan(52 + 12);
  });

  it('is a modal dialog that takes focus and traps the page behind it', () => {
    expect(source).toMatch(/role="dialog"/);
    expect(source).toMatch(/aria-modal="true"/);
    expect(source).toMatch(/tabIndex=\{-1\}/);
    expect(source).toMatch(/panelRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
    expect(source).toMatch(/fabRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
  });

  /**
   * The page scroll used to be locked by setting `overflow:hidden` on <html>
   * and <body>. On a phone that resets the scroll position, so reaching for a
   * setting threw the merchant back to the top of the store — the exact
   * "المتجر رجع من بدايته" complaint. The guard is now the scrim's own
   * gestures, which cannot move the page.
   */
  it('never locks the page scroll by touching html/body overflow', () => {
    expect(source).not.toMatch(/documentElement\.style\.overflow/);
    expect(source).not.toMatch(/document\.body\.style\.overflow/);
    expect(rule('.ss-scrim')).toMatch(/touch-action:none/);
    expect(rule('.ss-scrim')).toMatch(/overscroll-behavior:contain/);
    expect(source).toMatch(/addEventListener\('wheel', swallow, \{ passive: false \}\)/);
    expect(source).toMatch(/addEventListener\('touchmove', swallow, \{ passive: false \}\)/);
  });

  it('closes on the scrim, on Escape and on the close button', () => {
    expect(source).toMatch(/className=\{`ss-scrim/);
    expect(source).toMatch(/onClick=\{closePanel\}/);
    expect(source).toMatch(/event\.key !== 'Escape'/);
    expect(source).toMatch(/className="ss-close" onClick=\{closePanel\}/);
  });

  it('keeps the panel mounted long enough for the exit transition', () => {
    const timeout = /setTimeout\(\(\) => setOpen\(false\), (\d+)\)/.exec(source);
    expect(timeout).not.toBeNull();
    expect(Number(timeout![1])).toBeGreaterThanOrEqual(300);
  });

  it('honours prefers-reduced-motion for the panel itself', () => {
    const block = /@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?)\n\}/.exec(source);
    expect(block).not.toBeNull();
    expect(block![1]).toMatch(/\.ss-scrim,\.ss-panel\{transition-duration:1ms\}/);
  });

  it('carries no leftovers from the bottom-sheet presentation', () => {
    expect(source).not.toMatch(/ss-grip/);
    expect(source).not.toMatch(/translateY\(100%\)/);
    expect(source).not.toMatch(/--drag|ss-panel--drag/);
    expect(source).not.toMatch(/onPointerDown=\{onDragStart\}/);
  });
});
