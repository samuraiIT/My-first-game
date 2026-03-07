import test from "node:test";
import assert from "node:assert/strict";

import { BLOCK, WORLD } from "../src/game/constants.js";
import { createWorldState } from "../src/game/world.js";

test("world generation creates expected volume", () => {
  const world = createWorldState();
  world.generate();

  assert.equal(world.data.length, WORLD.sizeX * WORLD.sizeY * WORLD.sizeZ);
  assert.notEqual(world.getBlock(10, 10, 10), undefined);
});

test("terrain height is deterministic for same seed", () => {
  const worldA = createWorldState({ seed: 777 });
  const worldB = createWorldState({ seed: 777 });

  const points = [
    [5, 5],
    [10, 32],
    [80, 70],
    [44, 18],
  ];

  for (const [x, z] of points) {
    assert.equal(worldA.terrainHeightAt(x, z), worldB.terrainHeightAt(x, z));
  }
});

test("patch export/import roundtrip", () => {
  const world = createWorldState();
  world.generate();

  world.setBlock(11, 20, 11, BLOCK.AIR, true);
  world.setBlock(12, 20, 11, BLOCK.STONE, true);

  const patchObject = world.exportPatchObject();

  const world2 = createWorldState();
  world2.generate();
  world2.applyPatchObject(patchObject);

  assert.equal(world2.getBlock(11, 20, 11), BLOCK.AIR);
  assert.equal(world2.getBlock(12, 20, 11), BLOCK.STONE);
});

test("findSpawn returns valid standable position", () => {
  const world = createWorldState();
  world.generate();

  const spawn = world.findSpawn();
  assert.equal(world.inBounds(Math.floor(spawn.x), Math.floor(spawn.y), Math.floor(spawn.z)), true);

  const below = world.getBlock(Math.floor(spawn.x), Math.floor(spawn.y - 1), Math.floor(spawn.z));
  const at = world.getBlock(Math.floor(spawn.x), Math.floor(spawn.y), Math.floor(spawn.z));
  const above = world.getBlock(Math.floor(spawn.x), Math.floor(spawn.y + 1), Math.floor(spawn.z));

  assert.equal(at, BLOCK.AIR);
  assert.equal(above, BLOCK.AIR);
  assert.equal(below !== BLOCK.AIR && below !== BLOCK.WATER, true);
});
