import { Fragment } from 'react';
import { HookSlot } from '@salla.sa/twilight-theme-engine/hooks';
import { HookName } from '@salla.sa/twilight-theme-engine/types/hooks';
import { useTranslation } from '@salla.sa/twilight-theme-engine/i18n';
import { useMoney } from '@salla.sa/twilight-theme-engine/hooks/useMoney';
import { useWishlist } from '@salla.sa/twilight-theme-engine/hooks/useWishlist';
import { Link, Image } from '@salla.sa/twilight-theme-engine/common';
import { formatSallaPlural } from '@salla.sa/twilight-theme-engine/utils';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { SallaRatingStars } from '@salla.sa/twilight-components-react/rating-stars';
import { SallaInstallment } from '@salla.sa/twilight-components-react/installment';
import { compareItemFromProduct, useCompare } from '../../lib/compare';
import { discountPercent, originalPrice, payablePrice } from '../../lib/productBadge';
import { isSoldOut } from '../../lib/productAvailability';
import type { ProductPageSettings } from '../../lib/productPageSettings';
import { PRODUCT_PAGE_DEFAULTS } from '../../lib/productPageSettings';
import type { LivePrice } from '../../hooks/useProductLivePrice';
import { CompareIcon, HeartIcon } from '../icons';
import { ShareTool } from './ShareTool';

interface ProductDetailsProps {
  product: Product;
  /** Live SKU of the selected variant; defaults to `product.sku`. */
  sku?: string | null;
  /** Live barcode of the selected variant; defaults to `product.barcode`. */
  barcode?: string | null;
  showTags?: boolean;
  /** The merchant's page settings. Optional so the buy box can be rendered on
   *  its own — a missing value is the shipped default. */
  settings?: ProductPageSettings;
  /** The selected variant's price, or `null` before the shopper picks one. */
  live?: LivePrice | null;
}

/**
 * The buy box — everything a shopper reads before deciding: what it is, what
 * it costs, whether it is available, and the three tools beside the title.
 *
 * This is the theme fork of the engine's `ProductDetails`, and it keeps the
 * engine's data column flat (no card padding, no radius) while replacing the
 * price maths with the theme's own `lib/productBadge` helpers — the same ones
 * the product card and the quick view use, so a discount is described
 * identically on all three surfaces.
 *
 * WHAT MOVED OUT
 * --------------
 * The description and the spec table no longer live here. They are a section
 * of their own after the buy box (`ProductDetailsPanel`), which is the order
 * the page is read in: decide, then read. That also removed the
 * "two `<SallaMetadata>` instances, one per viewport" dance this file used to
 * carry — the spec table now mounts once.
 *
 * WHAT IS NOT HERE, ON PURPOSE
 * ----------------------------
 * No promise the platform does not make: no delivery estimate, no warranty, no
 * "only 3 left" that the store did not enable. Every line is a field Salla
 * actually sends, and an absent field removes its line instead of leaving a
 * placeholder.
 */
