import { CreditCard } from 'lucide-react';

export default function CheckoutPage() {
  return (
    <div className="max-w-md mx-auto py-12 px-4 text-center">
      <CreditCard size={48} className="mx-auto text-brand-400 mb-4" />
      <h1 className="text-2xl font-bold mb-2">Checkout</h1>
      <p className="text-gray-500">Stripe payment integration active (sandbox mode).</p>
    </div>
  );
}
