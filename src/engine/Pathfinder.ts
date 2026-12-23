import { Vector2 } from './Vector2';
import { clearTravel } from './Clearance';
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
  /** How far a guard can walk straight toward a sound, including furniture. */
  private static clearDistance(
    start: Vector2, direction: Vector2, distance: number,
    walls: LineSegment[], cabinets: CabinetObstacle[], radius: number,
  ): number {
    let travel = clearTravel(start, direction, distance, radius, walls);
    const endX = start.x + direction.x * travel;
    const endY = start.y + direction.y * travel;
    const left = Math.min(start.x, endX) - radius;
    const right = Math.max(start.x, endX) + radius;
    const top = Math.min(start.y, endY) - radius;
    const bottom = Math.max(start.y, endY) + radius;
    for (const { pos, w, h } of cabinets) {
      const x = pos.x - w / 2;
      const y = pos.y - h / 2;
      if (x > right || x + w < left || y > bottom || y + h < top) continue;
      const edges = Raycaster.getBoundingBoxSegments(x, y, x + w, y + h);
      travel = clearTravel(start, direction, travel, radius, edges);
    }
    return travel;
  }

  static canApproach(
    start: Vector2, target: Vector2, walls: LineSegment[], cabinets: CabinetObstacle[], radius: number, reach: number,
  ): boolean {
    const delta = target.sub(start);
    const distance = delta.mag();
    if (distance <= reach) return true;
    const travel = distance - reach;
    return this.clearDistance(start, delta.div(distance), travel, walls, cabinets, radius) >= travel;
  }

  /** Stand just short of the first barrier when the noise is beyond a sealed
   * room or a detour too long to finish. Never push furniture to get there.
   */
  static nearSide(
    start: Vector2, target: Vector2, walls: LineSegment[], cabinets: CabinetObstacle[], radius: number,
  ): Vector2 {
    const delta = target.sub(start);
    const distance = delta.mag();
    if (!distance) return start.clone();
    const direction = delta.div(distance);
    const travel = this.clearDistance(start, direction, distance, walls, cabinets, radius);
    return start.add(direction.mul(Math.max(0, travel - 1)));
  }

  static routeLength(start: Vector2, path: Vector2[]): number {
    let length = 0;
    for (const point of path) {
      length += start.dist(point);
      start = point;
    }
    return length;
  }

  /**
   * Refine a clear room crossing with a short route around furniture.
   * Only cabinets on the direct line contribute corners. Every leg still
   * checks all nearby cover. Leave walls, doors and longer detours to A*.
   */
  static roomRoute(
    start: Vector2, target: Vector2, walls: LineSegment[], cabinets: CabinetObstacle[], radius: number, reach: number,
  ): Vector2[] | null {
    if (!this.canApproach(start, target, walls, [], radius, reach)) return null;
    if (this.canApproach(start, target, [], cabinets, radius, reach)) return [target.clone()];

    const points = [start];
    const padding = radius + 2;
    for (const cabinet of cabinets) {
      if (this.canApproach(start, target, [], [cabinet], radius, reach)) continue;
      const { pos, w, h } = cabinet;
      const dx = w / 2 + padding;
      const dy = h / 2 + padding;
      points.push(
        new Vector2(pos.x - dx, pos.y - dy), new Vector2(pos.x - dx, pos.y + dy),
        new Vector2(pos.x + dx, pos.y - dy), new Vector2(pos.x + dx, pos.y + dy),
      );
    }

    // Shortest path through visible corners. Reserve the stopping distance
    // for the final leg so the guard cannot cut a corner with its shoulder.
    const end = points.push(target.clone()) - 1;
    const costs = new Float64Array(points.length).fill(Infinity);
    const previous = new Int32Array(points.length).fill(-1);
    const visited = new Uint8Array(points.length);
    costs[0] = 0;
    for (;;) {
      let next = -1;
      for (let i = 0; i <= end; i++) {
        if (!visited[i] && costs[i] < (next < 0 ? Infinity : costs[next])) next = i;
      }
      if (next < 0) return null;
      if (next === end) break;
      visited[next] = 1;
      const from = points[next];
      for (let i = 1; i <= end; i++) {
        if (visited[i]) continue;
        const cost = costs[next] + from.dist(points[i]);
        if (cost >= costs[i]) continue;
        if (!this.canApproach(from, points[i], walls, cabinets, radius, i === end ? reach : 0)) continue;
        costs[i] = cost;
        previous[i] = next;
      }
    }
    const route: Vector2[] = [];
    for (let i = end; i > 0; i = previous[i]) route.push(points[i]);
    return route.reverse();
  }

  static findPath(
    start: Vector2,
    goal: Vector2,
    map: GameMap,
    walls: LineSegment[],
    cabinets: CabinetObstacle[] = [],
    radius = 10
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

    // A step crosses a tile edge at its center. Expand each fragment along
    // that edge by the guard's radius, leaving exact tangency passable.
    // Testing both projections also covers tiny angled dents near the grid line.
    const clearance = radius / ts;
    const blockCrossings = (fixed: number, from: number, to: number, vertical: boolean) => {
      const first = Math.floor(Math.min(from, to) + 0.5 - clearance);
      const end = Math.max(from, to) - 0.5 + clearance;
      for (let i = first; i < end; i++) {
        blockedEdges.add(vertical
          ? edgeKey(fixed, i, fixed, i + 1)
          : edgeKey(i, fixed, i + 1, fixed));
      }
    };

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

      if (sx1 === sx2 && sy1 === sy2) continue;
      blockCrossings(Math.round((sx1 + sx2) / 2), sy1, sy2, true);
      blockCrossings(Math.round((sy1 + sy2) / 2), sx1, sx2, false);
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
