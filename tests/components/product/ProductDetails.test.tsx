import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { resetWishlistStore } from '@salla.sa/twilight-theme-engine/hooks/useWishlist';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { ProductDetails } from '../../../app/components/product/ProductDetails';
import { PRODUCT_PAGE_DEFAULTS } from '../../../app/lib/productPageSettings';

/* The buy box formats through `useMoney`, which the page shares with the
   product card. Mocking the hook (not the provider) keeps the test on the one
   thing it is about: the figure the box prints follows the visitor's currency,
   never a hard-coded SAR. */
const money = vi.hoisted(() => ({ symbol: 'ر.س' }));

vi.mock('@salla.sa/twilight-theme-engine/hooks/useMoney', () => ({
  useMoney: () => ({
    format: (amount: number | string | undefined) => `${amount} ${money.symbol}`,
    parse: (value: string) => Number(value),
    isValid: (value: unknown) => typeof value === 'number' && Number.isFinite(value),
  }),
}));

vi.mock('@salla.sa/twilight-theme-engine/i18n', () => ({
  useTranslation: () => ({
    locale: 'ar',
    t: (key: string) => key,
  }),
}));

vi.mock('@salla.sa/twilight-theme-engine/hooks', () => ({
  HookSlot: ({ name }: { name: string }) => <div data-hook-slot={name} />,
}));

// jsdom has no IntersectionObserver; report every element as visible so the
// deferred-hydration wrappers mount.
beforeAll(() => {
  class VisibleObserver {
    constructor(private cb: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.cb(
        [{ isIntersecting: true, intersectionRatio: 1, target } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      );
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  window.IntersectionObserver = VisibleObserver as unknown as typeof IntersectionObserver;
});

const makeProduct = (overrides: Partial<Product> = {}): Product =>
  ({
    id: 266863684,
    name: 'Product',
    price: 500,
    regular_price: 500,
    sale_price: 0,
    is_on_sale: false,
    status: 'sale',
    type: 'product',
    ...overrides,
  }) as Product;

/** A spec row's value, looked up by the label beside it. */
const specValue = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll('.pp-specs__row')]
    .find((row) => row.querySelector('dt')?.textContent === label)
    ?.querySelector('dd')?.textContent ?? null;

describe('ProductDetails spec rows', () => {
  it('shows the product SKU when no live SKU is passed', async () => {
    const { container } = render(<ProductDetails product={makeProduct({ sku: 'PARENT' })} />);

    await waitFor(() => expect(specValue(container, 'pages.products.sku')).toBe('PARENT'));
  });

  it('shows the selected variant SKU over the loader SKU', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ sku: 'PARENT' })} sku="VAR-1" />
    );

    await waitFor(() => expect(specValue(container, 'pages.products.sku')).toBe('VAR-1'));
  });

  it('hides the row when the selected variant has no SKU', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ sku: 'PARENT' })} sku="" />
    );

    await waitFor(() => expect(container.querySelector('h1')).toBeTruthy());
    expect(specValue(container, 'pages.products.sku')).toBeNull();
  });

  it('shows the product barcode when no live barcode is passed', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ barcode: 'PARENT-BC' })} />
    );

    await waitFor(() => expect(specValue(container, 'pages.products.barcode')).toBe('PARENT-BC'));
  });

  it('shows the selected variant barcode over the loader barcode', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ barcode: 'PARENT-BC' })} barcode="VAR-BC" />
    );

    await waitFor(() => expect(specValue(container, 'pages.products.barcode')).toBe('VAR-BC'));
  });

  it('hides the row when the selected variant has no barcode', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ barcode: 'PARENT-BC' })} barcode="" />
    );

    await waitFor(() => expect(container.querySelector('h1')).toBeTruthy());
    expect(specValue(container, 'pages.products.barcode')).toBeNull();
  });
});

describe('ProductDetails hooks', () => {
  it('renders .start once and leaves the description and .end to their own sections', async () => {
    const { container } = render(<ProductDetails product={makeProduct()} />);
    const count = (name: string) => container.querySelectorAll(`[data-hook-slot="${name}"]`).length;

    await waitFor(() => expect(count('product:single.description.start')).toBe(1));
    /* The description moved to `ProductDetailsPanel`, and `.end` belongs to the
       page after the form (as in Twig) — neither may render twice. */
    expect(count('product:single.description')).toBe(0);
    expect(count('product:single.description.end')).toBe(0);
  });
});

