'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { Shell } from '@/components/Shell';
import {
  getVendorStats,
  listVendorReviews,
  type VendorReview,
} from '@/lib/booking';

type Filter = 'all' | '5' | '4' | '3' | '2' | '1';

export default function ReviewsPage() {
  const [filter, setFilter] = useState<Filter>('all');

  const { data: stats } = useQuery({
    queryKey: ['vendor-stats'],
    queryFn: getVendorStats,
  });

  const { data: reviews, isLoading } = useQuery({
    queryKey: ['vendor-reviews'],
    queryFn: listVendorReviews,
  });

  const distribution = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of reviews ?? []) {
      counts[r.rating] = (counts[r.rating] ?? 0) + 1;
    }
    return counts;
  }, [reviews]);

  const totalReviews = reviews?.length ?? 0;
  const filtered = (reviews ?? []).filter(
    (r) => filter === 'all' || String(r.rating) === filter,
  );

  return (
    <Shell
      eyebrow="Your brand"
      title={
        <>
          Customer <span className="italic-accent">reviews</span>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-3xl border border-neutral-800 bg-bg-surface p-7 lg:col-span-1">
          <p className="text-[10px] uppercase tracking-widest text-cream-dim">
            Overall
          </p>
          <div className="mt-3 flex items-baseline gap-2">
            <p
              className="text-[56px] leading-[56px] text-cream"
              style={{ fontFamily: 'var(--font-fraunces)', fontWeight: 700 }}
            >
              {stats?.rating_avg !== null && stats?.rating_avg !== undefined
                ? stats.rating_avg.toFixed(2)
                : '—'}
            </p>
            <span className="text-2xl text-accent">★</span>
          </div>
          <p className="mt-2 text-sm text-cream-muted">
            {stats?.rating_count ?? 0} review
            {stats?.rating_count === 1 ? '' : 's'}
          </p>

          <div className="mt-6 space-y-2">
            {[5, 4, 3, 2, 1].map((star) => {
              const c = distribution[star] ?? 0;
              const pct = totalReviews ? (c / totalReviews) * 100 : 0;
              return (
                <div key={star} className="flex items-center gap-3">
                  <span className="w-6 text-xs text-cream-dim">{star}★</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-8 text-right text-xs text-cream-dim">
                    {c}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="flex flex-wrap gap-2 border-b border-neutral-800 pb-4">
            {(['all', '5', '4', '3', '2', '1'] as Filter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={
                  filter === f
                    ? 'rounded-full bg-cream px-4 py-2 text-sm text-ink'
                    : 'rounded-full border border-neutral-800 px-4 py-2 text-sm text-cream-muted hover:text-cream'
                }
              >
                {f === 'all' ? 'All' : `${f}★`}
              </button>
            ))}
          </div>

          {isLoading ? (
            <p className="mt-10 text-cream-muted">Loading…</p>
          ) : filtered.length === 0 ? (
            <p
              className="mt-16 text-center text-base text-cream-dim"
              style={{
                fontFamily: 'var(--font-fraunces)',
                fontStyle: 'italic',
              }}
            >
              {totalReviews === 0
                ? 'No reviews yet. Customers leave one after their booking.'
                : 'No reviews at this rating.'}
            </p>
          ) : (
            <ul className="mt-6 space-y-3">
              {filtered.map((r) => (
                <ReviewRow key={r.id} review={r} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </Shell>
  );
}

function ReviewRow({ review }: { review: VendorReview }) {
  return (
    <li className="rounded-3xl border border-neutral-800 bg-bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Stars rating={review.rating} />
          <p className="mt-2 text-sm text-cream-muted">
            {review.customer_name ?? 'Customer'}
            {review.service_name && (
              <>
                {' · '}
                <span className="text-cream-dim">{review.service_name}</span>
              </>
            )}
          </p>
        </div>
        <span className="text-xs text-cream-dim">
          {new Date(review.created_at).toLocaleDateString()}
        </span>
      </div>
      {review.body && (
        <p
          className="mt-4 text-base leading-7 text-cream"
          style={{ fontFamily: 'var(--font-fraunces)' }}
        >
          “{review.body}”
        </p>
      )}
    </li>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5 text-base text-accent">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= rating ? '' : 'text-cream-dim'}>
          ★
        </span>
      ))}
    </span>
  );
}
