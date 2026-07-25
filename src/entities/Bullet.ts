import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';

export class Bullet {
  startPos: Vector2;
  targetPos: Vector2;
  pos: Vector2;
  dir: Vector2;
  speed: number;
  totalDistance: number;
  distanceTraveled: number = 0;
  active: boolean = true;
  
  constructor(startPos: Vector2, targetPos: Vector2, speed: number = 6000) {
    this.startPos = startPos;
    this.targetPos = targetPos;
    this.pos = startPos;
    this.speed = speed;
    
    const diff = targetPos.sub(startPos);
    this.totalDistance = diff.mag();
    if (this.totalDistance > 0) {
      this.dir = diff.normalize();
    } else {
      this.dir = new Vector2(1, 0);
    }
  }
  
  update(dt: number, _walls?: LineSegment[]): null {
    if (!this.active) return null;
    
    const moveDist = this.speed * dt;
    this.distanceTraveled += moveDist;
    
    if (this.distanceTraveled >= this.totalDistance) {
      this.pos = this.targetPos;
      this.active = false;
    } else {
      this.pos = this.pos.add(this.dir.mul(moveDist));
    }
    
    return null;
  }
}
