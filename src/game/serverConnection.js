import {
  loadInventoryObject,
  loadPatchObject,
  loadPlayerState,
  saveInventoryObject,
  savePatchObject,
  savePlayerState,
} from "./storage.js";
import { createLocalServer } from "../server/simulation.js";

export function createServerConnection({ win, onInit, onFrame }) {
  if (typeof win.Worker === "function") {
    const worker = new win.Worker(new URL("../server/serverWorker.js", import.meta.url), { type: "module" });

    worker.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "init") {
        onInit({
          snapshot: msg.snapshot,
          worldMeta: msg.worldMeta,
          meshUpdates: msg.meshUpdates ?? [],
        });
      }

      if (msg.type === "frame") {
        onFrame({
          snapshot: msg.snapshot,
          meshUpdates: msg.meshUpdates ?? [],
        });
      }

      if (msg.type === "persist") {
        savePatchObject(msg.persistence?.patchObject ?? {}, win.localStorage);
        savePlayerState(msg.persistence?.playerState ?? null, win.localStorage);
        saveInventoryObject(msg.persistence?.inventoryObject ?? {}, win.localStorage);
      }
    };

    return {
      mode: "worker",
      start() {
        worker.postMessage({
          type: "init",
          persistence: {
            patchObject: loadPatchObject(win.localStorage),
            playerState: loadPlayerState(win.localStorage),
            inventoryObject: loadInventoryObject(win.localStorage),
          },
        });
      },
      setInput(payload) {
        worker.postMessage({ type: "input", payload });
      },
      setView(payload) {
        worker.postMessage({ type: "look", payload });
      },
      setSelectedHotbar(index) {
        worker.postMessage({ type: "select", payload: { index } });
      },
      craft(recipeId) {
        worker.postMessage({ type: "craft", payload: { recipeId } });
      },
      flush() {
        worker.postMessage({ type: "flush" });
      },
      stop() {
        worker.postMessage({ type: "stop" });
        worker.terminate();
      },
    };
  }

  const server = createLocalServer(win.localStorage);
  let timer = null;
  let lastTick = 0;

  return {
    mode: "local",
    start() {
      onInit({
        snapshot: server.getSnapshot(),
        worldMeta: server.getWorldMeta(),
        meshUpdates: server.drainMeshUpdates(Infinity),
      });

      lastTick = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTick) / 1000);
        lastTick = now;

        server.tick(dt);
        onFrame({
          snapshot: server.getSnapshot(),
          meshUpdates: server.drainMeshUpdates(128),
        });
      }, 16);
    },
    setInput(payload) {
      server.setInput(payload);
    },
    setView(payload) {
      server.setView(payload.yaw, payload.pitch);
    },
    setSelectedHotbar(index) {
      server.setSelectedHotbar(index);
    },
    craft(recipeId) {
      server.craft(recipeId);
    },
    flush() {
      server.flushPersistence();
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
