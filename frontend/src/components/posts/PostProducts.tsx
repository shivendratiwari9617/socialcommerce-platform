import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ShoppingBag, ShoppingCart } from 'lucide-react';
import { growthApi } from '../../api/growth';
import { useAuthStore } from '../../store/auth.store';
import { useAddToCart } from '../../hooks/useAddToCart';
import { PriceTag } from '../commerce/PriceTag';

// Buy buttons for products tagged in a post. Sales made here carry the author's affiliate code when one applies.
export default function PostProducts({ postId }: Readonly<{ postId: string }>) {
  const userId = useAuthStore((s) => s.user?.id);
  const addProduct = useAddToCart();
  const { data: products = [] } = useQuery({
    queryKey: ['post-products', postId],
    queryFn: () => growthApi.postProducts(postId),
    select: (r) => (r.data.data || []) as any[],
    staleTime: 60_000,
  });
  if (products.length === 0) return null;

  return (
    <div className="px-4 pb-3" data-testid="post-products">
      <p className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-1"><ShoppingBag size={12} /> Shop this post</p>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {products.map((p) => {
          const soldOut = p.status === 'out_of_stock';
          const own = p.ownerId === userId;
          const isService = p.type === 'service';
          return (
            <div key={p.id} className="w-36 flex-shrink-0 border rounded-xl overflow-hidden bg-white">
              <div className="h-24 bg-gray-100 flex items-center justify-center">
                {p.images?.[0] ? <img src={p.images[0]} alt={p.name} className="w-full h-full object-cover" /> : <ShoppingBag size={22} className="text-gray-300" />}
              </div>
              <div className="p-2">
                <p className="text-xs font-medium truncate">{p.name}</p>
                <PriceTag product={p} />
                <p className="text-[11px] text-gray-400 truncate">{p.businessName}</p>
                {soldOut && <p className="text-xs text-gray-500 mt-1">Sold out</p>}
                {!soldOut && isService && (
                  <Link to={`/storefront/${p.businessId}`} className="btn-secondary w-full mt-1 text-xs py-1 block text-center">Book</Link>
                )}
                {!soldOut && !isService && !own && (
                  <button
                    onClick={() => addProduct({ id: p.businessId, name: p.businessName }, p, p.affiliateCode)}
                    className="btn-primary w-full mt-1 text-xs py-1 inline-flex items-center justify-center gap-1"
                  >
                    <ShoppingCart size={11} /> Add to cart
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
