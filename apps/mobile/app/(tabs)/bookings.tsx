import { Feather } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  type Booking,
  type CancellationQuote,
  type RescheduleQuote,
  cancelBooking,
  cancellationQuote,
  formatPrice,
  listMyBookings,
  listPendingFees,
  listSlots,
  rescheduleBooking,
  rescheduleQuote,
} from '@/api/booking';
import { GradientBackground } from '@/components/GradientBackground';
import { listMyReviews } from '@/api/reviews';

export default function BookingsScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<Booking | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['bookings', 'me'],
    queryFn: listMyBookings,
  });

  const { data: myReviews } = useQuery({
    queryKey: ['reviews', 'me'],
    queryFn: listMyReviews,
  });

  const { data: pendingFees } = useQuery({
    queryKey: ['pending-fees', 'me'],
    queryFn: listPendingFees,
  });

  const reviewedBookingIds = useMemo(
    () => new Set(myReviews?.map((r) => r.booking_id) ?? []),
    [myReviews],
  );

  return (
    <GradientBackground variant="app">
      <SafeAreaView className="flex-1" edges={['top']}>
      <View className="px-7 pt-2">
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-xs uppercase tracking-widest text-accent"
        >
          Your time
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-3 text-[40px] leading-[44px] text-cream"
        >
          Bookings
        </Text>
        {pendingFees && pendingFees.length > 0 && (
          <View className="mt-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-[10px] uppercase tracking-widest text-amber-300"
            >
              Outstanding cancellation fee
            </Text>
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-2 text-[15px] text-cream"
            >
              {pendingFees
                .map((f) => formatPrice(f.amount_cents, f.currency))
                .join(' · ')}{' '}
              will be added to your next booking.
            </Text>
          </View>
        )}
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
            Could not load bookings.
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
          data={data ?? []}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{
            paddingHorizontal: 28,
            paddingTop: 22,
            paddingBottom: 40,
          }}
          ItemSeparatorComponent={() => <View className="h-3" />}
          renderItem={({ item }) => (
            <BookingRow
              booking={item}
              alreadyReviewed={reviewedBookingIds.has(item.id)}
              onReview={() =>
                router.push({ pathname: '/booking/[id]/review', params: { id: item.id } })
              }
              onCancel={() => setCancelTarget(item)}
              onReschedule={() => setRescheduleTarget(item)}
            />
          )}
          ListEmptyComponent={
            <View className="mt-16 items-center px-6">
              <Feather name="calendar" size={28} color="#647a93" />
              <Text
                style={{ fontFamily: 'Inter_500Medium' }}
                className="mt-5 text-center text-[18px] text-cream-dim"
              >
                No bookings yet.
              </Text>
              <Text
                style={{ fontFamily: 'Inter_400Regular' }}
                className="mt-2 text-center text-[13px] text-cream-dim"
              >
                Ask the Concierge to find something nice.
              </Text>
            </View>
          }
        />
      )}

      {cancelTarget && (
        <CancelSheet
          booking={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onCancelled={() => {
            setCancelTarget(null);
            qc.invalidateQueries({ queryKey: ['bookings', 'me'] });
            qc.invalidateQueries({ queryKey: ['pending-fees', 'me'] });
          }}
        />
      )}

      {rescheduleTarget && (
        <RescheduleSheet
          booking={rescheduleTarget}
          onClose={() => setRescheduleTarget(null)}
          onRescheduled={() => {
            setRescheduleTarget(null);
            qc.invalidateQueries({ queryKey: ['bookings', 'me'] });
          }}
        />
      )}
      </SafeAreaView>
    </GradientBackground>
  );
}

