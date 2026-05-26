import { Feather } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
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
import { listMyGiftCards } from '@/api/giftCard';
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
    <SafeAreaView className="flex-1 bg-bg" edges={['top']}>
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
          style={{ fontFamily: 'Fraunces_700Bold' }}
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
                style={{ fontFamily: 'Fraunces_400Regular' }}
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
                style={{ fontFamily: 'Fraunces_400Italic_opsz72' }}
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
              style={{ fontFamily: 'Fraunces_400Regular' }}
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
          <Feather name="chevron-right" size={18} color="#c4b29c" />
        </Pressable>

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
            style={{ fontFamily: 'Fraunces_400Italic_opsz72' }}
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
                    style={{ fontFamily: 'Fraunces_700Bold' }}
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
                    fontFamily: 'Fraunces_400Regular',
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
                      <Feather name="share-2" size={12} color="#8a6b3a" />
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
          <Feather name="log-out" size={14} color="#c4b29c" />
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
          style={{ fontFamily: 'Fraunces_700Bold' }}
          className="mt-2 text-[28px] text-cream"
        >
          Browse{' '}
          <Text
            style={{ fontFamily: 'Fraunces_400Italic_opsz72' }}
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
