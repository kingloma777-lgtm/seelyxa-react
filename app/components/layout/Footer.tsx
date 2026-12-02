import { Suspense, useEffect, useRef, useState } from 'react';
import { SallaAppsIcons } from '@salla.sa/twilight-components-react/apps-icons';
import { SallaContacts } from '@salla.sa/twilight-components-react/contacts';
import { SallaSocial } from '@salla.sa/twilight-components-react/social';
import { SallaMenu } from '@salla.sa/twilight-components-react/menu';
import { SallaTrustBadges } from '@salla.sa/twilight-components-react/trust-badges';
import { SallaPayments } from '@salla.sa/twilight-components-react/payments';
import { useQuery } from '@tanstack/react-query';
import { useTwilight } from '@salla.sa/twilight-theme-engine/providers';
import { useTranslation } from '@salla.sa/twilight-theme-engine/i18n';
import { HookSlot, useIsClient } from '@salla.sa/twilight-theme-engine/hooks';
import { Link, Image } from '@salla.sa/twilight-theme-engine/common';
import { ImageModal } from '@salla.sa/twilight-theme-engine/modal';
import { MadeWithSalla } from '@salla.sa/twilight-theme-engine/layout';
import { menu } from '@salla.sa/twilight-theme-engine/api/menu';
import { readFooterSettings, type FooterSettings } from '../../lib/footerSettings';
import { initFooterReveal } from '../../lib/footerReveal';
import { readGlobalSettings } from '../../lib/storeSettings';

/** The four badge decisions the footer takes from `footer_*` settings. */
type FooterBadges = Pick<FooterSettings, 'showTax' | 'taxNumber' | 'showSbc' | 'sbcId'>;

/** Salla's value-added-tax badge icon (70×70, CDN-resized) — a platform
 *  asset shared by every store, not specific to any one theme. */
const TAX_ICON_URL =
  'https://cdn.salla.network/cdn-cgi/image/fit=scale-down,width=70,height=70,onerror=redirect,format=auto/images/tax.png?v=2.0.5';

/**
 * The store's value-added-tax registration: the tax number, plus the certificate as
 * the tax icon that opens the certificate image full size in a modal. Nothing shows
 * when the badge is switched off or the store has no tax number.
 */
function FooterTax({ show, number: typed }: { show: boolean; number: string }) {
  const { store } = useTwilight();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  /* The platform record is the default. A typed number only exists because the
     merchant asked for one (a store whose record is still empty). */
  const number = typed || store.settings?.tax?.number;
  const certificate = store.settings?.tax?.certificate;
  if (!show || !number) return null;

  const mark = (
    <img
      src={TAX_ICON_URL}
      alt=""
      aria-hidden="true"
      width={200}
      height={255}
      loading="lazy"
      decoding="async"
    />
  );

  return (
    <div data-testid="store-footer-tax" className="store-footer__tax">
      {/* The icon is the registration mark, so it belongs beside the number even
          when the store has not uploaded the certificate image itself; only the
          certificate turns it into a button that opens the document. */}
      {certificate ? (
        <>
          <button
            type="button"
            data-testid="store-footer-tax-certificate"
            className="store-footer__tax-cert"
            aria-label={t('common.elements.tax_certificate', 'Tax Certificate')}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            {mark}
          </button>
          {/* Its own boundary: the modal's code loads lazily, and the footer must not wait for it
              to hydrate (see `ThemeLayout`). */}
          <Suspense fallback={null}>
            <ImageModal
              isOpen={open}
              onClose={() => setOpen(false)}
              src={certificate}
              alt={t('common.elements.tax_certificate', 'Tax Certificate')}
              title={t('common.elements.tax_certificate', 'Tax Certificate')}
            />
          </Suspense>
        </>
      ) : (
        <span className="store-footer__tax-cert">{mark}</span>
      )}
      <div>
        <p>{t('common.elements.tax_number', 'Tax Number')}</p>
        <b>{number}</b>
      </div>
    </div>
  );
}

/** Saudi Business Center (SBC) logo, CDN-versioned like the tax icon -- also a
 * platform asset, not theme-specific. */
const SBC_ICON_URL = 'https://cdn.salla.network/images/sbc.png?v=2.0.5';

