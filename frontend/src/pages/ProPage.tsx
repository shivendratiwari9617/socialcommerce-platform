import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { Crown, Check, Loader2, BarChart2, CalendarClock, Plus, Trash2 } from 'lucide-react';
import { subscriptionsApi } from '../api/pro';
import { PROFILE_THEMES, ProBadge } from '../components/profile/ProBadge';

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

type LinkRow = { label: string; url: string };

export default function ProPage() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState('default');
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [saving, setSaving] = useState(false);

  const { data: plans } = useQuery({
    queryKey: ['subscription', 'plans'],
    queryFn: () => subscriptionsApi.plans(),
    select: (r) => r.data.data as { plans: Array<{ id: string; priceUsd: number; periodDays: number; perks: string[] }>; paymentsMode: string },
  });
  const { data: status, isLoading } = useQuery({
    queryKey: ['subscription', 'me'],
    queryFn: () => subscriptionsApi.me(),
    select: (r) => r.data.data,
  });

  useEffect(() => {
    if (!status) return;
    setTheme(status.profileTheme ?? 'default');
    setLinks((status.profileLinks ?? []).map((l: LinkRow) => ({ label: l.label, url: l.url })));
  }, [status]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['subscription'] });
    qc.invalidateQueries({ queryKey: ['user'] });
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      refresh();
    } catch (err: any) {
      toast.error(errorText(err, 'Something went wrong'));
    } finally {
      setBusy(false);
    }
  };

  const saveCustomisation = async () => {
    setSaving(true);
    try {
      const cleaned = links.filter((l) => l.label.trim() || l.url.trim());
      await subscriptionsApi.updateProfile({ profileTheme: theme, profileLinks: cleaned });
      toast.success('Profile updated');
      refresh();
    } catch (err: any) {
      toast.error(errorText(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !plans) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;

  const plan = plans.plans[0];
  const sub = status?.subscription;
  const isProNow = !!status?.isPro;
  const cancelling = isProNow && sub?.cancelAtPeriodEnd;

  let action: JSX.Element;
  if (isProNow && !cancelling) {
    action = (
      <button onClick={() => window.confirm('Stop auto-renewal? You keep Pro until the end of the period.') && run(() => subscriptionsApi.cancel(), 'Auto-renewal turned off')} disabled={busy} className="btn-secondary w-full">
        Cancel subscription
      </button>
    );
  } else if (cancelling) {
    action = <button onClick={() => run(() => subscriptionsApi.subscribe(), 'Subscription resumed')} disabled={busy} className="btn-primary w-full">Resume subscription</button>;
  } else {
    action = (
      <button onClick={() => run(() => subscriptionsApi.subscribe(), 'Welcome to Pro!')} disabled={busy || plans.paymentsMode === 'stripe'} className="btn-primary w-full">
        {busy ? 'Working…' : `Upgrade for $${Number(plan.priceUsd).toFixed(2)} / month`}
      </button>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-6 px-4 space-y-6">
      <div className="card p-6">
        <div className="flex items-center gap-3 mb-1">
          <Crown size={28} className="text-amber-500" />
          <h1 className="text-2xl font-bold">SocialCommerce Pro</h1>
          {isProNow && <ProBadge />}
        </div>
        <p className="text-gray-500 text-sm mb-4">Tools for people who create on the platform.</p>
        <ul className="space-y-2 mb-5">
          {plan.perks.map((perk) => (
            <li key={perk} className="flex items-start gap-2 text-sm"><Check size={16} className="text-green-600 mt-0.5 flex-shrink-0" /> {perk}</li>
          ))}
        </ul>
        {isProNow && sub && (
          <p className="text-sm text-gray-600 mb-3">
            {cancelling ? 'Your Pro access ends on ' : 'Renews on '}<strong>{format(new Date(sub.currentPeriodEnd), 'd MMM yyyy')}</strong>.
          </p>
        )}
        {action}
        {plans.paymentsMode === 'stripe'
          ? <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2 mt-3">Card billing for Pro is not available yet.</p>
          : <p className="text-xs text-blue-700 bg-blue-50 rounded-lg p-2 mt-3">Test mode: no real card is charged.</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/insights" className="card p-4 hover:shadow-md transition-shadow flex items-center gap-3">
          <BarChart2 className="text-brand-500" /> <div><p className="font-medium text-sm">Creator insights</p><p className="text-xs text-gray-500">Reach, engagement, growth</p></div>
        </Link>
        <Link to="/scheduled" className="card p-4 hover:shadow-md transition-shadow flex items-center gap-3">
          <CalendarClock className="text-brand-500" /> <div><p className="font-medium text-sm">Drafts and scheduling</p><p className="text-xs text-gray-500">Plan posts ahead</p></div>
        </Link>
      </div>

      <div className="card p-6 space-y-4">
        <h2 className="font-semibold">Profile customisation {!isProNow && <span className="text-xs font-normal text-gray-400">(Pro)</span>}</h2>
        <fieldset>
          <legend className="text-sm font-medium mb-2">Theme</legend>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(PROFILE_THEMES).map(([key, t]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTheme(key)}
                aria-pressed={theme === key}
                className={`rounded-lg border p-1 text-xs ${theme === key ? 'border-brand-500 ring-2 ring-brand-200' : 'border-gray-200'}`}
              >
                <div className={`h-8 rounded ${t.cover}`} />
                <span className="block mt-1">{t.label}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <p className="text-sm font-medium mb-2">Links in your bio (up to 8)</p>
          <div className="space-y-2">
            {links.map((l, i) => (
              <div key={`link-${i}`} className="flex gap-2">
                <input aria-label={`Link ${i + 1} label`} className="input w-1/3" placeholder="Label" maxLength={40} value={l.label} onChange={(e) => setLinks((rows) => rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} />
                <input aria-label={`Link ${i + 1} address`} className="input flex-1" placeholder="https://…" maxLength={300} value={l.url} onChange={(e) => setLinks((rows) => rows.map((r, j) => (j === i ? { ...r, url: e.target.value } : r)))} />
                <button type="button" aria-label={`Remove link ${i + 1}`} onClick={() => setLinks((rows) => rows.filter((_, j) => j !== i))} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
          {links.length < 8 && (
            <button type="button" onClick={() => setLinks((rows) => [...rows, { label: '', url: '' }])} className="text-sm text-brand-600 hover:underline mt-2 inline-flex items-center gap-1"><Plus size={14} /> Add link</button>
          )}
        </div>

        {!isProNow && <p className="text-xs text-gray-500">Themes and links need Pro. You can always switch back to the default theme and remove links.</p>}
        <button onClick={saveCustomisation} disabled={saving} className="btn-primary">{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}
