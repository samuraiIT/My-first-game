# VoxelCraft Prototype

Minecraft-подобный вертикальный срез (Stage 1): мир, движение, блоки, сохранение.

## Запуск

```bash
cd /opt/myproject/minecraft-clone
npm run start
```

Открыть в браузере:

- `http://localhost:4173`

## Управление

- `W/A/S/D` - движение
- `Space` - прыжок
- `Shift` - бег
- ЛКМ - ломать блок
- ПКМ - ставить блок
- `1..7` - выбор блока

## Скрипты

- `npm run start` - статический сервер
- `npm run test` - unit/integration тесты ядра
- `npm run bench` - бенч генерации мира и raycast

## Структура

- `src/game/constants.js` - константы
- `src/game/world.js` - мир/генерация/патчи
- `src/game/raycast.js` - DDA raycast
- `src/game/storage.js` - сохранения
- `src/game/game.js` - рендер, физика, input, loop
- `tests/*` - тесты ядра
- `scripts/bench-world.mjs` - бенчмарки
- `docs/stage-1-architecture.md` - архитектура этапа
