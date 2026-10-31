import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { searchApi } from '../api';
import { Search, User, Hash, Building2, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDebounce } from '../hooks/useDebounce';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);

  const { data, isLoading } = useQuery({
    queryKey: ['search', debouncedQuery],
    queryFn: () => searchApi.search(debouncedQuery),
    select: (res) => res.data.data,
    enabled: debouncedQuery.length >= 2,
  });

  return (
    <div className="max-w-2xl mx-auto py-6 px-4">
      <div className="relative mb-6">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          className="input pl-10"
          placeholder="Search users, posts, hashtags, businesses…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      {isLoading && (
        <div className="flex justify-center py-8"><Loader2 className="animate-spin text-brand-500" size={24} /></div>
      )}

      {data && (
        <div className="space-y-6">
          {/* Users */}
          {data.users?.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <User size={14} /> Users
              </h2>
              <div className="space-y-2">
                {data.users.map((u: any) => (
                  <Link key={u.id} to={`/profile/${u.username}`} className="card p-3 flex items-center gap-3 hover:shadow-md transition-shadow">
                    <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center overflow-hidden">
                      {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : <span className="font-bold text-brand-600">{u.display_name?.[0]}</span>}
                    </div>
                    <div>
                      <p className="font-medium text-sm">{u.display_name}</p>
                      <p className="text-xs text-gray-500">@{u.username} · {u.followers_count} followers</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Hashtags */}
          {data.hashtags?.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Hash size={14} /> Hashtags
              </h2>
              <div className="flex flex-wrap gap-2">
                {data.hashtags.map((h: any) => (
                  <Link key={h.id} to={`/search?tag=${h.name}`} className="bg-brand-50 text-brand-700 px-3 py-1 rounded-full text-sm font-medium hover:bg-brand-100 transition-colors">
                    #{h.name} <span className="text-brand-400 text-xs">({h.posts_count})</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Businesses */}
          {data.businesses?.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Building2 size={14} /> Businesses
              </h2>
              <div className="space-y-2">
                {data.businesses.map((b: any) => (
                  <Link key={b.id} to={`/business/${b.id}`} className="card p-3 flex items-center gap-3 hover:shadow-md transition-shadow">
                    <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
                      {b.logo_url ? <img src={b.logo_url} alt="" className="w-full h-full object-cover rounded-lg" /> : <Building2 size={16} className="text-purple-600" />}
                    </div>
                    <div>
                      <p className="font-medium text-sm">{b.business_name}</p>
                      <p className="text-xs text-gray-500">{b.category} · {b.city}</p>
                    </div>
                    {b.is_verified && <span className="ml-auto text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">Verified</span>}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {!isLoading && query.length >= 2 && !data.users?.length && !data.hashtags?.length && !data.businesses?.length && (
            <p className="text-center text-gray-500 py-8">No results for "{query}"</p>
          )}
        </div>
      )}
    </div>
  );
}
