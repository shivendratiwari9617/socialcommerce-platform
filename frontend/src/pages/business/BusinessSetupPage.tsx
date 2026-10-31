import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Store } from 'lucide-react';
import { businessApi } from '../../api';

const CATEGORIES = ['retail', 'food_beverage', 'fashion', 'beauty', 'fitness', 'education', 'services', 'art_craft', 'technology', 'healthcare', 'other'];

export default function BusinessSetupPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ businessName: '', category: 'retail', description: '', city: '', country: '', phone: '', address: '' });
  const [submitting, setSubmitting] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.businessName.trim().length < 2) return toast.error('Enter your business name');
    setSubmitting(true);
    try {
      // Empty optional fields are left out so the server only validates what was filled in
      const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v.trim() !== ''));
      await businessApi.createProfile(body);
      toast.success('Your store is ready');
      navigate('/seller');
    } catch (err: any) {
      if (err.response?.status === 409) {
        navigate('/seller');
        return;
      }
      const msg = err.response?.data?.message;
      toast.error(Array.isArray(msg) ? msg[0] : msg || 'Could not create your store');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto py-8 px-4">
      <div className="text-center mb-6">
        <Store size={40} className="mx-auto text-brand-500 mb-2" />
        <h1 className="text-2xl font-bold">Open your store</h1>
        <p className="text-gray-500 text-sm mt-1">Sell products and take bookings. The platform keeps a small commission on each sale.</p>
      </div>
      <form onSubmit={submit} className="card p-6 space-y-4">
        <div>
          <label htmlFor="biz-name" className="block text-sm font-medium mb-1">Business name</label>
          <input id="biz-name" className="input" value={form.businessName} onChange={set('businessName')} maxLength={255} required />
        </div>
        <div>
          <label htmlFor="biz-category" className="block text-sm font-medium mb-1">Category</label>
          <select id="biz-category" className="input" value={form.category} onChange={set('category')}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="biz-description" className="block text-sm font-medium mb-1">Description</label>
          <textarea id="biz-description" className="input resize-none" rows={3} value={form.description} onChange={set('description')} maxLength={2000} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="biz-city" className="block text-sm font-medium mb-1">City</label>
            <input id="biz-city" className="input" value={form.city} onChange={set('city')} maxLength={64} />
          </div>
          <div>
            <label htmlFor="biz-country" className="block text-sm font-medium mb-1">Country</label>
            <input id="biz-country" className="input" value={form.country} onChange={set('country')} maxLength={64} />
          </div>
        </div>
        <div>
          <label htmlFor="biz-phone" className="block text-sm font-medium mb-1">Phone</label>
          <input id="biz-phone" className="input" value={form.phone} onChange={set('phone')} maxLength={64} />
        </div>
        <button type="submit" disabled={submitting} className="btn-primary w-full">{submitting ? 'Creating…' : 'Create store'}</button>
      </form>
    </div>
  );
}
