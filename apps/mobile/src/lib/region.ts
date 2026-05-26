/**
 * Region + currency localization for the mobile app.
 *
 * Resolution order:
 *   1. User's explicit choice (persisted in expo-secure-store)
 *   2. Device locale region (`expo-localization`)
 *   3. Default (US)
 */
import * as Localization from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';

export interface Region {
  country: string; // ISO-3166-1 alpha-2
  name: string;
  currency: string;
  flag: string;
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

export const DEFAULT_REGION = REGIONS[0];
const STORAGE_KEY = 'revibe.region.country';

export function findRegion(country: string | null | undefined): Region | null {
  if (!country) return null;
  return REGIONS.find((r) => r.country === country.toUpperCase()) ?? null;
}

function deviceRegion(): Region {
  const locales = Localization.getLocales?.() ?? [];
  for (const loc of locales) {
    const r = findRegion(loc.regionCode ?? null);
    if (r) return r;
  }
  return DEFAULT_REGION;
}

/**
 * React hook giving the current region + a setter that persists across launches.
 */
export function useRegion(): {
  region: Region;
  setRegion: (r: Region) => Promise<void>;
  ready: boolean;
} {
  const [region, setRegionState] = useState<Region>(DEFAULT_REGION);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await SecureStore.getItemAsync(STORAGE_KEY);
        const fromStore = findRegion(stored);
        if (active) {
          setRegionState(fromStore ?? deviceRegion());
        }
      } catch {
        if (active) setRegionState(deviceRegion());
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const setRegion = useCallback(async (r: Region) => {
    setRegionState(r);
    try {
      await SecureStore.setItemAsync(STORAGE_KEY, r.country);
    } catch {
      // best effort; in-memory still reflects the choice
    }
  }, []);

  return { region, setRegion, ready };
}

// ---- Formatting -------------------------------------------------------------

export function formatPriceForRegion(
  amountCents: number,
  vendorCurrency: string,
  region: Region,
): string {
  try {
    return new Intl.NumberFormat(region.locale, {
      style: 'currency',
      currency: vendorCurrency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amountCents / 100);
  } catch {
    return `${vendorCurrency} ${(amountCents / 100).toFixed(2)}`;
  }
}
