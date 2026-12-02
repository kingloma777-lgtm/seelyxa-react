import { describe, it, expect } from 'vitest';
import {
  PRODUCT_PAGE_DEFAULTS,
  readProductPageSettings,
} from '../../app/lib/productPageSettings';

/**
 * The reader is the contract between `twilight.json` and the page: whatever the
 * merchant saved, the page must receive a value it can render. These cases are
 * the ones a real panel produces — a stored value, a missing value, and a value
 * left over from an option list that has since changed.
 */
describe('readProductPageSettings', () => {
  it('returns the shipped defaults for a store that never opened the panel', () => {
    expect(readProductPageSettings(undefined)).toEqual(PRODUCT_PAGE_DEFAULTS);
    expect(readProductPageSettings({})).toEqual(PRODUCT_PAGE_DEFAULTS);
  });

  it('reads the merchant choices, prefixed id first', () => {
    const settings = readProductPageSettings({
      product_gallery_layout: 'side',
      product_gallery_counter: false,
      product_show_trust: false,
      product_details_mode: 'tabs',
      product_related_source: 'best_selling',
      product_show_discount_chip: false,
      product_badges_max: 3,
    });

    expect(settings).toEqual({
      galleryLayout: 'side',
      galleryCounter: false,
      showTrust: false,
      detailsMode: 'tabs',
      relatedSource: 'best_selling',
      showDiscountChip: false,
      badgesMax: 3,
    });
  });

  it('falls back to the default for a value that is no longer an option', () => {
    const settings = readProductPageSettings({
      product_gallery_layout: 'carousel',
      product_details_mode: 'modal',
      product_related_source: 'unknown',
    });

    expect(settings.galleryLayout).toBe(PRODUCT_PAGE_DEFAULTS.galleryLayout);
    expect(settings.detailsMode).toBe(PRODUCT_PAGE_DEFAULTS.detailsMode);
    expect(settings.relatedSource).toBe(PRODUCT_PAGE_DEFAULTS.relatedSource);
  });

  it('clamps the chip limit to what the page can actually print', () => {
    // Three chips is every chip this page can produce, and zero means none.
    expect(readProductPageSettings({ product_badges_max: 9 }).badgesMax).toBe(3);
    expect(readProductPageSettings({ product_badges_max: -4 }).badgesMax).toBe(0);
    expect(readProductPageSettings({ product_badges_max: 1.6 }).badgesMax).toBe(2);
  });

  it('treats an unset switch as its default, not as "off"', () => {
    // A boolean that is absent is a store that never touched it — the panel
    // ships these on, so absence must not read as a decision to turn them off.
    const settings = readProductPageSettings({ product_gallery_layout: 'under' });

    expect(settings.galleryCounter).toBe(true);
    expect(settings.showTrust).toBe(true);
    expect(settings.showDiscountChip).toBe(true);
  });
});
