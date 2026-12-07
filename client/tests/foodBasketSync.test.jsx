import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_FOOD_BASKET_KEY,
  MARKETPLACE_FOOD_BASKET_KEY,
  loadHomeFoodBasket,
  loadMarketplaceFoodBasket,
  saveHomeFoodBasket,
  saveMarketplaceFoodBasket,
} from '../src/utils/foodBasketSync.js';

const mem = new Map();
globalThis.window = globalThis.window || {};
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

test('foodBasketSync shares basket items cleanly between Home and FoodMarketplacePage', () => {
  mem.clear();

  saveHomeFoodBasket([
    {
      item: { id: 'meal-1', name: 'Kota Special', price: 45, shopId: 'shop-1', shopName: 'Mama Kitchen' },
      qty: 2,
      sideNames: ['Atchar'],
      drinks: [{ name: 'Coke', qty: 1 }],
    },
  ]);

  const marketLoaded = loadMarketplaceFoodBasket();
  assert.equal(marketLoaded.shopId, 'shop-1');
  assert.equal(marketLoaded.shopName, 'Mama Kitchen');
  assert.equal(marketLoaded.items.length, 1);
  assert.equal(marketLoaded.items[0].quantity, 2);

  // Clear from marketplace clears both keys
  saveMarketplaceFoodBasket({ shopId: '', shopName: '', items: [] });
  assert.equal(localStorage.getItem(HOME_FOOD_BASKET_KEY), null);
  assert.equal(localStorage.getItem(MARKETPLACE_FOOD_BASKET_KEY), null);

  // Save from marketplace hydrates Home basket
  saveMarketplaceFoodBasket({
    shopId: 'shop-2',
    shopName: 'Polokwane Grill',
    items: [{ id: 'meal-2', name: 'Pap & Wors', price: 65, quantity: 3 }],
  });

  const homeLoaded = loadHomeFoodBasket();
  assert.equal(homeLoaded.length, 1);
  assert.equal(homeLoaded[0].item.name, 'Pap & Wors');
  assert.equal(homeLoaded[0].qty, 3);
});
