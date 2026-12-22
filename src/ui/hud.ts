import { HP_BLOCKS, HP_PER_BLOCK, MAX_ENERGY } from '../config';
import type { InputController, MoveDir } from '../input/inputController';
import { LADDER_WINDOW_SIZE } from '../sim/brain/enemies';
import type { EnemyLadderState } from '../sim/brain/types';
import {
  AbilityType,
  DebugSettings,
  FighterId,
  SimEvent,
  SimState,
  clamp,
  getEffectiveAbilitySpec,
} from '../types';
import { t } from './i18n';
import { getUiTheme, type UiTheme } from './uiTheme';

type BlockState = 'intact' | 'cracked' | 'broken';

interface HpBarHandle {
  container: HTMLElement;
  blocks: HTMLElement[];
  states: BlockState[];
  lightningTimer: number | null;
  cascadeTimers: number[];
  ringOutLock: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createCrackSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'hp-block-crack');
  svg.setAttribute('viewBox', '0 0 24 18');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const darkCrack = document.createElementNS(SVG_NS, 'path');
  darkCrack.setAttribute('d', 'M14 0 L11 6 L14 9 L9 15 L11 18 M11 6 L5 8 M14 9 L19 11');
  darkCrack.setAttribute('fill', 'none');
  darkCrack.setAttribute('stroke', '#05080f');
  darkCrack.setAttribute('stroke-width', '2.4');
  darkCrack.setAttribute('stroke-linecap', 'round');
  darkCrack.setAttribute('stroke-linejoin', 'round');

  const brightEdge = document.createElementNS(SVG_NS, 'path');
  brightEdge.setAttribute('d', 'M14.7 0.5 L11.7 6.3 L14.6 9.2 L9.7 15.2 L11.5 17.6');
  brightEdge.setAttribute('fill', 'none');
  brightEdge.setAttribute('stroke', 'rgba(255, 255, 255, 0.72)');
  brightEdge.setAttribute('stroke-width', '0.9');
  brightEdge.setAttribute('stroke-linecap', 'round');
  brightEdge.setAttribute('stroke-linejoin', 'round');

  svg.append(darkCrack, brightEdge);
  return svg;
}

function createBulbArcSvg(variant: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'hp-bulb-arc');
  svg.setAttribute('viewBox', '0 0 28 46');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const variants = [
    'M 14 45 L 10 35 L 18 28 L 9 19 L 17 11 L 13 3 M 18 28 L 24 23 M 9 19 L 4 14',
    'M 14 45 L 19 36 L 10 27 L 19 18 L 11 10 L 15 3 M 10 27 L 4 22 M 19 18 L 24 13',
    'M 14 45 L 11 37 L 17 29 L 12 21 L 19 12 L 13 3 M 17 29 L 23 25 M 12 21 L 5 17',
  ];
  const pathData = variants[variant % variants.length];

  const glow = document.createElementNS(SVG_NS, 'path');
  glow.setAttribute('class', 'hp-bulb-arc-glow');
  glow.setAttribute('d', pathData);

  const core = document.createElementNS(SVG_NS, 'path');
  core.setAttribute('class', 'hp-bulb-arc-core');
  core.setAttribute('d', pathData);

  svg.append(glow, core);
  return svg;
}

function createLightningSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'hp-lightning-svg horiz');
  svg.setAttribute('viewBox', '0 0 320 26');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const pathData =
    'M 0 13 L 24 6 L 44 19 L 70 7 L 94 18 L 122 5 L 148 20 L 176 8 L 204 19 L 232 6 L 260 18 L 288 7 L 320 14';

  const glow = document.createElementNS(SVG_NS, 'path');
  glow.setAttribute('class', 'hp-lightning-glow');
  glow.setAttribute('d', pathData);

  const core = document.createElementNS(SVG_NS, 'path');
  core.setAttribute('class', 'hp-lightning-core');
  core.setAttribute('d', pathData);

  svg.append(glow, core);
  return svg;
}

export interface HudCallbacks {
  onTogglePause: () => void;
  onToggleSlowMo: () => void;
  onSetGameSpeed: (speed: number) => void;
  onFillEnergy?: () => void;
  onUnlockAllChips?: () => void;
  onAddCredits?: () => void;
}

