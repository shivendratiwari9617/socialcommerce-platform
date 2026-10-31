import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Gift, Loader2, Award, Check, Lock } from 'lucide-react';

import { growthApi } from '../../api/growth';

const REASON: Record<string, string> = { earn: 'Earned on a delivered order', redeem: 'Spent at checkout', restore: 'Returned from a cancelled order' };

export default function RewardsPage() {
  const { data, isLoading } = useQuery({ queryKey: ['growth', 'loyalty'], queryFn: () => growthApi.loyalty(), select: (r) => r.data.data });
  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  if (!data) return <div className="p-8 text-center text-gray-500">Could not load your rewards</div>;

  const worth = (data.points * data.rules.pointValueUsd).toFixed(2);
  const next = data.tier.next;
  const progress = next ? Math.min(100, Math.round((data.lifetimePoints / (data.lifetimePoints + next.pointsNeeded)) * 100)) : 100;

  return (
    <div className="max-w-2xl mx-auto py-6 px-4 space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Gift size={24} /> Rewards</h1>

      <div className="card p-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm text-gray-500">Your points</p>
            <p className="text-4xl font-bold">{data.points}</p>
            <p className="text-sm text-gray-500">worth ${worth} at checkout</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-500">Tier</p>
            <p className="text-xl font-semibold flex items-center gap-1 justify-end"><Award size={18} className="text-amber-500" /> {data.tier.name}</p>
          </div>
        </div>
        <div className="mt-4">
          <div className="bg-gray-100 rounded-full h-2 overflow-hidden"><div className="h-full bg-brand-500 rounded-full" style={{ width: `${progress}%` }} /></div>
          <p className="text-xs text-gray-500 mt-1">{next ? `${next.pointsNeeded} more points to reach ${next.name}` : 'You have reached the top tier'}</p>
        </div>
        <p className="text-xs text-gray-400 mt-3">
          Earn {data.rules.pointsPerDollar} point per $1 on every delivered order. {Math.round(1 / data.rules.pointValueUsd)} points are worth $1, and points can pay for up to {Math.round(data.rules.maxRedeemShare * 100)}% of an order.
        </p>
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Badges</h2>
        <div className="grid grid-cols-2 gap-3">
          {data.badges.map((b: any) => (
            <div key={b.key} className={`rounded-xl border p-3 flex items-start gap-2 ${b.earned ? 'border-green-200 bg-green-50' : 'border-gray-200 opacity-60'}`}>
              {b.earned ? <Check size={16} className="text-green-600 mt-0.5" /> : <Lock size={16} className="text-gray-400 mt-0.5" />}
              <div><p className="text-sm font-medium">{b.label}</p><p className="text-xs text-gray-500">{b.description}</p></div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Recent activity</h2>
        {data.history.length === 0 ? (
          <p className="text-sm text-gray-400">Nothing yet. Place an order to start earning.</p>
        ) : (
          <ul className="divide-y text-sm">
            {data.history.map((h: any) => (
              <li key={h.id} className="py-2 flex items-center justify-between gap-3">
                <span>{REASON[h.reason] ?? h.reason}<span className="block text-xs text-gray-400">{new Date(h.createdAt).toLocaleDateString()}</span></span>
                <span className={`font-semibold ${h.delta >= 0 ? 'text-green-600' : 'text-gray-700'}`}>{h.delta >= 0 ? '+' : ''}{h.delta}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-center text-sm"><Link to="/deals" className="text-brand-600 underline">See flash deals</Link></p>
    </div>
  );
}
