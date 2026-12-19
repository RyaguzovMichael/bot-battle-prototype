import { ECONOMY_CONFIG } from '../../config';
import type { SimEvent, SimState } from '../../types';
import { CHIP_BASE_GRADES, getChipBaseGrade, getChipById } from './chips';
import { grantKillCredits } from './economy';
import {
  TIER_FOR_GRADE_1,
  TIER_FOR_GRADE_2,
  TIER_FOR_GRADE_3,
  getHighestReachedTier,
} from './enemies';
import {
  GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK,
  GOD_MODE_KILLS_FOR_ACT_UNLOCK,
  countEquippedChips,
} from './loadout';
import {
  AchievementId,
  ChipId,
  type KnownAchievementId,
  type OnboardingBannerId,
  type PlayerState,
} from './types';

export const SHOP_UNLOCK_CREDITS_THRESHOLD = 40;
export const ENEMY_INSPECT_LOSSES_THRESHOLD = 10;
export const LADDER_PANEL_WINS_THRESHOLD = 20;

export interface AchievementSpec {
  readonly id: KnownAchievementId;
  readonly rewardChipId: string | null;
  readonly requiredTier: number;
  readonly target: number;
  readonly alwaysGrantFreeCopy: boolean;
  readonly getProgress: (player: PlayerState) => number;
}

export interface UnlockedAchievementResult {
  readonly achievementId: KnownAchievementId;
  readonly rewardChipId: string | null;
  readonly grantedFreeCopy: boolean;
  readonly isFirstG1Drop: boolean;
}

export interface AchievementProgressDelta {
  readonly id: KnownAchievementId;
  readonly delta: number;
}

export interface ProcessSimEventsResult {
  readonly creditsEarned: number;
  readonly creditPopups: Array<{ x: number; y: number; amount: number }>;
  readonly unlockedAchievements: UnlockedAchievementResult[];
  readonly progressedAchievements: AchievementProgressDelta[];
}

