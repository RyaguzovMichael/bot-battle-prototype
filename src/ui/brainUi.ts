import { ECONOMY_CONFIG } from '../config';
import type { ViewportInsets } from '../render/camera';
import { getUiTheme } from './uiTheme';
import { getChipById } from '../sim/brain/chips';
import {
  buyBrainCell,
  buyLeafSocket,
  computeBrainLoadoutCost,
  getChipBuyPrice,
  getChipSellPrice,
  getChipUpgradeInfo,
  getNewBrainCellPrice,
  getSlotUpgradeCostToGrade,
  getSlotUpgradeInfo,
  getUnlockSocketPrice,
  upgradeBrainSlot,
  upgradeBrainSlotToGrade,
  upgradeChip,
} from '../sim/brain/economy';
import {
  ENEMY_STRENGTH_BANDS,
  ENEMY_TIER_COUNT,
  ENEMY_TIER_SUMMARIES,
  LADDER_WINDOW_SIZE,
  TIER_FOR_GRADE_1,
  getEnemyTierSummary,
  getHighestReachedTier,
  getMaxAllowedGradeForTier,
  getRequiredTierForGrade,
  stepIndexToTierAndBand,
} from '../sim/brain/enemies';
import type { BrainRoundStatsSnapshot } from '../sim/brain/roundStats';
import {
  buyChip,
  canEquipChipAfterSlotUpgrade,
  canEquipChipInSlot,
  canMoveChipAfterSlotUpgrade,
  canMoveChipBetweenSlots,
  equipChipInSlot,
  getFreeChipCount,
  moveOrSwapBrainChip,
  reorderBrainCell,
  sellChip,
  toggleCellConditionOperator,
} from '../sim/brain/loadout';
import {
  ACHIEVEMENT_SPECS,
  dismissOnboardingBanner,
  getAchievementSpecById,
  getAchievementSpecForChip,
  isAchievementVisible,
  markInventoryChipSeen,
  markShopChipSeen,
  type AchievementProgressDelta,
  type BrainOrEconomyMutationKind,
  type UnlockedAchievementResult,
} from '../sim/brain/onboarding';
import { getLeafSlotConfig, getSocketGrade } from '../sim/brain/slots';
import {
  ChipId,
  type BrainCellConfig,
  type BrainCellTriggerInfo,
  type CellRuntimeSnapshot,
  type ChipSlotConfig,
  type LeafSlotKind,
  type OnboardingBannerId,
  type PlayerState,
  type SlotAddress,
} from '../sim/brain/types';
import { clamp } from '../types';
import {
  CHIP_KIND_ORDER,
  buildChipIconMarkup,
  getAllCatalogChipIds,
  getChipKindTranslationKey,
  getChipUiMeta,
  getChipUpgradeStatDiffs,
  getShopCategoryTranslationKey,
  sortChipIds,
} from './chipCatalog';
import { onLocaleChange, t, type TranslationKey } from './i18n';

export type LeftDrawerTab = 'brain' | 'achievements' | 'ladder';
export type RightDrawerTab = 'inventory' | 'shop';

type ChipSource =
  | { origin: 'brain'; chipId: string; slot: SlotAddress }
  | { origin: 'inventory'; chipId: string }
  | { origin: 'shop'; chipId: string }
  | { origin: 'achievement'; chipId: string };

interface DragSource {
  origin: 'inventory' | 'shop' | 'brain';
  chipId: string;
  slot?: SlotAddress;
}

interface PendingDrag {
  pointerId: number;
  startX: number;
  startY: number;
  source: DragSource;
  tileEl: HTMLElement;
  active: boolean;
}

interface CellCardHandle {
  cellId: string;
  entryEl: HTMLElement;
  cardEl: HTMLElement;
  cdEl: HTMLElement;
  surgeHeadEl: HTMLElement;
  statsEl: HTMLElement | null;
  conditionTiles: (HTMLElement | null)[];
  conditionReadyCache: boolean[];
  lastAnyCondReady: boolean;
  lastCdWidth: string;
  lastOnCd: boolean;
  surgeStartMs: number | null;
  surgeDurationMs: number;
  hadSurgeForCurrentCd: boolean;
  flashTimer: number | null;
  chipFlashTimers: Map<HTMLElement, number>;
}

interface AchCardHandle {
  cardEl: HTMLElement;
  fillEl: HTMLElement;
  textEl: HTMLElement;
  deltaEl: HTMLElement;
  surgeTimer: number | null;
}

interface PendingCellReorder {
  pointerId: number;
  fromIndex: number;
  targetIndex: number;
  entryEl: HTMLElement;
}

export interface BrainUiCallbacks {
  onStateChanged: (mutationKind?: BrainOrEconomyMutationKind) => void;
  onSaveDirty: () => void;
  onLayoutInsetsChanged: (insets: ViewportInsets) => void;
  onPurchaseSfx?: () => void;
  onUpgradeSfx?: () => void;
  onSellSfx?: () => void;
  onAchievementSfx?: () => void;
  onInspectEnemyBrain?: () => void;
}

const DRAG_THRESHOLD_PX = 6;
const CHIP_ACTIVATION_FLASH_MS = 300;
const FLYOUT_DURATION_MS = 3600;
const LOCK_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const CHEVRON_UP_SVG =
  '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 10 8 6 12 10"/></svg>';
const CHEVRON_DOWN_SVG =
  '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 6 8 10 12 6"/></svg>';
const GRIP_DOTS_SVG =
  '<svg viewBox="0 0 16 16" width="12" height="14" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="4" r="1.2"/><circle cx="10.5" cy="4" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12" r="1.2"/><circle cx="10.5" cy="12" r="1.2"/></svg>';
const READY_CHEVRONS_UNIT_SVG =
  '<svg class="chip-ready-chevrons-svg" viewBox="0 0 54 54" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5,13 13,27 5,41"/><polyline points="23,13 31,27 23,41"/><polyline points="41,13 49,27 41,41"/></svg>';
const CELL_SURGE_CHEVRONS_SVG =
  '<svg class="brain-cell-surge-svg" viewBox="0 0 44 64" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5,10 15,32 5,54" opacity="0.45"/><polyline points="17,10 27,32 17,54" opacity="0.78"/><polyline points="29,10 39,32 29,54" opacity="1"/></svg>';

function encodeSlotAddress(addr: SlotAddress): string {
  const socketIdx = addr.socketIndex ?? 0;
  if (addr.kind === 'movement') {
    return `movement:-1:${socketIdx}`;
  }
  return `${addr.kind}:${addr.cellIndex}:${socketIdx}`;
}

function decodeSlotAddress(raw: string): SlotAddress | null {
  const parts = raw.split(':');
  if (parts.length !== 3) return null;
  const kind = parts[0] as LeafSlotKind;
  const cellIndex = Number.parseInt(parts[1], 10);
  const socketIndex = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(socketIndex) || socketIndex < 0) return null;
  if (kind === 'movement') {
    return { kind: 'movement', socketIndex };
  }
  if (
    (kind === 'condition' || kind === 'action' || kind === 'modifier') &&
    Number.isFinite(cellIndex) &&
    cellIndex >= 0
  ) {
    return { kind, cellIndex, socketIndex };
  }
  return null;
}

function getGradeColorVar(grade: number): string {
  if (grade === 1) return 'var(--grade-1)';
  if (grade === 2) return 'var(--grade-2)';
  if (grade >= 3) return 'var(--grade-3)';
  return 'var(--grade-0)';
}

function clampPopupPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  margin = 10,
): { left: number; top: number } {
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);
  return {
    left: clamp(x, margin, maxLeft),
    top: clamp(y, margin, maxTop),
  };
}

function bannerKeyFor(bannerId: OnboardingBannerId): TranslationKey {
  return `onboarding.banner.${bannerId}` as TranslationKey;
}

function achTitleKey(achId: string): TranslationKey {
  return `ach.${achId}.title` as TranslationKey;
}

function achDescKey(achId: string): TranslationKey {
  return `ach.${achId}.desc` as TranslationKey;
}

export class BrainUi {
  private readonly player: PlayerState;
  private readonly callbacks: BrainUiCallbacks;

  private readonly navBrainBtn: HTMLButtonElement;
  private readonly brainNavRail: HTMLElement;
  private readonly rightNavRail: HTMLElement;
  private readonly bottomDockEl: HTMLElement | null;
  private readonly debugPanelEl: HTMLElement | null;
  private lastLeftInset = -1;
  private lastRightInset = -1;
  private readonly navBrainBadge: HTMLElement;
  private readonly navInventoryBtn: HTMLButtonElement;
  private readonly navInventoryBadge: HTMLElement;
  private readonly navShopBtn: HTMLButtonElement;
  private readonly navShopBadge: HTMLElement;
  private readonly navAchBtn: HTMLButtonElement;
  private readonly navAchBadge: HTMLElement;
  private readonly navLadderBtn: HTMLButtonElement;
  private readonly navLadderBadge: HTMLElement;
  private readonly achFlyoutEl: HTMLElement;

  private readonly hudCreditsPill: HTMLElement;
  private readonly hudCreditsValue: HTMLElement;
  private readonly hudCreditsDelta: HTMLElement;

  private readonly brainDrawer: HTMLElement;
  private readonly tabBrainBtn: HTMLButtonElement;
  private readonly tabAchBtn: HTMLButtonElement;
  private readonly tabLadderBtn: HTMLButtonElement;
  private readonly brainPanel: HTMLElement;
  private readonly brainOnboardingBanner: HTMLElement;
  private readonly brainMovementRow: HTMLElement;
  private readonly brainMovementUpgradeWrap: HTMLElement;
  private readonly brainMovementWrap: HTMLElement;
  private readonly brainColHeaders: HTMLElement;
  private readonly brainCellsList: HTMLElement;
  private readonly achPanel: HTMLElement;
  private readonly achList: HTMLElement;
  private readonly ladderPanel: HTMLElement;
  private readonly ladderContent: HTMLElement;

  private readonly rightDrawer: HTMLElement;
  private readonly tabInventoryBtn: HTMLButtonElement;
  private readonly tabShopBtn: HTMLButtonElement;
  private readonly inventoryPanel: HTMLElement;
  private readonly inventoryArrowHint: HTMLElement;
  private readonly inventoryUnequipHint: HTMLElement;
  private readonly inventoryGrid: HTMLElement;
  private readonly shopPanel: HTMLElement;
  private readonly shopUnequipHint: HTMLElement;
  private readonly shopCatalog: HTMLElement;

  private readonly onboardingArrowSvg: SVGSVGElement;

  private readonly tooltipEl: HTMLElement;
  private readonly contextMenuEl: HTMLElement;
  private readonly dragGhostEl: HTMLElement;
  private readonly infoBackdropEl: HTMLElement;
  private readonly infoModalEl: HTMLElement;

  private brainOpen = false;
  private leftTab: LeftDrawerTab = 'brain';
  private rightOpen = false;
  private rightTab: RightDrawerTab = 'inventory';
  private hasUnseenAchievements = false;

  private cellCards: CellCardHandle[] = [];
  private lastRoundStats: BrainRoundStatsSnapshot = {
    hasCompletedRound: false,
    byCellId: {},
  };
  private slotElements = new Map<string, HTMLElement>();
  private achCards = new Map<string, AchCardHandle>();

  private drag: PendingDrag | null = null;
  private cellReorder: PendingCellReorder | null = null;
  private currentDragOverEl: HTMLElement | null = null;
  private openInfoState:
    | { kind: 'chip'; chipId: string; source?: ChipSource }
    | { kind: 'slot'; target: SlotAddress }
    | { kind: 'buy_equip'; chipId: string; target: SlotAddress }
    | {
        kind: 'upgrade_equip';
        chipId: string;
        target: SlotAddress;
        needsBuy: boolean;
        fromSlot?: SlotAddress;
      }
    | null = null;
  private creditsPulseTimer: number | null = null;

  private flyoutQueue: UnlockedAchievementResult[] = [];
  private flyoutTimer: number | null = null;
  private activeFlyout: UnlockedAchievementResult | null = null;

  constructor(player: PlayerState, callbacks: BrainUiCallbacks) {
    this.player = player;
    this.callbacks = callbacks;

    this.brainNavRail = this.q('#brain-nav-rail');
    this.rightNavRail = this.q('#right-nav-rail');
    this.bottomDockEl = document.querySelector<HTMLElement>('.bottom-dock');
    this.debugPanelEl = document.getElementById('debug-panel');
    this.navBrainBtn = this.q('#nav-btn-brain') as HTMLButtonElement;
    this.navBrainBadge = this.q('#nav-brain-badge');
    this.navInventoryBtn = this.q('#nav-btn-inventory') as HTMLButtonElement;
    this.navInventoryBadge = this.q('#nav-inventory-badge');
    this.navShopBtn = this.q('#nav-btn-shop') as HTMLButtonElement;
    this.navShopBadge = this.q('#nav-shop-badge');
    this.navAchBtn = this.q('#nav-btn-achievements') as HTMLButtonElement;
    this.navAchBadge = this.q('#nav-achievements-badge');
    this.navLadderBtn = this.q('#nav-btn-ladder') as HTMLButtonElement;
    this.navLadderBadge = this.q('#nav-ladder-badge');
    this.achFlyoutEl = this.q('#achievement-flyout');

    this.hudCreditsPill = this.q('#hud-credits');
    this.hudCreditsValue = this.q('#hud-credits-value');
    this.hudCreditsDelta = this.q('#hud-credits-delta');

    this.brainDrawer = this.q('#brain-drawer');
    this.tabBrainBtn = this.q('#tab-btn-brain') as HTMLButtonElement;
    this.tabAchBtn = this.q('#tab-btn-achievements') as HTMLButtonElement;
    this.tabLadderBtn = this.q('#tab-btn-ladder') as HTMLButtonElement;
    this.brainPanel = this.q('#brain-panel');
    this.brainOnboardingBanner = this.q('#brain-onboarding-banner');
    this.brainMovementRow = this.q('#brain-movement-row');
    this.brainMovementUpgradeWrap = this.q('#brain-movement-upgrade');
    this.brainMovementWrap = this.q('#brain-movement-slot');
    this.brainColHeaders = this.q('#brain-col-headers');
    this.brainCellsList = this.q('#brain-cells-list');
    this.achPanel = this.q('#achievements-panel');
    this.achList = this.q('#achievements-list');
    this.ladderPanel = this.q('#ladder-panel');
    this.ladderContent = this.q('#ladder-content');

    this.rightDrawer = this.q('#right-drawer');
    this.tabInventoryBtn = this.q('#tab-btn-inventory') as HTMLButtonElement;
    this.tabShopBtn = this.q('#tab-btn-shop') as HTMLButtonElement;
    this.inventoryPanel = this.q('#inventory-panel');
    this.inventoryArrowHint = this.q('#inventory-arrow-hint');
    this.inventoryUnequipHint = this.q('#inventory-unequip-hint');
    this.inventoryGrid = this.q('#inventory-grid');
    this.shopPanel = this.q('#shop-panel');
    this.shopUnequipHint = this.q('#shop-unequip-hint');
    this.shopCatalog = this.q('#shop-catalog');

    this.onboardingArrowSvg = document.querySelector<SVGSVGElement>('#onboarding-arrow-svg')!;
    if (!this.onboardingArrowSvg) {
      throw new Error('Missing BrainUi element: #onboarding-arrow-svg');
    }

    this.tooltipEl = this.q('#chip-tooltip');
    this.contextMenuEl = this.q('#chip-context-menu');
    this.dragGhostEl = this.q('#chip-drag-ghost');
    this.infoBackdropEl = this.q('#chip-info-backdrop');
    this.infoModalEl = this.q('#chip-info-modal');

    this.bindStaticEvents();
    onLocaleChange(() => {
      this.renderAll();
      this.refreshOpenModal();
      this.renderFlyout();
    });

    this.renderAll();
    this.syncVisibilityAndInsets();
  }

