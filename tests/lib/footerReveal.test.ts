import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FT_ARMED_ATTR,
  FT_IN_ATTR,
  initFooterReveal,
} from '../../app/lib/footerReveal';

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;
  private readonly cb: IntersectionObserverCallback;

  constructor(cb: IntersectionObserverCallback) {
    this.cb = cb;
    FakeIntersectionObserver.instances.push(this);
  }
  observe(el: Element) {
    this.observed.add(el);
  }
  unobserve(el: Element) {
    this.observed.delete(el);
  }
  disconnect() {
    this.disconnected = true;
    this.observed.clear();
  }
  trigger(...elements: Element[]) {
    this.cb(
      elements.map((target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry),
      this as unknown as IntersectionObserver
    );
  }
}

/** A footer that sits below the fold unless a test says otherwise. */
function makeFooter(top = 2000) {
  const footer = document.createElement('footer');
  footer.className = 'store-footer store-footer--columns';
  footer.dataset.top = String(top);
  document.body.appendChild(footer);
  return footer;
}

function stubBoxes() {
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    value(this: HTMLElement) {
      const top = Number(this.dataset.top ?? 2000);
      return {
        x: 0, y: top, top, left: 0, right: 1440, bottom: top + 584,
        width: 1440, height: 584, toJSON: () => ({}),
      } as DOMRect;
    },
  });
}

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches, media, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
}

beforeEach(() => {
  document.body.innerHTML = '';
  FakeIntersectionObserver.instances = [];
  stubBoxes();
  // jsdom answers `true` for every query; that would silently route every test
  // down the reduced-motion path.
  stubMatchMedia(false);
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('initFooterReveal', () => {
  it('arms without hiding anything until the footer is observed', () => {
    const footer = makeFooter();
    const cleanup = initFooterReveal(footer);

    expect(footer.hasAttribute(FT_ARMED_ATTR)).toBe(true);
    // Not revealed yet: the hidden frame is CSS's job, keyed on these two.
    expect(footer.hasAttribute(FT_IN_ATTR)).toBe(false);
    expect(FakeIntersectionObserver.instances[0].observed.has(footer)).toBe(true);

    cleanup();
  });

  it('reveals once and disconnects, so scrolling back up cannot undo it', () => {
    const footer = makeFooter();
    const cleanup = initFooterReveal(footer);
    const io = FakeIntersectionObserver.instances[0];

    io.trigger(footer);
    expect(footer.getAttribute(FT_IN_ATTR)).toBe('1');
    expect(io.disconnected).toBe(true);

    // A stale callback from a browser that fired twice must not clear it.
    io.trigger(footer);
    expect(footer.getAttribute(FT_IN_ATTR)).toBe('1');

    cleanup();
  });

  it('leaves a footer that is already on screen completely still', () => {
    // A short page, a deep link that lands on the footer, or a footer that
    // hydrated while the visitor was already looking at it. Hiding content
    // that is on screen and fading it back in is a flash, not an entrance.
    const footer = makeFooter(200);
    const cleanup = initFooterReveal(footer);

    expect(footer.hasAttribute(FT_ARMED_ATTR)).toBe(false);
    expect(footer.hasAttribute(FT_IN_ATTR)).toBe(false);
    expect(FakeIntersectionObserver.instances).toHaveLength(0);

    cleanup();
  });

  it('never arms under reduced motion', () => {
    stubMatchMedia(true);
    const footer = makeFooter();
    const cleanup = initFooterReveal(footer);

    expect(footer.hasAttribute(FT_ARMED_ATTR)).toBe(false);
    expect(footer.hasAttribute(FT_IN_ATTR)).toBe(false);
    expect(FakeIntersectionObserver.instances).toHaveLength(0);

    cleanup();
  });

  it('never arms when the merchant switched the reveal off', () => {
    const footer = makeFooter();
    const cleanup = initFooterReveal(footer, { enabled: false });

    expect(footer.hasAttribute(FT_ARMED_ATTR)).toBe(false);
    expect(FakeIntersectionObserver.instances).toHaveLength(0);

    cleanup();
  });

  it('leaves a fully visible footer behind after cleanup', () => {
    const footer = makeFooter();
    const cleanup = initFooterReveal(footer);
    cleanup();

    expect(footer.hasAttribute(FT_ARMED_ATTR)).toBe(false);
    expect(footer.hasAttribute(FT_IN_ATTR)).toBe(false);
    expect(FakeIntersectionObserver.instances[0].disconnected).toBe(true);
  });

  it('is inert where IntersectionObserver does not exist', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const footer = makeFooter();
    const cleanup = initFooterReveal(footer);

    expect(footer.hasAttribute(FT_ARMED_ATTR)).toBe(false);
    cleanup();
  });
});
