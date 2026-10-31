import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { socialApi } from '../api';
import toast from 'react-hot-toast';
import { ArrowLeft, Loader2, Check, X } from 'lucide-react';

export default function ConnectionRequestsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['social', 'connection-requests'],
    queryFn: () => socialApi.getConnectionRequests({ page: 1, limit: 50 }),
    select: (res) => res.data.data ?? [],
  });

  const requests = (data || []) as any[];

  const accept = async (userId: string) => {
    try {
      await socialApi.acceptConnectionRequest(userId);
      toast.success('Connection accepted');
      qc.invalidateQueries({ queryKey: ['social', 'connection-requests'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to accept request');
    }
  };

  const decline = async (userId: string) => {
    try {
      await socialApi.declineConnectionRequest(userId);
      toast.success('Connection request declined');
      qc.invalidateQueries({ queryKey: ['social', 'connection-requests'] });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to decline request');
    }
  };

  let content: JSX.Element;
  if (isLoading) {
    content = <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  } else if (requests.length === 0) {
    content = <div className="card p-8 text-center text-gray-500">No pending connection requests.</div>;
  } else {
    content = (
      <div className="card divide-y divide-gray-100">
        {requests.map((user: any) => (
          <div key={user.id} className="flex items-center gap-3 p-4">
            <div className="w-11 h-11 rounded-full bg-brand-100 flex items-center justify-center overflow-hidden flex-shrink-0">
              {user.avatarUrl
                ? <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
                : <span className="font-bold text-brand-600">{user.displayName?.[0]}</span>}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{user.displayName}</p>
              <p className="text-sm text-gray-500 truncate">@{user.username}</p>
            </div>
            <button onClick={() => accept(user.id)} className="w-9 h-9 flex items-center justify-center rounded-full bg-brand-600 text-white hover:bg-brand-700">
              <Check size={16} />
            </button>
            <button onClick={() => decline(user.id)} className="w-9 h-9 flex items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200">
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-6 px-4">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-700"><ArrowLeft size={20} /></button>
        <h1 className="text-2xl font-bold">Connection requests</h1>
      </div>

      {content}
    </div>
  );
}
