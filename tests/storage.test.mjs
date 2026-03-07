import test from "node:test";
import assert from "node:assert/strict";

import { parseInventoryObject, parsePatchObject, parsePlayerState } from "../src/game/storage.js";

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

test("parseInventoryObject strips invalid item counts", () => {
  const raw = JSON.stringify({ "1": 10, "2": "bad", "3": -2, "4": 2.9 });
  assert.deepEqual(parseInventoryObject(raw), { "1": 10, "4": 2 });
});