/**
 * The store's Saudi Business Center certificate: a "Trusted by Business Platform" stamp that
 * opens the certificate's page on the SBC site so visitors can verify the merchant. Nothing
 * shows when the badge is switched off or the store has no certificate.
 */
function FooterSbc({ show, id: typed }: { show: boolean; id: string }) {
  const { store } = useTwilight();
  const { t } = useTranslation();
  /* Same rule as the tax number: the platform record is the default, a typed
     certificate id is the merchant's deliberate override. */
  const id = typed || store.settings?.certificate?.id;
  if (!show || !id) return null;

  return (
    <a
      href={`https://eauthenticate.saudibusiness.gov.sa/certificate-details/${encodeURIComponent(id)}`}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="store-footer-sbc"
      className="store-footer__sbc"
    >
      <img src={SBC_ICON_URL} alt={`SBC ${id}`} width={192} height={146} loading="lazy" decoding="async" />
      {/* One caption, as in the reference: the two platform phrases read as a
          single sentence («موثق لدى منصة الأعمال»). */}
      <span>
        {t('blocks.footer.sbc_trusted_by', 'Trusted by')} {t('blocks.footer.sbc_platform', 'Business Platform')}
      </span>
    </a>
  );
}

/** Trust badges, the tax registration and the SBC badge, side by side (wrapping on narrow columns). */
function FooterTrust({
  dark,
  badges,
  withSbc = true,
}: {
  dark: boolean;
  badges: FooterBadges;
  /** The columns layout moves the SBC badge under the app buttons; the
   *  centered layout keeps the three trust pieces together. */
  withSbc?: boolean;
}) {
  return (
    <div data-testid="store-footer-trust" className="store-footer__trust">
      <FooterTax show={badges.showTax} number={badges.taxNumber} />
      {withSbc && <FooterSbc show={badges.showSbc} id={badges.sbcId} />}
      <SallaTrustBadges {...(dark ? { dark: true } : {})} />
    </div>
  );
}

/**
 * The newsletter band that opens the columns footer: one sentence and one
 * field. Salla has no storefront newsletter endpoint, so the merchant supplies
 * the collector's URL (Mailchimp or similar) in the footer settings; without
 * it `Footer` never renders this band.
 */
function FooterNewsletter({ action, title }: { action: string; title: string }) {
  const { locale } = useTranslation();
  const isArabic = locale.startsWith('ar');
  const heading =
    title || (isArabic ? 'اشترك في النشرة البريدية الآن واحصل على خصومات رائعة' : 'Join our newsletter and get great discounts');
  const emailLabel = isArabic ? 'البريد الإلكتروني' : 'Email address';

  return (
    <section className="store-footer__newsletter" aria-labelledby="store-footer-newsletter-title">
      <div className="container store-footer__shell">
        <h2 id="store-footer-newsletter-title" className="store-footer__newsletter-title">
          {heading}
        </h2>
        <form
          className="store-footer__newsletter-form"
          action={action}
          method="post"
          target="_blank"
          rel="noopener noreferrer"
        >
          <label className="sr-only" htmlFor="store-footer-newsletter-email">
            {emailLabel}
          </label>
          <input
            id="store-footer-newsletter-email"
            className="store-footer__newsletter-input"
            type="email"
            name="EMAIL"
            autoComplete="email"
            placeholder={emailLabel}
            required
          />
          <button type="submit" className="store-footer__newsletter-button">
            {isArabic ? 'اشترك الآن' : 'Subscribe'}
          </button>
        </form>
      </div>
    </section>
  );
}

/**
 * The apps column. It also carries the SBC badge: both are platform marks, and
 * the columns layout keeps the brand column for the store's own identity.
 * Nothing renders when the store has neither apps nor a certificate.
 */
