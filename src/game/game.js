import {
  BLOCK,
  BLOCK_DEF,
  GAME_TITLE,
  HOTBAR_BLOCKS,
  PLAYER,
  RENDER,
  WORLD,
} from "./constants.js";
import { raycastVoxel } from "./raycast.js";
import { loadPatchObject, loadPlayerState, savePatchObject, savePlayerState } from "./storage.js";
import { createWorldState } from "./world.js";

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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

function faceShade(nx, ny, nz) {
  if (ny > 0) return 1.08;
  if (ny < 0) return 0.55;
  if (nx !== 0) return 0.83;
  if (nz !== 0) return 0.76;
  return 0.8;
}

function textureFactor(block, hitX, hitY, hitZ, nx, ny, nz, dayTime) {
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

function skyColor(dirY, dayTime) {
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

export function createGame(doc = document, win = window) {
  const canvas = doc.getElementById("gameCanvas");
  const statusText = doc.getElementById("statusText");
  const targetInfo = doc.getElementById("targetInfo");
  const hotbarRoot = doc.getElementById("hotbar");

  if (!canvas || !statusText || !targetInfo || !hotbarRoot) {
    throw new Error("Game DOM nodes not found");
  }

  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  const backBuffer = doc.createElement("canvas");
  backBuffer.width = RENDER.internalWidth;
  backBuffer.height = RENDER.internalHeight;
  const backCtx = backBuffer.getContext("2d", { alpha: false });

  if (!ctx || !backCtx) {
    throw new Error("Canvas context is unavailable");
  }

  doc.title = GAME_TITLE;

  const imageData = backCtx.createImageData(RENDER.internalWidth, RENDER.internalHeight);
  const world = createWorldState();
  world.generate();
  world.applyPatchObject(loadPatchObject());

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

  const rayHit = {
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

  const targetHit = {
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
          const block = world.getBlock(x, y, z);
          if (BLOCK_DEF[block].solid) return true;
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

  function saveWorld() {
    savePatchObject(world.exportPatchObject());
  }

  function savePlayer() {
    savePlayerState({
      x: camera.x,
      y: camera.y,
      z: camera.z,
      yaw: camera.yaw,
      pitch: camera.pitch,
    });
  }

  function buildHotbarUI() {
    hotbarRoot.innerHTML = "";

    HOTBAR_BLOCKS.forEach((blockId, idx) => {
      const slot = doc.createElement("div");
      slot.className = "hotbar-slot";
      if (idx === selectedHotbar) slot.classList.add("active");

      const colorSwatch = doc.createElement("span");
      colorSwatch.className = "hotbar-color";
      const c = BLOCK_DEF[blockId].color;
      colorSwatch.style.background = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

      const label = doc.createElement("span");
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
    canvas.width = win.innerWidth;
    canvas.height = win.innerHeight;
  }

  function getTargetBlock() {
    updateCameraBasis();

    raycastVoxel(
      world,
      camera.x,
      camera.y + PLAYER.eyeHeight,
      camera.z,
      scratch.forward[0],
      scratch.forward[1],
      scratch.forward[2],
      8,
      targetHit,
      true,
    );

    if (!targetHit.hit) {
      targetInfo.textContent = `Блок: --- | FPS: ${fpsDisplay}`;
      return null;
    }

    const def = BLOCK_DEF[targetHit.block];
    targetInfo.textContent = `Блок: ${def.name} (${targetHit.x}, ${targetHit.y}, ${targetHit.z}) | FPS: ${fpsDisplay}`;

    return targetHit;
  }

  function tryBreakBlock(target) {
    if (!target || !target.hit) return;
    if (target.block === BLOCK.AIR) return;

    world.setBlock(target.x, target.y, target.z, BLOCK.AIR, true);
    saveWorld();
  }

  function tryPlaceBlock(target) {
    if (!target || !target.hit) return;

    const px = target.x + target.nx;
    const py = target.y + target.ny;
    const pz = target.z + target.nz;

    if (!world.inBounds(px, py, pz)) return;

    const current = world.getBlock(px, py, pz);
    if (current !== BLOCK.AIR && current !== BLOCK.WATER) return;

    if (intersectsPlayerBox(px, py, pz)) return;

    world.setBlock(px, py, pz, selectedBlock, true);
    saveWorld();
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
      const sy = (1 - ((py + 0.5) / h) * 2) * fovScale;

      for (let px = 0; px < w; px += 1) {
        const sx = (((px + 0.5) / w) * 2 - 1) * aspect * fovScale;

        let dirX = scratch.forward[0] + scratch.right[0] * sx + scratch.up[0] * sy;
        let dirY = scratch.forward[1] + scratch.right[1] * sx + scratch.up[1] * sy;
        let dirZ = scratch.forward[2] + scratch.right[2] * sx + scratch.up[2] * sy;

        const invLen = 1 / Math.hypot(dirX, dirY, dirZ);
        dirX *= invLen;
        dirY *= invLen;
        dirZ *= invLen;

        if (raycastVoxel(world, eyeX, eyeY, eyeZ, dirX, dirY, dirZ, WORLD.maxRayDistance, rayHit, false)) {
          const blockDef = BLOCK_DEF[rayHit.block];

          const hitX = eyeX + dirX * rayHit.distance;
          const hitY = eyeY + dirY * rayHit.distance;
          const hitZ = eyeZ + dirZ * rayHit.distance;

          const shade = faceShade(rayHit.nx, rayHit.ny, rayHit.nz);
          const tex = textureFactor(rayHit.block, hitX, hitY, hitZ, rayHit.nx, rayHit.ny, rayHit.nz, dayTime);
          const light = shade * tex;

          const fogFactor = clamp((rayHit.distance / WORLD.maxRayDistance) ** 1.18, 0, 1);
          const sky = skyColor(dirY, dayTime);

          const r = Math.floor(lerp(blockDef.color[0] * light, sky[0], fogFactor * 0.82));
          const g = Math.floor(lerp(blockDef.color[1] * light, sky[1], fogFactor * 0.82));
          const b = Math.floor(lerp(blockDef.color[2] * light, sky[2], fogFactor * 0.82));

          data[ptr] = clamp(r, 0, 255);
          data[ptr + 1] = clamp(g, 0, 255);
          data[ptr + 2] = clamp(b, 0, 255);
          data[ptr + 3] = 255;
        } else {
          const sky = skyColor(dirY, dayTime);
          data[ptr] = sky[0];
          data[ptr + 1] = sky[1];
          data[ptr + 2] = sky[2];
          data[ptr + 3] = 255;
        }

        ptr += 4;
      }
    }

    backCtx.putImageData(imageData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(backBuffer, 0, 0, w, h, 0, 0, canvas.width, canvas.height);
  }

  function setupInput() {
    win.addEventListener("keydown", (event) => {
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

    win.addEventListener("keyup", (event) => {
      const { code } = event;

      if (code === "KeyW") input.forward = false;
      if (code === "KeyS") input.backward = false;
      if (code === "KeyA") input.left = false;
      if (code === "KeyD") input.right = false;
      if (code === "Space") input.jump = false;
      if (code === "ShiftLeft" || code === "ShiftRight") input.sprint = false;
    });

    canvas.addEventListener("mousedown", (event) => {
      if (doc.pointerLockElement !== canvas) {
        canvas.requestPointerLock();
      }

      if (event.button === 0) input.break = true;
      if (event.button === 2) input.place = true;
    });

    win.addEventListener("mouseup", (event) => {
      if (event.button === 0) input.break = false;
      if (event.button === 2) input.place = false;
    });

    win.addEventListener("mousemove", (event) => {
      if (doc.pointerLockElement !== canvas) return;

      const sensitivity = 0.0023;
      camera.yaw -= event.movementX * sensitivity;
      camera.pitch -= event.movementY * sensitivity;
      camera.pitch = clamp(camera.pitch, -1.54, 1.54);
    });

    win.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });

    doc.addEventListener("pointerlockchange", () => {
      statusText.textContent =
        doc.pointerLockElement === canvas ? "Управление активно" : "Нажми на экран для захвата мыши";
    });

    win.addEventListener("beforeunload", () => {
      saveWorld();
      savePlayer();
    });
  }

  function loadInitialPlayerState() {
    const spawn = world.findSpawn();
    camera.x = spawn.x;
    camera.y = spawn.y;
    camera.z = spawn.z;

    const saved = loadPlayerState();
    if (!saved) return;

    camera.x = clamp(saved.x, 1, WORLD.sizeX - 1);
    camera.y = clamp(saved.y, 1, WORLD.sizeY - 1);
    camera.z = clamp(saved.z, 1, WORLD.sizeZ - 1);
    camera.yaw = saved.yaw;
    camera.pitch = clamp(saved.pitch, -1.54, 1.54);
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

  function start() {
    onResize();
    win.addEventListener("resize", onResize);

    loadInitialPlayerState();
    buildHotbarUI();
    setupInput();

    statusText.textContent = "Нажми на экран для старта";
    requestAnimationFrame((t) => {
      lastFrame = t;
      requestAnimationFrame(tick);
    });
  }

  return { start, world, camera };
}
