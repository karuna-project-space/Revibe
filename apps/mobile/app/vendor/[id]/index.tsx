import { Feather } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatPrice } from '@/api/booking';
import { getVendorOffering } from '@/api/giftCard';
import { formatDiscount, listVendorPromotions } from '@/api/promotion';
import { listVendorReviews } from '@/api/reviews';
import { getPublicVendor } from '@/api/search';

export default function VendorDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { data: vendor, isLoading, isError } = useQuery({
    queryKey: ['vendor', id],
    queryFn: () => getPublicVendor(id!),
    enabled: !!id,
  });

  const { data: reviews } = useQuery({
    queryKey: ['vendor', id, 'reviews'],
    queryFn: () => listVendorReviews(id!, { limit: 10 }),
    enabled: !!id,
  });

  const { data: promotions } = useQuery({
    queryKey: ['vendor', id, 'promotions'],
    queryFn: () => listVendorPromotions(id!),
    enabled: !!id,
  });

  const { data: giftCardOffering } = useQuery({
    queryKey: ['vendor', id, 'gift-card-offering'],
    queryFn: () => getVendorOffering(id!),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator color="#c8a35a" />
      </SafeAreaView>
    );
  }

  if (isError || !vendor) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-bg px-8">
        <Text
          style={{ fontFamily: 'Fraunces_400Italic_opsz72' }}
          className="text-cream-dim"
        >
          This place isn&apos;t available.
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="mt-5 rounded-full border border-bg-elevated px-5 py-2.5"
        >
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-sm text-cream"
          >
            Go back
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const primary = vendor.primary_location;
  const priceFrom = vendor.min_service_price_cents;

  return (
    <View className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        <View className="h-[340px] bg-bg-elevated">
          {vendor.cover_image_url && (
            <>
              <Image
                source={{ uri: vendor.cover_image_url }}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                resizeMode="cover"
              />
              <View
                style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(26, 16, 10, 0.55)' }}
              />
            </>
          )}
          <SafeAreaView edges={['top']} className="flex-1 px-7 pt-2">
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              className="h-10 w-10 items-center justify-center rounded-full bg-bg/60"
            >
              <Feather name="arrow-left" size={18} color="#f5ebd8" />
            </Pressable>
            <View className="mt-auto pb-8">
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[10px] uppercase tracking-widest text-accent"
              >
                {vendor.category.replaceAll('_', ' ')}
              </Text>
              <Text
                style={{ fontFamily: 'Fraunces_700Bold' }}
                className="mt-3 text-[56px] leading-[56px] text-cream"
              >
                {vendor.name}
              </Text>
            </View>
          </SafeAreaView>
        </View>

        <View className="px-7 pt-7">
          <View className="flex-row items-center gap-4">
            {vendor.rating_count > 0 && vendor.rating_avg !== null && (
              <View className="flex-row items-center gap-1.5">
                <Feather name="star" size={14} color="#c8a35a" />
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-sm text-cream"
                >
                  {vendor.rating_avg.toFixed(1)}
                </Text>
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="text-xs text-cream-dim"
                >
                  ({vendor.rating_count})
                </Text>
              </View>
            )}
            {priceFrom !== null && (
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="text-xs text-cream-dim"
              >
                from {formatPrice(priceFrom, 'USD')}
              </Text>
            )}
          </View>

          {vendor.description && (
            <Text
              style={{ fontFamily: 'Fraunces_400Regular' }}
              className="mt-6 text-[17px] leading-[26px] text-cream"
            >
              {vendor.description}
            </Text>
          )}
        </View>

        {promotions && promotions.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Offers" />
            <View className="mt-4 gap-3">
              {promotions.map((p) => (
                <View
                  key={p.id}
                  className="rounded-3xl border border-accent/40 bg-accent/5 p-5"
                >
                  <View className="flex-row items-center gap-3">
                    <Text
                      style={{ fontFamily: 'Fraunces_700Bold' }}
                      className="text-[22px] text-accent"
                    >
                      {formatDiscount(p)}
                    </Text>
                    {p.requires_code && (
                      <View className="rounded-full border border-bg-elevated px-2.5 py-1">
                        <Text
                          style={{ fontFamily: 'Inter_500Medium' }}
                          className="text-[10px] uppercase tracking-widest text-cream-dim"
                        >
                          Code
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={{ fontFamily: 'Inter_500Medium' }}
                    className="mt-2 text-[15px] text-cream"
                  >
                    {p.title}
                  </Text>
                  {p.description && (
                    <Text
                      style={{ fontFamily: 'Inter_400Regular' }}
                      className="mt-1 text-[13px] text-cream-muted"
                    >
                      {p.description}
                    </Text>
                  )}
                  <Text
                    style={{ fontFamily: 'Inter_400Regular' }}
                    className="mt-2 text-[11px] text-cream-dim"
                  >
                    Ends {new Date(p.ends_at).toLocaleDateString()}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {primary && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Where" />
            <View className="mt-4 rounded-3xl bg-bg-surface p-6">
              <Text
                style={{ fontFamily: 'Fraunces_400Regular' }}
                className="text-[18px] text-cream"
              >
                {primary.address_line1}
              </Text>
              {primary.address_line2 && (
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="mt-1 text-sm text-cream-muted"
                >
                  {primary.address_line2}
                </Text>
              )}
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="mt-2 text-sm text-cream-muted"
              >
                {primary.city}
                {primary.state ? `, ${primary.state}` : ''} {primary.country}
              </Text>
              <Pressable
                onPress={() =>
                  Linking.openURL(
                    `https://maps.apple.com/?q=${encodeURIComponent(vendor.name)}&ll=${primary.lat},${primary.lng}`,
                  )
                }
                className="mt-5 flex-row items-center gap-2 self-start rounded-full border border-bg-elevated px-4 py-2.5"
              >
                <Feather name="map-pin" size={13} color="#c8a35a" />
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-sm text-cream"
                >
                  Open in Maps
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {reviews && reviews.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle
              eyebrow={`${reviews.length} review${reviews.length === 1 ? '' : 's'}`}
            />
            <View className="mt-4 gap-3">
              {reviews.map((r) => (
                <View key={r.id} className="rounded-3xl bg-bg-surface p-5">
                  <View className="flex-row items-center gap-1.5">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Feather
                        key={i}
                        name="star"
                        size={13}
                        color={i < r.rating ? '#c8a35a' : '#3f2d22'}
                      />
                    ))}
                    <Text
                      style={{ fontFamily: 'Inter_400Regular' }}
                      className="ml-2 text-xs text-cream-dim"
                    >
                      {new Date(r.created_at).toLocaleDateString()}
                    </Text>
                  </View>
                  {r.body && (
                    <Text
                      style={{ fontFamily: 'Fraunces_400Regular' }}
                      className="mt-3 text-[15px] leading-6 text-cream"
                    >
                      &ldquo;{r.body}&rdquo;
                    </Text>
                  )}
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View className="absolute inset-x-5 bottom-6 overflow-hidden rounded-4xl bg-cream">
        <View className="flex-row items-center px-5 py-4">
          <View className="flex-1">
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-[10px] uppercase tracking-widest text-accent-deep"
            >
              {priceFrom !== null ? 'From' : 'Tap to book'}
            </Text>
            <Text
              style={{ fontFamily: 'Fraunces_700Bold' }}
              className="mt-1 text-[26px] leading-[28px] text-ink"
            >
              {priceFrom !== null
                ? formatPrice(priceFrom, 'USD')
                : vendor.name.split(' ')[0]}
            </Text>
          </View>
          <View className="flex-row gap-2">
            {giftCardOffering?.is_active && (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/giftcard/buy/[vendorId]',
                    params: { vendorId: vendor.id },
                  })
                }
                className="h-12 w-12 items-center justify-center rounded-full border border-ink/20"
              >
                <Feather name="gift" size={18} color="#1a100a" />
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                // TODO: a direct booking screen exists only via Concierge today.
              }}
              className="flex-row items-center gap-2 rounded-full bg-ink px-6"
            >
              <Text
                style={{ fontFamily: 'Inter_600SemiBold' }}
                className="text-sm text-cream"
              >
                Book
              </Text>
              <Feather name="arrow-right" size={16} color="#f5ebd8" />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

function SectionTitle({ eyebrow }: { eyebrow: string }) {
  return (
    <Text
      style={{ fontFamily: 'Inter_500Medium' }}
      className="text-[11px] uppercase tracking-widest text-accent"
    >
      {eyebrow}
    </Text>
  );
}