function FooterAppsColumn({ badges }: { badges: FooterBadges }) {
  const { store } = useTwilight();
  const { t } = useTranslation();
  // The web component fills its light DOM before React hydrates the footer.
  const isClient = useIsClient();
  const hasApps = Boolean(store.apps?.appstore || store.apps?.googleplay);
  const hasSbc = badges.showSbc && Boolean(badges.sbcId || store.settings?.certificate?.id);
  if (!hasApps && !hasSbc) return null;

  return (
    <div data-testid="store-footer-apps" className="store-footer__apps">
      {hasApps && isClient && (
        <SallaAppsIcons
          apps={store.apps}
          appsTitle={t('blocks.footer.download_apps', 'Get our apps')}
        />
      )}
      {hasSbc && <FooterSbc show id={badges.sbcId} />}
    </div>
  );
}

/**
 * The strip under the columns: the store's channels as one wrapping row of
 * pills, then the social icons. It replaced the "Contact us" column, so the
 * footer reads as three clean columns over one full-width utility strip.
 */
function FooterConnect({ dark }: { dark: boolean }) {
  return (
    <div className="store-footer__connect">
      <div className="container store-footer__shell">
        <FooterContactsColumn dark={dark} withHeading={false} />
        <SallaSocial className="store-footer__social" />
      </div>
    </div>
  );
}

/**
 * The footer's own menu of ("important") links -- skipped entirely when
 * `inSheet`, for a theme that opens it from somewhere else of its own (a
 * mobile account sheet, a dedicated links screen, …) instead; showing it
 * again down here would just be a redundant second copy. `heading` wraps it
 * in the grid layout's own `.store-footer__links` column; the centered
 * layout's inline row has none. Nothing shows once the footer menu comes back
 * empty.
 */
function FooterLinksMenu({
  inSheet,
  className,
  heading,
  dark,
}: {
  inSheet: boolean;
  className: string;
  heading?: string;
  dark: boolean;
}) {
  const { locale } = useTranslation();
  // Loaded and empty: no column, so no heading over nothing. Shown while loading.
  const { data: items, isSuccess } = useQuery({
    queryKey: ['menus', 'footer', locale],
    queryFn: () => menu.footer(),
    staleTime: 5 * 60 * 1000,
    enabled: !inSheet,
  });
  if (inSheet || (isSuccess && !items?.length)) return null;

  const links = <SallaMenu source="footer" className={className} suppressHydrationWarning />;
  if (!heading) return links;

  return (
    <div className="store-footer__links">
      <h3>{heading}</h3>
      {links}
    </div>
  );
}

/** App-store / Google-Play buttons. Nothing shows -- not even the wrapping
 *  div -- when the store has neither link set. */
function FooterApps({ className }: { className: string }) {
  const { store } = useTwilight();
  const { t } = useTranslation();
  // The web component fills its light DOM before React hydrates the footer, a hydration error.
  const isClient = useIsClient();
  if (!store.apps?.appstore && !store.apps?.googleplay) return null;

  return (
    <div data-testid="store-footer-apps" className={`store-footer__apps ${className}`}>
      {isClient && (
        <SallaAppsIcons
          apps={store.apps}
          appsTitle={t('blocks.footer.download_apps', 'Get our apps')}
        />
      )}
    </div>
  );
}

/** The logo link, same shape in both layouts -- only its own spacing differs. */
function FooterLogo({ className }: { className: string }) {
  const { store } = useTwilight();
  return (
    <Link
      to="/"
      className={`store-footer__logo ${className}`}
    >
      <Image
        src={store.logo}
        alt={store.name || 'Store'}
        width={150}
        height={64}
        objectFit="contain"
        className="h-16 w-auto max-w-full"
      />
    </Link>
  );
}

/** Merchant-authored description HTML -- mirrors the Twig theme's
 *  `store.description|raw`. Renders nothing when the store has none set. */
function FooterDescription({ className }: { className: string }) {
  const { store } = useTwilight();
  if (!store.description) return null;
  return (
    <div
      className={`store-footer__desc ${className}`}
      dangerouslySetInnerHTML={{ __html: store.description }}
    />
  );
}

/** The store's phone and email as one "Contact us: …" row under the description
 *  (`<salla-contacts>`'s compact `isHeader` layout, which shows only those two).
 *  Renders nothing when the store has neither. */
