import test from "node:test";
import assert from "node:assert/strict";

import { BLOCK, WORLD } from "../src/game/constants.js";
import { createWorldState } from "../src/game/world.js";

test("world generation initializes chunk grid", () => {
  const world = createWorldState();
  world.generate();

  assert.equal(world.totalChunks, world.chunkCountX * world.chunkCountY * world.chunkCountZ);
  assert.equal(world.chunkSize, WORLD.chunkSize);
  assert.equal(world.getBlock(10, 10, 10) !== undefined, true);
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

test("patch export/import roundtrip with chunks", () => {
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

test("chunk meshes are generated for visible surfaces", () => {
  const world = createWorldState();
  world.generate();

  const rebuilt = world.rebuildAllChunkMeshes();
  assert.equal(rebuilt > 0, true);

  const mesh = world.getChunkMesh(0);
  assert.equal(mesh.vertexCount >= 0, true);
});

test("greedy meshing collapses a full chunk to 6 quads", () => {
  const world = createWorldState({ sizeX: 16, sizeY: 16, sizeZ: 16, chunkSize: 16 });

  for (let x = 0; x < 16; x += 1) {
    for (let y = 0; y < 16; y += 1) {
      for (let z = 0; z < 16; z += 1) {
        world.setBlock(x, y, z, BLOCK.STONE, false);
      }
    }
  }

  world.rebuildAllChunkMeshes();
  const mesh = world.getChunkMesh(0);

  // 6 quads -> 12 triangles -> 36 vertices
  assert.equal(mesh.vertexCount, 36);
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
