import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Loader2, Plus, X, Package, ClipboardList, CalendarClock, ExternalLink, Tag } from 'lucide-react';
import { format } from 'date-fns';
import { businessApi, commerceApi } from '../../api';
import SellerGrowthPanel from './SellerGrowthPanel';

const ORDER_ACTIONS: Record<string, { label: string; status: string; danger?: boolean }[]> = {
  paid: [{ label: 'Start processing', status: 'processing' }, { label: 'Cancel and refund', status: 'cancelled', danger: true }],
  processing: [{ label: 'Mark shipped', status: 'shipped' }, { label: 'Cancel and refund', status: 'cancelled', danger: true }],
  shipped: [{ label: 'Mark delivered', status: 'delivered' }],
};
const BOOKING_ACTIONS: Record<string, { label: string; status: string; danger?: boolean }[]> = {
  pending: [{ label: 'Confirm', status: 'confirmed' }, { label: 'Decline', status: 'cancelled', danger: true }],
  confirmed: [{ label: 'Complete', status: 'completed' }, { label: 'No-show', status: 'no_show', danger: true }, { label: 'Cancel', status: 'cancelled', danger: true }],
};
const STATUS_STYLE: Record<string, string> = {
  paid: 'bg-green-50 text-green-700', processing: 'bg-blue-50 text-blue-700', shipped: 'bg-purple-50 text-purple-700',
  delivered: 'bg-emerald-50 text-emerald-700', cancelled: 'bg-red-50 text-red-700', refunded: 'bg-red-50 text-red-700',
  pending: 'bg-yellow-50 text-yellow-700', confirmed: 'bg-blue-50 text-blue-700', completed: 'bg-emerald-50 text-emerald-700',
  no_show: 'bg-gray-100 text-gray-600', active: 'bg-green-50 text-green-700', draft: 'bg-gray-100 text-gray-600',
  out_of_stock: 'bg-amber-50 text-amber-700',
};

const errorText = (err: any, fallback: string) => {
  const msg = err.response?.data?.message;
  return Array.isArray(msg) ? msg[0] : msg || fallback;
};

