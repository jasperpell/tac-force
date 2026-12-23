import type { LineSegment } from './Raycaster';
import { Raycaster, dentSegmentList } from './Raycaster';
import { wallContact } from './BodyCollision';
import type { SmallCabinetData, LargeCabinetData, Room, PlayBounds } from './MapGenerator';
import { MapGenerator } from './MapGenerator';
import { Vector2 } from './Vector2';
import { soundSystem } from './SoundSystem';

import { isPointInFOV } from './Vision';
import type { Player } from '../entities/Player';
import type { LargeCabinet } from '../entities/LargeCabinet';
import { INTERACT_PROXIMITY_FADE_TILES } from './InteractTooltip';

import { canReach } from './Clearance';

const DOOR_DRAG = 5;
const OPEN_ANGLE = 85 * Math.PI / 180;
const LATCH_OVERSHOOT = 0.2;

// The handle stays aligned to the entire leaf, even if its last fragment is a small dent.
export function doorAxis(seg: LineSegment): Vector2 {
  return seg.p2.sub(seg.doorHinge ?? seg.p1).normalize();
}

export function getDoorHandlePos(seg: LineSegment): Vector2 {
  return seg.p2.sub(doorAxis(seg).mul(4));
}

export function getDoorApproachPos(seg: LineSegment, fromPos: Vector2, standOff: number = 4): Vector2 {
  const handlePos = getDoorHandlePos(seg);
  const axis = doorAxis(seg);
  const normal = new Vector2(-axis.y, axis.x);
  const sign = fromPos.sub(handlePos).dot(normal) >= 0 ? 1 : -1;
  return handlePos.add(normal.mul(standOff * sign));
}

interface DamagedSpot {
  surface: string | LineSegment;
  // A door stores hits in its closed position, just like the source geometry.
  pos: Vector2;
}

export interface DetachedChunk {
  p1: Vector2;
  p2: Vector2;
  isDoor: boolean;
  hasHandle?: boolean;
}

function rotateAround(point: Vector2, hinge: Vector2, angle: number): Vector2 {
  return angle === 0 ? point : hinge.add(point.sub(hinge).rotate(angle));
}

export class Map {
  public tileSize = 40;
  public width: number;
  public height: number;
  
  public spawnRoom: Room;
  public spawnEdge: number;
  public rooms: Room[] = [];
  public playBounds: PlayBounds;

  public doorTooltipPositions: Vector2[] = [];
  public doorProximityPositions: Vector2[] = [];
  private allSegments: LineSegment[] = [];
  private segmentsDirty: boolean = true;
  private cachedSegments: LineSegment[] | null = null;
  public wallsVersion: number = 0;
  public smallCabinetsData: SmallCabinetData[] = [];
  public largeCabinetsData: LargeCabinetData[] = [];
  
  public breakableHealth: Record<string, number> = {};
  public doorCurrentAngles: Record<string, number> = {}; 
  public doorAngularVelocity: Record<string, number> = {};
  public doorMaxSwing: Record<string, number> = {};
  public doorHinges: Record<string, Vector2> = {};
  public doorIsBroken: Record<string, boolean> = {};
  private doorAxes: Record<string, Vector2> = {};
  private damagedSpots: DamagedSpot[] = [];

  constructor(width: number, height: number, random = Math.random) {
    const data = MapGenerator.generate(width, height, this.tileSize, random);
    this.width = data.width;
    this.height = data.height;
    
    this.rooms = data.rooms;
    this.spawnRoom = data.spawnRoom;
    this.spawnEdge = data.spawnEdge;
    this.playBounds = data.playBounds;
    this.allSegments = data.segments;
    this.smallCabinetsData = data.smallCabinets || [];
    this.largeCabinetsData = data.largeCabinets || [];
    
    for (const seg of this.allSegments) {
      if (!seg.id) continue;
      if (seg.isBreakable) {
        this.breakableHealth[seg.id] = 100;
      }
      if (seg.isDoor) {
        const doorId = seg.doorId || seg.id;
        seg.doorId = doorId;
        this.doorCurrentAngles[doorId] = 0;
        this.doorAngularVelocity[doorId] = 0;
        this.doorHinges[doorId] = seg.p1.clone();
        seg.doorHinge = this.doorHinges[doorId];
        this.doorAxes[doorId] = doorAxis(seg);
      }
    }
  }

