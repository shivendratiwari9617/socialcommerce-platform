import toast from 'react-hot-toast';
import { useCartStore } from '../store/cart.store';
import { affiliateCodeFor } from '../lib/affiliate';
import { effectivePrice } from '../components/commerce/PriceTag';

// Adds a product to the cart at its current (deal) price. The server re-prices every order anyway.
export function useAddToCart() {
  const cart = useCartStore();
  return (business: { id: string; name: string }, p: any, affiliateCode?: string | null) => {
    const item = {
      productId: p.id,
      name: p.name,
      price: effectivePrice(p),
      image: p.images?.[0] ?? null,
      maxQuantity: p.stockQuantity ?? null,
      affiliateCode: affiliateCode || affiliateCodeFor(p.id),
    };
    if (cart.add(business, item)) {
      toast.success('Added to cart');
    } else if (window.confirm(`Your cart has items from ${cart.businessName}. Start a new cart with ${business.name}?`)) {
      cart.replaceWith(business, item);
      toast.success('Added to a new cart');
    }
  };
}
