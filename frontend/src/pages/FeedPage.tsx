import { useInfiniteQuery } from '@tanstack/react-query';
import { feedApi } from '../api';
import PostCard from '../components/posts/PostCard';
import StoriesBar from '../components/stories/StoriesBar';
import CreatePostButton from '../components/posts/CreatePostButton';
import SponsoredCard from '../components/ads/SponsoredCard';
import { Loader2 } from 'lucide-react';

export default function FeedPage() {
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery({
    queryKey: ['feed', 'home'],
    queryFn: ({ pageParam = 1 }) => feedApi.home({ page: pageParam, limit: 20 }),
    getNextPageParam: (last) => {
      const meta = last.data?.meta;
      return meta?.hasNext ? meta.page + 1 : undefined;
    },
    initialPageParam: 1,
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
        <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={32} /></div>
      ) : posts.length === 0 ? (
        <div className="card p-8 text-center text-gray-500">
          <p className="font-medium">Nothing in your feed yet.</p>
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
              {isFetchingNextPage ? 'Loading…' : 'Load more'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