  private q(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing BrainUi element: ${selector}`);
    return el;
  }

  private bindStaticEvents(): void {
    this.navBrainBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleLeftTab('brain');
    });

    this.navAchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleLeftTab('achievements');
    });

    this.navLadderBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleLeftTab('ladder');
    });

    this.tabBrainBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openLeftTab('brain');
    });

    this.tabAchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openLeftTab('achievements');
    });

    this.tabLadderBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openLeftTab('ladder');
    });

    this.navInventoryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleRightTab('inventory');
    });

    this.navShopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleRightTab('shop');
    });

    this.tabInventoryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openRightTab('inventory');
    });

    this.tabShopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openRightTab('shop');
    });

    this.achFlyoutEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.player.onboarding.achievementsUnlocked) {
        this.openLeftTab('achievements');
      }
      this.hideFlyoutNow();
    });

    this.infoBackdropEl.addEventListener('click', (e) => {
      if (e.target === this.infoBackdropEl) {
        this.closeChipInfo();
      }
    });

    window.addEventListener('pointermove', this.handleWindowPointerMove);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('pointercancel', this.handleWindowPointerCancel);

    document.addEventListener('pointerdown', (e) => {
      const target = e.target as Node | null;
      if (!this.contextMenuEl.hidden && target && !this.contextMenuEl.contains(target)) {
        this.hideContextMenu();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!this.infoBackdropEl.hidden) {
          this.closeChipInfo();
        } else if (!this.contextMenuEl.hidden) {
          this.hideContextMenu();
        }
      }
    });
  }

  handleResize(): void {
    this.syncVisibilityAndInsets();
    this.updateOnboardingArrow();
  }

  setLastRoundCellStats(snapshot: BrainRoundStatsSnapshot): void {
    this.lastRoundStats = snapshot;
    for (const handle of this.cellCards) {
      if (handle.statsEl) {
        this.renderCellStatsEl(handle.statsEl, handle.cellId);
      }
    }
  }

  private isCellStatsUnlocked(): boolean {
    return getHighestReachedTier(this.player.enemyLadder) >= TIER_FOR_GRADE_1;
  }

  private renderCellStatsEl(statsEl: HTMLElement, cellId: string): void {
    const prefix = t('brain.stats.prefix');
    if (!this.lastRoundStats.hasCompletedRound) {
      statsEl.innerHTML = `<span class="brain-cell-stats-prefix">${prefix}</span><span class="brain-cell-stats-values">${t('brain.stats.pending')}</span>`;
      return;
    }
    const stat = this.lastRoundStats.byCellId[cellId];
    const triggers = stat?.triggers ?? 0;
    const successes = stat?.successes ?? 0;
    if (triggers === 0) {
      statsEl.innerHTML = `<span class="brain-cell-stats-prefix">${prefix}</span><span class="brain-cell-stats-values">0 ${t('brain.stats.triggers')}</span>`;
      return;
    }
    const pct = Math.round((successes / triggers) * 100);
    const rateCls = pct >= 60 ? 'is-good' : pct >= 30 ? 'is-mid' : 'is-low';
    statsEl.innerHTML = `
      <span class="brain-cell-stats-prefix">${prefix}</span>
      <span class="brain-cell-stats-values">
        <span>${triggers} ${t('brain.stats.triggers')} · ${successes} ${t('brain.stats.successes')}</span>
        <span class="brain-cell-stats-rate ${rateCls}">${pct}%</span>
      </span>
    `;
  }

  notifyStateUpdated(): void {
    this.renderAll();
    this.syncVisibilityAndInsets();
    this.refreshOpenModal();
  }

  handleAchievementsUnlocked(unlocked: readonly UnlockedAchievementResult[]): void {
    if (unlocked.length === 0) return;

    if (!(this.brainOpen && this.leftTab === 'achievements')) {
      this.hasUnseenAchievements = true;
    }
    this.callbacks.onAchievementSfx?.();
    this.flyoutQueue.push(...unlocked);
    this.pumpFlyoutQueue();

    this.renderAll();
    this.syncVisibilityAndInsets();
    this.refreshOpenModal();
  }

  private pumpFlyoutQueue(): void {
    if (this.activeFlyout || this.flyoutQueue.length === 0) return;
    this.activeFlyout = this.flyoutQueue.shift() ?? null;
    this.renderFlyout();
    this.flyoutTimer = window.setTimeout(() => {
      this.hideFlyoutNow();
      this.pumpFlyoutQueue();
    }, FLYOUT_DURATION_MS);
  }

  private hideFlyoutNow(): void {
    if (this.flyoutTimer !== null) {
      window.clearTimeout(this.flyoutTimer);
      this.flyoutTimer = null;
    }
    this.activeFlyout = null;
    this.achFlyoutEl.hidden = true;
    this.achFlyoutEl.classList.remove('is-visible');
  }

  private renderFlyout(): void {
    if (!this.activeFlyout) {
      this.achFlyoutEl.hidden = true;
      return;
    }
    const spec = getAchievementSpecById(this.activeFlyout.achievementId);
    if (!spec) {
      this.achFlyoutEl.hidden = true;
      return;
    }

    if (!this.activeFlyout.rewardChipId) {
      const tierGrade = spec.target >= 15 ? 3 : spec.target >= 10 ? 2 : 1;
      const tierRewardKey: TranslationKey =
        tierGrade === 3
          ? 'achievements.rewardTier3'
          : tierGrade === 2
            ? 'achievements.rewardTier2'
            : 'achievements.rewardTier1';
      this.achFlyoutEl.innerHTML = `
        <div class="ach-flyout-icon" data-grade="${tierGrade}">
          <span style="font-family:var(--mono);font-weight:800;font-size:13px;">G${tierGrade}</span>
        </div>
        <div class="ach-flyout-body">
          <div class="ach-flyout-kicker">${t('achievements.toastTitle')}</div>
          <div class="ach-flyout-title">${t(achTitleKey(spec.id))}</div>
          <div class="ach-flyout-reward">${t(tierRewardKey)}</div>
        </div>
      `;
      this.achFlyoutEl.hidden = false;
      this.achFlyoutEl.classList.add('is-visible');
      return;
    }

    const meta = getChipUiMeta(this.activeFlyout.rewardChipId);
    const def = getChipById(this.activeFlyout.rewardChipId);
    if (!meta || !def) {
      this.achFlyoutEl.hidden = true;
      return;
    }

    const rewardNote = this.activeFlyout.grantedFreeCopy
      ? t('achievements.rewardInventory')
      : t('achievements.rewardShop');

    this.achFlyoutEl.innerHTML = `
      <div class="ach-flyout-icon" data-grade="${def.grade}" data-chip-id="${this.activeFlyout.rewardChipId}">
        ${buildChipIconMarkup(this.activeFlyout.rewardChipId)}
      </div>
      <div class="ach-flyout-text">
        <div class="ach-flyout-kicker">${t('achievements.toastTitle')}</div>
        <div class="ach-flyout-title">${t(achTitleKey(spec.id))}</div>
        <div class="ach-flyout-sub">${t(meta.nameKey)} · G${def.grade} · ${rewardNote}</div>
      </div>
    `;
    this.achFlyoutEl.hidden = false;
    this.achFlyoutEl.classList.remove('is-visible');
    void this.achFlyoutEl.offsetWidth;
    this.achFlyoutEl.classList.add('is-visible');
  }

  notifyCreditsEarned(amount: number): void {
    this.syncCreditsDisplay();
    if (amount > 0) {
      if (this.creditsPulseTimer !== null) {
        window.clearTimeout(this.creditsPulseTimer);
        this.creditsPulseTimer = null;
      }
      this.hudCreditsDelta.textContent = `+${amount}`;
      this.hudCreditsPill.classList.remove('is-gaining');
      void this.hudCreditsPill.offsetWidth;
      this.hudCreditsPill.classList.add('is-gaining');
      this.creditsPulseTimer = window.setTimeout(() => {
        this.hudCreditsPill.classList.remove('is-gaining');
        this.hudCreditsDelta.textContent = '';
        this.creditsPulseTimer = null;
      }, 900);
    }
    this.renderAll();
    this.syncVisibilityAndInsets();
    this.refreshOpenModal();
  }

  private syncCreditsDisplay(): void {
    this.hudCreditsValue.textContent = String(Math.max(0, Math.floor(this.player.credits)));
  }

  getCreditsPillCenter(): { x: number; y: number } | null {
    if (this.hudCreditsPill.hidden) return null;
    const rect = this.hudCreditsPill.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  }

  refreshOpenModal(): void {
    if (!this.openInfoState) return;
    if (this.openInfoState.kind === 'chip') {
      this.openChipInfo(this.openInfoState.chipId, this.openInfoState.source);
    } else if (this.openInfoState.kind === 'slot') {
      this.openSlotUpgradeModal(this.openInfoState.target);
    } else if (this.openInfoState.kind === 'upgrade_equip') {
      this.openUpgradeAndEquipModal(
        this.openInfoState.chipId,
        this.openInfoState.target,
        this.openInfoState.needsBuy,
        this.openInfoState.fromSlot,
      );
    } else {
      this.openBuyAndEquipModal(this.openInfoState.chipId, this.openInfoState.target);
    }
  }

  resetUiState(): void {
    this.brainOpen = false;
    this.leftTab = 'brain';
    this.rightOpen = false;
    this.rightTab = 'inventory';
    this.hasUnseenAchievements = false;
    this.flyoutQueue = [];
    this.hideFlyoutNow();
    this.hideTooltip();
    this.hideContextMenu();
    this.closeChipInfo();
    this.onboardingArrowSvg.setAttribute('hidden', '');
    this.renderAll();
    this.syncVisibilityAndInsets();
  }

  setBrainOpen(open: boolean): void {
    if (this.brainOpen === open) return;
    this.brainOpen = open;
    if (open && this.leftTab === 'brain' && this.player.onboarding.brainAttentionPending) {
      this.player.onboarding.brainAttentionPending = false;
      this.callbacks.onSaveDirty();
    }
    this.hideContextMenu();
    this.hideTooltip();
    this.syncVisibilityAndInsets();
  }

  private toggleLeftTab(tab: LeftDrawerTab): void {
    if (this.brainOpen && this.leftTab === tab) {
      this.setBrainOpen(false);
    } else {
      this.openLeftTab(tab);
    }
  }

  openLeftTab(tab: LeftDrawerTab): void {
    const ob = this.player.onboarding;
    if (tab === 'achievements' && !ob.achievementsUnlocked) return;
    if (tab === 'ladder' && !ob.ladderPanelUnlocked) return;

    this.leftTab = tab;
    this.brainOpen = true;

    let dirty = false;
    if (tab === 'brain' && ob.brainAttentionPending) {
      ob.brainAttentionPending = false;
      dirty = true;
    } else if (tab === 'achievements') {
      this.hasUnseenAchievements = false;
    } else if (tab === 'ladder' && ob.ladderAttentionPending) {
      ob.ladderAttentionPending = false;
      dirty = true;
    }
    if (dirty) {
      this.callbacks.onSaveDirty();
    }

    this.hideContextMenu();
    this.hideTooltip();
    this.syncVisibilityAndInsets();
  }

  private toggleRightTab(tab: RightDrawerTab): void {
    if (this.rightOpen && this.rightTab === tab) {
      this.setRightDrawer(false);
    } else {
      this.openRightTab(tab);
    }
  }

  openRightTab(tab: RightDrawerTab): void {
    const ob = this.player.onboarding;
    if (tab === 'shop' && !ob.shopUnlocked) return;

    this.rightTab = tab;
    this.rightOpen = true;

    let dirty = false;
    if (tab === 'inventory' && ob.inventoryAttentionPending) {
      ob.inventoryAttentionPending = false;
      dirty = true;
    } else if (tab === 'shop' && ob.shopAttentionPending) {
      ob.shopAttentionPending = false;
      dirty = true;
    }
    if (dirty) {
      this.callbacks.onSaveDirty();
    }

    this.hideContextMenu();
    this.hideTooltip();
    this.syncVisibilityAndInsets();
  }

  setRightDrawer(open: boolean): void {
    if (this.rightOpen === open) return;
    this.rightOpen = open;
    this.hideContextMenu();
    this.hideTooltip();
    this.syncVisibilityAndInsets();
  }

  private syncVisibilityAndInsets(): void {
    const ob = this.player.onboarding;

    if (!ob.brainUnlocked) {
      this.brainOpen = false;
      this.rightOpen = false;
    }
    if (this.leftTab === 'achievements' && !ob.achievementsUnlocked) {
      this.leftTab = 'brain';
    }
    if (this.leftTab === 'ladder' && !ob.ladderPanelUnlocked) {
      this.leftTab = 'brain';
    }
    if (this.rightTab === 'shop' && !ob.shopUnlocked) {
      this.rightTab = 'inventory';
    }

    this.hudCreditsPill.hidden = !ob.creditsUnlocked;
    this.navBrainBtn.hidden = !ob.brainUnlocked;
    this.navAchBtn.hidden = !ob.achievementsUnlocked;
    this.navLadderBtn.hidden = !ob.ladderPanelUnlocked;
    this.navInventoryBtn.hidden = !ob.brainUnlocked;
    this.navShopBtn.hidden = !ob.shopUnlocked;

    this.tabAchBtn.hidden = !ob.achievementsUnlocked;
    this.tabLadderBtn.hidden = !ob.ladderPanelUnlocked;
    this.tabShopBtn.hidden = !ob.shopUnlocked;

    this.brainDrawer.hidden = !this.brainOpen;
    this.rightDrawer.hidden = !this.rightOpen;

    this.brainPanel.hidden = this.leftTab !== 'brain';
    this.achPanel.hidden = this.leftTab !== 'achievements';
    this.ladderPanel.hidden = this.leftTab !== 'ladder';
    this.inventoryPanel.hidden = this.rightTab !== 'inventory';
    this.shopPanel.hidden = this.rightTab !== 'shop';

    const brainActive = this.brainOpen && this.leftTab === 'brain';
    this.navBrainBtn.classList.toggle('is-active', brainActive);
    this.navBrainBtn.setAttribute('aria-pressed', brainActive ? 'true' : 'false');
    this.tabBrainBtn.classList.toggle('is-active', this.leftTab === 'brain');
    this.tabBrainBtn.setAttribute('aria-selected', this.leftTab === 'brain' ? 'true' : 'false');

    const achActive = this.brainOpen && this.leftTab === 'achievements';
    this.navAchBtn.classList.toggle('is-active', achActive);
    this.navAchBtn.setAttribute('aria-pressed', achActive ? 'true' : 'false');
    this.tabAchBtn.classList.toggle('is-active', this.leftTab === 'achievements');
    this.tabAchBtn.setAttribute('aria-selected', this.leftTab === 'achievements' ? 'true' : 'false');

    const ladderActive = this.brainOpen && this.leftTab === 'ladder';
    this.navLadderBtn.classList.toggle('is-active', ladderActive);
    this.navLadderBtn.setAttribute('aria-pressed', ladderActive ? 'true' : 'false');
    this.tabLadderBtn.classList.toggle('is-active', this.leftTab === 'ladder');
    this.tabLadderBtn.setAttribute('aria-selected', this.leftTab === 'ladder' ? 'true' : 'false');

    const invActive = this.rightOpen && this.rightTab === 'inventory';
    this.navInventoryBtn.classList.toggle('is-active', invActive);
    this.navInventoryBtn.setAttribute('aria-pressed', invActive ? 'true' : 'false');
    this.tabInventoryBtn.classList.toggle('is-active', this.rightTab === 'inventory');
    this.tabInventoryBtn.setAttribute('aria-selected', this.rightTab === 'inventory' ? 'true' : 'false');

    const shopActive = this.rightOpen && this.rightTab === 'shop';
    this.navShopBtn.classList.toggle('is-active', shopActive);
    this.navShopBtn.setAttribute('aria-pressed', shopActive ? 'true' : 'false');
    this.tabShopBtn.classList.toggle('is-active', this.rightTab === 'shop');
    this.tabShopBtn.setAttribute('aria-selected', this.rightTab === 'shop' ? 'true' : 'false');

    // Badge dots
    const hasNewInv = ob.newInventoryChipIds.length > 0;
    const hasNewShop = ob.newShopChipIds.length > 0;
    const hasPendingBanner = ob.pendingBanners.length > 0 && !brainActive;
    this.navBrainBadge.hidden = !hasPendingBanner;
    this.navInventoryBadge.hidden = !hasNewInv;
    this.navShopBadge.hidden = !hasNewShop;
    this.navAchBadge.hidden = !this.hasUnseenAchievements;
    this.navLadderBadge.hidden = !ob.ladderAttentionPending;

    // Onboarding attention glow/float animations
    this.navLadderBtn.classList.toggle(
      'is-onboarding-attention',
      ob.ladderPanelUnlocked && ob.ladderAttentionPending && !ladderActive,
    );
    this.navBrainBtn.classList.toggle(
      'is-onboarding-attention',
      ob.brainUnlocked && (ob.brainAttentionPending || hasPendingBanner),
    );
    this.navInventoryBtn.classList.toggle(
      'is-onboarding-attention',
      ob.brainUnlocked && (ob.inventoryAttentionPending || (hasNewInv && !invActive)),
    );
    this.navShopBtn.classList.toggle(
      'is-onboarding-attention',
      ob.shopUnlocked && ob.shopAttentionPending,
    );

    // Arrow hint inside Inventory during Stage 3
    const showArrowHint = ob.brainUnlocked && !ob.firstChipEquipped;
    this.inventoryArrowHint.hidden = !showArrowHint;

    // Toggle rail slide classes directly on the rail elements (avoids full-document style recalc)
    this.brainNavRail.classList.toggle('is-drawer-open', this.brainOpen);
    this.rightNavRail.classList.toggle('is-drawer-open', this.rightOpen);

    // Measure live panel rects and notify camera so panels never cover the arena
    const isAnalog = getUiTheme() === 'analog';
    const insets: ViewportInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    let leftInset = 0;
    let rightInset = 0;
    if (this.brainOpen) {
      if (isAnalog) {
        const drawerW = Math.min(604, Math.max(0, window.innerWidth - 52));
        leftInset = Math.ceil(drawerW + 44);
      } else {
        const rect = this.brainDrawer.getBoundingClientRect();
        leftInset = Math.max(0, Math.ceil(rect.right + 10));
      }
    }
    if (this.rightOpen) {
      if (isAnalog) {
        const drawerW = Math.min(414, Math.max(0, window.innerWidth - 52));
        rightInset = Math.ceil(drawerW + 44);
      } else {
        const rect = this.rightDrawer.getBoundingClientRect();
        rightInset = Math.max(0, Math.ceil(window.innerWidth - rect.left + 10));
      }
    }
    if (this.brainOpen || this.rightOpen) {
      insets.left = Math.max(leftInset, 96);
      insets.right = Math.max(rightInset, 96);
    }
    if (this.debugPanelEl) {
      this.debugPanelEl.classList.toggle('has-right-drawer', this.rightOpen);
    }
    this.bottomDockEl?.classList.toggle('has-drawer-open', this.brainOpen || this.rightOpen);
    if (leftInset !== this.lastLeftInset) {
      this.lastLeftInset = leftInset;
      this.bottomDockEl?.style.setProperty('--left-drawer-inset', `${leftInset}px`);
    }
    if (rightInset !== this.lastRightInset) {
      this.lastRightInset = rightInset;
      this.bottomDockEl?.style.setProperty('--right-drawer-inset', `${rightInset}px`);
      this.debugPanelEl?.style.setProperty('--right-drawer-inset', `${rightInset}px`);
    }

    this.callbacks.onLayoutInsetsChanged(insets);
  }

  private commitStateChange(mutationKind?: BrainOrEconomyMutationKind): void {
    this.callbacks.onStateChanged(mutationKind);
    this.renderAll();
    this.syncVisibilityAndInsets();
    this.updateTargetHighlights();
  }

  renderAll(): void {
    this.syncCreditsDisplay();
    this.renderBrain();
    this.renderInventory();
    this.renderShop();
    this.renderAchievements();
    this.renderLadderPanel();
    this.updateTargetHighlights();
  }

  private renderLadderPanel(): void {
    const ladder = this.player.enemyLadder;
    const { tier: curTier, strength: curStrength } = stepIndexToTierAndBand(ladder.stepIndex);
    const { tier: peakTier } = stepIndexToTierAndBand(ladder.highestStepIndex);
    const playerBrainCost = computeBrainLoadoutCost(this.player.brain);
    const curTierSummary = getEnemyTierSummary(curTier);
    const diff = playerBrainCost - curTierSummary.targetCost;
    const diffText = diff >= 0 ? `+${diff}` : `${diff}`;
    const diffClass = diff >= 0 ? 'is-ahead' : 'is-behind';

    const strengthLabel = (s: 'weak' | 'medium' | 'strong'): string =>
      t(
        s === 'weak'
          ? 'enemy.strength.weak'
          : s === 'medium'
            ? 'enemy.strength.medium'
            : 'enemy.strength.strong',
      );

    const streakDots = Array.from({ length: LADDER_WINDOW_SIZE }, (_, i) => {
      const r = ladder.recentResults[i];
      const cls = r === 'W' ? 'is-win' : r === 'L' ? 'is-loss' : 'is-pending';
      return `<span class="enemy-ladder-dot ${cls}">${r ?? '·'}</span>`;
    }).join('');

    const inspectBtnHtml = this.player.onboarding.enemyInspectUnlocked
      ? `<button type="button" class="ladder-inspect-btn" id="ladder-btn-inspect-enemy">${t('ladder.inspectEnemyBtn')}</button>`
      : '';

    const tiersRowsHtml = ENEMY_TIER_SUMMARIES.map((ts) => {
      const baseStep = (ts.tier - 1) * ENEMY_STRENGTH_BANDS.length;
      const isCurrentTier = ts.tier === curTier;
      const isCleared = ladder.stepIndex >= baseStep + ENEMY_STRENGTH_BANDS.length;

      const pips = ENEMY_STRENGTH_BANDS.map((band, bIdx) => {
        const step = baseStep + bIdx;
        const shortKey =
          band === 'weak'
            ? 'ladder.strengthShort.weak'
            : band === 'medium'
              ? 'ladder.strengthShort.medium'
              : 'ladder.strengthShort.strong';
        const pipCls =
          step < ladder.stepIndex
            ? 'is-done'
            : step === ladder.stepIndex
              ? 'is-active'
              : step <= ladder.highestStepIndex
                ? 'is-reached'
                : 'is-locked';
        return `<span class="ladder-step-pip ${pipCls}">${t(shortKey)}</span>`;
      }).join('');

      return `
        <div class="ladder-tier-row ${isCurrentTier ? 'is-current' : ''} ${isCleared ? 'is-cleared' : ''}">
          <span class="ladder-tier-num">T${String(ts.tier).padStart(2, '0')}</span>
          <span class="ladder-tier-cost">${ts.targetCost} CR</span>
          <div class="ladder-tier-pips">${pips}</div>
        </div>
      `;
    }).join('');

    this.ladderContent.innerHTML = `
      <div class="ladder-cost-grid">
        <div class="ladder-cost-card is-player">
          <span class="ladder-cost-label">${t('ladder.yourBrainCost')}</span>
          <span class="ladder-cost-value">${playerBrainCost} CR</span>
          <span class="ladder-cost-delta ${diffClass}">${diffText} CR</span>
        </div>
        <div class="ladder-cost-card is-enemy">
          <span class="ladder-cost-label">${t('ladder.tierEnemyCost')} (T${curTier})</span>
          <span class="ladder-cost-value">${curTierSummary.targetCost} CR</span>
          <span class="ladder-cost-sub">${curTierSummary.minCost}–${curTierSummary.maxCost} CR</span>
        </div>
      </div>

      <div class="ladder-status-card">
        <div class="ladder-status-row">
          <span class="ladder-status-tier">${t('ladder.currentTier')}: <strong>T${curTier}/${ENEMY_TIER_COUNT}</strong> · <span class="ladder-strength-tag is-${curStrength}">${strengthLabel(curStrength)}</span></span>
          <span class="ladder-status-peak">${t('ladder.peakTier')}: T${peakTier}</span>
        </div>
        <div class="ladder-status-bottom">
          <div class="ladder-streak-wrap">
            <span class="enemy-ladder-label">${t('enemy.ladderProgress')}</span>
            <div class="enemy-ladder-dots">${streakDots}</div>
          </div>
          ${inspectBtnHtml}
        </div>
      </div>

      <div class="ladder-section-title">${t('ladder.tiersListTitle')}</div>
      <div class="ladder-tiers-list">${tiersRowsHtml}</div>
    `;

    const inspectBtn = this.ladderContent.querySelector<HTMLButtonElement>('#ladder-btn-inspect-enemy');
    if (inspectBtn) {
      inspectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onInspectEnemyBrain?.();
      });
    }
  }

  private createSlotGradeButton(
    target: SlotAddress,
    slotConfig: ChipSlotConfig,
  ): HTMLButtonElement {
    const upgradeInfo = getSlotUpgradeInfo(this.player.brain, target);
    const affordable = upgradeInfo !== null && this.player.credits >= upgradeInfo.price;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slot-grade-btn';
    btn.dataset.grade = String(slotConfig.grade);
    if (upgradeInfo) {
      btn.classList.toggle('is-affordable', affordable);
      btn.innerHTML = `<span class="slot-grade-tag">G${slotConfig.grade}</span><span class="slot-grade-up">▲</span>`;
      btn.title = `${t('ctx.upgradeSlot')} G${upgradeInfo.currentGrade} → G${upgradeInfo.nextGrade} (${upgradeInfo.price} ${t('credits.short')})`;
    } else {
      btn.classList.add('is-max');
      btn.innerHTML = `<span class="slot-grade-tag">G${slotConfig.grade}</span>`;
      btn.title = `${t('chip.gradeLabel')} ${slotConfig.grade} (${t('credits.max')})`;
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideTooltip();
      this.hideContextMenu();
      this.openSlotUpgradeModal(target);
    });
    return btn;
  }

  private renderBrainBanner(): void {
    const pending = this.player.onboarding.pendingBanners;
    if (pending.length === 0) {
      this.brainOnboardingBanner.hidden = true;
      this.brainOnboardingBanner.innerHTML = '';
      return;
    }

    const bannerId = pending[0];
    this.brainOnboardingBanner.hidden = false;
    this.brainOnboardingBanner.innerHTML = `
      <span class="brain-onboarding-banner-text">${t(bannerKeyFor(bannerId))}</span>
      <button type="button" class="brain-onboarding-banner-btn">${t('onboarding.gotIt')}</button>
    `;
    this.brainOnboardingBanner
      .querySelector('.brain-onboarding-banner-btn')
      ?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dismissOnboardingBanner(this.player, bannerId)) {
          this.callbacks.onSaveDirty();
          this.renderBrainBanner();
          this.syncVisibilityAndInsets();
        }
      });
  }

  private renderBrain(): void {
    const ob = this.player.onboarding;

    for (const handle of this.cellCards) {
      if (handle.flashTimer !== null) {
        window.clearTimeout(handle.flashTimer);
      }
      for (const timer of handle.chipFlashTimers.values()) {
        window.clearTimeout(timer);
      }
      handle.chipFlashTimers.clear();
    }
    this.cellCards = [];
    this.slotElements.clear();

    this.renderBrainBanner();

    this.brainMovementRow.hidden = !ob.movementUnlocked;
    this.brainMovementUpgradeWrap.hidden = !ob.slotUpgradesUnlocked;
    this.brainMovementUpgradeWrap.innerHTML = '';
    if (ob.slotUpgradesUnlocked) {
      this.brainMovementUpgradeWrap.append(
        this.createSlotGradeButton(
          { kind: 'movement', socketIndex: 0 },
          this.player.brain.movementSlot,
        ),
      );
    }

    this.brainMovementWrap.innerHTML = '';
    const moveSlotEl = this.createBrainSocketEl(
      { kind: 'movement', socketIndex: 0 },
      this.player.brain.movementSlot,
      0,
    );
    this.brainMovementWrap.append(moveSlotEl);

    this.brainColHeaders.classList.toggle('is-compact', !ob.multiSocketsUnlocked);
    this.brainColHeaders.classList.toggle('no-reorder', !ob.cellReorderUnlocked);

    this.brainCellsList.innerHTML = '';
    const totalCells = this.player.brain.cells.length;
    this.player.brain.cells.forEach((cell, cellIndex) => {
      const card = this.createBrainCellCard(cell, cellIndex, totalCells);
      this.brainCellsList.append(card.entryEl);
      this.cellCards.push(card);
    });

    if (ob.cellExpansionUnlocked) {
      const nextCellPrice = getNewBrainCellPrice(this.player);
      const maxCells = ECONOMY_CONFIG.brainCells.maxCells;
      const buyCellBtn = document.createElement('button');
      buyCellBtn.type = 'button';
      buyCellBtn.className = 'buy-cell-btn';
      if (nextCellPrice !== null) {
        const canAfford = this.player.credits >= nextCellPrice;
        buyCellBtn.classList.toggle('is-affordable', canAfford);
        buyCellBtn.disabled = !canAfford;
        buyCellBtn.innerHTML = `
          <span class="buy-cell-label">+ ${t('brain.buyCell')} <span class="buy-cell-count">(${totalCells}/${maxCells})</span></span>
          <span class="buy-cell-price">${nextCellPrice} ${t('credits.short')}</span>
        `;
        buyCellBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const res = buyBrainCell(this.player);
          if (res.ok) {
            this.callbacks.onPurchaseSfx?.();
            this.commitStateChange('buy_cell');
          }
        });
      } else {
        buyCellBtn.disabled = true;
        buyCellBtn.classList.add('is-max');
        buyCellBtn.innerHTML = `
          <span class="buy-cell-label">${t('brain.cellsMax')} <span class="buy-cell-count">(${totalCells}/${maxCells})</span></span>
          <span class="buy-cell-price">${t('credits.max')}</span>
        `;
      }
      this.brainCellsList.append(buyCellBtn);
    }
  }

  private createBrainCellCard(
    cell: BrainCellConfig,
    cellIndex: number,
    totalCells: number,
  ): CellCardHandle {
    const ob = this.player.onboarding;
    const entryEl = document.createElement('div');
    entryEl.className = 'brain-cell-entry';
    entryEl.dataset.cellIndex = String(cellIndex);

    const cardEl = document.createElement('div');
    cardEl.className = ob.multiSocketsUnlocked
      ? 'brain-cell-card has-multi-slots'
      : 'brain-cell-card is-compact-slots';
    cardEl.dataset.cellIndex = String(cellIndex);

    const cdEl = document.createElement('div');
    cdEl.className = 'brain-cell-cd';

    const surgeEl = document.createElement('div');
    surgeEl.className = 'brain-cell-surge';
    surgeEl.setAttribute('aria-hidden', 'true');
    const surgeHeadEl = document.createElement('div');
    surgeHeadEl.className = 'brain-cell-surge-head';
    surgeHeadEl.innerHTML = CELL_SURGE_CHEVRONS_SVG;
    surgeEl.append(surgeHeadEl);

    const rowEl = document.createElement('div');
    rowEl.className = 'brain-cell-row';

    const maxLeafSockets = ob.multiSocketsUnlocked
      ? ECONOMY_CONFIG.brainCells.maxLeafSockets
      : 1;

    // Conditions group
    const condGroup = document.createElement('div');
    condGroup.className = 'brain-slot-group brain-slot-group-cond';
    const conditionTiles: (HTMLElement | null)[] = [];
    for (let socketIndex = 0; socketIndex < maxLeafSockets; socketIndex++) {
      if (ob.multiSocketsUnlocked && socketIndex > 0) {
        const opBtn = document.createElement('button');
        opBtn.type = 'button';
        opBtn.className = 'cell-operator-btn';
        const op = cell.conditionSlot.operator ?? 'AND';
        opBtn.textContent = op === 'OR' ? t('brain.operatorOr') : t('brain.operatorAnd');
        const unlockedOp = socketIndex < cell.conditionSlot.chipIds.length;
        opBtn.disabled = !unlockedOp;
        opBtn.classList.toggle('is-locked', !unlockedOp);
        opBtn.title = t('brain.operatorTitle');
        opBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (toggleCellConditionOperator(this.player, cellIndex)) {
            this.commitStateChange('equip');
          }
        });
        condGroup.append(opBtn);
      }

      if (socketIndex < cell.conditionSlot.chipIds.length) {
        const socketEl = this.createBrainSocketEl(
          { kind: 'condition', cellIndex, socketIndex },
          cell.conditionSlot,
          socketIndex,
        );
        conditionTiles.push(socketEl.querySelector<HTMLElement>('.chip-tile'));
        condGroup.append(
          this.wrapSocketEl(socketEl, {
            kind: 'condition',
            cellIndex,
            socketIndex,
          }),
        );
      } else {
        const isNextUnlockable = socketIndex === cell.conditionSlot.chipIds.length;
        condGroup.append(
          this.createLockedBuySocketEl(
            { kind: 'condition', cellIndex },
            cell.conditionSlot.chipIds.length,
            isNextUnlockable,
          ),
        );
      }
    }

    // Action group
    const actGroup = document.createElement('div');
    actGroup.className = 'brain-slot-group brain-slot-group-act';
    cell.actionSlot.chipIds.forEach((_, socketIndex) => {
      const socketEl = this.createBrainSocketEl(
        { kind: 'action', cellIndex, socketIndex },
        cell.actionSlot,
        socketIndex,
      );
      actGroup.append(
        this.wrapSocketEl(socketEl, {
          kind: 'action',
          cellIndex,
          socketIndex,
        }),
      );
    });

    // Modifier group
    const modGroup = document.createElement('div');
    modGroup.className = 'brain-slot-group brain-slot-group-mod';
    for (let socketIndex = 0; socketIndex < maxLeafSockets; socketIndex++) {
      if (socketIndex < cell.modifierSlot.chipIds.length) {
        const socketEl = this.createBrainSocketEl(
          { kind: 'modifier', cellIndex, socketIndex },
          cell.modifierSlot,
          socketIndex,
        );
        modGroup.append(
          this.wrapSocketEl(socketEl, {
            kind: 'modifier',
            cellIndex,
            socketIndex,
          }),
        );
      } else {
        const isNextUnlockable = socketIndex === cell.modifierSlot.chipIds.length;
        modGroup.append(
          this.createLockedBuySocketEl(
            { kind: 'modifier', cellIndex },
            cell.modifierSlot.chipIds.length,
            isNextUnlockable,
          ),
        );
      }
    }

    const makeWireBridge = (kind: 'cond-act' | 'act-mod'): HTMLElement => {
      const bridge = document.createElement('div');
      bridge.className = `brain-wire-bridge is-${kind}`;
      bridge.setAttribute('aria-hidden', 'true');
      bridge.innerHTML = '<span class="wire-led wire-led-l"></span><span class="wire-led wire-led-r"></span>';
      return bridge;
    };

    rowEl.append(
      condGroup,
      makeWireBridge('cond-act'),
      actGroup,
      makeWireBridge('act-mod'),
      modGroup,
    );
    cardEl.append(cdEl, surgeEl, rowEl);

    let statsEl: HTMLElement | null = null;
    if (this.isCellStatsUnlocked()) {
      statsEl = document.createElement('div');
      statsEl.className = 'brain-cell-stats';
      statsEl.title = t('brain.stats.tooltip');
      this.renderCellStatsEl(statsEl, cell.id);
      cardEl.append(statsEl);
    }

    entryEl.append(cardEl);

    if (ob.cellReorderUnlocked) {
      const reorderRail = document.createElement('div');
      reorderRail.className = 'brain-cell-reorder-rail';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'cell-reorder-btn';
      upBtn.innerHTML = CHEVRON_UP_SVG;
      upBtn.disabled = cellIndex === 0;
      upBtn.title = t('brain.moveCellUp');
      upBtn.setAttribute('aria-label', t('brain.moveCellUp'));
      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (reorderBrainCell(this.player, cellIndex, cellIndex - 1)) {
          this.commitStateChange('equip');
        }
      });

      const dragHandle = document.createElement('div');
      dragHandle.className = 'cell-drag-handle';
      dragHandle.innerHTML = GRIP_DOTS_SVG;
      dragHandle.title = t('brain.dragCell');
      dragHandle.setAttribute('aria-label', t('brain.dragCell'));
      dragHandle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || totalCells <= 1) return;
        e.preventDefault();
        e.stopPropagation();
        this.hideTooltip();
        this.hideContextMenu();
        entryEl.classList.add('is-reordering-source');
        this.cellReorder = {
          pointerId: e.pointerId,
          fromIndex: cellIndex,
          targetIndex: cellIndex,
          entryEl,
        };
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'cell-reorder-btn';
      downBtn.innerHTML = CHEVRON_DOWN_SVG;
      downBtn.disabled = cellIndex >= totalCells - 1;
      downBtn.title = t('brain.moveCellDown');
      downBtn.setAttribute('aria-label', t('brain.moveCellDown'));
      downBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (reorderBrainCell(this.player, cellIndex, cellIndex + 1)) {
          this.commitStateChange('equip');
        }
      });

      reorderRail.append(upBtn, dragHandle, downBtn);
      entryEl.append(reorderRail);
    }

    return {
      cellId: cell.id,
      entryEl,
      cardEl,
      cdEl,
      surgeHeadEl,
      statsEl,
      conditionTiles,
      conditionReadyCache: conditionTiles.map(() => false),
      lastAnyCondReady: false,
      lastCdWidth: '0%',
      lastOnCd: false,
      surgeStartMs: null,
      surgeDurationMs: 180,
      hadSurgeForCurrentCd: false,
      flashTimer: null,
      chipFlashTimers: new Map(),
    };
  }

  private wrapSocketEl(socketEl: HTMLElement, target: SlotAddress): HTMLElement {
    const unitEl = document.createElement('div');
    unitEl.className = 'brain-socket-unit';
    if (this.player.onboarding.slotUpgradesUnlocked) {
      unitEl.append(this.createSideSlotUpgradeBtn(target));
    }
    unitEl.append(socketEl);
    return unitEl;
  }

  private createLockedSocketUpgradeBtn(kind: 'condition' | 'modifier'): HTMLButtonElement {
    const firstPrice =
      kind === 'condition'
        ? ECONOMY_CONFIG.slots.conditionUpgradePrices[0]
        : ECONOMY_CONFIG.slots.modifierUpgradePrices[0];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slot-side-upgrade-btn is-locked';
    btn.disabled = true;
    btn.innerHTML = `
      <span class="slot-side-upgrade-arrow">▲</span>
      <span class="slot-side-upgrade-price">${firstPrice}</span>
    `;
    return btn;
  }

  private createLockedBuySocketEl(
    target: { kind: 'condition' | 'modifier'; cellIndex: number },
    currentSocketCount: number,
    isNextUnlockable: boolean,
  ): HTMLElement {
    const unitEl = document.createElement('div');
    unitEl.className = 'brain-socket-unit';
    if (this.player.onboarding.slotUpgradesUnlocked) {
      unitEl.append(this.createLockedSocketUpgradeBtn(target.kind));
    }

    if (!isNextUnlockable) {
      const lockedEl = document.createElement('div');
      lockedEl.className = 'chip-slot brain-slot-locked';
      lockedEl.setAttribute('aria-disabled', 'true');
      lockedEl.innerHTML = `<span class="slot-locked-icon">${LOCK_ICON_SVG}</span>`;
      unitEl.append(lockedEl);
      return unitEl;
    }

    const price = getUnlockSocketPrice(target.kind, currentSocketCount);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-slot brain-slot-buy';
    if (price === null) {
      btn.disabled = true;
      unitEl.append(btn);
      return unitEl;
    }

    const canAfford = this.player.credits >= price;
    btn.disabled = !canAfford;
    btn.classList.toggle('is-affordable', canAfford);
    btn.title = `${t('brain.slotStatSockets')}: ${currentSocketCount} → ${currentSocketCount + 1} (${price} ${t('credits.short')})`;
    btn.innerHTML = `
      <span class="slot-buy-plus">+</span>
      <span class="slot-buy-price">${price}</span>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = buyLeafSocket(this.player, target);
      if (res.ok) {
        this.callbacks.onUpgradeSfx?.();
        this.commitStateChange('buy_socket');
      }
    });
    unitEl.append(btn);
    return unitEl;
  }

  private createSideSlotUpgradeBtn(target: SlotAddress): HTMLButtonElement {
    const info = getSlotUpgradeInfo(this.player.brain, target);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slot-side-upgrade-btn';

    if (!info) {
      btn.disabled = true;
      btn.classList.add('is-max');
      btn.innerHTML = `<span class="slot-side-upgrade-max">${t('credits.max')}</span>`;
      btn.title = `${t('chip.gradeLabel')} ${ECONOMY_CONFIG.maxGrade} (${t('credits.max')})`;
      return btn;
    }

    const maxAllowedGrade = getMaxAllowedGradeForTier(
      getHighestReachedTier(this.player.enemyLadder),
    );
    const tierLocked = info.nextGrade > maxAllowedGrade;
    const canAfford = !tierLocked && this.player.credits >= info.price;
    btn.disabled = !canAfford;
    btn.classList.toggle('is-affordable', canAfford);
    btn.dataset.nextGrade = String(info.nextGrade);
    btn.title = tierLocked
      ? `${t('brain.gradeLockedTier')} T${getRequiredTierForGrade(info.nextGrade)}`
      : `${t('brain.slotUpgradeBtn')} → G${info.nextGrade} (${info.price} ${t('credits.short')})`;
    btn.innerHTML = tierLocked
      ? `<span class="slot-side-upgrade-max">T${getRequiredTierForGrade(info.nextGrade)}</span>`
      : `
      <span class="slot-side-upgrade-arrow">▲</span>
      <span class="slot-side-upgrade-price">${info.price}</span>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = upgradeBrainSlot(this.player, target);
      if (res.ok) {
        this.callbacks.onUpgradeSfx?.();
        this.commitStateChange('upgrade_slot');
      }
    });
    return btn;
  }

  private createBrainSocketEl(
    addr: SlotAddress,
    slotConfig: ChipSlotConfig,
    socketIndex: number,
  ): HTMLElement {
    const slotKey = encodeSlotAddress(addr);
    const slotEl = document.createElement('div');
    slotEl.className = 'chip-slot brain-slot';
    slotEl.dataset.slotKey = slotKey;
    slotEl.dataset.slotKind = addr.kind;
    slotEl.dataset.slotGrade = String(getSocketGrade(slotConfig, socketIndex));

    const chipId = slotConfig.chipIds[socketIndex] ?? null;
    if (!chipId) {
      slotEl.classList.add('is-empty');
      const placeholder = document.createElement('span');
      placeholder.className = 'chip-slot-placeholder';
      placeholder.textContent =
        addr.kind === 'movement'
          ? 'MOV'
          : addr.kind === 'condition'
            ? t('brain.colCond')
            : addr.kind === 'action'
              ? t('brain.colAct')
              : t('brain.colMod');
      slotEl.append(placeholder);
    } else {
      const tileEl = this.createChipTileEl(chipId, {
        origin: 'brain',
        chipId,
        slot: addr,
      });
      slotEl.append(tileEl);
    }

    slotEl.addEventListener('click', (e) => {
      if (chipId || !this.player.onboarding.slotUpgradesUnlocked) return;
      e.stopPropagation();
      this.hideTooltip();
      this.openSlotContextMenu(addr, e.clientX, e.clientY);
    });

    this.slotElements.set(slotKey, slotEl);
    return slotEl;
  }

  private renderInventory(): void {
    this.inventoryGrid.innerHTML = '';
    const freeIds = sortChipIds(
      Object.keys(this.player.inventory).filter(
        (chipId) => getFreeChipCount(this.player, chipId) > 0,
      ),
    );

    if (freeIds.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'inventory-empty';
      emptyEl.textContent = t('inventory.empty');
      this.inventoryGrid.append(emptyEl);
      return;
    }

    for (const chipId of freeIds) {
      const freeCount = getFreeChipCount(this.player, chipId);
      const isNew = this.player.onboarding.newInventoryChipIds.includes(chipId);
      const slotEl = document.createElement('div');
      slotEl.className = 'chip-slot';

      const tileEl = this.createChipTileEl(chipId, { origin: 'inventory', chipId }, false, isNew);
      const countBadge = document.createElement('span');
      countBadge.className = 'chip-count-badge';
      countBadge.textContent = `x${freeCount}`;
      tileEl.append(countBadge);

      slotEl.append(tileEl);
      this.inventoryGrid.append(slotEl);
    }
  }

  private renderShop(): void {
    this.shopCatalog.innerHTML = '';

    const allChipIds = getAllCatalogChipIds();
    const unlockedSet = new Set(this.player.unlockedChipIds);
    const movementUnlocked = this.player.onboarding.movementUnlocked;

    for (const kind of CHIP_KIND_ORDER) {
      if (kind === 'movement' && !movementUnlocked) continue;
      const idsInKind = allChipIds.filter(
        (id) => getChipById(id)?.kind === kind && unlockedSet.has(id),
      );
      if (idsInKind.length === 0) continue;

      const sectionEl = document.createElement('section');
      sectionEl.className = 'shop-section';

      const titleEl = document.createElement('div');
      titleEl.className = 'shop-section-title';
      titleEl.textContent = t(getShopCategoryTranslationKey(kind));

      const gridEl = document.createElement('div');
      gridEl.className = 'shop-grid';

      for (const chipId of idsInKind) {
        const freeCount = getFreeChipCount(this.player, chipId);
        const price = getChipBuyPrice(chipId);
        const canAfford = this.player.credits >= price;
        const isNew = this.player.onboarding.newShopChipIds.includes(chipId);

        const cardEl = document.createElement('div');
        cardEl.className = 'shop-item-card';

        const slotEl = document.createElement('div');
        slotEl.className = 'chip-slot';

        const tileEl = this.createChipTileEl(chipId, { origin: 'shop', chipId }, false, isNew);
        if (freeCount > 0) {
          const freeBadge = document.createElement('span');
          freeBadge.className = 'shop-owned-badge';
          freeBadge.textContent = `x${freeCount}`;
          tileEl.append(freeBadge);
        }

        const priceEl = document.createElement('span');
        priceEl.className = 'shop-price-tag';
        priceEl.classList.add(canAfford ? 'is-affordable' : 'is-unaffordable');
        priceEl.textContent = `${price} ${t('credits.short')}`;

        slotEl.append(tileEl);
        cardEl.append(slotEl, priceEl);
        gridEl.append(cardEl);
      }

      sectionEl.append(titleEl, gridEl);
      this.shopCatalog.append(sectionEl);
    }
  }

  private renderAchievements(): void {
    for (const handle of this.achCards.values()) {
      if (handle.surgeTimer !== null) {
        window.clearTimeout(handle.surgeTimer);
      }
    }
    this.achCards.clear();
    this.achList.innerHTML = '';

    const visible = ACHIEVEMENT_SPECS.filter((spec) =>
      isAchievementVisible(this.player, spec),
    );
    const ordered = [...visible].sort((a, b) => {
      const doneA = this.player.completedAchievements.includes(a.id) ? 1 : 0;
      const doneB = this.player.completedAchievements.includes(b.id) ? 1 : 0;
      return doneA - doneB;
    });

    for (const spec of ordered) {
      const done = this.player.completedAchievements.includes(spec.id);
      const rawProg = done ? spec.target : Math.min(spec.target, spec.getProgress(this.player));
      const pct = spec.target > 0 ? clamp((rawProg / spec.target) * 100, 0, 100) : 0;
      const def = spec.rewardChipId ? getChipById(spec.rewardChipId) : null;
      const meta = spec.rewardChipId ? getChipUiMeta(spec.rewardChipId) : null;
      const grade = def
        ? def.grade
        : spec.target >= 15
          ? 3
          : spec.target >= 10
            ? 2
            : 1;

      const cardEl = document.createElement('div');
      cardEl.className = done ? 'ach-card is-completed' : 'ach-card';

      const slotEl = document.createElement('div');
      slotEl.className = 'chip-slot ach-reward-slot';
      if (spec.rewardChipId) {
        const tileEl = this.createChipTileEl(
          spec.rewardChipId,
          { origin: 'achievement', chipId: spec.rewardChipId },
          !done,
        );
        slotEl.append(tileEl);
      } else {
        const badgeEl = document.createElement('div');
        badgeEl.className = 'chip-tile';
        badgeEl.style.display = 'flex';
        badgeEl.style.alignItems = 'center';
        badgeEl.style.justifyContent = 'center';
        badgeEl.style.fontFamily = 'var(--mono)';
        badgeEl.style.fontWeight = '800';
        badgeEl.style.fontSize = '14px';
        badgeEl.style.color = getGradeColorVar(grade);
        badgeEl.textContent = `G${grade}`;
        slotEl.append(badgeEl);
      }

      const bodyEl = document.createElement('div');
      bodyEl.className = 'ach-card-body';

      const titleRow = document.createElement('div');
      titleRow.className = 'ach-card-title-row';
      titleRow.innerHTML = `
        <span class="ach-card-title">${t(achTitleKey(spec.id))}</span>
        <span class="ach-card-grade" style="color:${getGradeColorVar(grade)}">G${grade}</span>
      `;

      const descEl = document.createElement('div');
      descEl.className = 'ach-card-desc';
      descEl.textContent = t(achDescKey(spec.id));

      const rewardMeta = document.createElement('div');
      rewardMeta.className = 'ach-card-reward';
      if (spec.rewardChipId) {
        const chipName = meta ? t(meta.nameKey) : spec.rewardChipId;
        const destLabel = spec.alwaysGrantFreeCopy
          ? t('achievements.rewardInventory')
          : t('achievements.rewardShop');
        rewardMeta.textContent = `${chipName} · ${destLabel}`;
      } else {
        const tierRewardKey: TranslationKey =
          grade === 3
            ? 'achievements.rewardTier3'
            : grade === 2
              ? 'achievements.rewardTier2'
              : 'achievements.rewardTier1';
        rewardMeta.textContent = t(tierRewardKey);
      }

      const progWrap = document.createElement('div');
      progWrap.className = 'ach-progress-wrap';
      progWrap.innerHTML = `
        <div class="ach-progress-track">
          <div class="ach-progress-fill" style="width:${pct.toFixed(1)}%"></div>
          <div class="ach-surge-pulse" aria-hidden="true"></div>
          <svg class="ach-surge-svg" viewBox="0 0 180 10" preserveAspectRatio="none" aria-hidden="true">
            <path class="ach-surge-glow" pathLength="100" d="M 0 5 L 16 1.5 L 32 8.5 L 52 1.5 L 72 8.5 L 92 1.5 L 112 8.5 L 132 1.5 L 152 8.5 L 168 2.5 L 180 5" />
            <path class="ach-surge-core" pathLength="100" d="M 0 5 L 16 1.5 L 32 8.5 L 52 1.5 L 72 8.5 L 92 1.5 L 112 8.5 L 132 1.5 L 152 8.5 L 168 2.5 L 180 5" />
          </svg>
        </div>
        <span class="ach-progress-counter">
          <span class="ach-progress-text">${done ? t('achievements.completed') : `${rawProg}/${spec.target}`}</span>
          <span class="ach-progress-delta" aria-hidden="true"></span>
        </span>
      `;

      const fillEl = progWrap.querySelector<HTMLElement>('.ach-progress-fill')!;
      const textEl = progWrap.querySelector<HTMLElement>('.ach-progress-text')!;
      const deltaEl = progWrap.querySelector<HTMLElement>('.ach-progress-delta')!;
      this.achCards.set(spec.id, {
        cardEl,
        fillEl,
        textEl,
        deltaEl,
        surgeTimer: null,
      });

      bodyEl.append(titleRow, descEl, rewardMeta, progWrap);
      cardEl.append(slotEl, bodyEl);
      this.achList.append(cardEl);
    }
  }

  notifyAchievementsProgressed(progressed: readonly AchievementProgressDelta[]): void {
    const visible = this.brainOpen && this.leftTab === 'achievements';
    for (const item of progressed) {
      const handle = this.achCards.get(item.id);
      const spec = getAchievementSpecById(item.id);
      if (!handle || !spec) continue;

      const done = this.player.completedAchievements.includes(spec.id);
      const rawProg = done ? spec.target : Math.min(spec.target, spec.getProgress(this.player));
      const pct = spec.target > 0 ? clamp((rawProg / spec.target) * 100, 0, 100) : 0;

      handle.fillEl.style.width = `${pct.toFixed(1)}%`;
      handle.textEl.textContent = done ? t('achievements.completed') : `${rawProg}/${spec.target}`;

      if (!visible) continue;

      if (handle.surgeTimer !== null) {
        window.clearTimeout(handle.surgeTimer);
        handle.surgeTimer = null;
      }
      handle.deltaEl.textContent = `+${item.delta}`;
      handle.cardEl.classList.remove('is-surging');
      void handle.cardEl.offsetWidth;
      handle.cardEl.classList.add('is-surging');
      handle.surgeTimer = window.setTimeout(() => {
        handle.cardEl.classList.remove('is-surging');
        handle.deltaEl.textContent = '';
        handle.surgeTimer = null;
      }, 520);
    }
  }

  private clearNewChipBadgeInPlace(
    tileEl: HTMLElement,
    origin: 'inventory' | 'shop',
    chipId: string,
  ): void {
    const changed =
      origin === 'inventory'
        ? markInventoryChipSeen(this.player, chipId)
        : markShopChipSeen(this.player, chipId);
    if (!changed) return;
    tileEl.classList.remove('is-new-chip');
    tileEl.querySelector('.chip-new-badge')?.remove();
    this.navInventoryBadge.hidden = this.player.onboarding.newInventoryChipIds.length === 0;
    this.navShopBadge.hidden = this.player.onboarding.newShopChipIds.length === 0;
    this.callbacks.onSaveDirty();
  }

  private createChipTileEl(
    chipId: string,
    source: ChipSource,
    locked = false,
    isNew = false,
  ): HTMLElement {
    const def = getChipById(chipId);
    const grade = def?.grade ?? 0;

    const tileEl = document.createElement('div');
    tileEl.className = 'chip-tile';
    if (locked) tileEl.classList.add('is-locked');
    if (isNew) tileEl.classList.add('is-new-chip');
    tileEl.dataset.chipId = chipId;
    tileEl.dataset.grade = String(grade);
    tileEl.innerHTML = buildChipIconMarkup(chipId);

    if (isNew) {
      const newBadge = document.createElement('span');
      newBadge.className = 'chip-new-badge';
      newBadge.textContent = t('badge.new');
      tileEl.append(newBadge);
    }

    if (source.origin === 'brain' && source.slot.kind === 'condition') {
      const chevronsWrap = document.createElement('div');
      chevronsWrap.className = 'chip-ready-chevrons';
      chevronsWrap.setAttribute('aria-hidden', 'true');
      chevronsWrap.innerHTML = `<div class="chip-ready-chevrons-track">${READY_CHEVRONS_UNIT_SVG}${READY_CHEVRONS_UNIT_SVG}</div>`;
      tileEl.append(chevronsWrap);
    }

    tileEl.addEventListener('pointerenter', (e) => {
      if (isNew && (source.origin === 'inventory' || source.origin === 'shop')) {
        this.clearNewChipBadgeInPlace(tileEl, source.origin, chipId);
      }
      if (e.pointerType !== 'mouse' || this.drag?.active || !this.contextMenuEl.hidden) {
        return;
      }
      this.showTooltip(chipId, locked, e.clientX, e.clientY);
    });
    tileEl.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.tooltipEl.hidden) return;
      this.positionTooltip(e.clientX, e.clientY);
    });
    tileEl.addEventListener('pointerleave', () => {
      this.hideTooltip();
    });

    if (source.origin === 'achievement') {
      tileEl.style.cursor = 'pointer';
      tileEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hideTooltip();
        this.openChipInfo(chipId, source);
      });
      return tileEl;
    }

    tileEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (isNew && (source.origin === 'inventory' || source.origin === 'shop')) {
        this.clearNewChipBadgeInPlace(tileEl, source.origin, chipId);
      }
      this.hideContextMenu();
      this.drag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        source: {
          origin: source.origin,
          chipId: source.chipId,
          slot: source.origin === 'brain' ? source.slot : undefined,
        },
        tileEl,
        active: false,
      };
    });

    return tileEl;
  }

  private clearCellReorderIndicators(): void {
    for (const handle of this.cellCards) {
      handle.entryEl.classList.remove(
        'is-reordering-source',
        'is-reorder-before',
        'is-reorder-after',
      );
    }
  }

  private updateCellReorderHover(clientY: number): void {
    if (!this.cellReorder || this.cellCards.length === 0) return;

    for (const handle of this.cellCards) {
      handle.entryEl.classList.remove('is-reorder-before', 'is-reorder-after');
    }

    const fromIndex = this.cellReorder.fromIndex;
    let insertSlot = this.cellCards.length;
    for (let i = 0; i < this.cellCards.length; i++) {
      const rect = this.cellCards[i].entryEl.getBoundingClientRect();
      const midY = rect.top + rect.height * 0.5;
      if (clientY < midY) {
        insertSlot = i;
        break;
      }
    }

    const targetIndex = insertSlot > fromIndex ? insertSlot - 1 : insertSlot;
    this.cellReorder.targetIndex = clamp(targetIndex, 0, this.cellCards.length - 1);

    if (this.cellReorder.targetIndex === fromIndex) return;

    if (insertSlot < this.cellCards.length) {
      this.cellCards[insertSlot].entryEl.classList.add('is-reorder-before');
    } else {
      this.cellCards[this.cellCards.length - 1].entryEl.classList.add('is-reorder-after');
    }
  }

  private handleWindowPointerMove = (e: PointerEvent): void => {
    if (this.cellReorder && e.pointerId === this.cellReorder.pointerId) {
      this.updateCellReorderHover(e.clientY);
      return;
    }

    if (!this.drag || e.pointerId !== this.drag.pointerId) return;

    const dx = e.clientX - this.drag.startX;
    const dy = e.clientY - this.drag.startY;
    if (!this.drag.active && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      this.drag.active = true;
      this.hideTooltip();
      this.hideContextMenu();
      this.drag.tileEl.classList.add('is-dragging-source');
      this.showDragGhost(this.drag.source.chipId, e.clientX, e.clientY);

      // Auto-open Brain tab when dragging a chip from Inventory or Shop
      if (
        (this.drag.source.origin === 'inventory' || this.drag.source.origin === 'shop') &&
        (!this.brainOpen || this.leftTab !== 'brain')
      ) {
        this.openLeftTab('brain');
      }

      this.updateTargetHighlights();
    }

    if (!this.drag.active) return;

    this.dragGhostEl.style.left = `${e.clientX}px`;
    this.dragGhostEl.style.top = `${e.clientY}px`;
    this.updateDragHoverTarget(e.clientX, e.clientY);
  };

  private handleWindowPointerUp = (e: PointerEvent): void => {
    if (this.cellReorder && e.pointerId === this.cellReorder.pointerId) {
      const { fromIndex, targetIndex } = this.cellReorder;
      this.cellReorder = null;
      this.clearCellReorderIndicators();
      if (
        fromIndex !== targetIndex &&
        reorderBrainCell(this.player, fromIndex, targetIndex)
      ) {
        this.commitStateChange('equip');
      }
      return;
    }

    if (!this.drag || e.pointerId !== this.drag.pointerId) return;

    const finished = this.drag;
    this.drag = null;

    if (finished.active) {
      finished.tileEl.classList.remove('is-dragging-source');
      this.hideDragGhost();
      this.clearDragHoverTarget();
      this.completeDropAtPoint(finished.source, e.clientX, e.clientY);
      this.updateTargetHighlights();
      return;
    }

    // Left-click (not a drag) opens context menu
    this.hideTooltip();
    const ctxSource: ChipSource =
      finished.source.origin === 'brain' && finished.source.slot
        ? { origin: 'brain', chipId: finished.source.chipId, slot: finished.source.slot }
        : finished.source.origin === 'inventory'
          ? { origin: 'inventory', chipId: finished.source.chipId }
          : { origin: 'shop', chipId: finished.source.chipId };
    this.openContextMenu(ctxSource, e.clientX, e.clientY);
  };

  private handleWindowPointerCancel = (e: PointerEvent): void => {
    if (this.cellReorder && e.pointerId === this.cellReorder.pointerId) {
      this.cellReorder = null;
      this.clearCellReorderIndicators();
      return;
    }

    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    if (this.drag.active) {
      this.drag.tileEl.classList.remove('is-dragging-source');
      this.hideDragGhost();
      this.clearDragHoverTarget();
    }
    this.drag = null;
    this.updateTargetHighlights();
  };

  private canTransferToSlot(source: DragSource, targetAddr: SlotAddress): boolean {
    if (source.origin === 'inventory' || source.origin === 'shop') {
      return (
        canEquipChipInSlot(this.player.brain, targetAddr, source.chipId) ||
        canEquipChipAfterSlotUpgrade(this.player.brain, targetAddr, source.chipId)
      );
    }
    if (source.origin === 'brain' && source.slot) {
      return (
        canMoveChipBetweenSlots(this.player.brain, source.slot, targetAddr) ||
        canMoveChipAfterSlotUpgrade(this.player.brain, source.slot, targetAddr)
      );
    }
    return false;
  }

  private completeDropAtPoint(source: DragSource, x: number, y: number): void {
    const els = document.elementsFromPoint(x, y);

    for (const el of els) {
      const slotEl = (el as HTMLElement).closest?.<HTMLElement>('.brain-slot[data-slot-key]');
      if (slotEl?.dataset.slotKey) {
        const addr = decodeSlotAddress(slotEl.dataset.slotKey);
        if (!addr) return;
        if (source.origin === 'inventory') {
          if (equipChipInSlot(this.player, addr, source.chipId)) {
            this.commitStateChange('equip');
          } else if (canEquipChipAfterSlotUpgrade(this.player.brain, addr, source.chipId)) {
            this.openUpgradeAndEquipModal(source.chipId, addr, false);
          }
          return;
        }
        if (source.origin === 'shop') {
          const needsBuy = getFreeChipCount(this.player, source.chipId) <= 0;
          if (canEquipChipInSlot(this.player.brain, addr, source.chipId)) {
            if (!needsBuy) {
              if (equipChipInSlot(this.player, addr, source.chipId)) {
                this.commitStateChange('equip');
              }
            } else {
              this.openBuyAndEquipModal(source.chipId, addr);
            }
          } else if (canEquipChipAfterSlotUpgrade(this.player.brain, addr, source.chipId)) {
            this.openUpgradeAndEquipModal(source.chipId, addr, needsBuy);
          }
          return;
        }
        if (source.origin === 'brain' && source.slot) {
          if (moveOrSwapBrainChip(this.player, source.slot, addr)) {
            this.commitStateChange('equip');
          } else if (canMoveChipAfterSlotUpgrade(this.player.brain, source.slot, addr)) {
            this.openUpgradeAndEquipModal(source.chipId, addr, false, source.slot);
          }
        }
        return;
      }
    }

    // Dropping a Brain chip onto Inventory or Shop panel unequips it back to free stock
    if (source.origin === 'brain' && source.slot) {
      const overRightPanel = els.some(
        (el) =>
          el === this.inventoryPanel ||
          this.inventoryPanel.contains(el) ||
          el === this.shopPanel ||
          this.shopPanel.contains(el),
      );
      if (overRightPanel && equipChipInSlot(this.player, source.slot, null)) {
        this.commitStateChange('equip');
      }
    }
  }

  private updateDragHoverTarget(x: number, y: number): void {
    if (!this.drag?.active) return;
    const els = document.elementsFromPoint(x, y);
    let nextHover: HTMLElement | null = null;

    for (const el of els) {
      const slotEl = (el as HTMLElement).closest?.<HTMLElement>('.brain-slot[data-slot-key]');
      if (slotEl?.dataset.slotKey) {
        const addr = decodeSlotAddress(slotEl.dataset.slotKey);
        if (addr && this.canTransferToSlot(this.drag.source, addr)) {
          nextHover = slotEl;
        }
        break;
      }
    }

    if (!nextHover && this.drag.source.origin === 'brain') {
      const targetPanel = this.rightTab === 'inventory' ? this.inventoryPanel : this.shopPanel;
      if (
        (this.rightTab === 'inventory' || this.rightTab === 'shop') &&
        els.some((el) => el === targetPanel || targetPanel.contains(el))
      ) {
        nextHover = targetPanel;
      }
    }

    if (nextHover !== this.currentDragOverEl) {
      this.currentDragOverEl?.classList.remove('is-drag-over');
      this.currentDragOverEl = nextHover;
      this.currentDragOverEl?.classList.add('is-drag-over');
    }
  }

  private clearDragHoverTarget(): void {
    this.currentDragOverEl?.classList.remove('is-drag-over');
    this.currentDragOverEl = null;
  }

  private updateTargetHighlights(): void {
    const activeSource = this.drag?.active ? this.drag.source : null;

    for (const [slotKey, slotEl] of this.slotElements) {
      if (!activeSource) {
        slotEl.classList.remove('is-valid-target');
        continue;
      }
      const addr = decodeSlotAddress(slotKey);
      const valid = addr !== null && this.canTransferToSlot(activeSource, addr);
      slotEl.classList.toggle('is-valid-target', valid);
    }

    const canUnequip = activeSource?.origin === 'brain';
    this.inventoryPanel.classList.toggle('is-unequip-target', canUnequip);
    this.inventoryUnequipHint.hidden = !canUnequip;
    this.shopPanel.classList.toggle('is-unequip-target', canUnequip);
    this.shopUnequipHint.hidden = !canUnequip;
  }

  private showDragGhost(chipId: string, x: number, y: number): void {
    const def = getChipById(chipId);
    const grade = def?.grade ?? 0;
    this.dragGhostEl.innerHTML = `<div class="chip-tile" data-grade="${grade}">${buildChipIconMarkup(chipId)}</div>`;
    this.dragGhostEl.style.left = `${x}px`;
    this.dragGhostEl.style.top = `${y}px`;
    this.dragGhostEl.hidden = false;
  }

  private hideDragGhost(): void {
    this.dragGhostEl.hidden = true;
    this.dragGhostEl.innerHTML = '';
  }

  private formatUnlockHint(chipId: string): string | null {
    const spec = getAchievementSpecForChip(chipId);
    if (spec) {
      const progress = Math.min(spec.target, spec.getProgress(this.player));
      return `${t(achDescKey(spec.id))} (${progress}/${spec.target})`;
    }
    const meta = getChipUiMeta(chipId);
    return meta?.unlockHintKey ? t(meta.unlockHintKey) : null;
  }

  private showTooltip(chipId: string, locked: boolean, x: number, y: number): void {
    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    if (!def || !meta) return;

    const unlockHint = locked ? this.formatUnlockHint(chipId) : null;
    const lockLine = unlockHint
      ? `<div class="chip-tooltip-lock">${unlockHint}</div>`
      : '';

    const gradeSuffix =
      def.grade > 0
        ? ` <span style="color:${getGradeColorVar(def.grade)}">G${def.grade}</span>`
        : '';

    this.tooltipEl.innerHTML = `
      <div class="chip-tooltip-head">
        <span class="chip-tooltip-dot" style="background:${getGradeColorVar(def.grade)}"></span>
        <span class="chip-tooltip-name">${t(meta.nameKey)}${gradeSuffix}</span>
      </div>
      <div class="chip-tooltip-desc">${t(meta.shortDescKey)}</div>
      ${lockLine}
    `;
    this.tooltipEl.hidden = false;
    this.positionTooltip(x, y);
  }

  private positionTooltip(x: number, y: number): void {
    const rect = this.tooltipEl.getBoundingClientRect();
    const pos = clampPopupPosition(x + 14, y + 14, rect.width || 220, rect.height || 64);
    this.tooltipEl.style.left = `${pos.left}px`;
    this.tooltipEl.style.top = `${pos.top}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.hidden = true;
  }

  private openSlotContextMenu(addr: SlotAddress, x: number, y: number): void {
    if (!this.player.onboarding.slotUpgradesUnlocked) return;
    this.contextMenuEl.innerHTML = '';
    const slotInfo = getSlotUpgradeInfo(this.player.brain, addr);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ctx-menu-btn';

    const labelSpan = document.createElement('span');
    if (slotInfo) {
      const canAfford = this.player.credits >= slotInfo.price;
      labelSpan.textContent = `${t('ctx.upgradeSlot')} → G${slotInfo.nextGrade}`;
      btn.append(labelSpan);
      const tagSpan = document.createElement('span');
      tagSpan.className = 'ctx-menu-tag';
      tagSpan.textContent = canAfford
        ? `${slotInfo.price} ${t('credits.short')}`
        : `${slotInfo.price} ${t('credits.short')} · ${t('credits.notEnough')}`;
      btn.append(tagSpan);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hideContextMenu();
        this.openSlotUpgradeModal(addr);
      });
    } else {
      labelSpan.textContent = t('ctx.upgradeSlot');
      btn.disabled = true;
      btn.append(labelSpan);
      const tagSpan = document.createElement('span');
      tagSpan.className = 'ctx-menu-tag';
      tagSpan.textContent = t('credits.max');
      btn.append(tagSpan);
    }

    this.contextMenuEl.append(btn);
    this.contextMenuEl.hidden = false;
    const rect = this.contextMenuEl.getBoundingClientRect();
    const pos = clampPopupPosition(x, y, rect.width || 168, rect.height || 52);
    this.contextMenuEl.style.left = `${pos.left}px`;
    this.contextMenuEl.style.top = `${pos.top}px`;
  }

  private openContextMenu(source: ChipSource, x: number, y: number): void {
    const ob = this.player.onboarding;
    this.contextMenuEl.innerHTML = '';

    const addAction = (
      label: string,
      onClick: () => void,
      options?: { disabled?: boolean; tag?: string; danger?: boolean; accent?: boolean },
    ): void => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-menu-btn';
      if (options?.danger) btn.classList.add('is-danger');
      if (options?.accent) btn.classList.add('is-accent');
      btn.disabled = options?.disabled ?? false;

      const textSpan = document.createElement('span');
      textSpan.textContent = label;
      btn.append(textSpan);

      if (options?.tag) {
        const tagSpan = document.createElement('span');
        tagSpan.className = 'ctx-menu-tag';
        tagSpan.textContent = options.tag;
        btn.append(tagSpan);
      }

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hideContextMenu();
        onClick();
      });
      this.contextMenuEl.append(btn);
    };

    if (source.origin === 'shop') {
      const price = getChipBuyPrice(source.chipId);
      const canAfford = this.player.credits >= price;
      addAction(
        `${t('ctx.buy')} (${price} ${t('credits.short')})`,
        () => {
          if (buyChip(this.player, source.chipId)) {
            this.callbacks.onPurchaseSfx?.();
            this.commitStateChange('buy_chip');
          }
        },
        {
          disabled: !canAfford,
          accent: canAfford,
          tag: !canAfford ? t('credits.notEnough') : undefined,
        },
      );
      addAction(t('ctx.info'), () => this.openChipInfo(source.chipId, source));
    } else if (source.origin === 'inventory') {
      if (ob.chipUpgradesUnlocked) {
        const upgradeInfo = getChipUpgradeInfo(source.chipId);
        const maxAllowedGrade = getMaxAllowedGradeForTier(
          getHighestReachedTier(this.player.enemyLadder),
        );
        const tierLocked = upgradeInfo !== null && upgradeInfo.nextGrade > maxAllowedGrade;
        const canAffordUpgrade =
          upgradeInfo !== null && !tierLocked && this.player.credits >= upgradeInfo.price;
        const canUpgradeNow = upgradeInfo !== null && !tierLocked && canAffordUpgrade;

        addAction(
          upgradeInfo ? `${t('ctx.upgrade')} → G${upgradeInfo.nextGrade}` : t('ctx.upgrade'),
          () => {
            const res = upgradeChip(this.player, source.chipId);
            if (res.ok) {
              this.callbacks.onUpgradeSfx?.();
              this.commitStateChange('upgrade_chip');
            }
          },
          {
            disabled: !canUpgradeNow,
            accent: canUpgradeNow,
            tag: !upgradeInfo
              ? t('credits.max')
              : tierLocked
                ? `${t('brain.gradeLockedTier')} T${getRequiredTierForGrade(upgradeInfo.nextGrade)}`
                : canAffordUpgrade
                  ? `${upgradeInfo.price} ${t('credits.short')}`
                  : `${upgradeInfo.price} ${t('credits.short')} · ${t('credits.notEnough')}`,
          },
        );
      }

      if (ob.shopUnlocked) {
        const sellPrice = getChipSellPrice(source.chipId);
        addAction(
          t('ctx.sell'),
          () => {
            if (sellChip(this.player, source.chipId)) {
              this.callbacks.onSellSfx?.();
              this.commitStateChange('equip');
            }
          },
          { danger: true, tag: `+${sellPrice} ${t('credits.short')}` },
        );
      }

      addAction(t('ctx.info'), () => this.openChipInfo(source.chipId, source));
    } else if (source.origin === 'brain') {
      if (ob.chipUpgradesUnlocked) {
        const upgradeInfo = getChipUpgradeInfo(source.chipId);
        const slotCfg = getLeafSlotConfig(this.player.brain, source.slot);
        const slotTooLow =
          upgradeInfo !== null &&
          slotCfg !== null &&
          getSocketGrade(slotCfg, source.slot.socketIndex ?? 0) < upgradeInfo.nextGrade;
        const canAffordUpgrade =
          upgradeInfo !== null && this.player.credits >= upgradeInfo.price;
        const canUpgradeNow = upgradeInfo !== null && !slotTooLow && canAffordUpgrade;

        let upgradeTag: string | undefined;
        if (!upgradeInfo) {
          upgradeTag = t('credits.max');
        } else if (slotTooLow) {
          upgradeTag = `${t('brain.slotUpgradeNeed')} G${upgradeInfo.nextGrade}`;
        } else if (!canAffordUpgrade) {
          upgradeTag = `${upgradeInfo.price} ${t('credits.short')} · ${t('credits.notEnough')}`;
        } else {
          upgradeTag = `${upgradeInfo.price} ${t('credits.short')}`;
        }

        addAction(
          upgradeInfo ? `${t('ctx.upgrade')} → G${upgradeInfo.nextGrade}` : t('ctx.upgrade'),
          () => {
            const res = upgradeChip(this.player, source.chipId, source.slot);
            if (res.ok) {
              this.callbacks.onUpgradeSfx?.();
              this.commitStateChange('upgrade_chip');
            }
          },
          { disabled: !canUpgradeNow, accent: canUpgradeNow, tag: upgradeTag },
        );
      }

      if (ob.slotUpgradesUnlocked) {
        const slotInfo = getSlotUpgradeInfo(this.player.brain, source.slot);
        if (slotInfo) {
          const canAffordSlot = this.player.credits >= slotInfo.price;
          addAction(
            `${t('ctx.upgradeSlot')} → G${slotInfo.nextGrade}`,
            () => this.openSlotUpgradeModal(source.slot),
            { accent: canAffordSlot, tag: `${slotInfo.price} ${t('credits.short')}` },
          );
        }
      }

      addAction(t('ctx.unequip'), () => {
        if (equipChipInSlot(this.player, source.slot, null)) {
          this.commitStateChange('equip');
        }
      });

      if (ob.shopUnlocked) {
        const sellPrice = getChipSellPrice(source.chipId);
        addAction(
          t('ctx.sell'),
          () => {
            if (sellChip(this.player, source.chipId, source.slot)) {
              this.callbacks.onSellSfx?.();
              this.commitStateChange('equip');
            }
          },
          { danger: true, tag: `+${sellPrice} ${t('credits.short')}` },
        );
      }

      addAction(t('ctx.info'), () => this.openChipInfo(source.chipId, source));
    }

    this.contextMenuEl.hidden = false;
    const rect = this.contextMenuEl.getBoundingClientRect();
    const pos = clampPopupPosition(x, y, rect.width || 180, rect.height || 140);
    this.contextMenuEl.style.left = `${pos.left}px`;
    this.contextMenuEl.style.top = `${pos.top}px`;
  }

  private hideContextMenu(): void {
    this.contextMenuEl.hidden = true;
  }

  openBuyAndEquipModal(chipId: string, target: SlotAddress): void {
    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    if (!def || !meta) return;

    this.openInfoState = { kind: 'buy_equip', chipId, target };
    const price = getChipBuyPrice(chipId);
    const canAfford = this.player.credits >= price;

    this.infoModalEl.innerHTML = `
      <div class="chip-info-header">
        <span class="drawer-title">${t('shop.buyAndEquipTitle')}</span>
        <button type="button" class="drawer-close-btn" id="btn-info-x" aria-label="${t('info.close')}">×</button>
      </div>
      <div class="chip-info-body">
        <div class="chip-info-hero">
          <div class="chip-info-icon" data-grade="${def.grade}" data-chip-id="${chipId}">
            ${buildChipIconMarkup(chipId)}
          </div>
          <div class="chip-info-title-wrap">
            <div class="chip-info-name">${t(meta.nameKey)}</div>
            <span class="chip-info-badge">
              ${t(getChipKindTranslationKey(def.kind))} • ${t('chip.gradeLabel')} ${def.grade}
            </span>
          </div>
        </div>
        <div class="chip-info-desc">${t('shop.buyAndEquipPrompt')}</div>
        <div class="chip-info-stats">
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('shop.priceLabel')}</span>
            <span class="chip-info-stat-val">
              <span class="chip-info-upgrade-price${canAfford ? '' : ' is-unaffordable'}">${price} ${t('credits.short')}${canAfford ? '' : ` · ${t('credits.notEnough')}`}</span>
            </span>
          </div>
        </div>
      </div>
      <div class="chip-info-footer">
        <button type="button" class="chip-info-upgrade-btn" id="btn-modal-buy-equip" ${canAfford ? '' : 'disabled'}>
          ${t('shop.buyAndEquipBtn')} (${price} ${t('credits.short')})
        </button>
        <button type="button" class="chip-info-close-btn" id="btn-info-close">${t('confirm.cancel')}</button>
      </div>
    `;

    this.infoModalEl.querySelector('#btn-info-x')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl.querySelector('#btn-info-close')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl
      .querySelector('#btn-modal-buy-equip')
      ?.addEventListener('click', () => {
        if (!canEquipChipInSlot(this.player.brain, target, chipId)) {
          this.closeChipInfo();
          return;
        }
        if (buyChip(this.player, chipId)) {
          equipChipInSlot(this.player, target, chipId);
          this.callbacks.onPurchaseSfx?.();
          this.closeChipInfo();
          this.commitStateChange('buy_chip');
        }
      });

    this.infoBackdropEl.hidden = false;
  }

  openUpgradeAndEquipModal(
    chipId: string,
    target: SlotAddress,
    needsBuy: boolean,
    fromSlot?: SlotAddress,
  ): void {
    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    const slotCfg = getLeafSlotConfig(this.player.brain, target);
    if (!def || !meta || !slotCfg) return;

    const currentGrade = getSocketGrade(slotCfg, target.socketIndex ?? 0);
    const targetGrade = def.grade;
    const slotUpgradeCost = getSlotUpgradeCostToGrade(slotCfg.kind, currentGrade, targetGrade);
    if (slotUpgradeCost === null) return;

    this.openInfoState = { kind: 'upgrade_equip', chipId, target, needsBuy, fromSlot };

    const chipPrice = needsBuy ? getChipBuyPrice(chipId) : 0;
    const totalPrice = slotUpgradeCost + chipPrice;
    const maxAllowedGrade = getMaxAllowedGradeForTier(
      getHighestReachedTier(this.player.enemyLadder),
    );
    const tierLocked = targetGrade > maxAllowedGrade;
    const requiredTier = getRequiredTierForGrade(targetGrade);
    const canAfford = this.player.credits >= totalPrice;
    const canConfirm = !tierLocked && canAfford;

    const promptText = needsBuy
      ? t('shop.buyUpgradeAndEquipPrompt')
      : t('shop.upgradeAndEquipPrompt');
    const confirmLabel = needsBuy
      ? t('shop.buyUpgradeAndEquipBtn')
      : t('shop.upgradeAndEquipBtn');

    const chipCostRow = needsBuy
      ? `<div class="chip-info-stat-row">
           <span class="chip-info-stat-label">${t('shop.chipCostLabel')}</span>
           <span class="chip-info-stat-val">${chipPrice} ${t('credits.short')}</span>
         </div>`
      : '';

    const statusSuffix = tierLocked
      ? ` · ${t('brain.gradeLockedTier')} T${requiredTier}`
      : !canAfford
        ? ` · ${t('credits.notEnough')}`
        : '';

    this.infoModalEl.innerHTML = `
      <div class="chip-info-header">
        <span class="drawer-title">${t('shop.upgradeAndEquipTitle')}</span>
        <button type="button" class="drawer-close-btn" id="btn-info-x" aria-label="${t('info.close')}">×</button>
      </div>
      <div class="chip-info-body">
        <div class="chip-info-hero">
          <div class="chip-info-icon" data-grade="${def.grade}" data-chip-id="${chipId}">
            ${buildChipIconMarkup(chipId)}
          </div>
          <div class="chip-info-title-wrap">
            <div class="chip-info-name">${t(meta.nameKey)}</div>
            <span class="chip-info-badge">
              ${t(getChipKindTranslationKey(def.kind))} • ${t('chip.gradeLabel')} ${def.grade}
            </span>
          </div>
        </div>
        <div class="chip-info-desc">${promptText}</div>
        <div class="chip-info-stats">
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('shop.slotUpgradeCostLabel')} (G${currentGrade} → G${targetGrade})</span>
            <span class="chip-info-stat-val">${slotUpgradeCost} ${t('credits.short')}</span>
          </div>
          ${chipCostRow}
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('shop.totalCostLabel')}</span>
            <span class="chip-info-stat-val">
              <span class="chip-info-upgrade-price${canConfirm ? '' : ' is-unaffordable'}">${totalPrice} ${t('credits.short')}${statusSuffix}</span>
            </span>
          </div>
        </div>
      </div>
      <div class="chip-info-footer">
        <button type="button" class="chip-info-upgrade-btn" id="btn-modal-upgrade-equip" ${canConfirm ? '' : 'disabled'}>
          ${confirmLabel} (${totalPrice} ${t('credits.short')})
        </button>
        <button type="button" class="chip-info-close-btn" id="btn-info-close">${t('confirm.cancel')}</button>
      </div>
    `;

    this.infoModalEl.querySelector('#btn-info-x')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl.querySelector('#btn-info-close')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl
      .querySelector('#btn-modal-upgrade-equip')
      ?.addEventListener('click', () => {
        if (tierLocked || this.player.credits < totalPrice) {
          return;
        }
        const upgRes = upgradeBrainSlotToGrade(this.player, target, targetGrade);
        if (!upgRes.ok) {
          this.closeChipInfo();
          return;
        }
        if (needsBuy) {
          if (!buyChip(this.player, chipId)) {
            this.closeChipInfo();
            this.commitStateChange('upgrade_slot');
            return;
          }
          equipChipInSlot(this.player, target, chipId);
          this.callbacks.onPurchaseSfx?.();
          this.closeChipInfo();
          this.commitStateChange('buy_chip');
          return;
        }
        if (fromSlot) {
          moveOrSwapBrainChip(this.player, fromSlot, target);
        } else {
          equipChipInSlot(this.player, target, chipId);
        }
        this.callbacks.onUpgradeSfx?.();
        this.closeChipInfo();
        this.commitStateChange('upgrade_slot');
      });

    this.infoBackdropEl.hidden = false;
  }

  openSlotUpgradeModal(target: SlotAddress): void {
    const slotCfg = getLeafSlotConfig(this.player.brain, target);
    if (!slotCfg) return;

    this.openInfoState = { kind: 'slot', target };
    const info = getSlotUpgradeInfo(this.player.brain, target);
    const kindLabel = t(getChipKindTranslationKey(slotCfg.kind));
    const cellTitle =
      target.kind === 'movement'
        ? kindLabel
        : `${t('brain.cellLabel')} #${target.cellIndex + 1} • ${kindLabel}`;

    const slotGrade = getSocketGrade(slotCfg, target.socketIndex ?? 0);
    let bodyStats = `
      <div class="chip-info-stat-row">
        <span class="chip-info-stat-label">${t('brain.slotStatGrade')}</span>
        <span class="chip-info-stat-val">
          <span style="color:${getGradeColorVar(slotGrade)}">G${slotGrade}</span>
          ${info ? ` → <span style="color:${getGradeColorVar(info.nextGrade)}">G${info.nextGrade}</span>` : ` (${t('credits.max')})`}
        </span>
      </div>
      <div class="chip-info-stat-row">
        <span class="chip-info-stat-label">${t('brain.slotStatMaxChip')}</span>
        <span class="chip-info-stat-val">
          G${slotGrade}${info ? ` → G${info.nextGrade}` : ''}
        </span>
      </div>
    `;

    if (info && info.currentCooldownMult !== undefined && info.nextCooldownMult !== undefined) {
      bodyStats += `
        <div class="chip-info-stat-row">
          <span class="chip-info-stat-label">${t('brain.slotStatCooldown')}</span>
          <span class="chip-info-stat-val">×${info.currentCooldownMult.toFixed(2)} → ×${info.nextCooldownMult.toFixed(2)}</span>
        </div>
      `;
    }

    const canAfford = info !== null && this.player.credits >= info.price;
    const upgradeActionBtn = info
      ? `<button type="button" class="chip-info-upgrade-btn" id="btn-modal-slot-upgrade" ${canAfford ? '' : 'disabled'}>
           ${t('brain.slotUpgradeBtn')} (${info.price} ${t('credits.short')})
         </button>`
      : '';

    this.infoModalEl.innerHTML = `
      <div class="chip-info-header">
        <span class="drawer-title">${t('brain.slotUpgradeTitle')}</span>
        <button type="button" class="drawer-close-btn" id="btn-info-x" aria-label="${t('info.close')}">×</button>
      </div>
      <div class="chip-info-body">
        <div class="chip-info-name">${cellTitle}</div>
        <div class="chip-info-stats">${bodyStats}</div>
      </div>
      <div class="chip-info-footer">
        ${upgradeActionBtn}
        <button type="button" class="chip-info-close-btn" id="btn-info-close">${t('info.close')}</button>
      </div>
    `;

    this.infoModalEl.querySelector('#btn-info-x')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl.querySelector('#btn-info-close')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl
      .querySelector('#btn-modal-slot-upgrade')
      ?.addEventListener('click', () => {
        const res = upgradeBrainSlot(this.player, target);
        if (res.ok) {
          this.callbacks.onUpgradeSfx?.();
          this.commitStateChange('upgrade_slot');
          this.openSlotUpgradeModal(target);
        }
      });

    this.infoBackdropEl.hidden = false;
  }

  openChipInfo(chipId: string, source?: ChipSource): void {
    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    if (!def || !meta) return;

    this.openInfoState = { kind: 'chip', chipId, source };
    const unlocked = this.player.unlockedChipIds.includes(def.baseChipId ?? chipId);
    const cdRow =
      Math.abs(def.cooldownCost) > 1e-4
        ? `<div class="chip-info-stat-row">
             <span class="chip-info-stat-label">${t('info.cooldownCost')}</span>
             <span class="chip-info-stat-val">${
               def.cooldownCost > 0
                 ? def.kind === 'action'
                   ? `${def.cooldownCost.toFixed(2)}s`
                   : `+${def.cooldownCost.toFixed(2)}s`
                 : `${def.cooldownCost.toFixed(2)}s`
             }</span>
           </div>`
        : def.kind === 'modifier' &&
            typeof def.cooldownMult === 'number' &&
            def.cooldownMult < 1
          ? `<div class="chip-info-stat-row">
               <span class="chip-info-stat-label">${t('stat.cdMult')}</span>
               <span class="chip-info-stat-val">-${Math.round((1 - def.cooldownMult) * 100)}%</span>
             </div>`
          : '';

    const chanceRow =
      def.kind === 'condition'
        ? `<div class="chip-info-stat-row">
             <span class="chip-info-stat-label">${t('info.chanceMult')}</span>
             <span class="chip-info-stat-val">${Math.round(def.baseChance * 100)}%</span>
           </div>`
        : '';

    const unlockHint = !unlocked ? this.formatUnlockHint(chipId) : null;
    const unlockBlock = unlockHint
      ? `<div class="chip-info-unlock"><strong>${t('info.unlock')}:</strong> ${unlockHint}</div>`
      : '';

    const upgradeInfo = getChipUpgradeInfo(chipId);
    const diffs = upgradeInfo ? getChipUpgradeStatDiffs(chipId) : [];
    let upgradeBlock = '';
    if (this.player.onboarding.chipUpgradesUnlocked && upgradeInfo && diffs.length > 0) {
      const canTryUpgrade = Boolean(
        source &&
          (source.origin === 'brain' ||
            (source.origin === 'inventory' && getFreeChipCount(this.player, chipId) > 0)),
      );
      const fromSlot = source && source.origin === 'brain' ? source.slot : undefined;
      const slotCfg = fromSlot ? getLeafSlotConfig(this.player.brain, fromSlot) : null;
      const slotTooLow =
        canTryUpgrade &&
        slotCfg !== null &&
        getSocketGrade(slotCfg, fromSlot?.socketIndex ?? 0) < upgradeInfo.nextGrade;
      const maxAllowedGrade = getMaxAllowedGradeForTier(
        getHighestReachedTier(this.player.enemyLadder),
      );
      const tierLocked = upgradeInfo.nextGrade > maxAllowedGrade;
      const canAfford = this.player.credits >= upgradeInfo.price;
      const hasCopy = !canTryUpgrade
        ? false
        : fromSlot
          ? slotCfg?.chipIds[fromSlot.socketIndex ?? 0] === chipId
          : getFreeChipCount(this.player, chipId) > 0;
      const enabled = canTryUpgrade && hasCopy && !slotTooLow && !tierLocked && canAfford;

      const rightHeadMarkup = tierLocked
        ? `<span class="chip-info-upgrade-need">${t('brain.gradeLockedTier')} T${getRequiredTierForGrade(upgradeInfo.nextGrade)}</span>`
        : slotTooLow
          ? `<span class="chip-info-upgrade-need">${t('brain.slotUpgradeNeed')} G${upgradeInfo.nextGrade}</span>`
          : `<span class="chip-info-upgrade-price${canTryUpgrade && !canAfford ? ' is-unaffordable' : ''}">${upgradeInfo.price} ${t('credits.short')}</span>`;

      const diffsMarkup = diffs
        .map(
          (d) => `<div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t(d.labelKey)}</span>
            <span class="chip-info-stat-val">${d.currentText} → <span class="stat-next-val">${d.nextText}</span></span>
          </div>`,
        )
        .join('');

      if (canTryUpgrade) {
        upgradeBlock = `<button type="button" class="chip-info-upgrade-box is-actionable" id="btn-modal-chip-upgrade" ${enabled ? '' : 'disabled'}>
          <div class="chip-info-upgrade-head">
            <span>${t('info.nextGradeTitle')}: <strong style="color:${getGradeColorVar(upgradeInfo.nextGrade)}">G${upgradeInfo.nextGrade}</strong></span>
            ${rightHeadMarkup}
          </div>
          ${diffsMarkup}
        </button>`;
      } else {
        upgradeBlock = `<div class="chip-info-upgrade-box">
          <div class="chip-info-upgrade-head">
            <span>${t('info.nextGradeTitle')}: <strong style="color:${getGradeColorVar(upgradeInfo.nextGrade)}">G${upgradeInfo.nextGrade}</strong></span>
            ${rightHeadMarkup}
          </div>
          ${diffsMarkup}
        </div>`;
      }
    }

    this.infoModalEl.innerHTML = `
      <div class="chip-info-header">
        <span class="drawer-title">${t('info.title')}</span>
        <button type="button" class="drawer-close-btn" id="btn-info-x" aria-label="${t('info.close')}">×</button>
      </div>
      <div class="chip-info-body">
        <div class="chip-info-hero">
          <div class="chip-info-icon" data-grade="${def.grade}" data-chip-id="${chipId}">
            ${buildChipIconMarkup(chipId)}
          </div>
          <div class="chip-info-title-wrap">
            <div class="chip-info-name">${t(meta.nameKey)}</div>
            <span class="chip-info-badge">
              ${t(getChipKindTranslationKey(def.kind))} • ${t('chip.gradeLabel')} ${def.grade}
            </span>
          </div>
        </div>
        <div class="chip-info-stats">
          ${cdRow}
          ${chanceRow}
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('info.compatible')}</span>
            <span class="chip-info-stat-val">${t(meta.compatKey)}</span>
          </div>
        </div>
        <div class="chip-info-desc">${t(meta.detailDescKey)}</div>
        ${upgradeBlock}
        ${unlockBlock}
      </div>
    `;

    this.infoModalEl.querySelector('#btn-info-x')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl
      .querySelector('#btn-modal-chip-upgrade')
      ?.addEventListener('click', () => {
        if (!source || (source.origin !== 'brain' && source.origin !== 'inventory')) return;
        const fromSlot = source.origin === 'brain' ? source.slot : undefined;
        const res = upgradeChip(this.player, chipId, fromSlot);
        if (res.ok && res.nextChipId) {
          this.callbacks.onUpgradeSfx?.();
          this.commitStateChange('upgrade_chip');
          const nextSource: ChipSource =
            source.origin === 'brain'
              ? { origin: 'brain', chipId: res.nextChipId, slot: source.slot }
              : { origin: 'inventory', chipId: res.nextChipId };
          this.openChipInfo(res.nextChipId, nextSource);
        }
      });

    this.infoBackdropEl.hidden = false;
  }

  closeChipInfo(): void {
    this.openInfoState = null;
    this.infoBackdropEl.hidden = true;
  }

  flashTriggeredCell(info: BrainCellTriggerInfo): void {
    const handle = this.cellCards[info.cellIndex];
    if (!handle) return;

    handle.surgeStartMs = performance.now();
    handle.surgeDurationMs = clamp(info.cellCooldown * 300, 120, 220);
    handle.hadSurgeForCurrentCd = true;

    if (handle.flashTimer !== null) {
      window.clearTimeout(handle.flashTimer);
    }
    handle.cardEl.classList.remove('is-triggered');
    void handle.cardEl.offsetWidth;
    handle.cardEl.classList.add('is-triggered');
    handle.flashTimer = window.setTimeout(() => {
      handle.cardEl.classList.remove('is-triggered');
      handle.flashTimer = null;
    }, CHIP_ACTIVATION_FLASH_MS);

    const activatedIds = new Set<string>([
      ...info.conditionChipIds,
      info.actionChipId,
      ...info.modifierChipIds,
    ]);
    const tiles = handle.cardEl.querySelectorAll<HTMLElement>('.chip-tile[data-chip-id]');
    for (const tileEl of tiles) {
      const chipId = tileEl.dataset.chipId;
      if (!chipId || !activatedIds.has(chipId)) continue;
      const slotEl = tileEl.closest<HTMLElement>('.chip-slot');

      const prevTimer = handle.chipFlashTimers.get(tileEl);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
      }

      tileEl.classList.remove('is-chip-active');
      slotEl?.classList.remove('has-active-chip');
      void tileEl.offsetWidth;
      tileEl.classList.add('is-chip-active');
      slotEl?.classList.add('has-active-chip');

      const timer = window.setTimeout(() => {
        tileEl.classList.remove('is-chip-active');
        slotEl?.classList.remove('has-active-chip');
        handle.chipFlashTimers.delete(tileEl);
      }, CHIP_ACTIVATION_FLASH_MS);
      handle.chipFlashTimers.set(tileEl, timer);
    }
  }

  private updateOnboardingArrow(): void {
    const ob = this.player.onboarding;
    const shouldShow =
      ob.brainUnlocked &&
      !ob.firstChipEquipped &&
      this.rightOpen &&
      this.rightTab === 'inventory';

    if (!shouldShow) {
      if (!this.onboardingArrowSvg.hasAttribute('hidden')) {
        this.onboardingArrowSvg.setAttribute('hidden', '');
        this.onboardingArrowSvg.innerHTML = '';
        for (const el of this.slotElements.values()) {
          el.classList.remove('is-onboarding-target');
        }
      }
      return;
    }

    const fromTile = this.inventoryGrid.querySelector<HTMLElement>(
      `.chip-tile[data-chip-id="${ChipId.ModEnergySiphon}"]`,
    );
    if (!fromTile) {
      this.onboardingArrowSvg.setAttribute('hidden', '');
      return;
    }

    const brainTabVisible = this.brainOpen && this.leftTab === 'brain';
    let targetEl: HTMLElement | null = null;
    for (const [slotKey, slotEl] of this.slotElements) {
      const addr = decodeSlotAddress(slotKey);
      const isModTarget =
        addr !== null &&
        addr.kind === 'modifier' &&
        canEquipChipInSlot(this.player.brain, addr, ChipId.ModEnergySiphon);
      slotEl.classList.toggle('is-onboarding-target', brainTabVisible && isModTarget);
      if (brainTabVisible && isModTarget) {
        // Prefer cell 3 (Jab) or the first compatible empty modifier slot
        if (addr.cellIndex === 3 || !targetEl) {
          targetEl = slotEl;
        }
      }
    }

    if (!brainTabVisible) {
      targetEl =
        this.brainOpen && getUiTheme() !== 'analog' ? this.tabBrainBtn : this.navBrainBtn;
    }

    if (!targetEl) {
      this.onboardingArrowSvg.setAttribute('hidden', '');
      return;
    }

    const fromRect = fromTile.getBoundingClientRect();
    const toRect = targetEl.getBoundingClientRect();
    if (fromRect.width === 0 || toRect.width === 0) {
      this.onboardingArrowSvg.setAttribute('hidden', '');
      return;
    }

    const startX = fromRect.left;
    const startY = fromRect.top + fromRect.height * 0.5;
    const endX = toRect.right + 4;
    const endY = toRect.top + toRect.height * 0.5;
    const dx = Math.max(80, Math.abs(startX - endX) * 0.45);
    const cp1X = startX - dx;
    const cp1Y = startY - 36;
    const cp2X = endX + dx;
    const cp2Y = endY + 24;
    const pathD = `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${cp1X.toFixed(1)} ${cp1Y.toFixed(1)}, ${cp2X.toFixed(1)} ${cp2Y.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;

    const dim = this.drag?.active ? ' is-dimmed' : '';
    this.onboardingArrowSvg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    this.onboardingArrowSvg.innerHTML = `
      <defs>
        <marker id="onboarding-arrowhead" markerWidth="10" markerHeight="10" refX="7" refY="5" orient="auto">
          <path d="M 1 1 L 8 5 L 1 9" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </marker>
      </defs>
      <path class="onboarding-arrow-glow${dim}" d="${pathD}" />
      <path class="onboarding-arrow-dash${dim}" d="${pathD}" marker-end="url(#onboarding-arrowhead)" />
    `;
    this.onboardingArrowSvg.removeAttribute('hidden');
  }

  updateRuntimes(runtimes: readonly CellRuntimeSnapshot[]): void {
    this.updateOnboardingArrow();

    if (!this.brainOpen || this.leftTab !== 'brain') return;
    const now = performance.now();

    for (let i = 0; i < this.cellCards.length; i++) {
      const handle = this.cellCards[i];
      const rt = runtimes[i];

      let anyCondReady = false;
      for (let s = 0; s < handle.conditionTiles.length; s++) {
        const tileEl = handle.conditionTiles[s];
        if (!tileEl) continue;
        const ready = rt?.conditionSocketReady[s] === true;
        if (ready) anyCondReady = true;
        if (handle.conditionReadyCache[s] !== ready) {
          handle.conditionReadyCache[s] = ready;
          tileEl.classList.toggle('is-cond-ready', ready);
        }
      }
      if (handle.lastAnyCondReady !== anyCondReady) {
        handle.lastAnyCondReady = anyCondReady;
        handle.cardEl.classList.toggle('has-cond-ready', anyCondReady);
      }

      if (handle.surgeStartMs !== null) {
        const elapsed = now - handle.surgeStartMs;
        if (elapsed < handle.surgeDurationMs) {
          const rawP = clamp(elapsed / handle.surgeDurationMs, 0, 1);
          const easedP = 1 - (1 - rawP) * (1 - rawP);
          const pctStr = `${(easedP * 100).toFixed(1)}%`;
          handle.cardEl.classList.add('is-surging');
          if (handle.lastOnCd) {
            handle.lastOnCd = false;
            handle.cardEl.classList.remove('is-on-cooldown');
          }
          handle.surgeHeadEl.style.left = pctStr;
          if (handle.lastCdWidth !== pctStr) {
            handle.lastCdWidth = pctStr;
            handle.cdEl.style.width = pctStr;
          }
          continue;
        }
        handle.surgeStartMs = null;
        handle.cardEl.classList.remove('is-surging');
      }

      if (!rt || rt.cooldownRemaining <= 0.001 || rt.cooldownTotal <= 0) {
        handle.hadSurgeForCurrentCd = false;
        if (handle.lastOnCd) {
          handle.lastOnCd = false;
          handle.cardEl.classList.remove('is-on-cooldown');
        }
        if (handle.lastCdWidth !== '0%') {
          handle.lastCdWidth = '0%';
          handle.cdEl.style.width = '0%';
        }
      } else {
        const surgeSec = handle.hadSurgeForCurrentCd ? handle.surgeDurationMs / 1000 : 0;
        const wipeTotal = Math.max(0.05, rt.cooldownTotal - surgeSec);
        const ratio = clamp(rt.cooldownRemaining / wipeTotal, 0, 1);
        const pctStr = `${(ratio * 100).toFixed(1)}%`;
        if (!handle.lastOnCd) {
          handle.lastOnCd = true;
          handle.cardEl.classList.add('is-on-cooldown');
        }
        if (handle.lastCdWidth !== pctStr) {
          handle.lastCdWidth = pctStr;
          handle.cdEl.style.width = pctStr;
        }
      }
    }
  }
}
