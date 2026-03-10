# Stage 2 Architecture

## Что сделано в Stage 2

- Убран CPU per-pixel raycasting из рендера: теперь WebGL + чанковые меши.
- Введена authoritative simulation модель: клиент не мутирует мир напрямую.
- Добавлен транспортный слой `serverConnection` с двумя режимами:
  - `worker` (предпочтительный): сервер в Web Worker
  - `local` (fallback): сервер в том же потоке
- Инвентарь и крафт выделены в отдельные серверные модули.
- Добавлена snapshot interpolation на клиенте для плавности движения.
- Добавлены здоровье игрока, fall damage и respawn в authoritative simulation.
- Добавлены воздух, удушье под водой и пассивная регенерация здоровья.
- Добавлены базовые hostile mobs: серверный спавн, преследование, контактный урон, LOS и блокировка рельефом/стенами.
- Добавлен режим «осада»: ночью мобы быстрее/опаснее, днем пассивнее.
- Добавлены builder-мобы: ночью часть мобов возводит мини-замки и штурмовые рампы (серверная симуляция, authoritative block placement).
- Добавлены POI-локации в генерацию мира: замки и аванпосты, передаются в world meta.
- Добавлены деревни, дома, факельные посты и облачный слой в генерации мира.
- Добавлены биомы (равнины/пустыня/тайга/саванна) и биомные палитры материалов для деревень/замков/аванпостов.
- Добавлены пассивные мобы (животные/жители) и передача их через authoritative snapshot.
- HUD расширен до сердец/сытости/XP, добавлен визуальный квадратный sun overlay.
- Добавлены HUD-радар, компас/координаты, ночной слой неба (луна+звезды), индикатор перезарядки удара.
- Рендер блоков расширен до процедурных материалов (material + face type в меш-вершинах) и биомного тона sky/fog.
- Добавлены tool-slots в хотбар (кирки/меч), серверный mining progress и tool-tier урон/добыча.
- Добавлена durability-модель инструментов с сохранением в persistence и серверный mob-loot при убийствах.
- Добавлено взаимодействие с пассивными мобами: кормление морковью и follow-режим (authoritative AI state).
- Добавлена привязь пассивных мобов поводком с радиусом удержания (server-side tether state + HUD).
- Улучшен визуальный пайплайн: снижена шумность процедурных материалов, добавлен `Texture noise` в graphics settings и компактный HUD-режим (`F1`).

## Компоненты

### Мир и чанки

- `src/game/world.js`
- Chunk size: `16`
- Greedy meshing (слияние граней одинакового блока) + only-visible faces
- Dirty chunks + mesh cache versions
- `drainChangedMeshes()` для передачи измененных мешей клиенту

### Сервер симуляции

- `src/server/simulation.js`
- Владение сервером:
  - физика игрока,
  - break/place,
  - target validation raycast,
  - инвентарь,
  - крафт,
  - persistence dump/save.

### Worker-слой

- `src/server/serverWorker.js`
- Протокол сообщений:
  - `init` (с загрузкой persistence),
  - `frame` (snapshot + meshUpdates),
  - `input` / `look` / `select` / `craft`,
  - `flush` / `persist`.

### Клиентский runtime

- `src/game/game.js`
- `src/game/serverConnection.js`
- Клиент:
  - отправляет input/look/select/craft,
  - получает snapshot + mesh updates,
  - интерполирует камеру,
  - рендерит WebGL.

## Поток кадра

1. Клиент отправляет input/look в connection.
2. Authoritative server делает tick.
3. Сервер отправляет `snapshot + meshUpdates`.
4. Клиент применяет mesh updates и рендерит интерполированное состояние.

## Остаточные ограничения

- Сетевой мультиплеер пока не добавлен (есть подготовленная модель транспорта).
- Persistence в worker-режиме идет через transport (flush/persist), не через прямой `localStorage` внутри worker.
- Нет delta-compression snapshots и rollback/reconciliation клиентского предсказания.
