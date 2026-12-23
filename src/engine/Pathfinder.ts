import { Vector2 } from './Vector2';
import { Raycaster } from './Raycaster';
import type { LineSegment } from './Raycaster';
import type { Map as GameMap } from './Map';

export interface CabinetObstacle {
  pos: Vector2;
  w: number;
  h: number;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function edgeKey(x1: number, y1: number, x2: number, y2: number): string {
  return x1 < x2 || (x1 === x2 && y1 < y2)
    ? `${x1},${y1}:${x2},${y2}`
    : `${x2},${y2}:${x1},${y1}`;
}

/**
 * Tile-grid A* pathfinder tailored to Tac Force's segment-based facility walls.
 * Solid walls and unbroken windows block edges. Closed doors are passable with a
 * small penalty so enemies prefer open routes but will still path through and open doors.
 */
export class Pathfinder {
  static findPath(
    start: Vector2,
    goal: Vector2,
    map: GameMap,
    walls: LineSegment[],
    cabinets: CabinetObstacle[] = []
  ): Vector2[] {
    const ts = map.tileSize;
    const pb = map.playBounds;
    const minTx = pb.x;
    const minTy = pb.y;
    const maxTx = pb.x + pb.w - 1;
    const maxTy = pb.y + pb.h - 1;

    const clampTx = (tx: number) => Math.max(minTx, Math.min(maxTx, tx));
    const clampTy = (ty: number) => Math.max(minTy, Math.min(maxTy, ty));

    const startTx = clampTx(Math.floor(start.x / ts));
    const startTy = clampTy(Math.floor(start.y / ts));
    const goalTx = clampTx(Math.floor(goal.x / ts));
    const goalTy = clampTy(Math.floor(goal.y / ts));

    if (startTx === goalTx && startTy === goalTy) {
      return [goal.clone()];
    }

    // Build edge lookup sets using segment intersections against integer tile boundaries
    const blockedEdges = new Set<string>();
    const doorEdges = new Set<string>();

    for (const seg of walls) {
      if (seg.isLargeCabinet) continue;
      const sx1 = seg.p1.x / ts;
      const sy1 = seg.p1.y / ts;
      const sx2 = seg.p2.x / ts;
      const sy2 = seg.p2.y / ts;

      if (seg.isDoor || seg.isBrokenDoor) {
        const doorId = seg.doorId || seg.id;
        if (doorId && map.isDoorClosed(doorId)) {
          const rx1 = Math.round(sx1);
          const ry1 = Math.round(sy1);
          const rx2 = Math.round(sx2);
          const ry2 = Math.round(sy2);
          if (Math.abs(rx1 - rx2) + Math.abs(ry1 - ry2) === 1) {
            doorEdges.add(edgeKey(rx1, ry1, rx2, ry2));
          }
        }
        continue;
      }

      // Check axis-aligned tile walls (skip tiny chipped/dented slivers under 0.35 tiles)
      const segLenTiles = Math.hypot(sx2 - sx1, sy2 - sy1);
      if (segLenTiles < 0.35) continue;

      const isVertical = Math.abs(sx1 - sx2) < 0.15;
      const isHorizontal = Math.abs(sy1 - sy2) < 0.15;
      if (isVertical) {
        const gx = Math.round((sx1 + sx2) * 0.5);
        const yMin = Math.min(sy1, sy2);
        const yMax = Math.max(sy1, sy2);
        for (let gy = Math.floor(yMin); gy <= Math.ceil(yMax) - 1; gy++) {
          const overlap = Math.min(yMax, gy + 1) - Math.max(yMin, gy);
          if (overlap >= 0.35) {
            blockedEdges.add(edgeKey(gx, gy, gx, gy + 1));
          }
        }
      } else if (isHorizontal) {
        const gy = Math.round((sy1 + sy2) * 0.5);
        const xMin = Math.min(sx1, sx2);
        const xMax = Math.max(sx1, sx2);
        for (let gx = Math.floor(xMin); gx <= Math.ceil(xMax) - 1; gx++) {
          const overlap = Math.min(xMax, gx + 1) - Math.max(xMin, gx);
          if (overlap >= 0.35) {
            blockedEdges.add(edgeKey(gx, gy, gx + 1, gy));
          }
        }
      }
    }

    // Soft penalty for tiles containing cabinets so enemies steer around furniture when easy
    const cabinetPenalty = new Uint8Array(pb.w * pb.h);
    const tileIndex = (tx: number, ty: number) => (ty - minTy) * pb.w + (tx - minTx);
    for (const cab of cabinets) {
      const cMinX = Math.floor((cab.pos.x - cab.w / 2) / ts);
      const cMaxX = Math.floor((cab.pos.x + cab.w / 2 - 0.01) / ts);
      const cMinY = Math.floor((cab.pos.y - cab.h / 2) / ts);
      const cMaxY = Math.floor((cab.pos.y + cab.h / 2 - 0.01) / ts);
      for (let ty = Math.max(minTy, cMinY); ty <= Math.min(maxTy, cMaxY); ty++) {
        for (let tx = Math.max(minTx, cMinX); tx <= Math.min(maxTx, cMaxX); tx++) {
          cabinetPenalty[tileIndex(tx, ty)] = 1;
        }
      }
    }

    const total = pb.w * pb.h;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);
    const open: number[] = [];