describe('ProductDetails wishlist tool', () => {
  const onAdded: Array<(e: unknown, id: number) => void> = [];

  beforeEach(() => {
    resetWishlistStore();
    localStorage.clear();
    onAdded.length = 0;
    (window as unknown as { salla: unknown }).salla = {
      init: vi.fn(),
      event: { on: vi.fn(), off: vi.fn() },
      storage: { get: vi.fn(() => [111]) },
      wishlist: {
        toggle: vi.fn(),
        event: {
          onAdded: vi.fn((cb) => onAdded.push(cb)),
          onRemoved: vi.fn(),
        },
      },
    };
  });

  afterEach(() => {
    delete (window as unknown as { salla?: unknown }).salla;
  });

  const heart = (container: HTMLElement) => container.querySelector('.pp-tool[data-id]');

  it('shows a saved product as active', async () => {
    const { container } = render(<ProductDetails product={makeProduct({ id: 111 })} />);

    await waitFor(() => expect(heart(container)?.getAttribute('aria-pressed')).toBe('true'));
    expect(heart(container)?.className).toContain('is-active');
  });

  it('labels the heart with the state the shopper is in', async () => {
    const { container } = render(<ProductDetails product={makeProduct({ id: 111 })} />);

    // 111 is in the mocked store, so the label offers the removal, not the add.
    await waitFor(() =>
      expect(heart(container)?.getAttribute('aria-label')).toBe('product_card.wishlist_remove')
    );
  });

  it('marks the heart with the product id, as Twig does, so wishlist apps can find it', async () => {
    const { container } = render(<ProductDetails product={makeProduct({ id: 111 })} />);

    await waitFor(() => expect(heart(container)?.getAttribute('data-id')).toBe('111'));
  });

  it('switches to active when the SDK adds the product', async () => {
    const { container } = render(<ProductDetails product={makeProduct({ id: 222 })} />);
    await waitFor(() => expect(heart(container)?.getAttribute('aria-pressed')).toBe('false'));

    act(() => onAdded.forEach((cb) => cb({}, 222)));

    await waitFor(() => expect(heart(container)?.getAttribute('aria-pressed')).toBe('true'));
  });
});

describe('ProductDetails price', () => {
  afterEach(() => {
    money.symbol = 'ر.س';
  });

  it('prints the price in the currency the visitor chose, not the SAR the API reports', async () => {
    money.symbol = 'EUR';
    const { container } = render(
      <ProductDetails product={makeProduct({ price: 118.66, currency: 'SAR' })} />
    );

    const price = () => container.querySelector('.pp-price__now');
    await waitFor(() => expect(price()?.textContent).toContain('118.66'));
    expect(price()?.textContent).toContain('EUR');
    // The API's own currency does not leak back in as a Saudi riyal glyph.
    expect(price()?.querySelector('.sicon-sar')).toBeNull();
  });

  it('strikes the original price only when the product is actually on sale', async () => {
    const { container, rerender } = render(
      <ProductDetails product={makeProduct({ is_on_sale: false, price: 500, regular_price: 600 })} />
    );

    await waitFor(() => expect(container.querySelector('.pp-price__now')).toBeTruthy());
    expect(container.querySelector('.pp-price__was')).toBeNull();

    rerender(
      <ProductDetails
        product={makeProduct({ is_on_sale: true, price: 450, regular_price: 600, sale_price: 450 })}
      />
    );

    await waitFor(() => expect(container.querySelector('.pp-price__was')).toBeTruthy());
  });

  it('prints the live variant price instead of the loader price', async () => {
    const { container } = render(
      <ProductDetails
        product={makeProduct({ price: 500 })}
        live={{ price: 275, regular: 500, onSale: true, base: 275 }}
      />
    );

    await waitFor(() =>
      expect(container.querySelector('.pp-price__now')?.textContent).toContain('275')
    );
    expect(container.querySelector('.pp-price__was')?.textContent).toContain('500');
  });

  /* The prefix and the number must come from the same field. Before the fix a
     product with options printed its BASE price under a "starting from" label
     while the buy bar below printed `starting_price` — two different numbers for
     one product on one screen (29,780 vs 2,761.73 on the nine-image chair). */
  it('prints `starting_price` under a "starting from" label, not the base price', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ price: 29780, starting_price: 2761.73 })} />
    );

    await waitFor(() =>
      expect(container.querySelector('.pp-price__now')?.textContent).toContain('2761.73')
    );
    expect(container.querySelector('.pp-price__from')).toBeTruthy();
    expect(container.querySelector('.pp-price__now')?.textContent).not.toContain('29780');
  });

  it('claims no discount next to a "starting from" figure', async () => {
    const { container } = render(
      <ProductDetails
        product={makeProduct({
          price: 29780,
          starting_price: 2761.73,
          regular_price: 35000,
          is_on_sale: true,
        })}
      />
    );

    await waitFor(() => expect(container.querySelector('.pp-price__now')).toBeTruthy());
    // The struck price belongs to the base product; it would promise a discount
    // the shopper cannot get on the variant they are about to buy.
    expect(container.querySelector('.pp-price__was')).toBeNull();
    expect(container.querySelector('.pp-price__save')).toBeNull();
  });
});

