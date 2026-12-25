/**
 * Image mapping system for Twiggy Genie
 * Real food photography from /public/photos — downloaded locally from TheMealDB.
 * Each cuisine has MULTIPLE photos so nearby restaurant cards look different
 * (restaurant ID number seeds the rotation, Zomato/Swiggy style).
 */

// ─── CUISINE → MULTIPLE LOCAL PHOTOS (3–5 each) ──────────────────────────────
const CUISINE_PHOTOS: Record<string, string[]> = {
  'South Indian': [
    '/photos/cuisine-south-indian.jpg',
    '/photos/dish-dosa.jpg',
    '/photos/dish-idli.jpg',
  ],
  'North Indian': [
    '/photos/cuisine-north-indian.jpg',
    '/photos/dish-curry.jpg',
    '/photos/dish-bread.jpg',
    '/photos/dish-paneer.jpg',
  ],
  'Biryani': [
    '/photos/cuisine-biryani.jpg',
    '/photos/dish-biryani.jpg',
    '/photos/dish-rice.jpg',
  ],
  'Chinese': [
    '/photos/cuisine-chinese.jpg',
    '/photos/dish-noodles.jpg',
    '/photos/dish-rice.jpg',
  ],
  'Street Food': [
    '/photos/cuisine-street-food.jpg',
    '/photos/dish-snack.jpg',
    '/photos/dish-bread.jpg',
  ],
  'Desserts': [
    '/photos/cuisine-desserts.jpg',
    '/photos/dish-dessert.jpg',
  ],
  'Seafood': [
    '/photos/cuisine-seafood.jpg',
    '/photos/dish-seafood.jpg',
  ],
  'Healthy': [
    '/photos/cuisine-healthy.jpg',
    '/photos/dish-salad.jpg',
  ],
};

const FALLBACK_POOL = [
  '/photos/generic-restaurant.jpg',
  '/photos/dish-curry.jpg',
  '/photos/dish-biryani.jpg',
  '/photos/dish-rice.jpg',
];

// ─── DISH → LOCAL PHOTO ───────────────────────────────────────────────────────
function dishPhoto(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('biryani'))                               return '/photos/dish-biryani.jpg';
  if (n.includes('dosa'))                                  return '/photos/dish-dosa.jpg';
  if (n.includes('idli') || n.includes('vada'))           return '/photos/dish-idli.jpg';
  if (n.includes('noodle') || n.includes('manchurian'))   return '/photos/dish-noodles.jpg';
  if (n.includes('fried rice') || n.includes(' rice') ||
      n.includes('upma') || n.includes('khichdi'))        return '/photos/dish-rice.jpg';
  if (n.includes('prawn') || n.includes('crab') ||
      n.includes('fish') || n.includes('seafood'))        return '/photos/dish-seafood.jpg';
  if (n.includes('chicken') || n.includes('mutton') ||
      n.includes('chettinad') || n.includes('rogan'))     return '/photos/dish-curry.jpg';
  if (n.includes('paneer') || n.includes('dal') ||
      n.includes('chole') || n.includes('kathi') ||
      n.includes('saag'))                                  return '/photos/dish-paneer.jpg';
  if (n.includes('paratha') || n.includes('roll') ||
      n.includes('bhature') || n.includes('pav') ||
      n.includes('naan') || n.includes('dabeli'))         return '/photos/dish-bread.jpg';
  if (n.includes('puri') || n.includes('chaat') ||
      n.includes('chikki') || n.includes('samosa') ||
      n.includes('vada pav'))                             return '/photos/dish-snack.jpg';
  if (n.includes('salad') || n.includes('quinoa') ||
      n.includes('sprout') || n.includes('healthy'))      return '/photos/dish-salad.jpg';
  if (n.includes('gulab') || n.includes('rasmalai') ||
      n.includes('custard') || n.includes('brownie') ||
      n.includes('cake') || n.includes('dessert'))        return '/photos/dish-dessert.jpg';
  return '/photos/generic-dish.jpg';
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function baseName(name: string): string {
  return name.replace(/\s*\((Combo|Large|Regular|Special|Coastal)\)\s*$/i, '').trim();
}

/** Seed an integer from an alphanumeric restaurant ID like "R047" → 47 */
function idSeed(restaurantId: string): number {
  const num = parseInt(restaurantId.replace(/\D/g, ''), 10);
  return isNaN(num) ? 1 : num;
}

/**
 * Restaurant hero image — varies by cuisine AND by restaurant ID, so
 * restaurants within the same cuisine show different food photos.
 */
export function getRestaurantImage(
  cuisine: string,
  restaurantId: string,
  _width = 600,
  _height = 400
): string {
  const pool = CUISINE_PHOTOS[cuisine] ?? FALLBACK_POOL;
  return pool[idSeed(restaurantId) % pool.length];
}

/**
 * Dish image URL — local real-food photo per dish category.
 */
export function getDishImage(dishName: string, _width = 400, _height = 300): string {
  return dishPhoto(baseName(dishName ?? ''));
}

/** Gradient placeholder class (Tailwind) */
export function getCityGradient(_city: string): string {
  return 'from-[var(--bg-subtle)] to-[var(--bg-section)]';
}

/** Dish emoji for lightweight fallback icon */
export function getDishEmoji(dishName: string): string {
  const n = baseName(dishName).toLowerCase();
  if (n.includes('biryani'))                              return '🍛';
  if (n.includes('dosa'))                                 return '🫓';
  if (n.includes('idli'))                                 return '🫔';
  if (n.includes('noodle'))                               return '🍜';
  if (n.includes('fried rice') || n.includes('rice'))    return '🍚';
  if (n.includes('chicken') || n.includes('rogan'))      return '🍗';
  if (n.includes('paneer') || n.includes('dal'))         return '🧆';
  if (n.includes('prawn') || n.includes('crab') || n.includes('fish')) return '🦐';
  if (n.includes('salad') || n.includes('quinoa'))       return '🥗';
  if (n.includes('brownie') || n.includes('custard'))    return '🍮';
  if (n.includes('gulab') || n.includes('rasmalai') || n.includes('chikki')) return '🍬';
  if (n.includes('puri') || n.includes('pav') || n.includes('chaat')) return '🫙';
  if (n.includes('roll'))                                return '🌯';
  if (n.includes('paratha') || n.includes('vada') || n.includes('upma')) return '🫓';
  if (n.includes('burger'))                              return '🍔';
  if (n.includes('pizza'))                               return '🍕';
  return '🍽️';
}

/** Cuisine emoji */
export function getCuisineEmoji(cuisine: string): string {
  const map: Record<string, string> = {
    'South Indian':  '🫓',
    'North Indian':  '🍛',
    'Biryani':       '🍚',
    'Chinese':       '🍜',
    'Street Food':   '🫙',
    'Desserts':      '🍮',
    'Seafood':       '🦐',
    'Healthy':       '🥗',
  };
  return map[cuisine] ?? '🍽️';
}
