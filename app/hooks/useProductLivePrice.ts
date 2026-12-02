import { useEffect, useState } from 'react';
import type { Product } from '@salla.sa/twilight-theme-engine/types';

/**
 * The price of the variant the shopper has actually selected.
 *
 * WHY THIS EXISTS
 * ---------------
 * `salla-product-options` asks the SDK for a price on every change
 * (`salla.product.getPrice`) and the SDK broadcasts the answer on
 * `salla.product.event.onPriceUpdated`. On the real store the payload is
 * `{ price, regular_price, has_sale_price, base_currency_price, sku_id, … }` —
 * note `price` is the PAYABLE amount and `has_sale_price` is the only honest
 * signal that `regular_price` is a struck-through original (a variant can carry
 * a higher `regular_price` without being on sale at all).
 *
 * The product page used to print the loader's price twice and never listen:
 * picking a colour moved the price in one place (the SDK patches `.total-price`
 * nodes in the sticky bar) and left the price under the title quoting the
 * "starting from" figure. Two numbers, one product — the bug this hook closes.
 *
 * The page now owns the figure: React renders it from this state everywhere,
 * so the title price, the savings line and the buy bar can never disagree.
 * `null` until the first event, which is what keeps the server-rendered price
 * on the first paint (no flash, no invented zero).
 */

export interface LivePrice {
  /** What the customer pays for this combination. */
  price: number;
  /** The price before the discount — only when the variant is genuinely on
   *  sale. `null` otherwise, so a struck line is never printed for nothing. */
  regular: number | null;
  /** `true` when `regular` is a real original price. */
  onSale: boolean;
  /** The same amount in the store's base currency — what the add-to-cart
   *  element is given. */
  base: number;
}

/** The SDK's declaration says `{ data?: Record<string, unknown> }`; the live
 *  endpoint answers the payload itself. Both shapes are read, because trusting
 *  only the documented one yields `undefined` for every variant. */
function payloadOf(response: unknown): Record<string, unknown> | null {
  if (!response || typeof response !== 'object') return null;
  const envelope = response as { data?: unknown };
  const inner = envelope.data && typeof envelope.data === 'object' ? envelope.data : response;
  return inner as Record<string, unknown>;
}

function amount(value: unknown): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function readLivePrice(response: unknown): LivePrice | null {
  const payload = payloadOf(response);
  if (!payload) return null;

  const price = amount(payload.price);
  if (!price) return null;

  const regular = amount(payload.regular_price);
  const onSale = payload.has_sale_price === true && regular > price;

  return {
    price,
    regular: onSale ? regular : null,
    onSale,
    base: amount((payload.base_currency_price as { amount?: unknown } | undefined)?.amount) || price,
  };
}

export function useProductLivePrice(product: Product): LivePrice | null {
  const [live, setLive] = useState<LivePrice | null>(null);
  const productId = Number(product.id);

  /* A new product is a new set of options and a new base price. */
  useEffect(() => setLive(null), [productId]);

  useEffect(() => {
    const event = window.salla?.product?.event;
    if (!event?.onPriceUpdated) return;

    let alive = true;
    /* The SDK exposes no `offPriceUpdated`, so the handler is made inert on
       unmount instead of removed: without this, a product → product
       navigation left the previous page's listener writing into a component
       that no longer exists. */
    event.onPriceUpdated((response) => {
      if (!alive) return;
      const next = readLivePrice(response);
      if (next) setLive(next);
    });

    return () => {
      alive = false;
    };
  }, [productId]);

  return live;
}
