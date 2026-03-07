import { BLOCK } from "./constants.js";

export function raycastVoxel(worldState, originX, originY, originZ, dirX, dirY, dirZ, maxDist, out, ignoreWater = false) {
  let x = Math.floor(originX);
  let y = Math.floor(originY);
  let z = Math.floor(originZ);

  const stepX = dirX < 0 ? -1 : 1;
  const stepY = dirY < 0 ? -1 : 1;
  const stepZ = dirZ < 0 ? -1 : 1;

  const invX = dirX !== 0 ? 1 / dirX : 0;
  const invY = dirY !== 0 ? 1 / dirY : 0;
  const invZ = dirZ !== 0 ? 1 / dirZ : 0;

  const tDeltaX = dirX === 0 ? Infinity : Math.abs(invX);
  const tDeltaY = dirY === 0 ? Infinity : Math.abs(invY);
  const tDeltaZ = dirZ === 0 ? Infinity : Math.abs(invZ);

  const distX = dirX < 0 ? originX - x : x + 1 - originX;
  const distY = dirY < 0 ? originY - y : y + 1 - originY;
  const distZ = dirZ < 0 ? originZ - z : z + 1 - originZ;

  let tMaxX = dirX === 0 ? Infinity : distX * tDeltaX;
  let tMaxY = dirY === 0 ? Infinity : distY * tDeltaY;
  let tMaxZ = dirZ === 0 ? Infinity : distZ * tDeltaZ;

  let traveled = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  for (let i = 0; i < 240; i += 1) {
    if (traveled > maxDist) break;

    if (worldState.inBounds(x, y, z)) {
      const block = worldState.getBlock(x, y, z);
      if (block !== BLOCK.AIR && (!ignoreWater || block !== BLOCK.WATER)) {
        out.hit = true;
        out.x = x;
        out.y = y;
        out.z = z;
        out.nx = nx;
        out.ny = ny;
        out.nz = nz;
        out.block = block;
        out.distance = traveled;
        return true;
      }
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        traveled = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else {
        z += stepZ;
        traveled = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      traveled = tMaxY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      traveled = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }

    if (
      x < -2 ||
      y < -2 ||
      z < -2 ||
      x > worldState.config.sizeX + 1 ||
      y > worldState.config.sizeY + 1 ||
      z > worldState.config.sizeZ + 1
    ) {
      break;
    }
  }

  out.hit = false;
  return false;
}
