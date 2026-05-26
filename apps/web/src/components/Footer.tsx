import Link from 'next/link';

export function Footer() {
  return (
    <footer className="mt-24 border-t border-bg-elevated">
      <div className="mx-auto max-w-6xl px-8 py-16">
        <div className="grid grid-cols-2 gap-10 md:grid-cols-4">
          <div>
            <span className="font-display text-2xl font-bold tracking-tight text-cream">
              Revibe
            </span>
            <p
              className="mt-3 max-w-xs text-sm text-cream-muted"
              style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
            >
              Wellness, slowly.
            </p>
          </div>

          <FooterColumn
            title="Discover"
            links={[
              { href: '/discover', label: 'Browse vendors' },
              { href: '/discover?category=spa', label: 'Spa' },
              { href: '/discover?category=salon', label: 'Salon' },
              { href: '/discover?category=dermatology', label: 'Dermatology' },
              { href: '/discover?category=cosmetology', label: 'Cosmetology' },
            ]}
          />

          <FooterColumn
            title="Revibe"
            links={[
              { href: '/about', label: 'About' },
              { href: '/for-business', label: 'For business' },
              { href: '#download', label: 'Get the app' },
            ]}
          />

          <FooterColumn
            title="Legal"
            links={[
              { href: '/privacy', label: 'Privacy' },
              { href: '/terms', label: 'Terms' },
            ]}
          />
        </div>

        <div className="mt-16 flex items-center justify-between border-t border-bg-elevated pt-8 text-xs text-cream-dim">
          <span>© {new Date().getFullYear()} Revibe.</span>
          <span style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}>
            Made with care.
          </span>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: { href: string; label: string }[];
}) {
  return (
    <div>
      <h3 className="eyebrow">{title}</h3>
      <ul className="mt-4 space-y-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href as never}
              className="text-sm text-cream-muted hover:text-cream"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
