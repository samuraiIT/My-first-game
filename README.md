# VoxelCraft Prototype

Minecraft-подобный прототип, Stage 2+:

- Chunked world format
- Chunk mesh rendering via WebGL
- Greedy meshing for chunk surfaces
- Authoritative simulation (worker mode + local fallback)
- Modular inventory and crafting
- Snapshot interpolation on client
- Fall damage + health/respawn (authoritative server)
- Oxygen/drowning + passive regeneration
- Hostile mobs (authoritative spawn/chase/attack)
- Animated mob rendering + HUD danger indicator (SAFE/CAUTION/DANGER)
- Pixel-style shading (noise detail), квадратное солнце и облачный слой
- Siege cycle: ночью мобы агрессивнее, днем пассивнее
- Builder-мобы строят мини-замки и штурмовые рампы во время ночной осады
- POI-локации на карте: замки, аванпосты и деревни
- Пассивные мобы (свиньи/овцы/коровы/курицы/жители) с простым поведением
- HUD в стиле Minecraft: сердца, сытость (stamina), XP-уровень и полоска опыта
- Расширенный HUD: компас/координаты, круговой радар мобов/локаций и индикатор перезарядки удара
- Небо день/ночь: солнце, луна и звездный слой
- Биомы и материалы: равнины, пустыня, тайга, саванна + биомные версии деревень/замков
- Процедурные материалы блоков в шейдере (псевдо-текстуры) + биомный тон неба/тумана
- Инструменты в хотбаре (кирки/меч) и серверный прогресс ломания блока (держать ЛКМ)
- Прочность инструментов (durability), износ при добыче/бою и выпадение лута с мобов
- Морковь как предмет еды: кормление пассивных мобов (ПКМ) и режим следования за игроком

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
- ЛКМ по мобу в прицеле - атака моба (урон зависит от выбранного инструмента)
- ПКМ - ставить блок
- ПКМ с морковью в руке - покормить животное в прицеле, чтобы оно следовало за игроком
- Хотбар содержит инструменты + строительные блоки
- Строй 2-блочные стены и ямы: мобы теперь блокируются рельефом
- HUD показывает ближайшую локацию (замок/аванпост)
- `M` - включить/скрыть радар
- `1..8` - выбор слота хотбара
- `Z` - крафт: доски из дерева
- `X` - крафт: камень из земли
- `C` - крафт: песок из камня
- `V` - крафт: стекло из песка
- `B` - крафт: факелы из дерева
- `N` - крафт: песчаник из песка
- `G` - крафт: деревянная кирка
- `H` - крафт: каменная кирка
- `J` - крафт: деревянный меч
- `K` - крафт: пучок моркови

## Скрипты

- `npm run start` - статический сервер
- `npm run test` - unit/integration тесты
- `npm run bench` - бенч генерации/мешинга/raycast/server tick

## Структура

- `src/game/constants.js` - игровые константы
- `src/game/world.js` - chunk data format, генерация, меши чанков
- `src/game/raycast.js` - DDA raycast
- `src/game/webglRenderer.js` - WebGL renderer
- `src/game/serverConnection.js` - worker/local transport layer
- `src/game/storage.js` - persistence helpers
- `src/game/game.js` - клиентский runtime
- `src/server/simulation.js` - authoritative simulation
- `src/server/serverWorker.js` - worker runtime
- `src/server/inventory.js` - inventory model
- `src/server/crafting.js` - crafting recipes
- `tests/*` - тесты
- `scripts/bench-world.mjs` - бенчмарки
- `docs/stage-1-architecture.md` - архитектура stage 1
- `docs/stage-2-architecture.md` - архитектура stage 2