function FooterContacts({ className }: { className: string }) {
  const { store } = useTwilight();
  const { t } = useTranslation();
  // The web component fills its light DOM once the SDK is ready, which can come before
  // React hydrates the footer's Suspense boundary: a hydration error (React #418).
  const isClient = useIsClient();
  if (!store.contacts?.phone && !store.contacts?.email) return null;
  return (
    <div className={`store-footer__contacts ${className}`}>
      {isClient && (
        <SallaContacts
          contacts={store.contacts}
          contactsTitle={t('blocks.footer.social', 'Contact us')}
          isHeader
        />
      )}
    </div>
  );
}

/** The store's contacts (WhatsApp, mobile, phone, email, Telegram) as one
 *  wrapping row of pills. In the page footer they sit in the utility strip
 *  under the columns, without a heading; the mobile sheet lists them itself.
 *  Renders nothing when the store has none. */
function FooterContactsColumn({ dark, withHeading = true }: { dark: boolean; withHeading?: boolean }) {
  const { store } = useTwilight();
  const { t } = useTranslation();
  // See FooterContacts: the web component would fill its light DOM before hydration.
  const isClient = useIsClient();
  const contacts = store.contacts;
  const hasAny = Object.values(contacts ?? {}).some(Boolean);
  if (!hasAny) return null;

  return (
    <div className="store-footer__contact-list">
      {withHeading && (
        <h3>{t('blocks.footer.social', 'Contact us')}</h3>
      )}
      {isClient && <SallaContacts contacts={contacts} hideTitle />}
    </div>
  );
}

/** Centered layout: logo, description, contacts, social, footer menu, trust
 *  badges and app buttons stacked as one centered column. */
function FooterCenteredBody({
  inSheet,
  isDark,
  badges,
}: {
  inSheet: boolean;
  isDark: boolean;
  badges: FooterBadges;
}) {
  return (
    <div className="container store-footer__shell mx-auto flex max-w-2xl flex-col items-center gap-6 text-center">
      <FooterLogo className="" />
      <FooterDescription className="" />
      <FooterContacts className="" />
      <SallaSocial />

      <FooterLinksMenu
        inSheet={inSheet}
        className="store-footer__menu store-footer__menu--inline"
        dark={isDark}
      />

      <FooterTrust dark={isDark} badges={badges} />

      <FooterApps className="flex flex-col items-center gap-3" />
    </div>
  );
}

/** Columns layout: the footer menu, the brand (logo / description / trust
 *  badges) and the apps column share one row, then a full-width strip carries
 *  the store's channels and social icons. The newsletter band sits above the
 *  whole thing when the merchant configured one. */
function FooterColumnsBody({
  inSheet,
  isDark,
  badges,
}: {
  inSheet: boolean;
  isDark: boolean;
  badges: FooterBadges;
}) {
  const { t } = useTranslation();

  return (
    <>
      <div className="store-footer__inner" aria-label="footer">
        <div className="container store-footer__shell">
          <FooterLinksMenu
            inSheet={inSheet}
            className="store-footer__menu store-footer__menu--stacked"
            heading={t('blocks.footer.important_links', 'Important links')}
            dark={isDark}
          />

          <div className="store-footer__brand">
            <FooterLogo className="" />
            <FooterDescription className="" />
            {/* The sheet has no utility strip, so it keeps the social row
                inside the brand card instead. */}
            {inSheet && <SallaSocial className="block mb-6" />}
            <FooterTrust dark={isDark} badges={badges} withSbc={false} />
          </div>

          <FooterAppsColumn badges={badges} />
        </div>
      </div>

      {!inSheet && <FooterConnect dark={isDark} />}
    </>
  );
}

export interface FooterProps {
  /**
   * Renders as a plain `<div>` (no second `<footer>` landmark) with the
   * `footer:start` / `footer:end` hook slots skipped -- for a theme that
   * repeats these widgets somewhere other than the page's own footer (a
   * mobile sheet, for example) rather than rendering the real page footer a
   * second time.
   */
  inSheet?: boolean;
}