export class Hud {
  private hpBars: Record<FighterId, HpBarHandle>;
  private bottomDock: HTMLElement;
  private energyRow: HTMLElement;
  private energyFill: HTMLElement;
  private energySurgeTimer: number | null = null;
  private btnUnlockPower: HTMLButtonElement;
  private moveKeys: Record<MoveDir, HTMLButtonElement>;
  private timerEl: HTMLElement;
  private uiTheme: UiTheme = getUiTheme();
  private nixieDigitEls: HTMLElement[] = [];
  private lastTimerDigits = '';
  private lastClassicTimerText = '';
  private lastTimeLeft = 30;
  private lastEnergyFill = '';
  private lastDockMode = '';
  private lastPowerReady = '';
  private ladderDotsEl: HTMLElement;
  private ladderDotEls: HTMLElement[];
  private playerBrainCostEl: HTMLElement;
  private playerBrainCostLabelEl: HTMLElement;
  private centerHudEl: HTMLElement;
  private resultTitleEl: HTMLElement;
  private resultSubEl: HTMLElement;

  private abilityCards: Record<
    AbilityType,
    Array<{ el: HTMLElement; cdFill: HTMLElement; syncPressed: boolean; lastHeight?: string }>
  >;
  private speedSwitcherEl: HTMLElement;
  private speedCoverEl: HTMLElement | null;
  private speedCoverInitialized = false;
  private speedCoverVisible = false;
  private userSpeedBtns: HTMLButtonElement[];

  private debugPanel: HTMLElement | null;
  private btnSlowMo: HTMLButtonElement | null = null;
  private btnFillEnergy: HTMLButtonElement | null = null;
  private btnUnlockAllChips: HTMLButtonElement | null = null;
  private btnAddCredits: HTMLButtonElement | null = null;
  private debugBody: HTMLElement | null = null;
  private debugToggleBtn: HTMLButtonElement | null = null;

