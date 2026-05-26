'use client';

import { useEffect, useRef, useState } from 'react';

import { type Region, REGIONS, REGION_COOKIE } from '@/lib/region';

export function RegionPicker({ current }: { current: Region }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const onSelect = (region: Region) => {
    // 365-day cookie. Path=/ so every page reads it.
    document.cookie = `${REGION_COOKIE}=${region.country}; path=/; max-age=${365 * 24 * 60 * 60}; samesite=lax`;
    setOpen(false);
    // Reload so server components re-render with the new region.
    window.location.reload();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full border border-bg-elevated bg-bg-surface px-3 py-1.5 text-xs text-cream hover:border-cream-muted"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="text-sm leading-none">{current.flag}</span>
        <span>{current.currency}</span>
        <svg
          width="10"
          height="10"
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden
        >
          <path
            d="M5 8l5 5 5-5"
            stroke="#c4b29c"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-3xl border border-bg-elevated bg-bg-surface shadow-2xl"
        >
          <div className="border-b border-bg-elevated px-5 py-3">
            <span className="text-[10px] uppercase tracking-widest text-cream-dim">
              Region
            </span>
            <p
              className="mt-1 text-base text-cream"
              style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
            >
              Browse local places &amp; pricing.
            </p>
          </div>
          <ul className="max-h-80 overflow-y-auto py-1">
            {REGIONS.map((r) => {
              const isActive = r.country === current.country;
              return (
                <li key={r.country}>
                  <button
                    onClick={() => onSelect(r)}
                    role="option"
                    aria-selected={isActive}
                    className={`flex w-full items-center justify-between px-5 py-3 text-left text-sm transition ${
                      isActive
                        ? 'bg-bg-elevated text-cream'
                        : 'text-cream-muted hover:bg-bg-elevated hover:text-cream'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="text-base leading-none">{r.flag}</span>
                      <span>{r.name}</span>
                    </span>
                    <span
                      className={
                        isActive ? 'text-xs text-accent' : 'text-xs text-cream-dim'
                      }
                    >
                      {r.currency}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
