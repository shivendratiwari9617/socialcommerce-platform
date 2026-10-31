import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <h1 className="text-8xl font-bold text-brand-200 mb-4">404</h1>
      <p className="text-xl text-gray-600 mb-6">This page doesn't exist.</p>
      <Link to="/" className="btn-primary">Back to feed</Link>
    </div>
  );
}
