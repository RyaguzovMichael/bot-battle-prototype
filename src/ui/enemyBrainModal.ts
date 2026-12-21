import { getChipById } from '../sim/brain/chips';
import {
  ENEMY_TIER_COUNT,
  LADDER_WINDOW_SIZE,
  type EnemyBotProfile,
} from '../sim/brain/enemies';
import { getSocketGrade } from '../sim/brain/slots';
import type { ChipSlotConfig, EnemyLadderState } from '../sim/brain/types';
import { buildChipIconMarkup, getChipKindTranslationKey, getChipUiMeta } from './chipCatalog';
import { onLocaleChange, t, type TranslationKey } from './i18n';
import { onUiThemeChange } from './uiTheme';

export class EnemyBrainModal {
  private readonly triggerBtn: HTMLButtonElement;
  private readonly triggerTierEl: HTMLElement;
  private readonly modalEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly tierBadgeEl: HTMLElement;
  private readonly strengthBadgeEl: HTMLElement;
  private readonly costBadgeEl: HTMLElement;
  private readonly ladderDotsEl: HTMLElement;
  private readonly moveContainerEl: HTMLElement;
  private readonly cellsContainerEl: HTMLElement;
  private readonly detailBoxEl: HTMLElement;

  private currentEnemy: EnemyBotProfile;
  private currentLadder: EnemyLadderState;
  private selectedChipId: string | null = null;
  private isOpen = false;
  private unlocked = false;

