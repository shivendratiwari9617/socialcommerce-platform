import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Locale = 'en' | 'es' | 'hi' | 'ar';

export const LOCALES: Record<Locale, { label: string; dir: 'ltr' | 'rtl'; tag: string }> = {
  en: { label: 'English', dir: 'ltr', tag: 'en-US' },
  es: { label: 'Español', dir: 'ltr', tag: 'es-ES' },
  hi: { label: 'हिन्दी', dir: 'ltr', tag: 'hi-IN' },
  ar: { label: 'العربية', dir: 'rtl', tag: 'ar' },
};

// Only the app shell is translated so far. A missing key falls back to English, then to the key itself.
const messages: Record<Locale, Record<string, string>> = {
  en: {
    'nav.home': 'Home', 'nav.discover': 'Discover', 'nav.search': 'Search', 'nav.communications': 'Communications',
    'nav.notifications': 'Notifications', 'nav.orders': 'Orders', 'nav.cart': 'Cart', 'nav.sell': 'Sell', 'nav.deals': 'Deals',
    'nav.rewards': 'Rewards', 'nav.affiliate': 'Affiliate', 'nav.analytics': 'Analytics', 'nav.pro': 'Pro', 'nav.advertise': 'Advertise',
    'nav.market': 'Market insights', 'nav.help': 'Help', 'nav.admin': 'Admin console', 'nav.signOut': 'Sign out',
    'settings.title': 'Settings', 'settings.language': 'Language', 'settings.languageHint': 'Changes the menus and buttons. Posts and products stay in the language they were written in.',
    'offline.banner': 'You are offline. Some things may not load until your connection is back.',
    'feed.empty': 'Nothing in your feed yet.', 'common.loadMore': 'Load more', 'common.loading': 'Loading…',
    'error.title': 'Something went wrong', 'error.body': 'The page hit an unexpected problem. Your data is safe.', 'error.reload': 'Reload the page', 'error.home': 'Go to the home page',
  },
  es: {
    'nav.home': 'Inicio', 'nav.discover': 'Descubrir', 'nav.search': 'Buscar', 'nav.communications': 'Mensajes',
    'nav.notifications': 'Notificaciones', 'nav.orders': 'Pedidos', 'nav.cart': 'Carrito', 'nav.sell': 'Vender', 'nav.deals': 'Ofertas',
    'nav.rewards': 'Recompensas', 'nav.affiliate': 'Afiliados', 'nav.analytics': 'Analítica', 'nav.pro': 'Pro', 'nav.advertise': 'Anunciar',
    'nav.market': 'Datos de mercado', 'nav.help': 'Ayuda', 'nav.admin': 'Consola de administración', 'nav.signOut': 'Cerrar sesión',
    'settings.title': 'Ajustes', 'settings.language': 'Idioma', 'settings.languageHint': 'Cambia los menús y botones. Las publicaciones y productos se quedan en el idioma en que se escribieron.',
    'offline.banner': 'Sin conexión. Algunas cosas no cargarán hasta que vuelva la conexión.',
    'feed.empty': 'Todavía no hay nada en tu inicio.', 'common.loadMore': 'Cargar más', 'common.loading': 'Cargando…',
    'error.title': 'Algo salió mal', 'error.body': 'La página tuvo un problema inesperado. Tus datos están a salvo.', 'error.reload': 'Recargar la página', 'error.home': 'Ir al inicio',
  },
  hi: {
    'nav.home': 'होम', 'nav.discover': 'खोजें', 'nav.search': 'खोज', 'nav.communications': 'संदेश',
    'nav.notifications': 'सूचनाएँ', 'nav.orders': 'ऑर्डर', 'nav.cart': 'कार्ट', 'nav.sell': 'बेचें', 'nav.deals': 'ऑफ़र',
    'nav.rewards': 'रिवॉर्ड', 'nav.affiliate': 'एफ़िलिएट', 'nav.analytics': 'एनालिटिक्स', 'nav.pro': 'प्रो', 'nav.advertise': 'विज्ञापन',
    'nav.market': 'बाज़ार जानकारी', 'nav.help': 'मदद', 'nav.admin': 'एडमिन कंसोल', 'nav.signOut': 'साइन आउट',
    'settings.title': 'सेटिंग्स', 'settings.language': 'भाषा', 'settings.languageHint': 'यह मेनू और बटन बदलता है। पोस्ट और उत्पाद उसी भाषा में रहते हैं जिसमें लिखे गए थे।',
    'offline.banner': 'आप ऑफ़लाइन हैं। कनेक्शन वापस आने तक कुछ चीज़ें लोड नहीं होंगी।',
    'feed.empty': 'आपकी फ़ीड में अभी कुछ नहीं है।', 'common.loadMore': 'और दिखाएँ', 'common.loading': 'लोड हो रहा है…',
    'error.title': 'कुछ गड़बड़ हो गई', 'error.body': 'पेज में एक अनपेक्षित समस्या आई। आपका डेटा सुरक्षित है।', 'error.reload': 'पेज रीलोड करें', 'error.home': 'होम पर जाएँ',
  },
  ar: {
    'nav.home': 'الرئيسية', 'nav.discover': 'اكتشف', 'nav.search': 'بحث', 'nav.communications': 'الرسائل',
    'nav.notifications': 'الإشعارات', 'nav.orders': 'الطلبات', 'nav.cart': 'السلة', 'nav.sell': 'بيع', 'nav.deals': 'العروض',
    'nav.rewards': 'المكافآت', 'nav.affiliate': 'التسويق بالعمولة', 'nav.analytics': 'التحليلات', 'nav.pro': 'برو', 'nav.advertise': 'أعلن',
    'nav.market': 'رؤى السوق', 'nav.help': 'مساعدة', 'nav.admin': 'لوحة الإدارة', 'nav.signOut': 'تسجيل الخروج',
    'settings.title': 'الإعدادات', 'settings.language': 'اللغة', 'settings.languageHint': 'يغيّر القوائم والأزرار. تبقى المنشورات والمنتجات باللغة التي كُتبت بها.',
    'offline.banner': 'أنت غير متصل. قد لا يتم تحميل بعض المحتوى حتى يعود الاتصال.',
    'feed.empty': 'لا يوجد شيء في موجزك بعد.', 'common.loadMore': 'عرض المزيد', 'common.loading': 'جارٍ التحميل…',
    'error.title': 'حدث خطأ ما', 'error.body': 'واجهت الصفحة مشكلة غير متوقعة. بياناتك بأمان.', 'error.reload': 'إعادة تحميل الصفحة', 'error.home': 'العودة إلى الرئيسية',
  },
};

const detect = (): Locale => {
  const lang = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2).toLowerCase();
  return (lang in LOCALES ? lang : 'en') as Locale;
};

interface LocaleState { locale: Locale; setLocale: (l: Locale) => void }

export const useLocaleStore = create<LocaleState>()(
  persist((set) => ({ locale: detect(), setLocale: (locale) => set({ locale }) }), { name: 'sc-locale' }),
);

export function translate(locale: Locale, key: string): string {
  return messages[locale]?.[key] ?? messages.en[key] ?? key;
}

export function useT() {
  const locale = useLocaleStore((s) => s.locale);
  return (key: string) => translate(locale, key);
}

// Keeps <html lang> and <html dir> in step with the chosen language so right-to-left scripts lay out correctly
export function applyLocale(locale: Locale) {
  document.documentElement.lang = locale;
  document.documentElement.dir = LOCALES[locale].dir;
}

export function formatMoney(amount: number | string, currency = 'USD', locale: Locale = useLocaleStore.getState().locale): string {
  return new Intl.NumberFormat(LOCALES[locale].tag, { style: 'currency', currency }).format(Number(amount));
}
