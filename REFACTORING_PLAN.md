# План рефакторинга «Полигон» (battler-proto)

## Цели

1. **Функциональное разделение ответственности**: каждый модуль отвечает за одну сквозную функцию (например, `shadows.ts` — за все тени в игре, `lighting.ts` — за всё освещение, `electricity.ts` — за всё электричество и молнии), а не за конкретную сущность.
2. **Оптимальный размер файлов**: разбить мега-файлы (1000–2275 строк) на логичные блоки по ~150–550 строк без чрезмерного дробления.
3. **Внешние YAML-конфиги баланса**: вынести все игровые/балансные константы в `config/*.yml` на верхнем уровне проекта с автоматической компиляцией на этапе сборки (Vite + esbuild, без новых зависимостей, с HMR в dev-режиме).
4. **Очистка и дедупликация**: удалить мёртвый код и убрать неоправданное дублирование.
5. **Сохранение поведения**: 100% сохранение игровой логики, визуального вида, звука и прохождение `npm run build` + `npm test`.

---

## Этап 1. Конфиги баланса (`config/*.yml`) и загрузчик YAML

- [x] `scripts/yamlPlugin.ts` (или `.mjs`) — zero-dependency парсер YAML + плагины для Vite (`vite.config.ts`) и `esbuild` (для `npm test`). Поддержка: объекты по отступам, inline и блочные массивы, числа, булевы, строки в кавычках/без, комментарии `#`.
- [x] `config/arena.yml` — арена (`arenaRadius`, `spawnRadius`, `dropInDuration`, `edgeDangerRatio`, `fighterRadius`), раунд (`simDt`, `roundDuration`, `roundEndDelay`, `baseGameSpeed`), HP (`hpBlocks`, `hpPerBlock`), физика движения (`moveSpeed`, `accelRate`, `velocityDrag`, множители скорости при блоке/атаке, `electrocuteDuration`, `ringOutLaunchSpeed`), буфер ввода (`abilityBufferTtl`).
- [x] `config/combat.yml` — характеристики способностей `jab`, `push`, `block`, `dash` (углы конусов в градусах `coneDeg` вместо косинусов), параметры блока (`blockFacingDeg`, `blockCounterStun`, `blockedKbMult`, `attackerRecoil`) и хитстана (`hitstunJab`, `hitstunPush`).
- [x] `config/god-mode.yml` — шкала энергии (`maxEnergy`, `blocks`, `gainJab`, `gainPush`, `gainRoundWinBlocks`) и параметры God Mode (`passiveDrainPerSec`, `actionEnergyCost`, `activationDuration`, `moveSpeedMult`, `jabDamageBlocks`, `jabExtraReach`, `jabKbMult`, `pushKbMult`, `pushBlockedKbMult`, `incomingKbMult`, `dashCdMult`, `blockActiveMult`, `blastKnockback`, `blastHitstun`, `respawnMinDist`, `respawnMaxDist`, `respawnEdgeMargin`).
- [x] `config/ai.yml` — параметры `BotAI` (`repeatJabChances`, дистанции инстинкта края/блока/удара, шансы реакции, таймеры стрейфа и задержек атаки).
- [x] `config/visuals.yml` — палитра (`PALETTE`), параметры камеры (`camMinDist`, `camMaxDist`, `camVictoryDist`, `godModeZoomMult`), параметры арены (`rimSegments`, `rimSegmentGap`, `rimArcSteps`, координаты генератора и размеры оффскрин-текстур).
- [x] `src/config.ts` — типизированная загрузка `config/*.yml`, расчёт производных констант (`MAX_HP`, `EDGE_DANGER_THRESHOLD`, `ABILITY_SPECS` с `coneCos`, и т.д.).
- [x] `src/vite-env.d.ts` — декларация `*.yml`.

---

## Этап 2. Ядро, симуляция и ввод (`src/types.ts`, `src/sim/`, `src/input/`)

- [x] `src/types.ts` — интерфейсы состояния/событий/команд, общие утилиты (`clamp`, `normalizeAngle`, `lerpAngle`, `easeOutCubic`, `easeOutExpo`, `stepSpring`, `mulberry32`, `getEffectiveAbilitySpec`, `getPhaseDuration`, `computeActionPhase`). Реэкспорт ключевых констант из `src/config.ts` при необходимости для удобства.
- [x] `src/storage.ts` — без структурных изменений (использует `MAX_ENERGY` из `src/config.ts`).
- [x] `src/sim/physics.ts` — движение, ускорение/трение, `dropTimer`, коллизии тел (`resolveBodyCollision`), физика `roundOver` (конвульсии на краю и вылет в пропасть, плавное торможение победителя).
- [x] `src/sim/combat.ts` — `tickFighterCooldowns`, `tryStartAbility`, `evaluateAttackHit`, `applyAttackOutcome`, очистка действия (`clearFighterAction` — дедупликация 5 повторяющихся блоков сброса `action`/`actionPhase`/`actionElapsed`).
- [x] `src/sim/match.ts` — `createFighter`, `createInitialSimState`, `resetRound`, `pickGodRespawnPosition`, `cloneFighterState`, `cloneSimState`, `addBlueEnergy`, логика God Mode (активация, blast, дренаж), `finishRound`, `resolveRoundEndChecks`, оркестратор `stepSim`.
- [x] `src/sim/botAi.ts` — `BotAI`, переведённый на константы из `config/ai.yml`.
- [x] `src/input/inputLogic.ts` — чистый DOM-free `InputLogic`.
- [x] `src/input/inputController.ts` — DOM-адаптер `InputController` (клавиатура, мобильный джойстик, pointer-кнопки).

---

## Этап 3. Рендеринг по выполняемым функциям (`src/render/`)

