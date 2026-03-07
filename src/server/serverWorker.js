import { createLocalServer } from "./simulation.js";

let server = null;
let loopTimer = null;
let lastTickTime = 0;

function sendFrame(type = "frame") {
  if (!server) return;

  const snapshot = server.getSnapshot();
  const meshUpdates = server.drainMeshUpdates(128);

  const transfer = [];
  for (const update of meshUpdates) {
    transfer.push(update.vertexData.buffer);
  }

  self.postMessage(
    {
      type,
      snapshot,
      meshUpdates,
      worldMeta: server.getWorldMeta(),
    },
    transfer,
  );
}

function startLoop() {
  if (loopTimer) return;

  lastTickTime = performance.now();

  const loop = () => {
    if (!server) return;

    const now = performance.now();
    const dt = Math.min(0.05, (now - lastTickTime) / 1000);
    lastTickTime = now;

    server.tick(dt);
    sendFrame("frame");

    loopTimer = setTimeout(loop, 16);
  };

  loopTimer = setTimeout(loop, 16);
}

function stopLoop() {
  if (!loopTimer) return;
  clearTimeout(loopTimer);
  loopTimer = null;
}

self.onmessage = (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "init") {
    stopLoop();

    server = createLocalServer({
      storage: null,
      initialPatchObject: msg.persistence?.patchObject ?? null,
      initialPlayerState: msg.persistence?.playerState ?? null,
      initialInventoryObject: msg.persistence?.inventoryObject ?? null,
    });

    sendFrame("init");
    startLoop();
    return;
  }

  if (!server) return;

  if (msg.type === "input") {
    server.setInput(msg.payload ?? {});
  }

  if (msg.type === "look") {
    server.setView(msg.payload?.yaw, msg.payload?.pitch);
  }

  if (msg.type === "select") {
    server.setSelectedHotbar(msg.payload?.index ?? 0);
  }

  if (msg.type === "craft") {
    server.craft(msg.payload?.recipeId ?? "");
    sendFrame("frame");
  }

  if (msg.type === "flush") {
    self.postMessage({ type: "persist", persistence: server.exportPersistence() });
  }

  if (msg.type === "stop") {
    stopLoop();
  }
};
