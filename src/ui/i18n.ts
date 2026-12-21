export type Locale = 'ru' | 'en';

export type CrowdChantKind = 'hit' | 'block' | 'ring_out';

export interface TranslationStrings {
  'page.title': string;
  'page.appTitle': string;
  'fullscreen.enter': string;
  'fullscreen.exit': string;
  'menu.label': string;
  'menu.language': string;
  'menu.uiTheme': string;
  'menu.uiThemeAria': string;
  'menu.uiThemeAnalog': string;
  'menu.uiThemeClassic': string;
  'menu.sound': string;
  'menu.soundOn': string;
  'menu.soundOff': string;
  'menu.resetProgress': string;
  'confirm.resetProgressTitle': string;
  'confirm.resetProgressBody': string;
  'confirm.cancel': string;
  'confirm.reset': string;
  'lang.switchAria': string;
  'fighter.blue.full': string;
  'fighter.blue.short': string;
  'fighter.red.full': string;
  'fighter.red.short': string;
  'hp.blueAria': string;
  'hp.redAria': string;
  'speed.groupAria': string;
  'speed.pause': string;
  'speed.normal': string;
  'speed.normalAria': string;
  'speed.x2': string;
  'speed.x3': string;
  'result.ringOut': string;
  'result.ko': string;
  'result.timeout': string;
  'result.blueWins': string;
  'result.redWins': string;
  'result.draw': string;
  'energy.label': string;
  'power.unlock': string;
  'ability.jab.name': string;
  'ability.push.name': string;
  'ability.block.name': string;
  'ability.dash.name': string;
  'mobile.controlsAria': string;
  'mobile.tag.jab': string;
  'mobile.tag.push': string;
  'mobile.tag.block': string;
  'mobile.tag.dash': string;
  'debug.title': string;
  'debug.toggleTitle': string;
  'debug.slowmo': string;
  'debug.fillEnergy': string;
  'debug.unlockAllChips': string;
  'debug.addCredits': string;
  // Economy & Credits
  'credits.label': string;
  'credits.short': string;
  'credits.notEnough': string;
  'credits.max': string;
  'brain.buyCell': string;
  'brain.cellsMax': string;
  'brain.slotUpgradeTitle': string;
  'brain.slotUpgradeBtn': string;
  'brain.slotUpgradeNeed': string;
  'brain.slotStatGrade': string;
  'brain.slotStatMaxChip': string;
  'brain.slotStatSockets': string;
  'brain.slotStatChance': string;
  'brain.slotStatCooldown': string;
  'brain.slotSocketsAndOr': string;
  'ctx.upgradeSlot': string;
  'info.nextGradeTitle': string;
  'info.upgradeBtn': string;
  'info.sellValue': string;
  'stat.cooldown': string;
  'stat.damage': string;
  'stat.reach': string;
  'stat.knockback': string;
  'stat.blockedKb': string;
  'stat.shieldDur': string;
  'stat.dashSpeed': string;
  'stat.moveSpeed': string;
  'stat.edgeSense': string;
  'stat.range': string;
  'stat.reroll': string;
  'stat.chance': string;
  'stat.energyGain': string;
  'stat.blastKb': string;
  'stat.minStun': string;
  'stat.parryWindow': string;
  'stat.cellCdBonus': string;
  'stat.windup': string;
  'stat.stunBonus': string;
  'stat.godDrain': string;
  'stat.cdMult': string;
  // Brain / Inventory / Shop UI
  'nav.brain': string;
  'nav.inventory': string;
  'nav.inventoryShort': string;
  'nav.shop': string;
  'nav.achievements': string;
  'nav.ladder': string;
  'ladder.tab': string;
  'ladder.yourBrainCost': string;
  'ladder.tierEnemyCost': string;
  'ladder.currentTier': string;
  'ladder.peakTier': string;
  'ladder.tiersListTitle': string;
  'ladder.inspectEnemyBtn': string;
  'ladder.strengthShort.weak': string;
  'ladder.strengthShort.medium': string;
  'ladder.strengthShort.strong': string;
  'badge.new': string;
  'achievements.tab': string;
  'achievements.completed': string;
  'achievements.rewardInventory': string;
  'achievements.rewardShop': string;
  'achievements.rewardTier1': string;
  'achievements.rewardTier2': string;
  'achievements.rewardTier3': string;
  'brain.gradeLockedTier': string;
  'achievements.toastTitle': string;
  'onboarding.gotIt': string;
  'onboarding.arrowHint': string;
  'onboarding.banner.chips_intro': string;
  'onboarding.banner.multi_sockets': string;
  'onboarding.banner.cell_reorder': string;
  'onboarding.banner.slot_upgrades': string;
  'onboarding.banner.chip_upgrades': string;
  'onboarding.banner.movement': string;
  'onboarding.banner.cell_expansion': string;
  'ach.first_god_mode_used.title': string;
  'ach.first_god_mode_used.desc': string;
  'ach.jab_hits_15.title': string;
  'ach.jab_hits_15.desc': string;
  'ach.push_hits_10.title': string;
  'ach.push_hits_10.desc': string;
  'ach.ring_outs_3.title': string;
  'ach.ring_outs_3.desc': string;
  'ach.dashes_12.title': string;
  'ach.dashes_12.desc': string;
  'ach.ko_kills_3.title': string;
  'ach.ko_kills_3.desc': string;
  'ach.low_hp_win_1.title': string;
  'ach.low_hp_win_1.desc': string;
  'ach.enemy_kills_8.title': string;
  'ach.enemy_kills_8.desc': string;
  'ach.ring_outs_8.title': string;
  'ach.ring_outs_8.desc': string;
  'ach.slot_upgraded_1.title': string;
  'ach.slot_upgraded_1.desc': string;
  'ach.god_mode_activations_5.title': string;
  'ach.god_mode_activations_5.desc': string;
  'ach.parries_15.title': string;
  'ach.parries_15.desc': string;
  'ach.brain_cells_5.title': string;
  'ach.brain_cells_5.desc': string;
  'ach.enemy_kills_25.title': string;
  'ach.enemy_kills_25.desc': string;
  'ach.stun_hits_15.title': string;
  'ach.stun_hits_15.desc': string;
  'ach.brain_cells_6.title': string;
  'ach.brain_cells_6.desc': string;
  'ach.god_mode_kills_50.title': string;
  'ach.god_mode_kills_50.desc': string;
  'ach.god_mode_activations_10.title': string;
  'ach.god_mode_activations_10.desc': string;
  'ach.reach_tier_5.title': string;
  'ach.reach_tier_5.desc': string;
  'ach.reach_tier_10.title': string;
  'ach.reach_tier_10.desc': string;
  'ach.reach_tier_15.title': string;
  'ach.reach_tier_15.desc': string;
  'brain.title': string;
  'enemy.inspectBtn': string;
  'enemy.modalTitle': string;
  'enemy.tierLabel': string;
  'enemy.strength.weak': string;
  'enemy.strength.medium': string;
  'enemy.strength.strong': string;
  'enemy.ladderProgress': string;
  'enemy.chipHint': string;
  'brain.close': string;
  'brain.movement': string;
  'brain.colCond': string;
  'brain.colAct': string;
  'brain.colMod': string;
  'brain.colCondFull': string;
  'brain.colActFull': string;
  'brain.colModFull': string;
  'brain.cellLabel': string;
  'brain.emptySlot': string;
  'brain.operatorAnd': string;
  'brain.operatorOr': string;
  'brain.operatorTitle': string;
  'brain.moveCellUp': string;
  'brain.moveCellDown': string;
  'brain.dragCell': string;
  'brain.stats.prefix': string;
  'brain.stats.pending': string;
  'brain.stats.triggers': string;
  'brain.stats.successes': string;
  'brain.stats.tooltip': string;
  'inventory.tab': string;
  'inventory.empty': string;
  'inventory.dropToUnequip': string;
  'shop.tab': string;
  'shop.freeTestPrice': string;
  'shop.locked': string;
  'shop.buyAndEquipTitle': string;
  'shop.buyAndEquipPrompt': string;
  'shop.buyAndEquipBtn': string;
  'shop.upgradeAndEquipTitle': string;
  'shop.upgradeAndEquipPrompt': string;
  'shop.buyUpgradeAndEquipPrompt': string;
  'shop.slotUpgradeCostLabel': string;
  'shop.chipCostLabel': string;
  'shop.totalCostLabel': string;
  'shop.upgradeAndEquipBtn': string;
  'shop.buyUpgradeAndEquipBtn': string;
  'shop.priceLabel': string;
  'shop.cat.movement': string;
  'shop.cat.condition': string;
  'shop.cat.action': string;
  'shop.cat.modifier': string;
  'chip.kind.movement': string;
  'chip.kind.condition': string;
  'chip.kind.action': string;
  'chip.kind.modifier': string;
  'chip.gradeLabel': string;
  'ctx.upgrade': string;
  'ctx.upgradeSoon': string;
  'ctx.unequip': string;
  'ctx.sell': string;
  'ctx.buy': string;
  'ctx.info': string;
  'info.title': string;
  'info.cooldownCost': string;
  'info.chanceMult': string;
  'info.compatible': string;
  'info.owned': string;
  'info.equipped': string;
  'info.unlock': string;
  'info.close': string;
  'info.compat.movement': string;
  'info.compat.condition': string;
  'info.compat.conditionNonFirst': string;
  'info.compat.action': string;
  'info.compat.godModeAction': string;
  'info.compat.energySiphon': string;
  'info.compat.attackMod': string;
  'info.compat.anyMod': string;
  'info.compat.blockMod': string;
  'info.compat.godModeMod': string;
  // Chips
  'chip.move_default.name': string;
  'chip.move_default.short': string;
  'chip.move_default.detail': string;
  'chip.move_brawler.name': string;
  'chip.move_brawler.short': string;
  'chip.move_brawler.detail': string;
  'chip.move_sumo.name': string;
  'chip.move_sumo.short': string;
  'chip.move_sumo.detail': string;
  'chip.cond_near_edge.name': string;
  'chip.cond_near_edge.short': string;
  'chip.cond_near_edge.detail': string;
  'chip.cond_enemy_near_edge.name': string;
  'chip.cond_enemy_near_edge.short': string;
  'chip.cond_enemy_near_edge.detail': string;
  'chip.cond_enemy_windup.name': string;
  'chip.cond_enemy_windup.short': string;
  'chip.cond_enemy_windup.detail': string;
  'chip.cond_enemy_stunned.name': string;
  'chip.cond_enemy_stunned.short': string;
  'chip.cond_enemy_stunned.detail': string;
  'chip.cond_enemy_in_range.name': string;
  'chip.cond_enemy_in_range.short': string;
  'chip.cond_enemy_in_range.detail': string;
  'chip.cond_enemy_not_blocking.name': string;
  'chip.cond_enemy_not_blocking.short': string;
  'chip.cond_enemy_not_blocking.detail': string;
  'chip.cond_enemy_far.name': string;
  'chip.cond_enemy_far.short': string;
  'chip.cond_enemy_far.detail': string;
  'chip.cond_low_hp.name': string;
  'chip.cond_low_hp.short': string;
  'chip.cond_low_hp.detail': string;
  'chip.cond_enemy_low_hp.name': string;
  'chip.cond_enemy_low_hp.short': string;
  'chip.cond_enemy_low_hp.detail': string;
  'chip.cond_always.name': string;
  'chip.cond_always.short': string;
  'chip.cond_always.detail': string;
  'chip.cond_prev_cell_on_cooldown.name': string;
  'chip.cond_prev_cell_on_cooldown.short': string;
  'chip.cond_prev_cell_on_cooldown.detail': string;
  'chip.cond_prev_cell_on_cooldown.unlock': string;
  'chip.cond_god_ready.name': string;
  'chip.cond_god_ready.short': string;
  'chip.cond_god_ready.detail': string;
  'chip.cond_god_ready.unlock': string;
  'chip.act_dash.name': string;
  'chip.act_dash.short': string;
  'chip.act_dash.detail': string;
  'chip.act_block.name': string;
  'chip.act_block.short': string;
  'chip.act_block.detail': string;
  'chip.act_push.name': string;
  'chip.act_push.short': string;
  'chip.act_push.detail': string;
  'chip.act_jab.name': string;
  'chip.act_jab.short': string;
  'chip.act_jab.detail': string;
  'chip.act_quick_jab.name': string;
  'chip.act_quick_jab.short': string;
  'chip.act_quick_jab.detail': string;
  'chip.act_heavy_smash.name': string;
  'chip.act_heavy_smash.short': string;
  'chip.act_heavy_smash.detail': string;
  'chip.act_god_mode.name': string;
  'chip.act_god_mode.short': string;
  'chip.act_god_mode.detail': string;
  'chip.act_god_mode.unlock': string;
  'chip.mod_energy_siphon.name': string;
  'chip.mod_energy_siphon.short': string;
  'chip.mod_energy_siphon.detail': string;
  'chip.mod_energy_siphon.unlock': string;
  'chip.mod_heavy_impact.name': string;
  'chip.mod_heavy_impact.short': string;
  'chip.mod_heavy_impact.detail': string;
  'chip.mod_overclock.name': string;
  'chip.mod_overclock.short': string;
  'chip.mod_overclock.detail': string;
  'chip.mod_extended_reach.name': string;
  'chip.mod_extended_reach.short': string;
  'chip.mod_extended_reach.detail': string;
  'chip.mod_nano_patch.name': string;
  'chip.mod_nano_patch.short': string;
  'chip.mod_nano_patch.detail': string;
  'chip.mod_shock_capacitor.name': string;
  'chip.mod_shock_capacitor.short': string;
  'chip.mod_shock_capacitor.detail': string;
  'chip.mod_god_resonance.name': string;
  'chip.mod_god_resonance.short': string;
  'chip.mod_god_resonance.detail': string;
}

