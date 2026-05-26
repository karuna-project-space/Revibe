'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  type OfferingInput,
  getMyOffering,
  upsertMyOffering,
} from '@/lib/giftCard';

const DEFAULT_DENOMINATIONS_CENTS = [5000, 10000, 20000, 50000];

export default function GiftCardsPage() {
  const qc = useQueryClient();

  const { data: offering, isLoading } = useQuery({
    queryKey: ['offering', 'me'],
    queryFn: getMyOffering,
  });

  return (
    <Shell
      eyebrow="Revenue"
      title={
        <>
          Gift <span className="italic-accent">cards</span>
        </>
      }
    >
      <p className="-mt-6 mb-10 max-w-md text-base leading-7 text-cream-muted">
        Sell gift cards for your business. Customers redeem them at booking time.
      </p>

      {isLoading ? (
        <p className="mt-10 text-neutral-400">Loading…</p>
      ) : (
        <OfferingForm
          initial={offering}
          onSaved={() =>
            qc.invalidateQueries({ queryKey: ['offering', 'me'] })
          }
        />
      )}
    </Shell>
  );
}

function OfferingForm({
  initial,
  onSaved,
}: {
  initial: OfferingInput | null | undefined;
  onSaved: () => Promise<unknown>;
}) {
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [denominationsDollars, setDenominationsDollars] = useState<string>(
    initial?.denominations_cents
      ? initial.denominations_cents.map((c) => (c / 100).toString()).join(', ')
      : DEFAULT_DENOMINATIONS_CENTS.map((c) => (c / 100).toString()).join(', '),
  );
  const [allowCustom, setAllowCustom] = useState(initial?.allow_custom_amount ?? false);
  const [minDollars, setMinDollars] = useState<string>(
    initial?.min_amount_cents != null ? String(initial.min_amount_cents / 100) : '25',
  );
  const [maxDollars, setMaxDollars] = useState<string>(
    initial?.max_amount_cents != null ? String(initial.max_amount_cents / 100) : '500',
  );
  const [validityDays, setValidityDays] = useState<string>(
    String(initial?.validity_days ?? 365),
  );
  const [currency, setCurrency] = useState<string>(initial?.currency ?? 'USD');

  const parsedDenominations = denominationsDollars
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Math.round(Number(s) * 100))
    .filter((n) => Number.isFinite(n) && n >= 100);

  const mutation = useMutation({
    mutationFn: () =>
      upsertMyOffering({
        is_active: isActive,
        denominations_cents: parsedDenominations,
        allow_custom_amount: allowCustom,
        min_amount_cents: allowCustom ? Math.round(Number(minDollars) * 100) : null,
        max_amount_cents: allowCustom ? Math.round(Number(maxDollars) * 100) : null,
        validity_days: Number(validityDays) || 365,
        currency,
      }),
    onSuccess: () => onSaved(),
  });

  const valid =
    (parsedDenominations.length > 0 || allowCustom) &&
    Number(validityDays) >= 1 &&
    Number(validityDays) <= 1825 &&
    (!allowCustom ||
      (Number(minDollars) > 0 && Number(minDollars) <= Number(maxDollars)));

  return (
    <section className="mt-10 rounded-3xl border border-neutral-800 bg-bg-surface p-8">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Configuration</h2>
        <label className="flex items-center gap-2 text-sm text-neutral-300">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          Available to customers
        </label>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          label="Denominations (USD, comma-separated)"
          hint="e.g. 50, 100, 200, 500"
        >
          <input
            className="input"
            value={denominationsDollars}
            onChange={(e) => setDenominationsDollars(e.target.value)}
            placeholder="50, 100, 200"
          />
        </Field>
        <Field label="Currency">
          <select
            className="input uppercase"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="INR">INR</option>
          </select>
        </Field>
        <Field label="Validity (days)">
          <input
            className="input"
            type="number"
            min={1}
            max={1825}
            value={validityDays}
            onChange={(e) => setValidityDays(e.target.value)}
          />
        </Field>
        <Field label="Allow custom amounts">
          <label className="mt-2 flex items-center gap-2 text-sm text-neutral-300">
            <input
              type="checkbox"
              checked={allowCustom}
              onChange={(e) => setAllowCustom(e.target.checked)}
            />
            Let customers choose any amount within a range
          </label>
        </Field>
        {allowCustom && (
          <>
            <Field label="Minimum custom amount (USD)">
              <input
                className="input"
                type="number"
                min={1}
                value={minDollars}
                onChange={(e) => setMinDollars(e.target.value)}
              />
            </Field>
            <Field label="Maximum custom amount (USD)">
              <input
                className="input"
                type="number"
                min={1}
                value={maxDollars}
                onChange={(e) => setMaxDollars(e.target.value)}
              />
            </Field>
          </>
        )}
      </div>

      {mutation.isError && (
        <p className="mt-3 text-sm text-red-400">{describeError(mutation.error)}</p>
      )}
      {mutation.isSuccess && (
        <p className="mt-3 text-sm text-emerald-400">Saved.</p>
      )}

      <button
        onClick={() => mutation.mutate()}
        disabled={!valid || mutation.isPending}
        className="mt-8 w-full rounded-2xl bg-accent py-3 font-medium text-bg disabled:opacity-50"
      >
        {mutation.isPending
          ? 'Saving…'
          : initial
            ? 'Save changes'
            : 'Publish offering'}
      </button>
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-widest text-neutral-400">{label}</span>
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (typeof err.body === 'object' && err.body && 'detail' in err.body) {
      return String((err.body as { detail: unknown }).detail);
    }
    return `Error ${err.status}`;
  }
  return 'Something went wrong';
}
