export type Locale = 'ru' | 'en';

export type OverridePhraseKind = 'hit' | 'push' | 'block' | 'ring_out';
export type CrowdChantKind = 'hit' | 'block' | 'ring_out';

export interface TranslationStrings {
  'page.title': string;
  'page.appTitle': string;
  'fullscreen.enter': string;
  'fullscreen.exit': string;
  'menu.label': string;
  'menu.language': string;
  'menu.resetMatch': string;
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
  'energy.unit': string;
  'ability.jab.key': string;
  'ability.jab.name': string;
  'ability.push.key': string;
  'ability.push.name': string;
  'ability.block.key': string;
  'ability.block.name': string;
  'ability.dash.key': string;
  'ability.dash.name': string;
  'mobile.controlsAria': string;
  'mobile.tag.jab': string;
  'mobile.tag.push': string;
  'mobile.tag.block': string;
  'mobile.tag.dash': string;
  'hint.move': string;
  'hint.aim': string;
  'hint.override': string;
  'debug.title': string;
  'debug.toggleTitle': string;
  'debug.pause': string;
  'debug.resume': string;
  'debug.slowmo': string;
  'debug.restart': string;
  'debug.spectator': string;
  'debug.speed': string;
  'debug.fog': string;
  'debug.regen': string;
  'debug.mute': string;
}

export type TranslationKey = keyof TranslationStrings;

interface LocalePack {
  strings: TranslationStrings;
  overridePhrases: Record<OverridePhraseKind, readonly string[]>;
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
      'menu.resetMatch': 'Рестарт боя (0 : 0)',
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
      'energy.label': 'ПЕРЕХВАТ',
      'energy.unit': 'с',
      'ability.jab.key': 'ЛКМ / Q',
      'ability.jab.name': 'Джеб',
      'ability.push.key': 'ПКМ / E',
      'ability.push.name': 'Толчок',
      'ability.block.key': 'Space / F',
      'ability.block.name': 'Щит',
      'ability.dash.key': 'Shift / R',
      'ability.dash.name': 'Рывок',
      'mobile.controlsAria': 'Мобильное управление',
      'mobile.tag.jab': 'ATK',
      'mobile.tag.push': 'SUMO',
      'mobile.tag.block': 'DEF',
      'mobile.tag.dash': 'EVA',
      'hint.move': '[WASD / Стрелки] Движение',
      'hint.aim': '[Мышь / Авто] Прицел',
      'hint.override': 'Любое нажатие перехватывает управление',
      'debug.title': 'DEBUG // ПОЛИГОН',
      'debug.toggleTitle': 'Свернуть/развернуть',
      'debug.pause': 'Пауза (P)',
      'debug.resume': 'Продолжить (P)',
      'debug.slowmo': 'Слоу-мо 0.25x',
      'debug.restart': 'Рестарт',
      'debug.spectator': 'Бот vs Бот',
      'debug.speed': 'Скорость игры',
      'debug.fog': 'Туман войны (150°)',
      'debug.regen': 'Реген энергии (+4%/с)',
      'debug.mute': 'Без звука',
    },
    overridePhrases: {
      hit: ['+ ТАЙМИНГ УСВОЕН', '+ ПАТТЕРН ЗАПИСАН'],
      push: ['+ ИМПУЛЬС ЗАКРЕПЛЁН', '+ ВЕКТОР УСВОЕН'],
      block: ['+ БЛОК ОТКАЛИБРОВАН'],
      ring_out: ['+ ПАТТЕРН ЗАПИСАН', '+ ДОМИНИРОВАНИЕ'],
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
      'menu.resetMatch': 'Restart Match (0 : 0)',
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
      'energy.label': 'OVERRIDE',
      'energy.unit': 's',
      'ability.jab.key': 'LMB / Q',
      'ability.jab.name': 'Jab',
      'ability.push.key': 'RMB / E',
      'ability.push.name': 'Push',
      'ability.block.key': 'Space / F',
      'ability.block.name': 'Shield',
      'ability.dash.key': 'Shift / R',
      'ability.dash.name': 'Dash',
      'mobile.controlsAria': 'Mobile controls',
      'mobile.tag.jab': 'ATK',
      'mobile.tag.push': 'SUMO',
      'mobile.tag.block': 'DEF',
      'mobile.tag.dash': 'EVA',
      'hint.move': '[WASD / Arrows] Move',
      'hint.aim': '[Mouse / Auto] Aim',
      'hint.override': 'Any input overrides AI control',
      'debug.title': 'DEBUG // POLYGON',
      'debug.toggleTitle': 'Collapse/expand',
      'debug.pause': 'Pause (P)',
      'debug.resume': 'Resume (P)',
      'debug.slowmo': 'Slow-mo 0.25x',
      'debug.restart': 'Restart',
      'debug.spectator': 'Bot vs Bot',
      'debug.speed': 'Game speed',
      'debug.fog': 'Fog of war (150°)',
      'debug.regen': 'Energy regen (+4%/s)',
      'debug.mute': 'Mute audio',
    },
    overridePhrases: {
      hit: ['+ TIMING LEARNED', '+ PATTERN SAVED'],
      push: ['+ IMPULSE LOCKED', '+ VECTOR LEARNED'],
      block: ['+ GUARD CALIBRATED'],
      ring_out: ['+ PATTERN SAVED', '+ DOMINANCE'],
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

export function getOverridePhrases(kind: OverridePhraseKind): readonly string[] {
  return LOCALE_PACKS[currentLocale].overridePhrases[kind];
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
