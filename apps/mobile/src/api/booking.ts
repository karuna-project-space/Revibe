import { api } from './client';

export interface Service {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_amount_cents: number;
  price_currency: string;
  is_active: boolean;
}

export interface Slot {
  starts_at: string;
  ends_at: string;
}

export interface SlotsResponse {
  service_id: string;
  date: string;
  slots: Slot[];
}

export interface Booking {
  id: string;
  customer_id: string;
  vendor_id: string;
  service_id: string;
  location_id: string | null;
  starts_at: string;
  ends_at: string;
  status: 'pending' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
  subtotal_amount_cents?: number | null;
  discount_amount_cents?: number;
  total_amount_cents: number;
  late_fee_amount_cents?: number;
  gift_card_redeemed_cents?: number;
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

export interface PendingFee {
  id: string;
  amount_cents: number;
  currency: string;
  source_booking_id: string | null;
  created_at: string;
}

export interface CancellationQuote {
  will_charge_fee: boolean;
  free_cancellation_hours: number;
  fee_amount_cents: number;
  fee_currency: string;
}

export interface RescheduleQuote {
  can_reschedule: boolean;
  cutoff_hours: number;
  hours_until_start: number;
}

export function listVendorServices(vendorId: string): Promise<Service[]> {
  return api<Service[]>(`/api/v1/vendors/${vendorId}/services`, { auth: false });
}

export function listSlots(
  vendorId: string,
  serviceId: string,
  date: string,
): Promise<SlotsResponse> {
  return api<SlotsResponse>(
    `/api/v1/vendors/${vendorId}/services/${serviceId}/slots?date=${date}`,
    { auth: false },
  );
}

export function listMyBookings(): Promise<Booking[]> {
  return api<Booking[]>('/api/v1/bookings/me');
}

export function createBooking(payload: {
  vendor_id: string;
  service_id: string;
  starts_at: string;
  notes?: string;
  promo_code?: string;
  gift_card_code?: string;
  use_treatment_package?: boolean;
  treatment_package_id?: string;
  use_wellness_program?: boolean;
  parent_booking_id?: string;
}): Promise<Booking> {
  return api<Booking>('/api/v1/bookings/', { method: 'POST', body: JSON.stringify(payload) });
}

export function cancelBooking(id: string, reason?: string): Promise<Booking> {
  return api<Booking>(`/api/v1/bookings/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason: reason ?? null }),
  });
}

export function cancellationQuote(id: string): Promise<CancellationQuote> {
  return api<CancellationQuote>(`/api/v1/bookings/${id}/cancellation-quote`);
}

export function listPendingFees(): Promise<PendingFee[]> {
  return api<PendingFee[]>('/api/v1/bookings/me/pending-fees');
}

export function rescheduleQuote(id: string): Promise<RescheduleQuote> {
  return api<RescheduleQuote>(`/api/v1/bookings/${id}/reschedule-quote`);
}

export function rescheduleBooking(id: string, startsAt: string): Promise<Booking> {
  return api<Booking>(`/api/v1/bookings/${id}/reschedule`, {
    method: 'POST',
    body: JSON.stringify({ starts_at: startsAt }),
  });
}

export function formatPrice(amount_cents: number, currency: string): string {
  const symbol = ({ USD: '$', EUR: '€', GBP: '£', INR: '₹' } as Record<string, string>)[currency] ?? '';
  return `${symbol}${(amount_cents / 100).toFixed(2)}`;
}
