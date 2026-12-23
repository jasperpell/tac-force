import { describe, expect, it } from 'vitest';
import { Cash } from '../../entities/Cash';
import { Medkit } from '../../entities/Medkit';
import { SmallCabinet } from '../../entities/SmallCabinet';
import { SupplyMemory } from '../SupplyMemory';
import { Vector2 } from '../Vector2';

describe('Remembered supplies', () => {
  it('combines only observed cash stacks and forgets each pickup independently', () => {
    const memory = new SupplyMemory();
    const cabinet = new SmallCabinet(10, 20, 40, 20);
    const left = new Cash(new Vector2(20, 30), () => 0);
    const right = new Cash(new Vector2(40, 30), () => 0.99);
    const items = [left, right];
    for (const item of items) item.setParentCabinet(cabinet);

    memory.observe(items, p => p.x < 30);
    expect(memory.markers(items, [])).toEqual([{ kind: 'cash', pos: left.pos, value: 100 }]);
    memory.observe(items, p => p.x > 30);
    expect(memory.markers(items, [])).toEqual([{ kind: 'cash', pos: cabinet.pos, value: 400 }]);
    left.isBeingPickedUp = true;
    expect(memory.markers(items, [])).toEqual([{ kind: 'cash', pos: right.pos, value: 300 }]);
    expect(memory.markers([], [])).toEqual([]);
  });

  it('keeps the last observed position when a cabinet is moved in the fog', () => {
    const memory = new SupplyMemory();
    const cabinet = new SmallCabinet(10, 20, 40, 20);
    const kit = new Medkit(cabinet.pos.clone());
    kit.setParentCabinet(cabinet);
    memory.observe([kit], () => false);
    expect(memory.markers([], [kit])).toEqual([]);
    memory.observe([kit], () => true);
    cabinet.pos.x += 80;
    kit.update();
    memory.observe([kit], () => false);
    expect(memory.markers([], [kit])).toEqual([{ kind: 'medkit', pos: new Vector2(30, 30) }]);

    memory.observe([kit], point => point.x < 60);
    expect(memory.markers([], [kit])).toEqual([]);
    memory.observe([kit], () => true);
    expect(memory.markers([], [kit])).toEqual([{ kind: 'medkit', pos: new Vector2(110, 30) }]);
    kit.isBeingPickedUp = true;
    memory.observe([kit], () => true);
    expect(memory.get(kit)).toBeUndefined();
  });
});
