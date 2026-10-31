import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { moderationApi } from '../../api';
import { Flag, Loader2, Check, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';

export default function ModerationQueuePage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['moderation', 'queue'],
    queryFn: () => moderationApi.getQueue({ limit: 20 }),
    select: r => r.data.data || [],
  });

  const review = async (id: string, status: string) => {
    try {
      await moderationApi.reviewReport(id, { status });
      toast.success(`Report ${status}`);
      qc.invalidateQueries({ queryKey: ['moderation'] });
    } catch {
      toast.error('Action failed');
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-6 px-4">
      <h1 className="text-2xl font-bold mb-6 flex items-center gap-2"><Flag size={24} /> Moderation Queue</h1>
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>
      ) : (
        <div className="space-y-3">
          {(data || []).map((report: any) => (
            <div key={report.id} className="card p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-medium bg-red-50 text-red-700 px-2 py-0.5 rounded-full">{report.reason}</span>
                    <span className="text-xs text-gray-400">{report.entity_type} · score {(report.auto_flag_score * 100).toFixed(0)}%</span>
                  </div>
                  <p className="text-sm text-gray-600">{report.description || 'No description'}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    {report.created_at ? formatDistanceToNow(new Date(report.created_at), { addSuffix: true }) : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => review(report.id, 'actioned')} className="w-8 h-8 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center"><X size={14} /></button>
                  <button onClick={() => review(report.id, 'dismissed')} className="w-8 h-8 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 flex items-center justify-center"><Check size={14} /></button>
                </div>
              </div>
            </div>
          ))}
          {!isLoading && (!data || data.length === 0) && (
            <div className="text-center py-12 text-gray-400">Queue is clear 🎉</div>
          )}
        </div>
      )}
    </div>
  );
}
