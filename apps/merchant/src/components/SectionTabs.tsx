'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface SectionGroup {
  label: string;
  tabs: { href: string; label: string }[];
}

export const SECTION_GROUPS = {
  activity: {
    label: 'Activity',
    tabs: [
      { href: '/bookings', label: 'Bookings' },
      { href: '/reviews', label: 'Reviews' },
      { href: '/members', label: 'Members' },
    ],
  },
  catalog: {
    label: 'Catalog',
    tabs: [
      { href: '/services', label: 'Services' },
      { href: '/plans', label: 'Plans' },
      { href: '/classes', label: 'Classes' },
      { href: '/treatments', label: 'Treatments' },
      { href: '/wellness-programs', label: 'Programs' },
      { href: '/promotions', label: 'Promotions' },
      { href: '/gift-cards', label: 'Gift cards' },
    ],
  },
  storefront: {
    label: 'Storefront',
    tabs: [
      { href: '/regions', label: 'Regions' },
      { href: '/hours', label: 'Hours' },
      { href: '/staff', label: 'Staff' },
      { href: '/amenities', label: 'Amenities' },
    ],
  },
} satisfies Record<string, SectionGroup>;

export function groupForPath(path: string): { key: string; group: SectionGroup } | null {
  for (const [key, group] of Object.entries(SECTION_GROUPS)) {
    if (group.tabs.some((t) => path === t.href || path.startsWith(`${t.href}/`))) {
      return { key, group };
    }
  }
  return null;
}

export function SectionTabs({ group }: { group: keyof typeof SECTION_GROUPS }) {
  const pathname = usePathname();
  const g = SECTION_GROUPS[group];
  if (!g) return null;

  return (
    <nav className="mb-8 -mt-2 flex flex-wrap items-center gap-1 border-b border-bg-muted/70">
      {g.tabs.map((t) => {
        const active =
          pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href as never}
            className={`relative -mb-px rounded-t-lg px-4 py-2.5 text-sm transition ${
              active
                ? 'text-cream'
                : 'text-cream-muted hover:text-cream'
            }`}
          >
            {t.label}
            {active && (
              <span className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-accent" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
