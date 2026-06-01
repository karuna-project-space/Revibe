'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/region';
import {
  type BillingPeriod,
  BILLING_LABEL,
  type SubscriptionPlan,
  createMyPlan,
  listMyPlans,
  updateMyPlan,
} from '@/lib/subscription';
import { useActiveRegion } from '@/lib/use-active-region';

export default function PlansPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const { active } = useActiveRegion();
  const activeCurrency = active?.currency ?? 'USD';

  const { data: allPlans, isLoading } = useQuery({
    queryKey: ['plans', 'me'],
    queryFn: listMyPlans,
  });

  // Same client-side currency scoping pattern as services + promotions.
  const plans = active
    ? allPlans?.filter((p) => p.price_currency === active.currency)
    : allPlans;

  return (
    <Shell
      eyebrow="Memberships"
      title={
        <>
          Subscription <span className="italic-accent">plans</span>
        </>
      }
    >
      <p className="-mt-6 mb-10 max-w-md text-base leading-7 text-cream-muted">
        Recurring memberships for your business. Customers pick a plan and
        get billed each cycle — make at least one active to take subscribers.
      </p>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {plans?.length ?? 0} plan{(plans?.length ?? 0) === 1 ? '' : 's'}
          {active && (
            <span className="ml-2 text-xs font-normal text-cream-dim">
              in {active.currency}
            </span>
          )}
        </h2>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : 'New plan'}
        </button>
      </div>

      {showCreate && (
        <CreateForm
          lockedCurrency={activeCurrency}
          onCreated={async () => {
            await qc.invalidateQueries({ queryKey: ['plans', 'me'] });
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 space-y-3">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!plans || plans.length === 0) && (
          <p
            className="rounded-2xl border border-dashed border-bg-muted p-8 text-center text-cream-dim"
            style={{
              fontFamily: 'var(--font-inter)',
              fontStyle: 'italic',
            }}
          >
            No plans in {activeCurrency} yet. Add one to start taking subscribers.
          </p>
        )}
        {plans?.map((p) => (
          <PlanRow
            key={p.id}
            plan={p}
            onChanged={() =>
              qc.invalidateQueries({ queryKey: ['plans', 'me'] })
            }
          />
        ))}
      </div>
    </Shell>
  );
}

function CreateForm({
  lockedCurrency,
  onCreated,
}: {
  lockedCurrency: string;
  onCreated: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [perks, setPerks] = useState('');
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [priceMajor, setPriceMajor] = useState('');
  const [maxVisits, setMaxVisits] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      createMyPlan({
        name: name.trim(),
        description: description.trim() || undefined,
        perks: perks.trim() || undefined,
        billing_period: period,
        price_amount_cents: Math.round(Number(priceMajor) * 100),
        price_currency: lockedCurrency,
        max_concurrent_visits: maxVisits ? Number(maxVisits) : undefined,
        is_active: true,
      }),
    onSuccess: async () => {
      setError(null);
      await onCreated();
    },
    onError: (e) => {
      setError(
        e instanceof ApiError && typeof e.body === 'object' && e.body && 'detail' in e.body
          ? String((e.body as { detail: unknown }).detail)
          : 'Could not create plan',
      );
    },
  });

  const valid = name.trim().length >= 2 && Number(priceMajor) > 0;

  return (
    <section className="mt-6 rounded-3xl border border-bg-muted bg-bg-surface p-7">
      <h3 className="text-base font-semibold text-cream">New plan</h3>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Basic"
          />
        </Field>
        <Field label="Billing period">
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
        <Field label={`Price (${lockedCurrency})`}>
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
        <Field label="Max visits per period (optional)">
          <input
            type="number"
            min={1}
            className="input"
            value={maxVisits}
            onChange={(e) => setMaxVisits(e.target.value)}
            placeholder="Unlimited"
          />
        </Field>
      </div>
      <Field label="Description (optional)">
        <textarea
          className="input min-h-[60px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short positioning line shown under the plan name."
        />
      </Field>
      <Field label="Perks (one per line)">
        <textarea
          className="input min-h-[80px]"
          value={perks}
          onChange={(e) => setPerks(e.target.value)}
          placeholder={'Floor access\n2 group classes / week\nSauna + steam'}
        />
      </Field>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      <button
        onClick={() => create.mutate()}
        disabled={!valid || create.isPending}
        className="mt-5 rounded-2xl bg-accent px-6 py-3 text-sm font-medium text-bg disabled:opacity-50"
      >
        {create.isPending ? 'Publishing…' : 'Publish plan'}
      </button>
    </section>
  );
}

function PlanRow({
  plan,
  onChanged,
}: {
  plan: SubscriptionPlan;
  onChanged: () => void;
}) {
  const toggle = useMutation({
    mutationFn: () => updateMyPlan(plan.id, { is_active: !plan.is_active }),
    onSuccess: onChanged,
  });
  const perks = plan.perks
    ? plan.perks
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  return (
    <div
      className={`rounded-3xl border p-6 ${
        plan.is_active
          ? 'border-bg-muted bg-bg-surface'
          : 'border-bg-muted/50 bg-bg-surface/50 opacity-70'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3
              className="text-xl text-cream"
              style={{ fontFamily: 'var(--font-inter)' }}
            >
              {plan.name}
            </h3>
            {!plan.is_active && (
              <span className="rounded-full border border-bg-muted px-2 py-0.5 text-[10px] uppercase tracking-widest text-cream-dim">
                Paused
              </span>
            )}
          </div>
          {plan.description && (
            <p className="mt-1 text-sm text-cream-muted">{plan.description}</p>
          )}
          {perks.length > 0 && (
            <ul className="mt-3 space-y-1">
              {perks.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-cream-muted">
                  <span className="mt-0.5 text-accent">✓</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          )}
          {plan.max_concurrent_visits && (
            <p className="mt-2 text-xs text-cream-dim">
              Up to {plan.max_concurrent_visits} visits / period
            </p>
          )}
        </div>
        <div className="text-right">
          <p
            className="text-3xl text-cream"
            style={{ fontFamily: 'var(--font-inter)', fontWeight: 700 }}
          >
            {formatPrice(plan.price_amount_cents, plan.price_currency)}
          </p>
          <p className="text-xs text-cream-dim">
            {BILLING_LABEL[plan.billing_period]}
          </p>
        </div>
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button
          onClick={() => toggle.mutate()}
          disabled={toggle.isPending}
          className="rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted hover:border-cream-muted hover:text-cream"
        >
          {plan.is_active ? 'Pause' : 'Resume'}
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mb-3 block">
      <span className="text-xs uppercase tracking-widest text-cream-muted">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
