export const HOME_FOOD_BASKET_KEY = 'loopout_food_basket';
export const MARKETPLACE_FOOD_BASKET_KEY = 'loopout_food_basket_v1';

const safeParse = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const loadHomeFoodBasket = () => {
  if (typeof window === 'undefined') return [];
  const homeRaw = safeParse(localStorage.getItem(HOME_FOOD_BASKET_KEY));
  if (Array.isArray(homeRaw) && homeRaw.length > 0) return homeRaw;

  const market = safeParse(localStorage.getItem(MARKETPLACE_FOOD_BASKET_KEY));
  if (Array.isArray(market?.items) && market.items.length > 0) {
    return market.items
      .filter((item) => item && item.id && Number(item.quantity) > 0)
      .map((item) => ({
        item: {
          id: item.id,
          name: item.name || item.title || 'Meal',
          price: Number(item.price) || 0,
          image: item.image || '',
          shopId: item.shopId || market.shopId || '',
          shopName: item.shopName || market.shopName || '',
          selectedPortion: item.selectedPortion || null,
        },
        qty: Number(item.quantity) || 1,
        sideNames: Array.isArray(item.sides) ? item.sides : [],
        drinks: Array.isArray(item.drinks) ? item.drinks : [],
      }));
  }
  return [];
};

export const saveHomeFoodBasket = (cart = []) => {
  if (typeof window === 'undefined') return;
  try {
    if (!Array.isArray(cart) || cart.length === 0) {
      localStorage.removeItem(HOME_FOOD_BASKET_KEY);
      localStorage.removeItem(MARKETPLACE_FOOD_BASKET_KEY);
      return;
    }
    localStorage.setItem(HOME_FOOD_BASKET_KEY, JSON.stringify(cart));
    const first = cart[0]?.item || {};
    const items = cart
      .filter((entry) => entry?.item?.id)
      .map((entry) => ({
        id: entry.item.id,
        name: entry.item.name || entry.item.title || 'Meal',
        price: Number(entry.item.price) || 0,
        image: entry.item.image || '',
        quantity: Number(entry.qty) || 1,
        shopId: entry.item.shopId || first.shopId || '',
        shopName: entry.item.shopName || first.shopName || '',
        sides: Array.isArray(entry.sideNames) ? entry.sideNames : [],
        drinks: Array.isArray(entry.drinks) ? entry.drinks : [],
        selectedPortion: entry.item.selectedPortion || null,
      }));
    localStorage.setItem(
      MARKETPLACE_FOOD_BASKET_KEY,
      JSON.stringify({
        shopId: String(first.shopId || ''),
        shopName: String(first.shopName || ''),
        items,
      }),
    );
  } catch {
    /* Ignore storage quota errors */
  }
};

export const loadMarketplaceFoodBasket = () => {
  if (typeof window === 'undefined') return { shopId: '', shopName: '', items: [] };
  const market = safeParse(localStorage.getItem(MARKETPLACE_FOOD_BASKET_KEY));
  if (Array.isArray(market?.items) && market.items.length > 0) {
    return {
      shopId: String(market.shopId || ''),
      shopName: String(market.shopName || ''),
      items: market.items.filter((item) => item && item.id && Number(item.quantity) > 0),
    };
  }

  const homeRaw = safeParse(localStorage.getItem(HOME_FOOD_BASKET_KEY));
  if (Array.isArray(homeRaw) && homeRaw.length > 0) {
    const first = homeRaw[0]?.item || {};
    return {
      shopId: String(first.shopId || ''),
      shopName: String(first.shopName || ''),
      items: homeRaw
        .filter((entry) => entry?.item?.id)
        .map((entry) => ({
          id: entry.item.id,
          name: entry.item.name || entry.item.title || 'Meal',
          price: Number(entry.item.price) || 0,
          image: entry.item.image || '',
          quantity: Number(entry.qty) || 1,
          shopId: entry.item.shopId || first.shopId || '',
          shopName: entry.item.shopName || first.shopName || '',
          sides: Array.isArray(entry.sideNames) ? entry.sideNames : [],
          drinks: Array.isArray(entry.drinks) ? entry.drinks : [],
          selectedPortion: entry.item.selectedPortion || null,
        })),
    };
  }
  return { shopId: '', shopName: '', items: [] };
};

export const saveMarketplaceFoodBasket = ({ shopId = '', shopName = '', items = [] }) => {
  if (typeof window === 'undefined') return;
  try {
    if (!Array.isArray(items) || items.length === 0) {
      localStorage.removeItem(MARKETPLACE_FOOD_BASKET_KEY);
      localStorage.removeItem(HOME_FOOD_BASKET_KEY);
      return;
    }
    localStorage.setItem(
      MARKETPLACE_FOOD_BASKET_KEY,
      JSON.stringify({
        shopId: String(shopId || ''),
        shopName: String(shopName || ''),
        items,
      }),
    );
    const homeEntries = items
      .filter((item) => item && item.id && Number(item.quantity) > 0)
      .map((item) => ({
        item: {
          id: item.id,
          name: item.name || item.title || 'Meal',
          price: Number(item.price) || 0,
          image: item.image || '',
          shopId: item.shopId || shopId || '',
          shopName: item.shopName || shopName || '',
          selectedPortion: item.selectedPortion || null,
        },
        qty: Number(item.quantity) || 1,
        sideNames: Array.isArray(item.sides) ? item.sides : [],
        drinks: Array.isArray(item.drinks) ? item.drinks : [],
      }));
    localStorage.setItem(HOME_FOOD_BASKET_KEY, JSON.stringify(homeEntries));
  } catch {
    /* Ignore storage quota errors */
  }
};
