'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/booking';
import {
  type Member,
  getCheckInStats,
  listMembers,
  listRecentCheckIns,
  logCheckIn,
} from '@/lib/check-in';

const errMsg = (e: unknown, fallback: string) =>
  e instanceof ApiError &&
  typeof e.body === 'object' &&
  e.body &&
  'detail' in e.body
    ? String((e.body as { detail: unknown }).detail)
    : fallback;

export default function MembersPage() {
  const qc = useQueryClient();

  const { data: members, isLoading } = useQuery({
    queryKey: ['members', 'me'],
    queryFn: listMembers,
  });
  const { data: stats } = useQuery({
    queryKey: ['check-in-stats'],
    queryFn: getCheckInStats,
  });
  const { data: recent } = useQuery({
    queryKey: ['check-ins', 'recent'],
    queryFn: () => listRecentCheckIns(20),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['members', 'me'] });
    qc.invalidateQueries({ queryKey: ['check-in-stats'] });
    qc.invalidateQueries({ queryKey: ['check-ins', 'recent'] });
  };

  return (
    <Shell
      eyebrow="Activity"
      title={
        <>
          Your <span className="italic-accent">members</span>
        </>
      }
    >
      <p className="-mt-6 mb-8 max-w-lg text-base leading-7 text-cream-muted">
        Active subscribers, recent check-ins, and live attendance stats — the
        front-desk view for gym &amp; fitness operations.
      </p>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Today" value={stats?.today_count ?? '—'} />
        <StatCard
          label={`Last ${stats?.window_days ?? 7}d`}
          value={stats?.window_count ?? '—'}
        />
        <StatCard
          label="Distinct members"
          value={stats?.distinct_members ?? '—'}
          help="In window"
        />
        <StatCard label="Active members" value={members?.length ?? '—'} />
      </div>

      {/* Members roster */}
      <h2 className="mt-12 text-lg font-semibold tracking-tight">
        Active members
      </h2>
      <div className="mt-4 space-y-3">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!members || members.length === 0) && (
          <EmptyState
            icon={
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="9" cy="8" r="3.5" />
                <path d="M3 20c0-3 2.5-5.5 6-5.5s6 2.5 6 5.5" />
                <circle cx="17" cy="7" r="2.5" />
                <path d="M15 19c.5-2.5 2.5-4.5 5-4.5" />
              </svg>
            }
            title="No active members yet"
            description="When customers subscribe to a membership plan they'll appear here."
          />
        )}
        {members?.map((m) => (
          <MemberRow key={m.subscription_id} member={m} onLogged={invalidate} />
        ))}
      </div>

      {/* Recent check-ins */}
      {recent && recent.length > 0 && (
        <>
          <h2 className="mt-12 text-lg font-semibold tracking-tight">
            Recent check-ins
          </h2>
          <ul className="mt-4 space-y-2">
            {recent.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between rounded-2xl border border-bg-muted bg-bg-surface/60 px-4 py-3"
              >
                <div>
                  <p className="text-sm text-cream">
                    {c.customer_name ?? c.customer_phone ?? 'Member'}
                  </p>
                  <p className="text-xs text-cream-dim">
                    {new Date(c.checked_in_at).toLocaleString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-widest ${
                    c.source === 'self'
                      ? 'bg-accent/15 text-accent'
                      : 'bg-sage/15 text-sage'
                  }`}
                >
                  {c.source === 'self' ? 'Self' : 'Front desk'}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Shell>
  );
}

function StatCard({
  label,
  value,
  help,
}: {
  label: string;
  value: number | string;
  help?: string;
}) {
  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-5">
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        {label}
      </p>
      <p
        className="mt-2 text-3xl font-semibold text-cream"
        style={{ fontFamily: 'var(--font-fraunces)' }}
      >
        {value}
      </p>
      {help && <p className="mt-1 text-[10px] text-cream-dim">{help}</p>}
    </div>
  );
}

function MemberRow({
  member,
  onLogged,
}: {
  member: Member;
  onLogged: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const log = useMutation({
    mutationFn: () => logCheckIn(member.customer_id),
    onSuccess: () => {
      setError(null);
      onLogged();
    },
    onError: (e) => setError(errMsg(e, 'Could not log check-in')),
  });

  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <p
            className="text-xl text-cream"
            style={{ fontFamily: 'var(--font-fraunces)' }}
          >
            {member.customer_name ?? member.customer_phone ?? 'Member'}
          </p>
          <p className="mt-0.5 text-xs text-accent">
            {member.plan_name} ·{' '}
            {formatPrice(member.plan_price_cents, member.plan_currency)}
          </p>
          <p className="mt-2 text-xs text-cream-dim">
            {member.visit_count} visit{member.visit_count === 1 ? '' : 's'}
            {' · '}
            {member.last_check_in_at ? (
              <>
                last in{' '}
                {new Date(member.last_check_in_at).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </>
            ) : (
              'never visited'
            )}
            {member.cancel_at_period_end && (
              <>
                {' · '}
                <span className="text-terracotta-soft">cancelling at period end</span>
              </>
            )}
          </p>
          {error && <p className="mt-2 text-xs text-terracotta-soft">{error}</p>}
        </div>
        <button
          onClick={() => log.mutate()}
          disabled={log.isPending}
          className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-bg disabled:opacity-50"
        >
          {log.isPending ? 'Logging…' : 'Log check-in'}
        </button>
      </div>
    </div>
  );
}
