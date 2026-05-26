'use client';

import { tokens } from './auth-store';

const baseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
  }
}

interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

let refreshInFlight: Promise<string | null> | null = null;

async function doRefresh(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refresh = tokens.refresh();
    if (!refresh) return null;
    const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) {
      tokens.clear();
      return null;
    }
    const t = (await res.json()) as TokenPair;
    tokens.set(t.access_token, t.refresh_token);
    return t.access_token;
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

interface ApiOptions extends Omit<RequestInit, 'body'> {
  auth?: boolean;
  body?: unknown;
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const { auth = true, body, headers, ...init } = opts;

  const send = (token: string | null) => {
    const isFormData = body instanceof FormData;
    const h: Record<string, string> = { ...(headers as Record<string, string> | undefined) };
    if (!isFormData && body !== undefined) h['Content-Type'] = 'application/json';
    if (auth && token) h.Authorization = `Bearer ${token}`;
    return fetch(`${baseUrl}${path}`, {
      ...init,
      headers: h,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? (body as FormData)
            : JSON.stringify(body),
    });
  };

  let res = await send(auth ? tokens.access() : null);
  if (auth && res.status === 401) {
    const refreshed = await doRefresh();
    if (refreshed) res = await send(refreshed);
  }
  if (!res.ok) {
    let resBody: unknown;
    try {
      resBody = await res.json();
    } catch {
      resBody = await res.text();
    }
    throw new ApiError(res.status, `Request failed: ${res.status}`, resBody);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
