'use client';

import { api } from './api';

export interface WellnessProgramItem {
  id: string;
  service_id: string;
  quantity: number;
  position: number;
  service_name: string | null;
}

export interface WellnessProgram {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active: boolean;
  items: WellnessProgramItem[];
}

export interface WellnessProgramInput {
  name: string;
  description?: string;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active?: boolean;
}

export interface WellnessProgramItemInput {
  service_id: string;
  quantity: number;
}

export function listMyWellnessPrograms(): Promise<WellnessProgram[]> {
  return api<WellnessProgram[]>('/api/v1/vendors/me/wellness-programs');
}

export function createWellnessProgram(
  data: WellnessProgramInput,
): Promise<WellnessProgram> {
  return api<WellnessProgram>('/api/v1/vendors/me/wellness-programs', {
    method: 'POST',
    body: data,
  });
}

export function updateWellnessProgram(
  id: string,
  data: Partial<WellnessProgramInput>,
): Promise<WellnessProgram> {
  return api<WellnessProgram>(`/api/v1/vendors/me/wellness-programs/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function deleteWellnessProgram(id: string): Promise<void> {
  return api<void>(`/api/v1/vendors/me/wellness-programs/${id}`, {
    method: 'DELETE',
  });
}

export function replaceWellnessProgramItems(
  id: string,
  items: WellnessProgramItemInput[],
): Promise<WellnessProgramItem[]> {
  return api<WellnessProgramItem[]>(
    `/api/v1/vendors/me/wellness-programs/${id}/items`,
    { method: 'PUT', body: { items } },
  );
}
