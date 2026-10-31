import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { messagingApi, searchApi } from '../api';
import { useAuthStore } from '../store/auth.store';
import { useDebounce } from '../hooks/useDebounce';
import { io, Socket } from 'socket.io-client';
import { Send, Loader2, Search, Phone, Video, PhoneOff, PhoneMissed, PhoneIncoming, PhoneOutgoing, Mic, MicOff, Pencil, Trash2, Check, X } from 'lucide-react';
import { formatDistanceToNow, format } from 'date-fns';
import toast from 'react-hot-toast';

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

type CallInfo = {
  callId: string;
  peerId: string;
  peerUsername?: string;
  peerAvatarUrl?: string | null;
  type: 'voice' | 'video';
  status: 'calling' | 'ringing' | 'connected';
};

function FriendSearch({ onStartConversation }: Readonly<{ onStartConversation: (userId: string) => void }>) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);

  const { data: results, isFetching } = useQuery({
    queryKey: ['friend-search', debouncedQuery],
    queryFn: () => searchApi.users(debouncedQuery),
    select: r => r.data.data || [],
    enabled: debouncedQuery.trim().length >= 2,
  });

  return (
    <div className="p-3 border-b">
      <div className="relative">
        <Search size={16} className="absolute left-2.5 top-2.5 text-gray-400" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search friends to message…"
          className="w-full pl-8 pr-2 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-400"
        />
      </div>
      {debouncedQuery.trim().length >= 2 && (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border divide-y">
          {isFetching && <div className="p-2 text-xs text-gray-400">Searching…</div>}
          {!isFetching && (results || []).length === 0 && (
            <div className="p-2 text-xs text-gray-400">No users found</div>
          )}
          {(results || []).map((u: any) => (
            <button
              key={u.id}
              onClick={() => onStartConversation(u.id)}
              className="w-full flex items-center gap-2 p-2 text-left hover:bg-gray-50"
            >
              <div className="w-7 h-7 rounded-full bg-brand-100 flex-shrink-0 overflow-hidden">
                {u.avatar_url && <img src={u.avatar_url} alt="" className="w-full h-full object-cover" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{u.display_name || u.username}</p>
                <p className="text-xs text-gray-400 truncate">@{u.username}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CallHistoryList() {
  const user = useAuthStore(s => s.user);
  const { data: calls, isLoading } = useQuery({
    queryKey: ['call-history'],
    queryFn: () => messagingApi.getCallHistory(),
    select: r => r.data.data || [],
  });

  if (isLoading) return <div className="flex justify-center p-6"><Loader2 className="animate-spin text-brand-500" size={20} /></div>;
  if ((calls || []).length === 0) return <p className="p-4 text-sm text-gray-400">No calls yet</p>;

  return (
    <div className="flex-1 overflow-y-auto divide-y">
      {calls.map((call: any) => {
        const isOutgoing = call.callerId === user?.id;
        const peer = isOutgoing ? call.callee : call.caller;
        const directionLabel = isOutgoing ? 'Outgoing' : 'Incoming';
        const DirectionIcon = isOutgoing ? PhoneOutgoing : PhoneIncoming;
        let statusLabel = directionLabel;
        let StatusIcon = DirectionIcon;
        if (call.status === 'missed') { statusLabel = 'Missed'; StatusIcon = PhoneMissed; }
        else if (call.status === 'declined') { statusLabel = 'Declined'; StatusIcon = PhoneMissed; }
        return (
          <div key={call.id} className="flex items-center gap-3 p-3">
            <div className="w-9 h-9 rounded-full bg-brand-100 flex-shrink-0 overflow-hidden">
              {peer?.avatarUrl && <img src={peer.avatarUrl} alt="" className="w-full h-full object-cover" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{peer?.displayName || peer?.username || 'Unknown'}</p>
              <p className={`text-xs flex items-center gap-1 ${call.status === 'missed' ? 'text-red-500' : 'text-gray-400'}`}>
                <StatusIcon size={12} /> {statusLabel} · {call.type === 'video' ? 'Video' : 'Voice'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-400">{format(new Date(call.createdAt), 'MMM d, h:mm a')}</p>
              {call.durationSeconds > 0 && (
                <p className="text-xs text-gray-400">{Math.floor(call.durationSeconds / 60)}:{String(call.durationSeconds % 60).padStart(2, '0')}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StoryReplyTag({ isMine, story }: Readonly<{ isMine: boolean; story: any }>) {
  let label = 'Replied to a story';
  if (story) label = `Replied to ${isMine ? 'their' : 'your'} story`;
  const expiredSuffix = story?.isExpired ? ' (expired)' : '';
  return (
    <div className={`flex items-center gap-2 rounded-lg px-2 py-1.5 mb-1.5 ${isMine ? 'bg-white/15' : 'bg-white'}`}>
      <div className="w-8 h-8 rounded-md bg-gray-300 overflow-hidden flex-shrink-0">
        {story && (story.thumbnailUrl || story.mediaUrl) && (
          <img src={story.thumbnailUrl || story.mediaUrl} alt="" className="w-full h-full object-cover" />
        )}
      </div>
      <p className={`text-xs italic ${isMine ? 'text-white/80' : 'text-gray-500'}`}>{label}{expiredSuffix}</p>
    </div>
  );
}

function PostShareCard({ isMine, post }: Readonly<{ isMine: boolean; post: any }>) {
  if (!post || post.isDeleted) {
    return (
      <div className={`rounded-lg px-2 py-1.5 mb-1.5 text-xs italic ${isMine ? 'bg-white/15 text-white/80' : 'bg-white text-gray-500'}`}>
        This post is no longer available
      </div>
    );
  }
  return (
    <Link
      to={`/posts/${post.id}`}
      className={`flex items-center gap-2 rounded-lg px-2 py-1.5 mb-1.5 ${isMine ? 'bg-white/15' : 'bg-white'}`}
    >
      <div className="w-10 h-10 rounded-md bg-gray-300 overflow-hidden flex-shrink-0">
        {post.thumbnailUrl && <img src={post.thumbnailUrl} alt="" className="w-full h-full object-cover" />}
      </div>
      <div className="min-w-0">
        <p className={`text-xs font-semibold ${isMine ? 'text-white' : 'text-gray-700'}`}>@{post.username}</p>
        {post.caption && (
          <p className={`text-xs truncate ${isMine ? 'text-white/80' : 'text-gray-500'}`}>{post.caption}</p>
        )}
      </div>
    </Link>
  );
}

function MessageBubble({
  msg, isMine, isEditingThis, editingText, setEditingText, startEditMessage, cancelEditMessage, saveEditMessage, removeMessage,
}: Readonly<{
  msg: any; isMine: boolean; isEditingThis: boolean; editingText: string;
  setEditingText: (v: string) => void; startEditMessage: (msg: any) => void;
  cancelEditMessage: () => void; saveEditMessage: () => void; removeMessage: (msg: any) => void;
}>) {
  return (
    <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-xs rounded-2xl px-4 py-2 text-sm ${isMine ? 'bg-brand-500 text-white' : 'bg-gray-100 text-gray-800'}`}>
        {msg.type === 'story_reply' && <StoryReplyTag isMine={isMine} story={msg.story} />}
        {msg.type === 'post_share' && <PostShareCard isMine={isMine} post={msg.sharedPost} />}
        {isEditingThis ? (
          <div className="flex items-center gap-1.5">
            <input
              value={editingText}
              onChange={e => setEditingText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { saveEditMessage(); }
                else if (e.key === 'Escape') { cancelEditMessage(); }
              }}
              className="flex-1 rounded-full px-2 py-1 text-xs text-gray-800"
            />
            <button onClick={saveEditMessage} className={isMine ? 'text-white' : 'text-brand-600'}><Check size={14} /></button>
            <button onClick={cancelEditMessage} className={isMine ? 'text-white/80' : 'text-gray-400'}><X size={14} /></button>
          </div>
        ) : (
          <p>{msg.content}</p>
        )}
        <div className={`flex items-center gap-2 mt-1 text-xs ${isMine ? 'text-brand-200' : 'text-gray-400'}`}>
          <span>{msg.createdAt ? formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true }) : ''}</span>
          {msg.isEdited && <span className="italic">edited</span>}
          {isMine && !isEditingThis && (
            <>
              <button onClick={() => startEditMessage(msg)} className="hover:text-white"><Pencil size={12} /></button>
              <button onClick={() => removeMessage(msg)} className="hover:text-white"><Trash2 size={12} /></button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MessagingPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const user = useAuthStore(s => s.user);
  const token = useAuthStore(s => s.accessToken);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [tab, setTab] = useState<'chats' | 'calls'>('chats');
  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  // Call state
  const [incomingCall, setIncomingCall] = useState<{ call: any; callerId: string } | null>(null);
  const [activeCall, setActiveCall] = useState<CallInfo | null>(null);
  const [muted, setMuted] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  // Signals/candidates that arrive before the peer connection (or its remote description) is ready get queued and replayed, instead of silently dropped
  const pendingSignalsRef = useRef<{ callId: string; from: string; signal: any }[]>([]);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  // Get conversations
  const { data: convData } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => messagingApi.getConversations(),
    select: r => r.data.data || [],
  });

  // Get messages for selected conversation
  const { data: msgData, isLoading } = useQuery({
    queryKey: ['messages', conversationId],
    queryFn: () => messagingApi.getMessages(conversationId!),
    select: r => r.data.data || [],
    enabled: !!conversationId,
  });

  useEffect(() => {
    if (msgData) setMessages(msgData);
  }, [msgData]);

  const startConversation = useMutation({
    mutationFn: (userId: string) => messagingApi.startConversation(userId),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      navigate(`/communications/${res.data.data.id}`);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Could not start conversation'),
  });

  const selectedConv = (convData || []).find((c: any) => c.id === conversationId);
  const otherUser = selectedConv?.other_user_id
    ? { id: selectedConv.other_user_id, username: selectedConv.other_username, avatarUrl: selectedConv.other_avatar_url }
    : null;

  const cleanupCall = () => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    localStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    pendingSignalsRef.current = [];
    pendingCandidatesRef.current = [];
    setActiveCall(null);
    setMuted(false);
  };

  const createPeerConnection = (targetUserId: string, callId: string) => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socketRef.current?.emit('call_signal', { callId, targetUserId, signal: { candidate: e.candidate } });
      }
    };
    pc.ontrack = (e) => {
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
    };
    pcRef.current = pc;
    return pc;
  };

  // Applies an sdp/candidate signal, queueing candidates that race ahead of the remote description
  const processSignal = async (pc: RTCPeerConnection, callId: string, from: string, signal: any) => {
    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      while (pendingCandidatesRef.current.length) {
        const candidate = pendingCandidatesRef.current.shift()!;
        try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch { /* ignore */ }
      }
      if (signal.sdp.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socketRef.current?.emit('call_signal', { callId, targetUserId: from, signal: { sdp: answer } });
      }
    } else if (signal.candidate) {
      if (pc.remoteDescription) {
        try { await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)); } catch { /* ignore */ }
      } else {
        pendingCandidatesRef.current.push(signal.candidate);
      }
    }
  };

  // Replays any call_signal messages that arrived before this peer connection existed
  const drainPendingSignals = async (pc: RTCPeerConnection) => {
    while (pendingSignalsRef.current.length) {
      const { callId, from, signal } = pendingSignalsRef.current.shift()!;
      await processSignal(pc, callId, from, signal);
    }
  };

  // WebSocket connection — persists across conversation changes so calls work app-wide
  useEffect(() => {
    if (!token) return;
    const socket = io('/ws', { path: '/ws/socket.io/', auth: { token }, transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('new_message', (msg) => {
      setMessages(prev => (msg.conversationId === conversationId ? [...prev, msg] : prev));
      qc.invalidateQueries({ queryKey: ['conversations'] });
    });

    socket.on('message_edited', (msg) => {
      setMessages(prev => prev.map(m => (m.id === msg.id ? msg : m)));
    });

    socket.on('message_deleted', ({ id }: { id: string }) => {
      setMessages(prev => prev.filter(m => m.id !== id));
    });

    socket.on('incoming_call', ({ call, callerId }) => {
      setIncomingCall({ call, callerId });
    });

    socket.on('call_initiated', ({ call }) => {
      setActiveCall(prev => (prev ? { ...prev, callId: call.id } : prev));
    });

    socket.on('call_accepted', async ({ call }) => {
      setActiveCall(prev => (prev ? { ...prev, status: 'connected' } : prev));
      const pc = createPeerConnection(call.calleeId, call.id);
      localStreamRef.current?.getTracks().forEach(t => pc.addTrack(t, localStreamRef.current!));
      await drainPendingSignals(pc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('call_signal', { callId: call.id, targetUserId: call.calleeId, signal: { sdp: offer } });
    });

    socket.on('call_declined', () => {
      toast.error('Call declined');
      cleanupCall();
    });

    socket.on('call_ended', () => {
      cleanupCall();
    });

    socket.on('call_signal', async ({ callId, from, signal }) => {
      const pc = pcRef.current;
      if (!pc) {
        // Our peer connection isn't created yet (e.g. call_accepted hasn't been processed) — replay once it exists
        pendingSignalsRef.current.push({ callId, from, signal });
        return;
      }
      await processSignal(pc, callId, from, signal);
    });

    return () => { socket.disconnect(); };
  }, [token]);

  // Join the active conversation's room whenever it changes
  useEffect(() => {
    if (conversationId) socketRef.current?.emit('join_conversation', { conversationId });
  }, [conversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = () => {
    if (!message.trim() || !socketRef.current || !conversationId) return;
    socketRef.current.emit('send_message', { conversationId, content: message });
    setMessage('');
  };

  const startEditMessage = (msg: any) => {
    setEditingMessageId(msg.id);
    setEditingText(msg.content);
  };

  const cancelEditMessage = () => {
    setEditingMessageId(null);
    setEditingText('');
  };

  const saveEditMessage = () => {
    const value = editingText.trim();
    if (!value || !editingMessageId) return;
    socketRef.current?.emit('edit_message', { messageId: editingMessageId, content: value });
    setEditingMessageId(null);
    setEditingText('');
  };

  const removeMessage = (msg: any) => {
    if (!confirm('Delete this message?')) return;
    socketRef.current?.emit('delete_message', { messageId: msg.id });
  };

  const startCall = async (type: 'voice' | 'video') => {
    if (!conversationId || !otherUser) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: type === 'video' });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      setActiveCall({ callId: '', peerId: otherUser.id, peerUsername: otherUser.username, peerAvatarUrl: otherUser.avatarUrl, type, status: 'calling' });
      socketRef.current?.emit('call_invite', { conversationId, calleeId: otherUser.id, type });
    } catch {
      toast.error('Camera/microphone access is required to start a call');
    }
  };

  const acceptIncomingCall = async () => {
    if (!incomingCall) return;
    const { call, callerId } = incomingCall;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: call.type === 'video' });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      const pc = createPeerConnection(callerId, call.id);
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      await drainPendingSignals(pc);
      setActiveCall({ callId: call.id, peerId: callerId, type: call.type, status: 'connected' });
      setIncomingCall(null);
      socketRef.current?.emit('call_accept', { callId: call.id });
    } catch {
      toast.error('Camera/microphone access is required to answer');
    }
  };

  const declineIncomingCall = () => {
    if (!incomingCall) return;
    socketRef.current?.emit('call_decline', { callId: incomingCall.call.id });
    setIncomingCall(null);
  };

  const endCall = () => {
    if (activeCall?.callId) socketRef.current?.emit('call_end', { callId: activeCall.callId });
    cleanupCall();
  };

  const toggleMute = () => {
    const audioTrack = localStreamRef.current?.getAudioTracks()[0];
    if (!audioTrack) return;
    audioTrack.enabled = !audioTrack.enabled;
    setMuted(!audioTrack.enabled);
  };

  let callStatusLabel = 'Connected';
  if (activeCall?.status === 'calling') callStatusLabel = 'Calling…';
  else if (activeCall?.status === 'ringing') callStatusLabel = 'Ringing…';

  return (
    <div className="flex h-[calc(100vh-3.5rem)] lg:h-screen relative">
      {/* Conversations sidebar */}
      <div className="w-72 border-r flex flex-col">
        <div className="p-4 border-b font-semibold">Communications</div>
        <FriendSearch onStartConversation={(id) => startConversation.mutate(id)} />
        <div className="flex border-b text-sm">
          <button onClick={() => setTab('chats')} className={`flex-1 py-2 font-medium ${tab === 'chats' ? 'text-brand-600 border-b-2 border-brand-500' : 'text-gray-400'}`}>Chats</button>
          <button onClick={() => setTab('calls')} className={`flex-1 py-2 font-medium ${tab === 'calls' ? 'text-brand-600 border-b-2 border-brand-500' : 'text-gray-400'}`}>Calls</button>
        </div>
        {tab === 'chats' ? (
          <div className="flex-1 overflow-y-auto">
            {(convData || []).map((conv: any) => (
              <a
                key={conv.id}
                href={`/communications/${conv.id}`}
                className={`block p-4 hover:bg-gray-50 border-b transition-colors ${conversationId === conv.id ? 'bg-brand-50' : ''}`}
              >
                <p className="font-medium text-sm truncate">{conv.name || (conv.other_username ? `@${conv.other_username}` : 'Direct Message')}</p>
                <p className="text-xs text-gray-500 truncate mt-0.5">{conv.last_message_preview || 'No messages yet'}</p>
              </a>
            ))}
          </div>
        ) : (
          <CallHistoryList />
        )}
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col">
        {!conversationId ? (
          <div className="flex-1 flex items-center justify-center text-gray-400">
            Select a conversation to start messaging
          </div>
        ) : (
          <>
            <div className="p-4 border-b flex items-center justify-between">
              <p className="font-medium text-sm">{otherUser ? `@${otherUser.username}` : selectedConv?.name || 'Conversation'}</p>
              <div className="flex gap-2">
                <button onClick={() => startCall('voice')} disabled={!otherUser || !!activeCall} className="p-2 rounded-full hover:bg-gray-100 text-brand-600 disabled:text-gray-300" title="Voice call">
                  <Phone size={18} />
                </button>
                <button onClick={() => startCall('video')} disabled={!otherUser || !!activeCall} className="p-2 rounded-full hover:bg-gray-100 text-brand-600 disabled:text-gray-300" title="Video call">
                  <Video size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {isLoading && <div className="flex justify-center"><Loader2 className="animate-spin text-brand-500" size={24} /></div>}
              {messages.map((msg: any) => (
                <MessageBubble
                  key={msg.id}
                  msg={msg}
                  isMine={msg.senderId === user?.id || msg.sender_id === user?.id}
                  isEditingThis={editingMessageId === msg.id}
                  editingText={editingText}
                  setEditingText={setEditingText}
                  startEditMessage={startEditMessage}
                  cancelEditMessage={cancelEditMessage}
                  saveEditMessage={saveEditMessage}
                  removeMessage={removeMessage}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="p-4 border-t flex gap-2">
              <input
                className="input flex-1"
                placeholder="Type a message…"
                value={message}
                onChange={e => setMessage(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              />
              <button onClick={sendMessage} className="btn-primary px-3">
                <Send size={16} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Incoming call banner */}
      {incomingCall && (
        <div className="absolute top-4 right-4 w-80 bg-white shadow-xl rounded-xl border p-4 z-50">
          <p className="font-medium text-sm">Incoming {incomingCall.call.type === 'video' ? 'video' : 'voice'} call</p>
          <div className="flex gap-2 mt-3">
            <button onClick={acceptIncomingCall} className="btn-primary flex-1 text-sm">Accept</button>
            <button onClick={declineIncomingCall} className="flex-1 text-sm border rounded-lg py-2 text-red-500 border-red-200 hover:bg-red-50">Decline</button>
          </div>
        </div>
      )}

      {/* Active call overlay */}
      {activeCall && (
        <div className="fixed inset-0 bg-black/80 z-50 flex flex-col items-center justify-center text-white">
          <p className="mb-2 text-sm text-gray-300">{callStatusLabel}</p>
          {activeCall.type === 'video' ? (
            <div className="relative w-full max-w-2xl aspect-video bg-gray-900 rounded-xl overflow-hidden">
              <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover">
                <track kind="captions" />
              </video>
              <video ref={localVideoRef} autoPlay playsInline muted className="absolute bottom-3 right-3 w-28 h-20 rounded-lg object-cover border border-white/30">
                <track kind="captions" />
              </video>
            </div>
          ) : (
            <div className="w-24 h-24 rounded-full bg-brand-500 flex items-center justify-center text-3xl font-semibold">
              {(activeCall.peerUsername || '?')[0]?.toUpperCase()}
              {/* No visible video for voice calls, but the remote stream still needs an element to play its audio track */}
              <video ref={remoteVideoRef} autoPlay playsInline className="hidden">
                <track kind="captions" />
              </video>
            </div>
          )}
          <div className="flex gap-4 mt-6">
            <button onClick={toggleMute} className="p-3 rounded-full bg-white/10 hover:bg-white/20">
              {muted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <button onClick={endCall} className="p-3 rounded-full bg-red-600 hover:bg-red-700">
              <PhoneOff size={20} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
