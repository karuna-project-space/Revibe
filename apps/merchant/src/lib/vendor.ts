'use client';

import { api } from './api';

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

export type CommerceFlow = 'booking' | 'subscription';

// Mirrors the backend `app/schemas/vendor.py::CATEGORY_FLOW`. Keep in sync.
const CATEGORY_FLOW: Record<VendorCategory, CommerceFlow> = {
  salon: 'booking',
  spa: 'booking',
  nail_bar: 'booking',
  beauty_clinic: 'booking',
  dermatology: 'booking',
  cosmetology: 'booking',
  wellness_center: 'booking',
  gym: 'subscription',
  fitness_studio: 'subscription',
  yoga: 'subscription',
};

export function flowForCategory(c: VendorCategory): CommerceFlow {
  return CATEGORY_FLOW[c] ?? 'booking';
}

export type VendorStatus = 'draft' | 'pending_review' | 'approved' | 'rejected' | 'suspended';

export type DocType =
  | 'company_registration'
  | 'gst_certificate'
  | 'pan'
  | 'tax_certificate'
  | 'business_license'
  | 'id_proof'
  | 'address_proof';

export interface VendorLocationImage {
  id: string;
  location_id: string;
  url: string;
  sort_order: number;
}

export interface VendorLocation {
  id: string;
  region_id: string | null;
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
  cover_image_url: string | null;
  gallery: VendorLocationImage[];
}

export interface VendorDocument {
  id: string;
  doc_type: DocType;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  created_at: string;
}

export interface Vendor {
  id: string;
  owner_user_id: string;
  name: string;
  slug: string;
  category: VendorCategory;
  description: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  status: VendorStatus;
  submitted_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  locations?: VendorLocation[];
  documents?: VendorDocument[];
}

export interface VendorCreate {
  name: string;
  category: VendorCategory;
  description?: string;
  contact_email?: string;
  contact_phone?: string;
}

export interface VendorLocationCreate {
  region_id: string;
  label?: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  state?: string;
  country: string;
  postal_code?: string;
  lat: number;
  lng: number;
  is_primary?: boolean;
}

export async function getMyVendor(): Promise<Vendor | null> {
  try {
    return await api<Vendor>('/api/v1/vendors/me');
  } catch (e: unknown) {
    if (typeof e === 'object' && e && 'status' in e && (e as { status: number }).status === 404) {
      return null;
    }
    throw e;
  }
}

export async function createMyVendor(data: VendorCreate): Promise<Vendor> {
  return api<Vendor>('/api/v1/vendors/me', { method: 'POST', body: data });
}

export async function addLocation(data: VendorLocationCreate): Promise<VendorLocation> {
  return api<VendorLocation>('/api/v1/vendors/me/locations', { method: 'POST', body: data });
}

export async function uploadDocument(docType: DocType, file: File): Promise<VendorDocument> {
  const form = new FormData();
  form.append('doc_type', docType);
  form.append('file', file);
  return api<VendorDocument>('/api/v1/vendors/me/documents', {
    method: 'POST',
    body: form,
  });
}

export async function uploadLocationCover(
  locationId: string,
  file: File,
): Promise<VendorLocation> {
  const form = new FormData();
  form.append('file', file);
  return api<VendorLocation>(
    `/api/v1/vendors/me/locations/${locationId}/cover`,
    { method: 'PUT', body: form },
  );
}

export async function addLocationGalleryImage(
  locationId: string,
  file: File,
): Promise<VendorLocationImage> {
  const form = new FormData();
  form.append('file', file);
  return api<VendorLocationImage>(
    `/api/v1/vendors/me/locations/${locationId}/gallery`,
    { method: 'POST', body: form },
  );
}

export async function deleteLocationGalleryImage(
  locationId: string,
  imageId: string,
): Promise<void> {
  return api<void>(
    `/api/v1/vendors/me/locations/${locationId}/gallery/${imageId}`,
    { method: 'DELETE' },
  );
}

export async function submitForReview(): Promise<Vendor> {
  return api<Vendor>('/api/v1/vendors/me/submit', { method: 'POST' });
}
