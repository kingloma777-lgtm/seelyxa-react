// @vitest-environment node
/**
 * Where a background is allowed to reach.
 *
 * Three boundaries, each of which has already been broken once in this theme's
 * history and would fail silently if it broke again:
 *
 *  1. THE SHELL. `.app-inner` covers the viewport. A media background is
 *     invisible until that sheet is transparent — but only for the store that
 *     chose one, and in BOTH modes. The night half used to lose to an
 *     `!important` utility remap, so the day face worked and the night face
 *     showed nothing at all.
 *  2. THE AREAS. The header and the footer own their palettes (`--morph-*`,
 *     `--ft-*`). Neither may read the background layer: a page background is
 *     not a licence to repaint the two areas that have their own identity.
 *  3. THE PRIORITY. The header DOES inherit `--surface-1` as a default, and it
 *     must keep losing to a merchant's header colour. That chain is the
 *     contract; the two halves live in different files and are asserted
 *     together here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import * as sass from 'sass';
import postcss, { type Rule } from 'postcss';

const themeRoot = fileURLToPath(new URL('../../', import.meta.url));
const stylesRoot = path.join(themeRoot, 'app/styles');

const read = (file: string) => fs.readFileSync(path.join(stylesRoot, file), 'utf8');

/** All declarations of the rules whose selector matches, last one winning. */
function declarations(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  postcss.parse(css).walkRules((rule: Rule) => {
    const list = rule.selector.split(',').map((s) => s.trim().replace(/\s+/g, ' '));
    if (!list.includes(selector)) return;
    rule.walkDecls((decl) => {
      out[decl.prop] = decl.value;
    });
  });
  return out;
}

const background = sass.compile(`${stylesRoot}/01-settings/background.scss`).css;
const bridge = sass.compile(`${stylesRoot}/01-settings/global-settings.scss`).css;

