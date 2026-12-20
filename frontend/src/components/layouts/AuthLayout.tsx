import { Outlet, Link } from 'react-router-dom';

export default function AuthLayout() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-purple-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link to="/" className="text-3xl font-bold text-brand-600">SocialCommerce</Link>
          <p className="text-gray-500 mt-2">The social network where your content pays you.</p>
        </div>
        <div className="card p-8">
          <Outlet />
        </div>
        <p className="text-center text-xs text-gray-400 mt-4 space-x-3">
          <Link to="/terms" className="hover:underline">Terms</Link>
          <Link to="/privacy-policy" className="hover:underline">Privacy policy</Link>
          <Link to="/guidelines" className="hover:underline">Community guidelines</Link>
        </p>
      </div>
    </div>
  );
}
