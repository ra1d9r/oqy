import type { SyncOutcome } from '../api/sync';
import type { Connection } from './connectivity';

export const TIMING = {
  /** How often the connection is checked while the app is open. */
  online: 60_000,
  slow: 15_000,
  offline: 30_000,
  /** A recent "online" is trusted this long, so a lesson does not probe before every answer. */
  fresh: 20_000,
  /** Without a connection the answers and app switches of the student check it at most this often. */
  recheck: 5_000,
  /** Only grades to ask for again: no hurry. */
  later: 300_000,
  /** Waits after failed syncs in a row. */
  backoff: [30_000, 60_000, 120_000, 300_000],
} as const;

export interface AutoSyncDeps {
  probe: () => Promise<Exclude<Connection, 'unknown'>>;
  work: () => Promise<'now' | 'later' | 'none'>;
  sync: () => Promise<SyncOutcome['status']>;
  onConnection: (connection: Connection) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

/**
 * Keeps the device in sync on its own: checks the connection, syncs when
 * there is work, waits longer after failures. One cycle at a time; a poke
 * during a cycle runs one more after it, so an answer given while a sync is
 * in flight goes out right after. No React and no device API here.
 */
export class AutoSync {
  connection: Connection = 'unknown';
  private active = false;
  private paused = false;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: unknown = null;
  private failures = 0;
  private notBefore = 0;
  private probedAt = -Infinity;
  private attemptedAt = -Infinity;
  private readonly now: () => number;

  constructor(private readonly deps: AutoSyncDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** The app came to the foreground. */
  start(): Promise<void> {
    this.active = true;
    return this.poke();
  }

  /** The app went to the background: no timers, no new cycles. */
  stop(): void {
    this.active = false;
    this.again = false;
    this.clearTimer();
  }

  /** While paused the connection is still watched, but nothing syncs (the diagnostic has a fixed pack). */
  pause(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) void this.poke();
  }

  /** The system reports a network change: check at once and forget earlier failures. */
  networkChanged(): Promise<void> {
    this.probedAt = -Infinity;
    this.failures = 0;
    this.notBefore = 0;
    return this.poke();
  }

  /** Something may need a sync (an answer, a timer). Safe to call at any time. */
  poke(): Promise<void> {
    if (!this.active) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.clearTimer();
    this.running = this.loop().finally(() => {
      this.running = null;
      if (this.active) this.schedule();
    });
    return this.running;
  }

  /** The student pressed the button and the sync ended like this. */
  report(status: SyncOutcome['status']): void {
    this.settle(status);
    void this.poke();
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      try {
        await this.cycle();
      } catch {
        this.settle('error');
      }
    } while (this.again);
  }

  private async cycle(): Promise<void> {
    const age = this.now() - this.probedAt;
    if (age > (this.connection === 'online' ? TIMING.fresh : TIMING.recheck)) await this.check();
    if (this.connection !== 'online' || this.paused || this.now() < this.notBefore) return;
    const work = await this.deps.work();
    if (work === 'none' || (work === 'later' && this.now() - this.attemptedAt < TIMING.later)) return;
    this.attemptedAt = this.now();
    const status = await this.deps.sync();
    this.settle(status);
    // A failed sync may mean no network or a busy server: only the probe tells which.
    if (status === 'offline') await this.check();
  }

  private async check(): Promise<void> {
    const connection = await this.deps.probe();
    this.probedAt = this.now();
    if (connection === 'online' && (this.connection === 'offline' || this.connection === 'slow')) {
      this.failures = 0;
      this.notBefore = 0;
    }
    this.setConnection(connection);
  }

  private settle(status: SyncOutcome['status']): void {
    if (status === 'ok') {
      this.failures = 0;
      this.notBefore = 0;
      this.probedAt = this.now();
      this.setConnection('online');
      return;
    }
    this.notBefore = this.now() + TIMING.backoff[Math.min(this.failures, TIMING.backoff.length - 1)]!;
    this.failures++;
    // The next cycle probes again instead of trusting an old "online".
    this.probedAt = -Infinity;
  }

  private setConnection(connection: Connection): void {
    if (this.connection === connection) return;
    this.connection = connection;
    this.deps.onConnection(connection);
  }

  private schedule(): void {
    this.clearTimer();
    const base = this.connection === 'online' ? TIMING.online : this.connection === 'slow' ? TIMING.slow : TIMING.offline;
    const wait = Math.max(1_000, this.notBefore > this.now() ? Math.min(base, this.notBefore - this.now()) : base);
    this.timer = (this.deps.setTimer ?? setTimeout)(() => {
      this.timer = null;
      this.probedAt = -Infinity;
      void this.poke();
    }, wait);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    (this.deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)))(this.timer);
    this.timer = null;
  }
}
