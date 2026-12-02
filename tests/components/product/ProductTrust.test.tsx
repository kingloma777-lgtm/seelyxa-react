import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { ProductTrust } from '../../../app/components/product/ProductTrust';

vi.mock('@salla.sa/twilight-theme-engine/i18n', () => ({
  useTranslation: () => ({
    locale: 'ar',
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}));

const makeProduct = (overrides: Partial<Product> = {}): Product =>
  ({
    id: 1,
    name: 'Product',
    price: 100,
    regular_price: 100,
    sale_price: 0,
    is_on_sale: false,
    ...overrides,
  }) as Product;

const rows = (container: HTMLElement) =>
  [...container.querySelectorAll('.pp-trust__row')].map((row) => row.textContent);

describe('ProductTrust', () => {
  it('always states availability, and nothing it cannot back with a field', () => {
    const { container } = render(<ProductTrust product={makeProduct()} />);

    expect(rows(container)).toHaveLength(1);
    expect(container.textContent).toContain('متوفر للطلب الآن');
    // No delivery window, no warranty, no return policy — Salla sends none of them.
    expect(container.textContent).not.toMatch(/أيام|ضمان|إرجاع/);
  });

  it('adds a shipping row only when the product is actually shipped', () => {
    const { container } = render(<ProductTrust product={makeProduct({ supports_delivery: true })} />);

    expect(rows(container).some((text) => text?.includes('الشحن والتوصيل'))).toBe(true);
  });

  it('adds a pickup row only when the store offers it', () => {
    const { container } = render(<ProductTrust product={makeProduct({ supports_pickup: true })} />);

    expect(rows(container).some((text) => text?.includes('الاستلام من الفرع'))).toBe(true);
  });

  it('marks the availability row as out when the store says so', () => {
    const { container } = render(<ProductTrust product={makeProduct({ is_out_of_stock: true })} />);

    expect(container.querySelector('.pp-trust__row[data-state="out"]')).toBeTruthy();
  });

  it('prints only the payment methods it can name', () => {
    const { container } = render(
      <ProductTrust product={makeProduct()} payments={['mada', 'cod', 'not_a_gateway']} />
    );

    const chips = [...container.querySelectorAll('.pp-trust__pay-chip')].map((c) => c.textContent);
    expect(chips).toEqual(['مدى', 'الدفع عند الاستلام']);
  });

  it('drops the payment block entirely when no gateway is known', () => {
    const { container } = render(
      <ProductTrust product={makeProduct()} payments={['not_a_gateway']} />
    );

    expect(container.querySelector('.pp-trust__pay')).toBeNull();
  });
});
