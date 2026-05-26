'use client';

import { api } from './api';

export interface HoursDay {
  id?: string;
  day_of_week: number; // 0=Mon … 6=Sun
  is_closed: boolean;
  open_time: string | null; // "09:00:00"
  close_time: string | null;
}

export const DAY_LABELS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export function listMyHours(): Promise<HoursDay[]> {
  return api<HoursDay[]>('/api/v1/vendors/me/hours');
}

export function updateMyHours(days: HoursDay[]): Promise<HoursDay[]> {
  return api<HoursDay[]>('/api/v1/vendors/me/hours', {
    method: 'PUT',
    body: { days },
  });
}

export function defaultWeek(): HoursDay[] {
  return Array.from({ length: 7 }, (_, i) => ({
    day_of_week: i,
    is_closed: i === 6, // Sunday closed by default
    open_time: i === 6 ? null : '09:00:00',
    close_time: i === 6 ? null : '18:00:00',
  }));
}

export function formatTimeHm(t: string | null): string {
  if (!t) return '—';
  // Server returns "HH:MM:SS"; chop to HH:MM for display
  return t.slice(0, 5);
}
