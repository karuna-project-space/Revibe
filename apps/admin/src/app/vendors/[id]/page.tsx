'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { AdminShell } from '@/components/AdminShell';
import { ApiError } from '@/lib/api';
import { approveVendor, getVendor, rejectVendor } from '@/lib/vendor';

export default function VendorDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const qc = useQueryClient();
  const [showReject, setShowReject] = useState(false);
  const [reason, setReason] = useState('');

  const { data: vendor, isLoading } = useQuery({
    queryKey: ['admin', 'vendor', id],
    queryFn: () => getVendor(id),
    enabled: !!id,
  });

  const approve = useMutation({
    mutationFn: () => approveVendor(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin'] });
      router.push('/vendors');
    },
  });

  const reject = useMutation({
    mutationFn: () => rejectVendor(id, reason),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin'] });
      router.push('/vendors');
    },
  });

  if (isLoading || !vendor) {
    return (
      <AdminShell>
        <p className="text-neutral-400">Loading…</p>
      </AdminShell>
    );
  }

  const primary = vendor.locations?.find((l) => l.is_primary) ?? vendor.locations?.[0];
  const reviewable = vendor.status === 'pending_review';

  return (
    <AdminShell>
      <button
        onClick={() => router.back()}
        className="text-sm text-neutral-400 hover:text-text"
      >
        ← Back
      </button>

      <div className="mt-4 flex items-start justify-between gap-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{vendor.name}</h1>
          <p className="mt-1 text-neutral-400">
            {vendor.category} · {vendor.slug}
          </p>
        </div>
        <span className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs text-accent">
          {vendor.status.replaceAll('_', ' ')}
        </span>
      </div>

      {vendor.description && (
        <p className="mt-6 max-w-2xl text-neutral-300">{vendor.description}</p>
      )}

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card title="Primary location">
          {primary ? (
            <>
              <p>{primary.address_line1}</p>
              {primary.address_line2 && <p>{primary.address_line2}</p>}
              <p className="text-neutral-400">
                {primary.city}, {primary.state ?? ''} {primary.country}
              </p>
              <p className="mt-2 text-xs text-neutral-500">
                {primary.lat}, {primary.lng}
              </p>
            </>
          ) : (
            <p className="text-neutral-400">No location.</p>
          )}
        </Card>

        <Card title="Contact">
          <p>{vendor.contact_email ?? '—'}</p>
          <p className="text-neutral-400">{vendor.contact_phone ?? '—'}</p>
        </Card>

        <Card title="KYC documents">
          {vendor.documents?.length ? (
            <ul className="space-y-2 text-sm">
              {vendor.documents.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between border-b border-neutral-800 pb-2 last:border-b-0"
                >
                  <div>
                    <p>{d.doc_type}</p>
                    <p className="text-xs text-neutral-500">
                      {d.file_name} · {(d.size_bytes / 1024).toFixed(0)} KB · {d.mime_type}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-neutral-400">No documents uploaded.</p>
          )}
        </Card>

        <Card title="Timeline">
          <ul className="space-y-2 text-sm text-neutral-300">
            <li>Created: {new Date(vendor.created_at).toLocaleString()}</li>
            <li>
              Submitted:{' '}
              {vendor.submitted_at ? new Date(vendor.submitted_at).toLocaleString() : '—'}
            </li>
            <li>
              Reviewed:{' '}
              {vendor.reviewed_at ? new Date(vendor.reviewed_at).toLocaleString() : '—'}
            </li>
            {vendor.rejection_reason && (
              <li className="text-red-300">Rejection reason: {vendor.rejection_reason}</li>
            )}
          </ul>
        </Card>
      </div>

      {reviewable && (
        <div className="mt-10 flex items-center gap-3 border-t border-neutral-800 pt-8">
          <button
            onClick={() => approve.mutate()}
            disabled={approve.isPending}
            className="rounded-2xl bg-emerald-500 px-5 py-2.5 font-medium text-bg disabled:opacity-50"
          >
            {approve.isPending ? 'Approving…' : 'Approve'}
          </button>
          <button
            onClick={() => setShowReject((v) => !v)}
            className="rounded-2xl border border-red-700 px-5 py-2.5 text-red-300 hover:bg-red-950/30"
          >
            Reject
          </button>
        </div>
      )}

      {showReject && reviewable && (
        <div className="mt-6 max-w-xl rounded-2xl border border-neutral-800 bg-bg-surface p-6">
          <label className="block text-xs uppercase tracking-widest text-neutral-400">
            Reason
          </label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-2 min-h-[100px] w-full rounded-xl border border-neutral-800 bg-bg-muted p-3 text-sm outline-none focus:border-accent"
            placeholder="Tell the merchant what to fix…"
          />
          {reject.isError && (
            <p className="mt-2 text-sm text-red-400">
              {reject.error instanceof ApiError
                ? String((reject.error.body as { detail?: string } | undefined)?.detail ?? reject.error.message)
                : 'Could not reject.'}
            </p>
          )}
          <div className="mt-4 flex gap-3">
            <button
              onClick={() => reject.mutate()}
              disabled={reason.trim().length < 3 || reject.isPending}
              className="rounded-2xl bg-red-600 px-5 py-2.5 font-medium text-white disabled:opacity-50"
            >
              {reject.isPending ? 'Rejecting…' : 'Confirm rejection'}
            </button>
            <button
              onClick={() => setShowReject(false)}
              className="rounded-2xl border border-neutral-700 px-5 py-2.5 text-neutral-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-neutral-800 bg-bg-surface p-6">
      <h2 className="text-xs uppercase tracking-widest text-neutral-400">{title}</h2>
      <div className="mt-3 text-sm">{children}</div>
    </section>
  );
}
