'use client';

import { api } from './api';

export interface PlatformSettings {
  free_cancellation_hours: number;
  late_cancellation_fee_cents: number;
  late_cancellation_fee_currency: string;
}

export interface PlatformSettingsUpdate {
  free_cancellation_hours?: number;
  late_cancellation_fee_cents?: number;
  late_cancellation_fee_currency?: string;
}

export function getPlatformSettings(): Promise<PlatformSettings> {
  return api<PlatformSettings>('/api/v1/admin/settings');
}

export function updatePlatformSettings(
  data: PlatformSettingsUpdate,
): Promise<PlatformSettings> {
  return api<PlatformSettings>('/api/v1/admin/settings', {
    method: 'PATCH',
    body: data,
  });
}
