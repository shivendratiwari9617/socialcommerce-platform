import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/auth.store';

// Layouts and the first screens people see load up front; everything else loads when it is first visited
import MainLayout from './components/layouts/MainLayout';
import AuthLayout from './components/layouts/AuthLayout';
import ErrorBoundary from './components/ErrorBoundary';
import OfflineBanner from './components/OfflineBanner';
import { PageFallback } from './components/ui/Skeleton';
import LoginPage from './pages/auth/LoginPage';
import FeedPage from './pages/FeedPage';

const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'));
const OAuthCallbackPage = lazy(() => import('./pages/auth/OAuthCallbackPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/auth/VerifyEmailPage'));
const DiscoverPage = lazy(() => import('./pages/DiscoverPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const PostPage = lazy(() => import('./pages/PostPage'));
const MessagingPage = lazy(() => import('./pages/MessagingPage'));
const StoriesPage = lazy(() => import('./pages/StoriesPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const BusinessProfilePage = lazy(() => import('./pages/business/BusinessProfilePage'));
const StorefrontPage = lazy(() => import('./pages/business/StorefrontPage'));
const BusinessSetupPage = lazy(() => import('./pages/business/BusinessSetupPage'));
const SellerDashboardPage = lazy(() => import('./pages/business/SellerDashboardPage'));
const ProPage = lazy(() => import('./pages/ProPage'));
const InsightsPage = lazy(() => import('./pages/analytics/InsightsPage'));
const ScheduledPostsPage = lazy(() => import('./pages/ScheduledPostsPage'));
const AdManagerPage = lazy(() => import('./pages/ads/AdManagerPage'));
const AdReportPage = lazy(() => import('./pages/ads/AdReportPage'));
const AdReviewPage = lazy(() => import('./pages/ads/AdReviewPage'));
const MarketInsightsPage = lazy(() => import('./pages/market/MarketInsightsPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const DealsPage = lazy(() => import('./pages/commerce/DealsPage'));
const RewardsPage = lazy(() => import('./pages/commerce/RewardsPage'));
const AffiliatePage = lazy(() => import('./pages/commerce/AffiliatePage'));
const CheckoutPage = lazy(() => import('./pages/commerce/CheckoutPage'));
const OrdersPage = lazy(() => import('./pages/commerce/OrdersPage'));
const AnalyticsDashboardPage = lazy(() => import('./pages/analytics/AnalyticsDashboardPage'));
const ModerationQueuePage = lazy(() => import('./pages/admin/ModerationQueuePage'));
const AdminConsolePage = lazy(() => import('./pages/admin/AdminConsolePage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const EditProfilePage = lazy(() => import('./pages/EditProfilePage'));
const ConnectionRequestsPage = lazy(() => import('./pages/ConnectionRequestsPage'));
const HelpCenterPage = lazy(() => import('./pages/HelpCenterPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function RequireAuth({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <OfflineBanner />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Public pages */}
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/privacy-policy" element={<LegalPage doc="privacy" />} />
          <Route path="/guidelines" element={<LegalPage doc="guidelines" />} />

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
            <Route path="/admin/console" element={<AdminConsolePage />} />
            <Route path="/help" element={<HelpCenterPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/settings/profile" element={<EditProfilePage />} />
            <Route path="/settings/privacy" element={<PrivacyPage />} />
            <Route path="/settings/connection-requests" element={<ConnectionRequestsPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