export function ProductDetails({
  product,
  sku = product.sku,
  barcode = product.barcode,
  showTags = true,
  settings = PRODUCT_PAGE_DEFAULTS,
  live = null,
}: ProductDetailsProps) {
  const { t } = useTranslation();
  const productHookContext = { product };

  return (
    <>
      <HookSlot name={HookName.PRODUCT_DESCRIPTION_START} context={productHookContext} />

      <ProductChips product={product} settings={settings} live={live} />

      {product.brand?.name ? (
        <div className="pp-brand">
          {/* The mark is decoration; the name beside it is the link. Two links
              to the same brand page read as two destinations to a screen
              reader, and a `tabIndex={-1}` on the first one still leaves the
              second one saying the same thing. */}
          {product.brand.logo ? (
            <span className="pp-brand__logo" aria-hidden="true">
              <Image
                src={product.brand.logo}
                title={product.brand.name}
                alt=""
                aspectRatio="1/1"
                noWrapper
              />
            </span>
          ) : null}
          <Link className="pp-brand__name" to={product.brand.url || '#'}>
            {product.brand.name}
          </Link>
        </div>
      ) : null}

      <div className="pp-heading">
        <h1 className="pp-title">{product.name}</h1>
        {product.subtitle ? <p className="pp-subtitle">{product.subtitle}</p> : null}
      </div>

      <div className="pp-meta-row">
        {product.rating ? (
          <SallaRatingStars value={product.rating.stars} reviews={product.rating.count} />
        ) : null}
        <ProductTools product={product} />
      </div>

      <ProductPrice product={product} live={live} />
      <ProductStock product={product} />

      {product.is_taxable ? <p className="pp-note">{t('pages.products.tax_included')}</p> : null}

      <SallaInstallment
        price={String(
          typeof product.base_currency_price === 'object'
            ? product.base_currency_price.amount
            : product.base_currency_price
        )}
      />

      {!!product.tags?.length && showTags ? (
        <div className="pp-tags">
          {product.tags.map((tag, index, tags) => (
            <Fragment key={tag.name}>
              <Link to={tag.url} className="pp-tag">
                {tag.name}
              </Link>
              {index < tags.length - 1 ? <span aria-hidden="true">,</span> : null}
            </Fragment>
          ))}
        </div>
      ) : null}

      {sku || barcode ? (
        <dl className="pp-specs">
          {sku ? (
            <div className="pp-specs__row">
              <dt>{t('pages.products.sku')}</dt>
              <dd className="text-unicode">{sku}</dd>
            </div>
          ) : null}
          {barcode ? (
            <div className="pp-specs__row">
              <dt>{t('pages.products.barcode')}</dt>
              <dd className="text-unicode">{barcode}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {product.show_availability ? <AvailabilityButton product={product} /> : null}
    </>
  );
}

/**
 * The chips above the name — availability, a pre-order campaign, the discount.
 *
 * Capped by the merchant's `product_badges_max`: the name and the price are the
 * two things a shopper is looking for, so the row is clipped rather than grown.
 * Priority is deliberate — a state that changes the purchase (sold out, or
 * "pre-order only") outranks a number the theme computed from two prices.
 */
function ProductChips({
  product,
  settings,
  live,
}: {
  product: Product;
  settings: ProductPageSettings;
  live: LivePrice | null;
}) {
  const { t } = useTranslation();
  const chips: Array<{ key: string; text: string; tone: 'state' | 'preorder' | 'off' }> = [];

  const preorder = String(product.preorder?.label ?? '').trim();
  if (preorder) chips.push({ key: 'preorder', text: preorder, tone: 'preorder' });

  if (product.is_out_of_stock) {
    chips.push({ key: 'out', text: t('pages.products.out_of_stock'), tone: 'state' });
  }

  const off = discountPercentOf(product, live);
  if (settings.showDiscountChip && off > 0) {
    chips.push({
      key: 'off',
      text: String(t('product_card.discount_off', 'خصم {value}%')).replace('{value}', String(off)),
      tone: 'off',
    });
  }

  const shown = chips.slice(0, settings.badgesMax);
  if (!shown.length) return null;

  return (
    <ul className="pp-chips">
      {shown.map((chip) => (
        <li className="pp-chip" data-tone={chip.tone} key={chip.key}>
          {chip.text}
        </li>
      ))}
    </ul>
  );
}

/** The discount the shopper is actually getting, from whichever price is live. */
function discountPercentOf(product: Product, live: LivePrice | null): number {
  if (!live) return product.is_on_sale ? discountPercent(product) : 0;
  if (!live.onSale || !live.regular || live.regular <= live.price) return 0;
  return Math.round((1 - live.price / live.regular) * 100);
}

/**
 * Price, struck original and the saving — the clearest three numbers on the
 * page, in that order.
 *
 * The colour is a ROLE, not the store accent: a price is a figure, not a call
 * to action, and a store whose accent is green should not paint every price
 * green. `--ink-1` (the reading ink) carries it, `--ink-3` carries the struck
 * line, and the discount chip borrows the existing danger-chip pair.
 */
function ProductPrice({ product, live }: { product: Product; live: LivePrice | null }) {
  const { t } = useTranslation();
  const { format } = useMoney();

  /* "Starting from" is a promise about the NUMBER, not just the label: a product
     with options carries `starting_price` (the cheapest combination) and a much
     larger `price` (the base). Printing the base under a "starting from" prefix
     showed 29,780 while the buy bar two blocks down showed 2,761.73 for the same
     product — measured on the nine-image chair. The prefix and the figure now
     come from the same field. */
  const starting = !live && product.starting_price ? product.starting_price : null;
  const price = live ? live.price : (starting ?? payablePrice(product));
  /* A struck-through regular price belongs to the base product; next to a
     "starting from" figure it would claim a discount the shopper cannot get. */
  const was = live
    ? live.regular
    : !starting && product.is_on_sale
      ? originalPrice(product)
      : null;
  const onSale = live ? live.onSale : !!was && was > price;
  const savings = onSale && was && was > price ? was - price : 0;
  /* The "starting from" prefix is only true while no variant has been picked:
     once the shopper chooses a size, the number IS the price of that size. */
  const showFrom = starting !== null;

  const [saveBefore, saveAfter = ''] = String(t('product_card.you_save', 'وفر {value}')).split(
    '{value}'
  );

  return (
    <div className="pp-price" data-sale={onSale ? '1' : '0'}>
      {showFrom ? <span className="pp-price__from">{t('pages.products.starting_price')}</span> : null}
      <span className="pp-price__now">{format(price)}</span>
      {onSale && was ? <s className="pp-price__was">{format(was)}</s> : null}
      {savings > 0 ? (
        <span className="pp-price__save">
          {saveBefore}
          {format(savings)}
          {saveAfter}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Availability, plus the social proof the store enabled.
 *
 * `is_available` is the platform's own answer and the only one used for the
 * state; the remaining quantity is printed only when the merchant chose to
 * show it, and the sold count only when the payload carries one.
 */
function ProductStock({ product }: { product: Product }) {
  const { t } = useTranslation();
  const out = isSoldOut(product);
  const quantity = product.quantity ?? 0;
  const remaining = product.can_show_remained_quantity && !out && quantity > 0;
  const sold = product.sold_quantity ?? 0;

  if (!out && !remaining && sold <= 0) return null;

  return (
    <div className="pp-stock" data-state={out ? 'out' : 'in'}>
      <span className="pp-stock__dot" aria-hidden="true" />
      <span className="pp-stock__label">
        {out
          ? t('pages.products.out_of_stock')
          : remaining
            ? `${t('blocks.product.in_stock')} (${quantity})`
            : t('blocks.product.in_stock')}
      </span>
      {!out && sold > 0 ? (
        <span className="pp-stock__sold">
          {t('pages.products.sold')} {formatSallaPlural(t('pages.products.sold_times'), sold)}
        </span>
      ) : null}
    </div>
  );
}

/** Branch availability — a real control, not a link to `#!`. */
function AvailabilityButton({ product }: { product: Product }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="pp-availability"
      onClick={() =>
        window.salla?.event?.dispatch('scopes::open', {
          mode: 'availability',
          product_id: String(product.id),
        })
      }
    >
      <i className="sicon-location" aria-hidden="true" />
      <span>{t('pages.products.availability')}</span>
      <span className="pp-availability__cta">{t('pages.products.select_branch')}</span>
      <i className="sicon-keyboard_arrow_left" aria-hidden="true" />
    </button>
  );
}

/**
 * Wishlist · compare · share, beside the rating.
 *
 * All three are the store's own mechanisms: `salla.wishlist.toggle`, the theme's
 * comparison list (`lib/compare` — the same one the card rail writes to) and the
 * engine's share sheet. Each toggle carries `aria-pressed`, so a screen reader
 * hears the state instead of just the label.
 */
function ProductTools({ product }: { product: Product }) {
  const { t } = useTranslation();
  const wishlist = useWishlist();
  const compare = useCompare();
  const id = Number(product.id);
  const saved = wishlist.has(id);
  const compared = compare.has(id);

  const wishLabel = saved
    ? t('product_card.wishlist_remove', 'إزالة من المفضلة')
    : t('pages.products.add_to_wishlist', 'أضف إلى المفضلة');
  const compareLabel = compared
    ? t('product_card.compare_remove', 'إزالة من المقارنة')
    : t('product_card.compare_add', 'أضف إلى المقارنة');

  return (
    <div className="pp-tools">
      <button
        type="button"
        className={`pp-tool${saved ? ' is-active' : ''}`}
        /* `data-id` as Twig's own heart carries it: wishlist apps and the
           store's own scripts look the button up by product id. */
        data-id={id}
        aria-pressed={saved}
        aria-label={wishLabel}
        title={wishLabel}
        onClick={() => window.salla?.wishlist?.toggle?.(id)}
      >
        <HeartIcon filled={saved} aria-hidden="true" />
      </button>

      <button
        type="button"
        className={`pp-tool${compared ? ' is-active' : ''}`}
        aria-pressed={compared}
        aria-label={compareLabel}
        title={compareLabel}
        onClick={() => {
          const item = compareItemFromProduct(product);
          if (item) compare.toggle(item);
        }}
      >
        <CompareIcon aria-hidden="true" />
      </button>

      <ShareTool className="pp-tool" label={t('product_card.share', 'مشاركة المنتج')} />
    </div>
  );
}
