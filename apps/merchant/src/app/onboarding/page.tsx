'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { HeroGlow } from '@/components/HeroGlow';
import { RegionShopBlock } from '@/components/ShopBlock';
import { Stepper } from '@/components/Stepper';
import { ApiError } from '@/lib/api';
import { logout, useAccessToken } from '@/lib/auth';
import {
  COUNTRY_BY_CODE,
  SUPPORTED_COUNTRIES,
  type VendorRegion,
  addMyRegion,
  listMyRegions,
  removeMyRegion,
} from '@/lib/region';
import { createMyService, listMyServices } from '@/lib/service';
import {
  type BillingPeriod,
  createMyPlan,
  listMyPlans,
} from '@/lib/subscription';
import {
  type DocType,
  type Vendor,
  type VendorCategory,
  type VendorLocation,
  createMyVendor,
  flowForCategory,
  getMyVendor,
  submitForReview,
  uploadDocument,
} from '@/lib/vendor';

const STEPS = [
  'Business',
  'Regions',
  'Shops',
  'Documents',
  'Catalog',
  'Review',
];
const CATEGORIES: { value: VendorCategory; label: string }[] = [
  { value: 'salon', label: 'Salon' },
  { value: 'spa', label: 'Spa' },
  { value: 'gym', label: 'Gym' },
  { value: 'fitness_studio', label: 'Fitness studio' },
  { value: 'yoga', label: 'Yoga' },
  { value: 'nail_bar', label: 'Nail bar' },
  { value: 'beauty_clinic', label: 'Beauty clinic' },
  { value: 'wellness_center', label: 'Wellness center' },
  { value: 'dermatology', label: 'Dermatology' },
  { value: 'cosmetology', label: 'Cosmetology' },
];
const REQUIRED_DOCS: { type: DocType; label: string; hint: string }[] = [
  {
    type: 'company_registration',
    label: 'Company registration',
    hint: 'Certificate of incorporation, partnership deed, or sole-proprietor registration.',
  },
  {
    type: 'gst_certificate',
    label: 'GST certificate',
    hint: 'Your GSTIN / VAT registration certificate. Required for tax compliance.',
  },
  {
    type: 'pan',
    label: 'PAN card',
    hint: 'Business or proprietor PAN. Tax authorities cross-check this.',
  },
  {
    type: 'tax_certificate',
    label: 'Tax certificate',
    hint: 'Latest tax-filing acknowledgement or no-dues certificate.',
  },
];
const REQUIRED_DOC_TYPES = REQUIRED_DOCS.map((d) => d.type);

function deriveStep(
  vendor: Vendor | null,
  regions: VendorRegion[] | undefined,
  catalogReady: boolean,
): number {
  if (!vendor) return 0;
  if (!regions || regions.length === 0) return 1;
  // Every region needs at least one location with a cover image.
  const ok = regions.every((r) => {
    const shops = (vendor.locations ?? []).filter((l) => l.region_id === r.id);
    return shops.length > 0 && shops.some((s) => !!s.cover_image_url);
  });
  if (!ok) return 2;
  const have = new Set(vendor.documents?.map((d) => d.doc_type));
  if (!REQUIRED_DOC_TYPES.every((d) => have.has(d))) return 3;
  // Catalog: subscription-first vendors need ≥1 active plan, booking-first
  // need ≥1 active service. Mirrors the backend gate in
  // app/services/vendor.py::submit_for_review.
  if (!catalogReady) return 4;
  return 5;
}

