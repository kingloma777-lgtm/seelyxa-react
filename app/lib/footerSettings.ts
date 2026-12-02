/**
 * The footer's settings layer — the `footer_*` equivalent of `headerSettings`.
 *
 * The theme owns the footer's markup through a small fork of the engine
 * component (`app/components/layout/Footer.tsx`, see `FORKS.md`), and reads
 * two keys itself: `footer_layout` and `footer_is_dark`. Everything else in
 * this module is a *component-level* merchant decision, published as `--ft-*`
 * custom properties on `.app-inner` and as `data-footer-*` attributes beside
 * the card flags. The fork keeps the engine's data and structure; the
 * stylesheet owns the palette, and no wrapper or DOM patching is involved.
 *
 * ## Precedence (docs/GLOBAL-SETTINGS.md §5.2)
 *
 * ```
 * 1. merchant deviation   written inline on `.app-inner` by `footerVars`
 * 2. store palette        resolved by the stylesheet from --color-primary,
 *                         --ink-1 / --surface-1 and the token bridge
 * 3. theme default        the var() fallback in 04-components/footer.scss
 * ```
 *
 * A saved value equal to `FOOTER_DEFAULTS` is the inherit marker — the colour
 * picker always needs a hex default, so "the default" cannot mean "empty" here.
 * Because `footer_is_dark` decides a *palette face*, not the visitor's color
 * mode, both faces are resolved from values that are stable in day and night
 * (`--color-text` is a constant #222222 in Salla, `--color-primary` is the
 * merchant's brand colour) and selected by `data-footer-dark`, never by
 * `html.dark`. A merchant who picks a surface colour also gets an ink whose
 * contrast was calculated, unless they chose the ink themselves.
 *
 * ## Trust badges (VAT + SBC)
 *
 * The tax number and the Saudi Business Center certificate are *platform* data
 * (`store.settings.tax.number`, `store.settings.certificate.id`), so this layer
 * adds only what the platform cannot express: one switch per badge to hide it
 * from the footer, and an optional typed value for a store whose platform
 * record is still empty (a preview store, or a merchant mid-onboarding). An
 * empty typed value is the normal state — then the platform record is the
 * single source of truth. A typed value wins only because the merchant asked
 * for it explicitly.
 */
import { isCssColor } from './storeSettings';
import { scalarSetting, numberSetting } from './headerSettings';

/** The values `twilight.json` ships. Equal to one of these = inherit. */
export const FOOTER_DEFAULTS = {
  layout: 'columns',
  dark: true,
  /* The reference footer (theme.selia-tech.com): a #0E0F0F page, #1D1F1F
     bands, pure-white ink. These are the shipped face, so a merchant colour
     that equals one of them means "leave the design alone". */
  surfaceDark: '#0e0f0f',
  surfaceLight: '#ffffff',
  inkDark: '#ffffff',
  inkLight: '#111827',
  gap: 24,
  padY: 64,
  maxWidth: 1440,
  radius: 'inherit',
  quietBadges: true,
  showTax: true,
  taxNumber: '',
  showSbc: true,
  sbcId: '',
  showNewsletter: true,
  newsletterTitle: '',
  newsletterAction: '',
} as const;

export type FooterLayout = 'columns' | 'centered';
export type FooterRadius = 'inherit' | 0 | 8 | 12 | 18;

export interface FooterSettings {
  layout: FooterLayout;
  /** The engine's own switch; also published as `data-footer-dark` for CSS. */
  dark: boolean;
  /** A colour the merchant picked, already scheme-checked. `''` = theme face. */
  surfaceDark: string;
  surfaceLight: string;
  inkDark: string;
  inkLight: string;
  gap: number;
  padY: number;
  maxWidth: number;
  radius: FooterRadius;
  quietBadges: boolean;
  /** Visibility of the VAT badge. The number itself comes from the platform. */
  showTax: boolean;
  /**
   * A number the merchant typed in the theme, used instead of the store's own
   * when set. `''` = read `store.settings.tax.number`.
   */
  taxNumber: string;
  /** Visibility of the Saudi Business Center (SBC) badge. */
  showSbc: boolean;
  /**
   * An SBC certificate id typed in the theme, used instead of the store's own
   * when set. `''` = read `store.settings.certificate.id`.
   */
  sbcId: string;
  /** The newsletter band. It needs an endpoint: see `newsletterAction`. */
  showNewsletter: boolean;
  /** Copy for the newsletter band. `''` = the theme's own sentence. */
  newsletterTitle: string;
  /**
   * The form's endpoint (Mailchimp or any https collector). `''` hides the
   * whole band — a form that posts nowhere is worse than no form.
   */
  newsletterAction: string;
}

