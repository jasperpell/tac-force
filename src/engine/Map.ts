import type { LineSegment } from './Raycaster';
import { Raycaster } from './Raycaster';
import { MapGenerator } from './MapGenerator';
import { Vector2 } from './Vector2';
import { soundSystem } from './SoundSystem';

export class Map {
  public tileSize = 40;
  public width: number;
  public height: number;
  
  public spawnRoom: { x: number; y: number; w: number; h: number; centerX: number; centerY: number };

  private allSegments: LineSegment[] = [];
  
  public breakableHealth: Record<string, number> = {};
  public doorCurrentAngles: Record<string, number> = {}; 
  public doorAngularVelocity: Record<string, number> = {};
  public doorMaxSwing: Record<string, number> = {};

  constructor(width: number, height: number) {
    const data = MapGenerator.generate(width, height, this.tileSize);
    this.width = data.width;
    this.height = data.height;
    
    this.spawnRoom = data.rooms[0];
    this.allSegments = data.segments;
    
    for (const seg of this.allSegments) {
      if (!seg.id) continue;
      if (seg.isBreakable) {
        this.breakableHealth[seg.id] = 100;
      }
      if (seg.isDoor) {
        this.doorCurrentAngles[seg.id] = 0;
        this.doorAngularVelocity[seg.id] = 0;
      }
    }
  }

  public update(dt: number, playerPos: Vector2) {
    for (const id in this.doorCurrentAngles) {
      if (this.doorAngularVelocity[id] === undefined) {
        this.doorAngularVelocity[id] = 0;
      }
      
      let v = this.doorAngularVelocity[id];
      let current = this.doorCurrentAngles[id];
      
      // Friction
      v -= v * 5 * dt;
      
      let newCurrent = current + v * dt;
      
      // Collision detection against walls
      const seg = this.allSegments.find(s => s.id === id);
      if (seg) {
        const dx = seg.p2.x - seg.p1.x;
        const dy = seg.p2.y - seg.p1.y;
        const cosA = Math.cos(newCurrent);
        const sinA = Math.sin(newCurrent);
        const nx = dx * cosA - dy * sinA;
        const ny = dx * sinA + dy * cosA;
        const doorDir = new Vector2(nx, ny);
        
        const baseAngle = Math.atan2(dy, dx);
        
        let collided = false;
        for (const wall of this.allSegments) {
          if (wall.id === id) continue;
          
          const isHingeP1 = wall.p1.distSq(seg.p1) < 0.1;
          const isHingeP2 = wall.p2.distSq(seg.p1) < 0.1;
          
          if (isHingeP1 || isHingeP2) {
            // Check angular collision for walls sharing the hinge
            const wx = isHingeP1 ? wall.p2.x - wall.p1.x : wall.p1.x - wall.p2.x;
            const wy = isHingeP1 ? wall.p2.y - wall.p1.y : wall.p1.y - wall.p2.y;
            
            const wallAngle = Math.atan2(wy, wx);
            let relAngle = wallAngle - baseAngle;
            
            // Normalize relAngle to (-PI, PI]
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
            // Standard raycast for walls not sharing the hinge
            const hit = Raycaster.getIntersection(seg.p1, doorDir, wall);
            if (hit && hit.param > 0 && hit.param <= 1.0) {
              collided = true;
              break;
            }
          }
        }
        
        if (collided) {
          newCurrent = current;
          v *= -0.3; // bounce off the wall dynamically
        }
      }
      
      current = newCurrent;
      
      const maxSwing = this.doorMaxSwing[id];
      if (maxSwing) {
        if (maxSwing > 0) {
          if (current >= maxSwing) {
            current = maxSwing;
            v *= -0.3; // Bounce off the wall
          } else if (current <= 0) {
            if (this.doorCurrentAngles[id] > 0.05 || Math.abs(v) > 0.1) {
               // Only slam if it was open or moving
               const seg = this.allSegments.find(s => s.id === id);
               const dist = seg ? seg.p1.dist(playerPos) : 0;
               soundSystem.playDoorSlam(dist, v);
            }
            current = 0;
            v = 0; // Lock shut when hitting frame
          }
        } else {
          if (current <= maxSwing) {
            current = maxSwing;
            v *= -0.3;
          } else if (current >= 0) {
            if (this.doorCurrentAngles[id] < -0.05 || Math.abs(v) > 0.1) {
               const seg = this.allSegments.find(s => s.id === id);
               const dist = seg ? seg.p1.dist(playerPos) : 0;
               soundSystem.playDoorSlam(dist, v);
            }
            current = 0;
            v = 0; // Lock shut when hitting frame
          }
        }
      }
      
      this.doorCurrentAngles[id] = current;
      this.doorAngularVelocity[id] = v;
    }
  }