  /** True when a circle at (x, y) lies inside the facility interior and does not overlap walls or cabinets. */
  public isPlayablePosition(
    x: number,
    y: number,
    radius: number = 0,
    cabinets: Array<{ pos: Vector2; w: number; h: number }> = []
  ): boolean {
    const ts = this.tileSize;
    const pb = this.playBounds;
    const minX = pb.x * ts + radius;
    const maxX = (pb.x + pb.w) * ts - radius;
    const minY = pb.y * ts + radius;
    const maxY = (pb.y + pb.h) * ts - radius;

    if (x < minX || x > maxX || y < minY || y > maxY) {
      return false;
    }

    for (const wall of this.getSegments()) {
      if (wallContact(x, y, radius, wall)) return false;
    }

    for (const cab of cabinets) {
      const hw = cab.w / 2;
      const hh = cab.h / 2;
      const closestX = Math.max(cab.pos.x - hw, Math.min(x, cab.pos.x + hw));
      const closestY = Math.max(cab.pos.y - hh, Math.min(y, cab.pos.y + hh));
      const dx = x - closestX;
      const dy = y - closestY;
      if (dx * dx + dy * dy < radius * radius) {
        return false;
      }
    }

    return true;
  }

  private markWallsDirty(): void {
    this.segmentsDirty = true;
    this.wallsVersion++;
  }

  public update(dt: number, playerPos: Vector2) {
    let anyDoorAngleChanged = false;
    const dragFactor = Math.exp(-DOOR_DRAG * dt);

    for (const id in this.doorCurrentAngles) {
      const prevV = this.doorAngularVelocity[id];
      if (!prevV) continue;
      const prevAngle = this.doorCurrentAngles[id];
      let current = prevAngle;

      // Integrate angular drag exactly. A free impulse v0 travels v0 / drag
      // radians, independent of the simulation timestep.
      let v = prevV * dragFactor;
      let newCurrent = current + (prevV - v) / DOOR_DRAG;

      // Skip wall collision checks for stationary doors
      if (Math.abs(v) <= 0.001 && Math.abs(newCurrent - prevAngle) <= 0.0001) {
        this.doorAngularVelocity[id] = 0;
        continue;
      }

      if (newCurrent === prevAngle) {
        this.doorAngularVelocity[id] = v;
        continue;
      }

      const hinge = this.doorHinges[id];
      const doorSegments = this.allSegments.filter(s => (s.doorId || s.id) === id);
      
      if (hinge && doorSegments.length > 0) {
        let collided = false;
        
        for (const wall of this.allSegments) {
          if ((wall.doorId || wall.id) === id) continue;

          for (const seg of doorSegments) {
            // Check if wall shares hinge
            const isHingeP1 = wall.p1.distSq(hinge) < 0.1;
            const isHingeP2 = wall.p2.distSq(hinge) < 0.1;

            if (isHingeP1 || isHingeP2) {
              // A chip changes the panel's outline, never its hinge axis.
              const axis = this.doorAxes[id];
              const baseAngle = Math.atan2(axis.y, axis.x);

              const wx = isHingeP1 ? wall.p2.x - wall.p1.x : wall.p1.x - wall.p2.x;
              const wy = isHingeP1 ? wall.p2.y - wall.p1.y : wall.p1.y - wall.p2.y;
              
              const wallAngle = Math.atan2(wy, wx);
              let relAngle = wallAngle - baseAngle;
              
              while (relAngle > Math.PI) relAngle -= 2 * Math.PI;
              while (relAngle <= -Math.PI) relAngle += 2 * Math.PI;
              
              let diff = relAngle - current;
              while (diff > Math.PI) diff -= 2 * Math.PI;
              while (diff <= -Math.PI) diff += 2 * Math.PI;
              const continuousWallAngle = current + diff;
              
              const oldDist = Math.abs(current - continuousWallAngle);
              const newDist = Math.abs(newCurrent - continuousWallAngle);
              
              const crossed = (current - continuousWallAngle) * (newCurrent - continuousWallAngle) <= 0;
              const insideAndApproaching = newDist <= 0.15 && newDist < oldDist;
              
              if (crossed || insideAndApproaching) {
                collided = true;
                break;
              }
            } else {
              // Standard raycast for walls not sharing hinge
              const p1Rot = rotateAround(seg.p1, hinge, newCurrent);
              const p2Rot = rotateAround(seg.p2, hinge, newCurrent);

              const doorSubDir = p2Rot.sub(p1Rot);
              const hit = Raycaster.getIntersection(p1Rot, doorSubDir, wall);
              if (hit && hit.param > 0 && hit.param <= 1.0) {
                collided = true;
                break;
              }
            }
          }
          if (collided) break;
        }

        if (collided) {
          newCurrent = current;
          v *= -0.3; // bounce off wall dynamically
        }
      }
      
      current = newCurrent;
      
      const maxSwing = this.doorMaxSwing[id];
      const isBroken = this.doorIsBroken[id];
      if (maxSwing) {
        if (maxSwing > 0) {
          if (current >= maxSwing) {
            current = maxSwing;
            v *= -0.3;
          } else if (current <= 0 && !isBroken) {
            if (this.doorCurrentAngles[id] > 0.05 || Math.abs(v) > 0.1) {
               if (hinge) soundSystem.playDoorSlam(hinge, playerPos, v);
            }
            current = 0;
            v = 0;
          }
        } else {
          if (current <= maxSwing) {
            current = maxSwing;
            v *= -0.3;
          } else if (current >= 0 && !isBroken) {
            if (this.doorCurrentAngles[id] < -0.05 || Math.abs(v) > 0.1) {
               if (hinge) soundSystem.playDoorSlam(hinge, playerPos, v);
            }
            current = 0;
            v = 0;
          }
        }
      }
      
      this.doorCurrentAngles[id] = current;
      this.doorAngularVelocity[id] = v;
      if (current !== prevAngle) {
        anyDoorAngleChanged = true;
      }
    }

    if (anyDoorAngleChanged) {
      this.markWallsDirty();
    }
  }

