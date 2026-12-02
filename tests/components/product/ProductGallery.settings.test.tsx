import { useEffect, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, act, fireEvent } from '@testing-library/react';
import type { Product } from '@salla.sa/twilight-theme-engine/types';
import { ProductGallery } from '../../../app/components/product/ProductGallery';
import { PRODUCT_PAGE_DEFAULTS } from '../../../app/lib/productPageSettings';

/* The slider mock keeps the two events the gallery listens to, so a test can
   move the active slide the way Swiper does. */
const slider = vi.hoisted(() => ({
  onSlideChange: null as ((event: { detail: unknown }) => void) | null,
}));

vi.mock('@salla.sa/twilight-theme-engine/providers', () => ({
  useTwilight: () => ({ theme: { settings: {} } }),
}));

vi.mock('@salla.sa/twilight-theme-engine/i18n', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => (fallback ?? key).replace(/\{n\}|\{total\}/g, ''),
  }),
}));

vi.mock('@salla.sa/twilight-components-react/slider', () => ({
  SallaSlider: ({
    children,
    onAfterInit,
    onSlideChange,
  }: {
    children?: ReactNode;
    onAfterInit?: () => void;
    onSlideChange?: (event: { detail: unknown }) => void;
  }) => {
    useEffect(() => onAfterInit?.(), [onAfterInit]);
    slider.onSlideChange = onSlideChange ?? null;
    return <div>{children}</div>;
  },
}));

vi.mock('@salla.sa/twilight-components-react/social-share', () => ({
  SallaSocialShare: () => null,
  SallaSocialShareCore: () => null,
}));

const images = [1, 2, 3, 4].map((id) => ({
  id,
  url: `https://cdn.test/${id}.webp`,
  video_url: null,
  video_type: null,
  type: 'image',
}));

const product = { id: 90173339, name: 'Course', images } as unknown as Product;

const counter = (container: HTMLElement) => container.querySelector('.product-gallery__counter');
const thumbs = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[slot="thumbs"] > div')];

beforeEach(() => {
  slider.onSlideChange = null;
  (window as unknown as { salla: unknown }).salla = {
    event: { on: vi.fn(), off: vi.fn() },
    storage: { get: vi.fn(() => []) },
    wishlist: { event: { onAdded: vi.fn(), onRemoved: vi.fn() } },
  };
});

describe('ProductGallery counter', () => {
  it('starts on 1 and follows the slide Swiper reports', async () => {
    const { container } = render(<ProductGallery product={product} />);

    await waitFor(() => expect(counter(container)?.textContent).toContain('1'));

    act(() => slider.onSlideChange?.({ detail: { realIndex: 2 } }));

    await waitFor(() => expect(counter(container)?.textContent).toBe('3/4'));
  });

  it('never prints more than the number of images', async () => {
    const { container } = render(<ProductGallery product={product} />);
    await waitFor(() => expect(counter(container)).toBeTruthy());

    act(() => slider.onSlideChange?.({ detail: { realIndex: 99 } }));

    await waitFor(() => expect(counter(container)?.textContent).toBe('4/4'));
  });

  it('is dropped when the merchant turned it off', async () => {
    const { container } = render(
      <ProductGallery
        product={product}
        settings={{ ...PRODUCT_PAGE_DEFAULTS, galleryCounter: false }}
      />
    );

    await waitFor(() => expect(container.querySelector('.product-gallery')).toBeTruthy());
    expect(counter(container)).toBeNull();
  });

  it('is dropped for a product with a single image', async () => {
    const single = { ...product, images: [images[0]] } as unknown as Product;
    const { container } = render(<ProductGallery product={single} />);

    await waitFor(() => expect(container.querySelector('.product-gallery')).toBeTruthy());
    expect(counter(container)).toBeNull();
  });

  it('stays out of the accessibility tree — it restates what the thumbs already say', async () => {
    const { container } = render(<ProductGallery product={product} />);

    await waitFor(() => expect(counter(container)?.getAttribute('aria-hidden')).toBe('true'));
  });

  /* Anchored to the gallery wrapper it sat *under* the thumbnail strip (12px
     above the strip's own bottom edge, i.e. off the photo), and in `side` mode
     the strip moves away from the stage entirely. It has to be a child of the
     stage to ride the image. */
  it('is anchored to the image stage, not to the gallery wrapper', async () => {
    const { container } = render(<ProductGallery product={product} />);

    await waitFor(() => expect(counter(container)).toBeTruthy());

    const stage = container.querySelector('.product-gallery__stage');
    expect(stage?.contains(counter(container))).toBe(true);
  });
});

