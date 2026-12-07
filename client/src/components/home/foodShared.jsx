import React, { useEffect, useState } from 'react';

import { resolveApiUrl } from '../../utils/apiBaseUrl';

import { calculateDistance } from '../../utils/locationUtils';

export const FOOD_INGREDIENT_ICONS = {
  'sweet potato': '🍠',
  'sweet potatoes': '🍠',
  sweetpotato: '🍠',
  sweetpotatoes: '🍠',
  potato: '🥔',
  potatoes: '🥔',
  spud: '🥔',
  spuds: '🥔',
  spinach: '🥬',
  morogo: '🥬',
  marog: '🥬',
  beets: '🥗',
  beetroot: '🥗',
  beet: '🥗',
  cabbage: '🥬',
  pumpkin: '🎃',
  butternut: '🎃',
  squash: '🎃',
  chakalaka: '🌶️',
  chaka: '🌶️',
  chips: '🍟',
  fries: '🍟',
  cheese: '🧀',
  egg: '🥚',
  eggs: '🥚',
  vienna: '🌭',
  russian: '🌭',
  sausage: '🌭',
  wors: '🌭',
  boerewors: '🌭',
  polony: '🥓',
  chicken: '🍗',
  beef: '🥩',
  steak: '🥩',
  ribs: '🍖',
  pork: '🍖',
  lamb: '🍖',
  mince: '🥩',
  bread: '🍞',
  loaf: '🍞',
  roll: '🍞',
  pap: '🍚',
  rice: '🍚',
  corn: '🌽',
  tomato: '🍅',
  onion: '🧅',
  atchar: '🥭',
  chutney: '🥭',
  sauce: '🥫',
  gravy: '🍲',
  coleslaw: '🥗',
  salad: '🥗',
  lettuce: '🥬',
  bbq: '🔥',
  spice: '🌶️',
  herb: '🌿',
  oil: '🫙',
  butter: '🧈',
  cream: '🥛',
  dressing: '🫙',
  croutons: '🍞',
  parmesan: '🧀',
};

