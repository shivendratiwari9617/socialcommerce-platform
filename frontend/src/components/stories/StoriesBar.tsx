import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { storiesApi } from '../../api';
import { Plus, X, ChevronLeft, ChevronRight, Heart, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import toast from 'react-hot-toast';

export default function StoriesBar() {
  const qc = useQueryClient();
  const currentUser = useAuthStore(s => s.user);
  const [groupIndex, setGroupIndex] = useState<number | null>(null);
  const [storyIndex, setStoryIndex] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const { data } = useQuery({
    queryKey: ['stories', 'feed'],
    queryFn: () => storiesApi.getFeed(),
    select: r => r.data.data || [],
  });

  // Each entry groups every story from one account under a single icon (WhatsApp/Instagram-style)
  const groups = (data || []) as any[];
  const activeGroup = groupIndex !== null ? groups[groupIndex] : null;
  const activeStory = activeGroup ? activeGroup.stories[storyIndex] : null;
  const isOwnStory = activeGroup && currentUser?.id === activeGroup.userId;

  const markViewed = (story: any) => {
    if (!story?.id) return;
    storiesApi.view(story.id).then(() => qc.invalidateQueries({ queryKey: ['stories', 'feed'] }));
  };

  const openGroup = (gi: number) => {
    // Resume at the first unviewed story, or the start of the group
    const group = groups[gi];
    const firstUnviewed = group.stories.findIndex((s: any) => !s.viewed);
    const si = Math.max(firstUnviewed, 0);
    setGroupIndex(gi);
    setStoryIndex(si);
    setReplyText('');
    markViewed(group.stories[si]);
  };

  const showNext = () => {
    if (groupIndex === null || !activeGroup) return;
    if (storyIndex + 1 < activeGroup.stories.length) {
      const nextStory = activeGroup.stories[storyIndex + 1];
      setStoryIndex(storyIndex + 1);
      setReplyText('');
      markViewed(nextStory);
    } else if (groupIndex + 1 < groups.length) {
      const nextGroup = groups[groupIndex + 1];
      setGroupIndex(groupIndex + 1);
      setStoryIndex(0);
      setReplyText('');
      markViewed(nextGroup.stories[0]);
    } else {
      setGroupIndex(null);
    }
  };

  const showPrev = () => {
    if (groupIndex === null) return;
    if (storyIndex > 0) {
      setStoryIndex(storyIndex - 1);
      setReplyText('');
    } else if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      setGroupIndex(groupIndex - 1);
      setStoryIndex(prevGroup.stories.length - 1);
      setReplyText('');
    }
  };

  const toggleLike = async () => {
    if (!activeStory) return;
    try {
      if (activeStory.liked) await storiesApi.unlike(activeStory.id);
      else await storiesApi.like(activeStory.id);
      qc.invalidateQueries({ queryKey: ['stories', 'feed'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const sendReply = async () => {
    if (!activeStory || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await storiesApi.reply(activeStory.id, replyText.trim());
      toast.success('Reply sent!');
      setReplyText('');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="card p-3 overflow-x-auto">
      <div className="flex gap-3">
        {/* Add story button */}
        <Link to="/stories" className="flex-shrink-0 flex flex-col items-center gap-1.5">
          <div className="w-14 h-14 rounded-full border-2 border-dashed border-brand-300 flex items-center justify-center bg-brand-50">
            <Plus size={20} className="text-brand-500" />
          </div>
          <span className="text-xs text-gray-500">Add story</span>
        </Link>

        {/* One icon per account, covering all of that account's active stories */}
        {groups.slice(0, 10).map((group: any, i: number) => (
          <button key={group.userId || i} onClick={() => openGroup(i)} className="flex-shrink-0 flex flex-col items-center gap-1.5">
            <div className={`w-14 h-14 rounded-full border-2 p-0.5 ${group.hasUnviewed ? 'border-brand-500' : 'border-gray-200'}`}>
              <div className="w-full h-full rounded-full bg-gray-200 overflow-hidden">
                {group.avatarUrl && <img src={group.avatarUrl} alt="" className="w-full h-full object-cover" />}
              </div>
            </div>
            <span className="text-xs text-gray-500 w-14 truncate text-center">{group.username || '…'}</span>
          </button>
        ))}
      </div>

      {/* Story viewer */}
      {activeStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90">
          <button onClick={() => setGroupIndex(null)} className="absolute top-4 right-4 text-white"><X size={28} /></button>

          {/* Progress segments — one per story in this account's group */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 flex gap-1">
            {activeGroup.stories.map((s: any, i: number) => (
              <div key={s.id} className={`h-0.5 flex-1 rounded ${i <= storyIndex ? 'bg-white' : 'bg-white/30'}`} />
            ))}
          </div>

          {(groupIndex! > 0 || storyIndex > 0) && (
            <button onClick={showPrev} className="absolute left-4 text-white">
              <ChevronLeft size={32} />
            </button>
          )}
          {(groupIndex! < groups.length - 1 || storyIndex < activeGroup.stories.length - 1) && (
            <button onClick={showNext} className="absolute right-4 text-white">
              <ChevronRight size={32} />
            </button>
          )}

          <div className="max-w-sm w-full px-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-full bg-gray-300 overflow-hidden flex-shrink-0">
                {activeGroup.avatarUrl && <img src={activeGroup.avatarUrl} alt="" className="w-full h-full object-cover" />}
              </div>
              <span className="text-white text-sm font-medium">{activeGroup.username}</span>
            </div>
            <div className="rounded-lg overflow-hidden bg-black">
              {activeStory.mediaType === 'video' ? (
                <video src={activeStory.mediaUrl} controls autoPlay className="w-full max-h-[70vh] object-contain">
                  <track kind="captions" />
                </video>
              ) : (
                <img src={activeStory.mediaUrl} alt="" className="w-full max-h-[70vh] object-contain" />
              )}
            </div>
            {activeStory.caption && <p className="text-white text-sm mt-2">{activeStory.caption}</p>}

            {/* Like + reply — hidden for your own story since you can't message yourself */}
            {isOwnStory ? (
              <p className="text-white/70 text-xs mt-3 flex items-center gap-1">
                <Heart size={14} className={activeStory.likesCount > 0 ? 'fill-red-500 text-red-500' : ''} />
                {activeStory.likesCount || 0} {activeStory.likesCount === 1 ? 'like' : 'likes'}
              </p>
            ) : (
              <div className="flex items-center gap-2 mt-3">
                <button onClick={toggleLike} className="text-white flex-shrink-0">
                  <Heart size={24} className={activeStory.liked ? 'fill-red-500 text-red-500' : ''} />
                </button>
                <input
                  className="flex-1 bg-white/10 text-white placeholder-white/60 rounded-full px-4 py-2 text-sm outline-none"
                  placeholder="Send a message…"
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') void sendReply(); }}
                />
                <button onClick={sendReply} disabled={sendingReply || !replyText.trim()} className="text-white flex-shrink-0 disabled:opacity-40">
                  <Send size={20} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