/**
 * Storefront footer.
 *
 * Fork of the engine `Footer` -- same data, a different composition. The columns
 * layout is: an optional newsletter band, then three columns (the footer menu,
 * the brand with its trust badges, and the apps column with the SBC badge), then
 * one full-width strip for the store's channels and social icons, then the legal
 * bar. The two trust badges (VAT number, SBC certificate) can be switched off or
 * given a typed value from the footer settings. Upgrade notes: `FORKS.md`.
 *
 * Two layouts, chosen by the `footer_layout` theme setting:
 *  - **columns** (default): logo / description / social / trust badges, the
 *    footer menu ("important links"), the contact column, and app-store buttons,
 *    side by side.
 *  - **centered**: the same pieces stacked as one centered column, with the
 *    footer menu laid out as an inline, pipe-separated row.
 *
 * Styling for the handful of pieces rendered by web components this owns no
 * markup for (`<salla-social>`'s `.s-social-list` / `.s-social-link` icons,
 * `<salla-menu>`'s `.s-menu-footer-item` rows, `<salla-contacts>`'s
 * `.s-contacts-item` pills, `<salla-payments>`'s `.s-payments-list-item`
 * icons) is the consuming theme's own responsibility, the same way
 * `inSheet`'s own presentation is -- this component owns structure and data,
 * not every pixel.
 */
export function Footer({ inSheet = false }: FooterProps = {}) {
  const { store, theme } = useTwilight();
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  /* One reader for the whole component, the same one `ThemeLayout` uses for
     the palette flags — so the root's face and the stylesheet's face can never
     disagree. */
  const footer = readFooterSettings(theme?.settings as Record<string, unknown> | undefined);

  /* The entrance layer is the footer's own — the page reveal only walks
     `<main>`, and the footer is its sibling. Same two switches as the home
     page (the merchant's reveal setting, minus the reduce-motion switch), and
     skipped inside the sheet, where the panel is already the frame. */
  const rootRef = useRef<HTMLElement | null>(null);
  const global = readGlobalSettings(theme?.settings as Record<string, unknown> | undefined);
  const reveal = global.scrollReveal && !global.reduceMotion;
  useEffect(() => {
    if (inSheet) return;
    const el = rootRef.current;
    if (!el) return;
    return initFooterReveal(el, { enabled: reveal });
  }, [inSheet, reveal]);

  const isCentered = footer.layout === 'centered';
  const isDark = footer.dark;
  const badges: FooterBadges = {
    showTax: footer.showTax,
    taxNumber: footer.taxNumber,
    showSbc: footer.showSbc,
    sbcId: footer.sbcId,
  };
  /* Salla has no storefront newsletter endpoint, so the band exists only when
     the merchant pointed the form at one. */
  const newsletter = {
    enabled: footer.showNewsletter && footer.newsletterAction !== '',
    action: footer.newsletterAction,
    title: footer.newsletterTitle,
  };

  const Root = inSheet ? 'div' : 'footer';

  return (
    <Root
      ref={(el: HTMLElement | null) => {
        rootRef.current = el;
      }}
      className={`store-footer store-footer--${isCentered ? 'centered' : 'columns'}${
        inSheet ? ' store-footer--sheet' : ''
      } relative mt-8 sm:mt-16 ${isDark ? 'text-white' : 'text-gray-600'}`}
      suppressHydrationWarning
    >
      {!inSheet && <HookSlot name="footer:start" />}

      {!inSheet && newsletter.enabled && (
        <FooterNewsletter action={newsletter.action} title={newsletter.title} />
      )}

      {isCentered ? (
        <div aria-label="footer" className="store-footer__inner">
          <FooterCenteredBody inSheet={inSheet} isDark={isDark} badges={badges} />
        </div>
      ) : (
        <FooterColumnsBody inSheet={inSheet} isDark={isDark} badges={badges} />
      )}

      <div className="store-footer__bottom">
        <span className={`text-sm copyright-text ${isDark ? 'text-gray-400' : 'text-gray-700'}`}>
          <HookSlot
            name="copyright"
            context={{ storeName: store.name }}
            fallback={
              <>
                {t('blocks.footer.copyright', 'All rights reserved')}{' '}
                <Link to="/" className="transition-opacity hover:opacity-75 hover:text-primary">
                  {store.name}
                </Link>{' '}
                © {year}
                <MadeWithSalla className="ms-2" />
              </>
            }
          />
        </span>

        <SallaPayments />
      </div>

      {!inSheet && <HookSlot name="footer:end" />}
    </Root>
  );
}
