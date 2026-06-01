'use client';

import { api } from './api';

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

export interface SubscriptionPlanCreate {
  name: string;
  description?: string;
  perks?: string;
  billing_period: BillingPeriod;
  price_amount_cents: number;
  price_currency: string;
  max_concurrent_visits?: number | null;
  is_active?: boolean;
}

export interface SubscriptionPlanUpdate {
  name?: string;
  description?: string;
  perks?: string;
  billing_period?: BillingPeriod;
  price_amount_cents?: number;
  price_currency?: string;
  max_concurrent_visits?: number | null;
  is_active?: boolean;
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

export function listMyPlans(): Promise<SubscriptionPlan[]> {
  return api<SubscriptionPlan[]>('/api/v1/vendors/me/plans');
}

export function createMyPlan(
  data: SubscriptionPlanCreate,
): Promise<SubscriptionPlan> {
  return api<SubscriptionPlan>('/api/v1/vendors/me/plans', {
    method: 'POST',
    body: data,
  });
}

export function updateMyPlan(
  id: string,
  data: SubscriptionPlanUpdate,
): Promise<SubscriptionPlan> {
  return api<SubscriptionPlan>(`/api/v1/vendors/me/plans/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function listMySubscribers(): Promise<Subscription[]> {
  return api<Subscription[]>('/api/v1/vendors/me/subscriptions');
}

export const BILLING_LABEL: Record<BillingPeriod, string> = {
  monthly: '/ month',
  quarterly: '/ 3 months',
  yearly: '/ year',
};

export interface SubscriptionStats {
  active_count: number;
  new_in_30d: number;
  cancelled_in_30d: number;
  expired_count: number;
  plans_active: number;
  mrr_cents_by_currency: Record<string, number>;
}

export function getMySubscriptionStats(): Promise<SubscriptionStats> {
  return api<SubscriptionStats>('/api/v1/vendors/me/subscriptions/stats');
}
