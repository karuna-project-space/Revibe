'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  DAY_LABELS,
  type HoursDay,
  defaultWeek,
  listMyHours,
  updateMyHours,
} from '@/lib/hours';

function normalizeTime(t: string | null): string {
  if (!t) return '09:00';
  return t.slice(0, 5);
}

function toServerTime(t: string): string {
  // "09:00" -> "09:00:00"
  return t.length === 5 ? `${t}:00` : t;
}

export default function HoursPage() {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<HoursDay[] | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const { data: serverHours, isLoading } = useQuery({
    queryKey: ['hours', 'me'],
    queryFn: listMyHours,
  });

  useEffect(() => {
    if (serverHours !== undefined && draft === null) {
      if (serverHours.length === 0) {
        setDraft(defaultWeek());
      } else {
        const byDow = new Map(serverHours.map((h) => [h.day_of_week, h]));
        setDraft(
          Array.from({ length: 7 }, (_, i) => byDow.get(i) ?? defaultWeek()[i]),
        );
      }
    }
  }, [serverHours, draft]);

  const save = useMutation({
    mutationFn: (days: HoursDay[]) =>
      updateMyHours(
        days.map((d) => ({
          ...d,
          open_time: d.is_closed ? null : toServerTime(normalizeTime(d.open_time)),
          close_time: d.is_closed ? null : toServerTime(normalizeTime(d.close_time)),
        })),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hours', 'me'] });
      setSaveError(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
    onError: (e) => {
      setSaveError(describeError(e));
      setSaved(false);
    },
  });

  if (isLoading || !draft) {
    return (
      <Shell eyebrow="Schedule" title="Hours">
        <p className="text-cream-muted">Loading…</p>
      </Shell>
    );
  }

  const update = (dow: number, patch: Partial<HoursDay>) => {
    setDraft((d) =>
      (d ?? []).map((h) => (h.day_of_week === dow ? { ...h, ...patch } : h)),
    );
    setSaved(false);
  };

  return (
    <Shell
      eyebrow="Schedule"
      title={
        <>
          Weekly <span className="italic-accent">hours</span>
        </>
      }
    >
      <p className="-mt-6 mb-10 max-w-md text-base text-cream-muted">
        Customers can only book during these windows. Turn a day off to mark it
        closed.
      </p>

      <div className="overflow-hidden rounded-3xl border border-neutral-800 bg-bg-surface">
        {draft.map((h, idx) => (
          <div
            key={h.day_of_week}
            className={`flex flex-wrap items-center gap-4 px-6 py-5 ${
              idx !== 0 ? 'border-t border-neutral-800' : ''
            }`}
          >
            <span className="w-32 text-cream">
              {DAY_LABELS[h.day_of_week]}
            </span>

            <Toggle
              checked={!h.is_closed}
              onChange={(open) =>
                update(h.day_of_week, {
                  is_closed: !open,
                  open_time: open && !h.open_time ? '09:00:00' : h.open_time,
                  close_time: open && !h.close_time ? '18:00:00' : h.close_time,
                })
              }
              label={h.is_closed ? 'Closed' : 'Open'}
            />

            <div
              className={`ml-auto flex items-center gap-3 ${
                h.is_closed ? 'opacity-30' : ''
              }`}
            >
              <input
                type="time"
                disabled={h.is_closed}
                value={normalizeTime(h.open_time)}
                onChange={(e) =>
                  update(h.day_of_week, { open_time: toServerTime(e.target.value) })
                }
                className="rounded-xl border border-neutral-800 bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
              />
              <span className="text-cream-dim">–</span>
              <input
                type="time"
                disabled={h.is_closed}
                value={normalizeTime(h.close_time)}
                onChange={(e) =>
                  update(h.day_of_week, { close_time: toServerTime(e.target.value) })
                }
                className="rounded-xl border border-neutral-800 bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 flex items-center gap-4">
        <button
          onClick={() => save.mutate(draft)}
          disabled={save.isPending}
          className="rounded-2xl bg-accent px-6 py-3 text-sm font-medium text-bg disabled:opacity-60"
        >
          {save.isPending ? 'Saving…' : 'Save hours'}
        </button>
        {saved && <span className="text-sm text-emerald-400">Saved.</span>}
        {saveError && <span className="text-sm text-red-400">{saveError}</span>}
      </div>
    </Shell>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="flex items-center gap-3"
    >
      <span
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
          checked ? 'bg-accent' : 'bg-neutral-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-cream transition ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span
        className={`text-xs uppercase tracking-widest ${
          checked ? 'text-accent' : 'text-cream-dim'
        }`}
      >
        {label}
      </span>
    </button>
  );
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (typeof err.body === 'object' && err.body && 'detail' in err.body) {
      const d = (err.body as { detail: unknown }).detail;
      if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'msg' in d[0]) {
        return String((d[0] as { msg: unknown }).msg);
      }
      return String(d);
    }
    return `Error ${err.status}`;
  }
  return 'Could not save. Try again.';
}
