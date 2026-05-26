import Image from 'next/image';
import Link from 'next/link';

import { CATEGORY_LABELS, type SearchHit, formatPrice } from '@/lib/api';

export function VendorCard({ hit }: { hit: SearchHit }) {
  return (
    <Link
      href={`/vendor/${hit.vendor_id}` as never}
      className="group block overflow-hidden rounded-4xl bg-bg-surface transition hover:bg-bg-elevated"
    >
      <div className="relative h-52 overflow-hidden bg-bg-elevated">
        {hit.cover_image_url ? (
          <Image
            src={hit.cover_image_url}
            alt={hit.name}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
            className="object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-bg/60 via-transparent to-transparent" />
        {hit.distance_km !== null && (
          <span className="absolute right-5 top-5 rounded-full bg-bg/70 px-3 py-1.5 text-[11px] text-cream backdrop-blur">
            {hit.distance_km.toFixed(1)} km
          </span>
        )}
      </div>
      <div className="p-6">
        <span className="text-[10px] uppercase tracking-widest text-accent">
          {CATEGORY_LABELS[hit.category]}
        </span>
        <h3 className="mt-2 font-display text-2xl leading-7 text-cream group-hover:text-cream-soft">
          {hit.name}
        </h3>

        <div className="mt-3 flex items-center gap-3">
          {hit.rating_count > 0 && hit.rating_avg !== null ? (
            <span className="flex items-center gap-1 text-sm text-cream">
              <Star /> {hit.rating_avg.toFixed(1)}
              <span className="text-xs text-cream-dim">({hit.rating_count})</span>
            </span>
          ) : (
            <span
              className="text-xs text-cream-dim"
              style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
            >
              New on Revibe
            </span>
          )}
          {hit.min_price_cents !== null && (
            <span className="text-xs text-cream-dim">
              · from {formatPrice(hit.min_price_cents)}
            </span>
          )}
        </div>

        {hit.description && (
          <p className="mt-3 line-clamp-2 text-sm leading-5 text-cream-muted">
            {hit.description}
          </p>
        )}
      </div>
    </Link>
  );
}

function Star() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="#c8a35a"
      stroke="none"
      aria-hidden
    >
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}
