import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { usersApi, feedApi, socialApi } from '../api';
import { useAuthStore } from '../store/auth.store';
import { MapPin, Link as LinkIcon, Calendar, Lock, Loader2, Settings, UserCheck, UserPlus, Clock, Heart, Pin } from 'lucide-react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import FollowListModal from '../components/profile/FollowListModal';
import PostListModal from '../components/profile/PostListModal';
import TipModal from '../components/profile/TipModal';
import { ProBadge, PROFILE_THEMES, isPro } from '../components/profile/ProBadge';
import { pinApi } from '../api/pro';

function ConnectionAction({ userData, onRequest }: Readonly<{ userData: any; onRequest: () => void }>) {
  if (userData.connectionStatus === 'connected') {
    return <span className="btn-secondary inline-flex items-center gap-1 cursor-default"><UserCheck size={14} /> Connected</span>;
  }
  if (userData.connectionStatus === 'pending_outgoing') {
    return <span className="btn-secondary inline-flex items-center gap-1 cursor-default text-gray-400"><Clock size={14} /> Request Sent</span>;
  }
  if (userData.connectionStatus === 'pending_incoming') {
    return (
      <Link to="/settings/connection-requests" className="btn-secondary inline-flex items-center gap-1">
        <Clock size={14} /> Respond to Request
      </Link>
    );
  }
  if (userData.canRequestConnection) {
    return (
      <button onClick={onRequest} className="btn-secondary inline-flex items-center gap-1">
        <UserPlus size={14} /> Request Connection
      </button>
    );
  }
  return null;
}

function PostsGrid({ posts, isOwn, onTogglePin }: Readonly<{ posts: any[]; isOwn: boolean; onTogglePin: (post: any) => void }>) {
  return (
    <div className="p-4 grid grid-cols-3 gap-1">
      {posts.map((post: any) => {
        const cover = post.media?.[0];
        const coverUrl = cover?.thumbnailUrl || cover?.thumbnail_url || cover?.mediaUrl || cover?.media_url;
        return (
          <div key={post.id} className="relative">
          <Link to={`/posts/${post.id}`} className="aspect-square bg-gray-100 rounded overflow-hidden block">
            {post.type === 'text' || !coverUrl ? (
              <div className="w-full h-full flex items-center justify-center p-2 bg-gradient-to-br from-brand-50 to-purple-50">
                <p className="text-xs text-center text-gray-700 line-clamp-4">{post.caption}</p>
              </div>
            ) : (
              <img src={coverUrl} alt="" className="w-full h-full object-cover" />
            )}
          </Link>
          {isOwn ? (
            <button
              onClick={() => onTogglePin(post)}
              aria-label={post.pinnedAt ? 'Unpin post' : 'Pin post'}
              title={post.pinnedAt ? 'Unpin' : 'Pin to profile'}
              className={`absolute top-1 right-1 p-1 rounded-full ${post.pinnedAt ? 'bg-brand-500 text-white' : 'bg-white/80 text-gray-600 hover:bg-white'}`}
            >
              <Pin size={12} />
            </button>
          ) : post.pinnedAt && (
            <span className="absolute top-1 right-1 p-1 rounded-full bg-brand-500 text-white" title="Pinned"><Pin size={12} /></span>
          )}
          </div>
        );
      })}
    </div>
  );
}

function PrivatePlaceholder() {
  return (
    <div className="p-12 flex flex-col items-center text-center text-gray-500">
      <Lock size={32} className="mb-3 text-gray-400" />
      <p className="font-semibold text-gray-700">This account is private</p>
      <p className="text-sm mt-1">Request a connection to see their posts and stories.</p>
    </div>
  );
}

