'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { Shell } from '@/components/Shell';
import { RegionShopBlock } from '@/components/ShopBlock';
import { ApiError } from '@/lib/api';
import {
  COUNTRY_BY_CODE,
  SUPPORTED_COUNTRIES,
  addMyRegion,
  listMyRegions,
  removeMyRegion,
  setPrimaryRegion,
} from '@/lib/region';
import { useActiveRegion } from '@/lib/use-active-region';
import { getMyVendor } from '@/lib/vendor';

export default function RegionsPage() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // Which region's shops are showing below. Defaults to the active picker
  // region so this page stays in sync with the global chip in the header.
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null);

  const { data: regions, isLoading } = useQuery({
    queryKey: ['vendor-regions'],
    queryFn: listMyRegions,
  });
  const { data: vendor } = useQuery({
    queryKey: ['vendor', 'me'],
    queryFn: getMyVendor,
  });
  const { active } = useActiveRegion();

  // Default the in-page selection to whichever region the header chip is on.
  useEffect(() => {
    if (selectedCountry === null && active) {
      setSelectedCountry(active.country);
    }
  }, [active, selectedCountry]);

  const selected =
    regions?.find((r) => r.country === selectedCountry) ??
    regions?.find((r) => r.is_primary) ??
    regions?.[0] ??
    null;

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ['vendor-regions'] });

  const add = useMutation({
    mutationFn: (country: string) => addMyRegion(country),
    onSuccess: (region) => {
      setError(null);
      setAddOpen(false);
      setSelectedCountry(region.country);
      invalidate();
    },
    onError: (e) => setError(describeError(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeMyRegion(id),
    onSuccess: () => {
      setError(null);
      invalidate();
    },
    onError: (e) => setError(describeError(e)),
  });

  const makePrimary = useMutation({
    mutationFn: (id: string) => setPrimaryRegion(id),
    onSuccess: () => {
      setError(null);
      invalidate();
    },
    onError: (e) => setError(describeError(e)),
  });

  const have = new Set(regions?.map((r) => r.country) ?? []);
  const available = SUPPORTED_COUNTRIES.filter((c) => !have.has(c.code));

  return (
    <Shell
      eyebrow="Markets"
      title={
        <>
          Operating <span className="italic-accent">regions</span>
        </>
      }
    >
      <p className="-mt-6 mb-8 max-w-md text-base leading-7 text-cream-muted">
        Each region locks the currency you price in for that market. Pick a
        region to manage its shops and photos.
      </p>

      {/* ---- Region chip selector ---- */}
      {isLoading ? (
        <p className="text-cream-muted">Loading…</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(regions ?? []).map((r) => {
            const c = COUNTRY_BY_CODE[r.country];
            const isOn = selected?.id === r.id;
            return (
              <button
                key={r.id}
                onClick={() => setSelectedCountry(r.country)}
                className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                  isOn
                    ? 'border-accent bg-accent/10 text-cream'
                    : 'border-neutral-800 text-cream-muted hover:border-cream-muted hover:text-cream'
                }`}
              >
                <span>{c?.flag ?? '🏳️'}</span>
                <span>{c?.name ?? r.country}</span>
                <span
                  className={`text-[10px] uppercase tracking-widest ${
                    isOn ? 'text-accent' : 'text-cream-dim'
                  }`}
                >
                  {r.currency}
                </span>
                {r.is_primary && (
                  <span className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[9px] uppercase tracking-widest text-accent">
                    Primary
                  </span>
                )}
              </button>
            );
          })}
          {available.length > 0 && (
            <button
              onClick={() => setAddOpen((v) => !v)}
              className={`flex items-center gap-2 rounded-full border-2 border-dashed px-4 py-2 text-sm transition ${
                addOpen
                  ? 'border-accent text-cream'
                  : 'border-neutral-800 text-cream-muted hover:border-cream-muted hover:text-cream'
              }`}
            >
              {addOpen ? '×' : '+'} {addOpen ? 'Close' : 'Add region'}
            </button>
          )}
        </div>
      )}

      {/* ---- Add-region popover ---- */}
      {addOpen && available.length > 0 && (
        <section className="mt-4 rounded-2xl border border-neutral-800 bg-bg-surface p-4">
          <p className="mb-3 text-[10px] uppercase tracking-widest text-cream-dim">
            Pick a country to add
          </p>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
            {available.map((c) => (
              <button
                key={c.code}
                onClick={() => add.mutate(c.code)}
                disabled={add.isPending}
                className="flex items-center gap-2 rounded-xl border border-neutral-800 px-3 py-2 text-left text-sm transition hover:border-accent/50 disabled:opacity-60"
              >
                <span>{c.flag}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-cream">{c.name}</p>
                  <p className="text-[10px] uppercase tracking-widest text-cream-dim">
                    {c.currency}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

      {/* ---- Selected region card ---- */}
      {selected && (
        <section className="mt-8">
          {/* Region actions strip */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-800 bg-bg-surface px-5 py-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl">
                {COUNTRY_BY_CODE[selected.country]?.flag ?? '🏳️'}
              </span>
              <div>
                <p className="text-sm text-cream">
                  {COUNTRY_BY_CODE[selected.country]?.name ?? selected.country}
                </p>
                <p className="text-[10px] uppercase tracking-widest text-cream-dim">
                  Pricing in {selected.currency}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!selected.is_primary && (
                <button
                  onClick={() => makePrimary.mutate(selected.id)}
                  disabled={makePrimary.isPending}
                  className="rounded-full border border-neutral-800 px-3 py-1.5 text-xs text-cream-muted hover:border-cream-muted hover:text-cream"
                >
                  Make primary
                </button>
              )}
              {(regions?.length ?? 0) > 1 && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        `Remove ${COUNTRY_BY_CODE[selected.country]?.name ?? selected.country} as an operating region? Existing shops will lose their region link.`,
                      )
                    ) {
                      remove.mutate(selected.id);
                      setSelectedCountry(null);
                    }
                  }}
                  disabled={remove.isPending}
                  className="rounded-full border border-neutral-800 px-3 py-1.5 text-xs text-cream-muted transition hover:border-red-500/50 hover:text-red-400"
                >
                  Remove region
                </button>
              )}
            </div>
          </div>

          {/* Shops for the selected region only */}
          <RegionShopBlock
            region={selected}
            locations={(vendor?.locations ?? []).filter(
              (l) => l.region_id === selected.id,
            )}
            onChanged={async () => {
              await qc.invalidateQueries({ queryKey: ['vendor', 'me'] });
            }}
          />
        </section>
      )}
    </Shell>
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
