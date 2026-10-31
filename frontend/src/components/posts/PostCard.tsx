import { Heart, MessageCircle, Share2, Bookmark, MoreHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { socialApi } from '../../api';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';

interface PostCardProps {
  post: any;
}

function PostMediaGallery({ media, type }: Readonly<{ media: any[] | undefined; type: string }>) {
  const [index, setIndex] = useState(0);

  if (type === 'text' || !media || media.length === 0) return null;

  const item = media[index];
  const isVideo = (item.mediaType || item.media_type || '').startsWith('video/');
  const mediaUrl = item.mediaUrl || item.media_url;

  return (
    <div className="relative bg-black aspect-square">
      {isVideo ? (
        <video src={mediaUrl} controls className="w-full h-full object-contain">
          <track kind="captions" />
        </video>
      ) : (
        <img src={mediaUrl} alt={item.altText || item.alt_text || ''} className="w-full h-full object-contain" />
      )}

      {media.length > 1 && (
        <>
          {index > 0 && (
            <button
              onClick={() => setIndex(i => i - 1)}
              className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/80 hover:bg-white rounded-full p-1"
            >
              <ChevronLeft size={18} />
            </button>
          )}
          {index < media.length - 1 && (
            <button
              onClick={() => setIndex(i => i + 1)}
              className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/80 hover:bg-white rounded-full p-1"
            >
              <ChevronRight size={18} />
            </button>
          )}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
            {media.map((m, i) => (
              <span key={m.id || i} className={`w-1.5 h-1.5 rounded-full ${i === index ? 'bg-white' : 'bg-white/50'}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function PostCard({ post }: Readonly<PostCardProps>) {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [likesCount, setLikesCount] = useState(post.likes_count ?? post.likesCount ?? 0);

  const handleLike = async () => {
    try {
      if (liked) {
        await socialApi.unlikePost(post.id);
        setLiked(false);
        setLikesCount((c: number) => Math.max(0, c - 1));
      } else {
        await socialApi.likePost(post.id);
        setLiked(true);
        setLikesCount((c: number) => c + 1);
      }
    } catch { /* ignore */ }
  };

  const handleSave = async () => {
    try {
      await socialApi.savePost(post.id);
      setSaved(true);
      toast.success('Post saved');
    } catch { /* ignore */ }
  };

  const author = post.user || {};
  const createdAt = post.created_at || post.createdAt;

  return (
    <div className="card overflow-hidden">
      {/* Header */}
      <div className="p-4 flex items-center gap-3">
        <Link to={`/profile/${author.username}`} className="w-9 h-9 rounded-full bg-brand-100 overflow-hidden flex-shrink-0">
          {author.avatarUrl || author.avatar_url
            ? <img src={author.avatarUrl || author.avatar_url} alt="" className="w-full h-full object-cover" />
            : <span className="w-full h-full flex items-center justify-center font-bold text-brand-600">{(author.displayName || author.display_name || '?')[0]}</span>
          }
        </Link>
        <div className="flex-1">
          <Link to={`/profile/${author.username}`} className="font-semibold text-sm hover:underline">
            {author.displayName || author.display_name || 'Unknown'}
          </Link>
          <p className="text-xs text-gray-500">@{author.username} · {createdAt ? formatDistanceToNow(new Date(createdAt), { addSuffix: true }) : ''}</p>
        </div>
        <button className="text-gray-400 hover:text-gray-600"><MoreHorizontal size={16} /></button>
      </div>

      {/* Caption */}
      {post.caption && (
        <div className="px-4 pb-3 text-sm">
          <p className="whitespace-pre-wrap">{post.caption}</p>
        </div>
      )}

      {/* Media */}
      <PostMediaGallery media={post.media} type={post.type} />

      {/* Engagement bar */}
      <div className="px-4 py-3 flex items-center gap-4 border-t">
        <button
          onClick={handleLike}
          className={`flex items-center gap-1.5 text-sm transition-colors ${liked ? 'text-red-500' : 'text-gray-500 hover:text-red-500'}`}
        >
          <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
          <span>{likesCount}</span>
        </button>
        <Link
          to={`/posts/${post.id}`}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-brand-500"
        >
          <MessageCircle size={18} />
          <span>{post.comments_count ?? post.commentsCount ?? 0}</span>
        </Link>
        <button className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-brand-500">
          <Share2 size={18} />
        </button>
        <button
          onClick={handleSave}
          className={`ml-auto flex items-center gap-1.5 text-sm transition-colors ${saved ? 'text-brand-500' : 'text-gray-500 hover:text-brand-500'}`}
        >
          <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
    </div>
  );
}