export const ACHIEVEMENT_SPECS: readonly AchievementSpec[] = [
  // Tier 1 (G0)
  {
    id: AchievementId.FirstGodModeUsed,
    rewardChipId: ChipId.ModEnergySiphon,
    requiredTier: 1,
    target: 1,
    alwaysGrantFreeCopy: true,
    getProgress: (p) => (p.completedAchievements.includes(AchievementId.FirstGodModeUsed) ? 1 : 0),
  },
  {
    id: AchievementId.ReachTier5,
    rewardChipId: null,
    requiredTier: 1,
    target: TIER_FOR_GRADE_1,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => getHighestReachedTier(p.enemyLadder),
  },
  // Tier 5 (G1 achievements — hidden & non-accumulating until Tier 5 is reached)
  {
    id: AchievementId.PushHits10,
    rewardChipId: ChipId.ModHeavyImpact,
    requiredTier: TIER_FOR_GRADE_1,
    target: 3,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.pushHits,
  },
  {
    id: AchievementId.RingOuts3,
    rewardChipId: ChipId.CondEnemyNearEdge,
    requiredTier: TIER_FOR_GRADE_1,
    target: 1,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.ringOuts,
  },
  {
    id: AchievementId.Dashes12,
    rewardChipId: ChipId.CondEnemyFar,
    requiredTier: TIER_FOR_GRADE_1,
    target: 4,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.dashes,
  },
  {
    id: AchievementId.KoKills3,
    rewardChipId: ChipId.CondEnemyLowHp,
    requiredTier: TIER_FOR_GRADE_1,
    target: 8,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.koKills,
  },
  {
    id: AchievementId.RingOuts8,
    rewardChipId: ChipId.MoveSumo,
    requiredTier: TIER_FOR_GRADE_1,
    target: 3,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.ringOuts,
  },
  {
    id: AchievementId.SlotUpgraded1,
    rewardChipId: ChipId.ModOverclock,
    requiredTier: TIER_FOR_GRADE_1,
    target: 1,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.slotsUpgraded,
  },
  {
    id: AchievementId.GodModeActivations5,
    rewardChipId: ChipId.CondGodReady,
    requiredTier: TIER_FOR_GRADE_1,
    target: GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK,
    alwaysGrantFreeCopy: true,
    getProgress: (p) => p.stats.godModeActivations,
  },
  {
    id: AchievementId.Parries15,
    rewardChipId: ChipId.ModNanoPatch,
    requiredTier: TIER_FOR_GRADE_1,
    target: 7,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.parries,
  },
  {
    id: AchievementId.StunHits15,
    rewardChipId: ChipId.ModShockCapacitor,
    requiredTier: TIER_FOR_GRADE_1,
    target: 3,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.stunHits,
  },
  {
    id: AchievementId.BrainCells5,
    rewardChipId: ChipId.CondPrevCellOnCooldown,
    requiredTier: TIER_FOR_GRADE_1,
    target: 5,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.brain.cells.length,
  },
  {
    id: AchievementId.ReachTier10,
    rewardChipId: null,
    requiredTier: TIER_FOR_GRADE_1,
    target: TIER_FOR_GRADE_2,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => getHighestReachedTier(p.enemyLadder),
  },
  // Tier 10 (G2 achievements — hidden & non-accumulating until Tier 10 is reached)
  {
    id: AchievementId.JabHits15,
    rewardChipId: ChipId.ActQuickJab,
    requiredTier: TIER_FOR_GRADE_2,
    target: 30,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.jabHits,
  },
  {
    id: AchievementId.LowHpWin1,
    rewardChipId: ChipId.CondLowHp,
    requiredTier: TIER_FOR_GRADE_2,
    target: 4,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.lowHpWins,
  },
  {
    id: AchievementId.EnemyKills8,
    rewardChipId: ChipId.MoveBrawler,
    requiredTier: TIER_FOR_GRADE_2,
    target: 15,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.totalKills,
  },
  {
    id: AchievementId.BrainCells6,
    rewardChipId: ChipId.CondAlways,
    requiredTier: TIER_FOR_GRADE_2,
    target: 6,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.brain.cells.length,
  },
  {
    id: AchievementId.EnemyKills25,
    rewardChipId: ChipId.ActHeavySmash,
    requiredTier: TIER_FOR_GRADE_2,
    target: 45,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.totalKills,
  },
  {
    id: AchievementId.GodModeKills50,
    rewardChipId: ChipId.ActGodMode,
    requiredTier: TIER_FOR_GRADE_2,
    target: GOD_MODE_KILLS_FOR_ACT_UNLOCK,
    alwaysGrantFreeCopy: true,
    getProgress: (p) => p.stats.godModeKills,
  },
  {
    id: AchievementId.GodModeActivations10,
    rewardChipId: ChipId.ModGodResonance,
    requiredTier: TIER_FOR_GRADE_2,
    target: 6,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => p.stats.godModeActivations,
  },
  {
    id: AchievementId.ReachTier15,
    rewardChipId: null,
    requiredTier: TIER_FOR_GRADE_2,
    target: TIER_FOR_GRADE_3,
    alwaysGrantFreeCopy: false,
    getProgress: (p) => getHighestReachedTier(p.enemyLadder),
  },
];

export function isAchievementTierUnlocked(
  player: PlayerState,
  spec: AchievementSpec,
): boolean {
  return getHighestReachedTier(player.enemyLadder) >= spec.requiredTier;
}

export function isAchievementVisible(
  player: PlayerState,
  spec: AchievementSpec,
): boolean {
  return (
    player.completedAchievements.includes(spec.id) ||
    isAchievementTierUnlocked(player, spec)
  );
}

export function getAchievementSpecById(id: string): AchievementSpec | null {
  return ACHIEVEMENT_SPECS.find((s) => s.id === id) ?? null;
}

export function getAchievementSpecForChip(chipId: string): AchievementSpec | null {
  return ACHIEVEMENT_SPECS.find((s) => s.rewardChipId === chipId) ?? null;
}

function pushUnique(list: string[], value: string): void {
  if (!list.includes(value)) {
    list.push(value);
  }
}

export function queueOnboardingBanner(
  player: PlayerState,
  bannerId: OnboardingBannerId,
): void {
  if (
    player.onboarding.dismissedBanners.includes(bannerId) ||
    player.onboarding.pendingBanners.includes(bannerId)
  ) {
    return;
  }
  player.onboarding.pendingBanners.push(bannerId);
}

export function dismissOnboardingBanner(
  player: PlayerState,
  bannerId: OnboardingBannerId,
): boolean {
  const idx = player.onboarding.pendingBanners.indexOf(bannerId);
  if (idx === -1) return false;
  player.onboarding.pendingBanners.splice(idx, 1);
  if (!player.onboarding.dismissedBanners.includes(bannerId)) {
    player.onboarding.dismissedBanners.push(bannerId);
  }
  return true;
}

