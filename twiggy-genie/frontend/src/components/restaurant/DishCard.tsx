'use client';
import Image from 'next/image';
import { Plus, Minus } from 'lucide-react';
import { Dish } from '../../types';
import { useCartStore } from '../../store/cartStore';
import { useAuthStore } from '../../store/authStore';
import toast from 'react-hot-toast';
import { useState } from 'react';
import { getDishImage, getDishEmoji } from '../../lib/images';

const VegDot = ({ type }: { type: string }) => {
  const c = type==='veg' ? 'var(--brand-green)' : type==='egg' ? '#14243A' : 'var(--error)';
  return (
    <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm border-2 flex-shrink-0" style={{ borderColor:c }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background:c }} />
    </span>
  );
};

export default function DishCard({ dish }: { dish: Dish }) {
  const { addItem, cart, updateItem } = useCartStore();
  const { token } = useAuthStore();
  const [adding, setAdding] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const cartItem = cart.items.find(i => i.dish_id === dish.id);
  const qty = cartItem?.quantity ?? 0;

  const handleAdd = async () => {
    if (!token) { toast.error('Please login to add items'); return; }
    setAdding(true);
    const err = await addItem(dish.id);
    setAdding(false);
    if (err) toast.error(err);
    else toast.success(`${dish.name} added 🛒`);
  };

  return (
    <div className="tg-card flex gap-3.5 p-3.5 group">
      {/* Text section */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1.5">
          <VegDot type={dish.veg_type} />
          {dish.jain_friendly && (
            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-sm border tg-badge-green"
              style={{ fontSize:'9px' }}>JAIN</span>
          )}
        </div>

        <h4 className="font-semibold text-sm leading-snug" style={{ color:'var(--text-primary)' }}>{dish.name}</h4>
        <p className="font-bold mt-1" style={{ color:'var(--ink)', fontSize:'.875rem' }}>₹{dish.price}</p>

        <div className="flex items-center gap-3 mt-2 text-xs" style={{ color:'var(--text-muted)' }}>
          {/* Spice level */}
          <span className="flex gap-0.5 items-center">
            {[1,2,3,4,5].map(i => (
              <span key={i} className="inline-block w-1.5 h-1.5 rounded-full"
                style={{ background: i<=(dish.spice_level??0) ? 'var(--ink)' : 'var(--border-medium)' }} />
            ))}
          </span>
          <span>⏱ {dish.prep_minutes}m</span>
          {dish.allergens.length > 0 && (
            <span className="px-1.5 py-0.5 rounded text-[10px] border"
              style={{ background:'var(--bg-subtle)', borderColor:'var(--border-medium)', color:'var(--text-secondary)' }}>
              ⚠ {dish.allergens.slice(0,2).join(', ')}
            </span>
          )}
        </div>
      </div>

      {/* Image + button */}
      <div className="flex flex-col items-center gap-2 flex-shrink-0">
        <div className="relative w-24 h-24 overflow-hidden rounded-xl"
          style={{ border:'1px solid var(--border-light)', background:'var(--bg-subtle)' }}>
          {!imgErr ? (
            <Image src={getDishImage(dish.name, 192, 192)} alt={dish.name}
              fill sizes="96px" className="object-cover group-hover:scale-105 transition-transform duration-300"
              onError={() => setImgErr(true)} />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-3xl"
              style={{ background:'var(--bg-subtle)' }}>
              {getDishEmoji(dish.name)}
            </div>
          )}
        </div>

        {!dish.is_available ? (
          <span className="text-xs text-center" style={{ color:'var(--text-muted)' }}>Unavailable</span>
        ) : qty === 0 ? (
          <button onClick={handleAdd} disabled={adding}
            className="w-full text-xs font-bold py-1.5 rounded-lg transition-all disabled:opacity-50"
            style={{
              border:'1.5px solid var(--ink)', color:'var(--text-inverse)',
              background:'var(--ink)',
            }}>
            {adding ? '…' : 'ADD'}
          </button>
        ) : (
          <div className="flex items-center gap-1 w-full rounded-lg overflow-hidden border"
            style={{ borderColor:'var(--ink)' }}>
            <button onClick={() => updateItem(dish.id, qty-1)}
              className="flex-1 py-1.5 text-center hover:bg-[var(--bg-subtle)] transition-colors"
              style={{ color:'var(--ink)' }}>
              <Minus size={12} className="mx-auto" />
            </button>
            <span className="font-bold text-sm px-2" style={{ color:'var(--ink)' }}>{qty}</span>
            <button onClick={() => updateItem(dish.id, qty+1)}
              className="flex-1 py-1.5 text-center hover:bg-[var(--bg-subtle)] transition-colors"
              style={{ color:'var(--ink)' }}>
              <Plus size={12} className="mx-auto" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
