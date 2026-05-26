import { api } from './client';

export interface Review {
  id: string;
  booking_id: string;
  customer_id: string;
  vendor_id: string;
  rating: number;
  body: string | null;
  created_at: string;
}

export interface VendorRating {
  rating_avg: number | null;
  rating_count: number;
}

export function listVendorReviews(
  vendorId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<Review[]> {
  const qs = new URLSearchParams();
  if (opts.limit !== undefined) qs.set('limit', String(opts.limit));
  if (opts.offset !== undefined) qs.set('offset', String(opts.offset));
  const query = qs.toString();
  return api<Review[]>(
    `/api/v1/vendors/${vendorId}/reviews${query ? `?${query}` : ''}`,
    { auth: false },
  );
}

export function getVendorRating(vendorId: string): Promise<VendorRating> {
  return api<VendorRating>(`/api/v1/vendors/${vendorId}/rating`, { auth: false });
}

export function listMyReviews(): Promise<Review[]> {
  return api<Review[]>('/api/v1/reviews/me');
}

export function createReviewForBooking(
  bookingId: string,
  rating: number,
  body?: string,
): Promise<Review> {
  return api<Review>(`/api/v1/bookings/${bookingId}/review`, {
    method: 'POST',
    body: JSON.stringify({ rating, body }),
  });
}