function StatusBadge({ status }: Readonly<{ status: string }>) {
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_STYLE[status] || 'bg-gray-100 text-gray-600'}`}>{status.replace('_', ' ')}</span>;
}

function ProductModal({ bizId, product, onClose, onSaved }: Readonly<{ bizId: string; product: any | null; onClose: () => void; onSaved: () => void }>) {
  const editing = !!product;
  const [form, setForm] = useState({
    name: product?.name ?? '', description: product?.description ?? '', type: product?.type ?? 'physical',
    price: product ? String(Number(product.price)) : '', stockQuantity: product?.stockQuantity != null ? String(product.stockQuantity) : '',
    status: product?.status ?? 'active',
  });
  const files = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    const price = Number(form.price);
    if (form.name.trim().length < 2) return toast.error('Enter a product name');
    if (!Number.isFinite(price) || price < 0.5) return toast.error('Price must be at least $0.50');
    setSaving(true);
    try {
      if (editing) {
        await businessApi.updateProduct(product.id, {
          name: form.name, description: form.description, price,
          ...(form.stockQuantity !== '' ? { stockQuantity: Number(form.stockQuantity) } : {}),
          status: form.status,
        });
      } else {
        const fd = new FormData();
        fd.append('name', form.name);
        if (form.description) fd.append('description', form.description);
        fd.append('type', form.type);
        fd.append('price', String(price));
        if (form.type !== 'service' && form.stockQuantity !== '') fd.append('stockQuantity', form.stockQuantity);
        Array.from(files.current?.files ?? []).forEach((f) => fd.append('images', f));
        await businessApi.createProduct(bizId, fd);
      }
      toast.success(editing ? 'Product updated' : 'Product added');
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(errorText(err, 'Could not save the product'));
    } finally {
      setSaving(false);
    }
  };

  const isService = form.type === 'service';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{editing ? 'Edit product' : 'Add product or service'}</h2>
          <button onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <div>
          <label htmlFor="p-name" className="block text-sm font-medium mb-1">Name</label>
          <input id="p-name" className="input" value={form.name} onChange={set('name')} maxLength={255} />
        </div>
        <div>
          <label htmlFor="p-desc" className="block text-sm font-medium mb-1">Description</label>
          <textarea id="p-desc" className="input resize-none" rows={3} value={form.description} onChange={set('description')} maxLength={5000} />
        </div>
        {!editing && (
          <div>
            <label htmlFor="p-type" className="block text-sm font-medium mb-1">Type</label>
            <select id="p-type" className="input" value={form.type} onChange={set('type')}>
              <option value="physical">Physical product</option>
              <option value="digital">Digital product</option>
              <option value="service">Bookable service</option>
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="p-price" className="block text-sm font-medium mb-1">Price (USD)</label>
            <input id="p-price" type="number" min="0.5" step="0.01" className="input" value={form.price} onChange={set('price')} />
          </div>
          {!isService && (
            <div>
              <label htmlFor="p-stock" className="block text-sm font-medium mb-1">Stock</label>
              <input id="p-stock" type="number" min="0" step="1" className="input" placeholder="Unlimited" value={form.stockQuantity} onChange={set('stockQuantity')} />
            </div>
          )}
        </div>
        {editing && (
          <div>
            <label htmlFor="p-status" className="block text-sm font-medium mb-1">Status</label>
            <select id="p-status" className="input" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="draft">Draft (hidden)</option>
              <option value="out_of_stock">Out of stock</option>
            </select>
          </div>
        )}
        {!editing && (
          <div>
            <label htmlFor="p-images" className="block text-sm font-medium mb-1">Images</label>
            <input id="p-images" ref={files} type="file" accept="image/*" multiple className="text-sm" />
          </div>
        )}
        <button onClick={save} disabled={saving} className="btn-primary w-full">{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}

export default function SellerDashboardPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'products' | 'orders' | 'bookings' | 'growth'>('products');
  const [modal, setModal] = useState<{ product: any | null } | null>(null);

  const { data: biz, isLoading: bizLoading, isError } = useQuery({
    queryKey: ['business', 'mine'],
    queryFn: () => businessApi.getMyProfile(),
    select: (r) => r.data.data,
    retry: false,
  });
  const bizId = biz?.id as string | undefined;

  const products = useQuery({
    queryKey: ['seller', 'products', bizId],
    queryFn: () => businessApi.getProductsForOwner(bizId!, { limit: 100 }),
    select: (r) => r.data.data || [],
    enabled: !!bizId && tab === 'products',
  });
  const orders = useQuery({
    queryKey: ['seller', 'orders', bizId],
    queryFn: () => commerceApi.getBusinessOrders(bizId!, { limit: 50 }),
    select: (r) => r.data.data || [],
    enabled: !!bizId && tab === 'orders',
  });
  const bookings = useQuery({
    queryKey: ['seller', 'bookings', bizId],
    queryFn: () => commerceApi.getBusinessBookings(bizId!, { limit: 50 }),
    select: (r) => r.data.data || [],
    enabled: !!bizId && tab === 'bookings',
  });

  const act = async (fn: () => Promise<unknown>, key: string, ok: string) => {
    try {
      await fn();
      toast.success(ok);
      qc.invalidateQueries({ queryKey: ['seller', key] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
    } catch (err: any) {
      toast.error(errorText(err, 'Action failed'));
    }
  };

  if (bizLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;
  if (isError || !biz) {
    return (
      <div className="max-w-md mx-auto py-16 px-4 text-center">
        <h1 className="text-xl font-bold mb-2">You do not have a store yet</h1>
        <p className="text-gray-500 text-sm mb-4">Open one to sell products and take bookings.</p>
        <Link to="/business/setup" className="btn-primary inline-block">Open your store</Link>
      </div>
    );
  }

  const tabs = [
    { key: 'products', label: 'Products', icon: Package },
    { key: 'orders', label: 'Orders', icon: ClipboardList },
    { key: 'bookings', label: 'Bookings', icon: CalendarClock },
    { key: 'growth', label: 'Deals & affiliates', icon: Tag },
  ] as const;

  return (
    <div className="max-w-3xl mx-auto py-6 px-4">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold">{biz.businessName}</h1>
          <p className="text-sm text-gray-500">Seller dashboard</p>
        </div>
        <div className="flex gap-2">
          <Link to={`/storefront/${biz.id}`} className="btn-secondary text-sm inline-flex items-center gap-1"><ExternalLink size={14} /> View store</Link>
          <Link to="/analytics" className="btn-secondary text-sm">Analytics</Link>
        </div>
      </div>

      <div className="flex gap-1 border-b mb-4">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === key ? 'border-brand-500 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'growth' && <SellerGrowthPanel bizId={biz.id} />}

      {tab === 'products' && (
        <div className="space-y-3">
          <button onClick={() => setModal({ product: null })} className="btn-primary text-sm inline-flex items-center gap-1"><Plus size={14} /> Add product or service</button>
          {products.isLoading && <Loader2 className="animate-spin text-brand-500" size={24} />}
          {!products.isLoading && (products.data || []).length === 0 && <p className="text-gray-400 text-sm py-6 text-center">No products yet. Add your first one.</p>}
          {(products.data || []).map((p: any) => (
            <div key={p.id} className="card p-4 flex items-center gap-3">
              <div className="w-14 h-14 rounded-lg bg-gray-100 overflow-hidden flex-shrink-0">
                {p.images?.[0] && <img src={p.images[0]} alt="" className="w-full h-full object-cover" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{p.name}</p>
                <p className="text-xs text-gray-500">
                  ${Number(p.price).toFixed(2)} · {p.type}{p.type !== 'service' && ` · ${p.stockQuantity === null ? 'unlimited stock' : `${p.stockQuantity} in stock`}`}
                </p>
              </div>
              <StatusBadge status={p.status} />
              <button onClick={() => setModal({ product: p })} className="btn-secondary text-xs py-1">Edit</button>
              <button
                onClick={() => window.confirm(`Archive "${p.name}"? Past orders are kept.`) && act(() => businessApi.archiveProduct(p.id), 'products', 'Product archived')}
                className="text-xs text-red-600 hover:underline"
              >
                Archive
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.isLoading && <Loader2 className="animate-spin text-brand-500" size={24} />}
          {!orders.isLoading && (orders.data || []).length === 0 && <p className="text-gray-400 text-sm py-6 text-center">No paid orders yet.</p>}
          {(orders.data || []).map((o: any) => (
            <div key={o.id} className="card p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-gray-400">#{o.id.slice(0, 8)} · {o.customer?.displayName || 'Customer'}</span>
                <StatusBadge status={o.status} />
              </div>
              {(o.items || []).map((i: any) => <p key={i.productId} className="text-sm">{i.name} × {i.quantity}</p>)}
              {o.shippingAddress && (
                <p className="text-xs text-gray-500 mt-1">
                  Ship to: {o.shippingAddress.fullName}, {o.shippingAddress.line1}, {o.shippingAddress.city} {o.shippingAddress.postalCode}, {o.shippingAddress.country}
                </p>
              )}
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-gray-500">
                  Total ${Number(o.totalAmount).toFixed(2)} · fee ${Number(o.platformFee).toFixed(2)} · <strong>you receive ${Number(o.sellerAmount).toFixed(2)}</strong>
                </span>
                <div className="flex gap-2">
                  {(ORDER_ACTIONS[o.status] || []).map((a) => (
                    <button
                      key={a.status}
                      onClick={() => act(() => commerceApi.updateOrderStatus(o.id, a.status), 'orders', 'Order updated')}
                      className={`text-xs py-1 px-2 rounded-lg border ${a.danger ? 'border-red-200 text-red-600 hover:bg-red-50' : 'btn-primary'}`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'bookings' && (
        <div className="space-y-3">
          {bookings.isLoading && <Loader2 className="animate-spin text-brand-500" size={24} />}
          {!bookings.isLoading && (bookings.data || []).length === 0 && <p className="text-gray-400 text-sm py-6 text-center">No bookings yet.</p>}
          {(bookings.data || []).map((b: any) => (
            <div key={b.id} className="card p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium">{b.product?.name || 'Service'} · {b.customer?.displayName || 'Customer'}</span>
                <StatusBadge status={b.status} />
              </div>
              <p className="text-xs text-gray-500">{format(new Date(b.scheduledAt), 'EEE d MMM yyyy, h:mm a')} · ${Number(b.amount).toFixed(2)}</p>
              {b.notes && <p className="text-xs text-gray-500 mt-1">Note: {b.notes}</p>}
              <div className="flex gap-2 mt-2">
                {(BOOKING_ACTIONS[b.status] || []).map((a) => (
                  <button
                    key={a.status}
                    onClick={() => act(() => commerceApi.updateBookingStatus(b.id, a.status), 'bookings', 'Booking updated')}
                    className={`text-xs py-1 px-2 rounded-lg border ${a.danger ? 'border-red-200 text-red-600 hover:bg-red-50' : 'btn-primary'}`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {modal && (
        <ProductModal
          bizId={biz.id}
          product={modal.product}
          onClose={() => setModal(null)}
          onSaved={() => qc.invalidateQueries({ queryKey: ['seller', 'products'] })}
        />
      )}
    </div>
  );
}
