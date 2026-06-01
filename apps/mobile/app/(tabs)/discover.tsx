import { Feather } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatPrice } from '@/api/booking';
import { GradientBackground } from '@/components/GradientBackground';
import {
  type SearchHit,
  type SortBy,
  type VendorCategory,
  search,
} from '@/api/search';
import { useLocation } from '@/hooks/useLocation';
import { useRegion } from '@/lib/region';

const CATEGORIES: { value: VendorCategory; label: string }[] = [
  { value: 'salon', label: 'Salon' },
  { value: 'spa', label: 'Spa' },
  { value: 'gym', label: 'Gym' },
  { value: 'yoga', label: 'Yoga' },
  { value: 'nail_bar', label: 'Nails' },
  { value: 'beauty_clinic', label: 'Clinic' },
  { value: 'fitness_studio', label: 'Fitness' },
  { value: 'wellness_center', label: 'Wellness' },
  { value: 'dermatology', label: 'Dermatology' },
  { value: 'cosmetology', label: 'Cosmetology' },
];

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'relevance', label: 'Best match' },
  { value: 'distance', label: 'Nearest first' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
];

const RATING_OPTIONS: { value: number | undefined; label: string }[] = [
  { value: undefined, label: 'Any' },
  { value: 3, label: '3.0+' },
  { value: 4, label: '4.0+' },
  { value: 4.5, label: '4.5+' },
];

const PRICE_OPTIONS: { value: number | undefined; label: string }[] = [
  { value: undefined, label: 'Any' },
  { value: 5000, label: 'Under $50' },
  { value: 10000, label: 'Under $100' },
  { value: 20000, label: 'Under $200' },
];

interface Filters {
  minRating?: number;
  maxPriceCents?: number;
  sortBy: SortBy;
}
const DEFAULT_FILTERS: Filters = { sortBy: 'relevance' };

export default function DiscoverScreen() {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<VendorCategory | undefined>();
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const location = useLocation();
  const { region } = useRegion();

  const params = {
    q: q.trim() || undefined,
    category,
    country: region.country,
    lat: location.coords?.lat,
    lng: location.coords?.lng,
    radius_km: location.coords ? 25 : undefined,
    min_rating: filters.minRating,
    max_price_cents: filters.maxPriceCents,
    sort_by: filters.sortBy,
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['search', params],
    queryFn: () => search(params),
  });

  const activeFilterCount =
    (filters.minRating !== undefined ? 1 : 0) +
    (filters.maxPriceCents !== undefined ? 1 : 0) +
    (filters.sortBy !== 'relevance' ? 1 : 0);

  return (
    <GradientBackground variant="app">
      <SafeAreaView className="flex-1" edges={['top']}>
      <View className="px-7 pt-2">
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-xs uppercase tracking-widest text-accent"
        >
          {region.flag} {region.name} · {region.currency}
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-3 text-[40px] leading-[44px] text-cream"
        >
          Discover{' '}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            places
          </Text>
        </Text>

        <View className="mt-7 flex-row items-center gap-2">
          <View className="flex-1 flex-row items-center gap-2 rounded-full bg-bg-surface px-5 py-3.5">
            <Feather name="search" size={16} color="#647a93" />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search by name or treatment"
              placeholderTextColor="#647a93"
              style={{ fontFamily: 'Inter_400Regular' }}
              className="flex-1 text-[14px] text-cream"
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
          </View>
          <Pressable
            onPress={() => setSheetOpen(true)}
            className={`h-12 items-center justify-center rounded-full px-5 ${
              activeFilterCount > 0
                ? 'bg-cream'
                : 'border border-bg-elevated bg-bg-surface'
            }`}
          >
            <View className="flex-row items-center gap-2">
              <Feather
                name="sliders"
                size={14}
                color={activeFilterCount > 0 ? '#0b1626' : '#9fb4cb'}
              />
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className={`text-[13px] ${
                  activeFilterCount > 0 ? 'text-ink' : 'text-cream-muted'
                }`}
              >
                {activeFilterCount > 0 ? `Filters · ${activeFilterCount}` : 'Filters'}
              </Text>
            </View>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 16, paddingRight: 28 }}
        >
          <CategoryChip
            label="All"
            active={category === undefined}
            onPress={() => setCategory(undefined)}
          />
          {CATEGORIES.map((c) => (
            <CategoryChip
              key={c.value}
              label={c.label}
              active={category === c.value}
              onPress={() => setCategory(c.value)}
            />
          ))}
        </ScrollView>
      </View>

      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#4a9eff" />
        </View>
      ) : isError ? (
        <View className="flex-1 items-center justify-center px-10">
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-cream-muted"
          >
            Could not load results.
          </Text>
          <Pressable
            onPress={() => refetch()}
            className="mt-4 rounded-full border border-bg-elevated px-5 py-2.5"
          >
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-sm text-cream"
            >
              Retry
            </Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={data?.items ?? []}
          keyExtractor={(item) => item.vendor_id}
          contentContainerStyle={{
            paddingHorizontal: 28,
            paddingTop: 18,
            paddingBottom: 40,
          }}
          ItemSeparatorComponent={() => <View className="h-4" />}
          renderItem={({ item }) => <VendorCard hit={item} />}
          ListEmptyComponent={
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="mt-16 text-center text-base text-cream-dim"
            >
              Nothing here yet. Try widening your filters.
            </Text>
          }
        />
      )}

      <FilterSheet
        open={sheetOpen}
        filters={filters}
        onClose={() => setSheetOpen(false)}
        onApply={(f) => {
          setFilters(f);
          setSheetOpen(false);
        }}
        onReset={() => {
          setFilters(DEFAULT_FILTERS);
          setSheetOpen(false);
        }}
        locationAvailable={!!location.coords}
      />
      </SafeAreaView>
    </GradientBackground>
  );
}

function CategoryChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`mr-2 rounded-full px-4 py-2 ${
        active ? 'bg-cream' : 'border border-bg-elevated'
      }`}
    >
      <Text
        style={{ fontFamily: 'Inter_500Medium' }}
        className={`text-[13px] ${active ? 'text-ink' : 'text-cream-muted'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function VendorCard({ hit }: { hit: SearchHit }) {
  return (
    <Link href={{ pathname: '/vendor/[id]', params: { id: hit.vendor_id } }} asChild>
      <Pressable className="overflow-hidden rounded-4xl bg-bg-surface active:opacity-90">
        <View className="h-44 bg-bg-elevated">
          {hit.cover_image_url && (
            <Image
              source={{ uri: hit.cover_image_url }}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          )}
          {hit.distance_km !== null && (
            <View className="absolute right-5 top-5 rounded-full bg-bg/70 px-3 py-1.5">
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[11px] text-cream"
              >
                {hit.distance_km.toFixed(1)} km
              </Text>
            </View>
          )}
        </View>

        <View className="p-5">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[10px] uppercase tracking-widest text-accent"
          >
            {hit.category.replaceAll('_', ' ')}
          </Text>
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="mt-2 text-[24px] leading-[28px] text-cream"
          >
            {hit.name}
          </Text>

          <View className="mt-3 flex-row items-center gap-3">
            {hit.rating_count > 0 && hit.rating_avg !== null ? (
              <View className="flex-row items-center gap-1">
                <Feather name="star" size={13} color="#4a9eff" />
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-sm text-cream"
                >
                  {hit.rating_avg.toFixed(1)}
                </Text>
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="text-xs text-cream-dim"
                >
                  ({hit.rating_count})
                </Text>
              </View>
            ) : (
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-xs text-cream-dim"
              >
                New on Revibe
              </Text>
            )}
            {hit.min_price_cents !== null && (
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="text-xs text-cream-dim"
              >
                · from {formatPrice(hit.min_price_cents, 'USD')}
              </Text>
            )}
          </View>

          {hit.description && (
            <Text
              numberOfLines={2}
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-3 text-[13px] leading-5 text-cream-muted"
            >
              {hit.description}
            </Text>
          )}
        </View>
      </Pressable>
    </Link>
  );
}

function FilterSheet({
  open,
  filters,
  onClose,
  onApply,
  onReset,
  locationAvailable,
}: {
  open: boolean;
  filters: Filters;
  onClose: () => void;
  onApply: (f: Filters) => void;
  onReset: () => void;
  locationAvailable: boolean;
}) {
  const [draft, setDraft] = useState<Filters>(filters);

  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/60" onPress={onClose} />
      <View className="absolute inset-x-0 bottom-0 rounded-t-4xl bg-bg-surface p-7 pb-12">
        <View className="mb-1 h-1 w-12 self-center rounded-full bg-bg-elevated" />
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-6 text-[28px] text-cream"
        >
          Filters
        </Text>

        <Section title="Sort by">
          {SORT_OPTIONS.map((s) => {
            const disabled = s.value === 'distance' && !locationAvailable;
            const active = draft.sortBy === s.value;
            return (
              <Tile
                key={s.value}
                label={s.label}
                active={active}
                disabled={disabled}
                onPress={() => setDraft({ ...draft, sortBy: s.value })}
              />
            );
          })}
        </Section>

        <Section title="Minimum rating">
          {RATING_OPTIONS.map((r) => (
            <Tile
              key={r.label}
              label={r.label}
              active={draft.minRating === r.value}
              flex
              onPress={() => setDraft({ ...draft, minRating: r.value })}
            />
          ))}
        </Section>

        <Section title="Max price">
          {PRICE_OPTIONS.map((p) => (
            <Tile
              key={p.label}
              label={p.label}
              active={draft.maxPriceCents === p.value}
              flex
              onPress={() => setDraft({ ...draft, maxPriceCents: p.value })}
            />
          ))}
        </Section>

        <View className="mt-8 flex-row gap-3">
          <Pressable
            onPress={onReset}
            className="flex-1 rounded-full border border-bg-elevated py-4"
          >
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-center text-cream"
            >
              Reset
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onApply(draft)}
            className="flex-1 rounded-full bg-cream py-4"
          >
            <Text
              style={{ fontFamily: 'Inter_600SemiBold' }}
              className="text-center text-base text-ink"
            >
              Apply
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View className="mt-6">
      <Text
        style={{ fontFamily: 'Inter_500Medium' }}
        className="text-[11px] uppercase tracking-widest text-cream-dim"
      >
        {title}
      </Text>
      <View className="mt-3 flex-row flex-wrap gap-2">{children}</View>
    </View>
  );
}

function Tile({
  label,
  active,
  disabled,
  flex,
  onPress,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  flex?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      className={`rounded-full px-4 py-3 ${
        active
          ? 'bg-cream'
          : disabled
            ? 'border border-bg-elevated opacity-40'
            : 'border border-bg-elevated'
      } ${flex ? 'flex-1' : ''}`}
    >
      <Text
        style={{ fontFamily: 'Inter_500Medium' }}
        className={`text-center text-[13px] ${
          active ? 'text-ink' : 'text-cream-muted'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
