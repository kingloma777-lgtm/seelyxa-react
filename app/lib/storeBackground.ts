import { isCssColor, isCssUrl } from './cssColor';
import { parseSlideVideo, youtubeEmbedUrl } from './slideVideo';

/**
 * The page background as a SYSTEM, not a colour.
 *
 * Salla's theme settings have no background field at all (`THEME-SETTINGS.md`),
 * so everything here is the theme's own. The design constraint that shapes the
 * whole module:
 *
 *   **A background type is not a parameter of one mechanism.** A flat colour is
 *   a `background-color`; a gradient or a pattern is a composed
 *   `background-image`; an image adds size/position/repeat; a video needs a
 *   real `<video>` element; a scroll-scrubbed video needs a frame clock. They
 *   share a layer and nothing else.
 *
 * This module owns the DATA and the COMPOSITION (which CSS string a choice
 * produces). It owns no DOM and no variables: `storeSettings.ts` reads the
 * fields and turns the result into `--gs-bg-*`, the stylesheet resolves the two
 * modes, and `StoreBackground.tsx` renders the one type that needs an element.
 */

export type BgType = 'theme' | 'solid' | 'gradient' | 'image' | 'video' | 'scroll' | 'pattern';
export type BgSize = 'cover' | 'contain' | 'auto';
export type BgPosition = 'center' | 'top' | 'bottom' | 'left' | 'right';
export type BgRepeat = 'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y';
export type BgOverlay = 'none' | 'soft' | 'medium' | 'strong';
export type BgPattern = 'dots' | 'grid' | 'lines' | 'linen' | 'grain';
export type BgDevices = 'all' | 'desktop';

export interface BackgroundSettings {
  type: BgType;
  solid: { day: string; night: string };
  gradient: { angle: number; from: string; to: string };
  image: { src: string; size: BgSize; position: BgPosition; repeat: BgRepeat; overlay: BgOverlay };
  video: { src: string; poster: string; devices: BgDevices; overlay: BgOverlay };
  scroll: { src: string; poster: string };
  pattern: { kind: BgPattern; color: string; scale: number; opacity: number };
}

/**
 * The night canvas and the night ink, as literals.
 *
 * They are the exact values `01-settings/global.scss` ships for `html.dark`, and
 * they are used for ONE thing: deriving a night face for the types that have a
 * single definition (a gradient's stops, a pattern's ink). Deriving beats a
 * second colour field here — a gradient with a separate night definition is six
 * more fields for a decision the merchant does not want to make twice.
 *
 * `token-contract.test.ts` already fails if these drift from the palette.
 */
const NIGHT_CANVAS = '#0b0e14';
const NIGHT_INK = '#f2f3f5';

export const BACKGROUND_DEFAULTS: BackgroundSettings = {
  type: 'theme',
  /* The theme's own canvas. Choosing "solid" without touching the colour is
     therefore a no-op, which is what a default has to be. */
  solid: { day: '#ffffff', night: NIGHT_CANVAS },
  /* The reference store's ivory. A gradient that starts from the shipped paper
     is a gradient the merchant can judge, not a black box. */
  gradient: { angle: 160, from: '#faf7f2', to: '#eee6d7' },
  image: { src: '', size: 'cover', position: 'center', repeat: 'no-repeat', overlay: 'soft' },
  video: { src: '', poster: '', devices: 'all', overlay: 'medium' },
  scroll: { src: '', poster: '' },
  pattern: { kind: 'dots', color: '#2b2620', scale: 22, opacity: 8 },
};

/** The scrim each overlay choice paints over the media. */
const OVERLAY_ALPHA: Record<BgOverlay, number> = {
  none: 0,
  soft: 0.28,
  medium: 0.46,
  strong: 0.66,
};

/** At night a media background needs a heavier veil: the page behind it is
 *  dark, so the same alpha no longer separates text from image. Capped so a
 *  "strong" night veil does not become an opaque sheet. */
const NIGHT_EXTRA = 0.18;

/** A stop pulled into the night canvas. 16% is the same ratio the block
 *  background already uses at night (`html.dark :where(.selia)`), so a merchant
 *  sees one night rule, not two. */
const nightStop = (colour: string): string =>
  `color-mix(in srgb, ${colour} 16%, ${NIGHT_CANVAS})`;

/** A pattern's ink pulled toward the night ink instead: a hairline mixed into a
 *  dark canvas disappears, which would read as "the pattern turned off". */
const nightInk = (colour: string): string =>
  `color-mix(in srgb, ${colour} 55%, ${NIGHT_INK})`;

/** `#2b2620` at 8% — the ink with the merchant's opacity applied. */
const withAlpha = (colour: string, opacity: number): string =>
  `color-mix(in srgb, ${colour} ${Math.min(100, Math.max(0, opacity))}%, transparent)`;

