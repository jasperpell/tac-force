import type { LineSegment } from './Raycaster';
import { Raycaster, dentSegmentList } from './Raycaster';
import type { SmallCabinetData, LargeCabinetData, Room, PlayBounds } from './MapGenerator';
import { MapGenerator } from './MapGenerator';
import { Vector2 } from './Vector2';
import { soundSystem } from './SoundSystem';
import { isPointInFOV } from '../entities/Cash';
import type { Player } from '../entities/Player';
import type { LargeCabinet } from '../entities/LargeCabinet';
import { INTERACT_PROXIMITY_FADE_TILES } from './InteractTooltip';

export function getDoorHandlePos(seg: LineSegment): Vector2 {
  const dx = seg.p2.x - seg.p1.x;
  const dy = seg.p2.y - seg.p1.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return seg.p2.clone();

  const dirX = dx / len;
  const dirY = dy / len;
  const offset = 4;

  return new Vector2(seg.p2.x - dirX * offset, seg.p2.y - dirY * offset);
}

export function getDoorApproachPos(seg: LineSegment, fromPos: Vector2, standOff: number = 4): Vector2 {
  const handlePos = getDoorHandlePos(seg);
  const dx = seg.p2.x - seg.p1.x;
  const dy = seg.p2.y - seg.p1.y;
  const nx = -dy;
  const ny = dx;
  const toFrom = fromPos.sub(handlePos);
  const sign = toFrom.x * nx + toFrom.y * ny >= 0 ? 1 : -1;
  const len = Math.sqrt(nx * nx + ny * ny);
  if (len === 0) return handlePos;

  return new Vector2(
    handlePos.x + (nx / len) * sign * standOff,
    handlePos.y + (ny / len) * sign * standOff
  );
}

export type DamagedSpot = {
  id?: string;
  rootId?: string;
  pos: Vector2;
  segDist: number;
  damage: number;
};

export class Map {
  public tileSize = 40;
  public width: number;
  public height: number;
  
  public spawnRoom: Room;
  public spawnEdge: number;
  public rooms: Room[] = [];
  public playBounds: PlayBounds;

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
  public damagedSpots: DamagedSpot[] = [];
  public doorTooltipPositions: Vector2[] = [];
  public doorProximityPositions: Vector2[] = [];

