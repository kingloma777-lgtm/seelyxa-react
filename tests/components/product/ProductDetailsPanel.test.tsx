import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { ProductDetailsPanel } from '../../../app/components/product/ProductDetailsPanel';

vi.mock('@salla.sa/twilight-theme-engine/i18n', () => ({
  useTranslation: () => ({
    locale: 'ar',
    t: (key: string, fallback?: string) => fallback ?? key,
  }),
}));

vi.mock('@salla.sa/twilight-theme-engine/hooks', () => ({
  HookSlot: ({ name }: { name: string }) => <div data-hook-slot={name} />,
}));

// The spec table is a web component that never upgrades in jsdom.
vi.mock('../../../app/components/product/ProductMetadata', () => ({
  ProductMetadata: () => <div data-testid="metadata" />,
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

const description =
  '<p>Intro</p><iframe class="ql-video" src="https://www.youtube.com/embed/x"></iframe>' +
  '<iframe loading="eager" src="https://maps.test/embed"></iframe>' +
  '<iframe loading = "eager" src="https://maps.test/spaced"></iframe>' +
  '<iframe title="A > B" loading="eager" src="https://maps.test/quoted"></iframe>' +
  '<iframe title="no loading=here" src="https://player.vimeo.com/video/1"></iframe>';

describe('ProductDetailsPanel presence', () => {
  it('renders nothing when the product has neither a description nor specs', () => {
    const { container } = render(<ProductDetailsPanel product={makeProduct()} mode="accordion" />);

    expect(container.querySelector('.pp-details')).toBeNull();
  });

  it('renders only the description when there are no specs', async () => {
    const { container } = render(
      <ProductDetailsPanel product={makeProduct({ description: '<p>Hello</p>' })} mode="tabs" />
    );

    await waitFor(() => expect(container.querySelector('.pp-details')).toBeTruthy());
    // One block means no tabs — a single tab is not a choice.
    expect(container.querySelector('.pp-tabs')).toBeNull();
    expect(container.textContent).toContain('Hello');
  });
});

describe('ProductDetailsPanel hooks', () => {
  it('renders the description hook exactly once, inside the reading section', async () => {
    const { container } = render(
      <ProductDetailsPanel product={makeProduct({ description: '<p>Hello</p>' })} mode="accordion" />
    );

    await waitFor(() =>
      expect(container.querySelectorAll('[data-hook-slot="product:single.description"]')).toHaveLength(1)
    );
  });
});

describe('ProductDetailsPanel description embeds', () => {
  it('loads iframes lazily unless the merchant set their own loading', async () => {
    const { container } = render(
      <ProductDetailsPanel product={makeProduct({ description })} mode="accordion" />
    );

    const frames = () => [...container.querySelectorAll('.product__description iframe')];
    await waitFor(() => expect(frames()).toHaveLength(5));
    expect(frames().map((frame) => frame.getAttribute('loading'))).toEqual([
      'lazy',
      'eager',
      'eager',
      'eager',
      'lazy',
    ]);
  });
});

describe('ProductDetailsPanel accordion mode', () => {
  it('stacks both blocks with a heading each, and no tablist', async () => {
    const { container } = render(
      <ProductDetailsPanel product={makeProduct({ description: '<p>Hello</p>', has_metadata: true })} mode="accordion" />
    );

    await waitFor(() => expect(container.querySelectorAll('.pp-details__block')).toHaveLength(2));
    expect(container.querySelectorAll('.pp-details__title')).toHaveLength(2);
    expect(container.querySelector('.pp-tabs')).toBeNull();
    expect(container.querySelector('[data-testid="metadata"]')).toBeTruthy();
  });
});

describe('ProductDetailsPanel tabs mode', () => {
  const both = () => makeProduct({ description: '<p>Hello</p>', has_metadata: true });

  it('builds a two-tab tablist with the description selected first', async () => {
    const { container } = render(<ProductDetailsPanel product={both()} mode="tabs" />);

    const tabs = await waitFor(() => {
      const list = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      expect(list).toHaveLength(2);
      return list;
    });

    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');
    expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(2);
    // Only one panel is visible at a time.
    expect(container.querySelectorAll('[role="tabpanel"][hidden]')).toHaveLength(1);
  });

  it('switches the visible panel on click', async () => {
    const { container } = render(<ProductDetailsPanel product={both()} mode="tabs" />);
    const tabs = await waitFor(() => [
      ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ]);

    fireEvent.click(tabs[1]);

    await waitFor(() => expect(tabs[1].getAttribute('aria-selected')).toBe('true'));
    expect(container.querySelector('[data-testid="metadata"]')).toBeTruthy();
    expect(container.querySelectorAll('[role="tabpanel"][hidden]')).toHaveLength(1);
  });

  it('moves to the other tab with the arrow key that points forward', async () => {
    const { container } = render(<ProductDetailsPanel product={both()} mode="tabs" />);
    const tabs = await waitFor(() => [
      ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ]);

    // jsdom reports `direction: ltr`, so ArrowRight is "forward" here; the
    // handler mirrors that for an RTL document.
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });

    await waitFor(() => expect(tabs[1].getAttribute('aria-selected')).toBe('true'));
  });

  it('keeps one tab in the tab order at a time', async () => {
    const { container } = render(<ProductDetailsPanel product={both()} mode="tabs" />);
    const tabs = await waitFor(() => [
      ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ]);

    expect(tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['0', '-1']);
  });
});
