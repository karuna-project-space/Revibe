/**
 * Server-side API client for Revibe's **public** endpoints.
 *
 * No auth headers — only hits routes that don't require a token.
 * All calls are server-side (Next.js server components / route handlers).
 */

const BASE_URL =
  process.env.API_BASE_URL ??
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  'http://localhost:8000';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface FetchOptions {
  revalidate?: number;
  tags?: string[];
}

async function get<T>(path: string, opts: FetchOptions = {}): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    next: {
      revalidate: opts.revalidate ?? 60,
      tags: opts.tags,
    },
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) throw new ApiError(404, 'Not found');
  if (!res.ok) throw new ApiError(res.status, `API error: ${res.status}`);
  return (await res.json()) as T;
}

// ---- Types (mirror app/schemas, kept narrow for the public site) ---------------

export type VendorCategory =
  | 'salon'
  | 'spa'
  | 'gym'
  | 'fitness_studio'
  | 'yoga'
  | 'nail_bar'
  | 'beauty_clinic'
  | 'wellness_center'
  | 'dermatology'
  | 'cosmetology';

export type SortBy = 'relevance' | 'distance' | 'rating' | 'price_asc' | 'price_desc';

export interface SearchHit {
  vendor_id: string;
  name: string;
  slug: string;
  category: VendorCategory;
  description: string | null;
  primary_location: {
    address_line1: string | null;
    city: string | null;
    country: string | null;
    lat: number | null;
    lng: number | null;
  };
  distance_km: number | null;
  rating_avg: number | null;
  rating_count: number;
  min_price_cents: number | null;
  max_price_cents: number | null;
  cover_image_url: string | null;
}

export interface SearchResult {
  items: SearchHit[];
  total: number;
  limit: number;
  offset: number;
}

export interface PublicVendorLocation {
  id: string;
  label: string | null;
  address_line1: string;
  address_line2: string | null;
  city: string;
  state: string | null;
  country: string;
  postal_code: string | null;
  lat: number;
  lng: number;
  is_primary: boolean;
}

export interface PublicVendor {
  id: string;
  name: string;
  slug: string;
  category: VendorCategory;
  description: string | null;
  primary_location: PublicVendorLocation | null;
  locations: PublicVendorLocation[];
  rating_avg: number | null;
  rating_count: number;
  min_service_price_cents: number | null;
  max_service_price_cents: number | null;
  cover_image_url: string | null;
  created_at: string;
}

export interface Service {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_amount_cents: number;
  price_currency: string;
  is_active: boolean;
  requires_consultation: boolean;
}

export interface Review {
  id: string;
  booking_id: string;
  customer_id: string;
  vendor_id: string;
  rating: number;
  body: string | null;
  created_at: string;
}

export interface PromotionPreview {
  id: string;
  title: string;
  description: string | null;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  requires_code: boolean;
}

export interface GiftCardOffering {
  id: string;
  vendor_id: string;
  is_active: boolean;
  denominations_cents: number[];
  allow_custom_amount: boolean;
  min_amount_cents: number | null;
  max_amount_cents: number | null;
  validity_days: number;
  currency: string;
}

// ---- API calls ----------------------------------------------------------------

export interface SearchParams {
  q?: string;
  category?: VendorCategory;
  country?: string;
  min_rating?: number;
  max_price_cents?: number;
  sort_by?: SortBy;
  limit?: number;
  offset?: number;
}

export function search(params: SearchParams = {}): Promise<SearchResult> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.category) qs.set('category', params.category);
  if (params.country) qs.set('country', params.country.toUpperCase());
  if (params.min_rating !== undefined) qs.set('min_rating', String(params.min_rating));
  if (params.max_price_cents !== undefined)
    qs.set('max_price_cents', String(params.max_price_cents));
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const query = qs.toString();
  return get<SearchResult>(`/api/v1/search/${query ? `?${query}` : ''}`, {
    revalidate: 30,
  });
}

