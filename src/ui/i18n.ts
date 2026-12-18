export type Locale = 'ru' | 'en';

export type CrowdChantKind = 'hit' | 'block' | 'ring_out';

export interface TranslationStrings {
  'page.title': string;
  'page.appTitle': string;
  'fullscreen.enter': string;
  'fullscreen.exit': string;
  'menu.label': string;
  'menu.language': string;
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
  // Brain / Inventory / Shop UI
  'nav.brain': string;
  'nav.inventory': string;
  'nav.inventoryShort': string;
  'nav.shop': string;
  'brain.title': string;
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
  'inventory.tab': string;
  'inventory.empty': string;
  'inventory.dropToUnequip': string;
  'shop.tab': string;
  'shop.freeTestPrice': string;
  'shop.locked': string;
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
  // Chips
  'chip.move_default.name': string;
  'chip.move_default.short': string;
  'chip.move_default.detail': string;
  'chip.cond_near_edge.name': string;
  'chip.cond_near_edge.short': string;
  'chip.cond_near_edge.detail': string;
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
  'chip.act_god_mode.name': string;
  'chip.act_god_mode.short': string;
  'chip.act_god_mode.detail': string;
  'chip.act_god_mode.unlock': string;
  'chip.mod_energy_siphon.name': string;
  'chip.mod_energy_siphon.short': string;
  'chip.mod_energy_siphon.detail': string;
  'chip.mod_energy_siphon.unlock': string;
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
      'menu.soundOn': 'ВКЛ',
      'menu.soundOff': 'ВЫКЛ',
      'menu.resetProgress': 'Сбросить прогресс',
      'confirm.resetProgressTitle': 'СБРОС ПРОГРЕССА',
      'confirm.resetProgressBody':
        'Сбросить весь прогресс, кредиты, мозг, инвентарь, достижения и энергию до состояния нового игрока?',
      'confirm.cancel': 'Отмена',
      'confirm.reset': 'Сбросить',
      'lang.switchAria': 'Выбор языка',
      'fighter.blue.full': 'UNIT-01 // УТИЛИЗАТОР',
      'fighter.blue.short': 'U-01',
      'fighter.red.full': 'UNIT-02 // СВАРЩИК',
      'fighter.red.short': 'U-02',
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
      'result.blueWins': 'УТИЛИЗАТОР ПОБЕДИЛ',
      'result.redWins': 'СВАРЩИК ПОБЕДИЛ',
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
      'nav.brain': 'МОЗГ',
      'nav.inventory': 'ИНВЕНТАРЬ',
      'nav.inventoryShort': 'ИНВ',
      'nav.shop': 'МАГАЗИН',
      'brain.title': 'МОЗГ // UNIT-01',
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
      'inventory.tab': 'ИНВЕНТАРЬ',
      'inventory.empty': 'Нет свободных чипов',
      'inventory.dropToUnequip': 'Сюда — снять чип',
      'shop.tab': 'МАГАЗИН',
      'shop.freeTestPrice': '0',
      'shop.locked': 'Закрыто',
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
      'info.compat.energySiphon': 'Модификатор для Джеба, Толчка или Щита',
      'chip.move_default.name': 'Базовый привод',
      'chip.move_default.short': 'Держит дистанцию, стрейфит и уходит от края.',
      'chip.move_default.detail':
        'Стандартный алгоритм перемещения: контролирует рабочую дистанцию до соперника, делает короткий отход после атаки, стрейфит и старается вернуться к центру при приближении к электрическому краю.',
      'chip.cond_near_edge.name': 'У края арены',
      'chip.cond_near_edge.short': 'Срабатывает рядом с опасным краем арены.',
      'chip.cond_near_edge.detail':
        'Срабатывает, когда дрон оказывается вплотную к электрическому краю арены. Отлично подходит для защитного рывка к центру.',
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
      'chip.cond_prev_cell_on_cooldown.name': 'Каскад КД',
      'chip.cond_prev_cell_on_cooldown.short': 'Ячейка выше находится на откате.',
      'chip.cond_prev_cell_on_cooldown.detail':
        'Возвращает true, пока ячейка мозга непосредственно выше находится на откате. Позволяет выстраивать комбо-цепочки действий. Нельзя ставить в 1-ю ячейку.',
      'chip.cond_prev_cell_on_cooldown.unlock': 'Будет открываться за достижения в будущих обновлениях.',
      'chip.cond_god_ready.name': 'Заряд Бога 100%',
      'chip.cond_god_ready.short': 'Шкала режима Бога полностью заряжена.',
      'chip.cond_god_ready.detail':
        'Возвращает true, когда энергия достигла 100% и режим Бога ещё не активен. Необходим для установки чипа активации режима Бога.',
      'chip.cond_god_ready.unlock': 'Активируйте режим Бога 5 раз.',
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
      'chip.act_god_mode.name': 'Режим Бога',
      'chip.act_god_mode.short': 'Автоматически активирует режим Бога при 100% заряде.',
      'chip.act_god_mode.detail':
        'Запускает God Mode без участия игрока: полностью восстанавливает HP, отбрасывает врага импульсом и включает усиленные атаки. Ставится только в ячейку с условием «Заряд Бога 100%».',
      'chip.act_god_mode.unlock': 'Уничтожьте 50 ботов в режиме Бога.',
      'chip.mod_energy_siphon.name': 'Сифон энергии',
      'chip.mod_energy_siphon.short': '+Энергия ульты при успешном действии (+0.10с КД).',
      'chip.mod_energy_siphon.detail':
        'При успешном попадании Джебом/Толчком или успешном парировании Щитом заряжает шкалу энергии для God Mode. Увеличивает откат всей ячейки на +0.10 с.',
      'chip.mod_energy_siphon.unlock': 'Активируйте и завершите God Mode один раз.',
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
      'menu.soundOn': 'ON',
      'menu.soundOff': 'OFF',
      'menu.resetProgress': 'Reset Progress',
      'confirm.resetProgressTitle': 'RESET PROGRESS',
      'confirm.resetProgressBody':
        'Reset all progress, credits, brain loadout, inventory, achievements, and energy to a new player state?',
      'confirm.cancel': 'Cancel',
      'confirm.reset': 'Reset',
      'lang.switchAria': 'Select language',
      'fighter.blue.full': 'UNIT-01 // SCRAPPER',
      'fighter.blue.short': 'U-01',
      'fighter.red.full': 'UNIT-02 // WELDER',
      'fighter.red.short': 'U-02',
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
      'result.blueWins': 'SCRAPPER WINS',
      'result.redWins': 'WELDER WINS',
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
      'nav.brain': 'BRAIN',
      'nav.inventory': 'INVENTORY',
      'nav.inventoryShort': 'INV',
      'nav.shop': 'SHOP',
      'brain.title': 'BRAIN // UNIT-01',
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
      'inventory.tab': 'INVENTORY',
      'inventory.empty': 'No free chips',
      'inventory.dropToUnequip': 'Drop here to unequip',
      'shop.tab': 'SHOP',
      'shop.freeTestPrice': '0',
      'shop.locked': 'Locked',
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
      'info.compat.energySiphon': 'Modifier for Jab, Push, or Shield',
      'chip.move_default.name': 'Standard Drive',
      'chip.move_default.short': 'Holds spacing, strafes, and avoids the edge.',
      'chip.move_default.detail':
        'Default movement behavior: manages combat spacing, takes a brief disengage step after attacks, strafes around the opponent, and steers back to center near the electrified rim.',
      'chip.cond_near_edge.name': 'Near Rim',
      'chip.cond_near_edge.short': 'Triggers close to the electrified arena edge.',
      'chip.cond_near_edge.detail':
        'Triggers when the drone is right next to the electrified rim. Ideal for an emergency escape Dash toward center.',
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
      'chip.cond_prev_cell_on_cooldown.name': 'Cascade CD',
      'chip.cond_prev_cell_on_cooldown.short': 'Previous brain cell is on cooldown.',
      'chip.cond_prev_cell_on_cooldown.detail':
        'Returns true while the brain cell directly above is on cooldown, enabling combo chains. Cannot be installed in Cell #1.',
      'chip.cond_prev_cell_on_cooldown.unlock': 'Unlocks via achievements in a future update.',
      'chip.cond_god_ready.name': 'God Charge Full',
      'chip.cond_god_ready.short': 'God Mode energy bar is at 100%.',
      'chip.cond_god_ready.detail':
        'Returns true when Ultimate Energy is full (100%) and God Mode is not currently active. Required to equip the God Mode activation chip.',
      'chip.cond_god_ready.unlock': 'Activate God Mode 5 times.',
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
      'chip.act_god_mode.name': 'God Mode',
      'chip.act_god_mode.short': 'Automatically activates God Mode at full energy.',
      'chip.act_god_mode.detail':
        'Triggers God Mode automatically: restores full HP, blasts the opponent back, and enables empowered combat. Can only be installed alongside the "God Charge Full" condition chip.',
      'chip.act_god_mode.unlock': 'Destroy 50 bots during God Mode.',
      'chip.mod_energy_siphon.name': 'Energy Siphon',
      'chip.mod_energy_siphon.short': '+Ultimate Energy on success (+0.10s CD).',
      'chip.mod_energy_siphon.detail':
        'Restores Ultimate Energy whenever the linked Jab/Push lands or Shield parries an attack. Adds +0.10s to the whole brain cell cooldown.',
      'chip.mod_energy_siphon.unlock': 'Activate and complete God Mode once.',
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
