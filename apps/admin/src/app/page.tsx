'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { fetchMe, useAccessToken } from '@/lib/auth';

export default function AdminHome() {
  const router = useRouter();
  const token = useAccessToken();

  useEffect(() => {
    if (token === null) router.replace('/auth/login');
  }, [token, router]);

  const { data: me, isError } = useQuery({
    queryKey: ['me'],
    queryFn: fetchMe,
    enabled: !!token,
    retry: false,
  });

  useEffect(() => {
    if (me && me.role !== 'admin') {
      router.replace('/auth/login?denied=1');
    }
  }, [me, router]);

  useEffect(() => {
    if (me?.role === 'admin') router.replace('/overview');
  }, [me, router]);

  if (isError) {
    return (
      <main className="mx-auto max-w-6xl px-8 py-16">
        <p className="text-red-400">Could not load account. Try signing in again.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-8 py-16">
      <p className="text-cream-muted">Loading…</p>
    </main>
  );
}
