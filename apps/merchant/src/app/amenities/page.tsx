'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { Shell } from '@/components/Shell';
import { ApiError } from '@/lib/api';
import {
  type AmenityDef,
  type VendorAmenityInput,
  getAmenityCatalog,
  listMyAmenities,
  replaceMyAmenities,
} from '@/lib/staff';

export default function AmenitiesPage() {
  const qc = useQueryClient();

  const { data: catalog } = useQuery({
    queryKey: ['amenity-catalog'],
    queryFn: getAmenityCatalog,
  });
  const { data: current, isLoading } = useQuery({
    queryKey: ['my-amenities'],
    queryFn: listMyAmenities,
  });

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [customLabels, setCustomLabels] = useState<Record<string, string>>({});
  const [customDraft, setCustomDraft] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (current) {
      setSelected(new Set(current.map((a) => a.amenity_key)));
      const labels: Record<string, string> = {};
      for (const a of current) {
        if (a.custom_label) labels[a.amenity_key] = a.custom_label;
      }
      setCustomLabels(labels);
    }
  }, [current]);

  const grouped = useMemo(() => {
    const out: Record<string, AmenityDef[]> = {};
    for (const item of catalog ?? []) {
      const bucket = out[item.group] ?? [];
      bucket.push(item);
      out[item.group] = bucket;
    }
    return out;
  }, [catalog]);

  const customSelected = useMemo(() => {
    if (!catalog) return [] as string[];
    const known = new Set(catalog.map((c) => c.key));
    return Array.from(selected).filter((k) => !known.has(k));
  }, [selected, catalog]);

  const save = useMutation({
    mutationFn: () => {
      const items: VendorAmenityInput[] = Array.from(selected).map((key) => {
        const knownKey =
          catalog?.some((c) => c.key === key) ?? false;
        return {
          amenity_key: key,
          custom_label: knownKey ? undefined : customLabels[key] ?? key,
        };
      });
      return replaceMyAmenities(items);
    },
    onSuccess: async () => {
      setSaved(true);
      setError(null);
      await qc.invalidateQueries({ queryKey: ['my-amenities'] });
      setTimeout(() => setSaved(false), 2000);
    },
    onError: (e) => {
      setSaved(false);
      setError(
        e instanceof ApiError && typeof e.body === 'object' && e.body && 'detail' in e.body
          ? String((e.body as { detail: unknown }).detail)
          : 'Could not save amenities',
      );
    },
  });

  const toggle = (key: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const addCustom = () => {
    const value = customDraft.trim();
    if (!value) return;
    const key = `custom:${value.toLowerCase().replace(/\s+/g, '_')}`;
    setSelected((s) => {
      const next = new Set(s);
      next.add(key);
      return next;
    });
    setCustomLabels((m) => ({ ...m, [key]: value }));
    setCustomDraft('');
  };

  return (
    <Shell
      eyebrow="On-site"
      title={
        <>
          Amenities &amp; <span className="italic-accent">facilities</span>
        </>
      }
    >
      <p className="-mt-6 mb-10 max-w-md text-base leading-7 text-cream-muted">
        Pick everything available at your space. These show up as chips on
        your public profile and help customers decide before they walk in.
      </p>

      {isLoading ? (
        <p className="text-cream-muted">Loading…</p>
      ) : (
        <>
          {Object.entries(grouped).map(([group, items]) => (
            <section key={group} className="mb-8">
              <h2 className="mb-3 text-[10px] uppercase tracking-widest text-cream-dim">
                {group}
              </h2>
              <div className="flex flex-wrap gap-2">
                {items.map((a) => {
                  const on = selected.has(a.key);
                  return (
                    <button
                      key={a.key}
                      onClick={() => toggle(a.key)}
                      className={`rounded-full border px-4 py-2 text-sm transition ${
                        on
                          ? 'border-accent bg-accent/10 text-cream'
                          : 'border-bg-muted text-cream-muted hover:border-cream-muted hover:text-cream'
                      }`}
                    >
                      {on ? '✓ ' : ''}
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          <section>
            <h2 className="mb-3 text-[10px] uppercase tracking-widest text-cream-dim">
              Custom
            </h2>
            {customSelected.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {customSelected.map((key) => (
                  <button
                    key={key}
                    onClick={() => toggle(key)}
                    className="flex items-center gap-2 rounded-full border border-accent bg-accent/10 px-4 py-2 text-sm text-cream"
                    title="Click to remove"
                  >
                    <span>✓ {customLabels[key] ?? key}</span>
                    <span className="text-cream-dim">×</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={customDraft}
                onChange={(e) => setCustomDraft(e.target.value)}
                placeholder="Add a custom amenity (e.g. Rooftop garden)"
                className="input flex-1"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustom();
                  }
                }}
              />
              <button
                onClick={addCustom}
                disabled={!customDraft.trim()}
                className="rounded-2xl border border-bg-muted px-4 py-2 text-sm text-cream-muted hover:text-cream disabled:opacity-50"
              >
                Add
              </button>
            </div>
          </section>

          <div className="mt-10 flex items-center gap-3 border-t border-bg-muted pt-6">
            <button
              onClick={() => save.mutate()}
              disabled={save.isPending}
              className="rounded-2xl bg-accent px-6 py-3 text-sm font-medium text-bg disabled:opacity-60"
            >
              {save.isPending ? 'Saving…' : 'Save amenities'}
            </button>
            <span className="text-sm text-cream-dim">
              {selected.size} selected
            </span>
            {saved && <span className="text-sm text-emerald-400">Saved.</span>}
            {error && <span className="text-sm text-red-400">{error}</span>}
          </div>
        </>
      )}
    </Shell>
  );
}
