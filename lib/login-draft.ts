"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// Session-scoped metadata AND local media survive OAuth's full-page navigation.
// IndexedDB avoids sessionStorage's small quota and keeps files off the server.
const TTL = 2 * 60 * 60 * 1000;
const flushers = new Set<() => Promise<void>>();
const pending = new Set<Promise<void>>();
const failedWrites = new Map<string, unknown>();
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("generation-login-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Draft storage is blocked"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      const tx = db.transaction("drafts", "readwrite");
      const cursor = tx.objectStore("drafts").openCursor();
      cursor.onsuccess = () => {
        const item = cursor.result;
        if (!item) return;
        if (!item.value?.savedAt || Date.now() - item.value.savedAt > TTL) item.delete();
        item.continue();
      };
      resolve(db);
    };
  }).catch((error) => { database = undefined; throw error; });
  return database;
}

function draftKey(path: string, scope: string) {
  let tab = sessionStorage.getItem("generation-login-tab");
  if (!tab) {
    tab = crypto.randomUUID();
    sessionStorage.setItem("generation-login-tab", tab);
  }
  return `${tab}:${path}:${scope}`;
}

function mediaSources(data: Record<string, any>) {
  const sources = new Map<string, Blob>();
  const add = (preview: unknown, file: unknown) => {
    if (typeof preview === "string" && file instanceof Blob) sources.set(preview, file);
  };
  const visit = (value: any) => {
    if (!value || typeof value !== "object" || value instanceof Blob) return;
    if (value instanceof Map) { value.forEach((file, preview) => add(preview, file)); return; }
    if (Array.isArray(value)) { value.forEach(visit); return; }
    add(value.preview, value.file);
    add(value.imagePreview, value.imageFile);
    add(value.audioPreview, value.audioFile);
    const previews = value.uploadedImagePreviews || value.images;
    const files = value.selectedFiles || value.selectedImageFiles;
    if (Array.isArray(previews) && Array.isArray(files)) previews.forEach((url, i) => add(url, files[i]));
    Object.values(value).forEach(visit);
  };
  visit(data);
  return sources;
}

// Only files, previews and form settings are passed in by each form. Never auth data.
async function encode(value: unknown, previews = new Map<string, Promise<unknown>>(), sources = new Map<string, Blob>()): Promise<unknown> {
  if (value instanceof File) return { draftType: "file", blob: value, name: value.name, modified: value.lastModified };
  if (typeof value === "string" && value.startsWith("blob:")) {
    if (sources.has(value)) return { draftType: "preview", id: value, blob: sources.get(value) };
    if (!previews.has(value)) previews.set(value, fetch(value).then(async (response) => {
      if (!response.ok) throw new Error("Could not save image preview");
      return { draftType: "preview", id: value, blob: await response.blob() };
    }));
    return previews.get(value)!;
  }
  if (value instanceof Map) return { draftType: "map", entries: await encode([...value.entries()], previews, sources) };
  if (Array.isArray(value)) return Promise.all(value.map((item) => encode(item, previews, sources)));
  if (value && typeof value === "object") {
    return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await encode(item, previews, sources)])));
  }
  return value;
}

function decode(value: any, previews = new Map<string, string>()): any {
  if (value?.draftType === "file" && value.blob instanceof Blob) {
    return new File([value.blob], value.name, { type: value.blob.type, lastModified: value.modified });
  }
  if (value?.draftType === "preview" && value.blob instanceof Blob) {
    if (!previews.has(value.id)) previews.set(value.id, URL.createObjectURL(value.blob));
    return previews.get(value.id);
  }
  if (value?.draftType === "map") return new Map(decode(value.entries, previews));
  if (Array.isArray(value)) return value.map((item) => decode(item, previews));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item, previews)]));
  return value;
}

async function read(key: string) {
  const db = await openDatabase();
  return new Promise<any>((resolve, reject) => {
    const request = db.transaction("drafts").objectStore("drafts").get(key);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const record = request.result;
      resolve(record?.version === 1 && Date.now() - record.savedAt <= TTL ? record.data : null);
    };
  });
}

async function write(key: string, data: unknown) {
  const encoded = await encode(data, new Map(), mediaSources(data as Record<string, any>));
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("drafts", "readwrite");
    tx.objectStore("drafts").put({ version: 1, savedAt: Date.now(), data: encoded }, key);
    // A successful put alone does not mean the transaction has committed.
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Draft save aborted"));
  });
}

export function loginDraftReturnUrl() {
  return flushers.size ? window.location.href : undefined;
}

/** Called immediately before next-auth is allowed to navigate away. */
export async function flushLoginDrafts() {
  await Promise.all([...flushers].map((flush) => flush()));
  await Promise.all([...pending]);
  for (const [key, data] of failedWrites) {
    await write(key, data);
    failedWrites.delete(key);
  }
}

export function useLoginDraft<T extends Record<string, unknown>>(
  scope: string,
  snapshot: T,
  restore: (draft: T) => void,
) {
  const pathname = usePathname();
  const current = useRef({ snapshot, restore });
  current.current = { snapshot, restore };
  const [ready, setReady] = useState(false);
  const controller = useRef<{ save: () => Promise<void> } | null>(null);

  useEffect(() => {
    let active = true;
    let edited = false;
    let queue = Promise.resolve();
    let key: string;
    let hydrated = false;
    setReady(false);
    const onInput = () => { edited = true; };
    document.addEventListener("input", onInput, true);
    const loading = (async () => {
      key = draftKey(window.location.pathname, scope);
      const draft = await read(key);
      if (active && !edited && draft && Object.keys(current.current.snapshot).every((field) => field in draft)) {
        current.current.restore(decode(draft) as T);
      }
    })();
    // A later flush retries storage failures instead of navigating and losing files.
    const loaded = loading.catch(() => undefined).then(() => {
      document.removeEventListener("input", onInput, true);
      if (active) { hydrated = true; setReady(true); }
    });
    const persist = (data: T) => {
      const next = queue.catch(() => undefined).then(() => {
        if (!key) key = draftKey(window.location.pathname, scope);
        return write(key, data).then(
          () => { failedWrites.delete(key); },
          (error) => { failedWrites.set(key, data); throw error; },
        );
      });
      queue = next;
      pending.add(next);
      void next.then(() => pending.delete(next), () => pending.delete(next));
      return next;
    };
    const save = async () => {
      await loaded;
      // Allow React to commit restored fields before collecting the snapshot.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (active) await persist(current.current.snapshot);
    };
    controller.current = { save };
    flushers.add(save);
    return () => {
      active = false;
      document.removeEventListener("input", onInput, true);
      flushers.delete(save);
      // Keep a final write pending when switching between image and video panels.
      if (hydrated) void persist(current.current.snapshot).catch(() => undefined);
    };
  }, [pathname, scope]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      void controller.current?.save().catch(() => undefined);
    }, 180);
    return () => clearTimeout(timer);
    // Each form supplies a fixed list of fields; transient results are excluded.
  }, [ready, ...Object.values(snapshot)]);
}
