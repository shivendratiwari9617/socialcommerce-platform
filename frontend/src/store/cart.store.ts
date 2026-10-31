import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  image: string | null;
  quantity: number;
  maxQuantity: number | null; // stock at the time it was added; the server re-checks at checkout
  affiliateCode?: string; // link the shopper arrived through; the server decides whether it counts
}

interface CartState {
  businessId: string | null;
  businessName: string | null;
  items: CartItem[];
  // Returns false when the cart holds another business's items; the caller decides whether to replace them
  add: (business: { id: string; name: string }, item: Omit<CartItem, 'quantity'>) => boolean;
  replaceWith: (business: { id: string; name: string }, item: Omit<CartItem, 'quantity'>) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

const MAX_PER_ITEM = 99;
const cap = (q: number, max: number | null) => Math.max(1, Math.min(q, max ?? MAX_PER_ITEM, MAX_PER_ITEM));

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      businessId: null,
      businessName: null,
      items: [],
      add: (business, item) => {
        const { businessId, items } = get();
        if (businessId && businessId !== business.id && items.length > 0) return false;
        const existing = items.find((i) => i.productId === item.productId);
        set({
          businessId: business.id,
          businessName: business.name,
          items: existing
            ? items.map((i) => (i.productId === item.productId ? { ...i, affiliateCode: i.affiliateCode ?? item.affiliateCode, quantity: cap(i.quantity + 1, item.maxQuantity) } : i))
            : [...items, { ...item, quantity: 1 }],
        });
        return true;
      },
      replaceWith: (business, item) =>
        set({ businessId: business.id, businessName: business.name, items: [{ ...item, quantity: 1 }] }),
      setQuantity: (productId, quantity) =>
        set({ items: get().items.map((i) => (i.productId === productId ? { ...i, quantity: cap(quantity, i.maxQuantity) } : i)) }),
      remove: (productId) => {
        const items = get().items.filter((i) => i.productId !== productId);
        set(items.length ? { items } : { items, businessId: null, businessName: null });
      },
      clear: () => set({ items: [], businessId: null, businessName: null }),
    }),
    { name: 'sc-cart' },
  ),
);

export const cartCount = (items: CartItem[]) => items.reduce((n, i) => n + i.quantity, 0);
export const cartTotal = (items: CartItem[]) => items.reduce((sum, i) => sum + i.price * i.quantity, 0);
