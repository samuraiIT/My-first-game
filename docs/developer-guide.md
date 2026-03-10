# Developer Guide

Документ для разработчиков, которые хотят развивать проект.

## 1. Стек

- Язык: JavaScript (ES Modules)
- Клиент: Vanilla JS + WebGL
- Серверная симуляция: JS (worker/local)
- Тесты: `node:test`
- Бенч: Node-скрипт

## 2. Требования окружения

- Node.js 20+
- npm 10+
- Python 3
- Современный браузер с WebGL

## 3. Быстрый старт для разработки

```bash
npm install
npm run start
npm run test
npm run bench
```

### Docker-вариант

```bash
docker compose up --build
```

или

```bash
npm run docker:up
```

Сервис поднимается на `http://localhost:4173`.

## 4. Структура проекта

- `src/main.js` - входная точка клиента
- `src/game/` - клиентская часть
- `src/server/` - authoritative simulation и worker
- `tests/` - unit/integration tests
- `scripts/` - служебные benchmark scripts
- `docs/` - архитектура и гайды

## 5. Ключевые модули

Клиент:

- `src/game/game.js` - игровой runtime, input, HUD, связь с сервером
- `src/game/webglRenderer.js` - WebGL рендер чанков, мобов и визуальных эффектов
- `src/game/serverConnection.js` - transport-слой (worker/local)
- `src/game/world.js` - chunk data, генерация, greedy meshing
- `src/game/raycast.js` - voxel raycast
- `src/game/storage.js` - local persistence helpers

Сервер:

- `src/server/simulation.js` - authoritative physics/combat/crafting/spawn
- `src/server/inventory.js` - инвентарь
- `src/server/crafting.js` - рецепты и крафт
- `src/server/serverWorker.js` - worker host и протокол

## 6. Архитектурные принципы

- Мир и игрок модифицируются только в authoritative simulation.
- Клиент не является источником истины для game state.
- Снимки состояния (`snapshot`) отправляются на клиент; клиент рендерит и интерполирует.
- Сетевой слой абстрагирован через `serverConnection`.

Дополнительно:

- [Architecture Overview](./architecture-overview.md)
- [Stage 2 Architecture](./stage-2-architecture.md)

## 7. Как добавить новую фичу

### Новый блок

1. Добавь константу и описание в `src/game/constants.js`.
2. Учти генерацию/правила размещения в `src/game/world.js` и/или `src/server/simulation.js`.
3. Протести взаимодействия (добыча, коллизии, рендер).

### Новый предмет или инструмент

1. Добавь item definition в `src/game/constants.js`.
2. Обнови урон/прочность/использование в `src/server/simulation.js`.
3. Добавь/обнови рецепт в `src/server/crafting.js`.
4. Добавь тесты на крафт и боевую логику.

### Новый моб

1. Добавь серверную логику поведения в `src/server/simulation.js`.
2. Добавь клиентскую визуализацию в `src/game/webglRenderer.js`.
3. Обнови HUD/таргетинг при необходимости.
4. Добавь integration tests.

## 8. Тестирование

Обязательный минимум перед PR:

```bash
npm run test
```

Рекомендуется дополнительно:

```bash
npm run bench
```

Что покрывается тестами:

- world generation / chunk meshing
- server simulation (бой, физика, осада, вода)
- inventory/crafting
- storage parsing/validation
- raycast

## 9. Производительность

- Избегай лишних аллокаций в горячих циклах.
- Для чанков обновляй только dirty mesh.
- В AI и коллизиях проверяй локальные зоны, не весь мир.
- Проверяй FPS и `npm run bench` после крупных изменений.

## 10. Правила внесения изменений

- Не ломай существующие тесты.
- Изменения в геймплее сопровождай тестами.
- Обновляй документацию вместе с фичей.
- Делай небольшие, логически завершенные коммиты.

Формальные правила: [CONTRIBUTING](../CONTRIBUTING.md)

## 11. Отладка

- В браузере: DevTools Console для runtime-ошибок.
- Если модуль не подхватился после правки: `Ctrl+Shift+R`.
- Проверяй, что сервер запущен именно на `4173`.
- Для контейнера проверяй статус: `docker compose ps` и логи: `docker compose logs -f`.
