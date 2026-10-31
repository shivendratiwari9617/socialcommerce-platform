import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, X, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { adsApi } from '../../api/ads';

interface Ad {
  impressionId: string;
  campaignId: string;
  headline: string;
  body: string | null;
  imageUrl: string | null;
  ctaLabel: string;
  destinationUrl: string;
  advertiser: { username: string; displayName: string; avatarUrl: string | null } | null;
  reason: string;
}

// Shows one ad in a feed. The view is only reported once the card is actually on screen.
export default function SponsoredCard({ placement }: Readonly<{ placement: 'home' | 'discover' }>) {
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const reported = useRef(false);
  const [hidden, setHidden] = useState(false);
  const [showWhy, setShowWhy] = useState(false);

  const { data: ad } = useQuery({
    queryKey: ['ads', 'serve', placement],
    queryFn: () => adsApi.serve(placement),
    select: (r) => (r.data.data?.ad ?? null) as Ad | null,
    staleTime: 5 * 60_000,
    retry: false,
  });

  useEffect(() => {
    if (!ad || !ref.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !reported.current) {
        reported.current = true;
        adsApi.view(ad.impressionId).catch(() => undefined);
        observer.disconnect();
      }
    }, { threshold: 0.5 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ad]);

  if (!ad || hidden) return null;

  const open = async () => {
    try {
      // The server records and bills the click, then tells us where to go
      const { data } = await adsApi.click(ad.impressionId);
      const url: string = data.data.destinationUrl;
      if (url.startsWith('/')) navigate(url);
      else window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('This ad is no longer available');
    }
  };

  const hide = async () => {
    setHidden(true);
    adsApi.hide(ad.campaignId).catch(() => undefined);
    toast.success('Ad hidden');
  };

  return (
    <div ref={ref} className="card overflow-hidden" data-testid="sponsored-card">
      <div className="flex items-center gap-2 px-4 pt-3 text-xs text-gray-500">
        <Megaphone size={12} />
        <span className="font-semibold">Sponsored</span>
        {ad.advertiser && <span>· {ad.advertiser.displayName}</span>}
        <span className="ml-auto flex items-center gap-2">
          <button onClick={() => setShowWhy((v) => !v)} aria-label="Why am I seeing this ad?" className="hover:text-gray-700"><Info size={14} /></button>
          <button onClick={hide} aria-label="Hide this ad" className="hover:text-gray-700"><X size={14} /></button>
        </span>
      </div>
      {showWhy && <p className="mx-4 mt-2 text-xs bg-gray-50 rounded-lg p-2 text-gray-600">{ad.reason}</p>}
      {ad.imageUrl && <img src={ad.imageUrl} alt="" className="w-full max-h-72 object-cover mt-3" />}
      <div className="p-4">
        <p className="font-semibold">{ad.headline}</p>
        {ad.body && <p className="text-sm text-gray-600 mt-1">{ad.body}</p>}
        <button onClick={open} className="btn-primary text-sm mt-3">{ad.ctaLabel}</button>
        <Link to="/pro" className="block text-xs text-gray-400 hover:underline mt-2">Go ad-free with Pro</Link>
      </div>
    </div>
  );
}
