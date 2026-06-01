'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  type StaffCredentialInput,
  type StaffMember,
  type StaffMemberInput,
  addCredential,
  createStaff,
  deleteCredential,
  deleteStaff,
  listMyStaff,
  updateStaff,
} from '@/lib/staff';

export default function StaffPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const { data: staff, isLoading } = useQuery({
    queryKey: ['staff', 'me'],
    queryFn: listMyStaff,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['staff', 'me'] });

  return (
    <Shell
      eyebrow="Your team"
      title={
        <>
          Staff &amp; <span className="italic-accent">credentials</span>
        </>
      }
    >
      <p className="-mt-6 mb-10 max-w-md text-base leading-7 text-cream-muted">
        Customers see your team on the public profile. Showing real names,
        photos, and credentials is what turns a search result into a booking.
      </p>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {staff?.length ?? 0} staff
          {(staff?.length ?? 0) === 1 ? ' member' : ' members'}
        </h2>
        <button
          onClick={() => {
            setEditingId(null);
            setShowCreate((v) => !v);
          }}
          className="rounded-2xl bg-accent px-4 py-2 text-sm font-medium text-bg"
        >
          {showCreate ? 'Cancel' : '+ Add staff'}
        </button>
      </div>

      {showCreate && (
        <StaffForm
          onSaved={async () => {
            await invalidate();
            setShowCreate(false);
          }}
        />
      )}

      <div className="mt-8 space-y-4">
        {isLoading && <p className="text-cream-muted">Loading…</p>}
        {!isLoading && (!staff || staff.length === 0) && (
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
                <circle cx="9" cy="8" r="3.5" />
                <path d="M3 20c0-3 2.5-5.5 6-5.5s6 2.5 6 5.5" />
                <circle cx="17" cy="7" r="2.5" />
                <path d="M15 19c.5-2.5 2.5-4.5 5-4.5" />
              </svg>
            }
            title="Build your team"
            description="Add your therapists, trainers, or stylists so guests know who they're booking — credentials and bios build trust."
          />
        )}
        {staff?.map((s) => (
          <StaffCard
            key={s.id}
            staff={s}
            editing={editingId === s.id}
            onEditStart={() => setEditingId(s.id)}
            onEditEnd={() => setEditingId(null)}
            onChanged={invalidate}
          />
        ))}
      </div>
    </Shell>
  );
}

function StaffForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: StaffMember;
  onSaved: () => Promise<void> | void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [photo, setPhoto] = useState(initial?.photo_url ?? '');
  const [years, setYears] = useState(
    initial?.years_experience != null ? String(initial.years_experience) : '',
  );
  const [languages, setLanguages] = useState(initial?.languages ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const payload: StaffMemberInput = {
        name: name.trim(),
        title: title.trim() || undefined,
        bio: bio.trim() || undefined,
        photo_url: photo.trim() || undefined,
        years_experience: years ? Number(years) : undefined,
        languages: languages.trim() || undefined,
      };
      return initial
        ? updateStaff(initial.id, payload)
        : createStaff(payload);
    },
    onSuccess: async () => {
      setError(null);
      await onSaved();
    },
    onError: (e) => {
      setError(
        e instanceof ApiError && typeof e.body === 'object' && e.body && 'detail' in e.body
          ? String((e.body as { detail: unknown }).detail)
          : 'Could not save staff',
      );
    },
  });

  const valid = name.trim().length >= 1;

  return (
    <section className="mt-6 rounded-3xl border border-bg-muted bg-bg-surface p-7">
      <h3 className="text-base font-semibold text-cream">
        {initial ? 'Edit staff member' : 'New staff member'}
      </h3>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Maya Iyer"
          />
        </Field>
        <Field label="Title (optional)">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Senior Massage Therapist"
          />
        </Field>
        <Field label="Photo URL (optional)">
          <input
            className="input"
            value={photo}
            onChange={(e) => setPhoto(e.target.value)}
            placeholder="https://…"
          />
        </Field>
        <Field label="Years of experience (optional)">
          <input
            type="number"
            min={0}
            max={80}
            className="input"
            value={years}
            onChange={(e) => setYears(e.target.value)}
          />
        </Field>
        <Field label="Languages (optional)">
          <input
            className="input"
            value={languages}
            onChange={(e) => setLanguages(e.target.value)}
            placeholder="English, Hindi"
          />
        </Field>
      </div>
      <Field label="Bio (optional)">
        <textarea
          className="input min-h-[70px]"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="A short paragraph that builds trust — training, approach, specialty."
        />
      </Field>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button
          onClick={() => save.mutate()}
          disabled={!valid || save.isPending}
          className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : initial ? 'Save changes' : 'Add to team'}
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

