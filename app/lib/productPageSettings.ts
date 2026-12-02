import { readBoolean, readNumber, readText, type BlockData } from './homeBlock';

/**
 * The merchant's **product-page** settings — the surface-specific half of the
 * customisation, deliberately small.
 *
 * WHAT IS NOT HERE, AND WHY
 * -------------------------
 * Colours, type, radius, spacing, container width, density and motion are
 * Global Settings (`app/lib/storeSettings.ts` → `--gs-*` / `--radius-*` /
 * `--space-*` …). A product-page setting that re-decided any of them would be
 * a second design system: the merchant changes the store accent and the
 * product page keeps its own, which is exactly the failure §13.12 rule 1
 * exists to prevent. So this file only holds the decisions that are true of
 * *this page* and of nothing else:
 *
 *   · how the gallery is arranged
 *   · whether the image counter is printed
 *   · whether the delivery / services strip exists
 *   · how the description + specs are organised
 *   · which catalogue source feeds "related products"
 *   · whether the discount chip is printed, and how many chips may stack
 *
 * Every value is a `theme` setting (a field in `twilight.json` → `settings[]`),
 * read with the shared readers so the "prefixed id wins" and "unset is not
 * zero" rules are the same ones every block obeys.
 */

/** `under` = the thumb strip below the main image (the shipped layout),
 *  `side` = a vertical rail beside it on desktop, `dots` = no thumbnails at
 *  all — the pager is the only navigation (the phone layout, everywhere). */
export type ProductGalleryLayout = 'under' | 'side' | 'dots';

/** How the description and the spec table are grouped after the buy box. */
export type ProductDetailsMode = 'accordion' | 'tabs';

/**
 * The catalogue sources that are meaningful next to a product, mapped to the
 * engine's own `ProductsListSource` values. `recently` is the visitor's own
 * history, `best_selling` is the store's, `brand` is this product's brand —
 * all three are read from real endpoints, none of them is invented.
 */
export type ProductRelatedSource = 'related' | 'recently' | 'best_selling' | 'brand';

export interface ProductPageSettings {
  galleryLayout: ProductGalleryLayout;
  /** The `3/7` pill over the main image. */
  galleryCounter: boolean;
  /** The delivery / pickup / payment strip under the buy box. */
  showTrust: boolean;
  detailsMode: ProductDetailsMode;
  relatedSource: ProductRelatedSource;
  /** The `-22%` chip beside the price. */
  showDiscountChip: boolean;
  /** How many chips may print before the rest are dropped. `0` = none. The
   *  name and the price are the two things a shopper is looking for, so the
   *  chips above them are capped rather than allowed to grow with the data. */
  badgesMax: number;
}

const PREFIX = 'product';

/** The page a store that never opened the panel gets — byte-for-byte what it
 *  renders today, except the two additions that only ever *add* information
 *  (the counter and the services strip), which are on because they are the
 *  default of a premium product page. */
export const PRODUCT_PAGE_DEFAULTS: ProductPageSettings = {
  galleryLayout: 'under',
  galleryCounter: true,
  showTrust: true,
  detailsMode: 'accordion',
  relatedSource: 'related',
  showDiscountChip: true,
  badgesMax: 2,
};

const oneOf = <T extends string>(raw: string, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;

export function readProductPageSettings(settings: BlockData | undefined): ProductPageSettings {
  const d = PRODUCT_PAGE_DEFAULTS;
  return {
    galleryLayout: oneOf(
      readText(settings, 'gallery_layout', PREFIX, d.galleryLayout),
      ['under', 'side', 'dots'] as const,
      d.galleryLayout
    ),
    galleryCounter: readBoolean(settings, 'gallery_counter', PREFIX, d.galleryCounter),
    showTrust: readBoolean(settings, 'show_trust', PREFIX, d.showTrust),
    detailsMode: oneOf(
      readText(settings, 'details_mode', PREFIX, d.detailsMode),
      ['accordion', 'tabs'] as const,
      d.detailsMode
    ),
    relatedSource: oneOf(
      readText(settings, 'related_source', PREFIX, d.relatedSource),
      ['related', 'recently', 'best_selling', 'brand'] as const,
      d.relatedSource
    ),
    showDiscountChip: readBoolean(settings, 'show_discount_chip', PREFIX, d.showDiscountChip),
    /* 0..3: three is every chip this page can produce (state · preorder ·
       discount), so a larger number would be a control that cannot do
       anything. Clamped rather than trusted — a saved out-of-range value must
       not print a chip count the layout has no room for. */
    badgesMax: Math.min(3, Math.max(0, Math.round(readNumber(settings, 'badges_max', PREFIX, d.badgesMax)))),
  };
}
