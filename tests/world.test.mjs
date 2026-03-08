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

test("world meta exposes generated locations with at least one castle", () => {
  const world = createWorldState({ seed: 934201 });
  world.generate();

  const meta = world.getWorldMeta();
  assert.equal(Array.isArray(meta.locations), true);
  assert.equal(meta.locations.length >= 5, true);
  assert.equal(meta.locations.some((loc) => loc.type === "castle"), true);
  assert.equal(meta.locations.some((loc) => loc.type === "village"), true);
});

test("generated castle keeps solid walls around its center", () => {
  const world = createWorldState({ seed: 934201 });
  world.generate();
  const castle = world
    .getWorldMeta()
    .locations.find((loc) => loc.type === "castle");

  assert.equal(!!castle, true);

  const cx = Math.floor(castle.x);
  const cz = Math.floor(castle.z);
  const sampleY = Math.floor(castle.y) + 2;
  let wallSamples = 0;
  let solidSamples = 0;

  for (let dz = -6; dz <= 6; dz += 1) {
    for (let dx = -6; dx <= 6; dx += 1) {
      const onPerimeter = Math.abs(dx) === 6 || Math.abs(dz) === 6;
      if (!onPerimeter) continue;
      wallSamples += 1;
      const block = world.getBlock(cx + dx, sampleY, cz + dz);
      if (block !== BLOCK.AIR && block !== BLOCK.WATER) {
        solidSamples += 1;
      }
    }
  }

  assert.equal(wallSamples > 0, true);
  assert.equal(solidSamples / wallSamples > 0.45, true);
});

test("generated world contains cloud blocks in upper sky layer", () => {
  const world = createWorldState({ seed: 934201 });
  world.generate();

  let cloudCount = 0;
  for (let y = WORLD.sizeY - 12; y < WORLD.sizeY - 1; y += 1) {
    for (let z = 0; z < WORLD.sizeZ; z += 1) {
      for (let x = 0; x < WORLD.sizeX; x += 1) {
        if (world.getBlock(x, y, z) === BLOCK.CLOUD) cloudCount += 1;
      }
    }
  }

  assert.equal(cloudCount > 0, true);
});

test("generated world has multiple biome types", () => {
  const world = createWorldState({ seed: 934201 });
  world.generate();

  const summary = world.getBiomeSummary();
  const nonEmptyBiomeCount = Object.values(summary).filter((count) => count > 0).length;

  assert.equal(nonEmptyBiomeCount >= 3, true);
});
