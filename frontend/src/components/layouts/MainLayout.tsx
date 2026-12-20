import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Home, Compass, Search, MessageCircle, Bell, User, ShoppingBag,
  BarChart2, LogOut, Menu, X, PlusSquare, Settings, ShoppingCart, Store, Crown, Megaphone, TrendingUp, Tag, Gift, Link2, HelpCircle, Shield,
} from 'lucide-react';
import { useAuthStore } from '../../store/auth.store';
import { useCartStore, cartCount } from '../../store/cart.store';
import { authApi, notifApi } from '../../api';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useT } from '../../i18n';

const navItems = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/discover', icon: Compass, label: 'Discover' },
  { to: '/search', icon: Search, label: 'Search' },
  { to: '/communications', icon: MessageCircle, label: 'Communications' },
  { to: '/notifications', icon: Bell, label: 'Notifications' },
  { to: '/orders', icon: ShoppingBag, label: 'Orders' },
  { to: '/checkout', icon: ShoppingCart, label: 'Cart' },
  { to: '/seller', icon: Store, label: 'Sell' },
  { to: '/deals', icon: Tag, label: 'Deals' },
  { to: '/rewards', icon: Gift, label: 'Rewards' },
  { to: '/affiliate', icon: Link2, label: 'Affiliate' },
  { to: '/analytics', icon: BarChart2, label: 'Analytics' },
  { to: '/pro', icon: Crown, label: 'Pro' },
  { to: '/ads', icon: Megaphone, label: 'Advertise' },
  { to: '/help', icon: HelpCircle, label: 'Help' },
];

const navKeys: Record<string, string> = {
  '/': 'nav.home', '/discover': 'nav.discover', '/search': 'nav.search', '/communications': 'nav.communications',
  '/notifications': 'nav.notifications', '/orders': 'nav.orders', '/checkout': 'nav.cart', '/seller': 'nav.sell', '/deals': 'nav.deals',
  '/rewards': 'nav.rewards', '/affiliate': 'nav.affiliate', '/analytics': 'nav.analytics', '/pro': 'nav.pro', '/ads': 'nav.advertise', '/help': 'nav.help',
};

// Roadmap items not built yet (none right now); each is hidden once its feature flag is on
const comingSoonItems: Array<{ label: string; phase: string; featureFlag: string }> = [];

