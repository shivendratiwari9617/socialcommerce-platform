import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';

// Layouts
import MainLayout from './components/layouts/MainLayout';
import AuthLayout from './components/layouts/AuthLayout';

// Pages
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import FeedPage from './pages/FeedPage';
import DiscoverPage from './pages/DiscoverPage';
import ProfilePage from './pages/ProfilePage';
import PostPage from './pages/PostPage';
import MessagingPage from './pages/MessagingPage';
import StoriesPage from './pages/StoriesPage';
import SearchPage from './pages/SearchPage';
import NotificationsPage from './pages/NotificationsPage';
import BusinessProfilePage from './pages/business/BusinessProfilePage';
import StorefrontPage from './pages/business/StorefrontPage';
import BusinessSetupPage from './pages/business/BusinessSetupPage';
import SellerDashboardPage from './pages/business/SellerDashboardPage';
import ProPage from './pages/ProPage';
import InsightsPage from './pages/analytics/InsightsPage';
import ScheduledPostsPage from './pages/ScheduledPostsPage';
import AdManagerPage from './pages/ads/AdManagerPage';
import AdReportPage from './pages/ads/AdReportPage';
import AdReviewPage from './pages/ads/AdReviewPage';
import MarketInsightsPage from './pages/market/MarketInsightsPage';
import PrivacyPage from './pages/PrivacyPage';
import DealsPage from './pages/commerce/DealsPage';
import RewardsPage from './pages/commerce/RewardsPage';
import AffiliatePage from './pages/commerce/AffiliatePage';
import CheckoutPage from './pages/commerce/CheckoutPage';
import OrdersPage from './pages/commerce/OrdersPage';
import AnalyticsDashboardPage from './pages/analytics/AnalyticsDashboardPage';
import ModerationQueuePage from './pages/admin/ModerationQueuePage';
import SettingsPage from './pages/SettingsPage';
import EditProfilePage from './pages/EditProfilePage';
import ConnectionRequestsPage from './pages/ConnectionRequestsPage';
import NotFoundPage from './pages/NotFoundPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      {/* Auth routes */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Route>

      {/* Protected app routes */}
      <Route element={<RequireAuth><MainLayout /></RequireAuth>}>
        <Route path="/" element={<FeedPage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/stories" element={<StoriesPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/communications" element={<MessagingPage />} />
        <Route path="/communications/:conversationId" element={<MessagingPage />} />
        <Route path="/profile/:username" element={<ProfilePage />} />
        <Route path="/posts/:id" element={<PostPage />} />
        <Route path="/business/setup" element={<BusinessSetupPage />} />
        <Route path="/seller" element={<SellerDashboardPage />} />
        <Route path="/pro" element={<ProPage />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/scheduled" element={<ScheduledPostsPage />} />
        <Route path="/ads" element={<AdManagerPage />} />
        <Route path="/ads/:id" element={<AdReportPage />} />
        <Route path="/admin/ads" element={<AdReviewPage />} />
        <Route path="/market" element={<MarketInsightsPage />} />
        <Route path="/deals" element={<DealsPage />} />
        <Route path="/rewards" element={<RewardsPage />} />
        <Route path="/affiliate" element={<AffiliatePage />} />
        <Route path="/business/:id" element={<BusinessProfilePage />} />
        <Route path="/storefront/:bizId" element={<StorefrontPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/analytics" element={<AnalyticsDashboardPage />} />
        <Route path="/admin/moderation" element={<ModerationQueuePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/profile" element={<EditProfilePage />} />
        <Route path="/settings/privacy" element={<PrivacyPage />} />
        <Route path="/settings/connection-requests" element={<ConnectionRequestsPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
