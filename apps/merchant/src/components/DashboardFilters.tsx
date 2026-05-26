'use client';

import { useState } from 'react';

import type { VendorLocation } from '@/lib/vendor';

export type DateRangePreset =
  | 'today'
  | '7d'
  | '30d'
  | '90d'
  | 'all'
  | 'custom';

export interface DashboardFilterState {
  preset: DateRangePreset;
  /** ISO. Inclusive. */
  from: string | null;
  /** ISO. Inclusive. */
  to: string | null;
  location_id: string | null;
}

const PRESETS: { value: DateRangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7d' },
  { value: '30d', label: 'Last 30d' },
  { value: '90d', label: 'Last 90d' },
  { value: 'all', label: 'All time' },
  { value: 'custom', label: 'Custom' },
];

export function presetRange(preset: DateRangePreset): {
  from: string | null;
  to: string | null;
} {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const daysAgo = (n: number) => {
    const d = new Date(startOfDay);
    d.setDate(d.getDate() - n);
    return d;
  };

  switch (preset) {
    case 'today':
      return { from: startOfDay.toISOString(), to: null };
    case '7d':
      return { from: daysAgo(7).toISOString(), to: null };
    case '30d':
      return { from: daysAgo(30).toISOString(), to: null };
    case '90d':
      return { from: daysAgo(90).toISOString(), to: null };
    case 'all':
    case 'custom':
      return { from: null, to: null };
  }
}

export function summarizeFilters(
  filters: DashboardFilterState,
  locations: VendorLocation[],
): string {
  const parts: string[] = [];
  const presetLabel = PRESETS.find((p) => p.value === filters.preset)?.label;
  if (filters.preset === 'custom') {
    if (filters.from || filters.to) {
      const fmt = (s: string | null) =>
        s ? new Date(s).toLocaleDateString() : '…';
      parts.push(`${fmt(filters.from)} → ${fmt(filters.to)}`);
    } else {
      parts.push('Custom');
    }
  } else if (presetLabel) {
    parts.push(presetLabel);
  }
  if (filters.location_id) {
    const loc = locations.find((l) => l.id === filters.location_id);
    if (loc) parts.push(loc.label ?? loc.city);
  }
  return parts.join(' · ');
}

export function DashboardFilters({
  filters,
  locations,
  onChange,
}: {
  filters: DashboardFilterState;
  /** Locations within the currently-active region. */
  locations: VendorLocation[];
  onChange: (next: DashboardFilterState) => void;
}) {
  // Date inputs use yyyy-mm-dd; we render the ISO state for display only.
  const isoToDate = (iso: string | null): string =>
    iso ? new Date(iso).toISOString().slice(0, 10) : '';
  const dateToIso = (yyyyMmDd: string, endOfDay: boolean): string | null => {
    if (!yyyyMmDd) return null;
    const d = new Date(yyyyMmDd);
    if (endOfDay) d.setHours(23, 59, 59, 999);
    return d.toISOString();
  };

  const [customOpen, setCustomOpen] = useState(filters.preset === 'custom');

  return (
    <div className="mb-8 rounded-3xl border border-neutral-800 bg-bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[10px] uppercase tracking-widest text-cream-dim">
          When
        </span>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              onClick={() => {
                setCustomOpen(p.value === 'custom');
                if (p.value === 'custom') {
                  onChange({ ...filters, preset: 'custom' });
                } else {
                  const r = presetRange(p.value);
                  onChange({
                    ...filters,
                    preset: p.value,
                    from: r.from,
                    to: r.to,
                  });
                }
              }}
              className={`rounded-full px-3 py-1.5 text-xs transition ${
                filters.preset === p.value
                  ? 'bg-cream text-ink'
                  : 'border border-neutral-800 text-cream-muted hover:text-cream'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {locations.length > 1 && (
          <>
            <span className="ml-auto text-[10px] uppercase tracking-widest text-cream-dim">
              Shop
            </span>
            <select
              value={filters.location_id ?? ''}
              onChange={(e) =>
                onChange({
                  ...filters,
                  location_id: e.target.value || null,
                })
              }
              className="rounded-full border border-neutral-800 bg-transparent px-3 py-1.5 text-xs text-cream outline-none focus:border-accent"
            >
              <option value="" className="bg-bg">
                All shops
              </option>
              {locations.map((l) => (
                <option key={l.id} value={l.id} className="bg-bg">
                  {l.label ?? l.address_line1.slice(0, 40)} — {l.city}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {customOpen && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <DateField
            label="From"
            value={isoToDate(filters.from)}
            onChange={(v) =>
              onChange({ ...filters, from: dateToIso(v, false) })
            }
          />
          <DateField
            label="To"
            value={isoToDate(filters.to)}
            onChange={(v) => onChange({ ...filters, to: dateToIso(v, true) })}
          />
          {(filters.from || filters.to) && (
            <button
              onClick={() => onChange({ ...filters, from: null, to: null })}
              className="text-xs text-cream-muted hover:text-cream"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-widest text-cream-dim">
        {label}
      </span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-xl border border-neutral-800 bg-transparent px-3 py-2 text-sm text-cream outline-none focus:border-accent"
      />
    </label>
  );
}

export function defaultDashboardFilters(): DashboardFilterState {
  // Default to 30 days so the dashboard tells a useful "recent" story
  // without showing all-time noise; merchants can switch to All time if they
  // want the totals.
  const r = presetRange('30d');
  return {
    preset: '30d',
    from: r.from,
    to: r.to,
    location_id: null,
  };
}