export function markInventoryChipSeen(player: PlayerState, chipId: string): boolean {
  const idx = player.onboarding.newInventoryChipIds.indexOf(chipId);
  if (idx === -1) return false;
  player.onboarding.newInventoryChipIds.splice(idx, 1);
  return true;
}

export function markShopChipSeen(player: PlayerState, chipId: string): boolean {
  const idx = player.onboarding.newShopChipIds.indexOf(chipId);
  if (idx === -1) return false;
  player.onboarding.newShopChipIds.splice(idx, 1);
  return true;
}

function completeAchievement(
  player: PlayerState,
  spec: AchievementSpec,
): UnlockedAchievementResult | null {
  if (player.completedAchievements.includes(spec.id)) {
    return null;
  }

  player.completedAchievements.push(spec.id);
  player.onboarding.achievementsUnlocked = true;

  const chipId = spec.rewardChipId;
  if (!chipId) {
    // Tier milestone achievement (ReachTier5 / ReachTier10 / ReachTier15)
    if (spec.id === AchievementId.ReachTier5 && !player.onboarding.slotUpgradesUnlocked) {
      player.onboarding.slotUpgradesUnlocked = true;
      queueOnboardingBanner(player, 'slot_upgrades');
    }
    return {
      achievementId: spec.id,
      rewardChipId: null,
      grantedFreeCopy: false,
      isFirstG1Drop: false,
    };
  }

  pushUnique(player.unlockedChipIds, chipId);

  const baseGrade = getChipBaseGrade(chipId);
  const isFirstG1Drop = baseGrade === 1 && !player.onboarding.firstG1GrantedFree;
  const grantFreeCopy = spec.alwaysGrantFreeCopy || isFirstG1Drop;

  if (grantFreeCopy) {
    player.inventory[chipId] = (player.inventory[chipId] ?? 0) + 1;
    pushUnique(player.onboarding.newInventoryChipIds, chipId);
    player.onboarding.inventoryAttentionPending = true;
    if (isFirstG1Drop) {
      player.onboarding.firstG1GrantedFree = true;
      if (!player.onboarding.slotUpgradesUnlocked) {
        player.onboarding.slotUpgradesUnlocked = true;
        queueOnboardingBanner(player, 'slot_upgrades');
      }
    }
  }

  // Show NEW badge in Shop for all non-onboarding-starter unlocked achievements
  if (spec.id !== AchievementId.FirstGodModeUsed) {
    pushUnique(player.onboarding.newShopChipIds, chipId);
  }

  const def = getChipById(chipId);
  if (def?.kind === 'movement' && !player.onboarding.movementUnlocked) {
    player.onboarding.movementUnlocked = true;
    queueOnboardingBanner(player, 'movement');
  }

  return {
    achievementId: spec.id,
    rewardChipId: chipId,
    grantedFreeCopy: grantFreeCopy,
    isFirstG1Drop,
  };
}

export function evaluateAchievements(player: PlayerState): UnlockedAchievementResult[] {
  const unlocked: UnlockedAchievementResult[] = [];
  for (const spec of ACHIEVEMENT_SPECS) {
    if (spec.id === AchievementId.FirstGodModeUsed) continue;
    if (player.completedAchievements.includes(spec.id)) continue;
    if (!isAchievementTierUnlocked(player, spec)) continue;
    if (spec.getProgress(player) >= spec.target) {
      const res = completeAchievement(player, spec);
      if (res) unlocked.push(res);
    }
  }
  return unlocked;
}

function countOwnedConditionChips(player: PlayerState): number {
  let total = 0;
  for (const [chipId, count] of Object.entries(player.inventory)) {
    const def = getChipById(chipId);
    if (def?.kind === 'condition') {
      total += count;
    }
  }
  return total;
}

function hasAnyOwnedChipOfMinGrade(player: PlayerState, minGrade: number): boolean {
  for (const [chipId, count] of Object.entries(player.inventory)) {
    if (count <= 0) continue;
    const def = getChipById(chipId);
    if (def && def.grade >= minGrade) {
      return true;
    }
  }
  return false;
}

function hasAnyBrainSocketOfMinGrade(player: PlayerState, minGrade: number): boolean {
  const checkSlot = (slot: { grade: number; socketGrades?: number[] }): boolean => {
    if (slot.grade >= minGrade) return true;
    return slot.socketGrades?.some((g) => g >= minGrade) ?? false;
  };
  if (checkSlot(player.brain.movementSlot)) return true;
  for (const cell of player.brain.cells) {
    if (
      checkSlot(cell.conditionSlot) ||
      checkSlot(cell.actionSlot) ||
      checkSlot(cell.modifierSlot)
    ) {
      return true;
    }
  }
  return false;
}

