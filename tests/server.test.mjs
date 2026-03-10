import test from "node:test";
import assert from "node:assert/strict";

import { BLOCK, ITEM, ITEM_DEF, PLAYER, WORLD } from "../src/game/constants.js";
import { createLocalServer } from "../src/server/simulation.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

function createTestServer(options = {}) {
  const storage = options.storage ?? createMemoryStorage();
  const mobConfig = { maxCount: 0, ...(options.mobConfig ?? {}) };
  return createLocalServer({
    ...options,
    storage,
    mobConfig,
  });
}

test("server tick produces snapshots and updates meshes queue", () => {
  const server = createTestServer();

  server.setInput({ forward: true });
  server.tick(0.016);

  const snapshot = server.getSnapshot();
  assert.equal(Number.isFinite(snapshot.player.x), true);
  assert.equal(Number.isFinite(snapshot.dayTime), true);
  assert.equal(snapshot.meshQueue >= 0, true);
  assert.equal(typeof snapshot.player.biome, "string");
  assert.equal(Number.isFinite(snapshot.player.actionCooldown), true);
  assert.equal(Number.isFinite(snapshot.player.actionCooldownMax), true);
  assert.equal(Array.isArray(snapshot.hotbar), true);
  assert.equal(snapshot.hotbar[0]?.kind === "item" || snapshot.hotbar[0]?.kind === "block", true);
});

test("server crafting modifies authoritative inventory", () => {
  const server = createTestServer();

  const before = server.getSnapshot().inventory[BLOCK.PLANK] ?? 0;
  server.craft("planks_from_wood");
  const after = server.getSnapshot().inventory[BLOCK.PLANK] ?? 0;

  assert.equal(after >= before, true);
});

test("server snapshot includes passive mobs for world ambience", () => {
  const server = createTestServer({
    passiveMobConfig: { maxCount: 10, spawnPerVillage: 3 },
  });

  const snapshot = server.getSnapshot();
  assert.equal(Array.isArray(snapshot.passives), true);
  assert.equal(snapshot.passives.length > 0, true);
});

