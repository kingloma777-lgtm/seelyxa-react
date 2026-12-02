import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { SallaSlider } from '@salla.sa/twilight-components-react/slider';
import { useTwilight } from '@salla.sa/twilight-theme-engine/providers';
import { useTranslation } from '@salla.sa/twilight-theme-engine/i18n';
import { useWishlist } from '@salla.sa/twilight-theme-engine/hooks/useWishlist';
import { Image } from '@salla.sa/twilight-theme-engine/common';
import { isNativeApp } from '@salla.sa/twilight-theme-engine/native-app';
import type { Product, ProductImage } from '@salla.sa/twilight-theme-engine/types';
import { ArrowRightIcon } from '../icons';
import { useHydrated } from '../../hooks/useHydrated';
import type { ProductPageSettings } from '../../lib/productPageSettings';
import { PRODUCT_PAGE_DEFAULTS } from '../../lib/productPageSettings';
import { ShareTool } from './ShareTool';

export interface ProductGalleryProps {
  product: Product;
  /** The merchant's page settings. Optional so the gallery can be rendered on
   *  its own (tests, previews) — a missing value is the shipped default, which
   *  is exactly what `readProductPageSettings` returns for a store that never
   *  opened the panel. */
  settings?: ProductPageSettings;
}

type GalleryMedia = { url: string; type: 'image' | 'video' | '3d-image' };
// The engine's `SallaMobile` type lists `openGallery` only from twilight-platform #439.
type NativeGalleryBridge = {
  openGallery?: (images: ProductImage[], selected?: ProductImage) => boolean;
};

/** The slice of Swiper the theme touches. Swiper is not a dependency of this
 *  theme (it ships inside the `<salla-slider>` web component), so the two
 *  members used here are declared locally instead of importing its types. */
type GallerySwiper = {
  realIndex?: number;
  activeIndex?: number;
  slideTo?: (index: number, speed?: number) => void;
};

/* The Salla CDN's own resize steps. `sizes` describes the box the image is
   painted into — half the container beside the buy box on desktop, the full
   viewport on a phone — so the browser picks the smallest candidate that still
   covers the device pixel ratio instead of downloading the original. */
const MAIN_IMAGE_WIDTHS = [400, 600, 800, 1200, 1600] as const;
const MAIN_IMAGE_SIZES = '(min-width: 768px) 50vw, 100vw';
const THUMB_WIDTHS = [160, 240] as const;
const THUMB_SIZES = '80px';

/** `realIndex` is the slide index without Swiper's loop duplicates — the number
 *  a shopper would count. Guarded: the thumbs slider emits the same event. */
function slideIndexOf(detail: unknown): number {
  const swiper = detail as { realIndex?: number; activeIndex?: number } | null | undefined;
  const index = Number(swiper?.realIndex ?? swiper?.activeIndex ?? 0);
  return Number.isFinite(index) && index > 0 ? Math.round(index) : 0;
}

/**
 * The engine's own `mobile::gallery.open` payload from before `salla.mobile.openGallery`: a video's
 * link and a 3D model's file go in `url`, with no ids. Sent when the SDK has no `openGallery`
 * (Twilight before 2.14.569) or declines inside the app, so those stores keep the gallery they had.
 */
function legacyGalleryMedia(images: ProductImage[]): GalleryMedia[] {
  return images.flatMap<GalleryMedia>((image) => {
    if (image.three_d_image_url) return [{ url: image.three_d_image_url, type: '3d-image' }];
    if (image.video_url) return [{ url: image.video_url, type: 'video' }];
    return image.url ? [{ url: image.url, type: 'image' }] : [];
  });
}

