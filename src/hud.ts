import {
  ABILITY_SPECS,
  AbilityType,
  DebugSettings,
  MAX_ENERGY,
  MAX_HP,
  OVERRIDE_DURATION_SEC,
  SimState,
  clamp,
} from './types';

export interface HudCallbacks {
  onTogglePause: () => void;
  onToggleSlowMo: () => void;
  onRestartRound: () => void;
  onToggleSpectator: () => void;
  onToggleFogOfWar: (enabled: boolean) => void;
  onToggleEnergyRegen: (enabled: boolean) => void;
  onToggleMute: (muted: boolean) => void;
}

export class Hud {
  private blueHpFill: HTMLElement;
  private blueHpText: HTMLElement;
  private redHpFill: HTMLElement;
  private redHpText: HTMLElement;
  private energyFill: HTMLElement;
  private energyText: HTMLElement;
  private timerEl: HTMLElement;
  private scoreBlueEl: HTMLElement;
  private scoreRedEl: HTMLElement;
  private statusBadge: HTMLElement;
  private centerHudEl: HTMLElement;
  private resultTitleEl: HTMLElement;
  private resultSubEl: HTMLElement;

  private abilityCards: Record<
    AbilityType,
    Array<{ el: HTMLElement; cdFill: HTMLElement }>
  >;

  private debugPanel: HTMLElement | null;
  private btnPause: HTMLButtonElement | null = null;
  private btnSlowMo: HTMLButtonElement | null = null;
  private btnSpectator: HTMLButtonElement | null = null;
  private chkFog: HTMLInputElement | null = null;
  private chkRegen: HTMLInputElement | null = null;
  private chkMute: HTMLInputElement | null = null;
  private debugBody: HTMLElement | null = null;
  private debugToggleBtn: HTMLButtonElement | null = null;

  constructor(callbacks: HudCallbacks, isDebugMode: boolean) {
    this.blueHpFill = this.q('#blue-hp-fill');
    this.blueHpText = this.q('#blue-hp-text');
    this.redHpFill = this.q('#red-hp-fill');
    this.redHpText = this.q('#red-hp-text');
    this.energyFill = this.q('#energy-fill');
    this.energyText = this.q('#energy-text');
    this.timerEl = this.q('#round-timer');
    this.scoreBlueEl = this.q('#score-blue');
    this.scoreRedEl = this.q('#score-red');
    this.statusBadge = this.q('#status-badge');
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
    this.chkFog = this.q('#chk-fog') as HTMLInputElement;
    this.chkRegen = this.q('#chk-regen') as HTMLInputElement;
    this.chkMute = this.q('#chk-mute') as HTMLInputElement;
    this.debugBody = this.q('#debug-body');
    this.debugToggleBtn = this.q('#debug-toggle') as HTMLButtonElement;

    this.btnPause.addEventListener('click', () => callbacks.onTogglePause());
    this.btnSlowMo.addEventListener('click', () => callbacks.onToggleSlowMo());
    btnRestart.addEventListener('click', () => callbacks.onRestartRound());
    this.btnSpectator.addEventListener('click', () => callbacks.onToggleSpectator());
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

  private q(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }

  update(sim: SimState, energy: number, overrideActive: boolean, debug: DebugSettings): void {
    const bluePct = clamp((sim.blue.hp / MAX_HP) * 100, 0, 100);
    const redPct = clamp((sim.red.hp / MAX_HP) * 100, 0, 100);
    this.blueHpFill.style.setProperty('--fill', `${bluePct.toFixed(1)}%`);
    this.blueHpText.textContent = `${Math.ceil(sim.blue.hp)} HP`;
    this.redHpFill.style.setProperty('--fill', `${redPct.toFixed(1)}%`);
    this.redHpText.textContent = `${Math.ceil(sim.red.hp)} HP`;

    const energyPct = clamp((energy / MAX_ENERGY) * 100, 0, 100);
    const secLeft = (energy / MAX_ENERGY) * OVERRIDE_DURATION_SEC;
    this.energyFill.style.setProperty('--fill', `${energyPct.toFixed(1)}%`);
    this.energyText.textContent = `${secLeft.toFixed(1)}s`;

    this.timerEl.textContent = sim.timeLeft.toFixed(1);
    this.timerEl.classList.toggle('urgent', sim.timeLeft <= 5 && !sim.roundOver);
    this.scoreBlueEl.textContent = String(sim.scores.blue);
    this.scoreRedEl.textContent = String(sim.scores.red);

    if (debug.spectatorMode) {
      this.statusBadge.textContent = 'BOT VS BOT';
      this.statusBadge.className = 'status-badge spectator';
    } else if (overrideActive) {
      this.statusBadge.textContent = 'MANUAL OVERRIDE';
      this.statusBadge.className = 'status-badge override';
    } else {
      this.statusBadge.textContent = 'AUTONOMOUS AI';
      this.statusBadge.className = 'status-badge auto';
    }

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
          ? 'RING OUT!'
          : sim.lastEndReason === 'ko'
            ? 'KNOCKOUT!'
            : 'TIME OVER!';

      if (sim.lastWinner === 'blue') {
        this.resultSubEl.textContent = 'УТИЛИЗАТОР ПОБЕДИЛ';
        this.centerHudEl.dataset.winner = 'blue';
      } else if (sim.lastWinner === 'red') {
        this.resultSubEl.textContent = 'СВАРЩИК ПОБЕДИЛ';
        this.centerHudEl.dataset.winner = 'red';
      } else {
        this.resultSubEl.textContent = 'НИЧЬЯ';
        this.centerHudEl.dataset.winner = 'draw';
      }
    } else {
      this.centerHudEl.classList.remove('round-over');
      delete this.centerHudEl.dataset.winner;
    }

    // Debug panel active state sync (dev-only)
    if (
      this.debugPanel &&
      this.btnPause &&
      this.btnSlowMo &&
      this.btnSpectator &&
      this.chkFog &&
      this.chkRegen &&
      this.chkMute
    ) {
      this.btnPause.classList.toggle('is-active', debug.paused);
      this.btnPause.textContent = debug.paused ? 'Продолжить (P)' : 'Пауза (P)';
      this.btnSlowMo.classList.toggle('is-active', debug.slowMo);
      this.btnSpectator.classList.toggle('is-active', debug.spectatorMode);
      this.chkFog.checked = debug.fogOfWar;
      this.chkRegen.checked = debug.energyRegen;
      this.chkMute.checked = debug.muted;
    }
  }
}
