import { useState } from 'react';
import { X, Repeat2 } from 'lucide-react';
import { postsApi } from '../../api';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';

interface RepostModalProps {
  post: any;
  onClose: () => void;
}

export default function RepostModal({ post, onClose }: Readonly<RepostModalProps>) {
  const [caption, setCaption] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const qc = useQueryClient();
  const author = post.user || {};

  const handleRepost = async () => {
    setSubmitting(true);
    try {
      await postsApi.repost(post.id, caption || undefined);
      toast.success('Reposted!');
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: ['posts'] });
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to repost');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Repost</h2>
          <button onClick={onClose}><X size={20} /></button>
        </div>

        <textarea
          className="input resize-none"
          rows={3}
          placeholder="Add your thoughts… (optional)"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={2200}
        />

        <div className="border rounded-xl p-3 bg-gray-50 space-y-1">
          <p className="text-xs font-semibold text-gray-600">{author.displayName || author.display_name || author.username}</p>
          {post.caption && <p className="text-sm text-gray-700 line-clamp-3">{post.caption}</p>}
        </div>

        <button onClick={handleRepost} disabled={submitting} className="btn-primary w-full flex items-center justify-center gap-2">
          <Repeat2 size={16} />{submitting ? 'Reposting…' : 'Repost'}
        </button>
      </div>
    </div>
  );
}
