'use client';

import { api } from './api';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface VendorBooking {
  id: string;
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  service_id: string;
  service_name: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  total_amount_cents: number;
  currency: string;
  notes: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  cancellation_reason?: string | null;
  rescheduled_at?: string | null;
  rescheduled_count?: number;
  treatment_package_id?: string | null;
  parent_booking_id?: string | null;
  followup_recommended_at?: string | null;
  created_at: string;
}

export type BookingFilter = 'upcoming' | 'past' | 'all';

export function listVendorBookings(
  filter: BookingFilter = 'upcoming',
  currency?: string | null,
): Promise<VendorBooking[]> {
  const qs = new URLSearchParams({ filter });
  if (currency) qs.set('currency', currency);
  return api<VendorBooking[]>(`/api/v1/vendor-bookings/?${qs.toString()}`);
}

export function cancelBooking(
  id: string,
  reason?: string,
): Promise<VendorBooking> {
  return api<VendorBooking>(`/api/v1/vendor-bookings/${id}/cancel`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}

export function recommendFollowUp(
  id: string,
  recommendedAt: string | null,
): Promise<VendorBooking> {
  return api<VendorBooking>(
    `/api/v1/vendor-bookings/${id}/recommend-followup`,
    { method: 'POST', body: { recommended_at: recommendedAt } },
  );
}

export function scheduleFollowUp(
  id: string,
  startsAt: string,
  notes?: string,
): Promise<VendorBooking> {
  return api<VendorBooking>(
    `/api/v1/vendor-bookings/${id}/schedule-followup`,
    { method: 'POST', body: { starts_at: startsAt, notes: notes || undefined } },
  );
}

export interface VendorBookingStats {
  total_bookings: number;
  upcoming_count: number;
  completed_count: number;
  cancelled_count: number;
  cancelled_by_customer: number;
  cancelled_by_vendor: number;
  no_show_count: number;
  cancellation_rate: number;
  rating_avg: number | null;
  rating_count: number;
}

export interface VendorReview {
  id: string;
  rating: number;
  body: string | null;
  created_at: string;
  customer_name: string | null;
  service_name: string | null;
  booking_id: string;
}

export interface AnalyticsFilters {
  from?: string | null;
  to?: string | null;
  currency?: string | null;
  location_id?: string | null;
}

function analyticsQS(filters?: AnalyticsFilters): string {
  if (!filters) return '';
  const qs = new URLSearchParams();
  if (filters.from) qs.set('from', filters.from);
  if (filters.to) qs.set('to', filters.to);
  if (filters.currency) qs.set('currency', filters.currency);
  if (filters.location_id) qs.set('location_id', filters.location_id);
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export function getVendorStats(
  filters?: AnalyticsFilters,
): Promise<VendorBookingStats> {
  return api<VendorBookingStats>(
    `/api/v1/vendor-bookings/stats${analyticsQS(filters)}`,
  );
}

export function listVendorReviews(
  filters?: AnalyticsFilters,
): Promise<VendorReview[]> {
  return api<VendorReview[]>(
    `/api/v1/vendor-bookings/reviews${analyticsQS(filters)}`,
  );
}

export function formatPrice(cents: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(0)}`;
  }
}
