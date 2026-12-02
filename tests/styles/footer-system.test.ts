// @vitest-environment node
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import * as sass from 'sass';
import postcss, { type Root, type Rule } from 'postcss';
import tailwindcss from 'tailwindcss';

const themeRoot = fileURLToPath(new URL('../../', import.meta.url));

/* Font sizes and line heights are now declared through the global scales.
   At the default multiplier each computes to the literal pinned below. */
const typeScaled = (v: string) => `calc(${v} * var(--type-scale, 1))`;
const lineScaled = (v: string) => `calc(${v} * var(--line-scale, 1))`;
const tailwindConfig = createRequire(import.meta.url)(`${themeRoot}tailwind.config.cjs`);

let root: Root;
beforeAll(async () => {
  const { css } = sass.compile(`${themeRoot}app/styles/04-components/footer.scss`);
  const result = await postcss([
    tailwindcss({ ...tailwindConfig, content: [{ raw: '' }] }),
  ]).process(css, { from: undefined });
  root = result.root;
}, 30000);

function rulesFor(selector: string): Rule[] {
  const found: Rule[] = [];
  root.walkRules((rule) => {
    if (rule.selectors.includes(selector)) found.push(rule);
  });
  return found;
}

function rulesMatching(pattern: RegExp): Rule[] {
  const found: Rule[] = [];
  root.walkRules((rule) => {
    if (rule.selectors.some((sel) => pattern.test(sel))) found.push(rule);
  });
  return found;
}

function decl(rule: Rule | undefined, property: string): string | undefined {
  let value: string | undefined;
  rule?.walkDecls(property, (d) => {
    value = d.value;
  });
  return value;
}

function rulesWithDecl(property: string): Rule[] {
  const found: Rule[] = [];
  root.walkRules((rule) => {
    let has = false;
    rule.walkDecls(property, () => { has = true; });
    if (has) found.push(rule);
  });
  return found;
}

/**
 * A selector can be shared by several rules (the three bands declare their
 * surface once, then their own padding separately). This reads the last
 * declaration for a property across every rule that carries the selector, which
 * is what the cascade would resolve for a single-class match.
 */
function declIn(selector: string, property: string): string | undefined {
  let value: string | undefined;
  for (const rule of rulesFor(selector)) {
    const found = decl(rule, property);
    if (found !== undefined) value = found;
  }
  return value;
}

/** Every declared value for one property across a selector's rules. */
function declsIn(selector: string, property: string): string[] {
  const values: string[] = [];
  for (const rule of rulesFor(selector)) {
    const found = decl(rule, property);
    if (found !== undefined) values.push(found);
  }
  return values;
}

/**
 * Same as `declIn`, but only the rules that sit at the stylesheet's top level --
 * the phone-first composition, before any `@media` re-flows it.
 */
function baseDeclIn(selector: string, property: string): string | undefined {
  let value: string | undefined;
  root.walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return;
    if (rule.parent?.type === 'atrule') return;
    const found = decl(rule, property);
    if (found !== undefined) value = found;
  });
  return value;
}

/** The declaration a named breakpoint resolves to. */
function mediaDecl(selector: string, property: string, query: string): string | undefined {
  let value: string | undefined;
  root.walkAtRules('media', (at) => {
    if (!at.params.includes(query)) return;
    at.walkRules((rule) => {
      if (!rule.selectors.includes(selector)) return;
      const found = decl(rule, property);
      if (found !== undefined) value = found;
    });
  });
  return value;
}

function mediaParams(): string[] {
  const found: string[] = [];
  root.walkAtRules('media', (at) => found.push(at.params));
  return found;
}

/** The three bands that share one surface, one step above the page. */
const BANDS = [
  '.app-inner .store-footer__newsletter',
  '.app-inner .store-footer__inner',
  '.app-inner .store-footer__connect',
];

const GRID = '.app-inner .store-footer--columns .store-footer__inner > .container';
const BRAND = '.app-inner .store-footer--columns .store-footer__brand';
const NEWS_ROW = '.app-inner .store-footer__newsletter > .container';
const LEGAL = '.app-inner .store-footer__bottom';
const PILL = '.app-inner .store-footer__contact-list .s-contacts-item';
const PILL_ROW = '.app-inner .store-footer__contact-list .s-contacts-list';

