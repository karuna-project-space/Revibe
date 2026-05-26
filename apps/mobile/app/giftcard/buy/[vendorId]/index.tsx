import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatPrice } from '@/api/booking';
import {
  type GiftCard,
  type GiftCardOffering,
  getVendorOffering,
  purchaseGiftCard,
} from '@/api/giftCard';
import { getPublicVendor } from '@/api/search';

export default function BuyGiftCardScreen() {
  const router = useRouter();
  const qc = useQueryClient();
  const { vendorId } = useLocalSearchParams<{ vendorId: string }>();

  const { data: vendor } = useQuery({
    queryKey: ['vendor', vendorId],
    queryFn: () => getPublicVendor(vendorId!),
    enabled: !!vendorId,
  });

  const { data: offering, isLoading } = useQuery({
    queryKey: ['gift-card-offering', vendorId],
    queryFn: () => getVendorOffering(vendorId!),
    enabled: !!vendorId,
  });

  const [purchased, setPurchased] = useState<GiftCard | null>(null);

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-bg">
        <ActivityIndicator color="#c8a35a" />
      </SafeAreaView>
    );
  }

  if (!offering || !offering.is_active) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-bg px-8">
        <Text className="text-text-muted">
          This place isn&apos;t selling gift cards right now.
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="mt-4 rounded-xl border border-bg-muted px-4 py-2"
        >
          <Text className="text-text">Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (purchased) {
    return (
      <PurchasedView
        card={purchased}
        vendorName={vendor?.name}
        onDone={() => router.back()}
      />
    );
  }

  return (
    <PurchaseForm
      vendorId={vendorId!}
      vendorName={vendor?.name}
      offering={offering}
      onPurchased={async (card) => {
        setPurchased(card);
        await qc.invalidateQueries({ queryKey: ['gift-cards', 'me'] });
      }}
      onCancel={() => router.back()}
    />
  );
}

