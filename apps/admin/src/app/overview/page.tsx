'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { AdminShell } from '@/components/AdminShell';
import { type VendorRatingSummary, getAdminOverview } from '@/lib/stats';

function formatAmount(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(0)}`;
  }
}

export default function OverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: getAdminOverview,
    refetchInterval: 60_000,
  });

  return (
    <AdminShell>
      <div>
        <span className="eyebrow">Platform health</span>
        <h1 className="mt-3 h1-display text-[56px] leading-[60px]">
          Overview
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-cream-muted">
          What's happening across Revibe right now — the numbers that say
          whether merchants and customers are happy.
        </p>
      </div>

      {isLoading || !data ? (
        <p className="mt-12 text-cream-muted">Loading…</p>
      ) : (
        <>
          <section className="mt-12 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            <Stat
              label="Vendors live"
              value={data.vendors_approved}
              hint={`${data.vendors_pending_review} pending review`}
              href="/vendors"
            />
            <Stat
              label="Total bookings"
              value={data.bookings_total}
              hint={`${data.bookings_last_30d} in last 30 days`}
            />
            <CancellationStat
              label="Cancellation rate (lifetime)"
              rate={data.bookings_cancellation_rate}
              hint={`${data.bookings_cancelled} of ${data.bookings_total} bookings`}
            />
            <CancellationStat
              label="Cancellation rate (30d)"
              rate={data.cancellation_rate_last_30d}
              hint={`${data.cancelled_last_30d} of ${data.bookings_last_30d} bookings`}
            />
            <RatingStat
              ratingAvg={data.platform_rating_avg}
              ratingCount={data.platform_rating_count}
            />
            <Stat
              label="Cancelled by customer"
              value={data.cancelled_by_customer}
              hint="Triggers late-fee accrual"
            />
            <Stat
              label="Cancelled by vendor"
              value={data.cancelled_by_vendor}
              hint="Always free for customer"
            />
            <PendingFeesStat
              count={data.pending_fees.count}
              totals={data.pending_fees.total_cents_by_currency}
            />
          </section>

          <section className="mt-16 grid grid-cols-1 gap-8 lg:grid-cols-2">
            <RankingCard
              title="Top rated"
              subtitle="Highest customer satisfaction"
              vendors={data.top_rated}
              metric="rating"
            />
            <RankingCard
              title="Highest cancellation rate"
              subtitle="Vendors with 3+ bookings where cancellations are above 0%"
              vendors={data.worst_cancellation}
              metric="cancellation"
            />
          </section>
        </>
      )}
    </AdminShell>
  );
}

function Stat({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  href?: string;
}) {
  const inner = (
    <>
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        {label}
      </p>
      <p
        className="mt-3 text-[28px] leading-[32px] text-cream"
        style={{ fontFamily: 'var(--font-fraunces)', fontWeight: 700 }}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-cream-dim">{hint}</p>}
    </>
  );
  const cls =
    'block rounded-3xl border border-bg-elevated bg-bg-surface p-6 transition hover:border-accent/50';
  return href ? (
    <Link href={href as never} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function RatingStat({
  ratingAvg,
  ratingCount,
}: {
  ratingAvg: number | null;
  ratingCount: number;
}) {
  const tone =
    ratingAvg === null
      ? 'border-bg-elevated bg-bg-surface'
      : ratingAvg >= 4.5
        ? 'border-emerald-500/30 bg-emerald-500/5'
        : ratingAvg >= 4
          ? 'border-bg-elevated bg-bg-surface'
          : 'border-amber-500/30 bg-amber-500/5';
  return (
    <div className={`rounded-3xl border p-6 ${tone}`}>
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        Platform rating
      </p>
      <div className="mt-3 flex items-baseline gap-1">
        <p
          className="text-[28px] leading-[32px] text-cream"
          style={{ fontFamily: 'var(--font-fraunces)', fontWeight: 700 }}
        >
          {ratingAvg !== null ? ratingAvg.toFixed(2) : '—'}
        </p>
        {ratingAvg !== null && <span className="text-base text-accent">★</span>}
      </div>
      <p className="mt-1 text-xs text-cream-dim">{ratingCount} reviews</p>
    </div>
  );
}

function CancellationStat({
  label,
  rate,
  hint,
}: {
  label: string;
  rate: number;
  hint: string;
}) {
  const pct = Math.round(rate * 1000) / 10;
  const tone =
    rate >= 0.15
      ? 'border-red-500/40 bg-red-500/5'
      : rate >= 0.07
        ? 'border-amber-500/30 bg-amber-500/5'
        : 'border-emerald-500/30 bg-emerald-500/5';
  return (
    <div className={`rounded-3xl border p-6 ${tone}`}>
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        {label}
      </p>
      <p
        className="mt-3 text-[28px] leading-[32px] text-cream"
        style={{ fontFamily: 'var(--font-fraunces)', fontWeight: 700 }}
      >
        {pct}%
      </p>
      <p className="mt-1 text-xs text-cream-dim">{hint}</p>
    </div>
  );
}

function PendingFeesStat({
  count,
  totals,
}: {
  count: number;
  totals: Record<string, number>;
}) {
  const summary =
    Object.keys(totals).length === 0
      ? '—'
      : Object.entries(totals)
          .map(([cur, cents]) => formatAmount(cents, cur))
          .join(' · ');
  return (
    <Link
      href={"/cancellation-fees" as never}
      className="block rounded-3xl border border-bg-elevated bg-bg-surface p-6 transition hover:border-accent/50"
    >
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        Pending fees
      </p>
      <p
        className="mt-3 text-[28px] leading-[32px] text-cream"
        style={{ fontFamily: 'var(--font-fraunces)', fontWeight: 700 }}
      >
        {count}
      </p>
      <p className="mt-1 text-xs text-cream-dim">{summary}</p>
    </Link>
  );
}

function RankingCard({
  title,
  subtitle,
  vendors,
  metric,
}: {
  title: string;
  subtitle: string;
  vendors: VendorRatingSummary[];
  metric: 'rating' | 'cancellation';
}) {
  return (
    <div className="rounded-3xl border border-bg-elevated bg-bg-surface p-7">
      <h2
        className="text-xl text-cream"
        style={{ fontFamily: 'var(--font-fraunces)' }}
      >
        {title}
      </h2>
      <p className="mt-1 text-xs text-cream-dim">{subtitle}</p>

      {vendors.length === 0 ? (
        <p className="mt-6 text-sm text-cream-dim">Nothing to show yet.</p>
      ) : (
        <ul className="mt-5 divide-y divide-neutral-800">
          {vendors.map((v) => (
            <li key={v.vendor_id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <Link
                  href={`/vendors/${v.vendor_id}` as never}
                  className="text-sm text-cream hover:text-accent"
                >
                  {v.name}
                </Link>
                <p className="text-xs text-cream-dim">
                  {v.category.replaceAll('_', ' ')} · {v.total_bookings} bookings
                </p>
              </div>
              <div className="text-right">
                {metric === 'rating' ? (
                  <>
                    <p className="text-base text-accent">
                      {v.rating_avg?.toFixed(2)} ★
                    </p>
                    <p className="text-xs text-cream-dim">
                      {v.rating_count} reviews
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-base text-red-300">
                      {(v.cancellation_rate * 100).toFixed(1)}%
                    </p>
                    <p className="text-xs text-cream-dim">
                      {v.rating_avg ? `${v.rating_avg.toFixed(1)}★` : 'no rating'}
                    </p>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