describe('the shell', () => {
  it('paints the canvas by day and the shell token by night', () => {
    expect(declarations(bridge, 'html:not(.dark) .app-inner')['background-color']).toBe(
      'var(--gs-canvas, var(--bg-store))'
    );
    expect(declarations(bridge, 'html.dark .app-inner')['background-color']).toBe(
      'var(--gs-shell-night, #141923)'
    );
  });

  it('never lets a custom panel colour repaint the page', () => {
    const nightShell = declarations(bridge, 'html.dark .app-inner')['background-color'];
    expect(nightShell).not.toContain('--surface-1');
    expect(nightShell).not.toContain('--gs-surface-1');
  });

  it('goes transparent for a media background in both modes, without `!important`', () => {
    expect(
      declarations(background, 'html[data-bg-media] .app-inner')['background-color']
    ).toBe('transparent');
    expect(
      declarations(background, 'html.dark[data-bg-media] .app-inner')['background-color']
    ).toBe('transparent');
    /* Comments are part of the compiled output in expanded mode; the rule is
       about DECLARATIONS, so they are stripped before the check. */
    expect(background.replace(/\/\*[\s\S]*?\*\//g, '')).not.toContain('!important');
  });

  it('paints the canvas in the gutter and stops `body` painting over the layer', () => {
    /* A fixed box is clipped to the scrollport, which `scrollbar-gutter:
       stable` makes narrower than the viewport. Only the canvas reaches that
       band — and `body` must give up its background there, or it paints as a
       box above a negative `z-index` child and hides the layer. */
    expect(declarations(background, 'html[data-bg-media]')['background-color']).toBe(
      'var(--bg-store)'
    );
    const nightGutter = declarations(background, 'html.dark[data-bg-media]')['background-color'];
    expect(nightGutter).toBe('var(--gs-shell-night, #141923)');
    expect(nightGutter).not.toContain('--surface-1');
    expect(nightGutter).not.toContain('--gs-surface-1');
    expect(declarations(background, 'html[data-bg-media] body')['background-color']).toBe(
      'transparent'
    );
    /* THE NIGHT HALF, and the reason this assertion exists: `02-generic/dark.scss`
       carries `html.dark body { background: var(--bg-page) }` — `(0,1,2)`, the
       exact weight of the day selector — and that file is imported LATER, so it
       won on source order and repainted `body` opaque. Measured effect: every
       media background was invisible in night mode while working by day. */
    expect(
      declarations(background, 'html.dark[data-bg-media] body')['background-color']
    ).toBe('transparent');
  });

  it('the night `body` selector out-ranks the dark theme rule it collides with', () => {
    /* Specificity is the whole fix: the dark theme's `html.dark body` is
       (0,1,2), so the exception must be (0,2,2) — one attribute heavier — and
       must not need `!important`. */
    const dark = sass.compile(`${stylesRoot}/02-generic/dark.scss`).css;
    expect(declarations(dark, 'html.dark body')['background']).toBe('var(--bg-page)');
    const rule = background
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .match(/html\[data-bg-media\] body,\s*html\.dark\[data-bg-media\] body\s*\{[^}]*\}/);
    expect(rule, 'the night body selector is missing').not.toBeNull();
    expect(rule?.[0]).not.toContain('!important');
  });

  it('is painted from a token in `app.css`, not from the `bg-white` utility', () => {
    const css = read('app.css');
    expect(css).toMatch(/\.app-inner\s*\{[^}]*background-color:\s*var\(--bg-store\)/);
    /* The utility class is what carried the `html.dark .bg-white { … !important }`
       remap; leaving it on the shell would put the arms race back. */
    const shell = css.slice(css.indexOf('.app-inner {'), css.indexOf('}', css.indexOf('.app-inner {')));
    expect(shell).not.toContain('@apply bg-white');
  });

  it('the layer is a sibling of the shell, so the shell can hide behind it', () => {
    const layout = fs.readFileSync(
      path.join(themeRoot, 'app/components/layout/ThemeLayout.tsx'),
      'utf8'
    );
    const bg = layout.indexOf('<StoreBackground />');
    const shell = layout.indexOf('className={`app-inner');
    expect(bg).toBeGreaterThan(-1);
    expect(shell).toBeGreaterThan(bg);
  });
});

describe('the layer', () => {
  it('is one fixed plane under every in-flow box, and takes no pointer', () => {
    const rule = declarations(background, '.store-bg');
    expect(rule.position).toBe('fixed');
    expect(rule.inset).toBe('0');
    expect(rule['z-index']).toBe('-1');
    expect(rule['pointer-events']).toBe('none');
    expect(rule['background-image']).toBe('var(--bg-media, none)');
  });

  it('reads every placement variable the emitter writes', () => {
    const rule = declarations(background, '.store-bg');
    expect(rule['background-size']).toBe('var(--gs-bg-media-size, cover)');
    expect(rule['background-position']).toBe('var(--gs-bg-media-position, center)');
    expect(rule['background-repeat']).toBe('var(--gs-bg-media-repeat, no-repeat)');
  });

  it('picks the day and night media faces in the stylesheet, never inline', () => {
    expect(declarations(background, 'html:not(.dark)')['--bg-media']).toBe(
      'var(--gs-bg-media-day, none)'
    );
    expect(declarations(background, 'html.dark')['--bg-media']).toBe(
      'var(--gs-bg-media-night, none)'
    );
    expect(declarations(background, 'html:not(.dark)')['--bg-media-scrim']).toBe(
      'var(--gs-bg-scrim, transparent)'
    );
    expect(declarations(background, 'html.dark')['--bg-media-scrim']).toBe(
      'var(--gs-bg-scrim-night, transparent)'
    );
  });

  it('the veil sits above the media and below the page', () => {
    const rule = declarations(background, '.store-bg__scrim');
    expect(rule.background).toBe('var(--bg-media-scrim, transparent)');
    expect(rule.position).toBe('absolute');
    expect(rule.inset).toBe('0');
  });

  it('the clip is cover-fitted and borderless', () => {
    const rule = declarations(background, '.store-bg__video');
    expect(rule['object-fit']).toBe('cover');
    expect(rule.border).toBe('0');
  });

  it('the embed covers the viewport by the 16:9 trick, since an iframe has no object-fit', () => {
    const rule = declarations(background, '.store-bg__embed');
    expect(rule.position).toBe('absolute');
    expect(rule.border).toBe('0');
    /* sized in vw/vh with the opposite minimum, centred, and cropped by the
       layer's own `overflow: hidden` — the only way to "cover" a frame */
    expect(rule.width).toBe('100vw');
    expect(rule.height).toBe('56.25vw');
    expect(rule['min-width']).toBe('177.78vh');
    expect(rule['min-height']).toBe('100vh');
    expect(rule.transform).toBe('translate(-50%, -50%)');
    expect(declarations(background, '.store-bg')['overflow']).toBe('hidden');
  });

  it('reduced motion hides the embed as well as the clip', () => {
    const css = background.replace(/\/\*[\s\S]*?\*\//g, '');
    const motion = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\}/);
    expect(motion?.[0]).toContain('.store-bg__embed');
    expect(css).toMatch(/html\[data-reduce-motion=["']1["']\][^{]*\.store-bg__embed/);
  });
});

describe('the areas that own their identity', () => {  for (const file of [
    '04-components/morph-header.scss',
    '04-components/footer.scss',
  ]) {
    it(`${file} never reads the page-background layer`, () => {
      const css = read(file);
      expect(css).not.toMatch(/--gs-bg-/);
      expect(css).not.toMatch(/--gs-shell/);
      expect(css).not.toMatch(/data-bg-media/);
    });
  }

  it('the footer owns its palette outright — no global surface reaches it', () => {
    expect(read('04-components/footer.scss')).not.toMatch(/var\(--(gs-|surface-|bg-store|bg-page)/);
  });

  it('the header inherits a surface as a DEFAULT and yields to the merchant', () => {
    const header = read('04-components/morph-header.scss');
    expect(header).toMatch(/--morph-glass-color:\s*var\(--surface-1,/);
    const settings = fs.readFileSync(
      path.join(themeRoot, 'app/lib/headerSettings.ts'),
      'utf8'
    );
    /* The override is written inline, so it wins in both modes — that is the
       documented chain: merchant → global default → design fallback. */
    expect(settings).toContain("vars['--morph-glass-color']");
  });
});
