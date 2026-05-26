'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  type SupportCategory,
  type SupportStatus,
  getMyTicket,
  replyToTicket,
} from '@/lib/support';

const STATUS_TONE: Record<SupportStatus, string> = {
  open: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  awaiting_customer: 'bg-sky-500/10 text-sky-400 border-sky-500/30',
  resolved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  closed: 'bg-neutral-500/10 text-neutral-300 border-neutral-500/30',
};

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: ticket, isLoading } = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => getMyTicket(id!),
    enabled: !!id,
  });

  const send = useMutation({
    mutationFn: () => replyToTicket(id!, reply),
    onSuccess: async () => {
      setReply('');
      setError(null);
      await qc.invalidateQueries({ queryKey: ['ticket', id] });
      await qc.invalidateQueries({ queryKey: ['tickets', 'me'] });
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setError(typeof e.body === 'object' && e.body && 'detail' in e.body ? String((e.body as { detail: unknown }).detail) : `Error ${e.status}`);
      } else setError('Could not send reply');
    },
  });

  if (isLoading || !ticket) {
    return (
      <Shell eyebrow="Help" title="Ticket">
        <p className="text-cream-muted">Loading…</p>
      </Shell>
    );
  }

  const canReply = ticket.status !== 'closed';

  return (
    <Shell
      eyebrow="Help"
      title={
        <span style={{ fontFamily: 'var(--font-fraunces)' }}>
          {ticket.subject}
        </span>
      }
    >
      <Link href="/support" className="-mt-6 mb-6 inline-block text-sm text-cream-muted hover:text-cream">
        ← All tickets
      </Link>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <span className="text-[10px] uppercase tracking-widest text-accent">
          {CATEGORY_LABELS[ticket.category as SupportCategory]}
        </span>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10px] uppercase tracking-widest ${
            STATUS_TONE[ticket.status as SupportStatus]
          }`}
        >
          {STATUS_LABELS[ticket.status as SupportStatus]}
        </span>
        <span className="text-xs text-cream-dim">
          Opened {new Date(ticket.created_at).toLocaleDateString()}
        </span>
      </div>

      <div className="space-y-4">
        {ticket.messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[85%] rounded-3xl p-5 ${
              m.author_role === 'admin'
                ? 'mr-auto bg-cream text-ink'
                : 'ml-auto bg-bg-surface text-cream'
            }`}
          >
            <div
              className={`mb-2 text-[10px] uppercase tracking-widest ${
                m.author_role === 'admin' ? 'text-accent-deep' : 'text-cream-dim'
              }`}
            >
              {m.author_role === 'admin' ? 'Revibe support' : 'You'} ·{' '}
              {new Date(m.created_at).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </div>
            <p className="whitespace-pre-wrap text-sm leading-6">{m.body}</p>
          </div>
        ))}
      </div>

      {canReply && (
        <section className="mt-12 rounded-3xl border border-neutral-800 bg-bg-surface p-6">
          <label className="block">
            <span className="text-[11px] uppercase tracking-widest text-cream-dim">
              Reply
            </span>
            <textarea
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows={4}
              placeholder="Add an update or follow-up question."
              className="mt-2 w-full rounded-xl border border-neutral-800 bg-transparent px-4 py-3 text-cream outline-none focus:border-accent"
            />
          </label>
          {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
          <button
            onClick={() => send.mutate()}
            disabled={reply.trim().length < 2 || send.isPending}
            className="mt-4 rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-60"
          >
            {send.isPending ? 'Sending…' : 'Send reply'}
          </button>
        </section>
      )}

      {ticket.status === 'closed' && (
        <p className="mt-12 text-center text-sm text-cream-dim">
          This ticket is closed. Raise a new one if you need help with this
          again.
        </p>
      )}
    </Shell>
  );
}
