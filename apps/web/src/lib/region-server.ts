import { cookies, headers } from 'next/headers';

import { type Region, REGION_COOKIE, detectRegion } from './region';

/**
 * Server-only helper to figure out the current visitor's region. Reads the
 * cookie + the CDN headers + Accept-Language and picks one.
 *
 * Use from any server component / route handler.
 */
export async function currentRegion(): Promise<Region> {
  const cookieStore = await cookies();
  const headerStore = await headers();
  return detectRegion({
    cookieCountry: cookieStore.get(REGION_COOKIE)?.value,
    vercelCountry: headerStore.get('x-vercel-ip-country'),
    cloudflareCountry: headerStore.get('cf-ipcountry'),
    acceptLanguage: headerStore.get('accept-language'),
  });
}
