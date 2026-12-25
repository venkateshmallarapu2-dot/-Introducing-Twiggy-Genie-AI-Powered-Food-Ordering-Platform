import { create } from 'zustand';
import { Cart } from '../types';
import { cartApi } from '../lib/api';

interface CartState {
  cart: Cart;
  loading: boolean;
  fetchCart: () => Promise<void>;
  addItem: (dish_id: string, quantity?: number) => Promise<string | null>;
  updateItem: (dish_id: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  itemCount: () => number;
}

export const useCartStore = create<CartState>((set, get) => ({
  cart: { items: [], subtotal: 0 },
  loading: false,
  fetchCart: async () => {
    try {
      set({ loading: true });
      const data = await cartApi.view();
      set({ cart: data, loading: false });
    } catch { set({ loading: false }); }
  },
  addItem: async (dish_id, quantity = 1) => {
    try {
      await cartApi.add(dish_id, quantity);
      await get().fetchCart();
      return null;
    } catch (err: any) {
      return err?.response?.data?.error ?? 'Failed to add item';
    }
  },
  updateItem: async (dish_id, quantity) => {
    try {
      await cartApi.update(dish_id, quantity);
      await get().fetchCart();
    } catch {}
  },
  clearCart: async () => {
    try {
      await cartApi.clear();
      set({ cart: { items: [], subtotal: 0 } });
    } catch {}
  },
  itemCount: () => get().cart.items.reduce((s, i) => s + i.quantity, 0),
}));
