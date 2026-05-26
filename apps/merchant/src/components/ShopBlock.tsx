'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { ApiError } from '@/lib/api';
import { COUNTRY_BY_CODE, type VendorRegion } from '@/lib/region';
import {
  type VendorLocation,
  type VendorLocationCreate,
  addLocation,
  addLocationGalleryImage,
  deleteLocationGalleryImage,
  uploadLocationCover,
} from '@/lib/vendor';

export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (typeof err.body === 'object' && err.body && 'detail' in err.body) {
      const d = (err.body as { detail: unknown }).detail;
      if (typeof d === 'string') return d;
      if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'msg' in d[0]) {
        return String((d[0] as { msg: unknown }).msg);
      }
      return JSON.stringify(d);
    }
    return `Error ${err.status}`;
  }
  return 'Something went wrong';
}

export function RegionShopBlock({
  region,
  locations,
  onChanged,
}: {
  region: VendorRegion;
  locations: VendorLocation[];
  onChanged: () => Promise<void>;
}) {
  const country = COUNTRY_BY_CODE[region.country];
  const [showAdd, setShowAdd] = useState(locations.length === 0);
  const done = locations.length > 0 && locations.some((s) => !!s.cover_image_url);

  return (
    <section className="rounded-3xl border border-neutral-800 bg-bg-elevated/40 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-2xl">{country?.flag ?? '🏳️'}</span>
          <div>
            <h3 className="text-base text-cream">
              {country?.name ?? region.country}
            </h3>
            <p className="text-[10px] uppercase tracking-widest text-cream-dim">
              {region.currency} · {locations.length} shop
              {locations.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-[10px] uppercase tracking-widest ${
            done
              ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border border-amber-500/40 bg-amber-500/10 text-amber-300'
          }`}
        >
          {done ? 'Ready' : 'Needs cover'}
        </span>
      </header>

      <div className="mt-5 space-y-4">
        {locations.map((loc) => (
          <ShopCard key={loc.id} location={loc} onChanged={onChanged} />
        ))}
      </div>

      {showAdd ? (
        <div className="mt-5">
          <NewShopForm
            region={region}
            onCreated={async () => {
              await onChanged();
              setShowAdd(false);
            }}
            onCancel={
              locations.length > 0 ? () => setShowAdd(false) : undefined
            }
          />
        </div>
      ) : (
        <button
          onClick={() => setShowAdd(true)}
          className="mt-5 text-sm text-accent hover:underline"
        >
          + Add another shop in {country?.name ?? region.country}
        </button>
      )}
    </section>
  );
}

export function NewShopForm({
  region,
  onCreated,
  onCancel,
}: {
  region: VendorRegion;
  onCreated: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [data, setData] = useState<VendorLocationCreate>({
    region_id: region.id,
    label: undefined,
    address_line1: '',
    city: '',
    country: region.country,
    lat: 0,
    lng: 0,
  });

  const mutation = useMutation({
    mutationFn: () => addLocation(data),
    onSuccess: onCreated,
  });

  const valid =
    data.address_line1.length >= 3 &&
    data.city.length > 0 &&
    data.lat !== 0 &&
    data.lng !== 0;

  return (
    <div className="rounded-2xl border border-neutral-800 bg-bg-surface p-5">
      <h4 className="text-sm font-medium text-cream">Add a shop</h4>
      <p className="mt-1 text-xs text-cream-dim">
        Country is locked to {region.country}. Find lat/lng by right-clicking
        your storefront on Google Maps.
      </p>
      <div className="mt-4 space-y-3">
        <FieldLabel label="Label (optional)">
          <input
            className="input"
            placeholder="e.g. Downtown branch"
            value={data.label ?? ''}
            onChange={(e) => setData({ ...data, label: e.target.value })}
          />
        </FieldLabel>
        <FieldLabel label="Address line 1">
          <input
            className="input"
            value={data.address_line1}
            onChange={(e) =>
              setData({ ...data, address_line1: e.target.value })
            }
          />
        </FieldLabel>
        <FieldLabel label="Address line 2 (optional)">
          <input
            className="input"
            value={data.address_line2 ?? ''}
            onChange={(e) =>
              setData({ ...data, address_line2: e.target.value })
            }
          />
        </FieldLabel>
        <div className="grid grid-cols-2 gap-3">
          <FieldLabel label="City">
            <input
              className="input"
              value={data.city}
              onChange={(e) => setData({ ...data, city: e.target.value })}
            />
          </FieldLabel>
          <FieldLabel label="State / region (optional)">
            <input
              className="input"
              value={data.state ?? ''}
              onChange={(e) => setData({ ...data, state: e.target.value })}
            />
          </FieldLabel>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <FieldLabel label="Postal code (optional)">
            <input
              className="input"
              value={data.postal_code ?? ''}
              onChange={(e) =>
                setData({ ...data, postal_code: e.target.value })
              }
            />
          </FieldLabel>
          <FieldLabel label="Country">
            <input
              className="input uppercase"
              value={data.country}
              disabled
            />
          </FieldLabel>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <FieldLabel label="Latitude">
            <input
              type="number"
              step="any"
              className="input"
              value={data.lat || ''}
              onChange={(e) =>
                setData({ ...data, lat: parseFloat(e.target.value) || 0 })
              }
            />
          </FieldLabel>
          <FieldLabel label="Longitude">
            <input
              type="number"
              step="any"
              className="input"
              value={data.lng || ''}
              onChange={(e) =>
                setData({ ...data, lng: parseFloat(e.target.value) || 0 })
              }
            />
          </FieldLabel>
        </div>
      </div>
      {mutation.isError && (
        <p className="mt-3 text-sm text-red-400">
          {describeError(mutation.error)}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          onClick={() => mutation.mutate()}
          disabled={!valid || mutation.isPending}
          className="rounded-2xl bg-accent px-5 py-2.5 text-sm font-medium text-bg disabled:opacity-50"
        >
          {mutation.isPending ? 'Saving…' : 'Save shop'}
        </button>
        {onCancel && (
          <button
            onClick={onCancel}
            className="rounded-2xl border border-neutral-800 px-5 py-2.5 text-sm text-cream-muted"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

export function ShopCard({
  location,
  onChanged,
}: {
  location: VendorLocation;
  onChanged: () => Promise<void>;
}) {
  const [coverError, setCoverError] = useState<string | null>(null);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  const uploadCover = useMutation({
    mutationFn: (file: File) => uploadLocationCover(location.id, file),
    onSuccess: async () => {
      setCoverError(null);
      await onChanged();
    },
    onError: (e) => setCoverError(describeError(e)),
  });

  const addGallery = useMutation({
    mutationFn: (file: File) => addLocationGalleryImage(location.id, file),
    onSuccess: async () => {
      setGalleryError(null);
      await onChanged();
    },
    onError: (e) => setGalleryError(describeError(e)),
  });

  const removeGallery = useMutation({
    mutationFn: (imageId: string) =>
      deleteLocationGalleryImage(location.id, imageId),
    onSuccess: () => onChanged(),
  });

  return (
    <div className="rounded-2xl bg-bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <p className="text-sm text-cream">
            {location.label ?? location.address_line1}
          </p>
          <p className="text-xs text-cream-dim">
            {location.address_line1}
            {location.address_line2 && `, ${location.address_line2}`}
          </p>
          <p className="text-xs text-cream-dim">
            {location.city}
            {location.state && `, ${location.state}`} {location.country}
          </p>
        </div>
        {location.is_primary && (
          <span className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-[10px] uppercase tracking-widest text-accent">
            Primary
          </span>
        )}
      </div>

      {/* Cover */}
      <div className="mt-5 flex flex-wrap items-start gap-4">
        <div className="h-24 w-32 overflow-hidden rounded-xl border border-neutral-800 bg-bg-elevated">
          {location.cover_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={location.cover_image_url}
              alt="Cover"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-cream-dim">
              No cover yet
            </div>
          )}
        </div>
        <div className="flex-1">
          <label className="cursor-pointer rounded-xl border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-900">
            {location.cover_image_url ? 'Replace cover' : 'Upload cover'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadCover.mutate(f);
                e.target.value = '';
              }}
            />
          </label>
          <p className="mt-2 text-[11px] text-cream-dim">
            Shows up on cards and as the hero. JPEG/PNG/WebP, up to 8&nbsp;MB.
          </p>
          {coverError && (
            <p className="mt-1 text-xs text-red-400">{coverError}</p>
          )}
        </div>
      </div>

      {/* Gallery */}
      <div className="mt-5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-widest text-cream-dim">
            Gallery ({location.gallery.length}/12)
          </p>
          <label className="cursor-pointer rounded-full border border-neutral-700 px-3 py-1 text-xs text-cream-muted hover:bg-neutral-900">
            + Add photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) addGallery.mutate(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        {location.gallery.length === 0 ? (
          <p
            className="mt-2 text-xs text-cream-dim"
            style={{ fontFamily: 'var(--font-fraunces)', fontStyle: 'italic' }}
          >
            No gallery photos yet — a few really helps.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2 md:grid-cols-4">
            {location.gallery.map((img) => (
              <div
                key={img.id}
                className="group relative aspect-square overflow-hidden rounded-lg border border-neutral-800"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt="Gallery"
                  className="h-full w-full object-cover"
                />
                <button
                  onClick={() => removeGallery.mutate(img.id)}
                  className="absolute right-1 top-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] text-cream opacity-0 transition group-hover:opacity-100"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        {galleryError && (
          <p className="mt-2 text-xs text-red-400">{galleryError}</p>
        )}
      </div>
    </div>
  );
}

function FieldLabel({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="mb-4 block">
      <span className="text-xs uppercase tracking-widest text-neutral-400">
        {label}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