export type BrainOrEconomyMutationKind =
  | 'equip'
  | 'buy_chip'
  | 'upgrade_slot'
  | 'upgrade_chip'
  | 'buy_cell'
  | 'buy_socket';

export function syncOnboardingAfterBrainOrEconomyMutation(
  player: PlayerState,
  mutationKind?: BrainOrEconomyMutationKind,
): UnlockedAchievementResult[] {
  const ob = player.onboarding;

  if (!ob.firstChipEquipped) {
    const equipped = countEquippedChips(player.brain);
    if ((equipped[ChipId.ModEnergySiphon] ?? 0) >= 1) {
      ob.firstChipEquipped = true;
      ob.brainAttentionPending = false;
      if (!ob.shopUnlocked && player.credits >= SHOP_UNLOCK_CREDITS_THRESHOLD) {
        ob.shopUnlocked = true;
        ob.shopAttentionPending = true;
      }
    }
  }

  const unlocked = ob.firstChipEquipped ? evaluateAchievements(player) : [];

  if (ob.firstChipEquipped && ob.shopUnlocked) {
    if (!ob.multiSocketsUnlocked && countOwnedConditionChips(player) > 4) {
      ob.multiSocketsUnlocked = true;
      queueOnboardingBanner(player, 'multi_sockets');
    }

    if (
      !ob.cellReorderUnlocked &&
      player.stats.chipsBought >= 1 &&
      (mutationKind === 'equip' || player.stats.chipsBought >= 2)
    ) {
      ob.cellReorderUnlocked = true;
      queueOnboardingBanner(player, 'cell_reorder');
    }

    if (
      !ob.slotUpgradesUnlocked &&
      (ob.firstG1GrantedFree || hasAnyOwnedChipOfMinGrade(player, 1))
    ) {
      ob.slotUpgradesUnlocked = true;
      queueOnboardingBanner(player, 'slot_upgrades');
    }

    if (
      !ob.chipUpgradesUnlocked &&
      (mutationKind === 'upgrade_slot' || hasAnyBrainSocketOfMinGrade(player, 1))
    ) {
      ob.chipUpgradesUnlocked = true;
      queueOnboardingBanner(player, 'chip_upgrades');
    }

    const firstCellPrice = ECONOMY_CONFIG.brainCells.buyPrices[0] ?? 100;
    if (
      !ob.cellExpansionUnlocked &&
      player.credits >= firstCellPrice
    ) {
      ob.cellExpansionUnlocked = true;
      queueOnboardingBanner(player, 'cell_expansion');
    }
  }

  return unlocked;
}

