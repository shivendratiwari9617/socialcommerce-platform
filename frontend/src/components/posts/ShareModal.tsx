import { useEffect, useState, type ReactNode } from 'react';
import { X, Send, Search } from 'lucide-react';
import { socialApi } from '../../api';
import { useAuthStore } from '../../store/auth.store';
import toast from 'react-hot-toast';

interface ShareModalProps {
  postId: string;
  onClose: () => void;
}

export default function ShareModal({ postId, onClose }: Readonly<ShareModalProps>) {
  const user = useAuthStore((s) => s.user);
  const [recipients, setRecipients] = useState<any[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      try {
        const [followersRes, followingRes] = await Promise.all([
          socialApi.getFollowers(user.id, { limit: 100 }),
          socialApi.getFollowing(user.id, { limit: 100 }),
        ]);
        const combined = [...(followersRes.data.data || []), ...(followingRes.data.data || [])];
        const byId = new Map(combined.map((u: any) => [u.id, u]));
        setRecipients([...byId.values()]);
      } catch {
        toast.error('Failed to load your connections');
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]);

  const toggle = (id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const filteredRecipients = recipients.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const name = (r.displayName || r.display_name || '').toLowerCase();
    const username = (r.username || '').toLowerCase();
    return name.includes(q) || username.includes(q);
  });

  const handleSend = async () => {
    if (selected.length === 0) return toast.error('Pick at least one person');
    setSubmitting(true);
    try {
      await socialApi.sharePost(postId, selected, message || undefined);
      toast.success('Post shared!');
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to share post');
    } finally {
      setSubmitting(false);
    }
  };

  let recipientList: ReactNode;
  if (loading) {
    recipientList = <p className="text-sm text-gray-500">Loading your connections…</p>;
  } else if (recipients.length === 0) {
    recipientList = <p className="text-sm text-gray-500">Follow or get followed by someone to share posts with them.</p>;
  } else {
    recipientList = (
      <div className="max-h-56 overflow-y-auto space-y-1 border rounded-lg p-2">
        {filteredRecipients.length === 0 && (
          <p className="text-sm text-gray-500 p-1.5">No matches for "{query}"</p>
        )}
        {filteredRecipients.map((r) => (
          <label key={r.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-gray-50 cursor-pointer">
            <input
              type="checkbox"
              checked={selected.includes(r.id)}
              onChange={() => toggle(r.id)}
              className="rounded"
            />
            <span className="w-7 h-7 rounded-full bg-brand-100 overflow-hidden flex-shrink-0">
              {r.avatarUrl || r.avatar_url
                ? <img src={r.avatarUrl || r.avatar_url} alt="" className="w-full h-full object-cover" />
                : <span className="w-full h-full flex items-center justify-center text-xs font-bold text-brand-600">{(r.displayName || r.display_name || '?')[0]}</span>
              }
            </span>
            <span className="text-sm">{r.displayName || r.display_name || r.username}</span>
          </label>
        ))}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Share post</h2>
          <button onClick={onClose}><X size={20} /></button>
        </div>

        {!loading && recipients.length > 0 && (
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              className="input pl-9"
              placeholder="Search people to share with…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}

        {recipientList}

        <textarea
          className="input resize-none"
          rows={2}
          placeholder="Add a message (optional)"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={500}
        />

        <button onClick={handleSend} disabled={submitting} className="btn-primary w-full flex items-center justify-center gap-2">
          <Send size={16} />{submitting ? 'Sending…' : 'Send'}
        </button>
      </div>
    </div>
  );
}
