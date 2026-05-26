import { useAuthStore } from '@/store/auth';

const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:8000';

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

async function refreshTokens(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refresh = useAuthStore.getState().refreshToken;
    if (!refresh) return null;

    const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });

    if (!res.ok) {
      await useAuthStore.getState().clear();
      return null;
    }

    const tokens = (await res.json()) as TokenPair;
    await useAuthStore.getState().setSession({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    });
    return tokens.access_token;
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

interface ApiOptions extends RequestInit {
  auth?: boolean;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { auth = true, headers, ...init } = options;
  const send = async (token: string | null): Promise<Response> => {
    const finalHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(headers as Record<string, string> | undefined),
    };
    if (auth && token) finalHeaders.Authorization = `Bearer ${token}`;
    return fetch(`${baseUrl}${path}`, { ...init, headers: finalHeaders });
  };

  let res = await send(auth ? useAuthStore.getState().accessToken : null);

  if (auth && res.status === 401) {
    const refreshed = await refreshTokens();
    if (refreshed) res = await send(refreshed);
  }

  if (!res.ok) {
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = await res.text();
    }
    throw new ApiError(res.status, `Request failed: ${res.status}`, body);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
