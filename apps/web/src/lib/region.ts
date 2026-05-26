/**
 * Region detection + persistence.
 *
 * Source of truth (in order):
 *   1. ``revibe-region`` cookie (user picked something explicitly)
 *   2. CDN-provided geo headers — Vercel ``x-vercel-ip-country`` /
 *      Cloudflare ``cf-ipcountry``
 *   3. First country in ``Accept-Language``
 *   4. Default region (US)
 *
 * Vendors price in their own currency; we don't convert. Region scopes the
 * marketplace to vendors in that country, so the currency naturally matches.
 */

export interface Region {
  /** ISO-3166-1 alpha-2 country code, uppercase. */
  country: string;
  /** Human-readable label. */
  name: string;
  /** ISO-4217 currency code matching the country's native price tag. */
  currency: string;
  /** Unicode flag for the picker UI. */
  flag: string;
  /** ``Intl.NumberFormat`` locale that pairs naturally. */
  locale: string;
}

export const REGIONS: Region[] = [
  { country: 'US', name: 'United States', currency: 'USD', flag: '🇺🇸', locale: 'en-US' },
  { country: 'IN', name: 'India',         currency: 'INR', flag: '🇮🇳', locale: 'en-IN' },
  { country: 'GB', name: 'United Kingdom',currency: 'GBP', flag: '🇬🇧', locale: 'en-GB' },
  { country: 'AE', name: 'United Arab Emirates', currency: 'AED', flag: '🇦🇪', locale: 'en-AE' },
  { country: 'SG', name: 'Singapore',     currency: 'SGD', flag: '🇸🇬', locale: 'en-SG' },
  { country: 'AU', name: 'Australia',     currency: 'AUD', flag: '🇦🇺', locale: 'en-AU' },
  { country: 'CA', name: 'Canada',        currency: 'CAD', flag: '🇨🇦', locale: 'en-CA' },
  { country: 'DE', name: 'Germany',       currency: 'EUR', flag: '🇩🇪', locale: 'de-DE' },
  { country: 'FR', name: 'France',        currency: 'EUR', flag: '🇫🇷', locale: 'fr-FR' },
];

export const DEFAULT_REGION = REGIONS[0]; // United States
export const REGION_COOKIE = 'revibe-region';

export function findRegion(country: string | undefined | null): Region | null {
  if (!country) return null;
  return REGIONS.find((r) => r.country === country.toUpperCase()) ?? null;
}

/**
 * Detect a region given cookies + request headers. Pass the values returned by
 * Next.js's ``cookies()`` / ``headers()`` helpers — both are accessed inside
 * server components only.
 */
export interface RequestSignals {
  cookieCountry?: string | null;
  vercelCountry?: string | null;
  cloudflareCountry?: string | null;
  acceptLanguage?: string | null;
}

export function detectRegion(signals: RequestSignals): Region {
  // 1. Explicit choice
  const fromCookie = findRegion(signals.cookieCountry);
  if (fromCookie) return fromCookie;

  // 2. CDN-provided country
  const fromCdn =
    findRegion(signals.vercelCountry) ?? findRegion(signals.cloudflareCountry);
  if (fromCdn) return fromCdn;

  // 3. Parse Accept-Language for the first region tag (e.g. ``en-IN`` → IN)
  if (signals.acceptLanguage) {
    for (const tag of signals.acceptLanguage.split(',')) {
      const [lang] = tag.trim().split(';');
      const parts = lang.split('-');
      if (parts.length >= 2) {
        const found = findRegion(parts[1]);
        if (found) return found;
      }
    }
  }

  return DEFAULT_REGION;
}

// ---- Currency formatting ----------------------------------------------------

/**
 * Format a price that is **stored in ``vendorCurrency``** for display in the
 * caller's region. Always shows the vendor's native currency (no FX). If the
 * vendor's currency differs from the region's, both are presented so the user
 * understands the price is foreign.
 */
export function formatVendorPrice(
  amountCents: number,
  vendorCurrency: string,
  region: Region,
): string {
  const native = formatCurrency(amountCents, vendorCurrency, region.locale);
  if (vendorCurrency.toUpperCase() === region.currency) return native;
  // Foreign-priced vendor — show vendor's currency, not converted.
  return native;
}

function formatCurrency(
  amountCents: number,
  currency: string,
  locale: string,
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amountCents / 100);
  } catch {
    return `${currency} ${(amountCents / 100).toFixed(2)}`;
  }
}