Чёткое разделение слоёв пайплайна (удаление `floatingTexts`, `screenToWorld`, вынос общих утилит):

- [x] `src/render/camera.ts` — `CameraController`: viewport/resize, CSS-переменные арены, динамическая камера (`duel`/`fighter`/`point`), зум, screen shake, `hitstopTimer`, `beginWorld` / `endWorld`.
- [x] `src/render/decals.ts` — `DecalLayer`: offscreen-канвас боевых декалей, единый хелпер `withArenaClip()` (убирает дублирование настройки клиппинга в 5 методах), `stampOilSplatter`, `stampScorchMark`, `stampSkidScuff`, `stampRingOutBurn`, `stampDropCrater`, `reset`, `draw`.
- [x] `src/render/environment.ts` — `EnvironmentScene`: запекание статического фона свалки (без теней платформы/пропов — они в `shadows.ts`), запекание пола арены, пропы окружения (корпуса), зрители-боты (генерация, физика прыжков/волнения, отрисовка тел, события сварки/чантов).
- [x] `src/render/shadows.ts` — `ShadowRenderer`: **все тени в игре** — тень подвесной платформы арены, тени пропов, тени зрителей, контактные и направленные тени бойцов от прожекторов, тень и прицел при drop-in, тени поднятых рук при праздновании, тени обломков при KO.
- [x] `src/render/lighting.ts` — `LightingSystem`: **всё освещение в игре** — состояние и трекинг прожекторов, световые пятна на полу, объёмные лучи и корпуса прожекторов, подсветка от электрического края (`rimWallLight`), отблеск края на корпусах бойцов (`rimSheen`), световые пятна вокруг пропов и генератора.
- [x] `src/render/electricity.ts` — `ElectricitySystem`: **всё электричество и молнии** — примитивы `drawLightningPolyline`/`drawLightningBolt`, сегменты края и их тремор, `computeSegmentDanger`, неоновые трубки и сегментные молнии края, тянущиеся разряды края, кабель от генератора, контр-шок блока, схождение молний при активации God Mode, разряды по корпусу и рукам бойца.
- [x] `src/render/fighters.ts` — `FighterRenderer`: интерполяция бойцов, состояние пружин (`FighterVisual`), расчёт поз (`computeTargetPose`), отрисовка геометрии дронов (ноги, шасси, энергощит, руки/инструменты, голова/оптика), полоса входа в воздух при drop-in, затемнение при падении и отрисовка обломков KO (`ScrapPart`). Без теней, света и молний.
- [x] `src/render/vfx.ts` — `VfxSystem`: пыль/угли, частицы/искры (единый спавнер искр убирает повторение boilerplate), дым, следы рывка (`ghosts`) и ударов (`afterimages`), shockwaves, сварочные искры и чанты зрителей, маркер игрока, экранная виньетка God Mode.
- [x] `src/render/renderer.ts` — главный оркестратор `Renderer`: связывает все системы, маршрутизирует `SimEvent`, обновляет кадр и вызывает слои в строгом порядке.

---

## Этап 4. Аудио, UI, стили и точка входа

- [x] `src/audio/soundEngine.ts` — `SoundEngine` (AudioContext, masterGain, compressor, шумовой буфер, mute, общие примитивы синтеза `playElectricSnap`, `scheduleScrapClank`, `playNoiseBurst`, роутинг `SimEvent`).
- [x] `src/audio/ambient.ts` — непрерывный эмбиент электричества края, скандирующая толпа и `playCrowdVictory`.
- [x] `src/audio/sfx.ts` — одноразовые SFX боя и God Mode (`playHit`, `playGodSwing`, `playBlock`, `playDash`, `playRingOut`, `playExplosion`, `playElectrocute`, `playEnergyReady`, `playGodActivate`, `playGodBlast`, `playDropImpact`).
- [x] `src/ui/hud.ts` — DOM HUD (без лишнего дробления, ~430 строк).
- [x] `src/ui/windowControls.ts` — `detectMobileDevice`, fullscreen API, меню-поповер, mute-кнопка, сброс матча, синхронизация desktop/mobile.
- [x] `src/ui/i18n.ts` — локализация RU/EN (перенос без лишнего дробления).
- [x] `src/styles/`:
  - `index.css` — импорты
  - `base.css` — сброс, canvas, top-bar, центр/таймер/скорость, угловые кнопки, меню, debug (удалены мёртвые `.debug-speed*`, `.speed-presets*`, `.debug-check*`)
  - `bars.css` — HP-блоки + шкала энергии + их `@keyframes`
  - `controls.css` — нижний док, Unlock Power, SVG-молнии кнопок, PC WASD и ромб способностей
  - `mobile.css` — мобильные контролы и overrides
- [x] `src/main.ts` — компактная точка входа (~140 строк): сборка модулей, игровой цикл, троттлинг сохранения энергии.

---

## Этап 5. Тесты, верификация и документация

- [x] Разделить `tests/sim.test.ts` на 3 файла:
  - `tests/helpers.ts` — общие тестовые утилиты
  - `tests/sim.test.ts` — симуляция боя, God Mode, энергия, раунды
  - `tests/ai-input.test.ts` — `BotAI` и `InputLogic`
  - `tests/storage-config.test.ts` — `storage` (миграции) + валидация YAML-парсера и `config/*.yml`
- [x] Обновить скрипт `npm test` в `package.json` (запуск всех `tests/*.test.ts` с подключением YAML-плагина `esbuild`).
- [x] Проверить `npm run build` (TypeScript strict + Vite bundle) и `npm test` (все тесты зелёные).
- [x] Синхронизировать `AGENTS.md` под финальную структуру проекта.
