import type { AuditFields, Money, UUID } from './common';

export interface ServiceCategory extends AuditFields {
  id: UUID;
  name: string;
  slug: string;
  parentId?: UUID;
}

export interface Service extends AuditFields {
  id: UUID;
  vendorId: UUID;
  categoryId: UUID;
  name: string;
  description?: string;
  durationMinutes: number;
  price: Money;
  isActive: boolean;
}
