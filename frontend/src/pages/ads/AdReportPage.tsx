import { Link, useParams } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, ArrowLeft } from 'lucide-react';
import { adsApi } from '../../api/ads';

const money = (n: number) => `$${Number(n) >= 1 || Number(n) === 0 ? Number(n).toFixed(2) : Number(n).toFixed(4).replace(/(\.\d{2}\d*?)0+$/, '$1')}`;

export default function AdReportPage() {
  const { id } = useParams<{ id: string }>();
  const [days, setDays] = useState(30);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['ads', 'report', id, days],
    queryFn: () => adsApi.report(id!, days),
    select: (r) => r.data.data,
    enabled: !!id,
    retry: false,
  });

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  if (isError || !data) return <div className="p-8 text-center text-gray-500">Campaign not found</div>;

  const t = data.totals;
  const maxViews = Math.max(1, ...data.daily.map((d: any) => d.impressions));

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-5">
      <Link to="/ads" className="text-sm text-gray-500 hover:text-gray-700 inline-flex items-center gap-1"><ArrowLeft size={14} /> Ad manager</Link>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{data.campaign.name}</h1>
          <p className="text-sm text-gray-500">{data.campaign.headline}</p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Time range">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`px-3 py-1 text-sm rounded-lg border ${days === d ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600'}`}>{d}d</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {[
          ['Views', t.impressions], ['Clicks', t.clicks], ['CTR', `${t.ctr}%`],
          ['Spent', money(t.spendUsd)], ['Average cost per click', money(t.avgCpcUsd)], ['Budget left', money(t.remainingBudgetUsd)],
        ].map(([label, value]) => (
          <div key={String(label)} className="card p-4"><p className="text-xs text-gray-500">{label}</p><p className="text-xl font-bold">{value}</p></div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Per day</h2>
        {data.daily.length === 0 ? <p className="text-sm text-gray-400">No activity in this period.</p> : (
          <div className="space-y-2">
            {data.daily.map((d: any) => (
              <div key={d.date} className="flex items-center gap-3 text-sm">
                <span className="w-16 text-gray-500">{new Date(d.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-3 overflow-hidden"><div className="h-full bg-brand-500 rounded-full" style={{ width: `${(d.impressions / maxViews) * 100}%` }} /></div>
                <span className="w-44 text-right text-gray-600">{d.impressions} views · {d.clicks} clicks · {money(d.spend)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