export const FOOD_INGREDIENT_ITEMS = [
  { id: 'sweet_potato', words: ['sweet potato', 'sweet potatoes', 'sweetpotato', 'sweetpotatoes'], name: 'Sweet Potato', icon: '🍠', bg: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200 border-orange-200 dark:border-orange-800' },
  { id: 'potato', words: ['potato', 'potatoes', 'spud', 'spuds'], name: 'Potatoes', icon: '🥔', bg: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 border-amber-200 dark:border-amber-800' },
  { id: 'spinach', words: ['spinach', 'morogo', 'marog'], name: 'Spinach', icon: '🥬', bg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800' },
  { id: 'beets', words: ['beet', 'beets', 'beetroot', 'beetroots'], name: 'Beets', icon: '🥗', bg: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200 border-rose-200 dark:border-rose-800' },
  { id: 'cabbage', words: ['cabbage'], name: 'Cabbage', icon: '🥬', bg: 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-200 border-green-200 dark:border-green-800' },
  { id: 'pumpkin', words: ['pumpkin', 'butternut', 'squash'], name: 'Pumpkin', icon: '🎃', bg: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 border-amber-300 dark:border-amber-800' },
  { id: 'chakalaka', words: ['chakalaka', 'chaka', 'chakalac'], name: 'Chakalaka', icon: '🌶️', bg: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200 border-red-200 dark:border-red-800' },
  { id: 'pap', words: ['pap', 'sadza', 'phutu'], name: 'Pap', icon: '🍚', bg: 'bg-stone-100 text-stone-800 dark:bg-stone-800 dark:text-stone-200 border-stone-200 dark:border-stone-700' },
  { id: 'beef', words: ['beef', 'steak', 'mince'], name: 'Beef', icon: '🥩', bg: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200 border-red-200 dark:border-red-800' },
  { id: 'chicken', words: ['chicken', 'wings'], name: 'Chicken', icon: '🍗', bg: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 border-amber-200 dark:border-amber-800' },
  { id: 'wors', words: ['wors', 'boerewors', 'sausage', 'russian', 'vienna'], name: 'Wors / Sausage', icon: '🌭', bg: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200 border-orange-200 dark:border-orange-800' },
  { id: 'cheese', words: ['cheese'], name: 'Cheese', icon: '🧀', bg: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-200 border-yellow-200 dark:border-yellow-800' },
  { id: 'egg', words: ['egg', 'eggs'], name: 'Egg', icon: '🥚', bg: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 border-amber-200 dark:border-amber-800' },
  { id: 'chips', words: ['chips', 'fries'], name: 'Chips', icon: '🍟', bg: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-200 border-yellow-200 dark:border-yellow-800' },
  { id: 'atchar', words: ['atchar', 'achar'], name: 'Atchar', icon: '🥭', bg: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200 border-orange-200 dark:border-orange-800' },
  { id: 'gravy', words: ['gravy', 'sauce'], name: 'Gravy / Sauce', icon: '🍲', bg: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 border-amber-200 dark:border-amber-800' },
  { id: 'salad', words: ['salad', 'lettuce'], name: 'Salad', icon: '🥗', bg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800' },
];

export const HOMEPAGE_FOOD_SIDES = [
  { id: 'chakalaka', name: 'Chakalaka', icon: '🌶️', desc: 'Spicy veg relish' },
  { id: 'potato', name: 'Potatoes', icon: '🥔', desc: 'Seasoned / Mashed' },
  { id: 'spinach', name: 'Spinach', icon: '🥬', desc: 'Braised morogo' },
  { id: 'sweet_potato', name: 'Sweet Potato', icon: '🍠', desc: 'Roasted sweet spud' },
  { id: 'beets', name: 'Beets', icon: '🥗', desc: 'Pickled beetroot' },
  { id: 'cabbage', name: 'Cabbage', icon: '🥬', desc: 'Steamed cabbage' },
  { id: 'pumpkin', name: 'Pumpkin', icon: '🎃', desc: 'Braised pumpkin' },
  { id: 'atchar', name: 'Atchar', icon: '🥭', desc: 'Spicy mango atchar' },
  { id: 'pap', name: 'Pap', icon: '🍚', desc: 'Fluffy white pap' },
  { id: 'salad', name: 'Green Salad', icon: '🥗', desc: 'Crisp green salad' },
];

export const POPULAR_REQUEST_SUGGESTIONS = [
  { id: 'potato', name: 'Potatoes', icon: '🥔' },
  { id: 'sweet_potato', name: 'Sweet Potato', icon: '🍠' },
  { id: 'spinach', name: 'Spinach', icon: '🥬' },
  { id: 'beets', name: 'Beets', icon: '🥗' },
  { id: 'cabbage', name: 'Cabbage', icon: '🥬' },
  { id: 'pumpkin', name: 'Pumpkin', icon: '🎃' },
  { id: 'chakalaka', name: 'Chakalaka', icon: '🌶️' },
];

export const isFoodImageUrl = (val) => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  // These legacy uploads render as checkerboard placeholders, not usable food photos.
  if (
    /OIP(?:[_-][^/?#.]*)?\.(?:png|jpe?g|webp)(?:[?#]|$)/i.test(trimmed) ||
    /close-up-traditional-african-bread-based-street-food-called-bunny-chow/i.test(trimmed)
  ) return false;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
};

export const resolveSmartFoodEmoji = (name = '', fallback = '🍱') => {
  const n = String(name || '').toLowerCase();
  if (n.includes('kota') || n.includes('kots') || n.includes('quarter') || n.includes('sphatlo') || n.includes('sandwich') || n.includes('dagwood')) return '🥪';
  if (n.includes('burger') || n.includes('patty') || n.includes('cheeseburger')) return '🍔';
  if (n.includes('pizza') || n.includes('slice')) return '🍕';
  if (n.includes('wing') || n.includes('chicken') || n.includes('drumstick')) return '🍗';
  if (n.includes('chip') || n.includes('fries') || n.includes('slap chips')) return '🍟';
  if (n.includes('wrap') || n.includes('shawarma') || n.includes('burrito')) return '🌯';
  if (n.includes('drink') || n.includes('coke') || n.includes('soda') || n.includes('juice') || n.includes('beverage')) return '🥤';
  if (n.includes('steak') || n.includes('beef') || n.includes('ribs') || n.includes('pork') || n.includes('wors') || n.includes('braai')) return '🥩';
  if (n.includes('fish') || n.includes('hake') || n.includes('seafood')) return '🐟';
  if (n.includes('pap') || n.includes('stew') || n.includes('curry') || n.includes('mogodu') || n.includes('mala') || n.includes('samp')) return '🍲';
  if (n.includes('salad') || n.includes('greens') || n.includes('veg')) return '🥗';
  if (n.includes('cake') || n.includes('dessert') || n.includes('ice cream') || n.includes('waffle')) return '🍰';
  return (typeof fallback === 'string' && fallback.length <= 4 && !fallback.startsWith('/') && !fallback.startsWith('http')) ? fallback : '🍱';
};

export const resolveFoodPhoto = (name = '', fallbackUrl = '') => {
  const n = String(name || '').toLowerCase();
  if (n.includes('rib') || n.includes('pork') || n.includes('bbq') || n.includes('flame')) {
    return 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('kota') || n.includes('kots') || n.includes('quarter') || n.includes('sphatlo') || n.includes('sandwich') || n.includes('dagwood') || n.includes('bunny')) {
    return 'https://images.unsplash.com/photo-1509722747041-616f39b57569?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('burger') || n.includes('patty') || n.includes('cheeseburger') || n.includes('smash')) {
    return 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('steak') || n.includes('beef') || n.includes('braai') || n.includes('t-bone') || n.includes('wors') || n.includes('boerewors') || n.includes('meat')) {
    return 'https://images.unsplash.com/photo-1558030006-450675393462?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('chicken') || n.includes('wing') || n.includes('drumstick') || n.includes('poultry')) {
    return 'https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('chip') || n.includes('fries') || n.includes('slap chips') || n.includes('potato')) {
    return 'https://images.unsplash.com/photo-1576107232684-1279f3908594?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('pap') || n.includes('stew') || n.includes('curry') || n.includes('mogodu') || n.includes('mala') || n.includes('samp') || n.includes('soup')) {
    return 'https://images.unsplash.com/photo-1547496502-affa22d38842?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('salad') || n.includes('greens') || n.includes('veg') || n.includes('caesar')) {
    return 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('wrap') || n.includes('shawarma') || n.includes('burrito') || n.includes('roll') || n.includes('taco')) {
    return 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('pizza') || n.includes('slice')) {
    return 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('fish') || n.includes('hake') || n.includes('seafood') || n.includes('calamari')) {
    return 'https://images.unsplash.com/photo-1534939561126-855b8675edd7?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('drink') || n.includes('coke') || n.includes('soda') || n.includes('juice') || n.includes('smoothie') || n.includes('beverage')) {
    return 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=600&q=80';
  }
  if (n.includes('cake') || n.includes('dessert') || n.includes('ice cream') || n.includes('waffle') || n.includes('pastry')) {
    return 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=600&q=80';
  }
  return fallbackUrl || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80';
};

export const resolveShopPhoto = (name = '') => {
  const n = String(name || '').toLowerCase();
  if (n.includes('grill') || n.includes('bbq') || n.includes('braai')) {
    return 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=300&q=80';
  }
  if (n.includes('green') || n.includes('salad') || n.includes('table')) {
    return 'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=300&q=80';
  }
  return 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=300&q=80';
};

export const FoodMedia = ({ src, alt = 'Food', fallback = '🍱', className = '', imgClassName = '' }) => {
  const [hasError, setHasError] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  useEffect(() => {
    setHasError(false);
    setFallbackFailed(false);
  }, [src]);

  const isShop = fallback === '🏪' || String(alt || '').toLowerCase().includes('shop');
  const effectiveSrc = !hasError && isFoodImageUrl(src) ? src.trim() : '';

  if (fallbackFailed || !effectiveSrc) {
    return (
      <div role="img" aria-label={alt || 'Image unavailable'} className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-3xl dark:from-slate-800 dark:to-slate-900 ${className}`}>
        <span aria-hidden="true">{isShop ? '🏪' : resolveSmartFoodEmoji(alt, fallback)}</span>
      </div>
    );
  }

  return (
    <img
      src={resolveApiUrl(effectiveSrc)}
      alt={alt || 'Food'}
      onError={() => {
        if (!hasError) setHasError(true);
        else setFallbackFailed(true);
      }}
      className={`w-full h-full object-cover ${imgClassName}`}
      loading="lazy"
    />
  );
};

export const detectFoodItemsInText = (text = '') => {
  if (!text || typeof text !== 'string') return [];
  const normalized = ` ${text.toLowerCase()} `;
  const detected = [];

  // Check sweet potato first to avoid false matching as plain potato
  const hasSweetPotato = /\bsweet\s*potato(es)?\b/i.test(normalized);
  if (hasSweetPotato) {
    const sp = FOOD_INGREDIENT_ITEMS.find((it) => it.id === 'sweet_potato');
    if (sp) detected.push(sp);
  }

  // Remove sweet potato from text when checking regular potato
  const textWithoutSweetPotato = normalized.replace(/\bsweet\s*potato(es)?\b/gi, ' ');
  const hasPotato = /\b(potato|potatoes|spud|spuds)\b/i.test(textWithoutSweetPotato);
  if (hasPotato) {
    const pot = FOOD_INGREDIENT_ITEMS.find((it) => it.id === 'potato');
    if (pot) detected.push(pot);
  }

  // Check the rest of items
  FOOD_INGREDIENT_ITEMS.forEach((item) => {
    if (item.id === 'sweet_potato' || item.id === 'potato') return;
    const matched = item.words.some((w) => {
      const regex = new RegExp(`\\b${w}\\b`, 'i');
      return regex.test(normalized);
    });
    if (matched) detected.push(item);
  });

  return detected;
};

export const foodIngredientIcon = (ingredient = '') => {
  const normalized = ingredient.toLowerCase();
  const entry = Object.entries(FOOD_INGREDIENT_ICONS)
    .sort(([a], [b]) => b.length - a.length)
    .find(([word]) => normalized.includes(word));
  return entry?.[1] || '🍽️';
};

export const resolveShopCoords = (item = {}) => {
  const latitude = Number(item.latitude);
  const longitude = Number(item.longitude);
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
};

export const getAccurateDistanceLabel = (item, userCoords) => {
  if (!item) return null;
  const shopCoords = resolveShopCoords(item);
  if (!shopCoords) return null;

  if (userCoords && typeof userCoords.latitude === 'number' && typeof userCoords.longitude === 'number') {
    const dist = calculateDistance(userCoords.latitude, userCoords.longitude, shopCoords.latitude, shopCoords.longitude);
    if (Number.isFinite(dist)) {
      if (dist < 0.1) return 'Under 100 m';
      if (dist < 1) return `${Math.round(dist * 1000)} m away`;
      return `${dist.toFixed(1)} km away`;
    }
  }

  return null;
};

