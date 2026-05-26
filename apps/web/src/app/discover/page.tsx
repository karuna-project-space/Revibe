import Link from 'next/link';

import { Nav } from '@/components/Nav';
import { VendorCard } from '@/components/VendorCard';
import {
  CATEGORY_LABELS,
  type SortBy,
  type VendorCategory,
  search,
} from '@/lib/api';
import type { Region } from '@/lib/region';
import { currentRegion } from '@/lib/region-server';

const CATEGORIES: VendorCategory[] = [
  'salon',
  'spa',
  'gym',
  'yoga',
  'nail_bar',
  'beauty_clinic',
  'fitness_studio',
  'wellness_center',
  'dermatology',
  'cosmetology',
];

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'relevance', label: 'Best match' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
];

const RATING_OPTIONS: { value: string | undefined; label: string }[] = [
  { value: undefined, label: 'Any rating' },
  { value: '3', label: '3.0+' },
  { value: '4', label: '4.0+' },
  { value: '4.5', label: '4.5+' },
];

// Culturally calibrated price ceilings per currency (in minor units / cents).
// Tuned so each tier maps to roughly the same "feel" across regions, since
// vendors price in native currency with no FX conversion.
const PRICE_BUCKETS: Record<string, number[]> = {
  USD: [5000, 10000, 20000],
  EUR: [4500, 9000, 18000],
  GBP: [4000, 8000, 16000],
  CAD: [7500, 15000, 30000],
  AUD: [8000, 16000, 32000],
  SGD: [8000, 16000, 32000],
  AED: [20000, 50000, 100000],
  INR: [200000, 500000, 1000000],
};

function priceOptions(
  region: Region,
): { value: string | undefined; label: string }[] {
  const buckets = PRICE_BUCKETS[region.currency] ?? PRICE_BUCKETS.USD;
  const fmt = (cents: number) => {
    try {
      return new Intl.NumberFormat(region.locale, {
        style: 'currency',
        currency: region.currency,
        maximumFractionDigits: 0,
      }).format(cents / 100);
    } catch {
      return `${region.currency} ${(cents / 100).toFixed(0)}`;
    }
  };
  return [
    { value: undefined, label: 'Any price' },
    ...buckets.map((c) => ({ value: String(c), label: `Under ${fmt(c)}` })),
  ];
}

interface PageProps {
  searchParams: Promise<{
    q?: string;
    category?: string;
    sort_by?: string;
    min_rating?: string;
    max_price_cents?: string;
  }>;
}

