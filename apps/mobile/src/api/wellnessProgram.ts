import { api } from './client';

export interface WellnessProgramItem {
  id: string;
  service_id: string;
  quantity: number;
  position: number;
  service_name: string | null;
}

export interface WellnessProgram {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active: boolean;
  items: WellnessProgramItem[];
}

export interface CustomerProgramCredit {
  id: string;
  service_id: string;
  total: number;
  remaining: number;
  service_name?: string | null;
}

export interface CustomerWellnessProgram {
  id: string;
  vendor_id: string;
  program_id: string;
  purchased_at: string;
  expires_at: string;
  status: string;
  program_name?: string | null;
  vendor_name?: string | null;
  credits: CustomerProgramCredit[];
}

export function listVendorWellnessPrograms(
  vendorId: string,
): Promise<WellnessProgram[]> {
  return api<WellnessProgram[]>(
    `/api/v1/vendors/${vendorId}/wellness-programs`,
    { auth: false },
  );
}

export function purchaseWellnessProgram(
  vendorId: string,
  programId: string,
): Promise<CustomerWellnessProgram> {
  return api<CustomerWellnessProgram>(
    `/api/v1/vendors/${vendorId}/wellness-programs/${programId}/purchase`,
    { method: 'POST' },
  );
}

export function listMyWellnessPrograms(
  vendorId?: string,
  activeOnly = false,
): Promise<CustomerWellnessProgram[]> {
  const qs = new URLSearchParams();
  if (vendorId) qs.set('vendor_id', vendorId);
  if (activeOnly) qs.set('active_only', 'true');
  const s = qs.toString();
  return api<CustomerWellnessProgram[]>(
    `/api/v1/wellness-programs/me${s ? `?${s}` : ''}`,
  );
}
