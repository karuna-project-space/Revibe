'use client';

import { api } from './api';

export type FeeStatus = 'pending' | 'applied' | 'waived';

export interface CancellationFee {
  id: string;
  user_id: string;
  source_booking_id: string | null;
  amount_cents: number;
  currency: string;
  status: FeeStatus;
  applied_to_booking_id: string | null;
  applied_at: string | null;
  waived_by: string | null;
  waived_at: string | null;
  waived_reason: string | null;
  created_at: string;
}

export function listCancellationFees(
  status?: FeeStatus,
): Promise<CancellationFee[]> {
  const qs = status ? `?status=${status}` : '';
  return api<CancellationFee[]>(`/api/v1/admin/cancellation-fees${qs}`);
}

export function waiveFee(id: string, reason: string): Promise<CancellationFee> {
  return api<CancellationFee>(`/api/v1/admin/cancellation-fees/${id}/waive`, {
    method: 'POST',
    body: { reason },
  });
}
