import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import { usersApi } from '../../api';

export default function OAuthCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { setTokens, setUser } = useAuthStore();

  useEffect(() => {
    const access = params.get('access');
    const refresh = params.get('refresh');
    if (access && refresh) {
      setTokens(access, refresh);
      usersApi.me().then((res) => {
        setUser(res.data.data);
        navigate('/');
      });
    } else {
      navigate('/login');
    }
  }, []);

  return <div className="flex items-center justify-center min-h-screen"><p>Signing you in…</p></div>;
}
