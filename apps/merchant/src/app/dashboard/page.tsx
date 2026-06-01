'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import {
  DashboardFilters,
  type DashboardFilterState,
  defaultDashboardFilters,
  summarizeFilters,
} from '@/components/DashboardFilters';
import { Shell } from '@/components/Shell';
import {
  formatPrice,
  getVendorStats,
  listVendorBookings,
  listVendorReviews,
} from '@/lib/booking';
import { listMyHours, DAY_LABELS, formatTimeHm } from '@/lib/hours';
import { listMyServices } from '@/lib/service';
import {
  BILLING_LABEL,
  getMySubscriptionStats,
  listMyPlans,
  listMySubscribers,
} from '@/lib/subscription';
import { listMyTickets } from '@/lib/support';
import { useActiveRegion } from '@/lib/use-active-region';
import { flowForCategory, getMyVendor } from '@/lib/vendor';

export default function DashboardPage() {
  const router = useRouter();
  const [filters, setFilters] = useState<DashboardFilterState>(
    defaultDashboardFilters,
  );
  const { active } = useActiveRegion();
  const activeCurrency = active?.currency ?? null;

  const { data: vendor, isLoading: vendorLoading } = useQuery({
    queryKey: ['vendor', 'me'],
    queryFn: getMyVendor,
  });

  // Locations within the active region drive the per-shop filter dropdown.
  const regionLocations = useMemo(
    () =>
      (vendor?.locations ?? []).filter(
        (l) => !active || l.region_id === active.id,
      ),
    [vendor?.locations, active],
  );

  // If the active region changes and the previously-chosen shop isn't in it,
  // clear it so we don't query a location that wouldn't return anything.
  useEffect(() => {
    if (filters.location_id) {
      const stillHere = regionLocations.some(
        (l) => l.id === filters.location_id,
      );
      if (!stillHere) {
        setFilters((f) => ({ ...f, location_id: null }));
      }
    }
  }, [regionLocations, filters.location_id]);

  const apiFilters = {
    from: filters.from,
    to: filters.to,
    currency: activeCurrency,
    location_id: filters.location_id,
  };

  // If they haven't been approved yet, send them back to onboarding.
  useEffect(() => {
    if (!vendorLoading && vendor && vendor.status !== 'approved') {
      router.replace('/onboarding');
    }
  }, [vendor, vendorLoading, router]);

  const { data: upcoming } = useQuery({
    queryKey: ['bookings', 'upcoming'],
    queryFn: () => listVendorBookings('upcoming'),
    enabled: vendor?.status === 'approved',
  });

  const flow = vendor ? flowForCategory(vendor.category) : 'booking';

  const { data: services } = useQuery({
    queryKey: ['services', 'me'],
    queryFn: listMyServices,
    enabled: vendor?.status === 'approved',
  });

  const { data: subStats } = useQuery({
    queryKey: ['sub-stats'],
    queryFn: getMySubscriptionStats,
    enabled: vendor?.status === 'approved' && flow === 'subscription',
  });

  const { data: subscribers } = useQuery({
    queryKey: ['subscribers'],
    queryFn: listMySubscribers,
    enabled: vendor?.status === 'approved' && flow === 'subscription',
  });

  const { data: plans } = useQuery({
    queryKey: ['plans', 'me'],
    queryFn: listMyPlans,
    enabled: vendor?.status === 'approved' && flow === 'subscription',
  });

  const { data: hours } = useQuery({
    queryKey: ['hours', 'me'],
    queryFn: listMyHours,
    enabled: vendor?.status === 'approved',
  });

  const { data: tickets } = useQuery({
    queryKey: ['tickets', 'me'],
    queryFn: listMyTickets,
    enabled: vendor?.status === 'approved',
  });

  const { data: stats } = useQuery({
    queryKey: ['vendor-stats', apiFilters],
    queryFn: () => getVendorStats(apiFilters),
    enabled: vendor?.status === 'approved',
  });

  const { data: reviews } = useQuery({
    queryKey: ['vendor-reviews', apiFilters],
    queryFn: () => listVendorReviews(apiFilters),
    enabled: vendor?.status === 'approved',
  });

  const today = new Date();
  const todayDow = (today.getDay() + 6) % 7; // JS Sun=0; we use Mon=0
  const todayHours = hours?.find((h) => h.day_of_week === todayDow);

  const activeServices = services?.filter((s) => s.is_active).length ?? 0;
  const openTickets =
    tickets?.filter((t) => t.status === 'open' || t.status === 'awaiting_customer')
      .length ?? 0;
  const nextBooking = upcoming?.[0];

  return (
    <Shell
      eyebrow={`Welcome${vendor?.name ? ', ' + vendor.name : ''}`}
      title={
        <>
          Your <span className="italic-accent">day</span>
        </>
      }
    >
      <p className="-mt-6 mb-8 text-sm text-cream-muted">
        Showing: {summarizeFilters(filters, regionLocations)}
        {active && ` · ${active.country} · ${active.currency}`}
        {!filters.location_id && regionLocations.length > 1 && ' · All shops'}
      </p>

      <DashboardFilters
        filters={filters}
        locations={regionLocations}
        onChange={setFilters}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <Stat
          label="Today"
          value={
            !hours
              ? '—'
              : todayHours?.is_closed || !todayHours
                ? 'Closed'
                : `${formatTimeHm(todayHours.open_time)} – ${formatTimeHm(todayHours.close_time)}`
          }
          href="/hours"
        />
        {flow === 'subscription' ? (
          <>
            <Stat
              label="Active subscribers"
              value={subStats?.active_count ?? '—'}
              href="/plans"
              accent={(subStats?.active_count ?? 0) > 0}
            />
            <MrrStat mrr={subStats?.mrr_cents_by_currency ?? {}} />
            <Stat
              label="New (30d)"
              value={subStats?.new_in_30d ?? '—'}
              href="/plans"
            />
            <Stat
              label="Cancellations (30d)"
              value={subStats?.cancelled_in_30d ?? '—'}
              href="/plans"
              accent={(subStats?.cancelled_in_30d ?? 0) > 0}
            />
            <Stat label="Live plans" value={subStats?.plans_active ?? '—'} href="/plans" />
          </>
        ) : (
          <>
            <Stat
              label="Upcoming"
              value={upcoming?.length ?? '—'}
              href="/bookings"
            />
            <RatingStat
              ratingAvg={stats?.rating_avg ?? null}
              ratingCount={stats?.rating_count ?? 0}
            />
            <CancellationStat
              rate={stats?.cancellation_rate ?? 0}
              cancelled={stats?.cancelled_count ?? 0}
              total={stats?.total_bookings ?? 0}
            />
            <Stat label="Live services" value={activeServices} href="/services" />
            <Stat
              label="Open tickets"
              value={openTickets}
              href="/support"
              accent={openTickets > 0}
            />
          </>
        )}
      </div>

      {stats && stats.total_bookings > 0 && (
        <p className="mt-4 text-xs text-cream-dim">
          {stats.completed_count} completed · {stats.cancelled_count} cancelled
          ({stats.cancelled_by_customer} by customers,{' '}
          {stats.cancelled_by_vendor} by you)
          {stats.no_show_count > 0 && ` · ${stats.no_show_count} no-show`}
        </p>
      )}

      <section className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {flow === 'subscription' ? (
          <Card title="Recent subscribers" href="/plans" cta="Manage plans">
            {!subscribers || subscribers.length === 0 ? (
              <EmptyState
                text="No subscribers yet."
                hint="Publish a plan and customers can subscribe from the app."
              />
            ) : (
              <ul className="space-y-3">
                {subscribers.slice(0, 5).map((s) => {
                  const plan = plans?.find((p) => p.id === s.plan_id);
                  const cancelling = s.cancel_at_period_end;
                  return (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-3 border-b border-bg-muted pb-3 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm text-cream"
                          style={{ fontFamily: 'var(--font-inter)' }}
                        >
                          {plan?.name ?? 'Plan'}
                        </p>
                        <p className="text-xs text-cream-dim">
                          {cancelling
                            ? `Ends ${new Date(s.current_period_end).toLocaleDateString()}`
                            : `Renews ${new Date(s.current_period_end).toLocaleDateString()}`}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-widest ${
                          s.status === 'expired'
                            ? 'border border-bg-muted text-cream-dim'
                            : cancelling
                              ? 'border border-amber-500/40 text-amber-300'
                              : 'border border-emerald-500/40 text-emerald-300'
                        }`}
                      >
                        {s.status === 'expired'
                          ? 'Ended'
                          : cancelling
                            ? 'Ending'
                            : 'Active'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        ) : (
          <Card title="Next booking" href="/bookings" cta="See all">
            {nextBooking ? (
              <BookingPreview booking={nextBooking} />
            ) : (
              <EmptyState
                text="No upcoming bookings yet."
                hint="When customers book, they'll show up here."
              />
            )}
          </Card>
        )}

        <Card title="Recent reviews" href="/reviews" cta="See all">
          {!reviews || reviews.length === 0 ? (
            <EmptyState
              text="No reviews yet."
              hint="Customers leave a review after their booking. They show up here."
            />
          ) : (
            <ul className="space-y-3">
              {reviews.slice(0, 3).map((r) => (
                <li key={r.id} className="border-b border-bg-muted pb-3 last:border-b-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <StarRow rating={r.rating} />
                    <span className="text-xs text-cream-dim">
                      {r.customer_name ?? 'Customer'} · {r.service_name ?? 'Service'}
                    </span>
                  </div>
                  {r.body && (
                    <p
                      className="mt-2 line-clamp-2 text-sm leading-5 text-cream-muted"
                      style={{ fontFamily: 'var(--font-inter)' }}
                    >
                      “{r.body}”
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="mt-10">
        <Card title="This week" href="/hours" cta="Edit hours">
          {hours ? (
            <ul className="mt-2 divide-y divide-bg-muted">
              {hours.map((h) => (
                <li
                  key={h.day_of_week}
                  className={`flex items-center justify-between py-3 text-sm ${
                    h.day_of_week === todayDow ? 'text-cream' : 'text-cream-muted'
                  }`}
                >
                  <span className="w-28">{DAY_LABELS[h.day_of_week]}</span>
                  <span>
                    {h.is_closed
                      ? 'Closed'
                      : `${formatTimeHm(h.open_time)} – ${formatTimeHm(h.close_time)}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              text="No hours set."
              hint="Set your weekly hours so customers know when to book."
            />
          )}
        </Card>
      </section>
    </Shell>
  );
}

function Stat({
  label,
  value,
  href,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  href: string;
  accent?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`rounded-3xl border p-6 transition hover:border-accent/50 ${
        accent
          ? 'border-accent/40 bg-accent/5'
          : 'border-bg-muted bg-bg-surface'
      }`}
    >
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        {label}
      </p>
      <p
        className="mt-3 h2-display text-[28px] leading-[32px]"
        style={{ fontFamily: 'var(--font-inter)' }}
      >
        {value}
      </p>
    </Link>
  );
}

function Card({
  title,
  href,
  cta,
  children,
}: {
  title: string;
  href: string;
  cta: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-7">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold tracking-tight text-cream">
          {title}
        </h2>
        <Link href={href} className="text-xs text-accent hover:underline">
          {cta} →
        </Link>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function BookingPreview({
  booking,
}: {
  booking: ReturnType<typeof Object> & {
    starts_at: string;
    service_name: string;
    customer_name: string | null;
    customer_phone: string | null;
    total_amount_cents: number;
    currency: string;
  };
}) {
  const d = new Date(booking.starts_at);
  return (
    <div>
      <p
        className="text-xl text-cream"
        style={{ fontFamily: 'var(--font-inter)' }}
      >
        {booking.service_name}
      </p>
      <p className="mt-1 text-sm text-cream-muted">
        {d.toLocaleString(undefined, {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })}
      </p>
      <div className="mt-3 text-sm text-cream-muted">
        {booking.customer_name ?? 'Customer'}
        {booking.customer_phone ? ` · ${booking.customer_phone}` : ''}
      </div>
      <div className="mt-2 text-sm text-accent">
        {formatPrice(booking.total_amount_cents, booking.currency)}
      </div>
    </div>
  );
}

function EmptyState({ text, hint }: { text: string; hint: string }) {
  return (
    <div>
      <p
        className="text-base text-cream-dim"
        style={{ fontFamily: 'var(--font-inter)', fontStyle: 'italic' }}
      >
        {text}
      </p>
      <p className="mt-2 text-xs text-cream-dim">{hint}</p>
    </div>
  );
}

function MrrStat({ mrr }: { mrr: Record<string, number> }) {
  const entries = Object.entries(mrr).filter(([, v]) => v > 0);
  const display =
    entries.length === 0
      ? '—'
      : entries
          .map(
            ([cur, cents]) =>
              `${formatPrice(cents, cur)}`,
          )
          .join(' · ');
  return (
    <Link
      href="/plans"
      className="rounded-3xl border border-emerald-500/30 bg-emerald-500/5 p-6 transition hover:border-accent/50"
    >
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        MRR
      </p>
      <p
        className="mt-3 text-[20px] leading-[24px] text-cream"
        style={{ fontFamily: 'var(--font-inter)', fontWeight: 700 }}
      >
        {display}
      </p>
      <p className="mt-1 text-xs text-cream-dim">monthly recurring</p>
    </Link>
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
      ? 'border-bg-muted bg-bg-surface'
      : ratingAvg >= 4.5
        ? 'border-emerald-500/30 bg-emerald-500/5'
        : ratingAvg >= 4
          ? 'border-bg-muted bg-bg-surface'
          : 'border-amber-500/30 bg-amber-500/5';
  return (
    <Link
      href="/reviews"
      className={`rounded-3xl border p-6 transition hover:border-accent/50 ${tone}`}
    >
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        Avg rating
      </p>
      <div className="mt-3 flex items-baseline gap-1">
        <p
          className="text-[28px] leading-[32px] text-cream"
          style={{ fontFamily: 'var(--font-inter)', fontWeight: 700 }}
        >
          {ratingAvg !== null ? ratingAvg.toFixed(2) : '—'}
        </p>
        {ratingAvg !== null && <span className="text-base text-accent">★</span>}
      </div>
      <p className="mt-1 text-xs text-cream-dim">
        {ratingCount} review{ratingCount === 1 ? '' : 's'}
      </p>
    </Link>
  );
}

function CancellationStat({
  rate,
  cancelled,
  total,
}: {
  rate: number;
  cancelled: number;
  total: number;
}) {
  const pct = Math.round(rate * 1000) / 10;
  const tone =
    total === 0
      ? 'border-bg-muted bg-bg-surface'
      : rate >= 0.15
        ? 'border-red-500/40 bg-red-500/5'
        : rate >= 0.07
          ? 'border-amber-500/30 bg-amber-500/5'
          : 'border-emerald-500/30 bg-emerald-500/5';
  return (
    <Link
      href="/bookings"
      className={`rounded-3xl border p-6 transition hover:border-accent/50 ${tone}`}
    >
      <p className="text-[10px] uppercase tracking-widest text-cream-dim">
        Cancellation rate
      </p>
      <p
        className="mt-3 text-[28px] leading-[32px] text-cream"
        style={{ fontFamily: 'var(--font-inter)', fontWeight: 700 }}
      >
        {total === 0 ? '—' : `${pct}%`}
      </p>
      <p className="mt-1 text-xs text-cream-dim">
        {cancelled} of {total} bookings
      </p>
    </Link>
  );
}

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5 text-accent">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= rating ? '' : 'text-cream-dim'}>
          ★
        </span>
      ))}
    </span>
  );
}