function BookingRow({
  booking,
  alreadyReviewed,
  onReview,
  onCancel,
  onReschedule,
}: {
  booking: Booking;
  alreadyReviewed: boolean;
  onReview: () => void;
  onCancel: () => void;
  onReschedule: () => void;
}) {
  const start = new Date(booking.starts_at);
  const end = new Date(booking.ends_at);
  const isPast = end.getTime() < Date.now();
  const canReview = isPast && booking.status !== 'cancelled' && !alreadyReviewed;
  const canCancel =
    !isPast &&
    booking.status !== 'cancelled' &&
    booking.status !== 'completed' &&
    booking.status !== 'no_show';
  // Same window as cancel — see backend `can_reschedule`. We still call the
  // quote endpoint inside the sheet to be sure, this just gates the button.
  const canReschedule = canCancel;
  const wasRescheduled = (booking.rescheduled_count ?? 0) > 0;

  const date = start.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const time = start.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <View className="rounded-3xl bg-bg-surface p-6">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-[10px] uppercase tracking-widest text-accent"
            >
              {booking.status.replaceAll('_', ' ')}
            </Text>
            {booking.parent_booking_id && (
              <View className="rounded-full bg-sky-500/15 px-2 py-0.5">
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-[9px] uppercase tracking-widest text-sky-300"
                >
                  Follow-up
                </Text>
              </View>
            )}
            {booking.treatment_package_id && (
              <View className="rounded-full bg-bg-elevated px-2 py-0.5">
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-[9px] uppercase tracking-widest text-cream-muted"
                >
                  Course session
                </Text>
              </View>
            )}
          </View>
          <Text
            style={{ fontFamily: 'Inter_700Bold' }}
            className="mt-2 text-[22px] leading-[26px] text-cream"
          >
            {date}
          </Text>
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[15px] text-cream-muted"
          >
            at {time}
          </Text>
        </View>
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-base text-accent"
        >
          {formatPrice(booking.total_amount_cents, booking.currency)}
        </Text>
      </View>
      {booking.notes && (
        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-3 text-xs text-cream-muted"
        >
          {booking.notes}
        </Text>
      )}

      {booking.status === 'cancelled' && booking.cancellation_reason && (
        <View className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/5 p-3">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[10px] uppercase tracking-widest text-red-300"
          >
            Cancelled by {booking.cancelled_by ?? 'system'}
          </Text>
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="mt-1 text-xs text-cream-muted"
          >
            {booking.cancellation_reason}
          </Text>
        </View>
      )}

      {wasRescheduled && (
        <View className="mt-3 self-start rounded-full bg-bg-elevated px-3 py-1">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[10px] uppercase tracking-widest text-cream-muted"
          >
            Rescheduled · {booking.rescheduled_count}×
          </Text>
        </View>
      )}

      {booking.followup_recommended_at &&
        booking.status !== 'cancelled' && (
          <View className="mt-3 rounded-2xl border border-accent/30 bg-accent/5 p-3">
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-[10px] uppercase tracking-widest text-accent"
            >
              Follow-up suggested
            </Text>
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-1 text-xs text-cream-muted"
            >
              Your clinic recommends a follow-up around{' '}
              {new Date(booking.followup_recommended_at).toLocaleDateString(
                undefined,
                { day: 'numeric', month: 'long' },
              )}
              .
            </Text>
          </View>
        )}

      <View className="mt-4 flex-row flex-wrap gap-2">
        {canReview && (
          <Pressable
            onPress={onReview}
            className="flex-row items-center gap-2 rounded-full border border-accent px-4 py-2.5"
          >
            <Feather name="star" size={13} color="#4a9eff" />
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-sm text-accent"
            >
              Leave a review
            </Text>
          </Pressable>
        )}
        {canReschedule && (
          <Pressable
            onPress={onReschedule}
            className="flex-row items-center gap-2 rounded-full border border-bg-elevated px-4 py-2.5"
          >
            <Feather name="calendar" size={13} color="#9fb4cb" />
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-sm text-cream-muted"
            >
              Reschedule
            </Text>
          </Pressable>
        )}
        {canCancel && (
          <Pressable
            onPress={onCancel}
            className="flex-row items-center gap-2 rounded-full border border-bg-elevated px-4 py-2.5"
          >
            <Feather name="x" size={13} color="#9fb4cb" />
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-sm text-cream-muted"
            >
              Cancel
            </Text>
          </Pressable>
        )}
      </View>

      {isPast && alreadyReviewed && (
        <View className="mt-3 flex-row items-center gap-1.5">
          <Feather name="check-circle" size={12} color="#5eb89a" />
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-xs text-cream-dim"
          >
            Thanks for the review
          </Text>
        </View>
      )}
    </View>
  );
}

