'use client';

import { api } from './api';

export interface GiftCardOffering {
  id: string;
  vendor_id: string;
  is_active: boolean;
  denominations_cents: number[];
  allow_custom_amount: boolean;
  min_amount_cents: number | null;
  max_amount_cents: number | null;
  validity_days: number;
  currency: string;
}

export interface OfferingInput {
  is_active: boolean;
  denominations_cents: number[];
  allow_custom_amount: boolean;
  min_amount_cents?: number | null;
  max_amount_cents?: number | null;
  validity_days: number;
  currency: string;
}

export function getMyOffering(): Promise<GiftCardOffering | null> {
  return api<GiftCardOffering | null>('/api/v1/vendors/me/gift-card-offering');
}

export function upsertMyOffering(data: OfferingInput): Promise<GiftCardOffering> {
  return api<GiftCardOffering>('/api/v1/vendors/me/gift-card-offering', {
    method: 'PUT',
    body: data,
  });
}