const MAX_WIDTHS = ['1080', '1280', '1440'] as const;
const RADII = ['inherit', '0', '8', '12', '18'] as const;
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** Colours reach us as a string, a picker object or a one-row array. */
function colorSetting(value: unknown): string {
  const scalar = scalarSetting(value);
  if (!scalar) return '';
  return isCssColor(scalar) ? scalar.trim() : '';
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  const scalar = scalarSetting(value);
  if (scalar === 'false') return false;
  if (scalar === 'true') return true;
  return Boolean(value);
}

function choice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const scalar = scalarSetting(value) ?? '';
  return (allowed as readonly string[]).includes(scalar) ? (scalar as T) : fallback;
}

/** A free-text field: trimmed, and `''` when the merchant left it empty. */
function textSetting(value: unknown): string {
  return (scalarSetting(value) ?? '').trim();
}

/**
 * A form endpoint ends up in a `<form action>`, so `javascript:` there would be
 * one click from executing. Only a plain https URL is accepted; anything else
 * reads as "no endpoint" and the band stays hidden.
 */
function endpointSetting(value: unknown): string {
  const raw = textSetting(value);
  return /^https:\/\/[^\s]+$/i.test(raw) ? raw : '';
}

export function readFooterSettings(settings: Record<string, unknown> | undefined): FooterSettings {
  const s = settings ?? {};
  const radius = choice(s.footer_radius, RADII, FOOTER_DEFAULTS.radius);
  return {
    layout: choice(s.footer_layout, ['columns', 'centered'] as const, FOOTER_DEFAULTS.layout),
    dark: booleanSetting(s.footer_is_dark, FOOTER_DEFAULTS.dark),
    surfaceDark: colorSetting(s.footer_surface_dark),
    surfaceLight: colorSetting(s.footer_surface_light),
    inkDark: colorSetting(s.footer_text_color_dark),
    inkLight: colorSetting(s.footer_text_color_light),
    /* Floors are part of the composition: below 16px the three columns touch,
       and below 40px the colophon has no breathing room. */
    gap: clamp(numberSetting(s.footer_gap, FOOTER_DEFAULTS.gap), 16, 80),
    padY: clamp(numberSetting(s.footer_padding_y, FOOTER_DEFAULTS.padY), 40, 120),
    maxWidth: Number(choice(s.footer_max_width, MAX_WIDTHS, String(FOOTER_DEFAULTS.maxWidth))),
    radius: radius === 'inherit' ? 'inherit' : (Number(radius) as FooterRadius),
    quietBadges: booleanSetting(s.footer_quiet_badges, FOOTER_DEFAULTS.quietBadges),
    showTax: booleanSetting(s.footer_show_tax, FOOTER_DEFAULTS.showTax),
    taxNumber: textSetting(s.footer_tax_number),
    showSbc: booleanSetting(s.footer_show_sbc, FOOTER_DEFAULTS.showSbc),
    sbcId: textSetting(s.footer_sbc_id),
    showNewsletter: booleanSetting(s.footer_show_newsletter, FOOTER_DEFAULTS.showNewsletter),
    newsletterTitle: textSetting(s.footer_newsletter_title),
    newsletterAction: endpointSetting(s.footer_newsletter_action),
  };
}

type RGB = readonly [number, number, number];

