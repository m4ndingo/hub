import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { generateKey, hashKey, safeEqualHex } from './security.js';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || '/data');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function projectFile(slug) {
  ensureDir(DATA_DIR);
  return path.join(DATA_DIR, `${slug}.json`);
}

function atomicWriteJson(filePath, data) {
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

const cache = new Map();

export function loadProjectStore(slug, seedFactory) {
  if (cache.has(slug)) return cache.get(slug);
  const file = projectFile(slug);
  let state;
  if (fs.existsSync(file)) {
    try {
      state = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!state || !Array.isArray(state.entries)) throw new Error('bad state');
    } catch {
      state = null;
    }
  }
  if (!state) {
    const seeded = typeof seedFactory === 'function' ? seedFactory() : [];
    state = {
      version: 1,
      updatedAt: new Date().toISOString(),
      entries: seeded.map((item) => ({
        ...item,
        id: item.id || crypto.randomBytes(6).toString('hex'),
        seed: true,
        keyHash: null,
        createdAt: item.createdAt || new Date().toISOString(),
        updatedAt: item.updatedAt || new Date().toISOString()
      })),
      meta: {}
    };
    atomicWriteJson(file, state);
  }
  cache.set(slug, state);
  return state;
}

export function saveProjectStore(slug, state) {
  state.updatedAt = new Date().toISOString();
  cache.set(slug, state);
  atomicWriteJson(projectFile(slug), state);
  return state;
}

export function stripPrivate(entry) {
  if (!entry) return entry;
  const { keyHash, ...pub } = entry;
  return pub;
}

export function createEntry(slug, entryData, customId = null) {
  const state = loadProjectStore(slug);
  const key = generateKey();
  const now = new Date().toISOString();
  const entry = {
    ...entryData,
    id: customId || crypto.randomBytes(6).toString('hex'),
    seed: false,
    keyHash: hashKey(key),
    createdAt: now,
    updatedAt: now
  };
  state.entries.push(entry);
  saveProjectStore(slug, state);
  return { entry: stripPrivate(entry), key };
}

export function findEntry(slug, id) {
  const state = loadProjectStore(slug);
  return state.entries.find((e) => e.id === id) || null;
}

export function verifyEntryKey(entry, token, isAdmin = false) {
  if (isAdmin) return true;
  if (!entry || !entry.keyHash || !token) return false;
  return safeEqualHex(entry.keyHash, hashKey(token));
}

export function updateEntry(slug, id, updater) {
  const state = loadProjectStore(slug);
  const idx = state.entries.findIndex((e) => e.id === id);
  if (idx < 0) return null;
  const prev = state.entries[idx];
  const next = {
    ...prev,
    ...updater(prev),
    id: prev.id,
    keyHash: prev.keyHash,
    seed: prev.seed,
    createdAt: prev.createdAt,
    updatedAt: new Date().toISOString()
  };
  state.entries[idx] = next;
  saveProjectStore(slug, state);
  return stripPrivate(next);
}

export function deleteEntry(slug, id) {
  const state = loadProjectStore(slug);
  const idx = state.entries.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  state.entries.splice(idx, 1);
  saveProjectStore(slug, state);
  return true;
}
