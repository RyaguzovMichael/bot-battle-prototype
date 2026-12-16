import type { ViewportInsets } from '../render/camera';
import { getChipById } from '../sim/brain/chips';
import {
  buyChip,
  canEquipChipInSlot,
  canMoveChipBetweenSlots,
  countEquippedChips,
  equipChipInSlot,
  getFreeChipCount,
  isSameSlotAddress,
  moveOrSwapBrainChip,
  reorderBrainCell,
  sellChip,
  toggleCellConditionOperator,
} from '../sim/brain/loadout';
import type {
  BrainCellConfig,
  BrainCellTriggerInfo,
  CellRuntimeSnapshot,
  ChipSlotConfig,
  LeafSlotKind,
  PlayerState,
  SlotAddress,
} from '../sim/brain/types';
import { clamp } from '../types';
import {
  CHIP_KIND_ORDER,
  buildChipIconMarkup,
  canUpgradeChip,
  getAllCatalogChipIds,
  getChipKindTranslationKey,
  getChipUiMeta,
  getShopCategoryTranslationKey,
  sortChipIds,
} from './chipCatalog';
import { onLocaleChange, t } from './i18n';

export type RightDrawerTab = 'inventory' | 'shop';

type ChipSource =
  | { origin: 'inventory'; chipId: string }
  | { origin: 'brain'; chipId: string; slot: SlotAddress }
  | { origin: 'shop'; chipId: string };

interface ActiveSelection {
  origin: 'inventory' | 'brain';
  chipId: string;
  slot?: SlotAddress;
}

interface PendingDrag {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  source: ActiveSelection;
  tileEl: HTMLElement;
  active: boolean;
}

interface CellCardHandle {
  entryEl: HTMLElement;
  cardEl: HTMLElement;
  cdEl: HTMLElement;
  surgeHeadEl: HTMLElement;
  conditionTiles: (HTMLElement | null)[];
  surgeStartMs: number | null;
  surgeDurationMs: number;
  hadSurgeForCurrentCd: boolean;
  flashTimer: number | null;
  chipFlashTimers: Map<HTMLElement, number>;
}

interface PendingCellReorder {
  pointerId: number;
  fromIndex: number;
  targetIndex: number;
  entryEl: HTMLElement;
}

export interface BrainUiCallbacks {
  onStateChanged: () => void;
  onLayoutInsetsChanged: (insets: ViewportInsets) => void;
}

const DRAG_THRESHOLD_PX = 6;
const DOUBLE_TAP_WINDOW_MS = 320;
const CHIP_ACTIVATION_FLASH_MS = 300;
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

export class BrainUi {
  private readonly player: PlayerState;
  private readonly callbacks: BrainUiCallbacks;

  private readonly navBrainBtn: HTMLButtonElement;
  private readonly navInventoryBtn: HTMLButtonElement;
  private readonly navShopBtn: HTMLButtonElement;
  private readonly navInventoryBadge: HTMLElement;

  private readonly brainDrawer: HTMLElement;
  private readonly brainMovementWrap: HTMLElement;
  private readonly brainCellsList: HTMLElement;

  private readonly rightDrawer: HTMLElement;
  private readonly tabInventoryBtn: HTMLButtonElement;
  private readonly tabShopBtn: HTMLButtonElement;
  private readonly inventoryPanel: HTMLElement;
  private readonly inventoryUnequipHint: HTMLElement;
  private readonly inventoryGrid: HTMLElement;
  private readonly shopPanel: HTMLElement;
  private readonly shopCatalog: HTMLElement;

  private readonly tooltipEl: HTMLElement;
  private readonly contextMenuEl: HTMLElement;
  private readonly dragGhostEl: HTMLElement;
  private readonly infoBackdropEl: HTMLElement;
  private readonly infoModalEl: HTMLElement;

  private brainOpen = false;
  private rightOpen = false;
  private activeRightTab: RightDrawerTab = 'inventory';
  private isMobile = false;
  private hasNewInventoryChip = false;

  private cellCards: CellCardHandle[] = [];
  private slotElements = new Map<string, HTMLElement>();

  private selection: ActiveSelection | null = null;
  private drag: PendingDrag | null = null;
  private cellReorder: PendingCellReorder | null = null;
  private currentDragOverEl: HTMLElement | null = null;
  private lastTapKey: string | null = null;
  private lastTapTime = 0;
  private openInfoChipId: string | null = null;