  public getSegments(): LineSegment[] {
    if (!this.segmentsDirty && this.cachedSegments !== null) {
      return this.cachedSegments;
    }

    this.cachedSegments = this.allSegments.filter(seg => {
      if (!seg.id) return true;
      if (seg.isBreakable && this.breakableHealth[seg.id] !== undefined && this.breakableHealth[seg.id] <= 0) {
        return false;
      }
      return true;
    }).map(seg => {
      if (seg.doorId) {
        const angle = this.getDoorAngle(seg.doorId);
        const hinge = this.doorHinges[seg.doorId];
        if (hinge && angle !== 0) {
          return { ...seg, p1: rotateAround(seg.p1, hinge, angle), p2: rotateAround(seg.p2, hinge, angle) };
        }
      }
      return seg;
    });

    this.segmentsDirty = false;
    return this.cachedSegments;
  }

  public pushDoor(idOrDoorId: string, pushDir: Vector2, pushDist: number, closestPoint: Vector2) {
    const seg = this.allSegments.find(s => s.id === idOrDoorId || s.doorId === idOrDoorId);
    if (!seg) return;

    const doorId = seg.doorId || seg.id || idOrDoorId;
    const hinge = this.doorHinges[doorId] || seg.p1;

    // Only pushable if it's already cracked open, or if it's a broken (permanently unlocked) door
    if (Math.abs(this.doorCurrentAngles[doorId] || 0) > 0.05 || Math.abs(this.doorAngularVelocity[doorId] || 0) > 0.1 || seg.isBrokenDoor || this.doorIsBroken[doorId]) {
      // Force applied is opposite to the direction the player is pushed
      const fx = -pushDir.x * pushDist;
      const fy = -pushDir.y * pushDist;
      
      // Vector from hinge to the point of collision
      const rx = closestPoint.x - hinge.x;
      const ry = closestPoint.y - hinge.y;
      
      // Torque = r x F
      const torque = rx * fy - ry * fx;
      
      // Apply torque as impulse to angular velocity
      this.doorAngularVelocity[doorId] = (this.doorAngularVelocity[doorId] || 0) + torque * 0.15;
    }
  }

