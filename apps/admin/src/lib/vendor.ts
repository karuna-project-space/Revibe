'use client';

import { api } from './api';

export type VendorStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'suspended';

export interface VendorLocation {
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

export interface VendorDocument {
  id: string;
  doc_type: string;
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
  category: string;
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

export function listVendors(status?: VendorStatus): Promise<Vendor[]> {
  const qs = status ? `?status=${status}` : '';
  return api<Vendor[]>(`/api/v1/admin/vendors${qs}`);
}

export function getVendor(id: string): Promise<Vendor> {
  return api<Vendor>(`/api/v1/admin/vendors/${id}`);
}

export function approveVendor(id: string): Promise<Vendor> {
  return api<Vendor>(`/api/v1/admin/vendors/${id}/approve`, { method: 'POST' });
}

export function rejectVendor(id: string, reason: string): Promise<Vendor> {
  return api<Vendor>(`/api/v1/admin/vendors/${id}/reject`, {
    method: 'POST',
    body: { reason },
  });
}
