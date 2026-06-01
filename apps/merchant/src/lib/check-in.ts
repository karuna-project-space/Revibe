'use client';

import { api } from './api';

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
}

export interface CheckInStats {
  today_count: number;
  window_days: number;
  window_count: number;
  distinct_members: number;
}

export interface Member {
  subscription_id: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  plan_id: string;
  plan_name: string;
  plan_price_cents: number;
  plan_currency: string;
  status: string;
  started_at: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  last_check_in_at: string | null;
  visit_count: number;
}

export function listMembers(): Promise<Member[]> {
  return api<Member[]>('/api/v1/vendors/me/members');
}

export function listRecentCheckIns(limit = 50): Promise<CheckIn[]> {
  return api<CheckIn[]>(`/api/v1/vendors/me/check-ins?limit=${limit}`);
}

export function getCheckInStats(): Promise<CheckInStats> {
  return api<CheckInStats>('/api/v1/vendors/me/check-ins/stats');
}

export function logCheckIn(customerId: string): Promise<CheckIn> {
  return api<CheckIn>('/api/v1/vendors/me/check-ins', {
    method: 'POST',
    body: { customer_id: customerId },
  });
}