/*
  Every number asserted below was read off the live reference's computed styles
  (theme.selia-tech.com/ar) at the width named in the test. These are
  regression pins, not taste: a redesign of this footer has to change the
  reference first.
*/
describe('the reference face', () => {
  it('paints #0E0F0F with white ink and leaves the merchant a way in', () => {
    const page = rulesFor('.app-inner .store-footer')[0];
    expect(decl(page, 'background-color')).toBe('var(--ft-surface)');
    expect(decl(page, 'color')).toBe('var(--ft-ink)');
    expect(decl(page, 'font-size')).toBe(typeScaled('15px'));
    expect(decl(page, 'line-height')).toBe(lineScaled('26px'));

    // Each role falls back to the reference literal, and the merchant value
    // sits in its own `-user` namespace so an ancestor write cannot shadow it.
    expect(decl(page, '--ft-surface')).toBe('var(--ft-surface-dark-user, #0e0f0f)');
    expect(decl(page, '--ft-band')).toBe('var(--ft-band-dark-user, #1d1f1f)');
    expect(decl(page, '--ft-ink')).toBe('var(--ft-ink-dark-user, #ffffff)');
    expect(decl(page, '--ft-rule')).toBe('var(--ft-rule-dark-user, rgba(255, 255, 255, 0.1))');
    expect(decl(page, '--ft-outline')).toBe('var(--ft-outline-dark-user, #e5e7eb)');
    expect(decl(page, '--ft-field')).toBe('var(--ft-field-dark-user, #6b7280)');
    expect(decl(page, '--ft-legal')).toBe('var(--ft-legal-dark-user, #9ca3af)');
    expect(decl(page, '--ft-plate')).toBe('var(--ft-plate-dark-user, #ffffff)');
  });

  it('reads the store font, which is the reference font on a default store', () => {
    const page = rulesFor('.app-inner .store-footer')[0];
    const family = decl(page, 'font-family') ?? '';
    expect(family).toContain('var(--font-main');
    expect(family).toContain('IBM Plex Sans Arabic');
  });

  it('resolves the light face from its own tokens, never from html.dark', () => {
    const light = rulesFor('.app-inner[data-footer-dark="0"] .store-footer')[0];
    expect(light).toBeDefined();
    expect(decl(light, '--ft-surface')).toBe('var(--ft-surface-light-user, #ffffff)');
    expect(decl(light, '--ft-band')).toBe('var(--ft-band-light-user, #f9fafb)');
    expect(decl(light, '--ft-ink')).toBe('var(--ft-ink-light-user, #111827)');
    expect(decl(light, '--ft-legal')).toBe('var(--ft-legal-light-user, #6b7280)');
    expect(decl(light, 'background-color')).toBeUndefined();
  });

  it('never scales the reference by the merchant density', () => {
    // The design is fixed: `--space-*` and `--density` multiply, and using them
    // here turned the measured 24 / 20 / 8px into 28.3 / 23.6 / 9.4px.
    const offenders: string[] = [];
    root.walkDecls((d) => {
      if (d.value.includes('--space-') || d.value.includes('--density')) {
        offenders.push(`${d.prop}: ${d.value}`);
      }
    });
    expect(offenders).toEqual([]);
  });
});

describe('the four bands', () => {
  it('paints the first three one step above the page and rules them off', () => {
    for (const selector of BANDS) {
      const band = rulesFor(selector)[0];
      expect(band, selector).toBeDefined();
      expect(decl(band, 'background-color'), selector).toBe('var(--ft-band)');
      expect(decl(band, 'border-block-end'), selector).toBe('1px dashed var(--ft-rule)');
    }
  });

  it('gives all four bands the same measured container', () => {
    for (const selector of [...BANDS.map((b) => `${b} > .container`), LEGAL]) {
      expect(declIn(selector, 'max-width'), selector).toBe('min(var(--ft-max, 1440px), 100%)');
      expect(declIn(selector, 'max-inline-size'), selector).toBe('min(var(--ft-max, 1440px), 100%)');
      expect(declIn(selector, 'padding-inline'), selector).toBe('var(--ft-gutter)');
    }
  });

  it('moves the gutter 10px → 30px at the reference xl step', () => {
    const page = rulesFor('.app-inner .store-footer')[0];
    expect(decl(page, '--ft-gutter')).toBe('10px');
    expect(mediaDecl('.app-inner .store-footer', '--ft-gutter', 'min-width: 1280px')).toBe('30px');
  });

  it('sets the band paddings the reference measures', () => {
    expect(declIn('.app-inner .store-footer__newsletter', 'padding-block')).toBe('32px');
    expect(declIn('.app-inner .store-footer__inner', 'padding-block')).toBe('var(--ft-pad-y, 64px) 32px');
    expect(declIn('.app-inner .store-footer__connect', 'padding-block')).toBe('16px');
    expect(declIn(LEGAL, 'padding-block')).toBe('16px');
  });
});

