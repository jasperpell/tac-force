import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';

export interface BulletImpact {
  hitPos: Vector2;
  normal?: Vector2;
}

export class Bullet {
  pos: Vector2;
  dir: Vector2;
  speed: number;
  distanceTraveled: number = 0;
  maxDistance: number = 1000;
  active: boolean = true;
  
  constructor(pos: Vector2, dir: Vector2, speed: number = 1500) {
    this.pos = pos;
    this.dir = dir;
    this.speed = speed;
  }
  
  update(dt: number, walls: LineSegment[]): BulletImpact | null {
    if (!this.active) return null;
    
    const moveDist = this.speed * dt;
    
    let hitSomething = false;
    let closestParam = moveDist;
    let hitWall: LineSegment | null = null;

    for (const wall of walls) {
      const hit = Raycaster.getIntersection(this.pos, this.dir, wall);
      if (hit && hit.param > 0 && hit.param < closestParam) {
        closestParam = hit.param;
        hitSomething = true;
        hitWall = wall;
      }
    }
    
    if (hitSomething && hitWall) {
      this.pos = this.pos.add(this.dir.mul(closestParam));
      this.active = false;

      const wallVec = hitWall.p2.sub(hitWall.p1);
      let normal = new Vector2(-wallVec.y, wallVec.x).normalize();
      if (this.dir.dot(normal) > 0) {
        normal = normal.mul(-1);
      }
      return { hitPos: this.pos, normal };
    }
    
    this.pos = this.pos.add(this.dir.mul(moveDist));
    this.distanceTraveled += moveDist;
    if (this.distanceTraveled >= this.maxDistance) {
      this.active = false;
      return { hitPos: this.pos };
    }

    return null;
  }
}