describe('ProductDetails stock', () => {
  it('says sold out and prints no count for a product with nothing left', async () => {
    const { container } = render(
      <ProductDetails
        product={makeProduct({ status: 'out', can_show_remained_quantity: true, quantity: 0 })}
      />
    );

    await waitFor(() =>
      expect(container.querySelector('.pp-stock')?.getAttribute('data-state')).toBe('out')
    );
    expect(container.textContent).toContain('pages.products.out_of_stock');
    expect(container.textContent).not.toContain('blocks.product.in_stock');
  });

  it('keeps the in stock row with the remaining count while quantity is left', async () => {
    const { container } = render(
      <ProductDetails product={makeProduct({ can_show_remained_quantity: true, quantity: 19 })} />
    );

    await waitFor(() => expect(container.textContent).toContain('blocks.product.in_stock (19)'));
    expect(container.textContent).not.toContain('pages.products.out_of_stock');
  });

  it('prints no stock row when the product says nothing worth printing', async () => {
    const { container } = render(<ProductDetails product={makeProduct()} />);

    await waitFor(() => expect(container.querySelector('h1')).toBeTruthy());
    expect(container.querySelector('.pp-stock')).toBeNull();
  });
});

describe('ProductDetails chips', () => {
  const onSale = () =>
    makeProduct({ is_on_sale: true, price: 450, regular_price: 600, sale_price: 450 });

  it('caps the chips at the merchant limit', async () => {
    const { container } = render(
      <ProductDetails
        product={makeProduct({ ...onSale(), is_out_of_stock: true, preorder: { label: 'طلب مسبق' } as never })}
        settings={{ ...PRODUCT_PAGE_DEFAULTS, badgesMax: 1 }}
      />
    );

    await waitFor(() => expect(container.querySelectorAll('.pp-chip')).toHaveLength(1));
  });

  it('drops the discount chip when the merchant turned it off', async () => {
    const { container } = render(
      <ProductDetails
        product={onSale()}
        settings={{ ...PRODUCT_PAGE_DEFAULTS, showDiscountChip: false }}
      />
    );

    await waitFor(() => expect(container.querySelector('h1')).toBeTruthy());
    expect(container.querySelector('.pp-chip[data-tone="off"]')).toBeNull();
  });

  it('prints no chips at all when the limit is zero', async () => {
    const { container } = render(
      <ProductDetails
        product={makeProduct({ is_out_of_stock: true })}
        settings={{ ...PRODUCT_PAGE_DEFAULTS, badgesMax: 0 }}
      />
    );

    await waitFor(() => expect(container.querySelector('h1')).toBeTruthy());
    expect(container.querySelectorAll('.pp-chip')).toHaveLength(0);
  });
});

describe('ProductDetails branch availability', () => {
  afterEach(() => {
    delete (window as unknown as { salla?: unknown }).salla;
  });

  it('is a real button that opens the availability sheet', async () => {
    const dispatch = vi.fn();
    (window as unknown as { salla: unknown }).salla = { event: { dispatch } };

    const { container } = render(
      <ProductDetails product={makeProduct({ show_availability: true })} />
    );

    const button = await waitFor(() => {
      const el = container.querySelector('.pp-availability');
      expect(el).toBeTruthy();
      return el as HTMLButtonElement;
    });

    // Not an `<a href="#!">` — a link that navigates nowhere is a dead control.
    expect(button.tagName).toBe('BUTTON');
    button.click();
    expect(dispatch).toHaveBeenCalledWith('scopes::open', {
      mode: 'availability',
      product_id: String(266863684),
    });
  });
});
