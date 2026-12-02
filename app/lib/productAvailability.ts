import type { Product } from '@salla.sa/twilight-theme-engine/types';

/**
 * Whether the store is currently saying "you cannot buy this".
 *
 * THREE SIGNALS, ONE ANSWER
 * -------------------------
 * Salla sends availability in three places and none of them is reliable on its
 * own:
 *
 *  · `is_out_of_stock` — the explicit flag, present on detail responses;
 *  · `status` — `'sale' | 'out' | 'out-and-notify' | 'hidden'`. `out-and-notify`
 *    is still out (the shopper can only ask to be told when it returns);
 *  · `is_available` — absent from some payloads and from every fixture.
 *
 * The old check was `is_out_of_stock || !is_available`, which read a *missing*
 * `is_available` as `false` and so announced "sold out" over products the store
 * was happily selling. Here only an explicit `false` counts, and the two other
 * signals can still say yes.
 *
 * One helper, because the buy box and the services strip must never disagree
 * about whether the thing can be bought.
 */
export function isSoldOut(product: Product): boolean {
  if (product.is_out_of_stock) return true;
  if (product.status === 'out' || product.status === 'out-and-notify') return true;
  return product.is_available === false;
}
