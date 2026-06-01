'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { useAccessToken } from '@/lib/auth';
import { getMyVendor } from '@/lib/vendor';

export default function MerchantHome() {
  const router = useRouter();
  const token = useAccessToken();

  useEffect(() => {
    if (token === null) router.replace('/auth/login');
  }, [token, router]);

  const { data: vendor, isError } = useQuery({
    queryKey: ['vendor', 'me'],
    queryFn: getMyVendor,
    enabled: !!token,
    retry: false,
  });

  useEffect(() => {
    if (!token) return;
    if (isError) {
      // No vendor profile yet — start onboarding.
      router.replace('/onboarding');
      return;
    }
    if (!vendor) return;
    if (vendor.status === 'approved') {
      router.replace('/dashboard');
    } else {
      router.replace('/onboarding');
    }
  }, [vendor, isError, token, router]);

  return (
    <main className="mx-auto max-w-6xl px-8 py-16">
      <p className="text-cream-muted">Loading…</p>
    </main>
  );
}
