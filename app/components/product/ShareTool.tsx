import { SallaSocialShareCore } from '@salla.sa/twilight-components-react/social-share';
import { useHydrated } from '../../hooks/useHydrated';

/**
 * The engine's share sheet, mounted one tick after hydration.
 *
 * WHY NOT THE PLAIN EXPORT
 * ------------------------
 * `SallaSocialShare` is wrapped in `withDeferredHydration`: it renders a
 * skeleton circle and swaps the real element in when an IntersectionObserver
 * reports it in view. Inside the gallery bar and the buy-box tools row that
 * swap never came, so the control stayed an empty disc for the life of the
 * page — measured on the real product page, in both breakpoints.
 *
 * Rendering the eager `Core` export instead fixed the disc but broke hydration
 * ("the server rendered HTML didn't match the client"), because the Stencil
 * wrapper only renders its children once it can see a browser. So the element
 * is mounted after `useHydrated()` flips — `false` on the server *and* through
 * hydration, `true` on the next render — with a same-sized placeholder before
 * it. Server and first client render agree, and the shopper gets a working
 * share button instead of a permanent skeleton.
 */
export function ShareTool({ className, label }: { className?: string; label: string }) {
  const hydrated = useHydrated();

  if (!hydrated) return <span className={className} aria-hidden="true" />;

  return <SallaSocialShareCore className={className} aria-label={label} />;
}
