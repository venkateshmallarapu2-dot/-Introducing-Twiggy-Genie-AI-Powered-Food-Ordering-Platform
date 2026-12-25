'use client';
import { useState } from 'react';
import Image from 'next/image';
import { Plus, Minus } from 'lucide-react';
import toast from 'react-hot-toast';
import { getDishImage, getDishEmoji } from '../../../lib/images';
import { cartApi } from '../../../lib/api';
import { useCartStore } from '../../../store/cartStore';
import { useAuthStore } from '../../../store/authStore';

export interface FoodCardData {
  id: string;
  name: string;
  price: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly?: boolean;
  spice_level?: number;
  allergens?: string[];
  rating?: number;
  prep_minutes?: number;
  restaurant_id?: string;
  restaurant_name?: string;
  is_available?: boolean;
}

const VegDot = ({ type }: { type: string }) => {
  const color = type === 'veg' ? 'var(--brand-green)' : type === 'egg' ? '#14243A' : 'var(--error)';
  return (
    <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm border-2 flex-shrink-0" style={{ borderColor: color }}>
      <span className="w-2 h-2 rounded-full" style={{ background: color }} />
    </span>
  );
};

export default function FoodCard({ dish, onAddMessage }: {
  dish: FoodCardData;
  onAddMessage?: (msg: string) => void;
}) {
  const [imgErr, setImgErr] = useState(false);
  const [adding, setAdding] = useState(false);
  const { cart, fetchCart } = useCartStore();
  const { token } = useAuthStore();

  const cartItem = cart.items.find(i => i.dish_id === dish.id);
  const qty = cartItem?.quantity ?? 0;

  const handleAdd = async () => {
    if (!token) { toast.error('Please login to add items'); return; }
    setAdding(true);
    try {
      await cartApi.add(dish.id, 1);
      await fetchCart();
      toast.success(`${dish.name} added! 🛒`);
    } catch (err: any) {
      const msg = err?.response?.data?.error ?? 'Failed to add item';
      toast.error(msg);
      if (onAddMessage) onAddMessage(`I tried to add ${dish.name} but got: ${msg}`);
    }
    setAdding(false);
  };

  const handleChange = async (delta: number) => {
    const newQty = qty + delta;
    try {
      await cartApi.update(dish.id, Math.max(0, newQty));
      await fetchCart();
    } catch { toast.error('Could not update quantity'); }
  };

  return (
    <div className="bg-surface rounded-2xl overflow-hidden shadow-sm border border-border hover:shadow-md transition-shadow flex flex-col">
      {/* Image */}
      <div className="relative h-28 bg-brand-50">
        {!imgErr ? (
          <Image
            src={getDishImage(dish.name, 320, 224)}
            alt={dish.name} fill sizes="(max-width: 160px) 160px"
            className="object-cover"
            onError={() => setImgErr(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-3xl bg-[var(--bg-subtle)]">
            {getDishEmoji(dish.name)}
          </div>
        )}
        {/* Veg indicator */}
        <div className="absolute top-2 left-2">
          <VegDot type={dish.veg_type} />
        </div>
        {dish.jain_friendly && (
          <span className="absolute top-2 right-2 text-[9px] px-1.5 py-0.5 rounded-full font-bold"
            style={{ background:'var(--ink)', color:'var(--text-inverse)' }}>JAIN</span>
        )}
      </div>

      {/* Info */}
      <div className="p-2.5 flex flex-col flex-1">
        <p className="font-semibold text-heading text-xs leading-snug line-clamp-2 flex-1">{dish.name}</p>
        {dish.restaurant_name && (
          <p className="text-[10px] text-muted truncate mt-0.5">{dish.restaurant_name}</p>
        )}

        <div className="flex items-center justify-between mt-1.5">
          <p className="font-bold text-sm" style={{ color:'var(--ink)' }}>₹{dish.price}</p>
          {dish.spice_level != null && dish.spice_level > 0 && (
            <span className="text-[10px] text-muted">{'🌶'.repeat(Math.min(dish.spice_level, 3))}</span>
          )}
        </div>

        {/* Allergen warning */}
        {dish.allergens && dish.allergens.length > 0 && (
          <p className="text-[10px] text-muted mt-1 truncate">⚠ {dish.allergens.join(', ')}</p>
        )}

        {/* Add / quantity */}
        {dish.is_available === false ? (
          <p className="text-[10px] text-muted mt-2 text-center">Not available</p>
        ) : qty === 0 ? (
          <button
            onClick={handleAdd}
            disabled={adding}
            className="mt-2 w-full flex items-center justify-center gap-1 text-white text-xs font-semibold py-1.5 rounded-xl transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ background:'var(--ink)' }}
          >
            <Plus size={12} /> {adding ? '...' : 'Add'}
          </button>
        ) : (
          <div className="mt-2 flex items-center justify-between border-2 rounded-xl overflow-hidden"
            style={{ borderColor:'var(--ink)' }}>
            <button onClick={() => handleChange(-1)} className="px-2 py-1 hover:bg-[var(--bg-subtle)]" style={{ color:'var(--ink)' }}>
              <Minus size={12} />
            </button>
            <span className="text-xs font-bold" style={{ color:'var(--ink)' }}>{qty}</span>
            <button onClick={() => handleChange(1)} className="px-2 py-1 hover:bg-[var(--bg-subtle)]" style={{ color:'var(--ink)' }}>
              <Plus size={12} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

