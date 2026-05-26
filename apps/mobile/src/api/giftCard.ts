import { api } from './client';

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

export interface GiftCard {
  id: string;
  vendor_id: string;
  code: string;
  purchaser_user_id: string;
  recipient_name: string | null;
  recipient_email: string | null;
  message: string | null;
  initial_amount_cents: number;
  current_balance_cents: number;
  currency: string;
  expires_at: string;
  purchased_at: string;
  status: 'active' | 'redeemed' | 'expired';
}

export interface GiftCardBalance {
  vendor_id: string;
  current_balance_cents: number;
  currency: string;
  expires_at: string;
  status: 'active' | 'redeemed' | 'expired';
}

export function getVendorOffering(vendorId: string): Promise<GiftCardOffering | null> {
  return api<GiftCardOffering | null>(
    `/api/v1/vendors/${vendorId}/gift-card-offering`,
    { auth: false },
  );
}

export function purchaseGiftCard(payload: {
  vendor_id: string;
  amount_cents: number;
  recipient_name?: string;
  recipient_email?: string;
  message?: string;
}): Promise<GiftCard> {
  return api<GiftCard>('/api/v1/gift-cards', { method: 'POST', body: JSON.stringify(payload) });
}

export function listMyGiftCards(): Promise<GiftCard[]> {
  return api<GiftCard[]>('/api/v1/gift-cards/me');
}

export function getGiftCardBalance(code: string): Promise<GiftCardBalance> {
  return api<GiftCardBalance>(
    `/api/v1/gift-cards/balance/${encodeURIComponent(code)}`,
  );
}
