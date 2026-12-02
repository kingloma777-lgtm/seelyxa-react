import { useCallback, useId, useRef, useState } from 'react';
import { HookSlot } from '@salla.sa/twilight-theme-engine/hooks';
import { HookName } from '@salla.sa/twilight-theme-engine/types/hooks';
import { useTranslation } from '@salla.sa/twilight-theme-engine/i18n';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import type { ProductDetailsMode } from '../../lib/productPageSettings';
import { ProductMetadata } from './ProductMetadata';

/** An `<iframe>` start tag; quoted values may hold `>`. */
const IFRAME_TAG = /<iframe\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

/** Embedded players (YouTube, Vimeo, maps) load only when scrolled near, unless the merchant set `loading`. */
function lazyIframes(html: string): string {
  return html.replace(IFRAME_TAG, (tag) =>
    /\sloading\s*=/i.test(tag.replace(/"[^"]*"|'[^']*'/g, '""'))
      ? tag
      : tag.replace(/^<iframe/i, '<iframe loading="lazy"')
  );
}

interface ProductDetailsPanelProps {
  product: Product;
  mode: ProductDetailsMode;
}

/**
 * The reading half of the page: the merchant's description and the spec table,
 * grouped as one section after the buy box.
 *
 * TWO SHAPES, ONE BODY
 * --------------------
 * `accordion` (the default) stacks the description above the spec groups and
 * lets each group open on its own — the shape that survives a phone. `tabs`
 * puts the same two blocks behind a two-button tablist, which is what a
 * shopper on a laptop expects when both blocks are long.
 *
 * Nothing is invented: the only two sources are `product.description` (the
 * merchant's own HTML) and the `<salla-metadata>` table. A product with
 * neither renders no section at all — not an empty frame with two dead tabs.
 * There are deliberately no "materials", "care" or "how to use" tabs: Salla
 * has no field for them, and a tab that is always empty is worse than no tab.
 */
export function ProductDetailsPanel({ product, mode }: ProductDetailsPanelProps) {
  const { t } = useTranslation();
  const uid = useId();
  const [tab, setTab] = useState<'desc' | 'specs'>('desc');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const hasDescription = !!product.description?.trim();
  const hasSpecs = !!product.has_metadata;
  const useTabs = mode === 'tabs' && hasDescription && hasSpecs;

  const descId = `${uid}-desc`;
  const specsId = `${uid}-specs`;

  /* Arrow keys move between the two tabs, mirrored for RTL: in Arabic "next"
     is the tab on the left, so ArrowLeft advances. Home/End are not offered —
     two tabs are one press away from either end. */
  const onTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
      const forward = event.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
      const next = tab === 'desc' ? 'specs' : 'desc';
      if (!forward) return;
      setTab(next);
      tabRefs.current[next === 'desc' ? 0 : 1]?.focus();
    },
    [tab]
  );

  if (!hasDescription && !hasSpecs) return null;

  return (
    <section className="pp-details" data-mode={useTabs ? 'tabs' : 'accordion'}>
      <HookSlot name={HookName.PRODUCT_DESCRIPTION} context={{ product }} />

      {useTabs ? (
        <div className="pp-tabs" role="tablist" aria-label={t('pages.products.details', 'تفاصيل المنتج')} onKeyDown={onTabKeyDown}>
          <button
            type="button"
            role="tab"
            id={`${uid}-tab-desc`}
            aria-selected={tab === 'desc'}
            aria-controls={descId}
            tabIndex={tab === 'desc' ? 0 : -1}
            ref={(el) => {
              tabRefs.current[0] = el;
            }}
            className="pp-tab"
            onClick={() => setTab('desc')}
          >
            {t('pages.products.description', 'الوصف')}
          </button>
          <button
            type="button"
            role="tab"
            id={`${uid}-tab-specs`}
            aria-selected={tab === 'specs'}
            aria-controls={specsId}
            tabIndex={tab === 'specs' ? 0 : -1}
            ref={(el) => {
              tabRefs.current[1] = el;
            }}
            className="pp-tab"
            onClick={() => setTab('specs')}
          >
            {t('pages.products.specifications', 'المواصفات')}
          </button>
        </div>
      ) : null}

      {hasDescription ? (
        <div
          className="pp-details__block"
          id={useTabs ? descId : undefined}
          role={useTabs ? 'tabpanel' : undefined}
          aria-labelledby={useTabs ? `${uid}-tab-desc` : undefined}
          hidden={useTabs && tab !== 'desc'}
        >
          {!useTabs ? (
            <h2 className="pp-details__title">{t('pages.products.description', 'الوصف')}</h2>
          ) : null}
          <ProductDescription description={product.description} clamp={!useTabs && product.has_read_more} />
        </div>
      ) : null}

      {hasSpecs ? (
        <div
          className="pp-details__block"
          id={useTabs ? specsId : undefined}
          role={useTabs ? 'tabpanel' : undefined}
          aria-labelledby={useTabs ? `${uid}-tab-specs` : undefined}
          hidden={useTabs && tab !== 'specs'}
        >
          {!useTabs ? (
            <h2 className="pp-details__title">{t('pages.products.specifications', 'المواصفات')}</h2>
          ) : null}
          <ProductMetadata />
        </div>
      ) : null}
    </section>
  );
}

/**
 * The merchant's description.
 *
 * `clamp` is the engine's "read more" behaviour, kept as it was: a long
 * description is cut at five lines with a button under it. In tabs mode the
 * description is the tab the shopper deliberately opened, so it is shown whole.
 *
 * The HTML is the merchant's own product description — the platform's field,
 * sanitised by Salla and already rendered this way by the engine. Nothing from
 * a *setting* ever reaches this path.
 */
function ProductDescription({ description, clamp }: { description: string; clamp: boolean }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const html = lazyIframes(description.replace(/&nbsp;/g, '\n'));
  const clamped = clamp && !expanded;

  return (
    <div className="pp-desc">
      <article
        /* `product__description` is the engine's own class for this body — the
           store's Twig CSS and `04-components/product.scss` both target it, so
           the merchant's description keeps the styling it had before the move. */
        className="article--main product__description pp-desc__body"
        data-clamped={clamped ? '1' : '0'}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {clamped ? (
        <button type="button" className="pp-desc__more" onClick={() => setExpanded(true)}>
          {t('pages.products.read_more')}
        </button>
      ) : null}
    </div>
  );
}
