import { createFileRoute } from '@tanstack/react-router';
import { Product } from '@salla.sa/twilight-theme-engine/routes/product';
import type { ProductPageProps } from '@salla.sa/twilight-theme-engine/routes/product';
import { ProductDetailSkeleton } from '@salla.sa/twilight-theme-engine/skeleton';
import { withHead } from '@salla.sa/twilight-theme-engine/tanstack';
import type { HeadDescriptor } from '@salla.sa/twilight-theme-engine/utils/head';
import { ProductPage } from '../components/product/ProductPage';
import { payablePrice } from '../lib/productBadge';

/**
 * The engine's Product schema prices the offer from `sale_price`, and a detail
 * response sends `sale_price: 0` for a product that is not discounted — so
 * every full-price product was advertised to Google at zero. It also invents a
 * `priceValidUntil` a month out (a deadline the store never set) and wraps the
 * aggregate rating in a single `Review` node with no author and no body, which
 * is not a valid Review.
 *
 * All three are engine output, and `node_modules` is not ours to patch, so the
 * descriptor is corrected on its way out. `withHead(Product)` still emits
 * exactly one Product schema for the page — this only rewrites the fields it
 * got wrong, and leaves the rest (name, image, sku, brand, aggregateRating,
 * gtin8, mpn) untouched.
 */
function fixProductSchema(jsonLd: unknown, product: ProductPageProps['product'] | undefined): unknown {
  if (!jsonLd || !product) return jsonLd;

  const correct = (node: unknown): unknown => {
    const schema = node as Record<string, unknown>;
    const offers = schema.offers as Record<string, unknown> | undefined;
    if (!offers) return node;

    // `priceValidUntil` is the engine's own invention — drop it, keep the rest.
    const { priceValidUntil: _invented, ...keptOffers } = offers;
    // A `Review` needs a body and an author; the engine reuses the aggregate
    // rating for both fields. The rating alone is the honest claim.
    const { review: _notAReview, ...kept } = schema;

    return {
      ...kept,
      offers: { ...keptOffers, price: payablePrice(product) },
    };
  };

  return Array.isArray(jsonLd) ? jsonLd.map(correct) : correct(jsonLd);
}

export const Route = createFileRoute('/{-$locale}/$slug/p{$id}')({
  loader: ({ params }): Promise<ProductPageProps> => {
    // Keep the product's own category trail instead of the page the visitor came from.
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage?.removeItem('breadcrumb-referrer');
      }
    } catch {
      /* private mode */
    }
    return Product.loader({ params: { id: params.id }, locale: params.locale });
  },
  head: withHead(Product, (result: HeadDescriptor, _ctx, data): HeadDescriptor => ({
    ...result,
    jsonLd: fixProductSchema(result.jsonLd, data?.product) as HeadDescriptor['jsonLd'],
  })),
  pendingComponent: () => <ProductDetailSkeleton />,
  component: ProductComponent,
});

function ProductComponent() {
  const data: ProductPageProps = Route.useLoaderData();
  // Remount for each product so the previous product's state resets.
  return <ProductPage key={data.product.id} {...data} />;
}
