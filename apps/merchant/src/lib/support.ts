'use client';

import { api } from './api';

export type SupportCategory =
  | 'bookings'
  | 'payments'
  | 'profile'
  | 'promotions'
  | 'gift_cards'
  | 'technical'
  | 'other';

export type SupportStatus = 'open' | 'awaiting_customer' | 'resolved' | 'closed';

export interface SupportTicket {
  id: string;
  raised_by_user_id: string;
  vendor_id: string | null;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  created_at: string;
  updated_at: string;
}

export interface SupportMessage {
  id: string;
  ticket_id: string;
  author_user_id: string;
  author_role: 'vendor' | 'admin';
  body: string;
  created_at: string;
}

export interface SupportTicketDetail extends SupportTicket {
  messages: SupportMessage[];
}

export const CATEGORY_LABELS: Record<SupportCategory, string> = {
  bookings: 'Bookings',
  payments: 'Payments',
  profile: 'Profile / KYC',
  promotions: 'Promotions',
  gift_cards: 'Gift cards',
  technical: 'Technical issue',
  other: 'Something else',
};

export const STATUS_LABELS: Record<SupportStatus, string> = {
  open: 'Open',
  awaiting_customer: 'Awaiting you',
  resolved: 'Resolved',
  closed: 'Closed',
};

export function listMyTickets(): Promise<SupportTicket[]> {
  return api<SupportTicket[]>('/api/v1/support/me/tickets');
}

export function getMyTicket(id: string): Promise<SupportTicketDetail> {
  return api<SupportTicketDetail>(`/api/v1/support/me/tickets/${id}`);
}

export function createTicket(data: {
  subject: string;
  category: SupportCategory;
  body: string;
}): Promise<SupportTicket> {
  return api<SupportTicket>('/api/v1/support/me/tickets', {
    method: 'POST',
    body: data,
  });
}

export function replyToTicket(
  id: string,
  body: string,
): Promise<SupportMessage> {
  return api<SupportMessage>(`/api/v1/support/me/tickets/${id}/messages`, {
    method: 'POST',
    body: { body },
  });
}
