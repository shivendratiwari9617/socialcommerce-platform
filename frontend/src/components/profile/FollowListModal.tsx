import { useRef } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { X, Loader2 } from 'lucide-react';
import { socialApi } from '../../api';

interface FollowListModalProps {
  userId: string;
  mode: 'followers' | 'following';
  onClose: () => void;
}

const LIMIT = 20;

export default function FollowListModal({ userId, mode, onClose }: Readonly<FollowListModalProps>) {
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['follow-list', mode, userId],
    queryFn: ({ pageParam = 1 }) =>
      (mode === 'followers' ? socialApi.getFollowers(userId, { page: pageParam, limit: LIMIT }) : socialApi.getFollowing(userId, { page: pageParam, limit: LIMIT }))
        .then(res => res.data),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => (lastPage.meta?.hasNext ? allPages.length + 1 : undefined),
  });

  const users = (data?.pages || []).flatMap(p => p.data || []);

  // Fetches the next page once the sentinel div at the bottom of the list scrolls into view
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80 && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = <div className="flex justify-center py-10"><Loader2 className="animate-spin text-brand-500" size={24} /></div>;
  } else if (users.length === 0) {
    body = <p className="text-center text-sm text-gray-400 py-10">{mode === 'followers' ? 'No followers yet' : 'Not following anyone yet'}</p>;
  } else {
    body = (
      <ul className="divide-y">
        {users.map((u: any) => (
          <li key={u.id}>
            <Link to={`/profile/${u.username}`} onClick={onClose} className="flex items-center gap-3 py-2.5 px-1 hover:bg-gray-50 rounded-lg">
              <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                {u.avatarUrl ? <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" /> : <span className="font-semibold text-brand-600">{u.displayName?.[0]}</span>}
              </div>
              <div className="min-w-0">
                <p className="font-medium text-sm truncate">{u.displayName}</p>
                <p className="text-xs text-gray-500 truncate">@{u.username}</p>
              </div>
            </Link>
          </li>
        ))}
        <div ref={loadMoreRef} />
        {isFetchingNextPage && <div className="flex justify-center py-3"><Loader2 className="animate-spin text-brand-500" size={18} /></div>}
      </ul>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-sm max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold capitalize">{mode}</h2>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="overflow-y-auto p-4 flex-1" onScroll={handleScroll}>
          {body}
        </div>
      </div>
    </div>
  );
}
