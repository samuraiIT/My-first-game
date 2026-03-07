import { BLOCK, BLOCK_DEF, HOTBAR_BLOCKS, PLAYER, WORLD } from "../game/constants.js";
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

export function createLocalServer(optionsOrStorage = {}) {
  const options = normalizeOptions(optionsOrStorage);
  const storage = options.storage ?? globalThis.localStorage;
  const initialPatchObject = options.initialPatchObject ?? null;
  const initialPlayerState = options.initialPlayerState ?? null;
  const initialInventoryObject = options.initialInventoryObject ?? null;

  const world = createWorldState();
  world.generate();
  world.applyPatchObject(initialPatchObject ?? loadPatchObject(storage));
  world.rebuildAllChunkMeshes();

  const inventory = createInventory(initialInventoryObject ?? loadInventoryObject(storage));
  if (inventory.isEmpty()) {
    for (const blockId of HOTBAR_BLOCKS) {
      inventory.add(blockId, blockId === BLOCK.WATER ? 16 : 48);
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
  };

  const savedPlayer = initialPlayerState ?? loadPlayerState(storage);
  if (savedPlayer) {
    player.x = clamp(savedPlayer.x, 1, WORLD.sizeX - 1);
    player.y = clamp(savedPlayer.y, 1, WORLD.sizeY - 1);
    player.z = clamp(savedPlayer.z, 1, WORLD.sizeZ - 1);
    player.yaw = savedPlayer.yaw;
    player.pitch = clamp(savedPlayer.pitch, -1.54, 1.54);
  }

  const input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
    breaking: false,
    placing: false,
  };

  let selectedHotbar = 0;
  let breakCooldown = 0;
  let placeCooldown = 0;
  let dayTime = 0.28;
  let craftMessage = "";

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

    const targetSpeed = input.sprint ? PLAYER.sprintSpeed : PLAYER.speed;
    const targetVx = wishX * targetSpeed;
    const targetVz = wishZ * targetSpeed;

    const accel = player.grounded ? PLAYER.friction : PLAYER.airControl;
    const blend = clamp(accel * dt, 0, 1);

    player.vx = lerp(player.vx, targetVx, blend);
    player.vz = lerp(player.vz, targetVz, blend);

    if (player.grounded && input.jump) {
      player.vy = PLAYER.jumpVel;
      player.grounded = false;
    }

    player.vy += PLAYER.gravity * dt;
    player.vy = Math.max(player.vy, -50);

    moveWithCollision(player.vx * dt, "x");
    moveWithCollision(player.vz * dt, "z");

    player.grounded = false;
    moveWithCollision(player.vy * dt, "y");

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

  function tryBreak() {
    if (!target.hit || target.block === BLOCK.AIR) return;

    const broken = target.block;
    world.setBlock(target.x, target.y, target.z, BLOCK.AIR, true);

    const drop = BLOCK_DEF[broken].drop;
    if (drop !== null && drop !== undefined) {
      inventory.add(drop, 1);
    }
  }

  function tryPlace() {
    if (!target.hit) return;

    const blockId = HOTBAR_BLOCKS[selectedHotbar];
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
    input.breaking = !!nextInput.breaking;
    input.placing = !!nextInput.placing;
  }

  function setView(yaw, pitch) {
    if (Number.isFinite(yaw)) player.yaw = yaw;
    if (Number.isFinite(pitch)) player.pitch = clamp(pitch, -1.54, 1.54);
  }

  function setSelectedHotbar(index) {
    selectedHotbar = clamp(index, 0, HOTBAR_BLOCKS.length - 1);
  }

  function craft(recipeId) {
    const result = craftRecipe(inventory, recipeId);
    if (result.ok) {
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

    updatePlayer(dt);
    computeTarget();

    if (input.breaking && breakCooldown <= 0) {
      tryBreak();
      breakCooldown = 0.12;
    }

    if (input.placing && placeCooldown <= 0) {
      tryPlace();
      placeCooldown = 0.14;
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
        yaw: player.yaw,
        pitch: player.pitch,
      },
      target: {
        hit: target.hit,
        x: target.x,
        y: target.y,
        z: target.z,
        block: target.block,
      },
      selectedHotbar,
      hotbar: [...HOTBAR_BLOCKS],
      inventory: inventory.toObject(),
      recipes: getRecipeList(),
      craftMessage,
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
  };
}
