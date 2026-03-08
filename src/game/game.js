import { BLOCK_DEF, GAME_TITLE, HOTBAR_SLOTS, ITEM_DEF, PLAYER } from "./constants.js";
import { createServerConnection } from "./serverConnection.js";
import * as storageApi from "./storage.js";
import { createWebGLRenderer } from "./webglRenderer.js";

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngle(angle) {
  const tau = Math.PI * 2;
  let out = (angle + Math.PI) % tau;
  if (out < 0) out += tau;
  return out - Math.PI;
}

function lerpAngle(a, b, t) {
  const delta = normalizeAngle(b - a);
  return normalizeAngle(a + delta * t);
}

function biomeLabel(biome) {
  if (biome === "desert") return "пустыня";
  if (biome === "taiga") return "тайга";
  if (biome === "savanna") return "саванна";
  return "равнины";
}

function passiveLabel(kind) {
  if (kind === "pig") return "Свинья";
  if (kind === "sheep") return "Овца";
  if (kind === "cow") return "Корова";
  if (kind === "chicken") return "Курица";
  if (kind === "villager") return "Житель";
  return "Существо";
}

function slotDefinition(slot) {
  if (!slot) return null;
  if (slot.kind === "item") return ITEM_DEF[slot.id] ?? null;
  return BLOCK_DEF[slot.id] ?? null;
}

function slotLabel(slot) {
  const def = slotDefinition(slot);
  return def?.name ?? `${slot?.kind ?? "slot"}:${slot?.id ?? "?"}`;
}

const SETTINGS_BOUNDS = {
  mouseSensitivity: [0.0008, 0.006],
  exposure: [0.8, 1.8],
  fogNear: [8, 70],
  fogFar: [70, 220],
  vignetteStrength: [0, 1],
};

const DEFAULT_SETTINGS = {
  mouseSensitivity: 0.0023,
  invertY: false,
  sprintLock: false,
  exposure: 1.32,
  fogNear: 18,
  fogFar: 130,
  vignetteStrength: 1,
};

const GRAPHICS_PRESETS = {
  low: { exposure: 1.18, fogNear: 10, fogFar: 92, vignetteStrength: 0.25 },
  medium: { exposure: 1.28, fogNear: 16, fogFar: 122, vignetteStrength: 0.65 },
  high: { exposure: 1.4, fogNear: 24, fogFar: 170, vignetteStrength: 1 },
};

function clampSetting(name, value) {
  const [min, max] = SETTINGS_BOUNDS[name];
  return clamp(value, min, max);
}

const loadGameSettingsSafe =
  typeof storageApi.loadGameSettings === "function" ? storageApi.loadGameSettings : () => ({});
const saveGameSettingsSafe =
  typeof storageApi.saveGameSettings === "function" ? storageApi.saveGameSettings : () => {};

