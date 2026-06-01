'use client';

import { api } from './api';

export interface StaffCredential {
  id: string;
  staff_id: string;
  name: string;
  issuer: string | null;
  issued_at: string | null;
  expires_at: string | null;
  proof_url: string | null;
}

export interface StaffCredentialInput {
  name: string;
  issuer?: string;
  issued_at?: string;
  expires_at?: string;
  proof_url?: string;
}

export interface StaffMember {
  id: string;
  vendor_id: string;
  name: string;
  title: string | null;
  bio: string | null;
  photo_url: string | null;
  years_experience: number | null;
  languages: string | null;
  display_order: number;
  is_active: boolean;
  credentials: StaffCredential[];
}

export interface StaffMemberInput {
  name: string;
  title?: string;
  bio?: string;
  photo_url?: string;
  years_experience?: number;
  languages?: string;
  display_order?: number;
  is_active?: boolean;
}

export interface StaffMemberUpdate extends Partial<StaffMemberInput> {}

export interface AmenityDef {
  key: string;
  label: string;
  group: string;
}

export interface VendorAmenity {
  id: string;
  vendor_id: string;
  amenity_key: string;
  custom_label: string | null;
}

export interface VendorAmenityInput {
  amenity_key: string;
  custom_label?: string;
}

export function listMyStaff(): Promise<StaffMember[]> {
  return api<StaffMember[]>('/api/v1/vendors/me/staff');
}

export function createStaff(data: StaffMemberInput): Promise<StaffMember> {
  return api<StaffMember>('/api/v1/vendors/me/staff', {
    method: 'POST',
    body: data,
  });
}

export function updateStaff(
  id: string,
  data: StaffMemberUpdate,
): Promise<StaffMember> {
  return api<StaffMember>(`/api/v1/vendors/me/staff/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function deleteStaff(id: string): Promise<void> {
  return api<void>(`/api/v1/vendors/me/staff/${id}`, { method: 'DELETE' });
}

export function addCredential(
  staffId: string,
  data: StaffCredentialInput,
): Promise<StaffCredential> {
  return api<StaffCredential>(
    `/api/v1/vendors/me/staff/${staffId}/credentials`,
    { method: 'POST', body: data },
  );
}

export function deleteCredential(
  staffId: string,
  credentialId: string,
): Promise<void> {
  return api<void>(
    `/api/v1/vendors/me/staff/${staffId}/credentials/${credentialId}`,
    { method: 'DELETE' },
  );
}

// ---- Amenities ---------------------------------------------------------

export function getAmenityCatalog(): Promise<AmenityDef[]> {
  return api<AmenityDef[]>('/api/v1/amenities/catalog', { auth: false });
}

export function listMyAmenities(): Promise<VendorAmenity[]> {
  return api<VendorAmenity[]>('/api/v1/vendors/me/amenities');
}

export function replaceMyAmenities(
  amenities: VendorAmenityInput[],
): Promise<VendorAmenity[]> {
  return api<VendorAmenity[]>('/api/v1/vendors/me/amenities', {
    method: 'PUT',
    body: { amenities },
  });
}
