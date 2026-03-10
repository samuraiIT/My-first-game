import { BLOCK, BLOCK_DEF, HOTBAR_SLOTS, ITEM, ITEM_DEF, MOB, PASSIVE_MOB, PLAYER, WORLD } from "../game/constants.js";
import { raycastVoxel } from "../game/raycast.js";
import {
  loadInventoryObject,
  loadPatchObject,
  loadPlayerState,
  saveInventoryObject,
  savePatchObject,
  savePlayerState,
} from "../game/storage.js";
import { createWorldState } from "../game/world.js";
import { craftRecipe, getRecipeList } from "./crafting.js";
import { createInventory } from "./inventory.js";

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function forwardFromYawPitch(yaw, pitch) {
  const cosPitch = Math.cos(pitch);
  const x = Math.sin(yaw) * cosPitch;
  const y = Math.sin(pitch);
  const z = Math.cos(yaw) * cosPitch;
  const invLen = 1 / Math.hypot(x, y, z);
  return [x * invLen, y * invLen, z * invLen];
}

function normalizeOptions(optionsOrStorage) {
  if (optionsOrStorage && typeof optionsOrStorage.getItem === "function") {
    return { storage: optionsOrStorage };
  }
  if (optionsOrStorage && typeof optionsOrStorage === "object") {
    return optionsOrStorage;
  }
  return {};
}

const MOB_CASTLE_PATTERN = (() => {
  const radius = 2;
  const pattern = [];

  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const perimeter = Math.abs(dx) === radius || Math.abs(dz) === radius;
      if (perimeter) pattern.push([dx, 0, dz]);
    }
  }

  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const perimeter = Math.abs(dx) === radius || Math.abs(dz) === radius;
      const gate = dz === radius && dx === 0;
      if (perimeter && !gate) pattern.push([dx, 1, dz]);
    }
  }

  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const perimeter = Math.abs(dx) === radius || Math.abs(dz) === radius;
      if (perimeter && ((dx + dz) & 1) === 0) pattern.push([dx, 2, dz]);
    }
  }

  for (const [dx, dz] of [
    [-radius, -radius],
    [radius, -radius],
    [-radius, radius],
    [radius, radius],
  ]) {
    pattern.push([dx, 2, dz]);
    pattern.push([dx, 3, dz]);
  }

  pattern.push([0, 1, 0], [0, 2, 0]);
  return pattern;
})();

const MOB_ASSAULT_RAMP_PATTERN = (() => {
  const pattern = [];
  const steps = 3;
  for (let step = 0; step < steps; step += 1) {
    const topLevel = Math.min(1, step);
    for (let level = 0; level <= topLevel; level += 1) {
      pattern.push([step, level]);
    }
  }
  return pattern;
})();

