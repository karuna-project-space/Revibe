'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { logout, useAccessToken } from '@/lib/auth';

const NAV = [
  { href: '/overview', label: 'Overview' },
  { href: '/vendors', label: 'Vendors' },
  { href: '/cancellation-fees', label: 'Cancellation fees' },
  { href: '/settings', label: 'Settings' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useAccessToken();

  useEffect(() => {
    if (token === null) router.replace('/auth/login');
  }, [token, router]);

  return (
    <div className="min-h-screen">
      <header className="border-b border-bg-elevated bg-bg/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-8 py-5">
          <Link
            href="/vendors"
            style={{ fontFamily: 'var(--font-fraunces)' }}
            className="text-xl font-bold tracking-tight text-cream"
          >
            Revibe <span className="italic-accent">Admin</span>
          </Link>
          <nav className="flex items-center gap-7">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={
                  pathname.startsWith(n.href)
                    ? 'text-sm text-accent'
                    : 'text-sm text-cream-muted hover:text-cream'
                }
              >
                {n.label}
              </Link>
            ))}
            <button
              onClick={async () => {
                await logout();
                window.location.href = '/auth/login';
              }}
              className="text-sm text-cream-muted hover:text-cream"
            >
              Sign out
            </button>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-8 py-12">{children}</div>
    </div>
  );
}
