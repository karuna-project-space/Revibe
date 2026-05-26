import { api } from './client';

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

export interface SearchLocation {
  address_line1: string | null;
  city: string | null;
  country: string | null;
  lat: number | null;
  lng: number | null;
}

export interface SearchHit {
  vendor_id: string;
  name: string;
  slug: string;
  category: VendorCategory;
  description: string | null;
  primary_location: SearchLocation;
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

export interface SearchParams {
  q?: string;
  category?: VendorCategory;
  country?: string;
  lat?: number;
  lng?: number;
  radius_km?: number;
  min_rating?: number;
  max_price_cents?: number;
  sort_by?: SortBy;
  limit?: number;
  offset?: number;
}

export async function search(params: SearchParams): Promise<SearchResult> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.category) qs.set('category', params.category);
  if (params.country) qs.set('country', params.country.toUpperCase());
  if (params.lat !== undefined && params.lng !== undefined) {
    qs.set('lat', String(params.lat));
    qs.set('lng', String(params.lng));
  }
  if (params.radius_km !== undefined) qs.set('radius_km', String(params.radius_km));
  if (params.min_rating !== undefined) qs.set('min_rating', String(params.min_rating));
  if (params.max_price_cents !== undefined)
    qs.set('max_price_cents', String(params.max_price_cents));
  if (params.sort_by) qs.set('sort_by', params.sort_by);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const query = qs.toString();
  return api<SearchResult>(`/api/v1/search/${query ? `?${query}` : ''}`, { auth: false });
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

export function getPublicVendor(id: string): Promise<PublicVendor> {
  return api<PublicVendor>(`/api/v1/vendors/${id}`, { auth: false });
}