export function createGame(doc = document, win = window) {
  const canvas = doc.getElementById("gameCanvas");
  const statusText = doc.getElementById("statusText");
  const quickStats = doc.getElementById("quickStats");
  const hintText = doc.getElementById("hintText");
  const targetInfo = doc.getElementById("targetInfo");
  const hotbarRoot = doc.getElementById("hotbar");
  const inventoryText = doc.getElementById("inventoryText");
  const craftText = doc.getElementById("craftText");
  const locationText = doc.getElementById("locationText");
  const breakOverlay = doc.getElementById("breakOverlay");
  const sunDisc = doc.getElementById("sunDisc");
  const moonDisc = doc.getElementById("moonDisc");
  const starField = doc.getElementById("starField");
  const heartsRow = doc.getElementById("heartsRow");
  const hungerRow = doc.getElementById("hungerRow");
  const xpFill = doc.getElementById("xpFill");
  const xpLabel = doc.getElementById("xpLabel");
  const actionCooldownFill = doc.getElementById("actionCooldownFill");
  const compassText = doc.getElementById("compassText");
  const coordsText = doc.getElementById("coordsText");
  const radarCanvas = doc.getElementById("radarCanvas");
  const heldItem = doc.getElementById("heldItem");
  const settingsPanel = doc.getElementById("settingsPanel");
  const tabControlsBtn = doc.getElementById("tabControlsBtn");
  const tabGraphicsBtn = doc.getElementById("tabGraphicsBtn");
  const controlsGroup = doc.getElementById("controlsGroup");
  const graphicsGroup = doc.getElementById("graphicsGroup");
  const mouseSensitivityInput = doc.getElementById("mouseSensitivity");
  const mouseSensitivityValue = doc.getElementById("mouseSensitivityValue");
  const invertYInput = doc.getElementById("invertY");
  const sprintLockInput = doc.getElementById("sprintLock");
  const exposureInput = doc.getElementById("exposure");
  const exposureValue = doc.getElementById("exposureValue");
  const fogNearInput = doc.getElementById("fogNear");
  const fogNearValue = doc.getElementById("fogNearValue");
  const fogFarInput = doc.getElementById("fogFar");
  const fogFarValue = doc.getElementById("fogFarValue");
  const vignetteStrengthInput = doc.getElementById("vignetteStrength");
  const vignetteStrengthValue = doc.getElementById("vignetteStrengthValue");
  const presetLowBtn = doc.getElementById("presetLowBtn");
  const presetMediumBtn = doc.getElementById("presetMediumBtn");
  const presetHighBtn = doc.getElementById("presetHighBtn");
  const resetSettingsBtn = doc.getElementById("resetSettingsBtn");
  const cancelSettingsBtn = doc.getElementById("cancelSettingsBtn");
  const applySettingsBtn = doc.getElementById("applySettingsBtn");
  const saveResumeBtn = doc.getElementById("saveResumeBtn");
  const closeConfirmDialog = doc.getElementById("closeConfirmDialog");
  const closeConfirmDiscardBtn = doc.getElementById("closeConfirmDiscardBtn");
  const closeConfirmContinueBtn = doc.getElementById("closeConfirmContinueBtn");
  const closeConfirmApplyBtn = doc.getElementById("closeConfirmApplyBtn");

  if (!canvas || !statusText || !hintText || !targetInfo || !hotbarRoot || !inventoryText || !craftText) {
    throw new Error("Game DOM nodes not found");
  }

  const hasSettingsUi =
    !!settingsPanel &&
    !!tabControlsBtn &&
    !!tabGraphicsBtn &&
    !!controlsGroup &&
    !!graphicsGroup &&
    !!mouseSensitivityInput &&
    !!mouseSensitivityValue &&
    !!invertYInput &&
    !!sprintLockInput &&
    !!exposureInput &&
    !!exposureValue &&
    !!fogNearInput &&
    !!fogNearValue &&
    !!fogFarInput &&
    !!fogFarValue &&
    !!vignetteStrengthInput &&
    !!vignetteStrengthValue;
  const hasPresetUi = !!presetLowBtn && !!presetMediumBtn && !!presetHighBtn && !!resetSettingsBtn;
  const hasApplyUi = !!cancelSettingsBtn && !!applySettingsBtn;
  const hasResumeUi = !!saveResumeBtn;
  const hasCloseConfirmUi = !!closeConfirmDialog && !!closeConfirmDiscardBtn && !!closeConfirmContinueBtn && !!closeConfirmApplyBtn;

  doc.title = GAME_TITLE;

  const renderer = createWebGLRenderer(canvas);
  const loadedSettings = loadGameSettingsSafe(win.localStorage);
  const radarCtx = radarCanvas?.getContext?.("2d") ?? null;

  let snapshot = null;
  let renderCamera = null;
  let selectedHotbar = 0;
  let worldLocations = [];
  let yaw = 0;
  let pitch = 0;
  let mouseSensitivity = clampSetting("mouseSensitivity", loadedSettings.mouseSensitivity ?? DEFAULT_SETTINGS.mouseSensitivity);
  let invertY = loadedSettings.invertY ?? DEFAULT_SETTINGS.invertY;
  let sprintLock = loadedSettings.sprintLock ?? DEFAULT_SETTINGS.sprintLock;
  let exposure = clampSetting("exposure", loadedSettings.exposure ?? DEFAULT_SETTINGS.exposure);
  let fogNear = clampSetting("fogNear", loadedSettings.fogNear ?? DEFAULT_SETTINGS.fogNear);
  let fogFar = clampSetting("fogFar", loadedSettings.fogFar ?? DEFAULT_SETTINGS.fogFar);
  let vignetteStrength = clampSetting(
    "vignetteStrength",
    loadedSettings.vignetteStrength ?? DEFAULT_SETTINGS.vignetteStrength,
  );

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
  let settingsPanelOpen = false;
  let settingsTab = "controls";
  let settingsSnapshot = null;
  let settingsDirty = false;
  let closeConfirmOpen = false;
  let radarVisible = true;
  let starsSeeded = false;

  function normalizeFogRange() {
    fogNear = clampSetting("fogNear", fogNear);
    fogFar = clampSetting("fogFar", fogFar);
    if (fogFar <= fogNear + 1) {
      fogFar = clampSetting("fogFar", fogNear + 1);
    }
  }

  function headingFromYaw(yawRad) {
    const headingRad = Math.atan2(Math.sin(yawRad), -Math.cos(yawRad));
    return ((headingRad * 180) / Math.PI + 360) % 360;
  }

  function headingLabel(headingDeg) {
    const labels = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const index = Math.round(headingDeg / 45) % labels.length;
    return labels[index];
  }

  function seedStarField() {
    if (!starField || starsSeeded) return;
    starsSeeded = true;
    const count = 72;
    for (let i = 0; i < count; i += 1) {
      const dot = doc.createElement("span");
      dot.className = "star-dot";
      dot.style.left = `${(Math.random() * 100).toFixed(2)}%`;
      dot.style.top = `${(Math.random() * 58).toFixed(2)}%`;
      dot.style.opacity = (0.42 + Math.random() * 0.58).toFixed(2);
      dot.style.transform = `scale(${(0.6 + Math.random() * 0.9).toFixed(2)})`;
      starField.append(dot);
    }
  }

  function refreshRadarVisibility() {
    if (!radarCanvas) return;
    radarCanvas.style.display = radarVisible ? "block" : "none";
  }

  function currentSettings() {
    return {
      mouseSensitivity,
      invertY,
      sprintLock,
      exposure,
      fogNear,
      fogFar,
      vignetteStrength,
    };
  }

  function setSettingsTab(nextTab) {
    settingsTab = nextTab === "graphics" ? "graphics" : "controls";
    refreshSettingsUi();
  }

  function setCloseConfirmOpen(nextOpen) {
    closeConfirmOpen = !!nextOpen;
    refreshSettingsUi();
    refreshStatusText();
  }

  function persistSettings() {
    saveGameSettingsSafe(currentSettings(), win.localStorage);
  }

  function applyRenderSettings() {
    normalizeFogRange();
    if (typeof renderer.setPostFxOptions === "function") {
      renderer.setPostFxOptions({
        exposure,
        fogNear,
        fogFar,
        vignetteStrength,
      });
    }
  }

  function matchesPreset(preset) {
    return (
      Math.abs(exposure - preset.exposure) <= 0.011 &&
      Math.abs(fogNear - preset.fogNear) <= 0.51 &&
      Math.abs(fogFar - preset.fogFar) <= 0.51 &&
      Math.abs(vignetteStrength - preset.vignetteStrength) <= 0.011
    );
  }

  function refreshPresetButtons() {
    if (!hasPresetUi) return;
    presetLowBtn.classList.toggle("active", matchesPreset(GRAPHICS_PRESETS.low));
    presetMediumBtn.classList.toggle("active", matchesPreset(GRAPHICS_PRESETS.medium));
    presetHighBtn.classList.toggle("active", matchesPreset(GRAPHICS_PRESETS.high));
  }

  function applySettingsPatch(next, options = {}) {
    const persist = options.persist ?? true;
    const refreshUi = options.refreshUi ?? true;

    if (Number.isFinite(next.mouseSensitivity)) {
      mouseSensitivity = clampSetting("mouseSensitivity", next.mouseSensitivity);
    }
    if (typeof next.invertY === "boolean") {
      invertY = next.invertY;
    }
    if (typeof next.sprintLock === "boolean") {
      sprintLock = next.sprintLock;
    }
    if (Number.isFinite(next.exposure)) {
      exposure = clampSetting("exposure", next.exposure);
    }
    if (Number.isFinite(next.fogNear)) {
      fogNear = clampSetting("fogNear", next.fogNear);
    }
    if (Number.isFinite(next.fogFar)) {
      fogFar = clampSetting("fogFar", next.fogFar);
    }
    if (Number.isFinite(next.vignetteStrength)) {
      vignetteStrength = clampSetting("vignetteStrength", next.vignetteStrength);
    }

    applyRenderSettings();
    if (persist) persistSettings();
    refreshHintText();
    if (refreshUi) refreshSettingsUi();
  }

  function refreshHintText() {
    const sens = mouseSensitivity.toFixed(4);
    hintText.textContent =
      "WASD: ходьба | Space: прыжок | Shift: бег | O/Esc: настройки (Apply/Cancel) | CapsLock: sprint-lock | I: invert Y | M: radar | [ / ]: mouse sens | " +
      "ЛКМ: ломать/бить моба | ПКМ: ставить / кормить (морковь) | Ночью осада сильнее, строители ставят рампы | 1-8: слот (инструменты+блоки) | Z/X/C/V/B/N/G/H/J/K: крафт " +
      `| sens:${sens} | invert:${invertY ? "on" : "off"} | lock:${sprintLock ? "on" : "off"}`;
  }

  function refreshSettingsUi() {
    if (!hasSettingsUi) return;
    normalizeFogRange();
    settingsPanel.classList.toggle("hidden", !settingsPanelOpen);
    tabControlsBtn.classList.toggle("active", settingsTab === "controls");
    tabGraphicsBtn.classList.toggle("active", settingsTab === "graphics");
    controlsGroup.classList.toggle("hidden", settingsTab !== "controls");
    graphicsGroup.classList.toggle("hidden", settingsTab !== "graphics");

    mouseSensitivityInput.value = String(mouseSensitivity);
    mouseSensitivityValue.textContent = mouseSensitivity.toFixed(4);

    invertYInput.checked = invertY;
    sprintLockInput.checked = sprintLock;

    exposureInput.value = String(exposure);
    exposureValue.textContent = exposure.toFixed(2);

    fogNearInput.value = String(fogNear);
    fogNearValue.textContent = String(Math.round(fogNear));
    fogFarInput.min = String(Math.max(70, Math.round(fogNear + 1)));
    fogFarInput.value = String(fogFar);
    fogFarValue.textContent = String(Math.round(fogFar));

    vignetteStrengthInput.value = String(vignetteStrength);
    vignetteStrengthValue.textContent = vignetteStrength.toFixed(2);

    if (hasApplyUi) {
      applySettingsBtn.disabled = !settingsDirty || closeConfirmOpen;
      cancelSettingsBtn.textContent = settingsDirty ? "Cancel" : "Close";
      cancelSettingsBtn.disabled = closeConfirmOpen;
    }
    if (hasResumeUi) {
      saveResumeBtn.disabled = closeConfirmOpen;
    }

    if (hasCloseConfirmUi) {
      closeConfirmDialog.classList.toggle("hidden", !closeConfirmOpen);
    }

    refreshPresetButtons();
  }

  function openSettingsPanel() {
    settingsSnapshot = currentSettings();
    settingsDirty = false;
    closeConfirmOpen = false;
    settingsPanelOpen = true;
    input.breaking = false;
    input.placing = false;
    refreshSettingsUi();
    refreshStatusText();
  }

  function closeSettingsPanel(commit, force = false) {
    if (!settingsPanelOpen) return true;

    if (!commit && settingsDirty && !force) {
      if (hasCloseConfirmUi) {
        setCloseConfirmOpen(true);
        return false;
      }
    }

    if (!commit && settingsDirty && settingsSnapshot) {
      applySettingsPatch(settingsSnapshot, { persist: false, refreshUi: false });
    }
    if (commit && settingsDirty) {
      persistSettings();
    }

    settingsSnapshot = null;
    settingsDirty = false;
    closeConfirmOpen = false;
    settingsPanelOpen = false;
    refreshSettingsUi();
    refreshStatusText();
    return true;
  }

  function refreshStatusText() {
    if (settingsPanelOpen) {
      if (closeConfirmOpen) {
        statusText.textContent = `Есть несохраненные изменения (${connection.mode}). Discard/Apply или Continue Editing`;
        return;
      }
      statusText.textContent = `Настройки открыты (${connection.mode}). Apply сохранить, Save & Resume вернуться в игру`;
      return;
    }
    if (doc.pointerLockElement === canvas) {
      statusText.textContent = `Authoritative режим (${connection.mode}): активно`;
      return;
    }
    statusText.textContent = "Нажми на экран для захвата мыши";
  }

  function currentHotbarSlots(state) {
    if (Array.isArray(state?.hotbar) && state.hotbar.length > 0) {
      return state.hotbar;
    }
    return HOTBAR_SLOTS;
  }

  function hotbarSignature(state) {
    const inv = state.inventory;
    const slots = currentHotbarSlots(state);
    return slots
      .map((slot, idx) => `${idx}:${slot.kind}:${slot.id}:${inv[slot.id] ?? 0}`)
      .join("|")
      .concat(`|sel:${selectedHotbar}`);
  }

  function computeDanger(state, hp, maxHp, air, maxAir) {
    const hpRisk = 1 - hp / Math.max(1, maxHp);
    const airRisk = air < maxAir * 0.45 ? 1 - air / Math.max(0.001, maxAir) : 0;

    let nearestMob = Infinity;
    const mobs = Array.isArray(state.mobs) ? state.mobs : [];
    for (const mob of mobs) {
      const dx = mob.x - state.player.x;
      const dy = mob.y - state.player.y;
      const dz = mob.z - state.player.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < nearestMob) nearestMob = dist;
    }

    let mobRisk = 0;
    if (nearestMob <= 2.2) mobRisk = 1;
    else if (nearestMob <= 4.5) mobRisk = 0.68;
    else if (nearestMob <= 8) mobRisk = 0.35;

    const risk = Math.max(hpRisk, airRisk, mobRisk);
    if (risk >= 0.68) return { level: "high", label: "DANGER" };
    if (risk >= 0.34) return { level: "medium", label: "CAUTION" };
    return { level: "low", label: "SAFE" };
  }

  function buildHotbarUI(state) {
    hotbarRoot.innerHTML = "";
    const slots = currentHotbarSlots(state);

    slots.forEach((slotRef, idx) => {
      const slot = doc.createElement("div");
      slot.className = "hotbar-slot";
      if (idx === selectedHotbar) slot.classList.add("active");
      if (slotRef.kind === "item") slot.classList.add("item-slot");

      const colorSwatch = doc.createElement("span");
      colorSwatch.className = "hotbar-color";
      const def = slotDefinition(slotRef);
      const c = def?.color ?? [190, 190, 190];
      colorSwatch.style.background = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

      const count = state.inventory[slotRef.id] ?? 0;
      const label = doc.createElement("span");
      label.textContent = `${idx + 1} ${slotLabel(slotRef)} (${count})`;

      slot.append(colorSwatch, label);
      hotbarRoot.append(slot);
    });

    lastHotbarSignature = hotbarSignature(state);
  }

  function renderStatIcons(root, current, max, fullClass, halfClass, emptyClass) {
    if (!root) return;
    root.innerHTML = "";
    const clamped = clamp(current, 0, max);
    const slots = Math.max(1, Math.ceil(max / 2));
    let remaining = clamped;

    for (let i = 0; i < slots; i += 1) {
      const cell = doc.createElement("span");
      cell.className = "icon-cell";
      if (remaining >= 2) {
        cell.classList.add(fullClass);
      } else if (remaining >= 1) {
        cell.classList.add(halfClass);
      } else {
        cell.classList.add(emptyClass);
      }
      root.append(cell);
      remaining -= 2;
    }
  }

  function nearestLocationForPlayer(playerState) {
    if (!Array.isArray(worldLocations) || worldLocations.length === 0 || !playerState) return null;

    let best = null;
    let bestDist = Infinity;
    for (const loc of worldLocations) {
      const dx = loc.x - playerState.x;
      const dz = loc.z - playerState.z;
      const dist = Math.hypot(dx, dz);
      if (dist < bestDist) {
        best = loc;
        bestDist = dist;
      }
    }

    if (!best) return null;
    return {
      ...best,
      dist: bestDist,
    };
  }

  function updateHud(state) {
    const hp = Number.isFinite(state.player?.health) ? state.player.health : PLAYER.maxHealth;
    const maxHp = Number.isFinite(state.player?.maxHealth) ? state.player.maxHealth : PLAYER.maxHealth;
    const air = Number.isFinite(state.player?.air) ? state.player.air : PLAYER.maxAirSeconds;
    const maxAir = Number.isFinite(state.player?.maxAir) ? state.player.maxAir : PLAYER.maxAirSeconds;
    const stamina = Number.isFinite(state.player?.stamina) ? state.player.stamina : 20;
    const maxStamina = Number.isFinite(state.player?.maxStamina) ? state.player.maxStamina : 20;
    const xp = Number.isFinite(state.player?.xp) ? state.player.xp : 0;
    const xpLevel = Number.isFinite(state.player?.xpLevel) ? state.player.xpLevel : 1;
    const xpToNext = Number.isFinite(state.player?.xpToNext) ? state.player.xpToNext : Math.max(10, xpLevel * 10);
    const airLabel = `${air.toFixed(1)}/${maxAir.toFixed(1)}`;
    const mobCount = Array.isArray(state.mobs) ? state.mobs.length : 0;
    const passiveCount = Array.isArray(state.passives) ? state.passives.length : 0;
    const followerCount = Array.isArray(state.passives) ? state.passives.filter((entity) => !!entity.following).length : 0;
    const hpLabel = `${hp}/${maxHp}`;
    const meshQueue = Number.isFinite(state.meshQueue) ? state.meshQueue : 0;
    const danger = computeDanger(state, hp, maxHp, air, maxAir);
    const siegePhase = state.siege?.phase === "night" ? "Ночь" : "День";
    const biome = biomeLabel(state.player?.biome);
    const nearestLocation = nearestLocationForPlayer(state.player);
    const passiveTargetDist = Number.isFinite(state.interactionTarget?.distance) ? state.interactionTarget.distance : Infinity;
    const blockTargetDist = Number.isFinite(state.target?.distance) ? state.target.distance : Infinity;
    const showPassiveTarget =
      state.interactionTarget?.type === "passive" && (!state.target.hit || passiveTargetDist <= blockTargetDist + 0.25);

    if (quickStats) {
      quickStats.classList.remove("danger-low", "danger-medium", "danger-high");
      quickStats.classList.add(`danger-${danger.level}`);
      quickStats.textContent = `${danger.label} | Биом:${biome} | Осада:${siegePhase} | HP:${hpLabel} | Air:${airLabel} | Aggro:${mobCount} | Passive:${passiveCount} | Follow:${followerCount} | FPS:${fpsDisplay} | MeshQ:${meshQueue}`;
    }

    const selectedSlot = currentHotbarSlots(state)[selectedHotbar] ?? HOTBAR_SLOTS[0];
    if (showPassiveTarget) {
      const label = passiveLabel(state.interactionTarget.kind);
      const dist = Number.isFinite(state.interactionTarget.distance) ? state.interactionTarget.distance.toFixed(1) : "--";
      const mode = state.interactionTarget.following ? "следует" : "ПКМ: кормить";
      targetInfo.textContent = `Цель: ${label} (${dist}м, ${mode})`;
    } else if (state.target.hit) {
      const blockName = BLOCK_DEF[state.target.block].name;
      const breakHardness = Number.isFinite(state.target.breakHardness) ? state.target.breakHardness : 0;
      const breakProgress = Number.isFinite(state.target.breakProgress) ? state.target.breakProgress : 0;
      const breakPct = breakHardness > 0 ? Math.round(clamp(breakProgress / breakHardness, 0, 1) * 100) : 0;
      const breakLabel = breakHardness > 0 ? ` | break:${breakPct}%` : "";
      targetInfo.textContent = `Цель: ${blockName} @ ${state.target.x}, ${state.target.y}, ${state.target.z}${breakLabel}`;
    } else {
      targetInfo.textContent = "Цель: ---";
    }

    if (locationText) {
      if (nearestLocation) {
        const dist = Math.round(nearestLocation.dist);
        const biome = biomeLabel(nearestLocation.biome);
        locationText.textContent = `Локация: ${nearestLocation.name} (${nearestLocation.type}, ${biome}) ~${dist}м`;
      } else {
        locationText.textContent = "Локация: ---";
      }
    }

    const inventoryEntries = Object.entries(state.inventory)
      .filter(([, qty]) => qty > 0)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .slice(0, 6)
      .map(([id, qty]) => {
        const itemId = Number(id);
        const name = BLOCK_DEF[itemId]?.name ?? ITEM_DEF[itemId]?.name ?? id;
        return `${name}:${qty}`;
      })
      .join(" | ");
    let durabilityLabel = "";
    if (selectedSlot?.kind === "item") {
      const maxDurability = Number(ITEM_DEF[selectedSlot.id]?.durabilityMax ?? 0);
      const currentDurability = Number(state.player?.toolDurability?.[selectedSlot.id]);
      if (maxDurability > 0 && Number.isFinite(currentDurability)) {
        durabilityLabel = ` | Dur:${Math.max(0, Math.floor(currentDurability))}/${maxDurability}`;
      }
    }
    inventoryText.textContent = `Инвентарь: ${inventoryEntries || "пусто"} | Слот:${slotLabel(selectedSlot)}${durabilityLabel}`;

    const recipeHints = state.recipes.map((r) => `${r.id}: ${r.in} -> ${r.out}`).join(" | ");
    const prefix = state.craftMessage ? `${state.craftMessage}. ` : "";
    craftText.textContent = `${prefix}Крафт: Z/X/C/V/B/N/G/H/J/K. ${recipeHints}`;

    renderStatIcons(heartsRow, hp, maxHp, "icon-heart-full", "icon-heart-half", "icon-heart-empty");
    renderStatIcons(hungerRow, stamina, maxStamina, "icon-hunger-full", "icon-hunger-half", "icon-hunger-empty");

    if (xpFill) {
      const ratio = clamp(xp / Math.max(1, xpToNext), 0, 1);
      xpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
    if (xpLabel) {
      xpLabel.textContent = `Lv ${xpLevel}`;
    }

    if (actionCooldownFill) {
      const actionCooldown = Number.isFinite(state.player?.actionCooldown) ? state.player.actionCooldown : 0;
      const actionCooldownMax = Number.isFinite(state.player?.actionCooldownMax) ? state.player.actionCooldownMax : 0.12;
      const ratio = clamp(1 - actionCooldown / Math.max(0.001, actionCooldownMax), 0, 1);
      actionCooldownFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
      actionCooldownFill.style.opacity = (0.3 + ratio * 0.7).toFixed(2);
    }

    if (breakOverlay) {
      const breakHardness = Number.isFinite(state.target?.breakHardness) ? state.target.breakHardness : 0;
      const breakProgress = Number.isFinite(state.target?.breakProgress) ? state.target.breakProgress : 0;
      const ratio = breakHardness > 0 ? clamp(breakProgress / breakHardness, 0, 1) : 0;
      breakOverlay.style.opacity = ratio > 0 ? (0.16 + ratio * 0.84).toFixed(2) : "0";
      breakOverlay.style.transform = `scale(${(0.72 + ratio * 0.34).toFixed(3)}) rotate(45deg)`;
    }

    const headingDeg = headingFromYaw(state.player?.yaw ?? 0);
    if (compassText) {
      compassText.textContent = `${headingLabel(headingDeg)} ${Math.round(headingDeg)}°`;
    }
    if (coordsText) {
      const px = Math.floor(state.player?.x ?? 0);
      const py = Math.floor(state.player?.y ?? 0);
      const pz = Math.floor(state.player?.z ?? 0);
      coordsText.textContent = `x:${px} y:${py} z:${pz}`;
    }

    const signature = hotbarSignature(state);
    if (signature !== lastHotbarSignature) {
      buildHotbarUI(state);
    }
  }

  function onResize() {
    renderer.resize(win.innerWidth, win.innerHeight, win.devicePixelRatio || 1);
  }

  function pushEntitiesToRenderer(state) {
    if (typeof renderer.setMobs !== "function") return;
    const hostile = Array.isArray(state?.mobs)
      ? state.mobs.map((mob) => ({ ...mob, kind: mob.kind ?? "hostile", category: "hostile" }))
      : [];
    const passive = Array.isArray(state?.passives)
      ? state.passives.map((entity) => ({
          ...entity,
          kind: entity.kind ?? "sheep",
          category: "passive",
          health: 6,
          maxHealth: 6,
        }))
      : [];
    renderer.setMobs([...hostile, ...passive]);
  }

  function updateSceneOverlays(state) {
    if (sunDisc) {
      const t = ((state.dayTime ?? 0) % 1 + 1) % 1;
      const x = 8 + t * 84;
      const y = 18 - Math.sin((t - 0.25) * Math.PI * 2) * 9;
      const daylight = clamp(0.5 + 0.5 * Math.sin(t * Math.PI * 2), 0, 1);
      sunDisc.style.left = `${x.toFixed(2)}%`;
      sunDisc.style.top = `${clamp(y, 8, 28).toFixed(2)}%`;
      sunDisc.style.opacity = (0.4 + daylight * 0.6).toFixed(2);
      sunDisc.style.filter = `saturate(${(0.7 + daylight * 0.5).toFixed(2)})`;

      if (moonDisc) {
        const moonX = (x + 50) % 100;
        const moonY = 18 - Math.sin((t + 0.25) * Math.PI * 2) * 9;
        moonDisc.style.left = `${moonX.toFixed(2)}%`;
        moonDisc.style.top = `${clamp(moonY, 8, 30).toFixed(2)}%`;
        moonDisc.style.opacity = ((1 - daylight) * 0.9).toFixed(2);
      }
      if (starField) {
        const night = clamp((0.52 - daylight) / 0.52, 0, 1);
        starField.style.opacity = (night * 0.88).toFixed(2);
      }
    }

    if (heldItem) {
      const selected = currentHotbarSlots(state)[selectedHotbar] ?? HOTBAR_SLOTS[0];
      const def = slotDefinition(selected);
      const color = def?.color ?? [185, 185, 185];
      const motion = Math.hypot(state.player?.x ?? 0, state.player?.z ?? 0);
      const bob = Math.sin(motion * 1.6 + performance.now() * 0.007) * 4.5;
      if (selected?.kind === "item" && def?.toolType === "sword") {
        heldItem.style.clipPath = "polygon(45% 0%, 58% 0%, 64% 62%, 84% 70%, 80% 82%, 60% 76%, 58% 100%, 45% 100%, 42% 76%, 22% 82%, 18% 70%, 38% 62%)";
        heldItem.style.borderRadius = "10px";
        heldItem.style.background = `linear-gradient(165deg, rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.98) 0%, rgba(240, 240, 240, 0.95) 45%, rgba(102, 102, 102, 0.88) 100%)`;
        heldItem.style.transform = `translateY(${bob.toFixed(2)}px) rotate(-24deg)`;
      } else if (selected?.kind === "item" && def?.toolType === "pickaxe") {
        heldItem.style.clipPath = "polygon(10% 28%, 82% 8%, 95% 18%, 42% 38%, 60% 54%, 52% 64%, 34% 48%, 26% 58%, 44% 82%, 36% 92%, 18% 68%, 0% 74%)";
        heldItem.style.borderRadius = "8px";
        heldItem.style.background = `linear-gradient(155deg, rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.97) 0%, rgba(220, 220, 220, 0.92) 40%, rgba(93, 93, 93, 0.88) 100%)`;
        heldItem.style.transform = `translateY(${bob.toFixed(2)}px) rotate(-18deg)`;
      } else if (selected?.kind === "item" && def?.toolType === "food") {
        heldItem.style.clipPath = "polygon(45% 0%, 72% 15%, 68% 34%, 80% 55%, 58% 92%, 35% 100%, 12% 76%, 18% 52%, 4% 32%, 22% 12%)";
        heldItem.style.borderRadius = "20px";
        heldItem.style.background = `linear-gradient(160deg, rgba(244, 145, 42, 0.98) 0%, rgba(255, 196, 84, 0.94) 36%, rgba(88, 156, 64, 0.9) 100%)`;
        heldItem.style.transform = `translateY(${bob.toFixed(2)}px) rotate(-16deg)`;
      } else {
        heldItem.style.clipPath = "none";
        heldItem.style.borderRadius = "14px 12px 10px 20px";
        heldItem.style.background = `linear-gradient(155deg, rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.96) 0%, rgba(235, 235, 235, 0.92) 42%, rgba(92, 92, 92, 0.88) 100%)`;
        heldItem.style.transform = `translateY(${bob.toFixed(2)}px) rotate(-12deg)`;
      }
    }
  }

  function drawRadar(state) {
    if (!radarCtx || !radarCanvas || !radarVisible || !state?.player) return;
    const ctx = radarCtx;
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = Math.min(w, h) * 0.5 - 6;
    const range = 34;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(8, 15, 22, 0.62)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(184, 220, 255, 0.28)";
    ctx.lineWidth = 1;
    for (const mul of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * mul, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    const yaw = state.player.yaw ?? 0;
    const cosYaw = Math.cos(-yaw);
    const sinYaw = Math.sin(-yaw);

    const project = (wx, wz) => {
      const dx = wx - state.player.x;
      const dz = wz - state.player.z;
      const rx = dx * cosYaw - dz * sinYaw;
      const rz = dx * sinYaw + dz * cosYaw;
      const sx = cx + (rx / range) * radius;
      const sy = cy - (rz / range) * radius;
      const fromCenter = Math.hypot(sx - cx, sy - cy);
      if (fromCenter > radius - 2) return null;
      return [sx, sy];
    };

    if (Array.isArray(worldLocations)) {
      for (const loc of worldLocations) {
        const p = project(loc.x, loc.z);
        if (!p) continue;
        const color =
          loc.type === "castle"
            ? "rgba(255, 210, 132, 0.95)"
            : loc.type === "village"
              ? "rgba(151, 241, 180, 0.95)"
              : "rgba(160, 198, 255, 0.95)";
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(p[0] - 2), Math.round(p[1] - 2), 4, 4);
      }
    }

    if (Array.isArray(state.passives)) {
      ctx.fillStyle = "rgba(149, 241, 161, 0.9)";
      for (const entity of state.passives) {
        const p = project(entity.x, entity.z);
        if (!p) continue;
        ctx.fillRect(Math.round(p[0] - 1), Math.round(p[1] - 1), 2, 2);
      }
    }

    if (Array.isArray(state.mobs)) {
      ctx.fillStyle = "rgba(255, 124, 124, 0.95)";
      for (const mob of state.mobs) {
        const p = project(mob.x, mob.z);
        if (!p) continue;
        ctx.fillRect(Math.round(p[0] - 2), Math.round(p[1] - 2), 4, 4);
      }
    }

    ctx.fillStyle = "rgba(235, 245, 255, 1)";
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx - 3, cy - 3);
    ctx.lineTo(cx + 3, cy - 3);
    ctx.closePath();
    ctx.fill();
  }

  function lockPointer() {
    if (settingsPanelOpen) {
      const closed = closeSettingsPanel(false);
      if (!closed) return;
    }
    if (doc.pointerLockElement !== canvas) {
      canvas.requestPointerLock();
    }
  }

  const connection = createServerConnection({
    win,
    onInit({ snapshot: initSnapshot, worldMeta, meshUpdates }) {
      snapshot = initSnapshot;
      worldLocations = Array.isArray(worldMeta?.locations) ? worldMeta.locations : [];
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
      pushEntitiesToRenderer(snapshot);
      buildHotbarUI(snapshot);
      updateHud(snapshot);
      updateSceneOverlays(snapshot);
    },
    onFrame({ snapshot: nextSnapshot, meshUpdates }) {
      snapshot = nextSnapshot;
      renderer.applyMeshUpdates(meshUpdates);
      pushEntitiesToRenderer(snapshot);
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
    if (code === "KeyV") {
      connection.craft("glass_from_sand");
    }
    if (code === "KeyB") {
      connection.craft("torch_from_wood");
    }
    if (code === "KeyN") {
      connection.craft("sandstone_from_sand");
    }
    if (code === "KeyG") {
      connection.craft("wooden_pickaxe");
    }
    if (code === "KeyH") {
      connection.craft("stone_pickaxe");
    }
    if (code === "KeyJ") {
      connection.craft("wooden_sword");
    }
    if (code === "KeyK") {
      connection.craft("carrot_bundle");
    }
  }

  function setupSettingsControls() {
    if (!hasSettingsUi) return;

    const applyPreviewPatch = (next) => {
      if (settingsPanelOpen) settingsDirty = true;
      if (closeConfirmOpen) closeConfirmOpen = false;
      applySettingsPatch(next, { persist: false, refreshUi: false });
      refreshSettingsUi();
      refreshStatusText();
    };

    const onInputChange = () => {
      applyPreviewPatch({
        mouseSensitivity: Number(mouseSensitivityInput.value),
        invertY: invertYInput.checked,
        sprintLock: sprintLockInput.checked,
        exposure: Number(exposureInput.value),
        fogNear: Number(fogNearInput.value),
        fogFar: Number(fogFarInput.value),
        vignetteStrength: Number(vignetteStrengthInput.value),
      });
    };

    tabControlsBtn.addEventListener("click", () => setSettingsTab("controls"));
    tabGraphicsBtn.addEventListener("click", () => setSettingsTab("graphics"));

    mouseSensitivityInput.addEventListener("input", onInputChange);
    invertYInput.addEventListener("change", onInputChange);
    sprintLockInput.addEventListener("change", onInputChange);
    exposureInput.addEventListener("input", onInputChange);
    fogNearInput.addEventListener("input", onInputChange);
    fogFarInput.addEventListener("input", onInputChange);
    vignetteStrengthInput.addEventListener("input", onInputChange);

    if (hasPresetUi) {
      presetLowBtn.addEventListener("click", () => applyPreviewPatch(GRAPHICS_PRESETS.low));
      presetMediumBtn.addEventListener("click", () => applyPreviewPatch(GRAPHICS_PRESETS.medium));
      presetHighBtn.addEventListener("click", () => applyPreviewPatch(GRAPHICS_PRESETS.high));
      resetSettingsBtn.addEventListener("click", () => applyPreviewPatch(DEFAULT_SETTINGS));
    }

    if (hasApplyUi) {
      cancelSettingsBtn.addEventListener("click", () => closeSettingsPanel(false));
      applySettingsBtn.addEventListener("click", () => closeSettingsPanel(true));
    }
    if (hasResumeUi) {
      saveResumeBtn.addEventListener("click", () => {
        const closed = closeSettingsPanel(true, true);
        if (closed) {
          lockPointer();
        }
      });
    }

    if (hasCloseConfirmUi) {
      closeConfirmDiscardBtn.addEventListener("click", () => closeSettingsPanel(false, true));
      closeConfirmContinueBtn.addEventListener("click", () => setCloseConfirmOpen(false));
      closeConfirmApplyBtn.addEventListener("click", () => closeSettingsPanel(true, true));
    }
  }

  function setupInput() {
    win.addEventListener("keydown", (event) => {
      const { code, key } = event;

      if (hasSettingsUi && code === "KeyO") {
        event.preventDefault();
        if (!settingsPanelOpen) {
          openSettingsPanel();
          if (doc.pointerLockElement === canvas) {
            doc.exitPointerLock();
          }
        } else {
          const closed = closeSettingsPanel(false);
          if (closed) {
            lockPointer();
          }
        }
        return;
      }

      if (hasSettingsUi && code === "Escape" && settingsPanelOpen) {
        event.preventDefault();
        if (closeConfirmOpen) {
          setCloseConfirmOpen(false);
        } else {
          closeSettingsPanel(false);
        }
        return;
      }

      if (settingsPanelOpen) return;

      if (/^[1-9]$/.test(key)) {
        const slotCount = snapshot?.hotbar?.length ?? HOTBAR_SLOTS.length;
        selectedHotbar = clamp(Number(key) - 1, 0, Math.max(0, slotCount - 1));
      }

      if (code === "KeyW") input.forward = true;
      if (code === "KeyS") input.backward = true;
      if (code === "KeyA") input.left = true;
      if (code === "KeyD") input.right = true;
      if (code === "Space") input.jump = true;
      if (code === "ShiftLeft" || code === "ShiftRight") input.sprint = true;
      if (code === "CapsLock") {
        applySettingsPatch({ sprintLock: !sprintLock });
      }
      if (code === "KeyI") {
        applySettingsPatch({ invertY: !invertY });
      }
      if (code === "KeyM") {
        radarVisible = !radarVisible;
        refreshRadarVisibility();
      }
      if (code === "BracketLeft") {
        applySettingsPatch({ mouseSensitivity: mouseSensitivity - 0.0002 });
      }
      if (code === "BracketRight") {
        applySettingsPatch({ mouseSensitivity: mouseSensitivity + 0.0002 });
      }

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

      yaw = normalizeAngle(yaw - event.movementX * mouseSensitivity);
      const ySign = invertY ? 1 : -1;
      pitch += event.movementY * mouseSensitivity * ySign;
      pitch = clamp(pitch, -1.54, 1.54);
    });

    win.addEventListener("contextmenu", (event) => event.preventDefault());

    doc.addEventListener("pointerlockchange", () => {
      refreshStatusText();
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

    connection.setInput({
      ...input,
      sprint: input.sprint || sprintLock,
    });
    connection.setView({ yaw, pitch });
    connection.setSelectedHotbar(selectedHotbar);

    if (snapshot && renderCamera) {
      const smooth = 0.35;
      renderCamera.x = lerp(renderCamera.x, snapshot.player.x, smooth);
      renderCamera.y = lerp(renderCamera.y, snapshot.player.y + PLAYER.eyeHeight, smooth);
      renderCamera.z = lerp(renderCamera.z, snapshot.player.z, smooth);
      renderCamera.yaw = lerpAngle(renderCamera.yaw, snapshot.player.yaw, smooth);
      renderCamera.pitch = lerp(renderCamera.pitch, snapshot.player.pitch, smooth);

      renderer.render({
        x: renderCamera.x,
        y: renderCamera.y,
        z: renderCamera.z,
        yaw: renderCamera.yaw,
        pitch: renderCamera.pitch,
        dayTime: snapshot.dayTime,
        biome: snapshot.player?.biome ?? "plains",
      });

      updateHud(snapshot);
      updateSceneOverlays(snapshot);
      drawRadar(snapshot);
    }

    requestAnimationFrame(tick);
  }

  function start() {
    onResize();
    win.addEventListener("resize", onResize);

    applyRenderSettings();
    seedStarField();
    refreshRadarVisibility();
    setupInput();
    setupSettingsControls();
    refreshHintText();
    refreshSettingsUi();
    refreshStatusText();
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
