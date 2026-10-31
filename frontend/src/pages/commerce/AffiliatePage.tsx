import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Link2, Loader2, Copy, ShoppingBag } from 'lucide-react';
import { growthApi } from '../../api/growth';
import { affiliateUrl } from '../../lib/affiliate';

const money = (n: number) => `$${Number(n).toFixed(2)}`;
const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

function Stat({ label, value }: Readonly<{ label: string; value: string | number }>) {
  return <div className="card p-4"><p className="text-xs text-gray-500 mb-1">{label}</p><p className="text-xl font-bold">{value}</p></div>;
}

export default function AffiliatePage() {
  const qc = useQueryClient();
  const earnings = useQuery({ queryKey: ['growth', 'earnings'], queryFn: () => growthApi.earnings(), select: (r) => r.data.data });
  const links = useQuery({ queryKey: ['growth', 'links'], queryFn: () => growthApi.links(), select: (r) => (r.data.data || []) as any[] });
  const products = useQuery({ queryKey: ['growth', 'programme-products'], queryFn: () => growthApi.programmeProducts(48), select: (r) => (r.data.data || []) as any[] });

  const copy = async (businessId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(affiliateUrl(businessId, code));
      toast.success('Link copied');
    } catch {
      toast(affiliateUrl(businessId, code));
    }
  };

  const getLink = async (p: any) => {
    try {
      const r = await growthApi.createLink(p.id);
      qc.invalidateQueries({ queryKey: ['growth', 'links'] });
      await copy(p.businessId, r.data.data.code);
    } catch (err: any) {
      toast.error(errorText(err, 'Could not create the link'));
    }
  };

  if (earnings.isLoading || links.isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  const e = earnings.data;

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Link2 size={24} /> Affiliate</h1>
        <p className="text-sm text-gray-500">Share a seller&apos;s product and earn a commission on every order it brings. You can also tag these products in your posts.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Clicks" value={e?.clicks ?? 0} />
        <Stat label="Sales" value={e?.sales ?? 0} />
        <Stat label="Pending" value={money(e?.pendingUsd ?? 0)} />
        <Stat label="Earned" value={money(e?.earnedUsd ?? 0)} />
      </div>
      <p className="text-xs text-gray-400 -mt-3">Commission is pending until the buyer receives the order. Payouts to a bank account are not part of this build yet.</p>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Your links</h2>
        {(links.data || []).length === 0 ? (
          <p className="text-sm text-gray-400">No links yet. Pick a product below.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-gray-500 border-b"><th className="py-2 pr-3">Product</th><th className="pr-3">Rate</th><th className="pr-3">Clicks</th><th className="pr-3">Sales</th><th className="pr-3">Earned</th><th /></tr></thead>
              <tbody>
                {(links.data || []).map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="py-2 pr-3"><span className="font-medium">{l.productName}</span><span className="block text-xs text-gray-400">{l.businessName}</span></td>
                    <td className="pr-3">{Number(l.ratePercent) > 0 ? `${l.ratePercent}%` : 'ended'}</td>
                    <td className="pr-3">{l.clicks}</td><td className="pr-3">{l.orders}</td>
                    <td className="pr-3">{money(l.earnedUsd)}{l.pendingUsd > 0 && <span className="text-xs text-gray-400"> (+{money(l.pendingUsd)})</span>}</td>
                    <td><button aria-label={`Copy link for ${l.productName}`} onClick={() => copy(l.businessId, l.code)} className="p-1.5 hover:bg-gray-100 rounded"><Copy size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Products you can promote</h2>
        {products.isLoading && <Loader2 className="animate-spin text-brand-500" />}
        {!products.isLoading && (products.data || []).length === 0 && <p className="text-sm text-gray-400">No seller has an affiliate programme yet.</p>}
        <div className="grid sm:grid-cols-2 gap-3">
          {(products.data || []).map((p) => (
            <div key={p.id} className="border rounded-xl p-3 flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-gray-100 overflow-hidden flex-shrink-0 flex items-center justify-center">
                {p.images?.[0] ? <img src={p.images[0]} alt="" className="w-full h-full object-cover" /> : <ShoppingBag size={16} className="text-gray-300" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{p.name}</p>
                <p className="text-xs text-gray-500 truncate">{p.businessName} · {money(p.price)}</p>
                <p className="text-xs text-green-600">{p.ratePercent}% commission</p>
              </div>
              <button onClick={() => getLink(p)} className="btn-secondary text-xs py-1">Get link</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
