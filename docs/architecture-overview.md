# Architecture Overview

Текущая архитектура ориентирована на авторитетную симуляцию и масштабирование через чанки.

## 1. Верхнеуровневая схема

1. Клиент собирает input и взгляд игрока.
2. `serverConnection` отправляет input в worker/local simulation.
3. Серверный тик обновляет физику/мир/мобов.
4. Сервер возвращает `snapshot` и `meshUpdates`.
5. Клиент интерполирует и рендерит кадр через WebGL.

## 2. Подсистемы

### Клиент

- `game.js` - оркестрация кадра, HUD, ввод, настройки.
- `webglRenderer.js` - рендер мешей чанков и мобов.
- `serverConnection.js` - транспорт между клиентом и authoritative simulation.

### Сервер

- `simulation.js` - источник истины (player state, мир, инвентарь, бой, мобы).
- `inventory.js` + `crafting.js` - доменная логика инвентаря и рецептов.
- `serverWorker.js` - worker runtime и обработчик сообщений.

### Данные

- Мир хранится чанками с greedy-mesh подготовкой.
- Сохранение состояния через storage helpers.
- Снимки состояния сериализуются для клиента.

## 3. Authoritative контракт

Клиент может только просить действие:

- move/look/select/craft
- break/place/attack/use

Сервер:

- валидирует,
- применяет в game state,
- возвращает новое состояние.

Это снижает риск рассинхрона и упрощает дальнейший переход к сетевому мультиплееру.

## 4. Рендер

- Chunk meshes обновляются инкрементально (dirty queue).
- Мобы рендерятся как процедурные составные модели.
- Постобработка задается параметрами (exposure, fog, vignette, texture noise).

## 5. Точки расширения

- Выделение dedicated server transport.
- Delta snapshots + reconciliation.
- Расширение AI/pathfinding.
- Lighting model (block lights, shadows).

## 6. Риски и техдолг

- Пока нет сетевого протокола для внешних клиентов.
- Детерминизм симуляции ограничен floating-point и частотой тиков.
- Отсутствует персистентное серверное хранилище вне local storage transport.

