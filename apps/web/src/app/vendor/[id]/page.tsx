import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Nav } from '@/components/Nav';
import {
  ApiError,
  BILLING_LABEL,
  CATEGORY_LABELS,
  formatDiscount,
  formatPrice,
  getAmenityCatalog,
  getPublicVendor,
  getVendorGiftCardOffering,
  listVendorAmenities,
  listVendorPlans,
  listVendorPromotions,
  listVendorReviews,
  listVendorServices,
  listVendorStaff,
} from '@/lib/api';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function VendorPage({ params }: PageProps) {
  const { id } = await params;

  const vendor = await getPublicVendor(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
  if (!vendor) notFound();

  const [services, reviews, promotions, giftCard, plans, staff, amenities, amenityCatalog] =
    await Promise.all([
      listVendorServices(id).catch(() => []),
      listVendorReviews(id, { limit: 12 }).catch(() => []),
      listVendorPromotions(id).catch(() => []),
      getVendorGiftCardOffering(id).catch(() => null),
      listVendorPlans(id).catch(() => []),
      listVendorStaff(id).catch(() => []),
      listVendorAmenities(id).catch(() => []),
      getAmenityCatalog().catch(() => []),
    ]);

  const amenityLabel = (key: string, custom: string | null) => {
    const def = amenityCatalog.find((a) => a.key === key);
    return def?.label ?? custom ?? key;
  };

  const primary = vendor.primary_location;

  return (
    <>
      <Nav />

      {/* Hero */}
      <section className="relative overflow-hidden bg-bg-elevated">
        {vendor.cover_image_url && (
          <>
            <Image
              src={vendor.cover_image_url}
              alt={vendor.name}
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/70 to-bg/30" />
          </>
        )}
        <div className="relative mx-auto flex min-h-[520px] max-w-6xl flex-col justify-end px-8 pb-12 pt-32 lg:pt-40">
          <Link
            href="/discover"
            className="self-start text-sm text-cream-muted hover:text-cream"
          >
            ← Discover
          </Link>
          <span className="mt-8 text-[10px] uppercase tracking-widest text-accent">
            {CATEGORY_LABELS[vendor.category]}
          </span>
          <h1 className="mt-3 font-display text-[64px] font-bold leading-[64px] tracking-tight text-cream lg:text-[88px] lg:leading-[88px]">
            {vendor.name}
          </h1>

          <div className="mt-6 flex flex-wrap items-center gap-5 text-cream-muted">
            {vendor.rating_count > 0 && vendor.rating_avg !== null ? (
              <span className="flex items-center gap-1.5 text-sm">
                <Star />
                <span className="text-cream">{vendor.rating_avg.toFixed(1)}</span>
                <span className="text-xs">({vendor.rating_count} reviews)</span>
              </span>
            ) : (
              <span
                className="text-sm"
                style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
              >
                New on Revibe
              </span>
            )}
            {vendor.min_service_price_cents !== null && (
              <span className="text-sm">
                from {formatPrice(vendor.min_service_price_cents)}
              </span>
            )}
            {primary && (
              <span className="text-sm">
                {primary.city}, {primary.country}
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-8 pt-12 lg:grid-cols-3 lg:pt-16">
        {/* Left column */}
        <div className="lg:col-span-2">
          {vendor.description && (
            <p
              className="text-lg leading-8 text-cream"
              style={{ fontFamily: 'var(--font-fraunces)' }}
            >
              {vendor.description}
            </p>
          )}

          {/* Promotions */}
          {promotions.length > 0 && (
            <section className="mt-12">
              <span className="eyebrow">Offers</span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                Current <span className="italic-accent">offers</span>
              </h2>
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {promotions.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-3xl border border-accent/40 bg-accent/5 p-5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-display text-2xl font-bold text-accent">
                        {formatDiscount(p)}
                      </span>
                      {p.requires_code && (
                        <span className="rounded-full border border-bg-elevated px-2.5 py-1 text-[10px] uppercase tracking-widest text-cream-dim">
                          Code required
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-base text-cream">{p.title}</p>
                    {p.description && (
                      <p className="mt-1 text-sm text-cream-muted">{p.description}</p>
                    )}
                    <p className="mt-3 text-xs text-cream-dim">
                      Ends {new Date(p.ends_at).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Memberships */}
          {plans.length > 0 && (
            <section className="mt-14">
              <span className="eyebrow">Become a member</span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                Membership <span className="italic-accent">plans</span>
              </h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {plans.map((p) => {
                  const perks = p.perks
                    ? p.perks
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean)
                    : [];
                  return (
                    <div
                      key={p.id}
                      className="rounded-3xl border border-bg-elevated bg-bg-surface p-6"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3
                          className="text-2xl text-cream"
                          style={{ fontFamily: 'var(--font-fraunces)' }}
                        >
                          {p.name}
                        </h3>
                        <div className="text-right">
                          <p
                            className="text-2xl text-cream"
                            style={{ fontFamily: 'var(--font-fraunces)', fontWeight: 700 }}
                          >
                            {formatPrice(p.price_amount_cents, p.price_currency)}
                          </p>
                          <p className="text-xs text-cream-dim">
                            {BILLING_LABEL[p.billing_period]}
                          </p>
                        </div>
                      </div>
                      {p.description && (
                        <p className="mt-2 text-sm text-cream-muted">
                          {p.description}
                        </p>
                      )}
                      {perks.length > 0 && (
                        <ul className="mt-4 space-y-1.5">
                          {perks.map((perk, i) => (
                            <li
                              key={i}
                              className="flex items-start gap-2 text-sm text-cream-muted"
                            >
                              <span className="mt-0.5 text-accent">✓</span>
                              <span>{perk}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {p.max_concurrent_visits && (
                        <p className="mt-3 text-xs text-cream-dim">
                          Up to {p.max_concurrent_visits} visits / period
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-xs text-cream-dim">
                Subscribe in the app — search, tap this venue, then pick a plan.
              </p>
            </section>
          )}

          {/* Services */}
          {services.length > 0 && (
            <section className="mt-14">
              <span className="eyebrow">Menu</span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                Services <span className="italic-accent">on offer</span>
              </h2>
              <ul className="mt-6 divide-y divide-bg-elevated overflow-hidden rounded-3xl bg-bg-surface">
                {services.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-start justify-between gap-6 p-5"
                  >
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className="text-lg text-cream"
                          style={{ fontFamily: 'var(--font-fraunces)' }}
                        >
                          {s.name}
                        </h3>
                        {s.requires_consultation && (
                          <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] uppercase tracking-widest text-accent">
                            Consultation
                          </span>
                        )}
                      </div>
                      {s.description && (
                        <p className="mt-1.5 text-sm leading-6 text-cream-muted">
                          {s.description}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-cream-dim">
                        {s.duration_minutes} min
                      </p>
                    </div>
                    <span
                      className="shrink-0 text-base text-cream"
                      style={{ fontFamily: 'var(--font-fraunces)' }}
                    >
                      {formatPrice(s.price_amount_cents, s.price_currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Team */}
          {staff.length > 0 && (
            <section className="mt-14">
              <span className="eyebrow">Your hosts</span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                Meet the <span className="italic-accent">team</span>
              </h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {staff.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-3xl border border-bg-elevated bg-bg-surface p-5"
                  >
                    <div className="flex items-start gap-4">
                      {m.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.photo_url}
                          alt={m.name}
                          className="h-16 w-16 rounded-full border border-bg-elevated object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-bg-elevated bg-bg-elevated text-xl text-cream-dim">
                          {m.name.slice(0, 1)}
                        </div>
                      )}
                      <div className="flex-1">
                        <h3
                          className="text-lg text-cream"
                          style={{ fontFamily: 'var(--font-fraunces)' }}
                        >
                          {m.name}
                        </h3>
                        {m.title && (
                          <p className="text-sm text-accent">{m.title}</p>
                        )}
                        <p className="mt-1 text-xs text-cream-dim">
                          {m.years_experience != null &&
                            `${m.years_experience} yr${m.years_experience === 1 ? '' : 's'} exp`}
                          {m.years_experience != null && m.languages && ' · '}
                          {m.languages}
                        </p>
                      </div>
                    </div>
                    {m.bio && (
                      <p className="mt-3 text-sm leading-6 text-cream-muted">
                        {m.bio}
                      </p>
                    )}
                    {m.credentials.length > 0 && (
                      <ul className="mt-4 space-y-1 border-t border-bg-elevated pt-3">
                        {m.credentials.map((c) => (
                          <li
                            key={c.id}
                            className="flex items-start gap-2 text-xs"
                          >
                            <span className="mt-0.5 text-accent">✓</span>
                            <span className="text-cream-muted">
                              {c.name}
                              {c.issuer && (
                                <span className="text-cream-dim">
                                  {' '}
                                  · {c.issuer}
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Amenities */}
          {amenities.length > 0 && (
            <section className="mt-14">
              <span className="eyebrow">What to expect</span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                On <span className="italic-accent">site</span>
              </h2>
              <div className="mt-5 flex flex-wrap gap-2">
                {amenities.map((a) => (
                  <span
                    key={a.id}
                    className="rounded-full border border-bg-elevated bg-bg-surface px-3.5 py-1.5 text-sm text-cream-muted"
                  >
                    ✓ {amenityLabel(a.amenity_key, a.custom_label)}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Location */}
          {primary && (
            <section className="mt-14">
              <span className="eyebrow">Where</span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                Find <span className="italic-accent">us</span>
              </h2>
              <div className="mt-5 rounded-3xl bg-bg-surface p-6">
                <p
                  className="text-lg text-cream"
                  style={{ fontFamily: 'var(--font-fraunces)' }}
                >
                  {primary.address_line1}
                </p>
                {primary.address_line2 && (
                  <p className="text-sm text-cream-muted">{primary.address_line2}</p>
                )}
                <p className="mt-1 text-sm text-cream-muted">
                  {primary.city}
                  {primary.state ? `, ${primary.state}` : ''} {primary.country}
                </p>
                <Link
                  href={
                    `https://www.google.com/maps/search/?api=1&query=${primary.lat},${primary.lng}` as never
                  }
                  target="_blank"
                  className="mt-4 inline-flex pill-outline text-sm"
                >
                  Open in Maps
                </Link>
              </div>
            </section>
          )}

          {/* Reviews */}
          {reviews.length > 0 && (
            <section className="mt-14">
              <span className="eyebrow">
                {reviews.length} review{reviews.length === 1 ? '' : 's'}
              </span>
              <h2 className="mt-3 font-display text-3xl text-cream">
                What guests <span className="italic-accent">say</span>
              </h2>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {reviews.map((r) => (
                  <div key={r.id} className="rounded-3xl bg-bg-surface p-6">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} dim={i >= r.rating} />
                      ))}
                      <span className="ml-2 text-xs text-cream-dim">
                        {new Date(r.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    {r.body && (
                      <p
                        className="mt-3 text-base leading-7 text-cream"
                        style={{ fontFamily: 'var(--font-fraunces)' }}
                      >
                        &ldquo;{r.body}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right column — booking + gift card prompts */}
        <aside>
          <div className="sticky top-32 space-y-4">
            <div className="rounded-4xl bg-cream p-7">
              <span className="text-[10px] uppercase tracking-widest text-accent-deep">
                {vendor.min_service_price_cents !== null ? 'From' : 'Book in app'}
              </span>
              <p
                className="mt-2 font-display text-3xl font-bold text-ink"
                style={{ fontFamily: 'var(--font-fraunces)' }}
              >
                {vendor.min_service_price_cents !== null
                  ? formatPrice(vendor.min_service_price_cents)
                  : vendor.name.split(' ')[0]}
              </p>
              <p className="mt-3 text-sm text-ink-muted">
                Booking is in the Revibe app. Open the app or download it to
                pick a service and a time.
              </p>
              <Link
                href="#download"
                className="mt-5 inline-flex w-full justify-center rounded-full bg-ink px-6 py-3.5 text-cream"
              >
                Get the app to book
              </Link>
            </div>

            {giftCard?.is_active && (
              <div className="rounded-4xl border border-accent/40 bg-bg-surface p-6">
                <span className="eyebrow">Gift</span>
                <p
                  className="mt-2 text-2xl text-cream"
                  style={{ fontFamily: 'var(--font-fraunces)' }}
                >
                  Buy a <span className="italic-accent">gift card</span>
                </p>
                <p className="mt-2 text-sm text-cream-muted">
                  Send a Revibe gift card for {vendor.name}. Redeemable in the app.
                </p>
                <Link
                  href="#download"
                  className="mt-4 inline-flex pill-outline text-sm"
                >
                  Get the app
                </Link>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom download nudge */}
      <section id="download" className="mt-24 px-8">
        <div className="mx-auto max-w-3xl rounded-5xl bg-cream p-10 text-center lg:p-16">
          <span className="text-[11px] uppercase tracking-widest text-accent-deep">
            Book {vendor.name}
          </span>
          <h2
            className="mt-3 font-display text-4xl font-bold leading-[44px] text-ink lg:text-5xl lg:leading-[56px]"
            style={{ fontFamily: 'var(--font-fraunces)' }}
          >
            Open the app to <span className="italic-accent">reserve</span> your time.
          </h2>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="#"
              className="inline-flex items-center gap-3 rounded-full bg-ink px-6 py-4 text-cream"
            >
              App Store
            </Link>
            <Link
              href="#"
              className="inline-flex items-center gap-3 rounded-full border border-ink/20 px-6 py-4 text-ink"
            >
              Google Play
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function Star({ dim = false }: { dim?: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill={dim ? '#3f2d22' : '#c8a35a'}
      aria-hidden
    >
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  try {
    const vendor = await getPublicVendor(id);
    return {
      title: vendor.name,
      description:
        vendor.description ??
        `${CATEGORY_LABELS[vendor.category]} on Revibe — book in the app.`,
    };
  } catch {
    return { title: 'Vendor' };
  }
}
