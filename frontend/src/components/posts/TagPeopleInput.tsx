import { useEffect, useState } from 'react';
import { Tag, Search, X } from 'lucide-react';
import { socialApi } from '../../api';
import { useAuthStore } from '../../store/auth.store';

interface TagPeopleInputProps {
  selected: string[];
  onChange: (ids: string[]) => void;
}

// Lets the author tag people from their own following list (backend also enforces this) on a post or story
export default function TagPeopleInput({ selected, onChange }: Readonly<TagPeopleInputProps>) {
  const user = useAuthStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const [following, setFollowing] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !user?.id || following.length > 0) return;
    setLoading(true);
    socialApi.getFollowing(user.id, { limit: 100 })
      .then((res) => setFollowing(res.data.data || []))
      .finally(() => setLoading(false));
  }, [open, user?.id, following.length]);

  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  const filtered = following.filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const name = (u.displayName || u.display_name || '').toLowerCase();
    const username = (u.username || '').toLowerCase();
    return name.includes(q) || username.includes(q);
  });

  const selectedUsers = following.filter((u) => selected.includes(u.id));

  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="btn-secondary w-full text-sm flex items-center justify-center gap-1.5">
        <Tag size={14} /> {selected.length > 0 ? `Tagged ${selected.length} ${selected.length === 1 ? 'person' : 'people'}` : 'Tag people you follow'}
      </button>

      {selectedUsers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {selectedUsers.map((u) => (
            <span key={u.id} className="inline-flex items-center gap-1 text-xs bg-brand-50 text-brand-700 px-2 py-1 rounded-full">
              @{u.username}
              <button type="button" onClick={() => toggle(u.id)}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}

      {open && (
        <div className="mt-2 border rounded-lg p-2 space-y-2">
          <div className="relative">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="input pl-7 text-sm py-1.5"
              placeholder="Search people you follow…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="max-h-44 overflow-y-auto space-y-1">
            {loading && <p className="text-sm text-gray-500 p-1.5">Loading…</p>}
            {!loading && following.length === 0 && (
              <p className="text-sm text-gray-500 p-1.5">You aren't following anyone yet.</p>
            )}
            {!loading && following.length > 0 && filtered.length === 0 && (
              <p className="text-sm text-gray-500 p-1.5">No matches for "{query}"</p>
            )}
            {filtered.map((u) => (
              <label key={u.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-gray-50 cursor-pointer">
                <input type="checkbox" checked={selected.includes(u.id)} onChange={() => toggle(u.id)} className="rounded" />
                <span className="w-7 h-7 rounded-full bg-brand-100 overflow-hidden flex-shrink-0">
                  {u.avatarUrl || u.avatar_url
                    ? <img src={u.avatarUrl || u.avatar_url} alt="" className="w-full h-full object-cover" />
                    : <span className="w-full h-full flex items-center justify-center text-xs font-bold text-brand-600">{(u.displayName || u.display_name || '?')[0]}</span>
                  }
                </span>
                <span className="text-sm truncate">{u.displayName || u.display_name} <span className="text-gray-400">@{u.username}</span></span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