export function getPublicVendor(id: string): Promise<PublicVendor> {
  return get<PublicVendor>(`/api/v1/vendors/${id}`, { revalidate: 60 });
}

export function listVendorServices(id: string): Promise<Service[]> {
  return get<Service[]>(`/api/v1/vendors/${id}/services`, { revalidate: 60 });
}

export function listVendorReviews(
  id: string,
  opts: { limit?: number } = {},
): Promise<Review[]> {
  const qs = opts.limit ? `?limit=${opts.limit}` : '';
  return get<Review[]>(`/api/v1/vendors/${id}/reviews${qs}`, { revalidate: 120 });
}

export function listVendorPromotions(id: string): Promise<PromotionPreview[]> {
  return get<PromotionPreview[]>(`/api/v1/vendors/${id}/promotions`, {
    revalidate: 60,
  });
}

export function getVendorGiftCardOffering(
  id: string,
): Promise<GiftCardOffering | null> {
  return get<GiftCardOffering | null>(`/api/v1/vendors/${id}/gift-card-offering`, {
    revalidate: 300,
  });
}

export type BillingPeriod = 'monthly' | 'quarterly' | 'yearly';

export interface SubscriptionPlan {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  perks: string | null;
  billing_period: BillingPeriod;
  price_amount_cents: number;
  price_currency: string;
  max_concurrent_visits: number | null;
  is_active: boolean;
}

export function listVendorPlans(id: string): Promise<SubscriptionPlan[]> {
  return get<SubscriptionPlan[]>(`/api/v1/vendors/${id}/plans`, {
    revalidate: 60,
  });
}

export const BILLING_LABEL: Record<BillingPeriod, string> = {
  monthly: '/ month',
  quarterly: '/ 3 months',
  yearly: '/ year',
};

// ---- Staff + amenities ---------------------------------------------------

export interface StaffCredential {
  id: string;
  name: string;
  issuer: string | null;
  issued_at: string | null;
  expires_at: string | null;
}

export interface StaffMember {
  id: string;
  name: string;
  title: string | null;
  bio: string | null;
  photo_url: string | null;
  years_experience: number | null;
  languages: string | null;
  credentials: StaffCredential[];
}

export interface VendorAmenity {
  id: string;
  amenity_key: string;
  custom_label: string | null;
}

export interface AmenityDef {
  key: string;
  label: string;
  group: string;
}

export function listVendorStaff(id: string): Promise<StaffMember[]> {
  return get<StaffMember[]>(`/api/v1/vendors/${id}/staff`, { revalidate: 60 });
}

export function listVendorAmenities(id: string): Promise<VendorAmenity[]> {
  return get<VendorAmenity[]>(`/api/v1/vendors/${id}/amenities`, {
    revalidate: 60,
  });
}

export function getAmenityCatalog(): Promise<AmenityDef[]> {
  return get<AmenityDef[]>('/api/v1/amenities/catalog', { revalidate: 3600 });
}

// ---- Formatting helpers (server-safe) -----------------------------------------

export function formatPrice(amount_cents: number, currency = 'USD'): string {
  const symbol =
    ({ USD: '$', EUR: '€', GBP: '£', INR: '₹' } as Record<string, string>)[
      currency
    ] ?? '';
  return `${symbol}${(amount_cents / 100).toFixed(2)}`;
}

export function formatDiscount(p: PromotionPreview): string {
  if (p.discount_type === 'percent') return `${p.discount_value}% off`;
  return `$${(p.discount_value / 100).toFixed(2)} off`;
}

export const CATEGORY_LABELS: Record<VendorCategory, string> = {
  salon: 'Salon',
  spa: 'Spa',
  gym: 'Gym',
  fitness_studio: 'Fitness studio',
  yoga: 'Yoga',
  nail_bar: 'Nail bar',
  beauty_clinic: 'Beauty clinic',
  wellness_center: 'Wellness',
  dermatology: 'Dermatology',
  cosmetology: 'Cosmetology',
};