describe('the newsletter band', () => {
  it('stacks the sentence over the field on a phone', () => {
    expect(baseDeclIn(NEWS_ROW, 'display')).toBe('flex');
    expect(baseDeclIn(NEWS_ROW, 'flex-direction')).toBe('column');
    expect(baseDeclIn(NEWS_ROW, 'align-items')).toBe('stretch');
    expect(baseDeclIn(NEWS_ROW, 'gap')).toBe('16px');
  });

  it('puts them on one row from the reference sm step', () => {
    expect(mediaDecl(NEWS_ROW, 'flex-direction', 'min-width: 640px')).toBe('row');
    expect(mediaDecl(NEWS_ROW, 'justify-content', 'min-width: 640px')).toBe('space-between');
    expect(mediaDecl(NEWS_ROW, 'align-items', 'min-width: 640px')).toBe('center');
    expect(mediaDecl(NEWS_ROW, 'gap', 'min-width: 640px')).toBe('24px');
  });

  it('sets the title 18/28 on a phone and 24/32 with -0.6px above it', () => {
    const title = '.app-inner .store-footer__newsletter-title';
    expect(baseDeclIn(title, 'font-size')).toBe(typeScaled('18px'));
    expect(baseDeclIn(title, 'line-height')).toBe(lineScaled('28px'));
    expect(declIn(title, 'text-align')).toBe('center');
    expect(mediaDecl(title, 'font-size', 'min-width: 640px')).toBe(typeScaled('24px'));
    expect(mediaDecl(title, 'line-height', 'min-width: 640px')).toBe(lineScaled('32px'));
    expect(mediaDecl(title, 'letter-spacing', 'min-width: 640px')).toBe('-0.6px');
    expect(declIn(title, 'font-weight')).toBe('700');
  });

  it('gives the field the reference box: 321px, 12/20 padding, 6px corner', () => {
    const input = '.app-inner .store-footer__newsletter-input';
    expect(declIn('.app-inner .store-footer__newsletter-form', 'gap')).toBe('8px');
    // A definite width, not a flex-basis: an intrinsic `max-content` pass reads
    // a width, and a basis would leave the form 210px wide.
    expect(declIn(input, 'inline-size')).toBe('321px');
    expect(declIn(input, 'padding')).toBe('12px 20px');
    expect(declIn(input, 'border')).toBe('1px solid var(--ft-field)');
    expect(declIn(input, 'border-radius')).toBe('var(--ft-radius, 6px)');
    expect(declIn(input, 'background-color')).toBe('transparent');
    expect(declIn(input, 'box-shadow')).toBe('0 1px 2px 0 rgba(0, 0, 0, 0.05)');
    expect(declIn(input, 'font-size')).toBe(typeScaled('16px'));
    expect(declIn(input, 'line-height')).toBe(lineScaled('24px'));
  });

  it('gives the button 105px on a phone and 113px above it', () => {
    const button = '.app-inner .store-footer__newsletter-button';
    expect(baseDeclIn(button, 'padding')).toBe('12px 20px');
    expect(baseDeclIn(button, 'margin-inline-start')).toBe('0');
    expect(declIn(button, 'border')).toBe('1px solid var(--ft-soft)');
    expect(declIn(button, 'font-weight')).toBe('500');
    expect(mediaDecl(button, 'padding', 'min-width: 640px')).toBe('12px 24px');
    // 8px of form gap plus this 12px is the measured 20px.
    expect(mediaDecl(button, 'margin-inline-start', 'min-width: 640px')).toBe('12px');
  });

  it('is not part of the centered layout it would duplicate', () => {
    expect(rulesMatching(/store-footer--centered[^,]*newsletter/)).toHaveLength(0);
  });
});

