// A flash deal applies until dealEndsAt; no job is needed to end it because every price is computed at read time
export const isDealActive = (
  p: { dealPrice?: number | string | null; dealEndsAt?: Date | string | null },
  now: Date = new Date(),
): boolean => p.dealPrice != null && !!p.dealEndsAt && new Date(p.dealEndsAt).getTime() > now.getTime();

export const effectivePrice = (
  p: { price: number | string; dealPrice?: number | string | null; dealEndsAt?: Date | string | null },
  now: Date = new Date(),
): number => (isDealActive(p, now) ? Number(p.dealPrice) : Number(p.price));
