import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { authApi } from '../../api';

const schema = z.object({ email: z.string().email('Enter a valid email') });
type FormData = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    try {
      await authApi.forgotPassword(data.email);
      setSent(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Could not send the reset link');
    }
  };

  if (sent) {
    return (
      <div className="text-center">
        <h1 className="text-2xl font-bold mb-3">Check your email</h1>
        <p className="text-gray-600 text-sm">If that address has an account, we have sent a link to reset your password. It expires in 1 hour.</p>
        <Link to="/login" className="text-brand-600 font-medium hover:underline text-sm mt-6 inline-block">Back to sign in</Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-center mb-2">Forgot password</h1>
      <p className="text-center text-sm text-gray-500 mb-6">Enter your email and we will send you a reset link.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label htmlFor="forgot-email" className="block text-sm font-medium mb-1">Email</label>
          <input id="forgot-email" {...register('email')} className="input" placeholder="you@example.com" autoComplete="email" />
          {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email.message}</p>}
        </div>
        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
      <p className="text-center text-sm text-gray-500 mt-6">
        <Link to="/login" className="text-brand-600 font-medium hover:underline">Back to sign in</Link>
      </p>
    </div>
  );
}
