'use client';

import { api } from './api';

export interface VendorRatingSummary {
  vendor_id: string;
  name: string;
  category: string;
  rating_avg: number | null;
  rating_count: number;
  cancellation_rate: number;
  total_bookings: number;
}

export interface AdminOverview {
  vendors_total: number;
  vendors_approved: number;
  vendors_pending_review: number;

  bookings_total: number;
  bookings_cancelled: number;
  bookings_cancellation_rate: number;
  cancelled_by_customer: number;
  cancelled_by_vendor: number;

  bookings_last_30d: number;
  cancelled_last_30d: number;
  cancellation_rate_last_30d: number;

  platform_rating_avg: number | null;
  platform_rating_count: number;

  pending_fees: {
    count: number;
    total_cents_by_currency: Record<string, number>;
  };

  top_rated: VendorRatingSummary[];
  worst_cancellation: VendorRatingSummary[];
}

export function getAdminOverview(): Promise<AdminOverview> {
  return api<AdminOverview>('/api/v1/admin/stats/overview');
}