  public applyBulletForceToDoor(seg: LineSegment, hitPos: Vector2, bulletDir: Vector2) {
    const doorId = seg.doorId || seg.id;
    if (!doorId) return;

    const hinge = this.doorHinges[doorId] || seg.p1;

    // Vector from hinge (p1) to hit point
    const rx = hitPos.x - hinge.x;
    const ry = hitPos.y - hinge.y;

    // Force vector of bullet in direction of movement
    const fx = bulletDir.x;
    const fy = bulletDir.y;

    // Torque = r x F
    const torque = rx * fy - ry * fx;

    // Scale factor for torque: bullet impulse force based on distance from hinge
    const impulse = torque * 0.1;

    this.doorAngularVelocity[doorId] = (this.doorAngularVelocity[doorId] || 0) + impulse;

    // Ensure the door max swing allows swinging in the direction of impulse if closed or uninitialized
    const currentAngle = this.doorCurrentAngles[doorId] || 0;
    const sign = impulse >= 0 ? 1 : -1;

    if (!this.doorMaxSwing[doorId] || Math.abs(currentAngle) < 0.05) {
      this.doorMaxSwing[doorId] = sign * (Math.PI * 0.75);
    } else if ((this.doorMaxSwing[doorId] > 0 && sign < 0) || (this.doorMaxSwing[doorId] < 0 && sign > 0)) {
      if (Math.abs(currentAngle) < 0.2) {
        this.doorMaxSwing[doorId] = sign * (Math.PI * 0.75);
      }
    }
  }

  public damageWall(id: string, damage: number) {
    if (this.breakableHealth[id] !== undefined) {
      const prevHealth = this.breakableHealth[id];
      this.breakableHealth[id] -= damage;
      if (prevHealth > 0 && this.breakableHealth[id] <= 0) {
        this.markWallsDirty();
      }
    }
  }

  public damageWallOrDoorSpot(
    seg: LineSegment,
    hitPos: Vector2,
    bulletDir: Vector2,
    spotRadius: number = 15
  ): { punctured: boolean; detachedChunks: DetachedChunk[] } {
    const surface = seg.doorId ?? seg.id?.match(/^seg_\d+/)?.[0] ?? seg.id ?? seg;
    const pos = this.toClosedPosition(seg, hitPos);
    const spotIdx = this.damagedSpots.findIndex(spot =>
      spot.surface === surface && pos.distSq(spot.pos) <= spotRadius * spotRadius);

    if (spotIdx !== -1) {
      this.damagedSpots.splice(spotIdx, 1);
      return { punctured: true, ...this.breakWallChunk(seg, hitPos, 2) };
    }
    this.damagedSpots.push({ surface, pos: pos.clone() });
    this.dentWallChunk(seg, hitPos, bulletDir, 1, 1);
    return { punctured: false, detachedChunks: [] };
  }

  private toClosedPosition(seg: LineSegment, point: Vector2): Vector2 {
    if (!seg.doorId) return point;
    return rotateAround(point, this.doorHinges[seg.doorId], -this.getDoorAngle(seg.doorId));
  }

