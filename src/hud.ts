import { t } from './i18n';
import {
  ABILITY_SPECS,
  AbilityType,
  DebugSettings,
  FighterId,
  HP_BLOCKS,
  HP_PER_BLOCK,
  MAX_ENERGY,
  OVERRIDE_DURATION_SEC,
  SimEvent,
  SimState,
  clamp,
} from './types';

type BlockState = 'intact' | 'cracked' | 'broken';

interface HpBarHandle {
  container: HTMLElement;
  blocks: HTMLElement[];
  states: BlockState[];
  lightningTimer: number | null;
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

function createLightningSvg(orientation: 'horiz' | 'vert'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `hp-lightning-svg ${orientation}`);
  svg.setAttribute(
    'viewBox',
    orientation === 'horiz' ? '0 0 320 26' : '0 0 26 220',
  );
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const pathData =
    orientation === 'horiz'
      ? 'M 0 13 L 24 6 L 44 19 L 70 7 L 94 18 L 122 5 L 148 20 L 176 8 L 204 19 L 232 6 L 260 18 L 288 7 L 320 14'
      : 'M 13 220 L 6 196 L 19 174 L 7 150 L 18 126 L 5 100 L 20 76 L 8 52 L 19 28 L 12 0';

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
  onRestartRound: () => void;
  onToggleSpectator: () => void;
  onToggleFogOfWar: (enabled: boolean) => void;
  onToggleEnergyRegen: (enabled: boolean) => void;
  onToggleMute: (muted: boolean) => void;
}

export class Hud {
  private hpBars: Record<FighterId, HpBarHandle>;
  private energyFill: HTMLElement;
  private energyText: HTMLElement;
  private timerEl: HTMLElement;
  private scoreBlueEl: HTMLElement;
  private scoreRedEl: HTMLElement;
  private centerHudEl: HTMLElement;
  private resultTitleEl: HTMLElement;
  private resultSubEl: HTMLElement;

  private abilityCards: Record<
    AbilityType,
    Array<{ el: HTMLElement; cdFill: HTMLElement }>
  >;
  private userSpeedBtns: HTMLButtonElement[];

  private debugPanel: HTMLElement | null;
  private btnPause: HTMLButtonElement | null = null;
  private btnSlowMo: HTMLButtonElement | null = null;
  private btnSpectator: HTMLButtonElement | null = null;
  private rngSpeed: HTMLInputElement | null = null;
  private speedValueEl: HTMLElement | null = null;
  private speedPresetBtns: HTMLButtonElement[] = [];
  private chkFog: HTMLInputElement | null = null;
  private chkRegen: HTMLInputElement | null = null;
  private chkMute: HTMLInputElement | null = null;
  private debugBody: HTMLElement | null = null;
  private debugToggleBtn: HTMLButtonElement | null = null;

  constructor(callbacks: HudCallbacks, isDebugMode: boolean) {
    this.hpBars = {
      blue: this.buildHpBar(this.q('#blue-hp-bar')),
      red: this.buildHpBar(this.q('#red-hp-bar')),
    };
    this.energyFill = this.q('#energy-fill');
    this.energyText = this.q('#energy-text');
    this.timerEl = this.q('#round-timer');
    this.scoreBlueEl = this.q('#score-blue');
    this.scoreRedEl = this.q('#score-red');
    this.centerHudEl = this.q('.center-hud');
    this.resultTitleEl = this.q('#result-title');
    this.resultSubEl = this.q('#result-sub');

    this.abilityCards = {
      jab: [
        { el: this.q('#ab-jab'), cdFill: this.q('#ab-jab .ab-cd') },
        { el: this.q('#mab-jab'), cdFill: this.q('#mab-jab .ab-cd') },
      ],
      push: [
        { el: this.q('#ab-push'), cdFill: this.q('#ab-push .ab-cd') },
        { el: this.q('#mab-push'), cdFill: this.q('#mab-push .ab-cd') },
      ],
      block: [
        { el: this.q('#ab-block'), cdFill: this.q('#ab-block .ab-cd') },
        { el: this.q('#mab-block'), cdFill: this.q('#mab-block .ab-cd') },
      ],
      dash: [
        { el: this.q('#ab-dash'), cdFill: this.q('#ab-dash .ab-cd') },
        { el: this.q('#mab-dash'), cdFill: this.q('#mab-dash .ab-cd') },
      ],
    };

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

    this.btnPause = this.q('#btn-pause') as HTMLButtonElement;
    this.btnSlowMo = this.q('#btn-slowmo') as HTMLButtonElement;
    const btnRestart = this.q('#btn-restart') as HTMLButtonElement;
    this.btnSpectator = this.q('#btn-spectator') as HTMLButtonElement;
    this.rngSpeed = this.q('#rng-speed') as HTMLInputElement;
    this.speedValueEl = this.q('#speed-value');
    this.speedPresetBtns = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.speed-presets button[data-speed]'),
    );
    this.chkFog = this.q('#chk-fog') as HTMLInputElement;
    this.chkRegen = this.q('#chk-regen') as HTMLInputElement;
    this.chkMute = this.q('#chk-mute') as HTMLInputElement;
    this.debugBody = this.q('#debug-body');
    this.debugToggleBtn = this.q('#debug-toggle') as HTMLButtonElement;

