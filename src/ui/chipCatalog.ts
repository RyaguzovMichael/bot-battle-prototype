import { ABILITY_SPECS, ECONOMY_CONFIG } from '../config';
import { CHIP_REGISTRY, getBaseChipId, getBaseChipIds, getChipById } from '../sim/brain/chips';
import { getChipBuyPrice, getChipUpgradeInfo } from '../sim/brain/economy';
import { ChipId, type ChipDefinition, type LeafSlotKind } from '../sim/brain/types';
import { clamp } from '../types';
import type { TranslationKey } from './i18n';

export interface ChipUiMeta {
  readonly id: string;
  readonly nameKey: TranslationKey;
  readonly shortDescKey: TranslationKey;
  readonly detailDescKey: TranslationKey;
  readonly compatKey: TranslationKey;
  readonly unlockHintKey?: TranslationKey;
  readonly price: number;
  readonly svgInner: string;
}

export const CHIP_KIND_ORDER: readonly LeafSlotKind[] = [
  'movement',
  'condition',
  'action',
  'modifier',
];

const KIND_RANK: Record<LeafSlotKind, number> = {
  movement: 0,
  condition: 1,
  action: 2,
  modifier: 3,
};

const CATALOG_ORDER: readonly string[] = [
  ChipId.MoveDefault,
  ChipId.CondNearEdge,
  ChipId.CondEnemyWindup,
  ChipId.CondEnemyStunned,
  ChipId.CondEnemyInRange,
  ChipId.CondEnemyNotBlocking,
  ChipId.CondPrevCellOnCooldown,
  ChipId.CondGodReady,
  ChipId.ActDash,
  ChipId.ActBlock,
  ChipId.ActPush,
  ChipId.ActJab,
  ChipId.ActGodMode,
  ChipId.ModEnergySiphon,
];

const ORDER_RANK: Record<string, number> = Object.fromEntries(
  CATALOG_ORDER.map((id, idx) => [id, idx]),
);