describe('the three columns', () => {
  it('is one column until the reference lg step, then three', () => {
    expect(declIn(GRID, 'display')).toBe('grid');
    expect(baseDeclIn(GRID, 'grid-template-columns')).toBe('minmax(0, 1fr)');
    expect(baseDeclIn(GRID, 'gap')).toBe('16px');
    expect(mediaDecl(GRID, 'grid-template-columns', 'min-width: 1024px')).toBe(
      'repeat(3, minmax(0, 1fr))'
    );
    expect(mediaDecl(GRID, 'gap', 'min-width: 1024px')).toBe('var(--ft-gap, 24px)');
    expect(declIn(GRID, 'text-align')).toBe('center');

    const contents = rulesWithDecl('display').filter((rule) => decl(rule, 'display') === 'contents');
    expect(contents).toEqual([]);
    expect(rulesFor('.app-inner .store-footer__inner > .container::before')).toHaveLength(0);
  });

  it('lifts the brand column 45px only where there are side columns', () => {
    expect(declIn(BRAND, 'display')).toBe('flex');
    expect(declIn(BRAND, 'flex-direction')).toBe('column');
    expect(declIn(BRAND, 'align-items')).toBe('center');
    expect(baseDeclIn(BRAND, 'margin-block-start')).toBe('0');
    expect(mediaDecl(BRAND, 'margin-block-start', 'min-width: 1024px')).toBe('-45px');
    expect(decl(rulesFor(`${BRAND} > *`)[0], 'margin')).toBe('0');
  });

  it('gives the two labelled columns one 18/28 heading and no accent mark', () => {
    for (const selector of [
      '.app-inner .store-footer__links h3',
      '.app-inner .store-footer__apps salla-apps-icons h3',
    ]) {
      expect(declIn(selector, 'color'), selector).toBe('var(--ft-ink)');
      expect(declIn(selector, 'font-size'), selector).toBe(typeScaled('18px'));
      expect(declIn(selector, 'line-height'), selector).toBe(lineScaled('28px'));
      expect(declIn(selector, 'font-weight'), selector).toBe('700');
      expect(declIn(selector, 'margin'), selector).toBe('0 0 20px');
      expect(declIn(selector, 'text-align'), selector).toBe('center');
      expect(rulesFor(`${selector}::after`), selector).toHaveLength(0);
    }
  });

  it('sets the links 16/24 as one block row each', () => {
    const link = '.app-inner .store-footer__menu--stacked .s-menu-footer-item';
    expect(declIn(link, 'font-size')).toBe(typeScaled('16px'));
    expect(declIn(link, 'line-height')).toBe(lineScaled('24px'));
    expect(declIn(link, 'display')).toBe('block');
    // Deliberately 0 and not the reference's `8px 0`: the approved composition
    // uses tight 24px rows, and this pass is not allowed to move spacing. The
    // row rhythm is therefore the store's link count, not a fixed 40px step.
    expect(declIn(link, 'padding')).toBe('0');
  });

  it('keeps the logo at 64px and the sentence 20px off it', () => {
    expect(declIn('.app-inner .store-footer__logo img', 'block-size')).toBe('64px');
    expect(declIn('.app-inner .store-footer__desc', 'margin-block')).toBe('20px');
    expect(declIn('.app-inner .store-footer__desc', 'font-size')).toBe(typeScaled('15px'));
    expect(declIn('.app-inner .store-footer__desc', 'line-height')).toBe(lineScaled('26px'));
    expect(declIn('.app-inner .store-footer__trust', 'margin-block-start')).toBe('26px');
    expect(declIn('.app-inner .store-footer__trust', 'gap')).toBe('16px');
  });

  it('keeps the SBC stamp under the app buttons, not beside them', () => {
    const sbc = '.app-inner .store-footer__apps .store-footer__sbc';
    expect(declIn(sbc, 'flex-direction')).toBe('column');
    expect(declIn(sbc, 'align-items')).toBe('center');
    expect(declIn('.app-inner .store-footer__sbc img', 'inline-size')).toBe('72px');
    expect(declIn('.app-inner .store-footer__apps .s-apps-icons-item img', 'inline-size')).toBe('135px');
    expect(declIn('.app-inner .store-footer__apps .s-apps-icons-item img', 'block-size')).toBe('40px');
  });
});

