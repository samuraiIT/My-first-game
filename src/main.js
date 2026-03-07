const GAME_TITLE = "VoxelCraft Prototype";

const WORLD = {
  sizeX: 96,
  sizeY: 48,
  sizeZ: 96,
  waterLevel: 14,
  maxRayDistance: 110,
  seed: 934201,
};

const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAVES: 5,
  SAND: 6,
  WATER: 7,
};

const BLOCK_DEF = {
  [BLOCK.AIR]: { name: "Воздух", color: [0, 0, 0], solid: false, placeable: false },
  [BLOCK.GRASS]: { name: "Трава", color: [88, 168, 66], solid: true, placeable: true },
  [BLOCK.DIRT]: { name: "Земля", color: [134, 96, 66], solid: true, placeable: true },
  [BLOCK.STONE]: { name: "Камень", color: [116, 118, 124], solid: true, placeable: true },
  [BLOCK.WOOD]: { name: "Дерево", color: [146, 106, 62], solid: true, placeable: true },
  [BLOCK.LEAVES]: { name: "Листва", color: [76, 134, 72], solid: true, placeable: true },
  [BLOCK.SAND]: { name: "Песок", color: [198, 184, 118], solid: true, placeable: true },
  [BLOCK.WATER]: { name: "Вода", color: [74, 128, 192], solid: false, placeable: true },
};

const HOTBAR_BLOCKS = [
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.STONE,
  BLOCK.WOOD,
  BLOCK.LEAVES,
  BLOCK.SAND,
  BLOCK.WATER,
];

const STORAGE_KEYS = {
  patches: "voxelcraft_patches_v1",
  player: "voxelcraft_player_v1",
};

const PLAYER = {
  radius: 0.32,
  height: 1.8,
  eyeHeight: 1.62,
  gravity: -24,
  jumpVel: 8.8,
  speed: 4.7,
  sprintSpeed: 7.1,
  airControl: 0.22,
  friction: 13,
};

const RENDER = {
  internalWidth: 240,
  internalHeight: 135,
  fovDeg: 73,
};

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
const backBuffer = document.createElement("canvas");
backBuffer.width = RENDER.internalWidth;
backBuffer.height = RENDER.internalHeight;
const backCtx = backBuffer.getContext("2d", { alpha: false });
const statusText = document.getElementById("statusText");
const targetInfo = document.getElementById("targetInfo");
const hotbarRoot = document.getElementById("hotbar");

document.title = GAME_TITLE;

const imageData = backCtx.createImageData(RENDER.internalWidth, RENDER.internalHeight);

const worldVolume = WORLD.sizeX * WORLD.sizeY * WORLD.sizeZ;
const world = new Uint8Array(worldVolume);
let baseWorld = new Uint8Array(worldVolume);
const patches = new Map();

const input = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  sprint: false,
  place: false,
  break: false,
};

const camera = {
  x: WORLD.sizeX * 0.5,
  y: WORLD.sizeY + 4,
  z: WORLD.sizeZ * 0.5,
  yaw: Math.PI,
  pitch: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  grounded: false,
};

let selectedHotbar = 0;
let selectedBlock = HOTBAR_BLOCKS[selectedHotbar];
let lastFrame = performance.now();
let dayTime = 0.28;
let breakCooldown = 0;
let placeCooldown = 0;
let fpsCounter = 0;
let fpsTime = 0;
let fpsDisplay = 0;

const scratch = {
  forward: [0, 0, 0],
  right: [0, 0, 0],
  up: [0, 0, 0],
};