/** An SVG turbulence tile, inline. No network request, no uploaded asset, and
 *  the same bytes on every render — a "texture" a merchant can pick without
 *  owning a texture file. */
const GRAIN_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E\")";

export interface BgLayer {
  /** `background-image` for each mode. */
  image: string;
  imageNight: string;
  size: string;
  position: string;
  repeat: string;
  /** The veil painted between the media and the page content. */
  scrim: string;
  scrimNight: string;
  /** Set only for the two types that need an element. */
  video: {
    /** A file the browser plays itself. Empty when `embed` is set. */
    src: string;
    /** A player URL for a host that serves a page, not a file (YouTube). */
    embed: string;
    poster: string;
    scrub: boolean;
  } | null;
}

/** Types that paint through the layer (everything except the flat colour). */
export function isLayerType(type: BgType): boolean {
  return type === 'gradient' || type === 'image' || type === 'video' || type === 'scroll' || type === 'pattern';
}

/** Types whose media is a `<video>` element. */
export function isVideoType(type: BgType): type is 'video' | 'scroll' {
  return type === 'video' || type === 'scroll';
}

/**
 * A pasted link that is missing its scheme.
 *
 * `www.youtube.com/watch?v=…` and `cdn.example.com/clip.mp4` are what a merchant
 * copies out of an address bar or a CDN panel, and `new URL()` refuses both — so
 * the value was dropped and the field looked dead. Prefixing `https://` is safe:
 * whatever comes back still has to survive `parseSlideVideo`, which accepts only
 * http(s), so a scheme-less `javascript:` cannot sneak through this.
 */
const withScheme = (value: string): string => {
  const text = value.trim();
  if (!text) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text; // already has a scheme
  if (text.startsWith('//')) return `https:${text}`; // protocol-relative
  if (text.startsWith('/')) return text; // site-relative (the dev preview upload)
  return `https://${text}`;
};

/** A repeating gradient needs its cycle in pixels: `100%` inside
 *  `repeating-linear-gradient` means "one full gradient box", which collapses
 *  the pattern to a single hairline at the top of the page. */
const patternImage = (kind: BgPattern, ink: string, tile: number): string => {
  switch (kind) {
    case 'grid':
      return `linear-gradient(${ink} 1px, transparent 1px), linear-gradient(90deg, ${ink} 1px, transparent 1px)`;
    case 'lines':
      return `repeating-linear-gradient(45deg, ${ink} 0 1px, transparent 1px ${tile}px)`;
    case 'linen':
      return `repeating-linear-gradient(0deg, ${ink} 0 1px, transparent 1px ${tile}px), repeating-linear-gradient(90deg, ${ink} 0 1px, transparent 1px ${tile}px)`;
    case 'grain':
      return GRAIN_URI;
    case 'dots':
    default:
      return `radial-gradient(${ink} 1.5px, transparent 1.6px)`;
  }
};

/**
 * The layer for the chosen type, or `null` when the choice paints nothing
 * (the flat colour is the canvas itself, not a layer).
 *
 * Every string is composed HERE and nowhere else: the stylesheet receives a
 * finished `background-image`, so there is no second place where a stop, a
 * pattern or a URL is assembled and no copy to drift.
 */
