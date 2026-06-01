import { Feather } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Link, useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatPrice } from '@/api/booking';
import { type SearchHit, type VendorCategory, search } from '@/api/search';
import { GradientBackground } from '@/components/GradientBackground';
import { useLocation } from '@/hooks/useLocation';
import { useRegion } from '@/lib/region';

interface Collection {
  key: string;
  eyebrow: string;
  title: string;
  italic?: string;
  category?: VendorCategory;
  q?: string;
  sort_by?: 'rating' | 'distance' | 'price_asc';
}

const COLLECTIONS: Collection[] = [
  {
    key: 'highly-rated-spa',
    eyebrow: 'For the weekend',
    title: 'Spas worth',
    italic: 'savoring',
    category: 'spa',
    sort_by: 'rating',
  },
  {
    key: 'derm-near-you',
    eyebrow: 'Skin attention',
    title: 'Dermatology,',
    italic: 'considered',
    category: 'dermatology',
    sort_by: 'rating',
  },
  {
    key: 'aesthetic',
    eyebrow: 'Subtle changes',
    title: 'Cosmetology',
    italic: 'studios',
    category: 'cosmetology',
    sort_by: 'rating',
  },
  {
    key: 'movement',
    eyebrow: 'Move',
    title: 'Yoga &',
    italic: 'fitness',
    category: 'yoga',
    sort_by: 'distance',
  },
];

export default function HomeScreen() {
  const router = useRouter();
  const location = useLocation();
  const { region } = useRegion();
  const params = {
    country: region.country,
    lat: location.coords?.lat,
    lng: location.coords?.lng,
    radius_km: location.coords ? 50 : undefined,
  };

  return (
    <GradientBackground variant="app">
      <SafeAreaView className="flex-1" edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="px-7 pt-2">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-xs uppercase tracking-widest text-accent"
          >
            Good day
          </Text>
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="mt-4 text-[44px] leading-[48px] text-cream"
          >
            Take an{'\n'}
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-accent"
            >
              easy hour
            </Text>{' '}
            for you.
          </Text>
        </View>

        {/* Ask Revibe — concierge entry */}
        <Pressable
          onPress={() => router.push('/(tabs)/assistant' as never)}
          className="mx-7 mt-10 overflow-hidden rounded-4xl bg-cream"
        >
          <View className="p-7">
            <View className="flex-row items-center gap-2">
              <Feather name="message-circle" size={14} color="#2b6fc4" />
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[11px] uppercase tracking-widest text-accent-deep"
              >
                Concierge
              </Text>
            </View>
            <Text
              style={{ fontFamily: 'Inter_700Bold' }}
              className="mt-4 text-[28px] leading-[32px] text-ink"
            >
              Tell me what you need.
            </Text>
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="mt-1 text-[20px] leading-6 text-ink-muted"
            >
              I&apos;ll book it for you.
            </Text>
            <View className="mt-6 flex-row items-center justify-between">
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="text-xs text-ink-muted"
              >
                &ldquo;A quiet 6 pm massage tomorrow&rdquo;
              </Text>
              <View className="h-11 w-11 items-center justify-center rounded-full bg-ink">
                <Feather name="arrow-up-right" size={18} color="#eaf2fb" />
              </View>
            </View>
          </View>
        </Pressable>

        {/* Quick categories */}
        <View className="mt-10 px-7">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[11px] uppercase tracking-widest text-cream-dim"
          >
            Browse
          </Text>
          <View className="mt-3 flex-row flex-wrap gap-2">
            {(
              [
                { value: 'spa', label: 'Spa', icon: 'feather' as const },
                { value: 'salon', label: 'Salon', icon: 'scissors' as const },
                { value: 'yoga', label: 'Yoga', icon: 'wind' as const },
                { value: 'dermatology', label: 'Dermatology', icon: 'droplet' as const },
                { value: 'cosmetology', label: 'Cosmetology', icon: 'star' as const },
                { value: 'gym', label: 'Gym', icon: 'activity' as const },
              ] as const
            ).map((c) => (
              <Pressable
                key={c.value}
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/discover' as never,
                  })
                }
                className="flex-row items-center gap-2 rounded-full border border-bg-elevated bg-bg-surface px-4 py-2.5"
              >
                <Feather name={c.icon} size={13} color="#4a9eff" />
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-[13px] text-cream"
                >
                  {c.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Curated collections */}
        {COLLECTIONS.map((c) => (
          <CollectionRow key={c.key} collection={c} params={params} />
        ))}

        <View className="mt-12 px-7">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-center text-base text-cream-dim"
          >
            Slowly, beautifully.
          </Text>
        </View>
      </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

function CollectionRow({
  collection,
  params,
}: {
  collection: Collection;
  params: { lat?: number; lng?: number; radius_km?: number };
}) {
  const queryParams = {
    ...params,
    category: collection.category,
    q: collection.q,
    sort_by: collection.sort_by ?? 'rating',
    limit: 6,
  };
  const { data } = useQuery({
    queryKey: ['home', 'collection', collection.key, params],
    queryFn: () => search(queryParams),
  });

  const items = data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <View className="mt-12">
      <View className="px-7">
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-[11px] uppercase tracking-widest text-accent"
        >
          {collection.eyebrow}
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-2 text-[32px] leading-[36px] text-cream"
        >
          {collection.title}{' '}
          {collection.italic && (
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-accent"
            >
              {collection.italic}
            </Text>
          )}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 28, paddingTop: 18, paddingRight: 36 }}
      >
        {items.map((hit, i) => (
          <View key={hit.vendor_id} style={{ marginRight: i === items.length - 1 ? 0 : 14 }}>
            <CollectionCard hit={hit} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function CollectionCard({ hit }: { hit: SearchHit }) {
  return (
    <Link
      href={{ pathname: '/vendor/[id]', params: { id: hit.vendor_id } }}
      asChild
    >
      <Pressable className="w-[260px] overflow-hidden rounded-4xl bg-bg-surface p-6">
        <View className="h-32 -mx-6 -mt-6 mb-5 overflow-hidden bg-bg-elevated">
          {hit.cover_image_url && (
            <Image
              source={{ uri: hit.cover_image_url }}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          )}
        </View>
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-[10px] uppercase tracking-widest text-accent"
        >
          {hit.category.replaceAll('_', ' ')}
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-2 text-[22px] leading-[26px] text-cream"
          numberOfLines={2}
        >
          {hit.name}
        </Text>
        <View className="mt-3 flex-row items-center gap-2">
          {hit.rating_count > 0 && hit.rating_avg !== null && (
            <View className="flex-row items-center gap-1">
              <Feather name="star" size={12} color="#4a9eff" />
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-xs text-cream"
              >
                {hit.rating_avg.toFixed(1)}
              </Text>
            </View>
          )}
          {hit.min_price_cents !== null && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-xs text-cream-dim"
            >
              · from {formatPrice(hit.min_price_cents, 'USD')}
            </Text>
          )}
          {hit.distance_km !== null && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-xs text-cream-dim"
            >
              · {hit.distance_km.toFixed(1)} km
            </Text>
          )}
        </View>
      </Pressable>
    </Link>
  );
}
