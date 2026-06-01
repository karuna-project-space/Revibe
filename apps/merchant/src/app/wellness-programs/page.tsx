'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/region';
import { type Service, listMyServices } from '@/lib/service';
import { useActiveRegion } from '@/lib/use-active-region';
import {
  type WellnessProgram,
  type WellnessProgramInput,
  type WellnessProgramItemInput,
  createWellnessProgram,
  deleteWellnessProgram,
  listMyWellnessPrograms,
  replaceWellnessProgramItems,
  updateWellnessProgram,
} from '@/lib/wellness-program';

const errMsg = (e: unknown, fallback: string) =>
  e instanceof ApiError &&
  typeof e.body === 'object' &&
  e.body &&
  'detail' in e.body
    ? String((e.body as { detail: unknown }).detail)
    : fallback;

export default function WellnessProgramsPage() {
  const qc = useQueryClient();
  const { active } = useActiveRegion();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: allPrograms, isLoading } = useQuery({
    queryKey: ['wellness-programs'],
    queryFn: listMyWellnessPrograms,
  });
  const { data: services } = useQuery({
    queryKey: ['services', 'me'],
    queryFn: listMyServices,
  });

  // Currency-scoped to the active region, like Plans + Treatments.
  const programs = active
    ? allPrograms?.filter((p) => p.price_currency === active.currency)
    : allPrograms;

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ['wellness-programs'] });

  return (
    <Shell
      eyebrow="Catalog"
      title={
        <>
          Wellness <span className="italic-accent">programs</span>
        </>
      }
    >
      <p className="-mt-6 mb-8 max-w-lg text-base leading-7 text-cream-muted">
        Bundle several services into a single offering — e.g. a Detox program
        with 2 massages + a colonic + a nutrition consult. One purchase, one
        validity window, separate credit pools per included service.
      </p>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {programs?.length ?? 0} program{(programs?.length ?? 0) === 1 ? '' : 's'}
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
          {showCreate ? 'Cancel' : '+ New program'}
        </button>
      </div>

      {(!services || services.length === 0) && !isLoading && (
        <p className="mt-4 text-sm text-amber-300">
          Add at least one service first — a program bundles existing services.
        </p>
      )}

      {showCreate && services && (
        <ProgramForm
          services={services}
          onSaved={async () => {
            await invalidate();
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 space-y-4">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!programs || programs.length === 0) && (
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
                <path d="M12 2 4 6v6c0 5 4 9 8 10 4-1 8-5 8-10V6l-8-4Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            }
            title="Bundle services into a journey"
            description={
              active
                ? `No programs in ${active.currency} yet. Try a "Reset & Restore" or "Holistic Detox" — patients buy once and redeem each session.`
                : 'Create a program — patients buy once and redeem each session.'
            }
          />
        )}
        {programs?.map((p) =>
          editingId === p.id && services ? (
            <ProgramForm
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
            <ProgramCard
              key={p.id}
              program={p}
              onEdit={() => setEditingId(p.id)}
              onChanged={invalidate}
            />
          ),
        )}
      </div>
    </Shell>
  );
}

function ProgramForm({
  initial,
  services,
  onSaved,
  onCancel,
}: {
  initial?: WellnessProgram;
  services: Service[];
  onSaved: () => Promise<void> | void;
  onCancel?: () => void;
}) {
  const { active } = useActiveRegion();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [price, setPrice] = useState(
    initial ? String(initial.price_amount_cents / 100) : '',
  );
  const [validity, setValidity] = useState(
    String(initial?.validity_days ?? 60),
  );
  const [items, setItems] = useState<WellnessProgramItemInput[]>(
    initial?.items.length
      ? initial.items.map((i) => ({
          service_id: i.service_id,
          quantity: i.quantity,
        }))
      : [{ service_id: services[0]?.id ?? '', quantity: 1 }],
  );
  const currency = initial?.price_currency ?? active?.currency ?? 'USD';
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const payload: WellnessProgramInput = {
        name: name.trim(),
        description: description.trim() || undefined,
        price_amount_cents: Math.round(Number(price) * 100),
        price_currency: currency,
        validity_days: Number(validity),
      };
      const prog = initial
        ? await updateWellnessProgram(initial.id, payload)
        : await createWellnessProgram(payload);
      const cleanItems = items.filter(
        (it) => it.service_id && it.quantity >= 1,
      );
      await replaceWellnessProgramItems(prog.id, cleanItems);
      return prog;
    },
    onSuccess: async () => {
      setError(null);
      await onSaved();
    },
    onError: (e) => setError(errMsg(e, 'Could not save program')),
  });

  const valid =
    name.trim().length >= 2 &&
    Number(price) > 0 &&
    items.length > 0 &&
    items.every((it) => it.service_id && it.quantity >= 1);

  return (
    <section className="rounded-3xl border border-bg-muted bg-bg-surface p-7">
      <h3 className="text-base font-semibold text-cream">
        {initial ? 'Edit program' : 'New wellness program'}
      </h3>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Reset & Restore"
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
            placeholder="350"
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
          placeholder="What the program covers."
        />
      </Field>

      <p className="mt-4 text-[11px] uppercase tracking-widest text-cream-dim">
        Included services
      </p>
      <div className="mt-3 space-y-2">
        {items.map((it, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <select
              className="input flex-1"
              value={it.service_id}
              onChange={(e) =>
                setItems((arr) =>
                  arr.map((x, i) =>
                    i === idx ? { ...x, service_id: e.target.value } : x,
                  ),
                )
              }
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={50}
              className="input max-w-[90px]"
              value={it.quantity}
              onChange={(e) =>
                setItems((arr) =>
                  arr.map((x, i) =>
                    i === idx ? { ...x, quantity: Number(e.target.value) } : x,
                  ),
                )
              }
            />
            <button
              onClick={() => setItems((arr) => arr.filter((_, i) => i !== idx))}
              className="text-xs text-cream-dim hover:text-terracotta-soft"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button
        onClick={() =>
          setItems((arr) => [
            ...arr,
            { service_id: services[0]?.id ?? '', quantity: 1 },
          ])
        }
        className="mt-2 text-xs text-accent hover:underline"
      >
        + Add service
      </button>

      {error && <p className="mt-3 text-sm text-terracotta-soft">{error}</p>}

      <div className="mt-5 flex gap-2">
        <button
          onClick={() => save.mutate()}
          disabled={!valid || save.isPending}
          className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : initial ? 'Save changes' : 'Create program'}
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

function ProgramCard({
  program,
  onEdit,
  onChanged,
}: {
  program: WellnessProgram;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const remove = useMutation({
    mutationFn: () => deleteWellnessProgram(program.id),
    onSuccess: onChanged,
  });

  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-6">
      <div className="flex items-start justify-between">
        <div className="flex-1 pr-3">
          <h3
            className="text-xl text-cream"
            style={{ fontFamily: 'var(--font-fraunces)' }}
          >
            {program.name}
          </h3>
          {program.description && (
            <p className="mt-2 text-sm text-cream-muted">{program.description}</p>
          )}
        </div>
        <span className="text-lg text-accent">
          {formatPrice(program.price_amount_cents, program.price_currency)}
        </span>
      </div>
      <p className="mt-2 text-xs text-cream-dim">
        Valid {program.validity_days} days
        {!program.is_active && ' · inactive'}
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {program.items.map((it) => (
          <li
            key={it.id}
            className="rounded-full bg-bg-elevated px-3 py-1 text-xs text-cream-muted"
          >
            {it.quantity}× {it.service_name ?? 'Service'}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        <button onClick={onEdit} className="chip-btn">
          Edit
        </button>
        <button
          onClick={() => {
            if (confirm(`Delete "${program.name}"?`)) remove.mutate();
          }}
          disabled={remove.isPending}
          className="chip-btn hover:border-terracotta/50 hover:text-terracotta-soft"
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
      <span className="text-xs uppercase tracking-widest text-cream-dim">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
