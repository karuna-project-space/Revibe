'use client';

import { api } from './api';

export type DiscountType = 'percent' | 'fixed';
export type PromotionStatus = 'active' | 'paused';

export interface Promotion {
  id: string;
  vendor_id: string;
  code: string | null;
  title: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  currency: string;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  max_redemptions: number | null;
  max_per_user: number;
  status: PromotionStatus;
  created_at: string;
}

export interface PromotionCreate {
  code?: string;
  title: string;
  description?: string;
  discount_type: DiscountType;
  discount_value: number;
  currency: string;
  service_id?: string;
  starts_at: string;
  ends_at: string;
  max_redemptions?: number;
  max_per_user?: number;
}

export interface PromotionUpdate {
  title?: string;
  description?: string;
  starts_at?: string;
  ends_at?: string;
  max_redemptions?: number | null;
  max_per_user?: number;
  status?: PromotionStatus;
}

export interface PromotionStats {
  promotion_id: string;
  redemptions: number;
  discount_amount_cents: number;
}

export function listMyPromotions(currency?: string | null): Promise<Promotion[]> {
  const qs = currency ? `?currency=${currency}` : '';
  return _list(qs);
}

function _list(qs: string): Promise<Promotion[]> {
  return api<Promotion[]>(`/api/v1/vendors/me/promotions${qs}`);
}

export function createMyPromotion(data: PromotionCreate): Promise<Promotion> {
  return api<Promotion>('/api/v1/vendors/me/promotions', {
    method: 'POST',
    body: data,
  });
}

export function updateMyPromotion(
  id: string,
  data: PromotionUpdate,
): Promise<Promotion> {
  return api<Promotion>(`/api/v1/vendors/me/promotions/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function getMyPromotionStats(id: string): Promise<PromotionStats> {
  return api<PromotionStats>(`/api/v1/vendors/me/promotions/${id}/stats`);
}
