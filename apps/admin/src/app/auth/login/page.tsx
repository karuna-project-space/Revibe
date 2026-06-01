'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { HeroGlow } from '@/components/HeroGlow';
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
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <HeroGlow size={180}>
        {/* A shield-check motif for the admin console. */}
        <svg
          width="56"
          height="56"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 2 4 5v7c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V5l-8-3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      </HeroGlow>

      <form onSubmit={onSubmit} className="mt-12 w-full max-w-md">
        <div className="flex justify-center">
          <span className="status-pill">Revibe Admin</span>
        </div>
        <h1 className="mt-6 h2-display text-center text-[40px] leading-[44px]">
          Restricted <span className="italic-accent">access</span>
        </h1>
        <p className="mt-3 text-center text-base leading-6 text-cream-muted">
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
            style={{ fontFamily: 'var(--font-inter)' }}
            className="mt-2 w-full border-b border-bg-muted bg-transparent py-3 text-3xl text-cream outline-none focus:border-accent"
          />
        </label>
        {error && (
          <p className="mt-3 text-center text-sm text-terracotta-soft">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!valid || loading}
          className="btn-gradient mt-10 w-full"
        >
          {loading ? 'Sending…' : 'Send code →'}
        </button>
      </form>
    </main>
  );
}
