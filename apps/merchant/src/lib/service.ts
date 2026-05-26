'use client';

import { api } from './api';

export interface Service {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_amount_cents: number;
  price_currency: string;
  is_active: boolean;
  requires_consultation: boolean;
}

export interface ServiceCreate {
  name: string;
  description?: string;
  duration_minutes: number;
  price_amount_cents: number;
  price_currency?: string;
  requires_consultation?: boolean;
}

export interface ServiceUpdate {
  name?: string;
  description?: string;
  duration_minutes?: number;
  price_amount_cents?: number;
  price_currency?: string;
  is_active?: boolean;
  requires_consultation?: boolean;
}

export function listMyServices(): Promise<Service[]> {
  return api<Service[]>('/api/v1/vendors/me/services');
}

export function createMyService(data: ServiceCreate): Promise<Service> {
  return api<Service>('/api/v1/vendors/me/services', { method: 'POST', body: data });
}

export function updateMyService(id: string, data: ServiceUpdate): Promise<Service> {
  return api<Service>(`/api/v1/vendors/me/services/${id}`, {
    method: 'PATCH',
    body: data,
  });
}