describe('ProductGallery layouts', () => {
  it('prints the thumb strip under the image by default', async () => {
    const { container } = render(<ProductGallery product={product} />);

    await waitFor(() =>
      expect(container.querySelector('.product-gallery')?.getAttribute('data-gallery')).toBe(
        'under'
      )
    );
    expect(container.querySelector('[slot="thumbs"]')).toBeTruthy();
    expect(container.querySelector('.product-gallery__rail')).toBeNull();
  });

  it('replaces the strip with the theme rail in `side`, and hides the strip', async () => {
    const { container } = render(
      <ProductGallery product={product} settings={{ ...PRODUCT_PAGE_DEFAULTS, galleryLayout: 'side' }} />
    );

    await waitFor(() => expect(container.querySelectorAll('.product-gallery__rail-btn')).toHaveLength(4));
    const strip = container.querySelector('[slot="thumbs"]');
    expect(strip?.className).toContain('hidden');
    // Both thumb sets are never announced: the strip is decoration now.
    expect(strip?.getAttribute('aria-hidden')).toBe('true');
  });

  it('marks the rail button of the slide on screen', async () => {
    const { container } = render(
      <ProductGallery product={product} settings={{ ...PRODUCT_PAGE_DEFAULTS, galleryLayout: 'side' }} />
    );

    const buttons = () => [
      ...container.querySelectorAll<HTMLButtonElement>('.product-gallery__rail-btn'),
    ];
    await waitFor(() => expect(buttons()[0].getAttribute('aria-current')).toBe('true'));

    act(() => slider.onSlideChange?.({ detail: { realIndex: 1 } }));

    await waitFor(() => expect(buttons()[1].getAttribute('aria-current')).toBe('true'));
    expect(buttons()[0].getAttribute('aria-current')).toBeNull();
  });

  it('drops every thumbnail in `dots`', async () => {
    const { container } = render(
      <ProductGallery product={product} settings={{ ...PRODUCT_PAGE_DEFAULTS, galleryLayout: 'dots' }} />
    );

    await waitFor(() => expect(container.querySelector('.product-gallery')).toBeTruthy());
    expect(container.querySelector('[slot="thumbs"]')).toBeNull();
    expect(container.querySelector('.product-gallery__rail')).toBeNull();
  });
});

/* A colour / thumbnail option can carry its own photo. The options component
   owns the selection and announces it on `salla.event`; the gallery only
   mirrors it, and only when the picture IS one of this product's images. */
describe('ProductGallery option images', () => {
  const optionHandler = () => {
    const on = (window as unknown as { salla: { event: { on: ReturnType<typeof vi.fn> } } })
      .salla.event.on;
    const call = on.mock.calls.find(([name]) => name === 'product-options::change');
    return call?.[1] as ((event: unknown) => void) | undefined;
  };

  it('switches to the photo the chosen option points at', async () => {
    const { container } = render(<ProductGallery product={product} />);
    await waitFor(() => expect(optionHandler()).toBeTruthy());

    act(() => optionHandler()?.({ detail: { detail: { image: 'https://cdn.test/3.webp' } } }));

    await waitFor(() => expect(counter(container)?.textContent).toBe('3/4'));
  });

  it('matches the same asset across a query string', async () => {
    const { container } = render(<ProductGallery product={product} />);
    await waitFor(() => expect(optionHandler()).toBeTruthy());

    act(() => optionHandler()?.({ detail: { detail: { image: 'https://cdn.test/2.webp?v=2' } } }));

    await waitFor(() => expect(counter(container)?.textContent).toBe('2/4'));
  });

  it('leaves the gallery alone when the option image is not in it', async () => {
    const { container } = render(<ProductGallery product={product} />);
    await waitFor(() => expect(optionHandler()).toBeTruthy());
    await waitFor(() => expect(counter(container)?.textContent).toBe('1/4'));

    act(() => optionHandler()?.({ detail: { detail: { image: 'https://cdn.test/other.webp' } } }));

    await waitFor(() => expect(counter(container)?.textContent).toBe('1/4'));
  });

  it('ignores a colour hex and an empty payload', async () => {
    const { container } = render(<ProductGallery product={product} />);
    await waitFor(() => expect(optionHandler()).toBeTruthy());

    act(() => optionHandler()?.({ detail: { detail: { image: '#c0392b' } } }));
    act(() => optionHandler()?.({ detail: {} }));

    await waitFor(() => expect(counter(container)?.textContent).toBe('1/4'));
  });

  it('unsubscribes with the same handler on unmount', async () => {
    const { unmount } = render(<ProductGallery product={product} />);
    await waitFor(() => expect(optionHandler()).toBeTruthy());

    unmount();

    const off = (window as unknown as { salla: { event: { off: ReturnType<typeof vi.fn> } } })
      .salla.event.off;
    const call = off.mock.calls.find(([name]) => name === 'product-options::change');
    expect(call?.[1]).toBe(optionHandler());
  });
});

describe('ProductGallery thumbnails', () => {
  it('makes each thumb a keyboard-reachable control with its own name', async () => {
    const { container } = render(<ProductGallery product={product} />);

    const first = await waitFor(() => {
      const el = thumbs(container)[0];
      expect(el).toBeTruthy();
      return el;
    });

    expect(first.getAttribute('role')).toBe('button');
    expect(first.getAttribute('tabindex')).toBe('0');
    expect(first.getAttribute('aria-label')).toBeTruthy();
  });

  it('forwards Enter to the click Swiper listens for', async () => {
    const { container } = render(<ProductGallery product={product} />);
    const first = await waitFor(() => thumbs(container)[0]);

    const onClick = vi.fn();
    first.addEventListener('click', onClick);
    fireEvent.keyDown(first, { key: 'Enter' });

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not compete with the main image for bandwidth', async () => {
    const { container } = render(<ProductGallery product={product} />);

    const thumbImages = await waitFor(() => {
      const list = [...container.querySelectorAll<HTMLImageElement>('[slot="thumbs"] img')];
      expect(list.length).toBeGreaterThan(0);
      return list;
    });

    expect(thumbImages.every((img) => img.getAttribute('loading') === 'lazy')).toBe(true);
  });
});
