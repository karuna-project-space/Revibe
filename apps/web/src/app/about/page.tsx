import { Nav } from '@/components/Nav';

export const metadata = {
  title: 'About',
  description:
    'Revibe is a premium wellness and lifestyle marketplace — built around an AI concierge that makes booking effortless.',
};

export default function AboutPage() {
  return (
    <>
      <Nav />

      <main className="mx-auto max-w-3xl px-8 pt-32 pb-24 lg:pt-40">
        <span className="eyebrow">About Revibe</span>
        <h1 className="mt-4 font-display text-5xl font-bold leading-[56px] tracking-tight text-cream lg:text-[64px] lg:leading-[64px]">
          Wellness, <span className="italic-accent">slowly</span>.
        </h1>

        <div
          className="mt-10 space-y-6 text-lg leading-8 text-cream"
          style={{ fontFamily: 'var(--font-fraunces)' }}
        >
          <p>
            Revibe is a wellness marketplace for the kind of customer who treats
            care as a habit, not a treat. Salons, spas, gyms, yoga studios, nail
            bars, beauty clinics, dermatology and aesthetic studios — under one
            roof, on your terms.
          </p>
          <p>
            We built it around a different question: what if booking felt like
            asking a friend with great taste? That&apos;s the Concierge — a real
            AI assistant that finds you the right place, the right time, and
            quietly handles the rest.
          </p>
          <p
            style={{ fontStyle: 'italic' }}
            className="text-accent text-2xl leading-9"
          >
            We&apos;d rather you spend that hour resting than searching.
          </p>
        </div>

        <div className="mt-20">
          <span className="eyebrow">What we believe</span>
          <div className="mt-6 space-y-5">
            <Belief
              title="Quality over volume."
              body="Every business on Revibe is reviewed by our team before it appears."
            />
            <Belief
              title="Premium, not pretentious."
              body="The good stuff at fair prices, clearly labelled. No hidden fees, no aggressive upsells."
            />
            <Belief
              title="Effort, removed."
              body="Browse, filter, and book in fewer taps than a takeout order."
            />
          </div>
        </div>
      </main>
    </>
  );
}

function Belief({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl bg-bg-surface p-6">
      <h3 className="font-display text-2xl text-cream">{title}</h3>
      <p className="mt-2 text-base text-cream-muted">{body}</p>
    </div>
  );
}
