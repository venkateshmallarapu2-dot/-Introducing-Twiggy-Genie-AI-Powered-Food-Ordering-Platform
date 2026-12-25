'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { restaurantApi } from '../../lib/api';
import { Restaurant, Dish, RestaurantReview } from '../../types';
import DishCard from './DishCard';
import { Star, Clock, Flame, Leaf } from 'lucide-react';
import Link from 'next/link';
import { getRestaurantImage, getCuisineEmoji, getCityGradient } from '../../lib/images';

const priceBand = (b: number) => Array(b).fill('₹').join('');

export default function RestaurantPageClient({ restaurantId }: { restaurantId: string }) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [filtered, setFiltered] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [maxSpice, setMaxSpice] = useState(5);
  const [imgError, setImgError] = useState(false);
  const [reviews, setReviews] = useState<RestaurantReview[]>([]);
  const [reviewAvg, setReviewAvg] = useState<number | null>(null);

  useEffect(() => {
    restaurantApi.reviews(restaurantId)
      .then((d: { reviews?: RestaurantReview[]; average_rating?: number | null }) => {
        setReviews(d?.reviews ?? []);
        setReviewAvg(d?.average_rating ?? null);
      })
      .catch(() => {});
  }, [restaurantId]);

  useEffect(() => {
    (async () => {
      try {
        const [r, m] = await Promise.all([
          restaurantApi.get(restaurantId),
          restaurantApi.menu(restaurantId),
        ]);
        setRestaurant(r);
        setDishes(m.dishes);
        setFiltered(m.dishes);
      } catch {}
      setLoading(false);
    })();
  }, [restaurantId]);

  useEffect(() => {
    let list = [...dishes];
    if (vegOnly)  list = list.filter(d => d.veg_type === 'veg');
    if (jainOnly) list = list.filter(d => d.jain_friendly);
    list = list.filter(d => (d.spice_level ?? 0) <= maxSpice);
    setFiltered(list);
  }, [vegOnly, jainOnly, maxSpice, dishes]);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
    </div>
  );

  if (!restaurant) return (
    <div className="text-center py-20 text-muted">Restaurant not found.</div>
  );

  const heroUrl = getRestaurantImage(restaurant.cuisine, restaurant.id, 1200, 480);
  const gradient = getCityGradient(restaurant.city);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Back */}
      <Link href="/" className="text-sm text-primary hover:underline mb-4 inline-block">
        ← Back to restaurants
      </Link>

      {/* Hero card */}
      <div className="glass overflow-hidden shadow-sm mb-6">
        {/* Hero image */}
        <div className={`relative h-56 md:h-64 bg-gradient-to-br ${gradient}`}>
          {!imgError ? (
            <Image
              src={heroUrl}
              alt={restaurant.name}
              fill
              priority
              sizes="(max-width: 896px) 100vw, 896px"
              className="object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${gradient} flex items-center justify-center text-6xl`}>
              {getCuisineEmoji(restaurant.cuisine)}
            </div>
          )}
          {/* Open/closed badge */}
          <div className="absolute top-4 right-4">
            <span className={`px-3 py-1.5 rounded-full text-sm font-semibold shadow ${
              restaurant.is_open ? 'text-white' : 'text-white'
            }`}
            style={{ background: restaurant.is_open ? 'var(--brand-green)' : 'var(--error)' }}>
              {restaurant.is_open ? '● Open Now' : '● Closed'}
            </span>
          </div>
        </div>

        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-heading">{restaurant.name}</h1>
              <p className="text-muted mt-1">
                {getCuisineEmoji(restaurant.cuisine)} {restaurant.cuisine} • {restaurant.city}
              </p>
              <p className="text-muted text-sm mt-2 max-w-lg leading-relaxed">
                {restaurant.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 mt-4 text-sm text-body">
            <span className="flex items-center gap-1.5">
              <Star size={15} style={{ color:'var(--ink)', fill:'var(--ink)' }} />
              <span className="font-semibold text-heading">{restaurant.rating}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Clock size={15} className="text-muted" />
              {restaurant.open_hours}
            </span>
            <span className="font-semibold text-muted">{priceBand(restaurant.price_band)}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5 items-center">
        <button
          onClick={() => setVegOnly(v => !v)}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm border transition-colors ${
            vegOnly ? 'bg-[var(--ink)] border-[var(--ink)] text-white font-semibold' : 'border-border text-body hover:border-[var(--border-strong)]'
          }`}
        >
          <Leaf size={14} /> Veg Only
        </button>
        <button
          onClick={() => setJainOnly(v => !v)}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm border transition-colors ${
            jainOnly ? 'bg-emerald-50 border-emerald-400 text-emerald-700 font-medium' : 'border-border text-body hover:border-border'
          }`}
        >
          Jain Only
        </button>
        <div className="flex items-center gap-2">
          <Flame size={14} className="text-red-400" />
          <input
            type="range" min={0} max={5} value={maxSpice}
            onChange={e => setMaxSpice(Number(e.target.value))}
            className="accent-brand-500 w-24"
          />
          <span className="text-xs text-muted w-16">Spice ≤ {maxSpice}</span>
        </div>
      </div>

      {/* Menu */}
      <h2 className="text-lg font-bold text-heading mb-4">
        Menu
        <span className="ml-2 text-sm font-normal text-muted">({filtered.length} items)</span>
      </h2>

      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted">No dishes match your filters.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map(d => <DishCard key={d.id} dish={d} />)}
        </div>
      )}

      {/* Customer food reviews (written after delivery) */}
      <h2 className="text-lg font-bold text-heading mt-10 mb-4 flex items-center gap-2">
        <Star size={16} style={{ color:'var(--ink)', fill:'var(--ink)' }} /> Food reviews
        {reviewAvg != null && (
          <span className="text-sm font-normal text-muted">
            {reviewAvg}/5 from delivered orders
          </span>
        )}
      </h2>
      {reviews.length === 0 ? (
        <p className="text-sm text-muted">No written reviews yet — order from here and be the first to review the food.</p>
      ) : (
        <div className="space-y-3">
          {reviews.map(r => (
            <div key={r.order_id} className="glass border border-border rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="flex gap-0.5">
                  {[1, 2, 3, 4, 5].map(n => (
                    <Star key={n} size={13}
                      className={n <= (r.restaurant_rating ?? 0) ? '' : 'text-muted'}
              style={n <= (r.restaurant_rating ?? 0) ? { color:'var(--ink)', fill:'var(--ink)' } : undefined} />
                  ))}
                </span>
                <span className="text-[11px] text-muted">
                  {new Date(r.created_at).toLocaleDateString()}
                </span>
              </div>
              {r.review_text && <p className="text-sm text-body">“{r.review_text}”</p>}
              {r.items?.length > 0 && (
                <p className="text-[11px] text-muted mt-1 truncate">
                  Ordered: {r.items.map((i: any) => `${i.name} × ${i.quantity}`).join(', ')}
                </p>
              )}
              {r.photos?.length ? (
                <div className="flex gap-2 mt-2">
                  {r.photos.slice(0, 3).map((p, i) => (
                    <img key={i} src={p} alt="Customer food photo"
                      className="w-16 h-16 object-cover rounded-lg border border-border" />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