export function backgroundLayer(bg: BackgroundSettings): BgLayer | null {
  const scrim = (overlay: BgOverlay, extra = 0): string => {
    const alpha = OVERLAY_ALPHA[overlay];
    if (!alpha) return 'transparent';
    return `rgb(0 0 0 / ${Math.min(0.85, alpha + extra).toFixed(2)})`;
  };

  switch (bg.type) {
    case 'gradient': {
      const { angle, from, to } = bg.gradient;
      const a = isCssColor(from) ? from.trim() : BACKGROUND_DEFAULTS.gradient.from;
      const b = isCssColor(to) ? to.trim() : BACKGROUND_DEFAULTS.gradient.to;
      const deg = Number.isFinite(angle) ? angle : BACKGROUND_DEFAULTS.gradient.angle;
      return {
        image: `linear-gradient(${deg}deg, ${a} 0%, ${b} 100%)`,
        imageNight: `linear-gradient(${deg}deg, ${nightStop(a)} 0%, ${nightStop(b)} 100%)`,
        size: 'cover',
        position: 'center',
        repeat: 'no-repeat',
        scrim: 'transparent',
        scrimNight: 'transparent',
        video: null,
      };
    }

    case 'pattern': {
      const { kind, color, scale, opacity } = bg.pattern;
      const base = isCssColor(color) ? color.trim() : BACKGROUND_DEFAULTS.pattern.color;
      const ink = withAlpha(base, opacity);
      const inkNight = withAlpha(nightInk(base), opacity);
      const tile = Math.max(6, Math.min(120, Number.isFinite(scale) ? scale : 22));
      return {
        image: patternImage(kind, ink, tile),
        imageNight: patternImage(kind, inkNight, tile),
        size: `${tile}px ${tile}px`,
        position: 'center',
        repeat: 'repeat',
        scrim: 'transparent',
        scrimNight: 'transparent',
        video: null,
      };
    }

    case 'image': {
      const { src, size, position, repeat, overlay } = bg.image;
      if (!isCssUrl(src)) return null;
      const url = `url("${src.trim()}")`;
      return {
        image: url,
        imageNight: url,
        size,
        position,
        repeat,
        scrim: scrim(overlay),
        scrimNight: scrim(overlay, NIGHT_EXTRA),
        video: null,
      };
    }

    case 'video':
    case 'scroll': {
      const src = bg.type === 'video' ? bg.video.src : bg.scroll.src;
      const poster = bg.type === 'video' ? bg.video.poster : bg.scroll.poster;
      const overlay: BgOverlay = bg.type === 'video' ? bg.video.overlay : 'medium';

      /* A YOUTUBE LINK IS NOT A VIDEO FILE
         ----------------------------------
         `www.youtube.com/watch?v=…` is an HTML page. Two things went wrong
         before this: without a scheme the whole value failed `isCssUrl` and the
         layer came back `null` — no element, no attribute, no variables, so the
         merchant's choice produced literally nothing and said nothing; with
         `https://` it passed and became `<video src="…youtube.com/watch…">`,
         which no browser can decode, so the field looked accepted and never
         played.

         The theme already answers this for slides: `parseSlideVideo` reads a
         YouTube link into an id, and `youtubeEmbedUrl` builds the muted,
         looping, chrome-less player this background needs. The background was
         simply the one caller that never asked. */
      const normalised = withScheme(src);
      const parsed = normalised.startsWith('/')
        ? isCssUrl(normalised)
          ? ({ kind: 'file', src: normalised } as const)
          : null
        : parseSlideVideo(normalised);
      if (!parsed) return null;

      /* The poster is the LAYER's image, not the video's attribute: it has to
         keep painting when the video is hidden for reduced motion, when the
         browser refuses to autoplay, and during the seconds before the first
         frame arrives. An `<video poster>` disappears with the element. */
      const still = isCssUrl(poster) ? `url("${poster.trim()}")` : 'none';
      return {
        image: still,
        imageNight: still,
        size: 'cover',
        position: 'center',
        repeat: 'no-repeat',
        scrim: scrim(overlay),
        scrimNight: scrim(overlay, NIGHT_EXTRA),
        video: {
          src: parsed.kind === 'file' ? parsed.src : '',
          embed: parsed.kind === 'youtube' ? youtubeEmbedUrl(parsed.id) : '',
          poster: isCssUrl(poster) ? poster.trim() : '',
          /* A player owns its own timeline, so an embed can never be scrubbed.
             The scroll type falls back to playing it as a loop rather than
             painting a still frame that never moves. */
          scrub: bg.type === 'scroll' && parsed.kind === 'file',
        },
      };
    }

    case 'solid':
    case 'theme':
    default:
      return null;
  }
}

/** The flat colour the canvas takes, when the type is a flat colour. */
export function backgroundCanvas(bg: BackgroundSettings): { day: string; night: string } | null {
  if (bg.type !== 'solid') return null;
  const day = isCssColor(bg.solid.day) ? bg.solid.day.trim() : BACKGROUND_DEFAULTS.solid.day;
  const night = isCssColor(bg.solid.night) ? bg.solid.night.trim() : BACKGROUND_DEFAULTS.solid.night;
  return { day, night };
}

/**
 * The `data-` attributes the layer needs on `<html>`.
 *
 * `data-bg-media` also does the structural job nobody would guess: `.app-inner`
 * is painted `bg-white`, so ANY media background is invisible until that sheet
 * becomes transparent. The attribute is the switch, and it is emitted only when
 * a media type is actually chosen — an untouched store keeps its opaque shell
 * byte for byte.
 */
export function backgroundAttributes(bg: BackgroundSettings): Record<string, string> {
  const attrs: Record<string, string> = {};
  /* A type whose media is not usable yet (an image field the merchant has not
     filled) must not flip the shell transparent: that would leave a store with
     an empty layer and a see-through page. The layer is the condition. */
  if (isLayerType(bg.type) && backgroundLayer(bg)) attrs['data-bg-media'] = bg.type;
  return attrs;
}
