import { performance } from "node:perf_hooks";

import { BLOCK, PLAYER, WORLD } from "../src/game/constants.js";
import { raycastVoxel } from "../src/game/raycast.js";
import { createWorldState } from "../src/game/world.js";
import { createLocalServer } from "../src/server/simulation.js";

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const world = createWorldState();

const t0 = performance.now();
world.generate();
const t1 = performance.now();

const m0 = performance.now();
const rebuilt = world.rebuildAllChunkMeshes();
const m1 = performance.now();
let totalMeshVertices = 0;
for (const chunkId of world.getChunkIds()) {
  totalMeshVertices += world.getChunkMesh(chunkId).vertexCount;
}

const random = lcg(12345);
const hit = {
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

const rays = 8000;
const originX = WORLD.sizeX * 0.5;
const originY = WORLD.sizeY * 0.6;
const originZ = WORLD.sizeZ * 0.5;

let hits = 0;

const r0 = performance.now();
for (let i = 0; i < rays; i += 1) {
  const dx = random() * 2 - 1;
  const dy = random() * 2 - 1;
  const dz = random() * 2 - 1;

  const invLen = 1 / Math.hypot(dx, dy, dz);
  const ok = raycastVoxel(world, originX, originY, originZ, dx * invLen, dy * invLen, dz * invLen, WORLD.maxRayDistance, hit);
  if (ok) hits += 1;
}
const r1 = performance.now();

const fakeStorage = {
  getItem() {
    return null;
  },
  setItem() {},
};

const server = createLocalServer(fakeStorage);

const s0 = performance.now();
for (let i = 0; i < 300; i += 1) {
  server.setInput({
    forward: i % 3 === 0,
    backward: false,
    left: i % 2 === 0,
    right: false,
    jump: i % 47 === 0,
    sprint: i % 5 === 0,
    breaking: false,
    placing: false,
  });
  const yaw = (i / 300) * Math.PI * 2;
  server.setView(yaw, Math.sin(i * 0.02) * 0.35);
  server.tick(1 / 60);
}
const s1 = performance.now();

const snap = server.getSnapshot();

console.log(`World generation: ${(t1 - t0).toFixed(2)} ms`);
console.log(`Chunk mesh rebuild: ${rebuilt} chunks in ${(m1 - m0).toFixed(2)} ms`);
console.log(`Total mesh vertices: ${totalMeshVertices}`);
console.log(`Raycasts: ${rays} in ${(r1 - r0).toFixed(2)} ms`);
console.log(`Avg raycast: ${((r1 - r0) / rays).toFixed(4)} ms`);
console.log(`Hit ratio: ${((hits / rays) * 100).toFixed(1)}%`);
console.log(`Authoritative server 300 ticks: ${(s1 - s0).toFixed(2)} ms`);
console.log(
  `Server player snapshot: x=${snap.player.x.toFixed(2)}, y=${(snap.player.y + PLAYER.eyeHeight).toFixed(2)}, z=${snap.player.z.toFixed(2)}`,
);
