import { api } from './client';

export interface PromotionPreview {
  id: string;
  title: string;
  description: string | null;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  requires_code: boolean;
}

export function listVendorPromotions(vendorId: string): Promise<PromotionPreview[]> {
  return api<PromotionPreview[]>(`/api/v1/vendors/${vendorId}/promotions`, {
    auth: false,
  });
}

export function formatDiscount(p: PromotionPreview): string {
  if (p.discount_type === 'percent') return `${p.discount_value}% off`;
  return `$${(p.discount_value / 100).toFixed(2)} off`;
}
