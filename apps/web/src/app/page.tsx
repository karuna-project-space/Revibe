import Link from 'next/link';

import { DownloadCta } from '@/components/DownloadCta';
import { Nav } from '@/components/Nav';
import { VendorCard } from '@/components/VendorCard';
import { CATEGORY_LABELS, type VendorCategory, search } from '@/lib/api';
import { currentRegion } from '@/lib/region-server';

const FEATURED_CATEGORIES: VendorCategory[] = [
  'spa',
  'salon',
  'dermatology',
  'cosmetology',
  'yoga',
  'nail_bar',
  'gym',
  'wellness_center',
];

export default async function LandingPage() {
  const region = await currentRegion();
  const country = region.country;
  const [highlyRated, derm, cosmo] = await Promise.all([
    search({ country, sort_by: 'rating', limit: 4 }).catch(() => null),
    search({ country, category: 'dermatology', sort_by: 'rating', limit: 4 }).catch(
      () => null,
    ),
    search({ country, category: 'cosmetology', sort_by: 'rating', limit: 4 }).catch(
      () => null,
    ),
  ]);

  // If a region has no vendors at all, fall back to global so the page doesn't
  // look empty for early markets.
  const hasLocal = (highlyRated?.total ?? 0) > 0;
  const fallback = hasLocal
    ? null
    : await search({ sort_by: 'rating', limit: 4 }).catch(() => null);

  return (
    <>
      <Nav />

      {/* HERO */}
      <section className="relative overflow-hidden bg-bg pt-32 pb-24 lg:pt-40 lg:pb-32">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <span className="eyebrow">Wellness, slowly.</span>
            <h1 className="mt-6 font-display text-[64px] font-bold leading-[64px] tracking-tight text-cream lg:text-[88px] lg:leading-[88px]">
              Take an{' '}
              <span
                className="text-accent"
                style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
              >
                easy hour
              </span>{' '}
              for you.
            </h1>
            <p
              className="mt-7 max-w-xl text-xl leading-8 text-cream-muted"
              style={{ fontFamily: 'var(--font-fraunces)' }}
            >
              A premium marketplace for salons, spas, gyms, yoga, dermatology
              and aesthetic studios. Tell the concierge what you need — it&apos;ll
              book the rest.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Link href="/discover" className="pill-primary text-base">
                Browse the marketplace
              </Link>
              <Link href="#download" className="pill-outline text-base">
                Get the app
              </Link>
            </div>
          </div>

          {/* Concierge card preview */}
          <div className="relative">
            <div className="rounded-4xl bg-cream p-8">
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-widest text-accent-deep">
                  Concierge
                </span>
              </div>
              <p
                className="mt-5 font-display text-3xl font-bold leading-9 text-ink"
                style={{ fontFamily: 'var(--font-fraunces)' }}
              >
                Tell me what you need.
              </p>
              <p
                className="text-3xl leading-9 text-accent"
                style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
              >
                I&apos;ll book it for you.
              </p>
              <div className="mt-8 space-y-3">
                <Bubble role="user">
                  Anywhere quiet for a 6 pm massage tomorrow?
                </Bubble>
                <Bubble role="assistant">
                  Found three spas within 5 km of you, all rated 4.5★ or higher.
                </Bubble>
                <Bubble role="user">The closest one.</Bubble>
                <Bubble role="assistant">
                  Booked. Lotus Spa, 6 pm, $80.
                </Bubble>
              </div>
            </div>
            <div className="absolute -right-6 -top-6 hidden h-32 w-32 rounded-full bg-accent/20 blur-3xl lg:block" />
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="mx-auto mt-24 max-w-6xl px-8">
        <span className="eyebrow">Browse</span>
        <h2 className="mt-3 font-display text-4xl font-bold leading-[44px] tracking-tight text-cream lg:text-5xl">
          Every <span className="italic-accent">kind</span> of reset.
        </h2>

        <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-4">
          {FEATURED_CATEGORIES.map((c) => (
            <Link
              key={c}
              href={`/discover?category=${c}` as never}
              className="group flex h-32 flex-col justify-between rounded-3xl bg-bg-surface p-5 transition hover:bg-bg-elevated"
            >
              <span className="text-[10px] uppercase tracking-widest text-accent">
                {CATEGORY_LABELS[c]}
              </span>
              <span className="font-display text-xl leading-7 text-cream group-hover:text-cream-soft">
                {labelFor(c)}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* FEATURED COLLECTIONS */}
      {(hasLocal ? highlyRated : fallback) && (
        <Collection
          eyebrow={
            hasLocal ? `Top in ${region.name}` : 'Top globally on Revibe'
          }
          headline={
            <>
              Loved by{' '}
              <span className="italic-accent">guests</span>
            </>
          }
          items={(hasLocal ? highlyRated! : fallback!).items}
        />
      )}

      {!hasLocal && (
        <section className="mx-auto mt-12 max-w-6xl px-8">
          <p
            className="rounded-3xl border border-bg-elevated bg-bg-surface p-6 text-center text-sm text-cream-muted"
            style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
          >
            We&apos;re still gathering vendors in {region.flag} {region.name}.
            Showing top picks from other markets in the meantime.
          </p>
        </section>
      )}

      {derm && derm.items.length > 0 && (
        <Collection
          eyebrow="Skin attention"
          headline={
            <>
              Dermatology,{' '}
              <span className="italic-accent">considered</span>
            </>
          }
          items={derm.items}
        />
      )}

      {cosmo && cosmo.items.length > 0 && (
        <Collection
          eyebrow="Subtle changes"
          headline={
            <>
              Cosmetology{' '}
              <span className="italic-accent">studios</span>
            </>
          }
          items={cosmo.items}
        />
      )}

      {/* HOW IT WORKS */}
      <section className="mx-auto mt-32 max-w-6xl px-8">
        <span className="eyebrow">How it works</span>
        <h2 className="mt-3 font-display text-4xl font-bold leading-[44px] tracking-tight text-cream lg:text-5xl">
          Three steps to <span className="italic-accent">slower</span>.
        </h2>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          <Step
            n="01"
            title="Ask"
            body="Open the app and tell the concierge what you need — a deep tissue, a botox consultation, a quiet yoga class."
          />
          <Step
            n="02"
            title="Choose"
            body="Browse curated places near you, with real ratings and clear pricing. Or let the concierge pick."
          />
          <Step
            n="03"
            title="Arrive"
            body="Your booking is confirmed and added to your calendar. Show up. Exhale."
          />
        </div>
      </section>

      <DownloadCta />

      {/* Editorial closer */}
      <section className="mx-auto mt-32 max-w-3xl px-8 text-center">
        <p
          className="font-display text-3xl leading-[44px] text-cream lg:text-4xl"
          style={{ fontStyle: 'italic' }}
        >
          &ldquo;Wellness is a small thing repeated, not a big thing rushed.&rdquo;
        </p>
        <span className="mt-6 block text-xs uppercase tracking-widest text-cream-dim">
          The Revibe ethos
        </span>
      </section>
    </>
  );
}

function Bubble({
  role,
  children,
}: {
  role: 'user' | 'assistant';
  children: React.ReactNode;
}) {
  if (role === 'user') {
    return (
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-bg-surface px-4 py-2.5">
        <span className="text-sm text-cream">{children}</span>
      </div>
    );
  }
  return (
    <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-ink/10 bg-cream-soft px-4 py-2.5">
      <span className="text-sm text-ink">{children}</span>
    </div>
  );
}

function Collection({
  eyebrow,
  headline,
  items,
}: {
  eyebrow: string;
  headline: React.ReactNode;
  items: Awaited<ReturnType<typeof search>>['items'];
}) {
  return (
    <section className="mx-auto mt-24 max-w-6xl px-8">
      <span className="eyebrow">{eyebrow}</span>
      <h2 className="mt-3 font-display text-4xl font-bold leading-[44px] tracking-tight text-cream lg:text-5xl">
        {headline}
      </h2>

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((hit) => (
          <VendorCard key={hit.vendor_id} hit={hit} />
        ))}
      </div>
    </section>
  );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="rounded-3xl bg-bg-surface p-8">
      <span className="font-display text-5xl font-bold text-accent">{n}</span>
      <h3 className="mt-4 font-display text-2xl text-cream">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-cream-muted">{body}</p>
    </div>
  );
}

function labelFor(c: VendorCategory): string {
  const m: Record<VendorCategory, string> = {
    spa: 'Calm',
    salon: 'Polish',
    dermatology: 'Care',
    cosmetology: 'Refine',
    yoga: 'Breathe',
    nail_bar: 'Detail',
    gym: 'Move',
    wellness_center: 'Restore',
    fitness_studio: 'Sweat',
    beauty_clinic: 'Glow',
  };
  return m[c];
}
