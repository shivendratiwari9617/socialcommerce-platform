import { useQuery } from '@tanstack/react-query';
import { commerceApi } from '../../api';
import { ShoppingBag, Loader2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

const statusColors: Record<string, string> = {
  pending: 'bg-yellow-50 text-yellow-700',
  paid: 'bg-green-50 text-green-700',
  processing: 'bg-blue-50 text-blue-700',
  shipped: 'bg-purple-50 text-purple-700',
  delivered: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-red-50 text-red-700',
};

export default function OrdersPage() {
  const { data: orders, isLoading } = useQuery({
    queryKey: ['orders', 'me'],
    queryFn: () => commerceApi.getMyOrders({ limit: 30 }),
    select: r => r.data.data || [],
  });

  return (
    <div className="max-w-2xl mx-auto py-6 px-4">
      <h1 className="text-2xl font-bold mb-6 flex items-center gap-2"><ShoppingBag size={24} /> Orders</h1>
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>
      ) : (orders || []).length === 0 ? (
        <div className="text-center py-12 text-gray-400">No orders yet</div>
      ) : (
        <div className="space-y-3">
          {(orders || []).map((order: any) => (
            <div key={order.id} className="card p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-gray-400">#{order.id.slice(0, 8)}</span>
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusColors[order.status] || 'bg-gray-100 text-gray-600'}`}>
                  {order.status}
                </span>
              </div>
              {(order.items || []).map((item: any, i: number) => (
                <p key={i} className="text-sm">{item.name} × {item.quantity}</p>
              ))}
              <div className="flex justify-between items-center mt-2">
                <span className="text-xs text-gray-400">
                  {order.created_at ? formatDistanceToNow(new Date(order.created_at), { addSuffix: true }) : ''}
                </span>
                <span className="font-bold">${parseFloat(order.total_amount).toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
