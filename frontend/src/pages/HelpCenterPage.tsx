import { useState } from 'react';
import { Link } from 'react-router-dom';
import { HelpCircle, LifeBuoy, Search, ChevronDown } from 'lucide-react';

const FAQ: Array<{ q: string; a: string }> = [
  { q: 'Where is my order?', a: 'Open Orders to see its status. Sellers move an order from paid to processing, shipped and delivered, and you get a notification at each step. If it has not moved for several days, message the seller from their store page.' },
  { q: 'How do I cancel or get a refund?', a: 'You can cancel an order from the Orders page until the seller starts processing it. A paid order is refunded automatically and any loyalty points you spent come back.' },
  { q: 'How do loyalty points work?', a: 'You earn 1 point for every $1 once an order is delivered. 100 points are worth $1 at checkout, up to half of an order. See Rewards for your balance, tier and badges.' },
  { q: 'What are flash deals?', a: 'Sellers set a lower price for a limited time. The price and countdown show on the product, and the Deals page lists everything running now.' },
  { q: 'How does the affiliate programme work?', a: 'Sellers choose a commission rate. Creators get a tracked link or tag the product in a post. When a buyer orders through it and the order is delivered, the creator earns the commission.' },
  { q: 'Why am I seeing this ad?', a: 'Ads match the location, age range and account type chosen by the advertiser. Use the Hide button on an ad to stop seeing it, and Pro members see no ads.' },
  { q: 'Can I download or delete my data?', a: 'Yes. Go to Settings, then Privacy and data sharing. You can download everything we hold about you or close your account. Open orders and money left in an ad wallet must be settled first.' },
  { q: 'How fast will support answer?', a: 'Pro members and business accounts are answered first, with a target of 4 hours. Everyone else has a target of 24 hours. These are targets we are working toward, not guarantees.' },
];

export default function HelpCenterPage() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const shown = FAQ.filter((f) => `${f.q} ${f.a}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="max-w-2xl mx-auto py-8 px-4 space-y-5">
      <h1 className="text-2xl font-bold flex items-center gap-2"><HelpCircle size={24} /> Help centre</h1>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-3 text-gray-400" />
        <input className="input pl-9" placeholder="Search help" aria-label="Search help" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="card divide-y">
        {shown.length === 0 && <p className="p-4 text-sm text-gray-500">No answer matches. Ask us below.</p>}
        {shown.map((f, i) => (
          <div key={f.q}>
            <button className="w-full p-4 flex items-center justify-between text-left font-medium text-sm" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              {f.q}<ChevronDown size={16} className={open === i ? 'rotate-180' : ''} />
            </button>
            {open === i && <p className="px-4 pb-4 text-sm text-gray-600">{f.a}</p>}
          </div>
        ))}
      </div>
      <div className="card p-5 flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold flex items-center gap-2"><LifeBuoy size={18} /> Still need help?</p>
          <p className="text-sm text-gray-500">Open a ticket and a person will reply.</p>
        </div>
        <Link to="/support" className="btn-primary">Contact support</Link>
      </div>
      <p className="text-xs text-gray-400 text-center space-x-3">
        <Link to="/terms" className="hover:underline">Terms</Link><Link to="/privacy-policy" className="hover:underline">Privacy policy</Link><Link to="/guidelines" className="hover:underline">Community guidelines</Link>
      </p>
    </div>
  );
}
