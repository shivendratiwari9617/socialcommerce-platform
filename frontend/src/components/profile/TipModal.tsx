import { useState } from 'react';
import { X, Heart, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { commerceApi } from '../../api';

const PRESET_AMOUNTS = [1, 5, 10, 20];
const MIN_TIP = 1;
const MAX_TIP = 500;

interface TipModalProps {
  recipientId: string;
  recipientName: string;
  onClose: () => void;
}

export default function TipModal({ recipientId, recipientName, onClose }: Readonly<TipModalProps>) {
  const [amount, setAmount] = useState('5');
  const [submitting, setSubmitting] = useState(false);

  const numericAmount = Number(amount);
  const isValid = Number.isFinite(numericAmount) && numericAmount >= MIN_TIP && numericAmount <= MAX_TIP;

  const handleSend = async () => {
    if (!isValid) return toast.error(`Enter an amount between $${MIN_TIP} and $${MAX_TIP}`);
    setSubmitting(true);
    try {
      const { data } = await commerceApi.createTip({ recipientId, amount: numericAmount });
      // Sandbox: no card form yet, so the tip is confirmed straight away
      await commerceApi.confirmTip(data.data.tip.id);
      toast.success(`Sent a $${numericAmount.toFixed(2)} tip to ${recipientName}`);
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to send tip');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2"><Heart size={18} className="text-pink-500" /> Tip {recipientName}</h2>
          <button onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>

        <div className="flex gap-2">
          {PRESET_AMOUNTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(String(preset))}
              className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors
                ${Number(amount) === preset ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
            >
              ${preset}
            </button>
          ))}
        </div>

        <input
          type="number"
          min={MIN_TIP}
          max={MAX_TIP}
          step="0.01"
          className="input"
          placeholder="Custom amount (USD)"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />

        <p className="text-xs text-gray-400">A small platform commission is deducted from the tip before it reaches the recipient. Payments run in sandbox mode.</p>

        <button onClick={handleSend} disabled={submitting || !isValid} className="btn-primary w-full flex items-center justify-center gap-2">
          {submitting ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : `Send $${isValid ? numericAmount.toFixed(2) : '0.00'} tip`}
        </button>
      </div>
    </div>
  );
}
