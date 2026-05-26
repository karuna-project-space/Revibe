import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type AssistantEvent, sendAssistantMessage } from '@/api/assistant';

type ToolName =
  | 'search_vendors'
  | 'get_vendor_detail'
  | 'list_services'
  | 'list_available_slots'
  | 'create_booking';

const TOOL_LABELS: Record<ToolName, string> = {
  search_vendors: 'Searching nearby places…',
  get_vendor_detail: 'Looking that one up…',
  list_services: 'Pulling the menu…',
  list_available_slots: 'Checking availability…',
  create_booking: 'Confirming your booking…',
};

interface ToolEvent {
  id: string;
  name: ToolName | string;
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  isError?: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tools: ToolEvent[];
  streaming?: boolean;
}

export default function AssistantScreen() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scrollDown = useCallback(() => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);

    const userId = Date.now().toString();
    const assistantId = `${Date.now()}-a`;
    setMessages((m) => [
      ...m,
      { id: userId, role: 'user', text, tools: [] },
      { id: assistantId, role: 'assistant', text: '', tools: [], streaming: true },
    ]);
    scrollDown();

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      for await (const event of sendAssistantMessage(text, {
        conversationId,
        signal: controller.signal,
      })) {
        applyEvent(event, assistantId, setMessages, setConversationId);
        scrollDown();
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Connection lost';
      setMessages((m) =>
        m.map((msg) =>
          msg.id === assistantId
            ? { ...msg, streaming: false, text: msg.text || `⚠ ${message}` }
            : msg,
        ),
      );
    } finally {
      setSending(false);
      abortRef.current = null;
      setMessages((m) =>
        m.map((msg) => (msg.id === assistantId ? { ...msg, streaming: false } : msg)),
      );
    }
  }, [conversationId, input, scrollDown, sending]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={['top']}>
      <View className="px-7 pb-5 pt-2">
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="text-xs uppercase tracking-widest text-accent"
        >
          Concierge
        </Text>
        <Text
          style={{ fontFamily: 'Fraunces_700Bold' }}
          className="mt-2 text-[32px] leading-[36px] text-cream"
        >
          Ask, and{' '}
          <Text
            style={{ fontFamily: 'Fraunces_400Italic_opsz72' }}
            className="text-accent"
          >
            I&apos;ll arrange
          </Text>
        </Text>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="mt-10 gap-3 px-4">
              <Suggestion text="A calm 6 pm spa near me tomorrow" />
              <Suggestion text="Find a dermatology consult this week" />
              <Suggestion text="Best-rated yoga, under $30" />
            </View>
          }
          renderItem={({ item }) => <Bubble msg={item} />}
        />

        <View className="px-5 pb-5 pt-3">
          <View className="flex-row items-end gap-2 rounded-full bg-bg-surface px-2 py-2">
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Message your concierge"
              placeholderTextColor="#5a4636"
              style={{ fontFamily: 'Inter_400Regular' }}
              className="ml-3 max-h-32 flex-1 py-2 text-[15px] text-cream"
              multiline
              editable={!sending}
            />
            <Pressable
              onPress={send}
              disabled={!input.trim() || sending}
              className={`h-11 w-11 items-center justify-center rounded-full ${
                input.trim() && !sending ? 'bg-cream' : 'bg-bg-elevated'
              }`}
            >
              {sending ? (
                <ActivityIndicator color="#1a100a" />
              ) : (
                <Feather
                  name="arrow-up"
                  size={18}
                  color={input.trim() ? '#1a100a' : '#5a4636'}
                />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Suggestion({ text }: { text: string }) {
  return (
    <View className="self-start rounded-full border border-bg-elevated bg-bg-surface px-4 py-2.5">
      <Text
        style={{ fontFamily: 'Fraunces_400Italic_opsz72' }}
        className="text-[14px] text-cream-muted"
      >
        &ldquo;{text}&rdquo;
      </Text>
    </View>
  );
}

function applyEvent(
  event: AssistantEvent,
  assistantId: string,
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>,
  setConversationId: (id: string) => void,
) {
  switch (event.event) {
    case 'conversation':
      setConversationId(event.conversation_id);
      break;
    case 'text_delta':
      setMessages((m) =>
        m.map((msg) =>
          msg.id === assistantId ? { ...msg, text: msg.text + event.text } : msg,
        ),
      );
      break;
    case 'tool_use':
      setMessages((m) =>
        m.map((msg) =>
          msg.id === assistantId
            ? {
                ...msg,
                tools: [
                  ...msg.tools,
                  { id: event.id, name: event.name, input: event.input },
                ],
              }
            : msg,
        ),
      );
      break;
    case 'tool_result':
      setMessages((m) =>
        m.map((msg) =>
          msg.id === assistantId
            ? {
                ...msg,
                tools: msg.tools.map((t) =>
                  t.id === event.tool_use_id
                    ? { ...t, output: event.output, isError: event.is_error }
                    : t,
                ),
              }
            : msg,
        ),
      );
      break;
    case 'done':
    case 'error':
      // handled by the consuming loop
      break;
  }
}

function Bubble({ msg }: { msg: ChatMessage }) {
  if (msg.role === 'user') {
    return (
      <View className="mb-4 items-end">
        <View className="max-w-[85%] rounded-[24px] rounded-br-lg bg-cream px-5 py-3">
          <Text
            style={{ fontFamily: 'Inter_400Regular' }}
            className="text-[15px] leading-[22px] text-ink"
          >
            {msg.text}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View className="mb-4 items-start">
      <View className="w-full max-w-[94%]">
        {msg.tools.map((t) => (
          <ToolCard key={t.id} tool={t} />
        ))}
        {msg.text.length > 0 ? (
          <View className="mt-2 max-w-full rounded-[24px] rounded-bl-lg bg-bg-surface px-5 py-3">
            <Text
              style={{ fontFamily: 'Inter_400Regular' }}
              className="text-[15px] leading-[22px] text-cream"
            >
              {msg.text}
            </Text>
          </View>
        ) : msg.streaming && msg.tools.length === 0 ? (
          <View className="mt-2 rounded-[24px] rounded-bl-lg bg-bg-surface px-5 py-4">
            <ActivityIndicator color="#c8a35a" />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function ToolCard({ tool }: { tool: ToolEvent }) {
  const label = TOOL_LABELS[tool.name as ToolName] ?? `Running ${tool.name}…`;
  const inProgress = tool.output === undefined;

  return (
    <View className="mb-2 rounded-3xl border border-bg-elevated bg-bg-surface p-4">
      <View className="flex-row items-center gap-2.5">
        {inProgress ? (
          <ActivityIndicator color="#c8a35a" size="small" />
        ) : tool.isError ? (
          <View className="h-4 w-4 items-center justify-center rounded-full bg-terracotta/30">
            <Feather name="x" size={10} color="#d2865e" />
          </View>
        ) : (
          <View className="h-4 w-4 items-center justify-center rounded-full bg-accent/30">
            <Feather name="check" size={10} color="#c8a35a" />
          </View>
        )}
        <Text
          style={{ fontFamily: 'Inter_500Medium' }}
          className="flex-1 text-[13px] text-cream-muted"
        >
          {label}
        </Text>
      </View>
      {!inProgress && !tool.isError && (
        <ToolResultBody name={tool.name} output={tool.output!} />
      )}
      {!inProgress && tool.isError && (
        <Text
          style={{ fontFamily: 'Inter_400Regular' }}
          className="mt-2 text-xs text-terracotta-soft"
        >
          {String((tool.output as { error?: string } | undefined)?.error ?? 'Failed')}
        </Text>
      )}
    </View>
  );
}

function ToolResultBody({
  name,
  output,
}: {
  name: string;
  output: Record<string, unknown>;
}) {
  if (name === 'search_vendors') {
    const results = (output.results ?? []) as Array<{
      vendor_id: string;
      name: string;
      category: string;
      city: string | null;
      country: string | null;
      distance_km: number | null;
    }>;
    if (!results.length) {
      return <Text className="mt-2 text-xs text-text-muted">No matches found.</Text>;
    }
    return (
      <View className="mt-3 gap-2">
        {results.slice(0, 4).map((r) => (
          <Pressable
            key={r.vendor_id}
            onPress={() =>
              router.push({ pathname: '/vendor/[id]', params: { id: r.vendor_id } })
            }
            className="flex-row items-center gap-3 rounded-xl bg-bg-muted px-3 py-2"
          >
            <View className="flex-1">
              <Text className="text-text">{r.name}</Text>
              <Text className="text-xs text-text-muted">
                {r.category.replaceAll('_', ' ')}
                {r.city ? ` · ${r.city}` : ''}
              </Text>
            </View>
            {r.distance_km !== null && (
              <Text className="text-xs text-accent">{r.distance_km.toFixed(1)} km</Text>
            )}
          </Pressable>
        ))}
      </View>
    );
  }

  if (name === 'list_services') {
    const services = (output.services ?? []) as Array<{
      service_id: string;
      name: string;
      duration_minutes: number;
      requires_consultation?: boolean;
      price: { display: string };
    }>;
    return (
      <View className="mt-3 gap-1">
        {services.slice(0, 6).map((s) => (
          <View key={s.service_id} className="flex-row items-center justify-between">
            <View className="flex-1 flex-row items-center gap-2 pr-2">
              <Text className="text-xs text-text">
                {s.name} · {s.duration_minutes}m
              </Text>
              {s.requires_consultation && (
                <View className="rounded-full bg-accent/10 px-2 py-0.5">
                  <Text className="text-[10px] uppercase tracking-widest text-accent">
                    Consult
                  </Text>
                </View>
              )}
            </View>
            <Text className="text-xs text-accent">{s.price.display}</Text>
          </View>
        ))}
      </View>
    );
  }

  if (name === 'list_available_slots') {
    const slots = (output.slots ?? []) as Array<{ starts_at: string }>;
    if (!slots.length) {
      return <Text className="mt-2 text-xs text-text-muted">No openings.</Text>;
    }
    return (
      <Text className="mt-2 text-xs text-text-muted">
        {slots.length} time{slots.length === 1 ? '' : 's'} available
      </Text>
    );
  }

  if (name === 'create_booking') {
    const total = (output.total as { display?: string } | undefined)?.display;
    return (
      <View className="mt-3 rounded-xl bg-emerald-950/30 p-3">
        <Text className="text-sm text-emerald-300">Booking confirmed</Text>
        {total && <Text className="mt-1 text-xs text-emerald-200/80">Total: {total}</Text>}
      </View>
    );
  }

  return null;
}