/** The colour inputs can be a hex picker value or a CSS rgb() string. */
function parseColor(color: string): RGB | null {
  const hex = color.trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) {
    return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as unknown as RGB;
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
  if (!rgb) return null;
  const parts = rgb[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3);
  if (parts.length !== 3) return null;
  const values = parts.map((part) => (part.endsWith('%') ? parseFloat(part) * 2.55 : parseFloat(part)));
  return values.every((n) => Number.isFinite(n) && n >= 0 && n <= 255) ? (values as unknown as RGB) : null;
}

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Relative luminance of a supported colour string (sRGB). */
export function surfaceLuminance(color: string): number | null {
  const rgb = parseColor(color);
  if (!rgb) return null;
  return 0.2126 * linear(rgb[0] / 255) + 0.7152 * linear(rgb[1] / 255) + 0.0722 * linear(rgb[2] / 255);
}

/** WCAG contrast ratio, or null when a value cannot be measured. */
export function contrastRatio(a: string, b: string): number | null {
  const la = surfaceLuminance(a);
  const lb = surfaceLuminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Ink for a surface the merchant changed but whose ink they did not set. */
export function inkForSurface(surface: string): string | null {
  const luminance = surfaceLuminance(surface);
  if (luminance === null) return null;
  return luminance < 0.36 ? '#ffffff' : '#111827';
}

/**
 * A colour that fails 4.5:1 on its own surface is not a design decision — it
 * is an unreadable footer. The scheme check already rejects payloads; this is
 * the contrast check, and it only replaces a value the merchant picked when
 * the measurement proves it cannot carry body text.
 */
export function readableInk(surface: string, requested: string): string {
  const ratio = contrastRatio(surface, requested);
  if (ratio !== null && ratio < 4.5) return inkForSurface(surface) ?? requested;
  return requested;
}

/**
 * Only the merchant's deviations. `--ft-*` names are deliberately different
 * from the CSS-owned `--ft-surface` / `--ft-ink` roles, so an ancestor write can
 * never shadow a declaration made on `.store-footer` itself.
 */
export function footerVars(f: FooterSettings): Record<string, string> {
  const vars: Record<string, string> = {};
  const d = FOOTER_DEFAULTS;

  if (f.surfaceDark && f.surfaceDark !== d.surfaceDark) vars['--ft-surface-dark-user'] = f.surfaceDark;
  if (f.surfaceLight && f.surfaceLight !== d.surfaceLight) vars['--ft-surface-light-user'] = f.surfaceLight;

  /* An explicit ink wins only when it can be read on its surface. Otherwise a
     changed surface gets an ink with a calculated contrast, and an untouched
     surface leaves the stylesheet's designed ink in place. */
  const darkSurface = f.surfaceDark || d.surfaceDark;
  const lightSurface = f.surfaceLight || d.surfaceLight;
  if (f.inkDark && f.inkDark !== d.inkDark) {
    vars['--ft-ink-dark-user'] = readableInk(darkSurface, f.inkDark);
  } else if (f.surfaceDark && f.surfaceDark !== d.surfaceDark) {
    const ink = inkForSurface(f.surfaceDark);
    if (ink) vars['--ft-ink-dark-user'] = ink;
  }
  if (f.inkLight && f.inkLight !== d.inkLight) {
    vars['--ft-ink-light-user'] = readableInk(lightSurface, f.inkLight);
  } else if (f.surfaceLight && f.surfaceLight !== d.surfaceLight) {
    const ink = inkForSurface(f.surfaceLight);
    if (ink) vars['--ft-ink-light-user'] = ink;
  }

  if (f.gap !== d.gap) vars['--ft-gap'] = `${f.gap}px`;
  if (f.padY !== d.padY) vars['--ft-pad-y'] = `${f.padY}px`;
  if (f.maxWidth !== d.maxWidth) vars['--ft-max'] = `${f.maxWidth}px`;
  if (f.radius !== 'inherit') vars['--ft-radius'] = `${f.radius}px`;
  return vars;
}

/** Switches the stylesheet cannot infer from a colour. Spread on `.app-inner`. */
export function footerFlags(f: FooterSettings): Record<`data-${string}`, string> {
  const flags: Record<`data-${string}`, string> = {
    'data-footer-dark': f.dark ? '1' : '0',
    'data-footer-layout': f.layout,
  };
  if (!f.quietBadges) flags['data-footer-badges'] = '0';
  return flags;
}
