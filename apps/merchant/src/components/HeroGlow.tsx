import type * as React from 'react';

/**
 * Reference "Smart Health Companion" hero motif:
 * - Three faint concentric rings centred on a glowing disc
 * - A bright accent-coloured disc with a soft glow underneath
 * - An icon/illustration sits at the centre
 *
 * Use on login/onboarding heroes to give the screen visual depth.
 */
export function HeroGlow({
  children,
  size = 220,
}: {
  children: React.ReactNode;
  size?: number;
}) {
  return (
    <div
      className="relative mx-auto"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {/* Concentric ring outlines — they radiate out beyond the disc. */}
      {[1.55, 2.15, 2.8].map((scale, i) => (
        <span
          key={i}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/[0.08]"
          style={{ width: size * scale, height: size * scale }}
        />
      ))}
      {/* Soft outer glow. */}
      <span
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/25 blur-3xl"
        style={{ width: size * 0.9, height: size * 0.9 }}
      />
      {/* Bright disc — blue → mint, matching the CTA gradient. */}
      <span
        className="absolute inset-0 rounded-full"
        style={{
          backgroundImage:
            'radial-gradient(circle at 30% 30%, #60a5fa 0%, #3b82f6 45%, #1d4ed8 100%)',
          boxShadow:
            '0 30px 80px -10px rgba(59, 130, 246, 0.55), inset 0 -20px 40px rgba(13, 27, 50, 0.35)',
        }}
      />
      {/* Slot for an icon or illustration. */}
      <div className="absolute inset-0 flex items-center justify-center text-white">
        {children}
      </div>
    </div>
  );
}
