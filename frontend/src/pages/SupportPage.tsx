import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { LifeBuoy, Loader2, Plus } from 'lucide-react';
import { supportApi } from '../api/platform';

const CATEGORIES = [['account', 'Account'], ['orders', 'Orders'], ['payments', 'Payments'], ['safety', 'Safety'], ['other', 'Something else']];
const STATUS_STYLE: Record<string, string> = { open: 'bg-blue-50 text-blue-700', pending: 'bg-amber-50 text-amber-700', solved: 'bg-green-50 text-green-700' };
const STATUS_LABEL: Record<string, string> = { open: 'Waiting for support', pending: 'Waiting for you', solved: 'Solved' };

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

// One conversation. Staff and members use the same view; `staff` switches the actions underneath.
export function TicketThread({ ticket, staff, onChanged }: Readonly<{ ticket: any; staff?: boolean; onChanged: () => void }>) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (status?: 'pending' | 'solved') => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      if (staff) await supportApi.staffReply(ticket.id, body.trim(), status);
      else await supportApi.reply(ticket.id, body.trim());
      setBody('');
      onChanged();
    } catch (err: any) { toast.error(errorText(err, 'Could not send')); } finally { setBusy(false); }
  };
  const close = async () => {
    try { await supportApi.close(ticket.id); onChanged(); } catch (err: any) { toast.error(errorText(err, 'Could not close')); }
  };

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{ticket.subject}</h2>
          <p className="text-xs text-gray-500">
            {ticket.category}{ticket.user ? ` · @${ticket.user.username}` : ''} · {ticket.priority === 'priority' ? 'Priority' : 'Standard'} support, first reply target {ticket.slaTargetHours} h
            {ticket.overdue && <span className="ml-2 text-red-600 font-medium">Overdue</span>}
          </p>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[ticket.status]}`}>{staff && ticket.status === 'pending' ? 'Waiting for member' : STATUS_LABEL[ticket.status]}</span>
      </div>
      <div className="space-y-2 max-h-80 overflow-y-auto">
        {ticket.messages.map((m: any) => (
          <div key={m.id} className={`rounded-xl p-3 text-sm ${m.isStaff ? 'bg-brand-50 ml-6' : 'bg-gray-100 mr-6'}`}>
            <p className="text-xs text-gray-500 mb-1">{m.isStaff ? 'Support' : 'Member'} · {new Date(m.createdAt).toLocaleString()}</p>
            <p className="whitespace-pre-wrap">{m.body}</p>
          </div>
        ))}
      </div>
      <textarea className="input resize-none" rows={3} maxLength={4000} placeholder="Write a message" aria-label="Message" value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {staff ? (
          <>
            <button className="btn-primary text-sm" disabled={busy || !body.trim()} onClick={() => send('pending')}>Reply</button>
            <button className="btn-secondary text-sm" disabled={busy || !body.trim()} onClick={() => send('solved')}>Reply and solve</button>
          </>
        ) : (
          <>
            <button className="btn-primary text-sm" disabled={busy || !body.trim()} onClick={() => send()}>Send</button>
            {ticket.status !== 'solved' && <button className="btn-secondary text-sm" onClick={close}>Mark as solved</button>}
          </>
        )}
      </div>
    </div>
  );
}

function NewTicket({ onCreated, onCancel }: Readonly<{ onCreated: (id: string) => void; onCancel: () => void }>) {
  const [form, setForm] = useState({ subject: '', category: 'orders', body: '' });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await supportApi.create(form);
      toast.success('Ticket opened');
      onCreated(r.data.data.id);
    } catch (err: any) { toast.error(errorText(err, 'Could not open the ticket')); } finally { setBusy(false); }
  };
  return (
    <div className="card p-4 space-y-3">
      <h2 className="font-semibold">New ticket</h2>
      <input className="input" aria-label="Subject" placeholder="Subject" maxLength={120} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      <select className="input" aria-label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
        {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <textarea className="input resize-none" rows={5} maxLength={4000} aria-label="Describe the problem" placeholder="Describe the problem" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
      <div className="flex gap-2">
        <button className="btn-primary text-sm" disabled={busy || form.subject.trim().length < 5 || form.body.trim().length < 10} onClick={submit}>Send</button>
        <button className="btn-secondary text-sm" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function SupportPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const tickets = useQuery({ queryKey: ['support', 'mine'], queryFn: () => supportApi.mine(), select: (r) => (r.data.data || []) as any[] });
  const detail = useQuery({ queryKey: ['support', 'ticket', selected], queryFn: () => supportApi.get(selected!), select: (r) => r.data.data, enabled: !!selected });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['support'] }); };

  return (
    <div className="max-w-3xl mx-auto py-6 px-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold flex items-center gap-2"><LifeBuoy size={24} /> Support</h1>
        <button className="btn-primary text-sm inline-flex items-center gap-1" onClick={() => { setCreating(true); setSelected(null); }}><Plus size={14} /> New ticket</button>
      </div>
      <p className="text-sm text-gray-500">Pro members and business accounts are answered first (target 4 hours, others 24). Need a quick answer? Try the <a href="/help" className="text-brand-600 underline">help centre</a>.</p>
      {creating && <NewTicket onCancel={() => setCreating(false)} onCreated={(id) => { setCreating(false); setSelected(id); refresh(); }} />}
      <div className="grid md:grid-cols-5 gap-4">
        <div className="md:col-span-2 space-y-2">
          {tickets.isLoading && <Loader2 className="animate-spin text-brand-500" />}
          {!tickets.isLoading && (tickets.data || []).length === 0 && <p className="text-sm text-gray-400">No tickets yet.</p>}
          {(tickets.data || []).map((t) => (
            <button key={t.id} onClick={() => { setSelected(t.id); setCreating(false); }} className={`card p-3 w-full text-left ${selected === t.id ? 'ring-2 ring-brand-500' : ''}`}>
              <p className="text-sm font-medium truncate">{t.subject}</p>
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
            </button>
          ))}
        </div>
        <div className="md:col-span-3">
          {detail.data && selected && <TicketThread ticket={detail.data} onChanged={refresh} />}
          {!selected && !creating && <p className="text-sm text-gray-400">Pick a ticket to read it.</p>}
        </div>
      </div>
    </div>
  );
}
