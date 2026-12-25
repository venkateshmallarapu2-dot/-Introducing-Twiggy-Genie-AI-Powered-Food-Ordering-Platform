'use client';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Star, Clock, ExternalLink } from 'lucide-react';
import { getRestaurantImage, getCuisineEmoji } from '../../../lib/images';

export interface RestaurantCardData {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  price_band: number;
  is_open: boolean;
  city: string;
  open_hours?: string;
}

export default function RestaurantCard({ r, onViewMenu }: { r: RestaurantCardData; onViewMenu?: (id: string, name: string) => void }) {
  const [imgErr, setImgErr] = useState(false);
  const priceBand = Array(r.price_band).fill('₹').join('');

  return (
    <div className="bg-surface rounded-2xl overflow-hidden shadow-sm border border-border hover:shadow-md transition-shadow flex-shrink-0 w-56">
      {/* Image */}
      <div className="relative h-32 bg-brand-50">
        {!imgErr ? (
          <Image
            src={getRestaurantImage(r.cuisine, r.id, 400, 250)}
            alt={r.name} fill sizes="224px"
            className="object-cover"
            onError={() => setImgErr(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-4xl bg-[var(--bg-subtle)]">
            {getCuisineEmoji(r.cuisine)}
          </div>
        )}
        {/* Open/closed */}
        <span className={`absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-full ${
          r.is_open ? '' : ''
        }`}
          style={r.is_open
            ? { background:'var(--brand-green)', color:'var(--text-inverse)' }
            : { background:'var(--error)', color:'var(--text-inverse)' }}>
          {r.is_open ? '● Open' : '● Closed'}
        </span>
        {/* Cuisine */}
        <span className="absolute bottom-2 left-2 bg-[#0A1322]/60 text-white text-[10px] px-2 py-0.5 rounded-full backdrop-blur-sm">
          {getCuisineEmoji(r.cuisine)} {r.cuisine}
        </span>
      </div>

      {/* Content */}
      <div className="p-3">
        <p className="font-semibold text-heading text-sm truncate">{r.name}</p>
        <p className="text-xs text-muted truncate">{r.city}</p>
        <div className="flex items-center gap-2 mt-2 text-xs text-body">
          <span className="flex items-center gap-0.5 font-medium text-heading">
            <Star size={11} style={{ color:'var(--ink)', fill:'var(--ink)' }} /> {r.rating}
          </span>
          <span className="text-muted">•</span>
          <span>{priceBand}</span>
          <span className="text-muted">•</span>
          <span className="flex items-center gap-0.5"><Clock size={10} /> 30-45m</span>
        </div>
        <button
          onClick={() => onViewMenu?.(r.id, r.name)}
          className="mt-2.5 w-full text-white text-xs font-semibold py-1.5 rounded-xl transition-colors hover:opacity-90"
          style={{ background:'var(--ink)' }}
        >
          View Menu
        </button>
      </div>
    </div>
  );
}

