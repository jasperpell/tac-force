import { describe, expect, it, vi } from 'vitest';

vi.mock('../../assets/3d-models/WeaponRegistry', () => ({
  getWeaponIdForSlot: (slot: 1 | 2) => (slot === 1 ? 'assault_rifle' : 'pistol'),
  weaponRegistry: {
    get: () => ({}),
    whenReady: async () => {},
  },
}));

import { Enemy } from '../Enemy';
import { Player } from '../Player';
import { Vector2 } from '../../engine/Vector2';

describe('Enemy', () => {
  it('raises visual suspicion even while gunshotAlertTimer is active', () => {
    const enemy = new Enemy(100, 100);
    enemy.playerAngle = 0;
    enemy.dir = new Vector2(1, 0);

    const player = new Player(160, 100);
    enemy.alertToGunshot(new Vector2(160, 100), 0.35);
    const initialSuspicion = enemy.suspicionMeter;

    enemy.update(0.5, [], player, [], 1, () => {});
    expect(enemy.suspicionMeter).toBeGreaterThan(initialSuspicion);
  });

  it('calls onEngaged only when transitioning into engaged state', () => {
    let engagedCount = 0;
    const enemy = new Enemy(100, 100, () => engagedCount++);
    enemy.alertToGunshot(new Vector2(120, 100), 0.5);
    expect(engagedCount).toBe(0);
    enemy.alertToGunshot(new Vector2(120, 100), 0.5);
    expect(engagedCount).toBe(1);
    enemy.alertToGunshot(new Vector2(120, 100), 0.5);
    expect(engagedCount).toBe(1);
  });
});
