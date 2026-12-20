import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Shield, Loader2, Search } from 'lucide-react';
import { adminApi, supportApi } from '../../api/platform';
import { useAuthStore } from '../../store/auth.store';
import { useDebounce } from '../../hooks/useDebounce';
import { TicketThread } from '../SupportPage';

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

function UsersTab() {
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [suspending, setSuspending] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const search = useDebounce(q.trim(), 400);
  const users = useQuery({
    queryKey: ['admin', 'users', search, status],
    queryFn: () => adminApi.users({ q: search || undefined, status: status || undefined }),
    select: (r) => r.data,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'users'] });

  const suspend = async (u: any) => {
    try {
      await adminApi.suspend(u.id, reason.trim());
      toast.success('Suspended');
      setSuspending(null);
      setReason('');
      refresh();
    } catch (err: any) { toast.error(errorText(err, 'Could not suspend')); }
  };
  const reactivate = async (u: any) => {
    try { await adminApi.reactivate(u.id); toast.success('Reactivated'); refresh(); } catch (err: any) { toast.error(errorText(err, 'Could not reactivate')); }
  };
  const setRole = async (u: any, role: string) => {
    try { await adminApi.setRole(u.id, role); toast.success('Role updated'); refresh(); } catch (err: any) { toast.error(errorText(err, 'Could not change the role')); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[12rem]">
          <Search size={16} className="absolute left-3 top-3 text-gray-400" />
          <input className="input pl-9" placeholder="Search username, email or name" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="deactivated">Closed</option>
        </select>
      </div>
      {users.isLoading && <Loader2 className="animate-spin text-brand-500" />}
      <div className="card divide-y">
        {(users.data?.data || []).map((u: any) => (
          <div key={u.id} className="p-3 flex flex-wrap items-center gap-3 text-sm">
            <div className="flex-1 min-w-[10rem]">
              <p className="font-medium">@{u.username} <span className="text-xs text-gray-400">{u.displayName}</span></p>
              <p className="text-xs text-gray-500">{u.email}</p>
            </div>
            <span className={`text-xs px-2 py-0.5 rounded-full ${u.status === 'suspended' ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-600'}`}>{u.status}</span>
            <select aria-label={`Role for ${u.username}`} className="input w-auto py-1 text-xs" value={u.role === 'business' ? 'user' : u.role} disabled={u.id === me?.id} onChange={(e) => setRole(u, e.target.value)}>
              <option value="user">user</option><option value="moderator">moderator</option><option value="admin">admin</option>
            </select>
            {u.status === 'suspended'
              ? <button className="btn-secondary text-xs py-1" onClick={() => reactivate(u)}>Reactivate</button>
              : <button className="btn-secondary text-xs py-1 text-red-600" disabled={u.id === me?.id || u.role === 'admin'} onClick={() => { setSuspending(u.id); setReason(''); }}>Suspend</button>}
            {suspending === u.id && (
              <div className="w-full flex flex-wrap gap-2 items-center">
                <input className="input flex-1 min-w-[12rem] py-1" aria-label={`Reason for suspending ${u.username}`} placeholder="Reason (kept in the audit log)" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="btn-primary text-xs py-1 bg-red-600 hover:bg-red-700" disabled={reason.trim().length < 5} onClick={() => suspend(u)}>Confirm suspension</button>
                <button className="btn-secondary text-xs py-1" onClick={() => setSuspending(null)}>Cancel</button>
              </div>
            )}
          </div>
        ))}
        {!users.isLoading && (users.data?.data || []).length === 0 && <p className="p-4 text-sm text-gray-400">No accounts match.</p>}
      </div>
      {users.data?.meta && <p className="text-xs text-gray-400">{users.data.meta.total} accounts</p>}
    </div>
  );
}

function FlagsTab() {
  const qc = useQueryClient();
  const flags = useQuery({ queryKey: ['admin', 'flags'], queryFn: () => adminApi.flags(), select: (r) => (r.data.data || []) as any[] });
  const toggle = async (f: any) => {
    try { await adminApi.setFlag(f.key, !f.enabled); qc.invalidateQueries({ queryKey: ['admin', 'flags'] }); qc.invalidateQueries({ queryKey: ['flags'] }); toast.success(`${f.key} is now ${f.enabled ? 'off' : 'on'}`); }
    catch (err: any) { toast.error(errorText(err, 'Could not change the switch')); }
  };
  return (
    <div className="card divide-y">
      <p className="p-4 text-sm text-gray-500">Kill switches take effect for everyone within seconds. Turn one off to stop a feature while you fix a problem.</p>
      {(flags.data || []).map((f) => (
        <div key={f.key} className="p-4 flex items-center justify-between gap-3">
          <div><p className="font-medium text-sm">{f.key}</p><p className="text-xs text-gray-500">{f.description}</p></div>
          <button role="switch" aria-checked={f.enabled} aria-label={`Switch ${f.key}`} onClick={() => toggle(f)} className={`relative w-12 h-7 rounded-full transition-colors ${f.enabled ? 'bg-brand-500' : 'bg-gray-300'}`}>
            <span className={`absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-transform ${f.enabled ? 'translate-x-5' : ''}`} />
          </button>
        </div>
      ))}
    </div>
  );
}

function SupportTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('open');
  const [selected, setSelected] = useState<string | null>(null);
  const queue = useQuery({ queryKey: ['support', 'queue', status], queryFn: () => supportApi.queue(status), select: (r) => (r.data.data || []) as any[] });
  const detail = useQuery({ queryKey: ['support', 'staff-ticket', selected], queryFn: () => supportApi.getAny(selected!), select: (r) => r.data.data, enabled: !!selected });
  const refresh = () => qc.invalidateQueries({ queryKey: ['support'] });
  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {['open', 'pending', 'solved'].map((s) => (
          <button key={s} onClick={() => { setStatus(s); setSelected(null); }} aria-pressed={status === s} className={`px-3 py-1 text-sm rounded-lg border capitalize ${status === s ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600'}`}>{s}</button>
        ))}
      </div>
      <div className="grid md:grid-cols-5 gap-4">
        <div className="md:col-span-2 space-y-2">
          {queue.isLoading && <Loader2 className="animate-spin text-brand-500" />}
          {!queue.isLoading && (queue.data || []).length === 0 && <p className="text-sm text-gray-400">Nothing here.</p>}
          {(queue.data || []).map((t) => (
            <button key={t.id} onClick={() => setSelected(t.id)} className={`card p-3 w-full text-left ${selected === t.id ? 'ring-2 ring-brand-500' : ''}`}>
              <p className="text-sm font-medium truncate">{t.subject}</p>
              <p className="text-xs text-gray-500">@{t.user?.username} · {t.priority === 'priority' ? 'Priority' : 'Standard'}{t.overdue && <span className="text-red-600 font-medium"> · Overdue</span>}</p>
            </button>
          ))}
        </div>
        <div className="md:col-span-3">{detail.data && selected && <TicketThread ticket={detail.data} staff onChanged={refresh} />}</div>
      </div>
    </div>
  );
}

function AuditTab() {
  const [action, setAction] = useState('');
  const rows = useQuery({ queryKey: ['admin', 'audit', action], queryFn: () => adminApi.audit({ action: action || undefined, limit: 50 }), select: (r) => (r.data.data || []) as any[] });
  return (
    <div className="space-y-3">
      <select className="input w-auto" aria-label="Action" value={action} onChange={(e) => setAction(e.target.value)}>
        <option value="">All actions</option>
        {['ADMIN_SUSPEND_USER', 'ADMIN_REACTIVATE_USER', 'ADMIN_SET_ROLE', 'ADMIN_SET_FLAG', 'ACCOUNT_DELETED', 'DATA_EXPORT', 'SUPPORT_REPLY'].map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      <div className="card divide-y text-sm">
        {(rows.data || []).map((a) => (
          <div key={a.id} className="p-3">
            <p className="font-medium">{a.action} <span className="text-xs text-gray-400">{a.entityType}</span></p>
            <p className="text-xs text-gray-500">{new Date(a.createdAt).toLocaleString()} · actor {a.actorId?.slice(0, 8) ?? 'system'}{a.metadata ? ` · ${JSON.stringify(a.metadata)}` : ''}</p>
          </div>
        ))}
        {!rows.isLoading && (rows.data || []).length === 0 && <p className="p-4 text-gray-400">No entries.</p>}
      </div>
    </div>
  );
}

const TABS = [['users', 'Users'], ['flags', 'Feature switches'], ['support', 'Support'], ['audit', 'Audit log']] as const;

export default function AdminConsolePage() {
  const me = useAuthStore((s) => s.user);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('users');
  const staff = me?.role === 'admin' || me?.role === 'moderator';
  if (!staff) return <div className="p-8 text-center text-gray-500">This page is for staff.</div>;
  const visible = me?.role === 'admin' ? TABS : TABS.filter(([k]) => k === 'support');

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 space-y-4">
      <h1 className="text-2xl font-bold flex items-center gap-2"><Shield size={24} /> Admin console</h1>
      <div className="flex gap-1 border-b">
        {visible.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === k ? 'border-brand-500 text-brand-700' : 'border-transparent text-gray-500'}`}>{label}</button>
        ))}
      </div>
      {me?.role === 'admin' && tab === 'users' && <UsersTab />}
      {me?.role === 'admin' && tab === 'flags' && <FlagsTab />}
      {(tab === 'support' || me?.role !== 'admin') && <SupportTab />}
      {me?.role === 'admin' && tab === 'audit' && <AuditTab />}
    </div>
  );
}
