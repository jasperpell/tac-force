import { Vector2 } from '../../engine/Vector2';
import type { WeaponConfig, WeaponGripConfig } from './types';

/** Rifle-style grip used when a weapon omits its own grip config. */
export const DEFAULT_RIFLE_GRIP: WeaponGripConfig = {
  mainHand: [6, 0],
  offHandHip: [16, -1],
  offHandADS: [16, 0],
  pivotHip: [0, 8.5],
  pivotADS: [8, 0],
  restMainHand: [8, -5],
  restOffHand: [12, 5],
  restGripLocal: 6,
};

export function getWeaponGrip(config: WeaponConfig): WeaponGripConfig {
  return config.grip ?? DEFAULT_RIFLE_GRIP;
}

function lerpPair(a: [number, number], b: [number, number], t: number): [number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export interface ResolvedCombatGrip {
  pivotOffsetX: number;
  pivotOffsetY: number;
  mainHandX: number;
  mainHandY: number;
  offHandX: number;
  offHandY: number;
}

export function resolveCombatGrip(grip: WeaponGripConfig, adsProgress: number): ResolvedCombatGrip {
  const pivot = lerpPair(grip.pivotHip, grip.pivotADS, adsProgress);
  const offHand = lerpPair(grip.offHandHip, grip.offHandADS, adsProgress);
  return {
    pivotOffsetX: pivot[0],
    pivotOffsetY: pivot[1],
    mainHandX: grip.mainHand[0],
    mainHandY: grip.mainHand[1],
    offHandX: offHand[0],
    offHandY: offHand[1],
  };
}

export function gunPivotWorld(
  pos: Vector2,
  playerAngle: number,
  adsProgress: number,
  grip: WeaponGripConfig
): Vector2 {
  const { pivotOffsetX, pivotOffsetY } = resolveCombatGrip(grip, adsProgress);
  const cosA = Math.cos(playerAngle);
  const sinA = Math.sin(playerAngle);
  return new Vector2(
    pos.x + pivotOffsetX * cosA - pivotOffsetY * sinA,
    pos.y + pivotOffsetX * sinA + pivotOffsetY * cosA
  );
}

export function gunLocalToWorld(
  gunPivot: Vector2,
  gunAngle: number,
  localX: number,
  localY: number
): Vector2 {
  const cosG = Math.cos(gunAngle);
  const sinG = Math.sin(gunAngle);
  return new Vector2(
    gunPivot.x + localX * cosG - localY * sinG,
    gunPivot.y + localX * sinG + localY * cosG
  );
}
