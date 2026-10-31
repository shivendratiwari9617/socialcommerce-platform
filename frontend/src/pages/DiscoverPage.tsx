import { useQuery } from '@tanstack/react-query';
import { feedApi } from '../api';
import PostCard from '../components/posts/PostCard';
import SponsoredCard from '../components/ads/SponsoredCard';
import { Compass, Loader2 } from 'lucide-react';

export default function DiscoverPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['feed', 'discover'],
    queryFn: () => feedApi.discover({ page: 1, limit: 20 }),
    select: r => r.data.data || [],
  });

  return (
    <div className="max-w-xl mx-auto py-4 px-4">
      <h1 className="text-2xl font-bold mb-4 flex items-center gap-2"><Compass size={24} /> Discover</h1>
      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={32} /></div> : (
        <div className="space-y-4">
          {(data || []).map((post: any, i: number) => (
            <div key={post.id} className="space-y-4">
              <PostCard post={post} />
              {i === 3 && <SponsoredCard placement="discover" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
