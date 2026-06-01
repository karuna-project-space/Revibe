'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { logout, useAccessToken } from '@/lib/auth';
import { tokens } from '@/lib/auth-store';
import { COUNTRY_BY_CODE } from '@/lib/region';
import { useActiveRegion } from '@/lib/use-active-region';
import {
  SECTION_GROUPS,
  SectionTabs,
  groupForPath,
} from '@/components/SectionTabs';

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** Additional paths that should also light up this nav entry. */
  matchPrefixes?: string[];
}

const ACTIVITY_PREFIXES = SECTION_GROUPS.activity.tabs.map((t) => t.href);
const CATALOG_PREFIXES = SECTION_GROUPS.catalog.tabs.map((t) => t.href);
const STOREFRONT_PREFIXES = SECTION_GROUPS.storefront.tabs.map((t) => t.href);

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: <DashIcon /> },
  {
    href: '/bookings',
    label: 'Activity',
    icon: <CalIcon />,
    matchPrefixes: ACTIVITY_PREFIXES,
  },
  {
    href: '/services',
    label: 'Catalog',
    icon: <ListIcon />,
    matchPrefixes: CATALOG_PREFIXES,
  },
  {
    href: '/regions',
    label: 'Storefront',
    icon: <StorefrontIcon />,
    matchPrefixes: STOREFRONT_PREFIXES,
  },
  { href: '/support', label: 'Support', icon: <HelpIcon /> },
];

function isActive(pathname: string, item: NavItem): boolean {
  const all = [item.href, ...(item.matchPrefixes ?? [])];
  return all.some(
    (h) => pathname === h || pathname.startsWith(`${h}/`),
  );
}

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
      <aside className="hidden w-64 shrink-0 flex-col border-r border-bg-muted bg-bg-surface px-5 py-8 lg:flex">
        <Link href="/dashboard" className="px-3">
          <span className="eyebrow">Revibe</span>
          <p className="mt-1 h2-display text-xl">For Business</p>
        </Link>

        <nav className="mt-12 flex flex-1 flex-col gap-1">
          {NAV.map((item) => {
            const active = isActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href as never}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition ${
                  active
                    ? 'bg-accent/10 text-accent'
                    : 'text-cream-muted hover:bg-bg-elevated hover:text-cream'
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
          className="mt-6 flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm text-cream-muted transition hover:bg-bg-elevated hover:text-cream"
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
          <AutoSectionTabs />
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
      <span className="inline-flex items-center gap-2 rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted">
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
      <div className="absolute right-0 top-[calc(100%+8px)] z-20 min-w-[220px] overflow-hidden rounded-2xl border border-bg-muted bg-bg-surface p-1.5 shadow-lg shadow-slate-300/50">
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
                  : 'text-cream-muted hover:bg-bg-elevated hover:text-cream'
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
    <div className="flex items-center gap-1 overflow-x-auto border-b border-bg-muted bg-bg-surface px-4 py-3 lg:hidden">
      {NAV.map((item) => {
        const active = isActive(pathname, item);
        return (
          <Link
            key={item.href}
            href={item.href as never}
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

function AutoSectionTabs() {
  const pathname = usePathname();
  const match = groupForPath(pathname);
  if (!match) return null;
  return <SectionTabs group={match.key as keyof typeof SECTION_GROUPS} />;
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

function StorefrontIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M2 5l1.5-2.5h9L14 5v1.5a1.5 1.5 0 0 1-3 0 1.5 1.5 0 0 1-3 0 1.5 1.5 0 0 1-3 0 1.5 1.5 0 0 1-3 0V5Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M3 7.5V13h10V7.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M6.5 13V9.5h3V13" stroke="currentColor" strokeWidth="1.3" />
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

