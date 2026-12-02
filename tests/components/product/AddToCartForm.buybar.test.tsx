import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { AddToCartForm } from '../../../app/components/product/AddToCartForm';

/* A controllable observer: the buy bar must stay in flow on first paint and
   only float once it has scrolled off the *top*, so both halves of that rule
   are exercised here. */
const observers = vi.hoisted(() => ({ callbacks: [] as IntersectionObserverCallback[] }));

vi.mock('@salla.sa/twilight-theme-engine/i18n', () => ({
  useTranslation: () => ({
    locale: 'ar',
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

vi.mock('@salla.sa/twilight-theme-engine/providers', () => ({
  useTwilight: () => ({ store: { settings: {} } }),
}));

vi.mock('@salla.sa/twilight-theme-engine/hooks/useMoney', () => ({
  useMoney: () => ({ format: (n: unknown) => `${n}`, parse: Number, isValid: () => true }),
}));

beforeAll(() => {
  class Observer {
    constructor(cb: IntersectionObserverCallback) {
      observers.callbacks.push(cb);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  window.IntersectionObserver = Observer as unknown as typeof IntersectionObserver;
  class Resize {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver = Resize as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  observers.callbacks.length = 0;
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

const bar = (container: HTMLElement) => container.querySelector('.sticky-product-bar');

/** Report the observed slot as off screen, either above or below the viewport. */
const scrollTo = (top: number, intersecting = false) => {
  act(() => {
    for (const cb of observers.callbacks) {
      cb(
        [
          {
            isIntersecting: intersecting,
            intersectionRatio: intersecting ? 1 : 0,
            target: document.createElement('div'),
            boundingClientRect: { top } as DOMRect,
          } as unknown as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver
      );
    }
  });
};

describe('AddToCartForm buy bar', () => {
  it('stays in the page until the buy area has scrolled off the top', async () => {
    const { container } = render(
      <AddToCartForm product={makeProduct()} stickyAddToCart />
    );

    await waitFor(() => expect(bar(container)).toBeTruthy());
    // First paint: the bar is below the fold, which is not "floating".
    expect(bar(container)?.getAttribute('data-floating')).toBe('0');

    scrollTo(900);
    await waitFor(() => expect(bar(container)?.getAttribute('data-floating')).toBe('0'));
  });

  it('floats once the buy area is above the viewport', async () => {
    const { container } = render(<AddToCartForm product={makeProduct()} stickyAddToCart />);
    await waitFor(() => expect(bar(container)).toBeTruthy());

    scrollTo(-120);

    await waitFor(() => expect(bar(container)?.getAttribute('data-floating')).toBe('1'));
  });

  it('returns to the page when the buy area comes back into view', async () => {
    const { container } = render(<AddToCartForm product={makeProduct()} stickyAddToCart />);
    await waitFor(() => expect(bar(container)).toBeTruthy());

    scrollTo(-120);
    await waitFor(() => expect(bar(container)?.getAttribute('data-floating')).toBe('1'));

    scrollTo(40, true);

    await waitFor(() => expect(bar(container)?.getAttribute('data-floating')).toBe('0'));
  });

  it('publishes the bar height so the slot can hold its space open', async () => {
    const { container } = render(<AddToCartForm product={makeProduct()} stickyAddToCart />);
    await waitFor(() => expect(bar(container)).toBeTruthy());

    await waitFor(() =>
      expect(document.documentElement.style.getPropertyValue('--bar-h')).toMatch(/px$/)
    );
  });

  it('prints the live variant price instead of the loader price', async () => {
    const { container } = render(
      <AddToCartForm
        product={makeProduct({ price: 500, starting_price: 500 })}
        live={{ price: 275, regular: 500, onSale: true, base: 275 }}
      />
    );

    await waitFor(() => expect(container.querySelector('.total-price')?.textContent).toContain('275'));
    expect(container.querySelector('.before-price')?.textContent).toContain('500');
  });

  it('keeps the price on the normal row when the live variant is not discounted', async () => {
    const { container } = render(
      <AddToCartForm
        product={makeProduct({ price: 500, starting_price: 500 })}
        live={{ price: 300, regular: null, onSale: false, base: 300 }}
      />
    );

    await waitFor(() => expect(container.querySelector('.total-price')?.textContent).toContain('300'));
    // The struck row is the hidden one — no "was" price for a variant that is
    // not on sale, even though the payload carries a higher `regular_price`.
    expect(container.querySelector('.price_is_on_sale')?.className).toContain('hidden');
    expect(container.querySelector('.starting-or-normal-price')?.className).not.toContain('hidden');
  });
});
