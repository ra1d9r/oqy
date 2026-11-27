import { MemoryStorage, Snapshot, emptySnapshot, type SyncCommit } from './storage';

/** The only thing the adapter needs from a Postgres client. */
export type Query = (sql: string, params?: unknown[]) => Promise<{ rows: { data: unknown }[] }>;

const KEY = 'main';

/**
 * TLS for Postgres: Render's internal address (host without a domain, e.g.
 * dpg-abc123-a) and localhost go without it; an external host uses it.
 * An explicit sslmode in the URL wins (pg reads it itself).
 */
export function pgSsl(url: string): { rejectUnauthorized: false } | undefined {
  const parsed = new URL(url);
  if (parsed.searchParams.has('sslmode')) return undefined;
  const host = parsed.hostname;
  const internal = !host.includes('.') || host === '127.0.0.1';
  return internal ? undefined : { rejectUnauthorized: false };
}


/**
 * Keeps the whole server state in memory (MemoryStorage) and mirrors it into
 * one JSONB row in Postgres after every commit. On start the row is loaded.
 *
 * Why: on Render's free plan the disk is wiped when the instance restarts or
 * sleeps, so db.json would lose the packs and answers. The state is small
 * (a hackathon demo), so one row is enough. Writes run one after another and
 * always write the latest state, so a slow write never overwrites a newer one.
 */
export class PgSnapshotStorage extends MemoryStorage {
  private chain: Promise<void> = Promise.resolve();

  private constructor(
    private readonly query: Query,
    initial: Snapshot,
  ) {
    super(initial);
  }

  static async open(query: Query): Promise<PgSnapshotStorage> {
    await query('CREATE TABLE IF NOT EXISTS app_state (key text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await query('SELECT data FROM app_state WHERE key = $1', [KEY]);
    const initial = rows[0] ? Snapshot.parse(rows[0].data) : emptySnapshot();
    return new PgSnapshotStorage(query, initial);
  }

  /** Waits until everything written so far is in the database. */
  flush(): Promise<void> {
    return this.chain;
  }

  protected override persist(): void {
    this.chain = this.chain
      .catch(() => undefined)
      .then(async () => {
        await this.query(
          'INSERT INTO app_state (key, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
          [KEY, JSON.stringify(this.data)],
        );
      });
    this.chain.catch((err: unknown) => console.error('Postgres write failed:', err));
  }

  // Accounts and logins are answered only once they are in the database.
  override async createAccount(...args: Parameters<MemoryStorage['createAccount']>) {
    const out = await super.createAccount(...args);
    await this.flush();
    return out;
  }

  override async saveAccountSettings(...args: Parameters<MemoryStorage['saveAccountSettings']>) {
    const out = await super.saveAccountSettings(...args);
    await this.flush();
    return out;
  }

  override async saveAccountSecrets(...args: Parameters<MemoryStorage['saveAccountSecrets']>) {
    const out = await super.saveAccountSecrets(...args);
    await this.flush();
    return out;
  }

  override async revokeAccountSessions(...args: Parameters<MemoryStorage['revokeAccountSessions']>): Promise<void> {
    await super.revokeAccountSessions(...args);
    await this.flush();
  }

  override async saveSession(...args: Parameters<MemoryStorage['saveSession']>): Promise<void> {
    await super.saveSession(...args);
    await this.flush();
  }

  override async revokeFamily(...args: Parameters<MemoryStorage['revokeFamily']>): Promise<void> {
    await super.revokeFamily(...args);
    await this.flush();
  }

  override async mergeStudent(...args: Parameters<MemoryStorage['mergeStudent']>): Promise<void> {
    await super.mergeStudent(...args);
    await this.flush();
  }

  override async createClass(...args: Parameters<MemoryStorage['createClass']>) {
    const out = await super.createClass(...args);
    await this.flush();
    return out;
  }

  override async joinClass(...args: Parameters<MemoryStorage['joinClass']>): Promise<void> {
    await super.joinClass(...args);
    await this.flush();
  }

  override async leaveClass(...args: Parameters<MemoryStorage['leaveClass']>) {
    const out = await super.leaveClass(...args);
    await this.flush();
    return out;
  }

  override async addAssignment(...args: Parameters<MemoryStorage['addAssignment']>): Promise<void> {
    await super.addAssignment(...args);
    await this.flush();
  }

  override async removeAssignment(...args: Parameters<MemoryStorage['removeAssignment']>) {
    const out = await super.removeAssignment(...args);
    await this.flush();
    return out;
  }

  override async saveCourse(...args: Parameters<MemoryStorage['saveCourse']>): Promise<void> {
    await super.saveCourse(...args);
    await this.flush();
  }

  override async savePlan(...args: Parameters<MemoryStorage['savePlan']>): Promise<void> {
    await super.savePlan(...args);
    await this.flush();
  }

  /** A sync answers only after its result is stored, so a restart cannot lose an acknowledged answer. */
  override async commitSync(commit: SyncCommit): Promise<void> {
    await super.commitSync(commit);
    await this.flush();
  }
}
