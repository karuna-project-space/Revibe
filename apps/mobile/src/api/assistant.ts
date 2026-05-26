import { useAuthStore } from '@/store/auth';

const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:8000';

export type AssistantEvent =
  | { event: 'conversation'; conversation_id: string }
  | { event: 'text_delta'; text: string }
  | { event: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | {
      event: 'tool_result';
      tool_use_id: string;
      output: Record<string, unknown>;
      is_error: boolean;
    }
  | { event: 'done'; stop_reason: string | null }
  | { event: 'error'; message: string };

export interface SendMessageOptions {
  conversationId?: string;
  signal?: AbortSignal;
}

export async function* sendAssistantMessage(
  text: string,
  options: SendMessageOptions = {},
): AsyncGenerator<AssistantEvent, void, unknown> {
  const token = useAuthStore.getState().accessToken;
  if (!token) throw new Error('Not authenticated');

  const res = await fetch(`${baseUrl}/api/v1/assistant/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      text,
      conversation_id: options.conversationId,
    }),
    signal: options.signal,
  });

  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => '');
    throw new Error(`Assistant request failed (${res.status}): ${body}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separator: number;
    while ((separator = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      for (const line of rawEvent.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6);
        if (!payload) continue;
        try {
          yield JSON.parse(payload) as AssistantEvent;
        } catch {
          // Malformed line — drop silently; SSE is forgiving
        }
      }
    }
  }
}

export interface Conversation {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant';
  seq: number;
  content: Array<Record<string, unknown>>;
  text_preview: string | null;
  created_at: string;
}