  constructor(width: number, height: number) {
    const data = MapGenerator.generate(width, height, this.tileSize);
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

    const pos = new Vector2(x, y);
    for (const wall of this.getSegments()) {
      const ab = wall.p2.sub(wall.p1);
      const abMagSq = ab.magSq();
      if (abMagSq === 0) continue;
      const p_a = pos.sub(wall.p1);
      let t = p_a.dot(ab) / abMagSq;
      t = Math.max(0, Math.min(1, t));
      const closestPoint = wall.p1.add(ab.mul(t));

      if (pos.distSq(closestPoint) < radius * radius) {
        return false;
      }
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

    for (const id in this.doorCurrentAngles) {
      if (this.doorAngularVelocity[id] === undefined) {
        this.doorAngularVelocity[id] = 0;
      }

      const prevV = this.doorAngularVelocity[id];
      const prevAngle = this.doorCurrentAngles[id];
      let v = prevV;
      let current = prevAngle;

      // Friction
      v -= v * 5 * dt;

      let newCurrent = current + v * dt;

      // Skip wall collision checks for stationary doors
      if (Math.abs(v) <= 0.001 && Math.abs(newCurrent - prevAngle) <= 0.0001) {
        if (prevV !== 0) {
          this.doorAngularVelocity[id] = 0;
        }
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
              const dx = seg.p2.x - seg.p1.x;
              const dy = seg.p2.y - seg.p1.y;
              const baseAngle = Math.atan2(dy, dx);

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
              const cosA = Math.cos(newCurrent);
              const sinA = Math.sin(newCurrent);

              const p1Rel = seg.p1.sub(hinge);
              const p1Rot = new Vector2(
                hinge.x + (p1Rel.x * cosA - p1Rel.y * sinA),
                hinge.y + (p1Rel.x * sinA + p1Rel.y * cosA)
              );

              const p2Rel = seg.p2.sub(hinge);
              const p2Rot = new Vector2(
                hinge.x + (p2Rel.x * cosA - p2Rel.y * sinA),
                hinge.y + (p2Rel.x * sinA + p2Rel.y * cosA)
              );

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
      if (seg.isDoor) {
        const doorId = seg.doorId || seg.id;
        if (doorId && this.doorHinges[doorId]) {
          const currentAngle = this.doorCurrentAngles[doorId] || 0;
          if (Math.abs(currentAngle) > 0.001) {
            const hinge = this.doorHinges[doorId];
            const cosA = Math.cos(currentAngle);
            const sinA = Math.sin(currentAngle);
            
            const rotatePoint = (p: Vector2) => {
              const dx = p.x - hinge.x;
              const dy = p.y - hinge.y;
              const nx = dx * cosA - dy * sinA;
              const ny = dx * sinA + dy * cosA;
              return new Vector2(hinge.x + nx, hinge.y + ny);
            };

            return {
              ...seg,
              p1: rotatePoint(seg.p1),
              p2: rotatePoint(seg.p2)
            };
          }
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
  ): { punctured: boolean; detachedChunks: { p1: Vector2; p2: Vector2; isDoor: boolean; hasHandle?: boolean }[] } {
    const segId = seg.id;
    const rootId = segId ? segId.match(/^(seg_\d+)/)?.[1] || segId : undefined;
    const segDist = hitPos.dist(seg.p1);

    const spotIdx = this.damagedSpots.findIndex(spot => {
      if (hitPos.dist(spot.pos) <= spotRadius) return true;
      if (segId && spot.id && (segId === spot.id || (rootId && spot.rootId && rootId === spot.rootId))) {
        if (Math.abs(segDist - spot.segDist) <= spotRadius) return true;
      }
      return false;
    });

    if (spotIdx !== -1) {
      this.damagedSpots.splice(spotIdx, 1);
      const res = this.breakWallChunk(seg, hitPos, 2);
      if ((seg.isDoor || seg.isBrokenDoor) && (rootId || segId)) {
        this.doorIsBroken[rootId || segId!] = true;
      }
      return { punctured: true, detachedChunks: res.detachedChunks };
    } else {
      this.damagedSpots.push({
        id: segId,
        rootId,
        pos: hitPos.clone(),
        segDist,
        damage: 0.5
      });
      this.dentWallChunk(seg, hitPos, bulletDir, 1, 1);
      return { punctured: false, detachedChunks: [] };
    }
  }

  public breakWallChunk(seg: LineSegment, hitPos: Vector2, chunkSize: number = 15): { detachedChunks: { p1: Vector2, p2: Vector2, isDoor: boolean, hasHandle?: boolean }[] } {
    const isDoor = seg.isDoor || false;
    const doorId = seg.doorId || seg.id;

    if (isDoor && doorId && this.doorHinges[doorId]) {
      const hinge = this.doorHinges[doorId];
      const doorSegments = this.allSegments.filter(s => (s.doorId || s.id) === doorId);
      
      const distHit = hitPos.dist(hinge);
      const split1EndDist = distHit - chunkSize / 2;
      const split2StartDist = distHit + chunkSize / 2;

      let detachedChunks: { p1: Vector2, p2: Vector2, isDoor: boolean, hasHandle?: boolean }[] = [];

      for (const s of doorSegments) {
        const idx = this.allSegments.indexOf(s);
        if (idx !== -1) {
          this.allSegments.splice(idx, 1);
        }

        const d1 = s.p1.dist(hinge);
        const d2 = s.p2.dist(hinge);
        const sMin = Math.min(d1, d2);
        const sMax = Math.max(d1, d2);

        const dir = s.p2.sub(s.p1).mag() > 0 ? s.p2.sub(s.p1).normalize() : new Vector2(1, 0);

        if (sMax <= split1EndDist) {
          // Completely before the hole (connected to hinge) -> keep on door
          this.allSegments.push(s);
        } else if (sMin >= split2StartDist) {
          // Completely beyond the hole -> broken off chunk (becomes debris)
          detachedChunks.push({ p1: s.p1, p2: s.p2, isDoor: true, hasHandle: s.hasHandle });
        } else {
          // Straddles the hole -> split into hinge part & broken off part
          const cut1Dist = Math.max(0, split1EndDist - sMin);
          const cut2Dist = Math.min(sMax - sMin, split2StartDist - sMin);

          if (cut1Dist > 1) {
            const p1End = s.p1.add(dir.mul(cut1Dist));
            this.allSegments.push({
              ...s,
              p1: s.p1,
              p2: p1End,
              isDoor: true,
              isBrokenDoor: true,
              hasHandle: false
            });
          }

          if (cut2Dist < (sMax - sMin) - 1) {
            const p2Start = s.p1.add(dir.mul(cut2Dist));
            detachedChunks.push({
              p1: p2Start,
              p2: s.p2,
              isDoor: true,
              hasHandle: s.hasHandle
            });
          }
        }
      }

      if (doorSegments.length > 0) {
        this.markWallsDirty();
      }
      return { detachedChunks };
    }

    // Standard wall breaking logic for non-door walls
    const idx = this.allSegments.findIndex(s => (s.id && seg.id) ? s.id === seg.id : s === seg);
    if (idx === -1) return { detachedChunks: [] };
    
    const originalSeg = this.allSegments[idx];
    this.allSegments.splice(idx, 1);
    
    const dx = originalSeg.p2.x - originalSeg.p1.x;
    const dy = originalSeg.p2.y - originalSeg.p1.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    
    let detachedChunks: { p1: Vector2, p2: Vector2, isDoor: boolean, hasHandle?: boolean }[] = [];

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

  public shatterWindow(baseId: string): { p1: Vector2, p2: Vector2, isDoor: boolean, hasHandle?: boolean }[] {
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
    if (dentSegmentList(this.allSegments, seg, hitPos, bulletDir, radius, depth)) {
      this.markWallsDirty();
    }
  }

  isDoorClosed(doorId: string): boolean {
    const currentAngle = this.doorCurrentAngles[doorId] || 0;
    const angVel = this.doorAngularVelocity[doorId] || 0;
    return Math.abs(currentAngle) < 0.25 && Math.abs(angVel) < 0.1;
  }

  getDoorAngle(doorId: string): number {
    return this.doorCurrentAngles[doorId] || 0;
  }

  getDoorAngularVelocity(doorId: string): number {
    return this.doorAngularVelocity[doorId] || 0;
  }

  getRotatedDoorSegment(doorId: string): LineSegment | null {
    return this.getSegments().find((s) => s.isDoor && (s.doorId || s.id) === doorId) ?? null;
  }

  getDoorHandleWorldPos(doorId: string): Vector2 | null {
    const seg = this.getRotatedDoorSegment(doorId);
    return seg ? getDoorHandlePos(seg) : null;
  }

  interactDoorById(doorId: string, worldX: number, worldY: number): void {
    const nearestDoorSeg = this.allSegments.find((s) => (s.doorId || s.id) === doorId);
    if (!nearestDoorSeg) return;

    const doorsToOpen = [nearestDoorSeg];

    for (const seg of this.allSegments) {
      if (seg.isDoor && (seg.doorId || seg.id) !== doorId && seg.p2.distSq(nearestDoorSeg.p2) < 0.01) {
        doorsToOpen.push(seg);
      }
    }

    let soundPlayed = false;

    for (const doorSeg of doorsToOpen) {
      const id = doorSeg.doorId || doorSeg.id!;
      const currentAngle = this.doorCurrentAngles[id] || 0;
      if (Math.abs(currentAngle) < 0.05 && Math.abs(this.doorAngularVelocity[id] || 0) < 0.1) {
        const dx = doorSeg.p2.x - doorSeg.p1.x;
        const dy = doorSeg.p2.y - doorSeg.p1.y;

        const nx = -dy;
        const ny = dx;

        const px = doorSeg.p1.x - worldX;
        const py = doorSeg.p1.y - worldY;

        const dot = px * nx + py * ny;
        const sign = dot > 0 ? 1 : -1;

        this.doorMaxSwing[id] = sign * (Math.PI * 0.75);
        this.doorAngularVelocity[id] = sign * 1.5;

        if (!soundPlayed) {
          soundSystem.playDoorOpen(getDoorHandlePos(doorSeg), new Vector2(worldX, worldY));
          soundPlayed = true;
        }
      } else {
        const sign = Math.sign(currentAngle) || 1;
        this.doorAngularVelocity[id] = (this.doorAngularVelocity[id] || 0) - sign * (Math.PI * 2.5);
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
      if (!seg.isDoor || !(seg.doorId || seg.id)) continue;

      const handlePos = getDoorHandlePos(seg);
      const dist = player.pos.dist(handlePos);
      if (dist > proximityRange) continue;
      if (!isPointInFOV(player, handlePos, walls, largeCabinets)) continue;

      if (dist < nearestProximityDist) {
        nearestProximityDist = dist;
        nearestProximityHandle = handlePos;
      }
    }

    if (nearestProximityHandle) {
      this.doorProximityPositions.push(nearestProximityHandle);
    }

    const nearest = this.findNearestDoor(player.pos.x, player.pos.y, 20);
    if (!nearest) return;

    const handlePos = getDoorHandlePos(nearest.seg);
    if (isPointInFOV(player, handlePos, walls, largeCabinets)) {
      this.doorTooltipPositions.push(handlePos);
    }
  }
  
  public interact(worldX: number, worldY: number, radius: number = 150) {
    const nearest = this.findNearestDoor(worldX, worldY, radius);
    if (!nearest) return;

    this.interactDoorById(nearest.doorId, worldX, worldY);
  }
}
