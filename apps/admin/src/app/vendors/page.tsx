'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { AdminShell } from '@/components/AdminShell';
import { type VendorStatus, listVendors } from '@/lib/vendor';

const TABS: { value: VendorStatus | 'all'; label: string }[] = [
  { value: 'pending_review', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];

export default function VendorsListPage() {
  const [tab, setTab] = useState<VendorStatus | 'all'>('pending_review');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'vendors', tab],
    queryFn: () => listVendors(tab === 'all' ? undefined : tab),
  });

  return (
    <AdminShell>
      <div>
        <span className="eyebrow">Marketplace</span>
        <h1 className="mt-3 h1-display text-[56px] leading-[60px]">
          Vendors <span className="italic-accent">queue</span>
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-cream-muted">
          Approve, reject, and monitor every business on Revibe.
        </p>
      </div>

      <div className="mt-10 flex flex-wrap gap-2 border-b border-bg-elevated pb-3">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={
              tab === t.value
                ? 'rounded-full bg-cream px-4 py-2 text-sm text-ink'
                : 'rounded-full border border-bg-elevated px-4 py-2 text-sm text-cream-muted hover:text-cream'
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6 overflow-hidden rounded-3xl border border-bg-elevated">
        <table className="w-full text-left text-sm">
          <thead className="bg-bg-surface">
            <tr>
              <th className="px-5 py-4 text-[10px] uppercase tracking-widest text-cream-dim">
                Name
              </th>
              <th className="px-5 py-4 text-[10px] uppercase tracking-widest text-cream-dim">
                Category
              </th>
              <th className="px-5 py-4 text-[10px] uppercase tracking-widest text-cream-dim">
                Status
              </th>
              <th className="px-5 py-4 text-[10px] uppercase tracking-widest text-cream-dim">
                Submitted
              </th>
              <th className="px-5 py-4 text-right text-[10px] uppercase tracking-widest text-cream-dim">
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-cream-dim">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && data && data.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center">
                  <span
                    style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
                    className="text-cream-dim"
                  >
                    No vendors in this view.
                  </span>
                </td>
              </tr>
            )}
            {data?.map((v) => (
              <tr
                key={v.id}
                className="border-t border-bg-elevated hover:bg-bg-surface"
              >
                <td className="px-5 py-4">
                  <div
                    style={{ fontFamily: 'var(--font-fraunces)' }}
                    className="text-base font-medium text-cream"
                  >
                    {v.name}
                  </div>
                  <div className="text-xs text-cream-dim">{v.slug}</div>
                </td>
                <td className="px-5 py-4 text-cream-muted">
                  {v.category.replaceAll('_', ' ')}
                </td>
                <td className="px-5 py-4">
                  <StatusPill status={v.status} />
                </td>
                <td className="px-5 py-4 text-cream-muted">
                  {v.submitted_at ? new Date(v.submitted_at).toLocaleDateString() : '—'}
                </td>
                <td className="px-5 py-4 text-right">
                  <Link
                    href={`/vendors/${v.id}`}
                    className="text-sm text-accent hover:underline"
                  >
                    Review →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}

function StatusPill({ status }: { status: VendorStatus }) {
  const styles: Record<VendorStatus, string> = {
    draft: 'border-bg-elevated text-cream-dim',
    pending_review: 'border-accent/40 bg-accent/10 text-accent',
    approved: 'border-sage/40 bg-sage/10 text-sage-soft',
    rejected: 'border-terracotta/40 bg-terracotta/10 text-terracotta-soft',
    suspended: 'border-terracotta/40 bg-terracotta/10 text-terracotta-soft',
  };
  return (
    <span
      className={`rounded-full border px-3 py-1 text-xs ${styles[status]}`}
    >
      {status.replaceAll('_', ' ')}
    </span>
  );
}
