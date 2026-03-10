# Contributing Guide

Спасибо за вклад в My first game.

## 1. Перед началом

1. Открой issue с описанием проблемы/идеи.
2. Дождись короткого согласования подхода.
3. Создай ветку от актуального `main`.

Примеры имен веток:

- `feat/mob-combat-balance`
- `fix/water-air-regression`
- `docs/user-guide-update`

## 2. Локальная разработка

```bash
npm install
npm run test
npm run start
```

## 3. Минимальные требования к PR

- Изменение решает одну цель (без лишнего scope).
- Проходят тесты: `npm run test`.
- Для геймплейных изменений добавлены/обновлены тесты.
- Обновлена документация (`README` и/или `docs/*`).
- Нет сломанных регрессий в управлении, бою, строительстве, сохранениях.

## 4. Стиль коммитов

Рекомендуемый формат:

- `feat: ...`
- `fix: ...`
- `docs: ...`
- `refactor: ...`
- `test: ...`
- `chore: ...`

Примеры:

- `feat: improve hostile mob model and add visible weapon`
- `fix: restore swimming controls in water physics`

## 5. Код-стайл и архитектура

- Используй ESM и текущий стиль проекта.
- Не добавляй лишние зависимости без обоснования.
- Сохраняй принцип authoritative simulation.
- Не дублируй константы, используй `constants.js`.

## 6. Тестирование и валидация

Обязательно:

```bash
npm run test
```

Опционально (для performance-sensitive PR):

```bash
npm run bench
```

## 7. Review checklist

- Логика корректна и воспроизводима.
- Нет очевидных регрессий по FPS.
- UI/HUD не перекрывается и читаем.
- Ошибки в консоли браузера отсутствуют.

## 8. Security

Не публикуй уязвимости в открытых issue. Используй приватный канал из [SECURITY.md](./SECURITY.md).
