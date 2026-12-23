import type { Enemy } from '../entities/Enemy';
import type { Vector2 } from './Vector2';

type Evidence = { pos: Vector2 };
type Observation = Pick<Enemy, 'pos' | 'playerAngle' | 'isDead' | 'equippedWeaponId'>;

/** Only rendered observations can create, replace, or disprove a sighting. */
export class GuardMemory {
  private evidence = new WeakSet<Evidence>();
  private sightings = new WeakMap<Observation, Observation>();

  update(guards: readonly Observation[], visible: (point: Vector2) => boolean) {
    for (const guard of guards) {
      if (visible(guard.pos)) {
        const { pos, playerAngle, isDead, equippedWeaponId } = guard;
        this.sightings.set(guard, { pos: pos.clone(), playerAngle, isDead, equippedWeaponId });
      } else {
        const last = this.sightings.get(guard);
        if (last && visible(last.pos)) this.sightings.delete(guard);
      }
    }
  }

  // A dropped weapon or blood stain is stationary. Remember it only after
  // its location has been seen since the item was created.
  observeEvidence(items: readonly Evidence[], visible: (point: Vector2) => boolean) {
    for (const item of items) {
      if (!this.evidence.has(item) && visible(item.pos)) this.evidence.add(item);
    }
  }

  hasSeen(item: Evidence) {
    return this.evidence.has(item);
  }

  get(guard: Observation) {
    return this.sightings.get(guard);
  }
}
