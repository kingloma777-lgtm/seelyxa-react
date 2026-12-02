import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { Footer } from '../../../app/components/layout/Footer';

type Store = Record<string, unknown>;

let store: Store = {};
let themeSettings: Record<string, unknown> = {};

vi.mock('@salla.sa/twilight-theme-engine/providers', () => ({
  useTwilight: () => ({ store, theme: { settings: themeSettings } }),
}));

vi.mock('@salla.sa/twilight-theme-engine/i18n', () => ({
  useTranslation: () => ({
    locale: 'ar',
    direction: 'rtl',
    isRTL: true,
    isLTR: false,
    languageName: 'العربية',
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

vi.mock('@salla.sa/twilight-theme-engine/hooks', () => ({
  HookSlot: ({ fallback }: { fallback?: React.ReactNode }) => <>{fallback ?? null}</>,
  useIsClient: () => true,
}));

vi.mock('@salla.sa/twilight-theme-engine/common', () => ({
  Link: ({ to, children, className }: { to: string; children?: React.ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
  Image: ({ src, alt }: { src?: string; alt?: string }) => <img src={src} alt={alt} />,
}));

vi.mock('@salla.sa/twilight-theme-engine/modal', () => ({
  ImageModal: () => null,
}));

vi.mock('@salla.sa/twilight-theme-engine/layout', () => ({
  MadeWithSalla: () => null,
}));

vi.mock('@salla.sa/twilight-theme-engine/api/menu', () => ({
  menu: { footer: async () => [] },
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: [], isSuccess: true }),
}));

vi.mock('@salla.sa/twilight-components-react/apps-icons', () => ({
  SallaAppsIcons: () => null,
}));
vi.mock('@salla.sa/twilight-components-react/contacts', () => ({
  SallaContacts: () => null,
}));
vi.mock('@salla.sa/twilight-components-react/social', () => ({
  SallaSocial: () => <div data-testid="social" />,
}));
vi.mock('@salla.sa/twilight-components-react/menu', () => ({
  SallaMenu: () => <div data-testid="footer-menu" />,
}));
vi.mock('@salla.sa/twilight-components-react/trust-badges', () => ({
  SallaTrustBadges: () => null,
}));
vi.mock('@salla.sa/twilight-components-react/payments', () => ({
  SallaPayments: () => null,
}));

const storeWithBadges = () => ({
  name: 'Acme',
  settings: {
    tax: { number: '310000000000003' },
    certificate: { id: '1010123456' },
  },
});

const tax = (container: HTMLElement) => container.querySelector('.store-footer__tax');
const sbc = (container: HTMLElement) => container.querySelector('.store-footer__sbc');

beforeEach(() => {
  store = storeWithBadges();
  themeSettings = {};
});

describe('Footer trust badges', () => {
  it('renders both badges from the platform record when the settings are untouched', () => {
    const { container } = render(<Footer />);

    expect(tax(container)?.textContent).toContain('310000000000003');
    expect(sbc(container)?.getAttribute('href')).toBe(
      'https://eauthenticate.saudibusiness.gov.sa/certificate-details/1010123456'
    );
  });

  it('lets a typed number and certificate id stand in for a store with no record', () => {
    store = { name: 'Acme', settings: {} };
    themeSettings = { footer_tax_number: '399999999999993', footer_sbc_id: '2020202020' };

    const { container } = render(<Footer />);

    expect(tax(container)?.textContent).toContain('399999999999993');
    expect(sbc(container)?.getAttribute('href')).toContain('2020202020');
  });

  it('lets a typed value win over the platform record', () => {
    themeSettings = { footer_tax_number: '399999999999993' };

    const { container } = render(<Footer />);

    expect(tax(container)?.textContent).toContain('399999999999993');
    expect(tax(container)?.textContent).not.toContain('310000000000003');
  });

  it('hides each badge from its own switch and leaves the other one alone', () => {
    themeSettings = { footer_show_tax: false };

    const { container } = render(<Footer />);

    expect(tax(container)).toBeNull();
    expect(sbc(container)).not.toBeNull();
  });

  it('hides both badges when both switches are off', () => {
    themeSettings = { footer_show_tax: false, footer_show_sbc: false };

    const { container } = render(<Footer />);

    expect(tax(container)).toBeNull();
    expect(sbc(container)).toBeNull();
  });

  it('renders nothing when the store has neither a record nor a typed value', () => {
    store = { name: 'Acme', settings: {} };

    const { container } = render(<Footer />);

    expect(tax(container)).toBeNull();
    expect(sbc(container)).toBeNull();
  });

  it('shows the VAT mark beside the number even before a certificate image exists', () => {
    store = { name: 'Acme', settings: { tax: { number: '310000000000003' } } };

    const { container } = render(<Footer />);

    expect(container.querySelector('.store-footer__tax img')).not.toBeNull();
    // No certificate, so nothing to open: no button, no modal trigger.
    expect(container.querySelector('[data-testid="store-footer-tax-certificate"]')).toBeNull();
  });

  it('turns the VAT mark into a certificate button once the store uploads one', () => {
    store = {
      name: 'Acme',
      settings: { tax: { number: '310000000000003', certificate: 'https://cdn.test/tax.png' } },
    };

    const { container } = render(<Footer />);

    expect(container.querySelector('[data-testid="store-footer-tax-certificate"]')).not.toBeNull();
  });
});

const newsletter = (container: HTMLElement) => container.querySelector('.store-footer__newsletter');
const ENDPOINT = 'https://acme.us1.list-manage.com/subscribe/post?u=1&id=2';

describe('Footer newsletter band', () => {
  it('stays out of the page until the merchant points it at a collector', () => {
    // Salla has no storefront subscription endpoint, so the switch alone is not
    // enough: an empty action would post the form to the footer's own URL.
    const { container } = render(<Footer />);

    expect(newsletter(container)).toBeNull();
  });

  it('renders one sentence and one field once an endpoint is set', () => {
    themeSettings = { footer_newsletter_action: ENDPOINT };

    const { container } = render(<Footer />);

    const band = newsletter(container);
    expect(band).not.toBeNull();

    const heading = band?.querySelector('h2');
    expect(heading?.textContent).toBe('اشترك في النشرة البريدية الآن واحصل على خصومات رائعة');
    // The heading labels the band: the section must point at it.
    expect(band?.getAttribute('aria-labelledby')).toBe(heading?.id);

    const form = band?.querySelector('form');
    expect(form?.getAttribute('action')).toBe(ENDPOINT);
    expect(form?.getAttribute('method')).toBe('post');

    const input = form?.querySelector('input');
    expect(input?.getAttribute('type')).toBe('email');
    expect(input?.getAttribute('name')).toBe('EMAIL');
    expect(input?.hasAttribute('required')).toBe(true);

    expect(form?.querySelector('button[type="submit"]')?.textContent).toBe('اشترك الآن');
  });

  it('takes a merchant heading over the shipped one', () => {
    themeSettings = { footer_newsletter_action: ENDPOINT, footer_newsletter_title: 'وصلنا جديدنا' };

    const { container } = render(<Footer />);

    expect(newsletter(container)?.querySelector('h2')?.textContent).toBe('وصلنا جديدنا');
  });

  it('disappears when the switch is off, even with an endpoint set', () => {
    themeSettings = { footer_newsletter_action: ENDPOINT, footer_show_newsletter: false };

    const { container } = render(<Footer />);

    expect(newsletter(container)).toBeNull();
  });

  it('refuses a non-https endpoint instead of posting to it', () => {
    themeSettings = { footer_newsletter_action: 'javascript:alert(1)' };

    const { container } = render(<Footer />);

    expect(newsletter(container)).toBeNull();
  });

  it('opens the footer, above the columns and the legal bar', () => {
    themeSettings = { footer_newsletter_action: ENDPOINT };

    const { container } = render(<Footer />);

    const root = container.querySelector('.store-footer') as HTMLElement;
    // The legal bar also carries the engine's `container` helper and a few
    // utilities, so compare on the leading block name only.
    const order = Array.from(root.children).map((child) => child.className.split(' ')[0]);
    expect(order[0]).toBe('store-footer__newsletter');
    expect(order).toContain('store-footer__inner');
    expect(order).toContain('store-footer__bottom');
    expect(order.indexOf('store-footer__newsletter')).toBeLessThan(order.indexOf('store-footer__inner'));
    expect(order.indexOf('store-footer__inner')).toBeLessThan(order.indexOf('store-footer__bottom'));
  });
});

describe('Footer composition', () => {
  it('renders the three columns as siblings, then the utility strip', () => {
    store = { ...storeWithBadges(), contacts: { phone: '0500000000' }, apps: {} };

    const { container } = render(<Footer />);

    const grid = container.querySelector('.store-footer__inner > .container');
    expect(grid?.querySelector(':scope > .store-footer__brand')).not.toBeNull();
    expect(grid?.querySelector(':scope > .store-footer__apps')).not.toBeNull();

    const strip = container.querySelector('.store-footer__connect');
    expect(strip).not.toBeNull();
    expect(strip?.querySelector('.store-footer__contact-list')).not.toBeNull();
    expect(strip?.querySelector('[data-testid="social"]')).not.toBeNull();
    // The strip sits outside the columns, not inside one of them.
    expect(grid?.querySelector('.store-footer__connect')).toBeNull();
  });

  it('moves the SBC badge into the apps column and leaves the brand to the store', () => {
    const { container } = render(<Footer />);

    expect(container.querySelector('.store-footer__apps .store-footer__sbc')).not.toBeNull();
    expect(container.querySelector('.store-footer__brand .store-footer__sbc')).toBeNull();
    // The tax number stays with the brand.
    expect(container.querySelector('.store-footer__brand .store-footer__tax')).not.toBeNull();
  });

  it('keeps the sheet free of the bands that only belong to the page footer', () => {
    themeSettings = { footer_newsletter_action: ENDPOINT };

    const { container } = render(<Footer inSheet />);

    expect(container.querySelector('.store-footer--sheet')).not.toBeNull();
    expect(newsletter(container)).toBeNull();
    expect(container.querySelector('.store-footer__connect')).toBeNull();
  });
});
