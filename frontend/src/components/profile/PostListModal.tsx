import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { X, Loader2 } from 'lucide-react';
import { feedApi } from '../../api';

interface PostListModalProps {
  userId: string;
  onClose: () => void;
}

const LIMIT = 20;

export default function PostListModal({ userId, onClose }: Readonly<PostListModalProps>) {
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['posts', 'user', userId, 'modal'],
    queryFn: ({ pageParam = 1 }) => feedApi.userFeed(userId, { page: pageParam, limit: LIMIT }).then(res => res.data),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => (lastPage.meta?.hasNext ? allPages.length + 1 : undefined),
  });

  const posts = (data?.pages || []).flatMap(p => p.data || []);

  // Fetches the next page once the user scrolls near the bottom of the grid
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80 && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = <div className="flex justify-center py-10"><Loader2 className="animate-spin text-brand-500" size={24} /></div>;
  } else if (posts.length === 0) {
    body = <p className="text-center text-sm text-gray-400 py-10">No posts yet</p>;
  } else {
    body = (
      <div className="grid grid-cols-3 gap-1">
        {posts.map((post: any) => {
          const cover = post.media?.[0];
          const coverUrl = cover?.thumbnailUrl || cover?.thumbnail_url || cover?.mediaUrl || cover?.media_url;
          return (
            <Link key={post.id} to={`/posts/${post.id}`} onClick={onClose} className="aspect-square bg-gray-100 rounded overflow-hidden block">
              {post.type === 'text' || !coverUrl ? (
                <div className="w-full h-full flex items-center justify-center p-2 bg-gradient-to-br from-brand-50 to-purple-50">
                  <p className="text-xs text-center text-gray-700 line-clamp-4">{post.caption}</p>
                </div>
              ) : (
                <img src={coverUrl} alt="" className="w-full h-full object-cover" />
              )}
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">Posts</h2>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="overflow-y-auto p-4 flex-1" onScroll={handleScroll}>
          {body}
          {isFetchingNextPage && <div className="flex justify-center py-3"><Loader2 className="animate-spin text-brand-500" size={18} /></div>}
        </div>
      </div>
    </div>
  );
}
