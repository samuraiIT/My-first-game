import test from "node:test";
import assert from "node:assert/strict";

import { BLOCK, ITEM } from "../src/game/constants.js";
import { craftRecipe } from "../src/server/crafting.js";
import { createInventory } from "../src/server/inventory.js";

test("inventory add/remove/has flow", () => {
  const inventory = createInventory();
  inventory.add(BLOCK.WOOD, 3);

  assert.equal(inventory.has(BLOCK.WOOD, 2), true);
  assert.equal(inventory.remove(BLOCK.WOOD, 2), true);
  assert.equal(inventory.count(BLOCK.WOOD), 1);
});

test("crafting consumes ingredients and produces outputs", () => {
  const inventory = createInventory({ [BLOCK.WOOD]: 2 });

  const result = craftRecipe(inventory, "planks_from_wood");

  assert.equal(result.ok, true);
  assert.equal(inventory.count(BLOCK.WOOD), 1);
  assert.equal(inventory.count(BLOCK.PLANK), 4);
});

test("crafting fails when resources are missing", () => {
  const inventory = createInventory({ [BLOCK.WOOD]: 0 });
  const result = craftRecipe(inventory, "planks_from_wood");

  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_enough_items");
});

test("crafting sandstone from sand works", () => {
  const inventory = createInventory({ [BLOCK.SAND]: 6 });
  const result = craftRecipe(inventory, "sandstone_from_sand");

  assert.equal(result.ok, true);
  assert.equal(inventory.count(BLOCK.SAND), 3);
  assert.equal(inventory.count(BLOCK.SANDSTONE), 1);
});

test("crafting tool recipe produces item entry", () => {
  const inventory = createInventory({ [BLOCK.WOOD]: 3, [BLOCK.PLANK]: 2 });
  const result = craftRecipe(inventory, "wooden_pickaxe");

  assert.equal(result.ok, true);
  assert.equal(inventory.count(ITEM.WOODEN_PICKAXE), 1);
});

test("crafting carrot bundle produces food item", () => {
  const inventory = createInventory({ [BLOCK.GRASS]: 2, [BLOCK.DIRT]: 2 });
  const result = craftRecipe(inventory, "carrot_bundle");

  assert.equal(result.ok, true);
  assert.equal(inventory.count(ITEM.CARROT), 2);
});

test("crafting lead bundle produces utility item", () => {
  const inventory = createInventory({ [BLOCK.WOOD]: 2, [BLOCK.PLANK]: 2 });
  const result = craftRecipe(inventory, "lead_bundle");

  assert.equal(result.ok, true);
  assert.equal(inventory.count(ITEM.LEAD), 1);
});
