// Affiliate attribution: remember which link brought the shopper to a product, for 30 days
const KEY = 'sc-aff';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

type Store = Record<string, { code: string; at: number }>;

const read = (): Store => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
};

export function rememberAffiliate(productId: string, code: string) {
  const store = read();
  store[productId] = { code, at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(store));
}

export function affiliateCodeFor(productId: string): string | undefined {
  const hit = read()[productId];
  return hit && Date.now() - hit.at < TTL_MS ? hit.code : undefined;
}

export const affiliateUrl = (businessId: string, code: string) => `${window.location.origin}/storefront/${businessId}?ref=${encodeURIComponent(code)}`;
