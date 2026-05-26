import Link from 'next/link';

import { Nav } from '@/components/Nav';

const MERCHANT_URL =
  process.env.NEXT_PUBLIC_MERCHANT_URL ?? 'http://localhost:3002';

export const metadata = {
  title: 'For business',
  description:
    'List your salon, spa, gym, yoga studio, dermatology or aesthetic practice on Revibe. Bookings, promotions, gift cards — one portal.',
};

export default function ForBusinessPage() {
  return (
    <>
      <Nav />

      <main className="mx-auto max-w-6xl px-8 pt-32 pb-24 lg:pt-40">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <span className="eyebrow">Revibe for Business</span>
            <h1 className="mt-4 font-display text-5xl font-bold leading-[56px] tracking-tight text-cream lg:text-[72px] lg:leading-[72px]">
              Run your{' '}
              <span className="italic-accent">space</span> from one screen.
            </h1>
            <p
              className="mt-7 max-w-md text-xl leading-8 text-cream-muted"
              style={{ fontFamily: 'var(--font-fraunces)' }}
            >
              Bookings, services, promotions and gift cards — managed in a single
              merchant portal. Get found by customers who already use Revibe.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link
                href={MERCHANT_URL as never}
                target="_blank"
                rel="noopener noreferrer"
                className="pill-primary text-base"
              >
                Open the portal
              </Link>
              <Link href="#features" className="pill-outline text-base">
                See what&apos;s inside
              </Link>
            </div>
          </div>

          <div className="rounded-4xl bg-cream p-8">
            <span className="text-[11px] uppercase tracking-widest text-accent-deep">
              The pitch
            </span>
            <p
              className="mt-4 font-display text-3xl font-bold leading-9 text-ink"
              style={{ fontFamily: 'var(--font-fraunces)' }}
            >
              Less admin.
            </p>
            <p
              className="text-3xl leading-9 text-accent"
              style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
            >
              More guests.
            </p>
            <ul className="mt-8 space-y-3 text-base text-ink">
              <Bullet text="Get discovered by customers searching for what you offer" />
              <Bullet text="Take bookings 24/7 via the Revibe Concierge" />
              <Bullet text="Publish promotions and watch redemptions" />
              <Bullet text="Sell gift cards with one switch" />
              <Bullet text="See ratings climb with verified-booking reviews" />
            </ul>
          </div>
        </div>

        {/* Features */}
        <section id="features" className="mt-32">
          <span className="eyebrow">What&apos;s inside</span>
          <h2 className="mt-3 font-display text-4xl font-bold leading-[44px] tracking-tight text-cream lg:text-5xl">
            Everything to run the <span className="italic-accent">place</span>.
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            <Feature
              title="Bookings"
              body="Real-time slot availability, automatic conflict checks, all in one calendar."
            />
            <Feature
              title="Services"
              body="A menu customers actually browse. Flag clinical procedures that require a consult."
            />
            <Feature
              title="Promotions"
              body="Auto-applied or code-gated. Per-customer and global caps. Track redemptions live."
            />
            <Feature
              title="Gift cards"
              body="Pick denominations or allow custom amounts. Set the validity. Watch them get bought."
            />
            <Feature
              title="Reviews"
              body="Only verified, post-visit. Your rating reflects actual experience."
            />
            <Feature
              title="Concierge surface"
              body="The Revibe AI recommends and books your services — when they match what a customer asked for."
            />
          </div>
        </section>

        {/* CTA */}
        <section className="mt-24 rounded-5xl bg-bg-surface p-12 text-center lg:p-16">
          <span className="eyebrow">Ready</span>
          <h2 className="mt-4 font-display text-4xl font-bold leading-[44px] text-cream lg:text-5xl lg:leading-[56px]">
            Open the merchant <span className="italic-accent">portal</span>.
          </h2>
          <p className="mt-4 max-w-md mx-auto text-base text-cream-muted">
            Sign in with your phone. Approval typically takes 1–2 business days.
          </p>
          <Link
            href={MERCHANT_URL as never}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 inline-flex pill-primary text-base"
          >
            Get started
          </Link>
        </section>
      </main>
    </>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-2">
      <span className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
      <span>{text}</span>
    </li>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl bg-bg-surface p-7">
      <h3 className="font-display text-2xl text-cream">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-cream-muted">{body}</p>
    </div>
  );
}
