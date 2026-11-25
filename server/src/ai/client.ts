export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

/**
 * Minimal LLM port. Returns the raw text of the model's reply; parsing and
 * validation are the caller's job (see grade.ts). Implementations must stop
 * work when `signal` is aborted.
 */
export interface AiClient {
  /** maxTokens: reply length limit; short by default (grades and choices), longer for content generation. */
  complete(messages: readonly ChatMessage[], opts: { signal: AbortSignal; maxTokens?: number }): Promise<string>;
}

type Reply = string | Error | ((messages: readonly ChatMessage[]) => string | Promise<string>);

/** Test double: plays back scripted replies in order and records every request. */
export class MockAiClient implements AiClient {
  readonly calls: ChatMessage[][] = [];
  private readonly replies: Reply[];

  constructor(replies: Reply[] = []) {
    this.replies = [...replies];
  }

  async complete(messages: readonly ChatMessage[], opts: { signal: AbortSignal; maxTokens?: number }): Promise<string> {
    this.calls.push([...messages]);
    const next = this.replies.shift();
    if (next === undefined) {
      const criteria = [1, 2, 3, 4].map((index) => ({ index, verdict: 'partial', note: 'Тестовый вердикт.' }));
      return JSON.stringify({ onTopic: true, criteria, errorType: 'none', feedback: 'Тестовая оценка.', nextStep: 'Тестовый шаг.' });
    }
    if (next instanceof Error) throw next;
    if (typeof next === 'function') {
      return await new Promise<string>((resolve, reject) => {
        opts.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        Promise.resolve(next(messages)).then(resolve, reject);
      });
    }
    return next;
  }
}