function PurchaseForm({
  vendorId,
  vendorName,
  offering,
  onPurchased,
  onCancel,
}: {
  vendorId: string;
  vendorName?: string;
  offering: GiftCardOffering;
  onPurchased: (card: GiftCard) => void | Promise<void>;
  onCancel: () => void;
}) {
  const denominations = useMemo(
    () => offering.denominations_cents ?? [],
    [offering.denominations_cents],
  );
  const [selected, setSelected] = useState<number | null>(
    denominations[0] ?? null,
  );
  const [custom, setCustom] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const customCents = Math.round((Number(custom) || 0) * 100);
  const amountCents = custom ? customCents : selected;
  const validCustom =
    !custom ||
    (offering.allow_custom_amount &&
      (offering.min_amount_cents == null || customCents >= offering.min_amount_cents) &&
      (offering.max_amount_cents == null || customCents <= offering.max_amount_cents));
  const valid = amountCents !== null && amountCents > 0 && validCustom;

  const mutation = useMutation({
    mutationFn: () =>
      purchaseGiftCard({
        vendor_id: vendorId,
        amount_cents: amountCents!,
        recipient_name: recipientName.trim() || undefined,
        recipient_email: recipientEmail.trim() || undefined,
        message: message.trim() || undefined,
      }),
    onSuccess: onPurchased,
    onError: (e) => setError(e instanceof Error ? e.message : 'Purchase failed'),
  });

  return (
    <SafeAreaView className="flex-1 bg-bg">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 96 }}>
          <Pressable onPress={onCancel} className="self-start">
            <Text className="text-sm text-text-muted">← Cancel</Text>
          </Pressable>

          <Text className="mt-8 font-display text-3xl text-text">Gift a visit</Text>
          {vendorName && (
            <Text className="mt-2 text-text-muted">
              at <Text className="text-text">{vendorName}</Text>
            </Text>
          )}

          {denominations.length > 0 && (
            <>
              <Text className="mt-8 text-xs uppercase tracking-widest text-text-muted">
                Amount
              </Text>
              <View className="mt-3 flex-row flex-wrap gap-2">
                {denominations.map((d) => (
                  <Pressable
                    key={d}
                    onPress={() => {
                      setSelected(d);
                      setCustom('');
                    }}
                    className={`rounded-2xl border px-5 py-3 ${
                      selected === d && !custom
                        ? 'border-accent bg-accent/10'
                        : 'border-bg-muted'
                    }`}
                  >
                    <Text
                      className={
                        selected === d && !custom
                          ? 'font-display text-base text-accent'
                          : 'font-display text-base text-text'
                      }
                    >
                      {formatPrice(d, offering.currency)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {offering.allow_custom_amount && (
            <View className="mt-6">
              <Text className="text-xs uppercase tracking-widest text-text-muted">
                Or custom amount{' '}
                {offering.min_amount_cents != null &&
                  `(min ${formatPrice(offering.min_amount_cents, offering.currency)})`}
              </Text>
              <TextInput
                value={custom}
                onChangeText={(t) => {
                  setCustom(t.replace(/[^0-9.]/g, ''));
                  setSelected(null);
                }}
                placeholder="0.00"
                placeholderTextColor="#737373"
                keyboardType="decimal-pad"
                className="mt-2 rounded-2xl bg-bg-surface px-4 py-3 text-text"
              />
            </View>
          )}

          <Text className="mt-10 text-xs uppercase tracking-widest text-text-muted">
            Recipient (optional)
          </Text>
          <TextInput
            value={recipientName}
            onChangeText={setRecipientName}
            placeholder="Name"
            placeholderTextColor="#737373"
            className="mt-2 rounded-2xl bg-bg-surface px-4 py-3 text-text"
          />
          <TextInput
            value={recipientEmail}
            onChangeText={setRecipientEmail}
            placeholder="Email (we don't email yet — just for your records)"
            placeholderTextColor="#737373"
            keyboardType="email-address"
            autoCapitalize="none"
            className="mt-2 rounded-2xl bg-bg-surface px-4 py-3 text-text"
          />
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="A note for them"
            placeholderTextColor="#737373"
            multiline
            className="mt-2 min-h-[80px] rounded-2xl bg-bg-surface px-4 py-3 text-text"
          />

          <View className="mt-8 rounded-2xl border border-bg-muted bg-bg-surface p-4">
            <Text className="text-xs uppercase tracking-widest text-text-muted">
              Total
            </Text>
            <Text className="mt-1 font-display text-2xl text-text">
              {amountCents && amountCents > 0
                ? formatPrice(amountCents, offering.currency)
                : '—'}
            </Text>
            <Text className="mt-2 text-xs text-text-muted">
              Card expires {offering.validity_days} days after purchase.
            </Text>
            <Text className="mt-1 text-xs text-text-muted">
              ⓘ Payment is mocked during preview — no card will be charged.
            </Text>
          </View>

          {error && <Text className="mt-3 text-sm text-red-400">{error}</Text>}

          <Pressable
            onPress={() => {
              setError(null);
              mutation.mutate();
            }}
            disabled={!valid || mutation.isPending}
            className={`mt-8 rounded-2xl py-4 ${
              valid && !mutation.isPending ? 'bg-accent' : 'bg-bg-muted'
            }`}
          >
            {mutation.isPending ? (
              <ActivityIndicator color="#0a0a0a" />
            ) : (
              <Text className="text-center font-display text-base text-bg">
                Purchase gift card
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PurchasedView({
  card,
  vendorName,
  onDone,
}: {
  card: GiftCard;
  vendorName?: string;
  onDone: () => void;
}) {
  return (
    <SafeAreaView className="flex-1 bg-bg">
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 96 }}>
        <Text className="font-display text-3xl text-text">🎁 Done</Text>
        <Text className="mt-2 text-text-muted">
          Your gift card is ready{vendorName ? ` for ${vendorName}` : ''}.
        </Text>

        <View className="mt-8 rounded-3xl border border-accent/30 bg-accent/5 p-6">
          <Text className="text-xs uppercase tracking-widest text-accent">Code</Text>
          <Text
            selectable
            className="mt-2 font-display text-3xl tracking-widest text-text"
          >
            {card.code}
          </Text>
          <Text className="mt-4 text-text">
            {formatPrice(card.initial_amount_cents, card.currency)} balance
          </Text>
          <Text className="text-xs text-text-muted">
            Expires {new Date(card.expires_at).toLocaleDateString()}
          </Text>
        </View>

        <Pressable
          onPress={() =>
            Share.share({
              message: `I got you a gift card for ${vendorName ?? 'Revibe'}. Redeem at booking with code: ${card.code}`,
            })
          }
          className="mt-6 rounded-2xl bg-accent py-3"
        >
          <Text className="text-center font-display text-bg">Share with recipient</Text>
        </Pressable>

        <Pressable onPress={onDone} className="mt-10">
          <Text className="text-center text-sm text-text-muted">Done</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
