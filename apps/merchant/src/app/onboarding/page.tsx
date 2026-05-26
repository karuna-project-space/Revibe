'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { RegionShopBlock } from '@/components/ShopBlock';
import { Stepper } from '@/components/Stepper';
import { ApiError } from '@/lib/api';
import { logout, useAccessToken } from '@/lib/auth';
import {
  SUPPORTED_COUNTRIES,
  type VendorRegion,
  addMyRegion,
  listMyRegions,
  removeMyRegion,
} from '@/lib/region';
import {
  type DocType,
  type Vendor,
  type VendorCategory,
  type VendorLocation,
  createMyVendor,
  getMyVendor,
  submitForReview,
  uploadDocument,
} from '@/lib/vendor';

const STEPS = ['Business', 'Regions', 'Shops', 'Documents', 'Review'];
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
  return 4;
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

  useEffect(() => {
    if (vendor !== undefined && vendor !== null) {
      setStep(deriveStep(vendor, regions));
    }
  }, [vendor, regions]);

  const status = vendor?.status;
  const isTerminal = status === 'pending_review' || status === 'approved';

  if (isLoading) {
    return <Shell><p className="text-neutral-400">Loading…</p></Shell>;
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
    <main className="mx-auto max-w-3xl px-8 py-20">
      <header className="flex items-start justify-between">
        <div>
          <span className="eyebrow">Get started</span>
          <h1 className="mt-3 h1-display text-[48px] leading-[52px]">
            Onboard your <span className="italic-accent">business</span>
          </h1>
        </div>
        <button
          onClick={async () => {
            await logout();
            window.location.href = '/auth/login';
          }}
          className="text-sm text-cream-muted hover:text-cream"
        >
          Sign out
        </button>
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
    <section className="mt-20 border-t border-neutral-800 pt-12">
      <span className="eyebrow">Frequently asked</span>
      <h2 className="mt-3 h2-display text-[32px] leading-[36px]">
        Before you <span className="italic-accent">submit</span>
      </h2>
      <div className="mt-8 divide-y divide-neutral-800 rounded-3xl border border-neutral-800 bg-bg-surface">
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

  return (
    <Card title="Where do you operate?">
      <p className="mb-6 text-sm text-neutral-400">
        Pick every country you take bookings in. Prices in your portal will
        follow the currency of the region you're viewing — you can switch
        between regions from the top bar.
      </p>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {SUPPORTED_COUNTRIES.map((c) => {
          const isOn = selected.has(c.code);
          const myRegion = regions.find((r) => r.country === c.code);
          return (
            <button
              key={c.code}
              type="button"
              onClick={() => {
                if (isOn && myRegion) {
                  remove.mutate(myRegion.id);
                } else if (!isOn) {
                  add.mutate(c.code);
                }
              }}
              className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                isOn
                  ? 'border-accent bg-accent/10 text-cream'
                  : 'border-neutral-800 text-cream-muted hover:border-cream-muted hover:text-cream'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-lg">{c.flag}</span>
                <div>
                  <p className="text-sm">{c.name}</p>
                  <p className="text-[10px] uppercase tracking-widest text-cream-dim">
                    {c.currency}
                  </p>
                </div>
              </div>
              {isOn && (
                <span className="text-xs text-accent">
                  {myRegion?.is_primary ? 'Primary' : 'Active'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      <PrimaryButton
        onClick={onContinue}
        disabled={regions.length === 0 || add.isPending || remove.isPending}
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
      <p className="mb-6 text-sm text-neutral-400">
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
        <p className="max-w-md text-sm text-neutral-400">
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
          : 'border-neutral-800'
      }`}
    >
      <div className="flex flex-1 items-start gap-3">
        <span
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
            uploaded
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'border border-neutral-700 text-neutral-500'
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
      <label className="cursor-pointer rounded-xl border border-neutral-700 px-3 py-1.5 text-xs hover:bg-neutral-900">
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
        <p className="text-sm text-neutral-400">{vendor.category}</p>
        {vendor.description && (
          <p className="mt-2 text-sm text-neutral-400">{vendor.description}</p>
        )}
      </Row>
      <Row label="Shops" onEdit={() => onBack(2)}>
        {shops.length === 0 ? (
          <p className="text-sm text-red-400">No shops set up</p>
        ) : (
          <ul className="space-y-2 text-sm text-neutral-300">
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
                <p className="text-xs text-neutral-500">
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
        <ul className="space-y-1 text-sm text-neutral-300">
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
      <p className="mt-2 text-neutral-300">{info.body}</p>
      <dl className="mt-8 grid grid-cols-2 gap-6 text-sm">
        <div>
          <dt className="text-neutral-500">Business</dt>
          <dd className="mt-1 text-text">{vendor.name}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">Status</dt>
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
    <section className="rounded-3xl border border-neutral-800 bg-bg-surface p-8">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="text-xs uppercase tracking-widest text-neutral-400">{label}</span>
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
    <div className="border-b border-neutral-800 py-4 last:border-b-0">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-widest text-neutral-400">{label}</span>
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
      className="mt-6 w-full rounded-2xl bg-accent py-3 font-medium text-bg disabled:opacity-50"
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

