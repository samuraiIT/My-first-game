# My first game (MVP)

My first game - open-source Minecraft-подобный sandbox-прототип на JavaScript/WebGL.

Текущий статус: **MVP для публичной разработки на GitHub**.

## Что уже есть

- Воксельный мир с чанками и greedy meshing.
- Authoritative симуляция (server worker + локальный fallback).
- Строительство/добыча блоков, серверная валидация действий.
- Инвентарь, хотбар, крафт, инструменты и прочность.
- День/ночь, биомы, базовые POI-локации (деревни/замки/аванпосты).
- Враждебные и пассивные мобы.
- Бой, урон, HP, air (удушье под водой), respawn.
- HUD (HP/stamina/XP, target info, enemy HP, compass, radar).
- Настройки управления и графики.
- Тесты и базовый бенчмарк.

## Быстрый старт

Требования:

- Node.js 20+
- npm 10+
- Python 3 (для локального статического сервера)

Запуск:

```bash
npm install
npm run start
```

Открыть в браузере: `http://localhost:4173`

Если после обновлений видишь старый UI/логику, сделай hard refresh: `Ctrl+Shift+R`.

## Запуск через Docker

Требования:

- Docker Desktop или Docker Engine + Docker Compose

Сборка образа:

```bash
docker compose build
```

Запуск в фоне (чтобы работало после выхода из терминала):

```bash
docker compose up -d
```

Запуск одной командой (с пересборкой и в фоне):

```bash
docker compose up -d --build
```

Или через npm-скрипты:

```bash
npm run docker:up
```

После запуска игра доступна на `http://localhost:4173`.

Проверка, что сервис работает:

```bash
docker compose ps
docker compose logs -f --tail=100
```

Остановить просмотр логов: `Ctrl+C` (контейнер продолжит работать).

Остановка контейнеров:

```bash
docker compose down
```

Автоперезапуск после рестарта хоста уже включен в `docker-compose.yml`:

- `restart: unless-stopped`

## Управление

- `W/A/S/D` - движение
- `Space` - прыжок, а в воде всплытие
- `Shift` - бег, а в воде ныряние
- `ЛКМ` - ломать блок / бить моба
- `ПКМ` - ставить блок / кормить / привязывать (в зависимости от предмета)
- `1..9` - слот хотбара
- `Z X C V B N G H J K L` - быстрый крафт
- `O` / `Esc` - настройки
- `M` - радар on/off
- `F1` - compact HUD
- `F2` - clean HUD

Подробно по механикам: [User Guide](./docs/user-guide.md)

## Документация

Для игроков:

- [User Guide](./docs/user-guide.md)

Для разработчиков:

- [Developer Guide](./docs/developer-guide.md)
- [Architecture Overview](./docs/architecture-overview.md)
- [Stage 1 Architecture](./docs/stage-1-architecture.md)
- [Stage 2 Architecture](./docs/stage-2-architecture.md)
- [MVP Roadmap](./docs/roadmap.md)
- [GitHub Rollout Guide](./docs/github-rollout.md)

## Скрипты

- `npm run start` - запуск локального сервера
- `npm run serve` - alias для запуска
- `npm run test` - автотесты (`node:test`)
- `npm run bench` - синтетический бенч генерации/мешинга/тика
- `npm run docker:build` - собрать Docker image
- `npm run docker:run` - запустить образ напрямую
- `npm run docker:up` - запуск через docker compose
- `npm run docker:down` - остановка docker compose

## Open-source процесс

- Лицензия: [MIT](./LICENSE)
- Как контрибьютить: [CONTRIBUTING](./CONTRIBUTING.md)
- Code of Conduct: [CODE_OF_CONDUCT](./CODE_OF_CONDUCT.md)
- Безопасность: [SECURITY](./SECURITY.md)
- История изменений: [CHANGELOG](./CHANGELOG.md)

## MVP ограничения

- Нет полноценного сетевого мультиплеера между отдельными клиентами/хостами.
- AI мобов и pathfinding упрощены.
- Нет продвинутого освещения (torch-light propagation, GI).
- Крафт и контент ограничены текущим набором рецептов/блоков/сущностей.

## План ближайших этапов

- Сетевой мультиплеер (authoritative dedicated server).
- Репликация снапшотов с оптимизацией трафика.
- Улучшение pathfinding и боевого AI.
- Расширение контента (новые блоки, мобы, рецепты, структуры).
- Более глубинная графика (мягкие тени, лучшее освещение, постэффекты).
