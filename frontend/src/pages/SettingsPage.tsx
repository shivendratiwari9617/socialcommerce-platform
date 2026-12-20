import { Link } from 'react-router-dom';
import { Settings, UserCog, UserCheck, ChevronRight, ShieldCheck, LifeBuoy } from 'lucide-react';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { useT } from '../i18n';

export default function SettingsPage() {
  const t = useT();
  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      <h1 className="text-2xl font-bold mb-6 flex items-center gap-2"><Settings size={24} /> {t('settings.title')}</h1>
      <div className="space-y-4">
        <LanguageSwitcher />
        <Link to="/settings/profile" className="card p-4 flex justify-between items-center hover:bg-gray-50 transition-colors">
          <span className="font-medium flex items-center gap-2"><UserCog size={18} /> Edit Profile</span>
          <ChevronRight size={18} className="text-gray-400" />
        </Link>
        <Link to="/settings/connection-requests" className="card p-4 flex justify-between items-center hover:bg-gray-50 transition-colors">
          <span className="font-medium flex items-center gap-2"><UserCheck size={18} /> Connection Requests</span>
          <ChevronRight size={18} className="text-gray-400" />
        </Link>
        <Link to="/settings/privacy" className="card p-4 flex justify-between items-center hover:bg-gray-50 transition-colors">
          <span className="font-medium flex items-center gap-2"><ShieldCheck size={18} /> Privacy and data sharing</span>
          <ChevronRight size={18} className="text-gray-400" />
        </Link>
        <div className="card p-4 opacity-60">
          <div className="flex justify-between items-center">
            <span className="font-medium">Notification Preferences</span>
            <span className="coming-soon-badge">Coming soon</span>
          </div>
        </div>
        <Link to="/pro" className="card p-4 flex justify-between items-center hover:bg-gray-50 transition-colors">
          <span className="font-medium">Pro Tier: advanced analytics, no ads</span>
          <ChevronRight size={18} className="text-gray-400" />
        </Link>
        <Link to="/support" className="card p-4 flex justify-between items-center hover:bg-gray-50 transition-colors">
          <span className="font-medium flex items-center gap-2"><LifeBuoy size={18} /> Help and support</span>
          <ChevronRight size={18} className="text-gray-400" />
        </Link>
        <p className="text-xs text-gray-400 text-center space-x-3">
          <Link to="/terms" className="hover:underline">Terms</Link><Link to="/privacy-policy" className="hover:underline">Privacy policy</Link><Link to="/guidelines" className="hover:underline">Community guidelines</Link>
        </p>
      </div>
    </div>
  );
}
