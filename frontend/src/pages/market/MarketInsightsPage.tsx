import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { TrendingUp, Loader2, Download, ShieldCheck, KeyRound, Mail, Trash2, Send, Copy } from 'lucide-react';
import { marketApi } from '../../api/marketInsights';
import { useDebounce } from '../../hooks/useDebounce';

const DAY_OPTIONS = [7, 30, 90, 365];
const money = (n: number) => `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

function Change({ value }: Readonly<{ value: number | null }>) {
  if (value === null || value === undefined) return <span className="text-gray-400">n/a</span>;
  return <span className={value >= 0 ? 'text-green-600' : 'text-red-600'}>{value >= 0 ? '+' : ''}{value}%</span>;
}

function Stat({ label, value }: Readonly<{ label: string; value: string | number }>) {
  return (
    <div className="card p-4">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="text-xl font-bold">{value}</p>
    </div>
  );
}

function SalesReport({ days, groupBy, onDownload }: Readonly<{ days: number; groupBy: 'category' | 'city'; onDownload: () => void }>) {
  const { data, isLoading } = useQuery({
    queryKey: ['market', 'commerce', days, groupBy],
    queryFn: () => marketApi.commerce({ days, groupBy, limit: 50 }),
    select: (r) => r.data.data,
  });
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="animate-spin text-brand-500" /></div>;
  if (!data) return <p className="text-sm text-gray-500">Could not load the report.</p>;

  const maxGmv = Math.max(1, ...data.series.map((s: any) => s.gmvUsd));
  return (
    <div className="space-y-4">
      {data.totals ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Sales" value={money(data.totals.gmvUsd)} />
          <Stat label="Transactions" value={data.totals.transactions} />
          <Stat label="Average order" value={money(data.totals.avgOrderUsd)} />
          <Stat label="Sellers contributing" value={data.totals.sellers} />
        </div>
      ) : (
        <p className="card p-4 text-sm text-gray-500">
          Not enough sellers have opted in yet. Totals appear when at least {data.minGroupSize} sellers contribute.
        </p>
      )}

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Sales by {groupBy}</h2>
        {data.rows.length === 0 ? (
          <p className="text-sm text-gray-400">No {groupBy} has enough contributors in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-2 pr-3 capitalize">{groupBy}</th><th className="pr-3">Sales</th><th className="pr-3">Transactions</th>
                  <th className="pr-3">Avg order</th><th className="pr-3">Sellers</th><th>vs previous</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r: any) => (
                  <tr key={r.key} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium capitalize">{String(r.key).replace(/_/g, ' ')}</td>
                    <td className="pr-3">{money(r.gmvUsd)}</td><td className="pr-3">{r.transactions}</td>
                    <td className="pr-3">{money(r.avgOrderUsd)}</td><td className="pr-3">{r.sellers}</td>
                    <td><Change value={r.changePct} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.suppressed.groups > 0 && (
          <p className="text-xs text-gray-400 mt-3">{data.suppressed.groups} group(s) hidden because they have fewer than {data.minGroupSize} contributors.</p>
        )}
      </div>

      <div className="card p-5">
        <h2 className="font-semibold mb-3">Sales over time</h2>
        {data.series.length === 0 ? (
          <p className="text-sm text-gray-400">No period has enough contributors to show.</p>
        ) : (
          <div className="space-y-2">
            {data.series.map((s: any) => (
              <div key={s.bucket} className="flex items-center gap-3 text-sm">
                <span className="w-20 text-gray-500">{new Date(s.bucket).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <div className="flex-1 bg-gray-100 rounded-full h-3 overflow-hidden"><div className="h-full bg-brand-500 rounded-full" style={{ width: `${(s.gmvUsd / maxGmv) * 100}%` }} /></div>
                <span className="w-24 text-right font-medium">{money(s.gmvUsd)}</span>
              </div>
            ))}
          </div>
        )}
        {data.suppressed.buckets > 0 && <p className="text-xs text-gray-400 mt-3">{data.suppressed.buckets} period(s) hidden for privacy.</p>}
      </div>
      <button onClick={onDownload} className="btn-secondary flex items-center gap-2 text-sm"><Download size={16} /> Download CSV</button>
    </div>
  );
}

function HashtagReport({ days, city, onDownload }: Readonly<{ days: number; city: string; onDownload: () => void }>) {
  const { data, isLoading } = useQuery({
    queryKey: ['market', 'hashtags', days, city],
    queryFn: () => marketApi.hashtags({ days, city: city || undefined, limit: 50 }),
    select: (r) => r.data.data,
  });
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="animate-spin text-brand-500" /></div>;
  if (!data) return <p className="text-sm text-gray-500">Could not load the report.</p>;
  return (
    <div className="space-y-4">
      <div className="card p-5">
        <h2 className="font-semibold mb-3">Trending hashtags{city ? ` in ${city}` : ''}</h2>
        {data.rows.length === 0 ? (
          <p className="text-sm text-gray-400">No hashtag has enough contributors in this period.</p>
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-500 border-b"><th className="py-2">Hashtag</th><th>Posts</th><th>Authors</th><th>vs previous</th></tr></thead>
            <tbody>
              {data.rows.map((r: any) => (
                <tr key={r.tag} className="border-b last:border-0">
                  <td className="py-2 font-medium">#{r.tag}</td><td>{r.posts}</td><td>{r.authors}</td><td><Change value={r.changePct} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data.suppressed.groups > 0 && <p className="text-xs text-gray-400 mt-3">{data.suppressed.groups} hashtag(s) hidden because fewer than {data.minGroupSize} people used them.</p>}
      </div>
      <button onClick={onDownload} className="btn-secondary flex items-center gap-2 text-sm"><Download size={16} /> Download CSV</button>
    </div>
  );
}

function ApiKeys() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const { data: keys = [] } = useQuery({ queryKey: ['market', 'keys'], queryFn: () => marketApi.keys(), select: (r) => r.data.data as any[] });

  const create = async () => {
    try {
      const r = await marketApi.createKey(name.trim());
      setFresh(r.data.data.key);
      setName('');
      qc.invalidateQueries({ queryKey: ['market', 'keys'] });
    } catch (err: any) { toast.error(errorText(err, 'Could not create the key')); }
  };
  const revoke = async (id: string) => {
    try { await marketApi.revokeKey(id); qc.invalidateQueries({ queryKey: ['market', 'keys'] }); toast.success('Key revoked'); }
    catch (err: any) { toast.error(errorText(err, 'Could not revoke the key')); }
  };

  return (
    <div className="card p-5 space-y-3">
      <h2 className="font-semibold flex items-center gap-2"><KeyRound size={18} /> API keys</h2>
      <p className="text-sm text-gray-500">Pull the same reports into your own tools. Send the key in an <code>X-API-Key</code> header to <code>/api/market-insights/v1/commerce</code> or <code>/hashtags</code>.</p>
      {fresh && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm">
          <p className="font-medium mb-1">Copy your key now. It will not be shown again.</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all text-xs">{fresh}</code>
            <button aria-label="Copy key" onClick={() => { navigator.clipboard?.writeText(fresh); toast.success('Copied'); }} className="p-1.5 hover:bg-green-100 rounded"><Copy size={14} /></button>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <input className="input flex-1" placeholder="Key name (for example Dashboard)" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary" disabled={name.trim().length < 2} onClick={create}>Create key</button>
      </div>
      {keys.length === 0 ? <p className="text-sm text-gray-400">No active keys.</p> : (
        <ul className="divide-y text-sm">
          {keys.map((k: any) => (
            <li key={k.id} className="py-2 flex items-center gap-3">
              <span className="font-medium">{k.name}</span>
              <code className="text-xs text-gray-500">{k.keyPrefix}…</code>
              <span className="text-xs text-gray-400 ml-auto">{k.lastUsedAt ? `Last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : 'Never used'}</span>
              <button aria-label={`Revoke ${k.name}`} onClick={() => revoke(k.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmailedReports() {
  const qc = useQueryClient();
  const [form, setForm] = useState({ report: 'commerce', frequency: 'weekly', groupBy: 'category' });
  const { data: subs = [] } = useQuery({ queryKey: ['market', 'subs'], queryFn: () => marketApi.subscriptions(), select: (r) => r.data.data as any[] });
  const refresh = () => qc.invalidateQueries({ queryKey: ['market', 'subs'] });

  const add = async () => {
    try { await marketApi.subscribe(form as any); refresh(); toast.success('Report scheduled'); }
    catch (err: any) { toast.error(errorText(err, 'Could not schedule the report')); }
  };
  const send = async (id: string) => {
    try { const r = await marketApi.sendNow(id); refresh(); toast.success(`Sent to ${r.data.data.to}`); }
    catch (err: any) { toast.error(errorText(err, 'Could not send the report')); }
  };
  const remove = async (id: string) => {
    try { await marketApi.unsubscribe(id); refresh(); }
    catch (err: any) { toast.error(errorText(err, 'Could not remove the schedule')); }
  };

  return (
    <div className="card p-5 space-y-3">
      <h2 className="font-semibold flex items-center gap-2"><Mail size={18} /> Emailed reports</h2>
      <p className="text-sm text-gray-500">Get a report with a CSV attached by email. Locally, emails appear in the mail inbox at port 8025.</p>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Report" className="input" value={form.report} onChange={(e) => setForm({ ...form, report: e.target.value })}>
          <option value="commerce">Sales</option><option value="hashtags">Hashtags</option>
        </select>
        {form.report === 'commerce' && (
          <select aria-label="Group by" className="input" value={form.groupBy} onChange={(e) => setForm({ ...form, groupBy: e.target.value })}>
            <option value="category">by category</option><option value="city">by city</option>
          </select>
        )}
        <select aria-label="Frequency" className="input" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
          <option value="weekly">Weekly</option><option value="monthly">Monthly</option>
        </select>
        <button className="btn-primary" onClick={add}>Schedule</button>
      </div>
      {subs.length === 0 ? <p className="text-sm text-gray-400">Nothing scheduled.</p> : (
        <ul className="divide-y text-sm">
          {subs.map((s: any) => (
            <li key={s.id} className="py-2 flex items-center gap-3">
              <span className="font-medium capitalize">{s.frequency} {s.report === 'commerce' ? `sales by ${s.groupBy}` : 'hashtags'}</span>
              <span className="text-xs text-gray-400 ml-auto">{s.lastSentAt ? `Last sent ${new Date(s.lastSentAt).toLocaleDateString()}` : 'Not sent yet'}</span>
              <button aria-label="Send now" onClick={() => send(s.id)} className="p-1.5 hover:bg-gray-100 rounded"><Send size={14} /></button>
              <button aria-label="Remove schedule" onClick={() => remove(s.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function MarketInsightsPage() {
  const [tab, setTab] = useState<'sales' | 'hashtags'>('sales');
  const [days, setDays] = useState(30);
  const [groupBy, setGroupBy] = useState<'category' | 'city'>('category');
  const [cityInput, setCityInput] = useState('');
  const city = useDebounce(cityInput.trim(), 400);

  const { data: meta, isLoading } = useQuery({ queryKey: ['market', 'meta'], queryFn: () => marketApi.meta(), select: (r) => r.data.data });

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  if (!meta?.canAccess) {
    return (
      <div className="max-w-md mx-auto py-16 px-4 text-center">
        <TrendingUp size={44} className="mx-auto text-brand-500 mb-3" />
        <h1 className="text-xl font-bold mb-1">Market insights are for business accounts</h1>
        <p className="text-gray-500 text-sm mb-4">See anonymised sales and hashtag trends by category and city.</p>
        <Link to="/business/setup" className="btn-primary inline-block">Set up a business</Link>
      </div>
    );
  }

  const download = async () => {
    try {
      await (tab === 'sales'
        ? marketApi.downloadCsv('commerce', { days, groupBy, limit: 100 })
        : marketApi.downloadCsv('hashtags', { days, city: city || undefined, limit: 100 }));
    } catch (err: any) { toast.error(errorText(err, 'Could not download the report')); }
  };

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2"><TrendingUp size={24} /> Market insights</h1>
        <div className="flex gap-1" role="group" aria-label="Time range">
          {DAY_OPTIONS.map((d) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`px-3 py-1 text-sm rounded-lg border ${days === d ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600'}`}>{d}d</button>
          ))}
        </div>
      </div>

      <p className="text-xs text-gray-500 flex items-start gap-2">
        <ShieldCheck size={16} className="shrink-0 text-green-600" />
        <span>Reports use only activity from members who opted in, combined across at least {meta.minGroupSize} people. Nothing identifies a person or a shop. <Link to="/settings/privacy" className="text-brand-600 underline">Privacy and data sharing</Link></span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="tablist">
          {(['sales', 'hashtags'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-4 py-1.5 text-sm rounded-lg ${tab === t ? 'bg-brand-500 text-white' : 'bg-gray-100 text-gray-700'}`}>{t === 'sales' ? 'Sales' : 'Hashtags'}</button>
          ))}
        </div>
        {tab === 'sales' ? (
          <select aria-label="Group by" className="input w-auto" value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'category' | 'city')}>
            <option value="category">By category</option><option value="city">By city</option>
          </select>
        ) : (
          <input aria-label="City filter" className="input w-auto" placeholder="Filter by city" value={cityInput} maxLength={64} onChange={(e) => setCityInput(e.target.value)} />
        )}
      </div>

      {tab === 'sales' ? <SalesReport days={days} groupBy={groupBy} onDownload={download} /> : <HashtagReport days={days} city={city} onDownload={download} />}

      <ApiKeys />
      <EmailedReports />
    </div>
  );
}
