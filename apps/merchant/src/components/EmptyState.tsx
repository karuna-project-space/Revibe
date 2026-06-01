import type * as React from 'react';

/**
 * A polished empty-state card: small glowing icon badge + headline + body.
 * Replaces the generic "border-dashed border-bg-muted" placeholder used
 * across catalog/list pages so empty states feel like a moment rather than
 * a missing feature.
 *
 * Pass any icon element (Heroicons / inline SVG) as `icon`.
 */
export function EmptyState({
  icon,
  title,
  description,
  cta,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  description: React.ReactNode;
  cta?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-bg-muted bg-bg-surface/60 px-8 py-12 text-center">
      <div className="relative h-20 w-20">
        {/* Soft glow */}
        <span className="absolute inset-0 rounded-full bg-accent/30 blur-2xl" />
        {/* Bright disc — same gradient as HeroGlow but smaller, no rings. */}
        <span
          className="absolute inset-0 rounded-full"
          style={{
            backgroundImage:
              'radial-gradient(circle at 30% 30%, #60a5fa 0%, #3b82f6 45%, #1d4ed8 100%)',
            boxShadow:
              '0 10px 30px -6px rgba(59, 130, 246, 0.5), inset 0 -8px 18px rgba(13, 27, 50, 0.35)',
          }}
        />
        <div className="absolute inset-0 flex items-center justify-center text-white">
          {icon}
        </div>
      </div>
      <h3 className="mt-6 h2-display text-2xl">{title}</h3>
      <p
        style={{ fontFamily: 'var(--font-inter)' }}
        className="mt-3 max-w-md text-sm leading-6 text-cream-muted"
      >
        {description}
      </p>
      {cta && <div className="mt-6">{cta}</div>}
    </div>
  );
}
