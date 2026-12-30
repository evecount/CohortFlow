import { UNLOCK_STORAGE_KEY, UNLOCK_TOKEN } from './limits.js';

const DB_NAME = 'cohortflow-pages';
const STORE = 'session';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function persistUnlock() {
  localStorage.setItem(UNLOCK_STORAGE_KEY, UNLOCK_TOKEN);
}

export function hasUnlock() {
  return localStorage.getItem(UNLOCK_STORAGE_KEY) === UNLOCK_TOKEN;
}

export function tokenMatches(value) {
  return String(value || '') === UNLOCK_TOKEN;
}

export async function saveSession(session) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(session, 'current');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadSession() {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get('current');
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return value;
}
