'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { ApiError } from '@/lib/api';
import { requestOtp } from '@/lib/auth';

const E164 = /^\+[1-9]\d{6,14}$/;

export default function LoginPage() {
  const router = useRouter();
  const denied = useSearchParams().get('denied');
  const [phone, setPhone] = useState('+');
  const [error, setError] = useState<string | null>(
    denied ? 'Your account does not have admin access.' : null,
  );
  const [loading, setLoading] = useState(false);

  const normalized = phone.replace(/[\s-]/g, '');
  const valid = E164.test(normalized);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    try {
      await requestOtp(normalized);
      router.push(`/auth/verify?phone=${encodeURIComponent(normalized)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        setError("You've requested too recently. Try again in a moment.");
      } else {
        setError('Could not send code. Check your number and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <form onSubmit={onSubmit} className="w-full max-w-md">
        <span className="eyebrow">Revibe Admin</span>
        <h1 className="mt-4 h2-display text-[40px] leading-[44px]">
          Restricted <span className="italic-accent">access</span>
        </h1>
        <p className="mt-3 text-base leading-6 text-cream-muted">
          Sign in with your admin phone number.
        </p>

        <label className="mt-10 block">
          <span className="text-[11px] uppercase tracking-widest text-cream-dim">
            Phone
          </span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+14155552671"
            type="tel"
            autoComplete="tel"
            style={{ fontFamily: 'var(--font-fraunces)' }}
            className="mt-2 w-full border-b border-bg-elevated bg-transparent py-3 text-3xl text-cream outline-none focus:border-accent"
          />
        </label>
        {error && <p className="mt-3 text-sm text-terracotta-soft">{error}</p>}

        <button
          type="submit"
          disabled={!valid || loading}
          className="mt-10 w-full rounded-full bg-cream py-4 font-medium text-ink transition disabled:opacity-50"
        >
          {loading ? 'Sending…' : 'Send code'}
        </button>
      </form>
    </main>
  );
}