const targetResult = {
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

function indexOf(x, y, z) {
  return x + z * WORLD.sizeX + y * WORLD.sizeX * WORLD.sizeZ;
}

function inBounds(x, y, z) {
  return x >= 0 && x < WORLD.sizeX && y >= 0 && y < WORLD.sizeY && z >= 0 && z < WORLD.sizeZ;
}

function getBlock(x, y, z) {
  if (!inBounds(x, y, z)) return BLOCK.AIR;
  return world[indexOf(x, y, z)];
}

function setBlock(x, y, z, block, updatePatch = true) {
  if (!inBounds(x, y, z)) return false;
  const idx = indexOf(x, y, z);
  world[idx] = block;

  if (updatePatch) {
    const key = `${x},${y},${z}`;
    const base = baseWorld[idx];
    if (base === block) {
      patches.delete(key);
    } else {
      patches.set(key, block);
    }
  }

  return true;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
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

function terrainHeightAt(x, z) {
  const ridge = Math.abs(fbm2D(x + 400, z - 311, WORLD.seed + 19) * 2 - 1);
  const plains = fbm2D(x, z, WORLD.seed);
  const hills = fbm2D(x + 900, z + 202, WORLD.seed + 7);
  const blended = plains * 0.58 + hills * 0.32 + (1 - ridge) * 0.1;
  return Math.floor(9 + blended * 19);
}

function generateWorld() {
  world.fill(BLOCK.AIR);

  for (let x = 0; x < WORLD.sizeX; x += 1) {
    for (let z = 0; z < WORLD.sizeZ; z += 1) {
      const h = terrainHeightAt(x, z);

      for (let y = 0; y < WORLD.sizeY; y += 1) {
        let b = BLOCK.AIR;
        if (y <= h) {
          if (y === h) {
            b = h <= WORLD.waterLevel + 1 ? BLOCK.SAND : BLOCK.GRASS;
          } else if (y > h - 3) {
            b = BLOCK.DIRT;
          } else {
            b = BLOCK.STONE;
          }
        } else if (y <= WORLD.waterLevel) {
          b = BLOCK.WATER;
        }
        world[indexOf(x, y, z)] = b;
      }

      const treeChance = fbm2D(x - 200, z + 120, WORLD.seed + 101);
      if (h > WORLD.waterLevel + 1 && treeChance > 0.77 && x > 3 && z > 3 && x < WORLD.sizeX - 4 && z < WORLD.sizeZ - 4) {
        const trunkHeight = 4 + Math.floor(hash2D(x, z, WORLD.seed + 55) * 3);
        for (let i = 1; i <= trunkHeight; i += 1) {
          if (h + i < WORLD.sizeY) setBlock(x, h + i, z, BLOCK.WOOD, false);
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

  baseWorld = world.slice();
}

function applyStoredPatches() {
  patches.clear();
  const raw = localStorage.getItem(STORAGE_KEYS.patches);
  if (!raw) return;

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;

    for (const [key, value] of Object.entries(parsed)) {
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
  } catch {
    console.warn("Cannot parse saved world patches");
  }
}

function savePatches() {
  const obj = Object.fromEntries(patches.entries());
  localStorage.setItem(STORAGE_KEYS.patches, JSON.stringify(obj));
}

function findSpawn() {
  const startX = Math.floor(WORLD.sizeX * 0.5);
  const startZ = Math.floor(WORLD.sizeZ * 0.5);
  let best = null;

  for (let r = 0; r < 25; r += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      for (let dz = -r; dz <= r; dz += 1) {
        const x = startX + dx;
        const z = startZ + dz;
        if (!inBounds(x, 1, z)) continue;

        for (let y = WORLD.sizeY - 2; y >= 1; y -= 1) {
          const here = getBlock(x, y, z);
          const above = getBlock(x, y + 1, z);
          const above2 = getBlock(x, y + 2, z);
          if (BLOCK_DEF[here].solid && above === BLOCK.AIR && above2 === BLOCK.AIR) {
            best = { x: x + 0.5, y: y + 1.01, z: z + 0.5 };
            break;
          }
        }

        if (best) return best;
      }
    }
  }

  return { x: WORLD.sizeX * 0.5, y: WORLD.waterLevel + 3, z: WORLD.sizeZ * 0.5 };
}

function loadPlayerState() {
  const spawn = findSpawn();
  camera.x = spawn.x;
  camera.y = spawn.y;
  camera.z = spawn.z;
  camera.yaw = Math.PI;
  camera.pitch = 0;

  const raw = localStorage.getItem(STORAGE_KEYS.player);
  if (!raw) return;

  try {
    const p = JSON.parse(raw);
    if (typeof p !== "object" || !p) return;
    if (Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) {
      camera.x = clamp(p.x, 1, WORLD.sizeX - 1);
      camera.y = clamp(p.y, 1, WORLD.sizeY - 1);
      camera.z = clamp(p.z, 1, WORLD.sizeZ - 1);
    }
    if (Number.isFinite(p.yaw)) camera.yaw = p.yaw;
    if (Number.isFinite(p.pitch)) camera.pitch = clamp(p.pitch, -1.55, 1.55);
  } catch {
    console.warn("Cannot parse saved player state");
  }
}

function savePlayerState() {
  localStorage.setItem(
    STORAGE_KEYS.player,
    JSON.stringify({
      x: camera.x,
      y: camera.y,
      z: camera.z,
      yaw: camera.yaw,
      pitch: camera.pitch,
    }),
  );
}

function isSolidBlock(block) {
  return BLOCK_DEF[block].solid;
}

function collidesAt(px, py, pz) {
  const minX = Math.floor(px - PLAYER.radius);
  const maxX = Math.floor(px + PLAYER.radius);
  const minY = Math.floor(py);
  const maxY = Math.floor(py + PLAYER.height - 0.001);
  const minZ = Math.floor(pz - PLAYER.radius);
  const maxZ = Math.floor(pz + PLAYER.radius);

  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const block = getBlock(x, y, z);
        if (isSolidBlock(block)) return true;
      }
    }
  }

  return false;
}

function intersectsPlayerBox(x, y, z) {
  const bMinX = x;
  const bMaxX = x + 1;
  const bMinY = y;
  const bMaxY = y + 1;
  const bMinZ = z;
  const bMaxZ = z + 1;

  const pMinX = camera.x - PLAYER.radius;
  const pMaxX = camera.x + PLAYER.radius;
  const pMinY = camera.y;
  const pMaxY = camera.y + PLAYER.height;
  const pMinZ = camera.z - PLAYER.radius;
  const pMaxZ = camera.z + PLAYER.radius;

  return pMinX < bMaxX && pMaxX > bMinX && pMinY < bMaxY && pMaxY > bMinY && pMinZ < bMaxZ && pMaxZ > bMinZ;
}

function moveWithCollision(delta, axis) {
  if (delta === 0) return;

  const steps = Math.ceil(Math.abs(delta) / 0.045);
  const step = delta / steps;

  for (let i = 0; i < steps; i += 1) {
    if (axis === "x") camera.x += step;
    if (axis === "y") camera.y += step;
    if (axis === "z") camera.z += step;

    if (collidesAt(camera.x, camera.y, camera.z)) {
      if (axis === "x") {
        camera.x -= step;
        camera.vx = 0;
      }
      if (axis === "y") {
        camera.y -= step;
        if (step < 0) camera.grounded = true;
        camera.vy = 0;
      }
      if (axis === "z") {
        camera.z -= step;
        camera.vz = 0;
      }
      break;
    }
  }
}

function updatePlayer(dt) {
  const yawSin = Math.sin(camera.yaw);
  const yawCos = Math.cos(camera.yaw);

  let wishX = 0;
  let wishZ = 0;

  if (input.forward) {
    wishX += yawSin;
    wishZ += yawCos;
  }
  if (input.backward) {
    wishX -= yawSin;
    wishZ -= yawCos;
  }
  if (input.left) {
    wishX += yawCos;
    wishZ -= yawSin;
  }
  if (input.right) {
    wishX -= yawCos;
    wishZ += yawSin;
  }

  const wishMag = Math.hypot(wishX, wishZ);
  if (wishMag > 0.0001) {
    wishX /= wishMag;
    wishZ /= wishMag;
  }

  const targetSpeed = input.sprint ? PLAYER.sprintSpeed : PLAYER.speed;
  const targetVx = wishX * targetSpeed;
  const targetVz = wishZ * targetSpeed;

  const accel = camera.grounded ? PLAYER.friction : PLAYER.airControl;
  const blend = clamp(accel * dt, 0, 1);

  camera.vx = lerp(camera.vx, targetVx, blend);
  camera.vz = lerp(camera.vz, targetVz, blend);

  if (camera.grounded && input.jump) {
    camera.vy = PLAYER.jumpVel;
    camera.grounded = false;
  }

  camera.vy += PLAYER.gravity * dt;
  camera.vy = Math.max(camera.vy, -50);

  moveWithCollision(camera.vx * dt, "x");
  moveWithCollision(camera.vz * dt, "z");

  camera.grounded = false;
  moveWithCollision(camera.vy * dt, "y");

  camera.x = clamp(camera.x, PLAYER.radius + 1, WORLD.sizeX - PLAYER.radius - 1);
  camera.z = clamp(camera.z, PLAYER.radius + 1, WORLD.sizeZ - PLAYER.radius - 1);
  camera.y = clamp(camera.y, 1, WORLD.sizeY - PLAYER.height - 0.001);
}

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-9) return;
  v[0] /= len;
  v[1] /= len;
  v[2] /= len;
}

