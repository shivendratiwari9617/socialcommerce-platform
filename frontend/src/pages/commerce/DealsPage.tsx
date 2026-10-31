import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Tag, Loader2, ShoppingBag, MapPin } from 'lucide-react';
import { growthApi } from '../../api/growth';
import { useAuthStore } from '../../store/auth.store';
import { useAddToCart } from '../../hooks/useAddToCart';
import { PriceTag } from '../../components/commerce/PriceTag';

export default function DealsPage() {
  const userId = useAuthStore((s) => s.user?.id);
  const addProduct = useAddToCart();
  const { data: deals, isLoading } = useQuery({
    queryKey: ['growth', 'deals'],
    queryFn: () => growthApi.deals(48),
    select: (r) => (r.data.data || []) as any[],
    refetchInterval: 60_000,
  });

  return (
    <div className="max-w-3xl mx-auto py-6 px-4">
      <h1 className="text-2xl font-bold flex items-center gap-2 mb-1"><Tag size={24} /> Flash deals</h1>
      <p className="text-sm text-gray-500 mb-4">Limited-time prices from local sellers. Deals end on their own, soonest first.</p>
      {isLoading && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>}
      {!isLoading && (deals || []).length === 0 && <p className="text-gray-400 text-sm py-12 text-center">No deals running right now.</p>}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {(deals || []).map((p) => (
          <div key={p.id} className="card overflow-hidden">
            <div className="h-36 bg-gray-100 flex items-center justify-center">
              {p.images?.[0] ? <img src={p.images[0]} alt={p.name} className="h-full w-full object-cover" /> : <ShoppingBag size={30} className="text-gray-300" />}
            </div>
            <div className="p-3">
              <p className="font-medium text-sm truncate">{p.name}</p>
              <PriceTag product={p} className="mt-0.5" />
              <Link to={`/storefront/${p.businessId}`} className="text-xs text-gray-500 hover:underline block truncate mt-1">{p.businessName}</Link>
              {p.city && <p className="text-xs text-gray-400 flex items-center gap-1"><MapPin size={10} />{p.city}</p>}
              {p.ownerId === userId ? (
                <p className="text-xs text-gray-400 mt-2">This is your deal</p>
              ) : p.type === 'service' ? (
                <Link to={`/storefront/${p.businessId}`} className="btn-secondary w-full mt-2 text-xs py-1.5 block text-center">View and book</Link>
              ) : (
                <button onClick={() => addProduct({ id: p.businessId, name: p.businessName }, p)} className="btn-primary w-full mt-2 text-xs py-1.5">Add to cart</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
