// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  FOOTER_DEFAULTS,
  contrastRatio,
  footerFlags,
  footerVars,
  inkForSurface,
  readFooterSettings,
  surfaceLuminance,
} from '../../app/lib/footerSettings';

const defaults = () => readFooterSettings(undefined);

describe('footer settings reader', () => {
  it('starts on the shipped design defaults', () => {
    const f = defaults();
    expect(f).toMatchObject({
      layout: 'columns',
      dark: true,
      gap: 24,
      padY: 64,
      maxWidth: 1440,
      radius: 'inherit',
      quietBadges: true,
      showTax: true,
      taxNumber: '',
      showSbc: true,
      sbcId: '',
    });
    expect(footerVars(f)).toEqual({});
  });

  it('accepts the picker shapes Salla actually sends', () => {
    const f = readFooterSettings({
      footer_layout: [{ label: 'Centered', value: 'centered' }],
      footer_is_dark: 'false',
      footer_max_width: [{ value: '1440' }],
      footer_radius: [{ value: '12' }],
      footer_gap: '56',
      footer_quiet_badges: 'false',
    });
    expect(f.layout).toBe('centered');
    expect(f.dark).toBe(false);
    expect(f.maxWidth).toBe(1440);
    expect(f.radius).toBe(12);
    expect(f.gap).toBe(56);
    expect(f.quietBadges).toBe(false);
  });

  it('clamps numbers and drops values outside the declared choices', () => {
    const f = readFooterSettings({
      footer_gap: 1000,
      footer_padding_y: -4,
      footer_max_width: '999',
      footer_radius: '999',
      footer_layout: 'sideways',
    });
    expect(f.gap).toBe(80);
    expect(f.padY).toBe(40);
    expect(f.maxWidth).toBe(FOOTER_DEFAULTS.maxWidth);
    expect(f.radius).toBe('inherit');
    expect(f.layout).toBe(FOOTER_DEFAULTS.layout);
  });

  it('never lets a settings payload put a scheme into a colour property', () => {
    const f = readFooterSettings({
      footer_surface_dark: 'javascript:alert(1)',
      footer_surface_light: 'url(https://example.test/x.png)',
      footer_text_color_dark: 'expression(alert(1))',
      footer_text_color_light: '#ffffff',
    });
    expect(f.surfaceDark).toBe('');
    expect(f.surfaceLight).toBe('');
    expect(f.inkDark).toBe('');
    expect(f.inkLight).toBe('#ffffff');
    /* Scheme-safe is not the same as readable: white on the near-white light
       surface is replaced by the calculated dark ink at publish time. */
    expect(footerVars(f)['--ft-ink-light-user']).toBe('#111827');
  });

  it('returns to inheritance when a saved value equals the design default', () => {
    const f = readFooterSettings({
      footer_surface_dark: FOOTER_DEFAULTS.surfaceDark,
      footer_gap: FOOTER_DEFAULTS.gap,
      footer_padding_y: FOOTER_DEFAULTS.padY,
      footer_max_width: '1440',
      footer_radius: 'inherit',
    });
    expect(footerVars(f)).toEqual({});
  });
});

describe('the published custom properties', () => {
  it('writes only merchant deviations', () => {
    const f = readFooterSettings({
      footer_surface_dark: '#101820',
      footer_gap: 56,
      footer_padding_y: 80,
      footer_max_width: '1080',
      footer_radius: '8',
      footer_quiet_badges: false,
      footer_is_dark: false,
    });
    expect(footerVars(f)).toEqual({
      '--ft-surface-dark-user': '#101820',
      '--ft-ink-dark-user': '#ffffff',
      '--ft-gap': '56px',
      '--ft-pad-y': '80px',
      '--ft-max': '1080px',
      '--ft-radius': '8px',
    });
    expect(footerFlags(f)).toEqual({
      'data-footer-dark': '0',
      'data-footer-layout': 'columns',
      'data-footer-badges': '0',
    });
  });

  it('does not add a flag when the badges stay quiet', () => {
    expect(footerFlags(defaults())).toEqual({
      'data-footer-dark': '1',
      'data-footer-layout': 'columns',
    });
  });

  it('publishes the engine-owned layout switch as a CSS flag too', () => {
    const f = readFooterSettings({ footer_layout: 'centered' });
    expect(footerFlags(f)['data-footer-layout']).toBe('centered');
  });
});