function CancelSheet({
  booking,
  onClose,
  onCancelled,
}: {
  booking: Booking;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = useState('');
  const { data: quote } = useQuery<CancellationQuote>({
    queryKey: ['cancel-quote', booking.id],
    queryFn: () => cancellationQuote(booking.id),
  });
  const mutation = useMutation({
    mutationFn: () => cancelBooking(booking.id, reason.trim() || undefined),
    onSuccess: onCancelled,
    onError: () =>
      Alert.alert('Could not cancel', 'Please try again in a moment.'),
  });

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/60" onPress={onClose} />
      <View className="absolute inset-x-0 bottom-0 rounded-t-4xl bg-bg-surface p-7 pb-12">
        <View className="mb-1 h-1 w-12 self-center rounded-full bg-bg-elevated" />
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Cancel booking
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-2 text-[28px] text-cream"
        >
          Are you{' '}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            sure
          </Text>
          ?
        </Text>

        {quote && (
          <View
            className={`mt-5 rounded-2xl border p-4 ${
              quote.will_charge_fee
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-emerald-500/40 bg-emerald-500/10'
            }`}
          >
            {quote.will_charge_fee ? (
              <>
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-[11px] uppercase tracking-widest text-amber-300"
                >
                  Late cancellation
                </Text>
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="mt-2 text-[15px] leading-6 text-cream"
                >
                  Cancelling within {quote.free_cancellation_hours}h of the
                  start time. A{' '}
                  <Text className="text-amber-300">
                    {formatPrice(quote.fee_amount_cents, quote.fee_currency)}
                  </Text>{' '}
                  fee will be added to your next booking.
                </Text>
              </>
            ) : (
              <>
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-[11px] uppercase tracking-widest text-emerald-300"
                >
                  Free cancellation
                </Text>
                <Text
                  style={{ fontFamily: 'Inter_400Regular' }}
                  className="mt-2 text-[15px] leading-6 text-cream"
                >
                  More than {quote.free_cancellation_hours}h before the
                  booking — no fee.
                </Text>
              </>
            )}
          </View>
        )}

        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Reason (optional)
        </Text>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="What's coming up?"
          placeholderTextColor="#647a93"
          multiline
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-3 min-h-[80px] rounded-2xl border border-bg-elevated bg-transparent p-4 text-[14px] text-cream"
        />

        <View className="mt-6 flex-row gap-3">
          <Pressable
            onPress={onClose}
            className="flex-1 rounded-full border border-bg-elevated py-4"
          >
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-center text-cream"
            >
              Keep
            </Text>
          </Pressable>
          <Pressable
            onPress={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="flex-1 rounded-full bg-red-500/80 py-4"
            style={{ opacity: mutation.isPending ? 0.6 : 1 }}
          >
            <Text
              style={{ fontFamily: 'Inter_600SemiBold' }}
              className="text-center text-base text-cream"
            >
              {mutation.isPending ? 'Cancelling…' : 'Cancel booking'}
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

function RescheduleSheet({
  booking,
  onClose,
  onRescheduled,
}: {
  booking: Booking;
  onClose: () => void;
  onRescheduled: () => void;
}) {
  const qc = useQueryClient();
  const [pickedIso, setPickedIso] = useState<string>(() => {
    // Default to tomorrow so the user starts on a known-future date.
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return localIsoDate(t);
  });
  const [pickedSlot, setPickedSlot] = useState<string | null>(null);

  // Refuse to even open the sheet inside the cutoff. The quote tells us so.
  const { data: quote } = useQuery<RescheduleQuote>({
    queryKey: ['reschedule-quote', booking.id],
    queryFn: () => rescheduleQuote(booking.id),
  });

  const { data: slots, isLoading: slotsLoading } = useQuery({
    queryKey: ['slots', booking.vendor_id, booking.service_id, pickedIso],
    queryFn: () => listSlots(booking.vendor_id, booking.service_id, pickedIso),
    enabled: !!quote?.can_reschedule,
  });

  const mutation = useMutation({
    mutationFn: () => {
      if (!pickedSlot) throw new Error('No slot selected');
      return rescheduleBooking(booking.id, pickedSlot);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reschedule-quote', booking.id] });
      onRescheduled();
    },
    onError: (e: unknown) => {
      const msg =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : 'Could not reschedule';
      Alert.alert('Reschedule failed', msg);
    },
  });

  const days = useMemo(() => nextDays(14, 1), []); // tomorrow → +14 days

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/60" onPress={onClose} />
      <View className="absolute inset-x-0 bottom-0 max-h-[80%] rounded-t-4xl bg-bg-surface p-7 pb-12">
        <View className="mb-1 h-1 w-12 self-center rounded-full bg-bg-elevated" />
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="mt-6 text-[11px] uppercase tracking-widest text-cream-dim"
        >
          Reschedule booking
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-2 text-[28px] text-cream"
        >
          Pick a new{' '}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            time
          </Text>
        </Text>

        {quote && !quote.can_reschedule && (
          <View className="mt-5 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
            <Text
              style={{ fontFamily: 'Inter_500Medium' }}
              className="text-[11px] uppercase tracking-widest text-amber-300"
            >
              Outside the reschedule window
            </Text>
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-2 text-[15px] leading-6 text-cream"
            >
              Reschedules need to happen at least{' '}
              {quote.cutoff_hours}h before the booking. Cancel and rebook if
              you can't make it.
            </Text>
          </View>
        )}

        {quote?.can_reschedule && (
          <>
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
                    className={`mr-2 rounded-2xl px-4 py-3 ${
                      active ? 'bg-cream' : 'bg-bg-elevated'
                    }`}
                  >
                    <Text
                      style={{ fontFamily: 'Inter_500Medium' }}
                      className={`text-[10px] uppercase tracking-widest ${
                        active ? 'text-accent-deep' : 'text-cream-dim'
                      }`}
                    >
                      {date.toLocaleDateString(undefined, { weekday: 'short' })}
                    </Text>
                    <Text
                      style={{ fontFamily: 'Inter_700Bold' }}
                      className={`mt-1 text-base ${
                        active ? 'text-ink' : 'text-cream'
                      }`}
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
              Available times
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
                {slots.slots.map((s) => {
                  const active = pickedSlot === s.starts_at;
                  return (
                    <Pressable
                      key={s.starts_at}
                      onPress={() => setPickedSlot(s.starts_at)}
                      className={`mr-2 rounded-full px-4 py-2.5 ${
                        active ? 'bg-cream' : 'bg-bg-elevated'
                      }`}
                    >
                      <Text
                        style={{ fontFamily: 'Inter_500Medium' }}
                        className={`text-sm ${
                          active ? 'text-ink' : 'text-cream'
                        }`}
                      >
                        {new Date(s.starts_at).toLocaleTimeString(undefined, {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            <View className="mt-8 flex-row gap-3">
              <Pressable
                onPress={onClose}
                className="flex-1 rounded-full border border-bg-elevated py-4"
              >
                <Text
                  style={{ fontFamily: 'Inter_500Medium' }}
                  className="text-center text-cream"
                >
                  Keep
                </Text>
              </Pressable>
              <Pressable
                onPress={() => mutation.mutate()}
                disabled={!pickedSlot || mutation.isPending}
                className="flex-1 rounded-full bg-cream py-4"
                style={{ opacity: !pickedSlot || mutation.isPending ? 0.5 : 1 }}
              >
                <Text
                  style={{ fontFamily: 'Inter_600SemiBold' }}
                  className="text-center text-base text-ink"
                >
                  {mutation.isPending ? 'Moving…' : 'Confirm new time'}
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}
