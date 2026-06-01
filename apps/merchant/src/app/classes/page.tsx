'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  CLASS_TYPE_LABELS,
  type ClassPackage,
  type ClassPackageInput,
  type ClassTemplate,
  type ClassTemplateInput,
  type ClassType,
  DAY_LABELS,
  type ScheduleRuleInput,
  cancelSession,
  createClassPackage,
  createClassTemplate,
  deleteClassPackage,
  deleteClassTemplate,
  formatRule,
  generateSessions,
  getSessionRoster,
  listMyClassPackages,
  listMyClassTemplates,
  listMySessions,
  replaceSchedule,
  updateClassPackage,
  updateClassTemplate,
} from '@/lib/classes';
import { formatPrice } from '@/lib/region';
import { listMyStaff } from '@/lib/staff';
import { useActiveRegion } from '@/lib/use-active-region';

const errMsg = (e: unknown, fallback: string) =>
  e instanceof ApiError &&
  typeof e.body === 'object' &&
  e.body &&
  'detail' in e.body
    ? String((e.body as { detail: unknown }).detail)
    : fallback;

export default function ClassesPage() {
  const [view, setView] = useState<'classes' | 'packages'>('classes');

  return (
    <Shell
      eyebrow="Catalog"
      title={
        <>
          Classes &amp; <span className="italic-accent">packages</span>
        </>
      }
    >
      <p className="-mt-6 mb-8 max-w-lg text-base leading-7 text-cream-muted">
        Run group classes — yoga, meditation, retreats, corporate sessions.
        Set a weekly schedule, generate dated sessions, and sell credit packs
        members redeem to attend.
      </p>

      <div className="mb-8 inline-flex rounded-full border border-bg-muted p-1">
        {(['classes', 'packages'] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`rounded-full px-5 py-2 text-sm capitalize transition ${
              view === v ? 'bg-accent text-bg' : 'text-cream-muted hover:text-cream'
            }`}
          >
            {v}
          </button>
        ))}
      </div>

      {view === 'classes' ? <ClassesSection /> : <PackagesSection />}
    </Shell>
  );
}

// ============================================================
// Classes (templates)
// ============================================================

function ClassesSection() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: templates, isLoading } = useQuery({
    queryKey: ['class-templates'],
    queryFn: listMyClassTemplates,
  });
  const { data: staff } = useQuery({ queryKey: ['staff', 'me'], queryFn: listMyStaff });

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ['class-templates'] });

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {templates?.length ?? 0} class{(templates?.length ?? 0) === 1 ? '' : 'es'}
        </h2>
        <button
          onClick={() => {
            setEditingId(null);
            setShowCreate((v) => !v);
          }}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : '+ New class'}
        </button>
      </div>

      {showCreate && (
        <TemplateForm
          staff={staff ?? []}
          onSaved={async () => {
            await invalidate();
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 space-y-4">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!templates || templates.length === 0) && (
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
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M3 9h18M8 3v4M16 3v4" />
                <circle cx="8" cy="14" r="1" />
                <circle cx="12" cy="14" r="1" />
                <circle cx="16" cy="14" r="1" />
              </svg>
            }
            title="Schedule your first class"
            description="Create a class, set its weekly schedule, then generate sessions for members to book."
          />
        )}
        {templates?.map((t) => (
          <TemplateCard
            key={t.id}
            template={t}
            staff={staff ?? []}
            editing={editingId === t.id}
            onEditStart={() => setEditingId(t.id)}
            onEditEnd={() => setEditingId(null)}
            onChanged={invalidate}
          />
        ))}
      </div>
    </>
  );
}

const CLASS_TYPES: ClassType[] = [
  'yoga_class',
  'meditation',
  'retreat',
  'corporate',
];