const CHIP_META_MAP: Record<string, ChipUiMeta> = {
  [ChipId.MoveDefault]: {
    id: ChipId.MoveDefault,
    nameKey: 'chip.move_default.name',
    shortDescKey: 'chip.move_default.short',
    detailDescKey: 'chip.move_default.detail',
    compatKey: 'info.compat.movement',
    price: 0,
    svgInner:
      '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
  },
  [ChipId.CondNearEdge]: {
    id: ChipId.CondNearEdge,
    nameKey: 'chip.cond_near_edge.name',
    shortDescKey: 'chip.cond_near_edge.short',
    detailDescKey: 'chip.cond_near_edge.detail',
    compatKey: 'info.compat.condition',
    price: 0,
    svgInner:
      '<path d="M5 19a9.5 9.5 0 0 1 14 0" stroke-dasharray="2.5 2"/><path d="M12 5v8m0 0-3-3m3 3 3-3"/><circle cx="12" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
  },
  [ChipId.CondEnemyWindup]: {
    id: ChipId.CondEnemyWindup,
    nameKey: 'chip.cond_enemy_windup.name',
    shortDescKey: 'chip.cond_enemy_windup.short',
    detailDescKey: 'chip.cond_enemy_windup.detail',
    compatKey: 'info.compat.condition',
    price: 0,
    svgInner:
      '<path d="M12 4 3.5 19h17L12 4Z"/><line x1="12" y1="10" x2="12" y2="14"/><circle cx="12" cy="16.8" r="1" fill="currentColor" stroke="none"/>',
  },
  [ChipId.CondEnemyStunned]: {
    id: ChipId.CondEnemyStunned,
    nameKey: 'chip.cond_enemy_stunned.name',
    shortDescKey: 'chip.cond_enemy_stunned.short',
    detailDescKey: 'chip.cond_enemy_stunned.detail',
    compatKey: 'info.compat.condition',
    price: 0,
    svgInner:
      '<path d="M12 3l1.7 5.3L19 7l-3.6 4.2L20 15l-5.7.5L13 21l-2.6-5L5 17l3.2-4.6L4 8.5l5.5-.2L12 3Z"/>',
  },
  [ChipId.CondEnemyInRange]: {
    id: ChipId.CondEnemyInRange,
    nameKey: 'chip.cond_enemy_in_range.name',
    shortDescKey: 'chip.cond_enemy_in_range.short',
    detailDescKey: 'chip.cond_enemy_in_range.detail',
    compatKey: 'info.compat.condition',
    price: 0,
    svgInner:
      '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  },
  [ChipId.CondEnemyNotBlocking]: {
    id: ChipId.CondEnemyNotBlocking,
    nameKey: 'chip.cond_enemy_not_blocking.name',
    shortDescKey: 'chip.cond_enemy_not_blocking.short',
    detailDescKey: 'chip.cond_enemy_not_blocking.detail',
    compatKey: 'info.compat.condition',
    price: 0,
    svgInner:
      '<path d="M12 3 5 6v5.6c0 4.6 3 8.1 7 9.4 4-1.3 7-4.8 7-9.4V6l-7-3Z" opacity="0.5"/><path d="M4.5 4.5 19.5 19.5"/>',
  },
  [ChipId.CondPrevCellOnCooldown]: {
    id: ChipId.CondPrevCellOnCooldown,
    nameKey: 'chip.cond_prev_cell_on_cooldown.name',
    shortDescKey: 'chip.cond_prev_cell_on_cooldown.short',
    detailDescKey: 'chip.cond_prev_cell_on_cooldown.detail',
    compatKey: 'info.compat.conditionNonFirst',
    unlockHintKey: 'chip.cond_prev_cell_on_cooldown.unlock',
    price: 0,
    svgInner:
      '<rect x="6" y="3.5" width="12" height="5" rx="1.5"/><path d="M12 8.5v7m0 0-3-3m3 3 3-3"/><rect x="6" y="16.5" width="12" height="4" rx="1.5" opacity="0.65"/>',
  },
  [ChipId.CondGodReady]: {
    id: ChipId.CondGodReady,
    nameKey: 'chip.cond_god_ready.name',
    shortDescKey: 'chip.cond_god_ready.short',
    detailDescKey: 'chip.cond_god_ready.detail',
    compatKey: 'info.compat.condition',
    unlockHintKey: 'chip.cond_god_ready.unlock',
    price: 0,
    svgInner:
      '<rect x="6.5" y="5" width="11" height="15" rx="2"/><path d="M9.5 3h5"/><path d="M12.6 8.5 9.6 13h2.6l-.8 3.5 3-4.5h-2.6l.8-3.5Z"/>',
  },
  [ChipId.ActDash]: {
    id: ChipId.ActDash,
    nameKey: 'chip.act_dash.name',
    shortDescKey: 'chip.act_dash.short',
    detailDescKey: 'chip.act_dash.detail',
    compatKey: 'info.compat.action',
    price: 0,
    svgInner:
      '<path d="M4 12h13m0 0-4.5-4.5M17 12l-4.5 4.5M4 7h6M4 17h6"/>',
  },
  [ChipId.ActBlock]: {
    id: ChipId.ActBlock,
    nameKey: 'chip.act_block.name',
    shortDescKey: 'chip.act_block.short',
    detailDescKey: 'chip.act_block.detail',
    compatKey: 'info.compat.action',
    price: 0,
    svgInner:
      '<path d="M12 3 5 6v5.6c0 4.6 3 8.1 7 9.4 4-1.3 7-4.8 7-9.4V6l-7-3Z"/><path d="M12 7v10" opacity="0.55"/>',
  },
  [ChipId.ActPush]: {
    id: ChipId.ActPush,
    nameKey: 'chip.act_push.name',
    shortDescKey: 'chip.act_push.short',
    detailDescKey: 'chip.act_push.detail',
    compatKey: 'info.compat.action',
    price: 0,
    svgInner:
      '<path d="M4 12h9m0 0-3.5-3.5M13 12l-3.5 3.5"/><path d="M16 6.5c2.2 1.8 2.2 9.2 0 11"/><path d="M19 4.5c2.8 3 2.8 12 0 15" opacity="0.7"/>',
  },
  [ChipId.ActJab]: {
    id: ChipId.ActJab,
    nameKey: 'chip.act_jab.name',
    shortDescKey: 'chip.act_jab.short',
    detailDescKey: 'chip.act_jab.detail',
    compatKey: 'info.compat.action',
    price: 0,
    svgInner:
      '<path d="M4 15.5 13 9l-1.5-3.5L20 6l-2.5 8.2L15 11.5 6.5 18.5 4 15.5Z"/>',
  },
  [ChipId.ActGodMode]: {
    id: ChipId.ActGodMode,
    nameKey: 'chip.act_god_mode.name',
    shortDescKey: 'chip.act_god_mode.short',
    detailDescKey: 'chip.act_god_mode.detail',
    compatKey: 'info.compat.godModeAction',
    unlockHintKey: 'chip.act_god_mode.unlock',
    price: 0,
    svgInner:
      '<circle cx="12" cy="12" r="5.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/><path d="M12.5 9 10 12.4h2.2l-.7 2.6 2.5-3.4h-2.2l.7-2.6Z"/>',
  },
  [ChipId.ModEnergySiphon]: {
    id: ChipId.ModEnergySiphon,
    nameKey: 'chip.mod_energy_siphon.name',
    shortDescKey: 'chip.mod_energy_siphon.short',
    detailDescKey: 'chip.mod_energy_siphon.detail',
    compatKey: 'info.compat.energySiphon',
    unlockHintKey: 'chip.mod_energy_siphon.unlock',
    price: 0,
    svgInner:
      '<path d="M13.5 2.5 6.5 13h5l-1 8.5L17.5 11h-5l1-8.5Z"/>',
  },
};

export function getChipUiMeta(chipId: string): ChipUiMeta | null {
  const baseId = getBaseChipId(chipId);
  if (!Object.prototype.hasOwnProperty.call(CHIP_META_MAP, baseId)) {
    return null;
  }
  const baseMeta = CHIP_META_MAP[baseId];
  return {
    ...baseMeta,
    id: chipId,
    price: getChipBuyPrice(baseId),
  };
}

export function getChipKindTranslationKey(kind: LeafSlotKind): TranslationKey {
  if (kind === 'movement') return 'chip.kind.movement';
  if (kind === 'condition') return 'chip.kind.condition';
  if (kind === 'action') return 'chip.kind.action';
  return 'chip.kind.modifier';
}

export function getShopCategoryTranslationKey(kind: LeafSlotKind): TranslationKey {
  if (kind === 'movement') return 'shop.cat.movement';
  if (kind === 'condition') return 'shop.cat.condition';
  if (kind === 'action') return 'shop.cat.action';
  return 'shop.cat.modifier';
}

/**
 * Automatically sorts chip IDs by Type (movement -> condition -> action -> modifier),
 * then Grade (0 -> 1 -> 2 ...), then stable catalog order.
 */
export function sortChipIds(
  chipIds: readonly string[],
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): string[] {
  return [...chipIds].sort((a, b) => {
    const defA = getChipById(a, registry);
    const defB = getChipById(b, registry);
    if (!defA && !defB) return a.localeCompare(b);
    if (!defA) return 1;
    if (!defB) return -1;

    const kindDiff = KIND_RANK[defA.kind] - KIND_RANK[defB.kind];
    if (kindDiff !== 0) return kindDiff;

    const gradeDiff = defA.grade - defB.grade;
    if (gradeDiff !== 0) return gradeDiff;

    const orderA = ORDER_RANK[getBaseChipId(a, registry)] ?? Number.MAX_SAFE_INTEGER;
    const orderB = ORDER_RANK[getBaseChipId(b, registry)] ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;

    return a.localeCompare(b);
  });
}

export function getAllCatalogChipIds(
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): string[] {
  return sortChipIds(getBaseChipIds(registry), registry);
}

export function canUpgradeChip(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  return getChipUpgradeInfo(chipId, registry) !== null;
}

export interface ChipGradeStatDiff {
  readonly labelKey: TranslationKey;
  readonly currentText: string;
  readonly nextText: string;
}

function scaleAt(arr: readonly number[], grade: number): number {
  return arr[clamp(Math.floor(grade), 0, arr.length - 1)];
}

export function getChipUpgradeStatDiffs(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): ChipGradeStatDiff[] {
  const info = getChipUpgradeInfo(chipId, registry);
  if (!info) return [];
  const baseId = getBaseChipId(chipId, registry);
  const g0 = info.currentGrade;
  const g1 = info.nextGrade;
  const s = ECONOMY_CONFIG.chips.gradeScaling;
  const diffs: ChipGradeStatDiff[] = [];

  const pushIfChanged = (
    labelKey: TranslationKey,
    currentText: string,
    nextText: string,
  ): void => {
    if (currentText !== nextText) {
      diffs.push({ labelKey, currentText, nextText });
    }
  };

  if (baseId === ChipId.MoveDefault) {
    pushIfChanged(
      'stat.moveSpeed',
      `${Math.round(scaleAt(s.moveSpeedMult, g0) * 100)}%`,
      `${Math.round(scaleAt(s.moveSpeedMult, g1) * 100)}%`,
    );
    const baseEdge = s.moveEdgeDist[0] || 1;
    pushIfChanged(
      'stat.edgeSense',
      `${Math.round((scaleAt(s.moveEdgeDist, g0) / baseEdge) * 100)}%`,
      `${Math.round((scaleAt(s.moveEdgeDist, g1) / baseEdge) * 100)}%`,
    );
  } else if (baseId === ChipId.ActJab) {
    pushIfChanged(
      'stat.cooldown',
      `${(ABILITY_SPECS.jab.cooldown * scaleAt(s.jabCooldownMult, g0)).toFixed(2)}s`,
      `${(ABILITY_SPECS.jab.cooldown * scaleAt(s.jabCooldownMult, g1)).toFixed(2)}s`,
    );
    const baseReach = ABILITY_SPECS.jab.reach || 1;
    pushIfChanged(
      'stat.reach',
      `${Math.round(((baseReach + scaleAt(s.jabReachBonus, g0)) / baseReach) * 100)}%`,
      `${Math.round(((baseReach + scaleAt(s.jabReachBonus, g1)) / baseReach) * 100)}%`,
    );
    pushIfChanged(
      'stat.knockback',
      `${Math.round(ABILITY_SPECS.jab.knockback * scaleAt(s.jabKnockbackMult, g0))}`,
      `${Math.round(ABILITY_SPECS.jab.knockback * scaleAt(s.jabKnockbackMult, g1))}`,
    );
    pushIfChanged(
      'stat.damage',
      `${scaleAt(s.jabDamageByGrade, g0)}`,
      `${scaleAt(s.jabDamageByGrade, g1)}`,
    );
  } else if (baseId === ChipId.ActPush) {
    pushIfChanged(
      'stat.cooldown',
      `${(ABILITY_SPECS.push.cooldown * scaleAt(s.pushCooldownMult, g0)).toFixed(2)}s`,
      `${(ABILITY_SPECS.push.cooldown * scaleAt(s.pushCooldownMult, g1)).toFixed(2)}s`,
    );
    pushIfChanged(
      'stat.knockback',
      `${Math.round(ABILITY_SPECS.push.knockback * scaleAt(s.pushKnockbackMult, g0))}`,
      `${Math.round(ABILITY_SPECS.push.knockback * scaleAt(s.pushKnockbackMult, g1))}`,
    );
    pushIfChanged(
      'stat.blockedKb',
      `${Math.round(ABILITY_SPECS.push.blockedKnockback * scaleAt(s.pushBlockedKbMult, g0))}`,
      `${Math.round(ABILITY_SPECS.push.blockedKnockback * scaleAt(s.pushBlockedKbMult, g1))}`,
    );
  } else if (baseId === ChipId.ActBlock) {
    pushIfChanged(
      'stat.shieldDur',
      `${(ABILITY_SPECS.block.active * scaleAt(s.blockActiveMult, g0)).toFixed(2)}s`,
      `${(ABILITY_SPECS.block.active * scaleAt(s.blockActiveMult, g1)).toFixed(2)}s`,
    );
    pushIfChanged(
      'stat.cooldown',
      `${(ABILITY_SPECS.block.cooldown * scaleAt(s.blockCooldownMult, g0)).toFixed(2)}s`,
      `${(ABILITY_SPECS.block.cooldown * scaleAt(s.blockCooldownMult, g1)).toFixed(2)}s`,
    );
  } else if (baseId === ChipId.ActDash) {
    pushIfChanged(
      'stat.dashSpeed',
      `${Math.round((ABILITY_SPECS.dash.speed ?? 780) * scaleAt(s.dashSpeedMult, g0))}`,
      `${Math.round((ABILITY_SPECS.dash.speed ?? 780) * scaleAt(s.dashSpeedMult, g1))}`,
    );
    pushIfChanged(
      'stat.cooldown',
      `${(ABILITY_SPECS.dash.cooldown * scaleAt(s.dashCooldownMult, g0)).toFixed(2)}s`,
      `${(ABILITY_SPECS.dash.cooldown * scaleAt(s.dashCooldownMult, g1)).toFixed(2)}s`,
    );
  } else if (baseId === ChipId.ActGodMode) {
    pushIfChanged(
      'stat.cooldown',
      `${scaleAt(s.godModeCooldownByGrade, g0).toFixed(2)}s`,
      `${scaleAt(s.godModeCooldownByGrade, g1).toFixed(2)}s`,
    );
    pushIfChanged(
      'stat.blastKb',
      `${Math.round(scaleAt(s.godBlastKbMult, g0) * 100)}%`,
      `${Math.round(scaleAt(s.godBlastKbMult, g1) * 100)}%`,
    );
  } else if (baseId === ChipId.ModEnergySiphon) {
    pushIfChanged(
      'stat.energyGain',
      `×${scaleAt(s.energySiphonGainMult, g0).toFixed(2)}`,
      `×${scaleAt(s.energySiphonGainMult, g1).toFixed(2)}`,
    );
    pushIfChanged(
      'stat.cooldown',
      `+${scaleAt(s.energySiphonCdCost, g0).toFixed(2)}s`,
      `+${scaleAt(s.energySiphonCdCost, g1).toFixed(2)}s`,
    );
  } else {
    // Condition chips
    pushIfChanged(
      'stat.chance',
      `${Math.round(scaleAt(s.condBaseChance, g0) * 100)}%`,
      `${Math.round(scaleAt(s.condBaseChance, g1) * 100)}%`,
    );
    const curDef = getChipById(chipId, registry);
    const nextDef = getChipById(info.nextChipId, registry);
    if (curDef?.kind === 'condition' && nextDef?.kind === 'condition') {
      pushIfChanged(
        'stat.reroll',
        `${curDef.rerollCooldown.toFixed(2)}s`,
        `${nextDef.rerollCooldown.toFixed(2)}s`,
      );
    }
    if (baseId === ChipId.CondNearEdge) {
      const baseDist = s.condNearEdgeDist[0] || 1;
      pushIfChanged(
        'stat.edgeSense',
        `${Math.round((scaleAt(s.condNearEdgeDist, g0) / baseDist) * 100)}%`,
        `${Math.round((scaleAt(s.condNearEdgeDist, g1) / baseDist) * 100)}%`,
      );
    } else if (baseId === ChipId.CondEnemyWindup) {
      const baseDist = s.condWindupDist[0] || 1;
      pushIfChanged(
        'stat.range',
        `${Math.round((scaleAt(s.condWindupDist, g0) / baseDist) * 100)}%`,
        `${Math.round((scaleAt(s.condWindupDist, g1) / baseDist) * 100)}%`,
      );
      pushIfChanged(
        'stat.parryWindow',
        `${Math.round(scaleAt(s.condWindupWindowMult, g0) * 100)}%`,
        `${Math.round(scaleAt(s.condWindupWindowMult, g1) * 100)}%`,
      );
    } else if (baseId === ChipId.CondEnemyStunned) {
      pushIfChanged(
        'stat.minStun',
        `${scaleAt(s.condStunnedMinSec, g0).toFixed(2)}s`,
        `${scaleAt(s.condStunnedMinSec, g1).toFixed(2)}s`,
      );
      const baseDist = s.condStunnedDist[0] || 1;
      pushIfChanged(
        'stat.range',
        `${Math.round((scaleAt(s.condStunnedDist, g0) / baseDist) * 100)}%`,
        `${Math.round((scaleAt(s.condStunnedDist, g1) / baseDist) * 100)}%`,
      );
    } else if (baseId === ChipId.CondPrevCellOnCooldown) {
      pushIfChanged(
        'stat.cellCdBonus',
        `${scaleAt(s.condCascadeCdDelta, g0).toFixed(2)}s`,
        `${scaleAt(s.condCascadeCdDelta, g1).toFixed(2)}s`,
      );
    }
  }

  return diffs;
}

export function buildChipIconMarkup(chipId: string): string {
  const meta = getChipUiMeta(chipId);
  const inner =
    meta?.svgInner ??
    '<rect x="6" y="6" width="12" height="12" rx="2"/><circle cx="12" cy="12" r="2"/>';
  return `<svg class="chip-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
