import { useEffect, useState } from 'react';
import { formatMoney, useLocaleStore } from '../../i18n';

export const isDealActive = (p: { dealPrice?: number | string | null; dealEndsAt?: string | null }, now = Date.now()) =>
  p.dealPrice != null && !!p.dealEndsAt && new Date(p.dealEndsAt).getTime() > now;

export const effectivePrice = (p: { price: number | string; dealPrice?: number | string | null; dealEndsAt?: string | null }) =>
  isDealActive(p) ? Number(p.dealPrice) : Number(p.price);

function timeLeft(endsAt: string, now: number) {
  const ms = new Date(endsAt).getTime() - now;
  if (ms <= 0) return 'ended';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${Math.max(mins, 1)} min left`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h ${mins % 60} min left`;
  return `${Math.floor(hours / 24)} days left`;
}

// Shows the live price, and the regular price struck through with a countdown while a flash deal runs
export function PriceTag({ product, className = '' }: Readonly<{ product: any; className?: string }>) {
  const [now, setNow] = useState(Date.now());
  const locale = useLocaleStore((s) => s.locale); // re-render when the language changes
  useEffect(() => {
    if (!isDealActive(product)) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [product]);

  if (!isDealActive(product, now)) {
    return <p className={`text-brand-600 font-bold text-sm ${className}`}>{formatMoney(product.price, 'USD', locale)}</p>;
  }
  const off = Math.round((1 - Number(product.dealPrice) / Number(product.price)) * 100);
  return (
    <div className={className}>
      <p className="font-bold text-sm text-red-600">
        {formatMoney(product.dealPrice, 'USD', locale)}{' '}
        <span className="text-xs text-gray-400 line-through font-normal">{formatMoney(product.price, 'USD', locale)}</span>{' '}
        <span className="text-xs bg-red-50 text-red-600 rounded px-1">-{off}%</span>
      </p>
      <p className="text-xs text-red-500">{timeLeft(product.dealEndsAt, now)}</p>
    </div>
  );
}
