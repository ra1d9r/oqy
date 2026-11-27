import { useSyncExternalStore } from 'react';

/**
 * Dialogs open over one screen (CenterDialog), but the tab bar lives
 * outside that screen. This tells the bar that a dialog is open, so it dims
 * with the rest and a tap on it closes the dialog, like a tap on the dim.
 * The last opened dialog is on top.
 */
type Entry = { id: number; close: () => void };
let stack: Entry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openDim(close: () => void): () => void {
  const entry = { id: nextId++, close };
  stack = [...stack, entry];
  emit();
  return () => {
    stack = stack.filter((e) => e.id !== entry.id);
    emit();
  };
}

/** Closes the dialog on top, if any. */
export function closeTopDialog(): void {
  stack[stack.length - 1]?.close();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const isOpen = () => stack.length > 0;

export function useDialogOpen(): boolean {
  return useSyncExternalStore(subscribe, isOpen, isOpen);
}
