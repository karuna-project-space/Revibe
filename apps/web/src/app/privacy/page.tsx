import { Nav } from '@/components/Nav';

export const metadata = {
  title: 'Privacy',
  description: 'How Revibe handles your data.',
};

export default function PrivacyPage() {
  return (
    <>
      <Nav />

      <main className="mx-auto max-w-3xl px-8 pt-32 pb-24 lg:pt-40">
        <span className="eyebrow">Last updated 2026-05-23</span>
        <h1 className="mt-4 font-display text-5xl font-bold leading-[56px] tracking-tight text-cream">
          Privacy
        </h1>

        <div
          className="mt-10 space-y-6 text-base leading-7 text-cream-muted"
          style={{ fontFamily: 'var(--font-fraunces)' }}
        >
          <p>
            We collect what we need to run the marketplace — your phone number,
            location (only when you grant permission), the bookings you make,
            and the conversations you have with the Concierge. We don&apos;t
            sell your data.
          </p>
          <p>
            Vendor partners receive only what they need to fulfil your booking:
            your first name, the service and time. They do not see your phone
            number or address unless you choose to share it.
          </p>
          <p>
            You can request deletion of your account at any time from the app or
            by emailing{' '}
            <span className="text-cream">privacy@revibe.app</span>.
          </p>
          <p
            className="rounded-2xl border border-bg-elevated bg-bg-surface p-5 text-cream-dim"
            style={{ fontStyle: 'italic' }}
          >
            This page is a summary. The full privacy policy will be available
            here before launch.
          </p>
        </div>
      </main>
    </>
  );
}
