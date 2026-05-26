import { Nav } from '@/components/Nav';

export const metadata = {
  title: 'Terms',
  description: 'The terms of using Revibe.',
};

export default function TermsPage() {
  return (
    <>
      <Nav />

      <main className="mx-auto max-w-3xl px-8 pt-32 pb-24 lg:pt-40">
        <span className="eyebrow">Last updated 2026-05-23</span>
        <h1 className="mt-4 font-display text-5xl font-bold leading-[56px] tracking-tight text-cream">
          Terms
        </h1>

        <div
          className="mt-10 space-y-6 text-base leading-7 text-cream-muted"
          style={{ fontFamily: 'var(--font-fraunces)' }}
        >
          <p>
            Revibe is a marketplace. We connect you with independent vendors;
            the services themselves are delivered by those vendors. Each vendor
            sets their own pricing, policies and cancellation windows, which are
            shown to you before you book.
          </p>
          <p>
            Bookings made via the Concierge are confirmed only after you
            explicitly approve them. Promotions, gift cards and prices are
            offered by the vendor and apply per their stated rules.
          </p>
          <p>
            Vendors flagged as <span className="text-cream">dermatology</span>{' '}
            or <span className="text-cream">cosmetology</span> provide clinical
            or aesthetic services. Revibe does not provide medical advice. For
            services that require a consultation, the consultation must be
            booked first.
          </p>
          <p
            className="rounded-2xl border border-bg-elevated bg-bg-surface p-5 text-cream-dim"
            style={{ fontStyle: 'italic' }}
          >
            This page is a summary. The full terms of service will be available
            here before launch.
          </p>
        </div>
      </main>
    </>
  );
}
