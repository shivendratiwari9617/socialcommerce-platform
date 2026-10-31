import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ShieldCheck, Loader2 } from 'lucide-react';
import { marketApi } from '../api/marketInsights';

export default function PrivacyPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['market', 'consent'], queryFn: () => marketApi.consent(), select: (r) => r.data.data });
  const { data: meta } = useQuery({ queryKey: ['market', 'meta'], queryFn: () => marketApi.meta(), select: (r) => r.data.data });

  const toggle = async () => {
    try {
      await marketApi.setConsent(!data.insightsSharing);
      await qc.invalidateQueries({ queryKey: ['market'] });
      toast.success(data.insightsSharing ? 'Sharing turned off' : 'Sharing turned on');
    } catch {
      toast.error('Could not save your choice');
    }
  };

  if (isLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand-500" size={28} /></div>;

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2"><ShieldCheck size={24} /> Privacy and data sharing</h1>

      <div className="card p-5 flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold">Include my activity in anonymised market reports</p>
          <p className="text-sm text-gray-500 mt-1">
            Off by default. You can change this at any time and it takes effect immediately.
          </p>
          {data?.insightsSharing && data.consentedAt && (
            <p className="text-xs text-gray-400 mt-2">You agreed on {new Date(data.consentedAt).toLocaleDateString()} (policy {data.consentedPolicyVersion}).</p>
          )}
        </div>
        <button
          role="switch"
          aria-checked={!!data?.insightsSharing}
          aria-label="Share anonymised activity"
          onClick={toggle}
          className={`relative shrink-0 w-12 h-7 rounded-full transition-colors ${data?.insightsSharing ? 'bg-brand-500' : 'bg-gray-300'}`}
        >
          <span className={`absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-transform ${data?.insightsSharing ? 'translate-x-5' : ''}`} />
        </button>
      </div>

      <div className="card p-5 space-y-4 text-sm text-gray-700">
        <h2 className="font-semibold text-base text-gray-900">How market reports work <span className="text-xs font-normal text-gray-400">(policy {meta?.policyVersion})</span></h2>
        <div>
          <p className="font-medium">What may be included, only if you opt in</p>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            <li>Hashtags on your public posts, counted together with other people&apos;s.</li>
            <li>If you run a business: the number and value of paid orders and confirmed bookings, grouped by your business category and city.</li>
          </ul>
        </div>
        <div>
          <p className="font-medium">What is never included</p>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            <li>Your name, username, email, messages, followers-only or private posts, or private accounts.</li>
            <li>Individual orders, buyers, addresses or payment details.</li>
          </ul>
        </div>
        <div>
          <p className="font-medium">How we protect you</p>
          <ul className="list-disc pl-5 mt-1 space-y-1">
            <li>Reports only show a group (a hashtag, a city, a category, a day) when at least {meta?.minGroupSize ?? 5} different people contributed to it. Smaller groups are hidden.</li>
            <li>Reports are built from current data. If you turn sharing off, you disappear from the next report straight away.</li>
            <li>Access is limited to business accounts and admins. Exports and API use are logged.</li>
          </ul>
        </div>
        <p className="text-gray-500">Your choice does not change how the rest of the app works for you.</p>
      </div>

      <Link to="/settings" className="text-sm text-brand-600 underline">Back to settings</Link>
    </div>
  );
}
