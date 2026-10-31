import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { businessApi } from '../../api';
import { ShoppingBag, Loader2, Star, MapPin } from 'lucide-react';

export default function StorefrontPage() {
  const { bizId } = useParams<{ bizId: string }>();

  const { data: biz } = useQuery({
    queryKey: ['business', bizId],
    queryFn: () => businessApi.getById(bizId!),
    select: r => r.data.data,
    enabled: !!bizId,
  });

  const { data: products, isLoading } = useQuery({
    queryKey: ['products', bizId],
    queryFn: () => businessApi.getProducts(bizId!, { limit: 20 }),
    select: r => r.data.data || [],
    enabled: !!bizId,
  });

  if (!biz) return null;

  return (
    <div className="max-w-3xl mx-auto py-4 px-4">
      <div className="card p-6 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl bg-purple-100 flex items-center justify-center overflow-hidden">
            {biz.logo_url ? <img src={biz.logo_url} alt="" className="w-full h-full object-cover" /> : <ShoppingBag size={24} className="text-purple-600" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{biz.business_name}</h1>
              {biz.is_verified && <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">Verified</span>}
            </div>
            <p className="text-gray-500 text-sm">{biz.category}</p>
            {biz.city && <p className="text-gray-400 text-xs flex items-center gap-1"><MapPin size={10} />{biz.city}</p>}
          </div>
        </div>
        {biz.description && <p className="mt-4 text-sm text-gray-600">{biz.description}</p>}
      </div>

      <h2 className="font-semibold mb-3">Products & Services</h2>
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {(products || []).map((p: any) => (
            <div key={p.id} className="card overflow-hidden hover:shadow-md transition-shadow">
              <div className="h-40 bg-gray-100 flex items-center justify-center">
                {p.images?.[0] ? <img src={p.images[0]} alt={p.name} className="h-full w-full object-cover" /> : <ShoppingBag size={32} className="text-gray-300" />}
              </div>
              <div className="p-3">
                <p className="font-medium text-sm truncate">{p.name}</p>
                <p className="text-brand-600 font-bold text-sm mt-0.5">${parseFloat(p.price).toFixed(2)}</p>
                <button className="btn-primary w-full mt-2 text-xs py-1.5">
                  {p.type === 'service' ? 'Book Now' : 'Add to Cart'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