  public getSegments(): LineSegment[] {
    return this.allSegments.filter(seg => {
      if (!seg.id) return true;
      if (seg.isBreakable && this.breakableHealth[seg.id] !== undefined && this.breakableHealth[seg.id] <= 0) {
        return false;
      }
      return true;
    }).map(seg => {
      if (seg.isDoor && seg.id) {
        const currentAngle = this.doorCurrentAngles[seg.id] || 0;
        if (Math.abs(currentAngle) > 0.001) {
          const dx = seg.p2.x - seg.p1.x;
          const dy = seg.p2.y - seg.p1.y;
          
          const cosA = Math.cos(currentAngle);
          const sinA = Math.sin(currentAngle);
          
          const nx = dx * cosA - dy * sinA;
          const ny = dx * sinA + dy * cosA;
          
          return {
            ...seg,
            p2: new Vector2(seg.p1.x + nx, seg.p1.y + ny)
          };
        }
      }
      return seg;
    });
  }

  public pushDoor(id: string, pushDir: Vector2, pushDist: number, closestPoint: Vector2) {
    const seg = this.allSegments.find(s => s.id === id);
    if (!seg) return;

    // Only pushable if it's already cracked open, or if it's a broken (permanently unlocked) door
    if (Math.abs(this.doorCurrentAngles[id] || 0) > 0.05 || Math.abs(this.doorAngularVelocity[id] || 0) > 0.1 || seg.isBrokenDoor) {
      // Force applied is opposite to the direction the player is pushed
      const fx = -pushDir.x * pushDist;
      const fy = -pushDir.y * pushDist;
      
      // Vector from hinge to the point of collision
      const rx = closestPoint.x - seg.p1.x;
      const ry = closestPoint.y - seg.p1.y;
      
      // Torque = r x F
      const torque = rx * fy - ry * fx;
      
      // Apply torque as impulse to angular velocity
      this.doorAngularVelocity[id] = (this.doorAngularVelocity[id] || 0) + torque * 0.15;
    }
  }

  public damageWall(id: string, damage: number) {
    if (this.breakableHealth[id] !== undefined) {
      this.breakableHealth[id] -= damage;
    }
  }

  public breakWallChunk(seg: LineSegment, hitPos: Vector2, chunkSize: number = 15): { detachedChunks: { p1: Vector2, p2: Vector2, isDoor: boolean, hasHandle?: boolean }[] } {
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
      if (originalSeg.isDoor) {
        detachedChunks.push({ p1: seg.p1, p2: seg.p2, isDoor: true, hasHandle: originalSeg.hasHandle });
      }
      return { detachedChunks };
    }
    
    const dirX = dx / len;
    const dirY = dy / len;
    
    // hitPos is in world space (matches seg, which may be rotated if it's a door)
    // The hinge is always originalSeg.p1 (which is equal to seg.p1)
    const distHit = Math.sqrt((hitPos.x - seg.p1.x)**2 + (hitPos.y - seg.p1.y)**2);
    
    const split1EndDist = distHit - chunkSize / 2;
    const split2StartDist = distHit + chunkSize / 2;
    
    const isDoor = originalSeg.isDoor;
    
    if (split1EndDist > 2) {
      if (isDoor) {
        this.allSegments.push({
          ...originalSeg,
          p1: originalSeg.p1,
          p2: new Vector2(originalSeg.p1.x + dirX * split1EndDist, originalSeg.p1.y + dirY * split1EndDist),
          id: originalSeg.id,
          isDoor: true,
          isBrokenDoor: true,
          hasHandle: false
        });
      } else {
        this.allSegments.push({
          ...originalSeg,
          p1: originalSeg.p1,
          p2: new Vector2(originalSeg.p1.x + dirX * split1EndDist, originalSeg.p1.y + dirY * split1EndDist),
          id: originalSeg.id ? originalSeg.id + '_a' : undefined,
          isDoor: originalSeg.isDoor,
          hasHandle: false
        });
      }
    }
    
    if (split2StartDist < len - 2) {
      if (isDoor) {
        const rotDir = seg.p2.sub(seg.p1).normalize();
        const startP = seg.p1.add(rotDir.mul(split2StartDist));
        detachedChunks.push({ p1: startP, p2: seg.p2, isDoor: true, hasHandle: originalSeg.hasHandle });
      } else {
        this.allSegments.push({
          ...originalSeg,
          p1: new Vector2(originalSeg.p1.x + dirX * split2StartDist, originalSeg.p1.y + dirY * split2StartDist),
          p2: originalSeg.p2,
          id: originalSeg.id ? originalSeg.id + '_b' : undefined,
          isDoor: originalSeg.isDoor
        });
      }
    }