/**
 * Theme fork of the engine `ProductGallery`.
 *
 * Differs from upstream in these ways:
 *  - the thumbnails slider runs `slidesPerView: 'auto'` (`thumbsConfig`). The
 *    theme sizes thumbs to a fixed 80px in `slider.scss`; with the engine
 *    default (`slidesPerView: 4`) Swiper lays the track out for quarter-width
 *    slides, so a product with few images left a long, mostly empty track.
 *  - the arrangement is a setting (`product_gallery_layout`): the shipped
 *    thumb strip below the image, a vertical rail beside it, or no thumbnails
 *    at all. The rail is the theme's own markup — real buttons, so it is
 *    reachable with a keyboard, which Swiper's div-based thumbs are not.
 *  - the `3/7` position counter (`product_gallery_counter`) is driven by
 *    `onSlideChange`, so it always agrees with the slide that is actually on
 *    screen — including a swipe on a phone, where no thumbnails exist.
 *  - `<SallaMetadata>` (specs table) is no longer rendered here; it moved to
 *    `ProductDetailsPanel`, so the buy column and the reading column each own
 *    exactly one instance.
 *  - the Salla app's gallery opens through `salla.mobile.openGallery` on the
 *    tapped item, as the engine does from twilight-platform #439 (not in an
 *    engine release yet).
 *
 * Upgrade notes: `FORKS.md`.
 */
