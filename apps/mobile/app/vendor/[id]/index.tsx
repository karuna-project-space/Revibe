import { Feather } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  type Service,
  type Slot,
  createBooking,
  formatPrice,
  listSlots,
  listVendorServices,
} from '@/api/booking';
import {
  CLASS_TYPE_LABELS,
  type ClassSession,
  type PaymentMethod,
  bookClass,
  listMyClassPackages,
  listVendorClassPackages,
  listVendorClasses,
  purchaseClassPackage,
} from '@/api/classes';
import { selfCheckIn } from '@/api/checkIn';
import { getVendorOffering } from '@/api/giftCard';
import { formatDiscount, listVendorPromotions } from '@/api/promotion';
import {
  type WellnessProgram,
  listMyWellnessPrograms,
  listVendorWellnessPrograms,
  purchaseWellnessProgram,
} from '@/api/wellnessProgram';
import {
  type TreatmentPackage,
  listMyTreatmentPackages,
  listVendorTreatmentPackages,
  purchaseTreatmentPackage,
} from '@/api/treatment';
import {
  type AmenityDef,
  type StaffMember,
  getAmenityCatalog,
  listVendorAmenities,
  listVendorStaff,
} from '@/api/staff';
import {
  BILLING_LABEL,
  type SubscriptionPlan,
  listMySubscriptions,
  listVendorPlans,
  subscribe,
} from '@/api/subscription';
import { listVendorReviews } from '@/api/reviews';
import { getPublicVendor } from '@/api/search';
import { GradientBackground } from '@/components/GradientBackground';
import { useAuthStore } from '@/store/auth';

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

  const { data: plans } = useQuery({
    queryKey: ['vendor', id, 'plans'],
    queryFn: () => listVendorPlans(id!),
    enabled: !!id,
  });

  const { data: staff } = useQuery({
    queryKey: ['vendor', id, 'staff'],
    queryFn: () => listVendorStaff(id!),
    enabled: !!id,
  });

  const { data: amenities } = useQuery({
    queryKey: ['vendor', id, 'amenities'],
    queryFn: () => listVendorAmenities(id!),
    enabled: !!id,
  });

  const { data: amenityCatalog } = useQuery({
    queryKey: ['amenity-catalog'],
    queryFn: getAmenityCatalog,
    staleTime: 5 * 60_000,
  });

  const amenityLabel = (key: string, custom: string | null) => {
    const def = amenityCatalog?.find((a) => a.key === key);
    return def?.label ?? custom ?? key;
  };

  const accessToken = useAuthStore((s) => s.accessToken);
  const loggedIn = !!accessToken;

  const { data: classes } = useQuery({
    queryKey: ['vendor', id, 'classes'],
    queryFn: () => listVendorClasses(id!),
    enabled: !!id,
  });

  const { data: classPackages } = useQuery({
    queryKey: ['vendor', id, 'class-packages'],
    queryFn: () => listVendorClassPackages(id!),
    enabled: !!id,
  });

  const { data: myPackages } = useQuery({
    queryKey: ['my-class-packages', id],
    queryFn: () => listMyClassPackages(id!, true),
    enabled: !!id && loggedIn,
  });

  const { data: mySubs } = useQuery({
    queryKey: ['subscriptions', 'me'],
    queryFn: listMySubscriptions,
    enabled: loggedIn,
  });

  const { data: services } = useQuery({
    queryKey: ['vendor', id, 'services'],
    queryFn: () => listVendorServices(id!),
    enabled: !!id,
  });

  const { data: treatmentPackages } = useQuery({
    queryKey: ['vendor', id, 'treatment-packages'],
    queryFn: () => listVendorTreatmentPackages(id!),
    enabled: !!id,
  });

  const [bookingServiceId, setBookingServiceId] = useState<string | null>(null);

  const { data: myCourses } = useQuery({
    queryKey: ['my-treatment-packages', id],
    queryFn: () => listMyTreatmentPackages(id!, true),
    enabled: !!id && loggedIn,
  });

  const { data: wellnessPrograms } = useQuery({
    queryKey: ['vendor', id, 'wellness-programs'],
    queryFn: () => listVendorWellnessPrograms(id!),
    enabled: !!id,
  });

  const { data: myPrograms } = useQuery({
    queryKey: ['my-wellness-programs', id],
    queryFn: () => listMyWellnessPrograms(id!, true),
    enabled: !!id && loggedIn,
  });

  const programCreditsForService = (serviceId: string) =>
    (myPrograms ?? [])
      .flatMap((p) => p.credits)
      .filter((c) => c.service_id === serviceId)
      .reduce((sum, c) => sum + c.remaining, 0);

  const sessionsForService = (serviceId: string) =>
    (myCourses ?? [])
      .filter((c) => c.service_id === serviceId)
      .reduce((sum, c) => sum + c.sessions_remaining, 0);

  const creditsForVendor = (myPackages ?? []).reduce(
    (sum, p) => sum + p.credits_remaining,
    0,
  );
  const hasMembership = (mySubs ?? []).some(
    (s) =>
      s.vendor_id === id &&
      ['active', 'trialing', 'past_due'].includes(s.status),
  );

  const qc = useQueryClient();

  const bookMutation = useMutation({
    mutationFn: ({
      sessionId,
      method,
    }: {
      sessionId: string;
      method: PaymentMethod;
    }) => bookClass(sessionId, method),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vendor', id, 'classes'] });
      qc.invalidateQueries({ queryKey: ['my-class-packages', id] });
      qc.invalidateQueries({ queryKey: ['my-class-bookings'] });
      Alert.alert('Booked', 'See you in class. Manage it from the Bookings tab.');
    },
    onError: (e: unknown) => {
      const msg =
        e && typeof e === 'object' && 'body' in e
          ? typeof (e as { body: unknown }).body === 'object' &&
            (e as { body: { detail?: unknown } }).body?.detail
            ? String((e as { body: { detail: unknown } }).body.detail)
            : 'Could not book this class'
          : 'Could not book this class';
      Alert.alert('Booking failed', msg);
    },
  });

  const purchaseMutation = useMutation({
    mutationFn: (packageId: string) => purchaseClassPackage(id!, packageId),
    onSuccess: (cp) => {
      qc.invalidateQueries({ queryKey: ['my-class-packages', id] });
      Alert.alert(
        'Package added',
        `${cp.credits_total} credits are ready to use. Book any class above.`,
      );
    },
    onError: () => Alert.alert('Purchase failed', 'Could not buy this package.'),
  });

  const buyTreatmentMutation = useMutation({
    mutationFn: (packageId: string) => purchaseTreatmentPackage(id!, packageId),
    onSuccess: (cp) => {
      qc.invalidateQueries({ queryKey: ['my-treatment-packages', id] });
      Alert.alert(
        'Course added',
        `${cp.sessions_total} sessions are ready. Redeem them when you book this treatment.`,
      );
    },
    onError: () => Alert.alert('Purchase failed', 'Could not buy this course.'),
  });

  const buyProgramMutation = useMutation({
    mutationFn: (programId: string) => purchaseWellnessProgram(id!, programId),
    onSuccess: (cp) => {
      qc.invalidateQueries({ queryKey: ['my-wellness-programs', id] });
      const total = cp.credits.reduce((sum, c) => sum + c.total, 0);
      Alert.alert(
        'Program added',
        `${total} prepaid sessions across ${cp.credits.length} service${cp.credits.length === 1 ? '' : 's'}. Redeem when you book.`,
      );
    },
    onError: () => Alert.alert('Purchase failed', 'Could not buy this program.'),
  });

  const checkInMutation = useMutation({
    mutationFn: () => selfCheckIn(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-check-ins'] });
      Alert.alert('Checked in', 'Have a great session.');
    },
    onError: (e: unknown) => {
      const msg =
        e && typeof e === 'object' && 'body' in e
          ? typeof (e as { body: unknown }).body === 'object' &&
            (e as { body: { detail?: unknown } }).body?.detail
            ? String((e as { body: { detail: unknown } }).body.detail)
            : 'Could not check in'
          : 'Could not check in';
      Alert.alert('Check-in failed', msg);
    },
  });

  const onBookClass = (session: ClassSession) => {
    if (!loggedIn) {
      Alert.alert('Sign in', 'Please sign in to book a class.');
      return;
    }
    if (session.seats_left <= 0) {
      Alert.alert('Class full', 'This session is fully booked.');
      return;
    }
    const canCredits = creditsForVendor >= session.credit_cost;
    const canMembership = hasMembership && session.membership_eligible;

    if (!canCredits && !canMembership) {
      Alert.alert(
        'Credits needed',
        'Buy a class pack below or join a membership to book this class.',
      );
      return;
    }

    const options: { text: string; onPress?: () => void; style?: 'cancel' }[] =
      [];
    if (canCredits) {
      options.push({
        text: `Use ${session.credit_cost} credit${session.credit_cost === 1 ? '' : 's'}`,
        onPress: () =>
          bookMutation.mutate({ sessionId: session.id, method: 'package' }),
      });
    }
    if (canMembership) {
      options.push({
        text: 'Use membership',
        onPress: () =>
          bookMutation.mutate({ sessionId: session.id, method: 'membership' }),
      });
    }
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(session.title, 'How would you like to book?', options);
  };

  const subscribeMutation = useMutation({
    mutationFn: (planId: string) => subscribe(planId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subscriptions', 'me'] });
      Alert.alert(
        'Subscribed',
        "You're in. Manage your membership from the Profile tab.",
      );
    },
    onError: (e: unknown) => {
      const msg =
        e && typeof e === 'object' && 'body' in e
          ? typeof (e as { body: unknown }).body === 'object'
              && (e as { body: { detail?: unknown } }).body?.detail
            ? String((e as { body: { detail: unknown } }).body.detail)
            : 'Could not subscribe'
          : 'Could not subscribe';
      Alert.alert('Subscribe failed', msg);
    },
  });

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator color="#4a9eff" />
      </SafeAreaView>
    );
  }

  if (isError || !vendor) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-bg px-8">
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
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
    <GradientBackground variant="app">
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
                style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(11, 22, 38, 0.6)' }}
              />
            </>
          )}
          <SafeAreaView edges={['top']} className="flex-1 px-7 pt-2">
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              className="h-10 w-10 items-center justify-center rounded-full bg-bg/60"
            >
              <Feather name="arrow-left" size={18} color="#eaf2fb" />
            </Pressable>
            <View className="mt-auto pb-8">
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[10px] uppercase tracking-widest text-accent"
              >
                {vendor.category.replaceAll('_', ' ')}
              </Text>
              <Text
                style={{ fontFamily: 'Inter_700Bold' }}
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
                <Feather name="star" size={14} color="#4a9eff" />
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
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-6 text-[17px] leading-[26px] text-cream"
            >
              {vendor.description}
            </Text>
          )}
        </View>

        {services && services.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Services" />
            <View className="mt-4 gap-3">
              {services.map((s) => {
                const owned = sessionsForService(s.id);
                return (
                  <View
                    key={s.id}
                    className="rounded-3xl border border-bg-elevated bg-bg-surface p-5"
                  >
                    <View className="flex-row items-start justify-between">
                      <View className="flex-1 pr-3">
                        <Text
                          style={{ fontFamily: 'Inter_700Bold' }}
                          className="text-[20px] text-cream"
                        >
                          {s.name}
                        </Text>
                        <Text
                          style={{ fontFamily: 'Inter_400Regular' }}
                          className="mt-1 text-[12px] text-cream-dim"
                        >
                          {s.duration_minutes} min
                          {owned > 0 ? ` · ${owned} prepaid session${owned === 1 ? '' : 's'}` : ''}
                        </Text>
                        {s.description && (
                          <Text
                            style={{ fontFamily: 'Inter_400Regular' }}
                            className="mt-2 text-[13px] text-cream-muted"
                          >
                            {s.description}
                          </Text>
                        )}
                      </View>
                      <Text
                        style={{ fontFamily: 'Inter_700Bold' }}
                        className="text-[18px] text-accent"
                      >
                        {formatPrice(s.price_amount_cents, s.price_currency)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        if (!loggedIn) {
                          Alert.alert('Sign in', 'Please sign in to book.');
                          return;
                        }
                        setBookingServiceId(s.id);
                      }}
                      className="mt-4 self-start rounded-full bg-accent px-5 py-2.5"
                    >
                      <Text
                        style={{ fontFamily: 'Inter_500Medium' }}
                        className="text-sm text-bg"
                      >
                        {owned > 0 ? 'Book · use session' : 'Book'}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {hasMembership && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="You're a member" />
            <Pressable
              onPress={() => {
                if (checkInMutation.isPending) return;
                Alert.alert(
                  'Check in',
                  'Tap confirm when you arrive.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Check in',
                      onPress: () => checkInMutation.mutate(),
                    },
                  ],
                );
              }}
              disabled={checkInMutation.isPending}
              className="mt-4 flex-row items-center justify-between rounded-3xl bg-cream p-5"
            >
              <View className="flex-1 pr-3">
                <Text
                  style={{ fontFamily: 'Inter_700Bold' }}
                  className="text-[20px] text-ink"
                >
                  Check in
                </Text>
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="mt-0.5 text-xs text-ink-muted"
                >
                  Log your visit with your active membership.
                </Text>
              </View>
              <Feather
                name={checkInMutation.isPending ? 'loader' : 'arrow-right'}
                size={20}
                color="#0b1626"
              />
            </Pressable>
          </View>
        )}

        {plans && plans.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Become a member" />
            <View className="mt-4 gap-3">
              {plans.map((p) => (
                <PlanCard
                  key={p.id}
                  plan={p}
                  subscribing={subscribeMutation.isPending}
                  onSubscribe={() => {
                    Alert.alert(
                      `Subscribe to ${p.name}?`,
                      `You'll be charged ${(p.price_amount_cents / 100).toFixed(0)} ${p.price_currency} ${BILLING_LABEL[p.billing_period]} starting now.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Subscribe',
                          onPress: () => subscribeMutation.mutate(p.id),
                        },
                      ],
                    );
                  }}
                />
              ))}
            </View>
          </View>
        )}

        {classes && classes.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Classes" />
            {loggedIn && creditsForVendor > 0 && (
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="mt-2 text-[12px] text-accent"
              >
                {creditsForVendor} credit{creditsForVendor === 1 ? '' : 's'} available
              </Text>
            )}
            <View className="mt-4 gap-3">
              {classes.slice(0, 12).map((s) => (
                <ClassSessionCard
                  key={s.id}
                  session={s}
                  booking={bookMutation.isPending}
                  onBook={() => onBookClass(s)}
                />
              ))}
            </View>
          </View>
        )}

        {classPackages && classPackages.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Class packs" />
            <View className="mt-4 gap-3">
              {classPackages.map((p) => (
                <View
                  key={p.id}
                  className="rounded-3xl border border-bg-elevated bg-bg-surface p-5"
                >
                  <View className="flex-row items-start justify-between">
                    <Text
                      style={{ fontFamily: 'Inter_700Bold' }}
                      className="text-[20px] text-cream"
                    >
                      {p.name}
                    </Text>
                    <Text
                      style={{ fontFamily: 'Inter_700Bold' }}
                      className="text-[20px] text-accent"
                    >
                      {formatPrice(p.price_amount_cents, p.price_currency)}
                    </Text>
                  </View>
                  <Text
                    style={{ fontFamily: 'Inter_400Regular' }}
                    className="mt-1 text-[12px] text-cream-dim"
                  >
                    {p.credit_count} credits · valid {p.validity_days} days
                  </Text>
                  {p.description && (
                    <Text
                      style={{ fontFamily: 'Inter_400Regular' }}
                      className="mt-2 text-[13px] text-cream-muted"
                    >
                      {p.description}
                    </Text>
                  )}
                  <Pressable
                    onPress={() => {
                      if (!loggedIn) {
                        Alert.alert('Sign in', 'Please sign in to buy a package.');
                        return;
                      }
                      Alert.alert(
                        `Buy ${p.name}?`,
                        `${formatPrice(p.price_amount_cents, p.price_currency)} for ${p.credit_count} class credits.`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Buy',
                            onPress: () => purchaseMutation.mutate(p.id),
                          },
                        ],
                      );
                    }}
                    disabled={purchaseMutation.isPending}
                    className="mt-4 self-start rounded-full bg-accent px-5 py-2.5"
                  >
                    <Text
                      style={{ fontFamily: 'Inter_500Medium' }}
                      className="text-sm text-bg"
                    >
                      Buy pack
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}

        {treatmentPackages && treatmentPackages.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Treatment courses" />
            <View className="mt-4 gap-3">
              {treatmentPackages.map((p) => {
                const owned = sessionsForService(p.service_id);
                return (
                  <View
                    key={p.id}
                    className="rounded-3xl border border-bg-elevated bg-bg-surface p-5"
                  >
                    <View className="flex-row items-start justify-between">
                      <Text
                        style={{ fontFamily: 'Inter_700Bold' }}
                        className="flex-1 pr-3 text-[20px] text-cream"
                      >
                        {p.name}
                      </Text>
                      <Text
                        style={{ fontFamily: 'Inter_700Bold' }}
                        className="text-[20px] text-accent"
                      >
                        {formatPrice(p.price_amount_cents, p.price_currency)}
                      </Text>
                    </View>
                    <Text
                      style={{ fontFamily: 'Inter_400Regular' }}
                      className="mt-1 text-[12px] text-cream-dim"
                    >
                      {p.session_count} sessions · valid {p.validity_days} days
                      {owned > 0 ? ` · you have ${owned} left` : ''}
                    </Text>
                    {p.description && (
                      <Text
                        style={{ fontFamily: 'Inter_400Regular' }}
                        className="mt-2 text-[13px] text-cream-muted"
                      >
                        {p.description}
                      </Text>
                    )}
                    <Pressable
                      onPress={() => {
                        if (!loggedIn) {
                          Alert.alert('Sign in', 'Please sign in to buy a course.');
                          return;
                        }
                        Alert.alert(
                          `Buy ${p.name}?`,
                          `${formatPrice(p.price_amount_cents, p.price_currency)} for ${p.session_count} prepaid sessions.`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Buy',
                              onPress: () => buyTreatmentMutation.mutate(p.id),
                            },
                          ],
                        );
                      }}
                      disabled={buyTreatmentMutation.isPending}
                      className="mt-4 self-start rounded-full bg-accent px-5 py-2.5"
                    >
                      <Text
                        style={{ fontFamily: 'Inter_500Medium' }}
                        className="text-sm text-bg"
                      >
                        Buy course
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {wellnessPrograms && wellnessPrograms.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Wellness programs" />
            <View className="mt-4 gap-3">
              {wellnessPrograms.map((p) => (
                <ProgramCard
                  key={p.id}
                  program={p}
                  busy={buyProgramMutation.isPending}
                  onBuy={() => {
                    if (!loggedIn) {
                      Alert.alert('Sign in', 'Please sign in to buy a program.');
                      return;
                    }
                    Alert.alert(
                      `Buy ${p.name}?`,
                      `${formatPrice(p.price_amount_cents, p.price_currency)} for the full bundle.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Buy',
                          onPress: () => buyProgramMutation.mutate(p.id),
                        },
                      ],
                    );
                  }}
                />
              ))}
            </View>
          </View>
        )}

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
                      style={{ fontFamily: 'Inter_700Bold' }}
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

        {staff && staff.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="Meet the team" />
            <View className="mt-4 gap-3">
              {staff.map((m) => (
                <StaffCard key={m.id} member={m} />
              ))}
            </View>
          </View>
        )}

        {amenities && amenities.length > 0 && (
          <View className="mt-10 px-7">
            <SectionTitle eyebrow="On site" />
            <View className="mt-4 flex-row flex-wrap gap-2">
              {amenities.map((a) => (
                <View
                  key={a.id}
                  className="rounded-full border border-bg-elevated bg-bg-surface px-3 py-1.5"
                >
                  <Text
                    style={{ fontFamily: 'Inter_400Regular' }}
                    className="text-[12px] text-cream-muted"
                  >
                    ✓ {amenityLabel(a.amenity_key, a.custom_label)}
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
                style={{ fontFamily: 'Inter_400Regular' }}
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
                <Feather name="map-pin" size={13} color="#4a9eff" />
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
                        color={i < r.rating ? '#4a9eff' : '#24405f'}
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
                      style={{ fontFamily: 'Inter_400Regular' }}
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
              style={{ fontFamily: 'Inter_700Bold' }}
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
                <Feather name="gift" size={18} color="#0b1626" />
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                if (!loggedIn) {
                  Alert.alert('Sign in', 'Please sign in to book.');
                  return;
                }
                if (services && services[0]) {
                  setBookingServiceId(services[0].id);
                } else {
                  Alert.alert(
                    'Nothing to book',
                    'This place takes memberships or classes — see the options above.',
                  );
                }
              }}
              className="flex-row items-center gap-2 rounded-full bg-ink px-6"
            >
              <Text
                style={{ fontFamily: 'Inter_600SemiBold' }}
                className="text-sm text-cream"
              >
                Book
              </Text>
              <Feather name="arrow-right" size={16} color="#eaf2fb" />
            </Pressable>
          </View>
        </View>
      </View>

      {bookingServiceId && services && (
        <BookingSheet
          vendorId={vendor.id}
          services={services}
          initialServiceId={bookingServiceId}
          sessionsFor={sessionsForService}
          programCreditsFor={programCreditsForService}
          onClose={() => setBookingServiceId(null)}
          onBooked={() => {
            qc.invalidateQueries({ queryKey: ['my-treatment-packages', id] });
            qc.invalidateQueries({ queryKey: ['my-wellness-programs', id] });
            setBookingServiceId(null);
            Alert.alert('Booked', 'Confirmed — see it in the Bookings tab.');
          }}
        />
      )}
    </GradientBackground>
  );
}

function BookingSheet({
  vendorId,
  services,
  initialServiceId,
  sessionsFor,
  programCreditsFor,
  onClose,
  onBooked,
}: {
  vendorId: string;
  services: Service[];
  initialServiceId: string;
  sessionsFor: (serviceId: string) => number;
  programCreditsFor: (serviceId: string) => number;
  onClose: () => void;
  onBooked: () => void;
}) {
  const [serviceId, setServiceId] = useState(initialServiceId);
  const [pickedIso, setPickedIso] = useState<string>(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return localIsoDate(t);
  });
  const [pickedSlot, setPickedSlot] = useState<string | null>(null);
  const [usePackage, setUsePackage] = useState(false);

  const service = services.find((s) => s.id === serviceId);
  const treatmentOwned = sessionsFor(serviceId);
  const programOwned = programCreditsFor(serviceId);
  const owned = treatmentOwned + programOwned;
  const days = useMemo(() => nextDays(14, 1), []);

  const { data: slots, isLoading: slotsLoading } = useQuery({
    queryKey: ['slots', vendorId, serviceId, pickedIso],
    queryFn: () => listSlots(vendorId, serviceId, pickedIso),
  });

  const book = useMutation({
    mutationFn: () => {
      if (!pickedSlot) throw new Error('Pick a time');
      // Prefer treatment-package redemption when both kinds are held; the
      // backend's create_booking will use whichever flag is set.
      const useTreatment = usePackage && treatmentOwned > 0;
      const useProgram = usePackage && !useTreatment && programOwned > 0;
      return createBooking({
        vendor_id: vendorId,
        service_id: serviceId,
        starts_at: pickedSlot,
        use_treatment_package: useTreatment,
        use_wellness_program: useProgram,
      });
    },
    onSuccess: onBooked,
    onError: (e: unknown) => {
      const msg =
        e && typeof e === 'object' && 'body' in e
          ? typeof (e as { body: unknown }).body === 'object' &&
            (e as { body: { detail?: unknown } }).body?.detail
            ? String((e as { body: { detail: unknown } }).body.detail)
            : 'Could not book'
          : 'Could not book';
      Alert.alert('Booking failed', msg);
    },
  });

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/60" onPress={onClose} />
      <View className="absolute inset-x-0 bottom-0 max-h-[86%] rounded-t-4xl bg-bg-surface p-7 pb-12">
        <View className="mb-1 h-1 w-12 self-center rounded-full bg-bg-elevated" />
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Book
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-2 text-[28px] text-cream"
        >
          Pick a{' '}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            time
          </Text>
        </Text>

        {services.length > 1 && (
          <>
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="mt-5 text-[11px] uppercase tracking-widest text-cream-dim"
            >
              Service
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingTop: 10, paddingRight: 28 }}
            >
              {services.map((s) => {
                const active = s.id === serviceId;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setServiceId(s.id);
                      setPickedSlot(null);
                      setUsePackage(false);
                    }}
                    className={`mr-2 rounded-full px-4 py-2.5 ${active ? 'bg-cream' : 'bg-bg-elevated'}`}
                  >
                    <Text
                      style={{ fontFamily: 'Inter_500Medium' }}
                      className={`text-sm ${active ? 'text-ink' : 'text-cream'}`}
                    >
                      {s.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Date
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 10, paddingRight: 28 }}
        >
          {days.map(({ date, iso }) => {
            const active = iso === pickedIso;
            return (
              <Pressable
                key={iso}
                onPress={() => {
                  setPickedIso(iso);
                  setPickedSlot(null);
                }}
                className={`mr-2 rounded-2xl px-4 py-3 ${active ? 'bg-cream' : 'bg-bg-elevated'}`}
              >
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className={`text-[10px] uppercase tracking-widest ${active ? 'text-accent-deep' : 'text-cream-dim'}`}
                >
                  {date.toLocaleDateString(undefined, { weekday: 'short' })}
                </Text>
                <Text
                  style={{ fontFamily: 'Inter_700Bold' }}
                  className={`mt-1 text-base ${active ? 'text-ink' : 'text-cream'}`}
                >
                  {date.toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                  })}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Available times <Text className="text-cream-dim">(UTC)</Text>
        </Text>
        {slotsLoading ? (
          <ActivityIndicator color="#4a9eff" className="mt-4" />
        ) : !slots || slots.slots.length === 0 ? (
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="mt-4 text-[15px] text-cream-dim"
          >
            Nothing free on this day. Try another.
          </Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: 12, paddingRight: 28 }}
          >
            {slots.slots.map((s: Slot) => {
              const active = pickedSlot === s.starts_at;
              return (
                <Pressable
                  key={s.starts_at}
                  onPress={() => setPickedSlot(s.starts_at)}
                  className={`mr-2 rounded-full px-4 py-2.5 ${active ? 'bg-cream' : 'bg-bg-elevated'}`}
                >
                  <Text
                    style={{ fontFamily: 'Inter_500Medium' }}
                    className={`text-sm ${active ? 'text-ink' : 'text-cream'}`}
                  >
                    {new Date(s.starts_at).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                      timeZone: 'UTC',
                    })}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {owned > 0 && (
          <Pressable
            onPress={() => setUsePackage((v) => !v)}
            className={`mt-6 flex-row items-center justify-between rounded-2xl border p-4 ${usePackage ? 'border-accent bg-accent/10' : 'border-bg-elevated'}`}
          >
            <View className="flex-1 pr-3">
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-sm text-cream"
              >
                Redeem a prepaid session
              </Text>
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="mt-0.5 text-xs text-cream-dim"
              >
                {owned} left · booking is free when redeemed
              </Text>
            </View>
            <Feather
              name={usePackage ? 'check-circle' : 'circle'}
              size={20}
              color={usePackage ? '#4a9eff' : '#647a93'}
            />
          </Pressable>
        )}

        <View className="mt-6 flex-row items-center justify-between">
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-sm text-cream-muted"
          >
            {usePackage && owned > 0
              ? 'Free (1 session)'
              : service
                ? formatPrice(service.price_amount_cents, service.price_currency)
                : ''}
          </Text>
          <Pressable
            onPress={() => book.mutate()}
            disabled={!pickedSlot || book.isPending}
            className="rounded-full bg-cream px-8 py-4"
            style={{ opacity: !pickedSlot || book.isPending ? 0.5 : 1 }}
          >
            <Text
              style={{ fontFamily: 'Inter_600SemiBold' }}
              className="text-base text-ink"
            >
              {book.isPending ? 'Booking…' : 'Confirm'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextDays(n: number, fromOffset = 0): { date: Date; iso: string }[] {
  const out: { date: Date; iso: string }[] = [];
  const today = new Date();
  for (let i = fromOffset; i < n + fromOffset; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    out.push({ date: d, iso: localIsoDate(d) });
  }
  return out;
}

function PlanCard({
  plan,
  subscribing,
  onSubscribe,
}: {
  plan: SubscriptionPlan;
  subscribing: boolean;
  onSubscribe: () => void;
}) {
  const perks = plan.perks
    ? plan.perks
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
  return (
    <View className="rounded-3xl border border-bg-elevated bg-bg-surface p-5">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="text-[22px] leading-[26px] text-cream"
          >
            {plan.name}
          </Text>
          {plan.description && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-1 text-[13px] text-cream-muted"
            >
              {plan.description}
            </Text>
          )}
        </View>
        <View className="items-end">
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="text-[24px] text-cream"
          >
            {formatPrice(plan.price_amount_cents, plan.price_currency)}
          </Text>
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-[10px] uppercase tracking-widest text-cream-dim"
          >
            {BILLING_LABEL[plan.billing_period]}
          </Text>
        </View>
      </View>

      {perks.length > 0 && (
        <View className="mt-4 gap-1.5">
          {perks.map((perk, i) => (
            <View key={i} className="flex-row items-start gap-2">
              <Text className="text-accent">✓</Text>
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="flex-1 text-[13px] leading-[19px] text-cream-muted"
              >
                {perk}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Pressable
        onPress={onSubscribe}
        disabled={subscribing}
        className="mt-5 flex-row items-center justify-center gap-2 rounded-full bg-accent py-3.5"
        style={{ opacity: subscribing ? 0.6 : 1 }}
      >
        <Feather name="zap" size={14} color="#0b1626" />
        <Text
          style={{ fontFamily: 'Inter_600SemiBold' }}
          className="text-sm text-ink"
        >
          {subscribing ? 'Subscribing…' : 'Subscribe'}
        </Text>
      </Pressable>
    </View>
  );
}

function StaffCard({ member }: { member: StaffMember }) {
  return (
    <View className="rounded-3xl border border-bg-elevated bg-bg-surface p-5">
      <View className="flex-row items-start gap-3">
        {member.photo_url ? (
          <Image
            source={{ uri: member.photo_url }}
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              borderWidth: 1,
              borderColor: '#24405f',
            }}
          />
        ) : (
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              borderWidth: 1,
              borderColor: '#24405f',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#0f1f33',
            }}
          >
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-xl text-cream-dim"
            >
              {member.name.slice(0, 1)}
            </Text>
          </View>
        )}
        <View className="flex-1">
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="text-[18px] text-cream"
          >
            {member.name}
          </Text>
          {!!member.title && (
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-[12px] text-accent"
            >
              {member.title}
            </Text>
          )}
          {(member.years_experience != null || member.languages) && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-1 text-[11px] text-cream-dim"
            >
              {member.years_experience != null &&
                `${member.years_experience} yr${member.years_experience === 1 ? '' : 's'} exp`}
              {member.years_experience != null && member.languages && ' · '}
              {member.languages}
            </Text>
          )}
        </View>
      </View>
      {!!member.bio && (
        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-3 text-[13px] leading-[19px] text-cream-muted"
        >
          {member.bio}
        </Text>
      )}
      {member.credentials.length > 0 && (
        <View className="mt-4 gap-1.5 border-t border-bg-elevated pt-3">
          {member.credentials.map((c) => (
            <View key={c.id} className="flex-row items-start gap-2">
              <Text className="text-accent">✓</Text>
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="flex-1 text-[12px] text-cream-muted"
              >
                {c.name}
                {!!c.issuer && (
                  <Text className="text-cream-dim">  · {c.issuer}</Text>
                )}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function ClassSessionCard({
  session,
  booking,
  onBook,
}: {
  session: ClassSession;
  booking: boolean;
  onBook: () => void;
}) {
  const when = new Date(session.starts_at).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  });
  const full = session.seats_left <= 0;
  return (
    <View className="rounded-3xl border border-bg-elevated bg-bg-surface p-5">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <View className="flex-row items-center gap-2">
            <Text
              style={{ fontFamily: 'Inter_700Bold' }}
              className="text-[20px] leading-[24px] text-cream"
            >
              {session.title}
            </Text>
          </View>
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="mt-1 text-[11px] uppercase tracking-widest text-accent"
          >
            {CLASS_TYPE_LABELS[session.class_type]}
          </Text>
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="mt-2 text-[13px] text-cream-muted"
          >
            {when} UTC
          </Text>
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="mt-1 text-[12px] text-cream-dim"
          >
            {full
              ? 'Fully booked'
              : `${session.seats_left} of ${session.capacity} seats left`}
            {' · '}
            {session.credit_cost} credit{session.credit_cost === 1 ? '' : 's'}
          </Text>
        </View>
        <Pressable
          onPress={onBook}
          disabled={booking || full}
          className={`self-start rounded-full px-5 py-2.5 ${
            full ? 'border border-bg-elevated' : 'bg-accent'
          }`}
        >
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className={`text-sm ${full ? 'text-cream-dim' : 'text-bg'}`}
          >
            {full ? 'Full' : 'Book'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function ProgramCard({
  program,
  busy,
  onBuy,
}: {
  program: WellnessProgram;
  busy: boolean;
  onBuy: () => void;
}) {
  return (
    <View className="rounded-3xl border border-bg-elevated bg-bg-surface p-5">
      <View className="flex-row items-start justify-between">
        <Text
          style={{ fontFamily: 'Fraunces_700Bold' }}
          className="flex-1 pr-3 text-[22px] leading-[26px] text-cream"
        >
          {program.name}
        </Text>
        <Text
          style={{ fontFamily: 'Fraunces_700Bold' }}
          className="text-[22px] text-accent"
        >
          {formatPrice(program.price_amount_cents, program.price_currency)}
        </Text>
      </View>
      {program.description && (
        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-2 text-[13px] text-cream-muted"
        >
          {program.description}
        </Text>
      )}
      <View className="mt-4 gap-1.5">
        {program.items.map((it) => (
          <Text
            key={it.id}
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-[13px] text-cream-muted"
          >
            ✓ {it.quantity} × {it.service_name ?? 'Service'}
          </Text>
        ))}
      </View>
      <Text
        style={{ fontFamily: 'Inter_400Regular' }}
        className="mt-3 text-[11px] text-cream-dim"
      >
        Valid {program.validity_days} days
      </Text>
      <Pressable
        onPress={onBuy}
        disabled={busy}
        className="mt-4 self-start rounded-full bg-accent px-5 py-2.5"
        style={{ opacity: busy ? 0.6 : 1 }}
      >
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-sm text-bg"
        >
          Buy program
        </Text>
      </Pressable>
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
