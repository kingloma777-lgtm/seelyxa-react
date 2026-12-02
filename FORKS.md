# Engine forks

These theme components are copies of engine components, changed for Raed. The engine does not
update them, so each upgrade of `@salla.sa/twilight-theme-engine` can leave them behind. This file
records where each one came from, so you can see what changed upstream.

**Base** is the engine version in the repo when the fork was last edited. It is the oldest
upstream change the fork might have taken in, not proof that it was synced then.

| Fork (`app/components/…`)     | Engine source (`tailwind/…` in the engine)    | Wired in by                                        | Base   | What the fork changes                                                                                      |
| ----------------------------- | --------------------------------------------- | -------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------- |
| `product/ProductPage.tsx`     | `routes/product/ProductPage.tsx`              | `app/routes/$slug.p$id.tsx`                        | 1.0.78 | Renders the forks below and the theme `ProductsSlider`; drops the store-wide testimonials block            |
| `product/ProductDetails.tsx`  | `components/product/ProductDetails.tsx`       | `ProductPage`                                      | 1.0.85 | Flat data-column blocks (no card background, rounding or padding)                                          |
| `product/ProductGallery.tsx`  | `components/product/ProductGallery.tsx`       | `ProductPage`                                      | 1.0.89 | Thumbs use `slidesPerView: 'auto'`; `<SallaMetadata>` renders under the slider                             |
| `product/AddToCartForm.tsx`   | `components/product/AddToCartForm.tsx`        | `ProductPage`                                      | 1.0.133 | `flex-col gap-8` form with flat sections; sticky bar keeps `bg-white`; fork keeps `loaderPosition="center"` deliberately (upstream dropped its own `end`) |
| `product/ProductListPage.tsx` | `routes/product-listing/ProductListPage.tsx`  | `registry` `product:list-page` in `app/router.tsx` | 1.0.83 | Pill toolbar (count, grid/list switch, sort), desktop "hide filters" toggle, preferences in `localStorage` |
| `cart/CartPage.tsx`           | `routes/cart/CartPage.tsx`                    | `app/routes/cart.tsx`                              | 1.0.78 | Column-heading row above the items; renders the `CartItem` fork                                            |
| `cart/CartItem.tsx`           | `components/cart/CartItem.tsx`                | `CartPage`                                         | 1.0.64 | Flat row, no "Total:" label, trash icon at row end, React quantity stepper (shared with the cart drawer via `cart/CartQuantity.tsx`) |
| `page/PageSingle.tsx`         | `routes/page/PageSingle.tsx`                  | `app/routes/$slug.page-$id.tsx`                    | 1.0.78 | `customised` pages render only the `information_page.information_page` hook                                |
| `home/FixedProducts.tsx`      | `components/home/FixedProducts.tsx`           | `registerHomeComponents` in `app/router.tsx`       | 1.0.133 | Same markup, uses the theme `ProductCard`, shows the block's `limit` products instead of always 4; ports 1.0.133's `vertical_fixed_products` gate — block data first (this theme declares the field on the block), then theme settings |
| `layout/Footer.tsx`           | `components/layout/Footer.tsx`                | `layout/ThemeLayout.tsx`, `layout/MobileAccountSheet.tsx` | 1.0.133 | Four bands instead of a flat grid: an optional newsletter band, then three centred columns (links · brand · apps), then a full-width channels + social strip, then the legal bar. The contact column became pills in that strip, and the SBC badge moved under the app buttons; "Important links" hides when the footer menu is empty; the tax-certificate modal has its own `Suspense`; the page and sheet render the footer outside a `Suspense` boundary so app snippets can hydrate beside `.store-footer`; the VAT and SBC badges read `footer_show_tax` / `footer_tax_number` / `footer_show_sbc` / `footer_sbc_id` (typed value wins over the platform record) and the VAT mark shows beside the number even when no certificate image is uploaded; the newsletter band reads `footer_show_newsletter` / `footer_newsletter_title` / `footer_newsletter_action` and only renders for an https collector URL, because Salla ships no storefront subscription endpoint. The whole composition is a measured copy of theme.selia-tech.com (`04-components/footer.scss`): #0E0F0F page over #1D1F1F bands, 1px dashed separators, a 1440px container with a 30px gutter, a 24px column gap, 18/28 headings, 16/24 links, 32px social rings and 48×32 payment plates, with the reference's own three breakpoints (640 / 1024 / 1280). The page footer is no longer hidden on phones — it re-flows to the reference's one-column mobile layout and the bottom-bar sheet keeps its own copy. A refinement layer sits on top of that geometry without touching it: a 4%-ink sheen on every band, a radial spotlight behind the newsletter sentence, four hover languages (link underline from the reading edge, social ring inverting to the band colour, contact pills filling, payment chips lifting), a press state on the subscribe button and its one-shot sheen, one outline-based `:focus-visible` ring for the whole footer, and a scroll entrance (`app/lib/footerReveal.ts`: one IntersectionObserver, `data-ft-armed` / `data-ft-in`, 24px rise over 900ms with a 70ms stagger, `backwards` fill). Every new tone is a `color-mix` of `--ft-ink`, so both faces and any merchant colour get it. Link rows are styled on `.s-menu-footer-item` itself — the widget renders the anchor AS the row, so a `.s-menu-footer-item a` selector would be dead code |

## Upgrading the engine

The engine package ships each component's source as `tailwind/<path>.tsx.txt`, under the path in
**Engine source**. For each fork, compare that file between **Base** and the new version and port
what applies:

```bash
for v in 1.0.86 1.0.90; do
  mkdir -p engine-$v && tar -xzf "$(npm pack @salla.sa/twilight-theme-engine@$v --silent)" -C engine-$v
done
diff -u engine-1.0.86/package/tailwind/routes/product/ProductPage.tsx.txt \
  engine-1.0.90/package/tailwind/routes/product/ProductPage.tsx.txt
```

Then set **Base** to the new version. Packages before 1.0.86 have no source copy, so for an older
**Base** compare the fork with the 1.0.86 source in full.

## Adding a fork

Add a row here, and say at the top of the file's doc comment what differs from the engine. Fork
only when a hook slot, the `registry`, or a home-component key can't do the job: every fork is
code you now maintain by hand. See
[Fork a built-in route](https://docs.salla.dev/twilight/react/recipes/fork-a-built-in-route).
