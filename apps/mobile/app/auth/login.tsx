import { useRouter } from 'expo-router';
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

import { requestOtp } from '@/api/auth';
import { ApiError } from '@/api/client';
import { GradientBackground } from '@/components/GradientBackground';

const E164 = /^\+[1-9]\d{6,14}$/;

export default function LoginScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState('+');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const normalized = phone.replace(/[\s-]/g, '');
  const valid = E164.test(normalized);

  const onSubmit = async () => {
    if (!valid || loading) return;
    setError(null);
    setLoading(true);
    try {
      await requestOtp(normalized);
      router.push({ pathname: '/auth/verify', params: { phone: normalized } });
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        setError("You've requested too recently. Try again in a moment.");
      } else {
        setError('Could not send code. Check your number and try again.');
      }
    } finally {
      setLoading(false);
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
          Revibe
        </Text>
        <Text
          style={{ fontFamily: 'Inter_700Bold' }}
          className="mt-6 text-5xl leading-tight text-cream"
        >
          Welcome,{'\n'}
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-accent"
          >
            unwind
          </Text>
        </Text>
        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-4 text-base leading-6 text-cream-muted"
        >
          Sign in with your phone. We&apos;ll text you a one-time code so you can pick up where you left off.
        </Text>

        <View className="mt-16">
          <Text
            style={{ fontFamily: 'Inter_500Medium' }}
            className="text-[11px] uppercase tracking-widest text-cream-dim"
          >
            Phone number
          </Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="+1 415 555 2671"
            placeholderTextColor="#647a93"
            keyboardType="phone-pad"
            autoComplete="tel"
            autoCorrect={false}
            inputMode="tel"
            style={{ fontFamily: 'Inter_400Regular' }}
            className="mt-3 border-b border-bg-elevated py-3 text-3xl text-cream"
          />
          {error && (
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="mt-3 text-sm text-terracotta"
            >
              {error}
            </Text>
          )}
        </View>

        <Pressable
          onPress={onSubmit}
          disabled={!valid || loading}
          className={`mt-12 rounded-full py-5 ${
            valid && !loading ? 'bg-cream' : 'bg-bg-elevated'
          }`}
        >
          {loading ? (
            <ActivityIndicator color="#0b1626" />
          ) : (
            <Text
              style={{ fontFamily: 'Inter_600SemiBold' }}
              className={`text-center text-base ${valid ? 'text-ink' : 'text-cream-dim'}`}
            >
              Send code
            </Text>
          )}
        </Pressable>

        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-8 text-center text-xs leading-5 text-cream-dim"
        >
          By continuing you agree to Revibe&apos;s terms and privacy notice.
        </Text>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </GradientBackground>
  );
}