describe('the channels + social strip', () => {
  it('stacks channels over social, stretched so the pill row keeps its width', () => {
    const strip = '.app-inner .store-footer__connect > .container';
    expect(declIn(strip, 'display')).toBe('flex');
    expect(declIn(strip, 'flex-direction')).toBe('column');
    expect(declIn(strip, 'align-items')).toBe('stretch');
    expect(declIn(strip, 'gap')).toBe('16px');
  });

  it('turns the contact widget into one wrapping row of pills', () => {
    expect(declIn(PILL_ROW, 'display')).toBe('flex');
    // The widget ships `s-contacts-list-vertical`; the row has to be declared
    // or the pills keep stacking one per line.
    expect(declIn(PILL_ROW, 'flex-direction')).toBe('row');
    expect(declIn(PILL_ROW, 'flex-wrap')).toBe('wrap');
    expect(declIn(PILL_ROW, 'justify-content')).toBe('center');
    expect(baseDeclIn(PILL_ROW, 'gap')).toBe('8px');
    expect(mediaDecl(PILL_ROW, 'gap', 'min-width: 640px')).toBe('20px');
  });

  it('sizes the pill 28px tall on a phone and 32px above it', () => {
    expect(declIn(PILL, 'display')).toBe('flex');
    expect(baseDeclIn(PILL, 'padding')).toBe('6px');
    expect(declIn(PILL, 'border')).toBe('1px solid var(--ft-outline)');
    expect(declIn(PILL, 'border-radius')).toBe('var(--ft-radius, 4px)');
    expect(declIn(PILL, 'font-size')).toBe(typeScaled('14px'));
    expect(declIn(PILL, 'line-height')).toBe(lineScaled('14px'));
    expect(mediaDecl(PILL, 'padding', 'min-width: 640px')).toBe('8px');
  });

  it('sizes the channel icons from the pill, not from the engine', () => {
    // The widget's skin boxes `.s-contacts-icon` at 32px, which alone makes the
    // pill 50px tall instead of the reference's 32px.
    expect(declIn('.app-inner .store-footer__contact-list .s-contacts-icon', 'inline-size')).toBe('14px');
    expect(declIn('.app-inner .store-footer__contact-list .s-contacts-icon', 'block-size')).toBe('14px');
    expect(declIn('.app-inner .store-footer__contact-list .s-contacts-icon svg', 'inline-size')).toBe('14px');
    expect(declIn('.app-inner .store-footer__contact-list .s-contacts-icon svg', 'fill')).toBe('currentColor');
    expect(declIn('.app-inner .store-footer__contact-list .s-contacts-icon', 'margin-inline-end')).toBe('6px');
  });

  it('targets the classes the social widget actually renders', () => {
    // `<salla-social>` draws `ul.s-social-list > li.s-social-link > a`; the
    // engine's older `.social-link` class no longer exists, so styling it
    // silently did nothing.
    const link = '.app-inner .store-footer .s-social-link > a';
    expect(rulesFor(link)[0]).toBeDefined();
    expect(declIn(link, 'inline-size')).toBe('32px');
    expect(declIn(link, 'block-size')).toBe('32px');
    expect(declIn(link, 'border-radius')).toBe('9999px');
    expect(declIn(link, 'border')).toBe('1px solid var(--ft-outline)');
    expect(declIn('.app-inner .store-footer .s-social-list', 'gap')).toBe('10px');
    expect(declIn('.app-inner .store-footer .s-social-icon svg', 'fill')).toBe('currentColor');

    // No rule may still hang off the dead class name.
    expect(rulesMatching(/\.social-link(?![\w-])/)).toEqual([]);
  });
});

describe('the legal bar', () => {
  it('stacks on a phone and separates from the reference sm step', () => {
    expect(declIn(LEGAL, 'display')).toBe('flex');
    expect(baseDeclIn(LEGAL, 'flex-direction')).toBe('column');
    expect(baseDeclIn(LEGAL, 'align-items')).toBe('center');
    expect(mediaDecl(LEGAL, 'flex-direction', 'min-width: 640px')).toBe('row');
    expect(mediaDecl(LEGAL, 'justify-content', 'min-width: 640px')).toBe('space-between');
    expect(declIn(LEGAL, 'background-color')).toBe('var(--ft-surface)');
    expect(declIn(LEGAL, 'color')).toBe('var(--ft-legal)');
    expect(declIn('.app-inner .store-footer .copyright-text', 'font-size')).toBe(typeScaled('14px'));
    expect(declIn('.app-inner .store-footer .copyright-text', 'line-height')).toBe(lineScaled('20px'));
    expect(declIn('.app-inner .store-footer .copyright-text', 'color')).toBe('var(--ft-legal)');
  });

  it('puts every payment logo on a 48×32 plate', () => {
    const chip = '.app-inner .store-footer .s-payments-list-item';
    expect(declIn(chip, 'inline-size')).toBe('48px');
    expect(declIn(chip, 'block-size')).toBe('32px');
    expect(declIn(chip, 'padding')).toBe('4px');
    expect(declIn(chip, 'background-color')).toBe('var(--ft-plate)');
    expect(declIn(chip, 'border-radius')).toBe('var(--ft-radius, 12px)');
    expect(declIn('.app-inner .store-footer .s-payments-list', 'gap')).toBe('8px');
  });
});

describe('the trust badges', () => {
  it('never draws a rail of its own', () => {
    expect(declsIn('.app-inner .store-footer__trust', 'border-block-start')).toEqual([]);
    expect(declsIn('.app-inner .store-footer__trust', 'border')).toEqual([]);
  });

  it('still has the wrapper guard for a widget that renders nothing', () => {
    const guard = '.app-inner .store-footer__trust:not(:has(img, svg, a))';
    expect(declIn(guard, 'border-block-start')).toBe('0');
    expect(declIn(guard, 'padding-block-start')).toBe('0');
    expect(declIn(guard, 'margin-block-start')).toBe('0');
    expect(declIn(guard, 'gap')).toBe('0');
  });
});

