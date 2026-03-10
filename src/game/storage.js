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
    const health = Number(parsed.health);
    const air = Number(parsed.air);
    const stamina = Number(parsed.stamina);
    const xp = Number(parsed.xp);
    const xpLevel = Number(parsed.xpLevel);

    if (![x, y, z, yaw, pitch].every(Number.isFinite)) return null;

    const out = { x, y, z, yaw, pitch };
    if (Number.isFinite(health)) out.health = health;
    if (Number.isFinite(air)) out.air = air;
    if (Number.isFinite(stamina)) out.stamina = stamina;
    if (Number.isFinite(xp)) out.xp = xp;
    if (Number.isFinite(xpLevel)) out.xpLevel = xpLevel;
    if (parsed.toolDurability && typeof parsed.toolDurability === "object") {
      const toolDurability = {};
      for (const [itemId, value] of Object.entries(parsed.toolDurability)) {
        const durability = Number(value);
        if (!Number.isFinite(durability) || durability <= 0) continue;
        toolDurability[itemId] = durability;
      }
      if (Object.keys(toolDurability).length > 0) {
        out.toolDurability = toolDurability;
      }
    }
    return out;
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

export function parseGameSettings(raw) {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const out = {};
    const mouseSensitivity = Number(parsed.mouseSensitivity);
    const exposure = Number(parsed.exposure);
    const fogNear = Number(parsed.fogNear);
    const fogFar = Number(parsed.fogFar);
    const vignetteStrength = Number(parsed.vignetteStrength);
    const textureNoise = Number(parsed.textureNoise);

    if (Number.isFinite(mouseSensitivity)) out.mouseSensitivity = mouseSensitivity;
    if (typeof parsed.invertY === "boolean") out.invertY = parsed.invertY;
    if (typeof parsed.sprintLock === "boolean") out.sprintLock = parsed.sprintLock;
    if (Number.isFinite(exposure)) out.exposure = exposure;
    if (Number.isFinite(fogNear)) out.fogNear = fogNear;
    if (Number.isFinite(fogFar)) out.fogFar = fogFar;
    if (Number.isFinite(vignetteStrength)) out.vignetteStrength = vignetteStrength;
    if (Number.isFinite(textureNoise)) out.textureNoise = textureNoise;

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

export function loadGameSettings(storage = globalThis.localStorage, key = STORAGE_KEYS.settings) {
  if (!hasStorage(storage)) return {};
  return parseGameSettings(storage.getItem(key));
}

export function saveGameSettings(settings, storage = globalThis.localStorage, key = STORAGE_KEYS.settings) {
  if (!hasStorage(storage)) return;
  storage.setItem(key, JSON.stringify(settings));
}
