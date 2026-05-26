import Link from 'next/link';

export function DownloadCta() {
  return (
    <section id="download" className="mt-32 px-8">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-5xl bg-cream">
        <div className="grid grid-cols-1 gap-10 p-12 lg:grid-cols-2 lg:p-20">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-accent-deep">
              The app
            </span>
            <h2 className="mt-3 font-display text-[56px] font-bold leading-[60px] text-ink">
              Carry your{' '}
              <span style={{ fontStyle: 'italic' }} className="text-accent">
                concierge
              </span>{' '}
              with you.
            </h2>
            <p
              className="mt-5 max-w-md text-lg leading-7 text-ink-muted"
              style={{ fontFamily: 'var(--font-fraunces)' }}
            >
              Search, book, and message your concierge from anywhere. The full
              Revibe experience lives in the app.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link
                href="#"
                className="inline-flex items-center gap-3 rounded-full bg-ink px-6 py-4 text-cream"
              >
                <AppleIcon />
                <span className="leading-tight">
                  <span className="block text-[10px] uppercase tracking-widest text-cream-dim">
                    Download on the
                  </span>
                  <span className="block text-base">App Store</span>
                </span>
              </Link>
              <Link
                href="#"
                className="inline-flex items-center gap-3 rounded-full border border-ink/20 px-6 py-4 text-ink"
              >
                <PlayIcon />
                <span className="leading-tight">
                  <span className="block text-[10px] uppercase tracking-widest text-ink-muted">
                    Get it on
                  </span>
                  <span className="block text-base">Google Play</span>
                </span>
              </Link>
            </div>
          </div>

          <div className="relative hidden lg:block">
            <div className="ml-auto h-[480px] w-[260px] rotate-3 overflow-hidden rounded-[40px] border-8 border-ink bg-bg p-6">
              <span className="text-[10px] uppercase tracking-widest text-accent">
                Concierge
              </span>
              <p className="mt-3 font-display text-2xl leading-7 text-cream">
                Tell me what you need.
              </p>
              <p
                className="text-2xl leading-7 text-accent"
                style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
              >
                I&apos;ll book it for you.
              </p>
              <div className="mt-6 space-y-3">
                <ChatBubble inverted>
                  Anywhere quiet for a 6 pm massage tomorrow?
                </ChatBubble>
                <ChatBubble>Found three spas within 5 km of you…</ChatBubble>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ChatBubble({
  children,
  inverted,
}: {
  children: React.ReactNode;
  inverted?: boolean;
}) {
  return (
    <div
      className={
        inverted
          ? 'ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-cream px-3 py-2 text-[12px] text-ink'
          : 'max-w-[85%] rounded-2xl rounded-bl-md bg-bg-surface px-3 py-2 text-[12px] text-cream'
      }
    >
      {children}
    </div>
  );
}

function AppleIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.365 1.43c0 1.14-.49 2.27-1.27 3.06-.86.86-2.23 1.5-3.34 1.4-.13-1.09.4-2.22 1.17-2.97.86-.86 2.32-1.5 3.44-1.49zm4.05 17.18c-.55 1.28-.82 1.85-1.54 2.99-1 1.6-2.42 3.59-4.18 3.6-1.55.01-1.95-1.02-4.06-1-2.1.01-2.54 1.02-4.1 1.01-1.76-.01-3.1-1.79-4.1-3.39C0 17.91-.27 12.43 1.65 9.49c1.36-2.08 3.51-3.3 5.54-3.3 2.07 0 3.37 1.13 5.08 1.13 1.65 0 2.66-1.13 5.05-1.13 1.81 0 3.72.98 5.08 2.68-4.46 2.45-3.73 8.84-1.97 9.74z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M3 20.5V3.5c0-.6.4-1 .9-1.2L13 12 3.9 21.7c-.5-.2-.9-.6-.9-1.2zm10.5-8.5L5.6 3.2 16 9.2 13.5 12zm5.4 3.3l-3.4-2 2.5-2.8 3.4 2c.5.3.5 1 0 1.3l-2.5.5zM5.6 20.8L13.5 12l2.5 2.8L5.6 20.8z" />
    </svg>
  );
}
