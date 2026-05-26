import type { AuditFields, UUID } from './common';

export type UserRole = 'customer' | 'vendor_owner' | 'vendor_staff' | 'admin';

export interface User extends AuditFields {
  id: UUID;
  phone: string;
  email?: string;
  fullName?: string;
  role: UserRole;
  isVerified: boolean;
}
