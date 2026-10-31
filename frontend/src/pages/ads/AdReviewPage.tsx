import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Loader2, ShieldCheck } from 'lucide-react';
import { adsApi } from '../../api/ads';

export default function AdReviewPage() {
  const qc = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const { data, isLoading, isError } = useQuery({
    queryKey: ['ads', 'pending'],
    queryFn: () => adsApi.pendingReview(),
    select: (r) => (r.data.data || []) as any[],
    retry: false,
  });

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !notes[id]?.trim()) return toast.error('Write a reason for the advertiser');
    try {
      await adsApi.review(id, decision, notes[id]);
      toast.success(decision === 'approve' ? 'Approved' : 'Rejected');
      qc.invalidateQueries({ queryKey: ['ads', 'pending'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  if (isError) return <div className="p-8 text-center text-gray-500">You do not have access to ad review.</div>;

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-4">
      <h1 className="text-2xl font-bold flex items-center gap-2"><ShieldCheck size={24} /> Ad review</h1>
      {(data || []).length === 0 && <p className="text-center text-gray-400 text-sm py-8">Nothing waiting for review.</p>}
      {(data || []).map((c) => (
        <div key={c.id} className="card p-4 space-y-2">
          <p className="text-xs text-gray-500">{c.advertiser?.displayName} (@{c.advertiser?.username}) · {c.pricingModel.toUpperCase()} ${c.bidUsd} · budget ${c.totalBudgetUsd}</p>
          {c.imageUrl && <img src={c.imageUrl} alt="" className="max-h-48 rounded-lg object-cover" />}
          <p className="font-semibold">{c.headline}</p>
          {c.body && <p className="text-sm text-gray-600">{c.body}</p>}
          <p className="text-xs text-gray-500">Button: {c.ctaLabel} · Destination: <span className="break-all">{c.destinationUrl}</span></p>
          <p className="text-xs text-gray-500">Targeting: {Object.keys(c.targeting || {}).length ? JSON.stringify(c.targeting) : 'everyone'}</p>
          <label htmlFor={`note-${c.id}`} className="sr-only">Reason (required to reject)</label>
          <input id={`note-${c.id}`} className="input" placeholder="Reason (required to reject)" value={notes[c.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))} maxLength={255} />
          <div className="flex gap-2">
            <button onClick={() => decide(c.id, 'approve')} className="btn-primary text-sm">Approve</button>
            <button onClick={() => decide(c.id, 'reject')} className="text-sm px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50">Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}
