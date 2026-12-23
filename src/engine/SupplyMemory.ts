import type { Cash } from '../entities/Cash';
import type { Medkit } from '../entities/Medkit';
import type { Vector2 } from './Vector2';

type Supply = Cash | Medkit;
type CashMarker = { kind: 'cash'; pos: Vector2; value: number };
export type SupplyMarker = CashMarker | { kind: 'medkit'; pos: Vector2 };

export class SupplyMemory {
  private positions = new WeakMap<Supply, Vector2>();

  observe(items: readonly Supply[], visible: (point: Vector2) => boolean) {
    for (const item of items) {
      const known = this.positions.get(item);
      if (item.isBeingPickedUp) {
        this.positions.delete(item);
      } else if (visible(item.pos)) {
        if (!known || known.distSq(item.pos) > 0) this.positions.set(item, item.pos.clone());
      } else if (known && visible(known)) {
        this.positions.delete(item);
      }
    }
  }

  get(item: Supply) {
    return this.positions.get(item);
  }

  markers(cashes: readonly Cash[], medkits: readonly Medkit[]): SupplyMarker[] {
    const result: SupplyMarker[] = [];
    const cabinets = new Map<Cash['parentCabinet'], CashMarker>();
    for (const cash of cashes) {
      const pos = this.get(cash);
      if (!pos || cash.isBeingPickedUp) continue;
      // Two stacks can share a cabinet. Combine only the stacks actually seen.
      const cabinet = cash.parentCabinet;
      const other = cabinet && cabinets.get(cabinet);
      if (other) {
        other.pos = other.pos.add(pos).mul(0.5);
        other.value += cash.getValue();
      } else {
        const marker = { kind: 'cash' as const, pos, value: cash.getValue() };
        result.push(marker);
        if (cabinet) cabinets.set(cabinet, marker);
      }
    }
    for (const kit of medkits) {
      const pos = this.get(kit);
      if (pos && !kit.isBeingPickedUp) result.push({ kind: 'medkit', pos });
    }
    return result;
  }
}
