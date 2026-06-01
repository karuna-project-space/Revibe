'use client';

import { api } from './api';

export type ClassType = 'yoga_class' | 'meditation' | 'retreat' | 'corporate';

export const CLASS_TYPE_LABELS: Record<ClassType, string> = {
  yoga_class: 'Yoga class',
  meditation: 'Meditation',
  retreat: 'Retreat',
  corporate: 'Corporate',
};

export interface ScheduleRule {
  id: string;
  day_of_week: number; // Monday=0 … Sunday=6
  start_time: string; // "HH:MM:SS"
}

export interface ScheduleRuleInput {
  day_of_week: number;
  start_time: string; // "HH:MM" or "HH:MM:SS"
}

export interface ClassTemplate {
  id: string;
  vendor_id: string;
  location_id: string | null;
  instructor_staff_id: string | null;
  title: string;
  description: string | null;
  class_type: ClassType;
  capacity: number;
  duration_minutes: number;
  credit_cost: number;
  membership_eligible: boolean;
  is_active: boolean;
  schedule: ScheduleRule[];
}

export interface ClassTemplateInput {
  title: string;
  description?: string;
  class_type?: ClassType;
  location_id?: string | null;
  instructor_staff_id?: string | null;
  capacity?: number;
  duration_minutes?: number;
  credit_cost?: number;
  membership_eligible?: boolean;
  is_active?: boolean;
}

export interface ClassSession {
  id: string;
  template_id: string;
  vendor_id: string;
  location_id: string | null;
  instructor_staff_id: string | null;
  title: string;
  class_type: ClassType;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked_count: number;
  status: string;
  credit_cost: number;
  membership_eligible: boolean;
  seats_left: number;
}

export interface RosterEntry {
  id: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  payment_method: string;
  status: string;
}

export interface ClassPackage {
  id: string;
  vendor_id: string;
  name: string;
  description: string | null;
  credit_count: number;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active: boolean;
}

export interface ClassPackageInput {
  name: string;
  description?: string;
  credit_count: number;
  price_amount_cents: number;
  price_currency: string;
  validity_days: number;
  is_active?: boolean;
}

// ---- Templates ----------------------------------------------------------

export function listMyClassTemplates(): Promise<ClassTemplate[]> {
  return api<ClassTemplate[]>('/api/v1/vendors/me/classes/templates');
}

export function createClassTemplate(
  data: ClassTemplateInput,
): Promise<ClassTemplate> {
  return api<ClassTemplate>('/api/v1/vendors/me/classes/templates', {
    method: 'POST',
    body: data,
  });
}

export function updateClassTemplate(
  id: string,
  data: Partial<ClassTemplateInput>,
): Promise<ClassTemplate> {
  return api<ClassTemplate>(`/api/v1/vendors/me/classes/templates/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function deleteClassTemplate(id: string): Promise<void> {
  return api<void>(`/api/v1/vendors/me/classes/templates/${id}`, {
    method: 'DELETE',
  });
}

export function replaceSchedule(
  templateId: string,
  rules: ScheduleRuleInput[],
): Promise<ScheduleRule[]> {
  return api<ScheduleRule[]>(
    `/api/v1/vendors/me/classes/templates/${templateId}/schedule`,
    { method: 'PUT', body: { rules } },
  );
}

export function generateSessions(
  templateId: string,
  weeksAhead: number,
): Promise<ClassSession[]> {
  return api<ClassSession[]>(
    `/api/v1/vendors/me/classes/templates/${templateId}/generate`,
    { method: 'POST', body: { weeks_ahead: weeksAhead } },
  );
}

// ---- Sessions -----------------------------------------------------------

export function listMySessions(templateId?: string): Promise<ClassSession[]> {
  const qs = templateId ? `?template_id=${templateId}` : '';
  return api<ClassSession[]>(`/api/v1/vendors/me/classes/sessions${qs}`);
}

export function getSessionRoster(sessionId: string): Promise<RosterEntry[]> {
  return api<RosterEntry[]>(
    `/api/v1/vendors/me/classes/sessions/${sessionId}/roster`,
  );
}

export function cancelSession(sessionId: string): Promise<void> {
  return api<void>(
    `/api/v1/vendors/me/classes/sessions/${sessionId}/cancel`,
    { method: 'POST' },
  );
}

// ---- Packages -----------------------------------------------------------

export function listMyClassPackages(): Promise<ClassPackage[]> {
  return api<ClassPackage[]>('/api/v1/vendors/me/class-packages');
}

export function createClassPackage(
  data: ClassPackageInput,
): Promise<ClassPackage> {
  return api<ClassPackage>('/api/v1/vendors/me/class-packages', {
    method: 'POST',
    body: data,
  });
}

export function updateClassPackage(
  id: string,
  data: Partial<ClassPackageInput>,
): Promise<ClassPackage> {
  return api<ClassPackage>(`/api/v1/vendors/me/class-packages/${id}`, {
    method: 'PATCH',
    body: data,
  });
}

export function deleteClassPackage(id: string): Promise<void> {
  return api<void>(`/api/v1/vendors/me/class-packages/${id}`, {
    method: 'DELETE',
  });
}

// ---- Helpers ------------------------------------------------------------

export const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function formatRule(r: ScheduleRule): string {
  return `${DAY_LABELS[r.day_of_week] ?? '?'} ${r.start_time.slice(0, 5)}`;
}
