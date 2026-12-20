import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { Loader2, CalendarClock, Send, Trash2, Pencil, X } from 'lucide-react';
import { scheduledApi } from '../api/pro';

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

// datetime-local gives local wall-clock time; the server wants an instant
const toIso = (local: string) => new Date(local).toISOString();
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const STATUS_STYLE: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-600', scheduled: 'bg-blue-50 text-blue-700',
  publishing: 'bg-amber-50 text-amber-700', failed: 'bg-red-50 text-red-700',
};

export default function ScheduledPostsPage() {
  const qc = useQueryClient();
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; caption: string; when: string } | null>(null);

  const { data: items, isLoading } = useQuery({
    queryKey: ['scheduled-posts'],
    queryFn: () => scheduledApi.list(),
    select: (r) => (r.data.data || []) as any[],
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['scheduled-posts'] });
    qc.invalidateQueries({ queryKey: ['feed'] });
    qc.invalidateQueries({ queryKey: ['posts'] });
    qc.invalidateQueries({ queryKey: ['user'] });
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      refresh();
      return true;
    } catch (err: any) {
      toast.error(err.response?.status === 402 ? 'Scheduling is a Pro feature. See the Pro page.' : errorText(err, 'Something went wrong'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!caption.trim()) return toast.error('Write something first');
    const ok = await run(
      () => scheduledApi.create({ caption, visibility, ...(when ? { scheduledAt: toIso(when) } : {}) }),
      when ? 'Post scheduled' : 'Draft saved',
    );
    if (ok) { setCaption(''); setWhen(''); }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const ok = await run(
      () => scheduledApi.update(editing.id, { caption: editing.caption, scheduledAt: editing.when ? toIso(editing.when) : null }),
      'Saved',
    );
    if (ok) setEditing(null);
  };

  return (
    <div className="max-w-2xl mx-auto py-6 px-4 space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock size={24} /> Drafts and scheduled posts</h1>

      <div className="card p-5 space-y-3">
        <label htmlFor="sched-caption" className="block text-sm font-medium">New post</label>
        <textarea id="sched-caption" className="input resize-none" rows={4} maxLength={2200} placeholder="Write your caption…" value={caption} onChange={(e) => setCaption(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="sched-visibility" className="block text-sm font-medium mb-1">Who can see it</label>
            <select id="sched-visibility" className="input" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="public">Everyone</option>
              <option value="followers">Followers only</option>
            </select>
          </div>
          <div>
            <label htmlFor="sched-when" className="block text-sm font-medium mb-1">Publish at (Pro, optional)</label>
            <input id="sched-when" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-gray-500">Leave the time empty to save a draft. Scheduled and draft posts are text only for now. <Link to="/pro" className="text-brand-600 hover:underline">About Pro</Link></p>
        <button onClick={submit} disabled={busy} className="btn-primary">{when ? 'Schedule post' : 'Save draft'}</button>
      </div>

      {isLoading && <div className="flex justify-center"><Loader2 className="animate-spin text-brand-500" size={24} /></div>}
      {!isLoading && (items || []).length === 0 && <p className="text-center text-gray-400 text-sm py-6">No drafts or scheduled posts.</p>}

      <div className="space-y-3">
        {(items || []).map((item) => (
          <div key={item.id} className="card p-4">
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[item.status] || 'bg-gray-100'}`}>{item.status}</span>
              <span className="text-xs text-gray-500">{item.scheduledAt ? format(new Date(item.scheduledAt), 'EEE d MMM, h:mm a') : 'No time set'}</span>
            </div>
            {editing && editing.id === item.id ? (
              <div className="space-y-2">
                <textarea aria-label="Caption" className="input resize-none" rows={3} maxLength={2200} value={editing.caption} onChange={(e) => setEditing({ ...editing, caption: e.target.value })} />
                <input aria-label="Publish at" type="datetime-local" className="input" value={editing.when} onChange={(e) => setEditing({ ...editing, when: e.target.value })} />
                <p className="text-xs text-gray-500">Clear the time to turn it back into a draft.</p>
                <div className="flex gap-2">
                  <button onClick={saveEdit} disabled={busy} className="btn-primary text-sm">Save</button>
                  <button onClick={() => setEditing(null)} className="btn-secondary text-sm inline-flex items-center gap-1"><X size={14} /> Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm whitespace-pre-wrap">{item.caption}</p>
                {item.failureReason && <p className="text-xs text-red-600 mt-1">{item.failureReason}</p>}
                {item.status !== 'publishing' && (
                  <div className="flex gap-3 mt-3 text-sm">
                    <button onClick={() => run(() => scheduledApi.publish(item.id), 'Published')} disabled={busy} className="text-brand-600 hover:underline inline-flex items-center gap-1"><Send size={14} /> Publish now</button>
                    <button onClick={() => setEditing({ id: item.id, caption: item.caption, when: toLocalInput(item.scheduledAt) })} className="text-gray-600 hover:underline inline-flex items-center gap-1"><Pencil size={14} /> Edit</button>
                    <button onClick={() => window.confirm('Delete this post?') && run(() => scheduledApi.remove(item.id), 'Deleted')} className="text-red-600 hover:underline inline-flex items-center gap-1"><Trash2 size={14} /> Delete</button>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
