import { Fragment, useEffect, useMemo, useState } from 'react';
import { SallaQuickOrder } from '@salla.sa/twilight-components-react/quick-order';
import { SallaOffer } from '@salla.sa/twilight-components-react/offer';
import { SallaComments } from '@salla.sa/twilight-components-react/comments';
import { HookSlot } from '@salla.sa/twilight-theme-engine/hooks';
import { useTranslation } from '@salla.sa/twilight-theme-engine/i18n';
import { useProduct } from '@salla.sa/twilight-theme-engine/hooks/useProduct';
import { useComments } from '@salla.sa/twilight-theme-engine/hooks/useComments';
import { Breadcrumb, RenderWhenVisible } from '@salla.sa/twilight-theme-engine/common';
import { PageBlocks } from '@salla.sa/twilight-theme-engine/home';
import { useTwilight } from '@salla.sa/twilight-theme-engine/providers';
import type { ProductPageProps } from '@salla.sa/twilight-theme-engine/routes/product';
import { ProductGallery } from './ProductGallery';
import { ProductDetails } from './ProductDetails';
import { ProductDetailsPanel } from './ProductDetailsPanel';
import { ProductTrust } from './ProductTrust';
import { AddToCartForm } from './AddToCartForm';
import { BlockHookSlot } from '../common/BlockHookSlot';
import { ProductsSlider } from '../home/ProductsSlider';
import { useProductLivePrice } from '../../hooks/useProductLivePrice';
import {
  readProductPageSettings,
  type ProductPageSettings,
  type ProductRelatedSource,
} from '../../lib/productPageSettings';

/**
 * The catalogue source behind "similar products", as the list API wants it.
 *
 * `related` and `brands` both read `source_value`, but not the same kind of id:
 * a related list is anchored on the *product*, a brand list on the *brand*.
 * A product with no brand falls back to `related` rather than asking the API
 * for `brands` with nothing to filter by (which would return the whole
 * catalogue under a "similar products" heading).
 */
function relatedQuery(
  source: ProductRelatedSource,
  productId: number,
  brandId: number | undefined
): { source: 'related' | 'recently' | 'best_selling' | 'brands'; source_value?: number } {
  if (source === 'brand' && brandId) return { source: 'brands', source_value: brandId };
  if (source === 'recently') return { source: 'recently' };
  if (source === 'best_selling') return { source: 'best_selling' };
  return { source: 'related', source_value: productId };
}

/**
 * "Similar products" slider. A separate component (not inline in
 * `ProductPage`) so `relatedCount` lives *inside* the product's keyed
 * `<Fragment>` and resets for free on every product → product navigation,
 * instead of needing a `useEffect` to reset it by hand.
 */
function RelatedProducts({
  productId,
  brandId,
  settings,
  title,
}: {
  productId: number;
  brandId: number | undefined;
  settings: ProductPageSettings;
  title: string;
}) {
  // `null` until the related-products list resolves; `0` once we know there are
  // none — then the lazy `<section>` / `.container` wrapper is dropped entirely
  // rather than left empty in the DOM.
  const [relatedCount, setRelatedCount] = useState<number | null>(null);
  const query = useMemo(
    () => relatedQuery(settings.relatedSource, productId, brandId),
    [settings.relatedSource, productId, brandId]
  );

  return (
    <>
      <HookSlot name="product:related.start" />
      {/* Dropped once we know there are no related products, so no empty
          `<section>` / `.container` is left behind. `estimatedHeight="0"`: until
          then, don't reserve 400px for a block that may render nothing. */}
      {relatedCount !== 0 && (
        <RenderWhenVisible estimatedHeight="0px">
          <div className="container">
            <ProductsSlider
              data={{
                products: query,
                title,
                display_all_url: '',
              }}
              onResolve={setRelatedCount}
            />
          </div>
        </RenderWhenVisible>
      )}
      <HookSlot name="product:related.end" />
    </>
  );
}

/**
 * Theme fork of the engine `ProductPage` (wired in from
 * `app/routes/$slug.p$id.tsx`).
 *
 * Same structure as upstream, but renders the theme's flat-markup
 * {@link ProductDetails} / {@link AddToCartForm} and the theme's scroll-carousel
 * {@link ProductsSlider} for the "similar products" block (matching the homepage
 * product cards). The engine's bottom store-wide testimonials block is dropped —
 * `<SallaComments>` already covers product reviews on this page.
 *
 * Upgrade notes: `FORKS.md`.
 */
