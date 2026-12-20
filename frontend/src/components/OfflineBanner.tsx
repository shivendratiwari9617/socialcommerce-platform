import { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';
import { useT } from '../i18n';

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
};

export default function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const t = useT();
  if (online) return null;
  return (
    <div role="status" className="fixed bottom-0 inset-x-0 z-[60] bg-gray-900 text-white text-sm px-4 py-2 flex items-center justify-center gap-2">
      <WifiOff size={16} /> {t('offline.banner')}
    </div>
  );
}