export default async function DiscoverPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const category = isCategory(params.category) ? params.category : undefined;
  const sort_by = isSort(params.sort_by) ? params.sort_by : 'relevance';
  const min_rating = params.min_rating ? Number(params.min_rating) : undefined;
  const max_price_cents = params.max_price_cents
    ? Number(params.max_price_cents)
    : undefined;
  const q = params.q?.trim() || undefined;

  const region = await currentRegion();
  const result = await search({
    q,
    category,
    country: region.country,
    sort_by,
    min_rating,
    max_price_cents,
    limit: 30,
  }).catch(() => null);

  return (
    <>
      <Nav />

      <main className="mx-auto max-w-6xl px-8 pt-32 pb-24 lg:pt-40">
        <span className="eyebrow">
          {region.flag} Browsing {region.name} · prices in {region.currency}
        </span>
        <h1 className="mt-3 font-display text-5xl font-bold leading-[56px] tracking-tight text-cream lg:text-[64px] lg:leading-[64px]">
          Discover <span className="italic-accent">places</span>
        </h1>

        {/* Search */}
        <form action="/discover" className="mt-10 flex flex-wrap items-center gap-2">
          {/* preserve current filters across submits */}
          {category && <input type="hidden" name="category" value={category} />}
          {sort_by !== 'relevance' && (
            <input type="hidden" name="sort_by" value={sort_by} />
          )}
          {min_rating !== undefined && (
            <input type="hidden" name="min_rating" value={String(min_rating)} />
          )}
          {max_price_cents !== undefined && (
            <input
              type="hidden"
              name="max_price_cents"
              value={String(max_price_cents)}
            />
          )}
          <input
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="Search by name or treatment"
            className="flex-1 rounded-full bg-bg-surface px-6 py-3.5 text-sm text-cream placeholder:text-cream-dim outline-none focus:ring-1 focus:ring-accent"
          />
          <button type="submit" className="pill-primary text-sm">
            Search
          </button>
        </form>

        {/* Categories */}
        <div className="mt-8 flex flex-wrap gap-2">
          <ChipLink
            label="All"
            active={!category}
            href={hrefWith(params, { category: undefined })}
          />
          {CATEGORIES.map((c) => (
            <ChipLink
              key={c}
              label={CATEGORY_LABELS[c]}
              active={category === c}
              href={hrefWith(params, { category: c })}
            />
          ))}
        </div>

        {/* Filter row — compact dropdowns */}
        <FilterBar
          sort_by={sort_by}
          min_rating={min_rating}
          max_price_cents={max_price_cents}
          params={params}
          region={region}
        />

        {/* Results */}
        {!result ? (
          <p className="mt-16 text-center text-cream-muted">
            Could not load results.
          </p>
        ) : result.items.length === 0 ? (
          <div className="mt-16 text-center">
            <p
              className="text-lg text-cream-dim"
              style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
            >
              No places in {region.flag} {region.name} match these filters yet.
            </p>
            <p className="mt-3 text-sm text-cream-muted">
              Change your region from the picker in the top-right, or widen the filters.
            </p>
          </div>
        ) : (
          <>
            <p className="mt-10 text-sm text-cream-muted">
              {result.total} {result.total === 1 ? 'place' : 'places'}
            </p>
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.items.map((hit) => (
                <VendorCard key={hit.vendor_id} hit={hit} />
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}

function ChipLink({
  label,
  active,
  href,
}: {
  label: string;
  active: boolean;
  href: string;
}) {
  return (
    <Link
      href={href as never}
      className={
        active
          ? 'rounded-full bg-cream px-4 py-2 text-sm text-ink'
          : 'rounded-full border border-bg-elevated px-4 py-2 text-sm text-cream-muted hover:border-cream-muted hover:text-cream'
      }
    >
      {label}
    </Link>
  );
}

function FilterBar({
  sort_by,
  min_rating,
  max_price_cents,
  params,
  region,
}: {
  sort_by: SortBy;
  min_rating: number | undefined;
  max_price_cents: number | undefined;
  params: Record<string, string | undefined>;
  region: Region;
}) {
  const sortLabel =
    SORT_OPTIONS.find((s) => s.value === sort_by)?.label ?? 'Best match';
  const ratingLabel =
    RATING_OPTIONS.find(
      (r) =>
        (r.value === undefined && min_rating === undefined) ||
        (r.value !== undefined && Number(r.value) === min_rating),
    )?.label ?? 'Any';
  const prices = priceOptions(region);
  const priceLabel =
    prices.find(
      (p) =>
        (p.value === undefined && max_price_cents === undefined) ||
        (p.value !== undefined && Number(p.value) === max_price_cents),
    )?.label ?? 'Any';

  const anyActive =
    sort_by !== 'relevance' ||
    min_rating !== undefined ||
    max_price_cents !== undefined;

  return (
    <div className="mt-8 flex flex-wrap items-center gap-2 border-b border-bg-elevated pb-6">
      <FilterMenu
        label="Sort"
        value={sortLabel}
        active={sort_by !== 'relevance'}
      >
        {SORT_OPTIONS.map((s) => (
          <OptionLink
            key={s.value}
            label={s.label}
            active={sort_by === s.value}
            href={hrefWith(params, {
              sort_by: s.value === 'relevance' ? undefined : s.value,
            })}
          />
        ))}
      </FilterMenu>

      <FilterMenu
        label="Rating"
        value={ratingLabel}
        active={min_rating !== undefined}
      >
        {RATING_OPTIONS.map((r) => (
          <OptionLink
            key={r.label}
            label={r.label}
            active={
              (r.value === undefined && min_rating === undefined) ||
              (r.value !== undefined && Number(r.value) === min_rating)
            }
            href={hrefWith(params, { min_rating: r.value })}
          />
        ))}
      </FilterMenu>

      <FilterMenu
        label="Price"
        value={priceLabel}
        active={max_price_cents !== undefined}
      >
        {prices.map((p) => (
          <OptionLink
            key={p.label}
            label={p.label}
            active={
              (p.value === undefined && max_price_cents === undefined) ||
              (p.value !== undefined && Number(p.value) === max_price_cents)
            }
            href={hrefWith(params, { max_price_cents: p.value })}
          />
        ))}
      </FilterMenu>

      {anyActive && (
        <Link
          href={hrefWith(params, {
            sort_by: undefined,
            min_rating: undefined,
            max_price_cents: undefined,
          }) as never}
          className="ml-auto text-[11px] uppercase tracking-widest text-cream-dim transition hover:text-accent"
        >
          Reset filters
        </Link>
      )}
    </div>
  );
}

function FilterMenu({
  label,
  value,
  active,
  children,
}: {
  label: string;
  value: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group relative">
      <summary
        className={`flex cursor-pointer list-none items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
          active
            ? 'border-accent/50 bg-accent/10 text-cream'
            : 'border-bg-elevated text-cream-muted hover:border-cream-muted hover:text-cream'
        }`}
      >
        <span className="text-[10px] uppercase tracking-widest text-cream-dim">
          {label}
        </span>
        <span>{value}</span>
        <svg
          className="transition group-open:rotate-180"
          width="10"
          height="10"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden
        >
          <path
            d="M2.5 4.5L6 8L9.5 4.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </summary>
      <div className="absolute left-0 top-[calc(100%+8px)] z-20 min-w-[200px] overflow-hidden rounded-2xl border border-bg-elevated bg-bg-surface p-1.5 shadow-2xl shadow-black/40">
        {children}
      </div>
    </details>
  );
}

function OptionLink({
  label,
  active,
  href,
}: {
  label: string;
  active: boolean;
  href: string;
}) {
  return (
    <Link
      href={href as never}
      className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm transition ${
        active
          ? 'bg-cream text-ink'
          : 'text-cream-muted hover:bg-bg-elevated hover:text-cream'
      }`}
    >
      <span>{label}</span>
      {active && (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
          <path
            d="M2 6.5L5 9.5L10 3"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </Link>
  );
}

function hrefWith(
  current: Record<string, string | undefined>,
  patch: Record<string, string | undefined>,
): string {
  const next = { ...current, ...patch };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) {
    if (v) qs.set(k, v);
  }
  const s = qs.toString();
  return s ? `/discover?${s}` : '/discover';
}

function isCategory(v?: string): v is VendorCategory {
  return (
    v === 'salon' ||
    v === 'spa' ||
    v === 'gym' ||
    v === 'fitness_studio' ||
    v === 'yoga' ||
    v === 'nail_bar' ||
    v === 'beauty_clinic' ||
    v === 'wellness_center' ||
    v === 'dermatology' ||
    v === 'cosmetology'
  );
}

function isSort(v?: string): v is SortBy {
  return (
    v === 'relevance' ||
    v === 'distance' ||
    v === 'rating' ||
    v === 'price_asc' ||
    v === 'price_desc'
  );
}

export const metadata = {
  title: 'Discover',
  description:
    'Browse approved salons, spas, gyms, dermatology, and aesthetic studios on Revibe.',
};
