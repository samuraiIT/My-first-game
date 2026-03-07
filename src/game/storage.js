import { STORAGE_KEYS } from "./constants.js";

function hasStorage(storage) {
  return !!storage && typeof storage.getItem === "function" && typeof storage.setItem === "function";
}

export function parsePatchObject(raw) {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const clean = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof key !== "string") continue;
      const block = Number(value);
      if (!Number.isFinite(block)) continue;
      clean[key] = block;
    }

    return clean;
  } catch {
    return {};
  }
}

export function parsePlayerState(raw) {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;

    const x = Number(parsed.x);
    const y = Number(parsed.y);
    const z = Number(parsed.z);
    const yaw = Number(parsed.yaw);
    const pitch = Number(parsed.pitch);

    if (![x, y, z, yaw, pitch].every(Number.isFinite)) return null;

    return { x, y, z, yaw, pitch };
  } catch {
    return null;
  }
}

export function parseInventoryObject(raw) {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const out = {};
    for (const [itemId, count] of Object.entries(parsed)) {
      const qty = Number(count);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      out[itemId] = Math.floor(qty);
    }

    return out;
  } catch {
    return {};
  }
}

export function loadPatchObject(storage = globalThis.localStorage, key = STORAGE_KEYS.patches) {
  if (!hasStorage(storage)) return {};
  return parsePatchObject(storage.getItem(key));
}

export function savePatchObject(patchObject, storage = globalThis.localStorage, key = STORAGE_KEYS.patches) {
  if (!hasStorage(storage)) return;
  storage.setItem(key, JSON.stringify(patchObject));
}

export function loadPlayerState(storage = globalThis.localStorage, key = STORAGE_KEYS.player) {
  if (!hasStorage(storage)) return null;
  return parsePlayerState(storage.getItem(key));
}

export function savePlayerState(playerState, storage = globalThis.localStorage, key = STORAGE_KEYS.player) {
  if (!hasStorage(storage)) return;
  storage.setItem(key, JSON.stringify(playerState));
}

export function loadInventoryObject(storage = globalThis.localStorage, key = STORAGE_KEYS.inventory) {
  if (!hasStorage(storage)) return {};
  return parseInventoryObject(storage.getItem(key));
}

export function saveInventoryObject(inventoryObject, storage = globalThis.localStorage, key = STORAGE_KEYS.inventory) {
  if (!hasStorage(storage)) return;
  storage.setItem(key, JSON.stringify(inventoryObject));
}