    return { detachedChunks };
  }

  public dentWallChunk(seg: LineSegment, hitPos: Vector2, bulletDir: Vector2, radius: number = 12, depth: number = 10) {
    const idx = this.allSegments.findIndex(s => s === seg);
    if (idx === -1) return;

    const isAnchor = (v: Vector2) => {
      for (const s of this.allSegments) {
        if (s.p1.distSq(v) < 0.01 || s.p2.distSq(v) < 0.01) {
          if (s.p1.dist(s.p2) > 25) return true;
        }
      }
      return false;
    };

    const len = seg.p1.dist(seg.p2);
    
    if (len > 25) {
      // It's a long segment (original wall). Carve a localized chunk out of it.
      this.allSegments.splice(idx, 1);
      
      const dir = seg.p2.sub(seg.p1).normalize();
      const distHit = hitPos.dist(seg.p1);
      
      const split1EndDist = distHit - radius;
      const split2StartDist = distHit + radius;
      
      let p1End = seg.p1;
      let p2Start = seg.p2;
      
      if (split1EndDist > 2) {
        p1End = seg.p1.add(dir.mul(split1EndDist));
        this.allSegments.push({ ...seg, p1: seg.p1, p2: p1End, id: seg.id ? seg.id + '_a' : undefined });
      }
      if (split2StartDist < len - 2) {
        p2Start = seg.p1.add(dir.mul(split2StartDist));
        this.allSegments.push({ ...seg, p1: p2Start, p2: seg.p2, id: seg.id ? seg.id + '_b' : undefined });
      }
      
      const dCenter = hitPos.add(bulletDir.mul(depth));
      this.allSegments.push({ ...seg, p1: p1End, p2: dCenter, id: seg.id ? seg.id + '_c' : undefined });
      this.allSegments.push({ ...seg, p1: dCenter, p2: p2Start, id: seg.id ? seg.id + '_d' : undefined });
      return;
    }
    
    // It's a short segment (already part of a dent). Push its closest non-anchor vertex.
    const dist1 = seg.p1.dist(hitPos);
    const dist2 = seg.p2.dist(hitPos);
    
    const candidates = [
      { v: seg.p1, d: dist1 },
      { v: seg.p2, d: dist2 }
    ].sort((a, b) => a.d - b.d);
    
    let moved = false;
    for (const cand of candidates) {
      if (cand.d < radius && !isAnchor(cand.v)) {
        const targetVertex = cand.v;
        const newPos = targetVertex.add(bulletDir.mul(depth));
        
        for (const s of this.allSegments) {
          if (s.p1.distSq(targetVertex) < 0.01) s.p1 = newPos;
          if (s.p2.distSq(targetVertex) < 0.01) s.p2 = newPos;
        }
        moved = true;
        break;
      }
    }
    
    if (!moved) {
      // Both are anchors (or too far). Split it.
      this.allSegments.splice(idx, 1);
      const newVertex = hitPos.clone();
      const newPos = newVertex.add(bulletDir.mul(depth));
      
      this.allSegments.push({ ...seg, p1: seg.p1, p2: newPos, id: seg.id ? seg.id + '_dent1' : undefined });
      this.allSegments.push({ ...seg, p1: newPos, p2: seg.p2, id: seg.id ? seg.id + '_dent2' : undefined });
    }
  }
  
  public interact(worldX: number, worldY: number, radius: number = 150) {
    let nearestDistSq = Infinity;
    let nearestDoorId: string | null = null;
    let nearestDoorSeg: LineSegment | null = null;
    
    for (const seg of this.allSegments) {
      if (seg.isDoor && seg.id) {
        const cx = (seg.p1.x + seg.p2.x) / 2;
        const cy = (seg.p1.y + seg.p2.y) / 2;
        const distSq = (worldX - cx) ** 2 + (worldY - cy) ** 2;
        
        if (distSq <= radius ** 2 && distSq < nearestDistSq) {
          nearestDistSq = distSq;
          nearestDoorId = seg.id;
          nearestDoorSeg = seg;
        }
      }
    }
    
    if (nearestDoorId && nearestDoorSeg) {
      const currentAngle = this.doorCurrentAngles[nearestDoorId] || 0;
      if (Math.abs(currentAngle) < 0.05 && Math.abs(this.doorAngularVelocity[nearestDoorId] || 0) < 0.1) {
        // Was closed, swing open ~15 degrees by giving it a velocity impulse
        const dx = nearestDoorSeg.p2.x - nearestDoorSeg.p1.x;
        const dy = nearestDoorSeg.p2.y - nearestDoorSeg.p1.y;
        
        const nx = -dy;
        const ny = dx;
        
        const px = nearestDoorSeg.p1.x - worldX;
        const py = nearestDoorSeg.p1.y - worldY;
        
        const dot = px * nx + py * ny;
        const sign = dot > 0 ? 1 : -1;
        
        this.doorMaxSwing[nearestDoorId] = sign * (Math.PI * 0.75);
        // An initial velocity of ~1.5 with friction 5 will coast for about 0.3 rad (17 degrees)
        this.doorAngularVelocity[nearestDoorId] = sign * 1.5;
        
        soundSystem.playDoorOpen(Math.sqrt(nearestDistSq));
      } else {
        // Was open, give it a big velocity towards 0 to slam it closed
        const sign = Math.sign(currentAngle) || 1;
        this.doorAngularVelocity[nearestDoorId] = -sign * 6.0;
      }
    }
  }
}
