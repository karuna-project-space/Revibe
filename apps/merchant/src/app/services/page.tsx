'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  type Service,
  createMyService,
  listMyServices,
  updateMyService,
} from '@/lib/service';
import { useActiveRegion } from '@/lib/use-active-region';

export default function ServicesPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const { active } = useActiveRegion();
  const activeCurrency = active?.currency ?? null;

  const { data: allServices, isLoading } = useQuery({
    queryKey: ['services', 'me'],
    queryFn: listMyServices,
  });

  // Region scoping is client-side here — the backend doesn't filter by
  // currency on this endpoint (yet). When a region is selected we only show
  // services priced in that currency so the catalog matches the chip.
  const services = activeCurrency
    ? allServices?.filter((s) => s.price_currency === activeCurrency)
    : allServices;

  return (
    <Shell
      eyebrow="Catalog"
      title={
        <>
          Your <span className="italic-accent">services</span>
        </>
      }
    >
      <p className="-mt-6 mb-10 max-w-md text-base leading-7 text-cream-muted">
        What you offer. Customers see these and book directly.
      </p>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {services?.length ?? 0} service{(services?.length ?? 0) === 1 ? '' : 's'}
        </h2>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : 'New service'}
        </button>
      </div>

      {showCreate && (
        <CreateForm
          lockedCurrency={activeCurrency}
          onCreated={async () => {
            await qc.invalidateQueries({ queryKey: ['services', 'me'] });
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 space-y-3">
        {isLoading && <p className="text-neutral-400">Loading…</p>}
        {!isLoading && services && services.length === 0 && (
          <p className="text-neutral-400">
            No services yet. Add your first to start taking bookings.
          </p>
        )}
        {services?.map((s) => (
          <ServiceRow
            key={s.id}
            service={s}
            onChanged={() => qc.invalidateQueries({ queryKey: ['services', 'me'] })}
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
  lockedCurrency: string | null;
  onCreated: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState('60');
  const [priceDollars, setPriceDollars] = useState('');
  const [currency, setCurrency] = useState(lockedCurrency ?? 'USD');
  const [requiresConsultation, setRequiresConsultation] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      createMyService({
        name: name.trim(),
        description: description.trim() || undefined,
        duration_minutes: Number(duration) || 60,
        price_amount_cents: Math.round(Number(priceDollars) * 100),
        price_currency: currency,
        requires_consultation: requiresConsultation,
      }),
    onSuccess: onCreated,
  });

  const valid =
    name.trim().length >= 2 &&
    Number(duration) >= 5 &&
    Number(duration) <= 480 &&
    Number(priceDollars) >= 0;

  return (
    <section className="mt-6 rounded-3xl border border-neutral-800 bg-bg-surface p-8">
      <h3 className="text-base font-semibold tracking-tight">New service</h3>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="60-min Swedish massage"
          />
        </Field>
        <Field label="Duration (min)">
          <input
            className="input"
            type="number"
            min={5}
            max={480}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </Field>
        <Field label="Price">
          <input
            className="input"
            type="number"
            min={0}
            step={0.01}
            value={priceDollars}
            onChange={(e) => setPriceDollars(e.target.value)}
            placeholder="80.00"
          />
        </Field>
        <Field
          label={
            lockedCurrency
              ? `Currency (locked to active region)`
              : 'Currency'
          }
        >
          <select
            className="input uppercase disabled:opacity-60"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            disabled={!!lockedCurrency}
          >
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="INR">INR</option>
            <option value="CAD">CAD</option>
            <option value="AUD">AUD</option>
            <option value="SGD">SGD</option>
            <option value="AED">AED</option>
            <option value="JPY">JPY</option>
            <option value="MXN">MXN</option>
            <option value="BRL">BRL</option>
          </select>
        </Field>
      </div>

      <Field label="Description (optional)">
        <textarea
          className="input min-h-[80px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>

      <label className="mt-4 flex items-start gap-2 text-sm text-neutral-300">
        <input
          type="checkbox"
          className="mt-1"
          checked={requiresConsultation}
          onChange={(e) => setRequiresConsultation(e.target.checked)}
        />
        <span>
          <strong className="text-text">Requires consultation</strong>{' '}
          <span className="text-neutral-400">
            — clinical/aesthetic procedures (Botox, lasers, peels). Customers
            are told they&apos;ll need a separate consultation visit first.
          </span>
        </span>
      </label>

      {mutation.isError && (
        <p className="mt-3 text-sm text-red-400">{describeError(mutation.error)}</p>
      )}

      <button
        onClick={() => mutation.mutate()}
        disabled={!valid || mutation.isPending}
        className="mt-6 w-full rounded-2xl bg-accent py-3 font-medium text-bg disabled:opacity-50"
      >
        {mutation.isPending ? 'Saving…' : 'Add service'}
      </button>
    </section>
  );
}

function ServiceRow({
  service,
  onChanged,
}: {
  service: Service;
  onChanged: () => void;
}) {
  const toggleActive = useMutation({
    mutationFn: () =>
      updateMyService(service.id, { is_active: !service.is_active }),
    onSuccess: onChanged,
  });

  const price = `${(service.price_amount_cents / 100).toFixed(2)} ${service.price_currency}`;

  return (
    <div className="rounded-2xl border border-neutral-800 bg-bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-medium">{service.name}</h3>
            {service.requires_consultation && (
              <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs text-accent">
                Consultation
              </span>
            )}
            {!service.is_active && (
              <span className="rounded-full border border-neutral-700 bg-neutral-900 px-2 py-0.5 text-xs text-neutral-400">
                Inactive
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-neutral-400">
            {service.duration_minutes} min · {price}
          </p>
          {service.description && (
            <p className="mt-2 text-sm text-neutral-400">{service.description}</p>
          )}
        </div>
        <button
          onClick={() => toggleActive.mutate()}
          disabled={toggleActive.isPending}
          className="rounded-xl border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-900"
        >
          {service.is_active ? 'Deactivate' : 'Activate'}
        </button>
      </div>
    </div>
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

function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (typeof err.body === 'object' && err.body && 'detail' in err.body) {
      return String((err.body as { detail: unknown }).detail);
    }
    return `Error ${err.status}`;
  }
  return 'Something went wrong';
}
