import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ShoppingCart, Trash2, Minus, Plus, ShoppingBag, ShieldCheck, Gift } from 'lucide-react';
import { commerceApi } from '../../api';
import { growthApi } from '../../api/growth';
import { useCartStore, cartTotal } from '../../store/cart.store';

const emptyAddress = { fullName: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: '', phone: '' };

export default function CheckoutPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { items, businessId, businessName, setQuantity, remove, clear } = useCartStore();
  const [address, setAddress] = useState(emptyAddress);
  const [paying, setPaying] = useState(false);
  const [usePoints, setUsePoints] = useState(false);
  // One key per distinct order request: pressing Pay twice, or retrying after a dropped connection, reuses it
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const total = cartTotal(items);

  const { data: loyalty } = useQuery({
    queryKey: ['growth', 'loyalty'],
    queryFn: () => growthApi.loyalty(),
    select: (r) => r.data.data,
  });
  // Points pay for at most half the order; 100 points are worth $1
  const rules = loyalty?.rules;
  const maxPoints = rules ? Math.min(loyalty.points, Math.floor((total * rules.maxRedeemShare) / rules.pointValueUsd)) : 0;
  const pointsToUse = usePoints ? maxPoints : 0;
  const discount = rules ? Math.round(pointsToUse * rules.pointValueUsd * 100) / 100 : 0;
  const totalDue = Math.max(total - discount, 0);

  const { data: config } = useQuery({
    queryKey: ['commerce', 'config'],
    queryFn: () => commerceApi.getConfig(),
    select: (r) => r.data.data as { mode: 'mock' | 'stripe'; commissionRate: number },
    staleTime: 5 * 60_000,
  });

  const setField = (key: keyof typeof address) => (e: { target: { value: string } }) => setAddress((a) => ({ ...a, [key]: e.target.value }));

  const pay = async () => {
    const missing = (['fullName', 'line1', 'city', 'postalCode', 'country'] as const).find((k) => !address[k].trim());
    if (missing) return toast.error('Please complete your shipping address');
    setPaying(true);
    try {
      const shippingAddress = Object.fromEntries(Object.entries(address).filter(([, v]) => v.trim() !== ''));
      const payload = {
        businessId,
        items: items.map((i) => ({ productId: i.productId, quantity: i.quantity, ...(i.affiliateCode ? { affiliateCode: i.affiliateCode } : {}) })),
        shippingAddress,
        ...(pointsToUse > 0 ? { redeemPoints: pointsToUse } : {}),
      };
      const signature = JSON.stringify(payload);
      if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
      const { data } = await commerceApi.createOrder(payload, attempt.current.key);
      await commerceApi.confirmOrder(data.data.order.id);
      attempt.current = null;
      clear();
      qc.invalidateQueries({ queryKey: ['growth'] });
      toast.success('Order placed. Thank you!');
      navigate('/orders');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-md mx-auto py-16 px-4 text-center">
        <ShoppingCart size={48} className="mx-auto text-gray-300 mb-3" />
        <h1 className="text-xl font-bold mb-1">Your cart is empty</h1>
        <p className="text-gray-500 text-sm mb-4">Find something you like in a store.</p>
        <Link to="/search" className="btn-primary inline-block">Browse stores</Link>
      </div>
    );
  }

  const stripeMode = config?.mode === 'stripe';

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 grid md:grid-cols-5 gap-6">
      <div className="md:col-span-3 space-y-4">
        <h1 className="text-2xl font-bold flex items-center gap-2"><ShoppingCart size={24} /> Checkout</h1>
        <div className="card divide-y">
          <p className="p-3 text-sm text-gray-500">Items from <Link to={`/storefront/${businessId}`} className="font-medium text-brand-600 hover:underline">{businessName}</Link></p>
          {items.map((i) => (
            <div key={i.productId} className="p-3 flex items-center gap-3">
              <div className="w-14 h-14 rounded-lg bg-gray-100 overflow-hidden flex-shrink-0 flex items-center justify-center">
                {i.image ? <img src={i.image} alt="" className="w-full h-full object-cover" /> : <ShoppingBag size={18} className="text-gray-300" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{i.name}</p>
                <p className="text-xs text-gray-500">${i.price.toFixed(2)} each</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setQuantity(i.productId, i.quantity - 1)} aria-label="Decrease quantity" className="p-1 rounded border"><Minus size={12} /></button>
                <span className="w-6 text-center text-sm">{i.quantity}</span>
                <button onClick={() => setQuantity(i.productId, i.quantity + 1)} aria-label="Increase quantity" className="p-1 rounded border"><Plus size={12} /></button>
              </div>
              <p className="w-16 text-right text-sm font-medium">${(i.price * i.quantity).toFixed(2)}</p>
              <button onClick={() => remove(i.productId)} aria-label={`Remove ${i.name}`} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>

        <div className="card p-4 space-y-3">
          <h2 className="font-semibold">Shipping address</h2>
          <div>
            <label htmlFor="ship-name" className="block text-sm font-medium mb-1">Full name</label>
            <input id="ship-name" className="input" value={address.fullName} onChange={setField('fullName')} autoComplete="name" />
          </div>
          <div>
            <label htmlFor="ship-line1" className="block text-sm font-medium mb-1">Address</label>
            <input id="ship-line1" className="input" value={address.line1} onChange={setField('line1')} autoComplete="address-line1" />
          </div>
          <div>
            <label htmlFor="ship-line2" className="block text-sm font-medium mb-1">Apartment, suite (optional)</label>
            <input id="ship-line2" className="input" value={address.line2} onChange={setField('line2')} autoComplete="address-line2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ship-city" className="block text-sm font-medium mb-1">City</label>
              <input id="ship-city" className="input" value={address.city} onChange={setField('city')} autoComplete="address-level2" />
            </div>
            <div>
              <label htmlFor="ship-state" className="block text-sm font-medium mb-1">State (optional)</label>
              <input id="ship-state" className="input" value={address.state} onChange={setField('state')} autoComplete="address-level1" />
            </div>
            <div>
              <label htmlFor="ship-postal" className="block text-sm font-medium mb-1">Postal code</label>
              <input id="ship-postal" className="input" value={address.postalCode} onChange={setField('postalCode')} autoComplete="postal-code" />
            </div>
            <div>
              <label htmlFor="ship-country" className="block text-sm font-medium mb-1">Country</label>
              <input id="ship-country" className="input" value={address.country} onChange={setField('country')} autoComplete="country-name" />
            </div>
          </div>
        </div>
      </div>

      <div className="md:col-span-2">
        <div className="card p-4 space-y-3 sticky top-4">
          <h2 className="font-semibold">Order summary</h2>
          <div className="flex justify-between text-sm"><span className="text-gray-500">Subtotal</span><span>${total.toFixed(2)}</span></div>
          {maxPoints > 0 && (
            <label className="flex items-start gap-2 text-sm bg-amber-50 rounded-lg p-2 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
              <span><Gift size={14} className="inline mr-1" />Use {maxPoints} points to save ${(maxPoints * rules.pointValueUsd).toFixed(2)}</span>
            </label>
          )}
          {discount > 0 && (
            <div className="flex justify-between text-sm text-green-700"><span>Points discount</span><span>-${discount.toFixed(2)}</span></div>
          )}
          <div className="flex justify-between font-bold border-t pt-3"><span>Total</span><span>${totalDue.toFixed(2)}</span></div>
          <p className="text-xs text-gray-400">Final prices are confirmed by the store when you pay.</p>
          {stripeMode ? (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">Card payments are switched on for this server, but the card form is not part of this build yet.</p>
          ) : (
            <p className="text-xs text-blue-700 bg-blue-50 rounded-lg p-2 flex items-start gap-1.5"><ShieldCheck size={14} className="flex-shrink-0 mt-0.5" /> Test mode: no real card is charged.</p>
          )}
          <button onClick={pay} disabled={paying || stripeMode} className="btn-primary w-full">{paying ? 'Processing…' : `Pay $${totalDue.toFixed(2)}`}</button>
        </div>
      </div>
    </div>
  );
}