  private breakDoor(doorId: string, closedHit: Vector2, chunkSize: number): DetachedChunk[] {
    const hinge = this.doorHinges[doorId];
    const axis = this.doorAxes[doorId];
    const angle = this.getDoorAngle(doorId);
    const along = (p: Vector2) => p.sub(hinge).dot(axis);
    const start = along(closedHit) - chunkSize / 2;
    const end = start + chunkSize;
    const detached: DetachedChunk[] = [];
    const retained: LineSegment[] = [];
    for (const segment of this.allSegments) {
      if (segment.doorId !== doorId) {
        retained.push(segment);
        continue;
      }
      // Project onto the original leaf. A dent can make a segment diagonal
      // or even point back toward the hinge.
      const a = along(segment.p1);
      const b = along(segment.p2);
      const near = a <= b ? segment.p1 : segment.p2;
      const far = a <= b ? segment.p2 : segment.p1;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const cut = (at: number) => near.add(far.sub(near).mul((at - lo) / (hi - lo)));
      if (lo < start) {
        const p2 = hi <= start ? far : cut(start);
        retained.push({ ...segment, p1: near, p2, isBrokenDoor: true, hasHandle: false });
      }
      if (hi > end) {
        const p1 = lo >= end ? near : cut(end);
        detached.push({
          p1: rotateAround(p1, hinge, angle), p2: rotateAround(far, hinge, angle),
          isDoor: true, hasHandle: segment.hasHandle,
        });
      }
    }
    this.allSegments = retained;
    this.damagedSpots = this.damagedSpots.filter(spot => spot.surface !== doorId || along(spot.pos) < start);
    this.doorIsBroken[doorId] = true;
    this.markWallsDirty();
    return detached;
  }

  public breakWallChunk(seg: LineSegment, hitPos: Vector2, chunkSize: number = 15): { detachedChunks: DetachedChunk[] } {
    if (seg.doorId) {
      return { detachedChunks: this.breakDoor(seg.doorId, this.toClosedPosition(seg, hitPos), chunkSize) };
    }

    // Standard wall breaking logic for non-door walls
    const idx = this.allSegments.findIndex(s => (s.id && seg.id) ? s.id === seg.id : s === seg);
    if (idx === -1) return { detachedChunks: [] };
    
    const originalSeg = this.allSegments[idx];
    this.allSegments.splice(idx, 1);
    
    const dx = originalSeg.p2.x - originalSeg.p1.x;
    const dy = originalSeg.p2.y - originalSeg.p1.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    
    const detachedChunks: DetachedChunk[] = [];

    if (len <= chunkSize) {
      // Too small to split, just destroy it
      detachedChunks.push({ p1: seg.p1, p2: seg.p2, isDoor: false, hasHandle: originalSeg.hasHandle });
      this.markWallsDirty();
      return { detachedChunks };
    }
    
    const dirX = dx / len;
    const dirY = dy / len;
    
    const distHit = Math.sqrt((hitPos.x - seg.p1.x)**2 + (hitPos.y - seg.p1.y)**2);
    
    const split1EndDist = distHit - chunkSize / 2;
    const split2StartDist = distHit + chunkSize / 2;
    
    if (split1EndDist > 2) {
      this.allSegments.push({
        ...originalSeg,
        p1: originalSeg.p1,
        p2: new Vector2(originalSeg.p1.x + dirX * split1EndDist, originalSeg.p1.y + dirY * split1EndDist),
        id: originalSeg.id ? originalSeg.id + '_a' : undefined,
        isDoor: false,
        hasHandle: false
      });
    }
    
    if (split2StartDist < len - 2) {
      this.allSegments.push({
        ...originalSeg,
        p1: new Vector2(originalSeg.p1.x + dirX * split2StartDist, originalSeg.p1.y + dirY * split2StartDist),
        p2: originalSeg.p2,
        id: originalSeg.id ? originalSeg.id + '_b' : undefined,
        isDoor: false
      });
    }

    this.markWallsDirty();
    return { detachedChunks };
  }

  public shatterWindow(baseId: string): DetachedChunk[] {
    const toShatter = this.allSegments.filter(s => s.id && s.id.startsWith(baseId) && s.isWindow);
    const detachedChunks = [];
    for (const seg of toShatter) {
       const idx = this.allSegments.indexOf(seg);
       if (idx !== -1) {
         this.allSegments.splice(idx, 1);
       }
       // Break the remaining window pieces into small chunks of varying sizes for debris
       const len = seg.p1.dist(seg.p2);
       const dir = len > 0 ? seg.p2.sub(seg.p1).normalize() : new Vector2(1, 0);
       let currentLen = 0;
       
       while (currentLen < len - 0.1) {
         const shardLen = Math.min(len - currentLen, 0.5 + Math.random() * 5.5); // 0.5 to 6px shards
         const p1 = seg.p1.add(dir.mul(currentLen));
         const p2 = seg.p1.add(dir.mul(currentLen + shardLen));
         detachedChunks.push({ p1, p2, isDoor: false, hasHandle: false });
         currentLen += shardLen;
       }
    }
    if (toShatter.length > 0) {
      this.markWallsDirty();
    }
    return detachedChunks;
  }

