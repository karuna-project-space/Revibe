'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  type DiscountType,
  type Promotion,
  type PromotionStats,
  createMyPromotion,
  getMyPromotionStats,
  listMyPromotions,
  updateMyPromotion,
} from '@/lib/promotion';
import { formatPrice } from '@/lib/region';
import { useActiveRegion } from '@/lib/use-active-region';

export default function PromotionsPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const { active } = useActiveRegion();
  const activeCurrency = active?.currency ?? null;

  const { data: promos, isLoading } = useQuery({
    queryKey: ['promotions', 'me', activeCurrency],
    queryFn: () => listMyPromotions(activeCurrency),
  });

  return (
    <Shell
      eyebrow="Marketing"
      title={<>Promotions</>}
    >
      <p className="-mt-6 mb-10 max-w-md text-base leading-7 text-cream-muted">
        Offers you publish here are visible to customers and applied at checkout.
      </p>

      <div className="mt-10 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {promos?.length ?? 0} promotion{(promos?.length ?? 0) === 1 ? '' : 's'}
        </h2>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : 'New promotion'}
        </button>
      </div>

      {showCreate && (
        <CreateForm
          currency={activeCurrency ?? 'USD'}
          onCreated={async () => {
            await qc.invalidateQueries({ queryKey: ['promotions', 'me'] });
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 space-y-3">
        {isLoading && <p className="text-neutral-400">Loading…</p>}
        {!isLoading && promos && promos.length === 0 && (
          <p className="text-neutral-400">
            No promotions yet. Create one to promote your services.
          </p>
        )}
        {promos?.map((p) => (
          <PromoCard
            key={p.id}
            promo={p}
            onChanged={() => qc.invalidateQueries({ queryKey: ['promotions', 'me'] })}
          />
        ))}
      </div>
    </Shell>
  );
}

function CreateForm({
  currency,
  onCreated,
}: {
  currency: string;
  onCreated: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [startsAt, setStartsAt] = useState(toLocal(new Date()));
  const [endsAt, setEndsAt] = useState(toLocal(daysFromNow(7)));
  const [maxPerUser, setMaxPerUser] = useState('1');
  const [maxRedemptions, setMaxRedemptions] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      createMyPromotion({
        title: title.trim(),
        description: description.trim() || undefined,
        code: code.trim() ? code.trim().toUpperCase() : undefined,
        discount_type: discountType,
        discount_value: discountType === 'percent' ? Number(discountValue) : Math.round(Number(discountValue) * 100),
        currency,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        max_per_user: Number(maxPerUser) || 1,
        max_redemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
      }),
    onSuccess: onCreated,
  });

  const valid =
    title.trim().length >= 2 &&
    Number(discountValue) > 0 &&
    (discountType !== 'percent' || Number(discountValue) <= 100) &&
    new Date(startsAt) < new Date(endsAt);

  return (
    <section className="mt-6 rounded-3xl border border-neutral-800 bg-bg-surface p-8">
      <h3 className="text-base font-semibold tracking-tight">New promotion</h3>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Title">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Launch week"
          />
        </Field>
        <Field label="Code (optional, leave blank for auto-applied)">
          <input
            className="input uppercase"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="VIP50"
          />
        </Field>
        <Field label="Discount type">
          <select
            className="input"
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as DiscountType)}
          >
            <option value="percent">Percent off</option>
            <option value="fixed">Fixed amount ({currency})</option>
          </select>
        </Field>
        <Field
          label={
            discountType === 'percent'
              ? 'Percent (1-100)'
              : `Amount in ${currency}`
          }
        >
          <input
            className="input"
            type="number"
            min={0}
            step={discountType === 'percent' ? 1 : 0.01}
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
          />
        </Field>
        <Field label="Starts">
          <input
            className="input"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </Field>
        <Field label="Ends">
          <input
            className="input"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </Field>
        <Field label="Max uses per customer">
          <input
            className="input"
            type="number"
            min={1}
            value={maxPerUser}
            onChange={(e) => setMaxPerUser(e.target.value)}
          />
        </Field>
        <Field label="Total redemption cap (optional)">
          <input
            className="input"
            type="number"
            min={1}
            value={maxRedemptions}
            onChange={(e) => setMaxRedemptions(e.target.value)}
            placeholder="No limit"
          />
        </Field>
      </div>

      <Field label="Description (optional)">
        <textarea
          className="input min-h-[80px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      {mutation.isError && (
        <p className="mt-3 text-sm text-red-400">{describeError(mutation.error)}</p>
      )}

      <button
        onClick={() => mutation.mutate()}
        disabled={!valid || mutation.isPending}
        className="mt-6 w-full rounded-2xl bg-accent py-3 font-medium text-bg disabled:opacity-50"
      >
        {mutation.isPending ? 'Publishing…' : 'Publish'}
      </button>
    </section>
  );
}

function PromoCard({
  promo,
  onChanged,
}: {
  promo: Promotion;
  onChanged: () => void;
}) {
  const [stats, setStats] = useState<PromotionStats | null>(null);
  const isPast = new Date(promo.ends_at).getTime() < Date.now();
  const status = isPast ? 'expired' : promo.status;

  useEffect(() => {
    let cancelled = false;
    getMyPromotionStats(promo.id)
      .then((s) => !cancelled && setStats(s))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [promo.id]);

  const toggle = useMutation({
    mutationFn: () =>
      updateMyPromotion(promo.id, {
        status: promo.status === 'active' ? 'paused' : 'active',
      }),
    onSuccess: onChanged,
  });

  const discount =
    promo.discount_type === 'percent'
      ? `${promo.discount_value}% off`
      : `${formatPrice(promo.discount_value, promo.currency)} off`;

  return (
    <div className="rounded-2xl border border-neutral-800 bg-bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-medium">{promo.title}</h3>
            <StatusPill status={status} />
            {promo.code && (
              <span className="rounded-full bg-neutral-800 px-2 py-0.5 font-mono text-xs text-accent">
                {promo.code}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-neutral-400">
            {discount}
            {promo.code ? ' · code required' : ' · auto-applied'}
            {' · ends '}
            {new Date(promo.ends_at).toLocaleString()}
          </p>
          {promo.description && (
            <p className="mt-2 text-sm text-neutral-400">{promo.description}</p>
          )}
        </div>
        {!isPast && (
          <button
            onClick={() => toggle.mutate()}
            disabled={toggle.isPending}
            className="rounded-xl border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900"
          >
            {promo.status === 'active' ? 'Pause' : 'Resume'}
          </button>
        )}
      </div>
      {stats && (
        <div className="mt-4 flex gap-6 text-xs text-neutral-400">
          <span>
            <span className="text-text">{stats.redemptions}</span> redemption
            {stats.redemptions === 1 ? '' : 's'}
          </span>
          <span>
            <span className="text-text">
              {formatPrice(stats.discount_amount_cents, promo.currency)}
            </span>{' '}
            discounted
          </span>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: 'border-emerald-700 bg-emerald-900/30 text-emerald-300',
    paused: 'border-amber-700 bg-amber-900/30 text-amber-300',
    expired: 'border-neutral-700 bg-neutral-900 text-neutral-400',
  };
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-xs ${styles[status] ?? styles.paused}`}
    >
      {status}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-widest text-neutral-400">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function toLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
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