describe('the trust badge switches', () => {
  it('keeps both badges on and empty by default, so the platform record wins', () => {
    const f = defaults();
    expect(f.showTax).toBe(true);
    expect(f.taxNumber).toBe('');
    expect(f.showSbc).toBe(true);
    expect(f.sbcId).toBe('');
  });

  it('reads the switches from the picker shapes Salla sends', () => {
    const f = readFooterSettings({
      footer_show_tax: 'false',
      footer_show_sbc: false,
    });
    expect(f.showTax).toBe(false);
    expect(f.showSbc).toBe(false);
  });

  it('trims a typed number and a typed certificate id', () => {
    const f = readFooterSettings({
      footer_tax_number: '  310123456700003 ',
      footer_sbc_id: ' 1010123456 ',
    });
    expect(f.taxNumber).toBe('310123456700003');
    expect(f.sbcId).toBe('1010123456');
  });

  it('accepts the one-row array shape but never prints an object', () => {
    const f = readFooterSettings({
      footer_tax_number: { value: 310123456700003 },
      footer_sbc_id: ['1010123456'],
    });
    expect(f.taxNumber).toBe('');
    expect(f.sbcId).toBe('1010123456');
  });
});

describe('the newsletter controls', () => {
  it('ships the band switched on but without a collector, so it stays hidden', () => {
    const f = defaults();
    expect(f.showNewsletter).toBe(true);
    expect(f.newsletterTitle).toBe('');
    expect(f.newsletterAction).toBe('');
  });

  it('reads the switch from the shapes Salla sends', () => {
    expect(readFooterSettings({ footer_show_newsletter: 'false' }).showNewsletter).toBe(false);
    expect(readFooterSettings({ footer_show_newsletter: true }).showNewsletter).toBe(true);
  });

  it('trims a custom heading', () => {
    const f = readFooterSettings({ footer_newsletter_title: '  اشترك معنا  ' });
    expect(f.newsletterTitle).toBe('اشترك معنا');
  });

  it('accepts only an https collector, because the value lands in a form action', () => {
    const action = (value: unknown) =>
      readFooterSettings({ footer_newsletter_action: value }).newsletterAction;

    expect(action('https://store.us1.list-manage.com/subscribe/post?u=1&id=2')).toBe(
      'https://store.us1.list-manage.com/subscribe/post?u=1&id=2'
    );
    expect(action('  https://example.test/subscribe  ')).toBe('https://example.test/subscribe');
    // Anything that is not an absolute https URL is dropped rather than
    // sanitised: a wrong value must not become a live form target.
    expect(action('javascript:alert(1)')).toBe('');
    expect(action('http://example.test/subscribe')).toBe('');
    expect(action('//example.test/subscribe')).toBe('');
    expect(action('/subscribe')).toBe('');
    expect(action('https://exa mple.test/subscribe')).toBe('');
    // The picker shapes are unwrapped, then judged by the same rule.
    expect(action({ value: 'https://example.test/subscribe' })).toBe('https://example.test/subscribe');
    expect(action({ value: 'ftp://example.test/subscribe' })).toBe('');
    expect(action(['https://example.test/subscribe'])).toBe('https://example.test/subscribe');
  });
});

describe('ink chosen for a changed surface', () => {
  it('measures luminance from a hex surface, not from the visitor mode', () => {
    expect(surfaceLuminance('#000000')).toBe(0);
    expect(surfaceLuminance('#ffffff')).toBe(1);
    expect(surfaceLuminance('#222222')).toBeLessThan(0.1);
    expect(surfaceLuminance('red')).toBeNull();
  });

  it('picks light ink on a dark surface and dark ink on a light one', () => {
    expect(inkForSurface('#101820')).toBe('#ffffff');
    expect(inkForSurface('#fff8ee')).toBe('#111827');
    expect(inkForSurface('not-a-colour')).toBeNull();
  });

  it('lets a readable merchant ink win over the calculated one', () => {
    const f = readFooterSettings({
      footer_surface_dark: '#101820',
      footer_text_color_dark: '#ffcc00',
    });
    expect(footerVars(f)['--ft-ink-dark-user']).toBe('#ffcc00');
  });

  it('replaces an ink that fails 4.5:1 on its own surface', () => {
    const f = readFooterSettings({
      footer_surface_light: '#f5f3ee',
      footer_text_color_light: '#228e1a',
    });
    expect(contrastRatio('#f5f3ee', '#228e1a')).toBeLessThan(4.5);
    expect(footerVars(f)['--ft-ink-light-user']).toBe('#111827');
  });

  it('measures rgb() pickers as well as hex', () => {
    expect(surfaceLuminance('rgb(255, 255, 255)')).toBe(1);
    expect(contrastRatio('#222222', 'rgb(246, 243, 236)')).toBeGreaterThan(4.5);
  });
});
