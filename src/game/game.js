import { BLOCK_DEF, GAME_TITLE, HOTBAR_BLOCKS, PLAYER } from "./constants.js";
import { createServerConnection } from "./serverConnection.js";
import { createWebGLRenderer } from "./webglRenderer.js";

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createGame(doc = document, win = window) {
  const canvas = doc.getElementById("gameCanvas");
  const statusText = doc.getElementById("statusText");
  const targetInfo = doc.getElementById("targetInfo");
  const hotbarRoot = doc.getElementById("hotbar");
  const inventoryText = doc.getElementById("inventoryText");
  const craftText = doc.getElementById("craftText");

  if (!canvas || !statusText || !targetInfo || !hotbarRoot || !inventoryText || !craftText) {
    throw new Error("Game DOM nodes not found");
  }

  doc.title = GAME_TITLE;

  const renderer = createWebGLRenderer(canvas);

  let snapshot = null;
  let renderCamera = null;
  let selectedHotbar = 0;
  let yaw = 0;
  let pitch = 0;

  const input = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
    breaking: false,
    placing: false,
  };

  let lastFrame = performance.now();
  let fpsCounter = 0;
  let fpsTime = 0;
  let fpsDisplay = 0;
  let lastHotbarSignature = "";

  function hotbarSignature(state) {
    const inv = state.inventory;
    return HOTBAR_BLOCKS.map((id, idx) => `${idx}:${inv[id] ?? 0}`).join("|") + `|sel:${selectedHotbar}`;
  }

  function buildHotbarUI(state) {
    hotbarRoot.innerHTML = "";

    HOTBAR_BLOCKS.forEach((blockId, idx) => {
      const slot = doc.createElement("div");
      slot.className = "hotbar-slot";
      if (idx === selectedHotbar) slot.classList.add("active");

      const colorSwatch = doc.createElement("span");
      colorSwatch.className = "hotbar-color";
      const c = BLOCK_DEF[blockId].color;
      colorSwatch.style.background = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

      const count = state.inventory[blockId] ?? 0;
      const label = doc.createElement("span");
      label.textContent = `${idx + 1} ${BLOCK_DEF[blockId].name} (${count})`;

      slot.append(colorSwatch, label);
      hotbarRoot.append(slot);
    });

    lastHotbarSignature = hotbarSignature(state);
  }

  function updateHud(state) {
    if (state.target.hit) {
      const blockName = BLOCK_DEF[state.target.block].name;
      targetInfo.textContent = `Блок: ${blockName} (${state.target.x}, ${state.target.y}, ${state.target.z}) | FPS: ${fpsDisplay} | MeshQ: ${state.meshQueue}`;
    } else {
      targetInfo.textContent = `Блок: --- | FPS: ${fpsDisplay} | MeshQ: ${state.meshQueue}`;
    }

    const inventoryEntries = Object.entries(state.inventory)
      .filter(([, qty]) => qty > 0)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .slice(0, 6)
      .map(([id, qty]) => `${BLOCK_DEF[Number(id)]?.name ?? id}:${qty}`)
      .join(" | ");

    inventoryText.textContent = `Инвентарь: ${inventoryEntries || "пусто"}`;

    const recipeHints = state.recipes.map((r) => `${r.id}: ${r.in} -> ${r.out}`).join(" | ");
    const prefix = state.craftMessage ? `${state.craftMessage}. ` : "";
    craftText.textContent = `${prefix}Крафт: Z/X/C. ${recipeHints}`;

    const signature = hotbarSignature(state);
    if (signature !== lastHotbarSignature) {
      buildHotbarUI(state);
    }
  }

  function onResize() {
    renderer.resize(win.innerWidth, win.innerHeight, win.devicePixelRatio || 1);
  }

  function lockPointer() {
    if (doc.pointerLockElement !== canvas) {
      canvas.requestPointerLock();
    }
  }

  const connection = createServerConnection({
    win,
    onInit({ snapshot: initSnapshot, worldMeta, meshUpdates }) {
      snapshot = initSnapshot;
      selectedHotbar = snapshot.selectedHotbar;
      yaw = snapshot.player.yaw;
      pitch = snapshot.player.pitch;
      renderCamera = {
        x: snapshot.player.x,
        y: snapshot.player.y + PLAYER.eyeHeight,
        z: snapshot.player.z,
        yaw: snapshot.player.yaw,
        pitch: snapshot.player.pitch,
      };

      renderer.setWorldMeta(worldMeta);
      renderer.applyMeshUpdates(meshUpdates);
      buildHotbarUI(snapshot);
      updateHud(snapshot);
    },
    onFrame({ snapshot: nextSnapshot, meshUpdates }) {
      snapshot = nextSnapshot;
      renderer.applyMeshUpdates(meshUpdates);
    },
  });

  function applyCraftHotkey(code) {
    if (code === "KeyZ") {
      connection.craft("planks_from_wood");
    }
    if (code === "KeyX") {
      connection.craft("stone_from_dirt");
    }
    if (code === "KeyC") {
      connection.craft("sand_from_stone");
    }
  }

  function setupInput() {
    win.addEventListener("keydown", (event) => {
      const { code, key } = event;

      if (/^[1-8]$/.test(key)) {
        selectedHotbar = clamp(Number(key) - 1, 0, HOTBAR_BLOCKS.length - 1);
      }

      if (code === "KeyW") input.forward = true;
      if (code === "KeyS") input.backward = true;
      if (code === "KeyA") input.left = true;
      if (code === "KeyD") input.right = true;
      if (code === "Space") input.jump = true;
      if (code === "ShiftLeft" || code === "ShiftRight") input.sprint = true;

      applyCraftHotkey(code);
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
      lockPointer();
      if (event.button === 0) input.breaking = true;
      if (event.button === 2) input.placing = true;
    });

    win.addEventListener("mouseup", (event) => {
      if (event.button === 0) input.breaking = false;
      if (event.button === 2) input.placing = false;
    });

    win.addEventListener("mousemove", (event) => {
      if (doc.pointerLockElement !== canvas) return;

      const sensitivity = 0.0023;
      yaw -= event.movementX * sensitivity;
      pitch -= event.movementY * sensitivity;
      pitch = clamp(pitch, -1.54, 1.54);
    });

    win.addEventListener("contextmenu", (event) => event.preventDefault());

    doc.addEventListener("pointerlockchange", () => {
      if (doc.pointerLockElement === canvas) {
        statusText.textContent = `Authoritative режим (${connection.mode}): активно`;
      } else {
        statusText.textContent = "Нажми на экран для захвата мыши";
      }
    });

    win.addEventListener("beforeunload", () => {
      connection.flush();
      connection.stop();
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

    connection.setInput(input);
    connection.setView({ yaw, pitch });
    connection.setSelectedHotbar(selectedHotbar);

    if (snapshot && renderCamera) {
      const smooth = 0.35;
      renderCamera.x = lerp(renderCamera.x, snapshot.player.x, smooth);
      renderCamera.y = lerp(renderCamera.y, snapshot.player.y + PLAYER.eyeHeight, smooth);
      renderCamera.z = lerp(renderCamera.z, snapshot.player.z, smooth);
      renderCamera.yaw = lerp(renderCamera.yaw, snapshot.player.yaw, smooth);
      renderCamera.pitch = lerp(renderCamera.pitch, snapshot.player.pitch, smooth);

      renderer.render({
        x: renderCamera.x,
        y: renderCamera.y,
        z: renderCamera.z,
        yaw: renderCamera.yaw,
        pitch: renderCamera.pitch,
        dayTime: snapshot.dayTime,
      });

      updateHud(snapshot);
    }

    requestAnimationFrame(tick);
  }

  function start() {
    onResize();
    win.addEventListener("resize", onResize);

    setupInput();
    connection.start();

    statusText.textContent = "Инициализация authoritative server...";

    requestAnimationFrame((t) => {
      lastFrame = t;
      requestAnimationFrame(tick);
    });
  }

  return {
    start,
  };
}
