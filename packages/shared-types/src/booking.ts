import type { AuditFields, ISODateString, Money, UUID } from './common';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type PaymentStatus = 'pending' | 'authorized' | 'captured' | 'refunded' | 'failed';

export interface BookingService {
  serviceId: UUID;
  staffId?: UUID;
  durationMinutes: number;
  price: Money;
}

export interface Booking extends AuditFields {
  id: UUID;
  customerId: UUID;
  vendorId: UUID;
  locationId: UUID;
  startsAt: ISODateString;
  endsAt: ISODateString;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  totalAmount: Money;
  services: BookingService[];
  notes?: string;
}
