import { api } from './client';

export type BillingPeriod = 'monthly' | 'quarterly' | 'yearly';
export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'expired';

export interface SubscriptionPlan {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  perks: string | null;
  billing_period: BillingPeriod;
  price_amount_cents: number;
  price_currency: string;
  max_concurrent_visits: number | null;
  is_active: boolean;
}

export interface Subscription {
  id: string;
  customer_id: string;
  vendor_id: string;
  plan_id: string;
  started_at: string;
  current_period_start: string;
  current_period_end: string;
  status: SubscriptionStatus;
  auto_renew: boolean;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
}

export interface SubscriptionDetail extends Subscription {
  plan: SubscriptionPlan;
  vendor_name: string;
  vendor_slug: string;
}

export function listVendorPlans(vendorId: string): Promise<SubscriptionPlan[]> {
  return api<SubscriptionPlan[]>(`/api/v1/vendors/${vendorId}/plans`, {
    auth: false,
  });
}

export function listMySubscriptions(): Promise<SubscriptionDetail[]> {
  return api<SubscriptionDetail[]>('/api/v1/subscriptions/me');
}

export function subscribe(planId: string): Promise<Subscription> {
  return api<Subscription>('/api/v1/subscriptions', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId }),
  });
}

export function cancelSubscription(id: string): Promise<Subscription> {
  return api<Subscription>(`/api/v1/subscriptions/${id}/cancel`, {
    method: 'POST',
  });
}

export const BILLING_LABEL: Record<BillingPeriod, string> = {
  monthly: '/ month',
  quarterly: '/ 3 months',
  yearly: '/ year',
};
