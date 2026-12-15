import { GOD_ACTIVATION_DURATION, MAX_ENERGY, SIM_DT } from '../src/config';
import { stepSim } from '../src/sim/match';
import type { ControlCommand, SimEvent, SimState } from '../src/types';

export function idleCmd(lookAngle = 0): ControlCommand {
  return { moveX: 0, moveY: 0, lookAngle, ability: null };
}

export function groundFighters(state: SimState): void {
  state.blue.dropTimer = 0;
  state.red.dropTimer = 0;
}

export function positionCloseForDuel(state: SimState, dist = 52): void {
  groundFighters(state);
  state.blue.x = -dist * 0.5;
  state.blue.y = 0;
  state.blue.vx = 0;
  state.blue.vy = 0;
  state.blue.hitstun = 0;
  state.blue.lookAngle = 0;
  state.red.x = dist * 0.5;
  state.red.y = 0;
  state.red.vx = 0;
  state.red.vy = 0;
  state.red.hitstun = 0;
  state.red.lookAngle = Math.PI;
}

export function stepTicks(
  state: SimState,
  ticks: number,
  getBlueCmd: (tickIndex: number) => ControlCommand,
  getRedCmd: (tickIndex: number) => ControlCommand,
): SimEvent[] {
  const allEvents: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const tickEvents: SimEvent[] = [];
    stepSim(state, getBlueCmd(i), getRedCmd(i), tickEvents);
    allEvents.push(...tickEvents);
  }
  return allEvents;
}

export function activateGodModeImmediately(state: SimState): SimEvent[] {
  groundFighters(state);
  state.energy = MAX_ENERGY;
  const freezeTicks = Math.round(GOD_ACTIVATION_DURATION / SIM_DT);
  const events = stepTicks(
    state,
    freezeTicks,
    (i) => ({ ...idleCmd(0), activateGodMode: i === 0 }),
    () => idleCmd(Math.PI),
  );
  state.red.vx = 0;
  state.red.vy = 0;
  state.red.hitstun = 0;
  return events;
}