export type TranslationKey = keyof TranslationStrings;

interface LocalePack {
  strings: TranslationStrings;
  crowdChants: Record<CrowdChantKind, readonly string[]>;
}

const LOCALE_PACKS: Record<Locale, LocalePack> = {
  ru: {
    strings: {
      'page.title': 'ПОЛИГОН — Cyber-Sumo Autobattler',
      'page.appTitle': 'ПОЛИГОН',
      'fullscreen.enter': 'На весь экран',
      'fullscreen.exit': 'Выйти из полного экрана',
      'menu.label': 'Меню',
      'menu.language': 'Язык',
      'menu.sound': 'Звук',
      'menu.uiTheme': 'Интерфейс',
      'menu.uiThemeAria': 'Выбор стиля интерфейса',
      'menu.uiThemeAnalog': 'Аналог',
      'menu.uiThemeClassic': 'Классик',
      'menu.soundOn': 'ВКЛ',
      'menu.soundOff': 'ВЫКЛ',
      'menu.resetProgress': 'Сбросить прогресс',
      'confirm.resetProgressTitle': 'СБРОС ПРОГРЕССА',
      'confirm.resetProgressBody':
        'Сбросить весь прогресс, кредиты, мозг, инвентарь, достижения и энергию до состояния нового игрока?',
      'confirm.cancel': 'Отмена',
      'confirm.reset': 'Сбросить',
      'lang.switchAria': 'Выбор языка',
      'fighter.blue.full': 'Blue Team',
      'fighter.blue.short': 'Blue',
      'fighter.red.full': 'Red Team',
      'fighter.red.short': 'Red',
      'hp.blueAria': 'Блоки HP синего дрона',
      'hp.redAria': 'Блоки HP красного дрона',
      'speed.groupAria': 'Скорость игры',
      'speed.pause': 'Пауза',
      'speed.normal': 'Обычная скорость (1x)',
      'speed.normalAria': 'Обычная скорость',
      'speed.x2': 'Скорость x2',
      'speed.x3': 'Скорость x3',
      'result.ringOut': 'РИНГ-АУТ!',
      'result.ko': 'НОКАУТ!',
      'result.timeout': 'ВРЕМЯ ВЫШЛО!',
      'result.blueWins': 'ПОБЕДА',
      'result.redWins': 'ПОРАЖЕНИЕ',
      'result.draw': 'НИЧЬЯ',
      'energy.label': 'ЭНЕРГИЯ',
      'power.unlock': 'ВЫСВОБОДИТЬ СИЛУ',
      'ability.jab.name': 'Джеб',
      'ability.push.name': 'Толчок',
      'ability.block.name': 'Щит',
      'ability.dash.name': 'Рывок',
      'mobile.controlsAria': 'Мобильное управление',
      'mobile.tag.jab': 'ATK',
      'mobile.tag.push': 'SUMO',
      'mobile.tag.block': 'DEF',
      'mobile.tag.dash': 'EVA',
      'debug.title': 'DEBUG // ПОЛИГОН',
      'debug.toggleTitle': 'Свернуть/развернуть',
      'debug.slowmo': 'Слоу-мо 0.25x',
      'debug.fillEnergy': 'Зарядить 100%',
      'debug.unlockAllChips': 'Открыть все чипы',
      'debug.addCredits': '+500 CR',
      'credits.label': 'КРЕДИТЫ',
      'credits.short': 'CR',
      'credits.notEnough': 'Мало CR',
      'credits.max': 'МАКС',
      'brain.buyCell': 'Новая ячейка',
      'brain.cellsMax': 'Макс. ячеек',
      'brain.slotUpgradeTitle': 'АПГРЕЙД СЛОТА',
      'brain.slotUpgradeBtn': 'Улучшить слот',
      'brain.slotUpgradeNeed': 'Нужен слот',
      'brain.slotStatGrade': 'Грейд слота',
      'brain.slotStatMaxChip': 'Макс. грейд чипов',
      'brain.slotStatSockets': 'Сокеты чипов',
      'brain.slotStatChance': 'Базовый шанс ячейки',
      'brain.slotStatCooldown': 'Множитель КД ячейки',
      'brain.slotSocketsAndOr': '+ логика И / ИЛИ',
      'ctx.upgradeSlot': 'Апгрейд слота',
      'info.nextGradeTitle': 'СЛЕДУЮЩИЙ ГРЕЙД',
      'info.upgradeBtn': 'Апгрейд',
      'info.sellValue': 'Цена продажи',
      'stat.cooldown': 'Откат',
      'stat.damage': 'Урон',
      'stat.reach': 'Дальность',
      'stat.knockback': 'Отбрасывание',
      'stat.blockedKb': 'Толчок в блок',
      'stat.shieldDur': 'Длительность щита',
      'stat.dashSpeed': 'Скорость рывка',
      'stat.moveSpeed': 'Скорость движения',
      'stat.edgeSense': 'Реакция на край',
      'stat.range': 'Дистанция',
      'stat.reroll': 'Реролл',
      'stat.chance': 'Базовый шанс',
      'stat.energyGain': 'Заряд энергии',
      'stat.blastKb': 'Импульс взрыва',
      'stat.minStun': 'Мин. стан врага',
      'stat.parryWindow': 'Окно парирования',
      'stat.cellCdBonus': 'Бонус КД ячейки',
      'stat.windup': 'Замах',
      'stat.stunBonus': 'Длительность стана',
      'stat.godDrain': 'Пассивный дренаж',
      'stat.cdMult': 'Срез КД',
      'nav.brain': 'МОЗГ',
      'nav.inventory': 'ИНВЕНТАРЬ',
      'nav.inventoryShort': 'ИНВ',
      'nav.shop': 'МАГАЗИН',
      'nav.achievements': 'ДОСТИЖЕНИЯ',
      'nav.ladder': 'ТИРЫ',
      'ladder.tab': 'ТИРЫ',
      'ladder.yourBrainCost': 'Твой мозг',
      'ladder.tierEnemyCost': 'Враги тира',
      'ladder.currentTier': 'Текущий тир',
      'ladder.peakTier': 'Рекорд',
      'ladder.tiersListTitle': 'Прогресс по 20 весовым категориям',
      'ladder.inspectEnemyBtn': 'Мозг врага',
      'ladder.strengthShort.weak': 'Сл',
      'ladder.strengthShort.medium': 'Ср',
      'ladder.strengthShort.strong': 'Сил',
      'badge.new': 'NEW',
      'achievements.tab': 'ДОСТИЖЕНИЯ',
      'achievements.completed': 'ГОТОВО',
      'achievements.rewardInventory': 'В Инвентарь',
      'achievements.rewardShop': 'В Магазин',
      'achievements.rewardTier1': 'Открывает чипы и апгрейды T1 (G1)',
      'achievements.rewardTier2': 'Открывает чипы и апгрейды T2 (G2)',
      'achievements.rewardTier3': 'Открывает апгрейды T3 (G3)',
      'brain.gradeLockedTier': 'Откроется на тире',
      'achievements.toastTitle': 'ДОСТИЖЕНИЕ!',
      'onboarding.gotIt': 'Понятно',
      'onboarding.arrowHint': 'Перетащи чип в слот МОД в Мозге',
      'onboarding.banner.chips_intro': 'Чипы управляют дроном сверху вниз: УСЛОВИЕ запускает ДЕЙСТВИЕ, а МОДИФИКАТОР усиливает его (например, заряжает энергию).',
      'onboarding.banner.multi_sockets': 'Открыты мульти-сокеты! Докупай доп. слоты условий (И / ИЛИ) и модификаторов.',
      'onboarding.banner.cell_reorder': 'Открыта сортировка приоритетов! Перетаскивай ячейки (⋮⋮) — верхние срабатывают раньше.',
      'onboarding.banner.slot_upgrades': 'Ты получил первый G1-чип в Инвентарь! Улучшай слоты кнопкой ▲, чтобы ставить G1+.',
      'onboarding.banner.chip_upgrades': 'Слот улучшен! Теперь в меню чипа и окне «Инфо» доступна прокачка самих чипов (G0→G3).',
      'onboarding.banner.movement': 'Открыта строка ДВИЖЕНИЯ! Меняй стиль поведения дрона вверху Мозга и докупай чипы в Магазине.',
      'onboarding.banner.cell_expansion': 'Хватает кредитов на новую ячейку Мозга! Кнопка «+ Новая ячейка» появилась внизу списка.',
      'ach.first_god_mode_used.title': 'Пробуждение',
      'ach.first_god_mode_used.desc': 'Активируйте и завершите Режим Бога 1 раз.',
      'ach.jab_hits_15.title': 'Серия ударов',
      'ach.jab_hits_15.desc': 'Попадите Джебом 30 раз.',
      'ach.push_hits_10.title': 'Сила сумо',
      'ach.push_hits_10.desc': 'Попадите Толчком 3 раза.',
      'ach.ring_outs_3.title': 'Вышибала',
      'ach.ring_outs_3.desc': 'Вытолкните врага за край арены 1 раз.',
      'ach.dashes_12.title': 'Реактивные сопла',
      'ach.dashes_12.desc': 'Совершите Рывок 4 раза.',
      'ach.ko_kills_3.title': 'Добивание',
      'ach.ko_kills_3.desc': 'Уничтожьте врага нокаутом (KO) 8 раз.',
      'ach.low_hp_win_1.title': 'На грани',
      'ach.low_hp_win_1.desc': 'Победите в 4 раундах, имея 2 блока HP или меньше.',
      'ach.enemy_kills_8.title': 'Утилизатор',
      'ach.enemy_kills_8.desc': 'Уничтожьте 15 врагов.',
      'ach.ring_outs_8.title': 'Мастер ринг-аута',
      'ach.ring_outs_8.desc': 'Вытолкните врага за край арены 3 раза.',
      'ach.slot_upgraded_1.title': 'Разгон платы',
      'ach.slot_upgraded_1.desc': 'Улучшите любой слот Мозга до G1.',
      'ach.god_mode_activations_5.title': 'Всплеск силы',
      'ach.god_mode_activations_5.desc': 'Активируйте Режим Бога 4 раза.',
      'ach.parries_15.title': 'Крепость',
      'ach.parries_15.desc': 'Успешно парируйте удар 7 раз.',
      'ach.brain_cells_5.title': 'Пятое ядро',
      'ach.brain_cells_5.desc': 'Расширьте Мозг до 5 ячеек.',
      'ach.enemy_kills_25.title': 'Ликвидатор',
      'ach.enemy_kills_25.desc': 'Уничтожьте 45 врагов.',
      'ach.stun_hits_15.title': 'Высокое напряжение',
      'ach.stun_hits_15.desc': 'Попадите по оглушённому врагу 3 раза.',
      'ach.brain_cells_6.title': 'Каскадная сеть',
      'ach.brain_cells_6.desc': 'Расширьте Мозг до 6 ячеек.',
      'ach.god_mode_kills_50.title': 'Машина Бога',
      'ach.god_mode_kills_50.desc': 'Уничтожьте 14 ботов в Режиме Бога.',
      'ach.god_mode_activations_10.title': 'Апофеоз',
      'ach.god_mode_activations_10.desc': 'Активируйте Режим Бога 6 раз.',
      'ach.reach_tier_5.title': 'Выход в лигу T1',
      'ach.reach_tier_5.desc': 'Доберитесь до 5-го тира противников.',
      'ach.reach_tier_10.title': 'Выход в лигу T2',
      'ach.reach_tier_10.desc': 'Доберитесь до 10-го тира противников.',
      'ach.reach_tier_15.title': 'Выход в лигу T3',
      'ach.reach_tier_15.desc': 'Доберитесь до 15-го тира противников.',
      'brain.title': 'МОЗГ',
      'enemy.inspectBtn': 'Посмотреть мозг текущего противника',
      'enemy.modalTitle': 'МОЗГ ПРОТИВНИКА',
      'enemy.tierLabel': 'ТИР',
      'enemy.strength.weak': 'Слабый',
      'enemy.strength.medium': 'Средний',
      'enemy.strength.strong': 'Сильный',
      'enemy.ladderProgress': 'Серия:',
      'enemy.chipHint': 'Нажмите на любой чип противника, чтобы посмотреть его описание.',
      'brain.close': 'Закрыть',
      'brain.movement': 'ДВИЖЕНИЕ',
      'brain.colCond': 'УСЛ',
      'brain.colAct': 'ДЕЙСТ',
      'brain.colMod': 'МОД',
      'brain.colCondFull': 'УСЛОВИЕ',
      'brain.colActFull': 'ДЕЙСТВИЕ',
      'brain.colModFull': 'МОДИФИКАТОР',
      'brain.cellLabel': 'ЯЧЕЙКА',
      'brain.emptySlot': 'Пустой слот',
      'brain.operatorAnd': 'И',
      'brain.operatorOr': 'ИЛИ',
      'brain.operatorTitle': 'Переключить логику И / ИЛИ',
      'brain.moveCellUp': 'Поднять ячейку выше',
      'brain.moveCellDown': 'Опустить ячейку ниже',
      'brain.dragCell': 'Перетащить ячейку для смены приоритета',
      'brain.stats.prefix': 'Прошлый бой:',
      'brain.stats.pending': '—',
      'brain.stats.triggers': 'сраб.',
      'brain.stats.successes': 'усп.',
      'brain.stats.tooltip':
        'Статистика ячейки за прошлый бой: сколько раз сработала и сколько раз успешно (попадания, блоки, рывки)',
      'inventory.tab': 'ИНВЕНТАРЬ',
      'inventory.empty': 'Нет свободных чипов',
      'inventory.dropToUnequip': 'Сюда — снять чип',
      'shop.tab': 'МАГАЗИН',
      'shop.freeTestPrice': '0',
      'shop.locked': 'Закрыто',
      'shop.buyAndEquipTitle': 'ПОКУПКА ЧИПА',
      'shop.buyAndEquipPrompt': 'Нет свободных копий. Купить чип и установить в мозг?',
      'shop.buyAndEquipBtn': 'Купить и установить',
      'shop.upgradeAndEquipTitle': 'УЛУЧШЕНИЕ СЛОТА',
      'shop.upgradeAndEquipPrompt': 'Слот ниже грейда чипа. Улучшить слот и установить чип?',
      'shop.buyUpgradeAndEquipPrompt':
        'Слот ниже грейда чипа, а свободных копий нет. Улучшить слот, купить чип и установить?',
      'shop.slotUpgradeCostLabel': 'Апгрейд слота',
      'shop.chipCostLabel': 'Чип',
      'shop.totalCostLabel': 'Итого',
      'shop.upgradeAndEquipBtn': 'Улучшить и установить',
      'shop.buyUpgradeAndEquipBtn': 'Купить, улучшить и установить',
      'shop.priceLabel': 'Цена',
      'shop.cat.movement': 'ДВИЖЕНИЕ',
      'shop.cat.condition': 'УСЛОВИЯ',
      'shop.cat.action': 'ДЕЙСТВИЯ',
      'shop.cat.modifier': 'МОДИФИКАТОРЫ',
      'chip.kind.movement': 'Движение',
      'chip.kind.condition': 'Условие',
      'chip.kind.action': 'Действие',
      'chip.kind.modifier': 'Модификатор',
      'chip.gradeLabel': 'ГРЕЙД',
      'ctx.upgrade': 'Апгрейд',
      'ctx.upgradeSoon': 'Скоро',
      'ctx.unequip': 'Снять',
      'ctx.sell': 'Продать',
      'ctx.buy': 'Купить',
      'ctx.info': 'Инфо',
      'info.title': 'О ЧИПЕ',
      'info.cooldownCost': 'Вклад в КД ячейки',
      'info.chanceMult': 'Базовый шанс',
      'info.compatible': 'Совместимость',
      'info.owned': 'Всего в наличии',
      'info.equipped': 'Установлено в мозг',
      'info.unlock': 'Как открыть',
      'info.close': 'Закрыть',
      'info.compat.movement': 'Слот движения',
      'info.compat.condition': 'Слот условия',
      'info.compat.conditionNonFirst': 'Слот условия (ячейка #2 и ниже)',
      'info.compat.action': 'Слот действия',
      'info.compat.godModeAction': 'Только в паре с условием «Заряд Бога 100%»',
      'info.compat.energySiphon': 'Модификатор для атак или Энергощита',
      'info.compat.attackMod': 'Модификатор для атакующих действий',
      'info.compat.anyMod': 'Модификатор для любого действия',
      'info.compat.blockMod': 'Модификатор для Энергощита',
      'info.compat.godModeMod': 'Модификатор для Режима Бога',
      'chip.move_default.name': 'Базовый привод',
      'chip.move_default.short': 'Держит дистанцию, стрейфит и уходит от края.',
      'chip.move_default.detail':
        'Стандартный алгоритм перемещения: контролирует рабочую дистанцию до соперника, делает короткий отход после атаки, стрейфит и старается вернуться к центру при приближении к электрическому краю.',
      'chip.move_brawler.name': 'Берсерк',
      'chip.move_brawler.short': 'Агрессивный прессинг вплотную без отхода.',
      'chip.move_brawler.detail':
        'Удерживает минимальную дистанцию, не отступает после ударов и давит соперника на повышенной скорости.',
      'chip.move_sumo.name': 'Сумоист',
      'chip.move_sumo.short': 'Занимает центр арены и выдавливает врага к краю.',
      'chip.move_sumo.detail':
        'Стремится держаться на линии между центром арены и соперником, постоянно вытесняя врага ближе к электрифицированному краю.',
      'chip.cond_near_edge.name': 'У края арены',
      'chip.cond_near_edge.short': 'Срабатывает рядом с опасным краем арены.',
      'chip.cond_near_edge.detail':
        'Срабатывает, когда дрон оказывается вплотную к электрическому краю арены. Отлично подходит для защитного рывка к центру.',
      'chip.cond_enemy_near_edge.name': 'Враг у края',
      'chip.cond_enemy_near_edge.short': 'Срабатывает, когда соперник у края арены.',
      'chip.cond_enemy_near_edge.detail':
        'Возвращает true, если соперник оказался рядом с электрифицированным краем. Отлично сочетается с Толчком для ринг-аута.',
      'chip.cond_enemy_windup.name': 'Замах врага',
      'chip.cond_enemy_windup.short': 'Враг готовит удар вблизи.',
      'chip.cond_enemy_windup.detail':
        'Срабатывает в окно перед попаданием вражеского Джеба или Толчка в ближнем бою. Позволяет вовремя поднять щит или уклониться.',
      'chip.cond_enemy_stunned.name': 'Враг в стане',
      'chip.cond_enemy_stunned.short': 'Соперник оглушён рядом с вами.',
      'chip.cond_enemy_stunned.detail':
        'Срабатывает, пока соперник оглушён рядом с вами. Идеально для добивающего Толчка.',
      'chip.cond_enemy_in_range.name': 'Враг в радиусе',
      'chip.cond_enemy_in_range.short': 'Соперник находится в радиусе атаки.',
      'chip.cond_enemy_in_range.detail':
        'Срабатывает, когда соперник находится в радиусе атаки. Можно комбинировать с чипом «Враг без щита» через логику И.',
      'chip.cond_enemy_not_blocking.name': 'Враг без щита',
      'chip.cond_enemy_not_blocking.short': 'У соперника не активен энергощит.',
      'chip.cond_enemy_not_blocking.detail':
        'Возвращает true, пока у соперника не поднят энергощит. Комбинируется с «Враг в радиусе» через логику И, чтобы не бить в блок.',
      'chip.cond_enemy_far.name': 'Враг далеко',
      'chip.cond_enemy_far.short': 'Соперник далеко за пределами радиуса атаки.',
      'chip.cond_enemy_far.detail':
        'Возвращает true, когда между дронами большая дистанция. Подходит для быстрого сближения Рывком.',
      'chip.cond_low_hp.name': 'Низкое HP',
      'chip.cond_low_hp.short': 'У дрона осталось не более 2 блоков HP.',
      'chip.cond_low_hp.detail':
        'Возвращает true, когда запас прочности дрона опускается до 2 блоков HP или ниже. Полезно для защитных протоколов или экстренного Режима Бога.',
      'chip.cond_enemy_low_hp.name': 'Враг на последнем HP',
      'chip.cond_enemy_low_hp.short': 'У соперника остался последний блок HP.',
      'chip.cond_enemy_low_hp.detail':
        'Возвращает true, когда у соперника остался 1 блок HP или меньше. Удобно для агрессивного добивания.',
      'chip.cond_always.name': 'Всегда',
      'chip.cond_always.short': 'Всегда истинно (резервный триггер).',
      'chip.cond_always.detail':
        'Срабатывает без дополнительных проверок. Подходит для нижней резервной ячейки; на низких грейдах слегка увеличивает КД ячейки.',
      'chip.cond_prev_cell_on_cooldown.name': 'Каскад КД',
      'chip.cond_prev_cell_on_cooldown.short': 'Ячейка выше находится на откате.',
      'chip.cond_prev_cell_on_cooldown.detail':
        'Возвращает true, пока ячейка мозга непосредственно выше находится на откате. Позволяет выстраивать комбо-цепочки действий. Нельзя ставить в 1-ю ячейку.',
      'chip.cond_prev_cell_on_cooldown.unlock': 'Будет открываться за достижения в будущих обновлениях.',
      'chip.cond_god_ready.name': 'Заряд Бога 100%',
      'chip.cond_god_ready.short': 'Шкала режима Бога полностью заряжена.',
      'chip.cond_god_ready.detail':
        'Возвращает true, когда энергия достигла 100% и режим Бога ещё не активен. Необходим для установки чипа активации режима Бога.',
      'chip.cond_god_ready.unlock': 'Активируйте режим Бога 4 раза.',
      'chip.act_dash.name': 'Рывок',
      'chip.act_dash.short': 'Быстрый рывок от края или в сторону.',
      'chip.act_dash.detail':
        'Запускает реактивный рывок. По умолчанию уходит к центру от края арены или делает боковой уход от замаха врага.',
      'chip.act_block.name': 'Энергощит',
      'chip.act_block.short': 'Парирует удар и оглушает врага.',
      'chip.act_block.detail':
        'Активирует энергощит, блокирующий входящий урон и возвращающий контр-шок. Срабатывает всегда, если попадает в тайминг.',
      'chip.act_push.name': 'Толчок',
      'chip.act_push.short': 'Тяжёлый удар с сильным отбрасыванием.',
      'chip.act_push.detail':
        'Выполняет сумо-толчок с мощным импульсом отбрасывания. Эффективен для выталкивания за электрический край.',
      'chip.act_jab.name': 'Джеб',
      'chip.act_jab.short': 'Быстрый базовый удар в ближнем бою.',
      'chip.act_jab.detail':
        'Быстрая атака ближнего боя с коротким откатом для постоянного давления на соперника.',
      'chip.act_quick_jab.name': 'Быстрый джеб',
      'chip.act_quick_jab.short': 'Сверхбыстрый удар с коротким замахом и КД.',
      'chip.act_quick_jab.detail':
        'Облегчённая версия Джеба: заметно быстрее замах и короче откат ценой более слабого отбрасывания. Отлично подходит для перебивания атак и набора энергии.',
      'chip.act_heavy_smash.name': 'Тяжёлый удар',
      'chip.act_heavy_smash.short': 'Медленный удар с уроном HP и мощным отбрасыванием.',
      'chip.act_heavy_smash.detail':
        'Усиленный двуручный удар: дольше замах и откат, но наносит урон по HP и мощно отбрасывает соперника. Идеален по оглушённой цели.',
      'chip.act_god_mode.name': 'Режим Бога',
      'chip.act_god_mode.short': 'Автоматически активирует режим Бога при 100% заряде.',
      'chip.act_god_mode.detail':
        'Запускает God Mode без участия игрока: полностью восстанавливает HP, отбрасывает врага импульсом и включает усиленные атаки. Ставится только в ячейку с условием «Заряд Бога 100%».',
      'chip.act_god_mode.unlock': 'Уничтожьте 14 ботов в режиме Бога.',
      'chip.mod_energy_siphon.name': 'Сифон энергии',
      'chip.mod_energy_siphon.short': '+Энергия ульты при успешном действии.',
      'chip.mod_energy_siphon.detail':
        'При успешном попадании атакой или успешном парировании Щитом заряжает шкалу энергии для God Mode.',
      'chip.mod_energy_siphon.unlock': 'Активируйте и завершите God Mode один раз.',
      'chip.mod_heavy_impact.name': 'Тяжёлый импульс',
      'chip.mod_heavy_impact.short': 'Усиливает отбрасывание атаки.',
      'chip.mod_heavy_impact.detail':
        'Значительно увеличивает силу отбрасывания атакующего действия (в том числе по блоку) за счёт небольшого увеличения отката ячейки.',
      'chip.mod_overclock.name': 'Оверклок',
      'chip.mod_overclock.short': 'Безусловно сокращает откат ячейки и способности.',
      'chip.mod_overclock.detail':
        'Снижает общий откат ячейки и перезарядку установленного действия в процентах. Подходит к любому действию.',
      'chip.mod_extended_reach.name': 'Длинная рука',
      'chip.mod_extended_reach.short': 'Увеличивает радиус атаки.',
      'chip.mod_extended_reach.detail':
        'Увеличивает дальность поражения атакующего действия, позволяя доставать соперника с большей дистанции.',
      'chip.mod_nano_patch.name': 'Ремонтный импульс',
      'chip.mod_nano_patch.short': 'При успешном блоке чинит треснувший блок HP.',
      'chip.mod_nano_patch.detail':
        'Если Энергощит успешно парирует удар, восстанавливает повреждённый (треснувший) блок HP. Сильно увеличивает КД ячейки; грейды снижают штраф к откату.',
      'chip.mod_shock_capacitor.name': 'Шоковый заряд',
      'chip.mod_shock_capacitor.short': 'Увеличивает длительность оглушения врага.',
      'chip.mod_shock_capacitor.detail':
        'Продлевает оглушение соперника после попадания атакой или успешного парирования Энергощитом.',
      'chip.mod_god_resonance.name': 'Резонанс Бога',
      'chip.mod_god_resonance.short': 'Снижает пассивный расход энергии в God Mode.',
      'chip.mod_god_resonance.detail':
        'Замедляет пассивный дренаж энергии в Режиме Бога на 33% / 66% / 100%. На максимальном грейде энергия тратится только на действия.',
    },
    crowdChants: {
      hit: ['!!', 'ХРУСТ!', '>>', 'БАХ!'],
      block: ['ЛЯЗГ!', 'ИСКРЫ!', 'ДЕРЖИ!'],
      ring_out: ['ЗА КРАЙ!!', 'ВЫЛЕТ!', 'В ХЛАМ!!', 'БУМ!'],
    },
  },
  en: {
    strings: {
      'page.title': 'POLYGON — Cyber-Sumo Autobattler',
      'page.appTitle': 'POLYGON',
      'fullscreen.enter': 'Fullscreen',
      'fullscreen.exit': 'Exit fullscreen',
      'menu.label': 'Menu',
      'menu.language': 'Language',
      'menu.sound': 'Sound',
      'menu.uiTheme': 'UI Style',
      'menu.uiThemeAria': 'Select interface style',
      'menu.uiThemeAnalog': 'Analog',
      'menu.uiThemeClassic': 'Classic',
      'menu.soundOn': 'ON',
      'menu.soundOff': 'OFF',
      'menu.resetProgress': 'Reset Progress',
      'confirm.resetProgressTitle': 'RESET PROGRESS',
      'confirm.resetProgressBody':
        'Reset all progress, credits, brain loadout, inventory, achievements, and energy to a new player state?',
      'confirm.cancel': 'Cancel',
      'confirm.reset': 'Reset',
      'lang.switchAria': 'Select language',
      'fighter.blue.full': 'Blue Team',
      'fighter.blue.short': 'Blue',
      'fighter.red.full': 'Red Team',
      'fighter.red.short': 'Red',
      'hp.blueAria': 'Blue drone HP blocks',
      'hp.redAria': 'Red drone HP blocks',
      'speed.groupAria': 'Game speed',
      'speed.pause': 'Pause',
      'speed.normal': 'Normal speed (1x)',
      'speed.normalAria': 'Normal speed',
      'speed.x2': 'Speed x2',
      'speed.x3': 'Speed x3',
      'result.ringOut': 'RING OUT!',
      'result.ko': 'KNOCKOUT!',
      'result.timeout': 'TIME OVER!',
      'result.blueWins': 'VICTORY',
      'result.redWins': 'DEFEAT',
      'result.draw': 'DRAW',
      'energy.label': 'ENERGY',
      'power.unlock': 'UNLOCK POWER',
      'ability.jab.name': 'Jab',
      'ability.push.name': 'Push',
      'ability.block.name': 'Shield',
      'ability.dash.name': 'Dash',
      'mobile.controlsAria': 'Mobile controls',
      'mobile.tag.jab': 'ATK',
      'mobile.tag.push': 'SUMO',
      'mobile.tag.block': 'DEF',
      'mobile.tag.dash': 'EVA',
      'debug.title': 'DEBUG // POLYGON',
      'debug.toggleTitle': 'Collapse/expand',
      'debug.slowmo': 'Slow-mo 0.25x',
      'debug.fillEnergy': 'Charge 100%',
      'debug.unlockAllChips': 'Unlock all chips',
      'debug.addCredits': '+500 CR',
      'credits.label': 'CREDITS',
      'credits.short': 'CR',
      'credits.notEnough': 'Low CR',
      'credits.max': 'MAX',
      'brain.buyCell': 'New Brain Cell',
      'brain.cellsMax': 'Max Cells',
      'brain.slotUpgradeTitle': 'UPGRADE SLOT',
      'brain.slotUpgradeBtn': 'Upgrade Slot',
      'brain.slotUpgradeNeed': 'Needs Slot',
      'brain.slotStatGrade': 'Slot Grade',
      'brain.slotStatMaxChip': 'Max Chip Grade',
      'brain.slotStatSockets': 'Chip Sockets',
      'brain.slotStatChance': 'Cell Base Chance',
      'brain.slotStatCooldown': 'Cell Cooldown Mult',
      'brain.slotSocketsAndOr': '+ AND / OR logic',
      'ctx.upgradeSlot': 'Upgrade Slot',
      'info.nextGradeTitle': 'NEXT GRADE',
      'info.upgradeBtn': 'Upgrade',
      'info.sellValue': 'Sell Value',
      'stat.cooldown': 'Cooldown',
      'stat.damage': 'Damage',
      'stat.reach': 'Reach',
      'stat.knockback': 'Knockback',
      'stat.blockedKb': 'Blocked KB',
      'stat.shieldDur': 'Shield Duration',
      'stat.dashSpeed': 'Dash Speed',
      'stat.moveSpeed': 'Move Speed',
      'stat.edgeSense': 'Edge Sense',
      'stat.range': 'Range',
      'stat.reroll': 'Reroll CD',
      'stat.chance': 'Base Chance',
      'stat.energyGain': 'Energy Gain',
      'stat.blastKb': 'Blast Knockback',
      'stat.minStun': 'Min Enemy Stun',
      'stat.parryWindow': 'Parry Window',
      'stat.cellCdBonus': 'Cell CD Bonus',
      'stat.windup': 'Windup',
      'stat.stunBonus': 'Stun Duration',
      'stat.godDrain': 'Passive Drain',
      'stat.cdMult': 'Cooldown Cut',
      'nav.brain': 'BRAIN',
      'nav.inventory': 'INVENTORY',
      'nav.inventoryShort': 'INV',
      'nav.shop': 'SHOP',
      'nav.achievements': 'ACHIEV.',
      'nav.ladder': 'TIERS',
      'ladder.tab': 'TIERS',
      'ladder.yourBrainCost': 'Your Brain',
      'ladder.tierEnemyCost': 'Tier Enemies',
      'ladder.currentTier': 'Current Tier',
      'ladder.peakTier': 'Best',
      'ladder.tiersListTitle': '20 Weight Categories Progress',
      'ladder.inspectEnemyBtn': 'Enemy Brain',
      'ladder.strengthShort.weak': 'Wk',
      'ladder.strengthShort.medium': 'Md',
      'ladder.strengthShort.strong': 'St',
      'badge.new': 'NEW',
      'achievements.tab': 'ACHIEVEMENTS',
      'achievements.completed': 'DONE',
      'achievements.rewardInventory': 'To Inventory',
      'achievements.rewardShop': 'To Shop',
      'achievements.rewardTier1': 'Unlocks T1 (G1) chips & upgrades',
      'achievements.rewardTier2': 'Unlocks T2 (G2) chips & upgrades',
      'achievements.rewardTier3': 'Unlocks T3 (G3) upgrades',
      'brain.gradeLockedTier': 'Unlocks at Tier',
      'achievements.toastTitle': 'ACHIEVEMENT!',
      'onboarding.gotIt': 'Got it',
      'onboarding.arrowHint': 'Drag this chip into a MOD slot in Brain',
      'onboarding.banner.chips_intro': 'Chips drive the drone top-to-bottom: CONDITION triggers ACTION, and MODIFIER enhances it (e.g. charges energy).',
      'onboarding.banner.multi_sockets': 'Multi-sockets unlocked! Buy extra condition (AND / OR) and modifier sockets.',
      'onboarding.banner.cell_reorder': 'Cell priority unlocked! Drag cells (⋮⋮) — top cells execute first.',
      'onboarding.banner.slot_upgrades': 'You received your first G1 chip in Inventory! Upgrade slots with ▲ to equip G1+.',
      'onboarding.banner.chip_upgrades': 'Slot upgraded! Chip upgrades (G0→G3) are now unlocked in the chip menu and Info.',
      'onboarding.banner.movement': 'Movement row unlocked! Swap your drone movement style and buy new drives in Shop.',
      'onboarding.banner.cell_expansion': 'Enough credits for a new Brain cell! Use "+ New Brain Cell" at the bottom.',
      'ach.first_god_mode_used.title': 'Awakening',
      'ach.first_god_mode_used.desc': 'Activate and finish God Mode once.',
      'ach.jab_hits_15.title': 'Combo Striker',
      'ach.jab_hits_15.desc': 'Land 30 Jabs.',
      'ach.push_hits_10.title': 'Sumo Force',
      'ach.push_hits_10.desc': 'Land 3 Pushes.',
      'ach.ring_outs_3.title': 'Bouncer',
      'ach.ring_outs_3.desc': 'Score 1 ring-out.',
      'ach.dashes_12.title': 'Thruster Burn',
      'ach.dashes_12.desc': 'Perform 4 Dashes.',
      'ach.ko_kills_3.title': 'Finisher',
      'ach.ko_kills_3.desc': 'Defeat 8 enemies by KO.',
      'ach.low_hp_win_1.title': 'Clutch Circuit',
      'ach.low_hp_win_1.desc': 'Win 4 rounds with 2 or fewer HP blocks left.',
      'ach.enemy_kills_8.title': 'Scrapper',
      'ach.enemy_kills_8.desc': 'Destroy 15 enemies.',
      'ach.ring_outs_8.title': 'Edge Master',
      'ach.ring_outs_8.desc': 'Score 3 ring-outs.',
      'ach.slot_upgraded_1.title': 'Board Overdrive',
      'ach.slot_upgraded_1.desc': 'Upgrade any Brain slot to G1.',
      'ach.god_mode_activations_5.title': 'Power Surge',
      'ach.god_mode_activations_5.desc': 'Activate God Mode 4 times.',
      'ach.parries_15.title': 'Iron Bastion',
      'ach.parries_15.desc': 'Successfully parry 7 attacks.',
      'ach.brain_cells_5.title': 'Fifth Core',
      'ach.brain_cells_5.desc': 'Expand Brain to 5 cells.',
      'ach.enemy_kills_25.title': 'Terminator',
      'ach.enemy_kills_25.desc': 'Destroy 45 enemies.',
      'ach.stun_hits_15.title': 'High Voltage',
      'ach.stun_hits_15.desc': 'Hit a stunned enemy 3 times.',
      'ach.brain_cells_6.title': 'Cascade Net',
      'ach.brain_cells_6.desc': 'Expand Brain to 6 cells.',
      'ach.god_mode_kills_50.title': 'God Machine',
      'ach.god_mode_kills_50.desc': 'Destroy 14 bots during God Mode.',
      'ach.god_mode_activations_10.title': 'Apotheosis',
      'ach.god_mode_activations_10.desc': 'Activate God Mode 6 times.',
      'ach.reach_tier_5.title': 'Tier 1 Clearance',
      'ach.reach_tier_5.desc': 'Reach Enemy Tier 5.',
      'ach.reach_tier_10.title': 'Tier 2 Clearance',
      'ach.reach_tier_10.desc': 'Reach Enemy Tier 10.',
      'ach.reach_tier_15.title': 'Tier 3 Clearance',
      'ach.reach_tier_15.desc': 'Reach Enemy Tier 15.',
      'brain.title': 'BRAIN',
      'enemy.inspectBtn': 'Inspect current enemy Brain',
      'enemy.modalTitle': 'ENEMY BRAIN',
      'enemy.tierLabel': 'TIER',
      'enemy.strength.weak': 'Weak',
      'enemy.strength.medium': 'Medium',
      'enemy.strength.strong': 'Strong',
      'enemy.ladderProgress': 'Streak:',
      'enemy.chipHint': 'Click any enemy chip to inspect its details.',
      'brain.close': 'Close',
      'brain.movement': 'MOVEMENT',
      'brain.colCond': 'COND',
      'brain.colAct': 'ACT',
      'brain.colMod': 'MOD',
      'brain.colCondFull': 'CONDITION',
      'brain.colActFull': 'ACTION',
      'brain.colModFull': 'MODIFIER',
      'brain.cellLabel': 'CELL',
      'brain.emptySlot': 'Empty slot',
      'brain.operatorAnd': 'AND',
      'brain.operatorOr': 'OR',
      'brain.operatorTitle': 'Toggle AND / OR logic',
      'brain.moveCellUp': 'Move cell up',
      'brain.moveCellDown': 'Move cell down',
      'brain.dragCell': 'Drag cell to reorder priority',
      'brain.stats.prefix': 'Last round:',
      'brain.stats.pending': '—',
      'brain.stats.triggers': 'trig',
      'brain.stats.successes': 'ok',
      'brain.stats.tooltip':
        'Cell stats from the previous round: total triggers and successful executions (hits, blocks, dashes)',
      'inventory.tab': 'INVENTORY',
      'inventory.empty': 'No free chips',
      'inventory.dropToUnequip': 'Drop here to unequip',
      'shop.tab': 'SHOP',
      'shop.freeTestPrice': '0',
      'shop.locked': 'Locked',
      'shop.buyAndEquipTitle': 'BUY CHIP',
      'shop.buyAndEquipPrompt': 'No free copies. Buy this chip and equip it?',
      'shop.buyAndEquipBtn': 'Buy & Equip',
      'shop.upgradeAndEquipTitle': 'UPGRADE SLOT',
      'shop.upgradeAndEquipPrompt': 'Slot grade is too low. Upgrade the slot and equip this chip?',
      'shop.buyUpgradeAndEquipPrompt':
        'Slot grade is too low and you have no free copies. Upgrade slot, buy chip, and equip?',
      'shop.slotUpgradeCostLabel': 'Slot upgrade',
      'shop.chipCostLabel': 'Chip',
      'shop.totalCostLabel': 'Total',
      'shop.upgradeAndEquipBtn': 'Upgrade & Equip',
      'shop.buyUpgradeAndEquipBtn': 'Buy, Upgrade & Equip',
      'shop.priceLabel': 'Price',
      'shop.cat.movement': 'MOVEMENT',
      'shop.cat.condition': 'CONDITIONS',
      'shop.cat.action': 'ACTIONS',
      'shop.cat.modifier': 'MODIFIERS',
      'chip.kind.movement': 'Movement',
      'chip.kind.condition': 'Condition',
      'chip.kind.action': 'Action',
      'chip.kind.modifier': 'Modifier',
      'chip.gradeLabel': 'GRADE',
      'ctx.upgrade': 'Upgrade',
      'ctx.upgradeSoon': 'Soon',
      'ctx.unequip': 'Unequip',
      'ctx.sell': 'Sell',
      'ctx.buy': 'Buy',
      'ctx.info': 'Info',
      'info.title': 'CHIP INFO',
      'info.cooldownCost': 'Cell Cooldown Cost',
      'info.chanceMult': 'Base Chance',
      'info.compatible': 'Compatible With',
      'info.owned': 'Total Owned',
      'info.equipped': 'Equipped in Brain',
      'info.unlock': 'Unlock Requirement',
      'info.close': 'Close',
      'info.compat.movement': 'Movement slot',
      'info.compat.condition': 'Condition slot',
      'info.compat.conditionNonFirst': 'Condition slot (Cell #2 and below)',
      'info.compat.action': 'Action slot',
      'info.compat.godModeAction': 'Requires "God Charge Full" condition in same cell',
      'info.compat.energySiphon': 'Modifier for Attacks or Shield',
      'info.compat.attackMod': 'Modifier for Attack actions',
      'info.compat.anyMod': 'Modifier for any action',
      'info.compat.blockMod': 'Modifier for Shield',
      'info.compat.godModeMod': 'Modifier for God Mode',
      'chip.move_default.name': 'Standard Drive',
      'chip.move_default.short': 'Holds spacing, strafes, and avoids the edge.',
      'chip.move_default.detail':
        'Default movement behavior: manages combat spacing, takes a brief disengage step after attacks, strafes around the opponent, and steers back to center near the electrified rim.',
      'chip.move_brawler.name': 'Brawler',
      'chip.move_brawler.short': 'Relentless close-range pressure with no disengage.',
      'chip.move_brawler.detail':
        'Stays tight on the opponent, skips post-attack disengage, and pressures forward with increased movement speed.',
      'chip.move_sumo.name': 'Center Anchor',
      'chip.move_sumo.short': 'Holds the arena center and forces the enemy outward.',
      'chip.move_sumo.detail':
        'Positions between the arena center and the opponent to steadily herd them toward the electrified rim.',
      'chip.cond_near_edge.name': 'Near Rim',
      'chip.cond_near_edge.short': 'Triggers close to the electrified arena edge.',
      'chip.cond_near_edge.detail':
        'Triggers when the drone is right next to the electrified rim. Ideal for an emergency escape Dash toward center.',
      'chip.cond_enemy_near_edge.name': 'Enemy Near Edge',
      'chip.cond_enemy_near_edge.short': 'Triggers when the opponent is near the rim.',
      'chip.cond_enemy_near_edge.detail':
        'Returns true when the opponent is close to the electrified arena edge. Ideal with Push for ring-outs.',
      'chip.cond_enemy_windup.name': 'Enemy Windup',
      'chip.cond_enemy_windup.short': 'Enemy is winding up a nearby strike.',
      'chip.cond_enemy_windup.detail':
        'Triggers inside the parry window before a close-range enemy Jab or Push lands. Great for reactive Shield or sidestep Dash.',
      'chip.cond_enemy_stunned.name': 'Enemy Stunned',
      'chip.cond_enemy_stunned.short': 'Opponent is stunned within close range.',
      'chip.cond_enemy_stunned.detail':
        'Triggers while the opponent is stunned nearby. Perfect setup for a heavy Push.',
      'chip.cond_enemy_in_range.name': 'In Strike Range',
      'chip.cond_enemy_in_range.short': 'Opponent is within attack range.',
      'chip.cond_enemy_in_range.detail':
        'Triggers whenever the opponent is within attack range. Can be combined with "No Enemy Shield" using AND logic.',
      'chip.cond_enemy_not_blocking.name': 'No Enemy Shield',
      'chip.cond_enemy_not_blocking.short': 'Opponent does not have shield active.',
      'chip.cond_enemy_not_blocking.detail':
        'Returns true whenever the opponent does not have an active energy shield raised. Combine with "In Strike Range" using AND logic to avoid hitting into blocks.',
      'chip.cond_enemy_far.name': 'Enemy Far',
      'chip.cond_enemy_far.short': 'Opponent is far outside attack range.',
      'chip.cond_enemy_far.detail':
        'Returns true when the opponent is far away. Great for gap-closing with Dash.',
      'chip.cond_low_hp.name': 'Low HP',
      'chip.cond_low_hp.short': 'Drone has 2 or fewer HP blocks remaining.',
      'chip.cond_low_hp.detail':
        'Returns true when the drone drops to 2 HP blocks or fewer. Useful for defensive protocols or emergency God Mode.',
      'chip.cond_enemy_low_hp.name': 'Enemy Low HP',
      'chip.cond_enemy_low_hp.short': 'Opponent is on their last HP block.',
      'chip.cond_enemy_low_hp.detail':
        'Returns true when the opponent has 1 HP block or less left. Great for aggressive finishers.',
      'chip.cond_always.name': 'Always',
      'chip.cond_always.short': 'Always true (fallback trigger).',
      'chip.cond_always.detail':
        'Triggers unconditionally. Useful for a low-priority fallback cell; adds a small cooldown penalty at lower grades.',
      'chip.cond_prev_cell_on_cooldown.name': 'Cascade CD',
      'chip.cond_prev_cell_on_cooldown.short': 'Previous brain cell is on cooldown.',
      'chip.cond_prev_cell_on_cooldown.detail':
        'Returns true while the brain cell directly above is on cooldown, enabling combo chains. Cannot be installed in Cell #1.',
      'chip.cond_prev_cell_on_cooldown.unlock': 'Unlocks via achievements in a future update.',
      'chip.cond_god_ready.name': 'God Charge Full',
      'chip.cond_god_ready.short': 'God Mode energy bar is at 100%.',
      'chip.cond_god_ready.detail':
        'Returns true when Ultimate Energy is full (100%) and God Mode is not currently active. Required to equip the God Mode activation chip.',
      'chip.cond_god_ready.unlock': 'Activate God Mode 4 times.',
      'chip.act_dash.name': 'Dash',
      'chip.act_dash.short': 'Quick thruster burst from edge or windup.',
      'chip.act_dash.detail':
        'Triggers a burst dash. By default, dashes inward when near the rim or sidesteps an enemy attack windup.',
      'chip.act_block.name': 'Shield',
      'chip.act_block.short': 'Parries strikes and counter-stuns enemy.',
      'chip.act_block.detail':
        'Raises an energy shield that absorbs hits and shocks the attacker. Always triggers when activated in timing.',
      'chip.act_push.name': 'Push',
      'chip.act_push.short': 'Heavy sumo shove with huge knockback.',
      'chip.act_push.detail':
        'Delivers a high-impact sumo shove designed to blast opponents into the electrified arena edge.',
      'chip.act_jab.name': 'Jab',
      'chip.act_jab.short': 'Fast close-range strike with low cooldown.',
      'chip.act_jab.detail':
        'Quick melee strike with a short cooldown for steady close-quarters pressure.',
      'chip.act_quick_jab.name': 'Quick Jab',
      'chip.act_quick_jab.short': 'Ultra-fast strike with short windup and cooldown.',
      'chip.act_quick_jab.detail':
        'Lighter Jab variant with much faster windup and shorter cooldown in exchange for lower knockback. Ideal for interrupts and energy buildup.',
      'chip.act_heavy_smash.name': 'Heavy Smash',
      'chip.act_heavy_smash.short': 'Slow strike dealing HP damage and huge knockback.',
      'chip.act_heavy_smash.detail':
        'Two-handed power blow: slower windup and longer cooldown, but deals HP damage and launches the opponent hard. Best against stunned targets.',
      'chip.act_god_mode.name': 'God Mode',
      'chip.act_god_mode.short': 'Automatically activates God Mode at full energy.',
      'chip.act_god_mode.detail':
        'Triggers God Mode automatically: restores full HP, blasts the opponent back, and enables empowered combat. Can only be installed alongside the "God Charge Full" condition chip.',
      'chip.act_god_mode.unlock': 'Destroy 14 bots during God Mode.',
      'chip.mod_energy_siphon.name': 'Energy Siphon',
      'chip.mod_energy_siphon.short': '+Ultimate Energy on success.',
      'chip.mod_energy_siphon.detail':
        'Restores Ultimate Energy whenever the linked attack lands or Shield parries an attack.',
      'chip.mod_energy_siphon.unlock': 'Activate and complete God Mode once.',
      'chip.mod_heavy_impact.name': 'Heavy Impact',
      'chip.mod_heavy_impact.short': 'Boosts attack knockback.',
      'chip.mod_heavy_impact.detail':
        'Increases knockback of the linked attack (including against shields) at the cost of a small cell cooldown increase.',
      'chip.mod_overclock.name': 'Overclock',
      'chip.mod_overclock.short': 'Unconditionally reduces cell and ability cooldown.',
      'chip.mod_overclock.detail':
        'Reduces total cell cooldown and linked ability cooldown by a percentage. Compatible with any action.',
      'chip.mod_extended_reach.name': 'Extended Reach',
      'chip.mod_extended_reach.short': 'Increases attack range.',
      'chip.mod_extended_reach.detail':
        'Extends the reach of the linked attack so strikes connect from further away.',
      'chip.mod_nano_patch.name': 'Nano-Patch',
      'chip.mod_nano_patch.short': 'Repairs a cracked HP block on successful block.',
      'chip.mod_nano_patch.detail':
        'Restores a cracked HP block whenever Shield successfully parries an attack. Heavily increases cell cooldown; upgrades reduce the cooldown penalty.',
      'chip.mod_shock_capacitor.name': 'Shock Capacitor',
      'chip.mod_shock_capacitor.short': 'Extends enemy stun duration.',
      'chip.mod_shock_capacitor.detail':
        'Prolongs opponent hitstun after a successful attack hit or Shield parry.',
      'chip.mod_god_resonance.name': 'God Resonance',
      'chip.mod_god_resonance.short': 'Reduces passive energy drain in God Mode.',
      'chip.mod_god_resonance.detail':
        'Cuts passive energy drain during God Mode by 33% / 66% / 100%. At max grade, energy is only spent on actions.',
    },
    crowdChants: {
      hit: ['!!', 'CRUNCH!', '>>', 'SMASH!'],
      block: ['CLANG!', 'SPARK!', 'HOLD!'],
      ring_out: ['OUT!!', 'DOWN!', 'SCRAP!!', 'BOOM!'],
    },
  },
};

