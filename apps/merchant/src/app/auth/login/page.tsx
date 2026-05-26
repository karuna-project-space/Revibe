'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ApiError } from '@/lib/api';
import { requestOtp } from '@/lib/auth';

const E164 = /^\+[1-9]\d{6,14}$/;

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('+');
  const [error, setError] = useState<string | null>(null);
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
    <main className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      <aside className="relative hidden bg-bg-elevated lg:flex">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-bg/80" />
        <div className="relative z-10 flex flex-col justify-between p-16">
          <span className="eyebrow">Revibe for Business</span>
          <div>
            <h1 className="h1-display text-[64px] leading-[64px]">
              Run your <span className="italic-accent text-[64px]">space</span>
            </h1>
            <p
              style={{ fontFamily: 'var(--font-fraunces)' }}
              className="mt-6 max-w-md text-lg leading-7 text-cream-muted"
            >
              Bookings, promotions, gift cards — all from one place. Your customers find you through the Revibe Concierge.
            </p>
          </div>
        </div>
      </aside>

      <section className="flex items-center justify-center px-8 py-20 lg:px-20">
        <form onSubmit={onSubmit} className="w-full max-w-md">
          <span className="eyebrow">Sign in</span>
          <h2 className="mt-4 h2-display text-[40px] leading-[44px]">
            Welcome <span className="italic-accent">back</span>
          </h2>
          <p className="mt-3 text-base leading-6 text-cream-muted">
            We&apos;ll text you a one-time code to your phone.
          </p>

          <label className="mt-12 block">
            <span className="text-[11px] uppercase tracking-widest text-cream-dim">
              Phone number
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
            style={{ fontFamily: 'var(--font-inter)' }}
          >
            {loading ? 'Sending…' : 'Send code'}
          </button>
        </form>
      </section>
    </main>
  );
}
