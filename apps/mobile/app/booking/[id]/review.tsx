import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { createReviewForBooking } from '@/api/reviews';

export default function ReviewScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => createReviewForBooking(id!, rating, body.trim() || undefined),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['bookings', 'me'] });
      await qc.invalidateQueries({ queryKey: ['reviews', 'me'] });
      router.back();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        setError("You've already reviewed this booking.");
      } else if (e instanceof ApiError && e.status === 404) {
        setError("This booking isn't eligible for a review yet.");
      } else {
        setError('Could not submit your review. Try again.');
      }
    },
  });

  return (
    <SafeAreaView className="flex-1 bg-bg">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 px-6 pt-4"
      >
        <Pressable onPress={() => router.back()} className="self-start">
          <Text className="text-sm text-text-muted">← Cancel</Text>
        </Pressable>

        <Text className="mt-8 font-display text-3xl text-text">How was it?</Text>
        <Text className="mt-2 text-text-muted">
          Your review helps other guests choose well.
        </Text>

        <View className="mt-10 flex-row items-center justify-center gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              onPress={() => setRating(n)}
              hitSlop={8}
              className="px-1"
            >
              <Text className={n <= rating ? 'text-5xl text-accent' : 'text-5xl text-bg-muted'}>
                ★
              </Text>
            </Pressable>
          ))}
        </View>
        <Text className="mt-2 text-center text-xs text-text-muted">
          {rating === 0 ? 'Tap to rate' : `${rating} / 5`}
        </Text>

        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="Anything you'd want a friend to know? (optional)"
          placeholderTextColor="#647a93"
          multiline
          className="mt-10 min-h-[120px] rounded-2xl bg-bg-surface p-4 text-text"
          maxLength={2000}
        />

        {error && <Text className="mt-3 text-sm text-red-400">{error}</Text>}

        <Pressable
          onPress={() => {
            setError(null);
            mutation.mutate();
          }}
          disabled={rating === 0 || mutation.isPending}
          className={`mt-10 rounded-2xl py-4 ${
            rating > 0 && !mutation.isPending ? 'bg-accent' : 'bg-bg-muted'
          }`}
        >
          {mutation.isPending ? (
            <ActivityIndicator color="#070f1a" />
          ) : (
            <Text className="text-center font-display text-base text-bg">
              Submit review
            </Text>
          )}
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
