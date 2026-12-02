import { useTranslation } from '@salla.sa/twilight-theme-engine/i18n';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { isSoldOut } from '../../lib/productAvailability';

/**
 * What the store can actually promise about this product — and nothing more.
 *
 * EVERY LINE IS A FIELD
 * ---------------------
 * `is_require_shipping`, `supports_delivery`, `supports_pickup`,
 * `is_available` and `store.settings.payments` are the whole source. There is
 * deliberately no delivery window, no "free returns within 14 days", no
 * warranty line: Salla sends none of them per product, and a promise printed
 * by the theme is a promise the merchant has to honour. A line whose field is
 * absent simply does not render, so a digital product shows no shipping row
 * and a store with no card gateway shows no card chip.
 *
 * PAYMENT NAMES ARE MAPPED, NOT PRINTED RAW
 * -----------------------------------------
 * `settings.payments` is a list of identifiers (`mada`, `cod`, …). An unknown
 * identifier is skipped instead of printed — "stc_pay" in an Arabic storefront
 * reads as a bug, and inventing a label for a gateway we cannot name is worse.
 */

interface ProductTrustProps {
  product: Product;
  /** `store.settings.payments`, passed in so this component stays a leaf. */
  payments?: string[];
}

const PAYMENT_LABELS: Record<string, string> = {
  mada: 'مدى',
  credit_card: 'بطاقة ائتمانية',
  bank: 'تحويل بنكي',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  cod: 'الدفع عند الاستلام',
  stc_pay: 'STC Pay',
  tamara: 'تمارا',
  tabby: 'تابي',
  paypal: 'PayPal',
};

export function ProductTrust({ product, payments }: ProductTrustProps) {
  const { t } = useTranslation();

  /* `is_available === false` rather than `!is_available`: an absent field is not
     a sold-out product, and printing "out of stock" over one is the worst
     mistake this strip could make. */
  const out = isSoldOut(product);
  const ships = product.is_require_shipping || product.supports_delivery;
  const pickup = product.supports_pickup;

  const methods = (payments ?? [])
    .map((code) => ({ code, label: PAYMENT_LABELS[code] }))
    .filter((row): row is { code: string; label: string } => !!row.label);

  const services: Array<{ key: string; icon: string; label: string; note?: string }> = [];
  if (ships) {
    services.push({
      key: 'ship',
      icon: 'sicon-shipping-fast',
      label: t('pages.products.shipping', 'الشحن والتوصيل'),
      note: t('product_page.ship_note', 'يُحسب وقت التسليم عند إتمام الطلب'),
    });
  }
  if (pickup) {
    services.push({
      key: 'pickup',
      icon: 'sicon-location',
      label: t('product_page.pickup', 'الاستلام من الفرع'),
      note: t('product_page.pickup_note', 'تختار الفرع عند إتمام الطلب'),
    });
  }
  services.push({
    key: 'stock',
    icon: out ? 'sicon-box-bankers' : 'sicon-check-circle',
    label: out
      ? t('pages.products.out_of_stock')
      : t('product_page.available', 'متوفر للطلب الآن'),
  });

  if (!services.length && !methods.length) return null;

  return (
    <section className="pp-trust" aria-label={t('product_page.trust', 'الشحن والخدمات')}>
      <ul className="pp-trust__list">
        {services.map((row) => (
          <li className="pp-trust__row" data-state={row.key === 'stock' && out ? 'out' : 'ok'} key={row.key}>
            <i className={`${row.icon} pp-trust__icon`} aria-hidden="true" />
            <span className="pp-trust__text">
              <b>{row.label}</b>
              {row.note ? <small>{row.note}</small> : null}
            </span>
          </li>
        ))}
      </ul>

      {methods.length ? (
        <div className="pp-trust__pay">
          <span className="pp-trust__pay-label">{t('product_page.pay_with', 'الدفع بواسطة')}</span>
          <ul className="pp-trust__pay-list">
            {methods.map((method) => (
              <li className="pp-trust__pay-chip" key={method.code}>
                {method.label}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
