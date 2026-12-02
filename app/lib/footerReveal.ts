import { prefersReducedMotion } from './homeBlock';

/**
 * The footer's own entrance.
 *
 * The home-page reveal (`scrollReveal.ts`) walks `main > section > units`; the
 * footer is a sibling of `main`, so it never reaches it. Rather than teach that
 * walker a second root — its unit list would tag every `<p>` and every `<li>`
 * in the footer — this is the same idea at footer scale:
 *
 *   one IntersectionObserver on the whole footer
 *   one attribute on the footer root (`data-ft-in`)
 *   every staged element resolved by CSS (`--ft-i`, set by `:nth-child`)
 *
 * Zero per-element JavaScript, no scroll listener, no React state, and the
 * observer disconnects itself after the single reveal — the footer never
 * animates again while the visitor scrolls back up.
 *
 * The attribute is the state, not a class: React owns `className` on these
 * nodes and the footer re-renders when a widget's query resolves. An attribute
 * React never writes survives those renders — the same trap `scrollReveal`
 * documents for the home page.
 *
 * Nothing is hidden before `initFooterReveal` runs, i.e. before hydration:
 * server HTML, a JS failure, the merchant's reduce-motion switch and the OS
 * preference all leave a fully visible footer. The page can never end in a
 * blank band.
 */

/** Present while the layer is armed and the footer has not arrived yet. */
export const FT_ARMED_ATTR = 'data-ft-armed';
/** Set once, when the footer first crosses the reveal line. */
export const FT_IN_ATTR = 'data-ft-in';

export interface FooterRevealOptions {
  /** `global_enable_scroll_reveal` AND NOT the merchant's reduce-motion switch. */
  enabled?: boolean;
}

export function initFooterReveal(
  root: HTMLElement,
  { enabled = true }: FooterRevealOptions = {}
): () => void {
  if (!enabled || typeof window === 'undefined') return () => {};
  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return () => {};

  let observer: IntersectionObserver | undefined;

  const cleanup = () => {
    observer?.disconnect();
    observer = undefined;
    root.removeAttribute(FT_ARMED_ATTR);
    root.removeAttribute(FT_IN_ATTR);
  };

  /* A short page, a deep link that already lands on the footer, or a footer
     that hydrated late while the visitor was looking at it: there is nothing
     to reveal. Hiding content that is already on screen and fading it back in
     is a flash, not an entrance — so this path arms nothing at all. */
  if (root.getBoundingClientRect().top < window.innerHeight * 0.9) return cleanup;

  root.setAttribute(FT_ARMED_ATTR, '');

  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      root.setAttribute(FT_IN_ATTR, '1');
      observer?.disconnect();
      observer = undefined;
    },
    /* The home reveal's own line: a unit starts as its top crosses `top 90%`,
       so the footer begins moving while it is still a sliver at the bottom of
       the screen instead of snapping once it is fully on screen. */
    { rootMargin: '0px 0px -10% 0px', threshold: 0 }
  );
  observer.observe(root);

  return cleanup;
}