export default function OnboardingPage() {
  const router = useRouter();
  const token = useAccessToken();
  const qc = useQueryClient();
  const [step, setStep] = useState<number>(0);

  useEffect(() => {
    if (token === null) router.replace('/auth/login');
  }, [token, router]);

  const { data: vendor, isLoading } = useQuery({
    queryKey: ['vendor', 'me'],
    queryFn: getMyVendor,
    enabled: !!token,
  });

  const { data: regions } = useQuery({
    queryKey: ['vendor-regions'],
    queryFn: listMyRegions,
    enabled: !!token && !!vendor,
  });

  // The catalog is either services (booking flow) or plans (subscription flow).
  // We fetch BOTH because a vendor can technically carry both — the gate
  // checks the one its category's flow requires.
  const { data: services } = useQuery({
    queryKey: ['services', 'me'],
    queryFn: listMyServices,
    enabled: !!token && !!vendor,
  });
  const { data: plans } = useQuery({
    queryKey: ['plans', 'me'],
    queryFn: listMyPlans,
    enabled: !!token && !!vendor,
  });

  const flow = vendor ? flowForCategory(vendor.category) : 'booking';
  const catalogReady =
    flow === 'subscription'
      ? (plans ?? []).some((p) => p.is_active)
      : (services ?? []).some((s) => s.is_active);

  useEffect(() => {
    if (vendor !== undefined && vendor !== null) {
      setStep(deriveStep(vendor, regions, catalogReady));
    }
  }, [vendor, regions, catalogReady]);

  const status = vendor?.status;
  const isTerminal = status === 'pending_review' || status === 'approved';

  if (isLoading) {
    return <Shell><p className="text-cream-muted">Loading…</p></Shell>;
  }

  if (isTerminal) {
    return (
      <Shell>
        <StatusCard vendor={vendor!} />
      </Shell>
    );
  }

  return (
    <Shell>
      <Stepper
        steps={STEPS}
        current={step}
        onJump={(i) => {
          // Only backwards navigation is allowed via Stepper clicks; forward
          // movement requires the step's validation to pass (see deriveStep).
          if (i < step) setStep(i);
        }}
      />
      <div className="mt-10">
        {step === 0 && (
          <BusinessStep
            onCreated={async () => {
              await qc.invalidateQueries({ queryKey: ['vendor', 'me'] });
              setStep(1);
            }}
          />
        )}
        {step === 1 && (
          <RegionsStep
            regions={regions ?? []}
            onChanged={async () => {
              await qc.invalidateQueries({ queryKey: ['vendor-regions'] });
            }}
            onContinue={() => setStep(2)}
          />
        )}
        {step === 2 && (
          <ShopsStep
            regions={regions ?? []}
            locations={vendor?.locations ?? []}
            onChanged={async () => {
              await qc.invalidateQueries({ queryKey: ['vendor', 'me'] });
            }}
            onContinue={() => setStep(3)}
          />
        )}
        {step === 3 && (
          <DocumentsStep
            uploaded={new Set(vendor?.documents?.map((d) => d.doc_type) ?? [])}
            onUploaded={async () => {
              await qc.invalidateQueries({ queryKey: ['vendor', 'me'] });
            }}
            onContinue={() => setStep(4)}
          />
        )}
        {step === 4 && (
          <CatalogStep
            flow={flow}
            servicesCount={(services ?? []).filter((s) => s.is_active).length}
            plansCount={(plans ?? []).filter((p) => p.is_active).length}
            onCreated={async () => {
              await qc.invalidateQueries({
                queryKey: flow === 'subscription' ? ['plans', 'me'] : ['services', 'me'],
              });
            }}
            onContinue={() => setStep(5)}
          />
        )}
        {step === 5 && (
          <ReviewStep
            vendor={vendor!}
            onSubmitted={async () => {
              await qc.invalidateQueries({ queryKey: ['vendor', 'me'] });
            }}
            onBack={(s) => setStep(s)}
          />
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-8 pt-16 pb-20">
      <div className="flex justify-end">
        <button
          onClick={async () => {
            await logout();
            window.location.href = '/auth/login';
          }}
          className="text-sm text-cream-muted hover:text-cream"
        >
          Sign out
        </button>
      </div>
      <header className="mt-4 flex flex-col items-center text-center">
        <HeroGlow size={120}>
          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 7l1.5-3h15L21 7v2a2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1-2 2 2 2 0 0 1-2-2V7Z" />
            <path d="M4 11v9h16v-9" />
            <path d="M9 20v-5h6v5" />
          </svg>
        </HeroGlow>
        <div className="mt-12">
          <span className="status-pill">For Business</span>
        </div>
        <h1 className="mt-6 h1-display text-[48px] leading-[52px]">
          Onboard your <span className="italic-accent">business</span>
        </h1>
        <p
          style={{ fontFamily: 'var(--font-inter)' }}
          className="mt-4 max-w-md text-base leading-7 text-cream-muted"
        >
          A few quick steps to get your space discoverable and bookable on the
          Revibe Concierge.
        </p>
      </header>
      <div className="mt-12">{children}</div>
      <Faq />
    </main>
  );
}

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: 'How long does review take?',
    a: (
      <>
        Typically <strong>1&ndash;2 business days</strong>. We verify your
        business license and identity, then make sure your listing reads well
        before publishing it. You&rsquo;ll see the status update here the moment
        a decision is made.
      </>
    ),
  },
  {
    q: 'What documents do I need?',
    a: (
      <>
        Two required uploads:
        <ul className="mt-2 ml-4 list-disc space-y-1">
          <li>
            <strong>Business license</strong> &mdash; registration certificate,
            GST/VAT certificate, or local equivalent.
          </li>
          <li>
            <strong>Government ID</strong> &mdash; passport, driver&rsquo;s
            license, or national ID of the owner.
          </li>
        </ul>
        Accepted formats: <strong>PDF, JPEG, PNG, WebP</strong> &mdash; up to{' '}
        <strong>8&nbsp;MB</strong> per file.
      </>
    ),
  },
  {
    q: 'How do I get my latitude & longitude?',
    a: (
      <>
        Open{' '}
        <a
          href="https://www.google.com/maps"
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline"
        >
          Google Maps
        </a>
        , right-click your storefront, and click the first row of the popup
        &mdash; it copies coordinates like <code>12.9716, 77.5946</code> to your
        clipboard. Paste latitude into the first field and longitude into the
        second.
      </>
    ),
  },
  {
    q: 'Can I edit my listing after submitting?',
    a: (
      <>
        While we&rsquo;re reviewing, your profile is locked so the application
        stays consistent. After approval, you can update your business info,
        services, hours and photos any time from the dashboard. If we reject
        the application, you can edit and resubmit immediately.
      </>
    ),
  },
  {
    q: 'What happens after I&rsquo;m approved?',
    a: (
      <>
        Your business goes live on Revibe. You can then add your{' '}
        <strong>services</strong>, publish <strong>promotions</strong>, sell{' '}
        <strong>gift cards</strong>, and start taking bookings. The Revibe
        Concierge will recommend you to customers searching for what you offer.
      </>
    ),
  },
  {
    q: 'What if my application is rejected?',
    a: (
      <>
        We&rsquo;ll show the rejection reason on this page. Fix the issue
        (clearer document scan, valid license, updated info) and resubmit
        &mdash; there&rsquo;s no penalty for trying again.
      </>
    ),
  },
  {
    q: 'Are there any fees to list?',
    a: (
      <>
        No setup fee, no monthly fee. Revibe takes a <strong>commission</strong>{' '}
        on bookings completed through the platform. The exact rate is in your
        merchant agreement, shown at sign-up.
      </>
    ),
  },
  {
    q: 'How will customers find me?',
    a: (
      <>
        Three channels: marketplace browse (filtered by location and category),
        the Revibe Concierge (AI matches your services to customer requests),
        and search by name. Higher ratings, complete profiles, and active
        promotions all surface you more often.
      </>
    ),
  },
  {
    q: 'How do I contact support?',
    a: (
      <>
        Email{' '}
        <a
          href="mailto:partners@revibe.app"
          className="text-accent underline"
        >
          partners@revibe.app
        </a>{' '}
        or use the in-app chat from your dashboard once you&rsquo;re approved.
      </>
    ),
  },
];

