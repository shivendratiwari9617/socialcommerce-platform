import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Loader2, Tag } from 'lucide-react';
import { businessApi } from '../../api';
import { growthApi } from '../../api/growth';
import { PriceTag, isDealActive } from '../../components/commerce/PriceTag';

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

const DURATIONS = [{ label: '1 hour', hours: 1 }, { label: '6 hours', hours: 6 }, { label: '1 day', hours: 24 }, { label: '3 days', hours: 72 }, { label: '7 days', hours: 168 }];

function DealRow({ product, onChanged }: Readonly<{ product: any; onChanged: () => void }>) {
  const [price, setPrice] = useState('');
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const active = isDealActive(product);

  const start = async () => {
    setBusy(true);
    try {
      await growthApi.setDeal(product.id, Number(price), new Date(Date.now() + hours * 3_600_000).toISOString());
      toast.success('Deal started');
      setPrice('');
      onChanged();
    } catch (err: any) { toast.error(errorText(err, 'Could not start the deal')); } finally { setBusy(false); }
  };
  const stop = async () => {
    setBusy(true);
    try { await growthApi.clearDeal(product.id); toast.success('Deal ended'); onChanged(); }
    catch (err: any) { toast.error(errorText(err, 'Could not end the deal')); } finally { setBusy(false); }
  };

  return (
    <div className="border rounded-xl p-3 flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-[10rem]">
        <p className="text-sm font-medium truncate">{product.name}</p>
        <PriceTag product={product} />
      </div>
      {active ? (
        <button onClick={stop} disabled={busy} className="btn-secondary text-xs py-1">End deal</button>
      ) : (
        <div className="flex items-center gap-2">
          <input aria-label={`Deal price for ${product.name}`} className="input w-24 py-1" type="number" min="0.5" step="0.01" placeholder="Deal $" value={price} onChange={(e) => setPrice(e.target.value)} />
          <select aria-label="Deal length" className="input w-auto py-1" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {DURATIONS.map((d) => <option key={d.hours} value={d.hours}>{d.label}</option>)}
          </select>
          <button onClick={start} disabled={busy || !price} className="btn-primary text-xs py-1">Start deal</button>
        </div>
      )}
    </div>
  );
}

export default function SellerGrowthPanel({ bizId }: Readonly<{ bizId: string }>) {
  const qc = useQueryClient();
  const [rate, setRate] = useState<string | null>(null);

  const programme = useQuery({ queryKey: ['growth', 'programme'], queryFn: () => growthApi.programme(), select: (r) => r.data.data });
  const products = useQuery({
    queryKey: ['seller', 'growth-products', bizId],
    queryFn: () => businessApi.getProductsForOwner(bizId, { limit: 100 }),
    select: (r) => ((r.data.data || []) as any[]).filter((p) => p.status === 'active'),
  });
  const shown = rate ?? String(programme.data?.ratePercent ?? 0);

  const saveRate = async () => {
    try {
      await growthApi.setProgramme(Number(shown));
      toast.success(Number(shown) > 0 ? `Creators now earn ${shown}% on sales they drive` : 'Affiliate programme turned off');
      setRate(null);
      qc.invalidateQueries({ queryKey: ['growth'] });
    } catch (err: any) { toast.error(errorText(err, 'Could not save the rate')); }
  };

  return (
    <div className="space-y-6">
      <div className="card p-5 space-y-2">
        <h2 className="font-semibold">Affiliate programme</h2>
        <p className="text-sm text-gray-500">Pay creators a percentage of each sale they drive. It comes out of your share of the order. Set 0 to turn it off.</p>
        <div className="flex items-center gap-2">
          <input aria-label="Commission percent" className="input w-24" type="number" min="0" max={programme.data?.maxRatePercent ?? 30} step="0.5" value={shown} onChange={(e) => setRate(e.target.value)} />
          <span className="text-sm text-gray-500">% (up to {programme.data?.maxRatePercent ?? 30})</span>
          <button onClick={saveRate} disabled={rate === null} className="btn-primary text-sm">Save</button>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><Tag size={16} /> Flash deals</h2>
        <p className="text-sm text-gray-500">Set a lower price for a limited time. It ends by itself.</p>
        {products.isLoading && <Loader2 className="animate-spin text-brand-500" />}
        {!products.isLoading && (products.data || []).length === 0 && <p className="text-sm text-gray-400">No active products yet.</p>}
        {(products.data || []).map((p) => (
          <DealRow key={p.id} product={p} onChanged={() => { qc.invalidateQueries({ queryKey: ['seller', 'growth-products', bizId] }); qc.invalidateQueries({ queryKey: ['growth', 'deals'] }); }} />
        ))}
      </div>
    </div>
  );
}
