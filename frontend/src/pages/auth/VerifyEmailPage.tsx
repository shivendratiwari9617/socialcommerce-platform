import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { authApi } from '../../api';
import { useAuthStore } from '../../store/auth.store';

type Status = 'working' | 'ok' | 'failed';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [status, setStatus] = useState<Status>(token ? 'working' : 'failed');
  const [message, setMessage] = useState('');
  const { user, setUser } = useAuthStore();
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // the token is single-use, so never submit it twice (React strict mode)
    authApi.verifyEmail(token)
      .then(() => {
        setStatus('ok');
        if (user) setUser({ ...user, emailVerified: true });
      })
      .catch((err) => {
        setStatus('failed');
        setMessage(err.response?.data?.message || 'This link is invalid or has expired');
      });
  }, [token, user, setUser]);

  return (
    <div className="text-center">
      {status === 'working' && <Loader2 className="animate-spin text-brand-500 mx-auto" size={32} />}
      {status === 'ok' && (
        <>
          <CheckCircle2 className="text-green-500 mx-auto mb-3" size={40} />
          <h1 className="text-2xl font-bold mb-2">Email verified</h1>
          <p className="text-gray-600 text-sm">Thanks, your email address is confirmed.</p>
        </>
      )}
      {status === 'failed' && (
        <>
          <XCircle className="text-red-500 mx-auto mb-3" size={40} />
          <h1 className="text-2xl font-bold mb-2">Could not verify</h1>
          <p className="text-gray-600 text-sm">{message || 'This link is missing its token.'}</p>
        </>
      )}
      <Link to="/" className="text-brand-600 font-medium hover:underline text-sm mt-6 inline-block">Continue to the app</Link>
    </div>
  );
}
