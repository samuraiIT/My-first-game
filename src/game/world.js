import { BLOCK, BLOCK_DEF, WORLD } from "./constants.js";

function faceShade(axis, side) {
  if (axis === 1) return side > 0 ? 1.08 : 0.55;
  if (axis === 0) return 0.83;
  return 0.76;
}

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

function shouldEmitFace(block, neighbor) {
  if (block === BLOCK.AIR) return false;
  if (block === BLOCK.WATER) {
    return neighbor === BLOCK.AIR;
  }

  if (neighbor === BLOCK.AIR) return true;
  if (neighbor === BLOCK.WATER) return true;
  return false;
}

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

  function generate() {
    for (let i = 0; i < totalChunks; i += 1) {
      chunks[i].fill(BLOCK.AIR);
      baseChunks[i].fill(BLOCK.AIR);
    }

    patches.clear();
    dirtyChunks.clear();
    chunkMeshes.clear();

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

          setBlock(x, y, z, b, false);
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

      if (side > 0) {
        const [a, c, d, e] = worldPoints;
        verts.push(
          a[0], a[1], a[2], r, g, b,
          c[0], c[1], c[2], r, g, b,
          d[0], d[1], d[2], r, g, b,
          a[0], a[1], a[2], r, g, b,
          d[0], d[1], d[2], r, g, b,
          e[0], e[1], e[2], r, g, b,
        );
      } else {
        const [a, c, d, e] = worldPoints;
        verts.push(
          a[0], a[1], a[2], r, g, b,
          d[0], d[1], d[2], r, g, b,
          c[0], c[1], c[2], r, g, b,
          a[0], a[1], a[2], r, g, b,
          e[0], e[1], e[2], r, g, b,
          d[0], d[1], d[2], r, g, b,
        );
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
    const vertexCount = vertexData.length / 6;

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
    getWorldMeta: () => ({
      chunkSize,
      chunkCountX,
      chunkCountY,
      chunkCountZ,
      totalChunks,
      sizeX: config.sizeX,
      sizeY: config.sizeY,
      sizeZ: config.sizeZ,
    }),
    getDirtyChunkCount: () => dirtyChunks.size,
  };
}
