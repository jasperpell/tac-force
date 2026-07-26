import { Vector2 } from '../engine/Vector2';
import type { LineSegment } from '../engine/Raycaster';
import { Raycaster } from '../engine/Raycaster';
import { soundSystem } from '../engine/SoundSystem';

export class Casing {
  pos: Vector2;
  vel: Vector2;
  rotationX: number = 0;
  rotationY: number = 0;
  rotationZ: number = 0;
  rotSpeedX: number = 0;
  rotSpeedY: number = 0;
  rotSpeedZ: number = 0;
  friction: number;
  isLanded: boolean = false;
  image: HTMLImageElement;
  z: number;
  velZ: number;

  constructor(pos: Vector2, vel: Vector2, image: HTMLImageElement) {
    this.pos = pos;
    this.vel = vel;
    this.image = image;
    this.rotationX = Math.random() * Math.PI * 2;
    this.rotationY = Math.random() * Math.PI * 2;
    this.rotationZ = Math.random() * Math.PI * 2;
    this.rotSpeedX = (Math.random() - 0.5) * 40; // Wild tumble
    this.rotSpeedY = (Math.random() - 0.5) * 40;
    this.rotSpeedZ = (Math.random() - 0.5) * 40;
    this.friction = 3.0 + Math.random() * 2.0; // sliding friction
    this.z = 25 + Math.random() * 5; // Start near waist/gun height
    this.velZ = 50 + Math.random() * 50; // Pop up slightly
  }

  update(dt: number, walls: LineSegment[], playerPos?: Vector2) {
    if (this.isLanded) return;

    const speed = this.vel.mag();
    if (speed < 5 && this.z <= 1 && Math.abs(this.velZ) < 5) {
      this.vel = new Vector2(0, 0);
      this.velZ = 0;
      this.rotSpeedX = 0;
      this.rotSpeedY = 0;
      this.rotSpeedZ = 0;
      // Flat on ground (align X/Y rotations to 0 or PI)
      this.rotationX = Math.round(this.rotationX / Math.PI) * Math.PI;
      this.rotationY = Math.round(this.rotationY / Math.PI) * Math.PI;
      this.isLanded = true;
      return;
    }

    const moveStep = this.vel.mul(dt);
    const moveDist = moveStep.mag();
    const moveDir = moveDist > 0 ? moveStep.mul(1 / moveDist) : new Vector2(0, 0);

    let hitSomething = false;
    let closestParam = moveDist;
    let hitNormal: Vector2 | null = null;

    for (const wall of walls) {
      const hit = Raycaster.getIntersection(this.pos, moveDir, wall);
      if (hit && hit.param >= 0 && hit.param <= closestParam) {
        closestParam = hit.param;
        hitSomething = true;

        const wallVec = wall.p2.sub(wall.p1);
        let normal = new Vector2(-wallVec.y, wallVec.x).normalize();
        if (moveDir.dot(normal) > 0) {
          normal = normal.mul(-1);
        }
        hitNormal = normal;
      }
    }

    if (hitSomething && hitNormal) {
      this.pos = this.pos.add(moveDir.mul(closestParam));
      // Bounce with damping
      const dot = this.vel.dot(hitNormal);
      const impactSpeed = Math.abs(dot);
      
      this.vel = this.vel.sub(hitNormal.mul(2 * dot)).mul(0.4); // 0.4 restitution
      if (this.vel.mag() < 15) {
        this.rotSpeedX = 0;
        this.rotSpeedY = 0;
        this.rotSpeedZ = 0;
        this.isLanded = true;
      }
      
      // Play bounce sound if impact was hard enough
      if (impactSpeed > 20 && this.z < 10) { // Only play wall bounce sound if near floor
        const dist = playerPos ? this.pos.dist(playerPos) : 0;
        const volumeMult = Math.min(1, impactSpeed / 200);
        soundSystem.playCasingBounce(dist, volumeMult);
      }
    } else {
      this.pos = this.pos.add(moveStep);
    }

    // Apply friction drag
    this.vel = this.vel.mul(Math.max(0, 1 - this.friction * dt));
    this.rotationX += this.rotSpeedX * dt;
    this.rotationY += this.rotSpeedY * dt;
    this.rotationZ += this.rotSpeedZ * dt;
    const rotDrag = Math.max(0, 1 - this.friction * dt);
    this.rotSpeedX *= rotDrag;
    this.rotSpeedY *= rotDrag;
    this.rotSpeedZ *= rotDrag;

    // Apply Z-axis physics
    this.velZ -= 300 * dt; // Gravity
    this.z += this.velZ * dt;
    
    if (this.z <= 1) { // Hit the floor (radius ~1)
      this.z = 1;
      
      if (Math.abs(this.velZ) > 20) {
        // Bounce
        this.velZ *= -0.4;
        this.vel = this.vel.mul(0.6); // Lose some lateral velocity on bounce
        
        const dist = playerPos ? this.pos.dist(playerPos) : 0;
        const volumeMult = Math.min(1, Math.abs(this.velZ) / 150);
        soundSystem.playCasingBounce(dist, volumeMult);
      } else {
        // Settle
        this.velZ = 0;
        this.vel = this.vel.mul(0.8); // High friction when sliding on floor
        if (this.vel.mag() < 5) {
          this.rotSpeedX = 0;
          this.rotSpeedY = 0;
          this.rotSpeedZ = 0;
          this.isLanded = true;
        }
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.pos.x, this.pos.y);
    ctx.rotate(this.rotationZ);

    const drawWidth = 5;
    const drawHeight = 5;
    ctx.drawImage(this.image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);

    ctx.restore();
  }
}