  constructor(callbacks: HudCallbacks, isDebugMode: boolean) {
    this.hpBars = {
      blue: this.buildHpBar(this.q('#blue-hp-bar')),
      red: this.buildHpBar(this.q('#red-hp-bar')),
    };
    this.bottomDock = this.q('#bottom-dock');
    this.energyRow = this.q('.energy-row');
    this.energyFill = this.q('#energy-fill');
    this.btnUnlockPower = this.q('#btn-unlock-power') as HTMLButtonElement;
    this.moveKeys = {
      up: this.q('#key-w') as HTMLButtonElement,
      down: this.q('#key-s') as HTMLButtonElement,
      left: this.q('#key-a') as HTMLButtonElement,
      right: this.q('#key-d') as HTMLButtonElement,
    };
    this.timerEl = this.q('#round-timer');
    this.applyTimerMode(this.uiTheme);
    this.ladderDotsEl = this.q('#hud-ladder-dots');
    this.ladderDotEls = this.buildLadderDots(this.ladderDotsEl);
    this.playerBrainCostEl = this.q('#player-brain-cost');
    this.playerBrainCostLabelEl = this.q('#player-brain-cost-label');
    this.centerHudEl = this.q('.center-hud');
    this.resultTitleEl = this.q('#result-title');
    this.resultSubEl = this.q('#result-sub');

    const makeCards = (ab: AbilityType) => [
      { el: this.q(`#ab-${ab}`), cdFill: this.q(`#ab-${ab} .ab-cd`), syncPressed: true },
    ];
    this.abilityCards = {
      jab: makeCards('jab'),
      push: makeCards('push'),
      block: makeCards('block'),
      dash: makeCards('dash'),
    };

    this.speedSwitcherEl = this.q('.speed-switcher');
    this.speedCoverEl = document.querySelector<HTMLElement>('#speed-cover-plate');
    this.userSpeedBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.speed-btn[data-user-speed]'),
    );
    for (const btn of this.userSpeedBtns) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = Number.parseFloat(btn.dataset.userSpeed ?? '1');
        if (val === 0) {
          callbacks.onTogglePause();
        } else if (Number.isFinite(val)) {
          callbacks.onSetGameSpeed(val);
        }
      });
    }

    this.debugPanel = document.querySelector<HTMLElement>('.debug-panel');
    if (!isDebugMode) {
      this.debugPanel?.remove();
      this.debugPanel = null;
      return;
    }

    this.btnSlowMo = this.q('#btn-slowmo') as HTMLButtonElement;
    this.btnFillEnergy = document.querySelector<HTMLButtonElement>('#btn-fill-energy');
    this.btnUnlockAllChips = document.querySelector<HTMLButtonElement>('#btn-unlock-all-chips');
    this.btnAddCredits = document.querySelector<HTMLButtonElement>('#btn-add-credits');
    this.debugBody = this.q('#debug-body');
    this.debugToggleBtn = this.q('#debug-toggle') as HTMLButtonElement;

    this.btnSlowMo.addEventListener('click', () => callbacks.onToggleSlowMo());
    this.btnFillEnergy?.addEventListener('click', () => callbacks.onFillEnergy?.());
    this.btnUnlockAllChips?.addEventListener('click', () => callbacks.onUnlockAllChips?.());
    this.btnAddCredits?.addEventListener('click', () => callbacks.onAddCredits?.());

    this.debugToggleBtn.addEventListener('click', () => {
      if (!this.debugBody || !this.debugToggleBtn) return;
      const collapsed = this.debugBody.classList.toggle('collapsed');
      this.debugToggleBtn.textContent = collapsed ? '+' : '−';
    });
  }

  setSpeedSwitcherVisible(visible: boolean): void {
    this.speedSwitcherEl.hidden = !visible;
    if (!this.speedCoverEl) return;

    if (!this.speedCoverInitialized) {
      this.speedCoverInitialized = true;
      this.speedCoverVisible = visible;
      this.speedCoverEl.classList.remove('is-falling');
      this.speedCoverEl.classList.toggle('is-gone', visible);
      return;
    }

    if (visible && !this.speedCoverVisible) {
      // Unlocked live: rattle & tumble the bolted steel cover plate off!
      this.speedCoverVisible = true;
      this.speedCoverEl.classList.remove('is-gone', 'is-falling');
      void this.speedCoverEl.offsetWidth;
      this.speedCoverEl.classList.add('is-falling');
    } else if (!visible && this.speedCoverVisible) {
      // Reset progress: bolt the cover plate back on
      this.speedCoverVisible = false;
      this.speedCoverEl.classList.remove('is-falling', 'is-gone');
    }
  }

  private buildLadderDots(container: HTMLElement): HTMLElement[] {
    container.innerHTML = '';
    const dots: HTMLElement[] = [];
    for (let i = 0; i < LADDER_WINDOW_SIZE; i++) {
      const dot = document.createElement('span');
      dot.className = 'enemy-ladder-dot is-pending';
      dot.textContent = '·';
      container.append(dot);
      dots.push(dot);
    }
    return dots;
  }

  updateLadderResults(recentResults: EnemyLadderState['recentResults']): void {
    const latestIdx = Math.max(0, recentResults.length - 1);
    for (let i = 0; i < this.ladderDotEls.length; i++) {
      const dot = this.ladderDotEls[i];
      const r = recentResults[i];
      const isLatest = recentResults.length > 0 && i === latestIdx;
      dot.className = `enemy-ladder-dot ${r === 'W' ? 'is-win' : r === 'L' ? 'is-loss' : 'is-pending'}${isLatest ? ' is-latest' : ''}`;
      dot.textContent = r ?? '·';
    }
  }

  setPlayerBrainCostVisible(visible: boolean): void {
    this.playerBrainCostEl.hidden = !visible;
  }

  updatePlayerBrainCost(cost: number): void {
    this.playerBrainCostLabelEl.textContent = `${Math.max(0, Math.round(cost))} CR`;
  }

  setUiTheme(theme: UiTheme): void {
    this.uiTheme = theme;
    this.applyTimerMode(theme);
    this.clearElectrocution();
  }

  private applyTimerMode(theme: UiTheme): void {
    if (theme === 'analog') {
      this.buildNixieTimer(this.timerEl);
      this.lastTimerDigits = '';
      this.updateNixieTimer(this.lastTimeLeft);
    } else {
      this.timerEl.classList.remove('nixie-timer');
      this.nixieDigitEls = [];
      this.lastTimerDigits = '';
      this.timerEl.textContent = this.lastTimeLeft.toFixed(1);
    }
  }

  private buildNixieTimer(container: HTMLElement): void {
    container.innerHTML = '';
    container.classList.add('nixie-timer');
    this.nixieDigitEls = [];

    const makeTube = (initial: string): HTMLElement => {
      const tube = document.createElement('span');
      tube.className = 'nixie-tube';

      const backImg = document.createElement('img');
      backImg.className = 'nixie-bulb-back';
      backImg.src = './assets/ui/nixie-bulb-back.png';
      backImg.alt = '';
      backImg.draggable = false;
      backImg.setAttribute('aria-hidden', 'true');

      const digit = document.createElement('span');
      digit.className = 'nixie-digit';
      digit.textContent = initial;

      const glassImg = document.createElement('img');
      glassImg.className = 'nixie-bulb-glass';
      glassImg.src = './assets/ui/nixie-bulb-glass.png';
      glassImg.alt = '';
      glassImg.draggable = false;
      glassImg.setAttribute('aria-hidden', 'true');

      tube.append(backImg, digit, glassImg);
      this.nixieDigitEls.push(digit);
      return tube;
    };

    const dot = document.createElement('span');
    dot.className = 'nixie-dot';
    dot.setAttribute('aria-hidden', 'true');

    container.append(makeTube('3'), makeTube('0'), dot, makeTube('0'));
    this.lastTimerDigits = '300';
  }

  private updateNixieTimer(timeLeft: number): void {
    const clamped = Math.max(0, Math.min(99.9, timeLeft));
    const tenthsTotal = Math.round(clamped * 10);
    const d0 = String(Math.floor(tenthsTotal / 100) % 10);
    const d1 = String(Math.floor(tenthsTotal / 10) % 10);
    const d2 = String(tenthsTotal % 10);
    const digits = d0 + d1 + d2;
    if (digits === this.lastTimerDigits) return;
    this.lastTimerDigits = digits;
    this.nixieDigitEls[0].textContent = d0;
    this.nixieDigitEls[1].textContent = d1;
    this.nixieDigitEls[2].textContent = d2;
  }

  private buildHpBar(container: HTMLElement): HpBarHandle {
    container.innerHTML = '';
    const blocks: HTMLElement[] = [];
    const states: BlockState[] = [];

    for (let i = 0; i < HP_BLOCKS; i++) {
      const block = document.createElement('div');
      block.className = 'hp-block';
      block.dataset.state = 'intact';
      block.style.setProperty('--i', String(HP_BLOCKS - 1 - i));

      const shell = document.createElement('div');
      shell.className = 'hp-block-shell';

      const socket = document.createElement('div');
      socket.className = 'hp-block-socket';

      const body = document.createElement('div');
      body.className = 'hp-block-body';

      const filament = document.createElement('span');
      filament.className = 'hp-tube-filament';
      filament.setAttribute('aria-hidden', 'true');
      body.append(filament);

      const crack = createCrackSvg();
      const bulbArc = createBulbArcSvg(i);

      const shard1 = document.createElement('div');
      shard1.className = 'hp-shard hp-shard-1';
      const shard2 = document.createElement('div');
      shard2.className = 'hp-shard hp-shard-2';
      const shard3 = document.createElement('div');
      shard3.className = 'hp-shard hp-shard-3';

      shell.append(socket, body, crack, bulbArc, shard1, shard2, shard3);
      block.append(shell);
      container.append(block);

      blocks.push(block);
      states.push('intact');
    }

    container.append(createLightningSvg());

    return {
      container,
      blocks,
      states,
      lightningTimer: null,
      cascadeTimers: [],
      ringOutLock: false,
    };
  }

  private clearBarTimers(bar: HpBarHandle): void {
    if (bar.lightningTimer !== null) {
      window.clearTimeout(bar.lightningTimer);
      bar.lightningTimer = null;
    }
    for (const timerId of bar.cascadeTimers) {
      window.clearTimeout(timerId);
    }
    bar.cascadeTimers.length = 0;
    bar.container.classList.remove('is-electrocuted');
    for (const el of bar.blocks) {
      el.classList.remove('is-zapping');
    }
  }

  ingestEvents(events: SimEvent[]): void {
    const hasGodEnemyRespawn = events.some((e) => e.type === 'god_enemy_respawn');
    for (const ev of events) {
      if (ev.type === 'ring_out') {
        const autoReleaseMs = ev.loser === 'red' && hasGodEnemyRespawn ? 520 : null;
        this.triggerRimLightning(ev.loser, autoReleaseMs);
      } else if (ev.type === 'energy_gain') {
        this.triggerEnergySurge(ev.source === 'round_win');
      }
    }
  }

  triggerEnergySurge(major = false): void {
    if (this.energySurgeTimer !== null) {
      window.clearTimeout(this.energySurgeTimer);
      this.energySurgeTimer = null;
    }

    this.energyRow.classList.remove('is-surging', 'is-major-surge');
    void this.energyRow.offsetWidth;
    this.energyRow.classList.add('is-surging');
    if (major) {
      this.energyRow.classList.add('is-major-surge');
    }

    this.energySurgeTimer = window.setTimeout(
      () => {
        this.energyRow.classList.remove('is-surging', 'is-major-surge');
        this.energySurgeTimer = null;
      },
      major ? 620 : 400,
    );
  }

  triggerRimLightning(fighter: FighterId, autoReleaseMs: number | null = null): void {
    const bar = this.hpBars[fighter];
    this.clearBarTimers(bar);

    if (this.uiTheme === 'analog') {
      bar.ringOutLock = true;
      const fast = autoReleaseMs !== null;
      const liveStepMs = fast ? 72 : 132;
      const deadStepMs = fast ? 36 : 56;
      const popDelayMs = fast ? 52 : 95;
      const arcDurMs = fast ? 115 : 195;

      let cursorMs = 0;
      for (let i = HP_BLOCKS - 1; i >= 0; i--) {
        const idx = i;
        const wasAlive = bar.states[idx] !== 'broken';
        const startAt = cursorMs;

        bar.cascadeTimers.push(
          window.setTimeout(() => {
            const el = bar.blocks[idx];
            el.classList.remove('is-zapping');
            void el.offsetWidth;
            el.classList.add('is-zapping');
          }, startAt),
        );

        if (wasAlive) {
          bar.cascadeTimers.push(
            window.setTimeout(() => {
              const el = bar.blocks[idx];
              el.dataset.state = 'broken';
              bar.states[idx] = 'broken';
              el.classList.remove('just-cracked', 'just-broken');
              void el.offsetWidth;
              el.classList.add('just-broken');
            }, startAt + popDelayMs),
          );
        }

        bar.cascadeTimers.push(
          window.setTimeout(() => {
            bar.blocks[idx].classList.remove('is-zapping');
          }, startAt + (wasAlive ? arcDurMs : Math.round(arcDurMs * 0.62))),
        );

        cursorMs += wasAlive ? liveStepMs : deadStepMs;
      }

      if (autoReleaseMs !== null) {
        bar.lightningTimer = window.setTimeout(() => {
          bar.ringOutLock = false;
          bar.lightningTimer = null;
        }, Math.max(autoReleaseMs, cursorMs + 40));
      }
      return;
    }

    void bar.container.offsetWidth;
    bar.container.classList.add('is-electrocuted');

    bar.lightningTimer = window.setTimeout(() => {
      bar.container.classList.remove('is-electrocuted');
      bar.lightningTimer = null;
    }, 1150);
  }

  clearElectrocution(): void {
    for (const id of ['blue', 'red'] as const) {
      const bar = this.hpBars[id];
      this.clearBarTimers(bar);
      bar.ringOutLock = false;
    }
  }

  resetEffects(): void {
    if (this.energySurgeTimer !== null) {
      window.clearTimeout(this.energySurgeTimer);
      this.energySurgeTimer = null;
    }
    this.energyRow.classList.remove('is-surging', 'is-major-surge');

    for (const id of ['blue', 'red'] as const) {
      const bar = this.hpBars[id];
      this.clearBarTimers(bar);
      bar.ringOutLock = false;
      for (let i = 0; i < bar.blocks.length; i++) {
        bar.blocks[i].classList.remove('just-cracked', 'just-broken');
        bar.blocks[i].dataset.state = 'intact';
        bar.states[i] = 'intact';
      }
    }
  }

  private updateHpBar(id: FighterId, hp: number): void {
    const bar = this.hpBars[id];
    if (bar.ringOutLock) return;
    for (let i = 0; i < HP_BLOCKS; i++) {
      const blockHp = clamp(hp - i * HP_PER_BLOCK, 0, HP_PER_BLOCK);
      const nextState: BlockState =
        blockHp >= HP_PER_BLOCK ? 'intact' : blockHp > 0 ? 'cracked' : 'broken';
      const prevState = bar.states[i];

      if (nextState !== prevState) {
        const el = bar.blocks[i];
        el.dataset.state = nextState;
        bar.states[i] = nextState;

        el.classList.remove('just-cracked', 'just-broken');
        if (nextState === 'cracked' || nextState === 'broken') {
          void el.offsetWidth;
          el.classList.add(nextState === 'cracked' ? 'just-cracked' : 'just-broken');
        }
      }
    }
  }

  private q(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }

  update(sim: SimState, input: InputController, debug: DebugSettings): void {
    this.updateHpBar('blue', sim.blue.hp);
    this.updateHpBar('red', sim.red.hp);

    const energyPct = clamp((sim.energy / MAX_ENERGY) * 100, 0, 100);
    const fillStr = `${energyPct.toFixed(1)}%`;
    if (fillStr !== this.lastEnergyFill) {
      this.lastEnergyFill = fillStr;
      this.energyFill.style.setProperty('--fill', fillStr);
    }

    const isEnergyFull = sim.energy >= MAX_ENERGY && !sim.godMode;
    const powerReady = isEnergyFull && !sim.roundOver;
    this.energyRow.classList.toggle('is-full', isEnergyFull);
    this.energyRow.classList.toggle('is-burning', sim.godMode);

    const nextMode = sim.godMode ? 'god' : 'auto';
    if (nextMode !== this.lastDockMode) {
      this.lastDockMode = nextMode;
      this.bottomDock.dataset.mode = nextMode;
    }
    const nextPowerReady = powerReady ? 'true' : 'false';
    if (nextPowerReady !== this.lastPowerReady) {
      this.lastPowerReady = nextPowerReady;
      this.bottomDock.dataset.powerReady = nextPowerReady;
      this.btnUnlockPower.disabled = !powerReady;
      this.btnUnlockPower.classList.toggle('is-ready', powerReady);
    }

    this.lastTimeLeft = sim.timeLeft;
    if (this.uiTheme === 'analog') {
      this.updateNixieTimer(sim.timeLeft);
    } else {
      const classicText = sim.timeLeft.toFixed(1);
      if (classicText !== this.lastClassicTimerText) {
        this.lastClassicTimerText = classicText;
        this.timerEl.textContent = classicText;
      }
    }
    this.timerEl.classList.toggle('urgent', sim.timeLeft <= 5 && !sim.roundOver);

    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      this.moveKeys[dir].classList.toggle('pressed', input.isMoveDirActive(dir));
    }

    const abilities: AbilityType[] = ['jab', 'push', 'block', 'dash'];
    for (const ab of abilities) {
      const cd = sim.blue.cooldowns[ab];
      const maxCd = getEffectiveAbilitySpec(ab, sim.godMode).cooldown;
      const ratio = clamp(cd / maxCd, 0, 1);
      const heightStr = `${(ratio * 100).toFixed(1)}%`;
      for (const card of this.abilityCards[ab]) {
        if (card.lastHeight !== heightStr) {
          card.lastHeight = heightStr;
          card.cdFill.style.height = heightStr;
        }
        card.el.classList.toggle('ready', cd <= 0.01);
        card.el.classList.toggle('active', sim.blue.action === ab);
        if (card.syncPressed) {
          card.el.classList.toggle('pressed', input.isAbilityInputPressed(ab));
        }
      }
    }

    if (sim.roundOver && sim.lastEndReason && sim.lastWinner) {
      this.centerHudEl.classList.add('round-over');
      this.resultTitleEl.textContent =
        sim.lastEndReason === 'ring_out'
          ? t('result.ringOut')
          : sim.lastEndReason === 'ko'
            ? t('result.ko')
            : t('result.timeout');

      if (sim.lastWinner === 'blue') {
        this.resultSubEl.textContent = t('result.blueWins');
        this.centerHudEl.dataset.winner = 'blue';
      } else if (sim.lastWinner === 'red') {
        this.resultSubEl.textContent = t('result.redWins');
        this.centerHudEl.dataset.winner = 'red';
      } else {
        this.resultSubEl.textContent = t('result.draw');
        this.centerHudEl.dataset.winner = 'draw';
      }
    } else {
      this.centerHudEl.classList.remove('round-over');
      delete this.centerHudEl.dataset.winner;
    }

    for (const btn of this.userSpeedBtns) {
      const preset = Number.parseFloat(btn.dataset.userSpeed ?? '1');
      const isActive =
        preset === 0
          ? debug.paused
          : !debug.paused && Math.abs(debug.gameSpeed - preset) < 0.01;
      btn.classList.toggle('is-active', isActive);
    }

    if (this.debugPanel && this.btnSlowMo) {
      this.btnSlowMo.classList.toggle('is-active', Math.abs(debug.gameSpeed - 0.25) < 0.01);
    }
  }
}
