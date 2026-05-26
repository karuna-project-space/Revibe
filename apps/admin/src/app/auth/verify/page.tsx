'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';
import { fetchMe, requestOtp, verifyOtp } from '@/lib/auth';
import { tokens } from '@/lib/auth-store';

export default function VerifyPage() {
  const router = useRouter();
  const phone = useSearchParams().get('phone') ?? '';
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(30);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!phone) router.replace('/auth/login');
    inputRef.current?.focus();
  }, [phone, router]);

  useEffect(() => {
    const t = setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  const submit = async (value: string) => {
    if (value.length !== 6 || loading || !phone) return;
    setLoading(true);
    setError(null);
    try {
      await verifyOtp(phone, value);
      // Verify role is admin before sending them in
      const me = await fetchMe();
      if (me.role !== 'admin') {
        tokens.clear();
        router.replace('/auth/login?denied=1');
        return;
      }
      router.replace('/overview');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setError('Incorrect code. Please try again.');
      } else if (e instanceof ApiError && e.status === 410) {
        setError('Code expired. Tap resend.');
      } else {
        setError('Could not verify. Try again.');
      }
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl border border-neutral-800 bg-bg-surface p-10">
        <h1 className="text-3xl font-semibold tracking-tight">Enter the code</h1>
        <p className="mt-2 text-neutral-400">Sent to {phone}</p>

        <input
          ref={inputRef}
          value={code}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6) void submit(digits);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          className="mt-10 w-full border-b border-neutral-800 bg-transparent py-3 text-center text-4xl tracking-[12px] outline-none focus:border-accent"
        />

        {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
        {loading && <p className="mt-4 text-center text-sm text-neutral-400">Verifying…</p>}

        <button
          onClick={async () => {
            if (resendIn > 0) return;
            try {
              await requestOtp(phone);
              setResendIn(30);
              setError(null);
              setCode('');
              inputRef.current?.focus();
            } catch {
              setError('Could not resend. Try again shortly.');
            }
          }}
          disabled={resendIn > 0}
          className="mt-8 w-full text-sm text-neutral-400 disabled:opacity-60"
        >
          {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code — the previous one becomes invalid'}
        </button>
      </div>
    </main>
  );
}
