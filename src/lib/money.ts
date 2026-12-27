/**
 * Money helpers for minor-unit integer arithmetic (e.g. paise for INR).
 * Never use floats to store or sum money.
 */

const CURRENCY_LOCALES: Record<string, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'en-IE',
  GBP: 'en-GB',
  SGD: 'en-SG',
  AED: 'en-AE',
};

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', label: 'INR (₹)', symbol: '₹' },
  { code: 'USD', label: 'USD ($)', symbol: '$' },
  { code: 'EUR', label: 'EUR (€)', symbol: '€' },
  { code: 'GBP', label: 'GBP (£)', symbol: '£' },
  { code: 'SGD', label: 'SGD (S$)', symbol: 'S$' },
  { code: 'AED', label: 'AED', symbol: 'AED' },
] as const;

export function formatMoney(cents: number, currency = 'INR'): string {
  const safeCents = Math.trunc(cents);
  const locale = CURRENCY_LOCALES[currency] ?? 'en-IN';
  const amount = safeCents / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: safeCents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${(safeCents / 100).toFixed(2)}`;
  }
}

export function formatMoneyExact(cents: number, currency = 'INR'): string {
  const safeCents = Math.trunc(cents);
  const locale = CURRENCY_LOCALES[currency] ?? 'en-IN';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeCents / 100);
  } catch {
    return `${currency} ${(safeCents / 100).toFixed(2)}`;
  }
}

/**
 * Parse a decimal string (like "100", "99.5", "12.34") into integer minor units (paise/cents)
 * purely via string manipulation to avoid IEEE-754 floating-point errors.
 * Returns null if invalid or negative.
 */
export function parseMoneyToCents(input: string): number | null {
  const cleaned = input.trim().replace(/,/g, '');
  if (!cleaned) return null;
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;

  const whole = match[1];
  const frac = (match[2] ?? '').padEnd(2, '0');
  const cents = Number(whole) * 100 + Number(frac);
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}

export function centsToInputString(cents: number): string {
  const safe = Math.trunc(cents);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  if (frac === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}