describe('motion', () => {
  it('declares the reference tween once and reuses it', () => {
    const page = rulesFor('.app-inner .store-footer')[0];
    const tween = decl(page, '--ft-tween') ?? '';
    expect(tween).toContain('150ms');
    expect(tween).toContain('--motion-scale');
    expect(tween).toContain('cubic-bezier(0.4, 0, 0.2, 1)');

    for (const selector of [
      '.app-inner .store-footer .s-social-link > a',
      '.app-inner .store-footer__newsletter-input',
      '.app-inner .store-footer__newsletter-button',
      '.app-inner .store-footer__menu--stacked .s-menu-footer-item',
      PILL,
      '.app-inner .store-footer .s-payments-list-item',
    ]) {
      const value = declIn(selector, 'transition') ?? '';
      expect(value, selector).toContain('var(--ft-tween)');
      expect(value, selector).not.toBe('all');
    }
  });

  it('styles the link row itself, never a descendant anchor', () => {
    // `<salla-menu>` renders `<a class="s-menu-footer-item">`: the anchor IS the
    // row. A `.s-menu-footer-item a` rule would be dead code that looks alive.
    expect(rulesMatching(/\.s-menu-footer-item\s+a(?![\w:-])/)).toEqual([]);
    expect(rulesMatching(/\.s-menu-footer-item\s*>\s*a(?![\w:-])/)).toEqual([]);
    // Only the pill still advertises a compositor hint, and it animates `scale`.
    expect(declIn(PILL, 'will-change')).toBe('transform, opacity');
  });

  it('collapses every tween for reduced motion', () => {
    const reduced = rulesWithDecl('transition-duration');
    expect(reduced.some((r) => decl(r, 'transition-duration') === '1ms')).toBe(true);
    expect(mediaParams().some((p) => p.includes('prefers-reduced-motion: reduce'))).toBe(true);
  });
});

describe('the page shell', () => {
  it('keeps the full-bleed margin rule', () => {
    expect(
      rulesFor('#main-content:has(> section[class*=full-bg]:last-of-type) + .store-footer').length
    ).toBeGreaterThan(0);
  });

  it('shows the whole colophon on a phone instead of hiding it', () => {
    // The reference has a real footer at 390px, so the bands are re-flowed, not
    // removed. Only the sheet copy opts out of the page rhythm.
    // Pseudo-elements are decoration, not content: the hover sheen is switched
    // off for reduced motion, and that is not the footer disappearing.
    const hidden: string[] = [];
    root.walkRules((rule) => {
      if (decl(rule, 'display') !== 'none') return;
      const content = rule.selectors.filter((sel) => !/::?(?:after|before)\b/.test(sel));
      if (content.some((sel) => sel.includes('store-footer'))) hidden.push(rule.selector);
    });
    expect(hidden).toEqual([]);
  });

  it('keeps the centered layout as one stacked column', () => {
    const centered = '.app-inner .store-footer--centered .store-footer__inner > .container';
    expect(declIn(centered, 'flex-direction')).toBe('column');
    expect(declIn(centered, 'align-items')).toBe('center');
  });
});

describe('the dark-visitor return rules', () => {
  it('returns the footer palette to its owner inside a dark page', () => {
    for (const pattern of [
      /html\.dark \.app-inner\[data-footer-dark\] \.store-footer__newsletter-title/,
      /html\.dark \.app-inner\[data-footer-dark\] \.store-footer__contact-list a$/,
      /html\.dark \.app-inner\[data-footer-dark\] \.store-footer__links h3/,
      /html\.dark \.app-inner\[data-footer-dark\] \.store-footer \.copyright-text$/,
    ]) {
      // `.copyright-text` is painted twice on purpose (ink, then the muted
      // legal ink) so it can sit in either group; every other selector once.
      const expected = String(pattern).includes('copyright-text') ? 2 : 1;
      expect(rulesMatching(pattern).length, String(pattern)).toBe(expected);
    }
  });

  it('takes the newsletter field back from the dark-mode input repaint', () => {
    // `02-generic/dark.scss` paints every text input from `--surface-2` with
    // `html.dark input:not(...):not(...)`, which outranks the band's own rule.
    // Without this return the field turns navy on a charcoal band.
    const selector = 'html.dark .app-inner[data-footer-dark] .store-footer__newsletter-input';
    expect(declIn(selector, 'background-color')).toBe('transparent');
    expect(declIn(selector, 'border-color')).toBe('var(--ft-field)');
    expect(declIn(selector, 'color')).toBe('var(--ft-ink)');
    expect(declIn(`${selector}::placeholder`, 'color')).toBe('var(--ft-legal)');
  });
});

describe('the unscoped sheet rules', () => {
  it('pins the link rows for both the page and the mobile sheet', () => {
    expect(rulesFor('.app-inner .store-footer__menu--stacked .s-menu-footer-item').length).toBeGreaterThan(0);
    expect(rulesFor('.store-footer__menu--stacked .s-menu-footer-item').length).toBeGreaterThan(0);
    expect(rulesFor('.store-footer__menu--inline .s-menu-footer-item').length).toBeGreaterThan(0);
    expect(
      rulesMatching(/body\.footer-is-dark \.store-footer__menu--stacked \.s-menu-footer-item/)
    ).toHaveLength(1);
  });
});

