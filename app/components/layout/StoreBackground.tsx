import { useEffect, useRef } from 'react';
import { useGlobalSettings } from '../../lib/storeSettings';
import { backgroundLayer, isLayerType } from '../../lib/storeBackground';

/**
 * The one part of the page background that needs an element.
 *
 * Everything else (a flat colour, a gradient, a pattern, a still image) is
 * painted by `01-settings/background.scss` from `--gs-bg-*`, costs no DOM and
 * no JavaScript. A video cannot: it needs a `<video>`, a play policy and, for
 * the scroll-scrubbed type, a frame clock.
 *
 * RENDERED ONLY WHEN CHOSEN
 * -------------------------
 * `null` for the four CSS types, so an untouched store ships no wrapper, no
 * listener and no request. The wrapper also carries `aria-hidden`: it is
 * decoration, and a screen reader should never announce it.
 *
 * NO REACT STATE PER FRAME
 * ------------------------
 * The scrub path writes `video.currentTime` from a `requestAnimationFrame`
 * callback and stores its numbers in refs. A `useState` here would re-render
 * the whole layout on every scroll frame — the exact cost the playbook bans.
 */
export function StoreBackground() {
  const { background, reduceMotion } = useGlobalSettings();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const layer = isLayerType(background.type) ? backgroundLayer(background) : null;
  const video = layer?.video ?? null;
  const scrub = video?.scrub ?? false;
  /* Primitives, not the object: `backgroundLayer()` builds a fresh layer on
     every render, so depending on `video` would restart playback whenever an
     unrelated context value changed. */
  const videoSrc = video?.src ?? '';
  const embedSrc = video?.embed ?? '';
  const videoPoster = video?.poster ?? '';
  const videoDevices = background.video.devices;

  /* ── the playing type ─────────────────────────────────────────────────── */
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !videoSrc || scrub) return;

    const still = () =>
      reduceMotion ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const narrow = () =>
      typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;

    if (still() || (videoDevices === 'desktop' && narrow())) return;

    /* `preload` is `none` in the markup on purpose: a background that may never
       play must not compete with the first paint. It is raised here, after
       hydration, and only for a visitor who will actually see it move. */
    el.preload = 'auto';
    el.load();
    void el.play().catch(() => {
      /* Autoplay refused (a data-saver policy, a battery mode). The poster is
         already painted underneath, so the page is complete without it. */
    });

    const onVisibility = () => {
      if (document.hidden) el.pause();
      else void el.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      el.pause();
    };
  }, [videoSrc, scrub, reduceMotion, videoDevices]);

  /* ── the scrubbed type ────────────────────────────────────────────────── */
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !videoSrc || !scrub) return;
    if (reduceMotion) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    /* MEASURED, NOT ASSUMED. `scripts/scroll-video-probe.mjs` seeks a 12s clip
       from a 240-step scroll on a 390×844 viewport with the CPU throttled 4×
       (the closest a headless browser gets to a mid-range phone): the presented
       frame lagged the scroll by 448ms at p95 and the clip fell to 17fps. On
       desktop the same clip stayed at 295ms p95 — usable, not free. So the
       scrub runs on desktop-class widths only; below 1024 the poster (which is
       the layer's own image) is what the visitor sees, in the right place.
       Widening this gate needs a new measurement, not an opinion. */
    if (window.matchMedia('(max-width: 1023px)').matches) return;

    let raf = 0;
    let wanted = 0;
    let ready = false;
    let alive = true;

    const progress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 0) return 0;
      return Math.min(1, Math.max(0, window.scrollY / max));
    };

    const apply = () => {
      raf = 0;
      if (!alive || !ready || el.seeking) return;
      if (Math.abs(el.currentTime - wanted) > 0.04) {
        try {
          el.currentTime = wanted;
        } catch {
          /* a duration the browser refuses to seek in (a live stream) */
        }
      }
    };

    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(apply);
    };

    const measure = () => {
      const duration = Number.isFinite(el.duration) ? el.duration : 0;
      /* A streamed or malformed file has no usable duration. Scrubbing it would
         pin the page to frame zero, so the poster stays instead. */
      if (duration <= 0) return;
      ready = true;
      wanted = progress() * Math.max(0, duration - 0.05);
      apply();
    };

    el.preload = 'auto';
    el.load();
    /* iOS paints nothing until the element has been "played" once, even when
       the whole point is to seek it. Muted + playsInline makes that legal. */
    void el
      .play()
      .then(() => {
        el.pause();
      })
      .catch(() => {});

    el.addEventListener('loadedmetadata', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener('loadedmetadata', measure);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [videoSrc, scrub, reduceMotion]);

  if (!layer) return null;

  return (
    <div
      className="store-bg"
      data-bg-devices={
        background.type === 'video'
          ? videoDevices
          : background.type === 'scroll'
            ? 'desktop'
            : undefined
      }
      aria-hidden="true"
    >
      {embedSrc ? (
        /* A host that serves a page rather than a file. `<video>` can never
           decode it, which is why this is an element of its own; the player
           URL is already muted, looping and chrome-less (see
           `youtubeEmbedUrl`), so it behaves like the `<video>` beside it. */
        <iframe
          className="store-bg__embed"
          src={embedSrc}
          title=""
          tabIndex={-1}
          aria-hidden="true"
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : video ? (
        <video
          ref={videoRef}
          className="store-bg__video"
          src={videoSrc}
          poster={videoPoster || undefined}
          muted
          loop={!scrub}
          playsInline
          preload="none"
          tabIndex={-1}
          disablePictureInPicture
        />
      ) : null}
      {layer.scrim !== 'transparent' ? <div className="store-bg__scrim" /> : null}
    </div>
  );
}