export default function MainLayout() {
  const t = useT();
  const { user, logout } = useAuthStore();
  const token = useAuthStore((s) => s.accessToken);
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const qc = useQueryClient();
  const cartItems = useCartStore((s) => cartCount(s.items));
  const { data: unreadCount = 0 } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => notifApi.unreadCount(),
    select: (r) => Number(r.data.data) || 0,
    enabled: !!token,
    refetchInterval: 60_000,
  });
  // Live-push new notifications over the shared /ws socket for as long as the user is logged in
  useEffect(() => {
    if (!token) return;
    const socket = io('/ws', { path: '/ws/socket.io/', auth: { token }, transports: ['websocket'] });

    socket.on('new_notification', (notif: { message: string; actor?: { displayName?: string; username?: string } }) => {
      const actorName = notif.actor?.displayName || notif.actor?.username;
      toast(actorName ? `${actorName} ${notif.message}` : notif.message, { icon: '🔔' });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [token, qc]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch { /* ignore */ }
    logout();
    navigate('/login');
    toast.success('Logged out');
  };

  return (
    <div className="min-h-screen flex">
      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 z-50 w-64 bg-white border-r flex flex-col
        transform transition-transform duration-200
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:flex
      `}>
        {/* Logo */}
        <div className="p-6 border-b">
          <Link to="/" className="text-2xl font-bold text-brand-600">
            SocialCommerce
          </Link>
          <p className="text-xs text-gray-500 mt-1">Connect • Create • Earn</p>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map(({ to, icon: Icon, label }) => (
            <Link
              key={to}
              to={to}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
                ${location.pathname === to
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-gray-700 hover:bg-gray-50'}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Icon size={18} />
              {navKeys[to] ? t(navKeys[to]) : label}
              {to === '/checkout' && cartItems > 0 && (
                <span className="ms-auto min-w-[1.25rem] h-5 px-1 rounded-full bg-brand-500 text-white text-xs font-semibold flex items-center justify-center">
                  {cartItems}
                </span>
              )}
              {to === '/notifications' && unreadCount > 0 && (
                <span className="ms-auto min-w-[1.25rem] h-5 px-1 rounded-full bg-red-500 text-white text-xs font-semibold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          ))}

          {(user?.profileType === 'business' || user?.role === 'admin') && (
            <Link
              to="/market"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${location.pathname === '/market' ? 'bg-brand-50 text-brand-700' : 'text-gray-700 hover:bg-gray-50'}`}
            >
              <TrendingUp size={18} />
              {t('nav.market')}
            </Link>
          )}

          {(user?.role === 'admin' || user?.role === 'moderator') && (
            <Link
              to="/admin/console"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${location.pathname === '/admin/console' ? 'bg-brand-50 text-brand-700' : 'text-gray-700 hover:bg-gray-50'}`}
            >
              <Shield size={18} />
              {t('nav.admin')}
            </Link>
          )}

          {(user?.role === 'admin' || user?.role === 'moderator') && (
            <Link
              to="/admin/moderation"
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <ShoppingBag size={18} />
              Moderation Queue
            </Link>
          )}

          {(user?.role === 'admin' || user?.role === 'moderator') && (
            <Link
              to="/admin/ads"
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <Megaphone size={18} />
              Ad Review
            </Link>
          )}

          {/* Coming soon items */}
          {comingSoonItems.length > 0 && (
          <div className="pt-4">
            <p className="px-3 text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Roadmap
            </p>
            {comingSoonItems.map((item) => {
              const enabled = import.meta.env[item.featureFlag] === 'true';
              return enabled ? null : (
                <div
                  key={item.label}
                  className="flex items-center justify-between px-3 py-2 rounded-lg text-sm text-gray-400 cursor-not-allowed"
                >
                  <span>{item.label}</span>
                  <span className="coming-soon-badge">{item.phase}</span>
                </div>
              );
            })}
          </div>
          )}
        </nav>

        {/* User section */}
        <div className="p-4 border-t">
          {user && (
            <div className="flex items-center gap-3 mb-3">
              <Link
                to={`/profile/${user.username}`}
                className="flex items-center gap-3 flex-1 min-w-0"
                onClick={() => setSidebarOpen(false)}
              >
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center">
                    <User size={16} className="text-brand-600" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{user.displayName}</p>
                  <p className="text-xs text-gray-500 truncate">@{user.username}</p>
                </div>
              </Link>
              <Link
                to="/settings"
                className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 flex-shrink-0"
                onClick={() => setSidebarOpen(false)}
                aria-label="Settings"
              >
                <Settings size={18} />
              </Link>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <LogOut size={16} />
            {t('nav.signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile header */}
        <header className="lg:hidden sticky top-0 z-30 bg-white border-b px-4 h-14 flex items-center gap-3">
          <button onClick={() => setSidebarOpen(true)}>
            <Menu size={20} />
          </button>
          <span className="font-bold text-brand-600 text-lg">SocialCommerce</span>
        </header>

        <main className="flex-1 overflow-auto">
          {user && user.emailVerified === false && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-sm text-amber-800 flex items-center justify-between gap-3">
              <span>Please verify your email address. Check your inbox for the link.</span>
              <button
                onClick={async () => {
                  try {
                    await authApi.resendVerification();
                    toast.success('Verification email sent');
                  } catch (err: any) {
                    toast.error(err.response?.data?.message || 'Could not send the email');
                  }
                }}
                className="font-medium underline whitespace-nowrap"
              >
                Resend email
              </button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