export function ProductPage({ product: initialProduct, page }: ProductPageProps) {
  const { theme, store } = useTwilight();
  const { t } = useTranslation();
  const { product } = useProduct(initialProduct);
  const { commentsKey } = useComments();
  const blockScope = useMemo(() => ({ product_id: product.id }), [product.id]);
  /* The merchant's product-page decisions. Everything about *appearance* —
     accent, type, radius, spacing, motion — is Global Settings and reaches
     this page as `--gs-*` / role tokens; nothing here re-decides those. */
  const settings = useMemo(
    () => readProductPageSettings(theme?.settings as Record<string, unknown> | undefined),
    [theme?.settings]
  );
  /* One price, three places: the buy box, the savings line and the sticky bar
     all read this, so picking a variant can no longer leave the title quoting
     the "starting from" figure while the bar shows the selected price. */
  const live = useProductLivePrice(product);

  // The Twig storefront bootstraps `salla.config` with `user.can_comment`; the
  // React SDK init doesn't, so it's `null` and `<salla-comment-form>` (and the
  // `<salla-comments>` container gate) render empty even for eligible buyers.
  // The engine *does* expose the same flag as `store.settings.product
  // .user_can_comment` — copy it across before the lazy comments block mounts.
  useEffect(() => {
    const salla = window.salla;
    if (!salla?.config?.set) return;
    if (salla.config.get('user.can_comment') != null) return;
    const canComment = salla.config.get('store.settings.product.user_can_comment');
    if (typeof canComment !== 'boolean') return;
    salla.config.set('user', { ...(salla.config.get('user') || {}), can_comment: canComment });
  }, []);

  // The engine breadcrumb replaces the product's category crumb with the page
  // you came from (a stored "referrer"). Drop it — synchronously, before
  // `<Breadcrumb>` mounts and reads it — so the real Home › Category › Product
  // trail shows. Guarded: `window` doesn't exist during SSR.
  useState(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage?.removeItem('breadcrumb-referrer');
    } catch {
      /* sessionStorage unavailable (private mode) */
    }
  });

  return (
    // Keyed Fragment (not a wrapper <div>): remounts the whole subtree on a
    // product → product navigation so gallery / form state resets, without
    // adding a node between `#main-content` and the page's sections.
    <Fragment key={product.id}>
      {/* App-block hook `product.single.before_product_info` — above the gallery / info grid */}
      <BlockHookSlot
        name="product.single.before_product_info"
        wrapper="s-before-product-info"
        className="!mt-0"
        scope={blockScope}
      />

      <div className="container">
        {theme?.settings?.product_show_breadcrumbs !== false && <Breadcrumb page={page} />}

        <HookSlot name="product:start" />

        {/* `data-no-sr` — the hero is never a scroll-reveal unit. Two reasons,
            both measured on a 390px viewport:
              1. `scroll-reveal.scss` leaves `translate: 0 0` on a revealed unit
                 (`animation-fill-mode: both`), and a `translate` value makes that
                 element the containing block for `position: fixed` descendants.
                 The buy bar lives inside this grid, so it was being positioned
                 against the form (y = -581) instead of the viewport (y = 650).
              2. The gallery image is the LCP element and the price is the first
                 thing a shopper reads — neither may start at `opacity: .08`. */}
        <div
          className="flex flex-col items-start md:flex-row"
          id={`product-${product.id}`}
          data-no-sr
        >
          <ProductGallery product={product} settings={settings} />

          {/* `md:overflow-hidden` was here and clipped the share dropdown inside
              the tools row: an absolutely positioned panel cannot escape an
              `overflow: hidden` ancestor, so the menu was cut off mid-list. The
              column has nothing that needs clipping (the gallery does its own). */}
          <div className="main-content md:sticky md:top-24 w-full md:w-2/4 md:pb-16">
            <HookSlot name="product:details.start" />
            {/* Loader product: like Twig, the header price stays the unit price; only the SKU and barcode are live */}
            <ProductDetails
              product={initialProduct}
              sku={product.sku}
              barcode={product.barcode}
              showTags={theme.settings.show_tags}
              settings={settings}
              live={live}
            />
            <HookSlot name="product:details.end" />

            <HookSlot name="product:single.form.start" />
            <AddToCartForm
              product={product}
              stickyAddToCart={theme.settings.sticky_add_to_cart}
              live={live}
            />
            <HookSlot name="product:single.form.end" />
            {/* Shipping / pickup / payment — every line a real field, so a
                digital product shows no shipping row and a store with no card
                gateway shows no card chip. */}
            {settings.showTrust ? (
              <ProductTrust product={product} payments={store.settings?.payments} />
            ) : null}
            {/* Twig renders this hook and its merchant blocks after the form */}
            <HookSlot name="product:single.description.end" context={{ product }} />
            <PageBlocks hook="product:single.description.end" scope={blockScope} />

            <SallaQuickOrder className="mt-5 md:-mb-2 block" />
          </div>
        </div>

        {/* Description + spec table, full width under both columns: decide
            (above), then read (here). One `<SallaMetadata>` instance for the
            whole page, in both `accordion` and `tabs` modes. */}
        <ProductDetailsPanel product={product} mode={settings.detailsMode} />

        <SallaOffer />
      </div>

      {/* App-block hook `product.single.before_customer_reviews` — between the info and the reviews */}
      <BlockHookSlot
        name="product.single.before_customer_reviews"
        wrapper="s-before-reviews"
        scope={blockScope}
      />

      {store.settings?.rating?.show_on_product && (
        // `estimatedHeight="0"`: `RenderWhenVisible` hard-codes `min-height` on its
        // wrapper section and never clears it, so the default 400px leaves an empty
        // gap when the product has no reviews. Comments size themselves once present.
        <RenderWhenVisible estimatedHeight="0px" className="s-block--full-bg">
          <SallaComments key={commentsKey} itemId={product.id} type={'product' as never} />
        </RenderWhenVisible>
      )}

      {/* App-block hook `product.single.before_product_recommendations` — between the reviews and related */}
      <BlockHookSlot
        name="product.single.before_product_recommendations"
        wrapper="s-before-related"
        scope={blockScope}
      />

      <RelatedProducts
        productId={product.id}
        brandId={product.brand?.id}
        settings={settings}
        title={t('pages.products.similar_products')}
      />

      {/* App-block hook `product.single.after_product_recommendations` — end of the product page */}
      <BlockHookSlot
        name="product.single.after_product_recommendations"
        wrapper="s-after-related"
        scope={blockScope}
      />

      <HookSlot name="product:end" />
    </Fragment>
  );
}
