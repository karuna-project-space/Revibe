import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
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

import { requestOtp, verifyOtp } from '@/api/auth';
import { ApiError } from '@/api/client';
import { GradientBackground } from '@/components/GradientBackground';
import { useAuthStore } from '@/store/auth';

export default function VerifyScreen() {
  const router = useRouter();
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const setSession = useAuthStore((s) => s.setSession);

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(30);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const t = setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  const onSubmit = useCallback(
    async (value: string) => {
      if (value.length !== 6 || loading || !phone) return;
      setError(null);
      setLoading(true);
      try {
        const tokens = await verifyOtp(phone, value, Platform.OS);
        await setSession({
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
        });
        router.replace('/');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          setError('Incorrect code. Please try again.');
        } else if (e instanceof ApiError && e.status === 410) {
          setError('Code expired. Tap resend to get a new one.');
        } else if (e instanceof ApiError && e.status === 429) {
          setError('Too many attempts. Tap resend to start over.');
        } else {
          setError('Could not verify. Try again.');
        }
        setCode('');
      } finally {
        setLoading(false);
      }
    },
    [loading, phone, router, setSession],
  );

  const onResend = async () => {
    if (!phone || resendIn > 0) return;
    try {
      await requestOtp(phone);
      setResendIn(30);
      setError(null);
    } catch {
      setError('Could not resend. Try again shortly.');
    }
  };

  return (
    <GradientBackground variant="hero">
      <SafeAreaView className="flex-1">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1 px-8 pt-20"
      >
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-xs uppercase tracking-widest text-accent"
        >
          Step 2 of 2
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-6 text-5xl leading-tight text-cream"
        >
          Enter the{' '}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            code
          </Text>
        </Text>
        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-4 text-base leading-6 text-cream-muted"
        >
          Sent to {phone}
        </Text>

        <View className="mt-16">
          <TextInput
            ref={inputRef}
            value={code}
            onChangeText={(v) => {
              const digits = v.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void onSubmit(digits);
            }}
            placeholder="000000"
            placeholderTextColor="#647a93"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            style={{ fontFamily: 'Inter_700Bold' }}
            className="border-b border-bg-elevated py-3 text-center text-5xl tracking-[18px] text-cream"
          />
          {error && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-4 text-center text-sm text-terracotta"
            >
              {error}
            </Text>
          )}
          {loading && <ActivityIndicator className="mt-5" color="#4a9eff" />}
        </View>

        <Pressable onPress={onResend} disabled={resendIn > 0} className="mt-14">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-center text-sm text-cream-muted"
          >
            {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
          </Text>
        </Pressable>

        <Pressable onPress={() => router.back()} className="mt-3">
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-center text-sm text-cream-dim"
          >
            Use a different number
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </GradientBackground>
  );
}
