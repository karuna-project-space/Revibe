import { api } from './client';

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

export function listVendorStaff(vendorId: string): Promise<StaffMember[]> {
  return api<StaffMember[]>(`/api/v1/vendors/${vendorId}/staff`, { auth: false });
}

export function listVendorAmenities(vendorId: string): Promise<VendorAmenity[]> {
  return api<VendorAmenity[]>(`/api/v1/vendors/${vendorId}/amenities`, {
    auth: false,
  });
}

export function getAmenityCatalog(): Promise<AmenityDef[]> {
  return api<AmenityDef[]>('/api/v1/amenities/catalog', { auth: false });
}
