'use client';

import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import {
  type VendorRegion,
  activeRegion,
  listMyRegions,
} from './region';

/**
 * Returns the merchant's regions and the active selection. If the merchant
 * has only one region, that's always active. If multiple and no explicit
 * choice has been made, falls back to the primary region.
 *
 * `setActive` writes to localStorage so the choice survives reloads and
 * propagates across components.
 */
export function useActiveRegion(): {
  regions: VendorRegion[] | undefined;
  active: VendorRegion | null;
  setActive: (country: string | null) => void;
  isLoading: boolean;
} {
  const { data: regions, isLoading } = useQuery({
    queryKey: ['vendor-regions'],
    queryFn: listMyRegions,
  });

  const storedCountry = useSyncExternalStore(
    (l) => activeRegion.subscribe(l),
    () => activeRegion.get(),
    () => null,
  );

  let active: VendorRegion | null = null;
  if (regions && regions.length > 0) {
    if (storedCountry) {
      active =
        regions.find((r) => r.country === storedCountry) ??
        regions.find((r) => r.is_primary) ??
        regions[0];
    } else {
      active = regions.find((r) => r.is_primary) ?? regions[0];
    }
  }

  return {
    regions,
    active,
    setActive: activeRegion.set,
    isLoading,
  };
}
