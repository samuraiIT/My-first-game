export function createInventory(initial = {}) {
  const items = new Map();

  function normalizeId(itemId) {
    if (typeof itemId === "number") return itemId;
    const asNumber = Number(itemId);
    return Number.isFinite(asNumber) && String(asNumber) === String(itemId) ? asNumber : itemId;
  }

  function add(itemId, count = 1) {
    if (!Number.isFinite(count) || count <= 0) return;
    const id = normalizeId(itemId);
    items.set(id, (items.get(id) ?? 0) + Math.floor(count));
  }

  function has(itemId, count = 1) {
    const id = normalizeId(itemId);
    return (items.get(id) ?? 0) >= count;
  }

  function remove(itemId, count = 1) {
    const id = normalizeId(itemId);
    if (!has(id, count)) return false;

    const left = (items.get(id) ?? 0) - Math.floor(count);
    if (left <= 0) {
      items.delete(id);
    } else {
      items.set(id, left);
    }

    return true;
  }

  function count(itemId) {
    return items.get(normalizeId(itemId)) ?? 0;
  }

  function toObject() {
    const out = {};
    for (const [id, value] of items.entries()) {
      out[id] = value;
    }
    return out;
  }

  function isEmpty() {
    return items.size === 0;
  }

  for (const [itemId, value] of Object.entries(initial)) {
    const qty = Number(value);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    add(itemId, qty);
  }

  return {
    add,
    has,
    remove,
    count,
    toObject,
    isEmpty,
  };
}