function TemplateForm({
  initial,
  staff,
  onSaved,
  onCancel,
}: {
  initial?: ClassTemplate;
  staff: { id: string; name: string }[];
  onSaved: () => Promise<void> | void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [classType, setClassType] = useState<ClassType>(
    initial?.class_type ?? 'yoga_class',
  );
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? 20));
  const [duration, setDuration] = useState(
    String(initial?.duration_minutes ?? 60),
  );
  const [creditCost, setCreditCost] = useState(String(initial?.credit_cost ?? 1));
  const [instructor, setInstructor] = useState(
    initial?.instructor_staff_id ?? '',
  );
  const [membershipEligible, setMembershipEligible] = useState(
    initial?.membership_eligible ?? true,
  );
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const payload: ClassTemplateInput = {
        title: title.trim(),
        description: description.trim() || undefined,
        class_type: classType,
        capacity: Number(capacity),
        duration_minutes: Number(duration),
        credit_cost: Number(creditCost),
        instructor_staff_id: instructor || null,
        membership_eligible: membershipEligible,
      };
      return initial
        ? updateClassTemplate(initial.id, payload)
        : createClassTemplate(payload);
    },
    onSuccess: async () => {
      setError(null);
      await onSaved();
    },
    onError: (e) => setError(errMsg(e, 'Could not save class')),
  });

  const valid = title.trim().length >= 2;

  return (
    <section className="mt-6 rounded-3xl border border-bg-muted bg-bg-surface p-7">
      <h3 className="text-base font-semibold text-cream">
        {initial ? 'Edit class' : 'New class'}
      </h3>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Title">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Vinyasa Flow"
          />
        </Field>
        <Field label="Type">
          <select
            className="input"
            value={classType}
            onChange={(e) => setClassType(e.target.value as ClassType)}
          >
            {CLASS_TYPES.map((t) => (
              <option key={t} value={t}>
                {CLASS_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Capacity">
          <input
            type="number"
            min={1}
            className="input"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </Field>
        <Field label="Duration (minutes)">
          <input
            type="number"
            min={5}
            className="input"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </Field>
        <Field label="Credits per booking">
          <input
            type="number"
            min={0}
            className="input"
            value={creditCost}
            onChange={(e) => setCreditCost(e.target.value)}
          />
        </Field>
        <Field label="Instructor (optional)">
          <select
            className="input"
            value={instructor}
            onChange={(e) => setInstructor(e.target.value)}
          >
            <option value="">— None —</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Description (optional)">
        <textarea
          className="input min-h-[64px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What to expect, level, what to bring."
        />
      </Field>
      <label className="mt-1 flex items-center gap-2 text-sm text-cream-muted">
        <input
          type="checkbox"
          checked={membershipEligible}
          onChange={(e) => setMembershipEligible(e.target.checked)}
        />
        Active members can attend without spending credits
      </label>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button
          onClick={() => save.mutate()}
          disabled={!valid || save.isPending}
          className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : initial ? 'Save changes' : 'Create class'}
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

function TemplateCard({
  template,
  staff,
  editing,
  onEditStart,
  onEditEnd,
  onChanged,
}: {
  template: ClassTemplate;
  staff: { id: string; name: string }[];
  editing: boolean;
  onEditStart: () => void;
  onEditEnd: () => void;
  onChanged: () => void;
}) {
  const [panel, setPanel] = useState<'schedule' | 'sessions' | null>(null);

  const remove = useMutation({
    mutationFn: () => deleteClassTemplate(template.id),
    onSuccess: onChanged,
  });

  if (editing) {
    return (
      <TemplateForm
        initial={template}
        staff={staff}
        onSaved={() => {
          onChanged();
          onEditEnd();
        }}
        onCancel={onEditEnd}
      />
    );
  }

  const instructorName = staff.find((s) => s.id === template.instructor_staff_id)?.name;

  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3
              className="text-xl text-cream"
              style={{ fontFamily: 'var(--font-inter)' }}
            >
              {template.title}
            </h3>
            <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-[11px] text-accent">
              {CLASS_TYPE_LABELS[template.class_type]}
            </span>
            {!template.is_active && (
              <span className="rounded-full bg-bg-elevated px-2.5 py-0.5 text-[11px] text-cream-dim">
                Inactive
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-cream-dim">
            Cap {template.capacity} · {template.duration_minutes} min ·{' '}
            {template.credit_cost} credit
            {template.credit_cost === 1 ? '' : 's'}
            {instructorName && ` · ${instructorName}`}
            {template.membership_eligible && ' · members free'}
          </p>
          {template.description && (
            <p className="mt-3 text-sm text-cream-muted">{template.description}</p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {template.schedule.length === 0 ? (
              <span className="text-xs text-cream-dim">No schedule set</span>
            ) : (
              template.schedule.map((r) => (
                <span
                  key={r.id}
                  className="rounded-full border border-bg-muted px-2.5 py-1 text-xs text-cream-muted"
                >
                  {formatRule(r)}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={onEditStart} className="chip-btn">
            Edit
          </button>
          <button
            onClick={() => setPanel(panel === 'schedule' ? null : 'schedule')}
            className="chip-btn"
          >
            Schedule
          </button>
          <button
            onClick={() => setPanel(panel === 'sessions' ? null : 'sessions')}
            className="chip-btn"
          >
            Sessions
          </button>
          <button
            onClick={() => {
              if (confirm(`Delete "${template.title}"? Future sessions stop showing.`)) {
                remove.mutate();
              }
            }}
            disabled={remove.isPending}
            className="chip-btn hover:border-red-500/50 hover:text-red-400"
          >
            Delete
          </button>
        </div>
      </div>

      {panel === 'schedule' && (
        <ScheduleEditor template={template} onSaved={onChanged} />
      )}
      {panel === 'sessions' && <SessionsPanel template={template} />}
    </div>
  );
}

function ScheduleEditor({
  template,
  onSaved,
}: {
  template: ClassTemplate;
  onSaved: () => void;
}) {
  const [rows, setRows] = useState<ScheduleRuleInput[]>(
    template.schedule.length
      ? template.schedule.map((r) => ({
          day_of_week: r.day_of_week,
          start_time: r.start_time.slice(0, 5),
        }))
      : [{ day_of_week: 0, start_time: '18:00' }],
  );
  const [weeks, setWeeks] = useState('4');
  const [msg, setMsg] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      replaceSchedule(
        template.id,
        rows.map((r) => ({ ...r, start_time: `${r.start_time}:00` })),
      ),
    onSuccess: () => {
      setMsg('Schedule saved. Generate sessions to publish dates.');
      onSaved();
    },
    onError: (e) => setMsg(errMsg(e, 'Could not save schedule')),
  });

  const gen = useMutation({
    mutationFn: () => generateSessions(template.id, Number(weeks)),
    onSuccess: (sessions) => {
      setMsg(`Generated ${sessions.length} new session(s).`);
      onSaved();
    },
    onError: (e) => setMsg(errMsg(e, 'Could not generate sessions')),
  });

  return (
    <div className="mt-5 border-t border-bg-muted pt-4">
      <p className="mb-3 text-[10px] uppercase tracking-widest text-cream-dim">
        Weekly schedule (times are UTC)
      </p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <select
              className="input max-w-[120px]"
              value={r.day_of_week}
              onChange={(e) =>
                setRows((rs) =>
                  rs.map((x, j) =>
                    j === i ? { ...x, day_of_week: Number(e.target.value) } : x,
                  ),
                )
              }
            >
              {DAY_LABELS.map((d, idx) => (
                <option key={idx} value={idx}>
                  {d}
                </option>
              ))}
            </select>
            <input
              type="time"
              className="input max-w-[140px]"
              value={r.start_time}
              onChange={(e) =>
                setRows((rs) =>
                  rs.map((x, j) =>
                    j === i ? { ...x, start_time: e.target.value } : x,
                  ),
                )
              }
            />
            <button
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              className="text-xs text-cream-dim hover:text-red-400"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <button
        onClick={() =>
          setRows((rs) => [...rs, { day_of_week: 0, start_time: '18:00' }])
        }
        className="mt-2 text-xs text-accent hover:underline"
      >
        + Add slot
      </button>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-bg disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : 'Save schedule'}
        </button>
        <span className="text-cream-dim">·</span>
        <span className="text-xs text-cream-muted">Generate</span>
        <input
          type="number"
          min={1}
          max={12}
          className="input max-w-[64px]"
          value={weeks}
          onChange={(e) => setWeeks(e.target.value)}
        />
        <span className="text-xs text-cream-muted">weeks ahead</span>
        <button
          onClick={() => gen.mutate()}
          disabled={gen.isPending}
          className="rounded-full border border-bg-muted px-4 py-2 text-xs text-cream-muted hover:border-cream-muted hover:text-cream disabled:opacity-50"
        >
          {gen.isPending ? 'Generating…' : 'Generate sessions'}
        </button>
      </div>
      {msg && <p className="mt-2 text-xs text-accent">{msg}</p>}
    </div>
  );
}

function SessionsPanel({ template }: { template: ClassTemplate }) {
  const qc = useQueryClient();
  const { data: sessions, isLoading } = useQuery({
    queryKey: ['class-sessions', template.id],
    queryFn: () => listMySessions(template.id),
  });
  const [openRoster, setOpenRoster] = useState<string | null>(null);

  const cancel = useMutation({
    mutationFn: (id: string) => cancelSession(id),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['class-sessions', template.id] }),
  });

  return (
    <div className="mt-5 border-t border-bg-muted pt-4">
      <p className="mb-3 text-[10px] uppercase tracking-widest text-cream-dim">
        Upcoming sessions
      </p>
      {isLoading && <p className="text-xs text-cream-muted">Loading…</p>}
      {!isLoading && (!sessions || sessions.length === 0) && (
        <p className="text-xs text-cream-dim">
          No upcoming sessions. Set a schedule and generate them.
        </p>
      )}
      <ul className="space-y-2">
        {sessions?.map((s) => (
          <li key={s.id} className="rounded-2xl bg-bg-elevated/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm text-cream">
                  {new Date(s.starts_at).toLocaleString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: 'UTC',
                  })}{' '}
                  <span className="text-cream-dim">UTC</span>
                </p>
                <p className="text-xs text-cream-dim">
                  {s.booked_count}/{s.capacity} booked · {s.seats_left} seat
                  {s.seats_left === 1 ? '' : 's'} left
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    setOpenRoster(openRoster === s.id ? null : s.id)
                  }
                  className="chip-btn"
                >
                  Roster
                </button>
                <button
                  onClick={() => {
                    if (confirm('Cancel this session? Credits are refunded.')) {
                      cancel.mutate(s.id);
                    }
                  }}
                  className="chip-btn hover:border-red-500/50 hover:text-red-400"
                >
                  Cancel
                </button>
              </div>
            </div>
            {openRoster === s.id && <Roster sessionId={s.id} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Roster({ sessionId }: { sessionId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['class-roster', sessionId],
    queryFn: () => getSessionRoster(sessionId),
  });
  return (
    <div className="mt-3 rounded-xl border border-bg-muted p-3">
      {isLoading && <p className="text-xs text-cream-muted">Loading…</p>}
      {!isLoading && (!data || data.length === 0) && (
        <p className="text-xs text-cream-dim">No bookings yet.</p>
      )}
      {data && data.length > 0 && (
        <ul className="space-y-1.5">
          {data.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between text-xs text-cream-muted"
            >
              <span>{r.customer_name ?? r.customer_phone ?? 'Member'}</span>
              <span className="text-cream-dim">{r.payment_method}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ============================================================
// Packages
// ============================================================

function PackagesSection() {
  const qc = useQueryClient();
  const { active } = useActiveRegion();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: allPackages, isLoading } = useQuery({
    queryKey: ['class-packages'],
    queryFn: listMyClassPackages,
  });

  // Same client-side currency scoping as plans/services/promotions — packages
  // are shown only for the active region's currency so switching regions
  // swaps the list (USD ⇄ INR).
  const packages = active
    ? allPackages?.filter((p) => p.price_currency === active.currency)
    : allPackages;

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ['class-packages'] });

  return (
    <>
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
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : '+ New package'}
        </button>
      </div>

      {showCreate && (
        <PackageForm
          onSaved={async () => {
            await invalidate();
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!packages || packages.length === 0) && (
          <p
            className="rounded-2xl border border-dashed border-bg-muted p-8 text-center text-cream-dim md:col-span-2"
            style={{ fontFamily: 'var(--font-inter)', fontStyle: 'italic' }}
          >
            No packages{active ? ` in ${active.currency}` : ''} yet. Sell credit
            packs members redeem to attend.
          </p>
        )}
        {packages?.map((p) =>
          editingId === p.id ? (
            <PackageForm
              key={p.id}
              initial={p}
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
              onEdit={() => setEditingId(p.id)}
              onChanged={invalidate}
            />
          ),
        )}
      </div>
    </>
  );
}

function PackageForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: ClassPackage;
  onSaved: () => Promise<void> | void;
  onCancel?: () => void;
}) {
  const { active } = useActiveRegion();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [credits, setCredits] = useState(String(initial?.credit_count ?? 10));
  const [price, setPrice] = useState(
    initial ? String(initial.price_amount_cents / 100) : '',
  );
  const [validity, setValidity] = useState(
    String(initial?.validity_days ?? 90),
  );
  const currency = initial?.price_currency ?? active?.currency ?? 'USD';
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const payload: ClassPackageInput = {
        name: name.trim(),
        description: description.trim() || undefined,
        credit_count: Number(credits),
        price_amount_cents: Math.round(Number(price) * 100),
        price_currency: currency,
        validity_days: Number(validity),
      };
      return initial
        ? updateClassPackage(initial.id, payload)
        : createClassPackage(payload);
    },
    onSuccess: async () => {
      setError(null);
      await onSaved();
    },
    onError: (e) => setError(errMsg(e, 'Could not save package')),
  });

  const valid =
    name.trim().length >= 2 && Number(credits) >= 1 && Number(price) > 0;

  return (
    <section className="rounded-3xl border border-bg-muted bg-bg-surface p-7 md:col-span-2">
      <h3 className="text-base font-semibold text-cream">
        {initial ? 'Edit package' : 'New package'}
      </h3>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Class Pack 10"
          />
        </Field>
        <Field label="Credits">
          <input
            type="number"
            min={1}
            className="input"
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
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
            placeholder="160"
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
          placeholder="Best value for regulars."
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
  onEdit,
  onChanged,
}: {
  pkg: ClassPackage;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const remove = useMutation({
    mutationFn: () => deleteClassPackage(pkg.id),
    onSuccess: onChanged,
  });

  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-6">
      <div className="flex items-start justify-between">
        <h3
          className="text-xl text-cream"
          style={{ fontFamily: 'var(--font-inter)' }}
        >
          {pkg.name}
        </h3>
        <span className="text-lg text-accent">
          {formatPrice(pkg.price_amount_cents, pkg.price_currency)}
        </span>
      </div>
      <p className="mt-1 text-xs text-cream-dim">
        {pkg.credit_count} credits · valid {pkg.validity_days} days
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