const STORAGE_KEY = 'polygon-locale';

function detectInitialLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'ru' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors (private browsing, sandboxed iframes)
  }

  return 'en';
}

let currentLocale: Locale = detectInitialLocale();
const listeners = new Set<(locale: Locale) => void>();

export function getLocale(): Locale {
  return currentLocale;
}

export function t(key: TranslationKey): string {
  return LOCALE_PACKS[currentLocale].strings[key];
}

export function getCrowdChants(kind: CrowdChantKind): readonly string[] {
  return LOCALE_PACKS[currentLocale].crowdChants[kind];
}

export function onLocaleChange(listener: (locale: Locale) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function applyDomTranslations(): void {
  document.documentElement.lang = currentLocale;
  document.title = t('page.title');

  const appTitleMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="apple-mobile-web-app-title"]',
  );
  if (appTitleMeta) {
    appTitleMeta.content = t('page.appTitle');
  }

  const textEls = document.querySelectorAll<HTMLElement>('[data-i18n]');
  for (const el of textEls) {
    const key = el.dataset.i18n as TranslationKey | undefined;
    if (key && key in LOCALE_PACKS[currentLocale].strings) {
      el.textContent = t(key);
    }
  }

  const titleEls = document.querySelectorAll<HTMLElement>('[data-i18n-title]');
  for (const el of titleEls) {
    const key = el.dataset.i18nTitle as TranslationKey | undefined;
    if (key && key in LOCALE_PACKS[currentLocale].strings) {
      el.title = t(key);
    }
  }

  const ariaEls = document.querySelectorAll<HTMLElement>('[data-i18n-aria-label]');
  for (const el of ariaEls) {
    const key = el.dataset.i18nAriaLabel as TranslationKey | undefined;
    if (key && key in LOCALE_PACKS[currentLocale].strings) {
      el.setAttribute('aria-label', t(key));
    }
  }

  const langBtns = document.querySelectorAll<HTMLButtonElement>('[data-set-locale]');
  for (const btn of langBtns) {
    const active = btn.dataset.setLocale === currentLocale;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

export function setLocale(locale: Locale): void {
  if (locale !== 'ru' && locale !== 'en') return;
  if (currentLocale !== locale) {
    currentLocale = locale;
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors
    }
  }
  applyDomTranslations();
  for (const listener of listeners) {
    listener(currentLocale);
  }
}

export function initI18n(): void {
  applyDomTranslations();

  const langBtns = document.querySelectorAll<HTMLButtonElement>('[data-set-locale]');
  for (const btn of langBtns) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = btn.dataset.setLocale;
      if (target === 'ru' || target === 'en') {
        setLocale(target);
      }
    });
  }
}