export function processOnboardingAndAchievementsOnEvents(
  player: PlayerState,
  currState: SimState,
  events: readonly SimEvent[],
): ProcessSimEventsResult {
  let creditsEarned = 0;
  const creditPopups: Array<{ x: number; y: number; amount: number }> = [];
  const unlockedAchievements: UnlockedAchievementResult[] = [];
  const ob = player.onboarding;

  const highestTier = getHighestReachedTier(player.enemyLadder);
  const g1Active = highestTier >= TIER_FOR_GRADE_1;
  const g2Active = highestTier >= TIER_FOR_GRADE_2;

  const prevProgress = new Map<KnownAchievementId, number>();
  for (const spec of ACHIEVEMENT_SPECS) {
    if (
      !player.completedAchievements.includes(spec.id) &&
      isAchievementTierUnlocked(player, spec)
    ) {
      prevProgress.set(spec.id, Math.min(spec.target, spec.getProgress(player)));
    }
  }

  for (const ev of events) {
    if (ev.type === 'god_activate_start') {
      if (g1Active) {
        player.stats.godModeActivations =
          Math.max(0, Math.floor(player.stats.godModeActivations)) + 1;
      }
      if (ob.firstChipEquipped) {
        unlockedAchievements.push(...evaluateAchievements(player));
      }
    } else if (ev.type === 'god_mode_end') {
      const firstSpec = getAchievementSpecById(AchievementId.FirstGodModeUsed);
      if (firstSpec && !player.completedAchievements.includes(firstSpec.id)) {
        const res = completeAchievement(player, firstSpec);
        if (res) {
          unlockedAchievements.push(res);
        }
        ob.brainUnlocked = true;
        ob.achievementsUnlocked = true;
        ob.speedControlUnlocked = true;
        ob.brainAttentionPending = true;
        ob.inventoryAttentionPending = true;
        queueOnboardingBanner(player, 'chips_intro');
      }
    } else if (ev.type === 'enemy_destroyed') {
      if (!ob.brainUnlocked) continue;

      const earned = grantKillCredits(player, ev.cause, ev.inGodMode);
      if (earned > 0) {
        creditsEarned += earned;
        creditPopups.push({ x: ev.x, y: ev.y, amount: earned });
      }
      if (!ob.creditsUnlocked) {
        ob.creditsUnlocked = true;
      }

      if (!ob.firstChipEquipped) continue;

      if (g2Active) {
        player.stats.totalKills += 1;
        if (ev.inGodMode) {
          player.stats.godModeKills += 1;
        }
      }
      if (g1Active) {
        if (ev.cause === 'ring_out') {
          player.stats.ringOuts += 1;
        } else if (ev.cause === 'ko') {
          player.stats.koKills += 1;
        }
      }

      if (!ob.shopUnlocked && player.credits >= SHOP_UNLOCK_CREDITS_THRESHOLD) {
        ob.shopUnlocked = true;
        ob.achievementsUnlocked = true;
        ob.shopAttentionPending = true;
      }

      unlockedAchievements.push(...evaluateAchievements(player));

      const firstCellPrice = ECONOMY_CONFIG.brainCells.buyPrices[0] ?? 100;
      if (
        ob.shopUnlocked &&
        !ob.cellExpansionUnlocked &&
        player.credits >= firstCellPrice
      ) {
        ob.cellExpansionUnlocked = true;
        queueOnboardingBanner(player, 'cell_expansion');
      }
    } else if (ev.type === 'hit' && ev.attacker === 'blue') {
      if (!ob.firstChipEquipped) continue;
      if (ev.ability === 'jab' && g2Active) {
        player.stats.jabHits += 1;
      } else if (ev.ability === 'push' && g1Active) {
        player.stats.pushHits += 1;
      }
      if (ev.targetWasStunned && g1Active) {
        player.stats.stunHits += 1;
      }
      unlockedAchievements.push(...evaluateAchievements(player));
    } else if (ev.type === 'blocked_hit' && ev.target === 'blue') {
      if (!ob.firstChipEquipped || !g1Active) continue;
      player.stats.parries += 1;
      unlockedAchievements.push(...evaluateAchievements(player));
    } else if (ev.type === 'dash_start' && ev.fighter === 'blue') {
      if (!ob.firstChipEquipped || !g1Active) continue;
      player.stats.dashes += 1;
      unlockedAchievements.push(...evaluateAchievements(player));
    } else if (ev.type === 'round_end') {
      if (ev.winner === 'blue') {
        player.stats.roundWins = Math.max(0, Math.floor(player.stats.roundWins)) + 1;
        if (!ob.ladderPanelUnlocked && player.stats.roundWins >= LADDER_PANEL_WINS_THRESHOLD) {
          ob.ladderPanelUnlocked = true;
          ob.ladderAttentionPending = true;
        }
        if (ob.firstChipEquipped && g2Active && currState.blue.hp > 0 && currState.blue.hp <= 4) {
          player.stats.lowHpWins += 1;
          unlockedAchievements.push(...evaluateAchievements(player));
        }
      } else if (ev.winner === 'red') {
        player.stats.roundLosses = Math.max(0, Math.floor(player.stats.roundLosses)) + 1;
        if (!ob.enemyInspectUnlocked && player.stats.roundLosses >= ENEMY_INSPECT_LOSSES_THRESHOLD) {
          ob.enemyInspectUnlocked = true;
        }
      }
      if (ob.firstChipEquipped) {
        unlockedAchievements.push(...evaluateAchievements(player));
      }
    }
  }

  const progressedAchievements: AchievementProgressDelta[] = [];
  for (const [achId, before] of prevProgress) {
    const spec = getAchievementSpecById(achId);
    if (!spec) continue;
    const after = Math.min(spec.target, spec.getProgress(player));
    if (after > before) {
      progressedAchievements.push({ id: achId, delta: after - before });
    }
  }

  return {
    creditsEarned,
    creditPopups,
    unlockedAchievements,
    progressedAchievements,
  };
}

export function getPromotedLegacyChipRemap(): Record<string, string> {
  const remap: Record<string, string> = {};
  for (const [baseId, baseGrade] of Object.entries(CHIP_BASE_GRADES)) {
    for (let g = 1; g <= baseGrade; g++) {
      remap[`${baseId}_g${g}`] = baseId;
    }
  }
  return remap;
}
