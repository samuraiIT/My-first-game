import { BLOCK, BLOCK_DEF, WORLD } from "./constants.js";

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function hash2D(x, z, seed) {
  let n = x * 374761393 + z * 668265263 + seed * 2147483647;
  n = (n ^ (n >> 13)) >>> 0;
  n = (n * 1274126177) >>> 0;
  n = (n ^ (n >> 16)) >>> 0;
  return n / 4294967295;
}

function valueNoise2D(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const xf = x - x0;
  const zf = z - z0;

  const n00 = hash2D(x0, z0, seed);
  const n10 = hash2D(x0 + 1, z0, seed);
  const n01 = hash2D(x0, z0 + 1, seed);
  const n11 = hash2D(x0 + 1, z0 + 1, seed);

  const u = smoothstep(xf);
  const v = smoothstep(zf);

  const nx0 = lerp(n00, n10, u);
  const nx1 = lerp(n01, n11, u);
  return lerp(nx0, nx1, v);
}

function fbm2D(x, z, seed) {
  let amp = 0.6;
  let freq = 0.025;
  let total = 0;
  let norm = 0;
  for (let i = 0; i < 5; i += 1) {
    total += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.52;
    freq *= 2.15;
  }
  return total / norm;
}

export function createWorldState(configOverrides = {}) {
  const config = { ...WORLD, ...configOverrides };
  const worldVolume = config.sizeX * config.sizeY * config.sizeZ;

  const data = new Uint8Array(worldVolume);
  let baseData = new Uint8Array(worldVolume);
  const patches = new Map();

  function indexOf(x, y, z) {
    return x + z * config.sizeX + y * config.sizeX * config.sizeZ;
  }

  function inBounds(x, y, z) {
    return x >= 0 && x < config.sizeX && y >= 0 && y < config.sizeY && z >= 0 && z < config.sizeZ;
  }

  function getBlock(x, y, z) {
    if (!inBounds(x, y, z)) return BLOCK.AIR;
    return data[indexOf(x, y, z)];
  }

  function setBlock(x, y, z, block, updatePatch = true) {
    if (!inBounds(x, y, z)) return false;

    const idx = indexOf(x, y, z);
    data[idx] = block;

    if (updatePatch) {
      const key = `${x},${y},${z}`;
      const base = baseData[idx];
      if (base === block) {
        patches.delete(key);
      } else {
        patches.set(key, block);
      }
    }

    return true;
  }

  function terrainHeightAt(x, z) {
    const ridge = Math.abs(fbm2D(x + 400, z - 311, config.seed + 19) * 2 - 1);
    const plains = fbm2D(x, z, config.seed);
    const hills = fbm2D(x + 900, z + 202, config.seed + 7);
    const blended = plains * 0.58 + hills * 0.32 + (1 - ridge) * 0.1;
    return Math.floor(9 + blended * 19);
  }

  function generate() {
    data.fill(BLOCK.AIR);

    for (let x = 0; x < config.sizeX; x += 1) {
      for (let z = 0; z < config.sizeZ; z += 1) {
        const h = terrainHeightAt(x, z);

        for (let y = 0; y < config.sizeY; y += 1) {
          let b = BLOCK.AIR;
          if (y <= h) {
            if (y === h) {
              b = h <= config.waterLevel + 1 ? BLOCK.SAND : BLOCK.GRASS;
            } else if (y > h - 3) {
              b = BLOCK.DIRT;
            } else {
              b = BLOCK.STONE;
            }
          } else if (y <= config.waterLevel) {
            b = BLOCK.WATER;
          }

          data[indexOf(x, y, z)] = b;
        }

        const treeChance = fbm2D(x - 200, z + 120, config.seed + 101);
        const canPlaceTree =
          h > config.waterLevel + 1 &&
          treeChance > 0.77 &&
          x > 3 &&
          z > 3 &&
          x < config.sizeX - 4 &&
          z < config.sizeZ - 4;

        if (canPlaceTree) {
          const trunkHeight = 4 + Math.floor(hash2D(x, z, config.seed + 55) * 3);
          for (let i = 1; i <= trunkHeight; i += 1) {
            if (h + i < config.sizeY) setBlock(x, h + i, z, BLOCK.WOOD, false);
          }

          const topY = h + trunkHeight;
          for (let lx = -2; lx <= 2; lx += 1) {
            for (let lz = -2; lz <= 2; lz += 1) {
              for (let ly = -2; ly <= 2; ly += 1) {
                const dist = Math.abs(lx) + Math.abs(lz) + Math.max(0, ly - 1);
                if (dist > 4) continue;

                const tx = x + lx;
                const ty = topY + ly;
                const tz = z + lz;
                if (!inBounds(tx, ty, tz)) continue;

                const current = getBlock(tx, ty, tz);
                if (current === BLOCK.AIR || current === BLOCK.WATER) {
                  setBlock(tx, ty, tz, BLOCK.LEAVES, false);
                }
              }
            }
          }
        }
      }
    }

    baseData = data.slice();
    patches.clear();
  }

  function applyPatchObject(patchObject = {}) {
    patches.clear();

    for (const [key, value] of Object.entries(patchObject)) {
      const [xStr, yStr, zStr] = key.split(",");
      const x = Number(xStr);
      const y = Number(yStr);
      const z = Number(zStr);
      const block = Number(value);

      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(block)) continue;
      if (!inBounds(x, y, z)) continue;

      setBlock(x, y, z, block, false);
      patches.set(key, block);
    }
  }

  function exportPatchObject() {
    return Object.fromEntries(patches.entries());
  }

  function findSpawn() {
    const startX = Math.floor(config.sizeX * 0.5);
    const startZ = Math.floor(config.sizeZ * 0.5);

    for (let r = 0; r < 25; r += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        for (let dz = -r; dz <= r; dz += 1) {
          const x = startX + dx;
          const z = startZ + dz;
          if (!inBounds(x, 1, z)) continue;

          for (let y = config.sizeY - 2; y >= 1; y -= 1) {
            const here = getBlock(x, y, z);
            const above = getBlock(x, y + 1, z);
            const above2 = getBlock(x, y + 2, z);

            if (BLOCK_DEF[here].solid && above === BLOCK.AIR && above2 === BLOCK.AIR) {
              return { x: x + 0.5, y: y + 1.01, z: z + 0.5 };
            }
          }
        }
      }
    }

    return { x: config.sizeX * 0.5, y: config.waterLevel + 3, z: config.sizeZ * 0.5 };
  }

  return {
    config,
    data,
    patches,
    indexOf,
    inBounds,
    getBlock,
    setBlock,
    terrainHeightAt,
    generate,
    applyPatchObject,
    exportPatchObject,
    findSpawn,
  };
}
