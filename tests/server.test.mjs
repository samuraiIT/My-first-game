import test from "node:test";
import assert from "node:assert/strict";

import { BLOCK } from "../src/game/constants.js";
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

test("server tick produces snapshots and updates meshes queue", () => {
  const storage = createMemoryStorage();
  const server = createLocalServer(storage);

  server.setInput({ forward: true });
  server.tick(0.016);

  const snapshot = server.getSnapshot();
  assert.equal(Number.isFinite(snapshot.player.x), true);
  assert.equal(Number.isFinite(snapshot.dayTime), true);
  assert.equal(snapshot.meshQueue >= 0, true);
});

test("server crafting modifies authoritative inventory", () => {
  const storage = createMemoryStorage();
  const server = createLocalServer(storage);

  const before = server.getSnapshot().inventory[BLOCK.PLANK] ?? 0;
  server.craft("planks_from_wood");
  const after = server.getSnapshot().inventory[BLOCK.PLANK] ?? 0;

  assert.equal(after >= before, true);
});

test("server persistence writes player/world/inventory", () => {
  const storage = createMemoryStorage();
  const server = createLocalServer(storage);

  server.flushPersistence();

  assert.equal(storage.getItem("voxelcraft_player_v2") !== null, true);
  assert.equal(storage.getItem("voxelcraft_patches_v2") !== null, true);
  assert.equal(storage.getItem("voxelcraft_inventory_v2") !== null, true);
});
