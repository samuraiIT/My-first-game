# Changelog

All notable changes to this project are documented in this file.

## [Unreleased]

### Added

- Docker distribution files (`Dockerfile`, `docker-compose.yml`, `.dockerignore`).
- Docker npm scripts for build/run/up/down automation.
- GitHub rollout guide with release checklist.
- Open-source repository package for public GitHub development.
- MIT license.
- Contributing guide.
- Code of Conduct.
- Security policy.
- GitHub issue and PR templates.
- CI workflow for tests.
- Detailed user and developer documentation.

### Changed

- Project/game naming updated to `My first game` in UI and metadata.
- Docker Compose no longer uses fixed `container_name` to avoid name conflicts on repeated runs.

## [2.0.0] - 2026-03-10

### Added

- Chunked world + greedy meshing + WebGL pipeline.
- Authoritative simulation (worker mode + local fallback).
- Inventory/crafting modules.
- Hostile and passive mobs.
- Siege cycle, builder mobs, assault ramps, and generated locations.
- HUD improvements, radar/compass, day-night overlays, target/enemy HP widgets.
- Water mechanics (swim, air, drown), combat iteration, durability, loot.
