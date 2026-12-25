'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Star, Clock, Bike } from 'lucide-react';
import { Restaurant } from '../../types';
import { getRestaurantImage, getCuisineEmoji } from '../../lib/images';

const priceBand = (b: number) => Array(Math.min(Math.max(Number(b)||1,1),4)).fill('₹').join('');

export default function RestaurantCard({ r }: { r: Restaurant }) {
  const [imgErr, setImgErr] = useState(false);
  const imgSrc = getRestaurantImage(r.cuisine, r.id, 600, 400);

  return (
    <Link href={`/restaurants/${r.id}`}>
      <div className="tg-card card-hover group overflow-hidden cursor-pointer">

        {/* ── Photo hero ── */}
        <div className="relative h-44 overflow-hidden" style={{ background:'var(--bg-subtle)' }}>
          {!imgErr ? (
            <Image
              src={imgSrc}
              alt={r.name}
              fill
              sizes="(max-width:640px) 100vw, 25vw"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
              onError={() => setImgErr(true)}
              unoptimized
            />
          ) : (
            /* Emoji tile fallback — still looks great */
            <div className="w-full h-full flex flex-col items-center justify-center gap-2"
              style={{ background:'var(--bg-section)' }}>
              <span className="text-5xl">{getCuisineEmoji(r.cuisine)}</span>
              <span className="text-[10px] font-semibold tracking-widest uppercase"
                style={{ color:'var(--text-muted)' }}>{r.cuisine}</span>
            </div>
          )}

          {/* gradient overlay */}
          <div className="absolute inset-0 pointer-events-none"
            style={{ background:'linear-gradient(to top,rgba(13,26,46,.55) 0%,transparent 50%)' }} />

          {/* Closed overlay */}
          {!r.is_open && (
            <div className="absolute inset-0 flex items-center justify-center"
              style={{ background:'rgba(10,19,34,.60)' }}>
              <span className="text-xs font-bold px-3 py-1 rounded-full"
                style={{ background:'var(--error,#D93636)', color:'#FAF8F2' }}>
                Closed
              </span>
            </div>
          )}

          {/* chips row */}
          <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md backdrop-blur-sm"
              style={{ background:'rgba(13,26,46,.78)', color:'#FAF8F2' }}>
              {r.cuisine}
            </span>
            {r.is_open && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md"
                style={{ background:'var(--brand-green,#2E7D5B)', color:'#FAF8F2' }}>
                Open
              </span>
            )}
          </div>
        </div>

        {/* ── Info ── */}
        <div className="p-3.5">
          <div className="flex justify-between items-start gap-2">
            <h3 className="font-semibold text-sm leading-snug line-clamp-1"
              style={{ color:'var(--text-primary)' }}>{r.name}</h3>
            <span className="text-xs font-semibold flex-shrink-0"
              style={{ color:'var(--text-muted)' }}>{priceBand(r.price_band)}</span>
          </div>
          <p className="text-xs mt-0.5 line-clamp-1" style={{ color:'var(--text-muted)' }}>{r.city}</p>

          <div className="flex items-center gap-3 mt-2.5 pt-2.5 border-t text-xs"
            style={{ borderColor:'var(--border-light)', color:'var(--text-muted)' }}>
            <span className="flex items-center gap-1">
              <Star size={11} style={{ color:'var(--gold,#C6A76A)', fill:'var(--gold,#C6A76A)' }} />
              <span className="font-semibold" style={{ color:'var(--text-primary)' }}>
                {Number(r.rating).toFixed(1)}
              </span>
            </span>
            <span className="flex items-center gap-1"><Clock size={11} /> 30–45 min</span>
            <span className="flex items-center gap-1"><Bike size={11} /> ₹30</span>
          </div>
        </div>

      </div>
    </Link>
  );
}
