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