  public dentWallChunk(seg: LineSegment, hitPos: Vector2, bulletDir: Vector2, radius: number = 12, depth: number = 10) {
    const original = seg.doorId ? this.allSegments.find(s => s.id === seg.id) : seg;
    if (!original) return;
    const dir = seg.doorId ? bulletDir.rotate(-this.getDoorAngle(seg.doorId)) : bulletDir;
    if (dentSegmentList(this.allSegments, original, this.toClosedPosition(seg, hitPos), dir, radius, depth)) {
      this.markWallsDirty();
    }
  }

  isDoorClosed(doorId: string): boolean {
    const currentAngle = this.doorCurrentAngles[doorId] || 0;
    const angVel = this.doorAngularVelocity[doorId] || 0;
    return !this.doorIsBroken[doorId] && Math.abs(currentAngle) < 0.25 && Math.abs(angVel) < 0.1;
  }

  getDoorAngle(doorId: string): number {
    return this.doorCurrentAngles[doorId] || 0;
  }

  getDoorAngularVelocity(doorId: string): number {
    return this.doorAngularVelocity[doorId] || 0;
  }

  getRotatedDoorSegment(doorId: string): LineSegment | null {
    return this.getSegments().find((s) => s.isDoor && s.hasHandle !== false && (s.doorId || s.id) === doorId) ?? null;
  }

  getDoorHandleWorldPos(doorId: string): Vector2 | null {
    const seg = this.getRotatedDoorSegment(doorId);
    return seg ? getDoorHandlePos(seg) : null;
  }

  interactDoorById(doorId: string, worldX: number, worldY: number): void {
    const nearestDoorSeg = this.allSegments.find(s =>
      s.isDoor && s.hasHandle !== false && (s.doorId || s.id) === doorId
    );
    if (!nearestDoorSeg) return;

    const doorsToOpen = [nearestDoorSeg];
    const axis = nearestDoorSeg.p2.sub(this.doorHinges[doorId] ?? nearestDoorSeg.p1);
    for (const seg of this.allSegments) {
      const id = seg.doorId ?? seg.id;
      if (!seg.isDoor || seg.hasHandle === false || !id || id === doorId) continue;
      if (seg.p2.distSq(nearestDoorSeg.p2) >= 0.01) continue;
      // Only collinear, opposing leaves make a double door.
      const otherAxis = seg.p2.sub(this.doorHinges[id] ?? seg.p1);
      if (axis.normalize().dot(otherAxis.normalize()) < -0.99) doorsToOpen.push(seg);
    }

    const opening = this.isDoorClosed(doorId);
    if (opening) soundSystem.playDoorOpen(getDoorHandlePos(nearestDoorSeg), new Vector2(worldX, worldY));

    for (const doorSeg of doorsToOpen) {
      const id = doorSeg.doorId || doorSeg.id!;
      const currentAngle = this.doorCurrentAngles[id] || 0;
      if (opening) {
        if (!this.isDoorClosed(id)) continue;
        const hinge = this.doorHinges[id] ?? doorSeg.p1;
        const axis = doorSeg.p2.sub(hinge);
        const dot = (hinge.y - worldY) * axis.x - (hinge.x - worldX) * axis.y;
        const sign = dot > 0 ? 1 : -1;

        this.doorMaxSwing[id] = sign * (Math.PI * 0.75);
        this.doorAngularVelocity[id] = DOOR_DRAG * (sign * OPEN_ANGLE - currentAngle);
      } else {
        // Reach the latch even after a strong push, or when reversing mid-swing.
        const sign = Math.sign(currentAngle || this.doorAngularVelocity[id]);
        this.doorAngularVelocity[id] = -DOOR_DRAG * (currentAngle + sign * LATCH_OVERSHOOT);
      }
    }
  }