  constructor(player: PlayerState, callbacks: BrainUiCallbacks) {
    this.player = player;
    this.callbacks = callbacks;

    this.navBrainBtn = this.q('#nav-btn-brain') as HTMLButtonElement;
    this.navInventoryBtn = this.q('#nav-btn-inventory') as HTMLButtonElement;
    this.navShopBtn = this.q('#nav-btn-shop') as HTMLButtonElement;
    this.navInventoryBadge = this.q('#nav-inventory-badge');

    this.brainDrawer = this.q('#brain-drawer');
    this.brainMovementWrap = this.q('#brain-movement-slot');
    this.brainCellsList = this.q('#brain-cells-list');

    this.rightDrawer = this.q('#right-drawer');
    this.tabInventoryBtn = this.q('#tab-btn-inventory') as HTMLButtonElement;
    this.tabShopBtn = this.q('#tab-btn-shop') as HTMLButtonElement;
    this.inventoryPanel = this.q('#inventory-panel');
    this.inventoryUnequipHint = this.q('#inventory-unequip-hint');
    this.inventoryGrid = this.q('#inventory-grid');
    this.shopPanel = this.q('#shop-panel');
    this.shopCatalog = this.q('#shop-catalog');

    this.tooltipEl = this.q('#chip-tooltip');
    this.contextMenuEl = this.q('#chip-context-menu');
    this.dragGhostEl = this.q('#chip-drag-ghost');
    this.infoBackdropEl = this.q('#chip-info-backdrop');
    this.infoModalEl = this.q('#chip-info-modal');

    this.bindStaticEvents();
    onLocaleChange(() => {
      this.renderAll();
      if (this.openInfoChipId) {
        this.openChipInfo(this.openInfoChipId);
      }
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
      this.setBrainOpen(!this.brainOpen);
    });

    this.navInventoryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.rightOpen && this.activeRightTab === 'inventory') {
        this.setRightDrawer(false);
      } else {
        this.setRightDrawer(true, 'inventory');
      }
    });

    this.navShopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.rightOpen && this.activeRightTab === 'shop') {
        this.setRightDrawer(false);
      } else {
        this.setRightDrawer(true, 'shop');
      }
    });

    this.q('#btn-close-brain').addEventListener('click', (e) => {
      e.stopPropagation();
      this.setBrainOpen(false);
    });

    this.q('#btn-close-right').addEventListener('click', (e) => {
      e.stopPropagation();
      this.setRightDrawer(false);
    });

    this.tabInventoryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setRightDrawer(true, 'inventory');
    });

    this.tabShopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setRightDrawer(true, 'shop');
    });

    // Click empty area of Inventory panel to unequip currently selected Brain chip
    this.inventoryPanel.addEventListener('click', (e) => {
      if (!this.selection || this.selection.origin !== 'brain' || !this.selection.slot) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('.chip-tile')) return;
      if (equipChipInSlot(this.player, this.selection.slot, null)) {
        this.clearSelection();
        this.commitStateChange();
      }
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
        } else if (this.selection) {
          this.clearSelection();
        }
      }
    });
  }

  setMobileMode(isMobile: boolean): void {
    this.isMobile = isMobile;
    this.syncVisibilityAndInsets();
  }

  handleResize(): void {
    this.syncVisibilityAndInsets();
  }

  notifyInventoryUpdated(highlightNewBadge = false): void {
    if (highlightNewBadge && !(this.rightOpen && this.activeRightTab === 'inventory')) {
      this.hasNewInventoryChip = true;
      this.navInventoryBadge.hidden = false;
    }
    this.renderAll();
  }

  resetUiState(): void {
    this.selection = null;
    this.hasNewInventoryChip = false;
    this.navInventoryBadge.hidden = true;
    this.hideTooltip();
    this.hideContextMenu();
    this.closeChipInfo();
    this.renderAll();
  }

  setBrainOpen(open: boolean): void {
    if (this.brainOpen === open) return;
    this.brainOpen = open;
    this.hideContextMenu();
    this.hideTooltip();
    if (!open && this.selection?.origin === 'brain') {
      this.clearSelection();
    }
    this.syncVisibilityAndInsets();
  }

  setRightDrawer(open: boolean, tab?: RightDrawerTab): void {
    const nextTab = tab ?? this.activeRightTab;
    const changed = this.rightOpen !== open || this.activeRightTab !== nextTab;
    this.rightOpen = open;
    this.activeRightTab = nextTab;

    if (open && nextTab === 'inventory') {
      this.hasNewInventoryChip = false;
      this.navInventoryBadge.hidden = true;
    }

    if (!open && this.selection?.origin === 'inventory') {
      this.clearSelection();
    }

    if (changed) {
      this.hideContextMenu();
      this.hideTooltip();
      this.syncVisibilityAndInsets();
    }
  }

  private syncVisibilityAndInsets(): void {
    this.brainDrawer.hidden = !this.brainOpen;
    this.rightDrawer.hidden = !this.rightOpen;

    this.inventoryPanel.hidden = this.activeRightTab !== 'inventory';
    this.shopPanel.hidden = this.activeRightTab !== 'shop';

    this.navBrainBtn.classList.toggle('is-active', this.brainOpen);
    this.navBrainBtn.setAttribute('aria-pressed', this.brainOpen ? 'true' : 'false');

    const invActive = this.rightOpen && this.activeRightTab === 'inventory';
    const shopActive = this.rightOpen && this.activeRightTab === 'shop';

    this.navInventoryBtn.classList.toggle('is-active', invActive);
    this.navInventoryBtn.setAttribute('aria-pressed', invActive ? 'true' : 'false');

    this.navShopBtn.classList.toggle('is-active', shopActive);
    this.navShopBtn.setAttribute('aria-pressed', shopActive ? 'true' : 'false');

    this.tabInventoryBtn.classList.toggle('is-active', this.activeRightTab === 'inventory');
    this.tabInventoryBtn.setAttribute(
      'aria-selected',
      this.activeRightTab === 'inventory' ? 'true' : 'false',
    );
    this.tabShopBtn.classList.toggle('is-active', this.activeRightTab === 'shop');
    this.tabShopBtn.setAttribute(
      'aria-selected',
      this.activeRightTab === 'shop' ? 'true' : 'false',
    );

    this.navInventoryBadge.hidden = !this.hasNewInventoryChip;

    // Measure live panel rects and notify camera so panels never cover the arena
    const insets: ViewportInsets = { top: 0, right: 0, bottom: 0, left: 0 };

    if (this.isMobile) {
      let rightH = 0;
      if (this.brainOpen) {
        const rect = this.brainDrawer.getBoundingClientRect();
        insets.top = Math.max(0, Math.ceil(rect.bottom + 6));
      }
      if (this.rightOpen) {
        const rect = this.rightDrawer.getBoundingClientRect();
        rightH = Math.max(0, Math.ceil(window.innerHeight - rect.top));
        insets.bottom = rightH + 8;
      }
      document.documentElement.classList.toggle('has-right-drawer', this.rightOpen);
      document.documentElement.style.setProperty('--right-drawer-mobile-h', `${rightH}px`);
      document.documentElement.style.setProperty('--left-drawer-inset', '0px');
      document.documentElement.style.setProperty('--right-drawer-inset', '0px');
    } else {
      let leftInset = 0;
      let rightInset = 0;
      if (this.brainOpen) {
        const rect = this.brainDrawer.getBoundingClientRect();
        leftInset = Math.max(0, Math.ceil(rect.right + 10));
      }
      if (this.rightOpen) {
        const rect = this.rightDrawer.getBoundingClientRect();
        rightInset = Math.max(0, Math.ceil(window.innerWidth - rect.left + 10));
      }
      if (this.brainOpen || this.rightOpen) {
        insets.left = Math.max(leftInset, 82);
        insets.right = rightInset;
      }
      document.documentElement.classList.toggle('has-right-drawer', this.rightOpen);
      document.documentElement.style.setProperty('--left-drawer-inset', `${leftInset}px`);
      document.documentElement.style.setProperty('--right-drawer-inset', `${rightInset}px`);
      document.documentElement.style.setProperty('--right-drawer-mobile-h', '0px');
    }

    this.callbacks.onLayoutInsetsChanged(insets);
  }

  private commitStateChange(): void {
    this.renderAll();
    this.callbacks.onStateChanged();
  }

  renderAll(): void {
    this.renderBrain();
    this.renderInventory();
    this.renderShop();
    this.updateTargetHighlights();
  }

  private renderBrain(): void {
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

    this.brainMovementWrap.innerHTML = '';
    const moveSlotEl = this.createBrainSocketEl(
      { kind: 'movement', socketIndex: 0 },
      this.player.brain.movementSlot,
      0,
    );
    this.brainMovementWrap.append(moveSlotEl);

    this.brainCellsList.innerHTML = '';
    const totalCells = this.player.brain.cells.length;
    this.player.brain.cells.forEach((cell, cellIndex) => {
      const card = this.createBrainCellCard(cell, cellIndex, totalCells);
      this.brainCellsList.append(card.entryEl);
      this.cellCards.push(card);
    });
  }

  private createBrainCellCard(
    cell: BrainCellConfig,
    cellIndex: number,
    totalCells: number,
  ): CellCardHandle {
    const entryEl = document.createElement('div');
    entryEl.className = 'brain-cell-entry';
    entryEl.dataset.cellIndex = String(cellIndex);

    const cardEl = document.createElement('div');
    cardEl.className = 'brain-cell-card';
    const hasMultiSlots =
      cell.conditionSlot.chipIds.length > 1 || cell.modifierSlot.chipIds.length > 1;
    if (hasMultiSlots) {
      cardEl.classList.add('has-multi-slots');
    }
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

    // Conditions group (supports 1..N sockets + AND/OR toggle when >= 2)
    const condGroup = document.createElement('div');
    condGroup.className = 'brain-slot-group';
    const conditionTiles: (HTMLElement | null)[] = [];
    cell.conditionSlot.chipIds.forEach((_, socketIndex) => {
      if (socketIndex > 0) {
        const opBtn = document.createElement('button');
        opBtn.type = 'button';
        opBtn.className = 'cell-operator-btn';
        opBtn.textContent = cell.conditionSlot.operator ?? 'AND';
        opBtn.title = t('brain.operatorTitle');
        opBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (toggleCellConditionOperator(this.player, cellIndex)) {
            this.commitStateChange();
          }
        });
        condGroup.append(opBtn);
      }
      const socketEl = this.createBrainSocketEl(
        { kind: 'condition', cellIndex, socketIndex },
        cell.conditionSlot,
        socketIndex,
      );
      conditionTiles.push(socketEl.querySelector<HTMLElement>('.chip-tile'));
      condGroup.append(socketEl);
    });

    // Action group
    const actGroup = document.createElement('div');
    actGroup.className = 'brain-slot-group';
    cell.actionSlot.chipIds.forEach((_, socketIndex) => {
      actGroup.append(
        this.createBrainSocketEl(
          { kind: 'action', cellIndex, socketIndex },
          cell.actionSlot,
          socketIndex,
        ),
      );
    });

    // Modifier group (supports 1..N sockets)
    const modGroup = document.createElement('div');
    modGroup.className = 'brain-slot-group';
    cell.modifierSlot.chipIds.forEach((_, socketIndex) => {
      modGroup.append(
        this.createBrainSocketEl(
          { kind: 'modifier', cellIndex, socketIndex },
          cell.modifierSlot,
          socketIndex,
        ),
      );
    });

    rowEl.append(condGroup, actGroup, modGroup);
    cardEl.append(cdEl, surgeEl, rowEl);

    // Right-side priority reorder rail: Up button, Drag grip handle, Down button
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
        this.clearSelection();
        this.commitStateChange();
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
      this.clearSelection();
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
        this.clearSelection();
        this.commitStateChange();
      }
    });

    reorderRail.append(upBtn, dragHandle, downBtn);
    entryEl.append(cardEl, reorderRail);

    return {
      entryEl,
      cardEl,
      cdEl,
      surgeHeadEl,
      conditionTiles,
      surgeStartMs: null,
      surgeDurationMs: 180,
      hadSurgeForCurrentCd: false,
      flashTimer: null,
      chipFlashTimers: new Map(),
    };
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
    slotEl.dataset.slotGrade = String(slotConfig.grade);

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
      if (
        this.selection?.origin === 'brain' &&
        this.selection.slot &&
        isSameSlotAddress(this.selection.slot, addr)
      ) {
        tileEl.classList.add('is-selected');
      }
      slotEl.append(tileEl);
    }

    // Clicking an empty brain slot while a chip is selected equips/moves it there
    slotEl.addEventListener('click', (e) => {
      if (chipId) return;
      e.stopPropagation();
      if (this.selection) {
        this.tryPlaceSelectionIntoSlot(addr);
      }
    });

    this.slotElements.set(slotKey, slotEl);
    return slotEl;
  }

  private renderInventory(): void {
    this.inventoryGrid.innerHTML = '';

    const freeIds: string[] = [];
    for (const chipId of Object.keys(this.player.inventory)) {
      if (getFreeChipCount(this.player, chipId) > 0) {
        freeIds.push(chipId);
      }
    }
    const sortedIds = sortChipIds(freeIds);

    for (const chipId of sortedIds) {
      const freeCount = getFreeChipCount(this.player, chipId);
      const slotEl = document.createElement('div');
      slotEl.className = 'chip-slot';

      const tileEl = this.createChipTileEl(chipId, { origin: 'inventory', chipId });
      if (this.selection?.origin === 'inventory' && this.selection.chipId === chipId) {
        tileEl.classList.add('is-selected');
      }

      const countBadge = document.createElement('span');
      countBadge.className = 'chip-count-badge';
      countBadge.textContent = `x${freeCount}`;
      tileEl.append(countBadge);

      slotEl.append(tileEl);
      this.inventoryGrid.append(slotEl);
    }

    // Fill out clean recessed grid squares (minimum 16 on desktop, 10 on mobile, always full rows)
    const cols = this.isMobile ? 5 : 4;
    const minSlots = this.isMobile ? 10 : 16;
    const totalSlots = Math.max(minSlots, Math.ceil(sortedIds.length / cols) * cols);
    for (let i = sortedIds.length; i < totalSlots; i++) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'chip-slot is-empty';
      this.inventoryGrid.append(emptyEl);
    }
  }

  private renderShop(): void {
    this.shopCatalog.innerHTML = '';
    const allChipIds = getAllCatalogChipIds();
    const unlockedSet = new Set(this.player.unlockedChipIds);

    for (const kind of CHIP_KIND_ORDER) {
      const idsInKind = allChipIds.filter((id) => getChipById(id)?.kind === kind);
      if (idsInKind.length === 0) continue;

      const sectionEl = document.createElement('section');
      sectionEl.className = 'shop-section';

      const titleEl = document.createElement('div');
      titleEl.className = 'shop-section-title';
      titleEl.textContent = t(getShopCategoryTranslationKey(kind));

      const gridEl = document.createElement('div');
      gridEl.className = 'shop-grid';

      for (const chipId of idsInKind) {
        const unlocked = unlockedSet.has(chipId);
        const ownedTotal = this.player.inventory[chipId] ?? 0;
        const meta = getChipUiMeta(chipId);

        const cardEl = document.createElement('div');
        cardEl.className = 'shop-item-card';
        if (!unlocked) cardEl.classList.add('is-locked');

        const slotEl = document.createElement('div');
        slotEl.className = 'chip-slot';

        const tileEl = this.createChipTileEl(chipId, { origin: 'shop', chipId }, !unlocked);
        if (ownedTotal > 0) {
          const ownedBadge = document.createElement('span');
          ownedBadge.className = 'shop-owned-badge';
          ownedBadge.textContent = `x${ownedTotal}`;
          tileEl.append(ownedBadge);
        }
        if (!unlocked) {
          const lockBadge = document.createElement('span');
          lockBadge.className = 'shop-lock-badge';
          lockBadge.innerHTML = LOCK_ICON_SVG;
          tileEl.append(lockBadge);
        }

        const priceEl = document.createElement('span');
        priceEl.className = 'shop-price-tag';
        priceEl.textContent = unlocked
          ? String(meta?.price ?? 0)
          : t('shop.locked');

        slotEl.append(tileEl);
        cardEl.append(slotEl, priceEl);
        gridEl.append(cardEl);
      }

      sectionEl.append(titleEl, gridEl);
      this.shopCatalog.append(sectionEl);
    }
  }

  private createChipTileEl(
    chipId: string,
    source: ChipSource,
    locked = false,
  ): HTMLElement {
    const def = getChipById(chipId);
    const grade = def?.grade ?? 0;

    const tileEl = document.createElement('div');
    tileEl.className = 'chip-tile';
    if (locked) tileEl.classList.add('is-locked');
    tileEl.dataset.chipId = chipId;
    tileEl.dataset.grade = String(grade);
    tileEl.innerHTML = buildChipIconMarkup(chipId);

    if (source.origin === 'brain' && source.slot.kind === 'condition') {
      const chevronsWrap = document.createElement('div');
      chevronsWrap.className = 'chip-ready-chevrons';
      chevronsWrap.setAttribute('aria-hidden', 'true');
      chevronsWrap.innerHTML = `<div class="chip-ready-chevrons-track">${READY_CHEVRONS_UNIT_SVG}${READY_CHEVRONS_UNIT_SVG}</div>`;
      tileEl.append(chevronsWrap);
    }

    // Desktop hover tooltip
    tileEl.addEventListener('pointerenter', (e) => {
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

    // Right-click opens context menu everywhere
    tileEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.hideTooltip();
      this.openContextMenu(source, locked, e.clientX, e.clientY);
    });

    if (source.origin === 'shop') {
      tileEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hideTooltip();
        const rect = tileEl.getBoundingClientRect();
        this.openContextMenu(source, locked, rect.right + 6, rect.top);
      });
      return tileEl;
    }

    // Pointer down for Drag & Drop + 2-Click + Mobile Double-Tap
    tileEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      this.hideContextMenu();
      this.drag = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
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

    // Convert gap index [0..N] to final cell index after removing fromIndex
    const targetIndex =
      insertSlot > fromIndex ? insertSlot - 1 : insertSlot;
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
        this.commitStateChange();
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

    // Tap / Click (not a drag)
    const tapKey =
      finished.source.origin === 'brain' && finished.source.slot
        ? `brain:${encodeSlotAddress(finished.source.slot)}`
        : `inv:${finished.source.chipId}`;
    const now = performance.now();
    const isTouch = finished.pointerType === 'touch' || finished.pointerType === 'pen';

    if (isTouch && this.lastTapKey === tapKey && now - this.lastTapTime <= DOUBLE_TAP_WINDOW_MS) {
      this.lastTapKey = null;
      this.lastTapTime = 0;
      this.clearSelection();
      const ctxSource: ChipSource =
        finished.source.origin === 'brain' && finished.source.slot
          ? { origin: 'brain', chipId: finished.source.chipId, slot: finished.source.slot }
          : { origin: 'inventory', chipId: finished.source.chipId };
      this.openContextMenu(ctxSource, false, e.clientX, e.clientY);
      return;
    }

    this.lastTapKey = tapKey;
    this.lastTapTime = now;
    this.handleChipClick(finished.source);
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

  private handleChipClick(clicked: ActiveSelection): void {
    // If clicking an occupied brain slot while another chip is selected, try placing/swapping first
    if (this.selection && clicked.origin === 'brain' && clicked.slot) {
      const sameBrainSlot =
        this.selection.origin === 'brain' &&
        this.selection.slot !== undefined &&
        isSameSlotAddress(this.selection.slot, clicked.slot);
      if (sameBrainSlot) {
        this.clearSelection();
        return;
      }
      if (this.tryPlaceSelectionIntoSlot(clicked.slot)) {
        return;
      }
    }

    // Toggle off if clicking the same inventory chip again
    if (
      this.selection &&
      this.selection.origin === 'inventory' &&
      clicked.origin === 'inventory' &&
      this.selection.chipId === clicked.chipId
    ) {
      this.clearSelection();
      return;
    }

    // Select the newly clicked chip
    this.selection = clicked;
    this.renderAll();
  }

  private tryPlaceSelectionIntoSlot(targetAddr: SlotAddress): boolean {
    if (!this.selection) return false;
    const moved = this.applyChipTransferToSlot(this.selection, targetAddr);
    if (moved) {
      this.clearSelection();
      this.commitStateChange();
    }
    return moved;
  }

  private applyChipTransferToSlot(source: ActiveSelection, targetAddr: SlotAddress): boolean {
    if (source.origin === 'inventory') {
      return equipChipInSlot(this.player, targetAddr, source.chipId);
    }
    if (source.origin === 'brain' && source.slot) {
      return moveOrSwapBrainChip(this.player, source.slot, targetAddr);
    }
    return false;
  }

  private canTransferToSlot(source: ActiveSelection, targetAddr: SlotAddress): boolean {
    if (source.origin === 'inventory') {
      return (
        getFreeChipCount(this.player, source.chipId) > 0 &&
        canEquipChipInSlot(this.player.brain, targetAddr, source.chipId)
      );
    }
    if (source.origin === 'brain' && source.slot) {
      return canMoveChipBetweenSlots(this.player.brain, source.slot, targetAddr);
    }
    return false;
  }

  private completeDropAtPoint(source: ActiveSelection, x: number, y: number): void {
    const els = document.elementsFromPoint(x, y);

    for (const el of els) {
      const slotEl = (el as HTMLElement).closest?.<HTMLElement>('.brain-slot[data-slot-key]');
      if (slotEl?.dataset.slotKey) {
        const addr = decodeSlotAddress(slotEl.dataset.slotKey);
        if (addr && this.applyChipTransferToSlot(source, addr)) {
          this.clearSelection();
          this.commitStateChange();
        }
        return;
      }
    }

    // Dropping a Brain chip onto the Inventory panel unequips it
    if (source.origin === 'brain' && source.slot) {
      const overInventory = els.some(
        (el) => el === this.inventoryPanel || this.inventoryPanel.contains(el),
      );
      if (overInventory && equipChipInSlot(this.player, source.slot, null)) {
        this.clearSelection();
        this.commitStateChange();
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
      const overInv = els.some(
        (el) => el === this.inventoryPanel || this.inventoryPanel.contains(el),
      );
      if (overInv) {
        nextHover = this.inventoryPanel;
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

  private clearSelection(): void {
    if (!this.selection) return;
    this.selection = null;
    this.renderAll();
  }

  private updateTargetHighlights(): void {
    const activeSource = this.drag?.active ? this.drag.source : this.selection;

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

  private showTooltip(chipId: string, locked: boolean, x: number, y: number): void {
    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    if (!def || !meta) return;

    const lockLine =
      locked && meta.unlockHintKey
        ? `<div class="chip-tooltip-lock">${t(meta.unlockHintKey)}</div>`
        : '';

    this.tooltipEl.innerHTML = `
      <div class="chip-tooltip-head">
        <span class="chip-tooltip-dot" style="background:${getGradeColorVar(def.grade)}"></span>
        <span class="chip-tooltip-name">${t(meta.nameKey)}</span>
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

  private openContextMenu(
    source: ChipSource,
    locked: boolean,
    x: number,
    y: number,
  ): void {
    this.contextMenuEl.innerHTML = '';

    const addAction = (
      label: string,
      onClick: () => void,
      options?: { disabled?: boolean; tag?: string; danger?: boolean },
    ): void => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-menu-btn';
      if (options?.danger) btn.classList.add('is-danger');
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
      const meta = getChipUiMeta(source.chipId);
      const price = meta?.price ?? 0;
      addAction(
        `${t('ctx.buy')} (${price})`,
        () => {
          if (buyChip(this.player, source.chipId)) {
            this.commitStateChange();
          }
        },
        {
          disabled: locked,
          tag: locked ? t('shop.locked') : undefined,
        },
      );
      addAction(t('ctx.info'), () => this.openChipInfo(source.chipId));
    } else {
      const upgradable = canUpgradeChip(source.chipId);
      addAction(
        t('ctx.upgrade'),
        () => {
          // Reserved for future chip grade upgrades
        },
        {
          disabled: !upgradable,
          tag: upgradable ? undefined : t('ctx.upgradeSoon'),
        },
      );

      if (source.origin === 'brain') {
        addAction(t('ctx.unequip'), () => {
          if (equipChipInSlot(this.player, source.slot, null)) {
            this.clearSelection();
            this.commitStateChange();
          }
        });
      }

      addAction(
        t('ctx.sell'),
        () => {
          const fromSlot = source.origin === 'brain' ? source.slot : undefined;
          if (sellChip(this.player, source.chipId, fromSlot)) {
            this.clearSelection();
            this.commitStateChange();
          }
        },
        { danger: true },
      );

      addAction(t('ctx.info'), () => this.openChipInfo(source.chipId));
    }

    this.contextMenuEl.hidden = false;
    const rect = this.contextMenuEl.getBoundingClientRect();
    const pos = clampPopupPosition(x, y, rect.width || 150, rect.height || 120);
    this.contextMenuEl.style.left = `${pos.left}px`;
    this.contextMenuEl.style.top = `${pos.top}px`;
  }

  private hideContextMenu(): void {
    this.contextMenuEl.hidden = true;
  }

  openChipInfo(chipId: string): void {
    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    if (!def || !meta) return;

    this.openInfoChipId = chipId;
    const unlocked = this.player.unlockedChipIds.includes(chipId);
    const ownedTotal = this.player.inventory[chipId] ?? 0;
    const equippedCount = countEquippedChips(this.player.brain)[chipId] ?? 0;
    const cdText =
      def.cooldownCost > 0
        ? def.kind === 'action'
          ? `${def.cooldownCost.toFixed(2)}s`
          : `+${def.cooldownCost.toFixed(2)}s`
        : '0.00s';

    const chanceRow =
      def.chanceMultiplier !== undefined && Math.abs(def.chanceMultiplier - 1) > 1e-4
        ? `<div class="chip-info-stat-row">
             <span class="chip-info-stat-label">${t('info.chanceMult')}</span>
             <span class="chip-info-stat-val">×${def.chanceMultiplier}</span>
           </div>`
        : '';

    const unlockBlock =
      !unlocked && meta.unlockHintKey
        ? `<div class="chip-info-unlock"><strong>${t('info.unlock')}:</strong> ${t(meta.unlockHintKey)}</div>`
        : '';

    this.infoModalEl.innerHTML = `
      <div class="chip-info-header">
        <span class="drawer-title">${t('info.title')}</span>
        <button type="button" class="drawer-close-btn" id="btn-info-x" aria-label="${t('info.close')}">×</button>
      </div>
      <div class="chip-info-body">
        <div class="chip-info-hero">
          <div class="chip-info-icon" data-grade="${def.grade}">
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
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('info.cooldownCost')}</span>
            <span class="chip-info-stat-val">${cdText}</span>
          </div>
          ${chanceRow}
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('info.compatible')}</span>
            <span class="chip-info-stat-val">${t(meta.compatKey)}</span>
          </div>
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('info.owned')}</span>
            <span class="chip-info-stat-val">${ownedTotal}</span>
          </div>
          <div class="chip-info-stat-row">
            <span class="chip-info-stat-label">${t('info.equipped')}</span>
            <span class="chip-info-stat-val">${equippedCount}</span>
          </div>
        </div>
        <div class="chip-info-desc">${t(meta.detailDescKey)}</div>
        ${unlockBlock}
      </div>
      <div class="chip-info-footer">
        <button type="button" class="chip-info-close-btn" id="btn-info-close">${t('info.close')}</button>
      </div>
    `;

    this.infoModalEl.querySelector('#btn-info-x')?.addEventListener('click', () => {
      this.closeChipInfo();
    });
    this.infoModalEl.querySelector('#btn-info-close')?.addEventListener('click', () => {
      this.closeChipInfo();
    });

    this.infoBackdropEl.hidden = false;
  }

  closeChipInfo(): void {
    this.openInfoChipId = null;
    this.infoBackdropEl.hidden = true;
  }

  flashTriggeredCell(info: BrainCellTriggerInfo): void {
    const handle = this.cellCards[info.cellIndex];
    if (!handle) return;

    // Launch left-to-right >>> chevron surge across the whole cell before right-to-left cooldown wipe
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

    // Light up every activated chip in this cell for 0.3s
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

  updateRuntimes(runtimes: readonly CellRuntimeSnapshot[]): void {
    if (!this.brainOpen) return;
    const now = performance.now();

    for (let i = 0; i < this.cellCards.length; i++) {
      const handle = this.cellCards[i];
      const rt = runtimes[i];

      // 1. Update per-socket condition readiness (>>> chevrons), independent of CD or cell priority
      for (let s = 0; s < handle.conditionTiles.length; s++) {
        const tileEl = handle.conditionTiles[s];
        if (!tileEl) continue;
        const ready = rt?.conditionSocketReady[s] === true;
        tileEl.classList.toggle('is-cond-ready', ready);
      }

      // 2. Phase A: Left-to-right >>> chevron surge deactivating the cell behind it
      if (handle.surgeStartMs !== null) {
        const elapsed = now - handle.surgeStartMs;
        if (elapsed < handle.surgeDurationMs) {
          const rawP = clamp(elapsed / handle.surgeDurationMs, 0, 1);
          const easedP = 1 - (1 - rawP) * (1 - rawP);
          handle.cardEl.classList.add('is-surging');
          handle.cardEl.classList.remove('is-on-cooldown');
          handle.surgeHeadEl.style.left = `${(easedP * 100).toFixed(1)}%`;
          handle.cdEl.style.width = `${(easedP * 100).toFixed(1)}%`;
          continue;
        }
        handle.surgeStartMs = null;
        handle.cardEl.classList.remove('is-surging');
      }

      // 3. Phase B: Right-to-left cooldown wipe erasing the gray deactivation veil
      if (!rt || rt.cooldownRemaining <= 0.001 || rt.cooldownTotal <= 0) {
        handle.hadSurgeForCurrentCd = false;
        handle.cardEl.classList.remove('is-on-cooldown');
        handle.cdEl.style.width = '0%';
      } else {
        const surgeSec = handle.hadSurgeForCurrentCd ? handle.surgeDurationMs / 1000 : 0;
        const wipeTotal = Math.max(0.05, rt.cooldownTotal - surgeSec);
        const ratio = clamp(rt.cooldownRemaining / wipeTotal, 0, 1);
        handle.cardEl.classList.add('is-on-cooldown');
        handle.cdEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      }
    }
  }
}
