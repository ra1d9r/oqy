import { z } from 'zod';
import { AnswerLogEntry, Course, IsoDateTime } from '@orleu/core';
import type { KeyValueStore } from './kv';

/**
 * An offline course and its answers: one file per course on the device (a few
 * days can be downloaded ahead, scenario 23). It is kept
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
  /** The course on screen: the earliest open one, else the earliest waiting for the network, else the last sent. */
  load(): Promise<CourseFile | null>;
  /** Every course on the device, by day (scenario 23: several days ahead, handed in one after another). */
  loadAll(): Promise<CourseFile[]>;
  /** Adds or replaces a course by its id; of the sent ones only the latest is kept. */
  save(file: CourseFile): Promise<void>;
  /** On logout: the next student on this device starts without them. */
  clear(): Promise<void>;
}

/** The course on screen among those on the device. */
export function activeCourse(files: readonly CourseFile[]): CourseFile | null {
  return files.find((f) => f.status === 'open') ?? files.find((f) => f.status === 'queued') ?? files.filter((f) => f.status === 'sent').at(-1) ?? null;
}

/** Upserts by id, keeps the order by day and only the latest sent course. */
export function withCourse(files: readonly CourseFile[], file: CourseFile): CourseFile[] {
  const next = [...files.filter((f) => f.course.id !== file.course.id), CourseFile.parse(file)].sort((a, b) => a.course.day - b.course.day || a.course.createdAt.localeCompare(b.course.createdAt));
  const lastSent = next.filter((f) => f.status === 'sent').at(-1);
  return next.filter((f) => f.status !== 'sent' || f === lastSent);
}

const KEY = 'orleu:courseFiles';
/** Before scenario 23 the device kept one course under this key: read once and moved into the list. */
const OLD_KEY = 'orleu:courseFile';
const parseList = (raw: unknown): CourseFile[] => {
  const parsed = z.array(CourseFile).safeParse(raw);
  return parsed.success ? parsed.data : [];
};
const parseOne = (raw: unknown): CourseFile | null => {
  const parsed = CourseFile.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

/** The list on top of a plain get/set store: both backends below share it. */
abstract class ListCourseFileStore implements CourseFileStore {
  protected abstract get(key: string): Promise<unknown>;
  protected abstract put(key: string, value: unknown): Promise<void>;
  protected abstract drop(key: string): Promise<void>;

  async loadAll(): Promise<CourseFile[]> {
    try {
      const list = await this.get(KEY);
      if (list !== undefined && list !== null) return parseList(list);
      const old = parseOne(await this.get(OLD_KEY));
      return old ? [old] : [];
    } catch {
      return [];
    }
  }

  async load() {
    return activeCourse(await this.loadAll());
  }

  async save(file: CourseFile) {
    await this.put(KEY, withCourse(await this.loadAll(), file));
    await this.drop(OLD_KEY);
  }

  async clear() {
    await this.drop(KEY);
    await this.drop(OLD_KEY);
  }
}

/** On the phone: AsyncStorage (the same store as the rest). */
export class KvCourseFileStore extends ListCourseFileStore {
  constructor(private readonly kv: KeyValueStore) {
    super();
  }

  protected async get(key: string) {
    const raw = await this.kv.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  }

  protected async put(key: string, value: unknown) {
    await this.kv.setItem(key, JSON.stringify(value));
  }

  protected async drop(key: string) {
    await this.kv.removeItem(key);
  }
}

/** On the web: IndexedDB, which keeps courses with all their texts beyond localStorage's few megabytes. */
export class IndexedDbCourseFileStore extends ListCourseFileStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(private readonly idb: IDBFactory) {
    super();
  }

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

  protected get(key: string) {
    return this.run<unknown>('readonly', (s) => s.get(key));
  }

  protected async put(key: string, value: unknown) {
    await this.run('readwrite', (s) => s.put(value, key));
  }

  protected async drop(key: string) {
    await this.run('readwrite', (s) => s.delete(key));
  }
}

export function courseFileStore(kv: KeyValueStore): CourseFileStore {
  const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  return idb ? new IndexedDbCourseFileStore(idb) : new KvCourseFileStore(kv);
}
