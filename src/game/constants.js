export const GAME_TITLE = "VoxelCraft Prototype";

export const WORLD = {
  sizeX: 96,
  sizeY: 48,
  sizeZ: 96,
  waterLevel: 14,
  maxRayDistance: 110,
  seed: 934201,
  chunkSize: 16,
};

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WOOD: 4,
  LEAVES: 5,
  SAND: 6,
  WATER: 7,
  PLANK: 8,
};

export const BLOCK_DEF = {
  [BLOCK.AIR]: { name: "Воздух", color: [0, 0, 0], solid: false, placeable: false, drop: null },
  [BLOCK.GRASS]: { name: "Трава", color: [88, 168, 66], solid: true, placeable: true, drop: BLOCK.GRASS },
  [BLOCK.DIRT]: { name: "Земля", color: [134, 96, 66], solid: true, placeable: true, drop: BLOCK.DIRT },
  [BLOCK.STONE]: { name: "Камень", color: [116, 118, 124], solid: true, placeable: true, drop: BLOCK.STONE },
  [BLOCK.WOOD]: { name: "Дерево", color: [146, 106, 62], solid: true, placeable: true, drop: BLOCK.WOOD },
  [BLOCK.LEAVES]: { name: "Листва", color: [76, 134, 72], solid: true, placeable: true, drop: BLOCK.LEAVES },
  [BLOCK.SAND]: { name: "Песок", color: [198, 184, 118], solid: true, placeable: true, drop: BLOCK.SAND },
  [BLOCK.WATER]: { name: "Вода", color: [74, 128, 192], solid: false, placeable: true, drop: BLOCK.WATER },
  [BLOCK.PLANK]: { name: "Доски", color: [170, 130, 85], solid: true, placeable: true, drop: BLOCK.PLANK },
};

export const HOTBAR_BLOCKS = [
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.STONE,
  BLOCK.WOOD,
  BLOCK.PLANK,
  BLOCK.LEAVES,
  BLOCK.SAND,
  BLOCK.WATER,
];

export const STORAGE_KEYS = {
  patches: "voxelcraft_patches_v2",
  player: "voxelcraft_player_v2",
  inventory: "voxelcraft_inventory_v2",
  settings: "voxelcraft_settings_v1",
};

export const PLAYER = {
  radius: 0.32,
  height: 1.8,
  eyeHeight: 1.62,
  maxHealth: 20,
  maxAirSeconds: 10,
  gravity: -24,
  jumpVel: 8.8,
  speed: 4.7,
  sprintSpeed: 7.1,
  airControl: 0.22,
  friction: 13,
  fallDamageThreshold: 11.5,
  fallDamageScale: 1.6,
  drownDamage: 2,
  drownDamageInterval: 1,
  regenAmount: 1,
  regenInterval: 2,
};

export const MOB = {
  maxCount: 8,
  speed: 2.4,
  aggroRadius: 18,
  enableSiegeCycle: true,
  assaultEnabled: true,
  assaultNightThreshold: 0.55,
  assaultRequireFortification: true,
  buildersEnabled: true,
  builderChance: 0.34,
  buildCooldownMin: 1.8,
  buildCooldownMax: 3.2,
  buildMaxPerMob: 28,
  buildNightThreshold: 0.52,
  dayPassiveRadius: 4.5,
  provokedDuration: 7,
  daySpawnIntervalMultiplier: 2.3,
  nightSpawnIntervalMultiplier: 0.72,
  dayAggroMultiplier: 0.55,
  nightAggroMultiplier: 1.3,
  daySpeedMultiplier: 0.72,
  nightSpeedMultiplier: 1.2,
  dayAttackCooldownMultiplier: 1.25,
  nightAttackCooldownMultiplier: 0.8,
  dayDamageMultiplier: 0.75,
  nightDamageMultiplier: 1.25,
  attackRadius: 1.6,
  attackDamage: 2,
  attackCooldown: 1.6,
  attackWindup: 0.35,
  playerHurtCooldown: 0.7,
  spawnRadiusMin: 7,
  spawnRadiusMax: 20,
  spawnInterval: 2.5,
  maxHealth: 12,
  radius: 0.28,
  height: 1.52,
  stepUp: 1,
  dropDown: 6,
  fallDamageThreshold: 3,
  fallDamageScale: 2,
  hitStun: 0.45,
  hitKnockback: 1.4,
  waterSpeedMultiplier: 0.44,
  maxAirSeconds: 9,
  drownDamage: 1,
  drownDamageInterval: 1.1,
};

export const RENDER = {
  fovDeg: 73,
  near: 0.05,
  far: 240,
  chunkViewDistance: 4,
};
