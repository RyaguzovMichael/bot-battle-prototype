import type { AbilityType, SimEvent } from '../../types';

export interface BrainCellRoundStat {
  readonly triggers: number;
  readonly successes: number;
}

export interface BrainRoundStatsSnapshot {
  readonly hasCompletedRound: boolean;
  readonly byCellId: Readonly<Record<string, BrainCellRoundStat>>;
}

/**
 * Tracks how many times each Blue brain cell triggered and succeeded during
 * a round, and exposes the frozen snapshot of the previous completed round.
 *
 * Success definitions:
 * - jab / push: landed an unblocked `hit`
 * - block: actively blocked an enemy attack (`blocked_hit` where target === 'blue')
 * - dash: executed (`dash_start` where fighter === 'blue')
 * - activateGodMode: triggered `god_activate_start`
 *
 * Capped at 1 success per trigger so `successes <= triggers` always holds.
 */
export class BrainRoundStatsTracker {
  private current = new Map<string, { triggers: number; successes: number }>();
  private lastRound: Record<string, BrainCellRoundStat> = {};
  private hasCompletedRound = false;

  private activeCellId: string | null = null;
  private activeAbility: AbilityType | null = null;
  private activeIsGodMode = false;
  private activeSucceeded = false;

  private getOrCreateCurrent(cellId: string): { triggers: number; successes: number } {
    let entry = this.current.get(cellId);
    if (!entry) {
      entry = { triggers: 0, successes: 0 };
      this.current.set(cellId, entry);
    }
    return entry;
  }

  private markActiveSuccess(): void {
    if (!this.activeCellId || this.activeSucceeded) return;
    const entry = this.getOrCreateCurrent(this.activeCellId);
    entry.successes += 1;
    this.activeSucceeded = true;
  }

  private clearActiveTracking(): void {
    this.activeCellId = null;
    this.activeAbility = null;
    this.activeIsGodMode = false;
    this.activeSucceeded = false;
  }

  /**
   * Processes simulation events for a single tick and returns `true` if a round
   * ended and the last-round snapshot was updated.
   */
  ingestEvents(events: readonly SimEvent[], blueCurrentAction: AbilityType | null): boolean {
    let snapshotUpdated = false;

    for (const ev of events) {
      if (ev.type === 'brain_cell_triggered' && ev.fighter === 'blue') {
        const entry = this.getOrCreateCurrent(ev.cellId);
        entry.triggers += 1;
        this.activeCellId = ev.cellId;
        this.activeAbility = ev.ability;
        this.activeIsGodMode = Boolean(ev.activateGodMode);
        this.activeSucceeded = false;
      } else if (ev.type === 'hit' && ev.attacker === 'blue') {
        if (
          this.activeCellId &&
          !this.activeSucceeded &&
          (this.activeAbility === 'jab' || this.activeAbility === 'push') &&
          this.activeAbility === ev.ability
        ) {
          this.markActiveSuccess();
        }
      } else if (ev.type === 'blocked_hit' && ev.target === 'blue') {
        if (this.activeCellId && !this.activeSucceeded && this.activeAbility === 'block') {
          this.markActiveSuccess();
        }
      } else if (ev.type === 'dash_start' && ev.fighter === 'blue') {
        if (this.activeCellId && !this.activeSucceeded && this.activeAbility === 'dash') {
          this.markActiveSuccess();
        }
      } else if (ev.type === 'god_activate_start') {
        if (this.activeCellId && !this.activeSucceeded && this.activeIsGodMode) {
          this.markActiveSuccess();
        }
      } else if (ev.type === 'round_end') {
        const snap: Record<string, BrainCellRoundStat> = {};
        for (const [cellId, stat] of this.current.entries()) {
          snap[cellId] = { triggers: stat.triggers, successes: stat.successes };
        }
        this.lastRound = snap;
        this.hasCompletedRound = true;
        this.current.clear();
        this.clearActiveTracking();
        snapshotUpdated = true;
      }
    }

    // Once Blue finishes its current action, clear active tracking so a later manual
    // action in God Mode cannot be misattributed to an earlier brain cell trigger.
    if (blueCurrentAction === null && !this.activeIsGodMode) {
      this.clearActiveTracking();
    }

    return snapshotUpdated;
  }

  getLastRoundSnapshot(): BrainRoundStatsSnapshot {
    return {
      hasCompletedRound: this.hasCompletedRound,
      byCellId: this.lastRound,
    };
  }

  clearCurrentRound(): void {
    this.current.clear();
    this.clearActiveTracking();
  }

  resetAll(): void {
    this.current.clear();
    this.lastRound = {};
    this.hasCompletedRound = false;
    this.clearActiveTracking();
  }
}