function Faq() {
  return (
    <section className="mt-20 border-t border-bg-muted pt-12">
      <span className="eyebrow">Frequently asked</span>
      <h2 className="mt-3 h2-display text-[32px] leading-[36px]">
        Before you <span className="italic-accent">submit</span>
      </h2>
      <div className="mt-8 divide-y divide-bg-muted rounded-3xl border border-bg-muted bg-bg-surface">
        {FAQ.map((item) => (
          <details
            key={item.q}
            className="group px-6 py-5 first:rounded-t-3xl last:rounded-b-3xl"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-base text-cream transition group-open:text-cream">
              <span dangerouslySetInnerHTML={{ __html: item.q }} />
              <svg
                className="shrink-0 text-cream-muted transition group-open:rotate-180"
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                aria-hidden
              >
                <path
                  d="M3 5.5L7 9.5L11 5.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </summary>
            <div className="mt-3 text-sm leading-6 text-cream-muted">
              {item.a}
            </div>
          </details>
        ))}
      </div>
      <p className="mt-6 text-center text-xs text-cream-dim">
        Still stuck? Email{' '}
        <a
          href="mailto:partners@revibe.app"
          className="text-accent hover:underline"
        >
          partners@revibe.app
        </a>
      </p>
    </section>
  );
}

function BusinessStep({ onCreated }: { onCreated: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<VendorCategory>('salon');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      createMyVendor({
        name,
        category,
        description: description || undefined,
        contact_email: contactEmail || undefined,
      }),
    onSuccess: onCreated,
  });

  const valid = name.trim().length >= 2;

  return (
    <Card title="Business info">
      <Field label="Business name">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Glow Studio"
        />
      </Field>
      <Field label="Category">
        <select
          className="input"
          value={category}
          onChange={(e) => setCategory(e.target.value as VendorCategory)}
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Description (optional)">
        <textarea
          className="input min-h-[100px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <Field label="Contact email (optional)">
        <input
          className="input"
          type="email"
          value={contactEmail}
          onChange={(e) => setContactEmail(e.target.value)}
        />
      </Field>
      {mutation.isError && (
        <p className="mt-3 text-sm text-red-400">{describeError(mutation.error)}</p>
      )}
      <PrimaryButton
        onClick={() => mutation.mutate()}
        disabled={!valid || mutation.isPending}
        loading={mutation.isPending}
      >
        Continue
      </PrimaryButton>
    </Card>
  );
}

