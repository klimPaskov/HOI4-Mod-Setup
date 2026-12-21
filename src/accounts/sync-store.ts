// Keeps the sync snapshot (project settings and the queue of unsent changes)
// in IndexedDB, which both the desktop window and the browser have. It holds
// no secrets. If storage is blocked, the snapshot lives until the page closes.

import type { SyncSnapshot, SyncStore } from "./sync";

const DATABASE = "hoi4-mod-setup-sync";
const STORE = "snapshot";
const KEY = "state";

export class IndexedDbSyncStore implements SyncStore {
  private memory: SyncSnapshot | null = null;
  private opened: Promise<IDBDatabase | null> | undefined;

  private open(): Promise<IDBDatabase | null> {
    this.opened ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.opened;
  }

  async load(): Promise<SyncSnapshot | null> {
    const database = await this.open();
    if (!database) return this.memory;
    return new Promise((resolve) => {
      try {
        const request = database.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
        request.onsuccess = () => resolve((request.result as SyncSnapshot | undefined) ?? this.memory);
        request.onerror = () => resolve(this.memory);
      } catch {
        resolve(this.memory);
      }
    });
  }

  async save(snapshot: SyncSnapshot): Promise<void> {
    this.memory = structuredClone(snapshot);
    const database = await this.open();
    if (!database) return;
    await new Promise<void>((resolve) => {
      try {
        const request = database.transaction(STORE, "readwrite").objectStore(STORE).put(this.memory, KEY);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}
