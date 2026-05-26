'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  type SupportCategory,
  type SupportStatus,
  createTicket,
  listMyTickets,
} from '@/lib/support';

const CATEGORY_OPTIONS: SupportCategory[] = [
  'bookings',
  'payments',
  'profile',
  'promotions',
  'gift_cards',
  'technical',
  'other',
];

const STATUS_TONE: Record<SupportStatus, string> = {
  open: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  awaiting_customer:
    'bg-sky-500/10 text-sky-400 border-sky-500/30',
  resolved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  closed: 'bg-neutral-500/10 text-neutral-300 border-neutral-500/30',
};

export default function SupportPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['tickets', 'me'],
    queryFn: listMyTickets,
  });

  return (
    <Shell
      eyebrow="Help"
      title={
        <>
          Support <span className="italic-accent">tickets</span>
        </>
      }
    >
      <div className="flex items-center justify-between">
        <p className="max-w-md text-base text-cream-muted">
          Raise a ticket for anything that needs human attention. We typically
          reply within a business day.
        </p>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : 'New ticket'}
        </button>
      </div>

      {showCreate && (
        <NewTicketForm
          onCreated={async () => {
            await qc.invalidateQueries({ queryKey: ['tickets', 'me'] });
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-10">
        {isLoading ? (
          <p className="text-cream-muted">Loading…</p>
        ) : !tickets || tickets.length === 0 ? (
          <div
            className="rounded-3xl border border-neutral-800 bg-bg-surface p-12 text-center"
            style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
          >
            <p className="text-base text-cream-dim">
              No tickets yet.
            </p>
            <p className="mt-2 text-sm text-cream-dim">
              When you raise one, the thread appears here.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {tickets.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/support/${t.id}`}
                  className="block rounded-3xl border border-neutral-800 bg-bg-surface p-6 transition hover:border-accent/50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] uppercase tracking-widest text-accent">
                          {CATEGORY_LABELS[t.category as SupportCategory]}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-widest ${
                            STATUS_TONE[t.status as SupportStatus]
                          }`}
                        >
                          {STATUS_LABELS[t.status as SupportStatus]}
                        </span>
                      </div>
                      <p
                        className="mt-2 text-lg text-cream"
                        style={{ fontFamily: 'var(--font-fraunces)' }}
                      >
                        {t.subject}
                      </p>
                    </div>
                    <span className="text-xs text-cream-dim">
                      {new Date(t.updated_at).toLocaleDateString()}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Shell>
  );
}

function NewTicketForm({ onCreated }: { onCreated: () => void | Promise<void> }) {
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportCategory>('bookings');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => createTicket({ subject, category, body }),
    onSuccess: async () => {
      setSubject('');
      setBody('');
      setError(null);
      await onCreated();
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        if (typeof e.body === 'object' && e.body && 'detail' in e.body) {
          const d = (e.body as { detail: unknown }).detail;
          setError(Array.isArray(d) ? (d[0] as { msg?: string })?.msg ?? 'Validation error' : String(d));
        } else setError(`Error ${e.status}`);
      } else setError('Could not create ticket');
    },
  });

  const valid = subject.trim().length >= 2 && body.trim().length >= 2;

  return (
    <section className="mt-8 rounded-3xl border border-neutral-800 bg-bg-surface p-7">
      <h2 className="text-base font-semibold tracking-tight text-cream">
        New ticket
      </h2>
      <div className="mt-6 grid gap-4">
        <label className="block">
          <span className="text-[11px] uppercase tracking-widest text-cream-dim">
            Subject
          </span>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="One-line summary"
            className="mt-2 w-full rounded-xl border border-neutral-800 bg-transparent px-4 py-3 text-cream outline-none focus:border-accent"
          />
        </label>
        <label className="block">
          <span className="text-[11px] uppercase tracking-widest text-cream-dim">
            Category
          </span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as SupportCategory)}
            className="mt-2 w-full rounded-xl border border-neutral-800 bg-transparent px-4 py-3 text-cream outline-none focus:border-accent"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c} className="bg-bg">
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] uppercase tracking-widest text-cream-dim">
            Details
          </span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={5}
            placeholder="Describe what's happening, with steps if relevant."
            className="mt-2 w-full rounded-xl border border-neutral-800 bg-transparent px-4 py-3 text-cream outline-none focus:border-accent"
          />
        </label>
      </div>
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      <button
        onClick={() => create.mutate()}
        disabled={!valid || create.isPending}
        className="mt-6 rounded-2xl bg-accent px-6 py-3 text-sm font-medium text-bg disabled:opacity-60"
      >
        {create.isPending ? 'Sending…' : 'Send ticket'}
      </button>
    </section>
  );
}
