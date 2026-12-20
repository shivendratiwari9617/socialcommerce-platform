import { Languages } from 'lucide-react';
import { LOCALES, useLocaleStore, useT, type Locale } from '../i18n';

export default function LanguageSwitcher() {
  const { locale, setLocale } = useLocaleStore();
  const t = useT();
  return (
    <div className="card p-4">
      <label htmlFor="language" className="font-medium flex items-center gap-2"><Languages size={18} /> {t('settings.language')}</label>
      <select id="language" className="input mt-2" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
        {(Object.keys(LOCALES) as Locale[]).map((l) => <option key={l} value={l}>{LOCALES[l].label}</option>)}
      </select>
      <p className="text-xs text-gray-500 mt-2">{t('settings.languageHint')}</p>
    </div>
  );
}
