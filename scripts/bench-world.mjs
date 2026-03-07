import { performance } from "node:perf_hooks";

import { BLOCK, WORLD } from "../src/game/constants.js";
import { raycastVoxel } from "../src/game/raycast.js";
import { createWorldState } from "../src/game/world.js";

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

console.log(`World generation: ${(t1 - t0).toFixed(2)} ms`);
console.log(`Raycasts: ${rays} in ${(r1 - r0).toFixed(2)} ms`);
console.log(`Avg raycast: ${((r1 - r0) / rays).toFixed(4)} ms`);
console.log(`Hit ratio: ${((hits / rays) * 100).toFixed(1)}%`);