export function ProductGallery({ product, settings = PRODUCT_PAGE_DEFAULTS }: ProductGalleryProps) {
  const { t } = useTranslation();
  const wishlist = useWishlist();
  const { theme } = useTwilight();
  const sliderId = `details-slider-${product.id}`;
  const objectFit = theme.settings.slider_background_size ?? 'cover';
  /* `imageZoom` gates the lightbox. Missing means ON: the field shipped
     `false` while doing nothing at all, so every stored `false` is the
     manifest default and not a decision — treating it as "off" would silently
     remove zoom from every store that never touched the panel. */
  const zoomEnabled = theme.settings.imageZoom !== false;
  const hydrated = useHydrated();
  // `onAfterInit` fires once Swiper actually finishes laying the slider out —
  // later than `hydrated` (which only means React has mounted; the slider web
  // component upgrades and initializes on its own, separate timeline).
  const [sliderReady, setSliderReady] = useState(false);
  const [active, setActive] = useState(0);

  // Twig Raed's fsLightbox; it reads `window` on import, so it loads once the slides are laid out.
  // Skipped entirely when the merchant turned zoom off — the library is ~20KB
  // and nothing on the page would open it.
  const lightboxReady = useRef(false);
  useEffect(() => {
    if (!sliderReady || !zoomEnabled) return;
    let active = true;
    import('fslightbox')
      .then(() => active && window.refreshFsLightbox?.())
      // Without it the slides stay links to the file, as on Twig before its script runs.
      .catch(() => undefined)
      .finally(() => {
        if (active) lightboxReady.current = true;
      });
    return () => {
      active = false;
    };
  }, [sliderReady, product.id, zoomEnabled]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(sliderId);
      if (!el?.parentElement) return;
      const { parentElement, nextSibling } = el;
      parentElement.removeChild(el);
      parentElement.insertBefore(el, nextSibling);
    });
    return () => cancelAnimationFrame(raf);
  }, [sliderId]);

  // The product-details API only returns `image` (singular).
  // Fall back so the main image always renders even without the full gallery array.
  const images: ProductImage[] =
    product.images && product.images.length > 0
      ? product.images
      : product.image?.url
        ? [product.image]
        : [];

  /* Read inside the option-change listener: the image list is rebuilt on every
     render, and an effect keyed on it would unsubscribe and resubscribe each
     time the page re-rendered. */
  const imagesRef = useRef(images);
  imagesRef.current = images;

  const { posterUrl, hidePoster } = useSliderPoster(images[0]);

  const hasManyImages = images.length > 1;
  const layout = settings.galleryLayout;
  const showThumbs = hasManyImages && layout !== 'dots';
  const showRail = hasManyImages && layout === 'side';

  const openNativeGallery = (selected: ProductImage) => {
    if (!isNativeApp()) return false;
    const mobile = window.salla?.mobile as
      | (NonNullable<typeof window.salla>['mobile'] & NativeGalleryBridge)
      | undefined;
    if (mobile?.openGallery?.(images, selected)) return true;
    window.salla?.event.dispatch('mobile::gallery.open', { images: legacyGalleryMedia(images) });
    return true;
  };

  /* The rail drives the engine's slider through Swiper's public API rather than
     re-implementing the slide change. `slideTo` is reached off the element
     (`<salla-slider>` keeps its instance on `.swiper`), with a click on the
     matching thumbnail as the fallback for a slider build that does not expose
     it — Swiper's own thumbs module then does the same job. */
  const goToSlide = useCallback(
    (index: number) => {
      const el = document.getElementById(sliderId) as
        | (HTMLElement & { swiper?: GallerySwiper })
        | null;
      setActive(index);
      if (el?.swiper?.slideTo) {
        el.swiper.slideTo(index);
        return;
      }
      const thumbs = el?.querySelectorAll<HTMLElement>('.s-slider-thumbs .swiper-slide');
      thumbs?.[index]?.click();
    },
    [sliderId]
  );

  /*
   * A colour / thumbnail option that carries its own photo shows it.
   *
   * The platform emits `product-options::change` on `salla.event` with
   * `{ option, detail, productId }` (documented on
   * `/web-components/salla-product-options`), and `detail.image` is the chosen
   * value's image URL — or its hex for a colour, which simply never matches a
   * gallery URL, so no type check is needed. The switch only happens when that
   * URL IS one of this product's images: an option picture we cannot place in
   * the gallery would otherwise replace the main image with something the
   * shopper cannot page through. The options component still owns the
   * selection; this only mirrors its result onto the slider.
   */
  useEffect(() => {
    const events = window.salla?.event;
    if (!sliderReady || !events?.on) return;

    const onOptionChange = (...args: unknown[]) => {
      const event = args[0] as { detail?: { detail?: { image?: string } } } | undefined;
      const url = event?.detail?.detail?.image;
      if (typeof url !== 'string' || !/^(https?:)?\/\//.test(url)) return;
      const index = imagesRef.current.findIndex((image) => sameImageUrl(image.url, url));
      if (index >= 0) goToSlide(index);
    };

    events.on('product-options::change', onOptionChange);
    return () => events.off?.('product-options::change', onOptionChange);
  }, [goToSlide, sliderReady]);

  return (
    // Sticky only when there's nothing under the slider. `top-24` clears the
    // sticky header once stuck — `md:` scoped to match `md:sticky`. Unscoped,
    // `relative` (below) made `top` apply on mobile too, visually shifting the
    // whole gallery down 96px while the content after it (ProductDetails'
    // title / tags) still flowed right where the gallery would have sat
    // unshifted — the two rendered on top of each other.
    <div className={galleryClassName(product, images[0])} data-gallery={layout}>
      {/* Mobile: a floating bar over the top of the image — back on one side,
          wishlist + share on the other. Hidden until hydrated, then slides
          down into place instead of popping in wherever the page happens to
          be mid-load. Styling: `04-components/product-page.scss`. */}
      <div className={`product-gallery__bar md:hidden${hydrated ? ' is-visible' : ''}`}>
        <button
          type="button"
          className="product-gallery__bar-btn is-back"
          onClick={() => {
            if (window.history.length > 1) window.history.back();
            else window.location.assign('/');
          }}
          aria-label={t('blocks.header.back', 'Back')}
        >
          <ArrowRightIcon aria-hidden="true" />
        </button>
        {/* Waits for the slider itself (`sliderReady`, not just `hydrated`) so
            it doesn't slide in while the images underneath are still loading. */}
        <div className={`product-gallery__bar-actions${sliderReady ? ' is-visible' : ''}`}>
          <button
            type="button"
            className={`product-gallery__bar-btn btn--wishlist ${wishlist.has(Number(product.id)) ? 'is-added' : 'not-added'}`}
            data-id={product.id}
            onClick={() => window.salla?.wishlist?.toggle?.(product.id)}
            aria-label={t('pages.products.add_to_wishlist', 'Add to wishlist')}
          >
            <i className="sicon-heart" aria-hidden="true" />
          </button>
          <ShareTool
            className="product-gallery__bar-btn"
            /* `product_card.share` rather than `blocks.header.share`: the
               latter is not in the store's dictionary, so the label fell back
               to English on an Arabic page. */
            label={t('product_card.share', 'مشاركة المنتج')}
          />
        </div>
      </div>

      <div className="product-gallery__stage">
        {showRail ? (
          <ul
            className="product-gallery__rail"
            aria-label={t('product_page.gallery', 'صور المنتج')}
          >
            {images.map((image, index) => (
              <li key={image.id ?? image.three_d_image_url ?? image.video_url ?? image.url}>
                <button
                  type="button"
                  className="product-gallery__rail-btn"
                  aria-current={index === active ? 'true' : undefined}
                  aria-label={imageLabel(t, index, images.length, image)}
                  onClick={() => goToSlide(index)}
                >
                  <Image
                    src={image.url}
                    alt=""
                    className="h-full w-full bg-gray-100"
                    aspectRatio="1/1"
                    srcSetWidths={THUMB_WIDTHS}
                    sizes={THUMB_SIZES}
                    noWrapper
                  />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <SallaSlider
          id={sliderId}
          className="details-slider rounded image-slider"
          type="thumbs"
          pagination
          loop={false}
          autoHeight
          listenToThumbnailsOption
          showThumbsControls={false}
          sliderConfig={{ watchOverflow: true, autoHeight: true }}
          thumbsConfig={{ slidesPerView: 'auto', spaceBetween: 8 }}
          onAfterInit={() => {
            setSliderReady(true);
            hidePoster();
          }}
          onSlideChange={(event) => setActive(slideIndexOf(event.detail))}
        >
          {product.promotion_title && (
            <div className="promotion-title">{product.promotion_title}</div>
          )}

          {product.calories ? (
            <div className="product-gallery__calories" aria-hidden="true">
              <b>{product.calories}</b>
              <small>{t('pages.products.calories', 'Calories')}</small>
            </div>
          ) : null}

          <div slot="items">
            {images.map((image, index) => (
              <ImageSlide
                key={image.id ?? image.three_d_image_url ?? image.video_url ?? image.url}
                image={image}
                product={product}
                index={index}
                objectFit={objectFit}
                lightboxReady={lightboxReady}
                zoomEnabled={zoomEnabled}
                onNativeOpen={openNativeGallery}
              />
            ))}
          </div>

          {showThumbs ? (
            // `hidden md:block` on the slot itself (not just the `.s-slider-thumbs`
            // wrapper Stencil renders after hydration, `04-components/slider.scss`)
            // — before hydration this content is still plain unstyled light-DOM
            // children of `salla-slider`, so it was briefly visible on mobile
            // until Stencil moved/wrapped it and the vendor-class rule could apply.
            // In `side` mode the theme's own rail replaces it: the strip stays in
            // the DOM (Swiper's thumbs module keeps syncing) but is not painted,
            // and it is marked decorative so the two thumb sets are never both
            // announced.
            <div
              slot="thumbs"
              className={layout === 'side' ? 'hidden' : 'hidden md:block'}
              {...(layout === 'side' ? { 'aria-hidden': 'true' } : {})}
            >
              {images.map((image, index) => (
                <ThumbSlide
                  key={image.id ?? image.three_d_image_url ?? image.video_url ?? image.url}
                  image={image}
                  index={index}
                  total={images.length}
                  interactive={layout !== 'side'}
                />
              ))}
            </div>
          ) : null}
        </SallaSlider>

        {posterUrl && (
          <div className="product-gallery__poster" aria-hidden="true">
            <Image
              src={posterUrl}
              alt=""
              className={`h-full w-full object-${objectFit}`}
              aspectRatio="1/1"
              priority
              noWrapper
            />
          </div>
        )}

        {/* Position counter — a quiet pill in the top trailing corner of the
            IMAGE. It lives inside the stage on purpose: anchored to the gallery
            wrapper it landed under the thumbnail strip, and anchoring it to the
            stage's BOTTOM also landed on the strip (the strip is slotted into
            `salla-slider`, so the stage's bottom edge is the strip's). The
            stage's top edge is always the image's top edge. Only when there is
            more than one image and the merchant left it on. `aria-hidden`: it
            restates the position of a control that already announces it (the
            thumbs), and a number that changes on every swipe would otherwise
            interrupt a screen reader mid-sentence. */}
        {settings.galleryCounter && hasManyImages && sliderReady ? (
          <span className="product-gallery__counter" aria-hidden="true">
            {/* The LTR direction lives on the INNER element. On the pill itself
                it would also flip the pill's own `inset-inline-end` to the
                physical right (logical insets resolve against the element's own
                writing mode), which put it on top of the promotion badge. */}
            <span className="product-gallery__counter-num">
              {Math.min(active + 1, images.length)}
              <i>/</i>
              {images.length}
            </span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** `الصورة 3 من 7` — the position of a thumbnail, for its own accessible name. */
function imageLabel(
  t: (key: string, fallback: string) => string,
  index: number,
  total: number,
  image: ProductImage
): string {
  if (image.video_url) return t('product_page.video_n', 'الفيديو {n}').replace('{n}', String(index + 1));
  if (image.three_d_image_url)
    return t('product_page.model_n', 'المجسم {n}').replace('{n}', String(index + 1));
  return t('product_page.image_of', 'الصورة {n} من {total}')
    .replace('{n}', String(index + 1))
    .replace('{total}', String(total));
}

/** Two CDN URLs for the same asset can differ by query string or size segment. */
function sameImageUrl(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const clean = (url: string) => {
    try {
      return new URL(url, 'https://x.invalid').pathname.replace(/\/+$/, '');
    } catch {
      return url.replace(/[?#].*$/, '').replace(/\/+$/, '');
    }
  };
  return clean(a) === clean(b);
}

function galleryClassName(product: Product, first: ProductImage | undefined): string {
  return [
    'product-gallery',
    first?.three_d_image_url && 'product-gallery--model',
    'sidebar relative md:top-24 w-full md:!w-2/4 rtl:ml-8 ltr:mr-8 pb-8 md:pb-16 overflow-hidden shrink-0',
    !product.has_metadata && 'md:sticky',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * SSR copy of the first image over the slider until Swiper is up. SallaSlider renders only a
 * skeleton until hydration, so the main image (the LCP) used to be requested late.
 */
function useSliderPoster(first: ProductImage | undefined) {
  const url = first?.three_d_image_url ? undefined : first?.url;
  const [shown, setShown] = useState(Boolean(url));
  const hidePoster = useCallback(() => {
    const image = new window.Image();
    image.src = url ?? '';
    // Wait for the (already cached) image to decode so the swap never flashes.
    Promise.resolve(image.decode?.())
      .catch(() => undefined)
      .then(() => setShown(false));
  }, [url]);
  return { posterUrl: shown ? url : undefined, hidePoster };
}

function ImageSlide({
  image,
  product,
  index,
  objectFit,
  lightboxReady,
  zoomEnabled,
  onNativeOpen,
}: {
  image: ProductImage;
  product: Product;
  index: number;
  objectFit: 'cover' | 'contain';
  lightboxReady: RefObject<boolean>;
  zoomEnabled: boolean;
  onNativeOpen: (image: ProductImage) => boolean;
}) {
  const [loaded, setLoaded] = useState(false);

  if (image.three_d_image_url) {
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: model-viewer is an interactive web component.
      <model-viewer
        style={{ minHeight: '500px' }}
        className="swiper-slide model-entry w-full h-full"
        loading="lazy"
        camera-controls
        touch-action="pan-y"
        auto-rotate
        poster={image.url || undefined}
        src={image.three_d_image_url}
        shadow-intensity="1"
        alt={image.alt}
        onClick={() => onNativeOpen(image)}
      ></model-viewer>
    );
  }

  const slideClass = `swiper-slide homeslider__slide ${image.video_url ? 'video-entry' : ''}`;
  const media = (
    <div className={`w-full ${loaded ? '' : 'aspect-square bg-gray-100 animate-pulse'}`}>
      <Image
        id={String(image.id)}
        src={image.url}
        alt={image.alt || product.name}
        className={`h-full w-full object-${objectFit}`}
        aspectRatio="1/1"
        priority={index === 0}
        srcSetWidths={MAIN_IMAGE_WIDTHS}
        sizes={MAIN_IMAGE_SIZES}
        noWrapper
        onLoad={() => setLoaded(true)}
      />
    </div>
  );

  /* Zoom off: the slide is not a link at all. Keeping the `<a href>` and
     swallowing the click would leave a focusable control that announces
     itself as a link and then does nothing — worse than no control. The native
     app gallery is a different surface and keeps working either way. */
  if (!zoomEnabled) {
    return (
      <div
        data-img-id={image.id}
        data-slid-index={index}
        className={slideClass}
        onClickCapture={(event) => {
          if (!onNativeOpen(image)) return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {media}
      </div>
    );
  }

  return (
    <a
      data-fslightbox={`product_${product.id}`}
      data-img-id={image.id}
      data-slid-index={index}
      {...(image.video_url ? { 'data-video-src': image.video_url } : {})}
      data-caption={image.alt}
      data-infinite="false"
      data-type={image.video_type ?? (image.video_url ? 'youtube' : 'image')}
      href={image.video_url || image.url}
      // Capture runs before fsLightbox's own `onclick`, so the native app's gallery wins.
      onClickCapture={(event) => {
        if (!onNativeOpen(image)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      // Until fsLightbox has loaded, the bare href would leave the page for the file.
      onClick={(event) => {
        if (!lightboxReady.current) event.preventDefault();
      }}
      aria-label={product.name}
      className={`${slideClass} magnify-wrapper`}
    >
      {media}
    </a>
  );
}

/**
 * One thumbnail in the engine's strip.
 *
 * Swiper's thumbs module is what actually handles the click, and it binds it
 * to the slide element — so keyboard support is added by forwarding Enter and
 * Space to a real click on that same element, rather than by a second,
 * competing handler. `priority` is deliberately not set: five eagerly fetched
 * 80px thumbnails were competing with the LCP image for bandwidth.
 */
function ThumbSlide({
  image,
  index,
  total,
  interactive,
}: {
  image: ProductImage;
  index: number;
  total: number;
  interactive: boolean;
}) {
  const { t } = useTranslation();
  const label = imageLabel(t, index, total, image);

  return (
    <div
      className={`slide--one-fourth ${image.video_url ? 'video-entry' : ''} ${image.three_d_image_url ? 'model-entry' : ''}`}
      data-caption={image.alt}
      {...(interactive
        ? {
            role: 'button',
            tabIndex: 0,
            'aria-label': label,
            onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              event.currentTarget.click();
            },
          }
        : { 'aria-hidden': 'true' as const })}
    >
      <Image
        src={image.url}
        alt=""
        className="object-cover w-full h-full bg-gray-100 rounded overflow-hidden"
        srcSetWidths={THUMB_WIDTHS}
        sizes={THUMB_SIZES}
        noWrapper
      />
    </div>
  );
}
