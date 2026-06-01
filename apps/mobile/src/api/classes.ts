import { api } from './client';

export type ClassType = 'yoga_class' | 'meditation' | 'retreat' | 'corporate';

export const CLASS_TYPE_LABELS: Record<ClassType, string> = {
  yoga_class: 'Yoga',
  meditation: 'Meditation',
  retreat: 'Retreat',
  corporate: 'Corporate',
};

export interface ClassSession {
  id: string;
  template_id: string;
  vendor_id: string;
  location_id: string | null;
  instructor_staff_id: string | null;
  title: string;
  class_type: ClassType;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked_count: number;
  status: string;
  credit_cost: number;
  membership_eligible: boolean;
  seats_left: number;
}

export interface ClassPackage {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  credit_count: number;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active: boolean;
}

export interface CustomerPackage {
  id: string;
  vendor_id: string;
  package_id: string;
  credits_total: number;
  credits_remaining: number;
  purchased_at: string;
  expires_at: string;
  status: string;
}

export interface ClassBooking {
  id: string;
  session_id: string;
  vendor_id: string;
  payment_method: string;
  customer_package_id: string | null;
  subscription_id: string | null;
  credits_spent: number;
  status: string;
}

export interface MyClassBooking {
  booking: ClassBooking;
  session: ClassSession;
}

export type PaymentMethod = 'package' | 'membership';

// ---- Public ------------------------------------------------------------

export function listVendorClasses(vendorId: string): Promise<ClassSession[]> {
  return api<ClassSession[]>(`/api/v1/vendors/${vendorId}/classes`, {
    auth: false,
  });
}

export function listVendorClassPackages(
  vendorId: string,
): Promise<ClassPackage[]> {
  return api<ClassPackage[]>(`/api/v1/vendors/${vendorId}/class-packages`, {
    auth: false,
  });
}

// ---- Customer ----------------------------------------------------------

export function purchaseClassPackage(
  vendorId: string,
  packageId: string,
): Promise<CustomerPackage> {
  return api<CustomerPackage>(
    `/api/v1/vendors/${vendorId}/class-packages/${packageId}/purchase`,
    { method: 'POST' },
  );
}

export function bookClass(
  sessionId: string,
  paymentMethod: PaymentMethod,
  customerPackageId?: string,
): Promise<ClassBooking> {
  return api<ClassBooking>(`/api/v1/classes/sessions/${sessionId}/book`, {
    method: 'POST',
    body: JSON.stringify({
      payment_method: paymentMethod,
      customer_package_id: customerPackageId ?? null,
    }),
  });
}

export function cancelClassBooking(bookingId: string): Promise<void> {
  return api<void>(`/api/v1/classes/bookings/${bookingId}/cancel`, {
    method: 'POST',
  });
}

export function listMyClassBookings(
  upcomingOnly = false,
): Promise<MyClassBooking[]> {
  return api<MyClassBooking[]>(
    `/api/v1/classes/me/bookings?upcoming_only=${upcomingOnly}`,
  );
}

export function listMyClassPackages(
  vendorId?: string,
  activeOnly = false,
): Promise<CustomerPackage[]> {
  const qs = new URLSearchParams();
  if (vendorId) qs.set('vendor_id', vendorId);
  if (activeOnly) qs.set('active_only', 'true');
  const s = qs.toString();
  return api<CustomerPackage[]>(`/api/v1/classes/me/packages${s ? `?${s}` : ''}`);
}
