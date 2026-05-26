'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AdminShell } from '@/components/AdminShell';
import { ApiError } from '@/lib/api';
import {
  type CancellationFee,
  type FeeStatus,
  listCancellationFees,
  waiveFee,
} from '@/lib/cancellation';

const TABS: { value: FeeStatus | 'all'; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'applied', label: 'Applied' },
  { value: 'waived', label: 'Waived' },
  { value: 'all', label: 'All' },
];

const TONE: Record<FeeStatus, string> = {
  pending: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  applied: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  waived: 'border-neutral-500/40 bg-neutral-500/10 text-neutral-400',
};

function formatAmount(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

export default function CancellationFeesPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<FeeStatus | 'all'>('pending');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'cancellation-fees', tab],
    queryFn: () => listCancellationFees(tab === 'all' ? undefined : tab),
  });

  const [waivingId, setWaivingId] = useState<string | null>(null);

  return (
    <AdminShell>
      <div>
        <span className="eyebrow">Customer accounts</span>
        <h1 className="mt-3 h1-display text-[56px] leading-[60px]">
          Cancellation <span className="italic-accent">fees</span>
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-cream-muted">
          Late-cancellation charges owed by customers. Pending fees apply
          automatically to a customer's next booking in the same currency, or
          can be waived here.
        </p>
      </div>

      <div className="mt-10 flex flex-wrap gap-2 border-b border-bg-elevated pb-3">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={
              tab === t.value
                ? 'rounded-full bg-cream px-4 py-2 text-sm text-ink'
                : 'rounded-full border border-bg-elevated px-4 py-2 text-sm text-cream-muted hover:text-cream'
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="mt-10 text-cream-muted">Loading…</p>
      ) : !data || data.length === 0 ? (
        <p
          className="mt-16 text-center text-base text-cream-dim"
          style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
        >
          No fees in this view.
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {data.map((fee) => (
            <FeeRow
              key={fee.id}
              fee={fee}
              isWaiving={waivingId === fee.id}
              onWaiveStart={() => setWaivingId(fee.id)}
              onWaiveDone={() => {
                setWaivingId(null);
                qc.invalidateQueries({ queryKey: ['admin', 'cancellation-fees'] });
              }}
            />
          ))}
        </ul>
      )}
    </AdminShell>
  );
}

function FeeRow({
  fee,
  isWaiving,
  onWaiveStart,
  onWaiveDone,
}: {
  fee: CancellationFee;
  isWaiving: boolean;
  onWaiveStart: () => void;
  onWaiveDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const waive = useMutation({
    mutationFn: () => waiveFee(fee.id, reason),
    onSuccess: () => {
      setReason('');
      setError(null);
      onWaiveDone();
    },
    onError: (e) => {
      setError(
        e instanceof ApiError && typeof e.body === 'object' && e.body && 'detail' in e.body
          ? String((e.body as { detail: unknown }).detail)
          : 'Could not waive fee',
      );
    },
  });

  return (
    <li className="rounded-3xl border border-bg-elevated bg-bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] uppercase tracking-widest ${
                TONE[fee.status]
              }`}
            >
              {fee.status}
            </span>
            <span className="text-xs text-cream-dim">
              {new Date(fee.created_at).toLocaleString()}
            </span>
          </div>
          <p
            className="mt-3 text-3xl text-cream"
            style={{ fontFamily: 'var(--font-fraunces)' }}
          >
            {formatAmount(fee.amount_cents, fee.currency)}
          </p>
          <p className="mt-2 text-xs text-cream-dim">
            Customer: <span className="font-mono">{fee.user_id.slice(0, 8)}…</span>
            {fee.source_booking_id && (
              <>
                {' · '}From booking{' '}
                <span className="font-mono">{fee.source_booking_id.slice(0, 8)}…</span>
              </>
            )}
          </p>
          {fee.status === 'applied' && fee.applied_to_booking_id && (
            <p className="mt-1 text-xs text-emerald-400">
              Applied to booking{' '}
              <span className="font-mono">{fee.applied_to_booking_id.slice(0, 8)}…</span>{' '}
              · {fee.applied_at && new Date(fee.applied_at).toLocaleDateString()}
            </p>
          )}
          {fee.status === 'waived' && (
            <p className="mt-1 text-xs text-neutral-400">
              Waived: {fee.waived_reason}
            </p>
          )}
        </div>

        {fee.status === 'pending' && !isWaiving && (
          <button
            onClick={onWaiveStart}
            className="rounded-full border border-bg-elevated px-4 py-2 text-xs text-cream-muted hover:border-cream-muted hover:text-cream"
          >
            Waive
          </button>
        )}
      </div>

      {isWaiving && (
        <div className="mt-5 rounded-2xl border border-accent/30 bg-accent/5 p-4">
          <label className="block">
            <span className="text-[11px] uppercase tracking-widest text-cream-dim">
              Reason for waiving
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              placeholder="e.g. medical emergency, vendor closed early"
              className="mt-2 w-full rounded-xl border border-bg-elevated bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
            />
          </label>
          {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => waive.mutate()}
              disabled={reason.trim().length < 2 || waive.isPending}
              className="rounded-full bg-cream px-4 py-2 text-xs font-medium text-ink disabled:opacity-50"
            >
              {waive.isPending ? 'Waiving…' : 'Confirm waive'}
            </button>
            <button
              onClick={() => {
                setReason('');
                setError(null);
                onWaiveDone();
              }}
              className="rounded-full border border-bg-elevated px-4 py-2 text-xs text-cream-muted"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
