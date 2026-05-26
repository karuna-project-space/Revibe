'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { logout, useAccessToken } from '@/lib/auth';
import { tokens } from '@/lib/auth-store';
import { COUNTRY_BY_CODE } from '@/lib/region';
import { useActiveRegion } from '@/lib/use-active-region';

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: <DashIcon /> },
  { href: '/bookings', label: 'Bookings', icon: <CalIcon /> },
  { href: '/reviews', label: 'Reviews', icon: <StarIcon /> },
  { href: '/services', label: 'Catalog', icon: <ListIcon /> },
  { href: '/hours', label: 'Hours', icon: <ClockIcon /> },
  { href: '/regions', label: 'Regions', icon: <GlobeIcon /> },
  { href: '/promotions', label: 'Promotions', icon: <TagIcon /> },
  { href: '/gift-cards', label: 'Gift cards', icon: <GiftIcon /> },
  { href: '/support', label: 'Support', icon: <HelpIcon /> },
];

export function Shell({
  children,
  title,
  eyebrow,
}: {
  children: React.ReactNode;
  title: React.ReactNode;
  eyebrow?: string;
}) {
  const router = useRouter();
  const token = useAccessToken();
  const pathname = usePathname();
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    // Mark hydration done one tick after mount so the auth gate doesn't
    // fire on the initial server-snapshot `null` before localStorage is read.
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    // Read directly from localStorage as a tiebreaker — `token` may still
    // reflect the server snapshot on the very first effect run.
    if (token === null && tokens.access() === null) {
      router.replace('/auth/login');
    }
  }, [hydrated, token, router]);

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-neutral-800 bg-bg-surface px-5 py-8 lg:flex">
        <Link href="/dashboard" className="px-3">
          <span className="eyebrow">Revibe</span>
          <p className="mt-1 h2-display text-xl">For Business</p>
        </Link>

        <nav className="mt-12 flex flex-1 flex-col gap-1">
          {NAV.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition ${
                  active
                    ? 'bg-accent/10 text-accent'
                    : 'text-cream-muted hover:bg-neutral-900 hover:text-cream'
                }`}
              >
                <span
                  className={
                    active ? 'text-accent' : 'text-cream-dim'
                  }
                >
                  {item.icon}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          onClick={async () => {
            await logout();
            window.location.href = '/auth/login';
          }}
          className="mt-6 flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm text-cream-muted transition hover:bg-neutral-900 hover:text-cream"
        >
          <SignOutIcon />
          Sign out
        </button>
      </aside>

      <div className="flex flex-1 flex-col">
        <MobileNav />
        <main className="flex-1 px-6 py-12 lg:px-12 lg:py-16">
          <header className="mb-10 flex flex-wrap items-start justify-between gap-4">
            <div>
              {eyebrow && <span className="eyebrow">{eyebrow}</span>}
              <h1 className="mt-3 h1-display text-[40px] leading-[44px] lg:text-[44px] lg:leading-[48px]">
                {title}
              </h1>
            </div>
            <RegionPicker />
          </header>
          {children}
        </main>
      </div>
    </div>
  );
}

function RegionPicker() {
  const { regions, active, setActive } = useActiveRegion();
  if (!regions || regions.length === 0) return null;

  // Single-region merchants just see a static chip — no need to switch.
  if (regions.length === 1) {
    const c = COUNTRY_BY_CODE[active!.country];
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-neutral-800 px-3 py-1.5 text-xs text-cream-muted">
        <span>{c?.flag ?? '🏳️'}</span>
        <span>{c?.name ?? active!.country}</span>
        <span className="text-cream-dim">· {active!.currency}</span>
      </span>
    );
  }

  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-cream transition hover:border-accent">
        <span className="text-[10px] uppercase tracking-widest text-cream-dim">
          Region
        </span>
        <span>{COUNTRY_BY_CODE[active!.country]?.flag ?? '🏳️'}</span>
        <span>{COUNTRY_BY_CODE[active!.country]?.name ?? active!.country}</span>
        <span className="text-accent">· {active!.currency}</span>
        <svg
          className="ml-1 transition group-open:rotate-180"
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
      <div className="absolute right-0 top-[calc(100%+8px)] z-20 min-w-[220px] overflow-hidden rounded-2xl border border-neutral-800 bg-bg-surface p-1.5 shadow-2xl shadow-black/40">
        {regions.map((r) => {
          const c = COUNTRY_BY_CODE[r.country];
          const isActive = r.country === active?.country;
          return (
            <button
              key={r.id}
              onClick={() => {
                setActive(r.country);
                // Close the details by toggling its open attribute.
                (
                  document.activeElement?.closest('details') as HTMLDetailsElement | null
                )?.removeAttribute('open');
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                isActive
                  ? 'bg-cream text-ink'
                  : 'text-cream-muted hover:bg-neutral-900 hover:text-cream'
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{c?.flag ?? '🏳️'}</span>
                <span>{c?.name ?? r.country}</span>
              </span>
              <span className={isActive ? 'text-accent-deep' : 'text-cream-dim'}>
                {r.currency}
              </span>
            </button>
          );
        })}
      </div>
    </details>
  );
}

function MobileNav() {
  const pathname = usePathname();
  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-neutral-800 bg-bg-surface px-4 py-3 lg:hidden">
      {NAV.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs transition ${
              active ? 'bg-accent text-bg' : 'text-cream-muted hover:text-cream'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

function DashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2" y="2" width="5" height="5" stroke="currentColor" strokeWidth="1.5" rx="1" />
      <rect x="9" y="2" width="5" height="5" stroke="currentColor" strokeWidth="1.5" rx="1" />
      <rect x="2" y="9" width="5" height="5" stroke="currentColor" strokeWidth="1.5" rx="1" />
      <rect x="9" y="9" width="5" height="5" stroke="currentColor" strokeWidth="1.5" rx="1" />
    </svg>
  );
}

function CalIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2" y="3" width="12" height="11" stroke="currentColor" strokeWidth="1.5" rx="1.5" />
      <path d="M2 6h12" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 1.5v3M11 1.5v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M5 4h9M5 8h9M5 12h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="2.5" cy="4" r="0.75" fill="currentColor" />
      <circle cx="2.5" cy="8" r="0.75" fill="currentColor" />
      <circle cx="2.5" cy="12" r="0.75" fill="currentColor" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5V8l2.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function TagIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2 8.5V3a1 1 0 0 1 1-1h5.5L14 7.5 7.5 14 2 8.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="5.5" cy="5.5" r="0.75" fill="currentColor" />
    </svg>
  );
}

function GiftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2" y="6" width="12" height="8" stroke="currentColor" strokeWidth="1.5" rx="1" />
      <path d="M2 9h12M8 6v8" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M5.5 6c-1.5 0-2-1-2-1.5C3.5 4 4 3.5 4.5 3.5c1 0 1.5 1 2 2.5 0 0 0 0-1 0Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M10.5 6c1.5 0 2-1 2-1.5C12.5 4 12 3.5 11.5 3.5c-1 0-1.5 1-2 2.5 0 0 0 0 1 0Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GlobeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M2.5 8h11M8 2.5c2 2 2 9 0 11M8 2.5c-2 2-2 9 0 11"
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M8 1.5l1.9 3.86 4.27.62-3.09 3.01.73 4.25L8 11.24 4.19 13.24l.73-4.25L1.83 5.98l4.27-.62L8 1.5Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HelpIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M6.5 6.5c0-1 .75-1.5 1.5-1.5s1.5.5 1.5 1.5c0 1.25-1.5 1.25-1.5 2.25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="8" cy="11.5" r="0.75" fill="currentColor" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M10 3.5h2A1.5 1.5 0 0 1 13.5 5v6a1.5 1.5 0 0 1-1.5 1.5h-2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M9.5 5.5 6 8l3.5 2.5M6 8h-4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