  constructor(
    initialEnemy: EnemyBotProfile,
    initialLadder: EnemyLadderState,
    initialUnlocked = false,
  ) {
    this.currentEnemy = initialEnemy;
    this.currentLadder = initialLadder;
    this.unlocked = initialUnlocked;

    this.triggerBtn = document.querySelector<HTMLButtonElement>('#btn-enemy-brain')!;
    this.triggerTierEl = document.querySelector<HTMLElement>('#enemy-brain-btn-label')!;
    this.modalEl = document.querySelector<HTMLElement>('#enemy-brain-modal')!;
    this.closeBtn = document.querySelector<HTMLButtonElement>('#btn-enemy-brain-close')!;
    this.tierBadgeEl = document.querySelector<HTMLElement>('#enemy-modal-tier')!;
    this.strengthBadgeEl = document.querySelector<HTMLElement>('#enemy-modal-strength')!;
    this.costBadgeEl = document.querySelector<HTMLElement>('#enemy-modal-cost')!;
    this.ladderDotsEl = document.querySelector<HTMLElement>('#enemy-modal-ladder')!;
    this.moveContainerEl = document.querySelector<HTMLElement>('#enemy-modal-movement')!;
    this.cellsContainerEl = document.querySelector<HTMLElement>('#enemy-modal-cells')!;
    this.detailBoxEl = document.querySelector<HTMLElement>('#enemy-modal-detail')!;

    this.triggerBtn.addEventListener('click', () => this.toggle());
    this.closeBtn.addEventListener('click', () => this.close());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) {
        this.close();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });

    onLocaleChange(() => {
      this.updateTriggerBadge();
      if (this.isOpen) {
        this.renderModal();
      }
    });

    onUiThemeChange(() => {
      if (this.isOpen) {
        this.renderModal();
      }
    });

    this.triggerBtn.hidden = !this.unlocked;
    this.updateTriggerBadge();
  }

  setUnlocked(unlocked: boolean): void {
    this.unlocked = unlocked;
    this.triggerBtn.hidden = !unlocked;
    if (!unlocked && this.isOpen) {
      this.close();
    }
  }

  setEnemy(enemy: EnemyBotProfile, ladder: EnemyLadderState): void {
    const enemyChanged = this.currentEnemy.id !== enemy.id;
    this.currentEnemy = enemy;
    this.currentLadder = ladder;
    if (enemyChanged) {
      this.selectedChipId = null;
    }
    this.updateTriggerBadge();
    if (this.isOpen) {
      this.renderModal();
    }
  }

  open(): void {
    if (!this.unlocked || this.isOpen) return;
    this.isOpen = true;
    this.modalEl.hidden = false;
    this.triggerBtn.setAttribute('aria-expanded', 'true');
    this.renderModal();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.modalEl.hidden = true;
    this.triggerBtn.setAttribute('aria-expanded', 'false');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private getStrengthLabel(strength: EnemyBotProfile['strength']): string {
    const key: TranslationKey =
      strength === 'weak'
        ? 'enemy.strength.weak'
        : strength === 'medium'
          ? 'enemy.strength.medium'
          : 'enemy.strength.strong';
    return t(key);
  }

  private updateTriggerBadge(): void {
    const e = this.currentEnemy;
    const strengthShort = this.getStrengthLabel(e.strength);
    this.triggerTierEl.textContent = `T${e.tier} · ${strengthShort} · ${e.cost} CR`;
    this.triggerBtn.dataset.strength = e.strength;
  }

  private createChipPill(chipId: string | null, socketGrade: number): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'enemy-chip-pill';

    if (!chipId) {
      btn.classList.add('is-empty');
      btn.disabled = true;
      btn.innerHTML = `<span class="enemy-chip-empty">—</span><span class="enemy-chip-grade">G${socketGrade}</span>`;
      return btn;
    }

    const def = getChipById(chipId);
    const meta = getChipUiMeta(chipId);
    const chipGrade = def?.grade ?? socketGrade;
    btn.classList.add(`kind-${def?.kind ?? 'action'}`);
    if (this.selectedChipId === chipId) {
      btn.classList.add('is-selected');
    }

    const icon = buildChipIconMarkup(chipId);
    const name = meta ? t(meta.nameKey) : chipId;
    btn.innerHTML = `
      <span class="enemy-chip-icon">${icon}</span>
      <span class="enemy-chip-name">${name}</span>
      <span class="enemy-chip-grade g-${chipGrade}">G${chipGrade}</span>
    `;
    btn.addEventListener('click', () => {
      this.selectedChipId = this.selectedChipId === chipId ? null : chipId;
      this.renderModal();
    });
    return btn;
  }

  private renderSlotColumn(slot: ChipSlotConfig): HTMLElement {
    const col = document.createElement('div');
    col.className = `enemy-slot-col kind-${slot.kind}`;

    if (slot.kind === 'condition' && slot.chipIds.length > 1) {
      const opBadge = document.createElement('span');
      opBadge.className = `enemy-op-badge is-${(slot.operator ?? 'AND').toLowerCase()}`;
      opBadge.textContent = slot.operator ?? 'AND';
      col.appendChild(opBadge);
    }

    const list = document.createElement('div');
    list.className = 'enemy-slot-chips';
    for (let i = 0; i < slot.chipIds.length; i++) {
      const grade = getSocketGrade(slot, i);
      list.appendChild(this.createChipPill(slot.chipIds[i], grade));
    }
    col.appendChild(list);
    return col;
  }

  private renderDetailBox(): void {
    if (!this.selectedChipId) {
      this.detailBoxEl.innerHTML = `<span class="enemy-detail-hint">${t('enemy.chipHint')}</span>`;
      return;
    }
    const def = getChipById(this.selectedChipId);
    const meta = getChipUiMeta(this.selectedChipId);
    const kindLabel = def ? t(getChipKindTranslationKey(def.kind)) : '';
    const grade = def?.grade ?? 0;
    const title = meta ? t(meta.nameKey) : this.selectedChipId;
    const desc = meta ? t(meta.detailDescKey) : '';
    this.detailBoxEl.innerHTML = `
      <div class="enemy-detail-head">
        <span class="enemy-detail-name">${title}</span>
        <span class="enemy-detail-meta">${kindLabel} · G${grade}</span>
      </div>
      <div class="enemy-detail-desc">${desc}</div>
    `;
  }

  private renderModal(): void {
    const e = this.currentEnemy;
    this.tierBadgeEl.textContent = `${t('enemy.tierLabel')} ${e.tier}/${ENEMY_TIER_COUNT}`;
    this.strengthBadgeEl.textContent = this.getStrengthLabel(e.strength);
    this.strengthBadgeEl.className = `enemy-meta-badge is-${e.strength}`;
    this.costBadgeEl.textContent = `${e.cost} CR`;

    // Render recent win/loss dots toward next promotion
    this.ladderDotsEl.innerHTML = '';
    const recent = this.currentLadder.recentResults;
    for (let i = 0; i < LADDER_WINDOW_SIZE; i++) {
      const dot = document.createElement('span');
      const r = recent[i];
      dot.className = `enemy-ladder-dot ${r === 'W' ? 'is-win' : r === 'L' ? 'is-loss' : 'is-pending'}`;
      dot.textContent = r ?? '·';
      this.ladderDotsEl.appendChild(dot);
    }

    // Movement slot
    this.moveContainerEl.innerHTML = '';
    const moveChip = e.loadout.movementSlot.chipIds[0];
    const moveGrade = getSocketGrade(e.loadout.movementSlot, 0);
    this.moveContainerEl.appendChild(this.createChipPill(moveChip, moveGrade));

    // Cells
    this.cellsContainerEl.innerHTML = '';
    e.loadout.cells.forEach((cell, idx) => {
      const card = document.createElement('div');
      card.className = 'enemy-cell-card';

      const idxEl = document.createElement('div');
      idxEl.className = 'enemy-cell-index';
      idxEl.textContent = `#${idx + 1}`;
      card.appendChild(idxEl);

      card.appendChild(this.renderSlotColumn(cell.conditionSlot));
      card.appendChild(this.renderSlotColumn(cell.actionSlot));
      card.appendChild(this.renderSlotColumn(cell.modifierSlot));

      this.cellsContainerEl.appendChild(card);
    });

    this.renderDetailBox();
  }
}
