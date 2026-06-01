'use client';

import { api } from './api';

export interface TreatmentPackage {
  id: string;
  vendor_id: string;
  service_id: string;
  name: string;
  description: string | null;
  session_count: number;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active: boolean;
}

export interface TreatmentPackageInput {
  service_id: string;
  name: string;
  description?: string;
  session_count: number;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active?: boolean;
}

export function listMyTreatmentPackages(): Promise<TreatmentPackage[]> {
  return api<TreatmentPackage[]>('/api/v1/vendors/me/treatment-packages');
}

export function createTreatmentPackage(
  data: TreatmentPackageInput,
): Promise<TreatmentPackage> {
  return api<TreatmentPackage>('/api/v1/vendors/me/treatment-packages', {
    method: 'POST',
    body: data,
  });
}

export function updateTreatmentPackage(
  id: string,
  data: Partial<TreatmentPackageInput>,
): Promise<TreatmentPackage> {
  return api<TreatmentPackage>(`/api/v1/vendors/me/treatment-packages/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function deleteTreatmentPackage(id: string): Promise<void> {
  return api<void>(`/api/v1/vendors/me/treatment-packages/${id}`, {
    method: 'DELETE',
  });
}
