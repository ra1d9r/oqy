import { ClassAssignment, ClassCreated, ClassJoined, ClassOverview, ClassTasks, isClassCode, normalizeClassCode, type ClassAssignRequest } from '@orleu/core';
import type { AppStore } from '../storage/appStore';
import { callApi, parseJson, studentCall, type ApiOptions } from './http';

/** What a screen needs to tell the person: it worked, or why not. */
export type ClassOutcome<T> =
  | { status: 'ok'; value: T }
  /** No network or the server is unreachable: a normal state, try again later. */
  | { status: 'offline' }
  /** A code that is not a class code, or no class has it. */
  | { status: 'invalid' }
  | { status: 'not_found' }
  /** The teacher's key does not open any class. */
  | { status: 'denied' }
  | { status: 'busy' }
  | { status: 'error' };

function failed<T>(reply: Awaited<ReturnType<typeof callApi>>): ClassOutcome<T> | null {
  if (reply.kind === 'offline') return { status: 'offline' };
  if (reply.status === 429) return { status: 'busy' };
  if (reply.status === 400) return { status: 'invalid' };
  if (reply.status === 401) return { status: 'denied' };
  if (reply.status === 404) return { status: 'not_found' };
  return reply.status >= 200 && reply.status < 300 ? null : { status: 'error' };
}

/** A teacher makes a class. The key comes back once. */
export async function createClass(name: string, opts: ApiOptions = {}): Promise<ClassOutcome<ClassCreated>> {
  const reply = await callApi('/class/create', { method: 'POST', body: { name: name.trim() } }, opts);
  const bad = failed<ClassCreated>(reply);
  if (bad) return bad;
  const parsed = ClassCreated.safeParse(parseJson((reply as { text: string }).text));
  return parsed.success ? { status: 'ok', value: parsed.data } : { status: 'error' };
}

/** The teacher's read-only view of the class, by key. */
export async function loadOverview(teacherKey: string, opts: ApiOptions = {}): Promise<ClassOutcome<ClassOverview>> {
  const reply = await callApi('/class/overview', { method: 'GET', token: teacherKey.trim() }, opts);
  const bad = failed<ClassOverview>(reply);
  if (bad) return bad;
  const parsed = ClassOverview.safeParse(parseJson((reply as { text: string }).text));
  return parsed.success ? { status: 'ok', value: parsed.data } : { status: 'error' };
}

/** The student joins with the code from the teacher; their name is what the teacher will see. */
export async function joinClass(store: AppStore, rawCode: string, opts: ApiOptions = {}): Promise<ClassOutcome<ClassJoined>> {
  if (!isClassCode(rawCode)) return { status: 'invalid' };
  const user = await store.loadUser();
  if (!user) return { status: 'error' };
  const reply = await studentCall(store, '/class/join', { code: normalizeClassCode(rawCode), studentId: user.studentId, name: user.name?.trim() || null }, opts);
  const bad = failed<ClassJoined>(reply);
  if (bad) return bad;
  const parsed = ClassJoined.safeParse(parseJson((reply as { text: string }).text));
  if (!parsed.success) return { status: 'error' };
  await store.saveClass(parsed.data);
  return { status: 'ok', value: parsed.data };
}

/** The student leaves the class: the teacher stops seeing them. */
export async function leaveClass(store: AppStore, opts: ApiOptions = {}): Promise<ClassOutcome<null>> {
  const user = await store.loadUser();
  if (!user) return { status: 'error' };
  const reply = await studentCall(store, '/class/leave', { studentId: user.studentId }, opts);
  const bad = failed<null>(reply);
  if (bad) return bad;
  await store.clearClass();
  return { status: 'ok', value: null };
}

/** The teacher sets a topic for the class. */
export async function assignTopic(teacherKey: string, input: ClassAssignRequest, opts: ApiOptions = {}): Promise<ClassOutcome<ClassAssignment>> {
  const reply = await callApi('/class/assign', { method: 'POST', body: input, token: teacherKey.trim() }, opts);
  const bad = failed<ClassAssignment>(reply);
  if (bad) return bad;
  const parsed = ClassAssignment.safeParse(parseJson((reply as { text: string }).text));
  return parsed.success ? { status: 'ok', value: parsed.data } : { status: 'error' };
}

/** The teacher takes a topic back. */
export async function unassignTopic(teacherKey: string, id: string, opts: ApiOptions = {}): Promise<ClassOutcome<null>> {
  const reply = await callApi('/class/unassign', { method: 'POST', body: { id }, token: teacherKey.trim() }, opts);
  return failed<null>(reply) ?? { status: 'ok', value: null };
}

/**
 * What this student's class has set. `not_found` means they are in no class
 * (the server forgot it or the teacher's class is gone): the screen drops the
 * local membership then.
 */
export async function loadClassTasks(store: AppStore, opts: ApiOptions = {}): Promise<ClassOutcome<ClassTasks>> {
  const user = await store.loadUser();
  if (!user) return { status: 'error' };
  const reply = await studentCall(store, '/class/tasks', { studentId: user.studentId }, opts);
  const bad = failed<ClassTasks>(reply);
  if (bad) return bad;
  const parsed = ClassTasks.safeParse(parseJson((reply as { text: string }).text));
  return parsed.success ? { status: 'ok', value: parsed.data } : { status: 'error' };
}
