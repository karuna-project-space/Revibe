import { api } from './client';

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

export interface CustomerTreatmentPackage {
  id: string;
  vendor_id: string;
  package_id: string;
  service_id: string;
  sessions_total: number;
  sessions_remaining: number;
  purchased_at: string;
  expires_at: string;
  status: string;
  vendor_name?: string | null;
  service_name?: string | null;
}

export function listVendorTreatmentPackages(
  vendorId: string,
): Promise<TreatmentPackage[]> {
  return api<TreatmentPackage[]>(
    `/api/v1/vendors/${vendorId}/treatment-packages`,
    { auth: false },
  );
}

export function purchaseTreatmentPackage(
  vendorId: string,
  packageId: string,
): Promise<CustomerTreatmentPackage> {
  return api<CustomerTreatmentPackage>(
    `/api/v1/vendors/${vendorId}/treatment-packages/${packageId}/purchase`,
    { method: 'POST' },
  );
}

export function listMyTreatmentPackages(
  vendorId?: string,
  activeOnly = false,
): Promise<CustomerTreatmentPackage[]> {
  const qs = new URLSearchParams();
  if (vendorId) qs.set('vendor_id', vendorId);
  if (activeOnly) qs.set('active_only', 'true');
  const s = qs.toString();
  return api<CustomerTreatmentPackage[]>(
    `/api/v1/treatment-packages/me${s ? `?${s}` : ''}`,
  );
}
