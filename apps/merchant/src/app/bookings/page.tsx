'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  type BookingFilter,
  type BookingStatus,
  type VendorBooking,
  cancelBooking,
  formatPrice,
  listVendorBookings,
  recommendFollowUp,
  scheduleFollowUp,
} from '@/lib/booking';
import { useActiveRegion } from '@/lib/use-active-region';

const FILTERS: { value: BookingFilter; label: string }[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'all', label: 'All' },
];

const STATUS_TONE: Record<BookingStatus, string> = {
  pending: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  confirmed: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  in_progress: 'bg-sky-500/10 text-sky-400 border-sky-500/30',
  completed: 'bg-bg-elevated text-cream-muted border-bg-muted/30',
  cancelled: 'bg-red-500/10 text-red-400 border-red-500/30',
  no_show: 'bg-red-500/10 text-red-400 border-red-500/30',
};

export default function BookingsPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<BookingFilter>('upcoming');

  const { active } = useActiveRegion();
  const currency = active?.currency ?? null;

  const { data, isLoading } = useQuery({
    queryKey: ['vendor-bookings', filter, currency],
    queryFn: () => listVendorBookings(filter, currency),
  });

  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      cancelBooking(id, reason || undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vendor-bookings'] });
      setCancellingId(null);
    },
  });

  return (
    <Shell
      eyebrow="Schedule"
      title={
        <>
          Your <span className="italic-accent">bookings</span>
        </>
      }
    >
      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            className={`rounded-full px-4 py-2 text-sm transition ${
              filter === f.value
                ? 'bg-cream text-ink'
                : 'border border-bg-muted text-cream-muted hover:text-cream'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="mt-10 text-cream-muted">Loading…</p>
      ) : !data || data.length === 0 ? (
        <div className="mt-10">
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
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M3 9h18M8 3v4M16 3v4" />
                <path d="m9 14 2 2 4-4" />
              </svg>
            }
            title="No bookings yet"
            description={
              filter === 'upcoming'
                ? 'When customers book through the Concierge, upcoming appointments land here.'
                : 'Bookings from this period will show up here once they happen.'
            }
          />
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {data.map((b) => (
            <BookingRow
              key={b.id}
              booking={b}
              canCancel={
                filter !== 'past' &&
                b.status !== 'cancelled' &&
                b.status !== 'completed' &&
                b.status !== 'no_show'
              }
              cancellingNow={cancellingId === b.id}
              onCancelStart={() => setCancellingId(b.id)}
              onCancelAbort={() => setCancellingId(null)}
              onCancelConfirm={(reason) => cancel.mutate({ id: b.id, reason })}
              cancelPending={cancel.isPending && cancel.variables?.id === b.id}
              cancelError={
                cancel.isError && cancel.variables?.id === b.id
                  ? describeError(cancel.error)
                  : null
              }
              onChanged={() =>
                qc.invalidateQueries({ queryKey: ['vendor-bookings'] })
              }
            />
          ))}
        </ul>
      )}
    </Shell>
  );
}

function BookingRow({
  booking,
  canCancel,
  cancellingNow,
  onCancelStart,
  onCancelAbort,
  onCancelConfirm,
  cancelPending,
  cancelError,
  onChanged,
}: {
  booking: VendorBooking;
  canCancel: boolean;
  cancellingNow: boolean;
  onCancelStart: () => void;
  onCancelAbort: () => void;
  onCancelConfirm: (reason: string) => void;
  cancelPending: boolean;
  cancelError: string | null;
  onChanged: () => void;
}) {
  const [reason, setReason] = useState('');
  const [followOpen, setFollowOpen] = useState(false);
  const start = new Date(booking.starts_at);
  const end = new Date(booking.ends_at);
  const sameDay =
    start.toDateString() === end.toDateString();

  return (
    <li className="rounded-3xl border border-bg-muted bg-bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] uppercase tracking-widest text-accent">
              {start.toLocaleDateString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-widest ${
                STATUS_TONE[booking.status]
              }`}
            >
              {booking.status.replaceAll('_', ' ')}
            </span>
            {(booking.rescheduled_count ?? 0) > 0 && (
              <span
                className="rounded-full border border-bg-elevated bg-bg-elevated/50 px-2 py-0.5 text-[10px] uppercase tracking-widest text-cream-muted"
                title={
                  booking.rescheduled_at
                    ? `Last moved ${new Date(booking.rescheduled_at).toLocaleString()}`
                    : undefined
                }
              >
                Rescheduled · {booking.rescheduled_count}×
              </span>
            )}
            {booking.parent_booking_id && (
              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-sky-300">
                Follow-up
              </span>
            )}
            {booking.followup_recommended_at && (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-accent">
                Follow-up rec. {new Date(booking.followup_recommended_at).toLocaleDateString()}
              </span>
            )}
          </div>
          <p
            className="mt-2 text-2xl text-cream"
            style={{ fontFamily: 'var(--font-inter)' }}
          >
            {booking.service_name}
          </p>
          <p className="mt-1 text-sm text-cream-muted">
            {start.toLocaleTimeString(undefined, {
              hour: 'numeric',
              minute: '2-digit',
            })}
            {' – '}
            {sameDay
              ? end.toLocaleTimeString(undefined, {
                  hour: 'numeric',
                  minute: '2-digit',
                })
              : end.toLocaleString()}
          </p>
        </div>

        <div className="text-right">
          <p
            className="text-xl text-cream"
            style={{ fontFamily: 'var(--font-inter)' }}
          >
            {formatPrice(booking.total_amount_cents, booking.currency)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-bg-muted pt-4">
        <div className="text-sm text-cream-muted">
          {booking.customer_name ?? 'Customer'}
          {booking.customer_phone && (
            <>
              {' · '}
              <a
                href={`tel:${booking.customer_phone}`}
                className="hover:text-cream"
              >
                {booking.customer_phone}
              </a>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!cancellingNow && (
            <button
              onClick={() => setFollowOpen((v) => !v)}
              className="rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted transition hover:border-accent/50 hover:text-cream"
            >
              {followOpen ? 'Close' : 'Follow-up'}
            </button>
          )}
          {canCancel && !cancellingNow && (
            <button
              onClick={onCancelStart}
              className="rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted transition hover:border-red-500/50 hover:text-red-400"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {followOpen && (
        <FollowUpPanel booking={booking} onChanged={onChanged} />
      )}

      {cancellingNow && (
        <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
          <p className="text-sm text-cream">
            Cancel this booking? The customer is notified and the slot opens
            back up.
          </p>
          <label className="mt-3 block">
            <span className="text-[11px] uppercase tracking-widest text-cream-dim">
              Reason for cancellation (shared with the customer)
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              placeholder="e.g. Therapist called in sick — happy to reschedule for tomorrow"
              className="mt-2 w-full rounded-xl border border-bg-muted bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
            />
          </label>
          {cancelError && (
            <p className="mt-2 text-xs text-red-400">{cancelError}</p>
          )}
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => onCancelConfirm(reason.trim())}
              disabled={cancelPending}
              className="rounded-full bg-red-500/80 px-4 py-2 text-xs font-medium text-bg disabled:opacity-50"
            >
              {cancelPending ? 'Cancelling…' : 'Confirm cancellation'}
            </button>
            <button
              onClick={() => {
                setReason('');
                onCancelAbort();
              }}
              className="rounded-full border border-bg-muted px-4 py-2 text-xs text-cream-muted"
            >
              Keep booking
            </button>
          </div>
        </div>
      )}

      {booking.status === 'cancelled' && booking.cancellation_reason && (
        <p className="mt-3 rounded-2xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-cream-muted">
          <span className="font-medium text-red-300">
            Cancelled by {booking.cancelled_by ?? 'system'}:
          </span>{' '}
          {booking.cancellation_reason}
        </p>
      )}

      {booking.notes && (
        <p className="mt-3 rounded-2xl bg-bg-elevated p-3 text-sm text-cream-muted">
          “{booking.notes}”
        </p>
      )}
    </li>
  );
}

function FollowUpPanel({
  booking,
  onChanged,
}: {
  booking: VendorBooking;
  onChanged: () => void;
}) {
  const [recDate, setRecDate] = useState('');
  const [schedDateTime, setSchedDateTime] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const recommend = useMutation({
    // <input type="date"> → ISO at 09:00 UTC for a sensible default time.
    mutationFn: () =>
      recommendFollowUp(
        booking.id,
        recDate ? new Date(`${recDate}T09:00:00Z`).toISOString() : null,
      ),
    onSuccess: () => {
      setMsg('Follow-up recommended — the patient will see the prompt.');
      onChanged();
    },
    onError: (e) => setMsg(describeError(e)),
  });

  const schedule = useMutation({
    mutationFn: () =>
      scheduleFollowUp(booking.id, new Date(schedDateTime).toISOString()),
    onSuccess: () => {
      setMsg('Follow-up appointment booked (complimentary).');
      onChanged();
    },
    onError: (e) => setMsg(describeError(e)),
  });

  return (
    <div className="mt-4 rounded-2xl border border-bg-muted bg-bg-elevated/40 p-4">
      <p className="mb-3 text-[11px] uppercase tracking-widest text-cream-dim">
        Follow-up
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <span className="text-xs text-cream-muted">
            Recommend a date (prompts the patient to book)
          </span>
          <div className="mt-2 flex gap-2">
            <input
              type="date"
              value={recDate}
              onChange={(e) => setRecDate(e.target.value)}
              className="flex-1 rounded-xl border border-bg-muted bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
            />
            <button
              onClick={() => recommend.mutate()}
              disabled={!recDate || recommend.isPending}
              className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-bg disabled:opacity-50"
            >
              Recommend
            </button>
          </div>
        </div>
        <div>
          <span className="text-xs text-cream-muted">
            Or book the follow-up now (complimentary, same treatment)
          </span>
          <div className="mt-2 flex gap-2">
            <input
              type="datetime-local"
              value={schedDateTime}
              onChange={(e) => setSchedDateTime(e.target.value)}
              className="flex-1 rounded-xl border border-bg-muted bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
            />
            <button
              onClick={() => schedule.mutate()}
              disabled={!schedDateTime || schedule.isPending}
              className="rounded-full border border-bg-muted px-4 py-2 text-xs text-cream-muted hover:border-cream-muted hover:text-cream disabled:opacity-50"
            >
              Schedule
            </button>
          </div>
        </div>
      </div>
      {msg && <p className="mt-3 text-xs text-accent">{msg}</p>}
    </div>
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
