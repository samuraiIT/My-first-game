import { BLOCK, BLOCK_DEF, WORLD } from "./constants.js";

function faceShade(axis, side) {
  if (axis === 1) return side > 0 ? 1.08 : 0.55;
  if (axis === 0) return 0.83;
  return 0.76;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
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

function shouldEmitFace(block, neighbor) {
  if (block === BLOCK.AIR) return false;
  const blockDef = BLOCK_DEF[block] ?? BLOCK_DEF[BLOCK.AIR];
  const neighborDef = BLOCK_DEF[neighbor] ?? BLOCK_DEF[BLOCK.AIR];

  if (blockDef.translucent) {
    if (neighbor === block) return false;
    if (neighbor === BLOCK.AIR) return true;
    return !neighborDef.solid || !!neighborDef.translucent;
  }

  if (neighbor === BLOCK.AIR) return true;
  if (!neighborDef.solid) return true;
  if (neighborDef.translucent) return true;
  return false;
}

const BIOME = {
  PLAINS: "plains",
  DESERT: "desert",
  TAIGA: "taiga",
  SAVANNA: "savanna",
};

export function createWorldState(configOverrides = {}) {
  const config = { ...WORLD, ...configOverrides };

  const chunkSize = config.chunkSize;
  const chunkSize2 = chunkSize * chunkSize;
  const chunkVolume = chunkSize * chunkSize * chunkSize;

  const chunkCountX = Math.ceil(config.sizeX / chunkSize);
  const chunkCountY = Math.ceil(config.sizeY / chunkSize);
  const chunkCountZ = Math.ceil(config.sizeZ / chunkSize);
  const totalChunks = chunkCountX * chunkCountY * chunkCountZ;

  const chunks = new Array(totalChunks);
  const baseChunks = new Array(totalChunks);
  const dirtyChunks = new Set();
  const chunkMeshes = new Map();
  const chunkMeshVersion = new Uint32Array(totalChunks);
  const changedMeshChunks = new Set();
  const patches = new Map();
  const locations = [];
  const biomeSummary = {};

  for (let i = 0; i < totalChunks; i += 1) {
    chunks[i] = new Uint8Array(chunkVolume);
    baseChunks[i] = new Uint8Array(chunkVolume);
  }

  function chunkIdOf(cx, cy, cz) {
    return cx + cz * chunkCountX + cy * chunkCountX * chunkCountZ;
  }

  function chunkCoordsOfId(chunkId) {
    const layer = chunkCountX * chunkCountZ;
    const cy = Math.floor(chunkId / layer);
    const rem = chunkId - cy * layer;
    const cz = Math.floor(rem / chunkCountX);
    const cx = rem - cz * chunkCountX;
    return [cx, cy, cz];
  }

  function inChunkBounds(cx, cy, cz) {
    return cx >= 0 && cx < chunkCountX && cy >= 0 && cy < chunkCountY && cz >= 0 && cz < chunkCountZ;
  }

  function inBounds(x, y, z) {
    return x >= 0 && x < config.sizeX && y >= 0 && y < config.sizeY && z >= 0 && z < config.sizeZ;
  }

  function localIndex(lx, ly, lz) {
    return lx + lz * chunkSize + ly * chunkSize2;
  }

  function worldToChunk(x, y, z) {
    const cx = Math.floor(x / chunkSize);
    const cy = Math.floor(y / chunkSize);
    const cz = Math.floor(z / chunkSize);

    const lx = x - cx * chunkSize;
    const ly = y - cy * chunkSize;
    const lz = z - cz * chunkSize;

    return { cx, cy, cz, lx, ly, lz };
  }

  function getBlock(x, y, z) {
    if (!inBounds(x, y, z)) return BLOCK.AIR;

    const { cx, cy, cz, lx, ly, lz } = worldToChunk(x, y, z);
    const chunkId = chunkIdOf(cx, cy, cz);

    return chunks[chunkId][localIndex(lx, ly, lz)];
  }

  function getBaseBlock(x, y, z) {
    if (!inBounds(x, y, z)) return BLOCK.AIR;

    const { cx, cy, cz, lx, ly, lz } = worldToChunk(x, y, z);
    const chunkId = chunkIdOf(cx, cy, cz);

    return baseChunks[chunkId][localIndex(lx, ly, lz)];
  }

  function markChunkDirtyByCoords(cx, cy, cz) {
    if (!inChunkBounds(cx, cy, cz)) return;
    dirtyChunks.add(chunkIdOf(cx, cy, cz));
  }

  function markChunkAndNeighborsDirty(x, y, z) {
    const { cx, cy, cz, lx, ly, lz } = worldToChunk(x, y, z);

    markChunkDirtyByCoords(cx, cy, cz);

    if (lx === 0) markChunkDirtyByCoords(cx - 1, cy, cz);
    if (lx === chunkSize - 1) markChunkDirtyByCoords(cx + 1, cy, cz);
    if (ly === 0) markChunkDirtyByCoords(cx, cy - 1, cz);
    if (ly === chunkSize - 1) markChunkDirtyByCoords(cx, cy + 1, cz);
    if (lz === 0) markChunkDirtyByCoords(cx, cy, cz - 1);
    if (lz === chunkSize - 1) markChunkDirtyByCoords(cx, cy, cz + 1);
  }

  function setBlock(x, y, z, block, updatePatch = true) {
    if (!inBounds(x, y, z)) return false;

    const { cx, cy, cz, lx, ly, lz } = worldToChunk(x, y, z);
    const chunkId = chunkIdOf(cx, cy, cz);
    const idx = localIndex(lx, ly, lz);

    const current = chunks[chunkId][idx];
    if (current === block) return false;

    chunks[chunkId][idx] = block;
    markChunkAndNeighborsDirty(x, y, z);

    if (updatePatch) {
      const key = `${x},${y},${z}`;
      const base = getBaseBlock(x, y, z);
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

  function biomeAt(x, z) {
    const heatRaw = fbm2D(x + 1680, z - 960, config.seed + 401);
    const moistureRaw = fbm2D(x - 1260, z + 590, config.seed + 509);
    const roughRaw = fbm2D(x + 3020, z - 2780, config.seed + 611);
    const heat = clamp((heatRaw - 0.1) / 0.32, 0, 1);
    const moisture = clamp((moistureRaw - 0.1) / 0.32, 0, 1);
    const rough = clamp((roughRaw - 0.1) / 0.32, 0, 1);

    if (heat > 0.66 && moisture < 0.43) return BIOME.DESERT;
    if (heat < 0.34 && moisture > 0.42) return BIOME.TAIGA;
    if (heat > 0.56 && moisture < 0.62 && rough > 0.36) return BIOME.SAVANNA;
    return BIOME.PLAINS;
  }

  function topBlockForBiome(biome, y) {
    if (biome === BIOME.DESERT) return BLOCK.SAND;
    if (biome === BIOME.TAIGA && y > config.waterLevel + 1) return BLOCK.SNOW;
    if (biome === BIOME.SAVANNA) return BLOCK.DRY_GRASS;
    return BLOCK.GRASS;
  }

  function fillerBlockForBiome(biome, depth) {
    if (biome === BIOME.DESERT) {
      if (depth <= 4) return BLOCK.SAND;
      if (depth <= 8) return BLOCK.SANDSTONE;
      return BLOCK.STONE;
    }
    if (biome === BIOME.SAVANNA) {
      if (depth <= 2) return BLOCK.DRY_GRASS;
      if (depth <= 4) return BLOCK.DIRT;
      return BLOCK.STONE;
    }
    if (depth <= 3) return BLOCK.DIRT;
    return BLOCK.STONE;
  }

  function topGroundYAt(x, z) {
    for (let y = config.sizeY - 2; y >= 1; y -= 1) {
      const block = getBlock(x, y, z);
      if (
        block === BLOCK.AIR ||
        block === BLOCK.WATER ||
        block === BLOCK.LEAVES ||
        block === BLOCK.WOOD ||
        block === BLOCK.CACTUS
      ) {
        continue;
      }
      return y;
    }
    return null;
  }

  function evaluateSite(cx, cz, radius) {
    if (!inBounds(cx, 1, cz)) return null;

    let minY = Infinity;
    let maxY = -Infinity;
    let sumY = 0;
    let samples = 0;

    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const x = cx + dx;
        const z = cz + dz;
        if (!inBounds(x, 1, z)) return null;

        const groundY = topGroundYAt(x, z);
        if (groundY === null) return null;
        const top = getBlock(x, groundY, z);
        if (top === BLOCK.WATER) return null;

        minY = Math.min(minY, groundY);
        maxY = Math.max(maxY, groundY);
        sumY += groundY;
        samples += 1;
      }
    }

    const spread = maxY - minY;
    if (spread > 8) return null;

    const avgY = Math.round(sumY / Math.max(1, samples));
    if (avgY <= config.waterLevel + 1) return null;
    return { baseY: avgY };
  }

  function isFarFromExistingLocations(cx, cz, minDistance) {
    for (const loc of locations) {
      const dx = loc.x - cx;
      const dz = loc.z - cz;
      if (Math.hypot(dx, dz) < minDistance) return false;
    }
    return true;
  }

  function registerLocation(type, name, x, y, z, radius, biome = BIOME.PLAINS) {
    locations.push({
      id: `${type}_${locations.length + 1}`,
      type,
      name,
      biome,
      x: x + 0.5,
      y: y + 0.5,
      z: z + 0.5,
      radius,
    });
  }

  function carveAirColumn(x, z, minY, maxY) {
    for (let y = minY; y <= maxY; y += 1) {
      if (!inBounds(x, y, z)) continue;
      setBlock(x, y, z, BLOCK.AIR, false);
    }
  }

  function paletteForBiome(biome) {
    if (biome === BIOME.DESERT) {
      return {
        wall: BLOCK.SANDSTONE,
        floor: BLOCK.SANDSTONE,
        roof: BLOCK.BRICK,
        corner: BLOCK.WOOD,
        houseWall: BLOCK.SANDSTONE,
        path: BLOCK.SAND,
        post: BLOCK.WOOD,
        outpostRoof: BLOCK.PLANK,
      };
    }
    if (biome === BIOME.TAIGA) {
      return {
        wall: BLOCK.COBBLE,
        floor: BLOCK.COBBLE,
        roof: BLOCK.SNOW,
        corner: BLOCK.WOOD,
        houseWall: BLOCK.PLANK,
        path: BLOCK.COBBLE,
        post: BLOCK.WOOD,
        outpostRoof: BLOCK.SNOW,
      };
    }
    if (biome === BIOME.SAVANNA) {
      return {
        wall: BLOCK.STONE,
        floor: BLOCK.COBBLE,
        roof: BLOCK.PLANK,
        corner: BLOCK.WOOD,
        houseWall: BLOCK.PLANK,
        path: BLOCK.DIRT,
        post: BLOCK.WOOD,
        outpostRoof: BLOCK.LEAVES,
      };
    }
    return {
      wall: BLOCK.STONE,
      floor: BLOCK.STONE,
      roof: BLOCK.BRICK,
      corner: BLOCK.WOOD,
      houseWall: BLOCK.PLANK,
      path: BLOCK.COBBLE,
      post: BLOCK.WOOD,
      outpostRoof: BLOCK.LEAVES,
    };
  }

  function placeCastleAt(cx, baseY, cz, name) {
    const biome = biomeAt(cx, cz);
    const palette = paletteForBiome(biome);
    const wallBlock = palette.wall;
    const floorBlock = palette.floor;
    const roofBlock = palette.roof;
    const pathBlock = palette.path;
    const wallR = 6;
    const towerR = 1;
    const wallTop = baseY + 4;
    const towerTop = baseY + 8;

    if (!inBounds(cx - wallR - 2, 2, cz - wallR - 2)) return false;
    if (!inBounds(cx + wallR + 2, config.sizeY - 2, cz + wallR + 2)) return false;

    for (let z = cz - wallR - 2; z <= cz + wallR + 2; z += 1) {
      for (let x = cx - wallR - 2; x <= cx + wallR + 2; x += 1) {
        const groundY = topGroundYAt(x, z) ?? baseY - 2;
        const fillTo = Math.max(baseY - 1, groundY);
        for (let y = groundY; y <= fillTo; y += 1) {
          setBlock(x, y, z, floorBlock, false);
        }

        carveAirColumn(x, z, baseY, Math.min(config.sizeY - 2, towerTop + 2));
      }
    }

    for (let z = cz - wallR + 1; z <= cz + wallR - 1; z += 1) {
      for (let x = cx - wallR + 1; x <= cx + wallR - 1; x += 1) {
        setBlock(x, baseY, z, floorBlock, false);
      }
    }

    for (let z = cz - wallR; z <= cz + wallR; z += 1) {
      for (let x = cx - wallR; x <= cx + wallR; x += 1) {
        const edge = x === cx - wallR || x === cx + wallR || z === cz - wallR || z === cz + wallR;
        if (!edge) continue;

        const gate = z === cz + wallR && Math.abs(x - cx) <= 1;
        for (let y = baseY + 1; y <= wallTop; y += 1) {
          if (gate && y <= baseY + 3) continue;
          setBlock(x, y, z, wallBlock, false);
        }
      }
    }

    for (let z = cz - wallR; z <= cz + wallR; z += 1) {
      for (let x = cx - wallR; x <= cx + wallR; x += 1) {
        const edge = x === cx - wallR || x === cx + wallR || z === cz - wallR || z === cz + wallR;
        if (!edge) continue;
        if (((x + z) & 1) === 0) {
          setBlock(x, wallTop + 1, z, roofBlock, false);
        }
      }
    }

    const corners = [
      [cx - wallR, cz - wallR],
      [cx + wallR, cz - wallR],
      [cx - wallR, cz + wallR],
      [cx + wallR, cz + wallR],
    ];
    for (const [tx, tz] of corners) {
      for (let z = tz - towerR; z <= tz + towerR; z += 1) {
        for (let x = tx - towerR; x <= tx + towerR; x += 1) {
          for (let y = baseY + 1; y <= towerTop; y += 1) {
            const isShell = x === tx - towerR || x === tx + towerR || z === tz - towerR || z === tz + towerR;
            if (isShell) {
              setBlock(x, y, z, wallBlock, false);
            } else {
              setBlock(x, y, z, BLOCK.AIR, false);
            }
          }
          if (((x + z) & 1) === 0) {
            setBlock(x, towerTop + 1, z, roofBlock, false);
          }
        }
      }
    }

    const keepR = 2;
    const keepTop = baseY + 6;
    for (let z = cz - keepR; z <= cz + keepR; z += 1) {
      for (let x = cx - keepR; x <= cx + keepR; x += 1) {
        const edge = x === cx - keepR || x === cx + keepR || z === cz - keepR || z === cz + keepR;
        for (let y = baseY + 1; y <= keepTop; y += 1) {
          if (edge) {
            setBlock(x, y, z, wallBlock, false);
          } else {
            setBlock(x, y, z, BLOCK.AIR, false);
          }
        }
        if (((x + z) & 1) === 0) {
          setBlock(x, keepTop + 1, z, roofBlock, false);
        }
      }
    }

    for (let y = baseY + 1; y <= baseY + 3; y += 1) {
      setBlock(cx, y, cz + keepR, BLOCK.AIR, false);
    }

    for (let z = cz + wallR; z <= cz + wallR + 3; z += 1) {
      for (let x = cx - 1; x <= cx + 1; x += 1) {
        setBlock(x, baseY, z, pathBlock, false);
      }
    }

    registerLocation("castle", name, cx, baseY + 1, cz, wallR + 4, biome);
    return true;
  }

  function placeOutpostAt(cx, baseY, cz, name) {
    const biome = biomeAt(cx, cz);
    const palette = paletteForBiome(biome);
    const r = 3;
    if (!inBounds(cx - r - 1, 2, cz - r - 1)) return false;
    if (!inBounds(cx + r + 1, config.sizeY - 2, cz + r + 1)) return false;

    for (let z = cz - r - 1; z <= cz + r + 1; z += 1) {
      for (let x = cx - r - 1; x <= cx + r + 1; x += 1) {
        const groundY = topGroundYAt(x, z) ?? baseY - 1;
        for (let y = groundY; y <= baseY - 1; y += 1) {
          setBlock(x, y, z, BLOCK.DIRT, false);
        }
        carveAirColumn(x, z, baseY, baseY + 6);
      }
    }

    for (let z = cz - r; z <= cz + r; z += 1) {
      for (let x = cx - r; x <= cx + r; x += 1) {
        setBlock(x, baseY, z, palette.floor, false);
      }
    }

    for (const [px, pz] of [
      [cx - r, cz - r],
      [cx + r, cz - r],
      [cx - r, cz + r],
      [cx + r, cz + r],
    ]) {
      for (let y = baseY + 1; y <= baseY + 4; y += 1) {
        setBlock(px, y, pz, palette.post, false);
      }
    }

    for (let z = cz - r; z <= cz + r; z += 1) {
      for (let x = cx - r; x <= cx + r; x += 1) {
        setBlock(x, baseY + 5, z, palette.outpostRoof, false);
      }
    }

    registerLocation("outpost", name, cx, baseY + 1, cz, r + 3, biome);
    return true;
  }

  function placeTorchPost(x, baseY, z, postHeight = 2, postBlock = BLOCK.WOOD) {
    if (!inBounds(x, baseY, z)) return false;
    const topY = Math.min(config.sizeY - 3, baseY + Math.max(1, postHeight));
    for (let y = baseY; y <= topY; y += 1) {
      setBlock(x, y, z, postBlock, false);
    }
    setBlock(x, topY + 1, z, BLOCK.TORCH, false);
    return true;
  }

  function placeHouseAt(cx, baseY, cz, halfW, halfD, height, palette) {
    if (!inBounds(cx - halfW - 2, 2, cz - halfD - 2)) return false;
    if (!inBounds(cx + halfW + 2, config.sizeY - 2, cz + halfD + 2)) return false;

    const roofPeak = baseY + height + 2;
    for (let z = cz - halfD - 1; z <= cz + halfD + 1; z += 1) {
      for (let x = cx - halfW - 1; x <= cx + halfW + 1; x += 1) {
        const groundY = topGroundYAt(x, z) ?? baseY - 1;
        for (let y = groundY; y <= baseY - 1; y += 1) {
          setBlock(x, y, z, BLOCK.DIRT, false);
        }
        carveAirColumn(x, z, baseY, Math.min(config.sizeY - 2, roofPeak + 1));
      }
    }

    for (let z = cz - halfD; z <= cz + halfD; z += 1) {
      for (let x = cx - halfW; x <= cx + halfW; x += 1) {
        setBlock(x, baseY, z, palette.floor, false);
      }
    }

    const doorZ = cz + halfD;
    for (let y = baseY + 1; y <= baseY + height; y += 1) {
      for (let z = cz - halfD; z <= cz + halfD; z += 1) {
        for (let x = cx - halfW; x <= cx + halfW; x += 1) {
          const edge = x === cx - halfW || x === cx + halfW || z === cz - halfD || z === cz + halfD;
          if (!edge) continue;

          if (z === doorZ && x === cx && y <= baseY + 2) {
            setBlock(x, y, z, BLOCK.AIR, false);
            continue;
          }

          const corner = (x === cx - halfW || x === cx + halfW) && (z === cz - halfD || z === cz + halfD);
          setBlock(x, y, z, corner ? palette.corner : palette.houseWall, false);
        }
      }
    }

    for (let z = cz - halfD + 1; z <= cz + halfD - 1; z += 1) {
      for (let x = cx - halfW + 1; x <= cx + halfW - 1; x += 1) {
        for (let y = baseY + 1; y <= baseY + height; y += 1) {
          setBlock(x, y, z, BLOCK.AIR, false);
        }
      }
    }

    const windowY = baseY + 2;
    for (let x = cx - halfW + 1; x <= cx + halfW - 1; x += Math.max(2, halfW)) {
      setBlock(x, windowY, cz - halfD, BLOCK.GLASS, false);
      setBlock(x, windowY, cz + halfD, BLOCK.GLASS, false);
    }
    for (let z = cz - halfD + 1; z <= cz + halfD - 1; z += Math.max(2, halfD)) {
      setBlock(cx - halfW, windowY, z, BLOCK.GLASS, false);
      setBlock(cx + halfW, windowY, z, BLOCK.GLASS, false);
    }

    for (let layer = 0; layer <= 2; layer += 1) {
      const rx = halfW + 1 - layer;
      const rz = halfD + 1 - layer;
      const y = baseY + height + layer;
      for (let z = cz - rz; z <= cz + rz; z += 1) {
        for (let x = cx - rx; x <= cx + rx; x += 1) {
          const edge = x === cx - rx || x === cx + rx || z === cz - rz || z === cz + rz;
          if (!edge) continue;
          setBlock(x, y, z, palette.roof, false);
        }
      }
    }

    for (let y = baseY + 1; y <= baseY + 3; y += 1) {
      setBlock(cx - halfW, y, cz - halfD, palette.corner, false);
      setBlock(cx + halfW, y, cz - halfD, palette.corner, false);
      setBlock(cx - halfW, y, cz + halfD, palette.corner, false);
      setBlock(cx + halfW, y, cz + halfD, palette.corner, false);
    }

    setBlock(cx, baseY, doorZ + 1, palette.path, false);
    setBlock(cx, baseY, doorZ + 2, palette.path, false);
    placeTorchPost(cx - 1, baseY + 1, doorZ + 1, 1, palette.post);
    placeTorchPost(cx + 1, baseY + 1, doorZ + 1, 1, palette.post);
    return true;
  }

  function placeVillageAt(cx, baseY, cz, name) {
    const biome = biomeAt(cx, cz);
    const palette = paletteForBiome(biome);
    const radius = 10;
    if (!inBounds(cx - radius - 2, 2, cz - radius - 2)) return false;
    if (!inBounds(cx + radius + 2, config.sizeY - 2, cz + radius + 2)) return false;

    for (let z = cz - radius; z <= cz + radius; z += 1) {
      for (let x = cx - radius; x <= cx + radius; x += 1) {
        const dist = Math.hypot(x - cx, z - cz);
        if (dist > radius) continue;
        const groundY = topGroundYAt(x, z) ?? baseY - 1;
        for (let y = groundY; y <= baseY - 1; y += 1) {
          setBlock(x, y, z, BLOCK.DIRT, false);
        }

        carveAirColumn(x, z, baseY, baseY + 7);
        if ((Math.abs(x - cx) <= 1 && dist < radius - 1) || (Math.abs(z - cz) <= 1 && dist < radius - 1)) {
          setBlock(x, baseY, z, palette.path, false);
        }
      }
    }

    const housePlans = [
      [-5, -4, 2, 2, 3],
      [5, -4, 2, 2, 3],
      [-2, 4, 2, 2, 3],
    ];

    let builtHouses = 0;
    for (const [ox, oz, hw, hd, h] of housePlans) {
      if (placeHouseAt(cx + ox, baseY + 1, cz + oz, hw, hd, h, palette)) {
        builtHouses += 1;
      }
    }

    for (const [lx, lz] of [
      [cx - 6, cz - 1],
      [cx + 6, cz + 1],
      [cx - 1, cz + 6],
      [cx + 1, cz - 6],
    ]) {
      placeTorchPost(lx, baseY + 1, lz, 2, palette.post);
    }

    for (let z = cz + 6; z <= cz + 8; z += 1) {
      for (let x = cx - 5; x <= cx - 2; x += 1) {
        setBlock(x, baseY, z, BLOCK.DIRT, false);
        if (((x + z) & 1) === 0) {
          setBlock(x, baseY + 1, z, biome === BIOME.DESERT ? BLOCK.DRY_GRASS : BLOCK.LEAVES, false);
        }
      }
    }

    if (builtHouses < 2) return false;
    registerLocation("village", name, cx, baseY + 1, cz, radius + 2, biome);
    return true;
  }

  function generateCloudLayer() {
    const minY = Math.max(config.waterLevel + 16, config.sizeY - 11);
    const maxY = Math.min(config.sizeY - 3, config.sizeY - 6);
    let placed = 0;

    for (let z = 3; z < config.sizeZ - 3; z += 1) {
      for (let x = 3; x < config.sizeX - 3; x += 1) {
        const n = fbm2D(x + 2800, z - 1700, config.seed + 333);
        if (n < 0.7) continue;

        const y = Math.floor(lerp(minY, maxY, hash2D(x, z, config.seed + 919)));
        const radius = hash2D(x, z, config.seed + 417) > 0.82 ? 2 : 1;

        for (let dz = -radius; dz <= radius; dz += 1) {
          for (let dx = -radius; dx <= radius; dx += 1) {
            const dist = Math.abs(dx) + Math.abs(dz);
            if (dist > radius + 1) continue;
            const cx = x + dx;
            const cz = z + dz;
            if (!inBounds(cx, y, cz)) continue;
            if (getBlock(cx, y, cz) === BLOCK.AIR) {
              setBlock(cx, y, cz, BLOCK.CLOUD, false);
              placed += 1;
            }
          }
        }
      }
    }

    if (placed === 0) {
      const cy = Math.floor((minY + maxY) * 0.5);
      const cx = Math.floor(config.sizeX * 0.5);
      const cz = Math.floor(config.sizeZ * 0.5);
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          if (!inBounds(cx + dx, cy, cz + dz)) continue;
          if (Math.abs(dx) + Math.abs(dz) > 4) continue;
          if (getBlock(cx + dx, cy, cz + dz) === BLOCK.AIR) {
            setBlock(cx + dx, cy, cz + dz, BLOCK.CLOUD, false);
          }
        }
      }
    }
  }

  function generateLocationsAndCastles() {
    locations.length = 0;

    const castleNames = ["Северный замок", "Крепость утёса"];
    const outpostNames = ["Лесной аванпост", "Дозорная башня", "Старая застава"];
    let slot = 11;

    for (const name of castleNames) {
      let placed = false;
      for (let attempt = 0; attempt < 18; attempt += 1) {
        const rx = hash2D(slot + attempt * 7, slot * 3 + attempt, config.seed + 701);
        const rz = hash2D(slot * 5 + attempt, slot + attempt * 11, config.seed + 907);
        const cx = Math.floor(14 + rx * (config.sizeX - 28));
        const cz = Math.floor(14 + rz * (config.sizeZ - 28));
        if (!isFarFromExistingLocations(cx, cz, 24)) continue;

        const site = evaluateSite(cx, cz, 8);
        if (!site) continue;
        if (placeCastleAt(cx, site.baseY + 1, cz, name)) {
          placed = true;
          break;
        }
      }

      if (!placed) {
        const fx = Math.floor(config.sizeX * (0.35 + (slot % 3) * 0.2));
        const fz = Math.floor(config.sizeZ * (0.32 + (slot % 2) * 0.25));
        const site = evaluateSite(fx, fz, 7);
        if (site) {
          placeCastleAt(fx, site.baseY + 1, fz, name);
        }
      }

      slot += 13;
    }

    for (const name of outpostNames) {
      for (let attempt = 0; attempt < 14; attempt += 1) {
        const rx = hash2D(slot + attempt * 3, slot * 7 + attempt, config.seed + 1111);
        const rz = hash2D(slot * 2 + attempt, slot * 13 + attempt * 5, config.seed + 1231);
        const cx = Math.floor(10 + rx * (config.sizeX - 20));
        const cz = Math.floor(10 + rz * (config.sizeZ - 20));
        if (!isFarFromExistingLocations(cx, cz, 17)) continue;

        const site = evaluateSite(cx, cz, 4);
        if (!site) continue;
        if (placeOutpostAt(cx, site.baseY + 1, cz, name)) break;
      }
      slot += 9;
    }

    const villageNames = ["Речная деревня", "Деревня факелов"];
    for (const name of villageNames) {
      let placed = false;
      for (let attempt = 0; attempt < 18; attempt += 1) {
        const rx = hash2D(slot * 17 + attempt * 5, slot + attempt * 3, config.seed + 1511);
        const rz = hash2D(slot * 11 + attempt, slot * 19 + attempt * 7, config.seed + 1637);
        const cx = Math.floor(12 + rx * (config.sizeX - 24));
        const cz = Math.floor(12 + rz * (config.sizeZ - 24));
        if (!isFarFromExistingLocations(cx, cz, 20)) continue;

        const site = evaluateSite(cx, cz, 9);
        if (!site) continue;
        if (placeVillageAt(cx, site.baseY + 1, cz, name)) {
          placed = true;
          break;
        }
      }

      if (!placed) {
        const fx = Math.floor(config.sizeX * (0.24 + (slot % 3) * 0.21));
        const fz = Math.floor(config.sizeZ * (0.41 + (slot % 2) * 0.24));
        const fallbackY = Math.max(config.waterLevel + 3, terrainHeightAt(fx, fz) + 1);
        placeVillageAt(fx, fallbackY, fz, name);
      }
      slot += 15;
    }

    if (!locations.some((loc) => loc.type === "castle")) {
      const fx = Math.floor(config.sizeX * 0.68);
      const fz = Math.floor(config.sizeZ * 0.34);
      const forcedY = Math.max(config.waterLevel + 4, terrainHeightAt(fx, fz) + 1);
      placeCastleAt(fx, forcedY, fz, "Королевский замок");
    }

    if (locations.length < 5) {
      const fallbackOutposts = [
        [Math.floor(config.sizeX * 0.22), Math.floor(config.sizeZ * 0.26), "Южный пост"],
        [Math.floor(config.sizeX * 0.78), Math.floor(config.sizeZ * 0.74), "Северный пост"],
      ];
      for (const [ox, oz, name] of fallbackOutposts) {
        if (!isFarFromExistingLocations(ox, oz, 13)) continue;
        const outY = Math.max(config.waterLevel + 3, terrainHeightAt(ox, oz) + 1);
        placeOutpostAt(ox, outY, oz, name);
        if (locations.length >= 5) break;
      }
    }

    if (!locations.some((loc) => loc.type === "village")) {
      const vx = Math.floor(config.sizeX * 0.52);
      const vz = Math.floor(config.sizeZ * 0.82);
      const vy = Math.max(config.waterLevel + 3, terrainHeightAt(vx, vz) + 1);
      placeVillageAt(vx, vy, vz, "Главная деревня");
    }
  }

  function generate() {
    for (let i = 0; i < totalChunks; i += 1) {
      chunks[i].fill(BLOCK.AIR);
      baseChunks[i].fill(BLOCK.AIR);
    }

    patches.clear();
    dirtyChunks.clear();
    chunkMeshes.clear();
    for (const key of Object.keys(biomeSummary)) {
      delete biomeSummary[key];
    }

    for (let x = 0; x < config.sizeX; x += 1) {
      for (let z = 0; z < config.sizeZ; z += 1) {
        const h = terrainHeightAt(x, z);
        const biome = biomeAt(x, z);
        biomeSummary[biome] = (biomeSummary[biome] ?? 0) + 1;

        for (let y = 0; y < config.sizeY; y += 1) {
          let b = BLOCK.AIR;
          if (y <= h) {
            if (y === h) {
              b = h <= config.waterLevel + 1 ? BLOCK.SAND : topBlockForBiome(biome, h);
            } else {
              b = fillerBlockForBiome(biome, h - y);
            }
          } else if (y <= config.waterLevel) {
            b = BLOCK.WATER;
          }

          setBlock(x, y, z, b, false);
        }

        const isInterior = x > 3 && z > 3 && x < config.sizeX - 4 && z < config.sizeZ - 4;
        if (h > config.waterLevel + 1 && isInterior) {
          const floraChance = fbm2D(x - 200, z + 120, config.seed + 101);

          if (biome === BIOME.DESERT) {
            if (floraChance > 0.81) {
              const cactusHeight = 2 + Math.floor(hash2D(x, z, config.seed + 77) * 3);
              for (let i = 1; i <= cactusHeight; i += 1) {
                if (h + i < config.sizeY) setBlock(x, h + i, z, BLOCK.CACTUS, false);
              }
            }
            continue;
          }

          if (biome === BIOME.TAIGA && floraChance > 0.71) {
            const trunkHeight = 5 + Math.floor(hash2D(x, z, config.seed + 55) * 4);
            for (let i = 1; i <= trunkHeight; i += 1) {
              if (h + i < config.sizeY) setBlock(x, h + i, z, BLOCK.WOOD, false);
            }

            const topY = h + trunkHeight;
            for (let ly = -4; ly <= 1; ly += 1) {
              const radius = Math.max(1, Math.floor((3 - Math.abs(ly)) * 0.85));
              for (let lx = -radius; lx <= radius; lx += 1) {
                for (let lz = -radius; lz <= radius; lz += 1) {
                  if (Math.abs(lx) + Math.abs(lz) > radius + 1) continue;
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
            continue;
          }

          if (biome === BIOME.SAVANNA && floraChance > 0.75) {
            const trunkHeight = 3 + Math.floor(hash2D(x, z, config.seed + 215) * 2);
            for (let i = 1; i <= trunkHeight; i += 1) {
              if (h + i < config.sizeY) setBlock(x, h + i, z, BLOCK.WOOD, false);
            }
            const topY = h + trunkHeight;
            for (let lx = -3; lx <= 3; lx += 1) {
              for (let lz = -3; lz <= 3; lz += 1) {
                const dist = Math.abs(lx) + Math.abs(lz);
                if (dist > 4) continue;
                const tx = x + lx;
                const tz = z + lz;
                if (!inBounds(tx, topY, tz)) continue;
                if (getBlock(tx, topY, tz) === BLOCK.AIR) {
                  setBlock(tx, topY, tz, BLOCK.LEAVES, false);
                }
                if (dist <= 2 && inBounds(tx, topY + 1, tz) && getBlock(tx, topY + 1, tz) === BLOCK.AIR) {
                  setBlock(tx, topY + 1, tz, BLOCK.LEAVES, false);
                }
              }
            }
            continue;
          }

          if (floraChance > 0.77) {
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
    }

    generateLocationsAndCastles();
    generateCloudLayer();

    for (let i = 0; i < totalChunks; i += 1) {
      baseChunks[i].set(chunks[i]);
      dirtyChunks.add(i);
    }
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

  function buildChunkMesh(chunkId) {
    const [cx, cy, cz] = chunkCoordsOfId(chunkId);
    const verts = [];
    const baseX = cx * chunkSize;
    const baseY = cy * chunkSize;
    const baseZ = cz * chunkSize;

    const mask = new Int16Array(chunkSize * chunkSize);

    function emitQuad(axis, side, slice, u0, v0, width, height, block) {
      const shade = faceShade(axis, side);
      const def = BLOCK_DEF[block];
      const r = (def.color[0] * shade) / 255;
      const g = (def.color[1] * shade) / 255;
      const b = (def.color[2] * shade) / 255;
      let faceType = 4;
      if (axis === 1) {
        faceType = side > 0 ? 0 : 1;
      } else if (axis === 0) {
        faceType = side > 0 ? 2 : 3;
      } else {
        faceType = side > 0 ? 4 : 5;
      }

      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;

      const p0 = [0, 0, 0];
      const p1 = [0, 0, 0];
      const p2 = [0, 0, 0];
      const p3 = [0, 0, 0];

      p0[axis] = slice;
      p0[u] = u0;
      p0[v] = v0;

      p1[axis] = slice;
      p1[u] = u0 + width;
      p1[v] = v0;

      p2[axis] = slice;
      p2[u] = u0 + width;
      p2[v] = v0 + height;

      p3[axis] = slice;
      p3[u] = u0;
      p3[v] = v0 + height;

      const worldPoints = [
        [baseX + p0[0], baseY + p0[1], baseZ + p0[2]],
        [baseX + p1[0], baseY + p1[1], baseZ + p1[2]],
        [baseX + p2[0], baseY + p2[1], baseZ + p2[2]],
        [baseX + p3[0], baseY + p3[1], baseZ + p3[2]],
      ];
      const pushV = (p) => {
        verts.push(p[0], p[1], p[2], r, g, b, block, faceType);
      };

      if (side > 0) {
        const [a, c, d, e] = worldPoints;
        pushV(a);
        pushV(c);
        pushV(d);
        pushV(a);
        pushV(d);
        pushV(e);
      } else {
        const [a, c, d, e] = worldPoints;
        pushV(a);
        pushV(d);
        pushV(c);
        pushV(a);
        pushV(e);
        pushV(d);
      }
    }

    function fillMask(axis, side, slice) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      let n = 0;

      for (let vv = 0; vv < chunkSize; vv += 1) {
        for (let uu = 0; uu < chunkSize; uu += 1) {
          const a = [0, 0, 0];
          const b = [0, 0, 0];

          a[axis] = side > 0 ? slice - 1 : slice;
          b[axis] = side > 0 ? slice : slice - 1;
          a[u] = uu;
          b[u] = uu;
          a[v] = vv;
          b[v] = vv;

          const current = getBlock(baseX + a[0], baseY + a[1], baseZ + a[2]);
          const neighbor = getBlock(baseX + b[0], baseY + b[1], baseZ + b[2]);

          mask[n] = shouldEmitFace(current, neighbor) ? current : 0;
          n += 1;
        }
      }
    }

    function greedyMergeMask(axis, side, slice) {
      for (let v = 0; v < chunkSize; v += 1) {
        for (let u = 0; u < chunkSize; ) {
          const idx = u + v * chunkSize;
          const block = mask[idx];
          if (block === 0) {
            u += 1;
            continue;
          }

          let width = 1;
          while (u + width < chunkSize && mask[idx + width] === block) {
            width += 1;
          }

          let height = 1;
          outer: while (v + height < chunkSize) {
            const row = idx + height * chunkSize;
            for (let x = 0; x < width; x += 1) {
              if (mask[row + x] !== block) {
                break outer;
              }
            }
            height += 1;
          }

          emitQuad(axis, side, slice, u, v, width, height, block);

          for (let yy = 0; yy < height; yy += 1) {
            const row = idx + yy * chunkSize;
            for (let xx = 0; xx < width; xx += 1) {
              mask[row + xx] = 0;
            }
          }

          u += width;
        }
      }
    }

    for (let axis = 0; axis < 3; axis += 1) {
      for (const side of [1, -1]) {
        for (let slice = 0; slice <= chunkSize; slice += 1) {
          fillMask(axis, side, slice);
          greedyMergeMask(axis, side, slice);
        }
      }
    }

    const vertexData = new Float32Array(verts);
    const vertexCount = vertexData.length / 8;

    chunkMeshVersion[chunkId] += 1;
    chunkMeshes.set(chunkId, {
      chunkId,
      version: chunkMeshVersion[chunkId],
      vertexData,
      vertexCount,
    });
    changedMeshChunks.add(chunkId);

    return chunkMeshes.get(chunkId);
  }

  function rebuildDirtyChunkMeshes(limit = Infinity) {
    let rebuilt = 0;

    for (const chunkId of [...dirtyChunks]) {
      buildChunkMesh(chunkId);
      dirtyChunks.delete(chunkId);
      rebuilt += 1;
      if (rebuilt >= limit) break;
    }

    return rebuilt;
  }

  function rebuildAllChunkMeshes() {
    for (let i = 0; i < totalChunks; i += 1) {
      dirtyChunks.add(i);
    }
    return rebuildDirtyChunkMeshes(Infinity);
  }

  function drainChangedMeshes(limit = Infinity) {
    const updates = [];

    for (const chunkId of [...changedMeshChunks]) {
      const mesh = chunkMeshes.get(chunkId);
      if (!mesh) {
        changedMeshChunks.delete(chunkId);
        continue;
      }

      // Copy buffers so callers can transfer ownership safely.
      updates.push({
        chunkId: mesh.chunkId,
        version: mesh.version,
        vertexCount: mesh.vertexCount,
        vertexData: new Float32Array(mesh.vertexData),
      });
      changedMeshChunks.delete(chunkId);

      if (updates.length >= limit) break;
    }

    return updates;
  }

  function getChunkMesh(chunkId) {
    return chunkMeshes.get(chunkId) ?? {
      chunkId,
      version: chunkMeshVersion[chunkId],
      vertexData: new Float32Array(0),
      vertexCount: 0,
    };
  }

  function getChunkIds() {
    const ids = [];
    for (let i = 0; i < totalChunks; i += 1) ids.push(i);
    return ids;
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

  function getChunkAtWorld(x, y, z) {
    const cx = Math.floor(x / chunkSize);
    const cy = Math.floor(y / chunkSize);
    const cz = Math.floor(z / chunkSize);
    if (!inChunkBounds(cx, cy, cz)) return null;
    return { cx, cy, cz, chunkId: chunkIdOf(cx, cy, cz) };
  }

  return {
    config,
    chunkSize,
    chunkCountX,
    chunkCountY,
    chunkCountZ,
    totalChunks,
    patches,
    inBounds,
    getBlock,
    setBlock,
    terrainHeightAt,
    generate,
    applyPatchObject,
    exportPatchObject,
    findSpawn,
    rebuildDirtyChunkMeshes,
    rebuildAllChunkMeshes,
    drainChangedMeshes,
    getChunkMesh,
    getChunkIds,
    getChunkAtWorld,
    chunkCoordsOfId,
    chunkIdOf,
    getLocations: () => locations.map((loc) => ({ ...loc })),
    getWorldMeta: () => ({
      chunkSize,
      chunkCountX,
      chunkCountY,
      chunkCountZ,
      totalChunks,
      sizeX: config.sizeX,
      sizeY: config.sizeY,
      sizeZ: config.sizeZ,
      biomes: { ...biomeSummary },
      locations: locations.map((loc) => ({ ...loc })),
    }),
    getBiomeAt: (x, z) => biomeAt(x, z),
    getBiomeSummary: () => ({ ...biomeSummary }),
    getDirtyChunkCount: () => dirtyChunks.size,
  };
}
