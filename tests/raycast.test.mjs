import test from "node:test";
import assert from "node:assert/strict";

import { BLOCK } from "../src/game/constants.js";
import { raycastVoxel } from "../src/game/raycast.js";

function createMockWorld() {
  const solid = new Set(["2,0,0", "2,1,0"]);

  return {
    config: { sizeX: 8, sizeY: 8, sizeZ: 8 },
    inBounds(x, y, z) {
      return x >= 0 && x < 8 && y >= 0 && y < 8 && z >= 0 && z < 8;
    },
    getBlock(x, y, z) {
      return solid.has(`${x},${y},${z}`) ? BLOCK.STONE : BLOCK.AIR;
    },
  };
}

test("raycast detects first solid block on +X axis", () => {
  const world = createMockWorld();
  const hit = { hit: false };

  const ok = raycastVoxel(world, 0.2, 0.5, 0.5, 1, 0, 0, 20, hit);

  assert.equal(ok, true);
  assert.equal(hit.hit, true);
  assert.equal(hit.x, 2);
  assert.equal(hit.y, 0);
  assert.equal(hit.z, 0);
  assert.equal(hit.nx, -1);
});

test("raycast returns miss when direction has no intersection", () => {
  const world = createMockWorld();
  const hit = { hit: false };

  const ok = raycastVoxel(world, 0.2, 0.5, 0.5, 0, 1, 0, 5, hit);

  assert.equal(ok, false);
  assert.equal(hit.hit, false);
});
