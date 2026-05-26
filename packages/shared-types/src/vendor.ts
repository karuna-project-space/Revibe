import type { AuditFields, GeoPoint, UUID } from './common';

export type VendorCategory =
  | 'salon'
  | 'spa'
  | 'gym'
  | 'fitness_studio'
  | 'yoga'
  | 'nail_bar'
  | 'beauty_clinic'
  | 'wellness_center'
  | 'dermatology'
  | 'cosmetology';

export type VendorStatus = 'pending_review' | 'approved' | 'rejected' | 'suspended';

export interface VendorLocation {
  id: UUID;
  vendorId: UUID;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  geo: GeoPoint;
}

export interface Vendor extends AuditFields {
  id: UUID;
  ownerUserId: UUID;
  name: string;
  category: VendorCategory;
  status: VendorStatus;
  rating?: number;
  primaryLocationId?: UUID;
}
