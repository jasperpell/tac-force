import { describe, expect, it } from 'vitest';
import { Map as GameMap } from '../Map';
import { MapGenerator } from '../MapGenerator';
import { Vector2 } from '../Vector2';

function edgeKey(x1: number, y1: number, x2: number, y2: number): string {
  return x1 < x2 || (x1 === x2 && y1 < y2)
    ? `${x1},${y1}:${x2},${y2}`
    : `${x2},${y2}:${x1},${y1}`;
}

describe('MapGenerator & Map invariants', () => {
  it('guarantees full tile reachability from spawn across 40 generated facilities', () => {
    const ts = 40;
    for (let i = 0; i < 40; i++) {
      const data = MapGenerator.generate(32, 32, ts);
      expect([0, 1, 2, 3]).toContain(data.spawnEdge);

      const pb = data.playBounds;
      const blocked = new Set<string>();
      for (const seg of data.segments) {
        if (seg.isDoor) continue;
        blocked.add(
          edgeKey(
            Math.round(seg.p1.x / ts),
            Math.round(seg.p1.y / ts),
            Math.round(seg.p2.x / ts),
            Math.round(seg.p2.y / ts)
          )
        );
      }

      const startX = Math.floor(data.spawnRoom.centerX);
      const startY = Math.floor(data.spawnRoom.centerY);
      const visited = new Set<string>([`${startX},${startY}`]);
      const queue: Array<[number, number]> = [[startX, startY]];
      let head = 0;
      while (head < queue.length) {
        const [cx, cy] = queue[head++];
        const neighbors: Array<[number, number, string]> = [
          [cx + 1, cy, edgeKey(cx + 1, cy, cx + 1, cy + 1)],
          [cx - 1, cy, edgeKey(cx, cy, cx, cy + 1)],
          [cx, cy + 1, edgeKey(cx, cy + 1, cx + 1, cy + 1)],
          [cx, cy - 1, edgeKey(cx, cy, cx + 1, cy)],
        ];
        for (const [nx, ny, ek] of neighbors) {
          if (nx < pb.x || nx >= pb.x + pb.w || ny < pb.y || ny >= pb.y + pb.h) continue;
          const k = `${nx},${ny}`;
          if (visited.has(k) || blocked.has(ek)) continue;
          visited.add(k);
          queue.push([nx, ny]);
        }
      }

      expect(visited.size).toBe(pb.w * pb.h);
    }
  });

  it('rejects spawn points that overlap cabinets in Map.isPlayablePosition', () => {
    const map = new GameMap(32, 32);
    const center = new Vector2(
      map.spawnRoom.centerX * map.tileSize,
      map.spawnRoom.centerY * map.tileSize
    );
    const blockingCabinet = { pos: center.clone(), w: 20, h: 20 };

    expect(map.isPlayablePosition(center.x, center.y, 10)).toBe(true);
    expect(map.isPlayablePosition(center.x, center.y, 10, [blockingCabinet])).toBe(false);
    expect(map.isPlayablePosition(0, 0, 10)).toBe(false);
  });
});
