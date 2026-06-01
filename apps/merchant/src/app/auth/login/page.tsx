'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { HeroGlow } from '@/components/HeroGlow';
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
      {/* Hero panel — circular glow motif from the reference dashboard. */}
      <aside className="relative hidden overflow-hidden lg:flex lg:flex-col lg:items-center lg:justify-center lg:px-20">
        <div className="flex max-w-md flex-col items-center text-center">
          <HeroGlow size={220}>
            {/* A simple storefront icon for the merchant portal. */}
            <svg
              width="64"
              height="64"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7l1.5-3h15L21 7v2a2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1-2 2 2 2 0 0 1-2-2V7Z" />
              <path d="M4 11v9h16v-9" />
              <path d="M9 20v-5h6v5" />
            </svg>
          </HeroGlow>

          <div className="mt-16">
            <span className="status-pill">For Business</span>
          </div>
          <h1 className="mt-8 h1-display text-[56px] leading-[60px]">
            Run your{' '}
            <span className="italic-accent text-[56px]">space</span>
            <br />
            with calm.
          </h1>
          <p
            style={{ fontFamily: 'var(--font-inter)' }}
            className="mt-6 max-w-md text-base leading-7 text-cream-muted"
          >
            Bookings, promotions, gift cards, treatments — all from one place.
            Your customers find you through the Revibe Concierge.
          </p>
        </div>
      </aside>

      {/* Sign-in form. */}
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
              style={{ fontFamily: 'var(--font-inter)' }}
              className="mt-2 w-full border-b border-bg-muted bg-transparent py-3 text-3xl text-cream outline-none focus:border-accent"
            />
          </label>
          {error && <p className="mt-3 text-sm text-terracotta-soft">{error}</p>}

          <button
            type="submit"
            disabled={!valid || loading}
            className="btn-gradient mt-10 w-full"
          >
            {loading ? 'Sending…' : 'Send code →'}
          </button>
        </form>
      </section>
    </main>
  );
}
