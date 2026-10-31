import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Megaphone, Wallet, Plus, Loader2, X, BarChart2 } from 'lucide-react';
import { adsApi } from '../../api/ads';
import { feedApi } from '../../api';
import { useAuthStore } from '../../store/auth.store';

const CTAS = ['Learn more', 'Shop now', 'Sign up', 'Book now', 'Follow', 'View'];
const STATUS_STYLE: Record<string, string> = {
  pending_review: 'bg-yellow-50 text-yellow-700', active: 'bg-green-50 text-green-700', paused: 'bg-gray-100 text-gray-600',
  rejected: 'bg-red-50 text-red-700', out_of_funds: 'bg-amber-50 text-amber-700', completed: 'bg-blue-50 text-blue-700',
  ended: 'bg-blue-50 text-blue-700',
};

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};
const money = (n: number) => `$${Number(n) >= 1 || Number(n) === 0 ? Number(n).toFixed(2) : Number(n).toFixed(4).replace(/(\.\d{2}\d*?)0+$/, '$1')}`;

function CampaignForm({ onClose, onCreated }: Readonly<{ onClose: () => void; onCreated: () => void }>) {
  const user = useAuthStore((s) => s.user);
  const imageRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    name: '', postId: '', headline: '', body: '', ctaLabel: 'Learn more', destinationUrl: '',
    pricingModel: 'cpc', bidUsd: '0.50', totalBudgetUsd: '20', dailyBudgetUsd: '', endsAt: '',
    locations: '', ageMin: '', ageMax: '', personal: false, creator: false, business: false,
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  const { data: myPosts } = useQuery({
    queryKey: ['ads', 'my-posts', user?.id],
    queryFn: () => feedApi.userFeed(user!.id, { page: 1, limit: 20 }),
    select: (r) => ((r.data.data || []) as any[]).filter((p) => p.visibility === 'public'),
    enabled: !!user?.id,
  });

  const pickPost = (postId: string) => {
    const post = (myPosts || []).find((p: any) => p.id === postId);
    setF((s) => ({
      ...s, postId,
      ...(post ? { headline: (post.caption || 'Check out my post').slice(0, 80), body: '', destinationUrl: `/posts/${post.id}`, name: s.name || 'Promoted post' } : {}),
    }));
  };

  const submit = async () => {
    setSaving(true);
    try {
      const targeting: any = {};
      const locations = f.locations.split(',').map((s) => s.trim()).filter(Boolean);
      if (locations.length) targeting.locations = locations;
      if (f.ageMin) targeting.ageMin = Number(f.ageMin);
      if (f.ageMax) targeting.ageMax = Number(f.ageMax);
      const profileTypes = (['personal', 'creator', 'business'] as const).filter((t) => f[t]);
      if (profileTypes.length) targeting.profileTypes = profileTypes;

      const body: any = {
        name: f.name, pricingModel: f.pricingModel, bidUsd: Number(f.bidUsd), totalBudgetUsd: Number(f.totalBudgetUsd),
        headline: f.headline, ctaLabel: f.ctaLabel, destinationUrl: f.destinationUrl, targeting,
      };
      if (f.body) body.body = f.body;
      if (f.postId) body.postId = f.postId;
      if (f.dailyBudgetUsd) body.dailyBudgetUsd = Number(f.dailyBudgetUsd);
      if (f.endsAt) body.endsAt = new Date(f.endsAt).toISOString();

      const { data } = await adsApi.createCampaign(body);
      const file = imageRef.current?.files?.[0];
      if (file) await adsApi.uploadImage(data.data.id, file);
      toast.success('Submitted for review');
      onCreated();
      onClose();
    } catch (err: any) {
      toast.error(errorText(err, 'Could not create the campaign'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/50 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg p-6 space-y-3 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">New campaign</h2>
          <button onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>

        <div>
          <label htmlFor="ad-post" className="block text-sm font-medium mb-1">Promote one of your posts (optional)</label>
          <select id="ad-post" className="input" value={f.postId} onChange={(e) => pickPost(e.target.value)}>
            <option value="">Custom ad</option>
            {(myPosts || []).map((p: any) => <option key={p.id} value={p.id}>{(p.caption || '(no caption)').slice(0, 50)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ad-name" className="block text-sm font-medium mb-1">Campaign name</label>
          <input id="ad-name" className="input" value={f.name} onChange={set('name')} maxLength={100} />
        </div>
        <div>
          <label htmlFor="ad-headline" className="block text-sm font-medium mb-1">Headline</label>
          <input id="ad-headline" className="input" value={f.headline} onChange={set('headline')} maxLength={80} />
        </div>
        <div>
          <label htmlFor="ad-body" className="block text-sm font-medium mb-1">Text (optional)</label>
          <textarea id="ad-body" className="input resize-none" rows={2} value={f.body} onChange={set('body')} maxLength={300} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="ad-cta" className="block text-sm font-medium mb-1">Button</label>
            <select id="ad-cta" className="input" value={f.ctaLabel} onChange={set('ctaLabel')}>{CTAS.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <div>
            <label htmlFor="ad-dest" className="block text-sm font-medium mb-1">Destination</label>
            <input id="ad-dest" className="input" placeholder="/storefront/… or https://…" value={f.destinationUrl} onChange={set('destinationUrl')} maxLength={500} />
          </div>
        </div>
        <div>
          <label htmlFor="ad-image" className="block text-sm font-medium mb-1">Image (optional)</label>
          <input id="ad-image" ref={imageRef} type="file" accept="image/*" className="text-sm" />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="ad-model" className="block text-sm font-medium mb-1">Pay per</label>
            <select id="ad-model" className="input" value={f.pricingModel} onChange={set('pricingModel')}>
              <option value="cpc">Click</option>
              <option value="cpm">1000 views</option>
            </select>
          </div>
          <div>
            <label htmlFor="ad-bid" className="block text-sm font-medium mb-1">Bid (USD)</label>
            <input id="ad-bid" type="number" step="0.01" min="0.01" className="input" value={f.bidUsd} onChange={set('bidUsd')} />
          </div>
          <div>
            <label htmlFor="ad-total" className="block text-sm font-medium mb-1">Total budget</label>
            <input id="ad-total" type="number" step="1" min="5" className="input" value={f.totalBudgetUsd} onChange={set('totalBudgetUsd')} />
          </div>
          <div>
            <label htmlFor="ad-daily" className="block text-sm font-medium mb-1">Daily budget</label>
            <input id="ad-daily" type="number" step="1" min="1" className="input" placeholder="No limit" value={f.dailyBudgetUsd} onChange={set('dailyBudgetUsd')} />
          </div>
          <div className="col-span-2">
            <label htmlFor="ad-end" className="block text-sm font-medium mb-1">End date (optional)</label>
            <input id="ad-end" type="datetime-local" className="input" value={f.endsAt} onChange={set('endsAt')} />
          </div>
        </div>

        <fieldset className="border rounded-lg p-3 space-y-2">
          <legend className="text-sm font-medium px-1">Audience</legend>
          <div>
            <label htmlFor="ad-loc" className="block text-xs text-gray-500 mb-1">Locations (comma separated, matches the profile location)</label>
            <input id="ad-loc" className="input" placeholder="Mumbai, Delhi" value={f.locations} onChange={set('locations')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ad-agemin" className="block text-xs text-gray-500 mb-1">Minimum age</label>
              <input id="ad-agemin" type="number" min="13" max="100" className="input" value={f.ageMin} onChange={set('ageMin')} />
            </div>
            <div>
              <label htmlFor="ad-agemax" className="block text-xs text-gray-500 mb-1">Maximum age</label>
              <input id="ad-agemax" type="number" min="13" max="100" className="input" value={f.ageMax} onChange={set('ageMax')} />
            </div>
          </div>
          <div className="flex gap-4 text-sm">
            {(['personal', 'creator', 'business'] as const).map((t) => (
              <label key={t} className="flex items-center gap-1 capitalize">
                <input type="checkbox" checked={f[t]} onChange={(e) => setF((s) => ({ ...s, [t]: e.target.checked }))} /> {t}
              </label>
            ))}
          </div>
        </fieldset>

        <p className="text-xs text-gray-500">Ads are checked against the advertising policy and reviewed by a moderator before they run.</p>
        <button onClick={submit} disabled={saving} className="btn-primary w-full">{saving ? 'Submitting…' : 'Submit for review'}</button>
      </div>
    </div>
  );
}

export default function AdManagerPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [topUp, setTopUp] = useState('25');
  const [busy, setBusy] = useState(false);

  const { data: wallet } = useQuery({ queryKey: ['ads', 'wallet'], queryFn: () => adsApi.wallet(), select: (r) => r.data.data.balanceUsd as number });
  const { data: campaigns, isLoading } = useQuery({ queryKey: ['ads', 'campaigns'], queryFn: () => adsApi.campaigns(), select: (r) => (r.data.data || []) as any[] });

  const refresh = () => qc.invalidateQueries({ queryKey: ['ads'] });

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); refresh(); } catch (err: any) { toast.error(errorText(err, 'Something went wrong')); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Megaphone size={24} /> Ad manager</h1>
        <button onClick={() => setShowForm(true)} className="btn-primary text-sm inline-flex items-center gap-1"><Plus size={14} /> New campaign</button>
      </div>

      <div className="card p-5 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[10rem]">
          <p className="text-xs text-gray-500 flex items-center gap-1"><Wallet size={12} /> Ad wallet</p>
          <p className="text-2xl font-bold" data-testid="wallet-balance">{money(wallet ?? 0)}</p>
        </div>
        <div>
          <label htmlFor="topup" className="block text-xs text-gray-500 mb-1">Add funds (USD)</label>
          <div className="flex gap-2">
            <input id="topup" type="number" min="5" max="1000" className="input w-28" value={topUp} onChange={(e) => setTopUp(e.target.value)} />
            <button onClick={() => run(() => adsApi.topUp(Number(topUp)), 'Funds added')} disabled={busy} className="btn-secondary">Add</button>
          </div>
        </div>
        <p className="w-full text-xs text-blue-700 bg-blue-50 rounded-lg p-2">Test mode: no real card is charged.</p>
      </div>

      {isLoading && <div className="flex justify-center"><Loader2 className="animate-spin text-brand-500" size={24} /></div>}
      {!isLoading && (campaigns || []).length === 0 && <p className="text-center text-gray-400 text-sm py-6">No campaigns yet. Create one to reach people in their feed.</p>}

      <div className="space-y-3">
        {(campaigns || []).map((c) => (
          <div key={c.id} className="card p-4">
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="font-medium truncate">{c.name}</p>
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[c.effectiveStatus] || 'bg-gray-100'}`}>{c.effectiveStatus.replace('_', ' ')}</span>
            </div>
            <p className="text-sm text-gray-600 truncate">{c.headline}</p>
            {c.status === 'rejected' && c.reviewNote && <p className="text-xs text-red-600 mt-1">Rejected: {c.reviewNote}</p>}
            <p className="text-xs text-gray-500 mt-2">
              {c.impressions} views · {c.clicks} clicks · {c.ctr}% CTR · spent {money(c.spentUsd)} of {money(c.totalBudgetUsd)} · {c.pricingModel.toUpperCase()} {money(c.bidUsd)}
            </p>
            <div className="flex gap-3 mt-3 text-sm">
              <Link to={`/ads/${c.id}`} className="text-brand-600 hover:underline inline-flex items-center gap-1"><BarChart2 size={14} /> Report</Link>
              {c.status === 'active' && <button disabled={busy} onClick={() => run(() => adsApi.setStatus(c.id, 'paused'), 'Paused')} className="text-gray-600 hover:underline">Pause</button>}
              {['paused', 'out_of_funds'].includes(c.status) && c.reviewedAt && (
                <button disabled={busy} onClick={() => run(() => adsApi.setStatus(c.id, 'active'), 'Resumed')} className="text-gray-600 hover:underline">Resume</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showForm && <CampaignForm onClose={() => setShowForm(false)} onCreated={refresh} />}
    </div>
  );
}
