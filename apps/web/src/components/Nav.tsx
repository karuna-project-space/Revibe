import Link from 'next/link';

import { RegionPicker } from '@/components/RegionPicker';
import { currentRegion } from '@/lib/region-server';

export async function Nav() {
  const region = await currentRegion();

  return (
    <header className="absolute inset-x-0 top-0 z-50">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-8 py-7">
        <Link href="/" className="font-display text-2xl font-bold tracking-tight text-cream">
          Revibe
        </Link>
        <nav className="hidden items-center gap-9 md:flex">
          <Link href="/discover" className="text-sm text-cream hover:text-accent">
            Discover
          </Link>
          <Link href="/about" className="text-sm text-cream hover:text-accent">
            About
          </Link>
          <Link
            href="/for-business"
            className="text-sm text-cream hover:text-accent"
          >
            For business
          </Link>
        </nav>
        <div className="flex items-center gap-3">
          <RegionPicker current={region} />
          <Link href="#download" className="pill-primary hidden text-sm sm:inline-flex">
            Get the app
          </Link>
        </div>
      </div>
    </header>
  );
}
