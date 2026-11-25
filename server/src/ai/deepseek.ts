import { z } from 'zod';
import { MockAiClient, type AiClient, type ChatMessage } from './client';

export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
export const DEEPSEEK_MODEL = 'deepseek-chat';

const ChatCompletion = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
    .min(1),
});

/**
 * DeepSeek chat completions (OpenAI-compatible API). The API key lives only
 * on the server and goes only into the Authorization header, never into a
 * prompt. JSON mode is on; the reply is still validated by the caller.
 */
export class DeepSeekClient implements AiClient {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string = DEFAULT_DEEPSEEK_BASE_URL,
  ) {
    if (!apiKey) throw new Error('DEEPSEEK_API_KEY is empty');
  }

  async complete(messages: readonly ChatMessage[], opts: { signal: AbortSignal; maxTokens?: number }): Promise<string> {
    const res = await fetch(`${this.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      signal: opts.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages,
        temperature: 0,
        max_tokens: opts.maxTokens ?? 400,
        response_format: { type: 'json_object' },
      }),
    });
    if (!res.ok) throw new Error(`DeepSeek HTTP ${res.status}`);
    const parsed = ChatCompletion.safeParse(await res.json());
    if (!parsed.success) throw new Error('DeepSeek returned an unexpected response shape');
    return parsed.data.choices[0]?.message.content ?? '';
  }
}

/**
 * Real client when DEEPSEEK_API_KEY is set, otherwise the mock. Tests never
 * set the key, so they never reach the network.
 */
export function createAiClientFromEnv(env: NodeJS.ProcessEnv = process.env): { client: AiClient; real: boolean } {
  const key = env.DEEPSEEK_API_KEY?.trim();
  if (!key) return { client: new MockAiClient(), real: false };
  return { client: new DeepSeekClient(key, env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_DEEPSEEK_BASE_URL), real: true };
}
