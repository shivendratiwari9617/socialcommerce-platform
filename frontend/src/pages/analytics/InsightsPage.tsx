import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, BarChart2, Heart, MessageCircle, Share2, Bookmark, Users, Crown, FileText } from 'lucide-react';
import { analyticsApi } from '../../api';

function Stat({ label, value, icon: Icon }: Readonly<{ label: string; value: string | number; icon: any }>) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs text-gray-500">{label}</p>
        <Icon size={14} className="text-gray-400" />
      </div>
      <p className="text-xl font-bold">{value}</p>
    </div>
  );
}

export default function InsightsPage() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery({
    queryKey: ['insights', days],
    queryFn: () => analyticsApi.insights(days),
    select: (r) => r.data.data,
    retry: false,
  });

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;

  if ((error as any)?.response?.status === 402) {
    return (
      <div className="max-w-md mx-auto py-16 px-4 text-center">
        <Crown size={44} className="mx-auto text-amber-500 mb-3" />
        <h1 className="text-xl font-bold mb-1">Creator insights are a Pro feature</h1>
        <p className="text-gray-500 text-sm mb-4">See reach, engagement, your best posts and follower growth.</p>
        <Link to="/pro" className="btn-primary inline-block">See Pro</Link>
      </div>
    );
  }
  if (!data) return <div className="p-8 text-center text-gray-500">Could not load insights</div>;

  const t = data.totals;
  const maxGain = Math.max(1, ...data.followerGrowth.map((g: any) => g.gained));

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2"><BarChart2 size={24} /> Creator insights</h1>
        <div className="flex gap-1" role="group" aria-label="Time range">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`px-3 py-1 text-sm rounded-lg border ${days === d ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600'}`}>{d}d</button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Posts" value={t.posts} icon={FileText} />
        <Stat label="Likes" value={t.likes} icon={Heart} />
        <Stat label="Comments" value={t.comments} icon={MessageCircle} />
        <Stat label="Shares" value={t.shares} icon={Share2} />
        <Stat label="Saves" value={t.saves} icon={Bookmark} />
        <Stat label="Interactions" value={t.interactions} icon={BarChart2} />
        <Stat label="Followers" value={data.followers} icon={Users} />
        <Stat label="Engagement rate" value={`${data.engagementRate}%`} icon={BarChart2} />
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">New followers per day</h2>
        {data.followerGrowth.length === 0 ? (
          <p className="text-sm text-gray-400">No new followers in this period.</p>
        ) : (
          <div className="space-y-2">
            {data.followerGrowth.map((g: any) => (
              <div key={g.date} className="flex items-center gap-3 text-sm">
                <span className="w-16 text-gray-500">{new Date(g.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-3 overflow-hidden"><div className="h-full bg-brand-500 rounded-full" style={{ width: `${(g.gained / maxGain) * 100}%` }} /></div>
                <span className="w-8 text-right font-medium">+{g.gained}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Top posts</h2>
        {data.topPosts.length === 0 ? (
          <p className="text-sm text-gray-400">No posts in this period.</p>
        ) : (
          <div className="divide-y">
            {data.topPosts.map((p: any) => (
              <Link key={p.id} to={`/posts/${p.id}`} className="flex items-center gap-3 py-2 hover:bg-gray-50 -mx-2 px-2 rounded">
                <p className="flex-1 text-sm truncate">{p.caption || '(no caption)'}</p>
                <span className="text-xs text-gray-500 whitespace-nowrap">{p.likes} likes · {p.comments} comments · {p.shares} shares</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
