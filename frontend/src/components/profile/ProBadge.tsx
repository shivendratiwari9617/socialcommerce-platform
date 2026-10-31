import { Crown } from 'lucide-react';

export const isPro = (user?: { proUntil?: string | null }) => !!user?.proUntil && new Date(user.proUntil).getTime() > Date.now();

// Full class names are written out so Tailwind keeps them in the build
export const PROFILE_THEMES: Record<string, { label: string; cover: string }> = {
  default: { label: 'Default', cover: 'bg-gradient-to-r from-brand-400 to-purple-400' },
  ocean: { label: 'Ocean', cover: 'bg-gradient-to-r from-sky-400 to-blue-600' },
  sunset: { label: 'Sunset', cover: 'bg-gradient-to-r from-orange-400 to-pink-500' },
  forest: { label: 'Forest', cover: 'bg-gradient-to-r from-emerald-400 to-green-700' },
  midnight: { label: 'Midnight', cover: 'bg-gradient-to-r from-slate-700 to-indigo-900' },
  rose: { label: 'Rose', cover: 'bg-gradient-to-r from-rose-300 to-pink-500' },
};

export function ProBadge({ className = '' }: Readonly<{ className?: string }>) {
  return (
    <span title="Pro member" className={`inline-flex items-center gap-1 text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded-full ${className}`}>
      <Crown size={11} /> Pro
    </span>
  );
}
