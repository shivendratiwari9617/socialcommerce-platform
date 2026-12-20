import { useInfiniteQuery } from '@tanstack/react-query';
import { feedApi } from '../api';
import PostCard from '../components/posts/PostCard';
import StoriesBar from '../components/stories/StoriesBar';
import CreatePostButton from '../components/posts/CreatePostButton';
import SponsoredCard from '../components/ads/SponsoredCard';
import { Loader2 } from 'lucide-react';
import { PostSkeleton } from '../components/ui/Skeleton';
import { useT } from '../i18n';

export default function FeedPage() {
  const t = useT();
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery({
    queryKey: ['feed', 'home'],
    // Cursor paging: posts that arrive while you scroll never cause repeats or gaps
    queryFn: ({ pageParam }) => feedApi.home({ paging: 'cursor', limit: 20, ...(pageParam ? { cursor: pageParam } : {}) }),
    getNextPageParam: (last) => last.data?.meta?.nextCursor as string | undefined,
    initialPageParam: '' as string,
  });

  const posts = data?.pages.flatMap(p => p.data?.data || []) ?? [];

  return (
    <div className="max-w-xl mx-auto py-4 px-4 space-y-4">
      {/* Stories */}
      <StoriesBar />

      {/* Create post */}
      <CreatePostButton />

      {/* Feed */}
      {isLoading ? (
        <div className="space-y-4"><PostSkeleton /><PostSkeleton /></div>
      ) : posts.length === 0 ? (
        <div className="card p-8 text-center text-gray-500">
          <p className="font-medium">{t('feed.empty')}</p>
          <p className="text-sm mt-1">Follow some people or explore the discover tab.</p>
        </div>
      ) : (
        <>
          {posts.map((post: any, i: number) => (
            <div key={post.id} className="space-y-4">
              <PostCard post={post} />
              {i === 2 && <SponsoredCard placement="home" />}
            </div>
          ))}
          {posts.length > 0 && posts.length < 3 && <SponsoredCard placement="home" />}
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="w-full btn-secondary"
            >
              {isFetchingNextPage ? <Loader2 className="animate-spin inline" size={16} /> : t('common.loadMore')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