export function createLocalServer(optionsOrStorage = {}) {
  const options = normalizeOptions(optionsOrStorage);
  const storage = options.storage ?? globalThis.localStorage;
  const initialPatchObject = options.initialPatchObject ?? null;
  const initialPlayerState = options.initialPlayerState ?? null;
  const initialInventoryObject = options.initialInventoryObject ?? null;
  const initialDayTime = Number.isFinite(options.initialDayTime) ? options.initialDayTime : 0.28;
  const mobConfig = { ...MOB, ...(options.mobConfig ?? {}) };
  const passiveConfig = { ...PASSIVE_MOB, ...(options.passiveMobConfig ?? {}) };

  const world = createWorldState();
  world.generate();
  world.applyPatchObject(initialPatchObject ?? loadPatchObject(storage));
  world.rebuildAllChunkMeshes();

  const inventory = createInventory(initialInventoryObject ?? loadInventoryObject(storage));
  const starterBlockCount = (blockId) => {
    if (blockId === BLOCK.TORCH) return 20;
    if (blockId === BLOCK.GLASS) return 28;
    return 44;
  };
  const starterItemCount = (itemId) => {
    if (itemId === ITEM.CARROT) return 8;
    if (itemId === ITEM.LEAD) return 1;
    return 1;
  };
  if (inventory.isEmpty()) {
    for (const slot of HOTBAR_SLOTS) {
      if (slot.kind === "block") {
        inventory.add(slot.id, starterBlockCount(slot.id));
      } else if (slot.kind === "item") {
        inventory.add(slot.id, starterItemCount(slot.id));
      }
    }
  } else {
    for (const slot of HOTBAR_SLOTS) {
      if (slot.kind === "item" && !inventory.has(slot.id, 1)) {
        inventory.add(slot.id, starterItemCount(slot.id));
      }
    }
  }

  const spawn = world.findSpawn();
  const player = {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: Math.PI,
    pitch: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: false,
    fallSpeed: 0,
    health: PLAYER.maxHealth,
    air: PLAYER.maxAirSeconds,
    stamina: 20,
    maxStamina: 20,
    xp: 0,
    xpLevel: 1,
    drownTimer: 0,
    regenTimer: 0,
    hurtCooldown: 0,
  };

  const savedPlayer = initialPlayerState ?? loadPlayerState(storage);
  if (savedPlayer) {
    player.x = clamp(savedPlayer.x, 1, WORLD.sizeX - 1);
    player.y = clamp(savedPlayer.y, 1, WORLD.sizeY - 1);
    player.z = clamp(savedPlayer.z, 1, WORLD.sizeZ - 1);
    player.yaw = savedPlayer.yaw;
    player.pitch = clamp(savedPlayer.pitch, -1.54, 1.54);
    if (Number.isFinite(savedPlayer.health)) {
      player.health = clamp(savedPlayer.health, 1, PLAYER.maxHealth);
    }
    if (Number.isFinite(savedPlayer.air)) {
      player.air = clamp(savedPlayer.air, 0, PLAYER.maxAirSeconds);
    }
    if (Number.isFinite(savedPlayer.stamina)) {
      player.stamina = clamp(savedPlayer.stamina, 0, player.maxStamina);
    }
    if (Number.isFinite(savedPlayer.xp)) {
      player.xp = Math.max(0, savedPlayer.xp);
    }
    if (Number.isFinite(savedPlayer.xpLevel)) {
      player.xpLevel = Math.max(1, Math.floor(savedPlayer.xpLevel));
    }
  }

  const toolDurability = {};
  if (savedPlayer?.toolDurability && typeof savedPlayer.toolDurability === "object") {
    for (const [itemId, value] of Object.entries(savedPlayer.toolDurability)) {
      const durability = Number(value);
      if (!Number.isFinite(durability) || durability <= 0) continue;
      toolDurability[itemId] = durability;
    }
  }

  const input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
    dive: false,
    breaking: false,
    placing: false,
  };

  const BREAK_ACTION_COOLDOWN = 0.12;
  const PLACE_ACTION_COOLDOWN = 0.14;

  let selectedHotbar = 0;
  let breakCooldown = 0;
  let placeCooldown = 0;
  let leadToggleCooldown = 0;
  let dayTime = ((initialDayTime % 1) + 1) % 1;
  let craftMessage = "";
  let randomState = ((WORLD.seed ^ 0x9e3779b9) >>> 0) + 1;
  let mobSpawnTimer = 0;
  let siegeNightFactor = 0;
  let nextMobId = 1;
  let nextPassiveId = 1;
  const mobs = [];
  const passives = [];

  const target = {
    hit: false,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 0,
    block: BLOCK.AIR,
    distance: 0,
  };

  const interactionTarget = {
    type: "none",
    id: 0,
    kind: "",
    distance: 0,
    following: false,
    tethered: false,
  };

  const breakState = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    progress: 0,
    hardness: 1,
  };

  const ATTACK_ACTION_COOLDOWN = 0.24;
  const MELEE_ATTACK_RANGE = 3.7;
  const passiveTargetRay = {
    hit: false,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 0,
    block: BLOCK.AIR,
    distance: 0,
  };
  const hostileTargetRay = {
    hit: false,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 0,
    block: BLOCK.AIR,
    distance: 0,
  };

  function itemMaxDurability(itemId) {
    return Math.max(0, Math.floor(ITEM_DEF[itemId]?.durabilityMax ?? 0));
  }

  function ensureToolDurability(itemId) {
    const max = itemMaxDurability(itemId);
    if (max <= 0) return 0;
    if (!inventory.has(itemId, 1)) {
      delete toolDurability[itemId];
      return 0;
    }
    const current = Number(toolDurability[itemId]);
    if (!Number.isFinite(current) || current <= 0) {
      toolDurability[itemId] = max;
      return max;
    }
    toolDurability[itemId] = clamp(Math.floor(current), 1, max);
    return toolDurability[itemId];
  }

  function consumeToolDurability(itemId, amount = 1) {
    const max = itemMaxDurability(itemId);
    if (max <= 0 || !inventory.has(itemId, 1)) return false;

    const current = ensureToolDurability(itemId);
    if (current <= 0) return false;

    const next = current - Math.max(1, Math.floor(amount));
    if (next > 0) {
      toolDurability[itemId] = next;
      return false;
    }

    const removed = inventory.remove(itemId, 1);
    if (!removed) return false;

    if (inventory.has(itemId, 1)) {
      toolDurability[itemId] = max;
    } else {
      delete toolDurability[itemId];
      craftMessage = `${ITEM_DEF[itemId]?.name ?? "Инструмент"} сломан`;
    }
    return true;
  }

  function ensureToolDurabilityForInventory() {
    for (const slot of HOTBAR_SLOTS) {
      if (slot.kind !== "item") continue;
      ensureToolDurability(slot.id);
    }
  }

  ensureToolDurabilityForInventory();

  function random() {
    randomState = (randomState * 1664525 + 1013904223) >>> 0;
    return randomState / 4294967295;
  }

  function computeNightFactor() {
    const daylight = 0.5 + 0.5 * Math.sin(dayTime * Math.PI * 2);
    return clamp((0.55 - daylight) / 0.55, 0, 1);
  }

  function respawnPlayer(message = "") {
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.grounded = false;
    player.fallSpeed = 0;
    player.health = PLAYER.maxHealth;
    player.air = PLAYER.maxAirSeconds;
    player.stamina = player.maxStamina;
    player.drownTimer = 0;
    player.regenTimer = 0;
    player.hurtCooldown = 0;
    resetBreakState();
    if (message) {
      craftMessage = message;
    }
  }

  function applyDamage(amount, reason = "") {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const damage = Math.floor(amount);
    if (damage <= 0) return;
    player.health = Math.max(0, player.health - damage);
    player.regenTimer = 0;
    if (player.health <= 0) {
      respawnPlayer(reason || "Вы погибли и были возрождены");
    }
  }

  function grantXp(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    player.xp += amount;
    let threshold = player.xpLevel * 10;
    while (player.xp >= threshold) {
      player.xp -= threshold;
      player.xpLevel += 1;
      threshold = player.xpLevel * 10;
    }
  }

  function grantMobLoot(mob) {
    if (!mob) return [];
    const drops = [];

    const addDrop = (itemId, qty = 1) => {
      const amount = Math.max(1, Math.floor(qty));
      inventory.add(itemId, amount);
      drops.push(`${BLOCK_DEF[itemId]?.name ?? ITEM_DEF[itemId]?.name ?? itemId} x${amount}`);
    };

    if (mob.kind === "hostile") {
      if (random() < 0.62) addDrop(BLOCK.DIRT, 1);
      if (random() < 0.36) addDrop(BLOCK.WOOD, 1);
      if (mob.builder && random() < 0.75) addDrop(BLOCK.COBBLE, 2);
      if (random() < 0.16) addDrop(BLOCK.TORCH, 1);
      if (random() < 0.12) addDrop(BLOCK.SAND, 1);
      if (random() < 0.2) addDrop(ITEM.CARROT, 1);
      if (drops.length === 0) addDrop(BLOCK.DIRT, 1);
      return drops;
    }

    if (mob.kind === "cow" || mob.kind === "pig" || mob.kind === "sheep") {
      if (random() < 0.65) addDrop(BLOCK.WOOD, 1);
    }
    return drops;
  }

  function passiveName(kind) {
    if (kind === "pig") return "Свинья";
    if (kind === "sheep") return "Овца";
    if (kind === "cow") return "Корова";
    if (kind === "chicken") return "Курица";
    if (kind === "villager") return "Житель";
    return "Существо";
  }

  function isHeadUnderwater() {
    return isPlayerWaterAtOffset(PLAYER.eyeHeight);
  }

  function isPlayerWaterAtOffset(offsetY) {
    const sampleY = Math.floor(player.y + offsetY);
    const reach = PLAYER.radius * 0.95;
    const minX = Math.floor(player.x - reach);
    const maxX = Math.floor(player.x + reach);
    const minZ = Math.floor(player.z - reach);
    const maxZ = Math.floor(player.z + reach);
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (world.getBlock(x, sampleY, z) === BLOCK.WATER) return true;
      }
    }
    return false;
  }

  function isPlayerInWater() {
    return (
      isPlayerWaterAtOffset(0.08) ||
      isPlayerWaterAtOffset(PLAYER.height * 0.48) ||
      isPlayerWaterAtOffset(PLAYER.height * 0.82)
    );
  }

  function updateVitals(dt) {
    const drownInterval = Math.max(0.05, PLAYER.drownDamageInterval);
    const regenInterval = Math.max(0.05, PLAYER.regenInterval);
    player.hurtCooldown = Math.max(0, player.hurtCooldown - dt);

    if (isHeadUnderwater()) {
      player.air = Math.max(0, player.air - dt);
      player.regenTimer = 0;

      if (player.air <= 0) {
        player.drownTimer += dt;
        while (player.drownTimer >= drownInterval) {
          applyDamage(PLAYER.drownDamage, "Вы утонули и были возрождены");
          player.drownTimer = Math.max(0, player.drownTimer - drownInterval);
        }
      } else {
        player.drownTimer = 0;
      }
      return;
    }

    player.air = PLAYER.maxAirSeconds;
    player.drownTimer = 0;

    if (player.health < PLAYER.maxHealth && player.stamina > 5) {
      player.regenTimer += dt;
      while (player.regenTimer >= regenInterval && player.health < PLAYER.maxHealth) {
        player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.regenAmount);
        player.regenTimer -= regenInterval;
      }
    } else {
      player.regenTimer = 0;
    }
  }

  function isMobInWaterAt(px, py, pz) {
    const foot = world.getBlock(Math.floor(px), Math.floor(py + 0.08), Math.floor(pz));
    const body = world.getBlock(Math.floor(px), Math.floor(py + mobConfig.height * 0.55), Math.floor(pz));
    return foot === BLOCK.WATER || body === BLOCK.WATER;
  }

  function findWalkableSurfaceY(x, z, avoidWater = false) {
    if (!world.inBounds(x, 1, z)) return null;

    for (let y = WORLD.sizeY - 3; y >= 1; y -= 1) {
      const ground = world.getBlock(x, y, z);
      if (!BLOCK_DEF[ground].solid) continue;

      const body = world.getBlock(x, y + 1, z);
      const head = world.getBlock(x, y + 2, z);
      if (BLOCK_DEF[body].solid || BLOCK_DEF[head].solid) continue;
      if (avoidWater && (body === BLOCK.WATER || head === BLOCK.WATER)) continue;
      if (body === BLOCK.AIR && head === BLOCK.AIR) {
        return y;
      }
    }

    return null;
  }

  function findWalkableSurfaceNearY(x, z, aroundSurfaceY, avoidWater = false) {
    if (!world.inBounds(x, 1, z)) return null;

    const minY = clamp(Math.floor(aroundSurfaceY - mobConfig.dropDown), 1, WORLD.sizeY - 3);
    const maxY = clamp(Math.floor(aroundSurfaceY + mobConfig.stepUp), 1, WORLD.sizeY - 3);

    for (let y = maxY; y >= minY; y -= 1) {
      const ground = world.getBlock(x, y, z);
      if (!BLOCK_DEF[ground].solid) continue;

      const body = world.getBlock(x, y + 1, z);
      const head = world.getBlock(x, y + 2, z);
      if (BLOCK_DEF[body].solid || BLOCK_DEF[head].solid) continue;
      if (avoidWater && (body === BLOCK.WATER || head === BLOCK.WATER)) continue;
      return y;
    }

    return null;
  }

  function mobCollidesAt(px, py, pz) {
    const minX = Math.floor(px - mobConfig.radius);
    const maxX = Math.floor(px + mobConfig.radius);
    const minY = Math.floor(py);
    const maxY = Math.floor(py + mobConfig.height - 0.001);
    const minZ = Math.floor(pz - mobConfig.radius);
    const maxZ = Math.floor(pz + mobConfig.radius);

    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const block = world.getBlock(x, y, z);
          if (BLOCK_DEF[block].solid) return true;
        }
      }
    }

    return false;
  }

  const mobRaycastHit = {
    hit: false,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 0,
    nz: 0,
    block: BLOCK.AIR,
    distance: 0,
  };

  function hasMobLineOfSightToPlayer(mob) {
    const sx = mob.x;
    const sy = mob.y + mobConfig.height * 0.72;
    const sz = mob.z;

    const tx = player.x;
    const ty = player.y + PLAYER.eyeHeight * 0.7;
    const tz = player.z;

    const dx = tx - sx;
    const dy = ty - sy;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= 0.001) return true;

    raycastVoxel(world, sx, sy, sz, dx / dist, dy / dist, dz / dist, dist, mobRaycastHit, true);
    return !mobRaycastHit.hit;
  }

  function spawnMobNearPlayer() {
    if (mobs.length >= mobConfig.maxCount) return false;

    const attempts = 12;
    for (let i = 0; i < attempts; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = mobConfig.spawnRadiusMin + random() * (mobConfig.spawnRadiusMax - mobConfig.spawnRadiusMin);

      const mx = clamp(player.x + Math.cos(angle) * radius, 2, WORLD.sizeX - 3);
      const mz = clamp(player.z + Math.sin(angle) * radius, 2, WORLD.sizeZ - 3);
      const distToPlayer = Math.hypot(player.x - mx, player.z - mz);
      if (distToPlayer < mobConfig.spawnRadiusMin * 0.9) continue;

      const surfaceY = findWalkableSurfaceNearY(Math.floor(mx), Math.floor(mz), player.y - 1, true);
      if (surfaceY === null) continue;
      if (isMobInWaterAt(mx, surfaceY + 1, mz)) continue;

      const builderChance = clamp(mobConfig.builderChance, 0, 1);
      const isBuilder = mobConfig.buildersEnabled !== false && random() < builderChance;

      mobs.push({
        id: nextMobId++,
        kind: "hostile",
        x: mx,
        y: surfaceY + 1,
        z: mz,
        health: mobConfig.maxHealth,
        attackCooldown: 0.45 + random() * 0.55,
        attackCharge: 0,
        stunTimer: 0,
        alertTimer: 0,
        air: mobConfig.maxAirSeconds,
        drownTimer: 0,
        builder: isBuilder,
        buildCooldown: isBuilder ? Math.max(0.05, mobConfig.buildCooldownMin) * (0.6 + random() * 0.8) : Infinity,
        buildCount: 0,
        buildCursor: Math.floor(random() * MOB_CASTLE_PATTERN.length),
        buildAnchorX: Math.floor(mx),
        buildAnchorZ: Math.floor(mz),
        buildBaseY: surfaceY + 1,
        buildFailStreak: 0,
        assaultCursor: 0,
        assaultOriginX: NaN,
        assaultOriginZ: NaN,
        assaultDirX: 0,
        assaultDirZ: 0,
        assaultBaseY: NaN,
        assaultFailStreak: 0,
      });
      return true;
    }

    return false;
  }

  function debugSpawnHostile(options = {}) {
    const mx = clamp(Number.isFinite(options.x) ? options.x : player.x + 1.4, 2, WORLD.sizeX - 3);
    const mz = clamp(Number.isFinite(options.z) ? options.z : player.z + 1.4, 2, WORLD.sizeZ - 3);
    let surfaceY = Number.isFinite(options.y)
      ? Math.floor(options.y) - 1
      : findWalkableSurfaceNearY(Math.floor(mx), Math.floor(mz), player.y - 1, true);
    if (!Number.isFinite(surfaceY)) {
      surfaceY = findWalkableSurfaceY(Math.floor(mx), Math.floor(mz), true);
    }
    if (!Number.isFinite(surfaceY)) return false;
    if (isMobInWaterAt(mx, surfaceY + 1, mz)) return false;

    const isBuilder = options.builder === true;
    mobs.push({
      id: nextMobId++,
      kind: "hostile",
      x: mx,
      y: surfaceY + 1,
      z: mz,
      health: Number.isFinite(options.health) ? Math.max(1, Math.floor(options.health)) : mobConfig.maxHealth,
      attackCooldown: 0.2,
      attackCharge: 0,
      stunTimer: 0,
      alertTimer: 0,
      air: mobConfig.maxAirSeconds,
      drownTimer: 0,
      builder: isBuilder,
      buildCooldown: isBuilder ? Math.max(0.05, mobConfig.buildCooldownMin) : Infinity,
      buildCount: 0,
      buildCursor: 0,
      buildAnchorX: Math.floor(mx),
      buildAnchorZ: Math.floor(mz),
      buildBaseY: surfaceY + 1,
      buildFailStreak: 0,
      assaultCursor: 0,
      assaultOriginX: NaN,
      assaultOriginZ: NaN,
      assaultDirX: 0,
      assaultDirZ: 0,
      assaultBaseY: NaN,
      assaultFailStreak: 0,
    });
    return true;
  }

  function debugSpawnPassive(options = {}) {
    const kind = typeof options.kind === "string" ? options.kind : "sheep";
    const px = clamp(Number.isFinite(options.x) ? options.x : player.x + 2, 2, WORLD.sizeX - 3);
    const pz = clamp(Number.isFinite(options.z) ? options.z : player.z + 2, 2, WORLD.sizeZ - 3);
    const entity = spawnPassiveAt(kind, px, pz);
    if (!entity) return false;
    if (Number.isFinite(options.y)) {
      entity.y = clamp(Math.floor(options.y), 1, WORLD.sizeY - 3);
    }
    entity.followTimer = Number.isFinite(options.followTimer) ? Math.max(0, options.followTimer) : 0;
    entity.calmTimer = Number.isFinite(options.calmTimer) ? Math.max(0, options.calmTimer) : 0;
    if (Number.isFinite(options.tetherRadius)) {
      entity.tetherRadius = Math.max(2, options.tetherRadius);
    }
    entity.tethered = options.tethered === true;
    if (entity.tethered) {
      entity.tetherX = Math.floor(player.x);
      entity.tetherY = Math.max(1, Math.floor(player.y));
      entity.tetherZ = Math.floor(player.z);
    }
    return true;
  }

  function passiveDimensions(kind) {
    if (kind === "chicken") return { radius: 0.22, height: 0.86 };
    if (kind === "villager") return { radius: 0.31, height: 1.72 };
    if (kind === "sheep") return { radius: 0.31, height: 1.26 };
    if (kind === "cow") return { radius: 0.34, height: 1.38 };
    return { radius: 0.3, height: 1.16 };
  }

  function passiveCollidesAt(entity, px, py, pz) {
    const dims = passiveDimensions(entity.kind);
    const minX = Math.floor(px - dims.radius);
    const maxX = Math.floor(px + dims.radius);
    const minY = Math.floor(py);
    const maxY = Math.floor(py + dims.height - 0.001);
    const minZ = Math.floor(pz - dims.radius);
    const maxZ = Math.floor(pz + dims.radius);

    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const block = world.getBlock(x, y, z);
          if (BLOCK_DEF[block].solid) return true;
        }
      }
    }

    return false;
  }

  function movePassiveBy(entity, deltaX, deltaZ) {
    const total = Math.hypot(deltaX, deltaZ);
    if (total <= 0.00001) return false;

    const steps = Math.max(1, Math.ceil(total / 0.18));
    const sx = deltaX / steps;
    const sz = deltaZ / steps;
    let moved = false;

    for (let step = 0; step < steps; step += 1) {
      const nx = entity.x + sx;
      const nz = entity.z + sz;
      const aroundY = entity.y - 1;
      const nextSurfaceY = findWalkableSurfaceNearY(Math.floor(nx), Math.floor(nz), aroundY);
      if (nextSurfaceY === null) break;

      const ny = nextSurfaceY + 1;
      if (passiveCollidesAt(entity, nx, ny, nz)) break;

      entity.x = nx;
      entity.y = ny;
      entity.z = nz;
      moved = true;
    }
    return moved;
  }

  function spawnPassiveAt(kind, x, z) {
    if (passives.length >= Math.max(0, Math.floor(passiveConfig.maxCount))) return null;
    const px = clamp(x, 2, WORLD.sizeX - 3);
    const pz = clamp(z, 2, WORLD.sizeZ - 3);
    const surfaceY = findWalkableSurfaceY(Math.floor(px), Math.floor(pz));
    if (surfaceY === null) return null;

    const entity = {
      id: nextPassiveId++,
      kind,
      x: px,
      y: surfaceY + 1,
      z: pz,
      wanderTimer: 0.2 + random() * 1.2,
      dirX: Math.cos(random() * Math.PI * 2),
      dirZ: Math.sin(random() * Math.PI * 2),
      panicTimer: 0,
      calmTimer: 0,
      followTimer: 0,
      tethered: false,
      tetherX: 0,
      tetherY: 0,
      tetherZ: 0,
      tetherRadius: Math.max(2, passiveConfig.tetherRadius),
    };
    passives.push(entity);
    return entity;
  }

  function populatePassiveMobsFromLocations() {
    passives.length = 0;
    const locations = typeof world.getLocations === "function" ? world.getLocations() : [];
    const spawnRadius = Math.max(3, passiveConfig.spawnRadius);
    const perVillage = Math.max(1, Math.floor(passiveConfig.spawnPerVillage));
    const kinds = ["pig", "sheep", "cow", "chicken", "villager"];

    for (const loc of locations) {
      if (passives.length >= passiveConfig.maxCount) break;
      if (loc.type !== "village" && loc.type !== "outpost" && loc.type !== "castle") continue;

      const budget = loc.type === "village" ? perVillage : Math.max(1, Math.floor(perVillage * 0.6));
      for (let i = 0; i < budget; i += 1) {
        const angle = random() * Math.PI * 2;
        const radius = 2 + random() * spawnRadius;
        const x = loc.x + Math.cos(angle) * radius;
        const z = loc.z + Math.sin(angle) * radius;
        const kind = kinds[(nextPassiveId + i + Math.floor(random() * 9)) % kinds.length];
        spawnPassiveAt(kind, x, z);
        if (passives.length >= passiveConfig.maxCount) break;
      }
    }

    while (passives.length < Math.min(passiveConfig.maxCount, 6)) {
      const angle = random() * Math.PI * 2;
      const radius = 4 + random() * 7;
      const kind = kinds[passives.length % kinds.length];
      spawnPassiveAt(kind, player.x + Math.cos(angle) * radius, player.z + Math.sin(angle) * radius);
      if (passives.length >= passiveConfig.maxCount) break;
    }
  }

  function ensureTetherAnchor(entity) {
    if (!entity.tethered) return false;
    if (
      !Number.isFinite(entity.tetherX) ||
      !Number.isFinite(entity.tetherY) ||
      !Number.isFinite(entity.tetherZ)
    ) {
      entity.tetherX = Math.floor(entity.x);
      entity.tetherY = Math.max(1, Math.floor(entity.y));
      entity.tetherZ = Math.floor(entity.z);
    }
    entity.tetherRadius = Math.max(2, Number(entity.tetherRadius) || passiveConfig.tetherRadius || 4);
    return true;
  }

  function hardClampPassiveToTether(entity) {
    if (!ensureTetherAnchor(entity)) return;

    const radius = entity.tetherRadius;
    const anchorX = entity.tetherX + 0.5;
    const anchorZ = entity.tetherZ + 0.5;
    const dx = entity.x - anchorX;
    const dz = entity.z - anchorZ;
    const dist = Math.hypot(dx, dz);
    if (dist <= radius + 0.05) return;

    const nx = anchorX + (dx / Math.max(0.001, dist)) * radius * 0.98;
    const nz = anchorZ + (dz / Math.max(0.001, dist)) * radius * 0.98;
    const aroundY = Number.isFinite(entity.tetherY) ? entity.tetherY : entity.y - 1;
    const surfaceY = findWalkableSurfaceNearY(Math.floor(nx), Math.floor(nz), aroundY);
    if (surfaceY === null) return;

    const ny = surfaceY + 1;
    if (passiveCollidesAt(entity, nx, ny, nz)) return;
    entity.x = nx;
    entity.y = ny;
    entity.z = nz;
  }

  function pullPassiveToTether(entity, dt, speed) {
    if (!ensureTetherAnchor(entity)) return false;
    const radius = entity.tetherRadius;
    const anchorX = entity.tetherX + 0.5;
    const anchorZ = entity.tetherZ + 0.5;
    const toAnchorX = anchorX - entity.x;
    const toAnchorZ = anchorZ - entity.z;
    const dist = Math.hypot(toAnchorX, toAnchorZ);
    if (dist <= radius * 0.96) return false;

    const dirX = toAnchorX / Math.max(0.001, dist);
    const dirZ = toAnchorZ / Math.max(0.001, dist);
    movePassiveBy(entity, dirX * speed * dt, dirZ * speed * dt);
    hardClampPassiveToTether(entity);
    return true;
  }

  function updatePassiveMobs(dt) {
    const panicRadius = Math.max(1.5, passiveConfig.panicRadius);
    const baseSpeed = Math.max(0.25, passiveConfig.speed);
    const fleeSpeed = Math.max(baseSpeed, passiveConfig.fleeSpeed);
    const followSpeed = Math.max(baseSpeed * 1.18, fleeSpeed * 0.85);
    const tetherPullSpeed = Math.max(followSpeed, passiveConfig.tetherPullSpeed ?? followSpeed);
    const wanderMin = Math.max(0.4, passiveConfig.wanderIntervalMin);
    const wanderMax = Math.max(wanderMin, passiveConfig.wanderIntervalMax);

    for (const entity of passives) {
      const tethered = ensureTetherAnchor(entity);
      entity.wanderTimer -= dt;
      entity.panicTimer = Math.max(0, entity.panicTimer - dt);
      entity.calmTimer = Math.max(0, entity.calmTimer - dt);
      entity.followTimer = Math.max(0, entity.followTimer - dt);

      const toPlayerX = player.x - entity.x;
      const toPlayerZ = player.z - entity.z;
      const dist = Math.hypot(toPlayerX, toPlayerZ);

      if (entity.followTimer > 0) {
        entity.panicTimer = 0;
        if (dist > 1.65) {
          entity.dirX = toPlayerX / Math.max(0.001, dist);
          entity.dirZ = toPlayerZ / Math.max(0.001, dist);
        } else if (entity.wanderTimer <= 0) {
          const angle = random() * Math.PI * 2;
          entity.dirX = Math.cos(angle);
          entity.dirZ = Math.sin(angle);
          entity.wanderTimer = 0.6 + random() * 1.2;
        }

        const speed = dist > 1.65 ? followSpeed : baseSpeed * 0.55;
        movePassiveBy(entity, entity.dirX * speed * dt, entity.dirZ * speed * dt);
        if (tethered) {
          pullPassiveToTether(entity, dt, tetherPullSpeed);
        }
        continue;
      }

      if (dist <= panicRadius && entity.calmTimer <= 0) {
        entity.panicTimer = 1.4 + random() * 1.4;
        if (dist > 0.001) {
          entity.dirX = -toPlayerX / dist;
          entity.dirZ = -toPlayerZ / dist;
        }
      } else if (entity.wanderTimer <= 0) {
        const angle = random() * Math.PI * 2;
        entity.dirX = Math.cos(angle);
        entity.dirZ = Math.sin(angle);
        entity.wanderTimer = wanderMin + random() * (wanderMax - wanderMin);
      }

      const speed = entity.panicTimer > 0 ? fleeSpeed : baseSpeed;
      movePassiveBy(entity, entity.dirX * speed * dt, entity.dirZ * speed * dt);
      if (tethered) {
        pullPassiveToTether(entity, dt, tetherPullSpeed);
      }
    }

    for (const entity of passives) {
      if (entity.tethered) {
        hardClampPassiveToTether(entity);
      }
    }
  }

  populatePassiveMobsFromLocations();

  function moveMobBy(mob, deltaX, deltaZ) {
    const total = Math.hypot(deltaX, deltaZ);
    if (total <= 0.00001) return false;

    const steps = Math.max(1, Math.ceil(total / 0.16));
    const sx = deltaX / steps;
    const sz = deltaZ / steps;
    let moved = false;

    for (let step = 0; step < steps; step += 1) {
      const nx = mob.x + sx;
      const nz = mob.z + sz;
      const baseSurfaceY = mob.y - 1;
      let nextSurfaceY = findWalkableSurfaceNearY(Math.floor(nx), Math.floor(nz), baseSurfaceY, true);
      if (nextSurfaceY === null) {
        nextSurfaceY = findWalkableSurfaceNearY(Math.floor(nx), Math.floor(nz), baseSurfaceY, false);
      }
      if (nextSurfaceY === null) break;

      const ny = nextSurfaceY + 1;
      if (mobCollidesAt(nx, ny, nz)) break;
      const nowInWater = isMobInWaterAt(mob.x, mob.y, mob.z);
      const nextInWater = isMobInWaterAt(nx, ny, nz);
      if (!nowInWater && nextInWater) break;

      const drop = baseSurfaceY - nextSurfaceY;
      if (drop > mobConfig.fallDamageThreshold) {
        const damage = Math.floor((drop - mobConfig.fallDamageThreshold) * mobConfig.fallDamageScale);
        if (damage > 0) {
          mob.health -= damage;
          if (mob.health <= 0) {
            return true;
          }
        }
      }

      mob.x = nx;
      mob.y = ny;
      mob.z = nz;
      moved = true;
    }

    return moved;
  }

  function updateMobEnvironment(mob, dt) {
    const headBlock = world.getBlock(Math.floor(mob.x), Math.floor(mob.y + mobConfig.height * 0.75), Math.floor(mob.z));
    const drownInterval = Math.max(0.05, mobConfig.drownDamageInterval);

    if (headBlock === BLOCK.WATER) {
      mob.air = Math.max(0, mob.air - dt);
      if (mob.air <= 0) {
        mob.drownTimer += dt;
        while (mob.drownTimer >= drownInterval) {
          mob.health -= Math.max(1, Math.floor(mobConfig.drownDamage));
          mob.drownTimer -= drownInterval;
        }
      }
      return mobConfig.waterSpeedMultiplier;
    }

    mob.air = mobConfig.maxAirSeconds;
    mob.drownTimer = 0;
    return 1;
  }

  function mobBuildCooldown(nightFactor) {
    const minCd = Math.max(0.05, mobConfig.buildCooldownMin);
    const maxCd = Math.max(minCd, mobConfig.buildCooldownMax);
    const base = minCd + random() * (maxCd - minCd);
    return base * lerp(1.2, 0.66, clamp(nightFactor, 0, 1));
  }

  function blockIntersectsMob(x, y, z, mob) {
    const bMinX = x;
    const bMaxX = x + 1;
    const bMinY = y;
    const bMaxY = y + 1;
    const bMinZ = z;
    const bMaxZ = z + 1;

    const mMinX = mob.x - mobConfig.radius;
    const mMaxX = mob.x + mobConfig.radius;
    const mMinY = mob.y;
    const mMaxY = mob.y + mobConfig.height;
    const mMinZ = mob.z - mobConfig.radius;
    const mMaxZ = mob.z + mobConfig.radius;

    return mMinX < bMaxX && mMaxX > bMinX && mMinY < bMaxY && mMaxY > bMinY && mMinZ < bMaxZ && mMaxZ > bMinZ;
  }

  function canMobPlaceBlock(x, y, z, ignoreMobId = null) {
    if (!world.inBounds(x, y, z)) return false;
    const current = world.getBlock(x, y, z);
    if (current !== BLOCK.AIR && current !== BLOCK.WATER) return false;
    if (y <= 0) return false;
    const below = world.getBlock(x, y - 1, z);
    if (!BLOCK_DEF[below].solid) return false;
    if (intersectsPlayerBox(x, y, z)) return false;
    for (const other of mobs) {
      if (ignoreMobId !== null && other.id === ignoreMobId) continue;
      if (blockIntersectsMob(x, y, z, other)) return false;
    }
    return true;
  }

  function refreshMobBuildAnchor(mob) {
    let dirX = mob.x - player.x;
    let dirZ = mob.z - player.z;
    let len = Math.hypot(dirX, dirZ);
    if (len < 0.001) {
      const angle = random() * Math.PI * 2;
      dirX = Math.cos(angle);
      dirZ = Math.sin(angle);
      len = 1;
    }

    const ringDist = 3.4 + random() * 2.8;
    const ax = clamp(Math.floor(player.x + (dirX / len) * ringDist), 3, WORLD.sizeX - 4);
    const az = clamp(Math.floor(player.z + (dirZ / len) * ringDist), 3, WORLD.sizeZ - 4);
    const surface = findWalkableSurfaceY(ax, az);
    if (surface === null) return false;

    mob.buildAnchorX = ax;
    mob.buildAnchorZ = az;
    mob.buildBaseY = surface + 1;
    mob.buildFailStreak = 0;
    return true;
  }

  function hasPlayerFortification() {
    const px = Math.floor(player.x);
    const py = Math.floor(player.y);
    const pz = Math.floor(player.z);
    let fortifiedSides = 0;

    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = px + dx;
      const z = pz + dz;
      if (!world.inBounds(x, py, z) || !world.inBounds(x, py + 1, z)) continue;
      const b0 = world.getBlock(x, py, z);
      const b1 = world.getBlock(x, py + 1, z);
      if (BLOCK_DEF[b0].solid && BLOCK_DEF[b1].solid) {
        fortifiedSides += 1;
      }
    }

    return fortifiedSides >= 2;
  }

  function cardinalTowardPlayer(fromX, fromZ) {
    const dx = player.x - fromX;
    const dz = player.z - fromZ;
    if (Math.abs(dx) <= 0.001 && Math.abs(dz) <= 0.001) return [0, 1];
    if (Math.abs(dx) >= Math.abs(dz)) {
      return [dx >= 0 ? 1 : -1, 0];
    }
    return [0, dz >= 0 ? 1 : -1];
  }

  function refreshMobAssaultPlan(mob) {
    const [dirX, dirZ] = cardinalTowardPlayer(mob.x, mob.z);
    if (dirX === 0 && dirZ === 0) return false;

    const originX = clamp(Math.floor(player.x) - dirX * 2, 2, WORLD.sizeX - 3);
    const originZ = clamp(Math.floor(player.z) - dirZ * 2, 2, WORLD.sizeZ - 3);
    const surfaceY = findWalkableSurfaceNearY(originX, originZ, Math.floor(player.y) - 1);
    if (surfaceY === null) return false;

    mob.assaultOriginX = originX;
    mob.assaultOriginZ = originZ;
    mob.assaultDirX = dirX;
    mob.assaultDirZ = dirZ;
    mob.assaultBaseY = surfaceY + 1;
    mob.assaultCursor = 0;
    mob.assaultFailStreak = 0;
    return true;
  }

  function shouldUseAssaultBuildMode(nightFactor) {
    if (mobConfig.assaultEnabled === false) return false;
    const nightThreshold = clamp(mobConfig.assaultNightThreshold, 0, 1);
    if (nightFactor < nightThreshold) return false;
    if (mobConfig.assaultRequireFortification !== false && !hasPlayerFortification()) return false;
    return true;
  }

  function tryMobBuildAssaultRamp(mob, dt, nightFactor, canChase, distXZ, currentAggroRadius) {
    if (mobConfig.buildersEnabled === false || !mob.builder) return false;
    if (mobConfig.assaultEnabled === false) return false;
    if (mob.stunTimer > 0 || !canChase) return false;

    const nightThreshold = clamp(mobConfig.assaultNightThreshold, 0, 1);
    if (nightFactor < nightThreshold) return false;
    if (mobConfig.assaultRequireFortification !== false && !hasPlayerFortification()) return false;

    const buildMax = Math.max(1, Math.floor(mobConfig.buildMaxPerMob));
    if (mob.buildCount >= buildMax) return false;

    const tooClose = distXZ <= mobConfig.attackRadius * 0.9;
    const tooFar = distXZ >= Math.max(mobConfig.attackRadius * 2.1, currentAggroRadius * 0.95);
    if (tooClose || tooFar) return false;

    mob.buildCooldown = Math.max(0, mob.buildCooldown - dt);
    if (mob.buildCooldown > 0) return false;

    if (
      !Number.isFinite(mob.assaultOriginX) ||
      !Number.isFinite(mob.assaultOriginZ) ||
      mob.assaultFailStreak > MOB_ASSAULT_RAMP_PATTERN.length
    ) {
      if (!refreshMobAssaultPlan(mob)) {
        mob.buildCooldown = mobBuildCooldown(nightFactor);
        return false;
      }
    }

    if (!Number.isFinite(mob.assaultBaseY)) {
      const surfaceY = findWalkableSurfaceNearY(mob.assaultOriginX, mob.assaultOriginZ, Math.floor(player.y) - 1);
      if (surfaceY === null) {
        mob.assaultFailStreak += 1;
        mob.buildCooldown = mobBuildCooldown(nightFactor);
        return false;
      }
      mob.assaultBaseY = surfaceY + 1;
    }

    const support = world.getBlock(mob.assaultOriginX, mob.assaultBaseY - 1, mob.assaultOriginZ);
    if (!BLOCK_DEF[support].solid) {
      mob.assaultFailStreak += 1;
      refreshMobAssaultPlan(mob);
      mob.buildCooldown = mobBuildCooldown(nightFactor);
      return false;
    }

    const pattern = MOB_ASSAULT_RAMP_PATTERN;
    const start = Number.isFinite(mob.assaultCursor) ? mob.assaultCursor % pattern.length : 0;

    for (let scan = 0; scan < pattern.length; scan += 1) {
      const patternIndex = (start + scan) % pattern.length;
      const [step, level] = pattern[patternIndex];
      const bx = mob.assaultOriginX + mob.assaultDirX * step;
      const by = mob.assaultBaseY + level;
      const bz = mob.assaultOriginZ + mob.assaultDirZ * step;

      const current = world.getBlock(bx, by, bz);
      if (BLOCK_DEF[current].solid) {
        mob.assaultCursor = (patternIndex + 1) % pattern.length;
        continue;
      }
      if (!canMobPlaceBlock(bx, by, bz, mob.id)) {
        mob.assaultFailStreak += 1;
        mob.buildCooldown = mobBuildCooldown(nightFactor) * 0.55;
        return false;
      }
      if (!world.setBlock(bx, by, bz, BLOCK.STONE, true)) continue;

      mob.assaultCursor = (patternIndex + 1) % pattern.length;
      mob.assaultFailStreak = 0;
      mob.buildCount += 1;
      mob.buildCooldown = mobBuildCooldown(nightFactor);
      return true;
    }

    mob.assaultFailStreak += 1;
    if (mob.assaultFailStreak >= pattern.length * 0.7) {
      refreshMobAssaultPlan(mob);
    }
    mob.buildCooldown = mobBuildCooldown(nightFactor);
    return false;
  }

  function tryMobBuildCastle(mob, dt, nightFactor, canChase, distXZ, currentAggroRadius) {
    if (mobConfig.buildersEnabled === false || !mob.builder) return false;
    if (mob.stunTimer > 0 || !canChase) return false;

    const nightThreshold = clamp(mobConfig.buildNightThreshold, 0, 1);
    if (nightFactor < nightThreshold) return false;

    const buildMax = Math.max(1, Math.floor(mobConfig.buildMaxPerMob));
    if (mob.buildCount >= buildMax) return false;

    const tooClose = distXZ <= mobConfig.attackRadius * 1.45;
    const tooFar = distXZ >= Math.max(mobConfig.attackRadius * 2.2, currentAggroRadius * 0.94);
    if (tooClose || tooFar) return false;

    mob.buildCooldown = Math.max(0, mob.buildCooldown - dt);
    if (mob.buildCooldown > 0) return false;

    if (!Number.isFinite(mob.buildAnchorX) || !Number.isFinite(mob.buildAnchorZ) || mob.buildFailStreak > MOB_CASTLE_PATTERN.length) {
      if (!refreshMobBuildAnchor(mob)) {
        mob.buildCooldown = mobBuildCooldown(nightFactor);
        return false;
      }
    }

    if (!Number.isFinite(mob.buildBaseY)) {
      const surface = findWalkableSurfaceY(mob.buildAnchorX, mob.buildAnchorZ);
      if (surface === null) {
        mob.buildFailStreak += 1;
        mob.buildCooldown = mobBuildCooldown(nightFactor);
        return false;
      }
      mob.buildBaseY = surface + 1;
    }

    const anchorSupport = world.getBlock(mob.buildAnchorX, mob.buildBaseY - 1, mob.buildAnchorZ);
    if (!BLOCK_DEF[anchorSupport].solid) {
      mob.buildFailStreak += 1;
      refreshMobBuildAnchor(mob);
      mob.buildCooldown = mobBuildCooldown(nightFactor);
      return false;
    }

    const pattern = MOB_CASTLE_PATTERN;
    const start = Number.isFinite(mob.buildCursor) ? mob.buildCursor % pattern.length : 0;

    for (let scan = 0; scan < pattern.length; scan += 1) {
      const patternIndex = (start + scan) % pattern.length;
      const [ox, oy, oz] = pattern[patternIndex];
      const bx = mob.buildAnchorX + ox;
      const by = mob.buildBaseY + oy;
      const bz = mob.buildAnchorZ + oz;

      if (!canMobPlaceBlock(bx, by, bz, mob.id)) continue;
      if (!world.setBlock(bx, by, bz, BLOCK.STONE, true)) continue;

      mob.buildCursor = (patternIndex + 1) % pattern.length;
      mob.buildCount += 1;
      mob.buildFailStreak = 0;
      mob.buildCooldown = mobBuildCooldown(nightFactor);
      return true;
    }

    mob.buildFailStreak += 1;
    if (mob.buildFailStreak >= pattern.length * 0.7) {
      refreshMobBuildAnchor(mob);
    }
    mob.buildCooldown = mobBuildCooldown(nightFactor);
    return false;
  }

  function tryMobUseAssaultRamp(mob, nightFactor, canChase) {
    if (!canChase) return false;
    if (!shouldUseAssaultBuildMode(nightFactor)) return false;

    const [dirX, dirZ] = cardinalTowardPlayer(mob.x, mob.z);
    const py = Math.floor(player.y);
    const wallX = Math.floor(player.x) - dirX;
    const wallZ = Math.floor(player.z) - dirZ;
    const approachX = wallX - dirX;
    const approachZ = wallZ - dirZ;

    if (!world.inBounds(approachX, py, approachZ) || !world.inBounds(wallX, py + 2, wallZ)) return false;

    const approachBlock = world.getBlock(approachX, py, approachZ);
    const wallMid = world.getBlock(wallX, py + 1, wallZ);
    const wallTop = world.getBlock(wallX, py + 2, wallZ);
    const wallHead = world.getBlock(wallX, py + 3, wallZ);

    if (!BLOCK_DEF[approachBlock].solid) return false;
    if (!BLOCK_DEF[wallMid].solid) return false;
    if (wallTop !== BLOCK.AIR || wallHead !== BLOCK.AIR) return false;

    const approachDist = Math.hypot(mob.x - (approachX + 0.5), mob.z - (approachZ + 0.5));
    if (approachDist > 1.35) return false;

    const nx = wallX + 0.5;
    const ny = py + 2;
    const nz = wallZ + 0.5;
    if (mobCollidesAt(nx, ny, nz)) return false;

    mob.x = nx;
    mob.y = ny;
    mob.z = nz;
    return true;
  }

  function updateMobs(dt) {
    const siegeEnabled = mobConfig.enableSiegeCycle !== false;
    const nightFactor = siegeEnabled ? computeNightFactor() : 0;
    siegeNightFactor = nightFactor;

    const spawnIntervalMultiplier = siegeEnabled
      ? lerp(mobConfig.daySpawnIntervalMultiplier, mobConfig.nightSpawnIntervalMultiplier, nightFactor)
      : 1;
    const spawnInterval = Math.max(0.05, mobConfig.spawnInterval * spawnIntervalMultiplier);
    mobSpawnTimer -= dt;
    if (mobSpawnTimer <= 0) {
      spawnMobNearPlayer();
      mobSpawnTimer += spawnInterval;
    }

    const aggroRadiusMultiplier = siegeEnabled
      ? lerp(mobConfig.dayAggroMultiplier, mobConfig.nightAggroMultiplier, nightFactor)
      : 1;
    const speedMultiplier = siegeEnabled ? lerp(mobConfig.daySpeedMultiplier, mobConfig.nightSpeedMultiplier, nightFactor) : 1;
    const attackCooldownMultiplier = siegeEnabled
      ? lerp(mobConfig.dayAttackCooldownMultiplier, mobConfig.nightAttackCooldownMultiplier, nightFactor)
      : 1;
    const damageMultiplier = siegeEnabled ? lerp(mobConfig.dayDamageMultiplier, mobConfig.nightDamageMultiplier, nightFactor) : 1;

    const aggroRadius = Math.max(1.2, mobConfig.aggroRadius * aggroRadiusMultiplier);
    const dayPassiveRadius = Math.max(0.5, mobConfig.dayPassiveRadius);
    const provokedDuration = Math.max(0, mobConfig.provokedDuration);
    const damage = Math.max(1, Math.floor(mobConfig.attackDamage * damageMultiplier));
    const attackCooldown = Math.max(0.2, mobConfig.attackCooldown * attackCooldownMultiplier);
    const attackWindup = Math.max(0.05, mobConfig.attackWindup);
    const playerHurtCooldown = Math.max(0.1, mobConfig.playerHurtCooldown);

    for (let i = mobs.length - 1; i >= 0; i -= 1) {
      const mob = mobs[i];
      mob.attackCooldown = Math.max(0, mob.attackCooldown - dt);
      mob.stunTimer = Math.max(0, mob.stunTimer - dt);
      mob.alertTimer = Math.max(0, mob.alertTimer - dt);

      const speedMul = updateMobEnvironment(mob, dt);
      if (mob.health <= 0) {
        mobs.splice(i, 1);
        continue;
      }

      let dx = player.x - mob.x;
      let dz = player.z - mob.z;
      const distXZ = Math.hypot(dx, dz);

      const passiveDay = siegeEnabled && nightFactor < 0.35;
      const inPassiveRange = distXZ <= dayPassiveRadius || mob.alertTimer > 0;
      const canChase = distXZ <= aggroRadius && (!passiveDay || inPassiveRange);

      if (mob.stunTimer <= 0 && distXZ > mobConfig.attackRadius * 0.86 && canChase) {
        const moveDist = Math.min(mobConfig.speed * speedMul * speedMultiplier * dt, distXZ);
        if (moveDist > 0.001 && distXZ > 0.001) {
          moveMobBy(mob, (dx / distXZ) * moveDist, (dz / distXZ) * moveDist);
        }
      }

      dx = player.x - mob.x;
      dz = player.z - mob.z;
      const updatedDistXZ = Math.hypot(dx, dz);
      if (shouldUseAssaultBuildMode(nightFactor)) {
        tryMobBuildAssaultRamp(mob, dt, nightFactor, canChase, updatedDistXZ, aggroRadius);
      } else {
        tryMobBuildCastle(mob, dt, nightFactor, canChase, updatedDistXZ, aggroRadius);
      }

      tryMobUseAssaultRamp(mob, nightFactor, canChase);

      const dy = player.y + PLAYER.eyeHeight * 0.7 - (mob.y + mobConfig.height * 0.72);
      const dist3 = Math.hypot(dx, dy, dz);
      const canMelee = dist3 <= mobConfig.attackRadius && Math.abs(dy) <= 1.6;
      const hasSight = canMelee ? hasMobLineOfSightToPlayer(mob) : false;
      const canAttack = canMelee && hasSight && canChase;

      if (canAttack && mob.attackCooldown <= 0) {
        mob.attackCharge += dt;
        if (mob.attackCharge >= attackWindup) {
          if (player.hurtCooldown <= 0) {
            applyDamage(damage, "Вас убил моб");
            player.hurtCooldown = playerHurtCooldown;
          }
          mob.attackCharge = 0;
          mob.attackCooldown = attackCooldown * (0.9 + random() * 0.25);
        }
      } else {
        mob.attackCharge = Math.max(0, mob.attackCharge - dt * 1.8);
      }

      if (canChase && distXZ <= Math.max(dayPassiveRadius, mobConfig.attackRadius + 0.5)) {
        mob.alertTimer = Math.max(mob.alertTimer, provokedDuration * 0.3);
      }

      if (mob.health <= 0) {
        mobs.splice(i, 1);
      }
    }
  }

  function collidesAt(px, py, pz) {
    const minX = Math.floor(px - PLAYER.radius);
    const maxX = Math.floor(px + PLAYER.radius);
    const minY = Math.floor(py);
    const maxY = Math.floor(py + PLAYER.height - 0.001);
    const minZ = Math.floor(pz - PLAYER.radius);
    const maxZ = Math.floor(pz + PLAYER.radius);

    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const block = world.getBlock(x, y, z);
          if (BLOCK_DEF[block].solid) return true;
        }
      }
    }

    return false;
  }

  function intersectsPlayerBox(x, y, z) {
    const bMinX = x;
    const bMaxX = x + 1;
    const bMinY = y;
    const bMaxY = y + 1;
    const bMinZ = z;
    const bMaxZ = z + 1;

    const pMinX = player.x - PLAYER.radius;
    const pMaxX = player.x + PLAYER.radius;
    const pMinY = player.y;
    const pMaxY = player.y + PLAYER.height;
    const pMinZ = player.z - PLAYER.radius;
    const pMaxZ = player.z + PLAYER.radius;

    return pMinX < bMaxX && pMaxX > bMinX && pMinY < bMaxY && pMaxY > bMinY && pMinZ < bMaxZ && pMaxZ > bMinZ;
  }

  function moveWithCollision(delta, axis) {
    if (delta === 0) return;

    const steps = Math.ceil(Math.abs(delta) / 0.045);
    const step = delta / steps;

    for (let i = 0; i < steps; i += 1) {
      if (axis === "x") player.x += step;
      if (axis === "y") player.y += step;
      if (axis === "z") player.z += step;

      if (collidesAt(player.x, player.y, player.z)) {
        if (axis === "x") {
          player.x -= step;
          player.vx = 0;
        }
        if (axis === "y") {
          player.y -= step;
          if (step < 0) player.grounded = true;
          player.vy = 0;
        }
        if (axis === "z") {
          player.z -= step;
          player.vz = 0;
        }
        break;
      }
    }
  }

  function updatePlayer(dt) {
    const wasGrounded = player.grounded;
    const inWater = isPlayerInWater();

    const yawSin = Math.sin(player.yaw);
    const yawCos = Math.cos(player.yaw);

    let wishX = 0;
    let wishZ = 0;

    if (input.forward) {
      wishX += yawSin;
      wishZ += yawCos;
    }
    if (input.backward) {
      wishX -= yawSin;
      wishZ -= yawCos;
    }
    if (input.left) {
      wishX += yawCos;
      wishZ -= yawSin;
    }
    if (input.right) {
      wishX -= yawCos;
      wishZ += yawSin;
    }

    const wishMag = Math.hypot(wishX, wishZ);
    if (wishMag > 0.0001) {
      wishX /= wishMag;
      wishZ /= wishMag;
    }

    const movingInput = wishMag > 0.0001;
    if (!inWater && input.sprint && movingInput) {
      player.stamina = Math.max(0, player.stamina - dt * 1.55);
    } else {
      player.stamina = Math.min(player.maxStamina, player.stamina + dt * 0.9);
    }

    const canSprint = !inWater && input.sprint && movingInput && player.stamina > 0.5;
    const swimFast = inWater && input.sprint && movingInput;
    const targetSpeed = inWater ? (swimFast ? PLAYER.waterSprintSpeed : PLAYER.waterSpeed) : canSprint ? PLAYER.sprintSpeed : PLAYER.speed;
    const targetVx = wishX * targetSpeed;
    const targetVz = wishZ * targetSpeed;

    const accel = inWater ? PLAYER.waterControl : player.grounded ? PLAYER.friction : PLAYER.airControl;
    const blend = clamp(accel * dt, 0, 1);

    player.vx = lerp(player.vx, targetVx, blend);
    player.vz = lerp(player.vz, targetVz, blend);

    if (inWater) {
      const verticalBlend = clamp(PLAYER.waterVerticalControl * dt, 0, 1);
      let targetVy = -PLAYER.waterSinkVelocity;
      if (input.jump) {
        targetVy = PLAYER.swimUpVelocity;
      } else if (input.dive) {
        targetVy = -PLAYER.swimDownVelocity;
      }
      player.vy = lerp(player.vy, targetVy, verticalBlend);
      player.vy += PLAYER.gravity * PLAYER.waterGravityScale * dt;
      player.vy = clamp(player.vy, -PLAYER.waterMaxFallSpeed, PLAYER.waterMaxRiseSpeed);
      player.fallSpeed = 0;
    } else {
      if (player.grounded && input.jump) {
        player.vy = PLAYER.jumpVel;
        player.grounded = false;
        player.fallSpeed = 0;
      }

      player.vy += PLAYER.gravity * dt;
      player.vy = Math.max(player.vy, -50);
    }

    if (!player.grounded && player.vy < player.fallSpeed) {
      player.fallSpeed = player.vy;
    }

    moveWithCollision(player.vx * dt, "x");
    moveWithCollision(player.vz * dt, "z");

    player.grounded = false;
    moveWithCollision(player.vy * dt, "y");
    const inWaterAfter = isPlayerInWater();

    if (!wasGrounded && player.grounded && !inWaterAfter) {
      const impactSpeed = Math.max(0, -player.fallSpeed);
      const damage = Math.floor((impactSpeed - PLAYER.fallDamageThreshold) * PLAYER.fallDamageScale);
      if (damage > 0) {
        applyDamage(damage, "Сильное падение");
      }
      player.fallSpeed = 0;
    }
    if (player.grounded || inWaterAfter) {
      player.fallSpeed = 0;
    }

    player.x = clamp(player.x, PLAYER.radius + 1, WORLD.sizeX - PLAYER.radius - 1);
    player.z = clamp(player.z, PLAYER.radius + 1, WORLD.sizeZ - PLAYER.radius - 1);
    player.y = clamp(player.y, 1, WORLD.sizeY - PLAYER.height - 0.001);
  }

  function computeTarget() {
    const [fx, fy, fz] = forwardFromYawPitch(player.yaw, player.pitch);

    raycastVoxel(
      world,
      player.x,
      player.y + PLAYER.eyeHeight,
      player.z,
      fx,
      fy,
      fz,
      8,
      target,
      true,
    );

    return target;
  }

  function resetInteractionTarget() {
    interactionTarget.type = "none";
    interactionTarget.id = 0;
    interactionTarget.kind = "";
    interactionTarget.distance = 0;
    interactionTarget.following = false;
    interactionTarget.tethered = false;
  }

  function findPassiveTarget(maxDistance = 4.6) {
    if (passives.length === 0) return null;

    const [fx, fy, fz] = forwardFromYawPitch(player.yaw, player.pitch);
    const eyeX = player.x;
    const eyeY = player.y + PLAYER.eyeHeight;
    const eyeZ = player.z;
    let bestEntity = null;
    let bestDistance = Infinity;

    for (const entity of passives) {
      const dims = passiveDimensions(entity.kind);
      const centerX = entity.x;
      const centerY = entity.y + dims.height * 0.55;
      const centerZ = entity.z;
      const dx = centerX - eyeX;
      const dy = centerY - eyeY;
      const dz = centerZ - eyeZ;
      const t = dx * fx + dy * fy + dz * fz;
      if (t < 0.2 || t > maxDistance) continue;

      raycastVoxel(world, eyeX, eyeY, eyeZ, fx, fy, fz, t, passiveTargetRay, true);
      if (passiveTargetRay.hit) continue;

      const px = eyeX + fx * t;
      const py = eyeY + fy * t;
      const pz = eyeZ + fz * t;
      const hitRadius = Math.max(0.36, dims.radius + 0.24);
      const miss = Math.hypot(centerX - px, centerY - py, centerZ - pz);
      if (miss > hitRadius) continue;

      if (t < bestDistance) {
        bestDistance = t;
        bestEntity = entity;
      }
    }

    if (!bestEntity) return null;
    return { entity: bestEntity, distance: bestDistance };
  }

  function findHostileTarget(maxDistance = MELEE_ATTACK_RANGE) {
    if (mobs.length === 0) return null;

    const [fx, fy, fz] = forwardFromYawPitch(player.yaw, player.pitch);
    const eyeX = player.x;
    const eyeY = player.y + PLAYER.eyeHeight;
    const eyeZ = player.z;
    const centerYOffset = 0.9;
    const hitRadius = Math.max(0.78, mobConfig.radius + 0.42);

    let bestIndex = -1;
    let bestDistance = Infinity;

    for (let i = 0; i < mobs.length; i += 1) {
      const mob = mobs[i];
      const centerX = mob.x;
      const centerY = mob.y + centerYOffset;
      const centerZ = mob.z;
      const dx = centerX - eyeX;
      const dy = centerY - eyeY;
      const dz = centerZ - eyeZ;
      const t = dx * fx + dy * fy + dz * fz;
      if (t < 0.22 || t > maxDistance) continue;

      raycastVoxel(world, eyeX, eyeY, eyeZ, fx, fy, fz, t, hostileTargetRay, true);
      if (hostileTargetRay.hit) continue;

      const px = eyeX + fx * t;
      const py = eyeY + fy * t;
      const pz = eyeZ + fz * t;
      const miss = Math.hypot(centerX - px, centerY - py, centerZ - pz);
      if (miss > hitRadius) continue;

      if (t < bestDistance) {
        bestDistance = t;
        bestIndex = i;
      }
    }

    if (bestIndex === -1) return null;
    return { index: bestIndex, mob: mobs[bestIndex], distance: bestDistance };
  }

  function computeInteractionTarget() {
    resetInteractionTarget();
    const passiveHit = findPassiveTarget(4.8);
    if (!passiveHit) return interactionTarget;

    interactionTarget.type = "passive";
    interactionTarget.id = passiveHit.entity.id;
    interactionTarget.kind = passiveHit.entity.kind;
    interactionTarget.distance = passiveHit.distance;
    interactionTarget.following = passiveHit.entity.followTimer > 0;
    interactionTarget.tethered = passiveHit.entity.tethered === true;
    return interactionTarget;
  }

  function getSelectedSlot() {
    return HOTBAR_SLOTS[selectedHotbar] ?? HOTBAR_SLOTS[0] ?? { kind: "block", id: BLOCK.COBBLE };
  }

  function resetBreakState() {
    breakState.active = false;
    breakState.progress = 0;
    breakState.hardness = 1;
  }

  function miningGroupForBlock(blockId) {
    if (blockId === BLOCK.STONE || blockId === BLOCK.COBBLE || blockId === BLOCK.BRICK || blockId === BLOCK.SANDSTONE) return "stone";
    if (blockId === BLOCK.WOOD || blockId === BLOCK.PLANK) return "wood";
    if (blockId === BLOCK.GLASS) return "glass";
    if (blockId === BLOCK.LEAVES || blockId === BLOCK.TORCH) return "fragile";
    return "soft";
  }

  function blockHardness(blockId) {
    const group = miningGroupForBlock(blockId);
    if (group === "stone") return 1.85;
    if (group === "wood") return 1.15;
    if (group === "glass") return 0.48;
    if (group === "fragile") return 0.2;
    return 0.56;
  }

  function selectedAttackDamage() {
    const slot = getSelectedSlot();
    if (slot.kind !== "item" || !inventory.has(slot.id, 1)) return 3;
    const def = ITEM_DEF[slot.id];
    if (!def) return 3;
    return Math.max(1, Math.floor(def.attackDamage ?? 3));
  }

  function selectedMiningSpeed(blockId) {
    const slot = getSelectedSlot();
    const group = miningGroupForBlock(blockId);
    let speed = 0.55;

    if (slot.kind === "item" && inventory.has(slot.id, 1)) {
      const def = ITEM_DEF[slot.id];
      if (def) {
        ensureToolDurability(slot.id);
        speed = Math.max(0.2, Number(def.miningBase) || speed);
        if (def.toolType === "pickaxe") {
          if (group === "stone") {
            speed += (def.miningTier ?? 0) >= 2 ? 1.85 : 1.1;
          } else if (group === "glass") {
            speed += 0.45;
          } else if (group === "wood") {
            speed += 0.25;
          }
        } else if (def.toolType === "sword") {
          if (group === "fragile") speed += 0.25;
          if (group === "stone") speed *= 0.6;
        }
      }
    } else if (group === "stone") {
      speed *= 0.45;
    }

    return speed;
  }

  function updateBreakingProgress(dt) {
    if (!input.breaking || !target.hit || target.block === BLOCK.AIR) {
      resetBreakState();
      return false;
    }
    if (breakCooldown > 0) return false;

    if (
      !breakState.active ||
      breakState.x !== target.x ||
      breakState.y !== target.y ||
      breakState.z !== target.z ||
      world.getBlock(target.x, target.y, target.z) !== target.block
    ) {
      breakState.active = true;
      breakState.x = target.x;
      breakState.y = target.y;
      breakState.z = target.z;
      breakState.progress = 0;
      breakState.hardness = blockHardness(target.block);
    }

    const miningSpeed = selectedMiningSpeed(target.block);
    breakState.progress += Math.max(0.01, miningSpeed) * dt;

    if (breakState.progress >= breakState.hardness) {
      const didBreak = tryBreak();
      if (didBreak) {
        const slot = getSelectedSlot();
        if (slot.kind === "item") {
          consumeToolDurability(slot.id, 1);
        }
        breakCooldown = BREAK_ACTION_COOLDOWN;
        return true;
      }
      resetBreakState();
    }
    return false;
  }

  function tryBreak() {
    if (!target.hit || target.block === BLOCK.AIR) return false;

    const broken = target.block;
    if (!world.setBlock(target.x, target.y, target.z, BLOCK.AIR, true)) return false;

    const drop = BLOCK_DEF[broken].drop;
    if (drop !== null && drop !== undefined) {
      inventory.add(drop, 1);
    }
    resetBreakState();
    return true;
  }

  function tryAttackMob(aimTarget = null) {
    const hit = aimTarget ?? findHostileTarget(MELEE_ATTACK_RANGE);
    if (!hit) return false;

    const bestIndex = hit.index;
    const mob = mobs[bestIndex];
    if (!mob) return false;

    mob.health = Math.max(0, mob.health - selectedAttackDamage());
    const slot = getSelectedSlot();
    if (slot.kind === "item") {
      consumeToolDurability(slot.id, 1);
    }
    mob.attackCharge = 0;
    mob.attackCooldown = Math.max(mob.attackCooldown, 0.3);
    mob.stunTimer = Math.max(mob.stunTimer, mobConfig.hitStun);
    mob.alertTimer = Math.max(mob.alertTimer, Math.max(1, mobConfig.provokedDuration));

    const awayX = mob.x - player.x;
    const awayZ = mob.z - player.z;
    const awayLen = Math.hypot(awayX, awayZ);
    if (awayLen > 0.0001) {
      const knock = Math.max(0, mobConfig.hitKnockback);
      moveMobBy(mob, (awayX / awayLen) * knock, (awayZ / awayLen) * knock);
    }

    if (mob.health <= 0) {
      mobs.splice(bestIndex, 1);
      grantXp(5);
      const drops = grantMobLoot(mob);
      craftMessage = drops.length > 0 ? `Моб побежден, дроп: ${drops.join(", ")}` : "Моб побежден";
    }
    return true;
  }

  function tryFeedPassive() {
    const slot = getSelectedSlot();
    if (slot.kind !== "item" || slot.id !== ITEM.CARROT) return false;
    if (!inventory.has(ITEM.CARROT, 1)) return false;

    const passiveHit = findPassiveTarget(4.8);
    if (!passiveHit) return false;

    const entity = passiveHit.entity;
    if (!inventory.remove(ITEM.CARROT, 1)) return false;

    entity.followTimer = 26 + random() * 18;
    entity.calmTimer = 6 + random() * 4;
    entity.panicTimer = 0;
    entity.wanderTimer = 0.25;

    const toPlayerX = player.x - entity.x;
    const toPlayerZ = player.z - entity.z;
    const dist = Math.hypot(toPlayerX, toPlayerZ);
    if (dist > 0.001) {
      entity.dirX = toPlayerX / dist;
      entity.dirZ = toPlayerZ / dist;
    }

    craftMessage = `${passiveName(entity.kind)} теперь следует за вами`;
    return true;
  }

  function tryToggleLeashPassive() {
    const slot = getSelectedSlot();
    if (slot.kind !== "item" || slot.id !== ITEM.LEAD) return false;
    if (!inventory.has(ITEM.LEAD, 1)) return false;
    if (leadToggleCooldown > 0) return false;

    const passiveHit = findPassiveTarget(4.8);
    if (!passiveHit) return false;
    const entity = passiveHit.entity;

    if (entity.tethered) {
      entity.tethered = false;
      entity.followTimer = Math.max(entity.followTimer, 2.2);
      leadToggleCooldown = 0.45;
      craftMessage = `${passiveName(entity.kind)} отвязан`;
      return true;
    }

    entity.tethered = true;
    entity.tetherX = Math.floor(player.x);
    entity.tetherY = Math.max(1, Math.floor(player.y));
    entity.tetherZ = Math.floor(player.z);
    entity.tetherRadius = Math.max(2, passiveConfig.tetherRadius);
    entity.calmTimer = Math.max(entity.calmTimer, 6);
    entity.panicTimer = 0;
    leadToggleCooldown = 0.45;
    hardClampPassiveToTether(entity);
    craftMessage = `${passiveName(entity.kind)} привязан у базы`;
    return true;
  }

  function tryPlace() {
    const slot = getSelectedSlot();
    if (slot.kind === "item") {
      if (slot.id === ITEM.CARROT) {
        tryFeedPassive();
      } else if (slot.id === ITEM.LEAD) {
        tryToggleLeashPassive();
      }
      return;
    }

    if (!target.hit) return;
    if (slot.kind !== "block") return;

    const blockId = slot.id;
    if (!inventory.has(blockId, 1)) return;

    const px = target.x + target.nx;
    const py = target.y + target.ny;
    const pz = target.z + target.nz;

    if (!world.inBounds(px, py, pz)) return;

    const current = world.getBlock(px, py, pz);
    if (current !== BLOCK.AIR && current !== BLOCK.WATER) return;
    if (intersectsPlayerBox(px, py, pz)) return;

    if (!world.setBlock(px, py, pz, blockId, true)) return;
    inventory.remove(blockId, 1);
  }

  function setInput(nextInput) {
    input.forward = !!nextInput.forward;
    input.backward = !!nextInput.backward;
    input.left = !!nextInput.left;
    input.right = !!nextInput.right;
    input.jump = !!nextInput.jump;
    input.sprint = !!nextInput.sprint;
    input.dive = !!nextInput.dive;
    input.breaking = !!nextInput.breaking;
    input.placing = !!nextInput.placing;
  }

  function setView(yaw, pitch) {
    if (Number.isFinite(yaw)) player.yaw = yaw;
    if (Number.isFinite(pitch)) player.pitch = clamp(pitch, -1.54, 1.54);
  }

  function setSelectedHotbar(index) {
    selectedHotbar = clamp(index, 0, HOTBAR_SLOTS.length - 1);
  }

  function craft(recipeId) {
    const result = craftRecipe(inventory, recipeId);
    if (result.ok) {
      for (const itemId of Object.keys(result.recipe.out ?? {})) {
        const asNumber = Number(itemId);
        if (!Number.isFinite(asNumber)) continue;
        if (ITEM_DEF[asNumber]) {
          ensureToolDurability(asNumber);
        }
      }
      craftMessage = `Скрафчено: ${result.recipe.name}`;
    } else if (result.reason === "not_enough_items") {
      craftMessage = "Недостаточно ресурсов для крафта";
    } else {
      craftMessage = "Рецепт не найден";
    }
    return result;
  }

  function tick(dt) {
    dayTime += dt * 0.01;
    if (dayTime > 1) dayTime -= 1;

    breakCooldown -= dt;
    placeCooldown -= dt;
    leadToggleCooldown = Math.max(0, leadToggleCooldown - dt);

    updatePlayer(dt);
    updateVitals(dt);
    updatePassiveMobs(dt);
    updateMobs(dt);
    computeTarget();
    computeInteractionTarget();

    if (input.breaking) {
      const hostileHit = findHostileTarget(MELEE_ATTACK_RANGE);
      const blockReachable = target.hit && target.block !== BLOCK.AIR;
      const blockDistance = blockReachable && Number.isFinite(target.distance) ? target.distance : Infinity;
      const hostilePreferred = hostileHit && hostileHit.distance <= blockDistance + 0.08;

      if (hostilePreferred) {
        resetBreakState();
        if (breakCooldown <= 0 && tryAttackMob(hostileHit)) {
          breakCooldown = ATTACK_ACTION_COOLDOWN;
        }
      } else if (blockReachable) {
        updateBreakingProgress(dt);
      } else {
        resetBreakState();
        if (breakCooldown <= 0 && tryAttackMob(hostileHit)) {
          breakCooldown = ATTACK_ACTION_COOLDOWN;
        }
      }
    } else {
      resetBreakState();
    }

    if (input.placing && placeCooldown <= 0) {
      tryPlace();
      placeCooldown = PLACE_ACTION_COOLDOWN;
    }

    world.rebuildDirtyChunkMeshes(8);
  }

  function getSnapshot() {
    return {
      dayTime,
      player: {
        x: player.x,
        y: player.y,
        z: player.z,
        biome: world.getBiomeAt(Math.floor(player.x), Math.floor(player.z)),
        yaw: player.yaw,
        pitch: player.pitch,
        health: player.health,
        maxHealth: PLAYER.maxHealth,
        air: player.air,
        maxAir: PLAYER.maxAirSeconds,
        stamina: player.stamina,
        maxStamina: player.maxStamina,
        xp: player.xp,
        xpLevel: player.xpLevel,
        xpToNext: player.xpLevel * 10,
        toolDurability: { ...toolDurability },
        actionCooldown: Math.max(0, breakCooldown),
        actionCooldownMax: BREAK_ACTION_COOLDOWN,
        placeCooldown: Math.max(0, placeCooldown),
        placeCooldownMax: PLACE_ACTION_COOLDOWN,
      },
      target: {
        hit: target.hit,
        x: target.x,
        y: target.y,
        z: target.z,
        block: target.block,
        distance: target.distance,
        breakProgress: breakState.active ? breakState.progress : 0,
        breakHardness: breakState.active ? breakState.hardness : 0,
      },
      interactionTarget: {
        type: interactionTarget.type,
        id: interactionTarget.id,
        kind: interactionTarget.kind,
        distance: interactionTarget.distance,
        following: interactionTarget.following,
        tethered: interactionTarget.tethered,
      },
      selectedHotbar,
      hotbar: HOTBAR_SLOTS.map((slot) => ({ kind: slot.kind, id: slot.id })),
      inventory: inventory.toObject(),
      recipes: getRecipeList(),
      craftMessage,
      siege: {
        nightFactor: siegeNightFactor,
        phase: siegeNightFactor >= 0.5 ? "night" : "day",
      },
      mobs: mobs.map((mob) => ({
        id: mob.id,
        kind: mob.kind ?? "hostile",
        x: mob.x,
        y: mob.y,
        z: mob.z,
        health: mob.health,
        maxHealth: mobConfig.maxHealth,
        builder: !!mob.builder,
      })),
      passives: passives.map((entity) => ({
        id: entity.id,
        kind: entity.kind,
        x: entity.x,
        y: entity.y,
        z: entity.z,
        following: entity.followTimer > 0,
        followTimer: Math.max(0, entity.followTimer),
        tethered: entity.tethered === true,
        tetherX: entity.tetherX,
        tetherY: entity.tetherY,
        tetherZ: entity.tetherZ,
        tetherRadius: entity.tetherRadius,
      })),
      meshQueue: world.getDirtyChunkCount(),
    };
  }

  function getWorldMeta() {
    return world.getWorldMeta();
  }

  function drainMeshUpdates(limit = Infinity) {
    return world.drainChangedMeshes(limit);
  }

  function exportPersistence() {
    return {
      patchObject: world.exportPatchObject(),
      playerState: {
        x: player.x,
        y: player.y,
        z: player.z,
        yaw: player.yaw,
        pitch: player.pitch,
        health: player.health,
        air: player.air,
        stamina: player.stamina,
        xp: player.xp,
        xpLevel: player.xpLevel,
        toolDurability: { ...toolDurability },
      },
      inventoryObject: inventory.toObject(),
    };
  }

  function flushPersistence() {
    const dump = exportPersistence();

    savePatchObject(dump.patchObject, storage);
    savePlayerState(dump.playerState, storage);
    saveInventoryObject(dump.inventoryObject, storage);
  }

  return {
    world,
    setInput,
    setView,
    setSelectedHotbar,
    craft,
    tick,
    getSnapshot,
    getWorldMeta,
    drainMeshUpdates,
    exportPersistence,
    flushPersistence,
    debugSpawnHostile,
    debugSpawnPassive,
  };
}
