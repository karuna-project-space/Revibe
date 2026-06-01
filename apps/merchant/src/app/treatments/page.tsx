'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/region';
import { type Service, listMyServices } from '@/lib/service';
import {
  type TreatmentPackage,
  type TreatmentPackageInput,
  createTreatmentPackage,
  deleteTreatmentPackage,
  listMyTreatmentPackages,
  updateTreatmentPackage,
} from '@/lib/treatment';
import { useActiveRegion } from '@/lib/use-active-region';

const errMsg = (e: unknown, fallback: string) =>
  e instanceof ApiError &&
  typeof e.body === 'object' &&
  e.body &&
  'detail' in e.body
    ? String((e.body as { detail: unknown }).detail)
    : fallback;

export default function TreatmentsPage() {
  const qc = useQueryClient();
  const { active } = useActiveRegion();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: allPackages, isLoading } = useQuery({
    queryKey: ['treatment-packages'],
    queryFn: listMyTreatmentPackages,
  });
  const { data: services } = useQuery({
    queryKey: ['services', 'me'],
    queryFn: listMyServices,
  });

  // Currency-scoped to the active region, like the rest of the portal.
  const packages = active
    ? allPackages?.filter((p) => p.price_currency === active.currency)
    : allPackages;

  const serviceName = (id: string) =>
    services?.find((s) => s.id === id)?.name ?? 'Treatment';

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ['treatment-packages'] });

  return (
    <Shell
      eyebrow="Catalog"
      title={
        <>
          Treatment <span className="italic-accent">packages</span>
        </>
      }
    >
      <p className="-mt-6 mb-8 max-w-lg text-base leading-7 text-cream-muted">
        Sell prepaid courses of a treatment — e.g. &ldquo;6× Laser Therapy&rdquo;.
        Patients buy once and redeem a session each time they book that
        treatment; cancellations return the session.
      </p>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {packages?.length ?? 0} package{(packages?.length ?? 0) === 1 ? '' : 's'}
          {active && (
            <span className="ml-2 text-sm font-normal text-cream-dim">
              in {active.currency}
            </span>
          )}
        </h2>
        <button
          onClick={() => {
            setEditingId(null);
            setShowCreate((v) => !v);
          }}
          disabled={!services || services.length === 0}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg disabled:opacity-50"
        >
          {showCreate ? 'Cancel' : '+ New package'}
        </button>
      </div>

      {(!services || services.length === 0) && !isLoading && (
        <p className="mt-4 text-sm text-amber-300">
          Add at least one service first — a package is a course of one
          treatment.
        </p>
      )}

      {showCreate && services && (
        <PackageForm
          services={services}
          onSaved={async () => {
            await invalidate();
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!packages || packages.length === 0) && (
          <div className="md:col-span-2">
            <EmptyState
              icon={
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2v6M12 16v6M2 12h6M16 12h6" />
                  <circle cx="12" cy="12" r="4" />
                </svg>
              }
              title="Sell prepaid courses"
              description={
                <>
                  No treatment packages{active ? ` in ${active.currency}` : ''} yet. Bundle
                  a course (e.g. 6&times; Laser Therapy) — patients buy once and
                  redeem a session per booking.
                </>
              }
            />
          </div>
        )}
        {packages?.map((p) =>
          editingId === p.id && services ? (
            <PackageForm
              key={p.id}
              initial={p}
              services={services}
              onSaved={() => {
                invalidate();
                setEditingId(null);
              }}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <PackageCard
              key={p.id}
              pkg={p}
              serviceName={serviceName(p.service_id)}
              onEdit={() => setEditingId(p.id)}
              onChanged={invalidate}
            />
          ),
        )}
      </div>
    </Shell>
  );
}

function PackageForm({
  initial,
  services,
  onSaved,
  onCancel,
}: {
  initial?: TreatmentPackage;
  services: Service[];
  onSaved: () => Promise<void> | void;
  onCancel?: () => void;
}) {
  const { active } = useActiveRegion();
  const [serviceId, setServiceId] = useState(
    initial?.service_id ?? services[0]?.id ?? '',
  );
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [sessions, setSessions] = useState(
    String(initial?.session_count ?? 6),
  );
  const [price, setPrice] = useState(
    initial ? String(initial.price_amount_cents / 100) : '',
  );
  const [validity, setValidity] = useState(
    String(initial?.validity_days ?? 180),
  );
  const currency = initial?.price_currency ?? active?.currency ?? 'USD';
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const payload: TreatmentPackageInput = {
        service_id: serviceId,
        name: name.trim(),
        description: description.trim() || undefined,
        session_count: Number(sessions),
        price_amount_cents: Math.round(Number(price) * 100),
        price_currency: currency,
        validity_days: Number(validity),
      };
      return initial
        ? updateTreatmentPackage(initial.id, payload)
        : createTreatmentPackage(payload);
    },
    onSuccess: async () => {
      setError(null);
      await onSaved();
    },
    onError: (e) => setError(errMsg(e, 'Could not save package')),
  });

  const valid =
    serviceId && name.trim().length >= 2 && Number(sessions) >= 1 && Number(price) > 0;

  return (
    <section className="mt-6 rounded-3xl border border-bg-muted bg-bg-surface p-7 md:col-span-2">
      <h3 className="text-base font-semibold text-cream">
        {initial ? 'Edit package' : 'New treatment package'}
      </h3>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Treatment">
          <select
            className="input"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value)}
            disabled={!!initial}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Package name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Laser Course — 6 sessions"
          />
        </Field>
        <Field label="Sessions">
          <input
            type="number"
            min={1}
            className="input"
            value={sessions}
            onChange={(e) => setSessions(e.target.value)}
          />
        </Field>
        <Field label={`Price (${currency})`}>
          <input
            type="number"
            min={0}
            step="0.01"
            className="input"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="1200"
          />
        </Field>
        <Field label="Validity (days)">
          <input
            type="number"
            min={1}
            className="input"
            value={validity}
            onChange={(e) => setValidity(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Description (optional)">
        <textarea
          className="input min-h-[56px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What the course covers."
        />
      </Field>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button
          onClick={() => save.mutate()}
          disabled={!valid || save.isPending}
          className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : initial ? 'Save changes' : 'Create package'}
        </button>
        {onCancel && (
          <button
            onClick={onCancel}
            className="rounded-2xl border border-bg-muted px-5 py-2.5 text-sm text-cream-muted"
          >
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}

function PackageCard({
  pkg,
  serviceName,
  onEdit,
  onChanged,
}: {
  pkg: TreatmentPackage;
  serviceName: string;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const remove = useMutation({
    mutationFn: () => deleteTreatmentPackage(pkg.id),
    onSuccess: onChanged,
  });

  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-6">
      <div className="flex items-start justify-between">
        <div>
          <h3
            className="text-xl text-cream"
            style={{ fontFamily: 'var(--font-inter)' }}
          >
            {pkg.name}
          </h3>
          <p className="mt-0.5 text-xs text-accent">{serviceName}</p>
        </div>
        <span className="text-lg text-accent">
          {formatPrice(pkg.price_amount_cents, pkg.price_currency)}
        </span>
      </div>
      <p className="mt-1 text-xs text-cream-dim">
        {pkg.session_count} sessions · valid {pkg.validity_days} days
        {!pkg.is_active && ' · inactive'}
      </p>
      {pkg.description && (
        <p className="mt-3 text-sm text-cream-muted">{pkg.description}</p>
      )}
      <div className="mt-4 flex gap-2">
        <button onClick={onEdit} className="chip-btn">
          Edit
        </button>
        <button
          onClick={() => {
            if (confirm(`Delete "${pkg.name}"?`)) remove.mutate();
          }}
          disabled={remove.isPending}
          className="chip-btn hover:border-red-500/50 hover:text-red-400"
        >
          Delete
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-3 block">
      <span className="text-xs uppercase tracking-widest text-cream-muted">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
