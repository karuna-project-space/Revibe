import { api } from './client';

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface OTPRequestResult {
  expires_in: number;
}

export async function requestOtp(phone: string): Promise<OTPRequestResult> {
  return api<OTPRequestResult>('/api/v1/auth/otp/request', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ phone }),
  });
}

export async function verifyOtp(
  phone: string,
  code: string,
  deviceLabel?: string,
): Promise<TokenPair> {
  return api<TokenPair>('/api/v1/auth/otp/verify', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ phone, code, device_label: deviceLabel }),
  });
}

export async function logout(refreshToken: string): Promise<void> {
  return api<void>('/api/v1/auth/logout', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}
