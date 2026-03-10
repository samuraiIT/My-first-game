import { BLOCK, BLOCK_DEF, ITEM, ITEM_DEF } from "../game/constants.js";

export const CRAFTING_RECIPES = {
  planks_from_wood: {
    id: "planks_from_wood",
    name: "Доски из дерева",
    in: { [BLOCK.WOOD]: 1 },
    out: { [BLOCK.PLANK]: 4 },
  },
  stone_from_dirt: {
    id: "stone_from_dirt",
    name: "Камень из земли",
    in: { [BLOCK.DIRT]: 2 },
    out: { [BLOCK.STONE]: 1 },
  },
  sand_from_stone: {
    id: "sand_from_stone",
    name: "Песок из камня",
    in: { [BLOCK.STONE]: 1 },
    out: { [BLOCK.SAND]: 1 },
  },
  glass_from_sand: {
    id: "glass_from_sand",
    name: "Стекло из песка",
    in: { [BLOCK.SAND]: 2 },
    out: { [BLOCK.GLASS]: 1 },
  },
  torch_from_wood: {
    id: "torch_from_wood",
    name: "Факелы из дерева",
    in: { [BLOCK.WOOD]: 1 },
    out: { [BLOCK.TORCH]: 3 },
  },
  sandstone_from_sand: {
    id: "sandstone_from_sand",
    name: "Песчаник из песка",
    in: { [BLOCK.SAND]: 3 },
    out: { [BLOCK.SANDSTONE]: 1 },
  },
  wooden_pickaxe: {
    id: "wooden_pickaxe",
    name: "Деревянная кирка",
    in: { [BLOCK.WOOD]: 2, [BLOCK.PLANK]: 2 },
    out: { [ITEM.WOODEN_PICKAXE]: 1 },
  },
  stone_pickaxe: {
    id: "stone_pickaxe",
    name: "Каменная кирка",
    in: { [BLOCK.COBBLE]: 3, [BLOCK.WOOD]: 1 },
    out: { [ITEM.STONE_PICKAXE]: 1 },
  },
  wooden_sword: {
    id: "wooden_sword",
    name: "Деревянный меч",
    in: { [BLOCK.PLANK]: 2, [BLOCK.WOOD]: 1 },
    out: { [ITEM.WOODEN_SWORD]: 1 },
  },
  carrot_bundle: {
    id: "carrot_bundle",
    name: "Пучок моркови",
    in: { [BLOCK.GRASS]: 1, [BLOCK.DIRT]: 1 },
    out: { [ITEM.CARROT]: 2 },
  },
  lead_bundle: {
    id: "lead_bundle",
    name: "Поводок",
    in: { [BLOCK.WOOD]: 1, [BLOCK.PLANK]: 1 },
    out: { [ITEM.LEAD]: 1 },
  },
};

export function getRecipeList() {
  return Object.values(CRAFTING_RECIPES).map((recipe) => ({
    id: recipe.id,
    name: recipe.name,
    in: Object.entries(recipe.in)
      .map(([itemId, qty]) => `${BLOCK_DEF[Number(itemId)]?.name ?? itemId} x${qty}`)
      .join(", "),
    out: Object.entries(recipe.out)
      .map(([itemId, qty]) => `${BLOCK_DEF[Number(itemId)]?.name ?? ITEM_DEF[Number(itemId)]?.name ?? itemId} x${qty}`)
      .join(", "),
  }));
}

export function canCraft(inventory, recipeId) {
  const recipe = CRAFTING_RECIPES[recipeId];
  if (!recipe) return false;

  for (const [itemId, qty] of Object.entries(recipe.in)) {
    if (!inventory.has(Number(itemId), qty)) return false;
  }

  return true;
}

export function craftRecipe(inventory, recipeId) {
  const recipe = CRAFTING_RECIPES[recipeId];
  if (!recipe) {
    return { ok: false, reason: "recipe_not_found" };
  }

  if (!canCraft(inventory, recipeId)) {
    return { ok: false, reason: "not_enough_items" };
  }

  for (const [itemId, qty] of Object.entries(recipe.in)) {
    inventory.remove(Number(itemId), qty);
  }

  for (const [itemId, qty] of Object.entries(recipe.out)) {
    inventory.add(Number(itemId), qty);
  }

  return { ok: true, recipe };
}