function StaffCard({
  staff,
  editing,
  onEditStart,
  onEditEnd,
  onChanged,
}: {
  staff: StaffMember;
  editing: boolean;
  onEditStart: () => void;
  onEditEnd: () => void;
  onChanged: () => void;
}) {
  const remove = useMutation({
    mutationFn: () => deleteStaff(staff.id),
    onSuccess: onChanged,
  });

  if (editing) {
    return (
      <StaffForm
        initial={staff}
        onSaved={() => {
          onChanged();
          onEditEnd();
        }}
        onCancel={onEditEnd}
      />
    );
  }

  return (
    <div className="rounded-3xl border border-bg-muted bg-bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-1 items-start gap-4">
          {staff.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={staff.photo_url}
              alt={staff.name}
              className="h-16 w-16 rounded-full border border-bg-muted object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-bg-muted bg-bg-elevated text-xl text-cream-dim">
              {staff.name.slice(0, 1)}
            </div>
          )}
          <div className="flex-1">
            <h3
              className="text-xl text-cream"
              style={{ fontFamily: 'var(--font-inter)' }}
            >
              {staff.name}
            </h3>
            {staff.title && (
              <p className="text-sm text-accent">{staff.title}</p>
            )}
            <p className="mt-1 text-xs text-cream-dim">
              {staff.years_experience != null &&
                `${staff.years_experience} yr${staff.years_experience === 1 ? '' : 's'} exp`}
              {staff.years_experience != null && staff.languages && ' · '}
              {staff.languages}
            </p>
            {staff.bio && (
              <p className="mt-3 text-sm text-cream-muted">{staff.bio}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={onEditStart}
            className="rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted hover:border-cream-muted hover:text-cream"
          >
            Edit
          </button>
          <button
            onClick={() => {
              if (
                confirm(
                  `Remove ${staff.name} from your team? This is permanent.`,
                )
              ) {
                remove.mutate();
              }
            }}
            disabled={remove.isPending}
            className="rounded-full border border-bg-muted px-3 py-1.5 text-xs text-cream-muted transition hover:border-red-500/50 hover:text-red-400"
          >
            Remove
          </button>
        </div>
      </div>

      <CredentialsSection staff={staff} onChanged={onChanged} />
    </div>
  );
}

function CredentialsSection({
  staff,
  onChanged,
}: {
  staff: StaffMember;
  onChanged: () => void;
}) {
  const [showAdd, setShowAdd] = useState(false);

  return (
    <div className="mt-5 border-t border-bg-muted pt-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-widest text-cream-dim">
          Credentials ({staff.credentials.length})
        </p>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="text-xs text-accent hover:underline"
        >
          {showAdd ? 'Cancel' : '+ Add credential'}
        </button>
      </div>

      {staff.credentials.length === 0 && !showAdd && (
        <p
          className="mt-2 text-xs text-cream-dim"
          style={{ fontFamily: 'var(--font-inter)', fontStyle: 'italic' }}
        >
          No credentials listed. Customers trust verified training.
        </p>
      )}

      {staff.credentials.length > 0 && (
        <ul className="mt-3 space-y-2">
          {staff.credentials.map((c) => (
            <li
              key={c.id}
              className="flex items-start justify-between gap-3 rounded-2xl bg-bg-elevated/40 p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm text-cream">{c.name}</p>
                <p className="text-xs text-cream-dim">
                  {c.issuer}
                  {c.issued_at && ` · ${c.issued_at}`}
                  {c.expires_at && ` · expires ${c.expires_at}`}
                </p>
              </div>
              <button
                onClick={async () => {
                  if (confirm('Remove this credential?')) {
                    await deleteCredential(staff.id, c.id);
                    onChanged();
                  }
                }}
                className="text-xs text-cream-dim hover:text-red-400"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {showAdd && (
        <AddCredentialForm
          staffId={staff.id}
          onAdded={() => {
            onChanged();
            setShowAdd(false);
          }}
        />
      )}
    </div>
  );
}

function AddCredentialForm({
  staffId,
  onAdded,
}: {
  staffId: string;
  onAdded: () => void;
}) {
  const [name, setName] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issuedAt, setIssuedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => {
      const payload: StaffCredentialInput = {
        name: name.trim(),
        issuer: issuer.trim() || undefined,
        issued_at: issuedAt || undefined,
        expires_at: expiresAt || undefined,
      };
      return addCredential(staffId, payload);
    },
    onSuccess: () => {
      setName('');
      setIssuer('');
      setIssuedAt('');
      setExpiresAt('');
      setError(null);
      onAdded();
    },
    onError: (e) => {
      setError(
        e instanceof ApiError && typeof e.body === 'object' && e.body && 'detail' in e.body
          ? String((e.body as { detail: unknown }).detail)
          : 'Could not add credential',
      );
    },
  });

  const valid = name.trim().length >= 2;

  return (
    <div className="mt-4 rounded-2xl border border-bg-muted bg-bg-surface p-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Credential name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Certified Massage Therapist"
          />
        </Field>
        <Field label="Issuer (optional)">
          <input
            className="input"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            placeholder="ABMP"
          />
        </Field>
        <Field label="Issued (optional)">
          <input
            type="date"
            className="input"
            value={issuedAt}
            onChange={(e) => setIssuedAt(e.target.value)}
          />
        </Field>
        <Field label="Expires (optional)">
          <input
            type="date"
            className="input"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
        </Field>
      </div>
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      <button
        onClick={() => add.mutate()}
        disabled={!valid || add.isPending}
        className="mt-3 rounded-full bg-accent px-4 py-2 text-xs font-medium text-bg disabled:opacity-50"
      >
        {add.isPending ? 'Adding…' : 'Add credential'}
      </button>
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