  findNearestDoor(
    worldX: number,
    worldY: number,
    radius: number
  ): { doorId: string; seg: LineSegment; distSq: number } | null {
    let nearestDistSq = Infinity;
    let nearestDoorId: string | null = null;
    let nearestDoorSeg: LineSegment | null = null;

    for (const seg of this.getSegments()) {
      if (seg.isDoor && (seg.doorId || seg.id)) {
        const doorId = seg.doorId || seg.id!;
        const px = seg.p2.x - seg.p1.x;
        const py = seg.p2.y - seg.p1.y;
        const l2 = px * px + py * py;
        let u = l2 === 0 ? 0 : ((worldX - seg.p1.x) * px + (worldY - seg.p1.y) * py) / l2;
        u = Math.max(0, Math.min(1, u));

        const closestX = seg.p1.x + u * px;
        const closestY = seg.p1.y + u * py;
        const distSq = (worldX - closestX) ** 2 + (worldY - closestY) ** 2;

        if (distSq <= radius ** 2 && distSq < nearestDistSq) {
          nearestDistSq = distSq;
          nearestDoorId = doorId;
          nearestDoorSeg = seg;
        }
      }
    }

    if (!nearestDoorId || !nearestDoorSeg) return null;
    return { doorId: nearestDoorId, seg: nearestDoorSeg, distSq: nearestDistSq };
  }

  public updateDoorTooltips(
    player: Player,
    walls: LineSegment[],
    largeCabinets: LargeCabinet[] = []
  ) {
    this.doorTooltipPositions = [];
    this.doorProximityPositions = [];

    const proximityRange = this.tileSize * INTERACT_PROXIMITY_FADE_TILES;
    let nearestProximityHandle: Vector2 | null = null;
    let nearestProximityDist = Infinity;

    for (const seg of this.getSegments()) {
      if (!seg.isDoor || seg.hasHandle === false || !(seg.doorId || seg.id)) continue;

      const handlePos = getDoorHandlePos(seg);
      const dist = player.pos.dist(handlePos);
      if (dist > proximityRange) continue;
      if (!isPointInFOV(player, handlePos, walls, largeCabinets)) continue;

      if (!canReach(player.pos, handlePos, walls, largeCabinets, seg.doorId ?? seg.id)) continue;
      if (dist < nearestProximityDist) {
        nearestProximityDist = dist;
        nearestProximityHandle = handlePos;
      }
    }

    if (nearestProximityHandle) {
      this.doorProximityPositions.push(nearestProximityHandle);
    }

    const nearest = this.findReachableDoor(player, walls, largeCabinets);
    if (nearest) this.doorTooltipPositions.push(getDoorHandlePos(nearest.seg));
  }

  findReachableDoor(player: Player, walls: LineSegment[], largeCabinets: LargeCabinet[]) {
    let nearest: { doorId: string; seg: LineSegment; distSq: number } | null = null;
    for (const seg of walls) {
      const doorId = seg.doorId ?? seg.id;
      if (!seg.isDoor || seg.hasHandle === false || !doorId) continue;
      const handle = getDoorHandlePos(seg);
      const distSq = player.pos.distSq(handle);
      if (distSq > (player.radius + 24) ** 2 || (nearest && distSq >= nearest.distSq)) continue;
      if (!isPointInFOV(player, handle, walls, largeCabinets)) continue;
      if (!canReach(player.pos, handle, walls, largeCabinets, doorId)) continue;
      nearest = { doorId, seg, distSq };
    }
    return nearest;
  }

  public interact(worldX: number, worldY: number, radius: number = 150) {
    const nearest = this.findNearestDoor(worldX, worldY, radius);
    if (!nearest) return;

    this.interactDoorById(nearest.doorId, worldX, worldY);
  }
}
