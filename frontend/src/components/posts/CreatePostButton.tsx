import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { PlusSquare, X, Image, Type, Video } from 'lucide-react';
import { postsApi } from '../../api';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import TagPeopleInput from './TagPeopleInput';
import TagProductsInput from './TagProductsInput';

export default function CreatePostButton() {
  const [open, setOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [type, setType] = useState('text');
  const [file, setFile] = useState<File | null>(null);
  const [taggedUserIds, setTaggedUserIds] = useState<string[]>([]);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const handleSubmit = async () => {
    if (!caption && !file) return toast.error('Add a caption or media');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('type', type);
      fd.append('caption', caption);
      if (file) fd.append('media', file);
      if (taggedUserIds.length > 0) fd.append('taggedUserIds', JSON.stringify(taggedUserIds));
      if (productIds.length > 0) fd.append('productIds', JSON.stringify(productIds));
      await postsApi.create(fd);
      toast.success('Post created!');
      setOpen(false);
      setCaption('');
      setFile(null);
      setTaggedUserIds([]);
      setProductIds([]);
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: ['posts'] });
      qc.invalidateQueries({ queryKey: ['user'] }); // refreshes the posts-count stat on profile pages
    } catch (err: any) {
      toast.error(Array.isArray(err.response?.data?.message) ? err.response.data.message[0] : err.response?.data?.message || 'Failed to create post');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="card p-4 w-full flex items-center gap-3 text-left text-gray-400 hover:text-gray-600 hover:shadow-md transition-all"
      >
        <PlusSquare size={20} className="text-brand-500 flex-shrink-0" />
        <span>What's on your mind? Share a post…</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Create post</h2>
              <button onClick={() => setOpen(false)}><X size={20} /></button>
            </div>

            {/* Post type selector */}
            <div className="flex gap-2">
              {[{v:'text',icon:Type,label:'Text'},{v:'photo',icon:Image,label:'Photo'},{v:'video',icon:Video,label:'Video'}].map(t => (
                <button
                  key={t.v}
                  onClick={() => setType(t.v)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium border transition-colors
                    ${type === t.v ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
                >
                  <t.icon size={14} />{t.label}
                </button>
              ))}
            </div>

            <textarea
              className="input resize-none"
              rows={4}
              placeholder="Write your caption… use #hashtags"
              value={caption}
              onChange={e => setCaption(e.target.value)}
              maxLength={2200}
            />

            {type !== 'text' && (
              <>
                <input ref={fileRef} type="file" className="hidden" accept={type === 'photo' ? 'image/*' : 'video/*'} onChange={e => setFile(e.target.files?.[0] || null)} />
                <button onClick={() => fileRef.current?.click()} className="btn-secondary w-full text-sm">
                  {file ? file.name : `Choose ${type}`}
                </button>
              </>
            )}

            <TagPeopleInput selected={taggedUserIds} onChange={setTaggedUserIds} />
            <TagProductsInput selected={productIds} onChange={setProductIds} />

            <Link to="/scheduled" onClick={() => setOpen(false)} className="block text-center text-xs text-brand-600 hover:underline">
              Schedule for later or save as a draft
            </Link>

            <button onClick={handleSubmit} disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Posting…' : 'Post'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
