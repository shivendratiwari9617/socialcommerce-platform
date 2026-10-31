import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { analyticsApi, businessApi } from '../../api';
import { BarChart2, TrendingUp, ShoppingBag, Eye, Loader2, Percent, Heart } from 'lucide-react';

function Metric({ label, value, icon: Icon, color }: any) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm text-gray-500">{label}</p>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${color}`}>
          <Icon size={16} className="text-white" />
        </div>
      </div>
      <p className="text-2xl font-bold">{value ?? '—'}</p>
    </div>
  );
}

export default function AnalyticsDashboardPage() {
  const { data: bizData, isLoading: bizLoading } = useQuery({
    queryKey: ['business', 'mine'],
    queryFn: () => businessApi.getMyProfile(),
    select: r => r.data.data,
    retry: false,
  });

  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['analytics', 'dashboard', bizData?.id],
    queryFn: () => analyticsApi.businessDashboard(bizData!.id),
    select: r => r.data.data,
    enabled: !!bizData?.id,
  });

  if (bizLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={32} /></div>;

  if (!bizData) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4 text-center">
        <BarChart2 size={48} className="mx-auto text-gray-300 mb-4" />
        <h2 className="text-xl font-semibold mb-2">Analytics for stores</h2>
        <p className="text-gray-500 mb-4">Open a store to see orders, revenue, fees and engagement.</p>
        <Link to="/business/setup" className="btn-primary inline-block">Open your store</Link>
      </div>
    );
  }

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={32} /></div>;

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart2 size={24} /> Analytics Dashboard</h1>
        <p className="text-gray-500 text-sm mt-1">Last 30 days · {bizData?.businessName}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Metric label="Total Orders" value={dashboard?.orders?.total} icon={ShoppingBag} color="bg-brand-500" />
        <Metric label="Revenue (USD)" value={dashboard?.orders?.revenue ? `$${parseFloat(dashboard.orders.revenue).toFixed(2)}` : '$0'} icon={TrendingUp} color="bg-green-500" />
        <Metric label="Profile Views" value={dashboard?.views?.BusinessProfile || 0} icon={Eye} color="bg-blue-500" />
        <Metric label="Post Engagements" value={dashboard?.engagement?.total_likes || 0} icon={BarChart2} color="bg-purple-500" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Metric label="Platform Fees" value={`$${(dashboard?.orders?.platformFees ?? 0).toFixed(2)}`} icon={Percent} color="bg-orange-500" />
        <Metric label="Affiliate Commissions" value={`$${(dashboard?.orders?.affiliateCommissions ?? 0).toFixed(2)}`} icon={Percent} color="bg-amber-500" />
        <Metric label="Net Revenue" value={`$${(dashboard?.orders?.netRevenue ?? 0).toFixed(2)}`} icon={TrendingUp} color="bg-emerald-500" />
        <Metric label="Tips (net)" value={`$${(dashboard?.tips?.net ?? 0).toFixed(2)}`} icon={Heart} color="bg-pink-400" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Metric label="Tips Received" value={dashboard?.tips?.count ?? 0} icon={Heart} color="bg-pink-500" />
      </div>

      {/* Daily revenue chart (simplified) */}
      {dashboard?.orders?.daily?.length > 0 && (
        <div className="card p-6">
          <h3 className="font-semibold mb-4">Daily Revenue</h3>
          <div className="space-y-2">
            {dashboard.orders.daily.map((d: any) => (
              <div key={d.date} className="flex items-center gap-3 text-sm">
                <span className="w-24 text-gray-500">{new Date(d.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                  <div
                    className="h-full bg-brand-500 rounded-full"
                    style={{ width: `${Math.min(100, (parseFloat(d.daily_revenue) / 500) * 100)}%` }}
                  />
                </div>
                <span className="w-20 text-right font-medium">${parseFloat(d.daily_revenue).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Coming soon placeholders */}
      <div className="card p-6 opacity-60">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold">Advanced Analytics</h3>
          <span className="coming-soon-badge">Phase 3 — Pro Tier</span>
        </div>
        <p className="text-sm text-gray-500">Cohort analysis, retention, competitor benchmarks, and AI-powered recommendations.</p>
      </div>
    </div>
  );
}