/**
 * The Premium pass: the measured geometry above is frozen, and everything in
 * this block is decoration layered on top of it — a sheen, a spotlight, four
 * hover languages, one focus ring and the entrance. Each assertion pins the
 * *source* of a value (a token derived from `--ft-ink`, never a second
 * palette) so a future edit cannot quietly reintroduce a hardcoded colour.
 */
describe('the refinement layer', () => {
  const FOOTER = '.app-inner .store-footer';

  function firstMatching(pattern: RegExp): Rule | undefined {
    return rulesMatching(pattern)[0];
  }

  it('derives every new tone from the ink token, so both faces get it', () => {
    expect(declIn(FOOTER, '--ft-sheen')).toBe('color-mix(in srgb, var(--ft-ink) 4%, transparent)');
    expect(declIn(FOOTER, '--ft-sheen-strong')).toBe('color-mix(in srgb, var(--ft-ink) 12%, transparent)');
    expect(declIn(FOOTER, '--ft-glow')).toBe('color-mix(in srgb, var(--ft-ink) 7%, transparent)');
    expect(declIn(FOOTER, '--ft-hover-bg')).toBe('color-mix(in srgb, var(--ft-ink) 7%, transparent)');
    expect(declIn(FOOTER, '--ft-hover-rim')).toBe('color-mix(in srgb, var(--ft-ink) 42%, transparent)');
  });

  it('lifts each band with a sheen that dies out before its rule', () => {
    for (const band of BANDS) {
      expect(declIn(band, 'background-image')).toBe(
        'linear-gradient(180deg, var(--ft-sheen), transparent 72%)'
      );
      // The measured flat surface is still the only background colour.
      expect(declIn(band, 'background-color')).toBe('var(--ft-band)');
    }
  });

  it('lights the newsletter band with one inert pseudo-element', () => {
    const glow = firstMatching(/\.store-footer__newsletter::before$/);
    expect(glow).toBeDefined();
    expect(decl(glow, 'background')).toBe(
      'radial-gradient(58% 130% at 50% 0%, var(--ft-glow), transparent 68%)'
    );
    expect(decl(glow, 'pointer-events')).toBe('none');
    // A decoration must not add a box: no height, no padding, no border.
    for (const prop of ['block-size', 'padding', 'border']) {
      expect(decl(glow, prop), prop).toBeUndefined();
    }
    // The content above it keeps its own stacking order.
    expect(declIn('.app-inner .store-footer__newsletter > .container', 'position')).toBe('relative');
  });

  it('gives the subscribe button a sheen, a lift and a press', () => {
    const sheen = firstMatching(/\.store-footer__newsletter-button::after$/);
    expect(decl(sheen, 'transform')).toBe('translateX(-160%) skewX(-18deg)');
    expect(decl(sheen, 'pointer-events')).toBe('none');
    // Mirrored by hand: `translateX` is physical and RTL reads the other way.
    expect(decl(firstMatching(/\[dir=rtl\].*newsletter-button::after$/), 'transform')).toBe(
      'translateX(160%) skewX(18deg)'
    );

    const hover = firstMatching(/\.store-footer__newsletter-button:hover$/);
    expect(decl(hover, 'translate')).toBe('0 -1px');
    expect(decl(hover, 'background-color')).toBe('var(--ft-hover-bg)');
    expect(decl(hover, 'border-color')).toBe('var(--ft-hover-rim)');

    const press = firstMatching(/\.store-footer__newsletter-button:active$/);
    expect(decl(press, 'translate')).toBe('0 1px');
    expect(decl(press, 'scale')).toBe('0.99');
  });

  it('underlines exactly the word, and only its colour animates', () => {
    const row = '.app-inner .store-footer__menu--stacked .s-menu-footer-item';
    // Always underlined, transparent until hover: the line is the text's own,
    // so it is word-wide in both directions without any RTL origin swap, and
    // `text-decoration` never reflows.
    expect(declIn(row, 'text-decoration-line')).toBe('underline');
    expect(declIn(row, 'text-decoration-color')).toBe('transparent');
    expect(declIn(row, 'text-underline-offset')).toBe('4px');
    expect(declIn(`${row}:hover`, 'text-decoration-color')).toBe('currentColor');
    // No pseudo-element underline survives anywhere.
    expect(rulesMatching(/\.s-menu-footer-item[^,{]*::after/)).toEqual([]);
  });

  it('inverts the social ring instead of fading it', () => {
    // The base rule only: a second `:hover` rule lives in the dark-mode
    // `!important` return block and carries just the inverted glyph colour.
    const hover = firstMatching(/^\.app-inner \.store-footer \.s-social-link > a:hover$/);
    expect(decl(hover, 'background-color')).toBe('var(--ft-ink)');
    expect(decl(hover, 'border-color')).toBe('var(--ft-ink)');
    // The glyph takes the band colour, so the disc and the icon swap.
    expect(decl(hover, 'color')).toBe('var(--ft-band)');
    expect(decl(hover, 'scale')).toBe('1.08');
    // The old fade must be gone: an `opacity` hover would fight the fill.
    expect(decl(hover, 'opacity')).toBeUndefined();
  });

  it('fills the contact pills and lifts the payment chips', () => {
    const pill = firstMatching(/\.s-contacts-item:hover$/);
    expect(decl(pill, 'background-color')).toBe('var(--ft-hover-bg)');
    expect(decl(pill, 'border-color')).toBe('var(--ft-hover-rim)');
    expect(decl(pill, 'scale')).toBe('1.02');
    expect(decl(pill, 'opacity')).toBeUndefined();

    const chip = firstMatching(/\.s-payments-list-item:hover$/);
    expect(decl(chip, 'translate')).toBe('0 -2px');
    // No glow: a white shadow on the dark face would read as an error state.
    expect(decl(chip, 'box-shadow')).toBeUndefined();
  });

  it('uses one outline-based focus ring, never a shadow ring', () => {
    const ring = firstMatching(/:focus-visible \{$|:where\(a, button, input, \[tabindex\]\):focus-visible$/);
    expect(ring).toBeDefined();
    expect(decl(ring, 'outline')).toBe('2px solid var(--ft-ink)');
    expect(decl(ring, 'outline-offset')).toBe('2px');
    expect(decl(ring, 'box-shadow')).toBeUndefined();
  });

  it('inverts the text selection so the selected words stay readable', () => {
    const selection = firstMatching(/::selection$/);
    expect(decl(selection, 'background-color')).toBe('var(--ft-ink)');
    expect(decl(selection, 'color')).toBe('var(--ft-band)');
  });

  it('hides the entrance units only between arming and the first sight', () => {
    const hidden = firstMatching(/\[data-ft-armed\]:not\(\[data-ft-in\]\)/);
    expect(hidden).toBeDefined();
    expect(decl(hidden, 'opacity')).toBe('0');
    expect(decl(hidden, 'translate')).toBe('0 var(--ft-rise)');
    // Groups only: every selector of the hidden rule must end in `> *`, so no
    // interactive element ever has its own opacity held by an animation.
    for (const selector of hidden!.selectors) {
      expect(selector.trim().endsWith('> *'), selector).toBe(true);
    }
  });

  it('plays the entrance once and then hands the styles back', () => {
    const playing = firstMatching(/\[data-ft-in\]\s+:is/);
    expect(playing).toBeDefined();
    const value = decl(playing, 'animation') ?? '';
    expect(value).toContain('ft-enter');
    // `backwards` and not `both`: a permanent fill would lock `opacity` on the
    // group and freeze every hover inside it.
    expect(value.trim().endsWith('backwards')).toBe(true);

    let keyframes: { params: string } | undefined;
    root.walkAtRules('keyframes', (at) => {
      if (at.params === 'ft-enter') keyframes = at;
    });
    expect(keyframes).toBeDefined();
  });

  it('stages siblings 70ms apart and never more than three deep', () => {
    expect(declIn(FOOTER, '--ft-enter-step')).toBe('calc(70ms * var(--motion-scale))');
    expect(declIn(FOOTER, '--ft-enter-dur')).toBe('calc(900ms * var(--motion-scale))');
    expect(declIn('.app-inner .store-footer__shell > :nth-child(2)', '--ft-i')).toBe('1');
    expect(declIn('.app-inner .store-footer__shell > :nth-child(3)', '--ft-i')).toBe('2');
  });

  it('addresses its own wrapper, never a `.container` that a child combinator follows', () => {
    // The dev CSS pipeline rewrites `.container > …` (it collides with a
    // generated ad-block class), which silently killed these rules once.
    expect(rulesMatching(/\.container\s*>/)).toEqual([]);
    expect(rulesMatching(/\.store-footer__shell\s*>\s*/).length).toBeGreaterThan(0);
  });

  it('finishes the entrance by hand when the visitor asks for less motion', () => {
    let found: Rule | undefined;
    root.walkAtRules('media', (at) => {
      if (!at.params.includes('prefers-reduced-motion: reduce')) return;
      at.walkRules((rule) => {
        if (!rule.selectors.some((sel) => sel.includes('data-ft-armed'))) return;
        found = rule;
      });
    });
    expect(found).toBeDefined();
    expect(decl(found, 'animation')).toBe('none');
    expect(decl(found, 'opacity')).toBe('1');
    expect(decl(found, 'translate')).toBe('none');
  });
});
