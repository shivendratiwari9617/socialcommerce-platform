import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { format, formatDistanceToNow } from 'date-fns';
import { ShoppingBag, Loader2 } from 'lucide-react';
import { commerceApi } from '../../api';

const STATUS_STYLE: Record<string, string> = {
  payment_pending: 'bg-yellow-50 text-yellow-700', paid: 'bg-green-50 text-green-700', processing: 'bg-blue-50 text-blue-700',
  shipped: 'bg-purple-50 text-purple-700', delivered: 'bg-emerald-50 text-emerald-700', cancelled: 'bg-red-50 text-red-700',
  refunded: 'bg-red-50 text-red-700', pending: 'bg-yellow-50 text-yellow-700', confirmed: 'bg-blue-50 text-blue-700',
  completed: 'bg-emerald-50 text-emerald-700', no_show: 'bg-gray-100 text-gray-600',
};

function Badge({ status }: Readonly<{ status: string }>) {
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[status] || 'bg-gray-100 text-gray-600'}`}>{status.replace('_', ' ')}</span>;
}

export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'bookings' ? 'bookings' : 'orders';
  const qc = useQueryClient();

  const orders = useQuery({
    queryKey: ['orders', 'me'],
    queryFn: () => commerceApi.getMyOrders({ limit: 30 }),
    select: (r) => r.data.data || [],
    enabled: tab === 'orders',
  });
  const bookings = useQuery({
    queryKey: ['bookings', 'me'],
    queryFn: () => commerceApi.getMyBookings({ limit: 30 }),
    select: (r) => r.data.data || [],
    enabled: tab === 'bookings',
  });

  const cancel = async (fn: () => Promise<unknown>, key: string, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      qc.invalidateQueries({ queryKey: [key] });
    } catch (err: any) {
      const msg = err.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not cancel');
    }
  };

  const loading = tab === 'orders' ? orders.isLoading : bookings.isLoading;

  return (
    <div className="max-w-2xl mx-auto py-6 px-4">
      <h1 className="text-2xl font-bold mb-4 flex items-center gap-2"><ShoppingBag size={24} /> Orders</h1>
      <div className="flex gap-1 border-b mb-4">
        {(['orders', 'bookings'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setParams(t === 'orders' ? {} : { tab: t })}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px capitalize ${tab === t ? 'border-brand-500 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading && <div className="flex justify-center py-12"><Loader2 className="animate-spin text-brand-500" size={28} /></div>}

      {tab === 'orders' && !loading && (
        (orders.data || []).length === 0 ? (
          <div className="text-center py-12 text-gray-400">No orders yet</div>
        ) : (
          <div className="space-y-3">
            {(orders.data || []).map((order: any) => (
              <div key={order.id} className="card p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-gray-400">
                    #{order.id.slice(0, 8)}
                    {order.business && <> · <Link to={`/storefront/${order.businessId}`} className="text-brand-600 hover:underline">{order.business.businessName}</Link></>}
                  </span>
                  <Badge status={order.status} />
                </div>
                {(order.items || []).map((item: any) => <p key={item.productId} className="text-sm">{item.name} × {item.quantity}</p>)}
                <div className="flex justify-between items-center mt-2">
                  <span className="text-xs text-gray-400">{order.createdAt ? formatDistanceToNow(new Date(order.createdAt), { addSuffix: true }) : ''}</span>
                  <span className="font-bold">${Number(order.totalAmount).toFixed(2)}</span>
                </div>
                {['paid', 'payment_pending'].includes(order.status) && (
                  <button
                    onClick={() => window.confirm('Cancel this order?') && cancel(() => commerceApi.updateOrderStatus(order.id, 'cancelled'), 'orders', order.status === 'paid' ? 'Order cancelled and refunded' : 'Order cancelled')}
                    className="text-xs text-red-600 hover:underline mt-2"
                  >
                    Cancel order
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'bookings' && !loading && (
        (bookings.data || []).length === 0 ? (
          <div className="text-center py-12 text-gray-400">No bookings yet</div>
        ) : (
          <div className="space-y-3">
            {(bookings.data || []).map((b: any) => (
              <div key={b.id} className="card p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium">{b.product?.name || 'Service'}</span>
                  <Badge status={b.status} />
                </div>
                <p className="text-xs text-gray-500">
                  {format(new Date(b.scheduledAt), 'EEE d MMM yyyy, h:mm a')}
                  {b.business && <> · <Link to={`/storefront/${b.businessId}`} className="text-brand-600 hover:underline">{b.business.businessName}</Link></>}
                  {' '}· ${Number(b.amount).toFixed(2)}
                </p>
                {['pending', 'confirmed'].includes(b.status) && (
                  <button
                    onClick={() => window.confirm('Cancel this booking?') && cancel(() => commerceApi.updateBookingStatus(b.id, 'cancelled'), 'bookings', 'Booking cancelled')}
                    className="text-xs text-red-600 hover:underline mt-2"
                  >
                    Cancel booking
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