function cross(a, b, out) {
  out[0] = a[1] * b[2] - a[2] * b[1];
  out[1] = a[2] * b[0] - a[0] * b[2];
  out[2] = a[0] * b[1] - a[1] * b[0];
}

function updateCameraBasis() {
  const cosPitch = Math.cos(camera.pitch);
  scratch.forward[0] = Math.sin(camera.yaw) * cosPitch;
  scratch.forward[1] = Math.sin(camera.pitch);
  scratch.forward[2] = Math.cos(camera.yaw) * cosPitch;
  normalize(scratch.forward);

  scratch.right[0] = Math.sin(camera.yaw - Math.PI * 0.5);
  scratch.right[1] = 0;
  scratch.right[2] = Math.cos(camera.yaw - Math.PI * 0.5);
  normalize(scratch.right);

  cross(scratch.right, scratch.forward, scratch.up);
  normalize(scratch.up);
}

function raycast(originX, originY, originZ, dirX, dirY, dirZ, maxDist, out, ignoreWater = false) {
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

  for (let i = 0; i < 220; i += 1) {
    if (traveled > maxDist) break;

    if (inBounds(x, y, z)) {
      const b = getBlock(x, y, z);
      if (b !== BLOCK.AIR && (!ignoreWater || b !== BLOCK.WATER)) {
        out.hit = true;
        out.x = x;
        out.y = y;
        out.z = z;
        out.nx = nx;
        out.ny = ny;
        out.nz = nz;
        out.block = b;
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

    if (x < -2 || y < -2 || z < -2 || x > WORLD.sizeX + 1 || y > WORLD.sizeY + 1 || z > WORLD.sizeZ + 1) {
      break;
    }
  }

  out.hit = false;
  return false;
}

function faceShade(nx, ny, nz) {
  if (ny > 0) return 1.08;
  if (ny < 0) return 0.55;
  if (nx !== 0) return 0.83;
  if (nz !== 0) return 0.76;
  return 0.8;
}

function textureFactor(block, hitX, hitY, hitZ, nx, ny, nz) {
  let u = 0;
  let v = 0;

  if (Math.abs(nx) === 1) {
    u = hitZ;
    v = hitY;
  } else if (Math.abs(nz) === 1) {
    u = hitX;
    v = hitY;
  } else {
    u = hitX;
    v = hitZ;
  }

  const uu = Math.floor(u * 4);
  const vv = Math.floor(v * 4);
  const checker = (uu + vv) & 1;

  let base = checker ? 0.9 : 1.05;
  if (block === BLOCK.GRASS && ny <= 0) base *= 0.88;
  if (block === BLOCK.WATER) {
    const wave = Math.sin((u + v + dayTime * 300) * 0.55) * 0.05;
    base = 0.88 + wave;
  }
  return base;
}

function skyColor(dirY) {
  const daylight = 0.5 + 0.5 * Math.sin(dayTime * Math.PI * 2);
  const warm = clamp(Math.sin((dayTime - 0.22) * Math.PI * 2) * 0.6 + 0.4, 0, 1);
  const topR = lerp(18, 112, daylight) + warm * 24;
  const topG = lerp(24, 175, daylight) + warm * 18;
  const topB = lerp(44, 255, daylight);

  const lowR = lerp(8, 182, daylight) + warm * 32;
  const lowG = lerp(12, 214, daylight) + warm * 20;
  const lowB = lerp(24, 255, daylight);

  const t = clamp((dirY + 0.25) * 0.85, 0, 1);
  return [
    Math.floor(lerp(lowR, topR, t)),
    Math.floor(lerp(lowG, topG, t)),
    Math.floor(lerp(lowB, topB, t)),
  ];
}

function render() {
  updateCameraBasis();

  const data = imageData.data;
  const w = RENDER.internalWidth;
  const h = RENDER.internalHeight;
  const fovScale = Math.tan((RENDER.fovDeg * Math.PI) / 360);
  const aspect = w / h;

  const eyeX = camera.x;
  const eyeY = camera.y + PLAYER.eyeHeight;
  const eyeZ = camera.z;

  let ptr = 0;
  for (let py = 0; py < h; py += 1) {
    const sy = (1 - (py + 0.5) / h * 2) * fovScale;

    for (let px = 0; px < w; px += 1) {
      const sx = ((px + 0.5) / w * 2 - 1) * aspect * fovScale;

      let dirX = scratch.forward[0] + scratch.right[0] * sx + scratch.up[0] * sy;
      let dirY = scratch.forward[1] + scratch.right[1] * sx + scratch.up[1] * sy;
      let dirZ = scratch.forward[2] + scratch.right[2] * sx + scratch.up[2] * sy;

      const invLen = 1 / Math.hypot(dirX, dirY, dirZ);
      dirX *= invLen;
      dirY *= invLen;
      dirZ *= invLen;

      if (raycast(eyeX, eyeY, eyeZ, dirX, dirY, dirZ, WORLD.maxRayDistance, targetResult)) {
        const blockDef = BLOCK_DEF[targetResult.block];

        const hitX = eyeX + dirX * targetResult.distance;
        const hitY = eyeY + dirY * targetResult.distance;
        const hitZ = eyeZ + dirZ * targetResult.distance;

        const shade = faceShade(targetResult.nx, targetResult.ny, targetResult.nz);
        const tex = textureFactor(targetResult.block, hitX, hitY, hitZ, targetResult.nx, targetResult.ny, targetResult.nz);
        const light = shade * tex;

        const fogFactor = clamp((targetResult.distance / WORLD.maxRayDistance) ** 1.18, 0, 1);
        const sky = skyColor(dirY);

        const r = Math.floor(lerp(blockDef.color[0] * light, sky[0], fogFactor * 0.82));
        const g = Math.floor(lerp(blockDef.color[1] * light, sky[1], fogFactor * 0.82));
        const b = Math.floor(lerp(blockDef.color[2] * light, sky[2], fogFactor * 0.82));

        data[ptr] = clamp(r, 0, 255);
        data[ptr + 1] = clamp(g, 0, 255);
        data[ptr + 2] = clamp(b, 0, 255);
        data[ptr + 3] = 255;
      } else {
        const sky = skyColor(dirY);
        data[ptr] = sky[0];
        data[ptr + 1] = sky[1];
        data[ptr + 2] = sky[2];
        data[ptr + 3] = 255;
      }

      ptr += 4;
    }
  }

  ctx.imageSmoothingEnabled = false;
  backCtx.putImageData(imageData, 0, 0);
  ctx.drawImage(backBuffer, 0, 0, w, h, 0, 0, canvas.width, canvas.height);
}

function getTargetBlock() {
  const eyeX = camera.x;
  const eyeY = camera.y + PLAYER.eyeHeight;
  const eyeZ = camera.z;

  updateCameraBasis();
  raycast(
    eyeX,
    eyeY,
    eyeZ,
    scratch.forward[0],
    scratch.forward[1],
    scratch.forward[2],
    8,
    targetResult,
    true,
  );

  if (!targetResult.hit) {
    targetInfo.textContent = `Блок: --- | FPS: ${fpsDisplay}`;
    return null;
  }

  const def = BLOCK_DEF[targetResult.block];
  targetInfo.textContent = `Блок: ${def.name} (${targetResult.x}, ${targetResult.y}, ${targetResult.z}) | FPS: ${fpsDisplay}`;
  return targetResult;
}

function tryBreakBlock(target) {
  if (!target || !target.hit) return;
  if (target.block === BLOCK.AIR) return;

  setBlock(target.x, target.y, target.z, BLOCK.AIR, true);
  savePatches();
}

function tryPlaceBlock(target) {
  if (!target || !target.hit) return;

  const px = target.x + target.nx;
  const py = target.y + target.ny;
  const pz = target.z + target.nz;

  if (!inBounds(px, py, pz)) return;
  if (getBlock(px, py, pz) !== BLOCK.AIR && getBlock(px, py, pz) !== BLOCK.WATER) return;
  if (intersectsPlayerBox(px, py, pz)) return;

  setBlock(px, py, pz, selectedBlock, true);
  savePatches();
}

function buildHotbarUI() {
  hotbarRoot.innerHTML = "";

  HOTBAR_BLOCKS.forEach((blockId, idx) => {
    const slot = document.createElement("div");
    slot.className = "hotbar-slot";
    if (idx === selectedHotbar) slot.classList.add("active");

    const colorSwatch = document.createElement("span");
    colorSwatch.className = "hotbar-color";
    const c = BLOCK_DEF[blockId].color;
    colorSwatch.style.background = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

    const label = document.createElement("span");
    label.textContent = `${idx + 1} ${BLOCK_DEF[blockId].name}`;

    slot.append(colorSwatch, label);
    hotbarRoot.append(slot);
  });
}

function selectHotbar(index) {
  selectedHotbar = clamp(index, 0, HOTBAR_BLOCKS.length - 1);
  selectedBlock = HOTBAR_BLOCKS[selectedHotbar];
  buildHotbarUI();
}

function onResize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

function lockPointer() {
  if (document.pointerLockElement !== canvas) {
    canvas.requestPointerLock();
  }
}

function setupInput() {
  window.addEventListener("keydown", (event) => {
    const { code, key } = event;

    if (key >= "1" && key <= "7") {
      selectHotbar(Number(key) - 1);
    }

    if (code === "KeyW") input.forward = true;
    if (code === "KeyS") input.backward = true;
    if (code === "KeyA") input.left = true;
    if (code === "KeyD") input.right = true;
    if (code === "Space") input.jump = true;
    if (code === "ShiftLeft" || code === "ShiftRight") input.sprint = true;
  });

  window.addEventListener("keyup", (event) => {
    const { code } = event;
    if (code === "KeyW") input.forward = false;
    if (code === "KeyS") input.backward = false;
    if (code === "KeyA") input.left = false;
    if (code === "KeyD") input.right = false;
    if (code === "Space") input.jump = false;
    if (code === "ShiftLeft" || code === "ShiftRight") input.sprint = false;
  });

  canvas.addEventListener("mousedown", (event) => {
    lockPointer();
    if (event.button === 0) input.break = true;
    if (event.button === 2) input.place = true;
  });

  window.addEventListener("mouseup", (event) => {
    if (event.button === 0) input.break = false;
    if (event.button === 2) input.place = false;
  });

  window.addEventListener("mousemove", (event) => {
    if (document.pointerLockElement !== canvas) return;
    const sensitivity = 0.0023;
    camera.yaw -= event.movementX * sensitivity;
    camera.pitch -= event.movementY * sensitivity;
    camera.pitch = clamp(camera.pitch, -1.54, 1.54);
  });

  window.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement === canvas) {
      statusText.textContent = "Управление активно";
    } else {
      statusText.textContent = "Нажми на экран для захвата мыши";
    }
  });

  window.addEventListener("beforeunload", () => {
    savePatches();
    savePlayerState();
  });
}

function tick(now) {
  const delta = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  fpsCounter += 1;
  fpsTime += delta;
  if (fpsTime >= 0.35) {
    fpsDisplay = Math.round(fpsCounter / fpsTime);
    fpsCounter = 0;
    fpsTime = 0;
  }

  dayTime += delta * 0.01;
  if (dayTime > 1) dayTime -= 1;

  updatePlayer(delta);

  const target = getTargetBlock();

  breakCooldown -= delta;
  placeCooldown -= delta;

  if (input.break && breakCooldown <= 0) {
    tryBreakBlock(target);
    breakCooldown = 0.12;
  }

  if (input.place && placeCooldown <= 0) {
    tryPlaceBlock(target);
    placeCooldown = 0.14;
  }

  render();

  requestAnimationFrame(tick);
}

function boot() {
  onResize();
  window.addEventListener("resize", onResize);

  generateWorld();
  applyStoredPatches();
  loadPlayerState();
  buildHotbarUI();
  setupInput();

  statusText.textContent = "Нажми на экран для старта";
  requestAnimationFrame((t) => {
    lastFrame = t;
    requestAnimationFrame(tick);
  });
}

boot();
