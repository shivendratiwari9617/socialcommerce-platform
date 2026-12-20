import { Link } from 'react-router-dom';

type Doc = 'terms' | 'privacy' | 'guidelines';

const DOCS: Record<Doc, { title: string; sections: Array<{ h: string; p: string[] }> }> = {
  terms: {
    title: 'Terms of Service',
    sections: [
      { h: 'Using the service', p: ['You must be at least 13 years old, give accurate details when you sign up, and keep your password private. You are responsible for what happens under your account.'] },
      { h: 'Your content', p: ['You own what you post. By posting you let us store it, show it to the audience you choose, and make copies needed to run the service. Do not post content you do not have the right to share.'] },
      { h: 'Buying and selling', p: ['Sellers are responsible for their listings, prices, stock, delivery and refunds. The platform charges a commission on sales, bookings and tips, shown before you pay. Affiliate commissions and loyalty points follow the rules shown in the app.'] },
      { h: 'Ads and subscriptions', p: ['Advertisers pay from a prepaid balance and their ads are reviewed before they run. Pro subscriptions renew until cancelled and can be cancelled at any time.'] },
      { h: 'Ending your account', p: ['You can close your account from Settings, Privacy and data sharing. We may suspend accounts that break these terms or the community guidelines.'] },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    sections: [
      { h: 'What we collect', p: ['Details you give us (name, email, profile, posts, messages, orders), and technical data needed to run and secure the service (such as your IP address in audit records).'] },
      { h: 'How we use it', p: ['To run your account, show your content, process orders, keep the service safe, and, only if you opt in, to include your activity in anonymised market reports that always combine several people.'] },
      { h: 'Your choices', p: ['You can download everything we hold about you and close your account from Settings, Privacy and data sharing. Order and payment records are kept without your name where the law requires it.'] },
      { h: 'Cookies and storage', p: ['We use your browser storage only to keep you signed in, remember your cart and language, and speed up the app. We do not use advertising or tracking cookies.'] },
      { h: 'Contact', p: ['Questions about your data: open a ticket from the Help page.'] },
    ],
  },
  guidelines: {
    title: 'Community Guidelines',
    sections: [
      { h: 'Be respectful', p: ['No harassment, hate, threats or sexual content involving minors. Targeting people for who they are is not allowed.'] },
      { h: 'Be honest', p: ['No scams, fake listings, misleading ads, counterfeit goods or spam. Sellers must deliver what they describe.'] },
      { h: 'Keep it safe', p: ['Do not share other people\u2019s private information. Report content that breaks these rules and our moderators will review it.'] },
      { h: 'What happens next', p: ['Content that breaks the rules can be removed, and repeated or serious breaches can lead to suspension.'] },
    ],
  },
};

export default function LegalPage({ doc }: Readonly<{ doc: Doc }>) {
  const { title, sections } = DOCS[doc];
  return (
    <div className="min-h-screen bg-gray-50 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-2xl font-bold text-brand-600">SocialCommerce</Link>
          <nav className="text-sm space-x-4">
            <Link to="/terms" className="text-brand-600 hover:underline">Terms</Link>
            <Link to="/privacy-policy" className="text-brand-600 hover:underline">Privacy</Link>
            <Link to="/guidelines" className="text-brand-600 hover:underline">Guidelines</Link>
          </nav>
        </div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-xs bg-amber-50 text-amber-800 rounded-lg p-3">Draft for local testing. This text has not been reviewed by a lawyer and must be before the service is opened to the public.</p>
        {sections.map((s) => (
          <section key={s.h} className="card p-5">
            <h2 className="font-semibold mb-2">{s.h}</h2>
            {s.p.map((para) => <p key={para} className="text-sm text-gray-700">{para}</p>)}
          </section>
        ))}
      </div>
    </div>
  );
}