    this.btnPause.addEventListener('click', () => callbacks.onTogglePause());
    this.btnSlowMo.addEventListener('click', () => callbacks.onToggleSlowMo());
    btnRestart.addEventListener('click', () => callbacks.onRestartRound());
    this.btnSpectator.addEventListener('click', () => callbacks.onToggleSpectator());
    this.rngSpeed.addEventListener('input', () => {
      const val = Number.parseFloat(this.rngSpeed?.value ?? '1');
      if (Number.isFinite(val)) {
        callbacks.onSetGameSpeed(val);
      }
    });
    for (const btn of this.speedPresetBtns) {
      btn.addEventListener('click', () => {
        const val = Number.parseFloat(btn.dataset.speed ?? '1');
        if (Number.isFinite(val)) {
          callbacks.onSetGameSpeed(val);
        }
      });
    }
    this.chkFog.addEventListener('change', () =>
      callbacks.onToggleFogOfWar(this.chkFog?.checked ?? false),
    );
    this.chkRegen.addEventListener('change', () =>
      callbacks.onToggleEnergyRegen(this.chkRegen?.checked ?? true),
    );
    this.chkMute.addEventListener('change', () =>
      callbacks.onToggleMute(this.chkMute?.checked ?? false),
    );

    this.debugToggleBtn.addEventListener('click', () => {
      if (!this.debugBody || !this.debugToggleBtn) return;
      const collapsed = this.debugBody.classList.toggle('collapsed');
      this.debugToggleBtn.textContent = collapsed ? '+' : '−';
    });
  }

  setMobileMode(isMobile: boolean): void {
    if (!this.debugBody || !this.debugToggleBtn) return;
    if (isMobile) {
      this.debugBody.classList.add('collapsed');
      this.debugToggleBtn.textContent = '+';
    }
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

      const crack = createCrackSvg();

      const shard1 = document.createElement('div');
      shard1.className = 'hp-shard hp-shard-1';
      const shard2 = document.createElement('div');
      shard2.className = 'hp-shard hp-shard-2';
      const shard3 = document.createElement('div');
      shard3.className = 'hp-shard hp-shard-3';

      shell.append(socket, body, crack, shard1, shard2, shard3);
      block.append(shell);
      container.append(block);

      blocks.push(block);
      states.push('intact');
    }

    container.append(createLightningSvg('horiz'), createLightningSvg('vert'));

    return {
      container,
      blocks,
      states,
      lightningTimer: null,
    };
  }

  ingestEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'ring_out') {
        this.triggerRimLightning(ev.loser);
      }
    }
  }

  triggerRimLightning(fighter: FighterId): void {
    const bar = this.hpBars[fighter];
    if (bar.lightningTimer !== null) {
      window.clearTimeout(bar.lightningTimer);
      bar.lightningTimer = null;
    }

    bar.container.classList.remove('is-electrocuted');
    void bar.container.offsetWidth;
    bar.container.classList.add('is-electrocuted');

    bar.lightningTimer = window.setTimeout(() => {
      bar.container.classList.remove('is-electrocuted');
      bar.lightningTimer = null;
    }, 1150);
  }

  resetEffects(): void {
    for (const id of ['blue', 'red'] as const) {
      const bar = this.hpBars[id];
      if (bar.lightningTimer !== null) {
        window.clearTimeout(bar.lightningTimer);
        bar.lightningTimer = null;
      }
      bar.container.classList.remove('is-electrocuted');
      for (let i = 0; i < bar.blocks.length; i++) {
        bar.blocks[i].classList.remove('just-cracked', 'just-broken');
        bar.blocks[i].dataset.state = 'intact';
        bar.states[i] = 'intact';
      }
    }
  }

  private updateHpBar(id: FighterId, hp: number): void {
    const bar = this.hpBars[id];
    for (let i = 0; i < HP_BLOCKS; i++) {
      const blockHp = clamp(hp - i * HP_PER_BLOCK, 0, HP_PER_BLOCK);
      const nextState: BlockState =
        blockHp >= HP_PER_BLOCK ? 'intact' : blockHp > 0 ? 'cracked' : 'broken';
      const prevState = bar.states[i];

      if (nextState !== prevState) {
        const el = bar.blocks[i];
        el.dataset.state = nextState;
        bar.states[i] = nextState;

        if (nextState === 'intact') {
          el.classList.remove('just-cracked', 'just-broken');
        } else if (nextState === 'cracked') {
          el.classList.remove('just-cracked', 'just-broken');
          void el.offsetWidth;
          el.classList.add('just-cracked');
        } else if (nextState === 'broken') {
          el.classList.remove('just-cracked', 'just-broken');
          void el.offsetWidth;
          el.classList.add('just-broken');
        }
      }
    }
  }

  private q(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }

  update(sim: SimState, energy: number, debug: DebugSettings): void {
    this.updateHpBar('blue', sim.blue.hp);
    this.updateHpBar('red', sim.red.hp);

    const energyPct = clamp((energy / MAX_ENERGY) * 100, 0, 100);
    const secLeft = (energy / MAX_ENERGY) * OVERRIDE_DURATION_SEC;
    this.energyFill.style.setProperty('--fill', `${energyPct.toFixed(1)}%`);
    this.energyText.textContent = `${secLeft.toFixed(1)}${t('energy.unit')}`;

    this.timerEl.textContent = sim.timeLeft.toFixed(1);
    this.timerEl.classList.toggle('urgent', sim.timeLeft <= 5 && !sim.roundOver);
    this.scoreBlueEl.textContent = String(sim.scores.blue);
    this.scoreRedEl.textContent = String(sim.scores.red);

    // Ability cooldown overlays (desktop cards + mobile buttons)
    const abilities: AbilityType[] = ['jab', 'push', 'block', 'dash'];
    for (const ab of abilities) {
      const cd = sim.blue.cooldowns[ab];
      const maxCd = ABILITY_SPECS[ab].cooldown;
      const ratio = clamp(cd / maxCd, 0, 1);
      for (const card of this.abilityCards[ab]) {
        card.cdFill.style.height = `${(ratio * 100).toFixed(1)}%`;
        card.el.classList.toggle('ready', cd <= 0.01);
        card.el.classList.toggle('active', sim.blue.action === ab);
      }
    }

    // Round-end winner display inside top center HUD (replaces timer)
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

    // Debug panel active state sync (dev-only)
    if (
      this.debugPanel &&
      this.btnPause &&
      this.btnSlowMo &&
      this.btnSpectator &&
      this.rngSpeed &&
      this.speedValueEl &&
      this.chkFog &&
      this.chkRegen &&
      this.chkMute
    ) {
      this.btnPause.classList.toggle('is-active', debug.paused);
      this.btnPause.textContent = debug.paused ? t('debug.resume') : t('debug.pause');
      this.btnSlowMo.classList.toggle('is-active', Math.abs(debug.gameSpeed - 0.25) < 0.01);
      this.btnSpectator.classList.toggle('is-active', debug.spectatorMode);
      const speedStr = debug.gameSpeed.toFixed(2);
      if (this.rngSpeed.value !== speedStr) {
        this.rngSpeed.value = speedStr;
      }
      this.speedValueEl.textContent = `${speedStr}x`;
      for (const btn of this.speedPresetBtns) {
        const preset = Number.parseFloat(btn.dataset.speed ?? '1');
        btn.classList.toggle('is-active', Math.abs(debug.gameSpeed - preset) < 0.01);
      }
      this.chkFog.checked = debug.fogOfWar;
      this.chkRegen.checked = debug.energyRegen;
      this.chkMute.checked = debug.muted;
    }
  }
}
