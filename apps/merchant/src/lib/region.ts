'use client';

import { api } from './api';

export interface VendorRegion {
  id: string;
  vendor_id: string;
  country: string;
  currency: string;
  is_primary: boolean;
}

// Mirrors the backend COUNTRY_DEFAULT_CURRENCY catalog. Kept here so the
// onboarding + Regions UI can render the supported set without an extra round-trip.
export interface CountryOption {
  code: string;
  name: string;
  currency: string;
  flag: string;
}

export const SUPPORTED_COUNTRIES: CountryOption[] = [
  { code: 'US', name: 'United States', currency: 'USD', flag: '🇺🇸' },
  { code: 'CA', name: 'Canada', currency: 'CAD', flag: '🇨🇦' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', flag: '🇬🇧' },
  { code: 'IN', name: 'India', currency: 'INR', flag: '🇮🇳' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', flag: '🇦🇪' },
  { code: 'SG', name: 'Singapore', currency: 'SGD', flag: '🇸🇬' },
  { code: 'AU', name: 'Australia', currency: 'AUD', flag: '🇦🇺' },
  { code: 'DE', name: 'Germany', currency: 'EUR', flag: '🇩🇪' },
  { code: 'FR', name: 'France', currency: 'EUR', flag: '🇫🇷' },
  { code: 'ES', name: 'Spain', currency: 'EUR', flag: '🇪🇸' },
  { code: 'IT', name: 'Italy', currency: 'EUR', flag: '🇮🇹' },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', flag: '🇳🇱' },
  { code: 'JP', name: 'Japan', currency: 'JPY', flag: '🇯🇵' },
  { code: 'MX', name: 'Mexico', currency: 'MXN', flag: '🇲🇽' },
  { code: 'BR', name: 'Brazil', currency: 'BRL', flag: '🇧🇷' },
];

export const COUNTRY_BY_CODE: Record<string, CountryOption> =
  Object.fromEntries(SUPPORTED_COUNTRIES.map((c) => [c.code, c]));

export function listMyRegions(): Promise<VendorRegion[]> {
  return api<VendorRegion[]>('/api/v1/vendors/me/regions');
}

export function addMyRegion(country: string): Promise<VendorRegion> {
  return api<VendorRegion>('/api/v1/vendors/me/regions', {
    method: 'POST',
    body: { country },
  });
}

export function removeMyRegion(id: string): Promise<void> {
  return api<void>(`/api/v1/vendors/me/regions/${id}`, { method: 'DELETE' });
}

export function setPrimaryRegion(id: string): Promise<VendorRegion> {
  return api<VendorRegion>(`/api/v1/vendors/me/regions/${id}/primary`, {
    method: 'PATCH',
  });
}

// ---- Active region (client-side state) -----------------------------------

const ACTIVE_REGION_KEY = 'revibe.merchant.active-region';

type Listener = () => void;
const activeListeners = new Set<Listener>();

export const activeRegion = {
  get(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(ACTIVE_REGION_KEY);
  },
  set(country: string | null) {
    if (typeof window === 'undefined') return;
    if (country) localStorage.setItem(ACTIVE_REGION_KEY, country);
    else localStorage.removeItem(ACTIVE_REGION_KEY);
    activeListeners.forEach((l) => l());
  },
  subscribe(l: Listener) {
    activeListeners.add(l);
    return () => activeListeners.delete(l);
  },
};

export function formatPrice(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(0)}`;
  }
}