function RegionsStep({
  regions,
  onChanged,
  onContinue,
}: {
  regions: VendorRegion[];
  onChanged: () => Promise<void>;
  onContinue: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: (country: string) => addMyRegion(country),
    onSuccess: async () => {
      setError(null);
      await onChanged();
    },
    onError: (e) => setError(describeError(e)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeMyRegion(id),
    onSuccess: async () => {
      setError(null);
      await onChanged();
    },
    onError: (e) => setError(describeError(e)),
  });

  const selected = new Set(regions.map((r) => r.country));
  const available = SUPPORTED_COUNTRIES.filter((c) => !selected.has(c.code));
  const busy = add.isPending || remove.isPending;

  return (
    <Card title="Where do you operate?">
      <p className="mb-6 text-sm text-cream-muted">
        Pick every country you take bookings in. Prices in your portal will
        follow the currency of the region you're viewing — you can switch
        between regions from the top bar.
      </p>

      <Field label="Add a country">
        <select
          className="input"
          value=""
          disabled={available.length === 0 || busy}
          onChange={(e) => {
            if (e.target.value) add.mutate(e.target.value);
          }}
        >
          <option value="">
            {available.length === 0
              ? 'All countries added'
              : 'Select a country to add…'}
          </option>
          {available.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.name} · {c.currency}
            </option>
          ))}
        </select>
      </Field>

      <div className="mt-5 space-y-2">
        {regions.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-bg-muted px-4 py-6 text-center text-sm text-cream-dim">
            No regions yet. Add the countries you operate in above.
          </p>
        ) : (
          regions.map((region) => {
            const c = COUNTRY_BY_CODE[region.country];
            return (
              <div
                key={region.id}
                className="flex items-center justify-between rounded-2xl border border-bg-muted bg-bg-surface px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <span className="text-lg">{c?.flag ?? '🏳️'}</span>
                  <div>
                    <p className="text-sm text-cream">
                      {c?.name ?? region.country}
                    </p>
                    <p className="text-[10px] uppercase tracking-widest text-cream-dim">
                      {region.currency}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-xs ${region.is_primary ? 'text-accent' : 'text-cream-dim'}`}
                  >
                    {region.is_primary ? 'Primary' : 'Active'}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove.mutate(region.id)}
                    disabled={busy}
                    className="rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted transition hover:border-red-500/50 hover:text-red-400 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      <PrimaryButton
        onClick={onContinue}
        disabled={regions.length === 0 || busy}
      >
        Continue
      </PrimaryButton>
    </Card>
  );
}


function ShopsStep({
  regions,
  locations,
  onChanged,
  onContinue,
}: {
  regions: VendorRegion[];
  locations: VendorLocation[];
  onChanged: () => Promise<void>;
  onContinue: () => void;
}) {
  // A region is "done" when it has at least one location with a cover image.
  const isDone = (region: VendorRegion) => {
    const shops = locations.filter((l) => l.region_id === region.id);
    return shops.length > 0 && shops.some((s) => !!s.cover_image_url);
  };
  const allDone = regions.every(isDone);

  return (
    <Card title="Your shops">
      <p className="mb-6 text-sm text-cream-muted">
        For each operating region, add at least one shop with an address and a
        cover image. Gallery photos help your listing convert — add a few if
        you can.
      </p>

      <div className="space-y-6">
        {regions.map((region) => (
          <RegionShopBlock
            key={region.id}
            region={region}
            locations={locations.filter((l) => l.region_id === region.id)}
            onChanged={onChanged}
          />
        ))}
      </div>

      <PrimaryButton onClick={onContinue} disabled={!allDone}>
        {allDone ? 'Continue' : 'Add a shop with a cover to each region'}
      </PrimaryButton>
    </Card>
  );
}

function CatalogStep({
  flow,
  servicesCount,
  plansCount,
  onCreated,
  onContinue,
}: {
  flow: 'booking' | 'subscription';
  servicesCount: number;
  plansCount: number;
  onCreated: () => Promise<void>;
  onContinue: () => void;
}) {
  const count = flow === 'subscription' ? plansCount : servicesCount;
  const ready = count > 0;

  return (
    <Card
      title={
        flow === 'subscription' ? 'Membership plans' : 'Service menu'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-md text-sm text-cream-muted">
          {flow === 'subscription'
            ? 'Your business runs on memberships — publish at least one plan so customers have something to subscribe to. You can add more (and one-off services) later.'
            : 'Your service menu — at least one active service is required before you can take bookings. You can publish more from the Catalog page after approval.'}
        </p>
        <span
          className={`rounded-full px-3 py-1 text-[10px] uppercase tracking-widest ${
            ready
              ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          {count} active
        </span>
      </div>

      <div className="mt-6">
        {flow === 'subscription' ? (
          <InlinePlanForm onCreated={onCreated} />
        ) : (
          <InlineServiceForm onCreated={onCreated} />
        )}
      </div>

      <PrimaryButton onClick={onContinue} disabled={!ready}>
        {ready
          ? 'Continue'
          : flow === 'subscription'
            ? 'Publish at least one plan to continue'
            : 'Publish at least one service to continue'}
      </PrimaryButton>
    </Card>
  );
}

function InlinePlanForm({
  onCreated,
}: {
  onCreated: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [priceMajor, setPriceMajor] = useState('');
  const [perks, setPerks] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      createMyPlan({
        name: name.trim(),
        billing_period: period,
        price_amount_cents: Math.round(Number(priceMajor) * 100),
        // Default to USD; merchant can switch the active region later and
        // re-add per-currency plans from the full Plans page.
        price_currency: 'USD',
        perks: perks.trim() || undefined,
        is_active: true,
      }),
    onSuccess: async () => {
      setName('');
      setPriceMajor('');
      setPerks('');
      setError(null);
      await onCreated();
    },
    onError: (e) => setError(describeError(e)),
  });

  const valid = name.trim().length >= 2 && Number(priceMajor) > 0;

  return (
    <div className="rounded-2xl border border-bg-muted bg-bg-surface p-5">
      <h4 className="text-sm font-medium text-cream">Add a plan</h4>
      <p className="mt-1 text-xs text-cream-dim">
        You can publish more plans (and edit currency per region) from the
        Plans page after approval.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Plan name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Basic"
          />
        </Field>
        <Field label="Billing">
          <select
            className="input"
            value={period}
            onChange={(e) => setPeriod(e.target.value as BillingPeriod)}
          >
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="yearly">Yearly</option>
          </select>
        </Field>
        <Field label="Price (USD)">
          <input
            type="number"
            min={0}
            step={0.01}
            className="input"
            value={priceMajor}
            onChange={(e) => setPriceMajor(e.target.value)}
            placeholder="49.00"
          />
        </Field>
      </div>
      <Field label="Perks (one per line, optional)">
        <textarea
          className="input min-h-[70px]"
          value={perks}
          onChange={(e) => setPerks(e.target.value)}
          placeholder={'Floor access\n2 classes / week\nSauna'}
        />
      </Field>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <button
        onClick={() => create.mutate()}
        disabled={!valid || create.isPending}
        className="mt-3 rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
      >
        {create.isPending ? 'Publishing…' : 'Publish plan'}
      </button>
    </div>
  );
}

function InlineServiceForm({
  onCreated,
}: {
  onCreated: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('60');
  const [priceMajor, setPriceMajor] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      createMyService({
        name: name.trim(),
        duration_minutes: Number(duration) || 60,
        price_amount_cents: Math.round(Number(priceMajor) * 100),
        price_currency: 'USD',
      }),
    onSuccess: async () => {
      setName('');
      setPriceMajor('');
      setError(null);
      await onCreated();
    },
    onError: (e) => setError(describeError(e)),
  });

  const valid = name.trim().length >= 2 && Number(priceMajor) > 0;

  return (
    <div className="rounded-2xl border border-bg-muted bg-bg-surface p-5">
      <h4 className="text-sm font-medium text-cream">Add a service</h4>
      <p className="mt-1 text-xs text-cream-dim">
        You can refine your menu (more services, descriptions, regional
        currencies) from the Catalog page after approval.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Service">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="60-min Swedish massage"
          />
        </Field>
        <Field label="Duration (min)">
          <input
            type="number"
            min={5}
            max={480}
            className="input"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </Field>
        <Field label="Price (USD)">
          <input
            type="number"
            min={0}
            step={0.01}
            className="input"
            value={priceMajor}
            onChange={(e) => setPriceMajor(e.target.value)}
            placeholder="80.00"
          />
        </Field>
      </div>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <button
        onClick={() => create.mutate()}
        disabled={!valid || create.isPending}
        className="mt-3 rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
      >
        {create.isPending ? 'Publishing…' : 'Publish service'}
      </button>
    </div>
  );
}

function DocumentsStep({
  uploaded,
  onUploaded,
  onContinue,
}: {
  uploaded: Set<DocType>;
  onUploaded: () => Promise<void>;
  onContinue: () => void;
}) {
  const totalRequired = REQUIRED_DOCS.length;
  const haveCount = REQUIRED_DOCS.filter((d) => uploaded.has(d.type)).length;
  const allDone = haveCount === totalRequired;

  return (
    <Card title="Verification documents">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-md text-sm text-cream-muted">
          Upload each of the documents below. Review takes 1–2 business days
          once everything is in. PDF / JPEG / PNG, up to 8&nbsp;MB each.
        </p>
        <span
          className={`rounded-full px-3 py-1 text-[10px] uppercase tracking-widest ${
            allDone
              ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          {haveCount} / {totalRequired} uploaded
        </span>
      </div>

      <div className="mt-6 space-y-3">
        {REQUIRED_DOCS.map((doc) => (
          <DocSlot
            key={doc.type}
            docType={doc.type}
            label={doc.label}
            hint={doc.hint}
            uploaded={uploaded.has(doc.type)}
            onUploaded={onUploaded}
          />
        ))}
      </div>

      <PrimaryButton onClick={onContinue} disabled={!allDone}>
        {allDone
          ? 'Review and submit'
          : `Upload ${totalRequired - haveCount} more to continue`}
      </PrimaryButton>
    </Card>
  );
}

function DocSlot({
  docType,
  label,
  hint,
  uploaded,
  onUploaded,
}: {
  docType: DocType;
  label: string;
  hint?: string;
  uploaded: boolean;
  onUploaded: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (file: File) => uploadDocument(docType, file),
    onSuccess: async () => {
      setError(null);
      await onUploaded();
    },
    onError: (e) => setError(describeError(e)),
  });

  return (
    <div
      className={`flex items-start justify-between gap-4 rounded-2xl border px-4 py-4 transition ${
        uploaded
          ? 'border-emerald-500/30 bg-emerald-500/5'
          : 'border-bg-muted'
      }`}
    >
      <div className="flex flex-1 items-start gap-3">
        <span
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
            uploaded
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'border border-bg-muted text-cream-muted'
          }`}
          aria-hidden
        >
          {uploaded ? (
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
              <path
                d="M2 6.5L5 9.5L10 3"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-cream">{label}</p>
          {hint && (
            <p className="mt-0.5 text-xs leading-5 text-cream-dim">{hint}</p>
          )}
          {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
        </div>
      </div>
      <label className="cursor-pointer rounded-xl border border-bg-muted px-3 py-1.5 text-xs hover:bg-bg-elevated">
        {mutation.isPending
          ? 'Uploading…'
          : uploaded
            ? 'Replace'
            : 'Upload'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) mutation.mutate(f);
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );
}

function ReviewStep({
  vendor,
  onSubmitted,
  onBack,
}: {
  vendor: Vendor;
  onSubmitted: () => Promise<void>;
  onBack: (step: number) => void;
}) {
  const mutation = useMutation({ mutationFn: submitForReview, onSuccess: onSubmitted });
  const shops = vendor.locations ?? [];
  const docs = vendor.documents ?? [];
  const docLookup = new Map(docs.map((d) => [d.doc_type, d]));

  return (
    <Card title="Review & submit">
      <Row label="Business" onEdit={() => onBack(0)}>
        <p className="text-text">{vendor.name}</p>
        <p className="text-sm text-cream-muted">{vendor.category}</p>
        {vendor.description && (
          <p className="mt-2 text-sm text-cream-muted">{vendor.description}</p>
        )}
      </Row>
      <Row label="Shops" onEdit={() => onBack(2)}>
        {shops.length === 0 ? (
          <p className="text-sm text-red-400">No shops set up</p>
        ) : (
          <ul className="space-y-2 text-sm text-cream-muted">
            {shops.map((s) => (
              <li key={s.id}>
                <p className="text-cream">
                  {s.label ?? s.address_line1}
                  {s.is_primary && (
                    <span className="ml-2 text-[10px] uppercase tracking-widest text-accent">
                      Primary
                    </span>
                  )}
                </p>
                <p className="text-xs text-cream-muted">
                  {s.city}, {s.country} ·{' '}
                  {s.cover_image_url ? 'Cover ✓' : (
                    <span className="text-red-400">No cover</span>
                  )}{' '}
                  · {s.gallery.length} gallery photo
                  {s.gallery.length === 1 ? '' : 's'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Row>
      <Row label="Verification documents" onEdit={() => onBack(3)}>
        <ul className="space-y-1 text-sm text-cream-muted">
          {REQUIRED_DOCS.map((req) => {
            const d = docLookup.get(req.type);
            return (
              <li key={req.type} className="flex items-center gap-2">
                <span
                  className={
                    d ? 'text-emerald-400' : 'text-red-400'
                  }
                  aria-hidden
                >
                  {d ? '✓' : '✗'}
                </span>
                <span className="text-cream">{req.label}</span>
                {d && (
                  <span className="text-xs text-cream-dim">— {d.file_name}</span>
                )}
              </li>
            );
          })}
        </ul>
      </Row>

      {vendor.rejection_reason && (
        <p className="mt-4 rounded-xl border border-red-900/40 bg-red-950/30 p-3 text-sm text-red-300">
          Previous rejection: {vendor.rejection_reason}
        </p>
      )}

      {mutation.isError && (
        <p className="mt-3 text-sm text-red-400">{describeError(mutation.error)}</p>
      )}

      <PrimaryButton
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending}
        loading={mutation.isPending}
      >
        Submit for review
      </PrimaryButton>
    </Card>
  );
}

function StatusCard({ vendor }: { vendor: Vendor }) {
  const map: Record<string, { title: string; body: string; tone: string }> = {
    pending_review: {
      title: 'Submitted — under review',
      body: "We'll notify you once our team has reviewed your application. This usually takes 1–2 business days.",
      tone: 'border-accent/40 bg-accent/5',
    },
    approved: {
      title: "You're approved 🎉",
      body: 'Your business is live on Revibe. Set up services and staff to start taking bookings.',
      tone: 'border-emerald-700/50 bg-emerald-950/20',
    },
  };
  const info = map[vendor.status]!;
  return (
    <div className={`rounded-3xl border p-8 ${info.tone}`}>
      <h2 className="text-2xl font-semibold tracking-tight">{info.title}</h2>
      <p className="mt-2 text-cream-muted">{info.body}</p>
      <dl className="mt-8 grid grid-cols-2 gap-6 text-sm">
        <div>
          <dt className="text-cream-muted">Business</dt>
          <dd className="mt-1 text-text">{vendor.name}</dd>
        </div>
        <div>
          <dt className="text-cream-muted">Status</dt>
          <dd className="mt-1 text-text">{vendor.status.replaceAll('_', ' ')}</dd>
        </div>
      </dl>
      {vendor.status === 'approved' && (
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="/services"
            className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg"
          >
            Manage services →
          </a>
          <a
            href="/promotions"
            className="rounded-2xl border border-accent px-5 py-2.5 text-sm font-medium text-accent"
          >
            Promotions →
          </a>
          <a
            href="/gift-cards"
            className="rounded-2xl border border-accent px-5 py-2.5 text-sm font-medium text-accent"
          >
            Gift cards →
          </a>
        </div>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-bg-muted bg-bg-surface p-8">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="text-xs uppercase tracking-widest text-cream-muted">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Row({
  label,
  onEdit,
  children,
}: {
  label: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b border-bg-muted py-4 last:border-b-0">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-widest text-cream-muted">{label}</span>
        <button onClick={onEdit} className="text-xs text-accent hover:underline">
          Edit
        </button>
      </div>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function PrimaryButton({
  onClick,
  disabled,
  loading,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="btn-gradient mt-6 w-full"
    >
      {loading ? '…' : children}
    </button>
  );
}

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (typeof err.body === 'object' && err.body && 'detail' in err.body) {
      return String((err.body as { detail: unknown }).detail);
    }
    return `Error ${err.status}`;
  }
  return 'Something went wrong';
}

