import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { notifApi, socialApi } from '../api';
import { Bell, CheckCheck, Loader2, Check, X, UserPlus } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';

export default function NotificationsPage() {
  const qc = useQueryClient();
  // Tracks actorIds we've already followed back this session, so the button can't be clicked twice
  const [followedBackIds, setFollowedBackIds] = useState<Set<string>>(new Set());

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notifApi.get({ limit: 50 }),
    select: r => r.data.data || [],
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });

  // Where tapping a notification should take the user, based on what it refers to
  const targetFor = (n: any): string | null => {
    if (n.entityType === 'Post' && n.entityId) return `/posts/${n.entityId}`;
    if (n.entityType === 'Order') return '/orders';
    if (n.entityType === 'Booking') return '/orders?tab=bookings';
    if (n.entityType === 'AdCampaign') return '/ads';
    if (n.entityType === 'SupportTicket') return '/support';
    if (n.entityType === 'Story') return '/stories';
    return null;
  };

  const openNotification = async (n: any) => {
    if (n.isRead) return;
    try {
      await notifApi.markRead(n.id);
      refresh();
    } catch { /* navigation still proceeds */ }
  };

  const markAll = async () => {
    await notifApi.markAllRead();
    refresh();
    toast.success('All marked as read');
  };

  const followBack = async (actorId: string) => {
    if (followedBackIds.has(actorId)) return;
    try {
      await socialApi.follow(actorId);
      setFollowedBackIds(prev => new Set(prev).add(actorId));
      toast.success('Following!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const acceptConnection = async (actorId: string) => {
    try {
      await socialApi.acceptConnectionRequest(actorId);
      toast.success('Connection accepted');
      refresh();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  const declineConnection = async (actorId: string) => {
    try {
      await socialApi.declineConnectionRequest(actorId);
      toast.success('Connection request declined');
      refresh();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Action failed');
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-6 px-4">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold flex items-center gap-2"><Bell size={24} /> Notifications</h1>
        <button onClick={markAll} className="btn-secondary text-sm flex items-center gap-1.5">
          <CheckCheck size={14} /> Mark all read
        </button>
      </div>

      {isLoading && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>}

      <div className="space-y-1">
        {(data || []).map((n: any) => (
          <div key={n.id} className={`card p-4 flex items-start gap-3 ${!n.isRead ? 'border-l-4 border-l-brand-500' : ''}`}>
            {n.actor?.avatarUrl ? (
              <img src={n.actor.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-brand-100 flex items-center justify-center flex-shrink-0">
                <Bell size={16} className="text-brand-600" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm">
                {n.actor?.username ? (
                  <Link to={`/profile/${n.actor.username}`} className="font-semibold hover:underline">
                    {n.actor.displayName}
                  </Link>
                ) : null}{n.actor?.username ? ' ' : ''}
                {n.actor?.username ? n.message : n.message.charAt(0).toUpperCase() + n.message.slice(1)}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {n.createdAt ? formatDistanceToNow(new Date(n.createdAt), { addSuffix: true }) : ''}
              </p>

              {targetFor(n) && (
                <Link
                  to={targetFor(n)!}
                  onClick={() => openNotification(n)}
                  className="text-xs text-brand-600 hover:underline mt-1 inline-block"
                >
                  View
                </Link>
              )}

              {n.type === 'follow' && n.actorId && (
                <button
                  onClick={() => followBack(n.actorId)}
                  disabled={followedBackIds.has(n.actorId)}
                  className="btn-secondary text-xs mt-2 inline-flex items-center gap-1 py-1 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <UserPlus size={12} /> {followedBackIds.has(n.actorId) ? 'Following' : 'Follow back'}
                </button>
              )}

              {n.type === 'connection_request' && n.actorId && (
                <div className="flex gap-2 mt-2">
                  <button onClick={() => acceptConnection(n.actorId)} className="btn-primary text-xs inline-flex items-center gap-1 py-1">
                    <Check size={12} /> Accept
                  </button>
                  <button onClick={() => declineConnection(n.actorId)} className="btn-secondary text-xs inline-flex items-center gap-1 py-1">
                    <X size={12} /> Decline
                  </button>
                </div>
              )}
            </div>
            {!n.isRead && <div className="w-2 h-2 rounded-full bg-brand-500 mt-1.5 flex-shrink-0" />}
          </div>
        ))}
        {!isLoading && (!data || data.length === 0) && (
          <div className="text-center py-12 text-gray-400">No notifications yet</div>
        )}
      </div>
    </div>
  );
}
