# GitHub Rollout Guide

Пошаговая инструкция для публикации текущего MVP в GitHub.

## 1. Проверить ветку и статус

```bash
git branch --show-current
git status
```

Целевая ветка для этого этапа: `public/mvp-oss`.

## 2. Подключить remote (если еще не подключен)

```bash
git remote add origin <GITHUB_REPO_URL>
```

Проверка:

```bash
git remote -v
```

## 3. Отправить ветку на GitHub

```bash
git push -u origin public/mvp-oss
```

## 4. Создать Pull Request

Рекомендуемый flow:

1. Base: `main`
2. Compare: `public/mvp-oss`
3. Проверить, что CI зеленый
4. Добавить краткое описание и риски

## 5. Релизная проверка перед merge

- `npm run test` - pass
- `npm run bench` - pass
- локальный запуск (`npm run start`) - smoke pass
- Docker запуск (`docker compose up --build`) - smoke pass

## 6. После merge

1. Создать тег версии (если нужен релиз):

```bash
git checkout main
git pull
git tag v2.0.0
git push origin v2.0.0
```

2. Обновить `CHANGELOG.md` (перенести пункты из `Unreleased` в новую версию).
3. Создать GitHub Release с описанием изменений.

## 7. Частые проблемы

### Ошибка авторизации при push

- Настрой `gh auth login` или Personal Access Token.
- Проверь права на репозиторий.

### CI падает

- Локально повтори `npm run test`.
- Проверь, что `package-lock.json` актуален.

### Docker в Linux требует sudo

- Добавь пользователя в группу docker:

```bash
sudo usermod -aG docker $USER
newgrp docker
```

