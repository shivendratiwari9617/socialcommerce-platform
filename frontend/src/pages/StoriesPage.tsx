import { useState, useRef } from 'react';
import { storiesApi } from '../api';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { PlusCircle, Loader2 } from 'lucide-react';
import TagPeopleInput from '../components/posts/TagPeopleInput';

export default function StoriesPage() {
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [taggedUserIds, setTaggedUserIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const handleCreate = async () => {
    if (!file) return toast.error('Choose a photo or video');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('media', file);
      if (caption) fd.append('caption', caption);
      if (taggedUserIds.length > 0) fd.append('taggedUserIds', JSON.stringify(taggedUserIds));
      await storiesApi.create(fd);
      toast.success('Story posted! It will disappear in 24 hours.');
      setFile(null);
      setCaption('');
      setTaggedUserIds([]);
      qc.invalidateQueries({ queryKey: ['stories'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to post story');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 px-4 space-y-4">
      <h1 className="text-2xl font-bold">Stories</h1>
      <p className="text-gray-500 text-sm">Post a photo or video — it disappears in 24 hours.</p>
      <div className="card p-6 space-y-4">
        <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={e => setFile(e.target.files?.[0] || null)} />
        <button onClick={() => fileRef.current?.click()} className="btn-secondary w-full flex items-center justify-center gap-2">
          <PlusCircle size={16} /> {file ? file.name : 'Choose photo or video'}
        </button>
        <input
          className="input"
          placeholder="Add a caption (optional)"
          value={caption}
          onChange={e => setCaption(e.target.value)}
        />
        <TagPeopleInput selected={taggedUserIds} onChange={setTaggedUserIds} />
        <button onClick={handleCreate} disabled={submitting || !file} className="btn-primary w-full flex items-center justify-center gap-2">
          {submitting ? <><Loader2 size={16} className="animate-spin" /> Posting…</> : 'Post Story'}
        </button>
      </div>
    </div>
  );
}