test("feeding passive mob with carrot enables follow behavior", () => {
  const centerX = 26;
  const centerY = 12;
  const centerZ = 26;
  const server = createTestServer({
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: -0.24,
    },
    passiveMobConfig: {
      maxCount: 24,
      spawnPerVillage: 0,
      speed: 1.2,
      fleeSpeed: 2,
    },
  });

  for (let z = centerZ - 7; z <= centerZ + 7; z += 1) {
    for (let x = centerX - 7; x <= centerX + 7; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  const spawned = server.debugSpawnPassive({
    kind: "sheep",
    x: centerX + 0.5,
    y: centerY + 1,
    z: centerZ + 3.1,
  });
  assert.equal(spawned, true);

  server.setSelectedHotbar(3); // carrot slot
  server.setView(0, -0.24);
  const carrotsBefore = server.getSnapshot().inventory[ITEM.CARROT] ?? 0;
  server.setInput({ placing: true });
  for (let i = 0; i < 4; i += 1) {
    server.tick(0.05);
  }
  server.setInput({ placing: false });
  server.tick(0.05);

  const after = server.getSnapshot();
  const carrotsAfter = after.inventory[ITEM.CARROT] ?? 0;
  const followingCount = after.passives.filter((entity) => entity.following).length;

  assert.equal(carrotsAfter < carrotsBefore, true);
  assert.equal(followingCount >= 1, true);
  assert.equal(after.interactionTarget.type === "passive" || followingCount > 0, true);
});

test("lead can tether passive mob and keep it near anchor", () => {
  const centerX = 30;
  const centerY = 12;
  const centerZ = 30;
  const server = createTestServer({
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: -0.4,
    },
    passiveMobConfig: {
      maxCount: 24,
      spawnPerVillage: 0,
      speed: 1.2,
      fleeSpeed: 2.2,
      tetherRadius: 3.5,
      tetherPullSpeed: 3.2,
    },
  });

  for (let z = centerZ - 8; z <= centerZ + 8; z += 1) {
    for (let x = centerX - 8; x <= centerX + 8; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  const spawned = server.debugSpawnPassive({
    kind: "pig",
    x: centerX + 0.5,
    y: centerY + 1,
    z: centerZ + 2.75,
  });
  assert.equal(spawned, true);

  server.setSelectedHotbar(4); // lead slot
  server.setView(0, -0.4);
  server.setInput({ placing: true });
  for (let i = 0; i < 4; i += 1) {
    server.tick(0.05);
  }
  server.setInput({ placing: false });
  server.tick(0.05);

  const afterTether = server.getSnapshot();
  const tethered = afterTether.passives.find((entity) => entity.tethered);
  assert.equal(Boolean(tethered), true);
  assert.equal(afterTether.interactionTarget.type === "passive" || tethered.tethered === true, true);

  let maxDistFromAnchor = 0;
  let observedTethered = false;
  for (let i = 0; i < 220; i += 1) {
    server.tick(0.05);
    const snapshot = server.getSnapshot();
    const entity = snapshot.passives.find((p) => p.id === tethered.id) ?? snapshot.passives[0];
    if (!entity || !entity.tethered) continue;
    observedTethered = true;

    const anchorX = entity.tetherX + 0.5;
    const anchorZ = entity.tetherZ + 0.5;
    const dist = Math.hypot(entity.x - anchorX, entity.z - anchorZ);
    if (dist > maxDistFromAnchor) {
      maxDistFromAnchor = dist;
    }
  }

  assert.equal(observedTethered, true);
  assert.equal(maxDistFromAnchor <= (tethered.tetherRadius ?? 4) + 0.85, true);
});

test("server persistence writes player/world/inventory", () => {
  const storage = createMemoryStorage();
  const server = createTestServer({ storage });

  server.flushPersistence();

  assert.equal(storage.getItem("voxelcraft_player_v2") !== null, true);
  assert.equal(storage.getItem("voxelcraft_patches_v2") !== null, true);
  assert.equal(storage.getItem("voxelcraft_inventory_v2") !== null, true);

  const playerDump = JSON.parse(storage.getItem("voxelcraft_player_v2"));
  assert.equal(Number.isFinite(playerDump.air), true);
});

test("server applies fall damage and respawns on lethal impact", () => {
  const storage = createMemoryStorage();
  const server = createTestServer({
    storage,
    initialPlayerState: {
      x: WORLD.sizeX / 2,
      y: WORLD.sizeY - PLAYER.height - 1,
      z: WORLD.sizeZ / 2,
      yaw: 0,
      pitch: 0,
      health: 4,
    },
  });

  let minHealth = PLAYER.maxHealth;
  for (let i = 0; i < 600; i += 1) {
    server.tick(0.016);
    minHealth = Math.min(minHealth, server.getSnapshot().player.health);
  }

  const after = server.getSnapshot().player.health;

  assert.equal(minHealth < PLAYER.maxHealth, true);
  assert.equal(after, PLAYER.maxHealth);
});

test("server applies drowning damage and regenerates after surfacing", () => {
  const storage = createMemoryStorage();
  const centerX = 8;
  const centerY = 10;
  const centerZ = 8;
  const server = createTestServer({
    storage,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
  });

  for (let z = centerZ - 1; z <= centerZ + 1; z += 1) {
    for (let x = centerX - 1; x <= centerX + 1; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      server.world.setBlock(x, centerY, z, BLOCK.WATER, false);
      server.world.setBlock(x, centerY + 1, z, BLOCK.WATER, false);
      server.world.setBlock(x, centerY + 2, z, BLOCK.WATER, false);
      server.world.setBlock(x, centerY + 3, z, BLOCK.AIR, false);
    }
  }

  let damagedHealth = PLAYER.maxHealth;
  for (let i = 0; i < 200; i += 1) {
    server.tick(0.1);
    const health = server.getSnapshot().player.health;
    damagedHealth = Math.min(damagedHealth, health);
    if (health < PLAYER.maxHealth) break;
  }

  assert.equal(damagedHealth < PLAYER.maxHealth, true);

  const underwaterSnapshot = server.getSnapshot();
  const hx = Math.floor(underwaterSnapshot.player.x);
  const hy = Math.floor(underwaterSnapshot.player.y + PLAYER.eyeHeight);
  const hz = Math.floor(underwaterSnapshot.player.z);
  server.world.setBlock(hx, hy, hz, BLOCK.AIR, false);
  server.world.setBlock(hx, hy + 1, hz, BLOCK.AIR, false);

  const beforeRegen = server.getSnapshot().player.health;
  for (let i = 0; i < 140; i += 1) {
    server.tick(0.1);
  }

  const afterRegenSnapshot = server.getSnapshot().player;
  assert.equal(afterRegenSnapshot.health > beforeRegen, true);
  assert.equal(afterRegenSnapshot.health <= PLAYER.maxHealth, true);
  assert.equal(afterRegenSnapshot.air > 0, true);
});

test("server allows controlled swimming in water (Space up, Shift down)", () => {
  const centerX = 12;
  const centerY = 10;
  const centerZ = 12;

  const createSwimScene = (initialPitch = 0) => {
    const server = createTestServer({
      initialPlayerState: {
        x: centerX + 0.5,
        y: centerY + 0.5,
        z: centerZ + 0.5,
        yaw: 0,
        pitch: initialPitch,
      },
    });
    for (let z = centerZ - 2; z <= centerZ + 2; z += 1) {
      for (let x = centerX - 2; x <= centerX + 2; x += 1) {
        server.world.setBlock(x, centerY - 4, z, BLOCK.STONE, false);
        server.world.setBlock(x, centerY - 3, z, BLOCK.WATER, false);
        server.world.setBlock(x, centerY - 2, z, BLOCK.WATER, false);
        server.world.setBlock(x, centerY - 1, z, BLOCK.WATER, false);
        server.world.setBlock(x, centerY, z, BLOCK.WATER, false);
        server.world.setBlock(x, centerY + 1, z, BLOCK.WATER, false);
        server.world.setBlock(x, centerY + 2, z, BLOCK.WATER, false);
        server.world.setBlock(x, centerY + 3, z, BLOCK.AIR, false);
      }
    }
    return server;
  };

  const upServer = createSwimScene();
  const downServer = createSwimScene();

  const yStartUp = upServer.getSnapshot().player.y;
  const yStartDown = downServer.getSnapshot().player.y;

  upServer.setInput({ jump: true });
  downServer.setInput({ dive: true, sprint: true });

  for (let i = 0; i < 30; i += 1) {
    upServer.tick(0.05);
    downServer.tick(0.05);
  }

  upServer.setInput({ jump: false });
  downServer.setInput({ dive: false, sprint: false });

  const yAfterUp = upServer.getSnapshot().player.y;
  const yAfterDown = downServer.getSnapshot().player.y;

  assert.equal(yAfterUp > yStartUp + 0.45, true);
  assert.equal(yAfterDown < yStartDown - 0.25, true);
  assert.equal(yAfterUp > yAfterDown + 0.5, true);
});

test("server spawns hostile mobs and applies contact damage", () => {
  const storage = createMemoryStorage();
  const centerX = 24;
  const centerY = 12;
  const centerZ = 24;
  const server = createTestServer({
    storage,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: {
      maxCount: 2,
      speed: 1.2,
      aggroRadius: 12,
      attackRadius: 1.8,
      attackDamage: 2,
      attackCooldown: 0.25,
      attackWindup: 0.1,
      playerHurtCooldown: 0.25,
      spawnRadiusMin: 1.2,
      spawnRadiusMax: 1.8,
      spawnInterval: 0.05,
      maxHealth: 8,
    },
  });

  for (let z = centerZ - 4; z <= centerZ + 4; z += 1) {
    for (let x = centerX - 4; x <= centerX + 4; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  let sawMob = false;
  let minHealth = PLAYER.maxHealth;
  for (let i = 0; i < 320; i += 1) {
    server.tick(0.05);
    const snapshot = server.getSnapshot();
    sawMob = sawMob || snapshot.mobs.length > 0;
    minHealth = Math.min(minHealth, snapshot.player.health);
    if (sawMob && minHealth < PLAYER.maxHealth) break;
  }

  assert.equal(sawMob, true);
  assert.equal(minHealth < PLAYER.maxHealth, true);
});

test("server siege mode: night is aggressive, day is passive", () => {
  const centerX = 20;
  const centerY = 12;
  const centerZ = 20;
  const baseConfig = {
    maxCount: 2,
    speed: 1.4,
    aggroRadius: 12,
    attackRadius: 1.8,
    attackDamage: 3,
    attackCooldown: 0.25,
    attackWindup: 0.08,
    playerHurtCooldown: 0.15,
    spawnRadiusMin: 2.2,
    spawnRadiusMax: 2.8,
    spawnInterval: 0.05,
    dayPassiveRadius: 0.8,
    dayAggroMultiplier: 0.25,
    daySpeedMultiplier: 0.6,
    dayDamageMultiplier: 0.6,
    nightAggroMultiplier: 1.3,
    nightSpeedMultiplier: 1.2,
    nightDamageMultiplier: 1.2,
    maxHealth: 8,
  };

  const dayServer = createTestServer({
    initialDayTime: 0.25,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: baseConfig,
  });
  const nightServer = createTestServer({
    initialDayTime: 0.75,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: baseConfig,
  });

  for (let z = centerZ - 5; z <= centerZ + 5; z += 1) {
    for (let x = centerX - 5; x <= centerX + 5; x += 1) {
      dayServer.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      nightServer.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        dayServer.world.setBlock(x, y, z, BLOCK.AIR, false);
        nightServer.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  let dayMinHealth = PLAYER.maxHealth;
  let nightMinHealth = PLAYER.maxHealth;
  for (let i = 0; i < 320; i += 1) {
    dayServer.tick(0.05);
    nightServer.tick(0.05);
    dayMinHealth = Math.min(dayMinHealth, dayServer.getSnapshot().player.health);
    nightMinHealth = Math.min(nightMinHealth, nightServer.getSnapshot().player.health);
  }

  assert.equal(dayMinHealth, PLAYER.maxHealth);
  assert.equal(nightMinHealth < PLAYER.maxHealth, true);
});

test("server builder mobs construct siege mini-castles at night", () => {
  const centerX = 34;
  const centerY = 12;
  const centerZ = 34;
  const server = createTestServer({
    initialDayTime: 0.75,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: {
      maxCount: 1,
      speed: 1,
      aggroRadius: 16,
      attackRadius: 1.7,
      attackDamage: 2,
      attackCooldown: 0.4,
      attackWindup: 0.08,
      playerHurtCooldown: 0.15,
      spawnRadiusMin: 3.5,
      spawnRadiusMax: 4.2,
      spawnInterval: 0.05,
      maxHealth: 10,
      buildersEnabled: true,
      builderChance: 1,
      buildCooldownMin: 0.05,
      buildCooldownMax: 0.09,
      buildMaxPerMob: 20,
      buildNightThreshold: 0.1,
    },
  });

  for (let z = centerZ - 10; z <= centerZ + 10; z += 1) {
    for (let x = centerX - 10; x <= centerX + 10; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  let sawBuilder = false;
  for (let i = 0; i < 360; i += 1) {
    server.tick(0.05);
    const snapshot = server.getSnapshot();
    sawBuilder = sawBuilder || snapshot.mobs.some((mob) => mob.builder);
  }

  let builtStone = 0;
  for (let z = centerZ - 9; z <= centerZ + 9; z += 1) {
    for (let x = centerX - 9; x <= centerX + 9; x += 1) {
      for (let y = centerY; y <= centerY + 6; y += 1) {
        if (server.world.getBlock(x, y, z) === BLOCK.STONE) builtStone += 1;
      }
    }
  }

  assert.equal(sawBuilder, true);
  assert.equal(builtStone >= 8, true);
});

test("server mobs are stopped by built walls and cannot hit through them", () => {
  const storage = createMemoryStorage();
  const centerX = 28;
  const centerY = 12;
  const centerZ = 28;
  const server = createTestServer({
    storage,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: {
      maxCount: 2,
      speed: 1.6,
      aggroRadius: 14,
      attackRadius: 1.8,
      attackDamage: 6,
      attackCooldown: 0.2,
      attackWindup: 0.05,
      playerHurtCooldown: 0.05,
      spawnRadiusMin: 2.4,
      spawnRadiusMax: 2.8,
      spawnInterval: 0.05,
      maxHealth: 8,
    },
  });

  for (let z = centerZ - 6; z <= centerZ + 6; z += 1) {
    for (let x = centerX - 6; x <= centerX + 6; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  // Two-block high perimeter wall around player cell.
  for (let z = centerZ - 1; z <= centerZ + 1; z += 1) {
    for (let x = centerX - 1; x <= centerX + 1; x += 1) {
      const perimeter = x === centerX - 1 || x === centerX + 1 || z === centerZ - 1 || z === centerZ + 1;
      if (!perimeter) continue;
      server.world.setBlock(x, centerY, z, BLOCK.STONE, false);
      server.world.setBlock(x, centerY + 1, z, BLOCK.STONE, false);
    }
  }

  let sawMob = false;
  let minHealth = PLAYER.maxHealth;
  for (let i = 0; i < 420; i += 1) {
    server.tick(0.05);
    const snapshot = server.getSnapshot();
    sawMob = sawMob || snapshot.mobs.length > 0;
    minHealth = Math.min(minHealth, snapshot.player.health);
  }

  assert.equal(sawMob, true);
  assert.equal(minHealth, PLAYER.maxHealth);
});

test("server builder assault ramps can breach fortified player walls at night", () => {
  const centerX = 40;
  const centerY = 12;
  const centerZ = 40;
  const server = createTestServer({
    initialDayTime: 0.75,
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: {
      maxCount: 2,
      speed: 1.5,
      aggroRadius: 16,
      attackRadius: 1.8,
      attackDamage: 4,
      attackCooldown: 0.22,
      attackWindup: 0.06,
      playerHurtCooldown: 0.1,
      spawnRadiusMin: 2.5,
      spawnRadiusMax: 3.1,
      spawnInterval: 0.05,
      maxHealth: 10,
      buildersEnabled: true,
      builderChance: 1,
      buildCooldownMin: 0.04,
      buildCooldownMax: 0.08,
      buildMaxPerMob: 26,
      buildNightThreshold: 0.1,
      assaultEnabled: true,
      assaultNightThreshold: 0.1,
      assaultRequireFortification: true,
    },
  });

  for (let z = centerZ - 9; z <= centerZ + 9; z += 1) {
    for (let x = centerX - 9; x <= centerX + 9; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  for (let z = centerZ - 1; z <= centerZ + 1; z += 1) {
    for (let x = centerX - 1; x <= centerX + 1; x += 1) {
      const perimeter = x === centerX - 1 || x === centerX + 1 || z === centerZ - 1 || z === centerZ + 1;
      if (!perimeter) continue;
      server.world.setBlock(x, centerY, z, BLOCK.STONE, false);
      server.world.setBlock(x, centerY + 1, z, BLOCK.STONE, false);
    }
  }

  let sawBuilder = false;
  let reachedInnerRing = false;
  let minHealth = PLAYER.maxHealth;
  let maxMobY = centerY;

  for (let i = 0; i < 560; i += 1) {
    server.tick(0.05);
    const snapshot = server.getSnapshot();
    sawBuilder = sawBuilder || snapshot.mobs.some((mob) => mob.builder);
    minHealth = Math.min(minHealth, snapshot.player.health);

    for (const mob of snapshot.mobs) {
      const distToPlayerXZ = Math.hypot(mob.x - (centerX + 0.5), mob.z - (centerZ + 0.5));
      if (distToPlayerXZ <= 1.35) {
        reachedInnerRing = true;
        break;
      }
      if (mob.y > maxMobY) maxMobY = mob.y;
    }
  }

  assert.equal(sawBuilder, true);
  assert.equal(maxMobY >= centerY + 2 || reachedInnerRing, true);
  assert.equal(reachedInnerRing || minHealth < PLAYER.maxHealth, true);
});

test("tool tiers affect block break speed (pickaxe faster than sword on stone)", () => {
  const centerX = 22;
  const centerY = 12;
  const centerZ = 22;
  const server = createTestServer({
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
  });

  for (let z = centerZ - 4; z <= centerZ + 6; z += 1) {
    for (let x = centerX - 4; x <= centerX + 4; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  // Target stone block at eye-level in front of player.
  server.world.setBlock(centerX, centerY + 1, centerZ + 2, BLOCK.STONE, false);
  server.setView(0, 0);

  // Slot 2 -> wooden sword (slow mining on stone)
  server.setSelectedHotbar(2);
  server.setInput({ breaking: true });
  for (let i = 0; i < 20; i += 1) {
    server.tick(0.05);
  }
  const withSword = server.getSnapshot();
  const stillStoneAfterSword = server.world.getBlock(centerX, centerY + 1, centerZ + 2);

  // Slot 1 -> stone pickaxe (fast mining on stone)
  server.setSelectedHotbar(1);
  for (let i = 0; i < 20; i += 1) {
    server.tick(0.05);
  }
  server.setInput({ breaking: false });

  const afterPickaxe = server.world.getBlock(centerX, centerY + 1, centerZ + 2);

  assert.equal(withSword.target.breakHardness > 0, true);
  assert.equal(stillStoneAfterSword, BLOCK.STONE);
  assert.equal(afterPickaxe, BLOCK.AIR);
});

test("tool durability decreases and hostile kills grant loot/xp", () => {
  const centerX = 18;
  const centerY = 12;
  const centerZ = 18;
  const server = createTestServer({
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: {
      maxCount: 1,
      speed: 0.9,
      aggroRadius: 9,
      attackRadius: 1.5,
      attackDamage: 1,
      attackCooldown: 0.45,
      attackWindup: 0.05,
      playerHurtCooldown: 0.2,
      spawnRadiusMin: 1.2,
      spawnRadiusMax: 1.8,
      spawnInterval: 0.05,
      maxHealth: 4,
      buildersEnabled: false,
    },
  });

  for (let z = centerZ - 6; z <= centerZ + 6; z += 1) {
    for (let x = centerX - 6; x <= centerX + 6; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  // Mine one easy block with wooden pickaxe to reduce durability.
  const mineX = centerX;
  const mineY = centerY + 1;
  const mineZ = centerZ + 2;
  server.world.setBlock(mineX, mineY, mineZ, BLOCK.GLASS, false);
  server.setSelectedHotbar(0); // wooden pickaxe
  server.setView(0, 0);
  server.setInput({ breaking: true });
  for (let i = 0; i < 24; i += 1) {
    server.tick(0.05);
  }
  server.setInput({ breaking: false });
  const afterMine = server.getSnapshot();

  // Kill one forced hostile with sword.
  server.setSelectedHotbar(2); // wooden sword
  server.debugSpawnHostile({
    x: centerX + 0.5,
    y: centerY + 1,
    z: centerZ + 1.45,
    health: 4,
  });
  server.setView(0, 0);
  for (let i = 0; i < 80; i += 1) {
    server.setInput({ breaking: true });
    server.tick(0.05);
    if ((server.getSnapshot().player.xp ?? 0) >= 5) break;
  }
  server.setInput({ breaking: false });
  const afterFight = server.getSnapshot();

  const woodenPickDur = afterMine.player.toolDurability?.[ITEM.WOODEN_PICKAXE] ?? ITEM_DEF[ITEM.WOODEN_PICKAXE].durabilityMax;
  const woodenSwordDur = afterFight.player.toolDurability?.[ITEM.WOODEN_SWORD] ?? ITEM_DEF[ITEM.WOODEN_SWORD].durabilityMax;
  const hostileLootIds = [BLOCK.DIRT, BLOCK.WOOD, BLOCK.TORCH, BLOCK.SAND, ITEM.CARROT];
  const gainedHostileLoot = hostileLootIds.some((itemId) => (afterFight.inventory[itemId] ?? 0) > (afterMine.inventory[itemId] ?? 0));

  assert.equal(server.world.getBlock(mineX, mineY, mineZ), BLOCK.AIR);
  assert.equal(woodenPickDur < ITEM_DEF[ITEM.WOODEN_PICKAXE].durabilityMax, true);
  assert.equal((afterFight.player.xp ?? 0) >= 5 || (afterFight.player.xpLevel ?? 1) > 1, true);
  assert.equal(gainedHostileLoot, true);
  assert.equal(woodenSwordDur < ITEM_DEF[ITEM.WOODEN_SWORD].durabilityMax, true);
});

test("melee attacks prioritize hostile in crosshair even with block behind target", () => {
  const centerX = 18;
  const centerY = 12;
  const centerZ = 18;
  const server = createTestServer({
    initialPlayerState: {
      x: centerX + 0.5,
      y: centerY,
      z: centerZ + 0.5,
      yaw: 0,
      pitch: 0,
    },
    mobConfig: {
      maxCount: 0,
      speed: 0.9,
      aggroRadius: 8,
      attackRadius: 1.5,
      attackDamage: 1,
      attackCooldown: 0.45,
      attackWindup: 0.05,
      playerHurtCooldown: 0.2,
      maxHealth: 10,
      buildersEnabled: false,
    },
  });

  for (let z = centerZ - 8; z <= centerZ + 8; z += 1) {
    for (let x = centerX - 8; x <= centerX + 8; x += 1) {
      server.world.setBlock(x, centerY - 1, z, BLOCK.STONE, false);
      for (let y = centerY; y < WORLD.sizeY; y += 1) {
        server.world.setBlock(x, y, z, BLOCK.AIR, false);
      }
    }
  }

  const spawned = server.debugSpawnHostile({
    x: centerX + 0.5,
    y: centerY + 1,
    z: centerZ + 2.25,
    health: 10,
  });
  assert.equal(spawned, true);

  // Solid block stays behind the mob on the same ray.
  server.world.setBlock(centerX, centerY + 1, centerZ + 4, BLOCK.STONE, false);
  server.setSelectedHotbar(2); // wooden sword
  server.setView(0, 0);

  const hpBefore = server.getSnapshot().mobs[0]?.health ?? 0;
  server.setInput({ breaking: true });
  for (let i = 0; i < 40; i += 1) {
    server.tick(0.05);
    const current = server.getSnapshot().mobs[0];
    if (!current || current.health < hpBefore) break;
  }
  server.setInput({ breaking: false });
  server.tick(0.05);

  const hpAfter = server.getSnapshot().mobs[0]?.health ?? 0;
  assert.equal(hpAfter < hpBefore, true);
});
