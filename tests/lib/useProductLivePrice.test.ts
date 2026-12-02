import { describe, it, expect } from 'vitest';
import { readLivePrice } from '../../app/hooks/useProductLivePrice';

/**
 * `salla.product.getPrice` answers with the variant's price, and the SDK
 * rebroadcasts it on `onPriceUpdated`. The shape captured from the live store
 * is `{ price, regular_price, has_sale_price, base_currency_price, sku_id, … }`
 * — note `price` is the PAYABLE amount and `has_sale_price` is the only honest
 * signal that `regular_price` is a struck-through original.
 */
describe('readLivePrice', () => {
  it('reads the live payload as the store sends it', () => {
    expect(
      readLivePrice({
        price: 275,
        regular_price: 500,
        has_sale_price: true,
        base_currency_price: { currency: 'SAR', amount: 275 },
      })
    ).toEqual({ price: 275, regular: 500, onSale: true, base: 275 });
  });

  it('does not strike a regular price that is not a sale', () => {
    // Observed on the live store: price 200, regular 100, has_sale_price false.
    const live = readLivePrice({ price: 200, regular_price: 100, has_sale_price: false });

    expect(live).toMatchObject({ price: 200, regular: null, onSale: false });
  });

  it('accepts the documented `{ data }` envelope too', () => {
    expect(readLivePrice({ data: { price: 99 } })).toMatchObject({ price: 99 });
  });

  it('ignores a payload with no usable price, so the loader price stands', () => {
    expect(readLivePrice({ price: 0 })).toBeNull();
    expect(readLivePrice({ price: 'free' })).toBeNull();
    expect(readLivePrice(null)).toBeNull();
    expect(readLivePrice('nope')).toBeNull();
  });

  it('falls back to the payable price when the base amount is missing', () => {
    expect(readLivePrice({ price: 42 })).toMatchObject({ base: 42 });
  });
});
