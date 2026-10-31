import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { growthApi } from '../../api/growth';

const MAX_PRODUCTS = 5;

// Lets the author attach products so viewers can buy from the post
export default function TagProductsInput({ selected, onChange }: Readonly<{ selected: string[]; onChange: (ids: string[]) => void }>) {
  const [open, setOpen] = useState(false);
  const { data } = useQuery({
    queryKey: ['growth', 'taggable'],
    queryFn: () => growthApi.taggable(),
    select: (r) => r.data.data as { own: any[]; programme: any[] },
    enabled: open,
  });

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((s) => s !== id));
    else if (selected.length < MAX_PRODUCTS) onChange([...selected, id]);
  };

  const row = (p: any, note?: string) => (
    <label key={p.id} className="flex items-center gap-2 text-sm py-1 cursor-pointer">
      <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
      <span className="flex-1 truncate">{p.name}</span>
      <span className="text-xs text-gray-500">${Number(p.price).toFixed(2)}{note ? ` · ${note}` : ''}</span>
    </label>
  );

  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-sm text-brand-600 inline-flex items-center gap-1.5">
        <ShoppingBag size={14} /> {open ? 'Hide products' : 'Add products to sell'}{selected.length > 0 && ` (${selected.length})`}
      </button>
      {open && (
        <div className="mt-2 border rounded-lg p-3 max-h-48 overflow-y-auto">
          {!data && <p className="text-xs text-gray-400">Loading…</p>}
          {data && data.own.length === 0 && data.programme.length === 0 && (
            <p className="text-xs text-gray-400">No products to tag yet. Open a store, or look for sellers with an affiliate programme.</p>
          )}
          {data && data.own.length > 0 && (
            <>
              <p className="text-xs font-semibold text-gray-500 mb-1">Your products</p>
              {data.own.map((p) => row(p))}
            </>
          )}
          {data && data.programme.length > 0 && (
            <>
              <p className="text-xs font-semibold text-gray-500 mt-2 mb-1">Earn commission on sales</p>
              {data.programme.map((p) => row(p, `${p.ratePercent}% commission`))}
            </>
          )}
          <p className="text-xs text-gray-400 mt-2">Up to {MAX_PRODUCTS} products.</p>
        </div>
      )}
    </div>
  );
}
