import test from "node:test";
import assert from "node:assert/strict";

import { parseGameSettings, parseInventoryObject, parsePatchObject, parsePlayerState } from "../src/game/storage.js";

test("parsePatchObject removes invalid entries", () => {
  const raw = JSON.stringify({
    "1,2,3": 4,
    bad: "nan",
    "2,2,2": 6,
  });

  const patches = parsePatchObject(raw);

  assert.deepEqual(patches, {
    "1,2,3": 4,
    "2,2,2": 6,
  });
});

test("parsePlayerState returns null for invalid payload", () => {
  const invalid = JSON.stringify({ x: 1, y: 2, z: "bad", yaw: 0, pitch: 0 });
  assert.equal(parsePlayerState(invalid), null);
});

test("parsePlayerState parses valid payload", () => {
  const valid = JSON.stringify({ x: 10, y: 20, z: 30, yaw: 1.5, pitch: -0.2 });
  assert.deepEqual(parsePlayerState(valid), { x: 10, y: 20, z: 30, yaw: 1.5, pitch: -0.2 });
});

test("parsePlayerState keeps optional health", () => {
  const valid = JSON.stringify({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0, health: 14 });
  assert.deepEqual(parsePlayerState(valid), { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, health: 14 });
});

test("parsePlayerState keeps optional air", () => {
  const valid = JSON.stringify({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0, air: 5.5 });
  assert.deepEqual(parsePlayerState(valid), { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, air: 5.5 });
});

test("parsePlayerState keeps optional stamina and xp", () => {
  const valid = JSON.stringify({ x: 1, y: 2, z: 3, yaw: 0, pitch: 0, stamina: 13.2, xp: 7, xpLevel: 2 });
  assert.deepEqual(parsePlayerState(valid), {
    x: 1,
    y: 2,
    z: 3,
    yaw: 0,
    pitch: 0,
    stamina: 13.2,
    xp: 7,
    xpLevel: 2,
  });
});

test("parsePlayerState keeps optional tool durability object", () => {
  const valid = JSON.stringify({
    x: 1,
    y: 2,
    z: 3,
    yaw: 0,
    pitch: 0,
    toolDurability: {
      1001: 55,
      1002: "broken",
      1003: 12,
    },
  });
  assert.deepEqual(parsePlayerState(valid), {
    x: 1,
    y: 2,
    z: 3,
    yaw: 0,
    pitch: 0,
    toolDurability: {
      1001: 55,
      1003: 12,
    },
  });
});

test("parseInventoryObject strips invalid item counts", () => {
  const raw = JSON.stringify({ "1": 10, "2": "bad", "3": -2, "4": 2.9 });
  assert.deepEqual(parseInventoryObject(raw), { "1": 10, "4": 2 });
});

test("parseGameSettings keeps only valid fields", () => {
  const raw = JSON.stringify({
    mouseSensitivity: 0.0031,
    invertY: true,
    sprintLock: false,
    exposure: 1.4,
    fogNear: 22,
    fogFar: 160,
    vignetteStrength: 0.7,
    textureNoise: 0.31,
    bad: "value",
    nested: { nope: true },
  });

  assert.deepEqual(parseGameSettings(raw), {
    mouseSensitivity: 0.0031,
    invertY: true,
    sprintLock: false,
    exposure: 1.4,
    fogNear: 22,
    fogFar: 160,
    vignetteStrength: 0.7,
    textureNoise: 0.31,
  });
});
