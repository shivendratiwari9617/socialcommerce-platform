import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import { postsApi, socialApi } from '../api';
import { useAuthStore } from '../store/auth.store';
import PostCard from '../components/posts/PostCard';
import { Loader2, Send } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';

function CommentComposer({ onSubmit, placeholder }: Readonly<{ onSubmit: (text: string) => Promise<void>; placeholder: string }>) {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const value = text.trim();
    if (!value || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(value);
      setText('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <input
        value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') void submit(); }}
        placeholder={placeholder}
        className="flex-1 border rounded-full px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
      />
      <button
        onClick={submit}
        disabled={!text.trim() || submitting}
        className="text-brand-600 hover:text-brand-700 disabled:text-gray-300"
      >
        <Send size={18} />
      </button>
    </div>
  );
}

function ReplyRow({ reply, parentId, postId }: Readonly<{ reply: any; parentId: string; postId: string }>) {
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(reply.content);
  const isMine = (reply.userId ?? reply.user?.id) === user?.id;

  const saveEdit = async () => {
    const value = editText.trim();
    if (!value) return;
    try {
      await socialApi.editComment(reply.id, value);
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['replies', parentId] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to edit reply');
    }
  };

  const removeReply = async () => {
    if (!confirm('Delete this reply?')) return;
    try {
      await socialApi.deleteComment(reply.id);
      qc.invalidateQueries({ queryKey: ['replies', parentId] });
      qc.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete reply');
    }
  };

  return (
    <div className="flex gap-2">
      <Link to={`/profile/${reply.user?.username}`} className="w-6 h-6 rounded-full bg-brand-100 flex-shrink-0 overflow-hidden">
        {reply.user?.avatarUrl && <img src={reply.user.avatarUrl} alt="" className="w-full h-full object-cover" />}
      </Link>
      <div className="flex-1">
        {editing ? (
          <div className="flex items-center gap-2">
            <input
              value={editText}
              onChange={e => setEditText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { void saveEdit(); }
                else if (e.key === 'Escape') { setEditing(false); }
              }}
              className="flex-1 border rounded-full px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
            />
            <button onClick={saveEdit} className="text-brand-600 text-xs font-medium">Save</button>
            <button onClick={() => { setEditing(false); setEditText(reply.content); }} className="text-gray-400 text-xs font-medium">Cancel</button>
          </div>
        ) : (
          <p>
            <Link to={`/profile/${reply.user?.username}`} className="font-medium hover:underline">@{reply.user?.username}</Link>{' '}
            {reply.content}
          </p>
        )}
        {!editing && (
          <div className="flex items-center gap-3 mt-0.5 text-xs text-gray-400">
            {reply.isEdited && <span className="italic">edited</span>}
            {isMine && (
              <>
                <button onClick={() => setEditing(true)} className="font-medium hover:text-gray-600">Edit</button>
                <button onClick={removeReply} className="font-medium text-red-400 hover:text-red-600">Delete</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CommentItem({ comment, postId }: Readonly<{ comment: any; postId: string }>) {
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [replying, setReplying] = useState(false);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content);
  const isMine = (comment.userId ?? comment.user?.id) === user?.id;
  const repliesCount = comment.repliesCount ?? comment.replies_count ?? 0;
  const replyWord = repliesCount === 1 ? 'reply' : 'replies';
  const repliesLabel = repliesOpen ? 'Hide replies' : `View ${repliesCount} ${replyWord}`;

  const { data: replies } = useQuery({
    queryKey: ['replies', comment.id],
    queryFn: () => socialApi.getReplies(comment.id),
    select: r => r.data.data || [],
    enabled: repliesOpen,
  });

  const submitReply = async (content: string) => {
    try {
      await socialApi.addComment(postId, { content, parentId: comment.id });
      setReplying(false);
      setRepliesOpen(true);
      qc.invalidateQueries({ queryKey: ['replies', comment.id] });
      qc.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to post reply');
    }
  };

  const saveEdit = async () => {
    const value = editText.trim();
    if (!value) return;
    try {
      await socialApi.editComment(comment.id, value);
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to edit comment');
    }
  };

  const removeComment = async () => {
    if (!confirm('Delete this comment?')) return;
    try {
      await socialApi.deleteComment(comment.id);
      qc.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete comment');
    }
  };

  return (
    <div className="text-sm">
      <div className="flex gap-2">
        <Link to={`/profile/${comment.user?.username}`} className="w-7 h-7 rounded-full bg-brand-100 flex-shrink-0 overflow-hidden">
          {comment.user?.avatarUrl && <img src={comment.user.avatarUrl} alt="" className="w-full h-full object-cover" />}
        </Link>
        <div className="flex-1">
          {editing ? (
            <div className="flex items-center gap-2">
              <input
                value={editText}
                onChange={e => setEditText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { void saveEdit(); }
                  else if (e.key === 'Escape') { setEditing(false); }
                }}
                className="flex-1 border rounded-full px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400"
              />
              <button onClick={saveEdit} className="text-brand-600 text-xs font-medium">Save</button>
              <button onClick={() => { setEditing(false); setEditText(comment.content); }} className="text-gray-400 text-xs font-medium">Cancel</button>
            </div>
          ) : (
            <p>
              <Link to={`/profile/${comment.user?.username}`} className="font-medium hover:underline">@{comment.user?.username}</Link>{' '}
              {comment.content}
            </p>
          )}
          <div className="flex items-center gap-3 mt-1 text-xs text-gray-400">
            <span>{formatDistanceToNow(new Date(comment.createdAt || comment.created_at), { addSuffix: true })}</span>
            {comment.isEdited && <span className="italic">edited</span>}
            <button onClick={() => setReplying(v => !v)} className="font-medium hover:text-gray-600">Reply</button>
            {isMine && !editing && (
              <>
                <button onClick={() => setEditing(true)} className="font-medium hover:text-gray-600">Edit</button>
                <button onClick={removeComment} className="font-medium text-red-400 hover:text-red-600">Delete</button>
              </>
            )}
            {repliesCount > 0 && (
              <button onClick={() => setRepliesOpen(v => !v)} className="font-medium hover:text-gray-600">
                {repliesLabel}
              </button>
            )}
          </div>

          {replying && (
            <div className="mt-2">
              <CommentComposer onSubmit={submitReply} placeholder={`Reply to @${comment.user?.username}...`} />
            </div>
          )}

          {repliesOpen && (
            <div className="mt-3 pl-4 border-l-2 border-gray-100 space-y-3">
              {(replies || []).map((r: any) => (
                <ReplyRow key={r.id} reply={r} parentId={comment.id} postId={postId} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const { data: post, isLoading } = useQuery({
    queryKey: ['post', id],
    queryFn: () => postsApi.getById(id!),
    select: r => r.data.data,
    enabled: !!id,
  });

  const { data: comments } = useQuery({
    queryKey: ['comments', id],
    queryFn: () => socialApi.getComments(id!),
    select: r => r.data.data || [],
    enabled: !!id,
  });

  const submitComment = async (content: string) => {
    if (!id) return;
    try {
      await socialApi.addComment(id, { content });
      qc.invalidateQueries({ queryKey: ['comments', id] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to post comment');
    }
  };

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={32} /></div>;
  if (!post) return <div className="p-8 text-center text-gray-500">Post not found</div>;

  return (
    <div className="max-w-xl mx-auto py-4 px-4 space-y-4">
      <PostCard post={post} />
      <div className="card p-4 space-y-4">
        <h3 className="font-semibold">Comments</h3>

        <CommentComposer onSubmit={submitComment} placeholder="Add a comment..." />

        {(comments || []).length === 0 ? (
          <p className="text-gray-400 text-sm">No comments yet</p>
        ) : (
          <div className="space-y-4">
            {(comments || []).map((c: any) => (
              <CommentItem key={c.id} comment={c} postId={id!} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
