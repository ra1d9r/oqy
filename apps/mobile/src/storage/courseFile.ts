import { z } from 'zod';
import { AnswerLogEntry, Course, IsoDateTime } from '@orleu/core';
import type { KeyValueStore } from './kv';

/**
 * The offline course and its answers: one file on the device. It is kept
 * apart from the answer log until the server has taken it, so it is handed
 * in once, as a whole, with the course id and the id of every answer.
 *
 * - open: downloaded, being solved;
 * - queued: handed in («Сдать»), waiting for the network;
 * - sent: the server took it; its answers are now in the log.
 */
export const CourseFile = z.strictObject({
  course: Course,
  entries: z.array(AnswerLogEntry),
  status: z.enum(['open', 'queued', 'sent']),
  submittedAt: IsoDateTime.optional(),
  sentAt: IsoDateTime.optional(),
  /** Answers the server did not count (they fit no block). */
  rejected: z.number().int().nonnegative().optional(),
});
export type CourseFile = z.infer<typeof CourseFile>;

export interface CourseFileStore {
  load(): Promise<CourseFile | null>;
  save(file: CourseFile): Promise<void>;
  /** On logout: the next student on this device starts without it. */
  clear(): Promise<void>;
}

const KEY = 'orleu:courseFile';
const parse = (raw: unknown): CourseFile | null => {
  const parsed = CourseFile.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

/** On the phone: AsyncStorage (the same store as the rest). */
export class KvCourseFileStore implements CourseFileStore {
  constructor(private readonly kv: KeyValueStore) {}

  async load() {
    try {
      const raw = await this.kv.getItem(KEY);
      return raw ? parse(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  async save(file: CourseFile) {
    await this.kv.setItem(KEY, JSON.stringify(CourseFile.parse(file)));
  }

  async clear() {
    await this.kv.removeItem(KEY);
  }
}

/** On the web: IndexedDB, which keeps a course with all its texts beyond localStorage's few megabytes. */
export class IndexedDbCourseFileStore implements CourseFileStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(private readonly idb: IDBFactory) {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = this.idb.open('orleu', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('files');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.db;
  }

  private async run<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = op(db.transaction('files', mode).objectStore('files'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async load() {
    try {
      return parse(await this.run('readonly', (s) => s.get(KEY)));
    } catch {
      return null;
    }
  }

  async save(file: CourseFile) {
    await this.run('readwrite', (s) => s.put(CourseFile.parse(file), KEY));
  }

  async clear() {
    await this.run('readwrite', (s) => s.delete(KEY));
  }
}

export function courseFileStore(kv: KeyValueStore): CourseFileStore {
  const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  return idb ? new IndexedDbCourseFileStore(idb) : new KvCourseFileStore(kv);
}
