import { Feather } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { logout } from '@/api/auth';
import { api } from '@/api/client';
import { formatPrice } from '@/api/booking';
import { listMyCheckIns } from '@/api/checkIn';
import { listMyGiftCards } from '@/api/giftCard';
import { GradientBackground } from '@/components/GradientBackground';
import { listMyTreatmentPackages } from '@/api/treatment';
import { listMyWellnessPrograms } from '@/api/wellnessProgram';
import {
  BILLING_LABEL,
  type SubscriptionDetail,
  cancelSubscription,
  listMySubscriptions,
} from '@/api/subscription';
import { type Region, REGIONS, useRegion } from '@/lib/region';
import { useAuthStore } from '@/store/auth';

interface MeResponse {
  id: string;
  phone: string;
  email: string | null;
  full_name: string | null;
  role: string;
}

export default function ProfileScreen() {
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clear = useAuthStore((s) => s.clear);

  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: () => api<MeResponse>('/api/v1/users/me'),
  });

  const { data: cards } = useQuery({
    queryKey: ['gift-cards', 'me'],
    queryFn: listMyGiftCards,
  });

  const { data: subscriptions } = useQuery({
    queryKey: ['subscriptions', 'me'],
    queryFn: listMySubscriptions,
  });

  const { data: courses } = useQuery({
    queryKey: ['treatment-packages', 'me'],
    queryFn: () => listMyTreatmentPackages(),
  });

  const { data: checkIns } = useQuery({
    queryKey: ['my-check-ins'],
    queryFn: () => listMyCheckIns(15),
  });

  const { data: programs } = useQuery({
    queryKey: ['my-wellness-programs'],
    queryFn: () => listMyWellnessPrograms(),
  });
  const activePrograms = (programs ?? []).filter(
    (p) => p.status === 'active' && p.credits.some((c) => c.remaining > 0),
  );

  const activeCourses = (courses ?? []).filter(
    (c) => c.status === 'active' && c.sessions_remaining > 0,
  );

  const qc = useQueryClient();
  const cancelSub = useMutation({
    mutationFn: (subId: string) => cancelSubscription(subId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subscriptions', 'me'] });
      Alert.alert(
        'Cancellation scheduled',
        "You'll keep access through the end of the current period.",
      );
    },
  });

  const { region, setRegion } = useRegion();
  const [regionPickerOpen, setRegionPickerOpen] = useState(false);

  const onLogout = async () => {
    if (refreshToken) {
      try {
        await logout(refreshToken);
      } catch {
        // ignore — clear locally anyway
      }
    }
    await clear();
  };

  const activeCards = cards?.filter((c) => c.status === 'active') ?? [];

  return (
    <GradientBackground variant="app">
      <SafeAreaView className="flex-1" edges={['top']}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 28,
          paddingTop: 8,
          paddingBottom: 40,
        }}
      >
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-xs uppercase tracking-widest text-accent"
        >
          You
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-3 text-[40px] leading-[44px] text-cream"
        >
          Profile
        </Text>

        <View className="mt-8 rounded-3xl bg-bg-surface p-6">
          {isLoading ? (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-cream-muted"
            >
              Loading…
            </Text>
          ) : data ? (
            <>
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[10px] uppercase tracking-widest text-cream-dim"
              >
                Phone
              </Text>
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="mt-1.5 text-[20px] text-cream"
              >
                {data.phone}
              </Text>
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="mt-5 text-[10px] uppercase tracking-widest text-cream-dim"
              >
                Role
              </Text>
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="mt-1.5 text-base text-cream"
              >
                {data.role.replaceAll('_', ' ')}
              </Text>
            </>
          ) : (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-cream-muted"
            >
              Could not load profile.
            </Text>
          )}
        </View>

        {/* Region row */}
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-10 text-[11px] uppercase tracking-widest text-accent"
        >
          Region
        </Text>
        <Pressable
          onPress={() => setRegionPickerOpen(true)}
          className="mt-3 flex-row items-center justify-between rounded-3xl bg-bg-surface p-5"
        >
          <View>
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-[18px] text-cream"
            >
              {region.flag}  {region.name}
            </Text>
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-1 text-xs text-cream-muted"
            >
              Prices &amp; suggestions localized for {region.currency}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color="#9fb4cb" />
        </Pressable>

        {/* Memberships */}
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-10 text-[11px] uppercase tracking-widest text-accent"
        >
          Memberships
        </Text>
        {!subscriptions || subscriptions.length === 0 ? (
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="mt-3 text-[14px] text-cream-dim"
          >
            Subscribe to a vendor (gym, yoga studio…) and your memberships
            will live here.
          </Text>
        ) : (
          <View className="mt-3 gap-3">
            {subscriptions.map((s) => (
              <SubscriptionRow
                key={s.id}
                subscription={s}
                onCancel={() => {
                  Alert.alert(
                    `Cancel ${s.vendor_name}?`,
                    `You'll keep access until ${new Date(s.current_period_end).toLocaleDateString()}, then the membership ends.`,
                    [
                      { text: 'Keep it', style: 'cancel' },
                      {
                        text: 'Cancel membership',
                        style: 'destructive',
                        onPress: () => cancelSub.mutate(s.id),
                      },
                    ],
                  );
                }}
              />
            ))}
          </View>
        )}

        {/* Recent check-ins (gym / fitness members) */}
        {checkIns && checkIns.length > 0 && (
          <>
            <View className="mt-10 flex-row items-center justify-between">
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[11px] uppercase tracking-widest text-accent"
              >
                Recent check-ins
              </Text>
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="text-xs text-cream-dim"
              >
                {checkIns.length} of last
              </Text>
            </View>
            <View className="mt-3 gap-2">
              {checkIns.map((c) => {
                const when = new Date(c.checked_in_at);
                return (
                  <View
                    key={c.id}
                    className="flex-row items-center justify-between rounded-2xl bg-bg-surface p-4"
                  >
                    <View className="flex-1 pr-3">
                      <Text
                        style={{ fontFamily: 'Inter_500Medium' }}
                        className="text-sm text-cream"
                      >
                        {c.vendor_name ?? 'Vendor'}
                      </Text>
                      <Text
                        style={{ fontFamily: 'Inter_400Regular' }}
                        className="mt-0.5 text-[11px] text-cream-dim"
                      >
                        {when.toLocaleString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>
                    <View
                      className={`rounded-full px-2.5 py-0.5 ${
                        c.source === 'self' ? 'bg-accent/15' : 'bg-sage/15'
                      }`}
                    >
                      <Text
                        style={{ fontFamily: 'Inter_500Medium' }}
                        className={`text-[9px] uppercase tracking-widest ${
                          c.source === 'self' ? 'text-accent' : 'text-sage'
                        }`}
                      >
                        {c.source === 'self' ? 'Self' : 'Desk'}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* Treatment courses */}
        <View className="mt-10 flex-row items-center justify-between">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[11px] uppercase tracking-widest text-accent"
          >
            My courses
          </Text>
          {activeCourses.length > 0 && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-xs text-cream-dim"
            >
              {activeCourses.length} active
            </Text>
          )}
        </View>
        {!courses || courses.length === 0 ? (
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="mt-3 text-[14px] text-cream-dim"
          >
            Prepaid treatment courses you buy (e.g. a 6-session laser course)
            show up here with sessions remaining.
          </Text>
        ) : (
          <View className="mt-3 gap-3">
            {courses.map((c) => {
              const used = c.status !== 'active' || c.sessions_remaining <= 0;
              return (
                <View
                  key={c.id}
                  className={`rounded-3xl p-5 ${
                    used
                      ? 'border border-bg-elevated bg-bg-surface'
                      : 'bg-cream'
                  }`}
                >
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-3">
                      <Text
                        style={{ fontFamily: 'Inter_700Bold' }}
                        className={`text-[18px] ${used ? 'text-cream-dim' : 'text-ink'}`}
                      >
                        {c.service_name ?? 'Treatment course'}
                      </Text>
                      {c.vendor_name && (
                        <Text
                          style={{ fontFamily: 'Inter_400Regular' }}
                          className={`mt-0.5 text-xs ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                        >
                          {c.vendor_name}
                        </Text>
                      )}
                    </View>
                    <Text
                      style={{ fontFamily: 'Inter_700Bold' }}
                      className={`text-[24px] ${used ? 'text-cream-dim' : 'text-ink'}`}
                    >
                      {c.sessions_remaining}
                      <Text
                        style={{ fontFamily: 'Inter_400Regular' }}
                        className={`text-[12px] ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                      >
                        /{c.sessions_total}
                      </Text>
                    </Text>
                  </View>
                  <Text
                    style={{ fontFamily: 'Inter_400Regular' }}
                    className={`mt-3 text-xs ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                  >
                    {used
                      ? c.status === 'expired'
                        ? 'Expired'
                        : 'All sessions used'
                      : `${c.sessions_remaining} session${c.sessions_remaining === 1 ? '' : 's'} left · expires ${new Date(c.expires_at).toLocaleDateString()}`}
                  </Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Wellness programs */}
        {programs && programs.length > 0 && (
          <>
            <View className="mt-10 flex-row items-center justify-between">
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="text-[11px] uppercase tracking-widest text-accent"
              >
                My programs
              </Text>
              {activePrograms.length > 0 && (
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="text-xs text-cream-dim"
                >
                  {activePrograms.length} active
                </Text>
              )}
            </View>
            <View className="mt-3 gap-3">
              {programs.map((cp) => {
                const totalLeft = cp.credits.reduce(
                  (s, c) => s + c.remaining,
                  0,
                );
                const totalAll = cp.credits.reduce(
                  (s, c) => s + c.total,
                  0,
                );
                const used = cp.status !== 'active' || totalLeft <= 0;
                return (
                  <View
                    key={cp.id}
                    className={`rounded-3xl p-5 ${
                      used
                        ? 'border border-bg-elevated bg-bg-surface'
                        : 'bg-cream'
                    }`}
                  >
                    <View className="flex-row items-start justify-between">
                      <View className="flex-1 pr-3">
                        <Text
                          style={{ fontFamily: 'Fraunces_700Bold' }}
                          className={`text-[18px] ${used ? 'text-cream-dim' : 'text-ink'}`}
                        >
                          {cp.program_name ?? 'Wellness program'}
                        </Text>
                        {cp.vendor_name && (
                          <Text
                            style={{ fontFamily: 'Inter_400Regular' }}
                            className={`mt-0.5 text-xs ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                          >
                            {cp.vendor_name}
                          </Text>
                        )}
                      </View>
                      <Text
                        style={{ fontFamily: 'Fraunces_700Bold' }}
                        className={`text-[20px] ${used ? 'text-cream-dim' : 'text-ink'}`}
                      >
                        {totalLeft}
                        <Text
                          style={{ fontFamily: 'Inter_400Regular' }}
                          className={`text-[12px] ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                        >
                          /{totalAll}
                        </Text>
                      </Text>
                    </View>
                    <View className="mt-3 gap-1">
                      {cp.credits.map((c) => (
                        <Text
                          key={c.id}
                          style={{ fontFamily: 'Inter_400Regular' }}
                          className={`text-xs ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                        >
                          {c.remaining}/{c.total} {c.service_name ?? 'service'}
                        </Text>
                      ))}
                    </View>
                    <Text
                      style={{ fontFamily: 'Inter_400Regular' }}
                      className={`mt-3 text-[11px] ${used ? 'text-cream-dim' : 'text-ink-muted'}`}
                    >
                      {used
                        ? cp.status === 'expired'
                          ? 'Expired'
                          : 'All sessions used'
                        : `Expires ${new Date(cp.expires_at).toLocaleDateString()}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          </>
        )}

        <View className="mt-10 flex-row items-center justify-between">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[11px] uppercase tracking-widest text-accent"
          >
            Gift cards
          </Text>
          {(cards?.length ?? 0) > 0 && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-xs text-cream-dim"
            >
              {activeCards.length} active
            </Text>
          )}
        </View>

        {(cards ?? []).length === 0 ? (
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="mt-3 text-[14px] text-cream-dim"
          >
            Gift cards you purchase will appear here.
          </Text>
        ) : (
          <View className="mt-4 gap-3">
            {cards!.map((c) => (
              <View
                key={c.id}
                className={`rounded-3xl p-5 ${
                  c.status === 'active'
                    ? 'bg-cream'
                    : 'border border-bg-elevated bg-bg-surface'
                }`}
              >
                <View className="flex-row items-center justify-between">
                  <Text
                    style={{ fontFamily: 'Inter_700Bold' }}
                    className={`text-[24px] ${
                      c.status === 'active' ? 'text-ink' : 'text-cream-dim'
                    }`}
                  >
                    {formatPrice(c.current_balance_cents, c.currency)}
                  </Text>
                  <Text
                    style={{ fontFamily: 'Inter_500Medium' }}
                    className={`text-[10px] uppercase tracking-widest ${
                      c.status === 'active' ? 'text-accent-deep' : 'text-cream-dim'
                    }`}
                  >
                    {c.status}
                  </Text>
                </View>
                <Text
                  selectable
                  style={{
                    fontFamily: 'Inter_400Regular',
                    letterSpacing: 2,
                  }}
                  className={`mt-3 text-[17px] ${
                    c.status === 'active' ? 'text-ink' : 'text-cream-muted'
                  }`}
                >
                  {c.code}
                </Text>
                {c.status === 'active' && (
                  <View className="mt-4 flex-row items-center justify-between">
                    <Text
                      style={{ fontFamily: 'Inter_400Regular' }}
                      className="text-xs text-ink-muted"
                    >
                      Expires {new Date(c.expires_at).toLocaleDateString()}
                    </Text>
                    <Pressable
                      onPress={() =>
                        Share.share({
                          message: `Use this Revibe gift card code at checkout: ${c.code}`,
                        })
                      }
                      className="flex-row items-center gap-1.5"
                    >
                      <Feather name="share-2" size={12} color="#2b6fc4" />
                      <Text
                        style={{ fontFamily: 'Inter_500Medium' }}
                        className="text-xs text-accent-deep"
                      >
                        Share
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}

        <Pressable
          onPress={onLogout}
          className="mt-12 flex-row items-center justify-center gap-2 rounded-full border border-bg-elevated py-4"
        >
          <Feather name="log-out" size={14} color="#9fb4cb" />
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-sm text-cream"
          >
            Sign out
          </Text>
        </Pressable>
      </ScrollView>

      <RegionPickerModal
        open={regionPickerOpen}
        current={region}
        onClose={() => setRegionPickerOpen(false)}
        onPick={async (r) => {
          await setRegion(r);
          setRegionPickerOpen(false);
        }}
      />
      </SafeAreaView>
    </GradientBackground>
  );
}

function SubscriptionRow({
  subscription,
  onCancel,
}: {
  subscription: SubscriptionDetail;
  onCancel: () => void;
}) {
  const cancelling = subscription.cancel_at_period_end;
  const expired =
    subscription.status === 'expired' ||
    subscription.status === 'cancelled';

  return (
    <View
      className={`rounded-3xl border p-5 ${
        expired
          ? 'border-bg-elevated bg-bg-surface opacity-60'
          : cancelling
            ? 'border-amber-500/30 bg-amber-500/5'
            : 'border-bg-elevated bg-bg-surface'
      }`}
    >
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="text-[18px] text-cream"
          >
            {subscription.vendor_name}
          </Text>
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="mt-1 text-[12px] text-cream-muted"
          >
            {subscription.plan.name} ·{' '}
            {formatPrice(
              subscription.plan.price_amount_cents,
              subscription.plan.price_currency,
            )}{' '}
            {BILLING_LABEL[subscription.plan.billing_period]}
          </Text>
        </View>
        <View
          className={`rounded-full px-2.5 py-0.5 ${
            expired
              ? 'bg-bg-elevated'
              : cancelling
                ? 'bg-amber-500/10'
                : 'bg-emerald-500/10'
          }`}
        >
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className={`text-[10px] uppercase tracking-widest ${
              expired
                ? 'text-cream-dim'
                : cancelling
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {subscription.status === 'expired'
              ? 'Ended'
              : cancelling
                ? 'Ends soon'
                : 'Active'}
          </Text>
        </View>
      </View>

      <Text
        style={{ fontFamily: 'Inter_400Regular' }}
        className="mt-3 text-[11px] text-cream-dim"
      >
        {cancelling
          ? `Access until ${new Date(subscription.current_period_end).toLocaleDateString()}`
          : expired
            ? `Ended ${new Date(subscription.current_period_end).toLocaleDateString()}`
            : `Renews ${new Date(subscription.current_period_end).toLocaleDateString()}`}
      </Text>

      {!cancelling && !expired && (
        <Pressable
          onPress={onCancel}
          className="mt-4 self-start rounded-full border border-bg-elevated px-3 py-1.5"
        >
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-xs text-cream-muted"
          >
            Cancel at period end
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function RegionPickerModal({
  open,
  current,
  onClose,
  onPick,
}: {
  open: boolean;
  current: Region;
  onClose: () => void;
  onPick: (r: Region) => void | Promise<void>;
}) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/60" onPress={onClose} />
      <View className="absolute inset-x-0 bottom-0 rounded-t-4xl bg-bg-surface p-7 pb-12">
        <View className="mb-1 h-1 w-12 self-center rounded-full bg-bg-elevated" />
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Region
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-2 text-[28px] text-cream"
        >
          Browse{' '}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            locally
          </Text>
        </Text>
        <ScrollView className="mt-5 max-h-[420px]">
          {REGIONS.map((r) => {
            const active = r.country === current.country;
            return (
              <Pressable
                key={r.country}
                onPress={() => onPick(r)}
                className={`mb-1 flex-row items-center justify-between rounded-2xl px-4 py-4 ${
                  active ? 'bg-cream' : 'bg-bg-elevated'
                }`}
              >
                <View className="flex-row items-center gap-3">
                  <Text className="text-xl">{r.flag}</Text>
                  <Text
                    style={{ fontFamily: 'Inter_500Medium' }}
                    className={
                      active ? 'text-[15px] text-ink' : 'text-[15px] text-cream'
                    }
                  >
                    {r.name}
                  </Text>
                </View>
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className={
                    active
                      ? 'text-xs text-accent-deep'
                      : 'text-xs text-cream-muted'
                  }
                >
                  {r.currency}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}