    const startIdx = tileIndex(startTx, startTy);
    const goalIdx = tileIndex(goalTx, goalTy);
    const heuristic = (tx: number, ty: number) => Math.abs(tx - goalTx) + Math.abs(ty - goalTy);

    gScore[startIdx] = 0;
    fScore[startIdx] = heuristic(startTx, startTy);
    open.push(startIdx);
    inOpen[startIdx] = 1;

    let found = false;
    while (open.length > 0) {
      let bestOpenPos = 0;
      let current = open[0];
      let bestF = fScore[current];
      for (let i = 1; i < open.length; i++) {
        const candidate = open[i];
        if (fScore[candidate] < bestF) {
          bestF = fScore[candidate];
          current = candidate;
          bestOpenPos = i;
        }
      }

      if (current === goalIdx) {
        found = true;
        break;
      }

      open[bestOpenPos] = open[open.length - 1];
      open.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      const cx = (current % pb.w) + minTx;
      const cy = Math.floor(current / pb.w) + minTy;

      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < minTx || nx > maxTx || ny < minTy || ny > maxTy) continue;

        const nIdx = tileIndex(nx, ny);
        if (closed[nIdx]) continue;

        const ek =
          dx === 1
            ? edgeKey(cx + 1, cy, cx + 1, cy + 1)
            : dx === -1
              ? edgeKey(cx, cy, cx, cy + 1)
              : dy === 1
                ? edgeKey(cx, cy + 1, cx + 1, cy + 1)
                : edgeKey(cx, cy, cx + 1, cy);

        if (blockedEdges.has(ek)) continue;

        let stepCost = 1;
        if (doorEdges.has(ek)) stepCost += 0.6;
        if (cabinetPenalty[nIdx]) stepCost += 0.8;

        const tentativeG = gScore[current] + stepCost;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + heuristic(nx, ny);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    if (!found) return [];

    const waypoints: Vector2[] = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      const tx = (cur % pb.w) + minTx;
      const ty = Math.floor(cur / pb.w) + minTy;
      waypoints.push(new Vector2((tx + 0.5) * ts, (ty + 0.5) * ts));
      cur = cameFrom[cur];
    }
    waypoints.reverse();
    if (waypoints.length > 0) {
      waypoints[waypoints.length - 1] = goal.clone();
    }
    return waypoints;
  }

  /** Finds a closed door directly ahead of `pos` along `dir` within `maxDist`. */
  static findBlockingClosedDoor(
    pos: Vector2,
    dir: Vector2,
    maxDist: number,
    walls: LineSegment[],
    map: GameMap
  ): string | null {
    const dirMag = dir.mag();
    if (dirMag === 0) return null;
    const unitDir = dir.mul(1 / dirMag);

    let closestDoorId: string | null = null;
    let closestDist = maxDist;

    for (const seg of walls) {
      if (!seg.isDoor) continue;
      const doorId = seg.doorId || seg.id;
      if (!doorId || !map.isDoorClosed(doorId)) continue;
      const hit = Raycaster.getIntersection(pos, unitDir, seg);
      if (hit && hit.param > 0 && hit.param <= closestDist) {
        closestDist = hit.param;
        closestDoorId = doorId;
      }
    }

    return closestDoorId;
  }

  /** Count distinct crossings of solid cover. Adjacent tiles share an endpoint. */
  static countObstructingWalls(
    from: Vector2,
    to: Vector2,
    walls: LineSegment[]
  ): number {
    const diff = to.sub(from);
    const dist = diff.mag();
    if (dist < 1) return 0;
    const crossings: number[] = [];
    for (const seg of walls) {
      if (seg.isWindow || seg.isLargeCabinet) continue;
      const hit = Raycaster.getIntersection(from, diff, seg);
      if (!hit) continue;
      const distance = hit.param * dist;
      if (distance <= 0.5 || distance >= dist - 0.5) continue;
      if (!crossings.some(previous => Math.abs(previous - distance) < 1e-6)) crossings.push(distance);
    }
    return crossings.length;
  }
}
