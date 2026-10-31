import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ShoppingBag, Loader2, MapPin, CalendarClock, X, Settings } from 'lucide-react';
import { businessApi, commerceApi } from '../../api';
import { growthApi } from '../../api/growth';
import { useAuthStore } from '../../store/auth.store';
import { useAddToCart } from '../../hooks/useAddToCart';
import { rememberAffiliate } from '../../lib/affiliate';
import { PriceTag, effectivePrice } from '../../components/commerce/PriceTag';

function BookingModal({ product, onClose }: Readonly<{ product: any; onClose: () => void }>) {
  const navigate = useNavigate();
  const [when, setWhen] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!when) return toast.error('Choose a date and time');
    setSubmitting(true);
    try {
      await commerceApi.createBooking({ productId: product.id, scheduledAt: new Date(when).toISOString(), notes: notes || undefined });
      toast.success('Booking requested. The seller will confirm it.');
      onClose();
      navigate('/orders?tab=bookings');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not create the booking');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Book {product.name}</h2>
          <button onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <p className="text-sm text-gray-500">${effectivePrice(product).toFixed(2)}. You pay the seller directly; the booking is confirmed by them.</p>
        <div>
          <label htmlFor="booking-when" className="block text-sm font-medium mb-1">Date and time</label>
          <input id="booking-when" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <div>
          <label htmlFor="booking-notes" className="block text-sm font-medium mb-1">Notes (optional)</label>
          <textarea id="booking-notes" className="input resize-none" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <button onClick={submit} disabled={submitting} className="btn-primary w-full">{submitting ? 'Requesting…' : 'Request booking'}</button>
      </div>
    </div>
  );
}

export default function StorefrontPage() {
  const params = useParams<{ id?: string; bizId?: string }>();
  const bizId = params.bizId ?? params.id;
  const user = useAuthStore((s) => s.user);
  const addProduct = useAddToCart();
  const [searchParams] = useSearchParams();
  const ref = searchParams.get('ref');
  const [bookingProduct, setBookingProduct] = useState<any | null>(null);

  // A shared affiliate link: count the visit and remember the code for this product
  useEffect(() => {
    if (!ref) return;
    growthApi.visit(ref)
      .then((r) => { if (r.data.data.active) rememberAffiliate(r.data.data.productId, ref); })
      .catch(() => { /* an unknown link just means no commission */ });
  }, [ref]);

  const { data: biz, isLoading: bizLoading } = useQuery({
    queryKey: ['business', bizId],
    queryFn: () => businessApi.getById(bizId!),
    select: (r) => r.data.data,
    enabled: !!bizId,
  });

  const { data: products, isLoading } = useQuery({
    queryKey: ['products', bizId],
    queryFn: () => businessApi.getProducts(bizId!, { limit: 50 }),
    select: (r) => r.data.data || [],
    enabled: !!bizId,
  });

  if (bizLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  if (!biz) return <div className="p-8 text-center text-gray-500">Store not found</div>;

  const isOwner = biz.userId === user?.id;

  const addToCart = (p: any) => addProduct({ id: biz.id, name: biz.businessName }, p);

  return (
    <div className="max-w-3xl mx-auto py-4 px-4">
      <div className="card p-6 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl bg-purple-100 flex items-center justify-center overflow-hidden">
            {biz.logoUrl ? <img src={biz.logoUrl} alt="" className="w-full h-full object-cover" /> : <ShoppingBag size={24} className="text-purple-600" />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold truncate">{biz.businessName}</h1>
              {biz.isVerified && <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">Verified</span>}
            </div>
            <p className="text-gray-500 text-sm capitalize">{String(biz.category).replace('_', ' ')}</p>
            {biz.city && <p className="text-gray-400 text-xs flex items-center gap-1"><MapPin size={10} />{biz.city}</p>}
          </div>
          {isOwner && (
            <Link to="/seller" className="btn-secondary text-sm inline-flex items-center gap-1"><Settings size={14} /> Manage store</Link>
          )}
        </div>
        {biz.description && <p className="mt-4 text-sm text-gray-600">{biz.description}</p>}
      </div>

      <h2 className="font-semibold mb-3">Products and services</h2>
      {isLoading && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>}
      {!isLoading && (products || []).length === 0 && <p className="text-gray-400 text-sm py-8 text-center">Nothing listed yet.</p>}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {(products || []).map((p: any) => {
          const soldOut = p.status === 'out_of_stock';
          const isService = p.type === 'service';
          return (
            <div key={p.id} className="card overflow-hidden hover:shadow-md transition-shadow">
              <div className="h-40 bg-gray-100 flex items-center justify-center">
                {p.images?.[0] ? <img src={p.images[0]} alt={p.name} className="h-full w-full object-cover" /> : <ShoppingBag size={32} className="text-gray-300" />}
              </div>
              <div className="p-3">
                <p className="font-medium text-sm truncate">{p.name}</p>
                <PriceTag product={p} className="mt-0.5" />
                {p.stockQuantity !== null && !isService && !soldOut && p.stockQuantity <= 5 && (
                  <p className="text-xs text-amber-600 mt-0.5">Only {p.stockQuantity} left</p>
                )}
                {isOwner && <p className="text-xs text-gray-400 mt-2">This is your listing</p>}
                {!isOwner && soldOut && <p className="text-xs text-gray-500 mt-2">Sold out</p>}
                {!isOwner && !soldOut && isService && (
                  <button onClick={() => setBookingProduct(p)} className="btn-primary w-full mt-2 text-xs py-1.5 inline-flex items-center justify-center gap-1">
                    <CalendarClock size={12} /> Book now
                  </button>
                )}
                {!isOwner && !soldOut && !isService && (
                  <button onClick={() => addToCart(p)} className="btn-primary w-full mt-2 text-xs py-1.5">Add to cart</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {bookingProduct && <BookingModal product={bookingProduct} onClose={() => setBookingProduct(null)} />}
    </div>
  );
}
