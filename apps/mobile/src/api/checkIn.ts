import { api } from './client';

export interface CheckIn {
  id: string;
  customer_id: string;
  vendor_id: string;
  location_id: string | null;
  subscription_id: string | null;
  checked_in_at: string;
  checked_out_at: string | null;
  source: 'self' | 'merchant';
  customer_name: string | null;
  customer_phone: string | null;
  vendor_name?: string | null;
}

export function selfCheckIn(vendorId: string): Promise<CheckIn> {
  return api<CheckIn>(`/api/v1/vendors/${vendorId}/check-in`, {
    method: 'POST',
  });
}

export function listMyCheckIns(limit = 20): Promise<CheckIn[]> {
  return api<CheckIn[]>(`/api/v1/check-ins/me?limit=${limit}`);
}
