'use client';

import { useSyncExternalStore } from 'react';

import { api } from './api';
import { tokens } from './auth-store';

interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface Me {
  id: string;
  phone: string;
  email: string | null;
  full_name: string | null;
  role: string;
  is_verified: boolean;
}

export async function requestOtp(phone: string) {
  return api<{ expires_in: number }>('/api/v1/auth/otp/request', {
    method: 'POST',
    auth: false,
    body: { phone },
  });
}

export async function verifyOtp(phone: string, code: string) {
  const t = await api<TokenPair>('/api/v1/auth/otp/verify', {
    method: 'POST',
    auth: false,
    body: { phone, code, device_label: 'web-admin' },
  });
  tokens.set(t.access_token, t.refresh_token);
  return t;
}

export async function logout() {
  const refresh = tokens.refresh();
  if (refresh) {
    try {
      await api<void>('/api/v1/auth/logout', {
        method: 'POST',
        auth: false,
        body: { refresh_token: refresh },
      });
    } catch {
      // ignore
    }
  }
  tokens.clear();
}

export function fetchMe() {
  return api<Me>('/api/v1/users/me');
}

export function useAccessToken() {
  return useSyncExternalStore(
    (l) => tokens.subscribe(l),
    () => tokens.access(),
    () => null,
  );
}
