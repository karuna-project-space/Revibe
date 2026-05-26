'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { AdminShell } from '@/components/AdminShell';
import { ApiError } from '@/lib/api';
import {
  getPlatformSettings,
  updatePlatformSettings,
} from '@/lib/settings';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'SGD', 'AED'];

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: getPlatformSettings,
  });

  const [hours, setHours] = useState('2');
  const [feeAmount, setFeeAmount] = useState('20');
  const [currency, setCurrency] = useState('USD');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data) {
      setHours(String(data.free_cancellation_hours));
      setFeeAmount((data.late_cancellation_fee_cents / 100).toFixed(2));
      setCurrency(data.late_cancellation_fee_currency);
    }
  }, [data]);

  const save = useMutation({
    mutationFn: () =>
      updatePlatformSettings({
        free_cancellation_hours: parseInt(hours, 10) || 0,
        late_cancellation_fee_cents: Math.round(parseFloat(feeAmount || '0') * 100),
        late_cancellation_fee_currency: currency,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
  });

  return (
    <AdminShell>
      <div>
        <span className="eyebrow">Platform</span>
        <h1 className="mt-3 h1-display text-[56px] leading-[60px]">
          Settings
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-cream-muted">
          Tune platform-wide policies. Changes take effect immediately for new
          cancellations and bookings.
        </p>
      </div>

      {isLoading ? (
        <p className="mt-10 text-cream-muted">Loading…</p>
      ) : (
        <section className="mt-12 max-w-2xl rounded-3xl border border-bg-elevated bg-bg-surface p-8">
          <h2
            className="text-xl text-cream"
            style={{ fontFamily: 'var(--font-fraunces)' }}
          >
            Cancellation <span className="italic-accent">policy</span>
          </h2>
          <p className="mt-2 text-sm text-cream-muted">
            Customers can cancel free up to this many hours before the booking.
            Cancel any later and the fee accrues to their account — it's
            automatically added to the next booking they make in the same
            currency.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
            <Field label="Free cancellation window (hours)">
              <input
                type="number"
                min={0}
                max={168}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="w-full rounded-2xl border border-bg-elevated bg-transparent px-4 py-3 text-cream outline-none focus:border-accent"
              />
            </Field>
            <Field label="Late cancellation fee">
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={feeAmount}
                  onChange={(e) => setFeeAmount(e.target.value)}
                  className="flex-1 rounded-2xl border border-bg-elevated bg-transparent px-4 py-3 text-cream outline-none focus:border-accent"
                />
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="rounded-2xl border border-bg-elevated bg-transparent px-3 py-3 text-cream outline-none focus:border-accent"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c} className="bg-bg">
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </Field>
          </div>

          <p className="mt-6 rounded-2xl bg-accent/10 p-4 text-sm leading-6 text-cream">
            <span className="font-medium text-accent">Heads up:</span> the fee
            only applies to a customer's next booking when it's in the same
            currency. Fees in other currencies sit pending until a matching
            booking is created or an admin waives them.
          </p>

          <div className="mt-8 flex items-center gap-4">
            <button
              onClick={() => save.mutate()}
              disabled={save.isPending}
              className="rounded-2xl bg-accent px-6 py-3 text-sm font-medium text-bg disabled:opacity-60"
            >
              {save.isPending ? 'Saving…' : 'Save policy'}
            </button>
            {saved && <span className="text-sm text-emerald-400">Saved.</span>}
            {save.isError && (
              <span className="text-sm text-red-400">
                {save.error instanceof ApiError ? `Error ${save.error.status}` : 'Save failed'}
              </span>
            )}
          </div>
        </section>
      )}
    </AdminShell>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-widest text-cream-dim">
        {label}
      </span>
      <div className="mt-2">{children}</div>
    </label>
  );
}