export default function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const currentUser = useAuthStore(s => s.user);
  const qc = useQueryClient();
  const [followListMode, setFollowListMode] = useState<'followers' | 'following' | null>(null);
  const [showPostList, setShowPostList] = useState(false);
  const [showTip, setShowTip] = useState(false);

  const { data: userData, isLoading } = useQuery({
    queryKey: ['user', 'username', username],
    queryFn: () => usersApi.getByUsername(username!),
    select: (res) => res.data.data,
    enabled: !!username,
  });

  const canViewPosts = !!userData?.isOwn || !!userData?.canViewPosts;

  const { data: postsData } = useQuery({
    queryKey: ['posts', 'user', userData?.id],
    queryFn: () => feedApi.userFeed(userData!.id, { page: 1, limit: 20 }),
    select: (res) => res.data.data,
    enabled: !!userData?.id && canViewPosts,
  });

  // Invalidate all profile queries (not just this one) since a follow/unfollow also changes
  // the current user's own followingCount, which may be cached under a different username key
  const refreshProfile = () => qc.invalidateQueries({ queryKey: ['user'] });

  const handleFollow = async () => {
    if (!userData) return;
    try {
      await socialApi.follow(userData.id);
      toast.success('Following!');
      refreshProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const handleUnfollow = async () => {
    if (!userData) return;
    try {
      await socialApi.unfollow(userData.id);
      toast.success('Unfollowed');
      refreshProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const togglePin = async (post: any) => {
    try {
      await (post.pinnedAt ? pinApi.unpin(post.id) : pinApi.pin(post.id));
      qc.invalidateQueries({ queryKey: ['posts'] });
    } catch (err: any) {
      const msg = err.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not change the pin');
    }
  };

  const handleRequestConnection = async () => {
    if (!userData) return;
    try {
      await socialApi.requestConnection(userData.id);
      toast.success('Connection request sent');
      refreshProfile();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={32} /></div>;
  if (!userData) return <div className="p-8 text-center text-gray-500">User not found</div>;

  const isOwnProfile = !!userData.isOwn || currentUser?.id === userData.id;
  const previewOnly = !isOwnProfile && userData.previewOnly;

  let followAction: JSX.Element;
  if (isOwnProfile) {
    followAction = (
      <Link to="/settings/profile" className="btn-secondary inline-flex items-center gap-1">
        <Settings size={14} /> Edit Profile
      </Link>
    );
  } else if (userData.isFollowing) {
    followAction = <button onClick={handleUnfollow} className="btn-secondary">Following</button>;
  } else {
    followAction = <button onClick={handleFollow} className="btn-primary">Follow</button>;
  }

  let connectionAction: JSX.Element | null = null;
  if (!isOwnProfile) {
    connectionAction = <ConnectionAction userData={userData} onRequest={handleRequestConnection} />;
  }

  let postsSection: JSX.Element | null = null;
  if (!previewOnly) {
    postsSection = canViewPosts ? <PostsGrid posts={postsData || []} isOwn={isOwnProfile} onTogglePin={togglePin} /> : <PrivatePlaceholder />;
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* Cover */}
      <div className={`h-48 relative ${(PROFILE_THEMES[userData.profileTheme] ?? PROFILE_THEMES.default).cover}`}>
        {!previewOnly && userData.coverUrl && (
          <img src={userData.coverUrl} alt="" className="w-full h-full object-cover" />
        )}
      </div>

      {/* Profile header */}
      <div className="px-6 pb-6 border-b">
        <div className="flex items-end gap-4 -mt-12 mb-4">
          <div className="w-24 h-24 rounded-full border-4 border-white bg-brand-100 flex items-center justify-center overflow-hidden">
            {userData.avatarUrl
              ? <img src={userData.avatarUrl} alt="" className="w-full h-full object-cover" />
              : <span className="text-3xl font-bold text-brand-600">{userData.displayName?.[0]}</span>
            }
          </div>
          <div className="flex-1 pb-1 flex items-center gap-2 flex-wrap">
            {followAction}
            {connectionAction}
            {!isOwnProfile && (
              <button onClick={() => setShowTip(true)} className="btn-secondary inline-flex items-center gap-1">
                <Heart size={14} /> Tip
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold">{userData.displayName}</h1>
          {isPro(userData) && <ProBadge />}
          {userData.isPrivate && <Lock size={14} className="text-gray-400" />}
        </div>
        <p className="text-gray-500">@{userData.username}</p>

        {previewOnly ? (
          <p className="text-sm text-gray-500 mt-3 flex items-center gap-1.5">
            <Lock size={14} /> Follow each other to see full profile details
          </p>
        ) : (
          <>
            {userData.bio && <p className="mt-2 text-sm">{userData.bio}</p>}
            {isPro(userData) && (userData.profileLinks || []).length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3">
                {userData.profileLinks.map((l: any) => (
                  <a key={`${l.label}-${l.url}`} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sm px-3 py-1 rounded-full border border-gray-200 hover:bg-gray-50 text-brand-700">{l.label}</a>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-sm text-gray-500">
              {userData.location && <span className="flex items-center gap-1"><MapPin size={12} />{userData.location}</span>}
              {userData.websiteUrl && (
                <a href={userData.websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-brand-600 hover:underline">
                  <LinkIcon size={12} />{userData.websiteUrl.replace(/^https?:\/\//, '')}
                </a>
              )}
              {userData.createdAt && <span className="flex items-center gap-1"><Calendar size={12} />Joined {format(new Date(userData.createdAt), 'MMM yyyy')}</span>}
            </div>

            <div className="flex gap-6 mt-4 text-sm">
              <button onClick={() => setFollowListMode('followers')} className="hover:underline">
                <strong>{userData.followersCount}</strong> followers
              </button>
              <button onClick={() => setFollowListMode('following')} className="hover:underline">
                <strong>{userData.followingCount}</strong> following
              </button>
              <button onClick={() => setShowPostList(true)} className="hover:underline">
                <strong>{userData.postsCount}</strong> posts
              </button>
            </div>
          </>
        )}
      </div>

      {/* Posts grid */}
      {postsSection}

      {followListMode && (
        <FollowListModal userId={userData.id} mode={followListMode} onClose={() => setFollowListMode(null)} />
      )}
      {showPostList && <PostListModal userId={userData.id} onClose={() => setShowPostList(false)} />}
      {showTip && (
        <TipModal recipientId={userData.id} recipientName={userData.displayName || userData.username} onClose={() => setShowTip(false)} />
      )}
    </div>
  );
}
